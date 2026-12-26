# M5b: Second season (design)

Approved by Joseph, 2026-12-25, with the recommended answers (docs/DECISIONS.md, Second season). Nothing here is built. Systems half, which owns every rule and number: m5b-second-season-systems.md. Evidence: docs/research/2026-12-25-second-season-rules-and-data.md. Assumes PR 53 (Your guy), M5 rosters, and M6 A and B are built. Names and figures in the samples are made up.

Settled by Joseph, 2026-12-25 (relayed): as many seasons as he likes, and a list of past champions and yearly records, kept forever.

## Result
- The off-season has two steps: rookie draft, then get to 53. Two short pages come first: Season review and What changed. Both open with his player.
- **Skip to week 1** does all of it. Three presses from the champion screen to the week 1 hub.
- Past champions and his yearly records are a fifth League tab, **Past**. The hub stays at seven.
- Three new pages, one new sheet and one new tab. The rookie draft reuses the draft room.

## User and problem
**User:** Joseph, with one finished season. He wants shorter games and a player he cares about.
**Problem:** the game stops at the champion, so his player's story stops too. The risk in fixing it is a long, dull gap between the title game and the next kickoff.

**Untested assumption that matters most:** he'll start another season to see what happens to his player.
**Test, at the end of S4, before screens:** print Season review and What changed as text from a finished franchise of his. Ask what he'd do next. It passes if he names his player, or something he wants for his player, before anything else. If he talks only about the team, What changed leads with the team. In S6, time one off-season by hand and record what he skips.

## Choice and decision count
House counting (M4): Esc counts, a list counts once, a control that sets one value counts once.

| Screen | Choices | Decisions |
|---|---|---|
| Hub, season complete | Off-season, Sim (off), Roster, League, Front office, Your guy, Esc (7) | 0 |
| Season review (new) | Start the off-season, Skip to week 1, Esc (3) | 2 |
| What changed (new) | Rookie draft, Roster, Esc (3) | 0 |
| Hub, off-season | Open step, Skip steps, Roster, League, Front office, Your guy, Esc (7) | 0 |
| Skip steps (new sheet) | Skip this step, Skip to week 1, Esc (3) | 2 |
| Rookie draft | Board, Target, Auto-pick, Position, Sort, Compare teams, Esc (7) | 3 |
| Get to 53 (new) | List, Mark, Fill it for me, Cut marked, Esc (5) | 3 |
| League | Tabs, View, list, Week, Esc (5) | 0 |
| Roster, card, Your guy | As M5, M6 and PR 53 | No change |

## Flow
Champion, hub, **Season review**, **What changed**, rookie draft, **Get to 53**, pick your guy if he has none, week 1 hub.

- Each page leads straight to the next, so he never has to pass through the hub. Esc goes to the off-season hub from any of them.
- By hand: about 5 minutes (estimate, untested). Seven picks are most of it.
- Skipping: Continue on the champion screen, row 1 on the hub, Skip to week 1. Naming a new player isn't counted.

## Screens
### 1. Season review, before anything is cleared
The complete hub's row 1 reads "Off-season. Season 2 is next." and opens this. It replaces "More seasons come with a later update."

> **SEASON 1 IS OVER**
> **D. OKAFOR**, WR. 71 catches, 980 yds, 6 star plays. You trained him 8 points.
> Herons 11-6. Lost in the second round. The Comets won the Clipboard Cup.
> **Starting the off-season clears Season 1's** box scores, charts, trades, other old rosters and other players' game stats.
> **You keep** the standings, scores, bracket and Okafor's line. The champion and your record stay for good.
> Want a last look? Esc, then League.
> 1 Start the off-season
> 2 Skip to week 1. Auto-draft 7 rookies and fill your roster.
> Esc Look around first

- Read order: his player, his team, what he's about to lose. The loss sits directly above the button that causes it.
- This page is the only confirm for clearing a season, for both rows. Skip steps and Cut marked ask once on their own sheets. A held key does nothing here, so holding Enter on the champion screen can't clear a season.
- It shows every year, because every year clears one.

### 2. What changed
> **SEASON 2**
> **D. OKAFOR**, WR, now 25
> **Speed 90, was 89. Star plays are on.** Hands 83, was 82.
> Up: T. Reyes, CB 86, was 82. B. Cole, S 73, was 70. M. Hale, OL 78, was 76.
> Down: D. Ruiz, QB 85, was 88, now 35. T. Nash, RB 71, was 74, now 29.
> Retired: R. Pell, WR, 34.
> Last season: D. Ruiz, QB, retires after this one.
> 1 Rookie draft. You pick 25th.
> 2 Roster. Everyone's age and change.
> Esc Off-season hub

- At most three names a line, biggest overall change first. After that, "and 4 more". A line with nobody isn't drawn.
- It isn't a counted step, because he decides nothing. "Last season" sits just above the draft, where he can act on it.
- Age is the only reason ever given for a change, and only as a fact beside it. No "worked hard" or "lost a step".

### 3. Off-season hub
M6's frame. The next-game band is replaced by the step:

> **OFF-SEASON, SEASON 2** Step 1 of 2: Rookie draft. Then get to 53.
> 1 Rookie draft. You pick 25th of 32.
> 2 Skip steps
> 3 Roster. 50 players.
> 4 League
> 5 Front office. Opens after the rookie draft.
> 6 Your guy: Okafor, 25. Training starts in week 1.

- M6's "Finish step" becomes **Skip steps** ("Skip ahead" is M7's name for something inside the draft room). An eighth row wouldn't fit, and M6's row already opened a sheet that asks once. The sheet now offers both:
> **SKIP STEPS?**
> 1 Skip the rookie draft. Your 7 picks are made for you.
> 2 Skip to week 1. Your picks and cuts are made for you.
> Esc Back
- M6 later adds re-sign and free agency in front, making four steps.

### 4. Rookie draft, in the draft room
Same room, keys and beats as F5. What differs:

- **Bug:** "RD 1, PICK 25 of 224".
- **First digest line:** "You pick 25th. You lost in the second round." For a team that missed the playoffs: "You pick 7th. Worst records pick first."
- **Age column** after OVR. It is one more Sort value, youngest first. The last rating column makes room.
- **Use column** says where he'd stand today, "4th of 7", in place of Starter, Depth and Extra. With a full roster every rookie would read "Extra", and F5 would ask twice on each pick. Enter drafts at once.
- **One help line,** because most rookies won't start: "Young players usually improve. Older ones slow down." The pane never estimates how good he'll get.
- **Tracker:** his roster by position, with "Last season" beside a man who is leaving.
- **Auto-pick's reasons:** "your target", "he'd start now", or "best left, counting age".
- **Draft menu, row 2:** "Auto-draft the rest. Your 5 picks left are made for you."
- No recap. After pick 224: "The other teams are cutting to 53...", then Get to 53, rookies tagged.

### 5. Get to 53
M6's Cut to 53 list, without money:

> **57 PLAYERS. CUT 4.** Marked 2.
> Mark, Name, Pos, Age, OVR, Change, On your team
> [ ] K. Dunn, OL, 30, 58, -3, 9th of 10
> [x] A. Reed, WR, 22, 61, Rookie, 6th of 7
> The other teams have cut to 53. Free agents has 41 new players.

- Lowest overall first. Space marks. F marks what the fill rule would cut. S opens one sheet with the names: "Cut these 4? You can't sign them back this season."
- F, Skip steps and Skip to week 1 **never cut his player**. If he marks him, the sheet adds PR 53's line: "Okafor is your guy. If you cut him, you'll pick another."
- A short position is a line at the top of the list: "You need 1 more K." Enter opens Free agents at K.
- Over a position's maximum reads "11 LB, and 9 is the most. Cut 2."
- When nothing blocks week 1, S reads **Start Season 2** and the title reads "53 PLAYERS. READY."

### 6. Week 1
The normal hub, with "Season 2, week 1 of 18". Until his first game is final, two lines replace "Last week":

> Last season: 11-6, lost in the second round.
> Okafor is 25. 10 trainings this season.

After a skip there is one more: "7 rookies joined, 4 were cut, R. Pell retired. Roster has the rest." If his player changed, his line gives that first: "Okafor is 25. Speed 90, was 89."

### 7. Ages on rosters and cards
- **Roster:** Age after Name. In the off-season **Change** takes the Snaps column: "+2", "-3", "0" or "Rookie". In week 1 both show, and phones keep Snaps.
- **Card:** "25 years old". Each changed rating reads "Speed 90, was 89" all season.
- **Last season** follows the name on Roster, Trade, Free agents and Get to 53. The card says "Retires after this season." A trade offer or signing repeats it before he commits.
- **Fantasy draft, new franchises:** the same Age column, sort and help line, and "Last season" after the name of anyone retiring after season 1.

### 8. Your guy, over the years
| Moment | What he reads |
|---|---|
| Got better | "Speed 90, was 89. Star plays are on." |
| Slipped | "Speed 88, was 90. Star plays are off. 2 trainings to go." The countdown is back, which gives an older player something to chase |
| Too far for one season | "12 TRAININGS TO GO. 10 left this season." Under it: "Trained points stay. Age can still move him." Replaces "Can't reach 90 this season", which was right only when there was no next one |
| Last season | Hub row 6: "Your guy: Okafor. Last season. 2 trainings to go." His screen: "He retires after this season." |
| Retired | What changed opens with it. Below |
| Can get hurt | Once, on his screen: "He can get hurt now that there's a next season." M5's hurt states apply from here. "He can't get hurt" goes |

> **D. OKAFOR RETIRED**
> 4 seasons, 212 catches, 2,940 yds, 31 star plays. You trained him 24 points. Thanks, Okafor.
> You'll pick your next guy once your roster is set. He could be a rookie.

- **Pick your guy** opens once, after Start Season 2, if he has nobody. Asking earlier would offer men he's about to cut. After Skip to week 1 it doesn't open. Row 6 reads "Okafor retired. Pick your guy."
- Pick your guy shows ages. A man in his last season is suggested only when nobody else fits.

### 9. Past, the fifth League tab
> **LEAGUE** Standings, Schedule, Bracket, Teams, **Past**
> Season, Champion, Your record, How it ended
> 3, Loons, 9-8, Missed the playoffs
> 2, **Herons You, 13-4, Won the Clipboard Cup**
> 1, Comets, 11-6, Lost in the second round

- **Why here:** League already answers "what happened". The tab strip and View count once each, so League stays at five choices. From the hub it's row 4, then the tab.
- Newest first, every season, forever. A season joins when its title game ends, so he can see it before starting the off-season.
- **Enter** opens that season: the same League screen, titled "LEAGUE, SEASON 1", with Standings, Schedule and Bracket. Above the tabs: "Your guy: Okafor, 71 catches, 980 yds, 6 star plays." Teams is off: "other old rosters aren't kept". Enter on a game says "Box scores are cleared after each season." Esc returns to Past.
- That detail lasts 30 seasons. Older rows stay, and Enter says "Only the champion and your record are kept from Season 2."
- **V** switches the list from Seasons to **Your players**: name, position, seasons, totals, star plays, points you trained. Totals read "since Season 2", the season you first picked him. Kept forever.
- "How it ended" is decision 1. Without it the table has three columns and nothing else changes.

### 10. An old franchise catching up
It finishes its season exactly as it started. Then Season review adds a block above the rows, listing only what that franchise lacks:

> **New from Season 2:** players age and retire. Backups play. Players get hurt. You can sign and cut. You can train one player.

- What changed adds "Every player now has an age. Nobody on a roster retires this year."
- If he has no player yet, both pages open with the team, and What changed says "You'll pick a player to train once your roster is set."

## States
| State | What shows |
|---|---|
| Working | "Starting Season 2..." or "Skipping to week 1..." in the page's place. Keys ignored. No bar, since the sim answers once |
| Save fails at the start | "Couldn't save. Season 1 is still here and nothing was cleared." Stays on Season review |
| Save fails later | "Couldn't save this pick" (F5), or "Couldn't save. Nobody was cut." The old state shows |
| Skip fails partway | Opens the hub at the last saved step: "Couldn't finish. You're at Get to 53." |
| Closed mid-step | Continue opens the hub at that step. The draft reopens at his pick. Closed before his first pick, it opens What changed again. Marks not yet cut are lost |
| Week 1 blocked | S is off with the reason: "cut 4 first", "you need 1 more K", or "cut 2 LB" |
| Fill can't finish | "No kicker is free. Trade for one, or cut and try again." The supply rule should prevent this. Log it |
| Nobody retires, rises or falls | That line isn't drawn. If all are empty: "Your team is a year older. No ratings changed." |
| Nobody fits Pick your guy | PR 53's "Nobody can reach 90 this season" with his five closest. Younger first among equals |
| His player was cut or traded in the off-season | Row 6: "Okafor was traded. Pick your guy." |
| Roster below 53 after the draft | "50 players. You can sign 3." Not blocked if every position has enough |
| Trades, signings or training too early | Off: "opens after the rookie draft", "training starts in week 1" |
| Past, before any season ends | "No finished seasons yet." |
| Seasons switch off | Today's "season is complete" hub. No Age, no Past tab |

## Access and phone
- At 375 px each page is one column, his player first, rows pinned at the bottom, 44 px targets.
- **Phone columns.** Roster: Depth, Name, OVR, then Change in the off-season or Snaps in season. Age is on the card. Rookie board: Name, Age, OVR, Use. Get to 53: Mark, Name, OVR, Change. Past: Season, Champion, Your record, then How it ended. If they overflow, each row takes two lines and every column comes back (existing rule).
- **League's tabs on a phone:** five won't fit on one line. The strip shows the selected tab between two 44 px arrows, "2 of 5" for screen readers. It's still one control. New form, so art-director reviews it.
- At 200% text everything wraps and nothing is cut. Pages scroll above the rows.
- Up and down are words and numbers, never a color or arrow alone. "Last season", "Rookie", "Marked" and "You" are words.
- Screen readers hear "Speed 90, was 89. Star plays are on." and "57 players. Cut 4. 2 marked."
- Focus starts on row 1, and returns to the same player when a card closes.
- No new color, icon or motion. Reduced motion changes only the draft's existing beat.

## Rejected
- **Past seasons on the hub, or its own screen:** the hub is full, and League already draws the tables.
- **What changed as a numbered step:** nothing to finish, and M6 already counts four steps.
- **A page for each retirement, or a ceremony:** slower, and M8 has the Hall of Fame.
- **Hinting at a rookie's future ratings:** nothing in the game does, M7 included.
- **A rookie draft recap:** Get to 53 shows the same seven men with something to do.

## Needed from the sim
1. Each player's age, his last off-season change per rating, and his retirement notice.
2. Movers, retirements and notices for his team, sorted by overall change. His player's star plays turning on or off.
3. Start, skip step and skip to week 1 as commands. Each saves fully or changes nothing.
4. His draft place and the reason for it. Where a rookie would stand on his roster. Auto-pick's reason.
5. What blocks week 1. What the fill rule would cut, **never his player**.
6. Per finished season: champion, his record, how it ended. Up to 30 seasons of detail. Career lines for each player he named.
7. Which systems an old franchise gains.
8. Season 1's retirement notices before the fantasy draft, so the board can show them. The systems spec makes them at creation.

## Build slices
| Slice | Screens |
|---|---|
| S1 to S3 | None. Data for Past and Season review, then headless text of What changed, the board and the cut list |
| S4 Your guy, old franchises | None. Text for sections 8 and 10. The paper test |
| S5a | Off-season hub, Season review, What changed, Skip steps, week 1 lines |
| S5b | Rookie draft changes, Get to 53 |
| S5c | Ages, Change, Last season tags, your guy's states |
| S5d | Past tab and old seasons |
| S6 Gate | None. Playtest |

## Acceptance criteria
- **SS1.** No screen exceeds seven choices or five decisions, with M5, PR 53 and M6 A and B in.
- **SS2.** From the champion screen, three presses reach the week 1 hub, with a legal roster. A new player isn't counted.
- **SS3.** When he has a player, Season review and What changed name him before anyone else.
- **SS4.** Nothing is cleared before a press on Season review. The page lists every kind of thing cleared, and nothing that stays.
- **SS5.** Every age, change, draft place and count equals the state it describes.
- **SS6.** Fill, auto and skip never cut his player.
- **SS7.** Closing at any point and pressing Continue reopens the same step with every saved pick and cut.
- **SS8.** Week 1 can't start over 53, short at a position or over its maximum, and the screen names what's missing.
- **SS9.** A retiring player shows "Last season" from the start of that season wherever he can be drafted, kept, traded or signed.
- **SS10.** Past shows every finished season's champion and his record after 1, 30, 31 and 60 seasons. Detail opens for the last 30 only.
- **SS11.** No copy gives a reason for a rating change except age, or estimates a future rating.
- **SS12.** An old franchise shows none of this until its season ends, then lists exactly what it gains.
- **SS13.** Every state fits 375 and 1280 px, with nothing cut at 200% text, in grayscale.
- **SS14.** Keyboard alone and touch alone each complete an off-season by hand and by skipping.
- **SS15.** Playtest: by hand takes Joseph 5 minutes or less. A week into Season 2 he can say how his player changed. He starts Season 3 without being asked. If he skips the draft both times, cut it to three rounds by hand and auto-pick the rest.

## Decisions for Joseph
| # | Question | Recommend | Weak side |
|---|---|---|---|
| 1 | Add "How it ended" beside your record in Past? | Yes. 11-6 reads differently with a title | You didn't ask for it. One more column and a little more saved per season |
| 2 | Put past champions in League, as a fifth tab? | Yes | Two presses from the hub, and tabs need a new form on phones |
| 3 | Let one press skip the whole off-season? | Yes. You wanted it short | You can lose a player you liked, though never your guy |
| 4 | One line of goodbye when your guy retires? | Yes | Four seasons with him may deserve more. M8 can add it |
| 5 | Show ages in the first draft? | Yes | The other teams ignore age there, so taking the younger of two equals is a free edge |
| 6 | Show rookies' ratings now, with no hint of later ones? | Yes. Settled again for M7 on 2026-12-25: ratings stay public (PR 60) | The board is easy to read, so picks are less of a gamble |
