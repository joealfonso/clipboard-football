# CLOCK_REPORT.md

AI coach clock sense (docs/specs/m2-ai-coach-clock.md), milestone 0: how often the average coach makes each late-clock mistake, next to real teams. No rule is built yet. docs/MODEL.md ("Clock sense") lists each rule's real denominator and contrary cases.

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

## Differences from the spec's table

The spec's numbers came from throwaway scripts on d525f20. The sim, shared code and data are the same there and on this branch, so the commit changes nothing.

| Row | Spec, sim | Here | Why |
|---|---|---|---|
| 1 | 25 of 104 | 25 of 102 | Two runs or passes were wiped out by a penalty |
| 1b | 9 of 63 | 9 of 62 | One, same reason |
| 2 | 179 | 178 | League 2026 seed 103: holding wiped out the last pass, so the ball was never in range |
| 7 | 175 | 180 | Five games. In four a pre-snap foul between the kneel and the timeout hid it (3/289, 6/286, 8/812, 9/526); in 4/600 the kneel was on 4th down, so the timeout came on defense |

Rows 2b, 3, 4, 5 and 6, and every real number, match the spec.
