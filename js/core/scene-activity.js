/**
 * What of the live site is worth animating right now. The water shader and the wildlife each own one
 * animation-frame loop (setActive(on) starts or cancels it); they run only while the site can be seen:
 *   siteVisible  false while the lesson's worktable covers the site (learning-screen.js);
 *   pageVisible  false while the page is hidden or a blocking overlay is up (turn the device).
 * The crane's per-frame update checks siteVisible too (app.js), so behind the worktable nothing of the site runs.
 */
export function createSceneActivity({ loops = [] } = {}) {
  let siteVisible = true;
  let pageVisible = true;
  const apply = () => {
    const on = siteVisible && pageVisible;
    for (const loop of loops) loop?.setActive?.(on);
  };
  return {
    get siteVisible() { return siteVisible; },
    get pageVisible() { return pageVisible; },
    /** How many of the loops have a frame requested right now (QA). */
    get running() { return loops.filter((loop) => loop?.running).length; },
    setSiteVisible(on) { if (siteVisible !== Boolean(on)) { siteVisible = Boolean(on); apply(); } },
    setPageVisible(on) { if (pageVisible !== Boolean(on)) { pageVisible = Boolean(on); apply(); } },
  };
}
