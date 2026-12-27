# ASSETS.md

Every asset in the build has a row here. A missing row is a reject. See the asset intake checklist in DESIGN.md.

AI use: write "none", or name the tool and say what it did.

| asset | source | license | AI use | date | notes |
|---|---|---|---|---|---|
| `hud.sideGlyph` | Designed in-repo (DESIGN.md Marks, "Under the Lights"): the field's disc and X drawn as inline SVG by `sideGlyphSvg` in `packages/app/src/ui/marks.ts`, same geometry as `drawMark` in field.ts, team colors from tokens.ts. No image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the drawing code from DESIGN.md; no generated image | 2026-11-27 | 24 px in the situation line, 14 px before each call in the calls line and the play rail. No shadow, no label. Waits on art-director ACCEPT (intake checklist 8). |
| `scrub.button` glyph | Designed in-repo (DESIGN.md Layout, scrub bar): the play and pause glyphs drawn as inline SVG in `packages/app/src/ui/scrubbar.ts`, `chalk` (off: `chalkSoft`) from tokens.ts. No image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the drawing code from the spec; no generated image | 2026-12-05 | In the 32 px scrub button under the calling-screen board. No shadow, no label. Waits on art-director ACCEPT (intake checklist 8). Phone form (replay mode): 16 px glyph in a 44 px button, play and pause as in DESIGN.md Layout, Phones (to be made with chunk 4 of docs/specs/m2-phone-layout.md). |
| `franchise.frame` | Designed in-repo (DESIGN.md Franchise screens; docs/specs/m4-franchise-screens.md A1): the dashboard frame as CSS in `packages/app/src/styles.css`, widths from `DASHBOARD` in `packages/app/src/ui/tokens.ts`. No image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the code from the spec; no generated image | 2026-12-06 | Draft room, recap, roster. Gate 2026-12-06: needs the one-cursor rule (legend, not rows) on F4, F5c3, F5d and F9. |
| `table.dense` | Designed in-repo (DESIGN.md Franchise screens; spec A2): DOM tables built in `packages/app/src/ui/draftDom.ts`, styled in `styles.css`, tokens only. No image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the code from the spec; no generated image | 2026-12-06 | Board, compare, log, recap, roster. Gate 2026-12-06: REVISE (column gaps, F4 row hairlines). |
| `hud.tabs` | Designed in-repo (DESIGN.md Franchise screens; spec A3): `tabStrip` in `draftDom.ts`, `.tabs` and `.tab` in `styles.css`. No image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the code from the spec; no generated image | 2026-12-06 | Board positions, roster units. Gate 2026-12-06: REVISE (padding 0 8 px, one line). |
| `draft.bug` | Designed in-repo (DESIGN.md Franchise screens; spec A6): `draftBug` in `draftDom.ts`, `.draft-bug` and `.dbug-*` in `styles.css`, team fills from tokens.ts. No image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the code from the spec; no generated image | 2026-12-06 | Gate 2026-12-06: REVISE (capped `--bar-scale`; fit 48 px at 125%). |
| `draft.ticker` | Designed in-repo (spec F5, Ticker): `ticker` in `draftDom.ts`, DOM text with 12 px team swatches. No image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the code from the spec; no generated image | 2026-12-06 | Gate 2026-12-06: REVISE (hides under 720 px tall). |
| `draft.tracker` | Designed in-repo (spec F5, Tracker): `tracker` in `draftDom.ts`, DOM text and table on the stage. No image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the code from the spec; no generated image | 2026-12-06 | Gate 2026-12-06: REVISE (header type, short-window step). |
| `draft.board` | Designed in-repo (spec F5, Board): `boardTable` and `feedTable` in `draftDom.ts`, the one sheet. No image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the code from the spec; no generated image | 2026-12-06 | Gate 2026-12-06: REVISE (no ring on the table, tab strip, 200% rows). |
| `draft.detail` | Designed in-repo (spec F5, Detail pane): `detailPane` in `draftDom.ts`, the player card's content on the stage with `card.ratingBar`. No image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the code from the spec; no generated image | 2026-12-06 | Gate 2026-12-06: ACCEPT. |
| `draft.target` | Designed in-repo (DESIGN.md Franchise screens; spec A8): a 10 px `chalk` diamond with the word "Target", in `draftDom.ts`. No image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the code from the spec; no generated image | 2026-12-06 | Not seen at the 2026-12-06 gate (no shot with a target); waits on art-director ACCEPT. |
| `roster.slotStrip` | Designed in-repo (DESIGN.md Franchise screens; spec A4): the tracker's slot cells in `draftDom.ts`, styled in `styles.css`. No image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the code from the spec; no generated image | 2026-12-06 | Gate 2026-12-06: accepted with the tracker's notes. |
| `league.bracket` | Designed in-repo (DESIGN.md Franchise screens, Bracket; spec F8 and A5): `bracketView` and `bracketTable` in `packages/app/src/ui/seasonDom.ts`, `.bracket` and `.br-*` in `styles.css`, team swatches from tokens.ts. No image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the code from the spec; no generated image | 2026-12-07 | League's Bracket tab (slice 3). Connectors are CSS borders drawn only for decided pairings; undecided slots read "To be decided". Becomes a dense table under 1100 px of frame, at 150% text and up, or when measured wider than the frame. Awaiting the slice 3 art-director gate. |
| `chart.winProbability` | Designed in-repo (DESIGN.md Win probability chart; docs/specs/m3-win-probability-chart.md): an SVG line and area built in `packages/app/src/ui/wpchart.ts`, `.wp-*` in `styles.css`, the neutral `color.wpArea` fill, team plates in the matchup colors. No image file. | n/a (code and designed values, no third-party source; no ESPN branding or assets) | Claude Code (engineer agent) wrote the code from the spec; no generated image | 2026-12-20 | Final and the franchise box score. Gate 2026-12-20: ACCEPT (art-director), from four screenshots and code. Joseph's look is still open (DESIGN.md Still open; docs/screens/2026-12-20-wp-*.jpg). |
| `trade.valueMeter` | Designed in-repo (DESIGN.md Franchise screens, Trade value meter; spec F10 and A7): `valueMeter` in `packages/app/src/ui/tradeDom.ts`, `.trade-meter` and `.meter-*` in `styles.css`: one center-out bar, the user's, on `color.track` filled `chalkSoft`, scaled by `trade.meterMax`, with the user's signed value change in display 28 and "You"; the partner's half has no track, bar or number, only the nickname and "They gain", "They lose" or "No change" in `type.result` (DESIGN.md as of 2026-12-12, spec revision 3; the slice 4 build drew two bars and both numbers and is to be rebuilt). No image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the code from the spec; no generated image | 2026-12-07 | The trade screen (slice 4). Prints `values.user.gap` only; the partner's gap sets only the word, and is never a number anywhere in the DOM; never a sum or the AI's margin (N1). Passed at the slice 4 gate as two bars; the revision 3 rebuild awaits an art-director shot (DESIGN.md Still open). |
| `mark.player` | Designed in-repo (DESIGN.md Marks; docs/specs/m2-8bit-players.md; docs/specs/m2-8bit-players-art/kit-and-builds.md): 14 by 14 index grids as string rows in `packages/app/src/ui/playerGrids.ts`, four colors (clear, field ring, jersey in the team fill, helmet in the team trim `TEAM_TRIM`; Joseph 2026-12-13; pants in `TeamInk.pants`, the jersey on red, cobalt and purple and the trim otherwise, Joseph 2026-12-14), in three builds by position (mid, big, slim; Joseph 2026-12-13), facing up, right and down drawn and left mirrored, one shared down grid, baked per team, build and scale into an offscreen atlas at load. Drawn from the art-director's briefs in docs/research/2026-12-11-player-sprites.md sections 8 and 9, the throw and down brief of 2026-12-13 and kit-and-builds.md (2026-12-13), not traced from any game or pack. Kits checked against the NFL's uniforms (Banned looks) before intake. No image file. | n/a (code and designed values, no third-party source) | Claude Code: the artist and art-director agents wrote the grids as text (stand, set, run and engaged in section 9.3, 2026-12-11; throw for N, E and S and the lying down grid, 2026-12-13; the down grid revised, 2026-12-13; kit letters, the big and slim builds and the trims, 2026-12-13); no image model, no generated image | 2026-12-13; 2026-12-14 | Replaces the disc and X on the field. Diagonal grids (NE, SE) in the research note are not shipped. Mid grids reviewed 2026-12-13: all 22 ACCEPT, the down grid after one revision; re-lettered for the kit with no shape change. Big and slim grids (42) reviewed 2026-12-13: all ACCEPT after one revision (slim N and S throw, the throw arm out at mid's column) (spec P8B33). Cobalt's and purple's trims revised at the same review (#34518E, #554872) (Joseph 2026-12-13). Bold pass 2026-12-13: light kits for red, cobalt and purple with jersey-color marks; big 16 wide, slim 10 wide; the 42 big and slim grids to be redrawn and re-reviewed (P8B33) (Joseph 2026-12-13). Jersey-color pants 2026-12-14: red, cobalt and purple wear pants in the jersey color (`PANTS_FOLLOW_MARK`, `pantsOf` in tokens.ts); every other team keeps pants in its trim. Joseph picked it ("Jersey-color pants") after seeing the built stills (Joseph 2026-12-14). Intake checklist 8: art-director gave ACCEPT of the build in docs/specs/m2-8bit-players-art/p8b29-review.md, 2026-12-14: P8B33 (the built grids) and `PANTS_FOLLOW_MARK` in round 1, P8B29 (figures, kit and builds) in round 2 after the held-ball fix, and holder last in round 4. Round 4's contact distance (a REVISE) is a follow-up for Joseph, not this build, per spec D8 (lead 2026-12-14). Still open from that review: Joseph's phone look (the three naming tests, the ball-first read, the ratio-1 size). |
| `card.portrait` | Cropped in code from `mark.player` (docs/specs/m2-player-cards.md): rows 0 to 9 and the 10 middle columns of the man's own front-facing standing grid, drawn at whole device pixels by `portraitCanvas` in `packages/app/src/ui/playerCard.ts`, on `color.turf`, in his field figure's colors in a game and his team's own elsewhere. No new art and no image file. | n/a (code and designed values, no third-party source) | Claude Code (engineer agent) wrote the crop from the spec; no generated image | 2026-12-27 | In the header of every player card. Not yet through an art-director gate. |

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

Main menu slots (approved 2026-11-15, art-director; DESIGN.md Main menu, docs/specs/m2-main-menu.md):

| slot | added because | source | license | AI use | date |
|---|---|---|---|---|---|
| `menu.frame` | The full-window navy menu frame and its content width | not built (CSS, designed in-repo) | to log at intake | to log at intake | 2026-11-15 |
| `menu.wordmark` | The game name in `font.display` caps on the main menu; live text, depends on the `font.display` intake row below | not built | to log at intake (font license from the `font.display` row) | to log at intake | 2026-11-15 |
| `menu.rule` | The 2 px gold rule under the main menu wordmark (main menu only, not under other screen titles) | not built (CSS, designed in-repo) | to log at intake | to log at intake | 2026-11-15 |
| `menu.splashArt` | The main menu's play: since the clipboard (docs/specs/m2-clipboard-menu.md, 2026-12-12) it is the diagram on the clipboard's paper, a generated play from the play-card templates drawn in marker over printed 5-yard rules, the offense attacking up, in `color.ink` with no save or in the two teams' `TEAM_MARKER` colors with one (splash.ts, splashSim.ts); the still frame is Shotgun play action against Nickel Cover 3 at the set. It replaced the turned field of "From the Booth" (docs/specs/m2-main-menu-booth.md, 2026-11-29) | built in code, no image asset (designed in-repo) | to log at intake | to log at intake | 2026-11-15; notes 2026-12-12 |
| `menu.board` | The clipboard's board (docs/specs/m2-clipboard-menu.md revision 2; DESIGN.md Main menu): flat hardboard brown `color.clipBoard`, the chrome's corner radius (20 px desktop, 16 px phones), no ring, border or shadow; upright (portrait, 0.72 wide for its height) or turned on its side with the clip on the left; never full bleed (the stage margin and the safe-area insets around it on phones) | designed in-repo, code-drawn (DOM and CSS, tokens only); no image file | n/a (no third-party content) | engineer agent wrote the code from the spec; no generated image | 2026-12-12 |
| `menu.sheet` | The clipboard's off-white paper the wordmark, the play and the rows sit on: flat `color.clipSheet`, square corners, with the sheet under it as its one zero-blur box-shadow, `3px 4px 0 0` in `color.clipUnder` (revision 2) | designed in-repo, code-drawn (DOM and CSS, tokens only); no image file | n/a (no third-party content) | engineer agent wrote the code from the spec; no generated image | 2026-12-12 |
| `menu.clip` | The clipboard's spring clip in a 240 by 84 box (revision 2): plate, two rivets, lever with a hang hole (even-odd) and a rolled lip, hinge roll, jaw and a flat jaw shadow; upright at the board's top or turned -90 degrees on its left edge; open while loading and snapping shut on the first show (clipboard.ts `CLIP_SVG`, `clipSvg`) | designed in-repo, code-drawn inline SVG filled by CSS classes from `clipSteel`, `clipSteelDark` and `clipShadow`; no image file | n/a (no third-party content) | engineer agent wrote the code from the spec; no generated image | 2026-12-12 |
| `menu.cursor` | The marker arrow in the selected row's 34 px gutter, riding in the sliding highlight (clipboard.ts `cursorArrowSvg`) | designed in-repo, code-drawn inline SVG in `currentColor` (`color.ink`); no image file | n/a (no third-party content) | engineer agent wrote the code from the spec; no generated image | 2026-12-12 |
| `menu.diagramKey` | The one-line key under the play with a save: the offense's disc and nickname, then the defense's X and nickname, the glyphs 14 px in the teams' markers with no ring (app.ts `diagramKey`, clipboard.ts `markerGlyphSvg`); its line held whenever the play shows, empty without a save (clipboard spec revision 2.1) | designed in-repo, code-drawn (DOM text and inline SVG, tokens only); no image file | n/a (no third-party content) | engineer agent wrote the code from the spec; no generated image | 2026-12-12 |

Elite pip and matchup slots (added 2026-12-05, art-director; DESIGN.md Marks and Layout, docs/specs/m2-star-pip-and-matchups.md; Joseph chose the star pip on 2026-12-05 from docs/screens/2026-12-05-elite-pip-mockup.png):

| slot | added because | source | license | AI use | date |
|---|---|---|---|---|---|
| `mark.elitePip` | A white five-point star with a dark edge on the right edge of every mark whose player is elite by the engine's standout rule; the same star at 12 px in the legend and on the player card | not built (to be drawn in code from DESIGN.md Marks; no image file) | to log at intake | to log at intake | 2026-12-05 |
| `hud.matchups` | The matchup strip under the board and the "On the field" rows in the play rail: up to two group-against-group rating edges, in words | not built (DOM text, designed in-repo) | to log at intake | to log at intake | 2026-12-05 |
| `hud.matchupMeter` | The meter in each matchup row: side glyphs at both ends, a track, a team-color fill in thirds | not built (to be drawn in code from DESIGN.md Layout; no image file) | to log at intake | to log at intake | 2026-12-05 |

The mockup image itself (docs/screens/2026-12-05-elite-pip-mockup.png) is a review screenshot, not a shipped asset.

Phone slots (added 2026-12-05, art-director; DESIGN.md Layout, Phones and Art slots, docs/specs/m2-phone-layout.md; Joseph approved the spec on 2026-12-05). All to be made; nothing here is in the build. The play and pause glyphs of the phone replay panel are `scrub.button`'s, in its phone form; see that row in the table above (added with PR #4; its phone note added 2026-12-06, the spec's "Waits on PR #4", item 11).

| slot | added because | source | license | AI use | date |
|---|---|---|---|---|---|
| `scrub.prevMarker` | Replay mode's "Previous marker" button: a filled triangle against a 2 px bar, 16 px, `chalk` on `color.surfaceRaised` in a 44 px button | to be made (code-drawn flat SVG from DESIGN.md Layout, Phones, Replay mode; no image file) | to log at intake | to log at intake | 2026-12-05 |
| `scrub.stepBack` | Replay mode's "Step back" button (100 ms): an open chevron pointing left, stroked 2 px, round caps and joins, 16 px, `chalk` | to be made (code-drawn flat SVG; no image file) | to log at intake | to log at intake | 2026-12-05 |
| `scrub.stepForward` | Replay mode's "Step forward" button (100 ms): an open chevron pointing right, stroked 2 px, round caps and joins, 16 px, `chalk` | to be made (code-drawn flat SVG; no image file) | to log at intake | to log at intake | 2026-12-05 |
| `scrub.nextMarker` | Replay mode's "Next marker" button: a filled triangle against a 2 px bar, mirrored from `scrub.prevMarker`, 16 px, `chalk` | to be made (code-drawn flat SVG; no image file) | to log at intake | to log at intake | 2026-12-05 |
| `app.icon` | The installed app's icon set (web app manifest), part of the M2 phone gate (Joseph, 2026-12-05): flat, tokens only, no gradient, on `color.bg`, its subject inside Android's maskable safe zone, at least one maskable icon; no real league's mark. The subject is designed at intake | to be made: Joseph is supplying it, made with another service (2026-12-25), so nothing is drawn in-repo. Log his source, its license and any AI use here at intake | to log at intake | to log at intake | 2026-12-05 |

Putting `app.icon` in when Joseph's files arrive (docs/specs/m2-phone-layout.md PH34). The manifest and its link already ship; they name no icon, so the page asks for no missing file. The manifest's fields were checked on MDN 2026-12-25 (https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest).

1. Put five PNGs in `packages/app/public/icons/`: `icon-192.png` (192 by 192), `icon-512.png` (512 by 512), `icon-maskable-192.png` and `icon-maskable-512.png` (the same sizes, the subject inside a centered circle 80% of the width), and `apple-touch-icon.png` (180 by 180, opaque).
2. In `packages/app/public/manifest.webmanifest`, add this after `background_color` (with a comma before it). The paths are relative, so any base path works:

   ```json
   "icons": [
     { "src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
     { "src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
     { "src": "icons/icon-maskable-192.png", "sizes": "192x192", "type": "image/png", "purpose": "maskable" },
     { "src": "icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
   ]
   ```

3. In `packages/app/index.html`, add this under the manifest link (Vite adds the base path):

   ```html
   <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
   ```

4. Run `pnpm vitest run packages/app/test/install-manifest.test.ts`: it fails if a file, a size or either edit is missing.

Franchise slots not built yet (added 2026-12-06, art-director; DESIGN.md Franchise screens, docs/specs/m4-franchise-screens.md A7): none left. `league.bracket` was built in slice 3 and `trade.valueMeter` in slice 4; both moved to the table above.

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
