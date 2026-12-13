# M2: phone polish pass

Status: draft for review, 2026-12-07. Author: designer. Owner: Joseph. Branch: m2/phone-polish (from m2/phone-layout at f2f0cfe).

This builds on docs/specs/m2-phone-layout.md ("the phone spec", approved 2026-12-05, chunks 1 to 3 built). It re-decides nothing the phone spec settled unless an item says so and names who rules. Inputs: docs/research/2026-12-07-phone-audit.md ("audit", findings cited by number) and docs/research/2026-12-07-mobile-game-patterns.md ("research").

Scope: what is built on phones, plus the few things that cost every phone sitting. Groups A and B change no sim, save, setting or choice. Chunk 4 (replay, in flight), chunk 5 (menus, audit 10) and chunk 7 (install, the manifest half of audit 11) stay in the phone spec.

Final means decided here, change only with a reason. Open means waiting on Joseph (group C), art-director (marked), or a measurement.

## 1. Problem

The audit says the bones are right: the bug, strip, field and tiles read well at 375, the field stays on screen while calling, and hold to preview works. What it gets wrong costs every snap:

- The field shows nothing or the wrong thing when it matters: an empty band over the field during a play (5), the old formation after a flag wiped out the snap (8), tags covering marks (6).
- The Last play text says one thing two or three times and pushes the field down (4).
- A phone's first screen shows keycaps (9), and the help line can stay all game (3).
- Sideways, a six-tile menu scrolls (7).
- A new run or pass takes 4 taps (1; the audit counted 5, see A8), a game is about 130 calls, and nothing shortens a sitting.
- Loading is slow and nothing works offline (11).

"Great on a phone" here means:

1. One thumb at the bottom of the screen decides every snap, and the common call is one tap (Same call and Earlier call already are).
2. During a play the field fills its window with grass, and at rest it shows where the ball is now.
3. Each fact is said once on screen.
4. From the first frame a phone looks like a touch game: no keycaps, and help that retires.
5. A sitting can be two minutes or forty. An interruption, a dead zone or a week away loses nothing.

## User

There is no docs/research/personas/ folder. Working user, as in the phone spec: Joseph and players like him who know football, on an Android phone in Chrome, often one-handed, in short sittings that get interrupted. Assumptions that carry a decision here, each with its test:

- **U1. Four taps for a new run or pass feels slow on a phone.** No evidence: Joseph hasn't said so, and the audit's figure is arithmetic. It decides C1. Test: the PH33 game. PlayLog already keeps seconds per decision (`deadBallSeconds`) and the Same call and Earlier call counts (packages/app/src/ui/storage.ts:202-217). Add a taps-per-call count, then ask him.
- **U2. A phone sitting is shorter than a game.** Untested. It decides C3 and C5. Test: PlayLog's games started against games finished over a week of phone play, plus his answer.
- **U3. A player reads a "most called" tag as habit, not advice.** It decides C2's wording. Test: after PH33, ask what the tag meant.

Reading order is the phone spec's, unchanged. A3 makes sure the third stop, the field, is never half empty stage during a play.

## 2A. Fixes

These are defects in what is built. None adds a setting or a choice. Three amend a rule that art-director or the lead owns, and they are marked.

### A1. The Last play text repeats itself (audit 4)

- **What's wrong.** On the penalty prompt after a pre-snap foul, the line said the flag three times. After an accepted foul, a kickoff, an extra point, a field goal, a kneel or a spike, it said the same thing twice.
- **Rule.** DESIGN.md Principle 8: every detail has a job. A repeated sentence has none, and on a phone it costs field height. The phone spec's "Model output" rule (the why is never replaced by something shorter) still holds, because the why keeps its place in the Last play sheet.
- **Verified: two causes.**
  - (a) A defect. `showPending` (packages/app/src/ui/app.ts:1204-1206) adds `penaltyTextRefs` after the play's head. For a no-play the head already is the flag ("Flag before the snap: ..."). `playResultRefs` guards against exactly this (text.ts:427-428, "A no-play's sentence is already its flag"), but showPending doesn't.
  - (b) The engine works as designed, but the result reads wrong on a phone line. For these kinds, the engine's headline names nothing but the result: noPlay (data/engine/why.json:111), kickoff (252), onside (261), extra point (243), field goal (233), kneel (270), spike (277). So the why line restates the result in other words, and it names the player in a second form ("F. Ravenscroft", then "Fletcher Ravenscroft").
- **Fix.**
  - (a) showPending builds its result by the same rule: no flag sentence after a no-play head.
  - (b) The phone Last play line, stacked and short, leaves out the why headline when the play's kind is noPlay, kickoff, onsideKick, extraPoint, fieldGoal, kneel or spike, and the play has no standout and no reversal.
  - Engineer confirms at packages/sim/src/engine/resolve.ts:365 that these kinds only ever take their own template (or "penalty" for noPlay). Any kind that can take a matchup, rating or fluke template leaves the list.
  - Punt keeps its why, because gross yards aren't in the result.
  - The why is unchanged in the Last play sheet, the game log, Details and the live region. The fit steps measure the line as drawn, so the freed height goes to the board.
- **Accept:** PP1.

### A2. An orphaned "(" at a line end (audit 4)

- **What's wrong.** "(" ends one line and "Quarrymen)" starts the next.
- **Rule.** DESIGN.md Report text, team chip: a chip never breaks across lines, the whole reference moves down, and its punctuation stays outside the fill.
- **Verified.** `teamChips` (app.ts:4972-4980) emits text and chips as siblings. The chip is nowrap, but the "(" before it is a separate text node with a break opportunity.
- **Fix.** Punctuation that touches a chip with no space goes in one nowrap span with the chip: "(" before it; ")", "'s", "'", ".", "," and ":" after it. The punctuation is still drawn in the line's color, outside the chip's fill. Screen-reader text is unchanged.
- **Accept:** PP2.

### A3. Empty stage over the field during a play (audit 5); art-director rules

- **What's wrong.** At 375x812, about 180 px of black showed between the "This play" lines and the field.
- **Not mid-transition.** `dur.snap` ends long before 2 s, and the stacked play window is placed as specced (phone.ts:128-133).
- **Likely cause** (confirm with a screenshot of a play from inside the opponent's 30):
  - The camera puts the line of scrimmage 70% down (`cameraAt`, layout.ts:185) and pans only for the ball (`panCamera`, 190-194). Nothing stops it at the field's ends.
  - At 375x812 the play window is about 606 px (812 less 142 above and 64 for the play bar), about 89 yards at 6.78 px per yard. So about 62 yards show above the line.
  - From a line of scrimmage around midfield on, the top of the window runs past the far end line onto the stage. At the opponent's 25 that is about 26 yards, about 175 px.
  - Desktop shows 50 yards, so there it starts only inside about the opponent's 23. Phones show far more field and hit it on most snaps in the opponent's half.
  - This is the camera rule working as written, and the phone spec kept that rule ("Camera: unchanged", Decision 4).
- **Fix.**
  - In stacked and short modes, the camera never shows past the field's outer edge (the end line, its 1.35-yard margin and the boundary band) at either end.
  - Where the 70% rule would cross that edge, the camera stops there and the line of scrimmage sits higher in the window, so more of the backfield shows. A broadcast camera does the same at the goal line.
  - It is applied inside `cameraAt`, `followCamera` and `boardCamera` for phones, so the board, the play, the whistle frame and replay keep sharing one camera (R12, PS7).
  - Desktop is unchanged (PH2). Whether desktop gets it too is O1.
- **Accept:** PP3.

### A4. Tags cover marks (audit 6); art-director confirms on screenshots

- **What's wrong.** At 7 px per yard, the "1ST & 10" down tag sat on a receiver, and the "Flag" tag covered two defenders.
- **Rule.** DESIGN.md Marks, Spacing: "Marks are never hidden". Tags paint above marks (Field, paint order), so a tag on a mark hides it.
- **Verified.**
  - `downTagBox` (field.ts:582-592) moves the tag right past yard numbers only.
  - Play tags (field.ts:927-932) sit at a fixed offset above their spot, with no mark check.
  - A pre-snap foul's Flag is placed mid-field on the line (timeline.ts:4714), which is the middle of the interior line.
  - The tags are a fixed 22 and 18 px tall, so at phone scale they cover about 3 yards of field.
- **Fix.** Both tags are placed by a search, and the first clear spot inside the field wins. Rings and pips count as part of a mark.
  - Down tag: first as now (1 yard in, past the numbers), then further right along the line past any mark, then up, above the highest mark it met at its first spot.
  - Play tags: above the spot (as now), then below it, then right, then left, each at the same gap.
  - If no spot is clear, the tag goes above as today, and the art test reports the case.
  - This applies in every mode, because the rule is DESIGN.md's. At 9.44 px per yard it rarely engages.
- **Accept:** PP4.

### A5. A six-tile sheet scrolls sideways (audit 7)

- **What's wrong.** At 844x390, the Play type sheet scrolled to reach Earlier call and Timeout.
- **Rule.** Scrolling is short mode's last fit step (Layout, Short), allowed only when every step before it fails.
- **Verified in part.** `shortFit` (phone.ts:333-350) runs the steps in order.
  - My estimate at 844x390 in emulation (no browser bars, a 354 px side column, 290 px under the strip): Play type at 1st and 10 fits by step 2 (note line hidden) or step 3 (44 px tiles), at about 187 px of tiles plus the breadcrumb and padding.
  - So one of two things is true. Either the sheet draws taller than `sheet(note, compact)` measures, which is a defect, or the real heights exceed my estimate and step 4 is working as specced. The audit can't tell which.
- **Fix.** Engineer compares `shortFit`'s inputs with the drawn sheet at 844x390 and 750x360.
  - If they differ, `sheet()` measures what is drawn: the gaps, the R13 breadcrumb cell and the sheet's margin.
  - If they agree and step 4 still runs, report the heights to me. B1 frees the help's two lines there.
- **Accept:** PP5.

### A6. The field shows the old play after a no-play (audit 8); the lead and art-director amend U1

- **What's wrong.** After an accepted encroachment (1st & 5 at OWN 40), the field still showed the old formation at the 35, with the Flag.
- **Rule.** This is intended by docs/specs/m2-calling-screen-pass.md:61 (U1 state 1): the board shows the last play's whistle frame, or the idle frame after a change of possession.
  - On desktop the board sits under the Last play card, so it reads as the last play.
  - On a phone the board is the field (phone spec Decision 2), so a frame from before the flag reads as now. The line of scrimmage and the line to gain are wrong, and the strip says otherwise.
  - A no-play's whistle frame shows nothing but the flag.
- **Fix.** In stacked and short modes, after a no-play (play kind noPlay), state 1 shows the idle frame at the new spot, as it does after a change of possession.
  - The no-play is still in the Last play line, the sheet and replay.
  - After a post-snap penalty the whistle frame has a play worth seeing, so it stays unchanged here (O2).
- **Accept:** PP6.

### A7. Keycaps on a phone before the first touch (audit 9)

- **What's wrong.** A phone's first screen shows "Space", "T", "1", "2" and "Esc" keycaps.
- **Rule.** Phone spec Decision 6 hides key hints in touch mode and lets the last input set the mode. It says nothing about the mode before any input.
- **Verified.** `inputMode` starts as "keys" (app.ts:469; the audit's line 526 is on the other branch).
- **Fix.**
  - Seed the mode once at load: touch if `(pointer: coarse)` and `(hover: none)` both match (the primary pointer is a finger), else keys. After that, the last input decides, as built.
  - This sets the input mode, not the layout. DESIGN.md's ban on `pointer: coarse` applies to layout modes and stands.
  - A touch laptop reports a fine primary pointer, so it starts in keys, as today.
- **Accept:** PP7.

### A8. The phone spec's tap count is wrong (doc)

- Phone spec Decision 5 says a new run or pass takes 3 taps. Since formation first (DECISIONS.md, 2026-11-14) it takes 4: Formation, the formation, Run or Pass, the play.
- The audit's fifth tap is a Continue screen. In the code those come only from `lateTimeout` (packages/sim/src/loop/play.ts:419-425; called at 604, 614 and 695), when you receive a kickoff or face a punt or kick try. They don't come before your own snaps.
- Fix: correct the one line in the phone spec. No behavior changes.
- **Accept:** PP11.

## 2B. Improvements within settled rules

No new choice, setting, dependency or schema.

### B1. The help line retires for players who never hold (audit 3)

- **Today.** The help shows until the first touch hold (app.ts:2264-2267), as specced. The audit saw it on every snap because the emulator's presses arrive as mouse events, and a hold needs `pointerType` "touch" (app.ts:2231). A real player who only taps would also see it all game, two lines of a short screen.
- **Change.**
  - It also retires after 10 calls picked by touch (designed, `PHONE.helpRetirePicks`, tuned in PH33), stored the way `touchHintSeen` is (storage.ts:61).
  - Why 10: long enough to be read on several snaps, short enough to be gone by the second drive.
  - When it retires, the note line takes its height from the remaining texts at the next menu open, never while a menu is up (R14).
  - The gesture stays documented in Controls, which shows the touch table first in touch mode (chunk 5).
  - art-director adds "or the tenth call" to DESIGN.md's "shown until the first hold preview".
- **P2's test still runs.** Did he hold a tile before the help retired?
- **Accept:** PP8.

### B2. Ask the browser to keep the save (research 5b)

- The research cites primary sources for this: web.dev "Storage for the web" and WebKit "Updates to Storage Policy".
- **Change.**
  - After the first successful save in a page's life, call `navigator.storage.persisted()`. If it returns false, call `persist()` once. No UI, no choice.
  - Chrome decides by engagement and install status without a prompt (check MDN). If a browser would show a permission prompt (Firefox, check MDN), call it only after a finished game, never mid-play.
  - The result changes nothing on screen. The storage warning stays the one save message.
- **Limit.** This doesn't stop Safari's seven-day eviction for a site in a tab. The installed app (chunk 7) does.
- **Accept:** PP9.

### B3. Load the data in parallel (audit 11)

- **Verified.** `loadData` fetches every data file one after another (packages/app/src/engine/data.ts:182-188), then the franchise files (153-162), all before the main menu. On a phone each file waits a full round trip.
- **Change.** Start every fetch at once, then hash and parse in the same fixed order, so `dataHash` and every check are unchanged.
- **Measure.** Record cold first-load time on Joseph's phone, on a throttled connection, before and after, in docs/PERF.md. No figure exists yet: the audit's 5 to 8 s was on a dev server.
- **Next step, not this pass.** If the franchise files still delay quick play, the next step is loading them when franchise mode opens. That changes when a bad franchise file shows its error, so it comes back to me first.
- **Accept:** PP10.

### Checked, nothing to build

- **Idle rendering.** requestAnimationFrame runs only during a play, a preview glide, a replay or the stacked tween (animator.ts:235, 259, 427, 538, 653; app.ts:2469). Idle screens draw nothing, as the phone spec's budget asks.
  - The backing store uses the full device pixel ratio (animator.ts:97). The cap at 2 stays the phone spec's second fallback, used only if PH32 misses 60 frames a second.
- **Speed setting.** It already persists across sessions (`Settings.speed`, storage.ts:26-39), which answers research 1d.
- **Decision time.** It is already logged (`deadBallSeconds`). The research said no measurement existed.

### What I chose not to do

- **A "Previously" card on resume (research 5a, 8).** Continue already lands on the calling screen. There, the bug (score, clock, timeouts), the strip (down, spot) and the Last play line (the play, its why, Replay) are the summary the card would repeat, and the card would cost a tap. Test: in PH33's app switch and a next-day resume, ask whether he knew where he was.
- **Hiding off tiles (audit 2).** Off rows keep their places (MENUS.md, DESIGN.md Rows, Off), so a tile is where the thumb learned it, and Kick's reason teaches when it opens. At 1st and 10 they cost one tile line. A1, A5 and B1 win back more height than hiding would.
- **One-time tips for 4th down, the two-minute drill and challenges (research 4a).** They aren't phone-specific. They belong in an onboarding spec.
- **Swipe down to dismiss sheets (research 2c).** The Back row is already pinned under the thumb, and a drag on a scrolling sheet fights its scroll.
- **An Install row on the main menu (research 7a).** It would be a new choice. Chunk 7 installs from Chrome's menu, as approved. Revisit after PH34.
- **`prefers-contrast: more` (research 6b).** Worth doing, but it isn't specific to phones. It belongs in a separate accessibility pass.

## 2C. Decisions for Joseph (ranked)

Each item adds a choice, a setting, a dependency or a schema change, or changes a settled rule. Sound and vibration isn't re-asked: you decided on 2026-12-05 that there's none this pass, PH33 asks whether calls feel flat, and the game has no sound for a "Sound and vibration" row to control.

### C1. Taps per snap and the Run or Pass screen

- **Now.** A new run or pass takes 4 taps; Same call and Earlier call take 1; a kick or a defense call takes 2. On 2026-11-14 you chose formation first over class first, knowing it added a step (docs/specs/m2-play-calling-and-motion.md, Resolved 2).
- **Options.**
  - a. Keep the tree. No cost.
  - b. Class first again. The first screen becomes Run, Pass, Kick, Clock, Same call, Earlier call, Timeout (7 of 7), then the formation, then the play: 3 taps. This reverses your 2026-11-14 call and changes the request screens (outcomes byte-identical, as last time).
  - c. A coordinator row on the first screen, "Coordinator: Shotgun, Short pass" (it needs C2's data): 1 tap for the usual call. The first screen goes to 7 of 7, which leaves no slot for the Q and W tiles M3 plans (check that spec first).
  - d. On a formation's screen, its 5 passes plus a Runs row and Back. Passes take 3 taps and runs 4. MENUS.md and the catalog change, and one screen mixes plays with a menu.
- **Recommendation.** Keep the tree (a) now, alongside C2's tag, and decide after PH33 with U1's numbers. If calling feels slow, choose c: it keeps your order and makes the usual call one tap.
- **Test.** From PlayLog over the PH33 game: taps per offensive call (a new count), seconds per call, and the share of Same call and Earlier call. Then your answer to "did calling feel slow on the phone?"

### C2. A "Most called" tag on one tile per call screen (research 4b)

- **What.** On each call screen, the tile the baseline caller would most likely pick in this situation gets a tag: the tile whose choices add up to the highest probability in its table. It adds no choice.
- **Why it's here and not in B.** The call request has to carry the tag, which is a shared type change, and CLAUDE.md says to ask first.
- **Options.**
  - a. No tag.
  - b. A tag worded as habit: "Most called", with the accessible description "What coaches call most often in this situation."
  - c. A tag that implies the call is good. Rejected, because the caller is fitted to how often teams call plays, not to how the plays turn out.
- **Recommendation:** b.
- **Cost.**
  - The request carries one marked option per screen, read from the caller's table with no random draw, so every game stays byte-identical.
  - art-director designs the tag: no gold, no new color, likely on the tile's bottom line in `type.small`. Off tiles never carry it. When two choices tie, no tag.
- **Risk.** It nudges players toward the league's habits, and the matchup table can punish those. That's honest football, and the why line says what happened.
- **Sources.** Madden 11 GameFlow (Engadget preview). The "13 plays a game" figure is marked unverified in the research, and nothing here relies on it.
- **Test.**
  - For golden situations, the tag equals the caller's argmax.
  - The 10-league outcome digest is identical.
  - U3's question after PH33, and the share of picks that were tagged tiles.

### C3. Sim ahead, with stops (research 1a, 1b; the research's top item)

- **What.**
  - A pause-sheet row, "Sim ahead", opens up to five rows: Our next possession, End of quarter, Two-minute warning, End of game, Back.
  - The baseline caller calls for you. It stops early and hands the call back on 4th down in the opponent's half, a penalty choice, a challenge window, an injury notice and the two-minute warning.
  - Simmed plays don't animate, except scores and turnovers. Every play is in the game log, with its replay.
- **The slot.** Pause is full at seven rows (packages/app/src/ui/screens.ts:161-169). Row 4, Animation speed, repeats the play bar's Speed button on phones and Settings row 5 everywhere. Sim ahead takes row 4 in every layout.
- **Options.**
  - a. Not now.
  - b. As above.
  - c. Only "Skip to our ball" as a row on your defense's first screen (Retro Bowl's pattern). It adds a choice to the screen you see most often.
- **Recommendation:** b, after C1's playtest. It answers the length of a sitting without shortening the game or touching calibration.
- **Cost.** This is the largest item here.
  - A sim and worker change: your seat is answered by the baseline caller, and every answer is recorded as yours, so the game still reproduces from its seed.
  - A simming state with "Working..." and a Stop control.
  - Designed stop rules, tests and a playtester run.
- **Sources.** Retro Bowl (Nintendo Life interview, primary). Madden Supersim (fan guide, marked secondary). FM's Key moments (marked unverified: the page refused fetching). FM24's in-match prompts (footballmanager.com, primary).
- **Test.**
  - Scripted: 100 games simmed to the end. No 4th down in the opponent's half, penalty choice or challenge window passes without a stop.
  - Your phone: time to a finished game with one quarter simmed, against a full game, and whether you use it again.

### C4. Offline play (audit 11, research 7b)

- **What.** A service worker keeps the app and its data files, so after one full load a game plays with no signal. An update applies only on the main menu, never mid-game.
- **Options.**
  - a. None.
  - b. Hand-written, with no dependency: cache-first for hashed build assets (Vite hashes the data URLs the app imports; check the build output), network-first for index.html, old caches dropped on activate.
  - c. vite-plugin-pwa with Workbox: the precache list is generated at build and the update flow comes built in. It adds a new dev dependency.
- **Recommendation:** b. It is small and needs no dependency. If the update flow gets fiddly, switch to c.
- **Cost.**
  - A service worker touches deploy, so ask first.
  - A cached app can run an old build against a newer save. The save's code hash already refuses that (DECISIONS.md, save versions), and applying updates only on the main menu keeps it rare.
  - It caches only what the build ships, so real rosters never enter a public cache.
- **Test.** On your Android in Chrome: load once, switch on airplane mode, reopen the installed app and play a full game. Deploy a new build and confirm it applies at the main menu only.

### C5. Game length (research 1c)

- **Options.**
  - a. Full games only, as now.
  - b. Short, Standard or Full at New game, as quarter minutes in the rules data.
- **Recommendation:** a for now. Sim ahead (C3) shortens a sitting without changing the game. Option b changes the game:
  - box scores and season stats shrink;
  - the calibration gate is defined on full games;
  - franchise standings would mix game lengths unless the length is fixed per league;
  - New game gains a choice.
- **Cost of b.** A rules data and schema change (quarter length per game), a label on every short-game total, a franchise rule, and a spec.
- **Sources.** Madden's quarter length and Marvel Snap's short matches are both from search summaries in the research.
- **Test, if b.** Games finished against games started on the phone over a week (PlayLog).

### C6. Export and import a save (research 5b)

- **Options.**
  - a. Not now.
  - b. Export save and Import save rows (a JSON file) on the main menu's save screen.
- **Recommendation:** a until the M4 franchise screens.
  - A single game's save is short-lived.
  - Chrome on Android doesn't apply Safari's seven-day rule, and B2 plus the installed app cover eviction under storage pressure.
  - A franchise is weeks of play, and that is when a backup earns its two rows.
- **Cost of b.** The save becomes a file contract, with a schema version and import checks.
- **Test, if b.** A franchise exported from one browser and imported in another resumes byte-identical.

## States

| State | What the player sees | Status |
|---|---|---|
| Play inside either 30, stacked or short | Grass to the window's edge; the line of scrimmage higher or lower than 70% (A3) | Open (art-director) |
| After a no-play, phone | Idle frame at the new spot; the no-play in the Last play line, sheet and replay (A6) | Open (lead, art-director) |
| First load on a touch phone | Touch mode: no keycaps, no resting highlight (A7) | Final |
| A key pressed on a phone | Hints and highlight return, as built | Final |
| Help retired | The note line is blank at rest unless a status or the storage warning applies (R14) | Final |
| Storage blocked | The help and its pick count aren't stored, so the help returns on each page load, as `touchHintSeen` does today | Final |
| `persist()` refused, or the API missing | Nothing changes on screen (B2) | Final |
| Permission prompt (B2, if a browser shows one) | Only after a finished game, never mid-play | Final; check MDN |
| Loading | The existing "Loading..." screen; files load in parallel (B3) | Final |
| A data file fails | The existing data error names the file, unchanged | Final |
| Kinds whose why repeats the result | The why is left off the phone line and kept everywhere else (A1) | Final |
| No clear spot for a tag | The tag sits above its spot, as today; the art test reports the case (A4) | Final |

## Model output

- A1 removes an echo, never a factor. The why stays wherever it showed before (sheet, log, Details, live region). It leaves the phone line only for kinds whose template names nothing but the result.
- A3 and A6 change which frame the field shows, never what happened. If the field and the text disagree, the text wins and it's a bug (phone spec, Model output).
- C2, if approved:
  - The tag is the caller's habit, not a prediction, and its description says so.
  - When two choices tie, there's no tag.
  - If the tagged call goes badly, the tag was never a promise, and the why line still names the engine's factors.
  - The player overrides it by picking any other tile.

## Accessibility baseline

- Targets, contrast, focus, reduced motion and the 125% label cap are unchanged from the phone spec.
- A2 changes only where a line breaks; the text screen readers read is identical.
- A7 changes only what is drawn. A keyboard user on a coarse-pointer device gets the hints back on the first key press.
- B1's help stays `aria-hidden`, as today, and the gesture stays in Controls.
- A4 makes the board easier to read: a tag never hides a mark.
- C2's tag text, if approved, goes in the tile's accessible description, so it is never carried by look alone.

## 3. Build order

I didn't read the m2-phone-layout worktree. I assume its uncommitted chunk 4 touches app.ts, phone.ts, layout.ts (replay uses `followCamera`), animator.ts, scrub.ts, scrubbar.ts and styles.css. The lead checks `git status` there before sequencing.

| Item | Files it touches | Collides with chunk 4? |
|---|---|---|
| A1a | ui/app.ts (`showPending`, 1197-1218) | Yes |
| A1b | ui/text.ts (a pure `whyRepeatsResult(ev)`); ui/app.ts (phone Last play line near 2771, the fit heights) | text.ts no; app.ts yes |
| A2 | ui/app.ts (`teamChips`, 4972); styles.css | Yes |
| A3 | ui/layout.ts (`cameraAt`, `followCamera`, `boardCamera`); ui/phone.ts (the callers) | Yes, and hard: replay shares `followCamera` |
| A4 | ui/field.ts (`downTagBox`, the label loop); ui/timeline.ts only if the Flag's spot needs a side | No |
| A5 | ui/phone.ts (`shortFit` inputs); ui/app.ts (the short sheet measure) | Yes |
| A6 | ui/app.ts (the state 1 frame choice) | Yes |
| A7 | ui/input.ts (a pure `initialInputMode`); ui/app.ts:469 (one line) | app.ts, one line |
| A8 | docs/specs/m2-phone-layout.md (Decision 5) | No |
| B1 | ui/phone.ts (`PHONE.helpRetirePicks`); ui/storage.ts; ui/app.ts (`noteLine` 2798, the pick path) | Yes |
| B2 | ui/storage.ts; ui/app.ts (after a save) | app.ts, small |
| B3 | engine/data.ts | No |

Each chunk ships alone, passes the tests, and gets an art-director look at 320x480, 375x812, 390x660, 750x360 and 844x390, at 100% and 200% text.

1. **P1, now, no collision.** A4; A7's pure function; A8; B3; B2's storage.ts part. Needs phone chunks 1 to 3, which are built.
2. **P2, after chunk 4 merges into m2/phone-layout and that into this branch.** A1, A2, A6, A7's app.ts line, B1, B2's call. Needs chunk 2 (the Last play line, the note line) and chunk 3 (short).
3. **P3, after chunk 4 merges and art-director rules on O1.** A3 and A5. A3 lands with chunk 4's replay tests in place, because replay shares the camera (PS7, PH23).
4. **P4, Joseph's answers.** Each C item gets its own spec or chunk. C4 can ride with phone chunk 7 (install).

## 4. Acceptance criteria

Pure and jsdom tests (test-writer) unless marked manual. Sizes, after insets, are examples, not device measurements: upright 320x480, 375x812 and 390x660; sideways 750x360 and 844x390. Text at 100% and 200%. Every PP holds at every size and both text scales unless it names otherwise. PH1 to PH34 keep passing.

- **PP1 Said once.** On the phone Last play line, the flag or result sentence shows once with no why for each of these:
  - a pre-snap foul on its penalty prompt, and again after it is accepted or declined;
  - a kickoff (touchback and return), an onside kick, an extra point, a field goal, a kneel and a spike.

  The why still shows in the Last play sheet, the game log and the live region. A run, a pass, a punt, a standout and a reversed ruling keep their why on the line. For a no-play, `showPending`'s result equals `playResultRefs`'s. Uses seeded events.
- **PP2 Chips keep their punctuation.** At 320 and 375 wide, in every Last play line and card, no line ends with "(" or starts with ")", "'s", ".", "," or ":". The plain text is unchanged (golden).
- **PP3 Grass fills the window.** In stacked and short modes, with a line of scrimmage at every 5 yards from OWN 1 to OPP 1, checked on the board, at the snap, on every 50 ms frame of a play, and in replay:
  - the window shows no stage past either end's outer edge;
  - the line of scrimmage stays inside the window (PH7);
  - in short mode, the board's camera equals the play's camera at the set (R12).

  Desktop cameras are unchanged (PH2 goldens).
- **PP4 Tags never hide marks.** An art test at s 5.75 and 7.05, with label text at 100% and 125%, covering every formation, package and kick unit (goal-line fronts included), a pre-snap foul, a fumble and an incompletion:
  - whenever any candidate spot is clear, the down tag's box and every play tag's box miss every mark's footprint, ring and pip included; otherwise the test reports the case;
  - tags stay inside the field;
  - the down tag still clears the yard numbers (PH5).
- **PP5 Short sheets fit before they scroll.** At 750x360 and 844x390, on Play type at 1st and 10 (Kick, Same call and Earlier call off), Formation, Pass and a defense package screen:
  - whenever `shortFit` returns a step under 4, the sheet's `scrollHeight` is at most its `clientHeight`;
  - the measured `sheet(note, compact)` equals the drawn height within 1 px.
- **PP6 After a no-play, the field shows now.** In stacked and short modes, after a pre-snap foul is accepted or declined, the state 1 frame has the new line of scrimmage and line to gain and no Flag. Replay still plays the no-play. Desktop's state 1 frame is unchanged.
- **PP7 Touch from the first frame.** With `(pointer: coarse)` and `(hover: none)` matching at load, the first screen shows no key hint, no legend key and no resting highlight. A non-modifier key press brings them back (PH15). With a fine pointer at load, the hints show, as today.
- **PP8 Help retires.** In touch mode, the help shows until the first hold or the tenth touch pick, whichever comes first, and never again in this browser. It never leaves while a menu is up: the note line's height changes only when a menu opens (PH10). With storage blocked, it returns on each page load.
- **PP9 Ask to keep the save.** After the first successful save, `storage.persist()` is called at most once per page life, and only when `persisted()` is false. It is never called mid-play where a prompt could show. A refusal or a missing API changes nothing on screen (jsdom with stubs).
- **PP10 Parallel load.** With a stubbed fetch, every data file is requested before the first response resolves. `dataHash`, the franchise hash and every data check equal the serial build's (golden). Manual: cold first-load time on Joseph's phone, throttled, before and after, is recorded in docs/PERF.md.
- **PP11 Doc.** The phone spec's Decision 5 gives 4 taps for a new run or pass.
- **PP12 Playtest (manual, playtester, folded into PH33).** Record:
  - taps per offensive call and seconds per call, from PlayLog;
  - the answers to U1, U2 and U3;
  - whether the help retired before he found the hold (P2);
  - that at 375 wide, a play from inside the opponent's 30 shows grass to the top of the window.

## Open questions (not Joseph's)

- **O1 (art-director).** A3's camera stop at the field's ends: the rule, and whether desktop gets it too (at 50 yards it starts inside about the opponent's 23).
- **O2 (lead, art-director).** After an accepted post-snap penalty, the whistle frame also shows the old lines. Keep it, because the play is worth seeing, or draw the new line of scrimmage and line to gain on it?
- **O3 (art-director).** A4's search order, and how it looks on desktop.
- **O4 (lead).** Should A1b's omission also apply to the desktop compact card and to the live region, where screen-reader users hear the echo too?
