# M4: Season stats screens (S3)

Status: DRAFT for Joseph, 2026-12-26 (designer). Screen half of docs/specs/m4-season-stats.md, whose S3 Joseph approved on 2026-12-25. That spec owns the numbers, the definitions and the save. This one settles copy, layout, keys and states. Reviewed by art-director, 2026-12-26: ACCEPT with three changes, written in below (Art-director review).

Read against `m2/playable` at `ace082f` (M5 and Your guy in), the engine side at `fab6e0f` (`local/m4-stats`), PR 76 (desktop redesign, not approved) and PR 78 (M6 A screens, spec only). Player names and numbers in the layouts are samples.

**[S3]** marks what the approved spec already fixes. Anything past it is only in "Needs Joseph's OK". Nothing outside that section depends on it.

## Problem and user

**User:** Joseph, running one team. No personas exist (docs/research/personas/ is missing), so this uses the franchise screens' working assumption: keyboard first on a laptop, and an Android phone.

**Problem:** the game now counts every player's season and shows none of it. Two questions have no answer on screen: who leads the league, and how is my guy doing?

**Assumption that carries the design:** they look for the league's leaders in League and their own players in Roster, without being told. Cheap to test: S3.7's playtest, no hints. If they open Roster for the leaders or miss V, change the words on the hub row and the key first, not the screens.

## Decisions

1. **Two places, no new screen.** Leaders is a League tab. A team's stats are a second view of Roster. The player card gets one line. **[S3]** Why: League already answers "what happened around the league" and Roster "who is on this team". A Stats row on the hub is impossible anyway: it is at seven.
2. **On Leaders, the ranked number comes right after the name and team.** It is the first number in each list, whatever the list. Why: the lists share a table, so the number you came for must always be in the same place. Weak side: Yds moves between the yards list and the touchdowns list.
3. **Each list has its own heading row with its own column names.** Why: the first number changes from list to list, so one heading at the top of the table would be wrong for all but one.
4. **On Roster, stats are words, not columns.** **[S3]** Why: a quarterback, a guard and a kicker share no column. A grid would be mostly empty.
5. **Roster's V key names where it goes:** "Season stats", then "Ratings". League keeps "View", because it cycles through more than two. Why: with two views, the name is the clearest hint that stats exist.
6. **M and A keep working in the stats view.** Why: a second back with better numbers than the first is exactly when they'd reorder. A key that disappears on V would be a trap.
7. **No number is worked out on screen.** **[S3]** Turning a number into text (3420 to "3,420", 44.93 to "44.9") is allowed. Adding, averaging, ranking and rating are not.

## Choices and decisions

House counting: Esc counts, a list counts once, a tab strip counts once.

| Screen | Choices | Decisions |
| --- | --- | --- |
| League, Leaders | Tab, View, list, Esc: **4** | 0 |
| Roster, your team | Unit, Season stats or Ratings, list, Move up, Automatic, Esc: **6** | 2, unchanged |
| Roster, another team | Unit, Season stats or Ratings, list, Esc: **4** | 0 |
| Pick your guy's full roster, and any roster during the draft | Unchanged. V is not drawn | Unchanged |
| Player card | Previous, Next, Move up, Automatic, Esc: **5**, unchanged. 6 with PR 78's Cut | 2, unchanged. 3 with Cut |
| Hub | **7**, unchanged | 2, unchanged |

S3 says Roster has 4 choices. It was written before Move up and Automatic merged. Your own roster is now 6, still under the cap, with one place left.

## Leaders (League, key 5)

Question: "who leads the league, and is any of them mine?"

**Reads first:** the first list's name, then its top row: name, team, number. Then your own rows, which carry the "You" tag. Other columns come last because they explain the number.

```
LEAGUE
Standings  Schedule  Bracket  Teams  [Leaders]
View: Passing                                                   Regular season
+----------------------------------------------------------------------------+
|     Passing yards     Pos  Team               Yds  C/A      TD  INT  Sk  Rating
| 1   M. Alvarez        QB   [sw] Herons You  1,502  130/198  11    4   9    97.1
| 2   D. Pruitt         QB   [sw] Comets      1,455  ...
| ...
|     Touchdowns        Pos  Team                TD  C/A     Yds  INT  Sk  Rating
| 1   D. Pruitt         QB   [sw] Comets         13  ...
| 1   R. Dane           QB   [sw] Loons          13  ...
| 3   ...
|     3 more tied at 9
|     Passer rating     Pos  Team            Rating  C/A     Yds   TD  INT  Sk
| ...
+----------------------------------------------------------------------------+
1 to 5 Tab   V View   Enter Roster   Esc Back
```

### Views and columns

V steps through the five views in this order and wraps. **[S3]** Column names are the ones the game's box score already uses.

| View | Lists, top to bottom | Columns, after the ranked one |
| --- | --- | --- |
| Passing | Passing yards, Touchdowns, Passer rating | C/A, Yds, TD, INT, Sk, Rating |
| Rushing | Rushing yards, Touchdowns | Att, Yds, TD, Long |
| Receiving | Catches, Receiving yards, Touchdowns | Tgt, Rec, Yds, TD, Long |
| Defense | Tackles, Sacks, Interceptions | Tkl, Sk, INT, FF, FR |
| Kicking | Field goals made | Att, Long, XP. The ranked column reads "Made" |

- The ranked column is left out of the rest, so no number shows twice.
- Under "Passer rating", one line in `type.small` `chalkSoft`: "Needs enough attempts for his team's games." The worker doesn't send the exact minimum, so the screen doesn't state one.
- Names are first initial and last name, as in Roster. Teams are nicknames with the team's own swatch, as in Standings. A traded player shows the team he is on now. **[S3]**
- Thousands take a comma. Rating shows one decimal. A missing Long shows "-".

### Rows

- Dense table, existing rules: 32 px rows with a mouse, 44 px by touch, one gold cursor.
- The ranked number and its heading are weight 600. Your team's rows are weight 600 throughout with the "You" tag, as in Standings.
- **Ties:** equal ranks repeat and the next skips: 1, 1, 3. **[S3]** If more players tie with the fifth row, one line under the list: "3 more tied at 7". It isn't a row the cursor stops on.
- The cursor runs through all the view's lists as one list, at most 15 stops. Headings and tie lines are skipped.
- A player can be in two lists. Each row is its own stop.

### Enter

Opens the leader's team in Roster: stats view, his unit, the cursor on him. **[S3]** Esc comes back to the same tab, view and row, at the same scroll. League opens as it does today (Standings, or Bracket in the playoffs), and Leaders opens on Passing.

## Roster, season stats (key V)

Question: "what has everyone on this team done?"

**Reads first:** the highlighted name, then his line. The header above (team, average, units) doesn't change.

```
COBALT BAY HERONS                                   78.4  Team average, 6th of 32
[Offense 80.1, 4th]  Defense 76.0, 11th   Special teams 71.0, 20th
Season stats. Regular season.
+----------------------------------------------------------------------------+
| Pos  Depth             Name                   Starts  Stats                 |
| QB   1st               M. Alvarez                  5  130 of 198, 1,502 yds, 11 TD, 4 INT
| RB   1st   Your order  T. Nash                     4  71 carries, 330 yds, 3 TD. 9 catches, 61 yds
| RB   Out 3 games       A. Cole                     1  12 carries, 40 yds
| WR   1st               D. Okafor   Your guy        5  31 catches, 402 yds, 3 TD
| OL   1st               B. Hale                     5  -
+----------------------------------------------------------------------------+
RB: your order. A goes back to automatic.
1 Unit   V Ratings   Enter Player card   M Move up   A Automatic   Esc Back
```

- Opens on Ratings, except from Leaders. V keeps the cursor on the same man. Changing unit keeps the view.
- Depth, "Your order", "Your guy", hurt wording and the status line are exactly today's. In a franchise from before M5, Depth keeps its older words.
- The coverage line takes the place of the "Snaps: about how much he'll play." line, which has no column to explain here. In Ratings, nothing changes but the new key.
- A player the reply leaves out has 0 starts and "-".

### His line in words

His position's group first, then any other group he has a stat in, in the order passing, rushing, receiving, defense, kicking, punting. Each group ends with a period when another follows. Same words as Your guy's line where that has them, so the two can't read as different stats.

| Group | Words |
| --- | --- |
| Passing | "130 of 198, 1,502 yds, 11 TD, 4 INT" |
| Rushing | "71 carries, 330 yds, 3 TD" |
| Receiving | "31 catches, 402 yds, 3 TD" |
| Defense | "41 tackles, 3 sacks, 1 interception, 1 forced fumble, 2 recoveries" |
| Kicking | "field goals 9 of 11, extra points 14 of 14" |
| Punting | "22 punts, 44.9 average" |

- The first two parts of a group always show, even at 0 ("0 catches, 0 yds" is true for a man thrown to three times). For defense only tackles always shows. Later parts at 0 are left out.
- One of anything is singular: "1 carry", "1 sack", "1 yd", and "-1 yd".
- Every defender uses the same words. Your guy's line leaves out a linebacker's sacks. This one can't, because he may lead the league in them.
- No stat at all: "-", read aloud as "no stats". **[S3]** for linemen.

## Player card

A "This season" row ("Since week 6" when `from` is set) in the card's stat table, with what it covers and his starts under it (changed 2026-12-27; m2-player-cards.md has its columns and words): **[S3]**

> This season: CMP 130, ATT 198, YDS 1,502, TD 11, INT 4, SCK 9
> Regular season. 5 starts.

The same numbers as his Roster row, read from the same reply. A man with no stat reads "No stats yet", with his starts under it; no starts, no count. It isn't drawn during the draft. Every card opened from a franchise roster has it, yours or another team's, whichever view was open.

## Your guy

His line on the hub and above the Roster table counts playoffs, and only games for your team. Roster's stats view does neither. **[S3, S3.6]** It becomes:

> Okafor for your team, playoffs included: 5 games, 31 catches, 402 yds. Star plays: 0.

With early games missing: "Since week 6, Okafor for your team, playoffs included: ...". The words are the same all season and everywhere this season line shows. Why always, when the totals match until the playoffs: words that appear in week 19 look like the number changed. Weak side: one more line of wrapped text on a phone's hub. His one-game line in Week results doesn't change.

## Hub

The League row's note becomes "Standings, schedule, leaders". **[S3]** Nothing else.

## States

Check them in this order. `kept: false` must come before `from`, because a season that started too late can send both.

| State | How the screen knows | Leaders | Roster stats | Card |
| --- | --- | --- | --- | --- |
| Loading | No reply yet | "Working..." in the sheet. The last tab's content never lingers | Table with Pos, Depth and Name, and "Working..." on the coverage line | "Working..." in the row |
| No stats this season | `kept` false | "This season started before stats were kept." | Same sentence on the coverage line | Same sentence |
| Before week 1, or this team hasn't played | No rows in any list, or `players` empty; `from` null | "No games played yet." | Same sentence on the coverage line | Same sentence |
| Older franchise, nothing counted yet | As above, `from` set | "Stats start with week 6. Nothing counted yet." | Same | Same |
| Older franchise, counting | `from` set | Label reads "Since week 6" | "Season stats. Since week 6." | Row "Since week 6"; "Since week 6. 3 starts." under it |
| Whole season | `from` null | "Regular season" | "Season stats. Regular season." | "Regular season. 3 starts." |
| Playoffs, or season complete | `phase` | The label adds ". Playoff games aren't counted." | Same | Unchanged: no room for a rule on every card |
| One list is empty, others aren't | That list has no rows | "Nobody has one yet." Under Passer rating: "Nobody qualifies yet." | n/a | n/a |
| Error | The worker refuses | Today's sim error screen, as for every League request. The save is untouched | Same | n/a |

In the first four states:

- Leaders draws no headings and no rows. V is not drawn, as on Bracket. Enter is off: "no leaders yet".
- Roster draws no Starts and no Stats column, so no row shows a zero that means nothing. The names stay, so the cursor, the card, M and A still work.

Other cases:

| Case | What happens |
| --- | --- |
| Bye week | Nothing special. A team on its bye keeps its totals. The worker's rating minimum already goes by each team's own games. A team whose bye came before its first counted game reads "No games played yet.", or "Stats start with week N. Nothing counted yet." in a franchise whose stats start at week N, while Leaders is already full |
| Week partly played | Totals include the games that are final. No note: Standings has the same gap and says nothing |
| Your game is in progress | It adds nothing until it is final. **[S3]** No note |
| A tied game | Counts like any other |
| Traded player | One total for all his teams, under the team he is on now. **[S3]** He can have more starts than his new team has games, and that is right |
| Player who is out | His totals stay. Depth says "Out 3 games" |
| Negative yards | "-3 yds". Nobody at zero or below is listed on Leaders **[S3]** |
| New results while the screen is open | The worker is asked again when League refreshes today. The cursor stays on the same player in the same list, or goes to the first row if he has left it |
| Roster changes (a trade, M, A) | Stats are matched by player id, so a new order never puts a line on the wrong man |

**Long names.** The longest names the data can make are "M. Kettleborough" and "Badgerhounds". Neither is ever cut or given an ellipsis. In a one-line row they don't wrap. If the row then doesn't fit, the table takes its two-line form. The full first name is on the card.

## Layout

No new color, size, radius, shadow, icon or motion. Existing parts only: dashboard frame, tab strip, dense table, `board-head` line, legend. Nothing animates, so reduced motion changes nothing.

Widths below were measured in Chrome with the game's own font on a throwaway page, not in the app: 13 px tabs, 15 px cells, table padding included.

### Desktop

- The Passing table with the longest name, longest team and the "You" tag is 707 px. An 800 px window gives it 720, so it fits on one line. At 150% it needs 948 and at 200% 1,189, both inside a 1280 px window.
- **Leaders never drops a column.** One line a row, or two. Why: a dropped Long, Sk or Rating isn't shown anywhere else, and S3.4 allows no lost fact. Trade's table already works this way.
- **Roster stats:** the Stats words wrap inside their column. If that column would get narrower than 16em, every row takes the two-line form.
- The page may scroll and the legend stays in sight, as League does today. At 1280x720 the first two lists show without scrolling.

### Phone

Leaders, upright:

```
Standings Schedule Bracket Teams [Leaders]
View: Passing          Regular season
Passing yards
1  M. Alvarez                   1,502
   QB  [sw] Herons You  C/A 130/198
   TD 11  INT 4  Sk 9  Rating 97.1
2  D. Pruitt                    1,455
   ...
```

- **Two-line form:** first line rank, name and the ranked number at the right edge. Then position, team and the other columns as "label value" pairs, wrapping as needed. The heading row shows only the list's name.
- Roster's two-line form: position, his name and tags; then depth and "Starts 5"; then his words on their own line. Position leads the name as in Ratings, so V never moves a name. Upright phones always use it: even a short receiver's row is 439 px on one line, and a 390 px phone has 358.
- At 200% text on a phone every row takes the two-line form (existing rule).
- **Tab strip:** DESIGN.md's phone rule: 44 px tabs, 6 px apart, the fewest lines that fit, as even as they can be. Measured in the app with a fifth tab at 100% text: one line at 360 px and up, two at 320, as 3 and 2 ("Leaders" never alone on a line). At 200% two lines at 390 and three at 320. Never sideways, never a hidden tab. S3 allows two lines at 320. **[S3]**
- Sideways: the same tables in the existing centered column, one or two lines by the same fit rule. Roster's keys follow the list, as today.
- From 150% text the legend follows the list instead of covering it, on Leaders as on Roster.

### Text at 200%

Everything wraps and nothing is cut. If a name and its number don't fit on one line, the number goes under the name, still before the other pairs.

## Keys, touch, focus

| Input | Leaders | Roster |
| --- | --- | --- |
| 1 to 5 | Tab. The legend reads "1 to 5" on every tab | 1 steps the unit, as today |
| Left, Right | Tab, wrapping. Schedule's By week and the bracket keep their own use | Unit, as today |
| V | Next view | Season stats or Ratings |
| Up, Down, Page Up, Page Down, Home, End | The list | The list |
| Enter | His team's roster | Player card |
| M, A | n/a | As today |
| Esc | Hub | Back where you came from |

- **Touch:** tap a tab. Tap the View button in the legend for the next view. On Leaders the first tap on a row highlights it and a second opens it, as League works today. On Roster one tap opens the card, as today. Every target is at least 44 px on a touch phone, both lines of tabs included.
- **Focus order:** tab strip, table (one stop, arrows inside), legend buttons in the order drawn. After V focus stays where it was. After Esc from Roster it is on the table, on the same leader. Focus never lands on the page body.
- **Announced politely:** the tab ("Leaders. Passing."), the view ("Rushing."), and on Roster "Season stats, regular season." or "Ratings.", with "since week 6" when that applies.
- **A Leaders row's name** says everything in full: "1st in passing yards. M. Alvarez, quarterback, Herons, your team. 1,502. 130 of 198, 11 touchdowns, 4 interceptions, sacked 9 times, rating 97.1." The two-line form reads the same.
- **A Roster row's name:** "M. Alvarez, quarterback, 1st, 5 starts, 130 of 198, 1,502 yards, 11 touchdowns, 4 interceptions."
- Rank, your team and the cursor are each a number, a word or a bar as well as a color, so the screens pass the grayscale check.

## What it needs from the worker

`leaders` and `teamStats` as built. No new message, field or save change.

- Ask for `leaders` when League opens and whenever League refreshes.
- Ask for `teamStats` whenever Roster asks for `teamSummary`, so V and the card don't wait. Drop a reply for a team no longer on screen.

## For the engineer

- **Table fit (updated after PR 80):** both new tables get a rule in `FRANCHISE_TABLES` (denseTable.ts) with no `drop`. `fitPhoneTables` (app.ts) stops when the layout isn't a phone's, and the two-line styles sit under `html.layout-stacked`. Both new tables need the fit and the styles on desktop too.
- `fitFranchiseTable` takes its "label value" words from the last heading row in a `thead`. Leaders needs the nearest heading row above each line.
- Phone tab strips already wrap (`html.layout-stacked .main-menu .tabs`). What is missing is the even lines.
- `PageDown` at 10 lines skips a whole list here. Leave it: it matches every other table.
- Franchise rosters open from Pregame too, both teams. Stats work there with no extra rule.

**DESIGN.md:** the tab strip rule now lets every phone strip wrap, in even lines (accepted 2026-12-26).

**PR 76:** no clash found. It gives League and Roster new colors, corners and heading type only, no layout change (its GD45a), and may wrap the legend. This spec adds no literal style and no new frame. Whichever merges second rechecks both screens at 800x536 and 1280x720.

**PR 78 (M6 A):** Cut goes on the player card, not on Roster, so both stay under seven.

## Art-director review (2026-12-26)

ACCEPT with three changes. No new color, size, radius, icon or motion, and the grayscale cues hold.

1. **Tab strip** (DESIGN.md, Tab strip). The wrap is accepted for every phone strip, not only League's. Lines are even: five tabs are 3 and 2, six are 3 and 3. As the app wraps today, "Leaders" would sit alone across the full width at 320 and read as a heading. Desktop stays one line. The draft's line counts didn't match the merged app; the ones above are measured.
2. **V must not move things** (DESIGN.md, The bar). The V button keeps the width of "Season stats" when it reads "Ratings", so the bar never changes its rows under a thumb. By estimate the bar is two rows at 390 px. Roster's two-line form keeps position before the name, as Ratings has it.
3. **Heading rows** (DESIGN.md, Dense table). Each list's name is `type.label`, sentence case, in its heading row. No heading on Leaders is fixed while scrolling: three would stack at the top. A 1 px `hairline` and 16 px of space come before the second and third lists.

Accepted as written: Leaders never drops a column and goes straight to two lines a row, on desktop too; the ranked number, 600, at the right end of the name's line. DESIGN.md has both as named exceptions. Starts to Stats is a number before left-aligned text, so it takes the 24 px gap.

## Rejected

- **A Stats screen from the hub.** The hub is full, and it would split one team's facts over two screens.
- **One fixed set of columns with the ranked one in bold.** Numbers would hold still from list to list, but the number you came for would hide mid-row. S3 puts it first.
- **A third Roster view with stat columns per position.** Eleven sets of columns for one glance.
- **Sorting or filtering stats.** S3 rules it out.
- **"Tied 1st" or "T1" for a tie.** Two rows that both say 1 already say it.
- **Showing the attempts a passer needs.** The worker doesn't send it and the screen may not work it out.
- **Headings with empty lists before week 1.** Twelve blanks say less than one sentence.
- **Opening Leaders on your own best stat.** Extra logic to save one V press.

## Build slices

| Slice | What | Criteria |
| --- | --- | --- |
| A | Leaders tab, hub note | SS1 to SS8, SS13 to SS16, SS15b |
| B | Roster stats view, card line | SS1, SS2, SS5, SS6, SS9 to SS16, SS15b |
| C | Your guy's words, docs, playtest | SS12, SS17, SS18 |

## Acceptance criteria

Sizes: 320x480, 390x844, 654x300, 800x536 and 1280x720, each at 100% and 200% text, unless a row says otherwise.

| # | Passes when | Fails if | S3 |
| --- | --- | --- | --- |
| SS1 | The cap test holds League (every tab, Schedule's By week), Roster (own, other, pick your guy, draft) and the card, with the counts in the table above. | Over 7 choices or 5 decisions, or a count that differs. | S3.1 |
| SS2 | Every number on Leaders, Roster stats and the card equals the reply's field, after comma or one-decimal formatting. No code in `ui/` reads `totals`, sums stats, sorts leaders or computes a rating. | One mismatch or one such line. | S3.2 |
| SS3 | V from Passing goes through all five views and back to Passing. Each shows the lists in the table above, in that order. All twelve show. | One missing, doubled or out of order. | S3.3 |
| SS4 | With a fixture where two players tie for 1st and three more tie with the fifth: ranks read 1, 1, 3 and the line reads "3 more tied at" the value. The cursor never stops on it. | Any other text or a stop. | |
| SS5 | Enter on every row of every view opens that player's team, his unit, stats view, cursor on him. Esc returns to the same tab, view, row and scroll. | One lands elsewhere. | S3.3 |
| SS6 | Keyboard alone, then touch alone, reach all twelve lists, open a leader's team and come back, and switch your own roster between Ratings and Season stats. | A step needs the other input. | S3.3 |
| SS7 | A Leaders view with one empty list shows "Nobody has one yet." there, or "Nobody qualifies yet." under Passer rating. | A bare heading. | S3.5 |
| SS8 | Tabs open with 1 to 5 and with Left and Right, wrapping. Standings, Schedule, Bracket and Teams keep their views, keys and Enter. | Any change to the other four tabs. | |
| SS9 | V keeps the cursor on the same player. Ratings has the same table and text as before the change, apart from the V key. | Either differs. | |
| SS10 | In the stats view, M and A do what they do in Ratings, with the same off reasons, and every line stays with its own player. | A line on the wrong man. | |
| SS11 | A test over all eleven positions, with 0, 1 and many of each stat, and a player with stats in two groups, gives the words in the table above. A league sack leader at LB shows his sacks. | A wrong plural, a missing group or a missing stat. | S3.2 |
| SS12 | Your guy's line says "for your team, playoffs included" on the hub and Roster. After a playoff game, it and his Roster row differ and both say what they cover. | Two unexplained totals. | S3.6 |
| SS13 | Each state in the first table shows its exact words on all the screens it names. `kept: false` with `from: 19` shows "This season started before stats were kept." | A blank, a zero, or "Since week 19". | S3.5 |
| SS14 | With no counted game, Leaders has no rows and Roster has no Starts or Stats column, and Roster's list, card, M and A still work. | A column of zeros or a dead list. | S3.5 |
| SS15 | At every size, with "M. Kettleborough", "Badgerhounds", the "You" tag and a 5,000-yard line, with M5 on and in a franchise from before it: no sideways scroll, no ellipsis, all five tabs on screen, every column's value present in either form. | Any of these. | S3.4 |
| SS15b | On a phone the League strip's lines are 3 and 2 at 320 px and 100% text, and no line holds one tab unless three lines are needed. V changes no button's position in Roster's bar at 320, 390 and 412 px, or in its desktop legend. | Leaders alone on a second line, or a button that moves. | S3.4 |
| SS16 | Touch targets are at least 44 px on phones, tabs included, and 24 px on desktop. The automated WCAG 2.2 AA check passes. Focus order, spoken names and announcements are as written. In grayscale, a reviewer can point out your rows and the cursor. | Any failure. | |
| SS17 | Opening Leaders, Roster stats and cards leaves the save byte-identical and sends only `leaders` and `teamStats` beyond today's requests. | A changed byte or another request. | |
| SS18 | Playtest: Joseph plays a week and, without help, finds the league's rushing leader and their own best receiver. Note the first screen they open for each and whether they find V. MODEL.md, RULES.md, PERF.md, DECISIONS.md, DESIGN.md and m4-franchise-screens.md (F8, F9) are current. | They can't, or need a hint. | S3.7 |

## Needs Joseph's OK

These go past S3 or touch another approved spec. None blocks slices A to C.

1. **League would get a sixth tab later.** The approved second season makes "Past" the *fifth* League tab, and M8's draft says a sixth won't fit a phone. S3 took fifth place for Leaders. **Recommended:** Leaders keeps key 5 and Past becomes key 6, on two lines of three at 390 px and under, and one line from 412 (measured in the app at 100% text). The choice count doesn't change, because the strip counts once. **Weak side:** two lines of tabs on most phones, and six is a lot to scan. The other way is to put Past behind V on another tab, where it is harder to find.
2. **Passer rating on a quarterback's card,** at the end of his line: "Rating 97.1." The reply already has it. **Recommended:** yes. Without it, a quarterback outside the top five has a rating you can't see anywhere. **Weak side:** one more number, and the card would say something his Roster row doesn't.
3. **A cut player disappears from Leaders once M6 is on.** The worker lists only players who are on a team, so a sack leader who is cut drops out and everyone below moves up. **Recommended:** list him with "Free agent" as his team, when M6's roster moves merge. It needs a small change to the `leaders` reply, no save change, and Enter off on his row. **Weak side:** more work for a rare case. Until then his name just goes.

## Open

- **Did rotation fix the rushing numbers?** S3 was held because the median rushing leader had 2,136.5 yards over 20 seasons, past the real record of 2,105. That report predates the M5 merge. Rerun `scripts/franchise/stats-report.ts --report` on the merged code before slice A. If the median is still past the record, tell Joseph before building, because that was the reason for the hold. Don't tune from it.
- **Final here:** places, keys, columns, words, states. **Likely to change after the playtest:** the V label on Roster and the hub note.
- Known: at 800x536 and 200% text Roster runs 14 to 36 px wide, by the length of its tabs, because its unit tabs stay on one line on desktop. Ratings did this before the stats screens. Left as it is (2026-12-27).
