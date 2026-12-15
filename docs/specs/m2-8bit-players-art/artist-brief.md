# Artist brief: the pixel players, port plus four new grids

Art-director, 2026-12-13. For the artist agent. Rules: DESIGN.md as amended by design-amendment.md (next to this file), Marks, "Player". Build: spec.md (next to this file), "The art".

## What you deliver

One TypeScript module, `playerGrids.ts`, ready for engineer to drop into `packages/app/src/ui/`. While the worktree is mid-commit, write it to the scratchpad or wherever the lead points you, never into the worktree. It holds:

1. **N, E and S, ported unchanged** from docs/research/2026-12-11-player-sprites.md section 9.3, named poses: set (frame 0), runA (1), pass (2), runB (3), engaged1 (5), engaged2 (6). Frame 4 repeats frame 2 and is dropped. Copy the rows character for character. Do not port NE or SE: the build uses four facings, and the diagonals did not read at 14 px.
2. **New: throw** for N, E and S (3 grids).
3. **New: down**, head to the right (1 grid). Head left is its mirror, made in code.
4. **A docs/ASSETS.md row**, using the text in design-amendment.md, with your delivery date filled in.
5. **Review stills** (below).

That is 18 ported grids and 4 new ones. The W facing is E mirrored in code; draw nothing for W.

## The format

```ts
// packages/app/src/ui/playerGrids.ts
// mark.player grids (DESIGN.md Marks, "Player"). Designed in-repo as text; see docs/ASSETS.md.
// Each grid: 14 rows of 14 characters. '.' clear, 'f' team fill, 'o' field ring.
// Facing W is E mirrored; the down grid's head-left form is DOWN_GRID mirrored. Both are made in code.

export type PlayerGrid = readonly string[];
export type Facing = "N" | "E" | "S";
export type Pose = "set" | "runA" | "pass" | "runB" | "engaged1" | "engaged2" | "throw";

export const PLAYER_GRIDS: { readonly [F in Facing]: { readonly [P in Pose]: PlayerGrid } } = {
  N: {
    set: ["..............", /* 13 more rows */],
    runA: [/* ... */],
    pass: [/* ... */],
    runB: [/* ... */],
    engaged1: [/* ... */],
    engaged2: [/* ... */],
    throw: [/* new */],
  },
  E: { /* same keys */ },
  S: { /* same keys */ },
};

/** Lying down, head to the right. */
export const DOWN_GRID: PlayerGrid = [/* new */];
```

No other exports, no logic, and no comments inside the arrays beyond one line per pose saying what it shows. Stand has no grid of its own (it is `pass`).

## Fixed for every grid

- **Cell:** 14 by 14, rows r0 to r13 top to bottom, columns c0 to c13 left to right. The outline sits inside the cell.
- **Palette:** three characters only. `.` is clear. `f` is the team fill. `o` is the field ring (`color.line` on dark-tier teams, `color.outlineDark` on light-tier teams, and white on lilac or azure against silver). You never pick a color: the code fills these slots per team. No fourth character, shading, highlight, dithering, number or letter.
- **Anchor:** the cell's center (between r6 and r7, between c6 and c7) is the player's spot, his torso. The ball (5 by 7 CSS px, long axis vertical) is drawn over it whenever he carries it. At phone size one source pixel is about one CSS px, so the ball covers about c4 to c9, r3 to r10.
- **Helmet:** 8 wide with its outline, a crown of 6 px with clear corners, a shell of 4 rows and a chin seam below, in every standing pose. Its columns move only as the research note's section 9.2 lists: N and S c3 to c10; E c4 to c11 (c5 to c12 in set and engaged).
- **Interior ring pixels:** five jobs only. Chin seam (head against body), arm split (the arm), leg seam (the stride), facemask (S and E), and helmet stripe (N). One more for the down grid: the leg seam between the two legs.
- **Outline rules,** the section 9.1 fault types:
  - no `f` in r0, r13, c0 or c13;
  - no `f` 4-adjacent to a `.`;
  - no clear pixel ringed on three sides except the hand notch under an arm split.

## Throw (N, E, S): the passer's release

**Job:** says "the ball left his hand here". It shows for about 240 ms from the release, facing the target. It must read apart from engaged, at 14 px, by arm count and side.

**What all three share:**
- One arm, his right, raised high beside or behind the helmet.
- The other arm in its normal place.
- The legs in a stride, front foot planted.
- Helmet, facemask or stripe, chin seam and pads exactly as in that facing's `pass`.

**N (back view, throwing up the field).** His right arm is on the screen's right.
- Start from `pass` rows r0 to r6 on c0 to c6, and from `engaged1` rows r0 to r4 on c7 to c13. That gives the right arm up beside the helmet, the hand at r0 c12, and the 2 px ring gap between arm and shell that engaged1 has.
- Legs and lower body from `runB` (his left foot planted, on the screen's left).
- Remove the right arm's swing at r7 to r10, since that arm is now up, and close the right side of the torso with ring.

Check: the figure must not look like `engaged1` with one arm missing. If it does, raise the hand a row (it may sit at r0 only, never off the cell) or bring the right elbow 1 px out to c13's ring.

**S (front view, throwing down the screen, rare).** His right arm is on the screen's left. Mirror the N idea:
- the left-side raised arm, hand at r0 c1, with the 2 px gap to the shell;
- the facemask bar at r3 unchanged;
- legs from S `runA` (his left foot planted, on the screen's right);
- the screen-left arm's swing removed below r6.

**E (profile, facing right).** The near arm is his right, cocked up behind the helmet.
- Hand at r0 or r1 near c2, the arm a 1 px column down to the back pad (E's pads sit at c2 to c4, r4 to r6).
- Keep a 2 px ring gap between the arm and the shell's back edge at c4, so the arm does not fuse into the helmet.
- The forward arm that `pass` has at c9 to c10, r7 to r8 is gone.
- Legs from E `runA` (front leg forward at c9 to c10, toes right).
- The facemask jut at c12, r3 to r4 must stay clear and unchanged.

## Down: the tackled holder, lying, head to the right

**Job:** at the whistle, says "he was brought down here". It shows from the whistle until the next snap, with the ball drawn over his middle and the carrier ring around him. The code mirrors it so he falls away from the tackler.

**View:** the same slight 3/4 top-down as the standing figures. He lies on his front, so you see his back and the back of his helmet.

**Box:** the figure spans c0 to c13 and about r3 to r11. Keep it near the cell's middle rows so the anchor (r6 to r7) is on his torso.

**Parts, right to left:**
- **Helmet:** c8 to c13, about 6 rows with its outline. A crown on the right edge, with clear corners as the standing crown has. Revised 2026-12-13 after the first delivery: no stripe. The shell is solid, because with the ball on, a stripe made the head end look like the seamed foot end.
- **Shoulder pads:** just left of the helmet, the tallest part of the figure, a row above and below the body line. That repeats the standing rule, widest at the shoulders.
- **Torso:** the middle.
- **Legs:** c0 to about c4, two legs one above the other, each two rows thick (revised 2026-12-13: one-row legs read as plug prongs), with a 1 px leg seam (ring) between them that stops one pixel short of the outline at c0, so the feet close.
- **Arms:** one near arm along the body's lower edge, split from the torso by one ring pixel, as the standing arm split is. No arm reaching past the helmet: at 14 px a hand beyond the head reads as a second head.

**The read with the ball on top:**
- The ball hides about c4 to c9, so the two ends must each read alone: the helmet with its stripe on the right, the two legs with their seam on the left.
- Check it with the ball ellipse drawn over it (below).
- It must not read as a standing E figure lying on its side: no facemask jut, no crotch, no feet at the bottom.

## Review stills you produce

Work on a copy of docs/research/prototypes/2026-12-11-player-sprites.html outside the worktree. In the copy only:
1. Load your grids in place of `DRAWN`.
2. Quantize facing to four sectors (N, E, S, W, with W from E mirrored).
3. Add the throw column and a down row to the sprite sheet.
4. Draw the game's ball (a 5 by 7 px ellipse in #7A4A1E with a 1.5 px #F5F7F2 outline) over the anchor of the down figure and of one run figure.

Shoot:
1. The sheet at x4, both tiers (cobalt with a white ring, orange with a dark ring), on both turf stripes and in the orange team's end zone (#B85A1E).
2. The Play scene at 14 px, at DPR 2 and DPR 3, in grayscale too.
3. The four new grids at 14 px beside the N, E and S `pass` and `engaged1`, at DPR 2, with and without the ball on the down figure.
4. Lilac (#B99BE8) with a white ring next to silver (#C3CCD3) with a dark ring, at 14 px, in grayscale.

## Checks before you hand in

1. Every grid passes the outline rules above. List any exception and its job in one sentence each. An exception with no job you can state is a fault.
2. The 18 ported grids are byte-identical to section 9.3's frames 0, 1, 2, 3, 5 and 6 for N, E and S.
3. Facing test at 14 px, DPR 2: someone who has not seen the grids names the facing of each throw grid and says "lying down" for the down grid, with and without the ball. Report what they said.
4. Throw against engaged: from a 14 px still, they tell each facing's throw from its engaged1. Report misses.
5. No grid uses a fourth character, a number or a letter shape.
6. No traced or imported art: you drew these from this brief and section 9.

## How I'll review it

Against DESIGN.md Marks and the intake checklist, at gameplay distance and speed, next to the N, E and S `pass` and `engaged1`, on both stripes, in an end zone, in grayscale and the three simulations. Then again in the build at the spec's P8B29 sizes. You get ACCEPT, REVISE (at most three changes, each naming the rule) or REJECT. A missing ASSETS.md row is a reject.
