// Test-writer's tests for phone layout chunk 5, the menu-mode screens on phones, written from the
// spec (docs/specs/m2-phone-layout.md: the screen table rows for Main menu, Pregame, Pause, Settings
// and Controls, Box score and game log, Halftime and end of game; the dense-table rule; PH16 (menu
// parts), PH18, PH19, PH29; "Chunk 5 rulings (2026-12-08)" R17 to R20, which win over older text;
// DESIGN.md Layout, Phones, Typography and Pregame), not from the build. The engineer's own tests are
// phone-menus.test.ts.
//
// What these can and cannot measure. The repo has no jsdom and no browser, so:
//  - Computed CSS values (font sizes, which rule wins, a custom property) come from css-cascade.ts,
//    a small cascade over styles.css itself: real rules, real specificity, real var()/calc()/min().
//  - Structure (which element is where, which rows a screen has, which classes the App sets) comes
//    from the App's own methods run on the fake DOM (fake-dom.ts).
//  - A pixel width, a wrap, an overflow, a rect meeting another rect is a browser's answer. Where a
//    decision depends on one (R18's codes, R20 (d)'s column drops, R20 (e)'s rows that follow), the
//    test gives the fake DOM a labelled width model made of the spec's own measured figures and checks
//    the App's decision against an oracle written from the spec's words. That checks the logic. It
//    does not prove the pixels: every check named "browser" below needs a real browser (PH33).
//
// Needs a real browser (not faked here): PH29's "the frame has no horizontal overflow" and the
// wordmark's one-line-or-two split; R18's "no name wraps, overflows or meets the VS disc" in real
// Barlow Condensed widths; R19's "every title has scrollWidth <= clientWidth" and its column has no
// sideways scroll; R20 (a)'s bottom alignment and x ranges as laid out; R20 (d)'s real column widths;
// R20 (e)'s real row heights; R20 (g)'s "no horizontal overflow"; PH18's scrollHeight == clientHeight.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appHarness, FakeEl, installFakeDom, type AppHarness } from "./fake-dom";
import { ClickPicker } from "../src/ui/click";
import { fitDenseTable } from "../src/ui/denseTable";
import { faceoffBand, fitFaceoffBand, type FaceoffTeam, type Side } from "../src/ui/faceoff";
import { matchupIntro } from "../src/ui/intro";
import { NO_INSETS } from "../src/ui/layout";
import { shortGeometry } from "../src/ui/phone";
import { BOX_TABS } from "../src/ui/screens";
import { TOUCH_CONTROLS } from "../src/ui/app";
import { declaredValue, el, evalLength, fontSizePx, htmlFor, lengthPx, substitute, type El, type Env } from "./css-cascade";
import { simGame } from "./sim-games";

// The real fitter, wrapped so a test can read the arguments the App passes it (R20 (b): the words cap at 125%).
vi.mock("../src/ui/faceoff", async (orig) => {
  const real = await orig<typeof import("../src/ui/faceoff")>();
  return { ...real, fitFaceoffBand: vi.fn(real.fitFaceoffBand) };
});

type Any = Record<string, unknown>;
const G = globalThis as unknown as Any;
const root = join(import.meta.dirname, "../../..");
const css = readFileSync(join(root, "packages/app/src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The spec's phone sizes this chunk names (R17, R18, R19, R20 (g)): two upright, one sideways. */
const PHONES: readonly (readonly [number, number])[] = [
  [320, 480],
  [390, 660],
  [656, 300],
];
/** R20 (a)'s sideways sizes. */
const SIDEWAYS: readonly (readonly [number, number])[] = [
  [656, 300],
  [750, 360],
  [860, 330],
];
const TEXT = [100, 150, 200] as const;
const isShort = (w: number, h: number): boolean => w > h;

// ---------------------------------------------------------------- the App on a phone, in the fake DOM

interface Phone {
  readonly hh: AppHarness;
  readonly app: Any;
  readonly html: FakeEl;
  readonly htmlEl: El;
  readonly env: Env;
  readonly mode: "stacked" | "short";
  readonly g: ReturnType<typeof simGame>;
}

const saved = { doc: G["document"], gcs: G["getComputedStyle"] };
afterEach(() => {
  G["document"] = saved.doc;
  G["getComputedStyle"] = saved.gcs;
  vi.clearAllMocks();
});

/** The worker's box score reply for a game, asked once (it does not change). */
const boxCache = new Map<number, { box: unknown; players: unknown[] }>();
function boxOf(g: ReturnType<typeof simGame>): { box: unknown; players: unknown[] } {
  const hit = boxCache.get(g.seed);
  if (hit !== undefined) return hit;
  const before = g.sent.length;
  (g.session as unknown as { handle(m: unknown): void }).handle({ t: "box" });
  const m = g.sent.slice(before).find((x) => x.t === "box");
  if (m === undefined || m.t !== "box") throw new Error("no box reply");
  const out = { box: m.box, players: Object.values(m.players.players) };
  boxCache.set(g.seed, out);
  return out;
}

/** The sim game's matchup with a team code on each side (the App gets them from data/teams/codes.json). */
function withCodes(m: ReturnType<typeof simGame>["matchup"]): ReturnType<typeof simGame>["matchup"] {
  return { ...m, away: { ...m.away, code: "LYN" }, home: { ...m.home, code: "SEN" } };
}

/** An App on a w x h phone at `text` percent text, run through its own onResize, with a finished game's data. */
function phoneApp(w: number, h: number, o: { text?: number; input?: "touch" | "keys"; game?: boolean; box?: boolean } = {}): Phone {
  const text = o.text ?? 100;
  installFakeDom(w, h);
  const html = new FakeEl("html");
  const doc = G["document"] as Any;
  doc["documentElement"] = html;
  doc["body"] = new FakeEl("body");
  G["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px", rowGap: "4px" });
  const g = simGame(2);
  const hh = appHarness({ matchup: withCodes(g.matchup), human: g.human, events: g.events, settings: { textSize: text as never } });
  const app = hh.app as unknown as Any;
  const small = new FakeEl("div");
  small.append(new FakeEl("p"));
  (app["root"] as Any)["small"] = small;
  Object.assign(app, {
    insetProbe: undefined,
    render: () => undefined,
    clicks: new ClickPicker<unknown>(),
    heldKey: null,
    pressed: null,
    sheetRowsChoice: null,
    touchHintSeen: true,
    inputMode: o.input ?? "touch",
    phoneTween: null,
    phoneWin: null,
    phoneScreen: null,
    routeFadeAt: null,
    callingAt: -1e9,
    railPlay: null,
    bugShown: null,
    trackerShown: null,
    menuEnter: null,
    railKey: "",
    thisPlayKey: "",
    status: "",
    flights: { get: () => null, start: () => undefined },
    client: { send: () => undefined },
    animator: { cameraY: () => 0, rawCamera: () => 0, redraw: () => undefined, relayout: () => undefined, shown: () => null, pause: () => undefined, resume: () => undefined, marks: () => [], skip: () => undefined },
  });
  hh.call("onResize");
  (hh.game as Any)["state"] = g.state;
  if (o.box !== false) app["box"] = boxOf(g);
  if (o.game === false) app["game"] = null;
  const mode = isShort(w, h) ? "short" : "stacked";
  return { hh, app, html, htmlEl: htmlFor(mode, text), env: { width: w, height: h, hover: false }, mode, g };
}

/** The cascade element for a fake-DOM node: its ancestors up to the screen's container, under body and html. */
function pathOf(p: Phone, node: FakeEl, top: "menu" | "panel"): El {
  const anc: FakeEl[] = [];
  for (let n: FakeEl | null = node; n !== null; n = n.parentElement) anc.unshift(n);
  const body = el("body", [], p.htmlEl);
  let parent: El = body;
  anc.forEach((f, i) => {
    const attrs: Record<string, string> = {};
    for (const [k, v] of f.attrs) if (k !== "class") attrs[k] = v;
    const inline: Record<string, string> = {};
    for (const [k, v] of Object.entries(f.style)) if (typeof v === "string") inline[k] = v;
    if (i === 0) {
      const base = top === "menu" ? el("section", ["main-menu"], body) : el("section", ["panel", "overlay", ...f.classes], el("main", ["layout"], body));
      parent = base;
      return;
    }
    parent = el(f.tagName, f.classes, parent, inline, attrs);
  });
  return parent;
}

/** Mounts a menu-mode frame in #main-menu's place and returns it. */
function mountMenu(p: Phone, top: Any | null, matchup?: ReturnType<typeof simGame>["matchup"]): FakeEl {
  p.app["game"] = null;
  p.app["matchup"] = matchup ?? withCodes(p.g.matchup);
  p.app["human"] = "away";
  p.app["stack"] = top === null ? [] : [top];
  const frame = p.hh.call<FakeEl>("menuFrame");
  const menu = (p.app["root"] as Any)["menu"] as FakeEl;
  menu.replaceChildren(frame);
  return frame;
}

/** Puts `stack` over the game, places the overlay and fills the panel with its content (game mode). */
function mountPanel(p: Phone, ...stack: Any[]): FakeEl {
  p.app["stack"] = [{ id: "game" }, ...stack];
  p.hh.call("placeOverlays");
  const panel = p.hh.panel;
  panel.replaceChildren(...p.hh.call<FakeEl[]>("panelContent"));
  return panel;
}

const px = (s: string | undefined): number => parseFloat(s ?? "NaN");

// ================================================================ PH29 and R17: the wordmark is a fixed 44 px

describe("PH29, R17: the phone wordmark is 44 px at every text size (a fixed size, no text-scale term)", () => {
  const cases = PHONES.flatMap(([w, h]) => TEXT.map((t) => [w, h, t] as const));

  it.each(cases)("%ix%i at %i%% text: both wordmark forms compute to 44 px, and the h1 is live text a screen reader reads", (w, h, t) => {
    const p = phoneApp(w, h, { text: t });
    const frame = mountMenu(p, { id: "title" });
    const wm = frame.querySelector("h1");
    expect(wm?.has("wordmark")).toBe(true);
    expect(wm?.textContent.replace(/\s+/g, " ").trim()).toBe("Clipboard Football");
    expect(frame.querySelectorAll("canvas").some((c) => c.has("wordmark"))).toBe(false);
    const path = pathOf(p, wm as FakeEl, "menu");
    expect(fontSizePx(path, p.env)).toBe(44);
    // The other form (type.wordmark's `small`) takes the same 44, not 56.
    const small = el("h1", ["wordmark", "small"], path.parent, undefined, undefined);
    expect(fontSizePx(small, p.env)).toBe(44);
    // The text scale really is on the page: the tagline under it still follows the text size.
    const tag = el("p", ["tagline"], path.parent);
    expect(fontSizePx(tag, p.env)).toBeCloseTo(17 * (t / 100), 5);
  });

  // Clipboard spec revision 2 (CL40, "Tests that move"): the same 44 px now holds on every form, so the rule is `.menu-frame.splash .wordmark`.
  it("the phone wordmark's declaration names no --text-scale (R17: a term that does nothing has no job)", () => {
    const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => /(^|\n|,)\s*\.menu-frame\.splash \.wordmark\b/.test(m[1] as string) && /font-size/.test(m[2] as string));
    expect(rule, "no phone wordmark rule").toBeDefined();
    const fs = /font-size:\s*([^;]+);/.exec(rule?.[2] ?? "")?.[1]?.trim();
    // Revision 2.1 (CL40): 44 px except the fitted cases (a sideways phone, an upright one at fit step 3),
    // where fitWordmark sets --wordmark-size (28 to 44 px); no text-scale term either way.
    expect(fs).toBe("var(--wordmark-size, var(--menu-title-size))");
    expect(fs).not.toMatch(/text-scale/);
  });

  it("desktop's main menu takes the same 44 px (clipboard spec revision 2, CL40); a wordmark outside the main menu's frame still scales with the text size", () => {
    const desk = htmlFor("stacked", 200);
    const noPhone: El = { ...desk, classes: [] };
    const wm = el("h1", ["wordmark"], el("div", ["menu-brand"], el("div", ["menu-frame", "splash"], el("section", ["main-menu"], el("body", [], noPhone)))));
    expect(fontSizePx(wm, { width: 1280, height: 720, hover: true })).toBe(44);
    const other = el("h1", ["wordmark"], el("div", ["menu-brand"], el("div", ["menu-frame"], el("section", ["main-menu"], el("body", [], noPhone)))));
    expect(fontSizePx(other, { width: 1280, height: 720, hover: true })).toBe(96 * 2);
  });
});

// ================================================================ R18: long nicknames, both halves take the code

/**
 * THE WIDTH MODEL. The spec's measured widths at display 22 px (R18): BADGERHOUNDS 124, THUNDERBIRDS
 * 119, PROSPECTORS 111, KINGFISHERS 102; width scales with the font size. Any other word (a short
 * nickname, a three-letter code) is 9.5 px per letter at 22 px: an assumption, but far from every limit.
 */
const W22: Readonly<Record<string, number>> = { BADGERHOUNDS: 124, THUNDERBIRDS: 119, PROSPECTORS: 111, KINGFISHERS: 102 };
const widthAt = (text: string, size: number): number => ((W22[text.toUpperCase()] ?? text.length * 9.5) * size) / 22;
const LONG = ["Badgerhounds", "Thunderbirds", "Prospectors", "Kingfishers"] as const;
const CODE: Readonly<Record<string, string>> = { Badgerhounds: "BGH", Thunderbirds: "THB", Prospectors: "PRO", Kingfishers: "KNG", Owls: "OWL", Cranes: "CRN", Hawks: "HWK" };

/**
 * The words a half shows in its name: the code in codes mode, else the nickname. A build may do it as
 * two spans (.nick, .code) under a class, or by swapping the text; both read the same here.
 */
function visibleName(name: FakeEl, codesMode: boolean): string {
  const walk = (e: FakeEl): string =>
    e.children
      .map((c) => {
        if (!(c instanceof FakeEl)) return c.textContent;
        if (c.hidden || c.style["display"] === "none") return "";
        if (c.has("nick") && codesMode) return "";
        if (c.has("code") && !codesMode) return "";
        return walk(c);
      })
      .join("");
  return walk(name);
}
const codesMode = (band: FakeEl, half: FakeEl, name: FakeEl): boolean => [band, half, name].some((e) => e.classes.some((c) => /^(codes?|fo-codes?|show-codes?)$/.test(c)));

interface Surface {
  readonly label: string;
  readonly bandW: number;
  readonly height: number;
  readonly kind: "pregame" | "halftime" | "intro";
}

/** Gives a band the fake DOM's missing layout: the width model above and fixed line heights. */
const CITY_PX = 17;
/** Inter at `size` px: the spec measured "Brightwater" at about 105 px at 17 and 80 at 13, so 0.5625 em a letter; a space 0.28 em. */
const wordPx = (word: string, size: number): number => word.length * 0.5625 * size;
function wrapLines(text: string, size: number, room: number): number {
  let lines = 1;
  let used = 0;
  for (const w of text.split(" ")) {
    const x = wordPx(w, size);
    if (used > 0 && used + 0.28 * size + x > room) {
      lines++;
      used = x;
    } else used += (used > 0 ? 0.28 * size : 0) + x;
  }
  return lines;
}
function modelBand(band: FakeEl, bandW: number, ts = 1): void {
  const def = (e: FakeEl, k: string, get: () => number): void => void Object.defineProperty(e, k, { get, configurable: true });
  def(band, "clientWidth", () => bandW);
  for (const half of band.querySelectorAll(".fo-half")) {
    const name = half.querySelector(".fo-name") as FakeEl;
    const words = half.querySelector(".fo-words") as FakeEl;
    const score = half.querySelector(".fo-score");
    const size = (): number => px(name.style["fontSize"]);
    const text = (): string => visibleName(name, codesMode(band, half, name));
    def(name, "scrollWidth", () => widthAt(text(), size()));
    def(name, "offsetWidth", () => widthAt(text(), size()));
    def(name, "offsetHeight", () => size());
    const city = half.querySelector(".fo-city");
    const cityLines = (): number => (city === null ? 1 : wrapLines(city.textContent, parseFloat(city.style["fontSize"] ?? "") || CITY_PX * ts, bandW / 2 - 54));
    const cityH = (): number => (city === null ? 24 : cityLines() * (parseFloat(city.style["fontSize"] ?? "") || CITY_PX * ts) * 1.4);
    def(words, "offsetHeight", () => 18 + cityH() + size());
    if (city !== null) {
      def(city, "scrollWidth", () => Math.max(...city.textContent.split(" ").map((w) => wordPx(w, parseFloat(city.style["fontSize"] ?? "") || CITY_PX * ts))));
      def(city, "offsetHeight", cityH);
      // The fit sets width: min-content to read the widest word; otherwise the whole line.
      def(city, "offsetWidth", () => {
        const z = parseFloat(city.style["fontSize"] ?? "") || CITY_PX * ts;
        const ws = city.textContent.split(" ").map((x) => wordPx(x, z));
        return city.style["width"] === "min-content" ? Math.max(...ws) : ws.reduce((a, b) => a + b, 0) + 0.28 * z * (ws.length - 1);
      });
    }
    if (score !== null) def(score, "offsetHeight", () => 56);
  }
}

const teamsOf = (away: string, home: string, places: readonly [string, string] = ["Glass Lake", "Iron Falls"]): Record<Side, FaceoffTeam & { code: string }> => ({
  away: { fill: "#123456", ring: "#ffffff", place: places[0], nickname: away, code: CODE[away] ?? "AAA" },
  home: { fill: "#654321", ring: "#ffffff", place: places[1], nickname: home, code: CODE[home] ?? "HHH" },
});

function buildBand(s: Surface, teams: Record<Side, FaceoffTeam>): { band: FakeEl; label: FakeEl } {
  installFakeDom(320, 480);
  G["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px", rowGap: "4px" });
  if (s.kind === "intro") {
    const intro = matchupIntro(teams, "away", () => ({ away: null, home: null }), () => undefined);
    const band = intro.el.querySelector(".intro-band") as unknown as FakeEl;
    return { band, label: intro.el as unknown as FakeEl };
  }
  const band = faceoffBand(teams, { you: "away", ...(s.kind === "halftime" ? { scores: { away: 10, home: 7 } } : {}) }) as unknown as FakeEl;
  return { band, label: band };
}

describe("R18: when either nickname fails at 22 px, both halves show their codes (320x480, 656x300, the intro at 320)", () => {
  // The room beside the VS disc: half the band, less 16 px padding, the disc's 32 px radius and 6 px clear.
  // The spec's figures: 90 px in the 320 sheet (band 288), 106 px in the full-width intro (band 320).
  const room = (bandW: number): number => bandW / 2 - 54;
  const short = shortGeometry(656, 300, NO_INSETS).column.width;
  const surfaces: Surface[] = [
    { label: "halftime sheet at 320x480", bandW: 288, height: 160, kind: "halftime" },
    { label: "pregame sheet at 320x480", bandW: 288, height: 140, kind: "pregame" },
    { label: "halftime split column at 656x300", bandW: short, height: 160, kind: "halftime" },
    { label: "intro at 320", bandW: 320, height: 200, kind: "intro" },
  ];
  const pairs: readonly (readonly [string, string])[] = [...LONG.flatMap((n) => [[n, "Owls"] as const, ["Owls", n] as const]), ["Cranes", "Hawks"], ["Owls", "Hawks"]];

  it("the model reproduces the spec's room figures: 90 px in the sheet, 106 in the intro, and which of the four fail", () => {
    expect(room(288)).toBe(90);
    expect(room(320)).toBe(106);
    expect(LONG.filter((n) => widthAt(n, 22) > room(288))).toEqual([...LONG]);
    expect(LONG.filter((n) => widthAt(n, 22) > room(320))).toEqual(["Badgerhounds", "Thunderbirds", "Prospectors"]);
  });

  for (const s of surfaces) {
    for (const t of [100, 200]) {
      it.each(pairs)(`${s.label}, ${t}% text, %s at %s: codes on both halves exactly when either fails at 22; never under 22; fits; names kept for screen readers`, (a, b) => {
        const ts = Math.min(t / 100, 1.25);
        const teams = teamsOf(a, b);
        const { band, label } = buildBand(s, teams);
        modelBand(band, s.bandW);
        const res = fitFaceoffBand(band as unknown as HTMLElement, s.height, ts);
        const fails = Math.max(widthAt(a, 22), widthAt(b, 22)) > room(s.bandW);
        const halves = band.querySelectorAll(".fo-half");
        expect(halves).toHaveLength(2);
        const shown = halves.map((half) => {
          const name = half.querySelector(".fo-name") as FakeEl;
          return { half, name, text: visibleName(name, codesMode(band, half, name)).trim(), size: px(name.style["fontSize"]) };
        });
        // Both halves show codes exactly when either nickname fails at 22 px; otherwise both show nicknames.
        expect(shown.map((x) => x.text), `room ${room(s.bandW)}`).toEqual(fails ? [teams.away.code, teams.home.code] : [a, b]);
        for (const x of shown) {
          // Never under 22, never over 56 times the capped scale.
          expect(x.size).toBeGreaterThanOrEqual(22);
          expect(x.size).toBeLessThanOrEqual(56 * ts + 1e-9);
          // Fits its room at its final size, so it is never cut and never reaches the disc (in the model).
          expect(widthAt(x.text, x.size)).toBeLessThanOrEqual(room(s.bandW) + 0.5);
        }
        expect(res.over, "a name still overflows at 22").toBe(false);
        // The screen reader's sentence is one label, with the full nicknames; the halves are hidden, so the code is visual only.
        const sentence = label.getAttribute("aria-label") ?? "";
        expect(sentence).toContain(a);
        expect(sentence).toContain(b);
        for (const x of shown) expect(x.half.getAttribute("aria-hidden")).toBe("true");
      });
    }
  }

  it("never wrapped: a band name is nowrap in the phone CSS (CSS, not a measurement)", () => {
    const p = phoneApp(320, 480);
    const { band } = buildBand(surfaces[0] as Surface, teamsOf("Badgerhounds", "Owls"));
    const panel = p.hh.panel;
    panel.replaceChildren(band);
    const name = band.querySelector(".fo-name") as FakeEl;
    expect(declaredValue(pathOf(p, name, "panel"), "white-space", p.env)).toBe("nowrap");
  });

  it("the spec's four nicknames each fail the 320 sheet at 22 px and three fail the intro: the pairs above exercise both branches", () => {
    // Kingfishers with a short partner: nicknames at the intro, codes in the sheet. This is the spec's
    // own boundary case (102 against 106 and 90).
    const sheet = surfaces[0] as Surface;
    const intro = surfaces[3] as Surface;
    for (const [s, expectCodes] of [
      [sheet, true],
      [intro, false],
    ] as const) {
      const teams = teamsOf("Kingfishers", "Owls");
      const { band } = buildBand(s, teams);
      modelBand(band, s.bandW);
      fitFaceoffBand(band as unknown as HTMLElement, s.height, 1);
      const names = band.querySelectorAll(".fo-name").map((n, i) => visibleName(n, codesMode(band, band.querySelectorAll(".fo-half")[i] as FakeEl, n)).trim());
      expect(names).toEqual(expectCodes ? ["KNG", "OWL"] : ["Kingfishers", "Owls"]);
    }
  });
});

// ================================================================ R19: every phone title is 44 px times min(text, 1.5)

describe("R19: every phone sheet and menu-mode title is 44 px times min(text scale, 1.5)", () => {
  const want = (t: number): number => 44 * Math.min(t / 100, 1.5);
  const gameTops: readonly (readonly [string, Any])[] = [
    ["Halftime", { id: "halftime", done: false }],
    ["Final", { id: "end" }],
    ["Box score", { id: "box", tab: "Team" }],
    ["Paused", { id: "pause" }],
    ["Settings", { id: "settings" }],
    ["Controls", { id: "controls" }],
    ["Last play", { id: "details" }],
  ];
  const cases = PHONES.flatMap(([w, h]) => TEXT.map((t) => [w, h, t] as const));

  it("the wanted sizes are 44, 66 and 66 at 100, 150 and 200%", () => {
    expect(TEXT.map(want)).toEqual([44, 66, 66]);
  });

  describe.each(cases)("%ix%i at %i%% text", (w, h, t) => {
    it.each(gameTops)("game sheet: %s", (title, top) => {
      const p = phoneApp(w, h, { text: t });
      const panel = mountPanel(p, top);
      const h1 = panel.querySelector("h1") as FakeEl;
      expect(h1.textContent).toBe(title);
      expect(fontSizePx(pathOf(p, h1, "panel"), p.env)).toBeCloseTo(want(t), 6);
    });

    it("game sheet: Final, OT (overtime played)", () => {
      const p = phoneApp(w, h, { text: t });
      (p.hh.game as Any)["state"] = { ...(p.g.state as unknown as Any), period: 5 };
      const panel = mountPanel(p, { id: "end" });
      const h1 = panel.querySelector("h1") as FakeEl;
      expect(h1.textContent).toBe("Final, OT");
      expect(fontSizePx(pathOf(p, h1, "panel"), p.env)).toBeCloseTo(want(t), 6);
    });

    it("game sheet: the loading title and the error title", () => {
      for (const [set, title] of [
        [{ loading: { file: "teams.json", done: 1, total: 3 } }, "Loading league data"],
        [{ fatal: { title: "Something went wrong in the game engine.", lines: ["x"] } }, "Something went wrong in the game engine."],
      ] as const) {
        const p = phoneApp(w, h, { text: t });
        Object.assign(p.app, set);
        p.app["stack"] = [{ id: "game" }];
        p.hh.panel.replaceChildren(...p.hh.call<FakeEl[]>("panelContent"));
        const h1 = p.hh.panel.querySelector("h1") as FakeEl;
        expect(h1.textContent).toBe(title);
        expect(fontSizePx(pathOf(p, h1, "panel"), p.env)).toBeCloseTo(want(t), 6);
      }
    });

    it.each([
      ["Settings", { id: "settings" }],
      ["Controls", { id: "controls" }],
    ] as const)("menu mode: %s", (title, top) => {
      const p = phoneApp(w, h, { text: t });
      const frame = mountMenu(p, top);
      const h1 = frame.querySelector("h1") as FakeEl;
      expect(h1.textContent).toBe(title);
      expect(h1.has("menu-title")).toBe(true);
      expect(fontSizePx(pathOf(p, h1, "menu"), p.env)).toBeCloseTo(want(t), 6);
    });

    it("menu mode: the error title", () => {
      const p = phoneApp(w, h, { text: t });
      p.app["fatal"] = { title: "Could not load the league data.", lines: ["x"] };
      const frame = mountMenu(p, { id: "title" });
      const h1 = frame.querySelector("h1") as FakeEl;
      expect(h1.has("menu-title")).toBe(true);
      expect(fontSizePx(pathOf(p, h1, "menu"), p.env)).toBeCloseTo(want(t), 6);
    });
  });

  it("desktop titles are unchanged: the panel title still scales with the whole text size", () => {
    const html: El = { ...htmlFor("stacked", 200), classes: [] };
    const h1 = el("h1", [], el("section", ["panel", "overlay"], el("main", ["layout"], el("body", [], html))));
    expect(fontSizePx(h1, { width: 1280, height: 720, hover: true })).toBe(88);
  });
});

// ================================================================ R20 (a): the split form in short mode

describe("R20 (a): short mode's split form for the box score, log, halftime, final and Controls; Settings and Pause over the side column", () => {
  const splitTops: readonly (readonly [string, Any])[] = [...BOX_TABS.map((t) => [`box score, ${t}`, { id: "box", tab: t }] as const), ["halftime", { id: "halftime", done: false }], ["final", { id: "end" }], ["Controls", { id: "controls" }]];

  describe.each(SIDEWAYS)("%ix%i", (w, h) => {
    const geo = shortGeometry(w, h, NO_INSETS);
    it.each(splitTops)("%s: content left in the field column's width, rows in the side column's place", (_n, top) => {
      const p = phoneApp(w, h);
      const panel = mountPanel(p, top);
      expect(panel.has("short-split")).toBe(true);
      expect(panel.has("phone-sheet")).toBe(true);
      expect(panel.style["left"]).toBe("0px");
      expect(panel.style["width"]).toBe(`${w}px`);
      expect(panel.style["top"]).toBe(`${geo.bandBottom}px`);
      expect(panel.style["--split-content-w"]).toBe(`${geo.column.width}px`);
      expect(panel.style["--split-rows-w"]).toBe(`${geo.side.width}px`);
      expect(panel.style["--split-left"]).toBe(`${geo.column.left}px`);
      // The rows land on the side column's x range: content, a 16 px gap, then rows.
      expect(geo.column.left + geo.column.width + 16).toBe(geo.side.left);
      expect(geo.side.left + geo.side.width).toBeLessThanOrEqual(w);
      // docs/specs/m2-close-and-back.md: where Close shows, the title and Close lead across both columns, and no Back row is drawn.
      const closes = top["id"] !== "halftime" && top["id"] !== "end";
      const [head] = panel.elements;
      if (closes) {
        expect(head?.has("head-line")).toBe(true);
        expect(head?.elements.map((e) => e.tagName)).toEqual(["h1", "button"]);
        expect(declaredValue(pathOf(p, head as FakeEl, "panel"), "grid-column", p.env)).toBe("1 / -1");
      }
      const [left, right] = panel.elements.slice(closes ? 1 : 0);
      expect(left?.has("split-content")).toBe(true);
      if (!closes) expect(left?.elements[0]?.tagName).toBe("h1");
      expect(left?.querySelectorAll(".rows")).toHaveLength(0);
      expect(declaredValue(pathOf(p, left as FakeEl, "panel"), "overflow-y", p.env)).toBe("auto");
      expect(declaredValue(pathOf(p, panel, "panel"), "grid-template-columns", p.env)).toBe("var(--split-content-w, 1fr) var(--split-rows-w, 1fr)");
      // Controls is tables to read and nothing to pick: its content takes both columns.
      if (top["id"] === "controls") {
        expect(right?.has("panel-foot")).toBe(true);
        expect(left?.has("whole")).toBe(true);
        return;
      }
      expect(right?.has("split-rows")).toBe(true);
      // The rows are all in the right column and none in the left.
      const rows = right?.querySelector(".rows") as FakeEl;
      expect(rows.querySelectorAll(".row").length).toBeGreaterThanOrEqual(2);
      expect(rows.querySelectorAll(".row").some((r) => /back|menu|main menu/i.test(r.textContent))).toBe(!closes);
      // The CSS that bottom-aligns and scrolls them (cascade, not layout).
      const pth = pathOf(p, right as FakeEl, "panel");
      expect(declaredValue(pth, "justify-content", p.env)).toBe("flex-end");
    });

    it("halftime and final: the left column holds the title, then the band, then the line score", () => {
      for (const id of ["halftime", "end"]) {
        const p = phoneApp(w, h);
        const panel = mountPanel(p, { id, ...(id === "halftime" ? { done: false } : {}) });
        const left = panel.elements[0] as FakeEl;
        const order = left.all().map((e) => e.tagName + (e.has("faceoff") ? ".faceoff" : e.has("line-score") ? ".line-score" : ""));
        const title = order.indexOf("h1");
        const band = order.indexOf("div.faceoff") >= 0 ? order.indexOf("div.faceoff") : order.indexOf("div.faceoff");
        const iBand = left.all().findIndex((e) => e.has("faceoff"));
        const iLine = left.all().findIndex((e) => e.has("line-score"));
        expect(title).toBe(0);
        expect(band).toBeGreaterThan(title);
        expect(iBand).toBeGreaterThan(0);
        expect(iLine).toBeGreaterThan(iBand);
      }
    });

    it.each([
      ["Settings", { id: "settings" }],
      ["Pause", { id: "pause" }],
    ] as const)("%s lies over the side column, not split", (_n, top) => {
      const p = phoneApp(w, h);
      const panel = mountPanel(p, top);
      expect(panel.has("short-split")).toBe(false);
      expect(panel.style["left"]).toBe(`${geo.side.left}px`);
      expect(panel.style["width"]).toBe(`${geo.side.width}px`);
    });

    it("menu mode (no game): Settings and Controls stay a centered sheet, not split", () => {
      const p = phoneApp(w, h);
      for (const id of ["settings", "controls"]) {
        const frame = mountMenu(p, { id });
        expect(frame.querySelectorAll(".split-rows")).toHaveLength(0);
        expect(declaredValue(pathOf(p, frame, "menu"), "margin", p.env)).toBe("0 auto");
        expect(declaredValue(pathOf(p, frame, "menu"), "max-width", p.env)).toBe("var(--menu-narrow-max)");
      }
    });
  });

  it.each([
    [390, 660],
    [320, 480],
  ])("upright %ix%i never splits", (w, h) => {
    for (const top of [{ id: "box", tab: "Team" }, { id: "halftime", done: false }, { id: "end" }, { id: "controls" }]) {
      const p = phoneApp(w, h);
      const panel = mountPanel(p, top);
      expect(panel.has("short-split")).toBe(false);
    }
  });
});

// ================================================================ R20 (b): the band's words cap at 125%

describe("R20 (b): at 150% and 200% the band's sizes and height equal the 125% ones", () => {
  const bandSizes = (p: Phone, hero: boolean): Record<string, number> => {
    const html = p.htmlEl;
    // Pregame's band is in a menu-mode frame; halftime's and final's, and the line score, are on a game sheet.
    const sheet = hero ? el("section", ["panel", "overlay", "phone-sheet"], el("main", ["layout"], el("body", [], html))) : el("div", ["menu-frame"], el("section", ["main-menu"], el("body", [], html)));
    const band = el("div", hero ? ["faceoff", "scored"] : ["faceoff"], el("section", ["sheet"], sheet));
    const half = el("div", ["fo-half", "away"], band);
    const words = el("div", ["fo-words"], half);
    const side = el("span", ["fo-side"], words);
    const ls = el("table", ["line-score", "hero"], el("section", ["sheet"], sheet));
    const band_ = {
      side: fontSizePx(side, p.env),
      you: fontSizePx(el("span", ["you"], side), p.env),
      city: fontSizePx(el("span", ["fo-city"], words), p.env),
      name: fontSizePx(el("span", ["fo-name"], words), p.env),
      score: fontSizePx(el("span", ["fo-score"], half), p.env),
      vs: fontSizePx(el("div", ["fo-vs"], band), p.env),
    };
    // The hero line score is on halftime and final only, in a game sheet.
    return hero
      ? {
          ...band_,
          lineScore: fontSizePx(ls, p.env),
          lineHead: fontSizePx(el("th", [], el("tr", [], ls), undefined, { scope: "col" }), p.env),
          lineCell: fontSizePx(el("td", ["ls-q"], el("tr", [], ls)), p.env),
          lineRow: fontSizePx(el("th", [], el("tr", [], ls), undefined, { scope: "row" }), p.env),
        }
      : band_;
  };

  it.each(PHONES)("%ix%i, CSS: every size on the band and in the hero line score at 150% and 200% equals its 125% size", (w, h) => {
    for (const hero of [false, true]) {
      const base = bandSizes(phoneApp(w, h, { text: 125 }), hero);
      for (const t of [150, 200]) {
        const at = bandSizes(phoneApp(w, h, { text: t }), hero);
        const diff = Object.keys(base).filter((k) => at[k] !== base[k]).map((k) => `${k}: ${at[k]} at ${t}% against ${base[k]} at 125%`);
        expect(diff, `${hero ? "halftime and final" : "pregame"} band`).toEqual([]);
      }
      // And the 125% sizes really are the scaled ones (so "equal" is not "equally unscaled").
      expect(base["name"]).toBe(70);
      expect(base["score"]).toBe(70);
      expect(base["city"]).toBeCloseTo(17 * 1.25, 6);
      if (hero) expect(base["lineScore"]).toBeCloseTo(22 * 1.25, 6);
    }
  });

  it.each(PHONES)("%ix%i, JS: the fit gets the same capped scale at 150% and 200% as at 125%, and the band's --fo-h is the same", (w, h) => {
    const seen: Record<number, { scale: number; fo: string | undefined }> = {};
    for (const t of [125, 150, 200]) {
      const p = phoneApp(w, h, { text: t });
      const frame = mountMenu(p, { id: "pregame" });
      const fit = fitFaceoffBand as unknown as ReturnType<typeof vi.fn>;
      fit.mockClear();
      p.hh.call("fitPhoneTables", frame);
      expect(fit).toHaveBeenCalled();
      const [band, height, scale] = fit.mock.calls[0] as [FakeEl, number, number];
      seen[t] = { scale, fo: band.style["--fo-h"] };
      expect(height).toBe(140);
    }
    expect(seen[125]?.scale).toBe(1.25);
    expect(seen[150]?.scale).toBe(1.25);
    expect(seen[200]?.scale).toBe(1.25);
    expect(seen[150]?.fo).toBe(seen[125]?.fo);
    expect(seen[200]?.fo).toBe(seen[125]?.fo);
  });
});

// ================================================================ R20 (c): the Controls touch strings

// docs/specs/m2-auto-defense.md, Switching, adds "Take the defense back" to the ruling's 10.
describe("R20 (c): the Controls touch table is the 10 lines of the ruling and Take over, in plain words", () => {
  const SPEC: readonly (readonly [string, string])[] = [
    ["Pick a row", "Tap it"],
    ["Preview a call", "Hold its row to see it on the field. Lift to call it, slide off to cancel"],
    // Added by docs/specs/m3-calling-screen-playbook-and-routes.md, step 7.
    ["Why", "Tap Why on the calling screen for the coordinator's reasons"],
    // Worded by docs/specs/m2-close-and-back.md.
    ["Go back", "Tap Close or Back, or use your phone's back gesture or button"],
    ["Pause", "Tap Menu at the top right"],
    ["Last play, details, replay", "Tap the Last play lines, or the Last play button at the top right"],
    ["Skip a play or change its speed", "Tap Skip or Speed at the bottom while the play runs"],
    ["Take the defense back", "Tap Take over while their drive plays out"],
    ["Player card", "Tap a player on the field. Previous and Next, or a swipe on the card, page it"],
    ["Replay", "Play, step or jump with the buttons; drag or tap the bar; Paths at the top draws each player's path"],
    ["Game log", "Scroll it with a finger"],
    ["Matchup intro", "Tap anywhere to skip it"],
  ];

  it("TOUCH_CONTROLS equals those 11 lines exactly, in order", () => {
    expect(TOUCH_CONTROLS.map(([a, b]) => [a, b])).toEqual(SPEC.map(([a, b]) => [a, b]));
  });

  it('no line contains "strip", "mark" or "tile" (our names, not the player\'s), nor an em dash', () => {
    for (const [a, b] of TOUCH_CONTROLS) {
      expect(`${a} ${b}`.toLowerCase()).not.toMatch(/strip|mark|tile/);
      expect(`${a} ${b}`).not.toContain("—");
    }
  });

  it.each(PHONES)("%ix%i: Controls shows exactly those lines under Touch, then the keys, in touch mode; keys only otherwise", (w, h) => {
    const p = phoneApp(w, h, { input: "touch" });
    p.app["stack"] = [{ id: "controls" }];
    const body = p.hh.call<FakeEl[]>("screenBody", { id: "controls" });
    expect(body[0]?.textContent).toBe("Touch");
    const touch = body[1] as FakeEl;
    expect(touch.elements.map((r) => [r.elements[0]?.textContent, r.elements[1]?.textContent])).toEqual(SPEC.map(([a, b]) => [a, b]));
    const k = phoneApp(w, h, { input: "keys" });
    expect(k.hh.call<FakeEl[]>("screenBody", { id: "controls" }).map((e) => e.tagName)).toEqual(["table"]);
  });
});

// ================================================================ R20 (d): dense tables

/** The spec's drop orders (R20 (d)), by header word: each table keeps the columns a box score reads first. */
const DROPS: readonly (readonly [string, readonly string[], readonly string[]])[] = [
  ["Passing", ["Player", "C/A", "Yds", "TD", "INT", "Sk"], ["Sk"]],
  ["Rushing", ["Player", "Att", "Yds", "TD", "Long"], ["Long"]],
  ["Receiving", ["Player", "Tgt", "Rec", "Yds", "TD", "Long"], ["Long", "Tgt"]],
  ["Defense", ["Player", "Tkl", "Sk", "INT", "FF", "FR"], ["FR", "FF"]],
  ["Kicking", ["Player", "FG", "Long", "XP"], ["Long"]],
  ["Punting", ["Player", "Punts", "Yds", "Avg"], ["Yds"]],
];

function headOf(t: FakeEl): string[] {
  return (t.elements[0] as FakeEl).elements.map((c) => c.textContent.trim());
}

describe("R20 (d): dense tables at 320x480 (the drop order, then two lines with every pair)", () => {
  const tabs: readonly (readonly [string, string])[] = [
    ["Offense players", "box"],
    ["Defense players", "box"],
    ["Kicking", "box"],
  ];
  function boxTables(p: Phone): FakeEl[] {
    const out: FakeEl[] = [];
    for (const [tab] of tabs) {
      p.app["stack"] = [{ id: "game" }, { id: "box", tab }];
      out.push(...p.hh.call<FakeEl[]>("screenBody", { id: "box", tab }).flatMap((e) => (e.tagName === "table" ? [e] : e.querySelectorAll("table"))));
    }
    return out;
  }

  it("the built player tables carry the spec's drop orders (by column word), and the team and by-quarter tables carry none", () => {
    const p = phoneApp(320, 480);
    const tables = boxTables(p);
    for (const [name, head, drop] of DROPS) {
      const t = tables.find((x) => JSON.stringify(headOf(x)) === JSON.stringify(head));
      expect(t, `${name} table`).toBeDefined();
      const idx = (t?.getAttribute("data-drop") ?? "").split(",").filter((x) => x !== "").map(Number);
      expect(idx.map((i) => head[i]), `${name} drops`).toEqual(drop);
      expect(idx).not.toContain(0);
    }
    p.app["stack"] = [{ id: "game" }, { id: "box", tab: "Team" }];
    const team = p.hh.call<FakeEl[]>("screenBody", { id: "box", tab: "Team" }).filter((e) => e.tagName === "table");
    expect(team.length).toBeGreaterThanOrEqual(2);
    for (const t of team) expect(t.getAttribute("data-drop")).toBeNull();
  });

  /** The width model: column 0 is `nameW` px, every other column 44 px (56 for C/A); the table's box is 288 px. */
  function install(t: FakeEl, nameW: number, boxW = 288): void {
    const parent = new FakeEl("div");
    parent.append(t);
    const def = (e: FakeEl, k: string, get: () => number): void => void Object.defineProperty(e, k, { get, configurable: true });
    def(parent, "clientWidth", () => boxW);
    const width = (): number => {
      if (t.has("lines")) return boxW;
      const head = t.elements[0] as FakeEl;
      return head.elements.reduce((sum, c, i) => sum + (c.has("drop") ? 0 : i === 0 ? nameW : c.textContent.trim() === "C/A" ? 56 : 44), 0);
    };
    def(t, "offsetWidth", width);
    def(t, "scrollWidth", width);
    def(t, "clientWidth", () => boxW);
  }

  it.each([60, 120, 160, 190, 215, 240])("each table with a drop order drops in that order and stops at the first fit (name column %i px)", (nameW) => {
    const p = phoneApp(320, 480);
    const tables = boxTables(p);
    for (const [name, head, drop] of DROPS) {
      const t = tables.find((x) => JSON.stringify(headOf(x)) === JSON.stringify(head)) as FakeEl;
      install(t, nameW);
      const w = (gone: readonly string[]): number => head.reduce((s, c, i) => s + (gone.includes(c) ? 0 : i === 0 ? nameW : c === "C/A" ? 56 : 44), 0);
      // The oracle, from the spec's words: columns drop in order, stopping at the first that fits; none fits: two lines.
      let k = 0;
      while (w(drop.slice(0, k)) > 288 && k <= drop.length) k++;
      // k past the list: even with every droppable column gone it does not fit, so two lines.
      const expectGone: string[] | null = k > drop.length ? null : drop.slice(0, k);
      const form = fitDenseTable(t as unknown as HTMLElement, false);
      const dropped = head.filter((_, i) => (t.elements.every((r) => r.elements[i]?.has("drop")) ? true : false));
      if (expectGone === null) {
        expect(form, `${name}`).toBe("lines");
        expect(t.has("lines")).toBe(true);
        // The two-line form shows every column again, not only the dropped ones.
        expect(t.all().filter((c) => c.has("drop"))).toHaveLength(0);
      } else {
        expect(dropped.sort(), `${name} at name ${nameW}`).toEqual([...expectGone].sort());
        expect(form).toBe(expectGone.length === 0 ? "full" : "dropped");
        expect(t.has("lines")).toBe(false);
      }
      // Never the name column.
      expect(t.elements.some((r) => r.elements[0]?.has("drop"))).toBe(false);
    }
  });

  it("the two-line form shows every column's \"label value\" pair, the name line first; no table is left wider than its box", () => {
    const p = phoneApp(320, 480, { text: 200 });
    for (const t of boxTables(p)) {
      install(t, 150);
      const head = headOf(t);
      expect(fitDenseTable(t as unknown as HTMLElement, true)).toBe("lines");
      expect(t.all().filter((c) => c.has("drop"))).toHaveLength(0);
      const body = t.elements.slice(1);
      expect(body.length).toBeGreaterThan(0);
      for (const r of body) {
        expect(r.elements[0]?.getAttribute("data-label")).toBeNull();
        r.elements.slice(1).forEach((c, i) => expect(c.getAttribute("data-label")).toBe(head[i + 1]));
      }
      // The width after the form is the box's own, not a spill.
      expect((t as unknown as { scrollWidth: number }).scrollWidth).toBeLessThanOrEqual(288);
    }
  });

  it("the team table and the by-quarter table have no drop order: wider than the box, they go straight to two lines, the by-quarter table after its codes", () => {
    const p = phoneApp(320, 480);
    p.app["stack"] = [{ id: "game" }, { id: "box", tab: "Team" }];
    const panel = new FakeEl("div");
    panel.append(...p.hh.call<FakeEl[]>("screenBody", { id: "box", tab: "Team" }));
    const tables = panel.querySelectorAll("table");
    const byQ = tables.find((t) => headOf(t).includes("Final")) as FakeEl;
    const team = tables.find((t) => headOf(t)[0] === "" && !headOf(t).includes("Final")) as FakeEl;
    expect(byQ, "by-quarter table").toBeDefined();
    expect(team, "team table").toBeDefined();
    const def = (e: FakeEl, k: string, get: () => number): void => void Object.defineProperty(e, k, { get, configurable: true });
    // Width model: the name column is the swatch (24) plus what the name shows, 124 px at 22 px for a long
    // nickname and 30 for a code; every other column 44.
    const showName = (t: FakeEl): number => {
      const th = (t.elements[1] as FakeEl).elements[0] as FakeEl;
      const text = visibleName(th, t.has("codes"));
      return 24 + widthAt(text.trim(), 22);
    };
    for (const t of [byQ, team]) {
      const parent = new FakeEl("div");
      parent.append(t);
      def(parent, "clientWidth", () => 288);
      const w = (): number => (t.has("lines") ? 288 : showName(t) + 44 * ((t.elements[0] as FakeEl).elements.length - 1));
      def(t, "offsetWidth", w);
      def(t, "scrollWidth", w);
      def(t, "clientWidth", () => 288);
    }
    // Make the nicknames the long ones the spec measured.
    for (const t of [byQ, team]) for (const n of t.querySelectorAll(".nick")) n.children = [{ data: "Badgerhounds", textContent: "Badgerhounds" } as never];
    p.hh.call("fitPhoneTables", panel);
    // No drop order: nothing is ever dropped from either table.
    for (const t of [byQ, team]) expect(t.all().filter((c) => c.has("drop"))).toHaveLength(0);
    // The by-quarter table tried its codes before its lines: with codes it is 24 + 29 + 44 x periods wide.
    const periods = headOf(byQ).length - 1;
    const withCodes = 24 + widthAt("AAA", 22) + 44 * periods;
    if (withCodes <= 288) expect(byQ.has("codes") && !byQ.has("lines")).toBe(true);
    else expect(byQ.has("lines")).toBe(true);
  });
});

// ================================================================ R20 (e): rows that would take more than half the sheet follow the content

describe("R20 (e): pinned rows that would take more than half the sheet follow the content", () => {
  /**
   * THE HEIGHT MODEL. A row is 48 px at 100% text and grows with the text size (the label wraps);
   * the box score's tabs sit in a wrapping strip, two to a line at 100% and one to a line at 200%,
   * 44 px a line. The sheet is the panel's own placed height. Only the rows' height and the sheet's
   * content height are modelled; the decision is the App's.
   */
  function rowsHeight(p: Phone, rows: FakeEl, text: number): number {
    const n = rows.querySelectorAll(".row").length;
    if (rows.has("tab-strip")) return Math.ceil(n / (text >= 200 ? 1 : text >= 150 ? 2 : 3)) * 44 + 6 * Math.ceil(n / 3);
    return n * 48 * Math.max(1, text / 100);
  }

  /** Places the sheet, fills it, models the heights and runs the App's own fit. Returns whether the rows follow. */
  function openSheet(p: Phone, text: number, top: Any, contentH: number): { follows: boolean; panel: FakeEl } {
    const panel = mountPanel(p, top);
    const def = (e: FakeEl, k: string, get: () => number): void => void Object.defineProperty(e, k, { get, configurable: true });
    def(panel, "clientHeight", () => px(panel.style["maxHeight"]));
    def(panel, "scrollHeight", () => contentH);
    const section = panel.elements.find((e) => e.tagName === "section") as FakeEl;
    const rows = section.elements.find((e) => e.has("rows")) as FakeEl;
    def(rows, "offsetHeight", () => rowsHeight(p, rows, text));
    // The fake DOM has no ":scope >": give the panel the one query the fit makes, with its real meaning.
    const q = panel.querySelector.bind(panel);
    panel.querySelector = (sel: string): FakeEl | null => (sel === ":scope > section > .rows" ? rows : q(sel));
    p.hh.call("fitSheetRows", panel);
    return { follows: rows.has("follow"), panel };
  }

  it("320x480 at 200%: the box score's rows follow the content", () => {
    const p = phoneApp(320, 480, { text: 200 });
    expect(openSheet(p, 200, { id: "box", tab: "Team" }, 2000).follows).toBe(true);
  });

  it("390x660 at 100%: halftime's rows are pinned", () => {
    const p = phoneApp(390, 660, { text: 100 });
    expect(openSheet(p, 100, { id: "halftime", done: false }, 2000).follows).toBe(false);
  });

  it("390x660 at 100%: Final's rows are pinned; at 200% they follow (the choice is remade on a text size change)", () => {
    expect(openSheet(phoneApp(390, 660, { text: 100 }), 100, { id: "end" }, 2000).follows).toBe(false);
    expect(openSheet(phoneApp(390, 660, { text: 200 }), 200, { id: "end" }, 2000).follows).toBe(true);
  });

  it.each([
    [320, 480, 200, true],
    [390, 660, 100, false],
  ] as const)("switching box score tabs never changes the choice (%ix%i at %i%%)", (w, h, t, want) => {
    // One app and one open sheet: the tab changes on the same overlay, and the content gets taller or shorter.
    const p = phoneApp(w, h, { text: t });
    const top = { id: "box", tab: "Team" as string };
    const choices = BOX_TABS.map((tab, i) => {
      top.tab = tab;
      return openSheet(p, t, top, 400 + 900 * i).follows;
    });
    expect(choices).toEqual(BOX_TABS.map(() => want));
  });

  it("the sheet's content height has no say: a short and a very long content give the same answer for the same rows", () => {
    expect(openSheet(phoneApp(390, 660), 100, { id: "halftime", done: false }, 10).follows).toBe(openSheet(phoneApp(390, 660), 100, { id: "halftime", done: false }, 100000).follows);
  });

  it("in short mode the split form has its own rule: rows are never given `follow`", () => {
    const p = phoneApp(656, 300, { text: 200 });
    const panel = mountPanel(p, { id: "box", tab: "Team" });
    expect(panel.querySelectorAll(".follow")).toHaveLength(0);
  });

  it("Settings, Final, halftime and the box score are under the rule (the choice is rows over half the sheet); Last play keeps its pinned rows (R9)", () => {
    // docs/specs/m2-close-and-back.md: Controls draws no row, so it has none to pin.
    expect((mountPanel(phoneApp(320, 480), { id: "controls" }) as FakeEl).querySelectorAll(".rows")).toHaveLength(0);
    for (const top of [{ id: "settings" }, { id: "end" }, { id: "halftime", done: false }, { id: "box", tab: "Team" }]) {
      for (const [w, h, t] of [
        [320, 480, 200],
        [320, 480, 100],
        [390, 660, 100],
        [390, 660, 200],
      ] as const) {
        const p = phoneApp(w, h, { text: t });
        const r = openSheet(p, t, top, 2000);
        const rows = (r.panel.elements.find((e) => e.tagName === "section") as FakeEl).elements.find((e) => e.has("rows")) as FakeEl;
        const over = rowsHeight(p, rows, t) > px(r.panel.style["maxHeight"]) / 2;
        expect(r.follows, `${JSON.stringify(top)} at ${w}x${h} ${t}%: rows ${rowsHeight(p, rows, t)} of a ${r.panel.style["maxHeight"]} sheet`).toBe(over);
      }
    }
    // Not extended to the Last play sheet (R9).
    expect(openSheet(phoneApp(320, 480, { text: 200 }), 200, { id: "details" }, 2000).follows).toBe(false);
  });

  it("a resize remakes the choice: onResize renders again", () => {
    const p = phoneApp(390, 660);
    let renders = 0;
    p.app["render"] = () => void renders++;
    installFakeDom(320, 480);
    p.hh.call("onResize");
    expect(renders).toBeGreaterThan(0);
  });
});

// ================================================================ R20 (g): pregame, built in CSS only, from the screen stack

describe("R20 (g) and the Pregame row: the pregame screen put on the stack", () => {
  const cases = PHONES.flatMap(([w, h]) => [100, 200].map((t) => [w, h, t] as const));

  describe.each(cases)("%ix%i at %i%% text", (w, h, t) => {
    const frameOf = (): { p: Phone; frame: FakeEl } => {
      const p = phoneApp(w, h, { text: t });
      return { p, frame: mountMenu(p, { id: "pregame" }) };
    };

    it("the face-off is the title: the screen title is a label line, and the band, the tape and the rows follow in that order", () => {
      const { frame } = frameOf();
      // docs/specs/m2-close-and-back.md: the label shares its line with Close.
      expect(frame.elements[0]?.has("head-line")).toBe(true);
      expect(frame.elements[0]?.elements.map((e) => e.has("pregame-label") || e.has("close-btn"))).toEqual([true, true]);
      expect(frame.elements[0]?.elements[0]?.has("pregame-label")).toBe(true);
      const sheet = frame.elements.find((e) => e.has("sheet")) as FakeEl;
      const kids = sheet.all().filter((e) => e.has("faceoff") || e.has("tape") || e.has("rows"));
      expect(kids.map((e) => (e.has("faceoff") ? "band" : e.has("tape") ? "tape" : "rows"))).toEqual(["band", "tape", "rows"]);
    });

    it("the band is 140 px with 16 px padding on each half", () => {
      const { p, frame } = frameOf();
      const band = frame.querySelector(".faceoff") as FakeEl;
      expect(band.has("scored")).toBe(false);
      expect(declaredValue(pathOf(p, band, "menu"), "--fo-h", p.env)).toBe("140px");
      const half = band.querySelector(".fo-half") as FakeEl;
      expect(declaredValue(pathOf(p, half, "menu"), "padding", p.env)).toBe("16px");
    });

    it("the tale of the tape has its values at the ends and the bars between", () => {
      const { frame } = frameOf();
      const rows = frame.querySelectorAll(".tape-row");
      expect(rows).toHaveLength(3);
      for (const r of rows) {
        const kids = r.elements.map((c) => c.classes.join(" "));
        expect(kids[0]).toMatch(/tape-val/);
        expect(kids[kids.length - 1]).toMatch(/tape-val.*home|home.*tape-val/);
        expect(kids.filter((k) => k.includes("tape-bar"))).toHaveLength(2);
        expect(kids[2]).toMatch(/tape-label/);
      }
    });

    it("R18's names: with the long nicknames the band shows both codes (the model's room), else both nicknames", () => {
      const p = phoneApp(w, h, { text: t });
      const m = p.g.matchup as unknown as { away: Any; home: Any };
      const frame = mountMenu(p, { id: "pregame" }, { ...m, away: { ...m.away, nickname: "Badgerhounds", code: "BGH" }, home: { ...m.home, nickname: "Owls", code: "OWL" } } as never);
      const band = frame.querySelector(".faceoff") as FakeEl;
      // The pregame band's width: the frame's content box (the short sheet is centered at most 640 px wide).
      // R21: the pregame band takes halftime's width: 288 at 320, 358 at 390; the spec measured 558 across the top at 656x300.
      const bandW = isShort(w, h) ? 558 : w - 32;
      modelBand(band, bandW, Math.min(t / 100, 1.25));
      p.hh.call("fitPhoneTables", frame);
      const halves = band.querySelectorAll(".fo-half");
      const texts = halves.map((half) => {
        const name = half.querySelector(".fo-name") as FakeEl;
        return visibleName(name, codesMode(band, half, name)).trim();
      });
      const fails = widthAt("Badgerhounds", 22) > bandW / 2 - 54;
      expect(texts).toEqual(fails ? ["BGH", "OWL"] : ["Badgerhounds", "Owls"]);
    });

    it("upright, the rows sit at the bottom: the frame fills the window and the rows take the free space above them", () => {
      if (isShort(w, h)) return;
      const { p, frame } = frameOf();
      const pth = pathOf(p, frame, "menu");
      expect(declaredValue(pth, "min-height", p.env)).toBe("100%");
      const rows = frame.querySelector(".rows") as FakeEl;
      expect(declaredValue(pathOf(p, rows, "menu"), "margin-top", p.env)).toBe("auto");
    });

    it("sideways (the Pregame row's Short form): the band across the top, then the tape and the rows side by side", () => {
      if (!isShort(w, h)) return;
      const { p, frame } = frameOf();
      const tape = frame.querySelector(".tape") as FakeEl;
      const rows = frame.querySelector(".rows") as FakeEl;
      const band = frame.querySelector(".faceoff") as FakeEl;
      // The nearest ancestor that holds both the tape and the rows is where they sit side by side.
      let box: FakeEl | null = tape.parentElement;
      while (box !== null && !box.contains(rows)) box = box.parentElement;
      expect(box, "no container holds both the tape and the rows").not.toBeNull();
      const cs = pathOf(p, box as FakeEl, "menu");
      const display = declaredValue(cs, "display", p.env);
      const cols = (declaredValue(cs, "grid-template-columns", p.env) ?? "").trim().split(/\s+/).filter((x) => x !== "").length;
      const dir = declaredValue(cs, "flex-direction", p.env) ?? "row";
      const sideBySide = (display === "grid" && cols >= 2) || (display === "flex" && dir === "row");
      expect(sideBySide, `container ${box?.tagName}.${box?.classes.join(".")}: display ${display}, columns ${cols}, direction ${dir}`).toBe(true);
      // If the band shares that container, it spans the width above both columns.
      if (box?.contains(band) === true) {
        const span = declaredValue(pathOf(p, band, "menu"), "grid-column", p.env) ?? "";
        expect(span, "the band must span both columns").toMatch(/\/\s*-1|span 2/);
      }
    });

    it("CSS guard for 'no horizontal overflow': the menu scroller never scrolls sideways and the page itself never scrolls (a real width check is the browser's)", () => {
      const { p, frame } = frameOf();
      const pth = pathOf(p, frame, "menu");
      expect(declaredValue(pth.parent as El, "overflow-x", p.env)).toBe("hidden");
      expect(declaredValue(pth.parent as El, "overflow-y", p.env)).toBe("auto");
    });
  });
});

// ================================================================ PH18: the page never scrolls

describe("PH18: the document never scrolls on any of these screens (the scroller is the sheet or #main-menu)", () => {
  const sheets: readonly (readonly [string, Any])[] = [
    ["pause", { id: "pause" }],
    ["settings", { id: "settings" }],
    ["controls", { id: "controls" }],
    ["box score", { id: "box", tab: "Team" }],
    ["game log", { id: "box", tab: "Game log" }],
    ["halftime", { id: "halftime", done: false }],
    ["final", { id: "end" }],
  ];

  it.each(PHONES.flatMap(([w, h]) => TEXT.map((t) => [w, h, t] as const)))("%ix%i at %i%%: html and body cannot scroll; every game sheet is placed inside the window and scrolls inside itself", (w, h, t) => {
    const p = phoneApp(w, h, { text: t });
    for (const [name, top] of sheets) {
      const panel = mountPanel(p, top);
      const top0 = px(panel.style["top"]);
      const left = px(panel.style["left"]);
      const width = px(panel.style["width"]);
      const maxH = px(panel.style["maxHeight"]);
      expect(top0 + maxH, `${name}: bottom edge`).toBeLessThanOrEqual(h + 0.5);
      expect(left + width, `${name}: right edge`).toBeLessThanOrEqual(w + 0.5);
      const inside = isShort(w, h) && panel.has("short-split") ? (panel.elements[0] as FakeEl) : panel;
      const ov = declaredValue(pathOf(p, panel, "panel"), "overflow-y", p.env);
      expect(["auto", "scroll"], `${name}: the sheet scrolls inside itself`).toContain(ov ?? (declaredValue(pathOf(p, inside, "panel"), "overflow-y", p.env) ?? "visible"));
    }
    const body = el("body", [], p.htmlEl);
    for (const e of [p.htmlEl, body]) {
      expect(declaredValue(e, "overflow", p.env), e.tag).toBe("hidden");
      expect(declaredValue(e, "height", p.env), e.tag).toBe("100%");
    }
  });

  it.each(PHONES)("%ix%i: in menu mode #main-menu is fixed to the window and scrolls inside itself; the main menu and the pregame screen too", (w, h) => {
    const p = phoneApp(w, h);
    for (const top of [{ id: "title" }, { id: "pregame" }, { id: "settings" }, { id: "controls" }]) {
      const frame = mountMenu(p, top);
      const menu = pathOf(p, frame, "menu").parent as El;
      expect(declaredValue(menu, "position", p.env)).toBe("fixed");
      expect(declaredValue(menu, "inset", p.env)).toBe("0");
      expect(declaredValue(menu, "overflow-y", p.env)).toBe("auto");
      expect(declaredValue(menu, "overflow-x", p.env)).toBe("hidden");
    }
  });

  it("no CSS rule in the chunk sets touch-action: none, and none sets overflow: scroll or auto on html or body", () => {
    expect(css).not.toMatch(/touch-action:\s*none/);
    for (const m of css.matchAll(/(^|\})\s*(html|body|html\.[\w-]+|html,\s*body)\s*\{([^}]*)\}/g)) expect(m[3]).not.toMatch(/overflow(-y)?:\s*(auto|scroll)/);
  });
});

// ================================================================ R21: pregame's tale of the tape, the band's width, the cities

/** Splits a CSS value on spaces outside parentheses. */
function terms(v: string): string[] {
  const out: string[] = [];
  let d = 0;
  let cur = "";
  for (const c of v.trim()) {
    if (c === "(") d++;
    if (c === ")") d--;
    if (c === " " && d === 0) {
      if (cur !== "") out.push(cur);
      cur = "";
    } else cur += c;
  }
  if (cur !== "") out.push(cur);
  return out;
}

/** An element's left and right padding or margin in px (shorthand or longhand; a longhand wins), from the cascade. */
function horiz(e: El, prop: "padding" | "margin", env: Env): number {
  const ev = (v: string | undefined): number => (v === undefined || v === "auto" ? 0 : evalLength(substitute(e, v, env)));
  const sh = terms(declaredValue(e, prop, env) ?? "0");
  const [t = "0", r = t, , l = r] = sh.length === 3 ? [sh[0], sh[1], sh[2], sh[1]] : sh;
  void t;
  const left = declaredValue(e, `${prop}-left`, env) ?? l;
  const right = declaredValue(e, `${prop}-right`, env) ?? r;
  return ev(left) + ev(right);
}

/** The width a band gets: the window, less the side padding and margins of every box from the panel or frame down to the band. */
function bandWidthOf(band: El, windowW: number, env: Env): number {
  let w = windowW;
  for (let e: El | null = band.parent; e !== null; e = e.parent) {
    if (e.classes.includes("main-menu") || e.classes.includes("layout") || e.tag === "body") break;
    w -= horiz(e, "padding", env) + horiz(e, "margin", env);
  }
  return w;
}

describe("R21 (2): the pregame band takes halftime's width on a phone", () => {
  it.each([
    [320, 480, 288],
    [390, 660, 358],
  ] as const)("%ix%i: halftime's band is %i px wide (the oracle), and pregame's equals it", (w, h, want) => {
    const p = phoneApp(w, h);
    const panel = mountPanel(p, { id: "halftime", done: false });
    const bandEl = panel.querySelector(".faceoff") as FakeEl;
    const half = bandWidthOf(pathOf(p, bandEl, "panel"), w, p.env);
    expect(half, "halftime's band").toBe(want);
    const pre = phoneApp(w, h);
    const frame = mountMenu(pre, { id: "pregame" });
    const pregame = bandWidthOf(pathOf(pre, frame.querySelector(".faceoff") as FakeEl, "menu"), w, pre.env);
    expect(pregame, "pregame's band").toBe(want);
  });

  it.each([
    [320, 480],
    [390, 660],
  ] as const)("%ix%i: the pregame sheet is a surface sheet with top corners radius.lg, as the phone sheets are", (w, h) => {
    const p = phoneApp(w, h);
    const frame = mountMenu(p, { id: "pregame" });
    const sheet = pathOf(p, frame.querySelector(".sheet") as FakeEl, "menu");
    expect(declaredValue(sheet, "background", p.env) ?? declaredValue(sheet, "background-color", p.env)).toBe("var(--surface)");
    expect(declaredValue(sheet, "border-radius", p.env)).toBe("var(--radius-lg) var(--radius-lg) 0 0");
  });
});

describe("R21 (1): on phones each tape row takes two lines", () => {
  /** The tape's width: the band's (the sheet's inner width), or the sideways tape column the spec measured (267 px). */
  const tapeW = (w: number, h: number): number => (isShort(w, h) ? 267 : w - 32);
  const cases = PHONES.flatMap(([w, h]) => TEXT.map((t) => [w, h, t] as const));

  describe.each(cases)("%ix%i at %i%% text", (w, h, t) => {
    const rowOf = (): { p: Phone; row: FakeEl; r: El } => {
      const p = phoneApp(w, h, { text: t });
      const frame = mountMenu(p, { id: "pregame" });
      const row = frame.querySelector(".tape-row") as FakeEl;
      return { p, row, r: pathOf(p, row, "menu") };
    };
    const child = (p: Phone, row: FakeEl, cls: string): El => pathOf(p, row.querySelector(cls) as FakeEl, "menu");

    it("the label sits on its own first line across the whole row, centered, type.label chalkSoft at the full text size", () => {
      const { p, row, r } = rowOf();
      const label = child(p, row, ".tape-label");
      expect(fontSizePx(label, p.env)).toBeCloseTo(13 * (t / 100), 6);
      expect(declaredValue(label, "text-align", p.env)).toBe("center");
      expect(declaredValue(label, "color", p.env)).toBe("var(--chalk-soft)");
      const col = declaredValue(label, "grid-column", p.env) ?? "";
      const area = declaredValue(label, "grid-area", p.env) ?? "";
      const rowLine = declaredValue(label, "grid-row", p.env) ?? "";
      const areas = declaredValue(r, "grid-template-areas", p.env) ?? "";
      const byLines = /^1\s*\/\s*(-1|5)|span 4/.test(col) && /^1\b/.test(rowLine);
      const byArea = areas !== "" && area !== "" && new RegExp(`^\\s*"(\\s*${area}\\s*)+"`).test(areas);
      const byShort = /^1\s*\/\s*1\s*\/\s*2\s*\/\s*(-1|5)/.test(area);
      expect(byLines || byArea || byShort, `grid-column "${col}", grid-row "${rowLine}", grid-area "${area}", areas "${areas}"`).toBe(true);
    });

    it("the values and bars are on the second line: away value, away bar, home bar, home value, 16 px apart, 4 px under the label", () => {
      const { p, row, r } = rowOf();
      expect(declaredValue(r, "display", p.env)).toBe("grid");
      const cols = terms(declaredValue(r, "grid-template-columns", p.env) ?? "");
      expect(cols, `columns "${cols.join(" ")}"`).toHaveLength(4);
      expect(cols[1]).toBe(cols[2]);
      expect(lengthPx(r, "column-gap", p.env) ?? lengthPx(r, "gap", p.env)).toBe(16);
      expect(lengthPx(r, "row-gap", p.env)).toBe(4);
      for (const cls of [".tape-val", ".tape-bar"]) {
        const e = child(p, row, cls);
        const rl = declaredValue(e, "grid-row", p.env) ?? "";
        const area = declaredValue(e, "grid-area", p.env) ?? "";
        const areas = (declaredValue(r, "grid-template-areas", p.env) ?? "").match(/"[^"]*"/g) ?? [];
        const inSecond = area !== "" && (areas[1] ?? "").replace(/"/g, "").trim().split(/\s+/).includes(area.replace(/"/g, ""));
        expect(/^2\b/.test(rl) || inSecond, `${cls}: grid-row "${rl}", grid-area "${area}", areas ${areas.join(" ")}`).toBe(true);
      }
    });

    it("the values stay display 28 px times the full text size (uncapped), and so does the label", () => {
      const { p, row } = rowOf();
      for (const v of row.querySelectorAll(".tape-val")) expect(fontSizePx(pathOf(p, v, "menu"), p.env)).toBeCloseTo(28 * (t / 100), 6);
    });

    it("each bar's track is at least 32 px (model: the tape's width, a value as wide as its font size, three 16 px gaps)", () => {
      const { p, row } = rowOf();
      const val = fontSizePx(pathOf(p, row.querySelector(".tape-val") as FakeEl, "menu"), p.env);
      const bar = (tapeW(w, h) - 2 * val - 3 * 16) / 2;
      expect(bar, `tape ${tapeW(w, h)} px, values ${val} px`).toBeGreaterThanOrEqual(32);
    });
  });

  it("desktop keeps its one-line row: no phone class, no placement, no row gap, five columns", () => {
    const p = phoneApp(320, 480);
    const frame = mountMenu(p, { id: "pregame" });
    const row = frame.querySelector(".tape-row") as FakeEl;
    const desk = pathOf({ ...p, htmlEl: { ...p.htmlEl, classes: [] } }, row, "menu");
    const label = pathOf({ ...p, htmlEl: { ...p.htmlEl, classes: [] } }, row.querySelector(".tape-label") as FakeEl, "menu");
    expect(terms(declaredValue(desk, "grid-template-columns", p.env) ?? "")).toHaveLength(5);
    expect(declaredValue(desk, "row-gap", p.env)).toBeNull();
    expect(declaredValue(label, "grid-column", p.env)).toBeNull();
    expect(declaredValue(label, "grid-row", p.env)).toBeNull();
  });
});

describe("R21 (2): cities on pregame, halftime and final step down together and wrap at spaces only", () => {
  const PLACES: readonly (readonly [string, string])[] = [
    ["Prairie Rock", "Westerly"],
    ["Westerly", "Brightwater"],
    ["Brightwater", "Prairie Rock"],
    ["Stonebridge", "Westerly"],
    ["Stonebridge", "Brightwater"],
    ["Glass Lake", "Iron Falls"],
  ];
  const surfaces = (w: number, h: number): readonly { kind: "pregame" | "halftime"; bandW: number; height: number }[] => {
    const geo = shortGeometry(w, h, NO_INSETS);
    return isShort(w, h)
      ? [
          { kind: "pregame", bandW: 558, height: 140 },
          { kind: "halftime", bandW: geo.column.width, height: 160 },
        ]
      : [
          { kind: "pregame", bandW: w - 32, height: 140 },
          { kind: "halftime", bandW: w - 32, height: 160 },
        ];
  };

  describe.each(PHONES.flatMap(([w, h]) => [100, 200].map((t) => [w, h, t] as const)))("%ix%i at %i%% text", (w, h, t) => {
    const ts = Math.min(t / 100, 1.25);
    it.each(PLACES)("%s against %s", (a, b) => {
      for (const s of surfaces(w, h)) {
        const room = s.bandW / 2 - 54;
        const teams = teamsOf("Owls", "Hawks", [a, b]);
        const { band } = buildBand({ label: "", bandW: s.bandW, height: s.height, kind: s.kind }, teams);
        modelBand(band, s.bandW, ts);
        const res = fitFaceoffBand(band as unknown as HTMLElement, s.height, ts);
        // The oracle: Inter 17, 15, 13 times the capped scale, then 13 at 100% text; the first size where every word of both cities fits.
        const steps = [17 * ts, 15 * ts, 13 * ts, ...(ts > 1 ? [13] : [])];
        const words = [a, b].flatMap((c) => c.split(" "));
        const want = steps.find((z) => words.every((x) => wordPx(x, z) <= room));
        const sizes = band.querySelectorAll(".fo-city").map((c) => parseFloat(c.style["fontSize"] ?? "") || 17 * ts);
        const ctx = `${s.kind} band ${s.bandW} px, room ${room}`;
        expect(want, `${ctx}: no step fits; report to art-director`).toBeDefined();
        // Both cities share one size, and it is the largest step that fits.
        expect(sizes[0], ctx).toBeCloseTo(sizes[1] as number, 6);
        expect(sizes[0], ctx).toBeCloseTo(want as number, 6);
        // No word on a half meets the disc: every city word, the side label and the You tag fit the room at their sizes.
        for (const c of band.querySelectorAll(".fo-city")) for (const x of c.textContent.split(" ")) expect(wordPx(x, parseFloat(c.style["fontSize"] ?? "") || 17 * ts), `${ctx}: ${x}`).toBeLessThanOrEqual(room + 0.5);
        expect(wordPx("Away", 13 * ts) + wordPx("You", 13 * ts) + 8, ctx).toBeLessThanOrEqual(room + 0.5);
        // A city is never split inside a word: it wraps at spaces only (the CSS, not a measurement).
        const half = band.querySelector(".fo-half") as FakeEl;
        const pth = pathOf(phoneApp(w, h, { text: t }), half.querySelector(".fo-city") as FakeEl, "panel");
        expect(declaredValue(pth, "overflow-wrap", { width: w, height: h }) ?? "normal", ctx).toBe("normal");
        expect(declaredValue(pth, "word-break", { width: w, height: h }) ?? "normal", ctx).toBe("normal");
        // The band's height holds every word: 2 x 16 px of padding and the tallest half's words.
        const tallest = Math.max(...band.querySelectorAll(".fo-words").map((x) => (x as unknown as { offsetHeight: number }).offsetHeight));
        expect(res.height, ctx).toBeGreaterThanOrEqual(32 + tallest);
        expect(res.over, ctx).toBe(false);
      }
    });
  });

  it("the spec's estimates hold in the model: Brightwater is about 105 px at 17 and 80 at 13 (so it steps to 13 beside 90 px of room)", () => {
    expect(wordPx("Brightwater", 17)).toBeCloseTo(105, 0);
    expect(wordPx("Brightwater", 13)).toBeCloseTo(80, 0);
  });
});
