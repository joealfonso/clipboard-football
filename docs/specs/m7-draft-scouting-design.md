# M7: Draft and scouting (design)

Approved by Joseph, 2026-12-25, with the recommended answers. Nothing here is built. Systems half, which owns every rule and number: m7-draft-scouting-systems.md. Builds on the rookie draft in m5b-second-season-design.md (screen 4) and the draft room in m4-franchise-screens.md (F5). **[P]** depends on M6 E. Names, schools and figures are samples. No layout here has been rendered.

**Settled by Joseph, 2026-12-25: ratings stay public in the rookie draft.** The board, its order, the Use column and the rating bars stay as the second season built them.

## Result
- Each rookie's detail pane gains a combine and a college season, under the ratings.
- Offers takes the seventh place in the draft room. Compare teams moves to the draft menu.
- Other teams' picks happen as he watches, so he can stop and trade up.

## User and problem
**User:** Joseph, running one team over several seasons, on his second draft or later.
**Problem:** the rookie draft is a list of numbers sorted best first. The players have no past, and he can't move from the spot he was given.
**Untested assumption that matters most:** he'll want to move around the board. If he always takes the top rating that fits, trades go unused.

## Choice and decision count
| Screen | Choices | Decisions |
|---|---|---|
| Draft room, your pick | Board, Target, Auto-pick, Position, Sort, Offers, Esc (7) | 3 |
| Prospect card (phone, or no detail pane) | Previous, Next, Draft, Target, Back (5) | 2 |
| Offers for your pick | List, Esc (2) | 0 |
| One offer | Take the offer, Back (2) | 1 |
| Picks in | Trade up, One pick, Pause, Skip ahead, Esc (5) | 0 |
| Trade up | Your list, Their list, Unit, Propose, Esc (5) | 1 |
| Draft menu | Resume, Auto-draft the rest, Compare teams, Draft log, Settings, Save and exit (6) | 1 |

**Why Compare teams moves:** the room is already at seven. With 53 men on every roster, the comparison barely moves during seven rounds. *What gets worse:* it is two presses away, and C works in one draft room and not the other. Pressing C here says "Compare teams is in the draft menu, Esc."

## Screens
### 1. The prospect: detail pane, or card on a phone
The ratings stay on top, unchanged. Below them:
> **Combine.** Ranked against the WRs in this class who did each drill. 1st is best.
> 40-yard dash 4.41, 5th of 31. Speed.
> Bench press 11, 19th of 23. Strength.
> Shuttle 4.18, 6th of 22. Cone: didn't run. Agility.
> **College.** Small school (Harlow Valley). Players there put up bigger numbers.
> 71 catches, 1,240 yards. 3rd in yards of the 9 small-school WRs in this class.
- **A rank gives each number meaning.** 5.06 for a lineman reads "8th of 38" and needs no football knowledge. Ties share a rank. Height and weight have none, since bigger isn't always better.
- **Missing results have two wordings.** "Didn't run": he skipped it. "Quarterbacks don't bench": nobody there does.
- **The school's level comes before the stats,** because 1,240 yards read first sets the wrong idea. Levels are "Big school", "Mid-size school" and "Small school". The rank is only against the same level. With fewer than three at that level: "The only small-school TE in this class."
- Offensive linemen: "13 starts, 2 sacks allowed", ranked on fewest sacks.
- No verdicts: no "steal", "reach" or letter grade.
- **Sort** gains the 40 on a position tab.

### 2. Offers for your pick (O) [P]
The key shows the count, "Offers (3)", so he knows without opening it.
> **3 OFFERS FOR PICK 40**
> Your targets still here: J. Smith WR 74. B. Tran OL 72.
> Team, You'd pick at, You also get, You'd move, Worth to you
> Comets, 47 (Rd 2), nothing else, down 7, -1
> Otters, 52 (Rd 2), pick 180 (Rd 6), down 12, -2
> Loons, 61 (Rd 2), pick 140 (Rd 5), down 21, -3
- Shortest drop first. His targets stay above, since they are what he risks.
- **Worth to you** is M6's own-side number [P]. It is always a little below zero. Help: "Teams pay less than your pick is worth. Move down when nobody here is worth it to you."
- Enter opens one offer: "You give pick 40. You get pick 52 and pick 180. 12 picks happen before yours. Enter Take the offer. Esc Back." It can't be undone, so it takes two presses.
- With none, the key is off: "No offers for this pick."

### 3. Picks in, and trading up [P]
Each pick is made as it is shown. The team in the bug hasn't picked yet, so its pick can still be had. The draft opens paused at pick 1.
> **PICKS SINCE YOURS** 6 of 31. Paused.
> 46 Kingfishers, LB O. Marsh 73
> 45 Smelters, QB P. Lindqvist 76
> **Your targets still here:** J. Smith WR 74. A. Cole RB 71.
> U Trade up for pick 47 (Comets)   N One pick   P Resume   Space Skip ahead to 67
- **U** pauses and opens the trade for the pick in the bug at that moment. **N** makes exactly one pick. **P** pauses or resumes. Esc also pauses. With no targets marked, the list shows the five best ratings left.
- **Skip ahead names where it stops:** his pick, or five picks before it if a target is still here. *What gets worse:* that is one more press on some rounds, and a target can still go before the stop.
- At Skip speed or with reduced motion, the screen opens paused after each of his picks, so everyone gets the same chances.

> **TRADE UP FOR PICK 47** with the Comets
> You give: pick 72 (Rd 3), pick 104 (Rd 4)
> You get: pick 47 (Rd 2)
> Worth to you: -2. Comets: Not asked.
> Tab Your list, their list   Left Right Unit   P Propose   Esc Back
- M6's Trade screen with the partner and the first asset fixed. Unit opens on Picks, with his next pick already in.
- The answer is M6's one reason in words. Yes: "The Comets say yes. You're on the clock at pick 47."

There is no recap. The draft ends in the second season's Get to 53.

## States
| State | What shows |
|---|---|
| Closed mid-draft | Opens paused at the same pick, same offers |
| No picks left, or all traded | "You have no picks left." Picks in, with Trade up still on. Space goes to the end |
| A trade up would break a cap | M6's cap reason, naming which team |
| Trades off, or B not built | The second season's room and keys, with Compare teams on C |
| Facts off | No combine or college |
| Save fails | "Couldn't save this pick. The last saved point is pick 39." The draft pauses |

## Access and phone
- Keyboard and touch each do everything. Touch targets are 44 px. Letters are also buttons.
- Where the detail pane is hidden, Enter or a tap opens the prospect card, and Draft is a button on it. So a tap never drafts anyone.
- An offer at 375 px: "Otters. Down 12 to pick 52" then "Also pick 180. Worth -2".
- 200% text: card and offers scroll with the actions pinned. Nothing is cut.
- Stops and pauses are announced. Single picks aren't, unless a target goes. Focus goes to Trade up at a stop.

## Build slices
| Slice | Screens |
|---|---|
| A | Combine and college on the pane and card |
| B | Offers, Trade up, One pick, Skip ahead's stop, Compare teams moves |

## Acceptance criteria
- **DS1.** No screen exceeds seven choices or five decisions. The fantasy draft's screens and keys are unchanged.
- **DS2.** Each combine and college rank matches a recount of the class. A skipped drill never counts as last. Every college line shows its level before its first number.
- **DS3.** Skip ahead always stops at the pick it named.
- **DS4.** The pick he trades up for has not been made when he presses U. After a yes he is on the clock there.
- **DS5.** Offers are the same after closing, reopening and reloading.
- **DS6.** Every state fits 375 and 1280 px, with nothing cut at 200% text, in grayscale.
- **DS7.** Keyboard alone and touch alone each complete a draft, a trade down and a trade up. With reduced motion, the same stops are reached.
- **DS8.** Playtest: after two drafts Joseph can name one trade he made or turned down, and why. If he never opened Offers or Trade up, B failed.

## Settled by Joseph, 2026-12-25
| # | Question | Answer | Weak side |
|---|---|---|---|
| 1 | Move Compare teams to the draft menu? | Yes | Two presses, and C differs between the two drafts |
| 2 | Stop Skip ahead five picks early for a player you marked? | Yes | One more press on some rounds |
