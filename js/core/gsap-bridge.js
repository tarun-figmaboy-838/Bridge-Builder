import { prefersReducedMotion } from './motion.js';

/**
 * GSAP (js/libs/gsap.min.js, vendored, loaded before the bundle as a classic script: window.gsap). New motion in
 * the integrated journey (the Skip Intro key, the lesson's hand-back to the site) is a GSAP timeline that its owner
 * kills when its scene ends. With reduced motion every timeline jumps to its end; without GSAP (never expected) the
 * end state is set at once, so nothing is ever left half-shown.
 */
export function gsapOrNull() {
  return typeof globalThis.gsap?.timeline === 'function' ? globalThis.gsap : null;
}

/** A timeline (paused if asked); reduced motion: it runs at a speed that ends it on its first frame. */
export function timeline(options = {}) {
  const gsap = gsapOrNull();
  if (!gsap) return null;
  const tl = gsap.timeline(options);
  if (prefersReducedMotion()) tl.timeScale(1000);
  return tl;
}

/** Resolves when `tl` completes or is killed (a killed timeline never leaves its awaiter waiting). */
export function finished(tl) {
  if (!tl) return Promise.resolve();
  return new Promise((resolve) => {
    tl.eventCallback('onComplete', resolve);
    tl.eventCallback('onInterrupt', resolve);
  });
}

/** Sets `props` (transform / opacity) on `targets` at once: the no-GSAP path. */
export function setNow(targets, props) {
  const gsap = gsapOrNull();
  if (gsap) { gsap.set(targets, props); return; }
  for (const el of [].concat(targets).filter(Boolean)) {
    if ('autoAlpha' in props) { el.style.opacity = String(props.autoAlpha); el.style.visibility = props.autoAlpha ? 'visible' : 'hidden'; }
    if ('opacity' in props) el.style.opacity = String(props.opacity);
  }
}
