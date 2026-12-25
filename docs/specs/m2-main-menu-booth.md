# M2 addendum: main menu, "From the Booth"

Status: draft, revision 2, 2026-11-29. Owner: Joseph. Author: designer. Branch: ace/gallant-yonath-38f64a.

Superseded for the main menu's look and layout by docs/specs/m2-clipboard-menu.md (2026-12-12). That spec lists which of these decisions and criteria still hold.

2026-11-29, art-director (revision 2): reviewed against DESIGN.md and docs/DESIGN_HISTORY.md, answered Open 4 on paper, and applied the DESIGN.md delta. Changed here: (1) Decision 8, the live play draws the designed paths on by each mark's progress, the game's own draw-on rule, instead of 22 raw tracks (Open 4); (2) Decision 10, the Continue note is `chalk` at rest as well as selected, because it states facts (DESIGN.md Typography and Do not); (3) Contrast, the field's edge pair is the boundary band against the sideline margin (10.10), not against the stage, because the margin sits between them; (4) Amendments, two more DESIGN.md lines (the Field line on attack direction, the `type.wordmark` row); (5) Open 4 answered, with the screenshot checks that remain. MB9, MB12, MB15, the contract and the tests table follow.

Amends docs/specs/m2-main-menu.md ("the main menu spec") and DESIGN.md ("Main menu (menu mode)" and four lines elsewhere). Every rule it overturns is listed in "Amendments", with the replacement. Where this file says nothing, the main menu spec and DESIGN.md stand.

Final means decided here, change only with a reason. Open means waiting on Joseph, art-director or a measurement in the build.

Scope: the main menu screen only (the `title` screen in menu mode, with its loading and save-check states). Settings, Controls, Pregame, rosters, player cards, the saved-game and data error screens keep today's look.

## Problem

Joseph: "the plain black landing screen is really poor. take inspiration from other games and create something nice". He was shown three mockups and picked direction C, "From the Booth" (docs/screens/2026-11-28-menu-direction-c.jpg).

What the screen is today (docs/screens/2026-11-28-menu-before.jpg, and the code on this branch):

1. A wordmark, a gold accent bar and a tagline top left, the four rows under them, footer keys at the bottom. Right of the rows, `#menu-art`: 22 chalk-white marks playing out a generated snap on the bare stage, with dotted trails (`splash.ts`, `splashSim.ts`). No turf, no team, no text.
2. Most of the window is flat `color.bg`. The art is small, low contrast in feel, and floats with nothing to anchor it.
3. The Continue row says only "Continue". The save doesn't record the teams, score or clock as fields (`SaveData` in `session.ts`: seeds, `human`, `gameType`, the answer log), so the note DESIGN.md describes ("Cranes 7, Outriders 10, 2nd 14:53") was never built.

What C shows: the wordmark, accent bar and tagline top left; the rows and footer keys top right, with Continue carrying a mini bug ("Lanterns 7, Herons 10, 2nd 14:53"); below, a full-width field seen from the press box: striped turf, yard numbers 10 to 50 to 10 along both sidelines, hash marks, both end zones in team colors with the nickname in big type running along them (LANTERNS in orange on the left, HERONS in blue on the right), the home name mown in at midfield, and a play in team colors: discs with solid routes and arrowheads, X's with their drops.

## User

Same working assumption as the other M2 specs: Joseph and players like him, keyboard first, landscape laptop, know football. No personas exist.

Assumptions that carry decisions:

1. **Most visits have a save.** The main menu spec already opens the highlight on Continue for that reason. So the colored field is what a returning player sees, and the neutral field (Decision 7) is the first-visit case. Test: the playtest log's `gamesStarted` against menu visits, if it is ever counted. Not needed to ship.
2. **1280x720 at 100% text is the common laptop window.** That is why the field shrinks to fit the window's height instead of pushing the menu into a scroll (Decision 4).

## Decisions

1. **Band over field.** The main menu frame holds two parts, top to bottom: the band (brand left, rows right) and the field, 32 px apart. Why: the full field with both end zones is a wide shape (122 by 55.3 yards, 2.21 to 1), which can't sit in a side column; and the rows must stay at eye level, at the top, where the decision is. Rejected: the field in today's right column (at 122 yards it would be about 190 px tall, too small to read); rows under the field (at 1280x720 the decision would sit below the fold); the field behind the rows as a backdrop (DESIGN.md bans background art behind menus, and text on grass would need tags). Final.

2. **The band.** A two-column grid, top aligned, `column-gap` 48 px (`--menu-gap`).
   - Left, the brand column, `minmax(0, 1fr)`: the wordmark, the accent bar 16 px under it, the tagline 16 px under the bar, then the storage line when there is one (main menu spec Decision 11, unchanged).
   - Right, the rows column, `calc(400px * var(--text-scale))`: the four rows, the status line, the footer keys (`[Arrows] Move  [Enter] Pick`) 12 px under the status line. 400 px comes from the mockup (about 376 px at 1280 wide) rounded up to fit "Quick play (replaces your saved game)" on one line at 100%.
   - One rule decides the band and the wordmark size, from the frame's inner width `W = min(1040, windowWidth - 64) - 64` and the text scale `t`:
     - **Hero wordmark** (`type.hero`, 96 px, two lines): two columns and `W >= (400 + 390) * t + 48` and `t < 1.5`.
     - **Two columns, small wordmark** (`type.wordmark`, 56 px, may wrap): otherwise, when `W >= (400 + 230) * t + 48` and `t < 1.5`.
     - **One column** otherwise: the band stacks (brand, then rows) at most 640 px wide (`--menu-narrow-max`), small wordmark.
   - 390 and 230 are the width of "CLIPBOARD" in Barlow Condensed 700 at 96 px and 56 px with their letter-spacing (3.957 em of advance, measured from the bundled `barlow-condensed-latin-700-normal.woff2`, without kerning: 384 and 227 px), rounded up.
   - What that gives: 1440x900 and 1280x720 at 100%, hero, two columns. 1280 wide at 125%, small, two columns. 900 wide at 100%, small, two columns. 800 wide at 100% (W = 672, 6 px short of 678), one column. At 150% and 200%, always one column (W is at most 976, and 150% needs 993).
   - Rejected: a CSS container query (the rule must also pick the wordmark's line breaks, which today's tests pin in `app.ts`, and one pure function is easier to test than CSS and JS that must agree). Final.

3. **Reading order.** The wordmark (top left, the largest type), then the highlighted row (top right, the only gold on screen), then the field (the brightest, biggest surface, below), then the Continue note and the footer. The field is meant to be the lit thing (DESIGN.md, The idea); it sits under the band so a top-down scan meets the name and the decision first. Final.

4. **The field box: as wide as the frame, as tall as the window allows.**
   - Width `F = floor(min(W, H * 122 / 55.3))`, where `H = windowHeight - 96 - bandHeight` (96 is the frame's 32 px top and bottom padding plus the 32 px gap) and `bandHeight` is the band's rendered height. Height `round(F * 55.3 / 122)`. Centered in the frame.
   - The field is hidden (`no-art`, as today) when any of these holds: `F < 640`; text size 150% or more; Canvas 2D missing.
   - 640 px is the smallest size where the field's own floors still fit it: at 5.25 px per yard the 24 px yard numbers (cap 16.8 px, 3.2 yards) sit inside their 4-yard inset, and a 14 px mark is 2.7 yards wide. Under it, the fixed-pixel floors outgrow the field and it reads as a toy. Art-director confirms on screenshots (Open 4).
   - Worked cases (band heights are examples; the build measures them): 1440x900, band 300: F = 976 (s = 8.0 px per yard, 442 px tall). 1280x720, band 300: H = 324, F = 714. 1280x720 at 125%, band 375: H = 249, F = 549, hidden. 900x700, band 300: F = 670. 800x536: hidden.
   - Recomputed on resize, on a text-size change, and when `document.fonts.ready` resolves (the band's height changes when Barlow arrives).
   - Trade-off, stated: at 125% text on a 720 px tall window the field hides. Rejected: keeping the field at full width and letting the menu scroll (the common laptop window would scroll on the first screen); shrinking the band's type to make room (the text-size setting must apply to the menu itself, main menu spec MM11). Final.

5. **The field is the game's own field, turned a quarter.**
   - Painted by `field.ts` `drawField`, with a new view option `turn` (0, 90 or -90 degrees; 0 is today's portrait field and must paint exactly what it paints today, MB18). No second field painter.
   - In view: the whole field, end line to end line (120 yards) plus the 1-yard margin past each end line, and sideline to sideline plus a yard each side (55.3 yards, `COLUMN_YARDS`): 122 by 55.3 yards, left to right.
   - Everything in DESIGN.md Field, at the field's scale: the 5-yard stripes, the end zones, the hash marks, the yard lines and goal lines with their weights (at 8 px per yard: 1 px and 3 px), the boundary band (3.2 px), the goal posts.
   - Text stays readable from the booth. Yard numbers are upright on the screen, in two rows along the top and bottom sidelines, inset 4 yards as built, reading 10, 20, 30, 40, 50, 40, 30, 20, 10; each yard line is broken behind its number for the number's height plus 6 px (the turned version of today's break, which is the number's width plus 6). The midfield name is upright on the screen, centered on the 50. End zone names run along the end zone, the way painted ones do: bottom to top in the left end zone, top to bottom in the right, so each name's baseline faces its goal line (as in the mockup). Sizes are DESIGN.md's rule unchanged: the smaller of a 5-yard cap height and 0.8 of 53.3 yards of width, never under 28 px. At 8 px per yard: 57 px for LANTERNS, 53 px for BADGERHOUNDS, the longest nickname in data/teams/names.json.
   - Not drawn: the line of scrimmage, the first-down line, the down tag. They are game state, and the menu has no game state. `drawField` gets a scene flag that leaves both lines out.
   - Canvas shadows ignore the canvas transform, so `shadow.mark` still falls 2 px down the screen under a turn. Nothing to do, but a test pins it (MB19).
   - The field is painted once per size, device pixel ratio and matchup into an offscreen canvas; each frame copies it and draws the play over it. Why: drawing the field's text every frame costs frames for nothing.
   - Rejected: a separate "menu field" drawing (two field painters drift apart; the brief asks to reuse); a canvas rotation of the whole field, numbers included (the yard numbers would read sideways). Final.

6. **With a save: the saved game's two teams, where the bug puts them.**
   - Away defends the left end zone, home the right: the bug's order (away left, home right) laid onto the field. Each end zone is its team's flat `team.<id>.endZone` color with its nickname in `color.line` caps. The home nickname is mown in at midfield (`field.midfield`, `color.midfieldPaint`), as in a game.
   - Colors come from `matchupInk(away.index, home.index)`, the same call the game makes, so a team never wears one color on the menu and another in the game.
   - Where the teams come from: a worker read of the save (Decision 11). Until it answers, the field is neutral (Decision 7).
   - Rejected: the human's team always on the left (it would put the home team on the left in half the games, against the bug). Final.

7. **Without a save, the field is neutral.** First visit, no save, storage blocked, a save the worker can't read (older or damaged): end zones in flat `color.turf` with no name, no midfield name, and every mark and path in `NEUTRAL_INK` (`color.line` fill over a `color.outlineDark` ring, both sides). Shape and line weight still carry the side. Why: there is no matchup, and inventing one would put fictional facts on the first screen. The empty end zones read as a field before anyone has played on it. Rejected: a fixed showcase pair (a fake matchup); today's chalk diagram on the bare stage for this case (two different main menus by save state). The other honest option, showing the matchup Quick play will start, changes Quick play and is Open 1. Final until Joseph answers Open 1.

8. **The play: the live generated loop stays, now on the grass in team colors.**
   - Joseph ruled on 2026-11-15 that the splash plays out a newly generated snap each loop. The mockup is a still image, so picking C doesn't overturn that ruling. `splashSim.ts` is kept as is (it only gains a record of each mark's path and distance along it, for the draw-on below; the simulation does not change): the same designed toy simulation, the same `randomCall`, the same loop timing (fade in 300 ms, set 700 ms, the live play at its own length, hold 1400 ms, fade out 400 ms).
   - Offense: the human's team on the first loop, then the other team, alternating each loop. The offense attacks the other team's end zone: away attacks right (turn 90), home attacks left (turn -90). The marks and paths use the offense's and defense's ink from the matchup, as the game does by possession.
   - Line of scrimmage at the offense's own 35 (today's `SPLASH.los`), not drawn. The play's box (`splashBounds`) is the offense's own 10 to the opponent's 20 (yards 10 to 80 in the offense's frame): every mark, breakaways included, stays out of both end zones, so the toy never shows a score.
   - Set (700 ms): the call's designed paths from the play-card templates (`offenseArt`, `defenseArt` via `splashFrame`) at full strength, in path styles: routes with arrowheads, blocks with ticks, defense drops ending in dots. This is the mockup's picture.
   - Snap: the designed paths fade out over `dur.base`, the game's rule.
   - Live: the game's draw-on rule (DESIGN.md Marks, Draw-on). Each mark's designed path, the one the toy sim follows (for a run with two options, the one it picked), draws on behind it in its side's path style (offense team fill 3 px over the ring color 5.5 px; defense 2 px over 4 px; round caps and joins). Its drawn length is the mark's distance along it, so a path never runs ahead of its player, and it stops where the mark leaves it to block, chase or carry. Nothing is drawn off a designed path: no pursuit or run-after-catch lines. At the whistle every path is drawn in full with its end cap (arrowhead, tick, dot) and stays through the hold, as after a play in the game. The ball in the air leaves the dotted `path.ball` line (`color.line`, 2 px, dot 2, gap 5). That is the only dotted line, as DESIGN.md requires on the grass.
   - Hold and fade out as today. No labels, no down tag, no flags, no rings, no carrier trail, no moments.
   - Paint through `field.ts` (`drawMark`, `drawBall` and the path inking `drawFrame` uses, or `drawFrame` itself on a timeline built from the script), not new mark or path code.
   - Rejected: today's dotted trails (DESIGN.md keeps the dotted line for the ball); trails as a thin team fill at 0.45 or 0.7 (computed against the light stripe: red 1.03 to 1.23, cobalt 1.20 to 1.37, purple 1.12 to 1.28, so dark-tier teams would leave no trail and light-tier ones would); each mark's raw track in path style (art-director, 2026-11-29: a track of where a mark went is a line the game never draws, and eleven pursuit tracks at 4 to 5.5 px converging on the carrier read as a knot at the tackle, a line with no job a player needs, DESIGN.md Principle 8); a still image (it would undo Joseph's live-play ruling without asking him). Final.

9. **The play never looks like a replay of the saved game.** It isn't one, so: its spot is always the offense's own 35, whatever the save's spot; the offense alternates every loop, whoever has the ball in the save; the call changes every loop; nothing on the field shows a score, a down, a spot, a clock, a label or a result. The saved game's facts are in words, in the Continue note (Decision 10), from the engine's own replay. Final.

10. **Continue carries a mini bug when the save can be read.**
    - Note, in `type.note`: a 12 px `hud.teamSwatch` (with the tier's inset ring), the away nickname and score, a comma, the home swatch, nickname and score, a comma, then the bug's own period and clock text. "Lanterns 7, Herons 10, 2nd 14:53". At the end of a game: "Lanterns 21, Herons 24, Final".
    - The period and clock come from `periodText` and `clockText` (`text.ts`) the way the bug builds its game segment, so the note and the bug never disagree when you continue.
    - `chalk` at rest and when selected. Rows give a note `chalkSoft` at rest, but this note states facts of the game (teams, score, clock), and DESIGN.md Typography puts help text in `chalk` "when the line states a fact"; Do not: "Do not use `chalkSoft` for a fact" (art-director, 2026-11-29). The Quick play note stays `chalkSoft` at rest: it is help. Swatches are `aria-hidden`; the words carry it, so the button's accessible name is "Continue, Lanterns 7, Herons 10, 2nd 14:53".
    - Each "swatch, name, score" group is `white-space: nowrap`; the note wraps between groups, onto the line under the label, before anything clips.
    - With no readable save, Continue is as built: on with no note (older or damaged saves still open the existing error screen when picked), or off with its reason.
    - The away team first, then home: the bug's order. Final.

11. **The save already holds everything the note needs, so there is no schema change.** The teams come from the seeds (`matchupOf(leagueSeed, seed, gameType)`), and the score, period and clock from replaying the answer log, which is exactly what Continue does today. One new worker message pair, read only: `{ t: "peekSave", save }` and `{ t: "savePeek", peek }`. The worker runs `checkSave`, builds a throwaway game with `begin(...)` from the log, and answers with the two teams (league index and nickname), the human's side, the score, period, clock and whether the game is final; or `peek: null` when `checkSave` fails or the replay throws. `this.game` is never touched. This is a protocol message, not a change to `SaveData`. Budget: 250 ms from request to answer for a finished game's save on the dev machine (designed; measure, MB11). If it can't meet that, Open 2. Final.

12. **When the field and play change.** The field paints neutral from the first render. When the save check settles (a peek, or no save, or blocked storage), the field repaints with the teams, or stays neutral, and the first loop starts. If the peek hasn't answered 1 s after the worker's `ready`, the first loop starts neutral and the teams arrive at the next loop boundary. The field never changes in the middle of a play. Final.

13. **Entrance (`menu.enter`), on the first show after load only, as today:** the wordmark fades in and rises 12 px over 400 ms `ease.out`; the accent bar grows from 0 to 64 px over `dur.base` from 200 ms; the rows enter as in Rows, "Menu change", from 240 ms, now in the right column. The field has no entrance: it is already on screen from the loading state, and the first loop's own 300 ms fade-in brings the marks. Keys work from the first frame. Reduced motion: everything at once, no loop. Why: the field is the stage set, not a moment; adding motion to it would break DESIGN.md's "only what Motion lists". Final.

14. **Reduced motion: one still frame of the designed play at the set.** Shotgun play action against nickel Cover 3 (`SPLASH_CALL`), lined up at the offense's own 35, with its designed paths at full strength, the human's team on offense (neutral ink with no save). No loop, no `requestAnimationFrame`. Why: with routes drawn, the set frame is the coach's diagram, and it is the mockup's picture; today's finished frame is a scatter of trails. Final.

15. **First paint and loading.** `index.html` ships the band (wordmark, accent bar, tagline left; "Loading..." in the rows column), no field box. The first render after the module loads adds the field box (the field needs no league data) and paints it neutral with no marks, so the layout moves once, before any motion, and never again when the marks arrive. During loading the rows column shows "Loading league data", the progress bar and "N of M files", as today. Final.

16. **Other menu-mode screens keep today's look.** Settings, Controls, Pregame, rosters, player cards and the error screens show no field. The main menu spec's reason holds: the splash sets the tone once. Final.

### Composition (main menu, 1440x900, 100% text, with a save)

All sizes are `calc(N px * var(--text-scale))` unless marked fixed.

| Element | Spec |
|---|---|
| Window (`menu.frame`) | Flat `color.bg`, full window. Scrolls vertically if it must, never horizontally |
| Content frame | Centered both ways. Width `min(1040px, 100vw - 64px)` (fixed), padding 32 px (fixed) |
| Band (`.menu-band`) | Grid, two columns, top aligned, gap 48 px (fixed). Decision 2 decides two or one column |
| Brand column | `h1.wordmark` "Clipboard Football", `type.hero` (or `type.wordmark`, Decision 2), `color.chalk`, live text, caps by CSS. `.menu-rule` 64 by 4 px gold, radius 2, 16 px under. Tagline "Call the plays. The X's and O's run them." `type.body` `chalkSoft`, 16 px under the bar. Storage line under it when storage is blocked |
| Rows column | `calc(400px * var(--text-scale))`. Rows as DESIGN.md Rows, on the stage: 1 Quick play (note "replaces your saved game" when a save exists), 2 Continue (mini bug note, Decision 10), 3 Settings, 4 Controls. Status line `type.note` `chalkSoft`. Footer keys 12 px under it |
| Gap | 32 px (fixed) between the band and the field |
| Field (`.menu-art-col` holding `canvas#menu-art`, `menu.splashArt`) | Width F, height F times 55.3 / 122 (Decision 4), centered. No card, border, fill or shadow around it: the boundary band and the grass against the dark are its edge. `aria-hidden` |
| On the field | Decisions 5 to 9 |

Rough heights at 1440x900: band about 300 px (the rows column is the taller side: four 48 px rows, 6 px apart, the status line and the footer), gap 32, field 442. About 838 px with padding, inside 900.

## States

| State | What the player sees | Final or open |
|---|---|---|
| First paint, before JavaScript | `#main-menu`: the band with the wordmark, bar, tagline and "Loading..." on flat `color.bg`. No field box. `#top-bar`, `#layout` hidden | Final |
| Loading league data | Band with the loading meter in the rows column. Field box sized and painted neutral, no marks, no loop. Keys ignored (as built) | Final |
| Checking for a save | Continue off, "checking for a saved game". Field neutral, no marks (Decision 12) | Final |
| No save | Continue off, "no saved game". Neutral field, neutral loop | Final |
| Save, peek answered | Continue on and highlighted, mini bug note. End zones, midfield name and marks in the saved game's teams | Final |
| Save, peek null (older, damaged) | Continue on, no note. Neutral field. Picking Continue shows the existing error screen | Final |
| Save, peek slow (over 1 s) | Neutral loop first; teams at the next loop boundary; the note appears when the peek answers | Final |
| Save of a finished game | Note ends "Final". What Continue then opens is unchanged (main menu spec Open 6, still to verify) | Final (note), Open (resume) |
| Storage blocked | Continue off, "saves aren't available in this browser window". Storage line once, under the tagline. Neutral field | Final |
| Settings can't be stored | Unchanged (Settings screen) | Final |
| Browser unsupported | As built: wordmark and the message in `#main-menu`, no rows, no field | Final |
| Data error | As built: the narrow menu frame, no field | Final |
| Window too small (`#too-small`) | As built, either mode | Final |
| Short window (F under 640) | Field hidden, band alone, centered | Final |
| Narrow window (W under 678 at 100%) | Band in one column (brand, then rows), at most 640 px; field under it if F is 640 or more | Final |
| Text 125% | Small wordmark, two columns; field when it fits (Decision 4) | Final |
| Text 150% and 200% | One column, small wordmark, no field. Nothing clips horizontally (MM13) | Final |
| Reduced motion | Still set frame (Decision 14); no entrance | Final |
| Main menu left for Settings, Controls or Pregame | The loop stops when the canvas leaves the page (as built); it restarts with a new seed on return | Final |

## Accessibility

- One `h1`: the wordmark, live text, caps by CSS. `#main-menu` stays a `section` labelled "Main menu".
- `#menu-art` stays `aria-hidden`. The field adds nothing a player needs that isn't in words: the saved game's teams, score and clock are in the Continue button's name.
- Rows are unchanged: buttons, focus on the highlighted row, number keys, Up, Down, Enter, the pointer rule in `click.ts`. The field is not a target: a click on it does nothing.
- Every font size in the band scales with `--text-scale`. Field type is paint and follows the field's scale, as in the game (DESIGN.md Typography, "On the field").
- Not color alone: each team's identity on the field is its color and its name in its end zone; in the note, the swatch and the name. Shape (disc, X) carries the side.
- Contrast and colorblind figures: below, in "Contrast and colorblind checks".
- Reduced motion: no loop, no entrance (Decisions 13, 14).

## Contrast and colorblind checks

Method: DESIGN.md's, the full WCAG 2.x formula on unrounded linear sRGB, and for color vision the Machado, Oliveira and Fernandes (2009) matrices at severity 1.0 with the clamp (DESIGN.md Colorblind simulation, the code test's method). I computed these from the token hexes with a script on 2026-11-29; it reproduces DESIGN.md's typical figures (8.34, 10.10, 4.31, 4.22, 9.09, 17.35) to two decimals.

New pairs this screen adds:

| Pair | Typical | Protanopia | Deuteranopia | Tritanopia | Needs | Result |
|---|---|---|---|---|---|---|
| Boundary band `color.line` against the sideline margin `color.sideline` (#16461D, the field's edge: the band sits inside the margin, so the margin, not the stage, is its outer neighbour) | 10.10 | 9.73 | 10.38 | 10.17 | 3:1 (edge) | Pass (carried: white paint on the dark stripe, DESIGN.md Colorblind simulation) |
| Sideline margin `color.sideline` on the stage | 1.78 | 1.85 | 1.74 | 1.77 | none: the boundary band is the edge | Decorative |
| End zone name `color.line` on the end zone, lowest slot | 4.22 (red) | 4.47 (cobalt) | 3.66 (red) | 4.24 (red) | 3:1 (large text, at least 28 px bold) | Pass |
| End zone name, orange slot (LANTERNS) | 4.31 | 5.24 | 3.86 | 4.34 | 3:1 | Pass |

Carried from DESIGN.md, unchanged because the paint, marks and paths are the game's own:

- Yard numbers, yard lines and the white ring of dark-tier marks on turf: 8.34 (light stripe) or better, 7.97 or better in every simulation.
- Light-tier fills on turf: 3.42 (azure) or better, 3.29 under deuteranopia.
- Neutral marks (no save): the `color.line` fill is the light part, 8.34 or better, like white paint.
- Paths in path style: the same carriers as the marks (the white ring under a dark-tier fill, the fill itself for a light tier). Marks never enter an end zone on the menu (Decision 8), so the end zone mark figures don't apply.
- The midfield name is darker than the grass, so every light carrier over it gains (DESIGN.md Contrast, Field).
- The ball's dotted flight: `color.line`, 8.34 or better.
- Rows and note on the stage: `chalk` 17.35, `chalkSoft` 9.09, selected row 13.66, the gold bar 10.10 (all flat). Swatch inset ring on the stage: 6.89 at worst (black).

## DOM and code contract (for engineer and test-writer)

Names below are the ones the tests should read. Existing ids and classes are kept where they still mean the same thing.

- `index.html`: inside `#main-menu > .menu-frame.splash`: `.menu-band` holding `.menu-brand` (`h1.wordmark` with its two `.wm-line` spans, `.menu-rule`, `p.tagline`) and `.menu-rows-col` (`p.menu-lead` "Loading..."). `.menu-cols` and `.menu-left` are retired.
- `app.ts`, `menuFrame()`: the band as above, then `.menu-art-col` (kept: the field container, so the "no card" CSS tests still apply) holding `this.menuArt` (`canvas#menu-art`, kept). Frame classes: `splash` (kept), `no-art` (kept: field hidden), `band-one` (new: one-column band). The wordmark's `small` class and the band come from `menuLayout` (below), not from the old `window.innerWidth - 64 < 720` test.
- `splash.ts`:
  - `menuLayout({ windowWidth, windowHeight, textSize, canvas2d, bandHeight }): { band: "two" | "one"; hero: boolean; fieldWidth: number | null }`. Pure. Decisions 2 and 4. Replaces `artShown` and `artColumnWidth`.
  - `MENU_LAYOUT = { rowsCol: 400, gap: 48, heroWord: 390, smallWord: 230, fieldGap: 32, minField: 640, maxText: 150 }` (designed values, one place).
  - `MENU_FIELD = { lengthYards: 122, widthYards: COLUMN_YARDS, los: 35, box: { bottom: 10, top: 80 } }`.
  - `SplashScript` (in `splashSim.ts`) gains, per mark, the designed path the sim followed and, per step, the mark's distance along it (the sim's own `along`), so the painter draws paths on by progress (Decision 8). Positions, outcomes and timing are unchanged.
  - `menuFieldView(width, markPx, turn)`: the landscape view; `s = width / 122`.
  - `menuScene(peek | null)`: neutral or the matchup's end zones, names, home name and ink; no lines. Built with the same logic as `App.sceneFor` (extract it so both use one function).
  - `SplashLoop.run(...)` takes the scene and the human's side; it alternates the offense per loop and applies a new scene only at a loop boundary. The still frame (reduced motion) is the set of `SPLASH_CALL`.
- `field.ts`: `View` gains `turn?: 0 | 90 | -90` (absent is 0); `FieldScene` gains a flag that leaves out the line of scrimmage and first-down line (absent: drawn, as today). Text is placed by the rules in Decision 5. No other change to portrait painting.
- `protocol.ts`, `session.ts`, `messages.ts`: `ToWorker` `{ t: "peekSave"; save: unknown }`; `FromWorker` `{ t: "savePeek"; peek: SavePeek | null }` with `SavePeek = { away: { index, nickname }, home: { index, nickname }, human: Team, score: { away, home }, period, clock, final: boolean, regulation }`. Decision 11.
- `screens.ts`: `titleScreen` takes an optional `continueNote` (the text) and the two swatch fills; rows, keys, actions and reasons are unchanged.
- `styles.css`: `.menu-band`, `.menu-brand`, `.menu-rows-col`, `.band-one`, `--menu-rows: 400px`, `--menu-field-gap: 32px`; the Continue note's swatch reuses `hud.teamSwatch`. Tokens by name only. No gradient.
- `tokens.ts`: `SPLASH_INK` stays for the neutral case (or is replaced by `NEUTRAL_INK`, which has the same values).

## Amendments to earlier specs and DESIGN.md

Joseph's pick of C is the decision to change the look. Each rule below is overturned by it; the reason is given where it isn't simply "C shows it".

| Where | Was (quoted briefly) | Now |
|---|---|---|
| Main menu spec, Decision 13 | "The splash shows no model output... no team names (Decision 15)." (There is no Decision 15 in that file; the rule lives in Splash composition.) | Still no model output on the field: the play is a designed toy, with no result, no labels, no spot from the save. With a save, the end zones and midfield name the saved game's two teams and the marks wear their colors; those are facts of the save, not output of the play. The save's score and clock appear only as words, in the Continue note, from the engine's replay |
| Main menu spec, Splash composition, the 2026-11-15 amendment | "no field, and plays are generated and played out live. The turf, yard lines and numbers are gone: only the 22 marks show" | The field is back, whole and turned (Decision 5). The live generated loop stays (Decision 8) |
| Main menu spec, Splash composition, Marks | "`color.line` fill over a `color.outlineDark` outline for both sides... there is no game, so no team colors apply" | With a save, team colors by side, the game's `matchupInk`. Without one, unchanged (Decision 7) |
| Main menu spec, Splash composition, Rejected | "real team colors on the diagram (it would imply a matchup that doesn't exist)" | Holds only without a save. With a save the matchup exists |
| Main menu spec, layout table, Right column | "`menu.splashArt`... the rest of the frame width, 48 px gap... height 0.68 times the width" | Full width under the band, 32 px gap, 55.3 / 122 of its width (Decisions 1, 4) |
| Main menu spec, art hidden when | "text size is 150% or more; the frame is narrower than 880 px; Canvas 2D is missing" (DESIGN.md: "its column is under 360 px") | Text 150% or more; the height-fit width F under 640 px; Canvas 2D missing (Decision 4) |
| Main menu spec, "During loading the art box is empty" | Empty box while loading | The neutral field, no marks (Decision 15) |
| Main menu spec, the 2026-11-15 amendment, trails | "A dotted `color.line` trail follows every mark (offense 70%, defense 45%)" | Each designed path draws on behind its mark in path style, by the mark's progress, as in a game; only the ball's flight is dotted (Decision 8) |
| Main menu spec, the 2026-11-15 amendment, reduced motion | "one still frame of shotgun play action against nickel Cover 3, finished" | The same call at the set, designed paths at full strength (Decision 14) |
| Main menu spec, Open 7 | "Continue note naming the save... not in this build" | Built here, as DESIGN.md's mini bug (Decisions 10, 11). Closed |
| DESIGN.md, The idea | "Off the grass the same diagram is drawn in chalk white on the dark: on the main menu, on the play cards, beside each team's call." | "...on the play cards and beside each team's call. The main menu shows the field itself." |
| DESIGN.md, Principle 2 | "On the field it is in team colors." | Add: "On the main menu with no saved game there is no team, so the marks and paths are `color.line` over a `color.outlineDark` ring." |
| DESIGN.md, Field, first line | "The field runs up and down the screen. The team with the ball always attacks up." | Add: "The one exception is the main menu, where the whole field runs left to right and the team with the ball attacks the other team's end zone, left or right, with no flip (Main menu)." (art-director: the attack-direction half added, since the second sentence is overturned too) |
| DESIGN.md, Typography, `type.wordmark` row | "The wordmark in narrow menu frames (under 720 px) and at 150% text or more" | "The wordmark when the main menu's band rule does not pick `type.hero` (Main menu)" (art-director: added, the row restated the old 720 px rule) |
| DESIGN.md, Field, End zones | "the defending team's name in `color.line`... upright" | Add: "On the main menu's turned field the name runs along the end zone, its baseline toward the goal line." |
| DESIGN.md, Main menu, `menu.wordmark` | "`type.wordmark` (may wrap) when the frame is under 720 px wide or the text scale is 150% or more" | The band rule in Decision 2 |
| DESIGN.md, Main menu, `menu.splashArt` | "the diagram in chalk on the stage... No turf, no end zone, no first-down line, no labels, no zones, no text. Ratio 0.68. Hidden when its column is under 360 px" | The DESIGN.md delta below |
| DESIGN.md, Main menu, Continue row | "when the save already records the score, teams and clock (no schema change; if it does not, the note stays as built)" | The save records them through its seeds and log; the worker reads them (Decision 11). The note is built |
| DESIGN_HISTORY.md, art-director 2026-11-15, items 3 and 5 | "Diagram marks and paths in `color.line`... no team color... Still holds"; "Art ratio 0.68, hidden under a 360 px art column... Still holds" | Superseded by this spec (art-director records it). Items 4 (no first-down line) and 6 (the still frame's play) still hold |
| main-menu.spec.test.ts and two others | See "Tests to add or change" | The tests move because the layout and the art changed, never to loosen a rule |

Not changed, and why: DESIGN.md "Do not add... background art behind menus" (the field sits below the menu, not behind it); Principle 9 "nothing moves while you read a menu" (DESIGN.md Main menu already names the splash as "the one loop in the app, and it is not on a game screen"); the 4-row cap; every row's label, key, reason and highlight rule.

## DESIGN.md delta

For art-director to review and apply. It replaces the whole "Main menu (menu mode)" section up to, not including, "### Pregame: the face-off". The one-line amendments above (The idea, Principle 2, Field first line, End zones, the `type.wordmark` row) go in their own sections. Applied by art-director on 2026-11-29, with the revision 2 changes (Continue note in `chalk`, draw-on by progress, the boundary band figure).

> ## Main menu (menu mode)
>
> - `menu.frame`: the full window on flat `color.bg`. Content frame centered, width `min(1040px, 100vw - 64px)`, padding 32 px. On the main menu it holds the band and, 32 px under it, the field (docs/specs/m2-main-menu-booth.md).
> - The band: two columns, top aligned, 48 px apart. Left, the brand: wordmark, accent bar, tagline, and the storage line when there is one. Right, `calc(400px * text scale)` wide: the rows, the status line, the footer keys. The band is one column, at most 640 px wide (brand, then rows), when the frame's inner width is under `(400 + 230) * text scale + 48` px, and always at text size 150% or more.
> - `menu.wordmark`: `type.hero` `chalk`, on two lines, "CLIPBOARD" over "FOOTBALL", left aligned, when the band is two columns and the frame's inner width is at least `(400 + 390) * text scale + 48` px; otherwise `type.wordmark` (may wrap). Live text.
> - `menu.rule`: the accent bar, 64 px wide and 4 px tall, `radius` 2 px, `color.gold`, 16 px under the wordmark. Main menu only.
> - Tagline: `type.body`, `chalkSoft`, 16 px under the accent bar.
> - Rows: as in Rows, straight on the stage, in the band's right column.
> - Continue row: when the save can be read, its note reads like a mini bug: a 12 px team swatch, the away nickname and score, then the home team's the same way, then the bug's own period and clock text, "Lanterns 7, Herons 10, 2nd 14:53" ("Final" at the end of a game), in `type.note` `chalk`, selected or not, because it states facts. Away first, the bug's order. The worker reads it from the save's seeds and answer log; there is no schema change.
> - `menu.splashArt`: the field, seen from the press box. The game's own field (Field), turned a quarter so it runs left to right, end line to end line plus a yard past each, sideline to sideline plus a yard each side (122 by 55.3 yards). As wide as the frame, and only as tall as the window leaves under the band; hidden when that makes it under 640 px wide, at text size 150% or more, or without Canvas 2D. No card, border, fill or shadow around it. Yard numbers upright on the screen in two rows; the midfield name upright; end zone names along their end zones, baseline toward the goal line. No line of scrimmage, first-down line or down tag.
>   - With a saved game: away's end zone on the left, home's on the right, each in its `team.<id>.endZone` color with its nickname; the home nickname at midfield; marks and paths in the matchup's colors.
>   - With no saved game: end zones in `color.turf` with no name, no midfield name, marks and paths in `color.line` over a `color.outlineDark` ring.
>   - The play: a newly generated snap each loop, a designed toy and never model output. The human's team has the ball first, then the teams alternate, each attacking the other's end zone from its own 35. At the set the call's designed paths show at full strength; at the snap they fade over `dur.base`, then each path draws on behind its mark as in a game (Marks, Draw-on), stopping where the mark leaves it, with nothing drawn off a designed path; at the whistle the paths show in full through the hold; the ball in the air leaves the dotted ball line. Nothing on it shows a score, spot, down, clock, label or result, and no mark enters an end zone. Reduced motion: one still frame, shotgun play action against nickel Cover 3 at the set, paths drawn. This is the one loop in the app, and it is not on a game screen.
> - Entrance (`menu.enter`): on the first show after the app loads only, the wordmark fades in and rises 12 px over 400 ms `ease.out`; the accent bar grows from 0 to 64 px wide over `dur.base`, starting at 200 ms; the rows enter as in Rows, "Menu change", starting at 240 ms. The field has no entrance; the loop's own fade brings the marks. Keys work from the first frame. Reduced motion: all of it shows at once.
> - Other menu screens (Settings, Controls, rosters, error screens): title in `type.screenTitle`, `chalk`, then 16 px of space, no accent bar, no field. Each group of content in one sheet (`color.surface`, 1 px `hairline`, `radius.lg`, padding 20 px 24 px).
> - Window too small: flat `color.bg` with `chalk` text in `type.body`, either mode.
> - Status text on any screen is words only. A raw storage key or id never prints; it goes to the log.

Contrast checks, Field, add one line: "Main menu field: the boundary band against the sideline margin 10.10 (9.73 or better in every simulation), the margin against the stage 1.78, decorative; end zone names on every slot 4.22 or better, 3.66 under deuteranopia (red), large text."

## Acceptance criteria

| # | Criterion | How it fails |
|---|---|---|
| MB1 | `index.html` as served: `#main-menu .menu-band` holds `.menu-brand` (the `h1.wordmark` "Clipboard Football", `.menu-rule`, `.tagline`) and `.menu-rows-col` ("Loading..."); `#top-bar` and `#layout` hidden; one `h1`. | Old structure, a second `h1`, or the HUD in the first paint. |
| MB2 | `menuLayout` gives exactly: 1440x900, 100%, band 300: two, hero, field 976. 1280x720, 100%, band 300: two, hero, field 714. 1280x720, 125%, band 375: two, small, field null. 900x700, 100%, band 300: two, small, field 670. 800x536, 100%, band 470: one, small, null. 1920x1080, 150%, band 500: one, small, null. Any size with `canvas2d: false`: field null. And the edges: at 100% hero iff W is at least 838; two columns iff W is at least 678; F of 640 shown, 639 hidden. | Any case different. |
| MB3 | `app.ts` sets the wordmark's `small` class, `band-one` and `no-art` from `menuLayout` only, and recomputes on resize, text-size change and `document.fonts.ready`. | A second rule for any of the three, or a stale layout after one of those events. |
| MB4 | `menuFieldView(976, ...)`: `s` = 8.0, height 442; the whole field from the left end line minus 1 yard to the right end line plus 1 yard is in view; with turn 90, field yard 0 (the offense's goal line) is left of yard 100 on screen; with turn -90, right of it. | Part of the field out of view, or the wrong direction. |
| MB5 | Neutral scene (`menuScene(null)`), painted: the only text is the yard numbers, 18 of them reading 10 to 50 to 10 in two rows, drawn upright; end zones filled `color.turf`; no stroke in `color.signal`; no line of scrimmage stroke (no `color.los` cased line across the field); marks and paths only in `color.line` and `color.outlineDark`. | A name, a line, or a team color. |
| MB6 | Matchup scene (a peek with Lanterns away and Herons home): the left end zone fills `TEAM_END_ZONE` of away's `matchupSlots` slot and says LANTERNS, rotated so it reads bottom to top; the right fills home's and says HERONS, top to bottom; HERONS at midfield in `color.midfieldPaint`, upright; the only other text is the yard numbers. End zone name size follows DESIGN.md's rule, within 1 px: 57 px for LANTERNS at 8 px per yard (the 5-yard cap height), 53 px for BADGERHOUNDS (the 0.8-width limit). | Swapped sides, a name in the wrong end zone or orientation, the wrong size, or extra text. |
| MB7 | Ink by loop: loop 0's offense is the save's `human` side, loop 1 the other, alternating; the offense's marks and paths use its `matchupInk` fill and ring, the defense the other's; away's offense attacks right, home's left. No save: `NEUTRAL_INK` every loop. | The wrong team on offense, the wrong colors, or the wrong direction. |
| MB8 | Over 120 seeds, every mark at every step is inside yards 10 to 80 of the offense's frame and inside the sidelines: no mark enters an end zone. The existing sim checks (same seed same play, calls vary, outcomes vary, lengths, pace, loop clock) still pass. | A mark in an end zone or off the field. |
| MB9 | One loop painted: during the set the designed paths draw at full strength (arrowheads, block ticks, defense end dots); after the snap they fade out over `dur.base`; then each designed path draws on in path style (offense 3 over 5.5 px, defense 2 over 4 px, solid), its drawn length never more than its mark's distance along it; no stroke is drawn off a designed path; from the whistle every path is drawn in full with its end cap; the only dashed stroke on the canvas is the ball's flight (`color.line`, dash 2, 5); no label, ring, flag, down tag or text from the play. | Dotted player trails, a pursuit or run-after-catch line, a path ahead of its mark, labels, or a second dotted line. |
| MB10 | The field is painted once per (width, device pixel ratio, scene): over 60 frames of a loop, the field's own text (yard numbers) is drawn once, and each frame copies the cached field. | The field repainted every frame. |
| MB11 | Peek: for a usable save the worker answers with both teams, the score, period, clock and final flag that resuming the same save gives at its first step; for an older or damaged save, `peek: null`; `this.game` (the worker's game) is the same object before and after. Time from request to answer for a finished game's save on the dev machine (budget 250 ms): measured 2026-11-29 by engineer in Node through vitest, not in a browser worker (the sandbox blocked the dev server), as the synchronous time of `Session.handle({ t: "peekSave" })` on the finished saves of games 31, 32 and 40 (170 to 198 answers): 10 to 48 ms warm, 32 to 122 ms cold (a fresh `prepare`, so the league is generated in the peek); test-writer measured 11 to 15 ms. Under budget, so the note keeps the score and clock. Not included: the worker's postMessage round trip and browser JIT warm-up. Details in docs/PERF.md. | A different score or clock than resume, a peek that starts a game, or over budget (Open 2). |
| MB12 | Continue note with a peek: text "Lanterns 7, Herons 10, 2nd 14:53" built with `periodText` and `clockText`; "Lanterns 21, Herons 24, Final" for a final save; two 12 px swatches with the inset ring, `aria-hidden`; the note's text in `chalk` whether or not the row is selected; the button's accessible name contains the note; each team group `white-space: nowrap`. No peek: Continue as built. | Different text from the bug, a swatch read aloud, the note in `chalkSoft`, or a note without a peek. |
| MB13 | The field changes from neutral to the matchup only before the first loop or at a loop boundary; if no peek arrives 1 s after `ready`, the first loop starts neutral. | A color or name change mid-play, or no marks for longer than 1 s after the check settles. |
| MB14 | Entrance: on the first show after load the wordmark, bar and rows animate as `MENU_ENTER` says; no animation runs on `.menu-art-col` or `#menu-art`; keys act on the first frame. Reduced motion: none of it, and the canvas shows the still set frame of `SPLASH_CALL` with no `requestAnimationFrame` call. | The field animates, keys wait, or a loop under reduced motion. |
| MB15 | The contrast test recomputes the figures in "Contrast and colorblind checks" with the full method (boundary band against the sideline margin 10.10 and 9.73 or better; end zone names 4.22 typical, 3.66 deuteranopia, both 3:1 or better). | A figure off by more than 0.01, or under 3:1. |
| MB16 | The repo's no-gradient check still passes (no CSS gradient function, no canvas gradient call). | A gradient. |
| MB17 | At 1280x720 and 800x536, text 100% and 200%, no element in `#main-menu` has `scrollWidth > clientWidth`; every row is reachable by Tab; the footer is visible (MM13 at the new layout). | Horizontal clip or an unreachable row. |
| MB18 | Every existing portrait field test passes unchanged: `turn` absent or 0 paints the same operations as before this change. | Any game field test moves. |
| MB19 | With turn 90, every mark's shadow pass has `shadowOffsetY` 2 and `shadowOffsetX` 0 (shadows fall down the screen). | A sideways shadow. |
| MB20 | MM5 to MM8, MM18, MM20 to MM23 pass unchanged: four rows, keys, reasons, the opening highlight, the storage line once, the cap. | Any row behavior changes. |
| MB21 | Manual, engineer screenshots reviewed by art-director: the main menu at 1440x900, 1280x720, 900x700 and 800x536, at 100%, 125% and 200%, with a save (an orange and a red team, and a pair with a dark-tier team) and without, in grayscale and the three simulations; a still under reduced motion. | Not reviewed. |
| MB22 | Playtest: Joseph opens the game cold, with and without a save, and says whether it now reads as "something nice". In the playtest log. | Not run. |

## Tests to add or change

None is weakened. Each change follows a rule that moved, and says which.

| Test | Change | Criterion |
|---|---|---|
| main-menu.spec.test.ts, "MM12 as amended by DESIGN.md: when the splash art shows" (7 tests: 1280x720 at 100 and 125, 150 and 200 hidden, no Canvas 2D, the 976 and 1086 px edges, 800x520, very wide window) | Replaced by the `menuLayout` table. The art no longer sits in a column, so the column-width edges no longer exist; the three hide conditions stay (150%+, too small, no Canvas 2D), the size test becomes the height-fit width | MB2 |
| main-menu.spec.test.ts, "splash view: ..." (`width 360/488/700: height 0.68...` and "the scene: ball at OWN 35, no first-down line, no team names") | Replaced by the landscape view and scene tests. The no-first-down-line rule stays and gains no line of scrimmage; "no team names" stays for the neutral scene only | MB4, MB5, MB6 |
| main-menu.spec.test.ts, "MM16, DESIGN.md Main menu: what the splash actually paints": "no text but the yard numbers..." and "marks and paths for both sides in color.line over color.outlineDark" | Kept for the neutral scene; a matchup case added that allows exactly the two end zone names and the midfield name, and exactly the two teams' colors | MB5, MB6, MB7 |
| main-menu.spec.test.ts, "Live splash": "11 a side, all finite, nobody leaves the picture" | Same assertion, the new box (yards 10 to 80) | MB8 |
| main-menu.spec.test.ts, "Live splash": "no field: no turf fills and no text; at the snap no trails, later dotted trails in color.line" (expects 23 dotted strokes) | Replaced: the field is drawn (cached), the designed paths draw on by progress in solid path style, the only dotted stroke is the ball's | MB9, MB10 |
| main-menu.spec.test.ts, other blocks (CSS frame, wordmark 96/56, rule, titles, tagline, scaling, too-small, `.menu-art-col` no card, mode, MM5 to MM10, MM16 template frame, MM18, MM19, MM23, saveSettings, the other Live splash tests) | Unchanged | MB18, MB20 |
| front-door.test.ts, "the hero wordmark is two lines... 56 px under a 720 px frame or at 150% text" | Keeps its first and third expectations (the two spans, `display: block`); the regex on `window.innerWidth - 64 < 720` becomes "the class comes from `menuLayout(...).hero`" | MB3 |
| prime-time-chunk4.spec.test.ts, "small exactly when the frame... is under 720 px wide or the text scale is 150% or more" | Replaced by the hero cases in the `menuLayout` table (still small at 150%) | MB2 |
| broadcast.spec.test.ts, "no field shadow on the splash either" | Same assertions on the new landscape view | MB16 |
| selection-scroll.spec-check.test.ts (fake App with `splashLoop`) | May need the new private fields (the peek) on its fake; no assertion changes | none |
| New: field turn tests (in field-paint.test.ts or a new file) | Portrait unchanged, landscape geometry and text orientation, shadows down the screen | MB4, MB18, MB19 |
| New: worker peek test (session) | Peek equals resume's first step; null on older and damaged; game untouched | MB11 |
| New: Continue note test (screens and DOM) | Text, swatches, accessible name, wrapping groups | MB12 |
| Contrast test (under-the-lights.spec-check.test.ts or a new block) | The new figures | MB15 |

## Art slots

No new slot. `menu.splashArt` keeps its id (DESIGN.md: slot ids are stable once approved) and changes its drawing. Reused: every `field.*` slot, `mark.offense`, `mark.defense`, `ball`, `path.offenseRoute`, `path.defenseRoute`, `path.block`, `path.ball`, `hud.teamSwatch`, `hud.playMenu*`, `menu.frame`, `menu.wordmark`, `menu.rule`, `menu.enter`. docs/ASSETS.md: update the `menu.splashArt` row's notes when built.

## Found on the way (outside scope, for DESIGN.md "Still open")

Reading the bundled `barlow-condensed-latin-700-normal.woff2` for Decision 2: its OS/2 cap height is 700 units of 1000, so the 0.70 em DESIGN.md assumes is right for the 700 weight. Its default digits are proportional (advances 284 to 484 units); I did not check whether it has a `tnum` feature. Art-director may want to close the first item and keep the second open.

## Open

1. **The first visit (Joseph).** A new player has no save, so sees the neutral field: grass end zones, white marks. The mockup's color is what returning players see. If you want color on the very first screen too, the honest way is to show the matchup Quick play will start: the menu rolls Quick play's seed when it shows (instead of when you pick it), and the field and a note under Quick play name those two teams. Same randomness, one small change to Quick play. My recommendation: ship neutral now, and decide after you've seen both on screen.
   - Decided by Joseph, 2026-11-29: neutral field on a first visit. Quick play is unchanged.
2. **If the peek is slow (lead, then Joseph).** Only if MB11 misses its 250 ms budget. Two ways out: show the teams only (they come from the seeds, no replay) and leave the score and clock out of the note; or store a small summary (teams, score, period, clock) in the save at each dead ball, which is a schema change and needs your yes.
   - Decided by Joseph, 2026-11-29: if MB11 misses its budget, show the teams only (no score or clock). No schema change.
3. **A finished game's save (engineer to verify, carried from main menu spec Open 6).** The note says "Final" for it. Whether Continue should still be offered for a finished game is unchanged and still unverified.
4. **Art-director sign-off on screenshots:** the 640 px minimum field width; 22 tracks in path style during the live play (if it reads as too busy, the fallback is no tracks, only the set's designed paths and the ball's dotted flight); the 400 px rows column and the 32 px field gap; the neutral field's empty end zones.
   - Answered on paper by art-director, 2026-11-29. The screenshot check (MB21) still decides.
   - 640 px minimum: approved. At 5.25 px per yard every fixed floor still fits inside the field (24 px numbers inside their 4-yard inset, 28 px end zone names inside a 10-yard end zone, 14 px marks); under it the floors outgrow the grass. A higher floor would hide the field on 1280x720 whenever the band runs past about 315 px. Screenshot check: the formation at 900x700 (F about 670) still reads as a formation, not a cluster.
   - Tracks: neither option as written. The live play uses the game's draw-on rule (Decision 8 as revised): the designed paths draw on by each mark's progress and stop where he leaves them; no pursuit lines. It keeps the mockup's picture, uses only lines the game already draws, and caps the strokes at the call's own paths. Fallback if it still reads as busy at gameplay speed: the spec's fallback (set paths only, then the ball's dotted flight).
   - 400 px rows column: approved. Screenshot check: the Continue mini bug will often wrap to a second line at 400 px (about 430 px needed for "Lanterns 7, Herons 10, 2nd 14:53" on one line); Decision 10 already wraps between groups, and that is acceptable. Do not widen the column to avoid it.
   - 32 px field gap: approved. It is on the spacing scale and smaller than the band's 48 px column gap, so the band and the field read as one composition. Screenshot check: at 1280x720 the field (about 714 px) is narrower than the band (976 px) and centered under it; if the uneven edges read as a mistake against the wordmark and rows, that is a note for the next revision, not a blocker.
   - Neutral empty end zones: approved. Flat `color.turf` with no name is the field's own "no team known" state, it invents no matchup, and the goal line, boundary band and goal posts still say "end zone". Screenshot check: in grayscale the end zone and the first 5-yard band (both `color.turf`) still read as two areas because of the goal line.

Everything else in this file is final.
