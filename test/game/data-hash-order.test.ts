// Data hashes in a fixed key order (docs/DECISIONS.md, 2026-12-12): the app reads its data files
// in its own order (packages/app/src/engine/data.ts, FILES) and the CLI in another
// (scripts/game/data.ts, ALL_FILES). A game record carries the hashes, and its digest is over the
// record's JSON, so the key order has to be the same whatever order the files were read in.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { parseGameData } from "../../packages/shared/src/game-schema";
import type { GameData } from "../../packages/shared/src/types";
import { recordDigest } from "../../packages/sim/src/franchise/games";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../packages/sim/src/loop/league";
import { playGame, prepareGame } from "../../packages/sim/src/loop/play";
import { Rng } from "../../packages/sim/src/rng";
import { GAME_FILES, REPO, loadGameData } from "../../scripts/game/data";

vi.setConfig({ testTimeout: 120_000 });

const cli = loadGameData();
const gameFiles = Object.fromEntries(Object.entries(GAME_FILES).map(([k, f]) => [k, JSON.parse(readFileSync(join(REPO, f), "utf8"))])) as unknown as Parameters<typeof parseGameData>[0];

/** The same hashes inserted in another order. */
function reordered(order: (keys: string[]) => string[]): GameData {
  const hashes: Record<string, string> = {};
  for (const f of order(Object.keys(cli.dataHashes))) hashes[f] = cli.dataHashes[f] as string;
  expect(Object.keys(hashes)).not.toEqual(Object.keys(cli.dataHashes));
  return parseGameData(gameFiles, cli.engine, cli.rulesHash, hashes);
}

// The app's order puts challenge-policy.json before the players files; the CLI's puts it last.
const appLike = reordered((keys) => {
  const policy = "data/game/challenge-policy.json";
  const rest = keys.filter((k) => k !== policy);
  const at = rest.indexOf("data/game/challenges.json") + 1;
  return [...rest.slice(0, at), policy, ...rest.slice(at)];
});
const reversed = reordered((keys) => [...keys].reverse());

function digestOf(data: GameData, seed: number, leagueSeed = 2026): string {
  const { teams } = leagueFromSeed(data, leagueSeed);
  const coach = averageCoachFor(data);
  return recordDigest(playGame(setupGame(teams, leagueSeed, seed, () => coach), prepareGame(data), Rng.fromSeed(seed)));
}

describe("data hashes in a fixed key order", () => {
  it("two load orders give the same dataHashes, keys in code-unit order", () => {
    const keys = Object.keys(cli.dataHashes);
    expect(keys).toEqual([...keys].sort());
    expect(Object.keys(appLike.dataHashes)).toEqual(keys);
    expect(Object.keys(reversed.dataHashes)).toEqual(keys);
    expect(JSON.stringify(appLike.dataHashes)).toBe(JSON.stringify(cli.dataHashes));
  });

  it("two load orders give the same record digest", () => {
    for (const seed of [1, 2]) {
      const want = digestOf(cli, seed);
      expect(digestOf(appLike, seed), `seed ${seed}`).toBe(want);
      expect(digestOf(reversed, seed), `seed ${seed}`).toBe(want);
    }
  });
});
