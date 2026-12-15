# Status

Last updated 2026-12-14. Read this first in every session. Update it before ending a session where work happened: what's done, what's in progress, what's next, open questions.

Details live elsewhere: docs/ROADMAP.md for where every feature sits, docs/DECISIONS.md for every ruling, the PRs for what is in flight.

## Branches

The default branch is `m1/full-game`. Work lands in `m2/playable` first. On 2026-12-13 `m2/playable` was merged into `m1/full-game` again, bringing PRs 6, 9, 10, 12, 13, 14, 15, 16 and 17.

`m2/playable` carried an older STATUS.md (2026-12-09) from phone layout chunk 5. That merge kept this file and moved the older one's phone items into Next and Open questions below. `m2/playable` still has the older copy until `m1/full-game` is merged back into it.

## Done

- M1 steps 1 to 5: data pipelines, the play caller, the rules machine, the play engine, the full-game loop with its headless CLI, and the 10,000-game calibration. The calibration gate is not yet passed (docs/GAME_REPORT.md).
- M2 playable app (`packages/app`): Vite, Canvas 2D, the sim in a Web Worker, saves in IndexedDB.
- M2 play scrubber: merged into `m2/playable` (PR 4).
- M4 franchise core, headless (league, draft, season, playoffs, trades, save and worker API): merged into `m2/playable` (PR 2).
- Merged into `m1/full-game`: [PR 1](https://github.com/joealfonso/clipboard-football/pull/1) (`m2/playable` as of 2026-12-11), [PR 5](https://github.com/joealfonso/clipboard-football/pull/5) (sideline run), [PR 7](https://github.com/joealfonso/clipboard-football/pull/7) (ring fix), PRs 8, 11 and 22 (this file), [PR 21](https://github.com/joealfonso/clipboard-football/pull/21) (player figures exploration).
- Merged into `m2/playable` on 2026-12-12 and 13, each after its CI passed:
  - [PR 17](https://github.com/joealfonso/clipboard-football/pull/17): R-C8 stalker fix, with Joseph's approved re-records (TM-C12, TM-C19 and SR10).
  - [PR 12](https://github.com/joealfonso/clipboard-football/pull/12): plain-http load fix.
  - [PR 10](https://github.com/joealfonso/clipboard-football/pull/10): data hashes in a fixed key order.
  - [PR 6](https://github.com/joealfonso/clipboard-football/pull/6): M4 franchise screens.
  - [PR 9](https://github.com/joealfonso/clipboard-football/pull/9): M4 AI draft tuning.
  - [PR 14](https://github.com/joealfonso/clipboard-football/pull/14): phone layout, chunks 1 to 5.
  - [PR 15](https://github.com/joealfonso/clipboard-football/pull/15): phone polish spec and its two research notes (docs only).
  - [PR 16](https://github.com/joealfonso/clipboard-football/pull/16) (2026-12-13): the result tag and replay row spec, docs/specs/m2-result-label-and-replay.md. An earlier version of this file said its build had already landed with PR 14; it hadn't. The short result tag was built in the in-game fun pass (C5, `packages/app/src/ui/resulttag.ts`).
  - [PR 13](https://github.com/joealfonso/clipboard-football/pull/13): phone fit and scale (chunk 8, screens under the size floors play scaled). Retargeted from `m2/fix-http-digest` to `m2/playable` after PR 12 merged.
  - [PR 29](https://github.com/joealfonso/clipboard-football/pull/29) (2026-12-13): clipboard main menu. An upright brown clipboard with a spring clip that snaps shut on first show, paper on the board with an under-sheet, and one column (wordmark, tagline, the looping marker play, the five rows); turned with the clip on the left on sideways phones and desktop windows under 760 px tall. The sheet's layout depends only on window, text size and fonts. Also fixed the scrollbar on hovering an inactive row: `.status` reserved 1.4em but inherited line-height 1.45. Spec docs/specs/m2-clipboard-menu.md; direction in DESIGN.md "Main menu (menu mode)".
- How the phone work and the franchise screens were joined (merge commits on PRs 14 and 13, details in their messages): the phone's row handlers carry the franchise steps; the franchise status wording moved into the phone's status parts; face-off names are fitted by the phone fitter on phones and by `fitFaceoffNames` on desktop; the franchise `:hover` outline sits under `@media (hover: hover)`; chunk 8's page scale now covers the franchise window reads, rect reads, bracket connectors and `vw`/`vh` sizes. One test line changed: phone-fit.spec's splash call-shape check accepts the page scale followed by chunk 5's portrait argument.
- CI: tracked-failure lists (test/known-failures.json and test/known-failures.heavy.json), with heavy tests in 4 shards.

## In progress

- [PR 28](https://github.com/joealfonso/clipboard-football/pull/28): motion playtest fixes (branch `ace/game-playtest-behavior-d31e50`, 2026-12-11 to 2026-12-12), merged into `m2/playable` on 2026-12-14 as f96367f, with the SR10 platform pin still on. Joseph asked for a playtest of odd player behavior. The audit is scripts/game/motion-audit.ts and the spec docs/specs/m2-motion-playtest-fixes.md. Eleven rulings are in docs/DECISIONS.md, "Motion playtest fixes". Over 30 games (5,370 plays), before to after:
  - pile-up plays 142 to 15;
  - stacked pairs of 2 s or more 503 to 33;
  - carriers dead straight for 25 yd 111 to 71;
  - jumps 130 to 64;
  - speed over 2x top 1063 to 220;
  - kneel and spike lineman flags 1180 to 0;
  - interceptor freezes 7 to 0.
  References re-recorded with Joseph's approval (ruling 9). Seventeen PF checks the build can't meet are on the tracked lists with their reasons (ruling 11). On 2026-12-12 `m2/playable` was merged into the branch (Joseph's approval); its keys now sit in motion.json version 9, and the references were re-captured on the merged code (ruling 9). Next: push and open the PR into `m2/playable`.
- [PR 23](https://github.com/joealfonso/clipboard-football/pull/23): live play sim spike, milestones 1 and 2, into `m1/full-game`.
- [PR 24](https://github.com/joealfonso/clipboard-football/pull/24): spec for the QB in the AI draft and the draft gate, into `m2/playable`.
- The local `m2-phone-polish` worktree still holds uncommitted edits (the phone polish build, P1 tests and re-recorded references). They were never committed, so they are not in PR 15.
- M3 (recommendations, bigger playbook, drawn routes, visual pass), started early on Joseph's request of 2026-11-23. See docs/ROADMAP.md, "Request of 2026-11-23".
- 8-bit player figures (branch `ace/8bit-players-920733`, PR 34 into `m2/playable`, 2026-12-14): the disc and X leave the field; every player is an 8-bit figure, about 14 px on a phone, in a slight 3/4 view, facing from engine data only (N, E, S drawn, W mirrored). Joseph's picks 2026-12-13: Home Kit plus Builds, then the bold pass (light helmet with a jersey-color stripe and bar for red, cobalt and purple; big linemen 16 wide, mid 14, slim 14 with a 10-wide body). Joseph 2026-12-14: jersey-color pants on red, cobalt and purple (`PANTS_FOLLOW_MARK` stays on). Poses (stand, set, run, backpedal, engaged, throw, down) are display only and read a sway-free path (`TLMark.poseKeys`), so idle sway never drives a pose. A held ball sits below the helmet. Spec docs/specs/m2-8bit-players.md (P8B1 to P8B34), art and rulings in docs/specs/m2-8bit-players-art/. Code review and test-writer clean; full suite shows only the known failures.
- Player figures exploration (2026-12-11, PR 21): Joseph asked for player figures that animate and show facing, 8-bit to start. Research note docs/research/2026-12-11-player-sprites.md (art-director; sections 8 and 9 are the 8-bit redraw brief and pixel pass). Throwaway prototype docs/research/prototypes/2026-12-11-player-sprites.html, also a private artifact: https://claude.ai/artifact/4AGvBXakk4hdfFNtXvt5GJ. Joseph keeps two directions: the heading notch (disc and X with a white facing notch) and 8-bit players alone, no disc or X, slight 3/4 view, 1x size (about 14 px on a phone). Up, down and side facings read at phone size; the four diagonals don't yet. Paused at Joseph's word ("Good for now"); next options are another diagonal pass or 4-direction art. Dropped: vector figures, 8-bit on a disc or X, 1.5x and 2x sizes. Not in DESIGN.md, a spec, docs/ASSETS.md or the game.

- In-game fun pass (2026-12-13 and 14, branch ace/in-game-fun, PR into `m2/playable`, to merge when CI is green on Joseph's word). Spec docs/specs/m2-in-game-fun.md (FUN1 to FUN39). C1 standout plate ("STANDOUT" over the best rating, no name or number; a tap opens the player card), C2 "3RD DOWN STOP" chip in the defense's color, C3 stakes line on every score banner, C4 hit ring on sacks, strips and TFLs, C5 the Last play card shows only a short result with no names (Joseph: "everything is fake so names don't matter"); Details, the phone sheet and the game log keep names. Sound is its own later pass. Joseph picks what comes next after he plays this chunk. Not yet checked by Joseph in a browser or on a phone.
- 8-bit players as the base look ([PR 34](https://github.com/joealfonso/FootballGame/pull/34), branch ace/8bit-players-920733, its own session): four facings, Home Kit (helmet and jersey-color pants) plus Builds by position, the bold kit. Allows a `players` block in motion.json (Joseph approved the schema change). After the fun pass merges, it merges `m2/playable` and checks the hit ring and plate with the figures. Celebrations later; no disc/X setting.
- Leftover worktree from PR 30 (ace/status-pr29-merged) can be removed.

## Next

- 8-bit figures: Joseph's phone look (name the facing of 8 figures, the team of 6 in grayscale, sort 9 by build; the ball is the first small thing found on a deep pass; the hands at the set on red, cobalt and purple, now fill on fill). When `ace/in-game-fun` lands in `m2/playable`, merge it into the 8-bit branch and check the hit ring and the standout plate against the figures. The elite pip is designed but not built; gate its pass line when it is.
- Decide on PRs 23 and 24.
- Clipboard menu: art-director screenshot review (CL46) and Joseph's playtest on a real phone (CL47).
- Phone layout, carried from the older STATUS.md (2026-12-09):
  - Chunk 6 (franchise and team select) and chunk 7 (install as an app; needs the app.icon art).
  - Replay mode on desktop windows with no board (the chunk 4 follow-up). It needs a way in without the R key.
  - Pregame is styled for phones but no code opens it yet; art-director reviews its screenshots before Joseph sees it.
  - On the pregame and face-off bands, the side label and You tag may wrap at 200% text so nothing meets the VS disc (engineer's addition, not yet ruled by art-director).
  - The phone gate: Joseph plays a full game on his Android phone in Chrome (PH33, PH34).
- Playtest the phone layout with the franchise screens together on a real phone; until now they were built apart.
- Pass the M1 calibration gate.
- Finish the M4 screens' playtest, then M3 in the build order in docs/ROADMAP.md.

## Open questions for Joseph

- SR10 platform pin (branch `ace/sr10-js-atan2`, 2026-12-14): a pure-JS atan2 at pursue()'s one call (packages/app/src/ui/atan2.ts) makes seed 73 play 164 draw the same on arm64 and x64 and moves no other play. The pin stays until Joseph approves re-recording noRatings 73|164 from 95024a6e8c3a2f5d to cb70b524c1212ad4 (he said "Not yet" on 2026-12-13). Play 76|89, an out-of-bounds carry that SR10 does not fingerprint, still differs between chips; cause not traced.
- Follow-ups from the fun pass and the 8-bit build, each needing his OK: the sway-blend fix in natural.ts; the desktop figure size (28 px proposal); the tackler hidden on the ball carrier's exact spot; held-ball timings into motion.json (a schema change).
- Fun pass leftovers, not fixed: pending plays don't show the "Touchdown"/"Safety" field labels (timeline.ts reads after.score); `playMoment(...).bigPlay` reads `after` for pending plays (unused by C5); the rulings marked "lead 2026-12-13" still need carrying into docs/specs/m2-result-label-and-replay.md; record the names decision in docs/DECISIONS.md.
- PR 28, motion playtest fixes: still reported and not fixed: punt tacklers making impossible runs, receivers standing still while targeted, and the 17 tracked PF limits.
- Clipboard menu (spec open items, DESIGN.md Still open): the brown is the only non-team hue in the app; the wordmark is 44 px on desktop (was 96); the turned board on sideways phones and short desktop windows; no play at 800x536, 390x664, 375x667, 320x568 and 667x375; at 320x568 and at 150 to 200% text Continue's note can outgrow its held room so the layout differs with a save; a Franchise note longer than its line is cut with an ellipsis; the fit ladder reruns on every arrow key (measure in docs/PERF.md); 320x480 scrolls sideways with classic scrollbars.
- The phone polish work in the local `m2-phone-polish` worktree: commit it on a new branch, or drop it?
- 8-bit figures (settled 2026-12-14: jersey-color pants on red, cobalt and purple): should desktop figures grow (art-director proposes the largest k with 14k <= 1.25 * markPx * bs, so 1440x900 goes from 14 to 28 px; its own spec)? Approve the natural.ts sway blend fix as a follow-up (it re-records eight sets of fixtures)? Should the held-ball drop and fade move into motion.json (a schema change; now constants in field.ts)?
- 8-bit players: settled 2026-12-13, 8-bit figures are the base look, not a skin (PR 34). Still open: backpedal facing beyond the QB's drop.

- M4 franchise findings (docs/DECISIONS.md, "Open: M4 franchise findings for Joseph"):
  - auto-draft builds the league's best roster;
  - AI teams trade a starter for a player who never plays;
  - a few round-1 picks no GM would make;
  - the soak digests are unverified on arm64.
- DESIGN.md: the order of the scrub bar and the matchup strip.
- Phone playtest items (from the older STATUS.md): on kicks you receive, are deep returners off the field when sideways? Near the goal line on an upright phone, is the deepest player cut off? Did Joseph find replay on his own?
- The m3 spec sets `touch-action: none` on the field; it needs R7's ruling (pinch-zoom) before M3.
- Older items still marked open in docs/DECISIONS.md:
  - deep drop depth (1700 or 1800 ms);
  - the plausible tackler's open questions.
