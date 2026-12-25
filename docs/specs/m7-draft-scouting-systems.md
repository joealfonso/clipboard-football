# M7: Draft and scouting (systems)

Draft, 2026-12-25. For Joseph's approval. Nothing here is approved or built. Screens: m7-draft-scouting-design.md. Rules, data and licenses: docs/research/2026-12-25-m7-rules-and-data.md ("research").

Numbers are **designed** unless marked **measured** or **arithmetic**. **[P]** is provisional: it depends on M6 (m6-front-office-systems.md) or the second season, whose spec doesn't exist yet. **Stand-in** marks a figure measured on 2026-12-25 in a throwaway model: today's draft pool (40 seeds) cut to a 339-player class with research's position mix, no kickers or punters, simple needs. It shows direction and size. The soak replaces it.

## Goal
For Joseph, running one team over several seasons: make each rookie pick a judgment, and let him trade picks while the draft runs.

## Non-goals
- Scout hiring or budgets (M8), hidden potential, interviews, pro days, medical flags, mock drafts, extra reports, compensatory picks, supplemental draft, pick clock. No AI-to-AI or three-team trades during the draft.
- The rookie class, draft order, ages, growth, rollover (second season). Pick ownership and values, contracts, signings, cuts (M6).
- Trading slots in the fantasy draft. M4 deferred that to M7 and docs/ROADMAP.md lists it under M7, so leaving it out is a change (question 8).
- Any change to the fantasy draft, quick play, calibration or the engine. No tuning on 2024 or 2025. No college or draft table ships.

**This reverses a settled rule** for the rookie draft only: the public board (B7 in m4-franchise-core.md; rating fog was option 4 in m4-ai-draft-tuning.md, not taken). Joseph must approve.

## What must exist first
| Needed | From | For |
| --- | --- | --- |
| A rookie draft of 7 rounds, a class of about 339, an off-season step to open it in | Second season [P] | A |
| Rookie ids never reused in a later season, and unrelated to quality (see Leaks) | Second season [P] | A |
| Each position's mean and SD of overall in the class, from its own config, not from the class just drawn | Second season [P] | A |
| Free player signing, the AI fill rule | M6 A [P] | A, undrafted rookies |
| Pick ownership, trades with picks, the value curve | M6 E [P] | C |
| **The value curve measured above an undrafted rookie**, so the last pick is worth nearly nothing | M6 E [P] | C |

The last row matters. Valued from zero, pick 224 is worth 29% of pick 1, so no late pick is small enough to balance a deal. AI offers then exist on 6% of the user's turns. Measured above an undrafted rookie, they exist on every turn in rounds 1 to 4 (stand-in).

## Today's code (checked 2026-12-25)
- `AvailablePlayer` extends `PoolPlayer`, so the draft view carries every rating of every undrafted player (shared/src/franchise.ts:522, sim/src/franchise/draft.ts:466).
- The AI already has a fixed misreading per team and player, added to the exact overall (draft-ai.ts:116). Its SD runs from 0 to 8, or 0 to 1.5 for `sharp` (draft-ai.json). An SD of 0 means that team drafts on the truth, and the user's auto-pick always does.
- `runDraft` can stop after `maxPicks` (draft.ts:386). The app asks for every pick up to the user's turn, then animates them (app.ts:2160). A pick on screen is already made.
- The state stores the owner of every pick in `draft.slots`, so a traded pick needs no new order rule. `tradeWindow` closes all trading during a draft (trade.ts:42).
- A random stream takes the seed, a stream id and two counters (streams.ts). Team and player use both. That is why rookie ids can't be reused.
- `ratingFromMeasurements` (engine/players.ts:68) turns drills into ratings. **It already covers the tails:** `percentileOf` runs in a straight line from the 5th and 95th percentile to 0 and 1 over one more cut spacing. So the combine needs its inverse, not a new extension. Inverted and rounded as drills are reported, Speed and Agility come back within 3 points, Strength within 4 (measured, every rating 30 to 99, every position with the drills).
- players.ts is pinned for calibration, so the inverse goes in a new franchise file. distributions.json has no height, so height is a designed table, unrelated to ratings.

## Rules for every milestone
- **Switch:** `settings.scouting` { grades, trades }. Absent is off. `trades` needs `grades`. The app turns each on for new franchises only, once its milestone ships.
- **Old saves,** and franchises with the switch off, draft rookies exactly as the second season built it.
- **Determinism:** grades, combine and college come from seed and player id. New streams follow M6's and the second season's, no numbers yet. Nothing the user does draws a number.
- **Balance** lives in data/franchise/scouting.json, outside the single-game `dataHash`. MODEL.md marks it all designed. Tolerances are committed before the first run. A failure is fixed in data, on tuning seeds 100001 up. Checks run on other seeds.

## Definitions
T is a rookie's true overall. m and s are the class mean and SD at his position (config, see above). Sizes are in units of s, so every position is equally hard to read.

| Name | Formula | Size | Who sees it |
| --- | --- | --- | --- |
| League grade L | T + 0.75 s x draw(player) | One draw, shared by all 32 teams | Only as a round |
| Team reading S | T + e s x draw(team, player) | e by team, below | Nobody |
| AI team's e | 0.70 + 0.075 x its `errorSd` | 0.70 to 1.30, `sharp` 0.70 to 0.81 (arithmetic) | Nobody |
| User's e | 0.95, or 0.55 at a scouted position | The AI average is 0.94 (arithmetic) | Nobody |
| AI blend | Half L, half S, then pulled toward m by 1 / (1 + blend error²) | Error before the pull averages about 0.60, research's starting size | Nobody |
| Best estimate M | (m + L / 0.75² + S / e²) / (1 + 1 / 0.75² + 1 / e²), with L and S as distances from m, in s | Error 0.51 s, or 0.40 s scouted (arithmetic) | Only as the middle of the range |
| Range | M plus or minus 1.28 x that error, rounded inward to whole numbers, kept in 0 to 99 | About 10 points wide, 8 scouted (stand-in) | The user |

- **League round.** Once, before pick 1: put every rookie in order of `positionValue` x (L pulled toward m), with the K and P curves from draft-ai.json. The first 32 are round 1, and so on. After 224: "Undrafted". It never changes during the draft.
- **AI pick:** today's scoring, with the blend in place of overall and today's misreading term set to 0 so the error isn't counted twice. Need and style are unchanged. No AI team ever reads T.
- **The user's own board, auto-pick and auto-draft** use M. The error in `autoPick` is not used.
- **The sizes in force are stored** when the class board first opens (Save changes). If an update changed them mid-draft, he'd get a second reading of the same players, and two readings cut his error by a third to a half.

### Does the range correct for the winner's curse?
Partly. A board sorted by a raw noisy grade overrates its top. With his scouts' raw reading, the true rating of the top 32 sits 10 points below the grade, and the range holds the truth for 54% of them. Pulling toward the class mean fixes that: 81% (stand-in).

It can't correct the rest: 31 other teams have their own readings. The players still there when he picks are the ones they passed on, so his picks come in low more often. The range holds the truth for 80% of the class, but for 63% of his own picks (stand-in; 53 to 67% in the lead's separate run). Nearly every miss is low. No text may promise 80% on his picks. The soak measures both figures.

### What the combine gives away
Overall is a weighted mean of ratings (data/ui/templates.json, `overallWeights`). The combine gives Speed, Strength and Agility almost exactly. Weight share is arithmetic. Spread share is how much of the difference between players at a position those ratings explain, measured on today's pool.

| Position | Weight in overall | Share of the spread | What follows |
| --- | --- | --- | --- |
| RB | 5 of 9 (56%) | 41% | The combine says the most here |
| CB | 3 of 8 (38%) | 25% | Worth reading |
| WR, DL | 3 of 9 (33%) | 19% | Some help |
| OL | 2 of 9 (22%) | 15% | Some help, if he benched |
| TE | 2 of 8 (25%) | 13% | Little |
| LB | 2 of 9 (22%) | 8% | Little |
| S, QB | 1 of 8 (13%) | 5%, 4% | Almost nothing |
| K, P | 0 | 0% | Nothing |

- **The range does not include the combine or college.** They are what he can add himself. If the range held them, they'd be decoration. Reading everything well cuts his error by 5 to 12%, most at RB and CB (stand-in). Weak side: at RB the range is wider than it needs to be, and the board order ignores a great 40.
- **No rating bars before the reveal, not even as ranges.** Separate noisy skill readings would average out and give a better overall than the range allows. Skill readings derived from the range would all move together and say nothing new. So skills show only through the college line, and physical ratings only as drill results.

### Combine and college
- **Combine:** invert the rating curve to a percentile, add noise of 2 rating points, then invert the drill table. Bench and weight (0.75 and 0.25), and cone and shuttle (half each), are split at random but must average back to the rating. Results are rounded as reported: 0.01 seconds, 1 rep, 1 pound.
- Skipped drills follow research's rates, drawn independently of ratings. QB never benches. K shows height only. P shows height and weight.
- **College:** one season at a fictional school. Each stat reads one skill with noise of 1.2 times that skill's spread, scaled by school level. The level is always shown and unrelated to quality. Awareness has no stat.

Stats, and the skill each reads: **QB** completion % (Accuracy), yards per attempt (Throw power). **RB** yards per carry (Elusiveness), fumbles (Ball security). **WR, TE** catches (Hands), yards (Route running). **OL** starts (Run block), sacks allowed (Pass block). **DL** sacks (Pass rush), tackles for loss (Run stop). **LB** tackles (Tackling), passes broken up (Coverage). **CB, S** passes broken up (Coverage), interceptions (Ball skills). **K** longest field goal (Power), field goal % (Accuracy). **P** average (Power), inside the 20 (Accuracy). TE run blocking has no stat.

## Leaks: every place a true rating could get out
Until the reveal, no reply to the screens carries T, any rating, M as a number, L, S, or another team's grade.

| Place today | Rule |
| --- | --- |
| `draftView.available`, `legal` and `blocked`, `sortAvailable` (draft.ts), the app's own sort (draftRoom.ts) | A separate prospect type with no rating fields. Order is by M, ties by id |
| `positionRank`, `depthRank` | From M. Depth place is given twice, at the low and the high end of the range, against his veterans' real ratings |
| Pick entries, feed and log (`entryOf`, draft.ts:216; `draftLog`, draft.ts:429) | League round, no overall |
| `autoPickPreview`: `overall`, `value`, `noise`, `score`, `bestAtPosition` | Player, reason and need counts only. Among marked players it takes the highest M. "Thinnest position" is a new reason: today's codes are `target`, `needStarter`, `needDepth` and `bestAvailable` |
| `leagueSummaries`, `teamSummary` | Averages, ranks and starters leave unrevealed rookies out. His own rookies are listed with a range |
| Trade previews and answers (`TradePlayerValue.overall`, `base`, `role`; `after` summaries; `createsNeed` means) | An unrevealed rookie can't be traded by any team, and counts as nothing in every trade value until his reveal |
| Jersey numbers, dealt in depth order (draft.ts:246) | Rookies are dealt in pick order |
| M6 market price, AI fill rule, AI opinions [P] | One flat price for an undrafted rookie. AI teams use their own blend. When the fill rule finishes the user's roster ("Fill it for me"), it ranks unrevealed rookies by M |
| Player ids and the order of `players` | Unrelated to T within a position. Today's pool is safe, since ids follow position and draws are independent. The second season must keep that [P] |
| Typed errors, browser console, logs | Ids, positions and counts only. Today's errors already keep to that |

- **One exception, and it can't be avoided in today's design.** The `saved` reply hands the whole state to the UI thread, because storage lives there (app/src/engine/franchise.ts:323). It holds real ratings. The app may pass it to storage and read only team, seed and phase from it, as `readStoredFranchise` does today. Someone who opens the save in developer tools can see the truth. So can someone who replays the same seed.
- **What stays, on purpose:** a player who slides past his round tells him other teams liked him less. That is real information, and part of the game.

### Trade value and depth order of a rookie
- **Drafted, draft still running:** no trade value, since he can't be traded. Listed after the veterans at his position.
- **Undrafted, until week 1, signed or not:** still graded. AI teams value him on their own blend, he can't be traded, and he's listed after the veterans at his position. In Cut to 53 he shows his range.
- **After the reveal:** real rating for depth, and for trades M6 B's opinion, like any player.

No game is played between the draft and week 1, so the engine never sees an unrevealed player.

## A: scouted grades
Everything above except position scouting and trades. **Until B ships,** ranges use e = 0.95 everywhere. A class whose board has already opened never gets position scouting, since that would be a second reading.

**Store first, then show.** Settling position scouting, opening the class board, every pick, and the move to week 1 (which reveals undrafted rookies after his cuts) are stored before anything they reveal is shown. Today's app saves after the reply. If a save fails, the screen says so and shows no range, pick or real rating from that step. Otherwise he could close the tab, reload and choose again, knowing more. "Auto-draft the rest" is stored once, before the recap.

**Reveal.** When the last pick is made, every drafted rookie's real ratings show, with how far he fell outside the range. Undrafted rookies stay graded until week 1, signed or not. If signing one showed his ratings, the user could sign, look and cut for nothing.

| # | Passes when | Fails if |
| --- | --- | --- |
| A1 | A scan of every worker reply except `saved`, over 20 drafts and through the fill rule up to week 1, finds no true rating or overall of an unrevealed rookie, in any field. | One is found. |
| A2 | Changing a rookie's true ratings, with L, S, combine and college held fixed, changes no reply before the reveal except `saved`. | Any difference. Catches order, ranks and errors that A1 can't see. |
| A3 | Over 200 classes the range holds the truth for 78 to 82% of all rookies, and 77 to 84% of the top 32 by M. | Outside either. |
| A4 | The share of his own picks inside, and the share of misses that are low, are measured for the range bot in D and written to FRANCHISE_REPORT.md. | Missing, or under 50% inside. |
| A5 | **The truth can't be worked out.** At each position, fit the best linear predictor of T on range middle, round, every combine rating and whether he did the drill, every college stat and the level. Fit on 200 classes, test on 200 others. Its error is at least 0.42 s, or 0.34 s at a scouted position. | Lower at any position. Stand-in lowest: 0.44 (RB) and 0.37 (RB). |
| A6 | That predictor beats the range alone by at least 3% and at most 15% at every position, with normal scouting. | Under 3%: the facts are decoration. Over 15%: the range misleads. Two rough runs gave 12% and 14% at RB, so RB sits close to the cap. Check it on tuning seeds before the band is committed. |
| A7 | `ratingFromMeasurements` on noise-free drills returns any rating from 30 to 99 within 4 points (Strength only where the position benches, or QB). Skipped-drill rates are within 3 points of research's table over 200 classes. | Either is outside. |
| A8 | Within a position, the rank correlation of id order with T is between -0.05 and 0.05 over 200 classes. | Outside. |
| A9 | No AI pick changes when T changes and that team's L and S don't. | A pick moves. |
| A10 | Same seed and choices give the same draft, also after save and load at any pick. | Digests differ. |
| A11 | With the switch off, and in the fantasy draft, every reply and pick equals today's. | Any difference. |
| A12 | With storage made to fail on the last pick, and again on the move to week 1, no real rating appears. After a reload the game is where it was last stored. | A rating shows. |

## B: position scouting
- Once a season, before pick 1, he names two different positions. His e there is 0.55 instead of 0.95. The press is final.
- **No range is sent or shown anywhere until this is settled,** and the class board opens only after it. "Final" isn't enough on its own. The same draw at two error sizes gives two readings, and comparing them cuts his error from 0.51 s to about 0.33, or about 0.23 with the league round added (rough model). So there is never a first reading.
- Before settling he may see league rounds, counts per position and his own roster.
- **If he picks none,** the first pick, or finishing the draft step, settles it with his two thinnest positions: the most players short of the position's target in roster.json, then the lowest starters' mean against the league's, then position order. K and P are never the default.

| # | Passes when | Fails if |
| --- | --- | --- |
| B1 | Before settling, no reply holds a range, or any order based on M. | One does. |
| B2 | A second attempt, the same position twice, or an unknown position is a typed error and the state is unchanged, also after reload. | Accepted. |
| B3 | Ranges at scouted positions are 15 to 30% narrower, and A3 holds there on its own. Stand-in: 22%. | Outside. |
| B4 | The choice changes no AI pick up to his first pick, and no L, combine or college line. | Any difference. |
| B5 | A draft finished without opening the room uses the two default positions and records them. | Not recorded. |
| B6 | With storage made to fail while settling, no range appears, and after a reload he may still choose. | A range shows. |

## C: trading during the rookie draft [P]
- **One pick at a time.** With `trades` on, the app asks for one pick (`maxPicks: 1`), saves it, then shows it. The team in the bug hasn't picked yet.
- **Skip ahead.** Each press asks the sim for the next stop and its reason, from the state alone. The stop is always at least one pick after the current one. It is the first of: (1) the user's next pick, or the end of the draft if he has none, (2) the first pick of a round the league has for a marked player who is still there, (3) five picks before the user's pick, if a marked player whose round has started is still there. The app then asks for one pick at a time until it gets there, and keeps that stop even if the marked player is taken on the way. A trade ends the run. Closing the page does too, and the next press works out a new stop.
- **Later and slid.** "Later": the league round is after the round of his next pick after this one. "Slid": the league round is before the current round. Both are recomputed after each pick and trade.

### Down: offers for his pick
Offers exist only when he is on the clock with auto-draft off. Picks only, no players.

**Units.** Every value here is in M6's trade units: picks from M6 E's curve, rookies from the team's blend through the same position weight and value curve. M6 E discounts next year's picks more for a contender, so one pick can have two prices. On draft day a next-year pick he receives counts at the smallest discount any team uses, and one he gives at the largest. Both work against him, so he can't profit by moving picks between teams that price them differently.

1. A team qualifies if its next pick is within 40 slots after this one.
2. **How much it wants to move up:** the value of the best rookie left on its own blend, minus the value of the one it could expect at its next pick. That is the player ranked 1 + half the gap on its own list. A team with no later pick this year expects an undrafted rookie, worth zero on this scale.
3. **What it pays:** its next pick plus up to two more it owns, this year's or next year's. The total on M6 E's curve is between 100% and 105% of his pick. The picks beyond its next pick can't total more than step 2. It offers the highest total that fits, then the fewest picks, then the earliest.
4. The three teams with the largest step 2 make an offer, ties in league order. The screen orders them as it likes.
5. **Cap.** Once M6's money is on, a deal is offered only if both teams still fit the cap with the rookie pay that goes with the new slots.

- **Why they can't be rerolled.** An offer reads only the pick, pick ownership, the players left, that team's own blend, the next-year discounts, both teams' cap room and how many sales he has taken. The cap check runs after the three teams are chosen, and no fourth team fills in, so changing his payroll can remove an offer but never bring a new team. It never reads targets, refusals, how often he looked or the clock. Saying no changes nothing.
- **What stops farming.** At most **three** offers can be taken per draft. Without that limit, a bot that always sold made 20 sales a draft and gained 27% class value. With it, 7% (stand-in). The 105% ceiling alone isn't enough: each resale adds a little, and he can sell again a few picks later. Weak side: it's a plain limit with no football reason.

### Up: his offer for the pick on the clock
- He may stop at any AI team's pick and offer for that pick only. M6 E's limits hold: three assets a side, picks and veterans.
- The team says yes only if it gets at least 110% of its pick on the curve, and M6 B's own rule holds. It must also be paid for moving down: everything he gives, apart from the pick the team would use next, is worth at least step 2 worked out from that pick. If he gives no pick from this draft, that is the team's own next pick, and everything he gives counts. If either team would break the cap, the answer is M6 C's cap reason.
- So he buys at 110% or more and sells at 105% or less. Selling a pick and buying back one near it loses value whenever the one bought is worth more than half the one sold (arithmetic).
- A refusal because it wants a player reads as M6's general reason, with no rookie, position or hint. M6 B6 needs that reason to cover it [P].
- If yes, he is on the clock at once.
- Trades for anything else wait until the draft ends.

| # | Passes when | Fails if |
| --- | --- | --- |
| C1 | Offers are identical after 100 looks, reload, marking targets, a refused offer of his own, and auto-draft on then off. | Any difference. |
| C2 | Every offer totals 100 to 105% of his pick, uses only picks that team owns, fits both caps, and raises that team's value by its own grades. | One doesn't. |
| C3 | Before his third sale he has at least one offer on 80% of his turns in rounds 1 to 3, over 200 drafts. | Fewer. The key is often dead. |
| C4 | A fourth sale in one draft is refused with a typed reason, and no offers are shown after the third. | Accepted. |
| C5 | After a trade the new owner makes the pick, and all 224 are made once. Trading for a pick already made, or a player drafted in this draft, is a typed error and the state is unchanged. | Any miss, or accepted. |
| C6 | With T changed and every L and S held fixed, all offers and answers are the same. | One moves. |
| C7 | Skip ahead always moves at least one pick and stops at the pick it named, for each of the three stops. Pressed again at a stop, it moves on. | It stalls or passes one. |
| C8 | One pick, from request to reply, takes at most 100 ms at p95 in the worker. | Slower. |
| C9 | Closing the page at any pick and reopening gives the same pick, the same team on the clock and the same offers. | Differs. |
| C10 | A bot that buys next-year picks from contenders and spends them on draft day, and one that does the reverse, each end 200 drafts with no more value than the same bot trading only this year's picks. All next-year picks are scored at the league's middle discount. | Either ends higher. |

## D: soak, exploit bots and playtest [P]
**Class value** is each drafted rookie's real base value in M6's trade units (position weight x curve), above the best free rookie at his position when the draft ends, never below 0. Next year's picks count at M6 E's curve. It is divided by the league mean on the same seeds. 400 seeds, not used for tuning.

| Bot | What it does | Band | Stand-in |
| --- | --- | --- | --- |
| Range only | Takes the highest M that fits, no trades | 0.95 to 1.15 | 1.05 |
| All facts | A5's predictor, two positions scouted, no trades | 1.08 to 1.30 | 1.18 |
| Cheat | Sees T. The ceiling, never a target | 1.50 to 2.10 | 1.83 |
| Seller | All facts, takes the best offer every time | At most 1.12 x All facts | 1.07 x |
| Down then up | All facts, sells, then buys back the cheapest pick within six slots or trades up when it sees a bargain | At most 1.05 x All facts | 0.75 x |

| # | Passes when | Fails if |
| --- | --- | --- |
| D1 | Every bot is in its band. Bands are committed before the first run on the real class. | One is outside. Fix the data, never the band. |
| D2 | All facts beats Range only by at least 0.03, and gets at most 40% of the Cheat's gain over the league. | Under: scouting doesn't matter. Over: the draft is nearly solved. |
| D3 | The seller and the down-then-up bot also run 10 seasons inside M6 E3's band. | Outside. |
| D4 | 100 franchises, 10 seasons: no crash, no illegal roster, 224 picks each draft, at most 5 KB of save a season. | Any one. |
| D5 | The best undrafted rookie revealed at week 1 would start for no more than 1 team in 20. | More. Then signing leftovers beats drafting. |
| D6 | Joseph plays two rookie drafts and signs off. The design spec's DS11 is the test. | He doesn't. |

If the class numbers from the second season move the stand-in figures a lot, new bands are set from a tuning run and committed before D's first run.

## Data the screens need
- **Prospect:** id, name, position, height, weight, league round or "Undrafted", later or slid, range low and high, depth place at each end, need, legal and blocked rule, target. Each drill result, or skipped, or not run at his position. School, level, stat line.
- **Class ranks:** each drill among those at his position who did it. The main stat among his position at his level, with the group size. Ties share a rank.
- **Scouting:** class counts by position and league round, settled or not, the two positions, the default two, the command to set them.
- **Draft:** team on the clock, the pick just made, owners of the picks left, next stop with its reason and player, auto-pick's player and reason code.
- **Trades:** up to three offers, each with team, picks, slots dropped and M6's own-side value. Sales left. M6's answer code for a trade up.
- **Recap:** per rookie the round, range, real ratings and points above or below the range. Share of his picks inside.

## Save changes (need Joseph's approval)
All optional, `schemaVersion` stays 1.

```
settings.scouting?: { grades, trades: boolean }                 // absent is off
scouting?:          { season, positions: Position[], sizes }  // two positions, none before B ships. sizes: the errors in force
trades[].offer?:    true                                        // an AI offer he took, for the limit of three
```

Traded picks use M6 E's fields [P]. Grades, combine, college, rounds and offers are derived. Size is under 1 KB a season (arithmetic). Loading refuses an unknown or repeated position, or more than three offers taken in one draft.

## Edge cases
- **He trades away every pick:** the draft runs on, he can still trade up with veterans or next year's picks.
- **Auto-draft on:** no offers, no stops, picks by M.
- **A target is drafted between stops:** the stop already named still holds for that run. A target the league has as undrafted causes no stop.
- **An update mid-draft:** stored sizes keep every range as it was. A changed formula would not, so a formula change needs a new switch value.
- **The class differs from its config's mean and SD:** A3 catches it. The range must not use the drawn class's own mean, since that is built from true ratings.
- **He signs many undrafted rookies before week 1 and cuts most:** allowed, and it teaches him nothing, because none is revealed before he must be at 53.

## Sequencing
0. **The paper test in the design spec comes first.** If it fails, A isn't built this way.
1. A and B, right after the second season and before M6 C (money). They need only its draft. A and B can ship together, since A's screens assume the choice comes first.
2. C after M6 E. D last, but its trade-free bots run at the end of B.
3. Tests that change because their rule changes (Joseph approves): none in the fantasy draft. The second season's rookie draft tests that read exact ratings run with the switch off. DECISIONS.md records the public-board reversal, RULES.md gets research's rows.

## Locked and likely to change
**Locked:** no true rating before the reveal, no range before position scouting is settled, one reading per season, offers a pure function of state, the fantasy draft unchanged.
**Likely to change:** every size and band once the second season's class exists, the limit of three sales, the college stats, M8 scouts (they change e, one value per season).

## Open questions for Joseph
| # | Question | Default | Weak side |
| --- | --- | --- | --- |
| 1 | Hide exact ratings in the rookie draft, reversing the public board there? | Yes, if the paper test passes | About 4 in 10 of his picks will be worse than their range |
| 2 | Approve the save fields? | Yes | None of this works without them |
| 3 | Position scouting, or is it the extra layer you ruled out? | Keep | He chooses before seeing any range |
| 4 | Leave the combine out of the range? | Yes | At RB the board order ignores a great 40 |
| 5 | At most three AI offers taken per draft? | Yes | An artificial limit |
| 6 | Rookies can't be traded until the draft ends? | Yes | No draft-and-trade deals, which the NFL allows |
| 7 | A and B before M6's money? | Yes | Money waits longer |
| 8 | Leave fantasy draft slot trades out, though the roadmap puts them in M7? | Yes. They need their own pick values and their own bots | A promised feature moves out with no new home |

M6 B's `scoutQuality` input, which M6 says does nothing until M7 and M8, still does nothing after M7. Rated scouts are M8.

## What I'd cut
In this order: next year's picks in AI offers, the third Skip ahead stop, position scouting (B), AI offers for his pick. I'd keep trading up, which is the half of C he starts himself.
