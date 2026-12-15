/**
 * Owns the ordered screen flow: one transition at a time (exit the old screen, enter the new one).
 *
 * Each go() opens a new visit (`visit` counts them). A screen that moves on by itself later (after a line, a demo or
 * a delay) asks with goWhenReady(name, payload, { fromScreen, fromVisit, signal }): it waits for a running transition
 * to end instead of being dropped, and goes only if the screen it was asked from is still the one on show (and its
 * visit has not been replaced, and its signal not aborted), so a stale timer can never navigate a later screen.
 * A screen that fails to enter (an exception) is reported to onError; the manager is never left stuck mid-transition.
 */
export function createScreenManager({ gameState, onError }) {
  const screens = new Map();
  let current = null;
  let transitioning = false;
  let visit = 0;
  let idleWaiters = [];

  const whenIdle = () => (transitioning ? new Promise((resolve) => idleWaiters.push(resolve)) : Promise.resolve());

  const manager = {
    register(name, screen) {
      screens.set(name, screen);
    },
    get currentName() {
      return current?.name ?? null;
    },
    get isTransitioning() {
      return transitioning;
    },
    /** The current visit's number: a screen can keep it and check it is still the one on show. */
    get visit() {
      return visit;
    },
    has(name) {
      return screens.has(name);
    },
    async go(name, payload) {
      if (transitioning) return false;
      const next = screens.get(name);
      if (!next) throw new Error(`Unknown screen: ${name}`);
      transitioning = true;
      visit += 1;
      gameState.update({ transition: `screen:${name}` });
      try {
        await current?.screen.exit?.(name);
        current = { name, screen: next };
        gameState.update({ screen: name });
        await next.enter(payload);
        return true;
      } catch (error) {
        onError?.(error, name);
        return false;
      } finally {
        transitioning = false;
        gameState.update({ transition: null });
        const waiting = idleWaiters;
        idleWaiters = [];
        for (const resolve of waiting) resolve();
      }
    },
    /**
     * go() once no transition is running. `fromScreen` / `fromVisit`: only if that screen (that visit) is still the
     * one on show then; `signal`: not once aborted. Resolves whether the screen changed.
     */
    async goWhenReady(name, payload, { fromScreen = null, fromVisit = null, signal = null } = {}) {
      while (transitioning) {
        await whenIdle();
        if (signal?.aborted) return false;
      }
      if (signal?.aborted) return false;
      if (fromScreen !== null && current?.name !== fromScreen) return false;
      if (fromVisit !== null && visit !== fromVisit) return false;
      return manager.go(name, payload);
    },
  };
  return manager;
}
