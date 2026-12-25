# M6: front office (systems)

Draft, 2026-12-25. For Joseph's approval. Nothing here is approved or built. Screens are the designer's next spec.

Rules and data licensing: docs/research/2026-12-25-m6-rules-and-data.md (called "research" below). Follow it exactly. It says what the NFL does, what the game keeps, simplifies or drops, and why.

Numbers are **designed** unless marked **measured** or **arithmetic**. **[P]** means provisional: it depends on M5 rosters (PR 57, m5-rosters-systems.md), PR 53 (your guy) or the second season. None of the three is built. Joseph agreed to M5's save change and to having a second season on 2026-12-25 (relayed from another session).

## Goal

For Joseph, running one team: build and keep a roster over several seasons, with money and other teams pushing back.

## Non-goals

- Coaches with ratings, scouts (M7, M8). Coordinator styles (M3) are not built. M6 leaves two named inputs for them at neutral values.
- Ticket prices and revenue. Recommended move to M8, beside staff budgets and stadiums. The cap is the same for every team, so revenue would buy nothing in M6. Its one effect, home field, is a 0.69 rating edge plus crowd noise, tuned to about 2.0 points a game (measured in the sim, data/game/league.json). A third less crowd is under a point (arithmetic).
- Rollover, aging, retirements and the rookie draft (the second season). Injuries and depth chart (M5). Scouting and trading during a draft (M7).
- Everything research marks Drop. AI trade offers to the user. AI teams trading with each other.
- Trades with four or more teams. The roadmap says "three or more" (question 11).
- Any on-field effect of money or mood. Any change to quick play, calibration or live sim. No calibration import graph file is edited.
- No fitted contract numbers, no table computed from contract data, no real name or contract, no tuning on 2024 or 2025.

## What must exist first

A small milestone between M5 and M6, **the second season**, with its own spec. Neither M5 nor M6 owns it. C to G need it. **It needs A:** seven rookies a team and retirements can't happen without cuts and signings. So the order is M5, A and B, the second season, then C to G. The M5 spec asks for the second season "ahead of M6". That still holds for everything with money in it. M6 needs exactly this from it [P]:

1. The season index moves on.
2. An off-season phase between the title game and the next week 1.
3. Player age. M5 stores none. Starting age is a pure function of franchise seed and player id.
4. A plain rookie draft on the existing draft board (7 rounds, no scouting, no trading during it), with a rookie class and a draft order.
5. A stored pick owner list for next year's draft.
6. Retirements.
7. Old season data compacted. A finished save is 4.37 to 4.41 MB of a 5 MB cap, and 3.6 MB of it is win probability series (measured).
8. The multi-season gates in docs/DECISIONS.md, "Settled 2026-12-13: merge the QB fix as is".

M6 reads current ratings only through the one effective-players function (drafted plus logged points) that PR 53's spec owns [P].

Rejected: a one-season M6 (length, re-signing and future picks would mean nothing) and M6 as the roadmap has it, ahead of M8's multi-season saves (same problem).

## Today's code (checked 2026-12-25)

- Loading rejects any roster whose size is not the team's draft slot count, or whose players are not exactly the drafted ones (franchise/save.ts). Every roster move fails this today.
- Trades require equal counts and check position min and max, not 53 (trade.ts). The AI answers with no randomness (trade-ai.ts).
- `createsNeed` measures against the players a team drafted. After one rollover that baseline is stale.
- A team's AI draft profile has a style and an evaluation error SD of 0 to 8, or 0 to 1.5 for `sharp` (draft-ai.json). Style tilts are mostly 1 to 4 percent, too small to show in a trade answer.
- Pool 1,871, rostered 1,696, free 175 (arithmetic). Kickers: 36 in the pool for 32 teams, punters the same.

## Rules for every milestone

- **Switches**, as M5 does: `settings.office` holds `moves`, `opinions` and `money`. Absent is off. The app turns each on for new franchises only, once its milestone ships. Tests turn them on explicitly.
- **Old saves** play on unchanged, byte for byte. They never get a switch later. A franchise created after A and B but before C has no money, ever.
- **Where M5's pattern does not fit:** an optional field is not enough for the load checks, which must change (A5). Contracts are written when the draft ends, not at creation. Older builds refuse a save that has made a roster move.
- **Determinism:** streams 13, 14 and 15 are M5's. M6 starts at 16 [P].

## Milestones

Each ships alone. Order: A, B, second season, C, D, E, F, G.

### A: roster moves (one season)

- The user signs free players and cuts players. Trades may be uneven, 1 to 3 per side.
- A move is allowed until the playoffs, except while a week is partly played or the user's game is in progress (the trade window's rule, without the deadline).
- Signing is refused at 53 or at the position maximum. A cut is refused if it drops a position below its minimum. A team can't re-sign a player it cut until the next off-season.
- **Cut and sign in one move.** At 53, a signing names the cut and both apply together or not at all. That is the only way to swap a lone kicker.
- In season the user is never over 53. An offer that would put the user over names the cuts, and both apply together. Under 53 is allowed.
- **AI fill rule.** It runs when a week closes, before the user can act, and for the partner as part of any trade. Teams go worst record first, ties in league order. Ties between players go to the lower id.
  1. Below a minimum: sign the highest valued free player there. At 53, first cut the lowest valued player at a position above its minimum.
  2. Over 53: cut the lowest valued player at a position above its minimum.
  3. Under 53: sign the highest valued free player at a position under its target, else under its maximum.
  Cuts here ignore injury, so a team never drops a star because he is out. Step 1 signs healthy players only. AI teams make no other signings in A.
- [P] With M5 injuries on, "below minimum" counts healthy players, and a team or the user may sign a replacement. M5 C's "plays hurt" stays as the fallback when no legal signing exists. There is no injured reserve, so a replacement costs a roster spot.
- **No team kicks off below a minimum**, since the engine throws `badPlayers`. With injuries off, no legal move can put a team there. With them on, M5's "plays hurt" covers a position with nobody to sign. In the off-season a seeded low-rated fill-in is created [P].
- AI valuing an uneven trade: it compares values at its old roster count. Extra men are cut by the fill rule, so bench bodies can't add value. Empty spots count at a fixed replacement level per position, never the live free pool, so the user can't turn a no into a yes by cutting someone into the pool.
- New jersey numbers are drawn from season, team and player, so repeating a move gives the same number.

| # | Passes when | Fails if |
| --- | --- | --- |
| A1 | A signed player appears in the team's next game pool and a cut one does not. | Either is wrong. |
| A2 | After any week closes and after any trade, every AI team is at exactly 53 and at or above each minimum. No game throws `badPlayers`. | A short or oversized team, or a throw. |
| A3 | A refused move returns a typed reason and the state is byte-identical. | Any change. |
| A4 | Same seed and moves give the same state, also across save and load. | Digests differ. |
| A5 | A save with signings, cuts and uneven trades loads. A player on two rosters is still `badSave`. | Refused, or corruption accepted. |
| A6 | 1,000 random moves and offers never leave the user over 53, under a minimum or above a maximum (injuries off). | One illegal state. |
| A7 | In a 2 for 1 offer where the extra body is the AI's next cut, he counts as zero. | The AI's value rises for him. |
| A8 | With the switch off, old saves and the committed season digests are unchanged. | Any difference. |

### B: trade answers that vary (one season)

- Each AI team has an **opinion** of every player: the public overall plus a misreading. The misreading is the team's evaluation error SD times a normal draw.
- The draw's stream is keyed by franchise seed, season index, team and player. Never by the offer, attempt count, week or anything the user can change. Opinions are derived, not stored. Same offer in the same state gets the same answer.
- **Formula.** [P] It builds on M5 D: position weight x curve of overall x expected snap share for his depth slot, times the fraction of games an injured player can still play. B puts the team's opinion in place of public overall. Without M5, today's starter and bench factors stand.
- Other factors: the team's style (its own, stronger multipliers in trade-ai.json, because editing draft-ai.json forces a pool re-tune) and its record. A team at .500 or better after four games values its starting slots 10 percent more.
- Later, from C: contract (salary over market and fewer years left lower value). From C, an injured player under contract next season keeps the value of those seasons, so a star who is out for the year isn't nearly free. From the second season: age [P].
- Inputs `coachLevel` and `scoutQuality` scale the error SD. Both are 1.0 and do nothing until M7 and M8.
- The AI compares its whole-roster value on its own opinions. It never accepts a trade that lowers that value. `createsNeed` stays on public overalls.
- An answer names only factors used. It returns the one that weighed most, its player and its direction, in words on screen: "they rate your WR lower than his card". The size of the misreading never leaves the sim, since that number would hand over the exploit.
- **Exploit:** the user can buy where a player is underrated and sell where overrated. While the state holds still, each accepted trade raises that AI team's own value by at least the margin, so gains run out. Cuts, injuries, record changes and new seasons move the state, so the bound is measured, not assumed.

| # | Passes when | Fails if |
| --- | --- | --- |
| B1 | An offer asked 100 times, with other offers between and after reload, gets one answer. | Any difference. |
| B2 | Adding or removing other players in an offer never changes the team's opinion of a given player. | The opinion moves. |
| B3 | Two teams with identical rosters answer at least 1 in 10 of a fixed offer sample differently. | They almost always agree. |
| B4 | Over 1,000 random offers, none accepted lowers the AI's own value. | One does. |
| B5 | With `opinions` off, every answer equals the one without B. | A changed answer. |
| B6 | Every number and factor in an answer is one the decision used. | An unused factor is named. |
| B7 | The exploit bot below stays inside its band. | Outside the band. |

**B7.** A bot that can see every team's opinions trades greedily each week to the deadline, on 100 seeds not used for tuning. Measure the gain in its mean projected-starter overall (public numbers), with opinions on and off. Band, committed before the first run: median gain with them on is at most 2.0 points above off, and at most 5.0 in total. Win rate is reported beside it. A failure is fixed in data on tuning seeds, never by moving the band. If the "off" run alone breaks 5.0, that goes to Joseph as a finding.

### C: contracts and the cap [P]

- Each contract: 1 to 4 years, one salary a year. Cap $300 million flat. Minimum $1 million.
- **Length sets the guarantee**, as a share of the deal's total pay, spread evenly over its years: none for 1 year, 25 percent for 2, 40 for 3, 50 for 4 (designed). It is not a separate choice. Why: with a free choice, a 4-year deal with nothing guaranteed can be cut at no cost, so 4 years would always be right. This way a long deal holds the price and costs more to leave.
- **Cut:** the salary goes and the guaranteed money left becomes dead money. In the off-season all of it counts on the coming season. During a season this year's share counts now and the rest counts next season, like the NFL's June 1 rule (research). So a team out of the race can't clear bad deals for free in the last week. **Trade:** the old team takes that same charge. The new team pays salary minus the guaranteed share, with nothing guaranteed.
- **No weekly proration.** A season's salary counts in full from the day a team takes it on, and leaves in full when he goes, whatever the week. The NFL counts what is left to pay (research, CBA Art. 13 s. 6(f) and (g)). Weak side: cutting a player with no guarantee in week 9 frees his whole year. C6's bot has to try it.
- Every signing and trade must fit under the cap, for both teams (research).
- **Market price** is a designed curve by position and overall in data/franchise/contracts.json, checked by eye against research's "Data check" bullets.
- **Starting contracts** after the fantasy draft: market price, a seeded length of 1 to 4 so expiries are staggered, the guarantee that goes with it. A team over $285 million has its salary above the minimum scaled down by one factor until it fits. **Cost:** strong drafters get a discount, and those players later ask for market price. About a quarter of a roster expires each year (arithmetic).
- Rookies: four years, salary set by pick, no option. A free player signed after the last free agency round, or in season, gets one year at market price, nothing guaranteed.
- AI teams try to spend near the cap. The user may spend little.
- **Never stuck.** No action is accepted unless a legal kickoff roster under the cap can still be reached from the result, this season and next. Next season counts because an in-season cut pushes dead money there. This covers cuts that would raise the charge, and keeps room for rookies and minimum fills.
- **Relief.** If a team is below a minimum and can't afford market price, it may sign the lowest valued free player there, or a fill-in, at $1 million even over the cap. Never a better one, so running out of money can't buy a star. While over, it may only take moves that don't raise its charge. Relief deals last one year.

| # | Passes when | Fails if |
| --- | --- | --- |
| C1 | On 1,000 seeds all 32 teams start at or under $285 million, every salary at least $1 million. | One team outside. |
| C2 | Hand fixtures for cut and trade give the stated charges, and no money is made or lost across the two teams. | A wrong charge. |
| C3 | A signing or trade one dollar over is refused and names the shortfall. | Accepted. |
| C4 | A random-action bot, over 1,000 seasons and off-seasons, always has a legal path to week 1. | One dead end. |
| C5 | Only relief ever takes a team over the cap. | Any other route. |
| C6 | The exploit bot also dumps overpriced contracts, cuts mid-season for room, clears long deals in the last week and tries to buy with relief. The AI's value counts salary, and B7's band still holds. | A free salary dump, or the band breaks. |

### D: the off-season [P]

Order: re-sign, free agency, rookie draft, cuts to 53, week 1. Up to 90 players, and over a position maximum, is allowed until week 1 (research).

- **Week 1 is blocked** until the user is at 53 or fewer and at every position minimum. The game names what is missing, and he can have A's fill rule finish the roster for him.
- Shown cap room leaves out the money held for his rookies.

- **Mood**, 0 to 100, is 50 plus three visible parts. Playing time (plus or minus 20): games he started against whether his overall is starter level in the league. Winning (plus or minus 15): his team's record. Pay (plus or minus 15): salary against market price.
- **Asking price** is market price times (1.25 minus mood / 200), so 75 to 125 percent. Below mood 25 he won't listen and goes to free agency. Mood does nothing else.
- **Re-signing:** he accepts any offer at or above his asking price. Offering again is allowed and changes nothing about his price. **Letting him go first never pays:** in free agency his old team's floor stays at 100 percent of asking in every round, and below mood 25 he refuses its bids too. In open signing before week 1 his old team pays the higher of asking and market price, or can't sign him at all if he was below 25.
- **AI teams re-sign** in order of value over price, on their own opinions, while the price is at or under what he is worth to them and room is left for a full roster. Length comes from a designed table by age.
- **Free agency:** three rounds of sealed offers. AI bids are a pure function of the state at the round's start, seed, season, round, team and player, never of the user's offers. A player takes the best offer at or above his floor (100, 90, 80 percent of asking), counting salary, years, a starting spot and a contender (a team that made the last playoffs). Ties are seeded. Every team's open offers together, the user's and each AI team's, must fit its cap room even if all are accepted, and the off-season limit of 90 players (research).
- Then open signing until the playoffs. The trade window reopens.
- `createsNeed` baseline becomes each team's starter means at the last week 1, stored per season.

| # | Passes when | Fails if |
| --- | --- | --- |
| D1 | Mood equals 50 plus the three parts shown, and the asking price follows the formula. | A hidden term. |
| D2 | Re-offering after a refusal never lowers the price. | It does. |
| D3 | AI bids are identical whatever the user offers in that round. | A bid moves. |
| D4 | A replayed off-season with the same choices is byte-identical. | Differs. |
| D5 | Every team enters week 1 legal and under the cap, relief deals aside, over 100 chained seasons. | One is not. |
| D7 | A bot that lets every expiring player go and bids for him later never pays less than re-signing. | It does once. |
| D6 | A player below mood 25 refuses any re-signing offer and says so. | He signs. |

### E: trades with picks [P]

- This year's and next year's picks (research). Picks count toward 3 assets per side. A pick has a stored owner and an original team.
- Pick value is a designed curve in trade units, set from the game's own simulated rookie classes (research, "Draft pick values"). No outside chart.
- A pick's slot is read from the draft order when known, else from the original team's record. Next year's picks are discounted, more by a contender.

| # | Passes when | Fails if |
| --- | --- | --- |
| E1 | A traded pick is used in the draft by its new owner. | The old owner picks. |
| E2 | An earlier pick is never valued below a later one, and this year's never below next year's same slot. | It is. |
| E3 | The exploit bot with picks, over 10 seasons, stays in a band set before the first run. | Outside. |
| E4 | A used pick, or one the team doesn't own, is refused with a reason. | Accepted. |

### F: three-team trades. Last, and first to cut

One offer from the user, two AI partners, each asset with a destination. Every team sends and receives at least one, at most 3 out. Each AI applies B's test to its own net change. All or nothing.

| # | Passes when | Fails if |
| --- | --- | --- |
| F1 | If either AI refuses, nothing changes, and the answer says which and why. | A partial trade. |
| F2 | An accepted trade leaves both AI values up and all three teams legal. | Either fails. |
| F3 | The exploit bot, given three-team offers, stays inside E3's band. | Outside. |

### G: playtest gate and soak [P]

| # | Passes when | Fails if |
| --- | --- | --- |
| G1 | 100 franchises, 10 seasons each, all switches on: no crash, no illegal roster or cap state. | Any one. |
| G2 | Repeat champions and the `sharp` styles' title share are reported with intervals, inside the second season's preset bands. | Missing or outside. |
| G3 | Team spread and salary spread per season are inside bands committed before the run. | Outside. |
| G4 | A full mid-career save is at most 5 MB, recorded in PERF.md. | Over. |
| G5 | Joseph plays two off-seasons and signs off. | He doesn't. |

## Money decisions

Each must change something Joseph can see. A decision with no answer is cut.

| Decision | What he sees change |
| --- | --- |
| Cut a player | He leaves the field. Cap room and dead money change. |
| Sign a free player | He is in the lineup or backing up. Cap room drops. |
| Re-sign or let walk | Who is on the team next season. Cap room for later years. |
| Salary offered | Whether the player comes. Cap room. |
| Length | How long the price holds, each year's cap, and what a later cut costs. |
| Take on salary in a trade | Who plays. Cap room. |
| Ticket price | Nothing visible in M6. Cut from M6. |

## Data the screens need

- **A:** free player list with ratings. Allowed or refused with reason for each move. Required cuts for an offer. AI moves since the last week.
- **B:** each answer's code, the one factor that weighed most, its player and its direction. With `opinions` on, the preview drops the partner's values, which today's `TradePreview` carries, because a misreading can be worked out from them.
- **C:** per player salary, years left, guaranteed, dead money if cut or traded, market price. Per team cap, used, dead, room, next three years' commitments.
- **D:** off-season step, expiring players with mood and its parts, asking price, whether he'll listen. Open offers, room left if all are accepted, round results.
- **E, F:** each team's picks with original owner and value, your own value, and each team's answer.

## Save changes (need Joseph's approval)

All optional, `schemaVersion` stays 1. New numbers live in data/franchise/*.json, outside the single-game `dataHash`.

```
settings.office?:  { moves, opinions, money: boolean }   // absent is off
moves?:            [{ season, week, teamId, playerId, kind }]   // current season only
contracts?:        { playerId: { salary, years, guaranteed, signed } }
deadMoney?:        [{ teamId, season, playerId, amount }]
starts?:           { playerId: games started }           // current season
needBaseline?:     { teamId: { position: mean } }
offseason?:        { step, round, offers[] }
picks?:            [{ season, round, original, owner }]  // only traded picks
```

Size (arithmetic, not measured): contracts about 120 KB, moves 50 KB, everything else under 50 KB, so about 220 KB. PR 53 puts a save near 4.6 MB [P] and M5 adds more. **Headroom under 5 MB is thin even before a second season.**

**Streams:** 1 to 12 are taken or retired (streams.ts, 4 retired). M5 claims 13 to 15. M6 needs about four (opinion, contract length, AI bid, player tie) from 16, fixed at build time. The second season may take some first [P].

## Edge cases

- The only free kicker is taken, or none is free (teams may hold two): the team keeps the one it has. K and P are never hurt in M5.
- A team cuts and tries to re-sign the same player to reset his contract: refused.
- A trade on deadline day, and signings after it (allowed).
- An injured player is cut or traded: allowed, and guaranteed money follows the rules above.
- A free player is wanted by the user and an AI team in the same week: the AI moved at week close.
- Cutting a new 4-year deal in the off-season raises the season's charge: refused if it breaks the cap or the never-stuck rule.
- Every offer in a round wins at once. Two equal offers. No offer for a player after round 3.
- A retired or signed player is named in a stored offer: typed refusal.
- A traded pick's original team changes record after the trade: its value moves, the owner doesn't.
- An off-season save is closed and reopened mid-round.

## Dependencies and sequencing

- A needs M4 only. Its injury part needs M5 C [P]. B needs A, and takes M5 D's formula if that ships first [P].
- C onward needs the second season and compaction [P]. E needs its draft and pick list.
- Tests that must change because their rule changes (Joseph approves): equal-count trades, save roster checks. With switches on only: the AI's "no randomness", and M4 G5 and M5 D3 restated on the AI's own value.
- RULES.md gets research's rows with the milestone that builds each. MODEL.md marks all of this designed. DECISIONS.md records the choices.
- Tolerances are committed before each first run.

## Locked and likely to change

**Locked:** determinism and no reroll, current ratings through one function, no calibration file edit, `resolvePlay` decides, research's licensing position, old saves unchanged.

**Likely to change:** every number, the mood formula, round count, the AI fill order, the second season's shape.

## Open questions for Joseph

| # | Question | Default | Why |
| --- | --- | --- | --- |
| 1 | A second season milestone with aging, own spec? | Settled: yes (Joseph, 2026-12-25, relayed from another session) | Money and picks need a next year. |
| 2 | Move tickets and revenue to M8? | Yes | Nothing to buy, no visible effect. |
| 3 | Approve the save fields? | Yes | Nothing in M6 works without them. |
| 4 | Build A and B before the second season? Joseph's yes put it before M6 as a whole | Yes | Both work in one season, and the second season needs A's cuts and signings. |
| 5 | Season 1 opinion: a fresh draw, or the draft day misreading? | Fresh, by season | One rule. The other keeps a team loyal to its own reaches. |
| 6 | Show what each team thinks before you propose? | No, only in the answer | Finding the bargain is the game. |
| 7 | Should AI teams upgrade from free agents in season? | No, holes only | Simpler. Weak side: only the user picks over the leftovers. |
| 8 | Scale only the teams over $285 million? | Yes | Smallest change to a market price. |
| 9 | Old franchises never get M6, as with M5? | Yes | One rule. Weak side: your current franchise stays as it is. |
| 10 | Let length set the guarantee, instead of choosing both? | Yes | One input, and no length is always right. Weak side: no cheap long deals. |
| 11 | Stop at three teams in a trade? | Yes | Four or more adds screens, not decisions. |
| 12 | New RULES.md status `simplified from a confirmed rule`? | Yes | More honest than `designed`. |

## What I'd cut

In this order: F (little new play for a much bigger screen). Next year's picks in E. Three free agency rounds down to one. Then all of E, keeping A to D.
