// C15 of docs/specs/m2-ai-coach-clock.md: the kept layer-off fixture holds the digests of the games as
// they are without clock sense, value by value (copied here from m2/playable's
// franchise-season-digests.json at 680d02b, which has the deep ball and no clock sense). Both fixtures
// hold these values under `withoutStats`. i-season.test.ts replays both fixtures.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../../scripts/game/data";

const BEFORE = [
  { seed: 1, drafted: "b8745ed234320859ee0a0577c46032c87ed62e5d103bdf907756830639653f0a", regularSeason: "43df3e7d360a55cd00126e87ca32313448f76ffb4bd33d74ac174a5fe8c15f49", final: "d3cd3c23741766b0488893d88fca77e48c4e01f72695b1ca6581b6b7b9950312" },
  { seed: 2, drafted: "82c44d79e7a9d7b36f58e54828e7d4cc324cee50959b3f7a4f078f29b0b6a171", regularSeason: "f1c1d644242ef7c40578658256d85eb77dc2fca8684d422eb01eee3c82c5c524", final: "616ef46a0a1bd6705e59c6ff70b47c22caa566ace84e7b231c3d5abcf5591ee8" },
  { seed: 3, drafted: "4b7fff1f043f45d988d2ab52ce5810b7eb471d5e7b2e3ac2b2c6224fbefccc89", regularSeason: "6023af5ed0b405b55baa727002f12edca4736c9339fca34f46452f181865ee36", final: "29a47485251ae2e00229a1c3ddd725fab1f7171c25dbeec922dff9089db78e0d" },
];

/** The layer-on digests, recorded with the pro-league pool in. */
const LAYER_ON = [
  { seed: 1, regularSeason: "aebeb3e2a6ad97a735f037091289f7d529d7d586eca538589e38eb71e81d558b", final: "32d00abf432dd434a110c44236c5088db00d295e84095ffca0f3924ea748f73b" },
  { seed: 2, regularSeason: "4280157e06a2cbc600ea8fcdae6f4cdcb7f9e6230fa475aed22804c0203af4ea", final: "fc83f5b2fcebbc75786c9209eec3e200910aa5f9d4cf2277c253be0d30352c12" },
  { seed: 3, regularSeason: "53388fb514e51ecd9229abda756330c05611b125fe3d02fceeb4181a4c1ead7c", final: "4345ca08addb12f284c9e3ce39157d417a0b374010e31c5bbcc4a58e32aad210" },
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
