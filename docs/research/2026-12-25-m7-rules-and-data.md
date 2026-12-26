# M7 research: rookie draft and scouting rules, and what the data can ground

Status: research for the M7 draft specs, 2026-12-25. Nothing here is built. The proposed docs/RULES.md rows at the end go in with the milestone that builds each rule.

## Short version

- There is no college production data in nflverse. College stat lines have to be designed.
- Once you know where a player was picked, his 40 time says almost nothing more about whether he becomes a starter. In the game it will say more, because the engine turns the 40 straight into Speed.
- Real drafts miss a lot, even at the top. Joseph settled on 2026-12-25 that ratings stay public in the rookie draft anyway, so the scouting error below isn't used. The misses come from growth.
- Two NFL pages disagree on the draft order. Only one fits a 14-team playoff.

## Sources read

All read directly on 2026-12-25.

| # | Source | What it is |
| --- | --- | --- |
| R | NFL Football Operations, "NFL Draft Rules", https://operations.nfl.com/calendar-events/nfl-draft/nfl-draft-rules | Primary |
| N | NFL Football Operations, "NFL Scouting Combine", https://operations.nfl.com/calendar-events/nfl-draft/nfl-scouting-combine | Primary |
| B | NFL.com, "NFL Tiebreaking Procedures", section "Tie-Breaking Procedure For Selection Meeting", https://www.nfl.com/standings/tie-breaking-procedures | Primary. Source 4 in docs/RULES.md |
| C | NFL-NFLPA Collective Bargaining Agreement, March 15, 2020, Article 6, https://nflpaweb.blob.core.windows.net/website/PDFs/CBA/March-15-2020-NFL-NFLPA-Collective-Bargaining-Agreement-Final-Executed-Copy.pdf | Primary, the NFLPA's copy |
| D | NFL.com, "2026-27 National Football League important dates", https://www.nfl.com/news/2026-27-national-football-league-important-dates | Primary. Source 5 in docs/RULES.md |

**The conflict.** R puts non-playoff teams in slots 1 to 20 and wild card losers in 21 to 24. B says 1 to 18 and 19 to 24. With 14 playoff teams, 18 miss out and 6 lose in the wild card round, so B is right and R's numbers are left over from the 12-team playoffs. Use B.

## The rules, and what the game does with each

Owner says which spec builds it. "Second season" is the milestone before M6 C, specified separately.

| Real rule | Source | Game | Owner |
| --- | --- | --- | --- |
| Seven rounds, one pick per club per round | R, C Art. 6 s. 2(a) | Keep | Second season |
| Order: 1 to 18 worst record first, then wild card losers 19 to 24, divisional losers 25 to 28, conference losers 29 and 30, title game loser 31, winner 32 | B | Keep | Second season |
| Ties go to the club with the weaker schedule, then listed tiebreakers. Tied clubs then rotate places each round | B | Keep | Second season |
| Clubs may trade picks and players at any time before and during the draft | R | Keep, within M6 E's limits | M7 B |
| 8 minutes a pick in round 1, 7 in round 2, 5 in rounds 3 to 6, 4 in round 7 | R | Drop. M4 already ruled out a pick clock that pressures nothing | None |
| Up to 32 compensatory picks, at the end of rounds 3 to 7 | R, C Art. 6 s. 2(a) | Drop, as M6 does | None |
| Three regular seasons must have passed since high school | C Art. 6 s. 2(b) | Drop. Every prospect in the class is eligible | None |
| Supplemental draft | C Art. 6 s. 2(c) | Drop | None |
| One combine, by invitation, about 300 players | N | Keep: one set of results for every prospect | M7 A |
| Medical checks are the combine's top priority, then up to 60 interviews of 15 minutes per team | N | Drop. Joseph ruled out extra layers, and the game has no medical history | None |
| Pro days and private workouts | D, R | Drop, by Joseph's rule | None |
| Undrafted players are free to sign with any club once the draft is over | C Art. 6 s. 11 | Keep: they join the free players | M6 A |

## Data check

Run on Joseph's PC on 2026-12-25 with nflreadpy: `load_draft_picks`, `load_combine`, `load_snap_counts`. Draft classes 2012 to 2020 and seasons 2012 to 2023 only. 2024 and 2025 were filtered out before any figure was computed. Draft picks carries career totals that run to the present, so those columns were not used.

**License.** All three tables come from Pro Football Reference through nflverse, the source whose terms Joseph already ruled on for the combine (docs/DATA.md, Licenses). His ruling covered the combine only. Draft picks and snap counts were read here as totals, to check the designed numbers against. **No table from them ships.** Shipping one would need its own ruling.

### College stats: none

Neither table has a college production column. Draft picks has `college` and an id for a college stats site, combine has `school` and the same id. That site is another source with its own terms, not checked. Recommendation: design the stat lines. The players are fictional, so real lines would only set the scale.

### How often picks work out

Starter means at least 8 games in a season with half his unit's snaps. Kickers, punters and long snappers left out. 2,241 picks.

| Picked | Players | Starter in year 1 | Starter in any of the first 4 years | Never played half the snaps in a game | Mean such games in 4 years |
| --- | --- | --- | --- | --- | --- |
| 1 to 10 | 90 | 73% | 96% | 1% | 44.6 |
| 11 to 32 | 198 | 53% | 90% | 1% | 38.2 |
| Round 2 | 282 | 43% | 75% | 3% | 30.8 |
| Round 3 | 330 | 23% | 63% | 11% | 22.4 |
| Round 4 | 343 | 12% | 48% | 19% | 15.1 |
| Round 5 | 311 | 10% | 35% | 25% | 12.1 |
| Round 6 | 341 | 5% | 21% | 40% | 7.3 |
| Round 7 | 346 | 3% | 15% | 56% | 4.6 |

- Rank correlation between pick and those games: 0.62 across the draft, 0.26 inside round 1. Inside round 1 the order is a weak guide.
- **Weak side of this measure:** high picks are given playing time because they were high picks, so it makes teams look better at drafting than they are. It also counts starts, not quality.

### How big the scouting error should be (not used, ratings stay public)

A throwaway simulation, designed and not fitted: 339 prospects of normally spread quality, the top 224 by a noisy grade are picked. Error is in units of how spread out the prospects are.

| Error size | Rank correlation, whole draft | Inside round 1 | True top 10 taken in round 1 |
| --- | --- | --- | --- |
| 0.4 | 0.84 | 0.63 | 95% |
| 0.6 | 0.72 | 0.47 | 85% |
| 0.8 | 0.62 | 0.39 | 73% |
| 1.0 | 0.54 | 0.32 | 63% |
| Real | 0.62 | 0.26 | not known |

An error of 0.8 matches the real whole-draft number, but that number also holds four years of growth, injuries and playing time. The game models those separately. **Start the total error of a team's draft board at 0.6** and let growth supply the rest. It is a starting point for tuning. The final size waits for the second season's class and growth numbers.

### The combine

Players a year, 2010 to 2023: about 339. Share who have a result, by position:

| Position | 40 | Bench | Shuttle | Cone |
| --- | --- | --- | --- | --- |
| QB | 87% | 3% | 75% | 74% |
| RB | 92% | 74% | 56% | 54% |
| WR | 92% | 69% | 66% | 62% |
| TE | 86% | 72% | 61% | 59% |
| OL | 89% | 72% | 73% | 70% |
| DL | 89% | 73% | 64% | 62% |
| LB | 88% | 72% | 59% | 57% |
| CB | 93% | 73% | 57% | 55% |
| S | 87% | 75% | 55% | 52% |

Players listed only as DB count as CB. Only 43% have all six drills, jumps included.

**What the 40 adds.** Once draft position is taken out, the rank correlation between a 40 time and those games is between -0.16 and 0.14 at every position, with no steady sign. Teams have already priced it in. In the game the combine carries real information, because `ratingFromMeasurements` (packages/sim/src/engine/players.ts:68) defines Speed as the 40's percentile at the position, Strength as bench and weight, Agility as cone and shuttle. A generated 40 time is Speed in another form. That makes the combine easy to read and useful for one thing the game cares about: Speed 90 turns on star plays at QB, RB, WR and TE.

The cut points in data/players/distributions.json stop at the 5th and 95th percentile on purpose, so no single real player's result ships. A Speed of 95 or 40 needs a designed extension past both ends. QB has no bench table, K has no drill tables and P has weight only.

### Class makeup

Drafted per class, 2012 to 2020: DL 44, OL 42, CB 38, LB 33, WR 32, RB 23, TE 14, S 13, QB 12, K 2, P 2. About 255 with compensatory picks, against the game's 224. Quarterbacks go early for their number: 28 of 288 first-round picks, from 5% of the class. Passed to the second season spec, which owns the class.

## Proposed docs/RULES.md rows

| Rule | In the game | Source | Checked | Status |
| --- | --- | --- | --- | --- |
| Trading during the draft | Picks and players can be traded until a pick is made. | R | 2026-12-25 | confirmed |
| Combine | One set of results per prospect. The NFL invites about 300. | N | 2026-12-25 | designed (the NFL figure is confirmed) |
| Not in the game | Pick clock, compensatory picks, supplemental draft, eligibility rules, medical checks, interviews, pro days. | R, N, C, D | 2026-12-25 | confirmed, not used |

The draft order rows belong to the second season spec.
