// The deep ball over franchise seasons (docs/specs/m5-qb-star-play.md, Q4 and Q5), against
// data/game/m5-deep-ball-tolerances.json. Simulated leagues only; writes only its own parts.
//
//   R="node --import ./scripts/engine/register.mjs scripts/franchise/deep-ball.ts"
//   $R play --first 1 --count 5 --out a.json   each seed's regular season with the kind, and again without it
//   $R report a.json b.json ...                the two readings; exits 1 when one is out of bounds
//
// The league: drafted by the AI policy, standouts on, training and every M5 roster switch off.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { currentPlayers, depthChart, gameSetup, playerIndex, stateKit } from "../../packages/sim/src/franchise/index";
import type { FranchiseData } from "../../packages/shared/src/franchise";
import { playGame } from "../../packages/sim/src/loop/play";
import { Rng } from "../../packages/sim/src/rng";
import { REPO } from "../game/data";
import { loadFranchise } from "./data";
import { draftedLeague } from "./measure";

const KIND = "deepBall";

interface Season {
  readonly seed: number;
  /** Starting QBs at the threshold: games started, and star plays of every kind in them. */
  readonly qbs: number;
  readonly games: number;
  readonly stars: number;
  /** Star plays by kind, with the kind and without it. */
  readonly on: Record<string, number>;
  readonly off: Record<string, number>;
}

interface Tolerances {
  readonly starPlaysPerGame: { readonly min: number; readonly max: number };
  readonly bigCatchMaxFall: number;
}

function without(data: FranchiseData): FranchiseData {
  const { standouts } = data.game.engine;
  return { ...data, game: { ...data.game, engine: { ...data.game.engine, standouts: { ...standouts, kinds: standouts.kinds.filter((k) => k.id !== KIND) } } } };
}

function season(data: FranchiseData, seed: number): Season {
  const { kinds, threshold } = data.game.engine.standouts;
  const ratings = kinds.find((k) => k.id === KIND)?.ratings ?? [];
  const drafted = draftedLeague(data, seed);
  const state = { ...drafted, settings: { ...drafted.settings, standouts: true } };
  const index = playerIndex(currentPlayers(state));
  const elite = new Map<string, string>();
  for (const t of state.teams) {
    const id = depthChart(state, data, t.id).QB[0]?.id;
    const p = id === undefined ? undefined : index.get(id);
    if (p !== undefined && ratings.some((r) => ((p.ratings as Readonly<Record<string, number>>)[r] ?? p.skills[r] ?? 0) >= threshold)) elite.set(t.id, p.id);
  }
  const out = { seed, qbs: elite.size, games: 0, stars: 0, on: {} as Record<string, number>, off: {} as Record<string, number> };
  for (const arm of ["on", "off"] as const) {
    const d = arm === "on" ? data : without(data);
    const kit = stateKit(state, d);
    for (const game of state.season.schedule) {
      const setup = gameSetup(state, d, game);
      const mine = [elite.get(game.home), elite.get(game.away)].filter((x) => x !== undefined);
      if (arm === "on") out.games += mine.length;
      for (const e of playGame(setup, kit, Rng.fromSeed(setup.seed)).events) {
        if (e.t !== "play" || e.standout === undefined) continue;
        out[arm][e.standout.kind] = (out[arm][e.standout.kind] ?? 0) + 1;
        if (arm === "on" && mine.includes(e.standout.player)) out.stars++;
      }
    }
  }
  return out;
}

function report(files: readonly string[]): number {
  const tol = JSON.parse(readFileSync(join(REPO, "data/game/m5-deep-ball-tolerances.json"), "utf8")) as Tolerances;
  const rows = files.flatMap((f) => JSON.parse(readFileSync(f, "utf8")) as Season[]).sort((a, b) => a.seed - b.seed);
  const sum = (f: (s: Season) => number): number => rows.reduce((a, s) => a + f(s), 0);
  const rate = sum((s) => s.stars) / sum((s) => s.games);
  const fall = 1 - sum((s) => s.on["bigCatch"] ?? 0) / sum((s) => s.off["bigCatch"] ?? 0);
  const all = (arm: "on" | "off"): number => sum((s) => Object.values(s[arm]).reduce((a, b) => a + b, 0)) / (rows.length * 272);
  const q4 = rate >= tol.starPlaysPerGame.min && rate <= tol.starPlaysPerGame.max;
  const q5 = fall <= tol.bigCatchMaxFall;
  console.log(`Seeds ${rows.map((s) => s.seed).join(", ")}. ${sum((s) => s.qbs)} starting QBs at 90 or more, ${sum((s) => s.games)} games.`);
  console.log(`Q4 ${q4 ? "pass" : "FAIL"}: ${rate.toFixed(3)} star plays a game (allowed ${tol.starPlaysPerGame.min} to ${tol.starPlaysPerGame.max}).`);
  console.log(`Q5 ${q5 ? "pass" : "FAIL"}: bigCatch star plays ${(-100 * fall).toFixed(1)}% (allowed down to -${100 * tol.bigCatchMaxFall}%).`);
  console.log(`Star plays per game, both teams: ${all("off").toFixed(3)} without the kind, ${all("on").toFixed(3)} with it.`);
  return q4 && q5 ? 0 : 1;
}

const [mode, ...rest] = process.argv.slice(2);
const flag = (name: string): string => {
  const v = rest[rest.indexOf(`--${name}`) + 1];
  if (!rest.includes(`--${name}`) || v === undefined) throw new Error(`--${name} is missing`);
  return v;
};
if (mode === "play") {
  const data = loadFranchise();
  const first = Number(flag("first"));
  writeFileSync(flag("out"), JSON.stringify(Array.from({ length: Number(flag("count")) }, (_, i) => season(data, first + i))));
} else if (mode === "report") process.exitCode = report(rest);
else throw new Error("usage: deep-ball.ts play | report (see the file's head)");
