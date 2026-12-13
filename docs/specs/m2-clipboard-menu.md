# M2 addendum: the main menu as a clipboard

Status: draft, revision 1, 2026-12-12. Owner: Joseph. Author: art-director. Branch: ace/visual-improvements-a02680.

Source: Joseph, 2026-12-12: "improve the visuals and make them more fun", then "make the main menu like an actual clipboard". DESIGN.md was amended the same day (Main menu, the clipboard tokens, Principles 1, 2 and 6, Contrast checks, Art slots, Do not, Banned looks; the record is in docs/DESIGN_HISTORY.md). DESIGN.md is the rule; this file is the build delta, the acceptance criteria and the tests that move. Where the two disagree, DESIGN.md wins and this file is fixed.

Replaces docs/specs/m2-main-menu-booth.md ("From the Booth") for the main menu's look and layout. From that spec these still hold unchanged: Decision 8's toy play and draw-on rule, Decision 9 (the play is never a replay of the save), Decisions 10 and 11 (the Continue note's words and the `peekSave` protocol), Decision 12 (teams change only at a loop boundary, the 1 s wait), Decision 14's still play, Decision 16 (other menu screens keep their look), and MB11, MB13, MB16 and MB20.

## Goal

The main menu reads, at a glance and from across the room, as a coach's clipboard: a board on the dark, a sheet of paper under a steel clip, the game's name printed at the top, the five rows as the sheet's call list, and a play drawn on the sheet in marker that runs, clears and is drawn again. It is a modern, flat illustration (flat tones, hard shapes, no texture, no gradient), it works upright and sideways on a phone, and nothing about what the menu does changes.

This is a visual change, not a flow change. Unchanged: the five rows (Quick play, Continue, Franchise, Settings, Controls), their labels, notes, reasons, keys, focus order, the opening highlight, the pointer and touch rules, the Continue note's words, the storage and status lines, the save peek, the seven-choice cap, the text-size setting (100% to 200%) and reduced motion.

## Fun check

What the player should feel when the menu opens: "this is my clipboard, and the game is ready." The sheet sits there with the clip open while the league loads; when the rows arrive, the clip snaps shut on the paper, a fast hard snap with no bounce. On the sheet a coach's marker is already at work: eleven O's and eleven X's set on a marker line, routes arrow out, the snap, each route draws on behind its runner, a throw leaves a dotted line, a tackle, the hold, and the sheet clears for the next play. Your cursor is a marker arrow pointing at the call, with a gold highlighter stripe under it, and it slides when you move. With a save, the marker colors are your game's two teams and a line under the play says whose ball it is. The charm comes from familiar objects drawn crisply, not from extra motion or texture: one snap, one loop, one sliding cursor. Each is something the menu already did (the entrance, the loop, the highlight travel), now in clipboard form. What I left out on purpose: a marker or handwriting font, a circle around the selected row, a page flip into the game, a tilted board, paper grain. Each is either banned or makes the screen harder to read.

## Sketches

Desktop, 1440 by 900, 100% text, with a save, keyboard mode. The sheet has no line between its two columns; the bars in the sketch are its edges only.

```
+--------------------------------------------------------------------------------------------+
| stage: color.bg                                                                            |
|    +----------------------------------------------------------------------------------+    |
|    | board: color.clipBoard              .----------------.                           |    |
|    |                                     |   back plate   |                           |    |
|    |                                     '--[===roll===]--'                           |    |
|    |  +------------------------------- /______ jaw _______\ -----------------------+  |    |
|    |  | CLIPBOARD                                  ->[1] Quick play   <highlighter> |  |    |
|    |  | FOOTBALL           type.hero, color.ink        [2] Continue                 |  |    |
|    |  | ====  gold bar                                     # Lanterns 7, # Herons 10, |  |    |
|    |  | Call the plays. The X's and O's run them.          2nd 14:53                 |  |    |
|    |  |                                                [3] Franchise                |  |    |
|    |  | ------------------------------------------     [4] Settings                 |  |    |
|    |  |                 X                              [5] Controls                 |  |    |
|    |  | ------- X    X     X   X   X   X ---------     status line                  |  |    |
|    |  |    ^          .  .  .  .                       [Arrows] Move  [Enter] Pick  |  |    |
|    |  | ===|====O==O==O==O==O=========|===========  <- line of scrimmage, ink       |  |    |
|    |  |    |       O     O    O       |                                             |  |    |
|    |  | ------------------O-----------------------  <- printed 5-yard rules         |  |    |
|    |  |                                                                             |  |    |
|    |  | (O) Lanterns   (X) Herons     diagram key, with a save                      |  |    |
|    |  +-----------------------------------------------------------------------------+  |    |
|    +----------------------------------------------------------------------------------+    |
+--------------------------------------------------------------------------------------------+
  brand column 512 px (wordmark, bar, tagline, then the diagram 512 by 370)   rows column 400 px
```

Upright phone, 390 by 844, 100% text, with a save, touch mode (no key hints, no resting highlight).

```
+--------------------------------------+
| board, full bleed   .-----------.    |
|                     '-[=roll=]--'    |
| +----------------- /___jaw___\ ----+ |
| | CLIPBOARD          44 px, ink     | |
| | FOOTBALL                         | |
| | ====                             | |
| | Call the plays. The X's and O's  | |
| | run them.                        | |
| |                                  | |
| | -------------------------------- | |
| |      X    X   X  X   X     X     | |
| | ====O===O==O==O==O===O========== | |
| |   ^       O      ^               | |
| | -------------------------------- | |
| | (O) Lanterns  (X) Herons         | |
| |                                  | |
| |     Quick play                   | |
| |     Continue                     | |
| |     # Lanterns 7, # Herons 10,   | |
| |     2nd 14:53                    | |
| |     Franchise                    | |
| |     Settings                     | |
| |     Controls                     | |
| +----------------------------------+ |
+--------------------------------------+
  the rows sit at the bottom of the sheet; the diagram takes the room between, when it fits
```

Sideways phones follow the desktop sketch: brand and diagram left, rows right at the bottom of their column, the board full bleed.

## Decisions

Final unless Joseph overturns them (Open, below).

1. **One object.** The clipboard is the whole menu: the stage around it stays empty. Rejected: the clipboard beside the booth field (two lit things fight, Principle 1); the field printed on the paper (yard numbers and end zones on paper read as a print, not a coach's sheet, and double the paint).
2. **Flat, modern materials.** A graphite board, an off-white sheet with square corners, a clip of two flat steel tones with one flat hard shadow. Rejected: a brown hardboard (warmer and more "clipboard", but it reads older; Joseph decides on the built screen, Open 1); photo or grain textures (banned); a shaded or chrome clip (banned).
3. **The play moves onto the paper, in marker.** The toy simulation, its timing and its draw-on rule are unchanged. The marks and paths are drawn as single strokes with no ring and no shadow, the offense always attacking up the sheet, inside a fixed frame of printed rules. No camera, no pan, no possession flip: a coach's sheet doesn't scroll.
4. **Team colors stay, as markers.** With a save, each side is drawn in its team's marker color (`TEAM_MARKER`, the darker of fill and end zone color), and a one-line key names the two teams. Without a save, one ink for both sides; shape carries the side.
5. **Rows keep everything but their colors.** The selected row gets the four cues in paper form: a gold highlighter fill, a marker arrow (the route arrowhead) in place of the 3 px gold bar, weight 600, an ink key hint. Rejected: a marker circle (the banned ring), a check mark (it says "done").
6. **One snap.** The clip is open while loading and snaps shut when the rows first show. Rejected: a page flip into a game (banned 3D flip, and outgoing screens hide in one frame), a marker check drawn on pick (input never waits, so it would never be seen).
7. **No new font.** The rows stay Inter, the name stays Barlow Condensed. A marker face would need Joseph's OK as a new asset and is banned today; the clipboard reads without it.
8. **Field code stays put.** `field.ts` gains three optional parameters with defaults, so the game's field paints exactly as before. The turned-field support (`turn`, `withTurn`) is no longer used by the menu but is not removed in this change (DESIGN.md Still open).

## Layout rule

One pure function decides the desktop layout, as `menuLayout` did. Phones measure their room and use the same diagram rule.

Constants (designed, CSS px), in `packages/app/src/ui/clipboard.ts`:

```ts
export const CLIPBOARD = {
  boardMax: 1040,
  oneColumnInner: 640,
  regularFromHeight: 760,
  chrome: {
    regular: { stage: 24, board: { top: 48, side: 16, bottom: 16 }, sheet: { top: 32, side: 28, bottom: 24 }, clipScale: 1 },
    compact: { stage: 16, board: { top: 40, side: 12, bottom: 12 }, sheet: { top: 24, side: 20, bottom: 16 }, clipScale: 0.8 },
    phone: { stage: 0, board: { top: 40, side: 8, bottom: 8 }, sheet: { top: 24, side: 16, bottom: 16 }, clipScale: 0.8 },
  },
  clipBox: { width: 200, height: 64, sheetTopAt: 42, hingeY: 31 },
  rowsCol: 400, gap: 40, shortGap: 16, heroWord: 390, smallWord: 230, maxText: 150,
  rowGutter: 34,
  diagram: { widthYards: 55.3, yards: 40, minYards: 24, minS: 5.25, losShare: 0.3, los: 35, gap: 24, keyGap: 8 },
} as const;
```

Phone board padding adds the safe-area insets (top to the top, each side to its side, bottom to the bottom).

`diagramFit(colW, availH)`:

```
sW = colW / 55.3
if sW < 5.25: null
s = min(sW, availH / 40)
if s >= 5.25: { s, yards: 40 }
yards = floor(availH / 5.25)
if yards < 24: null
{ s: 5.25, yards }
width = round(55.3 * s), height = round(yards * s)
```

`clipLayout({ windowWidth, windowHeight, textSize, canvas2d, brandHeight, rowsHeight, keyHeight })`, desktop only:

```
t = textSize / 100
c = windowHeight >= 760 ? regular : compact
board = min(1040, windowWidth - 2 * c.stage)
Wp = board - 2 * c.board.side - 2 * c.sheet.side            (the sheet's inner width)
two = textSize < 150 and Wp >= (400 + 230) * t + 40
colW = two ? Wp - 400 * t - 40 : min(640, Wp)
hero = two and c is regular and colW >= 390 * t
v = 2 * c.stage + c.board.top + c.board.bottom + c.sheet.top + c.sheet.bottom
availH = max(windowHeight - v - brandHeight - 24 - keyHeight, rowsHeight - brandHeight - 24 - keyHeight)
diagram = (two and canvas2d and textSize < 150) ? diagramFit(colW, availH) : null
returns { chrome: "regular" | "compact", band: two ? "two" : "one", hero, colW, diagram }
```

`brandHeight` is the brand column's text (wordmark through storage line) and `rowsHeight` the rows column, both as last measured, the way the booth measured its band. `keyHeight` is the key's 8 px gap plus its line with a save, 0 without.

Worked cases (exact; CL3):

| Case | Inputs: window, text, brand, rows, key | Chrome | Wp | Columns, colW | Hero | availH | Diagram (s, yards, width by height) |
|---|---|---|---|---|---|---|---|
| A | 1440x900, 100, 238, 360, 25 | regular | 952 | two, 512 | yes | 445 | 9.2586, 40, 512 by 370 |
| B | 1280x720, 100, 117, 360, 25 | compact | 976 | two, 536 | no | 430 | 9.6926, 40, 536 by 388 |
| C | 1024x600, 100, 117, 360, 25 | compact | 928 | two, 488 | no | 310 | 7.75, 40, 429 by 310 |
| D | 800x536, 100, 222, 360, 0 | compact | 704 | two, 264 | no | 290 | null (sW 4.77) |
| E | 900x700, 100, 197, 360, 25 | compact | 804 | two, 364 | no | 330 | 6.5823, 40, 364 by 263 |
| F | 1280x720, 125, 238, 450, 29 | compact | 976 | two, 436 | no | 305 | 7.625, 40, 422 by 305 |
| I | 1280x800, 100, 238, 360, 25 | regular | 952 | two, 512 | yes | 345 | 8.625, 40, 477 by 345 |
| J | 1024x560, 100, 117, 480, 25 | compact | 928 | two, 488 | no | 314 (the rows floor) | 7.85, 40, 434 by 314 |
| G | 1920x1080, 150, any | regular | 952 | one, 640 | no | n/a | null |
| H | any window, canvas2d false | | | | | | null |

Edges: at 100% text two columns iff Wp is at least 670 (669 is one); hero iff the chrome is regular and colW is at least 390; regular iff the window is at least 760 px tall (759 is compact).

`diagramFit` cases (CL4): (512, 445) gives 9.2586, 40, 512 by 370. (488, 180) gives 5.25, 34, 290 by 179. (488, 120) gives null (22 yards). (290, 400) gives null (sW 5.244). (291, 400) gives 5.2622, 40, 291 by 210. (342, 126) gives 5.25, 24, 290 by 126.

Diagram box (CL13): `bottom = 35 - round(0.3 * yards)`, `top = bottom + yards`: 40 yards is 23 to 63, 34 is 25 to 59, 24 is 28 to 52. The line of scrimmage at 35 before the toy's fit shift (`fitShift`, unchanged).

By my estimate (the build measures): at 1440x900 the clipboard is about 777 px tall; at 1280x720 about 646; at 1024x600 it fills the window; at 800x536 the board is about 452 px tall with no diagram.

Upright phones: `colW` is the sheet's inner width; `availH` is the room between the brand and the rows (the `.menu-art-col` box, flex 1 1 0, measured) less the key's line with a save. If `diagramFit` is null, apply fit step 1 (tagline visually hidden), measure, try again; then fit step 2 (rows 44 px tall, 4 px apart), measure, try again. If still null, undo both and hide the diagram. The canvas and its key line are centered across the sheet's inner width on whole-pixel offsets, `floor((colW - width) / 2)` (a height-limited diagram is narrower than the column; a half pixel would blur the 1 px rules). The key's offset is recomputed when its words change.

Sideways phones: two columns under 150% text; `colW` is the brand column's width; `availH` the room under the brand in its column, measured, capped where the sheet's and the board's bottom padding (with the safe-area inset) meet the window's bottom edge, less the key's line with a save. Before measuring, a board taller than the window takes `.fit-rows44` (rows 44 px, 4 px apart), measured; it stays on. If the board is still taller (with a save at 844x390 and 667x375), `#main-menu` scrolls vertically, and the diagram and key still end inside the window. The canvas stays left aligned.

## Exact changes by file

### `packages/app/index.html`

The first paint becomes the clipboard with the clip open and "Loading...". Same ids, one `h1`, no canvas:

```html
<section id="main-menu" class="main-menu" aria-label="Main menu">
  <div class="menu-frame splash">
    <div class="clip-board">
      <!-- clipSvg(true): the same markup clipboard.ts builds; a test compares them (CL1) -->
      <svg class="clip open" viewBox="0 0 200 64" aria-hidden="true" focusable="false">...</svg>
      <div class="clip-sheet">
        <div class="menu-band">
          <div class="menu-brand">
            <h1 class="wordmark"><span class="wm-line">Clipboard</span> <span class="wm-line">Football</span></h1>
            <div class="menu-rule" aria-hidden="true"></div>
            <p class="tagline">Call the plays. The X's and O's run them.</p>
          </div>
          <div class="menu-rows-col"><p class="menu-lead">Loading...</p></div>
        </div>
      </div>
    </div>
  </div>
</section>
```

### `packages/app/src/ui/clipboard.ts` (new, pure except the two SVG builders)

- `CLIPBOARD` (above), `diagramFit`, `clipLayout`, `diagramBox(yards)`.
- `clipSvg(open: boolean): SVGSVGElement` and `CLIP_SVG` (its markup string, with `open` set). Four children in this paint order, each with a class so CSS fills it from tokens (no fill attribute, no literal color), in the 200 by 64 box:
  1. `path.clip-shadow.clip-jaw-part`: the jaw trapezoid moved 3 down, `M54 43 L146 43 L158 59 L42 59 Z`, filled and stroked 4 with round joins in the same color.
  2. `rect.clip-plate`: x 30, y 4, width 140, height 30, rx 8.
  3. `rect.clip-roll`: x 56, y 26, width 88, height 10, rx 5.
  4. `path.clip-jaw.clip-jaw-part`: `M54 40 L146 40 L158 56 L42 56 Z`, filled and stroked 4, round joins.
  - `clip-jaw-part` is the class the snap animates.
- `cursorArrowSvg(): SVGSVGElement`: viewBox 0 0 16 12, one `path` `M1 6 H15 M15 6 L9.8 3 M15 6 L9.8 9` (two 6 px strokes at 30 degrees off the shaft), `fill: none`, `stroke: currentColor`, stroke-width 2.5, round caps and joins, `aria-hidden`.
- `clipInk(peek)`: no peek, `{ O: { fill: COLOR.ink, ring: null }, X: { fill: COLOR.ink, ring: null } }` for both sides; with a peek, the away and home markers from `TEAM_MARKER[slot]` with the slots `matchupSlots(away.index, home.index)` gives, rings null.

### `packages/app/src/ui/tokens.ts`

- `COLOR` gains `clipBoard` #2B3240, `clipSheet` #F3F1EA, `clipRule` #DEDDD7, `clipNote` #566170, `clipKey` #E2E1DB, `clipHighlight` #F9DE94, `clipRing` rgba(34, 39, 43, 0.45), `clipSteel` #C7CDD6, `clipSteelDark` #8A939F, `clipShadow` rgba(10, 13, 20, 0.28). No key contains "paper".
- `TEAM_MARKER = ["#B85A1E", "#C62F2F", "#3263D2", "#5E6B78", "#1D1E22", "#7A4EBA", "#7656B0", "#1F6FA8"]`.
- `MENU_ENTER` gains `clipAt: 280, clipMs: 140, clipOpenScale: 0.6, clipOpenDrop: 7`.
- `SPLASH_INK` is removed (its job moves to `clipInk(null)`).

### `packages/app/src/styles.css`

- `:root`: the ten colors as `--clip-board`, `--clip-sheet`, `--clip-rule`, `--clip-note`, `--clip-key`, `--clip-highlight`, `--clip-ring`, `--clip-steel`, `--clip-steel-dark`, `--clip-shadow`. Chrome variables, compact by default: `--clip-stage: 16px`, `--clip-board-top: 40px`, `--clip-board-side: 12px`, `--clip-board-bottom: 12px`, `--clip-sheet-top: 24px`, `--clip-sheet-side: 20px`, `--clip-sheet-bottom: 16px`, `--clip-scale: 0.8`; `--menu-gap: 40px`; `--menu-enter-clip-at: 280ms`; `--menu-enter-clip: 140ms`. `@media (min-height: 760px)` on `html:not(.layout-stacked)`: the regular values (24, 48, 16, 16, 32, 28, 24, 1). `html.layout-stacked`: the phone values with the safe-area insets added. The media query's 760 is `CLIPBOARD.regularFromHeight` (a test pins both).
- `.menu-frame.splash`: padding `var(--clip-stage)`; width `min(var(--menu-frame-max), 100% - 2 * var(--clip-stage))` in two columns; `.band-one` narrows it to the one-column board. Retire `.menu-art-col`'s top margin and centering for the booth field.
- `.clip-board`: `position: relative`; `background: var(--clip-board)`; `border-radius: var(--radius-lg)`; `box-shadow: inset 0 0 0 1px var(--hairline-strong)` (the ring; no other shadow); padding from the chrome variables.
- `.clip-sheet`: `background: var(--clip-sheet)`; `border-radius: 0`; no border, no shadow, no `background-image`; padding from the chrome variables; `color: var(--ink)`.
- `.clip`: `position: absolute`; `left: 50%`; `width: calc(200px * var(--clip-scale))`; `top: calc(var(--clip-board-top) - 42px * var(--clip-scale))`; `transform: translateX(-50%)`. Fills: `.clip-plate` `var(--clip-steel-dark)`; `.clip-roll` `var(--clip-steel)`; `.clip-jaw` fill and stroke `var(--clip-steel)`, stroke-width 4, round joins; `.clip-shadow` fill and stroke `var(--clip-shadow)`, the same stroke. `.clip-jaw-part` `transform-box: view-box; transform-origin: 100px 31px`. `.clip.open .clip-jaw-part { transform: scaleY(0.6) }`, `.clip.open .clip-shadow { transform: translateY(7px) scaleY(0.6) }` (in the box's units).
- Entrance: `.menu-frame.enter .clip .clip-jaw-part` and `.clip-shadow` animate from the open transforms to none, `var(--menu-enter-clip)` `var(--ease-slam)`, delay `calc(var(--menu-enter-clip-at) - var(--since))`, fill `backwards`. The app removes `open` in the same frame it adds `enter` (or at once under reduced motion).
- Sheet text: `.clip-sheet .wordmark` `color: var(--ink)`; `.clip-sheet .tagline`, `.storage-line`, `.status`, `.chip-label`, `.progress-row span`, the "N of M files" line: `var(--clip-note)`; `.clip-sheet .menu-lead`: `var(--ink)`; `.clip-sheet .progress` track `var(--clip-rule)`, `.progress-fill` `var(--ink)`; `.clip-sheet .chip kbd`: `var(--clip-key)` fill, `var(--clip-note)` text.
- Paper rows, every selector scoped under `.clip-sheet` so the dark `.row` rules and their tests are untouched:
  - `.clip-sheet .row`: `color: var(--ink)`; `padding-left: 34px`. `.row .note`, `.row .reason`: `var(--clip-note)`. `.row .key`: background `var(--clip-key)`, color `var(--clip-note)`.
  - Selected (`.row.hl`, and `.row:hover` under `(hover: hover)`): background `var(--clip-highlight)`; `::before` (the gold bar) `display: none`; `.label` 600; `.note` `var(--ink)`; `.key` background `var(--ink)`, color `var(--clip-sheet)`.
  - `.row-hl`: background `var(--clip-highlight)`; its `::before` bar `display: none`; the arrow `svg.hl-arrow` inside it: `position: absolute; left: 8px; top: 50%; width: 16px; height: 12px; transform: translateY(-50%); color: var(--ink)`. In touch mode it follows `.row-hl` (hidden at rest).
  - Travel and sliding overrides (`.rows.travel > .row:hover:not(.hl)` and `.rows.sliding > .row.hl .key`): the paper colors (`var(--clip-key)` fill on a resting pointer; the key back to `var(--clip-key)` and `var(--clip-note)` while sliding).
  - Pressed: `.row:active .key` and the `press-key` animation's paper twin: background `var(--gold)`, color `var(--ink)`.
  - Off: `.row.off .label`, key number, reason `var(--clip-note)`; key no fill. `.row.off.hl`: outline `1px dashed var(--clip-note)`, offset -2px, no fill, `.hl-arrow` hidden.
  - Focus: `.clip-sheet .row:focus-visible:not(.hl)` outline `2px solid var(--ink)`, offset 2px.
  - Continue note: `.clip-sheet .row .note.bug-note` `var(--ink)` at rest and selected; `.clip-sheet .swatch` (both tiers) inset ring `var(--clip-ring)`.
- Diagram: `.menu-brand > .menu-art-col` margin-top 24px, left aligned (upright phones: the canvas and the key centered on whole pixels, `left: var(--diagram-x)` and `left: var(--key-x)` on `html.layout-stacked`, each `floor((column width - its width) / 2)` set by app.ts; put back to `left: 0` on `html.layout-short`), no border, shadow, fill or `line-height`; `.diagram-key` margin-top 8px, `type.small`, `var(--clip-note)`, one line, `white-space: nowrap`, `min-height` held with a save (`.has-save`).
- Phones: replace the "main menu, upright" and "Sideways" blocks (the current `html.layout-stacked .menu-frame.splash` rules): frame padding 0 and full height; `.clip-board` full bleed, radius 0, no ring, `min-height: 100%`, flex column; `.clip-sheet` flex 1, flex column; upright, `.menu-band` `display: contents`, `.menu-brand` flex 1 1 auto column with `.menu-art-col` flex 1 1 0, `.menu-rows-col` margin-top auto. Classes for the two fit steps: `.fit-tagline` (the tagline visually hidden, the existing `.visually-hidden` pattern) and `.fit-rows44` (rows 44 px min height, 4 px gap; Continue's `bug-slot` minimum drops by the same 4 px). Sideways: two columns `minmax(0, 1fr) var(--menu-side)`, gap 16, rows column `justify-content: flex-end`; `.fit-rows44` applies here too (Layout rule, sideways). The phone wordmark rule (44 px fixed) is unchanged; only its selector path gains `.clip-sheet` if needed.
- No `linear-gradient`, `radial-gradient`, `conic-gradient` (or `repeating-`), no `backdrop-filter`, no `filter: drop-shadow`.

### `packages/app/src/ui/field.ts`

Three optional parameters, each defaulting to today's behavior:

- `drawMark(g, side, s, cx, cy, r, shadowed = true)`: when false, no `shadow.mark` on the disc or the X's first pass.
- `drawBall(g, v, x, y, scale = 1, style: { outline: string; shadowed: boolean } = { outline: COLOR.line, shadowed: true })`.
- `drawBallFlight(g, v, a, b, color: string = COLOR.line)`.

No other change. `turn`, `withTurn` and every portrait path stay as they are.

### `packages/app/src/ui/splash.ts`

- Remove: `MENU_FIELD`, `MENU_LAYOUT`, `menuLayout`, `PHONE_MENU`, `phoneMenuField`, `menuFieldView`, `menuScene`, `portraitScene`, `portraitCameras`, `PortraitFrame`, `portraitView`, `paintField`, `paintTall`, the crossfade, `splashOpts`' use of `SPLASH_INK`. `wordmarkOneLine` stays.
- `SPLASH` keeps `formation`, `play`, `pkg`, `preset`, `los` (35); the frame values move to `CLIPBOARD`.
- `clipDiagramView(fit, markPx)`: `s = fit.s`, `width = round(55.3 * s)`, `height = round(fit.yards * s)`, `ox = 0` (x 0 is a yard in, as `sx` already adds), `cameraY = diagramBox(fit.yards).top`, `markPx = max(14, 1.4 * s)`, no turn.
- `splashPlay(art, v, seed, call?, box)`: the box comes from `diagramBox(yards)` instead of `splashBounds()`; `fitShift` and `simulateSplash` unchanged.
- `paintRules(g, v, yards)`: 1 px `COLOR.clipRule` lines every 5 yards from the bottom, not on an edge, snapped to half pixels; cached once per (width, height, device pixel ratio, page scale) in an offscreen canvas, copied each frame (the booth's MB10 pattern).
- `paintSplash(g, v, script, step, alpha, ink)`: the line of scrimmage first (2 px `COLOR.ink`, round caps, full width, at the script's shifted line), then `drawPaths` with `ink` (rings null), the ball's flight with `drawBallFlight(..., COLOR.ink)`, `drawMark(..., false)`, `drawBall(..., { outline: COLOR.clipSheet, shadowed: false })`. No `withTurn`.
- `loopSide(loop, human, ink)`: as today for who has the ball; returns `{ offense, ink }` with the offense's marker as `O` and the other's as `X`. No turn.
- `SplashLoop.run(canvas, fit, style, art, still, teams, human, pageScale, onLoop?)`: `teams` is the away and home markers or null; `onLoop(offense)` is called at the start of each loop (and once for the still frame) so the app can set the diagram key. Teams from `setScene` apply only at a loop boundary (unchanged). `setHidden` unchanged.

### `packages/app/src/ui/splashSim.ts`

No change. The box arrives as `bounds`.

### `packages/app/src/ui/app.ts`

- `menuFrame()` on the splash screen: `.menu-frame.splash` (plus `band-one` from the layout) holding `.clip-board` holding `clipSvg(open)` and `.clip-sheet` holding `.menu-band` (`.menu-brand`, `.menu-rows-col`). `open` is true while `splashScreen()` holds and the main menu's rows have never shown in this app load. The wordmark's `small` class comes from `clipLayout(...).hero` on desktop, as before from `menuLayout`.
- `splashBrand()`: after the storage line, when Canvas 2D is there and the text size is under 150%, `.menu-art-col` holding `this.menuArt` and, with a save, `p.diagram-key` (`aria-hidden`), with two inline side glyphs drawn as on the sheet (a disc or an X in the marker color, no ring; `sideGlyphSvg(side, fill, fill, 14)` or a ring-less variant) and the two nicknames.
- `rowsGroup(...)` for the main menu only: the `.row-hl` span gets `cursorArrowSvg()` as its child.
- `fitMenuField` becomes `fitClipboard`: desktop measures `brandHeight` (the brand column less `.menu-art-col`), `rowsHeight` and `keyHeight`, calls `clipLayout`, sets `band-one`, `no-art` and `small`, removes `.menu-art-col` when the diagram is null, and stores the fit for `drawMenuArt`. Upright phones run the two fit steps in order (Layout rule). Sideways phones take `.fit-rows44` when the board is taller than the window, then measure the room under the brand, capped at the window. Touch: `holdMenuRow` puts `.holding` on the main menu's rows group while a finger holds a row (the highlight moves there, no slide, and the status line follows it; a rebuild during the hold keeps it there rather than the opening highlight), and `releaseMenuRow` takes it off on lift, slide off or cancel (`releaseTile` calls it, so the pointercancel handler is unchanged). Refit on resize, text-size change and `document.fonts.ready`, as today.
- `drawMenuArt()`: sizes the canvas from the fit and page scale, passes `clipInk(peek)` markers and `human`, and `onLoop` updates the key's glyph colors and names (offense first). The restart key includes the fit (s and yards) instead of the field width and height.
- `menuMotion`: on the first show after load, remove `open` from the clip and add `enter` to the frame in the same frame; under reduced motion remove `open` with no `enter`. Later returns: the clip is already shut.
- `this.bandHeight` becomes `this.brandHeight` (and `rowsHeight`); `menuFieldWidth` and `menuFieldHeight` become one `menuDiagram` fit.

### `packages/app/src/ui/screens.ts`

No change.

### Docs

- docs/ASSETS.md: rows for `menu.board`, `menu.sheet`, `menu.clip`, `menu.cursor` and `menu.diagramKey` (designed in-repo, code-drawn DOM and inline SVG, tokens only, no image file; license n/a; AI use: the engineer agent wrote the code from this spec, no generated image; date of the build), and the `menu.splashArt` row's notes updated to "the diagram on the clipboard's paper".
- docs/specs/m2-main-menu-booth.md: a line under its status: "Superseded for the main menu's look and layout by docs/specs/m2-clipboard-menu.md (2026-12-12)." (added by art-director with this spec).
- docs/PERF.md: the menu's frame time on the phone after the change, if it is measured (the loop now paints less: no field copy, no crossfade).

## Accessibility

- One `h1`, the wordmark, live text, caps by CSS. `#main-menu` stays a `section` labelled "Main menu".
- The clip, the canvas, the cursor arrow and the diagram key are `aria-hidden`; none is focusable or a target. The teams are in Continue's accessible name, as today.
- Every font size on the sheet scales with `--text-scale`, except the phone wordmark (fixed 44 px, unchanged). The chrome is fixed px on purpose (it is the object, not text).
- Not color alone: the selected row has four cues; the team markers carry the team, shape (disc, X) carries the side, the key prints the names.
- `forced-colors: active`: the board, sheet and highlighter take system colors; the arrow (`currentColor`), the weight and the key hint still mark the selection.
- Reduced motion (the media query and the in-game setting): no entrance and no snap; the clip shuts in one frame when the rows show; the diagram is the still set frame with no `requestAnimationFrame`.

## Acceptance criteria

Numbered for test-writer and engineer. "Hand figure" means the DESIGN.md figure.

| # | Criterion | How it fails |
|---|---|---|
| CL1 | `index.html` as served: `#main-menu > .menu-frame.splash > .clip-board` holds `svg.clip.open` (`aria-hidden`, `focusable="false"`) and `.clip-sheet > .menu-band` with `.menu-brand` (`h1.wordmark` "Clipboard Football", `.menu-rule`, `.tagline`) and `.menu-rows-col` ("Loading..."). One `h1`; `#top-bar` and `#layout` hidden; no canvas. The `svg.clip` markup equals `CLIP_SVG` from clipboard.ts once whitespace is normalized. | Old structure, a second `h1`, a canvas in the first paint, or the two clip markups differ. |
| CL2 | `COLOR` holds the ten clipboard colors with the exact values in DESIGN.md, each mirrored in `:root` as its kebab-case variable; no `COLOR` key and no CSS variable contains "paper". `TEAM_MARKER[i]` equals whichever of `SWATCHES[i]` and `TEAM_END_ZONE[i]` has the lower relative luminance, for all eight slots. | A value differs, a mirror is missing, or a marker isn't the darker one. |
| CL3 | `clipLayout` gives exactly the worked cases A to J and the edges (two columns at Wp 670 and not 669 at 100%; hero at colW 390 with regular chrome; regular at 760 tall and compact at 759). | Any case or edge differs. |
| CL4 | `diagramFit` gives exactly the six cases in Layout rule. | Any case differs. |
| CL5 | app.ts sets `band-one`, `no-art` and the wordmark's `small` from `clipLayout` only, and recomputes on resize, on a text-size change and when `document.fonts.ready` resolves. The CSS media query's 760 px equals `CLIPBOARD.regularFromHeight`. | A second rule, a stale layout after one of those events, or the two thresholds differ. |
| CL6 | `.clip-board`: `var(--clip-board)` fill, `var(--radius-lg)`, a 1 px `var(--hairline-strong)` inset ring and no other `box-shadow`, no `filter`, no `background-image`. In stacked and short modes: radius 0, no ring, full bleed (its padding includes the safe-area insets). | A drop shadow, a gradient, a texture, or a board with a margin on a phone. |
| CL7 | `.clip-sheet`: `var(--clip-sheet)` fill, radius 0, no border, no `box-shadow`, no `background-image`. | Any of them. |
| CL8 | The clip: viewBox 0 0 200 64; plate, roll, jaw and shadow at the coordinates in DESIGN.md; fills only `var(--clip-steel)`, `var(--clip-steel-dark)` and `var(--clip-shadow)` via classes (no fill attribute with a color); width 200 px regular, 160 px compact and phone; centered on the board; the sheet's top edge at y 42 of its box (within 0.5 px). | A part off its coordinates, a literal color, a third steel tone, or the clip off center. |
| CL9 | On the sheet: the wordmark `var(--ink)`; tagline, storage line, status line, footer labels and key numbers `var(--clip-note)`; the gold accent bar unchanged (64 by 4, radius 2, `var(--gold)`, 16 px under). Hero (`type.hero`, two lines) exactly when `clipLayout` says; else `type.wordmark`; on phones 44 px fixed (PH29 unchanged). | `chalk` text on the paper, or the wrong wordmark size. |
| CL10 | Paper rows: at rest no fill, label `var(--ink)`, note `var(--clip-note)`, key `var(--clip-key)` with `var(--clip-note)`, left padding 34 px, other padding 10 px and 14 px, min height 48 px, 6 px apart. Selected: `var(--clip-highlight)` fill, no gold bar, label 600, note `var(--ink)`, key `var(--ink)` with `var(--clip-sheet)`. Resting pointer: `var(--clip-key)` fill. Pressed: scale 0.98, key `var(--gold)` with `var(--ink)` for `dur.fast`. Off: `var(--clip-note)`, key no fill; off and selected: 1 px dashed `var(--clip-note)`, no fill, no arrow. Focus on a non-selected row: 2 px `var(--ink)`. The dark `.row` rules (outside `.clip-sheet`) are unchanged. | Any state differs, or a rule outside `.clip-sheet` changed. |
| CL11 | The cursor arrow: inside the main menu's `.row-hl` only; 16 by 12 px, 8 px from the row's left edge, centered; one path as in clipboard.ts, `stroke: currentColor`, width 2.5, round caps and joins, color `var(--ink)`; it slides with the highlight (`dur.base`, `ease.standard`) and jumps under reduced motion; hidden at rest in touch mode, shown under a held finger (`.input-touch .clip-sheet .rows.holding > .row-hl` visible, the main menu only) and hidden again when the finger lifts or slides off. | An arrow on another menu, a fixed arrow that doesn't travel, or one shown at rest in touch mode. |
| CL12 | Continue's note: the same words as MB12; `var(--ink)` at rest and selected; each swatch's inset ring `var(--clip-ring)` on the paper, both tiers. | Different words, `chalk` or `clip-note` text, or a white ring on the paper. |
| CL13 | `clipDiagramView` and `diagramBox`: s, width and height from the fit; the box per Layout rule (23 to 63, 25 to 59, 28 to 52); the offense attacks up (yard 63 at the top edge for 40 yards); no `turn`. | The wrong box, size or direction. |
| CL14 | The diagram painted, no save, at the set and through a whole loop: no text; no fill or stroke in `COLOR.turf`, `turfStripe`, `sideline`, `line`, `outlineDark` or `signal`; the rules are 1 px `COLOR.clipRule` every 5 yards, not on an edge; the line of scrimmage one 2 px `COLOR.ink` stroke; paths single strokes (3 px offense and blocks, 2 px defense) with no wider stroke under them; marks and paths only in `COLOR.ink`; the ball `COLOR.ball` with a 1.5 px `COLOR.clipSheet` outline; `shadowBlur` 0 on every draw; the only dashed stroke is the ball's flight in `COLOR.ink`, dash 2 5, after the throw. | Grass colors, white paint, a ring pass, a shadow, text, or a second dashed line. |
| CL15 | With a save (Lanterns away, Herons home): loop 0's offense is the human's team, then alternating (MB7's rule); the offense's marks and paths in its `TEAM_MARKER`, the defense's in the other's; no other hue; a new pair applies only at a loop boundary (MB13 unchanged). | The wrong team, a wrong color, or a change mid-play. |
| CL16 | Over 120 seeds at 40, 34 and 24 yards, every mark at every step is inside the diagram's box and inside 0 to 53.3 across. The existing sim checks still pass. | A mark outside the box. |
| CL17 | The rules are painted once per (width, height, device pixel ratio, page scale): over 60 frames of a loop they are drawn once offscreen and copied each frame. | The rules repainted every frame. |
| CL18 | The diagram key: present only with a save, under the diagram, 8 px down, `aria-hidden`; the offense's disc and nickname, then the defense's X and nickname, the glyphs 14 px in the markers' colors with no ring; it changes at each loop boundary with the offense; its line height is held from the moment a save is known, so the diagram's size doesn't change when the peek answers. No save: no key. | A key without a save, wrong order or colors, or the diagram resizing when the note lands. |
| CL19 | Upright phone: board full bleed; one column; rows at the bottom of the sheet; the diagram between with `diagramFit(sheet inner width, room less the key)`; when null, step 1 (tagline visually hidden, still in the accessibility tree), then step 2 (rows 44 px, 4 px apart, never under 44), each measured; when still null, both undone and the diagram hidden. The canvas and key centered across the sheet. Hidden at 150% text and up and without Canvas 2D. The loop pauses while the tab is hidden. | A step out of order, a step left on with no diagram, a row under 44 px, or the diagram at 150%. |
| CL20 | Sideways phone: board full bleed; two columns under 150% text (the brand and diagram left, left aligned, the rows in `--menu-side` at the bottom); one column with no diagram at 150% and up. A board taller than the window takes `.fit-rows44`; the diagram and key end inside the window (its room capped at the window's bottom less the chrome). Without a save the board fits at 844x390, 667x375 and 932x430. | The rows at the top, a diagram at 150%, or the diagram or key below the window. |
| CL21 | Entrance: `MENU_ENTER` gains `clipAt` 280, `clipMs` 140, `clipOpenScale` 0.6, `clipOpenDrop` 7, mirrored in `:root`. While loading, the clip is `.open`. On the first show after load the clip loses `open` and the frame gains `enter` in the same frame; the jaw parts animate from `scaleY(0.6)` (the shadow also 7 units lower) to none over 140 ms `ease.slam` from 280 ms; the wordmark, bar and rows keep their timings. Keys act on the first frame. A later return to the main menu shows the clip shut with no snap. Reduced motion: no animation; the clip shuts in one frame when the rows show. | A bounce or overshoot curve, a snap on every visit, keys that wait, or motion under reduced motion. |
| CL22 | A contrast test recomputes the DESIGN.md "Main menu clipboard" figures with the full method (the code test's, with the clamp): `ink` on the paper 13.34; `clipNote` on the paper 5.56, on a key hint 4.80; `ink` on a key hint 11.50 and on the highlighter 11.42; the team markers on the paper 4.11 or better typical and 3:1 or better in every simulation; the ball 6.58; the swatch ring 3.45 or better. Typical figures within 0.01 of DESIGN.md. Where the full method's simulation figures differ from the hand ones, the test holds the full method's and art-director updates DESIGN.md. | A text pair under 4.5, a mark pair under 3, or a typical figure off by more than 0.01. |
| CL23 | The no-gradient check passes (MB16); no `backdrop-filter`, `filter: drop-shadow` or `blur(` in the new CSS; no new font file and no new dependency in `package.json`. | Any of them. |
| CL24 | The game's field paints exactly as before: every existing field, mark, ball and frame test passes unchanged, including MB18 and MB19 (`drawMark`, `drawBall` and `drawBallFlight` with their defaults record the same operations as before this change). | Any game field test moves. |
| CL25 | No element in `#main-menu` scrolls sideways at 1440x900, 1280x720, 1024x600 and 800x536, at 100% and 200% text. At 1440x900 and 1280x720 at 100% the clipboard fits the window with no vertical scroll. At 800x536 at 100% the footer keys are on screen. | Horizontal overflow, a scroll at the two common sizes, or the footer below the fold at 800x536. |
| CL26 | Rows behavior is unchanged: MB20 and MM5 to MM8, MM18, MM20 to MM23 pass as written; five rows, keys 1 to 5, focus on the highlighted row, Tab order rows then nothing else on the sheet. | Any row behavior changes, or a new focus stop. |
| CL27 | docs/ASSETS.md has rows for `menu.board`, `menu.sheet`, `menu.clip`, `menu.cursor` and `menu.diagramKey`, and the `menu.splashArt` row says it is the diagram on the paper. | A missing row (an art-director reject). |
| CL28 | Manual, screenshots reviewed by art-director: the main menu at 1440x900, 1280x720, 1024x600 and 800x536 at 100%, 125% and 200%; at 390x844, 390x664 and 320x568 upright and 844x390 sideways at 100% and 200%; with a save (slots 0 and 1, and a pair with slot 4) and without; the clip open during loading and the frame after the snap; grayscale and the three simulations; a still under reduced motion; a short screen recording of the snap and two loops at 1x. | Not reviewed. |
| CL29 | Playtest: Joseph opens the game cold, with and without a save, on desktop and on his phone, and says whether the menu reads as a clipboard and feels more fun. In the playtest log. | Not run. |

## Tests that assert the old look, and how each changes

None is weakened. Each change follows a rule that moved, and says which.

| Test (file, block) | What it asserts today | Change | Criterion |
|---|---|---|---|
| main-menu-booth.spec.test.ts, MB1 | index.html ships the band on the stage, no field box | The clipboard structure, the clip open, its markup equal to `CLIP_SVG` | CL1 |
| main-menu-booth.spec.test.ts, MB2 | `menuLayout`'s six cases and edges | Replaced by the `clipLayout` and `diagramFit` tables | CL3, CL4 |
| main-menu-booth.spec.test.ts, MB3 | app sets classes from `menuLayout`, refits | Same assertions through `clipLayout`; the band-height case becomes the brand-height and rows-height cases (A, B, J) | CL5 |
| main-menu-booth.spec.test.ts, MB4 | `menuFieldView`, the turned field | Retired with the menu field; replaced by `clipDiagramView` and `diagramBox` | CL13 |
| main-menu-booth.spec.test.ts, MB5, MB6 | the neutral and matchup fields: yard numbers, end zones and names | Retired with the menu field; replaced by the paper paint (no text, no grass colors, rules, ink) and the markers | CL14, CL15 |
| main-menu-booth.spec.test.ts, MB7 | offense alternation, ink, attack left or right | Alternation and ink kept, with `TEAM_MARKER` and `clipInk(null)`; the direction assertion becomes "attacks up" | CL13, CL15 |
| main-menu-booth.spec.test.ts, MB8 | every mark between the offense's 10 and the opponent's 20 | Same check, the diagram box at 40, 34 and 24 yards | CL16 |
| main-menu-booth.spec.test.ts, MB9 | set paths, fade, draw-on, one dotted line in `color.line` | Same rules; strokes are single passes at fill weights, the dotted line is `COLOR.ink` | CL14 |
| main-menu-booth.spec.test.ts, MB10 | the field painted once per size and scene | The rules painted once per size | CL17 |
| main-menu-booth.spec.test.ts, MB12 | the note's words, swatches, `chalk` at rest and selected | Words unchanged; `ink` on the paper; swatch ring `clip-ring` | CL12 |
| main-menu-booth.spec.test.ts, MB14 | `MENU_ENTER`, no animation on the field box, the still frame | `MENU_ENTER` gains the clip; no animation on `.menu-art-col` or the canvas still holds; the still frame is on the paper in `ink` | CL21 |
| main-menu-booth.spec.test.ts, MB15 | boundary band and end zone name figures | Replaced by the clipboard figures | CL22 |
| main-menu-booth.spec.test.ts, MB17 | five rows reachable, footer in the rows column, no sideways scroll | Kept; the sizes are CL25's | CL25, CL26 |
| main-menu-booth.spec.test.ts, Decision 15 and MB13 blocks | the field doesn't move when the note or peek arrives | Kept, for the diagram (its fit and the loop) | CL18 |
| main-menu-booth.spec.test.ts, MB11, MB13 (loop boundary), MB16, MB18, MB19, MB20 | peek, scene timing, no gradient, turn tests, rows | Unchanged | CL15, CL23, CL24, CL26 |
| main-menu.spec.test.ts, "menu.wordmark: ... color.chalk" | the wordmark in `chalk` | `ink` on the paper (inside `.clip-sheet`); size rules unchanged | CL9 |
| main-menu.spec.test.ts, "menu.frame: .main-menu fills the window on flat color.bg with chalk text" | stage and text color | The stage stays flat `color.bg`; the sheet's text color is `ink` | CL7, CL9 |
| main-menu.spec.test.ts, "menu.splashArt has no card" | no border, shadow or fill around the canvas box | Kept as written for `.menu-art-col` and the canvas | CL14 |
| main-menu.spec.test.ts, "MM12 as amended by the booth spec (MB2)" | `menuLayout` cases | Replaced by CL3's table | CL3 |
| main-menu.spec.test.ts, "menu field view: the whole field, turned, and the scene" | turned view and scene | Retired; CL13 | CL13 |
| main-menu.spec.test.ts, "MM16 ... what the splash actually paints" | yard numbers only, `color.line` over `outlineDark` | No text; `ink` (no save) or the two markers (save) | CL14, CL15 |
| main-menu.spec.test.ts, "Live splash", the paint test | no field fills and no text; the ball's flight the only dotted stroke | Kept in spirit: no grass fills, no text, single strokes, the dotted flight in `ink`; the box assertion moves to CL16 | CL14, CL16 |
| front-door.test.ts, "menu.enter's timings ... mirrored in :root" | 400, 200, 240 ms | Adds the clip's 280 and 140 ms | CL21 |
| front-door.test.ts, "the hero wordmark is two lines ... small exactly when menuLayout's band rule doesn't pick the hero" | the class from `menuLayout(...).hero` | From `clipLayout(...).hero` (now also needs regular chrome) | CL5, CL9 |
| prime-time-chunk4.spec.test.ts, "small exactly when menuLayout's band rule doesn't pick the hero" | hero at W of at least (400 + 390) t + 48 | Hero per `clipLayout` (two columns, regular chrome, colW of at least 390 t) | CL3 |
| prime-time-chunk4.spec.test.ts, menu.wordmark sizes, menu.rule, menu.enter CSS | 96 and 56 px, the gold bar, the wordmark's rise | Unchanged; the menu.enter block gains the jaw | CL9, CL21 |
| phone-menus.test.ts, "the field: s from the width less the side insets over 55.3 yards; shown iff at least 30 yards" | the phone field rule | Replaced by `diagramFit` on the sheet's inner width and the two fit steps | CL4, CL19 |
| phone-menus.test.ts, "the portrait view ... line of scrimmage 70% down" | the portrait camera | Retired (the diagram has no camera); CL13 | CL13 |
| phone-menus.test.ts, "the offense attacks up: a home possession swaps the end zones ..." | end zones and inks swap | Retired with the end zones; the markers swap with the offense (CL15) | CL15 |
| phone-menus.test.ts, "menu-mode frames: 16 px plus the side insets ..." | every menu frame's padding | Kept for every menu screen but the main menu; the main menu's board is full bleed | CL6, CL19 |
| phone-menus.test.ts, "the short main menu: brand left, rows right ..." | sideways band | Kept, inside the sheet, rows at the bottom | CL20 |
| phone-menus.spec.test.ts, PH29 and R17 | the 44 px phone wordmark | Unchanged (selector path may gain `.clip-sheet`) | CL9 |
| phone-fit.spec.test.ts, "the App hands the page's k to every canvas it sizes (the field, the menu field and the call board)" | the menu canvas at k | Kept: the diagram canvas at k | CL17 |
| under-the-lights.spec-check.test.ts, `SPEC_COLOR` table and "COLOR has none of the removed color tokens" | the color table typed from DESIGN.md | The ten clipboard colors added to `SPEC_COLOR`; the removed list is unchanged and still passes ("paper" stays absent) | CL2 |
| under-the-lights.spec-check.test.ts, "every var(--gold) in styles.css is on a selected row, card or roster line, or the menu rule" | gold's places | Kept; the paper pressed key's selector is a `.row` selector, and the highlighter is its own token | CL10 |
| under-the-lights.spec-check.test.ts, "main menu: flat color.bg; the accent bar ..." | stage, the bar, `--menu-frame-max`, `--menu-frame-padding` 32 | The bar and `.main-menu` background unchanged; `--menu-frame-padding` is replaced by the chrome variables (`--clip-stage` and the rest) | CL6, CL9 |
| under-the-lights.spec-check.test.ts, contrast blocks | DESIGN.md figures | Adds the clipboard block | CL22 |
| broadcast.spec.test.ts, `COLORS` table and "canvas shadows" (`SHADOW` keys carrier, mark, toast) | the token tables | `COLORS` gains the ten; `SHADOW` is unchanged (the clip's shadow is a color, not a canvas shadow) | CL2 |
| broadcast.spec.test.ts, "no field shadow on the splash either" | the splash paints no shadow | Same assertion on the paper diagram (`shadowBlur` 0 on every draw) | CL14 |
| broadcast.spec.test.ts, Rows blocks (`.row.hl`, `.row::before` ...) | the dark rows | Unchanged: every paper rule is scoped under `.clip-sheet` | CL10 |
| under-the-lights.test.ts, "no shadow on anything that sits on the stage: ... the splash art and the sheet" | no shadows on stage objects | Kept, with `.clip-board` added to the list | CL6 |
| prime-time-chunk1.spec.test.ts, "color.%s has its kebab-case :root variable with the same value" | every `COLOR` key mirrored | Runs over the new keys as written | CL2 |
| selection-scroll.spec-check.test.ts, the main menu cases | pointer, Down and Up scrolling on the main menu | Assertions unchanged; its fake App gains the renamed fields (`brandHeight`, `menuDiagram`) if it reads them | CL26 |

New tests: the clipboard tokens and markers (CL2), the clip's geometry and the index.html markup (CL1, CL8), the paper row CSS (CL10, CL11), the diagram paint (CL14, CL15, CL17), the diagram key (CL18), the phone fit steps (CL19), the entrance (CL21), the contrast figures (CL22), and the field.ts defaults (CL24).

## Art slots

New: `menu.board`, `menu.sheet`, `menu.clip`, `menu.cursor`, `menu.diagramKey`. `menu.splashArt` keeps its id and now draws the diagram on the paper. Reused: `menu.frame`, `menu.wordmark`, `menu.rule`, `menu.enter`, `hud.playMenu*`, `hud.keyHint`, `hud.teamSwatch`, `hud.sideGlyph` (ring-less on the paper), `mark.offense`, `mark.defense`, `ball`, `path.*`.

## Open

1. **The board's tone (Joseph).** Graphite (#2B3240, as written) reads as a current product; a warm hardboard brown reads more like the classic clipboard but older. The build ships graphite; Joseph looks at the CL28 screenshots and picks. A brown would be one token value plus its two contrast figures.
2. **The upright phone's play (Joseph, after CL28).** By my estimate the diagram shows on a 390 by 844 phone and only after both fit steps on a 390 by 664 browser window, and not at 320 by 568. If Joseph wants the play on every phone, the next lever is a smaller minimum (20 yards) or dropping the tagline on phones for good; each is a DESIGN.md change.
3. **Other menu screens (Joseph).** Settings, Controls, Pregame and the franchise screens stay dark. Whether any of them should be on the clipboard is a separate request.
4. **The brightness step (art-director, on CL28).** The white sheet is the brightest surface in the app. If going from it into the dark pregame reads harsh on the recording, the answer is a slightly darker `clipSheet`, not a dimmer game.
5. **Sideways phones with a save (Joseph or art-director).** Measured 2026-12-12 in Chrome at 100% text: with a save, the rows column (Quick play's two-line note, Continue's two-line bug note) needs 318 px after `.fit-rows44`, so the board is 406 px tall in an 844x390 window (16 px over) and 411 px in 667x375 (36 px over); 932x430 fits. `#main-menu` scrolls to the rest. To fit with no scroll, one of: thinner sideways chrome (sheet padding 16/8 and board top 34 instead of 24/16 and 40, about 22 px), Continue's note beside its label sideways (by my estimate about 20 px, not measured), or a vertical scroll accepted as it is. Each is a DESIGN.md change.
