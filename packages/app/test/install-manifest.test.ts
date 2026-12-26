/**
 * Install as an app (docs/specs/m2-phone-layout.md PH34). The icons are Joseph's, to come
 * (docs/ASSETS.md `app.icon`): until the five files are in public/icons, nothing links them, so the
 * page never asks for a missing file; once any is in, all five and both places that name them must be.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const APP = join(import.meta.dirname, "..");
const PUBLIC = join(APP, "public");
const html = readFileSync(join(APP, "index.html"), "utf8");
interface Icon {
  readonly src: string;
  readonly sizes: string;
  readonly type: string;
  readonly purpose?: string;
}
const manifest = JSON.parse(readFileSync(join(PUBLIC, "manifest.webmanifest"), "utf8")) as Record<string, unknown> & { icons?: Icon[] };
const linked = (rel: string): string | undefined => new RegExp(`<link rel="${rel}" href="([^"]+)"`).exec(html)?.[1];

const ICONS: readonly Icon[] = [
  { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
  { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
  { src: "icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
  { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
];
const APPLE = "icons/apple-touch-icon.png";
/** A PNG's width and height, from its IHDR chunk. */
const pngSize = (file: string): string => {
  const b = readFileSync(file);
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
};

describe("PH34: the web app manifest", () => {
  it("is linked from the page and opens standalone in color.bg", () => {
    expect(linked("manifest")).toBe("/manifest.webmanifest");
    expect(manifest).toMatchObject({ name: "Clipboard Football", display: "standalone", theme_color: "#0A0D14", background_color: "#0A0D14" });
    expect(html).toContain('<meta name="theme-color" content="#0a0d14" />');
  });

  it("works under any base path: the start URL, scope and icons are relative to the manifest", () => {
    const at = "https://example.com/some/base/manifest.webmanifest";
    for (const u of [manifest["start_url"], manifest["scope"]] as string[]) expect(new URL(u, at).pathname).toBe("/some/base/");
    for (const i of manifest.icons ?? []) expect(new URL(i.src, at).pathname.startsWith("/some/base/icons/")).toBe(true);
  });

  it("names the icons only when their files are there, all five together, at their sizes", () => {
    const files = [...ICONS.map((i) => i.src), APPLE];
    const there = files.filter((f) => existsSync(join(PUBLIC, f)));
    if (there.length === 0) {
      expect(manifest.icons).toBeUndefined();
      expect(linked("apple-touch-icon")).toBeUndefined();
      return;
    }
    expect(there).toEqual(files);
    expect(manifest.icons).toEqual(ICONS);
    expect(linked("apple-touch-icon")).toBe(`/${APPLE}`);
    for (const i of ICONS) expect(pngSize(join(PUBLIC, i.src))).toBe(i.sizes);
    expect(pngSize(join(PUBLIC, APPLE))).toBe("180x180");
  });
});
