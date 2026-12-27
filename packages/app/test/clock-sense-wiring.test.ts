// AI coach clock sense in the game (docs/specs/m2-ai-coach-clock.md, C13 and C14, and the load of
// data/game/clock-sense.json): both teams of every quick-play and franchise game carry the layer,
// the app won't start without its file, and a save from before the file changed doesn't resume.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FranchiseBuild, Situation } from "@clipboard-football/shared";
import { createFranchiseSave, runDraft, setAutoDraft } from "@clipboard-football/sim";
import { gameSetup } from "../../sim/src/franchise/games";
import { averageCoachFor } from "../../sim/src/loop/league";
import type { GameSetup } from "../../sim/src/loop/play";
import { Rng } from "../../sim/src/rng";
import { loadFranchise, withoutClockSense } from "../../../scripts/franchise/data";
import { DataError, loadData } from "../src/engine/data";
import { FranchiseSession } from "../src/engine/franchise";
import { PLAY_CLOSE_CALLS, PLAY_COACH_STYLES, PLAY_STANDOUTS } from "../src/engine/playSettings";
import type { FromWorker } from "../src/engine/protocol";
import { checkSave, matchupOf, SAVE_SCHEMA_VERSION } from "../src/engine/session";
import { prepared } from "./support";

vi.setConfig({ testTimeout: 120_000 });

const REPO = join(import.meta.dirname, "../../..");
const FILE = "data/game/clock-sense.json";

/** loadData over the repo's files, with clock-sense.json served as `body` (null: missing). */
function load(body?: string | null): ReturnType<typeof loadData> {
  vi.stubGlobal("fetch", (async (input: RequestInfo | URL) => {
    const url = String(input).split("?")[0] as string;
    const path = url.slice(url.lastIndexOf("/data/") + 1);
    if (path === FILE && body !== undefined) return body === null ? new Response("not found", { status: 404 }) : new Response(body);
    return new Response(new Uint8Array(readFileSync(join(REPO, path))));
  }) as typeof fetch);
  return loadData(() => {});
}
afterEach(() => vi.unstubAllGlobals());

/** Rule R1's state: 4th quarter, tied, 4 seconds left, 3rd down at the 20. The average coach mostly runs a play. */
const lastKick: Situation = { phase: "scrimmage", down: 3, yardsToGo: 5, yardLine100: 20, scoreDiff: 0, quarter: 4, secondsLeftInHalf: 4, secondsLeftInGame: 4, offenseTimeouts: 1, defenseTimeouts: 1, clockRunning: 1, otBothPossessed: 0 };
const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);
const alwaysKicks = (coach: GameSetup["home"]["coach"]): boolean => SEEDS.every((s) => coach.offenseCall(lastKick, Rng.fromSeed(s), { clockRunning: true }).call === "fieldGoal");
const layered = (g: GameSetup): boolean[] => [alwaysKicks(g.home.coach), alwaysKicks(g.away.coach)];

describe("C13: both teams carry the layer", () => {
  it("in quick play, regular season and postseason; the average coach alone does not", () => {
    expect(alwaysKicks(averageCoachFor(prepared().data))).toBe(false);
    expect(layered(matchupOf(prepared(), 2026, 1))).toEqual([true, true]);
    expect(layered(matchupOf(prepared(), 2026, 1, "postseason"))).toEqual([true, true]);
    expect(layered(matchupOf({ ...prepared(), clockSense: "off" }, 2026, 1))).toEqual([false, false]);
  });

  it("in a franchise's games, regular season and playoffs, the user's team included; off and on don't share a coach", () => {
    const data = loadFranchise();
    const made = createFranchiseSave(data, { seed: 3, userTeam: "T00" }, { dataHash: "d", franchiseDataHash: "f", codeHash: "c" });
    if (!made.ok) throw new Error(JSON.stringify(made.error));
    const game = { id: "g", home: "T00", away: "T01" };
    for (const type of ["regularSeason", "postseason"] as const) {
      expect(layered(gameSetup(made.value, data, game, type))).toEqual([true, true]);
      expect(layered(gameSetup(made.value, withoutClockSense(data), game, type))).toEqual([false, false]);
      expect(layered(gameSetup(made.value, data, game, type))).toEqual([true, true]);
    }
  });
});

describe("data/game/clock-sense.json is required data", () => {
  it("loads into quick play and the franchise", async () => {
    const l = await load();
    expect(Object.keys(l.clockSense.rules)).toEqual(["R1", "R2", "R3", "R4", "R5"]);
    expect(l.franchise.ok && l.franchise.data.clockSense).toEqual(l.clockSense);
    // The records' own hashes list the calibrated data, the same as the command line's.
    expect(Object.keys(l.data.dataHashes)).not.toContain(FILE);
  });

  it("missing, unreadable or with a rule gone, the load fails and names the file", async () => {
    const all = (JSON.parse(readFileSync(join(REPO, FILE), "utf8")) as { rules: Record<string, unknown> }).rules;
    const rules = Object.fromEntries(Object.entries(all).filter(([id]) => id !== "R3"));
    for (const body of [null, "{", "{}", JSON.stringify({ rules }), JSON.stringify("off")]) {
      const error = await load(body).then(() => null, (e: unknown) => e);
      expect(error, String(body)).toBeInstanceOf(DataError);
      expect(JSON.stringify([(error as DataError).message, error])).toContain(FILE);
    }
  });
});

describe("C14: a game saved under other clock rules", () => {
  it("changes the data hash, so a half-played quick game reads as older", async () => {
    const now = await load();
    const other = await load(`${readFileSync(join(REPO, FILE), "utf8")}\n`);
    expect(other.dataHash).not.toBe(now.dataHash);
    const save = { schemaVersion: SAVE_SCHEMA_VERSION, dataHash: other.dataHash, codeHash: "c", standouts: PLAY_STANDOUTS, closeCalls: PLAY_CLOSE_CALLS, coachStyles: PLAY_COACH_STYLES, leagueSeed: 2026, seed: 1, human: "home", gameType: "regularSeason", log: [] };
    expect(checkSave(save, now.dataHash, "c")).toEqual({ ok: false, reason: "older" });
    expect(checkSave({ ...save, dataHash: now.dataHash }, now.dataHash, "c")).toMatchObject({ ok: true });
  });

  it("a half-played franchise game starts again from kickoff; the same franchise between games just opens", () => {
    const data = loadFranchise();
    const build = (dataHash: string): FranchiseBuild => ({ dataHash, franchiseDataHash: "f", codeHash: "c" });
    const worker = (dataHash: string) => {
      const sent: FromWorker[] = [];
      const fs = new FranchiseSession({ ok: true, data, build: build(dataHash) }, (m) => sent.push(m));
      return (save: unknown) => {
        fs.handle({ t: "franchise", id: 1, op: "load", save } as never);
        const m = sent.at(-1);
        return m?.t === "franchise" ? m.res : m;
      };
    };
    const made = createFranchiseSave(data, { seed: 3, userTeam: "T00" }, build("before"));
    const auto = made.ok ? setAutoDraft(made.value, true) : made;
    const run = auto.ok ? runDraft(auto.value, data, { through: "end" }) : auto;
    if (!run.ok) throw new Error(JSON.stringify(run.error));
    const between = run.value.state;
    const game = between.season.schedule.find((g) => g.week === 1 && [g.home, g.away].includes("T00"));
    const half = { ...between, userGameInProgress: { gameId: game?.id as string, log: [{ seq: 1, path: ["defer"] }], build: build("before") } };
    expect(worker("after")(between)).toMatchObject({ op: "opened", userGame: "none", warnings: [] });
    expect(worker("after")(half)).toMatchObject({ op: "opened", userGame: "restarted", warnings: [] });
    expect(worker("before")(half)).toMatchObject({ op: "opened", userGame: "kept" });
  });
});
