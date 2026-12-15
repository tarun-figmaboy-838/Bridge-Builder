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
