/**
 * Key-based text and voice-over (game-i18n). Every line the learner reads or hears is looked up by key:
 *   T('key', { value })   the text in the current language ({value} placeholders filled in);
 *   I18n.voice('key')     the clip's path, assets/VO/<lang>/<key>.<ext> (ext: the codec this browser plays);
 *   I18n.say('key')       plays that line through the game's narration player.
 *
 * locales/locales.json is the source (English only until a translation is asked for). The page loads it with
 * I18n.load(); opened from disk (file://, where fetch() is refused) it uses locales/locales.js instead, the same
 * data as a classic script. Regenerate that file after editing the JSON:
 *     python3 tools/build.py          (writes locales/locales.js, then the bundle)
 * `?lan=hi` picks a language when locales.json has it; otherwise the default language is used. A key with no text
 * shows the key itself, so a gap is visible and is fixed in the JSON (never in code).
 *
 * This file is a classic script (window.I18n, window.T) and also an ES module the bundle imports
 * (js/core/i18n-bridge.js re-exports the globals), so the tests can load it under Node and JavaScriptCore.
 */
(function (root) {
  'use strict';
  const JSON_URL = 'locales/locales.json';
  let table = null;           // the whole locales file
  let lang = 'en';
  let strings = {};
  let reverse = null;         // text -> key, built on first use (the narration player looks clips up by text)
  let voicePlayer = null;     // set by the game: { say(key) }
  let audioExt = 'ogg';

  function pickLanguage(data) {
    let wanted = null;
    try { wanted = new URLSearchParams(root.location?.search ?? '').get('lan'); } catch { wanted = null; }
    const supported = data.supportedLanguages ?? Object.keys(data).filter((k) => typeof data[k] === 'object' && k.length <= 3);
    return wanted && supported.includes(wanted) && data[wanted] ? wanted : (data.defaultLanguage ?? 'en');
  }

  function install(data) {
    table = data;
    lang = pickLanguage(data);
    strings = { ...(data[data.defaultLanguage ?? 'en'] ?? {}), ...(data[lang] ?? {}) };
    reverse = null;
    if (root.document?.documentElement) root.document.documentElement.lang = lang;
  }

  function T(key, values) {
    let text = strings[key];
    if (text === undefined) return key;              // visible on purpose: fix the JSON
    if (Array.isArray(text)) text = text.join(' ');
    if (values) text = text.replace(/\{(\w+)\}/g, (match, name) => (values[name] !== undefined ? String(values[name]) : match));
    return text;
  }

  const normalize = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

  const I18n = {
    /** Loads locales.json (or locales.js from disk), then calls back once the text is ready. */
    load(callback) {
      const done = () => { try { callback?.(); } catch (error) { console.error('[i18n]', error); } };
      if (root.BB_LOCALES) { install(root.BB_LOCALES); done(); return; }
      const fromScript = () => {
        const script = root.document.createElement('script');
        script.src = 'locales/locales.js';
        script.onload = () => { if (root.BB_LOCALES) install(root.BB_LOCALES); else console.error('[i18n] locales.js did not define the text'); done(); };
        script.onerror = () => { console.error('[i18n] the text could not be loaded'); done(); };
        root.document.head.appendChild(script);
      };
      if (root.location?.protocol === 'file:' || typeof fetch !== 'function') { fromScript(); return; }
      fetch(JSON_URL)
        .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
        .then((data) => { root.BB_LOCALES = data; install(data); done(); })
        .catch(fromScript);
    },
    /** Installs already-loaded data (tests, and pages that inline it). */
    use(data) { root.BB_LOCALES = data; install(data); },
    get ready() { return table !== null; },
    get language() { return lang; },
    has(key) { return Object.prototype.hasOwnProperty.call(strings, key); },
    /** The key whose text is exactly `text` (normalised), or null. */
    keyOf(text) {
      if (!reverse) {
        reverse = new Map();
        for (const [key, value] of Object.entries(strings)) {
          const t = normalize(Array.isArray(value) ? value.join(' ') : value);
          if (!reverse.has(t)) reverse.set(t, key);
        }
      }
      return reverse.get(normalize(text)) ?? null;
    },
    /** Fills every [data-i18n] element's text, and [data-i18n-aria-label] / [data-i18n-alt] attributes. */
    applyStatic(scope = root.document) {
      if (!scope?.querySelectorAll) return;
      scope.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = T(el.dataset.i18n); });
      scope.querySelectorAll('[data-i18n-aria-label]').forEach((el) => el.setAttribute('aria-label', T(el.dataset.i18nAriaLabel)));
      scope.querySelectorAll('[data-i18n-alt]').forEach((el) => el.setAttribute('alt', T(el.dataset.i18nAlt)));
      const title = root.document?.querySelector?.('title[data-i18n]');
      if (title) root.document.title = T(title.dataset.i18n);
    },
    /** The clip's path for `key` in the current language: assets/VO/<lang>/<key>.<ext>. */
    voice(key, ext = audioExt) { return `assets/VO/${lang}/${key}.${ext}`; },
    /** The game tells which codec it plays (ogg where Opus plays, else m4a). */
    setAudioExtension(ext) { audioExt = ext; },
    /** Plays the line `key` through the game's narration player (registered at boot). */
    say(key, options) { return voicePlayer ? voicePlayer.say(T(key), { key, ...options }) : null; },
    setVoicePlayer(player) { voicePlayer = player; },
  };

  root.I18n = I18n;
  root.T = T;
})(typeof window !== 'undefined' ? window : globalThis);
