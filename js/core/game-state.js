/** The one game state. Modules read it, patch it, and subscribe to changes. */
const INITIAL_STATE = Object.freeze({
  screen: 'boot',
  currentLevelIndex: 0,
  bridgeProgress: 0,          // number of stages built
  craneState: 'locked',
  craneBusy: false,          // a scripted crane motion or sequence is running
  craneX: 0,
  hoistY: 0,
  carriedTriangleId: null,
  hoveredOptionId: null,
  activeSocketId: null,
  isInputLocked: true,
  transition: null,           // name of the running screen/level transition, if any
  audioMuted: false,
  completed: false,
  // The lesson (js/learning/) and the journey's progress (js/core/session-progress.js)
  learningScreen: null,       // the lesson screen on show (L01 ... SUMMARY)
  learningState: null,        // its state (ENTERING, NARRATING, INTERACTING, ..., ERROR)
  learningResults: null,      // per screen: { attempts, assisted, correct }
  learningError: null,        // the screen showing the Retry state, if any
  lessonDone: 0,              // lesson screens played to their end
  lessonCompleted: false,     // granted only by the summary's call to action after every screen (never in review)
  gameCompleted: false,       // the six tasks were finished
  reviewMode: false,          // ?debug=1 / ?dev=1: jumps allowed, nothing is ever granted
});

export function createGameState() {
  let state = { ...INITIAL_STATE };
  const listeners = new Set();

  return {
    get() {
      return state;
    },
    update(patch) {
      let changed = false;
      for (const key of Object.keys(patch)) {
        if (state[key] !== patch[key]) {
          changed = true;
          break;
        }
      }
      if (!changed) return state;
      state = { ...state, ...patch };
      for (const listener of listeners) listener(state, patch);
      return state;
    },
    /** Back to the start, keeping the sound setting (and whatever `overrides` names, e.g. the lesson's progress). */
    reset(overrides = {}) {
      state = { ...INITIAL_STATE, audioMuted: state.audioMuted, reviewMode: state.reviewMode, ...overrides };
      for (const listener of listeners) listener(state, state);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
