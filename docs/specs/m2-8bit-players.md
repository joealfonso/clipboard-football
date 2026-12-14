# M2: the pixel players (`mark.player`)

Art-director, 2026-12-13. Build-ready spec for engineer. The DESIGN.md text it depends on is in docs/specs/m2-8bit-players-art/design-amendment.md (items 1 to 27 applied to DESIGN.md before the build; item 28 skipped, see D9). The artist's brief and the reference stills are in the same folder. Amended 2026-12-13 (art-director) for Joseph's pick that day, Home Kit plus Builds (Joseph 2026-12-13): What changes, D5, D6, D11, the new D12, The art, P8B1, P8B2, P8B21, P8B22, P8B26, P8B29, the new P8B31 to P8B33, Fun check, Chunks, Files likely touched, What I chose not to do and Joseph's decisions. Kit and build rules: docs/specs/m2-8bit-players-art/kit-and-builds.md, as changed by the bold pass, docs/specs/m2-8bit-players-art/bold-pass.md, which Joseph picked on 2026-12-13: light kits for red, cobalt and purple with jersey-color marks, big 16 wide and slim 10 wide (Joseph 2026-12-13). Amended 2026-12-14 for Joseph's pick that day, jersey-color pants on red, cobalt and purple: What changes, D5, D12 and The art (Joseph 2026-12-14).

## Problem

Joseph, 2026-12-13: "improve the players. use 8 bit graphics".

On 2026-12-11 he tried docs/research/prototypes/2026-12-11-player-sprites.html and kept two directions. One was the heading notch on today's disc and X. The other was 8-bit players alone, with no disc or X under them ("just a player"). He settled the 8-bit players at 1x (one mark, about 14 px on a phone; 1.5x and 2x rejected) and in a slight 3/4 view, because pure overhead read as blobs at 14 px. He had their quality improved (research note sections 8 and 9). Up, down and side facings read at phone size. The four diagonals don't yet.

His new message settles the open choice in the research note's section 1. The 8-bit players become the in-game player look, the base look and not a settings skin. That applies to the players only: the rest of the UI stays modern, sleek and flat, with no gradients (his 2026-11 rule).

## What changes, in one paragraph

On the field, in every game view (the play screen, the calling screen's board and phone replay mode), every player in `tl.marks` is drawn as a small pixel figure in his team's colors. The figures replace the disc and X, and nothing is drawn under them. Each figure faces one of four directions and takes one of eight poses (stand, set, four run steps, two engaged, throw, down). He wears his team's kit, a helmet in the team's trim over a jersey in the team's fill, with pants in the trim, or in the jersey color on red, cobalt and purple (Joseph 2026-12-14), in one of three builds set by his position: big for OL and DL, slim for WR, CB and S, mid for everyone else (Joseph 2026-12-13). Every facing and pose comes from the timeline's keys and the engine's named facts, never from the clock. Off the field nothing changes. The disc and X stay on play cards, the side glyph, the matchup meter and the main menu's clipboard.

## Decisions

### D1. Base look, no setting

The figures are the only way a player is drawn on the field. This spec adds no setting. Joseph decided on 2026-12-13: no disc and X setting in this build, and he'll revisit after a phone playtest. `drawMark` stays for its off-field callers (the main menu's splash, and nothing else on a canvas today). The side glyph and play cards keep their own SVG and diagram code.

### D2. Four facings, not eight

Facings are N, E, S and W. N, E and S are drawn, and W is E mirrored. Headings are quantized into four 90 degree sectors centered on up, right, down and left.

Why four:
- Joseph found that the diagonals did not read at phone size, even after the section 9 redraw. A facing that reads wrong is worse than a coarser one that reads right.
- In this game most movement runs up and down the field, which N and S show. Lateral pursuit and sweeps show E or W.
- Schlitter (research note, Sources) notes that 4-direction art reads acceptably for 8-direction movement.
- It cuts the drawn art from five directions to three.

The research note's NE and SE grids are not shipped. If a later grid set passes a facing test at 14 px, the sector count is a data change (`players.sectors`, 4 or 8) and the atlas gains rows. Nothing else moves.

### D3. Poses

| Pose | Grids | Shown when | Job |
|---|---|---|---|
| Stand | none of its own: the run's pass grid | Still before the set, still after the snap, after the whistle, in the huddle, on the resting board | A player who isn't moving |
| Set | 1 per facing | From `setAt` to `snapAt`, while not moving | Says "about to snap": the crouch is the set phase made visible |
| Run | 3 per facing (contact A, pass, contact B; the cycle is A, pass, B, pass) | Moving at `minSpeedYps` or more | He is moving, at a stride you can see scale with his speed |
| Engaged | 2 per facing | Inside his engaged window | Blocking or being blocked; the second grid is the drive step |
| Throw | 1 per facing (new, artist) | The passer, for `throwHoldMs` from the release | The ball left his hand here |
| Down | 1, head right; head left is its mirror (new, artist) | From the whistle, the holder, when the engine names his tackler or sacker | The tackle landed, and here is where |

Not drawn, and why:
- **Carrying.** The ball is drawn over the carrier's torso, the ball-carrier ring marks him at the whistle, and the trail follows him in the live play. A tucked-ball arm at 14 px would sit under the 5 by 7 px ball.
- **Kick, dive, juke, stiff-arm.** Either the engine doesn't name them, or (the kick) the ball's flight already says it.
- **Celebrate** (arms up on a touchdown). Joseph, 2026-12-13: celebration poses come later, not in this build.

### D4. Size: a whole-number scale near one mark

`bs` is the canvas's device pixels per CSS px: `devicePixelRatio` times the page scale k (phone layout spec, Decision 15), as animator.ts and app.ts already compute it. It is passed into `drawFrame` as `FrameOpts.pixelRatio`.

The figure's scale `k` is the largest whole number with `14k <= (markPx + 2) * bs`, and never under 1. That lets a figure overflow its footprint by at most 1 CSS px on each side, top and bottom always, and sideways for mid and slim. Big's grid is 16 wide and is drawn at the same `k`, so it overflows sideways by up to about 2.2 CSS px (table below). Drawn size in CSS px: `figurePx = 14k / bs` tall; width `figureW = 16k / bs` for big and `14k / bs` otherwise (Joseph 2026-12-13).

| Case | markPx | bs | k | figurePx |
|---|---|---|---|---|
| iPhone 390x844 | 14 | 3 | 3 | 14 |
| Phone at ratio 2 | 14 | 2 | 2 | 14 |
| Android at 2.625 | 14 | 2.625 | 3 | 16 |
| 1280x720, ratio 1 | about 18 | 1 | 1 | 14 |
| 1440x900, ratio 1 | about 23 | 1 | 1 | 14 |
| 1280x720, ratio 1.5 | about 18 | 1.5 | 2 | 18.7 |
| 1280x720, ratio 2 | about 18 | 2 | 2 | 14 |
| 1440x900, ratio 2 | about 23 | 2 | 3 | 21 |

Big's width (Joseph 2026-12-13):

| Case | markPx | k | big width, CSS | overflow per side |
|---|---|---|---|---|
| Phone, ratio 3 or 2 | 14 | 3 / 2 | 16 | 1 (the D4 allowance, as mid's 2.625 case today) |
| Android 2.625 | 14 | 3 | 18.3 | 2.2 |
| 1280x720, ratio 1 | 18 | 1 | 16 | none |
| 1440x900, ratio 1 | 23 | 1 | 16 | none |
| 1280x720, ratio 1.5 | 18 | 2 | 21.3 | 1.7 |
| 1440x900, ratio 2 | 23 | 3 | 24 | 0.5 |

Never a fractional scale: nearest-neighbor at a fractional scale gives uneven pixel widths that shimmer in motion. `markPx` stays the footprint for spacing, labels, the rings, the plate and taps. `figurePx` is used for one thing, the pip.

### D5. Colors

Each figure uses four colors (Joseph 2026-12-13): clear, the team fill (the jersey, sleeves and hands), the team trim (`TEAM_TRIM`: the helmet), and the team's field ring. The pants are `TeamInk.pants`: the jersey on red, cobalt and purple, the trim otherwise, never a fifth color (Joseph 2026-12-14). The ring is `color.line` for a dark-tier fill and `color.outlineDark` for a light-tier fill, as the disc's ring is today. Black's trim is its fill, and so is the white-ring team's under the exception below (its clash kit), so those figures show three. The trim rules are D12.

One exception, on the field only. When both slots of a resolved matchup are light tier, the slot with the lower fill luminance takes `color.line` as its field ring, for its players, its paths, its zone edges and its tethers. Under the matchup rule this happens only for silver against lilac and silver against azure, and the lilac or azure team gets the white ring. Text on that team's blocks (banners, chips, the plate, the bug) keeps the slot's outline color, unchanged. That team also plays in its clash kit, its trim equal to its fill for the game, so its white facemask sits on its fill (2.18 lilac, 2.43 azure) and never on its light helmet, where it would fall to about 1.6 (Joseph 2026-12-13).

Why: both of those pairs are light fills with dark rings, 1.45 and 1.61 apart, and those were the weakest pairs in the table even with shape carrying the side. With the exception, one team's figures are light inside with a dark edge, and the other's are mid-tone inside with a white edge. That difference holds in grayscale and every simulation. Cost: on those teams the white facemask and stripe sit at about 2.18 (lilac) and 2.43 (azure) against the fill. They still read by shape. On grass both the fill (3.42 or better) and the white ring (8.34) carry the figure.

Implementation: a `fieldInk(awayIndex, homeIndex)` in tokens.ts returns `matchupInk` with the exception applied, trims included (`TeamInk.trim` from `TEAM_TRIM`; the exception's white-ring team gets `trim` equal to `fill`). Field drawing reads `fieldInk`. Nothing that sets text on a team block reads it (Joseph 2026-12-13).

### D6. The side without hue (Principle 5 as amended)

With no disc or X, these carry the side and team. None of them is hue.

1. **Where he sets and which way he faces at the set.** The offense sets below the line of scrimmage facing up, so you see backs and the helmet stripe. The defense sets above it facing down, so you see faces and the facemask bar. At the line, the two units read as a row of backs against a row of faces.
2. **The label's side.** A label sits under an offense player and above a defense player, as it sits under an O and above an X today.
3. **The path he leaves.** Offense routes are thick with an arrow or a block tick; defense paths are thin with a dot (Marks, unchanged).
4. **Tone.** In every resolved matchup, the two teams' figures either ring in opposite tones (white against `outlineDark`) or, where both ring white (only black against red, cobalt or purple), have every part color (fill and trim) at least 2.0:1 from every part color of the other, in typical vision and all three simulations. The tier rule, D5 and D12 guarantee it. By hand the lowest is red's fill against black under protanopia, at about 2.2; the trims against black are 8.8 (purple) or more, as in DESIGN.md. P8B22 puts it in a code test (Joseph 2026-12-13).

Mid-play, an isolated player's side is told by his team, and his team by the tone of his figure. Possession is in the bug and the side glyphs.

### D7. No shadow on the figures

`shadow.mark` is no longer drawn under players. A 6 px soft blur under hard pixels reads as a smear at 14 px. A hard offset shadow would tilt the plan view, which the 3/4 convention forbids (research note section 8). The ring and the fill carry each figure on grass. The ball keeps `shadow.mark`. Dropping 22 blurred shadows also saves frame time.

### D8. Draw order

Players are drawn in screen-y order, the top of the screen first and the lowest last, because 3/4 figures overlap upward. Ties go by `playerId`. One exception: from the snap on, the player holding the ball, standing or down, is drawn after every other figure, so a tackler on his spot never covers him and the ball always sits on its holder (lead 2026-12-14). Known cost, accepted for this build: when a tackler's timeline spot is the holder's exact spot (a sack from the hit to the down, the bottom of a pile), the tackler is hidden under him; with the disc and X one of the two was hidden too. Art-director's display-only contact distance (docs/specs/m2-8bit-players-art/p8b29-review.md, Round 4, with a draft P8B35) is a follow-up for Joseph, not this build (lead 2026-12-14). Each player's carrier or focus ring and his elite pip are drawn right after his own figure, as today, so a figure below can cover them. The hit ring, the ball, labels, tags, chips, the plate and banners stay above every figure, in today's order.

### D9. What sits with the figures

- **Ball:** always on top. Held from the snap on, it sits on the torso below the helmet, its center `ballHeldDrop * figurePx` below the spot (DESIGN.md Marks, Ball), so it never covers the helmet, facemask, stripe or jut. After the release the drop fades to zero over `throwHoldMs`, and on other arrivals and departures over `ballHeldFadeMs`. Before the snap and on a down figure it sits on the spot (lead 2026-12-14).
- **Labels:** unchanged placement code (`placeNumbers`): under offense, above defense, 2 px off the footprint. The branch in `markLabels` that centers labels on the mark when `markLabels === "all"` and `markPx >= 20` is removed, so a label never covers its own figure at any size. Every label goes through `placeNumbers`, which keeps an unnamed label off every other mark's footprint circle (radius `markPx / 2`), not off the figures' square boxes. A label may therefore touch the clear corner of a mid or slim figure's box, or a big figure's sideways overflow (up to about 2.2 CSS px). A named player's label always draws (DESIGN.md Spacing), even over another figure. Labels are drawn above every figure (D8).
- **Elite pip:** its center moves from `(x + markPx / 2, y)` to the figure's back edge on the footprint's center line: `(x - figurePx / 2, y)` when the figure drawn on that frame faces E or is down head right, and `(x + figurePx / 2, y)` otherwise (N, S, W, down head left). The facing is the one `poseAt` gave the blit on that frame. On phones, for N, S and W, it is today's point. On desktop it keeps the pip touching the figure instead of floating beside it. At 14 px the star sits over the back and pad facing E, and over the right arm and pad otherwise. It never covers the E facemask jut (c12 or c13, P8B32) or the down figure's helmet: at the right edge the star's top spike covered the E jut, 100% in set and engaged (Joseph 2026-12-13). Spacing's `markPx + pipPx / 2 + 4` rule is unchanged, which is conservative.
- **Carrier ring and focus ring:** unchanged geometry, radius `markPx / 2 + 6`, around the footprint. A down figure (14 by about 7) sits inside it. A big figure's corner outline pixels may sit under the ring's stroke by up to 1.22 CSS px (at 23 px, ratio 3); a test pins that figure so it can't grow (P8B25) (lead 2026-12-13).
- **Hit ring:** unchanged. It is centered on the ball's spot and drawn after the figures, before the ball.
- **Standout plate, chips, banner:** unchanged by this spec. Their keep-clear boxes use the footprint, as today. Separately, Joseph decided on 2026-12-13 that the standout plate and the Last play card drop player names. Names stay on the end screen and in the halftime and final top-player lists. So the plate reads "#22" over "Standout: speed 94", the no-name form in-game-fun's FUN11 already defines. That text change is design-amendment.md item 28; it is not part of this build. The lead skipped it: the in-game fun pass owns the plate and makes it read "STANDOUT" over, for example, "Speed 94", with no name and no number. The plate's placement takes its real size either way.
- **Carrier trail:** unchanged, under every figure.
- **Taps:** unchanged footprint hit-testing.

### D10. Reduced motion, Skip, scrub, replay

- Every pose and facing is a pure function of the timeline and `t` (Poses, below), so a scrub, a step, a replay and a live play draw the same figure at the same `t`.
- Reduced motion and Skip draw the final frame. Every player is in his final pose: stand, or down for a tackled holder, at his final facing. No run cycle is ever seen.
- Reduced-motion replay steps through stills. Each still shows the pose at its `t`, which may be a run step. A still isn't motion.
- The desktop snap growth is a CSS scale on the canvas for `dur.snap`, so the browser resamples it and the figures are briefly soft. That is accepted. Do not set `image-rendering: pixelated` on the canvas: it would make every line and word jagged.
- Figures are never rotated. No game view turns today. If `withTurn` ever paints players, each figure is drawn upright at its turned spot.

### D11. Performance

- **Atlas.** One offscreen canvas per (fill, ring, trim, build, k) (Joseph 2026-12-13). Columns are poses (set, runA, pass, runB, engaged1, engaged2, throw). Rows are N, E, S and W, with W pre-mirrored, plus one row for down (head right, then head left; the down grid is shared by the three builds). Cells are `14k` square, except big's, which are `16k` wide by `14k` tall (Joseph 2026-12-13).
- **Baking.** The atlas is baked from a pure RGBA function (`spritePixels`) into `ImageData`, once per game and team, and again only when `k` changes (a ratio or page-scale change, or the board's canvas using another `k`). It is never baked or recolored inside a frame after the first.
- **Cache.** The cache holds at most the current game's two inks times three builds times the `k` values in use, and is cleared on a new game (Joseph 2026-12-13).
- **Blit.** Each figure is one `drawImage` from the atlas at 1:1, no scaling. The transform is identity, `imageSmoothingEnabled` is false for the blit, and the context's state is restored after it. The destination is `dx = round(cx * bs) - 7k` (`- 8k` for big) and `dy = round(cy * bs) - 7k`, with `cx` and `cy` the player's CSS position on the canvas. Since `14k` is always even, the cell's center lands on the nearest device pixel.
- **Poses.** The pose track for each timeline (Poses, below) is built once, beside the timeline, not per frame. Per frame each player costs a binary search and some arithmetic.
- **DOM.** The canvas factory is injected, so the atlas code runs in tests without a DOM.

### D12. Kit and builds (Joseph 2026-12-13)

Joseph, 2026-12-13, after seeing the stills of three directions: Home Kit and Builds, both in this build.

- **Kit.** The helmet is in the team's trim (`TEAM_TRIM`, one per slot in tokens.ts, like `TEAM_END_ZONE`; no schema change), and the jersey, sleeves and hands are in the fill. The pants are in the trim too, except on red, cobalt and purple, which wear them in the jersey color (Joseph 2026-12-14). Grid letters: `h` helmet, mapped to the trim slot, and `p` pants, mapped to `TeamInk.pants`: the jersey on red, cobalt and purple, the trim otherwise (`pantsOf`, with `PANTS_FOLLOW_MARK` true; Joseph 2026-12-14). `m` (the facemask bar and the back stripe) maps to `TeamInk.mark`: the fill when the ring is `COLOR.line` and the trim is not the fill, otherwise the ring (Joseph 2026-12-13). The trim rules, from kit-and-builds.md:
  1. Own family or neutral.
  2. Dark tier, except black: light helmet, marks in the jersey color at 2.5:1 or more on the helmet (Joseph 2026-12-13), pants in the jersey color (Joseph 2026-12-14).
  3. Light tier: helmet on the light stripe at 3:1 or better.
  4. Black's trim is its fill.
  5. Every trim 1.6:1 or more below `color.line`.
  6. The clash kit (D5).
  7. Helmet against jersey: dark tier by rule 2; light tier 1.2:1 or more in typical vision with a near-neutral trim (HSL saturation 0.25 or less) (Joseph 2026-12-13).

  All seven hold in all four visions, except rule 7, which is in typical vision.
- **Builds.** From `TLMark.position` only, by `POSITION_BUILD` in playerGrids.ts: big for OL and DL, slim for WR, CB and S, mid for every other position and for a mark with no position. The helmet is pixel-identical in every build, so every facing cue is the same. Builds differ below the chin seam. The down grid is shared.
- **Jobs.**
  - The helmet's color says whose man is on top in a pile (lower figures cover the legs of the ones above).
  - The pants make the stride read as legs moving under a still body, and the hands read on the thighs at the set. On red, cobalt and purple the pants are the jersey color, so the figure stays in its team's color and the helmet is its one light part; there the leg seam and the outline carry the stride and the set (Joseph 2026-12-14).
  - The build says the position group: the trenches against the skill players.

## Poses: the rules (pure, `packages/app/src/ui/poses.ts`)

Inputs are the `Timeline`, the data block `players` (below), and the per-mark fields in Timeline additions. `poseTrack(tl, cfg)` builds once per timeline. `poseAt(track, playerId, t)` returns `{ facing: "N" | "E" | "S" | "W", pose, downHead?: -1 | 1 }`. Neither reads the clock, the DOM or the speed setting.

**Measures**, from the mark's sway-free path (`at`, `velocity` in motion.ts): `TLMark.poseKeys` where present, otherwise `keys` (Timeline additions). Positions used to face a partner or the tackler read the drawn keys (lead 2026-12-13).
- `speed(t)`: the length of the pose path's velocity, in yards per second of timeline time at 1x.
- `heading(t)`: the angle of the pose path's velocity, 0 up the field, clockwise.
- `dist(t)`: the path length along the pose path's keys from the first key to `t`, from cumulative lengths precomputed per key.
- `moving(t)`: `speed(t) >= minSpeedYps`. A centered window over the drawn keys was tried and replaced: it let a player run in place for up to 1 s after he stopped, as the sway ramped in, and let fast moves that reverse direction slide standing (lead 2026-12-13).

**Facing, in order of precedence:**
1. **Down:** no facing; the down grid with `downHead`.
2. **Throw** (passer, from `throw.t` to `throw.t + throwHoldMs`): the sector of the direction from his drawn position at `throw.t` to `throw.to`.
3. **Engaged** (inside `engaged.from` to `engaged.to`): the sector toward the partner's drawn position at `t`. With no partner, or a partner whose mark isn't drawn, his side's forward (O: N, X: S).
4. **After the whistle,** for the marks with the roles `tackler` or `sacker`: the sector toward the holder's drawn position at `liveEnd`, held to the end.
4a. **Set:** while the pose is set (`setAt <= t < snapAt` and not `moving(t)`): his side's forward (O: N, X: S). This is D6 item 1. It is evaluated at `t`, not sampled, so the first frame of the set already shows it, and the facing at the snap is where hysteresis resumes.
5. **Backpedal:** `moving(t)`, `t` inside the drop window (below), `speed` under the backpedal band's ceiling (below; lead 2026-12-13), and the heading within `backpedalDeg` of straight back from his side's forward (O: down, X: up). Facing is his side's forward. Outside the drop window a backward mover is just moving: rule 6 gives him the sector of his heading, so he turns and runs.
6. **Moving** (`moving(t)`): the sector of `heading`, with hysteresis. The facing changes only when the heading is more than `45 + hysteresisDeg` degrees from the current sector's center. If `speed` is under 0.05 yd/s at that instant, he keeps his facing.
7. **Still:** keep the current facing.
8. **Initial,** before his first sample, at `t = 0`: toward the line of scrimmage, up if his first key is below `tl.los` and down if above. Exactly on it, his side's forward.

Facing is path dependent (hysteresis), so `poseTrack` samples every mark from 0 to `tl.total` at a fixed `facingStepMs` and stores the times where his sector changes. `poseAt` looks up the sector at the last sample at or before `t`. The facing at `t` therefore never depends on which frames were drawn before it. Rules 1 to 4 are evaluated directly at `t`, not sampled, so a throw or an engagement starts on its exact frame. When a forced rule ends, hysteresis resumes from the sector that rule set.

**Pose, in order of precedence:**
1. **Down:** `tl.down` names him and `t >= tl.down.t`.
2. **Throw:** `tl.throw` names him and `throw.t <= t < throw.t + throwHoldMs`.
3. **Engaged:** inside his window. Grid engaged1, alternating to engaged2 when `floor((dist(t) - dist(engaged.from)) / strideYards)` is odd. A held block that the engine doesn't move stays on engaged1.
4. **Set:** `setAt <= t < snapAt` and not `moving(t)`.
5. **Backpedal:** as facing rule 5 (the same conditions). The run grids in reverse: index `(4 - floor(dist / strideYards) mod 4) mod 4` into (runA, pass, runB, pass).
6. **Run:** `moving(t)`. Index `floor(dist(t) / strideYards) mod 4` into (runA, pass, runB, pass).
7. **Stand:** everything else. It is the pass grid.

**The drop window** (lead 2026-12-13): present when the timeline has a mark with the `passer` role; from `tl.snapAt` to `tl.throw.t`, or to `tl.liveEnd` when `tl.throw` is absent (a sack). Every mark on both sides is in it. It is read from the timeline's display fields, which come from the engine's named facts, so it decides nothing. Backward movement outside it is a turn and a run at any speed: a lineman chasing a long run, a coverage man chasing a catch, a return team running back to its wall. At the throw, a defender still backing up turns to run, which tells the viewer the ball is out. On a spike there is no `tl.throw`, so the window runs from `snapAt` to `liveEnd`; accepted, since nobody moves much (lead 2026-12-13).

**The backpedal band** (lead 2026-12-13): inside the drop window a backpedaler turns to run when `speed >= backpedalMaxYps`, and returns to backpedal only when `speed < backpedalMaxYps - backpedalBandYps`. Between the two he keeps what he had. The band is path dependent, like facing, so `poseTrack` samples it at `facingStepMs` with the facing and `poseAt` looks it up, and P8B19 holds. The band settles speed jitter at the ceiling only. A mover whose heading crosses the edge of the backpedal cone leaves backpedal and, on re-entry, may backpedal at any speed under `backpedalMaxYps`, so a heading that jitters across `backpedalDeg` can still alternate; this is accepted, as before the band (lead 2026-12-13).

Idle sway (natural motion) moves some still players, at up to about 1.4 yd/s steady and 2.1 on its ramp-in, and on about one play in 200 a single-key shape change (natural.ts's NM7 `near` flip) jumps one by 0.1 to 0.6 yd. That is above `minSpeedYps`, so the poses never read the drawn keys for speed: they read `poseKeys`, the same drawing with the idle sway's weight at zero. The figure is still drawn where `keys` put him, sway included (lead 2026-12-13). Blending the flip in natural.ts is a separate change that needs Joseph's approval to re-record the timeline fixtures. It is not part of this build.

## Timeline additions (display only, timeline.ts)

None of these moves a key, changes `liveEnd` or `total`, or adds a scrub tick. With all five stripped, every fixture's timeline is equal before and after (P8B18) (lead 2026-12-13; five, lead 2026-12-14).

- **`TLMark.poseKeys?`** (the same type as `keys`; lead 2026-12-13). The mark's sway-free path: the same drawing with the idle sway's weight at zero, built in the same timeline pass. Present only where it differs from `keys`. Display only: the poses read it for `speed`, `heading` and `dist`, and nothing draws it.
- **`Timeline.held?`**, a list of `{ player: string; from: number; to: number }` (lead 2026-12-14). Who holds the ball and from when to when, in timeline ms, taken from the ball's existing hold intervals, for drawn marks only. Display only: it moves no key, and the held-ball drop (D9, Ball) reads it.
- **`TLMark.engaged?: { from: number; to: number; partner: string | null }`.** Copied from the hand fight's `engaged` map, the same value `nat.engaged` holds. Today `nat` is test-only ("Never shown"), so the display reads this field and never `nat`. Kick-return blocks get it too, since they are in the same map.
- **`Timeline.throw?: { player: string; t: number; to: Pt }`.** On a play with a pass: the mark with the `passer` role, `t` the ball path's start (the release), and `to` the ball path's last point. Absent on runs, sacks, kicks, kneels and spikes, and when no passer mark is drawn.
- **`Timeline.down?: { player: string; t: number; head: -1 | 1 }`.** Present only when all of these hold:
  - `tl.holder` is not null and his mark is drawn;
  - the engine named a tackler or a sacker for the play (a mark with the role `tackler` or `sacker`);
  - the play did not end out of bounds (`play.outOfBounds !== true`);
  - the play did not end in a touchdown.

  `t` is `liveEnd`. `head` is the sign of `holder.x - tacklerOrSacker.x` at `liveEnd`, so he falls away from the man who brought him down, 1 meaning head to the right. When `|dx|` is under 0.25 yards, it is the sign of his facing at `liveEnd` (E is 1, W is -1). When that facing is N or S, it is toward the field's center (`MID_X`), with 1 at the center.

## Data (`data/ui/motion.json`, new block `players`, checked by the hand-written `parseMotion` in templates.ts; the app has no zod, and bundle.test.ts keeps it out)

These are designed values. The starting values are the prototype's; engineer may tune them only to pass P8B9 to P8B16, and records any change and why in the PR.

| Key | Start | Meaning |
|---|---|---|
| `sectors` | 4 | Facing sectors (4 only in this build) |
| `strideYards` | 0.5 | Distance per run step (one full cycle every 2 yards) |
| `hysteresisDeg` | 10 | Degrees past a sector edge before the facing turns |
| `minSpeedYps` | 0.6 | He is moving when his speed on the pose path (`poseKeys`) reaches this; below it he stands and keeps his facing (lead 2026-12-13) |
| `backpedalDeg` | 50 | Within this of straight back counts as a backpedal |
| `backpedalMaxYps` | 7.0 | Inside the drop window, at or above this a backward mover turns and runs. Just above the QB's fastest drop on the S set (6.60) |
| `backpedalBandYps` | 1.0 | Inside the drop window, a backpedaler who turned to run backpedals again only below `backpedalMaxYps` minus this (lead 2026-12-13) |
| `throwHoldMs` | 240 | The throw grid's time from the release, timeline ms at 1x |
| `facingStepMs` | 16 | `poseTrack`'s sample step for the hysteresis |

Joseph approved the `players` block in motion.json's schema (`parseMotion` and `PlayersCfg` in templates.ts) on 2026-12-13 (CLAUDE.md, "Ask first": schema changes).

Speeds are measured on the pose path (`poseKeys`, or the drawn keys where it is absent), which runs on the screen clock (timeline.ts's live scale `k`), not on the engine's raw clock (lead 2026-12-13). Check the backpedal pair against drawn speeds on the fixtures in P8B15.

## The art (`packages/app/src/ui/playerGrids.ts`)

The grid data is the artist's delivery, now `packages/app/src/ui/playerGrids.ts`. Its format: `'.'` is clear, `'o'` is the field ring, `'f'` is the jersey (team fill), `'h'` is the helmet (the team trim) (Joseph 2026-12-13), `'p'` the pants (`TeamInk.pants`: the jersey on red, cobalt and purple, the trim otherwise; Joseph 2026-12-14), and `'m'` the mark, the facemask bar and back stripe (`TeamInk.mark`); 14 rows each, of 16 characters for big and 14 for mid and slim (Joseph 2026-12-13); named poses per facing for each build (mid, big, slim); each grid's allowed hand and arm notches (`NOTCHES`); the shared `DOWN_GRID`; and `POSITION_BUILD`.

All 22 mid grids are accepted, the down grid after one revision (below). For the kit they are re-lettered by kit-and-builds.md 2a, with no shape change. The 42 big and slim grids are drawn from kit-and-builds.md 2b and wait on art-director ACCEPT (P8B33). All ship together. When pasting, fix the stale comment above `DOWN_GRID` that still mentions a stripe. The revised grid has none (Joseph 2026-12-13).

### Verdict on the prototype's sprite art

**Usable after named fixes, and the artist is needed for four new grids.** Checked against DESIGN.md as amended and the intake checklist:

- **N, E and S, all seven frames (the section 9.3 grids now in the prototype): ACCEPT for the build,** with three fixes, none of them pixel changes:
  1. Ship N, E and S only; NE and SE are dropped (D2). Rule: intake 3, reads at gameplay distance. Joseph found the diagonals don't read at 14 px.
  2. Port them to `playerGrids.ts` as named poses, with frame 4 deduplicated. Rule: Marks as amended, the grid format.
  3. Add the docs/ASSETS.md row for `mark.player` before intake. Rule: intake 5. There is no row today, and a missing row is a reject.

  I re-checked the N, E and S grids by hand: closed outlines, no fill on the cell edge, and no 1 px gap except the hand notch. They match the 9.2 rules.
- **Throw (N, E, S) and down: needed from the artist.** Brief: artist-brief.md.

### Review of the artist's delivery (2026-12-13)

Delivered: playerGrids.ts, 22 grids, plus stills, the ASSETS.md row and check scripts. The artist did not run the blind tests, so I judged the 14 px stills myself. I am not blind to these grids (I wrote the brief), but I didn't draw them.

| Grid | Verdict | Note |
|---|---|---|
| N, E, S: set, runA, pass, runB, engaged1, engaged2 (18) | ACCEPT | Byte-identical to section 9.3, by the artist's verify_ts.py; I spot-checked by hand. At 14 px the line of scrimmage reads as a row of backs (stripe) against a row of faces (bar), in color and grayscale |
| N throw | ACCEPT | One arm up on the right against engaged1's two. Tells apart from engaged1 at 14 px, DPR 2. Outline closed |
| E throw | ACCEPT | Arm cocked behind the helmet with the 2 px gap; facemask jut untouched; reads apart from E engaged1 (arms level forward) at 14 px |
| S throw | ACCEPT | Arm up on the screen's left, facemask bar unchanged; reads apart from S engaged1 |
| Down | REVISE, then ACCEPT on the revision | The two changes below, made the same day |
| assets-row.md | ACCEPT | Matches the amendment's row (all 22 accepted, the down grid revised 2026-12-13) |

What reads at 14 px (DPR 2 and 3 stills, color and grayscale):
- N, S and E/W facings at a glance.
- Set against stand against run.
- Both engaged frames.
- All three throws, told apart from engaged.
- The lilac (white ring) against silver (dark ring) pair in grayscale: the field ring exception works.

What doesn't read: the down grid.

**Down: REVISE, two changes.**
1. **Thicker legs and a closed foot end.** Each leg is one pixel thick, and the leg seam (r7, c0 to c3) runs out to the outline at c0. At 14 px the leg end reads as the two prongs of a plug, and with the ball over the middle the whole figure reads as an object (a plug or a bolt), not a man lying down. Make each leg two rows thick (about r5 to r6 and r8 to r9) with the seam between them, and stop the seam one pixel short of the foot outline so the feet close. Rule: Asset intake 3 (reads at gameplay distance, next to the reference figures).
2. **No helmet stripe on the down grid.** The ball covers about c4 to c9, so only c10 to c12 of the helmet shows. The stripe at r7 splits it into two bars, the same "=" as the leg end, so the two ends mirror each other and the head can't be found. Leave the shell solid, with its clear corners; the head end then reads as the plain block and the foot end as the seamed one. Rule: Principle 8, every detail has a job. The stripe's job ("head this way") fails once the ball is on, and it makes the head end look like the foot end. This revises my own brief.

**The revision, reviewed 2026-12-13: ACCEPT.**
- Both changes are in. The legs are two rows thick, and the seam (r7, c2 to c4) stops short of the foot outline, so the feet close. The shell is solid, with clear corners.
- The grid passes the outline rules. Its interior ring has three jobs: the chin seam (c8), the leg seam and the arm split.
- In the stills (still5 at DPR 2 and 3, still2 re-shot in screen-y order), the head end (a solid block) and the foot end (seamed) now differ. With the ball on it, it reads as a man down with the ball, and a tackler standing over him reads as the tackle.
- Without the ball it reads as a capsule lying on its side, as the coordinator saw. That form never shows in a game: the down pose is only for the player holding the ball at the whistle, and the ball is always drawn on him, on top. P8B17 now guards that.
- Only one grayscale still5 was delivered (cobalt, DPR 2). The shape reads in it. The orange grayscale is the same shape in reversed tones, and P8B29 shoots it in the build.

Not needed before the build: color-blind simulation and DPR 1 shots of the art.
- The grids carry no hue of their own; every color is a team slot filled in code. The grayscale stills are the stricter hue-free test for telling teams apart, and they pass. The team-against-team figures in the three simulations are a property of the slots, checked in code by P8B22.
- At DPR 1 the figure is the grid itself at one device pixel a cell, with no resampling, so the zoomed sheets already show exactly what DPR 1 draws, only larger.
- Both are in the build's visual gate (P8B29), where they belong: they test the build on real screens, not the art. I didn't shoot them: this session has no shell to run a script.

## States

| State | What the figures do |
|---|---|
| Line-up, huddle still | Stand, facing the line of scrimmage |
| Line-up, walking to the set | Run steps from distance, facing the way he walks |
| Set | Set crouch, facing up (offense) or down (defense), whichever way he walked into the alignment |
| Live, moving | Run, or backpedal, or engaged, or throw, by the rules |
| Live, still | Stand, last facing |
| Whistle and hold | Settling players step until they stop, then stand. The holder is down (if `tl.down`) or stands. The tackler and sacker face him |
| Resting board (calling screen) | The whistle frame's poses. A tackled holder stays down until the next snap: it shows where he went down |
| New possession's lineup on the board | Stand or set, by the lineup frame's `t` |
| Player card open (paused) | The frame at the paused `t`, frozen |
| Replay, scrub, phone replay mode | The pose at the playhead's `t`, exact |
| Reduced motion, Skip | The final frame's poses only |
| Possession flip | The existing 200 ms crossfade. Figures are team-colored, so nothing swaps |
| Kicks | No kick grid. Kicker, punter, coverage and returner follow the same rules; return blockers get engaged frames from their blocks |

## When the engine is wrong or says nothing

- No tackler or sacker named: no down pose; the holder stands.
- No passer mark: no throw pose.
- No engaged window: no engaged pose, even if two players touch.
- An engaged partner who isn't drawn: face his side's forward.
- A play that's called back by a penalty is still drawn as run, so its poses are too. A down pose there shows only the tackle the animation shows.
- No pose shows an outcome the result didn't name: no fall without a named tackle, no throw without a pass, and no celebration.

## Accessibility

- **Color blindness and close pairs:** D5 and D6, checked in code by P8B22.
- **Grayscale:** the same check covers it. The visual gate (P8B29) shoots every scene in grayscale.
- **Reduced motion:** D10.
- **Text size:** labels are unchanged, and spacing still widens the line for them.
- **Touch:** tap targets are unchanged (the footprint).
- **Flashing:** a run step is a pose change tied to movement, not a flash. At the fastest drawn sprint it changes about 16 times a second, never on a still player, and never at full-field scale.

## Fun check

Why this makes the game more fun:
- The play now reads as football, not as a diagram. You see backs and faces meet at the line, a lineman lock up and drive, a safety turn and run, and a carrier go down where he was hit. That is what Joseph asked for ("improve the players").
- Every pose is a fact you can trust, because each comes from data the engine or the timeline committed. The dropback really was a backpedal; the block really held, which is why that lineman is still on engaged1.
- The down pose gives every tackle its landing, not only the sacks, strips and losses that get the hit ring. On a 4-yard run the tackle lands too, at no cost in time.
- The throw pose puts the start of every pass where the eye already is.
- The 200th play costs nothing. There is no new hold, nothing runs on a timer, and a still player never fidgets.
- Kits and builds (Joseph 2026-12-13): teams look like teams, so you learn the bay-blue Herons on sight, and the field reads like football as fans see it, big men in the trenches and slim receivers split wide. The matchups you call show up as bodies: a slim corner on a slim receiver, big men meeting at the line. Risks:
  - A fourth color and three body types on 22 figures could read as busy at 14 px.
  - On a ratio-1 desktop the 2 to 4 px between builds may not read.
  - Gate: if the phone playtest calls the line "noise", it comes back to art-director. Mapping `h` and `p` to the fill gives today's colors with no redraw.

The risk is noise: 22 moving figures at 14 px could be busier than 22 discs. These guard against it: three colors, no shadow, steps from distance only, still players standing still, and four facings with hysteresis so nothing flickers. Gate: if Joseph's phone playtest calls the line of scrimmage "noise", it comes back to art-director before any new pose is added.

## Acceptance criteria

Checkable with pure functions, the recording 2D context in field-paint.test.ts, and an injected canvas factory.

Art and atlas:
- **P8B1.** The grid data in `playerGrids.ts` is well formed:
  - every grid has 14 rows of 14 characters (16 for big) from `.`, `o`, `f`, `h`, `p` and `m` (Joseph 2026-12-13);
  - there is no `f`, `h`, `p` or `m` in row 0, row 13, the first column or the last, and none of them is 4-adjacent to a `.`;
  - every `.` with `o` on three sides is in that grid's `NOTCHES`;
  - every pose exists for N, E and S in each build (mid, big, slim), plus the shared `DOWN_GRID` (Joseph 2026-12-13).
- **P8B2.** `spritePixels(grid, ink, k)` returns an RGBA buffer `14k` tall and `width * k` wide, `width` the grid's columns (16 for big, 14 for mid and slim; Joseph 2026-12-13), that contains exactly the ink's values: transparent, the fill, the ring and the trim, or three values when the trim equals the fill (black, the clash kit). `h` and `p` both map to the trim, and `m` to `TeamInk.mark`, which is the fill or the ring, so no fifth value (Joseph 2026-12-13). Each source pixel becomes a solid `k` by `k` block (Joseph 2026-12-13).
- **P8B3.** The W row of the atlas is the E row mirrored, pixel for pixel. Head left is head right mirrored.
- **P8B4.** `figureScale(markPx, bs)` gives every row of D4's table, and 1 whenever `14 > (markPx + 2) * bs`.
- **P8B5.** On a recording context, every figure blit is `drawImage(atlas, sx, sy, w, 14k, dx, dy, w, 14k)` with `w = 16k` for big and `14k` otherwise (Joseph 2026-12-13) with whole-number arguments under an identity transform, `imageSmoothingEnabled` false, and `dx = round(cx * bs) - (width / 2)k`, `width` the grid's columns: `7k` for mid and slim, `8k` for big (Joseph 2026-12-13). The context's transform and smoothing are the same before and after `drawFrame`'s player pass.
- **P8B6.** On every field fixture, `drawFrame` draws each player in `tl.marks` with exactly one figure blit per frame, and calls `drawMark` zero times. The main menu splash, side glyph, play card and matchup meter tests pass unchanged.
- **P8B7.** No figure blit has a non-zero `shadowBlur` or a shadow color other than transparent. The ball is still drawn with `SHADOW.mark`.
- **P8B8.** Players are blitted in ascending screen y, ties by `playerId`, except that on every frame after the snap with a ball holder, his blit is the last figure blit (lead 2026-12-14). Each player's carrier or focus ring and elite pip come after his own blit and before the next player's.

Poses (pure, `poses.ts`):
- **P8B9.** Four-sector hysteresis, on synthetic keys:
  - a straight run at 30 degrees shows N;
  - one at 60 degrees shows E;
  - a 45 degree run that starts from N stays N, and one that starts from E stays E;
  - a curve from 0 to 90 degrees turns to E only once the heading passes 55 degrees, and a curve back turns to N only below 35 degrees.
- **P8B10.** Before his first move, a player set below `tl.los` faces N and one above faces S. One exactly on it faces his side's forward.
- **P8B11.** Sway cannot drive a pose (lead 2026-12-13).
  - A player who is not `moving(t)` is in stand (or set in the set window) and keeps his facing.
  - On every run and pass play of the S set (seeds 1 to 6), every mark and every 16 ms where the same play built with `natural.idle.swayYards = 0` has him still 150 ms either side (the sway-only window), no run, backpedal or engaged-by-motion pose shows and his facing holds. This includes the windows that contain the debugger's flip plays (seed 5 play 46, Herons OL1 near 3300 ms). The test file keeps its two-build definition of "sway only".
  - No slide: outside an engaged, throw or down pose, no contiguous stand or set stretch on the S set moves more than 2.0 yd net. A failing stretch is listed and reported to the lead; the bound is never raised to pass.
  - A synthetic mover at 1.25 and at 1.75 yd/s for 3 s is in a run step from within 100 ms of starting; one at 0.55 yd/s for 4 s is never in a run step.
- **P8B12.** The run index is `floor(dist / strideYards) mod 4` over (runA, pass, runB, pass). `poseAt` takes no clock or speed-setting input. Two timelines with the same keys give the same pose at the same `t`.
- **P8B13.** Set shows only for `setAt <= t < snapAt`, never after the snap. Every player in the set pose faces N (offense) or S (defense), on every fixture; a player who walked in facing E or W shows his side's forward from `setAt`, and at `snapAt` he is still facing that sector.
- **P8B14.** Engaged:
  - On a run fixture with a hand fight, each engaged lineman is in engaged1 or engaged2 exactly inside his `TLMark.engaged` window, facing his partner's drawn position.
  - With `partner` null, he faces his side's forward.
  - A pair that the keys hold still stays on engaged1.
  - `TLMark.engaged` equals `nat.engaged` wherever `nat` is present.
- **P8B15.** Backpedal:
  - On a dropback pass fixture, the QB faces N for the whole drop (snap to release), with the run grids in reverse. Over the S set his fastest drop is at most 0.95 of `backpedalMaxYps`.
  - On a fixture with a deep defender dropping at under `backpedalMaxYps` before the throw, he faces S during the drop and turns to his heading at `tl.throw.t` if he is still moving back.
  - A mover going backward at `backpedalMaxYps` or more, inside the window, faces his heading.
  - Band: inside the window a backpedaler who reaches `backpedalMaxYps` runs, and backpedals again only below `backpedalMaxYps - backpedalBandYps` (lead 2026-12-13).
  - No mark is ever in backpedal outside the drop window, at any speed: on every run fixture, on the kickoff and punt return fixtures, and after the throw. A DL chasing a long run back up the field faces N, as does a kick-return blocker running back to the wall.
  - No receiver on a forward route is ever in backpedal.
- **P8B16.** Throw:
  - On every pass fixture, `tl.throw` names the `passer` mark, its `t` equals the ball path's start and its `to` equals the ball path's last point.
  - The passer is in throw for `[t, t + throwHoldMs)`, facing the sector toward `to`.
  - `tl.throw` is absent on run, sack, kick, kneel and spike fixtures.
- **P8B17.** Down:
  - Present: a tackled run (holder named, tackler named, in the field of play) and a sack with a sacker named, each from `liveEnd`.
  - Absent: a run out of bounds, a touchdown, an incompletion, a kneel, and a tackle with no tackler named.
  - `head` follows the rule in Timeline additions, with one case for each branch.
  - After `liveEnd`, the tackler or sacker faces the holder.
  - (art-director 2026-12-13) The down grid is only ever drawn with the ball on it. On every fixture with `tl.down`, the ball's drawn position from `tl.down.t` to `total` lies inside the holder's footprint. If it doesn't, `tl.down` is not set and he stands. Without the ball the figure reads as a capsule, not a man.
- **P8B18.** With `engaged`, `throw`, `down`, `poseKeys` and `held` stripped (lead 2026-12-13; `held`, lead 2026-12-14), every fixture's timeline is equal before and after this change: marks' keys, ball, labels, flags, hits, `liveEnd` and `total`.
- **P8B19.** For every fixture and 200 random times, `poseAt` gives the same result whether the times are visited in order, reversed or shuffled.
- **P8B20.** Reduced motion and Skip draw only the final frame. In it no player is in a run, backpedal, engaged or throw pose. The holder is down exactly when `tl.down` is present.

Colors and side:
- **P8B21.** `fieldInk` equals `matchupInk` for every pair except those whose two slots are both light tier. In those pairs, the lower-luminance slot's ring is `COLOR.line` and its trim equals its fill (the clash kit). Every other team's trim is its `TEAM_TRIM` (Joseph 2026-12-13). `TeamInk.mark` is the fill for a white-ring team whose trim is not its fill, and the ring otherwise (Joseph 2026-12-13). Banner, chip, plate, bug and face-off text colors are byte-identical with and without this change over every pair.
- **P8B22.** For all 64 (away, home) slot pairs through `matchupSlots` and `fieldInk`, the two teams either have different rings, or every part color of one (fill, trim) is at least 2.0:1 from every part color of the other. This holds in typical vision and under protanopia, deuteranopia and tritanopia, with the full method in the existing colorblind test file. The same file checks D12's trim rules for all 8 slots:
  - in all four visions: rule 2 (jersey-color marks on the helmet 2.5:1, red, cobalt and purple; Joseph 2026-12-13), rule 3 (3:1 on `turfStripe`), rule 5 (1.6:1 below `color.line`) and rule 4 (black's trim equals its fill);
  - in typical vision: rule 7 for the light tier (1.2:1, near-neutral trim, HSL saturation 0.25 or less, computed from the hex) (Joseph 2026-12-13).

  A failing pair or slot goes to art-director. The trim moves; a threshold is never lowered to pass (Joseph 2026-12-13).
- **P8B23.** At `markPx` 14 and 23, `bs` 1 to 3, with `markLabels` "all" at every phase:
  - every label comes from `placeNumbers` and none is centered on its own mark;
  - no label's box meets its own figure's drawn box, except a label moved to the side of a big figure, which may overlap that figure's sideways overflow by under 0.5 CSS px;
  - an unnamed label's box is at least `markPx / 2` from every other mark's center (the footprint circle);
  - a named player's label always draws. The test counts the frames where it meets another figure's box and prints the count. It does not fail on it.
  Offense labels sit under their footprints and defense labels above, 2 px off.
- **P8B24.** The pip's center is `(x - figurePx / 2, y)` on every frame where the figure blitted for that player faces E or is down head right, and `(x + figurePx / 2, y)` on every other frame. At 14 px on a phone, facing N, S or W, it equals today's point. For every build, pose and facing at 14 px, the pip's footprint square (`pipPx` on a side, at its center) covers no E or W jut pixel (P8B32's jut column and rows, mirrored for W) and no `h` pixel of the down grid's helmet (Joseph 2026-12-13). Here `figurePx` is the figure's drawn width, `16k / bs` for big (Joseph 2026-12-13).
- **P8B25.** The carrier ring, focus ring, hit ring, standout plate, chips and banner tests pass unchanged. Tap hit-testing tests pass unchanged. A test pins the big figure's corner outline under the carrier and focus ring stroke at 1.22 CSS px or less (D9) (lead 2026-12-13).
- **P8B34.** At figurePx 14 and 16, on every fixture frame after the snap where an upright figure holds the ball, the ball's outlined box lies wholly below that figure's last helmet row (P8B32's helmet window). Before the snap and on down frames the ball's center is the spot. In the first `throwHoldMs` after a release the ball's offset from its path shrinks every frame, monotonically, to zero (lead 2026-12-14). The box check is waived during the first `ballHeldFadeMs` (100 ms) of a hold that begins with an arrival (snap receipt, catch, recovery), since the drop is still fading in (lead 2026-12-14).

Performance:
- **P8B26.** Atlases are baked only on the first frame of a game and on a change of `k`. A recording factory sees no canvas created during the frames of a play after the first. Baking both teams' atlases for all three builds at `k = 3` takes under 15 ms median on the PERF.md machine, and all six are baked before the first snap of a game (Joseph 2026-12-13).
- **P8B27.** `drawField` plus `drawFrame`, measured by PERF.md's kick-trail method (OffscreenCanvas 1280x656, KICKOFF_RETURN, PUNT_RETURNED and COMPLETE, every 16 ms from the snap to the whistle, three passes). Median and p95 must be no more than 0.3 ms above the same run with discs. Under Chromium's 4x CPU throttle, p95 must be under 8 ms (half a 60 fps frame) on COMPLETE. The figures are recorded in docs/PERF.md.

Visual gate (art-director, then Joseph):
- **P8B28.** docs/ASSETS.md has the `mark.player` row (design-amendment.md has the text).
- **P8B29.** Screenshots for review:
  - Sizes: 390x844 at ratio 3, 844x390, a 412x915 Android at 2.625, 1280x720 at ratio 1, and 1440x900 at ratios 1 and 2.
  - Scenes: a goal-line run ending in a pile in an end zone, a dropback pass with a deep throw (one shot at the release, one in flight), a sack, a tackle for loss with the hit ring, a kickoff return, silver against lilac (lilac in its clash kit), red against black, an elite player facing E and facing W, in set, run, engaged and throw, and one down head right (Joseph 2026-12-13), and a line of scrimmage with five big against four big and two slim split wide (Joseph 2026-12-13).
  - Each in normal, grayscale and the three simulations.
  - Pass lines:
    - Someone who hasn't seen the grids names the facing of 8 figures in a 390x844 still and the team of 6 figures in a grayscale still.
    - On the deep pass, the ball is the first small thing the eye finds.
    - The pip doesn't hide the facemask in any facing or pose, or a down figure's helmet (Joseph 2026-12-13).
    - No label covers its own figure, and no unnamed label covers another mark's footprint. A named player's label may sit over another figure in a pile (DESIGN.md Mark label) (lead 2026-12-14).
    - Kit and builds (Joseph 2026-12-13), the read tests in kit-and-builds.md 2b:
      - Phone: someone who hasn't seen the grids sorts 9 figures into big, mid and slim, with all 9 right (Joseph 2026-12-13). The 8-figure facing test passes in each build. Helmet, jersey and pants are named on each build. The ball stays the first small thing found with orange on the field.
      - Ratio-1 desktop: big and slim are told apart every time.
- **P8B30.** No test is weakened or deleted. Tests that asserted a disc or X on the field are rewritten to assert the figure, each citing the P8B criterion it now serves. The PR lists them.

Kit and builds (Joseph 2026-12-13):
- **P8B31.** `buildOf(position)` returns big for OL and DL, slim for WR, CB and S, and mid for every other position, an unknown string and `undefined`. On every fixture each player's blit comes from his build's atlas, and nothing else (rating, role, phase) changes it.
- **P8B32.** For every facing and pose, the big and slim grids have exactly the mid grid's `h` pixels, and every pixel of the mid grid's helmet window, at the same offset from the cell's center (one column right in big's 16-wide grid): the rows from the crown outline to the last `h` row, the columns from the helmet's outline to its other outline, plus, in E, the jut column (c12 in runA, pass, runB and throw; c13 in set and engaged). So the outline, facemask, stripe and jut match in every build (Joseph 2026-12-13).
- **P8B33.** docs/ASSETS.md's `mark.player` row lists the kit and the builds, and art-director has marked the 42 big and slim grids ACCEPT before they merge.

## Chunks

One chunk (Joseph 2026-12-13). The 22 mid grids are accepted and are re-lettered for the kit. The 42 big and slim grids wait on the artist and on art-director ACCEPT (P8B33), so engineer can build against the mid set and the build lookup first. It covers:
- the atlas, the blit, the scale, the poses module, `fieldInk`;
- `TLMark.engaged`, `Timeline.throw` and `Timeline.down`;
- labels, pip, order and no shadow;
- every grid in playerGrids.ts for the three builds, in kit letters, the shared down grid included, with `NOTCHES` and `POSITION_BUILD`;
- `TEAM_TRIM`, `TeamInk.trim` and the clash kit in `fieldInk`.

Done when P8B1 to P8B34 pass, P8B29 last.

## Files likely touched

- New:
  - `packages/app/src/ui/playerGrids.ts` (art data: the mid, big and slim grids in kit letters, `NOTCHES`, the shared `DOWN_GRID`, `POSITION_BUILD`; Joseph 2026-12-13);
  - `packages/app/src/ui/poses.ts` (pure);
  - `packages/app/src/ui/sprites.ts` (`spritePixels`, `figureScale`, the atlas cache with an injected canvas factory, the blit);
  - tests beside them.
- Changed:
  - `field.ts` (the player pass, the label branch, the pip point, no mark shadow);
  - `timeline.ts` (three display fields);
  - `tokens.ts` (`fieldInk`, `TEAM_TRIM`, `TeamInk.trim`; Joseph 2026-12-13);
  - `animator.ts` and `app.ts` (`pixelRatio` in `FrameOpts`, ink from `fieldInk`);
  - `data/ui/motion.json`, `parseMotion` and `PlayersCfg` in templates.ts;
  - docs/ASSETS.md and docs/PERF.md.

  DESIGN.md and docs/DESIGN_HISTORY.md change by the lead's paste of design-amendment.md.

## What I chose not to do

- Eight facings. They are kept as a data path, not as art.
- A carrying pose, and kick, dive, juke, stiff-arm or celebration poses.
- A trim in team data (`team.<id>.trim` in a data file). The trim is a per-slot token in tokens.ts (`TEAM_TRIM`), like `TEAM_END_ZONE`, so it needs no schema change. (Corrected 2026-12-13: this list had called a trim a schema change; it is one only if trims move into team data. Joseph chose the kit on 2026-12-13.) The end zone color still can't serve as the trim: it equals the fill for cobalt and purple.
- Builds from player size: the game has no height or weight, so build comes from position only (Joseph 2026-12-13).
- A helmet that differs by build: it would move the facing cues that passed at 14 px.
- Jersey numbers or letters in the figure: at 14 px they would be gibberish. Numbers stay in the label.
- Any shadow under the figures.
- Bigger figures on DPR 1 desktops through a fractional scale.
- An image-file or Aseprite pipeline. The grids are text, like every other on-field asset.
- A settings toggle.

## Joseph's decisions (2026-12-13)

1. The `players` block in motion.json's schema (`parseMotion`): approved.
2. A disc and X setting for accessibility: not in this build. He'll revisit after a phone playtest.
3. Celebration poses (arms up on a touchdown): later, not in this build.
4. Player names: they stay on the end screen and in the halftime and final top-player lists. Only the Last play card and the standout plate drop them (design-amendment.md item 28). This is outside this build's scope unless the lead folds it in.
5. Home Kit plus Builds, both in this build (Joseph 2026-12-13), after he saw docs/specs/m2-8bit-players-art/compare_dpr3.png. He saw the first tuned trims (kit-and-builds.md part 1) in the final comparison still (compare_final_dpr3.png) on 2026-12-13; cobalt's and purple's were changed after his look, at the grid review the same day, and he hasn't seen those two. He has not seen Big E runA or Slim N set.

## Open (for the review gate, not Joseph)

- Desktop at ratio 1: the figure is 14 px inside an 18 to 23 px footprint (61 to 78%). If it reads small in P8B29, it comes back to art-director, and the answer is not a fractional scale.
- Red against black under protanopia is about 2.2 by hand, the lowest team-against-team figure. Watch it in the gate.
- The four diagonals stay in the research note. They return only through a grid set that passes a facing test at 14 px.
