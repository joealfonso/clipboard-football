# M2: AI coach clock sense

Status: approved by Joseph, 2026-12-25, with the recommended answers to the open questions. R4's end-of-half kick added at Joseph's request, 2026-12-26 (last section). Since coach styles were merged (2026-12-27), "the average coach" below is each team's own coach where styles are on: the layer goes over the style, and choosing again asks the styled coach (docs/MODEL.md, "Clock sense layer").

## Goal

AI-coached teams stop making late-game and pre-halftime clock decisions that real NFL teams don't make, so close games end believably. For Joseph and players of quick play and franchise mode.

## Design

A "clock sense" layer wraps the average coach and overrides a few decisions. It is on for every AI-called team in quick play and franchise, including AI v AI games, off in the calibrated baseline, and never decides for a human. Weak side: calibration no longer measures exactly the coach you play against, so the in-sample measures also run with it on (C9, C10).

## Non-goals

- Changing the average coach, its fitted tables or the Python mirror.
- Defensive timeouts (may be handled in the shorter-games session, PR 53).
- Row 7, a leader's Q4 timeout after its kneel (question 2). Fixture 2026/148 stays as it is.
- Row 1b and the findings' "reported" rows (tied kneel then play, long Q2 kneels): measured only.
- Every end-of-regulation no-kick. R2 covers only tied teams with a timeout (26 in 10,000 games) of a broader count (179 in 4,000).
- Holdout runs, new tolerances or known deviations, 2024 or 2025 data.

## Schema change (approved by Joseph, 2026-12-25)

Conditions and thresholds go in a new file, `data/game/clock-sense.json`, with its own zod schema, so no file pinned by the calibration summaries changes and no holdout pin goes stale. No save field: the layer is a constant, like `PLAY_STANDOUTS`. If the build needs an edit to the import graph of `scripts/game/calibrate.ts` or to a pinned data file, the engineer stops and asks.

## Rules

"Range" is yards to the opponent's goal. Time is at the snap, or at the timeout decision. Real counts are regular season 2016-2023 (2,095 games), from throwaway scripts; milestone 0 must reproduce them.

| Id | Condition | What the coach does instead | Real count behind it |
|---|---|---|---|
| R1 | Q4, tied or down 1-3, 4 s or less, range 42 or closer (40 before milestone 0), any down | Kicks a field goal, whatever it had chosen | 118 of 118 non-spike calls were field goals |
| R2 | Q4 or OT, tied, own timeout left, range 42 or closer, the pre-snap run-off would end the quarter | Calls a timeout before 0:00, as trailing teams already do | No real tied team seen letting it expire; both real tied cases with a timeout ended on a play (very thin) |
| R3 | Q2, offense's own previous snap was a kneel | Offense calls no timeout | 0 after 677 kneels |
| R4 | Q2, range 42 or closer | No kneel | 0 kneels in 5,623 snaps there in the final 60 s |
| R5 | Q4 or OT, leading by 1-8, 4th down, more than 10 s left | No kneel | 0 kneels; denominator from milestone 0 |
| R6 (conditional) | Q4, down 1-3, range 42 or closer, no own timeout | No kneel | Not yet counted. Build only if milestone 0 counts exactly 0 real kneels in this state; otherwise drop R6 |

For R4 to R6, "no kneel" means the coach chooses again from its own shares with the kneel removed, and only when it had chosen a kneel. If nothing else is left on 4th down, it kicks a field goal when the make chance is above 0, never a fallback punt from range.

R1's kick must have a make chance above 0 in the engine (today that is range 51 or closer, so 40 always qualifies). R1 replaces a spike too: kicking now is no worse than spiking and then kicking.

## When two rules meet

- R2 then R1: after the timeout, 4 s or less means the kick; more means a normal call.
- R1 beats R6, so R6 only matters above 4 s.
- R2 adds tied teams to the existing trailing 1-8 clock-out timeout.
- R3 and R4 compose: R4 removes Q2 kneels in range, R3 handles the ones left. R5 (leading) and R6 (trailing) never overlap.
- Existing masks stay. The late-kneel mask already removes every Q4 and OT kneel when down 3, and down 1-2 with more than 47 s left outside the opponent's 20. So R6 can only change down 1-2.

## Milestones

Each ships on its own branch and goes through code-reviewer and test-writer.

### 0: rebuild the counts (no rule code)

Real-side pipeline command and sim-side script, both in the repo. Sim samples: 10,000 games (league seeds 2026 and 1-9, game seeds 1-1000) and 4,000 (2026, 1, 2, 3).

| # | Criterion | How it fails |
|---|---|---|
| 0.1 | Both sides reproduce every row in the table below from `m2/playable` d525f20. Any difference is written down with its reason. | A row missing or unexplained. |
| 0.2 | Every rule records its real denominator (snaps or dead balls in its condition) and its real contrary cases, in MODEL.md. | A rule without both numbers. |
| 0.3 | Real counts are also given for: R1's state by call type including spikes; range 41-42 and 43-51; R1 and R2 states in overtime; row 6 split by own timeouts and by score; end-of-regulation no-kicks split by cause (call, run-off, timeouts left). | Any split missing. |
| 0.4 | The real side reads 2016-2023 only, is byte-identical on rerun, and has one positive and one negative hand-made case per measure. | A 2024 or 2025 row, a diff, or a wrong count. |
| 0.5 | If a rule's real contrary count is not 0 (R1, R3, R4, R5), work on that rule stops and the lead gets the cases. | Rule built anyway. |

Rows to reproduce:

| Row | Measure | Sim | Real |
|---|---|---|---|
| 1 | R1 state: field goals / non-spike calls | 25 of 104 (4k) | 118 of 118 |
| 1b | Same, 5-8 s | 9 of 63 (4k) | 38 of 48 |
| 2 | Regulation ends, tied or down 1-3 in range, no kick | 179 (4k) | 11 |
| 2b | Of those, tied with a timeout, run-off hit 0:00 | 26 (10k) | 0 |
| 3 | Q2 own timeout after own kneel | 1,585 (10k) | 0 |
| 4 | Q2 kneel in range | 808 (10k) | 0 |
| 5 | R5 state kneels | 14 (10k) | 0 |
| 6 | Down 1-3 in range kneels, then no kick | 21 (10k) | 0 |
| 7 | Q4 leading, own timeout after own kneel | 175 (10k) | 20 |

### 1: the layer, headless (not wired into the game)

| # | Criterion | How it fails |
|---|---|---|
| C1 | Layer off: every outcome digest of the 10,000 in-sample games equals the baseline's. `calibrate.ts`'s code hash and pinned file hashes are unchanged. | Any digest or hash differs. |
| C2 | Layer on: every game in which the layer changed no decision is byte-identical to the same game with it off. The layer reports each change with its rule id. | A game with no reported change differs, or a change goes unreported. |
| C3 | Same data, league seed, game seed and calls give a byte-identical record on two runs with the layer on. The log carries the seeds. | Any difference. |
| C4 | R1 fixtures, state captured with the layer off, then given to the layer: 1/24 (tied 17-17, 0:01, 3rd and 5 at opp 8), 1/47 (down 3, 0:03, opp 32), 1/128 (down 3, 0:01, opp 27). Each kicks on 1,000 RNG draws. | Any other call. |
| C5 | R3: 2026/36 (Q2, kneel at own 32) calls no own timeout. R4: 2026/50 does not kneel. R5: 2026/229 (up 2, 1:17, 4th and 13 at own 40) and 2026/273 (up 2, 1:10, 4th and 9 at own 44) do not kneel. R6, if built: 2026/100 (down 2, 0:05, 3rd and 11 at opp 34, 0 timeouts) does not kneel. R2: a fixture found in milestone 0 calls a timeout with time left. | Old behavior on any draw. |
| C6 | Each rule has a neighbouring state where it does not fire: R1 at 5 s, at range 43, down 4, in Q2 and in OT; R2 with 0 timeouts, at range 43, leading; R3 in Q4; R4 at range 43; R5 at exactly 10 s, up 9, 3rd down; R6 with a timeout. | The coach's decision changes. |
| C7 | Human calls: with a human seat, defense on Played or Auto, no change is ever reported for the human's team, and a human kneel, timeout choice or Normal-tempo run-off in an R state is exactly what it was with the layer off. | Any change attributed to or altering the human's choice. |
| C8 | After rows, same seeds, layer on: in each built rule's condition, sim count of the forbidden decision is 0 (rows 2b, 3, 4, 5, and R6's state) and R1's kick share is 100%. A before (off) / after (on) / real table covers all rows, both samples, including rows 1b, 2, 6 and 7, which are reported without a pass rule. | A nonzero count, or a row missing. |
| C9 | In-sample 10,000-game calibration with the layer on: every gated metric that passes with it off passes with it on, and every accepted miss is at or better than its value with it off. The committed summaries are not overwritten. | A gate lost or an accepted miss worse. Goes to Joseph with both values and the league-seed spread. |
| C10 | The step 5c and 5d checks, same rule as C9. | Same. |
| C11 | Postseason soak with the layer on: 1,000 games, 0 ties, 0 invariant violations. Speed stays at or under 25 ms a game. | Any fails. |
| C12 | Conditions and thresholds come from the data file: changing R1's seconds in a test fixture moves the behavior. A malformed file is rejected. | A literal in code, or a bad file accepted. |

### 2: turn it on in quick play and franchise

| # | Criterion | How it fails |
|---|---|---|
| C13 | Both sides of a quick-play setup and of a franchise game (regular season and playoffs, played or simmed) carry the layer. Calibration and `sim:game` baselines do not. | An AI team without it, or a baseline with it. |
| C14 | A game saved before the change is reported as older, not replayed. | It resumes. |
| C15 | Franchise season digests are re-recorded only after showing that, with the layer off, the old digests still match. | Re-recorded without that proof. |
| C16 | playtester reruns the fixtures' seeds and a 4,000-game soak and reports late-game calls no coach would make. | Not run. |

## Reachable edge cases

- No timeouts: R2 does nothing, and time can still run out on a tied or trailing team. Not fixed here.
- Clock stopped: no run-off, so R2 never triggers; the other rules apply. Clock running: rules read the time left after the run-off.
- Two-minute warning: it stops the clock first, so R2 isn't needed.
- 4th down: R1 kicks. Down 4 or more, R1 and R2 do nothing.
- Kick out of range: beyond 40, R1 does nothing, even where the kick is possible (41-51).
- Untimed down after a defensive foul (0:00): R1 applies.
- Offensive pre-snap foul on the kick: R1 re-reads the new spot. If a ten-second run-off would end the game, the existing run-off timeout rule applies.
- R2's timeout runs some clock first, never past 1 s left.
- Halftime: with more than 4 s left, a Q2 team no longer kneeling may run a play or kick, or let the half end without a timeout. At 4 s or less it kicks (last section).
- Tries and kickoffs: no rule applies.

## Dependencies and sequencing

- 0, then 1, then 2. 0 and 1 can start now.
- PR 53 (Auto defense) merged into `m2/playable` on 2026-12-25; milestone 2 wires into its version of `packages/app/src/engine/session.ts` and `franchise.ts`. Every rule is about the offense's calls and timeouts, so a human defense on Auto is unaffected; C7 covers it.
- Milestone 2 waits for PR 57 (edits `loop/session.ts`, `loop/index.ts`, `franchise/games.ts`), where the wiring lands.
- Shipping milestone 2 moves the app's code and data hashes (in-progress games won't resume) and the franchise soak digests.

## Locked and likely to change

Locked: the layer design; off in the baseline; humans untouched; 2016-2023 only; a kneel or timeout rule needs 0 real contrary cases.

Likely to change: R1 and R2 range and seconds, overtime coverage, whether R6 exists, after milestone 0.

## Milestone 0 results (docs/CLOCK_REPORT.md)

These set the conditional answers and override older text above where they differ:

- R1, R3, R4 and R5: 0 real contrary cases. Build them.
- R1 at 41-42: 2 real cases, both field goals, so R1's range is 42. C6's neighbour for R1 is range 43.
- R1 in overtime: 9 real cases, under the 10 needed. Not covered.
- R2 in overtime: 10 real cases, none contrary. Covered, on the thinnest margin the rule allows.
- R6: 7 real kneels in 275 snaps. Dropped, so fixture 2026/100 stays as it is.
- C5's R2 fixture: 1/346 (tied 25-25, 0:02, 3rd and 5 at opp 5, two timeouts; the run-off ends the quarter).

## Questions settled (Joseph, 2026-12-25: each recommendation approved)

1. Layer, or change the average coach? Recommend the layer. Changing the coach costs a new in-sample run, new holdout runs, re-pins, new digests and maybe the Python mirror and golden files. Weak side: calibrated and played coaches differ, and the check is in-sample only.
2. Stop leaders calling timeouts after a Q4 kneel (row 7)? Recommend no: real teams did it 20 times. Weak side: the sim does it nearly twice as often (175 per 10,000 games vs 20 in 2,095), and 2026/148 stays.
3. Do R1 and R2 cover overtime? Recommend only if milestone 0 finds at least 10 real cases and none contrary. Weak side: samples are small and overtime rules changed within 2016-2023, so it will likely stay uncovered.
4. Extend R1 from 40 to 42, matching R2? Recommend only if 41-42 has no contrary case; until then a tied team there can take R2's timeout and not kick. Weak side: very few real cases.
5. OK the new data file and schema? Recommend yes. Weak side: clock rules then live in two files.

## R4's end-of-half kick (added to milestone 2 by Joseph, 2026-12-26)

The milestone 2 playtest found that R4 swaps a kneel for a pass or run even when the half is about to expire: 45 of 47 such snaps at 4 s or less in 3,995 games.

Rule: in R4's state (Q2, range 42 or closer, the coach chose a kneel), with 4 s or less left in the half, range 3 to 42 and a make chance above 0, the coach kicks a field goal on any down. Above 4 s, and at the 1 and 2, R4 is unchanged: no kneel, the coach chooses again. It is reported as R4. The seconds and the nearest range are data, in R4's entry in `data/game/clock-sense.json`, so the schema gains required fields for them.

Why the 3 (Joseph, 2026-12-26): E1 stopped the build. Real field goals were 408 of 444 calls overall (91.9%) but 61 of 81 (75.3%) at range 1-10, under the bar. The miss is at the goal line: 7 of 24 at the 1, 6 of 8 at the 2, 22 of 22 at 3-5, 26 of 27 at 6-10. From 3 to 42 it is 395 of 412 (95.9%). The cutoff was picked after seeing these counts, so it is designed, not a test the rule passed, and the 2 rests on 8 plays.

Not included: a Q2 snap at 4 s or less where the coach itself chose a pass or run. That is older behavior, counted here (E1, E4) and left for Joseph.

| # | Criterion | How it fails |
|---|---|---|
| E1 (missed as first written, settled above) | Before any rule code, the real side counts calls by type at Q2, 4 s or less, range 42 or closer, 2016-2023, split by range (1-10, 11-42) and score, with one positive and one negative hand-made case. If field goals are under 90% of non-kneel, non-spike calls overall or in either range group, work stops and the lead gets the numbers. | Rule built without the count, or against it. |
| E2 | In the state, with the coach choosing a kneel, it kicks on 1,000 RNG draws, on 1st to 4th down, at 0 to 4 s, at range 3 and 42, tied, ahead and behind. | Any other call. |
| E3 | Neighbours keep today's behavior: 5 s left, range 43, range 2 and 1 (no kneel, another call), Q4, and a pass or run the coach chose itself. The seconds and the nearest range come from the data file, and a file without either is rejected. | A changed decision, a literal in code, or a bad file accepted. |
| E4 | C1 to C3 and C7 still hold. C8's rows, C9, C10 and C11 are rerun with the same seeds and shown beside milestone 1's accepted values, with the count of Q2 snaps at 4 s or less in range by call, layer off and on. | A gate lost, or an accepted miss worse than milestone 1's accepted value. Goes to Joseph. |
| E5 | C13 to C15 are rerun: the layer-off digests still match, then the layer-on ones are re-recorded. The roster balance and training checks run again with the layer on. | A gate that passes off and fails on. Goes to Joseph. |
| E6 | The playtest seeds that hit the gap (2026/700481, 760001/702691, 760001/702620) kick, and the soak's count of kneels swapped for a pass or run at 4 s or less, range 3 to 42, is 0. | Any left. |
