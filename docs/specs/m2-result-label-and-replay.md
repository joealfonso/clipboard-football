# M2: the result tag on the field and the replay row under it

Status: draft, 2026-12-08. Author: designer. Owner: Joseph. Branch: m2/result-label-replay (cut from m2/phone-layout at 733e74f). Builds after phone layout chunk 5 (menus, in build on m2/phone-layout) merges into this branch.

Source, Joseph's words (2026-12-08): "instead of having a whole sentence state the last play, remove that. instead when the play end, label what happened "15 yard gain" "sacked for a loss of 7 yards" and have a button for a replay with a slider. the main focus and UI should be built around the field. play calling, and player management. player fatigue will be in soon as well"

His answers the same day, decided, not reopened here:

1. The why moves off the game screen. The game screen shows only the short label. The full result sentence and the engine's why stay one tap away (the Last play sheet on phones, Details on desktop), in the game log and in the screen reader live region. How the why is made does not change: it still comes only from engine factors.
2. The label is drawn on the field at the whistle, a broadcast-style tag, and it stays on the resting field (the board) while you call the next play. No Last play text block above the field.
3. A Replay button and a scrub slider sit directly under the field on every screen size, desktop and phone. **This reverses his 2026-12-06 ruling** (docs/specs/m2-phone-layout.md, "Open question 9", option B) that on phones replay opens only from the Last play sheet.
4. This pass builds the label and the replay control only. The layout is field-first and reserves a players zone for in-game fatigue and substitutions (M5 stamina, maybe sooner). The players panel itself is not designed or built here, and no placeholder ships.

Scope: the calling and play screens on desktop and phones. No sim change, no timeline change, no save change, no new data file, no schema change. Where this file says nothing, DESIGN.md, docs/specs/m2-play-scrubber.md ("the scrubber spec") and docs/specs/m2-phone-layout.md ("the phone spec") stand.

Final means decided here; change it only with a reason. Open means waiting on Joseph (Open questions) or on a measurement. Every pixel figure marked "by estimate" comes from the figures in the U1 table of docs/specs/m2-calling-screen-pass.md and the phone spec's budgets, not from a measurement.

## Problem

1. After every play the calling screen spends its best space on a sentence. On desktop the Last play block takes about 176 px of the left column on the first screen of a call, by estimate, and at 1024x600 and 1280x720 (with the matchup strip) that pushes the board under its 180 px floor, so the field isn't shown at all. On a phone the Last play line takes about 90 px of a board that is often under 250 px.
2. A player reads that sentence about 150 times a game. Most of the time he needs one fact from it: how far the ball went, or what went wrong. The sentence makes him read names and clauses to get it.
3. The board's height changes between the first screen of a call and the next (desktop: the full card, then the compact one; phones: the line's forms), so the picture jumps under the eye at the first key.
4. On a phone, replay is two taps away behind a sheet (Open question 9's option B). Joseph wants it one tap away, next to the field it plays on.
5. Player fatigue and substitutions are coming. Today's layout has no place for them, so they would force another layout pass.

## User

There is no `docs/research/personas/` folder, so I can't point to a persona. Working user, as in every M2 spec: Joseph and players like him, who know football, play on a laptop with the keyboard first and on an Android phone with one thumb, and call about 150 dead balls a game.

Assumptions that carry decisions, each with its test:

- **A1 (kept from docs/specs/m2-calling-screen-pass.md).** On the first screen of a call the player reads what just happened; after the first key he is building the next call. It drives hiding the tag once the board shows a preview (Decision 4). Test: in the next playtest, note whether Joseph goes back to the first screen (Esc) or opens Last play to re-read the result while building a call. If he does more than rarely, Open question 2's alternative comes in.
- **A2.** A short tag carries what the player needs from most plays, and he opens the full sentence or the why only on plays he wants to understand. It drives removing the text block. Test: in the playtest, ask Joseph after the first half whether he missed the sentence, and count how often he opens Last play (D or the strip button) in one half. If he opens it on most plays, the tag is missing a fact; find which one before adding text back.
- **A3.** A play glyph beside a track reads as "replay this" without a word label. It drives a glyph-only button (Decision 7). Test: PH33's question "did he find replay, and how" stays in the phone playtest; ask it on desktop too.
- **A4.** Phone players want the bigger picture when they ask for a replay. It drives the phone button opening replay mode instead of playing on the small board (Decision 8). Test: ask Joseph after a phone game whether he used the slider in place, the button, or both, and whether the mode felt like a detour. Cheap to flip (Decision 8, "What would change it").

The phone spec's P4 ("a phone player still reads the why line") was the reason the why stayed on the phone screen. Joseph's answer 1 overrides it. Its test changes: after a phone game, ask whether he opened the why at all, and on which plays.

## What the viewer reads first

At the whistle, and on the first screen of a call:

1. The ball and the tag beside it. At the whistle the eye is already on the ball (the phone spec's R15), so the tag goes where the eye is: no travel to read the result. It is a fact in display caps, the loudest small thing on the field.
2. The score bug and the down and distance (the situation line on desktop, the strip on phones). The down's change motion already pulls the eye there next.
3. The call sheet: what you choose now.
4. The replay row under the field: quiet chrome, read only when you want it. It is the quietest object on the screen on purpose: it is used on the odd play.

During a moment banner (touchdown, turnover and the rest) the banner is first, and the tag waits until it leaves (Decision 6), so the two never compete.

## Decisions

### 1. The result is a tag on the field; the Last play text leaves the game screen

After every play a result tag (`field.resultTag`) is drawn on the field beside the ball, from the whistle until the next preview or snap. It states what happened in a few words ("15 yard gain", "Sacked for a loss of 7 yards"). The Last play text block is removed from the calling screen on desktop (the left column's "Last play" block in both its full and compact forms) and on phones (the Last play line in every form). The full sentence, the event lines, "Before that:", the why and the calls stay one tap away and in the log and live region (Decision 9).

Why: Joseph's request and answer 2. The tag also states the result where the eye already is at the whistle, so the result reads faster than from a sentence beside or above the field. Removing the block gives the field the height (Decision 10).

Rejected:
- A short label in the old text block's place, above the board: it keeps a block of text between the situation and the field, which is what Joseph asked to remove, and it costs the same height on every call.
- A fixed band on the board (a broadcast lower third at the board's top or bottom edge): one place to look, but at rest the follow camera often puts the ball within 5 yards of the board's top (the pan edge), so a top band collides with the ball after a long gain and a bottom band covers the backfield, where the next lineup stands. Near the ball, with a clear-space search (Decision 3), never covers the ball and keeps the result beside the thing it labels. DESIGN.md's chips (FIRST DOWN, the big-play count) already sit beside the ball, so this extends a convention the player already reads.
- Keeping the sentence and adding the tag: says everything twice.

Final.

### 2. What the tag says

The full wording rules are in "Tag wording" below. The rules in short:

- One line, sometimes a second, shorter note line. Line 1 says what happened to the ball. The note says the one other thing that changes the game (a score, a turnover on downs, a flag, who recovered a loose ball). At most one note.
- Built only from the committed play event (or the pending play the Last play text is built from), through the same fields and the same readers the result line uses (`gainOf`, `readDetail`, `ev.penalty`, `after.score`, `playMoment`). Every number on the tag is a number the result line prints. No player names, no jersey numbers, no "you": the tag is about the ball, and the sentence one tap away names the players.
- Written in sentence case, drawn in display caps on the field ("15 YARD GAIN"). Sentence case is what the screen reader and the no-board label line read; caps are DESIGN.md's voice for facts of the game.
- Joseph's own forms: "15 yard gain", no hyphen. Every yard count before a noun takes the same form and stays singular ("1 yard gain", "47 yard field goal", "12 yard return"). The one noun phrase, the sack, follows normal plural ("a loss of 1 yard", "a loss of 7 yards").
- At most 30 characters a line, except a line that carries a penalty's name from data/engine/why.json (the longest, "unnecessary roughness after the play", makes a 42-character line). Words are never cut; a line wider than the tag wraps at a space.
- First down is never on the tag. Why: the FIRST DOWN chip and the bug's flash say it at the whistle, and the new "1ST & 10" in the situation line and the line to gain moving say it at rest. A fifth statement would make most first-down tags two lines. Cheap to add later as a note if the playtest asks for it.
- Out of bounds on a scrimmage play is never on the tag. Why: the result line doesn't say it either (text.ts prints no out of bounds for runs and catches), and the clock fact it matters for is the bug's "Stopped". The tag won't state a fact the sentence doesn't.

Final, except the exact words, which Joseph may change at any time (cheap: one function).

### 3. Where the tag sits

Beside the ball, on the first clear place in a fixed search order, never over the ball.

- **Anchor.** On frames of the last play, the ball as drawn at the timeline's `total` (after a respot, where the ball now is: for an incompletion, back at the line, R16). On a rest-away frame (the idle frame after a possession change, or a public lineup), the ball as that frame draws it.
- **Candidates**, in this order, with `g = markPx / 2 + 8` px: right of the ball (plate's left edge `g` right of the ball's center, plate centered on the ball's height); left; above (plate's bottom `g` above, centered on the ball's x); below. Then the same four, each one `markPx` further out, up to three steps further. Sixteen in all.
- **Slide (art-director, 2026-12-08):** an above or below candidate that crosses a sideline slides sideways until it is 4 px inside it; a right or left candidate that crosses the view's top or bottom slides up or down until it is 4 px inside. It keeps its side of the ball, so a slide never puts it over the ball. Why: a long tag on a phone ("Sacked for a loss of 7 yards" is about 300 px at 390 wide, by estimate) is wider than the space either side of the ball, and without the slide every candidate fails whenever the ball isn't near the middle, so the tag would vanish on exactly the plays a player wants to read.
- **Valid:** wholly inside the playing field's sidelines, 4 px in, and wholly inside the view's visible rect, 4 px in, after the slide.
- **Clear:** at least 2 px from every keep-clear box on the frame: each drawn mark's footprint with its carrier ring and elite pip, each drawn mark label, the ball, the flag marker's square, the down tag (`field.downTag`), the Standout tag and the Huddle tag. Lines and paint are not keep-clear (on-field tags already sit over paint).
- **Pick:** the first valid, clear candidate. If none is clear, the valid candidate with the least overlap area with the keep-clear boxes that doesn't touch the ball; ties go to the earlier one. If no candidate is valid (a view too small for the plate), the tag is not drawn on that frame and the row's accessible label still carries it (LR27).
- **One place per play.** The candidate is chosen once, on the resting frame in the view the player will rest on: the board when the calling screen will show it, else the play field. The play screen's hold uses the same candidate (side and step) at its own scale, so the tag doesn't change sides between the whistle and the board. On phones it is one canvas, so the tag stays put relative to the ball through the return, the way paint does.
- **The FIRST DOWN chip** (a moment, the play screen's hold only) sits under the tag's plate, left edges aligned, 4 px apart (`CHIP.stackPx`); above it when under would leave the view. The chip doesn't take part in the search. Stacked with the tag it takes the tag's form (art-director, 2026-12-08): `radius.sm`, display 700 22 px at the tag's scale, the tag's padding and one-line height, with its own `signal` fill, `ink` text and 1.5 px `outlineDark` outline unchanged, and it enters inside the tag's wipe (the same clip, the same frames) instead of its own pop. Why: today's chip is a 28 px pill at the full text scale; under a 22 px plate with 6 px corners it would be the louder, rounder half of one graphic, and two entrance motions at one spot read as two graphics. With no tag drawn (no valid place, unknown shape) the chip keeps its built form and pop.

Why right first: it is where the chips sat, so the eye's habit carries over; on the board the offense attacks up, so the space beside the ball is usually freer than the space ahead of it (the defense) or behind it (the backfield). Why a search and not a fixed spot: the whistle frame varies too much (a pile at the goal line, a sideline tackle, a punt's two teams spread over 40 yards) for one offset to be safe.

Rejected: placing it on the half away from the ball, as banners do. A banner is a moment that leaves; the tag stays, labels the ball, and must be read with it.

Final.

### 4. When the tag shows

- **From the whistle.** `tagAt` is the later of the timeline's `liveEnd` and the time of the ball's last respot (a `jump` in the ball's plan) when that comes after `liveEnd`. Drawn on every frame of the last play with `t >= tagAt`: the play screen's hold, the board's resting whistle frame, a scrub or replay that reaches `tagAt`.
- **On the resting board** on the first screen of a call (scrubber "state 1"), both on this play's whistle frame and on a rest-away frame. Penalty, challenge and run-off prompts count as state 1 (they show the ruled play).
- **Hidden** when the board shows anything that isn't a resting or last-play frame: a preview of your call (state 2, a hover, a touch hold), your lineup on a deeper screen, the next play's set. Why: the tag labels the picture of the last play. A preview is the next play's picture; its lineup stands exactly where the tag would sit (at the ball), and A1 says the player is building the next call by then. Esc back to the first screen brings it back with the resting frame; lifting a held finger on a first screen brings it back on the next frame.
- **Hidden on a scrubbed or replayed frame with `t < tagAt`.** Why: on an earlier frame it would label something that hasn't happened yet, and it would sit over the action the player is studying. The scrub's event labels and readout name what is happening at that frame instead.
- **Hidden while a moment banner is up** (Decision 6).
- **Gone at the snap** in one frame, with the rest of the calling screen (DESIGN.md: outgoing content hides in one frame).
- **Not across halftime or into overtime.** After the halftime screen, and after the overtime toss, the first calling screen shows no tag: the last play belongs to the other half, and a tag beside the kickoff ball would say it happened there. The replay row still replays that play. Quarter breaks inside a half keep the tag (the drive continues).
- **No last play** (the first calling screen of a game): no tag.

Final, except state 2, which is Open question 2.

### 5. How the tag looks and moves

A flat dark plate in display caps, like a broadcast tag, made only of DESIGN.md tokens. Nothing new but one canvas slot.

- **Plate:** `color.tag` fill (the on-field text backing), `radius.sm` (6 px), so it reads as a plate of facts and not as one of the round event pills. Padding 8 px top and bottom, 12 px left and right. `shadow.toast` under it, as the chips have (DESIGN.md: lifts a graphic off the play it sits over). No border, no ring, no gradient, no team color.
- **Line 1:** display 700, 22 px, caps, letter-spacing 0.02em, `color.line`, line height 1.1 (the line score's 22 / 1.1, so a wrapped line 1 sits tight). **Note line:** display 600, 16 px, line height 1.1, caps, `color.line`, 4 px under line 1. Left aligned. Both times `min(textScale, 1.25)`, the bug's cap, on every layout: the sentence at full text scale is one tap away. If the plate would be taller than a third of the view's height, it draws at 100% scale instead (the "This play" lines' rule, R4, for the same reason: the field comes first).
- **Width:** the text wraps at spaces to `min(51.3 yards times s, 360 px times the tag's scale)` less the padding. At most three drawn lines (line 1 wrapped once, plus the note).
- **Big play:** when the play fires `moment.bigPlay` (the data rule in `data/ui/motion.json`, unchanged), the plate carries the big-play chip's accent: a 3 px `color.signal` bar at its left edge, inset 8 px from the left and 6 px from the top and bottom, the text starting 8 px after it. It stays at rest, so the tag doesn't change look between the whistle and the board.
- **In:** on the live play, at `tagAt`, the plate and its text wipe in from left to right (`clip-path` style inset from 100% to 0) over `dur.wipe` `ease.out`, in wall-clock time from that frame, never scaled by the speed setting (as the chips' motion is). Skip speed and reduced motion: drawn complete at `tagAt`. On the board, on a scrubbed frame and in a replay it is drawn complete from `tagAt`, because the same t must give the same pixels by any route (scrubber PS8).
- **Out:** none. It hides in one frame (Decision 4).
- **Size never changes on screen (art-director, 2026-12-08).** During the desktop return, while the play field shrinks into the board's rect, the plate keeps its on-screen size: it is drawn at the inverse of the field's scale, anchored at its edge nearest the ball, and lands at the board's 22 px. Why: at 1280x720 the shrink is about 0.76, so a plate that shrank with the field would go to about 17 px and jump back to 22 px on the board's first frame, on the one object the eye is reading.
- **Size check on phones (art-director, LR30).** 22 px is right on desktop (on a 529 to 560 px board "15 YARD GAIN" is about 145 px, a quarter of the width; its caps, about 15 px, sit just above a mark and under the yard numbers, which the dark plate outranks). On phones it is right for the common one-line tags (about 40% of the field at 390 wide) and tight for the long ones (about 80% at 390, two lines at 320). Gate: if on the LR30 screenshots at 320x480 and 390x660 the tag covers the tackler on more than the odd frame, or LR8's no-clear count at those sizes is high, line 1 drops to display 700 16 px (the down tag's size) and the note to display 600 16 px on views under 9.44 px per yard. Art-director decides it on the screenshots; no new size is added either way.

Contrast: `color.line` on `color.tag` is DESIGN.md's tag pair (worst case over white paint 9.71, its "Still open" watch item; over turf it is higher). The gold bar is emphasis only: the yards are in the words. Bar against the plate, `signal` on `color.tag` over white paint (the worst pixel): 6.9, by hand (art-director, 2026-12-08), over the 3:1 non-text floor.

Final; art-director confirms the look on screenshots (DESIGN.md delta).

### 6. The tag, the moments and the event labels never say the same thing twice on screen

- **Banners** (touchdown, field goal, safety, two-point try, turnover, turnover on downs): while a banner is up, the tag isn't drawn. On desktop it first appears on the board at the return; on phones, where the field stays, it wipes in (Decision 5's wipe, wall-clock) from the first frame after the banner's wipe out, complete at Skip and under reduced motion. Why the wipe (art-director, 2026-12-08): a plate that cuts in right after a banner wipes out reads as a glitch; the wipe makes it the banner's hand-off. The banner speaks first; the tag is what stays. The tag's words may repeat the banner's ("Touchdown"), never at the same time.
- **Big play** (`moment.bigPlay`, the "+34" chip): **retired as a chip**. The tag says "34 yard gain" beside the ball, so a "+34" next to it would be the same fact twice. The moment keeps its rule and its 900 ms minimum hold; what you see becomes the tag's gold accent bar (Decision 5). The count-up goes. This changes an element Joseph has seen: Open question 3.
- **First down** (`moment.firstDown`): unchanged as a moment, chip and bug flash. The chip moves to sit under the tag (Decision 3). The tag never says "first down", so the two never repeat.
- **Event labels** (`tl.labels`: "Incomplete", "Interception", "Fumble", "Recovered by #55", "Touchback", "Fair catch", "Out of bounds", "Blocked", "Field goal good", "Good", "No good", "Two-point try good", "Touchdown", "Safety", "Kneel", "Spike", "Recovered by the kicking team" and the rest): drawn as today while the tag isn't, so during the live play and on scrubbed frames before `tagAt` they name each event where it happens. On any frame where the tag is drawn, none of them is drawn except "Standout" (it is about a player, and the tag never says it). Why: by the whistle every one of them is either on the tag or superseded by it, and the board at rest is the frame read longest, so it carries one statement of the result. The scrub track's ticks still name every event (the scrubber's markers read `tl.labels`, unchanged).
- **The flag:** the yellow square stays at the foul spot on every frame (it says where). Its "Flag" word tag is not drawn on frames where the result tag states the flag (Decision 2's flag forms), and stays otherwise.
- **Missed kicks and extra points:** their "No good" and "Good" event tags were the moment; the tag now says it ("47 yard field goal, no good").

Final, except the big-play chip (Open question 3).

### 7. A replay row under the field on every size

The row the desktop already has (the scrub bar: a play or pause button, the track with its ticks and playhead, the readout) becomes the replay row on every layout: desktop, stacked and short. It is the board's transport control and belongs to the field.

- **Desktop:** the scrub bar as built (8 px under the board, a 32 px row, the board's width, button 32 by 32, track, readout). Changes: it shows on **every** screen of a call where the board shows, not only the first. In state 2 (the board shows a preview) it takes its existing rest-away form (track and ticks, no playhead, readout "Last play"); the first touch cuts the board to the last play (PS6), and the next menu input that brings a preview stops any replay and returns the row to rest-away. Before the first play of a game, and after a resume with no replay record, it shows off (below). Why: the board keeps one height through the whole call (Decision 10), and Joseph asked for the control under the field, not only on one screen.
- **Phones:** a new resting form of the replay row, directly under the field (stacked) or at the top of the side column (short; Open question 1): a 44 by 44 px play button, its left edge 12 px plus the side inset from the screen's left edge (the strip's padding), then, 12 px on, the track. No readout and no step buttons in the resting row: at 320 px wide they would leave the track under 100 px, by estimate, and the step buttons, the readout and marker jumps are in replay mode one tap away.
- **The button has no word label**, only the play or pause glyph, on every layout (A3). Why: "Replay" in words costs about 50 px of track at 320 wide, by estimate, and a play glyph beside a track is the convention every video player uses. Its accessible name says it (LR27).
- **Not one of the seven choices.** It changes nothing in the game and moves you nowhere (scrubber decision 8, unchanged).
- **Off states:** before the first play, the button is off and the readout (desktop) shows "No plays yet"; a press puts "No plays yet." in the status line. After a resume whose replay record couldn't be rebuilt (phone spec Decision 12), the button is off and a press puts "No replay for this play." (Joseph's 2026-12-06 wording) in the status line. The row never hides for these, because a row that comes and goes resizes the board.

This reverses Open question 9's option B (2026-12-06), as Joseph said on 2026-12-08. The Last play sheet's Replay row stays (it is the way in when the row has yielded to a fit step, and R picks it while the sheet is open).

Final.

### 8. On a phone, the button opens replay mode; the slider scrubs in place

- **The play button** opens replay mode as built in phone chunk 4 (the field grows to the play screen's height over `dur.snap`, the call sheet goes, the scrub panel with its five buttons and readout comes in). Change: it starts from the resting row's playhead, or from the set when the playhead is at rest, as R does on desktop (PS13). Done and system back return to the calling screen as built, with the row's playhead back at rest; focus goes to the row's play button, or the strip's Last play button when the row is hidden by a fit step.
- **The track** scrubs the board in place: a drag or tap shows that frame on the board, at the board's size, with the follow camera, the same as desktop. Release leaves it paused there. Nothing else on the screen moves. The first preview (a hold, or a tap into a menu) returns the board to its resting frame.
- **Why the mode for the button:** field height. At 390x660 (by estimate) the stacked board is about 204 px, 29 yards; replay mode shows about 60 yards. A replay is asked for to see the moment the play turned, which is often downfield (a deep ball, a punt and its return, a pick and its return), and a 29-yard window following the ball can't hold the passer and the catch at once. At the smaller sizes where the board sits near its 19-yard floor, an in-place replay would show less than half the play screen's view. The mode also takes the call sheet away while the replay runs, so a thumb resting over the tiles can't call a play by accident during it.
- **Why in place for the slider:** a drag is a quick look at one frame. Growing the field under a dragging finger would move the track out from under it (a moving target), and a look doesn't need the bigger view.
- **Desktop keeps in place for both.** Its board is 32 to 78 yards at the common window sizes after this spec (Decision 10), at 10 px per yard.

What would change it: if the playtest says the mode feels like a detour for a quick replay (A4), the button plays in place on the board when the board shows at least 30 yards, and opens the mode below that. One condition in one place.

Final, pending A4's test.

### 9. Where every removed fact now lives, and how you reach it

| Removed from the calling screen | Now on the game screen | One tap away | Also in |
|---|---|---|---|
| Desktop "Last play" block: the label and the "D Details" hint | The result tag on the board; "D Last play" in the legend | D opens Last play (renamed from "Last play details") | |
| The result line (full sentence, names, team chips, score and flag sentences) | The tag (short form) | Desktop: Last play (D), now opening with the full Last play card. Phones: the Last play sheet | Game log; live region |
| Event lines (timeouts, two-minute warning, review results) | Nothing | The Last play card in the same places | Game log; live region |
| "Before that:" (auto-advanced plays) and its "L Game log" hint | Nothing | The Last play card in the same places | Game log |
| Desktop compact form (state 2) | Nothing (A1, Open question 2) | As above | |
| The why headline | Nothing (Joseph's answer 1) | Desktop: Last play (D), as today. Phones: the Last play sheet | Game log; live region |
| The calls line | The play screen's rail and "This play" lines during the play, as today | (desktop's card already dropped it, Joseph 2026-11-28) | Game log; live region |
| Phones: the Last play line in every form (label, result, first sentence, why headline) | The tag | The strip's "Last play" button, now on every calling screen, opens the Last play sheet | Game log; live region |

- **Desktop "Last play"** (D, and pause row 2): the sheet that was "Last play details" gains the full Last play card at its top (the result line with team chips, the event lines, "Before that:"), then the why headline and the four detail groups as today (U3), the edges note and the seed line. Rows: 1 Copy details, Esc Back, unchanged. Title: "Last play", the phone sheet's title. The legend's "D Details" becomes "D Last play". Why: the sentence must stay one key away, and this is the sheet the why already lives in.
- **Phones:** the strip's "Last play" text button shows on every calling screen, not only when the line hid (it no longer has a line to stand in for). On deeper screens, where Menu doesn't show, it keeps the place it has beside Menu on a first screen and Menu's slot stays empty, so it never moves under the thumb between screens of a call (art-director, 2026-12-08). The strip's existing fit steps for both buttons (phone spec R8, steps 4 and 5) apply; R8 showed they fit at every phone width. The Last play sheet is unchanged: the full card, the drive tracker, the Details groups, rows Copy details, Game log, Replay, Back.
- **Desktop pointer path:** pause, then row 2, as today. I add no button to the desktop row: the old block had no pointer path either (its "D Details" was a hint), and a third control in the row costs the track width.
- **The live region** is unchanged: it still announces the result line, the calls, the event lines and the why after every play.
- **The why** is unchanged in how it is made: only factors the engine used (`whyHeadline`). The tag never shows it or any part of it.

Final.

### 10. The field-first layout

Everything above the call sheet that isn't the field gives way to the field, and the field keeps one height through a call.

**Desktop** (two columns, the board column and the call column, unchanged widths). Left column, top to bottom: the board, 8 px, the replay row (32 px), then (M5) the players zone, then the matchup strip when built, then the legend. The board takes all the height left: from 16 px under the situation line down to 8 px above the replay row. The same height on the first screen of a call and every later one.

| Window, 100% text | Board today (state 1, state 2), no matchup strip | Board after this spec, every state: no strip, with the strip |
|---|---|---|
| 1024x600 | none (under 180), about 267 | about 303 px (32 yd), about 205 px (22 yd) |
| 1280x720 | about 231, about 387 | about 423 px (42 yd), about 325 px (32 yd) |
| 1440x900 | about 411, about 567 | about 603 px (60 yd), about 505 px (50 yd) |
| 1920x1080 | about 591, about 747 | about 783 px (78 yd), about 685 px (68 yd) |

All by estimate from U1's figures (cards row less 40 px for the row, less 98 px for the strip and its gap); the engineer measures them into docs/PERF.md. It also settles DESIGN.md's Still open item about the board, the scrub bar and the strip at 1280x720: by estimate all three fit with room.

- No board (one column under 760 px of content, text over 125%, a call column under 400 px, no Canvas 2D, or a board under 180 px): the **result label line** (`hud.resultLabel`) takes the left column's top, or sits above the call sheet in one column. It is the tag's text as DOM text on the stage: line 1 in display 700 28 px `chalk`, the note in display 600 22 px `chalk`, both caps (CSS `text-transform`, so the DOM text stays sentence case), full text scale, wrapping, no surface. No replay row without a board. R opens replay mode in desktop windows with no board when that follow-up is built (the phone spec's Open question 4); until then R does nothing there, as today.
- Desktop left column fit order, when the board would fall under 180 px, in order, stopping at the first that fits: (1) the players zone takes its compact form (M5; nothing in this pass); (2) the matchup strip hides; (3) the replay row hides (scrubber PS2's rule, as built); (4) the board hides and the label line takes its place.

**Stacked phones**, top to bottom: the top band and bug, the strip (Menu and Last play), the field, the replay row (44 px, flush under the field's bottom hairline, 8 px above the next block), the matchup strip when built, the call sheet. The field takes what is left, the same in state 1 and state 2.

| Visible height at 390 wide, Play type | Board today (state 1, state 2) | Board after this spec, every state |
|---|---|---|
| 560 | under 19 yd (fit steps), about 156 px with the line hidden | about 178 px (25 yd), with tiles at 44 px and the row hidden (steps 2 and 3) |
| 660 | about 166 px (24 yd), about 212 px | about 204 px (29 yd), row shown |
| 760 | about 266 px (38 yd), about 312 px | about 304 px (43 yd), row shown |

By estimate from the phone spec's budget (the old line about 90 px in state 1 and 44 px in state 2; the row about 52 px with its gap). State 1 gains about 38 px; state 2 loses about 8 px; the board stops changing height at the first key. By the same estimate the row shows on Play type from about 570 px of visible height at 390 wide, and on menus with fewer tile lines at less. The engineer measures it (LR23).

Stacked fit steps, in order, stopping at the first that leaves the board at least 19 yards tall:
1. The drive tracker line hides (as built).
1b. The matchup strip hides (R6, as built).
2. Tiles take 44 px with 4 px gaps (the reach step's form, still the 44 px target).
3. The replay row hides. Replay is then the strip's Last play button, then the sheet's Replay row, or R.
4. The board hides. The result label line takes its place under the strip, then the matchup strip if it fits whole (R6's rule, with the label line in the Last play line's place).

Old steps 2, 3 and 4 (the why leaves the line, the first sentence, the line hides) are gone with the line. Step 2 is new: Joseph put the replay control on every size, and 44 px tiles still meet the target, so the tiles give 4 px a line before the row goes.

**Short phones (sideways).** The field column is unchanged (Decision 2 of the phone spec: in short, the field is the same column on both screens and must not change height at the snap). The side column, top to bottom: the bug, the strip (Menu and Last play), the replay row, the matchup strip when built, the call sheet. Short fit steps, in order: (1) the matchup strip hides; (2) the note line hides (R13's status in the breadcrumb's place, as built); (3) tiles drop to 44 px with 4 px gaps; (4) the replay row hides; (5) the sheet scrolls inside itself. The field never hides in short mode. The old Last play line steps (R10) are gone. Why the row outranks the note line and the tile size here, when the old line didn't: Joseph put the control on every size, the note line's status has a fallback place (R13), and 44 px tiles still meet the target.

Why not under the field in short: putting the 52 px row under the field column on the calling screen only would change the field's height at the snap (forbidden by the phone spec's Decision 2 and R12), and on both screens would cost the field its scale: at 800x280 the field would fall to 228 px, under the short mode floor of 230 (by estimate), so the window would show the too-small screen. Open question 1 puts this to Joseph.

**The snap and the return** (phones): the replay row hides in one frame at the snap with the call sheet and the matchup strip; at the return it fades in and rises 8 px with them, in their 40 ms stagger, first of the three (it is nearest the field). Desktop: the row goes with the calling screen as built; on the return it fades in with the left column.

Final.

### 11. The players zone, reserved

Player management in a game (fatigue, substitutions) is coming with M5's stamina, maybe sooner. This pass designs none of it and ships no placeholder. It fixes where it will go and what it may take, so this layout isn't redone.

- **Desktop:** a block on the stage (no surface, Principle 6: the call sheet stays the one sheet) in the left column, 12 px under the replay row and 12 px above the matchup strip, the board's width. Full form at most 120 px tall at 100% text plus its 12 px gap; a compact form of one line at most 28 px plus its gap. It takes its height from the board, which keeps its 19-yard floor. In the left column's fit order it is step 1 (compact form), before the matchup strip hides. By estimate at 1280x720 the board keeps about 193 px with the full zone and the strip; at 1024x600 the zone goes compact and the strip hides, and the board keeps about 247 px.
- **Phones:** no block on the calling screen. The board's 19-yard floor and the docked sheet leave no room for one at common phone sizes (by estimate, a 120 px block at 390x660 would take the board from 29 to 12 yards). The zone is a sheet from the bottom, the Last play sheet's form (short: the R9 split form). Its way in is M5's decision, with two limits: it is not a third strip button (R8 has no width for one), and if it is a tile on a first screen it counts toward that screen's seven.
- **Choices:** on the calling screen the zone is read only (it adds nothing to the seven). Substituting is its own screen, a management screen with at most five decisions, reached by one choice.
- **On the field:** this pass reserves no pixel on a mark. A per-mark fatigue cue is a natural field-first answer, and M5's designer decides it against the mark, label and pip rules.
- **In code:** nothing is drawn and nothing sits in the DOM for it. I recommend the engineer lay out the left column's blocks under the board as an ordered list with a fit order, so M5 adds an entry rather than a branch.

Final as a reservation; its content is M5's.

## Tag wording

`Y` is `gainOf(ev)`, the yards the result line prints. A foul's name is its label in data/engine/why.json with a leading "a " or "an " dropped ("a false start" becomes "false start"). The accepted foul is `ev.play.fouls[ev.penalty.foul]`. "Kicking team" is the team that had the ball at the snap of a kick.

**Line 1, the first row that matches:**

| # | When | Line 1 | Example |
|---|---|---|---|
| 1 | Fouls, and `ev.penalty` is null or "offset", and more than one foul | "Offsetting fouls" | Offsetting fouls |
| 2 | `ev.penalty` is "accept" | "Flag: {accepted foul}" | Flag: holding |
| 3 | No play, with a foul (penalty null) | "Flag: {first foul}" | Flag: false start |
| 4 | No play, no foul | "No play" | No play |
| 5 | Run, scramble or completed pass; fumble lost (`end.possession` is the defense) | "Fumble lost" | Fumble lost |
| 6 | Run, scramble or completed pass; the offense scored a touchdown | "{Y} yard touchdown" | 34 yard touchdown |
| 7 | Run, scramble or completed pass | Y > 0: "{Y} yard gain"; Y = 0: "No gain"; Y < 0: "{-Y} yard loss" | 15 yard gain; 3 yard loss |
| 8 | Sack, fumble lost | "Sacked, fumble lost" | |
| 9 | Sack, safety | "Sacked for a safety" | |
| 10 | Sack | Y < 0: "Sacked for a loss of {-Y} yard" or "yards"; Y = 0: "Sacked for no gain"; Y > 0: "Sacked, {Y} yard gain" | Sacked for a loss of 7 yards |
| 11 | Incomplete pass | "Incomplete pass" | |
| 12 | Interception | "Intercepted" | |
| 13 | Kneel | "Kneel-down" | |
| 14 | Spike | "Spike, clock stopped" | |
| 15 | Punt, class muffed | "Muffed punt" | |
| 16 | Punt, class blocked | "Blocked punt" | |
| 17 | Punt, any other class. Base: "{gross} yard punt" when `detail.gross` is set, else "Punt" | touchback: "{base}, touchback"; fair catch: "{base}, fair catch"; downed: "{base}, downed"; out of bounds: "{base}, out of bounds"; returned, return yards shown only when text.ts's spot check holds: "{base}, {r} yard return", else "{base}, returned"; else "{base}" | 45 yard punt, fair catch; 45 yard punt, 12 yard return |
| 18 | Kickoff | touchback (either kind): "Kickoff, touchback"; short: "Kickoff lands short"; out of bounds: "Kickoff out of bounds"; fair catch: "Kickoff, fair catch"; returned or return touchdown: "Kickoff returned"; else "Kickoff" | |
| 19 | Onside kick | "Onside kick" | |
| 20 | Field goal. Distance as text.ts (`100 - kickSpot + endZoneYards`) | "{d} yard field goal, good", "..., no good", "..., blocked" | 47 yard field goal, good |
| 21 | Extra point | "Extra point, good" or "Extra point, no good" | |
| 22 | Two-point try | "Two-point try, good" or "Two-point try, no good" | |

Rows 1 to 4 mirror `penaltyTextRefs`: an accepted foul or offsetting fouls replace the play's own line, because the play as run doesn't stand. A declined foul, or a foul with no option taken (the pending play on a penalty prompt), keeps the play's own line and goes in the note.

**The note, the first that applies, at most one:**

| # | When | Note |
|---|---|---|
| a | A touchdown scored on the play (not a try), and line 1 doesn't say "touchdown" | "Touchdown" |
| b | A safety (`gDef == 2` and `after.safetyKick`), and line 1 doesn't say "safety" | "Safety" |
| c | The play reached the end zone and a flag took the score away (text.ts's "The touchdown doesn't count." rule) | "Touchdown doesn't count" |
| d | `playMoment`'s banner word is "TURNOVER ON DOWNS" | "Turnover on downs" |
| e | Onside kick out of bounds | "Out of bounds" |
| f | Punt, kickoff or onside kick, and after the play the kicking team has the ball in a scrimmage phase | "Kicking team recovers" |
| g | Muffed punt or onside kick, and the receivers have the ball after it | "Receivers recover" |
| h | `ev.penalty` is "decline" | "Flag declined" |
| i | Penalty null with exactly one foul | "Flag: {foul}" |
| j | Run, scramble, pass or sack with a fumble the offense kept (the result line's "fumble ... recovered by" with the offense's team) | "Fumble, offense recovers" |

Examples: "Intercepted" / "Touchdown". "2 yard gain" / "Turnover on downs". "12 yard gain" / "Flag declined". "Flag: intentional grounding" / "Safety". "Muffed punt" / "Kicking team recovers". "47 yard field goal, blocked" / "Touchdown".

Kick tries ("Extra point", "Two-point try") never take note a: their line already says the try's result, and the score is the bug's.

The note on a kickoff return the kicking team recovers (note f) reads the committed `end.possession` and `after` state, the same facts the turnover banner reads. Today's result line doesn't say a kickoff return was fumbled (text.ts prints the return only). I record that as a text.ts follow-up, not this spec's; the tag doesn't wait on it.

**No match** (a play shape no row covers, which should be unreachable): no tag, one console warning per shape, and the sentence is still in Last play. Never a guess.

**Standout** is never on the tag: the "Standout" event tag by the mark and the sentence's "Standout:" say it.

## States

| State | Tag | Replay row | Status |
|---|---|---|---|
| First calling screen of a game (no play yet) | None | Desktop: off, readout "No plays yet". Phones: off. A press: "No plays yet." in the status line | Final |
| Resumed, record rebuilt | On the resting frame, from the saved event | At rest | Final |
| Resumed, no record | On the resting frame (the idle frame), from the saved event | Off; a press: "No replay for this play." | Final |
| Whistle, live play, no banner | Wipes in at `tagAt` | (play screen: none) | Final |
| Whistle, live play, with a banner | Not drawn until the banner leaves; phones: wipes in after the banner's wipe out | | Final |
| Whistle at Skip speed or reduced motion | Complete at `tagAt` | | Final |
| First screen of a call, same possession | Beside the ball on the whistle frame | At rest (desktop: playhead at the end, readout the whistle's name) | Final |
| First screen, rest-away (new possession's idle frame or a public lineup) | Beside the ball on that frame | Rest-away; the first touch cuts to the last play (PS6) | Final |
| Penalty, challenge, run-off prompts | The ruled play's tag (a pending penalty: line 1 the play as run, note "Flag: {foul}") | As state 1 | Final |
| After a review | The play as it stands | As state 1 | Final |
| State 2, a hover, a touch hold, a deeper screen | Hidden | Desktop: rest-away. Phones: rest-away | Final; Open question 2 |
| Scrubbed or paused at `t < tagAt` | Hidden; event labels as at t | Playhead at t | Final |
| Scrubbed or paused at `t >= tagAt` | Complete | Playhead at t | Final |
| Replaying in place (desktop) | Appears complete when the replay reaches `tagAt` | Pause glyph | Final |
| Phone replay mode | As in place, on the bigger field | (the mode's panel) | Final |
| Player card open over the board | Stays | Replay paused (PS16) | Final |
| Overlay open (pause, Last play, box score, log) | Stays on the board under it | Replay stopped (PS13) | Final |
| Auto-advance | Each play's tag at its whistle on the play screen; the board shows the last one | Not shown (no calling screen) | Final |
| Quarter break inside a half | Stays | As state 1 | Final |
| After halftime, after the overtime toss | None | At rest; replays the play before the break | Final |
| No board (any layout) | The result label line in the board's place | None; phones reach replay by the strip's Last play, then Replay | Final |
| Board shows, but the row doesn't fit (fit step) | On the board | Hidden | Final |
| Text over 125% | Tag at 125% (its cap); no board on desktop and phones, so the label line at full scale | None | Final |
| No clear place for the tag | Least overlap, never over the ball | | Final |
| No valid place (view smaller than the plate) | Not drawn; the row's label carries it | | Final |
| Unknown play shape | None; one warning | Unchanged | Final |
| Rotation or resize at rest | Same candidate if still valid, else the search runs again for the new view | Layout recomputed | Final |
| Loading, data error, sim error | None | None | Final |
| Permission denied | Not applicable: nothing is asked | | Final |

## Accessibility

- **The tag is canvas, so it is also text.** The replay row is a `role="group"` whose `aria-label` is "Last play: {tag line 1}. {note}." in sentence case, or "Last play: none yet." before the first play. Without a board the label line is real DOM text. The live region is unchanged: it announces the full result, calls, events and why, so a screen reader user loses nothing the sighted player had.
- **Button:** desktop `aria-label` as built ("Replay from here (R)", "Pause (R)"); phones "Replay last play" (it opens the mode). Off: `aria-disabled="true"`, and the reason goes to the status line on a press. A 2 px `chalk` focus ring, offset 2 px, for `:focus-visible`.
- **Track:** the slider as PS12 (role, label "Last play replay", value text with the readout name and percent). On phones the value text carries the readout, since the resting row shows none.
- **Tab order:** the situation line (desktop) or the strip's Menu and Last play (phones), then the row's button and track, then the call sheet.
- **Keys:** R replays or pauses in place on desktop on every screen of a call; on phones R opens replay mode (as built). `,` `.` `<` `>` step and jump wherever the row shows, in place. D opens Last play. None of them moves the menu highlight (PS11).
- **Targets:** phone button 44 by 44 px; phone track touch area 44 px tall, its ends at least 32 px in from the screen's side edges (with the side insets), so a drag never starts a system back gesture; `touch-action: pinch-zoom` on the track (R7), `manipulation` on the button; on release, a playhead within 8 px of a tick settles on its marker (phone only, as in replay mode). Desktop keeps 32 px (desktop rows and the bar are pointer targets, as built).
- **Color:** the tag's words carry everything; the gold bar is extra emphasis, never the only cue. Contrast as Decision 5 and PS15.
- **Reduced motion:** the tag appears complete; desktop Replay is off with its reason (PS17); on phones the button opens replay mode with stills (as built). Every row transition is 0 ms.
- **Text size:** the tag caps at 125% (the bug's precedent) because it sits on a field drawn to scale; every word on it is in Last play at full scale, and the no-board label line follows the full scale.

## Model output: uncertainty, wrong results, correction

- The tag is UI text built from the committed event, never from the timeline's designed motion (the drawn miss kind, unnamed players' paths, the settle). It adds no claim the engine didn't make: every number on it is a number the result line prints, and its words come from the fields the result line and the moment rules read.
- It never hedges and shows no uncertainty, because it states committed facts, not estimates. The why's factors are not summarized on it.
- If the tag and the sentence disagree, the sentence wins and it's a bug. Last play's Copy details gives the seed and the event, as today.
- When the engine names no one, the tag is unaffected (it names no one). When a number is missing (a punt with no gross), the tag takes its shorter form ("Punt, fair catch"), never a guessed number.
- The player can't correct engine output; he can open the full sentence and the why (Last play), replay the play, and report a bug with Copy details.

## Acceptance criteria

IDs are LR (label and replay). RL is taken: docs/specs/m2-calling-screen-pass.md's RL1 to RL4 and `result-line.spec.test.ts`. Pure and jsdom tests (test-writer) unless marked manual. "Phone sizes" are the phone spec's list (PH section).

**The tag's words**

- **LR1 Wording.** A pure `resultTag(ev, ctx)` returns `{ line1, note, bigPlay }` or null. For a fixture of every row of both wording tables (each kind, each class, each penalty option, each note), the strings match the tables exactly, in sentence case.
- **LR2 Numbers agree.** Over every play of 200 simulated games, every integer in the tag also appears in `playResultText` for the same event, and line 1's yards for rows 6, 7 and 10 equal `gainOf(ev)` (or its absolute value).
- **LR3 Facts only.** No tag contains "#", a player's name, a team nickname, "you", "first down", "out of bounds" (except note e and the punt and kickoff forms), or any text of `whyHeadline`. Line 1 and the note use only the phrases in the tables.
- **LR4 Length.** Every line without a foul name is at most 30 characters (checked on every form with two-digit numbers, and "Sacked for a loss of 10 yards"). Over 200 simulated games, every tag draws in at most three lines within its width at 320x480 stacked at 125% text and at 800x536.
- **LR5 Number agreement.** "1 yard gain", "1 yard loss", "Sacked for a loss of 1 yard", "Sacked for a loss of 2 yards", "1 yard touchdown", "1 yard punt" (synthetic).
- **LR6 No match.** A synthetic event no row covers gives null, one console warning per shape, and no throw.

**Where and when**

- **LR7 Anchor and time.** `tagAt` equals `max(liveEnd, last respot time after liveEnd)`; the anchor on a last-play frame is the ball drawn at `total`. Fixtures: a run, a deep incompletion (seed 1 plays 24 and 92 at 390x660, the anchor at the line of scrimmage), a punt, a touchback kickoff (rest-away: the anchor is the idle frame's ball).
- **LR8 Placement.** `placeResultTag` is pure and returns one of the 16 candidates in the order of Decision 3. Over seed 1's plays, on the resting frame at 1280x720, 800x536, 390x660, 320x480 and 750x360: the plate lies inside the sidelines and the view (4 px in); it never overlaps the ball; when any candidate is clear, the chosen one is the first clear one and overlaps no keep-clear box by under 2 px. Report how many resting frames had no clear candidate.
- **LR9 One place per play.** On desktop and stacked, the candidate index on the play screen's hold equals the index on the board's resting frame for the same play.
- **LR10 Visibility.** Over a scripted call (first screen, hover or hold a row, arrow into Formation, Esc back, Same call, snap): the tag is drawn exactly on the frames Decision 4 lists. It is gone on the snap's first frame. Scrubbed to `tagAt - 1` it is absent; at `tagAt` it is present. After the halftime screen and after the overtime toss, the first calling screen draws none.
- **LR11 Labels and flag.** On every frame where the tag is drawn, no `tl.labels` entry is drawn except "Standout"; on frames where it isn't, the labels draw as today. The flag square draws on every frame from its time; its "Flag" word is absent exactly when the tag has row 1, 2, 3 or note h or i.
- **LR12 Moments.** No big-play chip is ever drawn; when `playMoment(ev).bigPlay` is set the plate has the signal bar, at the whistle and at rest; the big-play minimum hold is unchanged (`momentEnd`). The FIRST DOWN chip, when it fires, is under the plate (or above it when under would leave the view), 4 px apart, left edges aligned, in the tag's form (`radius.sm`, display 22 px at the tag's scale) and inside the tag's wipe. While a banner is up, no tag; on desktop it first appears on the board, on phones on the first frame after the banner's wipe out.
- **LR13 Motion.** On the live play the wipe runs over `DUR.wipe` with `EASE.out` in wall-clock time from the frame at `tagAt`, the same at 1x and 2x; at Skip speed and under reduced motion the first frame at `tagAt` draws it complete. The same t gives identical pixels whether reached by a click, a drag, a key or a paused replay (extends PS8 to the tag).
- **LR14 Look.** Tokens only: `COLOR.tag`, `COLOR.line`, `COLOR.signal`, `RADIUS.sm`, `SHADOW.toast`, `FONT_DISPLAY`; no literal color, radius or duration; the `under-the-lights` no-gradient test passes. Sizes 22 and 16 px times `min(textScale, 1.25)`, falling to 100% when the plate would pass a third of the view's height.

**Desktop**

- **LR15 No text block.** On every desktop calling screen the left column contains no Last play section and no result, why or calls text. The live region's text after a play is the same string as before this spec, for the fixture set in `result-line.spec.test.ts`.
- **LR16 Last play sheet.** D, and pause row 2, open a sheet titled "Last play" whose body starts with the full Last play card (the result line with chips, the event lines, "Before that:"), then the why headline and the detail groups as U3. Rows unchanged. The legend shows "D Last play".
- **LR17 One board height.** For every call screen of a scripted call at 1024x600, 1280x720 and 1440x900 at 100% and 125% text, the board's height is the same on the first screen and every later one, and CB5 holds (the screen never scrolls more with the board than without). The measured heights go in docs/PERF.md beside the estimates in Decision 10.
- **LR18 Row on every screen.** The row shows whenever the board shows and keeps 180 px after the row's 40 px: at rest on state 1, rest-away in state 2 (no playhead, readout "Last play"). In state 2 a click on the track, `,`, `.`, `<`, `>` or R cuts the board to the record (PS6), and the next input that brings a preview returns the board to it and the row to rest-away. Before the first play and after a resume with no record, the button is off with the two reasons of Decision 7 and the row is in place.
- **LR19 No board.** Wherever the board doesn't show, the result label line shows the tag's text (sentence case in the DOM, caps by CSS), line 1 then the note, and no replay row.

**Phones**

- **LR20 No Last play line.** In stacked and short, no calling screen has a Last play line in any form. The strip's "Last play" button is on every calling screen and opens the Last play sheet; R8's strip test (both buttons, 320 and 360 wide, 100%, 125% and 200% text) passes with it on every screen.
- **LR21 Row geometry.** Stacked: the row's top is the field's bottom edge, 44 px tall, 8 px above the next block. Short: the row is under the strip in the side column. The button is 44 by 44 px, its left edge 12 px plus the side inset from the left, the track 12 px after it; the track's touch area is 44 px tall, with its right end at least 32 px from the screen's right edge (side inset included) and its left end at least 32 px from the left; `touch-action` is `pinch-zoom` on the track and `manipulation` on the button; a release within 8 px of a tick settles on its marker.
- **LR22 Button and slider.** A tap on the button opens replay mode starting at the row's playhead (`setAt` when at rest); a drag or tap on the track shows that frame on the board in place, with no layout change, and leaves it paused there; a later hold or menu tap returns the resting frame. Done and system back restore the resting frame, the playhead at rest and focus on the row's button (or the strip's Last play button when the row is hidden).
- **LR23 Fit steps.** Stacked: the steps run in the order 1, 1b, 2 (tiles 44 px), 3 (row hides), 4 (board hides, label line) and stop at the first that leaves 19 yards; each step tested by forcing heights. Short: (1) strip, (2) note line, (3) tiles, (4) row, (5) sheet scrolls. Report the visible height at which the row first shows on Play type at 360, 390 and 412 wide, and whether it shows at 750x360 and 800x280.
- **LR24 Snap and return.** At the snap the row hides on the first frame; at the return it fades in and rises 8 px over `dur.screen`, first of the row, matchup strip and sheet, 40 ms apart. Reduced motion: cuts.
- **LR25 Touch-only game.** PH16's scripted touch game, with "the Last play line" read as "the strip's Last play button", and with replay entered once from the row's button, once from the Last play sheet's Replay row with the row hidden by a fit step, and once by a drag in place.

**Everywhere**

- **LR26 Players zone.** No element, canvas draw or slot for the players zone exists in the build. The desktop left column's fit order is: players zone compact (no-op), matchup strip, replay row, board.
- **LR27 Accessibility.** The row's group label equals "Last play: " plus the tag's sentence-case text (or "none yet"); the slider attributes match PS12; the tab order is as listed; under reduced motion the tag has no wipe and desktop Replay is off with PS17's reason; no tag is drawn where the canvas is absent, and the label line is.
- **LR28 Resume.** After a reload and Continue, the tag on the first calling screen equals the tag the uninterrupted session showed, for a fixture of each wording row that can end a session.
- **LR29 Perf (manual, engineer).** The tag's draw time, the placement search's time per play, and a drag's per-step time on Joseph's phone go in docs/PERF.md. Target: one frame at 60 Hz for the drag; the search runs once per play.
- **LR30 Screens (manual, art-director).** Screenshots at 1440x900, 1280x720, 1024x600, 390x660, 320x480 and 750x360, in normal, grayscale and the three simulations: a run, a sack, a deep incompletion, a punt return, an interception returned for a touchdown (banner then tag), a declined flag, a goal-line stand with a turnover on downs, a public lineup at rest. The tag must read before the yard numbers and never hide the ball or the tackler.

Tests to add: `packages/app/test/result-tag.spec.test.ts` (LR1 to LR14, LR26 to LR28). Extend `calling-board.spec.test.ts` (LR15, LR17, LR19), `play-scrubber.spec.test.ts` (LR18, PS2 and the States table as amended), `details-sheet.spec.test.ts` (LR16), `phone-stacked.spec.test.ts` and `phone-short.spec.test.ts` (LR20, LR21, LR23, LR24), `phone-replay.spec.test.ts` (LR22, LR25), `moments.test.ts` (LR12), `field-paint.test.ts` (the paint order). Tests that pinned the old block or line change with this spec, case for case, none deleted: the Last play card and compact-card cases move to the sheet (`result-line.spec.test.ts` RL4 now reads the sheet's card), and the phone line's forms (`LastPlayForm`, `shortLastForm`) retire with the line.

## Build chunks

Each chunk ships on its own, passes `pnpm test && pnpm lint && pnpm typecheck`, and goes to code-reviewer and test-writer. File lists are from my reading of the code; the engineer confirms.

1. **The tag's words (pure).** `resultTag(ev, ctx)` and its tables. Files: a new `packages/app/src/ui/resulttag.ts`; `text.ts` (export the helpers it needs: `gainOf`, the foul label without its article, the punt return spot check). Tests: LR1 to LR6. No visible change.
2. **The tag on the field.** Placement (`placeResultTag`, pure, in `resulttag.ts`), `tagAt`, drawing and motion, the label and flag-word suppression, the big-play chip retired, the FIRST DOWN chip under the tag, visibility (hidden on preview, state 2, `t < tagAt`, banners, after halftime). Files: `resulttag.ts`, `field.ts` (`FrameOpts` gains the tag; `drawFrame` order; `drawChips`), `moments.ts` (big play keeps its hold, loses its chip and count), `animator.ts` (the tag on `play`, `restoreLast`, `still`, scrub and replay frames; the wall-clock wipe), `board.ts`, `tokens.ts` (the tag's sizes as named constants), `app.ts` (build the tag per committed and pending event; pass the resting view for placement). Tests: LR7 to LR14, `moments.test.ts`, `field-paint.test.ts`. On this branch, the text block is still up until chunk 3: both say the result for one chunk. Ship 2 and 3 together if that review gap matters to the lead.
3. **Desktop calling screen.** The Last play block out; the board's height without it; the row on every screen of a call with its off states; the label line without a board; Last play (D) with the full card; the legend. Files: `app.ts` (`gamePanel`, `lastPlayCard` used by the sheet only, `compactCard` and `callingState2`'s layout use, `fitBoard`, `detailsBody`, `footer`), `layout.ts` (`boardLayout` without `lastPlayHeight`, `CALLING_ESTIMATE`, `COMPACT_CARD_PX` retired), `scrubbar.ts` (off states, the group label, rest-away in state 2), `screens.ts` (`detailsScreen` title), `styles.css`. Tests: LR15 to LR19, `calling-board.spec.test.ts`, `play-scrubber.spec.test.ts`, `details-sheet.spec.test.ts`, `layout.test.ts`, `result-line.spec.test.ts`.
4. **Phones.** The Last play line out; the strip's Last play button on every calling screen; the resting row (stacked under the field, short in the side column); the button into replay mode from the playhead; the slider in place; the new fit steps; the snap and return; the label line without a board. Files: `app.ts` (`phoneGamePanel`, `phoneLastPlay` removed, `phoneStrip`, `placePhoneField`, `fitPhone`, replay mode entry and Done's focus), `phone.ts` (`stackedFit`, `shortFit`, `stackedGeometry` and the short side column budget; `LastPlayForm` and `shortLastForm` retired), `scrubbar.ts` (the phone resting form), `scrub.ts` (`replayFrom` from the resting playhead), `styles.css`. Tests: LR20 to LR25, the phone spec tests that pinned the line.
5. **Docs** (lead and art-director, not engineer): the DESIGN.md delta below (art-director applies it after Joseph approves this spec), and "Other docs to follow".

## DESIGN.md delta (for art-director)

Nothing here adds a color, a font, a radius, a shadow token, a duration or a gradient. One canvas slot is new (`field.resultTag`), one DOM slot (`hud.resultLabel`), and one is reserved (`hud.playersZone`). Each item names the paragraph by its section and first words, then gives the new wording.

1. **Status (line 3), append:** "Amended 2026-12-xx (art-director) from docs/specs/m2-result-label-and-replay.md, approved by Joseph on 2026-12-xx: the result tag on the field (`field.resultTag`), the Last play text off the calling screen on every layout, the replay row under the field on every layout, and the players zone reserved for M5. This reverses Joseph's 2026-12-06 ruling that on phones replay opens only from the Last play sheet."
2. **Principles, 10:** "At most seven choices on a screen. The animation, the result tag and the why line never show anything the engine did not decide."
3. **How depth works, the "Chip shadow" row:** Where: "Chips, the result tag and moment banners over the field".
4. **Color: stage and surfaces, the Stage row:** "...Words, the legend, the situation line, the replay row, the result label line and the play rail sit straight on it".
5. **Color: text and accent, `color.signal`:** replace "the big-play chip's accent bar" with "the result tag's big-play accent bar".
6. **Color: field, `color.tag`:** "Pill behind every piece of on-field text except yard numbers and end zone names, and the result tag's plate (`radius.sm`)".
7. **Elevation, `shadow.toast`:** "Under the first-down chip, the result tag and the moment banner".
8. **Typography, the type table, `type.chip`:** "\"FIRST DOWN\" chip, tabular. The result label line's first line uses its face and size, without the pill".
9. **Typography, "On the field (canvas)" table, new rows:** "`field.resultTag` | display | 700 | 22 px times `min(textScale, 1.25)` (100% when the plate would pass a third of the view's height); letter-spacing 0.02em; caps" and "`field.resultTag` note | display | 600 | 16 px, the same scale; caps".
10. **Field, "Paint order":** "... marks (each with its carrier ring and elite pip), ball, labels and tags, the result tag, chips and banners."
11. **Marks, new bullet after "On-field tags":** "Result tag (`field.resultTag`): what the play did, in a few words, beside the ball from the whistle until the next preview or snap (docs/specs/m2-result-label-and-replay.md, wording tables). A `color.tag` plate, `radius.sm`, padding 8 px 12 px, `shadow.toast`; line 1 in display 700 22 px caps `color.line`, a note in display 600 16 px caps 4 px under it, line height 1.1, left aligned, both at `min(textScale, 1.25)`, and never changing size on screen between the whistle and the board; wraps at spaces within `min(51.3 yards times s, 360 px times its scale)`, at most three lines. On a big play (`moment.bigPlay`), a 3 px `color.signal` bar inset 8 px at its left edge, 6 px from top and bottom. Place: the first clear one of sixteen candidates around the ball (right, left, above, below, at `markPx / 2 + 8` px, then three steps of `markPx` further; above and below slide sideways, right and left up or down, to stay inside), inside the sidelines and the view, clear of marks, rings, pips, labels, the ball, the flag square, the down tag and the Standout and Huddle tags; else the least overlap, never over the ball; chosen once per play on the resting view. Shown from `tagAt` (the whistle, or the last respot after it) on the play's frames and on the resting board, rest-away frames included; hidden on previews, past the first screen of a call, before `tagAt` on a scrubbed frame, while a banner is up, at the snap, and after halftime or the overtime toss. While it shows, the play's event tags hide except Standout, and the flag's word hides when the tag states the flag. In: a left-to-right wipe over `dur.wipe` `ease.out`, wall-clock, at the live whistle; complete on the board, scrubbed and replayed frames, at Skip and under reduced motion. Job: the result where the eye is at the whistle, and still there while you call."
12. **Layout, intro paragraph, last sentence:** "After the whistle, during the hold, a moment banner may cross the half of the field away from the ball's final spot; it never covers the ball, the carrier or the tackler. The result tag sits beside the ball from the whistle (Marks); it never covers the ball."
13. **Layout, Calling screen, intro and sketch:** "Two objects, a control row and some words. The objects are the board (the field) and the call sheet." New sketch:

    ```
    +------------------------------------------------------------------------------+
    | [ SCORE BUG ]                                                     Esc Menu   |
    | (O) 1ST & 10    OWN 35               [EZ]==drive==(ball)------|------[EZ]    |
    |                 You're on offense    Drive: 3 plays, 22 yds                  |
    | +-----------------------------+       +------------------------------------+ |
    | |  board: the field           |       | Play type                          | |
    | |        +--------------+     |       | [1] Formation                      | |
    | |   (O)  | 15 YARD GAIN |     |       | [2] Kick (4th down or last 2:00..) | |
    | |        +--------------+     |       | ...  at most 7 rows or cards       | |
    | |  one height on every screen |       | status line                        | |
    | +-----------------------------+       |                                    | |
    | [>] ====|=====o------|---|  Whistle   |                                    | |
    | (players zone, M5: reserved)          |                                    | |
    | Matchups ...                          +------------------------------------+ |
    | Arrows Move  Enter Pick  D Last play  L Log  M Player cards  R Replay  , . Step |
    +------------------------------------------------------------------------------+
    ```
14. **Calling screen, "Under the situation line, 16 px down":** "... Below 760: one column, the result label line above the call sheet, gap 16, no board."
15. **Calling screen, "Left column, top: the last play" bullet:** delete it.
16. **Calling screen, "Left column, under the last play: the board" bullet:** rename "Left column, top: the board". Height: "what is left down to 8 px above the replay row when it shows, else 12 px above the next block under it. The same height on every screen of a call. It never adds height to the screen." Last sentence of its "It shows only when" sub-bullet: "Otherwise the left column holds the result label line (Report text) and the matchup strip."
17. **Calling screen, "Left column, under the board: the scrub bar" bullet:** "Left column, under the board: the replay row (`scrub.button`, `scrub.track`; docs/specs/m2-play-scrubber.md, docs/specs/m2-result-label-and-replay.md). A row on the stage 8 px under the board, the board's width, left edges aligned, 32 px tall (taller only if the readout's line is), no surface, border or shadow. The board gives up those 40 px. It shows on every screen of a call while the board shows, and only if the board keeps at least 180 px. On the first screen it rests on the last play; while the board shows a preview it is in its rest-away form, and its first touch cuts the board to the last play until the next preview. Before the first play, and after a resume with no replay record, the button is off and the row stays in place ('No plays yet', 'No replay for this play.')." The Button, Track, Playhead, Readout, camera and "Read only" sub-bullets stay as they are.
18. **Matchup strip, "Order with the scrub bar" sub-bullet:** rename "Order under the board". "Board, 8 px, replay row, 12 px, strip, 16 px, legend. From M5 the players zone sits between the row and the strip with its own 12 px under it; until then it and its gap take no space. When the board would fall under 180 px: the players zone goes compact, then the strip hides, then the replay row hides, then the board hides. Why the row first: it is the board's own transport control..." (keep the rest of the reason). Replace its last two sentences with: "On phones the replay row sits under the field too (stacked), or under the strip in the side column (short), and the strip sits 8 px under the row."
19. **Legend:** "While the replay row shows, the calling screen's legend adds 'R Replay' and ', . Step' after 'M Player cards'. The key for Last play reads 'D Last play'."
20. **Play screen, "No result in the rail" bullet:** "No result in the rail. The result tag on the field says the result from the whistle, and stays on the board after the switch. Moments (Motion) carry the big ones."
21. **Phones, "Stacked calling screen" bullet:** "... the top band ..., the situation strip, the field, the replay row, the matchup strip, the call sheet docked at the bottom. ..."
22. **Phones, "Situation strip" bullet, the Menu sentence:** "Menu is pinned at the right end and never moves or hides; a 'Last play' text button in the same style sits right before it on every calling screen, 6 px apart, with the free space before the pair, and opens the Last play sheet. On deeper screens, where Menu doesn't show, Last play keeps that place and Menu's slot stays empty, so it never moves." In its last sentences, "the Last play sheet" stays the home of the tracker and the line score.
23. **Phones, "Last play line" bullet:** replace with two bullets. "**Last play sheet:** opened by the strip's Last play button, or D: the full Last play card, the drive tracker and drive line, the Details groups, then the rows Copy details, Game log, Replay, Back (as before; Replay off with its reason when there is no record, on under reduced motion). There is no Last play line on a phone game screen; the result tag on the field says the result." And "**Replay row on a phone:** stacked, flush under the field's bottom hairline, 44 px tall, 8 px above the next block; short, under the strip at the top of the side column. A 44 by 44 px play button (`scrub.button`, phone glyphs), then the track (`scrub.track`, its 44 px touch area) to 32 px from the screen's right edge plus the inset. No readout and no step buttons. The button opens replay mode from the playhead; a drag or tap on the track scrubs the board in place. Off before the first play and with no record, never hidden for that. Stacked fit step 3 and short fit step 4 hide it; then replay is the sheet's Replay row or R."
24. **Phones, "Matchup strip on a phone" bullet:** "on the stage, 8 px under the replay row and 12 px above the call sheet (stacked), or between the replay row and the call sheet in the side column (short). ... It is the first block to yield after the tracker line: stacked fit step 1b; in the short side column, the first fit step. Job of that place: the replay row is the board's control and stays with it, while the strip holds content in touch mode only under a finger. Without the board, the board's space goes to the result label line first, then to the strip if it fits whole; it is never cut. ..." (the rest as is).
25. **Phones, "The snap and the return, stacked":** "Snap: the call sheet, the replay row and the matchup strip hide in one frame. ... Return: ... then the replay row, the matchup strip and the sheet fade in and rise 8 px over `dur.screen`, 40 ms apart. ... The result tag stays where it sits on the field through the return."
26. **Phones, "Short (sideways)" bullet:** "The side column ... holds the bug, the strip, the replay row, the matchup strip and the call sheet; ..." Delete every sentence about the Last play line's forms. The fit steps: "the matchup strip hides; the note line hides (its status in the breadcrumb's place, one part at a time); tiles drop to 44 px with 4 px gaps; the replay row hides; the sheet scrolls inside itself."
27. **Phones, "Replay mode" bullet, first sentences:** "The replay row's play button, the Replay row on the Last play sheet, or R on a keyboard opens replay mode, from the row's playhead (from the set when it rests at the whistle). Opened from the sheet, the sheet leaves in one frame. The call sheet, the replay row and the matchup strip hide in one frame; ..." and later: "focus goes to the replay row's play button, or the strip's Last play button when the row is hidden."
28. **Phones, "Stacked calling screen" fit steps** (in the phone spec, and wherever DESIGN.md quotes them): "1, the tracker line; 1b, the matchup strip; 2, tiles at 44 px with 4 px gaps; 3, the replay row; 4, the board (the result label line takes its place)."
29. **Motion, Play animation, the "Replay" bullet, last sentence:** "On phones, the replay row's button runs the replay in replay mode (Layout, Phones); a drag on its track scrubs the board in place."
30. **Moments, the rules list:** "At most one banner per play ... A banner suppresses the chips and holds the result tag back until it leaves." And the reduced-motion bullet: "... The result tag and the Last play card carry the moment either way."
31. **Moments table, "Big play" row:** Where: "The result tag (Marks)". "What you see: the result tag's 3 px `signal` accent bar (Marks, Result tag). No chip and no count." Min hold unchanged, 900 ms.
32. **Moments table, "First down" row, Where:** "Chip under the result tag (above it when under would leave the view), and the bug's down flash (HUD)". What you see, append: "Stacked with the result tag, the chip takes the tag's form (`radius.sm`, display 700 22 px at the tag's scale, its padding) and enters inside the tag's wipe instead of popping; alone, it keeps the pill and the pop."
33. **Moments table, "Missed kick, extra point" row:** "What you see: the result tag ('47 yard field goal, no good', 'Extra point, good'); the 'Good' and 'No good' event tags hide when it shows; no banner".
34. **Screen transitions, "Calling to play", "With the board":** "The situation line, the replay row, the call sheet and the legend hide in the same frame; ..."
35. **Screen transitions, "Play to calling":** "... then the rest fades in and rises 8 px over `dur.screen` `ease.out`, the situation line first, the replay row 40 ms later, the call sheet 40 ms after that."
36. **HUD, Report text:** new intro line: "The result, calls and why lines live on the Last play card (Last play on desktop, the Last play sheet on phones), in the game log and in the live region. None of them is on the calling screen." Replace "Order on the calling screen: result, calls, why" with "Order on the Last play card: result, calls, why". New bullet: "Result label line (`hud.resultLabel`): only where the board doesn't show, in its place. The result tag's words as text on the stage: line 1 in display 700 28 px `chalk`, the note in display 600 22 px `chalk`, caps by CSS, full text scale, wrapping." Team chip, "Where:": "the Last play card only (Last play on desktop, the Last play sheet on phones): the result line, the event lines and the 'Before that:' lines." (The compact headline is gone.)
37. **Art slots:** add `field.resultTag` to the field list; add `hud.resultLabel` and `hud.playersZone` (reserved for M5, nothing drawn) to the HUD list.
38. **Do not, "Do not put HUD or menus over the field during live action":** "... After the whistle only a moment banner (away from the ball) and the result tag (beside it) may sit over it."
39. **Banned looks, the motion line:** "Wipes and staggers are allowed only where Motion and Rows name them (moment banners, the result tag, the matchup intro, menu change, the calling screen's return) ..."
40. **Still open:** remove the item "The board, the scrub bar and the matchup strip together on the first screen of a call (AC 19)" (by estimate it fits with room now; LR17 measures it). Add: "The result tag on screenshots (LR30): it reads before the yard numbers, never hides the ball or the tackler, and its placement search finds a clear place on most resting frames (LR8's count)." And: "The phone replay row's threshold: the visible height at which it shows on Play type at 360, 390 and 412 wide, and at 750x360 and 800x280 (LR23)."

Added by art-director on review (2026-12-08), paragraphs the list above missed:

41. **Radii:** `radius.sm` 6 px "(key hints, chips, the result tag's plate)".
42. **Contrast checks, Dark surfaces, "Situation line, last play, legend and rail":** "Situation line, result label line, replay row, legend and rail".
43. **Contrast checks, Field, "Chips":** drop the big-play figure; add "Result tag: `line` on `color.tag` as the tag pills (16.32 on turf, 9.71 over white paint); its big-play bar, `signal` on `color.tag`, 6.9 over white paint (by hand, 2026-12-08)."
44. **Principle 9, the replay sentence:** "... never loops, shows no moments (the result tag is not a moment: it is drawn complete from the whistle), and any input ..."
45. **Calling screen, scrub bar's Button and Track sub-bullets:** "On phones (replay mode)" becomes "On phones (the resting replay row and replay mode)"; Readout sub-bullet, append: "Phones' resting row has no readout; the slider's value text carries it."
46. **Phones, "One field":** "(stacked fit step 5, or text over 125%)" becomes "(stacked fit step 4, or text over 125%)".
47. **Phones, "Replay mode", last sentence:** "(Layout, Calling screen, scrub bar)" becomes "(Layout, Calling screen, replay row)". **Gestures:** "the scrub track, in both forms" becomes "the scrub track, in every form".
48. **Report text, Team chip, "Type" sub-bullet:** drop "and the compact headline".
49. **Art slots:** `fx.bigPlay` stays (slot ids are stable) and now names the result tag's big-play accent bar; no chip draws through it.
50. **Still open, Phones:** replace "Replay on the Last play sheet only (Joseph, 2026-12-06 ...)" with "Replay from the row under the field (Joseph, 2026-12-08, reversing 2026-12-06): A3 and A4's playtest questions, and whether the glyph-only button reads as 'replay' and not 'run the play'." Delete "The first screen of a call at 390x660 ... P4 question decides whether that is too early" (the why is one tap away on every screen now; P4's new test is in the spec's User section).

A drift to fix while there, not caused by this spec: DESIGN.md's Calling screen and Report text still list the calls line and the why line on the desktop Last play block. Joseph removed both on 2026-11-28 (docs/DECISIONS.md, "Last play card: calls line and why headline removed again"), and the build follows him. Items 15 and 36 make DESIGN.md match.

## Other docs to follow

- **docs/specs/m2-phone-layout.md** (lead or art-director): Decision 7 (no line; the strip button on every calling screen; the sheet unchanged), Decision 8 (the row; replay mode from the row's button; this spec's Decision 8), "What the viewer reads first" (the tag), the stacked and short sketches and fit steps, the touch table (D: the strip's Last play button; R: the row's button, or the sheet's Replay row), the screen table rows, Motion and feel's top-targets line, PH8, PH16, PH23 (the row is a way in; the line has no form), R5 and R10 (moot), P4 (its test changes). "Open question 9" gains a line: reversed by Joseph on 2026-12-08, see this spec.
- **docs/specs/m2-play-scrubber.md:** Decision 1 and 10 (the row shows on every screen of a call, rest-away in state 2), PS2 (visibility without `callingState2`), the States table (first call: off, not none; state 2: rest-away, not hidden), PS18 (the legend), and the phone paragraph at the top (phones have a resting row).
- **docs/specs/m2-calling-screen-pass.md:** U1's compact card and its crossfade retire; the board's height rule loses the Last play card; the U1 table's figures are superseded by Decision 10's. U2's card moves to Last play (D). A1 keeps its test.
- **docs/DECISIONS.md** (lead): record Joseph's four answers of 2026-12-08 and the reversal of Open question 9.
- **docs/MENUS.md:** no change (no choice is added or removed).
- **docs/ASSETS.md:** no new asset; the tag is code-drawn from tokens. The play glyph's row already exists.
- **text.ts follow-up** (not this spec): the result line doesn't say when a kickoff return is fumbled and recovered by the kicking team.

### In-flight work this touches

- **docs/specs/m2-phone-polish.md** (branch m2/phone-polish, which I can't read from here): its A1, "The Last play text repeats itself", edits the phone Last play line. If this spec lands, that line no longer exists and A1 is moot. Open item for the lead: drop A1 from that spec, or land it only if phone polish ships before this.
- **Phone layout chunk 5** (menus, in build on m2/phone-layout): this spec builds after it merges here. Chunk 5's menu-mode screens don't touch the calling screen's line, but its box score and log sheets in short mode were to be checked against R9's form; nothing here changes that.
- **The matchup strip** (`hud.matchups`) is still not built on any branch I can see. Every figure above gives the board with and without it.

## What I chose not to do

- A word label on the Replay button: costs about 50 px of track on a 320 px phone (Decision 7).
- A "Last play" or "Details" button in the replay row: a third control in the row shrinks the track, the strip already has the phone's button, and the desktop never had a pointer path besides pause (Decision 9).
- Tapping the tag to open Last play: a hidden affordance (a tag doesn't look tappable), and its hit area would fight the marks' hit circles under it.
- Counting the tag's yards up like the big-play chip: a label that changes while you read it, and it stays on the board.
- Team color on the tag: a hue on the field belongs to a team, and the tag is about the play, not a side.
- Putting first down or out of bounds on the tag (Decision 2).
- Designing the players panel (Joseph's answer 4).

## Open questions (for Joseph)

1. **Short mode (phone held sideways): may the replay row sit at the top of the side column instead of under the field?** You asked for it under the field on every size. In short, the field is the full height of its column on both screens; a row under it would shrink the field's scale, and at 800x280 it would drop under the short floor, so the game would show "This window is too small" there (by estimate). **Recommendation: yes, under the strip in the side column,** the place the Last play line had, next to the field and in reach of the right thumb.
2. **After the first key of a call, should the tag stay?** You said it stays on the resting field while you call the next play. On the first screen of a call it does. Once you move into a formation or play, the board shows your next lineup at the ball, exactly where the tag would sit. **Recommendation: hide it then** (A1: by then you're building the next call; Esc back brings it back; Last play is one key or tap away). The alternative is to keep it, moved to the board's top-left corner on previews, which costs about 4 to 6 yards of the board's top edge on every deeper screen.
3. **Retire the "+34" big-play chip?** With the tag saying "34 yard gain" beside the ball, the chip says the same thing twice. **Recommendation: retire it,** keep the big-play hold, and give the tag the chip's gold bar on big plays, so a big play still stands out.

4. **(art-director, 2026-12-08) The sack wording on a phone.** "Sacked for a loss of 7 yards" is your wording and the longest common tag: about 300 px, most of the field's width at 390 wide, and two lines at 320. **Recommendation: keep your words.** If the LR30 phone screenshots show sack tags covering the pile, I'd offer "Sacked, 7 yard loss" (the form every other loss already uses) before Decision 5's 16 px phone fallback, because it keeps the tag at its size.

Recommended defaults for anything else are in the decisions above; each is marked Final with its reason and is cheap to change after the playtest.
