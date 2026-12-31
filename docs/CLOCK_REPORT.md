# CLOCK_REPORT.md

AI coach clock sense (docs/specs/m2-ai-coach-clock.md): how often the average coach makes each late-clock mistake, next to real teams (milestone 0), and what the clock sense layer changes (milestone 1, "Before and after the layer"). Those tables are the average coach's. "With coach styles on" has the same games with each team's own coordinators calling, as the app plays. Milestone 2 turned the layer on for both teams of every quick-play and franchise game; `sim:game` and the calibrated baseline still run without it (docs/MODEL.md, "Clock sense layer"). docs/MODEL.md ("Clock sense") lists each rule's real denominator and contrary cases.

- Sim: average coach v average coach, regular season, game seeds 1-1000 in each league. 10,000 games are league seeds 2026 and 1-9; 4,000 are 2026, 1, 2 and 3. `node --import ./scripts/engine/register.mjs scripts/game/clock-sense.ts` writes data/game/clock-sense.sim.json in about 4 minutes, with the first games that show each mistake.
- Real: nflverse play-by-play, regular season 2016-2023, 2,095 games. `uv run --project pipeline python -m pipeline.game.clock_sense` writes data/game/clock-sense.real.json; `--cases` prints the plays behind the counts. No 2024 or 2025 row is read.
- Definitions: the docstring of pipeline/game/clock_sense.py. "Range" is 42 yards or closer unless a row says otherwise; R1's is 40.

## Counts

| Row | Measure | Sim, 4,000 games | Sim, 10,000 games | Real, 2,095 games |
|---|---|---|---|---|
| 1 | R1 state: field goals of non-spike calls | 25 of 102 | 49 of 217 | 118 of 118 |
| 1b | Same, 5-8 s | 9 of 62 | 26 of 144 | 38 of 48 |
| 2 | Regulation ends, tied or down 1-3 in range, no kick | 178 | 432 | 11 |
| 2b | Of those, tied with a timeout, run-off hit 0:00 | 10 | 26 | 0 |
| 3 | Q2 own timeout after own kneel, of Q2 kneels | 632 of 1220 | 1585 of 3106 | 0 of 677 |
| 4 | Q2 kneels in range, of Q2 snaps in range | 324 of 56587 | 808 of 141611 | 0 of 29513 |
| 5 | R5 state: kneels of 4th-down snaps | 8 of 3617 | 14 of 8975 | 0 of 1738 |
| 6 | Down 1-3 in range: kneels with no kick after, of kneels | 11 of 16 | 21 of 35 | 0 of 36 |
| 7 | Q4 leading: own timeout after own kneel, of kneels | 79 of 4942 | 180 of 12432 | 20 of 2398 |
| 1, by call | R1 state, all calls | 25 field goals, 74 runs or passes, 2 kneels, 1 punts, 4 spikes | 49 field goals, 162 runs or passes, 4 kneels, 2 punts, 9 spikes | 118 field goals, 0 runs or passes, 0 kneels, 0 punts, 21 spikes |
| 1, tied | R1 state, tied | 9 field goals, 14 runs or passes, 2 kneels, 1 punts, 1 spikes | 22 field goals, 29 runs or passes, 3 kneels, 2 punts, 1 spikes | 65 field goals, 0 runs or passes, 0 kneels, 0 punts, 10 spikes |
| 1, down 1-3 | R1 state, down 1-3 | 16 field goals, 60 runs or passes, 0 kneels, 0 punts, 3 spikes | 27 field goals, 133 runs or passes, 1 kneels, 0 punts, 8 spikes | 53 field goals, 0 runs or passes, 0 kneels, 0 punts, 11 spikes |
| 1, wiped out | R1 state, plays a penalty wiped out | 0 field goals, 2 runs or passes, 0 kneels, 0 punts, 0 spikes | 0 field goals, 9 runs or passes, 0 kneels, 0 punts, 0 spikes | 2 field goals, 0 runs or passes, 0 kneels, 0 punts, 0 spikes |
| 1, 41-42 | Q4, 4 s or less, range 41-42 | 2 field goals, 6 runs or passes, 0 kneels, 1 punts, 0 spikes | 2 field goals, 14 runs or passes, 0 kneels, 2 punts, 0 spikes | 2 field goals, 0 runs or passes, 0 kneels, 0 punts, 0 spikes |
| 1, 43-51 | Q4, 4 s or less, range 43-51 | 1 field goals, 29 runs or passes, 0 kneels, 0 punts, 1 spikes | 8 field goals, 63 runs or passes, 1 kneels, 2 punts, 1 spikes | 9 field goals, 8 runs or passes, 0 kneels, 0 punts, 2 spikes |
| 1, overtime | R1 state in overtime | 1 field goals, 5 runs or passes, 1 kneels, 0 punts, 0 spikes | 4 field goals, 8 runs or passes, 1 kneels, 0 punts, 0 spikes | 9 field goals, 0 runs or passes, 0 kneels, 0 punts, 2 spikes |
| 2, by cause | What used up the clock | 121 the play, 57 the run-off, 0 a wiped-out last play | 268 the play, 159 the run-off, 5 a wiped-out last play | 7 the play, 4 the run-off, 0 a wiped-out last play |
| 2, by last call | The last snap's call | 168 runs or passes, 9 kneels, 1 spikes | 409 runs or passes, 18 kneels, 5 spikes | 10 runs or passes, 0 kneels, 1 spikes |
| 2, tied, by timeouts | Tied, by own timeouts and cause | 11 play with 0 left, 10 run-off with 0 left, 17 play with 1+ left, 10 run-off with 1+ left, 0 wiped-out last play | 19 play with 0 left, 33 run-off with 0 left, 34 play with 1+ left, 26 run-off with 1+ left, 1 wiped-out last play | 1 play with 0 left, 1 run-off with 0 left, 2 play with 1+ left, 0 run-off with 1+ left, 0 wiped-out last play |
| 2, down 1-3, by timeouts | Down 1-3, by own timeouts and cause | 55 play with 0 left, 37 run-off with 0 left, 38 play with 1+ left, 0 run-off with 1+ left, 0 wiped-out last play | 124 play with 0 left, 100 run-off with 0 left, 91 play with 1+ left, 0 run-off with 1+ left, 4 wiped-out last play | 3 play with 0 left, 3 run-off with 0 left, 1 play with 1+ left, 0 run-off with 1+ left, 0 wiped-out last play |
| R2 state | Q4 dead balls, clock running | 41 own timeout, 5 other team's timeout, 12 snapped in time, 10 ran out | 98 own timeout, 9 other team's timeout, 20 snapped in time, 26 ran out | 77 own timeout, 18 other team's timeout, 5 snapped in time, 0 ran out |
| R2 state, overtime | Same in overtime | 11 own timeout, 0 other team's timeout, 2 snapped in time, 1 ran out | 29 own timeout, 1 other team's timeout, 7 snapped in time, 3 ran out | 8 own timeout, 1 other team's timeout, 1 snapped in time, 0 ran out |
| 3, not the last snap | Q2 kneels followed by another snap of that team's in the quarter | 731 | 1844 | 12 |
| 4, final 60 s | Q2 snaps in range in the final 60 s | 7448 | 18502 | 5623 |
| 4, last 4 s | Q2, 4 s or less, range 3-42: all calls | 77 field goals, 488 runs or passes, 39 kneels, 4 punts, 1 spikes | 193 field goals, 1232 runs or passes, 92 kneels, 11 punts, 9 spikes | 395 field goals, 17 runs or passes, 0 kneels, 0 punts, 48 spikes |
| 4, last 4 s, 3-10 | Same, range 3-10 | 13 field goals, 65 runs or passes, 7 kneels, 0 punts, 0 spikes | 36 field goals, 198 runs or passes, 20 kneels, 0 punts, 2 spikes | 48 field goals, 1 runs or passes, 0 kneels, 0 punts, 1 spikes |
| 4, last 4 s, 11-42 | Same, range 11-42 | 64 field goals, 423 runs or passes, 32 kneels, 4 punts, 1 spikes | 157 field goals, 1034 runs or passes, 72 kneels, 11 punts, 7 spikes | 347 field goals, 16 runs or passes, 0 kneels, 0 punts, 47 spikes |
| 4, last 4 s, 1-2 | Same, range 1-2 | 3 field goals, 17 runs or passes, 3 kneels, 0 punts, 0 spikes | 4 field goals, 45 runs or passes, 8 kneels, 0 punts, 0 spikes | 13 field goals, 19 runs or passes, 0 kneels, 0 punts, 2 spikes |
| 5, by period | R5 state: 4th-down snaps | 3617 in Q4, 0 in overtime | 8975 in Q4, 0 in overtime | 1738 in Q4, 0 in overtime |
| 6, no timeouts | R6 state (Q4): kneels of snaps | 4 of 446 | 8 of 1061 | 7 of 275 |
| 6, no timeouts, after | R6 state: what followed the kneel | 1 then a field goal, 0 then a kneel, 1 then another play, 2 no more snap | 2 then a field goal, 0 then a kneel, 3 then another play, 3 no more snap | 3 then a field goal, 4 then a kneel, 0 then another play, 0 no more snap |
| 6, 1+ timeouts | Q4 with a timeout: kneels of snaps | 12 of 5265 | 27 of 12752 | 29 of 2327 |
| 6, 1+ timeouts, after | Q4 with a timeout: what followed the kneel | 4 then a field goal, 0 then a kneel, 8 then another play, 0 no more snap | 10 then a field goal, 2 then a kneel, 15 then another play, 0 no more snap | 16 then a field goal, 13 then a kneel, 0 then another play, 0 no more snap |
| 6, down 1 | Q4, down 1: what followed the kneel | 2 then a field goal, 0 then a kneel, 4 then another play, 1 no more snap | 7 then a field goal, 1 then a kneel, 8 then another play, 1 no more snap | 15 then a field goal, 15 then a kneel, 0 then another play, 0 no more snap |
| 6, down 2 | Q4, down 2: what followed the kneel | 3 then a field goal, 0 then a kneel, 5 then another play, 1 no more snap | 5 then a field goal, 1 then a kneel, 10 then another play, 2 no more snap | 4 then a field goal, 2 then a kneel, 0 then another play, 0 no more snap |
| 6, down 3 | Q4, down 3: what followed the kneel | 0 then a field goal, 0 then a kneel, 0 then another play, 0 no more snap | 0 then a field goal, 0 then a kneel, 0 then another play, 0 no more snap | 0 then a field goal, 0 then a kneel, 0 then another play, 0 no more snap |
| 6, overtime | Down 1-3 in overtime: kneels of snaps | 0 of 94 | 0 of 222 | 0 of 72 |
| 7, by down | The kneel before the timeout | 27 on 1st, 30 on 2nd, 22 on 3rd, 0 on 4th | 69 on 1st, 68 on 2nd, 42 on 3rd, 1 on 4th | 1 on 1st, 3 on 2nd, 15 on 3rd, 1 on 4th |
| 7, by next snap | The snap after the timeout | 8 punts, 42 kneels, 8 field goals, 21 runs or passes, 0 none by that team | 23 punts, 99 kneels, 10 field goals, 47 runs or passes, 1 none by that team | 9 punts, 7 kneels, 1 field goals, 2 runs or passes, 1 none by that team |
| reported | Tied in range, Q4 or overtime: what followed a kneel | 14 then a field goal, 1 then a kneel, 41 then another play, 8 no more snap | 28 then a field goal, 5 then a kneel, 97 then another play, 17 no more snap | 24 then a field goal, 10 then a kneel, 2 then another play, 0 no more snap |
| reported | Q2 kneels outside range with more than 20 s left | 405 | 1038 | 99 |

The table is the output of `scripts/game/clock-sense.ts --show`.

## Reading the counts

- A play that a penalty wiped out isn't a snap on either side. nflverse marks it `no_play`, so the real side never counted it, while the spec's sim counts did. It is counted apart, because it still shows what the coach called. A pre-snap foul carries no call and is skipped.
- Real play-by-play doesn't say whether the last play or the run-off after it used up the clock. The real side calls a last snap with 10 s or less left "the play" and an earlier one "the run-off". That is a designed cut; all 11 real cases were read by hand and none contradicts it. The sim side reads it from the game's events.
- "A wiped-out last play" is a clock that died on a later play a penalty wiped out, or on a ten-second run-off after a foul.
- R2's state is the dead ball after a snap taken with 40 s or less left (one play clock), with the clock running, the offense tied in range and holding a timeout. The two sides differ here: the sim reads from its events whether the run-off reached 0:00, while the real side can't, so it leaves out a quarter that ended on a snap taken with 10 s or less (two real games, named in docs/MODEL.md). With the same cut the sim's 26 falls to 19 in the 4th quarter and its 3 to 1 in overtime.
- Row 7 counts any timeout by the kneeling team before its next snap in the quarter. One real case and one sim case come after a 4th-down kneel, when that team is already on defense.

## Before and after the layer

Milestone 1. The same games with the layer off (before) and on (after). `scripts/game/clock-sense-on.ts` plays them; its header has the commands. The results are in data/game/clock-sense.layer.json, and `--show` prints them. The before columns equal the counts above.

| Row | Measure | Before, 4,000 games | After, 4,000 games | Before, 10,000 games | After, 10,000 games | Real, 2,095 games |
|---|---|---|---|---|---|---|
| 1 | R1 state: field goals of non-spike calls | 25 of 102 | 106 of 106 | 49 of 217 | 238 of 238 | 118 of 118 |
| 1b | Same, 5-8 s | 9 of 62 | 7 of 61 | 26 of 144 | 24 of 146 | 38 of 48 |
| 2 | Regulation ends, tied or down 1-3 in range, no kick | 178 | 90 | 432 | 243 | 11 |
| 2b | Of those, tied with a timeout, run-off hit 0:00 | 10 | 0 | 26 | 0 | 0 |
| 3 | Q2 own timeout after own kneel, of Q2 kneels | 632 of 1220 | 0 of 863 | 1585 of 3106 | 1 of 2237 | 0 of 677 |
| 4 | Q2 kneels in range, of Q2 snaps in range | 324 of 56587 | 0 of 56607 | 808 of 141611 | 0 of 141700 | 0 of 29513 |
| 5 | R5 state: kneels of 4th-down snaps | 8 of 3617 | 0 of 3628 | 14 of 8975 | 0 of 8870 | 0 of 1738 |
| 6 | Down 1-3 in range: kneels with no kick after, of kneels | 11 of 16 | 11 of 14 | 21 of 35 | 19 of 29 | 0 of 36 |
| 7 | Q4 leading: own timeout after own kneel, of kneels | 79 of 4942 | 75 of 4923 | 180 of 12432 | 183 of 12412 | 20 of 2398 |
| 1, by call | R1 state, all calls | 25 field goals, 74 runs or passes, 2 kneels, 1 punts, 4 spikes | 106 field goals, 0 runs or passes, 0 kneels, 0 punts, 0 spikes | 49 field goals, 162 runs or passes, 4 kneels, 2 punts, 9 spikes | 238 field goals, 0 runs or passes, 0 kneels, 0 punts, 0 spikes | 118 field goals, 0 runs or passes, 0 kneels, 0 punts, 21 spikes |
| 1, tied | R1 state, tied | 9 field goals, 14 runs or passes, 2 kneels, 1 punts, 1 spikes | 34 field goals, 0 runs or passes, 0 kneels, 0 punts, 0 spikes | 22 field goals, 29 runs or passes, 3 kneels, 2 punts, 1 spikes | 77 field goals, 0 runs or passes, 0 kneels, 0 punts, 0 spikes | 65 field goals, 0 runs or passes, 0 kneels, 0 punts, 10 spikes |
| 1, down 1-3 | R1 state, down 1-3 | 16 field goals, 60 runs or passes, 0 kneels, 0 punts, 3 spikes | 72 field goals, 0 runs or passes, 0 kneels, 0 punts, 0 spikes | 27 field goals, 133 runs or passes, 1 kneels, 0 punts, 8 spikes | 161 field goals, 0 runs or passes, 0 kneels, 0 punts, 0 spikes | 53 field goals, 0 runs or passes, 0 kneels, 0 punts, 11 spikes |
| 1, wiped out | R1 state, plays a penalty wiped out | 0 field goals, 2 runs or passes, 0 kneels, 0 punts, 0 spikes | 1 field goals, 0 runs or passes, 0 kneels, 0 punts, 0 spikes | 0 field goals, 9 runs or passes, 0 kneels, 0 punts, 0 spikes | 3 field goals, 0 runs or passes, 0 kneels, 0 punts, 0 spikes | 2 field goals, 0 runs or passes, 0 kneels, 0 punts, 0 spikes |
| 1, 41-42 | Q4, 4 s or less, range 41-42 | 2 field goals, 6 runs or passes, 0 kneels, 1 punts, 0 spikes | 10 field goals, 0 runs or passes, 0 kneels, 0 punts, 0 spikes | 2 field goals, 14 runs or passes, 0 kneels, 2 punts, 0 spikes | 22 field goals, 0 runs or passes, 0 kneels, 0 punts, 0 spikes | 2 field goals, 0 runs or passes, 0 kneels, 0 punts, 0 spikes |
| 1, 43-51 | Q4, 4 s or less, range 43-51 | 1 field goals, 29 runs or passes, 0 kneels, 0 punts, 1 spikes | 1 field goals, 26 runs or passes, 0 kneels, 0 punts, 1 spikes | 8 field goals, 63 runs or passes, 1 kneels, 2 punts, 1 spikes | 7 field goals, 68 runs or passes, 1 kneels, 2 punts, 1 spikes | 9 field goals, 8 runs or passes, 0 kneels, 0 punts, 2 spikes |
| 1, overtime | R1 state in overtime | 1 field goals, 5 runs or passes, 1 kneels, 0 punts, 0 spikes | 0 field goals, 6 runs or passes, 1 kneels, 0 punts, 0 spikes | 4 field goals, 8 runs or passes, 1 kneels, 0 punts, 0 spikes | 3 field goals, 9 runs or passes, 1 kneels, 0 punts, 0 spikes | 9 field goals, 0 runs or passes, 0 kneels, 0 punts, 2 spikes |
| 2, by cause | What used up the clock | 121 the play, 57 the run-off, 0 a wiped-out last play | 41 the play, 49 the run-off, 0 a wiped-out last play | 268 the play, 159 the run-off, 5 a wiped-out last play | 106 the play, 137 the run-off, 0 a wiped-out last play | 7 the play, 4 the run-off, 0 a wiped-out last play |
| 2, by last call | The last snap's call | 168 runs or passes, 9 kneels, 1 spikes | 84 runs or passes, 6 kneels, 0 spikes | 409 runs or passes, 18 kneels, 5 spikes | 233 runs or passes, 10 kneels, 0 spikes | 10 runs or passes, 0 kneels, 1 spikes |
| 2, tied, by timeouts | Tied, by own timeouts and cause | 11 play with 0 left, 10 run-off with 0 left, 17 play with 1+ left, 10 run-off with 1+ left, 0 wiped-out last play | 5 play with 0 left, 10 run-off with 0 left, 5 play with 1+ left, 0 run-off with 1+ left, 0 wiped-out last play | 19 play with 0 left, 33 run-off with 0 left, 34 play with 1+ left, 26 run-off with 1+ left, 1 wiped-out last play | 11 play with 0 left, 35 run-off with 0 left, 13 play with 1+ left, 0 run-off with 1+ left, 0 wiped-out last play | 1 play with 0 left, 1 run-off with 0 left, 2 play with 1+ left, 0 run-off with 1+ left, 0 wiped-out last play |
| 2, down 1-3, by timeouts | Down 1-3, by own timeouts and cause | 55 play with 0 left, 37 run-off with 0 left, 38 play with 1+ left, 0 run-off with 1+ left, 0 wiped-out last play | 18 play with 0 left, 39 run-off with 0 left, 13 play with 1+ left, 0 run-off with 1+ left, 0 wiped-out last play | 124 play with 0 left, 100 run-off with 0 left, 91 play with 1+ left, 0 run-off with 1+ left, 4 wiped-out last play | 45 play with 0 left, 102 run-off with 0 left, 37 play with 1+ left, 0 run-off with 1+ left, 0 wiped-out last play | 3 play with 0 left, 3 run-off with 0 left, 1 play with 1+ left, 0 run-off with 1+ left, 0 wiped-out last play |
| R2 state | Q4 dead balls, clock running | 41 own timeout, 5 other team's timeout, 12 snapped in time, 10 ran out | 52 own timeout, 5 other team's timeout, 12 snapped in time, 0 ran out | 98 own timeout, 9 other team's timeout, 20 snapped in time, 26 ran out | 132 own timeout, 9 other team's timeout, 24 snapped in time, 0 ran out | 77 own timeout, 18 other team's timeout, 5 snapped in time, 0 ran out |
| R2 state, overtime | Same in overtime | 11 own timeout, 0 other team's timeout, 2 snapped in time, 1 ran out | 15 own timeout, 0 other team's timeout, 2 snapped in time, 0 ran out | 29 own timeout, 1 other team's timeout, 7 snapped in time, 3 ran out | 30 own timeout, 0 other team's timeout, 6 snapped in time, 0 ran out | 8 own timeout, 1 other team's timeout, 1 snapped in time, 0 ran out |
| 3, not the last snap | Q2 kneels followed by another snap of that team's in the quarter | 731 | 143 | 1844 | 392 | 12 |
| 4, final 60 s | Q2 snaps in range in the final 60 s | 7448 | 7468 | 18502 | 18591 | 5623 |
| 4, last 4 s | Q2, 4 s or less, range 3-42: all calls | 77 field goals, 488 runs or passes, 39 kneels, 4 punts, 1 spikes | 115 field goals, 462 runs or passes, 0 kneels, 5 punts, 2 spikes | 193 field goals, 1232 runs or passes, 92 kneels, 11 punts, 9 spikes | 285 field goals, 1156 runs or passes, 0 kneels, 12 punts, 10 spikes | 395 field goals, 17 runs or passes, 0 kneels, 0 punts, 48 spikes |
| 4, last 4 s, 3-10 | Same, range 3-10 | 13 field goals, 65 runs or passes, 7 kneels, 0 punts, 0 spikes | 18 field goals, 70 runs or passes, 0 kneels, 0 punts, 0 spikes | 36 field goals, 198 runs or passes, 20 kneels, 0 punts, 2 spikes | 56 field goals, 201 runs or passes, 0 kneels, 0 punts, 2 spikes | 48 field goals, 1 runs or passes, 0 kneels, 0 punts, 1 spikes |
| 4, last 4 s, 11-42 | Same, range 11-42 | 64 field goals, 423 runs or passes, 32 kneels, 4 punts, 1 spikes | 97 field goals, 392 runs or passes, 0 kneels, 5 punts, 2 spikes | 157 field goals, 1034 runs or passes, 72 kneels, 11 punts, 7 spikes | 229 field goals, 955 runs or passes, 0 kneels, 12 punts, 8 spikes | 347 field goals, 16 runs or passes, 0 kneels, 0 punts, 47 spikes |
| 4, last 4 s, 1-2 | Same, range 1-2 | 3 field goals, 17 runs or passes, 3 kneels, 0 punts, 0 spikes | 3 field goals, 19 runs or passes, 0 kneels, 0 punts, 0 spikes | 4 field goals, 45 runs or passes, 8 kneels, 0 punts, 0 spikes | 4 field goals, 55 runs or passes, 0 kneels, 0 punts, 0 spikes | 13 field goals, 19 runs or passes, 0 kneels, 0 punts, 2 spikes |
| 5, by period | R5 state: 4th-down snaps | 3617 in Q4, 0 in overtime | 3628 in Q4, 0 in overtime | 8975 in Q4, 0 in overtime | 8870 in Q4, 0 in overtime | 1738 in Q4, 0 in overtime |
| 6, no timeouts | R6 state (Q4): kneels of snaps | 4 of 446 | 3 of 417 | 8 of 1061 | 4 of 999 | 7 of 275 |
| 6, no timeouts, after | R6 state: what followed the kneel | 1 then a field goal, 0 then a kneel, 1 then another play, 2 no more snap | 0 then a field goal, 0 then a kneel, 1 then another play, 2 no more snap | 2 then a field goal, 0 then a kneel, 3 then another play, 3 no more snap | 0 then a field goal, 0 then a kneel, 2 then another play, 2 no more snap | 3 then a field goal, 4 then a kneel, 0 then another play, 0 no more snap |
| 6, 1+ timeouts | Q4 with a timeout: kneels of snaps | 12 of 5265 | 11 of 5246 | 27 of 12752 | 25 of 12790 | 29 of 2327 |
| 6, 1+ timeouts, after | Q4 with a timeout: what followed the kneel | 4 then a field goal, 0 then a kneel, 8 then another play, 0 no more snap | 3 then a field goal, 0 then a kneel, 8 then another play, 0 no more snap | 10 then a field goal, 2 then a kneel, 15 then another play, 0 no more snap | 9 then a field goal, 1 then a kneel, 15 then another play, 0 no more snap | 16 then a field goal, 13 then a kneel, 0 then another play, 0 no more snap |
| 6, down 1 | Q4, down 1: what followed the kneel | 2 then a field goal, 0 then a kneel, 4 then another play, 1 no more snap | 2 then a field goal, 0 then a kneel, 4 then another play, 1 no more snap | 7 then a field goal, 1 then a kneel, 8 then another play, 1 no more snap | 6 then a field goal, 1 then a kneel, 7 then another play, 1 no more snap | 15 then a field goal, 15 then a kneel, 0 then another play, 0 no more snap |
| 6, down 2 | Q4, down 2: what followed the kneel | 3 then a field goal, 0 then a kneel, 5 then another play, 1 no more snap | 1 then a field goal, 0 then a kneel, 5 then another play, 1 no more snap | 5 then a field goal, 1 then a kneel, 10 then another play, 2 no more snap | 3 then a field goal, 0 then a kneel, 10 then another play, 1 no more snap | 4 then a field goal, 2 then a kneel, 0 then another play, 0 no more snap |
| 6, down 3 | Q4, down 3: what followed the kneel | 0 then a field goal, 0 then a kneel, 0 then another play, 0 no more snap | 0 then a field goal, 0 then a kneel, 0 then another play, 0 no more snap | 0 then a field goal, 0 then a kneel, 0 then another play, 0 no more snap | 0 then a field goal, 0 then a kneel, 0 then another play, 0 no more snap | 0 then a field goal, 0 then a kneel, 0 then another play, 0 no more snap |
| 6, overtime | Down 1-3 in overtime: kneels of snaps | 0 of 94 | 0 of 78 | 0 of 222 | 0 of 202 | 0 of 72 |
| 7, by down | The kneel before the timeout | 27 on 1st, 30 on 2nd, 22 on 3rd, 0 on 4th | 25 on 1st, 29 on 2nd, 21 on 3rd, 0 on 4th | 69 on 1st, 68 on 2nd, 42 on 3rd, 1 on 4th | 67 on 1st, 68 on 2nd, 47 on 3rd, 1 on 4th | 1 on 1st, 3 on 2nd, 15 on 3rd, 1 on 4th |
| 7, by next snap | The snap after the timeout | 8 punts, 42 kneels, 8 field goals, 21 runs or passes, 0 none by that team | 8 punts, 39 kneels, 8 field goals, 20 runs or passes, 0 none by that team | 23 punts, 99 kneels, 10 field goals, 47 runs or passes, 1 none by that team | 27 punts, 98 kneels, 11 field goals, 46 runs or passes, 1 none by that team | 9 punts, 7 kneels, 1 field goals, 2 runs or passes, 1 none by that team |
| reported | Tied in range, Q4 or overtime: what followed a kneel | 14 then a field goal, 1 then a kneel, 41 then another play, 8 no more snap | 18 then a field goal, 1 then a kneel, 35 then another play, 6 no more snap | 28 then a field goal, 5 then a kneel, 97 then another play, 17 no more snap | 38 then a field goal, 7 then a kneel, 96 then another play, 11 no more snap | 24 then a field goal, 10 then a kneel, 2 then another play, 0 no more snap |
| reported | Q2 kneels outside range with more than 20 s left | 405 | 404 | 1038 | 1025 | 99 |

### What the counts say

- The layer changed 2,135 of the 10,000 games: 205 calls by R1, 27 by R2, 1,204 by R3, 846 by R4 and 17 by R5. In every other game the record is byte-identical to the layer-off one.
- Rows 1, 2b, 4 and 5 are where the rules put them. R1's state is all field goals out to the 42.
- Row 3 has one case left, so it misses its target of 0: league 5 seed 578. The home team kneels at its own 12 with 0:35 left in the half, then a false start comes before the next snap, then it calls time at 0:01. A pre-snap foul clears the loop's "previous snap was a kneel", so R3 can't see the kneel. Fixing that means changing packages/sim/src/loop/play.ts, which the calibration pins, or giving the layer a memory of its own.
- Row 2 falls from 432 to 243. Of those left, 137 are run-offs with no timeout, and the rest are plays that used up the clock.
- Row 1b barely moves (26 of 144 to 24 of 146, real 38 of 48). No rule covers 5 to 8 seconds.
- The last 4 seconds of the 2nd quarter (the "4, last 4 s" rows): R4 now turns a kneel at range 3 to 42 into a field goal instead of choosing again. Kneels there go from 92 to 0 and field goals from 193 to 285, of 1,537 and 1,463 snaps. No kneel became a run or pass there. At the 1 and 2, R4 still chooses again: 8 kneels to 0.
- The coach's own runs and passes there are left alone, by design: 1,156 of 1,463 snaps with the layer on. Real teams ran or passed on 17 of 460 and kicked on 395 (395 of the 412 calls that weren't spikes). This gap is far larger than the kneels were, and no rule covers it.

### Calibration and checks with the layer on

In-sample, 10 leagues of 1,000 games, against 2016-2023. The layer-off values equal the committed summaries. "By league" is the lowest and highest of the ten league seeds. The last column is the mean change over the ten leagues, each playing the same games off and on, with its standard error; the script computes both and `--show` prints them.

One gated metric that passes with the layer off fails with it on:

| Metric | Real | Tolerance | Off | Milestone 1, accepted | On now | On now, by league | Change from off |
|---|---|---|---|---|---|---|---|
| Timeouts per team-game | 3.665 | 0.3 | 3.431 (off by 0.234) | 3.354 (off by 0.311) | 3.351 (off by 0.314) | 3.299 to 3.419 | -0.080, se 0.006 |

This one is a real effect, about 13 standard errors, nearly all of it R3's. R3 takes away timeouts real teams don't call, and the average coach calls too few elsewhere, so the total drops further below real. In the count games 1,585 timeouts follow a Q2 kneel with the layer off, 0.079 per team-game, where real teams have none; without them the baseline would sit at 3.352. Little of what's left is late: in the last 5:00 of the 4th quarter real teams call 1.265 (data/game/c3.real.json) and the sim 1.201 (measured in milestone 1). The rest is earlier in the game, and no committed file splits it by quarter.

Seven accepted misses are further from real than with the layer off, the same seven as in milestone 1. "Milestone 1, accepted" is the layer before R4's kick:

| Metric | Real | Off | Milestone 1, accepted | On now | On now, by league | Change from off |
|---|---|---|---|---|---|---|
| Games decided by 1-3 | 24.22% | 20.52% | 20.12% | 20.01% | 17.3 to 22.8 | -0.51, se 0.31 |
| Mean drive start | 28.678 | 30.369 | 30.380 | 30.381 | 30.206 to 30.597 | +0.013, se 0.013 |
| Late 4th-down field goal rate, tied | 0.891 | 0.728 | 0.713 | 0.721 | 0.625 to 0.833 | -0.003, se 0.011 |
| c.fg.50to59 | 0.6415 | 0.7651 | 0.7667 | 0.7706 | 0.735 to 0.814 | +0.006, se 0.005 |
| d.spike.trail0TO | 0.0749 | 0.0506 | 0.0499 | 0.0491 | 0.040 to 0.063 | -0.0015, se 0.0009 |
| d.gap.trail0TO | 22.53% | 31.40% | 32.02% | 32.07% | 29.15 to 36.63 | +0.73, se 0.26 |
| d.kneel.thenPlay.lead1to8 | 0.0029 | 0.0165 | 0.0169 | 0.0170 | 0.011 to 0.021 | +0.0005, se 0.0007 |

Against milestone 1, timeouts and six of the seven are slightly further from real, and the late 4th-down rate is closer. Against the layer off, six of the seven moved by 1.7 standard errors or less, which is what replaying different games can give; d.gap.trail0TO moved by 2.8. No other gate that passed with the layer off fails with it on. Nothing was tuned. Joseph accepted the milestone 1 values, and the row 3 case, on 2026-12-26 (docs/DECISIONS.md, "Clock sense milestone 1"). Joseph accepted the values after R4's kick on 2026-12-27 (docs/DECISIONS.md, "Clock sense milestone 2").

Postseason, 1,000 games with the layer on: no ties and no invariant violations. The 10,000-game overtime soak of the step 5 checks also has none. Alone in one process on the 4-core cloud machine, those 1,000 games took 23.9 ms each with the layer on and 24.1 off (limit 25). With four processes at once it goes over 25 either way, so the layer isn't what costs the time.

The app's save hash covers every source file in packages/sim and packages/shared, and its data hash covers data/game/clock-sense.json (milestone 2), so games in progress don't carry over. A half-played quick game is reported as from an older version and can't be resumed. A franchise still opens; if its own game was half played, that game starts again from kickoff, and the season hub says so. Milestones 1 and 2 ship together, so this happens once.

## With coach styles on

As the app plays: each team's own coordinators call, and clock sense goes over them (docs/MODEL.md, "Clock sense layer"). Measured 2026-12-27 on the merge of M3's milestone H. "Before" is the styled coach alone. These numbers are in no data file; the commands are clock-sense-on.ts, balance.ts, training-report.ts and soak.ts with `--coach-styles`.

### The rules

| Row | Measure | Before, 4,000 games | After, 4,000 games | Before, 10,000 games | After, 10,000 games | Real, 2,095 games |
|---|---|---|---|---|---|---|
| 1 | R1 state: field goals of non-spike calls | 15 of 89 | 104 of 104 | 43 of 211 | 248 of 248 | 118 of 118 |
| 1b | Same, 5-8 s | 8 of 50 | 10 of 55 | 23 of 139 | 31 of 147 | 38 of 48 |
| 2 | Regulation ends, tied or down 1-3 in range, no kick | 170 | 96 | 440 | 256 | 11 |
| 2b | Of those, tied with a timeout, run-off hit 0:00 | 14 | 0 | 31 | 0 | 0 |
| 3 | Q2 own timeout after own kneel, of Q2 kneels | 626 of 1224 | 2 of 903 | 1613 of 3111 | 3 of 2266 | 0 of 677 |
| 4 | Q2 kneels in range, of Q2 snaps in range | 303 of 56747 | 0 of 56711 | 797 of 142206 | 0 of 142190 | 0 of 29513 |
| 5 | R5 state: kneels of 4th-down snaps | 4 of 3679 | 0 of 3645 | 19 of 8979 | 0 of 8963 | 0 of 1738 |
| 6 | Down 1-3 in range: kneels with no kick after, of kneels | 6 of 8 | 6 of 8 | 19 of 26 | 17 of 24 | 0 of 36 |
| 7 | Q4 leading: own timeout after own kneel, of kneels | 78 of 5031 | 78 of 5049 | 195 of 12524 | 194 of 12521 | 20 of 2398 |

| Games | Changed | R1 | R2 | R3 | R4 | R5 |
|---|---|---|---|---|---|---|
| 10,000 count games | 2,139 | 221 | 37 | 1,217 | 836 | 19 |
| 10,000 in-sample seeds | 2,161 | 214 | 36 | 1,255 | 804 | 22 |
| 10,000 overtime soak | 2,053 | 193 | 28 | 1,197 | 768 | 19 |
| 1,000 postseason | 213 | 16 | 5 | 118 | 87 | 2 |

- Every rule fires about as often as over the average coach. In all 31,000 games there are no invariant violations, no change the layer didn't report and, in the 1,550 games played twice, no difference.
- Row 3 has three timeouts left, and the target of 0 is missed. Two are the known pre-snap foul case (league 5 seed 578, league 2026 seed 644). In the third (league 2 seed 719) the kneel was on 4th down, so the team called time on defense, which R3 doesn't cover.
- Through the app's own code, 2,000 quick games and 1,995 games of seven full franchises gave the same picture: no crash and no broken invariant. All 25 kneels R4 replaced at 4 seconds or less, range 3 to 42, became field goals.
- The three playtest seeds of R4's kick are different games with styles on. In 2026/700481 the late 2nd-quarter kneel comes at 0:33 and becomes a spike, and R1 later kicks the tying field goal with 3 seconds left. In 760001/702691 and 760001/702620 no rule fires.

### In-sample metrics

Same seeds and real seasons as the calibration (2016-2023), which itself stays on the average coach without the layer. No metric passes with clock sense off and fails with it on.

| Metric | Real | Tolerance | Off | On | Change |
|---|---|---|---|---|---|
| Timeouts per team-game | 3.665 | 0.3 | 3.448 (off by 0.216), pass | 3.372 (off by 0.293), pass | -0.077, se 0.005 |
| Games decided by 22 or more | 13.78% | 3 pp | 10.36%, fail | 10.42%, fail | +0.06 pp, se 0.22 |

- Timeouts pass here by 0.007, and fail by 0.014 over the average coach. The difference between the two is styles, not the layer.
- The blowout miss is milestone H's own, accepted on 2026-12-26 (docs/DECISIONS.md, H3). The layer doesn't change it.
- Seven accepted misses are further from real with the layer on: three timeout rates by quarter (each by 0.001 or less), c.fg.50to59 (0.758 to 0.768, real 0.642), d.spike.trail0TO (0.0489 to 0.0471, real 0.0749), and d.kneel.thenPlay.lead1to8 and .notLeading (each by 0.0008). All are within about 2 standard errors.

### Franchise

Balance, the leaders and training were played again on 2026-12-28 with the quarterback's deep ball in (docs/specs/m5-qb-star-play.md), which adds star plays. The centering and soak rows are from before it. All 13 balance rows pass in each of the four ways: with styles, star plays are +6.2% over all off with clock sense on and +6.5% with it off; without styles, +7.9% and +6.7%. `leaders.ts check` passes (clock sense on, styles off): the top interception total is 10 (at most 13) and the top sack total 25 (at most 28), and the medians are 8 and 19.5.

| Check | Off | On |
|---|---|---|
| Balance, 13 rows, seeds 1 to 20 (balance.ts) | all pass | all pass |
| Training T3.1 and T3.2, seeds 1 to 20 | pass, pass | pass, pass |
| Star plays with training over without (allowed 0 to +70%) | +36.7%, before the deep ball | +35.8% |
| Standout centering, 96 leagues, furthest mean factor from 1 | 1.0006 | 1.0010 |
| Same with training | 1.0002 | 1.0003 |
| 100-franchise soak, default settings | 100 champions, 0 violations | 100 champions, 0 violations |
| 100-franchise soak, `--all-on` | 100 champions, 0 violations | 100 champions, 0 violations |

### Milestone H's checks

These are scored without clock sense in docs/RECOMMEND_REPORT.md. Played again with it, on the same seeds, from a scratch copy:

| Check | Off | On |
|---|---|---|
| H2: styles on less styles off (allowed 0.5 pp): passes, 4th downs, blitzes | -0.12, 0.00, -0.01 pp | -0.14, +0.10, -0.01 pp |
| H4: +2 over -2 opponents (at least 5 pp): passes, 4th downs, blitzes | 6.6, 9.3, 7.7 pp | 6.4, 9.6, 7.7 pp |
| H6: error below the prior's at Scouting 65, all four opponents | yes | yes |
| H7, G2: following the advice is worth (allowed -1.00 to +3.00 points a game) | +3.40, se 0.43, fail | +3.49, se 0.43, fail |
| H7, G3: rejected answers and sim errors, 16,000 games | 0 | 0 |
| H7, G4: coordinator rated 95 over 30 | +0.70, se 0.27, pass | +0.64, se 0.27, pass |

G2 already failed without the layer (docs/DECISIONS.md, H7), and the change is well inside the error. In H7's games only the opponent has clock sense; the advised team's own bots don't use it. H6's gain against a run-first opponent is close to nothing with the layer on: 0.1 standard errors, from 0.8.

## Differences from the spec's table

The spec's numbers came from throwaway scripts on d525f20. The sim, shared code and data are the same there and on this branch, so the commit changes nothing.

| Row | Spec, sim | Here | Why |
|---|---|---|---|
| 1 | 25 of 104 | 25 of 102 | Two runs or passes were wiped out by a penalty |
| 1b | 9 of 63 | 9 of 62 | One, same reason |
| 2 | 179 | 178 | League 2026 seed 103: holding wiped out the last pass, so the ball was never in range |
| 7 | 175 | 180 | Five games. In four a pre-snap foul between the kneel and the timeout hid it (3/289, 6/286, 8/812, 9/526); in 4/600 the kneel was on 4th down, so the timeout came on defense |

Rows 2b, 3, 4, 5 and 6, and every real number, match the spec.
