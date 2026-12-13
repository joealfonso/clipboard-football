# Status

Clipboard Football. Updated 2026-12-12. CLAUDE.md has the milestones, commands and rules; this file is where the work stands.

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

- Clipboard main menu (2026-12-12, branch ace/visual-improvements-a02680, from m2/playable f0aed35). Joseph asked to "improve the visuals and make them more fun", then "make the main menu like an actual clipboard". The menu is now one flat clipboard on the dark stage: graphite board, off-white sheet, steel clip that snaps shut when the rows first show, the five rows as the sheet's call list with a gold highlighter and marker arrow, and the looping toy play drawn on the paper in marker (team marker colors with a save, ink without). Direction in DESIGN.md "Main menu (menu mode)" and docs/DESIGN_HISTORY.md; spec docs/specs/m2-clipboard-menu.md (CL1 to CL29). Built by engineer, checked by code-reviewer and test-writer, checked in the browser at 1440x900, 1280x720, 390x844, 320x568 and 844x390. Needs CL28 (art-director screenshot review) and CL29 (Joseph's playtest). This file on m2/playable is the older copy; the current STATUS.md is on m1/full-game.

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

- Clipboard menu (docs/specs/m2-clipboard-menu.md, open items; DESIGN.md Still open): board tone, graphite or warm hardboard brown (one token); on a sideways phone with a save the board is 16 to 36 px taller than the window and the menu scrolls (fixes: thinner sideways chrome, Continue's note beside its label, or accept the scroll); the play hides on phones as small as 320x568; other menu screens stay dark; no marker font.
- Phone playtest items: on kicks you receive, are deep returners off the field when sideways? Near the goal line on an upright phone, is the deepest player cut off? Did Joseph find replay on his own?
- Known failing tests: 22 motion tests in 7 files (test/known-failures.json), from before the phone work.
- The m3 spec sets `touch-action: none` on the field; it needs R7's ruling (pinch-zoom) before M3.
