# Second season research: save size, draft order, ages and league stability

Status: research for the second season specs, 2026-12-25. Nothing is built. Specs: docs/specs/m5b-second-season-systems.md and docs/specs/m5b-second-season-design.md.

## Short version

- **The 5 MB save cap is ours, not the browser's.** Chromium stored a single 88 MB save in a test. 82% of a finished save is win probability charts.
- **An old season fits in about 9 KB** once its charts and box scores go. The season being played is what fills the save.
- **Left alone, a multi-season league drifts.** Over 25 modeled seasons, the number of 90+ stars doubled and the gap between good and bad teams halved. Shifting each year's growth by one league-wide amount held the averages for 60 seasons.
- **Kickers and punters run out.** The league starts with 36 of each for 32 teams. Half the test leagues lost a position within ten seasons.
- **The NFL's draft order rule was read on nfl.com** and is quoted below.

## Save size

Measured on 2026-12-25 with the code at d525f20: franchise seeds 1, 2 and 3, draft to champion, 285 games each, win probability model attached, size as UTF-8 JSON. This repeats the 2026-12-20 figures in docs/PERF.md exactly.

| Part (seed 1) | Bytes | Share |
| --- | --- | --- |
| Win probability series | 3,587,011 | 82% |
| of which play text | 2,863,958 | 65% |
| Players (1,871) | 305,680 | 7% |
| Box scores | 280,127 | 6% |
| Fantasy draft picks and slots | 94,026 | 2% |
| Everything else | about 120,000 | 3% |
| **Whole save** | **4,387,099** | |

The other two seeds are 4,374,043 and 4,408,626. Your own 18 or 19 games account for about 0.22 to 0.24 MB of the series.

**Where 5 MB comes from.** It is `H5_MAX_BYTES` in packages/sim/test/franchise/spec-save-support.ts, a test budget. Joseph raised it from 2 MB on 2026-12-20 so other teams' games could keep their play text. Nothing in the app checks it.

**What the browser allows.** Tested in Chromium 159 (headless, Linux), a finished save copied n times into one IndexedDB record:

| Record | Write | Read |
| --- | --- | --- |
| 4.4 MB | 39 ms | 33 ms |
| 8.8 MB | 76 ms | 53 ms |
| 21.9 MB | 190 ms | 137 ms |
| 87.7 MB | 792 ms | 625 ms |

A 6 MB `localStorage` write failed with `QuotaExceededError` in the same test. That is the 5 MB limit people remember, and franchise saves don't use it. MDN gives 60% of the disk per site for Chrome and Safari, and 10% of the disk or 10 GiB for Firefox, whichever is smaller [M]. A cap is still worth having, because the whole franchise is copied and written on every save.

**A risk that size doesn't touch.** With cross-site tracking prevention on, Safari deletes a site's stored data after seven days of Safari use without a click or tap on that site [M, W1]. A franchise meant to last months can vanish. Asking the browser for persistent storage exempts it from storage pressure eviction [M]. WebKit grants it by its own judgment, for example to a Home Screen app [W2]. Neither page says that it also lifts the seven-day rule.

**What the next milestones add.** Sizes marked measured were built from seed 1's real ids. The rest is arithmetic or another spec's estimate.

| Addition | Size | Basis |
| --- | --- | --- |
| PR 53 training log and stat lines | up to 200 KB | its spec. Its build, PR 61, reports a full save of about 4.5 MB |
| M5 stamina, injuries, depth | about 50 KB | stamina 21 KB measured, the rest arithmetic |
| M6, all steps | about 220 KB | its spec |
| Birth season per player | 24 KB | measured |
| Net growth per player, six numbers each | 53 KB | measured |
| Last off-season's change per player | 45 KB | measured |
| One old season: standings, every score, bracket, your player's line, round 1 | 9 KB | measured |

A season-end save after everything through M6 is about 5.0 MB (arithmetic). That is at the cap before old seasons are counted. At 9 KB each, it is about 5.1 MB after 10 old seasons and 5.3 MB after 30.

**Growth can't go in PR 53's log one entry at a time.** Five rating changes a player in its entry format measured 982 KB a season.

## Draft order

Read directly on 2026-12-25: NFL.com, "NFL Tiebreaking Procedures", section "Tie-Breaking Procedure For Selection Meeting" [T]. This is the same page docs/RULES.md lists as source 4, whose re-reads had failed.

| Picks | Who | Source text |
| --- | --- | --- |
| 1 to 18 | Teams not in the playoffs | "in reverse-standings order" |
| 19 to 24 | Losers of the wild card games | "based on won-loss-tied percentage in reverse-standings order" |
| 25 to 28 | Losers of the divisional games | the same |
| 29 and 30 | Losers of the conference championships | the same |
| 31 and 32 | Title game loser, then winner | "The winner of the Super Bowl game shall select last and the Super Bowl loser will select next-to-last." |

- **First tiebreak, in any group:** the lower combined winning percentage of the team's regular-season opponents picks first.
- **Then** the division or conference tiebreakers. For teams in different conferences: head to head, common games (minimum of four), strength of victory, combined ranking in points scored and allowed, net points, net touchdowns, coin toss.
- **Later rounds:** two tied teams "will alternate positions from round to round". With three or more, the team at the top of the tied group moves to the bottom for the next round and the others move up.

**Rounds:** "The Draft shall consist of seven rounds, with each round consisting of the same number of selection choices as there will be Clubs in the NFL the following League Year", plus compensatory picks for clubs that lost free agents (CBA Article 6, Section 2(a)) [C]. That is 224 picks for 32 teams. The M6 research already drops compensatory picks. A second NFL page, operations.nfl.com's draft rules, still gives the order for the old 12-team playoffs (picks 1 to 20, then 21 to 24), as the M7 session reported. The page quoted here is the one that fits 14 teams.

The 90-player off-season limit and the 53-player cut date are on NFL.com's important dates page [D].

## Ages, from real rosters

nflverse weekly rosters, 2016 to 2023, CC-BY 4.0 (the nflverse-data release repo's license, docs/DATA.md; M5 already uses this table). Regular season, players active for at least 8 games, age on September 1. Aggregates only. No name, id or player row is kept.

| Position | Mean age | Oldest tenth starts at | First-year players |
| --- | --- | --- | --- |
| QB | 27.9 | 35 | 12% |
| RB | 25.2 | 29 | 19% |
| WR | 25.3 | 29 | 17% |
| TE | 26.2 | 30 | 14% |
| OL | 26.3 | 30 | 13% |
| DL | 26.1 | 30 | 14% |
| LB | 25.6 | 29 | 17% |
| CB and S | 25.6 | 30 | 17% |
| K | 29.0 | 36 | 9% |
| P | 28.0 | 35 | 13% |

About 7.8 first-year players a team stay active for half a season or more. A seven-round draft brings in 7.

**Share gone the next season** (on no roster at all in the next season's file, regular-season weeks):

| Position | 23 to 24 | 27 to 28 | 29 to 30 | 31 to 32 | 33 to 34 |
| --- | --- | --- | --- | --- | --- |
| QB | 2% | 8% | 9% | 2% | 14% |
| RB | 6% | 14% | 28% | 44% | 20% |
| WR | 3% | 11% | 19% | 13% | 28% |
| TE | 2% | 13% | 24% | 24% | 29% |
| OL | 3% | 7% | 10% | 18% | 33% |
| DL | 2% | 5% | 14% | 20% | 33% |
| LB | 4% | 9% | 20% | 31% | 33% |
| CB and S | 3% | 7% | 18% | 19% | 34% |

Limits on this table:

- It stops at players leaving after 2022. Counting who left after 2023 means opening the 2024 file, which is held out.
- Some older groups are small. RB 33 to 34 is 10 players. The fit has to pool them and never let the rate fall with age past 30.
- 14% to 17% of rows in 2017 to 2019 have no birth date and were left out.
- "Gone" mixes retiring with nobody signing him. The game needs both, so that is fine, but it isn't a retirement rate.

**What this can't give.** How fast a rating falls with age. The game's 0 to 99 ratings have no real counterpart, and real production by age only covers the players good enough to keep their jobs, which makes aging look kinder than it is. So the age mix and the leaving rate can be fitted. The growth curve is designed, with each position's shift checked against the leaving rates above.

## Does the league stay stable?

A throwaway model, not in the repo: the real pool, fantasy draft and overall formula, then growth by age, luck, one-player training for every team, leaving at the rates above, a 7-round rookie draft and cuts to 53. It is a sketch of the design, not the build. It used 256 rookies a class; the spec now asks for 339, to match the M7 research (PR 60), so its tuning has to be redone. Its draft AI is simpler than the game's, and its draft order was by roster strength, not record.

**Ratings only, 25 off-seasons, means over 4 or 5 leagues.** Stars are projected starters with a star rating of 90 or more.

| Setup | Starter average, first to last | Stars, first to last | Team spread, first to last |
| --- | --- | --- | --- |
| Growth, no training | 63.4 to 65.8 | 52 to 55 | 1.82 to 1.03 |
| Growth and training | 63.4 to 66.1 | 52 to 104 | 1.82 to 0.91 |
| Rookie strength tuned | 63.1 to 62.3 | 48 to 46, peaking at 83 in season 6 | 1.82 to 1.07 |
| Tuned, and each year's growth centered | 63.1 to 62.9 | 48 to 43, peaking at 62 in season 4 | 1.82 to 1.17 |
| The same, with half again the draft's misjudging in every off-season choice, luck and centering a little lower | 63.1 to 62.8 | 48 to 45, peaking at 66 in season 4 | 1.82 to 1.37 |

What it says:

1. **Training has to be paid for.** Points that last for good double the stars unless natural growth is set with training on. Taking back half the trained points each year overshot the other way, to about 24 stars.
2. **Tuning rookies alone leaves a hump** in seasons 3 to 8, because the first league's young players are as good as its veterans and then keep growing. Centering takes most of it out.
3. **Teams grow alike.** Bad teams pick first and every team sees the same ratings. Teams misjudging players keeps part of the gap. It didn't keep all of it.

**60 seasons.** Eight leagues, centered in full, misjudging at one and a half times the draft's, ratings only:

| Season | Starter average | Stars | 90+ overall, per league | Mean age | Team spread |
| --- | --- | --- | --- | --- | --- |
| 1 | 63.2 | 47 | 0.8 | 26.0 | 1.85 |
| 4 | 63.3 | 66 | 3.0 | 26.4 | 1.86 |
| 11 | 63.0 | 54 | 6.1 | 26.5 | 1.51 |
| 31 | 63.0 | 55 | 3.1 | 26.4 | 1.57 |
| 56 | 63.0 | 53 | 5.0 | 26.5 | 1.48 |

The changes come in the first ten seasons. After that nothing trends. Stars rise by about 40% early, then settle near 50 to 55.

**With games.** The centered setup (misjudging at one and a half times the draft's) played ten full seasons through the real engine, standouts on, all of a season's training already in. Eight leagues started. Four finished. The other four stopped when a team had no kicker or punter. In the four that finished:

| Per team-game | Season 1 | Seasons 2 to 10, lowest to highest |
| --- | --- | --- |
| Points | 22.6 | 22.3 to 22.8 |
| Yards | 359 | 357 to 361 |
| Turnovers | 1.18 | 1.19 to 1.27 |
| Sacks | 2.57 | 2.44 to 2.55 |
| Interceptions | 0.78 | 0.77 to 0.86 |
| SD of team win percentage | 0.149 | 0.141 to 0.163 |

Interceptions ran up to 11% over season 1. Four leagues is too few to call that drift, and too many to ignore.

**Repeat champions:** 4 of 36 in the model. In the NFL, 2 of 24, for title games ending the 1999 to 2023 seasons (nflverse schedules). Both samples are small.

## Sources

| # | Source | Read |
| --- | --- | --- |
| T | NFL.com, "NFL Tiebreaking Procedures", https://www.nfl.com/standings/tie-breaking-procedures | 2026-12-25, directly |
| D | NFL.com, "2026-27 National Football League important dates", https://www.nfl.com/news/2026-27-national-football-league-important-dates | 2026-12-25, directly |
| C | NFL-NFLPA Collective Bargaining Agreement, March 15, 2020, the NFLPA's own copy, https://nflpaweb.blob.core.windows.net/website/PDFs/CBA/March-15-2020-NFL-NFLPA-Collective-Bargaining-Agreement-Final-Executed-Copy.pdf | 2026-12-25, directly |
| M | MDN, "Storage quotas and eviction criteria", https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria | 2026-12-25, directly |
| W1 | WebKit, "Full Third-Party Cookie Blocking and More", https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/ | 2026-12-25, directly |
| W2 | WebKit, "Updates to Storage Policy", https://webkit.org/blog/14403/updates-to-storage-policy/ | 2026-12-25, directly |
| R | nflverse weekly rosters, 2016 to 2023, https://github.com/nflverse/nflverse-data/releases/tag/weekly_rosters | CC-BY 4.0 |
| G | nflverse schedules, seasons 1999 to 2023 only | CC-BY 4.0, same repo |

## Proposed docs/RULES.md rows

For the milestone that builds the rookie draft, in a new section, "Franchise rookie draft".

| Rule | In the game | Source | Checked | Status |
| --- | --- | --- | --- | --- |
| Draft order, round 1 | Non-playoff teams 1 to 18, then losers by round, the title game loser 31st and the winner 32nd. Worst record first inside each group. | T | 2026-12-25 | confirmed |
| Ties in the order | Lower strength of schedule first, then the division, conference or cross-conference steps. | T | 2026-12-25 | confirmed |
| Later rounds | Tied teams rotate places each round. | T | 2026-12-25 | confirmed |
| Seven rounds, 224 picks | No compensatory picks. The NFL adds up to 32. | C Art. 6 s. 2(a) | 2026-12-25 | confirmed, compensatory picks not used |
| Off-season roster limit | 90 players, 53 by the first week. The game never gets near 90. | D | 2026-12-25 | confirmed |
