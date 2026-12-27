# M4: 32 team names and one fixed color per team

Settled by Joseph 2026-12-26.

## Goal

Every team is in every league and always has the same color slot, so a player, and the person making its logo, can know a team by its identity across seeds.

## Non-goals

- No change to any fill, outline, end zone, trim or marker value, or to the matchup rule.
- No new data file, zod schema, save format, worker protocol or sim code change.
- No logos or art. No change to how teams are placed into divisions (a seeded shuffle).

## Milestone A: the pool is 32 names

Remove Prairie Rock Thunderbirds, Calder Plains Mustangs, Ashgrove Grizzlies and Summit Reach Avalanche from `data/teams/names.json`, and their codes from `data/teams/codes.json`. The others keep their order.

A seed's league still makes the same number of random draws (`pickNames` draws once per name picked), but over a 32-long list, so most ids get a different name than before, not only the removed four.

Acceptance:
- A1. `names.json` holds 32 teams: the old list minus those four, same order. `codes.json` codes exactly those 32. The pipeline tests pass.
- A2. For the same seeds and calls, exhibition games and franchises give the same results as before apart from team names. Proof: map each old name to the new name at the same league index, apply it everywhere it appears (team names, and the exhibition player ids, which begin with the team name), leave out the `names.json` entry in `dataHashes`, and the output equals the old one. Covers at least the m2 baseline digests and the franchise season digests.
- A3. A recorded fixture, digest, snapshot or calibration summary is re-recorded only after its sole difference is shown to be team names (A2), including values derived from them (player ids, the `names.json` hash, digests over these).
- A4. Both calibration summaries are remade and every metric value and status is unchanged.

## Milestone B: a fixed color slot per team

A display map from nickname to slot, in `packages/app/src/ui/tokens.ts` beside `SWATCHES`. A nickname not in the map (a hand-made test matchup, or a removed team in an old franchise) takes its index mod 8, as today.

| Slot | Color | Teams (first is DESIGN.md's "Picked for" team) |
|---|---|---|
| 0 | orange | Lanterns, Embers, Foxes, Prospectors |
| 1 | red | Comets, Lumberjacks, Drovers, Wranglers |
| 2 | cobalt | Herons, Mariners, Cyclones, Stingrays |
| 3 | silver | Otters, Quarrymen, Lynx, Masons |
| 4 | black | Smelters, Badgerhounds, Anchors, Outriders |
| 5 | purple | Sentinels, Stags, Owls, Rattlers |
| 6 | lilac | Loons, Cranes, Coyotes, Gales |
| 7 | azure | Kingfishers, Pelicans, Ospreys, Pilots |

Today color comes from the league index by two routes, and both must use the map:
- `teamSlot(id)` (`ui/franchiseMenu.ts`): the new-franchise swatch, team select rows and block, `draftDom.ts` `fillOf` and `teamPlate` (draft, season, bracket, champion, trade, recap and roster screens), franchise pregame, and the `index` handed to `franchiseGameTeam`.
- `.index` of a matchup team or save peek: `app.ts` field inks, menu and continue swatches; `field.ts` `teamScene`; `clipboard.ts` `clipInk` (menu and splash diagram).

Matchup rule, unchanged: the away team wears its own color; the home team moves to the next allowed slot on a clash. **A home team can therefore wear another color for one game.** Over all ordered pairs of the 32 teams this happens in 416 of 992 (42%).

Acceptance:
- B1. The map's keys are exactly the nicknames in `names.json`, four per slot, as in the table. A test fails if either file changes alone.
- B2. Outside a matchup, a team in the map has the same color on every surface listed above, for any league seed and any id.
- B3. For one matchup, main menu, pregame and field use the same two slots, in quick play and franchise, including a resumed game.
- B4. A nickname not in the map gets index mod 8 and throws nothing.
- B5. Token values and `matchupSlots` results for a given pair of slots are unchanged.
- B6. B changes no `dataHash`, code hash or save: a save written after A loads and resumes under B.

## Saves and reachable states (milestone A changes `dataHash`)

- **Exhibition save in progress:** `checkSave` returns `older`. The game cannot be resumed ("This save is from an older version and can't be resumed."), and the menu has no peek of it.
- **Saved franchise:** loads. Team names are stored in the save, so it keeps its old names, possibly including removed ones, which take index mod 8. Kept teams change to their fixed color. Names are not a rule check, so no warning comes from this change.
- **Its game in progress:** the answer log is cleared and the game restarts from kickoff (`restoreFranchise`, `userGame: "restarted"`). The app does not read that field, and the later `startUserGame` sees an empty log, so **no message tells the player** (a separate task).

## Known consequences

- A division can now hold two or more teams of one color (today its four ids always give four slots). With a uniform shuffle: 50% per division, 4.0 of 8 divisions expected, and only 0.5% of leagues have none. Color never identifies a team in a table; names do (screens Decision 12).
- Two teams of the same slot can play each other; the matchup rule moves the home team.

## Docs to update

- `DESIGN.md`: Team colors (slots by nickname, the table above, the fallback) and the Still open line saying one color per team needs a schema change.
- `docs/DECISIONS.md`: a new entry. Old entries stay.
- `docs/MODEL.md`: the line naming `names.json` for franchise (and the game teams line if a count is added): the league is all 32 names.
- `docs/specs/m4-franchise-core.md` (36 pairs, "League"); `docs/specs/m4-franchise-screens.md` (Decision 12, team select color slot, "32 of the 36 names" under F3).
- `docs/GAME_REPORT.md` if the calibration rerun rewrites it. `STATUS.md` with the state after the change.

## Tests and files affected

- `packages/sim/test/franchise/spec-league-pool.test.ts`: a title says "from the 36" (assertions already expect 32).
- "Thunderbirds" appears only as a long string in `prime-time-chunk2.spec.test.ts` and `phone-menus.spec.test.ts` (with its own code table). No file read depends on it, so no change is needed. No test found names the other three.
- `packages/app/test/franchise-front.test.ts` and `m4-screens-design-rules.spec.test.ts` use `teamSlot` by id. Where they assert id-based color they are updated to the new rule, not weakened.
- Expected re-records under A3: `test/fixtures/m2-baseline-digests.json`, `test/fixtures/franchise-season-digests.json` (`soak.ts --count 3 --digests`), `test/game/__snapshots__/cli.test.ts.snap`, `data/game/calibration.insample.json`, `data/game/calibration.json`. App fixtures made from a real league (for example `sideline-run.base.json`, `tackler-timeline.frozen.json`) may need it too; run the suite to find the full list.
- Under B, a drawing fixture that records a real team's colors would differ in color as well as name. None was confirmed. If one does, the allowed difference is exactly the token values of the team's new slot.

## Sequencing, locked and likely to change

A before B: B's coverage test needs 32 names. Each ships alone. Locked: the four removals, the table, display-only mapping, the matchup rule. Likely to change: which nickname sits in which slot, once logos exist.

## Settled by the lead, 2026-12-26

1. F3 seed redraw keeps the chosen team by name (its id can change). Every team is in every league, so the "aren't in this league" sentence has no case left; the fallback for a name that is missing stays safe.
2. The silent restart of a franchise game in progress predates this work and is a separate task.
3. Joseph was told that an exhibition save in progress can't be resumed and a franchise game in progress restarts.
4. Fixtures under A3 are converted by applying the A2 name map to the recorded file wherever the format allows, never by re-running the drawing, so no other pending difference (SR10 73|164, STATUS.md) is folded in.
