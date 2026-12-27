// C15 of docs/specs/m2-ai-coach-clock.md: the kept layer-off fixture holds the digests committed
// before the change, value by value (copied here from that commit's franchise-season-digests.json,
// since HEAD moves once the new ones are committed). Season stats (M4) then joined the stored state, so
// both fixtures hold these values under `withoutStats`. i-season.test.ts replays both fixtures.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../../scripts/game/data";

const BEFORE = [
  { seed: 1, drafted: "8aa669634627f4ae1541180d106bbe4e96eaf98c14d45289f305aa6e35988770", regularSeason: "8dde21f9f919596a21692966bc5c3e5a82ab40fe5894e9db3faac3c5ab19ee10", final: "7f7d1e255a8c363b3deb40b66c57baa29390e887a4edf6d3637ea4dc54896959" },
  { seed: 2, drafted: "c9d02e88d89ef49294ed8c918733af85398da8e6a83eba38bf759aca9d99af53", regularSeason: "74b0dc30464931889935b68f4622847f4c3b72839b811e8d3ae64d3fa2d2c971", final: "963323b9161528f14335a59cea7d84da0cc6ceb221f886368ca4b6a827853706" },
  { seed: 3, drafted: "1e2df24b285955fe378a822ce6ab911ac14c3db62bafe79cf9522305a2038e48", regularSeason: "c2e3a91217f53ac45ee3588f0a1eb5c93ad0ecb8e570b7e9e04a89ce8186dc6d", final: "9a0de66331cf3aa26f46dd36d3544e07edde23c6acd4bea3ca35fa541629ec16" },
];

/** The layer-on digests recorded for milestone 2, before season stats and coach styles were merged in. */
const LAYER_ON = [
  { seed: 1, regularSeason: "ffd713a499632e4c520fe82578c04319de37bc03afe00a6994bc9822205d398c", final: "2cd8c8ffc390327fd551a8f78517bad4314b06afff98e4e22af721b5c88127f1" },
  { seed: 2, regularSeason: "962759022792b5dc0efb170cd41ddc6c6e9e8cccb9dadf10fe681dbf5bb07312", final: "394ca283461f6aa07061fee07c68b784bfb80539c9b1fb7434ad5f5d4b8b09b8" },
  { seed: 3, regularSeason: "808a48245279a53b42d4cee39161db244d534595535792b4b197927983c1a31b", final: "0ce6d6daafd1719994b614055ead6351d5b87945b6e392cecc12dd8d98b234fa" },
];

interface Digests { readonly seed: number; readonly drafted: string; readonly regularSeason: string; readonly final: string; readonly withoutStats: { readonly regularSeason: string; readonly final: string } }
const read = (file: string): Digests[] => (JSON.parse(readFileSync(join(REPO, file), "utf8")) as { franchises: Digests[] }).franchises;
const now = read("test/fixtures/franchise-season-digests.json");
const off = read("test/fixtures/franchise-season-digests.no-clock-sense.json");

describe("C15: the digests from before clock sense", () => {
  it("are kept unchanged in the no-clock-sense fixture", () => {
    expect(off.map(({ seed, drafted, withoutStats }) => ({ seed, drafted, ...withoutStats }))).toEqual(BEFORE);
  });

  it("differ from the re-recorded ones only once games are played: the drafts are the same", () => {
    expect(now.map((d) => [d.seed, d.drafted])).toEqual(BEFORE.map((d) => [d.seed, d.drafted]));
    for (const [i, d] of now.entries()) {
      expect(d.withoutStats.regularSeason).not.toBe(BEFORE[i]?.regularSeason);
      expect(d.withoutStats.final).not.toBe(BEFORE[i]?.final);
      expect(d.regularSeason).not.toBe(off[i]?.regularSeason);
      expect(d.final).not.toBe(off[i]?.final);
    }
  });

  it("without coach styles, clock sense plays the franchises it played before they were merged in", () => {
    expect(now.map(({ seed, withoutStats }) => ({ seed, ...withoutStats }))).toEqual(LAYER_ON);
  });
});
