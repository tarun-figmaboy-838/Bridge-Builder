import { wait, prefersReducedMotion } from '../core/motion.js';

/**
 * The crew's huddle at the plan table, after the opening and before the blueprint: one painted scene (Figma AI,
 * assets/images/huddle/crew-table-v2.webp, made by tools/huddle_art.py): the title's crew trio on the quay, all
 * three over the bridge plan, the canal behind them still open (no bridge yet, bug sheet C2-03). It is one picture,
 * animated, not a collage:
 *   1. it fades in over the site while the camera settles in;
 *   2. they talk the plan through (LEARNING_COPY.huddle): between lines the camera eases toward the next speaker;
 *      during a line it holds still (so the bubble's tail stays on the speaker) and the speaker's head nods with the
 *      words (a soft-edged copy of the same pixels, lifted a few px; it only moves up, over its own copy);
 *   3. the camera pushes in on the blueprint; the worktable is put under it (onTable) and the scene fades off.
 * Skip ends it at once. Reduced motion: no camera moves or nods, cross-fades only.
 * Scene px are 1536 x 864, shown at 1.25 on the 1920 x 1080 stage. Motion is transform and opacity only.
 */
export const HUDDLE = Object.freeze({
  scene: 'assets/images/huddle/crew-table-v2.webp',
  heads: Object.freeze({
    left: Object.freeze({ src: 'assets/images/huddle/head-left-v2.webp', left: 240, top: 125, width: 300, height: 330 }),
    builder: Object.freeze({ src: 'assets/images/huddle/head-builder-v2.webp', left: 580, top: 60, width: 330, height: 360 }),
    right: Object.freeze({ src: 'assets/images/huddle/head-right-v2.webp', left: 1030, top: 130, width: 300, height: 320 }),
  }),
});
export const HUDDLE_IMAGES = [HUDDLE.scene, ...Object.values(HUDDLE.heads).map((head) => head.src)];

const SCENE = { width: 1536, height: 864 };
const STAGE = { width: 1920, height: 1080 };
const BASE = STAGE.width / SCENE.width;
/** Each speaker's bubble: its tail ends on the hat (scene px), never over a face; `tail` as feedback.showBubble's.
 *  The builder's hat nearly touches the top, so his bubble sits up and to his right. */
const SPEAKERS = Object.freeze({
  builder: { tip: { x: 878, y: 186 }, tail: { at: 0.12, lean: -1, dx: -40 } },     // on the brim: room above for the pop
  left: { tip: { x: 382, y: 150 }, tail: { at: 0.5, lean: -1 } },
  right: { tip: { x: 1196, y: 160 }, tail: { at: 0.5, lean: -1 } },
});
/** Where the camera looks while each one talks (scene px) and how far in; the plan's centre for the push. */
const LOOK = Object.freeze({
  start: { x: 768, y: 432, zoom: 1.04 },
  builder: { x: 760, y: 380, zoom: 1.05 },
  left: { x: 610, y: 400, zoom: 1.06 },
  right: { x: 920, y: 400, zoom: 1.06 },
  plan: { x: 766, y: 690, zoom: 2.6 },
});
const EASE_IN_OUT = 'cubic-bezier(0.45, 0, 0.2, 1)';
/** A reply follows the line it answers this long after its voice ends (the question's bubble stays up till then). */
const REPLY_AFTER_MS = 100;
const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.25, 1)';

/** The rig's place for a look: `zoom` about the scene point, kept inside the stage (no edge ever shows). */
function framing({ x, y, zoom }) {
  const k = BASE * zoom;
  const clamp = (v, min) => Math.min(0, Math.max(min, v));
  const tx = clamp(STAGE.width / 2 - k * x, STAGE.width - k * SCENE.width);
  const ty = clamp(STAGE.height / 2 - k * y, STAGE.height - k * SCENE.height);
  return { k, tx, ty, transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${k.toFixed(4)})` };
}
/** A scene point on the stage under a framing. */
const onStage = (f, p) => ({ x: Math.round(f.tx + f.k * p.x), y: Math.round(f.ty + f.k * p.y) });

/**
 *   hostEl     where the scene is mounted (the world's shake layer: over the whole site, crane included; under the HUD
 *              and the bubbles);
 *   lines      [{ speaker: 'builder' | 'left' | 'right', text, reply? }] (reply: it answers the line before, at once);
 *   say(text, { anchor, tail, hold?, keep? })  one line in a speech bubble; resolves once it has been read and is gone
 *              (`hold` ms after its voice; `keep`: left up for the next bubble to replace);
 *   hush()     takes the bubble away at once (Skip);
 *   onTable()  the push is nearly in: put the worktable under the scene (returns a promise, awaited at the end);
 *   skipLabel  the Skip button's text, or null for no button of its own (the integrated journey has one Skip Intro
 *              action for the opening and the huddle: it aborts `skipSignal`, which ends the huddle like Skip).
 */
export async function playCrewHuddle({ hostEl, audio, signal, lines = [], say, hush, onTable, skipLabel = null, skipSignal = null }) {
  const reduced = prefersReducedMotion();
  const layer = document.createElement('div');
  layer.className = 'ws-huddle';
  layer.innerHTML = `
    <div class="ws-huddle__rig">
      <img class="ws-huddle__scene" src="${HUDDLE.scene}" alt="" draggable="false">
      ${Object.entries(HUDDLE.heads).map(([who, h]) => `<img class="ws-huddle__head" data-who="${who}" src="${h.src}" alt="" draggable="false"
        style="left:${h.left}px;top:${h.top}px;width:${h.width}px;height:${h.height}px">`).join('')}
    </div>
    ${skipLabel ? '<button type="button" class="ws-btn ws-btn--continue ws-huddle__skip"></button>' : ''}`;
  const rig = layer.querySelector('.ws-huddle__rig');
  const skipBtn = layer.querySelector('.ws-huddle__skip');
  if (skipBtn) skipBtn.textContent = skipLabel;
  const heads = Object.fromEntries([...layer.querySelectorAll('.ws-huddle__head')].map((el) => [el.dataset.who, el]));
  hostEl.appendChild(layer);

  const skip = new AbortController();
  // One signal for "stop the talk": Skip (its own button or the journey's Skip Intro) or the screen being left.
  for (const source of [signal, skipSignal]) {
    if (!source) continue;
    if (source.aborted) skip.abort();
    else source.addEventListener('abort', () => skip.abort(), { once: true });
  }
  const both = skip.signal;
  skipBtn?.addEventListener('click', () => { audio?.play?.('uiTap'); skip.abort(); }, { once: true });
  const running = new Set();
  const animate = (el, frames, options) => {
    const a = el.animate(frames, { fill: 'forwards', ...options });
    running.add(a);
    a.finished.catch(() => {}).then(() => running.delete(a));
    return a;
  };
  let look = framing(LOOK.start);
  const moveTo = (target, ms, easing = EASE_IN_OUT) => {
    const next = framing(target);
    const a = animate(rig, [{ transform: look.transform }, { transform: next.transform }], { duration: reduced ? 0 : ms, easing });
    look = next;
    return a.finished.catch(() => {});
  };
  /** The speaker's head nods with the words until `done` settles: up a few px and back, a little out of step. */
  const nod = (who, done) => {
    const el = heads[who];
    if (!el || reduced) return;
    const a = animate(el, [
      { transform: 'translateY(0) scale(1)' },
      { transform: 'translateY(-5px) scale(1.012)', offset: 0.35 },
      { transform: 'translateY(-1px) scale(1.003)', offset: 0.7 },
      { transform: 'translateY(0) scale(1)' },
    ], { duration: 340, iterations: Infinity, easing: 'ease-in-out', fill: 'none' });
    done.finally(() => {
      const t = (a.currentTime ?? 0) % 340;
      a.cancel();
      if (t > 40) animate(el, [{ transform: 'translateY(-3px) scale(1.006)' }, { transform: 'none' }], { duration: 160, easing: 'ease-out', fill: 'none' });
    });
  };

  let table = null;
  try {
    // 1. In: the scene fades up over the site, the camera settling from a touch closer.
    rig.style.transform = framing({ ...LOOK.start, zoom: 1.1 }).transform;
    layer.getBoundingClientRect();
    audio?.play?.('whoosh');
    animate(layer, [{ opacity: 0 }, { opacity: 1 }], { duration: reduced ? 300 : 700, easing: 'ease-out' });
    await Promise.race([moveTo(LOOK.start, reduced ? 0 : 1300, EASE_OUT), aborted(both)]);
    await wait(reduced ? 200 : 300, both);
    // 2. The talk: a bubble at a time; the camera turns to the next speaker between lines, never during one. A reply
    //    (`reply`: the builder's "No! They're all different types." to "Are all the triangles the same?") comes
    //    straight in, as an answer does: the question's bubble gives way to it at once, with no camera turn (every
    //    speaker is in view) and no pause; it came late (user, 16 Dec). A speaker going on is not turned to again.
    let previous = null;
    for (let i = 0; i < lines.length; i += 1) {
      const { speaker, text, reply = false } = lines[i];
      const answered = Boolean(lines[i + 1]?.reply);          // the next line answers this one
      const who = SPEAKERS[speaker] ? speaker : 'builder';
      if (!reply && who !== previous) await Promise.race([moveTo(LOOK[who], 650), aborted(both)]);
      const line = say(text, { anchor: onStage(look, SPEAKERS[who].tip), tail: SPEAKERS[who].tail, ...(answered ? { hold: REPLY_AFTER_MS, keep: true } : {}) });
      nod(who, line);
      await Promise.race([line, aborted(both)]);
      previous = who;
      if (!answered) await wait(180, both);
    }
    // 3. In on the plan: the worktable goes under the scene near the end of the push, and the scene fades off it.
    audio?.play?.('whoosh');
    const push = moveTo(LOOK.plan, reduced ? 0 : 1500, EASE_IN_OUT);
    await Promise.race([wait(reduced ? 0 : 800, both), aborted(both)]);
    table = onTable?.();
    animate(layer, [{ opacity: 1 }, { opacity: 0 }], { duration: reduced ? 400 : 700, easing: 'ease-in' });
    await Promise.race([push, aborted(both)]);
    await Promise.race([wait(reduced ? 400 : 0, both), aborted(both)]);
  } catch (error) {
    hush?.();
    if (signal?.aborted) {                         // the screen was left: nothing more to show
      cleanup();
      throw error;
    }
  }
  // Skipped (or done): the table under it now, the scene cross-faded off.
  if (!table) {
    table = onTable?.();
    await animate(layer, [{ opacity: getComputedStyle(layer).opacity }, { opacity: 0 }], { duration: 350, easing: 'ease-in' }).finished.catch(() => {});
  }
  await table;
  cleanup();

  function cleanup() {
    running.forEach((a) => a.cancel());
    running.clear();
    layer.remove();
  }
}

/** A promise that rejects when `signal` aborts (raced against each step, so Skip stops it mid-move). */
function aborted(signal) {
  return new Promise((_, reject) => {
    if (signal.aborted) reject(new DOMException('skip', 'AbortError'));
    else signal.addEventListener('abort', () => reject(new DOMException('skip', 'AbortError')), { once: true });
  });
}
