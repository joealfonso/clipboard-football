// Spec tests for team colors by nickname and the road whites (docs/specs/m2-team-colors.md, TC1 to
// TC14; TC15 is a visual gate). Written from the spec: every color, slot and pair below is typed in
// from it or from DESIGN.md's Team colors tables, never read back from tokens.ts. The surfaces are
// the App's own render methods on the fake DOM, the canvas a recording context, and the CSS rings and
// seams the winning declarations of styles.css and game-day.css (the small cascade at the foot of the
// helpers: it says which rule wins, not what a browser paints).

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parseTeamColors } from "@clipboard-football/shared/team-colors";
import type { DraftPickEntry, SeasonResult } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { loadData } from "../src/engine/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseRequest, FromWorker, Matchup, SavePeek, ToWorker } from "../src/engine/protocol";
import { prepare, Session, uiDataOf } from "../src/engine/session";
import type { GameEvent, GameState, PlayEvent, Team } from "../src/engine/types";
import { clipInk } from "../src/ui/clipboard";
import { draftBug, feedTable, ticker } from "../src/ui/draftDom";
import { faceoffBand } from "../src/ui/faceoff";
import { drawFrame, teamScene, viewOf, type FrameOpts } from "../src/ui/field";
import { matchupIntro } from "../src/ui/intro";
import { cameraAt, layoutFor, playStage } from "../src/ui/layout";
import type { Moment } from "../src/ui/moments";
import { boxView, championBlock } from "../src/ui/seasonDom";
import { partnerLine } from "../src/ui/tradeDom";
import { timeline } from "../src/ui/timeline";
import { chipRing, clashes, COLOR, darkTier, fieldInk, matchupInk, matchupSwatches, ROAD_WHITE, setTeamColors, slotOf, SWATCHES, TEAM_END_ZONE, TEAM_MARKER, TEAM_OUTLINE, TEAM_ROAD_INK, TEAM_TRIM, teamInk, type TeamInk } from "../src/ui/tokens";
import { simCodeHash } from "../vite.config";
import { appHarness, FakeEl, installFakeDom, MOTION, TEMPLATES } from "./fake-dom";
import { STANDOUT_RUN, TOUCHDOWN } from "./fixtures";
import { simCurrentGame } from "./sim-games";
import { prepared, scriptedAnswer } from "./support";
import { repoFetch } from "./worker-harness";
import { CLOSE, FINAL } from "./wp-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const REPO = join(import.meta.dirname, "../../..");
const COLORS_FILE = "data/teams/colors.json";
type Any = Record<string, unknown>;

// ---------------------------------------------------------------- the spec, typed in

/** Section 1's table. */
const TEAMS: readonly (readonly string[])[] = [
  ["Lanterns", "Embers", "Foxes", "Prospectors", "Drovers"],
  ["Comets", "Lumberjacks", "Rattlers", "Outriders", "Thunderbirds"],
  ["Herons", "Mariners", "Anchors", "Pilots"],
  ["Otters", "Lynx", "Quarrymen", "Avalanche", "Masons"],
  ["Smelters", "Grizzlies", "Badgerhounds", "Mustangs"],
  ["Sentinels", "Stags", "Coyotes", "Owls"],
  ["Loons", "Cranes", "Cyclones", "Wranglers"],
  ["Kingfishers", "Gales", "Stingrays", "Pelicans", "Ospreys"],
];
const SPEC_COLORS: Readonly<Record<string, number>> = Object.fromEntries(TEAMS.flatMap((names, slot) => names.map((n) => [n, slot])));
const [ORANGE, RED, COBALT, SILVER, BLACK, PURPLE, LILAC, AZURE] = [0, 1, 2, 3, 4, 5, 6, 7] as const;
/** Section 3's table: by home slot, the road slots that wear white. */
const WHITE_AT: readonly (readonly number[])[] = [
  [ORANGE, SILVER, LILAC, AZURE],
  [RED, COBALT, PURPLE],
  [RED, COBALT, PURPLE, AZURE],
  [ORANGE, SILVER],
  [BLACK],
  [RED, COBALT, PURPLE, LILAC],
  [ORANGE, PURPLE, LILAC, AZURE],
  [ORANGE, COBALT, LILAC, AZURE],
];
/** Section 4. */
const WHITE = "#F4F4F0";
const INK = ["#A85018", "#C62F2F", "#3263D2", "#4A5560", "#1D1E22", "#7A4EBA", "#7656B0", "#1F6FA8"] as const;
/** DESIGN.md Team colors and the clipboard's marker table ("no change to any fill, trim, end zone or TEAM_MARKER"). */
const FILL = ["#F29A2E", "#C62F2F", "#3263D2", "#C3CCD3", "#1D1E22", "#7A4EBA", "#B99BE8", "#45A8E6"] as const;
const LINE = "#F5F7F2";
const DARK = "#0A0D0B";
const OUTLINE = [DARK, LINE, LINE, DARK, LINE, LINE, DARK, DARK] as const;
const END_ZONE = ["#B85A1E", "#CC4A3C", "#3263D2", "#5E6B78", "#62666C", "#7A4EBA", "#7656B0", "#1F6FA8"] as const;
const TRIM = ["#CBBFAC", "#C0C2C7", "#B8C4D6", "#8E9CAE", "#1D1E22", "#C0BACD", "#C6BEB0", "#C9BFAE"] as const;
const MARKER = ["#B85A1E", "#C62F2F", "#3263D2", "#5E6B78", "#1D1E22", "#7A4EBA", "#7656B0", "#1F6FA8"] as const;
const BALL = "#7A4A1E";
const STRIPES = ["#16461D", "#1A5422"] as const;

const SLOTS = [0, 1, 2, 3, 4, 5, 6, 7] as const;
const PAIRS = SLOTS.flatMap((a) => SLOTS.map((h) => [a, h] as const));
const at = <T>(xs: readonly T[], i: number): T => xs[i] as T;
const isClash = (a: number, h: number): boolean => at(WHITE_AT, h).includes(a);
const CLASH = PAIRS.filter(([a, h]) => isClash(a, h));
/** What a side wears: the fill and the ink of its words. */
interface Kit {
  readonly fill: string;
  readonly ink: string;
  readonly road: boolean;
  readonly slot: number;
}
const own = (slot: number): Kit => ({ fill: at(FILL, slot), ink: at(OUTLINE, slot), road: false, slot });
const kits = (a: number, h: number): Record<Team, Kit> => ({ away: isClash(a, h) ? { fill: WHITE, ink: at(INK, a), road: true, slot: a } : own(a), home: own(h) });
const isDark = (slot: number): boolean => at(OUTLINE, slot) === LINE;

// ---------------------------------------------------------------- DESIGN.md's contrast method

const linear = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
/** Machado, Oliveira and Fernandes (2009), severity 1.0, on linear RGB, clamped (DESIGN.md, Colorblind simulation). */
const VISIONS: Readonly<Record<string, readonly (readonly number[])[]>> = {
  typical: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
function lum(hex: string, vision: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`not a hex color: ${hex}`);
  const v = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16)));
  const [r, g, b] = (VISIONS[vision] as readonly (readonly number[])[]).map((row) => Math.min(1, Math.max(0, row.reduce((s, k, i) => s + k * at(v, i), 0))));
  return 0.2126 * (r as number) + 0.7152 * (g as number) + 0.0722 * (b as number);
}
function ratio(a: string, b: string, vision = "typical"): number {
  const [x, y] = [lum(a, vision), lum(b, vision)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const ALL_VISIONS = Object.keys(VISIONS);
const SIMS = ALL_VISIONS.filter((v) => v !== "typical");
const worst = (a: string, b: string, visions = ALL_VISIONS): number => Math.min(...visions.map((v) => ratio(a, b, v)));

// ---------------------------------------------------------------- which CSS rule wins

interface CssRule {
  readonly selector: string;
  readonly media: readonly string[];
  readonly decls: ReadonlyMap<string, string>;
  readonly spec: readonly number[];
}
function split(s: string, ch: RegExp): string[] {
  const out = [""];
  let depth = 0;
  for (const c of s) {
    if ("([".includes(c)) depth++;
    if (")]".includes(c)) depth--;
    if (depth === 0 && ch.test(c)) out.push("");
    else out[out.length - 1] += c;
  }
  return out.map((x) => x.trim()).filter((x) => x !== "");
}
const TOKEN = /^(?:\.([\w-]+)|#([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]|:(not|is|where|has)\(|(::?[\w-]+(?:\([^)]*\))?)|([a-z][\w-]*|\*))/;
/** One compound's simple selectors: kind, name, value or argument. */
function simples(comp: string): { readonly k: "class" | "id" | "attr" | "fn" | "pseudo" | "tag"; readonly name: string; readonly arg?: string }[] {
  const out: ReturnType<typeof simples> = [];
  let rest = comp;
  while (rest !== "") {
    const m = TOKEN.exec(rest);
    if (m === null) return [{ k: "pseudo", name: rest }];
    let len = m[0].length;
    if (m[1] !== undefined) out.push({ k: "class", name: m[1] });
    else if (m[2] !== undefined) out.push({ k: "id", name: m[2] });
    else if (m[3] !== undefined) out.push({ k: "attr", name: m[3], ...(m[4] === undefined ? {} : { arg: m[4] }) });
    else if (m[5] !== undefined) {
      let depth = 1;
      while (depth > 0 && len < rest.length) {
        if (rest[len] === "(") depth++;
        if (rest[len] === ")") depth--;
        len++;
      }
      out.push({ k: "fn", name: m[5], arg: rest.slice(m[0].length, len - 1) });
    } else if (m[6] !== undefined) out.push({ k: "pseudo", name: m[6] });
    else out.push({ k: "tag", name: m[7] as string });
    rest = rest.slice(len);
  }
  return out;
}
/** A complex selector's compounds with the combinator before each. */
function compounds(sel: string): { readonly comb: string; readonly comp: string }[] {
  const out: { comb: string; comp: string }[] = [];
  let comb = " ";
  for (const p of split(sel.replace(/([>+~])(?![^([]*[)\]])/g, " $1 "), /\s/)) {
    if (/^[>+~]$/.test(p)) comb = p;
    else {
      out.push({ comb, comp: p });
      comb = " ";
    }
  }
  return out;
}
const maxSpec = (xs: readonly (readonly number[])[]): readonly number[] => [...xs].sort((x, y) => at(y, 0) - at(x, 0) || at(y, 1) - at(x, 1) || at(y, 2) - at(x, 2))[0] ?? [0, 0, 0];
function specificity(sel: string): readonly number[] {
  const n = [0, 0, 0];
  for (const { comp } of compounds(sel))
    for (const s of simples(comp)) {
      const add = s.k === "id" ? [1, 0, 0] : s.k === "tag" ? (s.name === "*" ? [0, 0, 0] : [0, 0, 1]) : s.k === "fn" ? (s.name === "where" ? [0, 0, 0] : maxSpec(split(s.arg as string, /,/).map(specificity))) : s.k === "pseudo" && s.name.startsWith("::") ? [0, 0, 1] : [0, 1, 0];
      add.forEach((v, i) => (n[i] = at(n, i) + v));
    }
  return n;
}
function matchesCompound(e: FakeEl, comp: string): boolean {
  return simples(comp).every((s) => {
    switch (s.k) {
      case "class":
        return e.has(s.name);
      case "id":
        return e.getAttribute("id") === s.name;
      case "tag":
        return s.name === "*" || e.tagName === s.name;
      case "attr":
        return s.arg === undefined ? e.getAttribute(s.name) !== null : e.getAttribute(s.name) === s.arg;
      case "pseudo":
        return s.name === ":root" && e.tagName === "html";
      case "fn": {
        const list = split(s.arg as string, /,/);
        if (s.name === "not") return !list.some((x) => matches(e, x));
        if (s.name === "has") return e.all().some((d) => list.some((x) => matches(d, x.replace(/^>\s*/, "")) && (!x.startsWith(">") || d.parentElement === e)));
        return list.some((x) => matches(e, x));
      }
    }
  });
}
function matches(e: FakeEl, sel: string): boolean {
  const parts = compounds(sel);
  const from = (node: FakeEl | null, i: number): boolean => {
    if (node === null || !matchesCompound(node, at(parts, i).comp)) return false;
    if (i === 0) return true;
    const comb = at(parts, i).comb;
    if (comb === ">") return from(node.parentElement, i - 1);
    if (comb !== " ") return false;
    for (let p = node.parentElement; p !== null; p = p.parentElement) if (from(p, i - 1)) return true;
    return false;
  };
  return parts.length > 0 && from(e, parts.length - 1);
}
function parseCss(text: string): CssRule[] {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: CssRule[] = [];
  const walk = (from: number, to: number, media: readonly string[]): void => {
    for (let i = from; i < to; ) {
      const open = src.indexOf("{", i);
      if (open < 0 || open >= to) return;
      let end = open + 1;
      for (let depth = 1; depth > 0; end++) depth += src[end] === "{" ? 1 : src[end] === "}" ? -1 : 0;
      const prelude = src.slice(i, open).trim();
      if (prelude.startsWith("@media")) walk(open + 1, end - 1, [...media, prelude.slice(6).trim()]);
      else if (!prelude.startsWith("@")) {
        const decls = new Map(split(src.slice(open + 1, end - 1), /;/).map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()] as const));
        for (const selector of split(prelude, /,/)) rules.push({ selector, media, decls, spec: specificity(selector) });
      }
      i = end;
    }
  };
  walk(0, src.length, []);
  return rules;
}
/** main.ts imports styles.css, then game-day.css. */
const RULES = ["styles.css", "game-day.css"].flatMap((f) => parseCss(readFileSync(join(import.meta.dirname, "../src", f), "utf8"))).filter((r) => ["box-shadow", "clip-path", "background", "color", "--seam", "--fo-h"].some((p) => r.decls.has(p)));
interface Win {
  readonly w: number;
  readonly h: number;
}
function mediaOn(q: string, win: Win): boolean {
  return split(q, /,/).some((one) =>
    one.split(/\s+and\s+/).every((t) => {
      const m = /^\((min|max)-(width|height):\s*([\d.]+)px\)$/.exec(t.trim());
      if (m === null) return /hover:\s*hover/.test(t);
      const v = m[2] === "width" ? win.w : win.h;
      return m[1] === "min" ? v >= Number(m[3]) : v <= Number(m[3]);
    }),
  );
}
/** The declaration of `prop` that wins on `e`, the inline style first. */
function css(e: FakeEl, prop: string, win: Win): string | null {
  const inline = e.style[prop];
  if (inline !== undefined && inline !== "") return inline;
  let best: { r: CssRule; v: string } | null = null;
  for (const r of RULES) {
    const v = r.decls.get(prop);
    if (v === undefined || !r.media.every((q) => mediaOn(q, win)) || !matches(e, r.selector)) continue;
    const s = best === null ? -1 : at(r.spec, 0) - at(best.r.spec, 0) || at(r.spec, 1) - at(best.r.spec, 1) || at(r.spec, 2) - at(best.r.spec, 2);
    if (best === null || s >= 0) best = { r, v };
  }
  return best === null ? null : best.v;
}
/** The value with its var()s read up the tree. */
function resolved(e: FakeEl, value: string, win: Win): string {
  return value.replace(/var\((--[\w-]+)\)/g, (_, name: string) => {
    for (let n: FakeEl | null = e; n !== null; n = n.parentElement) {
      const v = css(n, name, win);
      if (v !== null) return resolved(n, v, win);
    }
    if (name === "--bg") return "BG";
    throw new Error(`${name} is not set`);
  });
}
/** The element's one inset ring: its width in px and its color, currentColor read from its own color. */
function ringOf(e: FakeEl, win: Win): { readonly px: number; readonly color: string } | null {
  const shadow = css(e, "box-shadow", win);
  const m = shadow === null ? null : /^inset 0 0 0 (\d+)px (.+)$/.exec(shadow);
  if (m === null) return null;
  const color = css(e, "color", win);
  return { px: Number(m[1]), color: /^currentcolor$/i.test(m[2] as string) ? (color === null ? "inherited" : resolved(e, color, win)) : (m[2] as string) };
}

type StageName = "wide" | "desk" | "stacked" | "short";
const WINDOWS: Readonly<Record<StageName, Win>> = { wide: { w: 1440, h: 900 }, desk: { w: 1100, h: 700 }, stacked: { w: 390, h: 844 }, short: { w: 844, h: 390 } };
const STAGES = Object.keys(WINDOWS) as StageName[];
/** `node` in a page of that layout, under a chain of parents by class (app.ts applyStage and onResize set the root's marks). */
function inPage(node: FakeEl, stage: StageName, ...parents: string[]): void {
  const html = new FakeEl("html");
  if (stage === "wide" || stage === "desk") html.setAttribute("data-stage", stage);
  else html.className = stage === "short" ? "layout-stacked layout-short" : "layout-stacked";
  let p = html;
  for (const cls of ["", ...parents]) {
    const el = new FakeEl(cls === "" ? "body" : "div");
    el.className = cls;
    p.append(el);
    p = el;
  }
  p.append(node);
}

// ---------------------------------------------------------------- the App on the fake DOM

installFakeDom();
beforeEach(() => setTeamColors(SPEC_COLORS));
afterAll(() => setTeamColors(undefined));

const asEl = (x: unknown): FakeEl => x as FakeEl;
const wrap = (...xs: unknown[]): FakeEl => {
  const d = new FakeEl("div");
  d.append(...(xs as FakeEl[]));
  return d;
};
const bgOf = (e: FakeEl): string | undefined => e.style["background"] ?? e.style["--team-fill"];
const inkOf = (e: FakeEl): string | undefined => e.style["color"] ?? e.style["--team-ink"];
/** A block with words in a kit: its fill, its words' ink, and the class its ring comes from. */
function expectBlock(e: FakeEl | null | undefined, k: Kit, what: string): void {
  expect(e, `${what}: not drawn`).toBeInstanceOf(FakeEl);
  const el = e as FakeEl;
  expect({ fill: bgOf(el), ink: inkOf(el), road: el.has("road") }, what).toEqual({ fill: k.fill, ink: k.ink, road: k.road });
}
/** A small block with no words: its fill, and its road ink where it is white. */
function expectSwatch(e: FakeEl | null | undefined, k: Kit, what: string): void {
  expect(e, `${what}: not drawn`).toBeInstanceOf(FakeEl);
  const el = e as FakeEl;
  expect({ fill: bgOf(el), road: el.has("road"), dark: el.has("dark") }, what).toEqual({ fill: k.fill, road: k.road, dark: !k.road && isDark(k.slot) });
  if (k.road) expect(el.style["color"], `${what}: ring color`).toBe(k.ink);
}
/** A side glyph (an SVG string): its core and its casing. */
function expectGlyph(e: FakeEl | null | undefined, k: Kit, what: string): void {
  expect(e, `${what}: not drawn`).toBeInstanceOf(FakeEl);
  const hexes = new Set((String((e as unknown as { innerHTML: string }).innerHTML).match(/#[0-9a-f]{6}/gi) ?? []).map((x) => x.toUpperCase()));
  expect([...hexes].sort(), what).toEqual([k.fill, k.ink].map((x) => x.toUpperCase()).sort());
}

const GAME = simCurrentGame(3);
type StepMsg = Extract<FromWorker, { t: "step" }>;
/** A scrimmage snap of the second half with an open drive, and everything committed before it. */
const MID = ((): { state: GameState; events: GameEvent[]; drive: { team: Team; start: number; plays: number } } => {
  const events: GameEvent[] = [];
  for (const m of GAME.sent) {
    if (m.t !== "step") continue;
    const s = m as StepMsg;
    events.push(...s.events);
    if (s.state?.phase === "scrimmage" && s.state.period >= 3 && s.drive != null) return { state: s.state, events: [...events], drive: s.drive as never };
  }
  throw new Error("no second-half drive");
})();
const BOX = ((): Any => {
  const from = GAME.sent.length;
  GAME.session.handle({ t: "box" });
  const m = GAME.sent.slice(from).find((x) => x.t === "box");
  if (m === undefined) throw new Error("no box");
  return m as unknown as Any;
})();

const nickOf = (slot: number, side: Team): string => at(at(TEAMS, slot), side === "away" ? 0 : 1);
/** The game's matchup with two teams of these slots; their league indexes point at other slots, so only the nickname can give the color. */
function matchup(a: number, h: number, shift: readonly [number, number] = [11, 21]): Matchup {
  const side = (t: Team, slot: number, d: number) => ({ ...GAME.matchup[t], nickname: nickOf(slot, t), code: nickOf(slot, t).slice(0, 3).toUpperCase(), index: (slot + d) % 32 });
  return { ...GAME.matchup, away: side("away", a, shift[0]), home: side("home", h, shift[1]) } as Matchup;
}
interface Game {
  readonly hh: ReturnType<typeof appHarness>;
  readonly app: Any;
}
function gameApp(m: Matchup, human: Team = "away"): Game {
  const hh = appHarness({ matchup: m, human, events: MID.events });
  const app = hh.app as unknown as Any;
  Object.assign(hh.game, { state: MID.state, drive: MID.drive, framePossession: MID.state.possession });
  Object.assign(app, { matchup: m, human, box: { box: BOX["box"], players: Object.values((BOX["players"] as { players: object }).players) }, flights: { get: () => null, start: () => undefined }, animator: { shown: () => null }, railPlay: null, bugShown: null, trackerShown: null, heroAt: null, pressed: null, wpState: { quick: { seed: m.seed, reply: CLOSE }, read: null, sel: null, live: null, warned: new Set() }, ranks: new Map() });
  return { hh, app };
}
const SIDES = ["away", "home"] as const;
const other = (t: Team): Team => (t === "away" ? "home" : "away");
const chipPlay = GAME.plays.find((p) => MID.events.includes(p)) as PlayEvent;

/** Every "kit" place of section 5 that one game's screens draw, checked against `want`. Returns how many blocks were checked. */
function checkGame(m: Matchup, want: Record<Team, Kit>, tag: string): number {
  let n = 0;
  const count = <T>(x: T): T => (n++, x);
  for (const human of SIDES) {
    const { hh, app } = gameApp(m, human);
    const g = hh.game;
    const slotRowOk = (root: FakeEl, sel: string, where: string): void => {
      const rows = root.querySelectorAll(sel);
      expect(rows.length, `${where}: swatches`).toBe(2);
      SIDES.forEach((t, i) => expectSwatch(count(rows[i]), want[t], `${tag} ${where} ${t}`));
    };
    // The bug, and its score flash: the scoring team's fill at 0.35.
    app["reducedMotion"] = () => false;
    app["flights"] = { get: (k: string) => (k.startsWith("score-") ? { elapsed: 0, data: { from: "0" } } : null), start: () => undefined };
    hh.call("renderTopBar");
    const bar = asEl((app["root"] as Any)["topBar"]);
    const plates = bar.querySelectorAll(".plate");
    const boxes = bar.querySelectorAll(".score-box");
    SIDES.forEach((t, i) => {
      expectBlock(count(plates[i]), want[t], `${tag} bug plate ${t}`);
      const rgb = [1, 3, 5].map((k) => parseInt(want[t].fill.slice(k, k + 2), 16)).join(", ");
      expect(boxes[i]?.style["--flash"], `${tag} score flash ${t}`).toBe(`rgba(${rgb}, 0.35)`);
    });
    delete app["reducedMotion"];
    app["flights"] = { get: () => null, start: () => undefined };
    // Pregame's face-off and tape; halftime's and Final's.
    const halves = (root: FakeEl, where: string): void => SIDES.forEach((t) => expectBlock(count(root.querySelector(`.fo-half.${t}`)), want[t], `${tag} ${where} ${t}`));
    const pre = wrap(...hh.call<FakeEl[]>("pregameBody"));
    halves(pre, "Pregame face-off");
    for (const t of SIDES) {
      const bars = pre.querySelectorAll(`.tape-bar.${t} .tape-fill`);
      expect(bars.length).toBeGreaterThan(0);
      for (const b of bars) expectSwatch(count(b), want[t], `${tag} tape bar ${t}`);
    }
    for (const body of ["halftimeBody", "endBody"]) {
      // The chart fixture's own final score, so the chart is drawn.
      Object.assign(g, { state: { ...MID.state, score: FINAL(CLOSE) } });
      const root = wrap(...hh.call<FakeEl[]>(body));
      Object.assign(g, { state: MID.state });
      halves(root, body);
      slotRowOk(root, ".line-score .swatch", `${body} line score`);
      if (body === "endBody") {
        for (const t of SIDES) expectBlock(count(root.querySelector(`.wp-${t}`)?.querySelector(".wp-plate")), want[t], `${tag} win probability plate ${t}`);
        const live = (app["wpState"] as { live: { sel: number } }).live;
        const offense = (CLOSE.points[live.sel] as unknown as { possession?: Team; offense?: Team }).offense ?? (CLOSE.points[live.sel] as unknown as { possession?: Team }).possession;
        if (offense !== undefined) expectGlyph(count(root.querySelector(".wp-glyph")), want[offense], `${tag} chart card glyph`);
      }
    }
    // The play rail's slabs and their glyphs.
    const rail = { phase: "snap", possession: MID.state.possession, calls: SIDES.map((t) => ({ team: t, mark: t === MID.state.possession ? "O" : "X", text: "You: Punt." })) };
    for (const r of [null, rail]) {
      const slabs = hh.call<FakeEl>("matchupRail", g, r, null).querySelectorAll(".slab");
      [human, other(human)].forEach((t, i) => {
        expectBlock(count(slabs[i]), want[t], `${tag} rail slab ${t}`);
        if (r !== null) expectGlyph(count(slabs[i]?.querySelector(".side-glyph")), want[t], `${tag} rail glyph ${t}`);
      });
    }
    // The situation: a slab on the wide stage, a strip on a phone, your side glyph on both.
    app["wide"] = true;
    app["pageNow"] = () => ({ width: 1440, height: 900 });
    const sit = hh.call<FakeEl>("situationPlate", g, MID.state);
    expectBlock(count(sit), want[human], `${tag} situation slab`);
    expectGlyph(count(sit.querySelector(".side-glyph")), want[human], `${tag} situation glyph`);
    app["wide"] = false;
    expectGlyph(count(hh.call<FakeEl>("phoneStrip", g, MID.state, false).querySelector(".side-glyph")), want[human], `${tag} phone strip glyph`);
    // The split screen's slab (Settings and the rest, in a game).
    const split = hh.call<FakeEl>("stageFrame", "split", { id: "forfeit" }, { id: "forfeit", title: "Leave", rows: [] }, new FakeEl("h1"));
    expectBlock(count(split.querySelector(".sf-head")), want[human], `${tag} split-screen slab`);
    // One game's tables: the quarter's line score (desktop and phone), the box score, the log.
    Object.assign(g, { periodEnd: 1 });
    slotRowOk(hh.call<FakeEl>("lineScorePlate", g, 0, true), ".swatch", "quarter line score");
    slotRowOk(hh.call<FakeEl>("phoneLineScore", g, 0, true), ".swatch", "phone line score");
    Object.assign(g, { periodEnd: null });
    const box = wrap(...hh.call<FakeEl[]>("boxBody", 0));
    slotRowOk(box.querySelector("p") as FakeEl, ".swatch", "box score heading");
    slotRowOk(box.querySelector(".box") as FakeEl, ".swatch", "box score");
    // The log before its box arrives: the box here is the whole game's, the events its first part.
    app["box"] = null;
    const heads = wrap(...hh.call<FakeEl[]>("gameLogBody", g)).querySelectorAll(".log-head");
    expect(heads.length).toBeGreaterThan(2);
    for (const e of heads) {
      const t = e.textContent.includes(m.away.nickname) ? "away" : "home";
      expectSwatch(count(e.querySelector(".swatch")), want[t], `${tag} game log ${t}`);
    }
    // The Last play card's team chips.
    hh.call("setPlayText", g, chipPlay);
    const chips = hh.call<FakeEl>("fullLastPlayCard", g).querySelectorAll(".team-chip");
    expect(chips.length).toBeGreaterThan(0);
    for (const c of chips) expect([want.away, want.home].some((k) => bgOf(c) === k.fill && inkOf(c) === k.ink && c.has("road") === k.road), `${tag} team chip ${c.textContent}`).toBe(true);
    // The player card's header band, for a man of each team.
    for (const t of SIDES) expectBlock(count(wrap(...hh.call<FakeEl[]>("cardBody", at(m[t].pool.players, 0).id)).querySelector(".card-head")), want[t], `${tag} player card ${t}`);
    // Continue's two swatches, the same as the bug it opens.
    Object.assign(app, { hasSave: true, peek: peekOf(m) });
    const note = hh.call<{ continueNote: string; swatches: unknown }>("continueNote");
    const row = hh.call<FakeEl>("rowButton", { key: "1", label: "Continue", on: true, note: note.continueNote, swatches: note.swatches }, 0, () => undefined);
    slotRowOk(row, ".bug-note .swatch", "Continue");
  }
  return n;
}
const peekOf = (m: Matchup): SavePeek => ({ away: { index: m.away.index, nickname: m.away.nickname }, home: { index: m.home.index, nickname: m.home.nickname }, human: "away", score: { away: 7, home: 10 }, period: 2, clock: 893, final: false, regulation: 4 }) as SavePeek;

// ---------------------------------------------------------------- TC1, TC2: the data

async function load(patch: Readonly<Record<string, string>> = {}): Promise<Awaited<ReturnType<typeof loadData>>> {
  vi.stubGlobal("fetch", repoFetch(patch));
  try {
    return await loadData(() => undefined);
  } finally {
    vi.unstubAllGlobals();
    installFakeDom();
  }
}
const rawColors = (): { colors: Record<string, unknown> } & Any => JSON.parse(readFileSync(join(REPO, COLORS_FILE), "utf8")) as never;
const withColors = (edit: (c: Record<string, unknown>) => void): string => {
  const f = rawColors();
  edit(f.colors);
  return JSON.stringify(f);
};

describe("TC1: colors.json is section 1's table, and a bad one fails the load", () => {
  const names = (JSON.parse(readFileSync(join(REPO, "data/teams/names.json"), "utf8")) as { teams: { nickname: string }[] }).teams.map((t) => t.nickname);

  it("holds exactly the 36 nicknames of names.json, each in the slot the spec gives it, 4 or 5 to a slot", () => {
    const f = rawColors();
    expect(names).toHaveLength(36);
    expect(Object.keys(f.colors).sort()).toEqual([...names].sort());
    expect(f.colors).toEqual(SPEC_COLORS);
    for (const s of SLOTS) expect([4, 5]).toContain(Object.values(f.colors).filter((x) => x === s).length);
    expect(Object.keys(f).sort()).toEqual(["colors", "designed", "note", "schemaVersion"]);
    expect([f["schemaVersion"], f["designed"]]).toEqual([1, true]);
    expect(parseTeamColors(f, names)).toEqual(SPEC_COLORS);
  });

  const BAD: readonly (readonly [string, (c: Record<string, unknown>) => void])[] = [
    ["a missing name", (c) => void delete c["Herons"]],
    ["an unknown name", (c) => void (c["Nobodies"] = 3)],
    ["slot 8", (c) => void (c["Herons"] = 8)],
    ["slot -1", (c) => void (c["Herons"] = -1)],
    ["slot 2.5", (c) => void (c["Herons"] = 2.5)],
    ["a slot in quotes", (c) => void (c["Herons"] = "2")],
  ];
  it.each(BAD)("the parser rejects %s", (_, edit) => {
    expect(() => parseTeamColors(JSON.parse(withColors(edit)), names)).toThrow();
  });

  it("the app's loader rejects a missing name, an unknown name, a bad slot and broken JSON, naming the file", async () => {
    for (const [what, text] of [["missing", withColors(at(BAD, 0)[1])], ["unknown", withColors(at(BAD, 1)[1])], ["slot 8", withColors(at(BAD, 2)[1])], ["JSON", "{"]] as const) await expect(load({ [COLORS_FILE]: text }), what).rejects.toMatchObject({ file: COLORS_FILE });
  });
});

describe("TC2: colors are in no hash", () => {
  const swapped = withColors((c) => Object.assign(c, { Herons: 0, Lanterns: 2 }));

  it("editing colors.json changes the colors loaded, neither the data hash nor the franchise's, and a save from before still resumes at its request", async () => {
    const before = await load();
    const after = await load({ [COLORS_FILE]: swapped });
    expect(before.teamColors).toEqual(SPEC_COLORS);
    expect([after.teamColors["Herons"], after.teamColors["Lanterns"]]).toEqual([0, 2]);
    expect(after.dataHash).toBe(before.dataHash);
    if (!before.franchise.ok || !after.franchise.ok) throw new Error("franchise data failed to load");
    expect(after.franchise.franchiseDataHash).toBe(before.franchise.franchiseDataHash);

    const sent: FromWorker[] = [];
    const s = new Session(prepare(before.data, before.clockSense, before.dataHash, "code"), (m) => sent.push(structuredClone(m)));
    s.handle({ t: "newGame", leagueSeed: 2026, seed: 5, human: "home" });
    for (let i = 0; i < 12; i++) s.handle({ t: "answer", answer: scriptedAnswer((sent.at(-1) as StepMsg).request as never) });
    const last = sent.at(-1) as StepMsg;
    expect(JSON.stringify(last.save)).not.toMatch(/teamColors|colors\.json/);
    const got: FromWorker[] = [];
    new Session(prepare(after.data, after.clockSense, after.dataHash, "code"), (m) => got.push(structuredClone(m))).handle({ t: "resume", save: structuredClone(last.save) });
    expect(got[0]).toMatchObject({ t: "step", resumed: true, request: last.request, state: last.state });
  });

  it("the save's code hash covers neither the file nor its schema", () => {
    const tmp = mkdtempSync(join(tmpdir(), "team-colors-"));
    try {
      for (const d of ["packages/sim/src", "packages/shared/src", "packages/shared/display", "data/teams"]) cpSync(join(REPO, d), join(tmp, d), { recursive: true });
      const h = simCodeHash(tmp);
      expect(h).toBe(simCodeHash(REPO));
      writeFileSync(join(tmp, COLORS_FILE), swapped);
      writeFileSync(join(tmp, "packages/shared/display/team-colors.ts"), "export {};\n");
      expect(simCodeHash(tmp)).toBe(h);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

// ---------------------------------------------------------------- TC4 to TC7: the rule and the kit

describe("TC4: the clash rule", () => {
  it("the table has 26 pairs, and clashes gives exactly them", () => {
    expect(CLASH).toHaveLength(26);
    expect(PAIRS.filter(([a, h]) => clashes(a, h))).toEqual(CLASH);
  });
  it("silver and black don't clash, either way", () => {
    expect([clashes(SILVER, BLACK), clashes(BLACK, SILVER)]).toEqual([false, false]);
  });
  it("the home team always has its own ink", () => {
    for (const [a, h] of PAIRS) {
      expect(matchupInk(a, h).home, `${a} at ${h}`).toEqual(teamInk(h));
      expect(matchupInk(a, h).home).toMatchObject({ fill: at(FILL, h), ring: at(OUTLINE, h), endZone: at(END_ZONE, h), trim: at(TRIM, h) });
    }
  });
  it("no fill, outline, trim, end zone or marker changed", () => {
    expect([[...SWATCHES], [...TEAM_OUTLINE], [...TEAM_TRIM], [...TEAM_END_ZONE], [...TEAM_MARKER]]).toEqual([[...FILL], [...OUTLINE], [...TRIM], [...END_ZONE], [...MARKER]]);
  });
});

describe("TC5: the road kit", () => {
  const roadKit = (slot: number): TeamInk => ({ fill: WHITE, mark: WHITE, pants: WHITE, ring: at(INK, slot), trim: at(INK, slot), endZone: at(END_ZONE, slot) });
  it("color.roadWhite and TEAM_ROAD_INK are section 4's", () => {
    expect(ROAD_WHITE).toBe(WHITE);
    expect([...TEAM_ROAD_INK]).toEqual([...INK]);
  });
  it.each(PAIRS)("%d at %d: the road kit in a clash, else its own ink", (a, h) => {
    const m = matchupInk(a, h);
    expect(m.away).toEqual(isClash(a, h) ? roadKit(a) : teamInk(a));
    if (!isClash(a, h)) expect(m.away).toMatchObject({ fill: at(FILL, a), ring: at(OUTLINE, a), endZone: at(END_ZONE, a) });
    expect(matchupSwatches(a, h)).toMatchObject({ away: kits(a, h).away.fill, home: at(FILL, h) });
  });
  it("fieldInk changes only silver against lilac or azure, and there only one team's ring and clash kit", () => {
    const changed = PAIRS.filter(([a, h]) => JSON.stringify(fieldInk(a, h)) !== JSON.stringify(matchupInk(a, h)));
    expect(changed).toEqual([[SILVER, LILAC], [SILVER, AZURE], [LILAC, SILVER], [AZURE, SILVER]]);
    for (const [a, h] of changed) {
      const [f, m] = [fieldInk(a, h), matchupInk(a, h)];
      const silver = a === SILVER ? "away" : "home";
      expect(f[silver]).toEqual(m[silver]);
      expect(f[other(silver)]).toMatchObject({ fill: m[other(silver)].fill, endZone: m[other(silver)].endZone, ring: LINE });
    }
  });
});

describe("TC6: the road kit's contrast, by code", () => {
  it.each(SLOTS)("road ink %d on white: 4.5 typical, 4.15 simulated", (s) => {
    expect(ratio(at(TEAM_ROAD_INK, s), ROAD_WHITE)).toBeGreaterThanOrEqual(4.5);
    for (const v of SIMS) expect(ratio(at(TEAM_ROAD_INK, s), ROAD_WHITE, v), v).toBeGreaterThanOrEqual(4.15);
  });
  it("white is 3.0 or better on both stripes and all eight end zones, in all four visions", () => {
    for (const under of [COLOR.turf, COLOR.turfStripe, ...TEAM_END_ZONE]) for (const v of ALL_VISIONS) expect(ratio(ROAD_WHITE, under, v), `${under} ${v}`).toBeGreaterThanOrEqual(3);
    expect([COLOR.turf, COLOR.turfStripe]).toEqual([...STRIPES]);
  });
  it("section 4's printed figures are what the method gives", () => {
    const min = (xs: readonly number[]): number => Math.min(...xs);
    expect(min(INK.map((i) => ratio(i, WHITE)))).toBeCloseTo(4.89, 2);
    expect(min(INK.map((i) => worst(i, WHITE, SIMS)))).toBeCloseTo(4.19, 2);
    expect(worst(WHITE, STRIPES[1])).toBeCloseTo(7.78, 2);
    expect(worst(WHITE, STRIPES[0])).toBeCloseTo(9.5, 1);
    expect(min(END_ZONE.map((e) => worst(WHITE, e)))).toBeCloseTo(3.59, 2);
    expect(worst(BALL, WHITE)).toBeCloseTo(6.33, 2);
    expect(min(INK.map((i) => worst(i, LINE)))).toBeCloseTo(4.28, 2);
  });
});

describe("TC7: the two teams of a clash are told apart, by code", () => {
  it.each(CLASH)("%d at %d, in all four visions", (a, h) => {
    const { away, home } = matchupInk(a, h);
    for (const v of ALL_VISIONS) {
      expect(ratio(away.fill, home.fill, v), `${v}: body against home fill`).toBeGreaterThanOrEqual(h === SILVER ? 1.45 : 1.85);
      expect(ratio(away.ring, home.ring, v), `${v}: outline against outline`).toBeGreaterThanOrEqual(2.5);
      expect(Math.max(ratio(away.trim, home.trim, v), ratio(away.pants, home.pants, v)), `${v}: helmet or pants`).toBeGreaterThanOrEqual(2.4);
    }
  });
});

// ---------------------------------------------------------------- TC3, TC8: one game's places

describe("TC3, TC8: every place that pictures one game wears the kit", () => {
  // All 26 clash pairs, and the pairs that must not go white: silver and black both ways, and one plain pair.
  it.each([...CLASH, [SILVER, BLACK], [BLACK, SILVER], [ORANGE, COBALT]] as const)("%d at %d, on every screen, for either side's coach", (a, h) => {
    expect(checkGame(matchup(a, h), kits(a, h), `${a} at ${h}`)).toBeGreaterThan(80);
  });

  it("a nickname keeps its slot at any league index (quick play)", () => {
    for (const shift of [[0, 0], [1, 6], [19, 30]] as const) for (const [a, h] of [[SILVER, SILVER], [RED, AZURE]] as const) checkGame(matchup(a, h, shift), kits(a, h), `${a} at ${h}, shifted ${shift.join()}`);
    for (const [n, slot] of Object.entries(SPEC_COLORS)) expect([0, 7, 8, 31].map((i) => slotOf(n, i)), n).toEqual([slot, slot, slot, slot]);
  });

  it("the field: players in the kit, end zones each team's own, whoever has the ball", () => {
    for (const [a, h] of PAIRS)
      for (const poss of SIDES) {
        const m = matchup(a, h);
        const s = teamScene(m, poss, { los: 40, firstDown: 50, endZoneYards: 10 });
        const zone = { away: at(END_ZONE, a), home: at(END_ZONE, h) };
        expect(s.endZones, `${a} at ${h}`).toEqual({ bottom: zone[poss], top: zone[other(poss)] });
        const want = kits(a, h);
        const ink = { [poss]: s.ink?.O, [other(poss)]: s.ink?.X } as Record<Team, { fill: string; ring: string; trim: string; pants: string }>;
        for (const t of SIDES) expect(ink[t].fill).toBe(want[t].fill);
        if (isClash(a, h)) {
          expect(ink.away).toMatchObject({ ring: at(INK, a), trim: at(INK, a), pants: WHITE });
          expect(ink.home.ring).toBe(at(OUTLINE, h));
        }
      }
  });

  it("the banner, the stop chip and the standout plate take the kit's fill and ink", () => {
    for (const [a, h] of [[RED, RED], [SILVER, SILVER], [ORANGE, SILVER], [BLACK, SILVER]] as const) {
      const { hh } = gameApp(matchup(a, h), "away");
      const inks = hh.call<Record<Team, TeamInk>>("inks", hh.game["matchup"]);
      const want = kits(a, h);
      for (const t of SIDES) expect(inks[t]).toMatchObject({ fill: want[t].fill, ring: want[t].ink });
      const banners = GAME.plays.flatMap((ev) => {
        const mo = hh.call<{ moment: Moment; ink: { fill: string; ring: string } | null }>("momentOf", hh.game, ev);
        const team = mo.moment.banner !== null ? mo.moment.banner.team : mo.moment.stop ? other(ev.before.possession) : null;
        if (team === null) return [];
        expect(mo.ink).toEqual({ fill: want[team].fill, ring: want[team].ink });
        return [team];
      });
      expect(new Set(banners).size, "both teams have a moment").toBe(2);
    }
  });
});

// ---------------------------------------------------------------- the franchise

const frData = loadFranchise();
const frPrepared = prepareFranchise({ ok: true, data: frData, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

/** The App over a real franchise session (after season-screens.test.ts), drafted, with week 1 simmed and its results open. */
function franchise() {
  const hh = appHarness({ matchup: GAME.matchup, human: "away" });
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  const fs = new FranchiseSession(frPrepared, (m) => hh.call("onWorker", structuredClone(m)));
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    client: { send: (m: ToWorker) => void (m.t === "franchise" && queue.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req })) },
    storage: false,
    hasSave: false,
    render: () => undefined,
    renderStatus: () => undefined,
    screenTrail: { open: () => undefined, close: () => 0 },
    animator: { stop: () => undefined, resume: () => undefined },
  });
  const pump = (): void => {
    for (let q = queue.shift(); q !== undefined; q = queue.shift()) fs.handle(structuredClone(q.req), q.id);
  };
  const key = (k: string): void => {
    hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    pump();
  };
  const top = (): { id: string } & Any => (hh.app["stack"] as ({ id: string } & Any)[]).at(-1) as { id: string } & Any;
  const fr = (hh.app as unknown as { fr: Any }).fr;
  fr["record"] = null;
  key("3");
  const f = top()["f"] as { seed: number; slot: number };
  f.seed = 2026;
  hh.call("frSend", { op: "teams", seed: 2026 }, "setupTeams");
  pump();
  f.slot = 6;
  return { hh, key, top, fr, f, frame: (): FakeEl => hh.call<FakeEl>("menuFrame") };
}

describe("TC3, TC8, TC9 in a franchise: the face-off wears the kit, every list its teams' own colors", () => {
  let a: ReturnType<typeof franchise>;
  let ids: string[];
  let nick: (id: string) => string;
  let me: string;
  let game: { away: string; home: string };
  const setup: { pick: FakeEl[]; recap: FakeEl | null } = { pick: [], recap: null };

  /** Colors for this league: the open game's two teams in the given slots, every other team walked round the eight. */
  const paint = (away: number, home: number): Record<string, number> => {
    const colors: Record<string, number> = {};
    ids.forEach((id, i) => (colors[nick(id)] = (i * 3 + 5) % 8));
    colors[nick(game.away)] = away;
    colors[nick(game.home)] = home;
    setTeamColors(colors);
    return colors;
  };
  /** Every swatch beside a team's name in `root` is that team's own fill. */
  const expectOwn = (root: FakeEl, colors: Record<string, number>, where: string, least: number): void => {
    let n = 0;
    for (const s of root.querySelectorAll(".swatch")) {
      let cell = s.parentElement as FakeEl;
      while (!Object.keys(colors).some((x) => cell.textContent.includes(x))) cell = cell.parentElement as FakeEl;
      const named = Object.keys(colors).filter((x) => cell.textContent.includes(x));
      expect(named, `${where}: one team beside the swatch in "${cell.textContent}"`).toHaveLength(1);
      expectSwatch(s, own(colors[at(named, 0)] as number), `${where} ${at(named, 0)}`);
      n++;
    }
    expect(n, `${where}: swatches`).toBeGreaterThanOrEqual(least);
  };

  beforeAll(() => {
    setTeamColors(SPEC_COLORS);
    a = franchise();
    const teams = a.f as unknown as { teams: { id: string; nickname: string }[] };
    ids = teams.teams.map((t) => t.id);
    const names = new Map(teams.teams.map((t) => [t.id, t.nickname]));
    nick = (id) => names.get(id) as string;
    setup.pick = a.hh.call<FakeEl[]>("pickTeamBody", { id: "franchiseTeam", sel: 0, f: a.f });
    a.key("4");
    a.key("Escape");
    a.key("2");
    a.key("1");
    expect(a.top().id).toBe("draftRecap");
    setup.recap = a.hh.call<FakeEl>("recapFrame");
    a.key("1");
    a.key("Escape");
    expect(a.top().id).toBe("hub");
    const view = (a.fr["season"] as { view: { userGame: { gameId: string }; schedule: { id: string; away: string; home: string }[] } }).view;
    game = view.schedule.find((g) => g.id === view.userGame.gameId) as typeof game;
    me = a.hh.call<string>("userTeamId");
  });

  const halves = (root: FakeEl, want: Record<Team, Kit>, where: string): void => {
    for (const t of SIDES) expectBlock(root.querySelector(`.fo-half.${t}`), want[t], `${where} face-off ${t}`);
  };

  it("New franchise: the team list and the picked team's block, by nickname", () => {
    const root = wrap(...setup.pick);
    expect(ids).toHaveLength(32);
    expectOwn(root.querySelector(".team-list") as FakeEl, Object.fromEntries(ids.map((id) => [nick(id), SPEC_COLORS[nick(id)] as number])), "team list", 32);
    const block = root.querySelector(".team-block") as FakeEl;
    expectBlock(block, own(SPEC_COLORS[block.querySelector(".fo-name")?.textContent ?? ""] as number), "picked team");
  });

  it("the hub, in all 26 clash pairs: the kit in the face-off, own colors in the standings beside it", () => {
    for (const [x, y] of CLASH) {
      const colors = paint(x, y);
      const f = a.frame();
      halves(f, kits(x, y), `hub ${x} at ${y}`);
      expectOwn(f.querySelector(".hub-side") as FakeEl, colors, `hub standings ${x} at ${y}`, 4);
      expect(f.querySelector(".hub-side")?.querySelectorAll(".road")).toEqual([]);
    }
  });

  it("the no-game hub slab is the team's own, never white", () => {
    paint(SILVER, SILVER);
    const el = (): FakeEl => new FakeEl("div");
    const f = a.hh.call<FakeEl>("hubStage", { me, title: el(), week: null, place: "", state: [], side: el(), rows: el(), status: el() });
    expectBlock(f.querySelector(".hub-slab"), own(SILVER), "hub slab");
  });

  it("League: standings in three views, my schedule, a week's games, the bracket, the team list", () => {
    const colors = paint(RED, RED);
    a.key("4");
    expect(a.top().id).toBe("league");
    for (const view of ["Division", "Conference", "Playoff"]) {
      expectOwn(a.frame(), colors, `standings ${view}`, 14);
      a.key("v");
    }
    a.key("2");
    expectOwn(a.frame(), colors, "my schedule", 15);
    a.key("v");
    expectOwn(a.frame(), colors, "week's games", 26);
    a.key("3");
    for (const asTable of [false, true]) {
      (a.hh.app as unknown as Any)["bracketAsTable"] = () => asTable;
      expectOwn(a.frame(), colors, `bracket, table ${asTable}`, 14);
    }
    delete (a.hh.app as unknown as Any)["bracketAsTable"];
    a.key("4");
    expectOwn(a.frame(), colors, "teams", 32);
    a.key("Escape");
  });

  it("roster, player card, draft, trade and champion blocks are the team's own", () => {
    const colors = paint(SILVER, SILVER);
    const mine = own(colors[nick(me)] as number);
    a.key("3");
    expect(a.top().id).toBe("fRoster");
    expectBlock(a.frame().querySelector(".roster-block"), mine, "roster");
    a.key("Enter");
    expect(a.top().id).toBe("fCard");
    expectBlock(wrap(...a.hh.call<FakeEl[]>("franchiseCardBody", a.top())).querySelector(".card-head"), mine, "franchise card");
    a.key("Escape");
    a.key("Escape");
    expect(a.top().id).toBe("hub");
    expectBlock(setup.recap?.querySelector(".recap-block"), own(SPEC_COLORS[nick(me)] as number), "draft recap");
    const picks = ids.map((teamId, i) => ({ teamId, overallPick: i + 1, round: 1, pick: i + 1, position: "QB", name: "Al Smith", overall: 70, playerId: `p${i}` })) as unknown as DraftPickEntry[];
    expectOwn(wrap(...asEl(ticker(picks, me as never, nick as never)).querySelectorAll(".tick")), colors, "draft ticker", 32);
    expectOwn(asEl(feedTable(picks, { userTeam: me as never, targets: new Set(), nickname: nick as never })), colors, "draft feed", 32);
    for (const id of ids) {
      const k = own(colors[nick(id)] as number);
      expectBlock(asEl(draftBug({ round: "1", pick: "1", of: "32", team: id as never, you: false, next: "", nextSmall: "" }, nick as never)).querySelector(".dbug-plate"), k, "draft bug");
      expectBlock(asEl(championBlock({ id, place: "Here", nickname: nick(id) } as never, id as never, false)), k, "champion");
      expectSwatch(asEl(partnerLine({ id: id as never, nickname: nick(id), name: nick(id), record: "" })).querySelector(".swatch"), k, "trade partner");
    }
  });

  it("week results: the hero in the kit and the table under it in own colors; the box score back in the kit", () => {
    paint(SILVER, SILVER);
    a.key("2");
    expect(a.top().id).toBe("weekResults");
    for (const [x, y] of [[RED, RED], [SILVER, SILVER], [ORANGE, SILVER], [AZURE, COBALT], [BLACK, SILVER]] as const) {
      const colors = paint(x, y);
      const f = a.frame();
      halves(f, kits(x, y), `week results ${x} at ${y}`);
      expectOwn(f.querySelector(".week-table") as FakeEl, colors, `week results ${x} at ${y}`, 26);
    }
    a.key("Enter");
    expect(a.top().id).toBe("fBox");
    paint(SILVER, SILVER);
    a.frame()
      .querySelectorAll(".franchise-line .swatch")
      .forEach((s, i) => expectSwatch(s, kits(SILVER, SILVER)[at(SIDES, i)], "franchise box score"));
  });

  it("TC9: the box score's line score swatches and chart plates agree on all 64 slot pairs", () => {
    (a.hh.app as unknown as { wp: Any }).wp["read"] = { gameId: "w1-g3", reply: CLOSE };
    for (const [x, y] of PAIRS) {
      paint(x, y);
      const r = { gameId: "w1-g3", week: 1, ...game, score: FINAL(CLOSE), seed: 99, overtime: false, box: { home: { byPeriod: [7, 0, 0, 17] }, away: { byPeriod: [0, 7, 3, 7] } } } as unknown as SeasonResult;
      const [ls, chart] = a.hh.call<FakeEl[]>("withWp", boxView(r, ["1st", "2nd", "3rd", "4th"], nick as never), r);
      const sw = asEl(ls).querySelectorAll(".swatch");
      expect(sw).toHaveLength(2);
      SIDES.forEach((t, i) => {
        const k = kits(x, y)[t];
        const plate = asEl(chart).querySelector(`.wp-${t}`)?.querySelector(".wp-plate");
        expectSwatch(sw[i], k, `line score ${x} at ${y} ${t}`);
        expectBlock(plate, k, `chart plate ${x} at ${y} ${t}`);
        expect(bgOf(sw[i] as FakeEl)).toBe(bgOf(plate as FakeEl));
      });
    }
  });
});

// ---------------------------------------------------------------- TC10, TC11: rings and the seam

describe("TC10: every white block is ringed in the road ink", () => {
  const CASES = [[RED, RED], [SILVER, SILVER], [ORANGE, SILVER], [AZURE, COBALT]] as const;

  /** The white blocks of one road team's screens, with the parents their CSS reads and the ring's width. */
  function whites(a: number, h: number, stage: StageName): { readonly name: string; readonly el: FakeEl; readonly px: number }[] {
    const m = matchup(a, h);
    const { hh, app } = gameApp(m, "away");
    const out: { name: string; el: FakeEl; px: number }[] = [];
    const put = (name: string, root: FakeEl, sel: string, px: number, ...parents: string[]): void => {
      inPage(root, stage, ...parents);
      const found = [root, ...root.all()].filter((e) => root.querySelectorAll(sel).includes(e) || (e === root && matches(e, sel)));
      const road = found.filter((e) => e.has("road"));
      expect(road.length, `${name}: a white block`).toBeGreaterThan(0);
      for (const el of road) out.push({ name, el, px });
    };
    const wide = stage === "wide";
    app["desk"] = stage === "wide" || stage === "desk";
    app["wide"] = wide;
    app["pageNow"] = () => ({ width: WINDOWS[stage].w, height: WINDOWS[stage].h });
    hh.call("renderTopBar");
    put("bug plate", asEl((app["root"] as Any)["topBar"]), ".plate", 1);
    asEl((app["root"] as Any)["topBar"]).className = "top-bar";
    const pre = hh.call<FakeEl[]>("pregameBody");
    put("Pregame face-off", at(pre, 0), ".fo-half", 1, ...(wide ? ["stage-frame hero", "sf-hero"] : ["panel"]));
    put("tape bar", at(pre, 1), ".tape-fill", 2, ...(wide ? ["stage-frame hero", "sf-body"] : ["panel"]));
    const teams = hh.call<never>("faceoffTeams", m);
    put("coin toss face-off", asEl(faceoffBand(teams, { you: "away" })), ".fo-half", 1, "panel", "toss");
    put("scored face-off", asEl(faceoffBand(teams, { you: "away", scores: { away: 7, home: 3 } })), ".fo-half", 1, ...(wide ? ["stage-frame hero", "sf-hero"] : ["panel"]));
    const intro = asEl(matchupIntro(teams, "away", () => ({ away: null, home: null }), () => undefined).el);
    // app.ts startIntro marks the intro on the wide stage.
    if (wide) intro.classList.add("on-toss");
    put("matchup intro", intro, ".fo-half", 1);
    Object.assign(hh.game, { state: { ...MID.state, score: FINAL(CLOSE) } });
    const end = hh.call<FakeEl[]>("endBody");
    Object.assign(hh.game, { state: MID.state });
    put("win probability plate", wrap(...end), ".wp-plate", 1, "panel");
    put("line score swatch", wrap(...hh.call<FakeEl[]>("halftimeBody")), ".swatch", 2, "panel");
    hh.call("setPlayText", hh.game, GAME.plays.find((p) => p.before.possession === "away") as PlayEvent);
    put("team chip", hh.call<FakeEl>("fullLastPlayCard", hh.game), ".team-chip", 1, "panel");
    put("player card header", at(hh.call<FakeEl[]>("cardBody", at(m.away.pool.players, 0).id), 0), ".card-head", 1, "panel");
    Object.assign(app, { hasSave: true, peek: peekOf(m) });
    const note = hh.call<{ continueNote: string; swatches: unknown }>("continueNote");
    put("Continue's swatch on the clipboard's paper", hh.call<FakeEl>("rowButton", { key: "1", label: "Continue", on: true, note: note.continueNote, swatches: note.swatches }, 0, () => undefined), ".swatch", 2, "menu-frame splash", "clip-sheet", "rows");
    if (wide) {
      put("rail slab", hh.call<FakeEl>("matchupRail", hh.game, null, null), ".slab", 1, "rail");
      put("situation slab", hh.call<FakeEl>("situationPlate", hh.game, MID.state), ".slab", 1, "panel");
      put("split-screen slab", hh.call<FakeEl>("stageFrame", "split", { id: "forfeit" }, { id: "forfeit", title: "Leave", rows: [] }, new FakeEl("h1")), ".slab", 1);
    }
    return out;
  }

  // One test per layout and block, so one missing ring doesn't hide another.
  const NAMES = ["bug plate", "Pregame face-off", "tape bar", "coin toss face-off", "scored face-off", "matchup intro", "win probability plate", "line score swatch", "team chip", "player card header", "Continue's swatch on the clipboard's paper"];
  const WIDE_ONLY = ["rail slab", "situation slab", "split-screen slab"];
  const drawn = new Map<string, ReturnType<typeof whites>>();
  const cached = (a: number, h: number, stage: StageName): ReturnType<typeof whites> => {
    const key = `${a}-${h}-${stage}`;
    const hit = drawn.get(key) ?? whites(a, h, stage);
    drawn.set(key, hit);
    return hit;
  };
  it.each(STAGES.flatMap((s) => [...NAMES, ...(s === "wide" ? WIDE_ONLY : [])].map((n) => [s, n] as const)))("%s: %s", (stage, name) => {
    for (const [a, h] of CASES) {
      const mine = cached(a, h, stage).filter((w) => w.name === name);
      expect(mine.length).toBeGreaterThan(0);
      for (const w of mine) expect(ringOf(w.el, WINDOWS[stage]), `${name}, ${a} at ${h}, ${stage}`).toEqual({ px: w.px, color: at(INK, a) });
    }
  });

  it("on paper every road ink reads at 4.77 or better, the figure section 6 gives", () => {
    expect(Math.min(...INK.map((i) => ratio(i, "#F3F1EA")))).toBeGreaterThanOrEqual(4.765);
  });

  it("the white is not a dark tier, so no block takes the white ring", () => {
    expect(darkTier(ROAD_WHITE)).toBe(false);
  });

  // The canvas.
  interface Op {
    readonly op: string;
    readonly fill: string;
    readonly stroke: string;
    readonly width: number;
    readonly text?: string;
  }
  function record(): { readonly g: CanvasRenderingContext2D; readonly ops: Op[] } {
    const ops: Op[] = [];
    const st: Any = { fillStyle: "#000", strokeStyle: "#000", font: "10px sans-serif", globalAlpha: 1, lineWidth: 1, letterSpacing: "0px" };
    const log = (op: string, text?: string): void => void ops.push({ op, fill: String(st["fillStyle"]), stroke: String(st["strokeStyle"]), width: Number(st["lineWidth"]), ...(text === undefined ? {} : { text }) });
    const g = new Proxy(st, {
      get(t, k: string) {
        if (k === "measureText") return (s: string) => ({ width: s.length * 7 });
        if (k === "getLineDash") return () => [];
        if (k === "createLinearGradient" || k === "createRadialGradient") return () => ({ addColorStop: () => undefined });
        if (k === "fillText") return (s: string) => log("text", s);
        if (k === "fill" || k === "stroke") return () => log(k);
        return k in t ? t[k] : () => undefined;
      },
      set(t, k: string, v: unknown) {
        t[k] = v;
        return true;
      },
    });
    return { g: g as unknown as CanvasRenderingContext2D, ops };
  }
  const l = layoutFor(1280, 720, TEMPLATES.field);
  const personnel = JSON.parse(readFileSync(join(REPO, "data/engine/personnel.json"), "utf8")) as { presetPackage: Record<string, string> };
  const none: Moment = { banner: null, firstDown: false, bigPlay: null, stop: false, standout: null, minHoldMs: 0 };
  function draw(ev: PlayEvent, moment: Moment, ink: TeamInk | null, field: FrameOpts["ink"]): Op[] {
    const tl = timeline({ event: ev, runoffSeconds: 0 }, TEMPLATES, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: l.s, markPx: l.markPx, motion: MOTION });
    const v = viewOf({ ...l, column: playStage(l, 1).column }, cameraAt(ev.before.spot, l.visibleYards, TEMPLATES.field.losFromTop));
    const r = record();
    drawFrame(r.g, v, tl, tl.total, { numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 0.4, textScale: 1, ...(field === undefined ? {} : { ink: field }), moment: { moment, ink: ink === null ? null : { fill: ink.fill, ring: ink.ring }, bt: 1e6, holdMs: 1e7, still: true } });
    return r.ops;
  }
  /** The strokes on a block: from the words back to the block's own fill. */
  function ringAt(ops: Op[], words: RegExp, k: Kit): string[] {
    const w = ops.findIndex((o) => o.op === "text" && words.test(o.text ?? ""));
    expect(w, `${String(words)} drawn`).toBeGreaterThan(0);
    expect(at(ops, w).fill, "the words").toBe(k.ink);
    const before = ops.slice(0, w);
    const from = before.map((o) => o.op === "fill" && o.fill === k.fill).lastIndexOf(true);
    expect(from, "the block's fill").toBeGreaterThanOrEqual(0);
    return before.slice(from).filter((o) => o.op === "stroke" && o.width === 1).map((o) => o.stroke);
  }
  it("canvas: the banner, the stop chip and the standout plate, 1 px in the road ink; an own-color block keeps its tier's ring", () => {
    const banner: Moment = { ...none, banner: { kind: "touchdown", word: "TOUCHDOWN", sub: "Leads by 10.", team: "away" } as unknown as Moment["banner"] };
    for (const [a, h] of [...CASES, [BLACK, SILVER]] as const) {
      const k = kits(a, h).away;
      const ink = matchupInk(a, h).away;
      const ring = k.road ? k.ink : isDark(a) ? "rgba(255, 255, 255, 0.55)" : "rgba(255, 255, 255, 0.35)";
      expect(ringAt(draw(TOUCHDOWN, banner, ink, undefined), /^TOUCHDOWN$/, k), `banner ${a} at ${h}`).toContain(ring);
      expect(ringAt(draw(TOUCHDOWN, { ...none, stop: true }, ink, undefined), /STOP/, k), `stop chip ${a} at ${h}`).toContain(ring);
      const side = { fill: ink.fill, ring: ink.ring };
      const star = { ...none, standout: (STANDOUT_RUN as unknown as { standout: Moment["standout"] }).standout };
      const ops = draw(STANDOUT_RUN, star, null, { O: side, X: { fill: at(FILL, h), ring: at(OUTLINE, h) } });
      expect(ringAt(ops, new RegExp("OKAFOR|STANDOUT|[A-Z]{4,}"), k), `standout plate ${a} at ${h}`).toContain(ring);
      if (k.road) expect(chipRing(k.fill, k.ink)).toBe(k.ink);
    }
  });
});

describe("TC11: a clash face-off has a 2 px seam of the stage's dark down the diagonal", () => {
  /** A clip-path polygon's points, px, for a box of this width and height. */
  function points(e: FakeEl, win: Win, w: number, h: number): readonly (readonly [number, number])[] {
    const raw = resolved(e, css(e, "clip-path", win) ?? "none", win);
    const inner = /^polygon\((.*)\)$/s.exec(raw)?.[1];
    if (inner === undefined) throw new Error(`no polygon: ${raw}`);
    const num = (s: string, full: number): number => {
      const js = s.replace(/calc/g, "").replace(/([\d.]+)%/g, (_, n: string) => String((Number(n) / 100) * full)).replace(/px/g, "");
      if (!/^[\d.\s()*+/-]+$/.test(js)) throw new Error(`not a length: ${s}`);
      return Number(new Function(`return (${js});`)());
    };
    return split(inner, /,/).map((p) => {
      const [x, y] = split(p, /\s/) as [string, string];
      return [num(x, w), num(y, h)] as const;
    });
  }
  const PLACES: Readonly<Record<string, (stage: StageName) => string[]>> = {
    "Pregame, hub and Final": (s) => (s === "wide" ? ["stage-frame hero", "sf-hero"] : ["panel"]),
    "coin toss": () => ["panel", "toss"],
    "hub band": () => ["menu-frame dashboard hub-frame", "hub-band"],
    "week results": () => ["menu-frame dashboard week-frame"],
  };
  const bandFor = (a: number, h: number): FakeEl => {
    const { hh } = gameApp(matchup(a, h));
    return asEl(faceoffBand(hh.call<never>("faceoffTeams", matchup(a, h)), { you: "away" }));
  };
  /** The gap between the halves, square to the diagonal, at the top and the bottom of the band. */
  function gaps(band: FakeEl, win: Win): number[] {
    const H = 200;
    const W = win.w;
    band.style.setProperty("--fo-h", `${H}px`);
    const seam = 0.105 * H;
    const half = W / 2 + seam;
    const away = points(band.querySelector(".fo-half.away") as FakeEl, win, half, H);
    const home = points(band.querySelector(".fo-half.home") as FakeEl, win, half, H).map(([x, y]) => [x + W - half, y] as const);
    const edge = (ps: readonly (readonly [number, number])[], y: number, pick: (...n: number[]) => number): number => pick(...ps.filter((p) => p[1] === y).map((p) => p[0]));
    const slope = Math.hypot(1, (2 * seam) / H);
    return [0, H].map((y) => (edge(home, y, Math.min) - edge(away, y, Math.max)) / slope);
  }

  it.each(STAGES.flatMap((s) => Object.keys(PLACES).map((p) => [s, p] as const)))("%s, %s", (stage, place) => {
    const win = WINDOWS[stage];
    for (const [a, h] of [[SILVER, SILVER], [ORANGE, SILVER], [RED, RED]] as const) {
      const band = bandFor(a, h);
      inPage(band, stage, ...(PLACES[place] as (s: StageName) => string[])(stage));
      for (const g of gaps(band, win)) expect(g, `${a} at ${h}`).toBeCloseTo(2, 1);
      expect(css(band, "background", win), "what shows through").toBe("var(--bg)");
    }
    // Two own-color halves meet as before.
    const plain = bandFor(ORANGE, COBALT);
    inPage(plain, stage, ...(PLACES[place] as (s: StageName) => string[])(stage));
    for (const g of gaps(plain, win)) expect(g).toBeCloseTo(0, 6);
  });

  it.each(STAGES)("the matchup intro, %s", (stage) => {
    const { hh } = gameApp(matchup(SILVER, SILVER));
    const el = asEl(matchupIntro(hh.call<never>("faceoffTeams", matchup(SILVER, SILVER)), "away", () => ({ away: null, home: null }), () => undefined).el);
    if (stage === "wide") el.classList.add("on-toss");
    inPage(el, stage);
    const band = el.querySelector(".faceoff") as FakeEl;
    for (const g of gaps(band, WINDOWS[stage])) expect(g).toBeCloseTo(2, 1);
    expect(css(band, "background", WINDOWS[stage]), "what shows through").toBe("var(--bg)");
  });
});

// ---------------------------------------------------------------- TC12, TC13, TC14

describe("TC12: the drive bar", () => {
  it.each(PAIRS)("%d at %d: the band in the ball team's kit, road ink for white; the caps each team's own end zone", (a, h) => {
    for (const poss of SIDES) {
      const { hh } = gameApp(matchup(a, h));
      const s = { ...MID.state, possession: poss, phase: "scrimmage", spot: 55, distance: 10 };
      // A drive of this team from an earlier spot, so there is a band.
      const start = MID.events.findIndex((e) => e.t === "play" && e.before.phase === "scrimmage" && e.before.spot < 45);
      Object.assign(hh.game, { state: s, drive: { team: poss, start, plays: 3 } });
      const el = wrap(hh.call<FakeEl>("driveTracker", hh.game, s, 0, true));
      const k = kits(a, h)[poss];
      const band = el.querySelector(".tk-band") as FakeEl;
      expect(band, "a band").toBeInstanceOf(FakeEl);
      expect(bgOf(band)).toBe(k.road ? k.ink : k.fill);
      expect(band.has("dark"), "the band's ring").toBe(k.road || isDark(k.slot));
      expect(el.querySelector(".tk-ball"), "the ball").toBeInstanceOf(FakeEl);
      if (k.road) expect(worst(LINE, bgOf(band) as string), "the ball's white outline on the band").toBeGreaterThanOrEqual(4.15);
      const slot = { away: a, home: h };
      for (const [side, t] of [["left", poss], ["right", other(poss)]] as const) {
        const cap = el.querySelector(`.tk-ez.${side}`) as FakeEl;
        expect(bgOf(cap), `${side} cap`).toBe(at(END_ZONE, slot[t]));
        expect(cap.has("dark"), `${side} cap's ring, from the team's own tier`).toBe(isDark(slot[t]));
        expect(cap.has("road")).toBe(false);
      }
    }
  });
});

describe("TC13: the clipboard's markers", () => {
  it("are each team's own TEAM_MARKER on all 64 pairs, never white", () => {
    for (const [a, h] of PAIRS) {
      const ink = clipInk(peekOf(matchup(a, h)));
      expect([ink.O.fill, ink.X.fill], `${a} at ${h}`).toEqual([at(MARKER, a), at(MARKER, h)]);
      for (const c of [ink.O, ink.X]) expect([c.fill, c.ring]).not.toContain(WHITE);
    }
  });
  it("the key names both teams when they share a color, O for the offense and X for the defense", () => {
    const m = matchup(RED, RED);
    const { hh, app } = gameApp(m);
    const peek = peekOf(m);
    for (const offense of SIDES) {
      app["menuKey"] = { offense, peek, ink: clipInk(peek) };
      const parts = hh.call<FakeEl[]>("diagramKeyParts");
      expect(parts.map((p) => p.textContent)).toEqual([m[offense].nickname, m[other(offense)].nickname]);
      for (const p of parts) expect(String((p.querySelector(".side-glyph") as unknown as { innerHTML: string }).innerHTML)).toContain(at(MARKER, RED));
    }
  });
});

describe("TC14: the fallback", () => {
  it("an unknown nickname takes index mod 8, beside teams the file has, on every screen, with no message", () => {
    const said = [vi.spyOn(console, "warn"), vi.spyOn(console, "error")];
    for (const n of ["Testers", "", "constructor", "toString", "__proto__", "lanterns"]) expect([0, 7, 8, 13, 31].map((i) => slotOf(n, i)), n).toEqual([0, 7, 0, 5, 7]);
    const m = matchup(RED, SILVER);
    const odd = { ...m, away: { ...m.away, nickname: "Testers", index: 19 } } as Matchup;
    checkGame(odd, kits(SILVER, SILVER), "unknown away team");
    expect(said.flatMap((s) => s.mock.calls)).toEqual([]);
    said.forEach((s) => s.mockRestore());
  });

  it("the App takes ready's teamColors, and with none every team takes its index", () => {
    const { hh, app } = gameApp(matchup(RED, RED));
    Object.assign(app, { client: { send: () => undefined }, render: () => undefined, frSend: () => undefined, readSave: () => undefined, storage: false });
    const read = (f: string): unknown => JSON.parse(readFileSync(join(REPO, f), "utf8"));
    const ready = (colors?: Readonly<Record<string, number>>): void => {
      const ui = uiDataOf(prepared(), read("data/ui/templates.json"), read("data/ui/motion.json"), colors);
      expect("teamColors" in ui).toBe(colors !== undefined);
      hh.call("onWorker", structuredClone({ t: "ready", ui, leagueSeed: 2026 }));
    };
    ready();
    expect(Object.keys(SPEC_COLORS).map((n) => slotOf(n, 14))).toEqual(Object.keys(SPEC_COLORS).map(() => 6));
    const { hh: g } = gameApp(matchup(RED, RED, [3, 13]));
    expect(g.call<Record<Team, TeamInk>>("inks", g.game["matchup"])).toEqual(matchupInk(4, 6));
    ready(SPEC_COLORS);
    expect(Object.keys(SPEC_COLORS).map((n) => slotOf(n, 14))).toEqual(Object.values(SPEC_COLORS));
  });
});
