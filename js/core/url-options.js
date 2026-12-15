/**
 * What the page's address may change, read once at boot (a pure function, so the query audit is a unit test).
 *
 * A learner's visit has no options: it always starts at the title and plays the whole journey. Everything that
 * jumps (a screen, a lesson screen, a task) is honoured only in a review visit, ?debug=1 (the lesson's manual review
 * mode) or ?dev=1 (the developer panel), and a review visit never grants the lesson or saves anything: its jumps are
 * kept apart from the journey's progress (js/core/session-progress.js).
 *
 *   ?debug=1 | ?dev=1      review visit (jumps allowed, nothing granted)
 *   &start=<screen>        after Play, open that screen: intro, learning, how-to-play, gameplay, complete
 *   &lesson=L07            open the lesson on that screen (implies start=learning)
 *   &task=3                open the building tasks on task 3 (implies start=gameplay)
 *   ?qa=1                  read-only hooks for the QA scripts (window.__learning, window.__bridgeGame)
 *   &fail=L05              with qa: that lesson screen fails once, to test the Retry state
 *   ?vo=0, ?vorate=2, ?speech=1   narration options for testing (read by js/core/voice-manager.js)
 *   ?lan=xx                the language (js/i18n.js), when locales.json has it
 * Anything else, or any jump without a review flag, is ignored (and reported in `ignored`).
 */
export const START_SCREENS = Object.freeze(['intro', 'learning', 'how-to-play', 'gameplay', 'complete']);
const KNOWN = new Set(['debug', 'dev', 'start', 'lesson', 'task', 'qa', 'fail', 'vo', 'vorate', 'speech', 'lan']);
const JUMPS = ['start', 'lesson', 'task', 'fail'];

/** URLSearchParams where it exists; a small reader of the same shape elsewhere (the JavaScriptCore test runner). */
function readParams(search) {
  if (typeof URLSearchParams === 'function') return new URLSearchParams(search);
  const map = new Map();
  for (const part of String(search).replace(/^\?/, '').split('&').filter(Boolean)) {
    const [name, value = ''] = part.split('=').map((x) => decodeURIComponent(x.replace(/\+/g, ' ')));
    if (!map.has(name)) map.set(name, value);
  }
  return { get: (name) => (map.has(name) ? map.get(name) : null), has: (name) => map.has(name), keys: () => map.keys() };
}

export function parseOptions(search, { lessonIds = [], taskCount = 6, debugBuild = false } = {}) {
  const params = readParams(search ?? '');
  const flag = (name) => params.get(name) === '1';
  const dev = flag('dev');
  const debug = flag('debug');
  const review = dev || debug;
  const qa = flag('qa') || debugBuild;
  const ignored = [];
  for (const name of params.keys()) if (!KNOWN.has(name)) ignored.push(name);

  let start = null;
  let lesson = null;
  let task = null;
  let failOnce = null;
  if (review) {
    const wanted = params.get('start');
    if (wanted && START_SCREENS.includes(wanted)) start = wanted;
    else if (wanted) ignored.push('start');
    const id = params.get('lesson');
    if (id && lessonIds.includes(id)) { lesson = id; start = 'learning'; } else if (id) ignored.push('lesson');
    const n = Number(params.get('task'));
    if (params.has('task')) {
      if (Number.isInteger(n) && n >= 1 && n <= taskCount) { task = n; start = start === 'complete' ? start : 'gameplay'; } else ignored.push('task');
    }
  } else {
    for (const name of JUMPS) if (params.has(name) && name !== 'fail') ignored.push(name);
  }
  if (params.has('fail')) {
    const id = params.get('fail');
    if (qa && lessonIds.includes(id)) failOnce = id; else ignored.push('fail');
  }
  return Object.freeze({ dev, debug, review, qa, start, lesson, task, failOnce, ignored: Object.freeze(ignored) });
}
