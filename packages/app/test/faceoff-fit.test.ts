// The desktop face-off with scores (DESIGN.md Halftime and end of game, `menu.scoreHero`; Typography,
// type.faceoffName: "Shrinks to fit its half, never wraps"). Halftime and Final are drawn in the game
// panel, not the menu, so the App's own render() is run here: before 2026-12-20 it never fitted the
// panel's band, and "PROSPECTORS 13" ran together at 1024x768. The text widths are a model (the repo
// has no browser in tests), sized from the ones measured in Chrome that day; the CSS half of the fix
// is read from styles.css.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type El, type Env, chain, declaredValue, lengthPx } from "./css-cascade";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ hookTimeout: 120_000 });

type Side = "away" | "home";
const G = globalThis as unknown as Record<string, unknown>;
const saved = { document: G["document"], window: G["window"], HTMLElement: G["HTMLElement"], gcs: G["getComputedStyle"], raf: G["requestAnimationFrame"], caf: G["cancelAnimationFrame"] };

const NAME_PX = 72;
const GAP = 8;
/** Uppercase display 700 in px per letter per px of size: BADGERHOUNDS measured 406 px at 72. */
const widthOf = (text: string, px: number): number => (text.length * px * 406) / (12 * NAME_PX);

/** The band as Chrome laid it out in a 1024 px window: words from x 81 and to 928, the scores beside the disc. */
const BOX = { away: { edge: 81, score: 369 }, home: { edge: 928, score: 641 }, disc: { left: 473, right: 537 } } as const;
const rect = (left: number, right: number): FakeEl["rect"] => ({ left, right, top: 0, bottom: 0, width: right - left, height: 0 });

const sizeOf = (name: FakeEl): number => parseFloat(name.style["fontSize"] ?? "") || NAME_PX;

/** Gives the panel's band the boxes a browser would, the nickname's following its font size. */
function layOut(panel: FakeEl, inset = 0): void {
  for (const vs of panel.querySelectorAll(".fo-vs")) vs.rect = rect(BOX.disc.left, BOX.disc.right);
  for (const side of ["away", "home"] as const) {
    const b = BOX[side];
    for (const s of panel.querySelectorAll(`.fo-half.${side} .fo-score`)) s.rect = side === "away" ? rect(b.score - inset, b.score - inset + 96) : rect(b.score + inset - 96, b.score + inset);
    for (const n of panel.querySelectorAll(`.fo-half.${side} .fo-name`)) {
      Object.defineProperty(n, "rect", {
        get: () => {
          const w = widthOf(n.textContent, sizeOf(n));
          return side === "away" ? rect(b.edge, b.edge + w) : rect(b.edge - w, b.edge);
        },
      });
    }
  }
}

/** The App's real render() on the panel, with only the band laid out; the parts around it are no-ops. */
function gameApp(names: Readonly<Record<Side, string>>, score: Readonly<Record<Side, number>>, phone = false) {
  const g = simGame(1, "away");
  const m = g.matchup;
  const hh = appHarness({ matchup: { ...m, away: { ...m.away, nickname: names.away }, home: { ...m.home, nickname: names.home } }, human: g.human, events: g.events });
  const state = g.events.flatMap((e) => (e.t === "play" ? [e.after] : [])).at(-1);
  if (state === undefined) throw new Error("the sim game has no plays");
  hh.game["state"] = { ...state, score, toss: { secondHalfReceiver: "home" }, result: null };
  const none = (): undefined => undefined;
  const around = ["clearStaleLive", "applyMode", "renderTopBar", "captureHighlight", "sheetMotion", "fitPhoneTables", "fitSplitRows", "fitSheetRows", "fitBoard", "fitCallCard", "fitPhone", "placePhoneField", "updatePreview", "syncScrub", "placeCallingCard", "fitTracker", "placeHighlights", "revealHighlight", "renderRail", "renderStatus"];
  Object.assign(hh.app, Object.fromEntries(around.map((n) => [n, none])), {
    scrubFocus: () => null,
    markCardContent: () => [],
    phone: () => phone,
    fitKey: () => "1024x768x1@100",
    heroAt: null,
    pressed: null,
    placeOverlays: () => layOut(hh.panel),
  });
  /** The worker's box score arrives, and the scrollbar it brings moves the scores in by `px`. */
  const boxArrives = (px: number): void => {
    // Final reads only the players of it.
    Object.assign(hh.app, { box: { players: [] } });
    hh.app["placeOverlays"] = () => layOut(hh.panel, px);
  };
  const show = (id: "end" | "halftime"): Record<Side, FakeEl> => {
    hh.app["stack"] = [{ id: "game" }, id === "end" ? { id } : { id, done: none }];
    hh.call("render");
    const name = (side: Side): FakeEl => hh.panel.querySelector(`.faceoff.scored .fo-half.${side} .fo-name`) as FakeEl;
    return { away: name("away"), home: name("home") };
  };
  return { show, boxArrives };
}

beforeAll(() => {
  // Played once here (sim-games.ts keeps it), so no test's own time includes a whole game.
  simGame(1, "away");
  installFakeDom(1024, 768);
  (G["document"] as Record<string, unknown>)["documentElement"] = new FakeEl("html");
  const props: Record<string, string> = { "--fo-name-gap": `${GAP}px`, "--fo-name-min": "22px", "--text-scale": "1" };
  G["getComputedStyle"] = (e: FakeEl) => ({ fontSize: `${sizeOf(e)}px`, getPropertyValue: (k: string) => props[k] ?? "" });
});
afterAll(() => {
  Object.assign(G, { document: saved.document, window: saved.window, HTMLElement: saved.HTMLElement, getComputedStyle: saved.gcs, requestAnimationFrame: saved.raf, cancelAnimationFrame: saved.caf });
});

describe("the desktop score hero fits its nicknames", () => {
  for (const id of ["end", "halftime"] as const) {
    it(`${id}: a nickname that would reach its score shrinks clear of it, in the game panel`, () => {
      const names = gameApp({ away: "Badgerhounds", home: "Thunderbirds" }, { away: 44, home: 38 }).show(id);
      // The model does overlap at full size, so an unfitted name fails below.
      expect(BOX.away.edge + widthOf("Badgerhounds", NAME_PX)).toBeGreaterThan(BOX.away.score);
      expect(names.away.rect.right).toBeLessThanOrEqual(BOX.away.score - GAP);
      expect(names.home.rect.left).toBeGreaterThanOrEqual(BOX.home.score + GAP);
      // Shrunk to fit, not to the floor.
      expect(sizeOf(names.away)).toBeGreaterThan(40);
    });
  }

  it("a nickname with room keeps its full size, and a rebuild of the same screen keeps the fitted one", () => {
    const app = gameApp({ away: "Prospectors", home: "Owls" }, { away: 13, home: 9 });
    const first = app.show("end");
    expect(sizeOf(first.home)).toBe(NAME_PX);
    const size = sizeOf(first.away);
    expect(size).toBeLessThan(NAME_PX);
    const again = app.show("end");
    expect(again.away).not.toBe(first.away);
    expect(sizeOf(again.away)).toBe(size);
  });

  it("the box score arriving measures the names again: its scrollbar can narrow the band", () => {
    const app = gameApp({ away: "Badgerhounds", home: "Thunderbirds" }, { away: 44, home: 38 });
    const before = sizeOf(app.show("end").away);
    app.boxArrives(20);
    const names = app.show("end");
    expect(names.away.rect.right).toBeLessThanOrEqual(BOX.away.score - 20 - GAP);
    expect(sizeOf(names.away)).toBeLessThan(before);
  });

  it("a phone's band is left to its own fitter", () => {
    const names = gameApp({ away: "Badgerhounds", home: "Thunderbirds" }, { away: 44, home: 38 }, true).show("end");
    expect(names.away.style["fontSize"]).toBeUndefined();
  });
});

describe("the score keeps clear of the VS disc (styles.css)", () => {
  const DISC_RADIUS = 32;
  const half = (side: Side, scored: boolean): El => chain(["html"], ["div", "panel"], scored ? ["div", "faceoff", "scored"] : ["div", "faceoff"], ["div", "fo-half", side]);
  const inner = (side: Side): string => (side === "away" ? "padding-right" : "padding-left");
  // The seam's offset past the center: 0.105 of the band's height, 200 px, or 160 under 964 px of window.
  const cases: readonly (readonly [Env, number])[] = [
    [{ width: 1024, height: 768 }, 21],
    [{ width: 1280, height: 800 }, 21],
    [{ width: 1440, height: 900 }, 21],
    [{ width: 960, height: 700 }, 16.8],
  ];
  for (const [env, seam] of cases) {
    it(`${env.width}x${env.height}: a scored half's room ends before the disc`, () => {
      for (const side of ["away", "home"] as const) {
        // The half reaches `seam` past the center, so its content ends (padding - seam) short of the center.
        const clear = (lengthPx(half(side, true), inner(side), env) ?? 0) - seam;
        expect(clear).toBeGreaterThanOrEqual(DISC_RADIUS + GAP - 0.01);
        expect(lengthPx(half(side, false), inner(side), env)).toBe(32);
      }
    });
  }

  it("the score's box never shrinks, and holds two tabular digits (1em) so a count-up from one digit moves nothing", () => {
    const env = { width: 1024, height: 768 };
    const score: El = { tag: "span", classes: ["fo-score"], parent: half("away", true), inline: { "--text-scale": "1" } };
    expect(declaredValue(score, "flex", env)).toBe("none");
    expect(lengthPx(score, "min-width", env)).toBe(96);
  });
});
