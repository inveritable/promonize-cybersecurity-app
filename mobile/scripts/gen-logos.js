/**
 * Rasterizes assets/logo.svg into colored PNGs for in-app use.
 * The source SVG has no `fill`, so it renders invisibly via <Image> on Android.
 * We inject a fill and export:
 *   - logo-mark-navy.png   navy mark, for LIGHT backgrounds (header, assistant)
 *   - logo-mark-light.png  white mark, for DARK backgrounds (splash/onboarding)
 * Run: node scripts/gen-logos.js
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

const VARIANTS = [
  { file: "logo-mark-navy.png", fill: "#0F172A" },
  { file: "logo-mark-light.png", fill: "#FFFFFF" },
];

const WIDTH = 512;

function withFill(svg, fill) {
  // Inject a presentation fill on the path (the source CSS sets no fill).
  if (/<path[^>]*\sfill=/.test(svg)) {
    return svg.replace(/(<path\b[^>]*\sfill=")[^"]*(")/, `$1${fill}$2`);
  }
  return svg.replace(/<path\b/, `<path fill="${fill}"`);
}

async function main() {
  if (!fs.existsSync(input)) {
    console.error("Missing", input);
    process.exit(1);
  }
  const svg = fs.readFileSync(input, "utf8");

  for (const { file, fill } of VARIANTS) {
    const colored = Buffer.from(withFill(svg, fill), "utf8");
    const output = path.join(root, "assets", file);
    await sharp(colored, { density: 384 })
      .resize({ width: WIDTH })
      .png()
      .toFile(output);
    console.log("Wrote", path.relative(root, output), `(${fill})`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
