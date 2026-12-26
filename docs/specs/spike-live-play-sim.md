# Spike: live play simulation for the inside run

Status: approved 2026-12-11 (Joseph accepted every recommended answer below). Owner: Joseph. A spike: it answers one question and either earns a rebuild spec or stops.

## Goal

Build a procedural, tick-by-tick simulation of one play, the inside run, in which the yards come out of what the 22 players do (blockers engage, a defender sheds, the back cuts, a tackle is made or missed), and measure whether it is realistic, responsive to ratings and calls, fast enough, deterministic and fun to watch.

For: Joseph, who wants plays that are live so a manual mode (a person steering one player mid-play) is possible later, and who must decide whether to commit to a rebuild. Also the agents who would write that rebuild spec.

In plain words: today `resolvePlay` draws the result from real NFL plays before the snap and the field only acts it out. The spike lives beside it, runs a play as a short physics-and-contest simulation, and reports whether its yards look like the NFL's. It replaces nothing. Until a live engine passes calibration, the current engine stays the game's engine.

Fun comes first. Where realism and fun pull apart, this spec says so and offers the fun option (section "Realism versus fun"). Variance is never flattened to make results look fair (CLAUDE.md).

## Non-goals (out of scope)

- Any other play: outside runs, sneaks, passes, kicks, kneels, spikes, two-point tries. Empty formation (no running back; see edge cases).
- Penalties (how they would come later is in Design, "Penalties later"). Clock, tempo, the game loop, the step 3 machine, the callers.
- Any change to `resolvePlay`, `createEngine`, the calibrated baseline, the matchup table or any existing data file.
- A human controller or any input UI. The seam is built and tested with the AI controller only.
- Replacing the app's timeline. The spike gets a dev-only viewer; the shipping game flow is untouched.
- Loose-ball physics after a fumble, injuries, fatigue, weather, home field, player personalities.
- Tuning anything against 2024 or 2025.

## Dependencies allowed

Nothing new, no new packages. Reuse: `Rng` (packages/sim/src/rng.ts), `generateTeam` and `TeamPool` (players.ts), data/engine/personnel.json (who is on the field), data/players/ratings.json (rating names and the position skills), the 13 defense presets in data/calls/catalog.json, the step 2 defense caller (for preset shares when validating), the pipeline's inside run mapping, and the app's existing field drawing for the viewer. If something else seems needed, it goes under open questions with the reason.

New data files are new schemas (CLAUDE.md: ask first); approved, resolved question 1.

## Locked decisions

1. **Beside, not instead.** New code in `packages/sim/src/live/` and new data in `data/live/`. No existing file's behavior changes. A test asserts `resolvePlay` output is unchanged for a fixed set of seeds (the existing golden and snapshot tests already do; the spike adds none of its own to them).
2. **Pure sim.** No DOM, no `Math.random`, no clock, one seeded `Rng` passed in, same seed and inputs give the same play. The seed is logged with every play and shown in the viewer. Runs in the Web Worker like the engine.
3. **Fixed tick.** One tick is 50 ms (20 Hz) of play time, in data (resolved question 2), never read from a clock. A play has a hard cap of 280 ticks (14 s) after the snap. Amended 2026-12-12 (lead, from the milestone 1 review): the first cap, 160 ticks (8 s), whistled 0.5% of plays as breakaways about 62 yards in with nobody touching the back, which would cut off the 40+ tail that criterion 3.5 gates. 14 s matches the game's live animation cap (motion.json, decision 11). A capped play is still a safeguard, never a designed ending: its endState must not read "tackled".
4. **Determinism across engines.** The sim step uses only `+ - * /`, comparisons, `Math.abs`, `Math.min`, `Math.max`, `Math.floor`, `Math.imul` and the `Rng`. No `sin`, `cos`, `exp`, `log`, `pow`, `atan2`, `hypot`, `sqrt`, `tanh` or `Math.random` anywhere in packages/sim/src/live (a lint-style test greps the folder). JavaScript does not promise bit-identical results for those across engines or chips; IEEE `+ - * /` it does promise. Consequences the engineer must follow:
   - Directions are unit vectors, never angles. Lengths use a project `len2` that takes the square root by a fixed number of Newton steps (only `+ - * /`). Turning is limited by rotating a vector by precomputed constants kept in the data file, not by calling trig.
   - Random noise: a fixed sum of uniform draws (for example 4, Irwin-Hall), never Box-Muller. Any S-curve (for example win chance from a rating gap) is a piecewise-linear table in the data file, not a logistic.
   - The viewer and any report may use any Math functions; they never feed back into the sim.
5. **One controller per player.** Every player is driven through the `Controller` interface below. The AI is one controller. No other controller ships.
6. **Why line only from sim events.** A fact appears in the sentence only if the sim emitted the event for it (CLAUDE.md).
7. **Balance in data.** Every number that affects an outcome lives in data/live/*.json, never in code. Each part carries a label: fitted, designed or mixed (Design).
8. **Holdout.** Knobs are tuned on 2016 to 2023 inside runs only. 2024 and 2025 are scored once, against tolerances committed before that run, as step 4 did. No tuning after seeing a holdout number; a miss goes to Joseph with numbers.
9. **Inside runs only, from formations that can call it:** shotgun, underCenter, pistol, heavy (personnel.json gives each a running back or, for heavy, three tight ends and a back). Defense: any of the 13 presets.

## Design

### Inputs and output

```
runLiveInsideRun(input, rng, data, controllers?) -> LiveRun
```

- `input`: yard line (yardLine100), down and distance, offense formation, defense preset id, both teams' pools (same `TeamPool` and on-field selection as the engine: personnel.json slots, pool order).
- `controllers`: optional map from player id to `Controller`. Absent players get the AI controller.
- `LiveRun`: `yards` (the ball's forward progress at the whistle, applied at the spot), `endState` (tackled, touchdown, safety, fumbleLost, fumbleRetained, outOfBounds, whistled; whistled is only the tick-cap safeguard, the ball dead at forward progress, amended 2026-12-12), `events` (below), `why` (one line), `record` (the per-tick record), `seed`. A helper converts a `LiveRun` to a step 3 `PlayResult` so a later bridge is possible (milestone 3 criterion); the spike never calls it from the game.

### Tick loop (fixed order, so the Rng sequence is reproducible)

1. Build each player's `PlayerView`; ask each controller for an `Intent`, players in index order. Intents are validated and clamped by the sim (speed, acceleration, turn limit, cooldowns). A controller cannot move a player faster than his body allows.
2. Move: acceleration, top speed, turn limit, then soft separation so bodies do not stack (opposing players overlap only while engaged or in a tackle).
3. Detect contacts (sorted pairs). Resolve contests in a fixed order: blocks first, then the carrier's moves, then tackles. Each contest draws from the one `Rng`.
4. Emit events. Check the whistle (down by contact, out of bounds, goal line, tick cap).
5. Append the tick to the record.

Snap-time draws (once, 22 draws in index order): each player's reaction delay and start step, from his Awareness and a small noise term. After the snap the only randomness is contest draws.

### Players and ratings (designed, grounded in the existing ratings)

On-field players come from the existing pool. Ratings keep their meaning and are mapped to physical and contest quantities by tables in data/live/inside-run.json (designed):

- Speed to top speed (starting values taken from data/ui/motion.json speeds by position, a designed and unverified source; the live file is its own copy so display tuning cannot move calibration).
- Agility to acceleration, turn limit and cut quality. Strength to block drive, shed force and tackle-break force. Awareness to reaction delay and read quality (how soon the carrier sees a lane, how soon a defender fills a gap).
- Position skills: OL and TE `runBlock` (block contests), DL `runStop` (shed and fill), LB `tackling`, RB `elusiveness` (cuts, avoiding a tackle) and `ballSecurity` (fumble). Safeties and corners tackle with Strength and Speed only, as in the engine's rating table, because they have no tackling skill.
- Edges are relative to the league average for the same slots, so two league-average teams give the calibrated baseline, as in the engine.

### The play (designed mechanics, tuned to fitted targets, so mixed)

- **Alignment and front.** Offense spots from the formation (data/live/alignments.json, designed). Each defense preset maps to a front in data/live/fronts.json: box count and the 11 spots, including a safety rotated into the box where the preset says so. Starting point, not a rule: a preset's box is its package's DL plus LB (personnel.json), with Run Stuff and Goal Line at 8 or more as the catalog describes. Every one of the 13 presets must have a front.
- **Blocking.** The AI assigns each blocker a defender by simple rules (man over or inside shade, double teams on a tackle, a back or tight end climbing to a linebacker). An engagement is a leverage value that moves each tick by a drift from the rating edge plus noise. Past a threshold the defender is driven back (hole opens on that side); past the opposite threshold he sheds and the event `blockBeaten` is emitted with both ids.
- **The carrier.** A handoff happens at a tick set by formation (under center earlier than shotgun). The carrier scores the designed lanes (left and right A gap, B gap, bounce) by open space after his reaction delay, commits, and cuts when a defender closes inside the cut distance. Events: `holeOpened` (lane, tick), `cut`, `bounce`.
- **Tackles.** A free defender within tackle radius rolls a contest each tick (his tackling or Strength and closing angle against the carrier's elusiveness, Strength and speed). Outcomes: wrap (adds to a wrap total, the carrier is down at the threshold, so gang tackles and piles happen), `missedTackle` (defender loses time), `brokenTackle` (carrier keeps speed). A hit that stops a carrier behind the line is `stuffed`; a defender who has the carrier alone in the open field after a shed is `bigHit` when the closing speed is above a data threshold.
- **Fumble.** At tackle contact only: probability from `ballSecurity` and hit force, rate in data. Retained or lost is a draw from the fitted fumble lost share (designed simple rule). No loose ball motion; the ball is placed at the spot. Fumble rate is gated (criterion R1).
- **Result.** Yards are forward progress: the furthest point the carrier reached before he was down, measured from the line of scrimmage. A play that reaches the goal line is a touchdown, one that ends in the own end zone is a safety, as the engine does.

Which parts are fitted: only the targets (yard distribution, fumble rate, the box count effect from `defenders_in_box`). Every mechanic and every knob is designed; the knob values are tuned to the fitted targets, so the model as a whole is **mixed**. The pbp data has no player tracking, so no mechanic below the yard level (block win rates, tackle break rates) can be checked against real data here (resolved question 4).

### Which real plays count as inside runs

The pipeline already decides: `run_type()` in pipeline/caller/mapping.py with `offenseMapping.insideRun` in data/caller/config.json. A real play is an inside run when it is a run, not a QB sneak (FTN flag from 2022, an inferred rule before) and `run_location` is `middle` or `run_gap` is `guard`. That is the `insideRun` leaf pool in data/engine/baseline.scrimmage.json (50,832 plays in 2016 to 2023 per docs/ENGINE_REPORT.md; 12,960 in the 2024 to 2025 holdout). Plays with an accepted foul are excluded, as the engine's pools are. The spike's targets are computed from this mapping, not a new one.

Resolved (question 3): this definition is not clean against the menu text "between the guards"; Joseph accepted it for the spike, to revisit at go.

### Realism targets and tolerances (pre-registered)

Each real play in a set (2016 to 2023 for tuning and the in-sample check, 2024 to 2025 for the holdout) is replayed K = 4 times with its real yard line, down, distance and formation (where it is shotgun, underCenter, pistol or heavy; others are dropped and counted), a defense preset drawn from the step 2 defense caller's shares for that situation, and generated league-average teams, with a fixed seed. This is how step 4 validates. The tolerances go in data/live/tolerances.json in the project's style (id, label, scope, tolerance, unit, minN, kind), committed before the first holdout run and never changed after.

| Metric (inside run) | In-sample 2016-2023 | Holdout 2024-2025 | Min n |
| --- | --- | --- | --- |
| Mean yards | 0.15 yd | 0.4 yd | 1,000 |
| Median yards | 0.5 yd | 1 yd | |
| Stuffed share (yards 0 or less, fumbles counted at their yards) | 1.0 pp | 2.0 pp | |
| 10+ yard share | 0.75 pp | 1.0 pp | |
| 20+ yard share | 0.5 pp | 0.75 pp (the engine's own tolerance) | |
| Fumble rate | 0.4 pp | 0.4 pp | |
| Yards standard deviation | 10% relative | 15% relative | |
| Binned distribution distance (total variation over bins at most -1, 0, 1 to 10 one by one, 11 to 19, 20 to 39, 40+) | 0.03 | 0.04 | |
| Tail check: 40+ share, and the longest play over 100,000 sim plays | within the real share's 95% interval, widened 2x | same | 50 real plays |
| Situation slices (mean and stuffed share): short yardage (distance 2 or less), red zone (yard line 10 or less), own territory (yard line 70 or more), first down | 0.6 yd, 3 pp | 0.8 yd, 4 pp | 1,000 each |

The tuning set is 2016 to 2023 only; the engine's step 4 in-sample numbers (docs/ENGINE_REPORT.md) are the reference for what the current engine achieves on the same data, and the report shows them beside the spike's. The report also gives the number of tuned knobs against the number of targets.

### Ratings and calls checks

All by simulation, fixed seeds, at least 20,000 plays per arm on one fixed situation set (the in-sample 2016 to 2023 situations), with a 95% interval on the difference. Two league-average teams are the control.

| # | Check | Pass |
| --- | --- | --- |
| K1 | Offensive line: all five OL (and TEs on field) from the 10th to the 90th percentile of the run-block skill and Strength | Mean yards up, stuffed share down, both intervals exclude 0, and the mean change is between 0.5x and 2x of the current engine's change for the same swap (computed by the existing engine on the same teams; the engine is a designed reference, not truth) |
| K2 | Running back: Speed 10th to 90th | 20+ share up, interval excludes 0 |
| K3 | Running back: elusiveness and Agility 10th to 90th | Stuffed share down and broken or missed tackle events up, intervals exclude 0 |
| K4 | Defensive line runStop and Strength 10th to 90th | Mean yards down, stuffed share up, intervals exclude 0, same 0.5x to 2x band |
| K5 | Linebackers tackling 10th to 90th | 10+ share down, intervals exclude 0 |
| K6 | Each rating above, one at a time, shows a visible effect on at least one measured class (the engine's fun rule D6) | A rating with no visible effect is reported for cutting, not left in |
| K7 | Box count: the 13 presets' fronts, 6 in the box against 8 in the box, same everything else | 8 raises the stuffed share and lowers the 4 to 9 share; and the direction matches the pbp split on `defenders_in_box` in training seasons within the same situation bins (about three quarters of plays have the field, DATA.md); the size of the sim's gap is within 2x of the real gap |
| K8 | The matchup table's documented run cells (docs/MODEL.md: Run Stuff and Goal Line more stuffs, light boxes fewer stuffs and more 4 to 19) | Same directions in the spike, without reading that table |
| K9 | Centering: two league-average teams, every formation and preset weighted by the step 2 callers | Class shares match the K = 4 replay of real plays within the in-sample tolerances (this is the realism check, restated for ratings) |

### Speed

Measure on Joseph's machine (command and machine recorded in PERF.md by the engineer) over 100,000 plays from the in-sample situation set, two modes: headless (no per-tick record kept beyond events) and recorded (full record for the viewer). Report mean, median and p99 microseconds per play.

- Projection: headless season = 285 games (272 regular season plus about 13 playoff games) x 150 snaps x cost. 10,000-game calibration = 10,000 x 150 x cost. Every snap is priced at the inside run's cost, then a second figure doubles it for pass plays, which move more players for longer.
- Budget and pass line (proposed): headless mean at most 300 microseconds per play (45 ms per game, 12.8 s per season, 7.5 minutes of sim per 10,000 games, before the existing 7.5 ms per game for everything else). Stretch: 150 microseconds. p99 at most 1.5 ms. Recorded mode at most 5 ms per play (the snap budget in PERF.md is 100 ms).
- Fail line: headless mean over 600 microseconds, or p99 over 3 ms.
- Between 300 and 600: conditional, go only with a written lever plan (below).
- If it fails: one profiling pass, then only these levers, each measured: fewer simulated bodies (players far from the play move on a scripted path and become live only when within a data radius, scripted bodies never decide anything), 10 Hz ticks, early exit once the carrier is clear of all defenders, and typed-array state. If still over 600 microseconds the verdict is stop or hybrid (go/no-go).
- The current game gate is 25 ms per game (PERF.md C9). A full live engine would exceed it; whether to relax it is Joseph's call after the spike (resolved question 5). The spike does not change PERF.md's gates.

### Determinism

- Same seed, same input: byte-equal `LiveRun` and record (compare the 64-bit pattern of every position as an integer, not a rounded print).
- A golden digest of 1,000 fixed plays is committed. It must match on Joseph's machine (arm64) and on CI. STATUS.md already notes the franchise soak digests are unverified on arm64, so this check is a real risk, not a formality.
- Different seed changes at least one play of 1,000.
- No file in packages/sim/src/live imports the DOM, the app, zod or any banned Math function (test).

### The manual-mode seam

```
interface Controller {
  decide(view: PlayerView): Intent;
}
interface Intent {
  move: { x: number; y: number };   // desired direction, length 0 to 1 (effort), clamped by the sim
  action: "engage" | "shed" | "tackle" | "cut" | "juke" | "power" | "dive" | null;
  target: PlayerId | null;          // the defender engaged or tackled
}
```

`PlayerView` is a read-only snapshot of what a person could see at that tick: tick number, the player himself (position, velocity, facing, status, cooldowns), every other player's position, velocity, side and whether he has the ball, the ball, the line of scrimmage, and his own assignment text. It carries no `Rng`, no future state, no other player's ratings and no result. The sim, not the controller, resolves every contest. Rules the seam fixes now:

- Controllers sit outside the sim's pure `step(world, intents) -> world`. A later human controller feeds intents into the same `step`.
- Control can change owner at a tick boundary (`controllerFor(playerId)` is read each tick).
- Every tick's validated intents are stored in the record, so any play, including a human-steered one, replays exactly from seed plus intents.
- AI controllers draw no randomness. Variation comes from the snap-time draws and the sim's contests only.
- Lockstep: `step` waits for all intents. How a human's late input is defaulted (AI continues) is a later decision and is not built.

Tests: a scripted test controller that always returns a fixed intent replaces the AI for one player and changes only that player's path and what follows; replaying a recorded intent stream reproduces the play exactly.

### The why line (sim events only)

The sim emits typed events with player ids and the tick: `holeOpened`, `blockBeaten`, `cut`, `bounce`, `missedTackle`, `brokenTackle`, `stuffed`, `bigHit`, `fumble`, `touchdown`, `safety`. A `why` template set in data/live/why.json has slots that bind only to event fields. The decisive event is the one with the largest swing in the carrier's forward progress between it and the next event (the sim computes and stores the swing), ties broken by a fixed order in why.json. A play with no event gets a plain "gained N" line, never an invented cause. Rendering fails with a typed error if a slot has no value, as in the engine.

### Display (dev only)

The sim's `record` is the display contract: `{ version, seed, tickMs, players[{ id, side, position, slot }], ticks[{ positions, ball{x,y,carrierId}, status, events[] }] }`, positions in a line-of-scrimmage frame (x across, y downfield). Minimum to watch a play:

- An adapter in packages/app (new file) turns the record into the dense keys the existing field code draws, interpolating the 50 ms ticks linearly to 25 ms, and flips to the app's frame.
- A dev-only entry (a separate Vite page, for example packages/app/dev/live-play.html, not linked from the game and left out of the production build input) with: the seed shown, a situation and call picker (formation, preset), a "same call, new seed" button, a scrub bar using the existing scrubber, and the why line.
- timeline.ts, the animator and the shipping flow are not edited. A test checks the production build output contains none of the live code, and that the dev page imports the sim only through the record.

### Penalties later (not built)

Pre-snap fouls (false start, offside, delay) stay as the engine draws them before the snap, with a `noPlay`, and never enter the live sim. In-play fouls (holding, face mask, illegal block) would become events inside a contest, for example a blocker who is losing a leverage contest holds with a probability set so the per-snap rate equals the fitted rate in data/engine/baseline.penalties.json. Enforcement stays the step 3 machine's. None of it is built or gated in the spike.

### Realism versus fun

| Pull | Realism says | Fun option (offered) |
| --- | --- | --- |
| Most real inside runs are 1 to 3 yards (about 40%) | Keep it | Keep the number, make the play look contested: the pile moves, the back falls forward, a stiff arm. Never turn small gains into bigger ones. |
| Real tackles are quick and clean | Quick | A data dial lets broken and missed tackles appear a little more often and the wrap threshold run a little longer, so a play has a moment. Allowed only inside the realism tolerances; outside them it is a labeled fun setting that Joseph approves. |
| Real defenses almost never leave a 40-yard lane | Rare | Leave it rare (tails are real, never flattened). Make a long run readable: show the hole opening and the one defender who got beaten. |
| Linemen mostly push in place | Static | Let the pocket of bodies visibly move and a defender visibly lose; this is display of events the sim produced, no extra outcome. |
| Same call, same average | Allowed | Same call must still tell different stories (fun measure F1). |

## Milestones

Each is shippable alone and goes through code-reviewer and test-writer. 1 first; 2 can start once the record format is fixed in 1; 3 needs 1; 4 needs 2 and 3.

### 1: world, physics, determinism, record

Players move from scripted assignments to a simple outcome (carrier runs, nearest defender wraps). No calibration yet.

| # | Criterion | How it fails |
| --- | --- | --- |
| 1.1 | `runLiveInsideRun` returns a `LiveRun` for all 4 formations and all 13 presets, 22 players on the field from personnel.json, every slot filled from a generated team. | A combination throws, or a slot is empty. |
| 1.2 | Same seed and input give an identical record at the integer bit level over 1,000 plays; a different seed changes at least one. | Any difference, or no change. |
| 1.3 | A grep test finds no banned Math function or `Math.random` in packages/sim/src/live; the live folder imports no DOM, app or zod code. | A banned call or import. |
| 1.4 | Golden digest of 1,000 plays matches on Joseph's machine and CI. | Digest differs across machines. |
| 1.5 | Physics invariants over 5,000 plays, every tick: no player exceeds his top speed x 1.0 plus the accel limit, no player leaves the field except the carrier going out of bounds, no heading reversal over 120 degrees within 2 ticks for a non-contact player, positions finite. | Any violation. |
| 1.6 | Every play ends: whistle within the 280-tick cap, with `endState` set. | A play without a whistle. |
| 1.7 | The `Controller` and `Intent` types exist; the scripted-controller test and the intent replay test pass (seam section). | Either fails. |
| 1.8 | First speed numbers for both modes are written to the report. | Missing. |
| 1.9 | `resolvePlay` and every existing test are unchanged and green; no existing file edited except new exports or the dev entry. | An existing test changes. |

### 2: viewer

| # | Criterion | How it fails |
| --- | --- | --- |
| 2.1 | The dev page draws a spike play on the existing field with the seed, scrub and why line; "same call, new seed" gives a different play. | Not drawn, or same play. |
| 2.2 | The adapter output has 25 ms keys for 22 players and the ball, and a record from milestone 1 draws without error for all 52 formation-preset pairs. | An error. |
| 2.3 | The production build contains none of the live sim or the dev page (test on build output); `timeline.ts` is unedited. | Live code in the build. |
| 2.4 | The viewer decides nothing: the adapter and page contain no Rng and no outcome logic (import test). | A violation. |

### 3: mechanics, events, calibration

| # | Criterion | How it fails |
| --- | --- | --- |
| 3.1 | Blocks, carrier reads, tackle contests, fumble and the event set above are in; every event carries ids and a tick. | An event type never emitted over 20,000 plays, or one without ids. |
| 3.2 | tolerances.json is committed before the first holdout run, its hash is in the report, and DECISIONS.md records the commit before the run. | Edited after a result. |
| 3.3 | In-sample (2016-2023) table above passes every gate, with predicted, actual, n, 95% interval, tolerance and status per metric. | A gated miss. |
| 3.4 | The number of tuned knobs, the fit method and the number of evaluations are in the report, and the knob values are in data/live/inside-run.json. | Missing, or a number in code. |
| 3.5 | Tail and variance: SD, 40+ share and longest play per the table; the sim's play outcomes are not clustered near the mean (binned distance gate). | Tail shrunk. |
| 3.6 | A `LiveRun` converts to a `PlayResult` that step 3 `applyPlay` accepts on 10,000 generated scrimmage states, including touchdown at the goal line, a safety from the own 1, and a lost fumble. | Any `GameRuleError`. |

### 4: ratings, calls, holdout, fun, report

| # | Criterion | How it fails |
| --- | --- | --- |
| 4.1 | K1 to K9 pass as defined. | Any gate fails. |
| 4.2 | The 2024-2025 holdout is run once; every metric reported with the table's holdout tolerance; the command exits non-zero on a gated failure after writing the report. | A silent miss, or a second tuning run. |
| 4.3 | Speed: final numbers, the projections and the verdict against the pass and fail lines are in the report. | Missing. |
| 4.4 | The fun measures below are computed and reported over 2,000 plays each. | Missing. |
| 4.5 | The why line: every phrase in a sentence names an event present in that play's record with the same ids (10,000 plays); a template with an unbound slot throws, never falls back. | A phrase with no event. |
| 4.6 | The playtester's report (plan below) is attached. | Missing. |
| 4.7 | docs/MODEL.md gets a short "Live play spike" section with each part labeled fitted, designed or mixed; docs/DECISIONS.md gets one entry per designed choice here; the go/no-go verdict is written in the report. | Missing or mislabeled. |

### Fun measures

Measured by the sim, over 2,000 plays per case.

| # | Measure | Threshold (designed, Joseph may change) |
| --- | --- | --- |
| F1 | Variety, same call: 200 seeds on one fixed situation, call and pair of teams. | Yards SD at least 3.0. At least 4 of the decisive event types each appear in 5% or more of plays. Lane choice (A left, A right, B left, B right, bounce) has no lane over 60%. |
| F2 | Readable moments: plays with at least one of `holeOpened`, `cut`, `brokenTackle`, `missedTackle`, `bigHit`, `blockBeaten`. | At least 70% of plays have one. At most 4 in 95% of plays. Mean gap between moments at least 0.3 s. |
| F3 | No dead motion: a live player below 0.5 yd/s for over 1.0 s while not engaged, not down and the ball alive. | Zero in 99% of plays; none for the carrier or the nearest 3 defenders. |
| F4 | No confusing motion: bodies overlapping while not engaged, carrier direction flips of over 90 degrees more than twice, a tackle that happens with the nearest defender over 1.5 yd away. | Zero overlaps (bodies under 0.4 yd apart), flips at most 2, zero distant tackles. |
| F5 | Pace: whistle time after the snap. | Median 2.0 to 3.0 s, 95th percentile under 6 s, none under 1.0 s. |

Needs a human (cannot be measured here): does the hole opening read at a glance, does a stuff feel earned, does a broken tackle feel good, is it fun to watch the 40th play, does it look better than the current animation, does motion look like football. Joseph is the judge on these.

### Playtest plan (for the playtester agent)

1. Headless first: run the F1 to F5 and K1 to K9 reports, then a soak of 100,000 plays across all 4 formations x 13 presets x 4 situations (own 25, midfield, red zone, goal to go) with random generated teams. Record crashes, stuck plays, NaNs, impossible results.
2. Watch plays on the dev page: 20 plays in each of four cases (1st and 10 midfield, 3rd and 1, goal to go, a strong line against a weak defense and the reverse). For each, write: what happened, whether the why line matches what was drawn, anything that looked wrong (floating bodies, sliding, teleporting, standing around, a tackle with nobody near).
3. Same call ten times: note whether the plays feel different and whether the differences are readable.
4. Blind A and B: 10 plays from the current engine's animation and 10 from the spike, shuffled, same calls and situations. For each rate "I can tell why it gained that" yes or no, and "something looked wrong" yes or no.
5. Pass bar for the report (Joseph decides): at least 70% "can tell why" on spike plays and no worse than the current animation, "looked wrong" at most 10% of spike plays and no worse than the current, no play with a physically impossible motion. Include 5 clips the playtester picked as best and 5 as worst, as seeds.

### Amendments from the milestone 1 and 2 review (lead, 2026-12-12)

- The tick cap is 280 ticks (14 s), see Locked decision 3. A capped play ends as `whistled` (or `safety` when the ball is behind the own goal line), never tackled or out of bounds, since nothing happened that those words claim.
- The reaction delay is applied by the AI controller, not by the step. A human-steered player reacts as fast as the person does. That is intended for manual mode; Awareness affects AI-controlled players only.
- The spike is excluded from the shipping build's sim code hash (`simCodeHash` in packages/app/vite.config.ts), so spike edits never mark existing saves as older. Locked decision 1 (no existing behavior changes) needs it.
- The controller's view is a copy: nothing a controller does to it can change the play, the data or another controller's view.
- Intent validation is idempotent: validating an already-valid intent returns the same bits, and any finite move direction clamps to a unit vector.

### Amendments from Joseph's milestone 4 rulings (2026-12-25)

- F1 is measured on 2,000 seeds, not 200, and its event types are the decisive event (the one the why line opens with), not events present in the play.
- The built-in AI may read the world directly when its decisions are the same to the bit. Every other controller keeps the copied view.
- K1 and K4 keep their 0.5x to 2x band; a larger effect is a defect to tune down.
- The why line's decisive event is credited to the side that won it, in place of the largest swing: an offensive event is worth the yards to the next offensive event (or the whistle), a defensive one the yards the play fell short of par (why.json `par`), and `blockBeaten` counts only for the man who made the stop (docs/DECISIONS.md, "Milestone 4: three trial changes approved for the re-tune").
- Dime Cover 0 Blitz's front has 6 in the box, not 7, so it stays a light box against the run (K8).
- F4 and F5 are locked after Joseph watched the 20 plays. F5 was 3.5 to 6.0 s, under 8 s and none under 2.0 s; he said the length felt right at a 2.25 s median. F4 counts bodies under 0.4 yd apart, not a touch. Neither changes after the re-tune.
- The handoff must read as a handoff: the back and the quarterback meet, and the ball does not jump over a yard in one tick.
- Added 2026-12-26: a play also ends `whistled` when the runner has made no more than 0.25 yards of forward progress in 1.0 s after the handoff and moved no faster than 2 yards a second on any tick of it (added the same day: a back running sideways or back is not whistled), at his forward progress (a safety behind his own goal line). `tickCapped` stays true only for the 14 s cap. The event is `tickCap` for both, marked `stopped` for this one, and only the stopped one is told in the why line.

## Edge cases that are reachable

- Goal-to-go and short field: a carrier crossing the goal line is a touchdown at the goal line, forward progress is capped by the end zone; a back at the own 1 stopped behind the goal line is a safety.
- Heavy with three tight ends and no wide receivers: all slots must still fill from a generated pool (personnel.json: heavy has 6 OL, 3 TE, 1 RB).
- Run Stuff and Goal Line fronts: 8 or more in the box; no gap is left unmanned only by accident, so a 20+ run is rare but possible (tails stay).
- Prevent and Dime on an inside run: a very light box; the carrier can reach the second level fast, and the defense's deep players must still arrive and tackle.
- A fumble at the pile: recovery draw is simple; no tick after it moves the ball.
- A play with no contact event at all (carrier untouched to the goal line): the why line says only that.
- Carrier out of bounds on an inside run (rare): ends the play at the spot; counted in the pbp the same way.
- A lineman and a defender both at the same spot at the snap: alignment data must be non-overlapping (test).
- Tick cap reached with the ball alive: whistled at forward progress, counted and reported (expected to be near zero).
- Empty formation has no back: excluded; the spike reports the share of step 2 caller `insideRun` calls that are Empty so the gap is visible (resolved question 6).
- Real plays with an unknown formation are dropped from validation and the count is reported.

## Dependencies and sequencing

1. Milestone 1 and the record format first. 2 and 3 in parallel after that. 4 last.
2. Tolerances (data/live/tolerances.json) and the speed budget are confirmed by Joseph and committed before milestone 3's first in-sample calibration run, and before any holdout run.
3. After milestone 4: playtester (CLAUDE.md: after any sim or balance change), then the go/no-go below. If go, a full-rebuild spec is a separate task.
4. The real run data comes from the existing pipeline cache; CI runs fixture tests and a committed summary, as the engine does.

## Locked vs likely to change

Locked: beside not instead; pure sim, one Rng, fixed tick; no banned Math in the sim step; one controller interface; why from events only; balance in data; no tuning on 2024 or 2025; inside runs only; tolerances committed before the holdout run.

Likely to change: tick rate, the mechanics inside a contest, every knob value, fronts and alignments, event names, the fun thresholds, the speed numbers, the ratings-to-physics tables.

## Resolved questions (Joseph, 2026-12-11)

Joseph answered "Accept all": each recommendation below is the decision.

1. Resolved: new schemas. data/live/*.json (inside-run, fronts, alignments, tolerances, why) are new schemas, and the project asks first. Recommend yes, versioned 0 and spike-only, zod in packages/shared as for other data.
2. Resolved: tick rate. 20 Hz (50 ms) is proposed as a speed and smoothness trade. 25 ms would match the viewer's keys, at about twice the cost. Recommend 20 Hz.
3. Resolved: the pbp field does not cleanly pick out "between the guards". The mapping is `run_location` of `middle` or `run_gap` of `guard`, and the gap values the project uses are only guard, tackle and end (data/caller/config.json), so A gap against B gap cannot be separated and a run listed as guard-gap but to the left or right is included. The spike matches aggregate yards for this union only. Decision: close enough for the spike; revisit at go. Narrowing it would be a pipeline change, not part of this spike.
4. Resolved: no tracking data. Only the yard-level result and `defenders_in_box` can be checked, so blocking, shedding and tackling mechanics are designed. NFL tracking data (for example Big Data Bowl releases) could ground them; availability and license are not checked here. Recommend not for the spike, revisit if it is a go.
5. Resolved: the speed gate. The game gate is 25 ms per game and the spike's own pass line is 300 microseconds per play. A full live engine breaks the game gate. Recommend: keep the spike line, and decide the new game gate only after the spike, with measured numbers.
6. Resolved: Empty formation has no running back, and the callers can still produce `insideRun` from it. Recommend excluding it in the spike, reporting the share, and deciding the rebuild's handling then (a quarterback run, or the caller stops offering it).
7. Resolved: fumbles. Rate and lost share are in; there is no loose-ball motion. Recommend yes, rate only.
8. Resolved: the fun thresholds in F1 to F5 and the playtest pass bar are designed guesses. Recommend Joseph watches 20 plays himself (about 15 minutes) before the thresholds are fixed, and that the thresholds are then written into the report and not changed after.
9. Resolved: dev page placement. Recommend a separate Vite entry under packages/app/dev, excluded from the production build input, over a runtime flag, so a flag cannot leak into the shipping flow.
10. Resolved: tolerances. The in-sample numbers are tighter than the engine's (the sim is tuned there); the holdout numbers are the engine's own. Decision: confirmed as written; committed before the first calibration run and not changed after.

## Go / no-go

**Go (spec the full rebuild)** needs all of:

- In-sample and holdout realism gates pass, including the tail and variance gates, and the situation slices. Only Joseph-approved deviations count as passes.
- K1 to K9 pass: ratings and calls move the distribution in the right direction, by an amount inside the 0.5x to 2x band of the current engine, and every rating tested has a visible effect.
- Determinism: golden digest matches on both machines; no banned Math in the sim.
- Speed: headless mean at most 300 microseconds and p99 at most 1.5 ms, with the projected season and 10,000-game run written down.
- F1 to F5 pass, and the playtest meets its bar: spike plays are at least as readable as the current animation and Joseph, after watching, says they are more fun.
- The seam is exercised: the scripted controller and intent replay tests pass.

**Rethink** (do not rebuild yet) if any of:

- Speed is 300 to 600 microseconds, or only passes with the lever plan above. Then spec a hybrid first: the live sim runs only when a person watches or steers (manual mode and the viewer), while the current engine stays the calibrated source for headless games.
- One holdout gate misses by less than 1.5x its tolerance, or the playtest is mixed.
- Realism passes only by tuning that kills variety (F1 fails): rethink the mechanics, not the thresholds.

**Stop** if any of:

- Mean, stuffed or 20+ gates miss the holdout by more than 1.5x tolerance after the knob budget in the report, or the tail is flattened (40+ share below half the real).
- Ratings or box count have no visible effect without breaking calibration.
- Speed over 600 microseconds mean or 3 ms p99 after the lever plan.
- Determinism cannot be held across the two machines.
- Joseph, watching, finds spike plays less fun or less readable than the current animation.

## Questions for Joseph, with recommended answers

Answered 2026-12-11: Joseph accepted every recommended answer ("Accept all").

1. Approve the new data schemas for the spike? Recommend: yes, spike-only.
2. Is the in-sample and holdout tolerance table (and speed budget of 300 microseconds) acceptable to commit before the first run? Recommend: yes.
3. Is the pbp union (middle or guard) close enough to "between the guards"? Recommend: yes for the spike, revisit at go.
4. Exclude Empty from the spike? Recommend: yes, report the share.
5. Allow "fun dials" that sit inside the realism tolerances without asking, and require your approval for any outside them? Recommend: yes.
6. Keep fumbles in, rate only? Recommend: yes.
7. Will you watch 20 spike plays on the dev page before thresholds are fixed? Recommend: yes.
8. Tracking data as a grounding source later? Recommend: not now.
9. Dev page as a separate Vite entry, excluded from the shipping build? Recommend: yes.
10. If speed lands in the middle band, would you accept a hybrid (live when watched or steered, current engine for headless games)? Recommend: yes, if the go criteria otherwise hold.
