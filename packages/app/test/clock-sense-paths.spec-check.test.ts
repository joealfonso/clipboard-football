// Three paths of docs/specs/m2-ai-coach-clock.md (R1 to R5, R4's end-of-half kick) with coach styles
// on, written from the spec: playoff games, the user's own franchise through the app's
// FranchiseSession, and a human's own kneel. The order in play is the average coach, the team's
// style, then clock sense outermost. The expected coaches are built here in that order, and a game the
// app plays has to be their game to the digest.

import { describe, expect, it, vi } from "vitest";
import type { FranchiseState, GameData } from "@clipboard-football/shared";
import { averageCoachFor, Rng, sessionRecord, styledCoaches, toSituation, withStyles, type CoachPolicies, type GameSetup } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { gameSetup, recordDigest } from "../../sim/src/franchise/games";
import { playFranchiseGame } from "../../sim/src/franchise/loop";
import { currentUserGame, stateKit, type CurrentUserGame } from "../../sim/src/franchise/play";
import { openRound, playoffKit } from "../../sim/src/franchise/playoffs";
import { trainWeek } from "../../sim/src/franchise/training";
import { withClockSense, type ClockSense, type ClockSenseChange } from "../../sim/src/loop/clock-sense";
import { answerSession, replaySession, startSession } from "../src/engine/deadBall";
import { FranchiseSession } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";
import { Session } from "../src/engine/session";
import type { DecisionAnswer, DecisionRequest, GameEvent, GameState, Team } from "../src/engine/types";
import { prepared, scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const data = loadFranchise();
const build = { dataHash: "d", franchiseDataHash: "f", codeHash: "c" };
const game = data.game;
const rules = data.clockSense as ClockSense;
if (data.staff === undefined) throw new Error("no staff config");
const staff = withStyles(data.staff, true);
const running = { clockRunning: true };

/** Which coaches a reference game is played with. "expected" is the spec's order. */
type Kind = "expected" | "noRules" | "noStyle";

function coachOf(kind: Kind, seed: number, name: string, report?: (c: ClockSenseChange) => void): CoachPolicies {
  const maker = (d: GameData): CoachPolicies => (kind === "noStyle" ? averageCoachFor(d) : styledCoaches({ game: d, staff }, seed)({ name }));
  return kind === "noRules" ? maker(game) : withClockSense(maker(game), game, rules, report, maker);
}

/** `setup` with reference coaches. `changed` collects the sides whose coach had a decision replaced. */
function coached(setup: GameSetup, seed: number, kind: Kind, changed: Set<Team> = new Set()): GameSetup {
  const side = (t: Team): GameSetup["home"] => ({ ...setup[t], coach: coachOf(kind, seed, setup[t].name, () => changed.add(t)) });
  return { ...setup, home: side("home"), away: side("away") };
}

function app() {
  const sent: FromWorker[] = [];
  const fs = new FranchiseSession({ ok: true, data, build }, (m) => sent.push(structuredClone(m)));
  const ask = (req: FranchiseRequest): FranchiseReply => {
    sent.length = 0;
    fs.handle(req);
    const m = sent.at(-1);
    if (m?.t !== "franchise" || m.res.op === "error") throw new Error(`${req.op}: ${JSON.stringify(m).slice(0, 300)}`);
    if (m.res.op === "loadError") throw new Error(JSON.stringify(m.res).slice(0, 400));
    return m.res;
  };
  return { fs, ask, state: (): FranchiseState => fs.current as FranchiseState };
}
type App = ReturnType<typeof app>;

/** A new franchise as the app makes one (coach styles, training, injuries and rotation on), drafted. */
function newFranchise(seed: number): App {
  const a = app();
  const teams = a.ask({ op: "teams", seed });
  if (teams.op !== "teams") throw new Error(teams.op);
  a.ask({ op: "create", seed, userTeam: (teams.teams[0] as (typeof teams.teams)[number]).id, draftSlot: 1, standouts: true, closeCalls: true });
  a.ask({ op: "setAutoDraft", on: true });
  a.ask({ op: "runDraft", through: "end" });
  expect(a.state().settings.coachStyles).toBe(true);
  return a;
}

type Answerer = (req: DecisionRequest, state: GameState, human: Team) => DecisionAnswer;
const scripted: Answerer = (req) => scriptedAnswer(req, 0);
/** The same human with other picks. */
const salted = (salt: number): Answerer => (req) => scriptedAnswer(req, salt);

/** The user's open game to its end through the app: the events, the answers and the finished result. */
function playUser(a: App, answer: Answerer = scripted) {
  let res = a.ask({ op: "startUserGame" });
  const events: GameEvent[] = [];
  const log: DecisionAnswer[] = [];
  for (let n = 0; n < 5000; n++) {
    if (res.op !== "userGame") throw new Error(res.op);
    events.push(...res.events);
    if (res.request === null) return { events, log, side: res.human, result: res.result, gameId: res.gameId };
    const next = answer(res.request, { ...(res.state as GameState), ...res.request.state }, res.human);
    log.push(next);
    res = a.ask({ op: "answerUserGame", answer: next });
  }
  throw new Error("the game did not end");
}

/** Plays the user's game through the app and again with the spec's coaches from the same answers. */
function playUserChecked(a: App, answer: Answerer = scripted): { changed: Set<Team>; side: Team } {
  const before = trainWeek(a.state(), data);
  const cur = currentUserGame(before, data);
  if (!cur.ok || cur.value === null) throw new Error("no user game");
  const { setup, kit, lineup } = cur.value;
  const played = playUser(a, answer);
  const changed = new Set<Team>();
  const mine = coached(setup, before.seed, "expected", changed);
  const reference = sessionRecord(replaySession(mine, kit, played.side, played.log, lineup), mine, kit);
  expect(played.result?.digest, played.gameId).toBe(recordDigest(reference));
  return { changed, side: played.side };
}

/** R1, R4's kick, R4 and R5, asked of one coach: true where the rule holds on every draw. */
function offenseRules(coach: CoachPolicies): boolean[] {
  const base = { phase: "scrimmage" as const, down: 2, yardsToGo: 8, yardLine100: 30, scoreDiff: 0, quarter: 4, secondsLeftInHalf: 4, secondsLeftInGame: 4, offenseTimeouts: 1, defenseTimeouts: 1, clockRunning: 1, otBothPossessed: 0 };
  const calls = (o: Partial<typeof base>): string[] => Array.from({ length: 1000 }, (_, i) => coach.offenseCall({ ...base, ...o }, Rng.fromSeed(i + 1), running).call);
  const half = (s: number): Partial<typeof base> => ({ quarter: 2, secondsLeftInHalf: s, secondsLeftInGame: 1800 + s });
  return [
    calls({ down: 3, yardLine100: 20 }).every((c) => c === "fieldGoal"),
    !calls(half(4)).includes("kneel"),
    !calls(half(20)).includes("kneel"),
    !calls({ down: 4, scoreDiff: 2, yardLine100: 60, secondsLeftInHalf: 70, secondsLeftInGame: 70 }).includes("kneel"),
  ];
}
const ALL = [true, true, true, true];

describe("playoffs: both teams carry the clock rules over their own style", () => {
  // One franchise through the app to the playoffs, shared by both tests.
  let seasoned: FranchiseState | null = null;
  const postseason = (): FranchiseState => {
    if (seasoned === null) {
      const a = newFranchise(2);
      a.ask({ op: "simTo", week: data.schedule.weeks + 1 });
      expect(a.state().phase).toBe("playoffs");
      seasoned = a.state();
    }
    return seasoned;
  };
  const load = (state: FranchiseState): App => {
    const a = app();
    a.ask({ op: "load", save: structuredClone(state) });
    return a;
  };

  it("every simmed playoff game is the game of the styled coaches with clock sense over them", () => {
    const a = load(postseason());
    let [games, rulesMattered, styleMattered] = [0, 0, 0];
    while (a.state().phase === "playoffs") {
      const before = trainWeek(a.state(), data);
      const round = openRound(before);
      const open = before.season.playoffs.games.filter((g) => g.round === round);
      const references = open.map((g) => {
        const setup = gameSetup(before, data, g, "postseason");
        expect(offenseRules(setup.home.coach), g.id).toEqual(ALL);
        expect(offenseRules(setup.away.coach), g.id).toEqual(ALL);
        const digest = (kind: Kind): string => recordDigest(playFranchiseGame(before, data, coached(setup, before.seed, kind), playoffKit(data, stateKit(before, data), g)));
        return { id: g.id, expected: digest("expected"), noRules: digest("noRules"), noStyle: digest("noStyle") };
      });
      a.ask({ op: "simWeek", includeUser: true });
      for (const r of references) {
        expect(a.state().season.playoffs.results.find((x) => x.gameId === r.id)?.digest, r.id).toBe(r.expected);
        games++;
        if (r.expected !== r.noRules) rulesMattered++;
        if (r.expected !== r.noStyle) styleMattered++;
      }
    }
    expect(games).toBeGreaterThanOrEqual(13);
    // Otherwise the digests above could not tell the layers apart.
    expect(rulesMattered).toBeGreaterThan(0);
    expect(styleMattered).toBeGreaterThan(0);
  });

  it("the user's own playoff game: the AI opponent acts on a rule, over its style", () => {
    const state = postseason();
    let opponentActed = false;
    // Make the user each team of the open round in turn, with other picks each time round, until a game has the opponent act on a rule.
    for (let salt = 0; salt < 4 && !opponentActed; salt++) {
      for (const userTeam of state.season.playoffs.games.filter((g) => g.round === openRound(state)).flatMap((g) => [g.home, g.away])) {
        const got = playUserChecked(load({ ...state, settings: { ...state.settings, userTeam, draftSlot: null } }), salted(salt));
        opponentActed = got.changed.has(got.side === "home" ? "away" : "home");
        if (opponentActed) break;
      }
    }
    expect(opponentActed).toBe(true);
  });
});

describe("the user's franchise through the app", () => {
  it("played by the user: the AI opponent acts on a rule, over its style", () => {
    const a = newFranchise(3);
    let opponentActed = false;
    for (let week = 1; week <= 17 && !opponentActed; week++) {
      if (currentUserGameOf(a) !== null) {
        const got = playUserChecked(a);
        opponentActed = got.changed.has(got.side === "home" ? "away" : "home");
      }
      a.ask({ op: "simWeek", includeUser: false });
    }
    expect(opponentActed).toBe(true);
  });

  it("simmed for the user: the user's own coach carries the rules too", () => {
    const a = newFranchise(4);
    let usersCoachActed = false;
    for (let week = 1; week <= 17 && !usersCoachActed; week++) {
      const before = trainWeek(a.state(), data);
      const mine = currentUserGameOf(a);
      if (mine !== null) {
        const listed = before.season.schedule.find((g) => g.id === mine.gameId);
        if (listed === undefined) throw new Error("not scheduled");
        const setup = gameSetup(before, data, listed);
        expect(offenseRules(setup[mine.side].coach)).toEqual(ALL);
        const changed = new Set<Team>();
        const reference = playFranchiseGame(before, data, coached(setup, before.seed, "expected", changed), stateKit(before, data));
        a.ask({ op: "simGame", gameId: mine.gameId });
        expect(a.state().season.results.find((r) => r.gameId === mine.gameId)?.digest, mine.gameId).toBe(recordDigest(reference));
        usersCoachActed = changed.has(mine.side);
      }
      a.ask({ op: "simWeek", includeUser: false });
    }
    expect(usersCoachActed).toBe(true);
  });
});

function currentUserGameOf(a: App): { gameId: string; side: Team } | null {
  const cur = currentUserGame(a.state(), data);
  return cur.ok && cur.value !== null ? { gameId: cur.value.gameId, side: cur.value.side } : null;
}

// ---------------------------------------------------------------- a human's own kneel

/** The path through a request's screens to an option, or null. */
function pathTo(req: DecisionRequest, id: string, screen = req.screens[0]): string[] | null {
  for (const o of screen?.options ?? []) {
    if (!o.legal) continue;
    if (o.id === id && o.opens === undefined) return [o.id];
    if (o.opens === undefined) continue;
    const below = pathTo(req, id, req.screens.find((s) => s.id === o.opens));
    if (below !== null) return [o.id, ...below];
  }
  return null;
}

/** The scripted human, who only kneels once in kick range with 40 s or less left in the second quarter, to run it down. */
const kneeler = (salt = 0): Answerer => (req, state, human) => {
  const range = 100 - state.spot;
  const path = state.period === 2 && state.possession === human && state.clock <= 40 && range >= 3 && range <= 42 ? pathTo(req, "kneel") : null;
  return path === null ? scriptedAnswer(req, salt) : { seq: req.seq, path };
};

type Play = Extract<GameEvent, { t: "play" }>;
/** The human's snaps in the state: second quarter, 4 s or less, range 3 to 42. */
const lateSnaps = (events: readonly GameEvent[], human: Team): Play[] =>
  events.filter((e): e is Play => e.t === "play" && e.before.phase === "scrimmage" && e.before.possession === human && e.before.period === 2 && e.before.clock <= 4 && 100 - e.before.spot >= 3 && 100 - e.before.spot <= 42);

/** Each such snap is the human's kneel, on a snap where their own team's AI coach would never kneel. */
function expectKneels(snaps: readonly Play[], coach: CoachPolicies): void {
  for (const s of snaps) {
    expect(s.offense.call).toBe("kneel");
    const view = toSituation({ ...s.before, overtime: null } as unknown as GameState, game.engine.rules);
    for (let i = 1; i <= 200; i++) expect(coach.offenseCall(view, Rng.fromSeed(i), running).call).not.toBe("kneel");
  }
}

describe("a human's own kneel is never changed", () => {
  it("quick play: a kneel with 4 s or less in the half, in kick range, is a kneel", () => {
    const p = prepared();
    let found = false;
    for (let seed = 1; seed <= 80 && !found; seed++) {
      const human: Team = seed % 2 === 0 ? "away" : "home";
      const sent: FromWorker[] = [];
      const s = new Session(p, (m) => sent.push(structuredClone(m)));
      s.handle({ t: "newGame", leagueSeed: 2026, seed, human });
      const events: GameEvent[] = [];
      for (let n = 0; n < 5000; n++) {
        const last = [...sent].reverse().find((m) => m.t !== "winProbability");
        if (last?.t !== "step") throw new Error(`unexpected ${last?.t ?? "nothing"}`);
        events.push(...last.events);
        // The first half is all this needs.
        if (last.request === null || (last.state?.period ?? 1) > 2) break;
        s.handle({ t: "answer", answer: kneeler()(last.request, { ...(last.state as GameState), ...last.request.state }, human) });
      }
      const snaps = lateSnaps(events, human);
      if (snaps.length === 0) continue;
      found = true;
      const setup = (s as unknown as { game: { setup: GameSetup } }).game.setup;
      expectKneels(snaps, setup[human].coach);
    }
    expect(found).toBe(true);
  });

  /** The user's first half straight on the engine's session: far cheaper than the app's, to find picks that reach the snap. */
  function firstHalf({ setup, kit, side, lineup }: CurrentUserGame, answer: Answerer): GameEvent[] {
    let session = startSession(setup, kit, side, lineup);
    for (let n = 0; n < 5000; n++) {
      const req = session.request;
      if (req === null || (session.run?.state.period ?? 1) > 2) return [...(session.run?.events ?? [])];
      const state = { ...session.run?.state, ...req.state } as GameState;
      const r = answerSession(session, setup, kit, answer(req, state, side), lineup);
      if (!r.ok) throw new Error(r.error.message);
      session = r.session;
    }
    throw new Error("the half did not end");
  }

  it("franchise: the same kneel in the user's game is a kneel", () => {
    let found: { a: ReturnType<typeof newFranchise>; cur: CurrentUserGame; salt: number } | null = null;
    for (let seed = 5; seed < 25 && found === null; seed++) {
      const a = newFranchise(seed);
      const cur = currentUserGame(trainWeek(a.state(), data), data);
      if (!cur.ok || cur.value === null) continue;
      for (let salt = 0; salt < 200; salt++) {
        if (lateSnaps(firstHalf(cur.value, kneeler(salt)), cur.value.side).length > 0) {
          found = { a, cur: cur.value, salt };
          break;
        }
      }
    }
    expect(found, "a franchise game that reaches a late-half kneel").not.toBeNull();
    const { a, cur, salt } = found as NonNullable<typeof found>;
    const snaps = lateSnaps(playUser(a, kneeler(salt)).events, cur.side);
    expect(snaps.length).toBeGreaterThan(0);
    expectKneels(snaps, cur.setup[cur.side].coach);
  });
});
