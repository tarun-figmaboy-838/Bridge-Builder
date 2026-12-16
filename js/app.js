/**
 * Bridge Builder: Triangles, one journey on one engine:
 *   Title → the hook (the operator on the site, then the crew's huddle at the plan table) → the Triangle Workshop
 *   (all 33 lesson screens on the blueprint) → back to the same site → the crane's how-to-play, once → the six
 *   building tasks → the finished bridge, a car crossing, the celebration → Build it again (the tasks) or Start over.
 *
 * One page, one bootstrap (this file), one screen manager, one game state, one camera, one input owner, one
 * narration player (voice-manager) and one music / effects player (audio-manager). Every visit starts fresh at
 * the title; nothing is resumed from the device. Review / developer jumps (?debug=1, ?dev=1) never grant progress
 * (js/core/url-options.js, js/core/session-progress.js).
 */
import { createGhostHand } from './gameplay/ghost-hand.js';
import { DEBUG_MODE, SKIP_TO_END_BUTTON } from './config.js';
import { STAGE, CRANE_LAYOUT } from './data/layout.js';
import { LEVELS } from './data/levels.js';
import { COPY } from './data/copy.js';
import { WATER_TEXTURE } from './data/water-texture.js';
import { assetPhases } from './data/asset-phases.js';
import { T, I18n } from './core/i18n-bridge.js';
import { parseOptions } from './core/url-options.js';
import { createGameState } from './core/game-state.js';
import { createSessionProgress } from './core/session-progress.js';
import { createGameLoop } from './core/game-loop.js';
import { preloadImages, canDecode } from './core/asset-loader.js';
import { wait } from './core/motion.js';
import { createAudioManager } from './core/audio-manager.js';
import { createVoiceManager } from './core/voice-manager.js';
import { createCameraController } from './core/camera-controller.js';
import { createInputManager } from './core/input-manager.js';
import { createScreenManager } from './core/screen-manager.js';
import { createSceneActivity } from './core/scene-activity.js';
import { createDebugOverlay } from './core/debug-overlay.js';
import { buildCraneDom, createCraneController } from './gameplay/crane-controller.js';
import { createClawController } from './gameplay/claw-controller.js';
import { createTriangleController } from './gameplay/triangle-controller.js';
import { createBridgeController } from './gameplay/bridge-controller.js';
import { createPlacementController } from './gameplay/placement-controller.js';
import { createFeedbackController } from './gameplay/feedback-controller.js';
import { createConstructionFx } from './gameplay/construction-fx.js';
import { createLevelEngine } from './gameplay/level-engine.js';
import { buildEnvironment } from './gameplay/environment.js';
import { buildWildlife } from './gameplay/wildlife.js';
import { createBuilderCharacter } from './gameplay/builder-character.js';
import { createSiteCrew } from './gameplay/site-crew.js';
import { LEARNING_SCREENS, LEARNING_COPY, SPOKEN_LINES } from './learning/learning-content.js';
import { createTitleScreen, titleArt } from './screens/title-screen.js';
import { createIntroScreen } from './screens/intro-screen.js';
import { createLearningScreen } from './screens/learning-screen.js';
import { createHowToPlayScreen } from './screens/how-to-play-screen.js';
import { createGameplayScreen } from './screens/gameplay-screen.js';
import { createCompletionScreen } from './screens/completion-screen.js';
import { createSkipIntro } from './screens/skip-intro.js';

const OPTIONS = parseOptions(location.search, { lessonIds: LEARNING_SCREENS.map((s) => s.id), taskCount: LEVELS.length, debugBuild: DEBUG_MODE });

function queryElements() {
  const byId = (id) => document.getElementById(id);
  return {
    viewport: byId('viewport'), stage: byId('stage'), world: byId('world'), shake: byId('shake'),
    water: byId('water'), bridge: byId('bridge'), placed: byId('placed'), crew: byId('crew'), platform: byId('platform'),
    crane: byId('crane'), fx: byId('fx'), workshop: byId('workshop'), hud: byId('hud'), overlays: byId('overlays'),
    controls: byId('controls'), mute: byId('mute'), debug: byId('debug'), loader: byId('loader'), rotate: byId('rotate'),
  };
}

function whenImageReady(image, timeoutMs = 12000) {
  if (!image || (image.complete && image.naturalWidth)) return Promise.resolve();
  return new Promise((resolve) => {
    setTimeout(resolve, timeoutMs);          // a stalled backdrop never holds the game (it shows when it lands)
    image.addEventListener('load', resolve, { once: true });
    image.addEventListener('error', () => {
      console.error('[assets] required asset failed to load:', image.currentSrc || image.src);
      resolve();
    }, { once: true });
  });
}

const entries = (list) => list.map((src) => ({ key: src, src }));

/* ---------- The stage: 1920 x 1080, letterboxed, never scrolled ---------- */

let stageScale = 1;
/** A direction key is 112 stage px: on a small screen the controls grow so it stays at least 44 CSS px across
 *  (never more than 1.3x: beyond that the pad would cover the yard's first frame). */
const KEY_STAGE_PX = 112;
const MIN_TARGET_CSS_PX = 44;
/** Below this stage scale, in portrait, the game asks to turn the device (a phone held upright). */
const PORTRAIT_MIN_SCALE = 0.3;
function fitStage(els, onRotateChange) {
  const scale = Math.min(window.innerWidth / STAGE.width, window.innerHeight / STAGE.height);
  stageScale = scale;
  els.stage.style.setProperty('--stage-scale', scale.toFixed(4));
  // Touch targets: the crane keys, and every other key of the game (Play, Skip, the lesson's answers, Replay).
  const boost = Math.min(1.3, Math.max(1, MIN_TARGET_CSS_PX / (KEY_STAGE_PX * scale)));
  els.stage.style.setProperty('--control-boost', boost.toFixed(3));
  els.stage.style.setProperty('--ui-boost', Math.min(1.8, Math.max(1, (MIN_TARGET_CSS_PX + 2) / (72 * scale))).toFixed(3));   // 72 stage px keys: >= 44 CSS px down to an 852 x 393 phone
  const turn = window.innerHeight > window.innerWidth && scale < PORTRAIT_MIN_SCALE;
  onRotateChange?.(turn);
}

/**
 * The frame never scrolls (bug sheet L-05). The viewport and the stage clip their content, but a browser still
 * scrolls a clipping box to bring a focused control into view (a review jump, a Tab press). Any such scroll is
 * undone at once; CSS overflow: clip stops it where supported.
 */
function pinFrame(...frames) {
  for (const frame of frames) {
    frame.addEventListener('scroll', () => { if (frame.scrollTop || frame.scrollLeft) { frame.scrollTop = 0; frame.scrollLeft = 0; } }, { passive: true });
  }
}

function wireMuteButton(button, audio, voice) {
  const render = () => {
    button.classList.toggle('is-muted', audio.muted);
    button.setAttribute('aria-pressed', String(audio.muted));
    button.setAttribute('aria-label', T(audio.muted ? 'ariaUnmute' : 'ariaMute'));
  };
  button.addEventListener('click', (event) => {
    if (event.detail > 0) button.blur();
    audio.unlock();
    const muted = audio.toggleMuted();
    voice.setMuted(muted);
    if (!muted) audio.play('uiTap');
    render();
  });
  voice.setMuted(audio.muted);
  render();
}

/** The journey's lines in the order they are said (locale keys): the narration player fetches a few ahead. */
function journeyKeys() {
  const key = (text) => I18n?.keyOf?.(text);
  const lines = [
    ...COPY.opening, ...LEARNING_COPY.huddle.map((h) => h.text), ...SPOKEN_LINES,
    COPY.screens.howToPlay.intro, ...COPY.screens.howToPlay.steps,
    ...LEVELS.flatMap((level) => [level.instruction, COPY.feedback.correct]),
    COPY.completion.banner, COPY.completion.builderLine, COPY.completion.cheer,
  ];
  return [...new Set(lines.map(key).filter(Boolean))];
}
const PINNED_LINES = ['fbCorrect', 'fbRetry', 'fbAssist', 'fbLengths', 'fbAngles', 'gameCorrect', 'gameIncorrect', 'hintMissedSpot'];

/* ---------- Review / developer tools (?dev=1 only) ---------- */

/** ?dev=1 (config SKIP_TO_END_BUTTON): build the whole bridge at once and play the ending. Never grants the lesson. */
async function skipToEnd({ audio, voice, bridge, gameState, levelEngine, screenManager }) {
  if (screenManager.currentName === 'complete') return;
  audio.unlock();
  audio.startMusic();
  voice.unlock?.();
  voice.stop();
  await levelEngine.resetAll();
  for (const level of LEVELS) await bridge.constructStage(level.bridgeStage, { instant: true });
  gameState.update({ completed: true, bridgeProgress: LEVELS.length });
  await screenManager.goWhenReady('complete');
}

function wireDevPanel(context) {
  const { els, audio, voice, levelEngine, screenManager, gameState } = context;
  const panel = document.createElement('div');
  panel.className = 'dev-panel';
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', T('devPanel'));
  const option = (value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; return o; };
  const tag = document.createElement('span');
  tag.className = 'dev-panel__tag';
  tag.textContent = T('devTag');
  tag.title = T('devReviewNote');
  const back = document.createElement('button');
  back.type = 'button'; back.className = 'dev-panel__btn'; back.dataset.act = 'back'; back.textContent = '◀';
  back.setAttribute('aria-label', T('devPrevTask'));
  const select = document.createElement('select');
  select.className = 'dev-panel__select';
  select.setAttribute('aria-label', T('devJumpTo'));
  select.append(
    option('screen:title', T('devScreenTitle')), option('screen:intro', T('devScreenIntro')), option('screen:learning', T('devScreenLesson')),
    option('screen:how-to-play', T('devScreenHowToPlay')),
    ...LEVELS.map((level, i) => option(`task:${i}`, T('devTaskOption', { number: i + 1, kind: level.correctTriangleId }))),
    option('complete', T('devScreenComplete')),
  );
  const next = document.createElement('button');
  next.type = 'button'; next.className = 'dev-panel__btn'; next.dataset.act = 'next'; next.textContent = '▶';
  next.setAttribute('aria-label', T('devNextTask'));
  panel.append(tag, back, select, next);
  const show = () => {
    const name = screenManager.currentName;
    panel.hidden = name === 'learning';                     // the lesson's own review panel is up there
    select.value = name === 'gameplay' ? `task:${gameState.get().currentLevelIndex}` : name === 'complete' ? 'complete' : `screen:${name}`;
  };
  gameState.subscribe(show);
  let busy = false;
  const jump = async (value) => {
    if (busy || !value) return;
    busy = true;
    try {
      if (value.startsWith('screen:')) {
        const name = value.slice(7);
        const url = new URLSearchParams({ dev: '1' });
        if (name !== 'title') url.set('start', name);
        location.search = url.toString();
        return;
      }
      if (value === 'complete') { await skipToEnd(context); return; }
      const index = Number(value.slice(5));
      audio.unlock();
      voice.unlock?.();
      voice.stop();
      await levelEngine.resetAll();
      levelEngine.startFrom(index);
      await screenManager.goWhenReady('gameplay');
    } finally {
      busy = false;
      show();
    }
  };
  select.addEventListener('change', () => jump(select.value));
  const step = (delta) => {
    const now = screenManager.currentName === 'gameplay' ? gameState.get().currentLevelIndex : delta > 0 ? -1 : LEVELS.length;
    const index = now + delta;
    if (index >= 0 && index < LEVELS.length) jump(`task:${index}`);
  };
  back.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  els.hud.appendChild(panel);
  show();
  if (SKIP_TO_END_BUTTON) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'dev-skip';
    button.textContent = T('devSkipToEnd');
    let skipping = false;
    button.addEventListener('click', async () => {
      if (skipping) return;
      skipping = true;
      try { await skipToEnd(context); } finally { skipping = false; }
    });
    els.hud.appendChild(button);
  }
}

/* ---------- Boot ---------- */

async function boot() {
  const els = queryElements();
  let rotateNeeded = false;
  let onRotate = () => {};
  const refit = () => fitStage(els, (turn) => {
    if (turn === rotateNeeded) return;
    rotateNeeded = turn;
    onRotate(turn);
  });
  refit();
  pinFrame(els.viewport, els.stage);
  window.addEventListener('resize', refit);
  // iOS reports the new size a moment after rotating; refit once it has settled.
  window.addEventListener('orientationchange', () => setTimeout(refit, 300));
  if (OPTIONS.ignored.length) console.info('[options] ignored:', OPTIONS.ignored.join(', '), OPTIONS.review ? '' : '(jumps need ?debug=1 or ?dev=1)');

  // Phase 1, the title: its own pictures only (it covers the whole site). AVIF art where the browser shows it.
  const showProgress = (progress) => { els.loader.style.setProperty('--progress', Math.min(1, Math.max(0, progress)).toFixed(3)); };
  const avif = await canDecode(WATER_TEXTURE.avifProbe);
  const phases = assetPhases({ avif });
  const { missing } = await preloadImages(entries(phases.title), showProgress);
  if (missing.size) console.error('[assets] title assets failed to load:', [...missing]);

  // Behind the title: the site (phase 2), then the crew's sheets, the workshop (phase 3) and the ending (phase 4).
  // The canal backdrop is the page's <img>, given its source only now: the title covers it, so it is not on the
  // title's path. Set before the site phase waits for it (an <img> without a source would only time out).
  const backdropImg = els.stage.querySelector('.backdrop img');
  if (backdropImg && !backdropImg.getAttribute('src')) backdropImg.src = avif ? backdropImg.dataset.avif : backdropImg.dataset.webp;
  let siteProgress = 0;
  let loaderBack = false;
  const siteImages = Promise.all([
    preloadImages(entries(phases.site), (progress) => { siteProgress = progress; if (loaderBack) showProgress(progress); }),
    whenImageReady(backdropImg),
  ]).then(([{ missing: lost }]) => { if (lost.size) console.error('[assets] site assets failed to load:', [...lost]); });
  const crewImages = siteImages.then(() => preloadImages(entries(phases.crew)))
    .then(({ missing: lost }) => { if (lost.size) console.error('[assets] crew sprites failed to load:', [...lost]); });
  const workshopImages = crewImages.then(() => preloadImages(entries(phases.workshop)))
    .then(({ missing: lost }) => { if (lost.size) console.error('[assets] lesson assets failed to load:', [...lost]); });
  const endingImages = workshopImages.then(() => preloadImages(entries(phases.ending)))
    .then(({ missing: lost }) => { if (lost.size) console.error('[assets] ending assets failed to load:', [...lost]); });
  let siteIn = false;
  siteImages.then(() => {
    siteIn = true;
    if (!loaderBack) setTimeout(() => { if (!loaderBack) els.loader.remove(); }, 500);   // after its fade
  });
  /** After Play: at once if the site is here, else the loader (bar on what is left) until it is. Never stuck. */
  async function whenSiteReady() {
    if (siteIn) return;
    loaderBack = true;
    showProgress(siteProgress);
    els.loader.classList.remove('is-done');
    await siteImages;
    els.loader.classList.add('is-done');
    await wait(400);
    els.loader.remove();
  }

  const craneDom = buildCraneDom(els.crane, els.platform);
  const water = buildEnvironment({ waterLayer: els.water });
  const wildlife = buildWildlife({ bridgeEl: els.bridge });

  const gameState = createGameState();
  const progress = createSessionProgress({ screenIds: LEARNING_SCREENS.map((s) => s.id), reviewMode: OPTIONS.review, gameState });
  const scene = createSceneActivity({ loops: [water, wildlife].filter(Boolean) });
  const audio = createAudioManager();
  const voice = createVoiceManager({ audio });
  voice.setJourney(journeyKeys(), { pin: PINNED_LINES });
  I18n?.setVoicePlayer?.(voice);
  const loop = createGameLoop();
  const camera = createCameraController({ worldEl: els.world, shakeEl: els.shake });
  const input = createInputManager({ controlsEl: els.controls, audio });
  const fx = createConstructionFx({ fxLayer: els.fx });
  const claw = createClawController({ clawEl: els.crane.querySelector('.claw') });
  const crane = createCraneController({ craneEl: els.crane, dom: craneDom, claw, gameState, audio });
  // The pontoon surfaces with a splash along its hull; each frame lands on it with a plonk and a puff of dust.
  const triangles = createTriangleController({
    platformEl: els.platform,
    placedLayerEl: els.placed,
    onSurface() {
      audio.play('surface');
      [500, 760, 960, 1160, 1420].forEach((x, i) => setTimeout(() => fx.splash(x, 1046), 260 + i * 60));
    },
    onLand(x, y) {
      audio.play('plonk');
      fx.puff(x - 46, y + 4, { drift: -18 });
      fx.puff(x + 46, y + 4, { drift: 18 });
    },
  });
  triangles.hidePlatform({ instant: true });          // under the water from the start: it only ever appears by surfacing
  const bridge = createBridgeController({ bridgeEl: els.bridge, fxEl: els.fx, fx, audio });
  // CSS px per stage px, so the crane's reach is never fussier on a small screen than on a large one.
  const placement = createPlacementController({ triangles, cssScale: () => stageScale });
  // The crew stand on the road deck, so the near truss's girders pass in front of them: their layer sits inside the
  // bridge, under the front truss.
  els.bridge.insertBefore(els.crew, els.bridge.querySelector('.truss:not(.truss--back)'));
  const crew = createSiteCrew({ layerEl: els.crew, fx, audio });
  const builder = createBuilderCharacter({ hostEl: els.crane });
  // The crane's pigeons sit on the cab roof and the jib, over everything the crane draws (so after its operator).
  wildlife?.watchCrane(els.crane, () => crane.position);
  input.on('axis', (axis) => builder.setAxis(axis));
  input.on('demo-axis', (axis) => builder.setAxis(axis));
  gameState.subscribe((state) => builder.setGameState(state));
  const feedback = createFeedbackController({ hudEl: els.hud, overlaysEl: els.overlays, voice, builder });
  const screenManager = createScreenManager({
    gameState,
    onError: (error, name) => {
      console.error(`[screen] ${name ?? ''}`, error);
      // Never a dead end: a screen that cannot open sends the journey back to a screen that can.
      if (name && name !== 'title') screenManager.goWhenReady(progress.lessonCompleted ? 'gameplay' : 'title');
    },
  });
  const skipIntro = createSkipIntro({ hudEl: els.hud, audio });
  // Earlier builds saved a place on the device; it is cleared once, so nothing is ever resumed from it.
  try { localStorage.removeItem('bridge-builder.progress.v1'); } catch { /* storage locked: nothing was saved */ }
  const levelEngine = createLevelEngine({
    gameState, crane, claw, triangles, bridge, placement, feedback, camera, input, audio, voice, builder, crew, fx,
    ghost: createGhostHand(),
    onComplete: () => {
      progress.completeGame();
      screenManager.goWhenReady('complete', null, { fromScreen: 'gameplay' });
    },
  });

  /** Where Play goes: a review start, else the opening. Asked at the tap. */
  const startScreen = () => {
    if (!OPTIONS.review || !OPTIONS.start) return { name: 'intro' };
    if (OPTIONS.start === 'gameplay' && OPTIONS.task) levelEngine.startFrom(OPTIONS.task - 1);
    if (OPTIONS.start === 'learning') return { name: 'learning', payload: OPTIONS.lesson ? { lesson: OPTIONS.lesson } : { skipIntro: true } };
    return { name: OPTIONS.start };
  };

  /** Build it again: the tasks start over; the lesson stays learned. */
  async function replayGame() {
    voice.stop();
    await levelEngine.resetAll();
    progress.resetGame();
    await screenManager.goWhenReady('gameplay', null, { fromScreen: 'complete' });
  }
  /** Start over: the whole journey from the title, the lesson included (nothing of the last run is kept). */
  async function restartJourney() {
    voice.stop();
    voice.cancelPrefetch();
    await levelEngine.resetAll();
    progress.resetAll();
    gameState.update({ learningScreen: null, learningState: null, learningResults: null, learningError: null });
    els.controls.hidden = true;
    triangles.hidePlatform({ instant: true });
    camera.reset(0).catch(() => {});
    await screenManager.goWhenReady('title', null, { fromScreen: 'complete' });
  }

  const context = {
    els, gameState, progress, scene, audio, voice, camera, input, fx, claw, crane, triangles, bridge, placement, feedback,
    builder, crew, screenManager, levelEngine, skipIntro, startScreen, whenSiteReady, titleArtSrc: titleArt(avif),
    review: { enabled: OPTIONS.review, startLesson: OPTIONS.lesson, qa: OPTIONS.qa, failOnce: OPTIONS.failOnce },
    onPlay: () => voice.prefetch(), onReplay: replayGame, onRestart: restartJourney,
  };
  /** A screen that shows pictures of a later phase waits for them when it opens (never for long). */
  const after = (ready, screen) => ({ ...screen, async enter(payload) { await ready; return screen.enter(payload); } });
  /** The tutorial and the tasks open only once the lesson is complete (or in a review visit, which grants nothing). */
  const gated = (screen) => ({
    ...screen,
    async enter(payload) {
      if (!progress.mayBuild) {
        console.warn('[journey] the building tasks open after the lesson; opening the lesson');
        setTimeout(() => screenManager.goWhenReady('learning', { skipIntro: true }), 0);
        return undefined;
      }
      return screen.enter(payload);
    },
  });
  screenManager.register('title', createTitleScreen(context));
  screenManager.register('intro', after(crewImages, createIntroScreen({ ...context, nextScreen: 'learning' })));
  screenManager.register('learning', after(workshopImages, createLearningScreen({ ...context, learningNext: 'how-to-play' })));
  screenManager.register('how-to-play', gated(createHowToPlayScreen(context)));
  screenManager.register('gameplay', gated(createGameplayScreen(context)));
  screenManager.register('complete', after(endingImages, createCompletionScreen(context)));

  // One frame loop for the crane and the camera; the crane rests while the worktable covers the site.
  loop.add((dt, now) => { if (scene.siteVisible) crane.update(dt, now); });
  loop.add(camera.update);
  loop.start();

  /** Everything that runs on its own holds while the page is hidden or a blocking overlay is up (turn the device). */
  const hold = (on) => {
    audio.setMusicPaused(on);
    voice.setPaused(on);
    scene.setPageVisible(!on);
    if (on) {
      input.releaseAll();
      audio.stopAllLoops();
    }
  };
  document.addEventListener('visibilitychange', () => hold(document.hidden || rotateNeeded));
  onRotate = (turn) => {
    els.rotate.hidden = !turn;
    hold(turn || document.hidden);
  };
  if (rotateNeeded) onRotate(true);
  window.addEventListener('blur', () => input.releaseAll());
  wireMuteButton(els.mute, audio, voice);
  if (OPTIONS.dev) wireDevPanel(context);
  els.stage.addEventListener('pointerdown', () => audio.unlock(), { passive: true });

  createDebugOverlay({
    element: els.debug,
    gameState,
    getExtra: () => {
      const level = LEVELS[gameState.get().currentLevelIndex];
      return { correctAnswer: level?.correctTriangleId, bridgeStage: level?.bridgeStage, socketXY: JSON.stringify(bridge.socketFor(level?.bridgeStage)) };
    },
  });
  // QA hooks (?qa=1): read the state; nothing in them grants progress.
  if (OPTIONS.qa) {
    window.__bridgeGame = Object.freeze({
      options: OPTIONS,
      state: () => ({ ...gameState.get(), screenVisit: screenManager.visit, transitioning: screenManager.isTransitioning }),
      progress: () => ({ lessonCompleted: progress.lessonCompleted, gameCompleted: progress.gameCompleted, reviewMode: progress.reviewMode, done: progress.doneIds }),
      voice: () => voice.cacheStats,
      audio: () => ({ muted: audio.muted, musicPlaying: audio.musicPlaying, musicMode: audio.musicMode }),
      scene: () => ({ siteVisible: scene.siteVisible, pageVisible: scene.pageVisible, loops: scene.running }),
      crane: () => ({ x: crane.position.x, y: crane.position.y, depth: crane.position.depth }),
      skipIntro: () => ({ visible: skipIntro.visible }),
    });
  }

  els.loader.classList.add('is-done');
  await screenManager.go('title');
}

boot().catch((error) => {
  console.error('[boot]', error);
  const text = document.querySelector('.loader__text');
  if (text) text.textContent = T('loadFailed');
});
