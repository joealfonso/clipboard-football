# M2 addendum: the main menu as a clipboard

Status: draft, revision 2.1, 2026-12-12. Owner: Joseph. Author: art-director. Branch: ace/visual-improvements-a02680. Revision 1 was built in 52db71b. Revision 2 is built in the worktree (not committed) and reads as a clipboard. Revision 2.1 is built in the worktree (not committed), with the lead's rulings of 2026-12-12 on the build (Lead's rulings on the build, below).

How to read this file: Revision 2.1 (first) is the build delta from the built revision 2. Revision 2 (next) is the delta from 52db71b. Revision 1 (last) is the spec 52db71b followed. Where they disagree, the newer one wins. DESIGN.md (Main menu) is the rule over all three.

# Revision 2.1: four gaps in the built revision 2

Source: the lead, 2026-12-12, from screenshots of the built revision 2 at every CL43 size, with and without a save (scratchpad `r2/s-*.png`, `r2/n-*.png`). Four gaps, each with the lead's call: (1) no play and a blank band at 1280x720 and 1366x768 with a save; (2) on sideways phones a two-line wordmark over an empty left half, no play, and a 19 px scroll in keys mode with a save; (3) the phone status line changes height with the input mode; (4) the play's key line is held only with a save. DESIGN.md is amended (its status line lists the sections), and docs/DESIGN_HISTORY.md has the reasons and every replaced line ("the Clipboard, revision 2.1").

One more thing I saw: without a save at 1280x720 and 390x844, the play's bottom marks are cut off at the canvas's lower edge. The play's room shrank after the fit. My read: the layout changes with the input mode (the desktop footer keys and the phone status line come and go with it), and the fit doesn't run again for that. Ruling R21-0 removes the cause, and CL53 checks for it.

## Rulings

- **R21-0. One layout.** The sheet's layout follows the window, the text size and the fonts, and nothing else. The input mode, the save (none, checking, read), the pointer, the highlight and a held finger change words, colors and fills, never a height. Concretely: the desktop footer keys keep their line in touch mode (`visibility: hidden`); the status line holds the same room in both modes; Continue always holds its two-line note room, and on phones Quick play always holds one note line; the key's line is always there when the play is.
- **R21-1. The play on laptops (gap 1).** The compact chrome is slimmer (stage 12, band 56, bottom 12, sheet 16 / 24 / 12) and covers windows up to 899 px tall (regular from 900, not 760; turning still only under 760). The art column's top margin and the rows column's top padding are 16 px (were 24). The fit steps are reordered and one added: (1) rows at 44 px, (2) the tagline hidden, (3) on desktop the footer keys' line removed. The play and its key are centered in their room. The board stays upright at 1280x720, 1366x768 and 1470x823, and the play shows on each with a save (CL54).
- **R21-2. The sideways phone (gap 2).** The board reaches into the bottom inset (DESIGN.md Size; 21 px more paper at 844x390 and 932x430). The wordmark is one line, fitted to its column, 28 to 44 px. The status line holds one line (R21-3). Where the left column is too narrow for the play (667x375), the brand is centered in it.
- **R21-3. The status line on phones (gap 3).** One line in both modes. On the main menu a row's reason never goes into it on a phone (it is on the row, both modes). A longer status shows its first line with an ellipsis; `role=status` keeps the whole text. Desktop: two lines in both modes. I didn't take the lead's example (let it grow into the rows' bottom padding): on a sideways phone the paper has 8 px under the rows, so the second line would print on the board.
- **R21-4. The key's line (gap 4).** Held whenever the play shows, empty and `aria-hidden` without a save. With R21-0 this makes the booth spec's test "Decision 10, 12: ... the play takes the teams at the next loop boundary" true as written.
- **R21-5. The upright phone's step 3** is the wordmark on one line, fitted (as sideways). The 44 px two-line wordmark stays wherever the play fits without it.
- **R21-6. Short desktop windows prefer the play to the upright form.** Under 760 px tall: upright with the play, else turned with the play, else upright without it, else turned without it.
- **R21-8. Lead's rulings on the build (2026-12-12).** (a) Held rooms: without a save, Quick play carries its note "(replaces your saved game)" invisible (`visibility: hidden`, `aria-hidden`) on every form, desktop included, so its height never follows the save at any width or text size; Continue keeps its fixed two-line `bug-slot` room (its note's names aren't known without a save). (b) In a held slot (`bug-slot`, `note-slot`) the label and its note sit together at the top of the row, the key on the label's first line (the cursor arrow with it), the spare height below. (c) CL53 covers the whole loop: every mark is drawn whole at every step, so the play's box is pulled in from the canvas's top and bottom edges by the mark's radius plus 1.5 px, less the 0.6 yd the play keeps on its own (`splashInset`, splash.ts). (d) CL48's gate is 100% and 125% text at the listed sizes 360 px wide and up; what still differs elsewhere is in Open. (e) Franchise's note follows the save check ("checking for a saved franchise", then the stored franchise's short form, its full form, or nothing) and its reason the data: it is one line on every form, cut with an ellipsis (the whole text stays in the button's name), and on a phone the row holds that line (`note-slot`), so the check settling never changes its height.
- **R21-7. Where things go without the play.** Desktop upright: the rows 24 px under the brand, blank paper below the footer. Upright phone: the rows stay at the bottom, the brand is centered in the room above them. Turned, two columns: the brand is centered in the left column; the rows stay at the bottom of theirs.

Fun check: the play is the fun on this screen, and now it shows at every laptop and phone size in CL43 but 800x536, 667x375 and 320x568, where the column is narrower than the play's 290 px minimum. The trade: the footer keys on short laptop windows and a smaller one-line wordmark on short or sideways phones. Both are words the player already has elsewhere (the row keys, the clip and the board say what this is).

## Sketches (revision 2.1)

Desktop 1280x720, with a save, keys mode. Compact chrome. Board 501 by 696, inner box 421 by 600. Steps 1 and 2 (rows at 44 px, tagline hidden); the footer stays. The play 290 by 142 (27 yards), centered.

```
+----------------------------------------------------------------------------------------------------+
| 12 px of stage                                                                                     |
|                       .--------------------------------------------------.                         |
|                       |                  (====lip====)                   |  clip at 0.8, band 56   |
|                       |                 \_____( )_____/                  |                         |
|                       |         (o)=====[=====roll=====]=====(o)         |                         |
|                       | +--------------/______jaw______\---------------+ |                         |
|                       | | CLIPBOARD FOOTBALL                           |:|  44 px, one line        |
|                       | | ====                                         |:|  tagline hidden (step 2)|
|                       | |          --------------------------          |:|  16 px gap              |
|                       | |            X   X   X  X   X  X  X            |:|  the play, 290 by 142   |
|                       | |          =====O==O==O==O==O========          |:|                         |
|                       | |          --------------------------          |:|                         |
|                       | |          (O) Gales  (X) Prospectors          |:|  key line (always held) |
|                       | |   [1] Quick play   replaces your saved game  |:|  16 px gap; rows 44     |
|                       | |-> [2] Continue     # Gales 0, # Prospectors  |:|                         |
|                       | |                    0, 1st 15:00              |:|                         |
|                       | |   [3] Franchise                              |:|                         |
|                       | |   [4] Settings                               |:|                         |
|                       | |   [5] Controls                               |:|                         |
|                       | |   status line, two lines held                |:|                         |
|                       | |   [Arrows] Move   [Enter] Pick               |:|  footer (hidden, held,  |
|                       | +----------------------------------------------+:|  in touch mode)         |
|                       |   :::::::::::::::::::::::::::::::::::::::::::::::|                         |
|                       '--------------------------------------------------'                         |
| 12 px of stage                                                                                     |
+----------------------------------------------------------------------------------------------------+
```

Sideways phone 844x390 (insets 47 left and right, 21 bottom), with a save, either mode. Board 738 by 378 (its bottom 6 px from the window's, in the inset), inner box 654 by 346; left column 318, rows column 320. No fit step. Wordmark one line at 40 px. The play 290 by 179 (34 yards), centered in the room under the brand.

```
+----------------------------------------------------------------------------------------------------+
| 6 px of stage                                                                                      |
|     .--------------------------------------------------------------------------------------.     |
|     |     +----------------------------------------------------------------------------+   |     |
|     |     | CLIPBOARD FOOTBALL (40 px)               [1] Quick play                     |:  |     |
|     |     | ====                                         replaces your saved game       |:  |     |
|     |     | Call the plays. The X's and O's          [2] Continue                       |:  |     |
|     |  o  | run them.                                    # Gales 0, # Prospectors 0,    |:  |     |
|     | (|=]> ------------------------------               1st 15:00                      |:  |     |
|     | (O=]>   X   X  X   X  X  X   X   X          [3] Franchise                      |:  |     |
|     | (|=]> =====O==O==O==O==O============         [4] Settings                       |:  |     |
|     |  o  | ------------------------------         [5] Controls                       |:  |     |
|     |     | (O) Gales  (X) Prospectors             status line, one line              |:  |     |
|     |     +----------------------------------------------------------------------------+:  |     |
|     |      ::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::  |     |
|     '--------------------------------------------------------------------------------------'     |
| 6 px of stage (the board's bottom inside the 21 px home-indicator inset; the paper's text clears it) |
+----------------------------------------------------------------------------------------------------+
```

## Fit rule changes

### Constants (`CLIPBOARD`, clipboard.ts)

```ts
regularFromHeight: 900,   // was 760: the regular chrome
turnBelowHeight: 760,     // new: a desktop window under this may turn (was regularFromHeight's second job)
chrome.compact: { stage: 12, band: 56, side: 16, bottom: 12, radius: 20, sheet: { top: 16, side: 24, bottom: 12 }, clipScale: 0.8 },
playGap: 16,              // new: the art column's top margin and the rows column's top padding (upright, one column)
noPlayGap: 24,            // new: desktop upright without the play, the rows column under the brand
wordmarkFit: { max: 44, min: 28 },  // new: the fitted one-line wordmark
```

Everything else in `CLIPBOARD` is unchanged (regular, phone and phoneTurned chrome, the clip, the columns, `diagram`). The compact clip sits 56 − 64 × 0.8 = 4.8 px from the board's top edge (8.8 before).

### `boardBox`

One change, on phones only: the board may reach into the bottom inset.

```
bottomPad = upright ? c.bottom : c.side
extra     = device is a phone ? max(0, insets.bottom - (c.stage + bottomPad + c.sheet.bottom)) : insets.bottom   // desktop insets are 0
availH    = floor(windowHeight - 2 * c.stage - insets.top - extra)
```

Desktop stays as it was (its insets are 0). The chrome is `regular` at `windowHeight >= 900`, else `compact`.

Worked cases (exact; they replace CL32's table):

| Case | Window | Insets t r b l | Device, form | Chrome | Board w by h | Sheet w by h | Inner w by h |
|---|---|---|---|---|---|---|---|
| P1 | 1440x900 | 0 | desktop, upright | regular | 613 by 852 | 573 by 760 | 517 by 716 |
| P2 | 1280x720 | 0 | desktop, upright | compact | 501 by 696 | 469 by 628 | 421 by 600 |
| P3 | 1920x1080 | 0 | desktop, upright | regular | 720 by 1000 | 680 by 908 | 624 by 864 |
| P4 | 600x900 | 0 | desktop, upright | regular | 552 by 767 (width-limited) | 512 by 675 | 456 by 631 |
| P5 | 1440x899 | 0 | desktop, upright | compact | 630 by 875 | 598 by 807 | 550 by 779 |
| P6 | 1366x768 | 0 | desktop, upright | compact | 536 by 744 | 504 by 676 | 456 by 648 |
| P7 | 1470x823 | 0 | desktop, upright | compact | 575 by 799 | 543 by 731 | 495 by 703 |
| T1 | 1024x600 | 0 | desktop, turned | compact | 1000 by 576 | 928 by 544 | 880 by 516 |
| T2 | 800x536 | 0 | desktop, turned | compact | 776 by 512 | 704 by 480 | 656 by 452 |
| T3 | 1600x600 | 0 | desktop, turned | compact | 1152 by 576 (2 to 1 cap) | 1080 by 544 | 1032 by 516 |
| U1 | 390x844 | 47 0 34 0 | upright phone | phone | 374 by 781 | 350 by 711 | 326 by 681 |
| U2 | 320x568 | 0 | upright phone | phone | 304 by 552 | 280 by 482 | 256 by 452 |
| U3 | 390x664 | 0 | upright phone | phone | 374 by 648 | 350 by 578 | 326 by 548 |
| U4 | 390x844 | 47 0 40 0 | upright phone | phone | 374 by 777 (extra 4) | 350 by 707 | 326 by 677 |
| S1 | 844x390 | 0 47 21 47 | sideways phone | phoneTurned | 738 by 378 | 682 by 362 | 654 by 346 |
| S2 | 667x375 | 0 | sideways phone | phoneTurned | 655 by 363 | 599 by 347 | 571 by 331 |
| S3 | 932x430 | 0 59 21 59 | sideways phone | phoneTurned | 802 by 418 | 746 by 402 | 718 by 386 |

Edges: regular at 900, compact at 899 (P1 against P5: the compact board is the bigger one, as before); the width clamp (P4); the 2 to 1 cap (T3); the bottom-inset reach (U1 extra 0, U4 extra 4); a phone's form fixed by its device. U4 is a made-up inset, there only for the edge.

### `sheetColumns`

Unchanged; the cases move with the boards (they replace CL33's): T1 at 100%: two, colW 440. T2 at 100%: two, colW 216. T2 at 125%: one, colW 640. T1 at 150%: two, colW 240. T1 at 200%: one, colW 640. S1 (side 320): two, colW 318. S2 (side 320): two, colW 235. S3 (side 341.88): two, colW 360.12. Edge at 100% on desktop: 640 is two, 639 is one.

### The ladder (replaces revision 2's)

```
device = upright phone | sideways phone | desktop
forms  = upright: [upright]; sideways: [turned]; desktop, height >= 760: [upright]; desktop, height < 760: [upright, turned]
K      = sideways ? 2 : 3
steps(k): .fit-rows44 when k >= 1; .fit-tagline when k >= 2;
          k >= 3: desktop .fit-footer (the footer keys' line removed); upright phone .fit-wordmark
          then fitWordmark(frame)                                   // the wordmark's size depends on the steps
A, with the play:    for form in forms: apply(form); for k in 0..K: steps(k); showPlay(true)
                       if not overflow() and (fit = measurePlay()): place(fit); done
B, without the play: for form in forms: apply(form); for k in 0..K: steps(k); showPlay(false)
                       if not overflow(): place(null); done
C, nothing fits:     apply(sideways ? turned : upright); steps(K); showPlay(false); place(null)   // the board grows; the menu scrolls
```

- `measurePlay()`: `diagramFit(art column width, art column height - (keyGap + keyLine))`, the key's line always counted (it is always there with the play, R21-4).
- `place(fit)`: as built, plus a vertical offset: `--diagram-y = floor((art column height - (fit.height + keyGap + keyLine)) / 2)`, the canvas at `--diagram-y` and the key `keyGap` under it, in both forms.
- `fitWordmark(frame)`: as built (one line when it fits at 44), plus: on a sideways phone, or on an upright phone with `.fit-wordmark`, it measures the wordmark's one-line width at 44 px once and sets `--wordmark-size` to `clamp(28, floor(44 * column width / that width), 44)` px with `.one-line`; if 28 doesn't fit, it clears both (44 px, two lines). Elsewhere it clears `--wordmark-size`.
- The ladder's inputs are the window, the insets, the text size, the fonts and the save-independent DOM (R21-0). It never reads `inputMode`, `hasSave`, `peek`, `checking`, the highlight, the pointer or `.holding`.
- It runs after every build as before (resize, text-size change, `document.fonts.ready`), but not for a change of input mode or the save check settling, because neither changes a height. One exception: when the save is read and Continue's note is taller than its held two lines (the longest names on the narrowest phones), it runs once more.

### Estimates (CL44 measures them)

At 100% text, the same with and without a save and in both modes (R21-0). How I modeled the content: desktop brand 95 px on one wordmark line (60 with the tagline hidden, 41 more on two lines); desktop rows column 363 (339 at 44 px rows, 299 with the footer removed); phone rows column 333 (305 at 44 px rows); the play's block 16 + 26 for the key + 16.

| Size | Form | Steps on | The play |
|---|---|---|---|
| 1920x1080 | upright | none | 481 by 348, 40 yards |
| 1470x823 | upright | none | 290 by 184, 35 yards |
| 1440x900 | upright | none | 290 by 200, 38 yards |
| 1366x768 | upright | none | 290 by 131, 25 yards |
| 1280x720 | upright | 1, 2 | 290 by 142, 27 yards (step 3 holds about 40 px more in reserve) |
| 1024x600 | turned, two columns | none | 440 by 318, 40 yards |
| 800x536 | turned, two columns | none | none (column 216); brand centered |
| 430x932 | upright | none | 366 by 265, 40 yards |
| 390x844 | upright | 1 | 290 by 152, 29 yards |
| 360x740 | upright | 1, 2 | 290 by 158, 30 yards |
| 375x667 | upright | 1, 2, 3 | 290 by 131, 25 yards |
| 390x664 | upright | 1, 2, 3 | 290 by 126, 24 yards (marginal) |
| 320x568 | upright | 1, 2 | none (column 256); brand centered above the rows |
| 932x430 | turned | none | 344 by 249, 40 yards |
| 844x390 | turned | none | 290 by 179, 34 yards |
| 667x375 | turned | 1 | none (column 235); brand centered |

## Exact changes by file (from the built revision 2)

### `packages/app/src/ui/clipboard.ts`

`CLIPBOARD` as above; `boardBox` as above (the `extra` term and the 900 threshold). `sheetColumns`, `diagramFit`, `diagramBox`, the clip and the cursor unchanged.

### `packages/app/src/styles.css`

- `:root` compact chrome: `--clip-stage: 12px`, `--clip-band: 56px`, `--clip-board-bottom: 12px`, `--clip-sheet-top: 16px`, `--clip-sheet-bottom: 12px` (side, radius, sheet side and scale unchanged). The regular block's media query becomes `@media (min-height: 900px)`.
- Phones, the frame's bottom padding: `calc(var(--clip-stage) + max(0px, var(--safe-bottom) - (var(--clip-stage) + <bottom pad> + var(--clip-sheet-bottom))))`, where `<bottom pad>` is `var(--clip-board-bottom)` on `html.layout-stacked` and `var(--clip-board-side)` on `html.layout-short`. Top and side insets as built.
- The art column's `margin-top` and the rows column's `padding-top` (upright and one column): 16 px. The canvas at `top: var(--diagram-y)`; the key at `top: calc(var(--diagram-y) + var(--diagram-h) + 8px)`.
- `.diagram-key`: always in the art column, `height` one `type.small` line at the text scale and at least 14 px, whether it is empty or not.
- Without the play (`.no-art`): `html:not(.layout-stacked):not(.layout-short) .menu-frame.splash:not(.turned).no-art .menu-rows-col { margin-top: 24px }` (desktop upright: rows under the brand); `html.layout-stacked .menu-frame.splash.no-art .menu-brand { justify-content: center }` with the brand taking the room above the rows; turned two columns `.no-art .menu-brand { justify-content: center }`.
- Fit steps: `.fit-rows44` (unchanged rules), `.fit-tagline` (unchanged), new `.fit-footer .footer { display: none }` (desktop), new `.fit-wordmark` (no CSS of its own; `fitWordmark` reads it).
- The wordmark: `font-size: var(--wordmark-size, var(--menu-title-size))`; still no `--text-scale` term.
- Footer keys on the main menu in touch mode: `html.input-touch .menu-frame.splash .footer { visibility: hidden }` in place of the rule that removes it, so its line holds.
- Status: `.clip-sheet .status { min-height: calc(2 * 1.4em) }` stays for desktop. Phones, both modes: `html.layout-stacked .clip-sheet .status, html.layout-short .clip-sheet .status { height: 1.4em; min-height: 1.4em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }`. The `html.layout-stacked.input-touch` rule goes.
- Held note room: Continue's `bug-slot` rule unchanged; new `.notes-under .note-slot { min-height: <the row's padding plus its label line plus one note line, at the text scale> }`, written like the built `bug-slot` rule for notes under the labels with one note line in place of two. The label line is counted as 22.1 px (17 px at 1.3), and under `.fit-rows44` the held slots' padding is 8 px. Quick play's invisible note: `.clip-sheet .row .note.note-ghost { visibility: hidden }`. Held slots top-aligned (R21-8 b): `align-items: flex-start; align-content: start` (on phones `html.layout-stacked .rows.notes-under > .row.bug-slot, ... .note-slot`), the key `margin-top: calc((22.1px - 24px) * var(--text-scale) / 2)`, the arrow at `calc(<the row's top padding> + 11.05px * var(--text-scale))` when a held slot is highlighted. Continue's mini bug groups `vertical-align: top`, so each note line is one `type.note` line. Franchise's one line (R21-8 e): `.clip-sheet .row.note-hold > .note, .clip-sheet .row.note-hold > .reason { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis }`.

### `packages/app/src/ui/app.ts`

- `splashRows`: Continue gets `bug-slot` always on the main menu (drop the `hasSave && storage && !checking` condition). On a phone Quick play gets `note-slot`. Without its note, Quick play gets `<span class="note note-ghost" aria-hidden="true">(replaces your saved game)</span>` on every form (the text is `QUICK_PLAY_SAVE_NOTE`, screens.ts). Franchise gets `note-hold` on every form and `note-slot` on a phone.
- `pick`: on a phone's main menu a press on an off row sets no status (its reason is on the row, CL51).
- `splashBrand`: the art column always holds `.diagram-key` (`aria-hidden`), with or without a save.
- `statusParts`: on the main menu on a phone, no off-row reason in either mode (`this.phone() && (this.inputMode === "touch" || held || this.splashScreen())`). Other screens unchanged.
- `fitClipboard`: the ladder above (forms, K, the step classes, the two passes across forms, `fitWordmark` after each step change, the key's line always counted, `--diagram-y`).
- `fitWordmark`: the fitted size, as above.
- Whatever reruns the fit on an input-mode change or on the save check settling stops doing so (R21-0); after the peek lands, one refit if Continue's row is taller than its held room.
- `drawMenuArt`: unchanged. With an unchanged fit, the save's arrival hands the teams to the running loop at its next boundary (Decision 12), as the booth test expects.

### Not touched

index.html, tokens.ts, splashSim.ts, field.ts, layout.ts, the clip's SVG. splash.ts gains `splashInset` and `splashPlay` runs the play in the pulled-in box (R21-8 c); screens.ts exports `QUICK_PLAY_SAVE_NOTE`. docs/ASSETS.md: no row changes (`menu.board`, `menu.sheet`, `menu.clip` and `menu.diagramKey` are drawn the same; the key's row may add "its line held whenever the play shows").

## Acceptance criteria (revision 2.1)

11 of revision 2's criteria are amended (CL5, CL10, CL32, CL33, CL34, CL38, CL39, CL40, CL41, CL43, CL44) and 7 are new (CL48 to CL54). The rest hold as written. With these, 44 criteria are in force: CL1 to CL29 as revision 2 left them (19), CL30 to CL47 (18), CL48 to CL54 (7).

Amended:

- **CL5**: the CSS media query that picks the regular chrome is `min-height: 900px`, equal to `CLIPBOARD.regularFromHeight`; the ladder's turning test uses `CLIPBOARD.turnBelowHeight` (760). Refit triggers: resize, text size, `document.fonts.ready`, and once when the peek's note outgrows its held room; not an input-mode change and not the save check settling.
- **CL10**: as written, except that `.fit-rows44` is now fit step 1 (44 px rows, 4 px apart).
- **CL32**: `boardBox` gives exactly the 17 cases in the 2.1 table and its edges (900/899; the width clamp; the 2 to 1 cap; the bottom-inset reach, U1 and U4; a phone's form fixed by its device).
- **CL33**: `sheetColumns` gives exactly the 2.1 cases and the 640/639 edge.
- **CL34**: as written, with the 2.1 compact set in `:root`, the 900 px media query, and on phones the frame's bottom padding by the `extra` formula (the stage margin alone at the iPhone insets in U1 and S1).
- **CL38**: the ladder, in DOM tests with measured rects: (a) the play with no step when everything fits; (b) steps in the order rows 44, tagline, then the footer (desktop) or the fitted wordmark (upright phone), none past step 2 on a sideways phone, and the first count that fits with the play is kept; (c) a desktop window under 760 px keeps the upright board when it shows the play, turns when only the turned board shows it, and without the play anywhere takes upright, then turned, with the fewest steps; (d) a desktop window 760 px or taller never turns; upright phones never turn and sideways phones always do; (e) when nothing fits, every step on, no play, the board taller than `--board-h`; (f) no step class left on that the outcome didn't need; (g) the ladder's result is the same whatever `inputMode`, `hasSave`, `peek` and `checking` are (it reads none of them).
- **CL39**: as written, plus the play-and-key block centered in its room's height on a whole pixel (`--diagram-y`) in both forms, 16 px gaps, and the R21-7 placements without the play (desktop upright rows 24 px under the brand; upright phone brand centered over bottom rows; turned brand centered in its column).
- **CL40**: 44 px on desktop, on upright phones without step 3, and in the turned form on desktop. On sideways phones, and on upright phones with `.fit-wordmark`: one line at `clamp(28, floor(44 * column / one-line width at 44), 44)` px. No `--text-scale` term in any case.
- **CL41**: as written for the pointer, the highlight and a held finger, and: the status line's min-height is two lines on desktop in both modes, and one line, `nowrap` with an ellipsis, on phones in both modes; on a phone the main menu's status never carries an off row's reason.
- **CL43**: no horizontal scroll anywhere and no vertical scroll in `#main-menu`, at 100% text, at every listed size, with and without a save, in keys mode and in touch mode (each of the four), with Continue off and highlighted on desktop. The list adds 1470x823 to the desktop sizes. 125%, 150%, 200% and the 320x480 floor as written.
- **CL44**: the measured form, steps and play at every row of the 2.1 estimates table, reported in the PR. A play that doesn't show where the table has one goes to art-director, except at the three CL54 sizes, where it fails CL54.

New:

| # | Criterion | How it fails |
|---|---|---|
| CL48 | One layout (R21-0): at every CL43 size 360 px wide and up, at 100% and 125% text (R21-8 d), switching the input mode both ways, the save check settling, and a first save written and read (with the CL43 save's names), each leave the board's rect, every fit class, `--wordmark-size`, the play's fit and `--diagram-y`, and every row's height unchanged. | Any of them changes. |
| CL49 | The key's line: whenever the play shows, `.diagram-key` is in the art column, `aria-hidden`, with the same height empty and filled, and it is counted in `measurePlay`. The booth test "Decision 10, 12: a first save written while the main menu is up" passes as written. | No key element without a save, a height that changes when the teams arrive, or a loop restart on the save's arrival. |
| CL50 | Held note room: Continue has `bug-slot` on the main menu with no save, while checking and with a save; on a phone Quick play and Franchise have `note-slot`, and Franchise's note or reason is one line (`note-hold`) on every form, so its row's height is the same while the save is checked and after, with no franchise, a short or a full note; without a save Quick play carries its note invisible and `aria-hidden` on every form, and its row's height is the same with no save and with one. In a held slot the label and note are at the top, the key on the label's first line. | A row whose height changes with the save at a CL43 size with the CL43 save. |
| CL51 | Phone status: one line in both modes, never more; a status wider than its line is cut with an ellipsis and the `role=status` element holds the whole text; on the main menu no off-row reason in it in either mode. Every status the main menu sets fits one line 256 px wide at 100% text (measured in the browser; report the longest). | A two-line phone status, a reason in it, or a main-menu status that is cut at 100%. |
| CL52 | Desktop footer keys: in touch mode `visibility: hidden` with their line held (the rows don't move when the mode changes); with `.fit-footer`, removed in both modes; never on a phone's main menu. | The footer's line comes and goes with the input mode. |
| CL53 | The play is never clipped: every mark is drawn whole at every step of every loop (a unit test over seeds at 24 to 40 yards and the smallest scale, and the browser harness sampling the canvas's edge rows through whole loops), and at every CL43 size, in every state CL48 lists, the art column's height is at least `--diagram-y` plus the canvas's height plus 8 plus the key's line, and the canvas's box is inside the art column's box. | A mark cut off at the canvas's edge, as in the revision 2 screenshots `n-1280x720` and `n-390x844`. |
| CL54 | The play shows, with a save and without, in both modes, at 100% text, on an upright board at 1280x720, 1366x768 and 1470x823 (desktop, no insets). Measured in the browser. | No play, or a turned board, at any of the three. |

## Tests that move (revision 2.1)

None is weakened. Each change follows a rule that moved.

| Test (file, block) | Change | Criterion |
|---|---|---|
| main-menu-booth.spec.test.ts, MB2 (CL32): "boardBox gives the spec's fifteen worked cases exactly" and "the edges: regular at 760 tall, compact at 759 ..." | The 17 cases of the 2.1 table; edges 900/899, U1 and U4 | CL32 |
| main-menu-booth.spec.test.ts, MB2 (CL33) "sheetColumns gives the spec's eight cases" | The 2.1 cases | CL33 |
| main-menu-booth.spec.test.ts, MB3 "a text-size change refits: 1024x600 ... (800 + 40 + 200 > 868)" | Same outcome; the inner width in its words is 880 | CL33 |
| main-menu-booth.spec.test.ts, MB17 "rows reachable, footer shown" | Footer shown unless `.fit-footer` is on at the size it uses; in touch mode held (`visibility: hidden`), not removed | CL52 |
| main-menu-booth.spec.test.ts, "Decision 10, 12: a first save written while the main menu is up" | No change: it should pass as written | CL49 |
| main-menu.spec.test.ts, "MM12 ...: P1 and P2" | P2 is 501 by 696 | CL32 |
| main-menu.spec.test.ts, "every font size set in the menu frame scales with var(--text-scale) ..., except the main menu's wordmark, a fixed 44 px" | The exception reads `var(--wordmark-size, var(--menu-title-size))`, still with no text-scale term | CL40 |
| clipboard-menu.spec-check.test.ts, "CL34: the desktop chrome in :root is the compact set" | The 2.1 compact set; the 900 px media query | CL34, CL5 |
| clipboard-menu.spec-check.test.ts, "CL34: on phones the board is never full bleed ..." | The bottom padding by the `extra` formula | CL34 |
| clipboard-menu.spec-check.test.ts, CL38 (a) to (g) and "the steps in CSS, on every form ..." | The 2.1 order and step 3, the passes across forms, the 760 turn test on `turnBelowHeight`, (g) on the input mode and the save; `.fit-footer` in CSS | CL38 |
| clipboard-menu.spec-check.test.ts, "CL39: upright the play is centered across its column ..." and "CL33 CSS: turned, two columns ..." | Add `--diagram-y`; the no-play placements | CL39 |
| clipboard-menu.spec-check.test.ts, "no save: the loop gets no teams ..., and there is no key" | No save: no teams, and the key's line is there, empty and `aria-hidden` | CL49 |
| clipboard-menu.test.ts, "the main menu's status line holds two of its lines (calc(2 * 1.4em)), one on a touch phone ..." | Two on desktop in both modes; one, nowrap, on every phone in both modes | CL41, CL51 |
| clipboard-menu.test.ts, "the ladder never reads the pointer, the highlight, a held finger or the status line" | Adds the input mode and the save | CL38, CL48 |
| clipboard-menu.test.ts, "holding a row re-renders the status line (an off row's reason follows the hold)" | On a phone's main menu the held row's reason is on the row, not the status line; desktop unchanged | CL51 |
| clip-fake-layout.ts (the tests' fake layout) | Models `.fit-footer`, `.fit-wordmark`, `--wordmark-size`, the key's held line and the held note rooms | CL38 |
| phone-menus.test.ts, "the play: diagramFit on the sheet's inner width (boardBox ...)" and "the main menu on a phone (revision 2, CL34) ..." | The bottom-inset reach; 16 px gaps | CL32, CL34 |
| phone-menus.spec.test.ts, "desktop's main menu takes the same 44 px ..." and PH29, R17 | Desktop holds; phones: 44 px except the fitted cases (sideways, upright `.fit-wordmark`) | CL40 |
| under-the-lights.spec-check.test.ts, the main menu chrome line | The 2.1 compact set | CL34 |

New tests: the CL48 invariance sweep (fake layout: flip `inputMode`, `hasSave`, `peek`, `checking`, compare the fit's outputs), CL49 to CL52 in DOM tests, CL53 as a fake-layout check plus the browser harness, CL54 and CL43's mode and save cross in the browser harness.

## Open (revision 2.1)

1. **Joseph**, on the built 2.1 with CL46's screenshots: the play's size on his laptop (about 290 by 184 at 1470x823, smaller than the landscape version's), and the footer keys leaving the sheet on short laptop windows.
2. **Art-director**, on CL46: the fitted one-line wordmark on sideways and short upright phones, and the centered brand at 667x375, 800x536 and 320x568.
3. If CL54 fails by a few px at 1280x720 in the browser, the next lever is the compact chrome's sheet top (16 to 12), not a smaller play scale. Come back to art-director first.
4. **Still open after R21-8 (measured 2026-12-12 in the browser, outside CL48's gate).** Continue's note with a save is longer than its two held lines at 320x568 (three lines, its row 101 px against 80, so the fit adds `.fit-wordmark` with a save and not without), and at 150% and 200% text at 390x844, 844x390 and 1440x900 (at 150% on 390x844 the row is 144 px against 112). The layout there follows the save. A fix is a Continue ghost with the save's names, which aren't known without a save, or a taller fixed room; art-director's call.
5. **The shortest boxes (24 to 28 yards):** a play whose picture is taller than its box is centered in it (fitShift), and what still runs past an edge is now drawn up to the edge (R21-8 c): on those plays the backfield or the deepest routes sit flat along the canvas's edge. Seen as part of CL53's fix, not reviewed by art-director.
6. **Sideways:** the marks keep a 1 yard margin to the canvas's sides (the 55.3 yard width), less than a 14 px mark's radius at 5.25 px a yard; over 120 seeds at 27 yards, 9 of 447,348 mark positions cross the right edge by 0.05 px. Not fixed.
7. **320x480 floor:** with classic (always-on) scrollbars the vertical scrollbar takes 15 px, so the 304 px board plus its 8 px margin scrolls sideways by 7 px. Overlay scrollbars (phones) don't. Not fixed.



# Revision 2: the upright clipboard

Source: Joseph, 2026-12-12, on the built screen: "it should be like a clipboard". DESIGN.md was amended the same day (Principles 1, 4 and 6, the clipboard tokens, How depth works, Elevation, Contrast checks, Typography, the Main menu section, Banned looks, Still open); the record, with every replaced line, is in docs/DESIGN_HISTORY.md under "the Clipboard, revision 2".

## Why the built one doesn't read

I checked the lead's read of the screenshots against the built CSS and it holds:

- Shape. `.menu-frame.splash` is `min(1040px + 2 * stage, 100%)` wide and the board as tall as its content, so on a laptop the object is a landscape slab nearly the size of the window. A clipboard is upright.
- Material. Graphite (#2B3240) is 1.51 against the stage, so the board needed a hairline ring to show at all: a ring around a dark frame is a bezel.
- Clip. 200 by 64 units, a plate, a roll and a jaw. No lever, lip, rivets or hang hole, which are the parts that make a clip a clip, so it reads as a tab.
- Phones. The board is full bleed with an 8 px rim (`html.layout-stacked .menu-frame.splash`), so the phone shows a white sheet and almost no board.

## Goal

Someone glancing at the screen says "that's a clipboard" before reading a word, on a laptop, a big monitor, an upright phone and a sideways phone. Everything the menu does stays as built: the five rows and their labels, notes, reasons, keys, focus order, opening highlight, pointer and touch rules, the Continue note, the storage and status lines, the save peek, the play's drawing, markers, loop and key, the snap, the seven-choice cap, text size 100% to 200%, reduced motion.

## Fun check

What the player should feel: "that's my clipboard, and the game is ready." The fun is recognition: the hardboard brown, the clip with a lip for your thumb and a hole to hang it on a hook, the sheet with another sheet under it, the clip snapping shut on the paper when the game is ready, and the board turned on its side when you turn the phone. The snap, the marker play and the sliding cursor are unchanged, so the screen gains no motion. Left out on purpose: a board that drops in on first show (the first paint is already the board, so it would run at page load, before the in-game reduced-motion setting is known); printed form lines and words (Decision R2-6); a wood texture (banned); a hero-size wordmark (it would take the play's room). The cost: on a portrait sheet the play gets only the room the title and the calls leave, so on most laptop windows it is smaller than in the built version, and under about 800 px of height with a save it is gone (Open R2-1).

## Sketches

Not to scale: type in ASCII is wider than the real type, so the boards look squarer than their 0.72. The figures in the notes are the real ones; the play's size and the form at each size are my estimates from the built rows' measured height (360 px on desktop with a save, 318 px on a sideways phone after the 44 px step). The build measures them (CL44).

Desktop, 1440 by 900, 100% text, with a save, keyboard mode. Upright, regular chrome. Board 613 by 852, the paper's inner box 517 by 716. The play fits with no fit step: 290 by 152, 29 yards.

```
+----------------------------------------------------------------------------------------------------+
| stage: flat color.bg, about 413 px each side of the board, 24 px above and below                   |
|                       .--------------------------------------------------.                         |
|                       |                 (=====lip=====)                  |  lip, rolled edge       |
|                       |                \______( )______/                 |  lever, hang hole       |
|                       |     (o)=======[=======roll=======]=======(o)     |  plate, rivets, roll    |
|                       | +-------------/_______jaw_______\--------------+ |  jaw grips the paper    |
|                       | | CLIPBOARD FOOTBALL                           |:|  44 px, ink, one line   |
|                       | | ====                                         |:|  gold bar               |
|                       | | Call the plays. The X's and O's run them.    |:|  tagline                |
|                       | |                                              |:|                         |
|                       | |          --------------------------          |:|  the play, 290 by 152,  |
|                       | |            X   X   X  X   X  X  X            |:|  29 yards, centered     |
|                       | |          =====O==O==O==O==O========          |:|                         |
|                       | |            ^      O      ^    O              |:|                         |
|                       | |          --------------------------          |:|                         |
|                       | |          (O) Lanterns  (X) Herons            |:|  diagram key            |
|                       | |                                              |:|  blank paper            |
|                       | |                                              |:|                         |
|                       | |   [1] Quick play   replaces your saved game  |:|  rows at the bottom     |
|                       | |-> [2] Continue     # Lanterns 7, # Herons 10,|:|  highlighter, arrow     |
|                       | |                    2nd 14:53                 |:|                         |
|                       | |   [3] Franchise                              |:|                         |
|                       | |   [4] Settings                               |:|                         |
|                       | |   [5] Controls                               |:|                         |
|                       | |   status line, two lines held                |:|                         |
|                       | |                                              |:|                         |
|                       | |   [Arrows] Move   [Enter] Pick               |:|  footer keys            |
|                       | +----------------------------------------------+:|                         |
|                       |   :::::::::::::::::::::::::::::::::::::::::::::::|  the sheet under it     |
|                       '--------------------------------------------------'                         |
|                                                                                                    |
+----------------------------------------------------------------------------------------------------+
```

Desktop, 1280 by 720, 100% text, with a save, keyboard mode. Upright, compact chrome (clip at 0.8). Board 495 by 688, inner box 415 by 576. No play: the title and the calls leave about 42 px, and the fit steps can't make 151 (24 yards and the key). No fit step stays on. Without a save, by my estimate, the play shows after both steps at about 290 by 131.

```
+----------------------------------------------------------------------------------------------------+
| stage: flat color.bg, about 392 px each side, 16 px above and below                                |
|                       .--------------------------------------------------.                         |
|                       |                  (====lip====)                   |                         |
|                       |                 \_____( )_____/                  |  clip at 0.8            |
|                       |         (o)=====[=====roll=====]=====(o)         |                         |
|                       | +--------------/______jaw______\---------------+ |                         |
|                       | | CLIPBOARD FOOTBALL                           |:|  44 px, one line        |
|                       | | ====                                         |:|                         |
|                       | | Call the plays. The X's and O's run them.    |:|                         |
|                       | |                                              |:|  blank paper: no room   |
|                       | |                                              |:|  for the play           |
|                       | |   [1] Quick play   replaces your saved game  |:|                         |
|                       | |-> [2] Continue     # Lanterns 7, # Herons 10,|:|                         |
|                       | |                    2nd 14:53                 |:|                         |
|                       | |   [3] Franchise                              |:|                         |
|                       | |   [4] Settings                               |:|                         |
|                       | |   [5] Controls                               |:|                         |
|                       | |   status line, two lines held                |:|                         |
|                       | |                                              |:|                         |
|                       | |   [Arrows] Move   [Enter] Pick               |:|                         |
|                       | +----------------------------------------------+:|                         |
|                       |   :::::::::::::::::::::::::::::::::::::::::::::::|                         |
|                       '--------------------------------------------------'                         |
+----------------------------------------------------------------------------------------------------+
```

Upright phone, 390 by 844 (insets 47 top, 34 bottom), 100% text, with a save, touch mode (no resting highlight, no arrow, no footer keys). Phone chrome (clip at 0.7). Board 374 by 747, inner box 326 by 647. The play shows after fit step 1 (the tagline visually hidden): 290 by 126, 24 yards, centered 18 px in.

```
+--------------------------------------------+
| top inset (47) + 8 px of stage             |
| .----------------------------------------. |
| |              (===lip===)               | |
| |              \___( )___/               | |
| |      (o)====[====roll====]====(o)      | |
| | +----------/_____jaw_____\-----------+ | |
| | | CLIPBOARD                          |:| |   44 px, two lines in 326
| | | FOOTBALL                           |:| |
| | | ====                               |:| |   tagline visually hidden (step 1)
| | |                                    |:| |
| | |      ------------------------      |:| |   the play, 290 by 126,
| | |        X  X   X  X  X   X  X       |:| |   24 yards, centered
| | |      ====O==O==O==O==O=======      |:| |
| | |      ------------------------      |:| |
| | |      (O) Lanterns  (X) Herons      |:| |
| | |                                    |:| |
| | |   [1] Quick play                   |:| |   rows at the bottom,
| | |       replaces your saved game     |:| |   notes under the labels
| | |   [2] Continue                     |:| |
| | |       # Lanterns 7, # Herons 10,   |:| |
| | |       2nd 14:53                    |:| |
| | |   [3] Franchise                    |:| |
| | |   [4] Settings                     |:| |
| | |   [5] Controls                     |:| |
| | |   status line (one line, touch)    |:| |
| | +------------------------------------+:| |
| |   :::::::::::::::::::::::::::::::::::::| |
| '----------------------------------------' |
| 8 px of stage + bottom inset (34)          |
+--------------------------------------------+
  8 px of stage each side; the board 12 px each side of the paper, 16 px corners
```

Sideways phone, 844 by 390 (insets 47 left and right, 21 bottom), 100% text, with a save, touch mode. Turned, phone-turned chrome (clip at 0.6, on the left edge). Board 714 by 357, inner box 630 by 325: the left column 294 wide, the rows column 320 (`--menu-side`). Both fit steps are on: the rows column needs step 2 to fit 325 px (318 after it, 346 before), and the ladder adds steps in order. The play is 290 by 173, 33 yards, left aligned.

```
+----------------------------------------------------------------------------------------------------+
| 6 px of stage                                                                                      |
|       .----------------------------------------------------------------------------------.       |
|       |      +------------------------------------------------------------------------+  |       |
|       |      | CLIPBOARD                                                              |: |       |
|       |      | FOOTBALL                                                               |: |       |
|       |      | ====                                                                   |: |       |
|       |      |                                      [1] Quick play                    |: |       |
|       |  o   | ------------------------------          replaces your saved game       |: |       |
|       | (|=] >   X   X  X   X  X  X   X   X          [2] Continue                      |: |       |
|       | (O=] > =====O==O==O==O==O============          # Lanterns 7, # Herons 10,     |: |       |
|       | (|=] >   ^       O        ^                    2nd 14:53                      |: |       |
|       |  o   | ------------------------------       [3] Franchise                     |: |       |
|       |      | (O) Lanterns  (X) Herons             [4] Settings                      |: |       |
|       |      |                                      [5] Controls                      |: |       |
|       |      |                                      status line                       |: |       |
|       |      +------------------------------------------------------------------------+: |       |
|       |       :::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::: |       |
|       '----------------------------------------------------------------------------------'       |
| 6 px of stage + the 21 px home-indicator inset                                                     |
+----------------------------------------------------------------------------------------------------+
  The clip, turned: ( lip, | lever, O hang hole, = hinge roll, ] > jaw gripping the paper's left edge, o rivets.
  47 px insets + 6 px of stage each side. Tagline visually hidden (step 1), rows 44 px (step 2).
```

## Decisions

Final unless Joseph overturns them (Open R2, below). Revision 1's Decisions 1 and 3 to 8 hold; R2-2 replaces Decision 2.

1. **R2-1. Upright, sized to the window.** The desktop board is portrait, `0.72` wide for its height (a 9 by 12.5 inch board), as tall as the window less the stage margins, at most 1000 px, centered with the stage showing on both sides. Upright phones keep an 8 px stage margin (plus the insets) and 16 px corners. Rejected: the built landscape board in new materials (the silhouette was the problem); scaling the sheet to fit a fixed design (it would print text under the player's text size).
2. **R2-2. Hardboard brown** (`color.clipBoard` #8A5A32), with no ring: 3.32 against the stage. It is the one hue in the app that isn't a team; Principles 1 and 4 now say so. Rejected: graphite (bezel); a light tan (the paper's edge against it drops to about 2.5); any grain (banned). This answers revision 1's Open 1.
3. **R2-3. A clip with every recognizable part.** Plate, two rivets, lever with a hang hole and a rolled lip, hinge roll, jaw, flat shadow, in a 240 by 84 box, two steels lightened to read on brown (#DDE2E8, #9AA3AE) and the shadow darkened to 0.45 because it is the jaw's edge on the paper (3.04). Rejected: a wire hang loop (thin strokes blur at 0.6 scale); a hang hole in the board above the clip (a deeper clip band for a cue the lever's hole already gives).
4. **R2-4. One sheet under the paper**, 3 px right and 4 px down, as a zero-blur `box-shadow`. One, not two.
5. **R2-5. The turned form.** Sideways phones always; desktop windows under 760 px tall only when the upright board can't hold the title and the calls even with both fit steps. The clip goes on the left edge so its band costs width, not height. Rejected: a landscape board with the clip on the long top edge (it costs the height a short window lacks).
6. **R2-6. No printed form lines or words.** A margin rule and lines under the calls fight the sliding highlighter and the arrow; a header rule competes with the play's 5-yard rules; printed form words ("Opponent ____") are words with no job. The board, the clip and the sheet under it already make the white paper.
7. **R2-7. The wordmark is a fixed 44 px printed title on every form** (DESIGN.md Typography). `type.hero` would take 177 px of a 576 px sheet at 1280x720. `ClipLayout.hero` and the `small` class leave the main menu.
8. **R2-8. The play gives way first.** The title, the rows and the chrome never shrink for it; the fit ladder (tagline hidden, rows at 44 px) runs for the play on desktop too. The 150% rule that hid it is gone: it shows wherever it fits.
9. **R2-9. One measured fit for every form.** `clipLayout`'s formula for the play's room and the phone-only `fitPhoneClipboard` become one ladder (Fit rule). The board's size is pure (`boardBox`); the room inside it is measured.
10. **R2-10. The status line holds two lines** (one on a phone in touch mode, where reasons are on the rows and never in the status line, as built in `statusParts`). Nothing on the sheet reads hover, the highlight or a held finger. This also guards the hover scroll Joseph reported; the debugger's finding may add a cause, and if it does the fix still has to meet CL41.

## Fit rule

### Constants (designed, CSS px), in `packages/app/src/ui/clipboard.ts`

```ts
export const CLIPBOARD = {
  aspect: 0.72,
  boardMaxHeight: 1000,
  turnedMaxAspect: 2,
  regularFromHeight: 760,
  chrome: {
    regular:     { stage: 24, band: 72, side: 20, bottom: 20, radius: 20, sheet: { top: 24, side: 28, bottom: 20 }, clipScale: 1 },
    compact:     { stage: 16, band: 60, side: 16, bottom: 16, radius: 20, sheet: { top: 20, side: 24, bottom: 16 }, clipScale: 0.8 },
    phone:       { stage: 8,  band: 56, side: 12, bottom: 14, radius: 16, sheet: { top: 16, side: 12, bottom: 14 }, clipScale: 0.7 },
    phoneTurned: { stage: 6,  band: 48, side: 8,  bottom: 8,  radius: 16, sheet: { top: 8,  side: 14, bottom: 8 },  clipScale: 0.6 },
  },
  clipBox: { width: 240, height: 84, sheetAt: 64, hingeY: 48 },
  under: { x: 3, y: 4 },
  rowsCol: 400,
  gap: 40,
  shortGap: 16,
  brandMin: 200,
  oneColumnInner: 640,
  rowGutter: 34,
  diagram: { widthYards: 55.3, yards: 40, minYards: 24, minS: 5.25, losShare: 0.3, los: 35, gap: 24, keyGap: 8 },
} as const;
```

Gone from revision 1: `boardMax`, `heroWord`, `smallWord`, `maxText`, the `board: { top, side, bottom }` shape. `band` is the clip band (the board's padding on the clip's side). `clipBox.sheetAt` is where the paper's edge falls in the clip's box; `hingeY` the snap's pivot. The clip band minus `sheetAt * clipScale` is the clip box's offset from the board's edge: 8, 8.8, 11.2 and 9.6 px.

### `boardBox` (pure)

```ts
export type ClipDevice = "desktop" | "upright" | "sideways";
export type ClipForm = "upright" | "turned";
export type ClipChromeKey = keyof typeof CLIPBOARD.chrome;
export interface Box { readonly w: number; readonly h: number }
export interface BoardBox { readonly form: ClipForm; readonly chrome: ClipChromeKey; readonly board: Box; readonly sheet: Box; readonly inner: Box }
export function boardBox(o: {
  readonly windowWidth: number; readonly windowHeight: number;
  readonly insets: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };
  readonly device: ClipDevice; readonly form: ClipForm;
}): BoardBox
```

```
form   = device "upright" ? upright : device "sideways" ? turned : o.form
chrome = device "upright" ? phone : device "sideways" ? phoneTurned : (windowHeight >= 760 ? regular : compact)
c      = CLIPBOARD.chrome[chrome]
availW = floor(windowWidth  - 2 * c.stage - insets.left - insets.right)
availH = floor(windowHeight - 2 * c.stage - insets.top  - insets.bottom)

board:
  desktop, upright:  h = min(1000, availH); w = round(0.72 * h)
                     if w > availW: w = availW; h = round(w / 0.72)
  phone, upright:    w = availW; h = availH
  turned:            h = availH; w = min(availW, 2 * h)
sheet:
  upright:  w = board.w - 2 * c.side;          h = board.h - c.band - c.bottom
  turned:   w = board.w - c.band - c.side;     h = board.h - 2 * c.side
inner:      w = sheet.w - 2 * c.sheet.side;    h = sheet.h - c.sheet.top - c.sheet.bottom
```

Worked cases (exact; CL32):

| Case | Window | Insets t r b l | Device, form | Chrome | Board w by h | Sheet w by h | Inner w by h |
|---|---|---|---|---|---|---|---|
| P1 | 1440x900 | 0 | desktop, upright | regular | 613 by 852 | 573 by 760 | 517 by 716 |
| P2 | 1280x720 | 0 | desktop, upright | compact | 495 by 688 | 463 by 612 | 415 by 576 |
| P3 | 1920x1080 | 0 | desktop, upright | regular | 720 by 1000 | 680 by 908 | 624 by 864 |
| P4 | 600x900 | 0 | desktop, upright | regular | 552 by 767 (width-limited) | 512 by 675 | 456 by 631 |
| P5 | 1440x760 | 0 | desktop, upright | regular | 513 by 712 | 473 by 620 | 417 by 576 |
| P6 | 1440x759 | 0 | desktop, upright | compact | 523 by 727 | 491 by 651 | 443 by 615 |
| T1 | 1024x600 | 0 | desktop, turned | compact | 992 by 568 | 916 by 536 | 868 by 500 |
| T2 | 800x536 | 0 | desktop, turned | compact | 768 by 504 | 692 by 472 | 644 by 436 |
| T3 | 1600x600 | 0 | desktop, turned | compact | 1136 by 568 (2 to 1 cap) | 1060 by 536 | 1012 by 500 |
| U1 | 390x844 | 47 0 34 0 | upright phone | phone | 374 by 747 | 350 by 677 | 326 by 647 |
| U2 | 320x568 | 0 | upright phone | phone | 304 by 552 | 280 by 482 | 256 by 452 |
| U3 | 390x664 | 0 | upright phone | phone | 374 by 648 | 350 by 578 | 326 by 548 |
| S1 | 844x390 | 0 47 21 47 | sideways phone | phoneTurned | 714 by 357 | 658 by 341 | 630 by 325 |
| S2 | 667x375 | 0 | sideways phone | phoneTurned | 655 by 363 | 599 by 347 | 571 by 331 |
| S3 | 932x430 | 0 59 21 59 | sideways phone | phoneTurned | 794 by 397 | 738 by 381 | 710 by 365 |

Edges: regular chrome at 760 px tall, compact at 759 (P5, P6: the compact board is taller, because its margins are smaller; that is expected). The desktop upright width clamp (P4). The turned 2 to 1 cap (T3). A sideways phone is turned and an upright phone upright whatever `form` says.

### `sheetColumns` (pure, turned only)

```ts
export function sheetColumns(o: { readonly innerWidth: number; readonly rowsWidth: number; readonly gap: number }): { readonly band: "two" | "one"; readonly colW: number }
// two iff innerWidth >= rowsWidth + gap + 200
// colW = two ? innerWidth - rowsWidth - gap : min(640, innerWidth)
```

Desktop passes `rowsWidth = 400 * text scale`, `gap = 40`; sideways phones `rowsWidth = --menu-side` (`shortSideWidth` of the window less the side insets, as built), `gap = 16`. Upright is always one column and doesn't call it.

Cases (CL33): T1 at 100%: two, colW 428. T2 at 100%: two, colW 204. T2 at 125%: one, colW 640. T1 at 150%: two, colW 228. T1 at 200%: one (800 + 40 + 200 = 1040 > 868), colW 640. S1 (side 320): two, colW 294. S2 (side 320): two, colW 235. S3 (side 341.88): two, colW 352.12. Edge at 100% on desktop: inner 640 is two, 639 is one.

### The ladder (measured, `app.ts`)

`fitClipboard(frame)` runs after every build of the main menu, as built (resize, text-size change, `document.fonts.ready`, the save check settling):

```
device = upright phone ("upright") | sideways phone ("sideways") | otherwise "desktop"
forms  = desktop ? [upright, turned] : [the device's form]
for form in forms:
  if desktop and form is turned and window height >= 760: break           // a tall window never turns
  apply(form)        // .turned on the frame, --board-w and --board-h from boardBox, band-one from
                     // sheetColumns when turned (always one upright), fitWordmark
  for k in 0, 1, 2:  // k fit steps on: 1 = .fit-tagline, 2 = .fit-rows44
    steps(k); if not overflow(): fit = measurePlay(); if fit: place(fit), done
  for k in 0, 1, 2:
    steps(k); hidePlay(); if not overflow(): done                         // no play, fewest steps
apply(device sideways ? turned : upright); steps(2); hidePlay()           // nothing fits: the menu scrolls
```

- `overflow()`: the board's measured height is more than `--board-h` plus 0.5 px (the board's height is a minimum; content that doesn't fit makes it taller).
- `measurePlay()`: `diagramFit(art column width, art column height - keyHeight)`, the art column being `.menu-art-col`, `flex: 1 1 0` in its column with the canvas and the key out of the flow, as the built phone path measures it. `keyHeight` is the key's 8 px gap plus its line with a save, 0 without.
- `place(fit)`: the built `placeDiagram`. Upright (desktop too, now), the canvas and the key centered on whole pixels (`--diagram-x`, `--key-x`); turned, left aligned.
- `hidePlay()`: `.no-art`, and the art column leaves the sheet (as built).
- A desktop window under 760 px that turned stays turned only if the turned board fits; if it doesn't either, the last line puts it back upright.
- The ladder never reads the pointer, the highlight, `.holding` or the status line's text.
- Cost: at most 12 measures on a short desktop window, 6 elsewhere, each a forced layout of the main menu's small DOM. If PERF.md shows it over a frame, art-director accepts caching the last result per (window size, text size, save state, fonts status).

By my estimate (CL44 measures), at 100% text with a save, taking the brand as 105 px on one wordmark line and 166 on two (with a two-line tagline), the desktop rows column as 381 (360 measured plus the second status line) and the phone rows as 345 (318 after step 2): P1 upright, the play 290 by 152 with no step; P2 upright, no play, no step; T1 (1024x600) turned, the play 428 by 310 (40 yards at 7.74) with no step; T2 (800x536) turned, no play (colW 204 under 290), no step; U1 upright, the play 290 by 126 after step 1; U3 (390x664) upright, no play, no step; U2 (320x568) upright, no play, both steps on to fit; S1 turned, the play 290 by 173 with both steps; S2 turned, no play (colW 235 under 290), both steps on to fit; S3 turned, the play 290 by 147 with no step. On desktop with a save the play shows from about 800 px of window height (both steps on), 830 with the tagline hidden only, 870 with everything.

The rows column in the turned form's two columns has no 24 px padding above it (it is its own column, bottom aligned); upright and in one column it has, as built on phones.

## Exact changes by file

### `packages/app/index.html`

The first paint keeps its structure (`#main-menu > .menu-frame.splash > .clip-board > svg.clip.open + .clip-sheet > .menu-band > .menu-brand + .menu-rows-col`, one `h1`, "Loading...", no canvas) with the new clip markup: `CLIP_SVG` from clipboard.ts, whitespace normalized (CL30). The wordmark markup is unchanged.

### `packages/app/src/ui/clipboard.ts`

- `CLIPBOARD`: as above.
- New: `boardBox`, `sheetColumns`, the types `ClipDevice`, `ClipForm`, `ClipChromeKey`, `Box`, `BoardBox`.
- Removed: `clipLayout`, `ClipLayout`, `ClipChrome`.
- `CLIP_PARTS`, in this paint order, viewBox `0 0 240 84`, every part filled by its class (no fill attribute, no literal color):
  1. `path.clip-shadow.clip-jaw-part`, `d="M48 61 L192 61 L204 77 L36 77 Z"`.
  2. `rect.clip-plate`: x 12, y 30, width 216, height 24, rx 6.
  3. `circle.clip-rivet`: cx 30, cy 42, r 5.
  4. `circle.clip-rivet`: cx 210, cy 42, r 5.
  5. `path.clip-lever`, `fill-rule="evenodd"`, `d="M72 10 L168 10 L184 38 L56 38 Z M129 24 A9 9 0 1 0 111 24 A9 9 0 1 0 129 24 Z"`.
  6. `rect.clip-lip`: x 66, y 4, width 108, height 10, rx 5.
  7. `rect.clip-roll`: x 40, y 42, width 160, height 12, rx 6.
  8. `path.clip-jaw.clip-jaw-part`, `d="M48 58 L192 58 L204 74 L36 74 Z"`.
- `clipSvg`, `CLIP_SVG`: built from the parts as now (the `circle` tag joins `path` and `rect`).
- Unchanged: `diagramFit`, `diagramBox`, `clipInk`, `cursorArrowSvg`, `markerGlyphSvg`.

### `packages/app/src/ui/tokens.ts`

- `COLOR.clipBoard` #8A5A32, `clipSteel` #DDE2E8, `clipSteelDark` #9AA3AE, `clipShadow` rgba(10, 13, 20, 0.45); new `clipUnder` #DAD5C8. Still no key containing "paper".
- `MENU_ENTER` unchanged (`clipAt` 280, `clipMs` 140, `clipOpenScale` 0.6, `clipOpenDrop` 7).

### `packages/app/src/styles.css`

- `:root`: the four new values and `--clip-under: #dad5c8`. Chrome variables, compact by default: `--clip-stage: 16px`, `--clip-band: 60px` (replaces `--clip-board-top`), `--clip-board-side: 16px`, `--clip-board-bottom: 16px`, `--clip-board-radius: 20px` (new), `--clip-sheet-top: 20px`, `--clip-sheet-side: 24px`, `--clip-sheet-bottom: 16px`, `--clip-scale: 0.8`. The `@media (min-height: 760px)` block on `html:not(.layout-stacked)`: 24, 72, 20, 20, 20, 24, 28, 20, 1. `html.layout-stacked .menu-frame.splash`: the phone set (8, 56, 12, 14, 16, 16, 12, 14, 0.7). `html.layout-short .menu-frame.splash`: the phone-turned set (6, 48, 8, 8, 16, 8, 14, 8, 0.6). Every value from `CLIPBOARD.chrome` (a test pins each set).
- `.menu-frame.splash`: centered both ways (`margin: auto`, as now); padding `var(--clip-stage)`, on phones plus each safe-area inset on its side; no width rule of its own (the board sets it). Delete the `--menu-frame-max` and `--menu-narrow-max` width rules for `.menu-frame.splash` and `.menu-frame.splash.band-one`; `--menu-frame-max` itself stays (other menu frames use it).
- `.clip-board`: `position: relative`; `display: flex; flex-direction: column`; `width: var(--board-w)`; `min-height: var(--board-h)`; `background: var(--clip-board)`; `border-radius: var(--clip-board-radius)`; no `box-shadow` (the ring goes), no border, no filter, no `background-image`; padding `var(--clip-band) var(--clip-board-side) var(--clip-board-bottom)`. `.menu-frame.splash.turned > .clip-board`: padding `var(--clip-board-side) var(--clip-board-side) var(--clip-board-side) var(--clip-band)`. First-paint fallbacks before app.ts sets the variables: `--board-h` falls back to `min(1000px, 100dvh - 2 * var(--clip-stage))` and `--board-w` to `min(calc(min(1000px, 100dvh - 2 * var(--clip-stage)) * 0.72), 100vw - 2 * var(--clip-stage))` (a phone's first paint is this upright board until the first render, a few hundred ms).
- `.clip-sheet`: `flex: 1 1 auto; display: flex; flex-direction: column`; `background: var(--clip-sheet)`; radius 0; no border; `box-shadow: 3px 4px 0 0 var(--clip-under)`, the only box-shadow on it; no `background-image`.
- `.clip`: `width: calc(240px * var(--clip-scale))`, `height: calc(84px * var(--clip-scale))`, `top: calc(var(--clip-band) - 64px * var(--clip-scale))`, `left: 50%`, `transform: translateX(-50%)`, as now otherwise. Turned: `.menu-frame.splash.turned .clip { top: 50%; left: calc(var(--clip-band) - 64px * var(--clip-scale)); transform-origin: 0 0; transform: rotate(-90deg) translateX(-50%); }` (this puts the box's top, the lip, at the board's left, its y 64 on the paper's left edge, and centers its width on the board's height; the engineer may write it another way if the geometry is the same, CL36).
- Clip fills: `.clip-plate`, `.clip-lip`: `var(--clip-steel-dark)`. `.clip-rivet`, `.clip-roll`: `var(--clip-steel)`. `.clip-lever`: fill and stroke `var(--clip-steel)`, stroke-width 4, round joins, `fill-rule: evenodd`. `.clip-jaw`, `.clip-shadow`: as now. `.clip-jaw-part`: `transform-origin: 120px 48px` (was 100px 31px). The open and snap transforms and keyframes are unchanged.
- Inside the sheet, every form now uses what the build had for phones only: move these rules out from under `html.layout-stacked` to `.menu-frame.splash` (desktop too). Upright and one-column turned: `.menu-band` `display: contents`; `.menu-brand` `flex: 1 1 auto`, column; `.menu-art-col` `flex: 1 1 0; min-height: 0; position: relative; overflow: hidden`, margin-top 24, the canvas and the key absolute at its top (`--diagram-h`, `--diagram-x`, `--key-x`); `.menu-rows-col` `margin-top: auto; padding-top: 24px`. Turned, two columns: `.menu-band` a grid `minmax(0, 1fr) <rows width>` with `column-gap` 40 (desktop, rows width `calc(var(--menu-rows) * var(--text-scale))`) or 16 (phones, `var(--menu-side)`), `align-items: stretch`, `flex: 1 1 auto`; `.menu-brand` a column with the art column `flex: 1 1 0` under the brand, the canvas and key left at 0; `.menu-rows-col` a column with `justify-content: flex-end` and no padding above it.
- `.fit-tagline` and `.fit-rows44`: move out from under `html.layout-stacked` to `.menu-frame.splash`. Under `.fit-rows44`, Continue's `bug-slot` minimum drops by 4 px in both forms: `calc(16px + 42px * var(--text-scale))` with notes beside the labels (desktop), and the built phone rule with notes under them.
- The wordmark: `.menu-frame.splash .wordmark` (every form, the `.small` class ignored) takes the built phone rule: `font-size: var(--menu-title-size)` (44 px, no text-scale term), line height 0.92, letter-spacing 0.005em, `.wm-line` blocks unless `.one-line`.
- Status: `.clip-sheet .status { min-height: calc(2 * 1.4em); }`; `html.layout-stacked.input-touch .clip-sheet .status { min-height: 1.4em; }`.
- Remove: the full-bleed phone board (`border-radius: 0`, `box-shadow: none`, `min-height: 100%` and its padding rule on `html.layout-stacked .menu-frame.splash > .clip-board`). The built sideways rule that puts the canvas and key at `left: 0` becomes the turned rule (`.menu-frame.splash.turned`).
- Still no `linear-gradient`, `radial-gradient`, `conic-gradient` (or `repeating-`), `backdrop-filter`, `filter`, `drop-shadow` or `blur(` anywhere on the clipboard.

### `packages/app/src/ui/app.ts`

- `menuFrame()`: as built, but the wordmark is always `h1.wordmark` (no `small` from a layout), and no `band-one` or `no-art` decided before measuring (the fit sets them).
- `fitClipboard(frame)`: the ladder above, one path for every form. It sets `.turned`, `--board-w` and `--board-h` (inline on the frame, from `boardBox`, insets from the page as the phone path reads them today), `.band-one`, `.fit-tagline`, `.fit-rows44`, `.no-art`, and calls `fitWordmark` on every form. `fitPhoneClipboard` merges into it.
- `placeDiagram`, `placeDiagramKey`: center on whole pixels whenever the form is upright (not only on phones); left aligned when turned.
- Removed: `clipLayoutNow`, `brandHeight`, `rowsHeight` and their reads.
- Unchanged: `phoneMenuLayout` (it still sets `--menu-side`), `splashBrand` (the 150% condition on the art column goes: it is in the sheet whenever Canvas 2D is), `diagramKey`, `drawMenuArt`, `menuMotion`, `holdMenuRow`, `releaseMenuRow`, `splashRows`, `statusParts`.

### Not touched

`splash.ts`, `splashSim.ts`, `field.ts`, `screens.ts`, `layout.ts`.

### Docs

- docs/ASSETS.md: update the `menu.board` row (hardboard brown `clipBoard`, the chrome's radius, no ring, never full bleed), `menu.sheet` (the sheet under it as a zero-blur box-shadow in `clipUnder`), `menu.clip` (240 by 84: plate, two rivets, lever with a hang hole, lip, roll, jaw, flat shadow; upright or turned), each dated the day of the build; source, license and AI use as in revision 1.
- docs/PERF.md: the ladder's cost on a phone, if measured.

## Acceptance criteria

New criteria are CL30 to CL47 (18). Of revision 1's CL1 to CL29: 12 hold as written (CL4, CL11 to CL18, CL23, CL24, CL26); 7 are amended (CL2 by CL31, CL5 and CL10 below, CL9 by CL40, CL21 by CL37, CL22 by CL42, CL27 by CL45); 10 are replaced (CL1 by CL30, CL3 by CL32 and CL33, CL6 by CL34, CL7 by CL35, CL8 by CL36, CL19 and CL20 by CL38 and CL39, CL25 by CL43, CL28 by CL46, CL29 by CL47). That is 37 criteria in force.

CL5 as amended: app.ts sets `.turned`, `.band-one`, `.no-art` and the fit steps from `fitClipboard` only, and refits on resize, on a text-size change and when `document.fonts.ready` resolves; the CSS media query's 760 px equals `CLIPBOARD.regularFromHeight`.

CL10 as amended: as written, except that under `.fit-rows44`, now on any form, the rows are 44 px tall at least and 4 px apart.

| # | Criterion | How it fails |
|---|---|---|
| CL30 | `index.html` as served: the revision 1 structure (CL1), with `svg.clip.open` (`aria-hidden`, `focusable="false"`, viewBox `0 0 240 84`) equal to `CLIP_SVG` once whitespace is normalized. One `h1`; no canvas. | Old clip markup, a second `h1`, a canvas, or the two markups differ. |
| CL31 | `COLOR.clipBoard` #8A5A32, `clipSteel` #DDE2E8, `clipSteelDark` #9AA3AE, `clipShadow` rgba(10, 13, 20, 0.45), `clipUnder` #DAD5C8, each mirrored in `:root` in kebab case; the other clipboard colors and `TEAM_MARKER` as in CL2; no key or variable contains "paper". | A value differs or a mirror is missing. |
| CL32 | `boardBox` gives exactly the 15 worked cases and the edges (regular at 760, compact at 759; the width clamp; the 2 to 1 cap; a phone's form fixed by its device). | Any case or edge differs. |
| CL33 | `sheetColumns` gives exactly the eight cases and the 640/639 edge. | Any case differs. |
| CL34 | `.clip-board`: width `var(--board-w)` and min-height `var(--board-h)`, set by app.ts from `boardBox`; `var(--clip-board)` fill; `var(--clip-board-radius)`; no `box-shadow`, border, filter or `background-image`. On phones: the stage margin plus each inset on every side (not full bleed), radius 16. Each chrome set in CSS equals `CLIPBOARD.chrome`. | A ring or shadow, a gradient or texture, a full-bleed board on a phone, or a CSS value that isn't the constant. |
| CL35 | `.clip-sheet`: `var(--clip-sheet)` fill, radius 0, no border, no `background-image`, and exactly one `box-shadow`, `3px 4px 0 0 var(--clip-under)`: zero blur, zero spread. In the painted page the board shows on all four sides of the paper and of the sliver. | A blurred or spread shadow, a second shadow, a missing sliver, or paper touching the board's edge. |
| CL36 | The clip: the eight parts at the coordinates in clipboard.ts, in that order, filled only by class (`clipSteel`, `clipSteelDark`, `clipShadow`); the lever even-odd with the hole; the box `240 * clipScale` by `84 * clipScale` px; upright, centered on the board's width with the paper's top edge at y 64 of the box (within 0.5 px); turned, rotated -90 degrees, centered on the board's height (within 0.5 px), the paper's left edge at y 64 of the box (within 0.5 px), the lip toward the board's left edge. | A part off its coordinates, a literal color, a third steel, a filled hole, or the clip off center or off the paper's edge. |
| CL37 | The snap: `.clip-jaw-part` turns about (120, 48) in the box; open is `scaleY(0.6)`, the shadow also 7 units lower; the timings, the once-per-load rule and reduced motion as in CL21; the same in the turned form. | The old origin, or a snap that differs between forms. |
| CL38 | The ladder, in DOM tests with measured rects: (a) the play shows with no step when everything fits; (b) otherwise step 1, then steps 1 and 2, are tried in that order and the first count at which the board doesn't overflow and the play fits is kept; (c) when none shows the play, the play is hidden and the fewest steps that stop the overflow are kept (none when none is needed); (d) a desktop window under 760 px turns only when upright overflows with both steps and the play hidden, and stays turned only if turned fits; (e) a desktop window 760 px or taller never turns; upright phones are never turned and sideways phones always are; (f) when nothing fits, the board is upright on desktop (turned on a sideways phone) with both steps, no play, and taller than `--board-h`; (g) no fit class is left on that the outcome didn't need. | A step out of order, a step left on for nothing, a turned board on a tall window, or a sideways phone upright. |
| CL39 | The play: `diagramFit(art column width, art column height less the key)`; centered on whole pixels in every upright form (desktop included) and left aligned turned; shown at every text size where it fits (no 150% rule); hidden without Canvas 2D. | The play hidden at 150% where it fits, off center upright, or centered turned. |
| CL40 | The wordmark: 44 px at every text size on every form (no `--text-scale` term in its size on the main menu), one line exactly when "CLIPBOARD FOOTBALL" fits its column (`fitWordmark`), `color.ink`; no `small` class from a layout rule on the main menu. The colors in CL9 hold. | A scaled or 96 px wordmark on the main menu, or a wrap where one line fits. |
| CL41 | Nothing moves with the pointer, the highlight or a finger: at each CL43 size, with and without a save, moving the highlight to each row by key, hovering each row (on and off rows), and holding each row by touch leave the board's rect, every fit class and the play's fit unchanged. The status line's min-height is two lines (`calc(2 * 1.4em)`), one on `html.layout-stacked.input-touch`. | Any of them changes, or a scrollbar appears. |
| CL42 | A contrast test recomputes, by the full method (CL22's), the revision 2 figures within 0.01: the board against the stage 3.32, the paper against the board 5.18, `clipUnder` against the board 3.99 and against the paper 1.30, `clipSteel` against the board 4.49, `clipSteelDark` against the board 2.29 and against `clipSteel` 1.96, `clipSteel` against the paper 1.15, `clipShadow` over the paper against the paper 3.04, and `clipSteel` against that 2.64. CL22's text and marker figures hold; its "board on the stage 1.51", "paper on the board 11.38", "steels on the board 8.04 and 4.14" are replaced by these. | A figure off by more than 0.01, or the shadow edge under 3. |
| CL43 | No horizontal scroll anywhere, and no vertical scroll in `#main-menu`, at 100% text, with and without a save, with Continue off and highlighted (desktop) so a reason shows: desktop 1920x1080, 1440x900, 1366x768, 1280x720, 1024x600, 800x536; upright 430x932, 390x844, 390x664, 375x667, 360x740, 320x568; sideways 932x430 and 844x390 with the iPhone insets in the cases, 667x375. At 125%: 1440x900, 1280x720, 1024x600, 390x844. At 150% and 200%, no horizontal scroll at those sizes (vertical allowed, Fit step 5). The stacked floor, 320x480, may scroll vertically (so does the built version). | A scrollbar at a listed size. |
| CL44 | Measured and reported in the PR (not a test): at 100% with a save, the form, the steps on and the play's size at P1, P2, T1, T2, U1, U2, U3, S1, S2, S3, against the estimates in Fit rule. A form or a play that differs goes to art-director, not into a test change. | Not reported. |
| CL45 | docs/ASSETS.md: the `menu.board`, `menu.sheet` and `menu.clip` rows describe revision 2 and carry the build's date. | A stale or missing row (an art-director reject). |
| CL46 | Manual, screenshots reviewed by art-director: every CL43 size at 100%, plus 1440x900 and 390x844 at 125% and 200%; with a save (slots 0 and 1, and a pair with slot 4) and without; the clip open while loading and shut after the snap, upright and turned; grayscale and the three simulations; a still under reduced motion; a short recording of the snap and two loops at 1x on desktop and on a phone. Each next to the revision 1 screenshot of the same size. | Not reviewed. |
| CL47 | Playtest: Joseph opens the game cold, with and without a save, on his laptop and his phone (upright and sideways), and says whether it reads as a clipboard at a glance and whether he misses the bigger play. In the playtest log. | Not run. |

## Tests that move

None is weakened. Each change follows a rule that moved, named in the last column.

| Test (file, block) | What it asserts today | Change | Criterion |
|---|---|---|---|
| clipboard-menu.test.ts, "CL1, CL8: the clip" | viewBox `0 0 200 64`, four parts, `top: calc(var(--clip-board-top) - 42px * ...)` | viewBox `0 0 240 84`, eight parts, `top: calc(var(--clip-band) - 64px * var(--clip-scale))`, width and height from 240 and 84 | CL30, CL36 |
| clipboard-menu.test.ts, "CL2: the clipboard tokens" | the revision 1 values | The CL31 values and `clipUnder` | CL31 |
| clipboard-menu.test.ts, "CL5: the chrome's media query" | regular set 24, 48, 16, 16, 32, 28, 24, 1 and `--clip-board-top` | The revision 2 regular set, `--clip-band`, `--clip-board-radius`; still pinned to 760 | CL5, CL34 |
| clipboard-menu.spec-check.test.ts, "CL6, CL7" block | ring on the board, no box-shadow on the sheet, phones full bleed with `--clip-board-top: calc(40px + var(--safe-top))`, compact set 16, 40, 12, 12 | No ring; the sheet's one zero-blur box-shadow; phones with the stage margin plus insets and radius 16; the revision 2 compact, phone and phone-turned sets | CL34, CL35 |
| clipboard-menu.spec-check.test.ts, "CL8: the clip's jaw and shadow strokes" | jaw and shadow stroke 4, round joins | The same, plus the lever (stroke 4, round joins, even-odd) | CL36 |
| clipboard-menu.spec-check.test.ts, "CL21" block | origin 100 31 | Origin 120 48; the rest unchanged | CL37 |
| clipboard-menu.spec-check.test.ts, "CL5, CL19, CL20: the diagram is hidden at 150% text and up and without Canvas 2D" | hidden at 150% | The 150% half is retired (the play shows where it fits); the Canvas 2D half is kept | CL39 |
| clipboard-menu.spec-check.test.ts, "CL19, CL20: phones fit the play ..." and its "CL20 CSS: sideways ..." test | `fitPhoneClipboard`, the phone-only steps and sideways CSS | `fitClipboard` on every form, the ladder's outcomes (a) to (g); the turned two-column CSS (`--menu-side`, 16 px gap, rows at the bottom) | CL33, CL38 |
| clipboard-menu.spec-check.test.ts, CL23 test "no rule on the board, sheet or clip ... sets ... a shadow but the ring" | the board's ring is the one box-shadow | The sheet's zero-blur under-sheet is the one box-shadow; no ring; `blur(` still banned | CL23, CL35 |
| clipboard-menu.spec-check.test.ts, CL27 test | the revision 1 rows | The revision 2 wording for the three rows | CL45 |
| main-menu-booth.spec.test.ts, MB1 (CL1) | the revision 1 clip markup | The revision 2 markup | CL30 |
| main-menu-booth.spec.test.ts, MB2 (CL3, CL4) | `clipLayout`'s worked cases | `boardBox` and `sheetColumns` cases; the `diagramFit` cases (CL4) unchanged | CL32, CL33, CL4 |
| main-menu-booth.spec.test.ts, MB3 (CL5) | `small`, `band-one`, `no-art` from `clipLayout`; refits | The classes from `fitClipboard`; refit triggers unchanged | CL5, CL38 |
| main-menu-booth.spec.test.ts, MB14 (CL21) | origin 100 31 | Origin 120 48 | CL37 |
| main-menu-booth.spec.test.ts, MB15 (CL22) decorative figures | 1.51, 11.38, 8.04, 4.14 | The CL42 figures; the text and marker figures unchanged | CL42 |
| main-menu-booth.spec.test.ts, "Decision 15, MB13 (CL18): ... (1280x720, height-limited)" | the play's size doesn't change when the note or the key arrives, at 1280x720 | Same assertion at 1440x900 (P1), where the play shows and is height-limited; at 1280x720 with a save there is no play | CL18 |
| main-menu.spec.test.ts, "MM12 as amended by the clipboard spec (CL3)" | `clipLayout` cases | `boardBox` and `sheetColumns` cases | CL32, CL33 |
| main-menu.spec.test.ts, the wordmark size assertions on the main menu | `type.hero` or `type.wordmark` by the layout | 44 px fixed on the main menu; colors unchanged | CL40 |
| front-door.test.ts, "the hero wordmark is two lines ... small exactly when ..." | the `small` class from `clipLayout(...).hero` | Retired for the main menu (no `small`); the base `.wordmark` CSS values may stay pinned | CL40 |
| prime-time-chunk4.spec.test.ts, "small exactly when ..." (`clipLayout(...).hero`) and the `.clip-jaw-part` origin `100px 31px` | hero rule; origin | Hero rule retired for the main menu; origin `120px 48px`. The 96 and 56 px CSS values stay as written | CL37, CL40 |
| phone-menus.test.ts, the main menu's `.clip-board` regex (`border-radius: 0; box-shadow: none; padding: var(--clip-board-top) ...`) and `--clip-board-top: calc(40px + var(--safe-top))` | full bleed | The stage margin plus insets on the frame, radius 16, `--clip-band` 56 | CL34 |
| phone-menus.test.ts, the `fitPhoneClipboard` calls | the phone fit | `fitClipboard` with the same fakes; outcomes per CL38 | CL38 |
| phone-menus.test.ts, "the short main menu: brand left, rows right ..." | sideways band, full bleed | Turned board, the same two columns inside | CL33, CL38 |
| phone-menus.spec.test.ts, PH29 and R17 | the 44 px phone wordmark | Unchanged in value; it now holds on every form (selector `.menu-frame.splash .wordmark`) | CL40 |
| under-the-lights.spec-check.test.ts, `SPEC_COLOR` | `clipBoard: "#2B3240"` and the revision 1 steels and shadow | The CL31 values and `clipUnder` | CL31 |
| under-the-lights.spec-check.test.ts, the main menu chrome line (`--clip-board-top` and the compact set 16, 40, 12, 12, 24, 20, 16, 0.8) | revision 1 compact set | The revision 2 compact set with `--clip-band`; `--menu-frame-max` 1040 unchanged | CL34 |
| under-the-lights.test.ts, "no shadow on anything that sits on the stage: ... the sheet" | no shadow on `.clip-board` or the sheet | `.clip-board` still none; `.clip-sheet` only the zero-blur under-sheet | CL35 |
| broadcast.spec.test.ts, `COLORS` table | `clipBoard: "#2B3240"` and revision 1 values | The CL31 values and `clipUnder` | CL31 |
| prime-time-chunk1.spec.test.ts, "color.%s has its kebab-case :root variable" | every `COLOR` key mirrored | Runs over `clipUnder` as written | CL31 |
| selection-scroll.spec-check.test.ts, the main menu cases | pointer and arrow scrolling | Assertions unchanged; its fake App drops `brandHeight` and `rowsHeight` if it sets them | CL26 |

New tests: `boardBox` and `sheetColumns` (CL32, CL33), the clip's eight parts and the turned placement (CL36), the ladder's outcomes (CL38), the play's placement and the gone 150% rule (CL39), the wordmark on every form (CL40), the no-move check (CL41), the revision 2 figures (CL42), and the scroll sizes (CL43).

## Art slots

No new slot. `menu.board`, `menu.sheet` (now with the sheet under it) and `menu.clip` (now with its plate, rivets, lever, lip, roll and jaw) change their drawing; their ids stay.

## Open (revision 2)

1. **The play on laptops (Joseph, after CL46).** By my estimate the play shows on desktop windows from about 800 px tall with a save (both fit steps on; the tagline back from about 830, the rows at 48 px from about 870); on a 1280x720 or 1366x768 window there is none with a save. If he wants it there, the choices, each a DESIGN.md change: (a) turn the board below about 870 px (two columns, a big play, but the landscape shape he said doesn't read); (b) rows at 44 px on the desktop clipboard always (about 28 px back); (c) leave it, and the play is the big-monitor and phone treat.
2. **The brown (Joseph).** Hardboard #8A5A32, the one non-team hue. A lighter or redder brown is one token and its figures.
3. **The wordmark (Joseph).** A fixed 44 px printed title on desktop, where the built one was 96 px. A 56 px title (two lines on most laptop sheets) is the alternative, at about 56 px of the play's room.
4. **The turned board (art-director, on CL46).** On sideways phones and short desktop windows. If it doesn't read as a clipboard turned on its side, the fallback is an upright board on sideways phones with the rows beside the board on the stage, which breaks "one object"; it would come back to Joseph.
5. **Large text.** At 150% and 200% the menu may scroll vertically on smaller windows (CL43). The built version scrolled there too.

# Revision 1: the clipboard as built (52db71b)

Superseded by revision 2: Goal's "graphite"; the Fun check's materials; Sketches; Decision 2; Layout rule (all of it but `diagramFit` and `diagramBox`); in Exact changes by file, the clip geometry, the chrome values, the board's ring and width, the full-bleed phone board and the phone-only fit; acceptance criteria CL1, CL3, CL6 to CL8, CL19, CL20, CL25, CL28 and CL29 (replaced), CL2, CL5, CL9, CL21, CL22 and CL27 (amended); Open 1 (answered: brown) and Open 5 (answered: the turned board). Everything else below still describes the build and holds.

Status of revision 1: draft, 2026-12-12. Owner: Joseph. Author: art-director. Branch: ace/visual-improvements-a02680.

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
