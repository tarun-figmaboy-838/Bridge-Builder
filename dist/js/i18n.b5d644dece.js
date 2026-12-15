(function (root) {
'use strict';
const JSON_URL = 'locales/locales.json';
let table = null;
let lang = 'en';
let strings = {};
let reverse = null;
let voicePlayer = null;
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
if (text === undefined) return key;
if (Array.isArray(text)) text = text.join(' ');
if (values) text = text.replace(/\{(\w+)\}/g, (match, name) => (values[name] !== undefined ? String(values[name]) : match));
return text;
}
const normalize = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
const I18n = {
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
use(data) { root.BB_LOCALES = data; install(data); },
get ready() { return table !== null; },
get language() { return lang; },
has(key) { return Object.prototype.hasOwnProperty.call(strings, key); },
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
applyStatic(scope = root.document) {
if (!scope?.querySelectorAll) return;
scope.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = T(el.dataset.i18n); });
scope.querySelectorAll('[data-i18n-aria-label]').forEach((el) => el.setAttribute('aria-label', T(el.dataset.i18nAriaLabel)));
scope.querySelectorAll('[data-i18n-alt]').forEach((el) => el.setAttribute('alt', T(el.dataset.i18nAlt)));
const title = root.document?.querySelector?.('title[data-i18n]');
if (title) root.document.title = T(title.dataset.i18n);
},
voice(key, ext = audioExt) { return `assets/VO/${lang}/${key}.${ext}`; },
setAudioExtension(ext) { audioExt = ext; },
say(key, options) { return voicePlayer ? voicePlayer.say(T(key), { key, ...options }) : null; },
setVoicePlayer(player) { voicePlayer = player; },
};
root.I18n = I18n;
root.T = T;
})(typeof window !== 'undefined' ? window : globalThis);
