// Regenerates Android launcher icons with the logo artwork 50% larger.
// Source: android/app/src/main/res/drawable/splashscreen_logo.png
const fs = require('fs');
const path = require('path');

let sharp;
try {
  sharp = require('sharp');
} catch (e) {
  console.error('\n[ERROR] The "sharp" image library is not installed.');
  console.error('Install it first with:  npm install --save-dev sharp\n');
  process.exit(1);
}

const resDir = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res');
const source = path.join(resDir, 'drawable', 'splashscreen_logo.png');

if (!fs.existsSync(source)) {
  console.error('[ERROR] Source image not found:', source);
  process.exit(1);
}

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

// Legacy icons: displayed at 48dp — the PNG fills the full icon already.
const LEGACY_BASE = 48;

// Adaptive foreground: 108dp canvas. Logo size increased from 66 → 99dp (50% bigger).
const FG_BASE = 108;
const FG_LOGO = 99; // Was 66 — increased by 50%

async function buildLegacy(folder, scale) {
  const size = Math.round(LEGACY_BASE * scale);
  const dir = path.join(resDir, `mipmap-${folder}`);
  const square = await sharp(source)
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(dir, 'ic_launcher.png'), square);
  fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), square);
}

async function buildForeground(folder, scale) {
  const canvas = Math.round(FG_BASE * scale);
  const logoSize = Math.round(FG_LOGO * scale);
  const dir = path.join(resDir, `mipmap-${folder}`);

  const logo = await sharp(source)
    .resize(logoSize, logoSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  const out = await sharp({
    create: { width: canvas, height: canvas, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toBuffer();

  fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), out);
}

(async () => {
  console.log('Source:', source);
  for (const [folder, scale] of Object.entries(densities)) {
    await buildLegacy(folder, scale);
    await buildForeground(folder, scale);
    console.log(`  mipmap-${folder}: done (fg logo ${Math.round(FG_LOGO * scale)}px on ${Math.round(FG_BASE * scale)}px canvas)`);
  }
  console.log('\nDone. Logo now fills ~99/108dp of the adaptive icon (was 66/108).');
})().catch((e) => { console.error(e); process.exit(1); });