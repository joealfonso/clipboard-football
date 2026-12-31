// C14 of docs/specs/m2-ai-coach-clock.md and the load of data/game/clock-sense.json, from the spec.
// "Before the change" is a build without the file in its data hash and with other sim code, its games
// played with the average coach (what C15 shows the old games were). Saves are written and read back
// through the worker's Session and FranchiseSession, as JSON.

import { createHash } from "node:crypto";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FranchiseBuild, FranchiseData, FranchiseState } from "@clipboard-football/shared";
import { loadFranchise, franchiseFiles } from "../../../scripts/franchise/data";
import { loadGameData } from "../../../scripts/game/data";
import { parseFranchiseData } from "../../shared/src/franchise-schema";
import { simCodeHash } from "../vite.config";
import { DataError, FILES, loadData, type Loaded } from "../src/engine/data";
import { FranchiseSession } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import { Session, prepare } from "../src/engine/session";
import { prepared, scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000 });

const REPO = join(import.meta.dirname, "../../..");
const FILE = "data/game/clock-sense.json";
const realFile = readFileSync(join(REPO, FILE), "utf8");

/** fetch over the repo's files, clock-sense.json served as `body` (null: a 404). */
function serve(body?: string | null): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input).split("?")[0] as string;
    const path = url.slice(url.lastIndexOf("/data/") + 1);
    if (path === FILE && body !== undefined) return body === null ? new Response("no", { status: 404 }) : new Response(body);
    return new Response(new Uint8Array(readFileSync(join(REPO, path))));
  }) as typeof fetch;
}
function load(body?: string | null): Promise<Loaded> {
  vi.stubGlobal("fetch", serve(body));
  return loadData(() => {});
}
afterEach(() => vi.unstubAllGlobals());

/** The data hash as the app made it before the file existed: every other file, in the same order. */
function hashWithoutClockSense(): string {
  const sha = (b: string | Buffer): string => createHash("sha256").update(b).digest("hex");
  return sha(FILES.filter(([f]) => f !== FILE).map(([f]) => `${f}:${sha(readFileSync(join(REPO, f)))}\n`).join(""));
}

describe("C14: a half-played quick game from before the change", () => {
  it("is reported older by resume and the menu's peek, for the data hash, the code hash and both", async () => {
    const now = await load();
    const oldData = hashWithoutClockSense();
    expect(oldData).not.toBe(now.dataHash);
    // The code hash moves with the layer's own source.
    const copy = mkdtempSync(join(tmpdir(), "clock-code-"));
    for (const d of ["packages/sim/src", "packages/shared/src"]) cpSync(join(REPO, d), join(copy, d), { recursive: true });
    const newCode = simCodeHash(copy);
    expect(newCode).toBe(simCodeHash(REPO));
    appendFileSync(join(copy, "packages/sim/src/loop/clock-sense.ts"), "\n// changed\n");
    const oldCode = simCodeHash(copy);
    rmSync(copy, { recursive: true, force: true });
    expect(oldCode).not.toBe(newCode);

    const base = prepared();
    const run = (dataHash: string, codeHash: string, clockSense: typeof base.clockSense) => {
      const sent: FromWorker[] = [];
      const session = new Session(prepare(base.data, clockSense, dataHash, codeHash), (m) => sent.push(structuredClone(m)));
      return { sent, send: (m: ToWorker): FromWorker => (session.handle(m), sent.at(-1) as FromWorker) };
    };
    for (const [dataHash, codeHash] of [[oldData, newCode], [now.dataHash, oldCode], [oldData, oldCode]] as const) {
      const before = run(dataHash, codeHash, "off");
      let step = before.send({ t: "newGame", leagueSeed: 2026, seed: 5, human: "home" });
      for (let i = 0; i < 6; i++) {
        if (step.t !== "step" || step.request === null) throw new Error(step.t);
        step = before.send({ t: "answer", answer: scriptedAnswer(step.request, 0) });
      }
      if (step.t !== "step" || step.save === undefined) throw new Error(step.t);
      const save: unknown = JSON.parse(JSON.stringify(step.save));
      const after = run(now.dataHash, newCode, now.clockSense);
      expect(after.send({ t: "peekSave", save } as ToWorker)).toEqual({ t: "savePeek", peek: null });
      expect(after.send({ t: "resume", save } as ToWorker)).toEqual({ t: "saveError", reason: "older" });
      expect(after.sent.filter((m) => m.t === "step")).toEqual([]);
      // The same save does resume under the build that wrote it, so it was a good one.
      expect(run(dataHash, codeHash, "off").send({ t: "resume", save } as ToWorker)).toMatchObject({ t: "step", resumed: true });
    }
  });
});

describe("C14: a franchise from before the change", () => {
  const on = loadFranchise();
  const off: FranchiseData = { ...on, clockSense: "off" };
  const oldBuild: FranchiseBuild = { dataHash: "old-data", franchiseDataHash: "f", codeHash: "old-code" };
  const newBuild: FranchiseBuild = { dataHash: "new-data", franchiseDataHash: "f", codeHash: "new-code" };

  function worker(data: FranchiseData, build: FranchiseBuild) {
    const sent: FromWorker[] = [];
    const fs = new FranchiseSession({ ok: true, data, build }, (m) => sent.push(structuredClone(m)));
    return <O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O): Extract<FranchiseReply, { op: O }> => {
      fs.handle(req);
      const m = sent.at(-1);
      if (m?.t !== "franchise" || m.res.op !== op) throw new Error(`${req.op}: ${JSON.stringify(m).slice(0, 300)}`);
      return m.res as Extract<FranchiseReply, { op: O }>;
    };
  }
  const json = (s: FranchiseState): FranchiseState => JSON.parse(JSON.stringify(s)) as FranchiseState;

  it("between games opens with rosters, results and standings unchanged and plays on; half-played restarts from kickoff", () => {
    const old = worker(off, oldBuild);
    old({ op: "create", seed: 11, userTeam: "T04", draftSlot: 3, standouts: true, closeCalls: true }, "opened");
    old({ op: "setAutoDraft", on: true }, "draft");
    old({ op: "runDraft", through: "end" }, "draft");
    old({ op: "simWeek", includeUser: true }, "sim");
    old({ op: "simWeek", includeUser: true }, "sim");
    const between = json(old({ op: "save" }, "saved").save);
    const standingsBefore = old({ op: "standings" }, "standings").standings;
    let res = old({ op: "startUserGame" }, "userGame");
    for (let i = 0; i < 8; i++) {
      if (res.request === null) throw new Error("ended early");
      res = old({ op: "answerUserGame", answer: scriptedAnswer(res.request, 0) }, "userGame");
    }
    const half = json(old({ op: "save" }, "saved").save);
    expect(half.userGameInProgress?.log).toHaveLength(8);

    const opened = worker(on, newBuild);
    expect(opened({ op: "load", save: json(between) }, "opened")).toMatchObject({ userGame: "none", warnings: [] });
    const saved = opened({ op: "save" }, "saved").save;
    expect(saved.rosters).toEqual(between.rosters);
    expect(saved.players).toEqual(between.players);
    expect(saved.numbers).toEqual(between.numbers);
    expect(saved.season.results).toEqual(between.season.results);
    expect(saved.season.schedule).toEqual(between.season.schedule);
    expect(opened({ op: "standings" }, "standings").standings).toEqual(standingsBefore);
    const next = opened({ op: "simWeek", includeUser: true }, "sim");
    expect(next.failed).toBeNull();
    expect(next.played.length).toBeGreaterThan(0);
    expect(next.view.results).toHaveLength(between.season.results.length + next.played.length);

    const resumed = worker(on, newBuild);
    expect(resumed({ op: "load", save: json(half) }, "opened")).toMatchObject({ userGame: "restarted", warnings: [] });
    expect(resumed({ op: "save" }, "saved").save.userGameInProgress?.log).toEqual([]);
    const start = resumed({ op: "startUserGame" }, "userGame");
    expect(start.resumed).toBe(false);
    // The same opening as the game never started: nothing of the old log is in it.
    const fresh = worker(on, newBuild);
    fresh({ op: "load", save: json(between) }, "opened");
    const kickoff = fresh({ op: "startUserGame" }, "userGame");
    expect({ events: start.events, request: start.request, state: start.state }).toEqual({ events: kickoff.events, request: kickoff.request, state: kickoff.state });
    expect(start.request?.seq).toBe(res.request === null ? 0 : 1);
  });
});

describe("data/game/clock-sense.json: a bad file fails the load", () => {
  const good = JSON.parse(realFile) as { rules: Record<string, { note: string; state: Record<string, unknown> }> } & Record<string, unknown>;
  const edit = (f: (v: typeof good) => void): string => {
    const v = structuredClone(good);
    f(v);
    return JSON.stringify(v);
  };
  const bad: [string, string | null][] = [
    ["missing", null],
    ["empty", ""],
    ["truncated", realFile.slice(0, 200)],
    ["an HTML page", "<!doctype html><title>x</title>"],
    ["null", "null"],
    ["no rules", edit((v) => void Object.assign(v, { rules: {} }))],
    ["another version", edit((v) => void (v["schemaVersion"] = 2))],
    ["an unknown rule", edit((v) => void (v.rules["R9"] = v.rules["R1"] as never))],
  ];
  for (const [id, r] of Object.entries(good.rules)) {
    for (const field of Object.keys(r.state)) {
      bad.push([`${id} without ${field}`, edit((v) => void delete v.rules[id]?.state[field])]);
      bad.push([`${id} ${field} of the wrong type`, edit((v) => void ((v.rules[id] as { state: Record<string, unknown> }).state[field] = "x"))]);
    }
  }

  it("in the app: a DataError naming the file, for every kind of damage", async () => {
    for (const [name, body] of bad) {
      const error = await load(body).then(() => "loaded", (e: unknown) => e);
      expect(error, name).toBeInstanceOf(DataError);
      expect((error as DataError).file, name).toBe(FILE);
    }
  });

  it("in the worker: dataError, never ready", async () => {
    for (const body of [null, "{"]) {
      vi.resetModules();
      const posted: FromWorker[] = [];
      const scope: { postMessage(m: FromWorker): void; onmessage: ((e: { data: unknown }) => void) | null } = { postMessage: (m) => void posted.push(m), onmessage: null };
      vi.stubGlobal("self", scope);
      vi.stubGlobal("__SIM_CODE_HASH__", "c".repeat(64));
      vi.stubGlobal("fetch", serve(body));
      await import("../src/engine/worker");
      scope.onmessage?.({ data: { t: "init" } });
      await vi.waitUntil(() => posted.some((m) => m.t === "ready" || m.t === "dataError"), { timeout: 60_000 });
      expect(posted.filter((m) => m.t === "ready")).toEqual([]);
      expect(posted.find((m) => m.t === "dataError")).toMatchObject({ file: FILE });
    }
  });

  it("in the franchise parser the scripts use: no file, or the string that means off, is refused", () => {
    const game = loadGameData();
    for (const clockSense of [undefined, null, "off", {}]) {
      expect(() => parseFranchiseData({ ...franchiseFiles(), clockSense }, game), String(clockSense)).toThrow();
    }
    expect(parseFranchiseData(franchiseFiles(), game).clockSense).toEqual(good);
  });
});
