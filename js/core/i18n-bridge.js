/**
 * The bundle's view of js/i18n.js (a classic script loaded before the bundle, so it is ready when modules run).
 * Modules import T / I18n from here; every learner-facing string goes through T('key').
 */
export function T(key, values) {
  return typeof globalThis.T === 'function' ? globalThis.T(key, values) : key;
}
export const I18n = globalThis.I18n;
