import { VO_CLIPS } from '../data/vo-lines.js';
import { I18n } from './i18n-bridge.js';

/**
 * Narration player: one reused <audio>, each line looked up by its locale key (the key of the words on screen),
 * unlocked by the Play tap, effects ducked while a voice plays. A line without a clip (or with ?vo=0, or muted) is
 * shown at a reading pace, so a missing or failed clip never blocks the journey; `?speech=1` lets the device voice
 * read it for review.
 *
 * Clips: assets/VO/<lang>/<key>.ogg (Opus) and .m4a (AAC), path from I18n.voice(key, ext). Browsers that play Opus
 * take the Ogg, the rest (older iPhones and iPads) the AAC twin. A clip without its own Ogg twin still plays Ogg when
 * the production build marks <html data-vo-ogg> (it then ships one for every clip), else its AAC / MP3.
 *
 * Loading: no blanket prefetch. A small queue fetches the line being said and the next few of the journey
 * (setJourney), one at a time; a request in flight is shared (never fetched twice, also not after a line timed out
 * without it), the queue is cancelled on stop / restart, and blob URLs beyond a small cache are evicted and revoked.
 */
const WORDS_PER_SECOND = 2.6;
/** How long a clip may take to start (or to go on after a stall) before its line goes on without it. */
const CLIP_LOAD_LIMIT_MS = 5000;
/** Slack after the end of a playing clip before it counts as stuck. */
const CLIP_END_SLACK_MS = 1200;
const PREFERRED_SPEECH_LANGS = ['en-IN', 'en-GB', 'en-US', 'en'];
/** How many lines ahead of the one being said are fetched, and how many fetched clips are kept (pinned ones aside). */
const LOOKAHEAD = 3;
const CACHE_LIMIT = 10;

function normalize(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

function estimateSeconds(text) {
  const words = normalize(text).split(' ').filter(Boolean).length;
  return Math.max(1.1, 0.35 + words / WORDS_PER_SECOND);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function createVoiceManager({ audio }) {
  const params = new URLSearchParams(location.search);
  const disabledByQuery = params.get('vo') === '0';
  const rate = clamp(parseFloat(params.get('vorate')) || 1, 0.5, 4);
  let element = null;
  try {
    element = new Audio();
    element.preload = 'auto';
  } catch {
    element = null;
  }
  const clipsEnabled = Boolean(element) && !disabledByQuery && Object.keys(VO_CLIPS).length > 0;
  // Only the studio voice (the beaver's recorded clips) is heard: a line without its clip is shown at a reading
  // pace instead of being read by a different device voice. `?speech=1` turns the device voice on for review.
  const speechEnabled = params.get('speech') === '1' && !disabledByQuery && typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
  let token = 0;
  let unlocked = false;
  let muted = false;
  let settleCurrent = null; // resolves the line that is playing, so stop() never leaves a promise hanging
  // The page is hidden (bug sheet A-04): every line holds where it is and nothing moves on until the page is back;
  // a line asked for meanwhile waits to start. Each line in progress registers how to hold and release itself.
  let paused = false;
  const holding = new Set();

  const canOgg = Boolean(element) && element.canPlayType('audio/ogg; codecs="opus"') !== '';
  const buildHasOgg = typeof document !== 'undefined' && document.documentElement.hasAttribute('data-vo-ogg');
  const extFor = (clip) => {
    const formats = clip.formats ?? ['ogg', 'm4a'];
    if (canOgg && (formats.includes('ogg') || buildHasOgg)) return 'ogg';
    return formats.find((f) => f !== 'ogg') ?? 'm4a';
  };
  // A re-recorded clip carries a version (vo-lines.js `v`): its URL changes, so a browser that kept the old clip
  // (assets are cached for a week) fetches the new one.
  const urlFor = (key, clip) => (I18n?.voice ? I18n.voice(key, extFor(clip)) : `assets/VO/en/${key}.${extFor(clip)}`)
    + (clip?.v ? `?v=${clip.v}` : '');
  /** The locale key of a line: given by the caller, else the key whose English (or current-language) text it is. */
  const keyFor = (text, key) => key ?? I18n?.keyOf?.(normalize(text)) ?? null;
  const clipFor = (text, key) => {
    const k = keyFor(text, key);
    return k && VO_CLIPS[k] ? { key: k, ...VO_CLIPS[k] } : null;
  };

  /* ---------- The bounded fetch queue ---------- */
  const canFetch = clipsEnabled && typeof fetch === 'function' && typeof URL?.createObjectURL === 'function'
    && location.protocol !== 'file:';
  const blobs = new Map();      // url -> blob URL, oldest first (LRU: a use moves it to the end)
  const inFlight = new Map();   // url -> { promise, controller }
  const pinned = new Set();     // urls never evicted (short lines said again and again)
  let queue = [];               // urls waiting, in order
  let pumping = false;
  let journey = [];             // the keys in the order the journey says them
  let playingUrl = null;

  function evict() {
    const loose = [...blobs.keys()].filter((url) => !pinned.has(url) && url !== playingUrl);
    while (blobs.size > CACHE_LIMIT + pinned.size && loose.length) {
      const url = loose.shift();
      URL.revokeObjectURL(blobs.get(url));
      blobs.delete(url);
    }
  }
  function fetchClip(url) {
    if (blobs.has(url)) return Promise.resolve(blobs.get(url));
    if (inFlight.has(url)) return inFlight.get(url).promise;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const promise = fetch(url, controller ? { signal: controller.signal } : undefined)
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => {
        if (!blob) return null;
        const blobUrl = URL.createObjectURL(blob);
        blobs.set(url, blobUrl);
        evict();
        return blobUrl;
      })
      .catch(() => null)                       // the clip streams when it is needed instead
      .finally(() => inFlight.delete(url));
    inFlight.set(url, { promise, controller });
    return promise;
  }
  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      while (queue.length && !muted) {
        const url = queue.shift();
        if (!blobs.has(url)) await fetchClip(url);   // one at a time: the line being said keeps the bandwidth
      }
    } finally {
      pumping = false;
    }
  }
  function want(keys, { front = false } = {}) {
    if (!canFetch || muted) return;
    const urls = keys.filter((k) => VO_CLIPS[k]).map((k) => urlFor(k, VO_CLIPS[k]))
      .filter((url) => !blobs.has(url) && !inFlight.has(url));
    queue = front ? [...urls, ...queue.filter((u) => !urls.includes(u))] : [...queue, ...urls.filter((u) => !queue.includes(u))];
    pump();
  }
  /** The line `key` is being said: fetch the next few lines of the journey. */
  function lookAhead(key) {
    const at = journey.indexOf(key);
    if (at < 0) return;
    want(journey.slice(at + 1, at + 1 + LOOKAHEAD));
  }
  /** Where a line plays from: its fetched copy, or the network (a fetch in flight is awaited, not repeated). */
  async function sourceFor(clip) {
    const url = urlFor(clip.key, clip);
    if (blobs.has(url)) {
      const blobUrl = blobs.get(url);
      blobs.delete(url);
      blobs.set(url, blobUrl);                   // most recently used
      return { url, src: blobUrl };
    }
    const pending = inFlight.get(url);
    if (pending) {
      const blobUrl = await pending.promise;     // the request already on its way is used, never a second one
      if (blobUrl) return { url, src: blobUrl };
    }
    return { url, src: url };
  }

  /**
   * Until the beaver's studio lines exist, the device reads them: a MALE Indian English voice first, so it
   * sounds like the operator's recorded voice (Male Teacher), then any Indian English voice, then the rest.
   */
  const MALE_VOICE_NAMES = ['rishi', 'aman', 'ravi', 'prabhat', 'hemant', 'kumar', 'daniel', 'arthur', 'oliver', 'aaron', 'alex', 'fred', 'guy', 'ryan', 'thomas'];
  const FEMALE_VOICE_NAMES = ['tara', 'veena', 'isha', 'lekha', 'heera', 'neerja', 'kalpana', 'swara', 'samantha', 'karen', 'moira', 'tessa', 'fiona', 'victoria', 'kate', 'serena', 'susan', 'zira', 'aria', 'jenny', 'female'];
  const nameHas = (voice, names) => names.some((n) => voice.name?.toLowerCase().includes(n));
  function pickSpeechVoice() {
    const voices = speechSynthesis.getVoices();
    for (const lang of PREFERRED_SPEECH_LANGS) {
      const inLang = voices.filter((voice) => voice.lang?.toLowerCase().replace('_', '-').startsWith(lang.toLowerCase()));
      const male = inLang.find((voice) => nameHas(voice, MALE_VOICE_NAMES)) ?? inLang.find((voice) => !nameHas(voice, FEMALE_VOICE_NAMES));
      if (male) return male;
    }
    for (const lang of PREFERRED_SPEECH_LANGS) {
      const match = voices.find((voice) => voice.lang?.toLowerCase().replace('_', '-').startsWith(lang.toLowerCase()));
      if (match) return match;
    }
    return voices[0] ?? null;
  }

  /** A reading-pace line (no clip): a countdown that stops while the page is hidden. */
  function holdableWait(ms) {
    return new Promise((resolve) => {
      let left = ms;
      let since = 0;
      let timer = 0;
      const line = {
        hold() { if (!timer) return; clearTimeout(timer); timer = 0; left = Math.max(0, left - (performance.now() - since)); },
        release() { if (timer) return; since = performance.now(); timer = setTimeout(() => { holding.delete(line); resolve(); }, left); },
      };
      holding.add(line);
      if (!paused) line.release();
    });
  }

  function playClip(clip, myToken, onStart = () => {}) {
    return new Promise((resolve) => {
      let started = false;
      let settled = false;
      let held = false;
      let ready = false;         // the clip's source is set (it may still be arriving)
      let watchdog = 0;
      const line = {
        hold() {
          if (held || settled) return;
          held = true;
          clearTimeout(watchdog);
          try { element.pause(); } catch { /* nothing to pause */ }
        },
        release() {
          if (!held || settled) return;
          held = false;
          waitForSound();
          if (ready) start();
        },
      };
      const finish = (spoke) => {
        if (settled) return;
        settled = true;
        holding.delete(line);
        clearTimeout(watchdog);
        onStart();                 // never leave a caption waiting for a voice that did not come
        if (myToken === token) {
          element.onplaying = element.onended = element.onerror = element.onwaiting = null;
          try {
            element.pause();       // a clip let go (late, or stuck) must not sound later over the next line
          } catch {
            /* nothing to pause */
          }
          audio.duck(false);
          settleCurrent = null;
        }
        resolve(spoke);
      };
      // Two clocks, not one (bug sheet A-04). Loading gets its own limit, so a slow clip is never cut short at the end
      // for the time it spent arriving; once it plays, the limit is what is left of it. Only a clip that does not
      // come (or stops mid-way) is let go, and its line is then shown at a reading pace.
      const waitForSound = () => {
        clearTimeout(watchdog);
        watchdog = setTimeout(() => finish(started), CLIP_LOAD_LIMIT_MS);
      };
      const untilEnd = () => {
        clearTimeout(watchdog);
        const left = Math.max(0, clip.seconds - (element.currentTime || 0)) / rate;
        watchdog = setTimeout(() => finish(true), left * 1000 + CLIP_END_SLACK_MS);
      };
      settleCurrent = () => finish(started);
      element.onplaying = () => {
        if (myToken !== token) return;
        if (!started) {
          started = true;
          onStart();
          audio.duck(true);
        }
        untilEnd();
      };
      element.onwaiting = () => myToken === token && waitForSound();
      element.onended = () => myToken === token && finish(true);
      element.onerror = () => myToken === token && finish(started);
      function start() {
        try {
          const playing = element.play();
          playing?.catch(() => myToken === token && !held && finish(false));   // (a hold interrupts play(): not a failure)
        } catch {
          finish(false);
        }
      }
      holding.add(line);
      waitForSound();                 // the load limit covers a fetch in flight too
      sourceFor(clip).then(({ url, src }) => {
        if (settled || myToken !== token) return;
        try {
          playingUrl = url;
          element.src = src;
          element.playbackRate = rate;
          element.muted = muted;
          ready = true;
        } catch {
          finish(false);
          return;
        }
        if (paused || held) { held = true; clearTimeout(watchdog); }   // asked for while hidden: it starts when the page is back
        else start();
      });
    });
  }

  function speakWithDevice(text, speaker, myToken) {
    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(normalize(text));
      const chosenVoice = pickSpeechVoice();
      if (chosenVoice) utterance.voice = chosenVoice;
      utterance.rate = 0.95 * rate;
      utterance.pitch = speaker === 'builder' ? 0.9 : 1.05;
      let settled = false;
      let watchdog = 0;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(watchdog);
        if (myToken === token) {
          audio.duck(false);
          settleCurrent = null;
        }
        resolve(true);
      };
      const line = {
        hold() { clearTimeout(watchdog); try { speechSynthesis.pause(); } catch { /* not speaking */ } },
        release() { try { speechSynthesis.resume(); } catch { /* not speaking */ } arm(); },
      };
      const done = () => { holding.delete(line); finish(); };
      const arm = () => { clearTimeout(watchdog); watchdog = setTimeout(done, (estimateSeconds(text) / rate) * 1000 + 1500); };
      holding.add(line);
      settleCurrent = done;
      utterance.onend = done;
      utterance.onerror = done;
      arm();
      audio.duck(true);
      try {
        speechSynthesis.cancel();
        speechSynthesis.speak(utterance);
        if (paused) line.hold();     // asked for while the page is hidden: it waits, like a clip, until the page is back
      } catch {
        done();
      }
    });
  }

  return {
    get hasRecordedClips() {
      return clipsEnabled;
    },
    hasClip(text, key) {
      return Boolean(clipFor(text, key));
    },
    /** Call inside the first user gesture (Start): a muted play unlocks audio on tablets. */
    unlock() {
      if (!clipsEnabled || unlocked) return;
      unlocked = true;
      try {
        element.muted = true;
        element.src = SILENT_CLIP;
        const playing = element.play();
        const settle = () => {
          if (token === 0) element.pause();
          element.muted = muted;
        };
        if (playing?.then) playing.then(settle, () => { element.muted = muted; unlocked = false; });
        else settle();
      } catch {
        unlocked = false;
      }
    },
    /**
     * Speak a line (`key`: its locale key; else it is looked up by its text). Returns its expected length, when the
     * voice is heard (`started`) and a promise that resolves when it has finished. Never rejects.
     */
    say(text, { speaker = 'narrator', key = null } = {}) {
      this.stop();
      const myToken = ++token;
      const clip = clipFor(text, key);
      // `started` resolves when the voice is actually heard (a clip can wait to load), so captions can wait for it.
      if (clipsEnabled && clip && !muted) {
        lookAhead(clip.key);
        let markStarted;
        const started = new Promise((resolve) => { markStarted = resolve; });
        return { seconds: clip.seconds / rate, spoke: true, clipId: clip.key, key: clip.key, rate, started, finished: playClip(clip, myToken, markStarted).then(() => undefined) };
      }
      if (speechEnabled && !muted) {
        return { seconds: estimateSeconds(text) / rate, spoke: true, rate, started: Promise.resolve(), finished: speakWithDevice(text, speaker, myToken).then(() => undefined) };
      }
      const seconds = estimateSeconds(text) / rate;
      return { seconds, spoke: false, clipId: null, key: clip?.key ?? null, rate, started: Promise.resolve(), finished: holdableWait(seconds * 1000) };
    },
    /** The page went out of sight (true) or came back (false): the line in progress holds, then goes on. */
    setPaused(value) {
      paused = Boolean(value);
      for (const line of [...holding]) paused ? line.hold() : line.release();
    },
    stop() {
      const interrupted = settleCurrent;
      settleCurrent = null;
      token += 1;
      if (element) {
        element.onplaying = element.onended = element.onerror = element.onwaiting = null;
        try {
          element.pause();
        } catch {
          /* nothing was playing */
        }
      }
      if (speechEnabled) {
        try {
          speechSynthesis.cancel();
        } catch {
          /* no utterance queued */
        }
      }
      audio.duck(false);
      interrupted?.(); // settles the cut-off line now; its token no longer matches, so it changes nothing else
    },
    setMuted(value) {
      muted = Boolean(value);
      if (element) element.muted = muted;
      if (muted) { this.stop(); this.cancelPrefetch(); }
    },
    /**
     * The journey's lines in the order they are said (keys), and the short ones said again and again (pinned: kept
     * once fetched). Nothing is fetched yet.
     */
    setJourney(keys, { pin = [] } = {}) {
      journey = [...keys];
      for (const k of pin) if (VO_CLIPS[k]) pinned.add(urlFor(k, VO_CLIPS[k]));
    },
    /** Fetch these lines next (e.g. the opening's, at Play), ahead of whatever is queued. */
    prefetch(keys = journey.slice(0, LOOKAHEAD)) {
      want(keys, { front: true });
    },
    /** Drop everything queued and abort requests in flight (a restart, or leaving the page). Fetched clips stay. */
    cancelPrefetch() {
      queue = [];
      for (const { controller } of inFlight.values()) controller?.abort();
    },
    /** Frees every fetched clip (blob URLs revoked). */
    dispose() {
      this.cancelPrefetch();
      this.stop();
      for (const blobUrl of blobs.values()) URL.revokeObjectURL(blobUrl);
      blobs.clear();
    },
    /** For tests and the QA scripts: what the queue holds. */
    get cacheStats() {
      return { cached: blobs.size, inFlight: inFlight.size, queued: queue.length, pinned: pinned.size };
    },
  };
}
