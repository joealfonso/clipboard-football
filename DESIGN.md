# DESIGN.md: Clipboard Football

Status: APPROVED. Revision "Under the Lights" (art-director, 2026-11-20), written from Joseph's 2026-11-20 request, "take another run at the design language. improve it", and from eight screenshots of the running build (docs/screens/2026-11-20-*). Joseph approved it on 2026-11-27 with one amendment, all flat: nothing in the app is a CSS or canvas gradient (his words that day: "improve the aesthetics. remove gradients"). The build today is still the previous revision, "Prime Time", and is being brought in line. Build delta, near the end, lists what it must change. Amended 2026-11-29 (art-director) for the main menu, "From the Booth": Joseph picked mockup direction C that day, and the rules for it come from docs/specs/m2-main-menu-booth.md; he has not yet seen the built screen. Amended 2026-12-05 (art-director) for the elite pip and the matchup strip, from docs/specs/m2-star-pip-and-matchups.md: Joseph chose the star pip that day after seeing the star and the diamond in docs/screens/2026-12-05-elite-pip-mockup.png; neither the pip nor the strip is built yet. Amended 2026-12-05 (art-director) for phones, from the "DESIGN.md delta" in docs/specs/m2-phone-layout.md: Joseph approved that spec, its delta and its recommendations that day; none of it is built. The parts of the phone replay mode that build on the play scrubber's text were applied on 2026-12-06, after PR #4 merged (the spec's "Waits on PR #4"). Amended 2026-12-06 (art-director) from the spec's "Chunk 2 build rulings", after headless measurements of the stacked build: the bug's phone steps 13 and 14 (a step 15 that shrank the score was dropped the same day, after the build fit by step 14), the strip's own fit order, two-line call tiles (with no key hint slot in touch mode) and reach compaction, wrapping "This play" lines, and the player card, line score and misfire guard details. Joseph confirmed the restated thumb-reach test (PH11) on 2026-12-06. Amended 2026-12-06 (art-director) from the spec's "Chunk 3 rulings": the matchup strip's place in the phone fit steps and its touch-mode resting line, and `touch-action: pinch-zoom`, never `none`, on the scrub track in both forms. Joseph has not seen these. Amended 2026-12-06 (art-director) from Joseph's decision that day on the spec's Open question 9: on phones, replay opens only from a Replay row on the Last play sheet, and the Last play line has no button. Amended 2026-12-08 (art-director) from the spec's "Chunk 5 rulings": the phone wordmark is a fixed 44 px, the one fixed font size; phone titles cap at 150% text; a face-off band whose nickname fails at 22 px shows both team codes; the box score, log, halftime, final and Controls take the short split form; rows over half a sheet follow its content; the dense two-line form shows every column. Joseph has not seen these. Amended 2026-12-06 (art-director) for the franchise screens: principle 6's dashboard sentence, Layout's menu-mode list and window minimum, the main menu's Franchise row, the new "Franchise screens" section (dashboard frame, dense table, tab strip, slot strip, draft bug, draft room fit thresholds, bracket, trade value meter, target mark), their motion and their slots. The rules come from docs/specs/m4-franchise-screens.md revision 2 (Joseph approved it on 2026-12-06), as changed by art-director's review of the built slice 1 and 2 screens the same day. Joseph has not seen the built screens. The bracket, the trade value meter and the target mark are not built yet. Amended 2026-12-12 (art-director) for the main menu, "The Clipboard", from Joseph's request that day ("improve the visuals and make them more fun", then "make the main menu like an actual clipboard"): The idea, Principles 1, 2 and 6, the clipboard tokens, How depth works, the Main menu section, its contrast figures, Motion's closing list, Art slots, Do not and Banned looks; the main menu's turned field leaves Field. Build: docs/specs/m2-clipboard-menu.md. That revision was built (52db71b). Joseph's verdict on the built screen, the same day: "it should be like a clipboard". Amended again 2026-12-12 (art-director), "The Clipboard, revision 2": Principles 1, 4 and 6, the clipboard tokens (board, steels and shadow values, and `color.clipUnder`), How depth works, Elevation, Contrast checks (Main menu clipboard), Typography (the fixed wordmark, `type.hero`, `type.wordmark`), the Main menu section (an upright hardboard clipboard sized to the window, a turned form for short windows and sideways phones, a new clip, the sheet under the paper, one fit ladder for every form), Banned looks and Still open. Build: docs/specs/m2-clipboard-menu.md, revision 2. Revision 2 was built the same day and reads as a clipboard; four gaps the lead found in its screenshots were ruled the same day (art-director), "revision 2.1": the play on laptop windows, the sideways phone, the status line's room on phones, and the play's key line. Changed: Typography (the fitted wordmark), and in the Main menu the turned form's desktop trigger, the board's bottom on phones, the compact chrome and its 900 px threshold, On the sheet (one layout whatever the input mode or the save, the play's 16 px gaps and centering, where things go when the play doesn't fit, the held note room, the status line, the footer keys), the play's key line, Fit, and Still open. Build: the spec's Revision 2.1. Joseph has not seen revision 2 or 2.1. Amended 2026-12-13 (art-director) for the players, from Joseph's request that day ("improve the players. use 8 bit graphics"), which settles the choice he left open on 2026-12-11 after the player sprites prototype (docs/research/2026-12-11-player-sprites.md): on the field every player is a small pixel figure in his team's colors, in place of the disc and X, and the disc and X stay off the field. Changed: The idea, Principles 2 and 5, How depth works (the mark shadow), Elevation, Team colors (the field ring exception), Contrast checks (Field, Colorblind simulation), Field, Marks, Spacing, Layout (the situation line's side glyph), Motion (Play animation), Art slots, Do, Do not, Banned looks, the Asset intake checklist and Still open. Build: docs/specs/m2-8bit-players.md. None of it is built. Joseph has not seen these rules; he saw and settled the figures themselves in the prototype on 2026-12-11. Amended again 2026-12-13 (art-director) from Joseph's pick that day, Home Kit plus Builds (Joseph 2026-12-13): each figure wears a kit, a helmet and pants in a new per-slot trim over a jersey in the fill, and takes one of three builds by position. Changed: Team colors (the trim and the clash kit), Contrast checks (Field, team against team, the trims; Colorblind simulation, Result), Marks (four colors, the build), Art slots, Banned looks and the Asset intake checklist. Build: docs/specs/m2-8bit-players.md (D12) and docs/specs/m2-8bit-players-art/kit-and-builds.md. Joseph saw the first tuned trims in the final comparison still (compare_final_dpr3.png) on 2026-12-13. The bold pass then replaced the dark trims for red, cobalt and purple, cobalt's and purple's grid-review trims included, with light kits, and widened the builds (docs/specs/m2-8bit-players-art/bold-pass.md); Joseph saw the bold kit in compare_bold_dpr3.png and picked the bold kit and builds together (Joseph 2026-12-13). Joseph picked jersey-color pants for red, cobalt and purple on 2026-12-14 after seeing the built stills (Joseph 2026-12-14). Amended 2026-12-13 (art-director) for the in-game fun pass, from the proposed amendments A1 to A10 in docs/specs/m2-in-game-fun.md as ruled that day: Moments' first two rules, the standout plate, the third-down stop chip, stakes on score banners, the hit ring, and the lists they join (How depth works, Elevation, Contrast checks, Typography, Field's paint order, Marks, Banned looks, Art slots). None of it is built. Joseph has not seen it, and three of its parts wait on his decisions: which contacts get the ring, the stop chip's words and color, and whether every score banner carries stakes. Amended 2026-12-19 (art-director) for the post-game win probability chart, from docs/specs/m3-win-probability-chart.md (its Look, its proposed DESIGN.md delta and open question 4): the chart is a chalk diagram with one neutral area, `color.wpArea`, and team color stays in its two plates. Changed: the surfaces token table, the new "Win probability chart" section, Contrast checks, Art slots and Still open. Built and accepted by art-director 2026-12-20; Joseph has not yet ruled on the look. Amended 2026-12-26 (art-director) for the season stats screens and the phone merge: tab strips wrap in even lines on phones, the bar's buttons hold still, long titles shrink to fit, and dense table exceptions (docs/DESIGN_HISTORY.md, 2026-12-26). Joseph has not seen these. Amended 2026-12-26 for desktop, "Game Day", from docs/specs/m2-game-day-ui.md: built, and Joseph has not yet reviewed it.

This file holds the current rules only. What Joseph said, what each revision changed and why, and every replaced rule are in docs/DESIGN_HISTORY.md.

## The idea

A night game, seen from the coach's booth.

The window is the dark. The field is the one lit thing in it: deep green grass with mowing stripes you can see, bright white paint, end zones in team colors. On the grass the players are small pixel figures in team colors, standing on the plan like pieces on a board, and the coach's diagram plays out around them in team colors: routes, blocks, the ball's flight. The figures are the one pixel-art thing in the game; everything around them stays flat, smooth and modern. Off the grass the diagram is drawn in chalk white on the dark, discs for the offense and X's for the defense: on the play cards and beside each team's call. The main menu is the coach's clipboard: before a game exists, the diagram is drawn in marker on paper.

Everything else gets out of the way. Words sit straight on the dark. Each screen has one sheet to choose from. Team color comes in flat, solid blocks. Gold is spent on two things only: where your cursor is and the line to gain.

Three checks for any piece of work: lit field, loud facts, quiet chrome. The field is the brightest and richest thing on screen. The facts of the game (score, down, distance, spot, names, yardage) are big, in display type. Anything that is neither the field nor a fact is quiet.

## Principles

1. The field is the only lit thing. Nothing else on a screen is green. No panel, card or bar is brighter or more saturated than the grass, except a solid team block. Two exceptions. On desktop the main menu and the split frame lie on the field itself, seen flat from above, static, with nothing on it but paint. On the clipboard the paper (`menu.sheet`) is the lit thing, its board hardboard brown and its clip two flat steels: material, not a team (Main menu).
2. Color on the grass, chalk off it. The diagram (disc, X, route, ball) is the game's handwriting. On the field the players are pixel figures (Marks) and the rest of the diagram (routes, blocks, the ball's path) is in team colors. On the main menu it is marker on the clipboard's paper: `color.ink` with no saved game, each team's marker color (`TEAM_MARKER`) with one. Anywhere else it is `color.chalk` on the dark, with no team implied, except the side glyph, which names a team on purpose.
3. On the grass, light is information and dark is ground. Paint, marks, lines and text are lighter than the grass. Anything that only tints the grass (stripes, the midfield name, coverage zones) is darker than the grass. Nothing may lighten the grass.
4. Every color has one job. Green is ground. White is paint and text. Gold is the cursor off the field, and the line to gain and flags on it. Every other hue on screen is a team, flat and solid, except one: the main menu's hardboard (`color.clipBoard`), a material that appears nowhere else and never touches a team color.
5. Off the field shape says the side; on the field more than hue does. Off the field a disc is offense and an X is defense, on every card, glyph and menu, for both teams. On the field every player is a figure in his team's colors, and these tell the side without hue: where he sets and which way he faces at the set (the offense below the line facing up, its backs to you; the defense above it facing down, its faces to you), his label's side (under offense, above defense), the path he leaves (thick with an arrow or a tick, thin with a dot), and his figure's tone, which differs between the two teams of every matchup in grayscale and the three simulations (Team colors, Contrast checks). Hue is never the only cue.
6. One sheet per screen. A screen has the stage, at most one sheet where you choose or read a group, and overlays that come and go. Text that can sit on the stage is not boxed. No surface sits inside another, except play card tiles (and, on phones, the call tiles that take their form) and key hints. On a dashboard screen the sheet is the table you act on; reference columns are type on the stage. On the main menu the sheet is the clipboard's paper; the board under it is its backing and the sheet peeking out under it is part of the paper, neither a second surface. On the wide stage the sheet is the command panel, docked to the window's right edge at full height. Team slabs are not surfaces: they are team color carrying facts.
7. Three voices of type. Display type for the facts of the game; caps for short ones. Inter at 17 and 24 px for sentences you read. Inter at 13 and 15 px for help. `color.chalkSoft` is for help only.
8. Every detail has a job you can say in one sentence. Detail is uneven on purpose: big calm shapes, a few sharp ones.
9. Motion marks a change the engine made (a score, a down, a possession, a period) or moves you between screens. Nothing loops on a game screen, nothing moves while you read a menu, every moment can be skipped and has a still version, and input never waits. A replay of the last play that you start yourself may move the field. It plays once, from the playhead (the set when it rests at the whistle) to the whistle, never loops, shows no moments, and any input that changes the screen stops it. One exception to "input never waits": on a phone, a call tile ignores a touch that starts within `touch.rowGuardMs` of the calling screen appearing, so a Skip habit can't land on a call (Phones, Play screen). Keys are never guarded.
10. At most seven choices on a screen. The animation and the why line never show anything the engine did not decide.

Fans read these without being taught, and they are welcome: a score bug, a yellow line to gain, a down and distance in big condensed numerals, a drive tracker, a team-colored touchdown banner. The appeal comes from those shared conventions, never from a real league's marks or a real network's graphics package.

## How depth works

Depth is spent where it earns something. Nothing outside this list.

| Effect | Where | Job |
|---|---|---|
| Surface steps | Stage, sheet, overlay | Each level up is lighter, so the eye can tell the dark, the place you work and the thing floating over it |
| Overlay shadow (`shadow.3`) | Overlays only | Says "this floats and will go away" |
| Ball shadow (`shadow.mark`) | Under the ball only | Lifts the ball off the grass and the players so the eye finds it first. The pixel players take no shadow (Elevation) |
| Chip shadow (`shadow.toast`) | Chips, the standout plate and moment banners over the field | Lifts a graphic off the play it sits over |
| Carrier glow (`glow.carrier`) | The ball-carrier ring | Marks the one player with the ball |
| Carrier trail (`fx.carrierTrail`) | Behind the ball carrier in the live play | Shows where the ball is heading at speed |
| Team block | Bug plates, banners, the stop chip, the standout plate, face-off halves, end zones, card headers | Puts a team's color where the eye looks for "who": flat and solid, never a tint or a gradient |
| Clipboard steps | The main menu: board, paper, the sheet under it, clip | Makes one object you recognize from across the room: a flat hardboard tone, a flat paper tone with a sliver of a second sheet under it, two flat steel tones |
| Clip shadow (`color.clipShadow`) | Under the clip's jaw only | Says the jaw presses on the paper. A flat copy of the jaw's shape moved down, never a blur |
| The sheet under the paper (`color.clipUnder`) | The main menu's paper only | Says "a pad of paper on a board". A flat copy of the paper moved 3 px right and 4 px down, never a blur |

Limits: no gradient of any kind (No gradients, below), no backdrop blur, no sheen, no shadow on anything that sits on the stage (the clipboard's board included), no glow but the carrier's. The stage is one flat color and the grass is two flat stripes. Every contrast figure in this file is taken at the worst pixel of any translucency under it.

## Tokens

Every color, size and timing the app uses comes from here. TS values live in `packages/app/src/ui/tokens.ts`, CSS custom properties in `:root` of `packages/app/src/styles.css`, mirrored. CSS names are the token name in kebab case (`color.surfaceRaised` is `--surface-raised`). Canvas code reads the TS tokens, never a literal.

### Color: stage and surfaces

Three levels and one well. Say which one a new component is before you draw it.

| Level | Token | Value | What it is for |
|---|---|---|---|
| Stage | `color.bg` | #0A0D14 | The dark behind everything, one flat fill on the full window, every screen, both modes. Words, the legend, the situation line, the last play and the play rail sit straight on it |
| Sheet | `color.surface` | #1E2638 | The one place on a screen where you choose or read a group: the call sheet, a settings group, a table. Opaque. Also the bug's game and down segments |
| Overlay | `color.overlay` | #263046 | Anything that floats over the field or over a sheet and goes away: the player card, the pause, details, box score and log sheets. Opaque, with `color.hairlineStrong` and `shadow.3` |
| Well | `color.scoreBox` | #06080D | The darkest, recessed surface, for the biggest numbers: score boxes, the VS disc, the "You" tag |

| Token | Value | Use |
|---|---|---|
| `color.surfaceRaised` | rgba(255, 255, 255, 0.06) | Key hints, the tempo tag, play card tiles at rest. On phones, the rest fill of call tiles and of the standalone buttons (play bar, replay controls), which have no key hint to show they can be pressed |
| `color.select` | rgba(255, 255, 255, 0.10) | Fill of the selected row or card, on any level |
| `color.hairline` | rgba(255, 255, 255, 0.08) | 1 px edge of a sheet and of the board, dividers |
| `color.hairlineStrong` | rgba(255, 255, 255, 0.14) | 1 px edge of an overlay and of the bug |
| `color.track` | rgba(255, 255, 255, 0.12) | Rating, tape and tracker tracks. Decorative, the value is always printed |
| `color.bannerStrip` | rgba(30, 38, 56, 0.96) | Sub line strip under a moment banner (`color.surface` at 0.96) |
| `color.driveBand` | the fill of the team with the ball, solid; its road ink when it wears the road kit | Drive tracker: the bar from where this drive started to the ball |
| `color.wpArea` | rgba(245, 242, 232, 0.10) | The win probability chart's area, both sides of the 50 line (Win probability chart). `chalk` at 0.10, the play cards' zone fill. Never a team color |

### Color: text and accent

| Token | Hex | Use |
|---|---|---|
| `color.chalk` | #F5F2E8 | Text on every dark surface, diagrams off the field, the focus ring |
| `color.chalkSoft` | #A9B3B8 | Help only: section labels, key names, notes, reasons a row is off, clock state. Also diagrams on play cards at rest |
| `color.gold` | #FFCB3D | The cursor: the accent bar and key hint of the selected row or card, and the main menu accent bar. Nothing else |
| `color.signal` | #FFCB3D | Game state: the first-down line (field, board, tracker), the possession glyph, the clock under 2:00, flag and challenge markers, the first-down flash and chip, the big-play chip's accent bar. Same hex as gold, its own token for its role. Never a banner's fill: banners are team color |
| `color.ink` | #22272B | Dark on light: text on gold and on signal, and on the main menu's paper the text that states a fact, the neutral marker, the cursor arrow and the focus ring |

Team fills, outlines and end zone colors are used as flat solid blocks. Text on a team block is always in the slot's outline color (`color.line` on dark tier, `color.outlineDark` on light tier). A team block next to any dark surface always carries the inset ring from Contrast checks, because black and purple fills vanish against the dark without it.

### Color: field

| Token | Value | Use |
|---|---|---|
| `color.turf` | #16461D | Dark mowing stripe, the bands starting at each goal line |
| `color.turfStripe` | #1A5422 | Light mowing stripe. 1.21 against `turf`: bands you can see without them shouting |
| `color.sideline` | #16461D | Out-of-bounds margin. Same hex as `turf`, its own token for skins |
| `color.line` | #F5F7F2 | All white paint, the ball outline, the white ring of dark-tier marks, text on tags, the elite pip's fill |
| `color.hash` | #D5E0D2 | Hash marks |
| `color.roadWhite` | #F4F4F0 | The road kit's body, pants and blocks (Team colors, The road kit). `ROAD_WHITE` in tokens.ts, beside the slots' colors |
| `color.los` | #F5F7F2 | Line of scrimmage core, on the field and the board. Same hex as `line`, its own token for its role. Always cased in `color.outlineDark` |
| `color.outlineDark` | #0A0D0B | The dark ring of light-tier marks, the casing of both lines, the flag marker and first-down chip outlines, the elite pip's edge. An edge, never the part that carries a mark on grass |
| `color.ball` | #7A4A1E | The ball |
| `color.tag` | rgba(7, 12, 22, 0.78) | Pill behind every piece of on-field text except yard numbers and end zone names |
| `color.midfieldPaint` | rgba(0, 0, 0, 0.28) | The midfield home wordmark, mown in darker than the grass |
| `color.zoneFill` | rgba(0, 0, 0, 0.22) | Fill of coverage zones and depth bands in pre-snap art |
| `color.trail` | rgba(245, 247, 242, 0.45) | Flat fill of the carrier trail, the same alpha from the carrier to the tail |

### Color: the clipboard (main menu only)

Used on the main menu's clipboard and nowhere else. Every value is one flat color. Figures are in Contrast checks, Main menu clipboard.

| Token | Value | Use |
|---|---|---|
| `color.clipBoard` | #8A5A32 | The board: hardboard brown. The one hue on screen that is not a team (Principle 4); 3.32 against the stage, so its edge needs no ring |
| `color.clipSheet` | #F3F1EA | The paper, and the 1.5 px outline that cuts the ball out of a mark on it |
| `color.clipUnder` | #DAD5C8 | The sheet under the paper: the sliver along its right and bottom edges |
| `color.clipRule` | #DEDDD7 | Printed lines on the paper: the diagram's 5-yard rules, the loading meter's track. `color.ink` at 0.10 over the paper, as one hex |
| `color.clipNote` | #566170 | Help on the paper: the tagline, row notes and reasons, status, storage and key lines, key hint numbers. `chalkSoft`'s job on paper |
| `color.clipKey` | #E2E1DB | Key hint fill on the paper, and a resting pointer's fill on a row that is not selected. `color.ink` at 0.08 over the paper, as one hex |
| `color.clipHighlight` | #F9DE94 | The highlighter: a selected row's fill on the paper. `color.gold` at 0.50 over the paper, as one hex, so it is the cursor's color |
| `color.clipRing` | rgba(34, 39, 43, 0.45) | The 1 px inset ring of a team swatch on the paper, both tiers (a white ring vanishes on paper) |
| `color.clipSteel` | #DDE2E8 | The clip's lever, rivets, hinge roll and jaw |
| `color.clipSteelDark` | #9AA3AE | The clip's plate and the lever's lip |
| `color.clipShadow` | rgba(10, 13, 20, 0.45) | The clip's hard shadow, a flat shape (How depth works). On the paper it is the jaw's edge, 3.04 |

Team markers (`TEAM_MARKER` in tokens.ts, by slot): the darker, by luminance, of the slot's fill and its end zone color, so every slot clears 3:1 on the paper. A light-tier fill would vanish there.

| Slot | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|---|
| Marker | #B85A1E (end zone) | #C62F2F (fill) | #3263D2 (both) | #5E6B78 (end zone) | #1D1E22 (fill) | #7A4EBA (both) | #7656B0 (end zone) | #1F6FA8 (end zone) |

### No gradients

Nothing in the app is a gradient. No CSS `linear-gradient`, `radial-gradient` or `conic-gradient` (or their `repeating-` forms) anywhere, including `background`, `background-image`, `border-image` and `mask-image`. No canvas `createLinearGradient`, `createRadialGradient` or `createConicGradient`. Every fill is one flat color, opaque or with one alpha. Depth comes only from the surface steps, the shadows in Elevation and `glow.carrier` (How depth works). A canvas `shadowBlur` and a CSS `box-shadow` are shadows, not gradients, and are allowed only as Elevation lists them.

### Elevation

| Token | CSS `box-shadow` |
|---|---|
| `shadow.3` | `0 16px 40px rgba(0, 0, 0, 0.45), 0 4px 12px rgba(0, 0, 0, 0.25)`. Overlays only |

Canvas shadows (set `shadowColor`, `shadowBlur`, `shadowOffsetY`, then reset to transparent and 0 before the next draw):

| Token | Color | Blur | Offset |
|---|---|---|---|
| `shadow.mark` | rgba(0, 0, 0, 0.40) | 6 px | 0, 2 px |
| `shadow.toast` | rgba(0, 0, 0, 0.40) | 12 px | 0, 4 px. Under the first-down, big-play and stop chips, the standout plate and the moment banner |
| `glow.carrier` | rgba(245, 247, 242, 0.55) | 8 px | 0, 0 |

The clip's shadow on the main menu is not in either table: it is a flat shape in `color.clipShadow`, with no blur (How depth works). Nor is the sheet under the paper: it is drawn as the paper's one CSS `box-shadow`, `3px 4px 0 0 var(--clip-under)`, with zero blur and zero spread, which makes it an opaque flat shape. Any blur or spread there is a reject. Nothing drawn on the clipboard's paper takes a canvas shadow.

Canvas shadows are never drawn on labels or on the pixel players. A soft shadow under hard pixels reads as a smear at 14 px, and a hard offset shadow would tilt the plan view. `shadow.mark` is the ball's. The disc and X, now drawn only off the field, take no shadow.

### Radii, spacing

- Radii, phones: `radius.sm` 6 px (key hints, chips), `radius.md` 10 px (rows, play cards, the bug, banners), `radius.lg` 14 px (sheets, overlays, the board, the face-off band). Desktop (`html[data-stage]`): `sm` 2, `md` 3, `lg` 4. Docked panels, slabs, strips, wide rows and wide cards: 0. `radius.pill` 999 px everywhere (tags, the "You" tag). Chips painted on the field canvas use the phone values in every mode.
- Spacing scale: 4, 8, 12, 16, 24, 32, 48 px. Fitted exceptions, as built and pinned by layout tests: 6 px between rows, 10 px by 14 px row padding, 20 px top and bottom inside a sheet, 14 px side padding in the bug's cells.
- Desktop: docked parts touch with a 2 px `bg` seam. They do not float with gaps.

### Motion (UI)

| Token | Value |
|---|---|
| `dur.fast` | 120 ms (press, key hint color) |
| `dur.base` | 180 ms (selection move, hover) |
| `dur.slow` | 260 ms (sheets in) |
| `dur.screen` | 240 ms (calling and play screens, menu screen push) |
| `dur.tick` | 360 ms (score odometer, down block swap, possession glyph slide, tracker slide) |
| `dur.snap` | 320 ms (board to field at the snap, field to board at the end of the hold) |
| `dur.wipe` | 220 ms (a team block wiping in or out in a moment) |
| `ease.standard` | `cubic-bezier(0.2, 0, 0, 1)` (anything that moves and stays) |
| `ease.out` | `cubic-bezier(0, 0, 0.2, 1)` (things arriving) |
| `ease.slam` | `cubic-bezier(0.05, 0.7, 0.1, 1)` (moment text arriving: fast in, hard stop, no overshoot) |
| `ease.exit` | `cubic-bezier(0.4, 0, 1, 1)` (a moment banner leaving. Only moments leave with motion; screens hide in one frame) |

Moment durations (how long each moment holds the screen) are pacing, not style: they live in `data/ui/motion.json` under `moments`, with the values in Motion as the designed defaults.

No bounce, overshoot or spring curves. With reduced motion every UI transition is 0 ms (the `prefers-reduced-motion` rule, and the in-game reduced-motion setting does the same).

## Team colors

Each team slot has a fill, an outline, an end zone color and a trim. A team's slot comes from `data/teams/colors.json`, by nickname (`slotOf`; a nickname that is not in the file falls back to its league index mod 8). The slot's colors are in `packages/app/src/ui/tokens.ts` (`SWATCHES`, `TEAM_OUTLINE`, `TEAM_END_ZONE`, `TEAM_TRIM`, `TEAM_ROAD_INK`). No schema change: the trim is a per-slot token like the others (Joseph 2026-12-13). No fill, outline or end zone color has changed.

Two tiers. Dark-tier fills take a `color.line` (white) ring, light-tier fills a `color.outlineDark` ring. Text on a team block is the slot's outline color, or the road ink on white (The road kit, below).

On grass, each player has one light part that carries his figure at 3:1 or better: the white ring for a dark-tier fill, the fill itself for a light-tier fill. In an end zone the ring carries both tiers. The dark ring of a light-tier figure is its edge against white paint, end zones and other players.

Field ring exception (`fieldInk`): when both slots of a matchup are light tier and the two don't clash (only silver against lilac or azure), the slot with the lower fill luminance rings its players, paths, zone edges and tethers in `color.line` instead of `color.outlineDark`. Job: the two teams' figures then differ in ring tone, not only in a 1.45 or 1.61 fill ratio and a hue, so the teams, and with them the sides, read apart in grayscale and every simulation. Text on that team's blocks keeps the slot's outline color. Under the exception that team also plays in its clash kit: its trim is its fill for the game, so its white facemask sits on its fill (about 2.18 lilac, 2.43 azure), never on a light helmet (Joseph 2026-12-13).

Trim (`TEAM_TRIM`, Joseph 2026-12-13): on the field, a player's helmet is in his team's trim, and his jersey, sleeves and hands are in its fill. His pants are in the trim too, except on red, cobalt and purple, which wear them in the jersey color (`TeamInk.pants`; Joseph 2026-12-14). The helmet's marks (the back stripe and the facemask bar) are in the ring color, except on red, cobalt and purple, whose light helmets carry them in the jersey color. Job: the helmet says whose man is on top in a pile. Trim pants make the stride and the set read as legs under the body. On red, cobalt and purple the jersey-color pants keep the figure in its team's color and leave the helmet its one light part, so the light area next to the ball stays small; there the leg seam and the outline carry the stride and the set (Joseph 2026-12-14). Rules, each in all four visions unless noted:
1. A trim is in its slot's hue family or neutral, never another family.
2. Dark tier, except black: a light helmet, with the marks in the jersey color at 2.5:1 or more on the helmet (above the clash kit's accepted 2.18), and pants in the jersey color (Joseph 2026-12-14). Black keeps white marks on its black helmet (rule 4) (Joseph 2026-12-13).
3. Light tier: the helmet on the light stripe at 3:1 or better.
4. Black's trim is its fill.
5. Every trim is 1.6:1 or more below `color.line`, so the paint, the white rings and the ball's outline stay the brightest small things. The road kit is the exception: its body and pants are white.
6. The clash kit, above.
7. Helmet against jersey: on the dark tier, rule 2's 2.5:1 in all four visions; on the light tier, 1.2:1 or more in typical vision with a near-neutral trim (HSL saturation 0.25 or less), whose loss of the jersey's color carries the rest. Black excepted. A dark helmet on a dark jersey can split by about 1.45 at most, and that did not show at 14 px (Joseph 2026-12-13).

| Slot | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|---|
| Trim | #CBBFAC | #C0C2C7 | #B8C4D6 | #8E9CAE | #1D1E22 (fill) | #C0BACD | #C6BEB0 | #C9BFAE |
| Name | lantern glass | mesa platinum | bay ice | marsh steel | iron | sentinel heather | loon linen | kingfisher sand |
| Marks | ring | jersey | jersey | ring | ring | jersey | ring | ring |
| Pants | trim | jersey | jersey | trim | trim | jersey | trim | trim |

The Pants row is Joseph's 2026-12-14 pick. Under the clash kit the trim is the fill, so the pants are too.

| Slot | Picked for | Fill | Family | Tier | Outline | End zone | Fill L | Fill vs outline | Fill vs turf (light / dark stripe) | Carried on grass by | Swatch on sheet | White name or white ring on end zone | Dark ring on end zone |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | Harborview Lanterns (lantern flame) | #F29A2E | orange | light | outlineDark | #B85A1E | 0.422 | 8.78 | 4.04 / 4.90 | fill | 6.79 | 4.31 | 4.20 |
| 1 | Red Mesa Comets | #C62F2F | red | dark | line | #CC4A3C | 0.142 | 5.06 | 1.65 / 2.00 | white ring | 2.77 | 4.22 | 4.29 |
| 2 | Cobalt Bay Herons | #3263D2 | blue | dark | line | #3263D2 | 0.143 | 5.06 | 1.65 / 2.00 | white ring | 2.77 | 5.06 | 3.58 |
| 3 | Saltmarsh Otters (wet silver) | #C3CCD3 | neutral | light | outlineDark | #5E6B78 | 0.595 | 11.99 | 5.52 / 6.69 | fill | 9.28 | 5.06 | 3.58 |
| 4 | Iron Hollow Smelters (black iron) | #1D1E22 | neutral | dark | line | #62666C | 0.013 | 15.44 | 1.85 / 1.53 | white ring | 1.10 | 5.35 | 3.38 |
| 5 | Northgate Sentinels (royal purple) | #7A4EBA | purple | dark | line | #7A4EBA | 0.131 | 5.37 | 1.55 / 1.88 | white ring | 2.61 | 5.37 | 3.37 |
| 6 | Lake Verity Loons (dusk lilac) | #B99BE8 | purple | light | outlineDark | #7656B0 | 0.396 | 8.29 | 3.82 / 4.63 | fill | 6.42 | 5.22 | 3.47 |
| 7 | Brightwater Kingfishers (kingfisher blue) | #45A8E6 | blue | light | outlineDark | #1F6FA8 | 0.350 | 7.44 | 3.42 / 4.15 | fill | 5.75 | 5.00 | 3.62 |

The "fill vs turf" and "swatch on sheet" columns were recomputed 2026-11-20. The other figure columns are carried from 2026-11-15 and do not depend on the turf or the stage.

**Rule: a picture of one game wears the matchup kit. A list of teams or of many games shows each team's own color.** The place by place table is in docs/specs/m2-team-colors.md, section 5.

The clash rule (Joseph 2026-12-26; `clashes`). The home team always wears its own color. The away team wears its own too, unless the two clash; then it wears the road kit. Two teams clash when any of these holds:

1. the same slot;
2. the same hue family, blue (2, 7) or purple (5, 6). Neutral is not a hue, so silver and black don't clash: they are 10.2 apart, with opposite rings;
3. a fill luminance ratio under 1.4 (`SWATCH_MIN_RATIO`), in typical vision.

| Home | Road teams that wear white |
|---|---|
| orange | orange, silver, lilac, azure |
| red | red, cobalt, purple |
| cobalt | red, cobalt, purple, azure |
| silver | orange, silver |
| black | black |
| purple | red, cobalt, purple, lilac |
| lilac | orange, purple, lilac, azure |
| azure | orange, cobalt, lilac, azure |

That is 26 of the 64 ordered pairs. There is no green family, because a green team would vanish on grass, and no yellow family, because yellow is the line to gain.

The road kit (`matchupInk`, with the field ring exception in `fieldInk`): fill, mark and pants are `color.roadWhite` #F4F4F0; the ring, the lettering and the helmet are the slot's `TEAM_ROAD_INK`; the end zone stays the team's own.

| Slot | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|---|
| Road ink | #A85018 | #C62F2F | #3263D2 | #4A5560 | #1D1E22 | #7A4EBA | #7656B0 | #1F6FA8 |

- White blocks: a 1 px inset ring in the road ink, 2 px on swatches and tape bars, on the paper too. A face-off with a white half has a 2 px `color.bg` seam.
- The drive bar's band is the road ink, not white, so the ball's white outline shows on it. The end caps stay the team's own end zone color.
- The clipboard's markers are always the team's own `TEAM_MARKER`, never white on paper.
- When both teams share a slot, both end zones and both end caps are one color. The end zone names tell them apart.
- Phones: the same kit, tokens and rules.

Team swatch (`hud.teamSwatch`, in tables and lists): a 12 px rounded square, `radius` 3 px, with the tier's inset ring, the name always beside it.

## Contrast checks

WCAG 2.x. Text needs 4.5:1; large text (24 px, or 18.66 px bold) and non-text marks and lines need 3:1. Hand-computed by art-director with the formula in Colorblind simulation; may be off by a few hundredths. Translucent values were blended in sRGB over the worst pixel under them. Figures marked "carried" are from 2026-11-15 and were not touched. Figures marked "flat" were recomputed on 2026-11-27 for the flat stage, by script with the full WCAG formula and unrounded sRGB blends (the same script reproduced the 2026-11-20 hand figures they replace to two decimals). Every other figure is new on 2026-11-20. The colorblind table is code-checked; the rest is not yet (Still open).

Dark surfaces:

- Stage (flat `color.bg` #0A0D14): `chalk` 17.35, `chalkSoft` 9.09 (flat).
- Sheet (`color.surface`): `chalk` 13.49, `chalkSoft` 7.07. The sheet against the stage is 1.29 (flat); its 1 px `hairline` edge does the rest.
- Overlay (`color.overlay`): `chalk` 11.76, `chalkSoft` 6.17. The overlay against a sheet is 1.15; `hairlineStrong` and `shadow.3` carry its edge.
- Key hint (`surfaceRaised` over the level under it): `chalkSoft` 5.91 on a sheet, 5.13 on an overlay, higher on the stage.
- Play card tile at rest (`surfaceRaised` over a sheet): label `chalk` 11.28; the diagram and the personnel line in `chalkSoft` 5.91.
- Selected row or card (`color.select` over the level under it), everything on it in `chalk`: 9.9 on a sheet, 8.61 on an overlay, 13.66 on the stage (flat). The gold bar against that fill: 7.32, 6.37 and 10.10 (flat). Selected key hint: `ink` on gold 9.95 (carried).
- Score box: `chalk` on `color.scoreBox` 17.9. The `signal` possession glyph on it 13.22.
- Name plate (flat team fill): name and timeout bars in the slot's outline color, 5.06 or better (red and cobalt lowest, the "fill vs outline" column, carried). Spent timeout bars are the outline color at 0.30 on purpose: they should read as gone. The count is in the DOM for screen readers.
- Team chip in text (`text.teamChip`): the name in the slot's outline color on the flat team fill, 5.06 or better (red and cobalt lowest, the "fill vs outline" column, carried), which clears 4.5 on the 15 px event lines as well as the 24 px result line. Under simulation the lowest is 4.28 (red, deuteranopia; Colorblind simulation, "Lowest fill vs ring"), the figure the player card's 15 px header line already carries. Its edge against the stage is the inset ring below, black the worst case at 6.89 (flat). The sentence is printed in full, so the chip is never the only team cue.
- Team chip, swatch, plate and block edges: black (1.10 on a sheet) and purple, red and cobalt (2.61 to 2.77) fall under 3:1 on the dark, so every team block next to a dark surface has a 1 px inset ring. Dark-tier fills: rgba(255, 255, 255, 0.55). Light-tier fills: rgba(255, 255, 255, 0.35). Road white: its road ink (2 px on swatches and tape bars). Black, the worst case, keeps 4.67 against an overlay, 5.36 against a sheet, 6.89 against the stage (flat) and 7.10 against a score box. The team name is always beside or on the block, so color is never the only team cue.
- Bug game and down segments (`color.surface`): `chalk` 13.49, `chalkSoft` 7.07, the `signal` clock under 2:00 9.98. The "Under 2:00" tag (`signal` text on gold at 0.16 over the stage) 9.25 (flat).
- First-down flash in the bug: `ink` on `signal` 9.95 (carried).
- Situation line, last play, legend and rail: on the stage, so 17.35 and 9.09 (flat).
- Drive tracker: the track against the stage is 1.35 (flat), decorative. The gold first-down marker against the track 9.48 (flat). The ball's white outline against the track 13.31 (flat). The drive band is a team fill with the tier's inset ring.
- Matchup meter: as the drive tracker, the track 1.35 against the stage, decorative; the fill is a team block with the tier's inset ring; the verdict always prints the meaning.
- Player card (an overlay): body text `chalk` 11.76, labels `chalkSoft` 6.17, header text in the outline color on the team fill 5.06 or better; the stat table's band is the same pair, with the tier's inset ring. Rating bars (the draft detail pane): `chalkSoft` fill on `color.track` 4.23 on an overlay, 4.86 on a sheet; the value is always printed.
- Moment banner (flat team fill): the word in the outline color, 5.06 or better. Sub line: `chalk` on `color.bannerStrip` 12.0 or better over any field pixel, white paint included.
- Pregame face-off: text on the flat team halves 5.06 or better. VS: `chalk` on `scoreBox` 17.9. Tale-of-the-tape values on the stage: leading side `chalk` 17.35, trailing side `chalkSoft` 9.09 (flat). Tape bars in team fills carry the inset ring; the value is always printed.
- Focus ring (2 px `chalk`) on anything that is not a row or card: 11.76 or better against every level.
- Win probability chart (by hand on 2026-12-19 with the full WCAG formula and sRGB blends from tokens.ts values, not yet in a code test): the line on a sheet 13.49, on an overlay 11.76; over the area (`color.wpArea` over a sheet, about #343A4A; over an overlay, about #3B4356) 10.1 and 8.83. The area against its sheet or overlay 1.33, decorative: the line, the percentages and the card carry every fact. The area's luminance, 0.043 on a sheet and 0.056 on an overlay, stays under the light stripe's 0.067 (Principle 1). The playhead bar against its casing 13.49 or 11.76. Plates: as the bug's name plate, 5.06 or better, with the edge figures in "Team chip, swatch, plate and block edges".

Field:

- The grass has no shade or light, so the flat light stripe (#1A5422) is the worst pixel for everything light on it and the dark stripe (#16461D) for everything dark. Every field figure below was taken on the bare stripes; the script run on 2026-11-27 reproduced the white paint, hash, gold core, azure fill and tag figures exactly.
- White paint: `line` on turf 8.34 (light stripe), 10.10 (dark stripe). No normal-size text sits on bare turf: it is all on tags.
- `hash` on turf 6.60 (light stripe), 8.00 (dark).
- Line of scrimmage: the white core is paint, 8.34 or better. Core against its casing 18.11.
- First-down line: the `signal` core alone 5.94 (light stripe), 7.19 (dark), and 5.21 or better in every simulation. Core against its casing 12.89.
- The two lines against each other (white core, gold core): 1.40, so hue and tone are not what tells them apart. Position is: the line to gain is always the upper of the two, because the offense attacks up. The ball and the pre-snap down tag sit on the line of scrimmage only.
- `outlineDark` on turf: 2.17 (light stripe), 1.79 (dark). It is an edge. Nothing on grass depends on it for 3:1.
- Players on grass: white ring 8.34 or better. Light-tier fill 3.42 or better (azure on the light stripe, the lowest; 3.29 under deuteranopia). Fill vs ring 5.06 or better (carried), except under the field ring exception, where the white ring against the fill is about 2.18 (lilac) and 2.43 (azure), by hand on 2026-12-13: there the fill (3.42 or better) and the white ring (8.34) both carry the figure on grass, the ring against the fill is an edge, and the facemask and stripe read by their shape.
- Team against team (by hand on 2026-12-13, not yet in a code test; docs/specs/m2-8bit-players.md P8B22): in every matchup the two teams' figures either ring in opposite tones (`color.line` against `color.outlineDark`) or, where both ring white (only black against red, cobalt or purple), have every part color (fill and trim) 2.0:1 or more from every part color of the other, in typical vision and the three simulations. Lowest: red's fill against black under protanopia, about 2.2; the trims against black are 8.8 (purple) or more (Joseph 2026-12-13). Hue is never what tells the teams apart. With the road kit (26 clash pairs, all four visions): body against the home fill 1.46 or better (silver at home; 1.86 or better at any other home), outline against outline 2.5 or better (lowest silver at silver), and helmet or pants 2.4 or better.
- The road kit (by hand on 2026-12-26 with the full method; docs/specs/m2-team-colors.md TC6): lettering on white 4.89 (azure) or better, worst simulation 4.19 (red, deuteranopia). White body on grass 7.78 (light stripe) and 9.50 (dark stripe), on any end zone 3.59 or better (red, deuteranopia), under the ball 6.33 or better. White body on white paint 1.02, so the outline does that job: 4.28 or better against `color.line`. White body against the home fill, worst of four visions: black 15.0, purple 5.05, cobalt 4.33, red 4.19, azure 2.14, lilac 2.10, orange 1.86, silver 1.46. At a silver home the other parts carry it: pants 2.47, outlines 2.53 (silver) or 2.94 (orange).
- Trims (by hand on 2026-12-13, not yet in a code test; Joseph 2026-12-13), lowest of the four visions:
  - Dark tier, jersey-color marks on the light helmet: 2.59 (red, deuteranopia) or better; black's white marks on its helmet 15.4 (Joseph 2026-12-13).
  - Light tier, helmet on the light stripe: 3.16 (silver, protanopia) or better; dark facemask on the helmet 7.0 or better.
  - Every trim against `color.line`: 1.61 (cobalt, protanopia) or more.
  - Helmet against jersey, black excepted: dark tier 2.59 (red, deuteranopia) or more in all four visions; light tier 1.23 (orange) or more in typical vision, near-neutral trims (Joseph 2026-12-13).
- Players in an end zone: white ring 4.22 or better, dark ring 3.37 or better (both carried). End zones are flat team color with nothing over them but paint, so these never move. A cobalt or purple player in his own end zone (slots 2 and 5 paint it in their fill) is carried by his white ring alone: his fill vanishes into it, as the disc's did.
- Elite pip (no hue; every pair is one already listed): on grass, the white fill, 8.34 or better. On a dark-tier fill, the white fill, 5.06 or better; over a white ring or the carrier glow, the dark edge, 18.11 (the line of scrimmage core against its casing). On a light-tier fill, the dark edge, 7.44 or better. In an end zone, the white fill, 4.22 or better (3.66 under deuteranopia, red). Against team fills the simulations move the pip's figures as they move fill against ring: 4.28 or better (Colorblind simulation, lowest fill vs ring).
- Marks over the midfield name or a zone fill: both are darker than the grass (the name 1.29 to 1.38 darker, a zone 1.22 to 1.29), so every light carrier gains.
- Tag pills: `line` text on `color.tag` 16.32 on turf, 9.71 when the pill sits fully over white paint (the worst pixel), 13 or better over any end zone (carried).
- Chips: "First down", `ink` on `signal` 9.95 (carried). Big play, `chalk` on `color.tag` 15.72 on turf, 9.35 over white paint.
- Stop chip, standout plate and moment banner team blocks on the field (by hand on 2026-12-13 with the full WCAG formula from tokens.ts values, not yet in a code test): text in the outline color on the fill 5.06 or better (carried); the plate's strip, `chalk` on `bannerStrip`, 12.0 or better (carried). The edge is the tier's inset ring. Worst case black: `CHIP_RING.dark` over #1D1E22 is about #999A9C, 3.19 against the light stripe and 3.88 against the dark one (the black fill alone is 1.85 and 1.53). Red, cobalt and purple rings are 4.0 or better on grass; light-tier fills carry themselves (the marks' figures). In the defense's own end zone, where slots 2 and 5 paint the end zone in their fill, the ring falls to about 2.77 (cobalt) and 2.92 (purple): there the block reads by its ring, `shadow.toast` and its words, and the words carry it at 5.06. The hit ring is decorative: its fact is in the result.
- Carrier trail: light on purpose, it is information. It is 0.45 of the mark's width, so the mark's ring stays on grass around the rest of the mark. No figure needed.
Main menu clipboard (computed by hand on 2026-12-12 with the formula in Colorblind simulation, not yet in a code test; the simulation figures use the hand weights, without the clamp):

- Paper (`color.clipSheet`, L 0.879): `color.ink` 13.34 (the wordmark, row labels, the Continue note, the line of scrimmage, neutral marks and paths, the ball's flight, the cursor arrow, the focus ring); `color.clipNote` 5.56.
- Key hint (`color.clipKey`): `clipNote` 4.80, `ink` 11.50. Selected key (`clipSheet` text on an `ink` fill) 13.34. Pressed key: `ink` on gold 9.95 (carried).
- Selected row (`color.clipHighlight`): `ink` 11.42 for the label, the note and the arrow. The fill against the paper is 1.17, decorative: the arrow (11.42), the weight and the `ink` key carry the selection, so it is never color alone.
- A row that is off and selected: the 1 px dashed `clipNote` outline 5.56.
- Team markers on the paper (marks and lines, 3:1): lowest slot 0's #B85A1E, 4.11; protanopia 4.25 (slot 2), deuteranopia 3.70 (slot 0), tritanopia 4.14 (slot 0). Shape still carries the side.
- The ball on the paper: `color.ball` 6.58.
- Team swatch on the paper: the `clipRing` edge against the paper 3.45 or better (slot 3, the lightest fill). The name is always beside it.
- The clipboard object (revision 2, by hand on 2026-12-12 with the full WCAG formula; not yet in a code test): the board (`clipBoard`, L 0.129) against the stage 3.32; the paper against the board 5.18; the sheet under it (`clipUnder`) against the board 3.99 and against the paper 1.30; `clipSteel` against the board 4.49, so the lever, roll, rivets and the hang hole (the board seen through the lever) read; `clipSteelDark` against the board 2.29 and against `clipSteel` 1.96; the jaw (`clipSteel`) against the paper 1.15, so its edge on the paper is its shadow: `clipShadow` over the paper against the paper 3.04, and the jaw against that shadow 2.64.
- Decorative, nothing depends on them: the 5-yard rules 1.20 (the stripes' 1.21, on paper); the gold accent bar on the paper 1.34; the sheet under the paper against the paper 1.30; the plate and the lip against the board 2.29.

### Colorblind simulation

Method:

1. Convert each sRGB hex to linear RGB: c = v/255, then c/12.92 if c <= 0.04045, else ((c + 0.055)/1.055)^2.4.
2. Multiply by the Machado, Oliveira and Fernandes (2009) matrix at severity 1.0 for protanopia, deuteranopia and tritanopia. Clamp to 0..1.
3. Relative luminance L = 0.2126 R + 0.7152 G + 0.0722 B (linear). Contrast = (L1 + 0.05)/(L2 + 0.05).
4. Back to sRGB for the hex: 12.92 c if c <= 0.0031308, else 1.055 c^(1/2.4) - 0.055.

The hand figures fold steps 2 and 3 into one weight row per simulation (protanopia 0.1140 R + 0.7827 G + 0.1034 B, deuteranopia 0.2776 R + 0.6670 G + 0.0554 B, tritanopia 0.2112 R + 0.6993 G + 0.0895 B, linear), which skips the clamp. The code test does the full method, and the table below holds its figures where they differ. The clamp can move a figure either way: a channel pushed below 0 and clamped up raises it (azure's red channel under tritanopia), and a channel pushed above 1 and clamped down lowers it (gold's and cobalt's red channel under tritanopia). The tritanopia row is the full method's.

Redone 2026-11-20 for the deep turf. The flat light stripe is the worst pixel for everything light, because nothing on the grass lightens it. Team fills, rings and end zones did not change, so the last two columns are carried.

| Vision | Turf L (light / dark stripe) | White paint and white ring on turf (light / dark) | Lowest light-tier fill on the light stripe | Gold first-down core alone (light / dark) | Lowest fill vs ring | Lowest allowed matchup |
|---|---|---|---|---|---|---|
| Typical | 0.067 / 0.046 | 8.34 / 10.10 | 3.42 (azure) | 5.94 / 7.19 | 5.06 (red, cobalt) | silver vs lilac 1.45 |
| Protanopia | 0.072 / 0.050 | 7.97 / 9.73 | 3.33 (orange) | 5.21 / 6.35 | 4.47 (cobalt) | silver vs lilac 1.46 |
| Deuteranopia | 0.063 / 0.044 | 8.62 / 10.38 | 3.29 (azure) | 6.45 / 7.77 | 4.28 (red) | silver vs lilac 1.43 |
| Tritanopia | 0.066 / 0.046 | 8.41 / 10.17 | 3.70 (azure) | 5.54 / 6.69 | 4.43 (cobalt) | silver vs lilac 1.42 |

Code-checked 2026-11-27 in `packages/app/test/under-the-lights.spec-check.test.ts` with the full method. Its tritanopia figures replaced the hand ones (3.52, 5.91 / 7.14, 5.17 purple).

Result: PASS, by hand and in code. Every mark on grass has a light part at 3.29 or better in every simulation, both lines carry on their cores alone, and on the field the two teams' figures differ in ring tone or, where both ring white, by 2:1 in every part (Contrast checks, Field, "Team against team"; Joseph 2026-12-13), so a team pair that loses its hue still reads. Off the field, shape (disc or X) carries the side. The tightest figures are the azure fill under deuteranopia (3.29) and the orange fill under protanopia (3.33), both on the light stripe. That is why the grass may never be lightened: no white light, no lighter stripe, no pale overlay. The light stripe's luminance (0.067) is the ceiling.

## Typography

Two families.

- `font.ui`: Inter (variable, weights 400 to 700 used), SIL Open Font License 1.1. Every sentence, every row, the clock, tables, mark labels and on-field tags. Numbers that line up or tick use `font-variant-numeric: tabular-nums`. Inter's tailed lowercase l and seriffed capital I are on (`font-feature-settings: "cv05" 1, "cv08" 1`), so l, I and 1 read apart.
- `font.display`: Barlow Condensed, 600 and 700, SIL Open Font License 1.1. Every fact of the game: team names, scores, period, down and distance, the spot, yardage, player names on a card, screen titles, the wordmark, yard numbers, end zone and midfield names, moment words.
- Variables: `--font-ui: "Inter", system-ui, -apple-system, "Segoe UI", sans-serif;` and `--font-display: "Barlow Condensed", "Inter", system-ui, sans-serif;`. Every use reads the variable. TS mirrors them as `FONT_UI` and `FONT_DISPLAY`.
- Bundled locally (docs/ASSETS.md, "Bundled fonts"): woff2 files and each family's OFL license file in the repo, loaded by `@font-face` with `font-display: swap`. No CDN, no `@import`, no substitute condensed face. Canvas waits for `document.fonts.load()` of the faces it uses and redraws when `document.fonts.ready` resolves.
- Sentence case for UI text. Block caps only in `font.display`, for short labels and headlines. Anything that reads as a sentence is never in caps: text that ends in a period, question mark or exclamation mark, or runs seven words or more with no colon or comma, so a call's name is a label at any length (`isSentence`, ui/text.ts), and always the short last-play result, the hub's place line, the countdown on Your guy and the penalty choices (Joseph, 2026-12-27). In a list of commands, one such label puts the whole list in sentence case. Only roman 600 and 700 of Barlow are bundled: no italic, no slanted or skewed type. No handwriting, marker, pixel or monospace fonts.
- Why the clock is Inter: it ticks during the run-off, and Inter's tabular figures are confirmed while Barlow's are not (Still open). Until they are, a display number that changes sits in a fixed-width box (`min-width: 2ch`, right aligned).

The three voices:

1. Facts: display type, short ones in caps, `chalk` (or the outline color on a team block). 22 px and up.
2. Sentences: Inter at 17 or 24 px, `chalk`. The result line, the why line, rows.
3. Help: Inter at 13 or 15 px. `chalkSoft` for labels, key names and reasons; `chalk` when the line states a fact (the calls line, a selected row's note).

Type scale. CSS sizes are times `var(--text-scale)`. Off the field there are ten sizes: Inter 13, 15, 17, 24 and display 22, 28, 44, 56, 72, 96.

- The top bar's 15 px base size is allowed: it is Inter 15, on the scale.
- The window-too-small text and the VS disc scale with `--text-scale`, like every other CSS size. Neither is a fixed pixel size.
- The one fixed font size off the field: the main menu's wordmark, printed on the clipboard's sheet (Main menu), display 700 44 px at every text size, on desktop and on phones, written with no text-scale term. Two exceptions, both set by the fit and never by the text size: on a sideways phone, and on an upright phone at fit step 3, it is one line at the largest whole px from 44 down to 28 at which "CLIPBOARD FOOTBALL" fits its column (Main menu, Fit). It is the game's name set as a logotype on a sheet whose size doesn't follow the text size, live text, and a one-word line: at 88 px "CLIPBOARD" alone is wider than a 320 px phone's sheet (by estimate). Pinch zoom and browser zoom still enlarge it.
- Capped sizes follow the text size only up to a cap, written `min(var(--text-scale), cap)`. At 1.25: the bug on every screen (`--bar-scale`, HUD), and on phones the strip, the "This play" lines, field labels, everything on the face-off band and the hero line score (fixed-height bands, each fact also shown at full size elsewhere). At 1.5, on phones only: sheet and menu titles (`type.screenTitle`), the largest step where a one-word title fits a 320 px phone.

| Token | Face | Weight | Size / line height | Use |
|---|---|---|---|---|
| `type.result` | ui | 600 | 24 / 1.25 | The result line. The story of the game, so it is the biggest sentence on screen |
| `type.body` | ui | 400 | 17 / 1.45 | The why line, the tagline, sentences in sheets |
| `type.row` | ui | 500, 600 when selected | 17 / 1.3 | Rows, the rail's calls, group headings in sheets at 600 |
| `type.note` | ui | 400 | 15 / 1.4 | Row notes, reasons, status lines, the calls line, the side line, play card labels at 600 |
| `type.label` | ui | 600 | 13 / 1.2 | Section labels ("Play type", "Last play"), `chalkSoft`, letter-spacing 0.02em, sentence case |
| `type.key` | ui | 600 | 13 / 1 | Key hints, tabular |
| `type.small` | ui | 500 | 13 / 1.3 | Legend labels, the drive line, table headings, personnel lines, the "You" tag outside the bug |
| `type.hero` | display | 700 | 96 / 0.92 | Not used on any screen since 2026-12-12 (the main menu's wordmark is a fixed 44 px). Kept as a token; letter-spacing 0.005em |
| `type.faceoffScore` | display | 700 | 96 / 0.9 | Halftime and final scores, tabular |
| `type.momentWord` | display | 700 | 72 / 0.95 | Moment banner word, letter-spacing 0.02em. 56 when the column is under 600 px. Shrunk to fit the block when the word is wider, never under 48. Under 480 px of column (phones), never under 36; a word still too wide at 36 breaks at the space nearest its middle onto two lines ("TURNOVER" over "ON DOWNS") inside the 88 px block |
| `type.faceoffName` | display | 700 | 72 / 0.95 | Face-off nickname. 56 under 900 px of content. Shrinks to fit its half, never wraps. On phones it may shrink to display 22, never under, and never wraps or is cut; when either nickname on a band fails at 22, both halves show `team.<id>.code` instead, by the same fit (Pregame, "On a phone") |
| `type.wordmark` | display | 700 | 56 / 1.0 | Not used on any screen since 2026-12-12 (as `type.hero`). Kept as a token; letter-spacing 0.01em |
| `type.plateDown` | display | 700 | 56 / 0.95 | Situation line down and distance, "3RD & 4" |
| `type.screenTitle` | display | 700 | 44 / 1.0 | "SETTINGS", "HALFTIME", "FINAL"; letter-spacing 0.01em. On phones, times `min(text scale, 1.5)`: a one-word title can't wrap. A title whose longest word is still wider than its column shrinks until that word fits, never under 44, and is never cut; the rest wraps at its spaces. Load confirm's title stops at 1.1, so the verdict shows when it opens at 200% |
| `type.plateSpot` | display | 600 | 28 / 1 | Situation line spot, "OPP 38" |
| `type.chip` | display | 700 | 28 / 1 | "FIRST DOWN" chip, big-play yardage "+34", tabular |
| `type.resultShort` | display | 600 | 22 / 1.1 | The calling screen's short last-play result ("9 yard gain."), letter-spacing 0.02em, `chalk`, times the full text scale (docs/specs/m2-in-game-fun.md C5). (lead 2026-12-13, pending art-director) |
| `type.cardName` | display | 700 | 28 / 1 | Player name on the player card. Also tale-of-the-tape values and "VS" |
| line score | display | 700 | 22 / 1.1 | `hud.lineScore`, tabular |
| `type.stageDown` | display | 700 | 96 / 0.9 | Desktop: down and distance on the wide calling slab |
| `type.stageTitle` | display | 700 | 160 / 0.85 (0.95 when it is a sentence) | Desktop: the split frame's title |
| `type.stageScore` | display | 700 | 200 / 0.85 | Desktop: scores on the halftime and final band |
| `type.command` | display | 700 | 28 wide, 22 desk | Desktop: command rows, caps unless the list holds a sentence. 40 in a list of four or fewer |

The `stage` sizes are ceilings: each also stops at a share of its own column (`cqw`). They and `type.command` on the wide stage scale with `--display-k`: 1 under 960 px of window height, 1.15 from 960, 1.5 from 1300. The bug and the legend never do.

The bug is one compact, fixed-height component with sizes fitted to its 48 px at 125% text. Every `type.bug*` size uses `--bar-scale`. Two sizes exist only here, 26 and 12.

| Token | Face | Weight | Size / line height | Use |
|---|---|---|---|---|
| `type.bugScore` | display | 700 | 44 / 1; 56 on the wide stage | tabular, never more |
| `type.bugDown` | display | 700 | 26 / 1 | "3RD & 4" |
| `type.bugClock` | ui | 700 | 24 / 1 | tabular |
| `type.bugName` | display | 700 | 22 / 1 | letter-spacing 0.03em |
| `type.bugPeriod` | display | 700 | 16 / 1 | "1ST", "HALF", "FINAL" |
| bug small | ui | 500, 600 for the spot and "You" | 12 / 1.2 | Clock state, the spot, the "You" tag |

On the field (canvas):

| Slot | Face | Weight | Size |
|---|---|---|---|
| `field.yardNumber` | display | 700 | Cap height 2 yards, never under 24 px. Paint, so it follows the field's scale, not the text-size setting |
| `field.endzone` names | display | 700 | Sized to the end zone, see Field; never under 28 px; letter-spacing 0.06em |
| `field.midfield` | display | 700 | Cap height 3 yards, see Field; letter-spacing 0.04em |
| `field.downTag` | display | 700 | 16 px |
| `mark.label` | ui | 600 | 12 px times the text scale (on phones, times `min(textScale, 1.25)`) |
| Tags (Huddle, Flag, Challenge) | ui | 600 | 14 px times the text scale (on phones, times `min(textScale, 1.25)`) |
| `type.momentSub` | ui | 600 | 17 px, tabular. The banner's sub line |
| `moment.standout` | display (name line); ui (strip) | 700; 600 | 22 px caps, letter-spacing 0.02em; 15 px. Both times `min(textScale, 1.25)` on every layout |

## Field

The field runs up and down the screen. The team with the ball always attacks up. On a change of possession the view flips, so the team with the ball is always the offense, always moving up. The main menu shows no field (it shows the diagram on paper, Main menu). Anti-aliased everywhere except the pixel players, which are drawn with smoothing off, at a whole-number scale, on whole device pixels (Marks); 1 px lines snap to half pixels so they stay sharp. `s` below is the field's scale in px per yard.

Paint order, back to front: margin, stripes, end zones, midfield name, hash marks, yard lines and numbers, boundary, goal posts, line of scrimmage and first-down line, pre-snap art, kick trails, paths (only in a replay with Paths on), the ball's flight, carrier trail, players (pixel figures, the top of the screen first and the ball's holder last, each with its carrier ring and elite pip; lead 2026-12-14), the hit ring, ball, labels and tags, chips, the standout plate, banners.

- Surface: mowing stripes in 5-yard bands, goal line to goal line, alternating `color.turf` and `color.turfStripe`, starting with `turf` at each goal line. Bands are fixed to the field and pan with it. Job: 5-yard chunks readable at a glance, and the first thing that says "grass". The stripes carry the grass on their own: each band is one flat color, with no shade, light or vignette over it. The playing field is 53.3 yards wide and 120 long including end zones, drawn to scale, with a 1.35-yard `color.sideline` margin outside each sideline.
- End zones: flat `team.<id>.endZone`, 10 yards deep, never shaded, the defending team's name in `color.line`, display 700 caps, upright. No logos, no stripes, no outline on the letters. The name fills the end zone the way painted end zones do: font size is the smaller of (a) a cap height of 5 yards (`5 * s / 0.70`; Barlow's cap height is taken as 0.70 em, Still open) and (b) the size at which `measureText` gives a width of 0.8 times 53.3 yards; never under 28 px. Centered, letter-spacing 0.06em. Job: says whose end zone it is from across the screen, and makes reaching it feel like reaching their ground.
- Midfield name (`field.midfield`): the home team's name (`team.<id>.abbrev`) centered on the 50-yard line and the field's center line, upright, display 700, cap height 3 yards, shrunk to fit if wider than 30 yards, filled with `color.midfieldPaint`, so it reads as mown into the grass a shade darker. No ring, no outline, no second color. Every line and number runs over it. Job: marks the middle of the field and names the home team, whose home field the engine credits. It is the only art on the grass.
- Hash marks: `color.hash` ticks, 1 yard wide, 1 px, every yard between the 5-yard lines, at the NFL hash positions (70 ft 9 in from each sideline). Job: count single yards of gain.
- Yard lines: `color.line`, full opacity, every 5 yards, 1 px when `s` is under 14 and 2 px from 14 up. Goal lines: `color.line`, 3 px under 14, 4 px from 14 up. Job: bright, crisp paint is what makes grass look like a field.
- Yard numbers: every 10 yards, `color.line`, upright, cap height 2 yards (font size `2 * s / 0.70`, never under 24 px), inset 4 yards from each sideline as built, the yard line broken behind the digits (skip the segment, no box). No arrows. Job: the spot, readable as paint from across the room. The spot is always in the bug as text as well.
- Boundary: a `color.line` band outside the sidelines and end lines, its inner edge on the line, `0.4 * s` px wide and never under 3 px, drawn inside the margin. Job: frames the field against the dark, the way the white border does on a real one.
- Goal posts (`field.goalPost`): on each end line, from above. A 2 px `color.line` crossbar 18 ft 6 in wide with round caps and a 4 px filled `color.line` dot at each upright.
- Line of scrimmage (`field.scrimmageLine`): solid `color.los` 3 px core with a 1 px `color.outlineDark` casing on each side (5 px total), round caps, sideline to sideline. White because on the field every hue belongs to a team. The casing is what separates it from painted lines: it cuts through the numbers, hashes and yard lines it crosses.
- First-down line (`field.firstDownLine`): solid `color.signal` 3 px core with the same casing, round caps. When the line to gain is the goal line, it is not drawn (the goal line already is it).
- Down tag (`field.downTag`): on the board and in the play's set phase only. A `color.tag` pill, `radius.pill`, 22 px tall, 8 px side padding, display 700 16 px caps `color.line`, the same text as the bug's down block ("3RD & 4", "1ST & GOAL"). It sits 4 px above the line of scrimmage, its left edge 1 yard inside the left sideline; if it would overlap a yard number it moves right until it clears. It fades out over `dur.base` at the snap. Job: names the line of scrimmage in words.
- Both lines stay drawn through the live play and after the whistle, under every mark and path.
- Ball spot: the ball sits on the center line of the field unless the PlayResult gives a side.
- Pre-snap art (coverage zones and depth bands): fill `color.zoneFill` times the preview strength, edges solid, 1.5 px in the defense team's fill over 3 px of its ring color, round caps and joins. Tethers in the defense fill, the generic offense circle in the offense fill, both ringed.
- Preview strength: on the board, your call's paths and zones are drawn at full strength, because they are what you are choosing. In the play's set phase, every path is at 40% for under a second, then the snap.
- Outside the column the canvas is transparent (`clearRect`) and the stage shows from CSS. The canvas never paints the stage. The column casts no shadow: the boundary band and the grass against the dark are its edge.
- No grass blades, noise, photo texture, logos (the midfield name is a name in the display face, not a logo), crowds or stadium.

### Camera

- The full width, sideline to sideline plus margins, is always visible. The camera pans only up and down.
- At least 50 yards of field length show (`VISIBLE_YARDS`). At 1280x720 that is about 13.1 px per yard and a column about 735 px wide; at 1440x900, about 16.7 and 936. On phones (Layout, Phones): the stacked play screen shows at least 40 yards (a guard for large text, not a target; most phones show more than 50, because the column is width-bound), and so does short mode when its scale is raised to the floor. Nothing covers a phone field, which is why 40 is allowed there and not on desktop.
- Phone floor: 5.75 px per yard (`PHONE_MIN_S`); below it the window is too small. Every fixed floor on the field (24 px yard numbers, 28 px end zone names, 14 px marks, the down tag clearing the numbers) holds at 5.75. Desktop keeps 9.44.
- The line of scrimmage sits about 70% of the way down the view at the snap.
- It pans only when the ball would leave the view. With reduced motion it cuts.
- "The ball" is the ball as drawn. A respot after the whistle (an incompletion's ball going back to the line, any jump of the ball to a spot) counts: if the spot would leave the view, the camera pans to it over `dur.snap` `ease.standard` from the jump, in the play's own time, and stays there. Job: on a deep incompletion the frame the play ends on shows the ball where the next play starts, not empty grass where it fell.

## Marks

On the field every player is a pixel figure (`mark.player`) in his team's colors, with nothing under it. Off the field the disc is offense and the X is defense (`mark.offense`, `mark.defense`): play cards, the side glyph, the matchup meter, the main menu's diagram. How the side reads without hue: Principle 5. Mark size `markPx` is 1.4 yards, never under 14 px. It is each player's footprint for spacing, labels, the rings, the plate and taps, whatever size his figure is drawn.

- Player (`mark.player`): a figure from the grids in `packages/app/src/ui/playerGrids.ts`, in a slight 3/4 top-down view: a head on a body on legs, upright on screen, never rotated, standing on its spot like a piece on a board. The field never implies a tilt: no perspective, no offset shadow. The cell's center is the player's spot (his torso).
  - Grid: 14 rows of source pixels, 16 wide for big and 14 wide for mid and slim (slim's body is 10 wide inside its grid), the outline inside the cell (Joseph 2026-12-13). Four colors only (Joseph 2026-12-13): clear, the team fill (the jersey, sleeves and hands, and the pants on red, cobalt and purple), the team trim (the helmet, and the pants on every other team; Team colors, Trim) (Joseph 2026-12-14), and the team's field ring (white for dark tier, `color.outlineDark` for light tier, and the field ring exception in Team colors). The trim fills whole parts, never an edge or a highlight: it is a uniform color, not shading. Black and the clash kit show three. Inside a figure, ring pixels have three jobs only: the chin seam, the arm splits and the leg seam. The facemask bar and the back-view helmet stripe are mark pixels (`m`): the ring color, or the jersey color on a light helmet (Team colors, Trim), never a fifth color (Joseph 2026-12-13). No shading, highlight, dithering, gradient, anti-aliasing, number or letter.
  - Build (Joseph 2026-12-13): big for OL and DL, slim for WR, CB and S, mid for every other position and for a player with none, from his position only. Big is 16 wide, two more than mid, low, with no neck, 3 px legs and a wide stance; slim is 10 wide, the helmet's width plus one pixel a side, with a long stride; mid is the base figure, 14 wide. All three are 14 tall. The helmet is pixel-identical in every build and centered on the player's spot (Joseph 2026-12-13), so the facing cues never change, and the builds differ only below the chin seam. One down grid serves all three. Job: the field reads as football, the trenches against the skill players.
  - Size: the largest whole scale k at which the figure's 14k device pixels are at most `markPx` plus 2 CSS px (`14k <= (markPx + 2) * bs`, `bs` the canvas's device pixels per CSS px), never under 1. Big's grid is 16 wide and is drawn at the same `k`, so it can reach up to about 2 CSS px past its footprint on each side (the 2.625 Android, ratio 1.5), sideways only (Joseph 2026-12-13). On phones it is one mark, about 14 px (16 px at a 2.625 ratio); on a ratio-1 desktop it is 14 px inside an 18 to 23 px footprint. Never a fractional scale. Joseph set the size at one mark on 2026-12-11 (1.5x and 2x rejected).
  - Crisp: drawn with image smoothing off, its cell's center on the device pixel nearest the player's spot, from an atlas baked once per team and scale. Never recolored, scaled or smoothed in a frame.
  - Facing: four. Up (back view: a plain shell with a 2 px stripe down from the crown), down (front view: a 4 px facemask bar across the helmet), both in the helmet's mark color (Joseph 2026-12-13), right (side profile, the facemask jutting 1 px past the shell) and left (the right mirrored). No diagonals: at 14 px they did not read (Joseph, 2026-12-11).
  - Poses: stand, set (a two-point crouch), run (contact, pass, contact, pass), engaged (two), throw, down (lying, head left or right). Nothing else: no carrying pose (the ball on the torso says it), and no kick, dive, juke or celebration. When each shows: Motion, Play animation.
- O (`mark.offense`), off the field only: a filled disc. Fill: team fill, or the place's diagram color. Ring: 1.5 px in the team's ring color (white for dark tier, `color.outlineDark` for light tier), stroked on a circle of radius `r - 0.75` for a glyph of radius `r`. No shadow.
- X (`mark.defense`), off the field only: two crossed strokes corner to corner (half-diagonal `(r - 1) * 0.707 * 1.2`), round caps. Drawn twice: first 6 px in the ring color, then 3.5 px in the team fill. No shadow.
- Ball (`ball`): filled ellipse in `color.ball`, 5 by 7 px at scale 1, long axis up the field, 1.5 px `color.line` outline, `shadow.mark`. No laces. Always on top of players and labels. From the snap, while a player holds it (carried, and in the passer's hand until the release), it sits on his torso below his helmet: its center `ballHeldDrop` (0.23) times the figure's drawn size below his spot, on the device pixel, so the facemask, stripe and jut always show. After the release that drop fades to zero over `throwHoldMs`; when the ball arrives or leaves a holder otherwise, it fades over `ballHeldFadeMs` (100 ms). Before the snap, and on a down figure, it sits on the spot. There is no carrying pose (lead 2026-12-14).
- Mark label (`mark.label`, `mark.number`): one label per mark, the overall by default, the jersey number by setting. Never both, never over a path. Drawn as a tag: `color.tag` pill, `radius.pill`, 14 px tall, 2 px side padding, Inter 600 12 px `color.line`, centered. Under an offense player, above a defense player, 2 px off the footprint (on the field), or under an O and above an X (off it). Never over its own figure, at any `markPx`; an unnamed label also stays off every other mark's footprint, and a named player's label always draws (Spacing) (lead 2026-12-13). Width for placement: `measureText` plus 4 px.
- Elite pip (`mark.elitePip`): a white five-point star, one point straight up, never rotated, on any mark bound to a real player who is elite by the engine's standout rule (`eliteRating` with `threshold` from data/engine/standouts.json, on card ratings), when the game plays standouts. Footprint `pipPx = max(10, round(markPx / 2))`, edge included: points `pipPx / 2 - 0.75` from its center, inner corners at half that. Fill `color.line`, then a 1.5 px `color.outlineDark` stroke, round joins, no shadow, never gold. Center on the figure's back edge on the footprint's center line: the left edge, `(x - figurePx / 2, y)`, when the figure drawn on that frame faces right or lies head right; the right edge, `(x + figurePx / 2, y)`, when it faces up, down or left or lies head left. `figurePx` is the figure's drawn size in CSS px (on phones, `markPx`). The side follows the drawn facing frame by frame, so the pip moves with his back when he turns. At 14 px it covers the back or the right arm and pad, never the facemask or a down figure's helmet (Joseph 2026-12-13). Drawn right after its own mark and carrier ring, so a later mark covers it; the ball, labels and tags stay above it. Never on generic marks (the huddle, pre-kick lineups, the main menu), side glyphs or play cards. It does not change the mark. Unlike a label, it stays drawn through the live play. Off the field (legend, player card) it is the same star at 12 px. Job: says which players the engine can credit with a standout play, on every frame.
- Ball-carrier ring (`mark.ballCarrier`): 2 px `color.line` ring, 6 px outside the footprint (radius `markPx / 2 + 6`), with `glow.carrier`. A down figure sits inside it. The player-card focus ring is the same ring without the glow.
- Paths: every path is solid. Side is told by weight and end cap, and always by the mark it leaves from.
  - Offense routes (`path.offenseRoute`): team fill 3 px over the ring color 5.5 px, round caps and joins, ending in an arrowhead (two 8 px strokes at 30 degrees, same two passes).
  - Defense paths (`path.defenseRoute`): team fill 2 px over the ring color 4 px, round caps and joins, ending in a filled dot 6 px across in the team fill with a 1.5 px ring. A zone drop ends on its dot; a blitz path ends on its dot at the point of attack.
  - Blocks (`path.block`): the offense weight, ending in a 10 px perpendicular tick.
  - Ball path (`path.ball`): dotted `color.line`, 2 px (dot 2, gap 5), round caps, above routes. The only dotted line on the field.
  - In grayscale: thick with an arrow (offense), thin with a dot (defense), dotted (ball).
  - When paths show: only in a replay with Paths on (`scrub.paths`; Layout, Calling screen, scrub bar, and Phones, Replay mode). The live play, the whistle hold, Skip and reduced motion draw none. At the snap the preview fades out over `dur.base`, and the field keeps the marks, the ball, its flight, the carrier trail and kick trails. Job: the eye goes to the ball and the carrier, not to 22 lines. In a replay with Paths on, each path draws on behind its mark from the snap. The drawn length is the mark's progress along it, so a path never runs ahead of its player. At the whistle every path is drawn in full with its end cap. A still frame draws each path up to its t.
- Carrier trail (`fx.carrierTrail`): behind the player with the ball (and the ball in flight, from the passer's release to the catch or the incompletion), a tapered streak along the last 0.5 s of travel at the current speed setting, at most 8 yards long. Width from `markPx * 0.45` at the mark to 0 at the tail, one flat fill of `color.trail` along its whole length: the taper is the only thing that fades it, never an alpha ramp. Drawn above paths and below every mark, label and the ball. It shrinks to nothing over `dur.base` when the carrier stops and is gone at the whistle. Not drawn under reduced motion or Skip.
- On-field tags (`field.huddleLabel`, the Flag and Challenge words): the `color.tag` pill, Inter 600 14 px `color.line`, 18 px tall, 6 px side padding.
- Side glyph (`hud.sideGlyph`): the disc (offense) or X (defense), drawn off the field in a team's fill and ring (no shadow, no label, no pip). 24 px in the situation line, 14 px in the calls line. Job: says which side a team is on for this play, in the diagram's own language.

### Spacing

The line is drawn as a playbook diagram, not to yard scale. Players' footprints never overlap at the snap, rings included. A figure may run 1 px past its footprint on each side (Marks, Size); the 4 px gap below absorbs it.

- Center to center along the line: at least the wider of the mark and its label plus a 4 px gap. Templates in `data/ui/` place players in yards; when the line comes out tighter, the renderer spreads it out from the center. Depths are never changed. When the left mark of a pair carries an elite pip, also at least `markPx + pipPx / 2 + 4`, so the pip clears its neighbor's mark. Without a pip nothing changes.
- Stacked players: at least mark + label + 6 px apart up and down; if a template can't fit that, the label moves to the right of the mark. A label moved to the right of a pipped mark starts 2 px right of the pip.
- During the live play only the labels of players the PlayResult names stay drawn; the rest return at the whistle. When two labels would collide, the named player's is drawn and the other hidden. Marks are never hidden.
- Labels scale with the text-size setting, and the spacing rule widens the line to match. On phones, mark labels and on-field tags scale with `min(textScale, 1.25)`, the bug's cap: at 200% a goal-line front can't fit a 307 px field. Sentence text still follows the full scale, and every name is a tap away on the mark.
- On phones the named-player rule also applies at the set: when two labels collide there, the named player's label stays and the other hides. The mark never hides.

## Layout

Three screens. Menu mode is every screen before a game exists: the main menu, Settings, Controls, rosters, pregame, and every franchise screen (Franchise screens, below), which run while no game is open. In a game the calling screen and the play screen switch at the snap and at the end of the whistle hold (docs/specs/m2-screen-switch.md). Nothing covers the field during live action except the player card, which pauses the play. After the whistle, during the hold, a moment banner may cross the half of the field away from the ball's final spot; it never covers the ball, the carrier or the tackler.

### Layout modes

The window's CSS size, less the safe-area insets, picks one of three modes. Never the device: no user-agent or `pointer: coarse` test picks a layout. Input (touch, mouse, keys) is a separate question (Phones, Input mode).

- Desktop: at least 800x536. That keeps the floor at 9.44 px per yard, the scale every spacing test is checked at. Dashboard screens fit 800x536 at 100% text by their fit steps (Franchise screens, Draft room fit; docs/specs/m4-franchise-screens.md, F5 Responsive). Top bar, Calling screen and Play screen below are this mode. Desktop has two steps, set on the root as `data-stage` (docs/specs/m2-game-day-ui.md; its Build rulings win over its sections):

  | Step | When | Look |
  |---|---|---|
  | Desk, `data-stage="desk"` | Any desktop window | The skin: small radii, slabs, the full-width bug, command rows, the legend strip, the split frame. Calling, play, hero, reading and pick-your-team screens keep the layouts below |
  | Wide stage, `data-stage="wide"` | At least 1200x700, text at most 125% | Docked parts that fill the window edge to edge: Calling screen, wide and Play screen, wide |

- Stacked: not desktop, height at least width, at least 320x480. Phones held upright, narrow tablets, narrow laptop windows. Layout, Phones.
- Short: not desktop, height under width, and the short field scale at least 5.75 px per yard (`PHONE_MIN_S`), with the field at least 230 px tall (40 yards at 5.75). With the 320 px side column and no side insets that needs about 654 px of width. Phones held sideways, short laptop windows. Layout, Phones.
- Anything smaller shows the too-small screen: "This window is too small for the field. Make it larger, or turn your phone." Every screen works in both orientations; the game never rotates its content, never locks orientation and never asks you to turn the phone except on this screen.

### Top bar (both game screens)

A 64 px band of stage at the top of the window (`TOP_BAR`). On desktop it is a `surface` strip the full width of the window with the bug flush in its top left corner and a 2 px `bg` seam under it. It has no border and no shadow. See HUD, Score bug.

### Calling screen

Two objects and some words. The objects are the board (the field) and the call sheet. Everything else is type on the stage.

```
+------------------------------------------------------------------------------+
| [ SCORE BUG ]                                                     Esc Menu   |
|                                                                              |
| (O) 1ST & 10    OWN 35               [EZ]==drive==(ball)------|------[EZ]    |
|                 You're on offense    Drive: 3 plays, 22 yds                  |
|                                                                              |
| Last play                 D Details   +------------------------------------+ |
| Kickoff by #15 T. Deverell,           | Play type                          | |
| touchback.                            | [1] Formation                      | |
| (X) They: Kickoff.                    | [2] Kick (4th down or last 2:00..) | |
| why line                              | ...  at most 7 rows or cards       | |
| +-----------------------------+       | status line                        | |
| |  board: the field,          |       |                                    | |
| |  your unit lined up,        |       |                                    | |
| |  the focused call's art     |       |                                    | |
| +-----------------------------+       +------------------------------------+ |
| [>] scrub bar: the last play                                                 |
| Arrows Move   Enter Pick   D Details   L Log   M Player cards                |
+------------------------------------------------------------------------------+
```

- Content width at most 1160 px, centered, side padding `max(24px, (100% - 1160px) / 2)`. 24 px of top padding under the bar. Desk only; the wide stage is Calling screen, wide.
- Situation line (`hud.situation`): full content width, on the stage, no surface, at least 64 px tall (it grows with the text scale and never clips). Left to right:
  - Side glyph: your side for this play, 24 px, in your team's colors: a disc when your unit is on offense, an X when it is on defense. Then 12 px.
  - Down: `type.plateDown` `chalk`, the same string the bug's down block shows ("1ST & 10", "3RD & GOAL", "KICKOFF", "EXTRA POINT"). Then 24 px.
  - Spot: `type.plateSpot` `chalk` ("OWN 32", "OPP 4", "50"), and under it "You're on offense", "You're on defense", "You're kicking off" or "You're receiving" in `type.note` `chalkSoft`. Then at least 32 px.
  - Drive tracker (`hud.driveTracker`): the rest of the width, at least 280 px, else hidden. A track, not a field: nothing in it is green. In the field's frame turned on its side, so whatever goes up the field goes right. 28 px tall in all. Back to front: a bar 8 px tall, `radius` 4 px, `color.track`, centered in the height, the full width; end caps, each 1/12 of the width at the bar's two ends, the left one in the end zone color of the team attacking right and the right one in its opponent's, with the tier's inset ring; ticks every 10 yards, 1 px `hairlineStrong`, the bar's height, and the 50 in `chalkSoft` 16 px tall; the drive band (`color.driveBand`) from this drive's starting spot to the ball, the bar's height, with the tier's inset ring; the first-down marker, a `color.signal` bar 3 px wide and 20 px tall with a 1 px `outlineDark` casing (not drawn when goal to go); the ball, a 10 by 7 px `color.ball` ellipse with a 1.5 px `color.line` outline, centered on the bar at the spot. No text inside. Under it, 4 px down, "Drive: 3 plays, 22 yds" in `type.small` `chalkSoft`, from the event log; hidden on the first play of a drive and whenever the log does not give it. Job: where on the whole field the ball is, how far the drive has come and how far is left, in one look.
  - After a play: the down swaps (Motion, down change) and the ball, the first-down marker and the drive band slide to their new spots over `dur.tick` `ease.standard`. On a change of possession the tracker is redrawn in the new frame with a `dur.base` crossfade, never a flip or slide.
  - At 200% text the line wraps to two rows (down, then spot), the tracker drops when it is under 280 px, nothing truncates.
- Under the situation line, 16 px down, at 760 px of content width and up: two columns, the board column and the call column, gap 24, top aligned. Below 760: one column, the last play above the call sheet, gap 16, no board.
- Left column, top: the last play, as words on the stage with no surface. `type.label` "Last play" with the "D Details" key hint at the right end of the same line; the result line (`type.result`, `chalk`); the calls line; the why line (Report text). Compact form, once you start building a call: the label, the result line's first sentence and the hint (docs/specs/m2-calling-screen-pass.md, U1). In one column it keeps a fixed minimum height (four lines of `type.result`), so the rows never move.
- Drive summary (`calling.driveSummary`): after a drive Auto played, over the last play, 16 px between them. `type.label` "Herons drive", then "7 plays, 48 yards, 3:12. Punt." in `type.resultShort`. No surface, no color. It goes when you answer a request yourself, and the board gives up its height.
- After Sim ahead the same block says what the stretch did. One drive, either team's, reads as its drive summary. Anything longer: `type.label` "Simmed: plays and kicks, then points", then "42 plays. Herons 10, Otters 3." in `type.resultShort`. Plays count kicks and tries. The points are the stretch's own, your team first. Who is hurt shows under it, as after a play.
- Left column, under the last play: the board (`calling.board`). The field itself, drawn by the field code with the play screen's camera rule (line of scrimmage 70% of the way down, moved only as far as needed to keep your deepest lined-up mark in view). `radius.lg`, `overflow: hidden`, 1 px `color.hairline`, no shadow. Width `min(560, floor((content - 24) / 2))`, never under 529 px (56 yards at 9.44 px per yard). Height: what is left down to 8 px above the scrub bar when it shows, else 12 px above the matchup strip. It never adds height to the screen.
  - What it draws: turf, paint, the midfield name and end zones as in Field; the line of scrimmage, the first-down line and the down tag; your unit lined up in the focused formation or package, with the focused play's routes or coverage at full strength; marks with labels; your elites' pips; never a pip on the huddle. Before a kickoff, both units. Never the opponent's call or alignment before the snap: on defense the offense is not drawn, and their unit stands in its huddle. Moving the focus updates it on the next frame. Read only: nothing on the board is a choice and it adds nothing to the seven.
  - It shows only when all hold: the two-column layout, text scale at most 125%, a call column of at least 400 px, and a board at least 180 px tall. Otherwise the left column is the last play alone.
- Left column, under the board: the scrub bar (`scrub.button`, `scrub.track`, `scrub.paths`; docs/specs/m2-play-scrubber.md, docs/specs/m2-hide-paths-replay-toggle.md). A row on the stage 8 px under the board, the board's width, left edges aligned, 32 px tall (taller only if the readout's line is), no surface, border or shadow. The board gives up those 40 px, so the screen never grows. It shows only with the board, on the first screen of a call (never while the board shows a preview), once there is a last play on record, and only if the board keeps at least 180 px. Left to right:
  - Button: 32 by 32 px, `radius.sm`, `color.surfaceRaised`, a 12 px flat play or pause glyph in `chalk`. Hover `color.select`; pressed as a row is (Rows). Off under reduced motion: no fill, glyph `chalkSoft`, the reason in the status line when pressed. On phones (replay mode): 44 by 44 px, a 16 px glyph; play is a filled triangle pointing right and pause two filled bars, each distinct from the step chevrons and the marker glyphs (Layout, Phones, Replay mode).
  - Track, 12 px on: a 6 px `color.track` bar, `radius` 3 px, the part already played in `chalkSoft`. Ticks 2 by 14 px in `chalk` at the snap, at each event the timeline names (its own words) and at the whistle; a Flag tick in `color.signal`. Nothing else is marked. A one-finger drag on it is the track's, a pinch still zooms the page: `touch-action: pinch-zoom`, never `none` (Phones, Gestures). On phones (replay mode): a 44 px tall touch area, its ends 32 px in from the screen edges, and on release a playhead within 8 px of a marker tick settles on the marker.
  - Playhead: a `chalk` bar 4 by 24 px, `radius` 2 px, with a 2 px `color.bg` casing, 6 px wide on hover, drag and focus, with no tween. Never a disc: a disc is an offense mark (Principle 5). Hidden while the board shows another frame (a new possession's lineup) until you touch the bar.
  - Readout, 12 px on: the name of the last tick at or before the playhead ("Snap", "Fumble", "Whistle", "Before the snap") in `type.note` `chalk`, because it states a fact; "Last play" in `chalkSoft` when the playhead is hidden, because it is a label. Its width is set once per play, so the track never changes length while you scrub. No time figure: screen time is not game time.
  - Paths toggle (`scrub.paths`), 12 px on, at the row's right end: a button with `aria-pressed`, `radius.sm`, 32 px tall, padding 0 12 px, "Paths" in Inter 600 15 px. Off: `color.surfaceRaised` fill, label `chalk`, hover `color.select`. On: `color.chalk` fill, label `color.bg`. Pressed as a row is. Key P. Default off, kept in this browser (not in the save, not in Settings). On, the board draws each player's path in every frame of the last play, at rest, scrubbed or replaying (Marks, Paths). Job: the paths are there when you study a play and gone when you watch one.
  - While the board shows the last play, at rest on the whistle frame or scrubbed, its camera follows the ball the way the live play did, so the ball is always on the board: the ball as drawn, so after an incompletion the board shows it back at the line (Camera). Previews and lineups keep the board's own camera.
  - Read only: it changes nothing in the game and moves you nowhere, so it is not one of the seven choices. Job: lets you look again at the moment the play turned.
- Matchup strip (`hud.matchups`): on the stage, no surface, 12 px under the board and 16 px above the legend, the board's width, fixed height (label line plus two rows at the current text scale). Without the board it is the last block of the left column; in one column it sits above the call sheet. Label line: `type.label` `chalkSoft` "Matchups", 8 px, help in `type.small` `chalkSoft`. Rows: at least 28 px, 6 px apart: name in `type.note` `chalk` (40% of the width), the meter, the verdict in `type.note` 600 `chalk` right aligned. Read only; it adds nothing to the seven. Nothing in it animates; when the focus moves, the rows change on the next frame. Content: docs/specs/m2-star-pip-and-matchups.md.
  - Order with the scrub bar (docs/specs/m2-play-scrubber.md, settled 2026-12-05): the scrub bar comes first. Board, 8 px, scrub bar, 12 px, strip, 16 px, legend. The strip is anchored above the legend and never moves; when the bar shows, its 40 px (the 8 px gap and its 32 px row) come out of the board, and the strip's 12 px is measured from the bar instead of the board. No gap figure changes. Why: the bar is the board's own transport control, its playhead is the board's frame, and a control reads as belonging to the picture it moves only when it touches it (the 8 px gap binds it, the 12 px gap sets the strip apart). The strip is about the next call, so it stays still while the bar comes and goes between screens of a call. On phones there is no scrub bar (replay is a mode, Phones), so nothing competes for the spot and the strip sits right under the field.
  - Matchup meter (`hud.matchupMeter`): in the drive tracker's frame, the offense's side glyph at 14 px at the left end and the defense's at the right (on kicks the kicking team is the offense), each 4 px from a track 8 px tall, `radius` 4 px, `color.track`. The fill grows from the center toward the side with the edge, 1, 2 or 3 thirds of that half, in that team's flat fill with the tier's inset ring, square at the center and rounded only at its outer end; each third at least 16 px. None when even. Over the fill, the tracker's midfield tick: 1 px `chalkSoft`, 16 px tall, at the center. Never animated. The verdict always prints the meaning in words.
- Right column: the call sheet, the one sheet on the screen. `color.surface`, 1 px `color.hairline`, `radius.lg`, padding 20 px 24 px, no shadow. It opens with the breadcrumb in `type.label` ("Play type", "Pass plays, Shotgun", "Defense: Nickel"), then the rows or play cards, then the status line. What the menus contain is set by the specs; the sheet never gains a choice from this file.
  - **Home and Why sheet** (`docs/specs/m3-calling-screen-playbook-and-routes.md`, "First slice"): on offense, defense and two-point tries, Home opens ahead of All calls with up to three coordinator picks (1 to 3, cards or text rows on desktop, tiles on phones; stacked full-width cards from 400 px * textScale of pick+reason height on the wide stage), the coordinator line, optional clock advice above the picks, a fixed-height reason line with `W Why` (desktop) or a 44 px `Why` button beside the breadcrumb (phones), and fixed rows `4 All calls`, `5 Same call` and `T Timeout`. `W` or `Why` opens the read-only Why sheet over the calling card / command panel (desktop) or under the board / score bug with a sticky full-width Close button at the foot (phones). Under reduced motion, Home and Why open with a cut (no `sheet-in` animation).
- Legend (`hud.legend`): key hints on the stage at the bottom of the content, `type.key` hints with `type.small` `chalkSoft` labels, padding 10 px 0. No surface, no border. When coordinator picks are present on Home or Try, the calling screen's legend includes "W Why" (dropped when there are no picks); while the Why sheet is open, the legend lists only the sheet's keys ("1 2 3 Switch pick" when 2+ picks, "Up Down Scroll" when scrollable, and "Esc Close"). While the scrub bar shows, the calling screen's legend adds "R Replay", ", . Step" and "P Paths" after "M Player cards", and drops them when the bar goes. When a pip is on the board, the legend ends, 24 px after the last key hint, with the 12 px pip and, in `type.small` `chalkSoft`, "Elite: can make standout plays (a rating of 90 or more)", the number from data. A key to a glyph, not a key hint: no key box, not focusable, not a choice. In touch mode the legend's key hints hide; the pip entry stays, because it is a key to a glyph, not a key hint. Phones have no legend row: there the pip's meaning is on the player card's Elite section, one tap on the mark away (Still open). Where the screen can scroll it is sticky, on a `color.bg` backing so rows passing under it stay out of the keys: opaque on menu screens, where table lines showed through it, and at 0.85 in a game. When the keyboard moves the selection, the selected row, card or roster line scrolls, by the smallest amount and at once, until it sits fully clear of the legend; moving to the first one scrolls to the top first, so the heading above it shows. A screen that opens starts at the top, then shows its selected row clear of the legend the same way. Hover never scrolls.

#### Calling screen, wide

One stage, no margins. The grass stays where it is at the snap and only the right side changes.

- Left: the board, at the play screen's scale, left edge and top edge, then the last play strip, then the scrub strip when it shows. Right: the header slab, the tracker strip, the command panel on `surface`. Under both: the legend strip. Sizes: spec GD16 to GD24.
- Header slab: your team's fill and outline color. Down and distance in `type.stageDown`, the spot and "You're on offense" under it.
- Play cards: square tiles that fill the panel with 2 px seams, art on top at one scale per screen, name in display type. The selected tile has the row's fill and gold bar.
- Last play: a strip under the board, the result in display 700 26 px.

### Play screen

```
+--------------------------------------------------------------------+
| [ SCORE BUG ]                                                      |
|          +-------------------------+   This play                   |
|          |                         |   (O) You: Shotgun, Short pass|
|          |   portrait field        |   (X) They: Nickel Cover 4    |
|          |   offense attacks up    |                               |
|          |                         |                               |
|          |                         |                               |
|          |                         |   Space Skip   S Speed 1x     |
|          |                         |   M Player card               |
|          +-------------------------+                               |
+--------------------------------------------------------------------+
```

The field is the picture. The rail is its caption: words on the stage beside it, no cards.

- Rail width `railW = clamp(300px, 340px * textScale, 420px)`, gap 24 px, stage padding 24 px.
- If `columnWidth + 24 + railW <= windowWidth - 48`: the field and the rail are centered as one group. `column.left = floor((windowWidth - (columnWidth + 24 + railW)) / 2)`, rail left = column right + 24.
- Otherwise (for example 800x536, or 1024x600 at 125% text): no rail, the column is centered alone, and the rail's key hints go into the top bar.
- The column runs the full height under the top bar. It casts no shadow.
- Rail (`hud.playRail`): read only, no choices, no surfaces. 16 px from the top and bottom of the column's height.
  1. Top: `type.label` "This play", then each team's call on its own line in `type.row` `chalk`, led by that team's side glyph at 14 px: "You: Shotgun, Short pass." and "They: Nickel Cover 1 Blitz." Job: what you are watching, while you watch it.
  2. Between them: `type.label` "On the field", then up to two matchup rows (`hud.matchups`) from the real calls, from the set phase through the hold, always wrapped (the name on its own line, the meter and the verdict under it).
  3. Bottom: Space Skip, S Speed (value), M Player card, as key hints with `type.small` labels. Job: the controls that work right now. The key block ends with the pip key when a pip is on the field.
- No result in the rail. At 1x the play screen holds only about 400 ms after the whistle (800 ms on a score), and the calling screen's last play shows the result a moment later. Moments (Motion) carry the big ones.
- Defense on Auto (docs/specs/m2-auto-defense.md): while their drive plays out, the rail's one exception to both rules above. Top: `type.label` "Defense: Auto", then the last committed play's short result in `type.resultShort`. Bottom: A Take over, S Speed (in the top bar with no rail). The field cuts to each play's whistle frame with no motion; only banners and scores play. Job: how their drive is going, and the way back in. Taken over, the label reads "Defense: Played" and the A hint goes.
- Sim ahead (docs/specs/m3-sim-through-and-speed.md): the same rail. Top: `type.label` "Simming to the end of the half", then the last play's short result. Bottom: A Take over, S Speed, Space Skip. Only banners and scores play. The other plays move the ball to its new spot with no players on the field, and the stretch's last play gets its whistle frame when it ends. Take over stops at the next request and leaves the Defense setting alone.
- Player card on the play screen: with a rail, it opens over the rail (top aligned with it, the rail's width), covering nothing on the field. With no rail: width `min(280px, fieldWidth - 16px)`, 8 px from the window edge, 8 px under the top bar, on the half of the window away from the player's mark, over the field. This is the one thing allowed over the field, because opening it pauses the play.

#### Play screen, wide

- The field is flush left. The rail fills the rest with two team slabs, the defense's on top and the offense's below, as they line up on the grass. A window with under 300 px left over uses the layout above.
- Before the snap each slab holds its nickname, as wide as the slab allows, against the seam they share: a face-off. No call and no art, so nothing is given away. At the snap the call and its play art wipe in together.
- Keys: a 40 px strip at the rail's foot. Details: spec GD29 to GD34.

### Phones (stacked and short)

The look on a phone is this file's look: no new color, font, radius, shadow, motion token or gradient. This section holds the rules that differ. Full layouts, example budgets and fit steps: docs/specs/m2-phone-layout.md.

- **One field.** In stacked and short modes, whenever the calling screen shows the board, the board and the play screen's field are one canvas at one scale: `s` never changes between calling and playing. What changes is what sits under or beside the field, the call sheet or the play bar. Stacked scale: `s = (width - side insets) / 55.3`, so the browser's bars growing or shrinking never rescale a mark. When the calling screen can't show the board (stacked fit step 5, or text over 125%), the field comes and goes by "Without the board" (Screen transitions). Job: the eye stays on one picture from the call to the whistle.
- **Stacked calling screen**, top to bottom, full width: the top band (`env(safe-area-inset-top)` plus 8 px; the bug 12 px from the left, 8 px under 360 px wide; no fill), the situation strip, the Last play line, the field, the matchup strip, the call sheet docked at the bottom. The board shows when it is at least 19 yards tall at its `s` (`BOARD.minH` 180 px over 9.44, the desktop minimum in yards) and text is at most 125%; otherwise the spec's fit steps run in order.
- **The field on a phone:** full bleed, no radius, no side border, 1 px `color.hairline` top and bottom. Height: what is left. Board camera: as on desktop in stacked mode, except that the deepest-mark move stops where the line of scrimmage would come within 1 yard of the board's top or bottom edge or its down tag would leave the board; in short mode, the play's camera at the set (Short). Job of the limit: every depth on the board reads from the line, and a line on the board's hairline edge reads as the border; when the deepest man and the line don't both fit, the deepest man is cut.
- **Situation strip** (`hud.situation`, phone form): one 44 px line on the stage, 12 px side padding, flush under the bug on every phone game screen but replay mode. Your side glyph (24 px), the down in display 700 28 px, the spot in display 600 22 px, then the side words ("You're on offense") in `type.note` `chalkSoft` when they fit on the line, else visually hidden and still read by screen readers. On first screens of a call, a "Menu" text button at the right end: Inter 600 15 px `chalk`, 44 by 44 px target, no fill; it takes Esc Menu's place, so it moves a choice and adds none. Menu is pinned at the right end and never moves or hides; when the Last play line is hidden, and only then, a "Last play" text button in the same style sits right before Menu, 6 px apart, with the free space before the pair. Everything in the strip caps at 125% text (`--bar-scale`, the bug's cap): it is a fixed 44 px line, and each fact in it is also in the Last play sheet at full scale. When the strip is too narrow, in order, stopping at the first that fits: the side words are visually hidden; the side glyph hides (the board's marks and the breadcrumb still say your side; the side words stay for screen readers); the down drops to display 700 22 px, the spot's size; the side padding drops to 8 px plus the insets (the top band's figure under 360 px wide); everything in the strip drops to 100% text (`min(text scale, 1)`, the bug's step 7). At 150% and 200% text the strip is the 125% strip, because of its cap, and takes the same steps. The down, the spot and both buttons are never hidden or cut; Menu is never the thing that gives; if a strip still overflows, report the width to art-director. The drive tracker gets its own 28 px line under the strip only when the board stays at least 19 yards tall with it; otherwise it lives in the Last play sheet. At the end of the 1st and 3rd quarters the line score (`hud.lineScore`) takes the tracker's place until the next snap, one row per team (swatch, the bug's name form, the quarters, the total, display 700 22 px tabular, about 52 px tall), and yields with it; when it yields it heads the Last play sheet instead. On the play screen the same down line stays put (Menu hides), with the "This play" lines under it.
- **Drive tracker row** (stacked): the 28 px track with the drive line under it, as tall as the two need. When the board would go under 19 yards the drive line hides first, then the track. Neither is ever cut off. The track and the line start at the left edge of "Last play".
- **One call, one field:** between the menu screens of one call, a block above the call sheet (drive line, track, Last play line, field) may hide but never comes back until the next call. Job: a block that returned would move the field between two screens of the same choice.
- **Last play line:** 12 px side padding, on the stage. `type.label` "Last play" alone on its label row, no button; the result line's text in Inter 600 17 px `chalk`; the why headline in `type.note` `chalk`; team chips as on desktop. The whole line is one target that opens the Last play sheet (so does the strip's Last play button while the line is hidden): the full Last play card, the drive tracker and drive line, the Details groups, then the rows Copy details, Game log, Replay, with Close at its top right (HUD, Close). Replay carries the key chip R (keyboard mode) and sits after Game log, so 1 and 2 keep their keys. With no replay record it is off with its reason, never hidden, so no row moves: "No replay for this play.", or before the first play Copy details' reason. Under reduced motion it is on, and replay mode shows stills. Job of the row's place: on a phone the line is the why's only place on screen, and a 44 px button on its label row made every form of the line taller and went away with the line at the fit steps; the sheet reaches the last play at every size, so replay lives there alone. Desktop keeps D and its separate details sheet.
- **Drive summary** on a phone: takes the Last play line's place, in its form. It opens the same sheet, which starts with the summary. It never hides: where the fit steps hide the Last play line, it is one line with no label ("Pilots: 4 plays, 13 yards, 2:16. Punt."), display 600 15 px `chalk` at `min(textScale, 1.25)`, 44 px tall, and the board gives up the height.
- **Matchup strip** on a phone: the desktop strip's look, on the stage, 12 px under the field and 12 px above the call sheet (stacked), or between the Last play line and the call sheet in the side column (short). Its rows always take the rail's wrapped form (the name on its own line, the meter and verdict under it), at a height fixed per screen. It is the first block to yield after the tracker line: stacked fit step 1b, before the why leaves the Last play line; in the short side column, the first fit step. Job of that place: the why is the engine's own account of the last play and has no other place on a phone screen, while the strip, the tallest block above the sheet, holds content in touch mode only under a finger. Without the board, the board's space goes to the Last play line first, then to the strip if it fits whole; it is never cut. In touch mode with no finger down there is no focused row, so it shows its label line and "Hold a formation or play to see the matchup." in `type.note` `chalkSoft`, space held; a held tile's matchup shows on the next frame, as a hover does on desktop, and lifting brings the line back. Not on the phone play screen or in replay mode.
- **Call sheet**, phone form: `color.surface`, top corners `radius.lg`, a 1 px `color.hairline` top edge, padding 12 px, bottom padding 12 px plus `env(safe-area-inset-bottom)`. The breadcrumb (`type.label`), the tiles, then the note line (`type.note`). It shows one text at a time, the first that applies: "Working..." while the sim is late; the status the last press set (a hold clears it), else, by keyboard, the highlighted off row's reason; while a finger holds a tile, that tile's note, or blank; at rest, the storage warning; else the one-time help ("Hold a row to see it on the field. Lift to call it, slide off to cancel."), shown until the first hold preview and never again. Status parts are never joined on the line; the `role=status` text still carries them all. Job of the order: a press's answer and a hold are what the player is doing now, the storage warning is the one lasting fact and must reach a player who never holds a tile, and it never shows under a hold, where it would read as that tile's note. The note line's height is set when the menu opens, to the tallest single text it can show on that menu at the sheet's width, the storage warning always counted, and never changes while the menu is up. Job: a note that wrapped on a hold would push every tile up under the finger. A held tile with no description leaves the line blank, at its height; a held off tile shows its description, never its reason again (the reason is on the tile).
- **Call tiles:** each row of the call sheet is a tile with the play card tile's form and states (Principle 6's play card exception, extended, not a new surface). `radius.md`, min height 48 px, padding 10 px 12 px, 6 px between lines, 8 px between columns. A tile has one or two parts, as a play card does: the label, then, on formation and package tiles and on off tiles, a bottom line in `type.small` `chalkSoft` (the personnel line, or the reason). A two-part tile has 8 px top and bottom padding. Rest: `color.surfaceRaised` fill, label `type.row` `chalk` (11.28 on the sheet, the play card figure; the bottom line 5.91, the play card's personnel figure). Held: `color.select` fill, the 3 px gold bar, label weight 600, the bottom line in `chalk` (as a selected row's note). Pressed: `scale(0.98)` for `dur.fast`. Off: no fill, label `chalkSoft`, the reason on the tile's bottom line, so an off tile differs by fill, color and words. Two to a line (three from 600 px of the sheet's inner width, measured on the sheet after the safe-area insets and its padding, never a viewport width) when, at the current text scale, the label fits the cell on one line, the personnel line on one line and an off reason in at most two lines; else the full line. A line is as tall as its tallest tile. In touch mode a tile's hidden key hint takes no space, so the label starts at the padding; the tile keeps its height, pairing is measured that way, and tiles reflow only when the input mode flips, never under a held finger. Job of the rule: the empty slot has nothing to do on a touch screen and costs a 320 px tile the width its personnel line needs. Always in key order, left to right, top to bottom. Reach: if a tile's top still sits above the reach line (docs/specs/m2-phone-layout.md, PH11), tiles drop to 44 px tall with 4 px between lines (two-part tiles 6 px top and bottom padding), short mode's step; never under the 44 px target. Row notes move to the note line, except an off reason and a call spelled out ("Same call: Shotgun, Short pass"), which stay on the tile. No card art on phone tiles: the board is the picture. Text over 125%: one tile per line, no board, the sheet scrolls inside itself, nothing truncates. Job of the rest fill: with key hints hidden, nothing else says where one target ends and the next begins.
- **Tap and hold.** A press and release on one tile picks it, the same path as its key. On press the tile takes the highlight and the board shows its preview at once, the desktop hover preview; sliding to another tile moves the preview; a release off the pressed tile or off the sheet picks nothing. No timer.
- **Input mode.** The last input sets it: a touch `pointerdown` sets touch mode; a key press without a modifier, or a `pointermove` whose `pointerType` is "mouse", sets keyboard and mouse mode. Legacy mouse events never switch it, because a tap fires them too. Touch mode hides key hints and the legend's key hints and the resting highlight (Rows). Hover styles live only under `@media (hover: hover)`, and the hover paths run only for `pointerType` "mouse". Input mode never changes the layout mode.
- **Stacked play screen:** the bug, the strip's down line unchanged, then the "This play" lines (12 px side padding, `type.note` `chalk` at `min(textScale, 1.25)`, each call led by its side glyph at 14 px), the field, then the play bar. Each call wraps, never clips, with a hanging indent so a wrapped line starts under the text, not the glyph; the block takes its measured height, set at the snap and fixed through the play (42 px for two one-line calls, up to 84 px at 100%), and the field starts at its bottom. If at 125% it would leave the field under 40 yards, its type drops to 100% first; a call that still needs a third line gets it, because words are never cut. Play bar: on the stage, no surface, two half-width 48 px buttons, "Speed 1x" on the left and "Skip" on the right, as tiles (`color.surfaceRaised` at rest, `color.select` pressed), 8 px apart, 12 px plus the side insets from the edges, 8 px above, 8 px plus the bottom inset under them. A tap on a mark opens the player card and pauses, as M does; a tap on empty field does nothing, so a skip habit can never become a call. Misfire guard: in touch mode, a call tile ignores a press that starts within `touch.rowGuardMs` (designed 300 ms, `data/ui/motion.json`) of the calling screen appearing (Principle 9's one exception). The screen appears when the sheet starts to fade in (`dur.snap` plus the 40 ms stagger after the switch; at once under reduced motion and on the "Without the board" return), and the guard covers the time from the switch to then as well, because a tile that can't be seen yet must not take a press.
- **Defense on Auto** on a phone: the rail's two lines take the "This play" lines' place, in their type with no glyph, and the play bar gains a third button: Speed, Skip, Take over. Once pressed it stays in place, `chalkSoft`, and does nothing more.
- **Sim ahead** on a phone: the same two lines and the same three buttons, with "Simming to the end of the half" as the first line.
- **The snap and the return, stacked.** Snap: the call sheet, the Last play line and the matchup strip hide in one frame. The field's bottom edge moves down to the play bar's top and its top edge to the "This play" lines' bottom, both over `dur.snap` `ease.standard`, while the camera carries the line of scrimmage from its board position to 70% of the new height on the same curve. Scale never changes. The board's full-strength routes drop to 40% over `dur.fast`. The play bar and the "This play" lines fade in together over `dur.screen` `ease.out`, from the snap's first frame, alongside the field's edge motion, with no rise: a control is seen from the first frame it takes a press, and a bar that slid under a coming thumb would be a moving target. Skip and Speed take presses from that first frame. The strip's down line doesn't move. The set phase runs during it and is never delayed. Return: the play bar hides in one frame; the field shrinks back to the board's height over `dur.snap` while the camera eases to the camera of the board's resting frame (on the whistle frame, the follow camera of Calling screen, scrub bar); then the Last play line, the matchup strip and the sheet fade in and rise 8 px over `dur.screen`, 40 ms apart. The strip's down swaps by the bug's down-change motion. The snap keeps the line of scrimmage on the field on every frame; the return keeps the ball, and the line too whenever both ends of the return show it. Job: at the snap the eye is on the line, at the whistle on the ball, and a camera held on the line after a long play would slide the result out from under the eye. Reduced motion: cuts.
- **Short (sideways):** the field column on the left, full height inside the insets, `s = min(fieldHeight / 50, (usable width - side column - 16) / 55.3)`, raised to 5.75 when the height term falls under it and the field is at least 230 px tall (the field then shows `fieldHeight / s` yards, never under 40). The side column, `clamp(320px, 42% of the usable width, 420px)`, holds the bug, the strip, the Last play line, the matchup strip and the call sheet; on the play screen, the bug, the strip's down line, "This play" and the play bar at its bottom. If the field is height-bound the group is centered. Field left, sheet right, as on desktop. The Last play line takes one or two lines of text under its label: the largest of its forms (the result and the why, the result alone, the result's first sentence) that fits two lines, the first sentence in state 2, and a first sentence that needs a third line shows whole. When the column runs short, the line steps down through those forms before it becomes the strip's Last play button. At the snap the field doesn't move, its camera included: in short mode the board's camera is the play's camera at the set, the line of scrimmage 70% down with no move for your deepest lined-up mark, so the last calling frame and the play's first frame are one picture, and the whistle frame's camera carries into the return unchanged. Job: in short the board is the play's own window at the play's scale, so its preview is the play's first frame; a tween or a cut at the snap would move the whole picture under the eye. The side column swaps in one frame, and the "This play" lines and the play bar fade in as in stacked mode, while the bug and the strip's down line stay put. The bug's phone fit steps and the tile pairing rule apply in the side column as at 320 px. When the short fit steps hide the note line, the status shows in the breadcrumb's place, one part at a time, the first that is set: "Working..." while the sim is late, then the status the last press set (else, by keyboard, the highlighted off row's reason), then the storage warning, which holds the place whenever nothing above it is set. The place keeps the height of the tallest single part it can show on that menu, the storage warning always counted, and never changes while the menu is up; the note line's `role=status` still carries the whole text. Job: a joined status would hold room for three parts on every calling screen, and a player must always see that the game isn't saving.
- **Replay mode** (phones; the play scrubber's phone form). The phone has no scrub bar: the Replay row on the Last play sheet, or R on a keyboard (on the calling screen, or picking the row while the sheet is open), opens replay mode. The Last play sheet leaves in one frame; the call sheet, the Last play line and the matchup strip hide in one frame; the field's edges move to the play screen's rect over `dur.snap` `ease.standard` with the scale unchanged; the replay plays from the set at the speed setting. The strip line reads "Replay: last play" in `type.row` `chalk`, with the Paths toggle (`scrub.paths`, its desktop look in a 44 px tall target) and "Done" (44 px target) at its right end, 6 px apart, Done last. When the line is too narrow the title reads "Replay" first. Paths and Done never hide. Under the field, the scrub panel on the stage with no surface: the readout (`type.note` `chalk`), then the track, full width less 32 px each side, with a 44 px tall touch area (the 32 px keeps a drag off the system's edge back gesture), then five 44 px buttons 12 px apart: previous marker, step back, play or pause, step forward, next marker. On release, a playhead within 8 px of a marker tick settles on the marker. Glyphs are flat code-drawn SVG, 16 px, `chalk` on `color.surfaceRaised` (about 15.3 over the stage), each a distinct shape: play, a filled triangle pointing right; pause, two filled bars; previous and next marker (`scrub.prevMarker`, `scrub.nextMarker`), a filled triangle against a 2 px bar; step back and forward (`scrub.stepBack`, `scrub.stepForward`), an open chevron stroked 2 px with round caps and joins, never butt caps. No disc anywhere: off the field a chalk disc is the offense mark. `aria-label`s: "Previous marker", "Step back", "Replay" or "Pause", "Step forward", "Next marker". Done and system back return to the calling screen, not to the Last play sheet, with the exact resting frame and its camera (the whistle frame's follow camera, or the board's own camera on a lineup), by the snap's return motion; focus goes to the Last play line, or the strip's Last play button when the line is hidden. Job: after watching, the common next step is a call. Nothing in replay mode changes the game, and it is not a choice screen. Reduced motion: no replay, the play button off with its reason in the readout; stepping, markers and dragging work as stills. The track, its ticks and playhead, and the play or pause button are `scrub.track` and `scrub.button` in their phone form (Layout, Calling screen, scrub bar).
- **Overlays on a phone** are sheets from the bottom: pause, settings, controls, box score and game log, the Last play sheet, review and notice screens open full width under the bug, `color.overlay`, top corners `radius.lg`, `shadow.3`, `color.hairlineStrong` edge, rows pinned at the bottom, content scrolling above, with the overlay motion in Screen transitions. In short mode the Last play sheet spans the full usable width under the bug's band, in short mode's order: its content scrolls on the left, in the field column's width, and its rows sit on the right, in the side column's place, pinned at the bottom, 16 px apart, one sheet with no divider. The three rows (Copy details, Game log, Replay) are 48 px with 6 px gaps; when that doesn't fit the column's height they drop to 44 px with 4 px gaps, short mode's tile step. Close stays at the sheet's top right. Job: three rows pinned under a 320 px column left the card about one line; side by side, the card gets the sheet's full height and the rows stay where the thumb had the call tiles. It covers the field as any overlay may; the field is unchanged under it. The other sheets that are mostly content to read take the same split in short mode: the box score and game log, halftime and final (the title, the face-off band, the line score and the rest on the left) and Controls. Settings and Pause are rows, so they stay over the side column, under the thumb. Outside the split, on the box score and log, halftime, final, Settings and Controls, rows that would take more than half the sheet's height (200% text, the box score's tabs) follow the content instead of pinning, and the sheet scrolls as one; system back still does Esc. Job: pinned rows over half the sheet leave the content a slit. The Last play sheet and the player card always pin theirs. The player card opens from the bottom, its top 16 px below the tapped mark's bottom; if that leaves under 240 px, it opens from under the strip and runs down to 16 px above the mark's top. It never covers its mark, and that wins over the 240 px: when neither side has 240 px, it takes the taller side, the top side measured from under the bug, with its header band and footer pinned and its body scrolling between them. Previous and Next are buttons in its footer; a sideways swipe on the card pages too, except one that starts within 32 px of a screen edge, which belongs to the system's back gesture.
- **Targets:** every tappable thing at least 44 by 44 CSS px; call tiles and the play bar 48 px tall; dense table rows 44 px in touch mode (32 with a mouse); 6 px between targets.
- **Dense tables** (box score, game log headers, franchise tables): columns drop right to left in each table's own priority order, never the sorted column, never the name; when the rest still overflow at the current text size, each row becomes two lines, the name, then the values as "label value" pairs, every column's pair, the dropped ones back too; at 200% text every dense table takes the two-line form. No table scrolls sideways: a column off screen is a fact you can't see. Exceptions: a roster's two-line form shows only the name, position, depth, overall and the sorted column, since the rest is on the player's card, and its names never wrap in the one-line form; an upright phone's trade table has no Depth, and its last column always holds the width of "In" (accessible name "In the offer"), so adding a player moves nothing. A table whose facts show nowhere else (Leaders) never drops a column: it goes from one line a row straight to two. Leaders' two-line form puts the ranked number at the right end of the name's line, with no label, because its list's heading names it. Leaders and the roster's season stats take the two-line form on desktop too when a line doesn't fit. In a table of games, a team name never breaks inside the word: first the result word ("Final") moves to its own line under the two teams, then every team in the table shows its `team.<id>.code`, and screen readers still hear the nickname.
- **The bar** (a franchise screen's choices, pinned at the bottom): no button moves because of what is selected or switched on. A button whose words change in place (Roster's "Season stats" and "Ratings") keeps the width of its widest words, on desktop's legend too, and the draft's Draft button always has room for two lines of its label. Job: a second tap in the same place must never land on another choice.
- **Franchise screens at large text (150% and up, phones):** the draft board comes straight after Position and Sort, with the digest, next pick and needs under it (upright); on the in-game player card the whole header band (name, number, position, team, overall) stops growing at 125%, and the card opens below its mark only where it gets 240 px times `min(textScale, 1.5)`, else on the taller side. Its header scrolls with the body and its footer stays pinned (docs/specs/m2-player-cards.md): at least one whole rating and part of the next can show, so it is plain there is more.
- **Order on a phone:** the hub's choices come right after the matchup band, then the division table. Compare teams upright shows the list first, and the comparison over it once a team is picked. After Propose, the answer scrolls into view. At Final the band's disc says FINAL (FINAL OT after overtime), as in week results.
- **Gestures.** System back does what Esc does on every screen past the main menu, in and out of a game; on the main menu it leaves the site (docs/specs/m2-close-and-back.md). In game mode the page never scrolls or bounces (`overscroll-behavior: none` on `html` and `body`). Pinch zoom of the page stays allowed (no `maximum-scale`, no `user-scalable=no`, and no `touch-action: none` anywhere); double-tap zoom is off on controls (`touch-action: manipulation`). A control that takes a one-finger drag or slide (the scrub track, in both forms, and call tiles) uses `touch-action: pinch-zoom`, or `pan-y pinch-zoom` where its container scrolls, so the finger is the control's and a pinch still zooms. No text-selection callout on rows, buttons or the canvas; text in sheets stays selectable.
- **Viewport and chrome:** `viewport-fit=cover`, every edge of the layout padded by its `env(safe-area-inset-*)`; `theme-color` is `color.bg` (#0A0D14), so the browser's chrome reads as the stage. The installed app (web app manifest, `display: standalone`) takes `color.bg` for `theme_color` and `background_color`, and its icon is `app.icon` (Art slots).
- **Haptics:** none. There is no room in Settings for an off switch.

## HUD

### Score bug (`hud.scoreboard`)

One fused unit, the way a TV bug is: team color in solid blocks, the scores the biggest thing in it on its darkest surface.

```
+----------+------+----------+------+---------------+-------------+
| CRANES   |  o 7 | OUTRIDERS|  10  | 2ND  14:53    | 3RD & 4     |
| = = =    |      | = = You  |      |      Stopped  | OPP 38      |
+----------+------+----------+------+---------------+-------------+
  plate     score   plate     score   game segment    down segment
```

Desktop: a strip the full width of the window, 64 px, flush to the top and left edges, square, no ring, 2 px `bg` seams between segments. Wide type: names 28, score 56, clock 30, down 32, period 18. The rest of this section is the bug on phones, and its content everywhere.

48 px tall, `radius.md` on its outer corners only, `overflow: hidden`, a 1 px `color.hairlineStrong` ring, no shadow. Segments sit flush, separated by 1 px `color.hairline` dividers. Left to right:

1. Away team, then home team (`hud.team`), each in two parts. Away is left, home is right, the broadcast order.
   - Name plate: flat team fill, the tier's inset ring, padding 0 14 px. Name in `type.bugName`, in the slot's outline color. Under it, 4 px down, the timeout bars (`hud.timeouts`): 14 by 4 px, `radius` 2 px, gap 3 px, in the outline color, spent ones at 0.30; the text count stays for screen readers. Challenges (`hud.challenges`, when built): 6 by 6 px squares, `radius` 1 px, same colors, after the bars. The human's team carries a "You" tag after the bars: pill, `color.scoreBox` fill, bug small 600 `chalk`, padding 1 px 6 px.
   - Score box (`hud.score`): `color.scoreBox`, min-width 64 px, padding 0 12 px. Score in `type.bugScore` `chalk`, in a `min-width: 2ch` right-aligned box.
   - Possession (`hud.possession`): a 12 by 7 px `color.signal` ellipse inside the score box of the team with the ball, 6 px left of the digits, vertically centered. The word "ball" stays in the DOM, visually hidden.
2. Game segment (`hud.clock`, `hud.clockState`): `color.surface`, padding 0 14 px. One line: the period in `type.bugPeriod` `chalkSoft` ("1ST", "2ND", "HALF", "OT", "FINAL"), 6 px gap, the clock in `type.bugClock` `chalk`, baselines aligned; under it, right aligned, the clock state in bug small `chalkSoft` ("Running", "Stopped"). Under 2:00 of a half the clock turns `color.signal` and the "Under 2:00" tag appears outside the bug, 8 px to its right (pill, rgba(255, 203, 61, 0.16), bug small 600 `signal`).
3. Down segment (`hud.downDistance`): `color.surface`, padding 0 14 px. "3RD & 4" in `type.bugDown` `chalk`, the spot under it in bug small 600 `chalkSoft` ("OPP 38"). Hidden at Final. The situation line repeats this in large type on the calling screen; both stay, because the bug never changes shape between screens. On a phone the segment leaves at fit step 10 on every game screen alike, so the bug still keeps one shape.
4. Tempo (`hud.tempo`) when not Normal: a tag outside the bug, 8 px right of it (after the Under 2:00 tag if both), `chalkSoft` on `surfaceRaised` ("Hurry-up", "Run the clock").
5. Right edge of the bar: key hints for what works now (Esc Menu while calling; Space, S, M during the play when there is no rail).

How the bug moves (with reduced motion the new value appears at once, no slide or roll; the first-down fill still shows, as a state, without its fades):

- Score change (`hud.score`): odometer. Inside the score box (clip), the old number slides up and out (translateY 0 to -100%) while the new one slides up into place (100% to 0), `dur.tick` `ease.standard`. With it, the score box goes from `scoreBox` to the scoring team's fill at 0.35 over `dur.fast` and back over 480 ms `ease.standard`. When a moment banner shows the new score, the bug changes on the same frame the banner's sub line appears, so the two never disagree.
- Down change (`hud.downDistance`): the old text moves up 8 px and fades over `dur.fast`; the new text comes from 8 px below and fades in over `dur.base` `ease.out`. The spot does the same with it. The situation line's down does the same.
- First down (`fx.firstDown` in the bug): when the play's result is a new first down for the same team, after the swap the down segment fills `color.signal` with `ink` text (fade in `dur.fast`), holds, and fades back over `dur.base`; 900 ms in total. One flash, never repeated.
- Possession change (`hud.possession`): the glyph slides from one score box to the other along the bug, above the plates, `dur.tick` `ease.standard`. Then the down segment swaps as above.
- Timeout used (`hud.timeouts`): the rightmost lit bar dims to spent over `dur.slow`.
- Period change: the period word swaps as the down does. The clock resets without motion.
- The clock itself never animates: it ticks during the run-off, one value per frame of the existing count.

Bar type scale: every font size in the bar uses `--bar-scale: min(var(--text-scale), 1.25)` instead of `--text-scale`, except the score, which never goes above 44 px. At 125% every line still fits 48 px. The situation line follows the full text scale.

When the bar is too narrow, apply these fit steps in order, stopping at the first that fits:

1. Hide the key hint labels.
2. Hide the clock state word.
3. Hide the key hints.
4. Hide the tempo tag.
5. Hide the Under 2:00 tag (the clock stays `signal`).
6. Visually hide the "You" tag (screen readers still read it).
7. Bar type at 100% (`--bar-scale: min(var(--text-scale), 1)`).
8. Bar type at 85% (`--bar-scale: 0.85`), segment padding 0 8 px, score box min-width 52 px.
9. Team names at `calc(16px * var(--bar-scale))`.
10. Phones only: the down segment leaves the bug for the situation strip, which sits flush under the bug on every phone calling and play screen. The strip already prints the down in larger type, so on a phone the bug's down is a duplicate.
11. Phones only: team names become `team.<id>.code`, a designed three-letter code from the nickname ("EMB" for the Embers), never a cut word. Data: `data/teams/names.json`, checked by the pipeline's real-league name check, because three-letter city codes are a real league's marks.
12. Phones only: timeout bars 10 by 4 px with 2 px gaps.
13. Phones only: the period moves under the clock, right aligned, into the line the clock state word left at step 2, at its own size and color. The game segment becomes clock over period, as the plate is name over bars. Nothing shrinks, so this goes first of the last two.
14. Phones only: every cell's side padding 6 px; timeout bars 8 by 4 px with 2 px gaps.

No fit step shrinks the score.

Score, clock, down and distance and the team names are never dropped, cut or hidden. On a phone the down and distance lives in the situation strip from step 10, which is on every phone calling and play screen; replay mode replaces it with its own line, because a replay is of the play before this down. A designed code is a name, not a cut. A cut name ("Outri") is not a real word, and a hidden name leaves the plate's color as the only team cue. Full nicknames are used wherever they fit. If the bar still overflows after step 9 at 800 px wide with the longest nickname at 125% text, or after step 14 at 320 px wide with the widest codes, two-digit scores, the possession glyph and the widest period word ("END 1ST", "END 3RD", "OT"), report the width to art-director rather than add a step.

No play clock. The game is turn-based, so the run-off shows on the game clock in the pre-snap beat, and a play clock that never ticks would be a fake.

### Rows (`hud.playMenu`, every menu in both modes)

A row is a line in a list, not a box. At most seven per screen.

Desktop command rows (all but the clipboard and the draft and franchise tables; the bullets after these give phones and whatever these do not name):

- Label `type.command`. Rows touch, with a 2 px `bg` seam between them. Wide rows are 48 to 76 px tall, up to 96 with 40 px labels in a list of four or fewer. A label that does not fit steps to 22 px with the rest of its list, then wraps.
- Order: key hint, label, note. The key hint is 24 px square, 1 px `hairline`, no fill. Notes are right aligned with no visible brackets; the brackets stay in the text for screen readers.
- Selected: `color.select` fill, a 6 px `gold` bar the full height of the row at its left edge, the key hint in `gold`. No ring, no glow, no inverted slab. Play cards the same.
- Off: label and key `chalkSoft`, the reason right aligned in the note's place.
- Legend: one 40 px `scoreBox` strip on the window's bottom edge, one line, whole keys dropping from the end.

- Rest: no fill. `radius.md`, min height 48 px, padding 10 px 14 px, gap 12 px inside, 6 px between rows. Label `type.row` `chalk`, note `type.note` `chalkSoft`.
- Key hint (`hud.keyHint`): 24 by 24 px minimum (wider for "Esc"), `radius.sm`, `color.surfaceRaised` fill, no border, `type.key` `chalkSoft`. Job: every row shows its key at all times, quietly.
- Selected or hovered (`hud.playMenu.selected`; hover moves the selection): `color.select` fill, a 3 px `color.gold` accent bar on the left edge inset 8 px top and bottom with `radius` 2 px, label weight 600, the note in `chalk`, the key hint filled `color.gold` with `ink` text. That is all of it: no tint, no ring, no glow, no outline, no lift. Selection is never color alone: the fill, the bar, the weight and the key all change.
- Selection travel: the fill and the accent bar are one highlight element per menu that slides to the newly selected row (translateY and height, `dur.base`, `ease.standard`). The label weight and the gold key hint switch on the row the highlight arrives at, at the end of the slide. Job: the eye follows one moving object instead of hunting for which row lit up. Reduced motion: it jumps.
- Keyboard focus: the selected row is the focused row. Arrows and hover move focus with the selection, so a row or card draws no focus ring of its own. If focus ever sits on a row that is not the selected one, that row gets the standard ring. Every other focusable: a 2 px `color.chalk` ring, offset 2 px, for `:focus-visible` only.
- Pressed: `transform: scale(0.98)` for `dur.fast`, and the key hint goes from gold to `chalk` with `ink` text for the same `dur.fast`. Job: the key you hit answers.
- Menu change: when a pick opens the next menu, the new rows enter from 12 px to the right and fade in, `dur.base`, `ease.out`, each row 24 ms after the one above (seven rows finish within 330 ms). Esc and Back enter from 12 px to the left. The highlight starts on its row with no slide. Keys work from the first frame: input never waits for an entrance. Reduced motion: no offset, no fade, no stagger.
- Off (`hud.playMenu.disabled`): label and key hint number `chalkSoft`, key hint with no fill, the reason in words in `type.note` ("Kick (4th down or last 2:00 only)"). Selected while off: a 1 px dashed rgba(169, 179, 184, 0.6) outline inset 2 px, no fill, no gold. Never opacity alone.
- Status line under the rows: `type.note` `chalkSoft`.
- Section label ("Play type"): `type.label`, 16 px above the first row.
- A selected line in a table (the roster): `color.select` across the line, the 3 px gold bar on its left edge, weight 600.
- Touch mode (Layout, Phones, Input mode): key hints are hidden and labels keep their alignment (except on phone call tiles and on menu and sheet rows, where the hidden hint gives up its space; Phones, Call tiles; the main menu's clipboard keeps the space). A phone starts in touch mode when its main pointer is coarse, and in touch mode a row's note never names a key; a menu row that can be picked, off the main menu's clipboard, is filled `color.surfaceRaised` like a legend button, so it reads as one (Joseph, 2026-12-28), and an off row stays bare; the resting highlight is not drawn, because a gold bar at rest means "this is where Enter goes"; the highlight draws on the row under a held finger and returns the moment a key moves it. Selection on touch is the fill, the bar and the weight, three cues, never color alone. On phones the rows of the call sheet are drawn as tiles (Phones, Call sheet).

### Close (`hud.close`)

One button closes a screen: top right, the word "Close", on every menu, sheet and full screen that Esc closes. Which screens, and why some have none: docs/specs/m2-close-and-back.md.

- `color.surface` with `color.surfaceRaised` over it, opaque; 1 px `color.hairlineStrong` edge; `radius.md`; Inter 600 15 px `chalk` (11.28), at the text size; at least 44 by 44 px, padding 0 14 px. Hover and pressed `color.select`. The "Esc" key hint before the word, hidden in touch mode.
- Never an X: off the field an X is the defense's mark. Never gold: it is not a row, and not one of the seven choices.
- It never scrolls away. Phones and dashboard frames: one header line with the title, on the screen's own color. Desktop split and reading frames: a 48 px band at the top of the right dock. Pregame: over the face-off, 12 px in from the window's top right.
- Where it shows, no Esc row, bar button or legend hint is drawn. Where Esc opens a menu or answers a question, there is no Close and the Esc row stays.
- Exceptions: the in-game player card on a phone has it in its pinned footer; replay mode has Done in its place.

### Report text

- Result line (`hud.resultLine`): `type.result`, `chalk`. What happened, with names.
- Calls line (`hud.callsLine`): `type.note`, `chalk`. Each team's call led by that team's side glyph at 14 px: a disc before the offense's call, an X before the defense's, in that team's colors. "You: Shotgun, Short pass. They: Nickel Cover 1 Blitz."
- Why line (`hud.whyLine`): `type.body`, `chalk`. Only factors the engine used. Stays until the next snap.
- Order on the calling screen: result, calls, why (docs/specs/m2-calling-screen-pass.md, U2).
- Team chip in text (`text.teamChip`): on the Last play card, each player and team reference sits on a small flat block in that team's color, the way the bug's name plate carries a name. Job: which side each name is on, at a glance, without matching jersey numbers to a roster.
  - A reference is a span the text builder inserted from a team's data, never a word found by searching the finished text. Two kinds: a player ("#5 M. Ashgrove") found in one of the two teams' pools, in that player's team's color, not the color of the team with the ball (a penalty on a defender takes the defense's chip); and a team's nickname wherever the text puts it ("the Cranes", "(Cranes)", "Touchdown, Cranes.", "Cranes ball", "the Cranes' challenge"). "You" and "your" are not references: they already name your side, and chipping them would put a block in most sentences.
  - Inside the chip: the name only, with the jersey number ("#5 M. Ashgrove" is one chip). "The", parentheses, the possessive ("'s", "'") and the sentence's punctuation stay outside in the line's own color. Why: the chip is the name as the bug plate shows it; grammar belongs to the sentence.
  - Color: the team's fill in the matchup kit (`matchupInk`), flat and opaque, the same as the bug plate and the marks. Text in the slot's outline color (`TEAM_OUTLINE`), or the road ink on white. Edge: the tier's 1 px inset ring (`CHIP_RING`), or the road ink's. No tint, no alpha on the fill, no gradient, no shadow.
  - Type: the line's own token, unchanged: `type.result` 600 on the result line and the compact headline, `type.note` on the event and "Before that:" lines. Inter, not display caps: the name is part of a sentence.
  - Shape: `radius.sm`, padding 0 top and bottom, 0.25em left and right (6 px on the result line, scaling with text size). With no vertical padding the fill is the font's content box (about 1.21 em in Inter), inside every line height these lines use (1.25 and up), so a line with a chip is as tall as one without and chips on two lines never touch. Inline, `white-space: nowrap`: a chip never breaks across lines, the whole reference moves down. Only if one reference is wider than its whole line may it wrap at its own spaces, never overflow or be cut.
  - Where: the Last play card only, full and compact: the result line, the compact headline, the event lines and the "Before that:" lines. Not the game log, Details, the calls line, the rail or moment banners.
  - Unresolved: a player in neither pool is plain text in the line's color. No guessing.
  - Not a control: no hover, focus, key or cursor. It arrives with its line and never animates on its own.
  - Accessibility: the words are unchanged, so screen readers and the live region read the same sentence; the chip adds no role, label or hidden text. The name is always printed, so color is never the only cue. Under `forced-colors: active` the fill and ring drop and the line reads as plain text.
  - It is a team block (Color: text and accent), not a box around text: the one block allowed inside a line on the stage.

## Play cards and the player card

- Play cards (`card.play`): the coach's diagram in chalk on the dark. A tile, `radius.md`, padding 8 px, `color.surfaceRaised` fill, no shadow, no border. Top: the key hint and the label (`type.note` at 600, `chalk`). Middle: the diagram, with no background of its own. Bottom: the personnel line in `type.small` `chalkSoft`.
  - Diagram: discs and X's, the line of scrimmage as a 1 px line, paths 1.5 px with round caps and joins. Offense routes end in an arrowhead, blocks in a tick, defense paths in a dot; a fake is the one dashed path. Zones and bands are filled with the diagram color at 10%, with a solid 1 px edge. The whole diagram is one color: `chalkSoft` at rest, `chalk` when selected. No team color: a card is the same for every team.
  - Selected or hovered: `color.select` fill, the 3 px gold bar on the left edge inset 8 px, the gold key hint, the diagram in `chalk`. No outline, no lift.
  - Off: no fill, label `chalkSoft` with the reason in words, the diagram at half opacity. Selected while off: the dashed outline from Rows.
  - Job: the play as the coach would draw it. Pick it here in chalk, and the board shows it on the grass in your colors.
- Player card (`card.panel`; docs/specs/m2-player-cards.md): one card for the in-game mark card and both roster cards. In a game it is an overlay: `color.overlay`, `radius.lg`, `shadow.3`, 1 px `color.hairlineStrong`; on a roster it has no surface of its own. Header band in the flat team fill (top corners rounded with the card), text in the slot's outline color: the portrait (`card.portrait`: head and shoulders cropped from his `mark.player` front view, whole-number scale, on a 60 px `color.turf` tile), the name in `type.cardName`, then number, position, team and overall in `type.note` at 600, tabular. Body: 16 px side padding, `chalk` text, `chalkSoft` labels. A stat table with his position's columns, then the ratings in up to three columns (label, value, league rank; no rank in a franchise), 1 px `hairline` under each. When the table has two rows, the one that applies now is a flat band in the team fill with its text in the outline color at 600: a team block, never the cursor's gold or `color.select`. Not built yet: the elite pip after the position in the header, 12 px after the qualifying rating's value, and an "Elite" section (`type.label`) opening the body, one line per standout kind (`type.note` 600 `chalk`) and what it does (`type.note` `chalkSoft`).
- Rating bars (`card.ratingBar`): 8 px tall, `radius` 4 px, `chalkSoft` fill on a `color.track` track, the value beside in Inter 600 tabular. Never team colors. The same bar is used on every dark surface.

## Main menu (menu mode)

The main menu is the coach's clipboard. On the dark stage sits one object you can name before you read a word: a hardboard clipboard standing upright like a letter-size board, a spring clip at its top gripping a sheet of paper with a second sheet under it, the game's name printed at the top of the sheet, the five calls on it and, where the sheet has room, a play drawn in marker that runs, clears and is drawn again. It is the only light surface in the app (Principle 1), and it is not on a game screen. Build: docs/specs/m2-clipboard-menu.md, revision 2. On desktop it lies on the menu field (below).

### The clipboard (`menu.board`, `menu.sheet`, `menu.clip`)

- `menu.frame`: the full window, on flat `color.bg` on phones and on the menu field on desktop. The clipboard is centered both ways with at least the stage margin on every side, so the ground shows all around it. It never scrolls sideways. It scrolls vertically only when the sheet's content can't fit after every fit step (large text; Fit, step 5).
- Two forms of the one object:
  - Upright: portrait, the clip at the top center. Desktop windows and upright phones.
  - Turned: the board turned a quarter counterclockwise, lying landscape, with the clip at the middle of its left edge gripping the paper's left edge. The type on the sheet stays upright. Sideways phones always. A desktop window under 760 px tall only when the upright board can't show the play and the turned one can, or when the upright board can't hold the sheet's content at all (Fit). Job: a short window takes the board's clip band out of its width, which it has, instead of its height, which it hasn't.
- Size, in CSS px, set by the app from the window (`boardBox` in the spec):
  - Desktop, upright: height `min(1000, window height - 2 * stage margin)`, width `round(0.72 * height)`, the proportions of a 9 by 12.5 inch board. When that is wider than the window less the stage margins, the width is the window less the margins and the height `round(width / 0.72)`.
  - Upright phone: the window less the stage margins and the safe-area insets, both ways. A long, narrow board, as the phone is.
  - Turned: height the window less the stage margins (and the top and bottom insets); width `min(window width - 2 * stage margin - the side insets, 2 * height)`.
  - The bottom inset on phones: the board may reach into it, because the board and the paper's bottom padding are not content. The board's bottom edge sits at the stage margin plus `max(0, bottom inset - (stage margin + the board's bottom padding + the sheet's bottom padding))` from the window's bottom, so the sheet's content always clears the inset. On today's iPhones that is the stage margin alone (34 px inset upright, 8 + 14 + 14 = 36; 21 px sideways, 6 + 8 + 8 = 22). The top and side insets stay outside the board (the status bar, the notch).
  - The height is a minimum. Content that can't fit makes the board taller (Fit, step 5).
- Chrome, fixed px, never scaled by the text size:

| | Desktop regular | Desktop compact | Upright phone | Sideways phone |
|---|---|---|---|---|
| When | the window at least 900 px tall | under 900 px tall, upright or turned | stacked | short, always turned |
| Stage margin (on phones plus each safe-area inset on its side, the bottom as above) | 24 | 12 | 8 | 6 |
| Clip band: the board's padding on the clip's side (top upright, left turned) | 72 | 56 | 56 | 48 |
| Board padding on the other sides: upright sides / bottom; turned top, right and bottom | 20 / 20 | 16 / 12 (turned 16) | 12 / 14 | 8 |
| Board corner radius | 20 | 20 | 16 | 16 |
| Sheet padding, top / sides / bottom | 24 / 28 / 20 | 16 / 24 / 12 | 16 / 12 / 14 | 8 / 14 / 8 |
| Clip scale (of its 240 by 84 box) | 1 | 0.8 | 0.7 | 0.6 |
| Gap between the sheet's two columns (turned only) | 40 | 40 | one column | 16 |

- `menu.board`: flat `color.clipBoard`, the hardboard brown, with the chrome's corner radius. No ring, border, shadow, grain or texture: at 3.32 against the stage its edge needs nothing. It shows on all four sides of the paper, widest on the clip's side. Job: its silhouette and its material say "clipboard" before anything is read.
- `menu.sheet`: the paper, inside the board's padding. Flat `color.clipSheet`, square corners, no border, no texture. It is the screen's one sheet (Principle 6): everything you read or pick on the main menu is on it.
- The sheet under it (part of `menu.sheet`): a second sheet the same size in flat `color.clipUnder`, 3 px right and 4 px down, so a sliver shows along the paper's right and bottom edges, on the board. Drawn as the paper's one `box-shadow`, `3px 4px 0 0 var(--clip-under)` (Elevation). One sheet under, never two. Job: a pad of paper on a board, so the white reads as paper and not as a card.
- `menu.clip`: inline SVG, `aria-hidden`, drawn in a 240 by 84 box and scaled uniformly (chrome). Upright: centered on the board's width, placed so the paper's top edge falls at y 64 of its box. Turned: rotated -90 degrees (the lip toward the board's left edge), centered on the board's height, placed so the paper's left edge falls at y 64 of its box. Back to front, every part flat:
  1. Shadow: the jaw's shape (7, below) moved 3 units down, `color.clipShadow`, no blur. On the paper it is the jaw's edge (3.04). Job: the jaw presses on the paper.
  2. Plate: x 12, y 30, 216 by 24, radius 6, `color.clipSteelDark`. Job: the clip's base, fixed to the board.
  3. Rivets: two circles, centers (30, 42) and (210, 42), radius 5, `color.clipSteel`. Job: what fixes the plate to the board.
  4. Lever: the trapezoid (72, 10), (168, 10), (184, 38), (56, 38), filled and stroked 4 units in `color.clipSteel` with round joins, with the hang hole cut through it: a circle at (120, 24), radius 9 in the path (7 inside the stroke), even-odd fill, so the board shows through. Job: you press it to open the jaw, and the hole hangs the board on a hook.
  5. Lip: x 66, y 4, 108 by 10, radius 5, `color.clipSteelDark`. Job: the lever's rolled edge, where a thumb presses.
  6. Hinge roll: x 40, y 42, 160 by 12, radius 6, `color.clipSteel`. Job: the pivot the jaw snaps on.
  7. Jaw: the trapezoid (48, 58), (192, 58), (204, 74), (36, 74), filled and stroked 4 units in `color.clipSteel` with round joins (drawn y 56 to 76). Job: holds the paper; it lies on the paper below y 64.
  - Seams: the 2 units between the lever's drawn bottom (40) and the roll (42) show the plate; the 2 units between the roll (54) and the jaw's drawn top (56) show the board. The plate ends at y 54, clear of the paper.
  - Two flat steel tones and one flat shadow: no highlight streak, bevel, sheen, gradient, third steel or wire hang loop.

### The menu field (desktop)

- The field from straight above, upright, the 50 at the window's middle, scaled to cover the window: stripes, yard lines, hashes and numbers. No names, players, ball or lines of play.
- Static. No loop, no parallax, no dimming layer. It shows behind the main menu and the split frame outside a game, and nowhere else.
- The clipboard's edge on it is one flat rectangle of `color.clipShadow`, 10 px right and 12 px down. The clipboard itself does not change.
- No text on grass. Text sits on the paper, a dock or an opaque `bg` block.

### On the sheet

- The sheet's layout follows the window, the text size and the fonts, and nothing else. The input mode, the save (none, being checked, or read), the pointer, the highlight and a held finger change words, colors and fills, never a height: the rows that grow with a save hold that room without one (Rows, below), the play's key holds its line (The play on the sheet), the status line holds its lines, and the footer keys hold theirs in touch mode. So nothing on the sheet moves under a finger, a first save never resizes the play, and the fit never has to run again for any of them.
- Upright: one column, top to bottom: the wordmark, the accent bar, the tagline, the storage line when there is one; then, 16 px under them, the play with its key under it, centered across the sheet and centered in the room between the brand and the rows, when they fit; then, at the bottom of the sheet with at least 16 px above it, the rows column: the rows, the status line, the footer keys. The play takes the free paper: there is no blank band between the title and the calls wider than the play's own centering leaves.
- Upright, when the play doesn't fit (Fit): on desktop the rows column follows the brand, 24 px under it, and the paper below the footer stays blank, a sheet written from the top. On a phone the rows stay at the bottom, under the thumb, and the brand is centered in the room above them.
- Turned: two columns when the sheet's inner width is at least the rows column plus the gap plus 200 px (desktop `400 * text scale + 40 + 200`; phones `--menu-side + 16 + 200`), at any text size. Left, `minmax(0, 1fr)`: the brand at the top, then the play and its key, left aligned and centered in the room under the brand. When the play doesn't fit, the brand alone is centered in the left column. Right, the rows column, `calc(400px * text scale)` on desktop and `--menu-side` on phones, with the rows at the bottom of the column, under the thumb. Otherwise one column, laid out as upright, at most 640 px wide.
- `menu.wordmark`: display 700, `color.ink`, live text, caps by CSS, left aligned. 44 px at every text size (the one fixed font size, Typography), on one line where "CLIPBOARD FOOTBALL" fits its column, else "CLIPBOARD" over "FOOTBALL". On a sideways phone, always, and on an upright phone at fit step 3: one line at the largest whole px from 44 down to 28 at which it fits its column (two lines at 44 if even 28 doesn't fit, which no supported size reaches). It is the sheet's printed title: the sheet's size doesn't follow the text size, so neither does its title. Job: the game's name, printed where a form prints its name.
- `menu.rule`: the accent bar, 64 by 4 px, `radius` 2 px, `color.gold`, 16 px under the wordmark. Main menu only. On the paper it is decorative.
- Tagline: `type.body`, `color.clipNote`, 16 px under the accent bar. Storage line: `type.note`, `color.clipNote`, 12 px under the tagline.
- Rows (`hud.playMenu`, the paper form): Quick play, Continue, Franchise, Settings, Controls, with every rule in Rows (geometry, keys, travel, pressed, menu change, touch mode, off) except these colors and one gutter, because Rows' colors are made for the dark:
  - Rest: no fill; label `color.ink`; note and reason `color.clipNote`; key hint fill `color.clipKey`, number `color.clipNote`. Left padding 34 px, the cursor's gutter (the other three sides stay 10 px and 14 px).
  - Selected (`menu.cursor`): the highlighter, `color.clipHighlight` fill with `radius.md`, in place of `color.select`; the marker arrow in place of the 3 px gold bar; label 600; note `color.ink`; key hint fill `color.ink` with the number in `color.clipSheet`. The arrow is an inline SVG 16 by 12 px, 8 px from the row's left edge, centered on the row's height: a shaft from (1, 6) to (15, 6) and a head of two 6 px strokes at 30 degrees off the shaft from its tip, all 2.5 px `color.ink`, round caps and joins. It is a route's arrowhead, the diagram's own sign for "this way". Fill, arrow, weight and key: four cues, never color alone. The highlighter and the arrow are the one highlight element that slides (Rows, Selection travel).
  - A resting pointer on a row that is not selected: `color.clipKey` fill, nothing else.
  - Pressed: `scale(0.98)` as in Rows, and the key hint `color.gold` with `color.ink` text for `dur.fast`.
  - Off: label and key number `color.clipNote`, key hint with no fill, the reason in `color.clipNote`. Selected while off: a 1 px dashed `color.clipNote` outline inset 2 px, no fill, no arrow.
  - Focus ring, for a focused row that is not the selected one: 2 px `color.ink`, offset 2 px.
- Continue row: when the save can be read, its note reads like a mini bug: a 12 px team swatch, the away nickname and score, then the home team's the same way, then the bug's own period and clock text, "Lanterns 7, Herons 10, 2nd 14:53" ("Final" at the end of a game), in `type.note` `color.ink`, selected or not, because it states facts. Away first, the bug's order. On the paper each swatch's 1 px inset ring is `color.clipRing`, both tiers; a road-white swatch keeps its 2 px road ink ring. The worker reads it from the save's seeds and answer log; there is no schema change.
- Room the save would change: Continue always holds its note's two lines (the built `bug-slot`, with or without a save, and while the save is checked). Quick play, on every form, carries its note "(replaces your saved game)" without a save too, invisible and `aria-hidden`, so its row wraps and sizes exactly as it does with a save; on phones, where notes sit under the labels, it also holds one note line (`note-slot`). Franchise's note changes with the save check ("checking for a saved franchise", then the stored franchise's short form, its full form, or nothing), so it is one line on every form, cut with an ellipsis (the whole text stays in the button's name), and on phones the row holds that line. In a held slot the label and its note sit together at the top of the row, as in a row with no held room, the key on the label's first line (and the cursor arrow with it), the spare height below. A Continue note longer than its two lines (the longest names on the narrowest phones, or text above 125%) grows its row; that is the one case where a save changes a height, and the fit runs again when the save is read.
- Status line: `type.note` `color.clipNote`. Desktop: it holds two lines of height, in keys and touch mode alike. Phones: it holds one line in both modes, and a row's reason is never in it (the reason is on the row, under the label, in both modes). A status on a phone that needs more than one line shows its first line with an ellipsis and never grows the line, so the rows above it never move; the whole text stays in the `role=status` element for screen readers. The main menu's own statuses are written to fit one line of the narrowest rows column (256 px, a 320 px phone) at 100% text, so the ellipsis is a large-text fallback. A reason arriving with the pointer or the highlight therefore moves nothing.
- Footer keys (desktop): key hints in the paper form, labels `type.small` `color.clipNote`. In touch mode they are hidden but keep their line (`visibility: hidden`), so the rows don't drop when a finger lands; fit step 3 removes the line in both modes. Phones show no footer keys on the main menu.
- Loading: "Loading..." and "Loading league data" in Inter 700 `color.ink`; the meter's track `color.clipRule`, its fill `color.ink`; the percentage and "N of M files" in `color.clipNote`.

### The play on the sheet (`menu.splashArt`, `menu.diagramKey`)

- A canvas in the room between the brand and the rows (upright, and turned in one column) or under the brand in the left column (turned, two columns), at least 16 px under the last line above it. The play and its key's line, as one block, are centered in the height of that room on a whole-pixel offset (the block fills it whenever the play is height-limited). Upright, the block is centered across the sheet on whole-pixel offsets, `floor((column width - its width) / 2)`, so the 1 px rules stay sharp; turned, left aligned under the brand. The canvas is never clipped: its room is always at least its height plus the key's line, at every size and in every state (the sheet's layout never changes after the fit, above). Transparent: the paper shows through. `aria-hidden`, not a target. No card, border, fill or shadow of its own.
- Size. `colW` is the column's width (upright: the sheet's inner width), `availH` the room measured for it (Fit) less the key's line (always, with or without a save). `sW = colW / 55.3`. If `sW` is under 5.25 it is hidden. Else `s = min(sW, availH / 40)`; if `s` is at least 5.25 it shows 40 yards at `s`; else it shows `floor(availH / 5.25)` yards at 5.25 px per yard when that is at least 24, and is hidden when it is not. Width `round(55.3 * s)`, height `round(yards * s)`.
- Shown on every form and at every text size where it fits (Fit); hidden without Canvas 2D. It gives way only after the fit steps have made room for it (rows at 44 px, the tagline, then the footer keys on desktop or the one-line wordmark on an upright phone); the rows' labels and notes, the text size and the clipboard's chrome never shrink for it.
- The diagram's yards: 55.3 across (sideline to sideline plus a yard each side) by `yards` deep, with the line of scrimmage at the offense's own 35, `round(0.3 * yards)` from the bottom edge. The offense always attacks up the sheet, as on a play card. Every mark stays inside it (the toy's box), and is drawn whole at every moment of the loop: the box the play runs in is pulled in from the canvas's top and bottom edges by the mark's radius plus 1.5 px (its stroke, and the canvas's rounded height), less the 0.6 yd the play keeps on its own.
- What is on it, back to front:
  1. Printed rules: 1 px `color.clipRule`, across the full width every 5 yards from the bottom edge, never on an edge. Painted once per size and device pixel ratio. Job: depth at a glance, as the stripes give it on grass.
  2. The line of scrimmage: 2 px `color.ink`, round caps, across the full width at the play's line. Job: the line both units set on. There are no yard numbers, yard lines, hash marks, end zones or first-down line on the sheet, so it names no spot.
  3. Paths, in marker: each path is one solid stroke at the game's fill weight, round caps and joins, with no ring pass and no shadow. Offense routes 3 px ending in the 8 px arrowhead, blocks 3 px ending in the 10 px tick, defense paths 2 px ending in a 6 px dot. Draw-on as in Marks.
  4. The ball's flight: dotted `color.ink`, 2 px, dot 2, gap 5, round caps. The only dotted line.
  5. Marks, `markPx = max(14, 1.4 * s)`: the disc filled in its marker color, the X two strokes 3.5 px in its marker color. No ring, no shadow.
  6. The ball: the `color.ball` ellipse, 5 by 7 px, with a 1.5 px `color.clipSheet` outline, no shadow. The outline cuts it out of a mark under it, as the white outline does on grass.
- Marker colors: with no saved game, `color.ink` for both sides. With one, the offense in its team's `TEAM_MARKER` and the defense in the other's, each from the team's own slot (`slotOf`), clash or not, so a team keeps its hue between the menu and the game.
- The play: a newly generated snap each loop, a designed toy and never model output (`splashSim.ts`, unchanged). The human's team has the ball first, then the teams alternate. At the set the call's designed paths show at full strength; at the snap they fade over `dur.base`; then each path draws on behind its mark by his progress along it (Marks, Draw-on), stopping where he leaves it, with nothing drawn off a designed path; at the whistle every path shows in full through the hold; the ball in the air leaves the dotted line. Loop: fade in 300 ms, set 700 ms, the play, hold 1400 ms, fade out 400 ms (the sheet clears). Nothing on it shows a score, spot, down, clock, label or result. A new pair of teams applies only at a loop boundary. The loop pauses while the tab is hidden. This is the one loop in the app.
- Reduced motion: one still frame, shotgun play action against nickel Cover 3 at the set, paths drawn, the human's team on offense, no loop.
- Loading or a save check that has not settled: the rules alone, no marks.
- `menu.diagramKey`: its line is held whenever the play shows, with or without a save: 8 px under the diagram, one line tall (`type.small`'s line, and at least the 14 px glyph), empty and `aria-hidden` without a save, so the play's size is the same with no save, while the save is checked and with one, and a save written while the menu is up never resizes the play or restarts the loop. With a save it reads, in `type.small` `color.clipNote`: the offense's disc at 14 px in its marker color, 6 px, its nickname, 16 px, the defense's X at 14 px in its marker color, 6 px, its nickname. "(O) Lanterns   (X) Herons". It changes with the offense at each loop boundary. `aria-hidden` (Continue's name carries the teams). Job: says whose play the coach is drawing, the job the end zone names had on the field.

### Fit

One ladder on every form, desktop and phones alike, run after every build of the main menu (a resize, a text-size change, the fonts arriving, a Continue note that outgrew its held room). It reads sizes only: never the input mode, the save, the pointer, the highlight or a held finger, and the sheet's layout doesn't depend on them (On the sheet), so its result is the same in keys and touch mode, with and without a save.

1. The forms to try. Upright phones: upright. Sideways phones: turned. Desktop at least 760 px tall: upright. Desktop under 760 px tall: upright, then turned.
2. Steps, cumulative and in this order, each measured: none; (1) the rows 44 px tall with 4 px between them, never under the 44 px target; (2) the tagline visually hidden (screen readers still read it); (3) on desktop the footer keys' line removed, and on an upright phone the wordmark on one line, fitted (Typography). A sideways phone has steps 1 and 2 (its wordmark is always fitted).
3. With the play: for each form in order, the first count of steps at which the sheet's content fits inside the board and the play fits its room is kept, with the play. So a short desktop window stays upright when the upright board shows the play, and turns only when the turned one does and the upright one doesn't.
4. Without the play: if no form and count shows it, the play and its key are hidden, and for each form in order the fewest steps with which the content fits inside the board are kept.
5. If the content still doesn't fit (large text): every step stays on, the play is hidden, the board (upright, or turned on a sideways phone) grows taller than its size and the menu scrolls vertically, never sideways.

At 100% text, every size in the spec's no-scroll list (CL43) fits with no scroll, with and without a save, in keys and touch mode; on desktop at 1280x720 and up the play shows with a save.

The loop pauses while the tab is hidden.

### Entrance (`menu.enter`)

- Until the main menu's rows first show (the first paint and loading league data), the clip is open: the jaw and its shadow at `scaleY(0.6)` about the hinge line (y 48 in the clip's 240 by 84 box, the roll's center), the shadow 7 units further down. Turned, the same, turned with the clip.
- On the first show after the app loads only: at 280 ms the jaw snaps shut over 140 ms `ease.slam` (fast in, hard stop, no overshoot) to `scaleY(1)`, its shadow back to 3 units. Job: the sheet is clipped in when the game is ready. The wordmark fades in and rises 12 px over 400 ms `ease.out`; the accent bar grows from 0 to 64 px wide over `dur.base`, starting at 200 ms; the rows enter as in Rows, "Menu change", starting at 240 ms. The board, the sheet and the diagram have no entrance; the loop's own fade brings the marks. Keys work from the first frame.
- Reduced motion: no entrance; the jaw closes in one frame when the rows show.
- Leaving the main menu: the outgoing screen hides in one frame (Screen transitions). No page turn or flip.

### Other menu-mode screens

- Desktop, split frame (Settings, Game pace, Controls, pause, Sim ahead, the franchise entry screens, Back up, Load confirm, notices): a title in `type.stageTitle` on the left (Load confirm: 72 px, 40 at desk, because its verdict leads), commands docked right at full height, `clamp(440px, 38%, 640px)` wide (55% at desk, and for Controls, whose keys read down two columns on the wide stage). In a game the left is a slab in your team's color; outside one it is the menu field, with the title and help on one `bg` block. The status line is at the foot of the dock.
- Desktop, wide, reading screens (Details, Box score, Log, roster, player card): content on the left at up to 1040 px times `--display-k`, scrolling inside its own region, commands docked right.
- Desktop, wide, pick your team: the left is one slab in the highlighted team's color, nickname up to 200 px. The color cuts with the highlight, never fades.
- Phones, and desk for what is not named above (Settings, Controls, rosters, error screens): title in `type.screenTitle`, `chalk`, then 16 px of space, no accent bar, no clipboard. Each group of content in one sheet (`color.surface`, 1 px `hairline`, `radius.lg`, padding 20 px 24 px).
- Game pace (Settings row 5): Defense, Auto-advance, Animation speed, in Settings' form, the highlighted row's description under the rows.
- Sim ahead (Pause row 4): End of this drive (End of the next drive with none on), End of the 2nd quarter (the one being played, or overtime), End of the half, End of the game, Defense, in Pause's form. The Defense row left Pause for this screen. Off, with the reason: Sim ahead before the toss, at halftime and once the game is final; End of the half after halftime.
- A franchise game in progress: the hub's row 2 reads "Sim the rest of the week" (or "round") with the note "your game goes on from where you stopped", and Pregame's row 4 is "Finish it for me", which asks once on the status line. When an update makes the game start again from kickoff, both are off with the reason, and the hub and Pregame say so in one line (600 weight, `chalk`) above their choices, until his first answer.
- Window too small: flat `color.bg` with `chalk` text in `type.body`, either mode: "This window is too small for the field. Make it larger, or turn your phone." Only under the floors in Layout modes.
- Status text on any screen is words only. A raw storage key or id never prints; it goes to the log.

### Pregame: the face-off (`pregame.faceoff`)

```
+------------------------------------------------------------------------+
| Pregame (type.label)                                                   |
| +--------------------------------/-----------------------------------+ |
| | AWAY                          /                         HOME  You  | |
| | Glass Lake                   / (VS)                Sundown Gulch   | |
| | CRANES                      /                         OUTRIDERS    | |
| +--------------------------/-----------------------------------------+ |
|   67  ==========[        Offense        ]==========  66                |
|   69  ==========[        Defense        ]==========  68                |
|   69  ==========[     Special teams     ]==========  67                |
|                                                                        |
|  [1] Start   [2] Coach the other team ... (rows as built)              |
+------------------------------------------------------------------------+
```

- Wide stage (pregame, coin toss, halftime, final): the band runs the full window width, square, flush to the top. Its height is 44% of the window, 300 to 520 px (38% on the final); the coin toss band fills the space from the bug to the legend. Nicknames up to 200 px, both at one size. Content under it on the left, commands docked right. The name of the screen is a `bg` block at the foot of the seam.
- The screen title is a `type.label` "Pregame" line: the face-off is the title.
- Face-off band: the content's full width, 200 px tall (160 under 900 px of content), `radius.lg`, `overflow: hidden`, no shadow. Away half on the left, home half on the right. Each half is its team's flat fill with the tier's inset ring on its outer edges. The seam between them is a straight 12-degree slant through the center (left half `clip-path: polygon(0 0, calc(50% + 21px) 0, calc(50% - 21px) 100%, 0 100%)` at 200 px, the right half its mirror; scale the 21 px with the height). Each half, aligned to its outer edge, 32 px padding, all in the slot's outline color: "Away" or "Home" in `type.label`, with the "You" tag (`scoreBox` pill, `chalk`) on the human's side; the city in `type.row` at 600; the nickname in `type.faceoffName`. Center: the VS disc, 64 px, `color.scoreBox`, 1 px `color.hairlineStrong`, `shadow.3`, "VS" in display 700 28 px `chalk`, on the seam. Job: who is playing whom, in their colors, from across the room.
- On a phone: the band is 140 px tall (pregame), each half's padding 16 px, the seam's offset scaled with the height; the nickname shrinks to fit its half, never under display 22 (`type.faceoffName`). Halftime and final: 160 px, the score in display 700 56 px under the nickname. Franchise week results: 120 px. The matchup intro: 200 px. When either nickname doesn't fit its half at 22, both halves show `team.<id>.code` in its place, fitted the same way (at most 56 px, never under 22); the city line stays, and the band's accessible sentence keeps the nicknames. Job: the bug's own answer to the same width, a designed name in place of a cut one, and the two names stay a pair. Everything on the band (the side label, the You tag, the city, the name or code, the score, VS) and the hero line score follow the text size up to 125%, as the bug does; the band grows taller only when its words need more than its height. The pregame sheet on a phone takes the halftime and final sheets' geometry (the window's width inside the insets, 16 px side padding), so all three bands are one width (288 px at 320) and a pair gets the same names on each. Every word on a half is fitted to the half's measured room and never meets the VS disc. A city may wrap at its spaces, never inside a word; when a word of either city is wider than its half, both cities step down together through Inter 17, 15 and 13 px (times the capped text size), then 13 px at 100% text.
- Tale of the tape: under the band, 24 px down, on the stage, one row per unit (Offense, Defense, Special teams), 40 px apart. The unit name centered in `type.label` `chalkSoft`. The away value at the far left and the home value at the far right in display 700 28 px tabular; the higher value in `chalk`, the lower in `chalkSoft`, both `chalk` on a tie. Between each value and the label, a bar growing outward from the center: 8 px tall, `radius` 4 px, `color.track` track, fill in that team's fill with the tier's inset ring, length `value / 100` of the space. The values are printed, so the bars never carry the number alone. Job: who is the underdog, unit by unit. On a phone each row is two lines: the unit name centered on the first, then, 4 px under it, the away value, the away bar, the home bar and the home value, the bars meeting at the center under the name. The values and names keep the full text size. Each bar's track is at least 32 px wide (designed). Job of the second line: on one line the three texts left the bars about 16 px at 100% text in a 320 px phone's padded card (by estimate) and 0 px at 200% (measured).
- Rows: as built, under the tape. No new choices.

### Halftime and end of game (`menu.scoreHero`)

- The same face-off band, with each half's score in `type.faceoffScore` in the outline color beside the nickname, and "HALFTIME" or "FINAL" (or "FINAL, OT") in `type.screenTitle` `chalk` above the band. Wide stage: scores in `type.stageScore` with the nickname above, no VS disc, and that title in the `bg` block at the foot of the seam.
- Line score (`hud.lineScore`) under the band: a two-row table, team swatch and nickname, then one column per quarter (and OT when played), then the total. Display 700 22 px tabular; quarters `chalkSoft`, totals `chalk`. Job: how the game got here, the broadcast way.
- Then the screen's existing content (team stats, top players, rows), each group in a sheet.

### Win probability chart (`chart.winProbability`)

Layout, words, states and behavior: docs/specs/m3-win-probability-chart.md. This section holds the look.

- Where: the Final screen (quick play and franchise) and the franchise box score sheet, as a section of that screen's sheet under its own heading. Nowhere else (the spec's decision 1). It is not a surface: no fill, border, radius or shadow of its own (Principle 6).
- What it is: the game drawn as a chalk diagram, off the field, so chalk on the dark (Principle 2). Team color is in the two team plates only, as flat solid blocks. Nothing in the plot is a team color, at any alpha.
- Paint order, back to front: the area, the gridlines and period dividers, the line, the playhead guide, the playhead bar.
- Area (`chart.wpArea`): between the line and the 50 line, above it and below it alike, one flat fill of `color.wpArea`. One tone for both sides, no alpha ramp, no gradient. Above the 50 line is the home team's lead and below it the away team's; position and the plate rows above and below the plot say whose, never hue. Job: gives each lead its mass, so a close game, a blowout and a comeback read in one look, before any number.
- Why one neutral tone: team color at an alpha is a tint (Do not), and no one alpha serves eight slots. At 0.16 the red, cobalt, purple and black areas lift the sheet 1.14 to 1.16 (cobalt reads as the sheet's own navy) against 1.31 to 1.47 for the light slots, so a dark team's lead looks smaller than a light team's. At 0.35, where cobalt starts to show, silver passes the light stripe's luminance (Principle 1). Figures: docs/DESIGN_HISTORY.md, 2026-12-19.
- Line (`chart.wpLine`): `color.chalk`, 2 px, round caps and joins, straight segments between points, on every matchup. The brightest stroke in the section, and its one fact.
- Gridlines: the 50 line 1 px `color.hairlineStrong`; the 25 and 75 lines and both 100 lines 1 px `color.hairline`; period dividers 1 px `color.hairline`, the plot's full height. All solid: a dotted line is the ball's flight. Drawn over the area, so they keep their step inside it.
- Playhead (`chart.wpPlayhead`): a 1 px `chalkSoft` guide the plot's full height at the selected play, and on the line a `chalk` bar 6 by 14 px, `radius` 3 px, cased 2 px in the sheet's own color (`color.surface`, or `color.overlay` when the sheet is an overlay). Never a dot or disc: off the field a chalk disc is the offense (Principle 5). The bar is the scrub bar's playhead in the same job.
- Team plates: the bug's name plate construction (flat fill, the tier's inset ring, the nickname in display 700 in the slot's outline color), `radius.sm`, 28 px tall, in the matchup kit, the same as that game's bug (road white takes its road ink for the name and the ring). The home row sits above the plot and the away row below, so each team's color sits on its own side of the 50 line. The "You" tag is the bug's.
- No gold in the section: gold is Final's row cursor. Focus: the standard 2 px `chalk` ring, offset 2 px, around the plot.
- Motion: none. Selection changes in one frame, and the section arrives with its screen.
- `forced-colors: active`: the area drops; the line is CanvasText, the gridlines GrayText, the bar Highlight.

## Franchise screens (menu mode)

Desktop:

- The hub, wide stage: a hero screen like Pregame. The week's face-off fills the window's width with the week or round in the `bg` block on the seam; the status line, then record and standing, the division table and the playoff line on the left; commands docked right, with no line under them, because seven rows fill the dock at 720 px tall. The status line is `chalk`, keeps its line when empty and stays in view when your season scrolls. With no game to show, one slab in your team's color carries the nickname and record (Build: docs/specs/m2-game-day-ui.md, GD45).
- Tables and the draft room: the skin only. No column width changes. On the wide stage the draft bug is a 64 px strip across the window, like the score bug, and the key legend runs edge to edge.

The screens are specified in docs/specs/m4-franchise-screens.md. This section holds the look rules they share.

- Your guy (docs/specs/m5-your-guy-design.md): the franchise's one training project. No new color, and no gold beyond the row highlight.
  - His screen: menu rows in a sheet under his countdown (`.guy-countdown`, "3 trainings to go", "Star plays are on"), display 700, 56 px `chalk`, line height 1, the largest type on the screen. On the wide stage 112 px. On stacked phones 44 px times `min(textScale, 1.5)`, over his name at 28 px on the same scale; it wraps into even lines, never cut.
  - The hub's row 6 is his way in ("Pick your guy", then "Your guy: Okafor" with his countdown as the note). His season is one `type.note` line on the hub and the roster; his roster row carries "Your guy" in 13 px `chalkSoft`; week results put his lines between the band and the scores.
  - In his games, and only there: his mark's label is his surname in caps, in the label's own type and pill, placed before the others in the label's three spots, then, when the play names him, on the other side of him, and slid in from the screen's edge; where it would still cover another mark or leave the screen, his usual label shows. The short last-play result ends with his part ("12 YARD GAIN. OKAFOR RUN."). His standout plate says his surname in place of "STANDOUT".
  - His first star play: the plate's strip starts "First star play.", the play holds as long as a touchdown (Skip keeps the hold, Space ends it), and an Auto run stops to draw it. It never plays twice, a reload included.
  - No other player is named this way, and quick play and a franchise with nobody picked draw exactly as before.
- Depth chart, snaps and injuries (docs/specs/m5-rosters-design.md): always words, never a new color, icon or motion. A franchise from before M5 draws none of it.
  - Roster: "Your order" sits after 1st in 13 px `chalkSoft`, as "Your guy" does. The status line is `chalk`, over the keys in the sticky legend, so what Move up did shows without scrolling. The list stays on its highlighted line. Sideways on a phone the keys follow the list.
  - The player card: what Move up did sticks to the bottom of the window, `chalk` on `color.surface`, and the card keeps its scroll.
  - The injury line: `type.note` `chalk`, right under the last result on the calling screen; the board gives up its height. On a phone that hides the last play, the call sheet's note line carries it, after a press status or a save warning.
  - Your own quarterback's line (docs/specs/m5-qb-injury.md): `type.resultShort` `chalk`, 4 px under the result and over the injury line, on every calling screen until he is back or the game ends. On the wide stage it has the result's 26 px, and the last play strip stacks while it is up (label left, "D Details" right, on the result's line); without it the strip is one row. On a phone that hides the last play it comes first in the note line's injury text, `type.note` 600 `chalk`. No icon, chip, color or motion, and never cut.
  - On a phone (`.lineups`): a roster line that doesn't fit is two lines, his name, then "label value" pairs. From 150% text the keys follow the list (Week results too), and a rating bar goes under its name and number.
- Dashboard frame (`franchise.frame`): menu mode, content width `min(1400px, 100vw - 48px)`, for screens whose subject is a table: the draft room, League, Roster, Trade, Week results. A 64 px top band may hold one fused unit built like the score bug. Read-only columns may sit on the stage beside the one sheet, headed by a `type.label`, with no fill, border or shadow (principle 6). On any screen or overlay where you choose a line in a table, that line is the one cursor. The screen's other choices are key hints in the legend, each also a pointer button at least 32 px tall, and never menu rows under the table, so gold marks one thing. The draft room never scrolls as a page. Other dashboard screens may, with the legend sticky (Legend).
- Dense table (`table.dense`): for any list longer than seven that is browsed, not a menu. Row height 32 px (28 px in a read-only stage column). Cells `type.note` (15 px), numbers tabular and right aligned, names left. At least 16 px between columns, and 24 px where a right-aligned number column is followed by a left-aligned text column. A column is as wide as its widest cell and heading, not wider; spare width goes to the right of the last column. Heading row `type.small` `chalkSoft`, fixed while the body scrolls, on the sheet's own color. A table of short lists with their own headings (Leaders) has one heading row per list, its name in `type.label`, and none of them is fixed. No zebra, no cell borders; a 1 px `hairline` only between groups. The selected line is Rows, "A selected line in a table". An off line follows Rows, Off. Group headings inside a table are `type.label`. A team cell is one unit: swatch, name and "You" tag on one line, never wrapped between them. The whole line is the pointer target. Row height never goes below 32 px and grows with the text scale.
- Tab strip (`hud.tabs`): one control that sets one value. Tabs are `type.small` at 600, `chalk`, 28 px tall, padding 0 8 px, `radius.sm`, 4 px apart. The selected tab has the `color.select` fill and weight 700; the others no fill. No gold: gold stays the one cursor. One line on desktop, never wraps; if it would, the 4 px gap between tabs goes to 0. On a phone (stacked and short) tabs are 44 px tall, 6 px apart, share the line's width, and the strip takes as many lines as it needs: the fewest that fit, then as even as they can be, longer lines first (five tabs are 3 and 2, six are 3 and 3, never 4 and 1), and each line fills the width. When a label wouldn't fit its even share, the lines break where the labels fit instead. No tab is ever cut, hidden or scrolled to, and a label breaks only at a space. Job of the even lines: one tab alone across the whole width reads as a heading or a button, not as one of a set. Left and Right change it from anywhere on the screen unless the screen says otherwise. `role="tablist"`, one tab stop.
- Slot strip (`roster.slotStrip`): one cell per roster slot at a position, 20 px wide. Filled: the overall, Inter 600 13 px tabular, `chalk`. Open depth slot: a hollow 10 px rounded square, 1 px `chalkSoft`. Open starting slot: the same with a 2 px `chalk` outline. A 1 px `hairlineStrong` divider, 16 px tall, after the last starting slot. The count is always printed beside the strip, so the strip never carries a number alone.
- Draft bug (`draft.bug`): the score bug's construction (48 px, fused segments, `hairlineStrong` ring, `--bar-scale`), with the segments the spec's F5 names. Its type uses `--bar-scale` exactly as the score bug does, capped at 125%; it never sets `--bar-scale` from `--text-scale`. At 125% every segment fits 48 px; if one does not, report the height to art-director rather than add a fit step. Fit steps when narrow, in order: hide "of 1,696"; hide "50 picks away"; team name at 16 px. Round, pick and the team on the clock are never dropped. On a phone it adds three fit steps after the spec's own: the next pick moves to a line under the digest, the team shows its code, and the bug's words stay at 100% size (large text only). Where it still can't share a line with Compare and Menu, they take the next line.
- Draft room fit: the tracker's header collapses to two lines when the window is under 820 px tall at 100% text, and the ticker hides when it is under 720 px tall (`DASHBOARD.trackerFullHeight`, `DASHBOARD.tickerHeight` in tokens.ts, both scaled by the text size; measured at the 2026-12-06 gate). The other fit steps are the spec's F5 Responsive.
- Bracket (`league.bracket`), not built yet: on the stage. A game is two lines, 24 px each: seed (`type.small` `chalkSoft`), 12 px swatch, nickname (`type.note`), score (display 22, tabular). The winner's name and score are weight 600 `chalk`, the loser's `chalkSoft` (the tale of the tape's rule for the trailing side), and screen readers hear "won". An undecided slot reads "To be decided" in `type.note` `chalkSoft`. Connectors are 1 px `hairlineStrong` with square corners, drawn only for decided pairings. The champion is a flat team block.
- Trade value meter (`trade.valueMeter`): one center-out bar, the user's, on `color.track`, filled `chalkSoft` (not a team fill: value is not a team), scaled by `trade.meterMax`, with the user's signed value change in display 28 at its end and "You". The partner's half has no track, no bar and no number: at its end, where a number would sit, the partner's nickname and "They gain", "They lose" or "No change" in `type.result`, `chalk`. An empty track there would read as a zero, and a bar of any length as a measurement. No difference sentence.
- Target mark (`draft.target`), not built yet as reviewed: a 10 px filled diamond in `chalk`, always with the word "Target" in the same row or line. Exception, the draft board on a phone: the diamond stands alone in a mark column that is always there, because the word doesn't fit; screen readers still hear "Target". With a target selected, the phone bar's Target button shows the diamond and is pressed (`aria-pressed`). Its word stays "Target", and the diamond's room is held when it is off, so the button never changes size (Phones, The bar).
- Motion: the draft's Picks in beat reveals each pick for `draft.revealMs` (200 ms) and never runs longer than `draft.revealMaxMs` (6000 ms) at 1x, both designed values in data/ui/motion.json. What may animate: the new pick fading in at the top of the feed over `dur.base`; the feed's rows moving down by one over `dur.base`; a slot strip cell changing from pip to number over `dur.base`; the champion block's one wipe. All are instant with reduced motion. "Auto-draft the rest" has no beat at any speed: the line "Auto-drafting your N picks..." in `type.note` takes the sheet's place, nothing else moves (no progress bar, no count, no feed reveal), then the recap.

## Motion

Play animation:

- The animation reads the PlayResult. It never decides anything.
- Pre-snap: marks set, every path at 40% for under a second, then the snap.
- During the play, players move along straight segments with easing only at start and stop. No squash, no bounce, no camera shake.
- Player poses (`mark.player`): every facing and pose comes from the timeline's keys and the engine's named facts, never from the clock, and is a pure function of the play and its time, so a replay or a scrub draws the same figure at the same moment. A pose changes in one frame: no tween, no bob.
  - Facing: before he first moves, toward the line of scrimmage (the offense up, the defense down). Moving at `players.minSpeedYps` or more, his drawn heading in four sectors, turning only once it is `players.hysteresisDeg` past a sector's edge. Slower, he keeps his facing. Engaged, toward his partner (with none, his side's forward). Backpedaling (within `players.backpedalDeg` of straight back and slower than `players.backpedalMaxYps`), his side's forward. Throwing, toward where the ball goes. After the whistle, the tackler and the sacker the engine named face the player they brought down.
  - Pose: stand when still. Set from the set to the snap. Run while moving: the step from the distance he has covered (`players.strideYards` a step, reversed on a backpedal), so a still player never steps, nothing cycles on its own, and 1x and 2x show the same step at the same spot. Engaged inside the timeline's engaged window, the second frame only while the engine moves the pair. Throw for `players.throwHoldMs` from the passer's release. Down from the whistle, for the player holding the ball when the engine named his tackler or sacker and the play ended neither out of bounds nor in a touchdown, falling away from the man who brought him down. Values in `data/ui/motion.json` under `players`.
- The ball is always visible and on top of marks and labels.
- Default play length on screen 2 to 4 seconds. S steps the speed, live: 1x, 2x, 3x, 4x, 6x, skip (`playSpeeds.steps` in `data/ui/motion.json`, designed). The line-up and the live play run at the step; everything after the whistle runs at the step up to `playSpeeds.holdCap` (2x), so a banner at 6x lasts as long as at 2x. Space skips to the end.
- Key moments (catch, tackle, turnover, score) hold for a short beat.
- Hit (`fx.hit`): one `color.line` ring at a contact the engine named: a strip (a named fumble forcer), a sack (a named sacker), or a run or scramble that stood and that a named tackler stopped behind the line. Strip beats sack beats loss; at most one a play. A strip's ring starts when the ball leaves the carrier (the end of his hold, never the "Fumble" tag's time), a sack's at the sack, both at the ball's spot then. It never shares a frame with the carrier ring: it ends by the whistle, so a loss's ring starts `dur.slow` before it. Radius 0.6 to 2.2 times `markPx`, stroke 2 to 1 px, opacity 0.9 to 0, over `dur.slow` of the play's own time, `ease.out`. Drawn after the marks, before the ball and every label. No fill, shadow, glow, ticks, particles or shake. Not drawn on Skip or with reduced motion; a replay you start draws it. Job: the defense's biggest wins land with a thud you can see. Why 2 px: no ring on the field is heavier than the carrier ring.
- Flag (`fx.flag`): a 12 px `color.signal` square, `radius` 3 px, 2 px `color.outlineDark` outline, at the foul spot, plus a "Flag" tag.
- Challenge (`fx.challenge`): the same marker at the spot in doubt plus a "Challenge" tag.
- Standout (`fx.standout`): the ball-carrier ring with `glow.carrier` on the standout's mark where the play ended, and the standout plate (`moment.standout`, Moments) beside it, held 0.8 s. A quarterback's deep ball shows at the catch: the ring is the receiver's and the plate, still the quarterback's, goes beside him. No "Standout" tag.
- Score and turnover (`fx.score`, `fx.turnover`): these slots draw the moment banners below. A turnover always shows text as well as the change of marks.
- The carrier trail follows the ball (Marks). No path draws behind a mark while you watch a play; paths show only in a replay with Paths on (Marks, Paths).
- After the whistle the marks stay where they stopped, with no paths, until the next snap.
- Replay (scrub bar, Layout): on the calling screen the board replays the last play from the playhead (from the set if the playhead is at the whistle), at the speed setting (1x on Skip), with the carrier trail, each player's path drawn on behind him when Paths is on, and no moments, and stops on the whistle frame. It never loops, never delays a call, and stops at once on a preview, an overlay or the snap. Reduced motion: no replay; the bar steps through still frames. On phones the replay runs in replay mode (Layout, Phones), not on the board.
- Reduced motion: skip to the final frame, with no paths and the players in their final poses; moments appear in their end state with no motion and add no hold.

### Moments

A moment is a short motion graphic that marks a change the engine made. Rules for all of them:

- Each fires only from a field of the committed play event or a loop event (the "Fires on" column). A moment says only what that event holds: its result, the score, down and clock before and after it, and its standout (the player and the rating the engine named). A moment never gives a reason: the one cause it may name is the standout's rating, which the engine committed with the standout. It never contradicts the result line.
- At most one banner per play, by priority: touchdown, safety, turnover, field goal, two-point try. A banner suppresses the chips; it never suppresses the standout plate, which is about a player; a scoring turnover (a pick six) shows the touchdown banner, and the turnover reads in the result line and the possession glyph's slide.
- Timing: each moment has a minimum hold at 1x (`data/ui/motion.json`, `moments.<id>.minHoldMs`, defaults below). The whistle hold becomes the larger of its own value and the moment's. At 2x every figure halves, and at 3x, 4x and 6x they stay at the 2x figure (`playSpeeds.holdCap`). Space ends the hold at once; Skip speed shows the end state and keeps the minimum hold only for banners. The sim is never waited on: moments start after the whistle, from data already committed.
- Banners never cover the ball, the carrier or the tackler: a banner sits in the half of the field column away from the ball's final screen spot (its center at 30% of the column height from the top when the ball is in the lower half, at 70% otherwise).
- Nothing flashes more than once, and nothing more than 3 times a second.
- Reduced motion: every moment shows its end state at once and adds no hold. The result text carries the moment either way.

Banner anatomy (`moment.banner`, drawn through `fx.score` and `fx.turnover`):

- Team block: width `min(columnWidth - 48, 720)` px, 112 px tall (88 when the column is under 600 px), centered on the column, the team's flat fill, `radius.md` top corners, the tier's inset ring, `shadow.toast`. The word in `type.momentWord`, in the slot's outline color, centered.
- Sub strip: attached under the block, same width, 36 px, or 58 px when the sub line needs two lines (the score, then its stakes, at line height 1.25 with 8 px top and bottom padding), `radius.md` bottom corners, `color.bannerStrip`, the sub line in `type.momentSub` `chalk`, centered. The banner's placement uses the strip's real height.
- Stakes: on a score banner (touchdown, field goal, safety, two-point try) the sub line is the score, then its stakes: "Takes the lead", "Ties it", "Within 3", "Leads by 14" or "Wins it", with ", 0:42 left" in the last 2:00 of the 4th quarter and overtime (docs/specs/m2-in-game-fun.md C3). Turnover sub lines carry no stakes.
- In: the block wipes in from the left (`clip-path: inset(0 100% 0 0)` to `inset(0 0 0 0)`), `dur.wipe`, `ease.out`. At 120 ms the word slams in: opacity 0 to 1 and scale 1.15 to 1.0 over 200 ms, `ease.slam` (it settles, it never overshoots). At 320 ms the sub strip drops in from 8 px above with a fade, `dur.base` `ease.out`, and the bug's score or possession changes on that frame.
- Out: in the last `dur.wipe` of the hold the whole banner wipes out to the right (`inset(0 0 0 100%)`), `ease.exit`.

| Moment | Fires on | Where | What you see | Min hold at 1x |
|---|---|---|---|---|
| Touchdown (`moment.touchdown`) | a touchdown in the result | Banner, scoring team's fill | "TOUCHDOWN"; sub "Outriders 13, Cranes 7. Takes the lead, 0:42 left." (scoring team first) | 1800 ms |
| Field goal (`moment.fieldGoal`) | a made field goal | Banner, kicking team | "FIELD GOAL"; sub "47 yds. Outriders 10, Cranes 7. Takes the lead." | 1400 ms |
| Safety (`moment.safety`) | a safety | Banner, scoring team | "SAFETY"; sub with the score and its stakes | 1400 ms |
| Two-point try (`moment.twoPoint`) | a successful two-point try | Banner, scoring team | "TWO-POINT GOOD"; sub with the score and its stakes | 1200 ms |
| Turnover (`moment.turnover`) | a change of possession the result marks as a turnover (`defensePossessedDuringPlay`, `end.possession`), or a turnover on downs | Banner, the team that gains the ball | "INTERCEPTION", "FUMBLE" or "TURNOVER ON DOWNS" when the result names the kind, else "TURNOVER" (never a guessed kind); sub "Cranes ball at OPP 41" | 1400 ms |
| Big play (`moment.bigPlay`, `fx.bigPlay`) | a gain from scrimmage at or over `moments.bigPlay.minYards` (designed, default 20) that did not score | Chip 8 px right of the ball's final spot (left if it would leave the column) | `color.tag` pill with a 3 px `signal` accent bar on its left edge, `type.chip` `chalk`, counting from "+0" to the gain ("+34") over 500 ms `ease.out`, `shadow.toast` | 900 ms |
| First down (`moment.firstDown`, `fx.firstDown`) | a new first down for the same team, not a score, not by penalty alone | Chip beside the ball as above, and the bug's down flash (HUD) | "FIRST DOWN" in `type.chip` `ink` on a `signal` pill with a 1.5 px `outlineDark` outline; pops in (scale 0.92 to 1 with a fade, `dur.base` `ease.out`), `shadow.toast` | none: it fits the normal hold, and the bug flash carries on into the calling screen |
| Third-down stop (`moment.stop`, `fx.stop`) | a 3rd-down run, pass, sack or scramble that stood, scored nothing and left the same team at 4th down in scrimmage | FIRST DOWN's spot, stacked under "+N" as FIRST DOWN is; never with FIRST DOWN or a banner. A chip never leaves the column: when neither side of the ball has room, its words break at the space nearest the middle onto two lines ("3RD DOWN" over "STOP") | "3RD DOWN STOP" in `type.chip`, in the slot's outline color, on a team block: the defense's flat fill, `radius.sm` corners (never a pill: the pill is FIRST DOWN's shape, so shape tells the two apart as well as color and words), the tier's 1 px inset ring, no `outlineDark` outline, `shadow.toast`; pops in as FIRST DOWN does. No bug flash: the down swap to 4TH already moves | none |
| Standout plate (`moment.standout`) | the play event's standout, on a play that stood, when his mark is drawn | Beside the standout's mark where the play ended (a quarterback's deep ball: the receiver's mark, because he can be off the screen), by the result tag's candidate search, placed after the banner and the chips, which never move for it: 8 px clear of them, 2 px clear of every mark with its ring, label, the ball and the flag square. With no valid place it is not drawn on that frame. Shown on the hold and on the resting board's whistle frame | A name super: a team block (the player's flat fill, the tier's inset ring, `radius.sm` top corners, 6 px by 10 px padding) with "#22 D. OKAFOR" in display 700 22 px caps in the outline color, over a `color.bannerStrip` strip (`radius.sm` bottom corners, 4 px by 10 px padding) with "Standout: speed 94" in Inter 600 15 px `chalk`, both as wide as the wider, `shadow.toast` under the whole plate, times `min(textScale, 1.25)`; the name wraps after the number past 60% of the column, never cut. Wipes in from the left over `dur.wipe` `ease.out` once everything else the whistle brings has arrived: at the whistle alone, after a chip's pop (`dur.base`), or after a banner's sub strip has landed (`BANNER_T.subAt` plus `dur.base`), so two team blocks never wipe in at once. A tap opens the player's card, as his mark does | none: the existing 800 ms |
| Missed kick, extra point | as built | Tag | The "No good" and "Good" tags; no banner | as built |
| Quarter end (`moment.periodEnd`) | end of the 1st and 3rd quarters (the half and the game have their own screens) | Bug and situation line | The bug's period word swaps to "END 1ST"; on the calling screen the situation line shows the line score (`hud.lineScore`) in place of the drive tracker until the next snap, wiping in over `dur.wipe` | none: the calling screen waits on you |
| Two-minute warning (`moment.twoMinute`) | the two-minute warning event | Bug | The clock turns `signal` over `dur.base`; the "Under 2:00" tag comes in from 8 px left with a fade | none |
| Matchup intro (`moment.matchupIntro`) | Start on the pregame screen | Full window | See below | 2400 ms, any key skips |

Matchup intro, at 1x (skippable by any key or click, which jumps to the coin toss with the bug in place):

1. 0 to 300 ms: on the stage, a face-off band 240 px tall across the full window width, vertically centered: the away half wipes in from the left edge and the home half from the right, meeting at the slanted seam, `ease.out`.
2. 200 to 420 ms: both nicknames slam in (opacity and scale 1.12 to 1.0, `ease.slam`); cities and "Away" and "Home" fade in with them.
3. 500 ms: the VS disc fades in, scaling 0.8 to 1.0 over `dur.base` `ease.out`.
4. 700 to 1900 ms: hold.
5. 1900 to 2300 ms: each half shrinks into its name plate in the score bug (translate and scale to the plate's rect, `ease.standard`), while the rest of the bug fades in. This is where the bug comes from for the whole game.
6. 2300 ms on: the coin toss rows enter as in Rows, "Menu change".

Reduced motion: no intro; the coin toss screen appears with the bug.

Halftime and end of game: the face-off band's halves slide in 40 px from their outer edges with a fade over `dur.screen` `ease.out`, and the scores count up from 0 to their values over 600 ms `ease.out`, tabular so nothing shifts. Reduced motion: static.

### Screen transitions

The outgoing screen hides in one frame; only incoming content moves. Moment banners are the one thing that leaves with motion.

- Calling to play (at the snap):
  - With the board: the board becomes the play field. The play canvas starts at the board's rect and grows to the column's rect over `dur.snap` `ease.standard`: a uniform scale from the width ratio, plus a vertical clip that opens from the board's height to the column's, anchored so the line of scrimmage stays at 70% and never jumps. The board's full-strength routes drop to the set phase's 40% over `dur.fast` as the growth starts. The situation line, the last play, the call sheet and the legend hide in the same frame; the rail fades in over `dur.screen` once the growth ends. The set phase runs during the growth; if the set phase is shorter than `dur.snap`, the growth shortens to match. It never delays or pauses the timeline. If the growth misses the PERF.md frame budget, fall back to the crossfade below.
  - Without the board: the field and rail fade in over `dur.screen` `ease.out`, the field scaling from 0.985 to 1.
- Play to calling (end of the whistle hold): with the board, the field shrinks back into the board's rect over `dur.snap`, then the rest fades in and rises 8 px over `dur.screen` `ease.out`, the situation line first, the last play 40 ms later, the call sheet 40 ms after that. Without the board, the same fade, rise and 40 ms stagger with the field hidden in one frame.
- On phones with the board: the field never leaves; its edges move and the scale holds (Layout, Phones, "The snap and the return, stacked"). Short mode: the field stays put and the side column swaps. Replay mode goes in and out by the same edge motion.
- Possession flip: the 200 ms crossfade in the M2 spec. Never a rotation.
- Menu mode (title, settings, controls, pregame, rosters): the incoming screen enters from 24 px to the right with a fade over `dur.screen` `ease.out`; Back enters from 24 px to the left.
- Overlays (pause, details, box score, log, player card): rise 12 px and fade in over `dur.slow` `ease.out`; hide in one frame.
- Selection, press and menu change: Rows.

Nothing else animates in the UI: only what this section, Moments, Rows, HUD ("How the bug moves"), Main menu (the entrance with the clip's snap, and the diagram's loop) and Franchise screens (Motion) list. No bounce, overshoot, spring, shake, parallax, particles or confetti, 3D flips, motion blur on text, or looping motion on a game screen. Reduced motion turns every item here into an instant change.

## Art slots for future skins

Code draws through these named slots. A skin replaces a slot's drawing or values, never the game logic. Slot ids are stable once approved.

- `field.surface`, `field.turfStripe`, `field.sideline`, `field.endzone.home`, `field.endzone.away`, `field.yardLine`, `field.yardNumber`, `field.hash`, `field.goalPost`, `field.scrimmageLine`, `field.firstDownLine`, `field.huddleLabel`, `field.midfield`, `field.downTag`
- `mark.player` (the pixel figures on the field, since 2026-12-13; in the team kit and three builds, Joseph 2026-12-13), `mark.offense`, `mark.defense` (the disc and X, off the field only since 2026-12-13), `mark.number`, `mark.label`, `mark.ballCarrier`, `mark.elitePip`, `ball`
- `path.offenseRoute`, `path.defenseRoute`, `path.block`, `path.ball`
- `hud.scoreboard`, `hud.team`, `hud.teamSwatch`, `hud.score`, `hud.downDistance`, `hud.clock`, `hud.clockState`, `hud.tempo`, `hud.timeouts`, `hud.challenges`, `hud.possession`, `hud.playMenu`, `hud.playMenu.selected`, `hud.playMenu.disabled`, `hud.keyHint`, `hud.legend`, `hud.playRail`, `hud.resultLine`, `hud.whyLine`, `hud.callsLine`, `hud.situation`, `hud.driveTracker`, `hud.lineScore`, `hud.sideGlyph`, `hud.matchups`, `hud.matchupMeter`
- `calling.board`, `scrub.button`, `scrub.track`, `scrub.paths`, `scrub.prevMarker`, `scrub.stepBack`, `scrub.stepForward`, `scrub.nextMarker` (the last four are phone replay mode's glyphs)
- `franchise.frame`, `table.dense`, `hud.tabs`, `draft.bug`, `draft.ticker`, `draft.tracker`, `draft.board`, `draft.detail`, `draft.target`, `roster.slotStrip`, `league.bracket`, `trade.valueMeter`
- `card.panel`, `card.portrait`, `card.ratingBar`, `card.play`
- `chart.winProbability`, `chart.wpLine`, `chart.wpArea`, `chart.wpPlayhead`
- `fx.flag`, `fx.challenge`, `fx.standout`, `fx.score`, `fx.turnover`, `fx.carrierTrail`, `fx.firstDown`, `fx.bigPlay`, `fx.stop`, `fx.hit`
- `moment.banner`, `moment.touchdown`, `moment.fieldGoal`, `moment.safety`, `moment.twoPoint`, `moment.turnover`, `moment.bigPlay`, `moment.firstDown`, `moment.stop`, `moment.standout`, `moment.periodEnd`, `moment.twoMinute`, `moment.matchupIntro`
- `team.<id>.name`, `team.<id>.abbrev`, `team.<id>.code`, `team.<id>.color`, `team.<id>.outline`, `team.<id>.endZone`, `team.<id>.trim` (per slot, `TEAM_TRIM`; Joseph 2026-12-13)
- `font.ui`, `font.display`
- `menu.frame`, `menu.board`, `menu.sheet`, `menu.clip`, `menu.cursor`, `menu.wordmark`, `menu.rule`, `menu.splashArt` (since 2026-12-12 the diagram on the sheet), `menu.diagramKey`, `menu.enter`, `menu.scoreHero`, `pregame.faceoff`
- `stage.background`
- `app.icon`: the installed app's icon set. Flat, tokens only, no gradient, on `color.bg`, its subject inside Android's maskable safe zone (check the zone's figure against the web app manifest docs before drawing), no real league's mark. The subject is reviewed at intake. To be made: Joseph is supplying it, made with another service (2026-12-25; docs/ASSETS.md)

## Do

- Make the field the brightest, richest thing on screen, and keep everything around it dark and quiet.
- Draw the diagram in team colors on the grass and in chalk off it.
- Keep the disc for offense and the X for defense everywhere off the field: menus, cards and glyphs. On the field, draw every player as his pixel figure.
- Give every player and mark on grass a light part at 3:1 or better: a white ring on a dark fill, the fill itself on a light one. Put every small on-field word on a tag.
- Tint the grass darker, never lighter.
- Put team color in flat solid blocks where a broadcast puts it (bug plates, banners, end zones, the face-off, card headers), with the slot's outline color for any text on it and the tier's inset ring on its edge.
- Set every fact of the game in display type, big, on the stage or in a well.
- Set words on the stage when they can sit there. Use one sheet for the thing you choose from.
- Use tabular figures for every number that ticks or lines up.
- Give every mark a real player: a label that leads to a name, a name that leads to a card.
- Mark a player as special only by a rule the engine uses (the elite pip), never by the overall, which the engine does not read.
- Tie every motion to a change the engine made or a move between screens, and give it a still version.
- Test every screen at gameplay distance and speed, in grayscale and the three simulations.
- Use plain words: "Inside run", not jargon.

## Do not

- Do not add decoration with no job (crowds, stadium, lights, grass blades or noise, logos on the field, background art behind menus, except the flat field behind the desktop main menu and split frame, which carries paint only). The midfield home name is the one piece of art on the grass. The main menu's clipboard is the menu's own sheet, not art behind it, and each of its parts has its job in Main menu.
- Do not use green anywhere but grass. The drive tracker, cards and menus have none.
- Do not put any hue on the field that is not a team's. The game's own field graphics are white and gold only.
- Do not lighten the grass: no white light, no lighter stripe than `color.turfStripe`, no pale overlay, zone or wordmark. The light stripe is the ceiling the light-tier marks are checked against.
- Do not use color alone to carry meaning. Hue is never the only side cue (Principle 5); gold is never the only selection cue.
- Do not let pixel art leave the players. No pixel icons, fonts, borders, buttons or effects anywhere else, and nothing on the field drawn to match them.
- Do not use gold for anything but the cursor off the field and `color.signal` on it.
- Do not put a ring, glow, outline or tint on the selected item. Fill, bar, key, weight.
- Do not box text that can sit on the stage, and do not put a surface inside a surface (play card tiles, the phone call tiles that take their form, and key hints are the only exceptions).
- Do not use a gradient anywhere: no CSS gradient function, no canvas gradient call, on any surface, the stage, the grass, a trail or team color (No gradients).
- Do not put a sheen or tint on team color.
- Do not use `chalkSoft` for a fact. It is for help.
- Do not put more than seven choices on a screen.
- Do not let animation show anything the engine did not decide.
- Do not put HUD or menus over the field during live action. After the whistle only a moment banner may cross it, away from the ball.
- Do not animate anything that is not listed in Motion, Rows or HUD, and never make input wait for an animation.
- Do not use a literal color, shadow, radius or duration in code: tokens only.

## Banned looks

Any of these is a reject:

- Floating rounded boxes on an empty dark window at desktop sizes.
- Anything that copies NFL Challenge (XOR, 1985) or any other game, or a real broadcast's graphics package: its screens, layout, names, fonts or art. Shared conventions (a score bug, a yellow line to gain, a down and distance plate, a drive tracker, a team-colored touchdown banner) are fine; a specific network's bug shape, typeface, color scheme, sound or stinger is not.
- Real NFL team names, logos, marks, uniforms or player likenesses, the NFL shield or any league or network mark. Fictional teams only.
- The glass dashboard: translucent cards, backdrop blur, sheen gradients, drop shadows on cards that sit on the stage, stacks of same-weight rounded boxes.
- Cream, paper or any light-colored tile or panel anywhere but the main menu's clipboard sheet (`menu.sheet`), and never on a game screen.
- A ring, outline or glow around the selected item, in any color, and double rings of any kind.
- Retro and 8-bit tells anywhere but the players: pixel fonts, pixel icons or pixel UI, monospace headings, boxed keycap chips in front of menu rows, hard 1 px black or cream borders around selected items, solid inverted slabs as the selection, hollow hard-edged marks with butt caps, scanlines, CRT curves. The on-field pixel players (Marks) are the one place pixels are allowed.
- Gloss and chrome: specular streaks, lens flares, bevels, 3D chrome or extruded text, metallic gradients. The clipboard's clip is two flat steel tones and a flat shadow, nothing more.
- Any gradient, CSS or canvas, in one hue or across hues, faint or strong: stage lights, field shades or vignettes, fading trails, sheens, tinted team blocks. Any glow other than `glow.carrier`.
- Animated swooshes, bounces, overshoots, springs, shakes, particles or confetti, light sweeps, and looping UI motion on a game screen. Wipes and staggers are allowed only where Motion, Rows and Franchise screens name them (moment banners, the standout plate, the matchup intro, menu change, the calling screen's return, the draft feed's new pick and row shift, a slot strip cell filling, the champion block's wipe), with the durations given there.
- Slanted, skewed or faux-italic type (only the face-off seam is slanted, and the type on it is upright).
- Photo textures, grass texture beyond the two stripes, fake paper grain, wood grain or a hardboard pattern on the clipboard (the board is one flat brown), noise.
- Handwriting or marker fonts, sketchy wobble lines. Chalk here is a color, not a texture, and marker on the clipboard is a color and a stroke weight, not a font or a texture. A ring or circle drawn around the selected row counts as the ring above.
- Generic AI art tells: gibberish text, melted shapes, extra limbs, inconsistent stroke weights.
- A player on the field drawn any way but his pixel figure: rendered, vector, 3D, painted or photo figures, a figure on a disc or X, a disc or X on the field. In a figure: a fractional or smoothed scale, rotation, a shadow, shading or highlight pixels, dithering, more than four colors (clear, ring, fill, trim), a number or letter, a diagonal facing, a pose the engine's data didn't trigger, a helmet that differs between builds, a build from anything but the player's position (Joseph 2026-12-13).

## Asset intake checklist

An asset enters the build only when every box is checked:

1. It fills a named slot from the list above.
2. It uses only tokens and team colors, or a skin's declared tokens, in flat fills: no gradient, baked into an image or drawn.
3. It reads at gameplay distance and speed, next to the reference figures on the field (stand, run and engaged, facing up, right and down, in each build, big, mid and slim, in the team kit; Joseph 2026-12-13) or the reference disc and X off it, on both turf stripes and in an end zone, in grayscale and the three simulations.
4. It breaks no banned look.
5. docs/ASSETS.md has a row for it: source, license, AI use (none, or tool and how it was used), date, notes.
6. The license allows shipping in a public build. Fonts ship as local woff2 with their license file in the repo; nothing loads from a CDN.
7. No real team, league or player names or marks, and no text that is not real words.
8. art-director has marked it ACCEPT.

## What changed from Prime Time

Every token and slot that was renamed, removed, added or given a new value on 2026-11-20, with the all-flat amendment of 2026-11-27 folded in. "Was" is the Prime Time build. Anything not listed is unchanged. The reasons are in docs/DESIGN_HISTORY.md.

| Token or slot | Change | Was | Now |
|---|---|---|---|
| `color.bg` | value; now the whole stage, a flat fill | #0A1428 | #0A0D14 |
| `color.bgTop` | removed (2026-11-27) | #13264A | the stage is flat `color.bg` |
| `color.bgBottom` | removed (2026-11-27) | #070E1C | the stage is flat `color.bg` |
| `color.surface` | value, now opaque; job is "sheet" | rgba(18, 34, 63, 0.72) | #1E2638 |
| `color.overlay` | added | | #263046 |
| `color.select` | added | | rgba(255, 255, 255, 0.10) |
| `color.surfaceRaised` | job narrowed | scoreboard cells, key hints, legend chips | key hints, the tempo tag, play card tiles |
| `color.scoreBox` | value | #07101F | #06080D |
| `color.track` | value | #1B3260 | rgba(255, 255, 255, 0.12) |
| `color.bannerStrip` | value | rgba(18, 34, 63, 0.96) | rgba(30, 38, 56, 0.96) |
| `color.driveBand` | value | team fill at 0.40 | team fill, solid |
| `color.chalkSoft` | job narrowed | secondary text | help only, and resting play card diagrams |
| `color.gold` | job narrowed | bar, ring, key hint, card ring, menu bar | bar, key hint, menu bar |
| `color.turf` | value | #2F7237 | #16461D |
| `color.turfStripe` | value | #327739 | #1A5422 |
| `color.sideline` | value | #2F7237 | #16461D |
| `color.los` | value | #3D8BFF | #F5F7F2 |
| `color.midfieldPaint` | value | rgba(245, 247, 242, 0.18) | rgba(0, 0, 0, 0.28) |
| `color.turfLight` | removed (2026-11-27) | rgba(255, 255, 255, 0.05) | no light or shade on the grass |
| `color.turfShade` | removed (2026-11-27; drafted 2026-11-20 as the rename of `color.turfLight`, never built) | | |
| `color.trail` | job: a flat fill, not a gradient stop | head stop of `gradient.trail` | flat fill of the trail |
| `color.zoneFill` | added (was a literal: `color.line` at 10%) | | rgba(0, 0, 0, 0.22) |
| `color.panel`, `color.panelRaise`, `color.surfaceSolid`, `color.rowRest`, `color.selectTint`, `color.selectRing` | removed | | use `color.surface`, `color.overlay`, `color.select` |
| `color.paper`, `color.paperShade`, `color.inkSoft` | removed | | cards are chalk on the dark; `color.ink` stays for text on gold |
| `gradient.stage` | removed (2026-11-27; the 2026-11-20 draft kept it with new stops) | radial, #13264A, #0A1428, #070E1C | flat `color.bg` |
| `gradient.turfLight` | removed (2026-11-27; the 2026-11-20 draft turned it into a shade) | white 0.05 at the center to 0, radius 0.6 hypot | none: the stripes carry the grass |
| `gradient.trail` | removed (2026-11-27) | `color.trail` at the carrier to 0 at the tail | flat `color.trail`, same taper |
| `gradient.topBar`, `gradient.sheen`, `gradient.select`, `gradient.teamTint`, `gradient.teamBlock` | removed | | team blocks are flat fills |
| the Gradients token section | replaced (2026-11-27) | | No gradients |
| `shadow.1`, `shadow.2`, `shadow.select`, `shadow.field` | removed | | |
| `shadow.3` | job narrowed | cards, sheets, the face-off band | overlays and the VS disc only |
| `shadow.mark` | value | rgba(0, 0, 0, 0.28), 4 px, 0 1 | rgba(0, 0, 0, 0.40), 6 px, 0 2 |
| `blur.glass` | removed | blur(18px) saturate(140%) | |
| `radius.xl` | removed | 20 px (player card) | the player card uses `radius.lg` |
| `type.result` | value | 20 / 1.35 | 24 / 1.25 |
| `type.small` | value | 12 / 1.2 | 13 / 1.3 (the bug keeps 12) |
| `type.hero` | value | 88 | 96 |
| `type.screenTitle` | value | 40 | 44 |
| `type.plateDown` | value | 52 | 56 |
| `type.chip` | value | 24 | 28 |
| `type.faceoffName` | value | 64, 48 narrow | 72, 56 narrow |
| `type.momentSub` | value | 18 | 17 |
| `type.cardName` | added | Inter 700 18 | display 700 28 |
| `type.callHeader`, canvas toast type | removed | | |
| tagline, `h2`, `h3`, `.hint`, `.note`, `.log-event`, the face-off city, the window-too-small text | snapped to the scale | 18, 18, 16, 14, 14, 14, 18, 20 | 17, 17, 15, 13, 15, 13, 17, 17 |
| `field.shadow` (slot) | removed | | |
| `field.light` (slot) | removed (2026-11-27; the 2026-11-20 draft made it the shade) | turf light | |
| `hud.sideGlyph` (slot) | added | | |
| `calling.board` (slot) | no longer pending | | |

Where rules that code comments cite by an old name live now:

| Comment says | Now in |
|---|---|
| "Broadcast build review 3" (chip ring by tier) | Contrast checks, "Team chip, swatch, plate and block edges" |
| "Broadcast build review 4" (bar fit steps) | HUD, Score bug, "When the bar is too narrow" |
| "Broadcast build review 5" (no result card in the rail) | Layout, Play screen |
| "Broadcast build review 7" (player card with no rail) | Layout, Play screen |
| "Step B" (the board) | Layout, Calling screen |
| "UI transitions" | Motion, Screen transitions |
| "Shapes" | Marks |
| "Prime Time additions" (contrast) | Contrast checks |
| "Main menu, other screens" | Main menu |
| "Gradients" | Tokens, No gradients |

## Build delta

What the build must change to match this file, in chunks ranked by gain per unit of work. Each chunk ships on its own, passes the tests, and gets an art-director review on screenshots at 1440x900 and 1024x600, in grayscale and the three simulations, before the next starts. The files and tests are the ones most likely touched, from my reading of the code; engineer and test-writer confirm.

1. Selection. One fill, one bar, one key hint, on rows, play cards and the roster; no ring, glow, tint, outline or lift; no focus ring on a selected row.
   - Files: `styles.css` (`.row.hl`, `.row:focus-visible`, `.row-hl`, `.play-card.hl`, `.roster tr.sel`, `--select`, `--shadow-select`, `--select-ring`, `--row-rest`), `tokens.ts` (`selectRing` out, `select` in).
   - Tests that move: `broadcast.spec.test.ts` ("Rows (hud.playMenu)" block, the selected-row contrast figures 9.20 and 4.83, the tokens tables), `prime-time-chunk1.spec.test.ts` (the gold focus ring and highlight travel).
   - Why first: about thirty lines of CSS remove the thing that looks most like a bug, on every screen. It also removes the `--select` gradient. Joseph approved the calmer gold (Approved by Joseph, 4).
2. Chalk cards. Play cards and the player card lose the cream paper.
   - Files: `cards.ts` (`cardSvg`: no paper rect, one `currentColor` ink, dots not dashes on defense paths, zone fill), `styles.css` (`.play-card*`, `.mark-card*`, `.card`, `.bar-track`, `.bar-fill`, `.soft`, `.progress`), `tokens.ts` (`paper`, `paperShade`, `inkSoft` out), wherever the player card header is built (name in `type.cardName`).
   - Tests that move: `broadcast.spec.test.ts` and `usability-pass.spec.test.ts` (the paper figures 13.46, 6.66, 5.66 and every `paper` assertion), the play-calling tests that read card SVG (`play-calling.test.ts`, `play-calling-spec.test.ts`).
   - Why second: small, and it removes the brightest wrong thing on the calling screen.
3. Field. The deep turf and stripes with no light or shade over them, full-white yard lines and their weights, the boundary band, yard numbers sized in yards, the mown-in midfield name, dark zone fills, the white line of scrimmage, the stronger mark shadow, no column shadow, full-strength routes on the board, the carrier trail as a flat fill.
   - Files: `tokens.ts` and the `:root` mirror in `styles.css` (`turf`, `turfStripe`, `sideline`, `los`, `midfieldPaint`, `zoneFill`, `SHADOW.mark`; out: `turfLight`, the `GRADIENT` table with `trail`, `SHADOW.field`), `field.ts` (paint order; the turf light pass and its `createRadialGradient` out, with the `field.light` slot; the trail filled with flat `COLOR.trail`, same taper, its `createLinearGradient` out; line widths and alpha, `yardNumberPx`, the boundary, zone fills, the field shadow), `board.ts` and `presnap.ts` (preview strength on the board), `animator.ts` (the drop to 40% at the snap).
   - Tests that move: `field-paint.test.ts` (the line of scrimmage 5.89, the midfield 3.34 and 3.04, the paint order), `broadcast.spec.test.ts` ("Field (Broadcast)": the turf light's stops, `field.shadow`, canvas shadows; the tokens tables), `prime-time-chunk2.spec.test.ts` (and any test that reads the trail's gradient stops), `usability-pass.spec.test.ts` (every turf contrast and colorblind figure), `layout.test.ts` and `moments.test.ts` where they read turf tokens, `art.test.ts` CB4 and the down tag tests if the yard-number boxes move.
   - Why third: the biggest gain of all, on both game screens, for a handful of values and about six drawing changes. Joseph approved the greens and the white line (Approved by Joseph, 1 and 3), so nothing in it waits.
4. Surfaces. The flat near-black stage; sheet and overlay as the only surfaces; no glass, sheen, blur or card shadows; the top bar with no fill; the situation line, last play, legend and rail unboxed; the splash art with no frame; flat team blocks in banners and the face-off; the tracker as a track.
   - All flat: the stage is `background: var(--bg)` on the full window, every screen, both modes. Out: the `--stage` radial gradient, `bgTop` and `bgBottom` in `tokens.ts` and their CSS mirrors, the `--top-bar` and `--sheen` gradients, and the banner sheen's `createLinearGradient` in `field.ts`.
   - Files: `tokens.ts` and `styles.css` throughout (`--stage`, `--top-bar`, `--sheen`, `.glass`, `.rail-card`, `.top-bar`, `.bug`, `.seg`, `.panel*`, `.situation-plate`, `.sit-edge`, `.tracker*`, `.panel-foot`, `.call-board`, `.menu-art-col`, `.faceoff`, `.fo-half`, the `@supports` fallback), `app.ts` and `dom.ts` (the situation line, tracker and last play markup, the rail without cards), `layout.ts` (`CALLING_ESTIMATE` heights: the situation line is 64, the last play has no card padding), `overlay.ts` (`overlayBackground`), `moments.ts` and `field.ts` (the banner block and strip).
   - Tests that move: `broadcast.spec.test.ts` (top bar, bug, rail cards, calling cards, legend, the glass fallback, every dark-surface contrast figure, both tokens tables), `prime-time-chunk1.spec.test.ts` (plate and tracker), `tracker-slide.test.ts`, `calling-board.spec.test.ts` (CB1 and CB5 heights), `card-anchor.test.ts` (the plate's height), `front-door.test.ts` (`gradient.teamBlock`, the 4.74 sheen figure, `shadow.3` on the band), `prime-time-chunk3.spec.test.ts`, `prime-time-chunk4.spec.test.ts`, `moments.test.ts`, `main-menu.spec.test.ts` (the splash card).
   - Tests that move, all flat: any test that reads `--stage`, `bgTop`, `bgBottom` or a stage gradient stop, and the old stage contrast figures (16.43, 8.61, 1.22, 12.56, 9.28, 6.52, 8.52, 1.40, 8.69, 12.20), which become the "flat" figures in Contrast checks.
   - Why fourth: the most CSS and the most pinned tests. Joseph approved the near-black stage (Approved by Joseph, 2), so nothing in it waits.
5. Type scale. Ten sizes; the result line at 24; small text at 13.
   - Files: `styles.css` (every `font-size` that is off the scale; the list is in "What changed from Prime Time"), `field.ts` and `moments.ts` (chip and sub line px).
   - Tests that move: `main-menu.spec.test.ts` (88), `prime-time-chunk1.spec.test.ts` (52), `front-door.test.ts` and `prime-time-chunk4.spec.test.ts` (64, 48, 40), `broadcast.spec.test.ts` (20, 12), `moments.test.ts` (24, 18).
   - Why fifth: cheap, but it touches the same rules as chunk 4, so it goes after it.
6. Side glyph. In the situation line (replacing the team edge bar and tint) and before each call in the calls line and the rail.
   - Files: `app.ts`, `dom.ts`, `marks.ts` (the mark as inline SVG or a small canvas), `styles.css`.
   - Tests that move: `prime-time-chunk1.spec.test.ts` (`sit-edge`, `gradient.teamTint`), `result-line.spec.test.ts` and the calling-screen tests that read the calls line.
   - All flat: the down block's inline `linear-gradient` team tint in `app.ts` goes with the tint.
   - Why last: small and pleasant, and nothing waits on it.

Acceptance, all flat: a test asserts that `packages/app/src` contains no CSS gradient function (`linear-gradient`, `radial-gradient`, `conic-gradient`, or a `repeating-` form) and no canvas gradient call (`createLinearGradient`, `createRadialGradient`, `createConicGradient`), in any file type. It matches each name followed by `(`, so a comment that only names a gradient does not trip it. It goes in with whichever of chunks 1, 3, 4 and 6 lands last, since each removes some of the gradients in the build today: `--select` (chunk 1); the turf light, `GRADIENT.trail` and the trail fill (chunk 3); `--stage`, `--top-bar`, `--sheen` and the banner sheen (chunk 4); the down block tint (chunk 6). Until then it can run as a list of the remaining files that shrinks with each chunk.

docs/specs/m2-calling-screen-pass.md quotes heights for the plate (96) and the Last play card that chunk 4 changes. The spec's rule is in pixels and still holds; the designer should update the quoted figures when chunk 4 lands.

## Approved by Joseph, 2026-11-27

Four changes touched things he had approved by name. He said yes to all four, and to removing every gradient (No gradients).

1. The turf greens: #16461D and #1A5422, the same hue as before, deeper, with stripes at 1.21 instead of 1.07. Why: deep turf is what lets white paint reach 8 to 1 and team colors glow, and the old stripes could not be seen.
2. The stage: #0A0D14, flat, near-black and less blue than the old navy. Why: a sheet can only read against a near-black stage, and a blue stage argues with the blue teams.
3. The line of scrimmage is white, not blue. Why: two of the eight team color slots are blue, and the azure offense merged with the blue line. With a white line, hue on the field belongs to the two teams only. The yellow line to gain stays.
4. The highlighted row: a lighter fill, a gold bar and a gold key hint, with no gold tint, ring or glow. Why: in the build the gold ring and the gold focus outline stacked into a thick double outline that read as a debug ring.

## Still open

Joseph:

- A sixth League tab later (docs/specs/m4-season-stats-screens.md, Needs Joseph's OK, 1). The tab strip rule already covers six tabs either way.
- A look at rendered screenshots once chunk 3 is built: the calling screen with play cards, the play screen, the main menu, a goal-line play in a red end zone with an orange-against-red matchup, and an azure offense at midfield over the home name, in normal, grayscale and the three simulations.
- I have no record of his answer on the length of Prime Time's moment holds or the 2.4 s matchup intro. Both shipped. Both are data values in `data/ui/motion.json`.
- Eight color slots for 32 teams: several teams share each slot, picked by nickname in `data/teams/colors.json`. One color per team needs more slots in tokens.ts.
- Replay under reduced motion: off for now, stills only (docs/specs/m2-play-scrubber.md, Open question 1).
- The clipboard main menu, revision 2.1 as built (docs/specs/m2-clipboard-menu.md, Open (revision 2.1), items 4 to 7): Continue's note outgrows its two held lines at 320x568 and at 150% and 200% text, so the layout there follows the save; the shortest play boxes draw what runs past an edge along it; a 0.05 px sideline overlap; the 320x480 floor scrolls sideways with classic scrollbars.
- The clipboard main menu, revision 2 (2026-12-12, docs/specs/m2-clipboard-menu.md, Revision 2, Open), on the built screen: (1) the hardboard brown, the one hue in the app that is not a team, chosen by art-director in place of graphite; (2) the play on laptops, settled by the lead's call in revision 2.1 (the play must show at 1280x720 and up with a save): the compact chrome is slimmer and covers windows up to 899 px tall, the gaps around the play are 16 px, and a third fit step removes the footer keys, so by my estimate the play shows at 1280x720 (about 290 by 142), 1366x768 (290 by 131) and 1470x823 (290 by 184); it is smaller than the built landscape version's on those windows; (3) the wordmark is a fixed 44 px printed title on desktop too, no 96 px hero; (4) the turned board (clip on the left edge) on sideways phones and on desktop windows under 760 px tall where only the turned board shows the play or holds the content; on sideways phones the wordmark is one line sized to its column (28 to 44 px); (5) at 150% text and up the menu may scroll vertically on smaller windows; (6) carried: Settings, Controls and the other menu-mode screens stay dark; no marker or handwriting font; the white sheet against the dark game, a big step in brightness.
- The pixel players as built (docs/specs/m2-8bit-players.md, P8B29): screenshots at 390x844, 844x390, a 412x915 Android at a 2.625 ratio, 1280x720 and 1440x900, of a goal-line pile, a deep pass at the release and in flight, a sack, a tackle for loss, a kickoff return, silver against lilac and red against black, in normal, grayscale and the three simulations. Decided by Joseph on 2026-12-13, not open: no disc and X setting in this build (he revisits after a phone playtest), and celebration poses come later.
- The bold kit and builds as drawn (Team colors, Trim; Marks, Build; docs/specs/m2-8bit-players-art/bold-pass.md) (Joseph 2026-12-13): he picked both from compare_bold_dpr3.png, the red against black and purple against black comparisons and the bold sample sheet. The bold kit replaced the dark trims for red, cobalt and purple, including cobalt's and purple's grid-review trims (#34518E, #554872). The full set of redrawn big and slim grids is still to come, and he has not seen it.
- The win probability chart (Win probability chart; docs/specs/m3-win-probability-chart.md, open question 4): a chalk plot with one neutral area, team color in the plates only (art-director, 2026-12-19). He sees it on screenshots of the built chart before it is final: a close game, a blowout and a comeback, at least one with cobalt, purple or black, at 375x667 and 1440x900. If he wants team color in the plot, it comes back to art-director; the answer is not an alpha on team color.

Code checks:

- The clipboard figures (Contrast checks, Main menu clipboard), all by hand on 2026-12-12; the spec's CL22 and CL42 put them in a code test with the full method. Watch: `clipNote` on a key hint (4.80), the team markers under deuteranopia (3.70, slot 0), and the jaw's shadow edge on the paper (3.04).
- The clipboard's play sizes and the form at each window size (spec, revision 2, CL44) are my estimates from the built rows' measured height; the build measures them.
- The main menu no longer uses the turned field (`turn` in field.ts `View`, `withTurn`, and their tests MB18 and MB19). It is left in place by the clipboard spec so the game's field code doesn't move in a visual change; retiring it is a follow-up for the lead.
- Every figure in Contrast checks that is not marked "carried". The 2026-11-20 figures were computed by hand; the "flat" figures and the field figures named in Contrast checks, Field, were computed by script on 2026-11-27, but none of them is in the code test yet. Done: the colorblind table, code-checked 2026-11-27 in `packages/app/test/under-the-lights.spec-check.test.ts` with the full method (its tritanopia row corrected). Watch: the sheet against the stage (1.29), `chalk` on a selected row on an overlay (8.61), the rating bar on an overlay (4.23), a tag pill fully over white paint (9.71).
- Font checks from docs/ASSETS.md, still not done: whether the shipped Inter subset keeps `cv05` and `cv08`; whether Barlow Condensed has tabular figures; Barlow's cap height (0.70 em is assumed for the yard numbers, the end zone names and the midfield name).
- Bar width at 800 px: which fit steps run with the fused bug at the minimum window.
- Label pills at 800x536 with a 5-man line and a goal-line formation: line spacing and label collisions. Not confirmed since the pills replaced stroked labels.
- Mark shadows at 60 fps with the larger `shadow.mark`: if they cost frames, cache sprites.
- Elite pip screenshots (docs/specs/m2-star-pip-and-matchups.md, AC 28), at 9.44 px per yard and at 1440x900, in normal, grayscale and the three simulations: the 10 px star must still read as a star, not a ringed white dot. If it doesn't, it goes back to Joseph (a bigger pip or the diamond). The same screenshots include a deep pass at 1x with 3 or more pips on the field: the ball must still be the first small thing the eye finds.
- Pips per on-field unit for every team in league 2026 (the spec's A3, AC 25): if units with 6 or more are common, the threshold goes to Joseph.
- The board's height at 1024x600 with the matchup strip under it (AC 19): at least 180 px.
- Team chips in text (`text.teamChip`), to measure: that chips on two consecutive lines clear each other at 100% to 200% text, and whether any reference is ever wider than its line (800 px window, 200% text, the longest name in the league).
- Franchise screens, from the 2026-12-06 gate: shots not yet reviewed of F2, F2c, a target diamond (`draft.target`), an off board row and the Extra guard; the board at 150% and 200% text (at least 6 and 3 whole rows at 1280x720); the draft bug at 125% inside 48 px.
- Jersey numbers: the result line prints them ("#15 T. Deverell"), so the player data has them now. Engineer to confirm the mark label setting uses the same field, then close the old "needs a schema change" item.
- The board, the scrub bar and the matchup strip together on the first screen of a call (AC 19). PR #4 is merged; the strip is not built yet, so this is measured when it is. The bar shows only in state 1 and only if the board keeps 180 px after its 40 px. By my estimate from docs/specs/m2-calling-screen-pass.md's figures, the strip (about 86 px plus its 12 px gap) leaves the state-1 board at 1280x720 about 173 px, under 180, so neither the board nor the bar would show there; at 1440x900 all three fit (board about 313 px). If the measurement agrees, the fix is a designer call (for example, the strip giving up its reserved height in state 1, where it mostly says "Move to a formation or play to see the matchup."), not a smaller board minimum.
- Team against team (Contrast checks, Field): by hand on 2026-12-13; the spec's P8B22 puts it in a code test with the full method. Watch red against black under protanopia (about 2.2). If any allowed pair falls under 2.0:1 with matching rings, it comes back to art-director.
- The pixel players on a ratio-1 desktop: the figure is 14 px inside an 18 to 23 px footprint (61 to 78%). If it reads small at the gate, it comes back to art-director; the answer is not a fractional scale.
- The win probability chart's figures (Contrast checks, Win probability chart), by hand on 2026-12-19. Watch: the line over the area on an overlay (8.83).
- The four diagonal facings: not used. They return only through a grid set that passes a facing test at 14 px (research note section 9.5, item 4).

Phones (docs/specs/m2-phone-layout.md), to check on screenshots at 390 upright, 750 sideways and 320 upright, at 100% and 200%, grayscale and the three simulations:

- The 5.75 px per yard floor and the label rule at the set (PH4, PH5), at 100% and 125% text, goal-line fronts included.
- The phone bug at 320 px with the widest `team.<id>.code` pair, two-digit scores, the possession glyph and the widest period word (PH25). Measured 2026-12-06: 352 px after step 12, against 304; steps 13 and 14 were added for it, and with them built it fits at step 14 (288.8 of 304). Closed unless a later change widens the bug.
- The strip at 320 with Menu and the Last play button. Measured 2026-12-06 at 125% text: 365 px after the third fit step, 45 px over 320 and about 5 over 360, with Menu cut. The fourth step (8 px padding) and fifth (the strip at 100% text) were added for it; by my estimate they bring 320 to about 300 to 310 px. To measure with the worst cases ("3RD & GOAL" with "OPP 9", "2ND & 10" with "OWN 38").
- The short Last play sheet's two-part form (content left, rows right): by my estimate the card gets about 390 by 280 px at 750x360 against about one line before. To check on screenshots. Chunk 5 (2026-12-08): the box score and log, halftime, final and Controls take the same form; Settings and Pause stay over the side column (spec R20 (a)). To check on screenshots with them.
- Replay on the Last play sheet only (Joseph, 2026-12-06, docs/specs/m2-phone-layout.md, Open question 9). In the phone playtest, after the first half: did he find replay, and how. Chunk 4 measures whether the line shows in a smaller form at 390x660 and 750x360 on Play type and Formation now that its label row is the label alone. Either can reopen a Replay button on the line where it has room; it goes back to Joseph. Also to measure: the short sheet's four rows at 800x280 (about 210 px at 48 px, by my estimate within a few px of the room).
- The short board's camera (docs/specs/m2-phone-layout.md, "Chunk 3 rulings" R12): with no deepest-mark move, a punter about 15 yards deep is cut by the bottom edge at 50 yards of view and off it at the 40-yard floor, and on kicks and punts you receive the deep returners are above the top edge (by estimate). The phone playtest notes whether Joseph misses them; if he does, it comes back to art-director, and the answer is not a camera move at the snap.
- The stacked board after a long play (docs/specs/m2-phone-layout.md, "Chunk 3 rulings" R15 and R16): at rest the whistle frame follows the ball, so at 390x660 (25.8 yards of board) the line of scrimmage is off the board once the ball ends more than about 21 yards past it; after a deep incompletion the board shows the ball back at the line, and where the pass fell (its tag, the target) may be off the top. The phone playtest notes whether either reads wrong; if it does, it comes back to art-director, and the answer keeps the ball on the board.
- The stacked board's deepest-mark limit (R16): near the goal line and on kicks you receive, your deepest man can be off the board, as in short (R12's item above). The same playtest note covers it.
- The desktop board and the deepest-mark limit (R16): the desktop board can put the line of scrimmage off the board the same way at its 19-yard minimum, near the goal line and on kicks you receive. Desktop is unchanged for now (the phone spec's Decision 1). Check on desktop screenshots; if the limit would change a common desktop frame (kicks you receive), it goes to Joseph.
- Thumb reach (PH11), restated 2026-12-06 as the bottom 55% or within 363 px of the bottom, whichever reaches higher, because a 480 px screen can't hold seven 44 px choices and a note line in its bottom 55%. Joseph confirmed it on 2026-12-06; the figures from 660 px tall up are unchanged.
- The first screen of a call at 390x660: by my estimate it still runs at fit step 3 or 4 on Play type after the 2026-12-06 tile rulings, so the why sits one tap away on the commonest phone size. The phone playtest's P4 question decides whether that is too early.
- "TURNOVER ON DOWNS" at 320 px (PH26). The longest nickname at display 22 in a 320 px face-off half (PH29) was measured 2026-12-08: four nicknames fail (BADGERHOUNDS 124 px against 90), so a band with one of them shows both codes (spec R18). To check on screenshots that the codes read as names on the band.
- Pregame on a phone is built in CSS only (chunk 5): no built path reaches it. Screenshots at 320, 390 and 656 sideways once a build reaches it, before Joseph sees it (spec R20 (g)). With it, R21's estimates to measure: the two-line tape's bars (about 64 px at 320 and 200% text, 32 px floor) and the city step-down ("Brightwater" about 105 px at 17 px against 90 px of room, about 80 at 13).
- Phone sheet titles at 150% and 200% text (spec R19): "CONTROLS" at 66 px is about 240 px by my estimate, inside 288. To measure.
- Android's largest system font (PH33): if Chrome zooms the page under 320 CSS px, the phone floor goes down toward 5.25 px per yard, the main menu field's floor, provided PH4 passes there (Joseph, 2026-12-05). If PH4 fails at 5.25, it comes back to Joseph.
- The matchup strip on phones, placed 2026-12-06 (stacked fit step 1b, the short column's first step): by my estimate it never shows beside the board at 390x660 and shows from about 800 to 860 px of visible height. The phone playtest notes whether Joseph misses it; if he does, it comes back to art-director, and the answer is not a smaller board.
- The pip's meaning on phones, which have no legend row: whether the player card's Elite section is enough (phone playtest).
- Haptics: in the phone playtest, whether a tap that calls a play feels flat without a buzz. If yes, a short buzz on a pick and on a score, with an off switch, as a small follow-up.
- Hold to preview: if the phone playtest shows Joseph doesn't find it (P2), a "Tap twice to call" setting, never the default.
- `app.icon`: to be made. Joseph is supplying it (2026-12-25; docs/ASSETS.md); reviewed at intake; part of the phone gate.

Docs to bring in line:

- docs/specs/m2-screen-switch.md still says "the field alone" on the play screen and "the field is not shown" while calling. The rail and the board amended both; the spec should record it.
- docs/specs/m2-calling-screen-pass.md: the quoted plate and Last play heights (Build delta, chunk 4).
- docs/ASSETS.md: a row for `hud.sideGlyph` when chunk 6 lands, and the `field.shadow` row removed with chunk 3.
- Code comments that cite Prime Time or Broadcast headings: the map in "What changed from Prime Time".

Proposals. Each adds content or changes behavior, so each needs a designer spec and Joseph before it is a rule:

- The play rail could carry the situation (down, distance, spot, the drive tracker) and, after the whistle, the result and why lines, so the story lands beside the play instead of a screen later. Today the rail is two short blocks in a column about 800 px tall.
- On wide windows the camera could show 40 yards instead of 50, which makes the field column a quarter wider and the marks larger. It changes `VISIBLE_YARDS`, so it touches the camera, motion and spacing tests.
