// Renders the installed app's icon set (DESIGN.md Art slots, `app.icon`) from its one source,
// packages/app/public/icons/icon.svg. Run: node scripts/icons/render-app-icon.mjs
// Needs a playwright install with Chromium that Node can resolve (a global one through NODE_PATH
// is enough). It is not a dependency of this repo.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, URL } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("../../", import.meta.url));
const dir = `${root}packages/app/public/icons/`;
const source = readFileSync(`${dir}icon.svg`, "utf8");
const tokens = readFileSync(`${root}packages/app/src/ui/tokens.ts`, "utf8");

for (const hex of new Set(source.match(/#[0-9A-F]{6}\b/gi))) {
  if (!tokens.includes(`"${hex}"`)) throw new Error(`${hex} in icon.svg is not a token in tokens.ts`);
}

// The maskable safe zone is a circle 80% of the icon wide, so its radius is 0.4 * 512 = 204.8:
// https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Define_app_icons
// The maskable files keep the source's framing. In the others the subject is larger, centered on its
// height, and still whole if a launcher cuts the file to a circle.
const MASKABLE = "translate(256 256)";
const files = [
  ["icon-192.png", 192, "translate(256 270) scale(1.2)"],
  ["icon-512.png", 512, "translate(256 270) scale(1.2)"],
  ["icon-maskable-192.png", 192, MASKABLE],
  ["icon-maskable-512.png", 512, MASKABLE],
  ["apple-touch-icon.png", 180, "translate(256 269) scale(1.12)"],
];
if (!source.includes(`transform="${MASKABLE}"`)) throw new Error("icon.svg: #subject lost its maskable transform");

const browser = await chromium.launch();
try {
  for (const [name, px, transform] of files) {
    const page = await browser.newPage({ viewport: { width: px, height: px }, deviceScaleFactor: 1 });
    const svg = source.replace(`transform="${MASKABLE}"`, `transform="${transform}"`);
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${px}px;height:${px}px}</style>${svg}`);
    writeFileSync(`${dir}${name}`, await page.screenshot());
    await page.close();
  }
} finally {
  await browser.close();
}
