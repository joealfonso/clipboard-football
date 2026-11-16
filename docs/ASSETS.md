# ASSETS.md

Every asset in the build has a row here. A missing row is a reject. See the asset intake checklist in DESIGN.md.

AI use: write "none", or name the tool and say what it did.

| asset | source | license | AI use | date | notes |
|---|---|---|---|---|---|

## Planned slots (not built)

Slots added to DESIGN.md on 2026-11-12 with no asset yet. Nothing here is in the build. When an asset fills a slot, it moves to the table above with its real source, license and AI use, and passes the intake checklist.

| slot | added because | source | license | AI use | date |
|---|---|---|---|---|---|
| `field.goalPost` | Target for field goal and extra point arcs | not built | to log at intake | to log at intake | 2026-11-12 |
| `card.panel` | Player card background and header | not built | to log at intake | to log at intake | 2026-11-12 |
| `card.ratingBar` | Rating bars on the player card | not built | to log at intake | to log at intake | 2026-11-12 |
| `fx.standout` | Marks a standout play | not built | to log at intake | to log at intake | 2026-11-12 |
| `fx.challenge` | Marks the spot in doubt on a challenge | not built | to log at intake | to log at intake | 2026-11-12 |
| `hud.challenges` | Challenge pips in the top bar | not built | to log at intake | to log at intake | 2026-11-12 |
| `hud.clockState` | "running" or "stopped" beside the clock | not built | to log at intake | to log at intake | 2026-11-12 |
| `hud.tempo` | Tempo when not Normal | not built | to log at intake | to log at intake | 2026-11-12 |
| `hud.playMenu.disabled` | Off menu rows with their reason | not built | to log at intake | to log at intake | 2026-11-12 |
| `hud.resultLine` | What happened on the play | not built | to log at intake | to log at intake | 2026-11-12 |
| `hud.callsLine` | Both calls, after the snap | not built | to log at intake | to log at intake | 2026-11-12 |
| `mark.number` | Jersey number on each mark (Joseph, 2026-11-12) | not built | to log at intake | to log at intake | 2026-11-12 |
| `hud.teamSwatch` | Team color swatch beside team names (Joseph, 2026-11-12) | not built | to log at intake | to log at intake | 2026-11-12 |

Removed 2026-11-12: `hud.playClock` (no play clock in a turn-based game).

Changed or added 2026-11-15 (engineer, "make completed passes readable"; drawn in code, pending art-director review). All are flat Canvas 2D drawing in packages/app/src/ui/field.ts from tokens in packages/app/src/ui/tokens.ts, with no image or font file:

| slot | change | source | license | AI use | date |
|---|---|---|---|---|---|
| `ball` | was a 5 by 7 px `color.ball` ellipse; now `color.ballFill` with a 1.5 px `color.ballEdge` keyline, about 7.5 by 10 px, no trail. On paper it was ink with a paper keyline (art-director review below); on the stadium grass (merge of 04874a6, 2026-11-15) it is `outlineDark`'s hex #0A0D0B with `line`'s #F5F7F2, because ink is 2.5:1 on turf. `color.ball` retired | designed in-repo (`COLOR.ballFill`, `COLOR.ballEdge`, `BALL`) | n/a, in-repo code | Claude Code (engineer agent) picked the colors and sizes and wrote the drawing code | 2026-11-15 |
| `path.ball` | was a 2 px dotted line; now 2.5 px round dots, `color.line` on grass (`color.ink` on paper before the merge) | designed in-repo (`BALL.pathPx`, `BALL.pathDash`) | n/a, in-repo code | as above | 2026-11-15 |
| `mark.ballCarrier` | also drawn during the play on whoever carries the ball, from the catch or handoff (was the whistle only) | designed in-repo | n/a, in-repo code | as above | 2026-11-15 |
| `fx.catch` (new) | ring pulse on the receiver at the catch (`CATCH_PULSE`, `color.line` with `glow.carrier` on grass) and a "CAUGHT" toast in the `fx.score` style for 900 ms, below the catch point and clear of the pulse; stacked toasts keep their slot (revised after the review below) | designed in-repo | n/a, in-repo code | as above | 2026-11-15 |

Main menu slots (approved 2026-11-15, art-director; DESIGN.md Main menu, docs/specs/m2-main-menu.md):

| slot | added because | source | license | AI use | date |
|---|---|---|---|---|---|
| `menu.frame` | The full-window navy menu frame and its content width | not built (CSS, designed in-repo) | to log at intake | to log at intake | 2026-11-15 |
| `menu.wordmark` | The game name in `font.display` caps on the main menu; live text, depends on the `font.display` intake row below | not built | to log at intake (font license from the `font.display` row) | to log at intake | 2026-11-15 |
| `menu.rule` | The 2 px gold rule under the main menu wordmark (main menu only, not under other screen titles) | not built (CSS, designed in-repo) | to log at intake | to log at intake | 2026-11-15 |
| `menu.splashArt` | The static play diagram on the main menu (Shotgun play action against Nickel Cover 3, drawn by the field code from data/ui/templates.json) | not built | to log at intake | to log at intake | 2026-11-15 |

Planned for intake (proposed 2026-11-14, art-director):

| slot | proposed asset | source to fetch | license | AI use | date |
|---|---|---|---|---|---|
| `font.ui` | WITHDRAWN 2026-11-15 (DESIGN.md Broadcast revision): Atkinson Hyperlegible, replaced by Inter (row below) | n/a | n/a | n/a | 2026-11-14 |
| `font.mono` | WITHDRAWN 2026-11-15 (DESIGN.md Broadcast revision): IBM Plex Mono, slot retired; tabular Inter does its job | n/a | n/a | n/a | 2026-11-14 |
| `font.ui` | DONE 2026-11-15: Inter, see "Bundled fonts" below | | | | 2026-11-15 |
| `team.<id>.color` | one swatch color per team in the team data | designed in-repo | n/a until made | to log at intake | 2026-11-14 |
| `font.display` | DONE 2026-11-15: Barlow Condensed 600 and 700, see "Bundled fonts" below | | | | 2026-11-15 |
| `team.<id>.color`, `team.<id>.outline`, `team.<id>.endZone` | eight designed slots (fill, outline, end zone), DESIGN.md Team colors, replacing the 2026-11-14 row above | designed in-repo by art-director, hand-computed contrast | n/a (designed values, no third-party source) | none | 2026-11-15 |

Bundled fonts (intake done 2026-11-15; Joseph approved bundling; the coordinator downloaded the files, engineer copied them into the repo and checked each sha256 against the download). Latin subset only (U+0000-00FF plus common punctuation and symbols); anything outside it falls back to the system face. Files in `packages/app/src/assets/fonts/`, loaded by `@font-face` in `packages/app/src/styles.css` with `font-display: swap`, fingerprinted by Vite. No CDN at runtime. License texts (OFL 1.1 condition 2): one copy beside the woff2 sources, and a byte-identical copy in `packages/app/public/fonts/`, which Vite copies to `dist/fonts/Inter-LICENSE.txt` and `dist/fonts/BarlowCondensed-LICENSE.txt` in every build (checked by packages/app/test/fonts.test.ts).

| slot | file | source (version) | license | sha256 | size (bytes) | AI use | date | uses |
|---|---|---|---|---|---|---|---|---|
| `font.ui` | `inter-latin-wght-normal.woff2` (variable, wght 100 to 900, roman) | https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5.3.0/files/ (Fontsource packaging of rsms/inter) | SIL OFL 1.1, `Inter-LICENSE.txt` beside the file (copied from @fontsource-variable/inter@5.3.0) | 3100e775e8616cd2611beecfa23a4263d7037586789b43f035236a2e6fbd4c62 | 48256 | none | 2026-11-15 | every UI word and off-field number, mark labels, on-field tags (DESIGN.md Typography) |
| `font.display` | `barlow-condensed-latin-600-normal.woff2` | https://cdn.jsdelivr.net/npm/@fontsource/barlow-condensed@5.3.0/files/ (Fontsource packaging of jpt/barlow) | SIL OFL 1.1, `BarlowCondensed-LICENSE.txt` beside the file (copied from @fontsource/barlow-condensed@5.3.0) | 215a93c696f442034a46fbb382958f753fda60e30490683aeea6b235fcbb2b66 | 22308 | none | 2026-11-15 | score bug team names |
| `font.display` | `barlow-condensed-latin-700-normal.woff2` | https://cdn.jsdelivr.net/npm/@fontsource/barlow-condensed@5.3.0/files/ (Fontsource packaging of jpt/barlow) | SIL OFL 1.1, `BarlowCondensed-LICENSE.txt` beside the file (copied from @fontsource/barlow-condensed@5.3.0) | 3787a5a419171630e6890cfa47c4da067474d005cd0ff8dc11ec090fdc3ee2b8 | 22444 | none | 2026-11-15 | score digits, down and distance, wordmark, yard numbers, end zone names, score and turnover toasts |

Not yet checked at intake (no font tooling in the build sandbox): whether this Inter subset keeps the `cv05` and `cv08` features (tailed l, seriffed I; styles.css turns them on) and whether Barlow Condensed has tabular figures (the score keeps its `min-width: 2ch` right-aligned box either way). Source is Fontsource's packaging of the designers' releases, not the release zips DESIGN.md's planned rows named.

## Reviews

### 2026-11-14, art-director: first build of the play screen (branch m2/playable)

Reviewed from four screenshots at about 800x600 (after a kickoff, an incomplete intermediate pass, an outside run, the run in grayscale) plus packages/app/src/ui/field.ts, layout.ts, tokens.ts, styles.css and data/ui/templates.json. The screenshots look scaled down by about 0.77 (the 48 px top bar measures about 37 px), so pixel sizes are estimates. No goal-line screenshot was available: the goal-line spacing check below is computed from the templates at 1024x600 (9.26 px per yard, 14 px marks) and 1280x720 (11.5 px per yard, 16 px marks).

Intake status: every slot the build draws is REJECT at intake until it has a row in the table at the top (source file, license, AI use, date). That is paperwork, not drawing. The verdicts below are on the drawing.

| slot | verdict | note (DESIGN.md rule) |
|---|---|---|
| `field.surface`, `field.endzone.*`, `field.yardLine`, `field.yardNumber`, `field.hash`, `field.scrimmageLine`, `field.firstDownLine` | ACCEPT | Matches Field. Line of scrimmage and line to gain checked at OWN 27/37 and OWN 37/47, both on the right yard. Field sign-off still needs Joseph (Still open). |
| `field.goalPost` | not reviewed | Not in any screenshot. |
| `mark.offense`, `mark.defense` | REVISE | 1. Paths are drawn to the mark's center, so a line runs through every moved O and the O reads as a pin (Shapes: O is an empty circle; Do: keep O and X everywhere; grayscale check). End each path at the mark's edge. |
| `mark.number` | REVISE | 1. Numbers must show on every mark at the set and return at the whistle; only live play hides the unnamed ones (Spacing). The build shows only named players at the whistle, and none at all on the incomplete pass. 2. The carrier's number is drawn inside the ball-carrier ring; place it below the ring. 3. Add the whistle collision rule (Spacing). |
| `mark.ballCarrier` | ACCEPT | Reads in color and grayscale. |
| `ball`, `path.ball` | ACCEPT | |
| `path.offenseRoute` | REVISE | 1. The arrowhead is drawn at the mark's center, under the mark, so it never shows (Shapes: routes end in an arrowhead). Put the tip at the mark's edge. |
| `path.defenseRoute` | ACCEPT | Dashed pattern carries the side in grayscale. |
| `path.block` | REVISE | 1. Not built: linemen get routes with arrowheads instead of the perpendicular tick (Shapes). 2. On the run, OL move up 2 yd and DL down 3 yd, so every X ends behind the O he faced, which shows four beaten blocks on a 4-yard gain (Do not let animation show anything the engine did not decide). Linemen stop at contact. |
| templates `underCenter`, `heavy` | REVISE | QB at depth 1.5 sits 0.5 yd behind the center at depth 1: 4.6 px apart with 14 px marks, so they overlap at the snap (Spacing: marks never overlap at the snap). In `heavy` the QB is 10.4 px from each guard. Need about 2.2 yd of gap with the number moved right (mark + 6 px), so QB depth about 3.25. |
| templates `defense.goalLine` | REVISE | LBs at depth 3.5 are 2.5 yd (23 px at 1024x600, 29 px at 1280x720) behind DL at depth 1. Stacking needs mark + number + 6 px, about 32 to 34 px (Spacing). LB1 and LB3 also sit 1 yd off DL2 and DL4 and overlap their numbers. LBs to depth 4.5, S1 to 8. CBs and DL spacing (3 yd) pass. |
| `hud.scoreboard`, `hud.clock`, `hud.clockState`, `hud.timeouts`, `hud.possession` | ACCEPT | `hud.challenges` waits for challenges. |
| `hud.teamSwatch` | REVISE | Placeholder colors cycle by league index and gave a red and a green team in one game. Needs the team color approach below. |
| `hud.downDistance`, `hud.playMenu`, `hud.playMenu.selected`, `hud.playMenu.disabled` | ACCEPT | Largest text on screen, keys first, off rows give the reason in words. |
| `hud.resultLine` | REVISE | 1. "Pass incomplete." has no names (HUD: what happened, with names). The play's participants seem to be missing passer and target. 2. "kickoff, a return, returned by" is machine wording (Do: plain words). |
| `hud.whyLine` | REVISE | 1. "(x1.17)" is a multiplier in the headline (Do: plain words; the spec moves multipliers to the details view). 2. "D: details" wraps across two lines; keep it on one. |
| `hud.callsLine` | ACCEPT | Build order is result, calls, why; DESIGN.md Layout lists result, why, calls. Follow DESIGN.md. |
| `fx.turnover` / field labels ("Incomplete") | ACCEPT | |

Team color approach (proposed, needs Joseph): each fictional team gets one designed color in the team data (a schema change, so ask first). Rules: flat; relative luminance between about 0.17 and 0.26, so the swatch is 3:1 or better on both `color.panel` and `color.paper` even without its outline; never the blue or orange-brown hue family of `color.offense` and `color.defense`, so a swatch never reads as a side; checked by the same unit test as the palette. Swatches stay squares (pips and marks are circles).

Also open from this review: DESIGN.md says the M2 build adds a unit test that recomputes the colorblind table. It isn't in packages/ yet. It blocks field sign-off, not the first playtest.

### 2026-11-15, art-director: catch visuals (branch m2/catch-readable, commit 2405cc0)

Reviewed from the code and tokens (packages/app/src/ui/field.ts, tokens.ts, timeline.ts, packages/app/test/catch-readable.test.ts), the draft lines in DESIGN.md, and three before-change screenshots (routes, ball arrives, whistle). No after-screenshots exist, so sizes and timings are judged from the drawing parameters at 1280x720 (about 11.3 px per yard, 14 px marks). Intake paperwork: all four slots have a row in the 2026-11-15 table above (source, license, AI use). That passes.

The problem was real. In the "ball arrives" screenshot the old ball is a brown speck at the receiver that I can't find without knowing where to look.

| slot | verdict | note (DESIGN.md rule) |
|---|---|---|
| `ball` | REVISE | See the three changes below. |
| `path.ball` | ACCEPT | Round ink dots are the playbook convention for the ball's flight and read apart from solid offense routes, dashed defense paths and the dashed first-down line (Shapes: play-path lines). |
| `mark.ballCarrier` (during the play) | ACCEPT | One job: follow the man with the ball to the tackle. It starts only at the catch or handoff, and the leak tests cover every frame before the throw (Do not let animation show anything the engine did not decide). |
| `fx.catch` | REVISE | See the two changes below. The pulse itself is accepted as drawn. |

**`ball`: does a highlighter green fit?** No. The two-tone idea is right. The highlighter is the wrong half of it.

- It brings in a material the field doesn't use anywhere else. Every other field color is a pen on paper (Vision: ink X's and O's on a paper field; Palette: every color from the tokens, and none of them is fluorescent). Chartreuse on a small ellipse reads as a tennis ball or a game pickup, not as a mark on a coach's sheet.
- On paper the fill is 1.2:1, so at gameplay distance and in grayscale the ball is a small ink ring with a light middle: a hollow ellipse about 7.5 by 10 px. That is the same reading as a small O (Shapes: an O is an empty circle; Palette: a grayscale screenshot must still read). The ball is the one object that has to read apart from the O's.
- It sits near team swatch slot 5 (#8CC85A, light green). Swatches never touch the field, but one green should not mean "ball" on the field and "team" in the top bar (Do not use color alone to carry meaning).

Proposed tokens: the same two-tone build, inverted, using only existing hexes. **`ballFill` = #22272B (ink)** and **`ballEdge` = #F5F2E8 (paper)** as a 1.5 px keyline. That gives a solid ink football with a paper keyline, the way a printed playbook draws the ball. It is the only solid-filled ellipse on the field, so it reads apart from hollow O's, stroked X's and the 4 px goal-post dots in color and in grayscale. The ink fill carries the ball on paper. The paper keyline carries it where it crosses a mark, a route, the line of scrimmage or the carrier ring.

Contrast for the proposal (WCAG 2.x, DESIGN.md's Machado 2009 method; typical / deuteranopia / protanopia / tritanopia). I worked these out by hand. The ink-on-paper and keyline-on-mark figures recompute DESIGN.md's own tables:

- ballFill (ink) on paper: 13.5 / 13.6 / 13.3 / 13.4. On end zone: 11.4 typical (the end zone is a near-neutral cream, so the simulations stay far above 3:1; the test must confirm it).
- ballEdge (paper keyline) against offense: 6.46 / 6.96 / 5.77 / 5.78. Against defense: 5.41 / 4.79 / 6.71 / 5.44 (the colorblind table in DESIGN.md).
- ballEdge against ballFill: 13.5 / 13.6 / 13.3 / 13.4.
- Every figure is at least 3:1 under all four visions. The lowest is the keyline against defense under deuteranopia, 4.79.

Changes (at most three):

1. Set `COLOR.ballFill` to #22272B and `COLOR.ballEdge` to #F5F2E8, and keep `BALL` sizes as they are (6 by 8.5 px plus a 1.5 px keyline, up to 1.6 times in flight; it still fits inside a 14 px O). Change the contrast tests in catch-readable.test.ts to check what touches what: the keyline at least 3:1 against offense and defense, the fill at least 3:1 on paper and end zone, and the fill against the keyline, under all four visions. The pass line stays ink (`path.ball`), so give it its own reference to `COLOR.ink` rather than `ballEdge`. (Palette; Shapes, ball.)
2. Drop the 120 ms flight trail (`BALL.trailMs`, `BALL.trailPx`). The dotted pass line already runs up to the ball and shows its direction, so the trail repeats that job. With an ink ball it would also join the ball into a tadpole shape instead of a clean ellipse (Do: every detail has a job you can say in one sentence).
3. Retire `color.ball` (#7A4A1E) from tokens.ts and the DESIGN.md palette once 1 is in. Nothing draws it. (Palette: every color in the game comes from these tokens, so an unused token is noise in the source of truth.)

**`fx.catch`.** The pulse is right: a flat ink stroke that starts 5 px wider and 4 px thick and settles into the 2 px carrier ring over 400 ms. It reads as "this man has it now". It is a contracting stroke, not a burst or a glow (Banned looks: glows), and it ends as the existing ring, so it adds no new shape. 900 ms for "Caught" is right next to Standout's 0.8 s and is long enough to read at 1x. Keep both values.

Changes (at most three):

1. Move "Caught" off the receiver's path. The label is drawn about 8 to 30 px above the catch point, on an opaque paper box, after the marks. The offense always runs up, so the receiver runs through that box within about 200 to 450 ms of the catch, exactly while his pulse plays, and his O and ring are hidden behind it. Only the ball shows, floating on a label (Spacing: marks themselves are never hidden). Put "Caught" below the catch point (toward the line of scrimmage, the side he runs away from) at the same gap. If a mark would still sit under the box, move the label along the stack rule rather than covering the mark.
2. A stacked label keeps the slot it got when it appeared. With today's per-frame stacking, a catch in the end zone shows "Caught", then "Touchdown" stacked above it, and when "Caught" expires at 900 ms "Touchdown" drops 22 px. A label that moves while you read it breaks the beat (Motion: key moments hold for a short beat so they read at game speed).

Before this moves out of draft: after-screenshots at 1280x720 of a short completion, a deep completion, a catch in the end zone and an interception return, in color, grayscale and the three simulations, at 1x and 2x. The figures above are computed. The same rule as field sign-off applies: computed is necessary, not sufficient. Once the ball and `fx.catch` changes are in, the DESIGN.md lines marked "draft, pending art-director" for the ball, `path.ball`, `mark.ballCarrier` and `fx.catch` should be rewritten to the accepted values and the draft markers removed. That edit needs to say what changed and why.
