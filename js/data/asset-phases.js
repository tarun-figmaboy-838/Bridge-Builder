import { CRANE_RIG } from './layout.js';
import { titleImages } from '../screens/title-screen.js';
import { BUILDER_FRAME_SOURCES } from '../gameplay/builder-character.js';
import { STEEL_IMAGES } from '../gameplay/svg-tubes.js';
import { CREW_IMAGES } from '../gameplay/site-crew.js';
import { TOWN_LIFE_IMAGES } from '../gameplay/town-life.js';
import { ENDING_IMAGES } from '../screens/completion-screen.js';
import { HUDDLE_IMAGES } from '../learning/crew-huddle.js';
import { BOARD } from '../learning/workshop-board.js';
import { WIDGET_IMAGES } from '../learning/workshop-widgets.js';

/**
 * The journey's pictures by phase, in the order they are fetched (js/app.js). Only `title` is waited for before the
 * first screen; each later phase is fetched behind the one on show and waited for only by the screen that needs it
 * (never for long: a stalled picture is let go, see preloadImages).
 *
 *   title     the start screen (it covers the whole site)
 *   site      the live site: the crane, the pontoon, the bridge parts, the operator (the canal is the page's <img>)
 *   crew      the site crew's sheets (the opening)
 *   workshop  the huddle scene, the worktable and the lesson's widgets
 *   ending    the BRIDGE BUILT! sign, the replay disc, the town's traffic
 * The voice clips are not here: they are fetched a few lines ahead by the narration player.
 */
export function assetPhases({ avif = false } = {}) {
  const site = [
    'assets/images/bridge/yard-platform-v2.webp',
    'assets/images/ui/round-navy.webp',
    'assets/images/bridge/pier-v2.webp',
    'assets/images/bridge/deck-tile-v2.webp',
    'assets/images/bridge/pier-front.webp',
    CRANE_RIG.cabin.src,
    CRANE_RIG.cabin.frontSrc,
    CRANE_RIG.tower.mastSrc,
    CRANE_RIG.tower.baseSrc,
    CRANE_RIG.jibTile.src,
    CRANE_RIG.jibTip.src,
    ...BUILDER_FRAME_SOURCES,
    CRANE_RIG.trolley.src,
    'assets/images/crane-kit/jib-underside-v2.webp',
    ...CRANE_RIG.claw.states.map((state) => state.src),
    'assets/images/crane-kit/cable-tile-v2.webp',
    'assets/images/fx/ripple-1.webp',
    'assets/images/fx/ripple-2.webp',
    ...STEEL_IMAGES,
  ];
  return {
    title: [...new Set(titleImages(avif))],
    site: [...new Set(site)],
    crew: [...new Set(CREW_IMAGES)],
    workshop: [...new Set([...HUDDLE_IMAGES, BOARD.backdrop, ...WIDGET_IMAGES])],
    ending: [...new Set([...ENDING_IMAGES, ...TOWN_LIFE_IMAGES])],
  };
}
