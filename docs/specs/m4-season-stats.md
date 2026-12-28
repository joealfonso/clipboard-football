# M4: Season stats and league leaders

Status: approved by Joseph, 2026-12-25. Build S1 and S2 now, hold the S3 screens until M5's rotation merges. `linesFrom` is approved.

Joseph, 2026-12-25: "build the stats, move the news feed to M8" (docs/DECISIONS.md). They were told it needs a franchise save change. This is the last piece of M4.

Numbers are **designed** unless marked **cited**, **measured** or **arithmetic**.

## Goal

For Joseph, running one team: see what every player has done this season and who leads the league.

## Non-goals

- News feed, careers, records, Hall of Fame (M8). Career totals and season leaders kept after a season ends (second season).
- Playoff stats, per-team splits, game logs for other teams, stat filters or sorting, blocking stats, averages beyond passer rating and punting average.
- Any engine change. Season totals never feed tuning.

## The design in short

1. M4 builds `lines` now: one running regular-season total per player, plus starts, in the shape the second season already asked for.
2. PR 61's stored games stay as they are. They answer a different question: what your guy did in each game, with star plays.
3. The second season reads `lines`. It doesn't build them.

## What already exists

| Where | What it has | Use here |
| --- | --- | --- |
| m2/playable | `playerBoxScore(record, rules)` works out every player's line from a finished game. Nothing keeps it. A stored result has team boxes only (reconciliation row FC1). | The only source of stats |
| PR 61, `ace/shorter-games-fun-pass` (open) | `training.lines`: one entry a game, `{ gameId, players: { id: line + starPlays } }`. **Only the user's team, only while training is on, playoffs included.** 52,136 to 58,970 bytes a season (**measured** there, PERF.md on that branch). `PlayerSeasonLine` is worked out from it and never stored. It's an optional `training` object; `schemaVersion` stays 1. | Kept, not extended |
| Second season spec (approved; the copy with `lines` is on PR 60, `alf/focused-wright-k842u1`) | `lines` and `careers`. `lines`: totals and starts for every player with either, regular season only, dropped at rollover. The copy on m2/playable doesn't have them yet. | Built here |
| M8 spec (PR 60) | Needs `lines`, `careers` and each season's leaders | Reuses S2's leader function |

**Why totals can't come from PR 61's games.** They miss 31 teams. Storing all 32 teams' games would add 1.50 MB (**measured**, no star plays), and PR 61's largest finished save is already 4.49 MB of the 5 MB budget.

## Who builds what, and the order

| Work | Owner | Merge order |
| --- | --- | --- |
| `lines`, `linesFrom`, leaders, screens | This spec | S1 needs no unmerged PR |
| Per-game lines and star plays for your guy | PR 61, as built | **Merge PR 61 first if it's ready.** It is finished and rewrites the same functions. If S1 goes first, PR 61 does the merge |
| Spec text for `lines` in PR 60 | PR 60 | Any time, but before the second season is built. Changes needed are below |
| `careers`, `archive[].best`, dropping `lines` | Second season | After S1 |
| Records, Hall of Fame | M8 | After the second season |

Where S1 and PR 61 collide: both change `commit` and `play` in season.ts and playoffs.ts. PR 61 passes a `PlayedGame` (result plus its lines) to `commit`. Whoever merges second adds the season totals to that object, so there's one `commit`. Suggested name: `seasonTotals`, because PR 61 already uses `withLines`, `gameLines` and `linesSince`.

**Changes PR 60 needs:** `lines` are built in M4; its save table adds `linesFrom`; S1.8's first sentence points to S1.1 here; `careers.totals` uses the same column order; rollover drops `linesFrom` with `lines`; a season with `linesFrom` set counts as partial in `careers`.

## The save change

Two optional top-level fields. **`schemaVersion` stays 1.** No other field changes.

```
lines?:     { [playerId]: { starts: int, totals: int[][] } }   // approved with the second season
linesFrom?: int                                                 // new: first week counted; absent means the whole season
```

`totals` has up to six groups in this fixed order. A group he has no stat in is `[]`. Empty groups at the end are left off. A lineman has `totals: []`.

| Index | Group | Columns |
| --- | --- | --- |
| 0 | passing | completions, attempts, yards, touchdowns, interceptions, sacked, sackYards |
| 1 | rushing | attempts, yards, touchdowns, long |
| 2 | receiving | targets, catches, yards, touchdowns, long |
| 3 | defense | tackles, sacks, interceptions, forcedFumbles, recoveries |
| 4 | kicking | fieldGoalsMade, fieldGoalAttempts, long, extraPointsMade, extraPointAttempts |
| 5 | punting | punts, yards |

- Everything is summed except `long`, which keeps the longest. With no carry, catch or field goal made yet, `long` is 0 and means nothing: the first one replaces it, even if it lost yards. Punting average is worked out, never stored.
- Never reorder a column. New ones go at the end of a group, new groups at the end of the list.
- Keys are written in `state.players` order, so a week gives the same bytes whatever order its games were played in.

**An existing franchise.** Games already played can't be rebuilt, because rosters have changed since. They are never simmed again.

| The franchise is | What happens |
| --- | --- |
| New, or in week 1 with no final game | Whole season counted. No `linesFrom` |
| At the start of a week | Counts from that week. `linesFrom` is that week |
| Partway through a week | Counts from the next week, so no week is half counted. This loses the rest of the open week |
| Partway through the last week | No stats this season. `linesFrom` is one past the last week |
| In the playoffs, or complete | No stats this season. Neither field is set |

The two fields are set when the first game becomes final under the new build, not on load. Opening an old save changes nothing.

**Loading.** A save without the fields loads as today. It is refused as damaged if a player id is unknown, a group has the wrong length, a count is negative (yards and `long` may be), a player has more starts than weeks played since counting began, `linesFrom` is more than one past the last week, or `linesFrom` has no `lines`. A build from before this change refuses a save that has `lines` as damaged (**checked**: "Unrecognized key"). PR 61 has the same effect.

**Size.** `lines` at the end of a season: 59,922 to 60,055 bytes (**measured**, seeds 1 to 3, 1,056 players each). The other specs say about 50 KB, so correct them. PR 61's largest save plus this is about 4.55 MB (**arithmetic**) against our own 5 MB budget. The app's storage code sets no limit; what a browser or phone allows varies and wasn't tested.

## Definitions

- **What counts:** exactly what `playerBoxScore` gives. Its rules are in docs/MODEL.md, "Per-player box score", and stay designed. One tackler a play, so no assists. A sack is also a tackle, so a strip-sack that is run back and stopped gives two men one each (changed 2026-12-27; docs/DECISIONS.md, "A sack is a tackle too").
- **Start:** he was one of the 11 men on the field for his team's first offensive or first defensive run or pass snap. That's 22 a team, with no kicker or punter. It counts even if he never gets a stat. Changed 2026-12-27: it was the first men at each position, as many as the engine ever needs, 33 a team (docs/DECISIONS.md, "Starts are 11 a side").
- **Regular season only.** Playoff games never change `lines`.
- **Traded players** keep one total across teams. Lists show the team they are on now. A trade can move a player past his bye, so 18 starts in an 18-week season is legal.
- **When totals change:** in the same step that makes a game final, for games you played, Auto and simmed games. A game in progress, quit or failed adds nothing.
- **Passer rating (cited).** For completions C, attempts A, yards Y, touchdowns T and interceptions I: `a = (C/A - 0.3) x 5`, `b = (Y/A - 3) x 0.25`, `c = (T/A) x 20`, `d = 2.375 - (I/A) x 25`. Each is held between 0 and 2.375. Rating = `(a + b + c + d) / 6 x 100`, to one decimal.
- **Rating minimum.** 224 attempts for a full season (**cited**). During the season it's 224 x the team's counted games / 17, rounded up (**designed**; the source gives only the season figure).

Source for both: 2024 NFL Record & Fact Book, pages 314 (formula) and 276 (minimum, printed for the 2023 season), read 2026-12-25: https://static.www.nfl.com/image/upload/league/apps/league-site/media-guides/2024/2024_Record_and_Fact_Book_incl_Supplemental.pdf . The build adds them to docs/RULES.md.

### Leader lists

Twelve lists in five views, top five each. The choice of lists is designed.

| View | Lists |
| --- | --- |
| Passing | Yards, touchdowns, passer rating |
| Rushing | Yards, touchdowns |
| Receiving | Catches, yards, touchdowns |
| Defense | Tackles, sacks, interceptions |
| Kicking | Field goals made |

- **Ties** (designed): equal values share a rank, and the next rank skips (1, 1, 3). Rating ties on the shown decimal. Tied players are listed by player id. A list never exceeds five rows; if more tie with the fifth, one line says "3 more tied at 7".
- Nobody with zero is listed.

## Where it shows

The engineer builds the behavior below. designer settles copy and phone layout before S3.

- **League gets a fifth tab, Leaders** (key 5). V cycles the five views. Each view stacks its lists under headings in one dense table, as Standings does with divisions. Rows: rank, name, position, team, the value, and that view's other columns. Your players carry the "You" tag. Enter opens the player's team in Roster, stats view, with him highlighted. Choices: tabs, View, list, Esc (4).
- **Roster:** V switches between Ratings (default) and Season stats. Stats columns: position, depth, name, starts, and his line in words ("312 of 480, 3,420 yds, 24 TD, 9 INT"). Linemen show starts and a dash. Choices: Unit, View, list, Esc (4).
- **Player card** in a franchise: a "This season" line under the ratings.
- **Hub:** no new row. PR 61 takes the last free one. The League row's note adds "leaders".
- **Phone and keyboard:** both tables use the existing dense table rule (drop columns, then two lines a row, never sideways). Everything works by tap and by key. The phone spec promises that four tabs fit at 320 px, not five, so the strip may wrap to two lines there.
- **Labels:** "Regular season". With `linesFrom` set, "Since week 6". No stats this season: "This season started before stats were kept."
- **Your guy (after PR 61):** his season line there includes playoffs and only games for your team. It must say so, or it will seem to disagree with Roster.

## Worker messages

App-side and read only. They change no state and no save.

```
{ op: "leaders" }                 -> { op: "leaders", from: int | null, kept: boolean, lists: LeaderList[] }
{ op: "teamStats", teamId }       -> { op: "teamStats", teamId, from, kept, players: { [playerId]: SeasonLine } }
```

`LeaderList` has the stat id, rows (rank, player id, name, position, team, value, `SeasonLine`) and the count of extra ties. `SeasonLine` has named fields, so no screen reads `totals` by index. `kept` is false when this season has no stats. An unknown team gets the existing `unknownTeam` error. The UI computes no total, rank or rating.

## Milestones

### S1: totals in the save (headless, no unmerged PR needed)

| # | Passes when | Fails if |
| --- | --- | --- |
| S1.1 | After a full season with one played game, one played with Auto and the rest simmed, every player's `lines` equal a separate test counter over `playerBoxScore`, starts included. | One number is off. |
| S1.2 | Playing the playoffs leaves `lines` byte-identical. | Any change. |
| S1.3 | Every game's digest, score and seed match a run on the commit before S1. With both fields removed, the state matches the season digests committed today (test/fixtures/franchise-season-digests.json). Only then are the whole-state digests regenerated. | Any other difference. |
| S1.4 | A week played in three different orders, or saved and loaded between games, gives identical bytes. | Bytes differ. |
| S1.5 | A player traded mid-season has one total covering both teams. An 18-start player loads. | A split, lost games or a refusal. |
| S1.6 | Old saves at each stage in the table above follow it, and loading alone changes no byte. No old game is simmed. | Any difference. |
| S1.7 | Each damaged case under Loading is refused with a reason. | One loads, or crashes. |
| S1.8 | A first catch of -3 yards gives `long` -3. An 8-yard catch then makes it 8. | 0, or -3 stays. |
| S1.9 | A finished save with win probability is at most 5 MB, and training too once PR 61 is in. Size of `lines` is in PERF.md. | Over, or unmeasured. |

### S2: leaders, messages and the report (after S1)

| # | Passes when | Fails if |
| --- | --- | --- |
| S2.1 | The rating for 343 of 502, 4,643 yards, 45 touchdowns, 6 interceptions is 122.5 (the source's own example). A perfect line gives 158.3, the worst gives 0.0, no attempts gives none. | Any other number. |
| S2.2 | Every list equals a separate sort in the test, on fixtures with ties for 1st and for 5th. | Wrong order, rank or tie count. |
| S2.3 | The passer minimum is 224 after 17 counted games and 14 after one. One attempt short is left out. | Off by one. |
| S2.4 | Both messages return the sim's numbers before week 1, mid-season, in an old franchise, in the playoffs and when complete. The `save` reply is identical before and after. | A mismatch or a changed save. |
| S2.5 | A script prints 20 seasons (seeds 1 to 20) into docs/FRANCHISE_REPORT.md: each list's leader, and per-game sacks, interceptions, punts and field goal tries beside `inSample` (2016 to 2023) in data/game/actuals.json. **Reported only, no pass band.** | It reads `holdout`, or anyone tunes from it. |

### S3: screens (after S2; designer first)

| # | Passes when | Fails if |
| --- | --- | --- |
| S3.1 | League and Roster have at most seven choices and no new decision, and are in the existing cap test. | Over the cap. |
| S3.2 | Every number on Leaders, Roster stats and the card equals the worker's reply. | A mismatch or a number worked out in the UI. |
| S3.3 | Keyboard alone and touch alone each reach all twelve lists, open a leader's team and return to the same view. | Either can't. |
| S3.4 | At 320 px, 390 px and 200% text nothing scrolls sideways, no tab is off screen and no fact is lost. | Any of these. |
| S3.5 | "Since week n", no stats this season, no games yet, and "nobody qualifies yet" each show their own words. | A blank or a misleading zero. |
| S3.6 | Once PR 61 is in, your guy's line says it covers your team and includes playoffs. | Two unexplained totals. |
| S3.7 | Joseph plays a week and finds the league rushing leader and their own best receiver without help. MODEL.md, RULES.md, PERF.md, DECISIONS.md and m4-franchise-screens.md (F8, F9) are current. | They can't. |

## What the numbers will look like

A throwaway run of three regular seasons, seeds 1 to 3 (**measured**; one unchanged draft roster per team, no trades, win probability off):

| | Seed 1 | Seed 2 | Seed 3 | Real season record (cited) |
| --- | --- | --- | --- | --- |
| Rushing yards leader | 2,184 | 2,155 | 2,162 | 2,105 |
| Sacks leader | 26 | 20 | 22 | 23 |
| Passing yards leader | 4,925 | 4,595 | 4,769 | 5,477 |
| Receiving yards leader | 1,583 | 1,399 | 1,518 | 1,964 |

Records: same Fact Book, pages 562 (rushing), 579 (sacks), 565 (passing) and 568 (receiving). It runs through the 2023 season, so the sack record comes from NFL.com instead: Myles Garrett's 23 in 2025, past the 22.5 in the book (https://amp.nfl.com/news/browns-de-myles-garrett-reaches-23-sacks-sets-new-nfl-single-season-record).

**The rushing leader beat the real all-time record every time, and 24 to 27 backs passed 1,500 yards.** Team totals look normal. The likely cause is that starters take every snap: there is no rotation, stamina or injury on m2/playable, and only 32 passers threw a pass all season. M5's rotation (`ace/m5-rosters`, in progress) should bring this down. Not proved here.

Reading each player's line took 0.8 to 1.1 ms a game, beside 30 to 49 ms to sim it, on a busy shared machine (**measured**). No game's digest changed after reading it, in all 816 games.

## Locked and likely to change

- **Locked:** the shape and column order of `lines`, regular season only, one total per player, no re-sim, digests unchanged.
- **Likely to change:** which lists, five rows, tab copy, and how the leaders look once M5's rotation lands. Starts means the men on the first snap, rotation included (changed 2026-12-27).

## Questions settled (Joseph, 2026-12-25: both recommendations approved)

1. **Show leaders now, or wait for M5's rotation?** Recommended (lead): build S1 and S2 now, and hold the S3 screens until rotation merges. Saving has to start early, because stats from games already played can't be recovered. Weak side: M4 then can't finish before part of M5 does. The other way is to show leaders now, with a back beating the real rushing record (3 of 3 seasons measured), which will look wrong.
2. **Approve `linesFrom`, the one new save field?** You already approved `lines` with the second season. Recommended: yes. It lets an old franchise say "Since week 6". Weak side: a franchise opened mid-week loses the rest of that week's stats, and older builds can't open the save, though `lines` causes that on its own.
