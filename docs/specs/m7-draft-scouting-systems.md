# M7: Draft and scouting (systems)

Approved by Joseph, 2026-12-25, with the recommended answers. Nothing here is built. Screens: m7-draft-scouting-design.md. Rules, data and licenses: docs/research/2026-12-25-m7-rules-and-data.md ("research").

**Settled by Joseph, 2026-12-25: ratings stay public in the rookie draft.** An earlier draft of this spec hid them behind scouts' ranges, a league round, position scouting and a reveal. All of that is out. It is in this branch's history at 6cf90c4.

Numbers are **designed** unless marked **measured**. **Stand-in** marks a figure from a throwaway model on 2026-12-25: today's draft pool cut to a 339-player class, no kickers, punters, ages or growth, and a made-up pick curve. It shows direction and size. The soak replaces it. **[P]** depends on M6 E, which is still a draft.

## Goal
For Joseph, running one team over several seasons: give each rookie a combine and a college season to read, and let him trade picks while the draft runs.

## Non-goals
- Hidden ratings, scouts' grades, and hints about how good a rookie will become. Scout hiring or budgets (M8).
- Interviews, pro days, medical flags, mock drafts, extra reports, compensatory picks, supplemental draft, pick clock.
- AI-to-AI or three-team trades during the draft.
- Trading slots in the fantasy draft. M4 deferred that to M7 and docs/ROADMAP.md lists it under M7, so leaving it out is a change, approved (decision 3).
- The class, ages, growth, draft order (second season, m5b-second-season-systems.md). Pick ownership and values, contracts (M6).
- Any change to quick play, calibration or the engine. No tuning on 2024 or 2025. No real college or draft table ships.

## What must exist first
| Needed | From | For |
| --- | --- | --- |
| The rookie class: 339 players, ids never reused, a pure function of seed, season and data | Second season, approved | A |
| The rookie draft and its age bonus for AI picks | Second season, approved | A |
| Pick ownership, trades with picks, the value curve | M6 E [P] | B |
| **The value curve measured above an undrafted rookie**, so the last pick is worth nearly nothing | M6 E [P] | B |

The last row matters. Measured from zero, pick 224 is worth 29% of pick 1, so no late pick is small enough to balance a deal, and offers show up on 6% of his turns (stand-in, earlier model).

**No longer needed from the second season:** hiding anything in Get to 53, the reveal after pick 224, and each position's mean and SD for ranges. Its spec can drop those notes.

## Rules for every milestone
- **Switch:** `settings.scouting` { facts, trades }. Absent is off. New franchises get each part when it ships. A franchise already started gets it at its next off-season, as Joseph settled for every later milestone.
- **Determinism:** the combine and college line come from seed and player id, on one new stream. Its number waits for M6 and the second season to agree theirs. Nothing the user does draws a number.
- **Balance** lives in data/franchise/scouting.json, outside the single-game `dataHash`. MODEL.md marks it designed. Bands are committed before the first run. A failure is fixed in data, on tuning seeds 100001 up. Checks run on other seeds.

## A: combine and college
**Settled by Joseph, 2026-12-25: color only.** These show what the ratings already say, in football terms. College never hints at growth. They add no hidden information and change no pick by an AI team. Weak side: a player who reads only the ratings loses nothing.

- **Combine:** `ratingFromMeasurements` (engine/players.ts:68) turns drills into ratings, so the combine is its inverse. Speed gives the 40. Strength gives bench and weight (0.75 and 0.25). Agility gives cone and shuttle (half each). The splits are random but average back to the rating. Then add noise of 2 rating points and round as reported: 0.01 seconds, 1 rep, 1 pound.
- players.ts is pinned for calibration, so the inverse goes in a new franchise file. Inverted and rounded without noise, Speed and Agility come back within 3 points, Strength within 4 (measured, every rating 30 to 99). distributions.json has no height, so height is a designed table unrelated to ratings.
- **Skipped drills** follow research's rates, drawn independently of ratings. QB never benches. K shows height only. P shows height and weight.
- **College:** one season at a fictional school. Each stat reads one skill with noise of 0.4 times that skill's spread, scaled by school level. The level is always shown and is unrelated to quality. The noise is small because the rating sits beside the stat: a 90 Hands receiver with 20 catches would look like a bug.

Stats, and the skill each reads: **QB** completion % (Accuracy), yards per attempt (Throw power). **RB** yards per carry (Elusiveness), fumbles (Ball security). **WR, TE** catches (Hands), yards (Route running). **OL** starts (Run block), sacks allowed (Pass block). **DL** sacks (Pass rush), tackles for loss (Run stop). **LB** tackles (Tackling), passes broken up (Coverage). **CB, S** passes broken up (Coverage), interceptions (Ball skills). **K** longest field goal (Power), field goal % (Accuracy). **P** average (Power), inside the 20 (Accuracy).

| # | Passes when | Fails if |
| --- | --- | --- |
| A1 | `ratingFromMeasurements` on noise-free drills returns any rating from 30 to 99 within 4 points (Strength only where the position benches). | Outside. |
| A2 | Skipped-drill rates are within 3 points of research's table over 200 classes. | Outside. |
| A3 | Within a position and school level, each stat's rank correlation with its skill is at least 0.85 over 200 classes. | Lower: the card argues with the ratings. |
| A4 | The same seed and class give the same lines, before and after save and load. | Any difference. |
| A5 | Turning `facts` on changes no pick, rating, trade or game result. | Any difference. |

## B: trading during the rookie draft [P]
- **One pick at a time.** The app asks for one pick (`maxPicks: 1`, draft.ts:386), saves it, then shows it. The team in the bug hasn't picked yet. Today the app asks for every pick up to his turn, then animates picks already made.
- **Skip ahead** goes to his next pick, or the end of the draft if he has none. One stop comes first: five picks before his pick, if a player he marked is still there and that pick is ahead of the current one. The stop is always at least one pick on.
- **Units.** Every value is in M6's trade units: picks from M6 E's curve, rookies through the same position weight and value curve. M6 E discounts next year's picks more for a contender, so one pick can have two prices. On draft day a next-year pick he receives counts at the smallest discount any team uses, and one he gives at the largest. Both work against him, so he can't profit by moving picks between teams that price them differently.
- **A rookie's worth to a team** is its rookie-draft reading: overall, its own fixed misreading (draft-ai.ts:116) and the age bonus. That one reading holds until the draft ends, for offers, trade-ups and rookies already picked, so he can't draft a player and flip him to a team whose second opinion is higher. M6 B's reading takes over after the draft.
- **Players in a draft-day trade** are measured above an undrafted rookie too, never below zero, like the picks. Otherwise a throwaway veteran covers a mid-round pick.
- Drafted rookies trade like any player. Nothing about them is hidden.

### Down: offers for his pick
Offers exist only when he is on the clock with auto-draft off. Picks only, no players.
1. A team qualifies if its next pick is within 40 slots after this one.
2. **How much it wants to move up:** the worth of the best rookie left to it, minus the worth of the one it could expect at its next pick. That is the player ranked 1 + half the gap on its own list. A team with no later pick this year expects an undrafted rookie, worth zero on this scale.
3. **What it pays:** its next pick plus up to two more it owns, this year's or next year's. The total is **80% to 90%** of his pick. The picks beyond its next pick can't total more than step 2. It offers the highest total that fits, then the fewest picks, then the earliest.
4. The three teams with the largest step 2 make an offer, ties in league order.
5. Once M6's money is on, an offer that breaks either team's cap is dropped. No fourth team fills in.

**They can't be rerolled.** An offer reads only the pick, pick ownership, the players left, that team's reading, the discounts and both teams' cap room. It never reads marked players, refusals, how often he looked or the clock.

**Why 80 to 90%.** He sees exact ratings and the AI teams misread them, so more picks means more bargains. At fair value (100 to 105%), three sales a draft raised his class value by 19%, and selling every time by about 58%. At 80 to 90%, one to six sales gain 1 to 2%, about the size of the error in the run, and selling every time costs him 17% (stand-in, 200 to 500 drafts a setting). A smarter bot, which sells only when the picks are worth at least 1.2 times the player he'd take, gained about 9% with 11 sales a draft, 7% with three (independent review, same model). It knows the average result of every slot, so that is close to the most anyone can get. At 70 to 80% it still gains 5%. So there is no limit on sales, and trading down well is worth something. Weak side: every offer looks low, so he'll mostly take one when he doesn't want anyone at his pick.

### Up: his offer for the pick on the clock
- He may stop at any AI team's pick and offer for that pick only. M6 E's limits hold: three assets a side, picks and players.
- The team says yes only if it gets at least 110% of its pick on the curve, and M6 B's own rule holds. It must also be paid for moving down: everything he gives, apart from the pick the team would use next, is worth at least step 2 worked out from that pick. If he gives no pick from this draft, that is the team's own next pick, and everything he gives counts. If either team would break the cap, the answer is M6 C's cap reason.
- A refusal is one of M6's reasons. Same offer, same answer.
- If yes, he is on the clock at once. Trades for anything else wait until the draft ends.

| # | Passes when | Fails if |
| --- | --- | --- |
| B1 | Offers are identical after 100 looks, reload, marking players, a refused offer of his own, and auto-draft on then off. | Any difference. |
| B2 | Every offer totals 80 to 90% of his pick, uses only picks that team owns, fits both caps, and raises that team's value by its own reading. | One doesn't. |
| B3 | He has at least one offer on 80% of his turns in rounds 1 to 3, over 200 drafts. | Fewer. The key is often dead. |
| B4 | After a trade the new owner makes the pick, and all 224 are made once. Trading for a pick already made is a typed error and the state is unchanged. | Any miss, or accepted. |
| B5 | Skip ahead always moves at least one pick and stops at the pick it named, also after a trade. | It stalls or passes one. |
| B6 | One pick, from request to reply, takes at most 100 ms at p95 in the worker. | Slower. |
| B7 | Closing the page at any pick and reopening gives the same pick, the same team on the clock and the same offers. | Differs. |
| B8 | A bot that buys next-year picks from contenders and spends them on draft day, and one that does the reverse, each end 200 drafts with no more value than the same bot trading only this year's picks. All next-year picks are scored at the league's middle discount. | Either ends higher. |
| B9 | With the switch off, and in the fantasy draft, every reply and pick equals what it was. | Any difference. |

## C: soak, exploit bots and playtest [P]
**Class value** is each drafted rookie's base value in M6's trade units, above the best free rookie at his position when the draft ends, never below 0. Next year's picks count at M6 E's curve. 400 seeds, not used for tuning.

| Bot | What it does | Band | Stand-in |
| --- | --- | --- | --- |
| No trades | Drafts by the draft AI's own ranking, with exact ratings | 1.05 to 1.30 x the league mean | 1.17 |
| Seller, 1, 3, 6 and every time | Takes the best offer until its limit | At most 1.05 x No trades, each | 1.01, 1.02, 1.01, 0.83 |
| Smart seller | Sells only when the picks beat the player he'd take by 1.2 times | At most 1.10 x No trades | 1.09 |
| Value drafter | Drafts by trade value, whatever his roster needs, then trades the rookies away after the draft | Roster strength at week 1 at most 1.10 x No trades | Not measured. By trade value it takes 6.8 quarterbacks in 7 picks, because M6 weights them 1.5 |
| Down then up | Sells, then buys back the cheapest pick within six slots, or trades up for a bargain, with players and next-year picks too | At most 1.10 x No trades | Trading up alone: 1.00 to 1.01, this year's picks only |

| # | Passes when | Fails if |
| --- | --- | --- |
| C1 | Every bot is in its band. | One is outside. Fix the data, never the band. |
| C2 | The seller and the down-then-up bot also run 10 seasons inside M6 E3's band. | Outside. |
| C3 | 100 franchises, 10 seasons: no crash, no illegal roster, 224 picks each draft, at most 5 KB of save a season. | Any one. |
| C4 | Joseph plays two rookie drafts and signs off. The design spec's DS8 is the test. | He doesn't. |

If the real class and M6's real curve move the stand-in figures a lot, new bands are set from a tuning run and committed before C's first run.

## Save changes (approved 2026-12-25)
```
settings.scouting?: { facts, trades: boolean }   // absent is off
```
`schemaVersion` stays 1. Traded picks use M6 E's fields [P]. Combine, college and offers are derived, so nothing else is stored.

## Edge cases
- **He trades away every pick:** the draft runs on. He can still trade up with players or next year's picks.
- **Auto-draft on:** no offers, no stops.
- **A marked player is drafted on the way to a stop:** the stop still holds for that run.
- **Ratings grow after the draft:** the combine and college lines stay as they were on draft day, since they come from the class, not the current ratings.

## Sequencing
1. A any time after the second season. It needs nothing from M6.
2. B after M6 E. C last.

Tests that change because their rule changes: the second season's "trading is closed during the draft" becomes "closed with the switch off".

## Settled by Joseph, 2026-12-25 ("Approve all five", with the two in the design spec)
| # | Question | Answer | Weak side |
| --- | --- | --- | --- |
| 1 | AI teams pay 80 to 90% for your pick? | Yes | Every offer looks low |
| 2 | Approve the one save field? | Yes | Without it there's no switch |
| 3 | Leave fantasy draft slot trades out, though the roadmap puts them in M7? | Yes. They need their own pick values and bots | A planned feature moves out with no new home |

M6 B's `scoutQuality` input, which M6 says does nothing until M7 and M8, still does nothing after M7. Rated scouts are M8.

## What I'd cut
In this order: next year's picks in AI offers, the Skip ahead stop, AI offers for his pick. I'd keep trading up.
