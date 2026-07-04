// PNG marks (rasterized from assets/logo.svg via scripts/gen-logos.js). The raw
// SVG has no fill and doesn't render via <Image> on Android, so we ship colored PNGs.
/** Navy mark for light backgrounds (header, assistant) — matches the wordmark. */
export const logoSource = require("../assets/logo-mark-navy.png");
/** White mark for splash / dark surfaces. */
export const appLogoSource = require("../assets/logo-mark-light.png");
