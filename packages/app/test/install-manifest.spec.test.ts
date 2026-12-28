// Spec checks for PH34, install as an app (docs/specs/m2-phone-layout.md, chunk 7), but for the icon,
// which is not in the repo yet (docs/ASSETS.md `app.icon`). Beside install-manifest.test.ts, which
// reads the manifest and index.html as source: this reads what the build ships, under a base path,
// and follows every file the page and the manifest name. Whether a phone then installs it is PH33's.

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const APP = join(import.meta.dirname, "..");
const BASE = "/some/base/";

let out = "";
beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), "cf-install-"));
  await build({ root: APP, configFile: join(APP, "vite.config.ts"), base: BASE, logLevel: "silent", build: { outDir: out, emptyOutDir: true } });
}, 600_000);
afterAll(() => rmSync(out, { recursive: true, force: true }));

const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
/** Every `href` and `src` in the built page, as [tag, url]. */
const references = (): [string, string][] =>
  [...readFileSync(join(out, "index.html"), "utf8").replace(/<!--[\s\S]*?-->/g, "").matchAll(/<(link|script|img)\b[^>]*?\s(?:href|src)="([^"]+)"/g)].map((m) => [m[0] as string, m[2] as string]);
const builtPath = (url: string): string => {
  expect(url.startsWith(BASE), `${url} is under the base path`).toBe(true);
  return join(out, url.slice(BASE.length));
};
/** Every `src` anywhere in the manifest (icons, shortcuts' icons, screenshots). */
const sources = (v: unknown): string[] => (v === null || typeof v !== "object" ? [] : Object.entries(v).flatMap(([k, x]) => (k === "src" && typeof x === "string" ? [x] : sources(x))));

describe("PH34: the built page and its manifest", () => {
  it("the page links a manifest that the build ships, standalone in color.bg", () => {
    const link = references().find(([tag]) => tag.includes('rel="manifest"'));
    expect(link).toBeDefined();
    const manifest = JSON.parse(readFileSync(builtPath(link?.[1] as string), "utf8")) as Record<string, unknown>;
    expect(manifest).toMatchObject({ display: "standalone", theme_color: "#0A0D14", background_color: "#0A0D14" });
    const meta = /<meta name="theme-color" content="([^"]+)"/.exec(readFileSync(join(out, "index.html"), "utf8"))?.[1];
    expect(meta?.toUpperCase()).toBe("#0A0D14");
  });

  it("nothing links a missing file: the page's links, the manifest's sources, and no icon path in the built code", () => {
    for (const [, url] of references()) expect(existsSync(builtPath(url)), url).toBe(true);
    const path = join(out, "manifest.webmanifest");
    for (const src of sources(JSON.parse(readFileSync(path, "utf8")))) {
      const at = new URL(src, `https://example.com${BASE}manifest.webmanifest`).pathname;
      expect(existsSync(builtPath(at)), src).toBe(true);
    }
    for (const f of files(out).filter((x) => /\.(css|js|html)$/.test(x))) {
      for (const m of readFileSync(f, "utf8").matchAll(/[\w./-]*(?:icons\/|apple-touch-icon|favicon)[\w./-]*\.(?:png|ico|svg)/g)) {
        expect(existsSync(join(out, m[0].replace(BASE, "").replace(/^\.?\//, ""))), `${m[0]} named in ${f.slice(out.length)}`).toBe(true);
      }
    }
  });
});
