/**
 * The canal backdrop's water band, re-sampled by the moving-water shader (js/gameplay/water.js).
 * Loaded after start, so it never delays the first screen: AVIF where the browser decodes it (probe below), else
 * lossless WebP. Served over http the plain picture is used (a quarter smaller than base64); opened from disk the
 * same pixels come from a script holding a data URL, because a file:// picture would taint the WebGL texture.
 */
export const WATER_TEXTURE = Object.freeze({
  top: 475.00,          // stage px where the band starts
  height: 605.00,       // stage px the band covers
  images: Object.freeze({
    avif: 'assets/images/background/water-texture.avif',
    webp: 'assets/images/background/water-texture.webp',
  }),
  scripts: Object.freeze({
    avif: 'assets/images/background/water-texture.avif.js',
    webp: 'assets/images/background/water-texture.webp.js',
  }),
  avifProbe: 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAETAAAAHAAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAAAAQAAAAEAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAAAJG1kYXQSAAoFGAAGBCAyERgACiiihAAAsAxh/Dpbow+A',
});
