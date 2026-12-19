# Motion playtest fixes (M2)

Status: spec, 2026-12-11. Designed, display only, nothing fitted. Joseph's three rulings of 2026-12-11 are in docs/DECISIONS.md, "Motion playtest fixes". Builder: engineer. Check: test-writer and code-reviewer. Stacked on PR 7 (docs/specs/m2-sideline-ring-fix.md).

## Goal

Joseph asked for a playtest of player behavior: long straight lines, players acting oddly. The motion audit (scripts/game/motion-audit.ts, b1da0a3) found six faults. After this work, a viewer sees pursuers fanned out behind a runner and not stacked on one spot, long runs that weave a little, linemen who stop fighting once the play is gone, interceptors who run at human speed and then return the ball, a still center on a kneel, and no lineman jumping at a short catch.

## Non-goals

- No engine change: outcomes, yardage, dead spots, who tackles and who intercepts stay as they are.
- Kickoff coverage lanes stay straight (realistic, out of scope). Kick returns keep their own cut (KR6) and take no weave (see Open 3).
- Reported only, not fixed here: punt tackler impossible runs (seed 5 play 109, OS1 about 50 yd in 2.3 s, a 6.7 yd jump; follows the tackler and kicker rules), receivers standing 1.5 to 2.3 s while targeted (seed 6 play 27), OL jitter flags that are the hand fight itself.
- No re-record of any reference or digest in the build (ruling 3).

## Locked

- Contract 3 (m2-play-calling-and-motion.md): the 2.5 yd ring and the 2 yd by 1.0 s corridor hold at every key, except the F6 window below. Ruling 2 makes that one exception.
- Anchors exact within 1e-6 yd (catch, dead spot, tackler arrival). The sim stays pure and seeded. `timeline()` stays pure. R-C15: 20 ms median per play.
- No test bar loosened, deleted or re-pinned. `test/known-failures.json` (22 entries, all failing as pinned at baseline) may only shrink. Two untracked wall-clock failures exist at baseline and are not caused by this work: TM-C26 (R-C15 timing) and playbook-classify B10 (speed). Both depend on machine load.
- Nobody is drawn winning a block (NM7, PR11).

## Schema: data/ui/motion.json version 8 (ruling 1)

New keys, designed starting values, tuned in the audit, none fitted. Balance stays in data. Each is zod-validated. `version` goes 7 to 8 in the same commit as the first key.

| Key | Value | Meaning |
|---|---|---|
| `pursuit.fan.minYards`, `maxYards` | 1.0, 4.0 | Each pursuer's own offset off the carrier's track, stratified within side and position by id hash (as NM4), sign alternating by rank |
| `pursuit.fan.widenYards` | 3 | A man far behind steers for his lane this far ahead of where he is (or as far as he is off it, if more). Engineer, 2026-12-12: the offset is whole at any distance, capped at how far he stood outside the ring when the chase began, since a lane that grew from 0 at the ring left pursuers stacked behind the carrier |
| `pursuit.apartYards` | 0.8 | An escort keeps this far (plus `natural.idle.swayYards`) off the carrier's own track behind him, and a defender in open-field pursuit sidesteps to keep this far (plus the sway) off a teammate (ruling 5) |
| `pursuit.separation.capYards` | 1.0 | Ruling 5 (Joseph, 2026-12-12): after the read a defender in open-field pursuit sidesteps off a teammate by at most this much off his own track, across the carrier's track and away from it. Engineer, 2026-12-12 |
| `pursuit.separation.paceShare` | 0.35 | The sidestep moves at most this share of his own top (eased at `natural.lateralAccel`). Engineer, 2026-12-12 |
| `pursuit.giveUp.gapYards` | 6 | A pursuer this far behind and not gaining begins to give up |
| `pursuit.giveUp.afterMs` | 1200 | Not gaining for this long |
| `pursuit.giveUp.easeMs` | 600 | Time over which he eases to the jog. Engineer, 2026-12-12: 1500 left a long steady slow-down that N4 reads as a cruise plateau (Sample S 93 plays, bar 84); 600 gives 74 |
| `pursuit.giveUp.jogShare` | 0.45 | Jog speed, share of his own top (under N4's 0.5 x top cruise bar, as `natural.line.release.jogShare`) |
| `pursuit.escort.sideYards` | 3.0 | Carrier's teammates hold this far to the side of his track |
| `pursuit.pickWaitMs` | 1600 | Ruling 7 (Joseph, 2026-12-12): F4 moves an interception's dead spot x so the tackler, run from his set spot at his position's top, gets there no more than this long after the interceptor (above the 400 ms bar, as the estimate leaves out the tackler's head start). Validated in (0, 5000] |
| `pursuit.pickLineYards` | 1.95 | Ruling 10 (Joseph, 2026-12-12, "Accept, as data"): where F4 has moved an interception's pick and its flight's first `pursuit.pickLineMs` would pass within this many yards of an OL or DL (where he stands at the throw on the drawing with no ratings), the pick moves on toward the interceptor to the nearest x inside the third that clears them, else the clearest (PR-C10, seed 2 play 6 OOL2). This goes past "only as far as that flight needs". The flight ring (1.0) plus decorate's step-clear margin (0.45) plus 0.5 for where a rated drawing stands him. Validated in (0, 10] |
| `pursuit.pickLineMs` | 350 | Ruling 10: the part of the pick's flight, from the throw, that `pursuit.pickLineYards` is measured over. Validated in (0, 1500] (`flight.maxMs`) |
| `natural.line.release.farYards` | 12 | Fight ends when the carrier is this far past the line |
| `natural.line.release.afterReadMs` | 2500 | Or this long after the read, whichever is first |
| `natural.line.release.easeMs` | 400 | Push and shuffle ramp to 0 over this |
| `natural.line.release.jogShare` | 0.45 | Jog toward the play, share of top. Under N4's 0.5 x top cruise bar: at 0.5 the jog sat on the cruise wobble's threshold, so the settle's speed rose at the whistle (N6) |
| `natural.weave.minRunYards` | 12 | Weave starts after the carrier has run this far straight |
| `natural.weave.amplitudeYards` | [0.5, 1.0] | Per id hash |
| `natural.weave.periodMinMs`, `periodMaxMs` | 1800, 2600 | Per id hash |
| `natural.weave.rampMs`, `endMs` | 300, 500 | In at the start, out to 0 before the dead spot |
| `natural.catchGive.ms` | 350 | After a catch the ring may give way this long (F6) |
| `natural.catchGive.insideYards` | 1.1 | At most this far inside the ring |
| `natural.catchGive.pace` | 1.145 | Push-out speed, share of own top |

Amplitude 1.0 at period 1.8 s peaks near 12 yd/s^2 lateral, under `lateralAccel` 14.

## Milestones

Each ships alone and is measured alone with the audit. Build order is F5, F6, F3, F4, F1, F2. F1 and F2 touch the carrier's track, so F2 goes after F1 so pursuit reads the weaved path.

### M-A: F5 and F6 (small, no new carrier logic)

F5. Kneel and spike: the center (OL3) steps 1.2 yd sideways in 100 ms after the snap (about 2.5 x top). Wanted: within 1.15 x top.

F6. Ring push at the catch, non-OOB plays (PR 7's pre-clear covers OOB, unchanged). The ring is 0 in the air, so a lineman can stand inside 2.5 yd, and at the catch contract 3 pushes him out in one key (up to 20 x top). The saved patch was never found on disk, so this restates it from the DECISIONS entry "Open: the catch's ring push": spread the push forward after the catch at `catchGive.pace` x top, letting the ring give way for `catchGive.ms`, at most `catchGive.insideYards` inside it. The ring is whole again at catch + `catchGive.ms`. Any defender drawn through the unnamed branch (for example a named DL fouler), as the code and packages/app/test/catch-give.ts have it. Named men and the held-ball ring before the catch are unchanged. No-leak holds: nothing before the catch key moves.

### M-B: F3 (line release)

F3. OL and DL keep the NM7 hand fight to 10 s when the ball is 40+ yd away. Wanted: the fight ends for both men of a pair on the same key, when the carrier is `farYards` past the line or `afterReadMs` after the read, whichever is first. Push and shuffle ramp to 0 over `easeMs`, then both ease to `jogShare` x top toward the play (a DL who is released already does this). Never a winner: both men get identical offsets until the end. Applies with ratings and without. The ring and corridor still hold.

### M-C: F4 (interceptions)

F4. The interceptor runs to the catch point at up to 5.8 x top (seed 25 play 48 XCB1 about 20 yd sideways in under 1 s; seed 2 play 60 XCB1), then stands up to 4.5 s (seed 26 play 152 XCB2, tackler OL3). Wanted: approach within N1 (1.15 x top). Break on the ball earlier (from the throw, within the existing `air` rules), or if the drawing and not the engine fixes the catch point, a nearer one. The catch point and time stay anchors if the engine owns them (Open 1). After the catch he returns toward the dead spot at 0.25 x top or faster until the last 400 ms (re-timed under the tackler rules, TM6b), and is never still more than 400 ms unless the dead spot is within 1.5 yd of the catch.

### M-D: F1 and F2 (carrier tracks, the biggest change)

F1. Pile-up and single file. Lead's read, to verify: `pursue()` (motion.ts:373) steers every pursuer at ball(t + leadMs), and the hard ring parks anyone who can't close at one point directly behind the ball. Nothing keeps marks apart, and the carrier's own teammates chase the ball point too.

- Fan. Each pursuer steers at the ball point plus his own `fan` offset, widening as he falls behind (`widenYards`). Not a file.
- Give up. A man who cannot close, behind by `gapYards` and not gaining for `afterMs`, eases to `jogShare` over `easeMs`. Gradual, never a stop.
- Escort. The carrier's teammates (escorts after a turnover, receivers on a long run) hold `escort.sideYards` to a side or ease off. Never in his wake.
- Separation. Marks keep `apartYards` apart. Exempt: engaged OL/DL pairs, the tackler and the holder at the tackle, sacker and QB, the snap exchange, the handoff, the kick hold, and the pile in the last 400 ms before the whistle at the tackle.
- The tackler's identity, arrival time and anchors are untouched.

F2. Long straight lines. Carriers (ballCarrier, receiver after the catch, returner on non-kick-return plays, interceptor, fumble recoverer) run dead straight after their designed path. Wanted: once past `minRunYards` straight, a weave on x of amplitude and period from the id hash, ramped in over `rampMs` and out to 0 over `endMs` before the dead spot, so the dead spot and the catch are exact. Not on OOB carries (the sideline path owns them), not on the final `endMs`.

## Acceptance criteria

Audit bars use `MA_GAMES=30`, seeds 1 to 30, league 2026 (5,370 plays). The before numbers are at b1da0a3. Each must fail today.

Headline (audit, after M-D unless a milestone is named):
- PF-C1. Pile-up plays (3+ pairs within 0.6 yd for 1 s or more): 142 today, at most 14 after. Counts pairs of defense marks not engaged in a block (pursuers, and X escorts after a turnover); a pair counts when both marks are such. Engaged OL/DL pairs and offensive template stacks are printed as a report line, not asserted (lead's calls on the PF counts, docs/DECISIONS.md, 2026-12-12: ruling 5 lets only defenders move).
- PF-C2. Stacked pairs outside the exemptions: none at 2 s or more (503 today), at most 145 at 1 s or more (1448 today). Counted over the same pairs as PF-C1; the every-pair numbers are the report line.
- PF-C3. Carriers dead straight 25 yd or more: 111 today, at most 5. At 20 yd or more: 215 today, at most 25. Counts only carriers in F2's scope as worded above: in bounds, in the open field after his designed path (the run is read from the moment he holds the ball: the catch of a pass, the snap of a run). Out-of-bounds runs, kickoff and punt returns (KR8 forbids changing them) and runs before the hold are printed, not asserted (lead's calls, 2026-12-12).
- PF-C4. Other marks dead straight 25 yd or more: 758 today, reported only (kickoff lanes stay).
- PF-C5. Interceptor over 1.35 x top: 22 today, 0 (M-C). Interceptor still 1.2 s or more in the open: 7 today, 0.
- PF-C6. Kneel and spike OL speed flags: 1180 today, 0 (M-A).
- PF-C7. Catch jumps by defensive linemen on non-OOB completions (over 1.5 x top within `catchGive.ms` of the catch): the 24 in pr-peaks.json today and the audit's count, 0 over 1.5 x (M-A).
- PF-C8. Jumps over 0.9 yd per key: 130 today, at most 65 after all milestones (reported per milestone). 100 ms speed over 2 x top: 1063 today, at most 530.

Unit level:
- PF-C9 (F5). On every kneel and spike fixture, OL3 and every OL: max speed at most 1.15 x top.
- PF-C10 (F6). On non-OOB short-pass fixtures (seed 12 index 57, seed 3 index 56), every DL: max speed at most 1.5 x top. Each is inside the ring by at most `insideYards` and only within `catchGive.ms` of the catch. From catch + `catchGive.ms` to the whistle the 2.5 yd ring holds.
- PF-C11 (F6). Amended contract 3 tests, for that window only, by name: timeline.test.ts A3 ("diagram marks touching the ball"), the ring check in natural-motion N6, the ring checks in player-reactions.checks.ts and motion-fix-2026-11-28, and the art.test.ts line "unnamed DL never inside the 2.5 yd ring on screens". Each allows `insideYards` inside the ring on non-OOB completions for the `catchGive.ms` after the catch and nothing else. Engineer lists the exact test names in the PR. Any other ring violation still fails them.
- PF-C12 (F6). OOB plays are byte-identical to PR 7's drawing.
- PF-C13 (F3). On seed 25 play 48 and seed 1 play 49, no OL or DL has a hand-fight offset after `farYards` or `afterReadMs`. The pair ends on the same key. Pair offsets equal on every key before, so nobody wins. After the end each moves at most 1.15 x top and heads toward the play (distance to the ball falls).
- PF-C14 (F4). Interceptor on seed 25 play 48 and seed 2 play 60 never exceeds 1.15 x top. On seed 26 play 152 he is never still (below 1 yd/s) for more than 400 ms between the catch and 400 ms before the whistle. Catch point and tackler unchanged.
- PF-C15 (F1). On seed 25 play 48, seed 1 play 49, seed 16 play 36, seed 13 play 123, no two marks come within `apartYards` for 1 s outside the exemptions. The apart check counts the same marks as PF-C1: defense marks not engaged in a block (lead's calls, 2026-12-12), over 1 s of 25 ms keys. No more than two pursuers are within 1.5 yd of one line behind the carrier. A pursuer who gives up never drops below `jogShare` x top.
- PF-C16 (F1). Contract 3 ring and corridor hold on those plays for every pursuer, both teams. The carrier's teammates are not in his wake: none within 1.0 yd of his track for 1 s.
- PF-C17 (F2). A carrier on a 25 yd or longer run has a heading change over 1 degree per 100 ms somewhere in every 25 yd of the weave. Dead spot x and y exact. Catch exact. Lateral acceleration at most `lateralAccel` (14).
- PF-C18 (F2). `timeline()` is deterministic: two runs match, and the weave values depend only on id and salt. Weave never on a carrier before the throw: the QB holding the ball is exempt as he is today.

Test-writer's readings (packages/app/test/motion-playtest.spec.test.ts, motion-playtest.checks.ts), where the criteria needed one:
- PF-C15's file check is held for 500 ms or more (one key's crossing is not a file); the line is the carrier's heading through him, 15 yd behind.
- PF-C13 "heads toward the play (distance to the ball falls)" is read as his displacement over the second after the ease having a positive component toward the ball, since a ball running away faster than a jog makes the distance rise whatever he does.
- PF-C16 "ring and corridor" is the ring only: side X, not a fact mark, on every 25 ms key from the snap window to the whistle, F6's window aside. The corridor already fails on scrimmage plays at 864efdd (seed 1 play 49 LB1 at 0.3 yd), so it is a kick-return rule in the data. "Wake" is a teammate of the carrier, not engaged, behind him (against his velocity), more than 1.0 yd from him but within 1.0 yd of the path he ran in the previous 3 s, for 1 s. "Interceptor still" (PF-C14) is speed under 1 yd/s over 100 ms for more than 400 ms between 100 ms after the catch and 400 ms before the whistle, exempt when the dead spot is within 1.5 yd of the catch. PF-C5's "still in the open" is the audit's freeze (under 0.15 yd over 1.2 s, not engaged).
- PF-C15's duration for "within apartYards for 1 s" is 1000 ms of 25 ms keys; the window is 600 ms after the read to 400 ms before the whistle. The 500 ms in the file check above is my choice.
- PF-C19. R-C15: 20 ms median per play. Engine facts: outcomes, dead spots, tacklers over seeds 1 to 30 identical to b1da0a3 (digest of engine facts only, not frames).

Must stay green (no frames compared): N1 to N7 and their tracked state, M5 to M7, SR1 to SR13, TM6, KR1 to KR9, R-C7, R-C9, R-C19, R-C20, A3 every class. The tracked list only shrinks. If a fix makes a tracked test pass, remove the entry. If a fix makes a passing check fail, fix the fix.

## Baselines (ruling 3)

Expected to move (frame comparison): pr-baseline.json, pr-peaks.json, kr8-baseline.json, TM-C8, TM-C12, TM-C19, probe-reduced.reference.json, LC-C5 (b) and (d), and any other digest that hashes frames. None is re-recorded in the build. The engineer instead reports, per fix F1 to F6, the number of changed entries in each file (measure each fix alone, build order above), and stops. Joseph approves before any re-record, which then happens in its own commit.

## Edge cases that are reachable

- Pick-six: the interceptor is the carrier, the passer's side is the pursuit. Escort applies to his teammates, pursuit to the other team.
- Strip-sack return and scramble: the QB is the carrier, OL are his teammates.
- Goal-line carries are shorter than `minRunYards`, so no weave. A kneel and a spike carry no weave.
- A carrier at the sideline margin: weave clamps with `clampX` and sidelineMargin; the dead spot stays exact.
- Zero-yard return after a pick: no weave, no movement requirement (PF-C14 exemption).
- A man engaged and also the closest pursuer: engagement exemption wins.
- 2x and skip: keys are computed on the 1x grid, so frames match at 2x and the skip frame is the still final frame.

## Dependencies and sequencing

Needs PR 7 landed (m2/sideline-run, then m2/playable). Branch cut from `origin/ace/m2-ring-fix-ae0514` until then. After M-D: playtester reruns the audit on seeds 1 to 30 and on a fresh 31 to 60 (a holdout against tuning to the 30), then Joseph decides the re-records.

## Locked and likely to change

Locked: ring and corridor outside the F6 window, anchors, engine facts, no winner at the line. Likely to change: every number in the table above (tuned in the audit); the audit bars if the first build shows a floor (a bar may be reset only by the lead with the measurement named, never silently).

## Open questions

1. Open: for F4, does the engine own the interception catch point and time, or does the drawing choose it? The engineer reads the code and reports before building. If the engine owns it, only the approach start moves.
2. Open: F3's far-past-line distance (12 yd) and the read time (2.5 s) are guesses until the audit runs.
3. Open for Joseph: does the weave apply to kick returners after their KR6 cut? Left out here, since the blockers' lanes are planned against the cut (KR9).
4. Open: whether F1's separation rule should also apply to kickoff coverage (lanes stay straight, so left out).
5. Open: PF-C8 bars are my proposals from the before numbers, not measured on a build.
