# M3 win probability: the model, its data and the post-game series

Status: spec, 2026-12-19. Owner of everything below the chart UI. The chart itself is docs/specs/m3-win-probability-chart.md (designer, written in parallel); the two share the data contract in section "Data contract".

## Goal

After every game, Joseph can see a win probability line for that game, play by play from kickoff to the final whistle, for the games he coaches and for the AI-simmed franchise games. The numbers come from a model fitted to real NFL play-by-play, not from the sim.

For: Joseph, the coach, reading how a finished game swung.

Joseph's picks (2026-12-19): fitted from real NFL (nflverse), not sim Monte Carlo; every game, AI ones too.

## What this is and is not

- Post-game only. It describes a game that already happened. It does not predict the next play and it is never shown before a snap.
- It never feeds back. WP is computed from states the engine already produced. It changes no outcome, no call, no recommendation, no random draw.
- It ignores roster strength (Joseph's pick). A game between a 90-overall team and a 60-overall team still starts near the same number. That is a known limit, stated on the chart's help text by the designer.

## Non-goals

- Win probability before the snap, in the calling screen, hints, the team select, the franchise screens or the draft. The rules in m2-playable-game-design.md decision 14, m3-calling-screen-playbook-and-routes.md (Picks are opinion), m4-franchise-screens.md decision 8 and m2-team-select.md stay in force. This spec adds one carve-out: the post-game chart.
- The recommender using WP. docs/specs/m3-recommendations.md open question 4 said WP gets its own M3 spec; this is that spec, scoped to the post-game chart. The recommender could swap WP in through its one value function later. Not specced here.
- A model that reads roster strength, a point spread or Monte Carlo from the sim.
- Betting lines (M10).
- Chart layout, wording, colors, the card (designer).
- New dependencies. The fit uses what pipeline has (nflreadpy, polars) and the standard library.

## Settled defaults (each also in Open questions if Joseph may want it changed)

1. Model form: a logistic regression, fitted by plain Newton (IRLS) steps with a small L2 term, written in the pipeline with polars for the data and the standard library for the linear solve. No numpy, no sklearn. Why over a smoothed binned table with backoff like ep.json: win probability depends smoothly on margin, time and field position together, and a table with six or seven dimensions is thin exactly where it matters (late, close games). A logistic form is smooth, extrapolates to states no cell holds, ships as a few dozen coefficients and evaluates in microseconds. Its weakness is the sharp end of games (a lead with seconds left); the features below (margin scaled by time left) are there for that, and the holdout gate checks it. If the gate fails after reasonable feature work, the fallback is the binned table with backoff in the ep.json style (same file contract, different `form`).
2. Target: the possessing team's actual result at the end of the game (win 1, tie 0.5, loss 0), one row per scrimmage snap, regular season. Not nflfastR's `wp` column (a model's output). nflfastR's `wp` is used only as a reference line in the holdout report.
3. Training seasons: 2016 to 2023, the same as ep.json, weighted by the same season weights (data/game/config.json `seasons`). Holdout: 2024 and 2025, never trained on, checked by the same `check_holdout` guard ep.py uses.
4. Home field: a fitted home term, zero for neutral-site games. Excluded from the fit: 2020 (the same `homeFieldExclude` as the home-field targets) and neutral-site rows for the home term only.
5. Series size: one point per scrimmage snap plus a start point. Kickoffs and tries get no point of their own.
6. Overtime: fitted on 2016-2023 overtime snaps with an overtime flag, then marked designed use of a model outside the rules the sim plays (see Overtime). Reported, not gated.
7. WP data loads outside the engine's hashed data set (like TEAM_CODES_FILE in packages/app/src/engine/data.ts), so no game record's `dataHashes`, no save hash and no existing digest moves.
8. AI franchise games: store the series when the game becomes final. Re-simming from the stored seed does not work (see Franchise).

## Model and data

### Pipeline (M1)

- New: pipeline/game/wp.py (`fit_wp`, `wp_of`, in the style of pipeline/game/ep.py), called from pipeline/game/build.py next to `fit_ep`. Output: data/game/wp.json, written with `write_atomic` and `dumps` like ep.json.
- New: data/game/wp-config.json for the fit's own settings (feature list, L2 weight, bin edges for the report, the clamp). It reads the seasons and holdout from data/game/config.json by value. Do not edit data/game/config.json: its hash is baked into other shipped files (`configHash`), and a change would move digests.
- wp.json carries: `generated`, `form`, `seasons`, the feature list in order, coefficients, scaling constants, the clamp, `configHash` (of config.json), `wpConfigHash`, the ep.json hash if the EP feature is used, and the training row count. No fit result is written into this spec; the build writes it.
- Candidate features (the engineer picks the smallest set that passes the gate and lists them in MODEL.md): possessing team's score margin; margin divided by the square root of seconds left (plus a small constant); seconds left in the game; margin plus expected points of the snap (from ep.json, the nflfastR idea, reusing a fitted table already shipped); down, distance, yards to goal; timeouts for each side, per half as the sim counts them; first-half flag; possessing team is home (1, -1, or 0 for neutral); the overtime flag and overtime seconds left.
- Symmetry is built in: the model is fitted from the possessing team's view and the home WP is derived (1 minus it when the away team has the ball, after the home term). A swap of home and away on a neutral site mirrors the answer (WP3).
- A row needs `down`, `ydstogo`, `yardline_100`, the score, `game_seconds_remaining` (or the quarter and clock), both timeout counts and the final result. Check each column and its null rate in docs/DATA.md before use. Overtime time encoding in nflverse is the engineer's to confirm in DATA.md first.
- Kickoff, try and kneel rows: scrimmage snaps only, as ep.py does (`run`, `pass`, `qb_kneel`, `qb_spike`, `punt`, `field_goal`), no tries. Kneels are in, because the sim plays them and the series shows them.

### Holdout and gate (M1)

On 2024-2025 scrimmage snaps, never trained on, report in docs/WP_REPORT.md (new; same style as ENGINE_REPORT.md):

- Calibration by predicted-WP bin (ten bins of equal width, plus the top and bottom 1%): mean predicted, actual win rate, snap count, game count. Because snaps in one game are not independent, report a bootstrap interval resampled by game.
- Brier score and log loss, against: always 0.5, a margin-and-time-only logistic, the training-season fit on the training seasons, and nflfastR's `wp` (reference, not a target).
- The same by game phase: first half, third quarter, fourth quarter with more than 5:00 left, final 5:00, overtime.
- Gate (pre-registered in data/game/wp-tolerances.json before the first holdout run, hash recorded in DECISIONS.md like the other tolerances files). Proposed shape, values to be set by Joseph or the lead before the run, not by the fit:
  - every bin with at least 100 holdout games has its interval containing the diagonal, or its gap (mean predicted minus actual win rate) is at most 0.04;
  - holdout Brier is at least 0.002 better (lower) than the margin-and-time-only baseline;
  - holdout Brier is within 0.010 of the training-season Brier.
  - These values were set by the lead on 2026-12-19, before any fit or holdout run (OQ1).
  - Overtime and the sim diagnostic below are reported and not gated.
- Fit results (coefficients, Brier, the per-bin table) are [MARKED GAP: filled in by the build]. No number appears in this spec until it exists.

### MODEL.md label

A new section "Win probability" in docs/MODEL.md, labeled **mixed**:

- fitted: the coefficients, from 2016-2023 real NFL snaps;
- designed: the feature list, the clamp, the terminal values (below), how a play maps to a point, the neutral-site rule, and overtime (designed use of a fitted model, since the sim plays 2026 overtime rules and the fit saw 2016-2023 ones, see docs/RULES.md Overtime);
- the home term is fitted from real games; the sim's own home field is designed (DECISIONS.md "Home field settled"), and the two are separate. The sim's home edge was tuned to the real home margin (2.09 points), so they should agree; this is reported, not forced.
- A diagnostic in the report, not gated: apply the model to 10,000 sim games (scripts/game/calibrate.ts's league and seed scheme) and compare predicted WP bins with the sim's home win rate. The sim's game calibration gate is not yet passed (docs/GAME_REPORT.md: too few 1 to 3 point finishes), so a gap here is expected to say something about the sim, not the model. Report it, do not tune toward it.

## Data contract (shared with the chart)

One series per game. Plain JSON. The sim function (below) produces it; the worker hands it to the app; the app never changes a number in it.

```
WinProbabilitySeries {
  version: 1
  seed: number                 // the game record's seed
  teams: { home: string, away: string }
  neutralSite: boolean
  result: "home" | "away" | "tie"
  points: WpPoint[]            // in play order
}

WpPoint {
  index: number                // 0 for the start point, then 1, 2, ...; the chart's x axis by default
  kind: "start" | "play"
  elapsed: number              // game seconds elapsed at the snap, counting on into overtime (alternate x axis)
  period: number               // 1 to 4, then 5 and up for overtime; the card shows "OT" for 5 and up
  clock: number                // seconds left in the period at the snap
  wp: number                   // HOME team's win probability, an integer 0 to 1000 (tenths of a percent)
  possession: "home" | "away" | null    // team snapping the ball; null for the start point
  down: number                 // 1 to 4; 0 for the start point
  distance: number             // yards to go; 0 for the start point
  spot: number                 // yards from the possessing team's own goal line, the sim's frame; 0 for start
  goalToGo: boolean
  score: { home: number, away: number }   // after the play (see below)
  text: string                 // the play's line, as the game log writes it
}
```

Which moment each field is from (one rule, so the card never mixes):

- `period`, `clock`, `elapsed`, `possession`, `down`, `distance`, `spot`, `goalToGo`: the state before the snap. This is "3rd and 4 at the opponent's 38, 4:12, 2nd quarter".
- `wp` and `score`: after the play, at the settled state. Settling: from the play's after-state, step past any try and any kickoff events that follow, to the next scrimmage state (or the end of the game). So a touchdown's point shows the score with its try, and the win probability at the receiving team's first snap. This is why tries and kickoffs have no points: their effect is on the scoring play's point.
- `text`: the play's own line only (the try's result is not appended, except that a try or kickoff that changes the score is named in a short suffix the engineer writes, for example "Touchdown. Kick good").
- Known simplification: a kickoff or free kick returned for a score has no point of its own; it appears in the previous point's score and WP. Rare. Open to a ruling (OQ7).

First and last points:

- Point 0 (`kind: "start"`): before the opening kickoff, 0 to 0, `period` 1, `clock` the period's full length from the record, `down` 0, `text` "Kickoff" (designer may reword). Its `wp` is the average of the model's value at a first and 10 at the fitted mean starting yard line after an opening kickoff, with the ball to home and with the ball to away, at full time and full timeouts, so it carries the home term. Its value is whatever the fit says; it is not forced to 500. (OQ3.)
- The last point is always terminal. Its `wp` is exactly 1000 if the home team won, 0 if the away team won, 500 for a tie (a regular-season overtime that ends level). It is the last play's point; if the settled state of the last play is not final, the series gets one more point with the last play's data (this does not happen if the record's last event is a play, which the engine guarantees; a test asserts it).
- Every other point is clamped to 1 to 999. Only the last point may be 0, 500 by tie, or 1000 by result.
- A point's wp may be 500 elsewhere by chance (a tied game, a coin-flip state). Only `result` and the last point identify a tie.

Size: one start point plus one per scrimmage snap. Over the sim's games this is [MARKED GAP: measure mean, p5 and p95 on 1,000 sim games and record in the PR]. Joseph's note said "about 150"; this spec does not claim it.

## Sim side (M2)

- New: packages/sim/src/wp/ (series.ts, model.ts, types.ts), exported from the sim package. Pure: no DOM, no Rng, no clock. Same record and data in, same series out.
- `winProbabilitySeries(record, wpData, options)` where options carries `neutralSite` (the franchise knows the title game is neutral; the record does not say) and `describe(event) => string` (the play text comes from the app's game log builder, packages/app/src/ui/gamelog.ts, so the sim package imports no UI text; the worker supplies it). Also `winProbability(snapshotLike, wpData)` for one state, used by the series and by tests.
- It reads `GameRecord.events` (`before` and `after` snapshots: period, clock, possession, spot, down, distance, goalToGo, score, timeouts, phase) and `final.result`. It reads nothing else. It does not call the engine.
- Direction of dependency: nothing in packages/sim/src/engine, game, loop or franchise's play path imports wp/ except the one franchise call that stores a series (Franchise below). A test fails if engine, game or loop import it.
- Data load: wp.json is read through a loader beside TEAM_CODES_FILE, in no `dataHash`, no record `dataHashes`, no franchise hash. A missing or invalid wp.json (zod-validated) means no series, not a failed game: the series function returns an error value and the game record is untouched.
- Games that are not franchise (quick game): the series is computed from the record when the game ends and handed to the post-game screen. It is not saved unless the app already saves that record (OQ6).
- A user-coached game and an AI game give the same series for the same record. A human seat changes the record, not the function.
- Overtime: `period` of 5 or more uses the overtime features. Regular-season overtime is one 10-minute period, postseason 15 (docs/RULES.md Overtime); the function reads the period's length from the record's own clock, never hardcodes it.
- Timeouts: use the snapshot's per-half counts as the engine keeps them; the fit must define timeouts the same way (check against the sim's rule set, docs/RULES.md).
- Platform: exp and log can differ in the last bit between arm64 and x64 (STATUS.md, SR10 and atan2, PR 38). Rounding to a permille can flip on a tie. The golden series recorded on arm64 must match on CI x64, or the evaluation uses a plain-JS exp like PR 38's atan2.

## Franchise (M3)

How games are kept today (packages/sim/src/franchise, packages/shared/src/franchise.ts): a final game is a `SeasonResult` with the score, game seed, overtime flag, `playedBy`, both teams' `StoredTeamBox` and a 16-hex `digest` of the record. No events, no player lines. The user's game in progress is kept as an answer log and removed when the game is final.

Re-simming a stored game from its seed does not work reliably. `gameSetup` builds the teams from "the rosters as they stand" (games.ts `teamPool`), and rosters change after a game is played: the trade window runs to the deadline after week 9, the draft and progression change them between seasons, and any code or data change changes the engine. The stored `digest` can tell that a re-sim differs; it cannot rebuild the lost rosters. A user-coached game cannot be re-simmed at all without its answer log, which is dropped when the game ends. So the series has to be computed when the game becomes final, from the record in hand, and kept.

- Where: `resultOf` (games.ts) is where a final record becomes a `SeasonResult`, for AI games (`simGame`, `simWeek`, `simTo`, and playoff `simPlayoffGame`) and for the user's game (`completeUserGame` and `completeUserPlayoffGame`). The series is built there, from the same record.
- What is kept: the series (`WinProbabilitySeries` minus fields the result already has: seed, teams, result) as an optional field on the stored result. Additive and optional. Games with no series (a save from before this feature) show the chart's "not available for this game" state; there is no backfill.
- Cost of storing, an estimate to be measured and not a promise: each point is about ten small numbers and a text line of tens of characters, so a game is on the order of kilobytes of JSON and a season of 285 games (272 regular, 13 playoff) on the order of megabytes. The PR reports bytes per game (mean, p95) and per season, and the save's size before and after. Budget: [OPEN: Joseph's limit].
- If the budget fails, the fallback tiers, in order: (a) store the text only for the user's games and rebuild a short line from stored fields for AI games; (b) store `wp` and the situation fields but not `text` for AI games. Each is a designer-visible change, so the chart spec must allow a card without text. Not decided here (OQ2).
- This is a save schema change (`SeasonResult` gains a field). **Ask first (CLAUDE.md).** Nothing in M3 of this spec starts until Joseph says yes. M1 and M2 do not touch saves.
- `recordDigest`, `scoreConsistent`, the soak digests and docs/FRANCHISE_REPORT.md are over the record, not the result's extra field, and must not move (WP10).
- The worker API: one read (`gameWinProbability(gameId)`) returning the stored series, or `unavailable`. The app reads it; it computes nothing.

## Milestones

Each ships on its own.

- **M1. Model and data.** wp.py, wp-config.json, wp.json, wp-tolerances.json, docs/WP_REPORT.md, MODEL.md and DATA.md and DECISIONS.md entries, DATA_LICENSE.md line for wp.json (ep.json is named there; wp.json is derived from nflverse the same way). Shippable: a data file and a report, nothing visible. Needs no one's OK except the data-file addition (new file, no schema change).
- **M2. Sim function and quick-game series.** packages/sim/src/wp, the loader, a script that prints one game's series (for the playtester and tests; the series as JSON, or a column beside the play-by-play), the sim diagnostic. The post-game screen of a quick game can read it once the chart exists. Shippable: library plus tests.
- **M3. Franchise storage and worker read.** The optional field, the build point in `resultOf`, the worker read, save-load tolerance for old saves. Needs Joseph's OK on the schema.
- The chart UI is the designer's spec and sits on top of M2 (quick game) and M3 (franchise).

## Acceptance criteria

Test-writer writes these from this section. "Fails if" is how each would fail.

### M1

- WP1. `uv run --project pipeline python -m pipeline.game` writes data/game/wp.json with the fields above; running it twice gives byte-identical output. Fails if two runs differ.
- WP2. No file that existed before changes by a byte: git shows only added files plus edits to build.py, docs and tests. data/game/config.json, ep.json, tempo.json, timeouts.json, onside.json, league.json and test/fixtures/m2-baseline-digests.json are unchanged, and every existing digest test passes without a re-record. Fails if any digest moves.
- WP3. The fit reads only seasons 2016 to 2023. A 2024 or 2025 row never reaches the fit (a pytest shows such a row cannot change the coefficients), and `check_holdout` raises if the configured training window reaches a holdout season (amended by the lead 2026-12-19 to the safety property the build meets). Fails if 2024 or 2025 is read for training.
- WP4. Symmetry: on a neutral site, `wp_of` with home and away swapped (and the score and timeouts swapped) returns 1 minus the original, within 1e-9. With a home term, the same swap with the home flag flipped mirrors. Fails on any state sampled in the test.
- WP5. Monotonicity on a sampled grid: holding everything else fixed, a larger lead never lowers the leading team's WP; less time with a lead never lowers it when the leader has the ball or the trailing team needs more than one score (amended by the lead 2026-12-19: unrestricted, the rule is false in real football, since a team down 1 to 3 with the ball in field goal range is helped by less time; see docs/DECISIONS.md); a first and 10 at the opponent's 5 is at least a first and 10 at the offense's own 5 for the same score and time. Fails on any violating pair. (If the fit cannot meet this, the feature list is wrong, not the test.)
- WP6. docs/WP_REPORT.md exists and holds the calibration bins, Brier, log loss, baselines and phase breakdown for 2024-2025, produced by one command, with the holdout seasons stated. Fails if any section is missing, or a number is hand-typed (the test regenerates it and compares).
- WP7. The gate in wp-tolerances.json passes on 2024-2025, with its hash recorded in DECISIONS.md before the run. Fails if the file changed after the first holdout run, or a gated metric misses.
- WP8. MODEL.md has the "Win probability" section labeled mixed, listing what is fitted and what is designed; DATA_LICENSE.md names wp.json. Fails if either is absent.

### M2

- WP9. Determinism: the same record gives a byte-identical series twice, and in a fresh process. Fails on any difference.
- WP10. No feedback: for 100 seeds, `recordDigest(record)` and the record's JSON are identical before and after computing the series, and a game played with the series computed after every play matches one where it is never computed. A static test fails if any file under packages/sim/src/engine, game or loop imports packages/sim/src/wp.
- WP11. Shape: `points[0]` is `kind: "start"` with `index` 0, `down` 0 and score 0 to 0; indices are 0 to n with no gap; `elapsed` never decreases; each non-start point's `period` and `clock` equal the `before` snapshot of its play event; `score` equals the score at the settled state. Fails on any of these over 1,000 sim games.
- WP12. Ends: the last point's `wp` is 1000 for a home win, 0 for an away win, 500 for a tie, and `result` agrees with `record.final.result`. Every other point is between 1 and 999. A fixture with an overtime tie ends at 500; one with a home win in overtime ends at 1000. Fails if any non-last point is outside 1 to 999, or the last point is not terminal.
- WP13. One point per scrimmage snap: the number of points minus one equals the number of play events whose `before.phase` is scrimmage, and no point exists for a try or a kickoff. Fails if counts differ for any of 1,000 games.
- WP14. A touchdown's point carries the score after its try, and its `wp` equals the model's value at the next scrimmage state; a kickoff-return score appears in the previous point and not as a point of its own. Fixtures cover a touchdown with a kick, a touchdown with a two-point try, a safety and a returned kickoff.
- WP15. Neutral site: with `neutralSite: true`, the home term is 0, so a symmetric state gives 500 plus or minus the clamp; with false the same state favors home by the fitted term. Fails if the title game's flag is ignored.
- WP16. Kneel and end of half: a fixture with the leader kneeling in the last two minutes shows WP rising toward 1000, never falling; a half ending with no time left does not create an extra point. Fails if a kneel point drops WP for the leader, except a kneel on 4th down (it gives the ball away) or one followed by a timeout, which stops the clock the kneel meant to run (amended by the lead 2026-12-20: both are true in real football; see docs/DECISIONS.md).
- WP17. Overtime: a game with overtime has points with `period` 5 or more, `elapsed` continuing past regulation, and WP computed with the overtime features; the series for the first overtime snap lies between 1 and 999. Reported, not gated: the overtime bin of the calibration report.
- WP18. Missing or invalid wp.json returns an error value and leaves the game, the record and the digest unchanged; the app test shows no chart and no crash. Fails if a game fails because the file is bad.
- WP19. The sim diagnostic (10,000-game predicted vs actual by bin) is produced by one command and written to the report, labeled not gated. Fails if absent.
- WP20. Platform: the golden series digest recorded on arm64 matches on CI's linux x64 without regeneration, or the plain-JS evaluation is in. Fails if CI differs.
- WP21. Speed: building a series for one game is under [OPEN: budget, measured and recorded in docs/PERF.md]. Fails if it blocks the post-game screen.

### M3

- WP22. Every game that becomes final through any path (user game, `simGame`, `simWeek`, `simTo`, playoff sim, user playoff game) has a stored series, equal to the series computed from that game's record. Fails for any path without one.
- WP23. Round trip: save, load, read gives the same series byte for byte. A save without the field loads with no error and reads `unavailable`. Fails on a load error, or if a missing series makes the app compute one from the seed.
- WP24. Re-simming is not used: a test trades a player after a game is simmed and checks the stored series is unchanged and the digest comparison is not consulted. Fails if reading a series depends on current rosters.
- WP25. Size: the PR reports bytes per game and per season and the save's size before and after; the test fails if a season exceeds the budget Joseph sets (OQ2).
- WP26. `recordDigest`, `scoreConsistent`, soak digests (test/known-failures lists included) and docs/FRANCHISE_REPORT.md numbers are unchanged. Fails if any moves.
- WP27. The worker read for an unknown or unplayed game id returns a typed error and changes no state.

### The "no win probability" rule

- WP28. The rule stays on every screen that predicts or advises. packages/app/test/m4-screens-slice2.spec.test.ts line 536 asserts the draft recap frame has no "win probability"; that screen is not the post-game screen, so the assertion is untouched and is not edited. A new test asserts the chart, and the phrase "win probability" or the chart's label, appears only on the post-game screen, and not on the calling screen, team select, the draft, the franchise hub, trades, standings or any pregame frame. If any existing "no win probability" test fails because the chart reached a screen it must not, the chart moves; the test does not. Fails if any pre-game or non-post-game frame shows the label.
- WP29. Documents: docs/DECISIONS.md records "Post-game win probability is the one allowed use; pregame WP stays out (M2 decision 14, m4-franchise-screens decision 8, m2-team-select)". docs/ROADMAP.md's M3 row notes post-game WP is specced here. docs/specs/m3-recommendations.md open question 4 gets a pointer to this file. Fails if absent.

## Edge cases that can happen

- A game with no scrimmage snap (an abandoned or forfeit state): not produced by the engine; the function returns a series of only a start and a terminal point, or an error (engineer's pick, tested).
- A game that ends on a try or a kickoff event: settling reaches the end, the last play's point is terminal.
- A penalty that gives a replay, a no-play, an offsetting foul: the play event is one point whatever the snap count.
- Untimed down, two-minute warning, timeouts, reviews, runoff: events that are not plays give no point.
- Onside kick recovered by the kicker, free kick after a safety: kickoff phase, no point; folded.
- A tie in regulation never occurs in the playoffs; a regular-season tie after overtime ends at 500.
- Two plays with the same clock (a no-huddle): same `clock`, different `index`. The chart uses `index`.
- A team with zero timeouts left at the end: timeouts feature at 0; no negative value.
- Large margins late: WP clamps at 999 or 1, never 0 or 1000, until the end.
- The start point's wp is not 500. The designer should not label it "50%".

## Locked and likely to change

Locked: the contract's field names and meanings above (the chart reads them); the series is computed from the record and never feeds back; pregame WP stays out; the model is mixed per MODEL.md; no data file that already exists changes; the holdout is 2024-2025 and never trained on.

Likely to change: the feature list and coefficients (with each refit); the form (logistic now, table as the fallback); the clamp; the overtime treatment (sim rules differ from the fit); the stored subset if the size budget fails; the kickoff-return fold (OQ7); the holdout seasons when 2026 completes.

## Dependencies and sequencing

1. M1 first. Needs the nflverse cache (`~/.cache/clipboard-football`) and the existing pipeline; no new dependency.
2. M2 after M1's data file exists. M2 can start in parallel on a stub wp.json that the test builds.
3. The chart (designer) reads the contract; it can be built against M2's output for quick games before M3.
4. M3 needs Joseph's OK on the save change, then M2.
5. After any of this touches game code or data: playtester runs the headless soak and the 10,000-game calibration to confirm no digest moved (WP2, WP10, WP26).
6. Not blocked by the live play sim spike or the phone work.

## Fun check

A line that swings is the point: the series carries every `wp`, so the chart can mark the largest single-play swing (the difference between neighbors) with no extra field. It rewards a close game and makes a blowout read as one flat line. Nothing here makes a game harder or slower: it is read after the whistle.

## Open questions

Settled by Joseph, 2026-12-19:
- OQ2: store the full series, play text included, for every game in the franchise save. The build measures and reports bytes per game and per season. Old saves read "unavailable".
- OQ3: the start point is the model's own value (above 500 by the home term; 500 at a neutral site).
- OQ8: the x axis is `index` (one equal step per play).

Lead's defaults for the rest, 2026-12-19 (Joseph may overrule): OQ1 the lead pre-registers the gate numbers in this spec before the first holdout run and records them in docs/DECISIONS.md; OQ4 overtime as specced, reported not gated; OQ5 the same season weights as ep.json, 2020 dropped from the home term only; OQ6 quick games keep no series after Final closes; OQ7 a scoring kickoff folds into the previous point; OQ9 the chart title says "Win probability", post-game only; OQ10 yes, one help line on the roster-blind limit.

Marked open. Not guessed.

1. OPEN: the gate's numbers (bin gap, Brier margins). They must be set before the first holdout run. Proposed shape above; who sets them (Joseph or the lead)?
2. OPEN, needs Joseph (save schema change): store the full series for every game, as picked ("every game"), at a measured cost, or tier it (text for his games only) if the size is too big? Budget per season: unknown. Default: store everything for every game and report the size.
3. OPEN: the start point. Default: the model's own value (above 500 by the home term; the fit decides). Alternative: force 500 so the line starts on the midline, which hides the home edge the model fitted. Designer and Joseph.
4. OPEN: the 2025 overtime rule. The sim plays both-teams-possess overtime; the fit's 2016-2023 games ended on a first-possession touchdown. Default: fit as is, label designed, report not gate. If the overtime curve looks wrong in play, a designed correction is a separate decision.
5. OPEN: season weights for the fit (default: the same as ep.json). Whether to also drop 2020 from the whole fit instead of the home term only.
6. OPEN: quick games. Is the series kept after the post-game screen is closed (default: no; the record is not saved)?
7. OPEN: a kickoff or free kick returned for a score has no point of its own (default, rare). Alternative: give score-changing kickoffs a point.
8. OPEN (designer): the chart's x axis, `index` (default) or `elapsed`.
9. OPEN: where "win probability" is named for the user (the chart title may say "Win probability" or something plainer); WP28 allows it on the post-game screen only.
10. OPEN: does Joseph want the roster-blind limit shown in the chart's help text? Default: yes, one line.
