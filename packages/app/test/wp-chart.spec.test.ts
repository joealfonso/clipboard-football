// The post-game win probability chart, from the acceptance criteria of docs/specs/m3-win-probability-chart.md
// (WPC1 to WPC14) and docs/specs/m3-win-probability.md (WP18, WP28). Written from the specs: every number
// and line of words a test expects is recomputed here from the contract's fields with independent code.
// The engineer's own wp-chart.test.ts is not repeated; these are the gaps. The series come from the
// real sim and the shipped model (packages/sim/test/wp), not from the hand-scripted fixtures.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import ts from "typescript";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { WinProbabilityReply, WinProbabilitySeries, WpPoint } from "@clipboard-football/shared";
import { loadClockSense } from "../../../scripts/game/clock-sense-layer";
import { loadWpModel } from "../src/engine/data";
import type { FromWorker } from "../src/engine/protocol";
import { Session, prepare } from "../src/engine/session";
import { matchupInk } from "../src/ui/tokens";
import { WP_WIRE } from "../src/ui/wpWire";
import { biggestSwing, checkSeries, newWpHold, periodStarts, wpCard, wpPercents, wpSectionFor, wpSummary, wpValueText, WP_WORDS, type WpGame } from "../src/ui/wpchart";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { boxScreen, endScreen } from "../src/ui/screens";
import { simGame } from "./sim-games";
import { scriptedAnswer } from "./support";
import { data as simData, game as simPlayedGame, model, series as simSeries } from "../../sim/test/wp/wp-support";
import { BLOWOUT, CLOSE, FINAL, TIE } from "./wp-fixtures";

installFakeDom();
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const root = resolve(import.meta.dirname, "../../..");
const appSrc = join(root, "packages/app/src");
const css = readFileSync(join(appSrc, "styles.css"), "utf8");
const el = (x: unknown): FakeEl => x as FakeEl;

const ink = matchupInk(1, 2);
function gameOf(s: WinProbabilitySeries, you: "home" | "away" | null = "home", regulation = 4): WpGame {
  const end = s.points.at(-1) as WpPoint;
  return {
    away: { nickname: "Lanterns", fill: ink.away.fill, ring: ink.away.ring, you: you === "away" },
    home: { nickname: "Herons", fill: ink.home.fill, ring: ink.home.ring, you: you === "home" },
    regulation,
    score: { home: end.score.home, away: end.score.away },
    seed: s.seed,
  };
}

// ---------------------------------------------------------------- independent oracles (from the spec's Words and decision 9)

/** Decision 9, written out from the spec: whole percents that add to 100, "<1%" and ">99%" before the end. */
function oraclePercents(wp: number, last: boolean): { home: string; away: string } {
  if (last) {
    const h = Math.floor(wp / 10 + 0.5);
    return { home: `${h}%`, away: `${100 - h}%` };
  }
  const p = wp / 10;
  if (p < 1) return { home: "<1%", away: ">99%" };
  if (p > 99) return { home: ">99%", away: "<1%" };
  const h = Math.floor(p + 0.5);
  return { home: `${h}%`, away: `${100 - h}%` };
}
const ORD = ["", "1ST", "2ND", "3RD", "4TH"];
const periodWord = (p: number): string => (p <= 4 ? ORD[p]! : p === 5 ? "OT" : `OT${p - 4}`);
const clockWord = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const upper = (s: string): string => s.toUpperCase();

const real = (seed: number, neutral = false): WinProbabilitySeries => simSeries(simPlayedGame(seed), neutral);

// ---------------------------------------------------------------- WPC4: percentages

describe("WPC4 percentages over 1,000 sim series", () => {
  const stats = { points: 0, equals50: 0, bad: [] as string[], lowClamp: 0, highClamp: 0 };
  beforeAll(() => {
    for (let seed = 1; seed <= 1000; seed++) {
      const s = real(seed);
      const last = s.points.length - 1;
      s.points.forEach((p, i) => {
        stats.points++;
        const got = wpPercents(p.wp, i === last);
        const want = oraclePercents(p.wp, i === last);
        if (got.home !== want.home || got.away !== want.away) stats.bad.push(`seed ${seed} point ${i} wp ${p.wp}: ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
        const nums = [got.home, got.away].map((t) => (t.startsWith("<") ? 0.5 : t.startsWith(">") ? 99.5 : Number(t.slice(0, -1))));
        if (!got.home.match(/^[<>]/) && nums[0]! + nums[1]! !== 100) stats.bad.push(`seed ${seed} point ${i}: ${got.home} + ${got.away} is not 100`);
        if (i < last && (got.home === "0%" || got.home === "100%" || got.away === "0%" || got.away === "100%")) stats.bad.push(`seed ${seed} point ${i} shows 0 or 100 before the end`);
        if (i < last && got.home === "50%") {
          stats.equals50++;
          if (p.wp < 495 || p.wp > 504) stats.bad.push(`seed ${seed} point ${i}: 50% for wp ${p.wp}`);
        }
        if (p.wp < 10 && i < last) stats.lowClamp++;
        if (p.wp > 990 && i < last) stats.highClamp++;
      });
    }
  });
  it("add to 100 (or read <1% and >99%), never 0 or 100 before the last point, and match the spec's rounding for every point", () => {
    expect(stats.points).toBeGreaterThan(100_000);
    expect(stats.bad.slice(0, 5)).toEqual([]);
  });
  it("the clamps are reached in real games, so the <1% and >99% branches are exercised", () => {
    expect(stats.lowClamp).toBeGreaterThan(0);
    expect(stats.highClamp).toBeGreaterThan(0);
  });
  it("a non-final point reads 50% for wp 495 to 504 (the contract), which WPC4's 'only on the last point' wording contradicts", () => {
    // SPEC CONFLICT, not a pass or fail of the chart: the data contract lets any wp that rounds to 50 appear
    // before the end ("a point's wp may be 500 elsewhere by chance"), so the chart must show it. Pinned here so
    // a ruling on WPC4 shows up as a change to this test, not as a silent edit.
    expect(wpPercents(500, false)).toEqual({ home: "50%", away: "50%" });
    expect(wpPercents(495, false)).toEqual({ home: "50%", away: "50%" });
    expect(wpPercents(494, false)).toEqual({ home: "49%", away: "51%" });
    expect(stats.equals50, "no near-50 point before the end in 1,000 sim games").toBeGreaterThan(0);
  });
  it("exhaustive: every wp 0 to 1000 as a middle point and as the last, against the oracle", () => {
    for (let wp = 0; wp <= 1000; wp++) {
      if (wp >= 1 && wp <= 999) expect(wpPercents(wp, false), `wp ${wp}`).toEqual(oraclePercents(wp, false));
      expect(wpPercents(wp, true), `last wp ${wp}`).toEqual(oraclePercents(wp, true));
    }
  });
  it("both rows read 50% and neither is dimmed when the line is within half a point of even (decision 7 look rule)", () => {
    const s = { ...CLOSE, points: CLOSE.points.map((p, i) => (i === 40 ? { ...p, wp: 496 } : p)) } as WinProbabilitySeries;
    const hold = newWpHold();
    const root = el(wpSectionFor(hold, "x", s, gameOf(s)));
    hold.live?.select(40);
    const pcts = root.querySelectorAll(".wp-pct");
    expect(pcts.map((e) => e.textContent)).toEqual(["50%", "50%"]);
    expect(pcts.some((e) => e.has("trail")), "the lower of two equal 50% readouts is dimmed").toBe(false);
  });
});

// ---------------------------------------------------------------- WPC2, WPC3, WPC5, WPC6: selection, rows, axis

describe("WPC2 opening on the biggest swing, on real series", () => {
  it("the selected point is the play point with the largest |wp[i] - wp[i-1]|, the later on a tie, and its label says so", () => {
    for (let seed = 1; seed <= 150; seed++) {
      const s = real(seed);
      let best = -1;
      let at = s.points.length - 1; // with no other candidate, the last point
      for (let i = 1; i < s.points.length; i++) {
        // Ruled 2026-12-20: the last point counts only when the score changed on it.
        const lastPt = i === s.points.length - 1;
        const a = s.points[i - 1]!.score;
        const b = s.points[i]!.score;
        if (lastPt && a.home === b.home && a.away === b.away) continue;
        const d = Math.abs(s.points[i]!.wp - s.points[i - 1]!.wp);
        if (d >= best) {
          best = d;
          at = i;
        }
      }
      const hold = newWpHold();
      const root = el(wpSectionFor(hold, `q:${seed}`, s, gameOf(s)));
      expect(hold.live?.sel, `seed ${seed}`).toBe(at);
      expect(biggestSwing(s.points), `seed ${seed}`).toBe(at);
      expect(root.querySelector(".wp-label")?.textContent).toContain("biggest swing");
      expect(root.querySelector(".wp-plot")?.getAttribute("aria-valuenow")).toBe(String(at));
    }
  });
  it("a game that ends on a score can open on the last point; one that ends on a clock-out play never does", () => {
    const s = BLOWOUT;
    const swing = biggestSwing(s.points);
    const hold = newWpHold();
    const root = el(wpSectionFor(hold, "b", s, gameOf(s)));
    expect(hold.live?.sel).toBe(swing);
    expect(root.querySelector(".wp-label")?.textContent).toContain("biggest swing");
    // A game whose last play changed no score never opens there, whatever the jump to 0, 100 or 50 percent.
    let clockOuts = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const r = real(seed);
      const n = r.points.length - 1;
      if (r.points[n]!.score.home !== r.points[n - 1]!.score.home || r.points[n]!.score.away !== r.points[n - 1]!.score.away) continue;
      clockOuts++;
      expect(biggestSwing(r.points), `seed ${seed}`).toBeLessThan(n);
    }
    expect(clockOuts).toBeGreaterThan(20);
    // With only a start and a last point, the last point it is.
    const two = { ...CLOSE, points: [CLOSE.points[0]!, CLOSE.points.at(-1)!].map((p, i) => ({ ...p, index: i })) } as WinProbabilitySeries;
    expect(biggestSwing(two.points)).toBe(1);
  });
});

describe("WPC3 home is the top row and the top of the plot, whoever the user is", () => {
  it("home first, away second; wp is drawn upward from the bottom (1000 at the top) for the user home, away or absent", () => {
    for (const you of ["home", "away", null] as const) {
      const s = real(3);
      const root = el(wpSectionFor(newWpHold(), "k", s, gameOf(s, you)));
      const rows = root.querySelectorAll(".wp-row");
      expect(rows.map((r) => r.has("wp-home"))).toEqual([true, false]);
      expect(rows[0]?.textContent).toContain("Herons");
      expect(rows[1]?.textContent).toContain("Lanterns");
      const tag = root.querySelectorAll(".you");
      expect(tag).toHaveLength(you === null ? 0 : 1);
      if (you !== null) expect(rows[you === "home" ? 0 : 1]?.querySelector(".you")?.textContent).toBe("You");
      const pts = (root.querySelector(".wp-line") as FakeEl).getAttribute("points") as string;
      const ys = pts.split(" ").map((p) => Number(p.split(",")[1]));
      expect(ys).toEqual(s.points.map((p) => 1000 - p.wp));
    }
  });
});

describe("WPC5 x is by index", () => {
  it("point i is at i / last of the plot width in the line and the guide, and each divider sits at its period's first snap", () => {
    const s = real(11);
    const last = s.points.length - 1;
    const hold = newWpHold();
    const root = el(wpSectionFor(hold, "k", s, gameOf(s)));
    const xs = ((root.querySelector(".wp-line") as FakeEl).getAttribute("points") as string).split(" ").map((p) => Number(p.split(",")[0]));
    expect(xs).toHaveLength(s.points.length);
    xs.forEach((x, i) => expect(x).toBeCloseTo((i / last) * 1000, 1));
    for (const i of [0, 1, 37, last - 1, last]) {
      hold.live?.select(i);
      expect(Number.parseFloat(String(el(root.querySelector(".wp-guide")).style["left"]))).toBeCloseTo((i / last) * 100, 6);
      expect(Number.parseFloat(String(el(root.querySelector(".wp-bar")).style["left"]))).toBeCloseTo((i / last) * 100, 6);
    }
    // First snap of each period, computed here from the points themselves.
    const firsts = [1, 2, 3, 4, 5].flatMap((period) => {
      const p = s.points.find((x) => x.kind === "play" && x.period === period);
      return p === undefined ? [] : [p.index];
    });
    const divs = root.querySelectorAll(".wp-divider").map((d) => Number(d.getAttribute("x1")));
    expect(divs).toHaveLength(firsts.length - 1);
    firsts.slice(1).forEach((f, k) => expect(divs[k]).toBeCloseTo((f / last) * 1000, 1));
    expect(periodStarts(s.points).map((p) => p.first)).toEqual(firsts);
  });
});

describe("WPC6 keys on Final and on the franchise box score", () => {
  const g = simGame(1, "home");
  function finalWith(reply: WinProbabilityReply, top: "end" | "fBox") {
    const hh = appHarness({ matchup: g.matchup, human: "home", events: [...g.events] });
    const state = { ...(g.state as object), score: FINAL(CLOSE), result: { winner: "home" } };
    Object.assign(hh.game, { state });
    Object.assign(hh.app, { stack: [{ id: "game" }, { id: top }], client: { send: () => undefined }, render: () => undefined, reducedQuery: { matches: true } });
    const hold = (hh.app as unknown as { wp: ReturnType<typeof newWpHold> }).wp;
    hold.live = null;
    const section = wpSectionFor(hold, "k", reply, gameOf(CLOSE));
    const holder = new FakeEl("div");
    holder.append(section as unknown as FakeEl);
    return { hh, hold };
  }
  const key = (k: string): Record<string, unknown> => ({ key: k, repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });

  it.each(["end", "fBox"] as const)("%s: Home, End, Right, Left and the page keys move the selection with no focus; Up and Down need the chart's focus", (top) => {
    const { hh, hold } = finalWith(CLOSE, top);
    const live = hold.live as NonNullable<typeof hold.live>;
    const starts = periodStarts(CLOSE.points);
    hh.call("onKey", key("End"));
    expect(live.sel).toBe(150);
    // The last play is in the 4th quarter: Page Up goes to the first snap of the PREVIOUS period (the 3rd), again to the 2nd.
    hh.call("onKey", key("PageUp"));
    expect(live.sel).toBe(starts[2]!.first);
    hh.call("onKey", key("PageUp"));
    expect(live.sel).toBe(starts[1]!.first);
    hh.call("onKey", key("PageDown"));
    expect(live.sel).toBe(starts[2]!.first);
    hh.call("onKey", key("PageDown"));
    expect(live.sel).toBe(starts[3]!.first);
    hh.call("onKey", key("Home"));
    expect(live.sel).toBe(0);
    hh.call("onKey", key("ArrowRight"));
    hh.call("onKey", key("ArrowRight"));
    expect(live.sel).toBe(2);
    hh.call("onKey", key("ArrowLeft"));
    expect(live.sel).toBe(1);
    hh.call("onKey", key("ArrowUp"));
    expect(live.sel, "Up moved the chart without its focus").toBe(1);
    (document as unknown as { activeElement: unknown }).activeElement = live.plot;
    hh.call("onKey", key("ArrowUp"));
    expect(live.sel).toBe(2);
    hh.call("onKey", key("ArrowDown"));
    hh.call("onKey", key("ArrowDown"));
    expect(live.sel).toBe(0);
    (document as unknown as { activeElement: unknown }).activeElement = null;
  });

  it("the chart takes no key on any other screen, and does on the Final screen (the same key, the same chart)", () => {
    const { hh, hold } = finalWith(CLOSE, "end");
    const live = hold.live as NonNullable<typeof hold.live>;
    live.select(5);
    for (const id of ["halftime", "box", "pause", "title", "hub"]) {
      Object.assign(hh.app, { stack: [{ id: "game" }, { id }] });
      try {
        hh.call("onKey", key("End"));
      } catch {
        /* another screen's handler may need state the harness lacks; the chart must still not move */
      }
      expect(live.sel, id).toBe(5);
    }
    Object.assign(hh.app, { stack: [{ id: "game" }, { id: "end" }] });
    hh.call("onKey", key("End"));
    expect(live.sel).toBe(150);
  });

  it("a press selects the nearest point at every x, a drag follows, a release stops it; hover and a right click do nothing", () => {
    const hold = newWpHold();
    const root = el(wpSectionFor(hold, "k", CLOSE, gameOf(CLOSE)));
    const live = hold.live as NonNullable<typeof hold.live>;
    const plot = root.querySelector(".wp-plot") as FakeEl;
    plot.rect = { left: 40, top: 0, width: 240, height: 120, right: 280, bottom: 120 };
    for (const f of [0, 0.02, 0.123, 0.5, 0.777, 0.98, 1]) {
      plot.fire("pointerdown", { pointerId: 2, clientX: 40 + 240 * f, pointerType: "touch", button: 0 });
      expect(live.sel, `x fraction ${f}`).toBe(Math.round(f * 150));
      plot.fire("pointerup", { pointerId: 2 });
    }
    const before = live.sel;
    plot.fire("pointerdown", { pointerId: 3, clientX: 100, pointerType: "mouse", button: 2 });
    expect(live.sel).toBe(before);
    plot.fire("pointermove", { pointerId: 3, clientX: 100, pointerType: "mouse" });
    expect(live.sel).toBe(before);
  });
});

// ---------------------------------------------------------------- WPC7: the card against the contract's fields

describe("WPC7 the card's lines match the series' fields, on real games", () => {
  it("fact, score and chance lines for every point of 25 real series, start, goal-to-go, overtime and last points included", () => {
    let goal = 0;
    let ot = 0;
    let checked = 0;
    const bad: string[] = [];
    const seeds = [...Array.from({ length: 22 }, (_, i) => i + 1), 88, 91, 171];
    for (const seed of seeds) {
      const s = real(seed);
      const g = gameOf(s);
      const pts = s.points;
      const last = pts.length - 1;
      pts.forEach((p, i) => {
        const c = wpCard(s, i, g, -1);
        const away = upper(g.away.nickname);
        const home = upper(g.home.nickname);
        const wantScore = [`${away} ${p.score.away}`, `${home} ${p.score.home}`];
        if (c.score[0] !== wantScore[0] || c.score[1] !== wantScore[1]) bad.push(`seed ${seed} point ${i} score ${c.score}`);
        const when = `${periodWord(p.period)} ${clockWord(p.clock)}`;
        if (c.when !== when) bad.push(`seed ${seed} point ${i} when "${c.when}" want "${when}"`);
        if (p.kind === "start") {
          if (c.situation !== "KICKOFF" || c.label !== "Kickoff") bad.push(`seed ${seed} start card`);
          const pc = oraclePercents(p.wp, false);
          if (c.chance !== `Chance to win at kickoff: Herons ${pc.home}, Lanterns ${pc.away}.`) bad.push(`seed ${seed} kickoff chance "${c.chance}"`);
        } else {
          const off = p.possession === "home" ? "home" : "away";
          const name = off === "home" ? home : away;
          const other = off === "home" ? away : home;
          const spot = p.spot === 50 ? "AT 50" : p.spot < 50 ? `AT ${name} ${p.spot}` : `AT ${other} ${100 - p.spot}`;
          const sit = `${name}: ${ORD[p.down]} & ${p.goalToGo ? "GOAL" : p.distance} ${spot}`;
          if (c.situation !== sit) bad.push(`seed ${seed} point ${i} situation "${c.situation}" want "${sit}"`);
          if (p.goalToGo) goal++;
          if (p.period >= 5) ot++;
          const prev = pts[i - 1]!;
          if (i < last) {
            const rose = p.wp < prev.wp ? "away" : "home";
            const nm = rose === "home" ? "Herons" : "Lanterns";
            const b = oraclePercents(prev.wp, false)[rose];
            const a = oraclePercents(p.wp, false)[rose];
            if (c.chance !== `Chance to win, ${nm}: ${b} before this play, ${a} after.`) bad.push(`seed ${seed} point ${i} chance "${c.chance}"`);
          } else {
            const winner = s.result === "away" ? "away" : "home";
            const nm = winner === "home" ? "Herons" : "Lanterns";
            const b = oraclePercents(prev.wp, false)[winner];
            const tail = s.result === "tie" ? "Tie." : `${nm} win.`;
            if (c.chance !== `Chance to win, ${nm}: ${b} before this play. ${tail}`) bad.push(`seed ${seed} last chance "${c.chance}"`);
            if (c.label !== `Play ${last} of ${last}, last play`) bad.push(`seed ${seed} last label "${c.label}"`);
          }
          if (c.play !== (p.text.trim() === "" ? null : p.text)) bad.push(`seed ${seed} point ${i} play line`);
        }
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(3000);
    expect(goal, "no goal-to-go point among the seeds").toBeGreaterThan(0);
    expect(ot, "no overtime point among the seeds").toBeGreaterThan(0);
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("the score is the settled score, not the score before the snap, and the situation is the state before the snap", () => {
    // Contract: situation fields from before the snap, wp and score after. The card must read the point's own fields.
    const s = real(1);
    const g = gameOf(s);
    const scoring = s.points.findIndex((p, i) => i > 0 && (p.score.home !== s.points[i - 1]!.score.home || p.score.away !== s.points[i - 1]!.score.away));
    expect(scoring).toBeGreaterThan(0);
    const c = wpCard(s, scoring, g, -1);
    const p = s.points[scoring]!;
    expect(c.score).toEqual([`LANTERNS ${p.score.away}`, `HERONS ${p.score.home}`]);
    expect(wpCard(s, scoring - 1, g, -1).score).toEqual([`LANTERNS ${s.points[scoring - 1]!.score.away}`, `HERONS ${s.points[scoring - 1]!.score.home}`]);
  });

  it("a postseason overtime reads OT and OT2 by period (periods 5 and 6)", () => {
    const s = real(88);
    const fake: WinProbabilitySeries = { ...s, points: s.points.map((p) => (p.period === 5 ? { ...p, period: 6 } : p)) };
    const i = fake.points.findIndex((p) => p.period === 6);
    expect(wpCard(fake, i, gameOf(fake), -1).when.startsWith("OT2 ")).toBe(true);
    const j = s.points.findIndex((p) => p.period === 5);
    expect(wpCard(s, j, gameOf(s), -1).when.startsWith("OT ")).toBe(true);
  });
});

// ---------------------------------------------------------------- WPC9, WP18: unavailable, never computed from a seed

describe("WPC9 Unavailable: every refusal, and the worker is never asked to compute", () => {
  const good = real(4);
  const goodGame = gameOf(good);
  const with_ = (f: (p: WpPoint[]) => WpPoint[] | void, extra: Partial<WinProbabilitySeries> = {}): WinProbabilitySeries => {
    const pts = good.points.map((p) => ({ ...p, score: { ...p.score } }));
    const out = f(pts) ?? pts;
    return { ...good, ...extra, points: out };
  };
  const last = good.points.length - 1;

  it("the unmodified real series is accepted", () => {
    expect(checkSeries(good, { score: goodGame.score }).ok).toBe(true);
  });

  it.each([
    ["fewer than two points", with_((p) => [p[0] as WpPoint])],
    ["no points", with_(() => [])],
    ["an index gap", with_((p) => p.map((x, i) => (i === 10 ? { ...x, index: 11 } : x)))],
    ["a repeated index", with_((p) => p.map((x, i) => (i === 10 ? { ...x, index: 9 } : x)))],
    ["a mid-series wp of 0", with_((p) => p.map((x, i) => (i === 20 ? { ...x, wp: 0 } : x)))],
    ["a mid-series wp of 1000", with_((p) => p.map((x, i) => (i === 20 ? { ...x, wp: 1000 } : x)))],
    ["a wp above 1000", with_((p) => p.map((x, i) => (i === 20 ? { ...x, wp: 1001 } : x)))],
    ["a negative wp", with_((p) => p.map((x, i) => (i === 20 ? { ...x, wp: -5 } : x)))],
    ["a fractional wp", with_((p) => p.map((x, i) => (i === 20 ? { ...x, wp: 512.5 } : x)))],
    ["a last point that is not terminal", with_((p) => p.map((x, i) => (i === last ? { ...x, wp: 777 } : x)))],
    ["a last point that contradicts the result", with_((p) => p.map((x, i) => (i === last ? { ...x, wp: good.result === "home" ? 0 : 1000 } : x)))],
    ["a result that contradicts the game's score", with_(() => undefined, { result: good.result === "home" ? "away" : "home" })],
    ["an unknown version", with_(() => undefined, { version: 2 as 1 })],
    ["a series that ends at another score", with_((p) => p.map((x, i) => (i === last ? { ...x, score: { home: x.score.home + 3, away: x.score.away } } : x)))],
  ])("%s is refused: no plot, the generic line, a warning naming the seed", (_name, s) => {
    expect(checkSeries(s, { score: goodGame.score }).ok).toBe(false);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const hold = newWpHold();
    const root = el(wpSectionFor(hold, `k:${_name}`, s, goodGame));
    expect(root.querySelectorAll(".wp-plot")).toHaveLength(0);
    expect(root.querySelectorAll(".wp-line")).toHaveLength(0);
    expect(root.querySelectorAll(".wp-card")).toHaveLength(0);
    expect(root.textContent).toBe(`Win probability${WP_WORDS.unavailable}`);
    expect(warn.mock.calls.some((c) => String(c[0]).includes(`seed ${good.seed}`))).toBe(true);
    warn.mockRestore();
  });

  it.each(["notStored", "noModel", "noSeries", "unknownGame", "notPlayed", "noFranchise"] as const)("a worker reply of %s shows the heading and one line; only notStored says it predates the feature", (reason) => {
    const root = el(wpSectionFor(newWpHold(), "k", { unavailable: reason }, goodGame));
    expect(root.querySelectorAll(".wp-plot")).toHaveLength(0);
    const line = reason === "notStored" ? "Win probability isn't available for this game. It was played before the game kept it." : reason === "noModel" || reason === "noSeries" ? "Win probability wasn't recorded for this game." : "Win probability isn't available for this game.";
    expect(root.textContent).toBe(`Win probability${line}`);
  });

  it("the wire has one read, by game id, and no request that takes a seed to compute a series", () => {
    const protocol = readFileSync(join(appSrc, "engine/protocol.ts"), "utf8");
    const reads = [...protocol.matchAll(/op: "([A-Za-z]*[Ww]in[A-Za-z]*[Pp]rob[A-Za-z]*)"[^}]*}/g)].map((m) => m[0]);
    expect(reads.some((r) => r.startsWith('op: "gameWinProbability"') && r.includes("gameId"))).toBe(true);
    expect(reads.filter((r) => /seed/.test(r) && r.startsWith("op:") && !r.includes("winProbability"))).toEqual([]);
    expect(WP_WIRE.franchiseRead).toBe("gameWinProbability");
    // ToWorker's own message kinds (franchise requests aside) name no series request.
    const toWorker = protocol.slice(protocol.indexOf("export type ToWorker"), protocol.indexOf("// ---------------------------------------------------------------- Franchise mode"));
    expect(toWorker.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/inProbab|winProb/i);
  });

  it("an unavailable section asks the worker for nothing: the app code only ever sends the one read", () => {
    const sends: string[] = [];
    const src = readFileSync(join(appSrc, "ui/app.ts"), "utf8");
    for (const m of src.matchAll(/wpReadRequest\(/g)) sends.push(m[0]);
    expect(sends.length).toBeGreaterThan(0);
    expect(src).not.toMatch(/computeWinProbability|requestSeries|winProbabilityFromSeed/);
  });
});

describe("WP18 a missing or invalid wp.json, in the app", () => {
  afterEach(() => vi.unstubAllGlobals());
  const stubFetch = (f: () => Promise<unknown>): void => void vi.stubGlobal("fetch", f);
  it("loadWpModel returns null with a console warning for a missing file, an HTTP error, junk and a model that fails its schema; it never throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    stubFetch(() => Promise.reject(new Error("offline")));
    expect(await loadWpModel("x")).toBeNull();
    stubFetch(() => Promise.resolve({ ok: false, status: 404 }));
    expect(await loadWpModel("x")).toBeNull();
    stubFetch(() => Promise.resolve({ ok: true, json: () => Promise.reject(new SyntaxError("Unexpected token")) }));
    expect(await loadWpModel("x")).toBeNull();
    stubFetch(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ ...JSON.parse(readFileSync(join(root, "data/game/wp.json"), "utf8")), coefficients: [] }) }));
    expect(await loadWpModel("x")).toBeNull();
    expect(warn).toHaveBeenCalledTimes(4);
    stubFetch(() => Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(readFileSync(join(root, "data/game/wp.json"), "utf8"))) }));
    expect((await loadWpModel("x"))?.features.length).toBeGreaterThan(5);
    warn.mockRestore();
  });

  function playToEnd(wp: typeof model | null): { sent: FromWorker[]; steps: Extract<FromWorker, { t: "step" }>[] } {
    const sent: FromWorker[] = [];
    const s = new Session(prepare(simData, loadClockSense(), "h-data", "h-code", {}, wp), (m) => sent.push(structuredClone(m)));
    s.handle({ t: "newGame", leagueSeed: 2026, seed: 41, human: "home" });
    for (let guard = 0; guard < 5000; guard++) {
      const last = [...sent].reverse().find((m) => m.t === "step");
      if (last?.t !== "step") throw new Error("no step");
      if (last.request === null) break;
      s.handle({ t: "answer", answer: scriptedAnswer(last.request) });
    }
    return { sent, steps: sent.filter((m): m is Extract<FromWorker, { t: "step" }> => m.t === "step") };
  }

  it("with no model the game still plays to the end, and the one push says noModel", () => {
    const { sent, steps } = playToEnd(null);
    expect(steps.at(-1)?.state?.phase).toBe("final");
    const pushes = sent.filter((m) => m.t === "winProbability");
    expect(pushes).toHaveLength(1);
    expect(pushes[0]).toMatchObject({ t: "winProbability", seed: 41, reply: { unavailable: "noModel" } });
  });

  it("with the model, one push after the final step carries a series that ends where the game ended", () => {
    const { sent, steps } = playToEnd(model);
    const final = steps.at(-1) as Extract<FromWorker, { t: "step" }>;
    const pushes = sent.filter((m): m is Extract<FromWorker, { t: "winProbability" }> => m.t === "winProbability");
    expect(pushes).toHaveLength(1);
    expect(sent.indexOf(pushes[0] as FromWorker)).toBeGreaterThan(sent.indexOf(final as FromWorker));
    const s = pushes[0]?.reply as WinProbabilitySeries;
    const score = final.state?.score as { home: number; away: number };
    expect(s.points.at(-1)?.score).toEqual(score);
    expect(s.points.at(-1)?.wp).toBe(score.home > score.away ? 1000 : score.home < score.away ? 0 : 500);
    const plays = steps.flatMap((m) => m.events).filter((e) => e.t === "play" && (e.before as { phase: string }).phase === "scrimmage");
    expect(s.points.length - 1).toBe(plays.length);
    expect(s.neutralSite).toBe(false);
    expect(s.points.slice(1).every((p) => p.text.length > 0)).toBe(true);
    expect(checkSeries(s, { score })).toMatchObject({ ok: true });
  });
});

// ---------------------------------------------------------------- WPC8: loading holds the section's height

describe("WPC8 loading holds the section's space", () => {
  it("loading and ready have the same blocks in the same order, so nothing below them moves when the series arrives", () => {
    const g = gameOf(CLOSE);
    const shape = (root: FakeEl): string[] =>
      root.elements.map((e) => (e.has("wp-row") ? `row-${e.has("wp-home") ? "home" : "away"}` : e.has("wp-plot-wrap") ? "plot" : e.has("wp-card") ? "card" : e.has("wp-keys") ? "keys" : e.has("wp-heading") ? "heading" : e.has("wp-help") ? "help" : e.has("visually-hidden") ? "hidden" : "?"));
    const loading = el(wpSectionFor(newWpHold(), "k", null, g));
    const ready = el(wpSectionFor(newWpHold(), "k", CLOSE, g));
    expect(shape(loading)).toEqual(["heading", "help", "row-home", "plot", "row-away", "card", "keys"]);
    expect(shape(ready).filter((x) => x !== "hidden")).toEqual(shape(loading));
    const plotOf = (r: FakeEl): FakeEl => r.querySelector(".wp-plot-wrap") as FakeEl;
    expect(plotOf(loading).querySelectorAll(".wp-ylabels, .wp-periods").length).toBe(plotOf(ready).querySelectorAll(".wp-ylabels, .wp-periods").length);
    expect(loading.querySelectorAll(".wp-pct").map((e) => e.textContent)).toEqual(["-", "-"]);
  });
  it("the plot's box is sized by one rule in both states (aspect ratio, 120 to 200 px, not its content or the text size)", () => {
    const plot = css.match(/\n\.wp-plot \{[^}]*\}/)?.[0] ?? "";
    expect(plot).toMatch(/aspect-ratio:\s*100 \/ 45/);
    expect(plot).toMatch(/min-height:\s*120px/);
    expect(plot).toMatch(/max-height:\s*200px/);
    expect(plot).not.toMatch(/text-scale/);
    expect(css).not.toMatch(/\.wp-plot-loading[^{]*\{/);
  });
});

// ---------------------------------------------------------------- WPC12: accessibility

describe("WPC12 accessibility", () => {
  it("the slider's valuetext and the hidden summary match the series on real games", () => {
    for (const seed of [2, 5, 9, 14]) {
      const s = real(seed);
      const g = gameOf(s);
      const hold = newWpHold();
      const root = el(wpSectionFor(hold, `k${seed}`, s, g));
      const plot = root.querySelector(".wp-plot") as FakeEl;
      expect([plot.getAttribute("role"), plot.getAttribute("tabindex"), plot.getAttribute("aria-valuemin"), plot.getAttribute("aria-valuemax")]).toEqual(["slider", "0", "0", String(s.points.length - 1)]);
      for (const i of [0, 7, s.points.length - 1]) {
        hold.live?.select(i);
        const p = s.points[i]!;
        const pc = oraclePercents(p.wp, i === s.points.length - 1);
        const want = i === 0 ? `Kickoff. Herons ${pc.home}, Lanterns ${pc.away}.` : `Play ${i} of ${s.points.length - 1}. ${periodWord(p.period)[0]}${periodWord(p.period).slice(1).toLowerCase()} ${clockWord(p.clock)}. Herons ${pc.home}, Lanterns ${pc.away}.`;
        expect(plot.getAttribute("aria-valuetext"), `seed ${seed} point ${i}`).toBe(want);
        expect(plot.getAttribute("aria-valuenow")).toBe(String(i));
        expect(wpValueText(s, i, g)).toBe(want);
      }
      // The summary: result, kickoff, side changes, lowest, three swings largest first.
      const sum = wpSummary(s, g);
      const winner = s.result === "home" ? "Herons" : "Lanterns";
      const fin = s.points.at(-1)!.score;
      expect(sum.startsWith(s.result === "tie" ? `Tie, ${fin.home} to ${fin.away}.` : `${winner} win ${Math.max(fin.home, fin.away)} to ${Math.min(fin.home, fin.away)}.`)).toBe(true);
      expect(sum).toContain(`At kickoff, Herons ${oraclePercents(s.points[0]!.wp, false).home}.`);
      let crossings = 0;
      let side = 0;
      for (const p of s.points) {
        const sg = Math.sign(p.wp - 500);
        if (sg === 0) continue;
        if (side !== 0 && sg !== side) crossings++;
        side = sg;
      }
      expect(sum).toContain(`changed sides ${crossings} ${crossings === 1 ? "time" : "times"}`);
      const nPts = s.points.length - 1;
      const scored = (i: number): boolean => i < nPts || s.points[i]!.score.home !== s.points[i - 1]!.score.home || s.points[i]!.score.away !== s.points[i - 1]!.score.away;
      const ranked = s.points.map((p, i) => ({ i, d: i === 0 ? -1 : Math.abs(p.wp - s.points[i - 1]!.wp) })).filter((x) => x.i > 0 && scored(x.i)).sort((a, b) => b.d - a.d || b.i - a.i).slice(0, 3);
      const swingText = sum.slice(sum.indexOf("Biggest swings: ") + "Biggest swings: ".length).split("; ");
      expect(swingText).toHaveLength(Math.min(3, ranked.length));
      ranked.forEach((r, k) => {
        const p = s.points[r.i]!;
        expect(swingText[k], `seed ${seed} swing ${k}`).toContain(`${periodWord(p.period)[0]}${periodWord(p.period).slice(1).toLowerCase()} ${clockWord(p.clock)}`);
        expect(swingText[k]).toContain(p.text);
      });
      expect(root.all().find((e) => e.getAttribute("id") === plot.getAttribute("aria-describedby"))?.textContent).toBe(sum);
    }
  });

  it("the plot takes the standard 2 px chalk focus ring (offset 2 px, :focus-visible) and nothing in the section overrides it or uses gold", () => {
    expect(css).toMatch(/\n:focus-visible \{\s*outline: 2px solid var\(--chalk\);\s*outline-offset: 2px;/);
    const start = css.indexOf("the win probability chart");
    const block = css.slice(start, css.indexOf("/* Franchise screens, slice 2", start));
    expect(block).not.toMatch(/outline:\s*(none|0)/);
    expect(block).not.toMatch(/gold|--signal/i);
    const plot = block.match(/\n\.wp-plot \{[^}]*\}/)?.[0] ?? "";
    expect(plot).toMatch(/tabindex|position: relative/);
  });

  it("forced colors: areas drop, the line is CanvasText, gridlines GrayText, the bar Highlight", () => {
    const from = css.indexOf("@media (forced-colors: active) {", css.indexOf("the win probability chart"));
    const seg = css.slice(from, css.indexOf("/* Franchise screens, slice 2", from));
    expect(seg).toMatch(/\.wp-area \{\s*display: none/);
    expect(seg).toMatch(/\.wp-line \{[^}]*stroke: CanvasText/);
    expect(seg).toMatch(/\.wp-grid[^{]*\{[^}]*stroke: GrayText/);
    expect(seg).toMatch(/\.wp-bar \{[^}]*Highlight/);
  });

  it("the plot lets a vertical swipe scroll and a sideways drag select (touch-action pan-y pinch-zoom)", () => {
    expect(css).toMatch(/\.wp-plot \{[^}]*touch-action:\s*pan-y pinch-zoom/);
  });
});

// ---------------------------------------------------------------- WPC10, WPC11: what a static check can say

describe("WPC10 and WPC11 static checks (layout needs a browser; see the report)", () => {
  const start = css.indexOf("the win probability chart");
  const block = css.slice(start, css.indexOf("/* Franchise screens, slice 2", start));
  it("the chart's CSS has no gradient, no transition, no animation and no keyframes", () => {
    expect(block.length).toBeGreaterThan(2000);
    expect(block).not.toMatch(/gradient|transition|animation|@keyframes/);
  });
  it("the plot is never shorter than 120 px and the percentage box keeps its width while scrubbing", () => {
    expect(block).toMatch(/\.wp-plot \{[^}]*min-height:\s*120px/);
    expect(block).toMatch(/\.wp-pct \{[^}]*min-width:\s*4ch/);
    expect(block).toMatch(/\.wp-pct \{[^}]*text-align:\s*right/);
    expect(block).toMatch(/font-variant-numeric:\s*tabular-nums/);
  });
  it("no text of the section overflows sideways by rule: the lines wrap and measure at most 640 px", () => {
    expect(block).toMatch(/max-width:\s*640px/);
    expect(block).not.toMatch(/white-space:\s*nowrap[^}]*\}[^{]*\.wp-(play|chance|help)/);
  });
  it("the line is chalk on every matchup (one rule, no per-team stroke)", () => {
    expect(block).toMatch(/\.wp-line \{[^}]*stroke:\s*var\(--chalk\)/);
    expect(block).not.toMatch(/\.wp-line[^{]*\{[^}]*--team/);
  });
});

// ---------------------------------------------------------------- WPC1, WP28: where the words and the section may appear

/** Every string literal and template text in a TypeScript source, with the enclosing named function or method. */
function literals(file: string): { text: string; where: string }[] {
  const src = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const out: { text: string; where: string }[] = [];
  const nameOf = (n: ts.Node): string => {
    for (let p: ts.Node | undefined = n; p !== undefined; p = p.parent) {
      if ((ts.isMethodDeclaration(p) || ts.isFunctionDeclaration(p)) && p.name !== undefined) return p.name.getText();
      if (ts.isVariableDeclaration(p) && p.initializer !== undefined && (ts.isArrowFunction(p.initializer) || ts.isFunctionExpression(p.initializer))) return p.name.getText();
    }
    return "(module)";
  };
  const visit = (n: ts.Node): void => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.push({ text: n.text, where: nameOf(n) });
    else if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) out.push({ text: n.text, where: nameOf(n) });
    ts.forEachChild(n, visit);
  };
  visit(src);
  return out;
}
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : n.endsWith(".ts") ? [join(d, n)] : []));

/** A source file's path under src, with forward slashes on every platform. */
const rel = (f: string): string => relative(appSrc, f).split(sep).join("/");

describe("WP28 and WPC1 the phrase and the section appear only on the post-game screens", () => {
  const files = walk(appSrc);
  const phrase = /win probability|chance to win/i;

  it("the user-facing phrase is a string literal in wpchart.ts only; no other source file in the app writes it", () => {
    const hits = files.flatMap((f) => literals(f).filter((l) => phrase.test(l.text)).map((l) => `${rel(f)}: ${l.text.slice(0, 60)}`));
    const outside = hits.filter((h) => !h.startsWith("ui/wpchart.ts") && !h.startsWith("ui/wpWire.ts"));
    // The engine files write it only in a console warning for a missing wp.json, which is never shown on a screen.
    expect(outside.filter((h) => !/did not load|games will have no win probability/.test(h))).toEqual([]);
    expect(hits.some((h) => h.startsWith("ui/wpchart.ts"))).toBe(true);
  });

  it("the section is built from two places only: the Final screen's body and the franchise box score's sheet", () => {
    const calls: string[] = [];
    for (const f of files) {
      const src = ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true);
      const visit = (n: ts.Node): void => {
        if (ts.isCallExpression(n) && /^(wpSectionFor|wpLoading|wpUnavailable|wpChart)$/.test(n.expression.getText())) {
          let where = "(module)";
          for (let p: ts.Node | undefined = n.parent; p !== undefined; p = p.parent) if (ts.isMethodDeclaration(p) || ts.isFunctionDeclaration(p)) {
            where = p.name?.getText() ?? where;
            break;
          }
          calls.push(`${rel(f)}:${where}`);
        }
        ts.forEachChild(n, visit);
      };
      visit(src);
    }
    const outside = calls.filter((c) => !c.startsWith("ui/wpchart.ts"));
    expect([...new Set(outside)].sort()).toEqual(["ui/app.ts:withWp", "ui/app.ts:wpEnd"]);
  });

  it("wpEnd is called only from the Final screen's body (endBody) and withWp only from the franchise box score's sheet", () => {
    const src = ts.createSourceFile("app.ts", readFileSync(join(appSrc, "ui/app.ts"), "utf8"), ts.ScriptTarget.Latest, true);
    const callers: Record<string, Set<string>> = { wpEnd: new Set(), withWp: new Set() };
    const visit = (n: ts.Node): void => {
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.expression.kind === ts.SyntaxKind.ThisKeyword && n.expression.name.text in callers) {
        let where = "(module)";
        for (let p: ts.Node | undefined = n.parent; p !== undefined; p = p.parent) if (ts.isMethodDeclaration(p)) {
          where = p.name.getText();
          break;
        }
        callers[n.expression.name.text]?.add(where);
      }
      ts.forEachChild(n, visit);
    };
    visit(src);
    expect([...(callers["wpEnd"] as Set<string>)]).toEqual(["endBody"]);
    expect((callers["withWp"] as Set<string>).size).toBe(1);
    const sheet = [...(callers["withWp"] as Set<string>)][0] as string;
    const text = readFileSync(join(appSrc, "ui/app.ts"), "utf8");
    // The one caller builds the franchise box sheet, whose result view is the overlay "fBox".
    expect(text.slice(text.indexOf(`private ${sheet}`) - 200, text.indexOf(`private ${sheet}`) + 3000)).toMatch(/fBox|box-sheet|SeasonResult/);
  });

  it("halftime, the in-game box score and a final game's Last play details never show the phrase or the section", () => {
    const g = simGame(1, "home");
    const hh = appHarness({ matchup: g.matchup, human: "home", events: [...g.events] });
    Object.assign(hh.app, { stack: [{ id: "game" }, { id: "end" }], client: { send: () => undefined }, render: () => undefined, reducedQuery: { matches: true } });
    hh.call("onWorker", { t: WP_WIRE.quickPush, seed: g.matchup.seed, reply: CLOSE });
    Object.assign(hh.app, { box: null });
    const state = { ...(g.state as object), score: FINAL(CLOSE), result: { winner: "home" } };
    Object.assign(hh.game, { state });
    let built = 0;
    for (const top of [{ id: "halftime", done: () => undefined }, { id: "box", tab: "Team" }, { id: "box", tab: "Players" }, { id: "pause" }]) {
      Object.assign(hh.app, { stack: [{ id: "game" }, top] });
      const root = new FakeEl("div");
      try {
        root.append(...hh.call<FakeEl[]>("screenBody", top));
        built++;
      } catch {
        continue; // a screen this harness cannot build shows nothing here; the static checks above cover it
      }
      expect(root.textContent, top.id).not.toMatch(phrase);
      expect(root.querySelectorAll(".wp-section"), top.id).toHaveLength(0);
    }
    expect(built, "the harness built too few screens for this check to mean anything").toBeGreaterThanOrEqual(2);
  });

  it("the existing bans stay: the draft recap's 'no win probability' assertion is untouched", () => {
    const text = readFileSync(join(root, "packages/app/test/m4-screens-slice2.spec.test.ts"), "utf8");
    expect(text).toContain("not.toMatch(/\\bgrade\\b|\\bprojected\\b|win probability|favou?rite/i)");
  });
});

// ---------------------------------------------------------------- TIE and loading end to end (WPC4's tie)

describe("a tie reads 50% and 50% on the last point and 'Tie.' on the card", () => {
  it("the engineer's fixture and a real overtime tie from the sim", () => {
    const hold = newWpHold();
    const root = el(wpSectionFor(hold, "t", TIE, gameOf(TIE)));
    hold.live?.select(TIE.points.length - 1);
    expect(root.querySelectorAll(".wp-pct").map((e) => e.textContent)).toEqual(["50%", "50%"]);
    expect(root.querySelector(".wp-chance")?.textContent).toMatch(/Tie\.$/);
    let tie: WinProbabilitySeries | null = null;
    for (let seed = 276; seed <= 276 && tie === null; seed++) {
      const s = real(seed);
      if (s.result === "tie") tie = s;
    }
    expect(tie, "seed 276 is no longer an overtime tie; pick another").not.toBeNull();
    const t = tie as WinProbabilitySeries;
    expect(checkSeries(t, { score: gameOf(t).score }).ok).toBe(true);
    expect(wpCard(t, t.points.length - 1, gameOf(t), -1).chance).toMatch(/Tie\.$/);
  });
});

describe("WPC13 the chart adds no decision (decision 13 house counting)", () => {
  it("the Final and box screens keep their rows; the chart counts once on top, within the seven-choice cap", () => {
    // Decision 13: quick play Final is Box score, Rematch, New matchup, Esc plus the chart (5); a franchise Final is Box score, Continue plus the chart (3).
    expect(endScreen().rows.map((r) => r.label)).toEqual(["Box score", "Rematch", "New matchup", "Main menu"]);
    expect(endScreen().rows.length + 1).toBe(5);
    expect(endScreen({ franchise: true }).rows.map((r) => r.label)).toEqual(["Box score", "Continue"]);
    expect(endScreen({ franchise: true }).rows.length + 1).toBe(3);
    for (const m of [endScreen(), endScreen({ franchise: true }), boxScreen("Team")]) expect(m.rows.length + 1, m.id).toBeLessThanOrEqual(7);
  });
  it("the section is one control, a slider, in every state; the step buttons are its own and no screen row is added", () => {
    const s = CLOSE;
    const ready = el(wpSectionFor(newWpHold(), "w13", s, gameOf(s)));
    const sliders = (x: FakeEl): number => x.querySelectorAll(".wp-plot").filter((e) => e.getAttribute("role") === "slider").length;
    expect(sliders(ready)).toBe(1);
    const loading = el(wpSectionFor(newWpHold(), "w13l", null, gameOf(s)));
    expect(sliders(loading)).toBe(0);
  });
});
