# Clipboard Football (working title)

A single-player American football coach and GM game in the browser. You call plays from menus and X's and O's animate the result. Inspired by NFL Challenge (XOR, 1985).

## Stack and commands

M1 steps 1 to 5 are built: pnpm workspace (`packages/shared`, `packages/sim`), the data pipelines, the step 2 caller, the step 3 rules machine, the step 4 play engine and the step 5 full-game loop with its headless CLI and 10,000-game calibration (gate passed 2026-12-25 with accepted misses; docs/DECISIONS.md, "M1 gate passed"). M2's playable app (`packages/app`: Vite, Canvas 2D, the sim in a Web Worker, saves in IndexedDB) is built, and M4's franchise core (packages/sim/src/franchise: league, draft, season, playoffs, trades, save and worker API) is built headless; its screens and M3 are in progress.

- Stack: TypeScript, Vite, Canvas 2D, no engine. Sim runs in a Web Worker. Saves in IndexedDB. Config in JSON validated with zod. Data pipeline in Python 3.12 with uv, reading nflverse through `nflreadpy` (not `nfl_data_py`, it is deprecated).
- Run: `pnpm sim:game -- --seed 1` from the repo root (after `pnpm install`) prints one full game play by play with the engine's why line and a team box score; `--league-seed <n>` picks the generated league (default 2026), `--format json` prints the game record. The seed and league seed are on the first lines. `pnpm sim:season -- --seed 1` plays one all-AI franchise from the draft to the champion and prints the first round, team summaries, standings, seeds, bracket and champion (seed on the first line); the soak: `node --import ./scripts/engine/register.mjs scripts/franchise/soak.ts` (docs/FRANCHISE_REPORT.md). Pipelines: `uv run --project pipeline python -m pipeline.inventory` (docs/DATA.md), `pipeline.caller`, `pipeline.engine`, `pipeline.game`, `pipeline.franchise`, `pipeline.live` (live sim in-sample targets); raw downloads cache in `~/.cache/clipboard-football`, or the directory in `CLIPBOARD_FOOTBALL_CACHE`. Calibration: `node --import ./scripts/engine/register.mjs scripts/game/calibrate.ts --target insample|holdout`. Live sim spike report: `node --import ./scripts/engine/register.mjs scripts/live/replay.ts --report` (docs/LIVE_REPORT.md). Heavy simulation checks (D1/D2 home field, F3 calibration slice, the 100-franchise soak): `pnpm test:heavy`.
- Test: `pnpm install && pnpm test && pnpm lint && pnpm typecheck`, then `uv run --project pipeline pytest pipeline`. The heavy tests: `pnpm test:heavy:local` runs them all side by side on one machine (add `--maxWorkers=8` to leave cores free); the drawing-speed budgets are only reported there. Without a global pnpm, use `npx -y pnpm@10.34.9` in place of `pnpm`.

## Key directories

- `pipeline/`: rebuilds every shipped data file from nflverse in one command. Raw downloads are cached outside the repo.
- `docs/`: DECISIONS.md, DATA.md, MODEL.md, RULES.md, PERF.md, ASSETS.md. Keep them current.
- `DESIGN.md` at the root: visual direction for art-director and artist. Current rules only; past revisions and Joseph's design decisions are in `docs/DESIGN_HISTORY.md`.

## How to work here

The main session plans, delegates and reviews. Subagents can't spawn other subagents, so all delegation happens from here.

- Small change (one file, obvious fix, no new behavior): do it directly, then run the tests. No chain.
- Anything bigger runs in this order:
  1. Spec. UI or flow work: designer. Everything else (sim, pipeline, models, game systems): spec-writer, with acceptance criteria.
  2. Build: engineer, from the spec. If the cause of a bug isn't obvious, debugger finds it first.
  3. Check: code-reviewer on the diff and test-writer against the spec, in parallel. engineer never reviews its own work.
  4. FLAGS from either go back to engineer, then check again. Done when both are clean and the tests pass.
- playtester after any game-rule, sim or balance change: headless matches, soak runs, calibration.
- art-director and artist for visuals, working from DESIGN.md and logging in docs/ASSETS.md.
- To review as a persona, say "review this as the burned-out engineer" (review-as skill).

## Conventions that cause bugs if missed

- The sim is pure: no DOM imports, one seeded RNG passed in, same seed and calls give the same game. Log the seed with every game.
- `createEngine(data)` returns `resolvePlay(state, offenseCall, defenseCall, players, rng)`, which decides every outcome. Animation reads the PlayResult and never decides anything.
- The one-line "why" after each play comes only from factors the engine used.
- Balance lives in data files, never in code. Never flatten variance to make results look fair.
- The offense vs defense matchup table is designed, not fitted. Never call it data-derived. docs/MODEL.md marks each part fitted, designed, or mixed.
- Hold out the two most recent completed seasons for validation. Never train on them.
- Look up current NFL rules, don't write them from memory. Cite the source in docs/RULES.md.
- At most seven choices on a screen. Each management screen gets at most five decisions.

## Boundaries

- Merging a PR ("merge on green" too): CI skips the heavy tests on drafts, so a green draft is not ready to merge. Mark it ready, wait for `test-heavy` to pass on the current head, then merge. Skipped is not passed.
- Always: run the tests before calling work done. Never weaken or delete a test to make it pass. Each milestone ends with a playtest gate.
- Ask first: schema changes, new dependencies, anything that deploys, any paid data source (give price, license and the test that would show the gain).
- Never: commit secrets, commit straight to `main` (branch first), ship vendor data without checking its license, put real nflverse rosters in a public build (local-only and gitignored).
- Do only the milestone named. No features that weren't asked for.

## Project notes

- Milestones M1 to M9 are in the original brief. M1: pipeline plus a headless engine that sims one game as text. Gate: 10,000 games pass the calibration test.
- Settled 2026-11-11 for M1 step 5: full 10,000-game calibration runs locally, CI re-sims a fixed 1,000-game slice; home field is designed, centered and gated on home win rate and margin; challenges are deferred to M2. See docs/DECISIONS.md (Challenges deferred to M2, CI sample size, Home field settled) and docs/specs/m1-step5-full-game-and-calibration.md.
- Settled 2026-11-11: kickoffs are designed and tuned to 2025, the one exception to the holdout rule. See docs/DECISIONS.md.
- Settled 2026-11-11: the offense menu is split into screens of at most five choices, and the baseline play caller is a fitted table with backoff. See docs/DECISIONS.md, docs/MENUS.md and docs/specs/m1-step2-call-menus-and-baseline-caller.md.
- M3 recommendations (coordinators and advice on calls): see docs/specs/m3-recommendations.md and the entries under "M3 recommendations" in docs/DECISIONS.md.
