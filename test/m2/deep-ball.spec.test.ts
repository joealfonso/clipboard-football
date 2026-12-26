// The quarterback's star play (docs/specs/m5-qb-star-play.md): Q7 (when the kind applies and who gets
// the credit), the pre-registered file against the shipped kind, and where the plate goes.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deepBallTolerancesSchema } from "../../packages/shared/src/index";
import type { TeamPool } from "../../packages/shared/src/engine";
import { standoutOf } from "../../packages/app/src/ui/moments";
import type { PlayEvent } from "../../packages/app/src/engine/types";
import type { PlayResult } from "../../packages/shared/src/play";
import { createEngine } from "../../packages/sim/src/engine/resolve";
import type { Applied } from "../../packages/sim/src/engine/standouts";
import { standoutOf as loopStandout } from "../../packages/sim/src/loop/play";
import { Rng } from "../../packages/sim/src/rng";
import { flatTeam, scrimmageState, withRating } from "../../packages/sim/test/support/engine-fixtures";
import { data } from "./support";

const engine = data.engine;
const STAR = engine.standouts.threshold;
const flat = flatTeam(engine, "T", 60);
const away = flatTeam(engine, "A", 60);
const PASSES = ["shortPass", "intermediatePass", "deepPass", "screenPass", "playAction"];

interface Seen {
  readonly applied: Applied[];
  readonly plays: { readonly cls: unknown; readonly parts: Record<string, string>; readonly star: Record<string, unknown> | undefined }[];
}

function run(home: TeamPool, call: string, n = 400, engine = data.engine): Seen {
  const applied: Applied[] = [];
  const resolve = createEngine(engine, { standouts: true, observeStandouts: (a) => applied.push(...a) });
  const plays = Array.from({ length: n }, (_, i) => {
    const d = (resolve(scrimmageState(30, 1, 10), { call, formation: "shotgun" }, "nickelCover3", { home, away }, Rng.fromSeed(i + 1)).detail ?? {}) as Record<string, unknown>;
    return { cls: d["class"], parts: (d["participants"] ?? {}) as Record<string, string>, star: (d["trace"] as Record<string, unknown>[]).find((t) => t["factor"] === "standoutCandidate") };
  });
  return { applied, plays };
}

const qb = (rating: string, value: number, team = flat): TeamPool => withRating(team, "QB", rating, value);
/** Every receiver at `value` in speed (withRating moves only the first at a position). */
const receivers = (value: number, team = flat): TeamPool => ({ ...team, players: team.players.map((p) => (["WR", "TE", "RB"].includes(p.position) ? { ...p, ratings: { ...p.ratings, speed: value } } : p)) });

describe("the kind", () => {
  it("is the one that was pre-registered", () => {
    const reg = deepBallTolerancesSchema.parse(JSON.parse(readFileSync(join(import.meta.dirname, "../../data/game/m5-deep-ball-tolerances.json"), "utf8")));
    const kind = engine.standouts.kinds.find((k) => k.id === "deepBall");
    expect(kind).toMatchObject({ role: reg.kind.role, positions: reg.kind.positions, ratings: reg.kind.ratings, family: reg.kind.boosts.family, class: reg.kind.boosts.class, leaves: reg.kind.boosts.leaves });
  });

  it.each(PASSES)("%s: applies on a called deep pass and on no other", (call) => {
    const seen = run(qb("accuracy", STAR), call, 60);
    expect(seen.applied.filter((a) => a.kind.id === "bigCatch").length).toBeGreaterThan(0);
    expect(seen.applied.filter((a) => a.kind.id === "deepBall").length > 0).toBe(call === "deepPass");
  });

  it.each(["accuracy", "throwPower"])("%s: 90 makes him a star, 89 adds nothing", (rating) => {
    const factors = (v: number): Applied[] => run(qb(rating, v), "deepPass", 60).applied.filter((a) => a.kind.id === "deepBall");
    const centering = engine.standouts.centering.deepBall;
    for (const a of factors(STAR - 1)) expect([a.elites.length, a.factor]).toEqual([0, centering]);
    for (const a of factors(STAR)) expect([a.elites.length, a.elites[0]?.rating]).toEqual([1, rating]);
    expect(factors(STAR)[0]?.factor).toBeCloseTo(centering * 1.35, 12);
  });

  it("speed and elusiveness never make a deep ball", () => {
    for (const a of run(qb("speed", 99), "deepPass", 60).applied.filter((x) => x.kind.id === "deepBall")) expect(a.elites).toEqual([]);
  });
});

describe("the credit", () => {
  it("goes to the quarterback on every deep gain of 20 or more when no receiver is a star, and on nothing else", () => {
    const { plays } = run(qb("throwPower", 94), "deepPass");
    const long = plays.filter((p) => p.cls === "c20");
    expect(long.length).toBeGreaterThan(40);
    for (const p of long) expect(p.star).toMatchObject({ kind: "deepBall", player: p.parts["passer"], rating: "throwPower", value: 94 });
    for (const p of plays) if (p.cls !== "c20") expect(p.star).toBeUndefined();
  });

  it("stays with a star receiver who makes the catch", () => {
    // Every receiver is a star, so whoever catches it keeps it wherever his own factor rose above 1.
    const { plays } = run(receivers(95, qb("accuracy", 95)), "deepPass");
    const long = plays.filter((p) => p.cls === "c20");
    expect(long.length).toBeGreaterThan(40);
    for (const p of long) expect(p.star).toMatchObject({ kind: "bigCatch", player: p.parts["receiver"] });
  });

  // A lone star back or tight end has a small share of the deep passes, so his own factor can be under 1.
  it.each(["RB", "TE"] as const)("stays with a lone star %s, under the shipped and a lower centering", (pos) => {
    for (const bigCatch of [engine.standouts.centering.bigCatch, 0.9]) {
      const low = { ...engine, standouts: { ...engine.standouts, centering: { ...engine.standouts.centering, bigCatch } } };
      const star = withRating(qb("accuracy", 95), pos, "speed", 95);
      const id = flat.players.find((p) => p.position === pos)?.id;
      const his = run(star, "deepPass", 1500, low).plays.filter((p) => p.cls === "c20" && p.parts["receiver"] === id);
      expect(his.length).toBeGreaterThan(5);
      for (const p of his) {
        expect(p.star).toMatchObject({ kind: "bigCatch", player: id });
        expect(p.star?.["applied"]).toBeGreaterThan(1);
      }
    }
  });

  it("is lost when a flag wipes the play out, and kept when the play stands", () => {
    const resolve = createEngine(engine, { standouts: true });
    const before = scrimmageState(30, 1, 10);
    let play: PlayResult | undefined;
    for (let i = 1; play === undefined; i++) {
      const p = resolve(before, { call: "deepPass", formation: "shotgun" }, "nickelCover3", { home: qb("accuracy", 95), away }, Rng.fromSeed(i));
      if (p.kind === "pass" && (p.fouls ?? []).length === 0 && JSON.stringify(p.detail).includes("standoutCandidate")) play = p;
    }
    const call = (fouls: readonly object[], penalty: object | null) => loopStandout({ t: "play", before, after: before, offense: { call: "deepPass", formation: "shotgun" }, play: { ...play, fouls }, penalty } as never, data.engine.rules, data.engine.why);
    expect(call([], null)).toMatchObject({ kind: "deepBall" });
    expect(call([{ penalty: "offensiveHolding", by: "offense", spot: 30 }], { kind: "accept", foul: 0 })).toBeNull();
  });

  it("is the quarterback's when the star receiver was not the one who caught it", () => {
    const { plays } = run(withRating(qb("accuracy", 95), "TE", "hands", 95), "deepPass", 800);
    const long = plays.filter((p) => p.cls === "c20");
    const ids = new Set(flat.players.filter((p) => p.position === "TE").map((p) => p.id));
    const byTe = long.filter((p) => ids.has(p.parts["receiver"] ?? ""));
    expect(byTe.length).toBeGreaterThan(0);
    expect(long.length).toBeGreaterThan(byTe.length);
    for (const p of long) expect(p.star?.["kind"]).toBe(byTe.includes(p) ? "bigCatch" : "deepBall");
  });
});

describe("the plate", () => {
  const event = (kind: string): PlayEvent => ({ t: "play", play: { kind: "pass", detail: { participants: { passer: "H-QB1", receiver: "H-WR1" } } }, standout: { player: kind === "deepBall" ? "H-QB1" : "H-WR1", number: 7, rating: "accuracy", ratingLabel: "Accuracy", value: 92, kind } }) as unknown as PlayEvent;

  it("goes beside the catch on a deep ball, still as the quarterback's", () => {
    expect(standoutOf(event("deepBall"))).toMatchObject({ player: "H-QB1", beside: "H-WR1", ratingLabel: "Accuracy", value: 92 });
  });

  it("stays beside the star himself on every other kind", () => {
    expect(standoutOf(event("bigCatch"))).not.toHaveProperty("beside");
  });
});
