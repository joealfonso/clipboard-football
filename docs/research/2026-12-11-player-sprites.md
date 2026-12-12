# Player sprites: direction note (exploration)

**Where it stands, 2026-12-11 (not decided):** after trying the prototype (docs/research/prototypes/2026-12-11-player-sprites.html), Joseph first picked "Disc + heading" (today's disc and X with a white facing notch, `drawHeadingCue`), then asked to try 8-bit again without the disc and X under the figure. After seeing that, he said to keep both directions: the heading notch, and 8-bit as just a player, with no X or O, to be improved. The prototype drops the vector figure and the 8-bit-on-a-mark style. Open: 8-bit with no shape cue leaves only team color to tell the sides apart (principle 5), and it would need the base game's 8-bit ban revised or a skin. Nothing is in DESIGN.md or the game.

Art-director, 2026-12-11. Exploration only. Not a spec, not approved, DESIGN.md is unchanged, no assets made. Rules cited are from DESIGN.md as on origin/m4/franchise-screens ("Under the Lights", approved 2026-11-27, amended to 2026-12-06), not the older copy on this branch.

Joseph's ask: better player representations than the discs (offense) and X's (defense), "maybe an 8bit style to start". The players "will need to animate and indicate direction".

## 1. The conflict, and a decision for Joseph

Joseph's 2026-11-15 and 2026-11-27 feedback was "modern, sleek, not retro or 8-bit". DESIGN.md turned that into rules:

- Banned looks: "Retro and 8-bit tells" and "Rendered players or helmets in place of X's and O's in the base game". Either is a reject.
- Principle 5 and Marks: shape says the side (disc is offense, X is defense), color says the team.

So 8-bit players in the base game break approved rules. Two clean routes:

1. Optional skin. Draw through the existing art slots (`mark.offense`, `mark.defense`, `mark.ballCarrier`, `mark.number`, `mark.label`, `ball`), off by default. The base game stays discs and X's. The ban names the base game, so a skin is allowed by the letter.
2. Revise the base look. Joseph changes his own earlier call, and DESIGN.md is amended with what changed and why.

The skin route is not as clean as "swap a slot", though. A skin "replaces a slot's drawing or values, never the game logic", and four rules sit outside the slots. Any sprite skin needs a DESIGN.md amendment for them, whichever route Joseph picks:

- Principle 9 and Do not: "Nothing loops on a game screen", and nothing animates that Motion does not list. A run cycle is a repeating frame change. Section 3 ties it to distance so it only moves when the engine moves the player, but it still needs a line in Motion.
- Motion: "No squash, no bounce". The 1 px body bob in Schlitter's 2025 cycle is a bounce. I would leave it out.
- Field: "Anti-aliased everywhere". Crisp pixels need `imageSmoothingEnabled = false` for the sprite draw only.
- Elevation: `shadow.mark` is a 6 px soft blur. A soft shadow under hard pixels is a style clash; a skin would need its own hard-edged shadow token or none.

A third route Joseph may not have considered: the need he stated is animation and direction, not 8-bit. Both can be had without pixels, either as figures drawn in code in the current flat, anti-aliased style, or as a small heading cue on the existing disc and X. I'd show him the third route next to the 8-bit one in the prototype (step 7) so he picks from what he sees. This is his call, not mine.

## 2. What any player sprite must meet here

- Side without color (principle 5 holds in a skin). Options:
  - (a) Ground mark: the figure stands on the existing disc or X, drawn at `markPx` as today, with the figure smaller on top, so the disc's rim and the X's four tips show around it.
  - (b) Silhouette difference: offense and defense figures shaped differently. Real uniforms don't differ by side, so any difference is invented, and invented poses (arms out, crouch) risk showing something the engine did not decide.
  - (c) Uniform tone (offense dark jersey, defense light): that is color carrying the side, which principle 5 forbids.
  - My pick is (a). It keeps the diagram's shape language, it passes grayscale by construction, and the label rule (under an O, above an X) still has a shape to follow. Open: how small the figure must be for the X's tips to read; the prototype sets that.
- Team color by palette swap into `team.<id>.color` and `team.<id>.outline` only. The 3:1 rule holds: each figure has one light part that carries it on grass, the white outline for dark-tier fills and the fill for light-tier fills, checked on the light stripe (the worst pixel) and in an end zone, in grayscale and the three simulations.
- Legible at 14 px `markPx` on a phone, which is the common case, not the edge case (Joseph, 2026-12-05, "any phone").
- The footprint stays inside `markPx`, so every Spacing rule, the elite pip at `(x + markPx / 2, y)`, the carrier ring 6 px outside the mark, the label tag and tap hit-testing keep working unchanged.
- The ball stays its own slot and always on top. The carrier needs no special frames: the ring, the glow and the ball already say who has it.
- Flat fills only. No gradient, no baked shading, no highlight pixels that act as a light source. No shadow but the one the amendment names.
- No jersey numbers drawn inside the sprite (at 12 px they would be gibberish, which is a banned AI-art tell even when hand-made). The number stays in `mark.number`.

## 3. Sprite spec options

View. The field is a pure plan view, straight down. Pixel tutorials (Schlitter) teach a 3/4 view, which shows faces and fronts and implies a tilted camera the field doesn't have. I'd draw true overhead: helmet, shoulder pads, arms, feet. Bonus: in overhead art a 90 degree turn is lossless on a pixel grid, so only N and NE need drawing; E, S and W are N rotated, and the other diagonals are NE rotated. In 3/4 view, mirroring gets 8 directions from 5 drawn (N, NE, E, SE, S). Rotations are baked once into the atlas at load, never done per frame.

Grid size. The sprite's device size must be a whole multiple of its source size (MDN, Phoboslab), so it can't follow `markPx` smoothly; it steps. Below is the largest whole scale that fits inside `markPx` times devicePixelRatio. This is arithmetic, not measurement. The phone DPR values are guesses at common ones; Android often reports fractional ratios.

| Case | markPx (CSS px) | DPR | Device px | 12 px source | 16 px source | 24 px source |
|---|---|---|---|---|---|---|
| 1280x720 desktop | about 18 | 1 | 18 | 12 (67%) | 16 (89%) | does not fit |
| 1440x900 desktop | about 23 | 1 | 23 | 12 (52%) | 16 (70%) | does not fit |
| 1280x720, Retina | about 18 | 2 | 36 | 36 (100%) | 32 (89%) | 24 (67%) |
| Phone at the floor | 14 | 2 (guess) | 28 | 24 (86%) | 16 (57%) | 24 (86%) |
| Phone at the floor | 14 | 3 (guess) | 42 | 36 (86%) | 32 (76%) | 24 (57%) |
| Phone at the floor | 14 | 2.625 (guess) | 36.75 | 36 (98%) | 32 (87%) | 24 (65%) |

With route (a) from section 2, the figure must also leave the ground mark showing, so real sizes sit at or below these. On a phone at the floor the figure is roughly 7 to 10 CSS px across, about the size of a lowercase letter. That is the honest scale this art lives at.

My call: 12 px source. It fits the phone cases most evenly and loses most only on DPR 1 desktops at 1440x900, where the mark is big anyway. 24 does not fit DPR 1 at all. Whether 12 px carries a readable football player is a guess until the prototype.

Directions. 8, quantized from the heading, with hysteresis (section 4). Schlitter notes 4-direction art reads acceptably for 8-direction movement, but in overhead view 8 costs only one extra drawing (NE), so I'd take 8.

Frames, per drawn direction:

- Set: one frame, used at the set, after the whistle and whenever the player stands still.
- Run: 4 frames to start. Schlitter's 2025 piece moves to 6, and packs commonly ship 6 to 8, but at 12 px I guess the extra frames won't be visible. The prototype can show 4 against 6.
- Engaged: one or two frames, used only while the timeline's `engaged` window is open.
- Anything else (down, diving, celebrating) only if the PlayResult says it happened. I don't believe the timeline carries a "down" state today; open.

Total to draw: 2 directions times about 7 frames, about 14 grids. Per game the atlas holds 8 directions times about 7 frames for each of the two teams.

Stride from distance, not time. Frame index = floor(distance traveled along the mark's keyframes / stride) mod run frames, with the stride a designed value in `data/ui/` (open, not chosen). This gives:

- No foot slide at any speed.
- 1x and 2x just work: the same distance gives the same frame.
- A player the engine holds still shows the set frame and never cycles, so nothing loops on its own.
- Scrubbing and replays are exact, because distance is a function of t.
- Skip and reduced motion: the final frame shows the set frame at the final heading.

## 4. Direction logic

Only data the engine already produced. No invented turns.

| State | Facing comes from |
|---|---|
| Set, before the snap | Offense faces up (it always attacks up), defense faces down |
| Moving | Heading of the velocity between the mark's surrounding keyframes, quantized to 8 directions; the facing changes only once the heading is past the sector edge by a margin (hysteresis, size open), so it doesn't flicker on curves |
| Below a minimum speed (open) | Hold the last facing |
| Engaged | Toward the partner along `engaged.axis`; with no partner, along the axis |
| After the whistle | Hold the last facing, set frame |
| Main menu field (runs left to right) | Same rules in that field's frame; generic marks only, no team skin |

## 5. Three ways to get the art

A. CC0 pack. OpenGameArt's "football player overworld sprite sheet" (CC0, gray uniform, all directions) also contains ninja-style attacks and is almost surely 3/4 view; it would need checking frame by frame and recoloring. Kenney's sports pack is CC0 and top-down, but likely not animated. Chasersgaming's pack is soccer, paid, with a CC0 claim to confirm. None is overhead American football at 12 px. A pack's style would also be someone else's, and DESIGN.md asks me to extend this game's style, not import one. An AI-generated "CC0" sheet exists on Summer Engine; I don't recommend it (provenance, and the AI-art tells are a banned look).

B. Hand-made image files (Piskel, Pixelorama or Aseprite, PNG out). Fine art quality, but adds image loading, an atlas format and indexed-color discipline to a renderer that has none today.

C. Designed in-repo as index grids. Each frame is a 12 by 12 grid of palette indices (0 clear, 1 fill, 2 outline, maybe a third for skin or facemask, open) in a JSON data file. At load, each team's frames are recolored and baked once into an offscreen atlas, with the rotations. This matches how every on-field asset is made today ("designed in-repo, drawn in code, no image file" in docs/ASSETS.md), the logging is simple (source in-repo, license the repo's, AI use stated), and palette swap is free because the data already is indices.

My call: C. On authoring I differ slightly from the lead's lean (Piskel, exported to grids): the artist agent can write and revise grids directly as text, and the prototype page is where they get judged. Piskel (Apache-2.0, in the browser) is worth it only if Joseph or another human wants to draw; then a small converter turns its PNG export into grids. Don't build the converter until someone uses Piskel.

## 6. Risks

- Readability of 22 small figures. At phone scale the figure is letter-sized; on a crowded line the ground marks, not the figures, may do all the work. If so the sprites add motion but little information.
- The retro ban. Even as a skin, crisp pixels sit next to an anti-aliased, flat, broadcast-style field and HUD. It may look like two games. The prototype has to show it on the real field, not on its own.
- Phone scale and DPR. Fractional ratios make whole-scale steps uneven between phones. Positions must snap to device pixels or the figures shimmer in motion (MDN, Phoboslab). Unmeasured on a real phone.
- Performance. 22 `drawImage` calls from a prebaked atlas should be trivial next to what the field already draws, but that is unmeasured. docs/PERF.md's frame budget is the check.
- Principle 10. Every frame choice must come from keyframes, `engaged` or the PlayResult. An engaged frame on a player the engine didn't engage, or a fall the result doesn't name, is a reject.
- Scope. This is not on the milestone. It shouldn't pull time from M4 unless Joseph says so.

## 7. Next steps

1. Joseph picks the route in section 1: skin off by default, a revised base look, or the non-pixel figures. Nothing else moves until then.
2. Artist drafts the overhead grids at 12 px: N and NE, set, 4 run frames, engaged. Logged in docs/ASSETS.md as designed in-repo, AI use stated.
3. Art-director reviews them against the reference disc and X at gameplay distance and speed.
4. A throwaway prototype page, outside the app: one team at 14, 18 and 23 px `markPx`, all 8 directions, running and blocking, on the real turf stripes and an end zone, with the ground mark under each figure, at DPR 1 and on Joseph's phone, in grayscale too, with the non-pixel figure beside it. Joseph reacts to it before anyone writes a spec.

## Sources

- Raymond Schlitter, Pixelblog 22, Top Down Character Sprites: https://www.slynyrd.com/blog/2019/10/21/pixelblog-22-top-down-character-sprites (at least 4 facings; 4-direction art reads acceptably for 8-direction movement; walk 4 frames, run 8)
- Raymond Schlitter, Pixelblog 55, Top Down Character Animation: https://www.slynyrd.com/blog/2025/3/24/pixelblog-55-top-down-character-animation (6-frame cycle, 1 px body bob)
- Example pack, 8 directions at 6 frames, 32x32: https://brendon-bancer.itch.io/top-down-character-base-8-directions-6-frames-32x32
- MDN, Crisp pixel art look: https://developer.mozilla.org/en-US/docs/Games/Techniques/Crisp_pixel_art_look
- Phoboslab, Drawing pixels is hard: https://phoboslab.org/log/2012/09/drawing-pixels-is-hard
- Pierre Vigier, Palette swapping with shaders: https://pvigier.github.io/2019/10/06/palette-swapping-with-shaders.html (on Canvas 2D, the same idea as a prebaked recolored atlas)
- OpenGameArt, Football player overworld sprite sheet (CC0): https://opengameart.org/content/football-player-overworld-sprite-sheet
- Kenney, Sports pack (CC0): https://opengameart.org/content/sports-pack-350
- Chasersgaming, Asset pack football (soccer): https://chasersgaming.itch.io/asset-pack-football-soccer
- Editors: Piskel (Apache-2.0), Pixelorama (MIT), Aseprite (paid). Palettes: Lospec.
- DESIGN.md (origin/m4/franchise-screens): Principles 2, 3, 5, 9, 10; Field; Camera; Marks; Spacing; Motion; Elevation; Art slots for future skins; Do not; Banned looks.

## 8. 8-bit player redraw brief (2026-12-11)

Art-director. For the 8-bit direction only, this replaces the pure-overhead view in section 3; the Heading direction is unchanged. Still exploration: nothing here is accepted, and the open questions at the top of this note (principle 5, the 8-bit ban) still stand.

**View: slight 3/4 top-down.** From straight above, a football player is a helmet on pads, and at 14 px that is a blob whose facing hangs on a 1 px bump, which is what the 14x14 overhead grids show. In 3/4 view the figure is a head on a body on legs, which reads as a person at once, and facing is carried by where the face is. A 3/4 figure on the plan-view field is acceptable here as the standing-token convention (a figure stands on its spot, like a board-game piece), on two conditions: the field never implies a tilt (no perspective, no offset shadow), and figures are always upright on screen, never rotated, the main menu's turned field included. Cost: draw N, NE, E, SE, S; mirror W, SW, NW; no rotation.

**Grid: 14x14 source, outline inside the cell, unchanged.** At 14 CSS px it is exactly x2 at DPR 2 and x3 at DPR 3; a 16 source fits neither and drops to x2 (10.7 CSS px) at DPR 3. Desktop: x3 at DPR 2 gives 21 CSS px; DPR 1 gives x1 (14 px in a 21 px mark), accepted. Anchor the cell center on the engine position (the torso, where the ball is carried), so hit-testing and the pip don't move. Draw in screen-y order, lowest last, since 3/4 figures can overlap upward.

Proportions, front and back views (rows 0 to 13, cols 0 to 13):

| Part | Rows | Columns |
|---|---|---|
| Helmet | shell r1 to r4, crown r0, chin seam r5 | shell cols 4 to 9 (8 wide with outline) |
| Shoulder pads | top r4 beside the chin, fill r5 to r7 | full width, 14 with outline |
| Torso | r6 to r10, 6 wide at r10 | |
| Arms | r8 to r9, closed at r10 | 1 px at cols 1 and 12, split from the torso by one ring pixel |
| Legs | r11 to r12, feet outline r13 | two 2 px legs (cols 4 to 5, 8 to 9), 2 px seam between |

The helmet is 5 of 14 rows on purpose: at this size the big head is what says "person". The silhouette tapers: widest at the shoulders, 8 or less from r11 down, hands ending above the legs. That fixes the "table legs": today's arms run down the outer columns past the hips.

Outline: 1 px ring color around every outer edge. Inside the figure, ring pixels go in four places only, each with one job: chin seam (head vs body), arm split (arms), leg seam (stride), facemask (facing). No stripes, numbers, laces, gloves or belt. Leave the helmet crown and shoulder corner pixels clear so they round.

Reference, S neutral (f fill, o ring, . clear):

```
....oooooo....    ofoffffffffofo
...offffffo...    ofoffffffffofo
...offffffo...    .o.offffffo.o.
...ofoooofo...    ...offooffo...
.oooffffffooo.    ...offooffo...
offfoooooofffo    ...oooooooo...
offffffffffffo    (rows 0 to 6 left, 7 to 13 right)
```

**Facing: the face moves round the helmet on row 3.** One cue, same row in every view:
- S: 4 px ring bar, cols 5 to 8, with fill on both sides and above and below, so the white bar never touches the white outline on dark tier.
- SE: helmet 1 px right of center, 3 px bar at its right side, still one fill pixel from the outline. Helmet 1 px ahead of the torso.
- E: no bar; the mask juts 1 px past the shell's front at r3 to r4, in ring color: a silhouette notch that survives grayscale. Helmet 1 px ahead of the torso (forward lean).
- NE: back of the helmet, no bar; one ring pixel jutting at the front edge at r3 (the cage seen from behind). Helmet 1 px ahead.
- N: plain shell. No face is the cue.
- No number block on the back: it would be a second light or dark cluster competing with the face, and numbers stay in `mark.number` (section 2).

Bodies: N and S as the reference. SE and NE: pads 13 wide, shifted toward the facing, near arm full, far arm a 1 px sliver. E: pads 9 wide, the near arm only, drawn over the torso's front edge, legs one behind the other.

**Frames: 7 per drawn direction, 35 grids.**
- Set (1): a two-point crouch for every player. Whole figure 1 row lower (r0 clear), legs spread to cols 3 to 4 and 9 to 10 with clear between (bent knees), hands on thighs at r10. No three-point stance: at 14 px the planted hand is a smudge.
- Run (4: contact, pass, contact, pass). Six would add moves under 1 px, which read as jitter. Feet: N and S, the lifted leg is 1 row shorter (fill ends r11, outline r12); E, each foot 2 px fore or aft of the pass pose; diagonals, 1 px on each axis. The arm opposite the forward leg moves 1 px. No body bob (Motion: no bounce). Frame from distance, as now.
- Engaged (2), only inside the `engaged` window. N: arms rise beside the helmet, hands at r2 to r3 outside the shell. S: side arm columns go (12 wide at r8 to r9), hands as two 2 px blocks in front of the belly at r9 to r10, seam between. E: both arms level at r6 to r7, 2 px past the torso front, lean 2 px. Frame 2 changes only the legs (a drive step) and shows only while the engine moves the pair; a held block stays on frame 1.

**Palette: three indices, 0 clear, 1 team fill, 2 ring** (`color.line` on dark tier, `color.outlineDark` on light tier). Drop index 3: chalk (#F5F2E8) and line (#F5F7F2) look identical, and on light tier it was `outlineDark`, the ring itself. So 'a' is index 2 under another name, which is why the facemask pixels merged with the outline in j1. No 4th index: the only per-team second color is `team.<id>.endZone`, which equals the fill for cobalt (slot 2) and purple (slot 5), so a shell or pants in it would vanish on two slots. A new per-team trim token is a schema change plus a DESIGN.md amendment (ask first). Two tones also keep the grayscale and 3:1 read: the ring carries dark tier, the fill carries light tier, as with the marks.

**Keep:** the 14x14 cell with the outline inside; the string-grid format (minus 'a'); the atlas baked at load by palette swap; distance-driven frames, hysteresis, minimum speed and the backpedal rule; the contact, pass, contact, pass order; the N engaged arms beside the helmet. **Drop:** rotation; the full-width ring row across the body (today's N grid, r5 to r6); arms below the hips.

Drawn from this brief, not traced from any game or pack; log it in docs/ASSETS.md as designed in-repo, AI use stated. Review: j2-style stills at 14 px, DPR 2 and 3, both tiers, both stripes, an end zone and grayscale, next to the Heading disc and X. Pass line for facing: from a phone-size still, someone who hasn't seen the grids names the facing of all 8 figures.

## 9. 8-bit quality pass (2026-12-11)

Art-director, reviewing the grids in docs/research/prototypes/2026-12-11-player-sprites.html (`DRAWN`) and stills k1 to k4. Still exploration: nothing here is accepted, and the open questions at the top of this note still stand. DESIGN.md is unchanged.

**Verdict on the 8-bit sprite set: REVISE, three changes.** Each one breaks Asset intake 3 (reads at gameplay distance) or principle 8 (every detail has a job):

1. SE and NE are S and N with the helmet moved 1 px. The bodies are symmetric, both arms are full, and the SE bar sits only 0.5 px right of the helmet's center, so at 14 px nothing says "turned". Rebuild both diagonals (grids below).
2. N has no cue of its own, only the missing bar. Give it a positive mark: a helmet stripe on back views.
3. Silhouette faults the artist did not check: open outlines (fill touching clear with no ring), the E pads squeezed into one row, a fill pixel on the cell edge, hands fused into thighs, and a set crouch that is the pass pose one row lower. Fixed in the grids below, along with a stronger stride.

Not a reject for now because it is a throwaway prototype, but before any intake docs/ASSETS.md needs a row for it (Asset intake 5); there is none yet.

### 9.1 Faults in the current grids (row, columns; rows r0 to r13, cols 0 to 13)

- Open outline at the crotch, fill above clear with no ring between: N, NE, E, SE and S set at r11 cols 6 to 7 (r11 `...offffffo...` over r12 `..offo..offo..`); N engaged r9 cols 6 to 7; E engaged r9 cols 6 to 7.
- E engaged r6 col 13 is fill on the cell edge, no outline (`..offfffffffff`).
- E, all frames: r5 `..ofoooooooo..` runs the chin seam through the pads, so the pads are one row (r6) where every other view has two (r5 to r6). This is the "compressed row".
- E pass and contacts: the arm is 3 px wide (cols 8 to 10) where every other view has 1 px arms.
- S engaged: the hand blocks at r10 cols 4 to 5 and 8 to 9 sit straight on the thighs at r11, so hand and leg read as one lump.
- NE, all frames: the jut at r3 col 12 lands on the pad top's ring at r4 cols 11 to 12, so it reads as a 2x2 lump on the shoulder, not a facemask.
- SE and NE: both arms full, no far-arm difference, no foot offset, bodies mirror-symmetric.
- N engaged r1: the clear pixel at col 2 (and col 11) between hand and helmet is a 1 px gap, ringed on three sides.
- Set, every view: the legs are one row of fill, the hands hang straight down, and only the 2 px gap between the feet differs from the pass pose.

### 9.2 Brief changes (section 8), what changed and why

- **New: helmet stripe on back views only.** N: a 2 px ring stripe at cols 6 to 7, rows r1 to r3, joined to the crown. NE: the same stripe as a 2 px diagonal from upper right to lower left (r1 cols 9 to 10, r2 cols 8 to 9, r3 cols 7 to 8), pointing along the facing. This is a fifth place for interior ring pixels, with one job: the back-view cue. Why: N was read only by the missing face. A vertical mark against S's horizontal bar is the strongest orientation contrast a 14 px figure can carry, and the slash gives NE a cue N does not have. Logic: the stripe runs over the top and down the back of the shell; in this slight 3/4 view a front view sees the face, and the top of the shell is the crown ring row, so front views (S, SE) and E (where the stripe is the crown line) show none. Ring color is a uniform part, not shading, so No gradients and section 2's no-light-source rule hold.
- **SE facemask reaches the side.** Was: a 3 px bar one fill pixel from the outline. Now: the bar runs cols 8 to 10 into the outline at col 11 and juts 1 px to col 12 on the same row (r3). The S rule (fill on all sides of the bar so white never meets white) stays for S only; on SE the join is the point, the mask wrapping round toward the facing.
- **NE has no jut.** It fused with the near pad's ring (9.1). NE's cues are the slash stripe, the helmet 1 px toward the facing and the near arm.
- **Near arm side is fixed, far arm is hidden.** SE: near arm on the left (the player's right shoulder is nearer the camera); NE: near arm on the right. A 1 px arm can't be drawn thinner, so "far arm a 1 px sliver" becomes "far arm hidden": the diagonal body is the S body with the far arm removed (its split column becomes the outline), 12 wide, with a straight far side. Mirrors give SW (arm right) and NW (arm left).
- **No diagonal foot offset in the pass pose; toes instead.** A one-row stagger in the pass pose is the contact pose, so the stride stops reading. Facing-down and side views (SE, E) get feet shifted 1 px toward the facing (heel pixel clear, toe pixel added). N and NE feet stay level.
- **Stride doubled.** Contact frames: the planted leg 1 row longer than the pass (feet on r13), the lifted leg 1 row shorter (cap on r11): a 2 row difference, up from 1. The torso and helmet don't move, so this is not a body bob (Motion, no bounce).
- **Set crouch.** Helmet 1 row down as before; arms angle in over r8 to r10 and the hands land on the thighs at r10; a ring crotch row at r11; legs r11 to r12 at cols 3 to 4 and 9 to 10; feet r13. The waist pinches to 4 px at r10, which is the shape that says "hands on knees". E set: the head also leans 1 px further forward (helmet cols 5 to 12).
- **S engaged.** The two 2 px hand blocks become one 4 px forearm block, cols 5 to 8 at r8 to r9, edged by arm-split rings at cols 4 and 9 and closed by the crotch row at r10. N engaged hands move up to r0 so the gap beside the crown is 2 px, not 1.
- **One notch allowed.** The hand notch under each arm split (for example S pass r9 col 2) stays: it is what ends the arm and keeps the hands above the hips. No other clear pixel may be ringed on three sides.

Helmet: 8 wide with outline, crown 6 px with clear corners, shell 4 rows, chin seam below, in every frame. Its column moves with the facing only: S and N cols 3 to 10; SE and E cols 4 to 11; NE cols 5 to 12; E set and E engaged cols 5 to 12 (lean); NE engaged cols 4 to 11 (to make room for the raised near arm). The torso bottom and legs stay on cols 3 to 10 in N, S, SE and NE, so the anchor (cell center on the torso) doesn't move.

### 9.3 Replacement grids

Paste over `DRAWN` in the prototype, same format, same characters (`.` clear, `f` fill, `o` ring). Every row is 14 characters; I checked each grid by hand for closed outlines, no fill on the cell edge, and no 1 px gaps but the hand notch. Frame 4 repeats frame 2.

```js
const DRAWN = {
  N: [
    // 0 set: crouch, hands on thighs
    ['..............', '....oooooo....', '...offooffo...', '...offooffo...', '...offooffo...', '.oooffffffooo.', 'offfoooooofffo', 'offffffffffffo', 'ofoffffffffofo', '.ofoffffffofo.', '..ofoffffofo..', '..offooooffo..', '..offo..offo..', '..oooo..oooo..'],
    // 1 run: contact (right leg planted, left arm back)
    ['....oooooo....', '...offooffo...', '...offooffo...', '...offooffo...', '.oooffffffooo.', 'offfoooooofffo', 'offffffffffffo', 'ofoffffffffofo', 'ofoffffffffoo.', 'ofooffffffo...', '.o.offooffo...', '...oooooffo...', '.......offo...', '.......oooo...'],
    // 2 run: pass
    ['....oooooo....', '...offooffo...', '...offooffo...', '...offooffo...', '.oooffffffooo.', 'offfoooooofffo', 'offffffffffffo', 'ofoffffffffofo', 'ofoffffffffofo', '.o.offffffo.o.', '...offooffo...', '...offooffo...', '...oooooooo...', '..............'],
    // 3 run: contact (other foot)
    ['....oooooo....', '...offooffo...', '...offooffo...', '...offooffo...', '.oooffffffooo.', 'offfoooooofffo', 'offffffffffffo', 'ofoffffffffofo', '.ooffffffffofo', '...offffffoofo', '...offooffo.o.', '...offooooo...', '...offo.......', '...oooo.......'],
    // 4 run: pass
    ['....oooooo....', '...offooffo...', '...offooffo...', '...offooffo...', '.oooffffffooo.', 'offfoooooofffo', 'offffffffffffo', 'ofoffffffffofo', 'ofoffffffffofo', '.o.offffffo.o.', '...offooffo...', '...offooffo...', '...oooooooo...', '..............'],
    // 5 engaged 1: arms up beside the helmet
    ['.o..oooooo..o.', 'ofooffooffoofo', 'ofooffooffoofo', 'ofooffooffoofo', 'ofooffffffoofo', 'offfoooooofffo', 'offffffffffffo', '.offffffffffo.', '..offffffffo..', '..offffffffo..', '..offooooffo..', '..offo..offo..', '..offo..offo..', '..oooo..oooo..'],
    // 6 engaged 2: drive step
    ['.o..oooooo..o.', 'ofooffooffoofo', 'ofooffooffoofo', 'ofooffooffoofo', 'ofooffffffoofo', 'offfoooooofffo', 'offffffffffffo', '.offffffffffo.', '..offffffffo..', '..offffffffo..', '..offooooffo..', '..offo..offo..', '..offo..oooo..', '..oooo........'],
  ],
  NE: [
    // 0 set
    ['..............', '......oooooo..', '.....offfoofo.', '.....offooffo.', '.....ofoofffo.', '...oooffffffo.', '..offfoooooofo', '..offffffffffo', '..offffffffofo', '...offffffofo.', '...offfffofo..', '..offooooffo..', '..offo..offo..', '..oooo..oooo..'],
    // 1 run: contact (near arm forward)
    ['......oooooo..', '.....offfoofo.', '.....offooffo.', '.....ofoofffo.', '...oooffffffo.', '..offfoooooofo', '..offffffffffo', '..offffffffofo', '..offffffffoo.', '...offffffo...', '...offooffo...', '...oooooffo...', '.......offo...', '.......oooo...'],
    // 2 run: pass
    ['......oooooo..', '.....offfoofo.', '.....offooffo.', '.....ofoofffo.', '...oooffffffo.', '..offfoooooofo', '..offffffffffo', '..offffffffofo', '..offffffffofo', '...offffffo.o.', '...offooffo...', '...offooffo...', '...oooooooo...', '..............'],
    // 3 run: contact (near arm back)
    ['......oooooo..', '.....offfoofo.', '.....offooffo.', '.....ofoofffo.', '...oooffffffo.', '..offfoooooofo', '..offffffffffo', '..offffffffofo', '..offffffffofo', '...offffffoofo', '...offooffo.o.', '...offooooo...', '...offo.......', '...oooo.......'],
    // 4 run: pass
    ['......oooooo..', '.....offfoofo.', '.....offooffo.', '.....ofoofffo.', '...oooffffffo.', '..offfoooooofo', '..offffffffffo', '..offffffffofo', '..offffffffofo', '...offffffo.o.', '...offooffo...', '...offooffo...', '...oooooooo...', '..............'],
    // 5 engaged 1: near arm up beside the helmet
    ['.....oooooo...', '....offfoofoo.', '....offooffofo', '....ofoofffofo', '...ooffffffofo', '..offooooooffo', '..offffffffffo', '..offfffffffo.', '..offffffffo..', '..offffffffo..', '..offooooffo..', '..offo..offo..', '..offo..offo..', '..oooo..oooo..'],
    // 6 engaged 2: drive step
    ['.....oooooo...', '....offfoofoo.', '....offooffofo', '....ofoofffofo', '...ooffffffofo', '..offooooooffo', '..offffffffffo', '..offfffffffo.', '..offffffffo..', '..offffffffo..', '..offooooffo..', '..offo..offo..', '..offo..oooo..', '..oooo........'],
  ],
  E: [
    // 0 set: head 1 px further forward, hand on the front thigh
    ['..............', '......oooooo..', '.....offffffo.', '.....offffffo.', '.....offffffoo', '..ooooffffffoo', '.offffooooooo.', '.offfffffffo..', '..offfffofo...', '..offffffofo..', '..offooooffo..', '..offo..offo..', '..offo..offo..', '...oooo..oooo.'],
    // 1 run: contact, arm forward
    ['.....oooooo...', '....offffffo..', '....offffffo..', '....offffffoo.', '..oooffffffoo.', '.offfooooooo..', '.offfffffffo..', '..offfffofo...', '..offffffofo..', '...offfffoo...', '..offooooffo..', '..offo..offo..', '...oooo..oooo.', '..............'],
    // 2 run: pass
    ['.....oooooo...', '....offffffo..', '....offffffo..', '....offffffoo.', '..oooffffffoo.', '.offfooooooo..', '.offfffffffo..', '..offfffofo...', '..offfffofo...', '...offffooo...', '....offffo....', '....offffo....', '.....oooooo...', '..............'],
    // 3 run: contact, arm back
    ['.....oooooo...', '....offffffo..', '....offffffo..', '....offffffoo.', '..oooffffffoo.', '.offfooooooo..', '.offfffffffo..', '..ofofffffo...', '.ofoffffffo...', '..oofffffoo...', '..offooooffo..', '..offo..offo..', '...oooo..oooo.', '..............'],
    // 4 run: pass
    ['.....oooooo...', '....offffffo..', '....offffffo..', '....offffffoo.', '..oooffffffoo.', '.offfooooooo..', '.offfffffffo..', '..offfffofo...', '..offfffofo...', '...offffooo...', '....offffo....', '....offffo....', '.....oooooo...', '..............'],
    // 5 engaged 1: arms level, 2 px past the torso
    ['......oooooo..', '.....offffffo.', '.....offffffo.', '.....offffffoo', '...oooffffffoo', '..offfooooooo.', '..offfffffffoo', '..offffffffffo', '..offffffffffo', '...offffffooo.', '..offooooffo..', '..offo..offo..', '..offo..offo..', '...oooo..oooo.'],
    // 6 engaged 2: drive step
    ['......oooooo..', '.....offffffo.', '.....offffffo.', '.....offffffoo', '...oooffffffoo', '..offfooooooo.', '..offfffffffoo', '..offffffffffo', '..offffffffffo', '...offffffooo.', '..offooooffo..', '..offo..offo..', '..offo..oooo..', '...oooo.......'],
  ],
  SE: [
    // 0 set
    ['..............', '.....oooooo...', '....offffffo..', '....offffffo..', '....offfooooo.', '.ooooffffffo..', 'offffooooooo..', 'offffffffffo..', 'ofoffffffffo..', '.ofoffffffo...', '..ofofffffo...', '..offooooffo..', '..offo..offo..', '...oooo..oooo.'],
    // 1 run: contact (near arm forward, right leg planted)
    ['.....oooooo...', '....offffffo..', '....offffffo..', '....offfooooo.', '.ooooffffffo..', 'offffooooooo..', 'offffffffffo..', 'ofoffffffffo..', 'ofoffffffffo..', 'ofooffffffo...', '.o.offooffo...', '...oooooffo...', '.......offo...', '........oooo..'],
    // 2 run: pass
    ['.....oooooo...', '....offffffo..', '....offffffo..', '....offfooooo.', '.ooooffffffo..', 'offffooooooo..', 'offffffffffo..', 'ofoffffffffo..', 'ofoffffffffo..', '.o.offffffo...', '...offooffo...', '...offooffo...', '....oooooooo..', '..............'],
    // 3 run: contact (near arm back, left leg planted)
    ['.....oooooo...', '....offffffo..', '....offffffo..', '....offfooooo.', '.ooooffffffo..', 'offffooooooo..', 'offffffffffo..', 'ofoffffffffo..', '.ooffffffffo..', '...offffffo...', '...offooffo...', '...offooooo...', '...offo.......', '....oooo......'],
    // 4 run: pass
    ['.....oooooo...', '....offffffo..', '....offffffo..', '....offfooooo.', '.ooooffffffo..', 'offffooooooo..', 'offffffffffo..', 'ofoffffffffo..', 'ofoffffffffo..', '.o.offffffo...', '...offooffo...', '...offooffo...', '....oooooooo..', '..............'],
    // 5 engaged 1: forearms forward on the facing side
    ['.....oooooo...', '....offffffo..', '....offffffo..', '....offfooooo.', '.ooooffffffo..', 'offffooooooo..', 'offffffffffo..', '.offfffffffo..', '.offffoffffo..', '.offffoffffo..', '..offooooooo..', '..offo..offo..', '..offo..offo..', '...oooo..oooo.'],
    // 6 engaged 2: drive step
    ['.....oooooo...', '....offffffo..', '....offffffo..', '....offfooooo.', '.ooooffffffo..', 'offffooooooo..', 'offffffffffo..', '.offfffffffo..', '.offffoffffo..', '.offffoffffo..', '..offooooooo..', '..offo..offo..', '..offo..oooo..', '...oooo.......'],
  ],
  S: [
    // 0 set
    ['..............', '....oooooo....', '...offffffo...', '...offffffo...', '...ofoooofo...', '.oooffffffooo.', 'offfoooooofffo', 'offffffffffffo', 'ofoffffffffofo', '.ofoffffffofo.', '..ofoffffofo..', '..offooooffo..', '..offo..offo..', '..oooo..oooo..'],
    // 1 run: contact
    ['....oooooo....', '...offffffo...', '...offffffo...', '...ofoooofo...', '.oooffffffooo.', 'offfoooooofffo', 'offffffffffffo', 'ofoffffffffofo', 'ofoffffffffoo.', 'ofooffffffo...', '.o.offooffo...', '...oooooffo...', '.......offo...', '.......oooo...'],
    // 2 run: pass
    ['....oooooo....', '...offffffo...', '...offffffo...', '...ofoooofo...', '.oooffffffooo.', 'offfoooooofffo', 'offffffffffffo', 'ofoffffffffofo', 'ofoffffffffofo', '.o.offffffo.o.', '...offooffo...', '...offooffo...', '...oooooooo...', '..............'],
    // 3 run: contact (other foot)
    ['....oooooo....', '...offffffo...', '...offffffo...', '...ofoooofo...', '.oooffffffooo.', 'offfoooooofffo', 'offffffffffffo', 'ofoffffffffofo', '.ooffffffffofo', '...offffffoofo', '...offooffo.o.', '...offooooo...', '...offo.......', '...oooo.......'],
    // 4 run: pass
    ['....oooooo....', '...offffffo...', '...offffffo...', '...ofoooofo...', '.oooffffffooo.', 'offfoooooofffo', 'offffffffffffo', 'ofoffffffffofo', 'ofoffffffffofo', '.o.offffffo.o.', '...offooffo...', '...offooffo...', '...oooooooo...', '..............'],
    // 5 engaged 1: forearm block in front of the belly
    ['....oooooo....', '...offffffo...', '...offffffo...', '...ofoooofo...', '.oooffffffooo.', 'offfoooooofffo', 'offffffffffffo', '.offffffffffo.', '.offoffffoffo.', '.offoffffoffo.', '..offooooffo..', '..offo..offo..', '..offo..offo..', '..oooo..oooo..'],
    // 6 engaged 2: drive step
    ['....oooooo....', '...offffffo...', '...offffffo...', '...ofoooofo...', '.oooffffffooo.', 'offfoooooofffo', 'offffffffffffo', '.offffffffffo.', '.offoffffoffo.', '.offoffffoffo.', '..offooooffo..', '..offo..offo..', '..offo..oooo..', '..oooo........'],
  ],
};
```

### 9.4 How each facing is told apart at 14 px

| Facing | Helmet mark | Silhouette |
|---|---|---|
| S | horizontal bar, centered, fill all round | symmetric, 14 wide, both arms |
| N | vertical stripe from the crown | symmetric, 14 wide, both arms, arms up when engaged |
| SE | bar run into the right edge, 1 px jut | 12 wide, head flush right, one arm on the left, toes right |
| NE | diagonal slash pointing up-right | 12 wide, head 1 px right, one arm on the right |
| E | 2-row jut, no bar | narrow profile, pads behind the head, toes right, legs fore and aft |

The mirrors give SW, W and NW. Each pair that could be confused differs in at least two of: helmet mark, arm side, width.

### 9.5 Artist checklist for this pass

1. Paste 9.3 over `DRAWN`. Change nothing else in the page.
2. Re-shoot k1 to k4 (sheet at x4 both tiers; Play at 14 px, DPR 3 and DPR 2, both tier orders; grayscale).
3. Check every frame in k1 against 9.1's fault types: no fill touching clear, no fill on the cell edge, no clear pixel ringed on three sides except the hand notch, helmet the same size in all 35 grids.
4. Facing test: someone who has not seen the grids or this section names all 8 facings from the 14 px DPR 2 still (the harder scale). Report which they missed. NE and NW are the ones to watch: the slash is 2 device px per step at DPR 2.
5. Run test: at 1x the legs must alternate visibly and the arm must swing against the legs; set, pass and engaged must be named apart from a still.
6. Add the docs/ASSETS.md row before anyone proposes intake (designed in-repo, repo license, AI use: drawn as text grids by the artist and art-director agents).
