// H2 (docs/specs/m3-recommendations.md): fits the coordinators' centering, writes data/coach/centering.json,
// and checks it on games it was not fitted on.
//
//   node --import ./scripts/engine/register.mjs scripts/recommend/center-styles.ts
//
// One run is one round, on the ten in-sample leagues of the calibration. A round plays the fitting
// games with styles off and with styles on at the centering of the round before, and finds the shift at
// which the second lot would call as often as the first. data/recommend/style-check.json says how many
// rounds there may be. The holdout is never read. Exits 1 when a rate is still outside the tolerance.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TILTED_AXES, type StyleCentering, type StyleCenteringFile } from "../../packages/shared/src/recommend";
import { parseStyleCentering } from "../../packages/shared/src/recommend-schema";
import { loadGameData, REPO } from "../game/data";
import { digest, runSeeds } from "../game/metrics";
import { loadStaffConfig, loadStyleCheck, STYLE_FILES } from "./data";
import { readStyleSummary, styleInputs, styleVerdicts, writeStyleSummary, type Round } from "./style-summary";
import { fitCentering, leagueChoices, ratesOf, styleDesk } from "./styles";

/** Games of H2's check whose records are kept, to show later that nothing moved. */
export const STYLE_SLICE = 10;

export interface Rounded extends Round {
  readonly slice: readonly { readonly seed: number; readonly digest: string }[];
}

/** One round from the staff's present centering. */
export function centeringRound(game: Parameters<typeof styleDesk>[0], staff: Parameters<typeof styleDesk>[1], leagueSeeds: readonly number[], o: { readonly fitSeed: number; readonly checkSeed: number; readonly gamesPerLeague: number }, say: (text: string) => void = () => undefined): Rounded {
  const desk = styleDesk(game, staff);
  say("fitting games, styles off");
  const target = ratesOf(leagueChoices(desk, leagueSeeds, o.fitSeed, o.gamesPerLeague, false), desk.staff);
  say("fitting games, styles on");
  const styled = leagueChoices(desk, leagueSeeds, o.fitSeed, o.gamesPerLeague, true);
  const centering = Object.fromEntries(TILTED_AXES.map((a) => [a, fitCentering(styled[a], a, target[a].expected, desk.staff)])) as unknown as StyleCentering;
  const centered = styleDesk(game, staff, centering);
  const slice: { seed: number; digest: string }[] = [];
  say("checking games, styles off");
  const off = ratesOf(leagueChoices(centered, leagueSeeds, o.checkSeed, o.gamesPerLeague, false), centered.staff);
  say("checking games, styles on");
  const on = ratesOf(leagueChoices(centered, leagueSeeds, o.checkSeed, o.gamesPerLeague, true, (r) => slice.length < STYLE_SLICE && slice.push({ seed: r.seed, digest: digest(r) })), centered.staff);
  return { centering, off, on, slice };
}

function main(): number {
  const check = loadStyleCheck();
  const { rounds: allowed, ...games } = check.centering;
  const game = loadGameData();
  const { calibrationSeed, leagues } = game.config.league;
  const before = readStyleSummary();
  const inputs = styleInputs();
  if (before !== null && Object.entries(before.inputs).some(([f, h]) => inputs[f] !== h)) throw new Error("data/recommend/style-summary.json was made with other files. A new count of rounds needs a docs/DECISIONS.md entry and the old summary removed");
  const done = before?.rounds ?? [];
  if (done.length >= allowed) throw new Error(`${done.length} rounds have been run, and ${allowed} are allowed`);
  const from = performance.now();
  const { slice, ...round } = centeringRound(game, loadStaffConfig(), runSeeds(calibrationSeed, leagues, 0).leagueSeeds, games, (text) => process.stderr.write(`${((performance.now() - from) / 1000).toFixed(0)} s: ${text}\n`));
  const path = join(REPO, STYLE_FILES.centering);
  const file: StyleCenteringFile = { ...(JSON.parse(readFileSync(path, "utf8")) as StyleCenteringFile), centering: round.centering };
  parseStyleCentering(file, loadStaffConfig());
  const note = file.note.replace(" All 0: not fitted yet.", "");
  writeFileSync(path, JSON.stringify({ ...file, note }, null, 2) + "\n");
  const summary = { schemaVersion: 1, inputs: styleInputs(), rounds: [...done, round], metrics: null, visible: null, belief: null, slice } as const;
  writeStyleSummary(summary);
  const [h2] = styleVerdicts(summary, check);
  console.log(`centering ${JSON.stringify(round.centering)}`);
  console.log(`H2 ${h2?.pass === true ? "pass" : "FAIL"}: ${h2?.text ?? ""}`);
  return h2?.pass === true ? 0 : 1;
}

if (import.meta.main) process.exitCode = main();
