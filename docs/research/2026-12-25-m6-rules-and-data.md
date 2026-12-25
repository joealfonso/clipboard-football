# M6 research: contract, cap, free agency and trade rules, and what the data can ground

Status: research for the M6 draft specs, 2026-12-25. Nothing here is built. The proposed docs/RULES.md rows are at the end. They go into RULES.md with the milestone that builds each rule, not before.

## Short version

- The rules come from the signed 2020 collective bargaining agreement (CBA), which runs through 2030, and from nfl.com and operations.nfl.com. I read the pages and the CBA sections directly on 2026-12-25.
- The real contract data is good enough to show what a believable cap looks like, but **its source doesn't allow derived works without written permission**. Recommendation: ship designed salary numbers and don't commit anything computed from it.
- The draft pick value chart in the nflverse organization has **no license**. Recommendation: a designed curve.

## Sources read

| # | Source | What it is |
| --- | --- | --- |
| C | NFL-NFLPA Collective Bargaining Agreement, March 15, 2020, 456-page PDF, https://nflpaweb.blob.core.windows.net/website/PDFs/CBA/March-15-2020-NFL-NFLPA-Collective-Bargaining-Agreement-Final-Executed-Copy.pdf | Primary. The NFLPA's own copy |
| F | NFL.com, "2026 NFL Free Agency questions & answers", https://www.nfl.com/news/2026-nfl-free-agency-questions-answers | Primary |
| T | NFL Football Operations, "Types of free agents", https://operations.nfl.com/calendar-events/nfl-free-agency/types-of-free-agents | Primary |
| L | NFL Football Operations, "Contract language", https://operations.nfl.com/inside-football-ops/nfl-operations/nfl-free-agency/contract-language | Primary |
| D | NFL.com, "2026-27 National Football League important dates", https://www.nfl.com/news/2026-27-national-football-league-important-dates | Primary. Same page as source 5 in docs/RULES.md, now read directly |
| S | NFL.com, "NFL announces 2026 salary cap set at $301.2 million per team", https://www.nfl.com/news/nfl-announces-2026-salary-cap-set-at-301-2-million-per-team | Primary |
| P | NFL.com, "Browns propose rule allowing teams to trade draft picks five years into future", https://www.nfl.com/news/browns-propose-rule-allowing-teams-to-trade-draft-picks-five-years-into-future | Primary for the rule in force in March 2026 |

Not found in a primary source, so not used:

- **How ticket money is split with the visiting team.** The CBA says gate receipts are shared but not how. The split is in the league's constitution, which I didn't find on an NFL host. The game's revenue is designed anyway.
- **The outcome of the five-year pick proposal.** Search results from several outlets, one of them an nfl.com mirror, say the Browns withdrew it on March 30, 2026, so the limit stays at three years. I did not open those pages.

One conflict between two primary pages: F and T give slightly different 2026 tender amounts for restricted free agents (for example $3.520 million and $3.547 million for right of first refusal). The game drops restricted free agency, so nothing depends on it.

## The rules, and what the game does with each

Keep means the game follows it. Simplify means the idea stays and the detail goes. Drop means it is not in M6.

### Cap and contracts

| Real rule | Source | Game | Why |
| --- | --- | --- | --- |
| The 2026 cap is $301.2 million per club, up from $279.2 million | S | Simplify: a flat, designed cap of $300 million every season | A cap that grows makes every old contract look cheap and every number hard to compare. Growth adds math, not a decision |
| Clubs must be under the cap when the league year starts (March 11, 2026) | F | Keep: checked when the off-season starts and at every signing and trade | It is what makes the cap a cap |
| A signing bonus is spread evenly over the contract, five years at most | C Art. 13 s. 6(b)(i) | Simplify: each contract has a yearly salary and a length of 1 to 4 years. Length sets a guaranteed share, spread evenly over the deal | Keeps the trade-off (a held price against a costly exit) in one choice |
| Cut or trade a player and the unspread bonus counts now. After June 1 it moves to next year. Two early cuts a year may use the June 1 treatment | C Art. 13 s. 6(b)(ii) | Simplify: an off-season cut puts all the guaranteed money left on the coming season. A cut during the season puts this year's share on this season and the rest on the next. No early June 1 designation | "Dead money" is the best cap lesson there is. Without the split, a losing team could clear every bad deal into unused room in the last week |
| A traded player's new team doesn't take on his bonus | C Art. 13 s. 6(b)(ii)(3) | Keep: the old team keeps the guaranteed money, the new team pays the salary | Makes trading a bad contract cost something |
| In the off-season only the 51 highest cap numbers count in full | C Art. 13 s. 6(a)(i) | Drop: every contract counts | Invisible bookkeeping |
| Unused cap room can carry over, up to 100% | F, C Art. 13 | Drop in M6 | Rewards doing nothing and is hard to show. Easy to add later |
| Clubs must spend 90% of the cap in cash over set periods (2024 to 2026 is one) | C Art. 12 s. 9 | Drop as a rule. AI teams aim to spend near the cap | The player should be allowed to be cheap and lose |
| Minimum salary by credited seasons: in 2026 $885,000 for none, up to $1.3 million for seven or more | C Art. 26 s. 1, T | Simplify: one minimum, $1 million | The step by experience changes no decision |
| Rookie contracts: four years if drafted, three if not, with a team option for a fifth year on first-round picks | C Art. 7 s. 3 and 7 | Simplify: every drafted rookie gets four years at a salary fixed by his pick. No fifth-year option | Cheap rookies are why picks are worth trading for |
| Restructures, incentives, escalators, option bonuses, the veteran salary benefit | L | Drop | Each is a way to move the same money around |

### Free agency and re-signing

| Real rule | Source | Game | Why |
| --- | --- | --- | --- |
| Four or more accrued seasons and an expired contract: unrestricted, free to sign anywhere | F, T | Simplify: every expired contract makes an unrestricted free agent | One kind of free agent |
| Three accrued seasons: restricted, with tenders, offer sheets and matching. Fewer: exclusive rights | F, T | Drop. The four-year rookie contract does the same job | Two more kinds of player to explain for little play |
| One franchise or transition tag per club per year. The tag is a one-year offer from an average of top salaries at the position, or 120% of his last salary if that is higher | F, C Art. 10 s. 2 | Drop in M6, first candidate to add later | It is a good decision, but re-signing has to work first |
| Two days of negotiating before the period opens | F, D | Drop | No decision |
| Signing goes on after the first wave, all season | F | Keep: a short bidding period in the off-season, then open signing until the playoffs | Needed to replace injured players |
| Compensatory draft picks for lost free agents | C Appendix V | Drop | A hidden formula |

### Rosters and trades

| Real rule | Source | Game | Why |
| --- | --- | --- | --- |
| 53 players on the active and inactive list in the season | C Art. 25 s. 4, D | Keep | Already in the game |
| 90 players in the off-season, cut to 53 by August 30, 2026 | D | Keep: up to 90 in the off-season, 53 by week 1 | The cut-down is the decision. Few teams will get near 90 |
| A cut player with under four credited seasons goes through waivers, and after the trade deadline veterans do too | D, L | Drop: a cut player is a free agent at once | A claim order nobody would see |
| Practice squad of 16, or 17 with an international player | L, D | Drop | Already out since M4 |
| 48 active on game day, 47 with fewer than eight linemen | C Art. 25 s. 1 | Drop | M5's call, not M6's |
| Trading ends November 10, 2026, after week 9, and reopens March 11, 2027 | D | Keep: the deadline as built, reopening in the off-season | Already in the game |
| Picks can be traded up to three years ahead | P | Simplify: this year's and next year's picks. A shorter limit than the real one | A pick three seasons out has almost no meaning in a new franchise, and it triples what the trade screen lists |

This page also settles one thing docs/RULES.md marks `unconfirmed`: the game-day active list of 48 (47 with fewer than eight offensive linemen) is CBA Article 25, Section 1, now read in the NFLPA's copy.

## Data check

### Contracts

`nflreadpy.load_contracts()` (docs/DATA.md section 9). 54,330 contracts in the copy downloaded on 2026-12-25, with year-by-year cap numbers. I looked only at 2016 to 2023. The 2024 and 2025 seasons were left alone.

**License: a real problem.** The nflverse release repo is CC-BY 4.0. But the data comes from Over The Cap, and its terms (https://overthecap.com/terms-and-conditions, read 2026-12-25) say you "may not create derivative works", ban building a database from it by any systematic retrieval without written consent, and bar supplying it to websites as comprehensive information on contracts or player valuations. nflverse's license can't be assumed to override that. This is not legal advice. It is stricter than the Pro Football Reference case Joseph accepted in November (docs/DATA.md, Licenses).

What the data could ground, in round numbers for orientation only:

- **Pay is steep.** A team's five highest-paid players take about a third of its cap and its top ten about half. About 20 of its top 53 are near the minimum.
- **Quarterbacks are the outlier.** The best-paid quarterback takes about a sixth of the cap. The 32nd takes about a fiftieth.
- **The lines cost the most as groups.** The defensive line is a little over a fifth, the offensive line a little under.
- **Bigger deals usually run three or four years.** About half of the money in them is guaranteed.

What it can't ground:

- **Salary by rating.** The game's ratings are its own. There is no real 0 to 99 rating to line salaries up with, so any salary-by-rating curve is designed, whatever the data says. Rank at a position is the closest honest link.
- **Morale, asking prices and AI bidding.** Designed.

**Decision (Joseph, 2026-12-25): designed numbers, as recommended.** Ship designed salary numbers, labeled designed, checked by eye against the bullets above. Commit no table computed from the contract data. If Joseph wants fitted numbers, the first step is an email to Over The Cap for permission. No player name or contract goes in the repo either way.

### Draft pick values

Section 8 of docs/DATA.md points to data/draft_values.csv in github.com/nflverse/nfldata. It has five charts (Stuart, Johnson, Hill, Over The Cap, Pro Football Focus) for about 260 picks. The repo has **no license file** (checked 2026-12-25), and the charts belong to five different authors. So docs/ROADMAP.md's plan to value picks "with a draft value chart from nflverse" doesn't pass its own license check.

**Decision (Joseph, 2026-12-25): designed, as recommended.** A designed curve in trade units: the value a pick's rookie class would have under the game's own trade model, averaged over simulated drafts. That is better than a borrowed chart anyway, because it prices the game's rookies and not real ones. The shape to expect, common to all five charts, is a steep drop in the first round and a long, shallow tail.

### Revenue

nflverse has no ticket prices, attendance or revenue tables that the project uses. All designed.

## Proposed docs/RULES.md rows

For the milestone that builds each one. A new section, "Franchise contracts and free agency (M6)", with the values in data/franchise files rather than the rule set file.

| Rule | In the game | Source | Checked | Status |
| --- | --- | --- | --- | --- |
| Salary cap | Every team has the same cap, $300 million each season. The NFL's 2026 cap is $301.2 million and changes each year. | S | 2026-12-25 | designed (the NFL figure is confirmed) |
| Under the cap | No signing or trade may put a team over the cap. The NFL requires compliance from the start of the league year. | F | 2026-12-25 | simplified from a confirmed rule |
| Guaranteed money | A share of the deal set by its length, spread evenly over the contract. The NFL spreads a signing bonus evenly, over five years at most. | C Art. 13 s. 6(b)(i) | 2026-12-25 | simplified from a confirmed rule |
| Cutting a player | What is left of his guaranteed money counts against the cap: all at once in the off-season, split between this season and the next during a season. The NFL's dividing line is June 1. | C Art. 13 s. 6(b)(ii)(1) and (2) | 2026-12-25 | simplified from a confirmed rule |
| Trading a player under contract | The old team keeps the guaranteed money. The new team takes the salary. | C Art. 13 s. 6(b)(ii)(3), s. 6(f)(i) | 2026-12-25 | confirmed |
| Minimum salary | $1 million for everyone. The NFL's 2026 minimum runs from $885,000 to $1.3 million by credited seasons. | C Art. 26 s. 1(a), T | 2026-12-25 | designed (the NFL figures are confirmed) |
| Rookie contracts | Four years at a salary set by the pick. No fifth-year option. | C Art. 7 s. 3(a) | 2026-12-25 | simplified from a confirmed rule |
| Free agents | Any player whose contract has expired can sign with any team. The NFL asks for four accrued seasons. | F, T | 2026-12-25 | simplified from a confirmed rule |
| Off-season rosters | Up to 90 players, down to 53 by week 1. | D | 2026-12-25 | confirmed (the NFL's date is August 30, 2026) |
| Trade window | Closes after week 9 and reopens in the off-season. | D | 2026-12-25 | confirmed |
| Trading picks | This year's and next year's. The NFL allows three years ahead. | P | 2026-12-25 | designed limit inside a confirmed rule |
| Not in the game | Restricted and exclusive-rights free agents, tags, waivers, practice squads, the top-51 rule, carryover, early June 1 designations, compensatory picks, the cash spending floor. | C, F, T, L | 2026-12-25 | confirmed, not used |

`simplified from a confirmed rule` is a new status. RULES.md allows `confirmed`, `unconfirmed` and `designed` today, so either the list grows or these rows read `designed` with the real rule beside them.
