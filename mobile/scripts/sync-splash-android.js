/**
 * Copies expo.splash.image from app.json to Android res as splashscreen_logo.png.
 * Uses a single res/drawable/ file and removes density-specific copies so the emulator
 * cannot load a stale mdpi/hdpi variant of an older splash.
 *
 * Usage: node scripts/sync-splash-android.js
 */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const appPath = path.join(root, "app.json");
const app = JSON.parse(fs.readFileSync(appPath, "utf8"));
const rel = app?.expo?.splash?.image;
if (!rel || typeof rel !== "string") {
  console.log("No expo.splash.image — solid-color splash only; nothing to sync.");
  process.exit(0);
}
const src = path.join(root, rel.replace(/^\.\//, ""));
const res = path.join(root, "android", "app", "src", "main", "res");
const drawable = path.join(res, "drawable");
const dest = path.join(drawable, "splashscreen_logo.png");
const legacyDirs = ["drawable-mdpi", "drawable-hdpi", "drawable-xhdpi", "drawable-xxhdpi", "drawable-xxxhdpi"];

if (!fs.existsSync(src)) {
  console.error("Missing splash source:", src);
  process.exit(1);
}

fs.mkdirSync(drawable, { recursive: true });
fs.copyFileSync(src, dest);
console.log("synced", path.relative(root, dest), "<-", path.relative(root, src));

for (const d of legacyDirs) {
  const legacy = path.join(res, d, "splashscreen_logo.png");
  if (fs.existsSync(legacy)) {
    fs.unlinkSync(legacy);
    console.log("removed legacy", path.relative(root, legacy));
  }
}
