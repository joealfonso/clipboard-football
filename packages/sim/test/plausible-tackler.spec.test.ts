// docs/specs/m2-plausible-tackler.md, Milestone 1: 1.6 (the weights go the right way), the Locked
// list (weights in participants.json, validated; everything else about crediting unchanged), 1.1
// and 1.2 (no outcome moves, deterministic) and 1.9's multiplication, written by test-writer from
// the spec. The shares are measured by running credit() itself over a low-discrepancy set of draws,
// so they don't depend on how the draw is coded or on how many draws a play takes.
//
// The whole-run halves of 1.1 to 1.3, 1.9 and 1.10 are the existing suites: outcome digests
// (test/m2/outcome-digests.test.ts, test/m2/m2.heavy.test.ts), B1 and B7 (test/m2/b-participants.test.ts),
// F3 (test/game/calibration.heavy.test.ts), the F checks and the player box (test/m2).

import { describe, expect, it, vi } from "vitest";
import { parseEngineData } from "../../shared/src/engine-schema";
import type { EngineData, ParticipantsConfig, Position } from "../../shared/src/engine";
import type { PlayResult } from "../../shared/src/play";
import { createCredit, type CreditInput, type Unit } from "../src/engine/participants";
import { createEngine } from "../src/engine/resolve";
import { Rng } from "../src/rng";
import { loadCallerData, readJson } from "./caller/load-data";
import { callsFor } from "./support/engine-calls";
import { ENGINE_FILES, loadEngineData } from "./support/engine-data";
import { flatTeam } from "./support/engine-fixtures";
import { randomGame } from "./support/random-game";
import { loadRules } from "./support/rules";

vi.setConfig({ testTimeout: 120_000 });

const data = loadEngineData();
const home = flatTeam(data, "H", 65);
const away = flatTeam(data, "A", 65);

/** A mutable copy of the shipped config, so a test moves the ball or the alignments in data alone. */
type Mutable = {
  alignment: Record<"offense" | "kick" | "defense" | "presetAlignment" | "returnUnits", Record<string, Record<string, number>>>;
  ballPoint: { strong: Record<string, number>; run: Record<string, number>; qbRun: number; scramble: number; interception: number; kickoff: number; punt: number; completion: Record<string, Record<string, Record<string, number>>> };
  reach: Record<string, { scaleYards: number; positionWeights: Record<string, number> }>;
};
function edited(f: (c: Mutable) => void): ParticipantsConfig {
  const c = structuredClone(data.participants) as unknown as Mutable;
  f(c);
  return c as unknown as ParticipantsConfig;
}

const ORDER: readonly Position[] = ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "CB", "S", "K", "P"];
const unitOf = (team: typeof home, counts: Readonly<Partial<Record<string, number>>>): Unit =>
  Object.fromEntries(ORDER.map((p) => [p, team.players.filter((x) => x.position === p).slice(0, counts[p] ?? 0)]));

type Family = "run" | "completion" | "kickoff" | "punt" | "interception";
interface Setup {
  readonly family: Family;
  readonly preset: string;
  readonly cls: string;
  readonly formation?: string;
  readonly boost?: CreditInput["boost"];
}
const PLAYS: Record<Family, PlayResult> = {
  run: { kind: "run", seconds: 5, end: { spot: 44, possession: "offense" } },
  completion: { kind: "pass", seconds: 5, end: { spot: 47, possession: "offense" } },
  interception: { kind: "pass", seconds: 8, turnover: "interception", end: { spot: 52, possession: "defense" } },
  kickoff: { kind: "kickoff", seconds: 6, outcome: "inPlay", end: { spot: 70, possession: "defense" } },
  punt: { kind: "punt", seconds: 8, end: { spot: 70, possession: "defense" }, crossedLine: true, touchedByReceivers: true },
} as unknown as Record<Family, PlayResult>;
const LEAF: Record<Family, string> = { run: "insideRun", completion: "shortPass", interception: "shortPass", kickoff: "kickoff", punt: "punt" };

function inputOf(s: Setup): CreditInput {
  const kick = s.family === "kickoff" || s.family === "punt";
  const formation = s.formation ?? "shotgun";
  const pkg = data.personnel.presetPackage[s.preset] as string;
  const receiving = kick ? (data.participants.receivingUnit[s.family] as string) : null;
  return {
    play: PLAYS[s.family],
    cls: s.cls,
    leaf: LEAF[s.family],
    offense: unitOf(home, (kick ? data.personnel.kick[s.family] : data.personnel.offense[formation]) as Record<string, number>),
    defense: unitOf(away, (receiving !== null ? data.participants.returnUnits[receiving] : data.personnel.packages[pkg]) as Record<string, number>),
    unit: receiving,
    look: { offense: kick ? s.family : formation, package: pkg, preset: kick ? null : s.preset },
    ...(s.boost === undefined ? {} : { boost: s.boost }),
  } as CreditInput;
}

/** Draw n's fraction: one irrational per draw of the play (a Kronecker sequence), so any order and number of draws is covered evenly. */
const ALPHA = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29].map((p) => Math.sqrt(p) % 1);
const N = 6000;
/** The tacklers credit() names over the N draws (null for none), runs carried by the QB left out. */
function tacklers(cfg: ParticipantsConfig, s: Setup, n = N): (string | null)[] {
  const credit = createCredit(cfg);
  const input = inputOf(s);
  const out: (string | null)[] = [];
  for (let i = 0; i < n; i++) {
    let j = 0;
    const rng = Rng.fromSeed(1);
    rng.nextFloat = () => ((i + 0.5) * (ALPHA[j++ % ALPHA.length] as number)) % 1;
    const parts = credit(input, rng).participants;
    if (s.family === "run" && !(parts.ballCarrier ?? "").includes("RB")) continue;
    out.push(parts.tackler ?? null);
  }
  return out;
}
function shares(cfg: ParticipantsConfig, s: Setup): Map<string, number> {
  const xs = tacklers(cfg, s);
  const m = new Map<string, number>();
  for (const t of xs) m.set(t ?? "none", (m.get(t ?? "none") ?? 0) + 1 / xs.length);
  return m;
}
/** The low-discrepancy error on a share at N draws, checked below. */
const TOL = 0.006;

/** Puts the ball at x for every kind of play. */
const ballAt = (x: number) => (c: Mutable): void => {
  for (const f of Object.keys(c.ballPoint.strong)) c.ballPoint.strong[f] = 1;
  for (const k of Object.keys(c.ballPoint.run)) c.ballPoint.run[k] = x;
  for (const k of ["qbRun", "scramble", "interception", "kickoff", "punt"] as const) c.ballPoint[k] = x;
  for (const byLeaf of Object.values(c.ballPoint.completion)) for (const t of Object.values(byLeaf)) for (const slot of Object.keys(t)) t[slot] = x;
};
/** Every alignment x negated. */
const mirrored = (c: Mutable): void => {
  for (const g of Object.values(c.alignment)) for (const u of Object.values(g)) for (const s of Object.keys(u)) u[s] = -(u[s] as number);
};

/** id -> alignment x of the tackler's candidates, from participants.json. */
function xsOf(s: Setup): Map<string, number> {
  const A = (data.participants as unknown as Mutable).alignment;
  const kick = s.family === "kickoff" || s.family === "punt";
  const off = kick || s.family === "interception";
  const table = kick ? A.kick[s.family] : off ? A.offense[s.formation ?? "shotgun"] : { ...A.defense[data.personnel.presetPackage[s.preset] as string], ...A.presetAlignment[s.preset] };
  return new Map(Object.entries(table ?? {}).map(([slot, x]) => [`${off ? "H" : "A"}-${slot}`, x]));
}

const SETUPS: readonly Setup[] = [
  { family: "run", preset: "baseCover3", cls: "r1_3" },
  { family: "run", preset: "nickelCover3", cls: "r4_9" },
  { family: "run", preset: "dimeCover4", cls: "r10_19" },
  { family: "run", preset: "goalLine", cls: "loss" },
  { family: "completion", preset: "baseCover2", cls: "c1_9" },
  { family: "completion", preset: "nickelCover1", cls: "c10_19" },
  { family: "completion", preset: "prevent", cls: "c20" },
  { family: "interception", preset: "nickelCover3", cls: "int" },
  { family: "kickoff", preset: "baseCover3", cls: "returned" },
  { family: "punt", preset: "baseCover3", cls: "returnedShort" },
];
const name = (s: Setup): string => `${s.family} ${s.cls} against ${s.preset}`;
const BALLS = [-24, -18, -12, -6, 0, 6, 12, 18, 24];
const named = SETUPS.map((s) => [name(s), s] as const);

describe("the harness", () => {
  it("every setup credits a tackler on every draw, from his own candidates", () => {
    for (const s of SETUPS) {
      const xs = tacklers(data.participants, s, 400);
      expect(xs.length, name(s)).toBeGreaterThan(300);
      expect(xs.filter((t) => t === null).length, name(s)).toBe(0);
    }
  });
});

describe("1.6: moving the ball point toward a defender's alignment never lowers his share", () => {
  it.each(named)("%s", (_n, s) => {
    const xs = xsOf(s);
    expect(xs.size).toBe(11);
    const at = BALLS.map((b) => ({ b, m: shares(edited(ballAt(b)), s) }));
    const bad: string[] = [];
    for (const [id, x] of xs)
      for (let i = 1; i < at.length; i++) {
        const lo = at[i - 1] as (typeof at)[number];
        const hi = at[i] as (typeof at)[number];
        const pl = lo.m.get(id) ?? 0;
        const ph = hi.m.get(id) ?? 0;
        // Both on one side of him: the nearer ball is the one toward him.
        if (hi.b <= x && ph < pl - TOL) bad.push(`${id} (x ${x}): ${pl.toFixed(3)} with the ball at ${lo.b}, ${ph.toFixed(3)} at ${hi.b}`);
        if (lo.b >= x && pl < ph - TOL) bad.push(`${id} (x ${x}): ${ph.toFixed(3)} with the ball at ${hi.b}, ${pl.toFixed(3)} at ${lo.b}`);
      }
    expect(bad).toEqual([]);
  });

  it.each(named)("and it falls with the distance: somebody out wide is credited clearly more with the ball on his side (%s)", (_n, s) => {
    const right = shares(edited(ballAt(20)), s);
    const left = shares(edited(ballAt(-20)), s);
    let seen = 0;
    for (const [id, x] of xsOf(s)) {
      if (Math.abs(x) < 8) continue;
      const near = (x > 0 ? right : left).get(id) ?? 0;
      const far = (x > 0 ? left : right).get(id) ?? 0;
      if (near + far < 0.02) continue;
      seen++;
      expect(near, `${id} (x ${x})`).toBeGreaterThan(far);
    }
    // The goal line package is the one with nobody but its two CBs out there.
    expect(seen).toBeGreaterThan(0);
  });
});

describe("1.6: mirrored alignments with a mirrored ball give the same shares", () => {
  it.each(named)("%s", (_n, s) => {
    for (const b of [0, 7, 20]) {
      const a = tacklers(edited(ballAt(b)), s, 1500);
      const m = tacklers(edited((c) => (ballAt(-b)(c), mirrored(c))), s, 1500);
      expect(m).toEqual(a);
    }
  });

  it("two players at one position the same distance either side of the ball are credited the same (base, inside run)", () => {
    const s: Setup = { family: "run", preset: "baseCover3", cls: "r4_9" };
    const xs = xsOf(s);
    const m = shares(data.participants, s);
    let pairs = 0;
    for (const [a, xa] of xs)
      for (const [b, xb] of xs) {
        if (a >= b || a.slice(0, 4) !== b.slice(0, 4) || Math.abs(xa + xb) > 1e-9 || Math.abs(xa) < 1) continue;
        pairs++;
        expect(Math.abs((m.get(a) ?? 0) - (m.get(b) ?? 0)), `${a} ${m.get(a)} and ${b} ${m.get(b)}`).toBeLessThan(TOL);
      }
    expect(pairs).toBeGreaterThanOrEqual(3);
  });
});

describe("the shipped ball points", () => {
  it("an outside run goes to the strong side: his own mirror is credited less", () => {
    const cfg = data.participants;
    const strong = (cfg as unknown as Mutable).ballPoint.strong;
    for (const f of Object.keys(strong)) {
      const s: Setup = { family: "run", preset: "baseCover3", cls: "r4_9", formation: f };
      const credit = createCredit(cfg);
      const input = { ...inputOf(s), leaf: "outsideRun" };
      const m = new Map<string, number>();
      for (let i = 0; i < 3000; i++) {
        let j = 0;
        const rng = Rng.fromSeed(1);
        rng.nextFloat = () => ((i + 0.5) * (ALPHA[j++ % ALPHA.length] as number)) % 1;
        const p = credit(input, rng).participants;
        if (!(p.ballCarrier ?? "").includes("RB")) continue;
        m.set(p.tackler ?? "", (m.get(p.tackler ?? "") ?? 0) + 1);
      }
      if (m.size === 0) continue; // Empty: no back to run it.
      // Base: CB1 and LB1 on the offense's left, CB2 and LB3 on its right.
      const [toward, away] = strong[f] === 1 ? ["A-LB3", "A-LB1"] : ["A-LB1", "A-LB3"];
      expect(m.get(toward as string) ?? 0, f).toBeGreaterThan(m.get(away as string) ?? 0);
    }
  });

  it("the FAR_TACKLER shape: a short completion to WR2 wide right in shotgun, against Base, credits CB2 far more than CB1", () => {
    const s: Setup = { family: "completion", preset: "baseCover2", cls: "c1_9" };
    const credit = createCredit(data.participants);
    const input = inputOf(s);
    let cb1 = 0;
    let cb2 = 0;
    let n = 0;
    for (let i = 0; i < N; i++) {
      let j = 0;
      const rng = Rng.fromSeed(1);
      rng.nextFloat = () => ((i + 0.5) * (ALPHA[j++ % ALPHA.length] as number)) % 1;
      const p = credit(input, rng).participants;
      if (p.receiver !== "H-WR2") continue;
      n++;
      if (p.tackler === "A-CB1") cb1++;
      if (p.tackler === "A-CB2") cb2++;
    }
    expect(n).toBeGreaterThan(300);
    // 1.7 asks for the far tacklers to be cut to a third; before Milestone 1 the two were level.
    expect(cb1).toBeLessThan(cb2 / 3);
  });
});

describe("Locked: the weight lives in participants.json, and everything else about crediting is as it was", () => {
  const flat = (c: Mutable): void => {
    for (const r of Object.values(c.reach)) {
      r.scaleYards = 1e9;
      r.positionWeights = {};
    }
  };

  it.each(named.filter(([, s]) => s.family === "run" || s.family === "completion"))("with the distance weight made flat in data, the shares are the designed class shares, wherever the ball is: %s", (_n, s) => {
    const role = data.participants.roles["tackler"];
    const want = role?.byClass?.[s.cls] as Record<string, number>;
    const counts = data.personnel.packages[data.personnel.presetPackage[s.preset] as string] as Record<string, number>;
    const total = Object.entries(want).reduce((a, [p, w]) => a + ((counts[p] ?? 0) > 0 ? w : 0), 0);
    for (const b of [-20, 0, 20]) {
      const m = shares(edited((c) => (ballAt(b)(c), flat(c))), s);
      for (const [p, w] of Object.entries(want)) {
        const n = counts[p] ?? 0;
        for (let i = 1; i <= n; i++) expect(Math.abs((m.get(`A-${p}${i}`) ?? 0) - w / total / n), `${p}${i}, ball at ${b}`).toBeLessThan(TOL);
      }
    }
  });

  it("code holds no distance constant: a tighter weight in data concentrates the credit near the ball", () => {
    const s: Setup = { family: "completion", preset: "baseCover2", cls: "c1_9" };
    const at = (k: number): number => shares(edited((c) => { ballAt(20)(c); for (const r of Object.values(c.reach)) r.scaleYards *= k; }), s).get("A-CB2") ?? 0;
    expect(at(0.5)).toBeGreaterThan(at(1));
    expect(at(1)).toBeGreaterThan(at(2));
  });

  it("the roles it doesn't name are untouched: moving every ball point leaves the target, carrier, sacker, interceptor, forcer and recoverers as they were", () => {
    const strip = (cfg: ParticipantsConfig, s: Setup): string[] => {
      const credit = createCredit(cfg);
      const input = inputOf(s);
      return Array.from({ length: 500 }, (_, i) => {
        const { tackler: _t, ...rest } = credit(input, Rng.fromSeed(i + 1)).participants;
        void _t;
        return JSON.stringify(rest);
      });
    };
    for (const s of SETUPS) expect(strip(edited((c) => (ballAt(20)(c), mirrored(c))), s), name(s)).toEqual(strip(data.participants, s));
  });
});

describe("1.9: a standout boost and the distance weight multiply", () => {
  it.each([["A-S1", 3], ["A-S1", 6], ["A-CB1", 4], ["A-LB1", 2]] as const)("boosting %s, lined up left of a ball 8 yd right, by %d multiplies his odds against everyone by that much: nothing replaces the distance weight", (far, k) => {
    const s: Setup = { family: "completion", preset: "baseCover2", cls: "c1_9" };
    // A 14 yd falloff and no position factor, so a far man's share is large enough to measure his odds (at a steep shipped
    // one he is a fraction of a percent); whether the two multiply doesn't depend on the value.
    const cfg = edited((c) => {
      ballAt(8)(c);
      for (const r of Object.values(c.reach)) {
        r.scaleYards = 14;
        r.positionWeights = {};
      }
    });
    const plain = shares(cfg, s);
    const boosted = shares(cfg, { ...s, boost: { role: "tackler", weights: new Map([[far, k]]) } });
    let others = 0;
    for (const other of ["A-CB2", "A-LB2", "A-LB3"]) {
      // The odds ratio's error follows the smallest share in it.
      const least = Math.min(...[plain, boosted].flatMap((m) => [m.get(far) ?? 0, m.get(other) ?? 0]));
      if (least < 0.015) continue;
      others++;
      const was = (plain.get(far) ?? 0) / (plain.get(other) ?? NaN);
      const now = (boosted.get(far) ?? 0) / (boosted.get(other) ?? NaN);
      expect(Math.abs(now / was / k - 1), `${other}: odds ${was.toFixed(3)} to ${now.toFixed(3)}`).toBeLessThan(0.15);
    }
    expect(others).toBeGreaterThan(0);
  });
});

describe("1.1 and 1.2: the weights decide no outcome, and the same stream credits the same players", () => {
  const { rules, hash } = loadRules();
  const strip = (p: PlayResult): unknown => {
    const d = { ...(p.detail as Record<string, unknown>) };
    for (const k of ["participants", "onField", "headline"]) delete d[k];
    d["trace"] = (d["trace"] as { factor: string }[]).filter((e) => e.factor !== "tackler");
    return { ...p, detail: d };
  };

  it("an engine with the ball points moved and the weights tightened gives the same plays, the same stream and other tacklers", () => {
    const other: EngineData = { ...data, participants: edited((c) => { ballAt(22)(c); for (const r of Object.values(c.reach)) r.scaleYards = Math.max(0.5, r.scaleYards / 4); }) };
    const a = createEngine(data);
    const b = createEngine(other);
    const league = { home, away };
    const rngA = Rng.fromSeed(31);
    const rngB = Rng.fromSeed(31);
    const callRng = Rng.fromSeed(32);
    let plays = 0;
    let moved = 0;
    for (let g = 0; plays < 3000; g++) {
      const game = randomGame(rules, { gameType: "regularSeason", seed: 5000 + g, rulesHash: hash }, 6000 + g);
      for (const s of game.states) {
        if (s.phase !== "scrimmage" && s.phase !== "try" && s.phase !== "kickoff") continue;
        const calls = callsFor(s, rules, data.caller, callRng, plays % 2 === 1);
        const pa = a(s, calls.offense, calls.defense, league, rngA);
        const pb = b(s, calls.offense, calls.defense, league, rngB);
        plays++;
        expect(rngB.getState()).toEqual(rngA.getState());
        expect(strip(pb)).toEqual(strip(pa));
        const t = (p: PlayResult): unknown => (p.detail as { participants?: { tackler?: string } }).participants?.tackler;
        expect(t(pb) === undefined).toBe(t(pa) === undefined);
        if (t(pa) !== t(pb)) moved++;
      }
    }
    expect(moved).toBeGreaterThan(plays / 20);
  });

  it("the same credit stream names the same players twice", () => {
    for (const s of SETUPS) {
      const credit = createCredit(data.participants);
      for (let i = 1; i <= 50; i++) expect(credit(inputOf(s), Rng.fromSeed(i))).toEqual(credit(inputOf(s), Rng.fromSeed(i)));
    }
  });
});

describe("malformed values fail loading with participants.json named", () => {
  const { rules } = loadRules();
  const raw = Object.fromEntries(Object.entries(ENGINE_FILES).map(([k, p]) => [k, readJson(p)])) as unknown as Parameters<typeof parseEngineData>[0];
  const load = (f: (c: Mutable) => void): (() => unknown) => {
    const c = structuredClone(raw.participants) as Mutable;
    f(c);
    return () => parseEngineData({ ...raw, participants: c }, rules, loadCallerData());
  };
  const first = <T>(o: Record<string, T>): string => Object.keys(o)[0] as string;

  it("control: the shipped file loads", () => {
    expect(load(() => undefined)).not.toThrow();
  });

  it.each<[string, (c: Mutable) => void]>([
    ["a distance weight that is text", (c) => { (c.reach[first(c.reach)] as { scaleYards: unknown }).scaleYards = "near"; }],
    ["a distance weight of zero", (c) => { (c.reach[first(c.reach)] as { scaleYards: number }).scaleYards = 0; }],
    ["a negative distance weight", (c) => { (c.reach[first(c.reach)] as { scaleYards: number }).scaleYards = -5; }],
    ["no distance weight at all", (c) => { delete (c as Partial<Mutable>).reach; }],
    ["an alignment that is text", (c) => { (c.alignment.defense["base"] as Record<string, unknown>)["CB1"] = "wide"; }],
    ["a slot missing from a package", (c) => { delete (c.alignment.defense["nickel"] as Record<string, number>)["CB3"]; }],
    ["an unknown slot in a package", (c) => { (c.alignment.defense["base"] as Record<string, number>)["CB9"] = 3; }],
    ["a package missing", (c) => { delete c.alignment.defense["dime"]; }],
    ["an unknown package", (c) => { c.alignment.defense["quarter"] = { CB1: 0 }; }],
    ["an unknown formation", (c) => { c.alignment.offense["wishbone"] = { QB1: 0 }; }],
    ["a formation missing", (c) => { delete c.alignment.offense["shotgun"]; }],
    ["a kick unit's slot missing", (c) => { delete (c.alignment.kick["kickoff"] as Record<string, number>)["S2"]; }],
    ["an unknown preset alignment", (c) => { c.alignment.presetAlignment["nickelCover9"] = { S1: 0 }; }],
    ["a formation with no strong side", (c) => { delete c.ballPoint.strong["heavy"]; }],
    ["a strong side that is neither left nor right", (c) => { c.ballPoint.strong["heavy"] = 0; }],
    ["a target with no ball point", (c) => { delete (c.ballPoint.completion["shotgun"]?.["shortPass"] as Record<string, number>)["WR2"]; }],
    ["a ball point that is text", (c) => { ((c.ballPoint.completion["shotgun"] as Record<string, Record<string, unknown>>)["shortPass"] as Record<string, unknown>)["WR2"] = "right"; }],
    ["no completion table", (c) => { delete (c.ballPoint as Partial<Mutable["ballPoint"]>).completion; }],
  ])("%s", (_what, f) => {
    expect(load(f)).toThrow(/participants\.json/);
  });
});
