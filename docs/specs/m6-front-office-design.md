# M6: Front office (design)

Draft, 2026-12-25. Nothing in M6 is built. Joseph settled decisions 2, 4 and 7 at the end on 2026-12-25. The rest are still open. The off-season hub, Get to 53 and skipping belong to m5b-second-season-design.md (approved). Where the two differ, that one wins. Systems half, which owns every rule and number: m6-front-office-systems.md. Builds on m4-franchise-screens.md, and on M5 rosters (PR 57) and Your guy (PR 53), both also unapproved. Dollar figures and names below are samples.

## Result

- One hub row, **Front office**, replaces Trades. It holds Trades, Free agents and Contracts. The hub stays at seven.
- Every money choice is one sheet with the same three facts: who plays, cap room now, and what leaving him costs later.
- About 13 expiring contracts become five rows: the four that matter most, and one row for the rest.
- A refused trade gives one reason in words, and the same offer can't be asked twice until something changes.
- Three-team trades are cut. They fit seven choices only by hiding two of the three rosters.

## User and problem

**User:** Joseph, running one team over several seasons.
**Problem:** today a trade is his only move after the draft. M6 gives him signings, cuts and money. The risk is paperwork: contract screens that never seem to touch a game.

**Untested assumption that matters most:** he will see a contract as a football choice, not a form.
**Test, before C is built:** show him six of these sheets on paper, two each of cut, re-sign and bid. He picks and says why. It passes if at least four reasons name a player, a position or a later season. "It was the default" is a fail. In G5, count how often he changes a preset term. If almost never, remove that input.

## Rules for every screen here

Read first: the player and what changes on the field. Then cap room. Then later seasons.

- Money reads "$8.6M", one decimal. Before and after always show together: "Room $31.4M to $22.8M".
- Nothing is spent until a press on a named action: "Sign", "Make the offer", "Cut him".
- Tables follow DESIGN.md, Franchise screens: one gold line, other choices as legend buttons. No new color, icon or meter. Over the cap is words, not red.
- **Dead money** has one sentence, shown on the sheet where it bites: "Dead money: guaranteed pay left on a player who's gone. It uses your cap and puts nobody on the field."

## Choice and decision count

House counting (M4): Esc counts, a list counts once, a control that sets one value counts once. "Skip steps" and "Cut marked" ask once first: two choices, one decision. Here each contract term also counts as a decision, which is stricter than M4.

| Screen | Choices | Decisions |
|---|---|---|
| Hub, in season | Play, Sim, Roster, League, Front office, Your guy, Esc (7) | 2 |
| Hub, off-season | Open step, Skip steps, Roster, League, Front office, Your guy, Esc (7) | 1 |
| Front office | Trades, Free agents, Contracts, Esc (4) | 0 |
| Free agents, and Free agency | Position, Sort, list, Esc (4) | 0 |
| Free agent's card | Previous, Next, Sign, Back (4) | 1 |
| Your player's card | Previous, Next, Move up, Automatic, Cut, Back (6) | 3 |
| Who goes, Cut sheet | List or Cut him, Esc (2 each) | 1 |
| Your cap (once), Contracts, Round results | At most List, Sort, Esc (3) | 0 |
| Trade | Partner, your list, their list, Unit, Who goes, Propose, Esc (7) | 2 |
| Re-sign | Four players, The others, Esc (6) | 5 |
| The others | List, Mark, Mark all, Years, Sign marked, Esc (6) | 4 |
| Offer | Years, Salary, Make the offer, Withdraw, Esc (5) | 4 |
| Cut to 53 | List, Mark, Fill it for me, Cut marked, Esc (5) | 3 |

## Screens

### 1. Hub and Front office
> 5 Front office. $28.6M room. Trades open until after week 9.

> **FRONT OFFICE**
> 1 Trades. Open until after week 9.
> 2 Free agents. 53 of 53 on your roster.
> 3 Contracts. $28.6M room. 12 deals end this season.
- Front office takes the Trades row's place and key, and Trades is first inside, so 5 then 1 gets there. Weak side: trades are one press deeper.

### 2. Free agents (in season)
> **FREE AGENTS** 52 of 53 on your roster. $28.6M room.
> Signed this week: K. Dunn, OL, by the Comets. 3 more.
> Pos, Name, OVR, On your team, Costs
> RB, L. Moss, 71, 2nd of 5, $1.9M
- **On your team** is where he'd stand in the depth chart. It is the column to read, so it sits before the price.
- Enter opens his card. The card adds one block and one action:
> **Sign L. Moss for this season?** He'd be 2nd at RB, ahead of J. Smith. $1.9M. The full salary counts, whatever the week. Room $28.6M to $26.7M.
- At 53, Sign opens **Who goes?** first: a list of his players, lowest overall first, each with what cutting him does. Picking one shows both moves on one sheet, and one press does both. Players who can't go are off with the reason: "only 2 tight ends left". So is signing a player he cut this season: "you cut him. Not until the off-season."

### 3. Cut, and where contracts live
- **Cut is on the player card, not in the Roster table.** Roster already holds five choices with M5. A cut should come after seeing the player. On touch, a tap on the row already opens the card.
- **Contract terms are read on the card:** "$4.0M a year, through Season 2. $2.0M guaranteed left."
- **The whole team's money is Contracts**, not extra Roster columns. Roster answers "who plays", Contracts "what do they cost".
> **CUT T. NASH?**
> RB 74, 2nd at RB. J. Smith, 71, moves up.
> This season: saves $4.0M, adds $1.0M dead money. Room $28.6M to $31.6M.
> Season 2: saves $4.0M, adds $1.0M dead money.
> (The dead money sentence.) You can't sign him back until the off-season.
> Enter Cut him   Esc Keep him
- In the off-season all the dead money counts at once, so a cut can cost more than keeping him. When it does, the money line says so first: "Cutting him costs $2.9M more this season than keeping him."
- His guy adds PR 53's line: "Okafor is your guy. If you cut him, you'll pick another."

### 4. The first money moment
He drafts by overall for 53 rounds, then salaries appear. That must not feel like a trap. Setup (F3) gains one line: "Salaries are set after the draft. Pick the best team you can."

Order: draft recap (football first), **Your cap** (once), pick your guy, hub.

> **YOU HAVE $28.6M TO SPEND**
> Your 53 players cost $271.4M. Every team's limit is $300.0M.
> Most paid: D. Ruiz, QB, $41.0M through Season 3. Then four more.
> 12 deals end after this season. You'll choose who to keep. You don't have to do anything now.
> If scaled: "Your team cost too much, so salaries were cut to fit. These players will want full price next time."

**Contracts** is one table, highest salary first: Name, Pos, OVR, Salary, Through, Guaranteed left, If cut. Above it:
> $300.0M limit. $271.4M used, $0 of it dead. **Room $28.6M.**
> Already promised: Season 2 $198.0M. Season 3 $121.0M. Season 4 $58.0M.
- "If cut" is this season's change in room, with a word: "Saves $1.0M" or "Costs $2.9M".

### 5. Trade: uneven offers, picks and money
> You give: T. Nash, RB 74, $4.0M through Season 2
> You get: T. Reyes, CB 88, costs you $6.5M through Season 3. B. Cole, S 70, $1.2M
> **You cut: R. Pell, WR 58, $1.0M, nothing guaranteed**
> After the trade: 53 players. Room $28.6M to $24.9M, with $1.0M dead for Nash now and $1.0M in Season 2.
- **Uneven:** 1 to 3 a side. If he'd be over 53, Propose is off: "54 players. Pick 1 to cut." **C Who goes?** opens the same list as signing. The cut is part of the offer and happens only if they accept. C is off when nobody has to go.
- Under 53: "52 players. You can sign 1." Their side names their own moves: "They'd cut J. Hale to make room."
- **Picks** are a fourth stop on Unit: Offense, Defense, Special teams, Picks. No new choice. A row reads "Season 2, round 1. From the Comets (3-9)." A pick counts toward the three.
- **Salary:** "costs you" is what he'd pay, which can be less than the player's salary because the old team keeps the guaranteed part. One help line says so.

### 6. The answer
One reason, the factor that weighed most against the offer, in words:

| What weighed most | What he reads after "The Comets say no." |
|---|---|
| Opinion of his player | "They rate D. Marsh lower than his card." |
| Opinion of their own | "They think T. Reyes is better than his card." |
| Style, or a good record | "They put less value on receivers than most teams." "They're 6-2 and won't weaken their starters." |
| Contract | "D. Marsh costs too much for what he does." |
| Would be cut at once | "They'd have no roster spot for R. Pell." |
| Leaves them short | "It leaves them short at cornerback." |
| None stands out | "It doesn't add enough value for them." |

- **What he learns:** a direction about one team, which he can use in the next offer. **What he doesn't:** how far off he was, or by how much they misrate a player. M4 hid the partner's number because it gave away the yes line. An exact misreading would do the same, one player at a time.
- **Before he proposes,** their side reads "Not asked" where M4 shows "They gain" or "They lose". With private opinions, that word would answer for free. His own number stays.
- **Same offer, same answer:** the answer stays on the offer. Propose goes off: "They said no to this. Asking again won't change it." If he changes the offer and rebuilds it, the answer comes back with it, in any order.
- It clears only when something the answer reads has changed (their roster, record or injuries): "The Comets' roster has changed. You can ask again." After a reload the mark is gone, and Propose gives the same answer.

### 7. The off-season
The hub is home. Row 1 opens the step and row 2 finishes it. The rest stays where it was.
> **OFF-SEASON** Step 1 of 4: Re-sign. Then free agency, rookie draft, cut to 53.
> 1 Re-sign your players. 13 deals ended. $96.2M room.
> 2 Skip steps
- **Leave and come back:** each signing and offer is saved at once. Esc goes to the hub, and Continue on the main menu opens the hub at the same step.
- **Skip:** row 2 opens m5b's Skip steps sheet. "Skip this step" names the cost: "Skip re-signing? 11 players leave, including E. Pruitt, a starting LB." "Skip to week 1" has the game make his choices, re-signing included (systems, question 13). No step runs by itself.
- **Rookies:** room leaves out what his picks will cost, and says so: "$6.2M held for your rookies."
- **How many screens:** Re-sign, its list, one offer sheet, Free agency, results, cuts. Six, plus the draft room, which the second season owns. Someone who skips everything uses Skip to week 1 once.

**Re-sign**
> **13 DEALS ENDED** Room $96.2M. Keeping all 13 costs $41.8M.
> 1 M. Vance, CB 82. Starter. Next best is 71. Wants $9.0M.
> 2 E. Pruitt, LB 74. Starter. Next best is 66. Wants $3.4M.
> 3 to 4 (same form)
> 5 The other 9. Backups. Keeping all costs $11.2M.
- The four are the ones whose loss drops the lineup most, by overall against the next man. The rest are one row. Signed players leave the list next time he opens it.
- **The others** is a list with nothing marked. Space marks, A marks all, and Y sets one length for all marked, starting at 2 years. S signs them at their asking price. Enter opens one player's own offer. So the nine take about four presses or full care, his choice. The status line warns: "Players you don't sign become free agents."

**The offer sheet** (the same for re-signing and bidding)
> **M. VANCE**, CB 82. He starts. Your next best is 71.
> Wants $9.0M a year. Mood 62: playing time +10, winning +6, pay -4.
> 1 Years: 3
> 2 Salary: $9.0M a year. The least he'll take.
> Guaranteed: $10.8M. Longer deals guarantee more.
> Season 2, 3 and 4: $9.0M each. Room now $31.4M to $22.4M.
> Cut him after one season: $7.2M dead, saves $1.8M. After two: $3.6M dead, saves $5.4M.
> Space Make the offer   Esc Back
- It opens on 1 year at the least he'll take: the smallest promise, with nothing guaranteed. Left and Right change the selected term. On touch each row has a minus and a plus, 44 px each.
- **Guaranteed is a line, not a choice.** Length sets it (systems, C). The two cut lines under it are what make a long deal a real decision.
- **Re-signing has no Salary row to change.** He accepts his asking price every time, so more is waste and less is a refusal. The price is a fact on the sheet. Salary becomes an input only when others are bidding.
- "The least he'll take" includes the round. An offer below it can't be made.

**Free agency**
> **ROUND 1 OF 3** Room $31.4M. Offers out $14.0M. If all say yes, $17.4M left.
- The Free agents list, with "Your offer" in place of Costs. Enter opens the offer sheet, which adds: "He also weighs a starting spot (yes) and a contender (11-6)." Once an offer is out, the sheet also has Withdraw.
- **Results,** his offers first: "M. Vance, CB 82, signs with you. $9.0M a year through Season 4." "R. Holt, OL 79, chose the Comets. $10.2M a year, and he starts there." Then the rest.

**Cut to 53**
> **57 PLAYERS. CUT 4.** Marked 2. Room $6.1M to $8.0M.
- Lowest overall first, rookies tagged. Space marks, F marks what the fill rule would cut, S cuts all marked after one sheet with the names and total dead money. Finish is off until he is at 53 or fewer and has enough at every position.

## States

| State | What shows |
|---|---|
| Over the cap (after a relief deal) | Contracts and Front office: "$0.6M over the limit. Only moves that don't raise your cost are allowed." Others are off with that reason |
| Move not allowed | The sheet opens, the action is off with the reason: "$1.4M short", "you couldn't afford a full team after this", "you already have 6 running backs", "the Comets would be $1.2M over the limit" |
| Relief signing | "You're short at K and can't afford the price. Sign him for $1.0M, one year, even over the limit." |
| No free player at a position | "No free kickers. Look again after this week's games." |
| Below a minimum, off-season | Cuts step: "You need 2 more OL before week 1." Enter opens Free agents at OL. "Fill it for me" uses the rule the AI teams use |
| Won't listen | Row stays, off: "Won't talk. Mood 18: playing time -20, winning -8, pay -4." He leaves when the step ends |
| Outbid | Results: who won, the salary, and the reason the rule used |
| Trade deadline passed | Trades off: "trading closed after week 9". Free agents stays open until the playoffs, then "closed for the playoffs" |
| Week or game in progress | Moves off: "finish this week's games first", or "finish or quit your game first". Lists can be read |
| Offered player gone | "R. Holt signed elsewhere. Your offer is withdrawn." |
| Franchise started before M6 | Until its next off-season, hub row 5 stays "Trades" and no other M6 screen, key or word shows. Then What changed names what it gained, and Your cap opens once before Re-sign, which reads "No deals end this off-season." With moves on and money off, no prices, Contracts or Your cap |
| Loading | "Loading free agents..." after 300 ms. Actions off |
| Save fails | "Couldn't save. L. Moss wasn't signed." The old state shows. A round stays open, and closing it again gives the same results |

## Access and phone

- Keyboard and touch each do everything, with 44 px targets. Nothing new animates, so reduced motion changes nothing.
- At 375 px, tables keep these. Free agents: Name, OVR, Costs. Contracts: Name, Salary, Through. If they overflow, each row takes two lines and every column comes back (existing rule). Trade shows one roster at a time, as now.
- At 200% text everything wraps and nothing is cut. Sheets scroll, with the action row pinned. When one closes, focus returns to the same player, or the next.
- "Saves" and "Costs", "Signed", "Marked" and "In the offer" are words. A sign or weight is never the only cue.
- Screen readers hear a changed term with its result: "3 years. Room 22.4 million. Cut after one season, 7.2 million dead."

## Rejected

- **Three-team trades:** a second partner, a third list and a destination for each asset make ten choices. They fit seven only with one roster on screen at a time.
- **An eighth hub row, or Free agents inside Roster:** each passes seven.
- **Cut key on the Roster row:** one slip from M or A, for something he can't undo.
- **A yes or no card for each expiring player, or staff who decide:** 13 identical questions, or a new system.
- **The guarantee as its own input:** with nothing guaranteed, a 4-year deal is free to cut, so 4 would always be right.
- **"Close to a yes", or a list of past offers:** both help find the line M4 hid.

## Needed from the sim

1. Every move as a preview: allowed or the reason, the lineup change, room this season and later ones, dead money, and the partner's own moves.
2. Cut and sign as one command, so a failure can't leave him one short.
3. Where a free player would stand in his depth chart, and his price.
4. The one factor that weighed most in an answer, its player and direction. Whether an old answer still holds.
5. Contract per player, cap per team for this season and the next three, money held for rookies, and by how much his starting salaries were scaled.
6. Off-season step and round, expiring players with the lineup drop from losing each, mood parts, asking price, won't listen.
7. The least a player accepts this round.
8. Round results: winner, terms, reasons used. AI signings since last week.
9. What blocks week 1: how many over 53, and which positions are short.

## Build slices

| Slice | Screens |
|---|---|
| A Roster moves | Front office with two rows, Free agents, Who goes, Cut sheet without money, uneven trades |
| B Answers | The answer table, "Not asked", the kept answer |
| Second season (own spec) | Off-season hub frame, draft room, ages |
| C Money | Your cap, Contracts, money lines on every sheet, hub note, cap states |
| D Off-season | Re-sign, The others, Offer, Free agency, Results, Cut to 53 |
| E Picks | Picks on Unit |
| G Gate | No new screens. Playtest |

## Acceptance criteria

- **FO1.** No screen exceeds seven choices or five decisions, with M5 and PR 53 in.
- **FO2.** Every sign, cut, offer and trade shows its lineup change and room before the press that commits it.
- **FO3.** Those numbers equal the state after it.
- **FO4.** Signing at 53 and an uneven trade apply the cut and the move together or not at all.
- **FO5.** Until a reload, the same offer shows its first answer with Propose off until the answer could differ, whatever order it is built in.
- **FO6.** No partner number, size of misreading or pre-Propose hint is on screen, in hidden text or in an attribute.
- **FO7.** Every reason shown is a factor that answer used.
- **FO8.** Re-signing or releasing 13 players needs no more than 13 opened sheets, and can be done with none.
- **FO9.** Closing the app at any point in the off-season reopens the same step, offers and room.
- **FO10.** Finishing every step with nothing done reaches week 1 or names exactly what blocks it.
- **FO11.** The dead money sentence shows wherever a move creates some, and nowhere else. A franchise started before M6 shows nothing from it until its next off-season.
- **FO12.** Every state fits 375 and 1280 px, with nothing cut at 200% text, in grayscale.
- **FO13.** Keyboard alone and touch alone each complete a signing, a cut, an uneven trade and a full off-season.
- **FO14.** Playtest: after his first cut with dead money, Joseph can say why his room changed as it did. After three refusals he can say one thing about that team.

## Decisions for Joseph

| # | Question | Recommend | Weak side |
|---|---|---|---|
| 1 | Front office replaces Trades on the hub? | Yes | Trades are one press deeper |
| 2 | Drop "They gain" and "They lose" before Propose? This changes what you settled on 2026-12-12 | Settled: yes (Joseph, 2026-12-25), once opinions ship | A hopeless offer costs one press to find out |
| 3 | Refusals in words, with no number? | Yes | You learn a direction, not how far off you were |
| 4 | Let length set the guarantee? | Settled: yes (Joseph, 2026-12-25) | No cheap long deals |
| 5 | No salary input when re-signing? | Yes | No haggling. The price is the price |
| 6 | The others sign for 2 years by default? | Yes | A guess. One year brings the same list back next spring |
| 7 | Cut three-team trades? | Settled: yes (Joseph, 2026-12-25) | You lose the biggest deals |
