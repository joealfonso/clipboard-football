# Art-director review: the built pixel players, P8B29 and P8B33

Reviewed 2026-12-14 against DESIGN.md and docs/specs/m2-8bit-players.md, from the stills listed in p8b29/index.md (commit ff07044; the lead's branch is at fb59ede). I judged them at gameplay size: phone stills at 1:1 and in the 2x field crops, desktop stills at true size, and the harness sheets next to them.

## Verdict

**REVISE, one build fix.** The held ball hides the helmet (ruling 1). Everything else is ACCEPT, a spec clarification, or out of scope, as ruled below.

| Gate | Verdict |
|---|---|
| P8B33, the built grids | ACCEPT. The harness sheets at phone scale and ratio 1 match the accepted bold-final grids in every build, facing and pose, including set E and W, which play never reaches. |
| P8B29, figures, kit and builds | ACCEPT on the stills, except the held ball (1). |
| P8B29, the three naming tests (facing of 8, team of 6 in grayscale, build sort of 9) | Not run yet. They need someone who hasn't seen the grids, which is Joseph's phone look. They gate the merge, not this review. |
| `PANTS_FOLLOW_MARK = true` | ACCEPT as built. It still waits on Joseph's look, as the lead noted. |

Joseph confirmed `PANTS_FOLLOW_MARK` on 2026-12-14 ("Jersey-color pants"), after seeing the built stills (Joseph 2026-12-14).

What reads well on the field:
- **The line.** The trenches read as a wall of big figures against the slim figures split wide, on every phone size.
- **The kit.** The light helmets with jersey-color stripes show on red at every size.
- **The pants.** Red's jersey-color pants keep the red figures red, so ruling 4 of the bold review works.
- **Teams.** Red against black reads apart in grayscale and in all three simulations.
- **Facing and the down figure.** Facing reads wherever the ball isn't on the helmet, and the down figure reads as a man lying down.

## Rulings

### 1. The ball over the helmet in throw and carry: BUILD FIX NOW

**The problem.**
- Rule broken: DESIGN.md Marks, Player, Facing. The facemask, stripe and jut are the facing cue, and D6 relies on them.
- The ball is drawn on the player's spot, which is the cell's center. Its outlined box is about 6.5 by 8.5 CSS px, so on a 14 px figure it covers rows 3 to 11, and that includes the bottom of the helmet and the jut.
- In facing_e_mix_390x844_dpr3 the QB's facing can't be read at all. At deep_pass_release the ball covers his shoulder and the edge of his helmet.
- The same happens on every ball carrier facing E or W. It hides the cue exactly when the eye is on him.

**The fix. Where the ball sits:**
- **Held, from the snap on:** this covers the carrier, the passer until the release, and the receiver after the catch. The ball sits on his torso below the helmet. Its center is `ballHeldDrop * figurePx` below his spot, with `ballHeldDrop = 0.23`, snapped to the device pixel.
  - At 14 px that is 3 CSS px down. The ball's top edge, outline included, lands at row 6, the chin seam, so the helmet, facemask bar, back stripe and jut always show.
  - At 16 px (the 2.625 Android) it is 4 px down, and the top still clears the helmet's last row.
  - The ball's bottom stays above the 2 px label gap under an offense player.
- **Throw:** the ball sits at the same low point at the release. The drop fades to zero over the ball's first `throwHoldMs` (240 ms) of flight, so the ball leaves the body and joins its path without a jump. The raised throwing arm and the helmet stay clear the whole time.
- **Arriving and leaving** (snap receipt, catch, fumble recovery): the drop fades in or out over `ballHeldFadeMs = 100`. A hand-off between two holders keeps the full drop.
- **Not moved:**
  - Before the snap the ball stays on the line of scrimmage at its spot (DESIGN.md: the ball sits on the line of scrimmage only).
  - On a down figure the ball stays on the spot, covering the jersey in the middle, as accepted. The down helmet sits at the end, clear of it.
- **Presentation only.** The engine's ball path is unchanged. Animation still reads the PlayResult and decides nothing.
- **Where the two values live.** They belong in the `players` block of data/ui/motion.json. If adding two keys there counts as a schema change, ask Joseph first, as CLAUDE.md requires. Until then they can be constants in field.ts carrying the DESIGN.md values.

**Text (lead 2026-12-14).**
- DESIGN.md Marks, Ball (line 416).
  - Old: "When carried it sits on the carrier's torso; there is no carrying pose."
  - New: "From the snap, while a player holds it (carried, and in the passer's hand until the release), it sits on his torso below his helmet: its center `ballHeldDrop` (0.23) times the figure's drawn size below his spot, on the device pixel, so the facemask, stripe and jut always show. After the release that drop fades to zero over `throwHoldMs`; when the ball arrives or leaves a holder otherwise, it fades over `ballHeldFadeMs` (100 ms). Before the snap, and on a down figure, it sits on the spot. There is no carrying pose (lead 2026-12-14)."
- Spec D9, Ball (line 112).
  - Old: "- **Ball:** unchanged. Always on top. When carried it sits on the figure's torso, since the anchor is the torso."
  - New: "- **Ball:** always on top. Held from the snap on, it sits on the torso below the helmet, its center `ballHeldDrop * figurePx` below the spot (DESIGN.md Marks, Ball), so it never covers the helmet, facemask, stripe or jut. After the release the drop fades to zero over `throwHoldMs`, and on other arrivals and departures over `ballHeldFadeMs`. Before the snap and on a down figure it sits on the spot (lead 2026-12-14)."
- Spec, a new acceptance line after P8B25.
  - New: "- **P8B34.** At figurePx 14 and 16, on every fixture frame after the snap where an upright figure holds the ball, the ball's outlined box lies wholly below that figure's last helmet row (P8B32's helmet window). Before the snap and on down frames the ball's center is the spot. In the first `throwHoldMs` after a release the ball's offset from its path shrinks every frame, monotonically, to zero (lead 2026-12-14)."

### 2. The ball first on the deep pass, phones: SPEC GATE STANDS, no build fix

- The ball is unchanged by this build. What changed around it is three teams' light helmets.
- In deep_pass_flight_390x844_dpr3, the ball is still the biggest small shape near it, the only brown, and it has the white outline and the dotted trail leading to it. By my eye it is found first. It is closer than with discs, because the red figures' light helmets are new small light things nearby.
- That is my eye, not the test. The pass line asks someone who hasn't seen it, which is Joseph's phone look.
- If it fails, the lever in this build's scope is the kit, not the ball:
  - Ruling 1 already moves the held ball off the helmets.
  - `PANTS_FOLLOW_MARK` already cut the light area on red, cobalt and purple.
- A change to the ball itself (its size, outline or color) is a separate ball spec, out of scope here.

### 3. Labels in piles: DESIGN.md WINS; SPEC CLARIFICATION, plus one check

- DESIGN.md Mark label, as amended (lead 2026-12-13), says a label is "never over its own figure; an unnamed label also stays off every other mark's footprint, and a named player's label always draws".
- So a named player's label, the carrier or the tackler, may sit over another figure in a pile. Spec D9 and P8B23 already say so.
- P8B29's pass line "No label covers a figure" is the stale text. In a pile, the carrier's number is the most useful label on the field, and dropping it would be the wrong fix.
- "72" in goal_line_td_pile is the carrier's. In tfl_whistle, "72" and "64" are most likely the carrier and the tackler, #14 and #5.
- **One check for engineer.** If any label sitting on a figure there belongs to an unnamed player, that is a `placeNumbers` bug against DESIGN.md, and P8B23 should already catch it. If so, it's a build fix: an unnamed label with no free spot is not drawn. Confirm which labels are named in those two frames.
- The desktop calling-board frames (sack_whistle, tfl_whistle at 1440x900) show the board's own labels, a surface this build didn't touch. Out of scope.
- **Text (lead 2026-12-14).** Spec P8B29 pass line (line 426).
  - Old: "    - No label covers a figure."
  - New: "    - No label covers its own figure, and no unnamed label covers another mark's footprint. A named player's label may sit over another figure in a pile (DESIGN.md Mark label) (lead 2026-12-14)."

### 4. Silver against lilac in grayscale: PASSES AS DESIGNED, pending the human test

- DESIGN.md's Field ring exception makes the tell the ring tone, not the fill. Silver rings dark and lilac's clash kit rings white, plus silver's darker steel helmet.
- That is what the stills show. In los_set_silver_lilac_390x844_dpr3_grayscale, silver's dark ring sinks into the turf, so those figures read as unrimmed light shapes with darker helmets, while lilac's read as white-rimmed.
- It is a real difference, but a quieter one than any other matchup. Deuteranopia reads better.
- The 6-figure grayscale team test, done by someone who hasn't seen it, decides. This build didn't change the slot colors behind it.
- If that test fails, the fix is in tokens (the clash kit's ring or fill for that matchup), a separate change for art-director. No grid or build fix.

### 5. Big linemen overlapping in the pocket: ACCEPTED BY DRAW ORDER (D8)

- The overlap comes from the players' positions, and big's 16-wide grid adds about 1 CSS px a side. That was the cost I named when Joseph picked the builds.
- Screen-y order puts the upper man behind. So the black DL's lower body sits behind the red OL's helmets, which is the 3/4 view working as intended.
- No ring clips a figure, and P8B25 pins the ring. No action.

### 6. Black figures losing their white ring on the end-zone wordmark: OUT OF SCOPE, accepted

- The wordmark is `color.line` paint, so a white ring on it is 1:1. The same is true on every yard line and number, and it was true of the disc's white ring.
- The figure still reads by its fill on the paint: black is about 15:1. A red, cobalt or purple figure keeps its dark jersey on the paint, and its light helmet edge drops to about 1.6 there.
- DESIGN.md Contrast checks, players in an end zone, already carries a figure by its ring on the flat end-zone color, which is where most of the end zone is.
- No change in this build. If Joseph's goal-line look calls it a problem, it's an end-zone paint question for art-director, not a figure question.

### 7. Ratio-1 desktop, big and mid hard to tell apart: GATE PASSES; SIZE GOES TO JOSEPH

- P8B29's ratio-1 line is "big and slim are told apart every time". In los_set_red_black_1440x900_dpr1 the four big DL and the slim corners tell apart at true size. That line passes.
- Mid confused with big is reported, not failed. I report it: at true size big and mid are close.
- On spec line 488 ("if it reads small, it comes back to art-director"): it does read small. A 14 px figure in a 23 px footprint is 61% of a mark, smaller than the one mark Joseph set on 2026-12-11.
- **My answer, for Joseph, not a build fix now:**
  - Take the whole scale nearest one mark: the largest `k` with `14k <= 1.25 * markPx * bs`, never under 1.
  - Phones and 1280x720 stay exactly as today.
  - 1440x900 at ratio 1 goes from 14 to 28 px (1.2 marks), and at ratio 2 from 21 to 28.
  - Labels would then sit 2 px off the larger of the footprint and the figure, so no label meets its own figure.
  - Big at 28 px would overflow its footprint by about 4.5 px a side, so the OL still read as a wall with about 1 px gaps.
- It changes a size Joseph set, so it is his call. If he wants it, it is a D4 change with its own spec and tests, not part of this PR.

### 8. Not reachable in this build: NOT APPLICABLE, re-gate later

- **The elite pip.** It isn't drawn (`pipCenter` has no caller, and DESIGN.md says it's not built). The pass line "the pip doesn't hide the facemask" is not applicable to this build. The placement rule (D9, P8B24) stands for when it is built, and that build gets this gate.
- **The hit ring.** It belongs to the unmerged in-game fun branch. The tackle-for-loss scene passes on the carrier ring it has. The hit ring gets gated when that branch merges.
- **Set facing E or W.** It never occurs in play. The harness sheet shows those cells, and they match the accepted grids. ACCEPT from the sheet.

## Seen in the stills, not mine, for the lead

- On the phone defensive call sheet, "Same call" and "Timeout" show a "0 DL, 0 LB, 0 DB" subtitle.
- The "Drive: 1 play, -3 yds" line is clipped under the Last play heading (tfl_whistle_390x844_dpr3).
- The Kingfishers have #82 twice on the line, which is roster data.

None of these is a figure issue.

## What's left before merge

1. The held-ball fix (ruling 1), P8B34, and a re-capture of facing_e_mix and deep_pass_release for me.
2. Engineer confirms the labels on figures in the two pile frames are named (ruling 3). If not, the `placeNumbers` fix.
3. The spec and DESIGN.md text above, marked lead 2026-12-14.
4. Joseph's phone look:
   - the three naming tests;
   - the ball-first read;
   - `PANTS_FOLLOW_MARK`;
   - the ratio-1 size question (ruling 7).

## Round 2: the held ball (a178268)

Reviewed 2026-12-14 from p8b29/r2 and the zooms in p8b29work: z_r2_held, z_r2_facing_e_mix, z_r2_qb and z_r2_1440deep.

**ACCEPT for P8B29 and P8B33.** Ruling 1 is closed.

- **Held frames** (`*_held`, release minus 150 ms, all three sizes):
  - The helmet, the facemask and the jut are clear in every frame: the red QB's gray plate and red stripe, and the black QB's white U.
  - The ball sits on the belly between the arms, as the DESIGN.md text says, and its bottom stays clear of the label pill.
  - At 1440x900 ratio 1 it covers most of the belly, which is the torso's job (no carrying pose).
  - The rule ruling 1 cited, DESIGN.md Marks Facing (D6), is now met.
- **facing_e_mix, just after the release:** the whole plate shows now, where round 1 covered it.
- **facing_w_throw, 13 to 32 ms after the release:** the ball is over the head area. That is the ball already travelling up its path, not the hold. It lasts one or two frames, with the throw pose and the facing already shown on the frames before it. P8B34 covers the hold, and I don't count this against it.
- **The sack follow-up (the hold lasting to the down) and continuous fades on short holds:** ACCEPT on the rule as described. They don't change these frames. In the next capture, include one sack frame between the hit and the down, so I can see the sacked QB still showing his helmet.

Remaining before merge: items 2 to 4 above.

## Round 3: the sacked QB under the sacker (r3)

Reviewed 2026-12-14 from p8b29/r3 and the zooms z_r3_sack, z_r3_wide and z_r3_diag.

**The held ball: ACCEPT.** It sits on the QB's torso below his helmet, and 150 ms before the hit he reads fine.

**Draw order at the hit: REVISE, build fix now.**
- Rule broken: DESIGN.md Marks, Ball. The ball "sits on the carrier's torso", so whoever the ball is drawn on reads as its holder.
- Between the hit and the down, the sacker's mark shares the QB's spot. Screen-y order (D8) draws the sacker last, so the frame shows a black helmet with the ball under it, which reads as "the black player has the ball".
- Every tackle where the tackler's mark meets the carrier's has the same fault, and so does a goal-line pile.

**The fix: the ball holder is the last figure drawn.**
- From the snap on, the player who holds the ball is blitted after every other figure, with his carrier or focus ring right after him. That includes the player lying down at the whistle.
- Everyone else keeps screen-y order.
- Draw order only matters where boxes overlap, so this has the same effect as "after every figure within one footprint of him", with no distance test and no edge cases.
- When nobody holds the ball (before the snap, in flight, a loose ball), D8 applies unchanged.
- At a catch, an interception or a recovery, the new holder moves to the top on that frame. That one-frame change marks the event, and I accept it.
- **Cost:** a figure below the holder on screen now sits behind him, against the 3/4 rule, for this one player. It is the right trade: the man with the ball is the one the eye looks for. A down holder drawn over the sacker's legs reads as "he went down at the sacker's feet". The sacker's head and shoulders still show, and his named label still draws.

**Text (lead 2026-12-14):**
- Spec D8 (line 108).
  - Old: "Players are drawn in screen-y order, the top of the screen first and the lowest last, because 3/4 figures overlap upward. Ties go by `playerId`."
  - New: "Players are drawn in screen-y order, the top of the screen first and the lowest last, because 3/4 figures overlap upward. Ties go by `playerId`. One exception: from the snap on, the player holding the ball, standing or down, is drawn after every other figure, so a tackler on his spot never covers him and the ball always sits on its holder (lead 2026-12-14)."
- Spec P8B8 (line 355).
  - Old: "- **P8B8.** Players are blitted in ascending screen y, ties by `playerId`. Each player's carrier or focus ring and elite pip come after his own blit and before the next player's."
  - New: "- **P8B8.** Players are blitted in ascending screen y, ties by `playerId`, except that on every frame after the snap with a ball holder, his blit is the last figure blit (lead 2026-12-14). Each player's carrier or focus ring and elite pip come after his own blit and before the next player's."
- DESIGN.md Paint order (line 374).
  - Old: "players (pixel figures, the top of the screen first, each with its carrier ring and elite pip)"
  - New: "players (pixel figures, the top of the screen first and the ball's holder last, each with its carrier ring and elite pip; lead 2026-12-14)"

**Test idea (P8B8).**
- On a recording context, over the sack, tackle-for-loss, goal-line-pile, completion and interception fixtures, check at every frame:
  - after the snap with a holder, the last `drawImage` from a figure atlas is the holder's;
  - before the snap and while the ball is in flight, the blits are in ascending screen y.
- At the sack fixture's hit frame, read back the pixel at the center of the QB's helmet window. It must be the QB's trim, not the sacker's.

Then re-capture the sack between the hit and the down, and one tackle-for-loss frame at contact, for me.

## Round 4: holder last (ed14d5e), coinciding marks

Reviewed 2026-12-14 from p8b29/r4 and the zooms z_r4_sack_held, z_r4_tfl_wide and z_r4_handoff.

**Holder last: ACCEPT.** The holder's helmet is on top in every frame and the ball sits under his facemask. The goal-line pile reads better than in round 1. Round 3 is fixed.

**Coinciding marks: REVISE, one display-only rule in this build.**
- Rule broken: DESIGN.md Marks, Player. Every player on the field is a figure.
- When the tackler's mark lands on the holder's exact spot (the sack from the hit to the down, the tackle-for-loss pile at the down minus 100 ms), no draw order can show both. The tackler simply vanishes for 100 to 300 ms, at the moment of the tackle, and then reappears. That reads as a glitch on most tackles.
- Before round 3 the carrier vanished instead, which was worse, so holder last stays.
- The hit ring from the fun branch will mark the contact, but it won't bring back the missing man.

**The fix: contact distance, drawn only.**
- From the snap on, no other figure is drawn closer than `c = markPx / 2` to the ball holder.
- If a figure's spot is within `c` of the holder's spot, it is drawn at `holder + u * c`. Here `u` is the unit vector from the holder to that figure's spot.
- When the two spots are under 1 CSS px apart, `u` is frozen to its value at the last sampled time (every `facingStepMs`, as `poseTrack` does) when they were at least `c` apart. If there is no such time, `u` points straight up the screen.
- At 14 px the tackler then stands half beside and half behind the carrier, wrapped up and visible. The holder is still drawn last, on top.
- **It is continuous.** At distance `c` the drawn and true positions agree, so a tackler converging on the carrier stops at contact distance instead of disappearing.
- **The holder never moves.** He, the ball and the carrier ring stay on his true spot, so the spot of the ball is never misdrawn.
- **When the holder changes** (a hand-off, a catch, an interception), each figure's push eases between its old and new value over `ballHeldFadeMs` (100 ms), so nothing jumps.
  - In the hand-off, the QB and RB sit `c` apart, and the order swap at the exchange is between two half-overlapping figures of one team. I accept that swap.
- **Labels, rings and the pip** use the drawn position, so a label stays with its figure.
- **Presentation only.** The timeline, the engine and every key stay as they are. Animation still decides nothing.
- Pairs that don't involve the holder are not spread. Linemen in the pocket keep D8 overlap, as accepted in ruling 5.

**Text (lead 2026-12-14):**
- DESIGN.md Marks, Player (line 407).
  - Old: "The cell's center is the player's spot (his torso)."
  - New: "The cell's center is the player's spot (his torso). One exception: from the snap on, no other figure is drawn closer to the ball holder than half a mark; a man on the holder's spot is drawn half a mark off it, on the side he came from, so the tackler shows beside the carrier, who stays on his spot and on top (lead 2026-12-14)."
- Spec D8, after the holder exception added in round 3.
  - New: "Contact distance: from the snap on, a figure whose spot is within `markPx / 2` of the ball holder's is drawn at the holder's spot plus `markPx / 2` along the unit vector from the holder to him. When the two are under 1 CSS px apart, that vector is the last one sampled (every `facingStepMs`) while they were at least `markPx / 2` apart, or straight up the screen if none. The holder is never moved. After a change of holder, each push eases over `ballHeldFadeMs`. His label, ring and pip use the drawn position. Display only (lead 2026-12-14)."
- Spec, new acceptance line.
  - New: "- **P8B35.** On every fixture frame after the snap with a holder: every other figure's drawn center is at least `markPx / 2 - 0.01` from the holder's; the holder's drawn center equals his timeline spot. Between frames 16 ms apart no figure's drawn center moves more than its timeline motion plus `markPx / 2 * 16 / ballHeldFadeMs`. At the sack fixture's hit frame and the tackle-for-loss fixture's down minus 100 ms frame, the pixel at the center of the tackler's helmet window reads the tackler's trim (lead 2026-12-14)."

**Hand-off order swap: ACCEPT as is.** With contact distance the two figures only half overlap, and the one-frame swap of a stripe for a bar on one team is the exchange itself.

**Catch in traffic:** not captured. The rule covers it, because the push eases in at the catch. Capture one contested catch with the re-capture.

**Then re-capture for me:**
- the sack between the hit and the down;
- the tackle-for-loss pile at the down minus 100 ms;
- the hand-off;
- one contested catch.
