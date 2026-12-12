// Data hashes in a fixed key order (docs/DECISIONS.md, Joseph 2026-12-12), written from the decision,
// not the code: a game record's digest must not depend on the order the data files were loaded in,
// so the app (engine/data.ts, FILES, run here with `fetch` reading the repo's files) and the CLI,
// soak and tests (scripts/game/data.ts, ALL_FILES) give the same digests for the same seed and
// settings, with outcomes and hash values unchanged.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState, GameData } from "@clipboard-football/shared";
import { ALL_FILES, loadGameData } from "../../../scripts/game/data";
import { loadFranchise } from "../../../scripts/franchise/data";
import { createFranchise, recordDigest, runDraft, setAutoDraft, simFranchiseWeek } from "../../sim/src/franchise/index";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../sim/src/loop/league";
import { playGame, prepareGame } from "../../sim/src/loop/play";
import { Rng } from "../../sim/src/rng";
import { FILES, loadData } from "../src/engine/data";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

const REPO = join(import.meta.dirname, "../../..");

/** fetch for the `?url` imports: the repo file the URL names. */
const repoFetch = (async (input: RequestInfo | URL) => {
  const url = String(input).split("?")[0] as string;
  const at = url.lastIndexOf("/data/");
  if (at < 0) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(readFileSync(join(REPO, url.slice(at + 1)))));
}) as typeof fetch;

/** The app's loader over its own FILES list, optionally permuted in place for the call and restored after. */
async function appLoad(order?: (files: (readonly [string, string])[]) => (readonly [string, string])[]): Promise<Awaited<ReturnType<typeof loadData>>> {
  const files = FILES as (readonly [string, string])[];
  const original = [...files];
  if (order !== undefined) files.splice(0, files.length, ...order([...original]));
  vi.stubGlobal("fetch", repoFetch);
  try {
    return await loadData(() => {});
  } finally {
    vi.unstubAllGlobals();
    files.splice(0, files.length, ...original);
  }
}

/** A seeded Fisher-Yates shuffle. */
function shuffled<T>(xs: readonly T[], seed: number): T[] {
  const rng = Rng.fromSeed(seed);
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng.nextFloat() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

function quickDigest(data: GameData, seed: number, leagueSeed = 2026): string {
  const { teams } = leagueFromSeed(data, leagueSeed);
  const coach = averageCoachFor(data);
  return recordDigest(playGame(setupGame(teams, leagueSeed, seed, () => coach), prepareGame(data), Rng.fromSeed(seed)));
}

/** A franchise drafted (auto-draft for the user's team) and its first week played, the user's game included. */
function draftAndWeek(data: FranchiseData, seed: number, standouts: boolean, closeCalls: boolean): FranchiseState {
  const made = createFranchise(data, { seed, userTeam: "T00", standouts, closeCalls });
  if (!made.ok) throw new Error(JSON.stringify(made.error));
  const auto = setAutoDraft(made.value, true);
  if (!auto.ok) throw new Error(JSON.stringify(auto.error));
  const drafted = runDraft(auto.value, data);
  if (!drafted.ok) throw new Error(JSON.stringify(drafted.error));
  const week = simFranchiseWeek(drafted.value.state, data, { includeUser: true });
  if (!week.ok) throw new Error(JSON.stringify(week.error));
  if (week.value.failed !== null) throw new Error(week.value.failed.message);
  return week.value.state;
}

const digests = (s: FranchiseState): string[] => s.season.results.map((r) => r.digest);

let cli: GameData;
let app: Awaited<ReturnType<typeof loadData>>;

beforeAll(async () => {
  cli = loadGameData();
  app = await appLoad();
});
afterAll(() => vi.unstubAllGlobals());

describe("the app's and the CLI's own file lists", () => {
  it("the two lists really read the sim's files in different orders (else this check proves nothing)", () => {
    const appSim = FILES.map(([f]) => f).filter((f) => ALL_FILES.includes(f));
    expect(new Set(appSim)).toEqual(new Set(ALL_FILES));
    expect(appSim).not.toEqual([...ALL_FILES]);
  });

  it("give the same dataHashes: same keys, same key order, same JSON", () => {
    expect(Object.keys(app.data.dataHashes)).toEqual(Object.keys(cli.dataHashes));
    expect(JSON.stringify(app.data.dataHashes)).toBe(JSON.stringify(cli.dataHashes));
  });

  it("hash values are each file's sha256, computed here from the bytes, one per sim file and no others", () => {
    const want = Object.fromEntries(ALL_FILES.map((f) => [f, createHash("sha256").update(readFileSync(join(REPO, f))).digest("hex")]));
    expect({ ...cli.dataHashes }).toEqual(want);
    expect({ ...app.data.dataHashes }).toEqual(want);
    expect(cli.rulesHash).toBe(want["data/rules/nfl-2026.json"]);
    expect(app.data.rulesHash).toBe(want["data/rules/nfl-2026.json"]);
  });

  it("give the same quick-game record digest", () => {
    for (const seed of [3, 4]) expect(quickDigest(app.data, seed), `seed ${seed}`).toBe(quickDigest(cli, seed));
  });

  it("give the same franchise game digests over a draft and a week, standouts and close calls on and off", () => {
    if (!app.franchise.ok) throw new Error(app.franchise.message);
    const appF = app.franchise.data;
    const cliF = loadFranchise({}, cli);
    const seen = new Set<string>();
    for (const [standouts, closeCalls] of [
      [false, false],
      [true, true],
    ] as const) {
      const a = draftAndWeek(appF, 7, standouts, closeCalls);
      const c = draftAndWeek(cliF, 7, standouts, closeCalls);
      const label = `standouts ${String(standouts)}, close calls ${String(closeCalls)}`;
      expect(digests(a).length, label).toBeGreaterThan(0);
      expect(digests(a), label).toEqual(digests(c));
      expect(JSON.stringify(a), label).toBe(JSON.stringify(c));
      seen.add(digests(a).join());
    }
    // The switches change the games, so both settings were really exercised.
    expect(seen.size).toBe(2);
  });
});

describe("a seeded random load order", () => {
  it("the app's loader with its FILES shuffled gives the same dataHashes and record digest", async () => {
    for (const seed of [11, 12]) {
      const order = shuffled(FILES, seed);
      expect(order.map(([f]) => f)).not.toEqual(FILES.map(([f]) => f));
      const permuted = await appLoad(() => order);
      expect(JSON.stringify(permuted.data.dataHashes), `shuffle ${seed}`).toBe(JSON.stringify(cli.dataHashes));
      expect(quickDigest(permuted.data, 5), `shuffle ${seed}`).toBe(quickDigest(cli, 5));
    }
    // Restored after the call.
    expect(FILES.map(([f]) => f)[0]).toBe("data/rules/nfl-2026.json");
  });
});
