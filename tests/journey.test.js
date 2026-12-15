/**
 * The journey's rules, without a browser (Node: `node tests/journey.test.js`; JavaScriptCore: `jsc -m`):
 *   the lesson is granted only after every screen and the summary's call to action, never in a review visit;
 *   the page's address cannot jump anywhere in a learner's visit (the query audit);
 *   the screen manager never loses or replays a navigation (races, stale timers, a screen that fails to open);
 *   the lesson's content: its order, its keys and its cue words.
 */
import './setup-locales.js';
import { test, assert, report } from './harness.js';
import { createSessionProgress } from '../js/core/session-progress.js';
import { parseOptions, START_SCREENS } from '../js/core/url-options.js';
import { createScreenManager } from '../js/core/screen-manager.js';
import { createGameState } from '../js/core/game-state.js';
import { LEARNING_SCREENS, LEARNING_COPY, SPOKEN_LINES } from '../js/learning/learning-content.js';
import { LEVELS } from '../js/data/levels.js';
import { VO_CLIPS } from '../js/data/vo-lines.js';
import { VO_WORD_TIMES } from '../js/data/vo-word-times.js';
import { COPY } from '../js/data/copy.js';

const IDS = LEARNING_SCREENS.map((s) => s.id);
const ORDER = ['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08', 'L09', 'L10', 'R01', 'CFU01', 'CFU02', 'T01',
  'L11', 'L12', 'L13', 'L14', 'L15', 'L16', 'L17', 'L18', 'R02', 'CFU03', 'CFU04', 'L19', 'L20', 'L21', 'L22', 'CFU05',
  'CFU06', 'RECAP', 'SUMMARY'];
const pending = [];
/** An async test: collected, then run in order before the report. */
function testAsync(name, fn) { pending.push([name, fn]); }

/* ---------- The lesson's content ---------- */

test('the lesson keeps its 33 screens in the deck order (L01 ... SUMMARY)', () => {
  assert.deepEqual(IDS, ORDER);
});

test('the six building tasks keep their order: isosceles, equilateral, scalene, acute, right, obtuse', () => {
  assert.deepEqual(LEVELS.map((l) => l.correctTriangleId), ['isosceles', 'equilateral', 'scalene', 'acute', 'right', 'obtuse']);
});

test('isosceles means exactly two equal sides: the definitions say so, and the classes stay apart', () => {
  const rule = LEARNING_SCREENS.find((s) => s.id === 'RECAP').items.find((i) => i.tone === 'isosceles').text;
  assert.ok(/two/i.test(rule) && !/at least/i.test(rule), `recap rule: ${rule}`);
});

test('every line spoken in the journey has a recorded clip (by its locale key), and every clip has word times', () => {
  const lines = [...SPOKEN_LINES, ...COPY.opening, COPY.screens.howToPlay.intro, ...COPY.screens.howToPlay.steps,
    ...LEVELS.map((l) => l.instruction), COPY.feedback.correct, COPY.feedback.incorrect, ...Object.values(COPY.feedback.observe),
    ...Object.values(COPY.feedback.need), COPY.completion.banner, COPY.completion.builderLine, COPY.completion.cheer];
  const missing = lines.filter((text) => !VO_CLIPS[globalThis.I18n.keyOf(text)]);
  assert.deepEqual(missing, []);
  const noTimes = Object.keys(VO_CLIPS).filter((key) => !VO_WORD_TIMES[key]);
  assert.deepEqual(noTimes, []);
});

test('every cue word is a word of the line it fires on (so a highlight can never be lost)', () => {
  const lines = (x) => (Array.isArray(x) ? x : [x]);
  const bad = [];
  const check = (id, phrase, text) => { if (phrase && !String(text ?? '').includes(phrase)) bad.push(`${id}: "${phrase}"`); };
  for (const s of LEARNING_SCREENS) {
    const all = lines(s.narration ?? '').join(' ');
    for (const k of ['cueShape', 'cueCount', 'cueExplore', 'cueMeasure', 'cueCompare', 'focus']) check(s.id, s[k], all);
    check(s.id, s.cueAngles, lines(s.narration)[1]);
    check(s.id, s.focusFirst, lines(s.narration)[0]);
    check(s.id, s.cueBuild, lines(s.narration)[1]);
    check(s.id, s.cueClassified, s.closing);
    check(s.id, s.cueBoth, s.closing);
    for (const c of Object.values(s.cues ?? {})) check(s.id, c, all);
    for (const f of s.figures ?? []) check(s.id, f.cue, all);
    if (s.success?.name) check(s.id, s.success.name, s.success.narration);
    for (const c of Object.values(s.success?.cues ?? {})) check(s.id, c, s.success.narration);
    if (s.assisted?.explain) { check(s.id, LEARNING_COPY.explainCues.vertex, s.assisted.explain); check(s.id, LEARNING_COPY.explainCues[s.goal], s.assisted.explain); }
    for (const it of s.items ?? []) { check(s.id, it.name, it.line); check(s.id, it.text.split(' ')[0], it.line); }
  }
  assert.deepEqual(bad, []);
});

/* ---------- The completion guard ---------- */

test('the lesson is granted only after every screen AND the summary call to action', () => {
  const p = createSessionProgress({ screenIds: IDS });
  assert.equal(p.completeLesson({ via: 'summary-cta' }), false, 'nothing played');
  for (const id of IDS.slice(0, -1)) p.markScreenDone(id);
  assert.equal(p.completeLesson({ via: 'summary-cta' }), false, 'the summary not played');
  p.markScreenDone('SUMMARY');
  assert.equal(p.completeLesson({ via: 'timeout' }), false, 'any other way in is refused');
  assert.equal(p.completeLesson({}), false, 'no reason given is refused');
  assert.equal(p.mayBuild, false);
  assert.equal(p.completeLesson({ via: 'summary-cta' }), true);
  assert.equal(p.lessonCompleted, true);
  assert.equal(p.mayBuild, true);
});

test('a gap is never granted: one screen missed (a review jump) keeps the lesson open', () => {
  const p = createSessionProgress({ screenIds: IDS });
  for (const id of IDS) if (id !== 'CFU03') p.markScreenDone(id);
  assert.equal(p.allScreensDone, false);
  assert.equal(p.completeLesson({ via: 'summary-cta' }), false);
});

test('a review visit (?debug=1 / ?dev=1) never grants the lesson, even played through, but may open the tasks', () => {
  const p = createSessionProgress({ screenIds: IDS, reviewMode: true });
  for (const id of IDS) p.markScreenDone(id);
  assert.equal(p.completeLesson({ via: 'summary-cta' }), false);
  assert.equal(p.lessonCompleted, false);
  assert.equal(p.mayBuild, true);
});

test('unknown screen ids are ignored; the game state mirrors the progress', () => {
  const state = createGameState();
  const p = createSessionProgress({ screenIds: IDS, gameState: state });
  p.markScreenDone('L99');
  p.markScreenDone('L01');
  p.markScreenDone('L01');
  assert.equal(state.get().lessonDone, 1);
  assert.equal(state.get().lessonCompleted, false);
});

test('Build it again keeps the lesson; Start over clears everything', () => {
  const p = createSessionProgress({ screenIds: IDS });
  for (const id of IDS) p.markScreenDone(id);
  p.completeLesson({ via: 'summary-cta' });
  p.completeGame();
  p.resetGame();
  assert.equal(p.lessonCompleted, true);
  assert.equal(p.gameCompleted, false);
  p.resetAll();
  assert.equal(p.lessonCompleted, false);
  assert.equal(p.doneIds.length, 0);
  assert.equal(p.mayBuild, false);
});

/* ---------- The query audit ---------- */

const opts = (search) => parseOptions(search, { lessonIds: IDS, taskCount: LEVELS.length });

test('a learner\'s address jumps nowhere: ?start, ?lesson, ?task and ?fail are ignored without a review flag', () => {
  for (const search of ['?start=gameplay', '?start=complete', '?lesson=SUMMARY', '?task=6', '?start=how-to-play&task=1', '?fail=L01', '?qa=1&start=gameplay']) {
    const o = opts(search);
    assert.equal(o.start, null, `${search}: start`);
    assert.equal(o.lesson, null, `${search}: lesson`);
    assert.equal(o.task, null, `${search}: task`);
    assert.equal(o.review, false, `${search}: review`);
  }
  assert.ok(opts('?start=gameplay').ignored.includes('start'));
});

test('a review visit may jump, only to known places', () => {
  assert.equal(opts('?dev=1&start=how-to-play').start, 'how-to-play');
  assert.equal(opts('?debug=1&lesson=L07').start, 'learning');
  assert.equal(opts('?debug=1&lesson=L07').lesson, 'L07');
  assert.equal(opts('?dev=1&task=3').start, 'gameplay');
  assert.equal(opts('?dev=1&task=3').task, 3);
  assert.equal(opts('?dev=1&task=9').task, null);
  assert.equal(opts('?dev=1&start=nowhere').start, null);
  assert.equal(opts('?dev=1&lesson=X1').lesson, null);
  assert.ok(START_SCREENS.every((name) => opts(`?dev=1&start=${name}`).start === name));
  assert.equal(opts('?debug=0&start=gameplay').start, null, 'debug=0 is not a review visit');
});

test('?fail (the Retry test) works only with ?qa=1 and a real screen id', () => {
  assert.equal(opts('?qa=1&fail=L05').failOnce, 'L05');
  assert.equal(opts('?fail=L05').failOnce, null);
  assert.equal(opts('?qa=1&fail=nope').failOnce, null);
});

/* ---------- The screen manager ---------- */

function makeScreens(log, { failEnter = null, slowEnter = null } = {}) {
  const screen = (name) => ({
    async enter() {
      log.push(`enter:${name}`);
      if (slowEnter === name) await new Promise((r) => setTimeout(r, 30));
      if (failEnter === name) throw new Error(`${name} failed`);
    },
    async exit() { log.push(`exit:${name}`); },
  });
  return screen;
}

testAsync('a navigation asked for during a transition waits instead of being dropped', async () => {
  const log = [];
  const sm = createScreenManager({ gameState: createGameState() });
  const screen = makeScreens(log, { slowEnter: 'a' });
  ['a', 'b'].forEach((n) => sm.register(n, screen(n)));
  const first = sm.go('a');
  assert.equal(await sm.go('b'), false, 'a plain go() during a transition is refused');
  const later = sm.goWhenReady('b');
  await first;
  assert.equal(await later, true);
  assert.equal(sm.currentName, 'b');
});

testAsync('a stale timer cannot navigate a later visit (fromScreen / fromVisit / signal)', async () => {
  const log = [];
  const sm = createScreenManager({ gameState: createGameState() });
  const screen = makeScreens(log);
  ['a', 'b', 'c'].forEach((n) => sm.register(n, screen(n)));
  await sm.go('a');
  const visitA = sm.visit;
  await sm.go('b');
  assert.equal(await sm.goWhenReady('c', null, { fromScreen: 'a' }), false);
  assert.equal(await sm.goWhenReady('c', null, { fromVisit: visitA }), false);
  const aborted = { aborted: true };                 // an aborted signal (JavaScriptCore has no AbortController)
  assert.equal(await sm.goWhenReady('c', null, { signal: aborted }), false);
  assert.equal(sm.currentName, 'b');
  assert.equal(await sm.goWhenReady('c', null, { fromScreen: 'b', fromVisit: sm.visit }), true);
});

testAsync('a screen that fails to open is reported and never leaves the manager stuck', async () => {
  const log = [];
  const errors = [];
  const sm = createScreenManager({ gameState: createGameState(), onError: (error, name) => errors.push(name) });
  const screen = makeScreens(log, { failEnter: 'b' });
  ['a', 'b'].forEach((n) => sm.register(n, screen(n)));
  await sm.go('a');
  assert.equal(await sm.go('b'), false);
  assert.deepEqual(errors, ['b']);
  assert.equal(sm.isTransitioning, false);
  assert.equal(await sm.go('a'), true, 'the journey can still move');
});

testAsync('two waiting navigations from the same screen: only the first goes', async () => {
  const log = [];
  const sm = createScreenManager({ gameState: createGameState() });
  const screen = makeScreens(log, { slowEnter: 'a' });
  ['a', 'b', 'c'].forEach((n) => sm.register(n, screen(n)));
  const opening = sm.go('a');
  const one = sm.goWhenReady('b', null, { fromScreen: 'a' });
  const two = sm.goWhenReady('c', null, { fromScreen: 'a' });
  await opening;
  const results = [await one, await two];
  assert.deepEqual(results, [true, false]);
  assert.equal(sm.currentName, 'b');
});

(async () => {
  for (const [name, fn] of pending) {
    try {
      await fn();
      test(name, () => {});
    } catch (error) {
      test(name, () => { throw error; });
    }
  }
  report('journey');
})();
