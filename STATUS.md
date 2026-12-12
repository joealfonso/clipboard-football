# Status

Last updated 2026-12-12. Read this first in every session. Update it before ending a session where work happened: what's done, what's in progress, what's next, open questions.

Details live elsewhere: docs/ROADMAP.md for where every feature sits, docs/DECISIONS.md for every ruling, the PRs for what is in flight.

## Branches

The default branch is `m1/full-game`. Work lands in `m2/playable` first. As of 2026-12-11 (PR 1 merged), `m1/full-game` and `m2/playable` hold the same code; the open PRs still target `m2/playable`.

## Done

- M1 steps 1 to 5: data pipelines, the play caller, the rules machine, the play engine, the full-game loop with its headless CLI, and the 10,000-game calibration. The calibration gate is not yet passed (docs/GAME_REPORT.md).
- M2 playable app (`packages/app`): Vite, Canvas 2D, the sim in a Web Worker, saves in IndexedDB.
- M2 play scrubber: merged into `m2/playable` (PR 4).
- M4 franchise core, headless (league, draft, season, playoffs, trades, save and worker API): merged into `m2/playable` (PR 2).
- Merged into `m1/full-game` (seen in its history 2026-12-11): [PR 1](https://github.com/joealfonso/clipboard-football/pull/1) (`m2/playable`), [PR 5](https://github.com/joealfonso/clipboard-football/pull/5) (sideline run), [PR 7](https://github.com/joealfonso/clipboard-football/pull/7) (ring fix), PR 8 (this file).
- CI: tracked-failure lists (test/known-failures.json and test/known-failures.heavy.json), with heavy tests in 4 shards.

## In progress

- [PR 9](https://github.com/joealfonso/clipboard-football/pull/9): M4 AI draft tuning, into `m2/playable`.
- [PR 10](https://github.com/joealfonso/clipboard-football/pull/10): data hashes in a fixed key order, into `m2/playable`.
- Pushed 2026-12-11 from local branches whose sessions were archived; none re-tested against current `m2/playable`:
  - [PR 12](https://github.com/joealfonso/clipboard-football/pull/12): plain-http load fix. [PR 13](https://github.com/joealfonso/clipboard-football/pull/13): phone fit and scale, stacked on PR 12.
  - [PR 14](https://github.com/joealfonso/clipboard-football/pull/14): phone layout (conflicts with PR 13 in 2 files). [PR 15](https://github.com/joealfonso/clipboard-football/pull/15): phone polish spec; uncommitted edits stay in its local worktree.
  - [PR 16](https://github.com/joealfonso/clipboard-football/pull/16): result tag and replay row. [PR 17](https://github.com/joealfonso/clipboard-football/pull/17): R-C8 stalker fix. On 2026-12-12 `m2/playable` was merged in (374b603) and Joseph approved three re-records: TM-C12 (5 plays), TM-C19 (fixture SNEAK) and SR10 (249 of 2,035 no-ratings plays, traced to R-C8 alone by backing its code out). test:ci, lint and typecheck pass locally; ready to review and merge.
  - PRs 18 (catch readable), 19 (stadium look) and 20 (local timing gate) were closed as superseded on 2026-12-11; their branches stay on GitHub.
- [PR 6](https://github.com/joealfonso/clipboard-football/pull/6): M4 franchise screens, into `m2/playable`.
- Live play sim spike (docs/specs/spike-live-play-sim.md; decisions in docs/DECISIONS.md, "Live play sim spike"; branch `ace/gameplay-outcome-timing-080a95`, PR into `m1/full-game`). Joseph wants plays procedural and live, so a manual mode is possible later, and fun prioritized. Milestones 1 and 2 are built and passed code-reviewer and test-writer: the tick-by-tick world in packages/sim/src/live, data in data/live, the controller seam, and a dev-only viewer at /dev/live-play.html (not in the production build or the save hash). Runs are stuffed at 0 to 1 yards for now: there is no blocking until milestone 3. Lead's amendments of 2026-12-12 are in the spec (tick cap 280 ticks, capped plays end as `whistled`). Next: milestone 3 (blocking, cuts, tackle contests, calibration), then 4.
- M3 (recommendations, bigger playbook, drawn routes, visual pass), started early on Joseph's request of 2026-11-23. See docs/ROADMAP.md, "Request of 2026-11-23".
- Player figures exploration (2026-12-11, PR from `ace/8bit-player-sprites-5beec8`): Joseph asked for player figures that animate and show facing, 8-bit to start. Research note docs/research/2026-12-11-player-sprites.md (art-director; sections 8 and 9 are the 8-bit redraw brief and pixel pass). Throwaway prototype docs/research/prototypes/2026-12-11-player-sprites.html, also a private artifact: https://claude.ai/artifact/4AGvBXakk4hdfFNtXvt5GJ. Joseph keeps two directions: the heading notch (disc and X with a white facing notch) and 8-bit players alone, no disc or X, slight 3/4 view, 1x size (about 14 px on a phone). Up, down and side facings read at phone size; the four diagonals don't yet. Paused at Joseph's word ("Good for now"); next options are another diagonal pass or 4-direction art. Dropped: vector figures, 8-bit on a disc or X, 1.5x and 2x sizes. Not in DESIGN.md, a spec, docs/ASSETS.md or the game.

## Next

- Review and land PR 9 and PR 10.
- Review PRs 12 to 17.
- Pass the M1 calibration gate.
- Finish the M4 screens and their playtest, then M3 in the build order in docs/ROADMAP.md.

## Open questions for Joseph

- Live sim spike: the golden digest (packages/sim/test/live/live-golden.json) was recorded on arm64 only; CI on linux x64 must match it without regenerating. A clean speed reading is owed (the last one ran under load): 144 us per play with very short plays; projected near 445 us at realistic play length, which is the spec's hybrid band.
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
