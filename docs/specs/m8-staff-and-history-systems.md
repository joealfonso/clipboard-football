# M8: Staff and history (systems)

Approved by Joseph, 2026-12-25 ("Approve all 15"). Nothing here is built. Every number is still tuned by its test. Screens: m8-staff-and-history-design.md. Evidence: docs/research/2026-12-25-m8-rules-and-data.md ("research").

Numbers are **designed** unless marked **measured**, **arithmetic** or **stand-in**. A stand-in comes from a throwaway model run on 2026-12-25 (17 games a season, the sim's team spread). It shows size, not truth. **[P]** depends on work that is unbuilt beyond the second season, or unapproved.

## Goal
For Joseph, several seasons into one franchise: losing has a consequence, the league remembers who was great, and the men he hires do something he can see.

## Result
- **A: owner.** One goal a season, one trust number, and a firing that always comes with a full season's warning.
- **B: history.** Career totals, records, Hall of Fame. **The second season must save three things before it ships, or early seasons are lost.**
- **C: staff [P].** Two coordinators and a trainer. It waits on M3's coordinators, and it starts with a test that can cancel half of it.
- **D: money [P].** One ticket price a year, and one pot shared by staff and two stadium upgrades.
- **Cut:** scouts, extra seats, AI head coaches as people, contract length, selling coaches.

## Non-goals
- Any new-coach bonus (research: changing coaches didn't improve results). Firings or staff changes during a season. Relocation, interviews, tampering rules, coaches in the Hall.
- Any change to quick play, calibration, live sim or a file in the calibration import graph. No tuning on 2024 or 2025.

## What must exist first
| Needed | From | For |
| --- | --- | --- |
| Rollover, archive, retirements, `history` | Second season (approved, not built) | A, B |
| Career totals from season 1 on | Second season, in its spec since 2026-12-25 | B |
| Coordinators A, recommendations D and G, AI styles H | docs/specs/m3-recommendations.md (not built) | C |
| Injuries | M5 C | C, trainer |
| Trade opinions and `coachLevel`, traded picks | M6 B, M6 E | C |

## Today's code (checked in this branch, 2026-12-25)
- No player stats are kept. A stored result has team boxes and "no player lines and no event log" (packages/shared/src/franchise.ts:787). `playerBoxScore(record, rules)` can produce them (packages/sim/src/loop/player-box.ts:40), but only while the record exists, inside `resultOf` (packages/sim/src/franchise/games.ts:191). Replaying later isn't safe: rosters change.
- Linemen have no line worth reading: `PlayerLine` has no blocking part (shared/src/game.ts:306). A Hall of Fame built on stats would shut them out.
- Home field is one number for the whole league, read from the kit (sim/src/loop/play.ts:198). The title game already uses a copy of the kit with it changed (sim/src/franchise/playoffs.ts:67), so an edge per team needs no engine or loop edit.
- The user's team is `settings.userTeam`, read in games, season, playoffs, trade and draft. Loading refuses a save whose chosen draft slot isn't owned by it (sim/src/franchise/save.ts:207). The second season skips that check from season 2 on.
- Every team gets the same average coach (sim/src/franchise/games.ts:54). `settings.coachStyles` exists and nothing reads it (shared/src/franchise.ts:291).
- On m2/playable, Auto defense uses that average coach (`autoDefenseAnswer`, packages/app/src/engine/session.ts:277 there).

## Rules for every milestone
- **Switches:** `settings.club` holds `owner`, `history`, `staff`, `money`. Absent is off, and then nothing here runs or is stored. An old franchise gets each one at its next off-season, never mid-season.
- **Determinism:** everything is a pure function of the save. New streams start at 40 (**proposed**; the second season has 24 to 31, M7's is not fixed). Looking, reloading or refusing never changes a draw.
- A command saves fully or changes nothing. With every switch off, results and saves are byte-identical (tested in each milestone).

## A: owner and job security
**Goal.** Set at week 1, in wins, from his roster's rank among 32 by projected-starter average (`leagueSummaries`, sim/src/franchise/summary.ts:71):

| Rank | 1 to 4 | 5 to 10 | 11 to 20 | 21 to 27 | 28 to 32 |
| --- | --- | --- | --- | --- | --- |
| Goal | 10 | 9 | 8 | 7 | 6 |

- **Weakening the roster doesn't lower it.** The goal uses the best rank he reached at any point in the off-season: after aging and retirements, after each of his roster moves, and at week 1. Each is ranked against the other teams as they are at that moment, so giving stars to rivals later doesn't lower it. An empty starting spot on any team counts as the best free player there. A season 1 goal uses week 1 only. Weak side: selling honestly for the future doesn't lower the goal either. Starters are the best by overall, so benching a star changes nothing, and injured men count.
- Making the playoffs always counts as reaching the goal.
- **Trust** starts at 60 in each job, stays between 0 and 100, and moves once a year, after the title game.
- Goal reached: +6, and +2 for each win above it, at most +14. Goal missed: -6 for each win short, at most -24.
- Playoffs: +6 more. Title: trust goes to 100.
- **On notice** means trust is 35 or lower after that change, and it lasts through the next season. **He is fired only if the season began on notice and he missed the goal.** So the earliest firing is after his third season in a job (60, then 36 at worst, then notice, then out).

Stand-in, 8,000 careers a row, 20 seasons each:

| Manager | Fired within 20 seasons | A season | Middle firing |
| --- | --- | --- | --- |
| Gets what his roster should | 8% | 0.4% | season 7 |
| One win a season worse | 56% | 4% | season 8 |
| Two wins worse | 97% | 14% | season 6 |
| Guts his roster | 100% | 28% | season 3 |

**Fired.** The verdict and the job list come from the save, before rollover.
- **Jobs:** four teams, worst record first. Left out: his old team, playoff teams, any team he traded with this season, and any team holding a pick that was his. Otherwise he could ship his stars to a bad team and follow them. If fewer than three remain, playoff teams come back first, worst record first. Teams he traded with never come back unless nobody else is left.
- **He can't sign anyone his old team cut that season,** his trained player included, until the next off-season. Otherwise he could cut his stars, get fired and sign them again. In the reviewer's stand-in ten followed starters took a 31st-ranked roster to between 9th and 16th.
- **Taking a job is one command.** Second season steps 1 to 3 and M9's saved teams are written for the old team first, and any `history` row without a team gets the old one. Then `userTeam` changes, before step 4, and the rest of rollover runs for the new team. Optionally it goes on to week 1.
- **What goes with him:** his record, `history`, `guys`, everything in Past. **What stays:** roster, staff, picks, money and **his trained player, trained points included**. The project clears. His season is credited to the old team. If he trades for him later and names him again, the same `guys` entry carries on.
- The new team's AI project is dropped. The old team becomes an AI team with the draft profile its seed always gave it. Trust starts again at 60.
- **Considered:** ending the franchise (it deletes the history B keeps), and no firing (then trust means nothing). The design spec's paper test decides: if he'd rather reload, ship the goal and trust without firing.
- **Moved to C:** AI teams changing coaches. In A it would only change a name on a page.

| # | Passes when | Fails if |
| --- | --- | --- |
| A1 | Fixtures for each row above give the stated goal, trust and notice. | A wrong number. |
| A2 | In 1,000 firings, each season began on notice, missed its goal, and wasn't a title season or one of his first two in that job. | One breaks it. |
| A3 | An auto-play bot (auto draft, fill, average coach) is fired in at most 15% of 20-season careers. A bot that cuts its ten best players each year is fired by season 5 in at least 80%. 100 careers each. | Outside. |
| A4 | Bots that cut, trade or gift their best players before week 1 get a goal at most 1 win below the same save without those moves, in 200 saves each. | Lower. |
| A5 | A bot that gives its stars to one bad team, gets fired and takes a job never finds that team on the list that season while any other team is left. A bot that cuts its stars and is fired can't sign them. | It does, or can. |
| A6 | After taking a job: saves, loads, plays a season. `history` names the team for each season, and his old player's totals match the weeks he coached him. A failed save changes nothing: still fired, same jobs. | Any miss. |

## B: records, careers, Hall of Fame
### What the second season must save (time-sensitive)
Without them everything but the lines of players he named is dropped at rollover and can't be rebuilt. Its spec now has three optional fields, written whether or not B exists:
1. **`lines`**: this season's running totals and starts for every player with either, added when each regular-season game becomes final. Dropped at rollover.
2. **`careers`**: at rollover, `lines` added into a running career: first season, seasons with a line or a start, seasons with 10 or more starts, starts, titles, totals. For every living player. Someone who leaves is kept only if he is in any `best` list or leads the league in a career total.
3. **`best`** in each `archive` entry: that season's top starters by overall at each position (as many as start there, 10 or more starts) and its leader in each stat, with name, position, team and value.
- `best` holds facts, not awards, so B's formula can still change. `titles` goes up for everyone on the champion's roster at the title game.
- **Who gets a line:** anyone `playerBoxScore` gives one, 957 players in one season (**measured**, without M5's rotation, which will add some). Linemen get starts.
- **A start** is being one of the 11 men on the field for the team's first offensive or first defensive run or pass snap (docs/RULES.md, "Games started"); kickers and punters get none. M6 D's `starts` field should use the same count.
- **Playoff games** don't count in season or career totals.

### Records
One holder each, for a season and a career: passing, rushing and receiving yards, touchdowns of each kind, sacks, interceptions made, field goals. A tie stays with the first holder. Names are stored, since players are deleted. Totals say "since Season n" when saving began later.

### Hall of Fame
- **100 points gets in.** Public, no vote, and the parts add up to the total: 10 for each season among the best starters at his position (`best`), 5 for each season leading the league in a stat, 5 for each title, 3 for each season with 10 or more starts.
- Every position can get in. Points for yards or star plays couldn't do that: linemen have neither, and star plays are saved only for the user's team.
- **Wait:** two full seasons after he leaves the league, retired or unsigned (the real wait is five, research).
- **Class:** at most five, highest first, ties by more starts, then lower id. The rest wait. Nobody is added to fill a class. Seasons before Season 1 don't exist, so men who were already old in the first draft rarely get in.

| # | Passes when | Fails if |
| --- | --- | --- |
| B1 | `lines` equal the sum of `playerBoxScore` over the season, for played, Auto and simmed games, and saving them changes no game's digest. | Any difference. |
| B2 | After 5 seasons with trades, cuts and retirements, `careers` equal totals kept by a separate counter. | One player off. |
| B3 | Every record equals the highest total in that counter, including players since deleted. | One doesn't. |
| B4 | Each member's parts add up to his points, he has at least 100, and he waited two seasons. | One fails. |
| B5 | Over 20 franchises, seasons 12 to 30, classes average 2 to 5, and linemen are 10% to 30% of members (18% of the engine's 33 starting spots). The reviewer's stand-in averaged 1.7, so 100 points is probably a little high. Tune the points on seeds 100001 up, check on 1 to 20. | Outside. |
| B6 | An upgraded franchise shows the season counting began. | It claims Season 1. |

## C: staff [P]
**C0, before anything is built: do ratings matter?** Use M3 G's bots. The offense bot follows every top hint, at coordinator ratings 95 and 30. The defense bot plays Auto as described below, at 95 and 30. 10,000 games each, since 2,000 leave an error of about 0.4 points (arithmetic); allow a few hours. The gap must be at least 1.0 point a game on offense and 0.5 on defense. M3 only asks that a better coordinator isn't worse, so this may fail. If one fails, that job loses its price differences and is hired for style alone. If both fail, C is the trainer and AI styles, and D is dropped.

| Job | What he sees |
| --- | --- |
| Offense | The three picks before each play, judged by his ratings and leaning to his style (M3) |
| Defense | The same when he calls defense. On **Auto defense** he makes the call: one of his top three, by a seeded draw. Today the average coach does |
| Trainer | How many games his injured players miss |

- Games he sims use his coordinators' style, not their ratings, as AI teams do (M3 H).
- **Trainer:** games out x (1 - 0.2 x (his rating - league average) / 35), held between 0.8 and 1.2, rounded by a seeded draw, never under 1. The league's total stays the same. The unadjusted number is stored so the screen can compare. Size: about 24 injuries a team a season, about 7 of which cost a later game (arithmetic from M5's measured rates). If those average four or five games, the best trainer saves about six.
- **`coachLevel`** (M6 B) becomes 1.2 at Scouting 30 down to 0.8 at 95, centered so the league averages 1.0. The offensive coordinator judges QB, RB, WR, TE and OL, the defensive one the rest, and kickers use both. M6's rules hold: same offer, same answer, and only used factors are named.

**Market.** 96 jobs and at least 3 free men per job after AI teams hire, drawn from the same rating curve. M3's generated coordinators are written into the save when `staff` turns on, with 1 to 3 years left.
- **Price** a season, by average rating: $1M at 50 or lower, $4M at 65, $7M at 80, $11M at 95, straight lines between. **Budget:** $20M for every team until D. Three average men cost $12M, three of the best $33M (arithmetic), so he has to choose which job matters.
- **Every deal is three years.** Since nobody can take a coach whose deal ends, a one-year deal at the same price would cost nothing to leave and always be right. This leaves one real cost: firing. The other way is 1 to 3 years with shorter deals costing more, say 25% a season for one year. That is a real choice, and one more to make for each of three men (question 7).
- **Fire:** his pay stays on the budget for each year left. Hiring over a man he has fires him first, at the same cost. **Deal ended:** renew for three years at today's price. If he does nothing, that is what happens, or the best affordable man is hired if the money isn't there. A one-year default would bring back the free exit.
- **Hire from another team:** costs a pick by rating (under 65 a 6th, 65 to 79 a 4th, 80 or more a 2nd), and his deal comes along. One a team each off-season, and not a man hired that off-season. Research's one example was a head coach, for a first and a second.
- **No selling coaches.** Hiring a free man and selling him would make a pick from nothing every year.
- **Never empty:** if the money left can't pay anyone, a stand-in rated 35 with no style works for free.
- **Drift:** each off-season each rating moves by up to 5 (SD 2), pulled gently back to the curve so the league's average and spread hold. That is the risk in a three-year deal.
- **Order:** teams with worse records hire first, at rollover. He hires any time before week 1. Better teams hire when he starts week 1.

**AI teams** clear both coordinators after a season at research's measured rates by share of games won (2012 to 2023): 57% at 25% or less, 42% to 40%, 19% to 50%, 15% to 60%, then 3%. The sim's teams are closer together than the NFL's, so expect about 6 or 7 teams a season (stand-in: 6.5, the NFL 7). They hire the best man they can afford and never look at style.

| # | Passes when | Fails if |
| --- | --- | --- |
| C1 | C0's report exists, its limits were committed first, and this section was changed to match. | Built on a failed job. |
| C2 | Swapping each job's man in a fixture changes the thing in the table and nothing else. | No change, or another one. |
| C3 | Over 100 franchises x 10 seasons, 5 to 8 teams change a season, and each band with 1,500 or more team seasons is within 3 points of its rate (about 2.4 standard errors, arithmetic). | Outside. |
| C4 | League games missed are within 2% of trainers off. Average style per axis is within 0.05 steps of 0. M3 H's league limits still hold in season 10. | Outside. |
| C5 | 1,000 seasons of random hiring and firing: no empty job, no budget exceeded except by pay already owed. Skip to week 1 never fires or hires over a man he has. | One. |
| C6 | M6 B7's trade bot stays in its band with `coachLevel` on. | Outside. |

## D: money [P]
**Ticket price: keep it, as Low, Normal or High, set once each off-season.** The first draft cut it as a sum with one answer. Tested, that was wrong: over 200 team situations in each of 16 setups, no price was best more than 70% of the time in 12 of them (stand-in, invented fans). The four that failed were fans who hardly mind the price, where High always wins.
- **Demand** comes from last season's wins, his stars and playoff games. Price and demand set how full the building is, from 50% to 100%.
- **Money:** $5M x price (0.8, 1 or 1.25) x how full, into the pot. **Home field:** the crowd part of his edge moves with how full he is against the league average. A third less crowd is 0.7 points a home game, about 0.16 wins a season (arithmetic from data/game/league.json's grid: 0.028 wins a point).
- He sees the expected crowd at each price, not which is best. AI teams pick the price that earns most.
- **Weak side:** the stakes are small, about $1M a season and a fraction of a win, and a careful player can often work it out. D6 decides whether it stays.

**Extra seats: cut them.** Money that only makes money is always bought first, then never thought about again.

**The pot.** Each off-season: $20M plus last season's ticket money plus $1M for each playoff win, at most $30M. The first year uses Normal. It pays for staff and stadium. What's left at week 1 goes back to the owner, and the screen says so.

| Upgrade | Levels | Each level | Size |
| --- | --- | --- | --- |
| Crowd | 0 to 2 | +0.3 on the home edge | About 1.0 point a home game, 0.24 wins a season (arithmetic) |
| Training | 0 to 2 | 1 more training a season | His guy can go from 78 to 90 in a season, not 80 |

- $5M to build, $2M a season to keep. Unpaid levels close, and he is asked first. One build each off-season. The yearly cost is the point: without it, everything is bought by season 5 and the pot has no use.
- **Crowd is centered.** A team's edge is 0.69 + 0.3 x (its level - the league's average level at week 1). The lowest possible is 0.09, so it is never negative. Crowd noise (0.031, measured) stays. The title game stays neutral. He'll see the points figure, not the effect on the field.
- **Training needs no centering.** It raises the cap of 10 for one player. AI projects stop at 90 and need about 4, so AI teams never buy it. It is worth almost nothing in wins and is there because he cares about that player.
- **AI teams** keep a seeded lean toward staff or crowd and spend the same pot by the same rules. After a firing, he gets the new team's pot and building.

**Verdict:** D is two decisions a year: a ticket price, and better men, a louder stadium or his player. That is worth having only if C0 passes. If it doesn't, ship M8 without D.

| # | Passes when | Fails if |
| --- | --- | --- |
| D1 | Money in, spent, owed and returned add up in every season of a 10-season run. | A gap. |
| D2 | Bots that put all they can into staff, crowd, or an even split, run from the same 200 team situations: no plan has the most wins in more than 70% of them, and none averages more than 0.6 wins ahead. | One plan is always right. |
| D3 | The same team at crowd level 2 gains 1.4 to 2.6 points a home game over level 0, over 20,000 games. | Can't be noticed, or too big. |
| D4 | League home margin and home win rate stay inside docs/GAME_REPORT.md's limits after 10 seasons. | Outside. |
| D5 | Wins and next season's pot don't run away: the best pot quarter's share of titles is within 5 points of the same seeds with equal pots. | Money makes champions. |
| D6 | Over 200 team situations with the real fan numbers, no ticket price is best in more than 70%, counting money and home field together. | One is. Then cut it. |

## E: gate
| # | Passes when | Fails if |
| --- | --- | --- |
| E1 | 100 franchises x 10 seasons and 4 x 30, all on: no crash, no illegal state, second season S6 bands hold. | One. |
| E2 | Bots in one run: gut the roster for an easy goal, gift stars and follow them, hire and fire every year, buy a coach every year. 1,000 seasons each. None is more than 0.5 wins a season ahead of the plain bot, and in the first two seasons of a new job none is more than 0.5 wins ahead of the same firing without the cuts or gifts. | One is. |
| E3 | Season-end saves are at most 6 MB in the 30-season run. | Over. |
| E4 | Joseph plays three off-seasons and meets the design spec's SH13. MODEL.md, RULES.md, PERF.md and DECISIONS.md are current. | He doesn't. |

## Save changes (approved 2026-12-25)
All optional, `schemaVersion` stays 1. Older builds refuse a save that has them.

```
// asked of the second season, now
lines?:   { [playerId]: { starts, totals: int[][] } }                                // this season only
careers?: { [playerId]: { since, seasons, starterSeasons, starts, titles, totals, name?, position? } }  // names once he has left
archive[].best?: { starters, leaders }
// M8
settings.club?:  { owner?, history?, staff?, money?: boolean }
history[].team?: teamId                                  // absent: he never changed teams
owner?:   { trust, goal, bestRank, since, onNotice, last?, barred?: playerId[] }
records?: [{ key, name, position, team, season, value }]
hall?:    [{ name, position, teams, seasons, parts, class }]
leaving?: { [playerId]: season }                         // waiting for the Hall
staff?:   { [coachId]: { name, job, ratings, style, team?, price, through } }
owed?:    [{ teamId, amount, through }]
stadium?: { [teamId]: { crowd, training, price, full } }
injuries[].base?: int                                    // games out before the trainer
```

| Item | Size at season 30 | How known |
| --- | --- | --- |
| Second season's own estimate | 5.3 MB | arithmetic, its spec |
| `careers`, living players | up to 0.12 MB | arithmetic: 1,696 x 72 bytes (measured on a sample entry) |
| `lines` | about 0.05 MB | 32 KB measured, plus starts |
| Players kept after leaving, `best`, `records`, `hall` | about 0.08 MB | arithmetic |
| `staff`, `owed`, `stadium`, `owner`, `history` teams | about 0.02 MB | arithmetic |
| **M8 total** | **about 5.6 MB of 6** | |
| **Separate, M9:** champion's and user's rosters | 6.1 KB a season, 0.18 MB over 30 | **measured** in m9-dream-matchups.md, with ids, ages and stamina |
| With M9's rosters | about 5.8 MB of 6 | |

M9's rosters go in `archive`, so they stop at 30 seasons (approved 2026-12-25). Until saved, they are lost the same way career totals are. The second season's S6.3 allows 0.5 KB of growth a season after season 30. B needs about 2 KB (arithmetic), so that limit has to change with it.

## What the screens need
- **Owner:** goal, rank behind it, wins so far, trust, on notice, what reaching and missing would give, parts of the last change.
- **Fired:** verdict, jobs with record, average and rank, best player and first pick. Take job, take job and skip.
- **History:** team per season, his total record. Career line and rank per player. Records, and those broken this season. Hall members, points by part, who is waiting and until when.
- **Staff:** ratings, style, price, pick cost, years left, owed if fired, why an action is off, what week 1 will do by default. Games missed, and with an average trainer.
- **Money:** the three ticket prices with the crowd each should draw. Pot and its parts, used, owed, left, what goes back. Each upgrade's build and yearly cost, level, effect in points or trainings.
- Which systems an old franchise gains. The earliest he can be fired is after its third season under the owner.

## Edge cases
- Fired in a playoff season, or with a game in progress: can't happen. Playoffs count as reaching the goal, and the verdict comes after the title game.
- A trainer is hired while a player is out: games already set don't change.
- Budget falls below pay already owed (D, after a bad year): he keeps his staff, can't hire above the stand-in, and stadium levels close first.

## Sequencing
1. **Now:** agree the second season's three fields. 2. A after the second season. 3. B any time after it. 4. M3 A, D, G, H. 5. C0, then C. 6. D. 7. E.

**Tell other sessions.** Second season: the three fields, `history.team`, where the job change sits in rollover, S6.3. M5: `injuries.base`. M6: `starts` early, `coachLevel` in C. M3: C0 reuses its G bots. PR 53: the training cap reads `stadium`.

**Locked:** determinism, a season's warning, no in-season staff changes, no coach bonus, calibration files untouched, old franchises unchanged until their off-season. **Likely to change:** every number, Hall points, prices, and all of C and D after C0.

## What I'd cut, in order
1. Hiring coaches from other teams. 2. All of D. 3. Trust as a number, keeping goal and notice. 4. Coordinators' prices. I'd keep A, B, the trainer and AI styles.

## Settled by Joseph, 2026-12-25: yes to all ten
Three are conditional: 2 on the paper test, 5 on D6, 9 on C0.

| # | Question | Answer | Weak side |
| --- | --- | --- | --- |
| 1 | Save career totals from the second season on? | Yes, decide now | Its save grows about 0.2 MB, and it isn't built yet |
| 2 | Can you be fired, and carry on with a weak team? | Yes, if the paper test passes | You lose the team and the player you built |
| 3 | A full season's warning, so never before your third season? | Yes | You may never see it. A steady manager has about 8% in 20 seasons, one stuck with the weakest roster about 66% (reviewer's stand-in) |
| 4 | Hall of Fame by public points that favor being best at your position? | Yes | Ratings count for more than big games |
| 5 | Keep ticket price as Low, Normal or High, once a year? | Yes, if it passes D6 | Small stakes, and a careful player can work it out |
| 6 | Cut scouts and extra seats? | Yes | Two roadmap promises go |
| 7 | Same three-year deal for every coach? | Yes | One less thing to decide. The other way is 1 to 3 years, shorter costing more |
| 8 | Hire coaches away for picks, but never sell yours? | Yes | The roadmap says trade |
| 9 | Drop D if coordinators' ratings turn out not to matter? | Yes | No stadium or tickets at all |
| 10 | Approve the save fields? | Yes | Older builds can't open the save |
