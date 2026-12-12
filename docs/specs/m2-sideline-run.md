# The sideline run: out-of-bounds carries go up the sideline (M2)

Status: built, 2026-12-05 (spec 2026-11-24, amended 2026-11-25 and 2026-12-05; amended 2026-12-06: the tracked SR8, SR9 and PR-C10 ring failures and the A3 playAction miss are specified in docs/specs/m2-sideline-ring-fix.md, which changes how S4's QB carries and linemen are drawn after the read). Designed, display only, nothing fitted. Supersedes docs/DECISIONS.md "Out-of-bounds carry runs upfield first" (lead, 2026-11-15) and adds an out-of-bounds exception to "Neutral catch depth" and "Neutral catch x".

## What Joseph reported

"players continue to run out of bounds instead of heading to the endzone up the sideline".

## Diagnosis (measured, seeds 71 to 82, `playGame(seed, seed % 2 ? "away" : "home", seed)`, no ratings)

- 118 out-of-bounds (OOB) carries are drawn: 30 runs, 12 scrambles, 76 completions. The first count in the thread was 106, which left out `kind: "scramble"`.
- The engine gives only the flag and the dead spot's y. The path, the side and a completion's catch point are the timeline's.
- The 2026-11-15 rule (upfield, then a 45 degree cut) applies only when depth left > lateral left. Otherwise it is one straight line to x = 0 or 53.3. Even when it applies, the cut is away from the end zone.
- Only 11% (runs), 9% (scrambles) and 19% (completions) of the depth past the line is run within 2.5 yd of the sideline. 56 of the 76 completions are straight diagonals (a chord over 5 yd wide, never 0.5 yd off it).
- Runs and scrambles go through the middle first because their gap is x = 26.65, so 24 to 27 yd of lateral are drawn past the line. Inside runs and sneaks always go right.
- Completions: 29 of 76 have under 3 yd of depth after the catch. The neutral depth is capped at the dead spot, so on a short gain he catches on the dead spot's yard line and runs sideways.

## The rule in plain words

1. A carrier on an OOB play gets to a lane just inside a sideline, turns up it, and runs toward the end zone. He steps out only in the last 1.5 yd of depth, at the engine's dead spot.
2. A run spends its lateral flat behind the line. Nearly every yard past the line is up the sideline.
3. A completion is caught where that run makes sense, when the engine left the catch point to the drawing. If there's no depth to run with, he catches as close to the sideline as his route and speed allow.
4. Nobody is drawn tackling him, and no defender's rule changes.

## Geometry (exact)

All values come from existing `data/ui/motion.json` keys. No new key, no schema change: lane = `sidelineMarginYards` (1.5), bevel reach = `fillet.roundRadius` (2.0), bevel trigger = `fillet.sharpDeg` (60), catch pace = `continuePace` (0.75), bend cap = `fillet.sharpDeg`, turn point past a QB's read = `fillet.sharpRadius` (0.6). The shares below (half the depth, 45 degrees) are shape, not tuning, like the 45 degrees they replace.

New pure file `packages/app/src/ui/sideline.ts`, importing only from `./motion`.

**S1. `sidelinePath(a, b, opts)`**: the points after `a` to the dead spot `b` on a sideline. dir = sign(b.y - a.y), dep = |b.y - a.y|, lat = |b.x - a.x|, lane = min(1.5, lat), L = lat - lane, lane x = b.x moved `lane` inward.
- Step out: s = min(lane, dep / 2). It starts at (lane x, b.y - dir × s), so it is 45 degrees once dep >= 3, the same trade as before but only 1.5 yd wide.
- Outward leg: rise = min(L, dep / 2, dep - s). So at most 45 degrees off upfield when the depth allows (dep / 2 >= L), and flatter when it doesn't, with at least half the depth kept for the sideline.
- Points: turn point (lane x, a.y + dir × rise), the step-out point, then b.
- With `laneBy` (runs): rise = min(dep / 2, max(0, dir × (laneBy - a.y))). When L > rise, first go level (constant y) until `rise` yards short of the lane x, then 45 degrees to the turn point.
- Bevel: a corner of more than 60 degrees is cut into two, each end min(2.0, half of either leg) from it, so no corner is a plant (0.45 pace).
- dep or lat about 0, or dead spot behind `a` (dep < 0 on a run whose loss is past the mesh): the straight line, as today.

**S2. Timing.** On an OOB play a carry is timed by its filleted length (sum of segment / pace from `fillet()`, the same lengths `drive` uses) at his top speed, plus the existing slack, not by the plain path length. Without it his corners push his straights over his top.

**S3. Runs** (`carry` from the mesh, `laneBy` = los + 1, on every handoff leaf). On OOB plays the points are [mesh] then S1 (no stretch, no gap). `plan.read`, `plan.releaseAt`, the mesh, the QB's fake and everything to H are as now. The side is the mesh's side, which is `playSign` (the play side). Amended 2026-11-25 (lead, from code review): the turn after the mesh is rounded. Nothing up to H changes, but after H he never reverses or snaps: his heading change over plus or minus 50 ms around H is at most about 45 degrees (HEAD's own handoff turns), and his acceleration there no higher than HEAD's largest on runs.
- Amended 2026-12-05 (lead, from code review): the side. When the engine sent no `runLocation` and his heading into the mesh points to the other side from `playSign`, he goes to the sideline his heading points to; otherwise to `playSign`'s. The engine sends no side, so this is display only. After H his heading changes by no more than the base's largest handoff turn (50.9 degrees) in any 100 ms window, on every OOB run.
- Amended 2026-12-05 (lead, from code review): the lead. He goes on along his heading into the mesh for 2 x `fillet.roundRadius` x tan(turn / 2) (the turn from that heading onto the level leg), so the corner can take the full roundRadius. The lead stops at the line (los), short of `laneBy`, and at the dead spot's y.
**S4. QB carries** (scramble, sneak, a QB named on a run). He keeps his line to the gap until `read` (0.6 of the way) plus 0.6 yd, turns there, then S1 with `laneBy` = los + 1. Side: `playSign`. Never to x = 53.3 by default. Amended 2026-11-25 (lead, from code review): any slowing for the turn or the belly starts after the read, so his keys up to the read are unchanged (SR11). The belly sink is the one backward move SR6 exempts.
- Amended 2026-12-05 (lead, from code review; then Joseph's call, same day): built as before the review. He goes on along his line to the gap to `pursuit.ringYards` behind the line, so the level leg is never nearer the line than los - ringYards, but only when his read is behind that; when the read is already nearer the line he goes on 1 yd past it, then level. The ruled alternative, level from the read with the turn rounded at the full roundRadius, moves his frames before the read (82|94: 0.50 yd, SR11's bar 0.3), so it is not built. SR8 on QB carries (18 of them under the base-relative bar with no ratings, 17 with: a defensive lineman the ring pushes sideways ahead of the level leg ends held at the sideline where he turns up the lane) waits on a ring fix on its own branch, and is tracked in test/known-failures.json until then.
**S5. Completions without a chosen point**: S1 from the catch point. `runLocation` / `passLocation` still choose the side when sent. Amended 2026-11-25 (lead): a catch behind the line uses `laneBy` = los + 1, as runs do, so he goes level first and every yard past the line is up the sideline.
**S6. The chooser, `chooseCatch(opts)`**, called after the B1 floor only when the play is OOB, a completion, not a fumble, the receiver is a known offense mark, and `airYards` and `passLocation` are both absent (every completion today). It returns c itself when the cost is under 0.5.
- cost(c) = max(0, lat to the lane - max(0, dep) / 2) + 4 × backward yards, plus 0.1 × distance from the base c (the smallest move that works).
- Candidates: 1 yd grid, base ±12 x and -2 to +1 y, and around his own drawn track (`drawnTrack`, before any bend) at throw-window points ±9 x, -3 to +9 y. Never outside `sidelineMarginYards`, below B1's floor (or `screenFloorYards`), or above min(dead spot, max(base y, los + `passDepth[leaf]`)). Deep plays stay deep, short plays stay short.
- Legal if his bend from where he is at that throw turns at most 60 degrees and fits 0.75 × his top within his acceleration, or turns no more and needs no more speed than the base's own bend. R7, R8's window and `throwFor` are used as they are, so the throw is still only ever later than the earliest throw and inside the hold.
- Cost: `throwFor` takes the cached drawn track, no second `ringFix` per candidate.
- Amended 2026-12-05 (lead, from code review): the chooser's floor is the one `onRoute` used for the catch: a screen keeps `screenFloorYards`, every other class stays at or past the line (or at the dead spot on a loss), raised to B1's floor on a deep pass. The cost rewards depth, so with the screen floor for every class short, intermediate and play-action catches were pulled up to 3 yd behind the line, among the linemen.
- A catch already near the sideline with little depth left keeps or moves toward the lane (edge 1.5 to 2.5 yd, up to 3 yd short of the dead spot), so it reads as a sideline catch.

**S7. Fumbles and returns.** `toLoose`, `looseBall` and the no-spot branch use S1 (dir follows the runner). When an OOB play has a `fumbleSpot`, the loose x is the sideline margin, not 0: a fumble in bounds is never drawn on the line. The engine returns from `physicalScrimmage` before setting the flag on an interception or a lost fumble, and only sets it in bounds, so no OOB interception, lost fumble or touchdown exists (0 found in 52 games). The interception return draws its own path and can't be OOB: excluded. Kickoff and punt returns never carry the flag today; `carry` covers them if it appears, with no chooser. An OOB kick (`outcome`) is unchanged.
- Amended 2026-12-05 (lead, from code review): the path to an OOB loose point is built with a lane of 0, so he runs up x = 1.5 (the loose point's own x) rather than up x = 3 and then stepping in. A recoverer's return on an OOB play is timed by S2's filleted length, not the plain path length.
**S8. Excluded: an OOB sack.** 2 in 12 games (6 in 52). It is drawn in the pocket, at q0.x. The path code never runs. See Open 2.

## Forced out: what I tried and rejected

- Unnamed defenders still pursue with their own lead, the corridor and the 2.5 yd ring. With a lane 1.5 yd inside the line they are pushed to the inside, so he is being cut off from the middle. At 1.5 yd from the sideline the line itself is the other wall.
- Tried: the two unnamed non-linemen nearest the spot just inside the dead spot steer there from the read. At the end 21 completions were still over 4.5 yd from anyone, against 23, and 8 carries dipped inside the ring (2.18 to 2.36 yd). It bought nothing: they can't get there in the time without exceeding their tops. Rejected, no pursuit change, no ring amendment.
- So 21 of 76 completions (5 of them with 3 yd or more of run) end with nobody within 4.5 yd. Not fixed here. Nobody is moved over his own speed to hide it.

## In-bounds carries: not a real problem

Over 2,033 non-OOB plays (12 games) and 6,690 (40 other games), no ball holder in bounds comes within his mark's radius of a sideline. Other marks: 1 mark-play in 12 games and 8 in 40 overlap the line by less than their radius. No center crosses it. No rule added.

## What changes, what doesn't

Changes: the carry path, its end side for QB carries and runs, the catch point and so the throw time on OOB completions, defenders' pursuit of that path, the whistle (runs about +0.5 s). Doesn't: engine facts, the dead spot's y and edge, the tackler, every frame before the read (handoff) or the throw except as stated, the clock rules, data files, every play not OOB.
The throw time is drawn from the target and the catch point, as today, so it now differs on OOB completions. That was already true of the gain's cap. No mark's position before the earlier of the two throws differs (measured 0.002 yd).

## Prototype results (same 12 games; diff saved by the author, not committed)

| Measure | Before | After |
|---|---|---|
| Depth past the line within 2.5 yd of the sideline: runs / scrambles / completions | 11 / 9 / 19% | 100 / 100 / 66% |
| Final 1.5 yd more than 50 degrees off upfield: of 30 runs / 12 scrambles / 76 completions | 26 / 12 / 58 | 2 / 0 / 24 (all 24 have under 3 yd of depth) |
| Completions drawn as a straight diagonal over 5 yd wide / of those with dep >= 3 | 56 / 32 | 10 / 0 |
| Completions with under 3 yd of depth after the catch | 29 | 24 (8 of them sideline catches) |
| Completions moved by the chooser | 0 | 56 |
| Target peak over 1.15 × top before the catch, of 76 | 0 | 4 (8 with ratings) |
| Carrier peak over 1.15 × top from 300 ms after the carry starts, of 118 | 8 (13 with ratings) | 6 (9) |
| Completions with nobody within 4.5 yd at the whistle | 21 | 21 |
| Plays where a defender is shoved over 1.5 × his top after the ball starts | 62 (51 with ratings) | 30 (28) |
| Non-OOB plays with any changed key | | 0 of 2,033 (0 of 6,690 in 40 games) |
| Frames before the read: largest moved position, runs / scrambles | | 0.04 / 0.24 yd |

Holdout (40 games, seeds 100 to 139, ratings on, an earlier bevel of 4 yd): the same shares (100 / 100 / 66%), 0 non-OOB keys changed, 24 diagonals over 5 yd (0 with dep >= 3) against 204.

## Acceptance criteria (drawn keys, no ratings and with the app's ratings, seeds 71 to 82)

| # | Criterion |
|---|---|
| SR1 | On every OOB carry the holder's mark at the whistle is at x = 0 or 53.3 and y = end.spot, each within 0.05 yd. |
| SR2 | Runs and scrambles with at least 3 yd of depth past the line: at least 95% of it within 2.5 yd of the sideline on every play. |
| SR3 | Completions with at least 5 yd of depth after the catch: at least 45% of the depth past the line is within 2.5 yd of the sideline on every play (caught past the line), and 60% pooled. Prototype: 46%, 66%. |
| SR4 | No OOB carry with dep >= 3 is a straight diagonal (lat > 5 and never more than 0.5 yd off its chord). Prototype: 0. |
| SR5 | Completions with dep >= 3, and runs and scrambles with 3 yd or more past the line: his final 1.5 yd of path is at most 46 degrees off upfield, and his mark first overlaps the sideline (edge < 0.76 yd) in the last 1 yd of depth. Prototype: 46 max, 0.8 yd max. Today: 84 max. |
| SR6 | He never moves backward past 0.15 yd after the catch, or after the handoff, except a dead spot behind the point he started from. |
| SR7 | Carry peaks: no more than today over 1.15 × top (8 of 118, 13 with ratings). Targets over 1.15 × top before the catch: at most 8 of 76 OOB completions, and R-C7's 95% over all completions still passes. |
| SR8 | (Amended 2026-12-06: the fix for the failures below is docs/specs/m2-sideline-ring-fix.md.) The 2.5 yd ring: no defender closer than 2.45 yd to a held ball on any OOB play (today's floor). **The prototype fails this** on three (0.57, 0.97 yd under-center QB carries of 0 and 1 yd, seeds 121 and 102; 2.36 on a screen, seed 80): see States. Amended 2026-12-05 (lead, from code review): held to the base, since the base itself fails 2.45 on about 19 carries since the 2026-11-28 eased ring: per OOB play the closest defender to the held ball may not drop more than 0.05 yd below min(2.45, the base's own). |
| SR9 | The number of OOB plays with a defender over 1.5 × his own top after the ball starts is at most today's (62 of 118, 51 with ratings), and no more plays over 10 × than today. **The prototype fails the second part on QB carries** (no ratings: runs 1 to 5, scrambles 5 to 9, completions 1 to 2): the ring shoves linemen as he passes behind them. Same fix as SR8. |
| SR10 | Plays not OOB: identical keys, ball and liveEnd, over seeds 71 to 82 and the fixtures. |
| SR11 | The same input gives the same keys. No mark's position before the read (runs) moves by more than 0.1 yd, QB carries 0.3, completions 0.01 up to the earlier throw, against the base build. |
| SR12 | R-C15 (`timeline()` at 20 ms or less, median) still holds on OOB completions with the chooser. Prototype on a loaded machine: median 12 to 18 ms, no clear change. |
| SR13 | `sidelinePath` and `chooseCatch` are pure: same arguments, same result, no import outside `./motion`. |

## States and edge cases

| Case | Drawn |
|---|---|
| Dead spot at or past the catch depth (gain 0, dep 0) | Straight sideways. 16 of 76 completions have under 3 yd of depth and more than 3 yd of lateral (29 today), 8 of them over 10 yd wide. Not avoidable inside R7 and R8: no earlier or wider point of his route can be thrown to and still be run to. |
| Receiver already in the lane | Straight up his x, then the step out. |
| Dead spot behind the line with a catch at or past it | 4 per backward yard in the cost. The chooser lands him at the spot when his route allows. One play (seed 76 play 50, -1) still backs up 1 yd. |
| Loss past the mesh on a run (-5, -7, -20 seen in 40 games) | The straight line, as today: he is drawn going backward because the facts are. |
| Under-center QB carry that ends at or behind the line | The flat leg runs along the line and brushes the linemen's ring. Build a fallback: when the turn point is closer to the line than `ringYards`, first sink to los - 2.5 and go level (a bootleg belly, the one move backward this spec allows). Not prototyped. Superseded 2026-11-25 (lead, from code review): no belly. After his read he goes on along his heading to `ringYards` behind the line, or 1 yd past his read when he is already nearer the line, then level (S4). SR8 does not hold on QB carries (see the SR8 and S4 amendments of 2026-12-05): tracked until the ring fix. |
| `airYards` or a location sent | No chooser. Path only, inside the third. |
| Play clock over 14.0 s | Not reached: longest OOB live time 8.4 s, seeds 100 to 139. |
| Repeated frames, reduced motion, 2x | Keys only; nothing new. |

## Tests

Rewritten by test-writer (they pin the superseded path, and their own DECISIONS entry): oob-carry.spec.test.ts section 2 (both), section 3, and the constructed fixtures left deep, right deep and middle shallow. The setup checks ("the sample has the cases") stay but their counts may need re-reading since catches move. The left-deep fixture is red today before its path is read: the first 25 ms sample on the ball is 1.03 yd past the catch. Read the catch from the keys, not that sample.
Stay as written: section 1 (dead spot), 4 (runs), 5, 6, and the constructed no-flag and same-keys cases.
Known red today and not resolved by this: section 4's completions (a drift of up to 0.1 yd at the catch, his momentum; 3 plays) and section 5 (its setup wants a deep and wide in-bounds completion, and since "Dead spot x follows the carrier" the sample has none). Test-writer fixes the setup. Section 4 is worded for 0.000001 yd: SR6 says 0.15 and test-writer may align it.
New file packages/app/test/sideline-run.spec.test.ts: SR1 to SR13 with the probe's measures, and unit cases for `sidelinePath` (dep 0, lat < lane, dep 2, both edges, dir -1, bevel, laneBy) and `chooseCatch`.
Red on purpose, for Joseph (see Open 1): player-reactions-legacy PR-C1 (37 of 721 unrated plays' digests: the OOB plays, fixture RUN_OUT_OF_BOUNDS and one self-check that reads the same list).
timeline.test.ts A1's import allowlist needs "./sideline", and sideline.ts under its purity scan. Only that line.
I ran the wider motion set in a copy on a loaded machine: no other new failure that wasn't a 5 s or 120 s timeout. Not run: the heavy sweep (R-C7 and R-C22 over 1,000 games).

## Hooks (timeline.ts moves under this, so keep them small)

`obPath` calls `sidelinePath`; `carry` takes `laneBy` and `sideHint` (last two arguments) and the S2 timing; `endPt` is asked with the hint's side; the run block passes `[mesh]` when OOB; the QB block uses the read point; `throwFor` takes an optional track; the chooser call sits between B1 and `throwFor`; the OOB fumble x. No change to `motion.ts` or `motion.json`.

## Open questions

1. **Recapture pr-baseline.json? (Joseph.)** PR-C1 says a person who has checked the change recaptures it. Recommendation: yes, after Joseph has watched a few of the 37 plays. Same for any LC5 or KR8 digest that turns out to hold an OOB play (none did in my runs).
2. **OOB sacks.** Drawn in the pocket while the ball is out of bounds. Recommendation: leave it, 1 play in 6 games, and fix it with the sack work.
3. **Nobody near.** 5 of 76 completions (8 with ratings) run up the sideline and step out with no defender within 4.5 yd. Recommendation: accept now. The alternative is to let the catch go as deep as the dead spot (past the class depth) when his route is within 6 yd of a sideline, which reads as a sideline catch but loosens the class depths.
4. **Contact at the line on the step out.** With no tackler named, the clip reads as "stepped out". Recommendation: no change; a push-out needs a name the engine doesn't give.

## Decisions for DECISIONS.md when built

"Out-of-bounds carry runs up the sideline (designed)": supersedes the 2026-11-15 entry. "Neutral catch depth" and "Neutral catch x" gain one line each: on an OOB completion the point is chosen so the sideline run is possible (S6).
