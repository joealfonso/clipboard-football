// Win probability, M2 acceptance criteria (docs/specs/m3-win-probability.md WP4, WP5, WP9 to WP18,
// WP20, WP21). Written from the spec's data contract, not from series.ts: the settled state, the point
// count, the terminal values and the "before" and "after" moments are recomputed here from the record's
// own events with independent code. The model is trusted only through its own golden states (wp.json).

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { parseWpModel } from "../../../shared/src/wp-schema";
import type { WinProbabilitySeries, WpPoint, WpState } from "../../../shared/src/franchise";
import { recordDigest } from "../../src/franchise/games";
import { gamePlayers, recordOf, startGame, stepGame, type GameRecord } from "../../src/loop/play";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../src/loop/league";
import { Rng } from "../../src/rng";
import { exp } from "../../src/wp/exp";
import { wpLogit, winProbability } from "../../src/wp/model";
import { gameFrame, snapshotWinProbability, winProbabilitySeries } from "../../src/wp/series";
import { toPermille } from "../../src/wp/model";
import { data, game, kit, model, series, snaps, stub } from "./wp-support";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const here = dirname(fileURLToPath(import.meta.url));
const simSrc = resolve(here, "../../src");
const repo = resolve(simSrc, "../../..");
type PlayEvent = Extract<GameRecord["events"][number], { t: "play" }>;

const N = 1000;

// ---------------------------------------------------------------- the model, through its own golden states

describe("the evaluator agrees with the pipeline's fit (wp.json golden states)", () => {
  it("every golden state's logit matches within 1e-9", () => {
    expect(model.golden.length).toBeGreaterThanOrEqual(20);
    for (const g of model.golden) expect(Math.abs(wpLogit(g.state, model) - g.logit), JSON.stringify(g.state)).toBeLessThan(1e-9);
  });
  it("the golden grid reaches overtime, neutral sites, both home flags and kneel-out states", () => {
    expect(model.golden.some((g) => g.state.ot === 1)).toBe(true);
    expect(new Set(model.golden.map((g) => g.state.home))).toEqual(new Set([-1, 0, 1]));
    expect(model.golden.some((g) => g.state.margin > 0 && g.state.secs < 100)).toBe(true);
  });
});

// ---------------------------------------------------------------- WP4: symmetry

const st = (o: Partial<WpState> = {}): WpState => ({ margin: 0, secs: 1800, ot: 0, ydl: 60, down: 1, dist: 10, pto: 3, dto: 3, home: 0, ...o });

describe("WP4 symmetry", () => {
  it("a neutral site's mirrored game state returns 1 minus the original, on every sampled snapshot of real games", () => {
    let n = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const record = game(seed);
      const f = gameFrame(record);
      for (const e of snaps(record)) {
        const b = e.before;
        const other = b.possession === "home" ? "away" : "home";
        // The mirror image: the teams swap places in the score, the timeouts and who has the ball.
        const mirror = {
          ...b,
          possession: other,
          score: { home: b.score.away, away: b.score.home },
          timeouts: { home: b.timeouts.away, away: b.timeouts.home },
        } as typeof b;
        const p = snapshotWinProbability(b, model, f, true);
        const q = snapshotWinProbability(mirror, model, f, true);
        expect(Math.abs(p + q - 1), `seed ${seed}`).toBeLessThan(1e-9);
        n++;
      }
    }
    expect(n).toBeGreaterThan(1500);
  });
  it("with a home term, the same swap with the home flag flipped mirrors: the home term is odd in the flag", () => {
    for (const secs of [3000, 900, 120, 30])
      for (const margin of [-10, -3, 0, 3, 10])
        for (const down of [1, 4]) {
          const [up, mid, dn] = [1, 0, -1].map((home) => wpLogit(st({ secs, margin, down, home }), model));
          expect((up as number) - (mid as number) + ((dn as number) - (mid as number))).toBeCloseTo(0, 9);
          expect(up as number).toBeGreaterThan(mid as number);
        }
  });
  it("the start point is exactly 500 on a neutral site and favors home otherwise", () => {
    const record = game(1);
    expect(series(record, true).points[0]?.wp).toBe(500);
    expect(series(record, false).points[0]?.wp).toBeGreaterThan(500);
    expect(series(record, false).points[0]?.wp).toBeLessThan(700);
  });
});

// ---------------------------------------------------------------- WP5: monotonicity (time rule narrowed by the lead 2026-12-19)

const SECS = Array.from({ length: 72 }, (_, i) => 5 + i * 50); // least time first, 5 s to 3555 s
const LEADS = Array.from({ length: 30 }, (_, i) => i + 1);

function eachFieldAndClock(f: (o: { ydl: number; down: number; dist: number; pto: number; dto: number; home: number }) => void): void {
  for (const ydl of [3, 25, 50, 75, 97])
    for (const [down, dist] of [[1, 10], [2, 3], [3, 7], [4, 1], [4, 12]] as const)
      for (const pto of [0, 1, 3])
        for (const dto of [0, 3])
          for (const home of [-1, 0, 1]) f({ ydl, down, dist, pto, dto, home });
}

describe("WP5 monotonicity on a sampled grid", () => {
  it("a larger lead never lowers the leading team's WP (the possessing team leading, or trailing by less)", () => {
    const bad: string[] = [];
    eachFieldAndClock((o) => {
      for (const secs of SECS.filter((_, i) => i % 3 === 0)) {
        let prev = Number.NEGATIVE_INFINITY;
        for (let m = -30; m <= 30; m++) {
          const p = winProbability(st({ ...o, secs, margin: m }), model);
          // Across 0 the step from level to a one-point lead is a larger lead too; it is checked as part of the walk.
          if (p < prev - 1e-12) bad.push(`margin ${m - 1} to ${m}, secs ${secs}, ${JSON.stringify(o)}: ${(prev - p).toExponential(2)}`);
          prev = p;
        }
      }
    });
    expect(bad.slice(0, 5), `${bad.length} violations`).toEqual([]);
  });

  /**
   * The rule: less time with a lead never lowers the leader's WP. Walking from least time to most, `prev` is
   * the value with less time, so any step where more time RAISES the leader's WP (leader > prev) breaks it.
   * The leader's WP is the possessing team's when it leads, 1 minus it when the trailing team has the ball.
   */
  function moreTimeHelpsLeader(margins: readonly number[], leaderHasBall: boolean): string[] {
    const bad: string[] = [];
    eachFieldAndClock((o) => {
      for (const m of margins) {
        let prev: number | null = null;
        for (const secs of SECS) {
          const p = winProbability(st({ ...o, secs, margin: leaderHasBall ? m : -m }), model);
          const leader = leaderHasBall ? p : 1 - p;
          if (prev !== null && leader > prev + 1e-12) bad.push(`lead ${m}, ${JSON.stringify(o)}: ${secs - 50} s to ${secs} s raised the leader by ${(leader - prev).toExponential(2)}`);
          prev = leader;
        }
      }
    });
    return bad;
  }

  it("less time with a lead never lowers it when the trailing team needs more than one score (deficit of 9 or more)", () => {
    const bad = moreTimeHelpsLeader(LEADS.filter((m) => m >= 9), false);
    expect(bad.slice(0, 5), `${bad.length} violations`).toEqual([]);
  });
  it("less time with a lead never lowers it when the leader has the ball and leads by two or more", () => {
    const bad = moreTimeHelpsLeader(LEADS.filter((m) => m >= 2), true);
    expect(bad.slice(0, 5), `${bad.length} violations`).toEqual([]);
  });
  it("less time with a one-point lead never lowers it when the leader has the ball (the ruling's text, held as written)", () => {
    const bad = moreTimeHelpsLeader([1], true);
    expect(bad.slice(0, 5), `${bad.length} violations`).toEqual([]);
  });

  it("a first and 10 at the opponent's 5 is at least a first and 10 at the offense's own 5, same score and time", () => {
    const bad: string[] = [];
    for (let m = -30; m <= 30; m++)
      for (const secs of SECS)
        for (const pto of [0, 3])
          for (const dto of [0, 3])
            for (const home of [-1, 0, 1]) {
              const near = winProbability(st({ margin: m, secs, ydl: 5, down: 1, dist: 10, pto, dto, home }), model);
              const far = winProbability(st({ margin: m, secs, ydl: 95, down: 1, dist: 10, pto, dto, home }), model);
              if (near < far - 1e-12) bad.push(`margin ${m}, secs ${secs}: ${(far - near).toExponential(2)}`);
            }
    expect(bad.slice(0, 5), `${bad.length} violations`).toEqual([]);
  });
});

// ---------------------------------------------------------------- a thousand games, checked against their own records

const fixtures: {
  tie?: GameRecord;
  otHome?: GameRecord;
  twoPoint?: GameRecord;
  safety?: GameRecord;
  kickReturn?: GameRecord;
  kick?: GameRecord;
} = {};
const problems = { shape: [] as string[], ends: [] as string[], count: [] as string[], settled: [] as string[], range: [] as string[], text: [] as string[] };
let pointsTotal = 0;
let games = 0;
let otGames = 0;
let timeoutExempt = 0;
const kneelPairs: { seed: number; index: number; before: number; after: number; leaderIsHome: boolean }[] = [];

/** The score at the settled state after scrimmage event k, from the record's own events: the next scrimmage snap's before, else the final. */
function settledScore(record: GameRecord, k: number): { home: number; away: number } {
  for (let j = k + 1; j < record.events.length; j++) {
    const e = record.events[j] as GameRecord["events"][number];
    if (e.t === "play" && e.before.phase === "scrimmage") return e.before.score;
  }
  return record.final.score;
}

const regulationSeconds = 3600;

beforeAll(() => {
  for (let seed = 1; seed <= N; seed++) {
    const record = game(seed);
    const s = series(record);
    games++;
    const plays = record.events.flatMap((e, k) => (e.t === "play" && e.before.phase === "scrimmage" ? [{ e, k }] : []));
    pointsTotal += s.points.length;
    const note = (kind: keyof typeof problems, msg: string): void => void problems[kind].push(`seed ${seed}: ${msg}`);

    // WP11 shape
    const p0 = s.points[0] as WpPoint;
    if (p0.kind !== "start" || p0.index !== 0 || p0.down !== 0 || p0.score.home !== 0 || p0.score.away !== 0 || p0.possession !== null || p0.period !== 1) note("shape", "start point");
    if (s.points.some((p, i) => p.index !== i)) note("shape", "index gap");
    if (s.points.some((p, i) => i > 0 && p.elapsed < (s.points[i - 1] as WpPoint).elapsed)) note("shape", "elapsed went down");
    if (s.points.some((p, i) => i > 0 && p.kind !== "play")) note("shape", "kind");
    // WP13 one point per scrimmage snap
    if (s.points.length - 1 !== plays.length) note("count", `${s.points.length - 1} points, ${plays.length} scrimmage plays`);
    plays.forEach(({ e, k }, i) => {
      const p = s.points[i + 1] as WpPoint | undefined;
      if (p === undefined) return;
      if (p.period !== e.before.period || p.clock !== e.before.clock) note("shape", `point ${i + 1} period/clock`);
      if (p.possession !== e.before.possession || p.down !== e.before.down || p.distance !== e.before.distance || p.spot !== e.before.spot || p.goalToGo !== e.before.goalToGo) note("shape", `point ${i + 1} situation is not the before state`);
      const want = settledScore(record, k);
      if (p.score.home !== want.home || p.score.away !== want.away) note("settled", `point ${i + 1} score ${p.score.away}-${p.score.home}, settled ${want.away}-${want.home}`);
      // The play's own line first; a try or kickoff stepped past that changed the score is named in a suffix after it.
      const folded = want.home !== e.after.score.home || want.away !== e.after.score.away;
      if (!p.text.startsWith(stub(e))) note("text", `point ${i + 1} does not start with the play's line`);
      else if (folded && p.text === stub(e)) note("text", `point ${i + 1} folded a score and names none`);
      else if (!folded && p.text !== stub(e)) note("text", `point ${i + 1} has a suffix with no score change`);
      if (i + 1 < s.points.length - 1 && (p.wp < 1 || p.wp > 999 || !Number.isInteger(p.wp))) note("range", `point ${i + 1} wp ${p.wp}`);
    });
    // WP12 ends
    const last = s.points[s.points.length - 1] as WpPoint;
    const w = record.final.result?.winner;
    const want = w === "home" ? 1000 : w === "away" ? 0 : 500;
    if (last.wp !== want) note("ends", `last wp ${last.wp}, want ${want}`);
    if (s.result !== (w === null || w === undefined ? "tie" : w)) note("ends", `result ${s.result}`);
    if (last.score.home !== record.final.score.home || last.score.away !== record.final.score.away) note("ends", "last score is not the final score");
    if (s.seed !== record.seed || s.teams.home !== record.teams.home || s.teams.away !== record.teams.away) note("ends", "seed or teams");
    if (record.final.period > 4) otGames++;

    // Fixtures for WP12, WP14 (kept once each)
    if (w === null && fixtures.tie === undefined && record.final.period > 4) fixtures.tie = record;
    if (w === "home" && record.final.period > 4 && fixtures.otHome === undefined) fixtures.otHome = record;
    for (const e of record.events) {
      if (e.t !== "play") continue;
      const gd = (t: "home" | "away"): number => e.after.score[t] - e.before.score[t];
      if (e.before.phase === "try" && (gd("home") === 2 || gd("away") === 2) && fixtures.twoPoint === undefined) fixtures.twoPoint = record;
      if (e.before.phase === "try" && (gd("home") === 1 || gd("away") === 1) && fixtures.kick === undefined) fixtures.kick = record;
      if (e.before.phase === "scrimmage" && Math.abs(gd("home") - gd("away")) === 2 && fixtures.safety === undefined) fixtures.safety = record;
      if (e.before.phase === "kickoff" && (gd("home") >= 6 || gd("away") >= 6) && fixtures.kickReturn === undefined) fixtures.kickReturn = record;
    }

    // WP16: the leader kneeling in the last two minutes
    plays.forEach(({ e, k }, i) => {
      // Fourth-down kneels hand the ball over (the sim's coach does it); they are not kneel-outs.
      if (e.play.kind !== "kneel" || e.before.period !== 4 || e.before.clock > 120 || e.before.down === 4) return;
      const poss = e.before.possession;
      const other = poss === "home" ? "away" : "home";
      if (e.before.score[poss] <= e.before.score[other]) return; // the kneeling team leads
      // Ruled 2026-12-20: a kneel followed by a timeout is exempt (a stopped clock really lowers the leader's chance). Nothing else is.
      let j = k + 1;
      let timeoutAfter = false;
      for (; j < record.events.length; j++) {
        const nx = record.events[j] as GameRecord["events"][number];
        if (nx.t === "play" && nx.before.phase === "scrimmage") break; // the next snap ends the look
        if (nx.t === "timeout") timeoutAfter = true;
      }
      if (timeoutAfter) {
        timeoutExempt++;
        return;
      }
      const prev = s.points[i] as WpPoint;
      const cur = s.points[i + 1] as WpPoint;
      const lead = (x: WpPoint): number => (poss === "home" ? x.wp : 1000 - x.wp);
      kneelPairs.push({ seed, index: i + 1, before: lead(prev), after: lead(cur), leaderIsHome: poss === "home" });
    });
  }
});

describe("WP11 shape over 1,000 sim games", () => {
  it("start point, indices, elapsed, situation before the snap, score at the settled state, text from describe", () => {
    expect(games).toBe(N);
    expect(problems.shape.slice(0, 5)).toEqual([]);
    expect(problems.settled.slice(0, 5)).toEqual([]);
    expect(problems.text.slice(0, 5)).toEqual([]);
  });
  it("a game has a plausible number of points (the spec's 'about 150' is not asserted; it must be well above 100)", () => {
    expect(pointsTotal / N).toBeGreaterThan(100);
    expect(pointsTotal / N).toBeLessThan(300);
  });
});

describe("WP12 ends", () => {
  it("the last point is 1000, 0 or 500 by the result and result agrees; every other point is an integer from 1 to 999", () => {
    expect(problems.ends.slice(0, 5)).toEqual([]);
    expect(problems.range.slice(0, 5)).toEqual([]);
  });
  it("a fixture with an overtime tie ends at 500, one with a home win in overtime ends at 1000", () => {
    expect(fixtures.tie, "no overtime tie in 1,000 sim games").toBeDefined();
    const t = series(fixtures.tie as GameRecord);
    expect(t.result).toBe("tie");
    expect(t.points.at(-1)?.wp).toBe(500);
    expect(t.points.slice(0, -1).every((p) => p.wp >= 1 && p.wp <= 999)).toBe(true);
    expect(fixtures.otHome, "no home overtime win in 1,000 sim games").toBeDefined();
    const w = series(fixtures.otHome as GameRecord);
    expect(w.result).toBe("home");
    expect(w.points.at(-1)?.wp).toBe(1000);
  });
});

describe("WP13 one point per scrimmage snap", () => {
  it("points minus one equals the scrimmage play events, for every one of 1,000 games; no try or kickoff has a point", () => {
    expect(problems.count.slice(0, 5)).toEqual([]);
  });
});

describe("WP14 settling", () => {
  const fixtureSeries = (r: GameRecord | undefined): { record: GameRecord; s: WinProbabilitySeries } => {
    expect(r, "fixture not found in 1,000 sim games").toBeDefined();
    return { record: r as GameRecord, s: series(r as GameRecord) };
  };
  /** The scrimmage play (record index k, point i) whose settled score first includes a try or kickoff score. */
  function scoringPlays(record: GameRecord, s: WinProbabilitySeries): { k: number; point: WpPoint; e: PlayEvent }[] {
    const out: { k: number; point: WpPoint; e: PlayEvent }[] = [];
    let i = 0;
    record.events.forEach((e, k) => {
      if (e.t !== "play" || e.before.phase !== "scrimmage") return;
      i++;
      const settled = settledScore(record, k);
      const before = e.before.score;
      if (settled.home !== before.home || settled.away !== before.away) out.push({ k, point: s.points[i] as WpPoint, e });
    });
    return out;
  }
  it("a touchdown with a kick: the point carries 7, and its wp is the model's value at the next scrimmage state", () => {
    const { record, s } = fixtureSeries(fixtures.kick);
    const f = gameFrame(record);
    let checked = 0;
    for (const { k, point, e } of scoringPlays(record, s)) {
      const gain = Math.max(point.score.home - e.before.score.home, point.score.away - e.before.score.away);
      if (gain !== 7) continue;
      const next = record.events.slice(k + 1).find((x): x is PlayEvent => x.t === "play" && x.before.phase === "scrimmage");
      if (next === undefined) continue;
      expect(point.wp).toBe(toPermille(snapshotWinProbability(next.before, model, f, false), model));
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });
  it("a touchdown with a two-point try: the point carries 8", () => {
    const { record, s } = fixtureSeries(fixtures.twoPoint);
    const gains = scoringPlays(record, s).map(({ point, e }) => Math.max(point.score.home - e.before.score.home, point.score.away - e.before.score.away));
    expect(gains).toContain(8);
  });
  it("a safety: the point carries the 2 points to the defense, with no try or kickoff of its own", () => {
    const { record, s } = fixtureSeries(fixtures.safety);
    const safeties = scoringPlays(record, s).filter(({ e }) => Math.abs(e.after.score.home - e.before.score.home - (e.after.score.away - e.before.score.away)) === 2);
    expect(safeties.length).toBeGreaterThan(0);
    for (const { point, e } of safeties) {
      const def = e.before.possession === "home" ? "away" : "home";
      expect(point.score[def] - e.before.score[def]).toBeGreaterThanOrEqual(2);
    }
    expect(s.points.length - 1).toBe(snaps(record).length);
  });
  it("a returned kickoff has no point of its own; its score is folded into the previous scoring play's point", () => {
    const { record, s } = fixtureSeries(fixtures.kickReturn);
    expect(s.points.length - 1).toBe(snaps(record).length);
    let found = 0;
    record.events.forEach((e, k) => {
      if (e.t !== "play" || e.before.phase !== "kickoff") return;
      const gd = Math.max(e.after.score.home - e.before.score.home, e.after.score.away - e.before.score.away);
      if (gd < 6) return;
      // The last scrimmage play before this kickoff owns the fold.
      let prevK = -1;
      for (let j = k - 1; j >= 0; j--) {
        const x = record.events[j] as GameRecord["events"][number];
        if (x.t === "play" && x.before.phase === "scrimmage") {
          prevK = j;
          break;
        }
      }
      const idx = record.events.slice(0, prevK + 1).filter((x) => x.t === "play" && x.before.phase === "scrimmage").length;
      const point = s.points[idx] as WpPoint;
      // The point shows the settled score, which already holds the return touchdown and its try.
      expect(point.score.home).toBeGreaterThanOrEqual(e.after.score.home);
      expect(point.score.away).toBeGreaterThanOrEqual(e.after.score.away);
      found++;
    });
    expect(found).toBeGreaterThan(0);
  });
});

describe("WP15 neutral site", () => {
  it("the flag is carried and the home term is zero: the start is exactly 500", () => {
    const r = game(5);
    expect(series(r, true).neutralSite).toBe(true);
    expect(series(r, false).neutralSite).toBe(false);
    expect(series(r, true).points[0]?.wp).toBe(500);
  });
  it("with the flag off the home team is favored at the same state: every non-final point is at least the neutral one", () => {
    for (const seed of [2, 3, 4]) {
      const r = game(seed);
      const a = series(r, true).points;
      const b = series(r, false).points;
      expect(a.length).toBe(b.length);
      let strictly = 0;
      for (let i = 0; i < a.length - 1; i++) {
        expect((b[i] as WpPoint).wp, `seed ${seed} point ${i}`).toBeGreaterThanOrEqual((a[i] as WpPoint).wp);
        if ((b[i] as WpPoint).wp > (a[i] as WpPoint).wp) strictly++;
      }
      expect(strictly).toBeGreaterThan(a.length / 2);
      expect(a.at(-1)?.wp).toBe(b.at(-1)?.wp);
    }
  });
});

describe("WP16 kneels", () => {
  it("a leader's kneel in the last two minutes never lowers his WP", () => {
    expect(kneelPairs.length, "no late kneel by a leader in 1,000 sim games").toBeGreaterThan(50);
    expect(timeoutExempt, "the timeout exemption must stay narrow (about 5% of kneels: 68 of 1,287)").toBeLessThan((kneelPairs.length + timeoutExempt) / 10);
    const bad = kneelPairs.filter((k) => k.after < k.before);
    expect(bad.slice(0, 5), `${bad.length} of ${kneelPairs.length} kneel points dropped the leader's WP`).toEqual([]);
  });
  it("a half that ends with no time left creates no extra point (counts match, WP13) and the last point is terminal", () => {
    expect(problems.count).toEqual([]);
  });
});

describe("WP17 overtime", () => {
  it("overtime points have period 5 or more, elapsed past regulation, and wp 1 to 999 at the first overtime snap", () => {
    expect(otGames).toBeGreaterThan(10);
    for (const r of [fixtures.tie, fixtures.otHome]) {
      const s = series(r as GameRecord);
      const ot = s.points.filter((p) => p.period >= 5);
      expect(ot.length).toBeGreaterThan(0);
      const firstOt = ot[0] as WpPoint;
      expect(firstOt.elapsed).toBeGreaterThanOrEqual(regulationSeconds);
      expect((s.points[firstOt.index - 1] as WpPoint).elapsed).toBeLessThanOrEqual(regulationSeconds);
      expect(firstOt.wp).toBeGreaterThanOrEqual(1);
      expect(firstOt.wp).toBeLessThanOrEqual(999);
      // Overtime's period length is read from the record's clock: regular season is 10 minutes.
      expect(Math.max(...ot.map((p) => p.elapsed - regulationSeconds))).toBeLessThanOrEqual(600);
    }
  });
  it("a postseason overtime period is 15 minutes: elapsed runs past 10 minutes into overtime", () => {
    let found: GameRecord | undefined;
    for (let seed = 1; seed <= 600 && found === undefined; seed++) {
      const r = game(seed, "postseason");
      if (r.final.period > 4) found = r;
    }
    expect(found, "no postseason overtime in 600 games").toBeDefined();
    const s = series(found as GameRecord);
    const otElapsed = s.points.filter((p) => p.period >= 5).map((p) => p.elapsed - regulationSeconds);
    expect(Math.max(...otElapsed)).toBeLessThanOrEqual(900);
    const clocks = s.points.filter((p) => p.period === 5).map((p) => p.clock);
    expect(Math.max(...clocks)).toBe(900);
  });
});

// ---------------------------------------------------------------- WP9, WP10, WP18, WP20, WP21

describe("WP9 determinism", () => {
  it("the same record gives a byte-identical series twice", () => {
    const r = game(7);
    expect(JSON.stringify(series(r))).toBe(JSON.stringify(series(r)));
    expect(JSON.stringify(series(game(7)))).toBe(JSON.stringify(series(r)));
  });
  it("a fresh process gives the same bytes (scripts/game/wp-series.ts, the app's play text)", () => {
    const run = (): string => {
      const out = spawnSync(process.execPath, ["--import", "./scripts/engine/register.mjs", "scripts/game/wp-series.ts", "--seed", "7", "--format", "json"], { cwd: repo, encoding: "utf8", maxBuffer: 1 << 26 });
      expect(out.status, out.stderr).toBe(0);
      return out.stdout;
    };
    const a = run();
    expect(a.length).toBeGreaterThan(1000);
    expect(run()).toBe(a);
    const parsed = JSON.parse(a) as WinProbabilitySeries;
    expect(parsed.seed).toBe(7);
    expect(parsed.points.map((p) => p.wp)).toEqual(series(game(7)).points.map((p) => p.wp));
  });
});

describe("WP10 no feedback", () => {
  it("for 100 seeds the record's digest and JSON are identical before and after computing the series", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const r = game(seed);
      const json = JSON.stringify(r);
      const digest = recordDigest(r);
      series(r);
      series(r, true);
      expect(recordDigest(r), `seed ${seed}`).toBe(digest);
      expect(JSON.stringify(r), `seed ${seed}`).toBe(json);
    }
  });
  it("a game played with the win probability evaluated after every step matches one where it never is", () => {
    const coach = averageCoachFor(data);
    const { teams } = leagueFromSeed(data, 2026);
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const setup = setupGame(teams, 2026, seed, () => coach);
      const play = (evaluate: boolean): string => {
        const rng = Rng.fromSeed(seed);
        const players = gamePlayers(setup, kit.data);
        let run = startGame(setup, kit.data, rng);
        let evaluated = 0;
        while (run.state.phase !== "final") {
          run = stepGame(run, setup, kit, players, rng);
          const last = run.events.at(-1);
          if (evaluate && last !== undefined && last.t === "play" && last.after.phase === "scrimmage") {
            snapshotWinProbability(last.after, model, { regulationPeriods: 4, periodSeconds: 900, overtimeSeconds: new Map() }, false);
            evaluated++;
          }
        }
        if (evaluate) expect(evaluated).toBeGreaterThan(50);
        return JSON.stringify(recordOf(run, setup, kit.data));
      };
      expect(play(true), `seed ${seed}`).toBe(play(false));
    }
  });
  it("no file under engine, game, loop, caller, live or playbook imports the wp directory; franchise reaches it only from games.ts", () => {
    const importsWp = (file: string, text?: string): boolean =>
      ts.preProcessFile(text ?? readFileSync(file, "utf8"), true, true).importedFiles.some((i) => resolve(dirname(file), i.fileName).startsWith(join(simSrc, "wp")) || /(^|\/)wp(\/|$)/.test(i.fileName));
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : n.endsWith(".ts") ? [join(d, n)] : []));
    for (const dir of ["engine", "game", "loop", "caller", "live", "playbook"]) {
      const files = walk(join(simSrc, dir));
      expect(files.length, dir).toBeGreaterThan(0);
      expect(files.filter((f) => importsWp(f)), dir).toEqual([]);
    }
    const franchise = walk(join(simSrc, "franchise")).filter((f) => importsWp(f));
    expect(franchise.map((f) => f.slice(simSrc.length + 1).split(sep).join("/"))).toEqual(["franchise/games.ts"]);
    // The checker can fail: it flags a file that does import wp.
    expect(importsWp(join(simSrc, "engine/x.ts"), 'import { winProbability } from "../wp/model";')).toBe(true);
    expect(importsWp(join(simSrc, "engine/x.ts"), 'export { exp } from "../wp";')).toBe(true);
    expect(importsWp(join(simSrc, "engine/x.ts"), 'import { Rng } from "../rng";')).toBe(false);
  });
});

describe("WP18 a missing or invalid model, or a record that is not a finished game", () => {
  it("an invalid wp.json is refused by the loader's schema; a record that is not final returns an error value, never a throw", () => {
    const good = JSON.parse(readFileSync(join(repo, "data/game/wp.json"), "utf8")) as Record<string, unknown>;
    expect(() => parseWpModel(good)).not.toThrow();
    const noCoef = { ...good };
    delete noCoef["coefficients"];
    expect(() => parseWpModel(noCoef)).toThrow();
    expect(() => parseWpModel({ ...good, coefficients: [1] })).toThrow();
    expect(() => parseWpModel({ ...good, clamp: [900, 100] })).toThrow();
    expect(() => parseWpModel(null)).toThrow();
    const r = game(3);
    const json = JSON.stringify(r);
    const unfinished = { ...r, final: { ...r.final, phase: "scrimmage", result: null } } as unknown as GameRecord;
    expect(winProbabilitySeries(unfinished, model, { neutralSite: false, describe: stub })).toEqual({ ok: false, error: "notFinal" });
    const noSnaps = { ...r, events: r.events.slice(0, 1) } as GameRecord;
    const res = winProbabilitySeries(noSnaps, model, { neutralSite: false, describe: stub });
    expect(res.ok).toBe(false);
    expect(JSON.stringify(r)).toBe(json);
  });
});

describe("WP20 platform", () => {
  it("exp is plain JS and agrees with Math.exp to a few ulps across the range the model uses", () => {
    let worst = 0;
    for (let x = -12; x <= 12; x += 0.0137) {
      const rel = Math.abs(exp(x) - Math.exp(x)) / Math.exp(x);
      worst = Math.max(worst, rel);
    }
    expect(worst).toBeLessThan(1e-15);
  });
  it("the evaluator and the series builder call no platform exp, log or pow", () => {
    for (const f of ["model.ts", "series.ts"]) {
      const code = readFileSync(join(simSrc, "wp", f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      expect(code, f).not.toMatch(/Math\.(exp|log|pow|expm1|log1p|tanh|sinh|cosh)\b/);
    }
  });
  it("the golden series digest of seed 1 (recorded on arm64) matches on this machine without regeneration", () => {
    const digest = createHash("sha256").update(JSON.stringify(series(game(1)))).digest("hex");
    expect(digest).toBe(GOLDEN_SEED_1);
  });
});

// Re-recorded 2026-12-20 on arm64 (Apple silicon) after the disclosed model refit, from the shipped data/game/wp.json
// with the stub describer. A refit of wp.json changes it by design; re-record it then, from the same command. Linux
// x64 matched it in PR 49's CI on 2026-12-21.
const GOLDEN_SEED_1 = "d755f442475aa17682b06e520b36e5335b8d1d26f000ac86457af56b815cdda2";

describe("WP21 speed", () => {
  it("a series builds in well under a frame; the budget is open in the spec, so the check is a generous 20 ms median", () => {
    const records = Array.from({ length: 40 }, (_, i) => game(i + 1));
    const times = records.map((r) => {
      const t = performance.now();
      series(r);
      return performance.now() - t;
    });
    times.sort((a, b) => a - b);
    expect(times[20] as number).toBeLessThan(20);
    expect(readFileSync(join(repo, "docs/PERF.md"), "utf8")).toMatch(/win probability series \(M3, spec WP21/);
  });
});
