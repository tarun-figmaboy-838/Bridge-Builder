/**
 * Page start: the text first (locales/locales.json, or locales/locales.js from disk), the static labels filled in,
 * then the game bundle. Nothing else runs before the text is ready, so no screen ever shows a raw key.
 */
(function () {
  'use strict';
  var bundle = document.documentElement.getAttribute('data-bundle') || 'js/game.bundle.js';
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
