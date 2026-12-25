// Spec-derived tests for M5 milestone A, the user's depth chart, sim side
// (docs/specs/m5-rosters-systems.md: "Rules for every milestone", section A criteria A1 to A6, and
// the depth parts of "Save change"). Written from the spec and the shared types. The
// implementation (franchise/depth.ts) was not read for expectations.
//
// The engine fields the first n of each position from the pool (data/engine/personnel.json), so
// "the order is what plays" is checked as: on every play, the user's men on the field at a position
// are exactly the first n of the order expected from the spec, n being how many are out there.
//
// Not covered here: the "starter out" half of A6 and "injured players are skipped" wait for
// milestone C (injuries), which does not exist yet. The app worker messages are not sim side.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState, PoolPlayer, TeamId, TradeOffer } from "../../../shared/src/franchise";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import {
  abandonUserGame,
  beginUserGame,
  completeCurrentUserGame,
  createFranchise,
  depthChart,
  evaluateTrade,
  franchiseKit,
  leagueSummaries,
  moveUpDepth,
  proposeTrade,
  recordUserGameLog,
  restoreFranchise,
  runDraft,
  setAutoDraft,
  setDepthAutomatic,
  setDepthOrder,
  simFranchiseGame,
  teamDepth,
  teamSummary,
} from "../../src/franchise";
import type { GameKit, GameRecord, GameSetup } from "../../src/loop/play";
import { answerSession, replaySession, sessionRecord, startSession, type Session } from "../../src/loop/session";
import type { Rng } from "../../src/rng";
import { scriptedBot } from "../../../../test/m2/support";
import { endSeason, F_SEED, fixtureSeason, openPlayoffGames } from "./spec-playoffs-support";
import { acceptedOffer, BUILD_A, load } from "./spec-save-support";
import { userGameIn } from "./spec-weeks-support";
import { deepFreeze, errorCode, POSITIONS, roundTrip, shippedData, specOverall, value, withOveralls } from "./spec-support";
import type { Position } from "./spec-support";

const spy = vi.hoisted(() => ({ records: [] as unknown[] }));

vi.mock("../../src/loop/play", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/loop/play")>();
  return {
    ...actual,
    playGame: (setup: GameSetup, kit: GameKit, rng: Rng): GameRecord => {
      const record = actual.playGame(setup, kit, rng);
      spy.records.push(record);
      return record;
    },
  };
});

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

/** Seeded 2: hosts a first-round playoff game in the fixture season. */
const USER: TeamId = "T08";

let data: FranchiseData;
/** Week 1 open, depth switch on, no order set. */
let on: FranchiseState;
/** The same franchise as one from before M5 (no `roster` in its settings). */
let old: FranchiseState;
/** `on` with the user's order reversed at every position with two or more players. */
let reversed: FranchiseState;
let userGame: string;

beforeAll(() => {
  data = shippedData();
  const made = value(createFranchise(data, { seed: F_SEED, userTeam: USER, draftSlot: "random", roster: { depth: true } }));
  on = deepFreeze(value(runDraft(value(setAutoDraft(made, true)), data)).state);
  const settings = Object.fromEntries(Object.entries(on.settings).filter(([k]) => k !== "roster")) as unknown as FranchiseState["settings"];
  old = deepFreeze({ ...on, settings });
  reversed = deepFreeze(reverseAll(on));
  userGame = userGameIn(on, 1) as string;
});

// ---------------------------------------------------------------- the spec's order, written out

const playerOf = (state: FranchiseState, id: string): PoolPlayer => state.players.find((p) => p.id === id) as PoolPlayer;
const ovr = (state: FranchiseState, id: string): number => specOverall(playerOf(state, id), data.overallWeights);

/** A team's men at a position, best by overall, ties by id (M4's order, and M5's automatic one). */
function automatic(state: FranchiseState, position: Position, teamId: TeamId = USER): string[] {
  return (state.rosters[teamId] as readonly string[])
    .filter((id) => playerOf(state, id).position === position)
    .sort((a, b) => ovr(state, b) - ovr(state, a) || (a < b ? -1 : 1));
}

/** Spec, A: listed players keep their order, absent ones are skipped, an unlisted newcomer goes ahead of the first listed player with a lower overall. */
function specOrder(state: FranchiseState, position: Position): string[] {
  const best = automatic(state, position);
  const listed = state.settings.roster?.depth === true ? state.depth?.[position] : undefined;
  if (listed === undefined) return best;
  const kept = listed.filter((id) => best.includes(id));
  const out = [...kept];
  for (const id of best.filter((x) => !listed.includes(x))) {
    const behind = kept.find((k) => ovr(state, k) < ovr(state, id));
    out.splice(behind === undefined ? out.length : out.indexOf(behind), 0, id);
  }
  return out;
}

const orderOf = (state: FranchiseState, position: Position): readonly string[] => teamDepth(state, data, USER)[position].order;

function reverseAll(state: FranchiseState): FranchiseState {
  let s = state;
  for (const p of POSITIONS) {
    const list = automatic(s, p);
    if (list.length > 1) s = value(setDepthOrder(s, data, p, [...list].reverse()));
  }
  return s;
}

// ---------------------------------------------------------------- who was on the field

type Side = Readonly<Partial<Record<Position, readonly string[]>>>;

/** The user's side of every play of a record. */
function userSides(state: FranchiseState, record: GameRecord): Side[] {
  const mine = new Set(state.rosters[USER]);
  const out: Side[] = [];
  for (const e of record.events) {
    if (e.t !== "play") continue;
    const onField = (e.play.detail as { onField?: { offense: Side; defense: Side } } | undefined)?.onField;
    for (const side of onField === undefined ? [] : [onField.offense, onField.defense]) {
      if (Object.values(side).some((ids) => ids.some((id) => mine.has(id)))) out.push(side);
    }
  }
  return out;
}

/** Every side that is not the first n of the spec's order, as text. */
function sideProblems(state: FranchiseState, sides: readonly Side[]): string[] {
  const order = new Map(POSITIONS.map((p) => [p, specOrder(state, p)]));
  const out: string[] = [];
  sides.forEach((side, i) => {
    for (const [p, ids] of Object.entries(side) as [Position, readonly string[]][]) {
      const want = (order.get(p) as string[]).slice(0, ids.length);
      if ([...ids].sort().join() !== [...want].sort().join()) out.push(`side ${i} ${p}: ${ids.join()} on the field, expected ${want.join()}`);
    }
  });
  return out.slice(0, 5);
}

/** The record is what the order says, and there was enough of it to mean something. */
function expectOrderPlayed(state: FranchiseState, record: GameRecord): void {
  const sides = userSides(state, record);
  expect(sides.length).toBeGreaterThan(80);
  const qb = specOrder(state, "QB")[0] as string;
  expect(sides.filter((s) => s.QB?.includes(qb)).length).toBeGreaterThan(30);
  expect(sideProblems(state, sides)).toEqual([]);
}

/** Sims one game and hands back the state and the record. */
function sim(state: FranchiseState, gameId: string): { state: FranchiseState; record: GameRecord } {
  spy.records.length = 0;
  const next = value(simFranchiseGame(state, data, gameId)).state;
  expect(spy.records).toHaveLength(1);
  return { state: next, record: spy.records[0] as GameRecord };
}

/** Plays the user's open game through startSession/answerSession, keeping every request's lineups. */
function play(state: FranchiseState): { begun: FranchiseState; done: FranchiseState; record: GameRecord; lineups: Side[] } {
  const b = value(beginUserGame(state, data, BUILD_A));
  const { setup, kit, side } = b.game;
  const bot = scriptedBot(5);
  const lineups: Side[] = [];
  let s: Session = startSession(setup, kit, side);
  while (s.request !== null) {
    const r = s.request;
    if ("lineups" in r && r.lineups !== undefined) lineups.push(...(Object.values(r.lineups) as Side[]));
    const a = answerSession(s, setup, kit, { seq: r.seq, path: bot(r) });
    if (!a.ok) throw new Error(a.error.message);
    s = a.session;
  }
  const record = sessionRecord(s, setup, kit);
  return { begun: b.state, done: value(completeCurrentUserGame(b.state, data, record)), record, lineups };
}

// ---------------------------------------------------------------- A1

describe("A1: the user's order is what plays", () => {
  it("a simmed game: the backup quarterback moved up takes every quarterback snap", () => {
    const [starter, backup] = automatic(on, "QB") as [string, string];
    const state = deepFreeze(value(moveUpDepth(on, data, "QB", backup)));
    expect(orderOf(state, "QB").slice(0, 2)).toEqual([backup, starter]);
    const sides = userSides(state, sim(state, userGame).record);
    const qbs = new Set(sides.flatMap((s) => s.QB ?? []));
    expect([...qbs]).toEqual([backup]);
  });

  it("a simmed game with every position reversed fields the reversed order", () => {
    expectOrderPlayed(reversed, sim(reversed, userGame).record);
  });

  it("a game played through the session: the request lineups and the record both follow the order", () => {
    const g = play(reversed);
    expectOrderPlayed(reversed, g.record);
    expect(g.lineups.length).toBeGreaterThan(30);
    expect(sideProblems(reversed, g.lineups)).toEqual([]);
    expect(g.done.depth).toEqual(reversed.depth);
  });

  it("playoffs: an order set between playoff games is used, simmed and played", () => {
    const fx = fixtureSeason(on, data);
    const post = endSeason(fx, data, franchiseKit(data, on.settings));
    expect(post.phase).toBe("playoffs");
    const state = deepFreeze(reverseAll(post));
    const mine = openPlayoffGames(state).find((g) => g.home === USER || g.away === USER);
    expect(mine).toBeDefined();
    expectOrderPlayed(state, sim(state, (mine as { id: string }).id).record);
    const g = play(state);
    expectOrderPlayed(state, g.record);
    expect(sideProblems(state, g.lineups)).toEqual([]);
  });
});

// ---------------------------------------------------------------- A2

describe("A2: no order, or the switch off, is today's game", () => {
  it("createFranchise: no switches, and all switches false, give the same franchise with no roster settings", () => {
    const opts = { seed: F_SEED, userTeam: USER, draftSlot: "random" } as const;
    const plain = value(createFranchise(data, opts));
    const off = value(createFranchise(data, { ...opts, roster: { depth: false, rotation: false, injuries: false } }));
    expect(JSON.stringify(off)).toBe(JSON.stringify(plain));
    expect(plain.settings.roster).toBeUndefined();
    expect(plain.depth).toBeUndefined();
    expect(on.settings.roster).toEqual({ depth: true, rotation: false, injuries: false });
  });

  it("simmed: switch on with no order, and switch off or absent with a stored order, all give the record and results of an old franchise", () => {
    const depth = reversed.depth;
    const off: FranchiseState = { ...on, settings: { ...on.settings, roster: { depth: false, rotation: false, injuries: false } } };
    const base = sim(old, userGame);
    // The control: today's game is best by overall.
    expectOrderPlayed(old, base.record);
    for (const [name, state] of [
      ["switch on, no order", on],
      ["switch off, no order", off],
      ["switch off, stored order", { ...off, depth } as FranchiseState],
      ["no roster settings, stored order", { ...old, depth } as FranchiseState],
    ] as const) {
      const got = sim(state, userGame);
      expect(JSON.stringify(got.record), name).toBe(JSON.stringify(base.record));
      expect(JSON.stringify(got.state.season), name).toBe(JSON.stringify(base.state.season));
    }
  });

  it("played: switch on with no order gives the same record as an old franchise", () => {
    expect(JSON.stringify(play(on).record)).toBe(JSON.stringify(play(old).record));
  });

  it("switch off: the views stay by overall and every change is refused with depthOff", () => {
    const state = deepFreeze({ ...old, depth: reversed.depth } as FranchiseState);
    for (const p of POSITIONS) expect(orderOf(state, p)).toEqual(automatic(state, p));
    expect(teamSummary(state, data, USER)).toEqual(teamSummary(old, data, USER));
    const backup = automatic(state, "QB")[1] as string;
    const before = JSON.stringify(state);
    expect(errorCode(setDepthOrder(state, data, "QB", [...automatic(state, "QB")].reverse()))).toBe("depthOff");
    expect(errorCode(moveUpDepth(state, data, "QB", backup))).toBe("depthOff");
    expect(errorCode(setDepthAutomatic(state, "QB"))).toBe("depthOff");
    expect(JSON.stringify(state)).toBe(before);
  });

  it("AI teams stay best by overall under the user's order", () => {
    for (const t of reversed.teams) {
      if (t.id === USER) continue;
      const depth = teamDepth(reversed, data, t.id);
      for (const p of POSITIONS) expect(depth[p].order, `${t.id} ${p}`).toEqual(automatic(reversed, p, t.id));
    }
  });
});

// ---------------------------------------------------------------- A3

/** Moves players between the user's roster and another team's by hand. */
function move(state: FranchiseState, out: readonly string[], into: readonly string[], other: TeamId = "T00"): FranchiseState {
  const mine = (state.rosters[USER] as readonly string[]).filter((id) => !out.includes(id));
  const theirs = (state.rosters[other] as readonly string[]).filter((id) => !into.includes(id));
  return { ...state, rosters: { ...state.rosters, [USER]: [...mine, ...into], [other]: [...theirs, ...out] } };
}

describe("A3: traded-away players are skipped, newcomers land by overall", () => {
  /** The user's corners and two of T00's, with hand-set overalls. */
  function corners(): { base: FranchiseState; mine: string[]; theirs: string[] } {
    const mine = automatic(on, "CB");
    const theirs = automatic(on, "CB", "T00").slice(0, 2);
    const set = new Map<string, number>([...mine.map((id, i) => [id, 90 - 10 * i] as const), [theirs[0] as string, 65], [theirs[1] as string, 20]]);
    return { base: withOveralls(on, (p) => set.get(p.id) ?? 70), mine, theirs };
  }

  it("a newcomer goes ahead of the first listed player with a lower overall, or last", () => {
    const { base, mine, theirs } = corners();
    expect(mine.length).toBeGreaterThanOrEqual(5);
    const [a, b, c, d, ...rest] = mine as [string, string, string, string, ...string[]];
    const [mid, low] = theirs as [string, string];
    // a 90, b 80, c 70, d 60; mid 65, low 20. The order puts d (60) second.
    const listed = [a, d, b, c, ...rest];
    const set = value(setDepthOrder(base, data, "CB", listed));
    expect(orderOf(move(set, [], [mid]), "CB")).toEqual([a, mid, d, b, c, ...rest]);
    expect(orderOf(move(set, [], [low]), "CB")).toEqual([...listed, low]);
    expect(orderOf(move(set, [], [mid, low]), "CB")).toEqual([a, mid, d, b, c, ...rest, low]);
  });

  it("level on overall is not lower: the newcomer goes behind", () => {
    const { base, mine, theirs } = corners();
    const level = theirs[0] as string;
    const even = withOveralls(base, (p) => (p.id === level ? 70 : specOverall(p, data.overallWeights)));
    const listed = [mine[2] as string, ...mine.filter((_, i) => i !== 2)];
    const got = orderOf(move(value(setDepthOrder(even, data, "CB", listed)), [], [level]), "CB");
    const first = listed.findIndex((id) => ovr(even, id) < 70);
    expect(got).toEqual([...listed.slice(0, first), level, ...listed.slice(first)]);
  });

  it("a player traded away is skipped, the order is kept in the state, and he returns to his place", () => {
    const { base, mine, theirs } = corners();
    const listed = [...mine].reverse();
    const worst = listed[0] as string;
    const set = value(setDepthOrder(base, data, "CB", listed));
    const gone = deepFreeze(move(set, [worst], [theirs[1] as string]));
    expect(orderOf(gone, "CB")).not.toContain(worst);
    expect(orderOf(gone, "CB")).toEqual(specOrder(gone, "CB"));
    expect(gone.depth?.CB).toEqual(listed);
    const back = move(gone, [theirs[1] as string], [worst]);
    expect(orderOf(back, "CB")).toEqual(listed);
  });

  it("the man traded away does not count when a newcomer is placed", () => {
    const { base, mine, theirs } = corners();
    // Listed: the worst corner first, then the rest best first. He leaves as the 65 arrives.
    const worst = mine[mine.length - 1] as string;
    const rest = mine.slice(0, -1);
    const set = value(setDepthOrder(base, data, "CB", [worst, ...rest]));
    const got = orderOf(move(set, [worst], [theirs[0] as string]), "CB");
    const first = rest.findIndex((id) => ovr(base, id) < 65);
    expect(got).toEqual([...rest.slice(0, first), theirs[0], ...rest.slice(first)]);
  });

  it("after a real trade of a listed starter, the next game is played by the spec's order, without error", () => {
    const offer = acceptedOffer(on, data);
    const given = offer.give[0] as string;
    const p = playerOf(on, given).position;
    // The traded man is put first, the rest worst first.
    const first = value(setDepthOrder(on, data, p, [given, ...automatic(on, p).filter((id) => id !== given).reverse()]));
    const traded = proposeTrade(deepFreeze(first), data, offer);
    expect(traded.answer.code).toBe("accepted");
    expect(traded.state.depth).toEqual(first.depth);
    expect(orderOf(traded.state, p)).not.toContain(given);
    expect(orderOf(traded.state, p)).toContain(offer.get[0]);
    for (const q of POSITIONS) expect(orderOf(traded.state, q), q).toEqual(specOrder(traded.state, q));
    expectOrderPlayed(traded.state, sim(traded.state, userGame).record);
    // A save listing a traded-away id is a good save, and keeps the order.
    const loaded = load(traded.state, data, BUILD_A);
    expect(loaded.state.depth).toEqual(first.depth);
  });
});

// ---------------------------------------------------------------- A4

describe("A4: refusals are typed and change nothing", () => {
  function refuses(state: FranchiseState, code: string, ...calls: ((s: FranchiseState) => ReturnType<typeof setDepthAutomatic>)[]): void {
    deepFreeze(state);
    const before = JSON.stringify(state);
    for (const call of calls) expect(errorCode(call(state))).toBe(code);
    expect(JSON.stringify(state)).toBe(before);
  }

  it("during the user's game: gameInProgress, at kickoff and part way; allowed again once it is abandoned or handed in", () => {
    const begun = value(beginUserGame(reversed, data, BUILD_A));
    const { setup, kit, side } = begun.game;
    let session = startSession(setup, kit, side);
    const bot = scriptedBot(1);
    for (let i = 0; i < 10; i++) {
      const r = session.request as NonNullable<Session["request"]>;
      const a = answerSession(session, setup, kit, { seq: r.seq, path: bot(r) });
      if (!a.ok) throw new Error(a.error.message);
      session = a.session;
    }
    const partly = value(recordUserGameLog(begun.state, session.inputs));
    const list = automatic(reversed, "QB");
    for (const state of [begun.state, partly]) {
      refuses(
        state,
        "gameInProgress",
        (s) => setDepthOrder(s, data, "QB", list),
        (s) => moveUpDepth(s, data, "QB", list[0] as string),
        (s) => setDepthAutomatic(s, "QB"),
      );
    }
    expect(setDepthAutomatic(abandonUserGame(partly), "QB").ok).toBe(true);
    expect(setDepthAutomatic(play(reversed).done, "QB").ok).toBe(true);
  });

  it("wrong position, not your player, unknown position", () => {
    const qbs = automatic(reversed, "QB");
    const rb = automatic(reversed, "RB")[1] as string;
    const theirs = automatic(reversed, "QB", "T00")[0] as string;
    refuses(reversed, "wrongPosition", (s) => moveUpDepth(s, data, "QB", rb), (s) => setDepthOrder(s, data, "QB", [rb, ...qbs]));
    refuses(
      reversed,
      "notYourPlayer",
      (s) => moveUpDepth(s, data, "QB", theirs),
      (s) => moveUpDepth(s, data, "QB", "nobody"),
      (s) => setDepthOrder(s, data, "QB", [theirs, ...qbs]),
      (s) => setDepthOrder(s, data, "QB", ["nobody", ...qbs]),
    );
    const bad = "FB" as Position;
    refuses(reversed, "unknownPosition", (s) => setDepthOrder(s, data, bad, qbs), (s) => moveUpDepth(s, data, bad, qbs[1] as string), (s) => setDepthAutomatic(s, bad));
  });

  it("an order must list each of your players at the position once", () => {
    const qbs = automatic(on, "QB");
    refuses(on, "badDepthOrder", (s) => setDepthOrder(s, data, "QB", qbs.slice(1)), (s) => setDepthOrder(s, data, "QB", [...qbs, qbs[0] as string]), (s) => setDepthOrder(s, data, "QB", []));
  });

  it("nothing to do: already first, already automatic", () => {
    refuses(on, "alreadyFirst", (s) => moveUpDepth(s, data, "QB", automatic(on, "QB")[0] as string));
    refuses(on, "alreadyAutomatic", (s) => setDepthAutomatic(s, "QB"));
  });

  it("closed during the draft and after the season", () => {
    const drafting = value(createFranchise(data, { seed: F_SEED, userTeam: USER, draftSlot: "random", roster: { depth: true } }));
    refuses(drafting, "depthClosed", (s) => setDepthAutomatic(s, "QB"), (s) => setDepthOrder(s, data, "QB", []));
    refuses({ ...reversed, phase: "complete" }, "depthClosed", (s) => setDepthAutomatic(s, "QB"), (s) => moveUpDepth(s, data, "QB", automatic(on, "QB")[0] as string));
  });

  it("an accepted change leaves the input state alone, and automatic goes back to best by overall", () => {
    const before = JSON.stringify(reversed);
    const s = value(setDepthAutomatic(reversed, "QB"));
    expect(JSON.stringify(reversed)).toBe(before);
    expect(orderOf(s, "QB")).toEqual(automatic(s, "QB"));
    expect(teamDepth(s, data, USER).QB.byUser).toBe(false);
    expect(teamDepth(s, data, USER).RB).toEqual(teamDepth(reversed, data, USER).RB);
    expect(teamDepth(reversed, data, USER).QB.byUser).toBe(true);
  });
});

// ---------------------------------------------------------------- A5 and the save change

describe("A5: the order survives save and load", () => {
  it("round-trips unchanged, and the next game after loading is the unsaved run's", () => {
    const loaded = load(reversed, data, BUILD_A);
    expect(loaded.state).toEqual(reversed);
    expect(loaded.state.schemaVersion).toBe(1);
    expect(loaded.state.settings.roster).toEqual({ depth: true, rotation: false, injuries: false });
    for (const p of POSITIONS) expect(orderOf(loaded.state, p)).toEqual(orderOf(reversed, p));
    expect(JSON.stringify(sim(loaded.state, userGame).record)).toBe(JSON.stringify(sim(reversed, userGame).record));
  });

  it("saved mid-game and resumed: the same record", () => {
    const whole = play(reversed);
    const b = value(beginUserGame(reversed, data, BUILD_A));
    const { setup, kit, side } = b.game;
    const bot = scriptedBot(5);
    let s = startSession(setup, kit, side);
    for (let i = 0; i < 25; i++) {
      const r = s.request as NonNullable<Session["request"]>;
      const a = answerSession(s, setup, kit, { seq: r.seq, path: bot(r) });
      if (!a.ok) throw new Error(a.error.message);
      s = a.session;
    }
    const loaded = load(value(recordUserGameLog(b.state, s.inputs)), data, BUILD_A);
    const again = value(beginUserGame(loaded.state, data, BUILD_A));
    let t = replaySession(again.game.setup, again.game.kit, again.game.side, again.log);
    while (t.request !== null) {
      const a = answerSession(t, again.game.setup, again.game.kit, { seq: t.request.seq, path: bot(t.request) });
      if (!a.ok) throw new Error(a.error.message);
      t = a.session;
    }
    expect(JSON.stringify(sessionRecord(t, again.game.setup, again.game.kit))).toBe(JSON.stringify(whole.record));
  });

  it("an old save (no roster settings, no depth) loads as it is", () => {
    const loaded = load(old, data, BUILD_A);
    expect(loaded.state).toEqual(old);
    expect("depth" in loaded.state).toBe(false);
    expect("roster" in loaded.state.settings).toBe(false);
  });

  type Raw = Record<string, unknown> & { depth: Record<string, unknown>; settings: { roster: Record<string, unknown> } };
  const tampered = (edit: (s: Raw) => void): Raw => {
    const s = roundTrip(reversed) as unknown as Raw;
    edit(s);
    return s;
  };

  it("the schema refuses a malformed order or switch", () => {
    const bad: [string, (s: Raw) => void][] = [
      ["unknown position key", (s) => void (s.depth["FB"] = [])],
      ["order not a list", (s) => void (s.depth["QB"] = "p1")],
      ["id not a string", (s) => void (s.depth["QB"] = [7])],
      ["depth not an object", (s) => void ((s as Record<string, unknown>)["depth"] = [])],
      ["switch not a boolean", (s) => void (s.settings.roster["depth"] = "yes")],
      ["switch missing", (s) => void delete s.settings.roster["injuries"]],
      ["unknown switch", (s) => void (s.settings.roster["aging"] = true)],
    ];
    for (const [name, edit] of bad) expect(parseFranchiseSave(tampered(edit)).ok, name).toBe(false);
    expect(parseFranchiseSave(tampered(() => undefined)).ok).toBe(true);
  });

  it("loading refuses an unknown id, a player of another position and a player listed twice", () => {
    const qb = automatic(reversed, "QB")[0] as string;
    const bad: [string, (s: Raw) => void][] = [
      ["unknown id", (s) => void (s.depth["QB"] = ["nobody"])],
      ["wrong position", (s) => void (s.depth["RB"] = [qb])],
      ["listed twice", (s) => void (s.depth["QB"] = [qb, qb])],
    ];
    for (const [name, edit] of bad) {
      const parsed = parseFranchiseSave(tampered(edit));
      expect(parsed.ok, name).toBe(true);
      if (parsed.ok) expect(errorCode(restoreFranchise(parsed.state, data, BUILD_A)), name).toBe("badSave");
    }
  });
});

// ---------------------------------------------------------------- A6

const mean = (xs: readonly number[]): number => Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;

describe("A6: averages are of the men listed to start; the trade baseline does not move", () => {
  // The "starter out" half of A6 waits for milestone C (injuries): no player can be out yet.
  it("position, unit and team averages and ranks follow the order; the roster average does not", () => {
    const summary = value(teamSummary(reversed, data, USER));
    const plain = value(teamSummary(on, data, USER));
    const starters = new Map<Position, number[]>();
    for (const p of POSITIONS) {
      const ids = specOrder(reversed, p).slice(0, summary.positions[p].min);
      starters.set(p, ids.map((id) => ovr(reversed, id)));
      expect(summary.positions[p].players.map((x) => x.id), p).toEqual(specOrder(reversed, p));
      expect(depthChart(reversed, data, USER)[p].map((x) => x.id), p).toEqual(specOrder(reversed, p));
      expect(summary.positions[p].startersAverage, p).toBe(mean(starters.get(p) as number[]));
    }
    for (const unit of ["offense", "defense", "specialTeams"] as const) {
      expect(summary.averages[unit], unit).toBe(mean(data.roster.units[unit].flatMap((p) => starters.get(p) as number[])));
    }
    expect(summary.averages.team).toBe(mean([...starters.values()].flat()));
    expect(summary.averages.team as number).toBeLessThan(plain.averages.team as number);
    expect(summary.averages.roster).toBe(plain.averages.roster);
    const all = leagueSummaries(reversed, data);
    const mine = all.find((t) => t.teamId === USER) as (typeof all)[number];
    expect(mine.averages).toEqual(summary.averages);
    expect(mine.ranks.team).toBe(1 + all.filter((t) => (t.averages.team as number) > (summary.averages.team as number)).length);
  });

  it("the user's order changes no trade answer, no value and no createsNeed baseline", () => {
    const offers: TradeOffer[] = [];
    for (const t of on.teams) {
      if (t.id === USER) continue;
      for (const p of ["QB", "WR", "OL", "CB"] as const) {
        const mine = automatic(on, p);
        const theirs = automatic(on, p, t.id);
        offers.push({ partner: t.id, give: [mine[0] as string], get: [theirs[theirs.length - 1] as string] });
        offers.push({ partner: t.id, give: [mine[mine.length - 1] as string], get: [theirs[0] as string] });
      }
      // Two for two, position for position: the AI gets a star at one and a poor man for its best at another.
      for (const [x, y] of [["QB", "K"], ["QB", "OL"], ["WR", "S"], ["CB", "QB"]] as const) {
        const give = [automatic(on, x)[0] as string, automatic(on, y).at(-1) as string];
        const get = [automatic(on, x, t.id).at(-1) as string, automatic(on, y, t.id)[0] as string];
        offers.push({ partner: t.id, give, get });
      }
    }
    const codes = new Set<string>();
    for (const offer of offers) {
      const a = evaluateTrade(on, data, offer);
      const b = evaluateTrade(reversed, data, offer);
      codes.add(a.answer.code);
      expect(b.answer).toEqual(a.answer);
      expect(b.values).toEqual(a.values);
    }
    expect([...codes]).toEqual(expect.arrayContaining(["accepted", "valueTooLow", "createsNeed"]));
  });
});
