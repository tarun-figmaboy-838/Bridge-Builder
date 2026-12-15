import { T } from '../core/i18n-bridge.js';
import { timeline, setNow } from '../core/gsap-bridge.js';

/**
 * The one Skip Intro key, on the HUD from the opening's first frame to the moment the crew's huddle gives way to the
 * blueprint. Whatever part of the hook is playing, it ends there and the lesson opens on L01 with the worktable
 * ready. It never counts anything as learned and never opens the building tasks.
 *
 *   show()          puts the key up (once; showing it again keeps it).
 *   arm(handler)    what the key does now (the opening: go to the lesson; the huddle: end the talk). One at a time.
 *   hide()          takes it away (after the huddle, or when the journey goes elsewhere).
 */
export function createSkipIntro({ hudEl, audio }) {
  let button = null;
  let handler = null;
  let tl = null;
  let used = false;

  function build() {
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'skip-intro';
    button.textContent = T('btnSkipIntro');
    button.addEventListener('click', () => {
      if (!handler) return;
      const run = handler;
      handler = null;                     // one press does one skip (a double tap cannot skip twice)
      used = true;
      audio?.play('uiTap');
      button.disabled = true;
      run();
    });
    hudEl.appendChild(button);
  }

  return {
    get visible() { return Boolean(button); },
    get used() { return used; },
    show() {
      if (button) return;
      used = false;
      build();
      tl?.kill();
      setNow(button, { autoAlpha: 0, y: 12 });
      tl = timeline();
      if (tl) tl.to(button, { autoAlpha: 1, y: 0, duration: 0.3, ease: 'power2.out', delay: 0.4 });
      else setNow(button, { autoAlpha: 1 });
    },
    arm(next) {
      handler = next;
      if (button) button.disabled = !next;
    },
    hide() {
      handler = null;
      const leaving = button;
      button = null;
      if (!leaving) return;
      tl?.kill();
      tl = timeline({ onComplete: () => leaving.remove(), onInterrupt: () => leaving.remove() });
      if (tl) tl.to(leaving, { autoAlpha: 0, y: 8, duration: 0.2, ease: 'power2.in' });
      else leaving.remove();
    },
  };
}
