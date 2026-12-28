# M2: team colors by name, and road whites

Designer, 2026-12-26. Final, except the silver-at-silver look, which the art-director judges at TC15. Figures are WCAG 2.x, computed by script with DESIGN.md's full method (Machado matrices, clamp); "worst" is the lowest of typical vision and the three simulations.

**Problem.** A team's color comes from its league index, so one team changes color between leagues. The home team also moves to another slot when colors clash, so it changes color between games. The player can't learn who a team is by color.

**Decided (Joseph, 2026-12-26).** A color belongs to the nickname, everywhere. When two teams clash, the road team wears white with its own color on helmet and lettering, and the home team keeps its color.

**Not doing.** No new slots, no change to any fill, trim, end zone or `TEAM_MARKER`. No sim, save or stored-schema change. No dark road kit: Joseph approved white, and the silver figures below hold without one.

## 1. Data

`data/teams/colors.json`: `{ schemaVersion: 1, designed: true, note, colors: { nickname: slot } }`, slot an integer 0 to 7. It follows `data/teams/codes.json` step for step:

- Schema and `parseTeamColors(v, nicknames)` in `packages/shared/display/team-colors.ts`, exported as `./team-colors`. It must stay outside `packages/shared/src`, which the save's code hash covers.
- Loaded in `engine/data.ts`, in no hash. A missing or unknown nickname, or a bad slot, fails the load naming the file.
- `pipeline/game/team_colors.py`, called from `build.py` beside the codes check, exit 4 on a problem.
- Sent once to the UI as an optional `UiData.teamColors` in `ready`. No other message changes.

| Slot | Teams (the first is the one the palette was picked for) |
|---|---|
| 0 orange | Lanterns, Embers, Foxes, Prospectors, Drovers |
| 1 red | Comets, Lumberjacks, Rattlers, Outriders, Thunderbirds |
| 2 cobalt | Herons, Mariners, Anchors, Pilots |
| 3 silver | Otters, Lynx, Quarrymen, Avalanche, Masons |
| 4 black | Smelters, Grizzlies, Badgerhounds, Mustangs |
| 5 purple | Sentinels, Stags, Coyotes, Owls |
| 6 lilac | Loons, Cranes, Cyclones, Wranglers |
| 7 azure | Kingfishers, Gales, Stingrays, Pelicans, Ospreys |

## 2. Lookup and fallback

One UI function, `slotOf(nickname, index)`: the file's slot, or `index mod 8` when the nickname isn't in the file or `teamColors` is absent. Only a hand-made test team or a stored name from older data can reach the fallback; it never throws and shows no message.

Every caller that passes an index or `teamSlot(id)` to a color function passes `slotOf(...)` instead. `fillOf` and `teamPlate` (draftDom.ts) take the nickname too; every caller has it. `teamSlot(id)` stays, as the franchise's fallback index.

## 3. The clash rule

`clashes(away, home)` is true when any of these holds:

1. the same slot;
2. the same hue family, blue (2, 7) or purple (5, 6). Neutral is not a hue, so **silver and black no longer clash**: 10.2 apart in every vision, with opposite rings;
3. a fill luminance ratio under `SWATCH_MIN_RATIO` (1.4, unchanged), in typical vision.

| Home | Road teams that wear white |
|---|---|
| orange | orange, silver, lilac, azure |
| red | red, cobalt, purple |
| cobalt | red, cobalt, purple, azure |
| silver | orange, silver |
| black | black |
| purple | red, cobalt, purple, lilac |
| lilac | orange, purple, lilac, azure |
| azure | orange, cobalt, lilac, azure |

That is 26 of the 64 ordered pairs, and about 39% of games with the table above. In the other 38, both teams wear their own colors. The field ring exception (silver against lilac or azure) is unchanged.

## 4. The road kit

| Part | Value |
|---|---|
| `fill`, `mark`, `pants` | `color.roadWhite` #F4F4F0 (new token) |
| `ring` (outline, lettering), `trim` (helmet) | `TEAM_ROAD_INK[slot]` (new) |
| `endZone` | the team's own `TEAM_END_ZONE` |

`TEAM_ROAD_INK` is `TEAM_MARKER` except in two slots: `#A85018, #C62F2F, #3263D2, #4A5560, #1D1E22, #7A4EBA, #7656B0, #1F6FA8`.

- **Orange #A85018**, because its marker #B85A1E is 4.21 on white and small text needs 4.5.
- **Silver #4A5560**, a darker steel. This is the answer to silver at home, below.

| Check | Result |
|---|---|
| Lettering on white, typical (text 4.5) | 4.89 (azure) or better; worst simulation 4.19 (red, deuteranopia). DESIGN.md already accepts 4.28 there |
| White body on grass (3.0) | 7.78 light stripe, 9.50 dark stripe, worst |
| White body on any end zone (3.0) | 3.59, worst (red, deuteranopia) |
| White body on white paint | 1.02, so the outline does this job: 4.28 or better against `color.line` |
| Ball on a white body | 6.33, worst |
| White body against the home fill, worst | black 15.0, purple 5.05, cobalt 4.33, red 4.19, azure 2.14, lilac 2.10, orange 1.86, **silver 1.46** |
| Road outline against home outline | 2.53 or better in all 26 pairs |

**Silver at home.** The bodies are only 1.46 apart, so the other parts carry it: white pants against steel pants 2.47, and road outline against black outline 2.53 (silver) or 2.94 (orange). For silver on silver the helmets are 2.72 apart; with the mock's #5E6B78 they were 1.95. For orange on the road the helmets are 1.74 apart and differ in hue. In every clash pair either helmet or pants is 2.47 or better.

## 5. Where each color goes

**Rule: a picture of one game wears the matchup kit. A list of teams or of many games shows each team's own color.**

| Place | Color | For a road-white team |
|---|---|---|
| Bug plate and score flash; Pregame, hub, week results, halftime and Final face-offs; tape bars | kit | white, words and timeout pips in road ink |
| Play rail slabs and art, situation slab, split-screen slab, side glyphs | kit | white, words and art in road ink |
| Banner, stop chip, standout plate, team chips, in-game card header | kit | white, words in road ink |
| Win probability plates and card glyph | kit | white, name in road ink. The line and area stay neutral |
| Swatches in one game's line score, box score (franchise too), log | kit | white with the 2 px edge (section 6) |
| Continue's two swatches | kit | the same, so the menu matches the bug it opens |
| Players, routes, zone edges, path ends, tethers | kit (`fieldInk`) | white core, road ink casing. Player labels stay on `color.tag` |
| End zones; drive bar end caps | own `endZone` | unchanged |
| Drive bar band | kit | **road ink, not white**, so the ball's white outline shows on it |
| Clipboard markers | own `TEAM_MARKER` | never white on paper. Shape (O, X) and the key's names tell two alike apart |
| Midfield name | none | `color.midfieldPaint` as today |
| Standings, seeds, schedule, week's game list, bracket, team list, draft, trade, roster, franchise card, champion, no-game hub slab, New franchise | own | own fill, never white |

When both teams share a slot, both end zones and both end caps are one color. The end zone names tell them apart. This is accepted.

**Phones:** the same kit, tokens and rules in every layout. Three-letter codes take the same ink as the name.

## 6. White blocks

- **`darkTier(#F4F4F0)` stays false.** Its light ring would be white on white, so a road block adds a `road` class, which replaces the ring with a 1 px inset ring in the road ink (`currentColor`). The canvas blocks (banner, stop chip, plate) do the same. Keep the existing `dark` class expressions; tests pin their source.
- **Small blocks with no text** (12 px swatch, tape bar) take a 2 px ring in the road ink, because the ring is their only team color. On the clipboard's paper the ring replaces `clipRing` (paper against white is 1.02; the ink is 4.77 or better).
- **Two halves that touch** get a 2 px `color.bg` seam when the road half is white: the face-off diagonal, in every layout. Rail slabs already have `--seam`. White against silver is 1.48 without it.
- **Next to chalk text or white paint,** a white block always has its ring. No chalk text or chalk focus ring goes on a white block.
- **End caps** take their ring from the team's own slot tier, not from the white fill. The road band takes `CHIP_RING.dark`.

## 7. States

| State | What shows |
|---|---|
| `colors.json` missing or bad | the existing data error screen, naming the file |
| Old save or peek | resumes and shows the new colors: they carry nicknames, and color is never stored |
| Existing franchise | teams repaint once, on first open. No notice |

## 8. Acceptance criteria

- **TC1** `colors.json` holds exactly the 36 nicknames in `names.json`, as in section 1, 4 or 5 per slot. The loader and the pipeline each reject a missing name, an unknown name and a slot outside 0 to 7.
- **TC2** Editing `colors.json` changes neither `dataHash` nor the save's code hash, and an existing save still resumes. No file under `packages/sim/src` or `packages/shared/src` changes.
- **TC3** One nickname at two league indexes gets one slot, in quick play and in a franchise, on every surface in section 5.
- **TC4** `clashes` matches the section 3 table on all 64 pairs. The home team always has `teamInk(its slot)`.
- **TC5** In a clash the road team's ink is section 4's for its slot. Otherwise it is `teamInk(its slot)`. `fieldInk` changes only silver against lilac or azure.
- **TC6** By code: each `TEAM_ROAD_INK` on `roadWhite` is 4.5 or better in typical vision and 4.15 or better in the simulations; `roadWhite` is 3.0 or better on both stripes and all eight end zones in all four visions.
- **TC7** By code, in all 26 clash pairs and four visions: body against home fill 1.45 or better (1.85 or better unless home is silver), outline against outline 2.5 or better, and helmet or pants 2.4 or better.
- **TC8** In a clash game, every "kit" row in section 5 shows the road kit and every "own" row shows the own fill, including a list on the same screen as a face-off.
- **TC9** The franchise box score's line score swatches and chart plates agree on all 64 slot pairs.
- **TC10** Every white block has the road ink ring (2 px on swatches and tape bars, on paper too), in the DOM and on the canvas.
- **TC11** A clash face-off has a 2 px `color.bg` seam, on desktop and phone.
- **TC12** On a road-white drive the band is the road ink, and the ball and end caps are visible.
- **TC13** Clipboard markers are each team's `TEAM_MARKER`, never `roadWhite`.
- **TC14** An unknown nickname, or no `teamColors`, uses `index mod 8` with no error.
- **TC15** Screenshots, desktop and 390 px wide, of Pregame, calling, play and Final for red at red, silver at silver, orange at silver and black at silver. The art-director accepts silver at silver at game size.

## 9. Existing tests that change

Found by running 55 color-related app test files against a scratch prototype of sections 2 to 4 (4,329 tests, 33 failures, all below). The prototype did not cover the franchise lookup or section 6's rings and seam. Change only these, to the new rule:

| File | Tests |
|---|---|
| `usability-pass.spec.test.ts` | AC 3: "away %d, home %d: different families and a luminance ratio of at least 1.4" (fails for 3-4 and 4-3); "away is SWATCHES[away mod 8] and home is the first slot from home onward that passes the rule" |
| `player-kit-ink.test.ts` | P8B21 "away %d, home %d" (the 26 clash pairs) |
| `player-spec-draw.test.ts` | P8B21 "fill and end zone are never changed by fieldInk..."; P8B22 "away and home never resolve to one slot, in all 64 pairs"; P8B22 "when the rings differ, one is color.line and the other color.outlineDark..." |
| `team-chip-text.spec.test.ts` | "the fill and text color come from matchupSlots for all 64 slot pairs, including a home team moved off its own slot" |

All are in `packages/app/test`. Any other failure is a bug in the build, or goes back to the lead.

## 10. DESIGN.md delta

- **Team colors:** slots come from `data/teams/colors.json` by nickname, not league index. Replace "Matchup rule (as built)" with sections 3 and 4, and add `color.roadWhite` and `TEAM_ROAD_INK`. State section 5's one-line rule. Text on a team block is the slot's outline color, or the road ink on white. Trim rule 5 (nothing small outshines the paint) excepts the road kit.
- **Contrast checks:** add section 4's figures. "Team against team" gains the road kit case (TC7). Chip edges gain the road ink ring.
- **`docs/DESIGN_HISTORY.md`:** Joseph's 2026-12-26 decision and the old rule. **`docs/DATA.md`:** the new file.
