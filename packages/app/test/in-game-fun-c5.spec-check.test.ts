// Spec checks for C5, the short last-play result, and the holds a commit gets (docs/specs/m2-in-game-fun.md:
// C5 FUN27 to FUN36, FUN11 as amended, FUN16's "lead 2026-12-13" line and the holds-table line under it),
// written by test-writer from the spec, not from the build. in-game-fun.spec-check.test.ts has the
// chunk's earlier criteria; resulttag.test.ts is the engineer's pure test of the same words.
//
// Criterion map:
//   FUN27 resultTag, with C5's fix            FUN28 shortResult's table
//   FUN29 S set (seeds 1 to 6): no names, no "#", no new number
//   FUN30 one block, same in both states      FUN31 .result-short's type (desktop and phone), from styles.css
//   FUN32 the phone line                      FUN33 the deeper views keep names
//   FUN34 live region                         FUN35 states
//   FUN36 one-column minimum height (the CSS part)
//   FUN11 S set: no plate draws "#", a number or a name; FUN16 and the holds table: replayMoment's hold
//   (stop chip 400 ms, 800 ms with a standout, FIRST DOWN alone 400 ms, halved at 2x, none at Skip or
//   reduced motion), the standout joining last.tl and the record, and rebuildRecord's pending path.
// Needs a browser or a person (not here): FUN37 (screenshots and measured heights), FUN38 (Joseph's
// playtest), FUN39 (a screen reader), FUN26 as amended ("which rating made the standout?"), and the
// pixel half of FUN36 (a wrapped result leaves the first call row where it was: that is layout).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Team, PlayEvent, GameEvent } from "../src/engine/types";
import type { SaveReplay } from "../src/engine/session";
import { uiDataOf } from "../src/engine/session";
import { Animator, type PlayOpts } from "../src/ui/animator";
import { drawFrame, type FieldInk, type FrameOpts, type View } from "../src/ui/field";
import * as layoutModule from "../src/ui/layout";
import { momentEnd, playMoment, standoutOf, type Moment, type MomentCtx } from "../src/ui/moments";
import { plateLayout, plateWords } from "../src/ui/plate";
import { resultTag, shortResult, type ResultCtx } from "../src/ui/resulttag";
import { nextText, playResultText } from "../src/ui/text";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, timeline, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { COLOR, FONT_DISPLAY, SWATCHES, TEAM_OUTLINE } from "../src/ui/tokens";
import { declaredValue, el, evalLength, fontSizePx, lengthPx, substitute, textScale, type El, type Env } from "./css-cascade";
import { appHarness, appLabels, FakeEl, installFakeDom } from "./fake-dom";
import { COMPLETE, FAIR_CATCH, FALSE_START, FIELD_GOAL_GOOD, FIELD_GOAL_MISS, FUMBLE_LOST, HOLDING_ON_RUN, INCOMPLETE, INTERCEPTION, KICKOFF_RETURN, KICKOFF_TOUCHBACK, KNEEL, PUNT_RETURNED, RUN, SACK, TOUCHDOWN, snap } from "./fixtures";
import { ctxOf, simGames, type SimGame } from "./sim-games";
import { prepared } from "./support";

const root = join(import.meta.dirname, "../../..");
const readJson = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const motion = parseMotion(readJson("data/ui/motion.json"));
const templates = parseTemplates(readJson("data/ui/templates.json"));
const personnel = readJson("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const why = readJson("data/engine/why.json") as { labels: Record<string, string> };
const rules = uiDataOf(prepared(), null, null).rules;
const mctx: MomentCtx = { teams: { home: { nickname: "Outriders" }, away: { nickname: "Cranes" } }, human: "home", endZoneYards: 10, penalties: rules.penalties, moments: motion.moments, regulationPeriods: 4 };
const rctx: ResultCtx = { ...mctx, labels: why.labels };
const tctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, motion, penalties: rules.penalties };
const build = (event: PlayEvent): Timeline => timeline({ event, runoffSeconds: 0 }, templates, tctx);

type Over = { before?: Partial<PlayEvent["before"]>; after?: Partial<PlayEvent["after"]>; play?: Record<string, unknown>; detail?: Record<string, unknown>; penalty?: PlayEvent["penalty"] };
const vary = (e: PlayEvent, o: Over): PlayEvent =>
  ({
    ...e,
    before: { ...e.before, ...o.before },
    after: { ...e.after, ...o.after },
    play: { ...e.play, ...o.play, ...(o.detail === undefined ? {} : { detail: { ...(e.play.detail ?? {}), ...o.detail } }) } as PlayEvent["play"],
    penalty: o.penalty === undefined ? e.penalty : o.penalty,
  }) as PlayEvent;
const short = (e: PlayEvent): string | null => shortResult(e, rctx);
/** A run from the 40 that gains `y`. */
const runFor = (y: number, after: Partial<PlayEvent["after"]> = {}): PlayEvent => vary(RUN, { play: { end: { spot: 40 + y, possession: "offense" } }, detail: { yards: y }, after: { spot: 40 + y, ...after } });
const sackFor = (y: number): PlayEvent => vary(SACK, { play: { end: { spot: 40 + y, possession: "offense" } }, detail: { yards: y }, after: { spot: 40 + y } });
const withStar = (e: PlayEvent, player: string, extra: Record<string, unknown> = {}): PlayEvent => ({ ...e, standout: { player, number: 22, name: "D. Okafor", ratingLabel: "Speed", rating: "speed", value: 94, kind: "breakawayRun", multiplier: 1.4, ...extra } }) as unknown as PlayEvent;

afterEach(() => {
  vi.restoreAllMocks();
});

// ================================================================ FUN27: resultTag, with C5's fix

describe("FUN27: resultTag returns line 1 and a note; the fix for a foul enforced after a play that stood", () => {
  // One fixture where the play stood (a 9 yard gain, an accepted succeeding-spot foul) and one where the foul takes the play away.
  const stood = vary(runFor(9), { play: { fouls: [{ penalty: "unnecessaryRoughnessDeadBall", by: "defense" }] }, penalty: { kind: "accept", foul: 0 } });
  const taken = vary(runFor(9), { play: { fouls: [{ penalty: "offensiveHolding", by: "offense", spot: 40 }] }, penalty: { kind: "accept", foul: 0 } });

  it("the play stood: line 1 is the play's own line and the note is 'Flag: {foul}'", () => {
    const t = resultTag(stood, rctx);
    expect(t?.line1).toBe("9 yard gain");
    expect(t?.note).toMatch(/^Flag: unnecessary roughness/);
  });

  it("the accepted foul takes the play away: line 1 is the flag, with no gain in it", () => {
    const t = resultTag(taken, rctx);
    expect(t?.line1).toMatch(/^Flag: .*holding/i);
    expect(t?.line1).not.toMatch(/\d/);
  });

  it("returns line1, note and bigPlay for a plain play; a note is null when there is none", () => {
    expect(resultTag(runFor(9), rctx)).toMatchObject({ line1: "9 yard gain", note: null });
    expect(resultTag(runFor(9), rctx)).toHaveProperty("bigPlay");
  });

  it("LR5: number agreement", () => {
    expect(resultTag(runFor(1), rctx)?.line1).toBe("1 yard gain");
    expect(resultTag(runFor(-1), rctx)?.line1).toBe("1 yard loss");
    expect(resultTag(sackFor(-1), rctx)?.line1).toBe("Sacked for a loss of 1 yard");
    expect(resultTag(sackFor(-2), rctx)?.line1).toBe("Sacked for a loss of 2 yards");
    expect(resultTag(vary(TOUCHDOWN, { play: { end: { spot: 100, possession: "offense" } }, detail: { yards: 1 } }), rctx)?.line1).toBe("1 yard touchdown");
  });

  it("LR6: a shape no row covers gives null, one console warning per shape, and no throw", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const odd = vary(FALSE_START, { penalty: { kind: "offset" } });
    expect(resultTag(odd, rctx)).toBeNull();
    expect(resultTag(odd, rctx)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("LR4: a line with no foul's name is at most 30 characters, with two-digit numbers", () => {
    for (const e of [sackFor(-10), runFor(-12), runFor(45), vary(TOUCHDOWN, { detail: { yards: 60 } }), vary(FIELD_GOAL_MISS, { detail: { class: "blocked" } })]) {
      expect((resultTag(e, rctx)?.line1 ?? "").length).toBeLessThanOrEqual(30);
    }
  });
});

// ================================================================ FUN28: shortResult's table

describe("FUN28: shortResult is '{Line 1}.' or '{Line 1}. {Note}.', one fixture per table example", () => {
  it("is built from resultTag exactly", () => {
    for (const e of [RUN, SACK, TOUCHDOWN, INCOMPLETE, HOLDING_ON_RUN, FIELD_GOAL_GOOD]) {
      const t = resultTag(e, rctx);
      expect(t).not.toBeNull();
      expect(short(e)).toBe(t?.note == null ? `${t?.line1}.` : `${t?.line1}. ${t?.note}.`);
    }
  });

  it.each([
    ["a gain", runFor(9), "9 yard gain."],
    ["one yard", runFor(1), "1 yard gain."],
    ["no gain", runFor(0), "No gain."],
    ["a loss", runFor(-3), "3 yard loss."],
    ["a completion", COMPLETE, "7 yard gain."],
    ["an offense score", TOUCHDOWN, "60 yard touchdown."],
    ["an incomplete pass", INCOMPLETE, "Incomplete pass."],
    ["a sack", SACK, "Sacked for a loss of 7 yards."],
    ["a sack for 1", sackFor(-1), "Sacked for a loss of 1 yard."],
    ["a sack for none", sackFor(0), "Sacked for no gain."],
    ["an interception", INTERCEPTION, "Intercepted."],
    ["a fumble lost", FUMBLE_LOST, "Fumble lost."],
    ["a fumble the offense kept", vary(RUN, { detail: { class: "fumble" } }), "4 yard gain. Fumble, offense recovers."],
    ["a punt, fair catch", FAIR_CATCH, "48 yard punt, fair catch."],
    ["a punt, returned", PUNT_RETURNED, "45 yard punt, 5 yard return."],
    ["a kickoff touchback", KICKOFF_TOUCHBACK, "Kickoff, touchback."],
    ["a kickoff returned", KICKOFF_RETURN, "Kickoff returned."],
    ["a field goal, good", FIELD_GOAL_GOOD, "47 yard field goal, good."],
    ["a field goal, no good", FIELD_GOAL_MISS, "55 yard field goal, no good."],
    ["a kneel", KNEEL, "Kneel-down."],
    ["a spike", vary(KNEEL, { play: { kind: "spike" } }), "Spike, clock stopped."],
    ["a flag that took the play away", HOLDING_ON_RUN, "Flag: holding."],
    ["a pre-snap foul", FALSE_START, "Flag: false start."],
    ["a declined flag", vary(runFor(12), { play: { fouls: [{ penalty: "defensiveHolding", by: "defense" }] }, penalty: { kind: "decline" } }), "12 yard gain. Flag declined."],
    ["offsetting fouls", vary(RUN, { play: { fouls: [{ penalty: "offensiveHolding", by: "offense" }, { penalty: "defensiveHolding", by: "defense" }] }, penalty: { kind: "offset" } }), "Offsetting fouls."],
    ["a flag that took a touchdown away", vary(HOLDING_ON_RUN, { play: { end: { spot: 100, possession: "offense" } } }), "Flag: holding. Touchdown doesn't count."],
    ["a succeeding-spot foul after a gain that stood (C5's fix)", vary(runFor(9), { play: { fouls: [{ penalty: "unnecessaryRoughnessDeadBall", by: "defense" }] }, penalty: { kind: "accept", foul: 0 } }), "9 yard gain. Flag: unnecessary roughness after the play."],
  ] as const)("%s", (_n, e, want) => {
    expect(short(e as PlayEvent)).toBe(want);
  });

  it("a turnover on downs, a safety and a pick or fumble returned for a score", () => {
    expect(short(vary(runFor(2), { before: { down: 4, distance: 3 }, after: { possession: "away", down: 1, distance: 10 } }))).toBe("2 yard gain. Turnover on downs.");
    expect(short(vary(RUN, { before: { spot: 2 }, play: { end: { spot: 0, possession: "offense" } }, detail: { yards: -2 }, after: { phase: "kickoff", safetyKick: true, score: { home: 7, away: 5 } } }))).toBe("2 yard loss. Safety.");
    expect(short(vary(INTERCEPTION, { after: { phase: "try", score: { home: 7, away: 9 } } }))).toBe("Intercepted. Touchdown.");
    expect(short(vary(FUMBLE_LOST, { after: { phase: "try", score: { home: 7, away: 9 } } }))).toBe("Fumble lost. Touchdown.");
  });

  it("extra point and two-point try", () => {
    const tryBefore = snap({ phase: "try", spot: 98, down: 0, distance: 0, score: { home: 13, away: 3 } });
    const xp = vary(FIELD_GOAL_GOOD, { play: { kind: "extraPoint", good: true }, before: tryBefore, after: { phase: "kickoff", score: { home: 14, away: 3 } } });
    expect(short(xp)).toBe("Extra point, good.");
    const two = vary(RUN, { play: { kind: "twoPoint", end: { spot: 99, possession: "offense" } }, before: tryBefore, after: { phase: "kickoff", score: { home: 13, away: 3 } } });
    expect(short(two)).toBe("Two-point try, no good.");
  });

  it("a shape no row covers is null (the caller falls back), never a guess", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(short(vary(FALSE_START, { penalty: { kind: "offset" } }))).toBeNull();
  });
});

// ================================================================ FUN29 and FUN11: the S set

beforeAll(() => installFakeDom(1280, 720));
const games: SimGame[] = simGames(6);
const labels = appLabels();

/** The play as a request shows it before it asks: the ruled play from the state before, nothing enforced (a pending play). */
const pendingOf = (e: PlayEvent): PlayEvent => ({ ...e, penalty: null, after: e.before }) as PlayEvent;

const namesIn = (g: SimGame): string[] => {
  const out = new Set<string>();
  for (const team of ["home", "away"] as Team[]) for (const p of g.matchup[team].pool.players) for (const w of p.name.split(/\s+/)) {
    const t = w.replace(/[.,]/g, "");
    if (t.length > 1) out.add(t);
  }
  return [...out];
};

describe("FUN29: no short result names a player or a team, or adds a number (seeds 1 to 6)", () => {
  it("over every play event, and every pending play shown before a prompt", { timeout: 120_000 }, () => {
    let checked = 0;
    let pending = 0;
    for (const g of games) {
      const c = ctxOf(g, labels);
      const rc: ResultCtx = { ...mctx, teams: g.matchup, human: g.human, labels };
      const names = namesIn(g);
      const nicks = [g.matchup.home.nickname, g.matchup.away.nickname];
      const forms: PlayEvent[] = [...g.plays];
      for (const e of g.plays) {
        if (e.penalty === null && e.play.kind !== "noPlay") continue;
        forms.push(pendingOf(e));
        pending++;
      }
      for (const e of forms) {
        const s = shortResult(e, rc);
        if (s === null) continue;
        checked++;
        const where = `seed ${g.seed}: ${JSON.stringify(s)}`;
        expect(s, where).not.toContain("#");
        for (const w of names) expect(new RegExp(`\\b${w}\\b`).test(s), `${where} has name ${w}`).toBe(false);
        for (const n of nicks) expect(s.includes(n), `${where} has nickname ${n}`).toBe(false);
        const full = playResultText(e, c);
        for (const run of s.match(/\d+/g) ?? []) expect(full, `${where}: ${run} not in "${full}"`).toMatch(new RegExp(`(^|\\D)${run}(\\D|$)`));
      }
    }
    expect(checked).toBeGreaterThan(300);
    expect(pending).toBeGreaterThan(0);
  });

  it("every ordinary play of the set has a short result (the table covers every play shape)", { timeout: 120_000 }, () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let none = 0;
    let total = 0;
    for (const g of games) {
      const rc: ResultCtx = { ...mctx, teams: g.matchup, human: g.human, labels };
      for (const e of g.plays) {
        total++;
        if (shortResult(e, rc) === null) none++;
      }
    }
    expect(total).toBeGreaterThan(300);
    expect(none, `${warn.mock.calls.length} warnings`).toBe(0);
  });
});

/** A canvas that only keeps the words it was asked to draw. */
function wordsCanvas(): { g: CanvasRenderingContext2D; words: string[] } {
  const words: string[] = [];
  const state: Record<string, unknown> = { font: "10px sans-serif", globalAlpha: 1, lineWidth: 1, letterSpacing: "0px" };
  const g = new Proxy(state, {
    get: (t, p: string) => {
      if (p === "measureText") return (s: string) => ({ width: s.length * 6 });
      if (p === "fillText") return (s: string) => void words.push(String(s));
      if (p === "createLinearGradient" || p === "createRadialGradient") return () => ({ addColorStop: () => undefined });
      if (p in t) return t[p];
      return () => undefined;
    },
    set: (t, p: string, v: unknown) => {
      t[p] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, words };
}
const INK: FieldInk = { O: { fill: "#C62F2F", ring: "#F5F7F2" }, X: { fill: "#3263D2", ring: "#F5F7F2" } } as FieldInk;

describe("FUN11: no plate draws '#', a jersey number or any part of a name, over every standout of seeds 1 to 6", () => {
  it("the words are 'STANDOUT' over the rating, whatever the player's name and number", { timeout: 120_000 }, () => {
    let stars = 0;
    for (const g of games) {
      const names = namesIn(g);
      for (const e of g.plays) {
        const star = standoutOf(e);
        if (star === null) continue;
        stars++;
        const w = plateWords(star);
        expect(w.block).toBe("STANDOUT");
        if (w.strip !== null) expect(w.strip).toMatch(/^[A-Z][a-z]+( [a-z]+)* \d+$/);
        for (const s of [w.block, w.strip ?? ""]) {
          expect(s).not.toContain("#");
          for (const n of names) expect(new RegExp(`\\b${n}\\b`).test(s), `${s} has ${n}`).toBe(false);
        }
        // The only digits are the rating's value, never the jersey number (unless they are the same digits).
        expect((w.strip ?? "").replace(/\D/g, "")).toBe(String(star.value).replace(/\D/g, ""));
      }
    }
    expect(stars).toBeGreaterThan(0);
  });

  it("drawn on the field: every drawn word of a standout frame is free of '#' and names; 'STANDOUT' appears when his mark does", { timeout: 120_000 }, () => {
    let drawn = 0;
    for (const g of games) {
      const names = namesIn(g);
      for (const e of g.plays) {
        if (standoutOf(e) === null) continue;
        let tl: Timeline;
        try {
          tl = build(e);
        } catch {
          continue;
        }
        const v: View = { s: 12, ox: 0, width: 700, columnWidth: 700, height: 900, cameraY: at(tl.ball, tl.total).y + 30, markPx: 14 };
        const { g: ctx, words } = wordsCanvas();
        const opts: FrameOpts = { numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 0.4, textScale: 1, ink: INK };
        drawFrame(ctx, v, tl, tl.total, opts);
        if (tl.standout === undefined) {
          expect(words.includes("STANDOUT")).toBe(false);
          continue;
        }
        drawn++;
        expect(words).toContain("STANDOUT");
        for (const t of words) {
          expect(t, `seed ${g.seed}`).not.toContain("#");
          for (const n of names) expect(new RegExp(`\\b${n}\\b`).test(t), `${t} has ${n}`).toBe(false);
        }
      }
    }
    expect(drawn).toBeGreaterThan(0);
  });

  it("plateLayout has one block line at every text scale and column width: no wrap path", () => {
    const m = (t: string, px: number): number => t.length * 0.5 * px;
    for (const ts of [1, 1.25, 1.5, 2]) {
      const l = plateLayout({ ratingLabel: "speed", value: 94 }, ts, m, m);
      expect(l.block).toBe("STANDOUT");
      expect(l.blockH).toBeLessThan(l.blockPx * 1.1 * 2);
      expect(l.w).toBeGreaterThanOrEqual(m("STANDOUT", l.blockPx));
    }
    // A narrow measurer (a tiny column) never makes the block wrap or the word shorten.
    expect(plateLayout({ ratingLabel: "speed", value: 94 }, 1, () => 5, () => 5).block).toBe("STANDOUT");
  });

  it("no rating label gives the block alone, with no strip", () => {
    expect(plateWords({ value: 94 })).toEqual({ block: "STANDOUT", strip: null });
    expect(plateLayout({ value: 94 }, 1, () => 40, () => 40).stripH).toBe(0);
  });
});

// ================================================================ the calling screen's block and the phone line (FUN30 to FUN35)

const game = games[1] as SimGame;
const lastPlays = (n: number): PlayEvent[] => game.plays.filter((e) => resultTag(e, { ...mctx, teams: game.matchup, human: game.human, labels }) !== null).slice(0, n);

function harness(g: SimGame = game, events?: GameEvent[]): ReturnType<typeof appHarness> {
  installFakeDom(1280, 720);
  return appHarness({ matchup: g.matchup, human: g.human, ...(events === undefined ? {} : { events }) });
}
const textOf = (e: FakeEl): string => e.textContent;
const chipsIn = (e: FakeEl): number => e.querySelectorAll(".team-chip").length;

describe("FUN30: the desktop Last play block, one form", () => {
  const h = harness();
  const plays = lastPlays(40);

  it("holds the 'Last play' label, the 'D Details' hint and one .result-short, and none of the old parts", () => {
    for (const ev of plays) {
      h.call("setPlayText", h.game, ev);
      h.game["before"] = [plays[0]];
      const b = h.call<FakeEl>("lastPlayBlock", h.game);
      expect(b.querySelectorAll(".result-short")).toHaveLength(1);
      expect(textOf(b)).toContain("Last play");
      expect(textOf(b)).toMatch(/D\s*Details/);
      expect(chipsIn(b)).toBe(0);
      expect(b.querySelectorAll(".event")).toEqual([]);
      expect(textOf(b)).not.toContain("Before that:");
      expect(textOf(b)).not.toContain("Standout");
    }
  });

  it("the same markup in state 1 and state 2, with or without event lines and earlier plays", () => {
    const ev = plays[3] as PlayEvent;
    h.call("setPlayText", h.game, ev);
    const render = (): string => {
      const b = h.call<FakeEl>("lastPlayBlock", h.game);
      return `${b.querySelectorAll("*").length}|${b.textContent}`;
    };
    h.game["before"] = [];
    h.game["eventLines"] = [];
    h.app["previewArmed"] = false;
    const one = render();
    h.app["previewArmed"] = true;
    h.game["before"] = [plays[0], plays[1]];
    h.game["eventLines"] = ["Timeout, Cranes."];
    expect(render()).toBe(one);
  });

  it("the compact form and its constant are gone", () => {
    expect(Object.keys(layoutModule).filter((k) => /COMPACT/i.test(k))).toEqual([]);
  });
});

// ---- FUN31: type, from the stylesheet

describe("FUN31: .result-short resolves to display 600, 22 px times the text scale, sentence case, chalk", () => {
  const env: Env = { width: 1280, height: 720 };
  const familyOf = (e: El, p: Env): string => substitute(e, declaredValue(e, "font-family", p) as string, p).replace(/[()]/g, "").replace(/\s+/g, " ").trim();
  /** The node's ancestry as the cascade's chain, under `html` carrying the text scale and any layout classes. */
  const chainOf = (node: FakeEl, htmlClasses: string[], pct: number, top: string[]): El => {
    const anc: FakeEl[] = [];
    for (let n: FakeEl | null = node; n !== null; n = n.parentElement) anc.unshift(n);
    let parent: El = el("html", htmlClasses, null, { ...textScale(pct), "--safe-top": "0px", "--safe-right": "0px", "--safe-bottom": "0px", "--safe-left": "0px" });
    parent = el("body", [], parent);
    for (const t of top) parent = el("div", t.split("."), parent);
    for (const f of anc) parent = el(f.tagName, f.classes, parent);
    return parent;
  };
  const h = harness();
  const ev = lastPlays(1)[0] as PlayEvent;
  h.call("setPlayText", h.game, ev);
  const desk = h.call<FakeEl>("lastPlayBlock", h.game).querySelector(".result-short") as FakeEl;
  const root = new FakeEl("section");
  root.append(h.call<FakeEl>("phoneLastPlay", h.game));
  const phone = root.querySelector(".result-short") as FakeEl;

  const cases: [string, FakeEl, string[], string[]][] = [
    ["desktop", desk, [], ["panel", "wide"]],
    ["phone", phone, ["layout-stacked"], []],
  ];
  for (const [name, node, htmlClasses, top] of cases) {
    it.each([
      [100, 22],
      [125, 27.5],
      [150, 33],
      [200, 44],
    ])(`${name}: at %i%% text the size is %d px`, (pct, px) => {
      const e = chainOf(node, htmlClasses, pct, top);
      expect(fontSizePx(e, env)).toBeCloseTo(px, 6);
    });

    it(`${name}: display face, weight 600, line height 1.1, sentence case, 0.02em, chalk`, () => {
      const e = chainOf(node, htmlClasses, 100, top);
      expect(familyOf(e, env)).toBe(FONT_DISPLAY.replace(/\s+/g, " ").trim());
      expect(declaredValue(e, "font-weight", env)).toBe("600");
      expect(Number(declaredValue(e, "line-height", env))).toBeCloseTo(1.1, 9);
      expect(declaredValue(e, "text-transform", env) ?? "none").toBe("none");
      expect(declaredValue(e, "letter-spacing", env)).toBe("0.02em");
      expect(substitute(e, declaredValue(e, "color", env) as string, env).replace(/[()]/g, "").toLowerCase()).toBe(COLOR.chalk.toLowerCase());
    });

    it(`${name}: textContent is sentence case (the caps are CSS)`, () => {
      const t = node.textContent;
      expect(t).toBe(shortResult(ev, { ...rctx, teams: game.matchup, human: game.human }));
      expect(t).not.toBe(t.toUpperCase());
      expect(t[0]).toBe((t[0] as string).toUpperCase());
    });
  }
});

// ---- FUN32: the phone line

describe("FUN32: the phone Last play line", () => {
  const h = harness();
  const plays = lastPlays(30);

  it("holds the label and one .result-short, with no why, no chip and no first-sentence form", () => {
    for (const ev of plays) {
      h.call("setPlayText", h.game, ev);
      h.game["why"] = "A WHY THAT MUST NOT SHOW.";
      const line = h.call<FakeEl>("phoneLastPlay", h.game);
      expect(line.querySelectorAll(".result-short")).toHaveLength(1);
      expect(line.querySelectorAll(".section-label").map(textOf)).toEqual(["Last play"]);
      expect(chipsIn(line)).toBe(0);
      expect(textOf(line)).not.toContain("WHY THAT");
      expect(textOf(line)).not.toContain("#");
      const want = shortResult(ev, { ...rctx, teams: game.matchup, human: game.human, labels }) as string;
      expect(line.querySelector(".result-short")?.textContent).toBe(want);
    }
  });

  it("its accessible name is 'Last play: {short result} Open details.'", () => {
    for (const ev of plays) {
      h.call("setPlayText", h.game, ev);
      const line = h.call<FakeEl>("phoneLastPlay", h.game);
      const want = shortResult(ev, { ...rctx, teams: game.matchup, human: game.human, labels }) as string;
      expect(line.getAttribute("aria-label")).toBe(`Last play: ${want} Open details.`);
    }
  });

  it("the line-hides step is still there: the stacked fit has a 'hidden' form and no why or first-sentence steps", () => {
    const css = readFileSync(join(root, "packages/app/src/styles.css"), "utf8");
    expect(css).toMatch(/\.phone-last\[data-form="hidden"\]/);
    const app = readFileSync(join(root, "packages/app/src/ui/app.ts"), "utf8");
    expect(app).not.toMatch(/data-form["']?:\s*["']why["']|"first"|data-form="first"/);
  });
});

// ---- FUN33: the deeper views keep names

describe("FUN33: D's sheet and the Last play sheet keep names; .team-chip appears only there", () => {
  const h = harness();
  const named = (() => {
    const ctx = ctxOf(game, labels);
    return game.plays.filter((e) => /#\d+ /.test(playResultText(e, ctx))).slice(0, 5);
  })();

  it("precondition: the sentence names players on these plays", () => {
    expect(named.length).toBeGreaterThan(0);
  });

  it("the full card: the sentence with team chips, the event lines, then 'Before that:' with its L hint", () => {
    const ctx = ctxOf(game, labels);
    const ev = named[0] as PlayEvent;
    h.call("setPlayText", h.game, ev);
    h.game["eventLines"] = [];
    h.game["before"] = [named[1] ?? ev];
    const card = h.call<FakeEl>("fullLastPlayCard", h.game);
    expect(card.querySelector(".result")?.textContent).toBe(playResultText(ev, ctx));
    expect(chipsIn(card)).toBeGreaterThan(0);
    const t = textOf(card);
    expect(t).toContain("Before that:");
    expect(t).toMatch(/L\s*Game log/);
    expect(t.indexOf("Before that:")).toBeGreaterThan(t.indexOf(playResultText(ev, ctx)));
  });

  it("the game log text is unchanged: it still prints the sentence's names", () => {
    const ctx = ctxOf(game, labels);
    for (const ev of named) expect(playResultText(ev, ctx)).toMatch(/#\d+ /);
  });

  it("no chip on the calling screen's block or the phone line, over many plays", () => {
    for (const ev of lastPlays(40)) {
      h.call("setPlayText", h.game, ev);
      expect(chipsIn(h.call<FakeEl>("lastPlayBlock", h.game))).toBe(0);
      expect(chipsIn(h.call<FakeEl>("phoneLastPlay", h.game))).toBe(0);
    }
  });

  it("desktop D's sheet opens with the full card, ahead of the details", () => {
    const ev = named[0] as PlayEvent;
    h.call("setPlayText", h.game, ev);
    h.game["before"] = [];
    h.app["layoutNow"] = layoutModule.layoutFor(1280, 720, templates.field);
    const body = h.call<FakeEl[]>("screenBody", { id: "details" });
    const first = body[0] as FakeEl;
    expect(first.getAttribute("aria-label")).toBe("Last play");
    expect(first.querySelector(".result")?.textContent).toBe(playResultText(ev, ctxOf(game, labels)));
    expect(chipsIn(first)).toBeGreaterThan(0);
    expect(first.querySelector(".result-short")).toBeNull();
  });
});

// ---- FUN34: the live region

describe("FUN34: the live region starts with the short result, then where things stand", () => {
  const h = harness();
  const live = (): string => (h.app["root"] as unknown as { live: FakeEl }).live.textContent;
  const sc = (e: PlayEvent): string => shortResult(e, { ...rctx, teams: game.matchup, human: game.human, labels }) as string;

  it("a committed play: short result, then nextText; not the sentence; calls and why follow", () => {
    const ctx = ctxOf(game, labels);
    for (const ev of lastPlays(25)) {
      h.game["eventLines"] = [];
      h.call("setPlayText", h.game, ev);
      const said = live();
      expect(said.startsWith(`${sc(ev)} ${nextText(ev.after, ctx)}`), said).toBe(true);
      expect(said).not.toContain(playResultText(ev, ctx));
      const why = h.game["why"] as string | null;
      if (why !== null) expect(said.indexOf(why)).toBeGreaterThan(said.indexOf(nextText(ev.after, ctx)));
    }
  });

  it("a pending play shown before a prompt: starts with the ruled play's short result", async () => {
    const ev = (game.plays.find((e) => e.penalty !== null) ?? game.plays.find((e) => e.penalty === null) ?? game.plays[0]) as PlayEvent;
    const pending = pendingOf(ev);
    Object.assign(h.app, { animate: () => Promise.resolve() });
    h.game["state"] = pending.before;
    h.game["shownPending"] = null;
    h.game["eventLines"] = [];
    await h.call<Promise<void>>("showPending", h.game, { play: pending.play, offenseCall: pending.offense, defenseCall: pending.defense });
    expect(live().startsWith(sc(pending))).toBe(true);
    expect(sc(pending)).not.toBe("");
  });
});

// ---- FUN35: the states

describe("FUN35: the states", () => {
  it("no play yet: 'No plays yet.' in a note, never a short result", () => {
    const h = harness();
    const b = h.call<FakeEl>("lastPlayBlock", h.game);
    expect(textOf(b)).toContain("No plays yet.");
    expect(b.querySelectorAll(".result-short")).toEqual([]);
    expect(b.querySelectorAll(".result-none")).toHaveLength(1);
    const p = h.call<FakeEl>("phoneLastPlay", h.game);
    expect(textOf(p)).toContain("No plays yet.");
  });

  it("'No plays yet.' sits in a slot one short line tall, in the note's soft color (the stylesheet)", () => {
    const css = readFileSync(join(root, "packages/app/src/styles.css"), "utf8");
    const rule = /\.result-none\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/color:\s*var\(--chalk-soft\)/);
    expect(rule).toMatch(/min-height:\s*calc\(22px \* 1\.1 \* var\(--text-scale\)\)/);
  });

  it("an unknown shape: a prompt to D (desktop) or a tap (phone), one warning per shape, the sentence in the live region", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const h = harness();
    const odd = vary(FALSE_START, { penalty: { kind: "offset" } });
    for (let i = 0; i < 3; i++) h.call("setPlayText", h.game, odd);
    expect(textOf(h.call<FakeEl>("lastPlayBlock", h.game))).toContain("Press D for this play's result.");
    expect(textOf(h.call<FakeEl>("phoneLastPlay", h.game))).toContain("Tap for this play's result.");
    const resultWarnings = warn.mock.calls.filter((c) => !String(c[0]).startsWith("No explanation"));
    expect(resultWarnings.length).toBe(1);
    const said = (h.app["root"] as unknown as { live: FakeEl }).live.textContent;
    expect(said.length).toBeGreaterThan(0);
    expect(h.game["cardResult"]).not.toBe("");
  });

  it("a resumed save shows the short result of its saved last play", () => {
    const events = game.events.slice(0, 60);
    const last = [...events].reverse().find((e): e is PlayEvent => e.t === "play") as PlayEvent;
    const h = harness(game, events);
    h.call("setPlayText", h.game, last);
    expect(h.call<FakeEl>("lastPlayBlock", h.game).querySelector(".result-short")?.textContent).toBe(shortResult(last, { ...rctx, teams: game.matchup, human: game.human, labels }));
  });

  it("after halftime the half's last play is still shown", () => {
    const h = harness();
    const ev = lastPlays(1)[0] as PlayEvent;
    h.call("setPlayText", h.game, ev);
    h.game["state"] = { ...ev.after, phase: "halftime" };
    expect(h.call<FakeEl>("lastPlayBlock", h.game).querySelector(".result-short")?.textContent).toBe(shortResult(ev, { ...rctx, teams: game.matchup, human: game.human, labels }));
  });
});

// ---- FUN36: the one-column minimum height (the stylesheet half)

describe("FUN36: the desktop one-column block's minimum height is the label row plus two short lines", () => {
  const env: Env = { width: 700, height: 900 };
  const h = harness();
  const report = h.call<FakeEl>("lastPlayBlock", h.game);
  const chain = (pct: number, panelClasses: string[]): El => {
    let p: El = el("html", [], null, textScale(pct));
    p = el("body", [], p);
    p = el("div", panelClasses, p);
    p = el("div", ["call-left"], p);
    p = el("section", ["ov-report"], p);
    return el("div", report.classes, p);
  };
  it("is at least two short-result lines at every text scale, and grows with the text scale", () => {
    let prev = 0;
    for (const pct of [100, 125, 150, 200]) {
      const min = lengthPx(chain(pct, ["panel"]), "min-height", env);
      expect(min, `${pct}%`).not.toBeNull();
      const line = 22 * 1.1 * (pct / 100);
      // The label row (at least 16 px at 100%) is on top of the two lines, and there is nothing like a third line.
      expect(min as number).toBeGreaterThanOrEqual(2 * line + 16 * (pct / 100));
      expect(min as number).toBeLessThan(2 * line + 60 * (pct / 100));
      expect(min as number).toBeGreaterThan(prev);
      prev = min as number;
    }
  });

  it("it is the one-column block's: a two-column (wide) panel sets none, because the board takes the space", () => {
    expect(lengthPx(chain(100, ["panel", "wide"]), "min-height", env) ?? 0).toBe(0);
  });

  it("the old four-line (type.result) minimum is gone", () => {
    const css = readFileSync(join(root, "packages/app/src/styles.css"), "utf8");
    expect(css).not.toMatch(/4 \* 24px|4 \* 1\.25|4lh/);
    expect(evalLength("2 * 22px * 1.1")).toBeCloseTo(48.4, 6);
  });
});

// ================================================================ FUN16 (lead 2026-12-13) and the holds table: replayMoment's hold

const G = globalThis as unknown as Record<string, unknown>;
let rafQ: ((now: number) => void)[] = [];

const DEF_INK = { fill: SWATCHES[2] as string, ring: TEAM_OUTLINE[2] as string };
const third = { before: snap({ down: 3, distance: 3, spot: 41 }), after: snap({ down: 4, distance: 2, spot: 42 }) };
const STOP_RUN = vary(RUN, { ...third, play: { end: { spot: 42, possession: "offense" } } });
const STAR = "H-RB1";

describe("a commit through replayMoment holds as the play does (stop 400 ms, standout 800 ms, FIRST DOWN 400 ms; halved at 2x)", () => {
  const saved = { window: G["window"], document: G["document"], raf: G["requestAnimationFrame"], caf: G["cancelAnimationFrame"] };
  beforeAll(() => {
    saved.window = G["window"];
    saved.document = G["document"];
    saved.raf = G["requestAnimationFrame"];
    saved.caf = G["cancelAnimationFrame"];
    G["window"] = { devicePixelRatio: 1 };
    G["document"] = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };
    G["requestAnimationFrame"] = (cb: (now: number) => void): number => rafQ.push(cb);
    G["cancelAnimationFrame"] = (): void => {
      rafQ = [];
    };
  });
  afterAll(() => {
    G["window"] = saved.window;
    G["document"] = saved.document;
    G["requestAnimationFrame"] = saved.raf;
    G["cancelAnimationFrame"] = saved.caf;
  });
  const lay = { s: 12, field: { left: 0, top: 0, width: 700, height: 900 }, column: { left: 0, top: 0, width: 700, height: 900 }, side: null, visibleYards: 60, markPx: 14, tooSmall: false } as unknown as ReturnType<ConstructorParameters<typeof Animator>[1]>;
  const scene = (t: Timeline): Parameters<Animator["play"]>[1] => ({ los: t.los, firstDown: t.firstDown, bottomName: "Outriders", topName: "Cranes", endZoneYards: 10 }) as Parameters<Animator["play"]>[1];

  /** An animator that has played `tl` (the last play is kept, as after a pending play's showing). */
  async function primed(tl: Timeline): Promise<Animator> {
    rafQ = [];
    const { g } = wordsCanvas();
    const canvas = { width: 0, height: 0, style: {}, getContext: () => g } as unknown as HTMLCanvasElement;
    const a = new Animator(canvas, () => lay, () => templates, () => ({ numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 0.4, textScale: 1, ink: INK }));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let done = false;
    void a.play(tl, scene(tl), { speed: "skip", reducedMotion: false, onClock: () => undefined } as unknown as PlayOpts).then(() => (done = true));
    for (let ms = 0; ms < 20000 && !done; ms += 10) await vi.advanceTimersByTimeAsync(10);
    vi.useRealTimers();
    expect(done, "the first showing resolves").toBe(true);
    return a;
  }

  /** Wall ms (to 8 ms) a replayMoment runs, and how often onMoment fired. */
  async function held(a: Animator, m: Moment, speed: "1x" | "2x" | "skip", reduced: boolean): Promise<{ ms: number; told: number }> {
    rafQ = [];
    let done = false;
    let told = 0;
    const still = speed === "skip" || reduced;
    if (still) vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const p = a.replayMoment({ moment: m, ink: DEF_INK }, { speed, reducedMotion: reduced, onMoment: () => void told++ });
    void p.then(() => (done = true));
    if (still) {
      let ms = 0;
      for (; ms < 5000 && !done; ms += 8) await vi.advanceTimersByTimeAsync(8);
      vi.useRealTimers();
      return { ms: done ? ms : Infinity, told };
    }
    const p0 = performance.now();
    let wall = 0;
    for (let i = 0; i < 2000 && !done; i++) {
      const cb = rafQ.shift();
      if (cb === undefined) break;
      wall += 8;
      cb(p0 + wall);
      await Promise.resolve();
    }
    await Promise.resolve();
    return { ms: done ? wall : Infinity, told };
  }

  const plain = RUN; // 2nd and 7, a 4 yard gain: nothing fires
  const stopMoment = playMoment(STOP_RUN, mctx);
  const starMoment = playMoment(withStar(plain, STAR), mctx);
  const starStopMoment = playMoment(withStar(STOP_RUN, STAR), mctx);
  const fdMoment = playMoment(COMPLETE, mctx);

  it("preconditions: the fixtures fire exactly the moments the cases need", () => {
    expect(stopMoment).toMatchObject({ stop: true, firstDown: false, banner: null, standout: null });
    expect(starMoment).toMatchObject({ stop: false, firstDown: false, banner: null });
    expect(starMoment.standout).not.toBeNull();
    expect(starStopMoment.stop).toBe(true);
    expect(starStopMoment.standout).not.toBeNull();
    expect(fdMoment).toMatchObject({ firstDown: true, stop: false, banner: null, standout: null });
  });

  const cases: [string, () => Moment, Timeline, number][] = [
    ["a stop chip", () => stopMoment, build(STOP_RUN), 400],
    ["a committed standout plate", () => starMoment, build(plain), 800],
    ["a stop chip and a plate", () => starStopMoment, build(STOP_RUN), 800],
    ["a FIRST DOWN chip alone", () => fdMoment, build(COMPLETE), 400],
  ];
  for (const [name, moment, tl, ms] of cases) {
    it(`${name} holds ${ms} ms at 1x and ${ms / 2} ms at 2x`, async () => {
      const m = moment();
      const one = await held(await primed(tl), m, "1x", false);
      expect(one.ms).toBeGreaterThanOrEqual(ms - 16);
      expect(one.ms).toBeLessThanOrEqual(ms + 16);
      expect(one.told).toBe(1);
      const two = await held(await primed(tl), m, "2x", false);
      expect(two.ms).toBeGreaterThanOrEqual(ms / 2 - 16);
      expect(two.ms).toBeLessThanOrEqual(ms / 2 + 16);
      expect(two.told).toBe(1);
    });
  }

  it("the hold is the same as the live play's own (momentEnd past liveEnd), for the same moment", () => {
    for (const [e, m] of [[STOP_RUN, stopMoment], [COMPLETE, fdMoment]] as const) {
      const tl = build(e);
      expect(momentEnd(tl, m) - tl.liveEnd, JSON.stringify(m)).toBe(400);
    }
    const tl = build(withStar(plain, STAR));
    expect(Math.max(momentEnd(tl, starMoment) - tl.liveEnd, 800)).toBe(800);
  });

  it("Skip and reduced motion add no hold for a chip or a plate (the end state, then done)", async () => {
    for (const [m, tl] of [[stopMoment, build(STOP_RUN)], [fdMoment, build(COMPLETE)], [starMoment, build(plain)]] as const) {
      for (const [speed, reduced] of [["skip", false], ["1x", true]] as const) {
        const r = await held(await primed(tl), m, speed, reduced);
        expect(r.ms, `${speed} ${reduced}`).toBeLessThanOrEqual(24);
        expect(r.told).toBe(1);
      }
    }
  });

  it("a moment that fires nothing returns at once and still tells the caller", async () => {
    const none: Moment = { banner: null, firstDown: false, bigPlay: null, stop: false, standout: null, minHoldMs: 0 };
    const r = await held(await primed(build(plain)), none, "1x", false);
    expect(r.ms).toBeLessThanOrEqual(8);
    expect(r.told).toBe(1);
  });

  it("the committed standout joins the drawing and the record (display only), and only when his mark is drawn", async () => {
    const tl = build(plain);
    expect(tl.standout).toBeUndefined();
    expect(tl.marks.some((mk) => mk.playerId === STAR)).toBe(true);
    const a = await primed(tl);
    expect(a.replayRecord()?.tl.standout).toBeUndefined();
    const before = { ball: tl.ball, marks: tl.marks, total: tl.total, liveEnd: tl.liveEnd, labels: tl.labels };
    const p = held(a, starMoment, "1x", false);
    // While it holds, the drawing the animator shows and the record both have the plate's player.
    await Promise.resolve();
    expect(a.shown()?.tl.standout?.player).toBe(STAR);
    await p;
    expect(a.replayRecord()?.tl.standout?.player).toBe(STAR);
    const now = a.replayRecord()?.tl as Timeline;
    expect({ ball: now.ball, marks: now.marks, total: now.total, liveEnd: now.liveEnd, labels: now.labels }).toEqual(before);

    // A standout whose mark isn't drawn adds nothing.
    const ghost: Moment = { ...starMoment, standout: { ...(starMoment.standout as object), player: "Z-NOBODY" } as Moment["standout"] };
    const b = await primed(build(plain));
    await held(b, ghost, "1x", false);
    expect(b.replayRecord()?.tl.standout).toBeUndefined();
    // And a stop chip alone never adds one.
    const c = await primed(build(STOP_RUN));
    await held(c, stopMoment, "1x", false);
    expect(c.replayRecord()?.tl.standout).toBeUndefined();
  });
});

// ================================================================ rebuildRecord's pending-standout path (app.ts)

describe("rebuildRecord: a resumed pending play's record carries the committed standout", () => {
  const picks = (() => {
    const out: { g: SimGame; ev: PlayEvent; events: GameEvent[] }[] = [];
    for (const g of games) {
      g.events.forEach((e, i) => {
        if (e.t === "play" && standoutOf(e) !== null) out.push({ g, ev: e, events: g.events.slice(0, i + 1) });
      });
    }
    return out;
  })();

  function rebuild(p: { g: SimGame; ev: PlayEvent; events: GameEvent[] }, pending: boolean, mutate?: (e: PlayEvent) => PlayEvent): Timeline | null {
    installFakeDom(1280, 720);
    const h = appHarness({ matchup: p.g.matchup, human: p.g.human });
    let rec: Timeline | null = null;
    Object.assign(h.app, { animator: { setRecord: (tl: Timeline) => void (rec = tl) } });
    const ev = mutate === undefined ? p.ev : mutate(p.ev);
    const events = p.events.map((e) => (e === p.ev ? ev : e));
    const hint: SaveReplay = { plays: events.filter((e) => e.t === "play").length, runoffSeconds: 0, ownStart: "lined", pending, ...(pending ? { clock: ev.before.clock } : {}) };
    h.call("rebuildRecord", h.game, ev, events, hint);
    return rec;
  }

  it("precondition: the set has standout plays", () => {
    expect(picks.length).toBeGreaterThan(0);
  });

  it("pending: the record's drawing has the plate's player; not pending: the same player (the event's own)", () => {
    let withMark = 0;
    for (const p of picks) {
      const star = standoutOf(p.ev);
      const live = rebuild(p, false);
      if (live === null || live.standout === undefined) continue;
      withMark++;
      const pend = rebuild(p, true);
      expect(pend, `seed ${p.g.seed}`).not.toBeNull();
      expect(pend?.standout?.player).toBe(star?.player);
      expect(pend?.standout?.value).toBe(star?.value);
    }
    expect(withMark).toBeGreaterThan(0);
  });

  it("adding it changes no key of the drawing: marks, ball and total are the pending drawing's own", () => {
    const p = picks.find((x) => rebuild(x, false)?.standout !== undefined) as (typeof picks)[number];
    const a = rebuild(p, true) as Timeline;
    const pendingOnly = rebuild(p, true, (e) => ({ ...e, standout: undefined }) as unknown as PlayEvent);
    expect(a.standout).toBeDefined();
    if (pendingOnly !== null) {
      expect(a.total).toBe(pendingOnly.total);
      expect(a.marks).toEqual(pendingOnly.marks);
      expect(a.ball).toEqual(pendingOnly.ball);
    }
  });

  it("a play with no standout gets none; a standout whose mark isn't drawn gets none", () => {
    const p = picks.find((x) => rebuild(x, true)?.standout !== undefined) as (typeof picks)[number];
    const plain = rebuild(p, true, (e) => {
      const { standout: _s, ...rest } = e as PlayEvent & { standout?: unknown };
      void _s;
      const play = { ...rest.play, detail: { ...(rest.play.detail as object), standout: undefined } };
      return { ...rest, play } as PlayEvent;
    });
    expect(plain?.standout).toBeUndefined();
    const ghost = rebuild(p, true, (e) => ({ ...e, standout: { ...(e.standout as object), player: "Z-NOBODY" } }) as unknown as PlayEvent);
    expect(ghost?.standout).toBeUndefined();
  });
});
