/**
 * The journey's progress for this visit (nothing is saved: a reload starts fresh at the title).
 *
 *   lesson:  which of the lesson's screens have been played to their end, and whether the lesson is complete.
 *   game:    the six building tasks (the level engine keeps its own place; this only says whether the game was won).
 *
 * The lesson is complete only when every required screen has been played to its end in a normal visit AND the
 * learner has pressed the summary's "Build the bridge". Nothing else grants it: not a review / dev visit, not a
 * jump, not the lesson's run() resolving, not a timeout, a failed picture or an error. The tutorial and the building
 * tasks open only once it is granted (or in a review / dev visit, which never grants it).
 *
 * The state is mirrored into the game state (lessonDone, lessonCompleted, reviewMode) so the QA scripts and the
 * debug overlay can read it.
 */
export function createSessionProgress({ screenIds, finalId = screenIds[screenIds.length - 1], reviewMode = false, gameState = null }) {
  const required = Object.freeze([...screenIds]);
  const done = new Set();
  let lessonCompleted = false;
  let gameCompleted = false;

  const publish = () => gameState?.update({
    lessonDone: done.size,
    lessonCompleted,
    reviewMode,
    gameCompleted,
  });
  publish();

  return {
    get reviewMode() { return reviewMode; },
    get lessonCompleted() { return lessonCompleted; },
    get gameCompleted() { return gameCompleted; },
    get doneIds() { return [...done]; },
    /** A lesson screen was played to its end (the flow's onScreenDone). Unknown ids are ignored. */
    markScreenDone(id) {
      if (!required.includes(id) || done.has(id)) return;
      done.add(id);
      publish();
    },
    /** Every required screen played to its end. */
    get allScreensDone() {
      return required.every((id) => done.has(id));
    },
    /**
     * The summary's call to action was pressed. Grants the lesson when every screen was played to its end in a
     * normal visit. Returns whether the lesson is (now) complete.
     */
    completeLesson({ via } = {}) {
      if (lessonCompleted) return true;
      if (reviewMode || via !== 'summary-cta' || !done.has(finalId) || !this.allScreensDone) return false;
      lessonCompleted = true;
      publish();
      return true;
    },
    /** May the tutorial / the building tasks open? */
    get mayBuild() {
      return lessonCompleted || reviewMode;
    },
    /** The six tasks were finished. Only the level engine's completion calls this. */
    completeGame() {
      gameCompleted = true;
      publish();
    },
    /** Replay: the game starts again, the lesson stays learned. */
    resetGame() {
      gameCompleted = false;
      publish();
    },
    /** Start over: everything, the lesson included. */
    resetAll() {
      done.clear();
      lessonCompleted = false;
      gameCompleted = false;
      publish();
    },
  };
}
