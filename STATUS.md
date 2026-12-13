# Status

Clipboard Football. Updated 2026-12-09. CLAUDE.md has the milestones, commands and rules; this file is where the work stands.

## Done

- M1 steps 1 to 5: pipeline, caller, rules machine, play engine, full-game loop and headless CLI. The 10,000-game calibration gate is not yet passed (docs/GAME_REPORT.md).
- M2 playable app (packages/app), and the play scrubber (PR #4, merged).
- M4 franchise core, headless (PR #2, merged). Its screens are not built.
- Phone layout (docs/specs/m2-phone-layout.md), branch m2/phone-layout, not pushed:
  - Chunk 1: foundations (78b17bf).
  - Chunk 2: upright game screens (1847fa3).
  - Chunk 3: sideways game screens (f2f0cfe).
  - Chunk 4: replay mode on phones, the save's replay hint, camera rulings R15 and R16 (733e74f).
  - Chunk 5: the menu screens on phones, rulings R17 to R21.

## In progress

- [PR 28](https://github.com/joealfonso/clipboard-football/pull/28): motion playtest fixes (branch `ace/game-playtest-behavior-d31e50`, 2026-12-11 to 2026-12-12), into `m2/playable`. Joseph asked for a playtest of odd player behavior. The audit is scripts/game/motion-audit.ts and the spec docs/specs/m2-motion-playtest-fixes.md. Eleven rulings are in docs/DECISIONS.md, "Motion playtest fixes". Over 30 games (5,370 plays), before to after:
  - pile-up plays 142 to 15;
  - stacked pairs of 2 s or more 503 to 33;
  - carriers dead straight for 25 yd 111 to 71;
  - jumps 130 to 64;
  - speed over 2x top 1063 to 220;
  - kneel and spike lineman flags 1180 to 0;
  - interceptor freezes 7 to 0.
  References re-recorded with Joseph's approval (ruling 9). Seventeen PF checks the build can't meet are on the tracked lists with their reasons (ruling 11). On 2026-12-12 `m2/playable` was merged into the branch (Joseph's approval); its keys now sit in motion.json version 9, and the references were re-captured on the merged code (ruling 9). Next: push and open the PR into `m2/playable`.
- Phone layout chunk 8: windows under the phone floors drawn at a scale instead of the too-small screen (Decision 15, Joseph's goal of 2026-12-08). Built by the "Phone-playable server" session. Joseph split it (2026-12-08) onto its own branch, m2/phone-fit-scale (worktree .claude/worktrees/m2-phone-fit-scale, from 733e74f). Committed there as 1be2d4c, not pushed, ready to merge after chunk 5; expect overlap in app.ts, splash.ts and styles.css.

- The http fix (branch m2/fix-http-digest, 3e8036f, from the "Phone-playable server" session): phones on the LAN over plain http couldn't load the game because crypto.subtle is missing there. Not yet merged into m2/phone-layout; needed for Joseph to play the :5199 site on his phone.

## Next

- Phone chunk 6 (franchise and team select) and chunk 7 (install as an app; needs the app.icon art).
- Replay mode on desktop windows with no board (the chunk 4 follow-up). It needs a way in without the R key.
- Push m2/phone-layout and open a PR.
- Pregame is styled for phones but no code opens it yet; art-director reviews its screenshots before Joseph sees it.
- On the pregame and face-off bands, the side label and You tag may wrap at 200% text so nothing meets the VS disc (engineer's addition, not yet ruled by art-director).
- The phone gate: Joseph plays a full game on his Android phone in Chrome (PH33, PH34).

## Open questions

- PR 28, motion playtest fixes: still reported and not fixed: punt tacklers making impossible runs, receivers standing still while targeted, and the 17 tracked PF limits.
- Phone playtest items: on kicks you receive, are deep returners off the field when sideways? Near the goal line on an upright phone, is the deepest player cut off? Did Joseph find replay on his own?
- Known failing tests: 22 motion tests in 7 files (test/known-failures.json), from before the phone work.
- The m3 spec sets `touch-action: none` on the field; it needs R7's ruling (pinch-zoom) before M3.
