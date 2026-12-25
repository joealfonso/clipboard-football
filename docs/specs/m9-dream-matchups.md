# M9: Dream matchups from your league's past

Approved by Joseph, 2026-12-25 ("Approve all 15"). Rules and screens. Nothing here is built. Matchups are between teams from his own franchise's past, not real NFL teams. Evidence: docs/research/2026-12-25-m9-dream-matchups.md ("research"). Builds on the second season (approved, not built: m5b-second-season-systems.md and -design.md) and M5 rosters. Numbers are **designed** unless marked **measured** or **arithmetic**. Measured here means throwaway scripts on 2026-12-25, on fantasy-drafted rosters from franchise seeds 1 to 3.

**Goal.** For Joseph, a season or more into one franchise: pick two teams from his league's past, play or sim one game between them, and change nothing in the franchise.
## Result
- **One new screen,** Pick two teams, opened from League > Past. Pregame and the end screen are reused.
- **Saved each season:** the champion and his team, all 53 men, about 6 KB. Kept for the last 30 seasons.
- **Time-sensitive:** the second season must save those teams from its first rollover. A season that rolls over without them can never be played.
## Problem
After a rollover, a great team is a line in a table. He can't settle whether it would beat the next one.

**Untested assumption that matters most:** he cares about old teams enough to replay them. **Test, after B and before any screen:** sim two of his saved teams and print the box score as text. It passes if he asks for another matchup or names a player from the old team. If he shrugs, stop there. The saved teams cost 0.18 MB and can wait.
## Non-goals
Real teams or players. Teams from another franchise. A series, bracket or tally. Records, injuries, training, stats, star play counts or Hall of Fame points from a matchup. Editing or renaming a saved team.
## The rules, with the weak side of each
### 1. Which teams
The champion and the team he coached that season. One team when he won. Also **his team now**, from week 1 until the title game, as it stands when he picks it. After the title game that season's saved teams take its place.
- Why: it works after one season, and "could we beat them?" is the first question he'll have. *Weak side:* runners-up and rivals are gone. All 32 teams would take 97 KB a season (measured) or about 2.9 MB over 30. If M8 lets him be fired, his team is the one he coached that season, not the one he moves to.
### 2. What is saved
All 53 men, with ratings as they stood after the title game: drafted, aged and trained points added together.

| Packed as arrays, names included | One team (measured) | Two teams a season | 30 seasons | 100 seasons |
| --- | --- | --- | --- | --- |
| 33, the fewest the engine can play with | 1.9 KB | 3.8 KB | 0.11 MB | 0.38 MB |
| **53, recommended** | **3.0 KB** | **6.1 KB** | **0.18 MB** | **0.61 MB** |

- **Why 53:** with M5, backups play. A 33-man team has nobody to rotate at most positions, so it wouldn't play like the team he remembers. Saving 33 would free only 0.07 MB. *Weak side:* some of the 53 never see the field.
- **Player ids are kept and are safe.** The second season never reuses an id (its S3.2 tests it), and names are stored beside them, so deleting a player breaks nothing. Dropping ids would save 0.4 KB a team, but cards could then never link to career lines, and ids can't be added back later.

| Season-end save | 30 seasons | 100 seasons |
| --- | --- | --- |
| Second season's estimate | 5.3 MB | about 5.3 MB |
| With M8, career totals included (its draft) | 5.6 MB | about 5.8 MB |
| **With M9, last 30 seasons kept** | **about 5.8 MB** | **about 5.95 MB** |
| With M9 and no limit | about 5.8 MB | about 6.4 MB, over the 6 MB budget |

This is arithmetic on two unbuilt specs, using their high figures for growth after season 30 (0.4 and 2 KB a season). **So there must be a limit: the last 30 seasons,** the same window as Past's season detail. *Weak side:* at season 31 his first team goes, and it may be the one he misses most. Nothing is dropped before then, so the limit can still be raised by raising the budget.
### 3. Site, rules, coach, updates
- **Neutral site,** as in the title game (`neutralSiteKit`). *Weak side:* no home crowd. A team against its own copy won 509 of 1,000 from the first side (measured), so neither side has an edge. Game type is `postseason`, so there are no ties. None in 1,000 games (measured).
- **Everyone is healthy,** and nobody gets hurt in the game. Rotation is on if the franchise uses it. *Weak side:* a champion that won without its quarterback gets him back.
- **Both teams get the average coach,** the only one that exists today. *Weak side:* a run-first champion won't call runs. If M3's coach styles are built, saved teams gain a small `coach` field from then on, and earlier teams stay average.
- **Today's rules, engine and data always apply.** Saved ratings never change. After an update the same seed may give another score, as in quick play. The season's own result in Past doesn't move.
### 4. The same player on both sides
Allowed. It's half the fun.
- **Checked problem:** today's box score is keyed by player id. With one quarterback on both teams, his two lines merged into one in 60 of 60 games (measured). M5's snap counts and stamina use ids the same way. So ids get a side prefix when the matchup is set up, in the stamina map too, with no engine edit. The prefix changed no score in 60 games (measured, without M5's rotation).
- Any name that appears on both sides gets its season: "D. Sample (S1)" and "D. Sample (S4)". His card gives his age that year. *Weak side:* longer names in play text.
### 5. One game
No series. "Play again" on the end screen is the same two teams with a new seed. *Weak side:* one game proves little. A team 3 rating points better won 63% (research).
### 6. Results aren't kept
The end screen shows the score and the box, then it's gone. The seed goes in the local log like any game. *Weak side:* no "we're 4 and 1 against them". Easy to add later, since it needs nothing saved now.
### 7. What the second season must store from its first day
One optional field inside each `archive` entry, so it follows the 30-season window:
```
archive[].teams?: [{ team: teamId, layout: 1, players: row[][] }]
  // 1 or 2 teams, the champion first. One team means he won. A second is always his.
  // players: 11 lists in POSITIONS order, each in depth order as if everyone is healthy
  // row: [id, name, number, age, stamina, speed, strength, agility, awareness, ...POSITION_SKILLS]
```
- **When:** in the rollover command, after an old franchise is upgraded (step 3) and before ages go up (step 4). If he was fired and took a job (M8), this is written while `userTeam` is still the old team. The archive's own step 2 is too early, because an old franchise has no ages or stamina yet. `layout` numbers the row order, and a build that changes the position skills must still read layout 1.
- **Read on its own.** The rest of the save refuses to load on one bad value. This field is checked separately, so a damaged team turns its row off and the franchise still opens.
- **Old franchises:** the season just finished is saved at their first rollover, since its rosters are still in the save. That is the earliest a franchise can have. If the field ships after the second season, every season already rolled over is lost.
### 8. Same seed, same game
The older team is always the first side, then the champion, with "now" last. So the order he picks them in doesn't matter. That is needed, because swapping sides changed the score in 20 of 20 games (measured). The same build, teams, settings and seed give the same simmed game. A played game also needs the same side coached and the same calls.
## Choices and decisions
| Screen | Choices | Decisions |
| --- | --- | --- |
| League > Past | As the second season (5), plus Matchup (6) | 0 |
| Pick two teams (new) | List, Go on with your game (only if one is held), Esc (3) | 1 |
| Pregame | Play, Sim, You coach, two rosters, Esc (6) | 3 |
| End screen | Box score, Play again, New matchup, Esc (4) | 0 |
## Screens
All names and figures are samples. **League > Past** gains one row: "M Matchup. Pick two teams and play them." It lives here and not on the main menu, because this is where he reads about old teams, and the hub is full. *Weak side:* it's three presses from the hub.

> **PICK TWO TEAMS** Nothing here changes your franchise.
> Pick the first team. / Season 1 Herons against... pick the other team.
> Season, Team, Record, How it ended, Average
> **Now, Herons, 5-3, Week 9, 78.4, Yours**
> 3, Loons, 13-4, Champion, 80.1
> 3, Herons, 9-8, Missed the playoffs, 77.0, Yours
> 1, Herons, 14-3, Champion, 79.6, Yours, **Picked first**
- He reads the instruction first, then seasons, newest first. The average is last, because it helps him choose but isn't the reason to.
- Enter picks. Enter on a picked team unpicks it. The second pick opens Pregame. No sort or filter: 30 saved seasons and one just finished is at most 62 rows (arithmetic).

> **SEASON 1 HERONS vs SEASON 3 LOONS** Neutral site. Everyone is healthy.
> D. Sample plays for both teams: 24 in Season 1, 26 in Season 3.
> 1 Play  2 Sim to the end  3 You coach: Season 1 Herons  4 Herons roster  5 Loons roster  Esc Back
- He coaches his own team by default. If both or neither are his, it's the one he picked first.
- Team names carry the season everywhere, "S1 Herons" where space is short and "HER 1" where a phone shows only the code. Two Herons teams never share a color: `matchupSlots` already moves one. No line predicts a winner.

**End screen:** 1 Box score, 2 Play again, 3 New matchup, Esc Past. After a sim, Play again sims.
## States
| State | What shows |
| --- | --- |
| Off-season | On if two teams are saved. No "Now" row |
| No finished season | Matchup is off: "Finish a season first." |
| One team only (he won, and there's no "now" team yet) | Matchup is off: "One team saved. Your new team joins at week 1." |
| Old franchise, not rolled over yet | Off: "Opens when you start the off-season." |
| A season older than 30, or rolled over before this field | Not in the list. Under it: "Teams are kept from Season 2 on." |
| A saved team can't be read | Its row is off: "Can't be read." The franchise still loads |
| Franchise game in progress | Untouched. Its own Resume row still works |
| Matchup left halfway | Held. Pick two teams shows "Go on: S1 Herons 14, S3 Loons 10, 3rd quarter." Picking a new pair asks once before replacing it |
| Updated since it was held | "The game was updated. This matchup restarts from kickoff." |
| Can't store it | "This matchup can't be saved. Leaving ends it." |
## Keyboard, phone, access
- Up, Down, Enter, number keys, M and Esc do everything. Touch does the same, with 44 px rows.
- At 375 px each row takes two lines: season, team and record, then how it ended and average. At 200% text it wraps and nothing is cut.
- "Picked first", "Yours", "Champion" and "Now" are words, never only a color. Screen readers hear "Season 1 Herons, yours, 14 and 3, champion. Picked first." Focus opens on the first row. No new color, icon or motion.
## Milestones
A ships with the second season's S2, once ages exist, and must be in before S6 turns seasons on. It has no screen. B is a script that takes a save, two teams and a seed, and prints the box score.

| # | Passes when | Fails if |
| --- | --- | --- |
| **A** | **Save the teams** | |
| A1 | After a rollover the entry holds the champion and the team he coached, or one team if he won. A fixture where he changes teams keeps the old one. | A missing, extra or wrong team. |
| A2 | Each saved rating, age, number and stamina equals the value on screen after the title game. Growth and retirements don't show in it. | One differs. |
| A3 | After every player on a saved team has left the league, the team still builds and plays. | A dangling id. |
| A4 | A 35-season fixture keeps teams for the last 30, at most 6.5 KB a season. Season-end saves stay at 6 MB or less with M8's fields in. | A 31st, or over. |
| A5 | An old franchise's first rollover saves its finished season, with ages and stamina. | Either is missing. |
| A6 | A committed layout 1 fixture loads in every later build. | It is refused. |
| A7 | A save with one damaged team loads. That team's row is off, and nothing else changes. | The franchise is refused. |
| **B** | **The game, headless** | |
| B1 | The same teams and seed give identical records in either pick order, over 100 pairs. | One differs. |
| B2 | The franchise save is byte-identical before and after 100 matchups, one of them played during a franchise game in progress. | One byte. |
| B3 | With one player on both sides, his two lines equal the plays each side ran, and M5's snaps and stamina count him twice. | Lines merge. |
| B4 | A team against itself: the first side wins 47% to 53% of 2,000 games. No ties. Nobody is hurt. | Outside, a tie or an injury. |
| B5 | A season's teams built right after the title game equal the ones saved at rollover. | Any difference. |
| **C** | **Screens** | |
| C1 | The choice and decision counts above hold, and every state in the table shows its words in a fixture. | One doesn't. |
| C2 | Keyboard alone and touch alone each finish a sim and a played game. | Either can't. |
| C3 | Every screen fits 375 and 1280 px, with nothing cut at 200% text, in grayscale. | Anything is cut or needs color. |
| C4 | Play text, cards and box score always tell the two versions of a player apart, and the two teams when both are the same club, at 375 px too. | A line could be either. |
| **D** | **Hold a half-played matchup** | |
| D1 | Closing the tab at any dead ball and reopening gives the same game. The franchise and quick play saves are byte-identical. Starting a new franchise deletes the held matchup. | Any difference, or it stays. |
| **E** | **Playtest:** Joseph plays one matchup and sims one, then starts another without being asked. | He stops, or wonders whether it counted. |
## Save changes (approved 2026-12-25)
1. **`archive[].teams`,** above. Optional, `schemaVersion` stays 1. Older builds refuse a save that has it.
2. **A `matchup` record** in browser storage, beside the franchise save and not in it: both teams, seed, side coached, build and calls so far. One at a time.
## Dependencies
- **Second season:** S2 gains A, and its archive entry grows from 9 to about 15 KB. With the 30-season limit M9 adds nothing to growth after that, so S6.3's growth rule doesn't change for M9. Two lines of approved copy become wrong: Season review's cleared list says "old rosters" and Past says "old rosters aren't kept". Both become "other old rosters".
- **M5:** rotation, stamina and depth order. **M8:** its drafts only. Its size table uses the 6.1 KB a season measured here.
- Order: A with the second season, then B, the paper test, C, D, E. **Locked:** no franchise change, no engine edit, same seed same game. **Likely to change:** the 30 seasons, copy, columns.
## What I'd cut, in this order
1. D: leaving would end the game, with a warning. 2. "Your team now". 3. Playing, leaving only Sim. Never cut A, since it can't be done later.
## Settled by Joseph, 2026-12-25: yes to all five
| # | Question | Answer | Weak side |
| --- | --- | --- | --- |
| 1 | Save the champion's and your full rosters from the second season's first day? | Yes, decide before it's built | About 0.18 MB, for a stretch feature you may not use |
| 2 | Keep teams for the last 30 seasons? | Yes | Season 31 loses your first team |
| 3 | Can this season's team play an old one? | Yes | You could use it to try out your lineup for free |
| 4 | Hold a half-played matchup if you leave? | Yes | One more thing stored, and one more question when you start another |
| 5 | Everyone healthy, with the same average coach on both sides? | Yes | Old teams don't call plays the way you remember |
