# M2: the phone, as a first-class way to play

Status: approved, revision 1, 2026-12-05. Joseph approved the spec on 2026-12-05, with the recommendation on every open question and the delta's rule changes (the down moves to the strip on phones, call tiles get a resting fill, player labels cap at 125% text on phones). Owner: Joseph. Author: designer; reviewed by art-director, who applied the delta to DESIGN.md the same day (except the parts in "Waits on PR #4"). Branch: m2/phone-layout (from m2/playable at 128fb6d). Chunks 1 and 2 built; chunk 3 in build. Art-director's rulings on chunk 2's measured failures and gaps are in "Chunk 2 build rulings (2026-12-06)"; Joseph confirmed the PH11 restatement in it on 2026-12-06 (a fixed distance from the bottom, not a share of the screen). PR #4 (the scrubber) was merged into this branch by 2026-12-06 (2ba8567), and "Waits on PR #4" is applied. "Chunk 3 rulings (2026-12-06)" places the matchup strip on phones (R6) and sets the replay track's `touch-action` (R7). Joseph decided "Open question 9" at the end on 2026-12-06: on phones, replay opens only from a Replay row on the Last play sheet (Copy details, Game log, Replay, Back), the Last play line has no Replay button, Done returns to the calling screen, and with no record the row is off with the reason "No replay for this play." Decisions 7 and 8, Layout, the tables, PH16, PH23 and R9 to R10 are amended to match; chunk 4 builds it. On 2026-12-08 Joseph set a new goal: no phone or tablet in current use ever sees the too-small screen. Decision 15 (designer, 2026-12-08) meets it by laying the page out at the floor and drawing it smaller; it supersedes Decision 1's too-small bullet and Decision 4's "Below it the mode is too small" for windows at least 80% of a floor. PH27 is amended, PH35 to PH41 are new, and Open questions 10 and 11 at the end wait on Joseph.

Source, Joseph's words, after the test site on his phone showed "Make the window larger to play": "This 100% needs to not only accommodate a phone. It needs to thrive on it."

Scope: layout, input and feel for phones (about 320 to 430 CSS px wide, upright and sideways, and smaller windows drawn at a scale by Decision 15), and the rule that decides between phone and desktop layouts, for every screen the game has or has specced. No sim change, no save change, no new choice on any screen. Where this file says nothing, DESIGN.md and the screen specs stand. The DESIGN.md changes in "DESIGN.md delta" are applied (2026-12-05; the "Waits on PR #4" parts on 2026-12-06).

Final means decided here, change only with a reason. Open means waiting on Joseph, art-director, a measurement on a real phone, or the scrubber merge (PR #4). Every pixel figure for a real phone's visible height is an example, not a measurement: the browser's bars take a share I have not measured (Platform facts).

## Problem

1. The game refuses phones. `layoutFor` sets `tooSmall` under 800x536 (`MIN_WIDTH`, `MIN_HEIGHT` in `packages/app/src/ui/layout.ts`) and `#too-small` covers everything. Every phone, in either orientation, is under that.
2. Even with the gate removed, the desktop layout can't be squeezed. The calling screen's two columns need 760 px of content; the board needs 529 px; the play rail needs 300 px beside the field; the score bug needs about 476 px in one row; the 14 px mark floor was proved only at 9.44 px per yard. A 390 px phone is about 7 px per yard.
3. Input is keyboard first. Hover previews a call on the board, and many actions exist only as keys (D, L, M, S, R, the scrubber's `,` `.` `<` `>`). On touch there is no hover, no keys, no right edge for key hints, and the browser itself takes gestures (back swipe, pull to refresh, double-tap zoom).
4. A phone is interrupted. Calls, notifications and app switches happen mid-play, and iOS discards background tabs. Today nothing pauses the timeline when the tab is hidden, and a resumed game has no replay of the play you missed.

## User

There is no `docs/research/personas/` folder, so I can't point to a persona. Working user, as in every M2 spec: Joseph and players like him, who know football. New here: the same player on his own phone, often one-handed, in shorter and interrupted sittings. I have no evidence for the last part. Assumptions that carry decisions, each with its test:

- **P1. Upright and one-handed is the common phone posture for a turn-based game.** It drives the stacked layout, calling rows in the bottom of the screen, and Skip at the bottom. Test: in the phone playtest, note how Joseph holds the phone for a full game, and whether he reaches for the top of the screen. If he plays sideways most of the time, the short layout (sideways) becomes the one to polish first.
- **P2. A press-and-hold preview is found and used without a tutorial when one help line names it.** It drives Decision 5 (tap picks, hold previews). Test: ask Joseph after 20 dead balls whether he previewed a play before calling it, and how he found out. If he never found it, the help line is not enough; Open question 2 has the fallback.
- **P3. Phone sessions get interrupted mid-play.** It drives the freeze on hidden and the replay rebuild on resume. Cheap and good on desktop too, so no test gates it.
- **P4. A phone player still reads the why line.** The phone shows less text at once. Test: after a phone game, ask Joseph whether he read why plays went the way they did. If not, the state 1 fit steps (below) are hiding the why too early.
- **P5. Drawn at 80% of its size, the game still reads and still takes the tap the player meant** (added 2026-12-08). It drives Decision 15's last floor, `FIT_SCALE_MIN` 0.8. Test: PH41.

## What the viewer reads first

On a phone game screen, top to bottom, which is also the order they matter:

1. The score bug: score, clock, period. On screen the whole game, as on desktop.
2. The situation strip: down and distance, spot, your side. On the play screen the same down line stays, and the two calls sit under it, the thing you are watching.
3. The field. On a phone it is the biggest and brightest thing at every moment of a game, calling included, because it never leaves (Decision 2).
4. The call sheet at the bottom, under the thumb: what you choose next. It is read last because it answers "what now", which only matters once the eye has the situation and the picture.

The Last play line sits between the strip and the field: what just changed, read once, then ignored while you call.

## Decisions

1. **The layout is chosen by window size, never by device.** Three modes, from the window's CSS size less the safe-area insets:
   - **Desktop:** width at least 800 and height at least 536. Exactly today's layout and rules. Nothing in this spec changes it.
   - **Stacked:** not desktop, height at least width, width at least 320 and height at least 480. Phones held upright, narrow tablets upright (iPad portrait is 768 wide), narrow laptop windows.
   - **Short:** not desktop, height under width, and the short field scale (Decision 4) at least 5.75 px per yard. With the 320 px side column and no side insets that needs a width of at least 654 px and a field at least 230 px tall (40 yards at 5.75). Phones held sideways, short laptop windows. (Art-director review: the draft's 640x300 floor gave a scale of 5.50, under its own 5.75 floor, and turned away every 360-class Android held sideways.)
   - Anything smaller shows the too-small screen with new copy: "This window is too small for the field. Make it larger, or turn your phone."
     Superseded 2026-12-08 (Joseph's goal; Decision 15): a window under these floors but at least 80% of the floor for its orientation is laid out at the floor and drawn at a scale under 1, in the mode this rule gives the layout window. Only windows under 80% of a floor show the too-small screen, with the copy in Decision 15. The three modes and their floors above are unchanged, and so is every window that passes them.

   Why: a size rule is testable, covers tablets and odd laptop windows with no extra case, and can't misdetect a device. Input (touch, mouse, keys) is a separate question (Decision 6). Rejected: user-agent or `pointer: coarse` detection for layout, which breaks on touch laptops and iPads with keyboards. Rejected: a separate cut-down phone mode, which Joseph ruled out. Final.

2. **On a phone the field never leaves.** In stacked and short modes the calling screen's board and the play screen's field are one canvas at one scale. Calling and playing differ only in what sits under or beside the field: the call sheet, or the play bar. At the snap the sheet goes and the field grows into its space (stacked) or stays put (short). Why: on desktop the screen switch exists because the board is small and beside the call sheet; on a phone the field is width-bound in both screens (stacked) or the same column (short), so both screens draw it at the same px per yard and there is nothing to switch. The player keeps his eye on one picture from the call to the whistle. Scope: this holds whenever the calling screen shows the board. When it can't (stacked fit step 5, or text over 125%), the field appears at the snap by DESIGN.md's "Without the board" transition and leaves by its return, as on desktop. Rejected: porting the desktop switch (a board shown at one scale, then a separate field), which costs a rescale on a small screen and gains nothing. Final.

3. **Every screen works in both orientations. The game never rotates its content, never locks orientation and never asks you to turn the phone** (except the too-small floor). Game screens are designed upright first (stacked), because a portrait field fills a portrait phone and the thumb reaches the bottom. Sideways (short) is the desktop arrangement, field left and sheet right, at phone sizes. Menu screens reflow in either. Why: WCAG 2.2 SC 1.3.4 Orientation (AA) says content must not be restricted to one orientation unless one is essential, and the desktop plays fine in landscape windows, so portrait is not essential. Rejected: a "turn your phone upright" gate (a gate is what Joseph objected to, and it fails 1.3.4); turning the field left to right on a sideways phone (Joseph's portrait field, M2 design decision 4, is Final; the team with the ball always attacks up); CSS-rotating the page (fights the OS and the user). Final.

4. **The field keeps its rules and gets a phone floor.**
   - Stacked: the column is the full window width less side insets, edge to edge, so `s = (width - insets) / 55.3` (`COLUMN_YARDS`). Scale depends only on width, so the browser's bars growing or shrinking never rescale a mark. At 320: 5.79 px per yard. 360: 6.51. 375: 6.78. 390: 7.05. 393: 7.11. 412: 7.45. 430: 7.78. 768: 13.9.
   - Short: `s = min(fieldHeight / 50, (width - insets - sideColumn - 16) / 55.3)` with the side column at least 320 px (Layout, Short). If the height term puts `s` under 5.75 but the field is at least 230 px tall, `s` is raised to `min(5.75, widthTerm)` and the field shows `fieldHeight / s` yards, never under 40, the same guard as stacked. Why: a 360-class Android held sideways has about 280 px of field once the status and URL bars take their share (example, to measure), and the page never scrolls, so the URL bar never collapses (Decision 11). Without this, the commonest Android width can't play sideways, which breaks Decision 3.
   - Phone floor: 5.75 px per yard (`PHONE_MIN_S`). Below it the mode is too small (superseded 2026-12-08 by Decision 15: below it the page is laid out where `s` is 5.75 or more and drawn smaller, down to a scale of 0.8; the floor itself holds, in layout px). It sits above the 5.25 px per yard floor art-director approved for the main menu's field (docs/specs/m2-main-menu-booth.md, Open 4), where every fixed floor (24 px yard numbers, 28 px end zone names, 14 px marks) was shown to fit. The desktop floor stays 9.44 for desktop.
   - Marks: unchanged rule, 1.4 yards never under 14 px. Phones up to about 553 px wide are under the 10 px per yard where 1.4 yards passes 14, so they draw 14 px marks, about 2 yards wide; wider upright windows (the 673x841 foldable, `s` 12.17) draw 1.4 yards, 17.04 px there. I don't raise the floor: a CSS px on a phone is meant to look about as big as one on a laptop at their usual distances (the CSS reference pixel; check on device), and bigger marks crowd the line more.
   - Labels: unchanged at 100% (12 px tags, 14 px tall). In stacked and short modes, mark labels and on-field tags scale with `min(textScale, 1.25)`, the cap the bug already uses (`--bar-scale`), not the full text scale. Why: at 200% a two-digit label is about 38 px wide, so an eight-man goal-line front needs about 300 px of a 307 px field at 320 wide; the spacing rule can't hold. Sentence text still follows the full scale, and every name is a tap away on the mark. The spacing rule (center to center at least the wider of mark and label plus 4 px) spreads the line further at phone scale. It must be proved again at 5.75 and at 125% (PH4). If two labels collide at the set, the existing live-play rule applies at the set too on phones: the named player's label stays, the other hides, the mark never hides.
   - Visible yards: `VISIBLE_YARDS` (50) stays the desktop and short minimum. Stacked shows more than 50 on most phones, because the column is width-bound and the phone is tall: about 64 yards on the play screen at 390 wide with 660 px of visible height (example). Stacked minimum on the play screen: 40 yards, a guard for large text, not a target (the 320x480 floor gives about 47 at 100%). Why accept 40 there: no overlay sits over the phone field, which is the reason desktop keeps 50, and the camera pans as it does today.
   - Camera: unchanged. Line of scrimmage 70% of the way down at the snap, pans only when the ball nears an edge, follows `followCamera` (scrubber spec) on the board. Full width always visible. Rejected: cropping the width to zoom in (receivers split wide would leave the screen, and DESIGN.md's camera rule shows sideline to sideline always). Rejected: pinch zoom on the field (the play must read at a glance with no hand on the glass).
   Final, except the 5.75 floor and the label rule at the set, which art-director confirms on screenshots.

5. **Calling with a thumb: the call sheet docks at the bottom, rows are big tiles, a tap calls, and holding a row previews it.**
   - The sheet is the bottom of the screen in stacked mode, so every row is in the easy reach of one thumb. Hoober's field study of how people hold phones ("How Do Users Really Hold Mobile Devices?", UXmatters, 2013) is the usual source for the lower half being easiest to reach; I have not re-read it for figures, and I quote none.
   - Rows are tiles at least 48 px tall (Apple's minimum hit target is 44 by 44 pt, Material's 48 by 48 dp; Platform facts). Tiles sit two to a line (three from 600 px of the sheet's inner width, measured on the sheet itself after the safe-area insets and its padding, never a viewport width) when a row's label fits half the sheet on one line at the current text scale; otherwise the row spans the line. Order is always key order, left to right, top to bottom, so a row is always in the same place for the same menu.
   - Row notes move to one note line under the tiles, which shows the note of the row under your finger. Two kinds of note stay on the tile because they are what you choose by: an off row's reason ("Kick (4th down or last 2:00 only)") and a call spelled out ("Same call: Shotgun, Short pass"). Notes stay in the row's accessible description.
   - No card art on phone tiles: the board is the picture, as at 1024x600 on desktop today (U1's compact fallback; "two small pictures read worse than one").
   - Tap: press and lift on the same row picks it, the same path as its key (`ClickPicker`, unchanged). Hold: on press, the row takes the highlight and the board shows it at once, exactly the desktop hover preview. Slide the finger to another row and the preview follows; lift on a row you did not press, or off the sheet, and nothing is picked. No timer: the preview starts on press, not after a delay. Why: preview is what made the board worth having (U1), touch has no hover, and this adds no tap to any call. M2 decision 7 (the last key snaps, no confirm) holds.
   - The note line, at rest, teaches it once: "Hold a row to see it on the field. Lift to call it, slide off to cancel." It shows until the first hold preview, then never again (a `touchHintSeen` flag in the stored settings, default false; not the save).
   - Esc Menu leaves the sheet on first screens and becomes a "Menu" text button at the right end of the situation strip. Back rows stay in the sheet as rows, because going back is frequent and belongs under the thumb; Menu is rare, and the top of the screen keeps it away from stray taps.
   - The seven-choice cap is unchanged: no row is added or removed. Moving Esc Menu to the strip moves a choice, it does not add one. The Last play line, R (replay), Skip, Speed and tapping a mark open read-only views or are the existing play-screen keys, which the cap never counted (lead ruling, 2026-11-12, and scrubber decision 8). On a phone the Replay row is on the Last play sheet, where it counts as one of that sheet's four choices (Decision 7).
   - Keys per call are the desktop counts, as taps: Same call 1, a new run or pass 3, a kick or defense call 2.
   - Rejected: tap to preview, tap again to call (a second tap on about 150 calls a game). Rejected: swipe gestures to call plays (hidden, and a swipe is a path-based gesture WCAG 2.5.1 says needs a single-tap alternative anyway). Rejected: reversing row order so row 1 is nearest the thumb (breaks the key-order rule, and the rows people repeat, Same call and Earlier call, are already low). Rejected: a separate phone menu tree. Final, except P2's test.

6. **Input mode is separate from layout.** The last input sets it: a touch `pointerdown` sets touch mode; a key press without a modifier, or a `pointermove` whose `pointerType` is "mouse", sets keyboard and mouse mode. Legacy `mousemove` events never switch the mode, because a tap fires them too and would flip a phone back to keyboard mode after every tap. In touch mode:
   - Key hints (the chips on rows, the legend, the bar's hints) are hidden. Labels keep their alignment.
   - The resting highlight is not drawn. It draws while a finger holds a row, and comes back the moment a key moves it. Why: a gold bar resting on row 1 means "this is where Enter goes", which means nothing without a keyboard, and gold must stay the one cursor.
   - Hover does nothing. Hover styles apply only under `@media (hover: hover)`, and the JS hover paths (`mouseenter`, `pointermove` on rows and on board marks) run only for `pointerType` "mouse". Today a tap fires compatibility mouse events, which would move the highlight and arm a preview.

   A phone with a Bluetooth keyboard gets keys and hints back on the first key press. A touch laptop gets touch affordances on the first touch. Final.

7. **The Last play line, and one Last play sheet.** Stacked and short calling screens show the last play as a line, not a card: the label "Last play" alone on its label row, the result line's text, the why headline. No button sits on the line. The whole line is one target that opens the Last play sheet (so does the strip's "Last play" button when the line is hidden): the full Last play card (U2: result, calls, why, event lines, "Before that"), the drive tracker and drive line, then the Details groups (U3), then rows 1 Copy details, 2 Game log, Replay (key chip R), Back. It merges D's details sheet into the card because a phone scrolls a sheet natively and a second overlay is one more step. Choices on it: 4, under seven, and none of them changes the game; it is not a management screen, so the five-decision rule doesn't apply. Replay sits after Game log so 1 and 2 keep their keys and Replay is second nearest the thumb. With no replay record the Replay row is off with its reason, never hidden, because a row that comes and goes moves Back: "No replay for this play." (Joseph's wording), for example a resumed game whose event can't rebuild the record (Decision 12); before the first play, Copy details' reason, as built ("no play yet"). Under reduced motion the row is on and replay mode shows stills. Desktop keeps D and its separate sheet. Final (Replay row added 2026-12-06, Joseph, Open question 9; it was a "Replay" button on the line's label row, and the sheet had 3 choices).

8. **Replay on a phone is a mode, not a bar.** The desktop scrub bar sits under the board on every dead ball. On a phone it would take about 52 px of a board that is often under 250 px, on every call, for a feature used on the odd big play (scrubber assumption). So the phone's one way into replay mode by touch is the Replay row on the Last play sheet (Decision 7), reached by tapping the Last play line, or the strip's "Last play" button when the line is hidden: two taps at every size and fit step, one path to learn. R on a keyboard opens the mode from the calling screen, and picks the row while the sheet is open. The row opens replay mode: the sheet leaves in one frame, the call sheet goes, the field takes the play screen's height, the replay plays from the set, and a scrub panel sits where the sheet was (Layout, Replay mode). Done goes back to the calling screen with the resting frame, not to the Last play sheet, because the common next step after watching is a call. Why not a button on the line, as first specced: its 44 px target made the line's label row about 28 px taller on every form (by estimate), so the line and its why hid sooner on the first screen of a call, and the button went away with the line at the fit steps (Open question 9, decided by Joseph 2026-12-06). The scrubber spec's Decision 1 rejected a separate replay view on desktop because it adds a key; on a phone the trade flips, and the replay is bigger than the desktop's. Everything else in docs/specs/m2-play-scrubber.md holds: the record, `followCamera`, markers, no side effects (PS9), reduced motion. PR #4 is merged into this branch (2ba8567); chunk 4 builds it. Final.

9. **The play screen on a phone.** The strip keeps its down line, and under it sit the "This play" lines: both calls with their side glyphs, the rail's first block, in the band the Last play line used. Under the field, a play bar: two half-width 48 px buttons, "Speed 1x" (left) and "Skip" (right). Half width, so either thumb reaches Skip. A tap on a mark opens the player card and pauses, as M does. A tap on empty field does nothing. Why: tapping the field to skip collides with tapping a mark, and a skip habit must never become a call. Misfire guard: a call-sheet row ignores a press that starts within `touch.rowGuardMs` (designed 300 ms, `data/ui/motion.json`) of the calling screen appearing, in touch mode only. Why: the Skip button and the call rows share the bottom of the screen, and a third tap on Skip must not land on Timeout. Keys are not guarded. This is the one place input waits, and only for a touch that began as a skip. Final, the 300 ms is designed and tuned in playtest.

10. **Overlays on a phone are sheets from the bottom, and the player card never covers its mark.** Pause, settings, controls, box score and game log, the Last play sheet, review and notice screens open as full-width sheets (`color.overlay`, top corners `radius.lg`, `shadow.3`) under the bug, with their rows pinned at the bottom and their content scrolling above. The player card opens from the bottom, its top 16 px below the tapped mark's bottom; if that leaves under 240 px (`CARD_MIN_HEIGHT`), it opens from under the strip instead and runs down to 16 px above the mark's top. When neither side has 240 px, the taller side wins (the top side measured from under the bug; "Chunk 2 build rulings", gap 1). (Corrected 2026-12-06: it said "up to the tapped mark's top less 16 px", which read literally covers the mark; PH24 and the build had it right.) Prev and Next are buttons in the card's footer; a sideways swipe on the card pages too, except one that starts within 32 px of a screen edge, which belongs to the system's back gesture on both Android and iOS. Why: the actions stay under the thumb, and the card is read against the mark it belongs to (Q3's reason on desktop). Final.

11. **The browser's gestures can't throw a game away.**
    - System back (Android's back, iOS Safari's edge swipe, a desktop browser's Back) does what Esc does on the current screen. In game mode the app keeps one history entry and handles `popstate` as Esc. In menu mode before a game it adds no entry, so Back leaves the site as the user expects; nothing traps him.
    - **Superseded 2026-12-28** by docs/specs/m2-close-and-back.md: past the main menu, Back goes up one screen as Esc does, in menus and franchise screens too, and the app holds one entry per open screen instead of one in all. Only the main menu lets Back leave the site.
    - The page never scrolls or bounces in game mode (fixed root, `overscroll-behavior: none` on `html` and `body`), so pull to refresh can't reload mid-play. Cost, both browsers: the browser's bars collapse only when the page scrolls, so in game mode they stay at full size for the whole game. Every visible height in this spec is the bars-up height; the installed app (Open question 1) is the way to get that room back.
    - Pinch zoom of the page stays allowed: no `maximum-scale` or `user-scalable=no` in the viewport meta (WCAG 1.4.4). Double-tap zoom is off on controls (`touch-action: manipulation`).
    - No text-selection callout on rows, buttons or the canvas (`-webkit-touch-callout: none`, `user-select: none` there only). Text in sheets stays selectable.
    Final.

12. **Interruptions freeze the play and lose nothing.**
    - Tab hidden (`visibilitychange`): the timeline clock stops at its current t, and so do moment holds and the toss's auto beats. On return it carries on from that t at once. Why: nothing ran while you were away, so there is nothing to replay and nothing to wait for. Rejected: opening the pause menu on return (a tap on every interruption, and it covers the field).
    - The page discarded in the background (iOS does this): the save was already written when the step arrived, before the animation (`persist` in `app.ts`), so Continue lands on the calling screen after that play. New: on resume, the replay record for the last play is rebuilt, since `timeline()` is pure, so Replay shows the play you missed. Not all of its inputs are in the event log (the run-off a request already showed, the clock a ruled play was drawn from, a kick try's spot), so the save also stores what the UI drew the last play with: the optional `replay` field, approved by Joseph on 2026-12-07 (docs/DECISIONS.md, "Save: the last play's replay inputs (Joseph, 2026-12-07)"). With that hint the rebuild is exact, kick tries included. With no usable hint (an older save, a field that fails its schema, or a hint that names another play), each way the play could have been drawn is built (with the logged run-off and with none, and a ruled play's showing at either clock), and the record is kept only when they all give the same frames from the set on; when they differ there is no record. Without the hint a kick try gets none, because its spot is missing. A rebuild that fails gives no record, never an error screen. With no record, on a phone the Last play sheet's Replay row is off with the reason "No replay for this play." (Decision 7); desktop follows docs/specs/m2-play-scrubber.md, States ("A resumed game before its first play", amended 2026-12-07). (Amended 2026-12-07: it said the record stays empty when the stored event lacks something `timeline()` needs, "engineer confirms which".)
    - Rotation mid-play: the play keeps running on the same t; the layout recomputes; the camera is `followCamera(t)` at the new visible yards, so the ball stays in view; a banner is placed again by its rule. A finger held on a row or the scrub track is cancelled (`pointercancel`), and nothing picks.
    - Notification banners that don't hide the page change nothing.
    - No screen wake lock. Rejected: it drains the battery while a player thinks, and the save makes a screen lock harmless.
    These hold on desktop too. Final.

13. **No haptics in this pass, because there is no room for an off switch.** The Vibration API is the only way to buzz from a web page. Chrome on Android supports it and Safari on iOS, as far as I know, does not (check both: MDN's compatibility table for `Navigator.vibrate`; Chrome also requires a user gesture before a page may vibrate, check whether that blocks a buzz on a moment that follows a tap). Joseph plays on Android, so "half of phones get nothing" is no longer a reason against it (art-director review). The reason that stands: Settings is at its 7 choices, and buzzes a user can't turn off fail the accessibility baseline. If Joseph wants them, any buzz fires only where a pick lands or a moment fires (Principle 9's rule for motion), never loops, and never carries meaning on its own. Decided 2026-12-05 (Open question 3): none this pass; the phone playtest asks whether calls feel flat without a buzz.

14. **The phone bug is one row, its down moves to the strip, and team names become short codes only when they must.** At 320 to 430 px the full bug (about 476 px) can't fit. The fit steps continue past step 9 (DESIGN.md delta), in this order (art-director review): 10, the down segment leaves the bug for the situation strip, which sits flush under it on every phone game screen, play screen included, and keeps its down line there (Layout, Stacked play screen); 11, team names become `team.<id>.code`, a designed three-letter code (not a cut word); 12, timeout bars 10 by 4 px with 2 px gaps. Why this order: the strip already prints the down in larger type, so the bug's down is a duplicate on a phone, while a real nickname is worth keeping wherever it fits (at 430 wide, real names fit once the down is out, by estimate). Score, clock, period, a team name, and the down and distance are never dropped: the down is always in the strip on the calling and play screens. Replay mode replaces the strip's down with its own line, because a replay is of the play before the current down.
    - `team.<id>.code` is new data. Today `abbrev()` (`packages/app/src/ui/text.ts`) returns the nickname in caps, and the midfield name uses it, so the codes can't reuse `abbrev` without shrinking the midfield name. The codes are a new designed field in `data/teams/names.json` (a schema change, ask first) and a new slot; the pipeline's real-name check covers them too, because three-letter city codes are a real league's marks (Cinder Hill as "CIN" is Cincinnati's). Codes come from the nickname, not the place ("EMB" for the Embers), so they match the plate's usual word.
    - If the bug still overflows at 320 wide after step 12 with the widest codes, two-digit scores and the possession glyph, report the width to art-director (DESIGN.md's rule); don't add a step. My estimate puts it within about 10 px of 304, so measure it (PH25).
    Final. art-director reviewed it (with the changes above), and Joseph approved the codes and the `data/teams/names.json` schema change on 2026-12-05 (Open question 7).

15. **Under the floors, the page is laid out at the floor and drawn smaller (2026-12-08).** Joseph, 2026-12-08: the game "should work on any device", and asked whether the phone layout should also cover screens below today's floors, "Yes, cover them." The goal: no phone or tablet in current use sees the too-small screen, in either orientation, with the browser's bars showing. Today 280x653 (a Galaxy Z Fold's outer screen, upright: under 320 wide) and 640x290 (a 360-class Android sideways with its bars: `shortScale` 5.50) both get it. This decision supersedes Decision 1's too-small bullet and Decision 4's "Below it the mode is too small" for every window at least 80% of a floor.
    - **The rule.** It applies only where Decision 1 says too small. The orientation picks the floor, from the usable window (the window less its safe-area insets): upright (height at least width), the stacked floor, 320x480; sideways, the short floor, 654x230 (Decision 4's 653.98 rounded up to a whole px, so the width term clears 5.75). The scale is `k = min(usable width / floor width, usable height / floor height)`. The layout window is the window and its insets divided by k, so one usable side lands exactly on the floor and the other is at least its floor. Decision 1's rule, run on the layout window, gives stacked or short; desktop never comes out of it, because one side sits on a phone floor. From there everything in this spec runs on the layout window exactly as written: `s`, the fit steps, the bug's steps, tile pairing, sheets, menus, the main menu field.
    - **Unchanged where it passes.** Every window Decision 1 already plays gets `k = 1` and nothing new: no class, no transform, no style, no changed value (PH37). That includes every desktop size and the phones the PH sizes list (Pixel 6 412x780 and 915x330, iPhone SE 375x553 and 667x300, iPhone 15 393x659 and 852x330, Galaxy S8 360x620 and 740x300, iPad mini 744x1133).
    - **The last floor: `k` at least 0.8 (`FIT_SCALE_MIN`, designed).** In usable CSS px that is 256x384 upright and 523.2x184 sideways. At 0.8 a 12 px field label draws at 9.6 px, a 14 px mark at 11.2, `type.note` at 12, a 48 px tile at 38.4 and a 44 px target at 35.2. Why 0.8: it covers every size in the table below with room (the tightest, 568 wide sideways, needs 0.87), and every target stays at least 35 px, about 1.5 times WCAG 2.2's 24 px (SC 2.5.8, AA). Below it, an honest "too small" beats a game whose labels can't be read. P5 is the assumption; Open question 10 asks Joseph whether to go lower.
    - **Covered** (CSS px less insets; the phone figures are examples with the bars showing, to measure):

      | Window | Today | Now | k | Layout window |
      |---|---|---|---|---|
      | 280x653 upright (Galaxy Z Fold outer screen) | too small | stacked | 0.875 | 320x746.29 |
      | 320x460 upright (a 320 px phone in Safari with its bars) | too small | stacked | 0.958 | 333.91x480 |
      | 288x560 upright (a 360 px phone at 125% browser zoom) | too small | stacked | 0.9 | 320x622.22 |
      | 640x290 sideways (360-class Android with its bars) | too small | short | 0.979 | 654x296.34 |
      | 640x260 sideways | too small | short | 0.979 | 654x265.69 |
      | 568x270 sideways (a 320 px phone sideways) | too small | short | 0.869 | 654x310.88 |
      | 653x240 sideways (the Fold's outer screen sideways, about) | too small | short | 0.998 | 654x240.37 |
      | 256x384 upright, the smallest upright window | too small | stacked | 0.8 | 320x480 |
      | 524x184 sideways, the smallest sideways window | too small | short | 0.8 | 655x230 |

    - **What remains too small.** Under 256 wide or 384 tall upright, under 523.2 wide or 184 tall sideways: smartwatches, a desktop window dragged smaller than that, and a phone zoomed far past its size (a 360 px phone at 150% browser zoom is 240 wide). The copy depends on whether turning would help. If the window turned (width and height swapped, insets left out) would play, Decision 1's copy, unchanged: "This window is too small for the field. Make it larger, or turn your phone." Otherwise: "This window is too small for the field. Make it larger." Why two: asking a player to turn a phone that still won't fit wastes his move. Orientation is never locked, and the game asks for a turn only here (Decision 3, WCAG 1.3.4). The too-small screen itself is never scaled; its words reflow at any size.
    - **One scale, applied once.** Everything the player sees, menus and overlays included, is drawn at k by one CSS transform at the page root (`transform: scale(k)`, origin top left, the root sized to the layout window). Nothing is cut, hidden or moved by the scale: the player sees exactly the floor's screen, smaller, with the same hierarchy, fit step, tiles and yards of field. The work is where the window meets the page, never in drawing:
      - `field.ts` doesn't change. It draws in canvas px from the Layout and reads no window size, pixel ratio, rect or pointer. (m2/phone-polish rewrites it, so this matters.)
      - The App reads the window's size in one place, which returns the layout window. No other code reads `window.innerWidth` or `innerHeight`.
      - A pointer position or a `getBoundingClientRect` value is in window px. It is divided by k before it meets a layout figure: a mark's hit circle, a fit step's measured height, a card's anchor. A rect compared with another rect, and the scrub track's fraction of its width, need nothing. Sizes read as `offsetWidth`, `clientWidth` or `scrollWidth` are already in layout px.
      - Every canvas's backing store is its CSS size times the pixel ratio times k: the screen's own pixels, so a scaled canvas costs no more than an unscaled one would at the device's size.
      - The `--safe-*` variables become `env(safe-area-inset-*) / k`, so every inset in the CSS is counted once and lands outside the notch at k (PH19). The inset probe reads `env()` itself, in window px, because k is computed from it.
      - The `vw` and `vh` sizes in styles.css take the layout window's size.
    - **Changes while scaled.** Rotation, the browser's bars and a window drag recompute k like any resize (Decision 12: a live play keeps its t; a held finger picks nothing). Upright, k is set by the width on nearly every phone, so the bars don't change it. Where the height sets it (320x460), the bars would, but in game mode they don't move (Decision 11).
    - **Costs, accepted.** Targets are 44k px: 38.5 at 280 wide, 35.2 at the last floor. SC 2.5.5 (44 px, AAA) holds only at `k = 1`; SC 2.5.8 (24 px, AA) holds everywhere. Text draws at k times its size; the in-game text size (up to 200%) and pinch zoom still enlarge it (WCAG 1.4.4). Browser zoom past a floor stops enlarging the layout: upright, the game never draws larger than it would at 320 CSS px across that screen. Screen readers, the focus order and reduced motion don't change: a transform changes neither the accessibility tree nor any timing.
    - **Rejected.**
      - Lowering `PHONE_MIN_S` and `STACKED_MIN` and proving the fit rules again. 280 wide is 5.06 px per yard, under the 5.25 the main menu field was proved at, and a 568 wide sideways window leaves about 4.2. The bug (288.8 of 304 px at 320 after step 14, no step left, and the score is never the step: R1), the strip (R8), tile pairing (R3), face-off nicknames, moment words and the short side column's 320 px are all measured at 320. Each would need new steps below it, art-director's rulings again, and PH4 proved again in `field.ts`, the file m2/phone-polish rewrites.
      - A third layout for tiny windows. It is the cut-down phone mode Joseph ruled out (Decision 1), and a new set of screens to spec and test.
      - Scaling only the field. The bug, strip, tiles and sheets have pixel floors too, proved at 320.
      - Rewriting the viewport meta (`width=320`, or 654 sideways) so the browser does the scaling. It needs no conversion code, but it must be rewritten on every rotation, desktop browsers ignore it, and how each mobile browser carries its zoom across a rotation can't be tested headless (check: WebKit's and Chrome's viewport documentation).
      - CSS `zoom` in place of `transform`. It would do the job, but what it does to rects and pointer positions changed when browsers standardized it (check: MDN `zoom`). A transform's effect is the same in every engine: layout in layout px, rects and pointers in window px.
      - Targets grown to 44 / k layout px. It breaks the pairing, reach and fit rules this approach exists to keep.
      - No lower bound on k. A 200 px window would draw 7.5 px labels and 27.5 px targets.
    - Open question 8 (2026-12-05: lower the field floor toward 5.25 px per yard for large Android font sizes) is met by this rule without lowering the floor: a 360 phone zoomed to 115% (313 px) plays at k 0.98. Open question 11 asks Joseph to confirm that it replaces the lower floor.

    Final for the goal (Joseph, 2026-12-08). The rule, `FIT_SCALE_MIN` and the copy are designed: art-director checks screenshots at 280x653, 568x270, 256x384 and 524x184, and PH41 checks the device.

What I chose not to do, and why:

- A native app or wrapper: not asked, and a deploy and store question.
- An Add to Home Screen manifest: it would give a standalone window with no browser bars, but it needs icons (art-director, docs/ASSETS.md). Open question 1. Reversed 2026-12-05: Joseph said yes, and it is part of this milestone's phone gate (PH34, `app.icon`).
- The Fullscreen API: not available for page elements on iPhone Safari (check: MDN). Chrome on Android supports it, but a fullscreen toggle is one more control, and the installed app (Open question 1) gives the same room with none.
- A bottom tab bar or a hamburger navigation: the game already has one Menu.
- Orientation lock: not supported in iOS Safari, and Android Chrome requires fullscreen for it (check: MDN `ScreenOrientation.lock`). Decision 3 makes it unnecessary.
- Sound: none exists in the game.

## Layout

### Stacked (upright phone)

Top to bottom, full width:

```
+--------------------------------------+
| [AWY | 7 | HOM | 10 | 2ND 14:53 ]    |  top band: inset + 56 (bug 48)
| (O) 3RD & 4   OPP 38           Menu  |  situation strip, 44
| Last play                            |
| #22 R. Vance runs for 7, tackled by  |  Last play line
| #54 T. Ruiz. Short run on 3rd and 4. |
|======================================|
|                                      |
|  the field, edge to edge             |  board: what is left,
|  your lineup, LOS 70% down           |  at least 19 yards tall
|                                      |
|======================================|
| Play type                            |
| [ Formation      ] [ Kick (4th..)  ] |  call sheet, bottom
| [ Clock          ] [ Timeout (3)   ] |  tiles 48 px, 6 px apart
| [ Same call: Shotgun, Short pass   ] |
| [ Earlier call: Pistol, Inside run ] |
| Hold a row to see it on the field... |  note line
+--------------------------------------+  + bottom inset
```

- Top band: `env(safe-area-inset-top)` plus 8 px, the bug (48 px) 12 px from the left (8 px under 360 px wide), plus 0 below. The band has no fill.
- Situation strip, 44 px, 12 px side padding, on the stage: your side glyph (24 px, DESIGN.md's situation-line size), the down in display 700 28 px, the spot in display 600 22 px, then "You're on offense" (or defense, kicking off, receiving) in `type.note` `chalkSoft` (its DESIGN.md token) when it fits on the line, else visually hidden and still read by screen readers. Menu button at the right end on first screens: "Menu" in Inter 600 15 px `chalk`, 44 by 44 px target, no fill. The drive tracker shows on its own 28 px line under the strip only when the board stays at least 19 yards tall with it; otherwise it lives in the Last play sheet.
- Last play line, 12 px side padding: `type.label` "Last play" alone on its label row, with no button (replay is the Last play sheet's Replay row: Decision 7, Open question 9); the result line's text in Inter 600 17 px `chalk`; the why headline in `type.note` `chalk`. The whole line is one target that opens the Last play sheet. Team chips as on desktop. State 2 (once you're past the first screen of a call) shows the result's first sentence only. Fit steps below.
- The field: full bleed, no radius, no side border, 1 px `hairline` top and bottom. Height: everything left. Board camera as built (`boardCamera`, `followCamera` for the whistle frame; at the return the ball, not the line of scrimmage, is what stays in view: "Chunk 3 rulings" R15). The deepest-mark move stops where the line of scrimmage would come within 1 yard of the board's edge or its down tag would leave the board, and the camera follows a respotted ball (R16).
- Matchup strip (`hud.matchups`, added 2026-12-05 by art-director when the strip merged from m2/playable; see "Matchup strip and scrub bar order"): on the stage, 12 px under the field and 12 px above the call sheet, full width less 12 px side padding, the desktop strip's look, always in the rail's wrapped row form, at a fixed height. It hides with the Last play line at the snap and returns with it. Its place in the fit steps (step 1b) and what it shows in touch mode with no finger down are ruled in "Chunk 3 rulings (2026-12-06)", R6.
- Call sheet: `color.surface`, top corners `radius.lg`, 1 px `hairline` top edge, padding 12 px, bottom padding 12 px plus `env(safe-area-inset-bottom)`. Breadcrumb (`type.label`), tiles, then the note line (`type.note`), showing one text at a time by the priority in "Chunk 3 rulings" R14 (amended 2026-12-06; was: the status text if any, else the held row's note, else the one-time help). Its height is set when the menu opens, to the tallest single text it can show on that menu (every row's note, each status part, the storage warning always, the help) at the sheet's width, and never changes while the menu is up. Why: the sheet is docked at the bottom, so a note that wrapped on hold would push every tile up under the finger and turn a hold into a slide.
- Tiles: the Rows component (DESIGN.md Rows) as a grid cell, with the play card tile's states (DESIGN.md Play cards): `radius.md`, min height 48 px, padding 10 px 12 px, 6 px row gap, 8 px column gap. At rest: `color.surfaceRaised` fill, label `type.row` `chalk` (11.28 on the sheet, the play card label figure). Selected while held: `color.select` fill, the gold bar, weight 600. Pressed: `scale(0.98)`. Off: no fill, label `chalkSoft`, the reason on the tile (play card Off), so an off tile differs by fill, color and words. Why a fill at rest, unlike desktop rows: with key hints hidden in touch mode, nothing else says where one target ends and the next begins, and two unfilled labels 8 px apart read as one line ("Formation Kick"). The play card tile is the existing, approved form for a choice drawn as a tile on the sheet (Principle 6's exception), so this extends it rather than adding a surface.
- Text over 125%: one tile per line, no board (desktop rule), the sheet scrolls inside itself, nothing truncates.

Example budgets at 390 px wide (s 7.05), Play type with tiles on 4 lines (sheet about 288 px), state 1 with the why line (Last play about 90 px), state 2 (about 44 px). Visible heights are examples, not measurements:

| Visible height | Board, state 1 | Board, state 2 | Play screen field |
|---|---|---|---|
| 560 | under 19 yd (fit steps) | about 156 px, 22 yd, with the Last play line hidden | about 354 px, 50 yd |
| 660 | about 166 px, 24 yd | about 212 px, 30 yd | about 454 px, 64 yd |
| 760 | about 266 px, 38 yd | about 312 px, 44 yd | about 554 px, 79 yd |

The play screen column is the visible height less the top band (56), the strip (44), the This play lines (42) and the play bar (64). At the 320x480 floor that leaves about 274 px, 47 yards.

Stacked calling fit steps, in order, stopping at the first that leaves the board at least 19 yards tall (`BOARD.minH` 180 px over 9.44 px per yard, the desktop board minimum in yards):
1. The drive tracker line hides (default on most phones). Its row holds the 28 px track and, once the drive has a play, the drive line under it ("Drive: 3 plays, 22 yds"). When both don't fit, the drive line hides first and the track stays; then the row hides. (As built 2026-12-26: the row was a fixed 28 px and cut both off.)
1b. The matchup strip hides, gap included (added 2026-12-06, "Chunk 3 rulings" R6).
2. The why headline leaves the line (it is in the Last play sheet).
3. The Last play line shows the result's first sentence only.
4. The Last play line hides; the strip gains a "Last play" text button beside Menu that opens the same sheet.
5. The board hides; the calling screen is the strip and the sheet. The play screen still has the field. The Last play line comes back in the largest form that fits the space the board left; the strip's Last play button shows only while the line is hidden (amended 2026-12-06, "Chunk 2 build rulings" R5).

### Stacked play screen

```
+--------------------------------------+
| [LAN | 7 | HER | 10 | 2ND 14:53 ]    |
| (O) 3RD & 4   OPP 38                 |  strip: the same down line
| (O) You: Shotgun, Short pass.        |  This play lines, 42
| (X) They: Nickel Cover 1 Blitz.      |
|======================================|
|                                      |
|  the field: same scale, taller,      |
|  LOS 70% down at the snap            |
|                                      |
|======================================|
| [   Speed 1x    ]  [     Skip      ] |  play bar 48 + 16 + inset
+--------------------------------------+
```

- The strip keeps the calling screen's down line unchanged (glyph, down, spot; the Menu button hides during the play, as Esc Menu does on desktop). Under it, 12 px side padding, the rail's "This play" block in `type.note` `chalk` (two lines, 42 px), each call led by its side glyph at 14 px. "This play (auto)" under auto-advance, as on desktop, replaces the side words on the down line. Why: DESIGN.md never drops the down and distance, and the bug and its HUD should not change shape at the snap; this costs about 42 px of field (6 yards at 390 wide).
- Play bar on the stage, no surface: the two buttons as tiles (`color.surfaceRaised` fill at rest, `color.select` pressed), "Speed 1x" cycling 1x, 2x, skip as S does, and "Skip" doing what Space does.
- Moment banners: on the field, by their rules. For columns under 480 px the word shrinks to fit, never under 36 px; a word still too wide at 36 breaks at the space nearest its middle onto two lines ("TURNOVER" over "ON DOWNS"), inside the existing 88 px block (delta). Why not the draft's 44 px floor on one line: "TURNOVER ON DOWNS" is about 7.5 em in Barlow 700 by my estimate, about 330 px at 44, and the block at 320 wide is about 260 px, so it can't fit; at 390 it shrinks to about 39 px and stays on one line.

### The snap and the return, stacked

- Snap: the call sheet, the Last play line and the matchup strip hide in one frame (DESIGN.md: outgoing content hides in one frame). The field's bottom edge moves down to the play bar's top, and its top edge moves to the This play lines' bottom, both over `dur.snap` `ease.standard`, while the camera moves the line of scrimmage from its board position to 70% of the new height on the same curve. Scale never changes. The board's full-strength routes drop to 40% over `dur.fast`. The play bar and the This play lines fade in over `dur.screen` (`ease.out`, from the snap's first frame, no rise; "Chunk 3 rulings" R11); the strip's down line does not move. The set phase runs during it and is never delayed (DESIGN.md "Calling to play" rule).
- Return: the play bar hides in one frame; the field shrinks back to the board height over `dur.snap` while the camera eases to the board's resting camera (on the whistle frame, `followCamera` at the board's visible yards), so the ball stays in view on every frame and the line of scrimmage may leave it after a long play ("Chunk 3 rulings" R15); then the Last play line, the matchup strip and the sheet fade in and rise 8 px over `dur.screen`, 40 ms apart, as on desktop. The strip's down line stays put and swaps its down by the bug's down-change motion (DESIGN.md HUD).
- Without the board (fit step 5, text over 125%): DESIGN.md's "Without the board" transitions, both ways.
- Reduced motion: cuts.

### Short (sideways phone)

```
+-----------------------------------------------------------------+
| inset |  +--------------------+   [AWY | 7 | HOM | 10 | 2ND ]   | inset
|       |  |                    |   (O) 3RD & 4  OPP 38     Menu   |
|       |  |  the field column  |   Last play: #22 R. Vance ...    |
|       |  |  full height,      |   +----------------------------+ |
|       |  |  same in calling   |   | Play type                  | |
|       |  |  and play          |   | [Formation ] [Kick (4th.. )| |
|       |  |                    |   | [Clock     ] [Timeout (3) ]| |
|       |  |                    |   | [Same call: Shotgun, Short]| |
|       |  +--------------------+   +----------------------------+ |
+-----------------------------------------------------------------+
```

- Field column on the left, full height (top and bottom insets respected), `s = min(fieldHeight / 50, (usableWidth - sideColumn - 16) / 55.3)`, the side column `clamp(320px, 42% of the usable width, 420px)`. If the field is height-bound, the leftover width centers the group, like `playStage` today. Field left, sheet right is M2 design decision 5's order.
- Side column, top to bottom: the bug, the strip, the Last play line (one or two lines; its forms ruled in "Chunk 3 rulings" R10), the matchup strip (added 2026-12-05; placed by "Chunk 3 rulings" R6), the call sheet. On the play screen: the bug, the strip's down line, "This play", and the play bar at the bottom of the column.
- The field is the same column on both screens: at the snap nothing on the field moves except the content's own transitions, and the camera doesn't move either (the board's camera in short is the play's camera at the set: "Chunk 3 rulings" R12); the side column swaps in one frame and fades in (what fades: "Chunk 3 rulings" R11).
- Short calling fit steps, in order: the matchup strip hides (added 2026-12-06, R6); the Last play line takes its next smaller form, down to the first sentence (added 2026-12-06, R10); the Last play line becomes the "Last play" button in the strip; the note line hides (status replaces the breadcrumb for the moment it shows, one part at a time: "Chunk 3 rulings" R13); tiles drop to 44 px tall with 4 px gaps (still at the 44 px target minimum); the sheet scrolls inside itself. The field never hides in short mode, because it is the column.
- Example: 844x390 less 47 px insets each side (the insets and the visible height are estimates, to measure): usable 750 wide; side column 320 (42% of 750 is 315, under the clamp's 320 floor); if the visible height is about 360, the height term is 7.2 and the width term (750 - 320 - 16) / 55.3 about 7.49, so the field is height-bound at about 7.2 px per yard, the column about 398 px, and about 16 px of leftover width centers the group. (Corrected 2026-12-06: the side column was given as about 336.)
- Example, a 360x800-class Android sideways in Chrome (to measure): about 800 by 280 visible; the height term gives 5.6, so `s` is raised to 5.75 and the field shows about 49 yards; side column about 336.
- At the smallest short windows the side column is about 320 px: the bug's phone fit steps (Decision 14) and the tile pairing rule apply there exactly as in stacked mode at 320.

### Replay mode (stacked and short)

```
| [bug]                                |
| Replay: last play               Done |  strip
|======================================|
|  the field at play-screen height,    |
|  followCamera(t), carrier trail      |
|======================================|
| Fumble                               |  readout (type.note chalk)
| ====|=======o------|---|============ |  track, 44 px touch height
|  [|<]  [<]  [ > / || ]  [>]  [>|]    |  44 px buttons, 12 px apart
+--------------------------------------+
```

- Entered by the Last play sheet's Replay row (Decision 7; Open question 9, decided 2026-12-06), or by R on a keyboard: R on the calling screen opens replay mode when the layout is stacked or short, and R picks the row while the Last play sheet is open. It starts from `setAt` at the speed setting, as R does. With no record the row is off with the reason "No replay for this play." (Joseph's wording, drawn in the sheet's existing off-row form); R on the calling screen then does nothing, as on desktop, and R on the sheet picks the off row as a tap would.
- Into and out of the mode: entered from the sheet, the Last play sheet leaves in one frame, then the mode comes in by its own motion. The field's edges move to the play screen's rect (and back to the board's) over `dur.snap` `ease.standard`, the snap and return motion with the scale unchanged; the call sheet, the Last play line and the matchup strip hide in one frame going in, and fade back with the return's stagger coming out. Reduced motion: cuts.
- The strip line: "Replay: last play" in `type.row` `chalk`, Done at the right end. The scrub panel sits on the stage with no surface, as the desktop bar does.
- Track: the desktop track's look (`color.track`, played part `chalkSoft`, `chalk` ticks, Flag tick `signal`, the playhead bar), full width less 32 px each side, with a 44 px tall touch area. Why 32, not the draft's 12: Android's back gesture and iOS Safari's back swipe start at the screen's side edges, and after a replay the playhead rests at the right end, exactly where a finger starts a drag. Ends 32 px in keep a drag from turning into system back, which would leave replay mode (Decision 11). Drag uses pointer capture with `touch-action: pinch-zoom` on the track, as the desktop track and the call tiles have it, never `none` (amended 2026-12-06, "Chunk 3 rulings" R7: PH18 keeps pinch zoom). On release, if the playhead is within 8 px of a marker tick, it settles on the marker (phone only: a fingertip can't hit a 2 px tick).
- Buttons: previous marker (`<`), step back 100 ms (`,`), play or pause (R), step forward (`.`), next marker (`>`). Step buttons repeat every 100 ms while held after 400 ms (designed). Glyphs are flat code-drawn SVG, 16 px in a 44 px button, in `chalk` on `color.surfaceRaised`, and every one has a distinct shape, because the draft's `<` `>` steps would read as the play triangle: play, a filled triangle pointing right; pause, two filled bars; next and previous marker, a filled triangle against a 2 px bar (the skip convention); step forward and back, an open chevron stroked 2 px with round caps and joins (the diagram's line, never butt caps, a banned retro tell). No disc anywhere: off the field a chalk disc is the offense mark. Glyph contrast is the scrubber's figure, `chalk` on `surfaceRaised` over the stage, about 15.3. With `aria-label`s "Previous marker", "Step back", "Replay" or "Pause", "Step forward", "Next marker" (ASSETS rows).
- Done (strip, right end, 44 px target) and system back return to the calling screen, not to the Last play sheet, with the exact resting frame and its camera: the whistle frame's follow camera, or `boardCamera` when the board rests on a lineup (Joseph, 2026-12-06, Open question 9; camera wording 2026-12-07, R15). Focus after Done: the Last play line, or the strip's Last play button when the line is hidden.
- In replay mode the call sheet is not reachable. Not a choice screen (scrubber decision 8): nothing changes the game.
- Reduced motion: no replay (PS17); the play button is off with its reason in the readout line; stepping, markers and dragging work as stills.

## Touch for every key

Every key the app reads (`onKey` in `app.ts`, the scrubber in PR #4, and the specced M3 and M4 keys), with its touch path. A gesture appears only where it beats a visible control, and is never the only way.

| Key | Where | Touch |
|---|---|---|
| 1 to 7 | any menu | Tap the tile |
| T | first screen of a call | Tap the Timeout tile |
| Esc, Backspace (back one menu) | deeper call screens, menu screens | Tap the Back tile; system back |
| Esc (pause menu) | first screen of a call | Menu button in the strip; system back |
| Esc (close) | overlays, player card | The Back row pinned at the sheet's bottom; system back |
| Enter (pick the highlight) | menus | Tap: the finger is the highlight |
| Up, Down, Left, Right (move the highlight, arm the preview) | menus, card grids | Hold a tile and slide (preview follows). Not needed to pick |
| Left, Right | player card | Previous and Next buttons; sideways swipe on the card (extra) |
| Space (Continue rows) | "They line up to punt", toss, notices | Tap the Continue tile |
| Space, Enter (skip) | play screen, toss auto beats | Skip button (play bar, or the toss card) |
| S | play screen, toss auto beats | Speed button, shows the value |
| D | calling | Tap the Last play line (opens the Last play sheet with the details) |
| L | calling, pause | Last play sheet row 2, Game log; or pause, Box score, Game log |
| M | game | Tap a mark (hit circle `max(22 px, markPx / 2 + 8 px)` radius, the nearer center wins where two overlap, the rule from M3 "At the line") |
| Any key | matchup intro | Tap anywhere |
| Up, Down, PageUp, PageDown, Home, End | game log | Native scroll and flick; tapping the iOS status bar scrolls to the top (newest), the platform's own behavior |
| R | calling, Last play sheet | The Last play sheet's Replay row (tap the Last play line, or the strip's Last play button when the line is hidden, then Replay; opens replay mode); Play or Pause in replay mode |
| `,` `.` | replay | Step back and Step forward buttons |
| `<` `>` | replay | Previous and Next marker buttons |
| Arrows, Home, End, PageUp, PageDown on the focused track | replay | Drag or tap the track |
| Tab | focus order | Not needed; VoiceOver and TalkBack swipe through the same order |
| Q, W, digits at the line, Z, X, N (M3, specced, not built) | M3 calling | Tiles for Q and W where M3 puts their keys; at the line, tap a mark or its row; M3's pointer drawing already covers touch |
| A, T, S, C, V, U, P, Tab, Space (M4 franchise, specced, not built) | franchise screens | Every Screen, franchise rows below |

## Every screen

Built screens first, then specced ones. "Rows at the bottom" means: when the content is shorter than the screen, rows sit at the bottom (under the thumb); otherwise they follow the content and the screen scrolls. Menu-mode screens have no bug and no strip.

| Screen | Stacked | Short | Phone-specific states |
|---|---|---|---|
| Main menu | Wordmark in display 700 44 px (`type.screenTitle`'s size), on one line when "CLIPBOARD FOOTBALL" fits the frame, else on two lines, "CLIPBOARD" over "FOOTBALL", `type.hero`'s break (one line needs about 360 px by my estimate, so most phones take two; never shrunk under 44, and never grown: 44 px at every text size, "Chunk 5 rulings" R17); accent bar, tagline; then the field, full bleed, running up the screen as in a game, the splash loop in portrait framing, shown when at least 30 yards tall (about 210 px at 390), else hidden; then the rows at the bottom. The portrait field follows the game's Field rules (the team with the ball attacks up, the view flips on a change of possession with the 200 ms crossfade) and every other `menu.splashArt` rule (no line of scrimmage, first-down line, down tag, label or score; no mark enters an end zone; neutral end zones and `color.line` marks with no save; the matchup's colors with one). With a save, the end zone at the top is the defending team's, as in a game | Brand left, rows right, no field when the turned field's width rule hides it (as built); the same 44 px wordmark (R20 (f)) | Field hidden at 150% text and above, or without Canvas 2D (as built); the loop pauses when the tab is hidden; Continue's mini-bug note wraps |
| Team select (specced, not built) | The list full width, each row with its three unit averages (team select decision 2); no compare pane (its 150% rule); rows (Sort, Random matchup, Your roster, Back) as tiles at the bottom, the list scrolling above | List left, rows right | 44 px list rows in touch mode; letter jump is keyboard only (an accelerator, not a choice) |
| Pregame | Face-off band 140 px, each half's padding 16 px (32 on desktop), the seam's offset scaled with the height as DESIGN.md says; nicknames shrink to fit their half, never wrap; tale of the tape as built (values at the ends, bars between); rows at the bottom | Band across the top, tape and rows side by side | Long nicknames: shrink, floor 22 px (display 22, on the scale). The draft's 28 px floor fails at 320: "BADGERHOUNDS" or "THUNDERBIRDS" at 28 is about 150 px by my estimate, and a half at 320 leaves about 117. If 22 still fails for the longest nickname at 320, report it to art-director; never wrap or cut it. Reported and ruled 2026-12-08 ("Chunk 5 rulings" R18): when either nickname fails at 22, both halves show `team.<id>.code`, on every phone face-off band (pregame, halftime, final, the intro) |
| Matchup intro | Band 200 px across the full width, shrinks into the phone bug's plates | The same | Tap anywhere skips |
| Coin toss stage | The field from the first frame, the 50 at 40% from the top of the field area; the ceremony card where the call sheet goes, rows as tiles, Skip button on auto beats | Field column left, the card in the side column | Card taller than the space: the card scrolls inside itself, the field keeps at least 19 yards (replaces the "calling layout fallback" in stacked and short) |
| Calling (every call screen: Play type, Formation, Run, Pass, Kick, Clock, Try, Package, defense plays, penalty choice, challenge, review, run-off, They line up) | Layout, Stacked | Layout, Short | Fit steps above; text over 125%: no board, tiles one per line, sheet scrolls |
| Play | Layout, Stacked play screen | Field column, side column with This play and the play bar | Rotation mid-play (Decision 12); player card pauses |
| Last play sheet and details | Full-height sheet: card, tracker, details groups, rows pinned at the bottom: Copy details, Game log, Replay, Back | Sheet over the full width under the bug's band: content left in the field column's width, rows right in the side column's place, pinned at the bottom, the same four rows (amended 2026-12-06, "Chunk 3 rulings" R9; Replay row added the same day, Open question 9) | No play yet: "No plays yet.", Copy off with its reason (as built), Replay off with Copy's reason; a play with no replay record: Replay off, "No replay for this play."; reduced motion: Replay on |
| Replay | Layout, Replay mode | Field column, scrub panel in the side column | Entered only from the Last play sheet's Replay row, or R; no record (first play, resumed with no rebuild): the row is off with its reason; rest-away: the first touch cuts to the record (PS6) |
| Player card and rating detail | Decision 10 | Over the side column, the scrubber's and Q3's rule | Card open during replay: replay pauses (PS16) |
| Pause | Sheet, seven 48 px rows, the seed line on top | Sheet over the side column | As built |
| Settings, Controls | Sheet, rows with notes under the label; Controls shows the touch table first in touch mode, then the keys | Settings over the side column; Controls in R9's split form (amended 2026-12-08, "Chunk 5 rulings" R20 (a)); a centered sheet in menu mode | Settings stored or not, as built |
| Box score, game log | Sheet: tabs wrap to two lines rather than scroll sideways (no tab is ever off screen); tables follow the dense-table rule below; the game log scrolls natively | R9's split form: content left, rows right, pinned (R20 (a)) | 200% text: tables become stacked lines |
| Halftime, end of game | Band 160 px, 16 px padding as Pregame, each half: city, nickname (fits its half, floor 22 as Pregame), score in display 700 56 px under it; line score as built, with `team.<id>.code` in place of the nickname when the nickname doesn't fit; rows at the bottom | R9's split form: the title, the band, the line score and the rest on the left, the rows right, pinned (amended 2026-12-08, R20 (a); it said "band across the top, line score and rows side by side") | Overtime column in the line score fits at 320 |
| Notice, save error, sim error, data error, loading | One sheet, rows at the bottom | The same | Copy details uses the clipboard as built |
| Too small | The new copy (Decision 1), or "Make it larger." alone when turning wouldn't help (Decision 15) | The same | Only under Decision 15's last floor (k under 0.8); never scaled |
| Franchise entry, setup, pick your team (specced) | Rows screens at full width; F4's team block hides (its 150% rule) | Rows right | F3 draft-position cycling: tap cycles, as Enter |
| Draft room (specced) | Draft bug at the top (A6 fit steps, then abbreviations); digest line; the tracker as its one-line needs summary (F5's fit step 3); Position as one control "Position: WR" with Previous and Next buttons (Left and Right); Sort as a button "Sort: Overall" whose accessible name is the full sentence (S); the board table with rank, target diamond, name, Pos, OVR, Use; tapping a row selects it and shows his detail in a sheet from the bottom; an action bar at the bottom: Draft (names the player), Target, Auto-pick; Compare teams and Menu in the bug row | Board right, tracker hidden behind Compare, the action bar under the board | Draft guard (decision 6) unchanged: a second tap on Draft for an unusual pick. Tap then Draft is the same two actions as arrows then Enter |
| Picks in, draft menu, compare, recap (specced) | Feed list; Skip to my pick and Pause at the bottom; compare as a sheet; recap table as stacked lines | Side by side | As specced |
| Hub (specced) | Header line, band 140 px, the rows, then the division table with W, L, T only (ruled 2026-12-26) | Band top, rows and table side by side | As specced |
| League, roster, trade, week results, champion (specced) | Tab strip of 4 fits at 320; tables by the dense-table rule; trade shows one roster at a time (its under-1100 rule) with Propose in a bottom bar, and a tapped row stays where it was on screen while the offer above it changes, and the status line holds one line over the keys in that bar (at 150% text and up, where the bar follows the roster, upright or sideways, it pins to the bottom alone while it has words); week results band 120 px | Side by side where the spec's own wide rules allow | As specced |

Dense tables on a phone (box score, game log headers, every franchise table): row height 44 px in touch mode (32 with a mouse, as A2 proposes). Columns drop right to left in each table's own priority order, never the sorted column, never the name; when the remaining columns still overflow at the current text size, each row becomes two lines: the name line, then the values as "label value" pairs. No table scrolls sideways, because a column off screen is a fact you can't see.

## States

Phone-specific states, beyond each screen's own table:

| State | What the player sees | Status |
|---|---|---|
| Window at or above 800x536 | Desktop, unchanged | Final |
| Stacked, short, or too small | Decision 1 | Final |
| Window under a floor, at least 80% of it | The floor's screen, drawn at k (Decision 15) | Final for the goal; `FIT_SCALE_MIN` waits on PH41 and Open question 10 |
| Window under 80% of a floor | Too-small screen, unscaled; the turn copy only when the turned window would play | Final |
| Rotation, bars or a window drag across a floor | k recomputes like any resize; a play keeps its t; a held finger picks nothing | Final |
| Text at 150% or 200% while scaled | As at the layout window: no board, tiles one per line, sheets scroll; then drawn at k | Final |
| Pinch zoom while scaled | Allowed, unchanged (Decision 11) | Final |
| Browser bars grow or shrink | Layout recomputes; in stacked mode the scale is unchanged, only heights move; fit steps reapply | Final |
| Rotation on any screen | Mode recomputes; menu state, highlight and scroll position kept; a held finger is cancelled | Final |
| Rotation mid-play, mid-transition, in replay | Same t; the transition finishes at the new size, or cuts if the mode changed | Final |
| Tab hidden mid-play, mid-hold, mid-toss | Frozen; resumes from the same frame on return | Final |
| Page discarded in the background | Main menu with Continue; Continue lands on the calling screen after the committed play; replay shows it, rebuilt exactly from the save's replay hint, kick tries included (Decision 12). An older save without the hint rebuilds only when every way the play could have been drawn gives the same frames; when they differ, or on a kick try, there is no record and the Last play sheet's Replay row is off, "No replay for this play." | Final; amended 2026-12-07 (Joseph approved storing the last play's replay inputs in the save; the scrubber spec's States table was amended the same day) |
| Keyboard attached to a phone or tablet | Key hints return on the first key press; the layout does not change | Final |
| Touch on a desktop-size touch laptop | Desktop layout, touch affordances (Decision 6) | Final |
| Text 150% and 200% on a phone | No board, tiles one per line, sheets scroll, nothing truncates | Final |
| Reduced motion | Every phone transition is a cut; replay doesn't play (the Replay row is on, and replay mode shows stills); the main menu shows its still | Final |
| Storage blocked | As built; the one-time hold hint shows again on every page load | Final |
| Clipboard blocked on Copy details | As built: "Couldn't copy: the browser blocked the clipboard." | Final |
| Loading, data error, sim error | The existing screens as phone sheets | Final |
| Permission denied | Not applicable: no permission is asked (no vibration, no wake lock, no orientation lock) | Final |

## Motion and feel

- No new motion tokens and no new durations except `touch.rowGuardMs`. Phone transitions reuse `dur.snap` (the field's height change), `dur.screen` (sheets and the play bar), `dur.fast` and `dur.base` (rows). Nothing loops on a game screen. Replay never loops.
- Budget: the canvas draws only while something moves (a play, a preview glide, a transition, a replay, the main menu loop). Idle screens draw nothing per frame. Target: 60 frames a second for the play animation on Joseph's phone, recorded in docs/PERF.md. If it misses: first cache mark sprites (DESIGN.md already allows it), then cap the canvas backing store at a device pixel ratio of 2 on phones. I set no other number.
- One-handed: every input a call needs (tiles, Back, Skip, Speed, Replay controls) sits in the bottom part of the screen in stacked mode. The only top-of-screen targets are Menu and the Last play line (or the strip's Last play button when the line is hidden), both optional, and Done in replay mode, which system back also does. Replay itself is a row pinned at the bottom of the Last play sheet (Open question 9).
- Haptics: none (Decision 13).
- Interruptions: Decision 12.

## Accessibility baseline

- Targets: every tappable thing at least 44 by 44 CSS px; tiles 48 tall; 6 px between targets. WCAG 2.2 SC 2.5.8 (24 px, AA) is met with room; SC 2.5.5 (44 px, AAA) is met. Under Decision 15's scale these figures hold in layout px and draw at k times their size: a target is at least 35.2 px at the last floor, so 2.5.8 holds everywhere and 2.5.5 only at `k = 1` (amended 2026-12-08).
- Pointer: picking happens on release over the same target and can be abandoned by sliding off (SC 2.5.2 Pointer Cancellation). The only path gestures (dragging the scrub track, swiping the player card) have tap or button alternatives (SC 2.5.1).
- Orientation: both work (SC 1.3.4). Reflow: everything works at 320 CSS px wide (SC 1.4.10). Zoom stays allowed (SC 1.4.4).
- Screen readers: rows stay real buttons with their notes as descriptions; the hold preview adds nothing a screen reader needs, since the board canvas is `aria-hidden` and the call is named in text. VoiceOver's double tap activates, which picks. The replay track keeps the slider role and its value text.
- Color and shape: unchanged; every phone form uses existing token pairs, so the contrast and colorblind figures in DESIGN.md hold. Selection on a held tile is fill, bar and weight; the gold key hint is hidden in touch mode, so three cues remain, never color alone.
- Text size: the in-game setting is the control (100 to 200%). iOS Safari does not apply the system text size to web text by default, and text autosizing on rotation is switched off with `-webkit-text-size-adjust: 100%` (check both on device). Chrome on Android may follow the phone's system font size by zooming the page, which would shrink the CSS width: a 360 px phone at a 115% system size would be about 313 CSS px, under the stacked floor and the 5.75 field floor, and would show the too-small screen (to check on device; I have not confirmed how current Chrome applies it). If it does, the floors must be checked against the system font sizes Android offers. Joseph decided on 2026-12-05 (Open question 8): lower the phone field floor toward 5.25 px per yard if PH4 passes there. Since 2026-12-08 that phone plays at k 0.98 under Decision 15 with the floor unchanged; Open question 11 asks whether that replaces the lower floor.
- Reduced motion: as States.

## Model output: uncertainty, wrong results, correction

The engine's results don't change on a phone. What does change is how much text shows at once.

- The result and the why stay on the calling screen as long as the fit steps allow, and are always one tap away in the Last play sheet. The why is never replaced by anything shorter, and nothing on the phone invents a summary of the engine's factors.
- The board and replay show only engine facts and designed diagram, as on desktop. If a frame disagrees with the text, the text wins and it's a bug; Copy details in the Last play sheet carries the seed and the event.
- Wrong calls by the player: a slide-off cancels a pick before it lands, Back is under the thumb, and the misfire guard stops a skip habit from calling a timeout. A snapped play can't be taken back, as on desktop (M2 decision 7).
- The phone adds no model output and no uncertainty display.

## Platform facts relied on

Each is something to check against the source named before the build depends on it. I quote no figures I have not verified.

| Fact | Source to check |
|---|---|
| 44 by 44 pt minimum hit target | Apple Human Interface Guidelines, Accessibility and Layout |
| 48 by 48 dp touch target | Material Design 3, Accessibility, touch target size |
| Target size 24 px (AA), 44 px (AAA); Orientation; Pointer Gestures; Pointer Cancellation; Reflow at 320 px; Resize text | W3C, WCAG 2.2 (SC 2.5.8, 2.5.5, 1.3.4, 2.5.1, 2.5.2, 1.4.10, 1.4.4) |
| `viewport-fit=cover` and `env(safe-area-inset-*)`; the inset values per device and orientation | W3C CSS Environment Variables Level 1; WebKit blog, "Designing Websites for iPhone X" (2017); measure the values on the test phones |
| Visible height with the browser bars, upright and sideways | Measure on the test phones (`visualViewport.height`); no figure in this spec is a measurement |
| `dvh` units and `visualViewport` support | CSS Values and Units Level 4; MDN compatibility tables |
| No Vibration API in Safari on iOS; supported in Chrome on Android, with a user-gesture requirement | MDN, `Navigator.vibrate` compatibility; Chrome Platform Status |
| Chrome on Android installs a web app from a manifest and opens it without the browser bars (`display: standalone`); iOS Safari's Add to Home Screen does the same | web.dev and MDN, Web app manifest `display`; Apple's Safari release notes for Home Screen web apps |
| Chrome on Android's text scaling follows the system font size, and whether it zooms the page (changing the CSS width) | Chrome release notes for Android accessibility page zoom; check on device |
| Safe-area insets on Android Chrome with `viewport-fit=cover` (edge-to-edge, gesture navigation bar) | Chrome developer blog on edge-to-edge; measure on device |
| Side-edge back gestures: Android gesture navigation (both edges) and iOS Safari (left edge) | Android developer docs, gesture navigation; check on device |
| No `ScreenOrientation.lock` in iOS Safari; Android Chrome needs fullscreen | MDN, `ScreenOrientation.lock` |
| No element Fullscreen API on iPhone Safari | MDN, Fullscreen API compatibility |
| `overscroll-behavior` stops pull to refresh and bounce | CSS Overscroll Behavior Module; MDN compatibility (Safari version) |
| `(hover: hover)` and `(pointer: coarse)` media features | Media Queries Level 4 |
| A tap fires compatibility mouse events; `:hover` can stick after a tap on iOS | Pointer Events Level 3; WebKit behavior, check on device |
| `visibilitychange` on tab switch, app switch and full-screen calls | HTML, Page Visibility; check the incoming-call case on device |
| iOS discards background tabs | Observed behavior, not a documented guarantee; design for it either way |
| `-webkit-text-size-adjust` stops autosizing on rotation | MDN `text-size-adjust`; check on device |
| `meta name="theme-color"` tints the browser chrome | HTML living standard; MDN compatibility |
| Common phone CSS widths 320 (Display Zoom), 360, 375, 390, 393, 412, 430 | Commonly reported device viewports; confirm on the test phones |
| Under a `transform` on an ancestor: layout and `offsetWidth`, `clientWidth`, `scrollWidth` are in untransformed px; `getBoundingClientRect` and a pointer's `clientX` and `clientY` are in viewport px; the transformed element contains its `position: fixed` descendants (Decision 15) | CSS Transforms Level 1; CSSOM View; check in Chrome on Android and Safari on iOS |
| What CSS `zoom` does to rects and pointer positions, and whether it matches across engines (why Decision 15 uses `transform`) | MDN `zoom`; Chrome's notes on standardized zoom |
| CSS width of small and folding phones (the Fold's outer screen about 280 upright) | Commonly reported device viewports; measure where a device can be borrowed |
| The lower half of the screen is easiest for one thumb | Hoober, "How Do Users Really Hold Mobile Devices?", UXmatters, 2013 (the field study; re-read before quoting) |

## DESIGN.md delta (proposed, for art-director)

Applied to DESIGN.md on 2026-12-05 by art-director, after Joseph approved the spec, except the parts of item 11 listed in "Waits on PR #4", which were applied on 2026-12-06. Nothing here adds a color, a font, a radius, a shadow or a gradient. Each item carries art-director's ruling of 2026-12-05 in brackets; the item text is already amended to match. Two DESIGN.md changes go past the items, because the approved decisions need them: Principle 9 ("input never waits") names the misfire guard (Decision 9) as its one exception, and Principle 6 and Do not name the phone call tiles beside play card tiles (item 6). DESIGN.md also places the matchup strip on phones and settles its order with the scrub bar ("Matchup strip and scrub bar order").

1. **Layout, three modes.** Add Stacked and Short beside the desktop layout, chosen by window size (Decision 1). "Window minimum: 800x536" becomes the desktop minimum; add the phone floors (stacked 320x480; short by scale, `PHONE_MIN_S` 5.75 px per yard, about 654 px wide with the 320 px side column, field at least 230 px tall, with the 40-yard raise) and the new too-small copy. [Changed: the draft's 640x300 short floor contradicted its own 5.75 floor.]
2. **The field never leaves on a phone** whenever the board shows (Decision 2), and the stacked snap and return motion (Layout, The snap and the return), both edges of the field moving. Without the board, DESIGN.md's "Without the board" transitions. [Changed: scoped to when the board shows; top edge motion stated.]
3. **Field, phone floor.** 5.75 px per yard, every fixed floor checked there; at the set on phones, a colliding label hides (named player's label wins), never a mark. On phones, mark labels and on-field tags scale with `min(textScale, 1.25)`. Camera: stacked, and short when raised, show at least 40 yards on the play screen; the full-width rule is unchanged. [Changed: the label cap.]
4. **Score bug fit steps 10 to 12:** 10, the down segment leaves the bug for the situation strip; 11, team names become `team.<id>.code` (a new slot and data field, three designed letters); 12, 10 by 4 px timeout bars. The "never dropped" list gains: on a phone the down and distance lives in the strip, which is on every game screen but replay mode. [Changed: order, and a new code slot instead of `abbrev`, which is the nickname today and drives the midfield name.]
5. **Situation strip** (`hud.situation`, phone form): one 44 px line, side glyph 24, display 28 down, display 22 spot, side words in `type.note` `chalkSoft` when they fit, Menu at the right. On the play screen the same line stays, with the "This play" lines under it. The tracker on its own line only when it fits. [Changed: glyph size and side-word token back to DESIGN.md's; the play screen keeps the down.]
6. **Call sheet, phone form:** docked at the bottom, top corners `radius.lg`, safe-area padding; Rows as tiles in 2 or 3 columns with the pairing rule, with the play card tile's states (`surfaceRaised` at rest, `select` with the gold bar and weight 600 while held, no fill when off); notes on a note line of fixed height per menu, except off reasons and call texts; no card art. [Changed: the rest fill and the fixed note line.]
7. **Touch mode:** key hints and the legend hidden; no resting highlight; hover styles only under `(hover: hover)`; only a mouse pointer's move returns keyboard and mouse mode. Selection cues on touch are fill, bar and weight. [Accepted, with the mouse-only switch.]
8. **Touch targets:** 44 px minimum for every target; tiles and the play bar 48 px; dense table rows 44 px in touch mode. `color.surfaceRaised` gains one job: the rest fill of the phone's standalone buttons (play bar, replay controls) and call tiles, which have no key hint to show they can be pressed. [Accepted, with the token job named.]
9. **Overlays on a phone:** bottom sheets with rows pinned at the bottom; the player card placement rule (Decision 10); swipes that start within 32 px of a screen edge belong to the system. [Accepted.]
10. **Last play line and Last play sheet** (Decision 7) on phones. [Accepted.]
11. **Replay mode** (scrubber phone form): the panel on the stage, the five glyphs, 16 px in 44 px buttons, each a distinct shape (filled triangle, two bars, triangle against a bar, open round-capped chevron), as new code-drawn slots `scrub.prevMarker`, `scrub.stepBack`, `scrub.stepForward`, `scrub.nextMarker` beside `scrub.button` and `scrub.track` (both added with the scrubber's own delta if it lands first); the track 32 px in from each edge; marker settling within 8 px on release; in and out by the snap motion. Principle 9 gains: "A replay of the last play that you start yourself may move the field. It plays once, from the set to the whistle, never loops, shows no moments, and any input that changes the screen stops it." [Changed: glyph shapes and size, track inset, the exception's wording.]
12. **Moments:** under 480 px of column, `type.momentWord` shrinks to fit, never under 36 px, and a word still too wide breaks at the space nearest its middle onto two lines in the 88 px block. [Changed: the 44 px one-line floor can't fit "TURNOVER ON DOWNS" at 320.]
13. **Main menu on a phone:** the field runs up the screen in game framing under the brand, shown when at least 30 yards tall, following the game's Field rules and every other `menu.splashArt` rule; the wordmark at 44 px, on one line where it fits, else on two. Field's first line ("The one exception is the main menu") gains: "on a wide frame". [Changed: the two-line fallback, and the field rules spelled out.]
14. **Face-off band on a phone:** 140 px (pregame), 160 px (halftime and final, score at display 56 under the nickname), 120 px (week results), each half's padding 16 px, nickname floor 22 px. [Changed: padding and floor; 28 px can't fit a twelve-letter nickname at 320.]
15. **Dense tables:** the column-drop then stacked-lines rule; never a sideways scroll. [Accepted.]
16. **Viewport and chrome:** `viewport-fit=cover`; `theme-color` set to `color.bg` (#0A0D14), so the browser chrome reads as the stage. If the app manifest lands (Open question 1), its `theme_color` and `background_color` are `color.bg` too. [Accepted.]
17. **Under the floors** (added 2026-12-08, Decision 15; not yet applied, for art-director). Layout modes: a window under the stacked or short floor, but at least 80% of it, is laid out at the floor and drawn at a scale k under 1; under 80%, the too-small screen. Window too small: the second copy, "This window is too small for the field. Make it larger.", when the turned window wouldn't play; the too-small screen is never scaled. Phone floor: the fixed floors hold in layout px and draw at k. Nothing new in color, type, radius, shadow or motion.

## Desktop: what changes and what doesn't

Unchanged: every layout figure, rule and test at 800x536 and up. `layoutFor`, `playStage` and `boardLayout` give today's output for every desktop window (PH2).

Changes that reach desktop because they fix something there too:
- Hover only for a mouse (touch laptops today get stuck highlights and armed previews from taps).
- Key hints hide after a touch, return on a key (touch laptops).
- The browser's Back button does Esc in a game instead of leaving the page.
- The timeline freezes while the tab is hidden, and the replay record rebuilds on resume.
- Short laptop windows (under 536 px tall) and narrow ones (under 800 px wide) now play, in short or stacked mode, instead of showing the too-small screen. Since 2026-12-08, windows under the phone floors down to 80% of them play too, drawn at a scale (Decision 15). Desktop mode itself never scales.

Decided 2026-12-05 (Open question 4, Joseph: yes): desktop layouts with no board (1024x600 in state 1, text over 125%, one column) get replay mode too, as a small follow-up after chunk 4. It answers the scrubber's Open question 3.

## Matchup strip and scrub bar order (settled 2026-12-05, art-director)

Both want the spot right under the board: the scrub bar (docs/specs/m2-play-scrubber.md) 8 px under it, the matchup strip (docs/specs/m2-star-pip-and-matchups.md) 12 px under it.

- **Desktop:** board, 8 px, scrub bar, 12 px, matchup strip, 16 px, legend. The strip is anchored above the legend and never moves. When the bar shows, its 40 px (the 8 px gap and the 32 px row) come out of the board, as the scrubber spec already says, and the strip's 12 px is measured from the bar instead of the board. No gap figure changes: the bar keeps its 8 px, the strip its 12 px and 16 px. The board's height becomes "down to 8 px above the scrub bar when it shows, else 12 px above the strip".
- **Why:** the bar is the board's own transport control. Its playhead is the board's frame, and a control reads as belonging to the picture it moves only when it touches it; the tighter 8 px binds it to the board, the 12 px sets the strip apart as a separate block. The strip is about the next call, so it stays still while the bar comes and goes (the bar shows only on the first screen of a call). The other order would put text between a control and its picture, and move the strip 40 px each time the bar shows or hides.
- **Phones:** no conflict. The phone has no scrub bar (Decision 8, replay is a mode), so the strip sits right under the field: 12 px under it and 12 px above the call sheet (stacked), or between the Last play line and the call sheet in the side column (short). It hides in replay mode and on the play screen.
- **Recorded in:** DESIGN.md, Layout, Calling screen, Matchup strip ("Order with the scrub bar") and Layout, Phones ("Matchup strip on a phone").
- **To measure (DESIGN.md Still open):** by my estimate from docs/specs/m2-calling-screen-pass.md's figures, the strip leaves the state-1 board at 1280x720 about 173 px, under the 180 px minimum, so on the first screen of a call neither the board nor the scrub bar would show there. AC 19 of the matchup spec, run with PR #4 merged, decides it. If it holds, the fix is a designer call (for example, the strip giving up its reserved height in state 1), not a smaller board.

## Acceptance criteria

Pure and jsdom tests (test-writer) unless marked manual. "Phone sizes" means 320x480, 360x560, 360x700, 375x548, 390x660, 390x760, 412x780, 430x740, 430x860, 673x841 (a foldable opened) (upright) and 656x300, 667x330, 750x360, 800x280, 860x330 (sideways, after insets): example sizes for tests, not device measurements. Joseph's rule is that the game fits any phone, so every PH figure below holds at every one of these sizes unless it names one, and both Android Chrome and iOS Safari are test targets.

- **PH1 Mode.** `layoutMode(width, height, insets)` returns desktop iff width at least 800 and height at least 536; stacked iff not desktop, height at least width, width at least 320 and height at least 480; short iff not desktop, height under width, and the short field scale (with the 40-yard raise, Decision 4) at least 5.75; else too small. Pinned at every phone size, 800x536, 799x536, 800x535, 768x1024, 1024x768 and 1000x500.
- **PH2 Desktop unchanged.** For every window at least 800x536, `layoutFor`, `playStage`, `boardLayout` and `callingCardBox` return exactly today's values (golden cases at 800x536, 1024x600, 1280x720, 1440x900, 1920x1080), and every existing layout, board, scrubber and card-anchor test passes unchanged.
- **PH3 Stacked scale.** `s` equals (width less side insets) / 55.3; changing only the height never changes `s`; `markPx` is `max(14, 1.4 * s)` at every phone size, which is 14 wherever `s` is under 10 (every phone size but the 673x841 foldable, where `s` is 12.17 and `markPx` 17.04). Corrected 2026-12-06: it said 14 at every phone size, which contradicted Decision 4's unchanged rule.
- **PH4 Spacing at the floor.** At s 5.75, at 100% and at 125% text, the art tests pass for every formation, defense package and kick unit, goal-line fronts included: no marks overlap at the set, rings included; every mark stays inside the sidelines after the line is spread; colliding labels resolve by the named-player rule; huddles don't overlap (CB4 at 5.75). At 150% and 200% text in stacked and short modes, field labels draw at the 125% size.
- **PH5 Paint floors.** At s 5.75: yard numbers fit inside their 4-yard inset, end zone names at least 28 px fit inside the end zone, the down tag clears the yard numbers.
- **PH6 Visible yards.** Stacked play screen at least 40 yards at every phone size at 100% text; short at least 50, or at least 40 where the 40-yard raise applies (800x280).
- **PH7 One field.** In stacked and short modes, whenever the calling screen shows the board, through a scripted call, snap, play, hold and return: the field canvas is never hidden, its `s` never changes, the line of scrimmage stays at least 1 yard inside the board's top and bottom edges, with its down tag on the board, on every calling frame with the board's own camera (lineups and previews; stacked: "Chunk 3 rulings" R16), the line of scrimmage stays inside the field's visible rect on every frame of the snap, and the ball the frame draws (respots included, R16) stays inside it on every frame of the return and on the resting whistle frame; the line of scrimmage also stays inside it on every frame of the return whenever it is inside both the play's last frame and the board's whistle frame. In short mode the camera doesn't change at the snap or the return either ("Chunk 3 rulings" R12). (Amended 2026-12-07, "Chunk 3 rulings" R15: it asked for the line of scrimmage on every frame of both transitions, which no camera can give after a long play.)
- **PH8 Board and fit steps.** Stacked calling shows the board iff its height is at least 19 yards at its `s` and text is at most 125%; when it doesn't fit, the fit steps apply in the listed order and stop at the first that fits (each step tested by forcing heights).
- **PH9 Targets.** On every phone screen state at every phone size, every element that takes a pointer has a hit area at least 44 by 44 CSS px; call tiles are at least 48 px tall.
- **PH10 Tiles.** Pairing (amended 2026-12-06, "Chunk 2 build rulings" R3): a tile shares a line iff its label fits the cell on one line, its personnel line on one line, and its off reason in at most two lines; formation, package and off tiles take the play card's two-line form; order is key order; no tile has `scrollWidth > clientWidth`; at 150% and 200% one tile per line. Tiles at rest have the `surfaceRaised` fill, off tiles none. The note line's height is the same before, during and after a hold on every menu (no tile moves while a finger is down).
- **PH11 Thumb.** In stacked calling at every upright phone size, every tile of every call screen has its top at least `min(0.45 * H, H - 363)` px below the visible top, H the visible height: the bottom 55%, or within 363 px of the bottom, whichever reaches higher (a designed proxy for reach, not a research figure). Restated 2026-12-06 ("Chunk 2 build rulings" R3) and confirmed by Joseph the same day; the old form, the bottom 55% at every height, is retired.
- **PH12 Tap and hold.** A touch press and release on one tile picks it through the same path as its key; release on another tile or off the sheet picks nothing; `pointercancel` picks nothing; while held, the board's frame equals the desktop hover preview for that row (CB2 parity).
- **PH13 Misfire guard.** In touch mode, a press starting within `touch.rowGuardMs` of the calling screen appearing picks nothing; a press after it picks; keys are never guarded; the value comes from `data/ui/motion.json`, not a literal.
- **PH14 No touch hover.** With `pointerType` "touch", no compatibility mouse event moves the highlight or arms a preview; hover CSS rules live only under `(hover: hover)`.
- **PH15 Input mode.** After a touch press, key hints, the legend and the resting highlight are hidden; after a non-modifier key press they return; neither changes the layout mode.
- **PH16 Touch-only game.** A scripted game with only touch pointer events at 390x660 and at 750x360 goes from the main menu to the box score through: both toss outcomes, a kickoff each way, a penalty choice, a challenge, a timeout, Same call and Earlier call, the Last play sheet, Copy details, the game log, a player card with paging, replay entered from the Last play sheet's Replay row once with the Last play line shown and once with it hidden (by the strip's Last play button), then play, pause, both steps, both marker jumps, drag and Done, speed, skip, pause, settings, Quit and Continue. Extends M2 F1.
- **PH17 System back.** In game mode, `popstate` does exactly what Esc does on that screen; with no game, the app pushes no history entry. **Second half superseded 2026-12-28** by docs/specs/m2-close-and-back.md (CB11 to CB17).
- **PH18 No traps.** In game mode the document doesn't scroll (`scrollHeight == clientHeight`); `html` and `body` have `overscroll-behavior: none`; the viewport meta contains `viewport-fit=cover` and contains neither `maximum-scale` nor `user-scalable=no`. No CSS rule sets `touch-action: none`: buttons use `manipulation`; a control that takes a one-finger drag or slide (the scrub track on desktop and in replay mode, call tiles) uses `pinch-zoom`, or `pan-y pinch-zoom` where its container scrolls. (Amended 2026-12-06, "Chunk 3 rulings" R7, to state what the chunk 1 test already holds.)
- **PH19 Safe areas.** Every safe-area inset is counted once, and no text, target or field content sits inside one: the top band's content starts under the top inset; the call sheet's content and the play bar end above the bottom inset (the sheet's fill may run under it); in short mode the side insets come off the usable width (Decision 4; Layout, Short), so the field column and the side column both lie inside them, and no side inset is counted a second time inside either column. Manual: checked on a notched iPhone upright and sideways both ways. (Reworded 2026-12-06: it named a CSS mechanism, padding with `env(safe-area-inset-*)`, where the requirement is the inset counted once.)
- **PH20 Rotation mid-play.** A resize from 390x660 to 750x360 at time t of a live play: the timeline's t continues without restarting or jumping more than one frame; the ball stays inside the field rect (`followCamera` at the new visible yards); no game state changes; a held tile picks nothing.
- **PH21 Hidden tab.** `visibilitychange` to hidden at t, 10 s hidden, then visible: the play resumes from t (the timeline advanced by under one frame across the gap). The same for a moment hold and a toss auto beat. On desktop too.
- **PH22 Replay rebuild.** After a reload and Continue, with the save's replay hint (`replay`, Decision 12), the replay record exists and its frames at sampled t equal the uninterrupted session's frames (golden), kick tries included. With no usable hint (no field, a field that fails `saveReplaySchema`, or a hint whose `plays` doesn't match the log's last play), the record exists and equals those frames only when every way the play could have been drawn gives the same frames from the set on; otherwise, and on a kick try, there is no record and the phone's Replay row is off with "No replay for this play." A rebuild that fails gives no record and no error screen. (Amended 2026-12-07, Joseph's save decision: it said "when the last play event carries what `timeline()` needs".)
- **PH23 Replay mode.** The Last play sheet's rows are Copy details, Game log, Replay, Back, in that order, in stacked and short, and the Last play line has no Replay control in any form. The Replay row, and R on the calling screen or with the sheet open, open the mode and start at `setAt`; the sheet is gone on the mode's first frame. The buttons do exactly R, `,`, `.`, `<` and `>`; a release within 8 px of a tick settles on its marker; Done and system back return to the calling screen, never the sheet, and restore the exact resting frame and its camera (the whistle frame's follow camera, or `boardCamera` on a lineup; R15), with focus on the Last play line or, when it is hidden, the strip's Last play button. With no record (before the first play, and after a resume whose event can't rebuild it) the row is off, not hidden, with its reason ("No replay for this play." for a play with no record), and Back doesn't move. Under reduced motion the row is on and the mode shows stills. PS9 (no side effects) and PS17 (reduced motion) hold in the mode. (Amended 2026-12-06, Open question 9.)
- **PH24 Player card.** At every phone size the card's rect never intersects the tapped mark's rect, is at least 240 px tall whenever either side of the mark allows it (else it fills the taller side, the top side measured from under the bug, with its header and footer pinned and its body scrolling; amended 2026-12-06, "Chunk 2 build rulings" gap 1), and has working Previous, Next and Back; a sideways swipe pages.
- **PH25 Phone bug.** At every phone width, and in the short side column at its minimum, the bug fits one 48 px row, with the worst case (the widest `team.<id>.code` pair, two-digit scores, the possession glyph, and the widest period word of "OT", "END 1ST" and "END 3RD"); the fit steps run in the order 10 (down out), 11 (codes), 12 (bars), then 13 (period under the clock), 14 (6 px cell padding, 8 by 4 px bars) (added 2026-12-06, "Chunk 2 build rulings" R1; no step shrinks the score), and stop at the first that fits; score, period, clock and both team names are always visible and never cut; full nicknames are used whenever they fit; the down and distance shows in the strip on every phone calling and play screen. If 320 overflows, the test reports the width (DESIGN.md's rule).
- **PH26 Moment words.** At every phone width every moment word, "TURNOVER ON DOWNS" included, fits its block at 36 px or more without clipping, on one line or broken at the space nearest its middle, inside the 88 px block.
- **PH27 Floors.** At 320x480, 656x300 and 800x280 a full scripted game plays; a window under Decision 15's last floor shows the too-small screen with its copy (PH40). Amended 2026-12-08 (Decision 15): it said one pixel under the stacked floor, or a short window whose scale falls under 5.75, shows the too-small screen. Those windows now play at k under 1, so the pinned App cases move from too small to played: 653x300 short (k 0.998, layout 654x300.46), 640x300 short (0.979, 654x306.56), 800x229 short (0.996, 803.49x230), 600x280 short (0.917, 654x305.2), 319x480 stacked (0.997, 320x481.5), 320x479 stacked (0.998, 320.67x480). PH1 is unchanged: `layoutMode` still gives too small at those sizes, and the App now runs it on the layout window.
- **PH28 Look.** No gradient (the `under-the-lights` gradient test passes); every phone form uses only tokens; no literal duration (PH13 included).
- **PH29 Menu screens.** At every phone size and text size, no menu-mode screen has horizontal overflow; rows sit at the bottom when the content is shorter than the screen; the main menu field shows in stacked mode iff it is at least 30 yards tall and text is under 150%, and its loop attacks up; the wordmark is one line only where it fits at 44 px, else two lines at 44 px, never smaller; the face-off nickname is never under 22 px, never wrapped or cut, at 320 with the longest nickname in the league, or, when either nickname fails at 22, both halves show their codes. Amended 2026-12-08 ("Chunk 5 rulings"): the wordmark is 44 px at every text size, a fixed size (R17); the codes (R18); every phone sheet and menu-mode title is 44 px times `min(text scale, 1.5)` (R19).
- **PH30 Tables.** No dense table scrolls sideways at any phone size or text size; overflow becomes stacked lines.
- **PH31 Reduced motion.** Every phone transition is 0 ms; the field's height change and camera move are cuts.
- **PH32 Perf (manual, engineer).** Frame times of a play and of a replay drag on Joseph's phone go in docs/PERF.md, against 60 frames a second.
- **PH33 Device playtest (manual, playtester).** On Joseph's Android phone in Chrome: one full game upright and one-handed, one half sideways, one call taken mid-play and one app switch mid-play, and one half with the phone's system font size at its largest setting. On an iPhone in Safari (a borrowed phone, or the simulator for layout only): one half. Chrome's device emulation at 320, 360 and 430 wide for layout, never for feel. The checklist: every PH16 action by thumb; no accidental pick; no text cut; the field reads at a glance; back, pull to refresh and rotation never cost a play; the game installed from Chrome's menu opens without the browser bars (PH34). Questions for Joseph (2026-12-05 decisions): did he find hold to preview on his own (P2); does a tap that calls a play feel flat without a buzz (Open question 3); after the first half, did he find replay, and how (Open question 9); after the game, was it fun (Open question 5). Notes go in the playtest log.
- **PH34 Install (added 2026-12-05, Open question 1).** The page links a web app manifest with `display: standalone`, `theme_color` and `background_color` #0A0D14 (`color.bg`), and icons from `app.icon`, one of them maskable; the `theme-color` meta is #0A0D14. Manual, in PH33: on Joseph's Android, Chrome installs the game and it opens in its own window with no browser bars, and the field gains the bars' height (measured, in docs/PERF.md beside PH32).

Added 2026-12-08 for Decision 15. "Covered sizes" means the nine windows in Decision 15's table. Figures are rounded to the shown places; tests compare to 1e-6 against the formula.

- **PH35 Fit window (pure).** A pure function of the window and its insets returns the mode, k and the layout window with its insets. Where `layoutMode` on the window is not too small, k is exactly 1 and the layout window and insets are the inputs, unchanged. Where it is too small: upright usable windows take the 320x480 floor, sideways ones 654x230; k is `min(usable width / floor width, usable height / floor height)`; the layout window and insets are the inputs divided by k; and `layoutMode` on the layout window returns the mode. Pinned: 280x653 gives stacked, k 0.875, 320x746.29; 640x290 gives short, k 0.979 (640/654), 654x296.34; and the other seven covered sizes as the table gives them. With insets: 280x653 with a 24 px top inset gives k 0.875 and a 27.43 px top inset in the layout window, and the usable layout width is exactly 320.
- **PH36 The floors hold in layout px.** The PH sizes list gains the covered sizes' layout windows (320x746.29, 333.91x480, 320x622.22, 654x296.34, 654x265.69, 654x310.88, 654x240.37, 320x480, 655x230). PH3, PH6, PH8, PH9, PH10, PH11, PH24, PH25, PH26, PH29 and PH30, and R8's strip test, pass at each of them in layout px, with no new fit step. Any failure there is a failure at a floor these tests already cover.
- **PH37 Unchanged where it passes.** At every size Decision 1 already plays (every PH size; 412x780, 915x330, 375x553, 667x300, 393x659, 852x330, 360x620, 740x300, 744x1133; PH2's desktop goldens), the App's `onResize` gives the same `layoutModeNow`, `layoutNow`, `phoneGeo` and `shortGeo` as before this decision (golden, deep equal), `phone-desktop.golden.json` doesn't change, the page root has no scale class, no `transform` and no new inline style, and `--safe-*` are `env()` as today. Every existing layout, board, scrubber and card-anchor test passes unchanged.
- **PH38 One scale, applied once.** At 280x653 and 640x290: the page root carries `scale(k)` with origin top left and is sized to the layout window; `#too-small` is drawn at scale 1. `app.ts` reads `window.innerWidth` and `innerHeight` only in the one layout-window function (source test). Every canvas's backing store is its CSS size times the pixel ratio times k. A touch at window point (x, y) picks what a touch at layout point (x / k, y / k) picks: a mark tapped at its drawn center opens that player's card, and a tile tapped at its drawn center picks that tile. With the same game state and measured heights, the stacked fit step, Last play form, tile pairing and board rect at 280x653 equal those at 320x746.29 in layout px, and the short fit at 640x290 equals the one at 654x296.34.
- **PH39 Safe areas under the scale.** At 280x653 with a 24 px top inset and a 20 px bottom inset, and at 640x290 with 30 px left and right insets: each inset is counted once (PH19), in layout px as `env() / k`; the inset probe reads window px; drawn at k, no text, target or field content sits inside an inset.
- **PH40 The last floor and its copy.** `FIT_SCALE_MIN` is 0.8, one constant. Upright: 256x384 plays stacked at k 0.8; 255x384 and 256x383 are too small. Sideways: 524x184 plays short at k 0.8; 523x300 and 600x183 are too small. Copy: 240x560 (turned, 560x240 would play) shows "This window is too small for the field. Make it larger, or turn your phone."; 300x300 and 200x150 show "This window is too small for the field. Make it larger." (this amends the chunk 1 pin at 300x300); 500x300 (turned, 300x500 would play) shows the turn copy. The too-small screen has no scale.
- **PH41 Small-screen feel (manual, playtester, with PH33).** On Joseph's Android in Chrome, the page forced to k 0.875 and then 0.8 by a `fitScale` query parameter (read once at load, linked from nothing, the page laid out at the floor and drawn at that k, centered in the window), so the game is drawn at the physical size a smaller phone would give it; browser zoom can't do this, because it enlarges the CSS pixel. One quarter upright at each k, one quarter sideways at 0.87. Notes: every pick he didn't mean and every tap that hit nothing; whether the field labels, the why line and the bug read at arm's length (P5). On a borrowed small phone instead, if one exists. Chrome device emulation at 280x653, 320x460, 568x270, 640x290, 256x384 and 524x184 for art-director's screenshots, never for feel. If 0.8 fails, `FIT_SCALE_MIN` rises to the smallest k that passed, and the sizes it drops go to Joseph.

## Build order

Each chunk ships on its own, passes the tests, and gets an art-director look on phone screenshots (390 upright, 750 sideways, 320 upright, at 100% and 200%, grayscale and the three simulations).

1. Foundations (helps desktop too): viewport meta, `layoutMode`, safe areas, no page scroll, hover scoping, input mode, system back, the hidden-tab freeze, the replay rebuild.
2. Stacked game screens: phone bug, strip, the persistent field and its snap motion, the docked sheet with tiles and hold preview, the play bar and misfire guard, the Last play line and sheet, player card placement, overlays as sheets, the toss stage.
3. Short game screens: the same parts in the side column.
4. Replay mode, after PR #4 merges. Then, as a small follow-up (Open question 4), replay mode on desktop windows with no board.
5. Menu-mode screens: main menu field, pregame, intro, halftime and final, box score and log tables, settings and controls.
6. Franchise and team select phone rules land with those screens' builds; their specs gain a line pointing here.
7. Install as an app (Open question 1): the manifest, `theme-color` and `app.icon` (PH34). It can land with chunk 1 or any later chunk, but before the gate.
8. Under the floors (Decision 15, PH35 to PH41), after chunk 4 and before the gate. It touches `layout.ts` (the pure fit function and `FIT_SCALE_MIN`), `viewport.ts` (the second copy), `app.ts` (the window, rect and pointer reads), `animator.ts` and `splash.ts` (backing stores) and styles.css (the scale, `--safe-*`, the `vw` and `vh` sizes). Never `field.ts`.

Gate (Joseph, 2026-12-05, Open question 5): the M2 gate includes a phone. PH33 and PH34 on his Android in Chrome, then one full game he plays on his phone and calls fun, recorded in the playtest log.

Docs to follow: DESIGN.md (the delta, art-director: done 2026-12-05; "Waits on PR #4" done 2026-12-06); docs/ASSETS.md rows for the four new glyphs and `app.icon` (done 2026-12-05, to be made); `data/teams/names.json` and the pipeline's real-name check for `team.<id>.code` (schema change approved by Joseph 2026-12-05; engineer); the scrubber spec (phone replay mode, and its Open question 3, answered yes by Open question 4: done 2026-12-06, a pointer to this spec); m2-calling-screen-pass.md U1 (the board minimum is 19 yards, stated in yards: done 2026-12-05); m2-game-entry-and-coin-toss.md (the stacked and short card replaces its calling-layout fallback: done 2026-12-05); docs/PERF.md (PH32, PH34). `touch.rowGuardMs` in `data/ui/motion.json`: approved by Joseph with this spec on 2026-12-05 (docs/DECISIONS.md, "Phone layout: the game thrives on any phone"). For Decision 15: DESIGN.md Layout modes, Phone floor and Window too small (delta 17, art-director), and a docs/DECISIONS.md entry for Joseph's 2026-12-08 goal (lead).

## Questions for Joseph (all decided 2026-12-05)

Joseph approved the recommendation on every question on 2026-12-05. Each answer is under its question; the reasoning is kept as it was put to him. Question 9 (getting into replay when the Last play line is hidden) came later and is at the end of this spec, decided 2026-12-06.

1. **Install as an app?** A web app manifest lets the game run from the home screen with no browser bars. On Android, Chrome offers to install it from the menu and opens it in its own window (to check, Platform facts); iOS Safari's Add to Home Screen does the same. Because the game page never scrolls, the browser's bars never collapse (Decision 11), so this is the only way to get their room back: about 100 px more field (my estimate, to measure). It needs an icon set (art-director, ASSETS: one new `app.icon` slot, flat, no gradient, on `color.bg`, with Android's maskable safe zone) and touches deploy. Recommendation (art-director review): yes, and raise it from "after chunk 2" to part of this milestone's phone gate, since Joseph's phone is Android, where installing is a first-class path.
   **Decided 2026-12-05: yes, and part of this milestone's phone gate.** `app.icon` is a DESIGN.md art slot with a to-be-made row in docs/ASSETS.md; the build is chunk 7 and PH34.
2. **How a phone previews a play before calling it.** My design: a tap calls at once, holding a row shows it on the field first, sliding off cancels. The alternative: the first tap previews and a second tap calls, which is safer and easier to discover but adds a tap to every call (about 150 a game). Recommendation: hold to preview, checked by P2 in the playtest. If you don't find it on your own, the fallback is a setting for "tap twice to call", not a default.
   **Decided 2026-12-05: hold to preview, tap to call.** "Tap twice to call" exists only as a fallback setting, and only if the phone playtest shows he doesn't find the hold (P2). Note for then: Settings is at its 7 choices (Decision 13), so the fallback setting needs a slot the same way an off switch for haptics would; that comes back to him with the playtest result.
3. **Haptics.** Your phone is Android, where Chrome can vibrate (to confirm), so you would feel them; iPhones would not. The blocker is Settings: it has no room for an off switch, so adding one means merging two settings rows. Recommendation: none for this pass; in the phone playtest, say whether a tap that calls a play feels flat without a buzz. If yes, a short buzz on a pick and on a score, with an off switch, as a small follow-up.
   **Decided 2026-12-05: no haptics this pass.** The phone playtest asks whether calls feel flat without a buzz (PH33).
4. **Bring replay mode to desktop windows that have no board?** It answers the scrubber's open question 3 (1024x600 and large text get no replay today). Recommendation: yes, after chunk 4, as a small follow-up.
   **Decided 2026-12-05: yes, as a small follow-up after chunk 4** (Build order, chunk 4).
5. **Does the M2 gate include a phone?** Recommendation: yes. Passing needs PH33 and one full game you play on your phone and call fun, in the playtest log.
   **Decided 2026-12-05: yes.** The gate is PH33 (with PH34), plus one full game he plays on his phone and calls fun, in the playtest log (Build order, Gate).
6. **Which phones?** Answered 2026-12-05: Joseph plays on an Android phone, and the rule is "It shouldn't matter. It should fit any phone." There is no target model. The PH sizes cover 320 to 673 upright and 656 to 860 sideways, and PH33 runs on his Android in Chrome with one iPhone half.
   **Decided 2026-12-05: any phone, no target model; PH33 runs on his Android in Chrome first.** Still open: whether anyone can lend an iPhone for PH33's iPhone half, or the simulator stands in for layout only.
7. **Short team codes** (added by art-director). The phone bug needs a three-letter code per team ("LAN" for the Lanterns), because twelve-letter nicknames can't fit at 320 wide. The game has none today. Adding them is a data change to `data/teams/names.json` (ask first), and the codes must pass the real-league check. Recommendation: yes, designed from the nickname.
   **Decided 2026-12-05: yes.** `team.<id>.code`, three letters designed from the nickname, a new field in `data/teams/names.json` that passes the pipeline's real-league check. Joseph approved this schema change with the spec.
8. **Large system font on Android** (added by art-director). If Chrome on Android zooms the page to follow the phone's font size, a 360 px phone at a larger font becomes narrower than 320 CSS px and would get "This window is too small". Measure first (PH33). If it happens, the choice is: lower the phone field floor toward the 5.25 px per yard the main menu field already uses (marks get more crowded, PH4 reruns there), or accept the too-small screen at the largest Android font sizes. Recommendation: lower the floor if PH4 passes at 5.25, because "fits any phone" includes phones set to large text.
   **Decided 2026-12-05: lower the phone field floor toward 5.25 px per yard if PH4 passes there.** If PH4 fails at 5.25, it comes back to him.

## Art-director review (2026-12-05)

Verdict: approved with changes. The direction is right and stays inside DESIGN.md: one field that never leaves, chalk and flat surfaces, gold only as the cursor, no gradient, no new color, font, radius or shadow, and the seven-choice cap intact. At 390 wide a 14 px mark is about the size, at arm's length, of an 18 px mark on a laptop, so the field reads at a glance if the spacing rule holds at the floor (PH4). Edits I made, each named by the rule it serves:

1. Short floor (Decision 1, 4, PH1, PH6, PH27, delta 1): the draft's 640x300 gave 5.50 px per yard, under its own 5.75 floor. The short floor is now set by scale, and the field may show down to 40 yards so 360-class Androids can play sideways (Decision 3, WCAG 1.3.4).
2. "The field never leaves" (Decision 2, PH7, snap section): scoped to when the board shows; fit step 5 and large text use DESIGN.md's "Without the board" transitions; the field's top edge motion is stated.
3. Field labels (Decision 4, PH4, delta 3): on phones, mark labels and tags cap at 125% text, like the bug's `--bar-scale`; at 200% the spacing rule can't fit a goal-line front. PH4 now runs at 125% and checks marks stay inside the sidelines.
4. Bug fit order (Decision 14, PH25, delta 4): the down leaves first, then codes, then smaller bars, so real nicknames survive where they fit. Codes are a new `team.<id>.code`, because `abbrev()` is the nickname today and draws the midfield name.
5. Play-screen strip (Decision 9, layout, budgets, delta 5): keeps the down line, with the This play lines under it, so the down and distance is never off screen (DESIGN.md HUD, "never dropped"). Costs about 6 yards of field.
6. Strip details (delta 5): side glyph 24 px and side words in `type.note`, DESIGN.md's existing sizes, not new ones.
7. Tiles (layout, PH10, delta 6): `surfaceRaised` at rest with the play card tile's states, because without key hints nothing marks where a target ends (Principle 6's play card exception, extended, not a new surface).
8. Note line (layout, PH10, delta 6): fixed height per menu, so a wrapping note can't move tiles under a held finger.
9. Input mode (Decision 6, delta 7): only a mouse-type pointer move returns keyboard mode; legacy mouse events from a tap would flip it back.
10. Token job (delta 8): `surfaceRaised` gains the phone's button and tile rest fill, named, not implied.
11. Moments (play screen, PH26, delta 12): floor 36 px with a two-line break; the 44 px one-line floor can't fit "TURNOVER ON DOWNS" at 320.
12. Replay (layout, delta 11): five distinct glyph shapes (the draft's step `>` read as play), 16 px, round caps; track 32 px from the edges so a drag isn't taken as the system back swipe; mode in and out by the snap motion; strip line type; Principle 9 exception worded.
13. Player card swipe (Decision 10, delta 9): swipes from the screen edge belong to the system.
14. Main menu (screen table, PH29, delta 13): wordmark on two lines when one doesn't fit (one line needs about 360 px); the portrait field's rules spelled out.
15. Face-off (screen table, PH29, delta 14): 16 px padding and a 22 px nickname floor; "BADGERHOUNDS" at 28 can't fit a half at 320.
16. Android (Decisions 11 and 13, accessibility, platform facts, PH33, Open questions 1, 3, 6, 7, 8): Joseph's phone is Android. The haptics answer stays "none in this pass", but the reason is now the missing off switch, not iOS. Installing as an app moves up, because the never-scrolling page keeps the browser bars up all game. PH33 runs on his Android first. Phone sizes now span 320 to a 673 px foldable and five sideways sizes.

Figures marked "my estimate" (wordmark, moment word and nickname widths, the bug at 320) come from Barlow Condensed's rough cap width, not from measuring the font. The PH tests measure them; where a test fails, report to art-director rather than add a fit step.

## Waits on PR #4 (art-director, 2026-12-05)

Done 2026-12-06 (art-director). PR #4 merged into m2/playable and m2/playable into this branch (2ba8567); items 1 to 12 are applied to DESIGN.md, docs/ASSETS.md and docs/DESIGN_HISTORY.md. Differences from the list as written: item 5's `touch-action: none` became `touch-action: pinch-zoom` ("Chunk 3 rulings" R7); item 1's sentence names "input never waits" for the misfire guard's exception, because "One exception to the last" no longer pointed at it once the replay sentences sat between them; item 10's board, bar and strip item now waits on the strip's build, not on PR #4.

DESIGN.md got every delta item on 2026-12-05 except the parts of item 11 that build on the play scrubber's DESIGN.md text, which is on m2/play-scrubber (PR #4) and not on this branch. When PR #4 merges into this branch, or this branch into one that has it, art-director adds exactly these:

1. **Principle 9.** PR #4 adds "except a replay of the last play that you start yourself, which stops at the whistle" to "nothing moves while you read a menu". Replace that clause with delta 11's sentence: "A replay of the last play that you start yourself may move the field. It plays once, from the set to the whistle, never loops, shows no moments, and any input that changes the screen stops it." One reconciling change: "from the set" becomes "from the playhead (the set when it rests at the whistle)", because the desktop bar replays from the playhead. The meaning Joseph approved is unchanged. Keep this branch's misfire-guard sentence after it.
2. **Layout, Calling screen, order.** PR #4's scrub bar bullet ("Left column, under the board: the scrub bar ...") goes between the board bullet and the Matchup strip bullet, as "Matchup strip and scrub bar order" settles. PR #4's diagram line "[>] scrub bar: the last play" stays under the board.
3. **Layout, Calling screen, board height.** The two branches both edit this sentence. It becomes: "Height: what is left down to 8 px above the scrub bar when it shows, else 12 px above the matchup strip. It never adds height to the screen." The "What it draws" sentence keeps this branch's pip text.
4. **`scrub.button`, phone form.** Add to PR #4's button text: "On phones (replay mode): 44 by 44 px, a 16 px glyph; play is a filled triangle pointing right and pause two filled bars, each distinct from the step chevrons and the marker glyphs (Layout, Phones, Replay mode)."
5. **`scrub.track`, phone form.** Add to PR #4's track text: "On phones (replay mode): a 44 px tall touch area, its ends 32 px in from the screen edges, `touch-action: pinch-zoom` on the track (applied as `pinch-zoom`, not the `none` first written here; R7), and on release a playhead within 8 px of a marker tick settles on the marker."
6. **Layout, Phones, Replay mode.** Replace its last sentence ("The track, the playhead and the play or pause button take their look from `scrub.track` and `scrub.button`, which arrive with PR #4 ...") with: "The track, its ticks and playhead, and the play or pause button are `scrub.track` and `scrub.button` in their phone form (Layout, Calling screen, scrub bar)."
7. **Legend.** PR #4 adds "While the scrub bar shows, the calling screen's legend adds 'R Replay' and ', . Step' after 'M Player cards' ...". Merge it with this branch's text in this order: the scrub keys after "M Player cards", then the pip entry 24 px after the last key hint, then the touch-mode sentence (key hints hide, the pip entry stays, phones have no legend row).
8. **Motion, Play animation.** PR #4's Replay bullet stays as written, plus: "On phones the replay runs in replay mode (Layout, Phones), not on the board."
9. **Art slots.** Merge PR #4's `calling.board`, `scrub.button`, `scrub.track` line and this branch's `scrub.prevMarker`, `scrub.stepBack`, `scrub.stepForward`, `scrub.nextMarker` line into one line, and drop the parenthetical "`scrub.button` and `scrub.track` arrive with PR #4".
10. **Still open.** Keep PR #4's "Replay under reduced motion" item. This branch's item on the board, the bar and the strip at 1280x720 (AC 19 with PR #4 merged) gets measured then.
11. **docs/ASSETS.md.** PR #4 adds a built row for the `scrub.button` glyph (32 px button, 12 px glyph). Its notes gain: "Phone form (replay mode): 16 px glyph in a 44 px button, play and pause as in DESIGN.md Layout, Phones." The four new glyph rows and `app.icon` are already on this branch.
12. **docs/DESIGN_HISTORY.md.** One line under this branch's 2026-12-05 phone entry: "Items 1 to 11 of 'Waits on PR #4' applied on (date) when PR #4 merged."

## Chunk 2 build rulings (2026-12-06)

Art-director, from the engineer's headless Chrome measurements of chunk 2 (the stacked game screens) and the seven places where the spec left the engineer to guess. Each ruling names the rule it serves. Figures marked "by estimate" come from rough advance widths of Barlow Condensed and Inter, not from the fonts. The tests measure them. If a measurement still fails after a ruling, it comes back to art-director; nobody adds a step. DESIGN.md carries the matching rules (Layout, Phones; HUD, Score bug), and docs/DESIGN_HISTORY.md logs them. Where this section disagrees with an earlier part of this spec, this section wins. PH10, PH11, PH24 and PH25 are amended to match.

### Failures

**R1. The phone bug at 320 (PH25; DESIGN.md HUD, "report the width to art-director").** Measured: 352 px after step 12, against 304 px of room (320 less 8 px of band padding each side). Two more phone-only steps follow step 12, stopping at the first that fits. (Step 15 below was dropped on 2026-12-06 after the build measured; see "Follow-up rulings".)

- **13. The period moves under the clock.** It goes right aligned into the line the clock state word left empty at step 2, at its own size (`type.bugPeriod`, `chalkSoft`). The game segment becomes two lines, clock over period, about 36 px of the 48, the way the plate already stacks its name over its bars. This saves the period's width plus its 6 px gap: about 20 px with "OT", 26 with "2ND", and more with "END 3RD". It goes first because nothing gets smaller, and the clock stays where it was.
- **14. Tighter cells and shorter bars.** Every cell's side padding drops from 8 px to 6 px (both plates, both score boxes and the game segment: 20 px in all). The timeout bars become 8 by 4 px with 2 px gaps, so a set is 28 px. That saves 6 px per plate where the bars, not the code, set the plate's width.
- **15. Dropped.** It was a smaller score (display 700 28 px), held in reserve. The build fits by step 14, and two pinned tests forbid shrinking the score, so it is not a rule.

Measured after the build: the worst case fits at step 14 at 320 (288.8 of 304 px) and at step 13 at 360 (320.8 of 336) and 390 (320.8 of 366), with real nicknames fitting at step 11 at 390. If 320 ever overflows after step 14, PH25 reports the width again. There is no further step without art-director, and the score is never the step.

Not taken:
- Dropping the possession slot from the box without the ball: the bug would change shape when the ball changes hands.
- A two-row bug: PH25 requires one 48 px row.
- Hiding the period: it is never dropped.
- Reordering steps 10 to 12: Joseph approved that order, so the new steps only append.

PH25's worst case gains the widest period word, "END 1ST" or "END 3RD" (`moment.periodEnd`).

**R2. The strip at 320 with both buttons (Decision 5; Menu must stay visible).** By estimate, the strip needs about 357 px against 296 when it carries the Last play and Menu buttons. (Steps 4 and 5 added 2026-12-06, "Chunk 3 rulings" R8, after 125% text measured 365 px.)

- Menu is pinned at the right end and never moves or hides. The Last play button sits right before it, 6 px apart (the targets' spacing). The free space goes before the buttons as a flexible margin. The built gap element adds a second 8 px gap, so it goes.
- The strip's own fit steps apply on every phone strip, in order, stopping at the first that fits:
  1. The side words are visually hidden (as built).
  2. The side glyph hides. The board's marks and the sheet's breadcrumb ("Offense: ..." or "Defense: ...") still say your side, and the side words stay for screen readers.
  3. The down drops from display 700 28 px to display 700 22 px, the spot's size.
- The down, the spot, Menu and the Last play button never hide and are never cut.
- By estimate, step 3 brings the realistic worst cases ("3RD & GOAL" with "OPP 9", or "2ND & 10" with "OWN 38") to about 280 px of 296. If a strip still overflows after step 3, report its width.
- At 390, with both buttons, the strip fits at step 1 (about 355 px of 366), so 390 keeps the 28 px down.
- The Last play button shows when the Last play line is hidden, and only then (R5).

**R3. Thumb reach at 390x660 (PH11).** Three changes.

- **Two-line tiles.** Call tiles take the play card tile's two-line form (DESIGN.md Play cards): the label on top, then a bottom line in `type.small` `chalkSoft`. On formation and package tiles the bottom line is the personnel line, which is no longer a note measured on the label's line. On an off tile it is the reason. When a tile is held, its bottom line turns `chalk`, as a selected row's note does. A tile with a bottom line has 8 px of top and bottom padding instead of 10, so it is about 55 px tall with one bottom line and about 72 px with two. The 48 px minimum holds.
- **Pairing (replaces PH10's first sentence).** A tile shares a line when all three hold, each measured as drawn at the current text scale: its label fits the cell on one line, its personnel line fits on one line, and its off reason fits in at most two lines. A spelled-out call (Same call, Earlier call) is a label, so it pairs only when it fits on one line. A line is as tall as its tallest tile. The shorter tile stretches, with its label centered.
  - By estimate, every formation, package and off tile pairs at 320 and at 390 at 100% text. "1 RB, 3 WR, 1 TE" is about 110 px wide, and the cell's text width is about 155 px at 390 and 120 at 320. "4th down or last 2:00 only" takes two lines at either width.
- **Reach compaction.** This is short mode's tile step, brought to stacked mode. If a tile's top still sits above the reach line, tiles drop to 44 px tall with 4 px between lines, and two-line tiles get 6 px of top and bottom padding. That is still the 44 px target.

By estimate at 390x660:
- Play type loses a line, and its first tile's top moves from 280 px to about 310, against a limit of 297.
- Formation pairs onto five lines, with its first tile at about 313.
- Neither needs compaction.

**PH11, restated.** Every tile's top is at least `min(0.45 * H, H - 363)` px below the top of the visible area, where H is the visible height. In words: the tile is in the bottom 55% of the screen, or within 363 px of its bottom (55% of 660, the reach the old proxy gives at 390x660), whichever reaches higher.
- Why: a thumb reaches a distance, not a share of the screen. At 480 px tall, the old proxy asks for seven choices in 264 px, and with tiles of 44 px or more plus a note line, none fit (by estimate, the best case is about 280 px). Yet a 480 px screen is within reach from end to end.
- From 660 px tall and up the figures don't change.
- By estimate at 320x480 with compaction, Play type's first tile sits at about 158 px and Formation's at about 161, against a reach line of 117.
- Joseph confirmed this form on 2026-12-06, choosing the fixed distance from the bottom over the share of the screen. The build is tested against it, and tiles are never made shorter than 44 px to meet it.

**The note line.** It no longer holds an off tile's "Label: reason." text, because the reason is already on the tile. A held off tile shows its description, like any tile.

What remains at 390x660: by estimate, the Play type sheet still takes about 386 px. That leaves about 173 px for the Last play line plus a 134 px board, so the first screen of a call runs at fit step 3 or 4 on that size. The fit steps are working as written. P4 (does the player still read the why) decides in the playtest whether it comes too early.

**R4. "This play" lines (DESIGN.md: nothing truncates, no cut words).**
- Each call wraps instead of clipping. Wrapped lines use a hanging indent, so they line up with the text, not under the glyph (14 px plus 6 px).
- The block takes its measured height, set at the snap from the two calls, and never changes during the play. That is 42 px for two one-line calls, and up to 84 px at 100% text when each call takes two lines.
- The field's top edge moves to the block's bottom, as before.
- Type: `type.note` at `min(textScale, 1.25)` (gap ruling 6). If the block at 125% would leave the play screen under 40 yards, its type drops to 100% first.
- At 320x480, the worst case at 100% (84 px) leaves 232 px of field, 40.1 yards, so PH6 holds.
- If a call needs a third line at 100%, it gets one: words win over yards. PH6 then reports the case to art-director.

**R5. Fit step 5 brings the Last play line back.** When the board hides, its space goes to the Last play line, in the largest form that fits between the strip and the sheet:
- State 1 tries the full line first, then the line without the why, then the first sentence.
- State 2 uses the first sentence.
- If no form fits, the line stays hidden and the strip keeps the Last play button.

Why: DESIGN.md's desktop rule without the board is "the left column is the last play alone", and P4. The build currently shows the strip button from step 4 on, and at step 5 it also shows the line in its own form without measuring it.

### Gaps

1. **PH24, the player card at short heights.** Never covering the mark wins over the 240 px minimum, because the card is read against its mark (Decision 10). If neither side has 240 px, the card takes the taller side, as built, with two changes:
   - The top side then runs from under the bug, not under the strip, the way every phone sheet opens. That gains 44 px.
   - The card's header band and its footer (Previous, Next, Back) stay pinned, and the body scrolls between them.

   At 320x480, a mark mid-field gets about 210 px on its top side, against about 167 px with the built rule. PH24 becomes: the card never meets the mark's rect, and it is at least 240 px tall whenever either side allows it, else it fills the taller side.
2. **Swipe threshold.** Accepted: at least 44 px sideways (a target's width), more sideways than vertical, and starting more than 32 px from either screen edge.
3. **The quarter-end line score on a phone.**
   - **On the calling screen.** It takes the drive tracker's place: its own line under the strip, from the quarter end until the next snap, wiping in over `dur.wipe`.
   - **Phone form.** One row per team: the 12 px swatch, the name in the form the bug is showing (nickname, or the code from step 11), the quarters, then the total. Display 700 22 px, tabular, with quarters in `chalkSoft` and totals in `chalk`. That is about 52 px tall. By estimate it is about 240 px wide at 320.
   - **When it doesn't fit.** It yields at fit step 1, with the tracker. It then heads the Last play sheet, above the card, until the next snap. The bug's "END 1ST" still marks the moment on every phone.
4. **The play bar's side padding.** Accepted: 12 px plus the side insets, matching the strip, the Last play line and the "This play" lines. Also as built: 8 px between the two buttons, 8 px above them, and 8 px plus the bottom inset below.
5. **The misfire guard's start.** Accepted, with one change. A tile press is ignored from the moment of the switch until `touch.rowGuardMs` after the sheet starts to fade in: `dur.snap`, plus the 40 ms stagger, plus 300 ms, so 660 ms at the designed values.
   - During the return the tiles are not yet visible, and an invisible tile must never take a press.
   - Under reduced motion and on the "Without the board" return, the window starts when the sheet shows.
   - Keys are never guarded. This still counts as "the calling screen appearing" (Principle 9's one exception), because the sheet is what appears.
6. **The strip caps its type at 125%.** Accepted, and extended to everything in the strip (the down, the spot, the side words, Menu and the Last play button) and to the "This play" lines. The strip and the lines below it are the bug's band: a fixed 44 px line, capped as the bug is (`--bar-scale`). Each fact is also in the Last play sheet at full scale.
7. **A held tile with no description.** Accepted: the note line stays blank, at its fixed height. The tile already shows everything about itself (Same call spells out the call, an off tile shows its reason). The one-time help does not come back.

### Follow-up rulings (2026-12-06, after the build measured)

1. **Step 15 is dropped.** No measured worst case reaches it: 320 fits at step 14 (288.8 of 304 px), 360 and 390 at step 13. Two pinned tests also hold that no fit step shrinks the score (`broadcast-fixes.test.ts`, "no fit step hides or shrinks away the score") and that bar fonts follow `--bar-scale` (`under-the-lights.spec-check`). Both tests encode DESIGN.md rules, and the rules are right: the score is the bug's loudest fact. A reserve step that contradicts two rules and never runs is a detail with no job, so it goes. If a future measurement overflows after step 14, report it to art-director; the answer will not be the score.
2. **Hidden key hints give up their space on phone call tiles in touch mode.** In touch mode the key chip inside a call tile takes no space (`display: none`), and the tile keeps its height (48 px minimum, or 44 px after reach compaction). Pairing is measured without the chip in touch mode and with it in keyboard mode. The tiles reflow only when the input mode flips, never while a finger is down. If the flip comes from a key press during a hold, the reflow waits for the release.
   - Why: DESIGN.md's "labels keep their alignment" exists so a desktop row's label doesn't jump on hover or touch. On a phone tile, the empty 32 px (chip plus gap) has no job in touch mode, and it costs the pairing. At 320 the personnel line (about 100 px) needs the space, because the cell's text width is about 88 px with the chip's slot and about 120 px without it. Without the slot, by estimate, the Formation tiles at 320x480 pair as they do at 360 and 390, the sheet loses its extra lines and stops scrolling. To measure.
   - Desktop rows, and phone tiles in keyboard mode, keep the slot as before.

## Chunk 3 rulings (2026-12-06)

Art-director, for the engineer building chunk 3 (short) and for chunk 4 (replay mode). Figures marked "by estimate" come from the type scale's sizes and rough Inter advance widths, not from measuring. Where this section disagrees with an earlier part of this spec, this section wins. DESIGN.md (Layout, Phones) carries the matching rules, and docs/DESIGN_HISTORY.md logs them.

**R6. The matchup strip on phones (DESIGN.md Layout, Phones; Decision 2; P4).**

- What chunk 2 built: no strip. `hud.matchups` is not built on any branch (docs/specs/m2-star-pip-and-matchups.md, "Not built"), and `stackedFit` runs the board down to the sheet's top. This ruling keeps that layout: with the strip hidden, every stacked and short screen is exactly what chunk 2 built. Until the strip itself is built, chunks 3 and 4 treat it as hidden and reserve no space for it.
- **Form.** Always the rail's wrapped rows (the name on its own line, the meter and verdict under it), at a height fixed per screen: the label line plus two wrapped rows at the current text scale. By estimate, three columns need about 460 px of strip width at 100% text, and a phone strip has about 296 to 406 px. By estimate the wrapped strip is about 115 px tall, about 140 px with its two 12 px gaps (the desktop three-column form is about 86 px; each wrapped row adds a line).
- **Stacked: fit step 1b.** It comes right after the tracker line (step 1) and before the why leaves the Last play line (step 2). Why there:
  - It is the tallest block above the sheet: about 140 px by estimate, more than the board's whole 19-yard minimum at 390 wide (134 px).
  - The why is the engine's own explanation of the last play, and on a phone the Last play line is its only place on screen (P4; "Model output": the why is never replaced by anything shorter). The why outranks a preview of the next call.
  - In touch mode the strip has content only while a finger is down (below), so at rest it would hold a placeholder in the space the board needs.
  - The tracker goes first because its facts are in the strip, the bug and the Last play sheet; the matchup is nowhere else on a phone.
- Consequence, by estimate: at 390x660 the strip never shows beside the board on Play type or Formation. It shows from about 800 to 860 px of visible height (foldables, tablets upright, the installed app on tall phones). The phone playtest (PH33) notes whether Joseph misses it on the phone. If he does, it comes back to art-director; the answer is not a smaller board.
- **Without the board** (fit step 5, or text over 125%): the board's space goes to the Last play line first (R5), then to the strip, 12 px above the sheet, if it fits whole. Otherwise the strip stays hidden. It is never cut and never scrolls.
- **Short: the side column's first fit step**, before the Last play line becomes the strip's button, for the same reasons. By estimate it never shows on a phone held sideways, where the sheet alone takes most of a 280 to 390 px column. It shows in short windows with the height, such as a 799x780 laptop window.
- **Touch mode with no finger down** (any layout, desktop touch laptops included): no tile is focused, so the strip shows the matchup spec's "no lineup" state, worded for touch. That is the label line, then "Hold a formation or play to see the matchup." in `type.note` `chalkSoft`, with the space held at the fixed height. While a finger holds a tile, the strip shows that tile's matchup, the way a hover does on desktop: the rows change on the next frame with no tween. On lift or slide off, it goes back to that line. In keyboard mode on a phone it follows the focused row, as on desktop.
  - Why: touch mode draws no resting highlight (Decision 6). Showing row 1's or Same call's matchup would describe a row nothing points at.
  - Rejected: hiding the strip at rest and showing it on a hold. The board would resize under the finger, against the strip's fixed-height rule.
- Unchanged: not on the phone play screen (no rail, so no "On the field" block) and not in replay mode.

**R7. The phone replay track's `touch-action` (PH18; Decision 11; WCAG 1.4.4).** For chunk 4.

- The phone replay track uses `touch-action: pinch-zoom`, as the desktop `.scrub-track` does since the PR #4 merge and the call tiles do since chunk 2. Never `none`.
- Why: a drag only needs the browser not to take one finger as a pan, and `pinch-zoom` does that (it allows only two-finger pinch and pan). Pointer capture keeps the drag on the track. `none` would add nothing the drag needs, and it would stop a pinch that starts on the track, against Decision 11 (pinch zoom stays).
- `touch-action` has no say over the system's edge back gestures. The track's 32 px inset still does that job (check on device in PH33).
- Cost: while the page is pinch-zoomed in, a one-finger drag that starts on the track scrubs instead of panning the zoomed view. Accepted: a pan that starts anywhere else works.
- PH18 is amended to state what the chunk 1 test already holds: no rule sets `touch-action: none`. Buttons use `manipulation`. A control that takes a one-finger drag or slide uses `pinch-zoom`, or `pan-y pinch-zoom` where its container scrolls. The replay layout's track bullet and "Waits on PR #4" item 5 now say `pinch-zoom`.
- To carry over (not in this spec's scope): docs/specs/m3-calling-screen-playbook-and-routes.md sets `touch-action: none` on the field while drawing, which fails the same PH18 test. It needs the same ruling before M3 builds.

R8 to R11 below were added later on 2026-12-06 by art-director, from the engineer's headless Chrome runs of chunk 3 (short) and the screenshots at 656x300, 667x330, 750x360, 800x280 and 860x330 (100%, 125% and 200% text, the Last play sheet, the play screen, the player card). Figures marked "by estimate" scale the engineer's measurements by the type sizes, or use rough Barlow Condensed and Inter advance widths; the tests measure them. If a measurement still fails after a ruling, it comes back to art-director; nobody adds a step. DESIGN.md (Layout, Phones) carries the matching rules, and docs/DESIGN_HISTORY.md logs them. Where this section disagrees with an earlier part of this spec, this section wins.

**R8. The strip at 125% text with both buttons (R2; DESIGN.md Layout, Phones, Situation strip; Decision 5: Menu is pinned and never cut).**

- Measured (engineer): with the Last play and Menu buttons, "1ST & 10" and "OWN 20" at 125% text need 365 px of strip, padding included, after step 3. That is 45 px over a 320 px strip and about 5 over a 360 px strip, and Menu, at the right end, is cut (short-750x360-text125.png shows "Me"). Stacked does the same at 320x480 and 360x640. Short hits it at every phone size, because the side column is 320 to 420 px. R2's estimate (about 280 of 296 after step 3) held only at 100% text.
- Two steps follow step 3, in order, stopping at the first that fits:
  4. The strip's side padding drops from 12 px to 8 px, plus the side insets: the top band's figure under 360 px wide. Nothing gets smaller, so it goes first. The strip carries both buttons only while the Last play line is hidden (R5), so nothing under the strip loses its left edge.
  5. Everything in the strip drops to 100% text: `min(text scale, 1)` in place of the 125% cap, the figure of the bug's own step 7. The down stays at the spot's size from step 3, now 22 px. Targets stay 44 by 44 px.
- Why step 5, and not a shorter label, a glyph or a second line: "Last play" and "Menu" are the words the touch table and Decision 5 name, and a cut or shortened word is gibberish (DESIGN.md Do not); a glyph would be a new asset for a meaning a word already carries; the strip is a fixed 44 px line. The strip is the bug's band (gap ruling 6), so it makes room the bug's way, and each of its facts is in the Last play sheet at full scale.
- Why it holds at every phone width: the narrowest strip on any phone is 320 px (the stacked floor and the short column's minimum). After step 5 the strip is the 100% strip with 4 px less padding a side, narrower than the 100% strip that, by the engineer's runs, already fits at 320. By estimate, the measured case at 320 comes to about 300 px after step 5, and R2's worst cases ("3RD & GOAL" with "OPP 9", "2ND & 10" with "OWN 38") to about 310. At 360, by estimate, step 4 alone fits (about 357 of 360); if the measurement says otherwise, step 5 runs.
- 150% and 200% text: the same as 125%. Everything in the strip already caps at 125% (gap ruling 6, built as `min(var(--text-scale), 1.25)`), so at 150% and 200% the strip is the 125% strip and takes the same steps. The 125% cap is not only the field labels': the bug, the strip and the "This play" lines carry it too.
- If a strip still overflows after step 5, PH25's report rule applies: the test reports the width to art-director. Menu is never the thing that gives.
- Test (test-writer): at 320 and 360 wide, stacked and short, at 100%, 125% and 200% text, with both buttons and each worst case above: the strip's `scrollWidth` is at most its `clientWidth`, and Menu's rect lies inside the strip's.

**R9. The Last play sheet in short mode (Decision 7; DESIGN.md Layout, Phones, Overlays; screen table).**

- What the build shows (short-750x360-lastplay-sheet.png): the sheet over the side column is 320 by 304 px. Its title and its three pinned rows leave about one visible line of the card, and the content scrolls 1012 px. The card is what the sheet is for, so the form fails.
- **The form in short mode.** The sheet opens over the full usable width (inside the side insets), from under the bug's band to the bottom (its bottom padding includes the bottom inset). It is one overlay in DESIGN.md's tokens, nothing new: `color.overlay`, top corners `radius.lg`, `color.hairlineStrong` edge, `shadow.3`, the overlay motion in, one frame out. Inside, two parts in short mode's own order, content left and rows right (the field left, the sheet right; the screen table's short forms put rows right):
  - Left, in the field column's width: the content (the sheet's title, the quarter-end line score when it heads the sheet, the full Last play card, the drive tracker and drive line, the Details groups), scrolling inside itself.
  - Right, in the side column's width and place: the rows Copy details, Game log, Replay, Back, as rows, in that order, bottom aligned and pinned, so they sit under the thumb where the call tiles were a moment before. (Replay added 2026-12-06, Open question 9.) Four 48 px rows and three 6 px gaps are about 210 px, by estimate within a few px either way of the room at 800x280. When they don't fit the column's height, the rows take short mode's tile step, 44 px with 4 px gaps (about 188 px), still the target minimum. Back is never scrolled out of reach.
  - 16 px between the parts (the gap between the field and the side column). No divider and no second surface: one sheet.
- By estimate at 750x360, the content gets about 390 by 280 px of view against about 296 by one line now, and runs about 750 px long instead of 1012 (wrapped text shortens at the wider measure; the tracker and the Details lists don't). At 656x300 it gets about 296 by 220. At 800x280, about 420 by 200.
- Covering the field is allowed here. An overlay is by definition the thing that floats over the field (DESIGN.md Color, Overlay), and the stacked Last play sheet already covers the field. "The field never hides in short mode" is a rule about the calling screen's fit steps; an overlay you open and close changes no layout, and the field under it, with its whistle frame and board camera, is exactly as it was when the sheet closes. The bug stays visible, as with every phone sheet.
- Why not the other forms: the rows on one line as tiles need about 116 px for "Copy details" against a third of 296 (about 93), and would give the rows a new fill job on the overlay; full height over the side column alone gains only the bug's 56 px; the rows unpinned would put Back off screen behind 1012 px of content.
- Text over 125%: the same form; the content scrolls more and the rows column holds "Copy details" at 200% (about 190 px of type, by estimate).
- Scope: this ruling is for the Last play sheet. Pause stays over the side column (it is rows only). The box score, the game log and the settings sheets in short mode are chunk 5's, and should be checked against this form then. The player card keeps Decision 10.
- The screen table's row for the Last play sheet is amended to match.

**R10. The short Last play line, "one or two lines" (Layout, Short; R5; P4).** The engineer's reading is confirmed, with one correction.

- Confirmed: the line takes the largest form whose text fits in two lines: the full form (the result line and the why headline), then the result line without the why, then the result's first sentence. "Two lines" counts the text under the label line, as drawn at the current text scale and the side column's width; the label line is not counted. (Amended 2026-12-06: it said "the label line with Replay"; the line has no Replay button since Open question 9.) State 2 always uses the first sentence, as stacked step 3 and desktop's compact form do.
- Confirmed: if the first sentence alone needs a third line, it shows whole (`shortLastForm`'s fallback). Words are never cut (R4).
- Correction: the smaller forms are fit steps too, as stacked steps 2 and 3 are. When the side column overflows, the line steps down to its next smaller form, one at a time, before it becomes the strip's Last play button. As built (`shortFit`), it goes from its two-line form straight to hidden. The short calling fit steps are now: the matchup strip hides (R6); the Last play line takes its next smaller form, down to the first sentence; the line becomes the strip's Last play button; the note line hides; tiles drop to 44 px with 4 px gaps; the sheet scrolls inside itself.
- Why: on a phone the Last play line is the only place on screen for the result and the why, the engine's own account of the last play (P4; "Model output": the why is never replaced by anything shorter, and the strip's button hides all of it). One line of the first sentence is worth more than the note line's help, which is why the note line still hides after the line, as before.
- Noted for chunk 4, then answered: Decision 8 put the phone's only Replay button on the Last play line's label line, so when the line was hidden (stacked step 4, the short step above) a touch player had no way into replay mode, and the build hid the line on Play type at 750x360, where PH16 needs replay by touch. Answered 2026-12-06 by Joseph (Open question 9, option B): replay lives only on the Last play sheet, as a row after Game log (Copy details, Game log, Replay, Back), and the line loses its button in both modes. The strip gains nothing (R8).

**R11. The play bar's fade at the snap (Layout, The snap and the return, stacked; Short; DESIGN.md Motion).** Stacked fades too. The snap text ("The play bar and the This play lines fade in over `dur.screen`") is the rule, and chunk 2 missed it.

- Both modes: at the snap, the "This play" lines and the play bar fade in together over `dur.screen` `ease.out` (DESIGN.md's curve for things arriving), starting on the snap's first frame, with no rise. The bug and the strip's down line don't fade and don't move. Menu and the Last play button leave in one frame with the rest of the calling screen.
- Stacked: the fade runs alongside the field's edge motion (`dur.snap`), not after it. Desktop's rail fades in once the growth ends, but the rail is text; the play bar is a control, and a control must be visible from the first frame it takes a press (gap ruling 5: a target that can't be seen must never take a press).
- Short: "the side column swaps in one frame and fades in" means exactly this. The build fades the play bar; the "This play" lines fade with it.
- Skip and Speed take presses from the fade's first frame. Opacity is not a guard (Principle 9, input never waits; the misfire guard covers call tiles only).
- Why no rise: the bar comes in under the thumb that just called. A bar that slides while a finger comes down is the moving-target problem the fixed note line exists to prevent.
- The return is unchanged in both modes: the play bar hides in one frame, then the Last play line, the matchup strip and the sheet fade in and rise 8 px over `dur.screen`, 40 ms apart. Reduced motion: cuts.

**R12. The short camera at the snap (Decision 2; Decision 4, Camera; Layout, Short; PH7; DESIGN.md Camera; Layout, Phones).** Added later on 2026-12-06, from code review of chunk 3.

- What the build does: at the short snap the field's window stays the whole column on both screens, as ruled, but the camera tweens from the board's camera (`boardCamera`: the line of scrimmage 70% down, moved only as far as needed to keep your deepest lined-up mark plus 1 yard in view) to the play's (`followCamera` at the set: the line 70% down, no move). The two differ only when the deepest-mark move engages.
- **The tween is not allowed.** A camera move shifts every mark, line and number on the field at once. It is not one of the content's own transitions (the set, the routes dropping to 40%), and Decision 2 and Layout, Short say the field stays put at the snap. A cut is not allowed either: it jumps the whole picture under the eye on the frame the play starts, which is what one field exists to prevent.
- **In short mode the board's camera is the play's camera at the set:** `cameraAt(los, visibleYards, losFromTop)`, the line of scrimmage 70% of the way down the whole column, with no deepest-mark move. Previews and lineups use it. The whistle frame keeps `followCamera`, as built (DESIGN.md: while the board shows the last play, its camera follows the ball the way the live play did). The coin toss keeps `tossCamera`.
- So nothing moves at the snap: the board's camera on the last calling frame is the play's camera on its first, and it stays there until the ball nears an edge (the existing pan). Nothing moves at the return either: the play's camera at the whistle is the camera the board uses for the whistle frame, at the same visible yards. Reduced motion: nothing to cut.
- PH7 holds by construction: the line sits 70% down a view of at least 40 yards, so at least 12 yards show below it and 28 above (15 and 35 at 50 yards).
- Why the board takes the play's camera, and not the other way round: in short the board is the play's field, the same window at the same scale, so its honest preview is the play's first frame. The play's camera is Decision 4's ("Camera: unchanged", Final) and DESIGN.md's (the line about 70% down at the snap); moving it in short alone would make the play, replay mode and the whistle frame compute a different camera in one mode, and on a kick you receive the deepest-mark move would push the kick spot toward or past the bottom edge, against PH7. The deepest-mark move exists for a board that is a separate, shorter window than the play's: the desktop board, and the stacked board, whose snap already moves the camera with the field's edges.
- Cost, accepted: in short, a lined-up mark deeper than the view reaches from the line sits partly or wholly off the board, exactly where it will be at the snap. By estimate: a punter about 15 yards deep is cut by the bottom edge at 50 yards of view and off it at the 40-yard floor; on kicks and punts you receive, your deep returners are above the top edge. Shotgun and pistol backs (about 5 to 8 yards deep) and defenders within about 28 yards of the line stay in view. The phone playtest (PH33) notes whether Joseph misses the punter or the returner on the short board. If he does, it comes back to art-director; the answer is not a camera move at the snap.
- Stacked is unchanged: its board keeps `boardCamera`, and its snap and return move the camera with the field's edges, as ruled.
- Test (test-writer): in short at 656x300, 750x360 and 860x330, on a scrimmage play, a punt and a punt you receive: the field's camera on the last calling frame equals its camera on the snap's first frame and on every frame until the ball's first pan; the camera on the play's last frame equals the board's on the return's first frame; the line of scrimmage lies inside the field's rect on each snap frame, and the ball on each return frame (PH7; amended 2026-12-07, R15).

**R13. The status in the breadcrumb's place, short fit step "the note line hides" (PH10; DESIGN.md Layout, Phones, Call sheet and Short; Principle 9).** Added later on 2026-12-06, from code review of chunk 3.

- What the build does: the cell (`.crumb-cell`) shows the status line's whole text, its parts joined ("Working...", the status, the storage warning), and holds the height of the tallest join. "Working... Animation speed: skip This game can't be saved in this browser window." wraps to three lines at a 320 px column, so the cell is 63 px and at 656x300 the first tile moved from 137 to 184 px, about 1.5 tiles of the side column, on every short calling screen, for a join that shows only while the sim is late.
- **One part at a time.** The cell shows one part of the status, the first of these that is set:
  1. "Working..." while the sim's reply is late. Job: it is why a press seems to do nothing (Principle 9).
  2. The status the player's last press set ("That call isn't allowed now.", "Copied.", the copy blocked line, "Animation speed: 1x, 2x, skip", the replay-off line under reduced motion), else, by keyboard, the highlighted off row's reason. Job: the answer to what the player just did.
  3. The storage warning ("This game can't be saved in this browser window."), whether it was set at the start or by a failed save while the menu is up. It is the resting status: it holds the cell whenever 1 and 2 aren't set, and comes back on the frame they clear, with no rebuild.
- **Height.** The cell is held at the tallest single part it can show on that menu, at the side column's width and the current text scale, the storage warning always among them (a failed save can arrive while the menu is up). By estimate, at a 320 px column (296 px of text inside the sheet's 12 px padding, `type.note` 15/1.4, 21 px a line): the storage warning and the copy blocked line, about 50 characters each, take two lines, about 42 px; everything else in the list takes one. So the cell is about 42 px at 100% text, the figure after the first fix, and the first tile at 656x300 sits at about 160 px instead of 184 (by estimate; the engineer measures). A keyboard off reason longer than two lines raises it on that menu only. At 125% text, by estimate, still two lines, about 53 px.
- **Joins are gone from the cell, not from the page.** The note line's `role=status` keeps the whole joined text as built, so a screen reader hears every part, as today. Only what is drawn in the cell changes.
- **The fallback stays, for unknown statuses only.** Every status the calling screen can set is a candidate, so a known status never falls back to the hidden note line. If a status turns up that isn't in the list and doesn't fit, the breadcrumb stays and the test reports it to art-director; nobody adds height.
- Cost, accepted: while the game can't save, the warning takes the breadcrumb's place for as long as it is set, so the menu's path ("Pass plays, Shotgun") isn't drawn in short mode then. The tiles still say which menu it is (play types, formations, plays), and the failure is rare. Knowing the game isn't saving outranks the path.
- Why not the other options:
  - Leaving the failed-save warning out (the engineer's cheaper option): a sighted short-mode player would lose a game's progress with nothing on screen saying so. It is the one status nothing else on the screen implies.
  - Moving the warning elsewhere in short mode: the side column has no other place. The strip has no width left (R8), the Last play line is the why's only place on a phone (R10), the bug's band is fixed, and text over the field would be a new element on the board, whose job is the play. The main menu's storage line already carries it outside the game.
  - The taller cell: about 1.5 tiles off every short calling screen to show a three-part join that exists only while the sim is late.
- Test (test-writer): at 656x300 and 750x360, at 100% and 125% text: with each priority case set (Working with a press's status and the warning; a press's status with the warning; the warning alone), the cell shows only the first part by the order above, its text never wraps past the held height, and the first tile's top is the same in all three and with no status; a failed save set while a menu is up shows the warning in the cell on the next frame with no tile moving; the note line's `role=status` text still holds every part.
- Stacked's note line: ruled in R14.

**R14. The stacked note line, one text at a time (PH10; DESIGN.md Layout, Phones, Call sheet; R13; gap ruling 7; Principle 9).** Added later on 2026-12-06, at the lead's request after R13.

- What the build does: the note line shows the status if any (its parts joined: "Working...", the status, the storage warning), else the held tile's note, else the one-time help. The storage warning lasts until a save succeeds, so while it is set it counts as a status, and every hold note, and the help, is blanked for the rest of the game. A hold clears a press's status (as built) but not the warning.
- **One text at a time**, the first of these that applies:
  1. "Working..." while the sim's reply is late. Job: it is why a press seems to do nothing.
  2. The status the player's last press set (R13's list), else, by keyboard, the highlighted off row's reason. A hold clears it, as built.
  3. While a finger holds a tile: that tile's note, or blank if it has none (gap ruling 7). The line belongs to the held tile while the finger is down, so the warning never shows under a hold, where it would read as that tile's description.
  4. The storage warning, at rest. It shows whenever nothing above applies, including the moment a finger lifts, with no rebuild, and it arrives on the next frame when a save fails while the menu is up.
  5. The one-time help, only when nothing above applies. It still counts as seen only on the first hold preview, so in a game that can't save it waits until the warning clears or the player holds a tile.
- Why this order: a press's answer and "Working..." are about the last thing the player did and last moments; a hold is the player's own act, right now, under the finger; the warning is the one lasting fact, and it outranks the help because a player who never holds would otherwise never see it, and losing a game's progress unseen costs more than missing a gesture tip (tap still calls).
- **Height.** As R13: the line holds the tallest single text it can show on that menu at the sheet's width and the current text scale: each row's note, each status part, the help while unseen, and the storage warning always (a failed save can arrive while the menu is up). No joins. By estimate at 320 wide (296 px of text, 21 px a line), the warning and the copy blocked line take two lines, and so does the help (about 72 characters), so on the first menus the line stays at about 42 px, as now; on a menu where every text was one line, it gains one line (about 21 px). At 390 wide (366 px of text) the warning is about 350 px by estimate, so one line, borderline; the measurement decides.
- **Screen readers:** unchanged. The `role=status` element keeps the whole joined status text as built. The held note and the help stay `aria-hidden`, as now.
- Short: R13 covers the breadcrumb's place. Before short fit step "the note line hides", the short note line follows this ruling too; after it, held notes and the help aren't shown, as before.
- Desktop: unchanged. Its status line is under the rows, not under a finger.
- Test (test-writer): at 320x480 and 390x660, at 100% and 125% text, with the storage warning set: at rest the line shows the warning; while a tile is held it shows that tile's note, or nothing for a tile with no description; on lift the warning is back on the next frame; with a press's status set, the line shows that status alone; with "Working..." set, "Working..." alone; with no warning and the help unseen, the help shows at rest. A failed save set while a menu is up shows the warning on the next frame. In every case the first tile's top doesn't change (PH10), and the `role=status` text holds every status part.

**R15. The stacked board's camera at the return (PH7; Decision 2; Decision 4, Camera; Layout, Stacked; R12; DESIGN.md Camera; Layout, Calling screen, scrub bar; Layout, Phones).** Added 2026-12-07, from the engineer's chunk 4 measurement.

- What the build measured: at 390x660 the stacked board shows 25.8 yards. Of seed 1's 134 plays that keep possession and don't score, 4 end the return with the line of scrimmage off the board: a 24-yard pass, a 25-yard run and two deep incompletions. On the play screen the line is in view at the whistle on all of them. The board's whistle frame uses `followCamera` at the board's visible yards, as Layout, Stacked says and as DESIGN.md asks (while the board shows the last play, its camera follows the ball, so the ball is always on the board). PH7 asked for the line of scrimmage on every frame of the return. When the ball ends further past the line than the board can hold, both can't be true.
- Why, from the code (`followCamera` folds `panCamera`, 5-yard pan edge): at 25.8 yards the line sits 70% down, about 18 yards of view above it and about 7.7 below. The camera pans once the ball comes within 5 yards of the top, and the line leaves the bottom once the ball ends more than about 20.8 yards past it. Past 25.8 yards no camera holds both.
- The old return clause couldn't hold on any phone for a long enough play. By the same arithmetic the play's own camera drops the line at the whistle once the ball ends more than about 59 yards past it at 64 yards of view (stacked, 390x660), or 45 yards at 50 (short), and in short the return's frames are the play's whistle frame (R12). R12's "PH7 holds by construction" was about the snap. Seed 1 just had no play that long.
- **Ruling: the snap's anchor is the line, the return's is the ball.**
  - Snap, unchanged: the line of scrimmage stays inside the field's visible rect on every frame of the snap. The play starts at the line, and the eye is on it.
  - Return: the ball stays inside the field's visible rect on every frame of the return and on the resting whistle frame. The line of scrimmage stays in too on every return frame whenever it is inside both ends of the return (the play's last frame and the board's whistle frame).
  - Short: the same split. Its camera doesn't move at the return (R12), so nothing changes there but PH7's words.
- Why the ball:
  - At the whistle the eye is on the ball and the tackle, not on the line the play left. The return shrinks the field around what the player is looking at. A camera held on the line would slide the ball out of the picture under his eye as he reads the result, which is what one field exists to prevent (Decision 2).
  - The whistle frame's job is the play's end (DESIGN.md Layout, Calling screen, scrub bar), and Layout, Phones gives stacked the desktop board camera. The desktop board follows the same rule and drops the line on the same kind of play.
  - The line isn't lost: the strip prints the spot, a hold shows the next lineup at the new line with the board's own camera, and after a gain the next line is where the ball is.
- Cost, accepted: after a long gain the board at rest doesn't show the line the play left. The phone playtest (PH33) notes whether that reads wrong to Joseph. If it does, it comes back to art-director, and the answer keeps the ball on the board. (Amended by R16 the same day. This said that after a deep incompletion the board shows where the ball fell, with the next line off the bottom. R16 has the camera follow the ball's respot back to the line.)
- Rejected:
  - (a) as the engineer worded it, excluding only the resting whistle frame: the camera eases to the whistle frame's camera over `dur.snap`, so the line leaves during the return's tween too. The exception has to cover the return, with the ball as its guarantee.
  - (b) a follow held back to keep the line in view: past 25.8 yards no camera holds both, so on a deep incompletion the ball itself leaves the board, against DESIGN.md's whistle frame rule. Below that, the ball and the tackle would sit at the board's edge on every long gain. It would also give the stacked whistle frame a camera that the play, replay mode and desktop don't have, which R12 avoided for short.
  - (c) `boardCamera` at rest: the line sits 70% down with about 18 yards above it, so the ball is off the board at rest on every gain longer than that at 390x660, and the board would show the play's start with its end cut off. It goes against Layout, Stacked (`followCamera` for the whistle frame) and DESIGN.md's whistle frame rule.
- Inside the approved intent, so not for Joseph: one canvas, one scale, and the eye on one picture (Decision 2) hold as before, and DESIGN.md's whistle frame rule is unchanged. Only PH7's wording narrows to what the approved rules give.
- What the engineer builds: nothing new in the camera. The stacked return eases the camera to the whistle frame's camera, `followCamera` at the whistle's t and the board's visible yards, as built. "The board camera" in the return text, replay mode's Done text and PH23 meant the camera of the frame the board shows: the whistle frame's follow camera when it rests on the last play, `boardCamera` for previews and lineups. Those texts now say so, here and in DESIGN.md. PH7 and R12's test are amended to the split above.
- Test (test-writer): at 390x660 and 320x480 stacked and 750x360 short, over seed 1's plays that keep possession and don't score, with the four 390x660 plays above kept as fixtures: on every frame of the snap the line of scrimmage lies inside the field's rect; on every frame of the return and on the resting whistle frame the ball does; where the line lies inside both the play's last frame and the board's whistle frame, it lies inside every return frame; the camera on the return's last frame equals the resting whistle frame's, so nothing jumps at rest. (Amended by R16: "the ball" is the ball the frame draws.)

**R16. Two follow-ups to R15 from test-writer: the respotted ball, and the stacked board's deepest-mark move (PH7; R15; R12; Decision 1; Decision 4, Camera; DESIGN.md Camera; Layout, Calling screen, board and scrub bar; Layout, Phones; docs/specs/m2-play-scrubber.md, decision 4 and PS7).** Added 2026-12-07.

*1. Which ball.*

- What the tests found: on an incompletion the timeline draws the ball where it fell, beside its "Incomplete" tag, until the whistle, then jumps it to the spot (`kind: "jump"` in the ball's plan; for an incompletion the spot is the line of scrimmage), so it is at the line at `total`. `followCamera` folds the ball only up to `liveEnd`, before the jump counts, so its camera holds where the ball fell. Seed 1 at 390x660: play 24, a pass that fell 33.1 yards past the line, and play 92, 33.6 yards past. On the resting whistle frame the board shows the tag and the target downfield and no ball. The ball is drawn at the line, off the bottom.
- **The ball is the ball the frame draws, respots included.** That holds in R15, PH7, and the scrubber spec's PS7. It is never a live position the frame doesn't draw. Why: DESIGN.md's rule is "its camera follows the ball ... so the ball is always on the board", and the board's reader sees only the drawn ball. A test of a position the frame doesn't draw would pass a frame on which the ball can't be seen. The scrubber spec reads it the same way: PS7 asks for the ball inside the board at every t up to `total`, and its fixture set has no incompletion, which is how this got through.
- **What changes: the camera, at the respot.** A respot (any `jump` in the ball's plan) counts as the ball moving, so the camera's existing pan rule (DESIGN.md Camera: it pans only when the ball would leave the view) applies to it too. If the spot is inside the view less the pan edge, nothing changes. If it isn't, the camera pans to `panCamera(camera at the jump, spot, visible yards, pan edge)` over `dur.snap` (320 ms) on `ease.standard`, starting at the jump's t and measured in the timeline's t, then stays there. Measured in t, the camera stays a pure function of t, and the pan ends inside the whistle hold: templates.json's `holdMs` is 400, and a moment's hold is longer. If any play's hold is shorter, the pan ends at `total`. Reduced motion: the camera takes the end value at the jump (DESIGN.md Camera: with reduced motion it cuts).
- What that gives: at 390x660 the board at rest on plays 24 and 92 shows the ball back at the line, the line of scrimmage, and the paths running off the top. The "Incomplete" tag and the target are off the board. On the stacked play screen (about 64 yards) neither play pans, because the line was already in view. The live play screen pans only when the spot would leave it: an incompletion that falls more than about 45 yards past the line at 50 yards of view (desktop, short), or about 59 at 64 (by R15's arithmetic). Today the drawn ball leaves the screen there.
- Why the camera, not the frame or the timeline:
  - Rejected, resting the board on the frame before the jump (the ball where it fell): the board would draw the ball where it no longer is. The play screen's last frame has it at the line, so the return would jump the ball back out, and R12's short return (no camera move) would break.
  - Rejected, dropping the jump (the ball stays where it fell until the next snap): the jump has a job. It shows that an incompletion's ball goes back to the line, where the next play starts, in the field's own picture. The Last play line says "incomplete" in words, but the board would show the ball 33 yards from the next snap.
  - Rejected, a camera that frames both where the ball fell and the spot: on a 25.8-yard board neither fits with the other on a deep pass, so it falls back to choosing one, and the ball is the one the rule names.
  - Rejected, a cut: it moves the whole picture in one frame (R12's reason at the snap).
- R15's cost changes for the better: after a deep incompletion the line the next play starts from is on the board, with the ball on it. The new cost: where the pass fell, its tag and the target, may be off the top at rest. The Last play line says it in words, and replay mode shows it. The playtest item is amended.
- Desktop: the same code, the same case. The desktop board's whistle frame uses `followCamera` at the board's own yards (scrubber decision 4), and a desktop board is about 19 yards at its 180 px minimum. So any incompletion that falls more than the board's yards less 5 past the line has the drawn ball off the desktop board at rest today. The rule stays the same on both, because it is DESIGN.md's own rule failing its own job on both, not a new desktop layout. Decision 1 ("nothing in this spec changes desktop") is about desktop layout; this corrects a shared camera rule, and on a play with no respot, or a respot in view, every desktop camera is unchanged.
- The scrubber spec's decision 4 and PS7 say the camera is "constant after `liveEnd`". That now reads: constant after the respot's pan ends, or after `liveEnd` when there is none. This ruling amends them. The lead carries the words into docs/specs/m2-play-scrubber.md, and PS7's fixture set gains a deep incompletion.

*2. The stacked board's deepest-mark move near the goal line.*

- What the tests found: at 320x480, seed 1 play 10, the line of scrimmage is at y 95. `boardCamera`'s deepest-mark move, made for a defender at about y 118, puts the line about 9 px below the board's bottom on the calling frame itself (the line at py 239, the board's bottom at 230). That is the stacked calling frame from chunk 2, not a tween frame. PH7 needs the line on the board whenever the calling screen shows it, and the snap's first frame starts from this camera, so the snap clause fails too.
- **In stacked mode the deepest-mark move is limited:** it goes only as far as it can while the line of scrimmage stays at least 1 yard (`s` px) inside the board's top and bottom edges and the down tag's pill stays wholly on the board. When the limit binds, the camera is the value nearest the unlimited `boardCamera` that meets it, and the deepest mark may be cut by the edge or lie beyond it. When it doesn't bind, nothing changes.
- Why the line wins: the board is a playbook diagram, and every depth on it reads from the line. A coverage shell with no line is shapes on grass, and the down tag (which names the line in words) goes with it. The deepest mark is one player, usually a safety or a returner, and his depth is in the preview's paths and on his player card. The 1 yard has a job: the board's top and bottom edges are 1 px `hairline`, and a line drawn on the edge reads as the board's border, not as the line. 1 yard is the margin the deepest-mark move already gives its mark.
- Rejected, PH7 narrowed to exclude the deepest-mark move: the line off the board on a calling frame is a preview the player can't read. On defense near the goal line, exactly where depth matters, the board would show his safeties and no line.
- Rejected, dropping the deepest-mark move in stacked, as R12 did in short: in short the board is the play's own window, and the stacked board is a smaller one. Where the deep man and the line fit together, the move still shows him, which is its job.
- Cost, accepted: on stacked boards near the goal line, and on kicks you receive, your deepest man can be off the board, the same cost R12 accepted in short. The playtest item for R12 now covers stacked too.
- Desktop: not changed by this spec. Decision 1 holds, and PH2 pins the desktop board. The desktop board can hit the same case at its 19-yard minimum. But the limit would change frames Joseph has played, kicks you receive most of all, where today the desktop board frames the returners. So it goes to Still open in DESIGN.md as a desktop question for art-director on screenshots, and to Joseph if it changes a common frame. Short is unchanged: its board camera is the play's at the set (R12), with about 12 yards below the line and 28 above at the 40-yard floor.
- Inside the approved intent, so not for Joseph: PH7 already asks for the line on the stacked board, and this makes the camera meet it.

*Test assertions (test-writer).* Throughout, "the ball" is the ball the frame draws at that t.

1. **Respot camera, golden where nothing changes.** For every play in seed 1, at 64, 50, 40 and 25.8 visible yards: for every t before the play's respot jump, or every t when the play has none, `followCamera` equals today's value. For a play whose respot lies inside the view less the pan edge at the jump, it equals today's value at every t.
2. **Respot camera, the pan.** For a play whose respot would leave the view: the camera at the jump's t equals today's; from the jump's t plus 320 on, it equals `panCamera(camera at the jump, spot y, visible yards, pan edge)`; between them it moves monotonically on `ease.standard`; the same t gives the same camera whether reached by scrubbing forward or back; when `total` is at least the jump's t plus 320, `followCamera(total)` is the end value. Under reduced motion the camera is the end value from the jump's t.
3. **Board at rest, drawn ball.** On the resting whistle frame, at 390x660 and 320x480 stacked and at 1280x720 and 800x536 desktop, for every play of seed 1 that keeps possession and doesn't score, the drawn ball lies inside the board's rect. Fixtures, plays 24 and 92 at 390x660: the drawn ball is at the line of scrimmage and inside the board, and the line of scrimmage is inside the board.
4. **The return (R15, PH7).** At 390x660 and 320x480 stacked and 750x360 short, on every frame of the return and on the resting whistle frame, the drawn ball lies inside the field's rect. Plays 24 and 92 included.
5. **Play screen.** PS7's sweep (the drawn ball inside the field at every 25 ms t from `snapAt` to `total`, except inside a respot's pan, from the jump to the jump plus `dur.snap`; lead's correction, 2026-12-07) passes with plays 24 and 92 added, and with one incompletion that falls more than 45 yards past the line at 50 visible yards. If seed 1 has none, use a synthetic timeline.
6. **Stacked deepest-mark limit.** At every upright phone size, over seed 1's calling screens (offense, defense, kicks both ways), on every calling frame whose camera is the board's own (lineups, previews, public lineups; not the whistle frame): the line of scrimmage's center lies at least `s` px inside the board's top and bottom edges, and the down tag's pill lies inside the board's rect. Where the unlimited `boardCamera` already meets that, the camera equals it (golden). Where it doesn't, the camera is the nearest value to it that does. Fixture, play 10 at 320x480: the line's center at or above the board's bottom less `s` px (about 224 px against today's 239).
7. **The snap.** PH7's snap clause (the line of scrimmage inside the field's rect on every snap frame) passes at every upright phone size over seed 1, play 10 at 320x480 included.
8. **Unchanged.** The desktop `boardCamera` and every existing desktop board test pass unchanged (PH2). The short board camera is R12's.

## Chunk 5 rulings (2026-12-08)

Art-director, for the engineer's chunk 5 (the phone menu-mode screens: the main menu, halftime and final, the matchup intro, the box score and game log, settings and controls) and for test-writer. Figures marked "measured" are the engineer's. Figures marked "by estimate" scale his measurements by letter count or type size, or use rough Barlow Condensed widths; the tests measure them. If a measurement still fails after a ruling, it comes back to art-director; nobody adds a step. DESIGN.md (Typography; Layout, Phones; Main menu; Pregame) carries the matching rules, and docs/DESIGN_HISTORY.md logs them. Where this section disagrees with an earlier part of this spec, this section wins. The screen table and PH29 are amended to match.

**R17. The phone wordmark is a fixed 44 px (PH29; screen table, Main menu; DESIGN.md Typography; Main menu; main-menu.spec, "every font size set in the menu frame scales with var(--text-scale)"; under-the-lights.spec-check, "no fixed px font size").**

- What the build does: `calc(var(--menu-title-size) * min(var(--text-scale), 1))`. The text scale runs from 1 to 2, so the `min` is always 1 and the size is always 44 px. The rule passes both tests only because its value contains `--text-scale`: a term that does nothing, there so a check reads it as scaling. A value that says one thing and does another has no job (Principle 8), and it leaves two tests that no longer say what the screen does.
- **Ruling.** On a phone (stacked and short), the main menu wordmark is display 700 44 px at every text size, written as a fixed size, `font-size: var(--menu-title-size)`, with no text-scale term. It is the one fixed font size off the field. PH29 stands as written.
- Why fixed: the wordmark is the game's name set as a logotype. It states no fact of the game and no sentence to read, and it is live text, so screen readers read it at any size. By estimate (the measured "HALFTIME", about 314 px at 88 px, scaled by letter count), "CLIPBOARD" at 88 px is about 350 px: wider than a 320 px phone's 288 px frame, and about the whole frame at 390. A word has no break inside it, and a cut word is gibberish (Banned looks). Pinch zoom still enlarges it (Decision 11, WCAG 1.4.4). The tagline, rows and status lines under it follow the text size as before.
- Rejected:
  - Scaling with a cap (125%, 55 px): the one-line form would fit fewer phones, and on a sideways phone the brand would take more of about 300 px of height, for a name the player already knows. Joseph's approved rule (PH29) is 44 at every size.
  - Shrinking under 44 to fit: PH29 says never smaller.
  - Keeping the `min(..., 1)` term: it hides the exception from a reader and from the tests.
- Desktop unchanged: `type.hero` and `type.wordmark` scale with the text size by the band rule.
- What the engineer builds: the phone wordmark rule (`html.layout-stacked .menu-frame.splash .wordmark`, `.wordmark.small`) at `var(--menu-title-size)`, and its comment says why.
- Tests (test-writer), made exact, not weakened. Each test keeps its rule for every other font size and names one exception by selector and value:
  - main-menu.spec, "every font size set in the menu frame scales with var(--text-scale)": the fixed sizes it finds equal exactly one entry, the phone wordmark rule above, whose value resolves to 44px. Any other fixed size, or another value on that rule, fails. The title gains "except the phone wordmark, a fixed 44 px (phone spec R17)".
  - under-the-lights.spec-check, "no fixed px font size": the same one entry, resolved through `--menu-title-size` to 44 px. 44 is on the ten, so the scale check is unchanged.
  - PH29, added: at 320x480, 390x660 and 656x300, at 100%, 150% and 200% text, the wordmark's computed size is 44 px and the frame has no horizontal overflow.

**R18. Long nicknames on the phone face-off: both halves take the team code (PH29; screen table, Pregame, Halftime and end of game, Matchup intro; DESIGN.md Typography, `type.faceoffName`; Pregame, "On a phone"; HUD, Score bug, step 11).**

- Measured: at display 22 px, "BADGERHOUNDS" is 124 px, "THUNDERBIRDS" 119, "PROSPECTORS" 111 and "KINGFISHERS" 102. A half's room beside the VS disc is 90 px in the 320 px sheet (halftime, final; pregame by the same geometry) and 106 px in the full-width intro. Four nicknames fail the sheet and three fail the intro. As built they run under the VS disc. This is the report the spec asked for.
- **Ruling.** On a phone face-off band (pregame, halftime, final, the matchup intro), when either nickname doesn't fit its half at display 22 px, both halves show `team.<id>.code` in the nickname's place, sized by the nickname's own rule: display 700, at most 56 px times `min(text scale, 1.25)`, shrunk to fit its half, never under 22. When both fit, both nicknames show, as now. The city line above is unchanged, so the full place name stays on the band.
- Why the code: it is the bug's own answer to the same width (step 11), a designed name and not a cut ("A designed code is a name, not a cut", HUD, Score bug). At 320 wide the bug in the game already shows the codes, and the intro band shrinks into the bug's plates, so band and plates say the same word. By estimate a code at 56 px is about 75 to 85 px, so the names stay big, which is the band's job: who is playing whom, from across the room.
- Why both halves: the names are a pair. A nickname beside a code reads as two kinds of label, and the bug and the hero line score switch both teams together.
- Rejected:
  - Two lines: a one-word nickname can only break inside the word ("BADGER" over "HOUNDS"), a cut word. DESIGN.md: never wrap or cut it.
  - A smaller VS disc: the shortfall is up to 34 px a half (124 against 90). Each half gets only part of the disc's 32 px radius back, and the disc anchors the seam.
  - A lower floor: 22 times 90/124 is about 16 px, off the type scale (display sizes start at 22) and out of the facts voice.
- Screen readers: unchanged. The band's `aria-label` names both nicknames and the halves stay `aria-hidden`, so the code is visual only, as in the hero line score (`nameCode`).
- What the engineer builds: `fitFaceoffBand` checks both nicknames at 22 px first; if either overflows its half, both halves swap in their codes and fit them; `over` stays the report for a code that overflows at 22 (by estimate, none). The same in the intro band.
- Test (test-writer): at 320x480 and 656x300, and the intro at 320 wide, at 100% and 200% text, for a pair with each of the four nicknames above and for a pair of short nicknames: both halves show codes exactly when either nickname fails at 22 px; no band name is under 22 px, wraps, or has `scrollWidth > clientWidth`; no name's rect meets the VS disc's rect; the band's `aria-label` holds both nicknames. PH29's face-off clause gains "or, when either nickname fails at 22, both halves show their codes (R18)".

**R19. Phone sheet titles cap at 150% text (DESIGN.md Typography, `type.screenTitle`; Layout, Phones, Overlays; PH29, no horizontal overflow).**

- Measured: at 656x300 and 200% text, "HALFTIME" at 88 px is about 10 px wider than the short split's 304 px left column, so the column scrolls sideways by about 10 px.
- The same case elsewhere, by estimate (the 314 px measurement scaled by letter width): a one-word title can't wrap, so every one-word phone title wider than its column at 88 px is the case. "HALFTIME" and "CONTROLS" (about 315 to 320 px) and "SETTINGS" (about 300) overflow the stacked 320 px sheet's 288 px of text width and a 296 to 304 px column. "PAUSED" and "FINAL" fit. Titles with spaces ("BOX SCORE", "LAST PLAY", "FINAL, OT", the loading and error titles) wrap at their spaces. So the cap covers every phone title, not only halftime.
- **Ruling.** On phones (stacked and short, menu mode and game sheets alike), every title in `type.screenTitle` (`.panel h1`, `.menu-title`) is display 700 44 px times `min(text scale, 1.5)`: 44, 55 and 66 px at 100%, 125%, and 150% and up. By estimate "CONTROLS" at 66 px is about 240 px, inside 288. The title is never cut: if a measured title overflows at 66, the test reports it to art-director.
- Why 150, not the 125 the strip and band take: those are fixed-height bands. A title sits at the top of a sheet that scrolls, so only width limits it, and 150% is the largest step where the longest one-word title fits the narrowest column. At 200% the title (66 px) stays above the largest sentence (`type.result`, 48 px), so it still reads as the title.
- Rejected:
  - Shrink to fit: a measured size on every sheet, where one cap fits every title.
  - A break inside the word: a cut word.
  - A column that scrolls sideways: no phone screen does (PH29, PH30).
- Desktop unchanged: its sheets are far wider than the longest title at 88 px.
- What the engineer builds: one phone rule for `.panel h1` and `.menu-title` under `html.layout-stacked`. The type-scale tests read `min(var(--text-scale), 1.5)` as text-scaled at 44, on the ten.
- Test (test-writer): at every phone size, at 100%, 150% and 200% text, every title a phone sheet or menu-mode screen draws (at least Halftime, Final, "Final, OT", Box score, Paused, Settings, Controls, Last play and the loading and error titles) has `scrollWidth <= clientWidth`, its column has no horizontal scroll, and its computed size is 44 px times `min(text scale, 1.5)`.

**R20. The engineer's chunk 5 readings.**

*(a) Sideways sheets: confirmed, with one correction (DESIGN.md Layout, Phones, Overlays; R9).*

- Confirmed: in short mode the box score, the game log, halftime and final take R9's split form: content on the left in the field column's width, scrolling; rows on the right in the side column's place, pinned at the bottom. On halftime and final the left column holds the title, then the band, then the line score and the rest. Settings and Pause stay over the side column.
- **Corrected: Controls takes the split too.** R9's test is what a sheet is for. The box score, the log, halftime and final are mostly content to read plus a few rows, the Last play sheet's shape. Controls is the same shape: tables to read and one Back row. Over the side column at 656x300 it leaves, by estimate, about 120 px of table under its title and Back. Settings and Pause are rows: the rows are the content, and they belong under the thumb where the call tiles were.
- The screen table said "band across the top, line score and rows side by side" for halftime and final. Retired: by estimate at 656x300 a 160 px band under the bug's band leaves about 84 px for the title, the line score and three 48 px rows. It is amended.
- Menu mode (no game): Settings and Controls stay a centered sheet, as the table says.
- Test: at 656x300, 750x360 and 860x330, the box score (each tab), halftime, final and Controls are in the split form, rows inside the side column's x range and bottom aligned, the content left of them; Settings and Pause lie over the side column.

*(b) The band's words and the hero line score cap at 125%: confirmed (DESIGN.md Pregame, "On a phone"; "Chunk 2 build rulings" gap 6).*

- Everything on a phone face-off band (Away or Home, the You tag, the city, the nickname or code, the score, VS) and the hero line score follow the text size up to 125%, `min(text scale, 1.25)`, as the bug and the strip do. The band keeps its height (140, 160, 200 px) and grows taller only when its words at that size need more (a wrapped city, the score under the name). The JS fit uses the same capped scale, as built.
- Why: the band is a team block of fixed height, a graphic like the bug. Every fact on it is also in the box score at full text size, one tap away.
- Test: at 150% and 200% text, every size on the band and in the hero line score equals its 125% size, and the band's height equals its 125% height.

*(c) The Controls touch table: corrected (DESIGN.md Do, "Use plain words"; Touch for every key).*

- Four problems in the built wording: "the strip" and "a mark" are our names, not the player's; "tile" disagrees with the one-time help's "Hold a row"; "under the field" is wrong in short mode, where the play bar is in the side column; and the phone's back opens the pause menu only on the first screen of a call, so it isn't the pause path.
- `TOUCH_CONTROLS` becomes these 10 lines, what to do then the touch:

  | What | Touch |
  |---|---|
  | Pick a row | Tap it |
  | Preview a call | Hold its row to see it on the field. Lift to call it, slide off to cancel |
  | Go back | Tap Back, or use your phone's back gesture or button |
  | Pause | Tap Menu at the top right |
  | Last play, details, replay | Tap the Last play lines, or the Last play button at the top right |
  | Skip a play or change its speed | Tap Skip or Speed at the bottom while the play runs |
  | Player card | Tap a player on the field. Previous and Next, or a swipe on the card, page it |
  | Replay | Play, step or jump with the buttons; drag or tap the bar |
  | Game log | Scroll it with a finger |
  | Matchup intro | Tap anywhere to skip it |

- Test: the table pins these strings, and none contains "strip", "mark" or "tile".

*(d) Dense tables: confirmed (DESIGN.md Layout, Phones, Dense tables).*

- The two-line form shows every column again, not only the dropped ones. Why: a dropped column is a fact the player can't see, and once each row is two lines, width no longer limits it. The table is two lines at 200% text whatever its width (screen table).
- The drop orders are confirmed, each keeping the columns a box score reads first: Passing drops Sk; Rushing, Long; Receiving, Long then Tgt; Defense, FR then FF; Kicking, Long; Punting, Yds (punts times the average, both kept). The team table and the by-quarter table have no drop order: they go straight to two lines, the by-quarter table after its codes.
- Test: at 320x480 at 100%, each table with a drop order drops in that order and stops at the first fit; in the two-line form every column's "label value" pair shows; no table has `scrollWidth > clientWidth`.

*(e) Rows that would take more than half the sheet follow the content: confirmed for chunk 5's sheets (DESIGN.md Layout, Phones, Overlays; Decision 10; "Every screen", rows at the bottom).*

- On the phone box score and game log, halftime, final, Settings and Controls, outside the short split: when the pinned rows would be more than half the sheet's height (200% text, or the box score's tab rows), they follow the content and the sheet scrolls as one. Otherwise they stay pinned.
- Why: pinned rows over half the sheet leave the content a slit, and the screen table's own "rows at the bottom" says rows follow content that is longer than the screen. System back does Esc on every one of these sheets.
- Cost, accepted: at 200% text, Back can sit below the fold until the player scrolls.
- Not extended: the Last play sheet keeps its pinned rows (R9: Back is never scrolled out of reach), and the player card keeps Decision 10. Pause is rows only, like Settings: the engineer checks it at 320x480 and 200% text, and if a pinned row or the seed line can't be reached, Pause takes this rule too.
- The choice is made when the sheet opens and on resize or a text size change, never when a tab changes (the rows' height doesn't).
- Test: at 320x480 at 200% text the box score's rows follow; at 390x660 at 100% halftime's rows are pinned; switching box score tabs never changes the choice.

*(f) The sideways main menu wordmark: confirmed (R17; DESIGN.md Main menu).* It is the same fixed 44 px wordmark, on one line where "CLIPBOARD FOOTBALL" fits the brand column, else on two. Why: a sideways phone is short of height, not width, and by estimate `type.wordmark`'s 56 px would add about 24 px to a two-line brand. Test: R17's PH29 test at 656x300.

*(g) Pregame built in CSS only: accepted, with two conditions.* It is the halftime band at another height and the tale of the tape, and no built path reaches it, so a path to it would be a feature nobody asked for (team select is specced, not built).

- Test-writer renders it by putting it on the stack (as selection-scroll.spec-check does) at 320x480, 390x660 and 656x300, at 100% and 200% text: the band 140 px with 16 px padding, R18's names, the tape's values at the ends, the rows at the bottom, no horizontal overflow.
- Art-director looks at screenshots of it once a build reaches it, before it ships to Joseph (DESIGN.md Still open).

**R21. Pregame on a phone: the tale of the tape, and the band's width (2026-12-08; DESIGN.md Pregame, "Tale of the tape" and "On a phone"; Principle 6; R18; R19; R20 (b); PH29).** From the chunk 5 engineer's browser checks of pregame, rendered from the stack (R20 (g)). Neither case is new in chunk 5; both are ruled here because R20 (g) accepted the screen.

*1. The tale of the tape at 200% text.*

- Measured: at 200% text the tape's bars shrink to 0 px and each row overflows, by 28 to 41 px upright at 320x480 and by 3 to 12 px in the sideways tape column (267 px; the band runs 558 px across the top). The row is one line (value, bar, label, bar, value) with four 16 px gaps, and the values (display 28 px times the text scale) and the labels (13 px times the text scale) have no cap. At 100% upright, by estimate, the bars get only about 16 px each.
- **Ruling: on phones (stacked and short) each tape row takes two lines.** First line: the unit name, centered, `type.label` `chalkSoft`. Second line, 4 px under it (the gap the face-off half already uses between its words): the away value at the far left, the away bar, the home bar, the home value at the far right, with the built 16 px gaps. The bars still grow outward from the center, which is now the gap between them, under the unit name. The values stay display 700 28 px times the full text scale, uncapped, and so does the label. Desktop keeps its one-line row.
- By estimate, with "99" at 56 px (200%) about 56 px wide: each bar gets about 64 px on the 288 px tape at 320 upright (with part 2 below) and about 53 px in the 267 px sideways column. At 100% upright, about 90 px.
- Why two lines and no cap: the overflow comes from putting three texts and two bars on one line, not from the size of any one text. R19's rule is to cap only where width limits a size and only as far as needed. Once the label has its own line, every size fits at 200% by estimate, so the values, the facts of this screen, keep the full text size. R20 (b) capped the band because it is a fixed-height team block; the tape is a list of rows on the stage that can grow taller.
- Rejected:
  - A 125% cap on the values and labels, as the band has: by estimate the one-line row at 125% still leaves the bars about 0 px at 238 px and about 20 px at 288. The bar, the row's picture, is still the part that gives.
  - Dropping the bars at large text: the values carry the number, but the bars are the one-look answer to "who is the underdog", the tape's job.
  - Shrinking the label: it is already 13 px, the smallest size on the scale.
- **Bar floor (designed): each bar's track is at least 32 px wide** at every phone size and text size. Under it the bar's length stops reading as a comparison. If a measurement falls under 32, the test reports it to art-director; nobody adds a step.
- What the engineer builds: under `html.layout-stacked`, the `.tape-row` grid becomes two rows: the label across all columns in the first, then value, bar, bar, value in the second. No new color, size or gap.
- Test (test-writer): at 320x480, 390x660 and 656x300, at 100%, 150% and 200% text, for each tape row: `scrollWidth <= clientWidth`; each `.tape-bar` is at least 32 px wide; the label's rect lies above the bars' and is centered on the gap between them within 1 px; the away value's left edge and the home value's right edge sit at the tape's edges; the values' computed size is 28 px times the text scale. Desktop's one-line row is unchanged (golden at 1280x720).

*2. The band's width at 320.*

- Measured: at 320 wide the pregame sheet's own side padding (the menu-mode sheet's 24 px, inside the menu frame's 16 px) leaves the band 238 px wide, not the 288 px of halftime and final. "Prairie Rock" wraps, and "Westerly" runs up to the VS disc. By the built fit (`band.clientWidth / 2` less 16, 32 and 6), a half's room is 65 px against halftime's 90.
- **Ruling: the pregame band takes the halftime and final band's width.** On phones the pregame sheet takes the phone sheet's geometry: the window's full width inside the side insets, top corners `radius.lg`, 16 px side padding plus the insets, as the halftime and final sheets have. Its surface stays `color.surface` (a menu-mode sheet, not an overlay). The band, the tape and the rows sit inside that padding, so the band is 288 px at 320, 358 at 390. The "Pregame" label above the sheet keeps the frame's 16 px.
- Why this width and not full bleed: pregame, halftime and final are one face-off band on one kind of sheet, so at one window size a team pair should get the same room and so the same names, codes or nicknames (R18), on all three; R18's measurements were taken at that width. The intro is full bleed because it is a moment over the game with no sheet. A band wider than the sheet it sits on would break the sheet's edge (Principle 6: no surface inside another, except the named ones). And the menu sheet's 24 px inside the frame's 16 px is 40 px a side of chrome on a 320 px phone, with no job there.
- Rejected:
  - Full bleed (320 px, 106 px of room): the band would leave its sheet, and pregame and halftime would show different names for the same pair at the same width (KINGFISHERS fits 106, not 90).
  - Keeping the card padding: 65 px of room puts most nicknames into codes and wraps most two-word cities, for padding with no job.
- **R18's fit measures the real half.** Confirmed as built: the room is the band's own `clientWidth` as laid out, in layout px, halved, less the 16 px padding, the disc's 32 px radius and 6 px of clearance. Never a width assumed from the window or the sheet. R18's "no name meets the VS disc" covers every word on a half: the side label and You tag, the city, the nickname or code. Those words are fitted to the same room, so "Westerly" running to the disc is a failure of the city, ruled next.
- **The city may wrap, at its spaces only.** It is a place name in the sentence voice (`type.row` 600), and a two-word city on two lines is not a cut. The band grows to hold it (R20 (b)). It never breaks inside a word and never meets the disc. When one word of either city is wider than its half, both cities step down the Inter scale together, 17, 15, then 13 px, each times `min(text scale, 1.25)`, then 13 px at 100% text, and stop at the first size where every word fits. If a word still doesn't fit, the test reports it to art-director. By estimate, the longest one-word city in the league, "Brightwater" (or "Stonebridge"), is about 105 px at 17 px against 90 px of room and about 80 px at 13. Why both halves: the cities are a pair, as the names are (R18). Why steps and not a fitted size: the city is sentence type, which keeps to the scale's sizes. The nickname is a display fact, and DESIGN.md lets it shrink to fit.
- The same city rule holds on halftime and final, whose bands have the same room.
- What the engineer builds: (1) the phone pregame sheet geometry above, in `styles.css`; (2) in `fitFaceoffBand`, before the nickname fit, the city step-down over both halves against the measured room; the nickname and code fit (R18) then runs as built.
- Test (test-writer): at 320x480 and 390x660, the pregame band's width equals the halftime band's at the same size (288 and 358 px). At 320x480, 390x660 and 656x300, at 100% and 200% text, on pregame, halftime and final, for pairs that include Prairie Rock, Westerly, Brightwater and Stonebridge and for one pair of short cities: no word on a half (side label, You tag, city, name) has a rect that meets the VS disc's rect; no city word is split across lines; both cities share one size, and it is the largest step that fits; the band's height holds every word. Halftime's existing fit tests pass unchanged where no city steps down.

## Open question 9: getting into replay when the Last play line is hidden (decided 2026-12-06)

Status: decided by Joseph on 2026-12-06. (Written as "Open question 5" and renamed 9 the same day, because "Questions for Joseph" already holds questions 1 to 8, decided 2026-12-05; Open question 5 there is the phone gate.) It answers the note under R10 and DESIGN.md's Still open item "Replay by touch when the Last play line is hidden". Joseph's answers:

1. **Option B.** Replay lives only on the Last play sheet, as a row after Game log: Copy details, Game log, Replay, Back. The R key opens it. The Last play line loses its Replay button on phones, in stacked and short, so its label row goes back to the label alone.
2. **Done in replay mode returns to the calling screen**, not the sheet.
3. **No record:** when there's no replay record (for example a resumed game whose event can't rebuild it), the row shows as off with the reason "No replay for this play." Under reduced motion the row works and replay mode shows stills.

Applied the same day by art-director: Decisions 5, 7, 8 and 12, Layout (Stacked sketch and Last play line, Replay mode), Motion and feel (one-handed), the touch table (R), the screen table, States, PH16, PH23, PH33, R9 (four rows in the side column) and R10; DESIGN.md Layout, Phones (Last play line, Replay mode, Overlays) and Still open; docs/DESIGN_HISTORY.md. The rest of this section is kept as it was put to Joseph; "Common to A and B" is now the Replay row's rule, with the open wording in it answered by answer 3.

**Problem.** Decision 8 puts the phone's only way into replay mode, by touch, on the "Replay" button at the right end of the Last play line's label line. The line is a fit step: it hides at stacked step 4, and in short mode after its smaller forms (R5, R10). Then the strip shows "Last play" beside Menu, and the strip has no width for a third button (R8: at 125% text it needed two extra steps to fit two). So a touch player sometimes can't replay. It isn't rare: the build hides the line on Play type at 750x360, and by R3's estimate 390x660 runs Play type at step 3 or 4. PH16 needs replay by touch at both sizes.

**User.** The working user of this spec, on his phone, one-handed (P1). He replays the odd big play, not every play (the scrubber's assumption). He reads the result and the why first (P4).

**One more fact the options turn on.** Replay isn't built yet. When chunk 4 adds it as specced, its 44 px target makes the line's label row 44 px tall, against about 16 px for `type.label` alone (13/1.2), by estimate. The target can't reach up into the strip (Menu sits right above it) or down into the line's text (that is the sheet's target). So the specced button adds about 28 px to every form of the line, by estimate, and R10's measured forms don't include it. By R3's estimates, at 390x660 Play type leaves about 39 px for the line beside a 134 px board (173 less 134). A form with a 44 px label row can't fit there; the first sentence under a 16 px label row might (about 16 plus one 17 px line, by estimate, to measure).

### Options

Every option keeps R (unchanged: it opens replay mode on the calling screen in stacked and short, and in A and B it also picks the new row while the Last play sheet is open). None changes replay mode's layout, the strip (R2, R8) or the Last play line's fit steps (R5, R10).

**A. A Replay row on the Last play sheet, and the line keeps its Replay button.**
- Sees and taps, stacked: when the line shows, "Replay" at the right end of its label line, as Decision 8 says. When it's hidden, the strip's "Last play" opens the sheet, and its pinned rows read Copy details, Game log, Replay, Back. Short: the same, with the rows in the side column's place (R9).
- Taps: 1 when the line shows; 2 when it's hidden (Last play, then Replay); 2 by the sheet in either case.
- Costs: about 28 px on every form of the line, by estimate (above), so the line, and the why with it, hides sooner; at 390x660 Play type the one-tap path would rarely be on screen. Two places to learn. The sheet's pinned rows grow by one row (48 px and a 6 px gap) in both modes.
- Rules touched: Decision 7 (the sheet's rows; its "Choices on it: 3" becomes 4), Decision 8 (a second way in), the screen table (Last play sheet, Replay), Touch for every key (R), R9 (four rows in the side column), PH16, PH23, `lastPlaySheetScreen`.

**B. Replay lives on the Last play sheet only; the line loses its button.**
- Sees and taps, stacked: the line is "Last play" and its text, one target, with no button on it. Tapping the line, or the strip's "Last play" when the line is hidden, opens the sheet; Replay is the row above Back. Short: the same, rows on the right (R9).
- Taps: 2 whether the line shows or not.
- Costs: a second tap on a feature used for the odd play, on every phone. Nothing on the calling screen says replay exists, so the player finds it in the sheet (P2's kind of risk; test below). The sheet's rows grow by one row, as in A.
- Gains: the line's label row stays about 16 px, so every form is about 28 px shorter than as specced, by estimate, and the line, the why's only place on a phone screen, holds on screen longer (P4; R10's reasoning). One place to learn, the same at every size and fit step. Replay leaves the top of the screen: the only top targets become Menu and the Last play line (Motion and feel, one-handed). The sheet is read top to bottom, result and why first, then the rows, so the why comes before the replay is offered.
- Rules touched: all of A's, plus Decision 7 and 8's text, the stacked diagram and Last play line bullet, Replay mode's "Entered by the Replay button", Motion and feel's top-targets line, R10's "the label line with Replay is not counted" (moot), and DESIGN.md's Last play line and Replay mode bullets (art-director, after Joseph decides).

**C. Replay moves to the call sheet's label line, at its right end.**
- Sees and taps, stacked: the breadcrumb line at the top of the sheet reads "Play type" on the left and a "Replay" text button (44 px target, the strip's button style) on the right, on every calling screen with a record. The Last play line loses its button. Short: the same, at the top of the side column's sheet; when the note line hides, R13's status takes the breadcrumb's place to the left of Replay.
- Taps: 1 whether the line shows or not, close to the thumb (just above the first tile, so near PH11's reach line).
- Costs: the breadcrumb row grows to hold a 44 px target, about 10 to 16 px of sheet on every calling screen, by estimate (the row is now about 16 px plus 12 px of top padding and the 6 px gap; the target can't reach up into the field, where a tap opens a player card). A control about the last play sits on the sheet that answers "what now", among the counted choices: it counts for none of the seven (Decision 7), but on Play type the eye meets eight targets. In short, after the note line hides, R13's status shares its line with Replay, and the storage warning (two lines at 296 px by estimate) may need a third line, so the held height grows. At text over 125% the sheet scrolls inside itself, so Replay must be pinned out of the scroll. It's a new element on the sheet, built from existing tokens.
- Rules touched: Decision 7, Decision 8, the stacked call sheet bullet and DESIGN.md Call sheet, R13, PH10 (held heights), PH11 (sheet height), Touch for every key (R), PH16, PH23.

**Common to A and B, the Replay row:**
- Label "Replay", key chip "R" (keyboard mode shows it; R picks it), placed after Game log and before Back, so 1 and 2 keep their keys (Touch for every key, L) and Replay sits second nearest the thumb.
- Off with its reason when there's no record, not hidden: first play, "no play yet" (Copy details' reason); resumed with no rebuild (Decision 12), "No replay for this play." (Joseph, 2026-12-06). Why off and not gone: a row that comes and goes moves Back.
- Reduced motion: on; replay mode opens with stills (PS17), as the button would.
- Tap: the sheet leaves in one frame and replay mode opens by its own in-motion. Done and system back return to the calling screen, not the sheet. Why: the common next step after watching is a call, and a return to the sheet would cost a tap to close it. Rejected: return to the sheet. Decided by Joseph 2026-12-06; cheap to change after the playtest.
- Focus after Done: the Last play line, or the strip's Last play button when the line is hidden.
- Short, R9's rows column: four 48 px rows and three 6 px gaps are about 210 px. By estimate that's within a few px either way of the room at 800x280. If it doesn't fit, the rows take short mode's tile step (44 px, 4 px gaps, about 188 px), still the target minimum. Back is never scrolled out of reach.
- The cap: the Last play sheet goes from 3 choices to 4, under seven, and none of them changes the game. It is not a management screen, so the five-decision rule doesn't apply.

### Tap counts

| | Line shown | Line hidden (stacked step 4, short) | Fit step 5 or text over 125%, line back (R5) | Keyboard |
|---|---|---|---|---|
| A | 1 | 2 | 1 if the line came back, else 2 | R |
| B | 2 | 2 | 2 | R |
| C | 1 | 1 | 1 | R |

### Recommendation: B

Replay belongs with the last play, and the Last play sheet is the one place on a phone that always reaches it, at every size and fit step. B puts it only there, so the player learns one path, and the line drops the 44 px button that, by estimate, pushes the line and its why off screen on the first screen of a call at common sizes. Two taps is a fair price for something used on the odd big play. The why stays on screen more often across about 150 calls a game, which is what P4 asks. A's one-tap path is mostly gone at the sizes measured so far, while its height cost is paid on every call. C gives one tap, but it pays height on every calling screen and puts a look-back control on the sheet whose job is the next call.

What would change it:
- The measurement. Chunk 4 measures, at 390x660 and 750x360 on Play type and Formation, whether the line shows in a smaller form with a 16 px label row and not with a 44 px one. If the line is hidden either way, or shown either way, B's height argument is gone, and A wins on tall phones for one tap.
- Discoverability (PH33). Ask Joseph after the first half whether he found replay, and how. If he didn't, show a Replay hint where the line has room, which is A.
- If Joseph replays most big plays and two taps feel slow in the playtest, C is the one-tap answer, with its height cost measured.

### Not chosen, any option

- A third strip button: R8, no width; two buttons already needed two extra steps at 125% text.
- Renaming the strip's "Last play" to "Replay" when the line hides: it would remove the only path to the result and the why (P4).
- A Replay button over the field: the player card is the one thing allowed over the field (DESIGN.md), it would cover marks, and fit step 5 has no field on the calling screen.
- A last form of the line that is just its label row with Replay (44 px), before the strip button: at 390x660 Play type it needs more than the about 39 px R3 leaves, by estimate, so the board would hide (step 5) to show a button.
- A gesture (double tap on the field, a hold on the strip's Last play button): hidden, and Decision 5 already rejected gestures as the way to do a thing.

### States (A and B)

- Line shown, record exists: A, the line's button and the row; B, the row only.
- Line hidden: the strip's Last play, then the row.
- No record (first play, resume with no rebuild): the row off with its reason; in A the line's button hidden, as the screen table says.
- Reduced motion: the row on, replay mode with stills.
- Rotation with the sheet open: rows move between the bottom (stacked) and the side column (short) as R9 says; Replay stays third.
- Loading, error, permission denied: none new. The sheet opens only on the calling screen, never mid-play.
- Model output: replay shows engine facts only. If a frame and the text disagree, the text wins and it's a bug (Model output). The row adds no output.

### Put to Joseph (decided 2026-12-06, answers at the top of this section)

1. A, B or C (recommended: B). **B.**
2. Done returns to the calling screen, not the sheet (recommended). **Yes.**
3. The off reason when a resumed game has no record. **"No replay for this play."**

Still open after the decision: the "What would change it" checks above. Chunk 4's measurement (whether the line shows in a smaller form at 390x660 and 750x360 on Play type and Formation with a 16 px label row) and PH33's question (did he find replay, and how) can reopen A. Also flagged, not for this question: Open question 4's desktop windows with no board will need a way into replay mode without R. Desktop keeps D's separate details sheet, so it's its own small decision.

## Open questions 10 and 11 (2026-12-08, waiting on Joseph)

Both come from Decision 15. Neither blocks the build: it lands at 0.8 and with the 5.75 floor, and both answers change one constant or one sentence.

10. **How small may the game be drawn?** `FIT_SCALE_MIN` is 0.8: every phone size I can name plays (the tightest, 568 wide sideways, needs 0.87), and at 0.8 labels draw at 9.6 px and targets at 35.2 px. At 0.75 a phone that reports 240 px wide, or a 360 px phone at 150% browser zoom, would play too, with 9 px labels and 33 px targets. Recommendation: keep 0.8, and go to 0.75 only if PH41 at 0.8 shows no wrong picks and labels that read.
11. **Does Decision 15 replace Open question 8's lower floor?** On 2026-12-05 you chose to lower the field floor toward 5.25 px per yard if PH4 passed there, so phones set to large text would play. Decision 15 already plays them (a 360 phone at 115% is 313 px wide and plays at k 0.98) with the floor kept at 5.75 and no new spacing proof in `field.ts`. The difference: with the lower floor, marks and text keep their full CSS size on those phones; with the scale, they draw about 2% to 20% smaller. Recommendation: let Decision 15 replace it, and drop the 5.25 work.

## Chunk 6 as built (2026-12-25, engineer)

The franchise screens and F4, Pick your team, follow the screen table on phones. Desktop is unchanged. Quick play's team select (docs/specs/m2-team-select.md) isn't built, so it has no phone form yet. Checked in Chromium at 390x660, 320x568, 667x300 and 750x360, text at 100% and 200%; not on a real phone.

- **Tables (PH30):** `FRANCHISE_TABLES` in `denseTable.ts` holds each table's drop order. A table shows all its columns, then drops them in that order (never the name or the sorted column), then takes two lines a row with every column back. At 200% it always takes two lines. A game's two lines are its two teams. The recap is always two lines. The hub's table shows W, L and T only.
- **Drop orders (first to go first):** standings Strk, Conf, Div, PA, PF, Pct; teams and Compare teams ST, Def, Off, then the record or picks; the playoff picture Pct; My team's schedule the opponent's record; rosters the skills, AWR, AGI, STR, SPD, then the number; trade the depth.
- **Draft room:** `phoneRoomFrame` in `app.ts`. The bug's steps are A6's three, then the next pick moves to a line under the digest, then the team's code, then the bug's words at 100% size (large text only); where it still can't share a line with Compare and Menu, they take their own. The board shows the rating it is sorted by, beside OVR; the others are in the player's sheet. A tap on a row selects him and opens his sheet, a second tap or Close shuts it. The first tap never drafts.
- **The board's height:** it takes what is left and scrolls inside itself. Where that is under 200 px upright (132 sideways) the screen scrolls too.
- **The bar:** the screen's choices as 44 px buttons, pinned, no key hints in touch mode. It follows the content when it is over half the screen (R20 e). A choice with its own control isn't in the bar too: the tab strips' key, and Enter in touch mode where a tap on the row does it.
- **Overlays** (draft menu, log, Compare teams, Franchise menu, Trade with) are sheets from the bottom with one scroller. Compare teams upright puts the comparison over the list, and a tap on a team brings it into view.
- **Bands:** hub 140 px, week results 120 px. The week's band grows when the words need more: with a two-line city it is about 162 px at 390.
- **Words in touch mode** name the button, not a key: the draft guard, the empty Targets tab, the seed row, Finish it for me and the trade partner prompt.
- **A tap that picks a row does nothing else.** The browser's click for the same tap used to land on whatever the pick had drawn under the finger: on an upright phone, tapping Your team picked a team from the list unseen. `onRowClick` stops it on every menu and panel.

### Design review of chunk 6 (2026-12-26, rulings as built)

These replace anything above that says otherwise.

- **Defensive packages:** the personnel line shows only on a choice that puts players on the field. Timeout says how many are left; Same call and Earlier call have no line.
- **Kick's note:** while Kick is off, its tile states the 4th down rule, so its note leaves that sentence out. The catalog is unchanged. At 360x640 the Last play line now stays once Same call holds a call. Once Earlier call holds a different one too, the sheet is a row taller and the line still becomes the strip's button (open, see below).
- **One call:** `CallHold` in `phone.ts` remembers what the fit steps took away since the call began. A block may hide but not return until the next request, a new window size or a new text size.
- **Draft room:** at 150% text and up, upright, the board comes right after Position and Sort, with the digest, next pick and needs under it. The mark column is always there. Exception to "always with the word Target": on the board the diamond stands alone; the word is there for screen readers and on the bar's Target button (M4, below). Key I opens and closes the player's sheet.
- **The draft bug's added fit steps:** after A6's three, the next pick moves under the digest, the team shows its code, then the words stay at 100% size.
- **Roster:** names don't wrap, so the columns drop in order, the number last. The two-line form keeps the name, position, depth, overall and the sorted column (`lines` in `FRANCHISE_TABLES`), the exception to "every column back".
- **Trade:** no Depth upright. The last column always holds "In", and each name its bold width, so a tap moves nothing. Propose scrolls the answer into view.
- **Compare teams, upright:** the list first, until a team is picked.
- **Player cards at 150% and up:** franchise card labels sit above their bars. The in-game card's name stops at 125%, its rank column reads "Rank", and its "Ratings" heading is for screen readers only.
- **Rows:** in touch mode menu and sheet rows give up the hidden key hint's space (the main menu's sheet keeps it, CL41), and Pause doesn't name D and L. The app starts in touch mode when `(pointer: coarse)` matches.
- **Final:** the disc says FINAL, or FINAL OT.

### After the merge with M5 rosters and player training (2026-12-26, engineer; ruled by art-director the same day, below)

- **Roster with Snaps:** columns go in this order as room runs out: skills (from the last), AWR, AGI, STR, SPD, then the number. Position, depth, name, OVR and Snaps always stay. The two-line form keeps depth, OVR, Snaps and the sorted column.
- **Trade, upright:** there is no Depth, so a man who is out has "Out 1 game" in small type under his name.
- **Your order:** in touch mode the roster's line says "Automatic goes back to best overall first.", since it can't name the A key.
- **Games in two lines (week results, bracket):** the "You" tag goes under a name it has no room beside, and a name too long for its column breaks, so neither covers a score.
- **One fitting rule:** franchise tables take their columns from `FRANCHISE_TABLES` only. M5's own `data-drop` lists on them are gone.

At 360x640 with both Same call and Earlier call filled, the sheet is 386 px and the Last play line hides (about 32 px short): ruled below, M2. Android Back in franchise screens (PH17): settled 2026-12-28, it goes up one screen (docs/specs/m2-close-and-back.md).

#### Art-director rulings (2026-12-26)

From the screenshots of the merged build and Chromium at 320x568 to 430x932, 100% to 200% text. "Measured" is from that run, on a build of the phone work before the season stats merge. Not seen by Joseph.

- **M1. Accepted as built:** the Roster column order with Snaps and what its two-line form keeps; "Out 1 game" under the name in an upright Trade; "Automatic goes back to best overall first."; the "You" tag under a name with no room; `FRANCHISE_TABLES` as the one fitting rule.
- **M2. The Last play line at 360x640: accepted.** It hides and the strip's "Last play" button takes over, as the fit steps say. The board is at its 19-yard floor there, and the sheet's tiles are the choices. A call spelled out stays a full tile, so no row can be saved safely. One call, one field still holds.
- **M3. A team name never breaks inside the word: revise.** At 320 and 200% text week results read "Prospe / ctors" and "Cyclon / es". In a table of games (week results, bracket), when a name doesn't fit its line: first "Final" moves to its own line under the two teams, then the whole table shows team codes. Screen readers still hear the nickname. `overflow-wrap: anywhere` on `.lines.game .team` goes.
- **M4. The draft bar never changes shape: revise.** Tapping Target turned one row into two at 360, 375 and 390 wide, because "Remove target" is longer. Measured at 390: Auto-pick then covers the spot where Target was, and a pick can't be undone. So a second tap to take the target off drafts a player. The word stays "Target". On, it gains the diamond and `aria-pressed="true"`. The diamond's room is held when it is off. The Draft button always has room for two label lines. This replaces "Remove target" in the chunk 6 review above. At 320 the bar has two rows either way, and the buttons still don't move.
- **M5. The in-game player card at large text: accepted with two changes.** Read as the in-game card, whose ratings scroll between a pinned header and footer: with the mark mid-screen at 200%, about one rating shows. The scroll is right, because the name and Back must stay. To give the ratings room: number, position and team stop at 125% like the name, and the card opens below its mark only with 240 px times `min(textScale, 1.5)`, else on the taller side. It still never covers its mark. Passes when, at 360x640 and 200%, at least one whole rating and part of the next show for any mark.
- **M6. The hub's title at 320 wide: revise.** Measured: at 150% and 200% text "PROSPECTORS" is 341 px in a 288 px column, so it is cut and the screen scrolls sideways (357 px). This is the case R19 asked to have reported. A phone title in `type.screenTitle` whose longest word is wider than its column shrinks until the word fits, never under 44 px. "PROSPECTORS" comes to about 55 px and "BADGERHOUNDS" to about 49, so 44 is never reached at 320. The record wraps under the name, as now. It applies to every phone title. Nothing else on the hub ran past the edge.
- **M7. Tab strips on a phone (League, Roster units): the wrap is accepted, with even lines.** DESIGN.md, Tab strip. Measured with a fifth League tab: one line from 360 up, 4 and 1 at 320, where it should be 3 and 2.

Tests to add or change: the "Remove target" test follows M4 (the ruling changed, not the test's strictness); the draft bar's button rects are the same before and after Target at 320, 360, 390 and 430; PH29 on the hub with "PROSPECTORS" and "BADGERHOUNDS" at 320 and 150% and 200%; no team name is split across lines in week results and the bracket at 320 and 200%.

## Chunk 7 so far (2026-12-25, engineer)

PH34 stays open: it needs the icons, which Joseph is supplying. `packages/app/public/manifest.webmanifest` and its link in `index.html` ship now with the name, `standalone`, the two colors and a start URL and scope relative to the manifest, so any Vite base path works. They name no icon until the five files exist. docs/ASSETS.md (`app.icon`) has the edit to make then, and `install-manifest.test.ts` checks it. The fields were checked on MDN. No service worker.
