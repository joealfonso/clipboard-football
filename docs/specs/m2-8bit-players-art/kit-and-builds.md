# Home Kit plus Builds: final brief

**Scope (Joseph 2026-12-13):** both the Home Kit and the Builds ship in the 8-bit players build. A stale answer button briefly read as "A now, C later"; Joseph confirmed "A and C together" the same day.

Art-director, 2026-12-13. Joseph saw stills/compare_dpr3.png and chose A (Home Kit) and C (Builds) together, both in this build (Joseph 2026-12-13). This brief supersedes the trims in directions.md. Joseph saw the first-pass trims in the stills, and the first tuned trims below in the final comparison still (compare_final_dpr3.png) on 2026-12-13. Cobalt's and purple's trims were changed after his look, at the grid review the same day, and he hasn't seen those two.

Suggested home in the repo: docs/specs/m2-8bit-players-art/kit-and-builds.md, with the spec and DESIGN.md pointing to it (part 3).

## What changed since directions.md, and why

- **Every trim retuned.** The stills showed four faults:
  - Orange's cream helmet is the lightest thing on any figure and competes with the ball.
  - Cobalt's slate reads as dull gray, and in grayscale it lands near orange.
  - Silver's and lilac's trims sit too close to their fills.
- **Rules 1 to 4 kept as they were.** Rules 5 to 7 are new:
  - Rule 5, a brightness ceiling, fixes orange and keeps any trim from competing with the ball.
  - Rule 6, a clash kit, lets lilac and azure have light helmets without losing the white facemask in their one exception matchup.
  - Rule 7 is a floor on helmet against jersey, which answers "too close to the fill".
- **The tone rule.** P8B22 and its extension to the matchups where both teams ring white are unchanged in substance. Only the figures are new.
- **Builds come from `TLMark.position` only.** The helmet is pixel-identical in every build, so all of the facing reads accepted on 2026-12-11 carry over. Builds differ only below the chin seam.
- **Down grid.** One shared down grid for all three builds. Under the ball, a build would show only at the two ends, and the ends are the helmet (identical) and the pants.

---

## 1. `TEAM_TRIM`

Superseded in part: this part's trims for red, cobalt, purple, lilac and azure, and its rules 2 and 7, are replaced by docs/specs/m2-8bit-players-art/bold-pass.md (the bold kit) (Joseph 2026-12-13).

### The rules (DESIGN.md Team colors, "Trim")

1. **Family.** A trim is in its own slot's hue family or neutral, never in another family. So hue never points at a team the slot can meet.
2. **Dark tier.** The white facemask and stripe on the helmet stay at 4.5:1 or better in all four visions (trim L 0.166 or less). The facing cue stays near today's 5.06.
3. **Light tier.** The helmet carries the figure on the light stripe at 3:1 or better in all four visions (L about 0.316 or more, protanopia the binding case), as a light-tier fill must.
4. **Black.** Black's trim is its fill. In the white-ring matchups, red under protanopia sits 2.2 from black, so any visible dark trim would land between the two teams.
5. **Ceiling (new).** Every trim is 1.6:1 or more darker than `color.line` in all four visions (L 0.558 or less). Why: the paint, the white rings and the ball's white outline stay the brightest small things on the field, so the ball is still the first small thing the eye finds. This is the orange fix.
6. **Clash kit (new).** Under the field ring exception (silver against lilac or azure), the team that rings white plays in its fill: trim = fill for that game, in `fieldInk`. Why: a white facemask on a light helmet falls to about 1.6, and on the fill it keeps the 2.18 (lilac) and 2.43 (azure) DESIGN.md already accepts. It costs those two teams their kit in two of the 64 pairings. Real teams change kits for a clash too.
7. **Split (new).** Helmet against jersey in typical vision, black excepted (rule 4): 1.4:1 or more for a trim in its slot's hue family, 1.2:1 or more for a near-neutral trim (HSL saturation 0.25 or less). Why: the parts must read apart. A near-neutral helmet drops the jersey's color as well as its value; a same-hue helmet has only value, and 1.25 vanished on cobalt at the grid review. The ring's chin seam still does the rest, in every vision (Joseph 2026-12-13).

**Team against team (P8B22, with the extension).** In every matchup the two figures either ring in opposite tones, or both ring white. Both ring white only for black against red, cobalt or purple, and then every part color of one team (fill, trim) is 2.0:1 or more from every part color of the other, in all four visions. Rule 4 makes all of black 0.013, so the extension comes down to red, cobalt and purple trims at L 0.0764 or more in every vision. Mixed-tier pairs ring in opposite tones. Light-light pairs ring in opposite tones through `fieldInk`.

### Final values

| Slot | Team | Tier | Fill | Trim | Name | Family |
|---|---|---|---|---|---|---|
| 0 | Harborview Lanterns | light | #F29A2E | **#CBBFAC** | lantern glass | neutral (warm) |
| 1 | Red Mesa Comets | dark | #C62F2F | **#575359** | mesa basalt | neutral |
| 2 | Cobalt Bay Herons | dark | #3263D2 | **#34518E** | bay navy | blue |
| 3 | Saltmarsh Otters | light | #C3CCD3 | **#8E9CAE** | marsh steel | neutral (cool) |
| 4 | Iron Hollow Smelters | dark | #1D1E22 | **#1D1E22** | (its fill, rule 4) | neutral |
| 5 | Northgate Sentinels | dark | #7A4EBA | **#554872** | sentinel plum | purple (near-neutral) |
| 6 | Lake Verity Loons | light | #B99BE8 | **#C2C2C6** | loon gray | neutral |
| 7 | Brightwater Kingfishers | light | #45A8E6 | **#A9C4DE** | kingfisher ice | blue |

```ts
export const TEAM_TRIM: readonly string[] = ["#CBBFAC", "#575359", "#34518E", "#8E9CAE", "#1D1E22", "#554872", "#C2C2C6", "#A9C4DE"];
```

### Hand figures

By hand on 2026-12-13, with DESIGN.md's hand weights (no clamp) and sRGB linearized from a table at steps of 8 with linear interpolation. Figures may be off by about 0.01. The code test (P8B22, full method) is the authority; if it puts any figure under its floor, the trim moves, never the floor.

Reference luminances (typical, protanopia, deuteranopia, tritanopia):
- `color.line` 0.923 in all four.
- `color.outlineDark` 0.004.
- Light stripe 0.067, 0.072, 0.063, 0.066.
- Black 0.013 in all four.

Trim L:

| Slot | Typical | Prot | Deut | Trit |
|---|---|---|---|---|
| 0 orange #CBBFAC | 0.530 | 0.519 | 0.536 | 0.528 |
| 1 red #575359 | 0.090 | 0.089 | 0.090 | 0.090 |
| 2 cobalt #34518E | 0.086 | 0.096 | 0.079 | 0.089 |
| 3 silver #8E9CAE | 0.326 | 0.335 | 0.321 | 0.328 |
| 4 black #1D1E22 | 0.013 | 0.013 | 0.013 | 0.013 |
| 5 purple #554872 | 0.078 | 0.078 | 0.078 | 0.080 |
| 6 lilac #C2C2C6 | 0.542 | 0.542 | 0.541 | 0.542 |
| 7 azure #A9C4DE | 0.532 | 0.553 | 0.519 | 0.535 |

Rule checks, worst of the four visions (each column shows the lowest figure and the vision it comes from):

| Slot | Rule 2: white mask on helmet (dark tier) | Rule 3: helmet on light stripe (light tier) | Dark mask on helmet (light tier) | Rule 5: below white paint | Rule 7: helmet against jersey, typical (lowest of four) | Extension: trim against black (white-ring pairs) |
|---|---|---|---|---|---|---|
| 0 orange | | 4.66 (prot) | 10.8 | 1.66 (deut) | 1.23 (1.14 deut) | |
| 1 red | 6.96 | | | | 1.38 (1.01 prot) | 2.20 |
| 2 cobalt | 6.66 (prot) | | | | 1.42 (1.37 deut) | 2.05 (deut) |
| 3 silver | | 3.16 (prot) | 7.0 | 2.53 | 1.72 (1.69 prot) | |
| 4 black | 15.4 (its fill) | | | | 1.00 (rule 4) | |
| 5 purple | 7.51 (trit) | | | | 1.42 (1.42 typ) | 2.03 (typ) |
| 6 lilac | | 4.85 (prot) | 11.0 | 1.64 | 1.33 (1.30 trit) | |
| 7 azure | | 4.94 (prot) | 10.8 | 1.61 (prot) | 1.46 (1.36 prot) | |

Cobalt and purple were recomputed at the grid review with the exact sRGB transfer, not the step-8 table (Joseph 2026-12-13).

The fills against black stay as today: red 2.21 (prot), cobalt 2.83, purple 2.89. Under the clash kit, lilac and azure show their fill as the helmet, with the white mask at 2.18 and 2.43 (DESIGN.md, already accepted).

### What each fix does, and what it can't do

- **Orange (lantern glass).** It drops from L 0.77 (cream) to 0.53, 1.66 below the paint in the worst vision, so it no longer rivals the ball's white outline. It stays the light, warm "glass" helmet the artist read as a uniform. The split from the jersey is modest: 1.23 typical, 1.14 deuteranopia. The chin seam carries it.
- **Cobalt (bay navy).** A navy in cobalt's hue, less saturated than the fill and 1.42 darker. Revised at the grid review: bay blue's 1.25 vanished on the field. Limit: the extension floors it at about 0.076 and rule 7 caps it at about 0.088, so if it still reads weak, the next step is a grayer navy, never a lighter helmet, which would cost the white facemask (Joseph 2026-12-13).
- **Silver (marsh steel).** It goes from 1.47 to 1.72 against the jersey, the strongest split of the light teams. It sits near the rule 3 floor (3.16 under protanopia).
- **Lilac (loon gray).** A light neutral helmet against the lavender jersey, 1.33 in every vision, up from 1.11. Lilac's fill sits in the middle of the band rules 3 and 5 allow (0.32 to 0.56). Nothing in the band can get past about 1.36, so 1.33 is close to the maximum. Rule 6 is what makes a light helmet possible here.
- **Azure (kingfisher ice).** A pale in-family blue, 1.46 typical, by the same logic as lilac.
- **Red (mesa basalt).** A near-black graphite. No red-family trim works: maroon falls under the black floor under protanopia, and a lighter red can't split from the fill under rule 2. The split is 1.38 typical but 1.01 under protanopia, where red itself darkens to near the basalt. There the chin seam is the split.
- **Purple (sentinel plum).** A dusky, near-neutral plum in purple's hue, 1.42 darker than the fill, so it splits by color and value as orange's does. Revised at the grid review from sentinel violet (1.27) (Joseph 2026-12-13).

---

## 2. Artist's brief: the full grid set in kit letters

The alphabet is `.` clear, `o` field ring, `f` jersey (with the sleeves and hands), `h` helmet, `p` pants. `h` and `p` share the trim slot. Every grid is 14 by 14. Draw N, E and S; W is E mirrored in code.

### Rules for every grid (P8B1, extended)

- No `f`, `h` or `p` in row 0, row 13, column 0 or column 13. None of them is 4-adjacent to a `.`.
- `h` is every fill pixel of the head above the chin seam. An arm raised beside the helmet stays `f`.
- `p` is every leg pixel, plus the waist row: the row directly above the legs, except where an arm or forearm crosses it, which stays `f`. Hands and sleeves stay `f`.
- **The helmet is identical in every build.** For each facing and pose, the `h` pixels and the helmet's `o` pixels (outline, facemask, stripe, jut) are exactly the Mid grid's. Builds differ only below the chin seam. P8B32 tests this.
- **Notches.** A `.` with `o` on three sides is allowed only as a hand or arm notch: the clear pixel where an arm or hand ends. Each one is listed in the grid's `NOTCHES` entry, and art-director confirms each at review. Also allowed: the jaw gap under the E engaged jut (r5 c13), and every notch already in the accepted mid shapes (mid E r11 c6 under the stride, r9 c2 at the back of the hip, runB r7 c1 at the elbow). A new notch drawn at the crotch, between the legs, at the neck or on the helmet in a big or slim grid is a fault (Joseph 2026-12-13).
- **On the artist's checker flags: confirmed, allowed.** The flags in the A and Slim samples are all hand or arm notches:
  - A, on Mid's shapes: N and S runA r10 c2; pass r9 c2 and c11; runB r10 c11; E runs r7 c11 (arm) and r9 c11 (hand). These are in the accepted grids.
  - Slim S set: r10 c2 and c11 (the hand on the thigh).
  - Slim E runA: r7 c11 and r9 c11.
  - B's flags are moot.

### 2a. Re-lettering the 22 Mid grids

Shapes don't change, only letters. Rows r0 to r13 and columns c0 to c13, as in playerGrids.ts.

| Grid | `h` (helmet) | `p` (pants) |
|---|---|---|
| N set, S set | all fill r2 to r5 | r10 c5 to 8; r11 to r12 c3 to 4 and c9 to 10 |
| N runA, S runA | all fill r1 to r4 (c4 to 9) | r9 c4 to 9; r10 c4 to 5 and c8 to 9; r11 to r12 c8 to 9 |
| N pass, S pass | all fill r1 to r4 | r9 c4 to 9; r10 to r11 c4 to 5 and c8 to 9 |
| N runB, S runB | all fill r1 to r4 | r9 c4 to 9; r10 c4 to 5 and c8 to 9; r11 to r12 c4 to 5 |
| N engaged1 | r1 to r4, c4 to 9 only (the arms at c1 and c12 stay `f`) | r9 c3 to 10; r10 to r12 c3 to 4 and c9 to 10 |
| N engaged2 | as engaged1 | r9 c3 to 10; r10 to r11 c3 to 4 and c9 to 10; r12 c3 to 4 |
| S engaged1 | r1 to r4, c4 to 9 | r10 to r12 c3 to 4 and c9 to 10 (r9 is the forearm block, stays `f`) |
| S engaged2 | as engaged1 | r10 to r11 c3 to 4 and c9 to 10; r12 c3 to 4 |
| N throw | r1 to r4, c4 to 9 (the arm at c12 stays `f`) | r9 c4 to 9; r10 c4 to 5 and c8 to 9; r11 to r12 c4 to 5 |
| S throw | r1 to r4, c4 to 9 (the arm at c1 stays `f`) | r9 c4 to 9; r10 c4 to 5 and c8 to 9; r11 to r12 c8 to 9 |
| E set | r2 to r5, c6 to 11 | r9 c3 to 8 (the hand at c10 stays `f`); r10 to r12 c3 to 4 and c9 to 10 |
| E runA | r1 to r4, c5 to 10 | r9 c4 to 8; r10 to r11 c3 to 4 and c9 to 10 |
| E pass | r1 to r4, c5 to 10 | r9 c4 to 7; r10 to r11 c5 to 8 |
| E runB | r1 to r4, c5 to 10 | r9 c4 to 8; r10 to r11 c3 to 4 and c9 to 10 |
| E engaged1 | r1 to r4, c6 to 11 | r9 c4 to 9; r10 to r12 c3 to 4 and c9 to 10 |
| E engaged2 | as engaged1 | r9 c4 to 9; r10 to r11 c3 to 4 and c9 to 10; r12 c3 to 4 |
| E throw | r1 to r4, c5 to 10 (the arm at c2 stays `f`) | r9 c3 to 9; r10 to r11 c3 to 4 and c9 to 10 |
| Down (shared by all builds) | c9 to 12 (rows 5 to 9) | the fill in c1 to 4 |

In the down grid, the torso and arms (c5 to 7) stay `f`. The ball covers about c4 to c9, so what shows is a pants end and a helmet end, now in the trim color at both ends, with the seams telling them apart. Fix the stale `DOWN_GRID` comment while there (spec, The art).

### 2b. The Big and Slim builds

Each build gets every pose the Mid set has: N, E and S times set, runA, pass, runB, engaged1, engaged2 and throw. That's 21 grids per build, 42 in all. W is mirrored in code, and the down grid is shared.

**Method.** Start from the Mid grid of the same facing and pose. Keep every `h` pixel and every helmet `o` pixel. Keep the pose's logic: which arm is up, which leg is planted, the run's stride rows, and engaged2's drive step on the legs only. Redraw everything below the chin seam to the build's body rules. Then letter it by the rules above.

**Big (OL, DL): wide, no neck, heavy legs.**
- **Shoulders.** Pad tops one row higher against the helmet than Mid:
  - N and S: on the facemask row (S) or the stripe's last row (N), at c1 to 3 and c10 to 12. Pads beside the jaw at c1 to 2 and c11 to 12.
  - E: the pad top beside the helmet's third shell row, with the pads 3 px wide behind the helmet (c1 to 3).
- **Torso and waist.**
  - N and S: full width c0 to 13, as Mid, with no taper. The arm rows run straight down at the outer columns. Waist row 6 wide at the set (c4 to 9), 8 wide otherwise (c3 to 10).
  - E: torso c1 to 10.
- **Legs.** 3 px each:
  - Set: c2 to 4 and c9 to 11, a wide stance.
  - Stand and run: c3 to 5 and c8 to 10.
  - E: back leg c1 to 3, front leg c8 to 10.
  - Feet on the same rows as Mid's, each a ring row under its leg.
- **Arms.** 1 px, as Mid, on the same rows. Hands rest on the thighs at the set (c2 and c11).
- **Set against stand.** As in Mid, the whole figure drops one row at the set (the crown on r1). The set also reads by the raised shoulders, the hands on the thighs and the wide stance.

**Slim (WR, CB, S): narrow shoulders, pinched waist, long stride.**
- **N and S.**
  - Pads 12 wide (outline c1 and c12), pad tops at c2 to 3 and c10 to 11 beside the jaw (Mid's row).
  - Arms 1 px at c2 and c11.
  - Waist pinched: 2 wide at the set (c6 to 7), 4 wide otherwise (c5 to 8).
  - Legs 2 px, as Mid (set c3 to 4 and c9 to 10, stand c4 to 5 and c8 to 9).
  - Engaged N: the raised arms share the helmet's outline columns (c3, c10), so the figure stays 12 wide.
- **E.**
  - Pads 2 px (c3 to 4); torso c3 to 10, tapering to hips at c4 to 8.
  - Contact frames: legs spread one column wider each way (back c2 to 3, front c10 to 11) and one row longer (feet on r13).
  - Pass frame: legs together, as Mid (c5 to 8), one row longer.

**Anchors** (all kit letters, all checked by hand against the rules above). Big E runA and Slim N set are new; Joseph has not seen those two.

Big S set
```
..............
....oooooo....
...ohhhhhho...
...ohhhhhho...
.ooohoooohooo.
offohhhhhhoffo
offfoooooofffo
offffffffffffo
ofoffffffffofo
ofoffffffffofo
.ofoppppppofo.
.opppoooopppo.
.opppo..opppo.
.ooooo..ooooo.
```

Big N set
```
..............
....oooooo....
...ohhoohho...
...ohhoohho...
.ooohhoohhooo.
offohhhhhhoffo
offfoooooofffo
offffffffffffo
ofoffffffffofo
ofoffffffffofo
.ofoppppppofo.
.opppoooopppo.
.opppo..opppo.
.ooooo..ooooo.
```

Big E runA (new; notches r7 c11, r9 c11)
```
.....oooooo...
....ohhhhhho..
....ohhhhhho..
.oooohhhhhhoo.
offfohhhhhhoo.
offfoooooooo..
offffffffffo..
offfffffofo...
offffffffofo..
oppppppppoo...
opppoooopppo..
opppo..opppo..
.oooo...oooo..
..............
```

Slim S set (notches r10 c2, r10 c11)
```
..............
....oooooo....
...ohhhhhho...
...ohhhhhho...
...ohooooho...
..oohhhhhhoo..
.offooooooffo.
.offffffffffo.
.ofoffffffofo.
..ofoffffofo..
...ofoppofo...
..oppooooppo..
..oppo..oppo..
..oooo..oooo..
```

Slim N set (new; notches r10 c2, r10 c11)
```
..............
....oooooo....
...ohhoohho...
...ohhoohho...
...ohhoohho...
..oohhhhhhoo..
.offooooooffo.
.offffffffffo.
.ofoffffffofo.
..ofoffffofo..
...ofoppofo...
..oppooooppo..
..oppo..oppo..
..oooo..oooo..
```

Slim E runA (notches r7 c11, r9 c11)
```
.....oooooo...
....ohhhhhho..
....ohhhhhho..
....ohhhhhhoo.
...oohhhhhhoo.
..offooooooo..
..offffffffo..
...offffofo...
...offfffofo..
...opppppoo...
..oppooooppo..
.oppo....oppo.
.oppo....oppo.
.oooo....oooo.
```

The facemask jut in every E grid stays where Mid's is: c12, rows 3 and 4, in runA, pass, runB and throw; c13, rows 4 and 5, in set; c13, rows 3 and 4, in engaged1 and engaged2 (P8B32's helmet window) (Joseph 2026-12-13).

### Build lookup

`POSITION_BUILD` in playerGrids.ts maps OL and DL to big, and WR, CB and S to slim. Every other position (QB, RB, TE, LB, K, P), any position not in the table, and a mark with no position all get mid. Only `TLMark.position` decides it: not ratings, not role, not the play.

### Read tests at 14 px (each build must pass; part of P8B29)

On a phone (390x844 at ratio 3, and a phone at ratio 2), in color and grayscale:
1. **Build.** Someone who hasn't seen the grids sorts 9 figures of one team (3 per build, mixed facings, set and stand) into big, mid and slim. Pass: all 9 right (Joseph 2026-12-13).
2. **Facing.** The existing 8-figure facing test passes in each build.
3. **Pose.** Set, stand, run and engaged are named apart in big and in slim, and throw apart from engaged in each.
4. **Line.** Five big N set against four big S set, and two slim split wide, reads as backs against faces in grayscale.
5. **Kit.** Helmet, jersey and pants are named on one figure of each build, and the team of 6 figures is named from a grayscale still.
6. **Ball.** On the deep pass the ball is the first small thing the eye finds, with orange on the field.

On a ratio-1 desktop (1280x720 and 1440x900; 14 px inside an 18 to 23 px footprint):
1. Big, mid and slim are told apart every time (Joseph 2026-12-13).
2. Facing and kit as on the phone.
3. If big against slim fails here, it comes back to art-director. The answer is not a fractional scale.

### Artist deliverables

- The 22 Mid grids re-lettered, and the 42 Big and Slim grids, in playerGrids.ts form, each with its `NOTCHES`.
- An x8 sheet per build, both test pairs: cobalt against orange, and silver against lilac in the clash kit, so lilac shows no trim.
- Field stills at DPR 2 and 3 in color, grayscale and the three simulations.
- The checker's output.
- Nothing ships before art-director ACCEPT.

---

## 3. Text changes (old and new, against the current worktree)

Each change is marked "Joseph 2026-12-13". DESIGN.md already has items 1 to 27 of the earlier amendment.

### 3.1 docs/specs/m2-8bit-players.md

**(1) Line 3, append** after "The artist's brief and the reference stills are in the same folder."

New:
> Amended 2026-12-13 (art-director) for Joseph's pick that day, Home Kit plus Builds (Joseph 2026-12-13): What changes, D5, D6, D11, the new D12, The art, P8B1, P8B2, P8B21, P8B22, P8B26, P8B29, the new P8B31 to P8B33, Fun check, Chunks, Files likely touched, What I chose not to do and Joseph's decisions. Kit and build rules: docs/specs/m2-8bit-players-art/kit-and-builds.md.

**(2) What changes, in one paragraph.**

Old:
> Each figure faces one of four directions and takes one of eight poses (stand, set, four run steps, two engaged, throw, down).

New:
> Each figure faces one of four directions and takes one of eight poses (stand, set, four run steps, two engaged, throw, down). He wears his team's kit, a helmet and pants in the team's trim over a jersey in the team's fill, in one of three builds set by his position: big for OL and DL, slim for WR, CB and S, mid for everyone else (Joseph 2026-12-13).

**(3) D5, first paragraph.**

Old:
> Each figure uses three colors: clear, the team fill, and the team's field ring. The ring is `color.line` for a dark-tier fill and `color.outlineDark` for a light-tier fill, as the disc's ring is today.

New:
> Each figure uses four colors (Joseph 2026-12-13): clear, the team fill (the jersey, sleeves and hands), the team trim (`TEAM_TRIM`: the helmet and pants), and the team's field ring. The ring is `color.line` for a dark-tier fill and `color.outlineDark` for a light-tier fill, as the disc's ring is today. Black's trim is its fill, and so is the white-ring team's under the exception below (its clash kit), so those figures show three. The trim rules are D12.

**(4) D5, second paragraph.**

Old:
> Under the matchup rule this happens only for silver against lilac and silver against azure, and the lilac or azure team gets the white ring. Text on that team's blocks (banners, chips, the plate, the bug) keeps the slot's outline color, unchanged.

New:
> Under the matchup rule this happens only for silver against lilac and silver against azure, and the lilac or azure team gets the white ring. Text on that team's blocks (banners, chips, the plate, the bug) keeps the slot's outline color, unchanged. That team also plays in its clash kit, its trim equal to its fill for the game, so its white facemask sits on its fill (2.18 lilac, 2.43 azure) and never on its light helmet, where it would fall to about 1.6 (Joseph 2026-12-13).

**(5) D5, Implementation.**

Old:
> Implementation: a `fieldInk(awayIndex, homeIndex)` in tokens.ts returns `matchupInk` with the exception applied. Field drawing reads `fieldInk`. Nothing that sets text on a team block reads it.

New:
> Implementation: a `fieldInk(awayIndex, homeIndex)` in tokens.ts returns `matchupInk` with the exception applied, trims included (`TeamInk.trim` from `TEAM_TRIM`; the exception's white-ring team gets `trim` equal to `fill`). Field drawing reads `fieldInk`. Nothing that sets text on a team block reads it (Joseph 2026-12-13).

**(6) D6, item 4.**

Old:
> 4. **Tone.** In every resolved matchup, the two teams' figures either ring in opposite tones (white against `outlineDark`) or have fills at least 2.0:1 apart, in typical vision and all three simulations. The tier rule plus D5 guarantee it. By hand the lowest is red against black under protanopia, at about 2.2. P8B22 puts it in a code test.

New:
> 4. **Tone.** In every resolved matchup, the two teams' figures either ring in opposite tones (white against `outlineDark`) or, where both ring white (only black against red, cobalt or purple), have every part color (fill and trim) at least 2.0:1 from every part color of the other, in typical vision and all three simulations. The tier rule, D5 and D12 guarantee it. By hand the lowest is red's fill against black under protanopia, at about 2.2; the trims against black are 2.20 (red), 2.24 (purple) and 2.27 (cobalt). P8B22 puts it in a code test (Joseph 2026-12-13).

**(7) D11, Atlas and Cache.**

Old:
> - **Atlas.** One offscreen canvas per (fill, ring, k). Columns are poses (set, runA, pass, runB, engaged1, engaged2, throw). Rows are N, E, S and W, with W pre-mirrored, plus one row for down (head right, then head left). Cells are `14k` square.

New:
> - **Atlas.** One offscreen canvas per (fill, ring, trim, build, k) (Joseph 2026-12-13). Columns are poses (set, runA, pass, runB, engaged1, engaged2, throw). Rows are N, E, S and W, with W pre-mirrored, plus one row for down (head right, then head left; the down grid is shared by the three builds). Cells are `14k` square.

Old:
> - **Cache.** The cache holds at most the current game's two inks times the `k` values in use, and is cleared on a new game.

New:
> - **Cache.** The cache holds at most the current game's two inks times three builds times the `k` values in use, and is cleared on a new game (Joseph 2026-12-13).

**(8) New D12**, inserted after D11's last bullet. Anchor, old:
> - **DOM.** The canvas factory is injected, so the atlas code runs in tests without a DOM.

New:
> - **DOM.** The canvas factory is injected, so the atlas code runs in tests without a DOM.
>
> ### D12. Kit and builds (Joseph 2026-12-13)
>
> Joseph, 2026-12-13, after seeing the stills of three directions: Home Kit and Builds, both in this build.
>
> - **Kit.** The helmet and pants are in the team's trim (`TEAM_TRIM`, one per slot in tokens.ts, like `TEAM_END_ZONE`; no schema change), and the jersey, sleeves and hands are in the fill. Grid letters: `h` helmet and `p` pants, both mapped to the trim slot. The trim rules, from kit-and-builds.md:
>   1. Own family or neutral.
>   2. Dark tier: white facemask on the helmet at 4.5:1 or better.
>   3. Light tier: helmet on the light stripe at 3:1 or better.
>   4. Black's trim is its fill.
>   5. Every trim 1.6:1 or more below `color.line`.
>   6. The clash kit (D5).
>   7. Helmet against jersey 1.2:1 or more in typical vision, black excepted.
>
>   All seven hold in all four visions, except rule 7, which is in typical vision.
> - **Builds.** From `TLMark.position` only, by `POSITION_BUILD` in playerGrids.ts: big for OL and DL, slim for WR, CB and S, mid for every other position and for a mark with no position. The helmet is pixel-identical in every build, so every facing cue is the same. Builds differ below the chin seam. The down grid is shared.
> - **Jobs.**
>   - The helmet's color says whose man is on top in a pile (lower figures cover the legs of the ones above).
>   - The pants make the stride read as legs moving under a still body, and the hands read on the thighs at the set.
>   - The build says the position group: the trenches against the skill players.

**(9) The art, format line.**

Old:
> The grid data is the artist's delivery, now `packages/app/src/ui/playerGrids.ts`. Its format: `'.'` is clear, `'f'` is the team fill, `'o'` is the field ring; 14 rows of 14 characters each; named poses per facing; and `DOWN_GRID`.

New:
> The grid data is the artist's delivery, now `packages/app/src/ui/playerGrids.ts`. Its format: `'.'` is clear, `'o'` is the field ring, `'f'` is the jersey (team fill), `'h'` is the helmet and `'p'` the pants (both the team trim) (Joseph 2026-12-13); 14 rows of 14 characters each; named poses per facing for each build (mid, big, slim); each grid's allowed hand and arm notches (`NOTCHES`); the shared `DOWN_GRID`; and `POSITION_BUILD`.

Old:
> All 22 grids are accepted, the down grid after one revision (below), and all ship together. When pasting, fix the stale comment above `DOWN_GRID` that still mentions a stripe. The revised grid has none.

New:
> All 22 mid grids are accepted, the down grid after one revision (below). For the kit they are re-lettered by kit-and-builds.md 2a, with no shape change. The 42 big and slim grids are drawn from kit-and-builds.md 2b and wait on art-director ACCEPT (P8B33). All ship together. When pasting, fix the stale comment above `DOWN_GRID` that still mentions a stripe. The revised grid has none (Joseph 2026-12-13).

**(10) P8B1.**

Old:
> - **P8B1.** The grid data in `playerGrids.ts` is well formed: every grid has 14 rows of 14 characters from `.`, `f` and `o`; there is no `f` in row 0, row 13, column 0 or column 13; and no `f` is 4-adjacent to a `.`. Every pose exists for N, E and S, plus `DOWN_GRID`.

New:
> - **P8B1.** The grid data in `playerGrids.ts` is well formed:
>   - every grid has 14 rows of 14 characters from `.`, `o`, `f`, `h` and `p`;
>   - there is no `f`, `h` or `p` in row 0, row 13, column 0 or column 13, and none of them is 4-adjacent to a `.`;
>   - every `.` with `o` on three sides is in that grid's `NOTCHES`;
>   - every pose exists for N, E and S in each build (mid, big, slim), plus the shared `DOWN_GRID` (Joseph 2026-12-13).

**(11) P8B2.**

Old:
> - **P8B2.** `spritePixels(grid, ink, k)` returns a `14k` square RGBA buffer that contains exactly three values: transparent, the fill and the ring. Each source pixel becomes a solid `k` by `k` block.

New:
> - **P8B2.** `spritePixels(grid, ink, k)` returns a `14k` square RGBA buffer that contains exactly the ink's values: transparent, the fill, the ring and the trim, or three values when the trim equals the fill (black, the clash kit). `h` and `p` both map to the trim. Each source pixel becomes a solid `k` by `k` block (Joseph 2026-12-13).

**(12) P8B21.**

Old:
> - **P8B21.** `fieldInk` equals `matchupInk` for every pair except those whose two slots are both light tier. In those pairs, the lower-luminance slot's ring is `COLOR.line`.

New:
> - **P8B21.** `fieldInk` equals `matchupInk` for every pair except those whose two slots are both light tier. In those pairs, the lower-luminance slot's ring is `COLOR.line` and its trim equals its fill (the clash kit). Every other team's trim is its `TEAM_TRIM` (Joseph 2026-12-13).

**(13) P8B22.**

Old:
> - **P8B22.** For all 64 (away, home) slot pairs through `matchupSlots` and `fieldInk`, the two teams either have different rings or fills at least 2.0:1 apart. This holds in typical vision and under protanopia, deuteranopia and tritanopia, with the full method in the existing colorblind test file. A failing pair goes to art-director; the threshold is never lowered to pass.

New:
> - **P8B22.** For all 64 (away, home) slot pairs through `matchupSlots` and `fieldInk`, the two teams either have different rings, or every part color of one (fill, trim) is at least 2.0:1 from every part color of the other. This holds in typical vision and under protanopia, deuteranopia and tritanopia, with the full method in the existing colorblind test file. The same file checks D12's trim rules for all 8 slots:
>   - in all four visions: rule 2 (4.5:1), rule 3 (3:1 on `turfStripe`), rule 5 (1.6:1 below `color.line`) and rule 4 (black's trim equals its fill);
>   - in typical vision: rule 7 (1.2:1).
>
>   A failing pair or slot goes to art-director. The trim moves; a threshold is never lowered to pass (Joseph 2026-12-13).

**(14) P8B26.**

Old:
> Baking both teams' atlases at `k = 3` takes under 5 ms median on the PERF.md machine.

New:
> Baking both teams' atlases for all three builds at `k = 3` takes under 15 ms median on the PERF.md machine, and all six are baked before the first snap of a game (Joseph 2026-12-13).

**(15) P8B29, Scenes.**

Old:
> silver against lilac, red against black, and an elite player facing E.

New:
> silver against lilac (lilac in its clash kit), red against black, an elite player facing E, and a line of scrimmage with five big against four big and two slim split wide (Joseph 2026-12-13).

**(16) P8B29, Pass lines.** Anchor, old:
> - No label covers a figure.

New:
> - No label covers a figure.
> - Kit and builds (Joseph 2026-12-13), the read tests in kit-and-builds.md 2b:
>   - Phone: someone who hasn't seen the grids sorts 9 figures into big, mid and slim, with every big and slim right and at most one mid misplaced. The 8-figure facing test passes in each build. Helmet, jersey and pants are named on each build. The ball stays the first small thing found with orange on the field.
>   - Ratio-1 desktop: big and slim are told apart every time.

**(17) New criteria after P8B30.** Anchor, old:
> - **P8B30.** No test is weakened or deleted. Tests that asserted a disc or X on the field are rewritten to assert the figure, each citing the P8B criterion it now serves. The PR lists them.

New:
> - **P8B30.** No test is weakened or deleted. Tests that asserted a disc or X on the field are rewritten to assert the figure, each citing the P8B criterion it now serves. The PR lists them.
>
> Kit and builds (Joseph 2026-12-13):
> - **P8B31.** `buildOf(position)` returns big for OL and DL, slim for WR, CB and S, and mid for every other position, an unknown string and `undefined`. On every fixture each player's blit comes from his build's atlas, and nothing else (rating, role, phase) changes it.
> - **P8B32.** For every facing and pose, the big and slim grids have exactly the mid grid's `h` pixels and the same `o` pixels in the helmet rows above the chin seam. Every build's E grids keep the jut on c12, rows 3 and 4.
> - **P8B33.** docs/ASSETS.md's `mark.player` row lists the kit and the builds, and art-director has marked the 42 big and slim grids ACCEPT before they merge.

**(18) Fun check.** Anchor, old:
> - The 200th play costs nothing. There is no new hold, nothing runs on a timer, and a still player never fidgets.

New:
> - The 200th play costs nothing. There is no new hold, nothing runs on a timer, and a still player never fidgets.
> - Kits and builds (Joseph 2026-12-13): teams look like teams, so you learn the bay-blue Herons on sight, and the field reads like football as fans see it, big men in the trenches and slim receivers split wide. The matchups you call show up as bodies: a slim corner on a slim receiver, big men meeting at the line. Risks:
>   - A fourth color and three body types on 22 figures could read as busy at 14 px.
>   - On a ratio-1 desktop the 2 to 4 px between builds may not read.
>   - Gate: if the phone playtest calls the line "noise", it comes back to art-director. Mapping `h` and `p` to the fill gives today's colors with no redraw.

**(19) Chunks.**

Old:
> One chunk. All 22 grids are accepted, so nothing waits on art. It covers:

New:
> One chunk (Joseph 2026-12-13). The 22 mid grids are accepted and are re-lettered for the kit. The 42 big and slim grids wait on the artist and on art-director ACCEPT (P8B33), so engineer can build against the mid set and the build lookup first. It covers:

Old:
> - every grid in playerGrids.ts, the down grid included.

New:
> - every grid in playerGrids.ts for the three builds, in kit letters, the shared down grid included, with `NOTCHES` and `POSITION_BUILD`;
> - `TEAM_TRIM`, `TeamInk.trim` and the clash kit in `fieldInk`.

Old:
> Done when P8B1 to P8B30 pass, P8B29 last.

New:
> Done when P8B1 to P8B33 pass, P8B29 last.

**(20) Files likely touched.**

Old:
> - `packages/app/src/ui/playerGrids.ts` (art data);

New:
> - `packages/app/src/ui/playerGrids.ts` (art data: the mid, big and slim grids in kit letters, `NOTCHES`, the shared `DOWN_GRID`, `POSITION_BUILD`; Joseph 2026-12-13);

Old:
> - `tokens.ts` (`fieldInk`);

New:
> - `tokens.ts` (`fieldInk`, `TEAM_TRIM`, `TeamInk.trim`; Joseph 2026-12-13);

**(21) What I chose not to do.** The trim was listed here as needing "a per-team token, which is a schema change". That was wrong. Team colors are per slot in tokens.ts, like `TEAM_END_ZONE` and `TEAM_MARKER`, so a trim is a new token and a DESIGN.md amendment, not a schema change. It would be a schema change only if trims moved into team data, which this build doesn't do.

Old:
> - A second team color (trim) in the figure: that needs a per-team token, which is a schema change and a DESIGN.md amendment. The end zone color equals the fill for cobalt and purple, so it can't serve.

New:
> - A trim in team data (`team.<id>.trim` in a data file). The trim is a per-slot token in tokens.ts (`TEAM_TRIM`), like `TEAM_END_ZONE`, so it needs no schema change. (Corrected 2026-12-13: this list had called a trim a schema change; it is one only if trims move into team data. Joseph chose the kit on 2026-12-13.) The end zone color still can't serve as the trim: it equals the fill for cobalt and purple.
> - Builds from player size: the game has no height or weight, so build comes from position only (Joseph 2026-12-13).
> - A helmet that differs by build: it would move the facing cues that passed at 14 px.

**(22) Joseph's decisions.** Anchor, old:
> 4. Player names: they stay on the end screen and in the halftime and final top-player lists. Only the Last play card and the standout plate drop them (design-amendment.md item 28). This is outside this build's scope unless the lead folds it in.

New:
> 4. Player names: they stay on the end screen and in the halftime and final top-player lists. Only the Last play card and the standout plate drop them (design-amendment.md item 28). This is outside this build's scope unless the lead folds it in.
> 5. Home Kit plus Builds, both in this build (Joseph 2026-12-13), after he saw docs/specs/m2-8bit-players-art/compare_dpr3.png. He has not seen the tuned trims (kit-and-builds.md part 1), Big E runA or Slim N set.

### 3.2 DESIGN.md

**(1) Status (line 3), append** after "he saw and settled the figures themselves in the prototype on 2026-12-11."

New:
> Amended again 2026-12-13 (art-director) from Joseph's pick that day, Home Kit plus Builds (Joseph 2026-12-13): each figure wears a kit, a helmet and pants in a new per-slot trim over a jersey in the fill, and takes one of three builds by position. Changed: Team colors (the trim and the clash kit), Contrast checks (Field, team against team, the trims; Colorblind simulation, Result), Marks (four colors, the build), Art slots, Banned looks and the Asset intake checklist. Build: docs/specs/m2-8bit-players.md (D12) and docs/specs/m2-8bit-players-art/kit-and-builds.md. Joseph has not seen the tuned trims.

**(2) Team colors, first paragraph.**

Old:
> Each team slot has a fill, an outline and an end zone color. Slots are by league index mod 8, in `packages/app/src/ui/tokens.ts` (`SWATCHES`, `TEAM_OUTLINE`, `TEAM_END_ZONE`). No schema change. This revision changes no team color.

New:
> Each team slot has a fill, an outline, an end zone color and a trim. Slots are by league index mod 8, in `packages/app/src/ui/tokens.ts` (`SWATCHES`, `TEAM_OUTLINE`, `TEAM_END_ZONE`, `TEAM_TRIM`). No schema change: the trim is a per-slot token like the others (Joseph 2026-12-13). No fill, outline or end zone color has changed.

**(3) Team colors, after the field ring exception.** Anchor, old (the paragraph's last sentence):
> Text on that team's blocks keeps the slot's outline color.

New:
> Text on that team's blocks keeps the slot's outline color. Under the exception that team also plays in its clash kit: its trim is its fill for the game, so its white facemask sits on its fill (about 2.18 lilac, 2.43 azure), never on a light helmet (Joseph 2026-12-13).
>
> Trim (`TEAM_TRIM`, Joseph 2026-12-13): on the field, a player's helmet and pants are in his team's trim, and his jersey, sleeves and hands are in its fill. Job: the helmet says whose man is on top in a pile, and the pants make the stride and the set read. Rules, each in all four visions unless noted:
> 1. A trim is in its slot's hue family or neutral, never another family.
> 2. Dark tier: the white facemask on the helmet at 4.5:1 or better.
> 3. Light tier: the helmet on the light stripe at 3:1 or better.
> 4. Black's trim is its fill.
> 5. Every trim is 1.6:1 or more below `color.line`, so the paint, the white rings and the ball's outline stay the brightest small things.
> 6. The clash kit, above.
> 7. Helmet against jersey 1.2:1 or more in typical vision, black excepted.
>
> | Slot | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
> |---|---|---|---|---|---|---|---|---|
> | Trim | #CBBFAC | #575359 | #2D54B8 | #8E9CAE | #1D1E22 (fill) | #5E44A6 | #C2C2C6 | #A9C4DE |
> | Name | lantern glass | mesa basalt | bay blue | marsh steel | iron | sentinel violet | loon gray | kingfisher ice |

**(4) Contrast checks, Field, team against team.**

Old:
> - Team against team (by hand on 2026-12-13, not yet in a code test; docs/specs/m2-8bit-players.md P8B22): in every matchup the two teams' figures either ring in opposite tones (`color.line` against `color.outlineDark`) or have fills 2.0:1 or more apart, in typical vision and the three simulations. Lowest: red against black under protanopia, about 2.2. Hue is never what tells the teams apart.

New:
> - Team against team (by hand on 2026-12-13, not yet in a code test; docs/specs/m2-8bit-players.md P8B22): in every matchup the two teams' figures either ring in opposite tones (`color.line` against `color.outlineDark`) or, where both ring white (only black against red, cobalt or purple), have every part color (fill and trim) 2.0:1 or more from every part color of the other, in typical vision and the three simulations. Lowest: red's fill against black under protanopia, about 2.2; the trims against black, 2.20 (red), 2.24 (purple), 2.27 (cobalt) (Joseph 2026-12-13). Hue is never what tells the teams apart.
> - Trims (by hand on 2026-12-13, not yet in a code test; Joseph 2026-12-13), lowest of the four visions:
>   - Dark tier, white facemask on the helmet: 5.65 (cobalt, protanopia) or better.
>   - Light tier, helmet on the light stripe: 3.16 (silver, protanopia) or better; dark facemask on the helmet 7.0 or better.
>   - Every trim against `color.line`: 1.61 (azure, protanopia) or more.
>   - Helmet against jersey in typical vision: 1.23 (orange) or more, black excepted. Under protanopia red's helmet and jersey meet at about 1.0, and the chin seam splits them.

**(5) Colorblind simulation, Result.**

Old:
> and on the field the two teams' figures differ in ring tone or by 2:1 in fill (Contrast checks, Field, "Team against team")

New:
> and on the field the two teams' figures differ in ring tone or, where both ring white, by 2:1 in every part (Contrast checks, Field, "Team against team"; Joseph 2026-12-13)

**(6) Marks, Grid.**

Old:
> Three colors only: clear, the team fill, the team's field ring (white for dark tier, `color.outlineDark` for light tier, and the field ring exception in Team colors).

New:
> Four colors only (Joseph 2026-12-13): clear, the team fill (the jersey, sleeves and hands), the team trim (the helmet and the pants; Team colors, Trim), and the team's field ring (white for dark tier, `color.outlineDark` for light tier, and the field ring exception in Team colors). The trim fills whole parts, never an edge or a highlight: it is a uniform color, not shading. Black and the clash kit show three.

**(7) Marks, new Build bullet after Grid.** Anchor, old:
> No shading, highlight, dithering, gradient, anti-aliasing, number or letter.

New:
> No shading, highlight, dithering, gradient, anti-aliasing, number or letter.
>   - Build (Joseph 2026-12-13): big for OL and DL, slim for WR, CB and S, mid for every other position and for a player with none, from his position only. Big is full width, with no neck and 3 px legs; slim is 12 wide, with a pinched waist and a longer stride; mid is the base figure. The helmet is pixel-identical in every build, so the facing cues never change, and the builds differ only below the chin seam. One down grid serves all three. Job: the field reads as football, the trenches against the skill players.

**(8) Art slots.**

Old:
> `mark.player` (the pixel figures on the field, since 2026-12-13)

New:
> `mark.player` (the pixel figures on the field, since 2026-12-13; in the team kit and three builds, Joseph 2026-12-13)

Old:
> `team.<id>.outline`, `team.<id>.endZone`

New:
> `team.<id>.outline`, `team.<id>.endZone`, `team.<id>.trim` (per slot, `TEAM_TRIM`; Joseph 2026-12-13)

**(9) Banned looks, the player line.**

Old:
> In a figure: a fractional or smoothed scale, rotation, a shadow, shading or highlight pixels, dithering, more than three colors, a number or letter, a diagonal facing, a pose the engine's data didn't trigger.

New:
> In a figure: a fractional or smoothed scale, rotation, a shadow, shading or highlight pixels, dithering, more than four colors (clear, ring, fill, trim), a number or letter, a diagonal facing, a pose the engine's data didn't trigger, a helmet that differs between builds, a build from anything but the player's position (Joseph 2026-12-13).

**(10) Asset intake checklist, item 3.**

Old:
> 3. It reads at gameplay distance and speed, next to the reference figures on the field (stand, run and engaged, facing up, right and down) or the reference disc and X off it, on both turf stripes and in an end zone, in grayscale and the three simulations.

New:
> 3. It reads at gameplay distance and speed, next to the reference figures on the field (stand, run and engaged, facing up, right and down, in each build, big, mid and slim, in the team kit; Joseph 2026-12-13) or the reference disc and X off it, on both turf stripes and in an end zone, in grayscale and the three simulations.

**(11) Still open, under "Joseph:", add** after the pixel players item:
> - The tuned trims (Team colors, Trim), Big E runA and Slim N set (Joseph 2026-12-13): he chose Home Kit plus Builds from the first-pass stills and has not seen these.

### 3.3 docs/DESIGN_HISTORY.md

**"Revisions so far" line.**

Old:
> the pixel players, 2026-12-13).

New:
> the pixel players, 2026-12-13; Home Kit and Builds, 2026-12-13).

**New entry, pasted above "## 2026-12-13, Joseph: "improve the players. use 8 bit graphics"".**

> ## 2026-12-13, Joseph: Home Kit plus Builds
>
> Source: Joseph, 2026-12-13, verbatim: "make it an 8 bit style but add something unique, either in style, model, uniform, something that makes this less bland". Art-director proposed three directions: Home Kit (helmet and pants in a trim), Big Helmet (a new proportion) and Builds (body type by position). The artist drew stills. Joseph saw compare_dpr3.png and chose Home Kit and Builds together, both in this build.
>
> ### The rulings and why
>
> - **A trim per slot, not per team in data.** It sits in tokens.ts like the end zone color, so it is no schema change. The pixel players spec had called a trim a schema change; that was wrong, and is corrected there.
> - **Seven trim rules.** Four came from the directions brief (family, dark-tier facemask at 4.5, light-tier carry at 3, black's trim is its fill). Three came from the stills:
>   - a ceiling of 1.6 below the paint, because the cream orange helmet rivalled the ball;
>   - the clash kit, so lilac and azure can wear light helmets without losing their white facemask against silver;
>   - a 1.2 floor on helmet against jersey, because silver's and lilac's first trims barely showed.
>
>   Cobalt went from slate to a saturated bay blue, because slate read as dull gray and sat near orange in grayscale.
> - **Team against team extended.** Where both teams ring white (black against red, cobalt or purple), every part must be 2:1 from every part. Black keeps its fill as trim, because any dark trim would sit between it and red under protanopia.
> - **Builds by position only, helmet identical.** The helmet carries every facing cue that passed at 14 px, so it never changes. The game has no size data, so position is the only honest source.
> - **One shared down grid.** Under the ball, only the two ends show.
>
> ### Replaced in DESIGN.md, word for word
>
> - Team colors: "Each team slot has a fill, an outline and an end zone color. Slots are by league index mod 8, in `packages/app/src/ui/tokens.ts` (`SWATCHES`, `TEAM_OUTLINE`, `TEAM_END_ZONE`). No schema change. This revision changes no team color."
> - Contrast checks, Field: "in every matchup the two teams' figures either ring in opposite tones (`color.line` against `color.outlineDark`) or have fills 2.0:1 or more apart, in typical vision and the three simulations. Lowest: red against black under protanopia, about 2.2."
> - Colorblind simulation, Result: "differ in ring tone or by 2:1 in fill".
> - Marks, Grid: "Three colors only: clear, the team fill, the team's field ring (white for dark tier, `color.outlineDark` for light tier, and the field ring exception in Team colors)."
> - Banned looks: "more than three colors".
> - Asset intake 3: "(stand, run and engaged, facing up, right and down)".
>
> Added: the clash kit, the Trim paragraph, rules and table, the trim contrast line, the Build bullet in Marks, `team.<id>.trim` in Art slots, and a Still open item.

### 3.4 docs/ASSETS.md, the `mark.player` row

Old:
> | `mark.player` | Designed in-repo (DESIGN.md Marks; docs/specs/m2-8bit-players.md): 14 by 14 index grids as string rows in `packages/app/src/ui/playerGrids.ts`, three colors (clear, team fill, field ring), facing up, right and down drawn and left mirrored, baked per team and scale into an offscreen atlas at load. Drawn from the art-director's briefs in docs/research/2026-12-11-player-sprites.md sections 8 and 9 and the throw and down brief of 2026-12-13, not traced from any game or pack. No image file. | n/a (code and designed values, no third-party source) | Claude Code: the artist and art-director agents wrote the grids as text (stand, set, run and engaged in section 9.3, 2026-12-11; throw for N, E and S and the lying down grid, 2026-12-13; the down grid revised, 2026-12-13); no image model, no generated image | 2026-12-13 | Replaces the disc and X on the field. Diagonal grids (NE, SE) in the research note are not shipped. Grids reviewed 2026-12-13: all 22 ACCEPT, the down grid after one revision. Waits on art-director ACCEPT of the build (intake checklist 8) after the spec's P8B29 screenshots. |

New:
> | `mark.player` | Designed in-repo (DESIGN.md Marks; docs/specs/m2-8bit-players.md; docs/specs/m2-8bit-players-art/kit-and-builds.md): 14 by 14 index grids as string rows in `packages/app/src/ui/playerGrids.ts`, four colors (clear, field ring, jersey in the team fill, helmet and pants in the team trim `TEAM_TRIM`; Joseph 2026-12-13), in three builds by position (mid, big, slim; Joseph 2026-12-13), facing up, right and down drawn and left mirrored, one shared down grid, baked per team, build and scale into an offscreen atlas at load. Drawn from the art-director's briefs in docs/research/2026-12-11-player-sprites.md sections 8 and 9, the throw and down brief of 2026-12-13 and kit-and-builds.md (2026-12-13), not traced from any game or pack. Kits checked against the NFL's uniforms (Banned looks) before intake. No image file. | n/a (code and designed values, no third-party source) | Claude Code: the artist and art-director agents wrote the grids as text (stand, set, run and engaged in section 9.3, 2026-12-11; throw for N, E and S and the lying down grid, 2026-12-13; the down grid revised, 2026-12-13; kit letters, the big and slim builds and the trims, 2026-12-13); no image model, no generated image | 2026-12-13 | Replaces the disc and X on the field. Diagonal grids (NE, SE) in the research note are not shipped. Mid grids reviewed 2026-12-13: all 22 ACCEPT, the down grid after one revision; re-lettered for the kit with no shape change. Big and slim grids (42) wait on art-director ACCEPT (spec P8B33). Waits on art-director ACCEPT of the build (intake checklist 8) after the spec's P8B29 screenshots. |

### 3.5 Summary of the "What I chose not to do" change

The bullet that ruled out a trim as "a per-team token, which is a schema change" is replaced. A trim is a per-slot token in tokens.ts, like `TEAM_END_ZONE`, so it needs a DESIGN.md amendment (3.2) but no schema change. It would be a schema change only if trims moved into team data, which this build doesn't do; that case stays on the list as not chosen. Two bullets are added: builds from player size (there's no size data), and a helmet that differs by build (it would move the facing cues).

## Open for the lead

- Copy this file to docs/specs/m2-8bit-players-art/kit-and-builds.md, so the spec and DESIGN.md references resolve.
- Before intake, check all 8 kits against the NFL's uniforms (Banned looks: real uniforms). Fills plus trims as listed; I found no exact match by memory, but that is not a check.
- In the code test, the tightest figures to watch:
  - purple trim against black, 2.24;
  - red trim against black, 2.20;
  - azure against white paint, 1.61;
  - lilac against white paint, 1.64;
  - silver on the light stripe, 3.16 (protanopia).

  If the full method puts any one under its floor, the trim moves.
