/**
 * Regenerates Android launcher icons.
 * - Foreground: compact centered mark for adaptive icon + system overlay bubble.
 * - Legacy: full branded artwork from drawable/splashscreen_logo.png (home screen).
 *
 * Run: node scripts/regenerate-icons.js
 */
const fs = require("fs");
const path = require("path");

let sharp;
try {
  sharp = require("sharp");
} catch {
  console.error('\n[ERROR] Install sharp first: npm install --save-dev sharp\n');
  process.exit(1);
}

const root = path.join(__dirname, "..");
const resDir = path.join(root, "android", "app", "src", "main", "res");
const svgPath = path.join(root, "assets", "logo.svg");
const legacySource = path.join(resDir, "drawable", "splashscreen_logo.png");

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

const LEGACY_BASE = 48;
const FG_BASE = 108;
/** Mark size on 108dp canvas — overlay bubble zooms in. */
const FG_LOGO = Math.round(32 * 1.05); // 34dp (+5%)
/** Nudge on 108dp canvas — overlay chip crop offset (dp). */
const OPTICAL_SHIFT_X = 0; // centered horizontally (was +5%, nudged left 5%)
const OPTICAL_SHIFT_Y = Math.round(FG_BASE * 0.025); // +2.5% down

function withFill(svg, fill) {
  if (/<path[^>]*\sfill=/.test(svg)) {
    return svg.replace(/(<path\b[^>]*\sfill=")[^"]*(")/, `$1${fill}$2`);
  }
  return svg.replace(/<path\b/, `<path fill="${fill}"`);
}

async function loadMarkFromSvg() {
  if (!fs.existsSync(svgPath)) {
    throw new Error(`Missing ${svgPath}`);
  }
  const svg = fs.readFileSync(svgPath, "utf8");
  const colored = Buffer.from(withFill(svg, "#000000"), "utf8");
  return sharp(colored, { density: 150 })
    .resize(1024, 1024, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .trim({ threshold: 24 })
    .png()
    .toBuffer();
}

async function getBBox(buffer) {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = info.width;
  let minY = info.height;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 4;
      const alpha = data[i + 3];
      const lum = (data[i] + data[i + 1] + data[i + 2]) / 3;
      if (alpha > 128 && lum < 128) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX) throw new Error("Could not find mark pixels in logo");
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    width: info.width,
    height: info.height,
    minX,
    minY,
    maxX,
    maxY,
  };
}

async function buildLegacy(folder, scale) {
  if (!fs.existsSync(legacySource)) {
    throw new Error(`Missing ${legacySource} — run node scripts/sync-splash-android.js first`);
  }
  const size = Math.round(LEGACY_BASE * scale);
  const dir = path.join(resDir, `mipmap-${folder}`);
  fs.mkdirSync(dir, { recursive: true });
  const square = await sharp(legacySource)
    .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(dir, "ic_launcher.png"), square);
  fs.writeFileSync(path.join(dir, "ic_launcher_round.png"), square);
}

async function buildForeground(folder, scale, markBuffer) {
  const canvas = Math.round(FG_BASE * scale);
  const logoSize = Math.round(FG_LOGO * scale);
  const dir = path.join(resDir, `mipmap-${folder}`);
  fs.mkdirSync(dir, { recursive: true });

  const bbox = await getBBox(markBuffer);
  const cropW = bbox.maxX - bbox.minX + 1;
  const cropH = bbox.maxY - bbox.minY + 1;
  const cropped = await sharp(markBuffer)
    .extract({ left: bbox.minX, top: bbox.minY, width: cropW, height: cropH })
    .resize(logoSize, logoSize, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  const croppedBox = await getBBox(cropped);
  const shiftX = Math.round(OPTICAL_SHIFT_X * scale);
  const shiftY = Math.round(OPTICAL_SHIFT_Y * scale);
  const left = Math.round(canvas / 2 - croppedBox.cx + shiftX);
  const top = Math.round(canvas / 2 - croppedBox.cy + shiftY);

  const out = await sharp({
    create: {
      width: canvas,
      height: canvas,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: cropped, left, top }])
    .png()
    .toBuffer();

  fs.writeFileSync(path.join(dir, "ic_launcher_foreground.png"), out);
}

(async () => {
  const mark = await loadMarkFromSvg();
  const ref = await getBBox(mark);
  console.log("Mark source:", path.relative(root, svgPath));
  console.log(`Trimmed ${ref.width}x${ref.height}, bbox ${ref.maxX - ref.minX + 1}x${ref.maxY - ref.minY + 1}`);
  console.log(`Foreground mark ${FG_LOGO}dp + shift (${OPTICAL_SHIFT_X}, ${OPTICAL_SHIFT_Y})dp`);

  for (const [folder, scale] of Object.entries(densities)) {
    await buildLegacy(folder, scale);
    await buildForeground(folder, scale, mark);
    console.log(`  mipmap-${folder}: fg ${Math.round(FG_LOGO * scale)}px on ${Math.round(FG_BASE * scale)}px canvas`);
  }

  console.log("\nDone.");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
