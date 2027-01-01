# M2: Game Day UI

Status: DRAFT for build (designer, 2026-12-26). Request: Joseph, 2026-12-25, "take another run at the ui and make it seem more liek a AAA studio made it". Look and layout only: no sim, `engine/` or `data/` change, no new dependency, font or asset file.

**Problem.** The game reads as a well kept web app: rounded cards floating on black, 40 to 60% of the window empty, facts at body text size, menu rows that look like form options.
**User.** Joseph, on a desktop browser, picking a call every 10 to 20 seconds. The screen must say where he is on the field and what he can call without reading.
**Read order, every screen.** 1. The one big fact (down and distance, score, or title). 2. The field, or the team slab. 3. The commands. 4. Notes and keys.

Paths below are under `packages/app/src`. Line numbers are at commit 607297f.

## 1. Modes and scope

| Mode | Root attribute | When | Gets |
|---|---|---|---|
| Phone | none new | `layoutModeNow` stacked or short | Nothing changes |
| Desk | `html[data-stage="desk"]` | `layoutModeNow === "desktop"` (800x536 and up) | Skin: sections 2, 3, 5, 9, 10 and the split frame at desk sizes. Calling and play screens keep today's layout |
| Wide stage | `html[data-stage="wide"]` | desk, window at least 1200x700, text size at most 125% | Everything |

- **GD1.** New pure `wideStage(width, height, textScale): boolean` in `ui/layout.ts`: `width >= 1200 && height >= 700 && textScale <= 1.25`. `App.onResize` (app.ts:4849) sets `data-stage` to `desk` or `wide` (and removes it on phones and the too-small screen) next to `layout-stacked` and sets `this.desk` and `this.wide`; changing the text size setting runs the same code. Either field undefined reads as false, so apps built in tests without `onResize` keep today's DOM. The window size is still read only in `layoutWindow()`.
- **GD2.** `layoutFor`, `layoutMode`, `playStage`, `boardLayout`, `callingContent` and `estimatedCardsRow` keep their signatures and results. Wide math lives in a new file, `ui/stage.ts`.
- **GD3.** All new CSS goes in a new file, `game-day.css`, imported in `main.ts` right after `styles.css` (main.ts:3). Every selector starts with `html[data-stage]` (both) or `html[data-stage="wide"]` (wide only). `styles.css` is not edited. The attribute is never set with `layout-stacked` or `layout-short`. (Appending to `styles.css` fails `phone-menus.test.ts`, "every rule is under a phone class", which reads its last chunk to the end of the file.)
- **GD4.** `--display-k` on the root, set by `onResize` in the wide stage from window height: 1 under 960, 1.15 from 960, 1.5 from 1300. Every display size marked "k" is `calc(Npx * var(--text-scale) * var(--display-k))`; every other new font size is `calc(Npx * var(--text-scale))`. No `vw` or `vh` (use `cqw` inside a container, as marked).

Why an attribute, not classes: PH37 pins the root to three layout classes. Why scoped at all: the 47 test files that read the CSS and layout pin bare selectors and the layout functions. Scoping leaves both alone. Rejected: editing the base rules and re-pinning tests, which puts phones at risk for no visible gain.

## 2. Shared skin (desk and wide)

- **GD5. Radii.** `html[data-stage] { --radius-sm: 2px; --radius-md: 3px; --radius-lg: 4px; }`. Pill stays 999. `:root` and `RADIUS` (tokens.ts:90) do not change, so phones and the chips painted on the field canvas keep theirs. Docked panels, slabs, strips, rows and cards in the wide stage: radius 0. Why scoped: `:root` at 2/3/4 broke 14 tests, nine of them about on-field chips this work has no quarrel with.
- **GD6. Seams.** Neighbors touch with a 2 px `var(--bg)` gap. No margin or shadow between docked parts. Overlays (player card, menu over a draft room) keep `shadow.3`.
- **GD7. Slab.** One class, `.slab`: `background: var(--team-fill); color: var(--team-ink)`, both set inline from `this.inks(...)` fill and outline as `pickTeamBody` does (app.ts:10310). No gradient, no opacity on text. Where a slab meets another slab or `bg`, the seam is the edge; on the dark navy and black teams add the tier's inset ring (`--chip-ring-light` or `--chip-ring-dark`) as the bug plates do. Slabs and the split frame's title column are `container-type: inline-size`, so every `cqw` below measures its own column.
- Outline on fill measures 5.06 to 15.44 for all eight slots, so any text size is safe on a slab. `chalkSoft` is never used on a slab.
- **GD8. Focus, names, keys.** Focus rings, tab order, `aria-label`s, roles and key handling are unchanged. DOM order is unchanged wherever this spec places things with CSS.

## 3. Commands (menu rows)

Applies to `.row` in `rowsGroup` (app.ts:9395) and `screenRows` (9412), all desk screens except the clipboard and the draft and franchise tables.

- **GD9.** Label: display 700, caps, letter-spacing 0.01em. Wide 28 px; desk 22 px. One line, no truncation; a label that does not fit steps to 22 px (`QUIT TO MAIN MENU` is 193 px at 28, so only narrow desk columns need it).
- **GD10.** Row height: wide `flex: 0 1 60px; min-height: 48px` (times k above 960 tall); desk stays 48. Rows touch, 2 px seam drawn by `.row::after` (`position: absolute; inset: auto 0 -2px 0; height: 2px; background: var(--bg)`). Not a border or box-shadow: tests forbid both on selected rows, and the travelling `.row-hl` sits behind the rows.
- **GD11.** Order in the row: key hint, label, note. Padding 0 20 px; key hint to label 16 px. Key hint 24 px square, Inter 600 13 px, `chalkSoft`, 1 px `hairline`, no fill. Note: `margin-left: auto`, right aligned, Inter 15 px `chalkSoft`, one line.
- **GD12.** `rowButton` (app.ts:9166) builds a note as `span.note > [span.paren "("], text, [span.paren ")"]`, and `.reason` the same way. `html[data-stage] .paren` is clipped to 1 px (`position: absolute; clip-path: inset(50%)`), not `display: none`, so `textContent` and accessible names are unchanged. Phones and the clipboard still show the brackets.
- **GD13. States.**

| State | Look |
|---|---|
| Rest | Panel `surface`, label `chalk` |
| Highlighted (keyboard or pointer) | Today's fill, 6 px `gold` bar at the left edge full row height, key hint in `gold`. No ring, glow or inverted slab |
| Pressed | Today's `.pressed`, `dur.fast` |
| Off | Label and key `chalkSoft`, reason right aligned in the note's place. Still focusable, as today |

`chalkSoft` on the highlighted row is 5.18:1, on `surface` 7.07:1. Gold on the highlighted row is 7.31:1.

- **GD14. Play cards** (`cardGrid`, app.ts:5841), wide: the grid fills the space between the crumb and the text rows, 2 px gaps, square. Columns: 3 when the window is under 860 px tall, else 2. The last card spans what is left of its line. Each card: art on top filling the height left (`cardSvg` with `preserveAspectRatio="xMidYMid meet"`, minimum 64 px), then the name, display 700 caps 24 px k (20 px in 3 columns), up to two lines, then the personnel line 13 px. Key hint top left. Selected: the row's fill and gold bar on the left edge. Text rows (Back, Same call, Timeout) stay under it as commands at 48 px.
- **GD15.** If the art would fall under 64 px, `compact()` (app.ts:5630) returns true and the list form shows, as it does today on small windows. `gridColumns` reads `offsetTop`, so arrow keys follow the new grid; the spanning last card is reached from every column above it.

## 4. Calling screen, wide

Same scale, left edge and top edge for the board and the play screen's field. At the snap the grass stays put and only the right side changes. This is what makes it feel like one stage instead of two pages. (Near-square windows such as 1280x900 are the exception: the 440 px panel minimum makes the board narrower than the field, so the grass grows at the snap.)

- **GD16.** `stage.ts`: `callingStage(l: Layout, scrub: boolean): { boardW, boardH, panelX, panelW, sB }`.
  `boardW = min(l.column.width, l.field.width - 440)`, `sB = boardW / 55.3`, `panelX = boardW + 2`, `panelW = width - panelX`, `boardH = height - 64 - 40 - 48 - (scrub ? 44 : 0)`.

| Window | Board | Panel | Window | Board | Panel |
|---|---|---|---|---|---|
| 1200x700 | 703 | 495 | 1440x900 | 924 | 514 |
| 1280x720 | 725 | 553 | 1920x1080 | 1123 | 795 |
| 1366x768 | 778 | 586 | 2560x1440 | 1521 | 1037 |
| 1280x900 | 840 | 438 | 1200x1000 | 760 | 438 |

- **GD17.** `.panel.screen` in the wide stage: no max width, no padding, no centering; grid columns `boardW` and `1fr`, 2 px gap. Left column, top to bottom: board, last play strip (48), scrub strip (44, when shown today), legend strip (section 10) under both columns. Right column: header slab, tracker strip, command panel filling the rest on `surface`. No `bg` shows except seams.
- **GD18. Board.** `fitBoard` (app.ts:9551) takes `callingStage` instead of `boardLayout` when `this.wide`. `boardViewOf` (board.ts:28) gains an optional last parameter `yards = BOARD.yards`; wide passes 55.3 so the sidelines land where the play screen draws them. Canvas square, no border.
- **GD19. Header slab.** `situationPlate` (app.ts:10035) gets `.slab` in the user's team color and `container-type: inline-size`. Down and distance (`.sit-dd`) display 700, `min(96px k, 21cqw)`, line height 0.9; 80 px in place of 96 under 760 px tall. Text over 10 characters ("Safety kick") uses `16cqw` and may wrap. Second line: spot (`.sit-spot .sit-yard`) display 700 34 px k at the left, `.sit-side` ("You're on offense") Inter 600 17 px at the right, same baseline. Padding 12 px 20 px. The side glyph stays, 28 px, top right.
- "3RD & GOAL" is 4.22 em wide: 390 px at the 438 px panel, inside the 398 available.
- **GD20. Tracker strip.** `driveTracker` in a 40 px `surface` strip under the slab, padding 0 20 px, drive line at the right. Under 800 px tall it hides on card steps, and at text over 100% (the slab still carries the spot). The line score plate at a period end takes the same strip and may grow.
- **GD21. Command panel.** `.ov-menu`: crumb line 36 px (`section-label`, 20 px side padding), rows or cards, then the status line pinned at the bottom, 28 px. Rows start at the top and leave plain `surface` below. Content is at most 1040 px wide, left aligned; the `surface` runs to the edge.
- Height at 1200x700: 596 under the bug and above the legend, less 126 slab, 40 tracker, 36 crumb, 28 status, leaves 366: seven rows at 50 with seams. This is the tightest case and it fits.
- **GD22.** `fitCallCard` (app.ts:9629) in wide compares the panel's `scrollHeight` and `clientHeight` instead of the board's 16 px row gap. If it still overflows (long challenge text at 125%), the panel scrolls; the header and legend stay.
- **GD23. Last play strip.** `.ov-report`, `surface`, padding 0 20 px: label 13 px `chalkSoft`, result display 700 26 px `chalk`, `D Details` at the right. One line; long text wraps and the strip grows, taking the height from the board. Drive summary (`.drive-summary`) sits above it in the same style. Before the first play: "No plays yet." in the result's place.
- **GD24. Motion.** The slab's down change keeps today's `.sit-dd-old` swap. On entering the calling screen the command panel uses `push-in` over `dur.screen`; the board does not move. Reduced motion: cut.

States: every request kind today (offense, defense, kick, try, continue, challenge, timeout) uses this frame; `.lineup` text sits between crumb and rows at 17 px. Waiting for the engine: rows leave, status reads as today, the slab and board stay. Coin toss: section 7. Desk under the wide stage: today's calling layout with sections 2, 3, 5 and 10.

## 5. Score bug (desk and wide)

- **GD25.** `renderTopBar` (app.ts:8954) markup is unchanged. `html[data-stage] .top-bar`: `surface` fill across the whole window, padding 0, height 64. `html[data-stage] .bug`: 64 px tall, flush top and left, radius 0, no ring or shadow. Segments touch with 2 px seams. A 2 px `bg` seam under the bar.
- **GD26.** Wide type: team name 28 px, score 56 px, clock 30 px, down 32 px, period 18 px. Not multiplied by k (the bar is 64). At desk sizes today's type stays.
- **GD27.** `fitTopBar` (app.ts:9111) runs as today. Wide type rules carry `:not()` guards for the `fit-*` steps that set the same property, so a fit step always wins. Score, clock, down and both names are never hidden.
- **GD28.** In menu mode the bar stays hidden, as today.

## 6. Play screen, wide

- **GD29.** The field is `l.column`, flush left (not `playStage`'s centered column), in both `fieldLayout` (app.ts:4100) and the rail. When `l.width - l.column.width < 300` (1200x1000, for example) today's stage is used, with no rail. New `playStageWide(l): PlayStage` in `stage.ts`: `column = l.column`, `rail = { left: column.width + 2, top: 64, width: rest, height: full }`.
- **GD30. Matchup.** New method `matchupRail(r)` called from `renderRail` (app.ts:9128) when `this.wide`; it returns `div.matchup` holding two `.slab.matchup-side`. The defense's slab is on top and the offense's at the bottom, as they line up on the grass; DOM order stays you first, CSS `order` places them. They split the rail's height less the key strip evenly, 2 px seam. `renderRail`'s `show` line, `railKey` check and `rail-play` branch stay for desk.

| Part of a slab | Size | Notes |
|---|---|---|
| Side glyph and "You" or "They" | 17 px 600 | Top line. Padding 20 px |
| Call | display 700 caps, `min(56px k, 11cqw)`, up to 2 lines | Text after "You: " or "They: ", without the final period |
| Play art | Fills the height left, at least 120 px, else dropped | `cardArt` and `cardSvg`, `currentColor` = the slab's outline color |

- **GD31. Timing.** `railPlay.phase` drives it as today. `"pre"`: both slabs show the team nickname in the call's place, no glyph, no art, no call. `"snap"`: call and art appear together, `wipe-in` over `dur.wipe`; reduced motion: cut. The DOM holds no call text or art before `"snap"`.
- **GD32. Art source.** Where `railPlay` is set (app.ts:4639) store the event's `offense` and `defense` ids with it. A small helper turns them into `{ counts, side, unit, call }` as `recentCallCounts` does (app.ts:5812). No formation or package (kneel, spike, kick): no art.
- **GD33. States.** Kick or try with one call: the other slab keeps its nickname. A play your auto defense called: "You (auto)" on your slab's top line. Auto defense run (`runLines`): the opponent slab shows the first line at 17 px and the result line in the call's place; yours shows your nickname. Keys (`.rail-keys`): 40 px strip at the rail's bottom, section 10 style.
- **GD34.** The live region text and `aria-label="This play"` stay on `.matchup`. The player card (`playCardPlacement`, overlay.ts:190) opens over the rail at `min(440px, rail width)`.

## 7. Hero screens, wide: pregame, coin toss, halftime, final

- **GD35.** Band: the existing face-off (`faceoffBand`, `faceoffHalf`, 12 degree straight seam) at full window width, flush under the bug (or to the window top in menu mode), radius 0. Set `--fo-h` inline: pregame, halftime and final `clamp(300, 44% of height, 520)` px. The seam is today's shape, not slanted type.
- **GD36.** Halftime and final: scores display 700, `min(200px k, 60% of --fo-h)`, one each side of the seam; nicknames 40 px k above; "HALFTIME" or "FINAL" (or "FINAL, OT") in a `bg` block on the seam, 28 px. `scoreHero` (app.ts:4502) keeps its count-up and still form.
- **GD37.** Pregame: city 22 px, nickname `min(120px k, 13cqw)` through `fitFaceoffNames`, VS disc unchanged.
- **GD38.** Under the band: content left (tape, stats, win probability chart, line score) on `bg`, scrolling inside; command panel docked right, width `clamp(440px, 38%, 640px)`, `surface`, full height to the legend. Same widths as section 8.
- **GD39. Coin toss** (`situationPlate` with `state` null): the band runs from the bug to the legend. Choice block, `surface`, 560 px wide, bottom center, square, 2 px `bg` edge: "COIN TOSS" 56 px, then the commands. VS disc centered at 36% of the height; nicknames above it, never behind the block.
- `startIntro` (app.ts:4437) reads plate positions; it must land on the new ones. New builder `heroFrame`, used by `panelContent` (9427) and `menuFrame` (7734) only when `this.wide`.

**Sentences are not in caps (Joseph, 2026-12-27: "way too much all caps text", then "it's fine for short stuff and headline, but there were sentences").** Where this spec says caps for commands (GD9), titles (GD40) and the call in the matchup rail (GD30), text that ends in . ? or ! or has seven words or more with no colon or comma ("Same call: Under center, Play action pass" is a label) is sentence case (`isSentence`, ui/text.ts), and one such command puts its whole list in sentence case. The hub's place line (GD45) and the penalty choices are always sentence case. A sentence title takes line height 0.95.

## 8. Split frame: settings, controls, game pace, pause, new franchise, franchise entry, notices

- **GD40.** New builder `splitFrame({ title, body, status, commands, footer })`, used by `panelContent` and `menuFrame` in desk and wide for: `settings`, `gamePace`, `controls`, pause, `franchise`, `franchiseNew`, `franchiseReplace`, `franchiseRoute`, `saveError`, `franchiseSaveError`, `simError`, `notice`, and `backup` and `loadConfirm` (GD61 to GD66). It replaces the 640 px centered frame for these in desk mode. Its root in menu mode keeps the class `menu-frame` (the push-in and push-back use it). DOM order: title, body, commands, status, footer.

| | Wide | Desk |
|---|---|---|
| Commands column (right) | `clamp(440px, 38%, 640px)`, full height, `surface` | 55% |
| Title column (left) | The rest. Padding 40 px | 45%. Padding 24 px |
| Title | display 700 caps `min(160px k, 20cqw)`, line height 0.85, words wrap | `min(72px, 20cqw)` |
| Help or status text | 17 px, at most 44 characters wide, under the title | 15 px |

- **GD41. Title column color.** In a game: `.slab` in your team's color. In menu mode: the menu field (section 9) with title and help on one opaque `bg` block, 24 px padding, so text never sits on grass.
- **GD42.** Rows start at the top of the commands column. Controls: its key table takes the commands column and scrolls; Back stays pinned under it. Longest title word, "FRANCHISE", fits at `20cqw`.
- **GD43. Reading screens** (`details`, `box`, `log`, `roster`, `card`, `ratingDetail`), wide: title 56 px at the top left, content in the left column at up to 1040 px and scrolling, commands docked right at 440. Desk: skin only.
- **GD44. Pick your team** (`pickTeamBody`, app.ts:10287), wide: the left column is one slab in the highlighted team's color, set on `.team-side`. City 28 px, nickname `min(200px k, 17cqw)`, then the team's lines and rivals in the outline color, 20 px. Team list docked right, scrolling if needed. Color changes with the highlight at once, no tween (a crossfade between team colors passes through colors nobody owns).
- **GD45. Franchise hub, wide:** a hero screen (GD35, GD38). This week's face-off across the window, the week or round in the block on the seam. Under it on the left the status line, then your record and standing, the division table (the conference seeds in the playoffs) and the playoff line; the commands docked right, alone in the dock (seven rows leave a 720 px window no room for a line under them). With no game to show (bye, your game final, season over, season complete) the band is one slab in your team's color with the nickname and record, and the state's line leads the content, over the status line; with the season complete the status line leads, across both columns. Choices, order, names and keys do not change. Desk keeps the older layout with the skin.
- **GD45a. Draft room and franchise tables:** skin only: radii, seams, section 3 label type on non-table rows. No column width changes. On the wide stage the draft bug is the score bug's strip, 64 px, flush and full width, and the key legend runs edge to edge; the board takes the height that frees.
- **GD45b. Controls, wide:** the commands column is 55% and the keys read down two columns.

### Back up and Load confirm (added 2026-12-27; GD61 to GD66, because GD52 to GD60 were taken)

Joseph asked for the desktop look on these two screens (`backup`, `loadConfirm`). They join the split frame, desk and wide. Words, choices, keys and starting focus stay as in `m4-save-backup-design.md`. Phones keep their current markup and CSS.

- **GD61. Frame.** Both ids go in `SPLIT_SCREENS`, and the 640 px sheet stays for phones only. Everything there is to read goes in the title block, in today's order: title, verdict, the two franchises, the file's game, the version warning, what is lost. The dock holds only the rows, with the status line at its foot. The verdict stays out of the dock because there it would push the rows down and split the text in two. The legend is the full-width strip.
- **GD62. Title.** Back up keeps the split title (GD40): "BACK UP TO A FILE" takes two lines at most. Load confirm, both titles, uses `min(72px k, 12cqw)` wide and `min(40px, 12cqw)` desk, times the text size. Here the verdict is the news, not the title, and at GD40's size BADGERHOUNDS does not fit the column.
- **GD63. Text.** 17 px k wide, 15 px desk, line height 1.4, `chalk`. Leads and the two headings are weight 600. Paragraphs are at most 44 characters wide, except the verdict and the pair, which take the block's full width. The pair sits side by side, 24 px apart, when each side gets 13.5em or more; otherwise Here now is over In the file, 16 px apart. No team color, swatch or slab: both copies are often the same team, so color would say nothing about which is which, and the verdict already does.
- **GD64. Overflow.** Only the title column scrolls; the rows, status and legend stay put. The column (`.sf-head`) on these two screens is a focusable region named "[title], details" and scrolls like other framed content (ruling 21). When it overflows, a 10 px bar in `chalk-soft` always shows (Chrome and Safari), because a Mac hides scrollbars and the last line is the one about loss. Load confirm opens with it at the top and focus on Back, and a pointer at rest never takes the highlight from Back: only a real move does, also after a redraw or a failed write. It returns to the top when the comparison is redrawn from new facts, not on other rebuilds.
- **GD65. States.**
  - *No franchise here:* no verdict, no Here now, no "Only a backup file..." line. In the file stands alone, at most 44 characters wide, with no empty column. Rows: Load it, Back.
  - *What's here won't open:* no verdict; both sides show, with the existing words.
  - *Refused file:* Load confirm never opens. The message is in the status line of the screen he picked from, already a split frame.
  - *A wait, a failed write, or "What's here has changed":* the status line at the dock's foot, wrapping upward as needed. Text and rows do not move, and a waiting row looks as it does today.
- **GD66. Passes when:**
  1. `stageFrameKind` gives `split` for both ids, desk and wide. On a phone the DOM of both screens is unchanged.
  2. DOM order is `h1`, `.load-verdict`, `#load-here`, `#load-file`, the other lines, `.rows`, `.status`, `.panel-foot`, with one of each. The rows group's label is still `groupLabel()`, and Back on Load confirm still has `aria-describedby="load-here load-file"`.
  3. With the longest content (Badgerhounds, older by season, a conference championship game, unsaved, version warning), Load confirm at 100% text shows everything with no scroll at 1200x700, 1280x720 and 1440x900. So does Back up.
  4. With the same content, at 800x536 at 100%, and at 200% at 800x536, 1280x720 and 1440x900, the title and the whole verdict show on opening, the title column scrolls to its last line by keyboard alone, and every row shows without scrolling.
  5. At every GD55 size and 100% to 200% text, no word of either title is cut or broken, and nothing scrolls sideways.
  6. Load confirm opens on its last row, and Enter there writes nothing. With nothing here, `.load-sides` has one child.
  7. The new CSS passes GD59's scan: no gradient, blur, glow or slant, and gold only on the cursor and signals.


## 9. Main menu

- **GD46.** The clipboard is unchanged: markup, brown, paper, clip, play loop, fit, and no new shadow in its CSS.
- **GD47.** New `ui/menu-field.ts`: `menuFieldView(w, h)` (pure) and `paintMenuField(canvas, ...)`. `App` creates one `canvas.menu-field`, `aria-hidden="true"`, `pointer-events: none`, inserted before `#main-menu` by code; `index.html` is not touched. It shows only in desk menu mode, on the clipboard and split frame screens.
- **GD48.** Drawn with `drawField` (field.ts:269), portrait: `s = max(w / 55.3, h / 50)`, field centered both ways with the 50 at the window's middle. Stripes, yard lines, hashes, numbers. No end zone names, midfield name, line of scrimmage, line to gain, tag or players.
- **GD49.** Static: painted on entry, resize and fonts ready. No loop, no parallax, no dimming layer. If the canvas has no 2D context the background is `turf` flat.
- **GD50.** `#main-menu` gets `.on-field` (transparent background) while the canvas shows. The board's edge: a flat rectangle offset 10 px right and 12 px down in `color.clipShadow`, painted on this canvas from the board's box. Brown on turf alone is 1.54:1; on that shadow 2.34 to 2.57, and the paper, which carries the screen, is 7.96:1. The board is not a control, so 3:1 does not apply to its edge.
- **GD51.** Text that sat on the dark around the clipboard (status, storage line, legend) moves onto the legend strip or an opaque `bg` block. No text on grass.

## 10. Key legend

- **GD52.** `.panel-foot` (built in `footer`, app.ts:10201): one 40 px strip on the window's bottom edge, full width, `scoreBox` fill, padding 0 20 px, key hints 13 px, 20 px apart. On the play screen the strip covers the rail only (the field runs to the bottom edge).
- **GD53.** Never two lines: `.keys-line` is `flex-wrap: wrap; height: 24px; overflow: hidden`, so whole keys drop from the end. The order today is already priority order (Arrows, Enter, D, L, M, A, then scrub keys); the mark label legend sits at the right and is hidden first, under 1100 px. Dropped text stays in the DOM, and every key is on the Controls screen.
- **GD54.** `keyLegend` (app.ts:8129, draft and franchise) holds focusable buttons, so nothing there is dropped: it takes the strip's fill and type, and may wrap.

## 11. Checks

- **GD55.** At 800x536, 1024x700, 1199x800, 1200x700, 1280x720, 1366x768, 1440x900, 1920x1080, 2560x1440: no page scroll, no clipped or overlapping text, no `bg` area over 5% of the wide calling screen. At 100%, 125% and 150% text.
- **GD56.** Resizing across 1200x700 in either direction, mid menu and mid play, keeps the highlight, focus and play position.
- **GD57.** Keyboard only: every screen reachable and dismissible as today. Accessible names of rows match the names before this change (snapshot them first).
- **GD58.** Text 4.5:1, display 24 px and up 3:1, for all eight teams, both tiers.
- **GD59.** New tests: `wideStage` at each edge (1199, 1200, 699, 700, 1.25, 1.26), the GD16 table, `playStageWide`, `menuFieldView` centering, no call text in the rail in `"pre"`, `.paren` text kept, and a scan of `game-day.css`: every selector scoped, no gradient, blur, `vw` or `vh`, every font size through `--text-scale`, colors by token, no shadow, outline or border on `.hl` rows.
- **GD60.** `pnpm test`, `pnpm lint` and `pnpm typecheck` pass with no edit to any existing test (section 13) and no failure that 607297f does not already have. Motion tests already fail there (37 across ten motion, reaction and tackler files in a full app run on 2026-12-26, two of them wall-clock checks), so take a baseline before starting.

## 12. DESIGN.md delta

Replace or add exactly this. Rules not named here stand. Move replaced text to `docs/DESIGN_HISTORY.md`.

- **Principle 1**, last sentence, replace with: "Two exceptions. On desktop the main menu and the split frame lie on the field itself, seen flat from above, static, with nothing on it but paint. On the clipboard the paper (`menu.sheet`) is the lit thing, its board hardboard brown and its clip two flat steels: material, not a team (Main menu)."
- **Principle 6**, add: "On the wide stage the sheet is the command panel, docked to the window's right edge at full height. Team slabs are not surfaces: they are team color carrying facts."
- **Radii**, replace with: "Phones: `sm` 6, `md` 10, `lg` 14. Desktop (`html[data-stage]`): `sm` 2, `md` 3, `lg` 4. Docked panels, slabs, strips, wide rows and wide cards: 0. `pill` 999 everywhere. Chips painted on the field canvas use the phone values in every mode."
- **Spacing**, add: "Docked parts touch with a 2 px `bg` seam. They do not float with gaps."
- **Typography**, `type.bugScore`: replace "never above 44 px" with "44, and 56 on the wide stage; never more". Add: `type.stageDown` display 700 96 / 0.9; `type.stageTitle` display 700 160 / 0.85; `type.stageScore` display 700 200 / 0.85; `type.command` display 700 caps 28 (wide), 22 (desk). All but the bug and `type.command` at desk scale with `--display-k`.
- **Layout modes**, add the section 1 table. **Calling screen**: "Content width at most 1160 px, centered" applies to desk under the wide stage only; the wide stage is GD16 to GD24. **Play screen**: the wide stage is GD29 to GD34.
- **Score bug**, add: "Desktop: a strip the full width of the window, 64 px, flush to the top and left edges, square, no ring."
- **Rows**, add GD9 to GD13. Replace "notes in parentheses" for desktop with "notes right aligned, no visible brackets; the brackets stay in the text for screen readers."
- **Main menu**, add GD46 to GD51. **Other menu-mode screens**, desktop: the split frame, GD40 to GD45. **Pregame, Halftime and end of game**, wide: GD35 to GD39. **Franchise screens**: the hub is re-laid on the wide stage (GD45); tables and the draft room are skin only (GD45a).
- **Do not**, replace "background art behind menus" with "background art behind menus, except the flat field behind the desktop main menu and split frame, which carries paint only".
- **Banned looks**, add: "Floating rounded boxes on an empty dark window at desktop sizes."

## 13. Existing tests this replaces

**None.** No existing test may be edited for this work. Checked on a throwaway copy, 2026-12-26:

| Rule changed | Tests that pin the old rule | Why they still pass |
|---|---|---|
| Radii 6 / 10 / 14 to 2 / 3 / 4 | `broadcast.spec` ("--radius-sm is 6px", md, lg, "radii 6, 10, 14, 999..."), `team-chip-text.spec` ("radius.sm, no vertical padding..."), nine FUN tests in `in-game-fun.spec-check` | GD5 overrides under `html[data-stage]`; `:root` and `RADIUS` stay |
| Bug 48 px, rounded; bar clear | `broadcast.spec`, `under-the-lights.spec-check` (`.bug`, `.top-bar`) | Bare rules stay; new rules are in `game-day.css` |
| Score never above 44 | `broadcast.spec` ("score box..."), `prime-time-chunk1.spec` ("type.bugScore...") | Same |
| Calling screen 1160 px, `BOARD`, `callingContent` | `phone-foundations*`, `calling-board.spec`, `prime-time-chunk1.spec` | Functions unchanged (GD2) |
| Brackets round notes | None found | Text is unchanged (GD12) |
| Menu frame 1040 and 640 px | `main-menu.spec`, `under-the-lights.spec-check` | Bare rule and token stay |

If a test fails that this table does not explain, stop and report it. Do not edit it. The wide layout itself was not prototyped, so a DOM test that calls `onResize` at a desktop size could still object to GD16 or GD40; the 36 test files that read or run `app.ts` were run against GD12's markup and showed no new failure.

## 14. Rejected

- **Turning the menu field sideways.** It would show the hashes, but the clipboard would then hide the 50.
- **Last play above the board.** It moves the field down 48 px at the snap; under the board the grass stays put.
- **Matchup slabs side by side.** Each would be 250 px wide at 1280, too narrow for "NICKEL COVER 1 BLITZ" at a size worth having.
- **Inverted team color for the selected row.** Gold is the cursor; a second selection color breaks Principle 4.
- **A wide layout above 125% text.** Seven rows and a 96 px down do not fit 700 px. Those players keep today's layout, which already reflows.

## 15. Build rulings (lead, 2026-12-26)

Where these differ from the sections above, these win.

Chunk 1 (sections 1 to 6 and 10):

1. The root carries one attribute, `data-stage="desk"` or `"wide"`, not two classes (GD1, GD3, GD5).
2. The selected row and card carry a 6 px gold bar, not 4 (GD13, GD14).
3. Rows grow to 76 px. A list of four or fewer grows to 96 px with 40 px labels (GD9, GD10).
4. A matchup slab with no art shows the nickname at up to 22cqw, capped by height, against the shared seam: the top slab's at its foot, the bottom slab's at its head. It shrinks to fit the slab (GD30, GD31).
5. Card and matchup art is cropped to what is drawn, at one scale per screen (GD14, GD30).
6. Four or fewer cards go two to a line under 860 px tall too (GD14).
7. Inter text in the command panel, the last play label and the matchup rail scale with `--display-k`. The bug and the legend do not (GD4).
8. The player card fills the panel under 600 px of width (GD34).
9. A long command steps to 22 px, then wraps; when a word still does not fit, every note in the list goes under its label (GD9).
10. Desk's compact list: notes under labels, only the selected cell highlighted. Desk card labels are 16 px display caps.
11. The slab's inset ring is drawn on the black fill only (GD7).
12. "0 DL, 0 LB, 0 DB" is dropped from Same call and Timeout on desktop. Phones still show it.

Chunk 2 (sections 7 to 9), accepted by the lead 2026-12-26:

13. A framed screen's status line sits at the foot of its command dock, like the calling panel's (GD40, GD41). The hub's sits over your season (GD45).
14. Final's band is 38% of the height, to give the win probability chart room (GD35).
15. No VS disc between two scores. The HALFTIME or FINAL block sits where the seam meets the band's foot (GD36).
16. Coin toss, pregame and intro nicknames go to 200 px k, both at the smaller one's size. The VS disc scales with k (GD37, GD39).
17. Text in framed content, the key table and the team list scales with `--display-k`. Its widest column is 1040 px k (GD43).
18. A dock's commands step to 22 px together, not row by row (GD40).
19. Table headings sit right aligned over their numbers. Halftime's stats and top players sit in two columns (GD38, GD43).
20. The matchup intro uses the toss's full-height band on the wide stage (GD39).
21. The page no longer scrolls, so the content region (on Controls, the key table) takes focus with Tab and, when it overflows, scrolls with the arrow keys; Page Up and Page Down scroll it from anywhere (GD8). A click in it takes no keys from the menu.
22. The clipboard has no text outside its paper, so GD51 moves nothing and the main menu has no strip.
23. The pre-snap nickname does not wipe at the snap (GD31).
24. Pregame's tape is drawn larger on the wide stage (GD38, GD43). A player card has no rating bars now (docs/specs/m2-player-cards.md).
25. Desk hero, reading, coin toss and pick-your-team screens keep their earlier layout with the new skin.

- After merging `m2/playable` (lead, 2026-12-26): the training screens that landed meanwhile join the frames. `pickGuy` is a split frame (GD40). `guy` is a reading screen (GD43), with `.guy-countdown` at 112 px k so it stays the largest type on it, and his facts at 20 px k.

## 16. Open questions

1. The hashes sit about 3 yards either side of center, so the clipboard covers most of them. Fine as is, or should the board be a little smaller? This spec leaves the board alone.
2. The matchup strip in DESIGN.md (`hud.matchups`) is not built and is not part of this work.
