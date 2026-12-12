# The sideline ring fix (M2)

Status: spec, 2026-12-06. Designed, display only, nothing fitted. Clears the entries the sideline run left tracked (docs/specs/m2-sideline-run.md, docs/DECISIONS.md "Out-of-bounds carry runs up the sideline (designed)", bullets "Tracked until the ring fix" and "Heavy entries"). Evidence and prototype diffs: ring-fix-diagnosis-sr8.md and ring-fix-diagnosis-flight-a3.md in the side-session notes (prototype H5 in /private/tmp/claude-501/sr8/fixH, probes in the scratchpad dbg directory). The prototypes used environment switches; the build uses fixed code.

## Goal

Out-of-bounds (OOB) plays stop drawing linemen shoved ahead of a level carrier, stop drawing a lineman's jump out of a moved catch's flight, and stop drawing a receiver braking into a moved catch. For the player watching, no one is dragged along the sideline or snaps sideways. Builder: engineer. Check: test-writer and code-reviewer.

## Non-goals

- No change to the engine, to which plays go out of bounds, to the sideline path (`sidelinePath`) or to the chooser's cost. No belly (Joseph's ruling stands), so the level leg does not move deeper.
- No change to a non-OOB play, to kicks, or to named players' marks.
- No recapture of pr-baseline.json. That is Joseph's.

## Locked

- Contract 3 (docs/specs/m2-play-calling-and-motion.md): "Diagram defenders keep 2.5 yd from the ball at all times ... They also stay out of a 2 yd half-width corridor along the carrier's next 1.0 s of path." Plus the 1.0 yd flight ring. Final and unchanged. The fix changes only which way a man is pushed to satisfy it, and adds a stricter pre-clear before a catch. No key may sit closer than it does today to a held ball.
- No new data key and no schema change. Every share, window and cap comes from an existing key or an existing code constant.
- Plays not OOB keep identical keys. SR11 (frames before the read) as in the sideline spec. SR1 to SR13 hold.

## One milestone, four changes (one branch, one build)

The four changes interact (A3 depends on the pace floor and on the fall-back), so they ship together. Build in this order so each can be measured: 3, 4, 1, 2.

### 1. Ring push (motion.ts ringFix, timeline.ts:3073 and :3162; the H5 design)

Applies to linemen of both sides on OOB plays only. Today they take the "sideways" mode (x only, y held), which carries a man ahead of a level ball and then lets placeOut and the final clampX undo the push at the field edge.

- Up to and including the read, he is drawn as the sideways push with a yield: before the sideways push would pin him within lane + ring of the sideline (1.5 + 2.5 yd for a defender), he takes a depth push (x held, step up or back off the ball's line to the ring, on the side he was drawn on the key before). The ease then runs as today. placeOut, in the sideways case, slides along the field edge onto the ring, up or down on his side. It never places a point off the field for clampX to pull back.
- After the read, while the ball is carried laterally (over 2 yd/s, and |dx| > |dy| per key, read from the ball now and 25 ms earlier, never the future), a contact takes the depth push, not the sideways push. At contact start he takes the smaller of the depth step and the sideways step. Each key moves him toward the depth target no faster than his own ease limit (capOf) plus his own motion. Whatever remains inside the ring is pushed out radially, sliding along the field edge.
- Nothing at or before the read moves: copy the keys up to the read from the yielding sideways pass and ease the rest with a lock at the read.
- Pass the push mode through the ring options so natural.ts:356 to 361 and timeline.ts:4603 to 4607 (the other x-only pushes, not seen biting) use the same rule on OOB plays.

### 2. Catch pre-clear (defenders only, OOB only)

In the window before a catch, a defender stays outside a ring around the catch point. The catch point is fixed at the throw, so nothing before the throw changes and the throw stays a lock. The ring grows linearly from 0 at 350 ms before the catch to the full held ring (2.5 yd) at 50 ms before. The window is the existing `pursuit.leadMs`, 400 ms, the same value the prototype used. The 350 and 50 ms ramp ends are that window less and plus the 50 ms of two 25 ms keys, so they are shape, not new values. Without the ramp, the full ring from 400 ms gave new marks (11/52 XCB1 at 2.03x, 4/52 OOL1 at 5.47x).

### 3. chooseCatch pace floor (sideline.ts:176 to 179)

A candidate is legal only if need >= continuePace x v (v his speed at the throw, as `bend()` computes it), ahead of both existing branches. This is the rule the drawn bend uses at timeline.ts:3657. continuePace (0.75) is already passed in as `o.pace`.

### 4. Iterated fall-back (timeline.ts, around the S6 call)

After the chooser moves a catch, draw the play. If any unnamed mark (not the tackler, not a named player) has a peak speed over TOP_SHARE (1.15, timeline.ts:443) x max(1, his peak with the base catch, as a share of his top), try the chooser's next legal candidate. At most 3 tries, then the base catch. Only moved OOB completions pay (about 2% of plays; measured extra cost a median 16 ms on those plays, none on others). A pure function stays pure (SR13): the redraw is the caller's loop, not inside `chooseCatch`.

Amended 2026-12-06 (lead, from the build): (a) when every candidate in the 3 tries fails the test, the drawing kept is whichever of the tried candidates and the base catch has the lowest worst unnamed-mark peak over his top, not always the base; (b) the fall-back judges the catch on the rated drawing, so ratings may move the out-of-bounds catch point (Joseph, 2026-12-07, option A). Choosing it without ratings (option B) cost 10 rated PR-C10 jumps over 1.15x top, SR7 at 9 over its limit of 8, and 8 holdout marks newly over 3x. PR3 heavy seed 6 play 104 and motion-fix 9 seed 3 play 99 are tracked under this ruling. The PR-C1 re-pin and the TM-C12/TM-C19 recapture are approved (Joseph, 2026-12-07). (c) From code review: the pre-clear's ring (change 2) holds through natural motion and on the catch key itself, as the held ring does.

## Acceptance criteria

Each must fail on the current branch and pass after. Do not weaken, delete or re-pin any test to get there; remove a known-failures entry only when its test passes.

Entries to clear (known-failures.json):
- SR8 noRatings and SR8 ratings, in sideline-run.spec.test.ts. This includes seed 74 play 144 CB1 (2.38 against 2.40), which the pre-clear takes to about 2.50.
- PR-C10 per mark on OOB plays (seeds 1 to 12), in sideline-run.spec.test.ts and in player-reactions-standing.spec.test.ts (seeds 1 to 3). Reference: 30 marks today, 8 after the ring push and pre-clear alone; the fall-back is to clear the rest.
- TM-C12's 8 OOB plays and TM-C19's 51 of 452 OOB plays: recapture as below.

Entries to clear (known-failures.heavy.json):
- PR-C10 heavy per mark (seeds 1 to 12, ratings): 0 marks over the bar.
- A3 playAction over 200 games: at most 5% of 628 completions under 0.69 x into the catch (31 or fewer).

Must still hold:
- SR1 to SR13. SR11 equals today to the thousandth on the holdout (0.185 on QB carries, bar 0.3).
- Non-OOB plays: identical keys, ball and liveEnd over seeds 71 to 82 and the fixtures (SR10), and byte-identical over the 532 plays of seeds 71 to 73 with ratings.
- No new mark over 3 x his top on the holdout (seeds 100 to 139, both variants). The prototype had 0 new, with 53 marks over 3x against 102 on HEAD, 168 over 1.5x against 333.
- R-C15 (`timeline()` median 20 ms or less). Measure it on a quiet machine, alone, since parallel runs gave false failures.
- A3 every class (shortPass, intermediatePass, deepPass, playAction, and the rest). Reference with iterated fall-back and floor: playAction 30 of 628, shortPass 0 of 1586, intermediatePass 7 of 240, deepPass 0 of 126.
- SR3: no play under 45% in either variant (reference: noRatings pooled 74.4%, lowest 45.9%; ratings 71.7%, lowest 45.6%).
- The drawn art test "unnamed DL never inside the 2.5 yd ring on screens" (0 violations).

Holdout record. Over seeds 100 to 139, both variants (364 OOB carries each), record before and after, and write both beside DECISIONS' figures (47 and 42 SR8 failures on HEAD): SR8 count and closest approach; SR9 (plays over 1.5x); marks over 1.5x and over 3x on OOB plays; QB-carry marks over 1.5x; completions stepping out with nobody within 4.5 yd. Prototype targets: SR8 0 and 0, SR9 40 and 38.

## Recapturing TM-C12 and TM-C19

Their frozen keys and TM6 tree say "awaiting the recapture with the ring fix". After the build passes everything above: regenerate only those two frozen sets with each test's existing capture script or documented command. Then diff old against new. Every changed entry must be an OOB play (the 8 and the 51 named above); any changed non-OOB key is a bug in the fix, not something to recapture. Commit the new files in their own commit with the diff count in the message. Leave pr-baseline.json and the 37 PR-C1 OOB digests tracked.

## Edge cases that are reachable

- A lineman dead ahead of the ball for a few keys: the capped approach may drag him briefly. No mark may exceed 3 x top.
- Ball and man both at the sideline: the edge slide goes up or down on his own side, never off the field.
- A short catch behind the line with a lineman near the passer: the first ring key after a catch needs a depth step larger than a sideways step. The pre-clear ramp and the smaller-step rule exist for this (123/132 OOL5 was 7.35x in the prototype without them).
- No legal candidate in 3 tries: the base catch. The base may itself fail A3; that is the accepted cost.
- A catch the chooser leaves alone (cost under 0.5, S6) takes no fall-back and no change.

## Risks

- A3 playAction measured 30 of 628 against a bar of 31, on the harness, not the vitest heavy run. If the heavy run lands at 32 or more: do not weaken, raise or re-pin the bar, and do not add tries (8 tries gave 31 and a new SR3 miss). Stop, keep the entry tracked with the new count, and report the number and the plays to the lead. The pace floor alone gives 27.
- Pace-floor and fall-back both change the chosen catch, so SR4 to SR7 counts of completions with 5 yd after the catch can shift by one or two. Report any shift; fix only if the criterion fails.
- The prototype's timings came from a loaded machine. Re-measure R-C15 quiet.

## Dependencies and sequencing

Branch ace/m2-ring-fix-ae0514, cut from m2/sideline-run. Needs nothing else. After it: playtester runs the holdout record and the 100-franchise soak (not measured yet), then Joseph recaptures pr-baseline.json.

## Open questions

- Open: the soak and SR4 to SR7 under the final build are unmeasured. They are checks, not decisions.
- Open for Joseph: none blocking. The fall-back accepts that a base catch may return a small A3 miss; if the heavy run lands over the bar, whether to relax the bar is his call, not the engineer's.
