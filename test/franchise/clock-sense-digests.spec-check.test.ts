// C15 of docs/specs/m2-ai-coach-clock.md: the kept layer-off fixture holds the digests committed
// before the change, value by value (copied here from that commit's franchise-season-digests.json,
// since HEAD moves once the new ones are committed). i-season.test.ts replays them with the layer off.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../../scripts/game/data";

const BEFORE = [
  { seed: 1, drafted: "8aa669634627f4ae1541180d106bbe4e96eaf98c14d45289f305aa6e35988770", regularSeason: "8dde21f9f919596a21692966bc5c3e5a82ab40fe5894e9db3faac3c5ab19ee10", final: "7f7d1e255a8c363b3deb40b66c57baa29390e887a4edf6d3637ea4dc54896959" },
  { seed: 2, drafted: "c9d02e88d89ef49294ed8c918733af85398da8e6a83eba38bf759aca9d99af53", regularSeason: "74b0dc30464931889935b68f4622847f4c3b72839b811e8d3ae64d3fa2d2c971", final: "963323b9161528f14335a59cea7d84da0cc6ceb221f886368ca4b6a827853706" },
  { seed: 3, drafted: "1e2df24b285955fe378a822ce6ab911ac14c3db62bafe79cf9522305a2038e48", regularSeason: "c2e3a91217f53ac45ee3588f0a1eb5c93ad0ecb8e570b7e9e04a89ce8186dc6d", final: "9a0de66331cf3aa26f46dd36d3544e07edde23c6acd4bea3ca35fa541629ec16" },
];

const read = (file: string): unknown => (JSON.parse(readFileSync(join(REPO, file), "utf8")) as { franchises: unknown }).franchises;

describe("C15: the digests from before clock sense", () => {
  it("are kept unchanged in the no-clock-sense fixture", () => {
    expect(read("test/fixtures/franchise-season-digests.no-clock-sense.json")).toEqual(BEFORE);
  });

  it("differ from the re-recorded ones only once games are played: the drafts are the same", () => {
    const now = read("test/fixtures/franchise-season-digests.json") as typeof BEFORE;
    expect(now.map((d) => [d.seed, d.drafted])).toEqual(BEFORE.map((d) => [d.seed, d.drafted]));
    for (const [i, d] of now.entries()) {
      expect(d.regularSeason).not.toBe(BEFORE[i]?.regularSeason);
      expect(d.final).not.toBe(BEFORE[i]?.final);
    }
  });
});
