// M6 A roster moves (docs/specs/m6a-roster-moves-build.md, and A1 to A8 of
// docs/specs/m6-front-office-systems.md). Written by the test-writer from the two specs; the source
// was read for names and types. The AI fill rule, the trade decision value and the jersey-number
// draw are worked out again here (specFill) and compared with what the code does. The worker
// requests are in packages/app/test/spec-franchise-moves.test.ts.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState, MoveRecord, MoveRequest, TeamId, TradeOffer, TradePreview } from "../../../shared/src/franchise";
import { jerseyNumberAllowed } from "../../../shared/src/engine";
import { officeSchema, parseFranchiseSave } from "../../../shared/src/franchise-schema";
import {
  createFranchise,
  createFranchiseSave,
  evaluateMove,
  fillRoster,
  freeAgents,
  makeMove,
  proposeTrade,
  restoreFranchise,
  rosterLimits,
  runDraft,
  simFranchiseGame,
  simFranchiseWeek,
  teamPool,
} from "../../src/franchise";
import { assignRosterNumbers } from "../../src/franchise/numbers";
import { idKey, stream } from "../../src/franchise/streams";
import type { FranchiseDataWithWp } from "../../src/franchise";
import type { GameKit, GameRecord, GameSetup } from "../../src/loop/play";
import type { Rng } from "../../src/rng";
import { wpKit } from "../../../app/src/engine/wpText";
import { loadWpModel } from "../../../../scripts/game/wp-data";
import { evaluateTrade } from "./public-trade";
import { fabricated } from "./spec-playoffs-support";
import { BUILD_A, OTHER_BUILDS } from "./spec-save-support";
import { boardOrder, deepFreeze, flatPlayer, POSITIONS, prng, rawFiles, roundTrip, shippedData, specLimits, specOverall, undrafted, value } from "./spec-support";
import type { Position } from "./spec-support";
import { specDepthOrder, specOpenWeek } from "./spec-weeks-support";
import { round6, specBaseline, specTeamValue, specValue } from "./spec-trades-support";
import type { SpecRated } from "./spec-trades-support";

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

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const data: FranchiseData = shippedData();
const limits = specLimits(data);
const SIZE = 53;
const USER = "T00";
const SEED = 7801;

// ---------------------------------------------------------------- helpers

function drafted(seed: number, office: { moves?: boolean } | null = { moves: true }, d: FranchiseData = data): FranchiseState {
  const made = value(createFranchiseSave(d, { seed, userTeam: USER, draftSlot: "random", ...(office === null ? {} : { office }) }, BUILD_A));
  return value(runDraft({ ...made, draft: { ...made.draft, autoDraft: true } }, d)).state;
}

const cache = new Map<string, FranchiseState>();
/** A drafted franchise, frozen, week 1 open. */
function league(seed = SEED, moves = true): FranchiseState {
  const key = `${seed}:${moves}`;
  let s = cache.get(key);
  if (s === undefined) {
    s = deepFreeze(drafted(seed, moves ? { moves: true } : null));
    cache.set(key, s);
  }
  return s;
}

const ovrCache = new WeakMap<FranchiseState["players"], Map<string, SpecRated>>();
function rated(state: FranchiseState): Map<string, SpecRated> {
  let m = ovrCache.get(state.players);
  if (m === undefined) {
    m = new Map(state.players.map((p) => [p.id, { id: p.id, position: p.position, overall: specOverall(p, data.overallWeights) }]));
    ovrCache.set(state.players, m);
  }
  return m;
}
const ids = (state: FranchiseState, team: TeamId = USER): readonly string[] => state.rosters[team] ?? [];
const rosterRated = (state: FranchiseState, team: TeamId = USER): SpecRated[] => ids(state, team).map((id) => rated(state).get(id) as SpecRated);
const posOf = (state: FranchiseState, id: string): Position => (rated(state).get(id) as SpecRated).position;
const count = (state: FranchiseState, team: TeamId, p: Position): number => ids(state, team).filter((id) => posOf(state, id) === p).length;
const aiTeams = (state: FranchiseState): TeamId[] => state.teams.map((t) => t.id).filter((t) => t !== USER);
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const better = (a: SpecRated, b: SpecRated): number => b.overall - a.overall || cmp(a.id, b.id);

/** Free players at a position, best first. */
function free(state: FranchiseState, p: Position): string[] {
  return boardOrder(undrafted(state), data.overallWeights).filter((x) => x.position === p).map((x) => x.id);
}
/** The team's players at a position, worst first. */
const worst = (state: FranchiseState, p: Position, team: TeamId = USER): string[] => rosterRated(state, team).filter((x) => x.position === p).sort(better).reverse().map((x) => x.id);

function move(state: FranchiseState, request: MoveRequest): FranchiseState {
  const r = makeMove(state, data, request);
  if (r.answer.code !== "accepted") throw new Error(`move ${JSON.stringify(request)}: ${JSON.stringify(r.answer)}`);
  return r.state;
}

/** A3: a refusal returns exactly this answer, the same state object, unchanged, and the preview agrees. */
function refused(state: FranchiseState, request: unknown, answer: unknown, d: FranchiseData = data): void {
  const before = JSON.stringify(state);
  const preview = evaluateMove(state, d, request as MoveRequest);
  const made = makeMove(state, d, request as MoveRequest);
  expect(preview.answer).toStrictEqual(answer);
  expect(made.answer).toStrictEqual(answer);
  expect(made.state).toBe(state);
  expect(made.moves).toEqual([]);
  expect(preview.moves).toEqual([]);
  expect(JSON.stringify(state)).toBe(before);
}

/** The state with a player taken off a roster by a logged cut, so the save ledger still adds up. */
function cutOff(state: FranchiseState, team: TeamId, id: string, week = 1): FranchiseState {
  const numbers = { ...state.numbers };
  delete numbers[id];
  const rec: MoveRecord = { season: state.season.index, week, teamId: team, playerId: id, kind: "cut" };
  return { ...state, numbers, rosters: { ...state.rosters, [team]: ids(state, team).filter((x) => x !== id) }, moves: [...(state.moves ?? []), rec] };
}

/** Hand-set overalls for some players. */
function setOverall(state: FranchiseState, set: (id: string) => number | null): FranchiseState {
  return { ...state, players: state.players.map((p) => { const v = set(p.id); return v === null ? p : flatPlayer(p.id, p.position, v, p.name); }) };
}

/** Every way the league's rosters break A2 and A6 (user at most 53; AI exactly 53; all inside limits). */
function illegal(state: FranchiseState): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const numbered = new Set<string>();
  for (const t of state.teams) {
    const n = ids(state, t.id).length;
    if (t.id === USER ? n > SIZE : n !== SIZE) out.push(`${t.id} has ${n}`);
    for (const p of POSITIONS) {
      const c = count(state, t.id, p);
      if (c < limits[p].min || c > limits[p].max) out.push(`${t.id} ${p} ${c}`);
    }
    const worn = new Set<number>();
    for (const id of ids(state, t.id)) {
      if (seen.has(id)) out.push(`${id} on two rosters`);
      seen.add(id);
      numbered.add(id);
      const no = state.numbers[id];
      if (no === undefined || worn.has(no) || !jerseyNumberAllowed(data.game.engine.rules, posOf(state, id), no)) out.push(`${id} wears ${String(no)}`);
      if (no !== undefined) worn.add(no);
    }
  }
  for (const id of Object.keys(state.numbers)) if (!numbered.has(id)) out.push(`${id} has a number and no team`);
  return out;
}

// ---------------------------------------------------------------- the fill rule, written from the spec

type Free = (p: Position, signed: ReadonlySet<string>) => readonly SpecRated[];

function specFill(roster: readonly SpecRated[], size: number, men: Free): { roster: SpecRated[]; cut: string[]; signed: string[] } {
  let now = [...roster];
  const cut: string[] = [];
  const signed: string[] = [];
  const taken = new Set<string>();
  const n = (p: Position): number => now.filter((x) => x.position === p).length;
  const best = (ps: readonly Position[]): SpecRated | null => {
    let out: { m: SpecRated; v: number } | null = null;
    for (const p of ps) {
      for (const m of men(p, taken)) {
        const v = round6(specValue(m, [...now, m], data, limits).value);
        if (out === null || v > out.v || (v === out.v && m.id < out.m.id)) out = { m, v };
      }
    }
    return out?.m ?? null;
  };
  const drop = (): boolean => {
    // Rounded to 6 decimals, as the trade model's totals are, so that equal products are a tie.
    const c = now.filter((x) => n(x.position) > limits[x.position].min).map((x) => ({ x, v: round6(specValue(x, now, data, limits).value) }));
    c.sort((a, b) => a.v - b.v || cmp(a.x.id, b.x.id));
    const gone = c[0]?.x;
    if (gone === undefined) return false;
    now = now.filter((x) => x.id !== gone.id);
    cut.push(gone.id);
    return true;
  };
  const sign = (m: SpecRated): void => {
    now.push(m);
    taken.add(m.id);
    signed.push(m.id);
  };
  for (const p of POSITIONS) {
    while (n(p) < limits[p].min) {
      const m = best([p]);
      if (m === null || (now.length >= size && !drop())) break;
      sign(m);
    }
  }
  while (now.length > size) if (!drop()) break;
  while (now.length < size) {
    const m = best(POSITIONS.filter((p) => n(p) < limits[p].target)) ?? best(POSITIONS.filter((p) => n(p) < limits[p].max));
    if (m === null) break;
    sign(m);
  }
  return { roster: now, cut, signed };
}

/** Replacement-level men from office.json; "~" sorts after the ids of real players. */
const replacements: Free = (p, signed) => {
  let k = 1;
  while (signed.has(`~${p}${k}`)) k++;
  return [{ id: `~${p}${k}`, position: p, overall: data.office.replacement[p] }];
};

/** The free players a team may sign: on no roster and not cut by it this season. */
function livePool(state: FranchiseState, team: TeamId): Free {
  const barred = new Set((state.moves ?? []).filter((m) => m.kind === "cut" && m.teamId === team && m.season === state.season.index).map((m) => m.playerId));
  const open = undrafted(state).filter((p) => !barred.has(p.id)).map((p) => rated(state).get(p.id) as SpecRated);
  return (p, signed) => open.filter((x) => x.position === p && !signed.has(x.id));
}

/** The partner's roster after the trade, before any fill. */
function partnerGets(state: FranchiseState, offer: TradeOffer): SpecRated[] {
  return [...rosterRated(state, offer.partner).filter((p) => !offer.get.includes(p.id)), ...offer.give.map((id) => rated(state).get(id) as SpecRated)];
}

/** The partner's decision value: its roster brought back to its old count with replacement men, against now. */
function decision(state: FranchiseState, offer: TradeOffer): { before: number; after: number; gap: number; roster: SpecRated[] } {
  const old = rosterRated(state, offer.partner);
  const filled = specFill(partnerGets(state, offer), old.length, replacements).roster;
  const before = specTeamValue(old, data);
  const after = specTeamValue(filled, data);
  return { before, after, gap: round6(after - before), roster: filled };
}

// ---------------------------------------------------------------- offers

/** An offer of random sizes, with exactly the cuts the spec asks for, drawn from positions above their minimum. */
function randomUneven(state: FranchiseState, rand: () => number): TradeOffer {
  const partners = aiTeams(state);
  const partner = partners[Math.floor(rand() * partners.length)] as TeamId;
  const take = (from: string[], k: number): string[] => Array.from({ length: k }, () => from.splice(Math.floor(rand() * from.length), 1)[0] as string);
  const mine = [...ids(state)];
  // The partner's lower half is asked for more often, so that a fair share is accepted.
  const theirs = [...rosterRated(state, partner)].sort(better).map((p) => p.id);
  const give = take(mine, 1 + Math.floor(rand() * 3));
  const pool = rand() < 0.5 ? theirs.slice(25) : [...theirs];
  const get = take(pool, 1 + Math.floor(rand() * 3));
  const over = Math.max(0, ids(state).length - give.length + get.length - SIZE);
  const left = mine.filter((id) => count(state, USER, posOf(state, id)) > limits[posOf(state, id)].min);
  const cuts = take(left.length >= over ? left : mine, over);
  return over === 0 ? { partner, give, get } : { partner, give, get, cuts };
}

/** An accepted offer of the shape wanted, found by the preview as a user would find it. */
function acceptedUneven(state: FranchiseState, give: number, get: number, seed = 1): TradeOffer {
  const rand = prng(seed);
  for (let i = 0; i < 4000; i++) {
    const partners = aiTeams(state);
    const partner = partners[Math.floor(rand() * partners.length)] as TeamId;
    const mine = [...rosterRated(state, USER)].sort(better);
    const theirs = [...rosterRated(state, partner)].sort(better);
    const g = new Set<string>();
    while (g.size < give) g.add((mine[Math.floor(rand() * 30)] as SpecRated).id);
    const t = new Set<string>();
    while (t.size < get) t.add((theirs[25 + Math.floor(rand() * (theirs.length - 25))] as SpecRated).id);
    const over = Math.max(0, mine.length - give + get - SIZE);
    const cuts = [...mine].reverse().map((p) => p.id).filter((id) => !g.has(id) && count(state, USER, posOf(state, id)) > limits[posOf(state, id)].min).slice(0, over);
    const offer: TradeOffer = { partner, give: [...g], get: [...t], ...(over > 0 ? { cuts } : {}) };
    if (evaluateTrade(state, data, offer).answer.code === "accepted") return offer;
  }
  throw new Error(`no accepted ${give} for ${get} offer`);
}

function trade(state: FranchiseState, offer: TradeOffer): FranchiseState {
  const r = proposeTrade(state, data, offer);
  if (r.answer.code !== "accepted") throw new Error(`trade: ${JSON.stringify(r.answer)}`);
  return r.state;
}

/** The load path: JSON, the schema, restoreFranchise. The error code, or "ok". */
function loadCode(state: unknown, build = BUILD_A): string {
  const parsed = parseFranchiseSave(roundTrip(state));
  if (!parsed.ok) return parsed.reason;
  const r = restoreFranchise(parsed.state, data, build);
  return r.ok ? "ok" : r.error.code;
}
function loaded(state: FranchiseState): FranchiseState {
  const parsed = parseFranchiseSave(roundTrip(state));
  if (!parsed.ok) throw new Error(`${parsed.reason} ${parsed.message}`);
  return value(restoreFranchise(parsed.state, data, BUILD_A)).state;
}

/** One week, every game played: a game that throws (badPlayers) is a failure, not a quiet stop (A2). */
const simWeekOf = (s: FranchiseState): FranchiseState => {
  const run = value(simFranchiseWeek(s, data, { includeUser: true }));
  expect(run.failed).toBeNull();
  return run.state;
};

let start: FranchiseState;
beforeAll(() => {
  start = league();
});

/** A copy without one key. */
const omit = (o: object, key: string): Record<string, unknown> => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));

// ---------------------------------------------------------------- the switch

describe("Switch: settings.office", () => {
  const opts = { seed: SEED, userTeam: USER, draftSlot: "random" as const };

  it("writes no key without the option, and an all-false office differs by that key only", () => {
    const none = value(createFranchise(data, opts));
    expect("office" in none.settings).toBe(false);
    const empty = value(createFranchise(data, { ...opts, office: {} }));
    expect(empty.settings.office).toStrictEqual({ moves: false, opinions: false, money: false });
    expect(JSON.stringify({ ...empty, settings: omit(empty.settings, "office") })).toBe(JSON.stringify(none));
  });

  it("takes a partial, missing keys false", () => {
    expect(value(createFranchise(data, { ...opts, office: { moves: true } })).settings.office).toStrictEqual({ moves: true, opinions: false, money: false });
    expect(value(createFranchise(data, { ...opts, office: { money: true } })).settings.office).toStrictEqual({ moves: false, opinions: false, money: true });
  });

  it("A8, off: move requests answer movesOff, uneven trades unequalCounts, cuts badOffer, and no new keys", () => {
    for (const state of [league(SEED, false), deepFreeze(drafted(SEED, {})), deepFreeze({ ...league(SEED, false), settings: { ...start.settings, office: { moves: false, opinions: true, money: true } } })]) {
      refused(state, { sign: free(state, "K")[0] as string, cut: null }, { code: "movesOff" });
      refused(state, { sign: null, cut: null }, { code: "movesOff" });
      const partner = "T01";
      const one = ids(state)[0] as string;
      const [a, b] = ids(state, partner) as [string, string];
      const uneven = evaluateTrade(state, data, { partner, give: [one], get: [a, b] });
      expect(uneven.answer).toMatchObject({ code: "badOffer", reason: "unequalCounts" });
      expect(Object.keys(uneven).sort()).toEqual(["after", "answer", "values"]);
      const cut = proposeTrade(state, data, { partner, give: [one], get: [a], cuts: [ids(state)[1] as string] });
      expect(cut.answer.code).toBe("badOffer");
      expect(cut.state).toBe(state);
      expect(Object.keys(cut).sort()).toEqual(["answer", "state", "trade"]);
      const even = evaluateTrade(state, data, { partner, give: [one], get: [a] });
      expect(Object.keys(even).sort()).toEqual(["after", "answer", "values"]);
      for (const side of [even.values?.user, even.values?.partner]) if (side) expect("replacements" in side).toBe(false);
    }
  });

  it("A8: a week with the switch on and no moves gives the switch-off week, with no moves key", () => {
    const off = simWeekOf(league(SEED, false));
    const on = simWeekOf(start);
    expect("moves" in on).toBe(false);
    expect(on.season).toEqual(off.season);
    expect(on.rosters).toEqual(off.rosters);
    expect(on.numbers).toEqual(off.numbers);
    expect("moves" in off).toBe(false);
  });

  it("an accepted trade with the switch off carries no moves", () => {
    const state = league(SEED, false);
    for (const partner of aiTeams(state)) {
      for (const p of POSITIONS) {
        const give = worst(state, p).at(-1);
        const get = worst(state, p, partner)[0];
        if (give === undefined || get === undefined) continue;
        const r = proposeTrade(state, data, { partner, give: [give], get: [get] });
        if (r.answer.code !== "accepted") continue;
        expect("moves" in r).toBe(false);
        expect("moves" in r.state).toBe(false);
        expect(loadCode(r.state)).toBe("ok");
        return;
      }
    }
    throw new Error("no accepted even trade");
  });
});

// ---------------------------------------------------------------- the data file

describe("Data: data/franchise/office.json", () => {
  const SPEC = { QB: 46, RB: 44, WR: 44, TE: 46, OL: 44, DL: 44, LB: 45, CB: 44, S: 45, K: 40, P: 44 };

  it("holds the spec's replacement overalls, designed, and is loaded as FranchiseData.office", () => {
    const raw = rawFiles().office;
    expect(raw["designed"]).toBe(true);
    expect(data.office.replacement).toStrictEqual(SPEC);
  });

  it("is checked by its schema", () => {
    const raw = rawFiles().office as { replacement: Record<string, number> };
    expect(officeSchema.safeParse(raw).success).toBe(true);
    const short = omit(raw.replacement, "K");
    for (const replacement of [short, { ...raw.replacement, K: "40" }, { ...raw.replacement, K: -1 }, { ...raw.replacement, K: 101 }]) expect(officeSchema.safeParse({ ...raw, replacement }).success).toBe(false);
  });

  it("each value is the lowest best-free-player overall over seeds 1 to 40", () => {
    const low = new Map<Position, number>();
    for (let seed = 1; seed <= 40; seed++) {
      const s = drafted(seed, null);
      for (const p of POSITIONS) {
        const id = free(s, p)[0];
        if (id === undefined) continue;
        low.set(p, Math.min(low.get(p) ?? 99, (rated(s).get(id) as SpecRated).overall));
      }
    }
    expect(Object.fromEntries(POSITIONS.map((p) => [p, low.get(p)]))).toStrictEqual(SPEC);
  });
});

// ---------------------------------------------------------------- moves: the answers table

describe("Answers, one case each (A3: typed reason, state unchanged)", () => {
  const K = (s: FranchiseState): string => worst(s, "K")[0] as string;
  const inProgress = (s: FranchiseState): FranchiseState => ({ ...s, userGameInProgress: { gameId: "g-held", log: [], build: BUILD_A } });
  const oneFinal = (s: FranchiseState): FranchiseState => {
    const g = s.season.schedule.find((x) => x.week === 1);
    return { ...s, season: { ...s.season, results: [fabricated(g as NonNullable<typeof g>, (g as NonNullable<typeof g>).home)] } };
  };

  it("movesOff comes first", () => {
    refused(league(SEED, false), { sign: null, cut: null }, { code: "movesOff" });
  });

  it("windowClosed: draft, ahead of badMove", () => {
    const s = value(createFranchise(data, { seed: SEED, userTeam: USER, draftSlot: "random", office: { moves: true } }));
    refused(s, { sign: null, cut: null }, { code: "windowClosed", reason: "draft", openWeek: null });
  });

  it("windowClosed: postseason, ahead of gameInProgress", () => {
    for (const phase of ["playoffs", "complete"] as const) {
      const s = inProgress({ ...start, phase });
      const r = evaluateMove(s, data, { sign: null, cut: K(start) }).answer;
      expect(r).toMatchObject({ code: "windowClosed", reason: "postseason" });
      expect(Object.keys(r).sort()).toEqual(["code", "openWeek", "reason"]);
      expect(makeMove(s, data, { sign: null, cut: K(start) }).state).toBe(s);
    }
  });

  it("gameInProgress, ahead of weekInProgress and badMove", () => {
    refused(inProgress(oneFinal(start)), { sign: null, cut: null }, { code: "gameInProgress", gameId: "g-held" });
  });

  it("windowClosed: weekInProgress, ahead of badMove", () => {
    refused(oneFinal(start), { sign: null, cut: null }, { code: "windowClosed", reason: "weekInProgress", openWeek: 1 });
  });

  it("a move is allowed after the trade deadline", () => {
    let s = start;
    for (let w = 1; w <= data.tradeAi.tradeDeadline.afterWeek + 1; w++) s = { ...s, season: { ...s.season, results: [...s.season.results, ...s.season.schedule.filter((g) => g.week === w).map((g) => fabricated(g, g.home))] } };
    const cut = worst(s, "WR")[0] as string;
    const sign = free(s, "WR")[0] as string;
    const r = makeMove(s, data, { sign, cut });
    expect(r.answer).toStrictEqual({ code: "accepted" });
    expect(r.moves.map((m) => m.week)).toEqual([data.tradeAi.tradeDeadline.afterWeek + 2, data.tradeAi.tradeDeadline.afterWeek + 2]);
  });

  it("badMove: neither named, a non-string, the same player twice (ahead of unknownPlayer)", () => {
    expect(evaluateMove(start, data, { sign: null, cut: null }).answer).toMatchObject({ code: "badMove" });
    refused(start, { sign: null, cut: null }, { code: "badMove", reason: "noPlayer" });
    refused(start, { sign: 7, cut: null }, { code: "badMove", reason: "badId" });
    refused(start, { sign: null, cut: {} }, { code: "badMove", reason: "badId" });
    refused(start, { sign: "nobody", cut: "nobody" }, { code: "badMove", reason: "samePlayer" });
  });

  it("unknownPlayer, either side, ahead of notFree", () => {
    refused(start, { sign: "nobody", cut: null }, { code: "unknownPlayer", playerId: "nobody" });
    refused(start, { sign: null, cut: "nobody" }, { code: "unknownPlayer", playerId: "nobody" });
    refused(start, { sign: ids(start, "T01")[0], cut: "nobody" }, { code: "unknownPlayer", playerId: "nobody" });
  });

  it("notFree and notYourPlayer", () => {
    const theirs = ids(start, "T01")[0] as string;
    refused(start, { sign: theirs, cut: null }, { code: "notFree", playerId: theirs, teamId: "T01" });
    refused(start, { sign: ids(start)[0], cut: null }, { code: "notFree", playerId: ids(start)[0], teamId: USER });
    refused(start, { sign: null, cut: theirs }, { code: "notYourPlayer", playerId: theirs, teamId: USER });
    const fa = free(start, "WR")[0] as string;
    refused(start, { sign: null, cut: fa }, { code: "notYourPlayer", playerId: fa, teamId: USER });
  });

  it("cutThisSeason, ahead of rosterFull", () => {
    const cut = worst(start, "WR")[0] as string;
    const s = move(start, { cut, sign: free(start, "WR")[0] as string });
    expect(ids(s)).toHaveLength(SIZE);
    refused(s, { sign: cut, cut: null }, { code: "cutThisSeason", playerId: cut });
    refused(move(start, { cut, sign: null }), { sign: cut, cut: null }, { code: "cutThisSeason", playerId: cut });
  });

  it("rosterFull, ahead of positionMax", () => {
    const max2 = move(start, { sign: free(start, "K")[0] as string, cut: worst(start, "WR")[0] as string });
    const third = free(max2, "K")[0] as string;
    refused(max2, { sign: third, cut: null }, { code: "rosterFull", count: SIZE + 1, rosterSize: SIZE });
  });

  it("positionMax ahead of positionMin, then positionMin alone", () => {
    expect(count(start, USER, "K")).toBe(1);
    expect(count(start, USER, "P")).toBe(1);
    const max2 = move(start, { sign: free(start, "K")[0] as string, cut: worst(start, "WR")[0] as string });
    const third = free(max2, "K")[0] as string;
    const punter = worst(max2, "P")[0] as string;
    refused(max2, { sign: third, cut: punter }, { code: "positionMax", position: "K", count: 3, max: 2 });
    refused(start, { sign: null, cut: worst(start, "P")[0] }, { code: "positionMin", position: "P", count: 0, min: 1 });
    refused(start, { sign: free(start, "WR")[0], cut: K(start) }, { code: "positionMin", position: "K", count: 0, min: 1 });
  });

  it("noJerseyNumber", () => {
    const rules = data.game.engine.rules;
    const d: FranchiseData = { ...data, game: { ...data.game, engine: { ...data.game.engine, rules: { ...rules, jerseyNumbers: { ...rules.jerseyNumbers, K: [[0, 0]] } } } } };
    const mate = ids(start).find((id) => posOf(start, id) !== "K") as string;
    const numbers = Object.fromEntries(Object.entries(start.numbers).filter(([id, n]) => !(n === 0 && ids(start).includes(id))));
    const s = { ...start, numbers: { ...numbers, [mate]: 0, [K(start)]: 1 } };
    const sign = free(s, "K")[0] as string;
    const cut = worst(s, "WR").find((id) => id !== mate) as string;
    refused(s, { sign, cut }, { code: "noJerseyNumber", teamId: USER, playerId: sign, position: "K" }, d);
    // The number the cut man wears is free for the newcomer.
    const freed = { ...s, numbers: { ...numbers, [K(start)]: 0, [mate]: 1 } };
    const r = makeMove(freed, d, { sign, cut: K(start) });
    expect(r.answer).toStrictEqual({ code: "accepted" });
    expect(r.state.numbers[sign]).toBe(0);
  });

  it("accepted: a lone kicker is swapped in one move, and a cut with a signing works below 53", () => {
    const sign = free(start, "K")[0] as string;
    const r = makeMove(start, data, { sign, cut: K(start) });
    expect(r.answer).toStrictEqual({ code: "accepted" });
    expect(count(r.state, USER, "K")).toBe(1);
    const short = move(start, { sign: null, cut: worst(start, "WR")[0] as string });
    expect(ids(short)).toHaveLength(SIZE - 1);
    const both = move(short, { sign: free(short, "OL")[0] as string, cut: worst(short, "DL")[0] as string });
    expect(ids(both)).toHaveLength(SIZE - 1);
  });
});

describe("Moves: preview, apply, log and numbers", () => {
  it("previews what makeMove does: summaries before and after, the log entries; applies both together", () => {
    const cut = worst(start, "WR")[0] as string;
    const sign = free(start, "WR")[0] as string;
    const p = evaluateMove(start, data, { sign, cut });
    expect(p.answer).toStrictEqual({ code: "accepted" });
    const r = makeMove(start, data, { sign, cut });
    expect(r.moves).toStrictEqual(p.moves);
    expect([...r.moves].sort((a, b) => cmp(a.kind, b.kind))).toStrictEqual([
      { season: 0, week: 1, teamId: USER, playerId: cut, kind: "cut" },
      { season: 0, week: 1, teamId: USER, playerId: sign, kind: "sign" },
    ]);
    expect(r.state.moves).toStrictEqual(r.moves);
    expect(p.before?.teamId).toBe(USER);
    const allIds = (s: typeof p.before): string[] => POSITIONS.flatMap((pos) => s?.positions[pos].players.map((x) => x.id) ?? []).sort();
    expect(allIds(p.before)).toEqual([...ids(start)].sort());
    expect(allIds(p.after)).toEqual([...ids(r.state)].sort());
    expect(ids(r.state)).toContain(sign);
    expect(ids(r.state)).not.toContain(cut);
    expect(r.state.numbers[cut]).toBeUndefined();
    expect(r.state.numbers[sign]).toBeDefined();
    expect(illegal(r.state)).toEqual([]);
    for (const id of ids(r.state)) if (id !== sign) expect(r.state.numbers[id]).toBe(start.numbers[id]);
  });

  it("draws the new number from stream 16, counters season x teams + place and idKey(player id), the same every time", () => {
    for (const pos of ["WR", "OL", "DL", "CB"] as const) {
      const cut = worst(start, pos)[0] as string;
      const sign = free(start, pos)[0] as string;
      const after = move(start, { sign, cut });
      const taken = new Set(ids(start).filter((id) => id !== cut).map((id) => start.numbers[id] as number));
      const want = assignRosterNumbers([{ id: sign, position: pos }] as never, data.game.engine.rules, stream(start.seed, 16 as never, 0 * start.teams.length + 0, idKey(sign)), taken);
      expect(want.ok && want.numbers[sign]).toBe(after.numbers[sign]);
      expect(move(start, { sign, cut }).numbers[sign]).toBe(after.numbers[sign]);
    }
  });

  it("freeAgents: every unrostered player in board order, with overall, depth place and the cut flag", () => {
    const cut = worst(start, "QB")[0] as string;
    const s = move(start, { sign: free(start, "QB")[0] as string, cut });
    const list = freeAgents(s, data);
    expect(list.map((p) => p.id)).toEqual(boardOrder(undrafted(s), data.overallWeights).map((p) => p.id));
    for (const p of list) {
      const me = rated(s).get(p.id) as SpecRated;
      expect(p.overall).toBe(me.overall);
      expect(p.depthRank).toBe(1 + specDepthOrder(s, data, USER).filter((x) => x.position === p.position && better(rated(s).get(x.id) as SpecRated, me) < 0).length);
      expect(p.cutThisSeason).toBe(p.id === cut);
    }
    expect(list.some((p) => p.id === cut)).toBe(true);
  });

  it("A1: the user's next game pool has the signed player and not the cut one", () => {
    const cut = worst(start, "K")[0] as string;
    const sign = free(start, "K")[0] as string;
    const s = move(start, { sign, cut });
    const pool = teamPool(s, data, USER).players.map((p) => p.id);
    expect(pool).toContain(sign);
    expect(pool).not.toContain(cut);
    spy.setups.length = 0;
    // Weeks until the user plays (he may have a bye).
    let cur = s;
    for (let w = 0; w < 3 && cur.season.results.every((r) => r.home !== USER && r.away !== USER); w++) cur = simWeekOf(cur);
    const mine = spy.setups.flatMap((g) => [g.home, g.away]).filter((side) => side.pool.players.some((p) => p.id === sign));
    expect(mine).toHaveLength(1);
    expect(mine[0]?.pool.players.map((p) => p.id)).not.toContain(cut);
  });
});

// ---------------------------------------------------------------- the AI fill rule

describe("AI fill rule: fillRoster", () => {
  const lim = rosterLimits(data);
  const men = (list: readonly SpecRated[]): Free => (p, signed) => list.filter((x) => x.position === p && !signed.has(x.id));
  const man = (id: string, position: Position, overall: number): SpecRated => ({ id, position, overall });
  const run = (roster: readonly SpecRated[], pool: readonly SpecRated[], size = SIZE) => fillRoster(roster, size, men(pool), lim, data.tradeAi);
  const shape = (r: ReturnType<typeof run>): string[] => r.moves.map((m) => `${m.kind} ${m.player.id}`);
  const base = (): SpecRated[] => rosterRated(start, "T01");

  it("1: below a minimum signs the most valued free man there, ties to the lower id; at full size cuts the least valued above a minimum first", () => {
    const noK = base().filter((x) => x.position !== "K");
    const pool = [man("zz", "K", 70), man("zb", "K", 80), man("za", "K", 80)];
    expect(shape(run(noK, pool))).toEqual(["sign za"]);
    const full = [...noK, man("extra", "WR", 1)];
    expect(full).toHaveLength(SIZE);
    expect(shape(run(full, pool))).toEqual(["cut extra", "sign za"]);
  });

  it("2: over the size cuts the least valued man above his position's minimum, ties to the lower id", () => {
    const roster = [...base(), man("qb-b", "WR", 1), man("qb-a", "WR", 1)];
    expect(shape(run(roster, []))).toEqual(["cut qb-a", "cut qb-b"]);
    // A lone kicker is never cut, however weak.
    const weakK = base().map((x) => (x.position === "K" ? { ...x, overall: 1 } : x));
    const r = run([...weakK, man("extra", "WR", 50)], []);
    expect(r.roster.filter((x) => x.position === "K")).toHaveLength(1);
  });

  it("3: under the size signs under a target first, then under a maximum, and never past a maximum", () => {
    // A roster exactly at every target (48 men) plus spares.
    const at = (extra: Partial<Record<Position, number>>): SpecRated[] => POSITIONS.flatMap((p) => Array.from({ length: lim[p].target + (extra[p] ?? 0) }, (_, i) => man(`${p}-${i}`, p, 60)));
    const short = at({ QB: -1 });
    const size = short.length + 1;
    // A far better WR (at target, under max) waits behind a QB under target.
    expect(shape(run(short, [man("q", "QB", 40), man("w", "WR", 99)], size))).toEqual(["sign q"]);
    expect(shape(run(at({}), [man("w", "WR", 70), man("o", "OL", 40)], at({}).length + 1))).toEqual(["sign w"]);
    const kFull = at({ K: lim.K.max - lim.K.target });
    expect(shape(run(kFull, [man("k", "K", 99)], kFull.length + 1))).toEqual([]);
  });

  it("an exact tie in value between two positions goes to the lower id, signing as well as cutting", () => {
    // OL 47 is 0.9 x 6.8 and LB 48 is 0.85 x 7.2: both 6.12, so 2.142 on the bench.
    const roster = POSITIONS.flatMap((p) => Array.from({ length: lim[p].target - (p === "OL" || p === "LB" ? 1 : 0) }, (_, i) => man(`${p}-${i}`, p, 60)));
    const size = roster.length + 1;
    expect(shape(run(roster, [man("a", "LB", 48), man("z", "OL", 47)], size))).toEqual(["sign a"]);
    expect(shape(run(roster, [man("z", "LB", 48), man("a", "OL", 47)], size))).toEqual(["sign a"]);
    const two = [...roster, man("a", "LB", 48), man("z", "OL", 47)];
    expect(shape(run(two, [], two.length - 1))).toEqual(["cut a"]);
    const other = [...roster, man("z", "LB", 48), man("a", "OL", 47)];
    expect(shape(run(other, [], other.length - 1))).toEqual(["cut a"]);
  });

  it("skips a position with nobody free, without an error", () => {
    const noK = base().filter((x) => x.position !== "K");
    const r = run(noK, [man("w", "WR", 90)]);
    expect(r.roster.filter((x) => x.position === "K")).toHaveLength(0);
    expect(r.roster).toHaveLength(SIZE);
  });

  it("agrees with the spec's own reading of the steps over random damaged rosters", () => {
    const rand = prng(31);
    const pool = undrafted(start).map((p) => rated(start).get(p.id) as SpecRated);
    for (let i = 0; i < 300; i++) {
      const roster = base().filter(() => rand() > 0.08);
      const extra = pool.filter(() => rand() < 0.03);
      const given = [...roster, ...extra];
      const rest = pool.filter((p) => !extra.includes(p));
      const want = specFill(given, SIZE, men(rest));
      expect(run(given, rest).roster.map((x) => x.id).sort(), `case ${i}`).toEqual(want.roster.map((x) => x.id).sort());
    }
  });
});

describe("AI fill rule at week close", () => {
  /** Week 1 all final but its last game; `loser` and `winner` are teams of two earlier games, each without his kicker. */
  function short(prepare: (s: FranchiseState, loser: TeamId, winner: TeamId) => FranchiseState = (s) => s) {
    const games = start.season.schedule.filter((g) => g.week === 1);
    const others = games.slice(0, -1).filter((g) => g.home !== USER && g.away !== USER);
    // The winner is earlier in the league than the loser, so record order and league order differ.
    const order = start.teams.map((t) => t.id);
    const place = (t: TeamId): number => order.indexOf(t);
    const first = others[0] as (typeof others)[number];
    const winner = [first.home, first.away].sort((a, b) => place(a) - place(b))[0] as TeamId;
    const second = others.slice(1).find((g) => place(g.home) > place(winner) || place(g.away) > place(winner)) as (typeof others)[number];
    const loser = place(second.home) > place(winner) ? second.home : second.away;
    const results = games.slice(0, -1).map((g) => fabricated(g, g === first ? winner : g === second ? (g.home === loser ? g.away : g.home) : g.home));
    let s: FranchiseState = { ...start, season: { ...start.season, results } };
    s = prepare(s, loser, winner);
    for (const t of [winner, loser]) s = cutOff(s, t, worst(s, "K", t)[0] as string);
    return { s, winner, loser, last: games.at(-1) as (typeof games)[number] };
  }

  it("fills the worst record first from the free players, logged with the open week, never the user's team", () => {
    const { s: base, winner, loser, last } = short();
    const userShort = cutOff(base, USER, worst(base, "WR")[0] as string);
    const ks = free(userShort, "K");
    // Clear the two cut kickers out of the way: give two other free kickers hand-set overalls on top.
    const cutKs = (userShort.moves ?? []).map((m) => m.playerId);
    const [a, b] = ks.filter((id) => !cutKs.includes(id)) as [string, string];
    const s = setOverall(userShort, (id) => (id === a ? 90 : id === b ? 80 : null));
    const after = value(simFranchiseGame(s, data, last.id)).state;
    const signs = (after.moves ?? []).filter((m) => m.kind === "sign");
    expect(signs).toContainEqual({ season: 0, week: 2, teamId: loser, playerId: a, kind: "sign" });
    expect(signs).toContainEqual({ season: 0, week: 2, teamId: winner, playerId: b, kind: "sign" });
    expect(signs.findIndex((m) => m.teamId === loser)).toBeLessThan(signs.findIndex((m) => m.teamId === winner));
    expect((after.moves ?? []).some((m) => m.teamId === USER && m.kind === "sign")).toBe(false);
    expect(ids(after, USER)).toHaveLength(SIZE - 1);
    for (const t of aiTeams(after)) expect(ids(after, t)).toHaveLength(SIZE);
    for (const t of [winner, loser]) for (const id of ids(after, t)) expect(after.numbers[id]).toBeDefined();
    expect(loadCode(after)).toBe("ok");
  });

  it("does nothing before the week's last game", () => {
    const { s, last } = short();
    const games = s.season.schedule.filter((g) => g.week === 1);
    const full = (t: TeamId): boolean => t !== USER && ids(s, t).length === SIZE;
    const earlier = games.slice(0, -1).find((g) => full(g.home) && full(g.away)) as (typeof games)[number];
    const open: FranchiseState = { ...s, season: { ...s.season, results: s.season.results.filter((r) => r.gameId !== earlier.id) } };
    const after = value(simFranchiseGame(open, data, earlier.id)).state;
    expect(after.moves).toStrictEqual(open.moves);
    expect(after.rosters).toStrictEqual(open.rosters);
    expect(open.season.results).toHaveLength(games.length - 2);
    expect(last.id).not.toBe(earlier.id);
  });

  it("never signs back a player the team cut this season", () => {
    let own = "";
    const { s, loser, winner, last } = short((state, l) => {
      own = worst(state, "K", l)[0] as string;
      return setOverall(state, (id) => (id === own ? 99 : null));
    });
    const after = value(simFranchiseGame(s, data, last.id)).state;
    expect(ids(after, loser)).not.toContain(own);
    // Another team may take him.
    expect(ids(after, winner)).toContain(own);
  });

  it("A2: a full season of weeks with user cuts keeps every AI team legal and throws nothing; the user's roster stays as left", () => {
    let s = move(start, { sign: null, cut: worst(start, "WR")[0] as string });
    while (s.phase !== "complete") {
      s = simWeekOf(s);
      expect(illegal(s)).toEqual([]);
    }
    expect(ids(s)).toHaveLength(SIZE - 1);
    expect(s.moves).toHaveLength(1);
  });
});

// ---------------------------------------------------------------- uneven trades

describe("Uneven trades", () => {
  const partner = "T01";
  const bench = (s: FranchiseState, team: TeamId, n: number): string[] => [...rosterRated(s, team)].sort(better).reverse().filter((p) => count(s, team, p.position) > limits[p.position].min + 1).slice(0, n).map((p) => p.id);
  const answer = (s: FranchiseState, offer: TradeOffer): TradePreview => {
    const before = JSON.stringify(s);
    const p = evaluateTrade(s, data, offer);
    const r = proposeTrade(s, data, offer);
    expect(r.answer).toStrictEqual(p.answer);
    if (r.answer.code !== "accepted") {
      expect(r.state).toBe(s);
      expect(r.trade).toBeNull();
    }
    expect(JSON.stringify(s)).toBe(before);
    return p;
  };

  it("1 to maxPerSide a side; none or four is badOffer", () => {
    const four = ids(start).slice(0, 4);
    const one = [ids(start, partner)[0] as string];
    expect(answer(start, { partner, give: four, get: one }).answer).toMatchObject({ code: "badOffer", reason: "tooManyPlayers" });
    expect(answer(start, { partner, give: [], get: one }).answer).toMatchObject({ code: "badOffer", reason: "noPlayers" });
    for (const [g, t] of [[1, 2], [2, 1], [3, 1], [1, 3]] as const) {
      const offer: TradeOffer = { partner, give: bench(start, USER, g), get: bench(start, partner, t), ...(t > g ? { cuts: bench(start, USER, t + 3).slice(g, t) } : {}) };
      expect(["accepted", "valueTooLow", "createsNeed", "invalidRoster"], `${g} for ${t}`).toContain(answer(start, offer).answer.code);
    }
  });

  it("needsCuts: exactly as many as the user would be over 53", () => {
    const give = bench(start, USER, 1);
    const get = bench(start, partner, 2);
    const [, c1, c2] = bench(start, USER, 3) as [string, string, string];
    expect(answer(start, { partner, give, get }).answer).toStrictEqual({ code: "needsCuts", count: 1, named: 0 });
    expect(answer(start, { partner, give, get, cuts: [c1, c2] }).answer).toStrictEqual({ code: "needsCuts", count: 1, named: 2 });
    expect(answer(start, { partner, give: bench(start, USER, 2), get: bench(start, partner, 1), cuts: [bench(start, USER, 3)[2] as string] }).answer).toStrictEqual({ code: "needsCuts", count: 0, named: 1 });
    // Under 53 the signings of others count: one spot free needs no cut.
    const short = move(start, { sign: null, cut: c2 });
    expect(answer(short, { partner, give: bench(short, USER, 1), get: bench(short, partner, 2) }).answer.code).not.toBe("needsCuts");
  });

  it("a cut must be his, not in give, not one he is getting", () => {
    const give = bench(start, USER, 1);
    const get = bench(start, partner, 2);
    for (const bad of [ids(start, "T02")[0] as string, give[0] as string, get[0] as string, free(start, "WR")[0] as string]) {
      expect(answer(start, { partner, give, get, cuts: [bad] }).answer, bad).toStrictEqual({ code: "notYourPlayer", playerId: bad, teamId: USER });
    }
  });

  it("the user's result must be legal", () => {
    const k = worst(start, "K")[0] as string;
    const get = [worst(start, "WR", partner)[0] as string];
    expect(answer(start, { partner, give: [k, ...bench(start, USER, 1)], get }).answer).toMatchObject({ code: "invalidRoster", teamId: USER, position: "K", count: 0 });
  });

  it("the partner left over a maximum is invalidRoster", () => {
    let found: { s: FranchiseState; offer: TradeOffer; pos: Position } | null = null;
    for (const t of aiTeams(start)) {
      const pos = POSITIONS.find((p) => count(start, t, p) === limits[p].max && count(start, USER, p) > limits[p].min);
      if (pos === undefined) continue;
      const other = POSITIONS.find((p) => p !== pos && count(start, t, p) > limits[p].min && count(start, USER, p) < limits[p].max) as Position;
      found = { s: start, pos, offer: { partner: t, give: [worst(start, pos)[0] as string], get: [worst(start, other, t)[0] as string] } };
      break;
    }
    if (found === null) {
      // Make the partner hold two kickers (its maximum) and offer it a third.
      const k2 = free(start, "K")[0] as string;
      const numbers = { ...start.numbers };
      const wr = worst(start, "WR", partner)[0] as string;
      delete numbers[wr];
      numbers[k2] = 0;
      const s: FranchiseState = { ...start, numbers, rosters: { ...start.rosters, [partner]: [...ids(start, partner).filter((id) => id !== wr), k2] } };
      const mine = move(s, { sign: free(s, "K")[0] as string, cut: worst(s, "WR")[0] as string });
      found = { s: mine, pos: "K", offer: { partner, give: [worst(mine, "K")[0] as string], get: [worst(mine, "OL", partner)[0] as string] } };
    }
    expect(answer(found.s, found.offer).answer).toMatchObject({ code: "invalidRoster", teamId: found.offer.partner, position: found.pos, count: limits[found.pos].max + 1, max: limits[found.pos].max });
  });

  it("the partner that can't be made legal (no free kicker) is invalidRoster, and the user's cut kicker does not count as free", () => {
    const user2 = move(start, { sign: free(start, "K")[0] as string, cut: worst(start, "WR")[0] as string });
    expect(count(user2, partner, "K")).toBe(1);
    // No kicker is free at all.
    const none = new Set(free(user2, "K"));
    const moved = new Set((user2.moves ?? []).map((m) => m.playerId));
    const s: FranchiseState = { ...user2, players: user2.players.filter((p) => !none.has(p.id) || moved.has(p.id)) };
    expect(free(s, "K")).toEqual([]);
    const theirK = worst(s, "K", partner)[0] as string;
    const extra = worst(s, "WR", partner)[0] as string;
    const offer = { partner, give: [bench(s, USER, 1)[0] as string], get: [theirK, extra], cuts: [worst(s, "K")[0] as string] };
    const p = answer(s, offer);
    expect(p.answer).toMatchObject({ code: "invalidRoster", teamId: partner, position: "K", count: 0, min: 1 });
  });

  it("R1 and the decision value: taking the only kicker is judged against a 40 (createsNeed)", () => {
    for (const t of aiTeams(start)) {
      const baseline = specBaseline(start, data, t).K as number;
      if (baseline - data.office.replacement.K <= data.tradeAi.need.maxStarterDrop || count(start, t, "K") !== 1) continue;
      const mine = [...rosterRated(start, USER)].sort(better).filter((p) => p.position !== "K" && count(start, USER, p.position) > limits[p.position].min && count(start, t, p.position) < limits[p.position].max);
      const offer = { partner: t, give: mine.slice(0, 3).map((p) => p.id), get: [worst(start, "K", t)[0] as string] };
      if (decision(start, offer).gap < data.tradeAi.requiredMargin) continue;
      const a = answer(start, offer).answer;
      if (a.code !== "createsNeed") continue;
      expect(a.position).toBe("K");
      if (!("baseline" in a)) throw new Error("the answer has no numbers with opinions off");
      expect(a.startersAfter).toBe(data.office.replacement.K);
      expect(a.baseline).toBe(baseline);
      return;
    }
    throw new Error("no offer for a lone kicker answered createsNeed");
  });

  it("A7: the extra body in a 2 for 1, the partner's next cut, counts as zero", () => {
    const give = [rosterRated(start, USER).sort(better).find((p) => p.position === "WR") as SpecRated];
    const junk = bench(start, USER, 1)[0] as string;
    const s = setOverall(start, (id) => (id === junk ? 1 : null));
    for (const t of aiTeams(s).slice(0, 8)) {
      const get = [worst(s, "WR", t)[0] as string];
      const one = evaluateTrade(s, data, { partner: t, give: [give[0]!.id], get });
      const two = evaluateTrade(s, data, { partner: t, give: [give[0]!.id, junk], get });
      expect(two.values?.partner.valueAfter).toBe(one.values?.partner.valueAfter);
      expect(two.values?.partner.gap).toBe(one.values?.partner.gap);
    }
  });

  it("values, moves and state over random offers: the decision value, the live fill, and nothing accepted that lowers the value (R4)", () => {
    let legalSeen = 0;
    let accepted = 0;
    let withReplacement = 0;
    for (const seed of [SEED, 7802, 7803]) {
      let s = league(seed);
      const rand = prng(seed);
      for (let i = 0; i < 700; i++) {
        const offer = randomUneven(s, rand);
        const p = evaluateTrade(s, data, offer);
        const where = `seed ${seed} offer ${i} ${JSON.stringify(offer)}`;
        if (p.values === null) continue;
        const want = decision(s, offer);
        const side = p.values.partner;
        expect(side.valueBefore, where).toBeCloseTo(want.before, 5);
        expect(side.valueAfter, where).toBeCloseTo(want.after, 5);
        expect(side.gap, where).toBeCloseTo(want.gap, 5);
        // changes are real players only, and with the replacements they add up to the gap.
        const real = new Set(s.players.map((x) => x.id));
        for (const c of side.changes) expect(real.has(c.playerId), where).toBe(true);
        const sum = side.changes.reduce((n, c) => n + (c.after?.value ?? 0) - (c.before?.value ?? 0), 0) + (side.replacements ?? []).reduce((n, r) => n + r.value, 0);
        expect(sum, where).toBeCloseTo(side.gap, 4);
        const stand = want.roster.filter((x) => x.id.startsWith("~"));
        expect((side.replacements ?? []).map((r) => r.position).sort(), where).toEqual(stand.map((x) => x.position).sort());
        if (stand.length === 0) expect("replacements" in side, where).toBe(false);
        else withReplacement++;
        expect("replacements" in p.values.user, where).toBe(false);
        if (p.answer.code !== "accepted" && p.answer.code !== "valueTooLow" && p.answer.code !== "createsNeed") continue;
        legalSeen++;
        // The live fill: the user's cuts first, then the partner's.
        const live = specFill(partnerGets(s, offer), SIZE, livePool(s, offer.partner));
        const moves = p.moves ?? [];
        const userMoves = moves.filter((m) => m.teamId === USER);
        const theirs = moves.filter((m) => m.teamId === offer.partner);
        expect(moves.slice(0, userMoves.length), where).toStrictEqual(userMoves);
        expect(userMoves.map((m) => `${m.kind} ${m.playerId}`).sort(), where).toEqual((offer.cuts ?? []).map((id) => `cut ${id}`).sort());
        expect(theirs.map((m) => `${m.kind} ${m.playerId}`).sort(), where).toEqual([...live.cut.map((id) => `cut ${id}`), ...live.signed.map((id) => `sign ${id}`)].sort());
        if (p.answer.code !== "accepted") {
          expect(want.gap < data.tradeAi.requiredMargin || p.answer.code === "createsNeed", where).toBe(true);
          continue;
        }
        expect(want.gap, where).toBeGreaterThanOrEqual(data.tradeAi.requiredMargin);
        const r = proposeTrade(s, data, offer);
        expect(r.moves, where).toStrictEqual(moves);
        expect(r.state.trades, where).toHaveLength(s.trades.length + 1);
        expect((r.state.moves ?? []).slice((s.moves ?? []).length), where).toStrictEqual(moves);
        expect([...ids(r.state, offer.partner)].sort(), where).toEqual(live.roster.map((x) => x.id).sort());
        expect([...ids(r.state)].sort(), where).toEqual([...ids(s).filter((id) => !offer.give.includes(id) && !(offer.cuts ?? []).includes(id)), ...offer.get].sort());
        expect(illegal(r.state), where).toEqual([]);
        // Every other number stays.
        for (const t of s.teams) for (const id of ids(s, t.id)) if (ids(r.state, t.id).includes(id)) expect(r.state.numbers[id], where).toBe(s.numbers[id]);
        accepted++;
        s = r.state;
      }
      expect(loadCode(s)).toBe("ok");
    }
    expect(legalSeen).toBeGreaterThan(200);
    expect(accepted).toBeGreaterThan(20);
    expect(withReplacement).toBeGreaterThan(50);
  });

  it("R1: the partner's answer and value do not depend on who is free", () => {
    const rand = prng(99);
    const taken = new Set(Object.values(start.rosters).flat());
    const freeIds = new Set(start.players.filter((p) => !taken.has(p.id)).map((p) => p.id));
    const kickers = new Set([...free(start, "K").slice(-2), ...free(start, "P").slice(-2)]);
    const variants: FranchiseState[] = [
      setOverall(start, (id) => (freeIds.has(id) ? 99 : null)),
      setOverall(start, (id) => (freeIds.has(id) ? 1 : null)),
      { ...start, players: start.players.filter((p) => !freeIds.has(p.id) || kickers.has(p.id) || p.id.length % 2 === 0) },
    ];
    let compared = 0;
    for (let i = 0; i < 400; i++) {
      const offer = randomUneven(start, rand);
      const a = evaluateTrade(start, data, offer);
      for (const v of variants) {
        const b = evaluateTrade(v, data, offer);
        const blocked = (x: TradePreview): boolean => (x.answer.code === "invalidRoster" && x.answer.teamId === offer.partner) || x.answer.code === "noJerseyNumber";
        if (blocked(a) || blocked(b)) continue;
        expect(b.answer, JSON.stringify(offer)).toStrictEqual(a.answer);
        expect(b.values?.partner, JSON.stringify(offer)).toStrictEqual(a.values?.partner);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(600);
  });

  it("cuts give their numbers up first: an incoming player keeps a number only the cut man wore", () => {
    for (const t of aiTeams(start)) {
      for (const incoming of rosterRated(start, t).sort(better).reverse()) {
        const n = start.numbers[incoming.id] as number;
        const holder = ids(start).find((id) => start.numbers[id] === n);
        if (holder === undefined || count(start, USER, posOf(start, holder)) <= limits[posOf(start, holder)].min) continue;
        const other = worst(start, "WR", t).find((id) => id !== incoming.id) as string;
        if (start.numbers[other] === n) continue;
        for (const give of rosterRated(start, USER).sort(better).slice(0, 12)) {
          if (give.id === holder) continue;
          const offer = { partner: t, give: [give.id], get: [incoming.id, other], cuts: [holder] };
          const r = proposeTrade(start, data, offer);
          if (r.answer.code !== "accepted") continue;
          expect(r.state.numbers[incoming.id]).toBe(n);
          return;
        }
      }
    }
    throw new Error("no accepted offer with a shared number");
  });
});

// ---------------------------------------------------------------- random play

describe("A6 and A2: random moves and offers", () => {
  it("1,000 random moves and offers never leave a team illegal", () => {
    let s = league(7804);
    const rand = prng(7804);
    let moves = 0;
    let trades = 0;
    for (let i = 0; i < 1000; i++) {
      if (rand() < 0.5) {
        const fa = freeAgents(s, data);
        const sign = rand() < 0.75 ? (fa[Math.floor(rand() * fa.length)]?.id ?? null) : null;
        const cut = sign === null || rand() < 0.8 ? (ids(s)[Math.floor(rand() * ids(s).length)] as string) : null;
        const r = makeMove(s, data, { sign, cut });
        if (r.answer.code === "accepted") moves++;
        else expect(r.state).toBe(s);
        s = r.state;
      } else {
        const offer = rand() < 0.7 ? randomUneven(s, rand) : null;
        const t = offer ?? randomUneven(s, rand);
        const r = proposeTrade(s, data, t);
        if (r.answer.code === "accepted") trades++;
        s = r.state;
      }
      expect(illegal(s), `step ${i}`).toEqual([]);
    }
    expect(moves).toBeGreaterThan(100);
    expect(trades).toBeGreaterThan(5);
    expect(loadCode(s)).toBe("ok");
  });
});

// ---------------------------------------------------------------- saves

/** A save with a signing and cut, a lone cut, and uneven trades both ways. */
function busy(): FranchiseState {
  let s = move(start, { sign: free(start, "WR")[0] as string, cut: worst(start, "WR")[0] as string });
  s = move(s, { sign: null, cut: worst(s, "DL")[0] as string });
  s = trade(s, acceptedUneven(s, 2, 1, 5));
  s = trade(s, acceptedUneven(s, 1, 2, 6));
  return s;
}

describe("Loading", () => {
  let saved: FranchiseState;
  beforeAll(() => {
    saved = busy();
  });

  it("A5: a save with signings, cuts and uneven trades loads unchanged", () => {
    expect(saved.trades).toHaveLength(2);
    expect(loaded(saved)).toEqual(saved);
    expect(loadCode(saved, OTHER_BUILDS.codeHash)).toBe("ok");
  });

  it("A5, R2: a player on two rosters, or moved between two, is badSave", () => {
    const a = ids(saved, "T02")[0] as string;
    const dup = { ...saved, rosters: { ...saved.rosters, T03: [...ids(saved, "T03").slice(1), a] } };
    expect(loadCode(dup)).toBe("badSave");
    for (const build of [BUILD_A, OTHER_BUILDS.codeHash]) {
      const worn = new Set(ids(saved, "T03").map((id) => saved.numbers[id]));
      const mover = ids(saved, "T02").find((id) => !worn.has(saved.numbers[id])) ?? a;
      const swapped = { ...saved, rosters: { ...saved.rosters, T02: ids(saved, "T02").filter((id) => id !== mover), T03: [...ids(saved, "T03"), mover] } };
      expect(loadCode(swapped, build)).toBe("badSave");
    }
  });

  it("R2: dropping any one entry from moves is badSave", () => {
    const moves = saved.moves as readonly MoveRecord[];
    expect(moves.length).toBeGreaterThan(3);
    for (let i = 0; i < moves.length; i++) expect(loadCode({ ...saved, moves: moves.filter((_, j) => j !== i) }, OTHER_BUILDS.codeHash), `entry ${i}`).toBe("badSave");
  });

  it("an unknown id, a team not in the league, or a move in a later season is badSave", () => {
    const moves = saved.moves as readonly MoveRecord[];
    const m = moves[0] as MoveRecord;
    const pair = (over: Partial<MoveRecord>): MoveRecord[] => [...moves, { ...m, kind: "sign", ...over }, { ...m, kind: "cut", ...over }];
    expect(loadCode({ ...saved, moves: pair({}) })).toBe("ok");
    expect(loadCode({ ...saved, moves: pair({ playerId: "nobody" }) })).toBe("badSave");
    expect(loadCode({ ...saved, moves: pair({ teamId: "T99" }) })).toBe("badSave");
    expect(loadCode({ ...saved, moves: pair({ season: saved.season.index + 1 }) })).toBe("badSave");
  });

  it("A8: with the switch off, moves present is badSave, and an uneven-count save is still refused", () => {
    const off = league(SEED, false);
    expect(loadCode(off)).toBe("ok");
    expect(loadCode({ ...off, moves: [] })).toBe("badSave");
    expect(loadCode({ ...saved, settings: omit(saved.settings, "office") })).toBe("badSave");
    const gone = ids(off, "T02")[0] as string;
    const numbers = { ...off.numbers };
    delete numbers[gone];
    expect(loadCode({ ...off, numbers, rosters: { ...off.rosters, T02: ids(off, "T02").slice(1) } })).toBe("badSave");
  });

  it("rosterSize is rule dependent: refused under the same build, a warning under another", () => {
    const aiShort = cutOff(start, "T02", worst(start, "WR", "T02")[0] as string);
    const k = free(start, "K")[0] as string;
    const userOver: FranchiseState = {
      ...start,
      numbers: { ...start.numbers, [k]: [...Array(50).keys()].find((n) => ids(start).every((id) => start.numbers[id] !== n)) as number },
      rosters: { ...start.rosters, [USER]: [...ids(start), k] },
      moves: [{ season: 0, week: 1, teamId: USER, playerId: k, kind: "sign" }],
    };
    for (const s of [aiShort, userOver]) {
      expect(loadCode(s)).toBe("badSave");
      const parsed = parseFranchiseSave(roundTrip(s));
      if (!parsed.ok) throw new Error(parsed.message);
      const r = value(restoreFranchise(parsed.state, data, OTHER_BUILDS.codeHash));
      expect(r.warnings.map((w) => w.check)).toContain("rosterSize");
    }
    // The user under 53 is allowed.
    expect(loadCode(move(start, { sign: null, cut: worst(start, "WR")[0] as string }))).toBe("ok");
  });

  it("R3, A4: saved and loaded at every step, the run equals an unbroken one", () => {
    const steps: ((s: FranchiseState) => FranchiseState)[] = [
      (s) => move(s, { sign: free(s, "K")[0] as string, cut: worst(s, "K")[0] as string }),
      (s) => move(s, { sign: null, cut: worst(s, "WR")[0] as string }),
      (s) => move(s, { sign: free(s, "OL")[0] as string, cut: null }),
      (s) => trade(s, acceptedUneven(s, 2, 1, 5)),
      (s) => simWeekOf(s),
      (s) => trade(s, acceptedUneven(s, 1, 2, 6)),
      (s) => value(simFranchiseGame(s, data, (s.season.schedule.find((g) => g.week === specOpenWeek(s) && g.home !== USER && g.away !== USER) as { id: string }).id)).state,
      (s) => simWeekOf(s),
      (s) => move(s, { sign: free(s, "WR").find((id) => !(s.moves ?? []).some((m) => m.teamId === USER && m.playerId === id)) as string, cut: worst(s, "WR")[0] as string }),
      (s) => simWeekOf(s),
    ];
    let straight = start;
    let broken = loaded(start);
    for (const [i, step] of steps.entries()) {
      straight = step(straight);
      broken = loaded(step(broken));
      // The build stamp is the save's, not the game's.
      expect({ ...broken, lastBuild: undefined }, `step ${i}`).toEqual({ ...straight, lastBuild: undefined });
    }
  });

  it("R5: after a season with 1,000 user moves the save is under 5 MB", () => {
    // Each man can be cut once and never re-signed, so a season has far fewer than 1,000 real user moves.
    // Every real swap the free pool allows is made, then the log is padded to 1,000 with further entries of the same shape.
    let s = start;
    for (let i = 0; i < 1000; i++) {
      const fa = freeAgents(s, data).filter((p) => !p.cutThisSeason);
      let r: ReturnType<typeof makeMove> | null = null;
      for (const p of fa) {
        const out = worst(s, p.position)[0];
        if (out === undefined) continue;
        const made = makeMove(s, data, { sign: p.id, cut: out });
        if (made.answer.code === "accepted") {
          r = made;
          break;
        }
      }
      if (r === null) break;
      s = r.state;
    }
    const real = s.moves?.length ?? 0;
    expect(real).toBeGreaterThan(100);
    console.log(`R5: ${real} real log entries from user moves`);
    // With the win probability series, as the app saves them: they are most of a finished save.
    const withWp: FranchiseDataWithWp = { ...data, winProbability: wpKit(data.game, loadWpModel()) };
    while (s.phase !== "complete") {
      const run = value(simFranchiseWeek(s, withWp, { includeUser: true }));
      expect(run.failed).toBeNull();
      s = run.state;
    }
    const stored = [...s.season.results, ...s.season.playoffs.results];
    expect(stored.filter((r) => r.wp !== undefined && !("unavailable" in r.wp))).toHaveLength(stored.length);
    const k = free(s, "K")[0] as string;
    const pad: MoveRecord[] = [];
    while (pad.length + (s.moves?.length ?? 0) < 1000 * 2) pad.push({ season: 0, week: 18, teamId: USER, playerId: k, kind: "sign" }, { season: 0, week: 18, teamId: USER, playerId: k, kind: "cut" });
    const full = { ...s, moves: [...(s.moves ?? []), ...pad] };
    expect(loadCode(full)).toBe("ok");
    console.log(`R5: ${full.moves.length} log entries, ${Buffer.byteLength(JSON.stringify(full))} bytes`);
    expect(Buffer.byteLength(JSON.stringify(full))).toBeLessThan(5_000_000);
  });
});
