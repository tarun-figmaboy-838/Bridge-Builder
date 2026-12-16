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
 * paved terrace on the near left quay). The title sign drops onto the deck with a clang (on a fresh page, where the
 * browser allows no sound before a tap, it drops at the player's first tap), the round Play button sits at the foot of
 * the screen; the crew stand on the terrace facing the player, the builder in front waving hello. The tap unlocks sound
 * (browsers need a gesture before audio), the sign lands, the music starts, the narration is prefetched, and the camera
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

export function createTitleScreen({ els, audio, voice, camera, builder, screenManager, startScreen = null, titleArtSrc = titleArt(false), whenSiteReady = async () => {}, onPlay = () => {} }) {
  let root = null;
  let sign = null;
  let listening = null;        // the first-tap listeners while the sign waits (fresh page)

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

  return {
    async enter() {
      builder.show();                              // the operator is already waiting in the cab, under the title
      await camera.focus({ duration: 0 });
      root = buildTitle();
      root.classList.add('is-entering');
      els.overlays.appendChild(root);
      const mark = root.querySelector('.title-mark');
      sign = createTitleSign({ markEl: mark, sceneEl: root, audio });
      // The sign always drops with its cartoon sounds (slide whistle, clang, boing, wobble; user, 16 Dec). A browser
      // plays no sound before the player's first tap. Where sound is already allowed, the sign drops by itself; on a
      // fresh page the bridge waits empty and the first tap anywhere drops it (no "Tap to start": that tap is
      // usually Play, which goes on once the sign has landed). After that, a tap on the sign makes it hop.
      listening = new AbortController();
      let landed;
      const signDown = new Promise((resolve) => { landed = resolve; });
      let dropping = false;
      const dropSign = (delay) => {
        if (dropping || !sign) return;
        dropping = true;
        listening.abort();
        sign.drop({ delay }).then(landed);
      };
      if (audio.ready) dropSign(300);
      else {
        sign.hold();
        const shownAt = performance.now();
        audio.unlock().then((ok) => { if (ok) dropSign(performance.now() - shownAt < 500 ? 300 : 0); });   // allowed without a tap
        const onFirstTap = () => {
          // Sound first (the browser starts it at this tap), then the drop; never more than a beat behind the tap.
          Promise.race([audio.unlock(), wait(250)]).then(() => dropSign(0));
        };
        root.addEventListener('click', onFirstTap, { capture: true, signal: listening.signal });
        window.addEventListener('keydown', onFirstTap, { signal: listening.signal });
      }
      mark.addEventListener('click', () => { if (dropping) sign?.hop(); });
      const button = root.querySelector('.start-button');
      let pressed = false;
      button.addEventListener('click', async () => {
        if (pressed) return;
        pressed = true;
        audio.unlock();
        audio.play('playStart');
        voice.unlock();
        onPlay();                                          // the opening's lines are fetched first (bounded queue)
        // Play pops: it squashes and springs, and gold sparkles fly off it (no ring), then the camera pushes in.
        button.classList.add('is-pressed');
        const at = [button.offsetLeft, button.offsetTop];          // its centre (it is placed by its centre)
        burst(root, at, { count: 28, spread: 200, up: 0.75, size: 1.25, duration: 1050, colors: ['#ffc83d', '#ffb000', '#ffe27a', '#ffffff', '#2d69ad'] });
        await wait(prefersReducedMotion() ? 0 : 420);
        // The sign lands first, with its sounds (on a fresh page this tap dropped it), then the music and the camera.
        await Promise.race([signDown, wait(2500)]);
        sign?.stop();
        audio.startMusic();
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
      setTimeout(() => root?.classList.remove('is-entering'), 2000);
      button.focus({ preventScroll: true });
    },
    async exit() {
      listening?.abort();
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
