# Strip-sack yards: count the sack, not the return (M2 fix)

Status: built 2026-11-16, checked 2026-11-20 (playtest, see Results). Amended 2026-11-20: the fumble spot's upper clamp is 99, was 100 (Change 1 and 2). Small fix, sim and box score only. No new draw, no schema change, no data change.

## What was reported

The animation measured raw sack plays up to 20.8 s, with the play ending 40 to 90 yards behind the line, on four app games (`packages/app/test/support.ts` `playGame(seed, human, seed)`, league seed 2026): seed 34 play 101, seed 333 play 152, seed 502 play 34, seed 747 play 129.

## Diagnosis (evidence)

- All four are strip-sacks the defense recovered and returned for a touchdown: `kind: "sack"`, `turnover: "fumble"`, `end: { spot: -1, possession: "defense" }`, `touchdown: true`. The engine is right about the outcome. The 40 to 90 yards is the defense's fumble return, from the line to the offense's own end zone. Seed 34: line at the 44, end at -1, so 45 yards.
- Non-turnover sacks are fine. Over 1,000 headless games (league seed 2026, seeds 1 to 1,000), 4,928 sacks without a turnover range from 0 to -25 yards.
- The engine already has the right sack loss. A pooled tuple is `(y, flags, ty, ry)`. On a lost fumble the pipeline (`pipeline/engine/classes.py`, `add_outcomes`) sets `y = 0`, `ty = yards_gained` (the yards to where the ball came loose, which is the sack loss on a strip-sack) and `ry = fumble_recovery_1_yards` (the return). `physicalScrimmage` builds the end spot as `los + ty - ry`. Then `ty` is dropped. It reaches only the close-call marker (`fumbleSpot` in `finishRunPass`), never `detail`.
- The box score books the return as sack yards. `physicalYards` (`packages/sim/src/loop/box.ts`) returns `end.spot - los` whenever the defense ends with the ball. On seed 34 play 101 that puts 44 sack yards on the team box and on the passer's line. The same goes for a run fumbled and returned (the return is counted as rushing yards) and for a caught pass fumbled and returned (counted as passing yards).
- The app already reads `detail.fumbleSpot` (`packages/app/src/engine/types.ts`, used in `timeline.ts` for the QB's sack spot and the loose ball). The engine never sets it, so the app falls back.

So it is a fumble return counted as the sack loss. It isn't a sign error, a bad recovery spot or a safety.

## Change

1. Engine (`finishRunPass`): on a lost fumble (tuple flag `FUM_LOST`) that stands as drawn (not replaced by a foul paired with an incompletion), set `detail.fumbleSpot = clamp(los + ty, 0, 99)`, in the offense's frame. No new RNG draw, so every game outcome for every seed is unchanged.
   The clamp is 0 to 99 (amended 2026-11-20, was 0 to 100). It is a designed counting rule, decided by the lead on 2026-11-20 from the playtest, not fitted. A lost fumble that stands was not a touchdown, so the ball came loose short of the goal line. 99 (`FIELD_LENGTH - 1`) is the bound the engine already puts on the defense's dead spot (`physicalScrimmage`). The playtest found 197 of 8,666 standing lost fumbles in 10,000 games with `fumbleSpot` 100, the goal line, on a play that was not a touchdown. Example: seed 98 play 22 (headless, league seed 2026), a run from the 99 booked +1 with the defense's ball at the 99. The lower bound stays 0, because a ball lost in the offense's own end zone is real.
   A two-point try that loses a fumble carries it too (the box score skips tries, the app can use it). A close call's alternative with no turnover (`fumbleToDown`, a fumble reversed to down by contact) drops it, so a reversed fumble shows no loose ball (found by the test-writer).
2. Box score (`physicalYards`): when the defense ends with the ball after a fumble (`turnover: "fumble"`) and `detail.fumbleSpot` is a number, the offense's yards are `fumbleSpot - los`, with the fumble spot clamped 0 to 99 as in Change 1 and for the same reason (amended 2026-11-20, was 0 to 100). Interceptions are unchanged: they add no passing yards.

## Acceptance criteria

- A1. On the four app games above, each play is still a strip-sack touchdown for the defense (same end, same score), and the team box and passer line count its sack yards as `los - fumbleSpot`, between 0 and 30 (no 40 to 90).
- A2. Same seed, same game: across a fixed set of seeds every event is byte-identical to before the change once `fumbleSpot` is stripped. It sits in three places, and all three are stripped: the play's `detail.fumbleSpot`, a close call alternative's detail, and a review event's `ruled` play detail. (Playtest, 2026-11-20: 96 of 1,000 games at the app's settings differ until the third is stripped. All 1,000 are identical after.)
- A3. Every lost fumble on a run or pass play that stands as drawn has `detail.fumbleSpot`, and no other play does. A two-point try that loses a fumble carries it (Change 1). When a fumble is reversed on review, the review event's `ruled` play carries it and the play that stands does not.
- A4. Over 10,000 headless games, the box score's sack yards per sack match nflverse 2016-2023 regular season (9,957 sacks, mean -6.67 yd) within the engine's mean-yards tolerance of 0.4 yd (`data/engine/tolerances.json`, `meanYards`), and no sack is booked for more than 30 yards lost (the nflverse worst is -30).
- A5. A lost fumble on a run or completed pass counts yards to the fumble spot, never the return.
- A6. `pnpm test`, `pnpm test:heavy` and `uv run --project pipeline pytest pipeline` show no new failures. The calibration slice result is reported before and after.

## Results (2026-11-20)

Measured by the playtester on the build with the 0 to 100 clamp, before the upper bound moved to 99 (Change 1). That amendment moves at most 1 yd on 2.3% of lost fumbles and no sack number. Nothing below was measured again after it.

Sample: 10,000 headless games, league seed 2026, seeds 1 to 10,000, before and after the change.

- A1. The four reported plays now book 6, 6, 9 and 0 sack yards (were 44, 39, 74 and 89).
- A2. 10,000 of 10,000 headless records (standouts and close calls off) and 1,000 of 1,000 (both on) are identical to commit 59e1f6f once `fumbleSpot` is stripped in the three places. 400 of 400 app Session games likewise.
- A4. 52,301 sacks in both builds. Mean yards per sack: -7.128 before, -6.754 after, against nflverse 2016-2023 regular season -6.667 over 9,957 sacks (recomputed from the cache, both figures hold). Worst sack: -99 before, -25 after (nflverse -30). Sacks booked over 30 lost: 289 before, 0 after. Sacks booked as a gain: 16 before, 0 after.
- A5. Per team-game: rushing +0.509, passing +0.639, sack yards lost -0.978.
- Calibration. All 83 metric ids are identical before and after, on the 1,000-game slice and on the full 10,000.

## Out of scope

- The animation of the return. History: when this fix was built, `timeline.ts` moved the loose ball from the sack spot to the return's end in 300 ms and had the recoverer run the whole way there. That was app work, so it stayed out of this fix. It is gone now. The animation session changed it in docs/specs/m2-play-calling-and-motion.md, "Revision 2026-11-16: live cap raised to 14 s": the loose ball stays by the sack spot and the recoverer returns it at his own speed (LC3), and a fumbled carry is timed to the fumble spot the same way (LC5). With `fumbleSpot` present the QB goes down at the right spot.
- Long strip-sack touchdown returns still run past the 14 s live cap (docs/specs/m2-play-calling-and-motion.md, "Revision 2026-11-16: live cap raised to 14 s", LC2). Open for Joseph. Update 2026-11-21: a rule is specced in the same file, "Revision 2026-11-21: long fumble returns fit the cap" (the return is drawn fast enough to fit the cap, up to a designed bound). It is not built and waits on his confirmation of the rule and of a new `motion.json` key.
- Known issue, found in review on 2026-11-21, not fixed here: a sack for a safety books `detail.yards` with no clamp at the goal line. `physicalYards` (`packages/sim/src/loop/box.ts`, the offense-keeps-the-ball branch, around line 127) caps the gain at the far goal line but not the loss at the offense's own. Example: seed 11 play 47 (headless, league seed 2026), a sack from the 1 that ends in a safety, books -7. The review's count: 208 of 258 safety sacks in 3,000 games. It is outside this change, which only touches lost fumbles.
- A gated calibration metric for sack yards. Adding one would need a new nflverse actual and a pre-registered tolerance (Joseph's call).
