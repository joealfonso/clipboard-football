# M5 rosters: systems (Franchise)

Draft, 2026-12-25. Approved by Joseph on 2026-12-25 with the recommended answers (docs/DECISIONS.md, M5). Screens: m5-rosters-design.md. PR 53: m5-your-guy-systems.md and m5-your-guy-design.md.

## Goal

Joseph's franchise roster matters every week: backups play, players get hurt, he sets who starts.

## Non-goals

Aging, a second season, free agency, injured reserve, in-game substitution control, body parts, medical choices, a hub row, any lasting rating change outside PR 53's `training` log. Calibration, quick play, live sim and holdout are untouched.

## Rules for every milestone

- **Switches:** `settings.roster` holds `depth`, `rotation` (with stamina) and `injuries`. Absent is off. The app turns them on, for new franchises only, at E. Tests turn them on explicitly.
- **Old saves** finish with all three off and play byte for byte as before.
- **Pinned files:** none in the calibration import graph (`a9-pinned.test.ts`) is edited, including `loop/play.ts`, `loop/requests.ts` and `engine/*`.
- **Determinism:** new streams `stamina` 13, `rotation` 14, `injury` 15 (M6 must not reuse them). Rotation and injuries are pure functions of the game seed, the run so far and the pre-game state. They never draw from the game's rng.

**Order:** PR 53 T1 to T3, then A, B, C, D, E. A to D merge with the app's switches off. Without PR 53 approval, A to D still work.

## A: depth chart

The user orders any position between games. AI teams stay best by overall. Listed players keep their order; an unlisted newcomer goes ahead of the first listed player with a lower overall. Traded-away and injured players are skipped, and return to their places. Team and unit averages on screen use the men who will play this week, so the number drops when a starter is out. The trade baseline (`createsNeed`) stays by overall at the end of the draft.

Files: new `franchise/depth.ts`; `games.ts`, `save.ts`, shared `franchise.ts` and `franchise-schema.ts`, app worker messages.

| # | Passes when |
| --- | --- |
| A1 | A swapped starter shows in the on-field lists of the next simmed or played game. |
| A2 | With no `depth`, or the switch off, records equal today's. |
| A3 | A traded-away id is skipped without error; a newcomer lands by the rule above. |
| A4 | A change during a game in progress returns `gameInProgress`; a wrong position or not your player returns a typed error. State unchanged. |
| A5 | Order survives save and load. |
| A6 | With a changed order, or a starter out, the averages equal the mean of the men listed to start. The trade baseline does not move. |

## B: rotation and stamina

The franchise runs its own loop over `startGame`, `stepGame` and `recordOf`. Before each dead ball, and before the call request, it reorders each pool so those on the field come first. `loop/session.ts` gets one optional hook, so the lineup shown is the lineup that plays. QB, K and P never rotate. Draws are keyed on game seed and `run.inputs`, so a replayed dead ball picks the same players.

**Stamina** (designed, 0 to 99) is drawn once from seed and id and **stored**, since a later code change to a derivation would alter old franchises. A player's share is `slot share x (1 + 0.15 x (stamina - 50) / 50)`, capped at 1, fitted to the position's on-field count and centered on the slot share.

**Tired dip** (designed): from snap `30 + stamina / 3`, 1 rating point per 10 snaps, at most 3, offset so the league average is unchanged. Engine ratings only, never card ratings, so a 90 stays a 90. Joseph will not see the dip; he will see who is on the field.

**Slot shares** are fitted by usage rank from team-games with no announced injury at that position, so injuries are not counted twice, then scaled to the game's on-field counts. Measured: leaving those games out moves no slot by more than 0.03.

**Level of play** (ruling after review, 2026-12-25): resting starters puts lower-rated units on the field than the fitted baseline assumes, though real NFL rates already include rotation. A league-wide offset per position, the same for every man and team, brings the mean on-field engine rating back to its level without rotation. Engine ratings only; cards never change. It is measured on tuning seeds and re-measured at E with injuries on.

Files: new `pipeline/roster.py`, `franchise/{lineup,loop}.ts`, `data/franchise/snap-shares.json` (fitted), `roster-play.json` (designed); `pipeline/licenses.py` (rosters row), `season.ts`, `playoffs.ts`, `games.ts`, `streams.ts`, `loop/session.ts`, shared types, app engine.

| # | Passes when |
| --- | --- |
| B1 | A do-nothing lineup gives `playGame`'s record. A session with no hook is unchanged. |
| B2 | Over 8 drafted leagues, each depth slot's mean share is within 0.03 of target. |
| B3 | In one slot, stamina 80+ averages more snaps than 20 or less. Healthy QB1, K and P never sit. |
| B4 | Each call request's lineups match that snap's on-field list for the package. |
| B5 | Save mid-game and resume: same record. A week's results don't depend on game order. |
| B7 | At any roster size from the engine's minimum to the maximum, each man's share is within 0.05 of his slot's target, except where common formations make that impossible. |
| B8 | Removing a man mid-game changes no other man's draw. |
| B6 | The dip leaves card ratings unchanged; its league mean is 0 within 0.03 points (tightened from 0.1 on 2026-12-25: with no offset at all the mean is only 0.094 off, so 0.1 could not fail). |

## C: injuries

On each run or pass snap, each player on the field except K and P may be hurt. The draw is keyed on game seed, play index and player id and read from play events, so a game's injuries can be rebuilt from its record.

- **The play stands**, since `resolvePlay` already decided it. The hurt player, a QB included, leaves from the next dead ball and the next in depth takes over.
- He returns after 4 dead balls (designed) or is done for the game.
- **Games out** counts his team's later games, playoffs included, byes not. Games left is derived from his current team's final games since.
- **No empty positions:** if a position would fall under the engine's minimum, the hurt player with the fewest games left (ties by depth) plays hurt, 8 rating points down (designed). If hurt again, the longer absence applies.
- **Stamina link** (designed): rate `x (1 + 0.2 x (50 - stamina) / 50)`, centered on the fitted rate.

Files: new `franchise/injuries.ts`, `data/franchise/injury-rates.json` (fitted); B's loop, `save.ts`, shared types, worker messages.

| # | Passes when |
| --- | --- |
| C1 | Over 20 seasons, injuries per 1,000 run and pass snaps are within 15% of fitted at every position (about 460 quarterback events, so 10% would fail by chance), and same-game return within 5 points overall. No K or P is hurt. |
| C2 | A fixture QB hurt on play N is out on N+1 and the backup is in. A return puts him back. |
| C3 | A played game, its replayed answer log and an identical simmed record store identical injuries. |
| C4 | An out player is on no field for his next games-out games, byes not counted, playoffs included. |
| C5 | With all four S hurt (3 needed), no `badPlayers` error, and the right ones play hurt. |
| C7 | With the project protected, he is never hurt over 20 seasons, and every other player's draws are the same as without protection. |
| C6 | Save mid-season or mid-game and resume: same injuries and champion. |

## D: trade values

With rotation on, the flat `need.starter` / `need.bench` (0.35) give way to an expected snap share per position and depth slot, from the two fitted files, including the chance players above are out. With it off, today's values apply.

An injured player's value is multiplied by the fraction of the team's remaining regular-season games he can play; out for the year is 0. The answer carries share and fraction. `requiredMargin` is retuned on simulated leagues.

Files: `trade-ai.ts`, `trade.ts`, `trade-ai.json`, shared types.

| # | Passes when |
| --- | --- |
| D1 | A hand fixture of the trade in DECISIONS.md is refused: an AI team's starting OL (60) for your backup QB (67). Seed 7 itself no longer builds those rosters (checked 2026-12-25; the draft AI was tuned since), so the fixture carries the test. |
| D2 | A season-out player offered for a healthy equal (same overall and position) is refused. |
| D3 | G5 holds: of 1,000 random offers, none accepted lowers the AI's model value. |
| D4 | Switches off: every answer equals today's. |
| D5 | Report accepted starter-for-bench offers on seeds 7 and 11, before and after (2026-12-04, older draft: 224 of 11,127; 156 of 11,524). |

## E: turn on and balance gate

The app turns all switches on for new franchises. Standout centering is tuned once, with training, rotation, stamina and injuries on, on seeds 100001 up. In these franchises AI training starts week 1 even if the user names no project, so one set fits. `kit.ts` picks the set and keys its cache on it:

| Franchise | Centering |
| --- | --- |
| Neither | `pool.json` |
| Training only (old save) | `training.json` (PR 53) |
| M5 on | `roster-play.json` |

Check: seeds 1 to 20, full regular seasons, standouts on, all on against all off. Tolerances (designed) are committed before the first run. A failure is fixed in data on tuning seeds, never by moving a bound.

| League figure | Allowed difference |
| --- | --- |
| Points; yards; turnovers per team-game | 0.7; 6; 0.1 |
| Sacks, interceptions, 20+ yard runs and catches | 5% each |
| 50+ yard field goals made | 15% |
| Home win rate; margin SD | 0.03; 0.7 points |
| Tagged star plays per game | -20% to +70% (decision 4) |

| # | Passes when |
| --- | --- |
| E1 | The table passes, and M4's A6 bounds hold with all on. |
| E2 | The calibrated 10,000-game baseline is byte-identical; pinned tests pass untouched. |
| E3 | Old saves, and new franchises with switches off, match the committed season digests. |
| E4 | A full season save is at most 5 MB (in PERF.md); a simmed week stays within the 500 ms p95 worker budget (the throwaway rotation loop cost about 20% more time a game). |
| E7 | Every session call in the app passes the lineup hook when rotation or injuries are on; a test fails if one is missed. |
| E5 | playtester: 100-franchise soak, all on, no errors; report play-hurt games and lost QB1s per team. |
| E6 | MODEL.md, DATA.md and DECISIONS.md are current; the app shows the data credit. |

## Save change (needs approval)

All optional; `schemaVersion` stays 1.

```
settings.roster?: { depth, rotation, injuries: boolean }
depth?:    { [position]: playerId[] }          // user's changes only
stamina?:  { [playerId]: 0..99 }               // written at creation
injuries?: [{ playerId, gameId, week, gamesOut }]   // gamesOut >= 1
```

PR 53's `training` field is approved on its own, in its own spec: a yes to one is not a yes to the other. Its log entries carry a source (training now, aging later).

Loading refuses unknown ids, an injury in a game not final, and out-of-range values. Nothing derived is stored. New sim code changes `codeHash`, so after an update a franchise game in progress restarts from kickoff once and a half-played quick game can't be resumed. The season is safe. If Joseph approves the defensive timeout fix the PR 53 session raised (`loop/play.ts`), ship it with B so this happens once.

## Data

| Part | Label | Source, license |
| --- | --- | --- |
| Slot shares | fitted 2016-2023 | nflverse participation (CC-BY-SA 4.0), weekly rosters (CC-BY 4.0) |
| Injury rate, same-game return, games missed (season end counts as "at least n") | fitted 2016-2023 | play-by-play text (CC-BY 4.0), the two above |
| Stamina, dip, hurt penalty, return delay, severity, centering | designed | none |
| Injuries as a system; trade slot shares | mixed | |

The two fitted files are offered under CC-BY-SA 4.0. Credit: "NFL NextGenStats via nflverse" for 2016 to 2022 and "FTN Data via nflverse" for 2023. No new dependency or paid source; no Pro Football Reference snap counts.

Measured (pipeline.roster, 2016-2023, reviewed 2026-12-25): about 1.0 announced injury per 1,000 player-snaps on run and pass plays, 59% back the same game (the first rough count said 55%). Of those not back, about 30% miss no later game. The out-for-season share is real: 282 of 293 such players (2019 on) were on a reserve list. Practice and post-game injuries are missing, so real absence is higher. A 2024-2025 comparison is report-only, one counted run, only with Joseph's go-ahead.

## PR 53 interaction

- **The user's current project can't get hurt** (Joseph, 2026-12-25), behind `projectProtected` in `roster-play.json`, true until the second season exists. No injury is drawn for him from the first game after he is named, and the draws of others don't change. A player already hurt can be named; he heals as usual and can't train while out. AI projects can get hurt and don't train while out. Changing the project is refused during a game in progress. Its session agreed on 2026-12-25 to the shared log, the save shape, no training while hurt and one final re-tune. It also agreed to the week 1 AI start in new franchises, and to slice B changing its bench copy and adding expected snaps. A project who sits plays makes fewer star plays than PR 53's 17-game figures, so those are not reused in copy or tests.
- Automatic depth follows trained overall; a user order does not move.
- Bench projects now get snaps, changing its "no stats" edge case.
- Its branch is changing eight app files, so M5's screens are built after it merges.
- T3 should ship before E, or old saves' `training.json` centering is never tuned.

## Edge cases

- **Bye:** depth edits allowed; games out unchanged.
- **Playoffs:** every rule applies, title game included.
- **Traded injured player:** stays hurt; differing byes can shift his return by a week.
- **Injury on a play wiped out by penalty:** still happens.
- **Restarted or abandoned user game:** same seed, but different calls can give different injuries. Accepted.
- **Standouts off:** the rest works.

## Locked and likely to change

Locked: determinism, pinned files, `resolvePlay` decides, old saves unchanged, K and P never hurt. Likely to change: every designed number.

## Decisions for Joseph

The screens' own decisions are in m5-rosters-design.md.

1. **Approve the save change?** Recommend yes. Weak side: old franchises never get M5.
2. **A small second season with aging, ahead of contracts and money?** Recommend yes (a roadmap change, own spec; the M6 session recommends the same). Rookies and retirements need cuts and signings, so M6's roster moves come first: M5, roster moves and varied trade answers, second season, then contracts. M5 stores no age; it can come from seed and id then. Weak side: contracts wait, and without young players added the league only gets older, so that spec needs some.
3. **Can your guy get hurt?** Settled: not for now (docs/DECISIONS.md). Turn it on with the second season.
4. **Accept up to 20% fewer star plays before training?** Recommend yes (measured stand-in: 13% fewer). Centering restores how often big plays happen, not who gets the tag, since elite starters sit more. Weak side: stars feel quieter.
5. **Does one-player training replace the roadmap's "drill one unit"?** Recommend yes. Weak side: no unit-level choice.
6. **No in-game substitutions?** Recommend yes. Weak side: you can't rest anyone mid-game.
