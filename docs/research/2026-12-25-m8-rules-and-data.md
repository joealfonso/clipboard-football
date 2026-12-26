# M8 research: coaches, job security and the Hall of Fame

Status: research for the M8 draft specs, 2026-12-25. Nothing here is built.

## Short version

- NFL teams change head coaches about 7 times a year, 22% of teams, and another 1.75 teams a year change during the season.
- Losing gets a coach fired, but not every time: 57% are gone after winning a quarter of their games or fewer, 42% between a quarter and 40%, and 3% after a playoff season.
- **A new coach didn't help.** Teams that changed did about as well the next year as teams with the same record that didn't.
- The Hall of Fame changed its rules for the Class of 2027. Older pages describe the old ones.
- No primary page was found for the league's own rules on hiring a coach who is under contract. Trades for coaches do happen.

## Sources read

All opened on 2026-12-25.

| # | Source | What it is |
| --- | --- | --- |
| H | NFL.com, "Pro Football Hall of Fame overhauls selection process ahead of Class of 2027 election", https://www.nfl.com/news/pro-football-hall-of-fame-overhauls-selection-process | League site, reporting the Hall's change. The Hall's own site is blocked from here |
| G | NFL.com, "Cardinals, Eagles reach settlement regarding tampering over HC hire of Jonathan Gannon", https://www.nfl.com/news/cardinals-eagles-reach-settlement-regarding-tampering-over-hc-hire-of-jonathan-g | League site |
| P | NFL.com, "Broncos agree to deal with Saints to hire Sean Payton as head coach", https://www.nfl.com/news/broncos-sean-payton-head-coach-deal-saints | League site |
| R | NFL.com, "The Rooney Rule", https://www.nfl.com/causes/inclusion/the-rooney-rule | Primary |
| D | NFL.com, "2026-27 National Football League important dates", https://www.nfl.com/news/2026-27-national-football-league-important-dates | Primary |

## The rules, and what the game could do with each

| Real rule or practice | Source | Suggested |
| --- | --- | --- |
| A team can get a coach who is under contract elsewhere by giving that team draft picks. Denver gave New Orleans a first and a second for Payton in 2023. NFL.com's own pages disagree on which side a later third-round pick went to | P | Keep: coaches under contract cost picks |
| Contact with another team's coach at the wrong time costs picks. Arizona and Philadelphia settled by swapping third-round picks | G | Drop. Asking is always allowed |
| Teams must interview at least two outside candidates who are people of color or women for head coach and coordinator jobs | R | Drop. The game has no interviews, and coaches are fictional |
| Players are eligible for the Hall after five years retired | H | Shorten. Five more seasons is a very long wait in a game |
| Voters pick up to six people and 80% must agree. The Hall expects three to seven a year, most likely five or six | H | Keep the size, drop the vote |
| Teams with a new head coach may start off-season workouts two weeks early, on April 5 instead of April 19 | D | Drop |

**Not found on a primary page:** the full text of the anti-tampering policy, including what a team may refuse when another wants its coach. Assistant coaches are the unclear part. Nothing in the game should claim to follow it.

## Data check: how often coaches change

Run on Joseph's PC on 2026-12-25 with nflreadpy `load_schedules`, whose `home_coach` and `away_coach` columns name the head coach of each game. Seasons 2012 to 2023 only. 2024 and 2025 were never loaded. Schedules are already used by the project (docs/DATA.md). Counts only: no coach's name is kept or shipped.

"Changed" means a different coach in the first game of the next season. It counts retirements and coaches who left by choice, not only firings. 352 team seasons.

| Share of games won | Team seasons | Changed by next season | Changed during the season |
| --- | --- | --- | --- |
| 25% or less | 51 | 57% | 16% |
| 25 to 40% | 55 | 42% | 5% |
| 40 to 50% | 83 | 19% | 7% |
| 50 to 60% | 47 | 15% | 2% |
| 60 to 75% | 88 | 2% | 0% |
| Over 75% | 28 | 4% | 0% |

- Missed the playoffs: 35% changed (214). Made them: 3% (138).
- By year on the job: 12% after year 1, 24% after year 2, 29% after year 3, 31% after year 4. Coaches already in place in 2012 are counted from there, so later years are blurred and small.

**Does changing help?** Share of games won the next season:

| This season | Kept the coach | Changed |
| --- | --- | --- |
| 25% or less | 39% (22) | 41% (29) |
| 25 to 40% | 41% (32) | 44% (23) |
| 40 to 50% | 48% (67) | 45% (16) |

Differences of 2 to 4 points on groups this small mean nothing. Bad teams improve either way. **Weak side:** teams choose whom to fire, so this isn't a fair test of coaching.

## Not in the data

nflverse has no attendance, ticket price, revenue, staff salary or stadium cost table that the project uses, and no coordinator names were found in the tables checked. All of that has to be designed.

## Proposed docs/RULES.md rows

| Rule | In the game | Source | Checked | Status |
| --- | --- | --- | --- | --- |
| Trading for a coach | A coach under contract costs draft picks. | P | 2026-12-25 | unconfirmed (one example, no policy text) |
| Hall of Fame wait | Shorter than the real five years. | H | 2026-12-25 | designed (the real figure is confirmed) |
| Hall of Fame class size | The Hall expects three to seven a year. | H | 2026-12-25 | designed from a confirmed figure |
