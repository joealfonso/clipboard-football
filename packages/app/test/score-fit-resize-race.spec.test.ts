// Requirement: on halftime, final and week results the nickname, score and VS disc never overlap,
// including after a live window resize. A screen can render (a worker message, say) after the window
// has its new size but before the resize handler has resized the panel, so the band is still its old
// width. Once the handler has run and the band has its new width, the fit must be right.

import { beforeEach, describe, expect, it } from "vitest";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";
import { faceoffBand, type FaceoffTeam } from "../src/ui/faceoff";

type Any = Record<string, unknown>;
const G = globalThis as unknown as Any;

// A small model of styles.css: 32 px padding, a 64 px disc, the words, an 8 px gap, then the score.
const PAD = 32;
const DISC = 64;
const GAP = 8;
let bandWidth = 1110;
const BASE: Record<string, number> = { "fo-name": 72, "fo-city": 17, "fo-side": 13, "fo-score": 180 };
const fontPx = (e: FakeEl): number => parseFloat(e.style["fontSize"] ?? "") || (BASE[e.classes.find((c) => c in BASE) ?? ""] ?? 0);
const textWidth = (e: FakeEl): number => (e.has("fo-score") ? Math.max(2, e.textContent.length) : e.textContent.length) * 0.45 * fontPx(e);
function wordsWidth(half: FakeEl): number {
  const words = half.querySelector(".fo-words") as FakeEl;
  const natural = Math.max(...[".fo-side", ".fo-city", ".fo-name"].map((c) => textWidth(half.querySelector(c) as FakeEl)));
  return Math.min(natural, parseFloat(words.style["maxWidth"] ?? "") || Infinity);
}
function width(e: FakeEl): number {
  if (e.has("faceoff")) return bandWidth;
  if (e.has("fo-vs")) return DISC;
  const half = e.closest(".fo-half");
  if (half === null) return 0;
  return e.has("fo-words") ? wordsWidth(half) : textWidth(e);
}
const read = (f: (e: FakeEl) => number) => ({ configurable: true, get(this: FakeEl): number {
  return Math.round(f(this));
} });
Object.defineProperties(FakeEl.prototype, {
  offsetWidth: read(width),
  scrollWidth: read(width),
  clientWidth: read(width),
  offsetHeight: read((e) => (e.has("faceoff") ? 240 : fontPx(e))),
});

beforeEach(() => {
  installFakeDom(800, 600);
  G["document"] = { ...(G["document"] as object), documentElement: new FakeEl("html") };
  const computed = (e: FakeEl): Any => ({
    fontSize: `${fontPx(e)}px`,
    paddingLeft: `${PAD}px`,
    paddingRight: `${PAD}px`,
    getPropertyValue: (k: string) => ({ "--fo-name-gap": `${GAP}px`, "--fo-name-min": "22px", "--text-scale": "1" })[k] ?? "",
  });
  G["getComputedStyle"] = computed;
  bandWidth = 1110;
});

const team = (place: string, nickname: string): FaceoffTeam => ({ place, nickname, fill: "#102030", ring: "#ffffff" }) as FaceoffTeam;

describe("a band measured before the resize handler has run", () => {
  it("is fitted again at its new width, with the score clear of the disc", () => {
    const matchup = simGame(1).matchup;
    const { app, call } = appHarness({ matchup, human: "home" });
    app["placeDesktopLogos"] = () => undefined;
    const root = new FakeEl("div");
    const scores = { away: 105, home: 112 };
    const build = (): FakeEl => {
      const band = faceoffBand({ away: team("Thornwood", "Buccaneers"), home: team("Glass Lake", "Commanders") }, { you: "home", scores }) as unknown as FakeEl;
      band.clientHeight = 240;
      root.replaceChildren(band);
      return band;
    };
    // The window is 800 wide already; the panel is still the 1280 window's.
    build();
    call("fitDesktopFaceoffs", root);
    // The resize handler runs: the panel narrows and the screen is built again.
    bandWidth = 702;
    const band = build();
    call("fitDesktopFaceoffs", root);
    for (const side of ["away", "home"]) {
      const half = band.querySelector(`.fo-half.${side}`) as FakeEl;
      const scoreEnd = PAD + wordsWidth(half) + GAP + textWidth(half.querySelector(".fo-score") as FakeEl);
      expect((bandWidth - DISC) / 2 - scoreEnd, `${side}: score to disc`).toBeGreaterThanOrEqual(GAP - 1);
    }
  });
});
