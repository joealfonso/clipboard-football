# M4 franchise screens: headless playtest (2026-12-07)

Run by the playtester agent on m4/franchise-screens at 00c20ab (05186d1 changes only tests). Built app driven with Playwright; seeds forced by overriding `Math.random` because the UI has no typed seed. Raw outputs and scripts were kept in the session scratchpad, not the repo.

Runs: full franchises to the champion on seeds 1 (auto draft), 11 (10 hand rounds then auto, trades, one of your own games), 77 (auto) and 300 (all 53 rounds by hand, one full game to Final); playoff runs on seeds 5 and 9; a 700-key fuzz on seed 41; a 40-seed draft-strength sweep (2001 to 2040); trade sweeps on seeds 7 and 300; the franchise soak (100/100, 0 violations, report identical to docs/FRANCHISE_REPORT.md).

## Findings, ranked

1. **Hand drafting also tops the league (breaks balance; extends the open auto-draft finding).** Average rank of 32 after the draft, 40 seeds: auto-draft 1.38, taking the board's top "Starter" row 1.57, need-first hand picks 1.05; hand picks never worse than 4th. The screen matches the core (seed 300: "66.5, 3rd of 32" in both). The board shows exact overalls, so adding error to auto-pick alone would not remove the edge.
2. **Kickers and punters top the default board (breaks balance / rough edge).** In 39 of 40 seeds the top legal row at your first pick is a K or P; 4.75 of the top 10 on average. Picking by overall took P 87 and K 86 in rounds 1 and 2 (seed 11). This undercuts spec assumption 2 (he picks by overall first).
3. **Handing off the draft at 1x means minutes of reveal (rough edge).** Full auto-draft: 337 s at 1x, 179 s at 2x, 2.2 s at Skip. Space stops at your next pick; the only fast path is Settings, Animation speed, Skip. Each batch freezes the page 650 to 780 ms. As specified (Decision 4), but against assumption 1.
4. **The trade meter gives the answer away (rough edge).** Partner value change 2.0 or more: 773 of 775 offers accepted (seed 300), 899 of 908 (seed 7); below 2.0, none. Not a value pump: a greedy search stalls after one trade (+0.2 to +0.4 team average).
5. **Arrow keys lag on the full board (rough edge).** About 185 ms per Down press on the All tab vs about 20 ms on a position tab (n=15, idle machine). Being fixed.
6. **Stale status line (rough edge).** "Draft complete." persists onto later screens; "All 1 game is final." Being fixed.
7. **The CLI can't reproduce the app's season (rough edge).** The app creates franchises with standouts and close calls on; `sim:season` and the soak run with them off, so seed 1 champions differ. With the app's settings the core matches every pick, score and box score, but every result digest differs. Diagnosed: `recordDigest` (packages/sim/src/franchise/games.ts) hashes the record including `dataHashes`, whose keys follow load order, and the app lists `data/game/challenge-policy.json` in a different place from the CLI (packages/app/src/engine/data.ts vs scripts/game/data.ts). With the app's order the core matches 285 of 285 digests. Determinism and save/load are unaffected; digests just can't be compared across the app and the CLI. Predates this PR; the fix (a fixed key order) changes stored digests, so it waits for Joseph.

## Clean

No dead ends or soft locks in 700 fuzz keys. No re-roll: quit, reload and resume return the same score and clock; Sim and Trades are off while your game is in progress; Quit this game sims at once and stays final after reload. Every closed-trade reason is correct and logged; 20 Propose presses on an empty offer sent nothing. Saves survive reload mid-draft, mid-week and at season complete. A week sims in a median 440 ms; the save grows from 457 KB to 799 KB over a season.

## What FR18's log could not answer (being added)

Whether he checked needs at round 10 (Compare and roster opens weren't logged), whether he saw his rank, active draft time (start and end included time away). Still not loggable: a wrong pick of a legal player, and surprise at the deadline; those are observation questions.

## Human playtest plan for Joseph

1. Which round he first presses A, when he hands off, and whether he finds Skip during the reveal.
2. Whether his first five picks take a K or P, or change tabs first.
3. At round 10, ask what his team needs before he looks anything up; note any wrong pick.
4. After the recap: does he open Trades, how many offers before he stops, what he does after a "no", and whether he starts reading "+2" on the meter as a yes.
5. Whether he plays or quits his own games, presses Trades after the deadline week, and is surprised it is closed.
