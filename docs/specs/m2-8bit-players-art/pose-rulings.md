# Pose rulings for docs/specs/m2-8bit-players.md (2026-12-13)

All four are marked "lead 2026-12-13": none implements a pick Joseph made. Spec text below is old/new by exact string, so the spec editor can match it even though line numbers have moved (the zod lines are now 204, 219, 441, 461). Nothing in the worktree was edited. I had no shell, so no number below was measured by me. Every figure comes from your message, the debugger note, or arithmetic on motion.json values, and each one that needs a measurement is a test the engineer runs.

Summary of rulings

1. Moving is a two-part test: the instantaneous drawn speed AND the net speed over a centered window (`poseWindowMs`) are both at or above `minSpeedYps`. `minSpeedYps` goes back to 0.6. Sway and the debugger's flip jerk cannot pass the net test.
2. A backpedal exists only in a pass play's drop window (snap to release, or to the whistle on a sack). Outside it a backward mover turns and runs, at any speed. `backpedalMaxYps` stays 7.0 as a sanity ceiling inside the window.
3. In the set pose his facing is his side's forward. It is facing rule 4a, after the named-fact rules and before backpedal, moving and still.
4. P8B23 becomes what D9 actually guarantees: every label through `placeNumbers`, never on its own figure, an unnamed label never on another figure's footprint circle, a named label's overlap accepted and counted. No change to `placeNumbers` or DESIGN.md Spacing. One clause in DESIGN.md Marks is reconciled (your call, below).

Plus the "zod" wording fix (end).

---

## Ruling 1. Stepping threshold vs idle sway (and the sway jump)

### Is sway a separable layer? No, not at runtime.

- In natural.ts `decorate`, the sway is an offset `(ox, oy)` summed into the same variable as the hand fight and the ball step-clear, blended by `keep`, pushed by the ring clamps and the speed cap, then retimed by `settleWarp` in timeline.ts. No sway layer survives in `TLMark.keys`.
- The key has no sway flag, `nat` is test-only ("Never shown"), and sway windows would have to be carried through the settle's time warp.
- The only exact separation is a second timeline build with `natural.idle.swayYards = 0`. player-poses-sway.test.ts already does that, and it is the right judge for a test. It is wrong for runtime: it doubles the timeline build and would still differ wherever the ring clamps or the cap interact.
- Ruling: do not carry a sway flag or window through the timeline. Reject a rebuild at runtime. Separate sway by what it is: bounded and zero-mean, while real movement is a net displacement.

### The debugger's finding changes the numbers

Sway alone is at most 1.4 yd/s steady (2.13 on ramp-in). The flip adds single-key jumps of 2.58 to 12.33 yd/s, which is 0.13 to 0.62 yd at a 50 ms key. A jump is a step, so it stays in any window that straddles it. natural.ts stays as it is in this build. The follow-up that blends the flip is Joseph's to approve (it re-records about eight sets of recorded fixtures). It is not needed to ship this.

The bound the window must beat, from motion.json `natural.idle.swayYards` = 0.2: the sway ellipse is 0.2 yd along and 0.1 yd across (amplitude), so any displacement it makes inside a window is at most hypot(0.4, 0.2) = 0.447 yd. Add the worst observed flip, 0.62 yd: 1.07 yd. A net speed over window W is then at most 1.07 / W.

### The rule

`moving(t)` is true when both hold:
- `speed(t) >= minSpeedYps`, the drawn slope of the key segment he is on (today's measure); and
- `netSpeed(t) >= minSpeedYps`, where `netSpeed(t) = |p(t + W/2) - p(t - W/2)| / W`, `W = poseWindowMs`, and `p` is `at(keys, t)`.

The window is not clipped: `at` holds the first and last key, so before his first key and after his last he counts as standing still.

Everything that was "speed >= minSpeedYps" or "speed < minSpeedYps" is now `moving(t)` or `!moving(t)`: set, run, backpedal, the facing rules, stand. Heading, backpedal's speed ceiling and the stride index still use the instantaneous velocity and the path length.

Why both parts:
- The net part rejects sway and the flip. Both average out over two seconds: 1.07 / 2.0 = 0.54, under 0.6.
- The instantaneous part stops ghost steps. Without it, a 0.2 s dash would leave him "running" for a second on either side while he stands still, frozen on a run cell because `dist` doesn't advance. With it, he runs only while he actually moves.
- A real glide of 0.85 yd/s (the TD QB, 5.3 yd over 6.2 s) steps from about 0.4 s in, after about 0.35 yd. Get-off at 1.25 or 1.75 yd/s steps at once.
- Cost: a quick move under about 1.2 yd net (0.6 x 2.0) does not step. He slides. That is a sidestep, which reads fine.

When the follow-up fix lands, W can shrink: with the flip gone the bound is 0.447 / W, so W = 1000 ms is enough at 0.6. That is a data change, not a rule change.

Heading when moving stays the instantaneous one. Sway can't corrupt it: sway only exists while his raw speed is under 0.5 yd/s, and the net test needs 0.6 or more. Only the 250 ms sway fade-out as he starts to move overlaps, and the 10 degree hysteresis absorbs that. If the instantaneous speed is under 0.05 yd/s (NEAR) he keeps his facing.

### motion.json (`players` block)

| Key | Was (engineer) | Now | Reason |
|---|---|---|---|
| `minSpeedYps` | 2.2 | 0.6 | Back to the prototype's value. 2.2 let QB and OL glide 5.4 yd standing and kept OL sit (1.25) and get-off (1.75) from ever stepping. With the net test, sway cannot reach 0.6. |
| `poseWindowMs` | none (new) | 2000 | 2000 ms is longer than the longest sway period (1500 ms) and makes the bound 1.07 / 2.0 = 0.54 yd/s, a 10 percent margin under 0.6 with the worst observed flip on top of the worst sway. Shorter fails on a flip. Longer starts slow glides later and drops more short moves. |

Test that ties them (a data test, in the engineer's file for P8B11): `minSpeedYps * poseWindowMs / 1000 >= 1.0`. If someone lowers either, the test fails before a sway steps.

New key inside the already-approved `players` block. The approval covered the block; whether one more key needs Joseph again is your call. I read it as covered. It must be added to `parseMotion` and `PlayersCfg` in templates.ts, and to `STILL_POSES` in poses.ts (`Infinity`, so nobody steps).

### Spec text

Old (Measures, after the `dist(t)` bullet): none.
New, add after the `dist(t)` bullet (lead 2026-12-13):

```
- `netSpeed(t)`: the straight-line distance between his drawn positions at `t - poseWindowMs / 2` and `t + poseWindowMs / 2`, divided by `poseWindowMs`. A time outside his keys holds his first or last key.
- `moving(t)`: `speed(t) >= minSpeedYps` and `netSpeed(t) >= minSpeedYps`. Both must hold. The first keeps a player from showing a run step after he has stopped; the second keeps back-and-forth wobble, the idle sway included, from ever counting as movement, because the wobble's own net movement over the window is a fraction of its peak speed.
```

Old (pose rule 4):
`4. **Set:** \`setAt <= t < snapAt\` and \`speed < minSpeedYps\`.`
New:
`4. **Set:** \`setAt <= t < snapAt\` and not \`moving(t)\`.`

Old (pose rule 6):
`6. **Run:** \`speed >= minSpeedYps\`. Index \`floor(dist(t) / strideYards) mod 4\` into (runA, pass, runB, pass).`
New:
`6. **Run:** \`moving(t)\`. Index \`floor(dist(t) / strideYards) mod 4\` into (runA, pass, runB, pass).`

Old (facing rule 6):
`6. **Moving** (\`speed >= minSpeedYps\`): the sector of \`heading\`, with hysteresis. The facing changes only when the heading is more than \`45 + hysteresisDeg\` degrees from the current sector's center.`
New:
`6. **Moving** (\`moving(t)\`): the sector of \`heading\`, with hysteresis. The facing changes only when the heading is more than \`45 + hysteresisDeg\` degrees from the current sector's center. If \`speed\` is under 0.05 yd/s at that instant, he keeps his facing.`

Old (the idle sway paragraph):
`Idle sway (natural motion) moves some still players slowly. It stays under \`minSpeedYps\`, so a swaying player stands and never steps. P8B11 checks that against the sway's real speeds. If any sway crosses the threshold, raise the threshold in data, not the sway.`
New (lead 2026-12-13):
```
Idle sway (natural motion) moves some still players, at up to about 1.4 yd/s steady and 2.1 on its ramp-in, and on about one play in 200 a single-key shape change (natural.ts's NM7 `near` flip) jumps one by 0.1 to 0.6 yd. That speed is above `minSpeedYps`, so the speed alone cannot keep him standing; the net test does. Sway is bounded: its displacement inside any window is at most `hypot(2 * swayYards, swayYards)`, 0.447 yd, and a flip adds at most 0.62 yd, so a swaying player's `netSpeed` is under `1.07 / poseWindowMs`. The data keeps `minSpeedYps * poseWindowMs / 1000 >= 1.0` (a test checks it). The sway is not removed from the keys and no sway flag is carried: it is not separable there. Blending the flip in natural.ts is a separate change that needs Joseph's approval to re-record the timeline fixtures. It is not part of this build, and when it lands `poseWindowMs` may drop to 1000.
```

Data table. Old: `| \`minSpeedYps\` | 0.6 | Below this a player stands and keeps his facing |`
New: `| \`minSpeedYps\` | 0.6 | He is moving only when both his drawn speed and his net speed over \`poseWindowMs\` reach this; below it he stands and keeps his facing |`
Add a row after it: `| \`poseWindowMs\` | 2000 | The window for \`netSpeed\`, timeline ms at 1x. At least \`1.0 * 1000 / minSpeedYps\` (the sway bound) |`

Old (Data, sentence after the table, "Speeds are measured on the drawn keys..."): keep, and append: ` \`poseWindowMs\` is timeline time at 1x, on the same keys.`

Old (P8B11):
`- **P8B11.** A player under \`minSpeedYps\` is in stand (or set in the set window) and keeps his facing. On every fixture in the S set (seeds 1 to 6), no mark whose only motion in a window is the idle sway shows a run, backpedal or engaged pose in that window.`
New (lead 2026-12-13):
```
- **P8B11.** Sway cannot drive a pose.
  - A player who is not `moving(t)` is in stand (or set in the set window) and keeps his facing.
  - On every run and pass play of the S set (seeds 1 to 6), every mark and every 16 ms where the same play built with `natural.idle.swayYards = 0` has him still 150 ms either side (the existing sway-only window), no run, backpedal or engaged-by-motion pose shows and his facing holds. This includes the windows that contain the debugger's flip plays (seed 5 play 46, Herons OL1 near 3300 ms). The test file keeps its two-build definition of "sway only".
  - Data: `minSpeedYps * poseWindowMs / 1000 >= 1.0`.
  - No slide: outside an engaged, throw or down pose, no contiguous stand or set stretch on the S set has a net displacement of more than 2.0 yd. If some stretch fails, the test lists it and the lead decides; the bound is not raised to pass.
  - A synthetic mover at 1.25 and at 1.75 yd/s for 3 s is in a run step from within 100 ms of starting; one at 0.55 yd/s for 4 s is never in a run step.
```

### Tests
- player-poses-sway.test.ts (P8B11): keep as is. It already uses sway-off for the "sway only" definition and holds with this rule. Add the flip-play windows and the data-bound and no-slide cases above as new `it`s. Never loosen `windows > 10000` or the facing check.
- player-poses.test.ts and player-spec-poses.test.ts: the synthetic `walk(...)` helpers run 60 to 65 steps of 16 ms, about 1 s, which is shorter than the window. `netSpeed` holds the ends, so a 1 s walk reads at about half speed. Rewrite the setups, not the assertions: lengthen every walk to at least `poseWindowMs` and put the probe time at least `poseWindowMs / 2` from both key ends. Affected: P8B9 CASES (`endFacing` reads `keys[len-2]`, which becomes mid-walk of a longer walk), the 360 degree sweeps, "a player who stops keeps his facing", P8B10 "walks straight away", P8B13 "walking player in the set window" and "creeping under minSpeedYps", P8B15 thresholds and cone, backpedal cells.
- The fixture test in P8B13 ("a still mark is set ... a moving one is never set") uses `velocityAt` alone. Rewrite it to use the spec's `moving`. Export a `movingAt(track, id, t)` from poses.ts so tests don't reimplement it.
- The `still > 500` count floor stays.

### Fun check
Football is read by who is moving. A figure shuffling its legs in place while the line stands is the one thing that reads wrong at a glance, and a figure sliding is the next worst. The two-part test removes the first completely and keeps the second to sidesteps of about a yard.

---

## Ruling 2. Backpedal ceiling

### The rule

Backpedal needs a drop window, by phase and not by speed share. Reasons I rejected a share of top speed: poses.ts reads drawn keys, which run on the screen clock (`k`), so a position table's top (raw clock) is not comparable without `k`, and the QB's drop is 6.6 of 8.5, 78 percent, too close to any share that also separates DL chasing at 84 to 112 percent.

The drop window exists when the timeline has a drawn passer (a mark with the `passer` role, the mark `tl.throw.player` names). It runs from `tl.snapAt` to `tl.throw.t`, or to `tl.liveEnd` when `tl.throw` is absent (a sack). Both sides are in it, so coverage drops and the pass set backpedal. After the throw, and on every run, kick and punt, and kickoff return, a backward mover who is moving turns and runs.

What this gives, by your cases:
- QB drop (6.6 yd/s): in the window and under 7.0, backpedal, faces N.
- Coverage drops: backpedal, face S, until the ball is out. At the throw they turn and run, a visible cue that the ball is gone. A pass defender backing faster than 7.0 turns and runs.
- OL pass set sliding back: backpedal, faces N.
- DL/OL chasing a long run (TOUCHDOWN, STANDOUT_RUN, 4.2 to 5.6 yd/s): no window on a run, so they turn and run, 4.2 to 5.6 yd/s being no longer under a ceiling that matters.
- DL chasing after a completion: after the throw, run.
- Kick-return TE, LB and S running back to form the wall (1.0 to 1.6 s): no passer, so they turn and run.

Accepted: a QB reverse-pivoting on a run play, with no passer, shows a run facing S for his short handoff step. He turns his back to the defense, which is what the step is.

Known rare: a defender who chases a scrambling QB before the throw, while the window is still on, backpedals up the field. The scramble case is a run for the QB (no passer role), so the window is off then. The case is a drop-and-scramble with the throw still to come, and I accept it.

Hysteresis: the flip at the window's end and at 7.0 is a 180 degree turn. At the window's end it is one event, intended. At the 7.0 ceiling a speed wobble could flip it every few frames; the engineer reports the count of backpedal/run alternations at the ceiling on the S set. If it occurs I will rule a hysteresis band on the ceiling. It is not added now, to avoid inventing a value.

### motion.json
- `backpedalMaxYps`: 7.0 (engineer's), kept. Reason: it is no longer the DL/OL separator (the window is), so it is a sanity ceiling just above the fastest legitimate drop, the QB's 6.60. Test margin: every backpedal in the S set is at or under 0.95 of the ceiling (6.65), so a rating's spread cannot cross it. If the measured max is over that, raise the ceiling, not the margin, and record it.
- `backpedalDeg` 50, unchanged.

### Spec text

Old (facing rule 5):
`5. **Backpedal:** \`minSpeedYps <= speed < backpedalMaxYps\`, and the heading within \`backpedalDeg\` of straight back from his side's forward (O: down, X: up). Facing is his side's forward.`
New (lead 2026-12-13):
`5. **Backpedal:** \`moving(t)\`, \`t\` inside the drop window (below), \`speed < backpedalMaxYps\`, and the heading within \`backpedalDeg\` of straight back from his side's forward (O: down, X: up). Facing is his side's forward. Outside the drop window a backward mover is just moving: rule 6 gives him the sector of his heading, so he turns and runs.`

Old (pose rule 5):
`5. **Backpedal:** as facing rule 5. The run grids in reverse: ...`
New: `5. **Backpedal:** as facing rule 5 (the same conditions). The run grids in reverse: ...` (rest unchanged)

Add after the pose list's last item, before the sway paragraph:
```
**The drop window** (lead 2026-12-13): present when the timeline has a mark with the `passer` role; from `tl.snapAt` to `tl.throw.t`, or to `tl.liveEnd` when `tl.throw` is absent (a sack). Every mark on both sides is in it. It is read from the timeline's display fields, which come from the engine's named facts, so it decides nothing. Backward movement outside it is a turn and a run at any speed: a lineman chasing a long run, a coverage man chasing a catch, a return team running back to its wall. At the throw, a defender still backing up turns to run, which tells the viewer the ball is out.
```

Old (Data table):
`| \`backpedalMaxYps\` | 4.5 | At or above this, a backward mover turns and runs |`
New: `| \`backpedalMaxYps\` | 7.0 | Inside the drop window, at or above this a backward mover turns and runs. Just above the QB's fastest drop on the S set (6.60) |`

Old (P8B15):
```
- **P8B15.** Backpedal:
  - On a dropback pass fixture, the QB faces N for the whole drop, with the run grids in reverse.
  - On a fixture with a deep defender dropping at under `backpedalMaxYps`, he faces S during the drop.
  - A mover going backward at `backpedalMaxYps` or more faces his heading.
  - No receiver on a forward route is ever in backpedal.
```
New (lead 2026-12-13):
```
- **P8B15.** Backpedal:
  - On a dropback pass fixture, the QB faces N for the whole drop (snap to release), with the run grids in reverse. Over the S set his fastest drop is at most 0.95 of `backpedalMaxYps`.
  - On a fixture with a deep defender dropping at under `backpedalMaxYps` before the throw, he faces S during the drop and turns to his heading at `tl.throw.t` if he is still moving back.
  - A mover going backward at `backpedalMaxYps` or more, inside the window, faces his heading.
  - No mark is ever in backpedal outside the drop window, at any speed: on every run fixture, on the kickoff and punt return fixtures, and after the throw. A DL chasing a long run back up the field faces N, as does a kick-return blocker running back to the wall.
  - No receiver on a forward route is ever in backpedal.
```

### Tests
- Rewrite P8B15's synthetic cases (thresholds, cone, "defender moving down the field", cells) to build their timeline with a passer mark and a `throw`, via a `synth` option. The thresholds keep their numbers (min, max, 49 and 51 degrees). Add the new outside-the-window cases.
- Rewrite P8B10's "walks straight away from the line keeps his facing" to the same (it relied on a backpedal with no passer).
- "On every fixture, a backpedaling mark before the whistle faces his side's forward" stays. Its `n > 100` floor stays; if the count drops under 100, the engineer reports and I rule, the floor is not lowered.
- "No offensive mark but the passer is in backpedal while he moves upfield" stays.
- P8B9's `FAST = backpedalMaxYps + 1` helper uses a speed that turns and runs in any case. Leave it, but its walks are in no window now, so they would turn anyway; that only makes the cases more direct.

### Fun check
A pass rush reads as: the quarterback drops, the corners back-pedal, the ball goes, everyone turns. A defender who runs backward at full speed past his own safety looks like a bug, and a lineman who runs facing the wrong way for five seconds does too. The window gives the drop its shape and the turn at the throw is a free cue.

---

## Ruling 3. Set facing

### The rule
During the set pose his facing is his side's forward (O: N, X: S). It is a forced rule, evaluated at `t` like rules 1 to 4, not sampled. It is rule 4a: after throw, engaged and the whistle facing (so a block that starts in the window still faces its partner), before backpedal, moving and still. When the set ends at the snap, hysteresis resumes from that sector, exactly as it does after a forced rule today.

He turns to face forward at the moment the set pose begins. A CB who walked into his alignment facing E and stops, once `setAt` has passed, pops to S as he drops into his crouch. The crouch is the same pose change, so the turn is part of it. A player still walking at `setAt` keeps the heading's facing until he stops.

The set is by side, as the tests and D6 read it, not by position against the line of scrimmage (rule 8, the initial facing, keeps using that, which is the same for every normal alignment).

### Spec text
Add after facing rule 4 (lead 2026-12-13):
`4a. **Set:** while the pose is set (\`setAt <= t < snapAt\` and not \`moving(t)\`): his side's forward (O: N, X: S). This is D6 item 1. It is evaluated at \`t\`, not sampled, so the first frame of the set already shows it, and the facing at the snap is where hysteresis resumes.`

Old (States):
`| Set | Set crouch, facing up (offense) or down (defense) |`
New:
`| Set | Set crouch, facing up (offense) or down (defense), whichever way he walked into the alignment |`

Old (P8B13): `- **P8B13.** Set shows only for \`setAt <= t < snapAt\`, never after the snap.`
New: `- **P8B13.** Set shows only for \`setAt <= t < snapAt\`, never after the snap. Every player in the set pose faces N (offense) or S (defense), on every fixture; a player who walked in facing E or W shows his side's forward from \`setAt\`, and at \`snapAt\` he is still facing that sector.`

### Tests
- player-spec-set.test.ts: the test's assertions stay. It already expects N for O and S for X. Only the "(FLAG: ...)" wording in the defense `it` name goes. It passes with the rule. Its own `want` helper (by line of scrimmage) is unused, so leave it or remove it.
- Add to player-spec-poses.test.ts: a synthetic CB who walks E into x then stands from t = A with `setAt < A < snapAt`: S from A, and S after the snap until he moves; the first frame at exactly `setAt` for an already-still mark; and an engaged window overlapping the set: the partner's sector, not forward.
- P8B10's initial facing tests are unaffected.

### Fun check
"A row of backs against a row of faces" is the cue that tells the sides apart without hue (D6.1). Corners sideways at the line broke it on exactly the players who are far from the ball, where the cue matters most. 52 violations in the fixtures are all of this kind.

---

## Ruling 4. P8B23 vs D9 (labels)

### What D9 guarantees (kept, `placeNumbers` unchanged)
- Every label comes out of `placeNumbers`. The `markPx >= 20` centering branch is gone.
- A label sits 2 px off its own footprint, under an offense player and above a defense player; if that spot touches another mark's footprint circle (r = markPx / 2) it tries the right, then the left; if still blocked an unnamed label is hidden and a named player's always draws (DESIGN.md Spacing).
- Its own figure: the 2 px gap is bigger than the figure's overhang at markPx 14 and 23 and every bs (1 CSS px at most vertically), so a label never meets its own figure's box. One exception: a big figure's sideways overflow at the 2.625 Android (14 px, k = 3) is 18.3 / 2 = 9.14 px against the side label's 9 px reach, a 0.14 CSS px overlap (0.4 device px) on a label moved to the side. I accept it: it is under a device pixel and only on moved labels.
- Unnamed labels are never on another figure's footprint circle. They can touch the square box's corner beyond the circle (about 2.9 px at 14 px), which in every mid and slim grid is clear except a foot pixel, and the sideways overflow of a big neighbor (up to about 2.2 px, the side pads).

I do not tighten `placeNumbers` to the square boxes. That would hide about 7 percent more unnamed labels (the roughly 690 frames in 10,000) to protect corner pixels. The labels are information; a corner pixel is not worth a name.

### Named labels
Accepted overlap: about 1,600 frames in 10,000 have a named label over another figure's box. It is drawn above the figures (D8), the named player's own figure is never covered, and DESIGN.md already says it always draws. The test counts these and reports them. Whether a named label hiding a neighbor is a play-reading problem is a question for the in-game fun pass, not a build gate, and I do not invent a limit here.

### What big overflow does (Joseph 2026-12-13 chose bold builds; the effects follow from them)
- Labels: above and below unaffected (the overflow is sideways only). Moved to the side, see the 0.14 px case above.
- Carrier ring and focus ring: radius `markPx / 2 + 6` = 13 at 14 px, stroke 2 so its inner edge is 12. A big figure's half-width is at most 9.14 (14 px, 2.625) or 10.7 (18 px, ratio 1.5, ring 15). The ring clears it by 2.9 px and 4.3 px. No change.
- Hit ring: centered on the ball, drawn after the figures. No change.
- Taps: footprint hit-testing is unchanged, so a big linemen's outer 1 to 2 px does not tap that player. The neighbor's footprint does not cover it either, so a tap there misses. Accepted.
- Elite pip: uses the drawn width for a big figure (the bold brief's B7).

### Spec text

Old (D9, Labels): `- **Labels:** unchanged placement code (\`placeNumbers\`): under offense, above defense, 2 px off the footprint. The branch in \`markLabels\` that centers labels on the mark when \`markLabels === "all"\` and \`markPx >= 20\` is removed, so a label never covers a figure at any size. Every label goes through \`placeNumbers\`.`
New (lead 2026-12-13):
`- **Labels:** unchanged placement code (\`placeNumbers\`): under offense, above defense, 2 px off the footprint. The branch in \`markLabels\` that centers labels on the mark when \`markLabels === "all"\` and \`markPx >= 20\` is removed, so a label never covers its own figure at any size. Every label goes through \`placeNumbers\`, which keeps an unnamed label off every other mark's footprint circle (radius \`markPx / 2\`), not off the figures' square boxes. A label may therefore touch the clear corner of a mid or slim figure's box, or a big figure's sideways overflow (up to about 2.2 CSS px). A named player's label always draws (DESIGN.md Spacing), even over another figure. Labels are drawn above every figure (D8).`

Old (P8B23): `- **P8B23.** At \`markPx\` 14 and 23, with \`markLabels\` "all" at every phase, no label pill's box intersects any figure's drawn box. Offense labels sit under their footprints and defense labels above, 2 px off.`
New (lead 2026-12-13):
```
- **P8B23.** At `markPx` 14 and 23, `bs` 1 to 3, with `markLabels` "all" at every phase:
  - every label comes from `placeNumbers` and none is centered on its own mark;
  - no label's box meets its own figure's drawn box, except a label moved to the side of a big figure, which may overlap that figure's sideways overflow by under 0.5 CSS px;
  - an unnamed label's box is at least `markPx / 2` from every other mark's center (the footprint circle);
  - a named player's label always draws. The test counts the frames where it meets another figure's box and prints the count. It does not fail on it.
  Offense labels sit under their footprints and defense labels above, 2 px off.
```

DESIGN.md Marks, Mark label (one clause; Spacing is untouched): 
Old: `Never over a figure, at any \`markPx\`.`
New: `Never over its own figure, at any \`markPx\`; an unnamed label also stays off every other mark's footprint, and a named player's label always draws (Spacing).`
Needs your call. It does not change behavior or DESIGN.md Spacing, only removes a contradiction between two sentences that both already stand. I recommend it. If you want it treated as a design change for Joseph, it is a one-line question; nothing else in these rulings waits on it.

### Tests
- player-figures-field.test.ts: its P8B23 test is already the new spec (center, own figure, unnamed off other footprints). Rewrite it to: the 0.5 CSS px own-overlap exemption for a moved label on a big figure (replacing the strict `own` check, and saying so in the test comment); keep the unnamed-footprint check; add the named count printed, no assertion on it. Its title "(as far as D9 allows)" and the comment about the conflict go. The test must exercise big linemen at bs 2.625 and 1.5, which `bs` 1, 2 and 3 do not; add them.
- art.test.ts placeNumbers tests: unchanged.

### Fun check
Labels are how a player finds a name in a pile. Hiding more of them to protect a corner pixel is a worse game than the rare brush of a pill against a neighbor's corner. The named player's label is the one that must always show.

---

## Data heading: "zod-validated" is wrong

The app has no zod dependency. motion.json is checked by `parseMotion` in packages/app/src/ui/templates.ts (hand written, a bad file fails loading), and bundle.test.ts guards that zod never enters the UI bundle.

Old: `## Data (\`data/ui/motion.json\`, new block \`players\`, zod-validated)`
New: `## Data (\`data/ui/motion.json\`, new block \`players\`, checked by the hand-written \`parseMotion\` in templates.ts; the app has no zod, and bundle.test.ts keeps it out)`

Old: `Joseph approved the \`players\` block in motion.json's zod schema on 2026-12-13 (CLAUDE.md, "Ask first": schema changes).`
New: `Joseph approved the \`players\` block in motion.json's schema (\`parseMotion\` and \`PlayersCfg\` in templates.ts) on 2026-12-13 (CLAUDE.md, "Ask first": schema changes).`

Other occurrences, same fix (match on "zod"): the Files list line "`data/ui/motion.json` and its zod schema;" becomes "`data/ui/motion.json`, `parseMotion` and `PlayersCfg` in templates.ts;", and the decision line "The `players` block in motion.json's zod schema: approved." becomes "The `players` block in motion.json's schema (`parseMotion`): approved." The motion.json `note` in the `players` block already says "schema change approved", which stays true.

`parseMotion` must also take `poseWindowMs` (a number above 0), and reject `minSpeedYps * poseWindowMs / 1000 < 1.0`? No: keep that as a test, not a load error, so a tuning experiment still loads.

---

## What needs Joseph

Nothing blocks the build. Two items, both optional for this build:
1. Blending the sway flip in natural.ts. It changes recorded fixtures (P8B18 before.json, TM-C19, probe-reduced 181 of 690 hashes, PR2, KR8, SR10, LC-C5, TM-C12), so re-recording needs his approval. Options: (a) leave it, the pose rule is immune; the 2 to 4 px jerk stays on the field (it showed with the old discs too); (b) the follow-up. I recommend (b) later and (a) now. Do not touch natural.ts in this build.
2. Whether the `poseWindowMs` key counts as a further schema change inside the block he already approved. My reading: covered.

## Open questions (marked open, not guessed)
- Open: does any backpedal/run alternation at the 7.0 ceiling show on the S set? The engineer counts them. If yes, a hysteresis band is needed, value to be ruled.
- Open: how many S-set stretches break the 2.0 yd no-slide bound. Measured by the engineer.
- Open: whether a named label over a neighbor reads badly in play. For the in-game fun pass.

---

## Addendum (lead 2026-12-13): ruling 1's window replaced

Ruling 1's centered window (`netSpeed` over `poseWindowMs`, the two-part `moving(t)`) is replaced. Why: it let a player run in place for up to 1 s after he stopped, while the sway ramped in, and it let fast moves that reverse direction slide standing, because their net movement over the window was small.

The new rule, now in docs/specs/m2-8bit-players.md:
- `speed(t)`, `heading(t)` and `dist(t)` are read from the mark's sway-free path, `TLMark.poseKeys`: the same drawing with the idle sway's weight at zero, built in the same timeline pass, present only where it differs from `keys`. It is display only and stripped in P8B18 like `engaged`, `throw` and `down`. Positions used to face a partner or the tackler still read the drawn keys.
- `moving(t)` is `speed(t) >= minSpeedYps` (0.6). `netSpeed`, the `poseWindowMs` key and P8B11's data bound are gone. P8B11 keeps the sway-only windows and the 2 yd no-slide check: failures are reported, and the bound is never raised.
- A backpedal band, `backpedalBandYps` 1.0: inside the drop window a backpedaler turns to run at `backpedalMaxYps` or more and returns to backpedal only below `backpedalMaxYps - backpedalBandYps`. It is sampled in `poseTrack` like facing, so P8B19 holds. This answers ruling 2's open hysteresis question.
- D9: a big figure's corner outline pixels may sit under the carrier and focus ring stroke by up to 1.22 CSS px (at 23 px, ratio 3), pinned by a test so it can't grow. This replaces ruling 4's ring clearance figures.
