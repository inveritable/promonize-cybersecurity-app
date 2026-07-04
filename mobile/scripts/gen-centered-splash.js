/**
 * Optional: builds assets/splash-centered.png from assets/logo.svg (square padded canvas).
 * Default splash uses assets/logo.svg + resizeMode "contain" only — run this only if you
 * explicitly want a pre-padded square asset and point app.json splash.image at it.
 * Run: node scripts/gen-centered-splash.js
 */
const fs = require("fs");
const path = require("path");

let sharp;
try {
  sharp = require("sharp");
} catch {
  console.error("Install sharp first: npm install sharp --save-dev");
  process.exit(1);
}

const root = path.join(__dirname, "..");
const input = path.join(root, "assets", "logo.svg");
const output = path.join(root, "assets", "splash-centered.png");

/** Optional optical nudge after geometric centering (pixels). +X = right, +Y = down. */
const SHIFT_X = 0;
const SHIFT_Y = 0;

async function main() {
  if (!fs.existsSync(input)) {
    console.error("Missing", input);
    process.exit(1);
  }

  const threshold = 28;
  const trimmed = await sharp(input).trim({ threshold }).png().toBuffer();
  const meta = await sharp(trimmed).metadata();
  const w = meta.width;
  const h = meta.height;
  if (!w || !h) {
    console.error("Could not read trimmed dimensions");
    process.exit(1);
  }

  const padding = Math.round(Math.max(w, h) * 0.12);
  const side = Math.max(w, h) + padding * 2;

  await sharp({
    create: {
      width: side,
      height: side,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .composite([
      {
        input: trimmed,
        left: Math.floor((side - w) / 2) + SHIFT_X,
        top: Math.floor((side - h) / 2) + SHIFT_Y,
      },
    ])
    .png()
    .toFile(output);

  console.log("Wrote", path.relative(root, output), `${side}x${side} (from ${w}x${h} trimmed)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
