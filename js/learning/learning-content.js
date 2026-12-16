/**
 * The Triangle Workshop, screen by screen. Only data lives here: the maths, wording, questions, answers and
 * feedback lines; one flow (js/learning/learning-flow.js) renders and runs every screen from it.
 *
 * Every word is a key of locales/locales.json (T('key')): the English is there, never here. Cue phrases (the word
 * on which a highlight fires, `cues` / `cue*`) and key words (`focus`) are keys too, because they must be words of the
 * line as it is said in the learner's language.
 *
 * Wording follows the source deck ("Triangles.pdf") with the corrections of the screenshot QA sheet
 * (Beaver_Learning_Bug_Sheet, 09 Dec 2026): full definitions on one line, full shape names ("Scalene Triangle"),
 * exact instructions, spoken feedback for right and wrong answers, help after three tries (a drag too).
 *
 * Triangle specs (see triangle-model.js): sides [AB, BC, CA] in cm are the deck's left / bottom / right labels;
 * angles [A, B, C] are its top / left / right labels; pts are explicit cm coordinates.
 * The triangle carries over from screen to screen (`keep`), so nothing changes shape by itself: a screen keeps
 * the learner's own triangle when it has the `requires` classification; `fresh: true` clears the card and draws
 * a new example explicitly. `layout` frames the shape with the camera (never by moving its corners).
 */
import { T } from '../core/i18n-bridge.js';

export const LEARNING_COPY = Object.freeze({
  workshopTitle: T('lessonTitle'),
  /** The opening (bug sheet L-01), before the lesson: the operator in his cab on the site, two lines only
   *  (js/screens/intro-screen.js); the crew's huddle asks the question and ends on "No! They're all different types." and "Let's study them."
   *  (so the sheet adds no line of its own); the blueprint unrolls and the lesson's own L01 follows. */
  intro: Object.freeze([T('introBridge'), T('introFrames')]),
  /** The crew's huddle at the plan table, between the opening and the blueprint (js/learning/crew-huddle.js): who
   *  speaks (builder = yellow hat, centre; left = blue hat; right = red hat) and what, one bubble at a time. */
  huddle: Object.freeze([
    Object.freeze({ speaker: 'builder', text: T('huddlePlan') }),
    Object.freeze({ speaker: 'left', text: T('huddleFull') }),
    Object.freeze({ speaker: 'right', text: T('huddleSame') }),
    Object.freeze({ speaker: 'builder', text: T('huddleTypes'), reply: true }),   // the answer: straight in
    Object.freeze({ speaker: 'builder', text: T('huddleStudy') }),
  ]),
  skip: T('btnSkipIntro'),
  check: T('btnCheck'),
  continue: T('btnContinue'),
  next: T('btnNext'),
  retry: T('btnRetry'),
  retryTitle: T('lessonRetryTitle'),
  retryText: T('lessonRetryText'),
  praise: Object.freeze([T('praiseGreatJob'), T('praiseAmazing')]),
  feedback: Object.freeze({
    correct: T('fbCorrect'),
    retry: T('fbRetry'),
    assist: T('fbAssist'),
    lengths: T('fbLengths'),
    angles: T('fbAngles'),
    both: T('fbBoth'),
  }),
  /** Words a drag's worked answer lights its reason on ("I moved this vertex until ... the same length"). */
  explainCues: Object.freeze({
    vertex: T('cueThisVertex'),
    isosceles: T('cueSameLength'), equilateral: T('cueSameLength'), right: T('cueSquareCorner'), obtuse: T('cueWider'),
  }),
});

/** Name tags: the full name under a shape, and the short tag an answer becomes. */
export const SHAPE_NAMES = Object.freeze({
  scalene: T('nameScalene'), isosceles: T('nameIsosceles'), equilateral: T('nameEquilateral'),
  acute: T('nameAcute'), right: T('nameRight'), obtuse: T('nameObtuse'),
});
export const SHAPE_TAGS = Object.freeze({
  scalene: T('tagScalene'), isosceles: T('tagIsosceles'), equilateral: T('tagEquilateral'),
  acute: T('tagAcute'), right: T('tagRight'), obtuse: T('tagObtuse'),
});

const SCALENE_546 = Object.freeze({ sides: [5, 6, 4] });            // left 5, bottom 6, right 4 (PDF L04)
const EQUILATERAL_5 = Object.freeze({ angles: [60, 60, 60], base: 5 });
const RIGHT_ISOSCELES = Object.freeze({ pts: [[0, 5], [0, 0], [5, 0]] });   // 5 / 5 / 7.1 with the 90° at B (PDF L18)

const SIDE_OPTIONS = Object.freeze([SHAPE_TAGS.scalene, SHAPE_TAGS.isosceles, SHAPE_TAGS.equilateral]);
const ANGLE_OPTIONS = Object.freeze([SHAPE_TAGS.acute, SHAPE_TAGS.right, SHAPE_TAGS.obtuse]);

export const LEARNING_SCREENS = Object.freeze([
  /* ---- Recall ---- */
  { id: 'L01', kind: 'draw', triangle: { sides: [5, 6, 5] }, fresh: true,
    narration: T('l01Narration'), cueShape: T('l01CueTriangle') },
  { id: 'L02', kind: 'count', triangle: { sides: [5, 6, 5] }, keep: true,
    narration: T('l02Narration'), focus: T('l02Focus'), cueCount: T('l02CueThree') },
  // Three different triangles are drawn left to right; on "Let's explore them!" the camera moves into the first.
  { id: 'L03', kind: 'types', layout: 'wide',
    figures: [SCALENE_546, { sides: [5.6, 3.6, 5.6] }, { sides: [4.6, 4.6, 4.6] }],
    next: { triangle: SCALENE_546, layout: 'center', zoom: 1.2 },
    narration: T('l03Narration'), cueExplore: T('l03CueExplore') },

  /* ---- Sides ---- */
  { id: 'L04', kind: 'measureSides', zoom: 1.2, triangle: SCALENE_546, keep: true,
    narration: T('l04Narration'), focus: T('l04Focus') },
  { id: 'L05', kind: 'question', triangle: SCALENE_546, keep: true, layout: 'stack',
    show: { sideLabels: true },
    question: {
      prompt: T('l05Prompt'),
      options: [T('l05OptDifferent'), T('l05OptTwo'), T('l05OptAll')],
      correct: T('l05OptDifferent'),
      reinforce: 'sides',
      right: T('l05Right'),
      wrong: LEARNING_COPY.feedback.lengths,
    } },
  { id: 'L06', kind: 'discover', triangle: SCALENE_546, keep: true,
    show: { sideLabels: true }, tones: ['orange', 'green', 'purple'],
    badge: SHAPE_NAMES.scalene, tone: 'scalene', cues: { highlight: T('l06CueHighlight'), name: T('l06CueName') },
    narration: T('l06Narration'), focus: T('l06Focus') },
  { id: 'L07', kind: 'drag', triangle: SCALENE_546, keep: true, goal: 'isosceles', hintVertex: 0,
    show: { sideLabels: true, ticks: true },
    narration: T('l07Narration'), instruction: T('l07Instruction'),
    success: { narration: T('l07Success'), praise: LEARNING_COPY.praise[0] },
    assisted: { explain: T('l07Explain'), narration: T('l07Assisted') } },
  { id: 'L08', kind: 'discover', triangle: { sides: [5, 6, 5] }, keep: true, requires: 'isosceles',
    show: { sideLabels: true, ticks: true }, highlightEqual: true,
    badge: SHAPE_NAMES.isosceles, tone: 'isosceles', cues: { highlight: T('l08CueHighlight'), name: T('l08CueName') },
    narration: T('l08Narration'), focus: T('l08Focus') },
  { id: 'L09', kind: 'drag', triangle: { pts: [[2.65, 4.24], [0, 0], [5.3, 0]] }, keep: true, requires: 'isosceles', goal: 'equilateral', hintVertex: 0,
    show: { sideLabels: true, ticks: true },
    narration: [T('l09Narration'), T('l09FindOut')],
    instruction: T('l09Instruction'),
    success: { narration: T('l09Success'), praise: LEARNING_COPY.praise[1] },
    assisted: { explain: T('l09Explain'), narration: T('l09Assisted') } },
  { id: 'L10', kind: 'discover', triangle: { sides: [5, 5, 5] }, keep: true, requires: 'equilateral',
    show: { sideLabels: true, ticks: true }, highlightEqual: true,
    badge: SHAPE_NAMES.equilateral, tone: 'equilateral', cues: { highlight: T('l10CueHighlight'), name: T('l10CueName') },
    narration: T('l10Narration'), focus: T('l10Focus') },

  /* ---- Recall and checkpoints on sides ---- */
  { id: 'R01', kind: 'recall', layout: 'wide', by: 'sides',
    figures: [
      { spec: { sides: [5, 6, 4] }, name: SHAPE_TAGS.scalene, tone: 'scalene', cue: T('r01CueScalene') },
      { spec: { sides: [5, 6, 5] }, name: SHAPE_TAGS.isosceles, tone: 'isosceles', cue: T('r01CueIsosceles') },
      { spec: { sides: [5, 5, 5] }, name: SHAPE_TAGS.equilateral, tone: 'equilateral', cue: T('r01CueEquilateral') },
    ],
    narration: T('r01Narration') },
  // An inspection board: every triangle is on view at once, in an order that never lines up with the trays.
  { id: 'CFU01', kind: 'sort',
    narration: T('cfu01Narration'),
    // One deck, swiped card by card into the trays round it: two cards for each tray, dealt in a fresh random order
    // every time (learning-flow.js dealShuffled), the next answer never the one before it.
    cards: [
      { id: 'A', spec: { sides: [5, 7, 5] }, answer: 'isosceles' },
      { id: 'B', spec: { sides: [3, 5, 6] }, answer: 'scalene' },
      { id: 'C', spec: { sides: [6, 6, 6] }, answer: 'equilateral' },
      { id: 'E', spec: { sides: [4, 7, 5] }, answer: 'scalene' },
      { id: 'F', spec: { sides: [4, 4, 4] }, answer: 'equilateral' },
      { id: 'D', spec: { sides: [6, 4, 6] }, answer: 'isosceles' },
    ],
    bins: [{ id: 'scalene', label: SHAPE_TAGS.scalene }, { id: 'isosceles', label: SHAPE_TAGS.isosceles }, { id: 'equilateral', label: SHAPE_TAGS.equilateral }],
    wrong: LEARNING_COPY.feedback.lengths,
    success: T('cfu01Success') },
  { id: 'CFU02', kind: 'drag', triangle: SCALENE_546, fresh: true, goal: 'isosceles', hintVertex: 0, hintAfterMs: 20000,
    show: { sideLabels: true, ticks: true },
    narration: T('cfu02Narration'),
    success: { badge: SHAPE_NAMES.isosceles, tone: 'isosceles', narration: T('cfu02Success'), highlightEqual: true, name: T('cfu02CueName') },
    assisted: { explain: T('l07Explain'), narration: T('cfu02Assisted') } },

  /* ---- From sides to angles ---- */
  // A callback to the three kinds by sides (lengths only, no angle marks); then "But what about their angles?",
  // the camera moves into the first and a "?" appears in each of its corners.
  { id: 'T01', kind: 'bridgeAngles', layout: 'wide',
    figures: [{ spec: EQUILATERAL_5 }, { spec: { sides: [3.5, 6.5, 4] } }, { spec: { pts: [[0, 4], [0, 0], [4, 0]] } }],
    next: { triangle: EQUILATERAL_5, layout: 'center', zoom: 1.2 },
    narration: [T('t01Narration'), T('t01Angles')], focusFirst: T('t01FocusSides'), cueAngles: T('t01CueAngles') },

  /* ---- Angles ---- */
  { id: 'L11', kind: 'measureAngles', zoom: 1.2, triangle: EQUILATERAL_5, keep: true, questionMarks: true,
    narration: T('l11Narration') },
  { id: 'L12', kind: 'question', triangle: EQUILATERAL_5, keep: true, layout: 'stack',
    show: { angleArcs: true, angleLabels: true },
    question: {
      prompt: T('l12Prompt'),
      options: [T('l12OptAcute'), T('l12OptRight'), T('l12OptObtuse')],
      correct: T('l12OptAcute'),
      reinforce: 'angles',
      right: LEARNING_COPY.feedback.correct,
      wrong: LEARNING_COPY.feedback.angles,
    } },
  { id: 'L13', kind: 'compare90', triangle: EQUILATERAL_5, keep: true,
    show: { angleArcs: true, angleLabels: true },
    narration: T('l13Narration'), focus: T('l13Focus'), cueCompare: T('l13CueCompare') },
  { id: 'L14', kind: 'discover', triangle: EQUILATERAL_5, keep: true, requires: 'acute',
    show: { angleArcs: true, angleLabels: true }, highlightAngles: [0, 1, 2],
    badge: SHAPE_NAMES.acute, tone: 'acute', cues: { highlight: T('l14CueHighlight'), name: T('l14CueName') },
    narration: T('l14Narration'), focus: T('l14Focus') },
  // The same triangle the learner has been looking at: its angles change only under the learner's own drag.
  { id: 'L15', kind: 'drag', triangle: EQUILATERAL_5, keep: true, requires: 'acute', goal: 'right', hintVertex: 0,
    show: { angleArcs: true, angleLabels: true, square: true },
    narration: T('l15Narration'), instruction: T('l15Instruction'),
    success: { narration: T('l15Success'), praise: LEARNING_COPY.praise[0] },
    assisted: { explain: T('l15Explain'), narration: T('l15Assisted') } },
  { id: 'L16', kind: 'discover', triangle: { angles: [55, 90, 35], base: 5 }, keep: true, requires: 'right',
    show: { angleArcs: true, angleLabels: true, square: true }, highlightAngles: 'right',
    badge: SHAPE_NAMES.right, tone: 'right', cues: { highlight: T('l16CueHighlight'), name: T('l16CueName') },
    narration: T('l16Narration'), focus: T('l16Focus') },
  { id: 'L17', kind: 'drag', triangle: { angles: [55, 90, 35], base: 5 }, keep: true, requires: 'right', goal: 'obtuse', hintVertex: 0,
    show: { angleArcs: true, angleLabels: true, square: true },
    narration: T('l17Narration'), instruction: T('l17Instruction'),
    success: { narration: T('l17Success'), praise: LEARNING_COPY.praise[0] },
    assisted: { explain: T('l17Explain'), narration: T('l17Assisted') } },
  { id: 'L18', kind: 'discover', triangle: { angles: [110, 40, 30], base: 7 }, keep: true, requires: 'obtuse',
    show: { angleArcs: true, angleLabels: true }, highlightAngles: 'obtuse',
    badge: SHAPE_NAMES.obtuse, tone: 'obtuse', cues: { highlight: T('l18CueHighlight'), name: T('l18CueName') },
    narration: T('l18Narration'), focus: T('l18CueHighlight') },

  /* ---- Recall and checkpoints on angles ---- */
  { id: 'R02', kind: 'recall', layout: 'wide', by: 'angles',
    figures: [
      { spec: { angles: [65, 70, 45], base: 5 }, name: SHAPE_TAGS.acute, tone: 'acute', cue: T('r02CueAcute') },
      { spec: { angles: [60, 90, 30], base: 4 }, name: SHAPE_TAGS.right, tone: 'right', cue: T('r02CueRight') },
      { spec: { angles: [110, 40, 30], base: 6 }, name: SHAPE_TAGS.obtuse, tone: 'obtuse', cue: T('r02CueObtuse') },
    ],
    narration: T('r02Narration') },
  { id: 'CFU03', kind: 'multi',
    narration: T('cfu03Narration'),
    cards: [
      { id: 'A', spec: { angles: [60, 50, 70], base: 5 } },
      { id: 'B', spec: { angles: [90, 40, 50], base: 6 } },
      { id: 'C', spec: { angles: [100, 40, 40], base: 6 } },
      { id: 'D', spec: { angles: [60, 60, 60], base: 5 } },
    ],
    correct: ['A', 'D'],
    wrong: T('cfu03Wrong'),
    success: T('cfu03Success') },
  { id: 'CFU04', kind: 'drag', triangle: { angles: [70, 60, 50], base: 5.6 }, fresh: true, goal: 'right', hintVertex: 0, hintAfterMs: 20000,
    show: { angleArcs: true, angleLabels: true, square: true },
    narration: T('cfu04Narration'),
    success: { badge: SHAPE_NAMES.right, tone: 'right', narration: T('cfu04Success'), highlightAngles: 'right', name: T('cfu04CueName') },
    assisted: { explain: T('l15Explain'), narration: T('cfu04Assisted') } },

  /* ---- Both ---- */
  // A fresh triangle big on the left, the answers stacked on the right: sides first (angles hidden), then its angles.
  // The right answer jumps onto the lane under the shape as its tag; at L21 the two tags move under the centred shape.
  { id: 'L19', kind: 'classify', triangle: RIGHT_ISOSCELES, fresh: true, layout: 'split', step: 'sides',
    show: { sideLabels: true, ticks: true },
    question: {
      prompt: T('l19Prompt'),
      options: SIDE_OPTIONS,
      correct: SHAPE_TAGS.isosceles,
      reinforce: 'equalSides',
      right: T('l19Right'),
      wrong: LEARNING_COPY.feedback.lengths,
    } },
  { id: 'L20', kind: 'classify', triangle: RIGHT_ISOSCELES, keep: true, layout: 'split', step: 'angles',
    show: { sideLabels: true, ticks: true, angleLabels: true, angleArcs: true, square: true },
    question: {
      prompt: T('l20Prompt'),
      options: ANGLE_OPTIONS,
      correct: SHAPE_TAGS.right,
      reinforce: 'rightAngle',
      right: T('l20Right'),
      wrong: LEARNING_COPY.feedback.angles,
    } },
  { id: 'L21', kind: 'dualTags', layout: 'center', triangle: RIGHT_ISOSCELES, keep: true,
    show: { sideLabels: true, ticks: true, angleLabels: true, angleArcs: true, square: true },
    tags: [{ text: SHAPE_TAGS.isosceles, tone: 'isosceles', by: 'sides' }, { text: SHAPE_TAGS.right, tone: 'right', by: 'angles' }],
    cues: { sides: T('l21CueSides'), angles: T('l21CueAngles') },
    narration: T('l21Narration'), focus: T('l21Focus') },
  { id: 'L22', kind: 'dualTags', layout: 'center', triangle: RIGHT_ISOSCELES, keep: true,
    show: { sideLabels: true, ticks: true, angleLabels: true, angleArcs: true, square: true },
    tags: [{ text: SHAPE_TAGS.isosceles, tone: 'isosceles', by: 'sides' }, { text: SHAPE_TAGS.right, tone: 'right', by: 'angles' }],
    cues: { sides: T('l22CueSides'), angles: T('l22CueAngles') },
    narration: T('l22Narration'), focus: T('l22Focus') },

  /* ---- Checkpoints on both ---- */
  { id: 'CFU05', kind: 'classify', triangle: { sides: [4, 7.5, 5.1] }, fresh: true, layout: 'split', step: 'both',
    show: { sideLabels: true },
    narration: T('cfu05Narration'),
    questions: [
      { prompt: T('l19Prompt'), options: SIDE_OPTIONS, correct: SHAPE_TAGS.scalene, reinforce: 'sides', right: LEARNING_COPY.feedback.correct, wrong: LEARNING_COPY.feedback.lengths },
      { prompt: T('l20Prompt'), options: ANGLE_OPTIONS, correct: SHAPE_TAGS.obtuse, reinforce: 'obtuseAngle', right: LEARNING_COPY.feedback.correct, wrong: LEARNING_COPY.feedback.angles, reveal: { angleLabels: true, angleArcs: true } },
    ],
    tags: [{ text: SHAPE_TAGS.scalene, tone: 'scalene', by: 'sides' }, { text: SHAPE_TAGS.obtuse, tone: 'obtuse', by: 'angles' }],
    success: { narration: T('cfu05Success'), cues: { sides: T('cfu05CueSides'), angles: T('cfu05CueAngles') } } },
  // Two triangles, four tags: each triangle takes one tag for its sides and one for its angles.
  { id: 'CFU06', kind: 'label',
    narration: T('cfu06Narration'),
    shapes: [
      { id: 'P', spec: { pts: [[0, 3], [0, 0], [4, 0]] }, answers: ['scalene', 'right'] },
      { id: 'Q', spec: { angles: [120, 30, 30], base: 6.9 }, answers: ['isosceles', 'obtuse'] },
    ],
    tags: [
      { id: 'scalene', text: SHAPE_TAGS.scalene, by: 'sides' },
      { id: 'isosceles', text: SHAPE_TAGS.isosceles, by: 'sides' },
      { id: 'right', text: SHAPE_TAGS.right, by: 'angles' },
      { id: 'obtuse', text: SHAPE_TAGS.obtuse, by: 'angles' },
    ],
    wrong: LEARNING_COPY.feedback.both,
    success: { narration: LEARNING_COPY.feedback.correct, praise: LEARNING_COPY.praise[0] } },   // not the sides-and-angles line: L22 and the recap say it

  /* ---- What we learned (the recap the other lessons end with) ---- */
  { id: 'RECAP', kind: 'recap',
    narration: T('recapNarration'),
    items: [
      { name: SHAPE_TAGS.scalene, tone: 'scalene', text: T('recapRuleScalene'), line: T('recapLineScalene'), spec: { sides: [5, 6, 4] }, labels: 'sides' },
      { name: SHAPE_TAGS.isosceles, tone: 'isosceles', text: T('recapRuleIsosceles'), line: T('recapLineIsosceles'), spec: { sides: [5, 6, 5] }, labels: 'sides' },
      { name: SHAPE_TAGS.equilateral, tone: 'equilateral', text: T('recapRuleEquilateral'), line: T('recapLineEquilateral'), spec: { sides: [5, 5, 5] }, labels: 'sides' },
      // All three angles different, so it is not mistaken for the equilateral card above it.
      { name: T('recapNameAcute'), tone: 'acute', text: T('recapRuleAcute'), line: T('recapLineAcute'), spec: { angles: [65, 70, 45], base: 5 }, labels: 'angles' },
      { name: T('recapNameRight'), tone: 'right', text: T('recapRuleRight'), line: T('recapLineRight'), spec: { angles: [60, 90, 30], base: 4 }, labels: 'angles' },
      { name: T('recapNameObtuse'), tone: 'obtuse', text: T('recapRuleObtuse'), line: T('recapLineObtuse'), spec: { angles: [120, 30, 30], base: 6 }, labels: 'angles' },
    ],
    closing: T('recapClosing'), cueClassified: T('recapCueClassified'), cueBoth: T('recapCueBoth') },
  // The lesson hands over to the game: the bridge on the blueprint is built from the triangles just learned.
  { id: 'SUMMARY', kind: 'handoff',
    narration: [T('summaryFrames'), T('summaryBuild')], focusFirst: T('summaryFocusFrames'), cueBuild: T('summaryCueBuild'),
    cta: T('btnBuildBridge') },
]);

/** Every line the lesson speaks, in order (each has a clip, looked up by its key). */
export const SPOKEN_LINES = Object.freeze((() => {
  const out = [];
  const add = (t) => {
    if (Array.isArray(t)) { t.forEach(add); return; }
    if (typeof t === 'string' && t.trim()) out.push(t.replace(/\s+/g, ' ').trim());
  };
  for (const s of LEARNING_SCREENS) {
    add(s.narration); add(s.instruction);
    for (const q of [s.question, ...(s.questions ?? [])].filter(Boolean)) { add(q.prompt); add(q.right); add(q.wrong); }
    if (typeof s.success === 'string') add(s.success); else add(s.success?.narration);
    add(s.assisted?.explain); add(s.assisted?.narration); add(s.wrong);
    add((s.items ?? []).map((item) => item.line)); add(s.closing);
  }
  add(Object.values(LEARNING_COPY.feedback));
  add(LEARNING_COPY.intro); add(LEARNING_COPY.huddle.map((h) => h.text));
  return [...new Set(out)];
})());
