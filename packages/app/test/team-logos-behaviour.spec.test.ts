// docs/specs/m4-team-logos.md, the criteria a fake DOM can hold: Decision 2 (when the files are
// requested), B4 and B5 (no logos: nothing added), B7 (the intro's timings, its skip, what the
// shrink carries) and B8 / forced colors (the square is only a masked box: no image element, no
// picture to break, no forced paint). Sizes and positions need a real browser.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeDom, FakeEl } from "./fake-dom";
import { faceoffBand, type FaceoffTeam } from "../src/ui/faceoff";

installFakeDom();
// fake-dom.ts has no prepend; placeFaceoffLogos needs it.
(FakeEl.prototype as unknown as { prepend(n: FakeEl): void }).prepend = function (this: FakeEl, n: FakeEl): void {
  this.append(n);
  this.children.unshift(this.children.pop() as FakeEl);
};

const team = (nickname: string): FaceoffTeam => ({ place: "Harborview", nickname, code: "HAR", fill: "#F39B2D", ring: "#0A0D0B" });

const requests: string[] = [];
class FakeImage {
  crossOrigin: string | null = null;
  set src(url: string) {
    requests.push(url);
  }
}

beforeEach(() => {
  requests.length = 0;
  vi.resetModules();
  vi.stubGlobal("Image", FakeImage);
});
afterEach(() => vi.unstubAllGlobals());

const logos = (): Promise<typeof import("../src/ui/logos")> => import("../src/ui/logos");

describe("Decision 2: when the files are requested", () => {
  it("loading the module requests nothing", async () => {
    await logos();
    expect(requests).toEqual([]);
  });

  it("a matchup requests its two, once, and Pick your team the rest without repeating them", async () => {
    const { preloadLogos } = await logos();
    preloadLogos(["Lanterns", "Herons"]);
    expect(requests).toHaveLength(2);
    expect(requests.join()).toMatch(/lanterns[^,]*\.svg.*herons[^,]*\.svg/);
    preloadLogos(["Lanterns", "Herons"]);
    expect(requests).toHaveLength(2);
    preloadLogos();
    expect(requests).toHaveLength(32);
    expect(new Set(requests).size).toBe(32);
  });

  it("a nickname with no logo requests nothing", async () => {
    const { preloadLogos } = await logos();
    preloadLogos(["Thunderbirds", "constructor", ""]);
    expect(requests).toEqual([]);
  });
});

describe("B4, B5: no logos means nothing added to the band or block", () => {
  const band = (a: string, b: string): FakeEl => faceoffBand({ away: team(a), home: team(b) }, { you: null }) as unknown as FakeEl;

  it("at 150% text and up (on: false)", async () => {
    const { placeFaceoffLogos, placeBlockLogos, markLogo } = await logos();
    const b = band("Lanterns", "Herons");
    const before = b.textContent;
    expect(placeFaceoffLogos(b as unknown as HTMLElement, { on: false, known: true })).toBe(false);
    const block = document.createElement("div");
    block.classList.add("team-block");
    markLogo(block, "Lanterns");
    Object.assign(block, { offsetWidth: 600, prepend: (FakeEl.prototype as unknown as { prepend: unknown }).prepend });
    const root = document.createElement("div");
    root.append(block);
    placeBlockLogos(root, false);
    expect((b.querySelectorAll(".team-logo")).length).toBe(0);
    expect((root as unknown as FakeEl).querySelectorAll(".team-logo")).toHaveLength(0);
    expect(b.textContent).toBe(before);
  });

  it("when one of the two teams has no logo: neither", async () => {
    const { placeFaceoffLogos } = await logos();
    for (const [a, h] of [["Thunderbirds", "Herons"], ["Herons", "Thunderbirds"]] as const) {
      const b = band(a, h);
      expect(placeFaceoffLogos(b as unknown as HTMLElement, { on: true, known: true })).toBe(false);
      expect(b.querySelectorAll(".team-logo")).toHaveLength(0);
    }
  });

  it("with both logos, a second placing replaces them rather than adding two more", async () => {
    const { placeFaceoffLogos } = await logos();
    const b = band("Lanterns", "Herons");
    placeFaceoffLogos(b as unknown as HTMLElement, { on: true, known: true });
    placeFaceoffLogos(b as unknown as HTMLElement, { on: true, known: true });
    expect(b.querySelectorAll(".team-logo")).toHaveLength(2);
    // B7: each logo is inside its half, so the intro's shrink carries it; none is loose on the band.
    for (const half of b.querySelectorAll(".fo-half")) expect(half.querySelectorAll(".team-logo")).toHaveLength(1);
    expect(placeFaceoffLogos(b as unknown as HTMLElement, { on: false, known: true })).toBe(false);
    expect(b.querySelectorAll(".team-logo")).toHaveLength(0);
  });
});

describe("B7: the intro's timings and skip", () => {
  it("keeps DESIGN's timings", async () => {
    const { INTRO } = await import("../src/ui/intro");
    expect(INTRO).toEqual({ wipeMs: 300, slamAt: 200, slamMs: 220, vsAt: 500, shrinkAt: 1900, shrinkMs: 400, totalMs: 2300, holdMs: 2400 });
  });

  it("ends at 2300 ms, or at once on a skip, and only once either way, with logos on", async () => {
    const { matchupIntro } = await import("../src/ui/intro");
    const { placeFaceoffLogos } = await logos();
    for (const skipAt of [null, 0, 900, 2299]) {
      let fire: (() => void) | null = null;
      let ms = 0;
      Object.assign(window, {
        setTimeout: (f: () => void, t: number) => ((fire = f), (ms = t), 1),
        clearTimeout: () => undefined,
      });
      const done = vi.fn();
      const intro = matchupIntro({ away: team("Lanterns"), home: team("Herons") }, "away", () => ({ away: null, home: null }), done);
      placeFaceoffLogos((intro.el as unknown as FakeEl).querySelector(".intro-band") as unknown as HTMLElement, { on: true, known: true });
      expect(ms).toBe(2300);
      expect(done).not.toHaveBeenCalled();
      if (skipAt !== null) intro.skip();
      (fire as unknown as () => void)();
      intro.skip();
      expect(done, `skip at ${skipAt}`).toHaveBeenCalledTimes(1);
    }
  });
});

describe("B8 and forced colors: the logo can fail without leaving anything behind", () => {
  const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => (m[1] as string).includes(".team-logo"));

  it("is an empty span with a mask: no img, no background picture, no text", async () => {
    const { teamLogo } = await logos();
    const el = teamLogo("Lanterns") as HTMLElement;
    expect(el.tagName.toLowerCase()).toBe("span");
    expect((el as unknown as FakeEl).querySelectorAll("img")).toHaveLength(0);
    expect(el.textContent).toBe("");
    expect(el.style.backgroundImage ?? "").toBe("");
  });

  it("no rule opts it out of forced colors, animates it, or gives it a border, shadow or opacity", () => {
    expect(rules.length).toBeGreaterThan(0);
    for (const m of rules) expect(m[2], m[1]).not.toMatch(/forced-color-adjust|animation|transition|border|outline|box-shadow|opacity|filter|transform|url\(/);
  });
});
