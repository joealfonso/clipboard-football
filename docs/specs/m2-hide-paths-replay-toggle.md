# M2: hide the drawn paths, with a Paths toggle in replay

Status: draft, 2026-12-14. Author: designer. Owner: Joseph.
Source, Joseph's words: "remove the trail the players leave when moving. we need to clean up the interface". Asked which trail, he answered: "get rid of the drawn paths, but have an option for it to be turn on when replaying on the slider".

Scope: the solid path each mark draws behind it from the snap (routes, blocks, drops, with arrowhead, block tick or dot end caps) leaves the field by default. A Paths toggle brings it back in replay only: on the desktop scrub bar and in phone replay mode. No sim change, no timeline change, no save change.

Unchanged, on purpose: the carrier trail (`fx.carrierTrail`), the kick trails (calling screen pass Q4), the pre-snap preview art of your call (faint routes, zones, tethers, depth bands that fade at the snap, and the board's full-strength preview), the ball's dotted flight (`path.ball`, Open question 1) and the main menu loop (`splash.ts`, Open question 3).

## Problem

After the snap, every one of 22 marks draws a solid line behind it, and at the whistle all 22 stay drawn until the next snap. The result is a tangle of lines over the spot where the play ended. The eye has to dig the ball and the carrier out of it, and the ball and the carrier carry the play's story. Joseph wants the field cleaner. He still wants the paths when he studies a play, and studying a play happens on the replay slider.

## User

There is no `docs/research/personas/` folder. The working user is the same as in the M2 specs: Joseph and players like him. They know football, they call about 150 dead balls a game, and they play on a laptop or on a phone (phone is first-class).

The assumption behind the decision: most plays are watched once for the result, and only a few get studied in replay. So the default should serve watching, and studying should cost one press. To test it: in playtest, see whether Joseph turns Paths on, and whether he then leaves it on for every play. If he leaves it on for good, the default is wrong, or the rest-frame rule is (Open question 2).

## Decisions

1. **Drawn paths are off everywhere a play is watched.** That covers the live play, the whistle hold, Skip and the reduced-motion final frame on the play screen. It also covers the board on the calling screen whenever the replay control isn't next to it. At the snap the preview art fades out over `dur.base` as today. After that the field shows marks, the ball, the ball's flight, the carrier trail and kick trails. Final.
   - Rejected: drawing the paths fainter (for example 40%). Twenty-two faint lines are still a tangle, and Joseph said get rid of them.
   - Rejected: showing only the named players' paths. That isn't what he asked for, and it adds a rule.
2. **One rule for where paths can show: the control and its effect are on screen together.** Paths draw when Paths is on and the frame is the replay record, and either the desktop scrub bar is showing or phone replay mode is open. A switch never changes a picture its control isn't next to. Final.
   - Desktop: the board shows the record at rest (the whistle frame, with the playhead at the end of the slider), scrubbed, paused or replaying. Paths draw in every one of those states. The reason rest counts: if you pressed the toggle at rest and nothing changed until you dragged, the toggle would look broken (Open question 2 has the alternative).
   - Phone: only in replay mode. The phone's calling screen has no slider, so its board never draws paths. Leaving replay mode (Done or system back) turns paths off on the first frame of the return, because the control leaves on that frame.
3. **The control is a text toggle, "Paths", the same component in both forms.** It's a button with `aria-pressed`. Rejected: a glyph-only route icon. It's ambiguous next to the transport glyphs, it would need a new art row, and a word is clearer at the same size. Final.
4. **Where it lives.** Final for desktop. Phone is final unless the playtest shows a reach problem.
   - Desktop: at the right end of the scrub bar row, 12 px after the readout. Its reason: the play button, track and readout are the transport, and the toggle is a view option. Ending the row with a view option is the convention in video players, and it keeps the button against its own track. Rejected: between the button and the track, which splits the transport.
   - Phone: in replay mode's strip line, before Done, 6 px apart, with Done pinned at the right end. This is the calling strip's own pattern ("Last play" before "Menu"). Its reasons: it adds no height, so the field keeps every pixel, and the five-button row stays exactly as built. Rejected: a sixth button in the row. Six 44 px buttons with five 12 px gaps make 324 px, and the row has 296 px at 320 wide. Rejected: the right end of the readout line. That line would have to grow to 44 px, and those 24 px would come out of the field. The cost of the strip: it's a top-of-screen target in stacked mode. It's set and forget (decision 6), so you press it rarely. Done already sits there, and P works with a keyboard.
5. **Key: P.** No game screen uses P today. Only the trade screen and the draft room use it, and those never show the bar or replay mode. P works while the bar shows (the same conditions as PS11: no overlay, no player card) and in phone replay mode. Repeats are ignored. It never moves the highlight or arms a preview. P does nothing anywhere else in a game. Rejected: S (speed during a play) and T (timeout). The cost: some players expect P to pause, but here Esc pauses. A wrong P press is harmless, visible and undone by pressing it again. Final.
6. **Default off. The choice persists in this browser, not in the save and not in Settings.** It's stored in localStorage under its own key, `clipboard-football.replayPaths` ("1" when on, absent when off), next to the settings the way the touch hint is. Final.
   - Rejected: a Settings row. Settings already has seven choices (six rows and Back), so an eighth would break the cap. The row would also be two screens away from the moment you want it.
   - Rejected: per save. That's a save schema change (ask first), and a view preference isn't game state.
   - Rejected: resetting each play. A player who studies plays would pay a press on every replay.
   - With blocked storage the toggle works for the page and says nothing. Settings already warns that nothing is stored.
7. **Paths when on look exactly as they do today.** Same code, same look: draw-on behind each mark from the snap, cut back to the mark's edge, solid, with the arrowhead, block tick or dot once the path has ended, and full at the whistle. A still frame at t draws each path up to t. The paint order is unchanged: kick trails under paths, then the ball's flight, then the carrier trail. No new look to design or test.
8. **Not a choice under the 7 cap.** Like the bar (scrubber decision 8), it changes nothing in the game and moves you nowhere. Final.
9. **Controls lists the replay keys.** Four rows close Controls' key table, in this order: "R" Replay the last play; R again pauses it. ", ." Step the replay back or forward. "< >" Jump the replay to the previous or next marker. "P" Paths: draw each player's path in the replay, on or off. They join the existing table, in its style (mono key, plain text), not a new group, so the touch-mode form keeps its two groups (Touch, then Keys) and every other form keeps one table. Rows of text, not choices: the 7 cap doesn't count them, as it never counted the keys above them. Its reason: the legend shows "P Paths" only while the bar shows, and phones have no legend, so without this a keyboard player on a phone never learns P. Final (Joseph, 2026-12-14, Open question 4).

## Reading order

Desktop: the board first (the picture), then the playhead, then the readout, and the toggle last. It is the quietest object at rest and the loudest when on. That's on purpose: when it's on, the board looks different from every other frame, and the lit toggle says why.

Phone replay mode: the field, then the track and buttons under the thumb. The strip is read once on the way in.

## Look

- **Shape:** `radius.sm`, padding 0 12 px. Label "Paths" in Inter 600 15 px (`type.note` at 600). The width is fixed by the label, which never changes, so the desktop track never changes length.
- **Height:** desktop 32 px, the row's height (taller only when the label's line is). Phone: the same 32 px visual, centered in a 44 px tall target, at the strip's text cap (125%).
- **Off:** `color.surfaceRaised` fill, label `chalk`. That's the scrub button's rest look, about 15.3 to 1 over the stage.
- **On:** `color.chalk` fill, label `color.bg`, about 17.35 to 1. On and off differ by a large step in lightness, not by hue, so the state reads in grayscale and for color-blind players.
- **Hover** (mouse only, `@media (hover: hover)`): off goes to `color.select`; on doesn't change.
- **Pressed:** `scale(0.98)` for `dur.fast`.
- **Focus:** `:focus-visible` gets the scrub bar's 2 px `chalk` ring, offset 2 px.
- **Reduced motion:** the state changes in one frame.
- Not gold: gold is the cursor and nothing else. No gradient, no shadow, no glow, no new token.
- **Accessibility:** a `<button type="button" aria-pressed="true|false">Paths</button>`. Its name is its visible word. Desktop adds `aria-keyshortcuts="P"`.
- **Tab order:** desktop, after the track (button, track, Paths). Phone, before Done.
- **After a pointer press on desktop,** focus goes back to the selected row (PS10), so Space and Enter keep their menu meaning.
- **P on desktop** puts "Replay paths: on" or "Replay paths: off" in the status line, as S does for speed. A screen reader user with focus elsewhere hears the change that way. On a phone the toggle's `aria-pressed` carries it, and the readout line stays for markers.
- **Legend (desktop):** while the bar shows, it adds "P Paths" after ", . Step", and drops it with the others.
- **Phone strip fit:** the first fit step is the title, which reads "Replay" in place of "Replay: last play". After that the strip's existing steps run. Paths and Done never hide and are never cut.
- **TOUCH_CONTROLS "Replay" row** becomes: "Play, step or jump with the buttons; drag or tap the bar; Paths at the top draws each player's path".

```
desktop  | [>]  ====|=====o------|---|  Fumble   [ Paths ] |
phone    | Replay: last play          [ Paths ]  Done     |
```

## States

| State | Paths drawn | Toggle | Status |
|---|---|---|---|
| Live play, whistle hold, Skip, reduced-motion final frame (play screen) | No | None on screen | Final |
| Pre-snap set phase, any screen | No (preview art as today) | As the screen has it | Final |
| Desktop board at rest on the record, scrubbed, paused or replaying | Only if on, up to the shown t | Shown, at the bar's right end | Final; Open question 2 |
| Desktop rest-away (lineup or idle frame) | No | Shown and live. The first press also cuts the board to the record at `total`, as PS6's first input does | Final |
| Desktop state 2 (preview of your call) | No | Hidden with the bar | Final |
| No record (first play) or no bar (no board, text over 125%, under 180 px) | No | None | Final |
| Phone calling screen | No | None (no slider) | Final |
| Phone replay mode | Only if on | In the strip, before Done | Final; reach to check in playtest |
| Reduced motion, bar or replay mode | Only if on, on stills | Works as usual | Final |
| Player card or overlay open | As the frame under it | P ignored, as the bar's keys are; the state is kept | Final |
| Storage blocked | As toggled, for this page | Works | Final |
| Loading, data error, sim error | No board | None | Final |
| Permission denied | Doesn't apply | | Final |
| Main menu loop | As today (draws paths) | None | Open question 3 |

## Model output: wrong or uncertain

Unnamed players' paths are designed motion, not engine facts: each one ends at the read, not at anything the engine decided (marks.ts `pathPrimitives`). Hiding them by default means the frame you watch shows fewer guesses as if they were facts. With Paths on, a replay shows them exactly as today. If a path disagrees with the Last play text, the text wins and it's a bug. D, then Copy details, gives the seed and the event, as today.

## Acceptance criteria

Pure first. Fixtures: the existing pass, run and kickoff timelines in the test suite.

1. `pathPrimitives(tl, t, edgeYards, fadeMs = 0, drawn = true)` gains a fifth parameter. With `drawn` omitted or `true` it returns exactly what it returns today, for every t, so every existing caller and test is unchanged.
2. With `drawn = false`, at every 25 ms t from `setAt` to `total`, the result has no primitive with `faint === false && trail !== true`. Its faint (preview) primitives and its trail primitives each deep-equal those from `drawn = true` at the same t.
3. `FrameOpts` gains `readonly paths?: boolean`, and `drawFrame` passes `o.paths === true` as `drawn`. Absent or false: at `tl.total` on a non-kick play, the recording canvas shows no stroke at `PATH.offense` or `PATH.defense` widths and no end dot. True: the recorded operations equal those of today's `drawFrame` at that t.
4. Carrier trail unchanged: with `live: { speed: 1 }` at a mid-play t, the carrier trail's operations are identical with `paths` absent and with `paths: true` (the existing field-paint carrier trail test passes unchanged).
5. Kick trails unchanged: `kick-trails.spec.test.ts` passes unchanged. On a kickoff at a mid-play t, the bucketed trail strokes are identical with `paths` absent and with `paths: true`.
6. Preview art unchanged: before the snap, `drawFrame`'s operations are identical with `paths` absent and with `paths: true`. Through the `dur.base` fade after the snap, the faint preview strokes with `paths` absent are a subset of those with `paths: true` (paths start drawing at the snap, so the frames differ there by the drawn paths only). The ball's dotted flight is identical in both.
7. Existing tests that assert drawn paths through `drawFrame` pass `paths: true` and keep every assertion. No assertion is deleted or loosened, and the PR lists each test changed this way.
8. Play screen: the animator never draws with `paths: true` while a play runs, through the whistle hold, on Skip, or on the reduced-motion final frame, whatever the toggle says.
9. Desktop board: `drawBoard` passes `paths: true` if and only if the toggle is on, the bar shows (PS2), and the board's frame is the replay record (`f.tl === rec.tl`). Checked at rest, scrubbed, paused, replaying and reduced-motion stills (all true when on). Checked on a preview, a lineup and rest-away (all false).
10. Phone: `paths: true` only while replay mode is open with the toggle on. The calling screen board is false in stacked and short. On Done or system back it is false from the first frame of the return.
11. Toggle DOM, desktop: a `button.scrub-paths` is the last child of `.scrub`, with text "Paths", `type="button"`, `aria-pressed` matching the state, and `aria-keyshortcuts="P"`. It shows and hides with the bar. Phone: the same button in `.replay-strip .strip-btns`, before Done.
12. P key: it toggles while the bar shows (PS11's conditions) and in replay mode. Repeats are ignored. It doesn't move the highlight or set `previewArmed`. With the bar hidden, an overlay open or a player card open, P does nothing. The trade screen's and draft room's P keep their meanings. On desktop the status line reads "Replay paths: on" or "Replay paths: off".
13. Rest-away: the first press of the toggle (click or P) switches the board to the record at `total` with a cut (PS6), and flips the state.
14. Persistence: the default is off when the key is absent. Toggling writes `clipboard-football.replayPaths`, and a reload keeps it. With storage blocked it works for the page and throws nothing. The save is byte-identical. `settingsScreen` still has six rows plus Back.
15. Look: as in "Look". Off on `surfaceRaised` with `chalk` label, on with `chalk` fill and `color.bg` label. 32 px tall on desktop. A 44 by 44 px minimum target on the phone. No gradient (the gradient test passes), no shadow.
16. Layout: CB5 and PS3 hold. `scrollHeight` is unchanged on every call screen at 1280x720 and 1440x900 at 100% and 125% text, with the legend's extra "P Paths". The track's length doesn't change when the toggle flips.
17. Phone strip: at 320, 390 and 656 wide, at 100% and 125% text, the title, Paths and Done fit on one line. The title shortens to "Replay" before anything else gives. Paths and Done are never hidden or cut, and Done stays at the right end.
18. Splash: the main menu loop's tests pass unchanged (it calls `drawPaths` directly, not `pathPrimitives`).
19. Controls (decision 9): the key table's last four rows are R, ", .", "< >" and P, in that order, with P's text starting "Paths:". The touch-mode phone form still reads Touch, its table, Keys, the key table; keyboard and desktop still show one table. No row text has an em dash.

## Fun check

Yes. At the whistle you see where the ball is and who has it, not a tangle of lines, so the result lands faster. The film-room player still gets every route with one press, on a slider he's already using.

## Docs to follow (art-director, after Joseph approves)

- docs/specs/m2-play-scrubber.md: PS5's "(marks, ball, paths, labels) equals today's whistle frame" gains "with paths only when Paths is on (docs/specs/m2-hide-paths-replay-toggle.md)". PS18 gains "P Paths".
- docs/specs/m2-phone-layout.md, Replay mode: the strip line gains Paths, as in the DESIGN.md delta below.
- docs/ASSETS.md: no row. The toggle is text only.

### DESIGN.md delta (before, then after)

1. Field, paint order (line ~312).
   - Before: "pre-snap art, trail, paths, marks (each with its carrier ring and elite pip), ball, labels and tags, chips and banners."
   - After: "pre-snap art, kick trails, paths (only in a replay with Paths on), the ball's flight, carrier trail, marks (each with its carrier ring and elite pip), ball, labels and tags, chips and banners."
   - The carrier trail now sits where Marks already puts it ("Drawn above paths") and where `drawFrame` draws it.
2. Marks, Paths, the Draw-on bullet (line ~357).
   - Before: "- Draw-on: at the snap the preview fades out over `dur.base`, and each path then draws on behind its mark as the mark runs. The drawn length is the mark's progress along it, so a path never runs ahead of its player. After the whistle every path is drawn in full and stays until the next snap. Reduced motion and Skip: full paths, final frame."
   - After: "- When paths show: only in a replay with Paths on (`scrub.paths`; Layout, Calling screen, scrub bar, and Phones, Replay mode). The live play, the whistle hold, Skip and reduced motion draw none. At the snap the preview fades out over `dur.base`, and the field keeps the marks, the ball, its flight, the carrier trail and kick trails. Job: the eye goes to the ball and the carrier, not to 22 lines. In a replay with Paths on, each path draws on behind its mark from the snap. The drawn length is the mark's progress along it, so a path never runs ahead of its player. At the whistle every path is drawn in full with its end cap. A still frame draws each path up to its t."
3. Layout, Calling screen, scrub bar (line ~428).
   - Before: "the scrub bar (`scrub.button`, `scrub.track`; docs/specs/m2-play-scrubber.md)"
   - After: "the scrub bar (`scrub.button`, `scrub.track`, `scrub.paths`; docs/specs/m2-play-scrubber.md, docs/specs/m2-hide-paths-replay-toggle.md)"
   - After the Readout bullet (line ~432), add: "- Paths toggle (`scrub.paths`), 12 px on, at the row's right end: a button with `aria-pressed`, `radius.sm`, 32 px tall, padding 0 12 px, "Paths" in Inter 600 15 px. Off: `color.surfaceRaised` fill, label `chalk`, hover `color.select`. On: `color.chalk` fill, label `color.bg`. Pressed as a row is. Key P. Default off, kept in this browser (not in the save, not in Settings). On, the board draws each player's path in every frame of the last play, at rest, scrubbed or replaying (Marks, Paths). Job: the paths are there when you study a play and gone when you watch one."
4. Layout, Calling screen, Legend (line ~439).
   - Before: "adds "R Replay" and ", . Step" after "M Player cards""
   - After: "adds "R Replay", ", . Step" and "P Paths" after "M Player cards""
5. Layout, Phones, Replay mode (line ~488).
   - Before: "The strip line reads "Replay: last play" in `type.row` `chalk`, with "Done" (44 px target) at its right end."
   - After: "The strip line reads "Replay: last play" in `type.row` `chalk`, with the Paths toggle (`scrub.paths`, its desktop look in a 44 px tall target) and "Done" (44 px target) at its right end, 6 px apart, Done last. When the line is too narrow the title reads "Replay" first. Paths and Done never hide."
6. Motion, Play animation (lines ~679 to ~682).
   - Before: "- Paths draw on behind their marks and the carrier trail follows the ball (Marks)."
   - After: "- The carrier trail follows the ball (Marks). No path draws behind a mark while you watch a play; paths show only in a replay with Paths on (Marks, Paths)."
   - Before: "- After the whistle the paths stay drawn until the next snap."
   - After: "- After the whistle the marks stay where they stopped, with no paths, until the next snap."
   - In the Replay bullet, before: "with the carrier trail and no moments, and stops on the whistle frame."
   - After: "with the carrier trail, each player's path drawn on behind him when Paths is on, and no moments, and stops on the whistle frame."
   - Before: "- Reduced motion: skip to the final frame with paths drawn;"
   - After: "- Reduced motion: skip to the final frame, with no paths;"
7. Art slots (line ~753).
   - Before: "`calling.board`, `scrub.button`, `scrub.track`, `scrub.prevMarker`, `scrub.stepBack`, `scrub.stepForward`, `scrub.nextMarker` (the last four are phone replay mode's glyphs)"
   - After: "`calling.board`, `scrub.button`, `scrub.track`, `scrub.paths`, `scrub.prevMarker`, `scrub.stepBack`, `scrub.stepForward`, `scrub.nextMarker` (the last four are phone replay mode's glyphs)"

## Open questions for Joseph (recommended default in bold)

1. **The ball's dotted flight line: keep it? Default: keep.** It's the ball's path, not a player's. After an incompletion the ball goes back to the line, so it's the only mark on the field that shows where the throw went. Hiding it with the paths would take the cleanup one step further.
2. **With Paths on, show them on the board at rest (the whistle frame)? Default: yes.** The alternative is to show them only once you drag, step or replay. That would keep the resting board clean even with Paths left on, but pressing the toggle at rest would then appear to do nothing.
3. **The main menu loop still draws paths. Leave it? Default: leave it.** It isn't a game field, and its paths show the game's handwriting to a new player. The cost: the menu shows lines that a game no longer shows by default.
4. **The Controls screen listed no replay keys (R , . < >), and now P. Decided 2026-12-14, Joseph: "yes", add them in this pass.** The replay keys go at the end of Controls' key table, so a player can find P without seeing the legend (decision 9).
