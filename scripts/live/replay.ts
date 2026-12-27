// Live play spike, milestone 3: the realism check (criteria 3.3 to 3.5). Replays every in-sample
// inside run in data/live/situations.insample.json K times (tolerances.json simulationsPerPlay)
// with its yard line, down, distance and formation, a defense preset drawn from its situation's
// shares and 32 generated league-average teams, from tolerances.json's seed, and scores the replay
// against data/live/targets.insample.json under the pre-registered tolerances. In-sample only: it
// reads no other targets or situations file, and refuses one whose seasons leave 2016-2023.
//
//   node --import ./scripts/engine/register.mjs scripts/live/replay.ts [--report] [--workers 8]
//
// --report writes docs/LIVE_REPORT.md. Exits 1 on any gated miss (after writing the report), 2 on
// bad input. The play loop runs in worker threads, each on a contiguous run of situations with
// the seeds the whole set gives them, so the result does not depend on the worker count.
// Tuning aids (never with --report): --k <n> replays n times per real play instead; --set
// <path>=<json> overrides one inside-run.json value for this run (repeatable); --log <file>
// appends one line per run (the knob overrides and the gate summary); --json <file> writes the
// rows and bins as JSON.

import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus } from "node:os";
import { join } from "node:path";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { generateTeam } from "../../packages/sim/src/engine/players";
import { replayBins, replayInsideRuns, replayMetrics } from "../../packages/sim/src/live/index";
import type { LiveData, ReplayPlay, ReplayRow, ReplaySituation } from "../../packages/sim/src/live/index";
import { Rng } from "../../packages/sim/src/rng";
import { liveReplaySituations, liveSituationsSchema, liveTargetsSchema, liveTolerancesSchema, parseLiveData } from "../../packages/shared/src/live-schema";
import type { TeamPool } from "../../packages/shared/src/engine";
import { loadGameData, REPO } from "../game/data";

const TOLERANCES = "data/live/tolerances.json";
const TARGETS = "data/live/targets.insample.json";
const SITUATIONS = "data/live/situations.insample.json";
const INSIDE_RUN = "data/live/inside-run.json";
const REPORT = "docs/LIVE_REPORT.md";
const TEAMS = 32;
/** Section 3, the fit (criterion 3.4): how the committed knob values were found. Prose for the report, not a knob. */
const FIT = `- Knobs tuned: 43, against 17 gated targets (milestone 3's rows, with the F and K limits held beside them). ratings.reaction (LB and the defensive backs), topSpeed (bySpeed); defense.fillYards, fillToGainShare, fillChaseYards, dbBackpedalEffort, pursuitSpeedShare, dbDepthSpreadYards, lbDepthSpreadYards, lbStepEffort, deepInsetYards; handoff.byFormation (the ticks); carrier.pressEffort, pressUntilY, speedShare, avoidWeight; block.startNoise, noisePerTick, driftPerTick, pushByLeverage at -1, defenderWeights, shedAt, doubleBonus, stunTicks; lanes.commitBonus; cut.winByEdge, stunTicks, cooldownTicks, carrierWeights, stunSpeedShare; tackle.wrapByScore, breakByScore, offBlockWrapByScore, holdBreakByScore, wrapHold, fallByCarry, dragPerTackler, missStunTicks, brokenStunTicks, tacklerBase, carrierWeights, missSpeedShare; fumble.perHit. A table counts as one knob. Seven were missing from this list until the code review: six moved by hand in the milestone 4 trial or its re-tune, and the handoff ticks, which first moved in the short re-tune. Every one is listed with its values, before and after, at the end of this section. This is the state after the milestone 4 re-tune, whose plan and account are at the end of this section; the next bullets are milestone 3's fit.
- Milestone 3, knobs tuned: 20, against 17 gated targets (the 9 overall rows less the reported longest play, with binnedTv over 15 bins, and the 8 slice rows). defense.fillYards, fillToGainShare, fillChaseYards, dbBackpedalEffort, pursuitSpeedShare, dbDepthSpreadYards; carrier.pressEffort, pressUntilY, speedShare; block.startNoise, driftPerTick, pushByLeverage at -1; cut.winByEdge; tackle.wrapByScore, offBlockWrapByScore, fallByCarry, dragPerTackler, missStunTicks, tacklerBase (CB and S); fumble.perHit. A table counts as one knob: it moves as a whole with its shape fixed (fallByCarry, wrapByScore, offBlockWrapByScore and cut.winByEdge shift; CB moves with S). Searched and kept at their starting values: the defensive backs' reaction ms, defense.dbReactionSpreadMs (0), defense.lbStepEffort (0.3; the milestone 4 trial later moved it to 0.05, the official re-tune to 0.06 and the code review to 0.12) and the linebackers' reaction ms. fumble.lostShare is fitted directly (0.465, targets.insample.json), not tuned.
- Method: coordinate search. Each pass tries every knob one step up, then down, keeps the first move that lowers the objective and halves a knob's step when neither does. The objective is the sum over gated rows of (gap / tolerance) squared, binnedTv weighted 3 (8 in one pass of the first fit, 1 in the last K = 4 pass of the re-tune), plus 4 x the squared distance of the 40+ share outside the widened interval in half-widths. Searches ran at K = 1 (50,482 sim plays an evaluation); the last passes and the confirmations ran at K = 4, the committed setting, because the marginal gates (mean, 10+) move by a few hundredths between K = 1 and K = 4. Designed mechanisms added for the fit: carrier press, fall forward, the fill to the line to gain and the carrying speed (first fit), then the second level's stagger (one mechanism, Joseph's ruling 2026-12-19) and one re-tune.
- Evaluations: 623 replay runs after the code review fixes. First fit: 488 (469 at K = 1: 425 in five search passes, 44 by hand; 19 at K = 4: 16 in the search pass, the untuned baseline and 2 confirmations). Re-tune after the stagger: 135 (95 at K = 1: 85 in the search, 10 by hand; 40 at K = 4: 32 in two search passes, 7 by hand and the confirmation). 4 earlier runs, before the review fixes, were discarded and are not counted.
- Result then: every gate passed but binnedTv: 0.0671 after the first fit, 0.0617 after the stagger and the re-tune (tolerance 0.03). Joseph accepted the miss after the one mechanism attempt (docs/DECISIONS.md, "Milestone 3: binnedTv miss accepted"); the tolerance is unchanged.

### Milestone 4 re-tune: the plan, written before the search (2026-12-26)

- Why: the milestone 4 mechanics (the handoff mesh, feet that keep moving, the runner's steering, bodies that do not overlap, a wrapped tackler who loses his grip out of reach) moved the numbers. On the in-sample replay at K = 1 before any tuning: mean 5.01 yd, stuffed 11.97%, 10+ 12.39%, 20+ 2.71%, 40+ 0.22%, binnedTv 0.099.
- Data: in-sample 2016 to 2023 only (targets.insample.json, situations.insample.json). Nothing later than 2023 is read. Seeds: tolerances.json's 20261218, as in every replay; the ratings arms and fun.ts keep their own committed seeds.
- Knobs that may move, all existing fields: defense.fillYards, fillToGainShare, fillChaseYards, dbBackpedalEffort, pursuitSpeedShare, dbDepthSpreadYards, lbDepthSpreadYards; carrier.pressEffort, pressUntilY, speedShare, avoidWeight; block.startNoise, driftPerTick, pushByLeverage at -1; cut.winByEdge, stunTicks; tackle.wrapByScore, offBlockWrapByScore, fallByCarry, dragPerTackler, missStunTicks, brokenStunTicks, tacklerBase; ratings.reaction.msByPosition for LB, CB and S; fumble.perHit. A table moves as a whole, its shape fixed.
- Method: coordinate search at K = 1 on the sum of (gap / tolerance) squared over the gated rows, binnedTv weighted 3, the mean and 20+ weighted 2, with a pull of missStunTicks toward 20 (39 before) and, checked on the ratings arms, K1 and K4 held under 2x. Ties and margins are settled by hand at K = 4. The committed values are judged only on full-size runs: replay at K = 4, ratings.ts on all 50,482 situations, fun.ts at its committed sizes.
- Budget: at most 700 replay evaluations at K = 1 or less, 40 at K = 4 and 60 sets of ratings arms. The count used is reported below.

### Milestone 4 re-tune: what was run

- Evaluations: 438 replays at K = 1 or on half the set (most in six coordinate passes, some of them cut short, the rest by hand), 12 of the red zone alone at K = 4, and the whole set at K = 4: 38 while tuning, plus the state before this work, the untuned state and 8 runs of near-final or final values for checks and this report (some only to print it again). That is 48, over the planned 40. Ratings arms: 15 sets for K1 and K4 and 12 for K8. The fun measures were read about 60 times between passes.
- Off the plan: three fields not on its list moved too: block.defenderWeights (the defender's rating counted for less, K4), block.shedAt (fewer sheds, F2) and the wrapped tackler's hold (tackle.wrapHold and holdBreakByScore, the length of a tackle). A fourth, lanes.commitBonus (0.1 to 0.8, the runner keeping his lane), was left out of this account until the code review. The first set of values failed K8 (Dime Cover 0 Blitz and Prevent did not lower the stuffs), so Dime Cover 0 Blitz's linebacker lines up at 5.8 yards (5.2 before; Dime Cover 4's is at 5.95; still 6 in the box). A second set had lost the bounce outside (0.0% of plays against 8.4% before), so the back may run flat when he bounces it (now 6.5%), and the last pass followed that. That pass left the red zone's stuffed share outside at K = 4 (22.4%), so defense.fillToGainShare went to 1.45.
- F1's yards SD is the thinnest fun margin and moves about 0.25 yd from one block of 2,000 seeds to another; with the final knobs it is 3.18 on the gated seeds and 3.15 over 20,000. Between close sets of values the one that also passed F1 was kept, so the gated number is a little lucky by design.
- Result: every gated realism row passes at K = 4 but binnedTv, which is the accepted miss and fell from 0.0617 to about half that (section 1; tolerance 0.03). K1 to K8 pass. missStunTicks went from 39 back to 20. More in docs/DECISIONS.md, "Milestone 4: the official re-tune".

### Milestone 4, after the code review: the plan for the short re-tune, written before the search (2026-12-26)

- Why: the review's fixes moved the numbers (docs/DECISIONS.md, "Milestone 4: the review fixes and the short re-tune"). At K = 1 before any tuning: mean 4.32 yd, stuffed 17.55%, 10+ 9.16%, 20+ 2.09%, 40+ 0.48%, binnedTv 0.060.
- Data and seeds: the same as above, in-sample 2016 to 2023 only.
- Knobs that may move, as few as will do, by hand, one or two at a time: carrier.pressEffort, pressUntilY, avoidWeight; cut.winByEdge; tackle.wrapByScore, offBlockWrapByScore, fallByCarry, missStunTicks, brokenStunTicks; block.pushByLeverage at -1; defense.fillChaseYards, fillToGainShare, lbDepthSpreadYards, dbDepthSpreadYards; the handoff ticks of the two formations under center. defense.lbStepEffort and dbBackpedalEffort stay where men who wait move at 1 yd/s.
- Choosing: every gate first. Between close settings, the one with more room on the stuffed share, a shortest play over 1.00 s and a median whistle nearer 2.25 s. F1's yards SD is judged on 20,000 seeds of case A as well as the gated 2,000, so that neither is picked by luck.
- Budget: at most 150 evaluations at K = 1 and 12 at K = 4, this report's runs included.

### Milestone 4, the short re-tune: what was run

- Evaluations: 33 replays at K = 1 (budget 150), and the whole set at K = 4 5 times (budget 12): the state before tuning, 3 candidates and this report. 5 more at K = 4 were of the red zone plays alone. One full ratings.ts run, 2 smaller ratings sets, and the fun measures beside most candidates. One golden re-recording.
- Knobs that moved, 8: carrier.pressEffort and pressUntilY, defense.fillToGainShare, the two handoff ticks (one knob), block.pushByLeverage at -1, tackle.wrapByScore, offBlockWrapByScore and tacklerBase (CB and S). tacklerBase was not on the list of knobs that may move; it is the thinnest way to trim long runs without adding stuffs, and it is named here for that reason.
- The first two candidates at K = 4 passed all but the red zone's stuffed share (22.4% and 22.6%, at least 22.74% needed); fillToGainShare at 1.5 brought it back.
- Ties: the exchange really comes at tick 13, so a handoff tick of 14 for the two formations under center gave more room on stuffed and a longer shortest play. A lower pressEffort (0.58) brings the median to 2.20 s but puts stuffed over its limit, so the median stays at 2.15 s.
- F1's yards SD was read on 20,000 seeds of case A as well as the gated 2,000: 3.68 and 3.48 yd.
- Result: every gated realism row passes at K = 4 but binnedTv, the accepted miss (section 1). K1 to K8, F1, F2 and F5 pass; K7's 4 to 9 yard reading is close to its limit (1.89x of 2x, 1.63x before the review fixes). F3 and F4 still fail on a runner wedged in a pile, about 1 play in 10,000 each. More in docs/DECISIONS.md, "Milestone 4: the review fixes and the short re-tune".

### Milestone 4, after the playtest: the plan for the third re-tune, written before the search (2026-12-26)

- Why: the playtest's fixes, the stopped-progress whistle and Joseph's ruling on a star back (docs/DECISIONS.md, "Milestone 4: after the playtest" and "Milestone 4: star back, stopped-progress whistle and the live data fields"). Before any tuning, at K = 1: mean 4.10 yd, stuffed 18.3%, 10+ 6.4%, 20+ 3.10%, 40+ 1.42%, SD 8.31, binnedTv 0.101. The playtest also found that the gates passed on the 32 teams they were tuned on and on no others.
- Data: in-sample 2016 to 2023 only. The gates, their limits and their own seeds do not change: they are judged on tolerances.json's seed at K = 4, as always.
- Search: four sets of 32 teams at once, team seeds 20261218 (the gated one), 20270101, 20270102 and 20270103, all on the gated play seed, half the real plays each at K = 1. The score of a setting is the mean over the four sets of the sum of (gap / tolerance) squared (binnedTv weighted 3, the mean and 20+ weighted 2), plus half the worst set's sum.
- Added to the score, none of them gates: a 99 back's worth over a 65 back (aim 2.1 yd, the mean of shotgun against Nickel Cover 3 and under center against Base Cover 3); F1's yards SD over 20,000 seeds of case A below 3.3; shotgun and pistol stuffed at 2 yards or less, toward the shipping engine's 21 to 24%; each formation's mean against the shipping engine's on the same real situations.
- Knobs that may move: tackle.carrierWeights, cut.carrierWeights and ratings.topSpeed.bySpeed (each scaled as a whole); tackle.tacklerBase, wrapByScore, breakByScore, offBlockWrapByScore, holdBreakByScore, wrapHold, fallByCarry, dragPerTackler, missSpeedShare, missStunTicks, brokenStunTicks; cut.winByEdge, stunTicks, stunSpeedShare; defense.fillYards, fillToGainShare, fillChaseYards, pursuitSpeedShare, dbDepthSpreadYards, lbDepthSpreadYards; carrier.pressEffort, pressUntilY, avoidWeight; block.startNoise, pushByLeverage at -1; ratings.reaction.msByPosition; the handoff ticks.
- Method: coordinate search, then by hand. K1 to K8 and F1 to F5 are read between passes and must hold.
- Check: once, at K = 4, on four sets of teams the search never saw (team seeds 20280201 to 20280204, not the playtest's), and reported as it comes out. Nothing is tuned on it.
- Budget: 150 settings, 12 runs at K = 4, the check and this report's runs on top.
- If a gate cannot be met with the others, the search stops and the trade is reported.

### Milestone 4, after the playtest: what was run

- Evaluations: 139 settings (budget 150), each on half the real plays of the four search sets. Whole-set reads of single sets between them: 56 at K = 2, which the plan did not foresee, and 16 at K = 4 (budget 12). The last 4 of those came after a late fix: the wider stagger could stand two defenders on one spot at the goal line, so a man whose drawn spot is taken now stays where the front puts him, and defense.deepInsetYards came down from 4.2 to 3.2. Then the check: 4 at K = 4.
- A dead end: the first good setting passed on all four sets but let beaten defenders glide beside the runner again (54% of runs of 10 or more yards), which the score did not see. The gliding share joined the score, counted for any man beaten in the last 2.5 seconds, and the search went on from there.
- What did it: a beaten man now loses nearly all his speed (missSpeedShare 0.1) but only half a second, so he falls behind and then chases to try again. That fills the gains of 11 to 19 yards that the gliders had been filling. Defenders aim at a slower intercept (pursuitSpeedShare 0.83), safeties and corners tackle better, linebackers worse, and the second level's depths are spread wider.
- The star back: tackle.carrierWeights fell from 0.4, 0.35, 0.25 to 0.17, 0.02, 0, the speed table's span to about a quarter, and the cut's weights from 0.6 and 0.4 to 0.4 and 0.2.
- Off the plan's list: carrier.speedShare (1 to 0.99) and defense.deepInsetYards (1 to 3.2, how far in front of the end line the deepest men stand near the goal).
- Each set of teams at K = 4. Every row not named passes; binnedTv misses everywhere.

| team seed | used for | mean | stuffed % | 10+ % | 20+ % | 40+ % | SD | binnedTv | short yardage stuffed % | red zone stuffed % | other rows that miss |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 20261218 | gated and searched | 4.01 | 17.5 | 7.83 | 2.04 | 0.35 | 5.54 | 0.038 | 24.5 | 23.0 | none |
| 20270101 | searched | 4.11 | 17.3 | 8.29 | 2.09 | 0.35 | 5.60 | 0.037 | 24.1 | 22.1 | red zone stuffed |
| 20270102 | searched | 4.08 | 17.2 | 8.19 | 2.08 | 0.33 | 5.51 | 0.037 | 24.6 | 22.2 | red zone stuffed |
| 20270103 | searched | 3.91 | 18.0 | 7.64 | 1.81 | 0.29 | 5.29 | 0.037 | 25.7 | 23.5 | stuffed, 10+ |
| 20280201 | check only | 3.93 | 17.1 | 7.59 | 1.78 | 0.25 | 5.14 | 0.042 | 24.1 | 22.6 | 10+, 40+, red zone stuffed |
| 20280202 | check only | 3.90 | 17.5 | 7.60 | 1.77 | 0.27 | 5.20 | 0.037 | 25.1 | 22.8 | 10+, 40+ |
| 20280203 | check only | 4.01 | 17.2 | 7.89 | 1.94 | 0.31 | 5.39 | 0.038 | 24.3 | 22.0 | red zone stuffed |
| 20280204 | check only | 4.02 | 17.4 | 7.92 | 2.04 | 0.35 | 5.54 | 0.039 | 24.4 | 22.9 | none |

- The trade that is left: the red zone wants more stuffs (25.7% real), the field as a whole fewer (16.9%), and one set of teams moves either by up to about 0.7 points. Lifting one gate on one set drops the other on another. Shotgun and pistol are stuffed on 31 and 32% of runs at 2 yards or less, down from 41 and 50% before the search, against 25 and 20% for the shipping engine. A larger defense.fillToGainShare would close most of the rest: at 3.0, late in this search, they came to 27 and 29%, but the red zone's stuffed share fell to 21.1 to 22.5% on the four sets, under its floor of 22.74%, and the gated set's short yardage to 21.3%, under its floor of 23.04%.

### Milestone 4, after the second review: the plan for the fourth re-tune, written before the search (2026-12-26)

- Why: Joseph's two rulings of 2026-12-26 (a running back is not whistled; a back's Strength matters again) and the review's box and floor fixes (docs/DECISIONS.md, "Milestone 4: a running back is not whistled, and Strength matters").
- Data, seeds, gates and limits: as in the third re-tune. In-sample 2016 to 2023 only. The search uses the same four team seeds (20261218, 20270101, 20270102, 20270103), the same score and the same half set of plays.
- Aims, in this order: every gate that passes now still passes, binnedTv not above 0.0383; a 99 back worth 1.7 to 2.5 yards over a 65 back, his Strength alone 0.3 to 0.6, elusiveness and agility alone each clearly over noise; shotgun and pistol stuffed at 2 yards or less toward the shipping engine's 25 and 20% (31 and 32% now); F5's median back toward 2.15 s and at least 2.05 s; more room on the red zone's stuffed share.
- Before the search, in the data: tackle.wrapByScore, breakByScore, holdBreakByScore and offBlockWrapByScore go on in a straight line below a score of -2, to -4, so no tackler is on a flat floor where a worse rating costs nothing.
- Knobs that may move: the third re-tune's, plus tackle.fallByCarry, breakByScore, holdBreakByScore, wrapHold and dragPerTackler, cut.keepByEdge and the handoff ticks of all four formations.
- Check: once, at K = 4, on four team seeds never used before (20290101 to 20290104), reported as it comes out and not tuned on.
- Budget: 100 settings, 40 whole-set reads of one team set at K = 2, 12 at K = 4, the check and this report's run on top.
- If two aims cannot both hold, the gates win and the trade is reported.

### Milestone 4, after the second review: what was run

- Evaluations: 40 settings (budget 100), each on half the real plays of the four search sets. Whole-set reads of single sets: 29 at K = 2 (budget 40). At K = 4: 16 in the search and its confirmation, 4 over the budget of 12, then 8 for the two checks. The extra reads came from searching again after defense.deepInsetYards 8 was dropped, and from the K3 fix.
- A dead end: defense.deepInsetYards 8, with the deep men brought up behind the box near the goal line, took the red zone off its edge (25.2% stuffed at K = 4) and let a fillToGainShare of 3.1 bring shotgun and pistol to 28 and 27% at 2 yards or less. Four older tests hold every defensive back at least deepInsetYards short of the end line, and the box the call shows allows no more than 3.2 under that rule. Neither the mechanic nor the value was kept.
- What did it instead: the fill at 2.3 times the line to gain, defensive backs' depths spread wider and linebackers' narrower, and slower wraps (each tick of a hold counts for less).
- After the first check, the full ratings run failed K3 (broken plus missed tackles +0.006 a play, +/-0.010). More of a back's elusiveness moved from the cut to the tackle, which brought it to +0.029. Because that changed the values, a second check ran on four more sets never used before (20300101 to 20300104). The first one is listed too.
- Each set of teams at K = 4. Every row not named passes; binnedTv misses everywhere.

| team seed | used for | mean | stuffed % | 10+ % | 20+ % | 40+ % | SD | binnedTv | short yardage stuffed % | red zone stuffed % | other rows that miss |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 20261218 | gated and searched | 3.97 | 17.7 | 7.83 | 2.00 | 0.34 | 5.52 | 0.032 | 25.5 | 23.1 | none |
| 20270101 | searched | 4.10 | 17.1 | 8.31 | 2.14 | 0.35 | 5.57 | 0.031 | 24.4 | 22.2 | red zone stuffed |
| 20270102 | searched | 4.10 | 16.7 | 8.34 | 2.08 | 0.34 | 5.54 | 0.032 | 24.3 | 22.1 | red zone stuffed |
| 20270103 | searched | 3.92 | 17.7 | 7.67 | 1.86 | 0.32 | 5.34 | 0.033 | 25.9 | 23.2 | 10+ |
| 20290101 | check, before the K3 fix | 4.00 | 17.9 | 8.02 | 2.08 | 0.35 | 5.59 | 0.030 | 25.5 | 23.3 | stuffed |
| 20290102 | check, before the K3 fix | 3.94 | 17.2 | 7.70 | 1.92 | 0.33 | 5.42 | 0.035 | 24.9 | 23.0 | none |
| 20290103 | check, before the K3 fix | 3.89 | 17.6 | 7.46 | 1.86 | 0.31 | 5.35 | 0.036 | 25.7 | 23.1 | 10+ |
| 20290104 | check, before the K3 fix | 4.03 | 17.2 | 7.96 | 2.11 | 0.37 | 5.60 | 0.037 | 24.7 | 22.3 | red zone stuffed |
| 20300101 | check, final values | 4.00 | 17.6 | 7.92 | 2.06 | 0.35 | 5.56 | 0.032 | 25.3 | 22.9 | none |
| 20300102 | check, final values | 3.99 | 17.4 | 7.86 | 2.03 | 0.33 | 5.50 | 0.033 | 25.6 | 23.2 | none |
| 20300103 | check, final values | 3.86 | 17.8 | 7.46 | 1.82 | 0.31 | 5.31 | 0.034 | 26.0 | 23.6 | mean, 10+ |
| 20300104 | check, final values | 4.02 | 17.2 | 7.92 | 1.96 | 0.34 | 5.48 | 0.034 | 24.7 | 22.3 | red zone stuffed |

- The trade that is left: shotgun and pistol are stuffed on 33 and 35% of runs at 2 yards or less, against 25 and 20% for the shipping engine and 31 and 32% before this search. A larger fillToGainShare helps them and costs the red zone: at 2.4, with the older depth spreads, they came to 31 and 32% and the gated red zone fell to 22.4%, under its floor of 22.74%. The gates win.

### Milestone 4, the safeties and the sharp turns: the plan for the fifth re-tune, written before the search (2026-12-27)

- Why: Joseph's ruling of 2026-12-27 that the safeties move up near the goal line (docs/DECISIONS.md, "Milestone 4: the safeties move up near the goal line") and the fix for a runner's sharp turns, if its trace finds one. One short search covers both.
- Rules, data, gates, limits and search seeds: as in the fourth re-tune. In-sample 2016 to 2023 only, team seeds 20261218, 20270101, 20270102 and 20270103, the same score and the same half set of plays. No new data field.
- Aims, in this order: every gate holds, binnedTv the one accepted miss; no play with over two sharp turns; a 99 back worth 1.7 to 2.5 yards over a 65 back, his Strength alone 0.3 to 0.6; K1 to K8; F5's median at least 2.05 s; then shotgun and pistol stuffed at 2 yards or less toward the shipping engine's 25 and 20% (33 and 35% now), with more room on the three thin gates (stuffed, 10+, red zone stuffed).
- Knobs that may move: the fourth re-tune's, except defense.deepInsetYards, which is now ruled.
- Budget: 80 settings, 30 whole-set reads of one team set at K = 2, 12 at K = 4. At a limit the search stops and is reported, not extended.
- Check: once, at K = 4, on four team seeds never used before (20310101 to 20310104), only after the ratings and fun checks pass on the final values. Nothing is tuned on it.
- If two aims cannot both hold, the gates win and the trade is reported.

### Milestone 4, the safeties and the sharp turns: what was run

- Evaluations: 16 settings (budget 80), each on half the real plays of the four search sets. Whole-set reads of single sets: 12 at K = 2 (budget 30) and 12 at K = 4 (budget 12). Then the ratings and fun checks, which passed, and the one check, 4 at K = 4.
- What did it: the safeties' new spots stop more runs near the goal line, which let defense.fillToGainShare go from 2.3 to 3 without the red zone falling under its floor. Arm tackles by a blocked man came down to lower the stuffed share, the second level's depths went part of the way back, and wraps got slower (each tick of a hold counts for less).
- Each set of teams at K = 4. Every row not named passes; binnedTv misses everywhere.

| team seed | used for | mean | stuffed % | 10+ % | 20+ % | 40+ % | SD | binnedTv | short yardage stuffed % | red zone stuffed % | other rows that miss |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 20261218 | gated and searched | 4.01 | 17.3 | 7.90 | 2.02 | 0.35 | 5.54 | 0.031 | 25.5 | 25.9 | none |
| 20270101 | searched | 4.17 | 16.8 | 8.46 | 2.21 | 0.35 | 5.60 | 0.031 | 24.3 | 24.7 | mean, 20+ |
| 20270102 | searched | 4.16 | 16.5 | 8.34 | 2.17 | 0.38 | 5.65 | 0.034 | 24.4 | 24.8 | none |
| 20270103 | searched | 3.96 | 17.3 | 7.70 | 1.88 | 0.30 | 5.32 | 0.032 | 25.6 | 25.8 | none |
| 20310101 | check only | 4.18 | 16.6 | 8.43 | 2.16 | 0.38 | 5.68 | 0.032 | 24.0 | 24.8 | mean |
| 20310102 | check only | 4.21 | 16.6 | 8.50 | 2.26 | 0.41 | 5.77 | 0.035 | 24.1 | 24.5 | mean, 20+ |
| 20310103 | check only | 4.11 | 16.7 | 8.16 | 2.06 | 0.35 | 5.53 | 0.036 | 24.5 | 25.2 | none |
| 20310104 | check only | 4.06 | 16.8 | 8.00 | 2.01 | 0.33 | 5.49 | 0.036 | 25.1 | 25.4 | none |

- The trade that is left: shotgun and pistol are stuffed on 30 and 29% of runs at 2 yards or less, from 33 and 35%, against 25 and 20% for the shipping engine. A fillToGainShare of 3.2 with fewer arm tackles brought them to 28 and 25%, but two of the four sets then missed the mean and the short yardage floor. Teams that run well now sit at the top of the mean's band, not the bottom.

### Milestone 4, after the playtest at beb5fb8: two fixes, no re-tune

No defender lines up ahead of his own line any more, and the Goal Line front's linebackers and corners stand closer in (docs/DECISIONS.md, "Milestone 4: nobody offside, and the Goal Line front"). Both are designed. Every gate, F and K check passed on the first full reading of the final values, binnedTv the accepted miss, so no knob moved and nothing was searched on the gates. The tables of team sets above were read before these fixes and were not read again.

### Milestone 4, the plays Joseph flagged: the plan for a short touch-up, written before the search (2026-12-27)

- Why: three fixes to how a play looks (docs/DECISIONS.md, "Milestone 4: the bounce, the pile and the chase"): a back who bounces it runs instead of jogging, a stopped one shoulders his own men aside, and a chaser runs at the man, who carries the ball at 97% of his speed instead of 99%. On the first full reading after them seven rows miss: stuffed 14.71%, 10+ 7.62%, yards SD 5.04, 40+ 0.28%, short yardage stuffed 20.55%, red zone stuffed 21.72%, and binnedTv 0.0549. The mean is 4.15 yd.
- Rules, data, gates and limits: as in the fifth re-tune. In-sample 2016 to 2023 only, team seeds 20261218, 20270101, 20270102 and 20270103, the same score and the same half set of plays. No new data field.
- Aims, in this order: every gate holds, binnedTv the one accepted miss; F and K; and what the three fixes were for stays at half its old rate or less: plays flat for 0.75 s or more, plays still for 0.5 s or more, and two-second chases on runs of 10 yards or more. If they cannot all hold, it is reported, not hidden.
- Knobs that may move: the fifth re-tune's list, with block.noisePerTick and carrier.speedShare (0.97 to 0.98).
- Budget: 30 settings, 12 whole-set reads of one team set at K = 2 and 6 at K = 4, the first full reading above counted among the 6. At a limit the search stops and is reported.

### Milestone 4, the plays Joseph flagged: what was run

- Evaluations: 28 settings scored on half the real plays of the four search sets, and 2 more read for F2 alone: 30, the whole budget. Whole-set reads of single sets: 6 at K = 2 (budget 12) and 4 at K = 4 (budget 6), this report's run included. Besides: four quick and two full ratings runs, the fun checks, and the rates of the three faults on a soak of generated plays, which reads no real play. The forms of the three fixes were compared on that soak before the plan, about 45 variants.
- What did it: a back who runs on his bounce gets outside more often than he is caught, so stuffs fell by 2.8 points and gains of 4 to 8 yards grew. More arm tackles by blocked men and a shallower fill bring the stuffs back; looser linebackers and defensive backs bring back the long runs. The fixes together took half of the line's worth (K1 1.00x the engine's change after the fifth re-tune, 0.52x with the fixes and no search; which of the three was not traced), and a stronger block.driftPerTick gives most of it back (0.87x).
- Off the plan: the Goal Line front's corners went from 4 to 3 yards deep (data/live/fronts.json, designed). With a back who runs his bounce, Heavy scored more often from the 5 into Goal Line than into Nickel Cover 3, which a test forbids. Nine other spots were tried, at the 5 only, and nine changes of a knob were read there on generated plays to look for the cause; none of those was kept.
- Each set of teams at K = 2 near the end (block.driftPerTick 0.055 and missStunTicks 12 in, the last steps of fillYards, tacklerBase and offBlockWrapByScore not yet). Every row not named passes.

| team seed | mean | stuffed % | 10+ % | 20+ % | 40+ % | SD | binnedTv | short yardage stuffed % | red zone stuffed % | rows that miss |
|---|---|---|---|---|---|---|---|---|---|---|
| 20261218 | 4.03 | 16.6 | 7.69 | 1.67 | 0.45 | 5.62 | 0.026 | 24.1 | 24.3 | none |
| 20270101 | 4.18 | 15.9 | 8.27 | 1.73 | 0.42 | 5.63 | 0.030 | 23.4 | 23.2 | mean, binnedTv |
| 20270102 | 4.12 | 15.8 | 8.00 | 1.66 | 0.39 | 5.52 | 0.031 | 24.3 | 23.4 | stuffed, binnedTv |
| 20270103 | 3.98 | 16.6 | 7.57 | 1.57 | 0.39 | 5.43 | 0.026 | 24.8 | 24.4 | 10+ |

- Result: every gated row passes, binnedTv for the first time (0.0231). The final values were read whole on the gated set of teams only; on half the plays at K = 1 the mean of sets 20270101 and 20270102 was 4.19 and 4.17, at or just over its limit. F2's plays with over 4 moments are at 4.96% of 5%, 8 plays in 20,000 from failing: the thinnest margin there is. K7's 4 to 9 yard reading is 1.95x of 2x.

### Every tuned knob, before and after

Milestone 3 is the committed fit, commit 2f0f27d; the trial is commit 88dc8a3. "First re-tune and review fixes" is the state before the short re-tune's search; the review fixes set defense.lbStepEffort (0.06 after the first re-tune) and defense.dbBackpedalEffort (0.072). The short re-tune is commit 6f0c342, the third ed825bd, the fourth 1c4248f and the fifth 6c9445e. Since the fourth, the four score tables start at a score of -4 instead of -2, so they list four results, and fallByCarry's points sit at edges of -0.4, 0 and 0.4 instead of -1, 0 and 1.

| knob (a table lists its results left to right) | milestone 3 | trial | first re-tune and review fixes | short re-tune | third re-tune | fourth re-tune | fifth re-tune | touch-up, now |
|---|---|---|---|---|---|---|---|---|
| ratings.reaction.msByPosition LB, CB, S | 150, 200, 200 | 150, 200, 200 | 125, 130, 130 | 125, 130, 130 | 125, 130, 130 | 125, 130, 130 | 125, 130, 130 | 125, 130, 130 |
| ratings.topSpeed.bySpeed | 0.88, 1.0, 1.1 | 0.88, 1.0, 1.1 | 0.88, 1.0, 1.1 | 0.88, 1.0, 1.1 | 0.97, 1, 1.022 | 0.98, 1, 1.012 | 0.98, 1, 1.012 | 0.98, 1, 1.012 |
| defense.fillYards | 4.75 | 7 | 8.5 | 8.5 | 8.5 | 8.2 | 8.2 | 7 |
| defense.fillToGainShare | 1.0312 | 2.2 | 1.45 | 1.5 | 2.05 | 2.3 | 3 | 2 |
| defense.fillChaseYards | 0.75 | 4.6 | 4.6 | 4.6 | 4.6 | 4.6 | 4.6 | 4.6 |
| defense.dbBackpedalEffort | 0.2379 | 0.1379 | 0.115 | 0.115 | 0.115 | 0.115 | 0.115 | 0.115 |
| defense.pursuitSpeedShare | 1.025 | 0.965 | 1.132 | 1.132 | 0.83 | 0.83 | 0.83 | 0.83 |
| defense.dbDepthSpreadYards | 1 | 3.2 | 3.98 | 3.98 | 6.5 | 8.5 | 7 | 7 |
| defense.lbDepthSpreadYards | none | 4.5 | 4.06 | 4.06 | 4.06 | 3.5 | 3.8 | 3.8 |
| defense.lbStepEffort | 0.3 | 0.05 | 0.12 | 0.12 | 0.12 | 0.12 | 0.12 | 0.12 |
| defense.deepInsetYards | 1 | 1 | 1 | 1 | 3.2 | 3.2 | 8 | 8 |
| handoff.byFormation tick, shotgun, pistol, underCenter, heavy | 14, 14, 12, 12 | 14, 14, 12, 12 | 14, 14, 12, 12 | 14, 14, 14, 14 | 13, 12, 14, 14 | 14, 13, 14, 14 | 14, 13, 14, 14 | 14, 13, 14, 14 |
| carrier.pressEffort | 0.7508 | 0.67 | 0.62 | 0.595 | 0.623 | 0.605 | 0.605 | 0.6 |
| carrier.pressUntilY | 1.0078 | 0.2578 | 0.8178 | 1.2 | 1.2 | 1.2 | 1.2 | 1.2 |
| carrier.speedShare | 0.95 | 0.975 | 1 | 1 | 0.99 | 0.99 | 0.99 | 0.97 |
| carrier.avoidWeight | 2.5 | 3.4 | 3.32 | 3.32 | 3.32 | 3.32 | 3.32 | 3.32 |
| block.startNoise | 1.5 | 1.6 | 1.92 | 1.92 | 1.92 | 2.1 | 2.1 | 2.1 |
| block.noisePerTick | 0.25 | 0.15 | 0.15 | 0.15 | 0.15 | 0.15 | 0.15 | 0.15 |
| block.driftPerTick | 0.0702 | 0.042 | 0.042 | 0.042 | 0.042 | 0.042 | 0.042 | 0.055 |
| block.pushByLeverage at -1 | -2.719 | -2.719 | -3.8 | -4 | -4.4 | -4.4 | -4.4 | -4.4 |
| block.defenderWeights skill, strength | 0.6, 0.4 | 0.45, 0.3 | 0.35, 0.22 | 0.35, 0.22 | 0.35, 0.22 | 0.35, 0.22 | 0.35, 0.22 | 0.35, 0.22 |
| block.shedAt | 1.0 | 1.0 | 1.15 | 1.15 | 1.15 | 1.15 | 1.15 | 1.15 |
| block.doubleBonus | 0.8 | 1.2 | 1.2 | 1.2 | 1.2 | 1.2 | 1.2 | 1.2 |
| block.stunTicks | 8 | 12 | 12 | 12 | 12 | 12 | 12 | 12 |
| lanes.commitBonus | 0.3 | 0.1 | 0.8 | 0.8 | 0.8 | 0.8 | 0.8 | 0.8 |
| cut.winByEdge | 0.2125, 0.4625, 0.7625 | 0.2125, 0.4625, 0.7625 | 0.1, 0.35, 0.65 | 0.1, 0.35, 0.65 | 0.06, 0.28, 0.55 | 0.06, 0.28, 0.55 | 0.06, 0.28, 0.55 | 0.06, 0.28, 0.55 |
| cut.carrierWeights elusiveness, agility | 0.6, 0.4 | 0.6, 0.4 | 0.6, 0.4 | 0.6, 0.4 | 0.4, 0.2 | 0.28, 0.15 | 0.28, 0.15 | 0.28, 0.15 |
| cut.stunTicks | 6 | 23 | 23 | 23 | 12 | 12 | 12 | 12 |
| cut.stunSpeedShare | 0.4 | 0.4 | 0.4 | 0.4 | 0.15 | 0.15 | 0.15 | 0.15 |
| cut.cooldownTicks | 6 | 30 | 30 | 30 | 30 | 30 | 30 | 30 |
| tackle.wrapByScore | 0.386, 0.736, 0.886 | 0.446, 0.796, 0.946 | 0.458, 0.808, 0.958 | 0.478, 0.828, 0.978 | 0.47, 0.845, 0.97 | 0.095, 0.47, 0.845, 0.97 | 0.095, 0.47, 0.845, 0.97 | 0.095, 0.47, 0.845, 0.97 |
| tackle.breakByScore | 0.2, 0.07, 0.02 | 0.2, 0.07, 0.02 | 0.2, 0.07, 0.02 | 0.2, 0.07, 0.02 | 0.2, 0.07, 0.02 | 0.33, 0.2, 0.07, 0.02 | 0.33, 0.2, 0.07, 0.02 | 0.33, 0.2, 0.07, 0.02 |
| tackle.offBlockWrapByScore | 0.0509, 0.0909, 0.1809 | 0.0359, 0.0759, 0.1659 | 0.048, 0.082, 0.134 | 0.038, 0.072, 0.124 | 0.069, 0.103, 0.155 | 0.032, 0.066, 0.1, 0.152 | 0.027, 0.059, 0.091, 0.143 | 0.045, 0.077, 0.109, 0.161 |
| tackle.holdBreakByScore | 0.15, 0.05, 0.01 | 0.076, 0.016, 0.001 | 0.05, 0.008, 0 | 0.05, 0.008, 0 | 0.05, 0.008, 0 | 0.092, 0.05, 0.008, 0 | 0.092, 0.05, 0.008, 0 | 0.092, 0.05, 0.008, 0 |
| tackle.wrapHold | 0.35 | 0.42 | 0.3 | 0.3 | 0.3 | 0.17 | 0.14 | 0.14 |
| tackle.fallByCarry | 0.1, 0.5, 0.9 | 0, 0.3, 0.7 | 0, 0.21, 0.61 | 0, 0.21, 0.61 | 0, 0.21, 0.61 | 0, 0.17, 0.76 | 0, 0.12, 0.71 | 0, 0.12, 0.71 |
| tackle.dragPerTackler | 2.0 | 1.6 | 1.45 | 1.45 | 1.45 | 1.45 | 1.45 | 1.45 |
| tackle.missStunTicks | 20 | 39 | 20 | 20 | 10 | 10 | 10 | 12 |
| tackle.missSpeedShare | 0.3 | 0.3 | 0.3 | 0.3 | 0.1 | 0.1 | 0.1 | 0.1 |
| tackle.brokenStunTicks | 10 | 25 | 24 | 24 | 10 | 10 | 10 | 10 |
| tackle.tacklerBase LB, CB, S | 0.1, -1.3, -1.15 | 0, -1.1, -0.95 | -0.36, -1.1, -0.95 | -0.36, -1, -0.85 | -1.75, -0.45, -0.02 | -1.75, -0.45, -0.02 | -1.75, -0.45, -0.02 | -1.8, -0.72, -0.27 |
| tackle.carrierWeights elusiveness, strength, speed | 0.4, 0.35, 0.25 | 0.4, 0.35, 0.25 | 0.4, 0.35, 0.25 | 0.4, 0.35, 0.25 | 0.17, 0.02, 0 | 0.17, 0.14, 0 | 0.17, 0.155, 0 | 0.15, 0.135, 0 |
| fumble.perHit | 0.0083 | 0.0083 | 0.0091 | 0.0091 | 0.0091 | 0.0091 | 0.0091 | 0.0091 |`;

/** Section 4, speed (spec, Speed: a lever plan in the 300 to 600 us band). Prose for the report. */
const SPEED = `scripts/live/speed.ts on Joseph's machine (docs/PERF.md, 2026-12-19): headless mean 311 and 317 us, p99 680 and 698 us a play over two runs, 47.7 ticks a play at 6.5 to 6.6 us a tick, inside the spec's 300 to 600 us band, over the 300 us line. Levers, by the share of the headless profile they would cut (estimates, except where marked done):
- Done: the view's self is built field by field instead of by an object spread (about 3%, same bits).
- Done 2026-12-25 (Joseph approved the seam change): the built-in AI reads the world directly instead of a copied, frozen view; outside controllers keep the copy. Same bits. Measured with the next two done levers at 0.65 of the headless time on a cloud Xeon (docs/PERF.md, 2026-12-25), not yet on Joseph's machine; at that ratio his 311 to 317 us would be about 205 us.
- Milestone 4 re-tune, 2026-12-26: a play costs about 1.1 to 1.2 times what it did before it on the same cloud machine (docs/PERF.md), so Joseph's estimate above becomes about 225 to 245 us. Not measured on his machine.
- A cheaper square root: a better first guess and 3 Newton steps instead of 5 (about 4 of its 10%). Changes last bits, so the golden digest and calibration move.
- Done 2026-12-25: skip players far from the ball by a squared-distance test first, in the AI's loops (about 2% measured, same bits).
- Done 2026-12-25: look a target up by index rather than by id (about 3% measured, same bits).
- Decide far-off players (receivers stalking, backside linemen) every other tick (10 to 20%). Changes plays, so it needs a ruling and a re-run of the calibration.`;

const read = (p: string): unknown => JSON.parse(readFileSync(join(REPO, p), "utf8"));
const sha = (p: string): string => createHash("sha256").update(readFileSync(join(REPO, p))).digest("hex");

/** inside-run.json with the --set overrides applied (path a.b.c, value JSON). */
function insideRun(sets: readonly string[]): unknown {
  const ir = read(INSIDE_RUN) as Record<string, unknown>;
  for (const s of sets) {
    const at = s.indexOf("=");
    const path = s.slice(0, at).split(".");
    let o = ir;
    for (const k of path.slice(0, -1)) o = o[k] as Record<string, unknown>;
    const last = path[path.length - 1] as string;
    if (!(last in o)) throw new Error(`--set ${s}: inside-run.json has no ${path.join(".")}`);
    o[last] = JSON.parse(s.slice(at + 1));
  }
  return ir;
}

interface Job {
  readonly sets: readonly string[];
  readonly k: number;
  readonly from: number;
  readonly to: number;
}

function loadData(sets: readonly string[]): LiveData {
  const engine = loadGameData().engine;
  return parseLiveData({ insideRun: insideRun(sets), alignments: read("data/live/alignments.json"), fronts: read("data/live/fronts.json"), why: read("data/live/why.json") }, engine.personnel);
}

function loadSet(): { situations: ReplaySituation[]; presets: string[]; seed: number; k: number; teams: TeamPool[] } {
  const tol = liveTolerancesSchema.parse(read(TOLERANCES));
  const sit = liveSituationsSchema.parse(read(SITUATIONS));
  const [lo, hi] = tol.inSampleSeasons;
  if (sit.seasons.some((s) => s < lo || s > hi)) throw new Error(`${SITUATIONS} holds a season outside ${lo}-${hi}`);
  const engine = loadGameData().engine;
  const teamRng = Rng.fromSeed(tol.seed);
  const teams = Array.from({ length: TEAMS }, (_, i) => generateTeam(teamRng, engine, `T${i}`));
  return { situations: liveReplaySituations(sit), presets: sit.presets, seed: tol.seed, k: tol.simulationsPerPlay, teams };
}

/** One worker's share: situations [from, to), with the real-play index the whole set gives the first. */
function runJob(job: Job): ReplayPlay[] {
  const set = loadSet();
  let first = 0;
  for (let i = 0; i < job.from; i++) first += (set.situations[i] as ReplaySituation).count;
  return replayInsideRuns(set.situations.slice(job.from, job.to), loadData(job.sets), { presets: set.presets, k: job.k, seed: set.seed, teams: set.teams, firstPlay: first });
}

if (!isMainThread) {
  const plays = runJob(workerData as Job);
  const n = plays.length;
  const yards = new Int32Array(n);
  const fumble = new Uint8Array(n);
  const sit = new Int32Array(3 * n);
  plays.forEach((p, i) => {
    yards[i] = p.yards;
    fumble[i] = p.fumble ? 1 : 0;
    sit[3 * i] = p.yardLine100;
    sit[3 * i + 1] = p.down;
    sit[3 * i + 2] = p.distance;
  });
  parentPort?.postMessage({ yards, fumble, sit }, [yards.buffer, fumble.buffer, sit.buffer]);
} else {
  await main();
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const opt = (name: string): string | undefined => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? undefined : args[i + 1];
  };
  const sets: string[] = [];
  args.forEach((a, i) => {
    if (a === "--set") sets.push(args[i + 1] as string);
  });
  const report = args.includes("--report");
  const set = loadSet();
  const k = opt("k") === undefined ? set.k : Number(opt("k"));
  if (report && (sets.length > 0 || k !== set.k)) {
    console.error("--report runs the committed data at tolerances.json's K only (no --set, no --k)");
    process.exit(2);
  }
  loadData(sets); // fail fast on a bad override
  const workers = Math.max(1, Number(opt("workers") ?? Math.max(1, availableParallelism() - 2)));
  const total = set.situations.reduce((s, x) => s + x.count, 0);
  // Contiguous chunks of about equal real plays.
  const bounds: number[] = [0];
  let acc = 0;
  set.situations.forEach((s, i) => {
    acc += s.count;
    if (acc >= (total * bounds.length) / workers && bounds.length < workers) bounds.push(i + 1);
  });
  bounds.push(set.situations.length);
  const started = process.hrtime.bigint();
  const parts = await Promise.all(
    bounds.slice(0, -1).map(
      (from, w) =>
        new Promise<{ yards: Int32Array; fumble: Uint8Array; sit: Int32Array }>((resolve, reject) => {
          const job: Job = { sets, k, from, to: bounds[w + 1] as number };
          const worker = new Worker(new URL(import.meta.url), { workerData: job });
          worker.once("message", resolve);
          worker.once("error", reject);
        }),
    ),
  );
  const seconds = Number(process.hrtime.bigint() - started) / 1e9;
  const plays: ReplayPlay[] = [];
  for (const p of parts) for (let i = 0; i < p.yards.length; i++) plays.push({ yards: p.yards[i] as number, fumble: p.fumble[i] === 1, yardLine100: p.sit[3 * i] as number, down: p.sit[3 * i + 1] as number, distance: p.sit[3 * i + 2] as number });

  const tol = liveTolerancesSchema.parse(read(TOLERANCES));
  const tg = liveTargetsSchema.parse(read(TARGETS));
  const rows = replayMetrics(plays, tol, tg, { fumbleTarget: "allInsideRuns", scope: "insample" });
  const bins = replayBins(plays, tol, tg);
  const misses = rows.filter((r) => r.status === "miss");
  console.log(`replay: ${total} real plays x ${k} = ${plays.length} sim plays, seed ${set.seed}, ${parts.length} workers, ${seconds.toFixed(1)} s (${cpus()[0]?.model ?? "cpu"})`);
  console.log(table(rows));
  console.log(`bins (sim / real, %): ${bins.map((b) => `${b.id} ${(100 * b.sim).toFixed(1)}/${(100 * b.real).toFixed(1)}`).join("  ")}`);
  console.log(misses.length === 0 ? "all gated metrics pass" : `gated misses: ${misses.map((m) => m.id).join(", ")}`);
  const log = opt("log");
  if (log !== undefined) {
    const brief = rows.filter((r) => r.status !== "report").map((r) => `${r.id}=${fmt(r.predicted, r.unit)}${r.status === "miss" ? "!" : ""}`).join(" ");
    appendFileSync(log, `${new Date().toISOString()} k=${k} ${sets.length === 0 ? "(committed)" : sets.join(" ")} | misses ${misses.length} | ${brief}\n`);
  }
  const json = opt("json");
  if (json !== undefined) writeFileSync(json, JSON.stringify({ k, sets, rows, bins }));
  if (report) writeFileSync(join(REPO, REPORT), reportText(rows, bins, { total, sims: plays.length, seed: set.seed, k, tolHash: sha(TOLERANCES), irHash: sha(INSIDE_RUN), targetsHash: sha(TARGETS), situationsHash: sha(SITUATIONS) }));
  process.exit(misses.length === 0 ? 0 : 1);
}

function fmt(v: number | null, unit: string): string {
  if (v === null || Number.isNaN(v)) return "-";
  return unit === "tv" ? v.toFixed(4) : v.toFixed(2);
}

function table(rows: readonly ReplayRow[]): string {
  const head = "| metric | predicted | actual | real n | sim n | 95% interval of actual | tolerance | gap | status |\n|---|---|---|---|---|---|---|---|---|";
  const body = rows.map((r) => {
    const unit = r.unit === "pp" || r.unit === "interval" ? " %" : r.unit === "yd" ? " yd" : r.unit === "relative" ? " yd (SD)" : "";
    const tol = r.tolerance === null ? "-" : r.unit === "interval" ? `inside the interval widened ${r.tolerance}x` : `${r.tolerance} ${r.unit}`;
    const ci = r.ci95 === null ? "-" : `${r.ci95[0].toFixed(2)} to ${r.ci95[1].toFixed(2)}`;
    const gap = r.gap === null ? "-" : r.unit === "relative" ? `${(100 * r.gap).toFixed(1)}%` : fmt(r.gap, r.unit);
    return `| \`${r.id}\` | ${fmt(r.predicted, r.unit)}${unit} | ${fmt(r.actual, r.unit)}${r.actual === null ? "" : unit} | ${r.n.toLocaleString("en-US")} | ${r.simN.toLocaleString("en-US")} | ${ci} | ${tol} | ${gap} | ${r.status} |`;
  });
  return [head, ...body].join("\n");
}

interface Meta {
  readonly total: number;
  readonly sims: number;
  readonly seed: number;
  readonly k: number;
  readonly tolHash: string;
  readonly irHash: string;
  readonly targetsHash: string;
  readonly situationsHash: string;
}

/** The engine's step 4 in-sample inside-run rows (docs/ENGINE_REPORT.md section 2), for comparison. */
function engineRows(): string[] {
  const text = readFileSync(join(REPO, "docs/ENGINE_REPORT.md"), "utf8");
  const s2 = text.slice(text.indexOf("## 2."), text.indexOf("## 3."));
  return s2.split("\n").filter((l) => /^\| `(meanYards\.insideRun|classShare\.insideRun\.[a-z0-9_]+)` \|/.test(l));
}

function reportText(rows: readonly ReplayRow[], bins: readonly { id: string; sim: number; real: number }[], m: Meta): string {
  const misses = rows.filter((r) => r.status === "miss");
  return `# LIVE_REPORT.md

Generated by \`node --import ./scripts/engine/register.mjs scripts/live/replay.ts --report\` from the repo root. Do not edit by hand; rerun the command. Live play spike, milestone 3 (docs/specs/spike-live-play-sim.md, criteria 3.3 to 3.5).

Tolerances \`${TOLERANCES}\` sha256 \`${m.tolHash}\` (pre-registered; docs/DECISIONS.md, "Milestone 3: tolerances pre-registered"). Knobs \`${INSIDE_RUN}\` sha256 \`${m.irHash}\`. Targets \`${TARGETS}\` sha256 \`${m.targetsHash}\`. Situations \`${SITUATIONS}\` sha256 \`${m.situationsHash}\`.

## 1. In-sample realism check, 2016-2023 (the tuning set)

${misses.length === 0 ? "All gated metrics pass." : `Gated misses: ${misses.map((r) => `\`${r.id}\``).join(", ")}.`} ${m.total.toLocaleString("en-US")} real inside runs (shotgun, underCenter, pistol and heavy) replayed ${m.k} times each, ${m.sims.toLocaleString("en-US")} sim plays, seed ${m.seed}, a defense preset per play drawn from the step 2 defense caller's shares for its situation, ${TEAMS} generated league-average teams. Actuals are unweighted, one count per real play. Shares are percent. The SD's tolerance is relative (|predicted - actual| / actual). binnedTv is the total variation distance over the tolerance bins (actual 0 by definition). The tail check puts the sim's 40+ share over all ${m.sims.toLocaleString("en-US")} sim plays (at least tail.simPlays, 100,000) inside the real share's 95% Wilson interval widened 2x; its real n counts real 40+ plays. The longest play is reported, not gated. The fumble gate compares against every inside run's fumble rate (\`allInsideRuns.fumbleRate\`, lead 2026-12-18), not the replayed plays' 0.51%, which misses fumbles on plays with no recorded formation.

${table(rows)}

Yards distribution over the tolerance bins, sim against real (percent of plays):

| bin | ${bins.map((b) => b.id).join(" | ")} |
|---|${bins.map(() => "---").join("|")}|
| sim | ${bins.map((b) => (100 * b.sim).toFixed(2)).join(" | ")} |
| real | ${bins.map((b) => (100 * b.real).toFixed(2)).join(" | ")} |

## 2. Beside the engine (step 4, in-sample)

The current engine's own in-sample inside-run rows from docs/ENGINE_REPORT.md section 2, copied as they are. They are season-weighted (weighted n 20,475 of 50,832 plays) and use the engine's classes (loss is yards below zero, fumbles in their own class), so they are not the same measures as section 1: the mean is the closest comparison (spike ${fmt(rows.find((r) => r.id === "meanYards")?.predicted ?? null, "yd")} yd against the engine's predicted mean below).

| metric | what | predicted | actual | plays | n (weighted) | effective n | 95% interval of actual | tolerance | status |
|---|---|---|---|---|---|---|---|---|---|
${engineRows().join("\n")}

## 3. The fit (criterion 3.4)

${FIT}

Every value lives in ${INSIDE_RUN}. What stays in code is the shape of the rules: a beaten man gets his speed back evenly over his stun, a linebacker's step across is the back's sideways speed over a back's top speed, and a runner is stuck when he is slower than one tick of a back's acceleration. More in docs/DECISIONS.md, "Milestone 3: calibration", "Milestone 3: the second level's stagger" and "Milestone 3: binnedTv miss accepted".

## 4. Speed

${SPEED}
`;
}
