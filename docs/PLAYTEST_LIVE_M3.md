# Playtest: live play spike after milestone 3 calibration (headless)

Verdict: FINDINGS. Headless only, step 1 of the spec's playtest plan. The human-watch steps wait for milestone 4.

## What was run

- Commit tested: `352be20` (worktree copy, clean). The engineer's three review fixes landed during the run (HEAD `568cc91`); I re-ran the full replay and one 27,000-play soak shard on `568cc91` and both matched `352be20` exactly, so the numbers below hold for both.
- Scripts used: the repo's `scripts/live/replay.ts` (no `--report`, so nothing in the repo changed), `scripts/live/speed.ts` and `scripts/live/distribution.ts`. Nothing in the repo computes F1 to F5, K1 to K8 or the soak, so I wrote throwaway scripts in `/private/tmp/claude-501/s/946229822930/scratchpad/pt` (`fun.ts`, `k.ts`, `ksum.py`, `soak.ts`, `one.ts`). Run any with `ROOT=<worktree> node --import ./scripts/engine/register.mjs <abs path>` from the repo root.
- Pre-calibration comparison: the repo has no stored pre-calibration F or K numbers (LIVE_REPORT has none). I re-ran the same scripts on `a8f900e`, the last commit before the knobs were tuned (mechanics present, knobs at their starting values), and on `2adccbc` (after the first fit, before the stagger). "Pre" below means `a8f900e`.
- Definitions I had to choose (the spec leaves them open, so judge them): an "idle" player is under 0.5 yd/s for over 20 ticks, not engaged, ball live, counting the whole play including before the handoff. An "overlap" is two bodies closer than 0.4 yd (one body radius), neither engaged, carrier pairs excluded. A "flip" is a one-tick velocity reversal of the carrier over 90 degrees at 1 yd/s or more. "Moments" are holeOpened, cut, brokenTackle, missedTackle, bigHit, blockBeaten; the gap is between consecutive moment ticks.
- Sample sizes: F1 to F5: 2,000 plays per fixed case (A to D) plus 20,000 mixed plays (E). K1 to K8: 50,482 plays per arm (every in-sample real situation once, paired seeds, 95% intervals on the paired difference). Engine reference: same situations, K = 4. Soak: 108,000 plays.

## Pass/fail

| # | Measure | Threshold | Result | Verdict |
|---|---|---|---|---|
| F1 | Variety, same call | SD at least 3.0; 4 event types in 5%+ of plays; no lane over 60% | SD 4.14 (A, midfield 1st and 10 shotgun baseCover3), 4.14 (B, 3rd and 1 runStuff), 5.58 (D, own 25). Six event types at 5%+ in A (blockBeaten 95.5, holeOpened 80.8, cut 43.0, missedTackle 27.9, brokenTackle 22.3, stuffed 12.8). Top lane 33.3% (A), 35.1% (B), 23.0% (mixed). Case C (goal to go at the 4) SD 1.37, capped by the field, not a valid test | PASS, with the caveat in finding 4 |
| F2 | Readable moments | 70%+ with one; at most 4 in 95% of plays; mean gap 0.3 s or more | 96.4% have one. 49.3% of plays have more than 4 (p95 is 13). Mean gap 0.272 s | FAIL (before calibration it passed: 7.3% over 4, gap 0.419 s) |
| F3 | No dead motion | zero in 99% of plays; none for carrier or nearest 3 defenders | 60.4% of plays clean (67.6% pre-calibration). Carrier idle in 4 of 20,000, nearest-3 defender idle in 4 | FAIL |
| F4 | No confusing motion | zero overlaps, flips at most 2, zero distant tackles | Overlap in 9.4% of plays (3.0% pre-calibration). Flips over 2 in 310 of 20,000 (1.6%, max 7). Distant tackles 0 of 17,345 | FAIL (overlaps, flips); distant tackles pass |
| F5 | Pace | median 3.5 to 6.0 s, p95 under 8 s, none under 2.0 s | Median 2.25 s, p95 3.75 s, min 1.05 s, 30.0% of plays under 2.0 s | FAIL (median and the under-2.0 rule); p95 passes |
| K1 | OL (and TE) run block and Strength, p10 to p90 | mean up, stuffed down, CIs exclude 0, mean change 0.5x to 2x the engine's | Mean +1.88 yd (CI +/-0.07), stuffed -14.1 pp. Engine mean +0.58, so 3.24x. Stuffed ratio 1.28x | FAIL (band) |
| K2 | RB Speed p10 to p90 | 20+ share up | 20+ +2.04 pp (+/-0.17). Mean +1.26 | PASS |
| K3 | RB elusiveness and Agility | stuffed down, broken or missed events up | Stuffed -5.5 pp, broken plus missed +0.19 per play, both CIs exclude 0 | PASS |
| K4 | DL runStop and Strength | mean down, stuffed up, same band | Mean -1.78 yd (+/-0.07), stuffed +18.2 pp. Engine mean -0.43, so 4.12x. Stuffed ratio 2.18x | FAIL (band) |
| K5 | LB tackling | 10+ share down | 10+ -1.87 pp (+/-0.27). Mean -0.44 | PASS |
| K6 | Each rating shows an effect | a rating with none is reported | All 8 listed ratings move the mean with a CI that excludes 0 (see table below). None to cut | PASS |
| K7 | Box count, 6 against 8 | 8 raises stuffed, lowers 4 to 9; same direction as real; gap within 2x of real | 8-box (runStuff, goalLine) against 6-box (six nickel presets): stuffed +4.8 pp (real +7.3, 0.66x), 4 to 9 share -21.0 pp (real -10.0, 2.10x), mean -1.34 (real -0.83, 1.6x). Directions match | FAIL by a hair on the 4 to 9 gap (2.10x). Run Stuff alone against nickelCover3 is 1.53x |
| K8 | Documented run cells | Run Stuff and Goal Line more stuffs; light boxes fewer stuffs, more 4 to 19 | Goal Line stuffed 24.8% against baseCover3 18.5% (x1.34, documented x1.3). Run Stuff 18.6% against 18.5% (x1.0; against the all-situation 17.2% it is x1.08, documented x1.25). Dime Cover 4, Dime 0 Blitz and Prevent: stuffed 10.9, 12.3, 6.9% and 4 to 19 share 65, 44, 73% against 31% | PASS for Goal Line and light boxes, weak for Run Stuff (finding 6) |
| K9 | Centering | in-sample tolerances | Replay reproduces LIVE_REPORT exactly: every gate passes except binnedTv 0.0617 (accepted by Joseph). Thin margins: mean gap 0.145 of 0.15, 10+ gap 0.68 of 0.75 | PASS (binnedTv accepted) |

K6 detail, p10 to p90 swaps (paired, mean change in yards, stuffed change, 10+ change, all CIs exclude 0 unless marked):

| Rating | Mean | Stuffed | 10+ |
|---|---|---|---|
| OL and TE run block | +0.99 | -7.4 pp | +2.4 pp |
| OL and TE Strength | +0.84 | -5.7 pp | +2.2 pp |
| RB Speed | +1.26 | -3.5 pp | +4.1 pp |
| RB elusiveness | +0.84 | -3.0 pp | +3.3 pp |
| RB Agility | +0.67 | -2.3 pp | +2.3 pp (no change in broken or missed tackles) |
| DL run stop | -0.96 | +9.1 pp | -1.9 pp |
| DL Strength | -0.85 | +8.5 pp | -1.8 pp |
| LB tackling | -0.44 | +0.4 pp | -1.9 pp |

Extras tried, not in the spec list: RB ball security cuts fumbles 0.32 pp (from 0.70%); LB Strength mean -0.34; CB and S Strength mean -0.76 and 20+ -1.9 pp; defense Awareness mean -0.34; LB Speed -0.20 and DL Speed +0.08 are the weakest, both tiny.

Speed (`scripts/live/speed.ts`, 100,000 plays, load average 6.5): headless mean 313 us, p99 710 us, 47.7 ticks a play. Still in the 300 to 600 us conditional band, as PERF.md says.

## Soak: 100,000 plays plus 8,000 extra

108,000 plays: 4 formations x 13 presets x 4 situations (own 25, midfield, red zone 6 to 20, goal to go 1 to 5), about 480 plays per cell, 256 random generated teams, random down and distance. The extra 8,000 are own 1 to 3 to reach safeties. Four shards, seed bases 50,000,000, 60,000,000, 70,000,000 and 80,000,000 (`soak.ts`, 25,000 plus 2,000 each).

- Crashes 0. Tick-capped or `whistled` plays 0 (cap rate 0.000%). NaN or non-finite yards, positions or ball 0.
- Impossible results 0: no yards past the goal line, every touchdown has the ball past the goal line and a touchdown event, every safety has the ball behind its own goal line (deepest 1 yd), no safety or touchdown event without its ending, no player more than 3 yd outside the sideline, no out of bounds ending with the ball inside the field, no bad why line (empty, NaN, undefined, or an open slot).
- Endings: tackled 92,156, touchdown 14,546, out of bounds 535, fumble retained 365, fumble lost 333, safety 65.
- 125 re-runs per shard (500 total) were byte-equal in yards, ending, ticks, why and events.
- Longest plays: 107 plays ran over 200 ticks (10 s), max 273 of the 280 cap. All are 60 to 75 yard runs, not stuck play. The cap has 7 ticks of headroom at the extreme.
- Soak found nothing to fix. One thing it did show: a safety at own 1 to 3 is 65 of 8,000 (0.8%).

## Did calibration cost variety? (task item 3)

Short answer: not on the spec's F1 numbers, yes on what a viewer would read.

| Mixed set, 20,000 plays | Pre `a8f900e` | After first fit `2adccbc` | Now |
|---|---|---|---|
| Yards SD | 5.69 | 4.75 | 5.13 |
| F1 case A SD | 3.88 | 3.20 | 4.14 |
| F1 case D SD | 6.69 | 5.81 | 5.58 |
| Top lane share (case A) | 41% | 34% | 33% |
| blockBeaten events per play (distribution.ts set, 20,000 plays) | 0.77 | 3.59 | 3.58 |
| Plays with over 4 moments | 7.3% | 49.8% | 49.3% |
| Mean gap between moments | 0.419 s | 0.275 s | 0.272 s |
| Decisive (why line) types at 5%+ of plays | 5 | 3 | 3 |
| blockBeaten as the decisive event | 21.3% | 51.2% | 50.2% |
| Plays with an idle player (F3) | 32.4% | not run | 39.6% |
| Plays with an overlap (F4) | 3.0% | not run | 9.4% |
| Median whistle time | 2.10 s | 2.30 s | 2.25 s |

- F1 as written passes before and after. The SD fell in case D (6.69 to 5.58) but stays far above 3.0, and the lane spread got better (the pre build ran mostly B-gap lanes, A gaps 3% each).
- F2 passed before and fails now: the first fit made `blockBeaten` fire about 4.7 times as often. The stagger and re-tune added nothing to it.
- The no-go rule is about realism that passes only by killing variety. Yard variety survived. Decisive-event variety did not, see finding 4.

## Findings, ranked

### 1. Plays are too short: median 2.25 s, 30% under 2.0 s (F5, spec gate)

Severity: breaks balance (a go/no-go gate; pace is also a feel question and needs a human).
- Repro: seed 5016380 (heavy, dimeCover4, own 25, 1st and 5; offense team 15, defense team 16; k = 16380): a stuff in 20 ticks, 1.0 s. Pace set: `fun.ts` case E.
- Expected: median 3.5 to 6.0 s, none under 2.0 s. Actual: median 2.25, p95 3.75, min 1.05 (this set), 5,993 of 20,000 under 2.0 s. It was 2.10 s before calibration, so calibration did not cause this; it was never in the band.
- Evidence: `speed.ts` itself prints that at 90 ticks (4.5 s) a play costs 590.6 us, 25.2 s a season, which is on the 600 us fail line. Fixing pace will probably push speed to the fail line.

### 2. The play is flooded with `blockBeaten` events; F2 fails and the cause came from calibration

Severity: breaks balance (F2 gate, and it feeds the why line).
- Repro: seed 5013757 (heavy, baseCover2, midfield, 3rd and 8, offense team 4, defense team 16; k = 13757, case E): 43 moments in one 44 yard play, 24 of them `blockBeaten`.
- Expected: at most 4 moments in 95% of plays. Actual: 49.4% of plays have more than 4, mean 3.3 `blockBeaten` per play, 539 of 20,000 plays have 10 or more.
- Evidence: the same defender sheds the same blocker over and over (this seed: DL1 beaten by OL1 four times, DL4 by OL5 twice, DL2 by TE3 three times), and blockers keep engaging downfield after the carrier is past. In seed 5016080 (shotgun, nickelCover4, own 25, 1st and 6; offense team 5, defense team 16) DL4 sheds OL5 five times and CBs shed WRs. Pre-calibration 0.77 per play. Likely tied to the tuned `block.driftPerTick`, `block.startNoise` and `pushByLeverage`, but I did not isolate it.

### 3. K1 and K4 are 3 to 4 times the engine's effect (band is 0.5x to 2x)

Severity: breaks balance (K gate).
- Repro: `k.ts` arms `K1both.lo` and `K1both.hi`, `K4both.lo` and `K4both.hi` over the 50,482 in-sample situations.
- Expected: mean change between 0.5x and 2x of the engine's. Actual: OL swap +1.88 yd against the engine's +0.58 (3.24x); DL swap -1.78 against -0.43 (4.12x). Single ratings are 2.1x to 7.8x (RB Speed 7.8x, DL Strength 5.3x). Engine intervals are about +/-0.034, so these are not noise.
- Note: stuffed-share changes are in the band for K1 (1.28x) and over for K4 (2.18x). The engine moves the class shares only, while the sim also moves mean yards through the 4 to 9 and 10+ shares. The spec calls the engine "a designed reference, not truth", so this may be a ruling for Joseph rather than a defect. The ratings are strong: a full line from p10 to p90 is worth 1.9 yd a carry.

### 4. The why line leans on one event, and tells the wrong story on big plays

Severity: rough edge.
- Repro: seed 5000159 (heavy, dimeCover4, goal to go at the 4, 1st and 4; offense team 3, defense team 4; k = 159): "Oakley Langstrom beat Torin Hawksmoor's block. Wilder Rookwood ran 4 yards for the touchdown." Also seed 5013757, a 44 yard run through 6 broken and 9 missed tackles, whose line is "Arlo Hartwell beat Zander Lattimore's block."
- Expected: the sentence names the thing that made the gain. Actual: `blockBeaten` is the decisive event in 50.2% of mixed plays, 1,057 of 2,457 touchdowns open with a block beaten, and 179 of 287 runs of 20+ do. The decisive pick is the largest swing to the next event, and `blockBeaten` is the first event, so it often takes the whole play's swing.
- This is the sense in which F1 "4 types at 5%" is soft: by event presence F1 passes (6 types in case A). By decisive event it is 2 types in case A (blockBeaten 58.4, holeOpened 30.8, cut 4.7) and 3 in the mixed set, down from 5 before calibration. The spec does not say which reading it means. Joseph should pick.

### 5. Idle players and overlapping bodies (F3, F4)

Severity: rough edge, but visible on screen.
- F3 repro: seed 5001822 (heavy, dimeCover4, own 12, 2nd and 6; offense team 7, defense team 2; k = 1822): TE1 idle 28 ticks, QB idle 53 ticks, the RB idle 22 ticks before the handoff. Over 20,000 mixed plays 39.6% had an idle player: QB 4,584, TE 3,962, WR 1,684, OL 293. The QB standing after a handoff and a TE with no one to block are probably acceptable football, but the spec's rule is literal. The carrier is idle in 4 plays and a nearest-3 defender in 4.
- F4 repro: seed 5001025 (shotgun, prevent, midfield, 3rd and 3; offense team 18, defense team 17; k = 1025): 4 overlap ticks and 25 moments in a 50 yard touchdown; also seed 5000716 (heavy, nickelCover2, own 25, 3rd and 1; offense team 13, defense team 2; k = 716), 3 overlap ticks inside a 1.4 s stuff. Overlap in 9.4% of plays at 0.4 yd, three times the pre-calibration rate; this threshold is mine, so the rate moves with it.
- Flips: seed 5009783 (under center, baseCover3, goal to go at the 4, 1st and 4; offense team 16, defense team 8): 7 direction reversals in 68 ticks, 17 moments, still a touchdown.

### 6. The eighth defender does not add stuffs; Run Stuff is nearly the same as Base Cover 3

Severity: rough edge (balance, the call menu).
- Repro: `k.ts` arms `preset.runStuff` and `preset.baseCover3` on the in-sample situations.
- Expected: Run Stuff stuffs more (documented x1.25; real data has 8 against 7 in the box at +4.1 pp stuffed). Actual: runStuff 18.6% against baseCover3 18.5% (difference +0.14 pp, CI +/-0.48), and 4 to 9 share 23.1% against 28.4%. The stuff gap between 8 and 6 men (4.8 pp, real 7.3) comes from the lighter nickel package, not from the box. A player who calls Run Stuff will not see more tackles for loss, only fewer 4 to 9 yard runs. Dime Cover 0 Blitz has 7 in the box and a 12.3% stuffed share, lower than Base Cover 3's 18.5% at the same count.

### 7. Runs through ten or more missed tackles

Severity: rough edge.
- Repro: seed 5016080 (shotgun, nickelCover4, own 25, 1st and 6; offense team 5, defense team 16): 61 yards through 10 missed and 6 broken tackles. 197 of 20,000 plays (1.0%) have 6 or more missed or broken tackles, 55 have 8 or more, 22 have 10 or more.
- Expected: a rare highlight. Actual: not rare, and each reads as the defense falling over. This is the tail the calibration needed (40+ share 0.46% against 0.39%), so cutting it may cost the tail gate. Judge by watching.

### 8. Thin calibration margins (note, not a defect)

The mean gate passes by 0.005 yd (0.145 of 0.15) and the 10+ gate by 0.07 pp (0.68 of 0.75). Any later change that moves a valid play, including the ones for findings 1 and 2, will likely fail a gate and need another tune. binnedTv 0.0617 is the accepted miss. These two are why finding 1 and 2 need a ruling on whether to re-open calibration.

## Best and worst plays, as seeds

To watch one in the dev viewer you need the exact inputs: formation, preset, yard line, down and distance, offense and defense teams, and the seed. Teams are `generateTeam(Rng.fromSeed(9100 + i), engine, "T" + i)` for i from 0 to 23 (`pt/common.ts` and `pt/fun.ts` case E). Each seed below is `5,000,000 + k`. Only the seed and the viewer's own team pick matter for the play logic, so if the viewer cannot take these teams, use any two league-average teams and expect the story to differ.

Best (clean motion, readable, the why line matches what happened):

| Seed | Setup | Why it is good |
|---|---|---|
| 5004749 | heavy, dimeCover0Blitz, midfield, 1st and 5, off team 2, def team 21 | 12 yards: hole at the right B gap, a cut, a missed tackle, clean motion; the why line says "hit the hole at the right B gap" |
| 5001762 | shotgun, nickel2Man, 12 yd line, 2nd and 1, off 4, def 11 | 12 yard touchdown: bounce outside, a cut, a missed tackle and a broken tackle, "missed Barrett Galloway. Barrett Galloway ran 12 yards for the touchdown." |
| 5000143 | heavy, nickelCover1Blitz, goal to go at the 4, 3rd and 4, off 15, def 23 | 4 yard touchdown, hole opens and he cuts past a defender; the line is "cut past Lachlan Sedgewick" |
| 5001503 | heavy, runStuff, goal to go at the 4, 1st and 4, off 6, def 20 | A real tackle for loss: "Keaton Montclair came free and laid a big hit on Zebediah Coldridge for a loss of 2 yards." One clear cause |
| 5008000 | shotgun, nickel2Man, own 25, 3rd and 8, off 9, def 20 | 10 yards to move the sticks: hole opens, he cuts past one defender, no clutter, "cut past Wendell Galloway" |

Worst:

| Seed | Setup | Why it is bad |
|---|---|---|
| 5013757 | heavy, baseCover2, midfield, 3rd and 8, off 4, def 16 | 44 yards, 43 moments (24 blockBeaten), 15 missed or broken tackles over 159 ticks, one idle player; the line credits a block beaten |
| 5009783 | under center, baseCover3, goal to go at the 4, 1st and 4, off 16, def 8 | 7 carrier direction reversals and 17 moments in a 4 yard touchdown |
| 5001025 | shotgun, prevent, midfield, 3rd and 3, off 18, def 17 | 50 yard touchdown, 25 moments, 4 overlap ticks, 8 missed or broken tackles |
| 5001822 | heavy, dimeCover4, 12 yd line, 2nd and 6, off 7, def 2 | TE idle 28 ticks, QB idle 53, RB idle 22 before the handoff, 10 moments for a 2 yard gain |
| 5016380 | heavy, dimeCover4, own 25, 1st and 5, off 15, def 16 | A stuff in 20 ticks (1.0 s), the shortest play of the set, over before it can be read |

## Needs a human (milestone 4)

Nothing here was judged by feel. Questions for Joseph's watch session, with what to log:

1. Does a 2.25 s play read as too fast, or is the speed fine and the thresholds wrong? Watch 20 plays at 1x. Log which plays you want longer and the whistle time of each.
2. When the why line says "beat a block" on a big gain, do you believe it? Watch the 20+ yard runs only. Log yes or no per play and what you would have said instead.
3. Where does the screen get busy? Watch seeds 5013757 and 5016080 and three ordinary plays. Log the tick where you stop following the carrier.
4. Do standing players (QB after the handoff, TEs in heavy) look like a bug or like football? Log the formation when you notice.
5. Does Run Stuff feel different from Base Cover 3 when you call it ten times? Log stuffs against 4 to 9 yard gains for each.

## Not done

- Holdout seasons (2024 to 2025): not touched, per the spec.
- Human-watch steps 2 to 5 of the playtest plan, and the viewer: milestone 4.
- Seam, golden digest on CI and the why-line coverage (4.5): covered by the existing tests, not re-run here.
- No source or test was edited. The throwaway scripts stay in the scratchpad.
