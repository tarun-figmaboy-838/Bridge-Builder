/**
 * Every learner-facing string of the site and the game, by locale key (locales/locales.json holds the words).
 * All wording comes from the source deck ("Untitled presentation.pdf", pages 3-19); nothing academic is invented here.
 */
import { T } from '../core/i18n-bridge.js';

const sideOrAngle = (property) => T(property === 'sides' ? 'wordSides' : 'wordAngles');

export const COPY = Object.freeze({
  title: {
    eyebrow: T('titleEyebrow'),
    headline: T('titleHeadline'),
    subline: T('titleSubline'),
    start: T('btnStart'),
    play: T('btnPlay'),
  },
  screens: {
    howToPlay: {
      title: T('howToPlayTitle'),
      intro: T('howToPlayIntro'),
      steps: [T('howToPlayStepMove'), T('howToPlayStepPick'), T('howToPlayStepPlace')],
    },
  },
  /** The opening (js/screens/intro-screen.js): the operator in his cab tells the job; the lesson's huddle follows. */
  opening: Object.freeze([T('introBridge'), T('introFrames')]),
  builderName: T('builderName'),
  completion: {
    banner: T('completeBanner'),
    headline: T('completeHeadline'),
    subline: T('completeSubline'),
    /** Said and shown as one line: the headline and the subline (one recorded clip). */
    cheer: T('completeCheer'),
    builderLine: T('completeBuilderLine'),
    badge: T('completeBadge'),
    replay: T('btnReplay'),
    replayHint: T('btnReplayHint'),
    restart: T('btnRestart'),
    restartHint: T('btnRestartHint'),
  },
  controls: {
    title: T('controlsTitle'),
    pick: T('btnPick'),
    drop: T('btnDrop'),
    /** What a screen reader says for each control: the keys by what they do to the hook, the action by its state. */
    aria: {
      region: T('ariaControls'),
      pad: T('ariaPad'),
      up: T('ariaUp'),
      down: T('ariaDown'),
      left: T('ariaLeft'),
      right: T('ariaRight'),
      pick: T('ariaPick'),
      pickOff: T('ariaPickOff'),
      drop: T('ariaDrop'),
      dropReady: T('ariaDropReady'),
      keyboard: T('ariaKeyboard'),
    },
  },
  /** One short line for the step the learner is on. It appears on the task strip only when they have stayed on a
   *  step for a while, or pressed the action button before it could do anything. */
  hints: {
    position: T('hintPosition'),
    lower: T('hintLower'),
    raise: T('hintRaise'),
    pick: T('hintPick'),
    align: T('hintAlign'),
    lowerFrame: T('hintLowerFrame'),
    drop: T('hintDrop'),
    missedSpot: T('hintMissedSpot'),
  },
  feedback: {
    correct: T('gameCorrect'),
    incorrect: T('gameIncorrect'),
    /** Why a frame is not the one asked for, by shape name (the names of the lesson's recap): what this frame is… */
    observe: {
      equilateral: T('observeEquilateral'),
      isosceles: T('observeIsosceles'),
      scalene: T('observeScalene'),
      acute: T('observeAcute'),
      right: T('observeRight'),
      obtuse: T('observeObtuse'),
    },
    /** …and what the task needs (by the kind it asks for). */
    need: {
      isosceles: T('needIsosceles'),
      equilateral: T('needEquilateral'),
      scalene: T('needScalene'),
      acute: T('needAcute'),
      right: T('needRight'),
      obtuse: T('needObtuse'),
    },
  },
  frames: {
    /** A frame's accessible description: its place in the row and the measurements written on it. */
    describe: (number, evidence) => T('frameDescribe', {
      number, property: sideOrAngle(evidence.property),
      first: evidence.labels[0], second: evidence.labels[1], third: evidence.labels[2],
    }),
  },
  progress: (current, total) => T('taskProgress', { current, total }),
});
