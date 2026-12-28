// C15 of docs/specs/m2-ai-coach-clock.md: the kept layer-off fixture holds the digests of the games as
// they are without clock sense, value by value (copied here from m2/playable's
// franchise-season-digests.json at 680d02b, which has the deep ball and no clock sense). Both fixtures
// hold these values under `withoutStats`. i-season.test.ts replays both fixtures.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../../scripts/game/data";

const BEFORE = [
  { seed: 1, drafted: "8aa669634627f4ae1541180d106bbe4e96eaf98c14d45289f305aa6e35988770", regularSeason: "42c28fe2da122bc925a55be008f2192c2eae24e8c6aba3373a9766c8d8627745", final: "59cd1b8813fbf5c528802929dd3ad333f4397d4d22a0cb0957d7177c1114c634" },
  { seed: 2, drafted: "c9d02e88d89ef49294ed8c918733af85398da8e6a83eba38bf759aca9d99af53", regularSeason: "b70fc1d20acc5a426f6d5d2fd149983a2e19d622d4a184cdc2704c21a5913394", final: "6d498d2ef4f18eaa70ee188281f764c838277594190dc20f77cbaca80ab37920" },
  { seed: 3, drafted: "1e2df24b285955fe378a822ce6ab911ac14c3db62bafe79cf9522305a2038e48", regularSeason: "8ec688b0e11dfaf75d3c1330add5f36336b5f903f13622c61276dd63271b2ab1", final: "84387574bd96dcd696820f4d76eaf111d20ba98759215266a4e390d5cf4dc54d" },
];

/** The layer-on digests, recorded with the deep ball in. */
const LAYER_ON = [
  { seed: 1, regularSeason: "b5f782d944266a229c40b90b3e7610350200fa628c948881fec9ee789c1b5159", final: "c6cbd8bf2f845fcdd6f082e7ed0294b754902927c9e23ba7bb885d964f52dd7f" },
  { seed: 2, regularSeason: "7d9aa0545db7ffa28ceb2d6faa8900c3fe851c49d32f3f6b74436fab88c5264b", final: "8b0b685f256a964b50b10e884d60549a213f7c205e523957855f8e6398ca8766" },
  { seed: 3, regularSeason: "167a547b4652f88dc175dd3c26ed408596413ce4558874e5c3e502de1e8e4d42", final: "983ef2bdbc7b0c07d3e49e4a15c1436a34d7c685b5a0c03de7ae51cefc6b084d" },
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

  it("without coach styles, clock sense plays the franchises recorded with it on", () => {
    expect(now.map(({ seed, withoutStats }) => ({ seed, ...withoutStats }))).toEqual(LAYER_ON);
  });
});
