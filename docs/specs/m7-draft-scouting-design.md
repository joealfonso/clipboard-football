# M7: Draft and scouting (design)

Draft for Joseph's approval, 2026-12-25. Nothing in M7 is approved or built. Systems half, which owns every rule and number: m7-draft-scouting-systems.md. Builds on the draft room (m4-franchise-screens.md, F5), the M6 drafts and the second season, whose spec isn't written yet. **[P]** marks what depends on those. Names, schools and figures below are samples.

## Result
- In the rookie draft, a player has no rating. He has two opinions: the league's round and your scouts' range. The gap between them is the choice.
- One word on the board, "later", marks players the league expects to last past the round of your next pick.
- Offers takes the seventh place in the draft room. Compare teams moves to the draft menu.
- Skip ahead stops while a player you marked can still be traded for. The recap shows each pick's real rating beside the range, one line each.
- Position scouting comes before any range is shown. That order stops him getting two readings of the same player.

## User and problem
**User:** Joseph, running one team over several seasons, on his second draft or later.
**Problem:** with exact ratings the rookie draft is a sorted list. He takes the top number that fits, seven times. Nothing is judged, so nothing is his.

**Untested assumption that matters most:** he will use the gap between the two opinions, not just take the highest range.
**Paper test, before A is built:** ten cards. Each shows his pick, his next pick, and three players with a league round and a range. He says "take" or "wait", and why. Pass: on at least six cards the reason uses both opinions, and he waits at least twice. If he takes the highest range every time, scouting is a blurry sorted list and A shouldn't be built this way. Then show him the real ratings, with about half his picks under their range. If he says the scouts are useless, that is a fail too (see Uncertainty).

**"Later" is not on every pick.** It fits his top row on somewhere between 5% and 18% of picks (two rough models), so the sample board below shows a good case, not a usual one. On most picks the choice is between two ranges and two needs. DS11 has to be played on real boards.

## Rules for every screen here
- **Never one number.** Before the reveal, a rookie shows a range, "73 to 83", and never an overall, a midpoint or a rating bar. "OVR" appears nowhere in the room.
- **Two names, always the same.** "League" is the round all 32 teams expect. "Scouts" is your own range.
- **Facts, not verdicts.** No "steal", "reach", "bargain" or letter grade, before or after.
- Tables follow DESIGN.md, Franchise screens: one gold line, other choices as legend buttons. No new color, icon or meter.

## Choice and decision count
House counting (M4): Esc counts, a list counts once, a control that sets one value counts once.

| Screen | Choices | Decisions |
|---|---|---|
| Off-season hub (M6, unchanged) | Open step, Finish step, Roster, League, Front office, Your guy, Esc (7) | 1 |
| Scout two positions | List (marks), Scout these two, Esc (3) | 1 |
| The class, before pick 1 | Board, Target, Position, Sort, Start the draft, Esc (6) | 2 |
| Draft room, your pick | Board, Target, Auto-pick, Position, Sort, Offers, Esc (7) | 3 |
| Prospect card (phone, or no detail pane) | Previous, Next, Draft, Target, Back (5) | 2 |
| Offers for your pick | List, Esc (2) | 0 |
| One offer | Take the offer, Back (2) | 1 |
| Picks in | Trade up, One pick, Pause, Skip ahead, Esc (5) | 0 |
| Trade up | Your list, Their list, Unit, Propose, Esc (5) | 1 |
| Draft menu | Resume, Auto-draft the rest, Compare teams, Draft log, Settings, Save and exit (6) | 1 |
| Rookie recap | List, All picks, Roster, Continue, Esc (5) | 0 |

## Screens
### 1. Where scouting lives: inside the draft step
No new hub row and no Front office row. M6's row 1 opens the current step, and for step 3 that is the draft [P].
> 1 Rookie draft. Scout the class first. You have 7 picks, the first is 8th.
> 2 Finish the draft. Your 7 picks are made for you.

The first time he opens it, he gets this, before he sees any range:
> **SCOUT TWO POSITIONS**
> Your scouts can look harder at two. Their ranges there will be narrower. You choose once a season.
> Pos, Your starters, Behind them, In the class by league round
> OL, 71.3, 64 62, 4 in rounds 1 and 2, 21 later **Marked**
> CB, 72.0, 66, 6 in rounds 1 and 2, 17 later **Marked**
> WR, 80.5, 74 71, 5 in rounds 1 and 2, 19 later
> Enter Mark   S Scout OL and CB   Esc Back
- It opens with your two thinnest positions marked, the ones the draft would use anyway. S accepts them. A third mark is refused: "Two at most. Unmark one first."
- S names the positions on its button and is final: "Your scouts are on OL and CB. That's set for this season."
- **Why it must come first.** If he saw ranges, then narrowed them, the two readings together would cut his error by a third to a half. So no range shows anywhere until this is settled, and Esc goes to the hub with nothing seen. Weak side: he chooses from need and league rounds, not from a player he likes.

### 2. The class, before pick 1
The draft room with nobody on the clock. He can look at everyone and mark targets, which later decide where the draft stops. **G** starts the draft, not Enter, because Enter drafts a player one screen later. Enter on a row says "The draft hasn't started. Press T to mark him."

### 3. The draft room, your pick
```
[ ROOKIE DRAFT, SEASON 2 | RD 2 | PICK 40 of 224 | HERONS You ON THE CLOCK | NEXT: PICK 72, RD 3 ]
Since your last pick: 31 picks. Targets taken: CB K. Vance (Otters).

  [All] Targets 3 QB RB WR TE OL DL LB CB S K P
  Your scouts' order. Closer look: OL, CB.                        300 left
   #   Name          Pos  League         Scouts     For you
  >1 <>J. Smith      WR   Rd 4, later    73 to 83   2nd to 4th
   2 <>B. Tran       OL   Rd 2           74 to 82   1st to 3rd
   3   M. Ellery     DL   Rd 1, slid     72 to 82   3rd to 5th
   4 <>A. Cole       RB   Rd 3           71 to 81   2nd to 3rd
  Auto-pick would take OL B. Tran: the thinnest position he could help.
Enter Draft  T Target  A Auto-pick  Left Right Position  S Sort  O Offers (3)  Esc Menu
```
**What he reads first.** The order of rows is already his scouts' opinion, best first. So the first thing to read after a name is the league's round, and it comes before the range. Top row plus "later" means: your scouts like him most, and the league expects him to last. That is the whole "take him or wait" question in one glance.

**The one word after the round.** "Later": the league's round comes after the round of your next pick. "Slid": that round has passed and he's still here. No word: he could go before you pick again.
- It compares two things on screen. It isn't a forecast. Help: "Later: the league has him in a round after your next pick. Teams can still take him." With no pick left, no row says it. Players past round 7 read "Undrafted".
- "Later" is `type.note` weight 600 in `chalk`. The rest of the cell is regular. It works in grayscale because it is a word.
- **Range:** plain text with "to". No bar. Every range outside the two scouted positions has about the same width, so a bar would repeat one shape 200 times. The narrower ones show in the numbers and the "Closer look" line.
- **For you** replaces Use: his place in your depth chart if the low end is right, then the high end, best first: "2nd to 4th". One place if both agree.
- **Sort:** Scouts, League, then 40-yard dash on a position tab, where the Pos column drops and 40 takes its place. Ranks and ties never use the real rating.

**Offers replaces Compare teams.** C had the weakest claim: with 53 men already on every roster, and rookies left out of the averages, the comparison barely moves during seven rounds. *What gets worse:* it is two presses away instead of one, and C works in one draft room and not the other. Pressing C here says "Compare teams is in the draft menu, Esc." C is not reused for anything else.

**Telling the two drafts apart.** The fantasy draft doesn't change. The rookie room differs in three places he can't miss: the bug opens with "ROOKIE DRAFT, SEASON 2", League and Scouts stand where OVR and four ratings were, and the detail pane has no bars. Once, on his first rookie board: "These are your scouts' readings, not ratings. Real ratings show when the draft ends."

### 4. The prospect: detail pane, or card on a phone
> **WIDE RECEIVER**
> **JALEN SMITH**, 6 ft 1, 198 lb
> **League: round 4, later.** You pick again in round 3, at pick 72.
> **Scouts: 73 to 83.** Would be your 2nd to 4th WR.
> **Combine.** Ranked against the WRs in this class who did each drill. 1st is best.
> 40-yard dash 4.41, 5th of 31. Goes with Speed.
> Bench press 11, 19th of 23. Goes with Strength.
> Shuttle 4.18, 6th of 22. Cone: didn't run. These go with Agility.
> The combine doesn't measure skill, like hands or routes.
> **College.** Small school (Harlow Valley). Players there put up bigger numbers.
> 12 games, 71 catches, 1,240 yards, 11 touchdowns. 3rd in yards of the 9 small-school WRs in this class.
- **Combine numbers get meaning from a rank, not a grade.** 5.06 for a lineman reads "8th of 38" and needs no football knowledge. The rank counts only players at his position with a result, and ties share it. "Goes with Speed" ties the drill to a rating he already knows.
- **Missing results have two wordings.** "Didn't run": he skipped it. "Quarterbacks don't bench": nobody there has one. Help: "Many players skip drills. It says nothing about him." Height and weight have no rank, since bigger isn't always better.
- **College puts the school's level before the stats,** because 1,240 yards read first sets the wrong idea. The levels are "Big school", "Mid-size school" and "Small school". The rank is only against the same level, so it never compares 1,240 small-school yards with 900 big-school ones. With fewer than three at that level, no rank: "The only small-school TE in this class."
- Offensive linemen: "13 starts, 2 sacks allowed", ranked on fewest sacks. Combine sits above college because it is close to exact and the stat line isn't.

### 5. Offers for your pick (O)
The key shows the count, "Offers (3)", so he knows without opening it.
> **3 OFFERS FOR PICK 40**
> Your 3 targets still here: J. Smith Rd 4. B. Tran Rd 2. A. Cole Rd 3.
> Team, You'd pick at, You also get, You'd move, Worth to you
> Comets, 47 (Rd 2), pick 111 (Rd 4), down 7, +3
> Otters, 52 (Rd 2), pick 84 (Rd 3), down 12, +5
> Loons, 61 (Rd 2), pick 93 (Rd 3), Season 3 round 5, down 21, +6
- Ordered by how far he'd drop, shortest first. Two things compare down a column: how long he waits, and what he gets. His targets stay above, since they are what he risks.
- **Worth to you** is M6's own-side number [P]. It counts picks and players, never who is left on the board. Help: "It doesn't know who you want."
- Enter opens one offer: "You give pick 40. You get pick 52 and pick 84. 12 picks happen before yours. Enter Take the offer. Esc Back." It can't be undone, so it takes two presses.
- Reopening shows the same offers. With none, the key is off: "No offers for this pick." The screen shows how many he can still take, "You can take 2 more this draft." After the third the key reads: "You've taken three offers this draft." After taking one, the Otters go on the clock and the picks come in.

### 6. Picks in, and trading up
In this room each pick is made as it is shown. The team in the bug has not picked yet, so its pick can still be had.
> **PICKS SINCE YOURS** 6 of 31. Paused.
> 46 Kingfishers, LB O. Marsh, league round 2
> 45 Smelters, QB P. Lindqvist, league round 1
> **Your targets still here:** J. Smith WR, Rd 4, 73 to 83. A. Cole RB, Rd 3, 71 to 81.
> U Trade up for pick 47 (Comets)   N One pick   P Resume   Space Skip ahead to 65
- **U** pauses and opens the trade for the pick in the bug at the moment he pressed. **N** pauses and makes exactly one pick. **P** pauses or resumes. Esc also pauses. With no targets marked, the list shows the five your scouts rank highest, headed "Your scouts' top five still here". It is a list to read. To browse or mark, he waits for his pick. A full board here would make eight choices.
- **Skip ahead names where it stops.** It goes to the first of: your pick; the first pick of the round the league has for a target who's still here; or five picks before yours (a data value) if a target due by now is still here. Trading up is cheapest there. At a stop the draft is paused and says why: "Round 3 starts. A. Cole is still here." With no targets it goes straight to his pick, as now.
- *What gets worse:* a target can still go between two stops. The game can't warn him, because "the Comets are about to take him" would hand over what another team thinks. Skipping a round can take three presses instead of one.
- At Skip speed or with reduced motion nothing reveals over time, so the screen opens paused after each of his picks. That costs one press a round and gives the same chances to everyone.

> **TRADE UP FOR PICK 47** with the Comets
> You give: pick 72 (Rd 3), pick 104 (Rd 4)
> You get: pick 47 (Rd 2)
> Worth to you: -2. Comets: Not asked.
> Tab Your list, their list   Left Right Unit   P Propose   Esc Back
- M6's Trade screen [P] with the partner and the first asset fixed. Unit opens on Picks, and his next pick is already in. Three assets a side. Who goes isn't needed, since the off-season limit is 90 players [P].
- The answer is M6's one reason in words. It never names a rookie, not even "they want someone here". Same offer, same answer. A new offer can be tried.
- Yes: "The Comets say yes. You're on the clock at pick 47." Players picked in this draft can't be traded until it ends: "Not until the draft ends."

### 7. The reveal: rookie recap
> **YOUR ROOKIES**
> 4 of 7 are inside your scouts' range.
> Pick, Name, Pos, League, Scouts, **Real**, Against the range
> 8, D. Marsh, CB, Rd 1, 78 to 86, **82**, Inside
> 40, B. Tran, OL, Rd 2, 74 to 82, **72**, 2 below
> 72, J. Smith, WR, Rd 4, 73 to 83, **78**, Inside
> 104, T. Okoro, S, Rd 4, 69 to 79, **81**, 2 above
- **Real** is the first thing read: `type.cardName`, the only large number in the row. The range is to its left, so the eye goes from what was said to what is true.
- "Inside", "2 above", "3 below" is arithmetic, and all that's said. No line about the pick, the round or who he passed on. All rows show at once, in pick order. Enter opens the player card, now with real ratings and his depth place.
- **All picks** is the draft log, every team's rookies with real ratings. He can look up the one he let go. The game doesn't bring it up.
- Below the table: "Undrafted players keep their ranges until week 1, even if you sign one." In Free agents they read "60 to 70" under Scouts [P].

## Uncertainty
**The range will miss his own picks far more often than it misses the class.** A range that holds 80% of all players holds fewer of the ones he takes, because he takes the players his scouts overrate. A rough simulation (seven rounds, 32 teams, best grade picked, no needs, 400 drafts) had only 11 to 28% of his picks inside, and the rest nearly all below. Centering the range on both opinions raised that to about 60%. These are throwaway numbers, but the direction isn't in doubt.
- So no copy says "right 8 times in 10". Help says: "Most players in the class fall inside their range. The ones your scouts like best come in low more often." The second sentence ships only if the soak shows it. When the scouts are wrong, he sees it in the recap, in points. He can't correct a reading. What he can do is weigh it against the league's round and pick positions to scout.

## Leaks
Every place that prints a rating would give a rookie away. Before the reveal:
- **Averages and ranks,** on the tracker, Compare teams, Roster and Trade, leave rookies out: "Rookies not counted until the draft ends." His cell reads "R" and his rating "Rookie".
- **Depth place, position rank and Auto-pick's line** come from the ranges and need.
- **Pick feed, ticker and log** show the league's round, no overall.
- **An undrafted player's price** is one flat price [P]. M6's market price follows the real rating.

## States
| State | What shows |
|---|---|
| Loading the class | "Building the rookie class..." after 300 ms. Keys off |
| Step finished without opening | Two thinnest positions scouted, picks made for him, then the recap |
| A trade up would break a cap | M6's cap reason, naming which team |
| Closed mid-draft | Opens paused at the same pick, same offers |
| No picks left, or all traded | "You have no picks left." Picks in, with Trade up still on. Space goes to the end |
| Trades switch off, or C not built | No Offers, Trade up or One pick. Skip goes to his pick |
| Grades switch off, or an old franchise | Exact ratings and today's room. No League, Scouts or recap column |
| Save fails | On a pick: "Couldn't save this pick. The last saved point is pick 39." The draft pauses. On position scouting or the move to week 1: "Couldn't save. Try again." Nothing from that step is shown, no pick, range or real rating |

## Access and phone
- Keyboard and touch each do everything. Touch targets are 44 px. Letters are also buttons.
- **Where the detail pane is hidden,** Enter or a tap opens the prospect card, and Draft is a button on it. So a tap never drafts anyone.
- **375 px:** each board row is two lines, about 56 px, and no column is lost except the row number:
> **J. Smith, WR**   Target
> Rd 4, **later**   Scouts 73 to 83   2nd to 4th
- The recap at 375 px: "B. Tran, OL. **72**" then "Scouts 74 to 82. 2 below. Pick 40." An offer: "Otters. Down 12 to pick 52" then "Also pick 84. Worth +5".
- **200% text:** the two-line row is used at any width, then wraps. Card, offers and recap scroll with the actions pinned. Nothing is cut.
- **Screen reader,** one row: "Jalen Smith, wide receiver, target. League round 4, later than your next pick. Scouts 73 to 83. Would be your 2nd to 4th." Ranges are read with "to", never a dash. Recap: "B. Tran, real rating 72. Scouts said 74 to 82. 2 below."
- Stops and pauses are announced. Single picks aren't, unless a target goes. Focus goes to Trade up at a stop.

## Rejected
- **A bar or dot for the range:** nearly the same width on every row, and hard to read at 375 px.
- **Turning the range into a round, "Scouts: Rd 2":** easy to compare, but it hides the numbers he uses for his own depth chart.
- **An estimated Speed beside the 40:** a second set of ratings, nearly exact.

## Needed from the sim
1. A prospect view with no real rating in it: league round, range, combine, college line, school and level, ranks, and depth place at each end of the range.
2. Team averages without unrevealed rookies. Sort orders and auto-pick with a reason, from ranges, league rounds and need only.
3. Scouted positions: the default two, a command to set them once, and no ranges before that.
4. One AI pick at a time, saved as shown, and the pick it stops on.
5. Up to three offers for a pick, each with the drop, assets and own-side value, the same after a reload. Trade-up answers with M6's reason codes, none based on a rookie.
6. The reveal: real rating and points outside the range.

## Build slices
| Slice | Screens |
|---|---|
| A Grades | Class, room, card, leaks, recap. Compare teams moves now, so keys change once |
| B Position scouting | Scout two positions, "Closer look" line |
| C Trading (D, the gate, adds no screens) | Offers, Trade up, One pick, Skip ahead's stops. Until then Picks in keeps Skip and Pause |

## Acceptance criteria
- **DS1.** No screen exceeds seven choices or five decisions. The fantasy draft's screens and keys are unchanged.
- **DS2.** Until the reveal, no real rating or overall of a rookie is in any message to the screens, on screen, in hidden text or in an attribute. The one exception is the save the app hands to storage (systems, Leaks), which no screen reads.
- **DS3.** No range is sent before the two positions are settled, and they can't change afterward, including after a reload.
- **DS4.** "Later" shows exactly when the league's round is after the round of his next pick, and "slid" exactly when that round has passed. Both update after a trade.
- **DS5.** Each combine and college rank matches a recount of the class. A skipped drill never counts as last. Every college line shows its level before its first number.
- **DS6.** Skip ahead always stops at the pick it named, and never passes one of its three stops.
- **DS7.** The pick he trades up for has not been made when he presses U. After a yes he is on the clock there. Offers are the same after closing, reopening and reloading.
- **DS8.** The recap's real ratings equal the roster's, and its "above" and "below" equal the arithmetic. It has no other judgment. The share of his picks inside the range is measured in the soak, and help text matches it.
- **DS9.** Every state fits 375 and 1280 px, with nothing cut at 200% text, in grayscale.
- **DS10.** Keyboard alone and touch alone each complete scouting, a draft, a trade down and a trade up. With reduced motion, the same stops are reached.
- **DS11.** Playtest: shown five rows for five seconds each, Joseph says which players he could wait on, four of five right. After a draft he can name one pick he waited for or moved up for, and why. If not, scouting failed.

## Decisions for Joseph
| # | Question | Recommend | Weak side |
|---|---|---|---|
| 1 | Hide exact ratings in the rookie draft? This reverses your public-board rule, for this draft only | Yes, if the paper test passes | You will miss on players, and it can feel unfair |
| 2 | Move Compare teams to the draft menu? | Yes | Two presses, and C differs between the two drafts |
| 3 | Scout two positions once a season? | Yes, but cut it first if it feels like the extra layer you ruled out | You choose before seeing any range |
| 4 | Center the range on both opinions, not your scouts alone? | Yes. More of your picks fall inside it | Gaps with the league shrink, so fewer players look worth waiting for |
| 5 | Stop Skip ahead for marked players? | Yes | Up to three presses a round, and none if you mark nobody |
