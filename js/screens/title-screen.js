import { wait, prefersReducedMotion } from '../core/motion.js';
import { burst } from '../gameplay/confetti.js';
import { createTitleSign } from './title-sign.js';
import { T } from '../core/i18n-bridge.js';

/** Figma AI title sign: BRIDGE BUILDER in steel-plate slab letters on a riveted navy girder with a hazard band, under a
 *  camelback truss. It rests on the bare deck (styles: .title-mark) and is dropped there by title-sign.js. */
const LOGO = 'assets/images/ui/title-logo-v3.webp';
/** The crew's art, each path written out in full (the dist build copies only images it finds named). */
const CREW_ART = { wrench: 'assets/images/crew/title/wrench.webp', radio: 'assets/images/crew/title/radio.webp', builder: 'assets/images/crew/title/builder.webp' };
/** The backdrop painting (Figma AI): the canal site before the bridge, only the piers and the bare deck. AVIF where the
 *  browser shows it (measured visually identical, a third of the size), else the WebP (older iPads). */
const ART = { avif: 'assets/images/background/title-site-v2.avif', webp: 'assets/images/background/title-site-v2.webp' };
export const titleArt = (avif) => (avif ? ART.avif : ART.webp);
/** All the title shows (it covers the whole site), so the loader waits for these alone. */
// index.html <html data-warm> lists the WebP ones, fetched early by js/boot.js (tools/build.py checks they are used here).
export const titleImages = (avif) => [titleArt(avif), LOGO, 'assets/images/ui/play-button-v3.webp', ...Object.values(CREW_ART)];

/**
 * The start screen: the bridge site before the bridge (Figma AI art in the game's look: a city canal under
 * construction, three piers and a bare concrete deck with nothing on it yet, steel waiting on the far quay, and an open
 * paved terrace on the near left quay). The title sign drops onto the deck with a clang, the round Play button sits at
 * the foot of the screen; the crew stand on the terrace facing the player, the builder in front waving hello. The tap
 * unlocks sound (browsers need a gesture before audio), starts the music, prefetches the narration, and the camera
 * pushes in on the deck before the live scene (`startScreen`).
 */
/** The crew (Figma AI, one sheet so all three share one style), facing the player: stage px, feet on the terrace,
 *  sized to its perspective, posed like a group photo: the builder in front, the other two a step behind on either side
 *  (their heads clear of his and of his waving hand, the supervisor clear of the railing). `feet` is where the boots
 *  meet the paving (a soft contact shadow sits there), `foot` the share of the image width at the boots' centre. */
const CAST = [
  { who: 'wrench', feet: [95, 880], width: 118, aspect: 2.124, foot: 0.479 },
  { who: 'radio', feet: [400, 885], width: 128, aspect: 1.909, foot: 0.44 },
  { who: 'builder', feet: [215, 1062], width: 217, aspect: 1.835, foot: 0.447 },
];

const PLAY_POP_MS = 1650;          // Play pops up this long after a drop asked for with a 300 ms delay (it has landed and hopped)
const SOUND_CHECK_MS = 250;        // how long the title waits to learn whether the browser lets sound play without a tap

export function createTitleScreen({ els, audio, voice, camera, builder, screenManager, startScreen = null, titleArtSrc = titleArt(false), whenSiteReady = async () => {}, onPlay = () => {} }) {
  let root = null;
  let sign = null;

  function buildTitle() {
    const element = document.createElement('div');
    element.className = 'title-scene';
    element.innerHTML = `
      <div class="title-scene__view">
        <img class="title-scene__art" src="${titleArtSrc}" alt="" draggable="false">
        <div class="title-scene__cast"></div>
      </div>
      <h1 class="title-mark">
        <span class="title-mark__body"><img class="title-mark__logo" src="${LOGO}" alt="" draggable="false"></span>
      </h1>
      <button type="button" class="start-button"></button>`;
    element.querySelector('.title-mark').setAttribute('aria-label', T('loaderName'));
    element.querySelector('.start-button').setAttribute('aria-label', T('btnPlay'));
    const cast = element.querySelector('.title-scene__cast');
    cast.innerHTML = CAST.map((c) => {
      const [fx, fy] = c.feet;
      const shadow = `<span class="title-scene__shadow" style="left:${fx - c.width * 0.42}px;top:${fy - c.width * 0.07}px;width:${c.width * 0.84}px;height:${c.width * 0.16}px"></span>`;
      const body = `<img class="title-scene__crew title-scene__crew--${c.who}" src="${CREW_ART[c.who]}" alt="" draggable="false" style="left:${fx - c.foot * c.width}px;top:${fy - c.width * c.aspect}px;width:${c.width}px">`;
      return shadow + body;
    }).join('');
    return element;
  }
  function stopCast() {}

  /** The sign drops `delay` ms from now, with its sounds; Play pops up once it has landed (css: .is-revealing, the
   *  pop's delay is --play-pop-at) and can be pressed from then on. */
  function reveal(button, delay) {
    const at = Math.max(0, delay) + PLAY_POP_MS - 300;
    root.style.setProperty('--play-pop-at', `${at}ms`);
    root.classList.remove('is-gated');
    root.classList.add('is-revealing');
    sign?.drop({ delay: Math.max(0, delay) });
    const still = prefersReducedMotion();
    setTimeout(() => root?.classList.add('is-play-ready'), still ? 0 : at);
    setTimeout(() => root?.classList.remove('is-revealing'), still ? 0 : at + 700);
    button.focus({ preventScroll: true });
  }

  /** "Tap to start" (only where the browser holds sound back): one tap anywhere, or Enter / Space, turns sound on;
   *  then the sign drops with every sound and Play pops up after it. */
  function holdForTap(button) {
    const tap = document.createElement('button');
    tap.type = 'button';
    tap.className = 'title-tap';
    tap.innerHTML = '<span class="title-tap__pill"></span>';
    tap.querySelector('.title-tap__pill').textContent = T('btnTapToStart');
    tap.setAttribute('aria-label', T('btnTapToStart'));
    root.appendChild(tap);
    tap.focus({ preventScroll: true });
    tap.addEventListener('click', async () => {
      if (!root || !root.contains(tap)) return;
      tap.disabled = true;
      const sound = audio.unlock();                        // inside the tap: the browser lets sound on now
      voice.unlock();
      audio.play('uiTap');
      tap.classList.add('is-leaving');
      await Promise.race([sound, wait(400)]);              // the drop's first sound waits for the sound to be on
      if (!root) return;
      tap.remove();
      reveal(button, 120);
    }, { once: true });
  }

  return {
    async enter() {
      builder.show();                              // the operator is already waiting in the cab, under the title
      await camera.focus({ duration: 0 });
      root = buildTitle();
      root.classList.add('is-entering');
      els.overlays.appendChild(root);
      const mark = root.querySelector('.title-mark');
      sign = createTitleSign({ markEl: mark, sceneEl: root, audio });
      mark.addEventListener('click', () => {
        if (!sign) return;
        if (sign.heard) { sign.hop(); return; }
        audio.unlock();
        sign.redrop();
      });
      const button = root.querySelector('.start-button');
      // The sign drops with its cartoon iron-drop sounds (slide whistle, CLANG, boing, rattle, wobble), then Play pops
      // up (user, 16 Dec: never a silent drop). A browser plays no sound at all before the player's first tap, so:
      // where sound plays already (or comes on at once), the sign drops as the screen comes in; where the browser
      // holds sound back, the scene waits under "Tap to start", and that tap turns sound on before the sign drops.
      root.classList.add('is-gated');
      const asked = performance.now();
      const soundOn = await Promise.race([audio.unlock(), wait(SOUND_CHECK_MS).then(() => false)]);
      if (!root) return;                                   // left meanwhile
      if (soundOn) reveal(button, 300 - (performance.now() - asked));
      else holdForTap(button);
      let pressed = false;
      button.addEventListener('click', async () => {
        if (pressed) return;
        pressed = true;
        sign?.stop();
        audio.unlock();
        audio.play('playStart');
        audio.startMusic();
        voice.unlock();
        onPlay();                                          // the opening's lines are fetched first (bounded queue)
        // Play pops: it squashes and springs, and gold sparkles fly off it (no ring), then the camera pushes in.
        button.classList.add('is-pressed');
        const at = [button.offsetLeft, button.offsetTop];          // its centre (it is placed by its centre)
        burst(root, at, { count: 28, spread: 200, up: 0.75, size: 1.25, duration: 1050, colors: ['#ffc83d', '#ffb000', '#ffe27a', '#ffffff', '#2d69ad'] });
        await wait(prefersReducedMotion() ? 0 : 420);
        // The site came in behind the title; if a quick tap beat it, the loader shows until it is here.
        await whenSiteReady();
        audio.play('whoosh');
        // The camera pushes in on the bare deck (the sign steps aside), then the site cross-fades to the live scene.
        root.classList.remove('is-entering');
        void root.offsetWidth;
        root.classList.add('is-pushing');
        await wait(1100);
        root.classList.add('is-leaving');
        await wait(560);
        stopCast();
        root?.remove();
        root = null;
        // Where Play goes (the opening, or a saved place to carry on from): asked now, at the tap.
        const next = typeof startScreen === 'function' ? startScreen() : { name: startScreen ?? 'intro' };
        screenManager.goWhenReady(next.name, next.payload, { fromScreen: 'title' });
      });
      setTimeout(() => root?.classList.remove('is-entering'), 2400);
    },
    async exit() {
      sign?.stop();
      sign = null;
      if (!root) return;
      root.classList.add('is-leaving');
      await wait(400);
      stopCast();
      root?.remove();
      root = null;
    },
  };
}
