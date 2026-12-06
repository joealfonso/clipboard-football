// Gap checks for docs/specs/m2-strip-sack-yards.md, written by test-writer from the spec, for the
// criteria strip-sack-yards.spec.test.ts reaches only through physicalYards or not at all:
//
//   Change 2 / A5 at the box: "A lost fumble on a run or completed pass counts yards to the fumble
//      spot, never the return." The spec's diagnosis names where the return used to land: "a run
//      fumbled and returned (the return is counted as rushing yards) and ... a caught pass fumbled
//      and returned (counted as passing yards)", and for a strip-sack "the team box and ... the
//      passer's line". So the team box's rushYards, passYards and sackYards and the player lines
//      (carrier, passer, receiver) are checked here, not only physicalYards.
//   Change 2: "Interceptions are unchanged: they add no passing yards."
//   Change 1: "The lower bound stays 0, because a ball lost in the offense's own end zone is real."
//   A4 (slice): the box score's sack yards per sack against nflverse 2016-2023 regular season
//      (mean -6.67 yd, spec) within the engine's meanYards tolerance (data/engine/tolerances.json),
//      plus a sampling allowance because this is 200 of the 10,000 games the criterion names.
//
// The games are headless (A4 and A5 say "headless"): league seed 2026, seeds 1 to 200, the plain
// kit (standouts and close calls off), as the spec's Results sample was played.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PlayResult } from "../../../shared/src/types";
import { boxScore, playStands } from "../../src/loop/box";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../src/loop/league";
import { playGame, prepareGame, type GameRecord } from "../../src/loop/play";
import { playerBoxScore } from "../../src/loop/player-box";
import { Rng } from "../../src/rng";
import { loadGameData, REPO } from "../../../../scripts/game/data";

const data = loadGameData();
const rules = data.engine.rules;
const kit = prepareGame(data);
const coach = averageCoachFor(data);
const { teams } = leagueFromSeed(data, 2026);
const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);
const games = SEEDS.map((seed) => ({ seed, record: playGame(setupGame(teams, 2026, seed, () => coach), kit, Rng.fromSeed(seed)) }));

type PlayEv = Extract<GameRecord["events"][number], { t: "play" }>;
const plays = games.flatMap(({ seed, record }) => record.events.flatMap((e, i) => (e.t === "play" ? [{ seed, i, ev: e, record }] : [])));
const detail = (p: PlayResult): Record<string, unknown> => (p.detail ?? {}) as Record<string, unknown>;
const parts = (p: PlayResult): Record<string, string | undefined> => (detail(p)["participants"] ?? {}) as Record<string, string | undefined>;
const tag = (x: { seed: number; i: number }): string => `seed ${x.seed} event ${x.i}`;
const lostFumble = (p: PlayResult): boolean => "turnover" in p && p.turnover === "fumble" && "end" in p && p.end?.possession === "defense";
const endSpot = (p: PlayResult): number => (p as { end: { spot: number } }).end.spot;
/** Change 1 and 2's clamp. */
const clamp99 = (v: number): number => Math.max(0, Math.min(99, v));
/** The box of this one play, as boxScore and playerBoxScore count it. */
const one = (x: { ev: PlayEv; record: GameRecord }): GameRecord => ({ ...x.record, events: [x.ev] });
const standing = plays.filter(({ ev }) => playStands(ev, rules));

describe("Change 2 / A5 at the box: a lost fumble books yards to the fumble spot on the team box and the player lines", { timeout: 120_000 }, () => {
  const lost = standing.filter(({ ev }) => lostFumble(ev.play) && typeof detail(ev.play)["fumbleSpot"] === "number");
  const runs = lost.filter(({ ev }) => ev.play.kind === "run" || ev.play.kind === "scramble");
  const passes = lost.filter(({ ev }) => ev.play.kind === "pass");
  const sacks = lost.filter(({ ev }) => ev.play.kind === "sack");
  /** The offense's yards to the fumble spot, Change 2. */
  const toSpot = (x: { ev: PlayEv }): number => clamp99(detail(x.ev.play)["fumbleSpot"] as number) - x.ev.before.spot;
  /** The old count, to where the defense's return ended. */
  const toEnd = (x: { ev: PlayEv }): number => Math.max(0, Math.min(100, endSpot(x.ev.play))) - x.ev.before.spot;

  it("the games hold standing lost fumbles on runs, completed passes and sacks, some with a return (the old count differs)", () => {
    expect(runs.length).toBeGreaterThan(20);
    expect(passes.length).toBeGreaterThan(5);
    expect(sacks.length).toBeGreaterThan(10);
    for (const set of [runs, passes, sacks]) expect(set.filter((x) => toSpot(x) !== toEnd(x)).length).toBeGreaterThan(0);
  });

  it("a run or scramble fumbled and lost: team rushYards and the carrier's rushing yards are fumbleSpot - los", () => {
    for (const x of runs) {
      const off = x.ev.before.possession;
      const box = boxScore(one(x), rules)[off];
      expect(box.rushAttempts, tag(x)).toBe(1);
      expect(box.rushYards, tag(x)).toBe(toSpot(x));
      expect(box.fumblesLost, tag(x)).toBe(1);
      const carrier = parts(x.ev.play)["ballCarrier"];
      expect(carrier, tag(x)).toBeDefined();
      expect(playerBoxScore(one(x), rules).players[carrier as string]?.rushing?.yards, tag(x)).toBe(toSpot(x));
    }
  });

  it("a caught pass fumbled and lost: team passYards, the passer's yards and the receiver's yards are fumbleSpot - los", () => {
    for (const x of passes) {
      const off = x.ev.before.possession;
      const box = boxScore(one(x), rules)[off];
      expect(box.completions, tag(x)).toBe(1);
      expect(box.passYards, tag(x)).toBe(toSpot(x));
      expect(box.rushYards, tag(x)).toBe(0);
      const p = parts(x.ev.play);
      const lines = playerBoxScore(one(x), rules).players;
      expect(lines[p["passer"] as string]?.passing?.yards, tag(x)).toBe(toSpot(x));
      expect(lines[p["receiver"] as string]?.receiving?.yards, tag(x)).toBe(toSpot(x));
    }
  });

  it("every strip-sack the defense recovered (touchdown or not): team sackYards and the passer's sackYards are los - fumbleSpot, 0 to 30", () => {
    for (const x of sacks) {
      const off = x.ev.before.possession;
      // A1's form, los - fumbleSpot (not -toSpot, which gives -0 on a sack at the line).
      const loss = x.ev.before.spot - clamp99(detail(x.ev.play)["fumbleSpot"] as number);
      expect(loss, tag(x)).toBeGreaterThanOrEqual(0);
      expect(loss, tag(x)).toBeLessThanOrEqual(30);
      const box = boxScore(one(x), rules)[off];
      expect(box.sacks, tag(x)).toBe(1);
      expect(box.sackYards, tag(x)).toBe(loss);
      expect(box.passYards, tag(x)).toBe(0);
      const passer = parts(x.ev.play)["passer"] as string;
      expect(playerBoxScore(one(x), rules).players[passer]?.passing?.sackYards, tag(x)).toBe(loss);
    }
  });

});

describe("Change 2: interceptions are unchanged, they add no passing yards", { timeout: 120_000 }, () => {
  const picks = standing.filter(({ ev }) => ev.play.kind === "pass" && "turnover" in ev.play && ev.play.turnover === "interception" && ev.play.end.possession === "defense");

  it("every standing interception: an attempt, no completion, no passing yards on the team box or the passer's line, no fumbleSpot", () => {
    expect(picks.length).toBeGreaterThan(50);
    for (const x of picks) {
      const off = x.ev.before.possession;
      const box = boxScore(one(x), rules)[off];
      expect(box.passAttempts, tag(x)).toBe(1);
      expect(box.completions, tag(x)).toBe(0);
      expect(box.passYards, tag(x)).toBe(0);
      expect(box.interceptions, tag(x)).toBe(1);
      const passer = parts(x.ev.play)["passer"] as string;
      expect(playerBoxScore(one(x), rules).players[passer]?.passing?.yards, tag(x)).toBe(0);
      expect(detail(x.ev.play)["fumbleSpot"], tag(x)).toBeUndefined();
    }
  });
});

describe("Change 1: the lower bound stays 0 (a ball lost in the offense's own end zone)", { timeout: 120_000 }, () => {
  it("some lost fumble in the games carries fumbleSpot 0, none below, and the box books the full line back to the goal line", () => {
    const zero = standing.filter(({ ev }) => lostFumble(ev.play) && detail(ev.play)["fumbleSpot"] === 0);
    expect(zero.length).toBeGreaterThan(0);
    for (const x of zero) {
      const off = x.ev.before.possession;
      const box = boxScore(one(x), rules)[off];
      const los = x.ev.before.spot;
      if (x.ev.play.kind === "sack") expect(box.sackYards, tag(x)).toBe(los);
      else if (x.ev.play.kind === "pass") expect(box.passYards, tag(x)).toBe(-los);
      else expect(box.rushYards, tag(x)).toBe(-los);
    }
    const below = plays.filter(({ ev }) => typeof detail(ev.play)["fumbleSpot"] === "number" && (detail(ev.play)["fumbleSpot"] as number) < 0);
    expect(below.map(tag)).toEqual([]);
  });
});

describe("A4 slice: sack yards per sack against nflverse 2016-2023, and the worst sack", { timeout: 120_000 }, () => {
  // The spec's actual: "nflverse 2016-2023 regular season (9,957 sacks, mean -6.67 yd)".
  const NFLVERSE_MEAN = -6.67;
  const tolerances = JSON.parse(readFileSync(join(REPO, "data/engine/tolerances.json"), "utf8")) as { metrics: { id: string; tolerance: number }[] };
  const meanYards = tolerances.metrics.find((m) => m.id === "meanYards")?.tolerance;

  it("the tolerance is the engine's meanYards, 0.4 yd", () => {
    expect(meanYards).toBe(0.4);
  });

  it("mean box-score yards per sack is within 0.4 yd plus three standard errors of -6.67, and no sack is booked over 30 lost", () => {
    let sacks = 0;
    let yards = 0;
    for (const { record } of games) {
      const b = boxScore(record, rules);
      for (const t of ["home", "away"] as const) {
        sacks += b[t].sacks;
        yards -= b[t].sackYards;
      }
    }
    // Each sack's booked yards, from one-play boxes, for the spread and the worst.
    const per = standing.filter(({ ev }) => ev.play.kind === "sack").map((x) => -boxScore(one(x), rules)[x.ev.before.possession].sackYards);
    expect(per.length).toBe(sacks);
    expect(per.reduce((a, b) => a + b, 0)).toBe(yards);
    expect(sacks).toBeGreaterThan(800);
    const mean = yards / sacks;
    const sd = Math.sqrt(per.reduce((a, y) => a + (y - mean) ** 2, 0) / (sacks - 1));
    const allowance = (meanYards as number) + 3 * (sd / Math.sqrt(sacks));
    expect(Math.abs(mean - NFLVERSE_MEAN), `mean ${mean.toFixed(3)} over ${sacks} sacks, allowance ${allowance.toFixed(3)}`).toBeLessThanOrEqual(allowance);
    expect(Math.min(...per)).toBeGreaterThanOrEqual(-30);
  });
});
