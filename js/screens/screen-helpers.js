import { playClassAnimation } from '../core/motion.js';

const ICONS = {
  // A round arrow coming back to its start: the ring runs from the top, round the right and the bottom, and
  // stops short at the upper left; a solid arrowhead at the top points back along it (to the left).
  // Back to the very start: a bar and two arrowheads pointing to it (a "to the beginning" key).
  restart: '<svg class="round-key__icon" viewBox="0 0 100 100" aria-hidden="true"><rect x="16" y="24" width="12" height="52" rx="4" fill="currentColor"/><path d="M58 24 30 50 58 76Z" fill="currentColor" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/><path d="M86 24 58 50 86 76Z" fill="currentColor" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/></svg>',
  replay: '<svg class="round-key__icon" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 26A27 27 0 1 1 24.6 43.8" fill="none" stroke="currentColor" stroke-width="13" stroke-linecap="round"/><path d="M32 26 53 12.5V39.5Z" fill="currentColor" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/></svg>',
};

/**
 * A round key like the title's Play, e.g. on the completion screen. `caption`: its words, shown under the disc (and
 * its accessible name); without one, `label` is only its accessible name. One press only (a double tap does nothing
 * more). `focus`: takes the keyboard focus.
 */
export function createCtaButton({ overlaysEl, audio, label, caption = null, icon = 'replay', onPress, focus = true }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `round-key round-key--${icon}`;
  button.innerHTML = ICONS[icon] ?? '';
  if (caption) {
    const words = document.createElement('span');
    words.className = 'round-key__caption';
    words.textContent = caption;
    button.appendChild(words);
  } else {
    button.setAttribute('aria-label', label);
  }
  let pressed = false;
  button.addEventListener('click', () => {
    if (pressed) return;
    pressed = true;
    audio.unlock();
    audio.play('uiTap');
    onPress();
  });
  overlaysEl.appendChild(button);
  playClassAnimation(button, 'is-entering', 600);
  if (focus) button.focus({ preventScroll: true });
  return button;
}
