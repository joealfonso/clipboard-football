# DESIGN.md: Clipboard Football

Status: DRAFT. Revision "Stadium grass" (art-director, 2026-11-15, from Joseph's 2026-11-14 decision). The whole visual direction below is a draft until Joseph has looked at a rendered screenshot of it (normal, grayscale and the three colorblind simulations, see "Still open"). Still approved from 2026-11-12: the portrait field. Superseded: the paper field and "team colors as HUD swatches only" (see Decisions, 2026-11-14).

## Vision

Game-day football with a coach's eye: X's and O's in team colors on a striped green field under a navy and gold scoreboard, bold enough to feel like Sunday, clean enough to read in a glance, nerdy enough to argue over on Monday. Detailed to the point of a sim without being one: every mark is a real player you can name, and nothing on screen is there for show.

## Palette

Flat but bold. Every color in the game comes from these tokens or the team color table. No gradients anywhere, not even subtle ones: every fill is one flat color. The turf stripes are two flat shades, not a texture. Contrast ratios are WCAG 2.x, computed from the hex values.

| Token | Hex | Use |
|---|---|---|
| `color.turf` | #3C6A3C | Field surface, dark mowing stripe (the 5-yard bands starting at each goal line) |
| `color.turfStripe` | #4B7849 | Field surface, light mowing stripe (the bands in between) |
| `color.sideline` | #3C6A3C | The out-of-bounds margin outside each sideline, flat, no stripes. Same hex as `turf` today, its own token so a skin can change it |
| `color.line` | #F5F7F2 | All white field paint: sidelines, end lines, goal lines, yard lines, yard numbers, goal posts, end zone names, ball path, ball outline, ball-carrier ring, mark and path outline for dark-tier teams, mark label text |
| `color.hash` | #D5E0D2 | Hash marks only (not text) |
| `color.outlineDark` | #0A0D0B | Line of scrimmage, mark and path outline for light-tier teams, the stroke around every mark label and on-field text label, outline of signal markers |
| `color.ball` | #7A4A1E | Ball fill (always with a `color.line` outline on grass) |
| `color.panel` | #0F1E3D | Navy: top bar (scoreboard), the side column and every menu overlay (opaque), on-field score and turnover label boxes, the canvas outside the field column |
| `color.panelRaise` | #1B3260 | Dividers and bar tracks on panel. Decorative or paired with a printed value, never the only cue |
| `color.gold` | #FFCB3D | Accent: highlighted menu row fill, the 2 px rule under the scoreboard. Never on the field (on the field gold is `color.signal` only) |
| `color.chalk` | #F5F2E8 | Strong text on panel, focus ring on panel |
| `color.chalkSoft` | #A9B3B8 | Soft text on panel, off menu rows and their reasons, key chip outline, swatch outline, bar fill on panel |
| `color.signal` | #FFCB3D | Key state: possession dot, clock under 2:00, first-down line, flag and challenge markers. Same hex as `gold`, kept as its own token for its role |
| `color.paper` | #F5F2E8 | Light surfaces off the field: player card body, play-card tiles |
| `color.paperShade` | #E6E0CF | Focused play-card label strip, off play-card tile, play-card zones and bands, rating bar track |
| `color.ink` | #22272B | Text on any light surface (paper, gold row, light-tier team color), play-card diagrams, player card border |
| `color.inkSoft` | #4F565B | Secondary text on light surfaces (notes on the highlighted row, off play-card labels, card details), rating bar fill. Darkened from #5C6368 so it passes on gold |

Retired: `color.offense` (#005A96) and `color.defense` (#A84300). Marks, paths and labels take team colors now, and shape is the side cue (see Shapes).

### Team colors

Each team slot has a fill, an outline and an end zone color. Slots are by league index mod 8, in `packages/app/src/ui/tokens.ts` (`SWATCHES` holds the fills; add parallel `TEAM_OUTLINE` and `TEAM_END_ZONE` arrays). No schema change. The fill names fit the slot 0 to 7 teams in data/teams/names.json; teams 8 to 31 reuse their slot (see Still open).

Two tiers. Dark-tier fills take a `color.line` (white) outline, light-tier fills a `color.outlineDark` outline. Text on a team fill (player card header) uses the slot's outline color.

| Slot | Team it was picked for | Fill | Family | Tier | Outline | End zone | Fill L | Fill vs outline | Fill vs turf (light / dark stripe) | Swatch on panel | White name or white outline on end zone | Dark outline on end zone |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | Harborview Lanterns (lantern flame) | #F29A2E | orange | light | outlineDark | #B85A1E | 0.422 | 8.78 | 2.31 / 2.84 | 7.41 | 4.31 | 4.20 |
| 1 | Red Mesa Comets | #C62F2F | red | dark | line | #CC4A3C | 0.142 | 5.06 | 1.06 / 1.16 | 3.02 | 4.22 | 4.29 |
| 2 | Cobalt Bay Herons | #3263D2 | blue | dark | line | #3263D2 | 0.143 | 5.06 | 1.06 / 1.16 | 3.02 | 5.06 | 3.58 |
| 3 | Saltmarsh Otters (wet silver) | #C3CCD3 | neutral | light | outlineDark | #5E6B78 | 0.595 | 11.99 | 3.16 / 3.89 | 10.13 | 5.06 | 3.58 |
| 4 | Iron Hollow Smelters (black iron) | #1D1E22 | neutral | dark | line | #62666C | 0.013 | 15.44 | 3.24 / 2.63 | 1.01 | 5.35 | 3.38 |
| 5 | Northgate Sentinels (royal purple) | #7A4EBA | purple | dark | line | #7A4EBA | 0.131 | 5.37 | 1.13 / 1.09 | 2.85 | 5.37 | 3.37 |
| 6 | Lake Verity Loons (dusk lilac) | #B99BE8 | purple | light | outlineDark | #7656B0 | 0.396 | 8.29 | 2.18 / 2.69 | 7.00 | 5.22 | 3.47 |
| 7 | Brightwater Kingfishers (kingfisher blue) | #45A8E6 | blue | light | outlineDark | #1F6FA8 | 0.350 | 7.44 | 1.96 / 2.41 | 6.28 | 5.00 | 3.62 |

How a mark reads on grass: the team fill stroke sits on a wider outline stroke, so the outline is what carries the mark against turf and the fill is what carries the team.

- Outline vs turf, every team: `line` (white) 4.77 on the light stripe, 5.87 on the dark. `outlineDark` 3.80 on the light stripe, 3.09 on the dark. Both at least 3:1, so every mark passes the 3:1 non-text rule through its outline.
- Fill vs outline: 5.06 to 15.44, all at least 3:1, so the team color reads as its own band inside the outline.
- Fill vs turf is shown for information only. Red, cobalt and purple sit close to the turf's lightness on purpose (dark tier), which is why the outline is mandatory, never optional.
- End zones: every end zone color is held to luminance 0.13 to 0.19 (0.131, purple, to 0.181, red), inside the band where both outlines pass 3:1 (dark outline lowest 3.37, purple; white outline lowest 4.22, red) and white end zone names pass the 3:1 large-text rule (lowest 4.22). Marks of both teams can stand in either end zone, so both outline columns count.
- Swatch on panel: black (1.01) and purple (2.85) fall under 3:1 on navy. The swatch keeps its 1 px `color.chalkSoft` outline (7.72 on panel), which carries its shape, and the team name is always beside it.

Matchup rule (unchanged in code): a matchup never pairs two slots from the same family or with a fill luminance ratio under 1.4 (`SWATCH_MIN_RATIO`, `matchupSwatches`). With these fills, dark-tier against dark-tier passes only when one side is black, and light against light only for silver against lilac (1.45) or azure (1.61), so most games pair a white-outlined team with a dark-outlined team, which also reads apart in grayscale. `matchupSwatches` must resolve the field colors, not only the swatches: the marks, paths and end zones of a game use the two slots it returns. There is no green family, because a green team would vanish on grass.

Contrast checks (text needs 4.5:1, large text and non-text marks and lines need 3:1):

- Field paint: `line` on turf 4.77 (light stripe) and 5.87 (dark), so yard numbers pass even as normal text. `hash` on turf 3.78 and 4.65. Stripe against stripe 1.23 (widened from 1.12 on 2026-11-15 so the mowing bands read at a glance; decorative, the yard lines carry the count). 1.23 is the widest pair of clearly green shades that keeps every bar on this page in all three simulations: the light stripe is capped by `signal` under protanopia (3.00), the dark stripe by `outlineDark` under deuteranopia (3.00).
- `outlineDark` (line of scrimmage) on turf 3.80 and 3.09. `signal` (first-down line) on turf 3.40 and 4.18.
- Mark labels: `line` text on turf 4.77 and 5.87 before its stroke; against its own `outlineDark` stroke 18.1. On an end zone the stroke carries the label (white on the red end zone is 4.22 on its own).
- Ball: `ball` fill against its `line` outline 6.89; the outline on turf as above.
- On-field label box (`panel`) on turf 3.21 and 2.61: the box edge is not a cue, the `chalk` text in it is (14.72).
- Panel: `chalk` on panel 14.72, `chalkSoft` on panel 7.72, `signal`/`gold` on panel 10.89. `chalk` on panelRaise 11.21, `chalkSoft` on panelRaise 5.88 (bar fill against track).
- panelRaise on panel 1.31: FAILS 3:1, so panelRaise is decorative only (dividers) and never the only separation.
- Highlighted menu row: gold fill against panel 10.89, `ink` on gold 9.95, `inkSoft` on gold 4.93.
- Light surfaces: `ink` on paper 13.46, `inkSoft` on paper 6.66, `inkSoft` on paperShade 5.66 (off play-card label), `ink` against signal 9.95, paper against panel 14.72.
- Team header text (player card): white on dark-tier fills 5.06 to 15.44; `outlineDark` on light-tier fills 7.44 to 11.99.

All figures in this revision were computed by hand on 2026-11-15 (no script runtime was available in the art-director session), with the formula below, and may be off by a few hundredths. The usability-pass contrast test (docs/specs/m2-usability-pass.md, AC 1) and the colorblind test must recompute every figure here in code before Joseph's screenshot review. Where a figure is within 0.1 of its bar (first-down line under protanopia, silver against lilac), the test decides: if code says it fails, the fallback is in the row's rule.

### Colorblind simulation (redone 2026-11-15)

Method:

1. Convert each sRGB hex to linear RGB: c = v/255, then c/12.92 if c <= 0.04045, else ((c + 0.055)/1.055)^2.4.
2. Multiply by the Machado, Oliveira and Fernandes (2009) matrix at severity 1.0 for protanopia, deuteranopia and tritanopia. Clamp to 0..1.
3. Relative luminance L = 0.2126 R + 0.7152 G + 0.0722 B (linear). Contrast = (L1 + 0.05)/(L2 + 0.05).
4. Back to sRGB for the hex: 12.92 c if c <= 0.0031308, else 1.055 c^(1/2.4) - 0.055.

The hand figures below fold steps 2 and 3 into one weight row per simulation (protanopia 0.1140 R + 0.7827 G + 0.1034 B, deuteranopia 0.2776 R + 0.6670 G + 0.0554 B, tritanopia 0.2112 R + 0.6993 G + 0.0895 B, linear). That skips the clamp in step 2, which can move a saturated color slightly. The code test does the full method.

The outlines are gray, so they barely move under simulation; the turf does.

| Vision | Turf L (light / dark) | White outline on turf | Dark outline on turf | Signal (first down) on turf | Lowest fill vs outline | Lowest allowed matchup |
|---|---|---|---|---|---|---|
| Typical | 0.154 / 0.116 | 4.77 / 5.87 | 3.80 / 3.09 | 3.40 / 4.18 | 5.06 (red, cobalt) | silver vs lilac 1.45 |
| Protanopia | 0.162 / 0.123 | 4.60 / 5.64 | 3.94 / 3.21 | 3.00 / 3.69 | 4.47 (cobalt) | silver vs lilac 1.46 |
| Deuteranopia | 0.149 / 0.111 | 4.90 / 6.04 | 3.70 / 3.00 | 3.67 / 4.52 | 4.28 (red) | silver vs lilac 1.43 |
| Tritanopia | 0.152 / 0.114 | 4.81 / 5.92 | 3.76 / 3.06 | 3.17 / 3.89 | 4.43 | silver vs lilac 1.42 |

End zones under simulation: every end zone stays at luminance 0.12 to 0.22 (lowest 0.127, red under protanopia; highest 0.216, red under deuteranopia), so the dark outline stays at 3.29 or better (red end zone, protanopia) and white end zone names at 3.66 or better (large text, 3:1 bar). The red and orange end zone hexes were lifted from the team fills for exactly this: at the team fill, protanopia pushed them under 3:1 for the dark outline.

Team against team: in every allowed matchup the two fills stay at least 1.42 apart under all three simulations, and cross-tier matchups at least 1.63 (azure against red, deuteranopia). Red against orange, the pair red-green deficiency confuses by hue, is 2.22 or more apart in lightness in every simulation (lowest 2.223, tritanopia).

Result: PASS by hand for the field. White labels stay above 4.5:1 on turf in all three simulations (lowest 4.60, protanopia, light stripe), so ratings and jersey numbers stay readable. The two tightest figures are the first-down line on the light stripe under protanopia (3.00) and the dark outline on the dark stripe under deuteranopia (3.00), both from the wider stripes; the code test passes both. If the stripes or `signal` ever move and the first-down line drops under 3.0, add a 1 px `color.outlineDark` casing each side of it. Shape still carries the side and the outline still carries the mark, so a team pair that loses its hue under simulation still reads.

## Field

The field runs up and down the screen. The team with the ball always attacks up. On a change of possession the view flips, so the team with the ball is always the O's, always moving up.

- Surface: mowing stripes in 5-yard bands, goal line to goal line, alternating `color.turf` and `color.turfStripe`, starting with `turf` at each goal line (so the 50 sits between matching bands). Bands are fixed to the field and pan with it. Two flat shades, hard edges on the yard lines. Job: the bands make 5-yard chunks readable at a glance at game speed. The playing field is 53.3 yards wide and 120 yards long including end zones, drawn to scale, with a 1-yard `color.sideline` margin outside each sideline (layout.ts: the field column is the field's width plus 2 yards) so out-of-bounds plays have room to end.
- Boundary: sidelines and end lines in `color.line`, 3 px.
- Yard lines: horizontal `color.line` strokes, 1 px, every 5 yards, sideline to sideline. Goal lines in `color.line`, 3 px.
- Yard numbers: every 10 yards (10 to 50 to 10), in `font.display`, weight 700, `color.line`, at least 24 px tall at 100%. Upright for the viewer, not turned sideways as on a real field, so they read without tilting your head. One number near each sideline, inset 4 yards, centered on its yard line, with the line broken behind the digits: skip the line segment, do not paint a box (a box would cut across two stripes). No arrows.
- Hash marks: short horizontal `color.hash` ticks, 1 yard wide, at every yard between the 5-yard lines, in two columns at the NFL hash positions (70 ft 9 in from each sideline). Job: count single yards of gain at a glance.
- End zones: top and bottom, 10 yards deep, flat in the end zone color (`team.<id>.endZone`) of the team whose name it holds. The defending team's name in the end zone in `color.line`, `font.display`, weight 700, block caps, at least 28 px so it is large text, horizontal and upright (the portrait field gives it room). No logos, no stripes, no outline on the letters.
- Goal posts (`field.goalPost`): on each end line, seen from above. A 2 px `color.line` crossbar 18 ft 6 in wide centered on the end line, with a filled `color.line` dot of 4 px radius (8 px across) at each end for the uprights. Job: the target for every kick arc.
- Line of scrimmage: solid `color.outlineDark`, 3 px, horizontal. First-down line: dashed `color.signal`, 3 px (dash 8, gap 6). They differ in color, dash and lightness, so they read apart in grayscale.
- Ball spot: the ball sits on the center line of the field unless the PlayResult gives a side. Never imply a hash the engine didn't decide.
- Pre-snap preview art (coverage zones and depth bands): bands and zones filled flat `color.line` at 12% opacity, zone edges dashed in the defense team's fill with its outline, all at the faint route opacity. Tethers in the defense team's fill, the generic offense circle in the offense team's fill, both outlined. Job: show the coverage shell before the snap; the full-strength paths after the snap are what the player reads.
- No grass blades, noise, photo texture, logos at midfield, crowds or stadium around the field.

### Camera

- The full width, sideline to sideline plus margins, is always visible. The camera pans only up and down.
- Scale is set by the window height: at least 60 yards of field length show. At 1280x720 that is about 11.3 px per yard, and the field column is about 630 px wide.
- The line of scrimmage sits about 65% of the way down the field view, so about 40 yards ahead of the ball and 20 behind are visible at the snap.
- It pans only when the ball would leave the view. With reduced motion it cuts.

## Shapes

Shape is the side cue: O is offense, X is defense, every screen, both teams. Color is the team cue: each mark takes its team's fill. Color never says the side on its own.

- O (offense): circle, 14 px diameter at 100% (minimum 12 px on small windows), no fill. Drawn as two strokes on the same path: first the team outline color at 5 px, then the team fill at 2 px on top, so 1.5 px of outline shows each side. Marks are sized in pixels, not yards, so they stay legible on every window. The outline makes the drawn mark 17 px wide.
- X (defense): two crossed strokes, same size, same two-stroke outline as the O.
- Ball: small filled ellipse in `color.ball`, 7 by 5 px, long axis pointing up the field, with a 1.5 px `color.line` outline. No laces, no stitching.
- Mark label (`mark.number`, `mark.label`): every mark carries one label. Job: tie the mark to the name in the result line and the player card. `font.mono`, 12 px at 100%, weight 600, `color.line` fill with a 3 px `color.outlineDark` stroke drawn first (round joins). Not in team color: team color text fails on grass. It sits on the side of the mark away from the line of scrimmage: under an O, above an X. 2 px gap from the mark's outline (from the ring's outer edge when the mark is ringed), so the label's stroke never touches the outline. One exception: with the mark label setting on "all" and marks 20 px or wider (large windows, where the mark has room for two digits), the label is drawn centered inside the mark instead, in the same style.
- Mark label setting: one label only, the player's overall rating by default; the "Mark label shows" setting switches it to the jersey number (Joseph, 2026-11-14). Never both, never a label over a path. The player card keeps the jersey number in its header, so a mark still ties to the name in the result line.
- Ball-carrier ring (`mark.ballCarrier`): a 2 px `color.line` ring, 6 px outside the mark's outline.
- Play-path lines: every path uses its team's fill at 2 px over its team's outline color at 5 px, like the marks. Offense routes solid with an arrowhead. Defense paths dashed (6, 4), the outline dashed to match. Blocks end in a short perpendicular tick, same two strokes. The ball path is a dotted `color.line` line, 2 px (dot 2, gap 5), drawn above routes. Solid, dashed and dotted keep the three apart in grayscale.

### Spacing (settles mark size against lineman spacing)

The line is drawn as a playbook diagram, not to yard scale. Marks never overlap at the snap, outlines included.

- Center to center along the line: at least the wider of the mark and its label (two digits are about 15 px at 12 px mono, plus the label stroke) plus a 4 px gap. At 100% that is 19 px, about 1.7 yards at 1280x720, which leaves 2 px of turf between two 17 px outlined marks. Recheck at gameplay speed (Still open).
- Templates in `data/ui/` place players in yards. When the line comes out tighter than the minimum, the renderer spreads it evenly out from the center. Depths (yards off the ball) are never changed, because they are what the player reads.
- Stacked players (backfield, safeties): at least mark + label + 6 px apart up and down. If a template can't fit that, the label moves to the right of the mark.
- During the live play, only the labels of players the PlayResult names (passer, target, carrier, tackler, sacker, interceptor, recoverer, kicker, returner, fouling player) stay drawn. The rest return at the whistle. When two labels would collide at the whistle, the named player's label is drawn and the other is hidden. Marks themselves are never hidden.
- With the text-size setting above 100%, labels scale with it and the spacing rule above widens the line to match.

## Shading

Flat but bold. No gradients (none anywhere, not even subtle ones), no drop shadows, no glows, no lighting, no textures. Two things are allowed that the paper look did not need: the two flat turf stripe shades, and outlines (the stroke drawn under a mark, path or label so it lifts off grass). An outline hugs its shape at a fixed width; it is not a blur and not offset like a shadow. Depth comes from layer order (turf, field paint, preview art, paths, marks, labels, ball, markers). The DOM column and top bar sit beside the field, never over it.

## Typography

- UI, the result line and the why line: Atkinson Hyperlegible, SIL Open Font License 1.1.
- Clock, down and distance, mark labels and the player card's numbers: IBM Plex Mono, SIL Open Font License 1.1.
- Display (`font.display`, proposed 2026-11-15): Barlow Condensed, 600 and 700, SIL Open Font License 1.1 (to verify from the shipped license file at intake). Used only for score digits, team abbreviations and names in the top bar, end zone names, yard numbers and on-field score and turnover text. Job: the block-caps scoreboard and painted-field lettering Joseph asked for, in a narrow face so names fit. Use tabular figures for score digits if the font has them; if it does not, give each score a fixed-width box so the top bar doesn't shift when a score changes.
- Three families maximum (amended from two, 2026-11-15): UI, mono, display, each with the jobs above and no others. Sentence case for UI text; block caps only in `font.display`. No handwriting or marker fonts.
- Verify each font's license file at intake and log it in docs/ASSETS.md.

## Layout (laptop landscape window, 1280x720 reference)

```
+-----------------------------------------------------------------+
| Top bar, full width, color.panel (navy), gold rule underneath   |
+---------------------------+-------------------------------------+
| Field column              | Play report (fixed height)          |
| portrait field, turf      |   result line, why line,            |
| about 630 px wide         |   calls line, event lines           |
| 60+ yards of length       +-------------------------------------+
| offense attacks up        | Call panel                          |
|                           |   header: down and distance         |
|                           |   "You're on offense / defense"     |
|                           |   menu rows (at most 7)             |
|                           |   status line                       |
+---------------------------+-------------------------------------+
```

- Field column on the left, side column on the right. The side column takes the width the field doesn't need (at least 400 px, at most 560 px). Extra width on bigger windows goes to the field until 60 yards are shown, then to even margins.
- Side column order is the reading order after a play: what happened, why, then the next call. The play report block has a fixed height so the menu rows never move (muscle memory for number keys). At 200% text size the side column scrolls before it truncates.
- Nothing covers the field. The line of scrimmage and the ball are never under the HUD, because the HUD is never over the field.

## HUD

- Top bar (`hud.scoreboard`): `color.panel` navy, with a 2 px `color.gold` rule along its bottom edge. Job of the rule: the canvas beside the field is navy too, so the rule marks where the scoreboard ends. Left to right: away team swatch, abbreviation in `font.display` 700 caps 20 px `color.chalk`, score in `font.display` 700 32 px `color.chalk`, timeout pips, challenge pips; then home, the same; possession as a `color.signal` dot plus the word "ball"; quarter, game clock in `font.mono` and the clock state in words ("running" or "stopped"); tempo when not Normal ("Hurry-up", "Run the clock"). Score digits are the largest text in the top bar.
- Timeout pips are small filled circles, challenge pips small filled squares, both `color.chalk` (used) or `color.chalkSoft` outline (spent), so the two read apart in grayscale. Each pip group also has a text count for screen readers.
- No play clock. The game is turn-based, so the play-clock run-off shows as the game clock counting down in the pre-snap beat.
- Under 2:00 the clock turns `color.signal` and also shows the text "2:00".
- Team swatch (`hud.teamSwatch`): a 14 px square of the team fill with a 1 px `color.chalkSoft` outline (so black and purple still read on navy), right before the team name or abbreviation. Used in the top bar, box score headers and the pregame matchup. The name is always there, so the swatch is never the only team cue. Swatches stay squares (pips and O marks are circles).
- Call panel header (`hud.downDistance`): "3rd & 4 at OPP 38" in `font.mono`, 24 px at 100%, `color.chalk`, the largest text in the side column while calling. "You're on offense" or "You're on defense" under it in `font.ui`, `color.chalkSoft`.
- Play menu (`hud.playMenu`): navy panel, at most seven rows, each with its key ("1 Inside run"), `color.chalk` text. Number keys first, mouse second. Selected or hovered row (`hud.playMenu.selected`): flat `color.gold` fill, `color.ink` text, notes in `color.inkSoft`, key chip outline `color.ink`; a 2 px `color.chalk` focus ring outside the row when focused by keyboard.
- Off rows (`hud.playMenu.disabled`): `color.chalkSoft` text plus the reason in words, "3 Kick (4th down or last 2:00 only)". Never opacity alone.
- Result line (`hud.resultLine`): `font.ui`, 20 px, `color.chalk` on panel. What happened, with names.
- Why line (`hud.whyLine`): `font.ui`, 18 px, `color.chalk`. Only factors the engine used. Stays until the next snap.
- Calls line (`hud.callsLine`): `font.ui`, 16 px, `color.chalkSoft`. "You: Shotgun, Short pass. They: Nickel Cover 1 Blitz."
- Play cards in the menus: `color.paper` tiles, diagrams in `color.ink` for both sides (O and X carry the side, defense paths dashed), zones and bands in `color.paperShade` with dashed `color.inkSoft` edges. Job: a printed playbook card, the same for every team. No team or side colors on cards.

## Player card

- `card.panel`: header band in the player's team fill with name, jersey number (`font.mono`) and position in the slot's outline color (white on dark tier, `color.outlineDark` on light tier). Body in `color.paper` with `color.ink` text, 1 px `color.ink` border.
- `card.ratingBar`: flat bar, `color.inkSoft` fill on a `color.paperShade` track, with the number beside it in `font.mono`. The bar never carries the value alone. Bars never use team colors, because team color means team.

## Motion (play animation)

- The animation reads the PlayResult. It never decides anything.
- Pre-snap: marks set, routes drawn faint (40% opacity, outline included) for under a second, then the snap.
- During the play, marks move along straight segments with easing only at start and stop. No squash, no bounce, no camera shake.
- The ball is always visible and always on top of marks and labels.
- Default play length on screen: target 2 to 4 seconds. Speed toggle on S (1x, 2x, skip), live during the animation. Space skips to the end.
- Key moments (catch, tackle, turnover, score) hold for a short beat so they read at game speed.
- Flag (`fx.flag`): a 12 px `color.signal` square with a 2 px `color.outlineDark` outline at the foul spot (signal on turf 3.40, outline on turf 3.09), plus the text "Flag" in `font.ui` 14 px, `color.line` with a 3 px `color.outlineDark` stroke. Not a full-screen effect, not a cloth.
- Challenge (`fx.challenge`): the same marker shape at the spot in doubt, plus the text "Challenge", same text style.
- Standout (`fx.standout`): the ball-carrier ring plus the text "Standout" by the mark, same text style, held 0.8 s. No glow, no burst.
- Score and turnover (`fx.score`, `fx.turnover`): text on the field ("Touchdown", "Interception") in `font.display` 700, 18 px or more, `color.chalk` in a flat `color.panel` box. A turnover always shows text as well as the change of marks.
- Huddle label (`field.huddleLabel`): "Huddle" in `font.ui` 14 px, `color.line` with a 3 px `color.outlineDark` stroke.
- After the whistle the paths stay drawn until the next snap, so the player can read what happened.
- Reduced-motion setting: skip to the final frame with paths drawn.

## Art slots for future skins

Code draws through these named slots. A skin replaces a slot's drawing or values, never the game logic. Slot ids are stable once approved.

- `field.surface`, `field.turfStripe` (new 2026-11-15), `field.sideline` (new 2026-11-15), `field.endzone.home`, `field.endzone.away`, `field.yardLine`, `field.yardNumber`, `field.hash`, `field.goalPost`, `field.scrimmageLine`, `field.firstDownLine`, `field.huddleLabel` (proposed 2026-11-14, usability pass U6)
- `mark.offense`, `mark.defense`, `mark.number`, `mark.label`, `mark.ballCarrier`, `ball`
- `path.offenseRoute`, `path.defenseRoute`, `path.block`, `path.ball`
- `hud.scoreboard`, `hud.teamSwatch`, `hud.downDistance`, `hud.clock`, `hud.clockState`, `hud.tempo`, `hud.timeouts`, `hud.challenges`, `hud.possession`, `hud.playMenu`, `hud.playMenu.selected`, `hud.playMenu.disabled`, `hud.resultLine`, `hud.whyLine`, `hud.callsLine`
- `card.panel`, `card.ratingBar`
- `fx.flag`, `fx.challenge`, `fx.standout`, `fx.score`, `fx.turnover`
- `team.<id>.name`, `team.<id>.abbrev`, `team.<id>.color` (fill: marks, paths, swatch, card header), `team.<id>.outline` (new 2026-11-15), `team.<id>.endZone` (new 2026-11-15)
- `font.ui`, `font.mono`, `font.display` (new 2026-11-15)

## Do

- Big calm field, few focused details. Every detail has a job you can say in one sentence.
- Keep offense O and defense X everywhere, including menus and play diagrams. Shape says the side, color says the team.
- Outline everything drawn on grass: marks, paths, labels, the ball, markers.
- Give every mark a real player: a label that leads to a name, a name that leads to a card.
- Test every screen at gameplay distance and gameplay speed, in grayscale and the three simulations too.
- Use plain words: "Inside run", not jargon the player has to look up.

## Do not

- Do not add decoration with no job (crowds, stadium, lights, grass blades or noise, logos on the field, midfield art).
- Do not use color alone to carry meaning. Team color is never the side cue.
- Do not draw a mark, path or label on grass without its outline, or team-color text on grass.
- Do not use gold on the field except as `color.signal` (first-down line, flag and challenge markers).
- Do not put more than seven choices on a screen.
- Do not let animation show anything the engine did not decide.
- Do not put HUD or menus over the field.

## Banned looks

Any of these is a reject:

- Anything that copies NFL Challenge (XOR, 1985) or any other game, or a real broadcast's graphics package: its screens, layout, names, fonts or art.
- Real NFL team names, logos, marks, uniforms, or player likenesses. Fictional teams only.
- Glossy score bugs, lens flares, 3D chrome or extruded text, animated swooshes or wipes.
- Gradients of any strength, drop shadows, bevels, glows, photo textures, grass texture beyond the two flat stripes, fake paper grain.
- Handwriting or "marker" fonts, sketchy wobble lines.
- Generic AI art tells: gibberish text, melted shapes, extra limbs, inconsistent stroke weights.
- Rendered players or helmets in place of X's and O's in the base game.

## Asset intake checklist

An asset enters the build only when every box is checked:

1. It fills a named slot from the list above.
2. It uses only palette tokens and team colors, or a skin's declared tokens.
3. It reads at gameplay distance and speed, next to the reference X and O, on both turf stripes and in an end zone, in grayscale and the three simulations.
4. It breaks no banned look.
5. docs/ASSETS.md has a row for it: source, license, AI use (none, or tool and how it was used), date, notes.
6. The license allows shipping in a public build. Fonts include their license file.
7. No real team, league or player names or marks, and no text that is not real words.
8. art-director has marked it ACCEPT.

## Decisions

### 2026-11-14, Joseph (supersedes his 2026-11-12 decisions 1 and 2)

Joseph looked at the running game and said the style should match what is expected of a football game, the colors needed rework, and it was too plain. He chose:

1. Field: "Stadium grass". Deep green turf with alternating mowing stripes every 5 yards, white yard lines and numbers, end zones painted in team colors with the team name in white block caps, a navy scoreboard-style top bar with gold accents and big score digits, dark navy menu panels with a gold highlighted row, outlined O's and X's. Replaces the paper field.
2. Marks take team colors (home vs away) instead of fixed offense blue and defense orange. Shape (O offense, X defense) stays the side cue. Replaces "team colors as HUD swatches only".

### 2026-11-15, art-director, building decision 1 and 2 into this file

- Rules removed or reversed because of Joseph's decision: paper field surface; flat-only shading with no texture (now flat plus two turf stripes and outlines); "no grass texture" in Do not (now no grass blades, noise or photo); "no team colors on marks, paths, the field or end zones"; the TV broadcast ban as a whole (now only its named parts: glossy score bugs, lens flares, 3D chrome, swooshes); offense and defense colors on play cards and rating bars.
- Gradients: banned everywhere, including subtle ones. Why: flat-but-bold keeps every contrast figure exact and keeps the look ours rather than a TV package.
- Outlines: every mark, path, label and the ball gets one. Why: team fills sit near the turf's lightness, so the outline carries the 3:1 rule and the fill carries the team.
- Mark labels move from side color to white with a dark stroke. Why: team-color text fails on grass for most teams.
- End zone colors are their own per-slot hex, held to one luminance band. Why: so both outline colors and white names pass in every end zone, including under protanopia.
- Line of scrimmage near-black, first-down line gold dashed. Why: they must not read as white field paint, and gold is the signal color.
- Play cards go to ink on paper for both sides. Why: with team colors on the field, side colors on cards would make color mean two things.
- Typography: three families, adding Barlow Condensed for display only. Why: block-caps score digits and end zone names need a narrow display face; Atkinson and Plex don't do that job.
- `inkSoft` darkened to #4F565B, `signal` brightened to #FFCB3D, `panel` and `panelRaise` moved to navy. Why: gold rows and grass need the contrast (see Palette).

### 2026-11-12, Joseph

1. Field: paper, cream and ink. SUPERSEDED 2026-11-14 by "Stadium grass".
2. Team colors: a small swatch beside team names only. SUPERSEDED 2026-11-14: marks take team colors, shape is the side cue.
3. Orientation: portrait field, the team with the ball attacks up. Why: a play reads like a playbook page, one direction, every time. This replaces the spec's "attacks to the right". Still holds.

### 2026-11-12, art-director, resolving the six conflicts from docs/specs/m2-playable-game-design.md

1. Play clock: dropped from the HUD, slot `hud.playClock` removed. Why: nothing is timed while the player decides, so a play clock would show a number that never matters. The run-off shows on the game clock instead.
2. Speed toggle: S, live during the animation. Why: number keys are menu rows, and the spec ignores number keys during animation so no call is buffered.
3. Menus: in the right-hand side column. Why: with a portrait field, width beside the field is free and height is the field's, so a bottom panel would cost yards of view.
4. Down and distance: in the call panel header, 24 px mono. Why: the eye is on the menu while calling, and it is the one fact every call depends on.
5. Mark size against lineman spacing: marks in pixels (14 px), line spacing as a diagram rule (19 px center to center at 100%), depths kept to template yards. Why: one-third of a 5-yard gap made marks wider than the line, and jersey numbers need room. A playbook diagram is not to scale across the line either.
6. Missing slots: added `field.goalPost`, `card.ratingBar`, `card.panel`, `fx.standout`, `fx.challenge`, `hud.challenges`, `hud.clockState`, `hud.tempo`, `hud.playMenu.disabled`, `hud.resultLine`, `hud.callsLine`. I also added `mark.number` (jersey numbers, Joseph's request) and `hud.teamSwatch`. All logged as planned in docs/ASSETS.md.

### 2026-11-12, art-director, other changes in that revision

- Result, why and calls lines move from under the field to the top of the side column. Why: under a portrait field they would cost field length. The spec still says "under the field" and needs to follow.
- Yard numbers set at 24 px or more. Still holds; on grass they also pass as normal text.
- Flag and challenge markers get a dark outline. Still holds, now `color.outlineDark` on grass.
- Mark labels: one per mark, the overall rating by default, the jersey number as a setting (Joseph, 2026-11-14).
- Banned looks: the copy rule now covers any other game, not only NFL Challenge.

## Still open

- Joseph's look at a rendered screenshot of the Stadium grass field (normal, grayscale, and the three simulations), with a goal-line play in a red end zone and an orange-against-red matchup, before this revision leaves DRAFT. The computed pass is necessary, not sufficient.
- Code check of every hand-computed figure here (contrast test and colorblind test). Watch the tight ones: first-down line under protanopia (3.00), dark outline on the dark stripe under deuteranopia (3.00), red end zone with a dark outline (3.29 under protanopia), silver against lilac (1.42 under tritanopia).
- Eight color slots for 32 teams: teams 8 to 31 reuse a slot by index mod 8, so some colors don't fit their names (Copper Flats gets silver, Cinder Hill purple). One color per team needs either 32 entries in tokens.ts (art-director picks them, no schema change) or a color field in data/teams/names.json (a schema change, needs Joseph's go-ahead).
- Barlow Condensed intake: fetch the release, verify the OFL file, log it in docs/ASSETS.md, check tabular figures.
- Layout: the built app (commit fdcffc7) draws the field full screen with overlay menus; this file still says side column and nothing over the field. Not changed in this revision; needs Joseph or the designer to settle which one is the rule.
- Jersey numbers on marks need jersey numbers in the player data. That is a schema change, which needs Joseph's go-ahead.
- The 19 px line spacing and 14 px marks (17 px with outline) are a first guess. Check them at gameplay speed with a 5-man line and a goal-line formation.
