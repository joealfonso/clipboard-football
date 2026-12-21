# Status

Last updated 2026-12-21 (desktop Final and Halftime face-off fix in review; 2026-12-19: live sim spike milestone 3 built and merged, PR 47 merged `m2/playable` into `m1/full-game`). Read this first in every session. Update it before ending a session where work happened: what's done, what's in progress, what's next, open questions.

Details live elsewhere: docs/ROADMAP.md for where every feature sits, docs/DECISIONS.md for every ruling, the PRs for what is in flight.

## Branches

The default branch is `m1/full-game`. Work lands in `m2/playable` first. On 2026-12-13 `m2/playable` was merged into `m1/full-game` again, bringing PRs 6, 9, 10, 12, 13, 14, 15, 16 and 17.

`m2/playable` carried an older STATUS.md (2026-12-09) from phone layout chunk 5. That merge kept this file and moved the older one's phone items into Next and Open questions below.

On 2026-12-14 `m1/full-game` (through PR 36) was merged into `m2/playable` on branch `ace/merge-m1-into-m2-playable`, bringing PRs 23, 31, 32, 33 and 36. Conflicts in this file, docs/DECISIONS.md and packages/app/src/ui/app.ts were resolved by keeping both sides. A second merge the same day on that branch brought in `m2/playable` at PR 35 (the in-game fun pass), which had landed in the meantime. Its conflicts (DESIGN.md's paint order, this file, and the drawFrame options and calls in field.ts, animator.ts and app.ts) were resolved by keeping both sides: paths still draw only in a replay with Paths on, and the hit ring and standout plate draw whatever the Paths setting. Last, [PR 37](https://github.com/joealfonso/clipboard-football/pull/37) (this file, recording PR 36's merge) landed in `m1/full-game` and was merged in too; its line saying `m2/playable` lacks PR 36 is dropped. A third merge the same day brought in `m2/playable` at PR 34 (8-bit player figures, which had already merged PRs 28 and 35). Its conflicts (DESIGN.md's paint order and its Reduced motion line, this file, and the frame options in animator.ts and app.ts) were resolved by keeping both sides: drawn paths, with Paths on, still paint under the players, and the players' final poses show under reduced motion with no paths.

On 2026-12-19 (UTC) [PR 44](https://github.com/joealfonso/clipboard-football/pull/44) merged `m1/full-game` at 2daccc1 (PR 42) into `m2/playable`, so `m2/playable` now holds everything in `m1/full-game`. On 2026-12-18 [PR 47](https://github.com/joealfonso/clipboard-football/pull/47) merged `m2/playable` at 4578e37 (PR 46) into `m1/full-game` as 026abfe, after all 20 checks passed, so the two branches now hold the same work.

## Done

- M1 steps 1 to 5: data pipelines, the play caller, the rules machine, the play engine, the full-game loop with its headless CLI, and the 10,000-game calibration. The calibration gate is not yet passed (docs/GAME_REPORT.md).
- M2 playable app (`packages/app`): Vite, Canvas 2D, the sim in a Web Worker, saves in IndexedDB.
- M2 play scrubber: merged into `m2/playable` (PR 4).
- M4 franchise core, headless (league, draft, season, playoffs, trades, save and worker API): merged into `m2/playable` (PR 2).
- Merged into `m1/full-game`: [PR 1](https://github.com/joealfonso/clipboard-football/pull/1) (`m2/playable` as of 2026-12-11), [PR 5](https://github.com/joealfonso/clipboard-football/pull/5) (sideline run), [PR 7](https://github.com/joealfonso/clipboard-football/pull/7) (ring fix), PRs 8, 11 and 22 (this file), [PR 21](https://github.com/joealfonso/clipboard-football/pull/21) (player figures exploration), [PR 23](https://github.com/joealfonso/clipboard-football/pull/23) (live play sim spike, milestones 1 and 2; merged 2026-12-13 after all 20 CI checks passed).
- Merged into `m1/full-game` on 2026-12-14: [PR 36](https://github.com/joealfonso/clipboard-football/pull/36), hide the drawn paths with a Paths toggle in replay (spec docs/specs/m2-hide-paths-replay-toggle.md), after all 20 CI checks passed. Joseph asked to remove "the trail the players leave when moving" and chose the drawn paths, "but have an option for it to be turn on when replaying on the slider". The toggle is "Paths" (key P) at the end of the desktop scrub bar and before Done in phone replay mode, off by default, remembered in this browser. The carrier streak, kick trails, pre-snap preview art, ball flight and main menu loop are unchanged. Built, reviewed clean, tests written from the spec (78 new) and checked in the browser at 1440x900, 375 and 320 wide. DESIGN.md has the spec's delta.
- Merged into `m1/full-game` on 2026-12-15: [PR 37](https://github.com/joealfonso/clipboard-football/pull/37) (this file, PR 36 merged) and [PR 42](https://github.com/joealfonso/clipboard-football/pull/42) (roadmap: describe a play, and AI news and summaries).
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
  - [PR 28](https://github.com/joealfonso/clipboard-football/pull/28) (merged 2026-12-14): motion playtest fixes (branch `ace/game-playtest-behavior-d31e50`, 2026-12-11 to 2026-12-12), into `m2/playable`. Joseph asked for a playtest of odd player behavior. The audit is scripts/game/motion-audit.ts and the spec docs/specs/m2-motion-playtest-fixes.md. Eleven rulings are in docs/DECISIONS.md, "Motion playtest fixes". Over 30 games (5,370 plays), before to after:
    - pile-up plays 142 to 15;
    - stacked pairs of 2 s or more 503 to 33;
    - carriers dead straight for 25 yd 111 to 71;
    - jumps 130 to 64;
    - speed over 2x top 1063 to 220;
    - kneel and spike lineman flags 1180 to 0;
    - interceptor freezes 7 to 0.
    References re-recorded with Joseph's approval (ruling 9). Seventeen PF checks the build can't meet are on the tracked lists with their reasons (ruling 11). On 2026-12-12 `m2/playable` was merged into the branch (Joseph's approval); its keys now sit in motion.json version 9, and the references were re-captured on the merged code (ruling 9).
  - [PR 35](https://github.com/joealfonso/clipboard-football/pull/35) (merged 2026-12-14 as 9d84311): in-game fun pass, first chunk. Spec docs/specs/m2-in-game-fun.md (FUN1 to FUN39). C1 standout plate ("STANDOUT" over the best rating, no name or number; a tap opens the player card), C2 "3RD DOWN STOP" chip in the defense's color, C3 stakes line on every score banner, C4 hit ring on sacks, strips and TFLs, C5 the Last play card shows only a short result with no names (Joseph: "everything is fake so names don't matter"); Details, the phone sheet and the game log keep names. A pending play's tag reads the play as run, so it matches the committed tag. Merged before its last CI run finished. Sound is its own later pass; Joseph picks what comes next after he plays this chunk. Not yet checked by Joseph in a browser or on a phone.
  - [PR 34](https://github.com/joealfonso/clipboard-football/pull/34) (merged 2026-12-14 as 2f1f1a5, on Joseph's "merge" before its CI finished): 8-bit player figures, the base look (exploration in PR 21, docs/research/2026-12-11-player-sprites.md). the disc and X leave the field; every player is an 8-bit figure, about 14 px on a phone, in a slight 3/4 view, facing from engine data only (N, E, S drawn, W mirrored). Joseph's picks 2026-12-13: Home Kit plus Builds, then the bold pass (light helmet with a jersey-color stripe and bar for red, cobalt and purple; big linemen 16 wide, mid 14, slim 14 with a 10-wide body). Joseph 2026-12-14: jersey-color pants on red, cobalt and purple (`PANTS_FOLLOW_MARK` stays on). Poses (stand, set, run, backpedal, engaged, throw, down) are display only and read a sway-free path (`TLMark.poseKeys`), so idle sway never drives a pose. A held ball sits below the helmet. Spec docs/specs/m2-8bit-players.md (P8B1 to P8B34), art and rulings in docs/specs/m2-8bit-players-art/. Code review and test-writer clean; full suite shows only the known failures. It took in PRs 28 and 35; the STANDOUT plate now keeps clear of each figure's real outline.
  - [PR 38](https://github.com/joealfonso/clipboard-football/pull/38) (merged 2026-12-15): a plain-JS atan2 (packages/app/src/ui/atan2.ts) at pursue()'s one call, so seed 73 play 164 draws the same on arm64 and x64. The SR10 pin stays until Joseph approves the re-record (Open questions).
  - [PR 39](https://github.com/joealfonso/clipboard-football/pull/39) and [PR 41](https://github.com/joealfonso/clipboard-football/pull/41) (2026-12-15): the `m1/full-game` merge described under Branches, and this file recording PRs 28, 34 and 35.
  - [PR 43](https://github.com/joealfonso/clipboard-football/pull/43) (2026-12-15, docs only): Joseph dropped the "Starter average" relabel (option e) and a value-weighted team measure (option b). Milestone 3 of docs/specs/m4-ai-draft-qb.md is closed unbuilt (docs/DECISIONS.md). With that, the QB in the AI draft is done: spec [PR 24](https://github.com/joealfonso/clipboard-football/pull/24) merged 2026-12-13, its milestones 1 and 2 built and settled ("merge the QB fix as is").
  - [PR 44](https://github.com/joealfonso/clipboard-football/pull/44) (2026-12-19 UTC): brought PR 42's roadmap entries in from `m1/full-game`.
- How the phone work and the franchise screens were joined (merge commits on PRs 14 and 13, details in their messages): the phone's row handlers carry the franchise steps; the franchise status wording moved into the phone's status parts; face-off names are fitted by the phone fitter on phones and by `fitFaceoffNames` on desktop; the franchise `:hover` outline sits under `@media (hover: hover)`; chunk 8's page scale now covers the franchise window reads, rect reads, bracket connectors and `vw`/`vh` sizes. One test line changed: phone-fit.spec's splash call-shape check accepts the page scale followed by chunk 5's portrait argument.
- CI: tracked-failure lists (test/known-failures.json and test/known-failures.heavy.json), with heavy tests in 4 shards.

## In progress

- Live play sim spike (docs/specs/spike-live-play-sim.md; decisions in docs/DECISIONS.md, "Live play sim spike" and the "Milestone 3" entries). Joseph wants plays procedural and live, so a manual mode is possible later, and fun prioritized. Milestones 1 and 2 are merged into `m1/full-game` (PR 23, 2026-12-13). Milestone 3 is built on branch `ace/live-sim-m3`, PR into `m2/playable` (see the PR for checks):
  - Blocks, carrier reads, tackle contests and fumbles, with every event emitted (3.1). LiveRun converts to a PlayResult that applyPlay accepts (3.6).
  - In-sample targets from 2016-2023 inside runs (`pipeline.live`, data/live/targets.insample.json, 50,832 plays). Tolerances pre-registered before any run (data/live/tolerances.json, sha256 6329e02e...).
  - Calibration: 20 knobs in data/live/inside-run.json, coordinate search, 623 evaluations, one designed mechanism added after the first fit (a per-play spread in defensive back depth). docs/LIVE_REPORT.md has the gate table: every in-sample gate passes except binnedTv (the yards shape, 0.0617 against 0.03), which Joseph accepted on 2026-12-19 after one mechanism attempt. It is pinned in test/known-failures.heavy.json. Mean yards and 10+ pass with thin margins (0.145 of 0.15, 0.68 of 0.75).
  - Speed: about 314 us a play headless, inside the spec's 300 to 600 band, over the 300 line. The lever plan is in docs/PERF.md; the biggest lever (AI reads the world directly) changes the controller seam and needs a ruling.
  - Code review and spec tests clean after fixes. Golden digest re-recorded on arm64 (2a79a2c5...); CI on linux x64 confirms it or not.
  - Headless playtest, docs/PLAYTEST_LIVE_M3.md: 108,000-play soak with no crashes, caps, NaNs or impossible results. Measured ahead of milestone 4, F1, K2, K3, K5, K6, K8 and K9 pass; F2 to F5, K1, K4 and K7 fail (plays too short, `blockBeaten` repeated within a play, OL and DL swings 3 to 4 times the engine's). Five best and five worst seeds are listed for the dev viewer.
- [PR 40](https://github.com/joealfonso/clipboard-football/pull/40) (draft, into `m2/playable`): the Controls screen lists the replay keys (R, comma and period, the angle brackets, P for Paths). Opened against PR 36's branch; needs updating from `m2/playable`, its checks, and marking ready.
- Desktop Final and Halftime face-off (branch `alf/funny-dubinsky-26c73f`, 2026-12-20, PR into `m2/playable`): a long nickname ran into its score, and a two-digit score ran under the VS disc. The band on those two screens is drawn in the game panel, and only the menu's render called `fitFaceoffNames`, so the names were never fitted; the panel now fits them too. The score's box no longer shrinks, and a scored half's room ends 8 px short of the disc. Measured in the browser at 1024x768, 1280x800 and 1440x900 with the longest nicknames: no overlap on Final, Halftime, Pregame, the hub or week results; phones unchanged. Tests: packages/app/test/faceoff-fit.test.ts.
- The local `m2-phone-polish` worktree still holds uncommitted edits (the phone polish build, P1 tests and re-recorded references). They were never committed, so they are not in PR 15.
- M3 (recommendations, bigger playbook, drawn routes, visual pass), started early on Joseph's request of 2026-11-23. See docs/ROADMAP.md, "Request of 2026-11-23".
- Worktrees: the three leftovers named here before are gone (`status-pr29` removed 2026-12-18; the in-game-fun and 8bit-players ones were already removed). Nine more clean, merged ones from archived sessions were removed the same day at Joseph's word (docs-status-md, m2-fix-rc8-stalk, m2-phone-layout, m2-play-scrubber, m2-sideline-run, open-sessions-cleanup-d25677, roadmap-refresh, sr10-js-atan2, status-34-35); their branches stay. Before m2-phone-layout went, its gitignored pipeline/game/real_names.py (8,336 bytes, 2026-12-06) was copied over the main checkout's older copy (7,045 bytes, 2026-11-24). Several others hold uncommitted edits (m2-phone-polish, m2-elite-pip-matchups, gameplay-outcome-timing-080a95, play-selection-expansion-f721da and smaller ones) and stay until Joseph decides.

## Next

- Land the live sim milestone 3 PR, then milestone 4 (holdout run once, K1 to K9, fun measures, speed verdict, the playtest with Joseph watching 20 plays). The playtest's F and K fails come first, and fixing play length and `blockBeaten` repeats will likely need a re-tune before the holdout run.
- Land PR 40.
- 8-bit figures: Joseph's phone look (name the facing of 8 figures, the team of 6 in grayscale, sort 9 by build; the ball is the first small thing found on a deep pass; the hands at the set on red, cobalt and purple, now fill on fill). The elite pip is designed but not built; gate its pass line when it is.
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
- Added to docs/ROADMAP.md on 2026-12-13 at Joseph's request, none of it specced yet:
  - Trade answers with variation (coach level, scouts, ratings, needs and other factors), M6. Reverses M4's no-randomness trade rule.
  - Sim through part of a game and more speed steps, M3. Sim-through reverses the franchise default that a half-played game can't be simmed.
  - Newspaper articles, real and funny, as the M4 news feed.
  - Not scheduled: 3D 8-bit player models for a camera that moves, cheerleaders, funny halftime events.
- Added to docs/ROADMAP.md on 2026-12-14 at Joseph's request, not scheduled or specced: describe a play in words and have AI, or something like it, make it on the fly. Waits on playbook C to E.
- Added to docs/ROADMAP.md on 2026-12-14 at Joseph's request, M4, not specced: AI-generated news and summaries (game, week, season). Shares one open question with describe a play: which AI writes it, and what it costs.

## Open questions for Joseph

- SR10 platform pin (branch `ace/sr10-js-atan2`, 2026-12-14): a pure-JS atan2 at pursue()'s one call (packages/app/src/ui/atan2.ts) makes seed 73 play 164 draw the same on arm64 and x64 and moves no other play. The pin stays until Joseph approves re-recording noRatings 73|164 from 95024a6e8c3a2f5d to cb70b524c1212ad4 (he said "Not yet" on 2026-12-13). Play 76|89, an out-of-bounds carry that SR10 does not fingerprint, still differs between chips; cause not traced.
- Follow-ups from the fun pass and the 8-bit build, each needing his OK: the sway-blend fix in natural.ts; the desktop figure size (28 px proposal); the tackler hidden on the ball carrier's exact spot; held-ball timings into motion.json (a schema change).
- Fun pass leftovers, not fixed: pending plays don't show the "Touchdown"/"Safety" field labels (timeline.ts reads after.score); `playMoment(...).bigPlay` reads `after` for pending plays (unused by C5); the rulings marked "lead 2026-12-13" still need carrying into docs/specs/m2-result-label-and-replay.md; record the names decision in docs/DECISIONS.md.
- PR 28, motion playtest fixes: still reported and not fixed: punt tacklers making impossible runs, receivers standing still while targeted, and the 17 tracked PF limits.
- Clipboard menu (spec open items, DESIGN.md Still open): the brown is the only non-team hue in the app; the wordmark is 44 px on desktop (was 96); the turned board on sideways phones and short desktop windows; no play at 800x536, 390x664, 375x667, 320x568 and 667x375; at 320x568 and at 150 to 200% text Continue's note can outgrow its held room so the layout differs with a save; a Franchise note longer than its line is cut with an ellipsis; the fit ladder reruns on every arrow key (measure in docs/PERF.md); 320x480 scrolls sideways with classic scrollbars.
- The phone polish work in the local `m2-phone-polish` worktree: commit it on a new branch, or drop it?
- Live sim spike, from milestone 3 (details in the PR, docs/LIVE_REPORT.md and docs/PLAYTEST_LIVE_M3.md):
  - Speed: allow the controller seam change (AI reads the world, not a frozen copy, about 15 to 20% faster), or accept the hybrid band?
  - K1 and K4: OL and DL swings are 3 to 4 times the engine's change. The spec calls the engine a reference, not truth: is a bigger line effect a defect or the design?
  - F1's "4 decisive event types at 5%": event presence in the play, or the event the why line opens with? Read as presence it passes; as the decisive event only 3 types reach 5%.
  - Lead rulings marked "lead 2026-12-18" in docs/DECISIONS.md (targets unweighted, Wilson interval widened 2x, the longest play reported not gated, the fumble gate on all inside runs, run direction mirrored per play), and the goal-to-go cap (a distance past the goal line plays as goal to go).
  - The engineer added the linebackers' step and reaction to the re-tune search without asking; both stayed at their starting values.
- 8-bit figures (settled 2026-12-14: jersey-color pants on red, cobalt and purple): should desktop figures grow (art-director proposes the largest k with 14k <= 1.25 * markPx * bs, so 1440x900 goes from 14 to 28 px; its own spec)? Approve the natural.ts sway blend fix as a follow-up (it re-records eight sets of fixtures)? Should the held-ball drop and fade move into motion.json (a schema change; now constants in field.ts)?
- 8-bit players (PR 34, merged): on red, cobalt and purple the hands at the set are jersey color on jersey color, so only the outline shows them; check on a phone. Backpedal facing beyond the QB's drop is still open.
- Final and Halftime on desktop at 200% text in a 1024 px window: the longer nicknames (Badgerhounds, Thunderbirds, Prospectors and others) still overlap a two-digit score, by up to 57 px, because the name stops at its 44 px floor while the score grows to 192 px. 100 to 150% are clear. Cap the score's text scale on desktop, or show the team code as phones do? Also, by calculation and older than that fix: week results at 125% text and up in the same window can put a two-digit score 4 px (FINAL) to 19 px (FINAL OT) under the pill beside Badgerhounds.
- STANDOUT plate: in a tight pile it can cover a number label (the plate's least-overlap fallback).

- M4 franchise findings (docs/DECISIONS.md, "Open: M4 franchise findings for Joseph"):
  - auto-draft builds the league's best roster;
  - AI teams trade a starter for a player who never plays;
  - a few round-1 picks no GM would make;
  - the soak digests are unverified on arm64.
- DESIGN.md: the order of the scrub bar and the matchup strip.
- Hidden paths (docs/specs/m2-hide-paths-replay-toggle.md, Open questions), built with the designer's defaults: the ball's dotted flight stays; with Paths on, the board shows paths at rest on the whistle frame; the main menu loop keeps its paths; no replay-keys group on the desktop Controls screen yet. Playtest: does Joseph turn Paths on, and leave it on for good?
- Phone playtest items (from the older STATUS.md): on kicks you receive, are deep returners off the field when sideways? Near the goal line on an upright phone, is the deepest player cut off? Did Joseph find replay on his own?
- The m3 spec sets `touch-action: none` on the field; it needs R7's ruling (pinch-zoom) before M3.
- Older items still marked open in docs/DECISIONS.md:
  - deep drop depth (1700 or 1800 ms);
  - the plausible tackler's open questions.
