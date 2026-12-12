# Status

Last updated 2026-12-11. Read this first in every session. Update it before ending a session where work happened: what's done, what's in progress, what's next, open questions.

Details live elsewhere: docs/ROADMAP.md for where every feature sits, docs/DECISIONS.md for every ruling, the PRs for what is in flight.

## Branches

The default branch is `m1/full-game`. Work lands in `m2/playable` first, and `m2/playable` reaches `m1/full-game` through PR 1. So `m1/full-game` is behind: read `m2/playable` (and the open PRs) for the current code and docs.

## Done

- M1 steps 1 to 5: data pipelines, the play caller, the rules machine, the play engine, the full-game loop with its headless CLI, and the 10,000-game calibration. The calibration gate is not yet passed (docs/GAME_REPORT.md).
- M2 playable app (`packages/app`): Vite, Canvas 2D, the sim in a Web Worker, saves in IndexedDB.
- M2 play scrubber: merged into `m2/playable` (PR 4).
- M4 franchise core, headless (league, draft, season, playoffs, trades, save and worker API): merged into `m2/playable` (PR 2).
- CI: tracked-failure lists (test/known-failures.json and test/known-failures.heavy.json), with heavy tests in 4 shards.

## In progress

- [PR 1](https://github.com/joealfonso/clipboard-football/pull/1): `m2/playable` into `m1/full-game`. Auto-fix is on.
- [PR 5](https://github.com/joealfonso/clipboard-football/pull/5): the M2 sideline run (out-of-bounds carries go up the sideline), into `m2/playable`. Its known failures are tracked until the ring fix lands (Joseph, 2026-12-05 and 2026-12-06). Auto-fix is on.
- [PR 7](https://github.com/joealfonso/clipboard-football/pull/7): the sideline ring fix (ring push, catch pre-clear, pace floor, fallback), into `m2/sideline-run`. Carries Joseph's rulings of 2026-12-07: option A (ratings may move the catch point), the PR-C1 re-pin and the TM-C12/TM-C19 reference recapture. Its first heavy CI run failed SR12's 20 ms median at 20.30 ms; fb462d7 makes the fallback cheaper with every drawing unchanged, and CI is re-running.
- [PR 6](https://github.com/joealfonso/clipboard-football/pull/6): M4 franchise screens, into `m2/playable`.
- M3 (recommendations, bigger playbook, drawn routes, visual pass), started early on Joseph's request of 2026-11-23. See docs/ROADMAP.md, "Request of 2026-11-23".
- Player sprites exploration (2026-12-11, branch `ace/8bit-player-sprites-5beec8`): Joseph asked to explore animated, direction-showing player figures, 8-bit to start, in place of the discs and X's. Research note in docs/research/2026-12-11-player-sprites.md (art-director). Throwaway prototype in docs/research/prototypes/2026-12-11-player-sprites.html (artist, one art-director REVISE round), also a private artifact: https://claude.ai/artifact/4AGvBXakk4hdfFNtXvt5GJ. It compares 8-bit, modern figure, disc/X with a heading notch, and today's marks. Joseph is keeping two directions: the heading notch (disc and X with a white facing notch), and 8-bit as just a player with no disc or X. The 8-bit players were redrawn in a slight 3/4 view from art-director's brief (note section 8) and republished; they read as players, but the diagonal facings don't yet pass the brief's phone-size facing test. Joseph then settled the size at 1x (one mark, about 14 px on a phone) and asked for better quality: art-director's pixel pass (note section 9) is applied and republished. Up, down and the side views read; the diagonals still don't pass the facing test at phone size. No docs/ASSETS.md row yet (prototype only). Paused here at Joseph's word ("Good for now"); next options are another pass on the diagonals, or 4-direction art. Modern vector figures and 8-bit-on-a-mark are dropped. Not in DESIGN.md, a spec or the game. Nothing committed.

## Next

- Land PR 7, then PR 5, then PR 1.
- Pass the M1 calibration gate.
- Finish the M4 screens and their playtest, then M3 in the build order in docs/ROADMAP.md.

## Open questions for Joseph

- Heading notch and 8-bit players: does 8-bit become an optional skin, or does it replace the base look? Without the marks, only team color tells the sides apart (DESIGN.md principle 5 says shape must), and the 8-bit ban in the base game would need revising. Then: when to take the pick into the game (DESIGN.md amendment by art-director, then spec, build and check), and in which milestone (M3's visual pass is the likely home). Backpedal facing (QB drops, DBs) is a guess; whether the engine's timeline can tell a drop from a chase is open.

- M4 franchise findings (docs/DECISIONS.md, "Open: M4 franchise findings for Joseph"):
  - auto-draft builds the league's best roster;
  - AI teams trade a starter for a player who never plays;
  - a few round-1 picks no GM would make;
  - the soak digests are unverified on arm64.
- DESIGN.md: the order of the scrub bar and the matchup strip.
- Older items still marked open in docs/DECISIONS.md:
  - deep drop depth (1700 or 1800 ms);
  - the plausible tackler's open questions.
