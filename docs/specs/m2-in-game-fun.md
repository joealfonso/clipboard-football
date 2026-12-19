# M2: the in-game fun pass

Status: draft for Joseph, 2026-12-13. Owner: Joseph. Author: designer. Branch: ace/in-game-fun (cut from origin/m2/playable at 0b125bd). Docs only. Nothing in this file is built. C5 (the short last-play result) and the nameless standout plate in C1 were added 2026-12-13 from Joseph's ask that day.

Source: Joseph asked to "improve the visuals and make them more fun". The main menu half shipped as the clipboard (PR 29, docs/specs/m2-clipboard-menu.md). This file covers the other half: the game screen, where you call plays and watch them run. The lead's examples (celebrations, big hits) are examples, not the brief.

How to read it: the Survey and "Where it feels flat" say what exists today, with file:line at 0b125bd. The Menu ranks ten ideas. The Chunk specifies the four I recommend building first. Decisions for Joseph and the proposed DESIGN.md text come at the end. "Final" means decided here; "Open" means it waits on Joseph, art-director or a measurement.

## Problem

The play itself is drawn with care: 22 players who move by their own ratings, routes that draw on behind their runners, a carrier trail. What happens around the play is thin.

- A game has about 127 scrimmage snaps (docs/GAME_REPORT.md:48). The only plays that get a graphic are scores, turnovers, first downs and gains of 20 yards or more.
- Every one of those graphics but the turnover is about the offense. The defense's wins, like a sack or a third-down stop, get nothing on the field.
- The engine's most personal event is the standout play, where an elite player makes a play because of his rating. Today it's the smallest text on the field, drawn where the player lined up, not where he made the play.
- Every touchdown banner is the same graphic. A go-ahead score at 0:42 looks like one that makes it 35 to 7.

## User

There is no docs/research/personas/ folder, so I have no persona to cite. The working user is the same as in every M2 spec: Joseph and players like him. They know football. They play keys-first on a laptop, and with one thumb on an Android phone held upright or sideways. They watch most plays at 1x or 2x.

Assumptions that carry decisions:

- **F-A1.** A graphic that shows on most plays is wallpaper by the 200th play. This drives the trigger rules: nothing in the chunk fires on most plays. The most frequent item, the stop chip, fires less often than the FIRST DOWN chip already does, because a drive has at most one third-down stop and usually several first downs. Test: FUN20 counts every chunk item per game over 100 headless games before sign-off.
- **F-A2.** Players want to see their players' ratings matter (memory: player ratings and franchise wishes; prioritize fun). This drives the standout plate. Test: after a half of the playtest, ask Joseph to name one of his own players he saw make a play, without opening Details. (Joseph 2026-12-13: the plate no longer names the player, C1. The test becomes: ask him which rating made a standout he saw, without opening Details.)
- **F-A3.** At the whistle the eye is already on the ball (phone spec R15, result tag spec decision 3). This drives where the stop chip and the plate go. Test: in the playtest, ask whether he noticed the stop chip without being told about it.

## Survey: what happens today

| Event | What you see | Where |
|---|---|---|
| Call to snap | The board grows into the play field over `dur.snap`, 320 ms. Huddles break over up to 450 ms (up to 600 with a run-off), then a 300 ms set, then the snap. The down tag fades. | app.ts:5921 to 5966; motion.json:27; timeline.ts:1026 to 1028 |
| Live play | 1.8 to 14 s at 1x. Reactions follow ratings. Carrier trail. The ball grows with height in flight and is a fixed 5 by 7 px at rest. Event words show as 14 px tags at their spots (Incomplete, Interception, Fumble, Touchback, Fair catch, Good, No good). Nothing marks a catch or a contact. The camera is a hard clamp. | motion.json:26; docs/specs/m2-player-reactions.md; field.ts:848 to 852, 931 to 940, 1104 to 1114; timeline.ts:1693, 1885, 1919 to 1921, 4056 |
| Whistle | The holder gets the carrier ring with its glow. The hold is 400 ms, or 800 ms on a score or a standout. | field.ts:853 to 869; templates.json:8 to 9; timeline.ts:4958 to 4960 |
| Touchdown | TOUCHDOWN banner in the scorer's fill: a wipe, a slam, and the score in the sub line. Minimum hold 1800 ms. The bug's score rolls and its box tints on the sub line's frame. | moments.ts:68 to 71; field.ts:1022 to 1089; motion.json:89; animator.ts:451 to 452; styles.css:570 to 596 |
| Field goal, safety, two-point try | Banners. The field goal's sub line is "47 yds. Outriders 10, Cranes 7". Holds of 1400, 1400 and 1200 ms. Missed kicks and extra points get a Good or No good tag. | moments.ts:72, 95 to 99; timeline.ts:1885 |
| Turnover | INTERCEPTION, FUMBLE, TURNOVER ON DOWNS or TURNOVER banner in the fill of the team that gains the ball, sub line "Cranes ball at OPP 41", 1400 ms. The possession glyph slides and the field crossfades over 200 ms. | moments.ts:74 to 94; styles.css:598 |
| Gain of 20+ yards with no score | A "+34" chip that counts up over 500 ms, held 900 ms. | moments.ts:112 to 114, 225 to 229; field.ts:971 to 1020; motion.json:94 |
| First down | A FIRST DOWN chip beside the ball, and one signal flash on the bug's down segment, 900 ms. | field.ts:985; app.ts:4064; styles.css:628 to 660 |
| Sack | The whistle, then the next screen's text. No chip, no tag. A strip sack gets only the "Fumble" tag. | timeline.ts:2001, 2025 |
| Big hit | The engine has no "hit". It names the sacker, the fumble forcer and the tackler. | packages/shared/src/play.ts:149 to 158 |
| Standout play | Turned on in the playable game. Five kinds: breakaway run, big catch, sack, pick, long kick. 2.38 a game. What you see: a 14 px "Standout" tag at the player's **lineup** spot, the carrier ring on him, the 800 ms score hold, and the why headline. The end screen lists standout plays as sentences. | playSettings.ts:9; data/engine/standouts.json:7 to 80; docs/DECISIONS.md:1583; timeline.ts:869 to 871, 4951, 4958, 4963; engine/headline.ts:8 to 9; app.ts:9957 to 9963 |
| Quarter end | The bug says END 1ST. The line score wipes into the situation line. | app.ts:4074 to 4077, 9685 to 9703 |
| Two-minute warning | The clock turns signal and the "Under 2:00" tag slides in. | app.ts:4102; styles.css:475 to 490 |
| Halftime | An overlay with the face-off band. Scores count up over 600 ms, then the box and the top three players. | app.ts:4078 to 4082, 4201 to 4236, 9918 to 9933 |
| Game end | The same band with FINAL. Then "You win." as a plain paragraph, the top players and the standout plays. | app.ts:9950 to 9966 |
| Game start | The matchup intro, 2.4 s, skippable. | intro.ts:31; app.ts:4128 |
| Sound, haptics | None. There is no audio code or audio file (docs/specs/m3-visual-and-feel-pass.md:152, which I confirmed by search). DESIGN.md says "Haptics: none". | |

Specified but not built at 0b125bd:

- The elite pip and the matchup strip (DESIGN.md). I found no code for either.
- The result tag (docs/specs/m2-result-label-and-replay.md, with Joseph's decisions of 2026-12-08). STATUS.md says its build landed with PR 14, but I found no result tag code in packages/app/src. I searched for `resultTag`, "for a loss of" and "yard gain". The lead should confirm which branch has it. This chunk is written to work with the tag and without it.
- The visual pass's catch and contact rings, eased camera, bigger ball and gain tag (docs/specs/m3-visual-and-feel-pass.md B2 to B4, D1, D3).

## Where it feels flat

1. **The defense never wins on screen.** Every moment is the offense's except a turnover, and turnovers happen 1.27 times per team per game (GAME_REPORT.md:53). You spend about half the game on defense. A sack (2.43 per team per game, GAME_REPORT.md:56) or a third-down stop looks like any other tackle.
2. **The star moment is the smallest thing on the field.** A standout is the one event that says "your 94-speed back did that". On a breakaway its tag sits back at the line of scrimmage, 30 or more yards from the player it names, because it is anchored to his lineup spot (timeline.ts:4951).
3. **Score banners don't know the game.** The sub line is always the score. Graphics get repetitive when they are the same every time, and the game state already supplies the variety.
4. **Contact has no weight.** The ball arrives and a mark stops. The only sign that a sack happened is the next screen.
5. **The ending is a sentence.** "You win." is body text under the band (app.ts:9956).
6. **Scores freeze the players.** For the whole 1.8 s touchdown banner the scorer and his teammates stand still.
7. **Calls and results come apart.** The why is moving off the game screen (result tag spec, decision 1). Nothing on the field says your call had anything to do with what happened.
8. **There is no sound at all.**

## The menu, ranked

Ranked by fun per unit of build, with time added as the tiebreak. "Time" is wall time added per play at 1x. Sizes: S is about a day for engineer and tests, M a few days, L a week or more. These are my estimates.

**1. Standout plate.** `moment.standout`, replacing the "Standout" word tag.
- What you see: at the whistle, a small name plate in the player's team color beside his mark, where the play ended: "#22 D. OKAFOR", with a strip under it reading "Standout: speed 94".
- Why it's fun: it is the one graphic that names your player and the rating that made the play. A star you drafted shows up by name.
- (Joseph 2026-12-13) No name and no jersey number: the plate reads "STANDOUT" over "Speed 94". The rating is the payoff now. See C1.
- On the 200th play: it fires 2.38 times a game, so it stays an event. If you have one elite back, you may see his plate twice a game, every game. That is the payoff of having him.
- Phone: about 170 px wide at 390 (estimate). It slides at the sideline.
- Time: 0.
- Size: S to M.
- Extends: timeline.ts:4951, the field.ts labels pass, bannerBox.

**2. Third-down stop chip.** `moment.stop`, `fx.stop`.
- What you see: "3RD DOWN STOP" beside the ball at the whistle, in the defense's team color. It mirrors FIRST DOWN.
- Why it's fun: it gives the defense its own first down, and it sets up the 4th-down choice, one of the best decisions in the game.
- On the 200th play: about 12 to 15 a game by estimate, not measured (FUN20). That is fewer than first downs. It's a 180 ms pop inside the existing hold.
- Phone: the same footprint as FIRST DOWN.
- Time: 0.
- Size: S.
- Extends: moments.ts `playMoment`, field.ts `drawChips`.

**3. Hit ring.** `fx.hit`, on sacks, strips and tackles for loss.
- What you see: one white ring bursts from the point of contact when the engine's named defender takes the carrier down behind the line or knocks the ball loose.
- Why it's fun: it's the big hit the engine actually decided, a visible thud.
- On the 200th play: about 4.9 sacks a game, plus strips and tackles for loss (count is a gap, FUN20). It lasts 260 ms inside the live play, and nothing waits on it.
- Phone: radius up to 31 px.
- Time: 0.
- Size: S.
- Extends: timeline.ts anchors (sackT, the fumble label times), field.ts `drawFrame`, m3 B4's ring.

**4. Stakes on score banners.**
- What you see: "Outriders 13, Cranes 7. Takes the lead, 0:42 left."
- Why it's fun: no two score banners read the same, and a comeback narrates itself.
- On the 200th play: about 8 score banners a game, by estimate from about 22 points a team. The words vary with the score. "Leads by 21" in a blowout is the line most likely to repeat (Decision 3).
- Phone: the strip takes two lines.
- Time: 0.
- Size: S.
- Extends: moments.ts `bannerOf`, field.ts `drawBanner`.

**5. The final verdict as a moment.**
- What you see: the end screen's "You win." becomes the winner's team block, "CRANES WIN", wiping in after the score count-up. A "Game-winning score" line shows when a lead change held to the final whistle, a fact from the score history.
- Why it's fun: a 30 to 60 minute game gets its payoff.
- On the 200th play: once a game.
- Phone: inside the face-off sheet.
- Time: 0, because the end screen waits on you.
- Size: S.
- Extends: app.ts:9950 to 9966, faceoff.ts.

**6. Teammates converge on a touchdown.**
- What you see: during the banner's 1800 ms hold, the two or three nearest teammates jog to the scorer in the end zone. The marks move with no bounce.
- Why it's fun: the field celebrates where the eye already is. The banner sits in the other half of the field.
- On the 200th play: about 5 a game, inside a hold that already exists.
- Phone: the same canvas.
- Time: 0.
- Size: L. It adds post-whistle keys to timeline.ts and touches the settle, scrub and motion checks.
- Extends: timeline.ts, motion.ts.

**7. A camera that eases and frames the end zone.**
- What you see: the pan eases, and a touchdown's last frame shows the whole end zone with its name.
- Why it's fun: scoring finally looks like scoring.
- On the 200th play: you don't notice it, which is the point.
- Phone: helps most there.
- Time: 0.
- Size: M.
- Extends: docs/specs/m3-visual-and-feel-pass.md B2 is already specified. It is waiting on Joseph's yes to three new camera keys, which is a schema change.

**8. Call verdict marker.**
- What you see: a small "Your call" or "They read it" chip when the engine's why says the matchup moved the odds of what happened.
- Why it's fun: in a coach game, it's the proof that calls matter.
- On the 200th play: frequent. It needs a cap and a designed "good for whom" table per outcome class.
- Phone: a chip.
- Time: 0.
- Size: M.
- Extends: the trace's "matchup" factor (sim/src/engine/resolve.ts:501, why.ts:88 to 93). It waits on how the why surfaces once the result tag ships.

**9. Highlights at the final whistle.**
- What you see: a "Watch highlights" row on the end screen that replays the game's scores and standouts back to back, started by you.
- Why it's fun: you relive your game.
- On the 200th play: opt-in, once a game.
- Phone: replay mode.
- Time: 0 per play.
- Size: L. It needs every play's replay input rebuildable from the record, which is to check.
- Extends: scrub.ts, replay mode.

**10. Sound.** An option for Joseph, not specified here.
- What you hear: the whistle, the thud, the snap. That's docs/specs/m3-visual-and-feel-pass.md E1: eight recorded one-shots.
- Why it's fun: sound does more for feel per unit of work than anything you can see.
- On the 200th play: it needs a Sound setting row, and Settings is full at seven choices.
- Time: 0.
- Size: M to L, plus an asset intake.

## The recommended first chunk: items 1 to 4

Why these four:

- Each fires from fields the engine already commits.
- None adds a hold or a decision.
- Each is S, or S to M.
- Together they fix the three flattest spots: the defense, the star player, and sameness.

Item 5 is the next cheapest, but it sits off the play screen. Items 6 and 7 are the biggest fun for watching, but each touches the timeline or camera tests. They are chunk 2 candidates (Decision 5).

**Time added per play: 0 ms at 1x, 2x and Skip.** No hold changes. Space and Skip behave as they do today. No new data key, so no schema change.

## What the viewer reads first, at the whistle

1. A moment banner, when there is one (a score or a turnover). It is unchanged and stays the loudest thing. Its sub strip now carries the stakes.
2. The ball and the chip beside it: FIRST DOWN or 3RD DOWN STOP (never both), and the "+N" chip on a big play. If the result tag ships, the tag comes first and the chips stack under it (result tag spec, decision 3).
3. The standout plate, beside the player it names. (art-director 2026-12-13: it reads after the chip, not before. The chip at the ball is the game state the next call depends on, and the eye is already there (F-A3). The plate arrives a beat later, after the chip's pop or the banner's strip, and stays on the resting board after the chips are gone. When the player is at the ball, the chip keeps its spot and the plate goes around it, by the placement order in C1.)
4. The bug: the score rolls and the down swaps, as they do today.

The hit ring comes before all of these, during the live play, at the contact. On a strip it is gone before the whistle. On a sack it is gone as the whistle hold starts. It never competes with the four above.

## Chunk spec

### C1. The standout plate (`moment.standout`)

```
            +------------+
            | STANDOUT   |   team block: the player's team fill, text in the slot's outline color
            +------------+
            | Speed 94   |   strip: color.bannerStrip, chalk
            +------------+
     (O)  <- his mark where the play ended, with the carrier ring as today
```

(Joseph 2026-12-13, replacing "#22 D. OKAFOR" over "Standout: speed 94": "not player names or anything yet. everything is fake so names don't matter". The plate carries no name and no jersey number. Which player it is, is said by where it sits, beside his mark, and by his card one tap away.)

- **Trigger.** The play event's standout, read as the timeline reads it: `event.standout`, falling back to the detail hook (timeline.ts:845). It exists only when the play stands after penalties (sim/src/loop/play.ts:98 to 99). There is no plate when the standout's player has no mark in the drawing.
- **Words.** (Joseph 2026-12-13, replacing `#{number} {name}` over `Standout: {ratingLabel} {value}`.)
  - Block: "STANDOUT", display caps. It is a moment word, in the family of TOUCHDOWN and FIRST DOWN, and it is the same every time, so the plate is learned on its first showing.
  - Strip: `{ratingLabel, sentence case} {value}`, for example "Speed 94". The strip drops the old "Standout: " prefix because the block now says it.
  - Why the word goes in the block and the rating in the strip: it is the banner's construction (the word in the team block, the detail in the strip), which the player already reads. The rating is the part that changes from play to play, so it sits where sub lines sit.
  - The rating comes from the shared `Standout` type (packages/shared/src/play.ts:174 to 185), the field Details already prints (details.ts:76 to 81). The app's local `Standout` (engine/types.ts:57) has no `ratingLabel`, so read the event's.
  - No `ratingLabel`: the block alone, with no strip. Nothing is guessed. `name` and `number` are no longer read for the plate.
  - Rejected: "SPEED 94" in the block and "Standout" in the strip. That's louder on the fact, but a bare rating in a team block beside a mark reads as a label on the player, not as an event. Also rejected: the jersey number alone ("#22"). Joseph said "or anything", and the mark beside the plate already identifies the player.
- **Anchor.** The standout's mark at the timeline's `total`, where he ended, not his lineup spot. The "Standout" word tag (timeline.ts:4951) is removed.
- **Placement.** Final. Use the result tag spec's candidate search (decision 3): right, left, above, below, then the same four up to three steps further out, with its slide, valid and clear rules, anchored on the mark instead of the ball.
  - Keep clear of: every mark with its ring, every label, the ball, the flag square, the chips, and the banner's box while a banner is up. (art-director 2026-12-13: 8 px from the chips and the banner's box, 2 px from everything else. Two blocks of one fill 2 px apart read as one block, for example a sacker's plate beside the defense's stop chip.)
  - Write it as one pure function in a new module, `plate.ts` `placePlate`, so the result tag build reuses it.
  - With nothing valid, the plate isn't drawn on that frame, and the why still names him.
  - Order when several things share the space: (art-director 2026-12-13, replacing "the plate is placed first") the banner, then the result tag if built, then the chips (in their built spot, or under the tag), then the plate. None of the others moves for the plate. The old order asked the plate to keep clear of chips that weren't placed yet. On the resting board the chips are gone, so the plate gets its full search there.
- **With a banner.** The plate shows alongside a banner, as the Standout tag does today. A banner never suppresses it, because it is about a player. The banner keeps clear of the standout's mark: `bannerBox` already takes a list of ys to avoid (moments.ts:181 to 197), and the standout's final y joins the holder's and the tackler's. This matters for a long-kick standout, where the kicker stands about 50 yards from the ball.
- **Look.** Accepted as proposed (art-director 2026-12-13). It is a broadcast name super, in the construction the player already reads from the banner.
  - Team block: the player's team fill (`ink[mark.side].fill`), the tier's inset ring, `radius.sm` top corners, padding 6 px top and bottom and 10 px at the sides. Text in display 700 22 px caps, letter-spacing 0.02em, in the slot's outline color.
  - Strip: `color.bannerStrip`, `radius.sm` bottom corners, padding 4 px top and bottom and 10 px at the sides. Text in Inter 600 15 px, `color.chalk`, sentence case.
  - Both parts are as wide as the wider one, with `shadow.toast` under the whole plate.
  - It is a moment banner in miniature, so it borrows a construction the player already reads.
- **Size.** Times `min(textScale, 1.25)` on every layout, the bug's cap, because the full sentence is one step away in the why. (Joseph 2026-12-13) The block is one word, so it never wraps. The wrap after the number and `PLATE.wrapShare` go. It is never cut.
- **Motion.**
  - In: a wipe from the left over `dur.wipe` (220 ms), `ease.out`, in wall-clock time from the whistle. On a play shown while a penalty or challenge was pending, it starts from the commit instead, through `replayMoment`.
  - Start (art-director 2026-12-13): the wipe waits until everything else the whistle brings has arrived. That is at the whistle (or the commit) when nothing else comes, `dur.base` (180 ms) later when a chip pops, and `BANNER_T.subAt` plus `dur.base` (500 ms) later with a banner. Why: a touchdown banner and a scorer's plate are often the same fill, and two team blocks wiping in from the left on one frame have no read order. Holds are unchanged. At 2x the standout hold is 400 ms, so a plate after a chip finishes on its last frame and stays on the resting board.
  - Out: none. It hides in one frame with the frame it labels.
  - Skip and reduced motion: drawn complete at the whistle.
- **Lifetime.** It shows on the play screen's hold and on the resting board's whistle frame. That means the calling screen's first screen on desktop, and the one canvas on phones. It hides when the result tag spec's decision 4 hides the tag: on a preview, at the next set, on scrubbed or replayed frames before `liveEnd`, across halftime and into overtime. A replay's whistle frame shows it.
- **Hold.** Unchanged. A standout already holds 800 ms (timeline.ts:4958), and the resting board keeps the plate on screen while you call.
- **A tap or click on the plate opens the player's card,** exactly as a tap on his mark does: same handler, same pause. It adds no choice to the seven, because it is the mark's own target. (Joseph 2026-12-13) The reason changes, the rule doesn't: the card is now where his name lives, so the plate is how you ask "who was that?". A plate that ignored a tap would also be a dead target right next to the mark the finger is going for.
- **Phones.** (Joseph 2026-12-13, widths redone for the nameless plate. All estimates, measured in FUN21.)
  - 390x844 upright: the field is 390 px wide, at about 7.05 px per yard, with marks at the 14 px floor. The plate is about 110 px wide at 100% text: "STANDOUT" at about 11 px per display caps character is 88 px, plus 20 px of padding. The old named plate was about 170 px. It fits either side of a mark across most of the field and slides at a sideline.
  - 844x390 sideways: the field column is about 430 px wide, and the same rules apply.
  - At 125% text and up the plate is about 135 px wide (estimate).
  - The narrower plate clears a pile more often, which was C1's clutter risk (fun check).

Fun check: it turns the engine's rarest personal event into the most readable thing near the ball, about twice a game. It also makes F-A2 testable. (Joseph 2026-12-13) With no name, the payoff is the rating. "Speed 94" is the number the player drafts for and will train, so this is the graphic that says his roster choices mattered. If it becomes annoying, the cause will be clutter at a pile, not frequency. The placement search and the wrap are the guards, and FUN21's screenshots check them.

### C2. The third-down stop chip (`moment.stop`, `fx.stop`)

- **Trigger.** Pure: `playMoment` gains `stop: boolean`. It is true when all of these hold:
  - `before.phase === "scrimmage"` and `before.down === 3`.
  - `play.kind` is run, pass, sack or scramble. Never a kneel or a spike: running out the clock is not a stop.
  - The play stood (`playStood`, the rule FIRST DOWN uses, topbar.ts).
  - No score (`after.score` equals `before.score`) and no banner. A turnover keeps its banner.
  - `after.phase === "scrimmage"`, `after.possession === before.possession` and `after.down === 4`.

  So a penalty that replays the down, a 3rd down that ends the half, and a conversion all fire nothing. A failed 4th down keeps its TURNOVER ON DOWNS banner.
- **Look.** Ruled (art-director 2026-12-13). The FIRST DOWN chip's anatomy (field.ts:969 to 1020): `type.chip` display 700 28 px, 12 px padding and `shadow.toast`, popping in from 0.92 to 1 scale with a fade over `dur.base`, `ease.out`. Four things change:
  - The fill is the defense's flat team fill.
  - The text is the slot's outline color.
  - The edge is the tier's 1 px inset ring, in place of the 1.5 px `outlineDark` outline.
  - (art-director 2026-12-13) The shape is a team block with `radius.sm` corners, not a pill. Slot 0's orange is a light-tier fill with dark text, as FIRST DOWN is dark text on gold, and under deuteranopia the two warm fills converge. As a pill, only the hue and the words (which share "DOWN") would tell the two chips apart. The pill stays FIRST DOWN's and the big play's shape, and the block is a team's.
- **Fit** (art-director 2026-12-13). A chip never leaves the column. By my estimate "3RD DOWN STOP" is 189 to 209 px wide at 100% text. Beside a ball at midfield on a 390 px phone there are about 180 px on either side, about 200 on a hash, and less at 125%. Today's rule (field.ts:993) would push it past the left edge. When neither side has room, its words break at the space nearest the middle onto two lines, "3RD DOWN" over "STOP", with the same padding. A one-word chip never breaks. If Joseph picks shorter words ("4TH DOWN", "STOP"), this rarely fires.

  Why team color and not signal: signal is the line to gain and the offense's progress (Principle 4). A stop is the defense's win, and color says which team (Principle 5).
- **Where.** FIRST DOWN's spot (field.ts:986 to 993), or under the result tag in the tag's stacked form when the tag is built, as FIRST DOWN does. A 3rd and 25 can produce a 22-yard gain that is both a big play and a stop. In that case it stacks under the "+N" chip, as FIRST DOWN does today.
- **Bug.** No flash. The down swapping to 4TH already moves.
- **Hold.** None. It fits the normal 400 ms hold, as FIRST DOWN does, and like FIRST DOWN it is a play-screen moment, not drawn on the resting board.
- **Ink.** `momentOf` (app.ts:4276 to 4280) passes the defense's ink when `stop` is true.
- **Phones.** "3RD DOWN STOP" is 13 characters against FIRST DOWN's 10, about 185 px plus padding at 100% (estimate). Same placement rule as FIRST DOWN, plus the two-line fit above (art-director 2026-12-13). Text size: FIRST DOWN's built rule.

Fun check: the defense gets a beat on the plays it actually wins, and the offense gets the cue for the 4th-down decision. On the 200th play it costs a 180 ms pop inside a hold that already exists. If FUN20 shows it on more than 1 in 8 scrimmage plays, it goes back to Joseph.

### C3. Stakes on score banners

- **Rule.** Pure: `stakesOf(ev, banner, rules)` in moments.ts, for the touchdown, field goal, safety and two-point banners. S is the banner's team. d0 is `before.score[S] - before.score[other]`, and d1 is the same after the play.

| Case, first match | Words |
|---|---|
| `after.phase === "final"` and d1 > 0 | Wins it |
| d0 <= 0 and d1 > 0 | Takes the lead |
| d0 < 0 and d1 = 0 | Ties it |
| d0 < 0 and d1 < 0 | Within {-d1} ("Within 3") |
| d0 > 0 | Leads by {d1} |

- **Clock clause.** When `after.period >= regulationPeriods`, the phase is not final and `after.clock <= 120`, add ", {m:ss} left" from the after snapshot. Overtime counts.
  - (lead 2026-12-13) Not at 0:00. A score as the clock runs out leaves `after` in the try with the clock at 0:00, and ", 0:00 left" says nothing. The clause needs `0 < after.clock <= 120`.
- **Sub line.** `{score}. {Stakes}.`, for example "Outriders 13, Cranes 7. Takes the lead, 0:42 left." The field goal's is "47 yds. Outriders 10, Cranes 7. Takes the lead." Turnover banners are unchanged, byte for byte.
- **Fit.** One line when it fits the strip, less 24 px of padding, at `type.momentSub`. Otherwise two centered lines, the score line (with the field goal's yards) and then the stakes, in a strip about 58 px tall instead of 36 (2 × 17 × 1.25 plus 8 px of padding top and bottom, by estimate). `bannerBox` uses the real strip height. The bug still changes on the strip's first frame.
- **Motion.** Nothing new. Both lines ride the strip's existing drop at 320 ms.
- **Phones.** On a narrow banner (a column under 600 px) it usually takes two lines. At 390 the banner is 342 px wide, and "Badgerhounds 24, Kingfishers 21." alone is about 280 px (estimate).

Fun check: the same banner now says something different each time, and the last two minutes announce themselves. "Leads by N" in a blowout is the repetition risk (Decision 3).

### C4. The hit ring (`fx.hit`)

- **Trigger.** From the play as drawn. On a pending play that is the ruling on the field, as for the "Fumble" tag. At most one ring per play: a strip beats a sack, which beats a loss.
  - **Strip:** `participants.fumbleForcer` has a mark. (art-director 2026-12-13, replacing "at the plan's fumble time (the time of the "Fumble" label)") The ring fires when the ball leaves the carrier: the end of his last hold key, which is `tl` at timeline.ts:1210 and 1230 and `sackT` on a strip sack. It is drawn at the ball's spot then. The "Fumble" label comes 300 to 350 ms later at the loose ball's resting spot (timeline.ts:1222, 1255, 2025), where no contact happens.
  - **Sack:** `play.kind === "sack"` and `participants.sacker` has a mark. The ring fires at the plan's `sackT` (timeline.ts:2001), at the ball's spot then.
  - **Loss:** a run or scramble that stood, where `participants.tackler` has a mark and `gainOf(ev) < 0`. (art-director 2026-12-13, replacing "at `liveEnd`") The ring fires at `liveEnd - dur.slow`, at the ball's spot then, so it ends on the whistle frame.
  - (art-director 2026-12-13) A ring never shares a frame with the carrier ring, which appears on the whistle frame. Two concentric white rings on the holder are a double ring (DESIGN.md Banned looks). Every ring ends by `liveEnd`. A sack's does already, since the whistle is `sackT + 300` (timeline.ts:2030).
  - There is no ring on any other tackle, on an incompletion or on a kick (Decision 1).
- **Timeline.** Add `Timeline.hits?: readonly { t: number; at: Pt; by: string; kind: "strip" | "sack" | "loss" }[]`. It is display only, built from anchors the plan already has, and changes no key of any mark or of the ball. It adds no scrub tick: the ticks stay the timeline's event words.
- **Look.** Ruled (art-director 2026-12-13).
  - One ring centered on `at`. Its radius grows from 0.6 × markPx to 2.2 × markPx, its stroke goes from 2 px to 1 px (art-director 2026-12-13, was 3 px), and its alpha from 0.9 to 0, over `dur.slow` (260 ms), `ease.out`, in `color.line`. Why 2 px: below 14 px a yard (every phone), 3 px is the goal line's weight, the heaviest paint on the field, and it would outweigh the 2 px carrier ring, which marks the one player with the ball. The ring is decorative (Accessibility), so no ring on the field is heavier than the carrier ring. Why white: the field's own graphics are white or gold, gold is the line to gain, and dark-tier team fills are under 2:1 on grass.
  - It is drawn after the marks and before the ball and every label.
  - No fill, shadow, glow, ticks, particles or shake.
- **Timing in timeline ms,** so the same t draws the same pixels on the live play, on a scrub and in a replay (scrubber PS8). That is 260 ms of wall time at 1x and 130 ms at 2x.
- Not drawn on Skip or under reduced motion, because the result says it. A replay you start yourself draws it, because it is a field effect, not a moment.
- **Phones.** At the 14 px mark floor its radius reaches 31 px, about 4.4 yards across at 390 wide.

Fun check: the defense's biggest plays land with a thud you can see, and every one is a contact the engine named. About 4.9 sacks a game (GAME_REPORT.md:56), plus strips and tackles for loss, which are a gap to count (FUN20). Gate: if FUN20 puts the ring on more than 1 in 10 scrimmage plays, tackles for loss come out first. It adds no time, because it happens inside the live play.

### C5. Short last-play result (Joseph 2026-12-13)

Source, Joseph's words on a screenshot of the calling screen's Last play card, 2026-12-13: "remove this. we only need a small result. not player names or anything yet. everything is fake so names don't matter".

**Problem.** The card opens the left column with a sentence that carries three team chips: "#11 Z. Castellane to #5 B. Galloway for 9, tackled by #15 U. Summerlin." That's two lines of `type.result` (Inter 600 24 px) with a team block on every name, and it is the loudest thing off the field. Before the next call the player needs one fact from it: how far the ball went, or what went wrong. The players are generated, so their names mean nothing yet. The card also has two forms (full, then compact after the first key), so the board's height jumps under the eye.

**History, so this isn't flipped back by accident.** 2026-11-14: "names don't matter" (the note in text.ts `playText`). 2026-11-15: U2 brought names back, with Joseph's approval. 2026-11-28: he removed the calls and the why from this card. 2026-12-08: he asked for a short label instead of the sentence, in docs/specs/m2-result-label-and-replay.md ("the tag spec"), which has his answers and a wording table but is not built on this branch (Survey). Today he asks for the same thing on the card. The lead records today's ruling in docs/DECISIONS.md.

**User.** As in the chunk. One assumption carries the decision:

- **C5-A1.** On most plays the player needs one fact from the last play, and opens the full sentence only on plays he wants to understand (the tag spec's A2). Test (FUN38): count how often Joseph opens D or the Last play sheet in one half. If it's more than one play in five, the short result is missing a fact. Find which fact before adding text back.

**What the viewer reads first on the calling screen, after C5.**

1. The situation line: the down and distance (display 700 56 px) and the spot. That's the state the next call is made against.
2. The short result, under the "Last play" label. It explains how the down got there.
3. The board, with the standout plate when there is one.
4. The call sheet.

Why this order: a coach's next decision is about the next down. Today the sentence competes with the down for first read. After C5 it sits a clear step under it.

#### Decision 1. The words: the tag spec's table, as one line

The short result is the tag spec's "Tag wording": its line 1 and its note, from `resultTag(ev, ctx)`, built in a new `packages/app/src/ui/resulttag.ts` exactly as that spec's LR1 to LR6 say, with one fix (below). C5 writes it as one line: `{Line 1}.`, or `{Line 1}. {Note}.` The DOM text is sentence case and drawn in caps (Decision 2).

Why: these are Joseph's own forms from 2026-12-08 ("15 yard gain", "sacked for a loss of 7 yards"). When the field tag is built, it says the same words, so the player learns one vocabulary. The table already covers every play shape, number agreement and a 30-character limit. Its rule is mine to keep: every number in it is a number the result line already prints (`gainOf`, `detail.gross`, the field goal distance `100 - kickSpot + endZoneYards`, return yards only when text.ts's spot check holds). It never invents a number.

Rejected: the "Complete, 9 yards." form. It reads fine, but it would be a second vocabulary next to a table Joseph already worded, and it would have to be re-specified for every shape that table covers.

| Outcome | Short result (DOM text; drawn in caps) | Tag spec row, note |
|---|---|---|
| Run, scramble or completed pass, gain | "9 yard gain." "1 yard gain." | 7 |
| Same, no gain or a loss | "No gain." "3 yard loss." | 7 |
| Same, the offense scores | "34 yard touchdown." | 6 |
| Incomplete pass | "Incomplete pass." | 11 |
| Sack | "Sacked for a loss of 7 yards." "Sacked for a loss of 1 yard." "Sacked for no gain." | 10 |
| Sack, fumble lost | "Sacked, fumble lost." | 8 |
| Sack for a safety | "Sacked for a safety." | 9 |
| Run or catch for a safety | "2 yard loss. Safety." | 7, b |
| Interception | "Intercepted." Returned for a score: "Intercepted. Touchdown." | 12, a |
| Fumble lost | "Fumble lost." Returned for a score: "Fumble lost. Touchdown." | 5, a |
| Fumble the offense kept | "4 yard gain. Fumble, offense recovers." | 7, j |
| Turnover on downs | "2 yard gain. Turnover on downs." | 7, d |
| Punt | "45 yard punt, fair catch." "45 yard punt, touchback." "45 yard punt, downed." "45 yard punt, out of bounds." "45 yard punt, 12 yard return." "45 yard punt, returned." (no return yards when the spots disagree) "Blocked punt." "Muffed punt. Kicking team recovers." "Muffed punt. Receivers recover." Returned for a score: "45 yard punt, returned. Touchdown." | 15 to 17, a, f, g |
| Kickoff | "Kickoff, touchback." "Kickoff, fair catch." "Kickoff out of bounds." "Kickoff lands short." "Kickoff returned." (no yards: the engine reports only where the ball died, text.ts U2 O1) Returned for a score: "Kickoff returned. Touchdown." | 18, a, f |
| Onside kick | "Onside kick. Kicking team recovers." "Onside kick. Receivers recover." "Onside kick. Out of bounds." | 19, e, f, g |
| Field goal | "47 yard field goal, good." "47 yard field goal, no good." "47 yard field goal, blocked." | 20 |
| Extra point | "Extra point, good." "Extra point, no good." | 21 |
| Two-point try | "Two-point try, good." "Two-point try, no good." | 22 |
| A flag took the play away (accepted, and the play didn't stand) | "Flag: holding." If the play had reached the end zone: "Flag: holding. Touchdown doesn't count." | 2, c |
| An accepted flag enforced after a play that stood | "9 yard gain. Flag: unnecessary roughness." | 7, the fix below |
| Offsetting fouls | "Offsetting fouls." | 1 |
| Flag declined | "12 yard gain. Flag declined." | 7, h |
| Pre-snap foul, declined (lead 2026-12-13) | "False start, declined." Any declined pre-snap foul takes this form, with no note (was "Flag: false start. Flag declined.") | 3 |
| Kneel | "Kneel-down." | 13 |
| Spike | "Spike, clock stopped." | 14 |
| No play | Pre-snap foul: "Flag: false start." No foul: "No play." | 3, 4 |

- **The fix to the tag table** (C5, for the lead to carry into the tag spec). Row 2 ("Flag: {accepted foul}" replaces line 1) is right only when the play didn't stand. For a foul enforced after the play (`playStood` true, topbar.ts:92, the succeeding-spot fouls), the tag table would drop a gain that counts. So row 2 applies only when `playStood` is false. When the play stood, line 1 is the play's own line, and the note is "Flag: {accepted foul}", ahead of notes d to j.
- **A pending play's score comes from the play (lead 2026-12-13).** A play shown before a penalty prompt, a challenge or a review hasn't committed, so the score hasn't moved. Its touchdown, safety and try facts, who recovered a kick, and a turnover on downs come from the play as run or ruled on the field (where the ball died and who held it, the result line's "reached" rule), never from the score's change or the possession after it. So a penalty prompt on a 60 yard touchdown run reads "60 yard touchdown. Flag: defensive holding.", a review of a touchdown ruled on the field reads "60 yard touchdown.", a punt shown before a prompt reads "45 yard punt, 5 yard return. Flag: holding.", and "Touchdown doesn't count" shows only after a committed play whose foul took the score away. Committed plays read the score's change, as before.
- **First down is never in it,** as on the tag. FIRST DOWN, the bug's flash and the new "1ST & 10" in the situation line already say it.
- **No player name, no jersey number, no team nickname, no chip.** The table never had them. "Kicking team" and "Receivers" are roles, not names.
- **Words are Joseph's to change** at any time, in one function. Final otherwise.

#### Decision 2. Size and weight: display 600 22 px, caps

| | Desktop | Phones (upright and sideways) |
|---|---|---|
| Face | `font.display`, 600, caps by CSS `text-transform: uppercase`, letter-spacing 0.02em, `color.chalk` | the same |
| Size / line height | 22 / 1.1, times the full text scale | the same |
| At 100% / 125% / 150% / 200% text | 22 / 27.5 / 33 / 44 px | the same |
| Width | the left column (the board's width, 529 to 560 px); in one column under 760, the content width | the column less 12 px of padding each side |
| Wrap | at spaces, never cut, never truncated | the same |

- **Why display caps, not Inter.** The yardage is a fact of the game, and DESIGN.md's first voice is display caps for facts, 22 px and up. In Inter at 17 px it would read as one more row beside the call sheet, the sentence voice Joseph is moving away from.
- **Why 22, the smallest display size.** Joseph said "small". 28 would tie with the spot ("OPP 38", `type.plateSpot` 600 28) and outrank it from lower on the screen. 22 sits a clear step under both lines of the situation line, so the order above holds. Barlow Condensed caps at 22 are about the width of Inter at 15, so the common results take one short line.
- **Why 600, not 700.** 700 22 caps is the bug plate's team name. 600 is a step quieter, and on the flat stage it needs no extra weight (`chalk` on `color.bg` is 17.35).
- **Why the full text scale, with no cap.** The caps in DESIGN.md are for fixed-height bands. Above 125% text there is no board on desktop or phones, so nothing competes for the height. A player who set 200% gets 200%.
- **Token.** A new type role on an existing size, proposed as `type.resultShort` for art-director to rule on (the phone strip's spot already uses display 600 22). No new color, radius, shadow, motion or gradient.
- **Motion.** None of its own. It arrives with the Last play block in the existing return stagger and changes in one frame.
- **Rejected: display 700 28 px for line 1 and 600 22 px for the note,** the tag spec's no-board label line (its Decision 10). That's the size of a replacement for the field graphic, not a small result. C5 sets that line's size (open item for the lead below).

Estimated sizes. These are estimates, measured in FUN37 into docs/PERF.md:

| Viewport | Card or line today | After C5 | Longest common result at 100% |
|---|---|---|---|
| 1440x900 desktop | about 176 px on the first screen of a call, then the compact form (tag spec's figure) | about 48 px in every state: the label row with "D Details", then one line | "Sacked for a loss of 7 yards." about 290 px of 560, one line |
| 390x844 upright | about 90 px (tag spec's figure) | about 52 px: the label row, then one line | about 290 px of 366, one line; at 200%, two lines |
| 844x390 sideways | one or two lines under the label, by the R10 form ladder | the label, then one line | about 290 px of about 330 (the side column at 42% of the width, less padding), one line |

On desktop the board gains about 128 px on the first screen of a call and no longer changes height at the first key. On a 390 phone it gains about 38 px, about 5 yards.

#### Decision 3. What leaves the card, and where each thing goes

The calling screen's Last play block becomes: the "Last play" label (`type.label`, `chalkSoft`), with "D Details" at the right end of the same row on desktop, then the short result. That's all.

| Leaves the calling screen | Still on the game screen | One key or tap away | Also in |
|---|---|---|---|
| The full sentence, its names and team chips | The short result | Desktop: D, whose sheet now opens with the full Last play card (the tag spec's Decision 9). Phones: the Last play sheet, unchanged | Game log; the end screen's standout list |
| The "Standout: " prefix | The plate beside the player (C1), when the board shows | The why headline ("Standout: #22 D. Okafor's speed (94) broke it ...", data/engine/why.json), first in D and in the Last play sheet | The full sentence keeps its prefix in D, the sheet and the log; the live region reads the why |
| Event lines: timeout, run-off, two-minute warning, end of quarter, coin toss, review | Timeouts: the bug's bars dim. Run-off: the clock counts it down. Two-minute warning: the Under 2:00 tag. End of quarter: END 1ST and the line score. Coin toss and review: their own Continue screens (`continueText`) | The full card in D and in the sheet | Game log (except run-offs, as today); live region |
| "Before that:" and its "L Game log" hint | Nothing: each auto-advanced play showed on the play screen | The full card in D and in the sheet | Game log |
| The compact form (U1 state 2) | Nothing. There is one form, so the card is the same height in both states | | |
| Phones: the why headline on the Last play line | Nothing (Joseph's 2026-12-08 answer 1 already took the why off the game screen) | The Last play sheet, first under the card | Game log; live region |

- **Live region.** The announcement after a play now starts with the short result, then the next situation ("Your ball, 1st and 10 at OWN 35."), then, as today, the moment words, the calls, the event lines and the why. The full sentence is no longer read. Why: a screen reader user hears it about 150 times a game, and "number 11 Z. Castellane to number 5 B. Galloway for 9, tackled by number 15 U. Summerlin" takes several seconds each time. The why still names the standout and the kickers, and D has the rest. This changes the tag spec's "live region unchanged" line for the result's part only.
- **The phone line's accessible name** becomes "Last play: {short result} Open details." instead of "Last play, open details". Its `aria-label` hid the result from screen readers.
- **Phone fit steps.** Stacked: the steps where the why leaves the line and where the line takes the result's first sentence are gone, because the line has one form. The step where the line hides and the strip's Last play button stands in is unchanged, and the order of the other steps is unchanged. Short (sideways): R10's form ladder becomes one form, then the button.
- **Desktop, one column (under 760 px).** The block keeps a fixed minimum height of the label row plus two short-result lines at the current text scale (was four lines of `type.result`), so the rows under it don't move when a result wraps. A result that needs a third line (a long penalty name at 200%) grows the block. That's rare, and words are never cut.
- **Seven choices.** Nothing is added. The "L Game log" hint leaves the card, and L still works from the legend.

#### Decision 4. Details, the Last play sheet and the game log keep names

They keep them, and plainly so.

- Joseph's words were about this card, the one he was looking at. "Yet" says names will matter later, when franchise players persist across seasons (M4).
- The deeper views are opened on purpose, to ask who did what. There, a name is the answer.
- The why headlines name players from the engine's own templates (data/engine/why.json). Changing them is a data change that his ask didn't make.
- The team chips stay on the full card, only inside those sheets. Their job (which side each name is on) only exists where names are. On the calling screen there are no names, so there are no chips.

Rejected: names out everywhere. It would touch why.json, Details' participants line, the log, the end screen and the player card links, for an ask about one card. Open: the end screen's standout list and the halftime and final top players still print names (Open, C5).

#### Decision 5. The standout plate drops the name

It's in C1, marked "Joseph 2026-12-13". The plate reads "STANDOUT" over "Speed 94". There is no jersey number. A tap still opens the player's card, where the name now lives.

#### Decision 6. How C5 relates to the tag spec

C5 builds two things from the tag spec: its wording function, and the text form of its result. Nothing else.

- That spec's Decision 1 (the result as a tag beside the ball, and the text block gone wherever the board shows) stays approved and unbuilt.
- When that spec is built, C5's line remains only where there is no board. That is where the tag spec already puts its result label line (`hud.resultLabel`), and C5 sets that line's size and its one-line form. The tag never shows on screen at the same time as C5's line, so the result is never said twice.
- Rejected: building the tag spec now. It's the bigger build: a replay row on every layout, new fit steps, and the strip's Last play button on every phone screen, all touching the layout tests. Joseph's ask today is the card. C5 does what he asked, and its two parts are ones the tag build needs anyway (Decision for Joseph, C5).
- Rejected: dropping the block now. Without the tag, desktop would show no result on the calling screen at all, and Joseph said "we only need a small result", not none.

#### States

| State | Desktop card | Phone line | Live region | |
|---|---|---|---|---|
| No play yet | The label and "D Details", then "No plays yet." in `type.note` `chalkSoft` (help, not a fact). The slot is held at one short line's height, so the board doesn't move at the first play | The label, then "No plays yet." | Nothing new | Final |
| A committed play | The short result | The short result | Short result first | Final |
| Penalty prompt (the play shown before it commits) | The play as run, with the note "Flag: {foul}" (the tag spec's pending form), for example "12 yard gain. Flag: holding." The choice rows say what each option does | The same | The same words, then as today | Final |
| Challenge prompt, under review | The ruled play's short result | The same | The same | Final |
| Review result | The play as it stands, from the committed event. "Ruling reversed." is on the Continue screen | The same | As today | Final |
| A flag took the play away | "Flag: holding." | The same | The same | Final |
| Auto-advance | Each play's short result commits as it runs. The calling screen shows the last one, and the earlier plays are under "Before that:" in D and the sheet | The same | Each play is announced, as today | Final |
| Sim late ("Working...") | The last committed play until the next commit | The same | | Final |
| Resumed save | The saved last play's short result, from the saved event (`resultTag` is pure). D and the sheet are rebuilt from the same event | The same | The resume's announcement, with the short result | Final |
| After halftime, into overtime | The last play of the half, as today. It's text, not a graphic beside the kickoff ball, so the tag spec's hiding rule doesn't apply | The same | | Final |
| Unknown play shape (`resultTag` null; should be unreachable) | "Press D for this play's result." in `type.note` `chalkSoft`, and one console warning per shape. Never a guess | "Tap for this play's result." | The full sentence, as today | Final |
| Text 150% to 200% | Full scale, wraps. There's no board on desktop, so the height is free | Full scale, wraps. No board | | Final |
| Phone fit, stacked and short | One form. Only the line-hides step remains (Decision 3) | | | Final |
| `forced-colors: active` | Plain text | The same | | Final |
| Permission denied | None in this feature: no storage, network or setting | | | Final |

#### Accessibility

- Contrast: `chalk` on the stage, 17.35. "No plays yet." in `chalkSoft` is 9.09.
- Caps are CSS only, so screen readers and copy get sentence case.
- The result is in words. No color, chip or icon carries it.
- Text scale: full, wrapping, never cut.
- Keys: D and L are unchanged. Nothing in the block is focusable on desktop. On phones the line stays one target that opens the sheet, with the accessible name above.

#### Fun check

The game is about 150 dead balls of read, then call. C5 turns the read into one glance at a few words in the voice of the bug, and the eye goes back to the field and the call. On desktop the board gets about 128 px taller on the first screen of a call and stops jumping at the first key, so the picture of your play is bigger and steadier. The standout plate now leads with the rating, which is the thing the player drafts for.

On the 200th play it's still one short line, nothing to parse and no chips to scan. That's the point. The risk is that games feel anonymous without names. FUN38 asks Joseph about it, and because the names stay in D, the sheet and the log, bringing them back is a wording change, not a rebuild.

#### DESIGN.md delta (for art-director to rule on)

- Typography: the `type.resultShort` row (display 600 22 / 1.1, caps, 0.02em).
- Report text: the result line becomes the full sentence of D and the Last play sheet. Add the short result as the calling screen's line.
- Report text, `text.teamChip` "Where": "the full Last play card in D's sheet and the phone Last play sheet", not the calling screen.
- Layout, Calling screen: the left column's last play is the label, the D hint and the short result, in one form (the compact form goes). The one-column minimum height becomes the label plus two short lines. Redraw the sketch's "Last play" block.
- Layout, Phones: the Last play line is the label and the short result, with no why. Stacked fit steps 2 and 3 go. In short mode the form ladder goes.
- Motion, Moments table, the standout plate row: "STANDOUT" over "{Rating} {value}", with no name and no number (C1).

### Shared rules for the chunk

| Item | Starts | Runs | Holds | 2x | Skip | Reduced motion |
|---|---|---|---|---|---|---|
| Hit ring | the contact, in timeline time | 260 ms timeline time | none | 130 ms wall | not drawn | not drawn |
| Standout plate | the whistle, or the commit; after a chip's pop or a banner's strip when one shows (art-director 2026-12-13) | 220 ms wipe, wall | existing 800 ms | wipe unchanged, hold halves | complete | complete, no hold added |
| Stop chip | the whistle, or the commit | 180 ms pop, wall | existing 400 ms | pop unchanged, hold halves | complete | complete, no hold added |
| Stakes | the strip's drop, 320 ms | with the strip | the banner's | as banners | complete | complete, no hold added |

- (lead 2026-12-13) On a commit (`replayMoment`, a play shown while a decision was pending), the chips and the plate get the play's own hold, as `play()` does through `momentEnd`: 400 ms for a chip, 800 ms with a standout, halved at 2x. So a commit whose only moment is FIRST DOWN now holds 400 ms. That is intended: before, the chip showed for one frame, which is invisible.

- **Skip.** Space during a hold ends it (animator.ts:417 to 427, unchanged).
- **Pending plays.** `replayMoment`'s early return (animator.ts:510) must also count `stop` and a standout. Otherwise neither fires on a play that was shown while a decision was pending.
- **Live region.** "Third down stop." and the stakes sentence join the play's announcement once (app.ts:4263 to 4265). The standout is already in the why headline. (Joseph 2026-12-13, replacing "If the headline turns out not to name the player, append ...") Checked: each of the five standout headlines in data/engine/why.json names the player and his rating, so nothing is appended. C5 changes the announcement's first part (C5, Decision 3).
- **Tokens only.** The ring and the plate use `DUR.slow`, `DUR.wipe`, `RADIUS.sm`, `SHADOW.toast`, `COLOR.bannerStrip`, `COLOR.line` and the matchup's resolved team inks. There are no new tokens and no data keys.

## States

| State | Plate | Stop chip | Stakes | Hit ring |
|---|---|---|---|---|
| Play fires none | nothing | nothing | nothing | nothing |
| Pending penalty or challenge | at the commit | at the commit | at the commit | drawn live, from the play as ruled |
| A penalty erases the play | none (no standout) | none (down 3 again, or a first down by penalty) | none (no score) | drawn live, as the "Fumble" tag is today |
| A review reverses the ruling | follows the reviewed play | follows the reviewed play | follows the reviewed play | stays as drawn. Contact happened; the ruling changed |
| A field is missing | words fall back as in C1; no mark means no plate | n/a (state fields always exist) | n/a | no named defender means no ring |
| Sim late ("Working...") | waits on the commit like every moment | same | same | n/a |
| Resumed game | the resting frame shows it if the event has a standout | play screen only | play screen only | n/a |
| Scrub or replay before `liveEnd` | hidden | never (a moment) | never (a moment) | drawn by t |
| Reduced motion | complete | complete | complete | none |
| Text at 150 to 200% | 125% cap | FIRST DOWN's rule | the strip's two-line form | n/a |
| No board (desktop below its floors, text over 125%) | the hold only | the hold only | the hold only | live play |
| Halftime or into overtime | not carried over | n/a | n/a | n/a |
| Hidden tab | the hold pauses (animator.ts:343 to 353) | same | same | the play's clock pauses |
| Permission denied | none in this feature: no storage, network or setting | | | |

## When the engine is wrong or says nothing

The engine is the only model here.

- **Absent fields.** Every item reads one committed field, and draws nothing when that field is absent. Uncertainty is never shown, because none is invented.
- **No item claims a cause.** The ring marks a contact the engine named. The plate quotes the rating the engine says made the play elite. The stakes are score arithmetic. None of them is a why.
- **A rule that fires wrongly.** The result and Details are the correction, and FUN1 to FUN18 pin the rules.
- **A player who disputes a ruling.** He uses the challenge flow, and the plate, chip and stakes follow the reviewed result.

## Accessibility

- **Never color alone.** The chip says STOP and the plate says STANDOUT and the rating. (Joseph 2026-12-13, was "the plate says the name") Which player it is, is said by its place beside his mark and by his card one tap away. The ring is decorative, and its fact is in the result.
- **Contrast.**
  - Plate and chip text, outline color on fill: 5.06 or better (carried).
  - Strip text, `chalk` on `bannerStrip`: 12.0 or better (carried).
  - Plate and chip edges on grass: the tier's inset ring. The worst case is the black slot, about 3.15 against the light stripe by my hand figure: white at 0.55 over #1D1E22, against #1A5422. Art-director confirms it in code. (art-director 2026-12-13: 3.19 by the full WCAG formula from tokens.ts values (`CHIP_RING.dark` over `SWATCHES[4]` against `COLOR.turfStripe`), and 3.88 on the dark stripe. It passes 3:1 and breaks no rule. It is the same edge the built banner already has. In the defense's own end zone, for slots 2 and 5, it falls to about 2.77, and the words carry the block at 5.06. Not yet in a code test: FUN19b.) Beyond the ring, `shadow.toast` lifts the plate and the chip off the grass.
- **Motion.** Nothing flashes more than once. The ring fires once.
- **Screen readers.** The live region gets each item's words once.
- **Text size.** As in each item. Words are never cut.
- **Input.** Keyboard and touch both work. Nothing here is a new target, except the plate, which opens the card that the mark already opens. Keys never wait.

## Acceptance criteria

Checkable with a fake DOM, pure functions and the recording 2D context in field-paint.test.ts:

- **FUN1.** `playMoment` gives `stop: true` for a 3rd-down run, pass, sack or scramble that stood, scored nothing and left `after` at 4th down in scrimmage with the same possession (`after.possession === before.possession`, the committed result; the play's `end.possession` is not read, since an accepted foul can give the ball back after the play ended in the defense's hands). It gives `false` when any one condition flips. One case each: 2nd down, a kneel, a spike, a penalty that replays the down, a score, a turnover, a conversion, a play that ends the half.
- **FUN2.** `stop` and `firstDown` are never both true over every play event of the S set (seeds 1 to 6).
- **FUN3.** A stop frame draws "3RD DOWN STOP" filled with the defense's resolved fill and its text in that slot's outline color. It is never drawn on a frame with a banner. (art-director 2026-12-13) Its path has `RADIUS.sm` corners, never `RADIUS.pill`. Its one edge stroke is the tier's `CHIP_RING`, and no stroke is in `outlineDark`.
- **FUN3b** (art-director 2026-12-13). The chip never leaves the column. With a measuring stub that makes "3RD DOWN STOP" 209 px wide, on a 390 px column with the ball at midfield, at 100% and 125% text, it draws two lines, "3RD DOWN" then "STOP", and its box lies inside the column. On a column where one side has room, it draws one line. FIRST DOWN's drawing is unchanged.
- **FUN4.** `stakesOf` passes one case per row of the stakes table, plus the clock clause:
  - 4th quarter at 2:00 adds ", 2:00 left".
  - 4th quarter at 2:01 adds nothing.
  - 3rd quarter at 0:30 adds nothing.
  - Overtime at 2:00 or less adds the clause, and overtime over 2:00 adds nothing (C3's limit).
  - (lead 2026-12-13) The 4th quarter at 0:00 adds nothing.
  - Final gives "Wins it" with no clause.
- **FUN5.** Score banners' sub lines read `{score}. {Stakes}.` (the field goal's leads with its yards). Every turnover sub line is unchanged, byte for byte.
- **FUN6.** With a measuring stub, a sub line that fits draws one line in a 36 px strip. One that doesn't draws two lines in a 58 px strip, and `bannerBox` lays out with 58.
- **FUN7.** `onMoment` still fires on the strip's first frame (`BANNER_T.subAt`) in both strip forms.
- **FUN8.** On a standout breakaway fixture, where the lineup spot and the end spot are more than 10 yards apart, no "Standout" label is drawn, and the plate's anchor is the mark at `total`.
- **FUN9.** `placePlate` gives the same output for the same input. Its result never overlaps the ball, keeps 2 px from every keep-clear box when a clear place exists, and is null when no candidate is valid. (art-director 2026-12-13) It keeps 8 px from the chips' boxes and the banner's box. The chips and the banner are placed first and are the same with the plate on and off.
- **FUN9b** (art-director 2026-12-13). The plate's wipe starts at bt 0 with no chip or banner, at `DUR.base` with a chip, and at `BANNER_T.subAt + DUR.base` with a banner. Recorded on a standout touchdown fixture, no frame has both the banner's block and the plate partly wiped. Under Skip and reduced motion the plate is complete on the whistle frame (FUN17).
- **FUN10.** On a long-kick standout fixture with a FIELD GOAL banner, the banner's box clears the kicker's mark.
- **FUN11.** (Joseph 2026-12-13, replacing "#22 D. OKAFOR" over "Standout: speed 94", and the missing-name case) Plate words are "STANDOUT" over "Speed 94". Missing `ratingLabel` gives the block alone, with no strip. Over every standout in the S set (seeds 1 to 6), no plate draws "#", a jersey number or any part of a player's name. `plateLayout` has one block line at every text scale and column width (no wrap path). No mark means no plate.
- **FUN12.** `Timeline.hits` fires on these fixtures:
  - A sack fixture: one hit, `sack`, at `sackT`.
  - A strip: `strip`, at the end of the carrier's last hold key (art-director 2026-12-13, was "at the "Fumble" label's t"), at the ball's spot then. One fixture each for a carry with a fumble spot, a carry without one, and a strip sack.
  - A run that stood with a named tackler and a gain of -2: `loss`, at `liveEnd - DUR.slow` (art-director 2026-12-13, was "at `liveEnd`").

  It gives none on an incompletion, on a tackle for 0 or more yards, on a sack with no sacker named, or on any kick. Never more than one per play. (art-director 2026-12-13) For every hit, `t + DUR.slow <= liveEnd`.
- **FUN13.** With `hits` left out, every fixture's timeline is equal before and after: marks, ball, labels, flags, `liveEnd` and `total`.
- **FUN14.** The recorded ring geometry:
  - At t = hit.t + 130, the recording shows one arc stroke in `color.line` at the interpolated radius and width. The width runs from 2 px to 1 px (art-director 2026-12-13, was 3 to 1) and is never over 2.
  - At hit.t + 260 or later, none. No frame draws a hit ring and a carrier ring (art-director 2026-12-13).
  - With reduced motion or Skip (`o.live` undefined), none.
  - The same t gives the same ops through the live path and a scrub frame.
- **FUN15.** Paint order: the ring's stroke comes after the last mark's ops, and before the ball's ellipse and every label's `fillText`.
- **FUN16.** No added time. For every fixture play, `momentEnd` and the animator's hold at 1x, 2x, Skip and reduced motion are equal with the chunk's code on and off.
  - (lead 2026-12-13) The one exception is a commit through `replayMoment`: its chips and plate now get the play's own hold (400 ms, 800 ms with a standout, halved at 2x), so a FIRST DOWN-only commit holds 400 ms where it held 0 before. That is intended, because a chip shown for one frame is invisible (the holds table).
- **FUN17.** Under reduced motion, the whistle frame draws the plate and the chip complete (alpha 1, scale 1) and no ring.
- **FUN18.** The live region gets "Third down stop." on a stop and the stakes sentence on a score banner, once each, and nothing new on any other play.
- **FUN19.** The gradient scan stays green. The plate and the chip use no canvas shadow but `shadow.toast`, and the ring uses none.
- **FUN19b** (art-director 2026-12-13). The contrast spec-check test gains the team-block edge on grass: `CHIP_RING.dark` over every dark-tier fill against `turfStripe` and `turf`, 3.0 or better (black, the lowest, about 3.19), with the end zone figures printed and not gated.
- **FUN20.** A report, not a gate, run before sign-off. A headless script applies the chunk's pure rules to 100 seeded games and prints:
  - per game: stops, plates, score banners, and hits by kind;
  - the share of scrimmage plays with any chunk item.

  The figures go in the PR. They feed the gates in C2 and C4 and F-A1's test.

Needs a browser or a person:

- **FUN21.** Screenshots for art-director, in normal, grayscale and the three simulations, at 100% and 200% text:
  - Sizes: 1440x900, 1280x720, 390x844 upright, 844x390 sideways and 320x568.
  - Scenes: a standout breakaway touchdown (banner and plate); a strip sack on 3rd down (the ring mid-play, then the stop chip and the plate); a go-ahead field goal at 0:42; a 3rd-down incompletion near a sideline.
  - (art-director 2026-12-13) Also: a 3rd-down stop at midfield on 390x844 and 320x568 (the two-line chip); an orange (slot 0) defense's stop chip and a FIRST DOWN chip side by side, in deuteranopia, at gameplay distance; a black (slot 4) defense's stop chip and a sacker's plate on the light stripe. Art-director judges them next to the built banner and FIRST DOWN, at 1x, not zoomed.
- **FUN22.** Captures at 1x and 2x of a sack and a strip. The ring reads as one burst and never hides a label, and frame times stay inside docs/PERF.md's budget.
- **FUN23.** Keys: Space during a hold ends it, the plate is drawn complete on the board, and no key ever waits.
- **FUN24.** Touch and mouse: a tap or click on the plate opens that player's card and pauses, as his mark does. Nothing else in the chunk takes a tap.
- **FUN25.** A screen reader (VoiceOver or TalkBack) hears the stop and the stakes once each.
- **FUN26.** Playtest (Joseph, one half or more):
  - Did he notice the stop chip and the ring without being told?
  - Did any item feel slow or repetitive?
  - (Joseph 2026-12-13, was "Can he name a player he saw make a standout?") Can he say which rating made a standout he saw?

### C5 acceptance criteria (Joseph 2026-12-13)

Checkable with a fake DOM and pure functions:

- **FUN27.** `resultTag(ev, ctx)` passes the tag spec's LR1 to LR6 (docs/specs/m2-result-label-and-replay.md), with C5's fix: on an accepted foul whose play stood (`playStood` true), line 1 is the play's own line and the note is "Flag: {foul}". There's one fixture with a 9-yard gain and an accepted succeeding-spot foul, and one where the accepted foul takes the play away.
- **FUN28.** `shortResult(ev, ctx)` returns `{Line 1}.` or `{Line 1}. {Note}.`. One fixture for each example in C5's outcome table gives exactly that string.
- **FUN29.** Over every play event of the S set (seeds 1 to 6), and every pending play shown before a prompt, no short result contains any of these:
  - "#";
  - a private-use reference mark (U+E000 to U+E002);
  - a first or last name from either team's pool;
  - either team's nickname.

  Every run of digits in it also appears in `playResultText` of the same event, so it adds no number.
- **FUN30.** The desktop Last play block has the same markup in state 1 and state 2: the "Last play" label, the "D Details" hint and one `.result-short`. It has no `.team-chip`, `.event`, "Before that:" or "Standout" anywhere in it. `boardLayout` gets the same card height in both states. The compact form and its constant are gone.
- **FUN31.** `.result-short` resolves to `font.display`, weight 600, 22 px times the text scale (22, 27.5, 33 and 44 px at 100, 125, 150 and 200%), line height 1.1, `text-transform: uppercase`, letter-spacing 0.02em, `color.chalk`. Its `textContent` is sentence case. The phone line's `.result-short` gets the same.
- **FUN32.** The phone Last play line holds the label and one `.result-short`. It has no why, no `.team-chip` and no first-sentence form. Its accessible name is "Last play: {short result} Open details." The stacked fit no longer has the why-leaves and first-sentence steps, the short form ladder has one form, and the line-hides step is unchanged.
- **FUN33.** The deeper views keep names:
  - Desktop D's sheet opens with the full Last play card: the sentence with team chips, the event lines, and "Before that:" with its L hint. The why headline and the four groups follow, as today.
  - The phone Last play sheet's card is unchanged.
  - The game log's text is unchanged byte for byte.
  - `.team-chip` appears only inside those two sheets.
- **FUN34.** After a committed play, the live region's text starts with the short result, then `nextText`. `playResultText` isn't in it. The moment words, calls, event lines and why follow, unchanged. On a pending play it starts with the ruled play's short result.
- **FUN35.** The states:
  - No play yet: "No plays yet." in `type.note` `chalkSoft`, in a slot one short line tall.
  - Unknown shape: a stubbed null `resultTag` gives "Press D for this play's result." on desktop and "Tap for this play's result." on phones, one console warning per shape, and the full sentence in the live region.
  - Resumed save: the short result of the saved last play.
  - After halftime: the half's last play is still shown.
- **FUN36.** The desktop one-column block's minimum height is the label row plus two short lines at the current text scale. With a stub that wraps a result to two lines, the first call row's top is the same as with a one-line result.

Needs a browser or a person:

- **FUN37.** Screenshots for art-director at 1440x900, 390x844 upright, 844x390 sideways and 320x568, at 100% and 200% text, in normal and grayscale.
  - Scenes:
    - no play yet;
    - "9 yard gain.";
    - "Sacked for a loss of 7 yards.";
    - "Flag: offensive pass interference. Touchdown doesn't count." (the longest take-away; lead 2026-12-13, was "Flag: unnecessary roughness after the play. Touchdown doesn't count.", which C5's fix makes impossible: that foul is enforced after the play, so the touchdown stands);
    - a penalty prompt;
    - a nameless standout plate next to a pile.
  - Measure the block's and the line's heights and the board's gain at each size into docs/PERF.md, replacing C5's estimates.
- **FUN38.** Playtest, with FUN26, Joseph for one half or more:
  - Did he miss the names, or any fact?
  - How many times did he open D or the Last play sheet (C5-A1's gate: more than one play in five)?
  - Did the result read at a glance?
- **FUN39.** A screen reader (VoiceOver or TalkBack) hears the short result first after each play. On phones the Last play line's name includes it.

## Files likely touched

moments.ts (`stop`, `stakesOf`, sub lines); field.ts (the stop chip's form, the plate, the ring, the `bannerBox` call); timeline.ts (`hits`, the Standout label out, the plate's anchor); a new pure plate.ts (`placePlate`); animator.ts:510; app.ts (`momentOf`'s ink, the announcement, the plate's hit test). Tests that pin the "Standout" label, the score sub lines or the announcement text will move. Engineer lists them. None may be weakened.

C5 (Joseph 2026-12-13):
- A new pure `resulttag.ts`: `resultTag` and `shortResult`.
- text.ts: export the helpers the tag spec names.
- app.ts:
  - `lastPlayCard` splits into the short block on the calling screen and the full card in D's sheet and the phone Last play sheet;
  - `phoneLastPlay` and its accessible name;
  - `announce`;
  - `compactCard` and `COMPACT_CARD_PX` go;
  - `showPending`'s card text.
- phone.ts: the stacked fit steps and the short `LastPlayForm`s.
- styles.css: `.result-short`.
- plate.ts: `plateWords`, and the wrap path in `plateLayout`.

The tests that pin the named sentence on the card, its chips, the compact form or the phone line's forms change because Joseph changed the behavior. Each is replaced by its C5 criterion, never deleted without one. The tests that pin the sentence in the game log and the sheets stay as they are.

## What I chose not to do

- **Banners for sacks or stops.** A banner holds 1.2 to 1.8 s. With about 5 sacks and more than 12 stops a game, that adds 20 s or more of waiting, and the 200th sack banner is noise.
- **A ring on every tackle** (m3 B4's `fx.contact`). It would fire on most plays and become wallpaper (F-A1). This chunk keeps the ring for the three contacts where the engine says the defense beat the play (Decision 1).
- **A hit-stop, a 60 to 90 ms freeze at contact.** It's the classic way to sell an impact, but it changes the play's clock and every scrub frame after it, and the visual pass already turned down a freeze. Possible later.
- **Shakes, particles, confetti and flashes.** Banned (DESIGN.md, Banned looks).
- **A stop chip in signal gold.** Gold means the line to gain and the offense's progress.
- **Putting the stakes in the banner word ("GO-AHEAD TOUCHDOWN").** The word's fit is already tight on phones, and the word is the convention fans read. The strip is where sentences go.
- **A longer standout hold.** The resting board keeps the plate on screen.
- **An automatic instant replay.** It costs seconds per score, and DESIGN.md keeps replay something you start.
- **Sound** (Decision 4) and **the call verdict marker** (menu item 8). Both are listed, not specified.

## Decisions for Joseph

**Joseph's rulings, 2026-12-13:** (1) hit ring on sacks, strips and tackles for loss, with FUN20's gate; (2) "3RD DOWN STOP" in the defense's team color; (3) stakes on every score banner; (4) sound gets its own pass after this chunk. Decision 5 (what comes next) is left until this chunk is played.


1. **Which contacts get the hit ring.**
   - Recommend: sacks, strips and tackles for loss, with FUN20's gate.
   - Alternatives: every tackle (the visual pass's proposal), or sacks only.
2. **The stop chip.**
   - Recommend: "3RD DOWN STOP" in the defense's team color.
   - Alternatives: a neutral chip (`color.tag` with a chalk word), "4TH DOWN", or no chip, leaving the down swap alone to tell it.
3. **Stakes on every score banner, or only in the 4th quarter and overtime.**
   - Recommend: every score banner. The words follow the score, so they vary.
   - Alternative: 4th quarter and overtime only, if "Leads by 21" feels like noise in a blowout.
4. **Sound.** There is none today.
   - Option: open the visual pass's E1, eight recorded one-shots. It needs a Sound row, and Settings is full at seven, so a row has to move.
   - Recommend: yes, as its own pass after this chunk, starting with the whistle and the hit, which this chunk gives anchors to.
   - Alternative: stay silent.
5. **What comes next.**
   - Recommend: item 5 (the final verdict, S), then yes to the visual pass's camera keys (item 7, a schema change), then item 6 (teammates converge on a touchdown, L).
   - Alternative: item 6 first. It's the most charming, and also the most timeline work.

## Proposed DESIGN.md amendments (for art-director to rule on)

(art-director 2026-12-13) Ruled and applied to DESIGN.md. The reasons and the replaced text are in docs/DESIGN_HISTORY.md, "2026-12-13, art-director: the in-game fun pass". A1: accepted with changes. The rule lists what a moment may say, and the standout's rating is the one cause it may name, because "never says why" contradicted the plate's own strip. A2: accepted, with the plate's start sequenced after the banner's strip. A3: accepted with changes. It keeps "held 0.8 s" and takes Standout out of the two tag lists. A4: accepted with changes. The stroke is 2 to 1 px, a strip's ring fires when the ball leaves the carrier, and a ring ends by the whistle. A5: accepted with changes. The stop chip is a `radius.sm` block with a two-line fit, and the plate is placed after the chips with 8 px clearance and a sequenced start. A6: accepted with the strip's line height written out. A7: accepted, extended to Chip shadow and Elevation. A8: accepted as a line in Banned looks' wipe list instead. A9: accepted with 3.19 for 3.15 and the end zone figure. A10: accepted. The text below is the designer's proposal, kept as written.

I haven't edited DESIGN.md. Proposed text:

**A1. Motion, Moments, first rule.** Replace "A moment never says anything the result line does not." with:

> A moment never says anything the committed play event does not: its result, the score, down and clock before and after it, and its standout. A moment never says why.

**A2. Motion, Moments, second rule.** After "A banner suppresses the chips;" add:

> it never suppresses the standout plate, which is about a player.

**A3. Motion, Play animation, the Standout bullet.** Replace it with:

> - Standout (`fx.standout`): the ball-carrier ring with `glow.carrier` on the standout's mark at the whistle, and the standout plate (`moment.standout`, Moments) beside it.

**A4. Motion, Play animation.** After "Key moments ... hold for a short beat." add:

> - Hit (`fx.hit`): when the result names a sacker, a fumble forcer, or a tackler who stopped a run or scramble behind the line, one `color.line` ring at the contact: radius 0.6 to 2.2 times `markPx`, stroke 3 to 1 px, opacity 0.9 to 0, over `dur.slow` of timeline time, `ease.out`. Drawn after the marks, before the ball and every label. At most one a play. No fill, shadow or glow. Not drawn on Skip or with reduced motion.

**A5. Motion, Moments table, two new rows.**

> | Standout plate (`moment.standout`) | the play event's standout, on a play that stood | Beside the standout's mark at the whistle, by the result tag's candidate search; on the resting board too | A team block (the player's fill, the tier's inset ring, `radius.sm` top corners, "#22 D. OKAFOR" in display 700 22 px caps, outline color) over a `color.bannerStrip` strip ("Standout: speed 94", Inter 600 15 px `chalk`), `shadow.toast`, times `min(textScale, 1.25)`. Wipes in over `dur.wipe` `ease.out`. A tap opens the player's card | none: the existing 800 ms |
> | Third-down stop (`moment.stop`, `fx.stop`) | a 3rd-down run, pass, sack or scramble that stood, scored nothing and left the same team at 4th down | FIRST DOWN's spot; never with FIRST DOWN or a banner | "3RD DOWN STOP" in `type.chip`, the defense's flat fill, outline-color text, the tier's 1 px inset ring, `shadow.toast`; pops in as FIRST DOWN does | none |

**A6. Banner anatomy, Sub strip.** Replace "same width, 36 px," with:

> same width, 36 px, or 58 px when the sub line needs two lines (the score, then its stakes),

and add:

> On a score banner the sub line is the score, then its stakes ("Takes the lead", "Ties it", "Within 3", "Leads by 14", "Wins it", with ", 0:42 left" in the last 2:00 of the 4th quarter and overtime), from docs/specs/m2-in-game-fun.md C3.

**A7. How depth works, Team block row.** Add "the stop chip, the standout plate" to the Where list.

**A8. Screen transitions, the closing "Nothing else animates" list.** Add the standout plate's wipe, the stop chip's pop and the hit ring.

**A9. Contrast checks, Field, Chips.** Add:

> Stop chip and standout plate: outline color on the fill 5.06 or better (carried); the strip's `chalk` on `bannerStrip` 12.0 or better (carried); the edge on grass is the tier's inset ring, black slot about 3.15 on the light stripe (by hand, to check in code), with `shadow.toast`. The hit ring is decorative.

**A10. Art slots, the moment and fx lines.** Add `moment.standout`, `moment.stop`, `fx.stop` and `fx.hit`.

## Open

- Joseph's five decisions above.
- Art-director: the plate's and the stop chip's look, the 3.15 edge figure, and the ring's weight (A1 to A10). (art-director 2026-12-13: ruled, see the note at the head of the amendments.) If Joseph picks an alternative: a neutral stop chip (`color.tag`, chalk) becomes a tag pill with no accent bar and is quieter than FIRST DOWN, which is acceptable, but it loses the team cue. "4TH DOWN" keeps the block and fits one line. No chip drops C2's look. A ring on every tackle needs a new ruling before the build: at most plays' whistle it would be the loudest stroke on the field, wallpaper (F-A1). Sacks only changes nothing in the look. Stakes in the 4th quarter only changes nothing in the look.
- The lead: which branch holds the result tag build, if any (Survey).
- To measure, in FUN20: stops, hits and plates per game, and the share of plays with any item. FUN21: the plate's real width at 320 and 390, and the 58 px strip.

C5 (Joseph 2026-12-13):
- **Joseph: C5 now, the field tag later?** Recommend yes. C5 is what he asked for today, and both of its parts carry into the tag build. Alternative: build the tag spec now, which takes the block off the screen wherever the board shows.
- **Joseph: "Flag: holding" doesn't say on whom.** The tag table has no side, and the new down in the situation line tells it. Option: "Flag: holding, offense". It's cheap, one function. Recommend: leave it until the playtest asks.
- **Joseph: names elsewhere.** The end screen's standout list, the halftime and final top players, and the why headlines still print names. Out of C5's scope unless he says otherwise.
- **Joseph: when do names come back ("yet")?** My proposal: revisit when franchise players persist across seasons (M4 screens). The text builders keep names, so it's a wording change.
- **The lead:**
  - carry C5's two amendments into docs/specs/m2-result-label-and-replay.md: the row 2 fix (Decision 1), and the label line's size and one-line form (Decision 6);
  - record today's ruling in docs/DECISIONS.md, with the history in C5;
  - confirm which branch, if any, has `resultTag` before engineer writes a second one (Survey).
- **Art-director:** rule on `type.resultShort` and C5's DESIGN.md delta.
- **To measure, in FUN37:** the block and line heights and the board's gain at each size.
