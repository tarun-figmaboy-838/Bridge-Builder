import { wait, isAbortError, createSequenceScope } from '../core/motion.js';
import { timeline, finished as timelineFinished } from '../core/gsap-bridge.js';
import { createWorkshopBoard, BOARD } from '../learning/workshop-board.js';
import { holdWidgetImages } from '../learning/workshop-widgets.js';
import { createTriangleCanvas } from '../learning/triangle-canvas.js';
import { createLearningFlow } from '../learning/learning-flow.js';
import { createDebugPanel } from '../learning/debug-panel.js';
import { LEARNING_COPY } from '../learning/learning-content.js';
import { playCrewHuddle } from '../learning/crew-huddle.js';

/**
 * The Triangle Workshop, between the opening on the site (intro-screen.js) and the crane's how-to-play:
 *   the hook, part 2: the crew huddle over the plan at the worktable ("Are all the triangles the same?"), the camera
 *   pushes in on the plan and the site gives way to the worktable; the blueprint unrolls and L01 begins;
 *   the lesson: all 33 screens in order (js/learning/), each played to its end;
 *   the hand-back: "Build the bridge" fades the sheet and the table, the same site comes back under them (crane,
 *   yard, operator) and the crane's how-to-play follows once, then task 1.
 *
 * Progress: a screen counts as done only when the flow played it to its end (onScreenDone). The lesson is granted
 * (progress.completeLesson) only when every screen is done in a normal visit and the summary's call to action was
 * pressed. A review / dev visit (?debug=1, ?dev=1) can jump anywhere and still reaches the how-to-play, but never
 * grants anything. A screen that fails shows Retry (the flow), never a skip forward.
 *
 * Skip Intro (one key for the opening and the huddle): payload.skipIntro (pressed during the opening) or the key
 * pressed during the huddle ends the hook and opens L01 with the worktable ready.
 *
 * Every visit owns its run: exit() cancels it; the move on to the how-to-play happens only from the same visit.
 */
export function createLearningScreen({
  els, audio, voice, camera, triangles, feedback, builder, fx, gameState, screenManager, progress, scene, skipIntro,
  review = { enabled: false, startLesson: null, qa: false, failOnce: null }, learningNext = 'how-to-play',
}) {
  const scope = createSequenceScope();
  let board = null;
  let canvas = null;
  let flow = null;
  let debugPanel = null;
  let onKey = null;
  let backdrop = null;
  let handBack = null;            // the GSAP timeline of the hand-back to the site

  /** The world cross-fades to the worktable: the canal, crane and yard go, the table comes. */
  async function enterWorkshop({ settle = false, signal }) {
    els.crane.classList.add('is-away');
    els.platform.classList.add('is-away');
    if (backdrop) return;
    backdrop = new Image();
    backdrop.className = 'learning-backdrop';
    backdrop.src = BOARD.backdrop;
    backdrop.alt = '';
    backdrop.draggable = false;
    els.workshop.prepend(backdrop);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (settle) backdrop.classList.add('is-settling');
    backdrop.classList.add('is-on');
    await wait(settle ? 1200 : 900, signal);
    scene?.setSiteVisible(false);            // the table covers the site: its water and wildlife rest
  }

  /** The lesson is done: the sheet and the table fade off the site, which is back under them (crane, yard, cab). */
  async function leaveWorkshop(signal) {
    scene?.setSiteVisible(true);
    els.crane.classList.remove('is-away');
    builder.show();
    // The pontoon rises out of the canal again as the sheet fades, and the frames fall back onto it one by one.
    triangles.hidePlatform();
    const yard = triangles.enterPlatform().then(() => triangles.showIntroPile());
    const leaving = [board?.root, backdrop].filter(Boolean);
    handBack?.kill();
    handBack = timeline();
    if (handBack) handBack.to(leaving, { opacity: 0, duration: 0.8, ease: 'power2.in' });
    await camera.focus({ x: 960, y: 560, scale: 1.12, duration: 0 }).catch(() => {});
    camera.reset(1400, signal).catch(() => {});
    audio.play('whoosh');
    await timelineFinished(handBack);
    handBack = null;
    board?.destroy();
    board = null;
    canvas = null;
    backdrop?.remove();
    backdrop = null;
    await yard;                         // every frame is down before the celebration (its sounds never over the plonks)
  }

  /** The huddle, unless Skip Intro was pressed already; the key then ends the talk instead. */
  async function huddle(signal, skipped) {
    if (skipped) { skipIntro?.hide(); return enterWorkshop({ signal }); }
    const skip = new AbortController();
    skipIntro?.show();
    skipIntro?.arm(() => skip.abort());
    try {
      await playCrewHuddle({
        // On the world's shake layer, so the scene covers the crane and the yard.
        hostEl: els.workshop.parentElement, audio, signal, skipSignal: skip.signal, lines: LEARNING_COPY.huddle, skipLabel: null,
        say: (text, { anchor, tail }) => feedback.showBubble(text, { anchor, tail, speaker: 'crew', minTop: 24 }).finished
          .then(() => wait(300, signal)).then(() => feedback.hideBubble()),
        hush: () => { voice.stop(); feedback.hideBubble({ instant: true }); },
        onTable: () => enterWorkshop({ settle: true, signal }),
      });
    } finally {
      skipIntro?.hide();
    }
    return undefined;
  }

  function installReviewPanel() {
    if (!review.enabled) return;
    debugPanel = createDebugPanel({ hostEl: els.hud, flow });
    // The review aid only: the D key shows / hides the screen list with Back and Next.
    onKey = (event) => {
      if (event.key !== 'd' && event.key !== 'D') return;
      if (event.target && /input|textarea|select/i.test(event.target.tagName)) return;
      if (debugPanel) { debugPanel.destroy(); debugPanel = null; flow?.setManual(false); }
      else if (flow) { debugPanel = createDebugPanel({ hostEl: els.hud, flow }); flow.setManual(true); }
    };
    window.addEventListener('keydown', onKey);
  }

  async function run(signal, visit, payload) {
    const lessonStart = review.enabled ? (payload?.lesson ?? review.startLesson ?? null) : null;
    try {
      camera.reset(600).catch(() => {});
      builder.show();
      await triangles.clearIntroPile();                         // the yard empties as the scene changes
      builder.hide();                                           // he climbs down from the cab...
      audio.setMusicMode('workshop');                           // softer music under the narration (a crossfade)
      // ...and joins the crew at the plan table: they talk it through, then the camera pushes in on the plan and the
      // worktable comes under it (Skip Intro, or a review jump, goes straight to the table).
      await huddle(signal, Boolean(payload?.skipIntro || lessonStart));
      if (signal.aborted) return;
      board = createWorkshopBoard({ hostEl: els.workshop, voice, audio });
      board.root.classList.add('is-lowered');
      canvas = createTriangleCanvas({ host: board.stageEl, width: BOARD.canvas.width, height: BOARD.canvas.height, audio });
      // ...the site gives way to the worktable, the rolled blueprint lies there and unrolls.
      await enterWorkshop({ settle: false, signal });
      board.ready();
      await board.rise({ signal });
      flow = createLearningFlow({ board, canvas, audio, fx, gameState, qa: review.qa, manual: review.enabled, failOnce: review.failOnce });
      installReviewPanel();
      let start = lessonStart;
      // Played until every screen is done in a normal visit (a gap can only come from a review jump; it never
      // happens to a learner, but if it did, the first screen not done would be played, never skipped).
      for (;;) {
        const result = await flow.run(start, { onScreenDone: (id) => progress.markScreenDone(id) });
        if (signal.aborted || !result.finished) return;
        if (progress.completeLesson({ via: 'summary-cta' }) || progress.reviewMode) break;
        start = flow.screens.find((s) => !progress.doneIds.includes(s.id))?.id ?? null;
        console.error('[learning] screens not played to their end:', start);
        if (!start) return;
      }
      // "Build the bridge": back to the site, the crane's how-to-play next.
      audio.setMusicMode('site');
      await leaveWorkshop(signal);
      builder.cheer();
      await wait(900, signal);
      await screenManager.goWhenReady(learningNext, null, { fromScreen: 'learning', fromVisit: visit, signal });
    } catch (error) {
      if (!isAbortError(error)) console.error('[learning]', error);
    }
  }

  return {
    /** payload: { skipIntro } (Skip Intro during the opening) or, in a review visit, { lesson } (open on that screen). */
    async enter(payload) {
      const signal = scope.signal;                     // this visit's: captured before anything is awaited
      const visit = screenManager.visit;
      holdWidgetImages();
      run(signal, visit, payload);
    },
    async exit() {
      scope.cancel();
      handBack?.kill();
      handBack = null;
      skipIntro?.hide();
      flow?.stop();
      flow = null;
      debugPanel?.destroy();
      debugPanel = null;
      if (onKey) { window.removeEventListener('keydown', onKey); onKey = null; }
      board?.destroy();
      board = null;
      canvas = null;
      audio.setMusicMode('site');
      scene?.setSiteVisible(true);
      backdrop?.remove();
      backdrop = null;
      els.crane.classList.remove('is-away');
      els.platform.classList.remove('is-away');
      builder.show();
      voice.stop();
      await feedback.hideBubble();
      if (!triangles.pileItems().length) triangles.showIntroPile();
    },
  };
}
