// Independent tests of docs/specs/m3-recommendations.md milestone C: C1 to C7, as amended by
// m3-m4-reconciliation.md CR8 (opponent factors off while styles are off) and PR3 (QB sneak grouped).

import { describe, expect, it, vi } from "vitest";
import type { RecommendConfig, RecommendData } from "../../../shared/src/recommend";
import { parseRecommendConfig } from "../../../shared/src/recommend-schema";
import type { DecisionRequest, Situation } from "../../../shared/src/types";
import { loadRecommendData, readRecommendJson } from "../../../../scripts/recommend/data";
import { json } from "../../../shared/test/spec-support";
import { toSituation } from "../../src/game/situation";
import { averageCoachFor, setupGame } from "../../src/loop/league";
import { prepareGame, type GameEvent } from "../../src/loop/play";
import { answerSession, startSession, type Session } from "../../src/loop/session";
import { believe, defensePrior, offensePrior, styledPrior, type Belief, type Opponent } from "../../src/recommend/belief";
import { createEdges } from "../../src/recommend/edges";
import { observedPlays, situationClass, tendencies, type ObservedPlay } from "../../src/recommend/tendency";
import { createValuer, valueKit } from "../../src/recommend/values";
import { Rng } from "../../src/rng";
import { scrimmageState } from "../support/engine-fixtures";
import { game, teams } from "./support";

vi.setConfig({ testTimeout: 60_000 });

const data = loadRecommendData(game);
const on: RecommendData = { ...data, staff: { ...data.staff, enabled: true } };
const rules = game.engine.rules;
const at = (spot: number, down: number, distance: number): Situation => toSituation(scrimmageState(spot, down, distance), rules);
const late = (s: Situation, scoreDiff: number): Situation => ({ ...s, quarter: 4, secondsLeftInHalf: 100, secondsLeftInGame: 100, scoreDiff });

interface Screen { readonly id: string; readonly choices: readonly { readonly id: string }[] }
const screens = json<{ screens: readonly Screen[] }>("data/calls/catalog.json").screens;
const choices = (...wanted: string[]): string[] => wanted.flatMap((id) => screens.find((s) => s.id === id)!.choices.map((c) => c.id));
const OFFENSE_LEAVES = choices("offense.run", "offense.pass");
const PRESETS = choices("defense.base", "defense.nickel", "defense.dime", "defense.specials");
const BLITZES = ["nickelCover1Blitz", "dimeCover0Blitz"];

const SITUATIONS: readonly Situation[] = [
  at(40, 1, 10), at(75, 2, 3), at(55, 3, 1), at(70, 3, 4), at(25, 3, 9), at(20, 3, 18), at(62, 4, 2), at(94, 3, 6), at(2, 4, 12),
  late(at(45, 3, 8), -10), late(at(45, 3, 8), 10),
];
const LONG = SITUATIONS.filter((s) => s.down >= 3 && s.yardsToGo >= 4);
const DEFENSE: Opponent = { side: "defense", style: { blitzLean: 0 } };
const OFFENSE: Opponent = { side: "offense", style: { passLean: 0, fourthDown: 0, tempo: 0 } };
const HOT: readonly Opponent[] = [
  { side: "defense", style: { blitzLean: 2 } },
  { side: "offense", style: { passLean: 2, fourthDown: 2, tempo: 0 } },
];
const snap = (situation: Situation, call: string, side: Opponent["side"]): ObservedPlay =>
  side === "offense" ? { situation, offenseTeam: "away", offense: call, defense: "baseCover3" } : { situation, offenseTeam: "home", offense: "shortPass", defense: call };
/** `count` snaps drawn from any call on a side and any of the situations, on a test's own seed. */
function history(seed: number, side: Opponent["side"], count: number, from: readonly Situation[] = SITUATIONS): ObservedPlay[] {
  const rng = Rng.fromSeed(seed);
  const calls = side === "offense" ? OFFENSE_LEAVES : PRESETS;
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rng.nextFloat() * xs.length)] as T;
  // Lean on two calls so the counts are lopsided, as a real opponent's are.
  const loved = [pick(calls), pick(calls)];
  return Array.from({ length: count }, () => snap(pick(from), rng.nextFloat() < 0.6 ? pick(loved) : pick(calls), side));
}
const total = (b: Belief): number => b.reduce((a, c) => a + c.p, 0);
const shareOf = (b: Belief, calls: readonly string[]): number => total(b.filter((c) => calls.includes(c.call)));
const distance = (a: Belief, b: Belief): number => a.reduce((x, c, i) => x + Math.abs(c.p - b[i]!.p), 0);

describe("C1: the groups and classes cover everything once", () => {
  const raw = readRecommendJson("config") as RecommendConfig;

  it("every catalog offense leaf and defense preset is in exactly one group", () => {
    expect(OFFENSE_LEAVES).toContain("qbSneak");
    expect(PRESETS.length).toBeGreaterThan(10);
    for (const [side, calls] of [["offense", OFFENSE_LEAVES], ["defense", PRESETS]] as const) {
      expect(data.config.groups[side].flatMap((g) => g.calls).sort()).toEqual([...calls].sort());
    }
  });

  it("every down and distance is in exactly one class", () => {
    for (let down = 1; down <= 4; down++) {
      for (let d = 1; d <= 99; d++) {
        expect(data.config.classes.filter((c) => c.downs.includes(down) && d >= c.distance[0] && d <= c.distance[1]), `${down} and ${d}`).toHaveLength(1);
      }
    }
  });

  it("a missing or doubled call fails on either side, whichever call it is", () => {
    for (const side of ["offense", "defense"] as const) {
      const groups = raw.groups[side];
      for (const call of side === "offense" ? OFFENSE_LEAVES : PRESETS) {
        const missing = groups.map((g) => ({ ...g, calls: g.calls.filter((c) => c !== call) })).filter((g) => g.calls.length > 0);
        const doubled = [...groups, { id: "again", label: "Again", calls: [call] }];
        for (const bad of [missing, doubled]) {
          expect(() => parseRecommendConfig({ ...raw, groups: { ...raw.groups, [side]: bad } }, game.engine), `${side} ${call}`).toThrow(call);
        }
      }
    }
  });
});

describe("C2: nothing observed", () => {
  it("belief is the prior exactly, on both sides, whatever the style and Scouting", () => {
    for (const s of SITUATIONS) {
      for (const opponent of [OFFENSE, DEFENSE, ...HOT]) {
        for (const scouting of [0, 65, 99]) {
          const b = believe(s, opponent, [], scouting, on);
          expect(b.belief).toStrictEqual(styledPrior(s, opponent, scouting, on));
          expect(b.belief).toStrictEqual(b.prior);
        }
      }
    }
  });

  it("a neutral style's prior is the fitted shares, and snaps of another kind leave it alone", () => {
    const long = LONG[0]!;
    expect(believe(long, DEFENSE, [], 65, on).belief).toStrictEqual(defensePrior(long, on));
    expect(believe(long, OFFENSE, [], 65, on).belief).toStrictEqual(offensePrior(long, on));
    const early = history(5, "defense", 20, [at(40, 1, 10), at(60, 2, 7)]);
    expect(believe(long, DEFENSE, early, 65, on).belief).toStrictEqual(defensePrior(long, on));
  });
});

describe("C3: a belief is shares, and never brings a call back", () => {
  it("sums to 1 within 1e-9 and gives no share to a call the prior gives 0", () => {
    let zeros = 0;
    for (let seed = 1; seed <= 40; seed++) {
      for (const opponent of [OFFENSE, DEFENSE, ...HOT]) {
        for (const s of SITUATIONS) {
          // Include many snaps of calls this prior gives nothing.
          const prior = styledPrior(s, opponent, 65, on);
          const dead = prior.filter((c) => c.p === 0).map((c) => snap(s, c.call, opponent.side)).slice(0, 10);
          const { belief } = believe(s, opponent, [...history(seed, opponent.side, 40), ...dead], (seed * 7) % 100, on);
          expect(Math.abs(total(belief) - 1)).toBeLessThanOrEqual(1e-9);
          belief.forEach((c, i) => {
            expect(c.p).toBeGreaterThanOrEqual(0);
            if (prior[i]!.p !== 0) return;
            zeros++;
            expect(c.p, c.call).toBe(0);
          });
        }
      }
      if (zeros > 0 && seed >= 5) break;
    }
    expect(zeros).toBeGreaterThan(0);
  }, 30_000);
});

describe("C4: more of the same never lowers it", () => {
  const blitzShare = (s: Situation, seen: readonly ObservedPlay[]): number => shareOf(believe(s, DEFENSE, seen, 65, on).belief, BLITZES);

  it("each added long-yardage blitz, 0 to 30, on top of a mixed game, all in one spot", () => {
    for (const s of LONG) {
      for (const background of [[], history(3, "defense", 12, [s]), history(9, "defense", 40, [s])]) {
        let last = blitzShare(s, background);
        for (let n = 1; n <= 30; n++) {
          const share = blitzShare(s, [...background, ...Array.from({ length: n }, () => snap(s, BLITZES[n % 2]!, "defense"))]);
          expect(share, `n ${n}`).toBeGreaterThanOrEqual(last);
          last = share;
        }
      }
    }
  });

  it("one more blitz in another long-yardage spot, after 0 to 30 blitzes, never lowers it either", () => {
    let worst = { drop: 0, where: "" };
    for (const now of LONG) {
      for (const before of LONG) {
        for (const added of LONG) {
          for (let n = 0; n <= 30; n++) {
            const seen = Array.from({ length: n }, () => snap(before, BLITZES[0]!, "defense"));
            const drop = blitzShare(now, seen) - blitzShare(now, [...seen, snap(added, BLITZES[0]!, "defense")]);
            if (drop > worst.drop) worst = { drop, where: `after ${n} at ${before.down}&${before.yardsToGo}, one more at ${added.down}&${added.yardsToGo} q${added.quarter}, asked at ${now.down}&${now.yardsToGo}` };
          }
        }
      }
    }
    expect(worst.drop, worst.where).toBeLessThanOrEqual(1e-12);
  }, 60_000);

  it("observations in one class leave the other classes' ratios as they were", () => {
    for (const side of ["offense", "defense"] as const) {
      const opponent = side === "offense" ? OFFENSE : DEFENSE;
      const prior = (s: Situation): Belief => styledPrior(s, opponent, 65, on);
      const spots = { early: at(40, 1, 10), short: at(55, 3, 2), long: at(25, 3, 9) };
      const start = history(11, side, 30, Object.values(spots));
      for (const [changed, from] of Object.entries(spots)) {
        const more = [...start, ...history(12, side, 25, [from])];
        for (const [asked, s] of Object.entries(spots)) {
          const [a, b] = [start, more].map((seen) => tendencies(s, side, seen, prior, 65, on.config));
          if (asked === changed) expect(b).not.toStrictEqual(a);
          else expect(b, `${asked} after more ${changed}`).toStrictEqual(a);
        }
      }
    }
  });
});

describe("C5: a better scout moves sooner and knows more", () => {
  it("for the same observations Scouting 95 moves belief at least as far from the prior as 30", () => {
    for (const opponent of [OFFENSE, DEFENSE]) {
      for (let seed = 1; seed <= 25; seed++) {
        const s = SITUATIONS[seed % SITUATIONS.length]!;
        const seen = history(seed, opponent.side, 1 + ((seed * 13) % 60));
        const moved = (scouting: number): number => {
          const b = believe(s, opponent, seen, scouting, on);
          return distance(b.belief, b.prior);
        };
        expect(moved(95), `${opponent.side} seed ${seed}`).toBeGreaterThanOrEqual(moved(30));
      }
    }
  });

  it("with a +2 style the Scouting 95 prior is closer to the fully tilted shares than the Scouting 30 prior", () => {
    for (const opponent of HOT) {
      let closer = 0;
      for (const s of SITUATIONS) {
        const truth = opponent.side === "offense" ? offensePrior(s, on, { style: opponent.style, strength: 1 }) : defensePrior(s, on, { style: opponent.style, strength: 1 });
        const miss = (scouting: number): number => distance(styledPrior(s, opponent, scouting, on), truth);
        expect(miss(95)).toBeLessThanOrEqual(miss(30));
        if (miss(95) < miss(30)) closer++;
      }
      expect(closer).toBeGreaterThan(SITUATIONS.length / 2);
    }
  });
});

/** Answers a request with any legal option at each screen. */
function randomPath(request: DecisionRequest, rng: Rng): string[] {
  const path: string[] = [];
  let screen = request.screens[0];
  while (screen !== undefined) {
    // "Same call" is left out, so the path's last step names the call made.
    const legal = screen.options.filter((o) => o.legal && o.id !== "sameCall");
    const o = legal[Math.floor(rng.nextFloat() * legal.length)]!;
    path.push(o.id);
    const next = o.opens;
    screen = next === undefined ? undefined : request.screens.find((x) => x.id === next);
  }
  return path;
}

describe("C6: the observed list from a game being played", () => {
  const counted = (events: readonly GameEvent[]) => events.filter((e) => e.t === "play").filter((e) => e.before.phase === "scrimmage" && e.play.kind !== "noPlay" && e.offense.call !== "punt" && e.offense.call !== "fieldGoal");

  it("at every pending request it holds the past scrimmage snaps only, with nothing from the pending one", () => {
    const kit = prepareGame(game, { standouts: false });
    const coach = averageCoachFor(game);
    const left = { try: 0, punt: 0, fieldGoal: 0, noPlay: 0 };
    let answered = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const setup = setupGame(teams, 2026, seed, () => coach);
      const rng = Rng.fromSeed(1000 + seed);
      let session: Session = startSession(setup, kit, "home");
      let last: readonly ObservedPlay[] = [];
      let called: { kind: string; call: string } | null = null;
      while (session.request !== null) {
        const events = session.run?.events ?? [];
        const list = observedPlays(events, rules);
        expect(list).toHaveLength(counted(events).length);
        expect(list.slice(0, last.length)).toStrictEqual(last);
        // The call answered last time shows up only now that it has been played.
        const fresh = list[last.length];
        if (called !== null && fresh !== undefined && fresh.offenseTeam === (called.kind === "offenseCall" ? "home" : "away")) {
          if (called.kind === "defenseCall" && fresh.defense !== null) {
            expect(fresh.defense).toBe(called.call);
            answered++;
          }
        }
        last = list;
        const path = randomPath(session.request, rng);
        called = session.request.kind === "defenseCall" ? { kind: "defenseCall", call: path[path.length - 1]! } : null;
        const r = answerSession(session, setup, kit, { seq: session.request.seq, path });
        if (!r.ok) throw new Error(r.error.message);
        session = r.session;
      }
      for (const e of session.run!.events) {
        if (e.t !== "play") continue;
        if (e.before.phase === "try") left.try++;
        if (e.offense.call === "punt") left.punt++;
        if (e.offense.call === "fieldGoal") left.fieldGoal++;
        if (e.play.kind === "noPlay") left.noPlay++;
      }
      expect(observedPlays(session.run!.events, rules)).toHaveLength(counted(session.run!.events).length);
      expect(last.length).toBeGreaterThan(50);
    }
    expect(answered).toBeGreaterThan(50);
    // Each kind of play that must be left out did happen.
    for (const [what, n] of Object.entries(left)) expect(n, what).toBeGreaterThan(0);
  }, 60_000);
});

describe("C7: the counts behind a tendency", () => {
  it("n and e match the observed list for that class and group, on both sides", () => {
    for (const opponent of [OFFENSE, DEFENSE, ...HOT]) {
      const side = opponent.side;
      // An offense's log also holds kneels and spikes, which belong to no group.
      const noise = side === "offense" ? [snap(SITUATIONS[0]!, "kneel", side), snap(SITUATIONS[0]!, "spike", side)] : [];
      const seen = [...history(21, side, 120), ...noise];
      for (const s of SITUATIONS) {
        const classId = situationClass(s, on.config)!;
        const same = seen.filter((o) => situationClass(o.situation, on.config) === classId && !noise.includes(o));
        const found = believe(s, opponent, seen, 65, on).tendencies;
        expect(found.map((t) => t.group)).toEqual(on.config.groups[side].map((g) => g.id));
        for (const t of found) {
          const calls = on.config.groups[side].find((g) => g.id === t.group)!.calls;
          expect(t.classId).toBe(classId);
          expect(t.n).toBe(same.filter((o) => calls.includes(side === "offense" ? o.offense : o.defense!)).length);
          expect(t.e).toBeCloseTo(same.reduce((a, o) => a + shareOf(styledPrior(o.situation, opponent, 65, on), calls), 0), 9);
        }
      }
    }
  });

  it("the edges hand the same counts on, and none while styles are off (CR8)", () => {
    const seen = history(31, "defense", 60);
    const s = LONG[0]!;
    const input = {
      valuer: createValuer(valueKit(game, { standouts: false }), s),
      teams: { offense: { pool: teams[0]!.pool }, defense: { pool: teams[1]!.pool } },
      opponent: DEFENSE, observed: seen, scouting: 65,
    };
    const found = createEdges({ ...input, data: on }).beliefs.tendencies;
    const calls = new Map(on.config.groups.defense.map((g) => [g.id, g.calls]));
    expect(found.length).toBeGreaterThan(0);
    for (const t of found) expect(t.n).toBe(seen.filter((o) => situationClass(o.situation, on.config) === "long" && calls.get(t.group)!.includes(o.defense!)).length);
    expect(createEdges({ ...input, data }).beliefs.tendencies).toEqual([]);
  });
});
