/// <reference lib="dom" />
/// <reference types="vite/client" />
// The sim worker itself (engine/worker.ts) run in Node: `self` and `fetch` stood in for the browser's,
// the repo's data files behind the `?url` imports, every message cloned as postMessage clones it. One
// worker per test file, since the module keeps its state. The engine's session is read from the worker's
// own Session and FranchiseSession, so a test can look at the generator and the record behind the messages.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { vi } from "vitest";
import type { FranchiseState, Recommendation } from "@clipboard-football/shared";
import { sessionRecord, type GameKit, type GameSetup, type Session as EngineSession } from "@clipboard-football/sim";
import { FranchiseSession } from "../src/engine/franchise";
import { isFromWorker, isToWorker } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import { Session } from "../src/engine/session";
import type { DecisionAnswer, DecisionRequest, Team } from "../src/engine/types";
import { scriptedAnswer } from "./support";

const REPO = join(import.meta.dirname, "../../..");

/** fetch for the `?url` imports: the repo file the URL names, with `patch` replacing a file's text. */
export function repoFetch(patch: Readonly<Record<string, string>> = {}): typeof fetch {
  return ((input: RequestInfo | URL) => {
    const url = String(input).split("?")[0] as string;
    const file = url.slice(url.lastIndexOf("/data/") + 1);
    return Promise.resolve(new Response(patch[file] ?? new Uint8Array(readFileSync(join(REPO, file)))));
  }) as typeof fetch;
}

export interface Held {
  readonly session: EngineSession;
  readonly setup: GameSetup;
  readonly kit: GameKit;
}

export interface TestWorker {
  /** Sends one message and returns what the worker posted for it. */
  send(m: ToWorker): FromWorker[];
  /** One franchise request and its reply. */
  franchise(req: FranchiseRequest): FranchiseReply;
  /** One `recommend`: its reply's advice. Throws unless exactly one reply came, with the seq asked. */
  recommend(seq: number): Recommendation | null;
  /** The game the worker holds now, as the engine keeps it. */
  quick(): Held | null;
  franchiseGame(): Held | null;
}

/** Starts the worker and waits for its data. `before` is sent ahead of `init`; the replies to it are in `early`. */
export async function startWorker(before: readonly ToWorker[] = []): Promise<TestWorker & { readonly early: readonly FromWorker[] }> {
  const posted: FromWorker[] = [];
  const held: { quick: Session | null; franchise: FranchiseSession | null } = { quick: null, franchise: null };
  const handleQuick = Session.prototype.handle;
  Session.prototype.handle = function (m) {
    Object.assign(held, { quick: this });
    handleQuick.call(this, m);
  };
  const handleFranchise = FranchiseSession.prototype.handle;
  FranchiseSession.prototype.handle = function (req, id) {
    Object.assign(held, { franchise: this });
    handleFranchise.call(this, req, id);
  };
  const scope: { postMessage(m: FromWorker): void; onmessage: ((e: { data: unknown }) => void) | null } = { postMessage: (m) => void posted.push(structuredClone(m)), onmessage: null };
  vi.stubGlobal("self", scope);
  vi.stubGlobal("__SIM_CODE_HASH__", "c".repeat(64));
  vi.stubGlobal("fetch", repoFetch());
  await import("../src/engine/worker");
  const deliver = (m: ToWorker): void => {
    if (!isToWorker(m)) throw new Error(`the worker would drop ${JSON.stringify(m)}`);
    scope.onmessage?.({ data: structuredClone(m) });
  };
  for (const m of before) deliver(m);
  deliver({ t: "init" });
  await vi.waitUntil(() => posted.some((m) => m.t === "ready" || m.t === "dataError"), { timeout: 60_000 });
  const early = posted.splice(0);

  const send = (m: ToWorker): FromWorker[] => {
    deliver(m);
    const out = posted.splice(0);
    for (const x of out) if (!isFromWorker(x)) throw new Error(`the UI would refuse ${JSON.stringify(x).slice(0, 300)}`);
    return out;
  };
  return {
    early,
    send,
    franchise(req) {
      const [m, ...rest] = send({ t: "franchise", req });
      if (m?.t !== "franchise" || rest.length > 0) throw new Error(`${req.op} was answered with ${JSON.stringify([m, ...rest]).slice(0, 300)}`);
      return m.res;
    },
    recommend(seq) {
      const [m, ...rest] = send({ t: "recommend", seq });
      if (m?.t !== "recommendation" || rest.length > 0 || m.seq !== seq) throw new Error(`recommend ${seq} was answered with ${JSON.stringify([m, ...rest]).slice(0, 300)}`);
      return m.recommendation;
    },
    quick() {
      const s = held.quick as unknown as { game: { session: EngineSession; setup: GameSetup } | null; p: { kit: GameKit } } | null;
      return s === null || s.game === null ? null : { session: s.game.session, setup: s.game.setup, kit: s.p.kit };
    },
    franchiseGame() {
      const s = held.franchise as unknown as { game: { session: EngineSession; cur: { setup: GameSetup; kit: GameKit } } | null } | null;
      return s === null || s.game === null ? null : { session: s.game.session, setup: s.game.cur.setup, kit: s.game.cur.kit };
    },
  };
}

export interface Run {
  readonly log: readonly DecisionAnswer[];
  /** The game's record, as JSON. Quick play only: a franchise hands its record in with the last answer. */
  readonly record: string;
  /** Everything the worker sent but recommendations, hashed. */
  readonly stream: string;
  readonly asked: number;
  readonly advised: number;
}

interface Turn {
  readonly sent: readonly FromWorker[];
  readonly request: DecisionRequest | null;
}

/** Plays from `turn` to the end. With `log` null the scripted human answers, else the log. `advise` asks for advice before every answer and holds the engine's session to staying as it was. */
function playOut(w: TestWorker, first: Turn, next: (a: DecisionAnswer) => Turn, held: () => Held | null, log: readonly DecisionAnswer[] | null, salt: number, advise: boolean): Omit<Run, "record"> {
  const stream = createHash("sha256");
  const used: DecisionAnswer[] = [];
  let [asked, advised] = [0, 0];
  let turn = first;
  for (;;) {
    stream.update(JSON.stringify(turn.sent));
    const { request } = turn;
    if (request === null) return { log: used, stream: stream.digest("hex"), asked, advised };
    if (advise) {
      const { session } = held() as Held;
      const rng = JSON.stringify(session.rng);
      const seat = JSON.stringify([session.seat, session.pending, session.seq]);
      if (w.recommend(request.seq) !== null) advised++;
      asked++;
      const after = (held() as Held).session;
      if (after !== session || JSON.stringify(after.rng) !== rng || JSON.stringify([after.seat, after.pending, after.seq]) !== seat) throw new Error(`recommend ${request.seq} moved the session`);
    }
    const answer = log === null ? scriptedAnswer(request, salt) : log[used.length];
    if (answer === undefined) throw new Error("the log ran out");
    used.push(answer);
    turn = next(answer);
  }
}

/** One quick game through the worker. */
export function playQuick(w: TestWorker, seed: number, human: Team, log: readonly DecisionAnswer[] | null, advise: boolean): Run {
  const turn = (sent: FromWorker[]): Turn => {
    const step = sent[0];
    if (step?.t !== "step") throw new Error(`expected a step: ${JSON.stringify(sent).slice(0, 300)}`);
    return { sent, request: step.request };
  };
  const run = playOut(w, turn(w.send({ t: "newGame", leagueSeed: 2026, seed, human })), (answer) => turn(w.send({ t: "answer", answer })), () => w.quick(), log, seed, advise);
  const end = w.quick() as Held;
  return { ...run, record: JSON.stringify(sessionRecord(end.session, end.setup, end.kit)) };
}

/** The user's open franchise game through the worker, to its end. The record it handed in is in the saved state. */
export function playFranchise(w: TestWorker, log: readonly DecisionAnswer[] | null, salt: number, advise: boolean): Run {
  const turn = (sent: FromWorker[]): Turn => {
    const m = sent[0];
    if (m?.t !== "franchise" || m.res.op !== "userGame") throw new Error(`expected the user's game: ${JSON.stringify(sent).slice(0, 300)}`);
    return { sent, request: m.res.request };
  };
  const run = playOut(w, turn(w.send({ t: "franchise", req: { op: "startUserGame" } })), (answer) => turn(w.send({ t: "franchise", req: { op: "answerUserGame", answer } })), () => w.franchiseGame(), log, salt, advise);
  return { ...run, record: JSON.stringify(savedFranchise(w)) };
}

export function savedFranchise(w: TestWorker): FranchiseState {
  const r = w.franchise({ op: "save" });
  if (r.op !== "saved") throw new Error(`save was answered with ${r.op}`);
  return r.save;
}

/** A franchise with its draft done, in week 1. */
export function openFranchise(w: TestWorker, seed: number): FranchiseState {
  const teams = w.franchise({ op: "teams", seed });
  if (teams.op !== "teams") throw new Error(teams.op);
  const made = w.franchise({ op: "create", seed, userTeam: (teams.teams[0] as (typeof teams.teams)[number]).id, draftSlot: 1, standouts: true, closeCalls: true });
  if (made.op !== "opened") throw new Error(JSON.stringify(made));
  w.franchise({ op: "setAutoDraft", on: true });
  w.franchise({ op: "runDraft", through: "end" });
  return savedFranchise(w);
}
