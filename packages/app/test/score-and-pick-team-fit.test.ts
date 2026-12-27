// Two layout fixes, 2026-12-27.
// 1. Halftime, final and week results keep the nickname, the score and the VS disc apart
//    (faceoff.ts fitScoredBand). The boxes are a small model of styles.css: 32 px padding, a 64 px
//    disc, the words, then the gap, then the score. The real layout is measured in a browser.
// 2. Pick your team on an upright phone shows the team block above the list, and the cursor's row
//    is never behind it or behind the key legend.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";
import { FocusTrail } from "../src/ui/overlay";
import { faceoffBand, fitFaceoffNames, type FaceoffFit, type FaceoffTeam } from "../src/ui/faceoff";

type Any = Record<string, unknown>;
const G = globalThis as unknown as Any;
const CSS = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** The declarations of the rule with exactly this selector. */
const rule = (sel: string): string => {
  const at = CSS.split("}").find((r) => r.split("{")[0]?.trim() === sel);
  return at?.split("{")[1] ?? "";
};

// ---------------------------------------------------------------- the model

const PAD = 32;
const DISC = 64;
const GAP = 8;
const model = { width: 1024, scale: 1, reads: 0 };
const BASE: Record<string, number> = { "fo-name": 72, "fo-city": 17, "fo-side": 13, "fo-score": 120 };
const kind = (e: FakeEl): string | undefined => e.classes.find((c) => c in BASE);
const fontPx = (e: FakeEl): number => parseFloat(e.style["fontSize"] ?? "") || (BASE[kind(e) ?? ""] ?? 0) * model.scale;
const textWidth = (e: FakeEl): number => {
  const t = e.textContent;
  const chars = e.style["width"] === "min-content" ? Math.max(...t.split(" ").map((w) => w.length)) : t.length;
  return (e.has("fo-score") ? Math.max(2, chars) : chars) * 0.45 * fontPx(e);
};
interface Span {
  readonly from: number;
  readonly to: number;
}
/** Where a half's words, nickname and score sit, measured from the half's outer edge. */
function halfSpans(half: FakeEl): { words: Span; name: Span; score: Span | null } {
  const get = (c: string): FakeEl | null => half.querySelector(`.${c}`);
  const words = get("fo-words") as FakeEl;
  const natural = Math.max(...["fo-side", "fo-city", "fo-name"].map((c) => textWidth(get(c) as FakeEl)));
  const w = Math.min(natural, parseFloat(words.style["maxWidth"] ?? "") || Infinity);
  const score = get("fo-score");
  return { words: { from: PAD, to: PAD + w }, name: { from: PAD, to: PAD + textWidth(get("fo-name") as FakeEl) }, score: score === null ? null : { from: PAD + w + GAP, to: PAD + w + GAP + textWidth(score) } };
}
const box = (left: number, width: number, height: number): FakeEl["rect"] => ({ left, top: 0, width, height, right: left + width, bottom: height });
function rectOf(e: FakeEl): FakeEl["rect"] {
  if (e.has("faceoff")) return box(0, model.width, 240);
  if (e.has("fo-vs")) return box((model.width - DISC) / 2, DISC, DISC);
  const half = e.closest(".fo-half");
  if (half === null || (kind(e) === undefined && !e.has("fo-words"))) return e.rect;
  const s = halfSpans(half);
  const at = e.has("fo-score") ? (s.score as Span) : e.has("fo-words") ? s.words : { from: PAD, to: PAD + textWidth(e) };
  return box(half.has("away") ? at.from : model.width - at.to, at.to - at.from, e.has("fo-words") ? 120 : fontPx(e));
}
const read = <T>(f: (e: FakeEl) => T) => ({ configurable: true, get(this: FakeEl): T {
  model.reads++;
  return f(this);
} });
Object.defineProperties(FakeEl.prototype, {
  offsetWidth: read((e) => Math.round(rectOf(e).width)),
  scrollWidth: read((e) => Math.round(rectOf(e).width)),
  clientWidth: read((e) => Math.round(rectOf(e).width)),
  offsetHeight: read((e) => Math.round(rectOf(e).height)),
});
FakeEl.prototype.getBoundingClientRect = function (this: FakeEl) {
  model.reads++;
  return rectOf(this);
};
const computed = (e: FakeEl): Any => ({
  position: e.has("key-legend") ? "sticky" : "static",
  top: "0px",
  fontSize: `${fontPx(e)}px`,
  paddingLeft: `${PAD}px`,
  paddingRight: `${PAD}px`,
  paddingTop: "0px",
  paddingBottom: "0px",
  getPropertyValue: (k: string) => ({ "--fo-name-gap": `${GAP}px`, "--fo-name-min": "22px", "--text-scale": String(model.scale) })[k] ?? "",
});
function install(w: number, h: number): void {
  installFakeDom(w, h);
  G["document"] = { ...(G["document"] as object), documentElement: new FakeEl("html") };
  G["getComputedStyle"] = computed;
  (G["window"] as Any)["getComputedStyle"] = computed;
}
beforeEach(() => {
  install(1280, 720);
  Object.assign(model, { width: 1024, scale: 1, reads: 0 });
});

// ---------------------------------------------------------------- 1: scores

const team = (place: string, nickname: string): FaceoffTeam => ({ place, nickname, fill: "#102030", ring: "#ffffff" }) as FaceoffTeam;
const LONG = team("Thornwood", "Badgerhounds");
const LONG2 = team("Copper Flats", "Prospectors");
const SHORT = team("Oakmere", "Owls");
type Scores = { away: number; home: number };

function scored(away: FaceoffTeam, home: FaceoffTeam, scores: Scores): FakeEl {
  const root = new FakeEl("div");
  const band = faceoffBand({ away, home }, { you: "home", scores }) as unknown as FakeEl;
  band.clientHeight = 240;
  root.append(band);
  return root;
}
const fitted = (root: FakeEl, fit: FaceoffFit = new Map()): FaceoffFit => (fitFaceoffNames(root as unknown as ParentNode, fit, "k"), fit);
const halvesOf = (root: FakeEl): FakeEl[] => ["away", "home"].map((s) => root.querySelector(`.fo-half.${s}`) as FakeEl);
const sizes = (root: FakeEl, cls: string): number[] => halvesOf(root).map((h) => fontPx(h.querySelector(`.${cls}`) as FakeEl));
/** Name, 8 px, score, 8 px, disc, on both halves. */
function expectClear(root: FakeEl, note: string): void {
  const disc = (model.width - DISC) / 2;
  for (const half of halvesOf(root)) {
    const s = halfSpans(half);
    const score = s.score as Span;
    const side = `${note}, ${half.classes[1]}`;
    expect(score.from - s.name.to, `${side}: name to score`).toBeGreaterThanOrEqual(GAP - 0.01);
    expect(disc - score.to, `${side}: score to disc`).toBeGreaterThanOrEqual(GAP - 0.01);
    expect(fontPx(half.querySelector(".fo-name") as FakeEl), `${side}: floor`).toBeGreaterThanOrEqual(22 * model.scale);
  }
}

describe("a band with scores: nickname, gap, score, gap, disc", () => {
  it.each([1216, 960, 736])("holds at %i px wide, for one, two and three digit scores, on both sides, at 100% to 200% text", (width) => {
    model.width = width;
    for (const scale of [1, 1.25, 1.5, 2])
      for (const [a, b] of [[LONG, SHORT], [SHORT, LONG], [LONG, LONG2]] as const)
        for (const scores of [{ away: 0, home: 17 }, { away: 17, home: 100 }, { away: 100, home: 100 }]) {
          model.scale = scale;
          const root = scored(a, b, scores);
          fitted(root);
          expectClear(root, `${a.nickname} ${scores.away}, ${b.nickname} ${scores.home} at ${scale}`);
        }
  });

  it("the nickname gives way first, each half on its own; the score keeps its size while that is enough", () => {
    model.width = 960;
    const root = scored(LONG, SHORT, { away: 17, home: 24 });
    fitted(root);
    const [long, short] = sizes(root, "fo-name");
    expect(long).toBeLessThan(BASE["fo-name"] as number);
    expect(short).toBe(BASE["fo-name"]);
    expect(sizes(root, "fo-score")).toEqual([120, 120]);
  });

  it("with the nickname at its floor both scores shrink, to one size, though only one half needs it", () => {
    model.width = 640;
    const root = scored(LONG, SHORT, { away: 100, home: 3 });
    fitted(root);
    const [a, b] = sizes(root, "fo-score");
    expect(a).toBeLessThan(120);
    expect(b).toBe(a);
    expectClear(root, "640 px");
  });

  it("fits the final score while a count-up shows 0, and leaves the shown text alone", () => {
    const final = scored(LONG, LONG2, { away: 100, home: 100 });
    fitted(final);
    const counting = scored(LONG, LONG2, { away: 100, home: 100 });
    for (const half of halvesOf(counting)) (half.querySelector(".fo-score") as FakeEl).textContent = "0";
    fitted(counting);
    expect(halvesOf(counting).map((h) => h.querySelector(".fo-score")?.textContent)).toEqual(["0", "0"]);
    for (const cls of ["fo-name", "fo-score"]) expect(sizes(counting, cls), cls).toEqual(sizes(final, cls));
    for (const half of halvesOf(counting)) (half.querySelector(".fo-score") as FakeEl).textContent = "100";
    expectClear(counting, "counted up");
  });

  it("a rebuilt band with the same key takes its sizes with no layout read", () => {
    const first = scored(LONG, LONG2, { away: 100, home: 17 });
    const fit = fitted(first);
    model.reads = 0;
    const again = scored(LONG, LONG2, { away: 100, home: 17 });
    fitted(again, fit);
    expect(model.reads).toBe(0);
    for (const cls of ["fo-name", "fo-score"]) expect(sizes(again, cls), cls).toEqual(sizes(first, cls));
    expectClear(again, "from the map");
  });

  it("the same matchup and score with another disc word or city is measured again", () => {
    model.width = 736;
    model.scale = 1;
    const make = (disc: string, away = LONG): FakeEl => {
      const b = scored(away, LONG2, { away: 24, home: 27 });
      (b.querySelector(".fo-vs") as FakeEl).textContent = disc;
      return b;
    };
    const fit = fitted(make("FINAL"));
    expect(fit.size).toBe(1);
    fitted(make("FINAL"), fit);
    expect(fit.size).toBe(1);
    fitted(make("FINAL OT"), fit);
    expect(fit.size).toBe(2);
    fitted(make("FINAL OT", team("Maple Crossing", "Badgerhounds")), fit);
    expect(fit.size).toBe(3);
  });

  it("the CSS: the score sits --fo-name-gap from the words and is never squeezed", () => {
    expect(rule(".scored > .fo-half")).toMatch(/gap: var\(--fo-name-gap\)/);
    expect(rule(".fo-score")).toMatch(/flex: none/);
  });

  it.each(["halftime", "end"])("the game panel's %s band is fitted when it is drawn", (id) => {
    const g = simGame(1, "away");
    const side = (t: object, p: FaceoffTeam): object => ({ ...t, place: p.place, nickname: p.nickname });
    const matchup = { ...g.matchup, away: side(g.matchup.away, LONG), home: side(g.matchup.home, LONG2) } as typeof g.matchup;
    const hh = appHarness({ matchup, human: g.human, settings: { textSize: 150 } });
    const quiet = Object.fromEntries(["renderTopBar", "renderRail", "renderStatus", "fitBoard", "fitTracker", "placeOverlays", "placeCallingCard", "updatePreview"].map((k) => [k, () => undefined]));
    Object.assign(hh.app, quiet, {
      client: { send: () => undefined },
      animator: { resume: () => undefined, redraw: () => undefined, pause: () => undefined, shown: () => null, skip: () => undefined },
      screenTrail: new FocusTrail(),
      menuEnter: null, pressed: null, hlShown: null, sheetShown: null, trackerShown: null, textRowsFor: null, placement: null,
      stack: [{ id: "game" }, id === "end" ? { id } : { id, done: () => undefined }],
    });
    hh.game["state"] = { ...(g.state as object), score: { away: 100, home: 17 } };
    model.scale = 1.5;
    hh.call("render");
    expect(hh.panel.querySelector(".faceoff.scored")).not.toBeNull();
    expectClear(hh.panel, id);
  });
});

// ---------------------------------------------------------------- 2: Pick your team

const LEAGUE = { rounds: 53, conferences: [{ id: "F", name: "Founders Conference" }], units: [], maxPerSide: 3 };
const TEAMS = [["Port Sable", "Anchors"], ["Thornwood", "Badgerhounds"], ["Red Mesa", "Comets"], ["Juniper Springs", "Coyotes"]].map(([place, nickname], i) => ({ id: `T0${i}`, place, nickname, conference: "F", division: "North" }));

function pick(w: number, h: number, textSize: 100 | 125 | 150 = 100): { hh: ReturnType<typeof appHarness>; top: Any; body(): FakeEl } {
  install(w, h);
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: { textSize } });
  const small = new FakeEl("div");
  small.append(new FakeEl("p"));
  (hh.app["root"] as Any)["small"] = small;
  const top = { id: "franchiseTeam", sel: 0, f: { teams: TEAMS } };
  Object.assign(hh.app, { insetProbe: undefined, render: () => undefined, animator: { redraw: () => undefined, cameraY: () => 0 }, inputMode: "keys", pressed: null, game: null, stack: [{ id: "title" }, top] });
  hh.call("onResize");
  hh.call("franchiseNote");
  (hh.app["frState"] as Any)["league"] = LEAGUE;
  const body = (): FakeEl => {
    const wrap = new FakeEl("div");
    wrap.append(...hh.call<FakeEl[]>("pickTeamBody", top));
    return wrap;
  };
  return { hh, top, body };
}

describe("Pick your team on an upright phone", () => {
  it.each([[390, 844], [320, 568], [430, 932]])("%i x %i: the block comes first, with the city and nickname, no rivals; then all the teams", (w, h) => {
    for (const text of [100, 125] as const) {
      const root = pick(w, h, text).body();
      const wrap = root.elements[0] as FakeEl;
      expect(wrap.has("upright")).toBe(true);
      expect(wrap.elements.map((e) => e.classes[0] ?? e.tagName)).toEqual(["team-side", "roster"]);
      const side = wrap.elements[0] as FakeEl;
      expect(side.elements, "the block alone").toHaveLength(1);
      expect(side.querySelector(".fo-city")?.textContent).toBe("Port Sable");
      expect(side.querySelector(".fo-name")?.textContent).toBe("Anchors");
      expect(root.querySelectorAll(".team-name")).toHaveLength(4);
    }
  });

  it("no block at 150% text; desktop and a sideways phone keep the list first and the three rivals", () => {
    expect(pick(390, 844, 150).body().querySelector(".team-side")).toBeNull();
    for (const [w, h] of [[1280, 720], [844, 390]] as const) {
      const wrap = pick(w, h).body().elements[0] as FakeEl;
      expect(wrap.classes).toEqual(["team-pick"]);
      expect(wrap.elements.map((e) => e.classes[0])).toEqual(["roster", "team-side"]);
      expect((wrap.elements[1] as FakeEl).elements.filter((e) => e.tagName === "p")).toHaveLength(4);
    }
  });

  it("the CSS: one column, a 64 px logo, the block opaque and over the list where it sticks", () => {
    expect(rule("html.layout-stacked .team-pick.upright")).toMatch(/display: block/);
    const side = rule("html.layout-stacked .upright > .team-side");
    expect(side).toMatch(/top: var\(--safe-top\)/);
    expect(side).toMatch(/z-index: 1/);
    expect(side).toMatch(/background: var\(--surface\)/);
    expect(rule(".team-side"), "and it sticks").toMatch(/position: sticky/);
    expect(rule("html.layout-stacked .pick-head")).toMatch(/--logo: 64px/);
  });

  /** The screen's scroller with the row `at` px down the window, the block (upright), the sticky key legend and the footer in the flow. */
  function reveal(upright: boolean, at: number): number {
    const p = upright ? pick(390, 844) : pick(1280, 720);
    const port = upright ? 844 : 720;
    const menu = (p.hh.app["root"] as unknown as { menu: FakeEl }).menu;
    p.top["sel"] = 2;
    const body = p.body();
    const legend = new FakeEl("div");
    legend.setAttribute("class", "key-legend");
    legend.rect = { ...box(0, 390, 90), top: port - 90, bottom: port };
    const foot = new FakeEl("div");
    foot.setAttribute("class", "panel-foot");
    menu.append(body, legend, foot);
    menu.rect = box(0, 390, port);
    menu.clientHeight = port;
    menu.scrollTop = 500;
    (menu.querySelector(".team-side") as FakeEl).rect = box(0, 390, 107);
    (menu.querySelector(".sel") as FakeEl).rect = { ...box(0, 390, 30), top: at, bottom: at + 30 };
    Object.assign(p.hh.app, { revealPending: true, revealedScreen: p.hh.call("clickScreen") });
    p.hh.call("revealHighlight");
    return at - (menu.scrollTop - 500);
  }

  it("a row the cursor reaches ends under the block, not behind it", () => {
    expect(reveal(true, 60)).toBe(107);
    expect(reveal(true, 107)).toBe(107);
  });

  it("and above the sticky key legend, on the phone and on desktop", () => {
    expect(reveal(true, 800) + 30).toBe(844 - 90);
    expect(reveal(false, 700) + 30).toBe(720 - 90);
  });
});
