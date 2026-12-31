// The post-game win probability chart (docs/specs/m3-win-probability-chart.md; DESIGN.md "Win
// probability chart"), built against the fixture series in wp-fixtures.ts: the reply check, the
// numbers and words, the section's DOM in the fake DOM, and its hooks into the Final screen and the
// franchise box score. The engineer's own checks while building; test-writer writes the spec's.

import { beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SeasonResult, TeamId, WinProbabilitySeries, WpPoint } from "@clipboard-football/shared";
import { boxView, teamCell } from "../src/ui/seasonDom";
import { COLOR, SWATCHES, matchupInk } from "../src/ui/tokens";
import {
  biggestSwing,
  checkSeries,
  nearestIndex,
  newWpHold,
  pctLead,
  periodStarts,
  sideChanges,
  spreadLabels,
  wpCard,
  wpChart,
  wpKeyTarget,
  wpLoading,
  wpPercents,
  wpSectionFor,
  wpShapes,
  wpSummary,
  wpUnavailable,
  wpValueText,
  WP_WORDS,
  type WpGame,
} from "../src/ui/wpchart";
import { WP_WIRE, asWpQuickPush, wpFranchiseAnswer, wpReadRequest } from "../src/ui/wpWire";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";
import { BLOWOUT, CLOSE, FINAL, MALFORMED, NO_TEXT, OVERTIME, TIE, UNAVAILABLE_NO_MODEL, UNAVAILABLE_NOT_STORED } from "./wp-fixtures";

installFakeDom();

const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");

const ink = matchupInk(1, 2);
function gameOf(s: WinProbabilitySeries, you: "home" | "away" | null = "home"): WpGame {
  return {
    away: { nickname: "Lanterns", fill: ink.away.fill, ring: ink.away.ring, you: you === "away" },
    home: { nickname: "Herons", fill: ink.home.fill, ring: ink.home.ring, you: you === "home" },
    regulation: 4,
    score: FINAL(s),
    seed: s.seed,
  };
}
const ALL = [CLOSE, OVERTIME, BLOWOUT, TIE, NO_TEXT] as const;
const el = (x: unknown): FakeEl => x as FakeEl;
const texts = (root: FakeEl, cls: string): string[] => root.querySelectorAll(cls).map((e) => e.textContent);

describe("the fixtures are well formed (contract shape)", () => {
  it("about 150 points, indices 0..n, a start point, the last point terminal", () => {
    for (const s of ALL) {
      expect(s.points.length).toBeGreaterThan(130);
      expect(s.points.every((p, i) => p.index === i)).toBe(true);
      expect(checkSeries(s, { score: FINAL(s) }).ok).toBe(true);
    }
    expect(sideChanges(CLOSE.points)).toBeGreaterThan(0);
    expect(OVERTIME.points.some((p) => p.period === 5)).toBe(true);
    expect(TIE.points.at(-1)?.wp).toBe(500);
  });
});

describe("checkSeries (States, Unavailable): all or nothing", () => {
  it("refuses each malformed series", () => {
    for (const [name, s] of MALFORMED) {
      const c = checkSeries(s, { score: FINAL(CLOSE) });
      expect(c.ok, name).toBe(false);
      if (!c.ok) expect(c.why, name).toBe("other");
    }
  });
  it("an unavailable reply: notStored for a save from before the feature, notRecorded for a game whose series was never made, other for the rest and any unknown reason", () => {
    const why = (reason: string): string | undefined => {
      const c = checkSeries({ unavailable: reason }, { score: { home: 0, away: 0 } });
      return c.ok ? undefined : c.why;
    };
    expect(why("notStored")).toBe("notStored");
    for (const r of ["noModel", "noSeries", "buildSkipped", "notRecorded"]) expect(why(r), r).toBe("notRecorded");
    for (const r of ["unknownGame", "notPlayed", "noFranchise", "somethingNew", ""]) expect(why(r), r).toBe("other");
    expect(checkSeries(UNAVAILABLE_NO_MODEL, { score: { home: 0, away: 0 } })).toMatchObject({ ok: false, why: "notRecorded" });
  });
  it("a malformed reply never throws and is refused: not an object, no points array, a null point, a point missing a field or holding the wrong type", () => {
    const score = FINAL(CLOSE);
    const at = (i: number, p: unknown): unknown => ({ ...CLOSE, points: CLOSE.points.map((x, k) => (k === i ? p : x)) });
    const drop = (i: number, field: string): unknown => {
      const p: Record<string, unknown> = { ...(CLOSE.points[i] as WpPoint) };
      delete p[field];
      return at(i, p);
    };
    const set = (i: number, field: string, v: unknown): unknown => at(i, { ...(CLOSE.points[i] as WpPoint), [field]: v });
    const lastI = CLOSE.points.length - 1;
    const bad: [string, unknown][] = [
      ["null", null],
      ["a string", "series"],
      ["an array", []],
      ["points not an array", { ...CLOSE, points: { length: 3 } }],
      ["no points", { ...CLOSE, points: undefined }],
      ["a null point", at(30, null)],
      ["a null start point", at(0, null)],
      ["a null last point", at(lastI, null)],
      ["a point that is a number", at(30, 7)],
      ["a point with no score", drop(30, "score")],
      ["the last point with no score", drop(lastI, "score")],
      ["a score of null", set(30, "score", null)],
      ["a score with a string", set(30, "score", { home: "7", away: 0 })],
      ["a negative score", set(30, "score", { home: -7, away: 0 })],
      ["no index", drop(30, "index")],
      ["no wp", drop(30, "wp")],
      ["wp as a string", set(30, "wp", "512")],
      ["no kind", drop(30, "kind")],
      ["no period", drop(30, "period")],
      ["a period of 0", set(30, "period", 0)],
      ["a clock of NaN", set(30, "clock", Number.NaN)],
      ["no elapsed", drop(30, "elapsed")],
      ["possession null on a play", set(30, "possession", null)],
      ["possession on the start point", set(0, "possession", "home")],
      ["down 5", set(30, "down", 5)],
      ["down 0 on a play", set(30, "down", 0)],
      ["a distance as a string", set(30, "distance", "10")],
      ["a spot past 100", set(30, "spot", 140)],
      ["goalToGo as a number", set(30, "goalToGo", 1)],
      ["text as a number", set(30, "text", 42)],
    ];
    for (const [name, reply] of bad) {
      let c: ReturnType<typeof checkSeries> | undefined;
      expect(() => (c = checkSeries(reply, { score })), name).not.toThrow();
      expect(c?.ok, name).toBe(false);
      // null is "no reply yet" to wpSectionFor (Loading); checkSeries above still refuses it.
      if (reply === null) continue;
      const hold = newWpHold();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      let root: FakeEl | undefined;
      expect(() => (root = el(wpSectionFor(hold, `m:${name}`, reply as WinProbabilitySeries, gameOf(CLOSE)))), name).not.toThrow();
      warn.mockRestore();
      expect(root?.has("wp-state-unavailable"), name).toBe(true);
      expect(root?.textContent, name).toBe(`Win probability${WP_WORDS.unavailable}`);
      expect(hold.live, name).toBeNull();
    }
  });
  it("a point with no text passes (the storage fallback)", () => {
    const p: Record<string, unknown> = { ...(CLOSE.points[30] as WpPoint) };
    delete p["text"];
    expect(checkSeries({ ...CLOSE, points: CLOSE.points.map((x, k) => (k === 30 ? p : x)) }, { score: FINAL(CLOSE) }).ok).toBe(true);
  });
  it("a series that isn't this game's (another final score) is refused", () => {
    expect(checkSeries(CLOSE, { score: { home: 24, away: 20 } }).ok).toBe(false);
  });
});

describe("percentages (decision 9)", () => {
  it("every wp from 1 to 999 off the last point: add to 100, clamps at <1% and >99%, never 0 or 100", () => {
    for (let wp = 1; wp <= 999; wp++) {
      const p = wpPercents(wp, false);
      if (wp < 10) expect(p).toEqual({ home: "<1%", away: ">99%" });
      else if (wp > 990) expect(p).toEqual({ home: ">99%", away: "<1%" });
      else {
        const h = Number(p.home.slice(0, -1));
        expect(h + Number(p.away.slice(0, -1))).toBe(100);
        expect(h).toBeGreaterThanOrEqual(1);
        expect(h).toBeLessThanOrEqual(99);
      }
    }
    expect(wpPercents(625, false)).toEqual({ home: "63%", away: "37%" });
    expect(wpPercents(624, false)).toEqual({ home: "62%", away: "38%" });
  });
  it("the last point: 100 and 0 for a win, 50 and 50 for a tie", () => {
    expect(wpPercents(1000, true)).toEqual({ home: "100%", away: "0%" });
    expect(wpPercents(0, true)).toEqual({ home: "0%", away: "100%" });
    expect(wpPercents(500, true)).toEqual({ home: "50%", away: "50%" });
  });
});

describe("selection and the x axis (decisions 4, 6, 11)", () => {
  it("biggest swing: the largest |wp[i] - wp[i-1]|, the later on a tie; the last point only when the score changed on it", () => {
    // `scores`: the home score after each point (away stays 0), so a change on the last point is a walk-off score.
    const pts = (wps: number[], scores?: number[]): WpPoint[] => wps.map((wp, i) => ({ ...(CLOSE.points[Math.min(i, 1)] as WpPoint), index: i, kind: i === 0 ? "start" : "play", wp, score: { home: scores?.[i] ?? 0, away: 0 } }));
    expect(biggestSwing(pts([500, 600, 500, 600]))).toBe(2);
    expect(biggestSwing(pts([500, 520, 900, 910, 1000]))).toBe(2);
    // A clock-out last play (no score change) is never the swing, however large its jump.
    expect(biggestSwing(pts([500, 510, 520, 1000]))).toBe(2);
    expect(biggestSwing(pts([500, 700, 801, 0]))).toBe(1);
    expect(biggestSwing(pts([500, 600, 801, 0]))).toBe(2);
    // A walk-off score on the last play is a candidate and wins when it is the largest.
    expect(biggestSwing(pts([500, 700, 401, 1000], [0, 0, 0, 3]))).toBe(3);
    expect(biggestSwing(pts([500, 900, 870, 1000], [0, 7, 7, 10]))).toBe(1);
    // A start and a last point only: the last point.
    expect(biggestSwing(pts([500, 1000]))).toBe(1);
  });
  it("the fixtures: a clock-out end never opens the chart or leads the summary's swings; the overtime walk-off field goal is a candidate", () => {
    for (const s of [CLOSE, BLOWOUT, TIE, NO_TEXT]) {
      const last = s.points.length - 1;
      expect((s.points[last] as WpPoint).score).toEqual((s.points[last - 1] as WpPoint).score);
      expect(biggestSwing(s.points)).toBeLessThan(last);
      const hold = newWpHold();
      wpSectionFor(hold, "s", s, gameOf(s));
      expect(hold.live?.sel).toBeLessThan(last);
      const swings = wpSummary(s, gameOf(s)).split("Biggest swings: ")[1] ?? "";
      const p = s.points[last] as WpPoint;
      expect(swings).not.toContain(`${p.period === 5 ? "OT" : ["", "1st", "2nd", "3rd", "4th"][p.period]} ${Math.floor(p.clock / 60)}:${String(p.clock % 60).padStart(2, "0")},`);
    }
    const ot = OVERTIME.points;
    const last = ot.length - 1;
    expect(ot[last]?.score.home).not.toBe(ot[last - 1]?.score.home);
    const d = (i: number): number => Math.abs((ot[i] as WpPoint).wp - (ot[i - 1] as WpPoint).wp);
    expect(d(last)).toBe(Math.max(...ot.map((_, i) => (i === 0 ? -1 : d(i)))));
    expect(biggestSwing(ot)).toBe(last);
  });
  it("period dividers sit at each period's first snap; x is index / last", () => {
    const starts = periodStarts(OVERTIME.points);
    expect(starts.map((s) => s.period)).toEqual([1, 2, 3, 4, 5]);
    for (const s of starts) expect((OVERTIME.points[s.first] as WpPoint).period).toBe(s.period);
    for (const s of starts.slice(1)) expect((OVERTIME.points[s.first - 1] as WpPoint).period).toBe(s.period - 1);
    const chart = wpChart(OVERTIME, gameOf(OVERTIME), 0, () => undefined);
    const last = OVERTIME.points.length - 1;
    const divs = el(chart.el).querySelectorAll(".wp-divider").map((d) => Number(d.getAttribute("x1")));
    expect(divs).toEqual(starts.slice(1).map((s) => (s.first / last) * 1000));
    expect(texts(el(chart.el), ".wp-period")).toEqual(["1st", "2nd", "3rd", "4th", "OT"]);
    expect(nearestIndex(0.5, 150)).toBe(75);
    expect(nearestIndex(-1, 150)).toBe(0);
    expect(nearestIndex(2, 150)).toBe(150);
  });
  it("keys: Left Right step, Home End, Page Up and Down by period's first snap, Up Down only focused", () => {
    const pts = CLOSE.points;
    const starts = periodStarts(pts);
    const q3 = (starts[2] as { first: number }).first;
    const q4 = (starts[3] as { first: number }).first;
    expect(wpKeyTarget("ArrowRight", 10, pts, false)).toBe(11);
    expect(wpKeyTarget("ArrowLeft", 0, pts, false)).toBe(0);
    expect(wpKeyTarget("ArrowRight", 150, pts, false)).toBe(150);
    expect(wpKeyTarget("Home", 80, pts, false)).toBe(0);
    expect(wpKeyTarget("End", 80, pts, false)).toBe(150);
    expect(wpKeyTarget("PageDown", q3 + 3, pts, false)).toBe(q4);
    expect(wpKeyTarget("PageUp", q4 + 3, pts, false)).toBe(q3);
    expect(wpKeyTarget("PageDown", q4 + 3, pts, false)).toBe(150);
    expect(wpKeyTarget("ArrowUp", 10, pts, false)).toBeNull();
    expect(wpKeyTarget("ArrowUp", 10, pts, true)).toBe(11);
    expect(wpKeyTarget("ArrowDown", 10, pts, true)).toBe(9);
    expect(wpKeyTarget("Enter", 10, pts, true)).toBeNull();
  });
  it("period labels push apart to 4 px and stay inside the row; none hides", () => {
    const l = spreadLabels([10, 100, 290, 296], [20, 20, 20, 20], 300);
    expect(l[0]).toBe(0);
    expect((l[3] as number) + 20).toBeLessThanOrEqual(300);
    expect((l[3] as number) - ((l[2] as number) + 20)).toBeGreaterThanOrEqual(4);
  });
});

describe("words (Words, WPC7, WPC14)", () => {
  const g = gameOf(CLOSE);
  it("the start point", () => {
    const c = wpCard(CLOSE, 0, g, biggestSwing(CLOSE.points));
    expect(c.label).toBe("Kickoff");
    expect(c.when).toBe("1ST 15:00");
    expect(c.situation).toBe("KICKOFF");
    expect(c.offense).toBeNull();
    expect(c.score).toEqual(["LANTERNS 0", "HERONS 0"]);
    expect(c.chance).toBe("Chance to win at kickoff: Herons 56%, Lanterns 44%.");
    expect(c.play).toBeNull();
  });
  it("a play: situation before the snap, score and chance after", () => {
    const i = 20;
    const p = CLOSE.points[i] as WpPoint;
    const c = wpCard(CLOSE, i, g, -1);
    expect(c.label).toBe("Play 20 of 150");
    expect(c.score).toEqual([`LANTERNS ${p.score.away}`, `HERONS ${p.score.home}`]);
    const off = p.possession === "home" ? "HERONS" : "LANTERNS";
    expect(c.situation.startsWith(`${off}: `)).toBe(true);
    expect(c.play).toBe(p.text);
    const rose = p.wp < (CLOSE.points[i - 1] as WpPoint).wp ? "Lanterns" : "Herons";
    expect(c.chance).toMatch(new RegExp(`^Chance to win, ${rose}: \\d+% before this play, \\d+% after\\.$`));
  });
  it("spots: in the offense's half by its nickname, past 50 by the defense's; goal to go", () => {
    const base = CLOSE.points[10] as WpPoint;
    const s = (p: Partial<WpPoint>): WinProbabilitySeries => ({ ...CLOSE, points: CLOSE.points.map((x, i) => (i === 10 ? { ...base, ...p } : x)) });
    expect(wpCard(s({ possession: "home", down: 1, distance: 10, spot: 39, goalToGo: false }), 10, g, -1).situation).toBe("HERONS: 1ST & 10 AT HERONS 39");
    expect(wpCard(s({ possession: "home", down: 3, distance: 4, spot: 61, goalToGo: false }), 10, g, -1).situation).toBe("HERONS: 3RD & 4 AT LANTERNS 39");
    expect(wpCard(s({ possession: "away", down: 2, distance: 7, spot: 50, goalToGo: false }), 10, g, -1).situation).toBe("LANTERNS: 2ND & 7 AT 50");
    expect(wpCard(s({ possession: "away", down: 1, distance: 4, spot: 96, goalToGo: true }), 10, g, -1).situation).toBe("LANTERNS: 1ST & GOAL AT HERONS 4");
  });
  it("overtime point and the last point", () => {
    const og = gameOf(OVERTIME);
    const ot = OVERTIME.points.findIndex((p) => p.period === 5);
    expect(wpCard(OVERTIME, ot, og, -1).when.startsWith("OT ")).toBe(true);
    const last = OVERTIME.points.length - 1;
    const c = wpCard(OVERTIME, last, og, -1);
    expect(c.label).toBe(`Play ${last} of ${last}, last play`);
    expect(c.chance).toMatch(/^Chance to win, Herons: \d+% before this play\. Herons win\.$/);
    expect(wpCard(TIE, TIE.points.length - 1, gameOf(TIE), -1).chance).toMatch(/ Tie\.$/);
    const swing = biggestSwing(CLOSE.points);
    expect(wpCard(CLOSE, swing, g, swing).label).toContain(", biggest swing");
  });
  it("no play text: the card has no play line", () => {
    const i = NO_TEXT.points.findIndex((p, k) => k > 0 && p.text === "");
    expect(wpCard(NO_TEXT, i, gameOf(NO_TEXT), -1).play).toBeNull();
  });
  it("aria-valuetext and the hidden summary", () => {
    expect(wpValueText(CLOSE, 0, g)).toBe("Kickoff. Herons 56%, Lanterns 44%.");
    expect(wpValueText(CLOSE, 87, g)).toMatch(/^Play 87 of 150\. (1st|2nd|3rd|4th) \d+:\d\d\. Herons \d+%, Lanterns \d+%\.$/);
    const sum = wpSummary(CLOSE, g);
    expect(sum.startsWith("Herons win 24 to 17. At kickoff, Herons 56%.")).toBe(true);
    expect(sum).toContain(`changed sides ${sideChanges(CLOSE.points)} times`);
    expect(sum).toMatch(/Biggest swings: [^;]+; [^;]+; [^;]+\.$/);
  });
});

describe("the section's DOM (Layout, Accessibility, Look)", () => {
  it("ready: heading, home row above, the slider, away row below, the card on the biggest swing", () => {
    const hold = newWpHold();
    const g = gameOf(CLOSE, "away");
    const root = el(wpSectionFor(hold, "q:1", CLOSE, g));
    expect(root.querySelector(".wp-heading")?.textContent).toBe("Win probability");
    const rows = root.querySelectorAll(".wp-row");
    expect(rows[0]?.has("wp-home")).toBe(true);
    expect(rows[0]?.textContent).toContain("Herons");
    expect(rows[1]?.textContent).toContain("Lanterns");
    expect(rows[1]?.querySelector(".you")?.textContent).toBe("You");
    const plot = root.querySelector(".wp-plot") as FakeEl;
    const swing = biggestSwing(CLOSE.points);
    expect([plot.getAttribute("role"), plot.getAttribute("tabindex"), plot.getAttribute("aria-valuemin"), plot.getAttribute("aria-valuemax"), plot.getAttribute("aria-valuenow")]).toEqual(["slider", "0", "0", "150", String(swing)]);
    expect(root.querySelector(".wp-label")?.textContent).toContain("biggest swing");
    const sumId = plot.getAttribute("aria-describedby") as string;
    expect(root.all().find((e) => e.getAttribute("id") === sumId)?.textContent).toBe(wpSummary(CLOSE, g));
  });
  it("selection in place: guide and bar move, the percentages and card follow, the step buttons go off at the ends", () => {
    const hold = newWpHold();
    const root = el(wpSectionFor(hold, "q:1", CLOSE, gameOf(CLOSE)));
    const live = hold.live as NonNullable<typeof hold.live>;
    live.select(0);
    const steps = root.querySelectorAll(".wp-step");
    expect(steps[0]?.getAttribute("aria-disabled")).toBe("true");
    expect(steps[0]?.getAttribute("aria-label")).toBe("Previous play, off: first play");
    expect(root.querySelector(".wp-label")?.textContent).toBe("Kickoff");
    expect(texts(root, ".wp-pct")).toEqual(["56%", "44%"]);
    steps[1]?.fire("click");
    expect(live.sel).toBe(1);
    expect(el(root.querySelector(".wp-guide")).style["left"]).toBe(`${(1 / 150) * 100}%`);
    live.select(150);
    expect(steps[1]?.getAttribute("aria-label")).toBe("Next play, off: last play");
    steps[1]?.fire("click");
    expect(live.sel).toBe(150);
    expect(texts(root, ".wp-pct")).toEqual(["100%", "0%"]);
    expect(hold.sel?.index).toBe(150);
  });
  it("pointer: a press selects the nearest point; a move with no press (hover) changes nothing", () => {
    const hold = newWpHold();
    const root = el(wpSectionFor(hold, "q:1", CLOSE, gameOf(CLOSE)));
    const live = hold.live as NonNullable<typeof hold.live>;
    const plot = root.querySelector(".wp-plot") as FakeEl;
    plot.rect = { left: 100, top: 0, width: 300, height: 135, right: 400, bottom: 135 };
    const before = live.sel;
    plot.fire("pointermove", { pointerId: 1, clientX: 250, pointerType: "mouse", button: 0 });
    expect(live.sel).toBe(before);
    plot.fire("pointerdown", { pointerId: 1, clientX: 250, pointerType: "touch", button: 0 });
    expect(live.sel).toBe(75);
    plot.fire("pointermove", { pointerId: 1, clientX: 400, pointerType: "touch" });
    expect(live.sel).toBe(150);
    plot.fire("pointerup", { pointerId: 1 });
    plot.fire("pointermove", { pointerId: 1, clientX: 100, pointerType: "touch" });
    expect(live.sel).toBe(150);
  });
  it("the selection is kept by game across rebuilds; another game opens on its own biggest swing", () => {
    const hold = newWpHold();
    wpSectionFor(hold, "q:1", CLOSE, gameOf(CLOSE));
    hold.live?.select(12);
    wpSectionFor(hold, "q:1", CLOSE, gameOf(CLOSE));
    expect(hold.live?.sel).toBe(12);
    wpSectionFor(hold, "fr:w1-g2", BLOWOUT, gameOf(BLOWOUT));
    expect(hold.live?.sel).toBe(biggestSwing(BLOWOUT.points));
  });
  it("blowout: >99% and <1% before the end; the line and the bar stay inside the plot", () => {
    const hold = newWpHold();
    const root = el(wpSectionFor(hold, "q:1", BLOWOUT, gameOf(BLOWOUT)));
    hold.live?.select(BLOWOUT.points.length - 2);
    expect(texts(root, ".wp-pct")).toEqual(["<1%", ">99%"]);
    const top = Number(el(root.querySelector(".wp-bar")).style["top"]?.replace("%", ""));
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top).toBeLessThanOrEqual(100);
  });
  it("the trailing side's readout dims by the percentages shown: both chalk wherever they read 50% and 50% (wp 495 to 504)", () => {
    for (let wp = 480; wp <= 520; wp++) {
      const s: WinProbabilitySeries = { ...CLOSE, points: CLOSE.points.map((p, i) => (i === 10 ? { ...p, wp } : p)) };
      const hold = newWpHold();
      const root = el(wpSectionFor(hold, `t:${wp}`, s, gameOf(s)));
      hold.live?.select(10);
      const [h, a] = root.querySelectorAll(".wp-pct");
      const pc = wpPercents(wp, false);
      expect([h?.textContent, a?.textContent]).toEqual([pc.home, pc.away]);
      if (pc.home === pc.away) expect([h?.has("trail"), a?.has("trail")], `wp ${wp}`).toEqual([false, false]);
      else expect([h?.has("trail"), a?.has("trail")], `wp ${wp}`).toEqual(pc.home < pc.away ? [true, false] : [false, true]);
    }
    expect(pctLead({ home: "<1%", away: ">99%" })).toBe("away");
    expect(pctLead({ home: "100%", away: "0%" })).toBe("home");
    expect(pctLead({ home: "50%", away: "50%" })).toBeNull();
  });
  it("loading: the rows read '-', the plot box with gridlines and the note, no line", () => {
    const root = el(wpLoading(gameOf(CLOSE)));
    expect(texts(root, ".wp-pct")).toEqual(["-", "-"]);
    expect(root.querySelector(".wp-loading")?.textContent).toBe(WP_WORDS.loading);
    expect(root.querySelectorAll(".wp-line")).toHaveLength(0);
    expect(root.querySelectorAll(".wp-grid").length).toBeGreaterThan(0);
    expect(root.querySelectorAll(".wp-card")).toHaveLength(1);
  });
  it("unavailable: the heading and one line, no plot; a refused series warns once with the seed and asks for nothing", () => {
    expect(el(wpUnavailable("notStored")).textContent).toBe(`Win probability${WP_WORDS.notStored}`);
    expect(el(wpUnavailable("notRecorded")).textContent).toBe("Win probabilityWin probability wasn't recorded for this game.");
    expect(el(wpUnavailable("other")).textContent).toBe(`Win probability${WP_WORDS.unavailable}`);
    expect(el(wpSectionFor(newWpHold(), "nm", UNAVAILABLE_NO_MODEL, gameOf(CLOSE))).textContent).toContain(WP_WORDS.notRecorded);
    expect(el(wpSectionFor(newWpHold(), "uk", { unavailable: "brandNewReason" } as unknown as WinProbabilitySeries, gameOf(CLOSE))).textContent).toContain(WP_WORDS.unavailable);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const hold = newWpHold();
    for (const [, s] of MALFORMED) {
      const root = el(wpSectionFor(hold, `q:${s.points.length}`, s, gameOf(CLOSE)));
      expect(root.querySelectorAll(".wp-plot")).toHaveLength(0);
      expect(root.textContent).toContain(WP_WORDS.unavailable);
    }
    wpSectionFor(hold, "x", MALFORMED[0]?.[1] as WinProbabilitySeries, gameOf(CLOSE));
    wpSectionFor(hold, "x", MALFORMED[0]?.[1] as WinProbabilitySeries, gameOf(CLOSE));
    expect(warn.mock.calls.filter((c) => String(c[0]).includes("seed 4242")).length).toBeGreaterThan(0);
    const before = warn.mock.calls.length;
    wpSectionFor(hold, "x", MALFORMED[0]?.[1] as WinProbabilitySeries, gameOf(CLOSE));
    expect(warn.mock.calls.length).toBe(before);
    warn.mockRestore();
  });
  it("no play text: the play line is hidden and the card keeps its other lines", () => {
    const hold = newWpHold();
    const root = el(wpSectionFor(hold, "q:1", NO_TEXT, gameOf(NO_TEXT)));
    const i = NO_TEXT.points.findIndex((p, k) => k > 0 && p.text === "");
    hold.live?.select(i);
    expect(el(root.querySelector(".wp-play")).hidden).toBe(true);
    expect(root.querySelector(".wp-chance")?.textContent).not.toBe("");
    hold.live?.select(i + 1);
    expect(el(root.querySelector(".wp-play")).hidden).toBe(false);
  });
});

describe("Look (DESIGN.md Win probability chart, WPC11)", () => {
  it("both areas are color.wpArea on every matchup; no team color anywhere in the plot", () => {
    expect(COLOR.wpArea).toBe("rgba(245, 242, 232, 0.10)");
    expect(css).toMatch(/\.wp-area \{\s*fill: var\(--wp-area\);/);
    for (let a = 0; a < 8; a++)
      for (let b = 0; b < 8; b++) {
        const m = matchupInk(a, b);
        const g: WpGame = { ...gameOf(CLOSE), away: { ...gameOf(CLOSE).away, fill: m.away.fill, ring: m.away.ring }, home: { ...gameOf(CLOSE).home, fill: m.home.fill, ring: m.home.ring } };
        const root = el(wpChart(CLOSE, g, 1, () => undefined).el);
        const plot = root.querySelector(".wp-plot") as FakeEl;
        const inPlot = [plot, ...plot.all()];
        for (const e of inPlot) for (const [, v] of e.attrs) for (const sw of SWATCHES) expect(v.toUpperCase()).not.toContain(sw.toUpperCase());
        expect(inPlot.filter((e) => e.has("wp-area")).every((e) => e.getAttribute("fill") === null && Object.keys(e.style).filter((k) => k !== "setProperty").length === 0)).toBe(true);
      }
  });
  it("paint order: area, gridlines and dividers, the line; then the guide under the bar", () => {
    const root = el(wpChart(OVERTIME, gameOf(OVERTIME), 3, () => undefined).el);
    const svg = root.querySelector(".wp-svg") as FakeEl;
    const order = svg.elements.map((e) => (e.has("wp-area") ? "area" : e.has("wp-grid") ? "grid" : e.has("wp-line") ? "line" : "?"));
    const firstGrid = order.indexOf("grid");
    expect(order.slice(0, firstGrid).every((x) => x === "area")).toBe(true);
    expect(order.at(-1)).toBe("line");
    expect(order.filter((x) => x === "?")).toEqual([]);
    expect(css).toMatch(/\.wp-guide \{[^}]*z-index: 1;/);
    expect(css).toMatch(/\.wp-bar \{[^}]*z-index: 2;/);
  });
  it("the focus ring (2 px at offset 2 px) clears the period labels and the 100 / 50 / 100 labels", () => {
    expect(css).toMatch(/\n:focus-visible \{\s*outline: 2px solid var\(--chalk\);\s*outline-offset: 2px;/);
    const gap = (re: RegExp): number => Number(re.exec(css)?.[1]);
    expect(gap(/\.wp-plot-wrap \{[^}]*column-gap: (\d+)px;/)).toBeGreaterThan(4);
    expect(gap(/\n\.wp-periods \{[^}]*margin-top: (\d+)px;/)).toBeGreaterThan(4);
  });
  it("the playhead's z-indexes stay inside the plot: it is its own stacking context, so pinned rows and the legend cover it", () => {
    const rule = /\n\.wp-plot \{[^}]*\}/.exec(css)?.[0] ?? "";
    expect(rule).toContain("isolation: isolate;");
    expect(rule).not.toContain("z-index");
    const plot = el(el(wpChart(CLOSE, gameOf(CLOSE), 10, () => undefined).el).querySelector(".wp-plot"));
    expect(plot.querySelectorAll(".wp-guide")).toHaveLength(1);
    expect(plot.querySelectorAll(".wp-bar")).toHaveLength(1);
  });
  it("the label between the step buttons has a held width, so the next button doesn't move as the label changes", () => {
    const rule = /\n\.wp-label \{[^}]*\}/.exec(css)?.[0] ?? "";
    expect(rule).toMatch(/flex: 0 1 \d+em;/);
    const row = el(el(wpChart(CLOSE, gameOf(CLOSE), 10, () => undefined).el).querySelector(".wp-label-row"));
    expect(row.elements.map((e) => (e.getAttribute("class") ?? "").split(" ")[0])).toEqual(["wp-step", "wp-label", "wp-step"]);
  });
  it("the possession dot is one unit with its team's situation, so a wrap never leaves it behind", () => {
    const root = el(wpChart(CLOSE, gameOf(CLOSE), 10, () => undefined).el);
    const who = el(root.querySelector(".wp-who"));
    expect(who.elements).toHaveLength(2);
    expect(who.elements[0]?.has("wp-glyph")).toBe(true);
    expect(who.elements[1]?.has("wp-situation")).toBe(true);
    expect(css).toMatch(/\.wp-who \{\s*display: flex;/); // no flex-wrap
    expect(/\.wp-who \{[^}]*\}/.exec(css)?.[0]).not.toContain("wrap");
  });
  it("touch mode hides the key hints and shows the touch line, by the app's own .input-touch class", () => {
    const root = el(wpChart(CLOSE, gameOf(CLOSE), 10, () => undefined).el);
    expect(root.querySelector(".wp-keys-keys")?.textContent).toContain("Left Right");
    expect(css).toMatch(/html\.input-touch \.wp-keys-keys,\s*html:not\(\.input-touch\) \.wp-keys-touch \{\s*visibility: hidden;/);
    const hh = appHarness({ matchup: simGame(1, "home").matchup, human: "home", events: [] });
    const html = new FakeEl("html");
    (document as unknown as Record<string, unknown>)["documentElement"] = html;
    hh.app["inputMode"] = "keys";
    hh.call("noteInput", { type: "pointerdown", pointerType: "touch" });
    expect(html.has("input-touch")).toBe(true);
  });
  it("the two areas never overlap: above stays on or over the 50 line, below on or under it", () => {
    for (const s of ALL) {
      const { above, below } = wpShapes(s.points);
      const ys = (d: string): number[] => [...d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => Number(m[2]));
      expect(ys(above).every((y) => y <= 500)).toBe(true);
      expect(ys(below).every((y) => y >= 500)).toBe(true);
    }
  });
  it("the line is chalk, the bar chalk cased in the sheet's color, no gold, no transition or animation in the section", () => {
    expect(css).toMatch(/\.wp-line \{[^}]*stroke: var\(--chalk\);[^}]*stroke-width: 2px;/);
    expect(css).toMatch(/\.wp-bar \{[^}]*border: 2px solid var\(--wp-case\);[^}]*background: var\(--chalk\);/);
    const start = css.indexOf("/* ---------------------------------------------------------------- the win probability chart");
    const block = css.slice(start, css.indexOf("/* Franchise screens, slice 2", start));
    expect(block).toContain(".wp-section {");
    expect(block).not.toMatch(/gold|signal|transition|animation|gradient/);
    expect(block).toMatch(/@media \(forced-colors: active\) \{\s*\.wp-area \{\s*display: none;/);
  });
});

describe("the wire (wpWire.ts): names in one place", () => {
  it("the franchise read, its answer and the quick push", () => {
    expect(wpReadRequest("w3-g1")).toEqual({ op: WP_WIRE.franchiseRead, gameId: "w3-g1" });
    expect(wpFranchiseAnswer({ op: WP_WIRE.franchiseReply, gameId: "w3-g1", reply: CLOSE })).toBe(CLOSE);
    expect(wpFranchiseAnswer({ op: "error", request: WP_WIRE.franchiseRead, error: { code: "unknownGame" } })).toEqual({ unavailable: "unknownGame" });
    expect(asWpQuickPush({ t: WP_WIRE.quickPush, seed: 7, reply: UNAVAILABLE_NO_MODEL })?.seed).toBe(7);
    expect(asWpQuickPush({ t: "step" })).toBeNull();
  });
});

// ---------------------------------------------------------------- the App: Final and the franchise box score

describe("the App: the chart on Final and the franchise box score only", () => {
  let g: ReturnType<typeof simGame>;
  beforeAll(() => {
    g = simGame(1, "home");
  });
  function finalApp(franchise?: string) {
    const hh = appHarness({ matchup: g.matchup, human: "home", events: [...g.events] });
    const state = { ...(g.state as object), score: FINAL(CLOSE), result: { winner: "home" } };
    Object.assign(hh.game, { state, ...(franchise === undefined ? {} : { franchise }) });
    const sent: unknown[] = [];
    Object.assign(hh.app, { stack: [{ id: "game" }, { id: "end" }], client: { send: (m: unknown) => sent.push(m) }, render: () => undefined, reducedQuery: { matches: true } });
    const body = (): FakeEl => {
      const root = new FakeEl("div");
      root.append(...hh.call<FakeEl[]>("endBody"));
      return root;
    };
    return { hh, body, sent };
  }

  it("quick play: Loading until the worker's push for this seed, then the chart, after the verdict and before Top players", () => {
    const { hh, body } = finalApp();
    let root = body();
    expect(root.querySelector(".wp-section")?.has("wp-state-loading")).toBe(true);
    hh.call("onWorker", { t: WP_WIRE.quickPush, seed: g.matchup.seed + 1, reply: CLOSE });
    expect(body().querySelector(".wp-section")?.has("wp-state-loading")).toBe(true);
    hh.call("onWorker", { t: WP_WIRE.quickPush, seed: g.matchup.seed, reply: CLOSE });
    root = body();
    const kids = root.elements;
    const at = kids.findIndex((k) => k.has("wp-section"));
    expect(kids[at]?.has("wp-state-ready")).toBe(true);
    expect(kids[at - 1]?.textContent).toBe("You win.");
    // The top players' place. The box score hasn't arrived here, so it says so (boxNow).
    expect(kids[at + 1]?.textContent).toBe("Loading the box score...");
  });

  it("franchise Final: asks gameWinProbability for its game id when the game becomes final, reads the reply", () => {
    const { hh, body, sent } = finalApp("w2-g5");
    hh.call("askWp", "w2-g5");
    const req = sent.at(-1) as { t: string; id: number; req: { op: string; gameId: string } };
    expect(req.req).toEqual({ op: WP_WIRE.franchiseRead, gameId: "w2-g5" });
    expect(body().querySelector(".wp-section")?.has("wp-state-loading")).toBe(true);
    hh.call("onFranchise", { op: WP_WIRE.franchiseReply, gameId: "w2-g5", reply: CLOSE }, req.id);
    expect(body().querySelector(".wp-section")?.has("wp-state-ready")).toBe(true);
  });

  it("franchise box score: the chart sits between the line score and the team stats; an old save reads 'played before the game kept it'", () => {
    const { hh, sent } = finalApp();
    const r = { gameId: "w1-g3", week: 1, home: "t2", away: "t1", score: FINAL(CLOSE), seed: 99, overtime: false, box: { home: { byPeriod: [7, 0, 0, 17] }, away: { byPeriod: [0, 7, 3, 7] } } } as unknown as SeasonResult;
    Object.assign(hh.app, { game: null, stack: [{ id: "title" }], screenTrail: { open: () => undefined, close: () => 0 }, seasonNick: (id: string) => (id === "t1" ? "Lanterns" : "Herons"), userTeamId: () => "t2" });
    hh.call("openOverlay", { id: "fBox", result: r });
    const req = sent.at(-1) as { id: number; req: { op: string; gameId: string } };
    expect(req.req).toEqual({ op: WP_WIRE.franchiseRead, gameId: "w1-g3" });
    const parts = (): FakeEl[] => hh.call<FakeEl[]>("withWp", [new FakeEl("table"), new FakeEl("table")], r);
    expect(parts()[1]?.has("wp-state-loading")).toBe(true);
    hh.call("onFranchise", { op: WP_WIRE.franchiseReply, gameId: "w1-g3", reply: CLOSE }, req.id);
    const ready = parts();
    expect(ready.map((p) => p.tagName)).toEqual(["table", "section", "table"]);
    expect(ready[1]?.has("wp-state-ready")).toBe(true);
    hh.call("openOverlay", { id: "fBox", result: r });
    const again = sent.at(-1) as { id: number };
    hh.call("onFranchise", { op: WP_WIRE.franchiseReply, gameId: "w1-g3", reply: UNAVAILABLE_NOT_STORED }, again.id);
    expect(parts()[1]?.textContent).toContain(WP_WORDS.notStored);
  });

  it("franchise box score: the line score and the chart's plates show each team in the same matchup color, on every pair of slots", () => {
    const { hh } = finalApp();
    Object.assign(hh.app, { game: null, stack: [{ id: "title" }], seasonNick: (id: string) => id, userTeamId: () => null });
    (hh.app as unknown as { wp: ReturnType<typeof newWpHold> }).wp.read = { gameId: "w1-g3", reply: CLOSE } as never;
    for (let a = 0; a < 8; a++)
      for (let b = 0; b < 8; b++) {
        const r = { gameId: "w1-g3", week: 1, away: `T0${a}`, home: `T${String(b + 8).padStart(2, "0")}`, score: FINAL(CLOSE), seed: 99, overtime: false, box: { home: { byPeriod: [7, 0, 0, 17] }, away: { byPeriod: [0, 7, 3, 7] } } } as unknown as SeasonResult;
        const [ls, chart] = hh.call<FakeEl[]>("withWp", boxView(r, ["1st", "2nd", "3rd", "4th"], (id) => id), r);
        const m = matchupInk(a, b);
        expect(el(ls).querySelectorAll(".swatch").map((s) => s.style["background"])).toEqual([m.away.fill, m.home.fill]);
        const plate = (side: string): unknown => el(el(chart).querySelector(`.wp-${side}`)).querySelector(".wp-plate")?.style["--team-fill"];
        expect([plate("away"), plate("home")]).toEqual([m.away.fill, m.home.fill]);
      }
    // Other tables keep the team's own color, whoever it plays.
    expect(el(teamCell("T08" as TeamId, "Prospectors", false)).querySelector(".swatch")?.style["background"]).toBe(SWATCHES[0]);
  });

  it("keys on Final: Right steps the chart; Up and Down still move the rows when the chart isn't focused", () => {
    const { hh, body } = finalApp();
    hh.call("onWorker", { t: WP_WIRE.quickPush, seed: g.matchup.seed, reply: CLOSE });
    body();
    const live = (hh.app as unknown as { wp: ReturnType<typeof newWpHold> }).wp.live as NonNullable<ReturnType<typeof newWpHold>["live"]>;
    expect(live.sel).toBe(biggestSwing(CLOSE.points));
    const ev = (key: string): Record<string, unknown> => ({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    hh.call("onKey", ev("Home"));
    expect(live.sel).toBe(0);
    hh.call("onKey", ev("ArrowRight"));
    expect(live.sel).toBe(1);
    hh.call("onKey", ev("ArrowLeft"));
    expect(live.sel).toBe(0);
    hh.call("onKey", ev("ArrowDown"));
    expect(live.sel).toBe(0);
    expect(hh.app["highlight"]).toBe(1);
  });

  // The chart makes Final taller than its window: rows start at 1100 px in a 844 px scrollport.
  function tallFinal(o: { franchise?: string; highlight?: number; phone?: boolean }) {
    const f = finalApp(o.franchise);
    const { app, panel } = { app: f.hh.app, panel: f.hh.panel };
    const port = { top: 64, height: 844 };
    const rowTop = (i: number): number => port.top + 1100 + i * 52 - panel.scrollTop;
    const layout = (): void => {
      panel.rect = { left: 0, top: port.top, width: 1211, height: port.height, right: 1211, bottom: port.top + port.height };
      panel.clientHeight = port.height;
      for (const b of panel.all().filter((e) => e.tagName === "button" && e.attrs.has("data-i"))) {
        const i = Number(b.attrs.get("data-i"));
        b.getBoundingClientRect = () => ({ left: 24, width: 600, right: 624, height: 48, top: rowTop(i), bottom: rowTop(i) + 48 });
      }
    };
    const none = (): void => undefined;
    delete (app as Record<string, unknown>)["render"];
    (document as unknown as Record<string, unknown>)["documentElement"] = new FakeEl("html");
    Object.assign(app, {
      screenTrail: { open: none, close: () => 0 },
      animator: { resume: none, redraw: none, pause: none },
      ...Object.fromEntries(["renderTopBar", "renderRail", "renderStatus", "fitBoard", "fitTracker", "fitPhone", "placePhoneField", "fitPhoneTables", "fitSplitRows", "fitSheetRows", "placeOverlays", "placeCallingCard", "updatePreview", "syncScrub"].map((k) => [k, none])),
      placeHighlights: layout,
      ...(o.phone === true ? { phone: () => true } : {}),
      bugShown: null, sheetShown: null, hlShown: null, menuEnter: null, pressed: null, pointerAt: null,
      highlight: o.highlight ?? 0,
    });
    panel.scrollTop = 300; // the last screen's scroll
    return { ...f, app, panel, rowTop, port };
  }
  const down = { key: "ArrowDown", repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined };

  it.each([
    ["quick play", {}],
    ["quick play, a row further down highlighted", { highlight: 2 }],
    ["franchise", { franchise: "w2-g5" }],
    ["a phone before any touch", { phone: true }],
  ])("Final opens at its top with its rows below the fold, and a late series doesn't move it: %s", (_name, o) => {
    const t = tallFinal(o);
    t.app["revealPending"] = true; // the key that ended the last play
    t.hh.call("render");
    expect(t.panel.scrollTop).toBe(0);
    expect(t.rowTop(0)).toBeGreaterThan(t.port.top + t.port.height);
    t.hh.call("onWorker", { t: WP_WIRE.quickPush, seed: g.matchup.seed, reply: CLOSE });
    expect(t.panel.scrollTop).toBe(0);
  });

  it("Final: Down still scrolls the highlighted row into view", () => {
    const t = tallFinal({});
    t.hh.call("render");
    t.hh.call("onKey", down);
    expect(t.app["highlight"]).toBe(1);
    expect(t.panel.scrollTop).toBeGreaterThan(0);
    expect(t.rowTop(1) + 48).toBeLessThanOrEqual(t.port.top + t.port.height);
  });

  it("no other screen shows it: halftime and the in-game box score", () => {
    const { hh } = finalApp();
    hh.call("onWorker", { t: WP_WIRE.quickPush, seed: g.matchup.seed, reply: CLOSE });
    Object.assign(hh.app, { box: null });
    for (const top of [{ id: "halftime", done: () => undefined }, { id: "box", tab: "Team" }]) {
      Object.assign(hh.app, { stack: [{ id: "game" }, top] });
      const root = new FakeEl("div");
      root.append(...hh.call<FakeEl[]>("screenBody", top));
      expect(root.textContent, top.id).not.toMatch(/win probability/i);
      expect(root.querySelectorAll(".wp-section"), top.id).toHaveLength(0);
    }
  });
});
