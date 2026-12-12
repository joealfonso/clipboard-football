# Status

Last updated 2026-12-12. Read this first in every session. Update it before ending a session where work happened: what's done, what's in progress, what's next, open questions.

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
- Live play sim spike (docs/specs/spike-live-play-sim.md; decisions in docs/DECISIONS.md, "Live play sim spike"; branch `ace/gameplay-outcome-timing-080a95`, not committed). Joseph wants plays procedural and live, so a manual mode is possible later, and fun prioritized. Milestones 1 and 2 are built and passed code-reviewer and test-writer: the tick-by-tick world in packages/sim/src/live, data in data/live, the controller seam, and a dev-only viewer at /dev/live-play.html (not in the production build or the save hash). Runs are stuffed at 0 to 1 yards for now: there is no blocking until milestone 3. Lead's amendments of 2026-12-12 are in the spec (tick cap 280 ticks, capped plays end as `whistled`). Next: commit, then milestone 3 (blocking, cuts, tackle contests, calibration), then 4.
- M3 (recommendations, bigger playbook, drawn routes, visual pass), started early on Joseph's request of 2026-11-23. See docs/ROADMAP.md, "Request of 2026-11-23".

## Next

- Land PR 7, then PR 5, then PR 1.
- Pass the M1 calibration gate.
- Finish the M4 screens and their playtest, then M3 in the build order in docs/ROADMAP.md.

## Open questions for Joseph

- Live sim spike: the golden digest (packages/sim/test/live/live-golden.json) was recorded on arm64 only; CI on linux x64 must match it without regenerating. A clean speed reading is owed (the last one ran under load): 144 us per play with very short plays; projected near 445 us at realistic play length, which is the spec's hybrid band.


- M4 franchise findings (docs/DECISIONS.md, "Open: M4 franchise findings for Joseph"):
  - auto-draft builds the league's best roster;
  - AI teams trade a starter for a player who never plays;
  - a few round-1 picks no GM would make;
  - the soak digests are unverified on arm64.
- DESIGN.md: the order of the scrub bar and the matchup strip.
- Older items still marked open in docs/DECISIONS.md:
  - deep drop depth (1700 or 1800 ms);
  - the plausible tackler's open questions.
