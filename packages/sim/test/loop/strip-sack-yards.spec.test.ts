// Test-writer spec checks for docs/specs/m2-strip-sack-yards.md (uncommitted fix in
// packages/sim/src/engine/resolve.ts and packages/sim/src/loop/box.ts). Written from the spec:
//   A1 strip-sacks the defense returned for a touchdown book their sack yards as los - fumbleSpot,
//      between 0 and 30, on the team box and the passer's line, never the return.
//   A2 "Same seed, same game: across a fixed set of seeds every event is byte-identical to before
//      the change once fumbleSpot is stripped. It sits in three places, and all three are stripped:
//      the play's detail.fumbleSpot, a close call alternative's detail, and a review event's ruled
//      play detail."
//   A3 "Every lost fumble on a run or pass play that stands as drawn has detail.fumbleSpot, and no
//      other play does. A two-point try that loses a fumble carries it (Change 1). When a fumble is
//      reversed on review, the review event's ruled play carries it and the play that stands does
//      not." The value is the engine's clamp(los + ty, 0, 99) (Change 1, amended 2026-11-20: the
//      upper bound was 100), so wherever it sits it is a whole number from 0 to 99.
//   A4 (slice) no sack in the scanned games is booked for more than 30 yards lost.
//   A5 a lost fumble on a run or completed pass counts yards to the fumble spot; physicalYards
//      unit checks, including the clamp and an interception (unchanged: end - los).
// Added in a second pass (the blocks at the end of the file):
//   A2 against the tree before the fix: every game's events and final state, with the fumbleSpot
//      keys left out in all three places, digest to what 59e1f6f played (test/fixtures/
//      strip-sack-yards-head-digests.json), as the app plays (standouts and close calls on, seeds 1
//      to 200) and with both off (seeds 1 to 50). test/m2/outcome-digests.test.ts already pins the
//      plain kit's first 200 CI-slice games to the pre-M2 baseline, but it leaves every M2 detail key
//      out and never turns standouts or close calls on, so it can't show "every event is
//      byte-identical once fumbleSpot is stripped" by itself.
//   Change 1 a close call's alternative with no turnover carries no fumbleSpot.
//   A1 on the four app games the spec names is in packages/app/test/strip-sack-yards.spec.test.ts.
// Tightened on 2026-11-20 to the amended spec (third pass): A3's bound is 0 to 99 on the engine's
// own record (it was 0 to 100 and read only through box.ts), a two-point try's lost fumble is
// asserted (it was skipped as not settled), a reversed fumble's review event is asserted, and A2
// shows that the third place has to be stripped.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PlayResult, ScrimmagePlay } from "../../../shared/src/types";
import { boxScore, physicalYards, playStands } from "../../src/loop/box";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../src/loop/league";
import { playGame, prepareGame, type GameRecord } from "../../src/loop/play";
import { playerBoxScore } from "../../src/loop/player-box";
import { Rng } from "../../src/rng";
import { loadGameData, REPO } from "../../../../scripts/game/data";

const shipped = loadGameData();
// The old tree's games, seeds and digests alike, came before a quarterback's deep ball (docs/specs/m5-qb-star-play.md).
const data = { ...shipped, engine: { ...shipped.engine, standouts: { ...shipped.engine.standouts, kinds: shipped.engine.standouts.kinds.filter((k) => k.id !== "deepBall") } } };
const rules = data.engine.rules;
// As the app plays: standouts and close calls on.
const kit = prepareGame(data, { standouts: true, closeCalls: true });
const coach = averageCoachFor(data);
const { teams } = leagueFromSeed(data, 2026);
const play = (seed: number): GameRecord => playGame(setupGame(teams, 2026, seed, () => coach), kit, Rng.fromSeed(seed));

/** Seeds 1 to 200 (league seed 2026): a scan found strip-sack touchdowns at 43, 45, 99, 124, 144, 183, 190. */
const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);
const games = SEEDS.map((seed) => ({ seed, record: play(seed) }));
const plays = games.flatMap(({ seed, record }) => record.events.flatMap((e, i) => (e.t === "play" ? [{ seed, i, ev: e, record }] : [])));

const detail = (p: PlayResult): Record<string, unknown> => (p.detail ?? {}) as Record<string, unknown>;
const scrim = (p: PlayResult): p is ScrimmagePlay =>
  p.kind === "run" || p.kind === "pass" || p.kind === "sack" || p.kind === "scramble";
const lostFumble = (p: PlayResult): boolean => scrim(p) && p.turnover === "fumble" && p.end.possession === "defense";
const tag = (x: { seed: number; i: number }): string => `seed ${x.seed} event ${x.i}`;

/** Change 1's clamp, read off a value the engine wrote: a whole number from 0 to 99. */
const inEngineBound = (v: unknown): boolean => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 99;
/** Every key named fumbleSpot under `v`, at any depth, with the path to it. */
function fumbleSpotsIn(v: unknown, path = ""): { path: string; value: unknown }[] {
  if (Array.isArray(v)) return v.flatMap((x, n) => fumbleSpotsIn(x, `${path}[${n}]`));
  if (v === null || typeof v !== "object") return [];
  return Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => {
    const here = path === "" ? k : `${path}.${k}`;
    return k === "fumbleSpot" ? [{ path: here, value: x }] : fumbleSpotsIn(x, here);
  });
}

describe("A1: strip-sack touchdowns book los - fumbleSpot, never the return", { timeout: 120_000 }, () => {
  const stripSackTds = plays.filter(({ ev }) => ev.play.kind === "sack" && lostFumble(ev.play) && (ev.play as { touchdown?: boolean }).touchdown === true);

  it("the scan finds at least 3 strip-sack touchdowns", () => {
    expect(stripSackTds.length).toBeGreaterThanOrEqual(3);
  });

  it("team box and passer line count los - fumbleSpot (0 to 30) for each", () => {
    for (const x of stripSackTds) {
      const { ev, record } = x;
      expect(playStands(ev, rules), tag(x)).toBe(true);
      const los = ev.before.spot;
      const fs = detail(ev.play)["fumbleSpot"];
      expect(typeof fs, tag(x)).toBe("number");
      const expected = los - (fs as number);
      expect(expected, tag(x)).toBeGreaterThanOrEqual(0);
      expect(expected, tag(x)).toBeLessThanOrEqual(30);
      // The return is long: the old count (los - end) differs from the sack loss.
      const end = (ev.play as { end: { spot: number } }).end.spot;
      expect(los - Math.max(0, end), tag(x)).toBeGreaterThanOrEqual(expected);

      // One-event record: the box counts exactly this play.
      const one: GameRecord = { ...record, events: [ev] };
      const off = ev.before.possession;
      const box = boxScore(one, rules)[off];
      expect(box.sacks, tag(x)).toBe(1);
      expect(box.sackYards, tag(x)).toBe(expected);

      const passer = (detail(ev.play)["participants"] as { passer?: string } | undefined)?.passer;
      expect(passer, tag(x)).toBeDefined();
      const line = playerBoxScore(one, rules).players[passer as string];
      expect(line?.passing?.sacked, tag(x)).toBe(1);
      expect(line?.passing?.sackYards, tag(x)).toBe(expected);
    }
  });
});

describe("A3: fumbleSpot on every lost fumble that stands, and nowhere else", { timeout: 120_000 }, () => {
  it("every standing lost fumble on run/pass/sack/scramble has fumbleSpot, a whole number in [0, 99]", () => {
    const lost = plays.filter(({ ev }) => lostFumble(ev.play) && playStands(ev, rules));
    expect(lost.length).toBeGreaterThan(50);
    for (const x of lost) {
      const fs = detail(x.ev.play)["fumbleSpot"];
      expect(typeof fs, tag(x)).toBe("number");
      expect(Number.isInteger(fs), tag(x)).toBe(true);
      expect(fs as number, tag(x)).toBeGreaterThanOrEqual(0);
      // 99, was 100: Change 1 as amended 2026-11-20 ("the clamp is 0 to 99"). A lost fumble that stands was
      // not a touchdown, so the ball came loose short of the goal line.
      expect(fs as number, tag(x)).toBeLessThanOrEqual(99);
    }
  });

  // The engine's own bound, on the record it wrote and not through box.ts (which clamps again): every
  // fumbleSpot key at any depth of any event. That is all three places A2 names: a play's detail, a
  // close call alternative's detail and a review event's ruled play detail.
  it("the engine's own bound: every fumbleSpot it wrote, in any of the three places, is a whole number from 0 to 99", () => {
    const all = games.flatMap(({ seed, record }) => record.events.flatMap((e, i) => fumbleSpotsIn(e).map((f) => ({ seed, i, ...f }))));
    expect(all.length).toBeGreaterThan(100);
    const bad = all.filter((f) => !inEngineBound(f.value)).map((f) => `${tag(f)} ${f.path}: ${String(f.value)}`);
    expect(bad).toEqual([]);
    // The bound is reached: the goal-line cases the amendment moved are in these games.
    expect(all.filter((f) => f.value === 99).length).toBeGreaterThan(0);
  });

  it("the bound check can fail: 100 (the old clamp), -1, a fraction and a non-number are all caught, 0 and 99 are not", () => {
    for (const v of [100, 101, -1, 98.5, "99", null, NaN]) expect(inEngineBound(v), String(v)).toBe(false);
    for (const v of [0, 1, 50, 99]) expect(inEngineBound(v), String(v)).toBe(true);
    // And the walk finds the key in each of the three places.
    const ev = { t: "play", play: { detail: { fumbleSpot: 100, closeCall: { alternative: { detail: { fumbleSpot: 100 } } } } } };
    const rv = { t: "review", ruled: { detail: { fumbleSpot: 100 } } };
    expect(fumbleSpotsIn(ev).map((f) => f.path)).toEqual(["play.detail.fumbleSpot", "play.detail.closeCall.alternative.detail.fumbleSpot"]);
    expect(fumbleSpotsIn(rv).map((f) => f.path)).toEqual(["ruled.detail.fumbleSpot"]);
  });

  // The reviewer's case for the amendment: under the 0 to 100 clamp this play carried fumbleSpot 100, the
  // goal line, on a play that was not a touchdown (one of 8 such plays in these 200 games).
  it("seed 19 event 44, a pass from the 72 fumbled at the goal line and lost: fumbleSpot is 99, not 100", () => {
    const x = plays.find((p) => p.seed === 19 && p.i === 44);
    expect(x).toBeDefined();
    const { ev } = x as (typeof plays)[number];
    expect(ev.play.kind).toBe("pass");
    expect(ev.before.spot).toBe(72);
    expect(lostFumble(ev.play)).toBe(true);
    expect((ev.play as { touchdown?: boolean }).touchdown).not.toBe(true);
    expect(detail(ev.play)["fumbleSpot"]).toBe(99);
    // Change 2: the box books the gain to the 99, 27 yd.
    expect(physicalYards(ev.play, ev.before.spot)).toBe(27);
  });

  it("no scrimmage play without a lost fumble carries fumbleSpot (including a fumble reversed on review)", () => {
    for (const x of plays) {
      if (lostFumble(x.ev.play) || x.ev.play.kind === "twoPoint") continue;
      expect(detail(x.ev.play)["fumbleSpot"], `${tag(x)} ${x.ev.play.kind}`).toBeUndefined();
    }
  });

  it("no play of any other kind (kicks, punts, kneels, spikes, extra points) carries fumbleSpot", () => {
    const other = plays.filter(({ ev }) => !scrim(ev.play) && ev.play.kind !== "twoPoint");
    expect(other.length).toBeGreaterThan(1000);
    for (const x of other) expect(detail(x.ev.play)["fumbleSpot"], `${tag(x)} ${x.ev.play.kind}`).toBeUndefined();
  });
});

// A3: "A two-point try that loses a fumble carries it (Change 1)." A try's result has no `turnover`
// key (shared TwoPointPlay: kind, end, incomplete), so its lost fumble is read from what the record
// does say: the defense ends with the ball and nobody intercepted it (the participants name no
// interceptor). Lost fumbles on tries are rare: one in seeds 1 to 200 (seed 123) and three in a scan
// of seeds 1 to 1,500 (123, 849, 893), so those two extra games are played here too.
describe("A3: a two-point try that loses a fumble carries fumbleSpot, and no other try does", { timeout: 120_000 }, () => {
  const extra = [849, 893].map((seed) => ({ seed, record: play(seed) }));
  const tries = [...games, ...extra].flatMap(({ seed, record }) => record.events.flatMap((e, i) => (e.t === "play" && e.play.kind === "twoPoint" ? [{ seed, i, ev: e }] : [])));
  const lostOnTry = (p: PlayResult): boolean =>
    p.kind === "twoPoint" && p.end.possession === "defense" && (detail(p)["participants"] as { interceptor?: string } | undefined)?.interceptor === undefined;

  it("the games hold tries, at least three of them with a lost fumble", () => {
    expect(tries.length).toBeGreaterThan(50);
    expect(tries.filter((x) => lostOnTry(x.ev.play)).map(tag)).toEqual(expect.arrayContaining(["seed 123 event 230", "seed 849 event 201", "seed 893 event 192"]));
  });

  it("every try that loses a fumble has fumbleSpot, a whole number in [0, 99], and names who recovered it", () => {
    for (const x of tries.filter((t) => lostOnTry(t.ev.play))) {
      const fs = detail(x.ev.play)["fumbleSpot"];
      expect(typeof fs, tag(x)).toBe("number");
      expect(inEngineBound(fs), `${tag(x)}: ${String(fs)}`).toBe(true);
      expect((detail(x.ev.play)["participants"] as { fumbleRecoverer?: string } | undefined)?.fumbleRecoverer, tag(x)).toBeDefined();
    }
  });

  it("seed 123 event 230, a try from the 98 stripped at the 89: fumbleSpot is 89", () => {
    const x = tries.find((t) => t.seed === 123 && t.i === 230);
    expect(x).toBeDefined();
    const { ev } = x as (typeof tries)[number];
    expect(ev.before.spot).toBe(98);
    expect((ev.play as { end: { spot: number; possession: string } }).end.possession).toBe("defense");
    expect(detail(ev.play)["fumbleSpot"]).toBe(89);
  });

  it("no other try carries fumbleSpot: a good try, a failed one, an incompletion, an interception", () => {
    const rest = tries.filter((t) => !lostOnTry(t.ev.play));
    expect(rest.length).toBeGreaterThan(50);
    // The interception on a try in these games (seed 142 event 254): the defense's ball, and no fumbleSpot.
    expect(rest.some((t) => (t.ev.play as { end: { possession: string } }).end.possession === "defense")).toBe(true);
    for (const x of rest) expect(detail(x.ev.play)["fumbleSpot"], tag(x)).toBeUndefined();
  });

  it("the box score skips tries (Change 1): a try's lost fumble adds no play, no yards and no sack", () => {
    const x = tries.find((t) => t.seed === 123 && t.i === 230) as (typeof tries)[number];
    const record = (games.find((g) => g.seed === 123) as (typeof games)[number]).record;
    const off = x.ev.before.possession;
    const box = boxScore({ ...record, events: [x.ev] }, rules)[off];
    expect(box.scrimmagePlays).toBe(0);
    expect(box.sacks).toBe(0);
    expect(box.sackYards).toBe(0);
    expect(box.rushYards).toBe(0);
  });
});

// A3: "When a fumble is reversed on review, the review event's ruled play carries it and the play
// that stands does not." A review event sits just before the play it ruled on (GameEvent, t "review":
// `ruled` is the ruling on the field, "the play event that follows is the play as it stands after
// review"). A scan of seeds 1 to 200 found 23 review events whose ruled play is a lost fumble, 14 of
// them reversed.
describe("A3: a fumble reversed on review", { timeout: 120_000 }, () => {
  type Review = Extract<GameRecord["events"][number], { t: "review" }>;
  type Play = Extract<GameRecord["events"][number], { t: "play" }>;
  const reviews = games.flatMap(({ seed, record }) =>
    record.events.flatMap((e, i) => (e.t === "review" ? [{ seed, i, rv: e as Review, next: record.events[i + 1] as Play | undefined }] : [])),
  );
  const ofFumbles = reviews.filter((r) => lostFumble(r.rv.ruled));
  const reversed = ofFumbles.filter((r) => r.rv.verdict === "reversed");
  const upheld = ofFumbles.filter((r) => r.rv.verdict === "stands");

  it("the games hold reviews of lost fumbles, reversed and upheld, each followed by the play as it stands", () => {
    expect(reviews.length).toBeGreaterThan(50);
    expect(reversed.length).toBeGreaterThanOrEqual(10);
    expect(upheld.length).toBeGreaterThanOrEqual(5);
    for (const r of reviews) expect(r.next?.t, tag(r)).toBe("play");
  });

  it("every review of a lost fumble: the ruled play carries fumbleSpot, a whole number in [0, 99]", () => {
    for (const r of ofFumbles) {
      const fs = detail(r.rv.ruled)["fumbleSpot"];
      expect(typeof fs, tag(r)).toBe("number");
      expect(inEngineBound(fs), `${tag(r)}: ${String(fs)}`).toBe(true);
    }
  });

  it("reversed: the play that stands is no lost fumble and carries no fumbleSpot, in its detail or anywhere under it", () => {
    for (const r of reversed) {
      const stands = (r.next as Play).play;
      expect(lostFumble(stands), tag(r)).toBe(false);
      expect(detail(stands)["fumbleSpot"], tag(r)).toBeUndefined();
      expect(fumbleSpotsIn(r.next).map((f) => f.path), tag(r)).toEqual([]);
      // The ruled play still shows where the ball came loose.
      expect(typeof detail(r.rv.ruled)["fumbleSpot"], tag(r)).toBe("number");
    }
  });

  it("upheld: the play that stands is the lost fumble, with the ruled play's fumbleSpot", () => {
    for (const r of upheld) {
      const stands = (r.next as Play).play;
      expect(lostFumble(stands), tag(r)).toBe(true);
      expect(detail(stands)["fumbleSpot"], tag(r)).toBe(detail(r.rv.ruled)["fumbleSpot"]);
    }
  });

  it("no review of anything else has a ruled play with fumbleSpot", () => {
    const rest = reviews.filter((r) => !lostFumble(r.rv.ruled));
    expect(rest.length).toBeGreaterThan(50);
    for (const r of rest) expect(fumbleSpotsIn(r.rv).map((f) => f.path), `${tag(r)} ${r.rv.kind}`).toEqual([]);
  });
});

describe("A5: lost fumbles on runs and completed passes count yards to the fumble spot", { timeout: 120_000 }, () => {
  it("headless games: physicalYards === fumbleSpot - los on every standing lost fumble", () => {
    const lost = plays.filter(({ ev }) => lostFumble(ev.play) && playStands(ev, rules) && typeof detail(ev.play)["fumbleSpot"] === "number");
    expect(lost.filter(({ ev }) => ev.play.kind === "run").length).toBeGreaterThan(0);
    expect(lost.filter(({ ev }) => ev.play.kind === "pass").length).toBeGreaterThan(0);
    for (const x of lost) {
      expect(physicalYards(x.ev.play, x.ev.before.spot), tag(x)).toBe((detail(x.ev.play)["fumbleSpot"] as number) - x.ev.before.spot);
    }
  });

  const base = { seconds: 5 } as const;
  it("a run fumbled and returned counts to the fumble spot, not the return", () => {
    const p = { ...base, kind: "run", turnover: "fumble", end: { spot: 10, possession: "defense" }, detail: { fumbleSpot: 45 } } as PlayResult;
    expect(physicalYards(p, 40)).toBe(5);
  });

  it("a completed pass fumbled and returned for a touchdown counts to the fumble spot", () => {
    const p = { ...base, kind: "pass", turnover: "fumble", touchdown: true, end: { spot: -1, possession: "defense" }, detail: { fumbleSpot: 62 } } as PlayResult;
    expect(physicalYards(p, 30)).toBe(32);
  });

  it("a strip-sack returned for a touchdown counts the sack loss", () => {
    const p = { ...base, kind: "sack", turnover: "fumble", touchdown: true, end: { spot: -1, possession: "defense" }, detail: { fumbleSpot: 37 } } as PlayResult;
    expect(physicalYards(p, 44)).toBe(-7);
  });

  it("clamps the fumble spot to the field", () => {
    const hi = { ...base, kind: "run", turnover: "fumble", end: { spot: 90, possession: "defense" }, detail: { fumbleSpot: 104 } } as PlayResult;
    // 59, was 60: the upper clamp is 99 since the spec amendment of 2026-11-20 (docs/specs/m2-strip-sack-yards.md,
    // Change 1 and 2: a lost fumble was not a touchdown, so the ball came loose short of the goal line).
    expect(physicalYards(hi, 40)).toBe(59);
    const lo = { ...base, kind: "sack", turnover: "fumble", end: { spot: -1, possession: "defense" }, detail: { fumbleSpot: -3 } } as PlayResult;
    expect(physicalYards(lo, 5)).toBe(-5);
  });

  it("an interception is unchanged: end - los, even if a fumbleSpot were present", () => {
    const p = { ...base, kind: "pass", turnover: "interception", end: { spot: 30, possession: "defense" } } as PlayResult;
    expect(physicalYards(p, 40)).toBe(-10);
    const q = { ...base, kind: "pass", turnover: "interception", end: { spot: 30, possession: "defense" }, detail: { fumbleSpot: 55 } } as PlayResult;
    expect(physicalYards(q, 40)).toBe(-10);
  });

  it("a lost fumble without fumbleSpot falls back to end - los", () => {
    const p = { ...base, kind: "run", turnover: "fumble", end: { spot: 35, possession: "defense" } } as PlayResult;
    expect(physicalYards(p, 40)).toBe(-5);
  });

  it("an offense-held play still uses detail.yards", () => {
    const p = { ...base, kind: "run", end: { spot: 47, possession: "offense" }, detail: { yards: 7, fumbleSpot: 99 } } as PlayResult;
    expect(physicalYards(p, 40)).toBe(7);
  });
});

describe("A4 slice: no sack booked for more than 30 yards lost", { timeout: 120_000 }, () => {
  it("every sack in the scanned games has physicalYards >= -30", () => {
    const sacks = plays.filter(({ ev }) => ev.play.kind === "sack");
    expect(sacks.length).toBeGreaterThan(500);
    for (const x of sacks) expect(physicalYards(x.ev.play, x.ev.before.spot), tag(x)).toBeGreaterThanOrEqual(-30);
  });

  it("every team box's sack yards are at most 30 per sack", () => {
    for (const { seed, record } of games) {
      const b = boxScore(record, rules);
      for (const t of ["home", "away"] as const) expect(b[t].sackYards, `seed ${seed} ${t}`).toBeLessThanOrEqual(30 * b[t].sacks);
    }
  });
});

describe("A2: determinism", { timeout: 120_000 }, () => {
  it("the same seed gives an identical record", () => {
    for (const seed of [1, 43, 99, 144]) {
      const again = play(seed);
      const first = games.find((g) => g.seed === seed)?.record;
      expect(JSON.stringify(again), `seed ${seed}`).toBe(JSON.stringify(first));
    }
  });
});

// ================================================================ second pass: A2 against the tree before the fix

interface HeadFixture {
  readonly head: string;
  readonly leagueSeed: number;
  readonly headless: { readonly app: Readonly<Record<string, string>>; readonly plain: Readonly<Record<string, string>> };
}
const head = JSON.parse(readFileSync(join(REPO, "test/fixtures/strip-sack-yards-head-digests.json"), "utf8")) as HeadFixture;

/** The value with every key named fumbleSpot left out, at any depth: A2's three places (a play's detail, a close call alternative's detail, a review event's ruled play detail). */
function withoutFumbleSpot(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(withoutFumbleSpot);
  if (v !== null && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => k !== "fumbleSpot").map(([k, x]) => [k, withoutFumbleSpot(x)]));
  return v;
}
/** The fixture's digest: the game's events and final state, byte for byte, less the fumbleSpot keys. */
const eventsDigest = (events: unknown, final: unknown): string => createHash("sha256").update(JSON.stringify(withoutFumbleSpot({ events, final }))).digest("hex").slice(0, 16);
function countFumbleSpot(v: unknown): number {
  if (Array.isArray(v)) return v.reduce((a: number, x) => a + countFumbleSpot(x), 0);
  if (v !== null && typeof v === "object") return Object.entries(v as Record<string, unknown>).reduce((a, [k, x]) => a + (k === "fumbleSpot" ? 1 : 0) + countFumbleSpot(x), 0);
  return 0;
}

describe("A2: every event is byte-identical to the tree before the fix once fumbleSpot is stripped in its three places", { timeout: 300_000 }, () => {
  it("the fixture is the last commit before the fix, league seed 2026, 200 games as the app plays and 50 plain", () => {
    expect(head.head).toBe("59e1f6f");
    expect(head.leagueSeed).toBe(2026);
    expect(Object.keys(head.headless.app).map(Number)).toEqual(SEEDS);
    expect(Object.keys(head.headless.plain).map(Number)).toEqual(SEEDS.slice(0, 50));
  });

  it("standouts and close calls on (as the app plays), seeds 1 to 200: each game's events and final state digest to the old tree's", () => {
    const changed = games.filter(({ seed, record }) => eventsDigest(record.events, record.final) !== head.headless.app[String(seed)]).map((g) => g.seed);
    expect(changed).toEqual([]);
  });

  it("standouts and close calls off, seeds 1 to 50: each game's events and final state digest to the old tree's", () => {
    const plain = prepareGame(data);
    const changed: number[] = [];
    for (const seed of SEEDS.slice(0, 50)) {
      const record = playGame(setupGame(teams, 2026, seed, () => coach), plain, Rng.fromSeed(seed));
      if (eventsDigest(record.events, record.final) !== head.headless.plain[String(seed)]) changed.push(seed);
    }
    expect(changed).toEqual([]);
  });

  it("the fix shows in these games (fumbleSpot keys are there to leave out), and the digest sees any other change", () => {
    expect(games.reduce((a, g) => a + countFumbleSpot(g.record.events), 0)).toBeGreaterThan(50);
    // A game with a lost fumble: its raw events no longer digest to the old tree's, only the fumbleSpot keys differ.
    const g = games.find(({ record }) => countFumbleSpot(record.events) > 0);
    expect(g).toBeDefined();
    const { seed, record } = g as (typeof games)[number];
    const raw = createHash("sha256").update(JSON.stringify({ events: record.events, final: record.final })).digest("hex").slice(0, 16);
    expect(raw).not.toBe(head.headless.app[String(seed)]);
    expect(eventsDigest(record.events, record.final)).toBe(head.headless.app[String(seed)]);
    // One second on one play, one yard on one spot, or one event dropped: the digest changes.
    const i = record.events.findIndex((e) => e.t === "play");
    const ev = record.events[i] as Extract<GameRecord["events"][number], { t: "play" }>;
    const slower = record.events.map((e, n) => (n === i ? { ...ev, play: { ...ev.play, seconds: ev.play.seconds + 1 } } : e));
    expect(eventsDigest(slower, record.final)).not.toBe(head.headless.app[String(seed)]);
    const moved = record.events.map((e, n) => (n === i ? { ...ev, after: { ...ev.after, spot: ev.after.spot + 1 } } : e));
    expect(eventsDigest(moved, record.final)).not.toBe(head.headless.app[String(seed)]);
    expect(eventsDigest(record.events.slice(0, -1), record.final)).not.toBe(head.headless.app[String(seed)]);
  });

  // A2: "all three are stripped ... 96 of 1,000 games at the app's settings differ until the third is
  // stripped." The third place is a review event's ruled play detail.
  it("the third place counts: with fumbleSpot left in the review events' ruled plays, exactly the games that reviewed a lost fumble differ", () => {
    /** Strips the first two places only: every event but a review is stripped, a review is left as it is. */
    const twoPlaces = (events: GameRecord["events"]): unknown[] => events.map((e) => (e.t === "review" ? e : withoutFumbleSpot(e)));
    const digest = (events: unknown, final: unknown): string => createHash("sha256").update(JSON.stringify({ events, final: withoutFumbleSpot(final) })).digest("hex").slice(0, 16);
    const differ = games.filter(({ seed, record }) => digest(twoPlaces(record.events), record.final) !== head.headless.app[String(seed)]).map((g) => g.seed);
    const reviewed = games.filter(({ record }) => record.events.some((e) => e.t === "review" && countFumbleSpot(e.ruled) > 0)).map((g) => g.seed);
    expect(reviewed.length).toBeGreaterThanOrEqual(10);
    expect(differ).toEqual(reviewed);
  });
});

describe("Change 1: a close call's alternative with no turnover carries no fumbleSpot", { timeout: 120_000 }, () => {
  interface Alt {
    readonly turnover?: string;
    readonly detail?: Readonly<Record<string, unknown>>;
  }
  const alternatives = plays.flatMap((x) => {
    const cc = detail(x.ev.play)["closeCall"] as { kind: string; alternative?: Alt } | undefined;
    return cc?.alternative === undefined ? [] : [{ ...x, kind: cc.kind, alt: cc.alternative }];
  });

  it("the scan holds close calls on lost fumbles whose alternative is no turnover (a fumble that could be ruled down)", () => {
    const onLost = alternatives.filter((a) => lostFumble(a.ev.play) && a.alt.turnover === undefined);
    expect(onLost.length).toBeGreaterThan(0);
  });

  it("no alternative without a turnover has fumbleSpot, whatever the ruled play was", () => {
    for (const a of alternatives) {
      if (a.alt.turnover !== undefined) continue;
      expect((a.alt.detail ?? {})["fumbleSpot"], `${tag(a)} ${a.kind}`).toBeUndefined();
    }
  });
});
