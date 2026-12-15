/**
 * Six levels, one per triangle type of the PDF p7 legend, in the deck's build order (PDF pages 11-17;
 * the deck repeats the equilateral task on p13 without adding a beam, so it is played once).
 * Only data lives here; one level engine renders and runs all of them. The words are locale keys (locales/locales.json).
 */
import { T } from '../core/i18n-bridge.js';

/**
 * The same frames as the PDF (p11-17), arranged so no correct frame sits right under its own drop spot:
 * the learner always has to carry it across with the crane (the PDF's middle frames were correct in
 * tasks 1 and 5, directly under their drop spots, so the hook never had to move).
 */
export const OPTION_GROUPS = Object.freeze({
  sides: Object.freeze(['isosceles', 'scalene', 'equilateral']),
  angles: Object.freeze(['acute', 'obtuse', 'right']),
});

export const LEVELS = Object.freeze([
  Object.freeze({
    id: 1,
    instruction: T('task1Instruction'),
    focus: T('task1Focus'),   // key words, shown in the highlight colour
    optionGroup: 'sides',
    correctTriangleId: 'isosceles',
    rule: 'exactlyTwoEqualSides',
    bridgeStage: 'centre-triangle',
  }),
  Object.freeze({
    id: 2,
    instruction: T('task2Instruction'),
    focus: T('task2Focus'),   // key words, shown in the highlight colour
    optionGroup: 'sides',
    correctTriangleId: 'equilateral',
    rule: 'equilateral',
    bridgeStage: 'equal-triangles',
  }),
  Object.freeze({
    id: 3,
    instruction: T('task3Instruction'),
    focus: T('task3Focus'),   // key words, shown in the highlight colour
    optionGroup: 'sides',
    correctTriangleId: 'scalene',
    rule: 'allSidesDifferent',
    bridgeStage: 'top-chord',
  }),
  Object.freeze({
    id: 4,
    instruction: T('task4Instruction'),
    focus: T('task4Focus'),   // key words, shown in the highlight colour
    optionGroup: 'angles',
    correctTriangleId: 'acute',
    rule: 'acute',
    bridgeStage: 'end-posts',
  }),
  Object.freeze({
    id: 5,
    instruction: T('task5Instruction'),
    focus: T('task5Focus'),   // key words, shown in the highlight colour
    optionGroup: 'angles',
    correctTriangleId: 'right',
    rule: 'rightAngle',
    bridgeStage: 'verticals',
  }),
  Object.freeze({
    id: 6,
    instruction: T('task6Instruction'),
    focus: T('task6Focus'),   // key words, shown in the highlight colour
    optionGroup: 'angles',
    correctTriangleId: 'obtuse',
    rule: 'obtuseAngle',
    bridgeStage: 'shoulders',
  }),
]);

export const LEVEL_COUNT = LEVELS.length;
