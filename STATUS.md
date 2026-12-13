# Status

Clipboard Football. Updated 2026-12-13. CLAUDE.md has the milestones, commands and rules; this file is where the work stands.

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

- Clipboard main menu (2026-12-12 and 13, branch ace/visual-improvements-a02680, from m2/playable f0aed35). Joseph asked to "improve the visuals and make them more fun", then "make the main menu like an actual clipboard". The first build (52db71b) was a wide graphite panel; Joseph said "it should be like a clipboard" and reported a scrollbar when hovering an inactive row. Revision 2 and 2.1: an upright hardboard-brown clipboard sized to the window, a full spring clip (rivets, lever, hang hole) that snaps shut on first show, the paper on the board with an under-sheet peeking out, one column (wordmark, tagline, the looping toy play in marker, the five rows); turned sideways with the clip on the left on sideways phones and desktop windows under 760 px tall. The layout depends only on window, text size and fonts, never on hover, input mode or the save. Hover scroll cause (debugger): `.status` reserved 1.4em but inherited line-height 1.45, so a reason growing the line by under 2 px tipped the menu into a classic scrollbar; fixed for every `.status`. Direction in DESIGN.md "Main menu (menu mode)" and docs/DESIGN_HISTORY.md; spec docs/specs/m2-clipboard-menu.md (revisions 1, 2, 2.1). Checked in a browser at 16 sizes with and without a save, keys and touch. Needs CL46 (art-director screenshot review) and CL47 (Joseph's playtest on a real phone).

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

- Clipboard menu (spec open items, DESIGN.md Still open): the brown is the only non-team hue in the app; the wordmark is 44 px on desktop (was 96); the turned board on sideways phones and short desktop windows; no play at 800x536, 390x664, 375x667, 320x568 and 667x375; at 320x568 and at 150 to 200% text Continue's note can outgrow its held room so the layout differs with a save; a Franchise note longer than its line is cut with an ellipsis; the fit ladder reruns on every arrow key (measure in docs/PERF.md); 320x480 scrolls sideways with classic scrollbars.
- Phone playtest items: on kicks you receive, are deep returners off the field when sideways? Near the goal line on an upright phone, is the deepest player cut off? Did Joseph find replay on his own?
- Known failing tests: 22 motion tests in 7 files (test/known-failures.json), from before the phone work.
- The m3 spec sets `touch-action: none` on the field; it needs R7's ruling (pinch-zoom) before M3.
