// Spec tests for docs/specs/m2-strip-sack-yards.md on the four app games it names, written by
// test-writer from the spec, not the code:
//
//   "four app games (packages/app/test/support.ts playGame(seed, human, seed), league seed 2026):
//   seed 34 play 101, seed 333 play 152, seed 502 play 34, seed 747 play 129."
//   A1: "On the four app games above, each play is still a strip-sack touchdown for the defense
//   (same end, same score), and the team box and passer line count its sack yards as
//   los - fumbleSpot, between 0 and 30 (no 40 to 90)."
//   A2 (as amended 2026-11-20): "Same seed, same game: across a fixed set of seeds every event is
//   byte-identical to before the change once fumbleSpot is stripped. It sits in three places, and
//   all three are stripped: the play's detail.fumbleSpot, a close call alternative's detail, and a
//   review event's ruled play detail."
//
// How the spec's "seed S play N" is read: the game is playGame(S, S % 2 === 0 ? "home" : "away", S),
// the seat rule test/game/routes-pace.heavy.test.ts sweeps with (the animation's measurements came
// from that sweep), and play N is the N-th event with t === "play", counting from 1 (index N - 1
// among the play events). Under that reading, and no other seat, all four are strip-sack touchdowns.
//
// "Same end, same score" and A2's "before the change" are read from the tree at 59e1f6f, the last
// commit before the fix: test/fixtures/strip-sack-yards-head-digests.json (`reported` and
// `session`). The headless half of A2 is in packages/sim/test/loop/strip-sack-yards.spec.test.ts.
//
// "Its sack yards" on the box: the box score of the game up to and including the play, less the box
// score of the game up to the play before it (both through the sim's boxScore and playerBoxScore,
// which the worker Session answers a box request with).

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { boxScore, playerBoxScore, type GameRecord } from "@clipboard-football/sim";
import { readDetail, type GameEvent, type GameState, type PlayEvent, type Team } from "../src/engine/types";
import { playRecordedGame as playGame, prepared, type Played } from "./support";

interface Reported {
  readonly play: number;
  readonly human: Team;
  readonly offense: Team;
  readonly los: number;
  readonly kind: string;
  readonly turnover: string;
  readonly touchdown: boolean;
  readonly end: { readonly spot: number; readonly possession: string };
  readonly scoreBefore: Readonly<Record<Team, number>>;
  readonly scoreAfter: Readonly<Record<Team, number>>;
  readonly final: Readonly<Record<Team, number>>;
}
interface HeadFixture {
  readonly head: string;
  readonly leagueSeed: number;
  readonly session: { readonly digests: Readonly<Record<string, string>> };
  readonly reported: { readonly plays: Readonly<Record<string, Reported>> };
}
const head = JSON.parse(readFileSync(join(import.meta.dirname, "../../../test/fixtures/strip-sack-yards-head-digests.json"), "utf8")) as HeadFixture;

/** The spec's four: seed and play. */
const FOUR: readonly (readonly [number, number])[] = [[34, 101], [333, 152], [502, 34], [747, 129]];
const rules = prepared().data.engine.rules;

interface Game {
  readonly seed: number;
  readonly n: number;
  readonly g: Played;
  /** The index of the play among all events, and the play. */
  readonly at: number;
  readonly ev: PlayEvent;
}
const cache = new Map<number, Game>();
function game(seed: number, n: number): Game {
  const hit = cache.get(seed);
  if (hit !== undefined) return hit;
  const g = playGame(seed, seed % 2 === 0 ? "home" : "away", seed);
  let count = 0;
  const at = g.events.findIndex((e) => e.t === "play" && ++count === n);
  if (at < 0) throw new Error(`seed ${seed} has no play ${n}`);
  const out: Game = { seed, n, g, at, ev: g.events[at] as PlayEvent };
  cache.set(seed, out);
  return out;
}
/** A record of the game's first `count` events, for the sim's box scores. */
const recordOf = (x: Game, count: number): GameRecord => ({
  schemaVersion: 2,
  seed: x.seed,
  leagueSeed: head.leagueSeed,
  gameType: "regularSeason",
  rules: { id: rules.id, hash: "test" },
  dataHashes: {},
  teams: { home: "home", away: "away" },
  events: x.g.events.slice(0, count),
  final: x.g.state as GameState,
  inputs: 0,
});
const other = (t: Team): Team => (t === "home" ? "away" : "home");
const where = (x: Game): string => `seed ${x.seed} play ${x.n}`;

describe("A1: the four reported plays are still strip-sack touchdowns, and the box counts the sack, not the return", { timeout: 120_000 }, () => {
  it("the fixture holds the spec's four plays, read at the last commit before the fix", () => {
    expect(head.head).toBe("59e1f6f");
    expect(head.leagueSeed).toBe(2026);
    expect(Object.entries(head.reported.plays).map(([seed, p]) => [Number(seed), p.play])).toEqual(FOUR);
    // The spec's own figure: "Seed 34: line at the 44, end at -1".
    expect(head.reported.plays["34"]?.los).toBe(44);
  });

  for (const [seed, n] of FOUR) {
    const was = head.reported.plays[String(seed)] as Reported;

    it(`seed ${seed} play ${n}: a sack, fumble lost, touchdown for the defense, with the end and the score it had before the fix`, () => {
      const x = game(seed, n);
      const p = x.ev.play as { kind: string; turnover?: string; touchdown?: boolean; end: { spot: number; possession: string } };
      expect(p.kind).toBe("sack");
      expect(p.turnover).toBe("fumble");
      expect(p.touchdown).toBe(true);
      expect(p.end).toEqual({ spot: -1, possession: "defense" });
      // Six points to the defense on the play.
      const off = x.ev.before.possession;
      expect(x.ev.after.score[other(off)] - x.ev.before.score[other(off)]).toBe(6);
      expect(x.ev.after.score[off]).toBe(x.ev.before.score[off]);
      // The same play as before the fix: seat, offense, line, result, end, and the score around it and at the end.
      expect(seed % 2 === 0 ? "home" : "away").toBe(was.human);
      expect({ offense: off, los: x.ev.before.spot, kind: p.kind, turnover: p.turnover, touchdown: p.touchdown, end: p.end, scoreBefore: x.ev.before.score, scoreAfter: x.ev.after.score, final: (x.g.state as GameState).score }).toEqual({
        offense: was.offense,
        los: was.los,
        kind: was.kind,
        turnover: was.turnover,
        touchdown: was.touchdown,
        end: was.end,
        scoreBefore: was.scoreBefore,
        scoreAfter: was.scoreAfter,
        final: was.final,
      });
    });

    it(`seed ${seed} play ${n}: detail.fumbleSpot is 0 to 30 yd behind the line, and the team box and the passer's line add exactly that for the play`, () => {
      const x = game(seed, n);
      const los = x.ev.before.spot;
      const fs = readDetail(x.ev.play).fumbleSpot;
      expect(typeof fs).toBe("number");
      const loss = los - (fs as number);
      expect(loss).toBeGreaterThanOrEqual(0);
      expect(loss).toBeLessThanOrEqual(30);
      // The return, which the box used to book: the line to the offense's own goal line, 39 to 89 yd here.
      const returned = los - Math.max(0, (x.ev.play as { end: { spot: number } }).end.spot);
      expect(returned).toBeGreaterThanOrEqual(39);
      expect(loss).toBeLessThan(returned);

      const off = x.ev.before.possession;
      const before = boxScore(recordOf(x, x.at), rules);
      const after = boxScore(recordOf(x, x.at + 1), rules);
      expect(after[off].sacks - before[off].sacks, where(x)).toBe(1);
      expect(after[off].sackYards - before[off].sackYards, where(x)).toBe(loss);
      expect(after[other(off)].sacks - before[other(off)].sacks, where(x)).toBe(0);
      expect(after[other(off)].sackYards - before[other(off)].sackYards, where(x)).toBe(0);
      // The return adds no passing or rushing yards to the offense either.
      expect(after[off].passYards - before[off].passYards, where(x)).toBe(0);
      expect(after[off].rushYards - before[off].rushYards, where(x)).toBe(0);

      const passer = readDetail(x.ev.play).participants?.passer;
      expect(passer, where(x)).toBeDefined();
      const lineBefore = playerBoxScore(recordOf(x, x.at), rules).players[passer as string]?.passing;
      const lineAfter = playerBoxScore(recordOf(x, x.at + 1), rules).players[passer as string]?.passing;
      expect(lineAfter, where(x)).toBeDefined();
      expect((lineAfter?.sacked ?? 0) - (lineBefore?.sacked ?? 0), where(x)).toBe(1);
      expect((lineAfter?.sackYards ?? 0) - (lineBefore?.sackYards ?? 0), where(x)).toBe(loss);
      expect((lineAfter?.yards ?? 0) - (lineBefore?.yards ?? 0), where(x)).toBe(0);
    });

    it(`seed ${seed} play ${n}: the box the worker Session sends for the finished game is that box, and no sack in it is booked over 30 yd`, () => {
      const x = game(seed, n);
      const sentBefore = x.g.sent.length;
      x.g.session.handle({ t: "box" });
      const reply = x.g.sent[x.g.sent.length - 1];
      expect(x.g.sent.length).toBe(sentBefore + 1);
      if (reply === undefined || reply.t !== "box") throw new Error(`expected a box reply, got ${reply?.t ?? "nothing"}`);
      const mine = boxScore(recordOf(x, x.g.events.length), rules);
      const lines = playerBoxScore(recordOf(x, x.g.events.length), rules);
      for (const t of ["home", "away"] as const) {
        expect({ sacks: reply.box[t].sacks, sackYards: reply.box[t].sackYards }, `${where(x)} ${t}`).toEqual({ sacks: mine[t].sacks, sackYards: mine[t].sackYards });
        expect(reply.box[t].sackYards, `${where(x)} ${t}`).toBeLessThanOrEqual(30 * reply.box[t].sacks);
      }
      const passer = readDetail(x.ev.play).participants?.passer as string;
      expect(reply.players.players[passer]?.passing, where(x)).toEqual(lines.players[passer]?.passing);
      // Sack by sack through the whole game: each adds 0 to 30 yd to its team's box.
      let prev = boxScore(recordOf(x, 0), rules);
      let sacks = 0;
      x.g.events.forEach((e: GameEvent, i) => {
        if (e.t !== "play" || e.play.kind !== "sack") return;
        const now = boxScore(recordOf(x, i + 1), rules);
        const off = e.before.possession;
        const added = now[off].sackYards - prev[off].sackYards;
        expect(added, `${where(x)}, sack at event ${i}`).toBeGreaterThanOrEqual(0);
        expect(added, `${where(x)}, sack at event ${i}`).toBeLessThanOrEqual(30);
        prev = now;
        sacks++;
      });
      expect(sacks).toBeGreaterThan(0);
    });
  }
});

describe("A2 on the four app games: every event except detail.fumbleSpot is byte-identical to the tree before the fix", { timeout: 120_000 }, () => {
  /** The value with every key named fumbleSpot left out, at any depth: A2's three places (a play's detail, a close call alternative's detail, a review event's ruled play detail). */
  function withoutFumbleSpot(v: unknown): unknown {
    if (Array.isArray(v)) return v.map(withoutFumbleSpot);
    if (v !== null && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => k !== "fumbleSpot").map(([k, x]) => [k, withoutFumbleSpot(x)]));
    return v;
  }
  const digest = (events: unknown, final: unknown): string => createHash("sha256").update(JSON.stringify(withoutFumbleSpot({ events, final }))).digest("hex").slice(0, 16);

  for (const [seed, n] of FOUR) {
    it(`seed ${seed}: the game's events and final state, less the fumbleSpot keys, digest to the old tree's`, () => {
      const x = game(seed, n);
      expect(digest(x.g.events, x.g.state)).toBe(head.session.digests[String(seed)]);
      // The fix shows (the raw events differ), and the digest sees one changed second.
      expect(createHash("sha256").update(JSON.stringify({ events: x.g.events, final: x.g.state })).digest("hex").slice(0, 16)).not.toBe(head.session.digests[String(seed)]);
      const slower = x.g.events.map((e, i) => (i === x.at ? { ...x.ev, play: { ...x.ev.play, seconds: x.ev.play.seconds + 1 } } : e));
      expect(digest(slower, x.g.state)).not.toBe(head.session.digests[String(seed)]);
    });
  }
});
