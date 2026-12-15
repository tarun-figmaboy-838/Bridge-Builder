/**
 * The narration player's loading (js/core/voice-manager.js), with a fake network and a fake <audio>:
 *   a bounded look-ahead (the line said and a few after it), one request at a time; a request in flight is shared,
 *   never repeated; cancel aborts; old clips are evicted and their blob URLs revoked; nothing is fetched muted.
 * Runs under Node and JavaScriptCore: `node tests/voice-queue.test.js`.
 */
import './setup-locales.js';
import { test, assert, report } from './harness.js';

/* ---------- A fake browser ---------- */
if (typeof globalThis.clearTimeout !== 'function') {             // JavaScriptCore has setTimeout only
  const cancelled = new Set();
  const plain = globalThis.setTimeout;
  let next = 0;
  globalThis.setTimeout = (fn, ms) => { const id = (next += 1); plain(() => { if (!cancelled.delete(id)) fn(); }, ms); return id; };
  globalThis.clearTimeout = (id) => { if (id) cancelled.add(id); };
}
const fetches = [];            // { url, resolve, reject, aborted }
const revoked = [];
let blobCount = 0;
globalThis.location = { search: '?vorate=4', protocol: 'http:' };
if (typeof globalThis.URLSearchParams !== 'function') {          // JavaScriptCore
  globalThis.URLSearchParams = class {
    constructor(search) { this.map = new Map(String(search).replace(/^\?/, '').split('&').filter(Boolean).map((p) => p.split('='))); }
    get(name) { return this.map.has(name) ? this.map.get(name) : null; }
  };
}
globalThis.document = { documentElement: { hasAttribute: () => false } };
globalThis.URL = globalThis.URL ?? {};
globalThis.URL.createObjectURL = () => `blob:${(blobCount += 1)}`;
globalThis.URL.revokeObjectURL = (url) => revoked.push(url);
if (typeof globalThis.AbortController !== 'function') {
  globalThis.AbortController = class {
    constructor() { const listeners = []; this.signal = { aborted: false, addEventListener: (t, fn) => listeners.push(fn) }; this._l = listeners; }
    abort() { if (this.signal.aborted) return; this.signal.aborted = true; this._l.forEach((fn) => fn()); }
  };
}
globalThis.fetch = (url, { signal } = {}) => new Promise((resolve, reject) => {
  const entry = { url, resolve: () => resolve({ ok: true, blob: () => Promise.resolve({ size: 1 }) }), reject, aborted: false };
  signal?.addEventListener?.('abort', () => { entry.aborted = true; reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); });
  fetches.push(entry);
});
globalThis.Audio = class {
  constructor() { this.src = ''; this.currentTime = 0; this.playbackRate = 1; this.muted = false; }
  canPlayType() { return 'probably'; }
  play() { const self = this; Promise.resolve().then(() => { self.onplaying?.(); self.onended?.(); }); return Promise.resolve(); }
  pause() {}
};

const { createVoiceManager } = await import('../js/core/voice-manager.js');
const { VO_CLIPS } = await import('../js/data/vo-lines.js');
const audio = { duck() {} };
const flush = async (n = 6) => { for (let i = 0; i < n; i += 1) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); };
const settle = async () => { for (const f of fetches) if (!f.done && !f.aborted) { f.done = true; f.resolve(); } await flush(); };
const KEYS = Object.keys(VO_CLIPS).slice(0, 40);
const text = (key) => globalThis.T(key);

const voice = createVoiceManager({ audio });
voice.setJourney(KEYS, { pin: [KEYS[0]] });

test('nothing is fetched before Play (no blanket prefetch)', () => {
  assert.equal(fetches.length, 0);
});

voice.prefetch();
await flush();
test('Play fetches the opening\'s first lines, one request at a time', () => {
  assert.equal(fetches.length, 1, `requests in flight: ${fetches.length}`);
  assert.ok(fetches[0].url.endsWith(`${KEYS[0]}.ogg`), fetches[0].url);
});

// The first line is said while its request is still on its way: the same request is used.
const first = voice.say(text(KEYS[0]));
await flush();
test('a line said while its clip is on its way waits for that request: no second request', () => {
  assert.equal(fetches.filter((f) => f.url.endsWith(`${KEYS[0]}.ogg`)).length, 1);
});
await settle();
await settle();
await settle();
await settle();
await first.finished;
const afterFirst = fetches.length;
test('saying a line fetches only the next few of the journey (bounded look-ahead)', () => {
  assert.ok(afterFirst <= 1 + 3, `requests after the first line: ${afterFirst}`);
  const urls = fetches.map((f) => f.url);
  assert.equal(new Set(urls).size, urls.length, 'no clip is fetched twice');
});

// Many lines later: the cache stays bounded and old clips are revoked.
for (const key of KEYS.slice(1, 30)) {
  const line = voice.say(text(key));
  await settle();
  await settle();
  await line.finished;
}
await settle();
test('old clips are evicted and their blob URLs revoked (the cache stays small)', () => {
  const stats = voice.cacheStats;
  assert.ok(stats.cached <= 10 + stats.pinned + 1, `cached: ${stats.cached}`);
  assert.ok(revoked.length > 0, 'nothing revoked');
  const urls = fetches.map((f) => f.url);
  assert.equal(new Set(urls).size, urls.length, 'no clip is fetched twice');
});

// A cancel (a restart) aborts what is in flight and drops the queue.
const before = fetches.length;
voice.prefetch(KEYS.slice(32, 36));
await flush();
voice.cancelPrefetch();
await flush();
test('cancel aborts the request in flight and empties the queue', () => {
  const started = fetches.slice(before);
  assert.ok(started.length >= 1, 'a request started');
  assert.ok(started.every((f) => f.aborted || f.done), 'all aborted');
  assert.equal(voice.cacheStats.queued, 0);
  assert.equal(voice.cacheStats.inFlight, 0);
});

voice.setMuted(true);
const mutedBefore = fetches.length;
const silent = voice.say(text(KEYS[38]));
voice.prefetch(KEYS.slice(36, 40));
await flush();
test('muted: nothing is fetched, and the line is shown at a reading pace (no clip)', () => {
  assert.equal(fetches.length, mutedBefore);
  assert.equal(silent.spoke, false);
  assert.equal(silent.clipId, null, 'no word times without the voice');
});

voice.dispose();
test('dispose revokes every fetched clip', () => {
  assert.equal(voice.cacheStats.cached, 0);
});

report('voice-queue');
