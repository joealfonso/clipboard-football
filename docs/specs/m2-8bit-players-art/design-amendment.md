# DESIGN.md amendment: the pixel players

Art-director, 2026-12-13. Ready to paste into DESIGN.md, docs/DESIGN_HISTORY.md and docs/ASSETS.md. Each change gives the exact old text, as in the worktree's DESIGN.md today, and the new text. Where only one sentence changes, only that sentence is quoted, and the rest of the line stays. Build spec: docs/specs/m2-8bit-players.md (spec.md next to this file).

What changes and why, in short: Joseph asked on 2026-12-13 to "improve the players. use 8 bit graphics". That settles the open choice from his 2026-12-11 prototype (base look or skin) for the players, as the base look. The ban on rendered players and on 8-bit looks is lifted for the on-field players only. Everything else stays modern, sleek and flat. The disc and X stay off the field. Principle 5 is rewritten, because on the field shape no longer says the side. Several cues that aren't hue now carry it, and a new field ring exception makes sure the two teams always differ in tone.

---

## DESIGN.md

### 1. Status (line 3): append at the end of the paragraph

New:

> Amended 2026-12-13 (art-director) for the players, from Joseph's request that day ("improve the players. use 8 bit graphics"), which settles the choice he left open on 2026-12-11 after the player sprites prototype (docs/research/2026-12-11-player-sprites.md): on the field every player is a small pixel figure in his team's colors, in place of the disc and X, and the disc and X stay off the field. Changed: The idea, Principles 2 and 5, How depth works (the mark shadow), Elevation, Team colors (the field ring exception), Contrast checks (Field, Colorblind simulation), Field, Marks, Spacing, Layout (the situation line's side glyph), Motion (Play animation), Art slots, Do, Do not, Banned looks, the Asset intake checklist and Still open. Build: docs/specs/m2-8bit-players.md. None of it is built. Joseph has not seen these rules; he saw and settled the figures themselves in the prototype on 2026-12-11. The same day he took the standout plate's name off (Moments), keeping names on the end screen and in the halftime and final top-player lists.

### 2. The idea (line 11): one sentence

Old:

> On the grass the coach's diagram plays out in team colors: discs for the offense, X's for the defense, routes, the ball. Off the grass the same diagram is drawn in chalk white on the dark: on the play cards and beside each team's call.

New:

> On the grass the players are small pixel figures in team colors, standing on the plan like pieces on a board, and the coach's diagram plays out around them in team colors: routes, blocks, the ball's flight. The figures are the one pixel-art thing in the game; everything around them stays flat, smooth and modern. Off the grass the diagram is drawn in chalk white on the dark, discs for the offense and X's for the defense: on the play cards and beside each team's call.

### 3. Principle 2 (line 20): one sentence

Old:

> The diagram (disc, X, route, ball) is the game's handwriting. On the field it is in team colors.

New:

> The diagram (disc, X, route, ball) is the game's handwriting. On the field the players are pixel figures (Marks) and the rest of the diagram (routes, blocks, the ball's path) is in team colors.

### 4. Principle 5 (line 23): whole principle

Old:

> 5. Shape says the side, color says the team. A disc is offense and an X is defense, on every screen, for both teams. Color never says the side on its own.

New:

> 5. Off the field shape says the side; on the field more than hue does. Off the field a disc is offense and an X is defense, on every card, glyph and menu, for both teams. On the field every player is a figure in his team's colors, and these tell the side without hue: where he sets and which way he faces at the set (the offense below the line facing up, its backs to you; the defense above it facing down, its faces to you), his label's side (under offense, above defense), the path he leaves (thick with an arrow or a tick, thin with a dot), and his figure's tone, which differs between the two teams of every matchup in grayscale and the three simulations (Team colors, Contrast checks). Hue is never the only cue.

### 5. How depth works, Mark shadow row (line 40)

Old:

> | Mark shadow (`shadow.mark`) | Under every mark and the ball | Lifts players off the grass so the eye finds them before the paint |

New:

> | Ball shadow (`shadow.mark`) | Under the ball only | Lifts the ball off the grass and the players so the eye finds it first. The pixel players take no shadow (Elevation) |

### 6. Elevation (line 149)

Old:

> Canvas shadows are drawn on the mark's outline pass only, never on labels. If 22 shadowed marks cost frames at 60 fps, cache each mark (team, side, size) as an offscreen sprite; the look must not change.

New:

> Canvas shadows are never drawn on labels or on the pixel players. A soft shadow under hard pixels reads as a smear at 14 px, and a hard offset shadow would tilt the plan view. `shadow.mark` is the ball's. The disc and X, now drawn only off the field, take no shadow.

### 7. Team colors: two changes

(a) Line 182, old:

> On grass, each mark has one light part that carries it at 3:1 or better: the white ring for a dark-tier fill, the fill itself for a light-tier fill. In an end zone the ring carries both tiers. The dark ring of a light-tier mark is its edge against white paint, end zones and other marks.

New:

> On grass, each player has one light part that carries his figure at 3:1 or better: the white ring for a dark-tier fill, the fill itself for a light-tier fill. In an end zone the ring carries both tiers. The dark ring of a light-tier figure is its edge against white paint, end zones and other players.
>
> Field ring exception (`fieldInk`): when both slots of a matchup are light tier (by the matchup rule, only silver against lilac or azure), the slot with the lower fill luminance rings its players, paths, zone edges and tethers in `color.line` instead of `color.outlineDark`. Job: the two teams' figures then differ in ring tone, not only in a 1.45 or 1.61 fill ratio and a hue, so the teams, and with them the sides, read apart in grayscale and every simulation. Text on that team's blocks keeps the slot's outline color.

(b) Line 197, one sentence. Old:

> The marks, paths and end zones of a game use the two slots it returns (`matchupInk`).

New:

> The players, paths and end zones of a game use the two slots it returns (`matchupInk`), with the field ring exception above (`fieldInk`).

### 8. Contrast checks, Field: two bullets replaced, one added

Old (line 236):

> - Marks on grass: white ring 8.34 or better. Light-tier fill 3.42 or better (azure on the light stripe, the lowest; 3.29 under deuteranopia). Fill vs ring 5.06 or better (carried).

New:

> - Players on grass: white ring 8.34 or better. Light-tier fill 3.42 or better (azure on the light stripe, the lowest; 3.29 under deuteranopia). Fill vs ring 5.06 or better (carried), except under the field ring exception, where the white ring against the fill is about 2.18 (lilac) and 2.43 (azure), by hand on 2026-12-13: there the fill (3.42 or better) and the white ring (8.34) both carry the figure on grass, the ring against the fill is an edge, and the facemask and stripe read by their shape.
> - Team against team (by hand on 2026-12-13, not yet in a code test; docs/specs/m2-8bit-players.md P8B22): in every matchup the two teams' figures either ring in opposite tones (`color.line` against `color.outlineDark`) or have fills 2.0:1 or more apart, in typical vision and the three simulations. Lowest: red against black under protanopia, about 2.2. Hue is never what tells the teams apart.

Old (line 237):

> - Marks in an end zone: white ring 4.22 or better, dark ring 3.37 or better (both carried). End zones are flat team color with nothing over them but paint, so these never move.

New:

> - Players in an end zone: white ring 4.22 or better, dark ring 3.37 or better (both carried). End zones are flat team color with nothing over them but paint, so these never move. A cobalt or purple player in his own end zone (slots 2 and 5 paint it in their fill) is carried by his white ring alone: his fill vanishes into it, as the disc's did.

### 9. Colorblind simulation, Result (line 278): one clause

Old:

> both lines carry on their cores alone, and shape (disc or X) carries the side, so a team pair that loses its hue still reads.

New:

> both lines carry on their cores alone, and on the field the two teams' figures differ in ring tone or by 2:1 in fill (Contrast checks, Field, "Team against team"), so a team pair that loses its hue still reads. Off the field, shape (disc or X) carries the side.

### 10. Field (line 351): two sentences

Old:

> On a change of possession the view flips, so the team with the ball is always the discs, always moving up.

New:

> On a change of possession the view flips, so the team with the ball is always the offense, always moving up.

Old:

> Anti-aliased everywhere; 1 px lines snap to half pixels so they stay sharp.

New:

> Anti-aliased everywhere except the pixel players, which are drawn with smoothing off, at a whole-number scale, on whole device pixels (Marks); 1 px lines snap to half pixels so they stay sharp.

### 11. Field, paint order (line 353): one phrase

Old:

> marks (each with its carrier ring and elite pip)

New:

> players (pixel figures, the top of the screen first, each with its carrier ring and elite pip)

### 12. Marks (lines 384 to 387): the intro and the O and X bullets

Old:

> Shape is the side cue: a disc is offense, an X is defense, on every screen, for both teams. Color is the team cue. Mark size `markPx` is 1.4 yards, never under 14 px. The drawn footprint, ring included, is `markPx` across.
>
> - O (`mark.offense`): a filled disc. Fill: team fill. Ring: 1.5 px in the team's ring color (white for dark tier, `color.outlineDark` for light tier), stroked on a circle of radius `markPx / 2 - 0.75`, so its outer edge sits at `markPx / 2`. `shadow.mark` on the disc.
> - X (`mark.defense`): two crossed strokes corner to corner (half-diagonal `(markPx / 2 - 1) * 0.707 * 1.2`), round caps. Drawn twice: first 6 px in the ring color, then 3.5 px in the team fill. `shadow.mark` on the first pass only.

New:

> On the field every player is a pixel figure (`mark.player`) in his team's colors, with nothing under it. Off the field the disc is offense and the X is defense (`mark.offense`, `mark.defense`): play cards, the side glyph, the matchup meter, the main menu's diagram. How the side reads without hue: Principle 5. Mark size `markPx` is 1.4 yards, never under 14 px. It is each player's footprint for spacing, labels, the rings, the plate and taps, whatever size his figure is drawn.
>
> - Player (`mark.player`): a figure from the grids in `packages/app/src/ui/playerGrids.ts`, in a slight 3/4 top-down view: a head on a body on legs, upright on screen, never rotated, standing on its spot like a piece on a board. The field never implies a tilt: no perspective, no offset shadow. The cell's center is the player's spot (his torso).
>   - Grid: 14 by 14 source pixels, the outline inside the cell. Three colors only: clear, the team fill, the team's field ring (white for dark tier, `color.outlineDark` for light tier, and the field ring exception in Team colors). Inside a figure, ring pixels have five jobs only: the chin seam, the arm splits, the leg seam, the facemask and the back-view helmet stripe. No shading, highlight, dithering, gradient, anti-aliasing, number or letter.
>   - Size: the largest whole scale k at which the figure's 14k device pixels are at most `markPx` plus 2 CSS px (`14k <= (markPx + 2) * bs`, `bs` the canvas's device pixels per CSS px), never under 1. On phones it is one mark, about 14 px (16 px at a 2.625 ratio); on a ratio-1 desktop it is 14 px inside an 18 to 23 px footprint. Never a fractional scale. Joseph set the size at one mark on 2026-12-11 (1.5x and 2x rejected).
>   - Crisp: drawn with image smoothing off, its cell's center on the device pixel nearest the player's spot, from an atlas baked once per team and scale. Never recolored, scaled or smoothed in a frame.
>   - Facing: four. Up (back view: a plain shell with a 2 px ring stripe down from the crown), down (front view: a 4 px ring facemask bar across the helmet), right (side profile, the facemask jutting 1 px past the shell) and left (the right mirrored). No diagonals: at 14 px they did not read (Joseph, 2026-12-11).
>   - Poses: stand, set (a two-point crouch), run (contact, pass, contact, pass), engaged (two), throw, down (lying, head left or right). Nothing else: no carrying pose (the ball on the torso says it), and no kick, dive, juke or celebration. When each shows: Motion, Play animation.
> - O (`mark.offense`), off the field only: a filled disc. Fill: team fill, or the place's diagram color. Ring: 1.5 px in the team's ring color (white for dark tier, `color.outlineDark` for light tier), stroked on a circle of radius `r - 0.75` for a glyph of radius `r`. No shadow.
> - X (`mark.defense`), off the field only: two crossed strokes corner to corner (half-diagonal `(r - 1) * 0.707 * 1.2`), round caps. Drawn twice: first 6 px in the ring color, then 3.5 px in the team fill. No shadow.

### 13. Marks, Ball (line 388): one sentence

Old:

> No laces. Always on top of marks and labels.

New:

> No laces. Always on top of players and labels. When carried it sits on the carrier's torso; there is no carrying pose.

### 14. Marks, Mark label (line 389): one sentence

Old:

> Under an O, above an X, 2 px off the mark.

New:

> Under an offense player, above a defense player, 2 px off the footprint (on the field), or under an O and above an X (off it). Never over a figure, at any `markPx`.

### 15. Marks, Elite pip (line 390): one sentence

Old:

> Center on the mark's right edge on its center line, `(x + markPx / 2, y)`, for the disc and the X.

New:

> Center on the figure's right edge on the footprint's center line, `(x + figurePx / 2, y)`, `figurePx` the figure's drawn size in CSS px (on phones, `markPx`). At 14 px it covers the right arm and pad, never the facemask.

### 16. Marks, Ball-carrier ring (line 391): one phrase

Old:

> 2 px `color.line` ring, 6 px outside the mark, with `glow.carrier`.

New:

> 2 px `color.line` ring, 6 px outside the footprint (radius `markPx / 2 + 6`), with `glow.carrier`. A down figure sits inside it.

### 17. Marks, Side glyph (line 401): one sentence

Old:

> - Side glyph (`hud.sideGlyph`): a mark drawn off the field, exactly as on it (fill, ring, no shadow, no label, no pip), in a team's colors.

New:

> - Side glyph (`hud.sideGlyph`): the disc (offense) or X (defense), drawn off the field in a team's fill and ring (no shadow, no label, no pip).

### 18. Spacing (line 405): one sentence

Old:

> Marks never overlap at the snap, rings included.

New:

> Players' footprints never overlap at the snap, rings included. A figure may run 1 px past its footprint on each side (Marks, Size); the 4 px gap below absorbs it.

### 19. Layout, Calling screen, situation line's side glyph (line 458)

Old:

> - Side glyph: your mark for this play, 24 px, in your team's colors: a disc when your unit is drawn as discs on the board, an X when it is drawn as X's. Then 12 px.

New:

> - Side glyph: your side for this play, 24 px, in your team's colors: a disc when your unit is on offense, an X when it is on defense. Then 12 px.

### 20. Motion, Play animation: one bullet changed, one added after it (line 804)

Old:

> - During the play, marks move along straight segments with easing only at start and stop. No squash, no bounce, no camera shake.

New:

> - During the play, players move along straight segments with easing only at start and stop. No squash, no bounce, no camera shake.
> - Player poses (`mark.player`): every facing and pose comes from the timeline's keys and the engine's named facts, never from the clock, and is a pure function of the play and its time, so a replay or a scrub draws the same figure at the same moment. A pose changes in one frame: no tween, no bob.
>   - Facing: before he first moves, toward the line of scrimmage (the offense up, the defense down). Moving at `players.minSpeedYps` or more, his drawn heading in four sectors, turning only once it is `players.hysteresisDeg` past a sector's edge. Slower, he keeps his facing. Engaged, toward his partner (with none, his side's forward). Backpedaling (within `players.backpedalDeg` of straight back and slower than `players.backpedalMaxYps`), his side's forward. Throwing, toward where the ball goes. After the whistle, the tackler and the sacker the engine named face the player they brought down.
>   - Pose: stand when still. Set from the set to the snap. Run while moving: the step from the distance he has covered (`players.strideYards` a step, reversed on a backpedal), so a still player never steps, nothing cycles on its own, and 1x and 2x show the same step at the same spot. Engaged inside the timeline's engaged window, the second frame only while the engine moves the pair. Throw for `players.throwHoldMs` from the passer's release. Down from the whistle, for the player holding the ball when the engine named his tackler or sacker and the play ended neither out of bounds nor in a touchdown, falling away from the man who brought him down. Values in `data/ui/motion.json` under `players`.

### 21. Motion, Play animation, Reduced motion (line 816)

Old:

> - Reduced motion: skip to the final frame with paths drawn; moments appear in their end state with no motion and add no hold.

New:

> - Reduced motion: skip to the final frame with paths drawn and the players in their final poses; moments appear in their end state with no motion and add no hold.

### 22. Art slots (line 887)

Old:

> - `mark.offense`, `mark.defense`, `mark.number`, `mark.label`, `mark.ballCarrier`, `mark.elitePip`, `ball`

New:

> - `mark.player` (the pixel figures on the field, since 2026-12-13), `mark.offense`, `mark.defense` (the disc and X, off the field only since 2026-12-13), `mark.number`, `mark.label`, `mark.ballCarrier`, `mark.elitePip`, `ball`

### 23. Do (lines 905 and 906)

Old:

> - Keep the disc for offense and the X for defense everywhere, including menus, cards and glyphs.
> - Give every mark on grass a light part at 3:1 or better: a white ring on a dark fill, the fill itself on a light one. Put every small on-field word on a tag.

New:

> - Keep the disc for offense and the X for defense everywhere off the field: menus, cards and glyphs. On the field, draw every player as his pixel figure.
> - Give every player and mark on grass a light part at 3:1 or better: a white ring on a dark fill, the fill itself on a light one. Put every small on-field word on a tag.

### 24. Do not (line 924), and one added after it

Old:

> - Do not use color alone to carry meaning. Team color is never the side cue; gold is never the only selection cue.

New:

> - Do not use color alone to carry meaning. Hue is never the only side cue (Principle 5); gold is never the only selection cue.
> - Do not let pixel art leave the players. No pixel icons, fonts, borders, buttons or effects anywhere else, and nothing on the field drawn to match them.

### 25. Banned looks (lines 946 and 954)

Old:

> - Retro and 8-bit tells: pixel fonts, monospace headings, boxed keycap chips in front of menu rows, hard 1 px black or cream borders around selected items, solid inverted slabs as the selection, hollow hard-edged marks with butt caps.

New:

> - Retro and 8-bit tells anywhere but the players: pixel fonts, pixel icons or pixel UI, monospace headings, boxed keycap chips in front of menu rows, hard 1 px black or cream borders around selected items, solid inverted slabs as the selection, hollow hard-edged marks with butt caps, scanlines, CRT curves. The on-field pixel players (Marks) are the one place pixels are allowed.

Old:

> - Rendered players or helmets in place of X's and O's in the base game.

New:

> - A player on the field drawn any way but his pixel figure: rendered, vector, 3D, painted or photo figures, a figure on a disc or X, a disc or X on the field. In a figure: a fractional or smoothed scale, rotation, a shadow, shading or highlight pixels, dithering, more than three colors, a number or letter, a diagonal facing, a pose the engine's data didn't trigger.

### 26. Asset intake checklist, item 3 (line 962)

Old:

> 3. It reads at gameplay distance and speed, next to the reference disc and X, on both turf stripes and in an end zone, in grayscale and the three simulations.

New:

> 3. It reads at gameplay distance and speed, next to the reference figures on the field (stand, run and engaged, facing up, right and down) or the reference disc and X off it, on both turf stripes and in an end zone, in grayscale and the three simulations.

### 27. Still open: add

Under "Joseph:", add:

> - The pixel players as built (docs/specs/m2-8bit-players.md, P8B29): screenshots at 390x844, 844x390, a 412x915 Android at a 2.625 ratio, 1280x720 and 1440x900, of a goal-line pile, a deep pass at the release and in flight, a sack, a tackle for loss, a kickoff return, silver against lilac and red against black, in normal, grayscale and the three simulations. Decided by Joseph on 2026-12-13, not open: no disc and X setting in this build (he revisits after a phone playtest), and celebration poses come later.

Under "Code checks:", add:

> - Team against team (Contrast checks, Field): by hand on 2026-12-13; the spec's P8B22 puts it in a code test with the full method. Watch red against black under protanopia (about 2.2). If any allowed pair falls under 2.0:1 with matching rings, it comes back to art-director.
> - The pixel players on a ratio-1 desktop: the figure is 14 px inside an 18 to 23 px footprint (61 to 78%). If it reads small at the gate, it comes back to art-director; the answer is not a fractional scale.
> - The four diagonal facings: not used. They return only through a grid set that passes a facing test at 14 px (research note section 9.5, item 4).

### 28. Player names off the standout plate and the Last play card (Joseph, 2026-12-13)

Why: Joseph's answer to the lead the same day: "Names stay on the end screen and the halftime and final top-player lists. Only the Last play card and the standout plate drop them." This is not part of the pixel players build. It is here because his answer came with theirs, and DESIGN.md must not keep a name on the plate that he has dropped.

(a) Moments table, Standout plate row (line 847), three changes.

Old:

> A name super: a team block

New:

> A number super: a team block

Old:

> with "#22 D. OKAFOR" in display 700 22 px caps in the outline color,

New:

> with the jersey number, "#22", in display 700 22 px caps in the outline color (no name: Joseph, 2026-12-13),

Old:

> ; the name wraps after the number past 60% of the column, never cut.

New:

> .

(b) Typography, field table (line 347). Old:

> | `moment.standout` | display (name line); ui (strip) |

New:

> | `moment.standout` | display (number line); ui (strip) |

(c) The Last play card. DESIGN.md doesn't fix the words of a player reference there, so no rule text changes. The team chip rule (line 621) holds as written: a reference still sits on its team's block. The form a reference takes without the name comes from the spec that builds the change; I have not invented one. Names stay on the end screen and in the halftime and final top-player lists (Halftime and end of game).

---

## docs/DESIGN_HISTORY.md

Paste above the 2026-12-13 in-game fun entry (newest first). In the "Revisions so far" line, append: "the pixel players, 2026-12-13".

> ## 2026-12-13, Joseph: "improve the players. use 8 bit graphics"
>
> Source: Joseph, 2026-12-13, verbatim: "improve the players. use 8 bit graphics". On 2026-12-11 he had tried the player sprites prototype (docs/research/prototypes/2026-12-11-player-sprites.html) and kept two directions: the heading notch on the disc and X, and 8-bit players alone with no disc or X under them. He settled the figures at 1x (one mark, 1.5x and 2x rejected) in a slight 3/4 view, had their quality improved (research note sections 8 and 9), and found that up, down and side facings read at phone size and the four diagonals didn't. The lead took the new message as making the 8-bit players the in-game base look, not a settings skin, with the rest of the UI staying modern, sleek and flat.
>
> ## 2026-12-13, art-director: the pixel players
>
> Source: the message above, the research note, and the lead's brief. Build: docs/specs/m2-8bit-players.md. Joseph has not seen these rules.
>
> ### The rulings and why
>
> - **The ban is lifted for the on-field players only.** "Retro and 8-bit tells" and "Rendered players or helmets in place of X's and O's in the base game" were Joseph's 2026-11 "modern, sleek, not retro" call in rule form. His 2026-12-13 message reverses it for the players and nothing else. So the retro tells stay banned everywhere but the figures, a new Do not keeps pixel art from spreading, and the new banned look names every way a figure could drift (fractional scale, smoothing, rotation, shadow, shading, extra colors, text, diagonals, invented poses).
> - **Principle 5 rewritten.** With no disc or X, shape can't say the side on the field. Hue alone isn't allowed to (Do not). So the side is carried by where a player sets and faces at the set (backs against faces at the line), his label's side, his path's style, and his figure's tone. Off the field the disc and X keep their job, because play cards, the side glyph and the matchup meter are diagrams.
> - **The field ring exception.** Without shape, the weakest matchups were the two light-tier pairs that both ring dark: silver against lilac (1.45) and silver against azure (1.61). Giving the darker fill a white ring makes the two teams' figures opposite in edge tone. By hand, every matchup then either rings in opposite tones or keeps its fills 2.0:1 apart in every simulation (lowest red against black under protanopia, about 2.2). Text on team blocks is unaffected, so no text contrast moves. Cost: the white facemask on lilac or azure is about 2.2 to 2.4 against the fill, and reads by its shape.
> - **Four facings, not eight.** The diagonals didn't read at 14 px even after the 2026-12-11 quality pass. A facing that reads wrong is worse than a coarser one that reads right, and most movement runs up and down the field.
> - **No shadow on the figures.** A soft blur under hard pixels smears at 14 px, and a hard offset shadow would tilt the plan view. The ball keeps `shadow.mark`.
> - **Size by whole-number scale, up to 1 px past the footprint.** Fractional nearest-neighbor scaling shimmers. Allowing 1 CSS px of overflow on each side lets a 2.625-ratio Android show a 16 px figure instead of 10.7 px, nearer Joseph's "one mark".
> - **Labels never on a figure.** The old inside-the-mark label at 20 px and up would cover a figure entirely.
> - **The pip moves to the figure's edge.** On phones it is the same point. On desktop, where the figure is smaller than the footprint, it would otherwise float beside the figure.
> - **Poses only from data.** Stand, set, run (by distance), engaged (by the timeline's window), throw (by the engine's passer and the ball's release) and down (by a named tackler or sacker, not out of bounds, not a touchdown). No carrying pose, since the ball covers the torso. No celebration, since it is not an engine fact; Joseph, 2026-12-13: celebration poses come later, not in this build.
> - **Joseph's answers, 2026-12-13.** The `players` block in `data/ui/motion.json`'s schema: approved. A disc and X setting: not in this build; he revisits after a phone playtest. Celebration poses: later. Player names: they stay on the end screen and in the halftime and final top-player lists; only the Last play card and the standout plate drop them (item 28 of this amendment).
> - **The artist's grids, reviewed the same day.** The 18 ported grids and the three throws: ACCEPT. The down grid: REVISE. Its one-pixel legs with a seam run out to the outline, and a helmet stripe that mirrors the leg seam, read as a plug at 14 px with the ball over the middle. So the down grid has two-row legs, a closed foot end and a solid shell, with no stripe. That revises the 2026-12-13 brief, which asked for the stripe. The artist revised it the same day, and I accepted the revision. With the ball on it, it reads as a man down. The down pose only ever shows with the ball, because without it the figure reads as a capsule (spec P8B17).
>
> ### Replaced in DESIGN.md, word for word
>
> - The idea: "On the grass the coach's diagram plays out in team colors: discs for the offense, X's for the defense, routes, the ball. Off the grass the same diagram is drawn in chalk white on the dark: on the play cards and beside each team's call."
> - Principle 2: "The diagram (disc, X, route, ball) is the game's handwriting. On the field it is in team colors."
> - Principle 5: "5. Shape says the side, color says the team. A disc is offense and an X is defense, on every screen, for both teams. Color never says the side on its own."
> - How depth works: "| Mark shadow (`shadow.mark`) | Under every mark and the ball | Lifts players off the grass so the eye finds them before the paint |"
> - Elevation: "Canvas shadows are drawn on the mark's outline pass only, never on labels. If 22 shadowed marks cost frames at 60 fps, cache each mark (team, side, size) as an offscreen sprite; the look must not change."
> - Team colors: "On grass, each mark has one light part that carries it at 3:1 or better: the white ring for a dark-tier fill, the fill itself for a light-tier fill. In an end zone the ring carries both tiers. The dark ring of a light-tier mark is its edge against white paint, end zones and other marks." and "The marks, paths and end zones of a game use the two slots it returns (`matchupInk`)."
> - Contrast checks, Field: "- Marks on grass: white ring 8.34 or better. Light-tier fill 3.42 or better (azure on the light stripe, the lowest; 3.29 under deuteranopia). Fill vs ring 5.06 or better (carried)." and "- Marks in an end zone: white ring 4.22 or better, dark ring 3.37 or better (both carried). End zones are flat team color with nothing over them but paint, so these never move."
> - Colorblind simulation, Result: "both lines carry on their cores alone, and shape (disc or X) carries the side, so a team pair that loses its hue still reads."
> - Field: "On a change of possession the view flips, so the team with the ball is always the discs, always moving up." and "Anti-aliased everywhere; 1 px lines snap to half pixels so they stay sharp." and, in the paint order, "marks (each with its carrier ring and elite pip)".
> - Marks: "Shape is the side cue: a disc is offense, an X is defense, on every screen, for both teams. Color is the team cue. Mark size `markPx` is 1.4 yards, never under 14 px. The drawn footprint, ring included, is `markPx` across." and "- O (`mark.offense`): a filled disc. Fill: team fill. Ring: 1.5 px in the team's ring color (white for dark tier, `color.outlineDark` for light tier), stroked on a circle of radius `markPx / 2 - 0.75`, so its outer edge sits at `markPx / 2`. `shadow.mark` on the disc." and "- X (`mark.defense`): two crossed strokes corner to corner (half-diagonal `(markPx / 2 - 1) * 0.707 * 1.2`), round caps. Drawn twice: first 6 px in the ring color, then 3.5 px in the team fill. `shadow.mark` on the first pass only."
> - Marks, Ball: "No laces. Always on top of marks and labels."
> - Marks, Mark label: "Under an O, above an X, 2 px off the mark."
> - Marks, Elite pip: "Center on the mark's right edge on its center line, `(x + markPx / 2, y)`, for the disc and the X."
> - Marks, Ball-carrier ring: "2 px `color.line` ring, 6 px outside the mark, with `glow.carrier`."
> - Marks, Side glyph: "- Side glyph (`hud.sideGlyph`): a mark drawn off the field, exactly as on it (fill, ring, no shadow, no label, no pip), in a team's colors."
> - Spacing: "Marks never overlap at the snap, rings included."
> - Layout, situation line: "- Side glyph: your mark for this play, 24 px, in your team's colors: a disc when your unit is drawn as discs on the board, an X when it is drawn as X's. Then 12 px."
> - Motion, Play animation: "- During the play, marks move along straight segments with easing only at start and stop. No squash, no bounce, no camera shake." and "- Reduced motion: skip to the final frame with paths drawn; moments appear in their end state with no motion and add no hold."
> - Art slots: "- `mark.offense`, `mark.defense`, `mark.number`, `mark.label`, `mark.ballCarrier`, `mark.elitePip`, `ball`"
> - Do: "- Keep the disc for offense and the X for defense everywhere, including menus, cards and glyphs." and "- Give every mark on grass a light part at 3:1 or better: a white ring on a dark fill, the fill itself on a light one. Put every small on-field word on a tag."
> - Do not: "- Do not use color alone to carry meaning. Team color is never the side cue; gold is never the only selection cue."
> - Banned looks: "- Retro and 8-bit tells: pixel fonts, monospace headings, boxed keycap chips in front of menu rows, hard 1 px black or cream borders around selected items, solid inverted slabs as the selection, hollow hard-edged marks with butt caps." and "- Rendered players or helmets in place of X's and O's in the base game."
> - Asset intake checklist: "3. It reads at gameplay distance and speed, next to the reference disc and X, on both turf stripes and in an end zone, in grayscale and the three simulations."
>
> - Moments, Standout plate row (item 28): "A name super: a team block", "with "#22 D. OKAFOR" in display 700 22 px caps in the outline color," and "; the name wraps after the number past 60% of the column, never cut." Typography, field table: "| `moment.standout` | display (name line); ui (strip) |".
>
> Added: the status line's sentence, the field ring exception, the Team against team contrast line, the end zone note for cobalt and purple, the Player bullet in Marks, the Player poses bullet in Motion, the Do not on pixel art, and three Still open items.

---

## docs/ASSETS.md

Add to the table at the top:

> | `mark.player` | Designed in-repo (DESIGN.md Marks; docs/specs/m2-8bit-players.md): 14 by 14 index grids as string rows in `packages/app/src/ui/playerGrids.ts`, three colors (clear, team fill, field ring), facing up, right and down drawn and left mirrored, baked per team and scale into an offscreen atlas at load. Drawn from the art-director's briefs in docs/research/2026-12-11-player-sprites.md sections 8 and 9 and the throw and down brief of 2026-12-13, not traced from any game or pack. No image file. | n/a (code and designed values, no third-party source) | Claude Code: the artist and art-director agents wrote the grids as text (stand, set, run and engaged in section 9.3, 2026-12-11; throw for N, E and S and the lying down grid, 2026-12-13; the down grid revised, 2026-12-13); no image model, no generated image | 2026-12-13 | Replaces the disc and X on the field. Diagonal grids (NE, SE) in the research note are not shipped. Grids reviewed 2026-12-13: all 22 ACCEPT, the down grid after one revision. Waits on art-director ACCEPT of the build (intake checklist 8) after the spec's P8B29 screenshots. |
