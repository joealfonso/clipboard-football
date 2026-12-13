# M2: scrub the last play

Status: draft, 2026-12-05. Author: designer. Owner: Joseph.
Source, Joseph's words: "have a timeline at the bottom after each play that you can scrub back and fourth through".

Scope: a scrub bar under the calling screen's board that replays the play just run. No sim change, no timeline change, no save change. Out of scope: scrubbing any play before the last one, saving or sharing replays, replay on the play screen.

Phones (added 2026-12-06, art-director): phones have no scrub bar. The same record, `followCamera`, markers, PS9 and PS17 drive a replay mode, specced in docs/specs/m2-phone-layout.md (Decision 8, Layout, "Replay mode"; chunk 4). The track takes `touch-action: pinch-zoom` in both forms, never `none` (that spec's PH18 and "Chunk 3 rulings" R7).

## Problem

A play runs once, 1.8 to 14 s at 1x, and then the screen switches to calling. The core loop is call, watch, understand why, adjust (M2 design, Problem). Today the only way to look again is the board's whistle frame. That frame is still, and its camera keeps the line of scrimmage 70% down, so on a long gain the ball is often off the top of the board. A player who missed the moment the play turned (the break, the throw, where the pursuit came from) can't see it again.

## User

There is no `docs/research/personas/` folder. I'm using the same working user as the M2 specs: Joseph and players like him. They know football, use the keyboard first, play on a landscape laptop and call about 150 dead balls a game.

The assumption that drives the design: players want to review some plays when they choose to, and never want an extra step on the plays they don't review. That's why the bar is opt-in and costs no keystroke when you ignore it. To test it, watch in playtest whether Joseph uses the bar on more than the odd big play, and whether anything about it slows his calling (Open question 6).

## Decisions

1. **It lives on the calling screen, under the board, in Pre-snap state 1.** That is the "after each play" moment that waits for you (decision 2, turn-based). The bar is a row on the stage directly under the board, in the left column, above the legend. Reason: the play screen holds only about 400 ms after the whistle, and keeping it up for review would add a key to every dead ball. Final.
   - Rejected: holding the play screen after every whistle until a key is pressed, which costs about 150 keystrokes a game. Also rejected: a separate full-field replay overlay, which adds a screen and a key (Open question 3 covers layouts that have no board).
   - Rejected: laying the bar over the bottom of the board. That edge is the backfield, where the snap, the QB and the run start, and DESIGN.md lets nothing but the player card cover the field.
2. **It scrubs the play just run, from the set (`tl.setAt`) to the whistle frame (`tl.total`).** After each play the playhead rests on the whistle frame, so the board looks exactly as it does today until you touch the bar. Reason: the set shows both alignments, which is worth seeing. The line-up before it only shows huddles breaking. Starting the range at `total` keeps the resting frame identical to the one `restoreLast` shows. Final. Trimming the dead stretch after the whistle is Open question 5.
3. **The last play stays available after a change of possession and behind public lineups.** Today `animator.idle(…, keepLast = false)` drops the last frame after every kickoff, punt and turnover, and their punt or kick lineup replaces it at once. The animator keeps a separate replay record ({tl, scene}) from `play()` until the next `play()`. When the board's resting frame is something other than this play's whistle frame, the bar shows "rest-away" (no playhead). The first touch switches the board to the last play in that play's own frame, with a cut. Reason: Joseph asked for every play, and kicks are almost always possession changes. Rejected: a crossfade for that switch. You caused the change yourself, so a cut doesn't surprise, and the board has no crossfade path today.
4. **The camera follows the ball the way the live play did.** A new pure function, `followCamera(tl, t, visibleYards, losFromTop, panEdgeYards)` in `layout.ts`, gives the live play's rule as a function of t:
   - at or before the snap: `cameraAt(los)`;
   - after the snap: `panCamera` applied over the ball at the snap, then every 50 ms, then at `min(t, liveEnd)`. That is the same fold `jumpToEnd` uses today.
   - a respot (a `jump` in the ball's plan, such as a deep incompletion's ball going back to the line) counts as the ball moving: if the spot would leave the view, the camera pans from its value at the jump to `panCamera(camera at the jump, spot, visible yards, pan edge)` over `dur.snap` on `ease.standard`, in the timeline's t; under reduced motion it cuts to the end value. If the spot is in view, nothing changes. (Amended 2026-12-07, docs/specs/m2-phone-layout.md R16.)
   - The board uses it at its own visible length (`boardH / sB`) whenever it shows the last play, resting whistle frame included. Previews, the idle frame and public lineups keep `boardCamera`.
   - Reason: the same t always gives the same camera, whichever way you drag, and the ball is always on the board. This changes U1's state-1 camera for the whistle frame. That is on purpose, because the old camera can lose the ball. Rejected: `boardCamera` while scrubbing, because it frames your lineup and not the ball.
5. **Track markers are only facts the timeline already carries:**
   - Snap (`snapAt`).
   - Each `tl.labels` entry, named by its own text ("Interception", "Fumble", "Touchback", "Incomplete", "Field goal good", and so on). Standout is left out, because it is about a player, not a moment.
   - Each `tl.flags` time, as "Flag" in `color.signal`.
   - Whistle (`liveEnd`).

   When marks share a time, the name comes from the label text first, then Flag, then Snap or Whistle. Nothing else is marked. Handoff, throw and catch are not marked: the timeline has a `read` time but doesn't say what it was, so naming it would be the UI deciding (Open question 4). The drawn miss kind is a display guess and is never shown. Final.
6. **There's no time readout, only a name readout.** Right of the track, the name of the last marker at or before the playhead: "Before the snap", "Snap", "Fumble", "Whistle", or "Last play" when rest-away. Reason: screen time is a designed scale of the play's seconds, so a seconds figure would read as game time the engine never decided. Rejected: text under each tick, which takes about 20 px from the board and collides when two facts fall close together (for example "Incomplete" near the whistle).
7. **Controls: click, drag, a play/pause button and keys that collide with nothing.** The calling screen already uses 1 to 7, T, Esc, Backspace, Enter, Space (on Continue rows), all four arrows, D, L and M. Free and conventional: `,` and `.` step, `<` and `>` jump between markers, `R` replays or pauses. Arrows, Home, End, PageUp and PageDown drive the bar only while it has focus (the ARIA slider pattern). Rejected: J, K, L video keys, because L opens the game log. Rejected: global arrows, because they move the menu highlight.
8. **The bar is not a choice under the 7 cap.** A choice changes the game or moves you to another screen (M2 design). The bar does neither, the same as hovering the board. The legend gains "R Replay" and ", . Step" while the bar shows. Final unless the lead counts it (Open question 2).
9. **Replay runs at the speed setting, and Skip replays at 1x.** It stops at the whistle frame and never loops. Moments (banners, chips) are not replayed, because they mark the engine's change, which has already happened. The carrier trail draws while the replay runs, as it did live, and never on a still frame.
10. **The bar never sets `animating`.** The calling screen stays fully live during a scrub or a replay. A menu input that brings a preview stops the replay and hides the bar. That makes the bar look-only: it can't block or delay a call.

## Layout and look

Order of reading: the board first (it's the picture), then the playhead's place on the track, then the readout. The button is the quietest object.

```
| Last play ...                         | call sheet
| +-----------------------------------+ |
| |  board (the field)                | |
| +-----------------------------------+ |
|  8 px
| [>]  ====|=========o--------|---|  Fumble
| Arrows Move  Enter Pick  D Details  L Log  M Player cards  R Replay  , . Step
```

- **Block.** It sits 8 px under the board, as wide as the board, left edges aligned. The row is 32 px tall, or the readout's line height if that is taller. It never clips. The board's height drops by 40 px (the 8 px gap and the 32 px row) when the bar shows, so the screen never grows. It sits on the stage with no surface, border or shadow.
- **Button** (`scrub.button`): 32 by 32 px, `radius.sm`, `color.surfaceRaised` fill. The play or pause glyph is a 12 px flat SVG in `chalk`.
  - Hover: `color.select`. Pressed: `scale(0.98)` for `dur.fast`.
  - Off (reduced motion): no fill, glyph in `chalkSoft`, `aria-disabled`.
  - `aria-label`: "Replay from here (R)" or "Pause (R)".
- **Track** (`scrub.track`): 12 px right of the button. The bar is 6 px tall, `radius` 3 px, `color.track`. The part already played (from the start to the playhead) is filled `chalkSoft`, the rating bar's pairing. The pointer area is the row's full 32 px.
- **Ticks:** 2 by 14 px, centered on the track and running 4 px past it on each side, in `chalk` (17.35:1 on the stage where they stick out). A Flag tick is `color.signal`, the flag marker's own role.
- **Playhead:** a `chalk` bar 4 by 24 px, `radius` 2 px, with a 2 px `color.bg` casing, so it stays separate from the ticks and the played fill. Not a disc: off the field a chalk disc is the offense mark (DESIGN.md Principle 5). It goes 6 px wide on hover, drag and focus, at once, with no tween. It's hidden when rest-away.
- **Readout:** 12 px right of the track, `type.note` `chalk`, since a marker name is a fact (the rest-away label "Last play" stays `chalkSoft`). Its min-width is the widest name among this play's markers, measured once per play, so the track never changes length while you scrub. It is never truncated.
- **Focus:** `:focus-visible` gets a 2 px `chalk` ring offset 2 px, on the button or on the track row (`radius.sm`).
- **Tokens:** no gradient, no shadow, no new color. Every gap comes from the spacing scale, and every timing from `DUR`.

## States

| State | Bar | Status |
|---|---|---|
| First call of the game | None (no replay record) | Final |
| A resumed game before its first play | The record rebuilds from the last play's event (docs/specs/m2-phone-layout.md, Decision 12, which holds on desktop too): rest-away, as below. When it can't rebuild (an older save's kick try, or an older save whose play could have been drawn more than one way): none | Amended 2026-12-07 |
| No board (one column, text over 125%, call column under 400 px, no Canvas 2D) | None | Final; see Open question 3 |
| Board fits, but less than 180 px is left after the bar's 40 px | Board at full height, no bar | Final |
| State 1, same possession (the board shows this play's whistle frame) | Rest: playhead at the end, track filled, readout shows the whistle marker's name | Final |
| State 1, rest-away (idle frame after a possession change, or their public lineup) | Track and ticks, no fill, no playhead, readout "Last play". First touch: the board cuts to the last play | Final |
| Penalty, challenge and run-off prompts | Like state 1 (the board shows the ruled play) | Final |
| State 2 (a preview of your call) | Hidden, inside the left column's existing swap. It comes back at rest on Esc to the first screen | Final |
| Hover on the track or button | Playhead 16 px, pointer cursor; button `select` fill. Hover never changes the frame | Final |
| Dragging | Pointer captured; the board shows the frame at the pointer on the next animation frame | Final |
| Paused at t | The board holds t; hovering a mark opens his card at that frame's positions | Final |
| Replaying | Pause glyph; the board runs from the playhead at the speed setting, with the carrier trail | Final |
| Replay reached the end | Play glyph, playhead at the end, the board on the whistle frame in this play's own frame | Final |
| Player card open | Replay paused (it resumes when the card closes). Scrub keys do nothing (Q3). Pressing on the bar closes a card opened by hover | Final |
| Overlay over the game (pause, details, box score, log) | Replay stopped; position kept; the bar ignores keys while the overlay is up | Final |
| Reduced motion | Scrubbing works as stills; replay off, with its reason (see PS17); every transition 0 ms | Final; Open question 1 |
| Resize or text size change | Same t; layout recomputed; the bar may hide by the rules above | Final |
| Next snap | The bar goes with the calling screen; replay stopped; the next play replaces the record | Final |
| Auto-advance | The calling screen never renders, so there's no bar for plays in between | Final |
| Loading, data error, sim error | No board, no bar | Final |
| Permission denied | Doesn't apply | Final |

## Model output: wrong, uncertain or missing

- The frames between facts are designed motion: unnamed players' paths, how a miss is drawn, the settle after the whistle. Scrubbing invites frame-by-frame reading of them. The track names facts only (decision 5), so its words never point at a guess.
- If a scrubbed frame disagrees with the Last play text, the text wins and it's a bug. D, then Copy details, gives the seed and event, as today.
- On a challenge prompt the replay is not evidence the engine weighs: the review rules on its own close-call data. Assumption to test in playtest: watch for "the replay showed him down" complaints. If they come up, add a line on the challenge prompt saying the replay is a diagram.
- With no replay record there's no bar. Nothing is drawn in its place.

## Acceptance criteria

- **PS1 Record.** `Animator.play(tl, scene, …)` keeps {tl, scene} as the replay record until the next `play()`.
  - `idle()` (with either `keepLast`), `still()`, `restoreLast()` and `replayMoment()` don't clear or change it.
  - Scrubbing and replay never change `last`. After any scrub, `restoreLast` and `replayMoment` give the same frame, t and camera they gave before it.
- **PS2 Visibility.** The bar shows if and only if all of these hold:
  - the game's calling screen is up (`!animating && !autoAdvancing`, the top of the stack is `game`);
  - the board is shown;
  - `callingState2` is false;
  - a record exists with `total > setAt`;
  - the board is at least 180 px tall after taking off the bar's 40 px.

  It never shows on the play screen or in menu mode.
- **PS3 Layout.** The block matches "Layout and look". The board's height is reduced by the block's height. CB5 holds with the bar: `scrollHeight` is unchanged for every call screen at 1280x720 and 1440x900 at 100% and 125% text.
- **PS4 Mapping.** Track x maps linearly to `t` in `[setAt, total]`, clamped at both ends. Ticks sit at their times on the same map.
- **PS5 Rest.** In state 1 with the same possession, right after a play the playhead is at `total`. The board's frame (marks, ball, paths, labels) equals today's whistle frame. Only the camera differs, as PS7 sets out.
- **PS6 Rest-away.** After a possession change, or under a public lineup, the board shows exactly the frame it shows today. The first input switches the board to the record with a cut:
  - a click goes to the clicked t;
  - a drag goes to the pointer's t;
  - `,`, `.`, `<`, `>`, Home or End goes to `total` on the first press;
  - `R` replays from `setAt`.
  - Esc or Backspace returns the exact resting frame when the bar has focus (PS12). With focus on the menu they keep their menu meaning (settled 2026-12-05): on the first screen Esc opens the pause menu and the scrub is kept; a state 2 input or the next snap ends it.

  Esc, Backspace or a state 2 input goes back to exactly the resting frame.
- **PS7 Camera.**
  - `followCamera` is pure and returns `cameraAt(los, …)` for `t <= snapAt`.
  - After the snap it equals the 50 ms `panCamera` fold to `min(t, liveEnd)`, and it is constant after the respot's pan ends, or after `liveEnd` when there is none (amended 2026-12-07, R16).
  - Reaching a t by scrubbing forward and by scrubbing back gives the same camera.
  - With the play screen's visible yards, `followCamera(tl, total)` equals the camera `jumpToEnd` sets.
  - The board uses it with `boardH / sB` whenever it shows the record. In a fixture set (long pass, run, sack, interception return, punt, kickoff, field goal, extra point, kneel, and a deep incompletion that falls more than 45 yards past the line, added 2026-12-07), the ball stays inside the board at every 25 ms t from `snapAt` to `total`, except inside a respot's pan (from the jump to the jump plus `dur.snap`), when the drawn ball is already at the spot and the camera is still easing to it (amended 2026-12-07).
- **PS8 Frame fidelity.** A frame at t is drawn with the same `drawFrame` options as the board's whistle frame. There are no moment banners or chips, and no carrier trail on a still. The same t gives identical pixels whether you reach it by click, drag, key or by pausing a replay.
- **PS9 No side effects.** Scrubbing and replay never:
  - call `onClock`, `onSnap` or `onMoment`;
  - change the bug, the situation line, the drive tracker, the Last play text, the live region or the save;
  - send anything to the worker;
  - set `animating` or `autoAdvancing`.

  Every menu key and pick works during a replay.
- **PS10 Pointer.** A click on the track sets the playhead and the frame. A drag uses pointer capture and redraws once per animation frame, coalesced. Releasing leaves it paused at that t. A drag that starts during a replay pauses it. After pointer use, focus goes back to the selected row, so Space and Enter keep their menu meaning.
- **PS11 Global keys.** These apply while the bar shows, with no overlay and no player card open:
  - `,` and `.` move 100 ms (key repeat allowed);
  - `<` and `>` jump to the previous or next marker (read by `e.key`);
  - `R` replays or pauses (repeats ignored).

  None of them moves the highlight or sets `previewArmed`. With no bar they do nothing.
- **PS12 Focused bar.**
  - The track is `role="slider"`, `aria-label="Last play replay"`, min 0, max `total - setAt`, `aria-valuenow = t - setAt`, and `aria-valuetext` "{readout}, {n}% through the play".
  - Left and Down step −100 ms; Right and Up step +100 ms. PageDown and PageUp move ±1000 ms. Home and End go to the start and the end. Space and Enter replay or pause. Esc or Backspace ends scrubbing (back to the resting frame and the resting playhead) and moves focus to the selected row, without opening the pause menu or going back a menu.
  - While focus is in the bar, arrows never reach the menu. On the focused button, Space and Enter toggle, and Esc does the same as on the track. Esc during a drag only ends the drag.
  - In the tab order, the button and then the track come after the Last play text and before the call sheet.
  - `render()` never takes focus from the bar while it has it.
- **PS13 Replay.**
  - It starts from the playhead, or from `setAt` if the playhead is at `total`.
  - It runs at the speed setting (Skip runs at 1x), timed by `requestAnimationFrame` like `play()`, with the carrier trail.
  - It ends paused at `total`.
  - It honors `pause()` and `resume()` from a player card.
  - It stops at once on a state 2 input, when an overlay opens, when the bar hides, or at the snap.
- **PS14 Markers.**
  - Computed once per record, as decision 5 sets out.
  - Every readout name is one of: "Before the snap", "Snap", "Whistle", "Flag", "Last play", or the text of a `tl.labels` entry.
  - There are no markers for `read`, `miss` or anything not listed.
- **PS15 Look.** As "Layout and look". No gradient and no shadow (the `under-the-lights` gradient test passes). Readout width is stable while scrubbing. Contrast on the stage: readout and ticks `chalk` 17.35, Flag tick `signal` about 12.8, play glyph `chalk` on `surfaceRaised` about 15.3 (13.66 on hover), off glyph `chalkSoft` 9.09.
- **PS16 Player cards.**
  - While scrubbed, paused or replaying, hovering a board mark opens his card using the shown frame's positions, and M cycles the shown frame's board marks.
  - Opening a card pauses a replay, and closing it resumes.
  - Pressing on the bar closes a card opened by hover.
- **PS17 Reduced motion.** Click, drag and keys show still frames. The button is off, and `R` or a click on it puts "Replay is off with reduced motion. Step with , and ." in the status line. Every bar transition is 0 ms.
- **PS18 Legend.** While the bar shows, the legend adds "R Replay" and ", . Step" after "M Player cards". These go away when the bar does.
- **PS19 Perf.** Record the per-step draw time of a drag at 1280x720 in docs/PERF.md. The target is one frame at 60 Hz. I set no other number.
- **PS20 Tests.** Add `packages/app/test/play-scrubber.spec.test.ts`:
  - PS1, PS2, PS4 to PS9, PS11 to PS14, PS16 and PS17 in jsdom and pure;
  - `followCamera` direction-independence and the PS7 fixture sweep.

  Extend `calling-board.spec.test.ts` CB5 for PS3.

## Docs to follow

- DESIGN.md (art-director): add the scrub bar to Layout, Calling screen, and to the legend. Principle 9 says "nothing moves while you read a menu", so it needs an exception for a replay you start yourself, which stops at the whistle.
- docs/ASSETS.md: a row for the code-drawn play/pause SVG glyph, as for `hud.sideGlyph`.
- docs/specs/m2-calling-screen-pass.md U1: the state-1 camera for the whistle frame is now `followCamera` (decision 4).

## Open questions (recommended default in bold)

Settled 2026-12-05 for this build: the defaults below, except 6 (no counter). The Look follows DESIGN.md's art-director pass of the same day (playhead bar, readout in `chalk`, no playhead tween).

1. **Should Replay work under reduced motion? Default: no.** The button stays visible but off, with the reason, and stepping works. The setting promises final frames only, but a replay you start yourself is arguably fine. Joseph's call.
2. **Does the lead count the bar as a choice under the 7 cap? Default: no** (decision 8). If it does count, Defense Package goes to 8. The fallback would be keys only, with no button.
3. **What about layouts with no board (1024x600 in state 1, text over 125%, one column)? Default: no scrubbing there for now.** The alternative is a `R` key that opens the full play-screen field for review. That is a new screen state.
   Answered 2026-12-05 (Joseph, docs/specs/m2-phone-layout.md, Open question 4): yes. Desktop layouts with no board get the phone's replay mode, as a small follow-up after that spec's chunk 4.
4. **Named beats on the track (handoff, throw, catch, kick, landing)? Default: not in this pass, but worth a follow-up.** `timeline()` would export its fact anchors with their kind. That is pure UI data with no sim change, and the most useful marker a coach could get.
5. **Where should the track end? Default: at `total`.** That is exact parity with today's whistle frame. The cost is up to about 0.8 s of near-still track after a score.
6. **Count engagements per game in the local playtest log?** Settled 2026-12-05: no. Not asked for, and it would change the log's shape.
7. **Should a scrubbed position survive a preview round trip (arrow into the cards, Esc back)? Default: no, back to the whistle frame.** Predictable, and it matches `restoreLast`.
