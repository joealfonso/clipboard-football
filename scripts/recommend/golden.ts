// The pinned recommendations of test/fixtures/recommend-digests.json (D3): real requests from seeded
// games, one digest each, so a change names the snaps it touched.
//
// Math.log may differ in its last digit from one machine to another, so a digest is taken after every
// number is rounded to a millionth. That is far below anything a player sees and far above a last
// digit. Ids, words, order, confidence and strength are hashed as they are.
//
//   node --import ./scripts/engine/register.mjs scripts/recommend/golden.ts    writes the file

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { recommendKit } from "../../packages/sim/src/recommend/recommend";
import { REPO } from "../game/data";
import { loadRecommendData } from "./data";
import { driveGame, driveKit, follow, seatOf } from "./drive";

export const GOLDEN_FILE = join(REPO, "test/fixtures/recommend-digests.json");
const LEAGUE_SEED = 2026;
const GAMES = [31, 32, 33, 34];
/** One request in so many is pinned, so a few games cover many situations. */
const EVERY = 4;
const ROUND = 1e6;
const DIGEST_CHARS = 16;

export interface Pinned {
  readonly game: number;
  readonly seq: number;
  readonly kind: string;
  readonly digest: string;
}

export function digest(value: unknown): string {
  const rounded = JSON.stringify(value, (_key, v: unknown) => (typeof v === "number" ? Math.round(v * ROUND) / ROUND + 0 : v));
  return createHash("sha256").update(rounded).digest("hex").slice(0, DIGEST_CHARS);
}

export function pinnedNow(): Pinned[] {
  const data = loadRecommendData();
  const kit = recommendKit(data, { standouts: true });
  const league = driveKit(data.game, LEAGUE_SEED);
  const out: Pinned[] = [];
  GAMES.forEach((seed, i) => {
    let n = 0;
    driveGame({ data, kit, league, leagueSeed: LEAGUE_SEED, standouts: true, choose: follow }, seed, seatOf(i), ({ request, advice }) => {
      if (advice !== null && n++ % EVERY === 0) out.push({ game: seed, seq: request.seq, kind: request.kind, digest: digest(advice) });
    });
  });
  return out;
}

export function readPinned(): readonly Pinned[] {
  return (JSON.parse(readFileSync(GOLDEN_FILE, "utf8")) as { readonly pinned: readonly Pinned[] }).pinned;
}

if (process.argv[1]?.endsWith("scripts/recommend/golden.ts") === true) {
  const pinned = pinnedNow();
  const note = "Digests of recommendations met in seeded games (docs/specs/m3-recommendations.md D3), numbers rounded to 1e-6 first. Written by scripts/recommend/golden.ts. A change here is a change in the advice: say why in the commit.";
  writeFileSync(GOLDEN_FILE, `{\n  "note": ${JSON.stringify(note)},\n  "pinned": [\n${pinned.map((p) => `    ${JSON.stringify(p)}`).join(",\n")}\n  ]\n}\n`);
  process.stdout.write(`${pinned.length} recommendations pinned\n`);
}
