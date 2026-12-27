# M5b: Second season (systems)

Approved by Joseph, 2026-12-25, with the recommended answers (docs/DECISIONS.md, Second season). Nothing is built. Added the same day with his M8 and M9 approval ("Approve all 15"): career totals and saved teams, both from the first season. Random stream numbers are not yet agreed with M6. Screens: m5b-second-season-design.md. Evidence: docs/research/2026-12-25-second-season-rules-and-data.md ("research").

Numbers are **designed** unless marked **fitted**, **measured** or **arithmetic**.

## Goal

For Joseph, running one team: play season after season with the same franchise, watch players age and new ones arrive, with no end.

## Non-goals

- Contracts, cap, free agency rounds, pick trades (M6 C to F). Scouting, trading during a draft (M7).
- Coaches, job security, record books, Hall of Fame, tickets, stadium, news (M8). This spec only saves what records and the Hall will need.
- Playing old teams (M9). This spec only saves them.
- Hidden potential ratings. Any change to quick play, live sim, calibration or holdout. No calibration import graph file is edited.

## What must exist first

PR 53 (your guy), M5 rosters A to E, M6 A (cut, sign, fill rule) and B (opinions). All are assumed built. None is in this branch today.

## What it costs to have no limit

- Each old season must be shrunk, and players who leave must be deleted.
- Stability has to be proved over long runs (S6), not for one extra season.
- Every later milestone owes an upgrade step for franchises already running.
- With no record books or Hall of Fame until M8, later seasons may feel alike.

## Rules

**Switch.** `settings.seasons`. Absent is off. The app turns it on only after S6 passes. With it off, nothing here runs or is stored.

**Season index.** `season.index` goes up by 1 at rollover. The first season is 0 ("Season 1" on screen). "Class n" is the rookie class that enters index n. Ids, names, schedules and streams work for any n.

**Rollover.** Starts from phase `complete` when the user presses Start on the Season review page, the only confirm for clearing a season. Skipping steps and cutting players ask once on their own sheets. Phases: `complete -> offseason -> regularSeason`.

1. Work out draft order and last season's places.
2. Write the archive. Nothing is dropped yet.
3. Upgrade an old franchise (below). Then add the saved teams to the archive entry: they need ages and stamina, which an old franchise only has from here.
4. The index moves on, so every age rises by 1.
5. Growth.
6. Players leave. New retirement notices.
7. Rookie class joins. Add `lines` into `careers`. Then drop the finished season's data.
8. Rookie draft.
9. AI teams cut and fill, after the supply check.
10. The user gets to a legal roster.
11. Schedule, week 1.

Steps 3 to 6 read the finished season's log, moves and picks, which is why the drop comes last. Steps 1 to 7 are one command and one save. It saves fully or changes nothing. The user sees two counted steps, Rookie draft and Get to 53, with an uncounted What changed page before them. "Skip this step" and "Skip to week 1" are commands too, each all or nothing per saved step. Everything is a pure function of franchise seed, season index, ids and state.

### Archive

Dropped from the finished season: win probability series, box scores, game seeds and digests, schedule, trades, moves, injuries, training log, stat lines once added into `careers`, draft slots, picks and targets. The season being played keeps everything, other teams' play text included (Joseph, 2026-12-20).

| Layer | Holds | Kept |
| --- | --- | --- |
| `history` row | season, champion, user's W-L-T, how it ended (decision 5) | every season, forever, about 100 bytes |
| `archive` entry | final standings rows (W-L-T, points, place, seed), every score, bracket, champion, your guys' lines and star plays for that season, `best`, `teams` | last 30 seasons, at most about 18 KB: 9 as measured before, about 3 for `best` (arithmetic), 6 for `teams` (measured) |
| `careers` | totals for every living player, and for those who left only if they are in a `best` list or lead a career total | living players, then forever |
| `guys` entry | career line of each player he named: seasons, totals, star plays, points trained | forever, about 300 bytes a player |

- `archive` and `guys` store names and positions, because players are deleted.
- **Who gets a `guys` entry:** every player the user has ever named as his project, trained or not. It is created when he is named. Every rollover adds that season's lines for the user's team, wherever he is by then, so a player traded in week 8 keeps his seven weeks. Totals start with the season he was first named, because older lines are already gone. An upgraded franchise can only start with its current project and the players in its training log. `retired` is set when he retires, wherever he plays.
- A finished season shows in Past as soon as its title game ends. The worker builds that row from the live state until rollover stores it.

### Saved from the first season for M8 and M9

A season that rolls over without these can't be rebuilt. They are written whether or not M8 and M9 exist. Full rules: m8-staff-and-history-systems.md (B) and m9-dream-matchups.md (7).

- **`lines`:** running totals and starts for every player with either, added when each regular-season game becomes final. A start is being one of the 11 men on the field for the team's first offensive or first defensive run or pass snap (docs/RULES.md, "Games started"); kickers and punters get none. Playoff games don't count.
- **`careers`:** at rollover, first season, seasons with a line or a start, seasons with 10 or more starts, starts, titles, totals.
- **`archive[].best`:** the season's top starters by overall at each position, as many as start there, with 10 or more starts, and the leader in each stat. Facts, not awards.
- **`archive[].teams`:** all 53 men of the champion and of the team he coached (one team if he won), with ages, stamina and ratings as they stood after the title game. Checked on its own when loading, so a damaged team never stops the franchise opening.
- An old franchise starts `lines` when this ships, so totals say "since Season n". Its first rollover does save the teams of the season just finished.

### Ages

- `born[playerId]` is the birth season (can be negative). Age is `season.index - born`, read only through `ageOf(state, playerId)`.
- Drawn once from seed and id, then **stored**, so a later change to the age file doesn't re-age old franchises. New franchises store it at creation and show ages on the fantasy draft board.
- The fantasy draft AI has **no age term** and ignores retirement notices, because editing draft-ai.json forces a pool re-tune. So the user can always take the younger of two equals. S6 measures what that is worth.

### Ratings and growth

PR 53's rule holds: drafted ratings are never rewritten, and current ratings come through the one effective-players function: drafted + `aged` + `trained` + this season's training log, clamped 0 to 99.

- `growth[playerId] = { aged, trained?, last? }`. Each is one integer per rating, in the order speed, strength, agility, awareness, then the position's skills as `POSITION_SKILLS` lists them. A per-change log was measured at 982 KB a season (research).
- At rollover the training log folds into `trained` and empties. The log's "source" survives as the two columns. The cap and countdown still read training only.
- Trained points are never taken back by a rule. Aging acts on top. The cap is 10 a team, resets each season, unused points don't carry. No off-season training. AI teams the same, and each picks a new project every season.
- `aged` is limited so drafted + aged + trained stays within 0 to 99, so no hidden surplus builds up.
- `last` is the latest off-season's change in the rating as shown, so "90, was 89" is always true.

**Each rollover, per rating, the change is** the sum of:

1. A shape by age. Two groups: physical (speed, agility, elusiveness) declines first, everything else later.
2. A shift by position, checked against the fitted leaving rates. QB, K, P peak latest, RB earliest.
3. A seeded luck draw per player, shared by his ratings, plus a small one per rating.
4. One league-wide centering amount per position and rating: `seasonOneMeans` minus the same mean now, over projected starters at rollover, with last season's training folded in and before growth. This is the rule the research model tested. Every player at the position gets the same amount, so it holds averages and doesn't touch spread. The sum is rounded once.

Weak side of centering: a league that is truly getting better can't exist, and a rating can move for a reason the player can't see. So no screen gives a reason for a change except age. It also works one season late, so the average can sit up to one year's natural drift off season 1. S6 checks that. MODEL.md must mark it.

`seasonOneMeans` is `{ position: [mean per rating] }`, written at the first week 1 and never changed. It must be stored, because the fantasy draft it comes from is dropped, and M6's `needBaseline` holds only overalls.

### Leaving

- **Notice.** A seeded retirement draw by age and position, made one season ahead for every player: at franchise creation for season 1, then at each rollover. Those drawn are stored in `lastSeason`, play the season, and leave at the next rollover.
- Anyone who would pass the hard age limit is always in `lastSeason`.
- **Upgraded franchises** have no notices for the season just finished, so no rostered player retires at their first rollover. That rollover gives the first notices.
- **Unsigned.** A free player at rollover whom no move this season (week 1 on) names has been free all season. He is deleted with no notice.
- Retirement rate: fitted from the research leaving table, pooled, never falling after 30. That table counts unsigned players too, and the unsigned rule removes some again. So the rate is tuned until the two match like for like: of players on a roster this season, by age and position, the share on no roster next season (seeds 100001 up). Counting free players too would push the rate to zero, because the league sheds about as many as each class brings in.
- A player who leaves is removed from `players`, `born`, `growth`, `stamina`, `numbers` and depth orders. For the user's team, name, position and age go into `summary.left`.

**Supply (hard invariant): every team can always reach every position minimum.** Counting players isn't enough, because a few teams can hold two kickers each. So the check runs at step 9, after AI cuts and before the fill, and again before the user acts: at each position, free players must be at least the open minimums of all 32 teams, plus a spare count. Any shortfall is made up with extra free players from the class's own curves. The fill serves every team's minimums before anything else and holds back enough for the user's. AI teams don't keep more kickers or punters than their target. In the research model, half the leagues ran out of kickers or punters. This replaces M6 A's off-season fill-in rule. In season, M6 A's own rules hold.

### Rookies

- **Class n is a pure function of seed, season index and data.** It can be built before season n-1 ends (M7 needs this). Nothing at rollover changes it. Supply extras are separate players.
- **339 players:** 224 drafted, about 115 undrafted. That is the NFL combine's yearly average, and what M7 assumes (its research). Ratings from the pool's curves with per-rating offsets and scale. Ages mostly 21 to 23. Stamina drawn as M5 does.
- Position mix: designed. Reference: the M7 session's count of 2012 to 2020 drafts, unverified here (DL 44, OL 42, CB 38, LB 33, WR 32, RB 23, TE 14, S 13, QB 12, K 2, P 2, about 255 a class).
- Ids `R<n>-<nnn>`, extras `X<n>-<nnn>`. Never reused.
- **Names:** the seed shuffles all first and last name pairs, leaves out the season 1 pool's, and class n takes block n. The list repeats after 21 classes (arithmetic: 9,064 pairs, 1,871 in the pool, 339 a class). So two players can share a name only if they entered 21 seasons apart, which is rare and accepted. Everything is keyed by id. Extras draw from the season 1 pool's names, which no class uses, skipping any a living player holds.

### Draft order and rookie draft

- Research, "Draft order": non-playoff teams first, then playoff losers by round, title loser 31st, champion 32nd. Worst record first in each group. Ties: lower strength of schedule, then the division or wild-card steps run for the worst team, or for teams in different conferences the NFL's third list (research). The game has only the first two lists, so the third is new data in playoffs.json. Where the wild-card steps first cut each division to its best team, this cuts to its worst. Then tied teams rotate each round. Coin toss seeded.
- 7 rounds. `draft.slots` is an explicit list of owners, so M6 and M7 can change owners.
- The existing draft room and `runDraft`, with `maxPicks`. The board is this season's class only.
- **No position limits or completion rules.** Every class player is legal. Each row says where he would stand on the user's team today (`depthRank` and the count).
- AI picks with its style and misreading plus a designed age bonus. What a player will be at his peak is never shown. Trading is closed during the draft until M7 B.
- Auto-pick's reason adds "best, counting age", used when the age bonus changed which player was taken.
- Undrafted players and extras become free players.
- **Numbers:** a player gets a jersey number when he is drafted or signed (stream 29). While a roster is over 53, no free legal number is allowed: he plays without one until cuts free it, and every player has one by week 1.

### Rosters

- M6 A's cut, sign and fill rule, with up to 90 and over a position maximum allowed until week 1.
- After the draft, every AI team cuts and fills to 53 within limits **before** the user acts, so their cuts are free to him. Teams go in round 1 order.
- In the off-season the fill rule values a player at overall plus the designed age bonus. Without it AI teams cut their rookies.
- **Week 1 is blocked only** while the user is over 53, short at a position minimum or over a position maximum. The game names what is wrong. Under 53 is allowed, as in M6 A. So once a season starts, the existing roster limits hold everywhere.
- **"Fill it for me", auto and skip never cut your guy.** Only the user can.
- He starts with about 60 less retirements, so cuts about 3 or 4 (arithmetic).
- Trades and signings open when the draft ends and then follow M6 A.

### Trade AI

- Value gains a designed **age multiplier** by age and position, 1.0 in the middle. A player in `lastSeason` uses a lower one: this season only. Without this the user trades every 31-year-old for an equal 23-year-old for free. It is the age input M6 B left open.
- `createsNeed` measures against `needBaseline`, each team's starter means at the last week 1. Today it uses the fantasy draft.

### Your guy

- Injury protection ends when seasons are on: `projectProtected` reads `settings.seasons`. A franchise in mid-season when this ships stays protected until its rollover.
- Decline has no special rule. If age drops him from 90 to 89, star plays stop and training can win them back.
- **The chase runs across seasons.** The sim returns trainings to 90 (`90 - rating`) and trainings left this season, and no longer calls 90 out of reach. It promises nothing about what age will do.
- With notice, the hub says it is his last season. When he retires the project clears at rollover, his career line stays, and the screen offers a new pick. Cut or traded: PR 53's rules.

### Old franchises

A franchise finished under any earlier build can start an off-season. There the missing switches turn on (seasons, depth, rotation, injuries, moves, opinions, training), and missing fields are drawn: `born`, stamina, `needBaseline`, and `seasonOneMeans`, computed from the drafted rosters and drafted ratings before the picks are dropped. The worker says which systems it will gain. Until then it plays byte for byte as before. A franchise in mid-season finishes that season first.

This amends M5's "franchises already started finish without M5" from their second season, and M6's "they never get a switch later". Proposed for every later milestone: **new systems arrive at the next off-season, never mid-season.**

### Schedule and streams

- `generateSchedule` with the new index and last season's places. Rotations repeat every 12 seasons.
- Streams, **proposed, not agreed** (M6 has 16 to 23, M5 13 to 15): 24 starting age, 25 growth, 26 leaving, 27 rookie class and name order, 28 draft tie toss, 29 off-season numbers, 30 and 31 spare.
- Already keyed by season: schedule, game seed, coin toss. `tradeNumbers` counts the trade log, which now empties, so it adds the season when the index is above 0.

## Milestones

Each ships alone, headless until S5. S2 without S3 only runs headless.

### S1: rollover and archive (same rosters, no aging)

| # | Passes when | Fails if |
| --- | --- | --- |
| S1.1 | A finished franchise rolls over and plays seasons 2 and 3 to a champion. | An error or refused save. |
| S1.2 | The schedule follows the new index and last season's places. | Season 1's schedule repeats. |
| S1.3 | `history` has one correct row per finished season, and `archive` the last 30. A fixture at 35 seasons keeps 35 rows and 30 entries. | A wrong champion or record, a lost row, a 31st entry. |
| S1.4 | Nothing on the dropped list is left, and no archive entry needs a deleted player to read. | Left over, or a dangling name. |
| S1.5 | A fixture at season 200 rolls over, saves, loads and plays week 1. | Any error, or a repeated id. |
| S1.6 | The same seed and actions give identical bytes, with a save and load at any point. A rollover that fails leaves the state as it was. | Bytes differ, or a half rollover. |
| S1.7 | With `seasons` off, committed season digests are unchanged. | Any change. |
| S1.8 | `lines` equal the sum of `playerBoxScore` over the season for played, Auto and simmed games. After 5 seasons with trades, cuts and retirements, `careers` equal a separate counter. (M8 B1, B2) | One player off. |

### S2: ages, growth, leaving, supply

| # | Passes when | Fails if |
| --- | --- | --- |
| S2.1 | `ageOf` rises by exactly 1 a rollover and doesn't change when ages.json changes on an existing franchise. | It moves. |
| S2.2 | Over 8 new leagues each position's mean age is within 1.0 of the research table. | Outside. |
| S2.3 | Current rating equals drafted + aged + trained + log, clamped. `players` ratings are never rewritten. | A mismatch or rewrite. |
| S2.4 | Folding the log at rollover changes no current rating by itself. | Any rating moves. |
| S2.5 | All players at one position get the same centering amount. | Two differ. |
| S2.6 | A new franchise has `lastSeason` at creation. Every player removed by retirement was in it all season. Every other removal was free all season. | Anyone else vanishes. |
| S2.7 | A rating at 99 that drops 2 shows 97, and `last` says -2, also with trained points on it. | The shown change and the real one differ. |
| S2.8 | Saved teams pass M9's A1 to A7. | Any fails. |

### S3: rookie draft and to 53

| # | Passes when | Fails if |
| --- | --- | --- |
| S3.1 | Class n built during season n-1 equals the class drafted, field for field. | Any difference. |
| S3.2 | Over 60 rollovers no id repeats, and no two living players who entered within 20 seasons of each other share a name. | One does. |
| S3.3 | Hand fixtures give the NFL order: ties in one division, in one conference, across conferences, three-way, and the rotation. | Any pick wrong. |
| S3.4 | 224 picks, only class players, pausable at any `maxPicks` with the same result. | A veteran on the board, or results differ. |
| S3.5 | After the draft every AI team is at 53 within limits before any user move. | One is not. |
| S3.6 | A user over 53, short at a position or over its maximum can't start week 1 and is told why. Under 53 can start, save and load. | Either fails. |
| S3.7 | Fill, auto and skip never cut the current project, over 1,000 random rosters. | Once. |
| S3.8 | AI teams keep on average at least 4 of their 7 rookies to week 1. | Fewer. |
| S3.9 | Closing and reopening after any rookie pick loads. | `badSave`. |
| S3.10 | Over 100 franchises x 60 rollovers, every team can reach every position minimum, including fixtures where every kicker retires and where ten teams hold two kickers. | One can't. |

### S4: your guy, trade age, old franchises

| # | Passes when | Fails if |
| --- | --- | --- |
| S4.1 | With seasons on the project can be injured. A mid-season old franchise still can't have him hurt. | Either wrong. |
| S4.2 | Every player ever named has a `guys` entry matching the sum of his lines for the user's team from the season he was first named, over three seasons with a named-but-never-trained player, a switch, a trade and a retirement. A retired project clears. | A missing player or wrong total. |
| S4.3 | Trainings to 90 equals `90 - rating` at any season-cap state. | "Out of reach", or a wrong count. |
| S4.4 | Two bots against a no-trade control, median of 100 seeds, bands set before the first run. Old-for-young, after two rollovers: at most 2.0 points of mean starter overall ahead. Young-for-old, which buys retiring stars every season for five: at most 2.0 ahead at any week 1. | More. |
| S4.5 | `createsNeed` uses the last week 1. | It uses the fantasy draft after rollover. |
| S4.6 | A finished save from each earlier build (M4, PR 53, M5, M6 A and B) loads, rolls over, retires no rostered player and plays a season. | Any refusal, error or retirement. |
| S4.7 | A mid-season old save finishes its season byte for byte as before. | Any difference. |

### S5: screens

Flows and screen criteria (SS1 to SS15) are in the design spec.

| # | Passes when | Fails if |
| --- | --- | --- |
| S5.1 | Every item under "What the screens need" is read from a worker reply. | The UI works out a rule itself. |
| S5.2 | Closing the app at any off-season point reopens the same place. | Progress lost. |
| S5.3 | An older build refuses a rolled-over save with a message. | It loads it. |
| S5.4 | A rollover finishes within 2 s in the worker, p95 on the PERF.md machine (designed, unmeasured). | Slower. |

### S6: balance gate and playtest

Bounds are committed before the first run. Tune on seeds 100001 up, check on 1 to 100, everything on. A failure is fixed in data, never by moving a bound or flattening variance. A second failure goes to Joseph.

Runs: ratings-only with moves, 100 franchises x 60 seasons (time unmeasured). With no records, its draft order is by roster strength, as in the research model. With games, 20 x 10 (about 27 minutes on one core, arithmetic) plus 4 x 30 (about 16).

Roster figures compare every season from 2 with season 1 of the same franchises:

| Figure | Bound |
| --- | --- |
| Mean starter overall | within 0.7 each season; each position within 1.5 |
| SD of starter overall | within 20% |
| Stars (starters 90+ in a star rating) at week 1 | 0.8 to 1.5 times season 1 (the model peaked at 1.41) |
| Players 90+ overall | at most 8 a league on average (the model peaked at 6.1) |
| Team spread (SD of team starter mean) | 1.2 to 2.4 every season, average over leagues (**at risk**: season 1 about 1.9, the model fell to between 1.4 and 1.6) |
| SD of team win percentage (games runs) | within 0.02 of season 1, seasons pooled (the model: 0.149, then 0.141 to 0.163) |
| Mean age | within 1.0 |
| Drift: seasons 41 to 60 pooled against 11 to 30 | starter average within 0.3, stars within 10% |

League figures per team-game, 20 x 10, seasons 2 to 10 pooled, and each season at twice the band: points 0.7, yards 6, turnovers 0.1, sacks 5%, interceptions 5% (**likeliest miss**, the model reached +11% with 4 leagues), 20+ yard runs and catches 5%, 50+ yard field goals 15%.

Titles, from season 5 on in both games runs (224 champions, arithmetic), with intervals:

- Repeat champions: 2% to 15% of title defences. Random is 3%, the NFL 2 of 24, the model 4 of 36.
- `sharp` styles' share of titles: 20% to 50% (they are 22.7% of teams and took 42.8% of season 1 titles).

| # | Passes when | Fails if |
| --- | --- | --- |
| S6.1 | Both tables and both title bands hold. | One is outside. |
| S6.2 | No crash, illegal roster or supply breach in any run. | One. |
| S6.3 | Season-end saves in the 30-season games run are at most 6 MB. A fixture with full history, archive and a new project every season grows at most 2.5 KB a season from season 31 to 60 (0.5 before career totals were added). | Larger or faster. |
| S6.4 | The report gives: the 1-seed champion share with interval and NFL comparison (10 of 27), how the draft log's early `bestPlayer` backup QB reads, and the title edge of a user who drafts young against auto. | One is missing. |
| S6.5 | Joseph plays two off-seasons and signs off. MODEL.md, DATA.md, RULES.md and PERF.md are current. | Otherwise. |

## Save changes (approved 2026-12-25)

All optional, `schemaVersion` stays 1. Old builds refuse a rolled-over save, as M6 A already accepts.

```
settings.seasons?: boolean
born?:           { [playerId]: int }                                   // 24 KB measured
growth?:         { [playerId]: { aged: int[], trained?: int[], last?: int[] } }  // 98 KB measured
seasonOneMeans?: { [position]: number[] }                              // under 1 KB
needBaseline?:   { [teamId]: { [position]: number } }                  // about 4 KB, shared with M6 D
lastSeason?:     playerId[]                                            // about 1 KB
offseason?:      { step: "draft" | "roster" }                          // shared with M6 D
summary?:        { left: [{ name, position, age, reason }], rookies: int, cut: int, gained?: string[] }  // under 2 KB, this season only
history?:        [{ season, champion: teamId, wins, losses, ties, ended? }]  // about 100 B a season, forever
lines?:          { [playerId]: { starts, totals: int[][] } }            // this season only, about 50 KB
careers?:        { [playerId]: { since, seasons, starterSeasons, starts, titles, totals, name?, position? } }  // about 0.12 MB
archive?:        [{ season, standings, scores, bracket, champion, guys, best, teams }]  // up to 30, at most 18 KB each
guys?:           [{ playerId, name, position, seasons, line, starPlays, trained, retired }]
phase:           adds "offseason"
draft:           from index 1 on holds that season's rookie draft
```

Season-end size with everything through M6 (arithmetic from research and the M8 and M9 specs; without the M8 and M9 fields season 30 was 5.3 MB):

| End of season | Size |
| --- | --- |
| 1 | about 5.2 MB |
| 10 | about 5.4 MB |
| 30 | about 5.7 MB |

After 30 it grows by about 2 KB a season, mostly career totals of players who left. A user who switches project every week could add up to 3 KB a season (arithmetic). The test budget goes from 5 to 6 MB (`H5_MAX_BYTES`, our own number). Claim only what S6 tests.

Rejected: dropping AI games' play text (saves about 2.6 MB, Joseph said no). A storage record per season (cleaner, bigger change; revisit if saves feel slow).

## Data

New files in data/franchise, in the franchise data hash, not the single-game one.

| File | Holds | Label | Source, license |
| --- | --- | --- | --- |
| ages.json | age mix by position | fitted 2016-2023 | nflverse weekly rosters, CC-BY 4.0 |
| leaving.json | retirement rate, hard age limit, spare counts | mixed | same |
| growth.json | age shapes, position shifts, luck | designed, shifts checked against leaving rates | none |
| rookies.json | class size, mix, offsets, scale, ages | designed, tuned on seeds 100001 up | none |
| age-value.json | draft and fill age bonus, trade age multiplier | designed | none |

A new `pipeline.age` step builds the fitted files. Aggregates only, no names or player rows. 2024 and 2025 are never opened. Add the DATA.md and license rows and the app's credit. No new dependency or paid source.

## Code that must change

Checked in this branch. M6 A will already have changed the roster checks.

| Where | Change |
| --- | --- |
| shared/franchise.ts, franchise-schema.ts | `offseason` phase; every new field (the schema is strict); `AutoPickReason`; new error codes; data file types |
| new franchise/rollover.ts, ages.ts, growth.ts, leaving.ts, rookies.ts, archive.ts | the rules above |
| streams.ts | 24 to 29 |
| league.ts `createFranchise` | `born` and `lastSeason` when seasons are on |
| save.ts `inconsistency` | rosters no longer equal drafted picks; `offseason` with picks left is legal; skip the `draftSlot` owner check from index 1 |
| save.ts `rosterShapeProblem` | no size-equals-slots check; a missing number is allowed in the off-season only |
| save.ts `seasonShapeProblem` | off-season has no schedule, results or playoffs (today refused: "with no schedule") |
| save.ts `bracketMismatch`, `ruleMismatches` | skip in the off-season |
| trade.ts `outOfLimits` | in the off-season, no maximum and no 53 until week 1 |
| trade.ts `tradeWindow`, `build` | open after the rookie draft (today any other phase reads "postseason"); stop calling `draftedBy` for the baseline |
| draft.ts `openWork`, `fullBoard` | class-only board (today: every unrostered player) |
| draft.ts `positionRules`, `cannotFinish`, `checkDraft` | no limit or completion rules for a rookie draft |
| draft.ts, every `phase === "draft"` guard (`draftOpen` and others) | also accept the off-season's draft step |
| draft.ts `closeWork` | a rookie draft ends in AI cuts, not schedule and `regularSeason` |
| draft.ts `draftView`, `autoPickPreview` | `userPicksMade` counts picks, not roster size; rows carry age; the age reason |
| draft-order.ts | rookie slot builder; fantasy snake unchanged |
| draft-ai.ts `scoreBoard` | age bonus for rookie picks only |
| tiebreak.ts, playoffs.json and its schema | order by worst; the cross-conference list |
| trade-ai.ts `RatedPlayer`, `baseValue`, `aiAnswer` | age multiplier; `needBaseline` |
| season.ts | write `needBaseline` every week 1, `seasonOneMeans` at the first |
| app engine/franchise.ts, protocol.ts, messages.ts | commands: start off-season, draft, skip step, skip to week 1, fill, start week 1; season view carries the step |
| M5 injuries, PR 53 training | `projectProtected` reads the setting; fold the log; `guys` entries; effective players adds `growth`; trainings to 90 |

## What the screens need

- Season review: champion, record, his line, what will be cleared, systems an old franchise gains. Two other sheets ask once: skip steps, and cut marked players.
- What changed: his player first, rises and falls by overall change (`last`), `summary.left`, notices, draft place and why.
- Age and the last-season flag on every card, board and roster row, season 1 included.
- Rookie draft: class rows with where he'd stand, auto-pick's reason. No "Extra" confirm.
- Get to 53: count, what blocks week 1, what fill would cut (never your guy), AI cuts now free.
- Past: `history` rows including a just-finished season, `archive` entries, `guys` entries.
- Week 1 lines: `summary`. Your guy: trainings to 90 and left this season.

## Edge cases

- The user's only kicker retired: a free one is held for him.
- Skip everything: auto-draft, fill, week 1.
- Fewer than 53 after heavy retirement: allowed.
- No jersey number free above 53: he has none until cuts, as above.
- The project is cut, traded or retires, or nobody is eligible: pick again or none.
- A retiring player is traded: notice goes with him.
- A signed-then-cut free player isn't "unsigned all season" and gets one more year.
- Six rookies at one position: allowed until week 1, then he has to cut or trade down to the maximum.
- An archived champion or guy whose players are long gone: names are stored.
- A league the schedule formula doesn't cover (small test leagues): rollover refuses, as season play does.

## Dependencies: what each session must be told

| Session | Tell it |
| --- | --- |
| PR 53 and M5 | Aging is net columns in `growth`, not log entries with a source. The log folds into `trained` at rollover. "Out of reach this season" no longer ends the chase. `projectProtected` reads `settings.seasons`. Old franchises get M5 from their second season. |
| M6 | Proposed streams 24 to 31 (needs a yes). Read age with `ageOf`. `needBaseline` and `offseason` are created here. Position maxima can be exceeded in the off-season, not from week 1. Old franchises get switches at rollover, so C to F each need an upgrade step. G4's 5 MB becomes 6. The off-season supply check replaces its fill-in. Re-sign and Free agency go between What changed and the draft. |
| M7 | Class n is a pure function of seed, index and data: 339 players, ids never reused. `draft.slots` lists owners; `runDraft` takes `maxPicks`. Ratings stay public in the rookie draft (Joseph, 2026-12-25, PR 60), so nothing here hides or reveals them. Trading during the draft stays closed until M7 B opens it behind its own switch. M7 needs one stream, from 32 (proposed). |
| M8 | `history`, `archive` and `guys` are all that survive of old seasons. |

## Locked and likely to change

Order: S1 to S6. **Locked:** determinism, drafted ratings kept, one effective-players function, calibration files untouched, `resolvePlay` decides, old franchises unchanged until their off-season, no season limit, champions and records kept forever. **Likely to change:** every designed number, the growth curve, class mix, the 30-season detail window, stream numbers.

## Decisions for Joseph

Screen decisions are in the design spec.

| # | Question | Recommend | Weak side |
| --- | --- | --- | --- |
| 1 | Approve the save fields, including the champions list? | Yes | Older builds can't open a rolled-over save. |
| 2 | Test budget 5 to 6 MB? | Yes | The whole save is rewritten each time, and it gets bigger. |
| 3 | Keep old-season detail for 30 seasons, then only champion and record? | Yes | Season 31 loses season 1's scores and bracket. |
| 4 | Old franchises catch up at their next off-season, and so for every later milestone? | Yes | Every milestone owes upgrade steps and tests. |
| 5 | Keep "how the season ended" (missed, lost in round n)? You asked for champion and record only. | Yes | A field you didn't ask for. |
| 6 | Leave the fantasy draft AI blind to age and notices? | Yes for now | You can always take the younger of equals. |
| 7 | Hold league averages with a hidden league-wide adjustment? | Yes | A rating can move for a reason you can't see. |
| 8 | Ask the browser for persistent storage and warn about Safari's seven days, as a small separate fix? | Yes, it protects today's saves too | It doesn't promise to lift the seven-day rule. |

## Open questions

- Can teams stay as far apart as in season 1? The model says no: spread falls by about a quarter, then holds. Win percentages barely moved, so the proposal accepts it. If real play feels too even, the lever is how much teams misjudge players.
- Streams 24 to 31 are not agreed with M6.
- The class mix counts and the 339 are the M7 session's (PR 60) and weren't re-run here. The research model used 256 rookies a class, so offsets need a re-tune at 339.
