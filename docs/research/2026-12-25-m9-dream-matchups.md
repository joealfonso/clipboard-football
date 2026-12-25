# M9 research: dream matchups, two versions and what each can support

Status: research, 2026-12-25. Nothing here is built. The roadmap gives M9 one line, "Historical dream matchups", marked stretch. The original brief isn't in the repo. **Which version to build is Joseph's call.** No spec is written until he picks.

## The two versions

| | 1. Your league's past | 2. Real past teams |
| --- | --- | --- |
| What it is | Pick any two champions, or any two of your own teams, from different seasons. Play or sim one game | Pick two real teams from 1999 to 2023 |
| Can it ship? | Yes. Every name is fictional | No. CLAUDE.md: real rosters are "local-only and gitignored". It would run only on a computer that builds the data itself, not on the web or a phone |
| Are the players themselves? | Yes, with the exact ratings they had | Mostly not. See below |
| Needs | The second season, plus one saved roster per season | A local data build, and ratings for real players, which don't exist |
| Weak side | Empty until a franchise is a few seasons old. No nostalgia for real teams | Only Joseph can play it |

**Recommendation: version 1.** Version 2 can follow as a private extra. It shares the picker and the game.

## Why real players wouldn't be themselves

nflverse has rosters and weekly player stats back to 1999. What it lacks is ratings. In the game only Speed, Strength and Agility come from measurements. Awareness and every position skill are designed draws (data/players/ratings.json), so a real quarterback's accuracy would have to be worked out from his stats, by a method nobody has built or tested. For linemen there is close to nothing to work from.

What does hold up is how good the **team** was, below.

## Data check: how strong real teams were

Run on Joseph's PC with nflreadpy `load_schedules`, regular seasons 1999 to 2023. 2024 and 2025 were never loaded. Margin per game, with home field taken out at 2.1 points. 797 team seasons. No opponent adjustment.

| Measure | Points a game |
| --- | --- |
| Spread between teams (SD) | 6.3 |
| Correlation of odd weeks with even weeks | 0.52, so a full season is about 68% real and the rest luck |
| Spread with the luck taken out | about 5.2 |
| 1st, 5th, 95th, 99th percentile | -13.4, -10.5, +9.9, +12.6 |
| Best season | +19.7, or about +13 with the luck taken out |

Scoring has moved too: 20 to 22 points a team a game before 2008, 22 to 25 from 2012 to 2020. The engine is fitted to 2016 to 2023, so any older team would be playing modern football.

## Engine check: can it play a great team?

Throwaway script, real engine, average coach on both sides. One team has every rating raised by the shift, the other is an ordinary generated team. 500 games a row, home side alternating.

| Shift | Margin | Wins | Score |
| --- | --- | --- | --- |
| 0 | -0.2 | 51% | 22 to 23 |
| +3 | +4.1 | 63% | 25 to 21 |
| +6 | +7.7 | 71% | 27 to 19 |
| +9 | +11.8 | 84% | 29 to 17 |
| +12 | +15.4 | 88% | 31 to 15 |
| +16 | +20.4 | 95% | 35 to 14 |

Margins are within 1.2 points either way. It is close to a straight line, about 1.3 points a game for each rating point. The best real team of the period needs a shift of about 10. All 3,000 games finished without an error.

## What version 1 needs from the second season

**This one is time-sensitive.** The second season throws old rosters away at each rollover (m5b-second-season-systems.md, Archive), so a season that ends before a roster is saved can never be replayed.

- **Store at each rollover:** the champion's roster and the user's roster, with ratings as they were that season.
- **Size:** a player takes 193 bytes today (measured), so a 53-man roster is about 10 KB and two are about 20 KB a season (arithmetic). Thirty seasons is about 0.6 MB, which takes the second season's estimate from 5.3 to about 5.9 MB against a 6 MB budget. Too tight. Saving only the 33 who play and packing ratings as plain numbers should bring it to a few KB a team. That has to be measured.
- M8's career totals have the same problem and should be stored in the same change.

## Not checked

- The rights to use real team or player names privately or publicly. The project's rule already keeps them out of public builds, so nothing here depends on it.
- Whether 53 ratings rebuilt from stats would make a real team feel right. That is the test version 2 would have to pass first.
