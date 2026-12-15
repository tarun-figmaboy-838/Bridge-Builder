import { createSequenceScope, wait, isAbortError, prefersReducedMotion } from '../core/motion.js';
import { COPY } from '../data/copy.js';

/**
 * The hook, part 1, on the live site (the crew's huddle at the plan table is part 2, js/screens/learning-screen.js):
 *   establish  the camera drifts in over the canal and settles on the whole site; the pontoon surfaces and the frames
 *              drop onto it one by one;
 *   I01 "We've got a bridge to build!"                    the operator cheers in his cab; the bridge's missing
 *                                                         sections glow on the deck;
 *   I02 "We'll use these triangular frames to build it."  the camera leans toward the yard, he points, and the frames
 *                                                         lift one after another and settle back;
 * then the crew's huddle asks "Are all the triangles the same?", which the lesson answers.
 *
 * The camera moves only between lines and holds still while one is said, so each bubble's tail stays on the
 * operator. Skip Intro (one key for the opening and the huddle) goes straight to L01; it never grants anything.
 * Everything belongs to this visit: exit() cancels it, and the move on happens only from this visit.
 */
const ESTABLISH = Object.freeze([
  { x: 640, y: 600, scale: 1.16 },        // in over the near quay and the canal...
  { x: 900, y: 560, scale: 1.08 },
  { x: 960, y: 540, scale: 1 },           // ...settling on the whole site
]);
const YARD_LEAN = Object.freeze({ x: 1000, y: 640, scale: 1.05, pull: 0.5 });

export function createIntroScreen({ audio, voice, camera, triangles, bridge, feedback, builder, crew, screenManager, skipIntro, nextScreen = 'learning' }) {
  const scope = createSequenceScope();

  /** One line from the cab: the bubble's tail on the operator, gone once it has been said. Stops if the screen is left. */
  async function say(text, signal) {
    const at = camera.project(builder.bubbleAnchor.x, builder.bubbleAnchor.y);
    const line = feedback.showBubble(text, { anchor: { x: at.x + 16, y: at.y } });
    await line.finished;
    if (signal.aborted) throw new DOMException('left', 'AbortError');   // (throwIfAborted is too new for older iPads)
    await wait(300, signal);
    await feedback.hideBubble();
    await wait(200, signal);
  }

  async function run(signal, visit) {
    try {
      const [bridgeLine, framesLine] = COPY.opening;
      const still = prefersReducedMotion();
      triangles.hidePlatform({ instant: true });            // under the water until it surfaces below
      builder.show();
      crew?.show();
      // Establish: a slow drift in over the canal while the pontoon comes up and the frames fall onto it.
      audio.play('whoosh');
      const establishing = still ? camera.reset(0, signal).catch(() => {}) : camera.fly(ESTABLISH, { duration: 2600, signal });
      await wait(still ? 0 : 700, signal);
      await triangles.enterPlatform?.();
      triangles.showIntroPile();
      await establishing;
      await wait(still ? 0 : 450, signal);
      // I01: the job, over the bridge's missing sections.
      bridge.showDemoSpots?.();
      audio.play('sparkle');
      builder.cheer();
      await say(bridgeLine, signal);
      bridge.hideDemoSpots?.();
      // I02: what it is built from: a lean toward the yard, then the frames lift one by one while he points.
      await camera.focus({ ...YARD_LEAN, duration: still ? 0 : 900, signal });
      builder.point();
      const frames = triangles.focusPulseSequence(signal).catch(() => {});
      await say(framesLine, signal);
      await frames;
      skipIntro?.arm(null);
      await screenManager.goWhenReady(nextScreen, null, { fromScreen: 'intro', fromVisit: visit, signal });
    } catch (error) {
      if (!isAbortError(error)) {
        console.error('[intro]', error);
        // Never a dead end: the lesson opens anyway (the huddle sets the scene again).
        screenManager.goWhenReady(nextScreen, null, { fromScreen: 'intro', fromVisit: visit, signal });
      }
    }
  }

  return {
    async enter() {
      const signal = scope.signal;                // this visit's: a later visit gets its own
      const visit = screenManager.visit;
      skipIntro?.show();
      skipIntro?.arm(() => {
        // Skip Intro during the opening: stop here and open the lesson on L01 (no huddle).
        scope.cancel();
        screenManager.goWhenReady(nextScreen, { skipIntro: true }, { fromScreen: 'intro', fromVisit: visit });
      });
      run(signal, visit);
    },
    async exit(next) {
      scope.cancel();
      voice?.stop();                              // a line cut short by Skip Intro stops with it
      if (next !== nextScreen) skipIntro?.hide();   // the huddle keeps the key; anywhere else it goes
      bridge.hideDemoSpots?.();
      await feedback.hideBubble();
    },
  };
}
