// M4 milestone G, trades (docs/specs/m4-franchise-core.md, "Trades (G)" and criteria G1 to G7).
// Written by the test-writer from the spec and from data/franchise/trade-ai.json's note; the
// implementation was read only for its interface. The model's numbers are recomputed here by
// spec-trades-support.ts from the data file. The long runs (G6's 10,000 trades and the G8 report)
// are in test/franchise/spec-trades.heavy.test.ts.
//
// Window fixtures are built from hand-made final results (spec-playoffs-support.ts `fabricated`)
// on a drafted franchise's real schedule, so no week is simmed. The playoffs fixture plays only the
// season's last game for real, so the code itself moves the phase on.
//
// The engine's playGame is wrapped by a module mock that passes every call through unchanged and
// records the setup it was given (G7: the next game uses the new rosters).
//
// Spec silent, and how it is tested here:
// - Which code wins when an offer breaks two rules at once (say a closed window and an invalid
//   roster): every fixture breaks exactly one rule.
// - The words for each case: the codes and their fields are the shared types' (badOffer with a
//   reason for unequal counts, over the cap and the user's own team; windowClosed with a reason).
// - gameInProgress while the week also has final games: tested as gameInProgress (the spec's
//   edge case "A trade is proposed while the user's game is in progress: gameInProgress").
// - After the title game (phase complete): tested as closed, like the playoffs.
// - "Lowers its own model value" (G5) is read as the AI team's gap by its own model (value in on
//   the roster after, value out on the roster now). The other reading, its whole roster's model
//   value, is reported in the heavy file, not gated.
// - createsNeed follows the note in trade-ai.json: a position whose projected starters' mean falls
//   by more than need.maxStarterDrop; valueTooLow is checked first.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState, TeamId, TradeAnswer, TradeOffer, TradePreview, TradeSideValue } from "../../../shared/src/franchise";
import { createFranchise, evaluateTrade, franchiseKit, proposeTrade, runDraft, simGame, teamSummary, tradeWindow } from "../../src/franchise";
import type { GameKit, GameRecord, GameSetup } from "../../src/loop/play";
import type { Rng } from "../../src/rng";
import { deepFreeze, POSITIONS, prng, roundTrip, shippedData, specCurve, specLimits, value } from "./spec-support";
import type { Position } from "./spec-support";
import { seasonStart, specDepthOrder, specOpenWeek } from "./spec-weeks-support";
import {
  G5_OFFERS,
  G5_SEEDS,
  G_SEED,
  gamesInWeek,
  limitBreaks,
  numberingProblems,
  randomOffer,
  ratedIndex,
  reverse,
  rosterOf,
  round6,
  rosterProblems,
  specAiAnswer,
  specGap,
  specTeamValue,
  specTrade,
  needBreaks,
  baselineBreaks,
  specValid,
  specWindow,
  withResults,
} from "./spec-trades-support";
import type { LimitBreak } from "./spec-trades-support";

const spy = vi.hoisted(() => ({ setups: [] as GameSetup[] }));

vi.mock("../../src/loop/play", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/loop/play")>();
  return {
    ...actual,
    playGame: (setup: GameSetup, kit: GameKit, rng: Rng): GameRecord => {
      spy.setups.push(setup);
      return actual.playGame(setup, kit, rng);
    },
  };
});

vi.setConfig({ testTimeout: 180_000 });

const data: FranchiseData = shippedData();
const limits = specLimits(data);
let kit: GameKit;
let start: FranchiseState;
let user: TeamId;

beforeAll(() => {
  kit = franchiseKit(data);
  start = deepFreeze(seasonStart(data, G_SEED));
  user = start.settings.userTeam;
});

beforeEach(() => {
  spy.setups.length = 0;
});

// ---------------------------------------------------------------- helpers

const posOf = (state: FranchiseState): Map<string, Position> => new Map(state.players.map((p) => [p.id, p.position]));
const aiTeams = (state: FranchiseState): TeamId[] => state.teams.map((t) => t.id).filter((t) => t !== state.settings.userTeam);

/**
 * The answer against the independent model (lead's ruling 2026-11-29): the same code; for accepted
 * and valueTooLow exactly the fields code, valueBefore, valueAfter, gap, margin, with valueBefore and
 * valueAfter the AI team's whole-roster model value now and after the trade (to 1e-9) and gap their
 * difference; for createsNeed the partner, a position that breaks the baseline rule and the data's
 * maxStarterDrop.
 */
function expectModelAnswer(actual: TradeAnswer, expected: ReturnType<typeof specAiAnswer>, offer: TradeOffer, state: FranchiseState): void {
  expect(actual.code).toBe(expected.code);
  if (actual.code === "accepted" || actual.code === "valueTooLow") {
    const g = specGap(state, data, offer);
    const a = actual as unknown as Record<string, number>;
    expect(Object.keys(actual).sort()).toEqual(["code", "gap", "margin", "valueAfter", "valueBefore"]);
    expect(a["valueBefore"]).toBeCloseTo(g.before, 9);
    expect(a["valueAfter"]).toBeCloseTo(g.after, 9);
    if (!("gap" in actual)) throw new Error("the answer has no numbers with opinions off");
    expect(actual.gap).toBeCloseTo(expected.gap, 9);
    expect(actual.margin).toBe(expected.margin);
  } else if (actual.code === "createsNeed") {
    expect(actual.teamId).toBe(offer.partner);
    expect(expected.needs).toContain(actual.position);
    if (!("baseline" in actual)) throw new Error("the answer has no numbers with opinions off");
    expect(actual.maxDrop).toBe(data.tradeAi.need.maxStarterDrop);
    const breaks = needBreaks(state, data, offer);
    const named = breaks.find((x) => x.position === actual.position) as (typeof breaks)[number];
    expect(actual.baseline).toBeCloseTo(named.baseline, 9);
    expect(actual.startersBefore).toBeCloseTo(named.before, 9);
    expect(actual.startersAfter).toBeCloseTo(named.after, 9);
    expect(actual.shortfall).toBeCloseTo(round6(named.baseline - named.after), 9);
    // The largest shortfall, ties in POSITIONS order (the answer type's documented rule).
    const best = breaks.reduce((m, x) => (round6(x.baseline - x.after) > round6(m.baseline - m.after) ? x : m));
    expect(actual.position).toBe(best.position);
  }
}

/** A side's values: before and after the team's whole-roster model value, gap their difference; each listed player's base, factor and value follow the data. */
function expectSide(actual: TradeSideValue, teamId: TeamId, before: number, after: number): void {
  const cfg = data.tradeAi;
  expect(actual.teamId).toBe(teamId);
  expect(actual.valueBefore).toBeCloseTo(before, 9);
  expect(actual.valueAfter).toBeCloseTo(after, 9);
  expect(actual.gap).toBeCloseTo(round6(after - before), 9);
  for (const c of actual.changes) {
    for (const x of [c.before, c.after]) {
      if (x === null) continue;
      expect(x.base).toBeCloseTo(cfg.positionWeight[x.position] * specCurve(cfg.valueCurve, x.overall), 9);
      expect(x.factor).toBe(x.role === "starter" ? cfg.need.starter : cfg.need.bench);
      expect(x.value).toBeCloseTo(x.base * x.factor, 9);
    }
  }
}

/** The user's whole-roster model change (the same model, shown for comparison). */
function userTotals(state: FranchiseState, offer: TradeOffer): [number, number] {
  const t = specTrade(state, data, offer);
  return [specTeamValue(t.userBefore, data), specTeamValue(t.userAfter, data)];
}

/** Offers k for k, k players at `give` positions of the user for k at `get` positions of the partner. */
function* offersBy(state: FranchiseState, partners: readonly TeamId[], k: number, givePos: Position, getPos: Position): Generator<TradeOffer> {
  const pos = posOf(state);
  const rated = ratedIndex(state, data);
  const byOverall = (ids: readonly string[]): string[] => [...ids].sort((a, b) => (rated.get(b)?.overall ?? 0) - (rated.get(a)?.overall ?? 0) || (a < b ? -1 : 1));
  const mine = byOverall((state.rosters[state.settings.userTeam] ?? []).filter((id) => pos.get(id) === givePos));
  for (const partner of partners) {
    const theirs = byOverall((state.rosters[partner] ?? []).filter((id) => pos.get(id) === getPos));
    if (mine.length < k || theirs.length < k) continue;
    // Windows of k consecutive players by overall, from the top and from the bottom.
    for (let i = 0; i + k <= mine.length; i++) for (let j = 0; j + k <= theirs.length; j++) yield { partner, give: mine.slice(i, i + k), get: theirs.slice(j, j + k) };
  }
}

/** The first valid offer (spec rules) whose independent AI answer has the code wanted. */
function findByCode(state: FranchiseState, code: "accepted" | "valueTooLow" | "createsNeed", sameposition: boolean): TradeOffer {
  for (const k of [1, 2, 3]) {
    for (const a of POSITIONS) {
      for (const b of POSITIONS) {
        if (sameposition !== (a === b)) continue;
        for (const offer of offersBy(state, aiTeams(state).slice(0, 8), k, a, b)) {
          if (specValid(state, data, offer) && specAiAnswer(state, data, offer).code === code) return offer;
        }
      }
    }
  }
  throw new Error(`no ${code} offer found`);
}

/** The first offer with exactly one roster break, of the kind wanted. */
function findBreak(state: FranchiseState, want: { team: "user" | "partner"; side: "under" | "over" }): { offer: TradeOffer; broken: LimitBreak } {
  const u = state.settings.userTeam;
  for (const k of [1, 2, 3]) {
    for (const a of POSITIONS) {
      for (const b of POSITIONS) {
        if (a === b) continue;
        for (const offer of offersBy(state, aiTeams(state).slice(0, 8), k, a, b)) {
          const breaks = limitBreaks(state, data, offer);
          if (breaks.length !== 1) continue;
          const x = breaks[0] as LimitBreak;
          if ((x.teamId === u) !== (want.team === "user")) continue;
          if ((x.count < x.min) !== (want.side === "under")) continue;
          return { offer, broken: x };
        }
      }
    }
  }
  throw new Error(`no offer breaking ${want.team} ${want.side}`);
}

/** proposeTrade returns the same state object and a JSON-equal state; evaluateTrade changes nothing either. */
function expectRefused(state: FranchiseState, offer: TradeOffer): TradeAnswer {
  const before = JSON.stringify(state);
  const preview = evaluateTrade(state, data, offer);
  const out = proposeTrade(state, data, offer);
  expect(out.state).toBe(state);
  expect(out.trade).toBeNull();
  expect(JSON.stringify(state)).toBe(before);
  expect(out.answer).toEqual(preview.answer);
  expect(out.answer.code).not.toBe("accepted");
  return out.answer;
}

let acceptedOffer: TradeOffer;
beforeAll(() => {
  acceptedOffer = findByCode(start, "accepted", true);
});

// ---------------------------------------------------------------- G1

describe("G1: the window, at every boundary", () => {
  const closed = (state: FranchiseState, reason: string): TradeAnswer => ({ code: "windowClosed", reason, openWeek: specOpenWeek(state), afterWeek: data.tradeAi.tradeDeadline.afterWeek }) as TradeAnswer;

  it("the deadline week is 9 in trade-ai.json (spec: tradeDeadline.afterWeek is 9)", () => {
    expect(data.tradeAi.tradeDeadline.afterWeek).toBe(9);
  });

  it("closed in the draft, before the first pick and mid-draft", () => {
    const made = value(createFranchise(data, { seed: G_SEED, userTeam: "T00", draftSlot: "random" }));
    const mid = value(runDraft(made, data)).state;
    for (const s of [made, mid]) {
      expect(s.phase).toBe("draft");
      expect(specWindow(s, data)).toMatchObject({ open: false, reason: "draft" });
      expect(tradeWindow(s, data)).toEqual(closed(s, "draft"));
      // An offer of players the two teams hold right now: never accepted, nothing changes.
      const partner = aiTeams(s).find((t) => (s.rosters[t] ?? []).length > 0) ?? "T01";
      const offer = { partner, give: (s.rosters[user] ?? []).slice(0, 1), get: (s.rosters[partner] ?? []).slice(0, 1) };
      expectRefused(s, offer);
    }
  });

  it("open right after the draft (week 1, nothing final): the found offer is accepted", () => {
    expect(specWindow(start, data)).toEqual({ open: true });
    expect(tradeWindow(start, data)).toBeNull();
    expect(proposeTrade(start, data, acceptedOffer).answer.code).toBe("accepted");
  });

  const weekCases: readonly { name: string; full: number; partial: number | "allButOne"; open: boolean; reason?: string }[] = [
    { name: "week 1, one game final", full: 0, partial: 1, open: false, reason: "weekInProgress" },
    { name: "week 1, all but one final", full: 0, partial: "allButOne", open: false, reason: "weekInProgress" },
    { name: "week 1 all final, week 2 none", full: 1, partial: 0, open: true },
    { name: "week 5 (byes) one game final", full: 4, partial: 1, open: false, reason: "weekInProgress" },
    { name: "week 9, one game final", full: 8, partial: 1, open: false, reason: "weekInProgress" },
    { name: "week 9, all but one final", full: 8, partial: "allButOne", open: false, reason: "weekInProgress" },
    { name: "deadline day: week 9 all final, no week 10 game final", full: 9, partial: 0, open: true },
    { name: "the first week 10 game final", full: 9, partial: 1, open: false, reason: "deadlinePassed" },
    { name: "week 10 all but one final", full: 9, partial: "allButOne", open: false, reason: "deadlinePassed" },
    { name: "week 10 all final, week 11 none (between weeks, but past the deadline)", full: 10, partial: 0, open: false, reason: "deadlinePassed" },
    { name: "week 17 all final", full: 17, partial: 0, open: false, reason: "deadlinePassed" },
  ];

  for (const c of weekCases) {
    it(`${c.open ? "open" : "closed"}: ${c.name}`, () => {
      const n = c.partial === "allButOne" ? gamesInWeek(start, c.full + 1).length - 1 : c.partial;
      const s = withResults(start, c.full, n);
      expect(s.season.results.length).toBe(start.season.schedule.filter((g) => g.week <= c.full).length + n);
      if (c.open) {
        expect(specWindow(s, data)).toEqual({ open: true });
        expect(tradeWindow(s, data)).toBeNull();
        const done = proposeTrade(s, data, acceptedOffer);
        expect(done.answer.code).toBe("accepted");
        expect(done.trade?.week).toBe(specOpenWeek(s));
      } else {
        expect(specWindow(s, data)).toMatchObject({ open: false, reason: c.reason });
        expect(tradeWindow(s, data)).toEqual(closed(s, c.reason as string));
        expect(expectRefused(s, acceptedOffer)).toEqual(closed(s, c.reason as string));
      }
    });
  }

  it("gameInProgress while the user's game is in progress, in an open window and while the week has other games final", () => {
    const week1User = gamesInWeek(start, 1).find((g) => g.home === user || g.away === user);
    expect(week1User).toBeDefined();
    const gameId = (week1User as { id: string }).id;
    const others = gamesInWeek(start, 1).filter((g) => g.id !== gameId);
    const open: FranchiseState = { ...start, userGameInProgress: { gameId, log: [], build: { dataHash: "d", franchiseDataHash: "f", codeHash: "c" } } };
    const deadlineDay: FranchiseState = { ...withResults(start, 9, 0), userGameInProgress: { gameId: "x", log: [], build: { dataHash: "d", franchiseDataHash: "f", codeHash: "c" } } };
    // Every other week 1 game final, the user's game in progress.
    const midWeek = withResults(start, 0, 0);
    const midWeekState: FranchiseState = {
      ...midWeek,
      season: { ...midWeek.season, results: withResults(start, 1, 0).season.results.filter((r) => others.some((g) => g.id === r.gameId)) },
      userGameInProgress: { gameId, log: [], build: { dataHash: "d", franchiseDataHash: "f", codeHash: "c" } },
    };
    expect(midWeekState.season.results.length).toBe(others.length);
    for (const s of [open, deadlineDay, midWeekState]) {
      const id = (s.userGameInProgress as { gameId: string }).gameId;
      expect(tradeWindow(s, data)).toEqual({ code: "gameInProgress", gameId: id });
      expect(expectRefused(s, acceptedOffer)).toEqual({ code: "gameInProgress", gameId: id });
    }
    // Cleared (null): open again.
    expect(tradeWindow({ ...start, userGameInProgress: null }, data)).toBeNull();
    expect(proposeTrade({ ...start, userGameInProgress: null }, data, acceptedOffer).answer.code).toBe("accepted");
  });

  it("closed for good in the playoffs (the season's last game played for real) and after the title game", () => {
    const last = gamesInWeek(start, 18);
    const almost = withResults(start, 17, last.length - 1);
    const lastId = (last[last.length - 1] as { id: string }).id;
    const playoffs = value(simGame(almost, data, kit, lastId)).state;
    expect(playoffs.phase).toBe("playoffs");
    expect(tradeWindow(playoffs, data)).toEqual(closed(playoffs, "postseason"));
    expect(expectRefused(playoffs, acceptedOffer)).toEqual(closed(playoffs, "postseason"));
    // Spec silent on "complete"; it is after the deadline, so closed.
    const complete: FranchiseState = { ...playoffs, phase: "complete" };
    expect(tradeWindow(complete, data)?.code).toBe("windowClosed");
    expect(expectRefused(complete, acceptedOffer).code).toBe("windowClosed");
  });
});

// ---------------------------------------------------------------- G2

describe("G2: an invalid offer returns its code and changes nothing", () => {
  const partner = (): TeamId => acceptedOffer.partner;
  const mine = (): readonly string[] => start.rosters[user] ?? [];
  const theirs = (): readonly string[] => start.rosters[partner()] ?? [];

  it("unequal counts, both ways", () => {
    for (const offer of [
      { partner: partner(), give: mine().slice(0, 2), get: theirs().slice(0, 1) },
      { partner: partner(), give: mine().slice(0, 1), get: theirs().slice(0, 3) },
    ]) {
      expect(expectRefused(start, offer)).toEqual({ code: "badOffer", reason: "unequalCounts", give: offer.give.length, get: offer.get.length, maxPerSide: data.tradeAi.maxPerSide });
    }
  });

  it("more than the cap per side (maxPerSide + 1 each way)", () => {
    const n = data.tradeAi.maxPerSide + 1;
    expect(data.tradeAi.maxPerSide).toBe(3);
    const offer = { partner: partner(), give: mine().slice(0, n), get: theirs().slice(0, n) };
    expect(expectRefused(start, offer)).toEqual({ code: "badOffer", reason: "tooManyPlayers", give: n, get: n, maxPerSide: 3 });
  });

  it("a player not on the stated team: the partner's player given, a third team's asked for, a free agent asked for", () => {
    const third = aiTeams(start).find((t) => t !== partner()) as TeamId;
    const rostered = new Set(Object.values(start.rosters).flat());
    const freeAgent = start.players.find((p) => !rostered.has(p.id))?.id;
    expect(freeAgent).toBeDefined();
    const cases: readonly [TradeOffer, string, TeamId][] = [
      [{ partner: partner(), give: [theirs()[0] as string], get: [theirs()[1] as string] }, theirs()[0] as string, user],
      [{ partner: partner(), give: [mine()[0] as string], get: [(start.rosters[third] ?? [])[0] as string] }, (start.rosters[third] ?? [])[0] as string, partner()],
      [{ partner: partner(), give: [mine()[0] as string], get: [freeAgent as string] }, freeAgent as string, partner()],
      [{ partner: partner(), give: [mine()[0] as string, (start.rosters[third] ?? [])[0] as string], get: theirs().slice(0, 2) }, (start.rosters[third] ?? [])[0] as string, user],
    ];
    for (const [offer, playerId, teamId] of cases) expect(expectRefused(start, offer)).toEqual({ code: "notYourPlayer", playerId, teamId });
  });

  it("the user's own team as partner", () => {
    const offer = { partner: user, give: mine().slice(0, 1), get: mine().slice(1, 2) };
    expect(expectRefused(start, offer)).toMatchObject({ code: "badOffer", reason: "ownTeam" });
  });

  const kinds = [
    { team: "user", side: "under" },
    { team: "user", side: "over" },
    { team: "partner", side: "under" },
    { team: "partner", side: "over" },
  ] as const;
  for (const want of kinds) {
    it(`a roster outside its limits afterwards: the ${want.team}'s, ${want.side} ${want.side === "under" ? "min" : "max"}`, () => {
      const { offer, broken } = findBreak(start, want);
      expect(expectRefused(start, offer)).toEqual({ code: "invalidRoster", ...broken });
      // And the preview says the same.
      expect(evaluateTrade(start, data, offer).answer).toEqual({ code: "invalidRoster", ...broken });
    });
  }

  it("the edge case: a trade that would leave the partner with no quarterback is blocked by the minimum (QB min 1)", () => {
    expect(limits.QB.min).toBe(1);
    const pos = posOf(start);
    const p = aiTeams(start).find((t) => {
      const n = (start.rosters[t] ?? []).filter((id) => pos.get(id) === "QB").length;
      return n >= 1 && n <= data.tradeAi.maxPerSide;
    }) as TeamId;
    expect(p).toBeDefined();
    const qbs = (start.rosters[p] ?? []).filter((id) => pos.get(id) === "QB");
    const give = (start.rosters[user] ?? []).filter((id) => pos.get(id) === "OL").slice(0, qbs.length);
    const offer = { partner: p, give, get: qbs };
    expect(limitBreaks(start, data, offer)).toContainEqual({ teamId: p, position: "QB", count: 0, min: 1, max: limits.QB.max });
    expect(expectRefused(start, offer).code).toBe("invalidRoster");
  });
});

// ---------------------------------------------------------------- G3

describe("G3: one fixture per reason code, the numbers the model's own", () => {
  const fixture = (code: "accepted" | "valueTooLow" | "createsNeed"): TradeOffer => (code === "accepted" ? acceptedOffer : code === "createsNeed" ? findByCode(start, code, false) : findByCode(start, code, true));

  for (const code of ["accepted", "valueTooLow", "createsNeed"] as const) {
    it(`${code}: the answer and both sides' values equal the model computed from trade-ai.json`, () => {
      const offer = fixture(code);
      const expected = specAiAnswer(start, data, offer);
      expect(expected.code).toBe(code);
      const preview = evaluateTrade(start, data, offer);
      expectModelAnswer(preview.answer, expected, offer, start);
      expect(preview.values).not.toBeNull();
      const values = preview.values as NonNullable<TradePreview["values"]>;
      const g = specGap(start, data, offer);
      expectSide(values.partner, offer.partner, g.before, g.after);
      expectSide(values.user, user, ...userTotals(start, offer));
      if (code === "createsNeed") {
        // valueTooLow did not apply: the gain was at least the margin.
        expect(expected.gap).toBeGreaterThanOrEqual(data.tradeAi.requiredMargin);
      }
    });
  }

  it("valueTooLow at the margin's boundary: a gap just under the margin is refused, a gap at or above it is not refused for value", () => {
    // Over every valid 1-for-1 same-position offer to a few partners: the code splits exactly at the margin.
    let below = 0;
    let atOrAbove = 0;
    let exact = 0;
    let sample: { readonly offer: TradeOffer; readonly gap: number } | null = null;
    for (const pos of POSITIONS) {
      for (const offer of offersBy(start, aiTeams(start).slice(0, 3), 1, pos, pos)) {
        if (!specValid(start, data, offer)) continue;
        const gap = specGap(start, data, offer).gap;
        const code = evaluateTrade(start, data, offer).answer.code;
        if (sample === null && gap > 0) sample = { offer, gap };
        // The rounded gain is compared (spec, revised 2026-11-29), so an offer whose gain is the margin
        // in exact arithmetic is judged like any other: at the margin is not too low.
        if (gap === data.tradeAi.requiredMargin) exact++;
        if (gap < data.tradeAi.requiredMargin) {
          below++;
          expect(code).toBe("valueTooLow");
        } else {
          atOrAbove++;
          expect(code).not.toBe("valueTooLow");
        }
      }
    }
    if (exact === 0 && sample !== null) {
      const atBoundary = { ...data, tradeAi: { ...data.tradeAi, requiredMargin: sample.gap } };
      const justAbove = { ...data, tradeAi: { ...data.tradeAi, requiredMargin: Math.round((sample.gap + 0.000001) * 1e6) / 1e6 } };
      expect(evaluateTrade(start, atBoundary, sample.offer).answer.code).not.toBe("valueTooLow");
      expect(evaluateTrade(start, justAbove, sample.offer).answer.code).toBe("valueTooLow");
      exact++;
    }
    process.stdout.write(`G3 margin boundary: ${below} below, ${atOrAbove} at or above (${exact} of them exactly at the margin after rounding)\n`);
    expect(exact).toBeGreaterThan(0);
    expect(below).toBeGreaterThan(0);
    expect(atOrAbove).toBeGreaterThan(0);
  });

  it("windowClosed, gameInProgress, notYourPlayer and invalidRoster carry only their own fields", () => {
    const s9 = withResults(start, 9, 1);
    expect(evaluateTrade(s9, data, acceptedOffer).answer).toEqual({ code: "windowClosed", reason: "deadlinePassed", openWeek: 10, afterWeek: 9 });
    expect(evaluateTrade({ ...start, userGameInProgress: { gameId: "g1", log: [], build: { dataHash: "d", franchiseDataHash: "f", codeHash: "c" } } }, data, acceptedOffer).answer).toEqual({ code: "gameInProgress", gameId: "g1" });
    const stray = { ...acceptedOffer, get: [(start.rosters[user] ?? [])[5] as string] };
    expect(evaluateTrade(start, data, stray).answer).toEqual({ code: "notYourPlayer", playerId: stray.get[0], teamId: acceptedOffer.partner });
    const { offer, broken } = findBreak(start, { team: "partner", side: "over" });
    expect(evaluateTrade(start, data, offer).answer).toEqual({ code: "invalidRoster", ...broken });
  });

  it("no factor the model does not use: ratings overall does not weigh, names and numbers, the user's other players, third teams' players", () => {
    const offers = [acceptedOffer, fixture("valueTooLow"), fixture("createsNeed")];
    const before = offers.map((o) => evaluateTrade(start, data, o));
    const rand = prng(99);
    const weighted = (pos: Position): Set<string> => new Set(Object.keys(data.overallWeights[pos] ?? {}));
    // 1. Every rating and skill the position's overall weights do not name redrawn, every name and number changed.
    const scrambled: FranchiseState = {
      ...start,
      players: start.players.map((p) => {
        const w = weighted(p.position);
        const redraw = (o: Record<string, number>): Record<string, number> => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, w.has(k) ? v : Math.floor(rand() * 100)]));
        return { ...p, name: `Renamed ${p.id}`, ratings: redraw(p.ratings as Record<string, number>) as typeof p.ratings, skills: redraw(p.skills) };
      }),
    };
    const ovr = ratedIndex(start, data);
    const ovr2 = ratedIndex(scrambled, data);
    for (const [id, r] of ovr) expect(ovr2.get(id)?.overall).toBe(r.overall);
    offers.forEach((o, i) => expect(evaluateTrade(scrambled, data, o).answer).toEqual((before[i] as TradePreview).answer));
    // 2. The user's other players and third teams' players made far better or worse (counts unchanged).
    const involved = new Set(offers.flatMap((o) => [...o.give, ...o.get]));
    const partners = new Set(offers.map((o) => o.partner));
    const elsewhere = new Set(
      Object.entries(start.rosters)
        .filter(([t]) => !partners.has(t))
        .flatMap(([, ids]) => ids)
        .filter((id) => !involved.has(id)),
    );
    const boosted: FranchiseState = {
      ...start,
      players: start.players.map((p) => (elsewhere.has(p.id) ? { ...p, ratings: Object.fromEntries(Object.keys(p.ratings).map((k) => [k, rand() < 0.5 ? 99 : 1])) as typeof p.ratings, skills: Object.fromEntries(Object.keys(p.skills).map((k) => [k, rand() < 0.5 ? 99 : 1])) } : p)),
    };
    offers.forEach((o, i) => {
      const a = evaluateTrade(boosted, data, o);
      expect(a.answer).toEqual((before[i] as TradePreview).answer);
      expect(a.values?.partner).toEqual((before[i] as TradePreview).values?.partner);
    });
  });
});

// ---------------------------------------------------------------- G4

describe("G4: evaluateTrade is pure and agrees with proposeTrade", () => {
  it("for an offer of every code: nothing changes (frozen state, same JSON), the answer equals proposeTrade's, twice and after a JSON round trip", () => {
    const s9 = withResults(start, 9, 1);
    const cases: readonly [FranchiseState, TradeOffer][] = [
      [start, acceptedOffer],
      [start, findByCode(start, "valueTooLow", true)],
      [start, findByCode(start, "createsNeed", false)],
      [start, findBreak(start, { team: "user", side: "under" }).offer],
      [start, { ...acceptedOffer, give: [...acceptedOffer.give, "nope"] }],
      [start, { ...acceptedOffer, get: ["nope"] }],
      [s9, acceptedOffer],
      [deepFreeze({ ...start, userGameInProgress: { gameId: "g", log: [], build: { dataHash: "d", franchiseDataHash: "f", codeHash: "c" } } }), acceptedOffer],
    ];
    for (const [s, offer] of cases) {
      deepFreeze(s);
      const json = JSON.stringify(s);
      const a = evaluateTrade(s, data, offer);
      const b = evaluateTrade(s, data, offer);
      expect(JSON.stringify(s)).toBe(json);
      expect(b).toEqual(a);
      expect(evaluateTrade(roundTrip(s), data, roundTrip(offer))).toEqual(a);
      const done = proposeTrade(s, data, offer);
      expect(JSON.stringify(s)).toBe(json);
      expect(done.answer).toEqual(a.answer);
    }
  });

  it("an accepted trade: the preview's two summaries equal teamSummary after, and the log records the week, the teams, the players and the answer", () => {
    for (const s of [start, withResults(start, 4, 0), withResults(start, 9, 0)]) {
      const preview = evaluateTrade(s, data, acceptedOffer);
      const done = proposeTrade(s, data, acceptedOffer);
      expect(done.answer.code).toBe("accepted");
      expect(preview.after?.user).toEqual(value(teamSummary(done.state, data, user)));
      expect(preview.after?.partner).toEqual(value(teamSummary(done.state, data, acceptedOffer.partner)));
      expect(done.state.trades.length).toBe(s.trades.length + 1);
      const rec = done.state.trades[done.state.trades.length - 1];
      expect(rec).toEqual(done.trade);
      expect(rec?.week).toBe(specOpenWeek(s));
      expect(rec?.seasonIndex).toBe(s.season.index);
      expect(rec?.partner).toBe(acceptedOffer.partner);
      expect([...(rec?.give ?? [])].sort()).toEqual([...acceptedOffer.give].sort());
      expect([...(rec?.get ?? [])].sort()).toEqual([...acceptedOffer.get].sort());
      expect(rec?.answer).toEqual(done.answer);
      // The same offer and state twice: the same new state.
      expect(proposeTrade(s, data, acceptedOffer).state).toEqual(done.state);
    }
  });

  it("the order the players are listed in does not change the answer", () => {
    const multi = findByCode(start, "accepted", true);
    const two = (() => {
      for (const pos of POSITIONS) for (const o of offersBy(start, aiTeams(start).slice(0, 8), 2, pos, pos)) if (specValid(start, data, o) && specAiAnswer(start, data, o).code === "accepted") return o;
      return multi;
    })();
    const flipped = { partner: two.partner, give: [...two.give].reverse(), get: [...two.get].reverse() };
    expect(evaluateTrade(start, data, flipped).answer).toEqual(evaluateTrade(start, data, two).answer);
  });
});

// ---------------------------------------------------------------- G5 and G6 (default-suite slice)

describe("G5 and G6: seeded random valid offers", () => {
  interface Tally {
    valid: number;
    accepted: number;
    reversesChecked: number;
    twoStepChecked: number;
    numberDraws: number;
    codes: Record<string, number>;
  }
  const tally: Tally = { valid: 0, accepted: 0, reversesChecked: 0, twoStepChecked: 0, numberDraws: 0, codes: {} };
  const problems: string[] = [];

  beforeAll(() => {
    const perSeed = Math.ceil(G5_OFFERS / G5_SEEDS.length);
    for (const seed of G5_SEEDS) {
      let s = seasonStart(data, seed);
      const rand = prng(seed);
      let lastAccepted: { offer: TradeOffer; partnerRoster: readonly string[] } | null = null;
      let valid = 0;
      let tries = 0;
      while (valid < perSeed && tries < perSeed * 50) {
        tries++;
        const offer = randomOffer(s, data, rand);
        if (!specValid(s, data, offer)) continue;
        valid++;
        const expected = specAiAnswer(s, data, offer);
        const out = proposeTrade(s, data, offer);
        tally.codes[out.answer.code] = (tally.codes[out.answer.code] ?? 0) + 1;
        try {
          expectModelAnswer(out.answer, expected, offer, s);
        } catch {
          problems.push(`seed ${seed}: ${JSON.stringify(offer)} answered ${JSON.stringify(out.answer)}, model ${JSON.stringify(expected)}`);
        }
        if (out.answer.code !== "accepted") {
          if (out.state !== s) problems.push(`seed ${seed}: a refused offer changed the state`);
          continue;
        }
        tally.accepted++;
        // G5: no accepted trade lowers the AI team's whole-roster model value (recomputed from trade-ai.json).
        const { gap } = specGap(s, data, offer);
        if (!(gap >= data.tradeAi.requiredMargin && gap > 0)) problems.push(`seed ${seed}: accepted with whole-roster gain ${gap.toFixed(3)}`);
        // The ruling's need rule as an invariant: no AI position ends more than maxStarterDrop below its end-of-draft baseline.
        problems.push(...baselineBreaks(out.state, data).map((x) => `seed ${seed}: ${x}`));
        // G6: both rosters, numbers, ids.
        const next = out.state;
        for (const t of [s.settings.userTeam, offer.partner]) problems.push(...rosterProblems(next, data, t).map((x) => `seed ${seed}: ${x}`));
        problems.push(...numberingProblems(s, next, data, offer).map((x) => `seed ${seed}: ${x}`));
        if (next.players !== s.players && JSON.stringify(next.players) !== JSON.stringify(s.players)) problems.push(`seed ${seed}: the players changed`);
        const allBefore = Object.values(s.rosters).flat().sort();
        const allAfter = Object.values(next.rosters).flat().sort();
        if (JSON.stringify(allBefore) !== JSON.stringify(allAfter)) problems.push(`seed ${seed}: the rostered ids changed`);
        for (const id of offer.give) if (!(next.rosters[offer.partner] ?? []).includes(id)) problems.push(`seed ${seed}: ${id} not on ${offer.partner}`);
        for (const id of offer.get) if (!(next.rosters[s.settings.userTeam] ?? []).includes(id)) problems.push(`seed ${seed}: ${id} not on the user's team`);
        for (const [t, ids] of Object.entries(s.rosters)) if (t !== s.settings.userTeam && t !== offer.partner && next.rosters[t] !== ids && JSON.stringify(next.rosters[t]) !== JSON.stringify(ids)) problems.push(`seed ${seed}: ${t} changed`);
        for (const id of [...offer.give, ...offer.get]) {
          const newTeam = offer.give.includes(id) ? offer.partner : s.settings.userTeam;
          const staying = (s.rosters[newTeam] ?? []).filter((x) => !offer.get.includes(x) && !offer.give.includes(x));
          if (staying.some((x) => s.numbers[x] === s.numbers[id])) tally.numberDraws++;
        }
        // G5: the exact reverse, right after, is refused (margin positive).
        const back = proposeTrade(next, data, reverse(offer));
        tally.reversesChecked++;
        if (back.answer.code === "accepted") problems.push(`seed ${seed}: the reverse of ${JSON.stringify(offer)} was accepted`);
        if (back.state !== next) problems.push(`seed ${seed}: the refused reverse changed the state`);
        // Two steps: an earlier accepted trade with another partner, whose roster has not changed
        // since, reversed after this one. The AI's answer reads only its own roster and the players,
        // so it is still refused.
        if (lastAccepted !== null && lastAccepted.offer.partner !== offer.partner) {
          const old = reverse(lastAccepted.offer);
          const same = JSON.stringify(next.rosters[old.partner]) === JSON.stringify(lastAccepted.partnerRoster);
          if (same && specValid(next, data, old)) {
            tally.twoStepChecked++;
            if (proposeTrade(next, data, old).answer.code === "accepted") problems.push(`seed ${seed}: the reverse of an earlier trade was accepted two steps later`);
          }
        }
        lastAccepted = { offer, partnerRoster: [...(next.rosters[offer.partner] ?? [])] };
        s = next;
      }
      tally.valid += valid;
    }
    process.stdout.write(`G5/G6 slice: ${tally.valid} valid offers, ${tally.accepted} accepted, ${tally.reversesChecked} reverses, ${tally.twoStepChecked} two-step reverses, ${tally.numberDraws} traded players whose number was taken; codes ${JSON.stringify(tally.codes)}\n`);
  }, 60_000);

  it(`at least ${G5_OFFERS} valid offers were made, and enough were accepted for the properties to bite`, () => {
    expect(tally.valid).toBeGreaterThanOrEqual(G5_OFFERS);
    expect(data.tradeAi.requiredMargin).toBeGreaterThan(0);
    expect(tally.accepted).toBeGreaterThanOrEqual(20);
    expect(tally.reversesChecked).toBe(tally.accepted);
  });

  it("G3 over every offer, G5 no free value, G6 rosters and numbers after every accepted trade", () => {
    expect(problems.slice(0, 20)).toEqual([]);
  });

  it("the edge case 'a traded player's number is taken on his new team' was reached", () => {
    expect(tally.numberDraws).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- G5, two steps

/** Every way to split a k-for-k offer into two smaller equal-count offers (each side's players split into a subset and the rest). */
function splits(offer: TradeOffer): [TradeOffer, TradeOffer][] {
  const k = offer.give.length;
  const subsets = (n: number): number[][] => {
    const out: number[][] = [];
    for (let m = 1; m < 1 << n; m++) out.push([...Array(n).keys()].filter((i) => (m >> i) & 1));
    return out;
  };
  const out: [TradeOffer, TradeOffer][] = [];
  for (const g of subsets(k)) {
    if (g.length === k) continue;
    for (const h of subsets(k)) {
      if (h.length !== g.length) continue;
      const pickIdx = (xs: readonly string[], idx: number[], inside: boolean): string[] => xs.filter((_, i) => idx.includes(i) === inside);
      out.push([
        { partner: offer.partner, give: pickIdx(offer.give, g, true), get: pickIdx(offer.get, h, true) },
        { partner: offer.partner, give: pickIdx(offer.give, g, false), get: pickIdx(offer.get, h, false) },
      ]);
    }
  }
  return out;
}

describe("G5: splitting a createsNeed trade into two smaller trades does not get through (lead's ruling 2026-11-29)", () => {
  it("for createsNeed offers of 2 and 3 a side, no split accepted as both halves, in either order", () => {
    let needOffers = 0;
    let checked = 0;
    const bad: string[] = [];
    outer: for (const k of [2, 3]) {
      for (const a of POSITIONS) {
        for (const b of POSITIONS) {
          for (const offer of offersBy(start, aiTeams(start).slice(0, 12), k, a, b)) {
            if (!specValid(start, data, offer) || specAiAnswer(start, data, offer).code !== "createsNeed") continue;
            needOffers++;
            for (const [x, y] of splits(offer)) {
              for (const [first, second] of [
                [x, y],
                [y, x],
              ] as const) {
                if (!specValid(start, data, first)) continue;
                const one = proposeTrade(start, data, first);
                if (one.answer.code !== "accepted" || !specValid(one.state, data, second)) continue;
                checked++;
                const two = proposeTrade(one.state, data, second);
                if (two.answer.code === "accepted") bad.push(`${JSON.stringify(offer)} (createsNeed) went through as ${JSON.stringify(first)} then ${JSON.stringify(second)}`);
              }
            }
            if (checked >= 60) break outer;
          }
        }
      }
    }
    process.stdout.write(`G5 two steps: ${needOffers} createsNeed offers, ${checked} splits whose first half was accepted, ${bad.length} got through\n`);
    expect(checked).toBeGreaterThan(0);
    expect(bad.slice(0, 5)).toEqual([]);
  });
});

// ---------------------------------------------------------------- G7

describe("G7: a trade changes later games only", () => {
  it("stored results are untouched; the next game of both teams is played with the new rosters and numbers", () => {
    const after1 = withResults(start, 1, 0);
    const resultsJson = JSON.stringify(after1.season);
    const done = proposeTrade(after1, data, acceptedOffer);
    expect(done.answer.code).toBe("accepted");
    expect(JSON.stringify(done.state.season)).toBe(resultsJson);
    expect(done.state.trades[0]?.week).toBe(2);

    const week2 = gamesInWeek(after1, 2);
    for (const team of [user, acceptedOffer.partner]) {
      const game = week2.find((g) => g.home === team || g.away === team);
      expect(game).toBeDefined();
      const g = game as { id: string; home: TeamId; away: TeamId };
      spy.setups.length = 0;
      const played = value(simGame(done.state, data, kit, g.id)).state;
      expect(spy.setups.length).toBe(1);
      const setup = spy.setups[0] as GameSetup;
      for (const [sideName, teamId] of [
        ["home", g.home],
        ["away", g.away],
      ] as const) {
        const pool = setup[sideName].pool.players;
        expect(pool.map((p) => p.id)).toEqual(specDepthOrder(done.state, data, teamId).map((p) => p.id));
        for (const p of pool) expect(p.number).toBe(done.state.numbers[p.id]);
      }
      const ids = new Set([...setup.home.pool.players, ...setup.away.pool.players].map((p) => p.id));
      const incoming = team === user ? acceptedOffer.get : acceptedOffer.give;
      const outgoing = team === user ? acceptedOffer.give : acceptedOffer.get;
      for (const id of incoming) expect(ids.has(id)).toBe(true);
      // An outgoing player appears only if his new team is the opponent in this game.
      const opp = g.home === team ? g.away : g.home;
      const newTeamOfOutgoing = team === user ? acceptedOffer.partner : user;
      if (opp !== newTeamOfOutgoing) for (const id of outgoing) expect(ids.has(id)).toBe(false);
      // The earlier results are the same objects' values after the next game.
      expect(played.season.results.slice(0, after1.season.results.length)).toEqual(after1.season.results);
      // Without the trade the same game is set up with the old rosters.
      spy.setups.length = 0;
      value(simGame(after1, data, kit, g.id));
      const old = spy.setups[0] as GameSetup;
      const oldIds = new Set([...old.home.pool.players, ...old.away.pool.players].map((p) => p.id));
      if (opp !== newTeamOfOutgoing) for (const id of incoming) expect(oldIds.has(id)).toBe(false);
      expect(old.seed).toBe(setup.seed);
    }
  });

  it("rosterOf and the trade agree: the user's roster after holds the asked-for players", () => {
    const done = proposeTrade(start, data, acceptedOffer).state;
    const rated = ratedIndex(done, data);
    const ids = rosterOf(done, user, rated).map((p) => p.id);
    for (const id of acceptedOffer.get) expect(ids).toContain(id);
  });
});
