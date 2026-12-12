# Status

Last updated 2026-12-11. Read this first in every session. Update it before ending a session where work happened: what's done, what's in progress, what's next, open questions.

Details live elsewhere: docs/ROADMAP.md for where every feature sits, docs/DECISIONS.md for every ruling, the PRs for what is in flight.

## Branches

The default branch is `m1/full-game`. Work lands in `m2/playable` first. As of 2026-12-11 (PR 1 merged), `m1/full-game` and `m2/playable` hold the same code; the open PRs still target `m2/playable`.

## Done

- M1 steps 1 to 5: data pipelines, the play caller, the rules machine, the play engine, the full-game loop with its headless CLI, and the 10,000-game calibration. The calibration gate is not yet passed (docs/GAME_REPORT.md).
- M2 playable app (`packages/app`): Vite, Canvas 2D, the sim in a Web Worker, saves in IndexedDB.
- M2 play scrubber: merged into `m2/playable` (PR 4).
- M2 sideline run (PR 5) and its ring fix (PR 7): merged 2026-12-11. `m2/playable` reached `m1/full-game` through PR 1 the same day, and STATUS.md through PR 8.
- M4 franchise core, headless (league, draft, season, playoffs, trades, save and worker API): merged into `m2/playable` (PR 2).
- CI: tracked-failure lists (test/known-failures.json and test/known-failures.heavy.json), with heavy tests in 4 shards.

## In progress

- [PR 9](https://github.com/joealfonso/clipboard-football/pull/9): M4 AI draft tuning, into `m2/playable`.
- [PR 10](https://github.com/joealfonso/clipboard-football/pull/10): data hashes in a fixed key order, into `m2/playable`.
- Pushed 2026-12-11 from local branches whose sessions were archived; none re-tested against current `m2/playable`:
  - [PR 12](https://github.com/joealfonso/clipboard-football/pull/12): plain-http load fix. [PR 13](https://github.com/joealfonso/clipboard-football/pull/13): phone fit and scale, stacked on PR 12.
  - [PR 14](https://github.com/joealfonso/clipboard-football/pull/14): phone layout (conflicts with PR 13 in 2 files). [PR 15](https://github.com/joealfonso/clipboard-football/pull/15): phone polish spec; uncommitted edits stay in its local worktree.
  - [PR 16](https://github.com/joealfonso/clipboard-football/pull/16): result tag and replay row. [PR 17](https://github.com/joealfonso/clipboard-football/pull/17): R-C8 stalker fix, conflicts in two test reference files.
  - Drafts: [PR 18](https://github.com/joealfonso/clipboard-football/pull/18) catch readable (old, conflicts), [PR 19](https://github.com/joealfonso/clipboard-football/pull/19) stadium look and [PR 20](https://github.com/joealfonso/clipboard-football/pull/20) local timing gate (both probably superseded).
- [PR 6](https://github.com/joealfonso/clipboard-football/pull/6): M4 franchise screens, into `m2/playable`.
- M3 (recommendations, bigger playbook, drawn routes, visual pass), started early on Joseph's request of 2026-11-23. See docs/ROADMAP.md, "Request of 2026-11-23".

## Next

- Review and land PR 9 and PR 10.
- Review PRs 12 to 17; decide whether drafts 18 to 20 are revived or closed.
- Pass the M1 calibration gate.
- Finish the M4 screens and their playtest, then M3 in the build order in docs/ROADMAP.md.

## Open questions for Joseph

- M4 franchise findings (docs/DECISIONS.md, "Open: M4 franchise findings for Joseph"):
  - auto-draft builds the league's best roster;
  - AI teams trade a starter for a player who never plays;
  - a few round-1 picks no GM would make;
  - the soak digests are unverified on arm64.
- DESIGN.md: the order of the scrub bar and the matchup strip.
- Older items still marked open in docs/DECISIONS.md:
  - deep drop depth (1700 or 1800 ms);
  - the plausible tackler's open questions.
