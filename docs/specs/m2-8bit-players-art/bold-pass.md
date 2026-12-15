# Bold pass: Home Kit plus Builds, pushed further

Art-director, 2026-12-13, for the artist's stills. Joseph picks from those stills.

Source: Joseph, 2026-12-13, verbatim: "Push it further".
- The lead's read, which Joseph saw: orange's kit shows, cobalt looks almost the same as before (navy on blue barely shows at 14 px), and the builds are subtle on the field.
- Nothing here is applied until Joseph picks it.
- The kit (part 1) and the builds (part 2) are separate options. He can take either or both.

## 0. What I propose, in one screen

- **Kit.** Red, cobalt and purple get light helmets and light pants. On those three helmets, the back stripe and the facemask bar are drawn in the jersey color. So the three dark color teams wear the classic home look: color jersey, light helmet with a team stripe, light pants.
  - Black stays all black.
  - The light-tier teams keep light helmets, as they must. Lilac and azure move to warm neutrals, opposite their cool jerseys.
  - Figures still use four colors: clear, ring, jersey, trim. The new mark letter `m` is drawn in either the ring or the jersey color, so it adds no color.
- **Builds.** Big grows to 16 source px wide, with a low, wide stance. Slim narrows to 10 px wide, the helmet's width plus one pixel a side. Mid stays 14.
  - The 16/14/10 spread replaces today's 14/14/12.
  - The helmet stays pixel-identical in every build, centered on the player's spot.
  - The grid height stays at 14 rows.

## 1. Kit contrast

### What held the kit back

Today's dark-tier trims sit between two floors:
- Rule 2: the white facemask on the helmet at 4.5:1, so the helmet must be L 0.166 or darker.
- The P8B22 extension: 2.0:1 from black, so the helmet must be L 0.076 or lighter.

Inside that band a same-hue helmet can split from the jersey by about 1.45 at most. That is why navy on royal doesn't show. Orange shows because its trim is light and near-neutral on a saturated jersey.

The fix is to stop forcing dark teams into dark helmets. A light helmet can't carry a white facemask: white on light gray is about 1.6. So on those helmets the facemask bar and the back stripe change color, to the jersey color. Their shapes don't change.

### Rules that change, and rules that stay

| Rule (DESIGN.md Team colors, Trim) | Today | Bold |
|---|---|---|
| 1 Own family or neutral | stays | stays. This rules out gold on purple and gold on red: gold is orange's family, and orange meets both. |
| 2 Dark tier | white facemask on the helmet 4.5:1 | Red, cobalt and purple: light helmet and pants. Their marks (facemask bar, back stripe) are in the jersey color, at 2.5:1 or more on the helmet in all four visions, above the clash kit's accepted 2.18. Black: white marks on a black helmet, as today. |
| 3 Light tier on the light stripe 3:1 | stays | stays |
| 4 Black's trim is its fill | stays | stays (see "Black" below) |
| 5 Ceiling, 1.6 below `color.line` | stays | stays. This keeps the ball first: no white helmets, and the brightest helmet is about 0.556 against the paint's 0.923. |
| 6 Clash kit | stays | stays. The clash team's marks are white on its fill, as today. |
| 7 Helmet against jersey | 1.4 family, 1.2 near-neutral, typical vision | Dark tier: covered by rule 2's 2.5 in all four visions. Light tier: 1.2 or more in typical vision, with a near-neutral trim (HSL saturation 0.25 or less). |
| Team against team (P8B22) | stays | stays, and passes with room to spare: light trims against black are 8.8:1 or more. |

**The new mark letter.** `m` (mark) is the helmet's facemask bar and back stripe.
- In code: `mark = fill` when the team's ring is `color.line` and its trim is not its fill (red, cobalt, purple). Otherwise `mark = ring`, which covers black, the light tier and the clash kit.
- It is one more field on `TeamInk`, derived from the other three. No new token is needed, and the atlas key doesn't change.

### The stripe: where it reads and where it doesn't

- **N, back view: yes.** The N back stripe is the stripe. On red, cobalt and purple it becomes a 2 px jersey-colored stripe down a light helmet, which is the real-helmet look.
  - Its shape, place and rows are unchanged, so D6's "backs" cue survives.
  - It is dark on light now instead of light on dark, 2.59 or better.
- **S, front view: no new stripe.** A vertical stripe on the S helmet is the N cue's shape and would blur the D6 side read. The S facemask bar stays the only S mark. It takes the jersey color on light helmets, the same 4 px bar in the same row.
- **E and W, side stripe: no.** The profile helmet is 4 rows tall. A side stripe is a horizontal line across it, which is the S facemask bar's shape, and that is a D6 conflict. On a 6 by 4 shell it also reads as a split helmet rather than a stripe.
  - The profile keeps the jut. The jut stays ring, because it is part of the outline and touches grass.

### Pants

- The dark teams' pants take the light trim. The stride and the set now show as light legs under a dark body, the same way orange's do today.
- The light teams' pants stay light, as rule 3 needs. A dark-ringed dark leg on grass would vanish.

### Black

Black can't take a light helmet or light pants:
- Any part of black must be 2.0:1 from every part of red, cobalt and purple.
- Against their light trims, that means L 0.23 or darker. Against cobalt's jersey under protanopia, it means L 0.386 or lighter.
- Both can't hold, so black keeps its blackout look: all black, with the white stripe and facemask. It is the one team whose kit is its jersey, and it reads as its own look.

### The 8-slot proposal

| Slot | Team | Tier | Jersey | Helmet and pants (trim) | Marks | Name | Family, HSL saturation |
|---|---|---|---|---|---|---|---|
| 0 | Harborview Lanterns | light | #F29A2E | #CBBFAC (kept) | ring (dark) | lantern glass | warm neutral, 0.23 |
| 1 | Red Mesa Comets | dark | #C62F2F | **#C0C2C7** | jersey (red) | mesa platinum | neutral, 0.05 |
| 2 | Cobalt Bay Herons | dark | #3263D2 | **#B8C4D6** | jersey (cobalt) | bay ice | blue, 0.27 |
| 3 | Saltmarsh Otters | light | #C3CCD3 | #8E9CAE (kept) | ring (dark) | marsh steel | cool neutral, 0.17 |
| 4 | Iron Hollow Smelters | dark | #1D1E22 | #1D1E22 (its fill, kept) | ring (white) | iron | neutral |
| 5 | Northgate Sentinels | dark | #7A4EBA | **#C0BACD** | jersey (purple) | sentinel heather | purple, 0.16 |
| 6 | Lake Verity Loons | light | #B99BE8 | **#C6BEB0** | ring (dark) | loon linen | warm neutral, 0.16 |
| 7 | Brightwater Kingfishers | light | #45A8E6 | **#C9BFAE** | ring (dark) | kingfisher sand | warm neutral, 0.20 |

```ts
export const TEAM_TRIM: readonly string[] = ["#CBBFAC", "#C0C2C7", "#B8C4D6", "#8E9CAE", "#1D1E22", "#C0BACD", "#C6BEB0", "#C9BFAE"];
```

Why each one:
- **Cobalt, bay ice.** A light, cool blue-gray in its own family. Royal jersey with ice helmet and pants and a royal stripe. It sits apart from royal by value (2.78 or more) and by chroma.
- **Red, mesa platinum.** A light neutral gray, cool so it stays apart from orange's warm helmet. Red meets orange.
- **Purple, sentinel heather.** A light gray with a violet cast. Purple and gold would be the classic pairing, but rule 1 rules gold out.
- **Lilac, loon linen.** Lilac's value band can't give more than about 1.36, so the helmet works by hue instead. A warm linen sits opposite the cool lavender, so it reads by hue where gray (#C2C2C6) read only by losing color.
- **Azure, kingfisher sand.** The same logic, opposite the sky blue. It also frees the pale blue for cobalt, and cobalt meets azure.
- **Orange and silver: kept.** Orange reads today. Silver's steel is the strongest light-tier split (1.72).

**Helmets that look alike.**
- Linen, sand and orange's glass are all warm light neutrals. Orange never meets lilac or azure (the matchup rule allows light-light only for silver against lilac or azure), and lilac never meets azure.
- Red, cobalt and purple never meet each other (white against white only happens with black).
- In every matchup that happens, two light helmets are on opposite ring tones. The tiers' rings tell those helmets apart as they tell the jerseys apart (D5).

**Real kits** (Banned looks, "real NFL ... uniforms"): I checked from memory, not against a primary source.
- A color jersey with a light helmet, light pants and a jersey-color stripe is a generic home look. Royal with white (Colts, Bills), red with white (Cardinals) and blue with silver (Lions) come near the idea.
- Ours differ: no white helmet (rule 5 keeps every helmet at 0.556 or darker), no logo or number, and tints none of those teams wear (ice, platinum, heather).
- The intake check against current NFL uniforms must still run before merge.

### Hand figures

Method:
- The exact sRGB transfer, with DESIGN.md's hand weights. Typical, protanopia, deuteranopia and tritanopia in that order.
- The code test (P8B22) is the authority. If it puts a figure under a floor, the trim moves, never the floor.

Fills (exact method):
- cobalt 0.143 / 0.168 / 0.128 / 0.152;
- red 0.142 / 0.090 / 0.177 / 0.142;
- purple 0.131 / 0.133 / 0.132 / 0.138;
- black 0.013 in all four.

Light-tier fills (as in kit-and-builds.md):
- orange 0.422 / 0.357 / 0.464 / 0.416;
- silver 0.595;
- lilac 0.396 / 0.396 / 0.398 / 0.404;
- azure 0.350 / 0.395 / 0.322 / 0.357.

References: `color.line` 0.923, `outlineDark` 0.004, light stripe 0.067 / 0.072 / 0.063 / 0.066.

Trim L:

| Slot | Typical | Prot | Deut | Trit |
|---|---|---|---|---|
| 1 red #C0C2C7 | 0.539 | 0.541 | 0.538 | 0.540 |
| 2 cobalt #B8C4D6 | 0.545 | 0.556 | 0.539 | 0.547 |
| 5 purple #C0BACD | 0.507 | 0.508 | 0.508 | 0.509 |
| 6 lilac #C6BEB0 | 0.520 | 0.512 | 0.524 | 0.518 |
| 7 azure #C9BFAE | 0.527 | 0.518 | 0.533 | 0.526 |
| 0 orange #CBBFAC (kept) | 0.530 | 0.519 | 0.536 | 0.528 |
| 3 silver #8E9CAE (kept) | 0.326 | 0.335 | 0.321 | 0.328 |

Against every rule that remains (lowest of four visions, with the vision):

| Slot | Rule 2: jersey-color marks on helmet, 2.5 (dark) | Light tier: dark marks on helmet | Rule 3: helmet on light stripe, 3 | Rule 5: below `color.line`, 1.6 | Rule 7 / helmet vs jersey | Trim vs black (P8B22), 2.0 |
|---|---|---|---|---|---|---|
| 0 orange | | 10.5 (prot) | 4.66 (prot) | 1.66 (deut) | 1.23 typical, near-neutral | |
| 1 red | 2.59 (deut); 3.06 typ, 4.23 prot, 3.08 trit | | | 1.65 | 2.59 (deut) | 9.3 (prot) |
| 2 cobalt | 2.78 (prot); 3.09 typ, 3.31 deut, 2.96 trit | | | 1.61 (prot) | 2.78 (prot) | 9.4 (deut) |
| 3 silver | | 6.9 (deut) | 3.16 (prot) | 2.53 | 1.72 typical | |
| 4 black | white on black 15.4 | | | | 1.00 (rule 4) | |
| 5 purple | 2.97 (trit); 3.07 typ, 3.06 prot, 3.06 deut | | | 1.75 | 2.97 (trit) | 8.8 (typ) |
| 6 lilac | | 10.4 | 4.61 (prot) | 1.70 (deut) | 1.28 typical (1.25 trit), near-neutral | |
| 7 azure | | 10.5 | 4.66 (prot) | 1.67 (deut) | 1.44 typical (1.28 prot), near-neutral | |

- The fills against black stay as today: red 2.2 (prot), cobalt 2.83, purple 2.89.
- The clash kit stays as today: lilac and azure in their fill with white marks, 2.18 and 2.43.

**Ball first.**
- Every helmet stays at 0.556 or darker, 1.6 below the paint, the white rings and the ball's outline. That is the same ceiling orange's cream already meets, and on the field orange's kit didn't beat the ball.
- What's new is more light area: three teams now wear light helmets and pants. The deep-pass still is the test.
- If the ball loses, the fallback is the dark teams' pants in their jersey color, with only the helmet light. That cuts the light area by about 40% and still uses four colors. Lowering the helmets instead would drop cobalt's marks under 2.5 under protanopia.

**Side cues (D6).**
- The N stripe and S bar keep their shapes, rows and columns in every build.
- On red, cobalt and purple they become dark on light: 2.59 or better, against white on the old dark helmets at 6.66 or better.
- The grayscale stills test them. The 8-figure facing test in kit-and-builds.md runs again.

## 2. Builds

### What blocked a bigger gap, exactly

- **Big: the 14 by 14 cell.** Big already fills it: its pads and hips run from c1 to c12 with ring on c0 and c13, and P8B1 keeps fill off the edge columns. There is no room to widen inside 14 columns.
  - The cell is fixed in three places: D4 sizes `k` from 14 (`14k <= (markPx + 2) * bs`), the atlas cell is `14k` square, and P8B1 checks 14 characters a row.
- **Slim: no coded rule, my own line.** DESIGN.md Marks, Build says "slim is 12 wide". I held slim's shoulders outside the helmet window so the head wouldn't look oversized (the Big Helmet proportion Joseph passed on).
  - The helmet window (c3 to c10, P8B32) sets slim's floor at the head, not the body.
  - So slim can go to 10 wide, the helmet's 8 plus one a side, with no coded rule changed except the DESIGN.md wording.
- **Height: the 14-row cell.** A taller slim would need 16 rows. I don't propose it. Slim is WR, CB and S, and CB and S are defense, whose labels sit 2 px above the footprint.
  - A 16-row figure overflows the footprint by 1 CSS px a side at DPR 2 and 3, and on a 2.625 Android (figure 18.3 CSS tall) it reaches the label.
  - Narrower reads as taller anyway: at 10 wide and 14 tall, slim is 1.4 times as tall as wide, against mid's 1.0.

### The smallest rule changes

1. **Big's grid is 16 wide by 14 tall.** The scale `k` is still chosen from the 14 grid, so every build shares one `k` and mid's sizes don't move.
   - Big draws `16k` wide. Its atlas cells are `16k` by `14k`, and its blit `dx` is `round(cx * bs) - 8k`. `16k` is even, so the cell's center still lands on a device pixel.
   - Big overflows its footprint sideways only. Labels sit above and below, so they're unaffected.

   | Case | markPx | k | big width, CSS | overflow per side |
   |---|---|---|---|---|
   | Phone, ratio 3 or 2 | 14 | 3 / 2 | 16 | 1 (the D4 allowance, as mid's 2.625 case today) |
   | Android 2.625 | 14 | 3 | 18.3 | 2.2 |
   | 1280x720, ratio 1 | 18 | 1 | 16 | none |
   | 1440x900, ratio 1 | 23 | 1 | 16 | none |
   | 1280x720, ratio 1.5 | 18 | 2 | 21.3 | 1.7 |
   | 1440x900, ratio 2 | 23 | 3 | 24 | 0.5 |

   Cost: on the 2.625 Android and at ratio 1.5, big is up to 2.2 CSS px a side past its footprint. On the line, linemen about 18 CSS px apart keep a gap of about 2 px at 16 wide, and less on the 2.625 phone. They read as a wall, which is the point. Draw order (D8) already handles overlap.
2. **Slim's body is 10 wide** (c2 to c11), the helmet's outline plus one a side. Its legs keep the long stride, out to c0 and c12 in the runs.
3. **P8B32: "same position" becomes "same position relative to the cell's center".** Big's helmet window shifts one column right, c4 to c11 (the jut column c13 or c14 in E), because big's cell is 2 wider. The `h` pixels and the helmet window are otherwise mid's exactly.
4. **The elite pip** uses the figure's drawn width: `figureW = 16k / bs` for big, `14k / bs` otherwise.

Mid stays the base figure and is unchanged except for the `m` letters.

**What this costs the artist.** The 21 slim grids and 21 big grids are redrawn from the samples below. The 21 mid grids only get `m` in their N and S helmets (14 grids). The down grid is unchanged: its helmet has no stripe or bar.

## 3. Guardrails

- **No gradients, shading or dithering.** Every part is one flat color. `m` is either the ring or the jersey color, so figures still use four colors at most, the NES sprite count.
- **D6 side cues.** The helmet is pixel-identical in every build and centered on the spot, and the N stripe and S bar keep their shapes. The 8-figure facing test and the grayscale "backs against faces" line test run again on the stills.
- **The 14 px phone read.** Mid stays 14 px at DPR 2 and 3. Big is 16 and slim is 10 wide inside the same 14 rows. All read tests in kit-and-builds.md stay. Read test 1 (build) tightens to "every figure sorted right" on the phone, and to "big, mid and slim told apart" at ratio 1.
- **Carry-over.** Accepted shapes carry over wherever the builds allow:
  - mid unchanged;
  - the helmet unchanged;
  - every pose kept, including the slim throw arm at mid's column (now c12 at 10 wide, outside the body);
  - the notch rules unchanged.

## 4. Sample grids

The artist renders these first, as an x8 sheet and as DPR 1, 2 and 3 field stills, in color and grayscale, for cobalt against orange and red against black.

- Alphabet: `.` clear, `o` ring, `f` jersey, `h` helmet, `p` pants, `m` mark (facemask bar and back stripe).
- P8B1 as today, with `m` added: no `f`, `h`, `p` or `m` on an edge row or column, and none 4-adjacent to `.`. Big's edge columns are c0 and c15.
- I checked every grid by hand for the edges, the adjacency and three-sided notches. The artist runs check.py on them.

### Mid (14 by 14): N set and S set re-lettered, E runA unchanged

```
mid N set              mid S set              mid E runA (no m in E)
"..............",      "..............",      ".....oooooo...",
"....oooooo....",      "....oooooo....",      "....ohhhhhho..",
"...ohhmmhho...",      "...ohhhhhho...",      "....ohhhhhho..",
"...ohhmmhho...",      "...ohhhhhho...",      "....ohhhhhhoo.",
"...ohhmmhho...",      "...ohmmmmho...",      "..ooohhhhhhoo.",
".ooohhhhhhooo.",      ".ooohhhhhhooo.",      ".offfooooooo..",
"offfoooooofffo",      "offfoooooofffo",      ".offfffffffo..",
"offffffffffffo",      "offffffffffffo",      "..offfffofo...",
"ofoffffffffofo",      "ofoffffffffofo",      "..offffffofo..",
".ofoffffffofo.",      ".ofoffffffofo.",      "...opppppoo...",
"..ofoppppofo..",      "..ofoppppofo..",      "..oppooooppo..",
"..oppooooppo..",      "..oppooooppo..",      "..oppo..oppo..",
"..oppo..oppo..",      "..oppo..oppo..",      "...oooo..oooo.",
"..oooo..oooo..",      "..oooo..oooo..",      "..............",
```

### Big (16 wide by 14 tall): full width, pads up to the helmet, wide splayed feet

The helmet window is c4 to c11, mid's shifted one column right. Notches:
- N set and S set: none.
- E runA: r7 c12, the forward arm, as mid's r7 c11.

```
big N set
"................",
".....oooooo.....",
"....ohhmmhho....",
"....ohhmmhho....",
".oooohhmmhhoooo.",
"offfohhhhhhofffo",
"offffooooooffffo",
"offffffffffffffo",
"offoffffffffoffo",
"offoffffffffoffo",
".oooppppppppooo.",
".opppoooooopppo.",
"opppo......opppo",
"ooooo......ooooo",
```

```
big S set (rows 0 to 4 differ from N; rows 5 to 13 as big N set)
"................",
".....oooooo.....",
"....ohhhhhho....",
"....ohhhhhho....",
".oooohmmmmhoooo.",
```

```
big E runA
"......oooooo....",
".....ohhhhhho...",
".....ohhhhhho...",
".ooooohhhhhhoo..",
"offffohhhhhhoo..",
"offffoooooooo...",
"offfffffffffo...",
"offffffffofo....",
"offfffffffofo...",
"oppppppppppoo...",
"opppoooooopppo..",
"opppo....opppo..",
".oooo....ooooo..",
"................",
```

### Slim (14 by 14, body 10 wide): narrow shoulders and hips, long stride

The helmet window is c3 to c10, as mid's. Notches:
- N set and S set: none.
- E runA: r7 c10, the forward arm.

```
slim N set             slim S set             slim E runA
"..............",      "..............",      ".....oooooo...",
"....oooooo....",      "....oooooo....",      "....ohhhhhho..",
"...ohhmmhho...",      "...ohhhhhho...",      "....ohhhhhho..",
"...ohhmmhho...",      "...ohhhhhho...",      "....ohhhhhhoo.",
"...ohhmmhho...",      "...ohmmmmho...",      "...oohhhhhhoo.",
"...ohhhhhho...",      "...ohhhhhho...",      "...ofooooooo..",
"..ofoooooofo..",      "..ofoooooofo..",      "...offffffo...",
"..offffffffo..",      "..offffffffo..",      "...offfofo....",
"..ofoffffofo..",      "..ofoffffofo..",      "...offffofo...",
"..ofoffffofo..",      "..ofoffffofo..",      "..opppppooo...",
"..ooppppppoo..",      "..ooppppppoo..",      ".oppoooooppo..",
"..oppooooppo..",      "..oppooooppo..",      "oppo.....oppo.",
"..oppo..oppo..",      "..oppo..oppo..",      "oooo.....oooo.",
"..oooo..oooo..",      "..oooo..oooo..",      "..............",
```

### What the stills must show (Joseph picks from these)

1. compare_bold_dpr3.png: today, kit only, builds only, and both. Cobalt against orange, the same play as compare_final_dpr3.png.
2. Red against black and purple against lilac at DPR 3, color and grayscale.
3. The line: five big N set against four big S set, two slim split wide, at DPR 1 (x3 view), 2 and 3.
4. The deep pass at the release, for the ball-first read.

## 5. Text changes if Joseph picks it (old and new, marked Joseph 2026-12-13)

What changes and why:
- Dark color teams take light helmets and pants with jersey-color marks, because a dark helmet on a dark jersey can't split by more than about 1.45, and that doesn't show at 14 px.
- Lilac and azure take hue-opposite neutrals.
- Big widens to 16 and slim narrows to 10, because the old 14/14/12 builds were too close to read on the field.
- If he takes only the kit, apply items K1 to K9. If he takes only the builds, apply B1 to B9.

### Kit

K1. DESIGN.md Team colors, Trim (line 186).
- Old: "Trim (`TEAM_TRIM`, Joseph 2026-12-13): on the field, a player's helmet and pants are in his team's trim, and his jersey, sleeves and hands are in its fill."
- New: "Trim (`TEAM_TRIM`, Joseph 2026-12-13): on the field, a player's helmet and pants are in his team's trim, and his jersey, sleeves and hands are in its fill. The helmet's marks (the back stripe and the facemask bar) are in the ring color, except on red, cobalt and purple, whose light helmets carry them in the jersey color."

K2. Rule 2 (line 188).
- Old: "2. Dark tier: the white facemask on the helmet at 4.5:1 or better."
- New: "2. Dark tier, except black: a light helmet and pants, with the marks in the jersey color at 2.5:1 or more on the helmet (above the clash kit's accepted 2.18). Black keeps white marks on its black helmet (rule 4) (Joseph 2026-12-13)."

K3. Rule 7 (line 193).
- Old: "7. Helmet against jersey in typical vision, black excepted: 1.4:1 or more for a trim in its slot's hue family, 1.2:1 or more for a near-neutral trim (HSL saturation 0.25 or less), whose loss of the jersey's color carries the rest. A same-hue helmet has only value to split it, and at 1.25 it vanished on cobalt at gameplay distance (Joseph 2026-12-13)."
- New: "7. Helmet against jersey: on the dark tier, rule 2's 2.5:1 in all four visions; on the light tier, 1.2:1 or more in typical vision with a near-neutral trim (HSL saturation 0.25 or less), whose loss of the jersey's color carries the rest. Black excepted. A dark helmet on a dark jersey can split by about 1.45 at most, and that did not show at 14 px (Joseph 2026-12-13)."

K4. The trim table (lines 197 and 198).
- Old: "| Trim | #CBBFAC | #575359 | #34518E | #8E9CAE | #1D1E22 (fill) | #554872 | #C2C2C6 | #A9C4DE |" and "| Name | lantern glass | mesa basalt | bay navy | marsh steel | iron | sentinel plum | loon gray | kingfisher ice |"
- New: "| Trim | #CBBFAC | #C0C2C7 | #B8C4D6 | #8E9CAE | #1D1E22 (fill) | #C0BACD | #C6BEB0 | #C9BFAE |" and "| Name | lantern glass | mesa platinum | bay ice | marsh steel | iron | sentinel heather | loon linen | kingfisher sand |"
- Add a row: "| Marks | ring | jersey | jersey | ring | ring | jersey | ring | ring |"

K5. Contrast checks, Team against team (line 253).
- Old: "Lowest: the trims against black, 2.03 (purple, typical), 2.05 (cobalt, deuteranopia), 2.20 (red); among the fills, red's against black under protanopia, about 2.2 (Joseph 2026-12-13)."
- New: "Lowest: red's fill against black under protanopia, about 2.2; the trims against black are 8.8 (purple) or more (Joseph 2026-12-13)."

K6. Contrast checks, Trims (lines 255, 257 and 258).
- Line 255.
  - Old: "  - Dark tier, white facemask on the helmet: 6.66 (cobalt, protanopia) or better."
  - New: "  - Dark tier, jersey-color marks on the light helmet: 2.59 (red, deuteranopia) or better; black's white marks on its helmet 15.4 (Joseph 2026-12-13)."
- Line 257.
  - Old: "  - Every trim against `color.line`: 1.61 (azure, protanopia) or more."
  - New: "  - Every trim against `color.line`: 1.61 (cobalt, protanopia) or more."
- Line 258.
  - Old: "  - Helmet against jersey in typical vision, black excepted: near-neutral trims 1.23 (orange) or more; trims in their slot's family 1.42 (cobalt) or more (Joseph 2026-12-13). Under protanopia red's helmet and jersey meet at about 1.0, and the chin seam splits them."
  - New: "  - Helmet against jersey, black excepted: dark tier 2.59 (red, deuteranopia) or more in all four visions; light tier 1.23 (orange) or more in typical vision, near-neutral trims (Joseph 2026-12-13)."

K7. Marks, Grid (line 407).
- Old: "Inside a figure, ring pixels have five jobs only: the chin seam, the arm splits, the leg seam, the facemask and the back-view helmet stripe."
- New: "Inside a figure, ring pixels have three jobs only: the chin seam, the arm splits and the leg seam. The facemask bar and the back-view helmet stripe are mark pixels (`m`): the ring color, or the jersey color on a light helmet (Team colors, Trim), never a fifth color (Joseph 2026-12-13)."

K8. Marks, Facing (line 411).
- Old: "Up (back view: a plain shell with a 2 px ring stripe down from the crown), down (front view: a 4 px ring facemask bar across the helmet)"
- New: "Up (back view: a plain shell with a 2 px stripe down from the crown), down (front view: a 4 px facemask bar across the helmet), both in the helmet's mark color (Joseph 2026-12-13)"

K9. Spec docs/specs/m2-8bit-players.md.
- Kit, rules 2 and 7 (lines 133 and 138).
  - Old: "  2. Dark tier: white facemask on the helmet at 4.5:1 or better." and line 138's rule 7 as it stands.
  - New: "  2. Dark tier, except black: light helmet and pants, marks in the jersey color at 2.5:1 or more on the helmet (Joseph 2026-12-13)." and "  7. Helmet against jersey: dark tier by rule 2; light tier 1.2:1 or more in typical vision with a near-neutral trim (HSL saturation 0.25 or less) (Joseph 2026-12-13)."
- Kit, the sentence after "both mapped to the trim slot.":
  - Add: "`m` (the facemask bar and the back stripe) maps to `TeamInk.mark`: the fill when the ring is `COLOR.line` and the trim is not the fill, otherwise the ring (Joseph 2026-12-13)."
- P8B1 (line 325).
  - Old: "  - every grid has 14 rows of 14 characters from `.`, `o`, `f`, `h` and `p`;"
  - New: "  - every grid has 14 rows of 14 characters (16 for big) from `.`, `o`, `f`, `h`, `p` and `m` (Joseph 2026-12-13);"
- P8B1 (line 326).
  - Old: "there is no `f`, `h` or `p` in row 0, row 13, column 0 or column 13"
  - New: "there is no `f`, `h`, `p` or `m` in row 0, row 13, the first column or the last"
- P8B2 (line 329).
  - Old: "the ring and the trim, or three values when the trim equals the fill (black, the clash kit). `h` and `p` both map to the trim."
  - New: "the ring and the trim, or three values when the trim equals the fill (black, the clash kit). `h` and `p` both map to the trim, and `m` to `TeamInk.mark`, which is the fill or the ring, so no fifth value (Joseph 2026-12-13)."
- P8B21 (line 372): add "`TeamInk.mark` is the fill for a white-ring team whose trim is not its fill, and the ring otherwise (Joseph 2026-12-13)."
- P8B22 (line 374).
  - Old: "rule 2 (4.5:1)"
  - New: "rule 2 (jersey-color marks on the helmet 2.5:1, red, cobalt and purple; Joseph 2026-12-13)"
- P8B22 (line 375).
  - Old: "  - in typical vision: rule 7 (1.4:1 for a trim in its slot's hue family, 1.2:1 for a near-neutral trim, HSL saturation 0.25 or less, computed from the hex) (Joseph 2026-12-13)."
  - New: "  - in typical vision: rule 7 for the light tier (1.2:1, near-neutral trim, HSL saturation 0.25 or less, computed from the hex) (Joseph 2026-12-13)."
- tokens.ts `TEAM_TRIM`: as in section 1.

### Builds

B1. DESIGN.md Marks, Build (line 408).
- Old: "Big is full width, with no neck and 3 px legs; slim is 12 wide, with a pinched waist and a longer stride; mid is the base figure. The helmet is pixel-identical in every build,"
- New: "Big is 16 wide, two more than mid, low, with no neck, 3 px legs and a wide stance; slim is 10 wide, the helmet's width plus one pixel a side, with a long stride; mid is the base figure, 14 wide. All three are 14 tall. The helmet is pixel-identical in every build and centered on the player's spot (Joseph 2026-12-13),"

B2. DESIGN.md Marks, Size (line 409): add after the first sentence.
- New: "Big's grid is 16 wide and is drawn at the same `k`, so it can reach up to about 2 CSS px past its footprint on each side (the 2.625 Android, ratio 1.5), sideways only (Joseph 2026-12-13)."

B3. Spec D4 (line 55).
- Old: "That lets a figure overflow its footprint by at most 1 CSS px on each side. Drawn size in CSS px: `figurePx = 14k / bs`."
- New: "That lets a figure overflow its footprint by at most 1 CSS px on each side, top and bottom always, and sideways for mid and slim. Big's grid is 16 wide and is drawn at the same `k`, so it overflows sideways by up to about 2.2 CSS px (table below). Drawn size in CSS px: `figurePx = 14k / bs` tall; width `figureW = 16k / bs` for big and `14k / bs` otherwise (Joseph 2026-12-13)."
- Add the big-width table from section 2 under the D4 table.

B4. Spec Atlas (line 120).
- Old: "Cells are `14k` square."
- New: "Cells are `14k` square, except big's, which are `16k` wide by `14k` tall (Joseph 2026-12-13)."

B5. Spec Blit (line 123).
- Old: "The destination is `dx = round(cx * bs) - 7k`"
- New: "The destination is `dx = round(cx * bs) - 7k` (`- 8k` for big)"

B6. P8B5 (line 332).
- Old: "every figure blit is `drawImage(atlas, sx, sy, 14k, 14k, dx, dy, 14k, 14k)`"
- New: "every figure blit is `drawImage(atlas, sx, sy, w, 14k, dx, dy, w, 14k)` with `w = 16k` for big and `14k` otherwise (Joseph 2026-12-13)"

B7. P8B24 (line 379): add at the end.
- New: "Here `figurePx` is the figure's drawn width, `16k / bs` for big (Joseph 2026-12-13)."

B8. P8B32 (line 404).
- Old: "the big and slim grids have exactly the mid grid's `h` pixels, and every pixel of the mid grid's helmet window:"
- New: "the big and slim grids have exactly the mid grid's `h` pixels, and every pixel of the mid grid's helmet window, at the same offset from the cell's center (one column right in big's 16-wide grid):"

B9. docs/specs/m2-8bit-players-art/kit-and-builds.md, read test 1.
- Old: "Pass: every big and slim right, at most one mid misplaced."
- New: "Pass: all 9 right (Joseph 2026-12-13)."
- At ratio 1, item 1.
  - Old: "1. Big and slim are told apart every time. A mid confused with either is reported, not a fail."
  - New: "1. Big, mid and slim are told apart every time (Joseph 2026-12-13)."

### Both

- docs/DESIGN_HISTORY.md, a new entry "2026-12-13, Joseph: "Push it further"". It quotes him, gives the lead's read and the rulings above, and lists the replaced text word for word.
- docs/ASSETS.md, `mark.player` Notes: "Bold pass 2026-12-13: light kits for red, cobalt and purple with jersey-color marks; big 16 wide, slim 10 wide; the 42 big and slim grids redrawn and re-reviewed (P8B33)."

## 6. Recommendation

Take both, and if only one, take the kit.

- **The kit** fixes what Joseph and the lead actually saw. Cobalt's kit didn't show because no dark helmet on a dark jersey can show at 14 px under our rules.
  - Light helmets with jersey-color stripes give all three dark color teams a kit you see from across the field, with no new color, no shape change and every D6 cue intact.
  - It costs five hexes, one letter and two rule rewrites.
- **The builds** make the field read as football: a wall of wide linemen, slender receivers split wide, everyone else in between.
  - They cost more: 42 grids redrawn, a 16-wide atlas cell for big, and up to about 2 CSS px of sideways overflow on the 2.625 Android and at ratio 1.5.
  - I think the wall at the line is worth it. It is the one picture that says "football" before anyone reads a label.
- **Fun check.** A glance should now tell you whose ball it is (the kits) and who is who (big, mid, slim) before the play starts. The point of an 8-bit football game is reading the formation at a glance, and this makes the formation readable.
- **What I chose not to do:**
  - gold helmets (rule 1, orange's family);
  - white helmets (rule 5, the ball);
  - a side stripe in E and W, or a stripe on S (D6);
  - a fifth color for separate helmet and pants;
  - a taller slim (labels above the defense);
  - a light kit for black (P8B22).
