// Helpers for the spec-derived save tests (docs/specs/m4-franchise-core.md, "State, save and worker
// API (H)" and criteria H1 to H7). Written from the spec and the approved save shape, not from
// packages/sim/src/franchise/save.ts:
//
// - One scripted franchise, as a list of steps a user could take (targets, part of the draft by
//   auto-draft, the rest, weeks, a trade, one game of a week, half of his own game through the
//   step-wise session, the rest of it, the playoffs). Every phase the spec names in H1 falls
//   between two steps, so a test can stop at any step, save, load and run the rest.
// - The load path as the app runs it: JSON text, parseFranchiseSave (the shape), restoreFranchise
//   (the parts and the hash rule).
// - A trade the AI accepts, found by offering, as a user would.
//
// Designed constants for these tests live here (the test-writer may not edit tolerances.ts).

import type { FranchiseBuild, FranchiseData, FranchiseLoad, FranchiseState, TeamId, TradeOffer } from "../../../shared/src/franchise";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import {
  beginUserGame,
  completeCurrentUserGame,
  createFranchiseSave,
  draftView,
  evaluateTrade,
  proposeTrade,
  recordUserGameLog,
  restoreFranchise,
  runDraft,
  setAutoDraft,
  setTarget,
  simFranchiseGame,
  simFranchiseTo,
  simFranchiseWeek,
  teamSummary,
} from "../../src/franchise";
import { answerSession, replaySession, sessionRecord, startSession } from "../../src/loop/session";
import type { Session } from "../../src/loop/session";
import { playSession, scriptedBot } from "../../../../test/m2/support";
import { POSITIONS, value } from "./spec-support";

/** H's franchise seed, disjoint from E (7301), F (7401) and G (7501). */
export const H_SEED = 7601;
export const H_USER: TeamId = "T05";
/** The user's chosen round 1 slot: a chosen slot is stored and must survive the save. */
export const H_SLOT = 7;
/** H5: the save after a full season, at most 5 MB (designed budget, raised from 2 MB by Joseph 2026-12-20). Read as 5,000,000 bytes, the stricter reading. */
export const H5_MAX_BYTES = 5_000_000;
/** Answers given to the user's game before it is saved in progress. */
export const H_PARTIAL_ANSWERS = 40;
/** Board places marked as targets: the top three, and twenty near the bottom, more than the user's ~12 auto-picks by pick 400 can take, so some stay undrafted. */
export const H_TARGET_INDEXES: readonly number[] = [0, 1, 2, ...Array.from({ length: 20 }, (_, i) => 1400 + 10 * i)];

const hash = (c: string): string => c.repeat(64);
/** The build the scripted franchise is played under. 64-character hashes, as the app's sha256 hex. */
export const BUILD_A: FranchiseBuild = { dataHash: hash("a"), franchiseDataHash: hash("b"), codeHash: hash("c") };
/** Builds that differ from A in exactly one hash. */
export const OTHER_BUILDS: Readonly<Record<keyof FranchiseBuild, FranchiseBuild>> = {
  dataHash: { ...BUILD_A, dataHash: hash("d") },
  franchiseDataHash: { ...BUILD_A, franchiseDataHash: hash("e") },
  codeHash: { ...BUILD_A, codeHash: hash("f") },
};

/** The bot that plays the first part of the user's game, and the one that plays the rest (different, so a restart from kickoff plays a different game). */
export const FIRST_BOT = 11;
export const REST_BOT = 12;

/** The load path: JSON text, the schema, then restoreFranchise. Throws on a refusal. */
export function load(state: FranchiseState, data: FranchiseData, build: FranchiseBuild): FranchiseLoad {
  const parsed = parseFranchiseSave(JSON.parse(JSON.stringify(state)));
  if (!parsed.ok) throw new Error(`save refused: ${parsed.reason} ${parsed.message}`);
  return value(restoreFranchise(parsed.state, data, build));
}

/** The first week from 3 on in which the user's team plays (his team may have a bye). */
export function userWeek(state: FranchiseState, user: TeamId = state.settings.userTeam): number {
  for (let w = 3; w <= 9; w++) if (state.season.schedule.some((g) => g.week === w && (g.home === user || g.away === user))) return w;
  throw new Error("no user game in weeks 3 to 9");
}

/** A trade the partner accepts, found the way a user would: offer his best at a position for their last there, team by team. */
export function acceptedOffer(state: FranchiseState, data: FranchiseData): TradeOffer {
  const user = state.settings.userTeam;
  const mine = value(teamSummary(state, data, user));
  for (const t of state.teams) {
    if (t.id === user) continue;
    const theirs = value(teamSummary(state, data, t.id));
    for (const p of POSITIONS) {
      const give = mine.positions[p].players[0];
      const get = theirs.positions[p].players[theirs.positions[p].players.length - 1];
      if (give === undefined || get === undefined) continue;
      const offer: TradeOffer = { partner: t.id, give: [give.id], get: [get.id] };
      if (evaluateTrade(state, data, offer).answer.code === "accepted") return offer;
    }
  }
  throw new Error("no accepted offer found");
}

/** Plays the user's game in the session for `answers` answers (or to the end), from `from` or from kickoff. */
function playFor(setup: Parameters<typeof startSession>[0], kit: Parameters<typeof startSession>[1], side: Parameters<typeof startSession>[2], bot: number, answers: number, from?: Session): Session {
  if (answers === Infinity) return playSession(setup, kit, side, scriptedBot(bot), from).session;
  let s = from ?? startSession(setup, kit, side);
  const b = scriptedBot(bot);
  for (let i = 0; i < answers && s.request !== null; i++) {
    const r = answerSession(s, setup, kit, { seq: s.request.seq, path: b(s.request) });
    if (!r.ok) throw new Error(r.error.message);
    s = r.session;
  }
  return s;
}

/** Starts the user's game and plays its first answers, keeping the log in the state (a game in progress). */
export function startUserGamePartly(state: FranchiseState, data: FranchiseData, build: FranchiseBuild): FranchiseState {
  const begun = value(beginUserGame(state, data, build));
  const s = playFor(begun.game.setup, begun.game.kit, begun.game.side, FIRST_BOT, H_PARTIAL_ANSWERS);
  if (s.request === null) throw new Error("the game ended before it could be saved in progress");
  return value(recordUserGameLog(begun.state, s.inputs));
}

/** Resumes (or starts) the user's game from the state's log, plays it out and hands it in. */
export function finishUserGame(state: FranchiseState, data: FranchiseData, build: FranchiseBuild): FranchiseState {
  const begun = value(beginUserGame(state, data, build));
  const { setup, kit, side } = begun.game;
  const from = begun.log.length === 0 ? undefined : replaySession(setup, kit, side, begun.log);
  const done = playFor(setup, kit, side, REST_BOT, Infinity, from);
  return value(completeCurrentUserGame(begun.state, data, sessionRecord(done, setup, kit)));
}

export interface Step {
  readonly name: string;
  readonly run: (s: FranchiseState, data: FranchiseData, build: FranchiseBuild) => FranchiseState;
}

/** The scripted franchise after creation. The state after step i is a checkpoint; the names say which H1 phase it is. */
export function steps(): Step[] {
  return [
    {
      name: "targets marked, before pick 1",
      run: (s, data) => {
        // The best three on the board (likely taken before the user's slot 7) and two from near the bottom (left by pick 400).
        const board = draftView(s, data).available;
        let t = s;
        for (const i of H_TARGET_INDEXES) t = value(setTarget(t, (board[i] as { id: string }).id, true));
        return t;
      },
    },
    { name: "mid-draft with targets (auto-draft on, 400 picks)", run: (s, data) => value(runDraft(value(setAutoDraft(s, true)), data, { maxPicks: 400 })).state },
    { name: "draft done, week 1 open", run: (s, data) => value(runDraft(s, data, {})).state },
    { name: "between weeks", run: (s, data) => value(simFranchiseTo(s, data, userWeek(s))).state },
    { name: "between weeks, after a trade", run: (s, data) => proposeTrade(s, data, acceptedOffer(s, data)).state },
    {
      name: "mid-week (one game final)",
      run: (s, data) => {
        const user = s.settings.userTeam;
        const week = userWeek(s);
        const other = s.season.schedule.find((g) => g.week === week && g.home !== user && g.away !== user);
        return value(simFranchiseGame(s, data, (other as { id: string }).id)).state;
      },
    },
    { name: "user game in progress", run: (s, data, build) => startUserGamePartly(s, data, build) },
    { name: "user game handed in, week still open", run: (s, data, build) => finishUserGame(s, data, build) },
    { name: "rest of the week", run: (s, data) => value(simFranchiseWeek(s, data, { includeUser: false })).state },
    { name: "playoffs, round 1 open", run: (s, data) => value(simFranchiseTo(s, data, data.schedule.weeks + 1)).state },
    { name: "playoffs, round 2 open", run: (s, data) => value(simFranchiseWeek(s, data, { includeUser: true })).state },
    { name: "complete", run: (s, data) => value(simFranchiseTo(s, data, data.schedule.weeks + titleRoundOf(data) + 1)).state },
  ];
}

/** The title game's round: after the conference rounds in playoffs.json (spec, Playoffs (F)). */
export const titleRoundOf = (data: FranchiseData): number => data.playoffs.rounds.length + 1;

export function createH(data: FranchiseData, build: FranchiseBuild = BUILD_A): FranchiseState {
  return value(createFranchiseSave(data, { seed: H_SEED, userTeam: H_USER, draftSlot: H_SLOT, standouts: true, closeCalls: false }, build));
}

/** The unsaved run: the state after creation and after every step. */
export function referenceRun(data: FranchiseData, build: FranchiseBuild = BUILD_A): FranchiseState[] {
  const out = [createH(data, build)];
  for (const st of steps()) out.push(st.run(out[out.length - 1] as FranchiseState, data, build));
  return out;
}

/** The title game's winner, from the stored results. */
export function champion(state: FranchiseState): TeamId | null {
  const title = state.season.playoffs.games.reduce<{ round: number; id: string } | null>((m, g) => (m === null || g.round > m.round ? g : m), null);
  const r = title === null ? undefined : state.season.playoffs.results.find((x) => x.gameId === title.id);
  if (r === undefined || state.phase !== "complete") return null;
  return r.score.home > r.score.away ? r.home : r.away;
}

/** Every plain object in a JSON value, with its path (array indices kept). */
export function objectsIn(v: unknown, path: (string | number)[] = []): { path: (string | number)[]; obj: Record<string, unknown> }[] {
  if (Array.isArray(v)) return v.flatMap((x, i) => objectsIn(x, [...path, i]));
  if (typeof v !== "object" || v === null) return [];
  const obj = v as Record<string, unknown>;
  return [{ path, obj }, ...Object.entries(obj).flatMap(([k, x]) => objectsIn(x, [...path, k]))];
}

/** One object per shape path (indices folded to "[]"), the first met. */
export function oneObjectPerShape(v: unknown): { path: (string | number)[]; shape: string }[] {
  const seen = new Map<string, (string | number)[]>();
  for (const { path } of objectsIn(v)) {
    const shape = path.map((p) => (typeof p === "number" ? "[]" : p)).join(".");
    // Record keys (team ids, player ids) are data, not shape: fold them too.
    const folded = shape.replace(/\b(T\d\d|P\d{4})\b/g, "<id>");
    if (!seen.has(folded)) seen.set(folded, path);
  }
  return [...seen].map(([shape, path]) => ({ shape, path }));
}

export function at(v: unknown, path: readonly (string | number)[]): unknown {
  return path.reduce<unknown>((x, k) => (x as Record<string | number, unknown>)[k], v);
}
