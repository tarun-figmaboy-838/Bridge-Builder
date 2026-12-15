/**
 * Page start: the text first (locales/locales.json, or locales/locales.js from disk), the static labels filled in,
 * then the game bundle. Nothing else runs before the text is ready, so no screen ever shows a raw key. The title's
 * pictures are only fetched early here, never shown.
 */
(function () {
  'use strict';
  var bundle = document.documentElement.getAttribute('data-bundle') || 'js/game.bundle.js';
  // The title's pictures (<html data-warm>) start downloading now, alongside the text and the game, so a slow network
  // is never idle while the scripts arrive; the game's own loader then finds them in the cache.
  (document.documentElement.getAttribute('data-warm') || '').split(/\s+/).forEach(function (src) {
    if (src) new Image().src = src;
  });
  window.I18n.load(function () {
    window.I18n.applyStatic();
    var script = document.createElement('script');
    script.src = bundle;
    script.onerror = function () {
      var text = document.querySelector('.loader__text');
      if (text) text.textContent = window.T('loadFailed');
    };
    document.head.appendChild(script);
  });
})();
