# M8: Staff and history (design)

Approved by Joseph, 2026-12-25 ("Approve all 15"). Nothing here is built. Systems half, which owns every rule and number: m8-staff-and-history-systems.md. Evidence: docs/research/2026-12-25-m8-rules-and-data.md. Builds on m5b-second-season-design.md, m6-front-office-design.md and m3-recommendations.md. **[P]** depends on something unbuilt beyond the second season. Every name, figure and price below is a sample, not a proposal. No layout here has been rendered.

## Result
- Three new screens: **Choose your next team** (seen only when he's fired), **Staff** and **Stadium**. Everything else is lines and views on screens that exist.
- The hub stays at seven. The owner sits at the top of Front office. Staff and Stadium are rows inside it.
- Records and the Hall of Fame are two more views of League > Past, not new tabs.
- No new off-season step. Skip to week 1 still does everything, and never fires a coach or hires over one.
- He is never fired without a warning a full season ahead.

## User and problem
**User:** Joseph, several seasons in with one team and one player he trains.
**Problem:** by season 4 nothing remembers what he did, and nothing happens if he loses. M8 gives seasons a consequence and a memory. The risk is more office pages between games, when he asked for shorter games.

**Untested assumption that matters most:** being fired makes him want the next job. He may feel robbed of his team and his player, and quit.
**Test, before A's screens:** print the firing and the next-team page as text from a finished franchise of his. Ask what he'd do next. It passes if he picks a team and gives a football reason. It fails if he says he'd start over or reload. On a fail, build A with the owner's goal and no firing.

## Where each thing lives
| Feature | Home | Why there |
|---|---|---|
| Owner's goal and trust | Top of Front office, one hub line, one Season review line | He reads them, never changes them, so they need no screen |
| Being fired | Season review, then Choose your next team | Season review already says how the year ended |
| Records, Hall of Fame | League > Past, on V | League answers "what happened". A sixth tab wouldn't fit a phone |
| Career stats | Player card, one line | You want them while looking at the man |
| Coordinators and trainer | Front office > Staff [P] | Hiring sits beside signing |
| Stadium | Front office > Stadium | Same money as staff |

## Choice and decision count
House counting (M4).

| Screen | Choices | Decisions |
|---|---|---|
| Hub | As M5b (7) | No change |
| Front office | Trades, Free agents, Contracts, Staff, Stadium, Esc (6) | 0 |
| Season review | Start (fired: See who's hiring), Skip to week 1 (fired: off), Esc (3) | 2 (fired: 0) |
| Choose your next team (new) | List, Roster, Esc (3) | 0 |
| Take the job (sheet) | Take it, Take it and skip to week 1, Esc (3) | 2 |
| Staff (new) | Job tabs, List, Esc (3) | 0 |
| Your coach (sheet) | Renew, Fire, Esc (3) | 2 |
| Another coach (sheet) | Hire, Esc (2) | 1 |
| Stadium (new) | Tickets, Crowd, Training, Esc (4) | 3 |
| Hire, Fire, Build confirms | Do it, Esc (2) | 1 |
| League > Past | As M5b (5). V gains two views | 0 |
| Player card, What changed | No new choice | No change |

## Screens
### 1. The owner (A)
Hub in season, under "If the season ended today":
> Owner's goal: win 9. You have 5, with 8 to play.
> On notice: **On notice.** Win 9 or you can lose this job. You have 5.

Front office, above the rows:
> **THE OWNER WANTS 9 WINS.** You have 5, with 8 to play.
> Trust 62 of 100. You're safe this season.
> Win 9: 68. Win 8: 56. Each win more adds 2, each win fewer takes 6. The playoffs add 6.
- Read order: the goal, how he's doing, what it's worth. Trust is a number with a sentence, never a meter.
- **Trust moves once a year, at season's end.** The goal line moves every week by itself. A weekly number would be one more thing to watch that he can't act on.
- **The goal appears at week 1,** once his 53 are set, beside M5b's week 1 lines: "The owner wants 9 wins. Your roster ranks 11th."
- **Two states only: safe and on notice.** On notice is set at season's end and lasts the next season. He can be fired only at the end of a season that began on notice. The earliest firing is after his third season with a team, and never for one bad year.

Season review gains one line under his team's:
> Owner: wanted 9 wins, got 11. Trust 62 to 72.
> Or: Trust 48 to 30. **You're on notice.** Miss next season's goal and you can be let go.
### 2. Fired (A)
Season review, with this at the top:
> **THE HERONS LET YOU GO**
> The owner wanted 9 wins and got 4. Trust 30 to 6. You were on notice all season.
> **D. OKAFOR** stays with the Herons. 71 catches, 980 yds, 6 star plays. His seasons with you stay in Past.
> Your record goes with you: 24-27 over 3 seasons.
> (M5b's cleared and kept lines)
> 1 See who's hiring. 4 teams.
> 2 Skip to week 1. Off: choose a team first.
> Esc Look around first
- **Skip waits for a team,** so a fired season takes two presses more. This page also breaks M5b's SS3 (his player is named first). Here the job comes first, or the line about Okafor makes no sense.

See who's hiring opens:
> **4 TEAMS WANT YOU**
> Team, Record, Team average, Best player, Rookie pick
> Smelters, 3-14, 74.1 (30th), CB T. Reyes 88, 2nd
> Otters, 5-12, 75.0 (27th), QB L. Moss 84, 5th
> 1 Roster   Enter Choose   Esc Back

Enter opens the sheet:
> **TAKE THE SMELTERS JOB?**
> You get their roster, coaches and picks. You can't be fired before the end of your third season here.
> Okafor stays with the Herons. You'll pick a new guy once your roster is set.
> This starts the off-season and clears Season 3's box scores, trades and other players' stats.
> 1 Take the job
> 2 Take the job and skip to week 1
> Esc Back
- **It clears a season, so it says so again.** Take the job stands in for Start the off-season. Nothing is saved until he presses it.
- **His player stays behind, trained points and all.** Taking him along would be a free star, and leaving him is what makes firing hurt. He can trade for him and name him again, and the same career line carries on.
- The Herons become an AI team with a new coach. Past marks "You" beside the team he coached that year. Reopening the save gives the same firing and the same teams.
### 3. Career stats (B)
Player card, one line under the ratings:
> Career: 4 seasons, 212 catches, 2,940 yds, 19 TD. 2nd in yards since Season 1.
- An upgraded franchise says where it starts: "Career since Season 3: ...". A player with no line yet: "No career stats yet."
### 4. Records and the Hall of Fame (B)
V on Past now steps through **Seasons, Your players, Records, Hall of Fame**, with "3 of 4" beside the name. Above Seasons: "You: 41-27, 1 title, 2 teams." The Your record column names the team once he has coached two.
> **RECORDS**, since Season 1
> Record, Holder, Total, When
> **One season** (group heading)
> Receiving yards, D. Okafor WR, Herons **You**, 1,412, Season 3
> Sacks, B. Cole DL, Comets, 19, Season 2
> **Career** (group heading)
> Receiving yards, L. Moss WR, 3,870, Seasons 1 to 4
- One record holder a line, no top tens. Enter opens his card, or says "He's retired. Only this record is kept."
- Season review adds one line when a record falls, his team's first: "New record: Okafor, 1,412 receiving yards in a season." Then "and 2 more".
> **HALL OF FAME** 100 points gets in. Players wait 2 seasons after retiring.
> **Class of Season 14** (group heading)
> D. Okafor, WR, Herons, 118 points, **Your guy**
> D. Ruiz, QB, Comets and Loons, 104 points
- **The points are public.** Enter shows where they came from: "118 points: 70 for 7 seasons among the best at his position, 10 for leading the league twice, 5 for a title, 33 for 11 seasons as a starter." No vote, and nothing called an opinion.
- What changed announces the class on one line, his guy first: "Hall of Fame: Okafor, and 2 more." When his guy gets in, it leads the page.
- The Retired page (M5b) adds: "Hall of Fame points: 118. He gets in after Season 14." Or: "74. It takes 100."
### 5. Staff (C) [P]
> **STAFF** $12.7M of $20.0M used. This isn't your salary cap.
> **Offense: H. Varga 76** | Defense: W. Oduya 64 | Trainer: P. Lind 58
> Name, Rating, Style, Costs, From
> **H. Varga, 76, Passes more, $6.3M through Season 5, Yours**
> R. Kell, 84, Runs more, $8.1M, Free
> S. Brandt, 81, Goes for it, $7.3M and a round 2 pick, Loons
- The tabs are the three jobs, so all three show at once. His own coach is always the first line.
- **The price is the price.** A coach under contract costs a pick, stated up front. No offers back and forth.

Enter on his own coach:
> **H. VARGA**, offensive coordinator
> **What he does for you:** gives your three picks before each play.
> Play calling 78: how well he judges a matchup. Scouting 71: how soon he spots their habits. Game management 80: fourth downs.
> $6.3M a year through Season 5. Every deal is three years.
> 1 Renew. Off: his deal has two years left.
> 2 Fire him. You still owe $6.3M in Season 4 and $6.3M in Season 5.
> Esc Back
- **The first line always says where he'll see this man work.** If a job can't fill that line, the job is cut.
- Trainer: "Last season your players missed 31 games. With an average trainer, about 30." With no season behind him: "Your injured players should be back a little sooner than average."
- Another coach's sheet has the same lines, plus the comparison: "Play calling 84. Varga is 78." Hiring over a man he has says what it costs: "This fires Varga. You still owe $6.3M in Season 4 and $6.3M in Season 5." Nothing says a new coach will win more, because research found no such effect.
- **Staff changes only in the off-season.** In season the page reads "Staff changes open after the season." *What gets worse:* he's stuck with a bad hire for a year.
- **Deal ended:** the tab says "deal ended". If he does nothing, he is renewed for three years at today's price. If the money isn't there, the best man he can afford is hired, and the week 1 lines name him.
### 6. Stadium (D)
> **STADIUM** $7.3M left for staff and building. One project each off-season.
> 1 Tickets: Low, **Normal**, High. About 90% full. Low: 100%. High: 75%.
> 2 Crowd, level 0 of 2. $5.0M, then $2.0M a season. Worth about 1 point a home game.
> 3 Training, level 1 of 2. $5.0M, then $2.0M a season. One more training a season for your guy.
> Left over at week 1 goes back to the owner.
> Esc Back
- Enter asks once: "Build Crowd level 1? $7.3M to $2.3M left, then $2.0M every season to keep it. It's ready by week 1."
- **Each row says what changes in plain size words that match the sim.** If an effect can't be noticed in a season, that row is cut, not dressed up. If he can't pay to keep a level, he is asked before it closes.
- **Tickets are one setting a year.** Left and Right change it. The row shows the crowd each price should draw, and never says which is best. A fuller building is louder, so the choice is money against home field.
### 7. The off-season
- **Hub row 5 opens from the start of the off-season.** M5b keeps it off until the rookie draft ends. Now Staff and Stadium are on, and Trades and Free agents stay off with M5b's reason. Its note names one thing: "Front office. Your trainer's deal ended."
- What changed gains at most two lines: the Hall class, then staff deals that ended. AI coaching changes get no line unless they change how those teams draft or trade.
- **Skip to week 1** keeps his coaches, builds nothing and says so: "Your coaches stay. Nothing is built."
### 8. An old franchise
Season review's list grows by what it lacks:
> **New from Season 4:** the owner sets a goal. The earliest he can fire you is after Season 6. Records count from here. You can hire three coaches. You can build.

## States
| State | What shows |
|---|---|
| Goal can't be missed any more, or is reached | "Goal reached: 9 wins." Or "The goal is out of reach. You have 4, with 3 to play." |
| Save fails | "Couldn't save. You haven't taken the job, and nothing was cleared." Or "Couldn't save. Kell wasn't hired." The old state shows |
| Nothing to show yet | "Records start when Season 1 ends." "The Hall takes a few seasons to fill." "Nobody reached 100 points this year." |
| More qualify than a class holds | "2 more have the points and wait for next year." |
| Hire not possible | Off with the reason: "$1.2M short", "you don't have a round 2 pick", "you already took one from the Loons" |
| Build not possible | Off with the reason: "finished, level 2 of 2", "one project each off-season", "$1.2M short" |
| Season in progress | Staff and Stadium can be read. Actions are off: "open after the season" |
| A slice's switch is off | Its rows, lines and views aren't drawn. No "coming later" |

## Access and phone
- Keyboard and touch each do everything. Touch targets are 44 px. Letters are also buttons.
- 375 px columns: Next team: Team, Record, Team average. Staff: Name, Rating, Costs. Records: Record, Holder, Total. If they overflow, each row takes two lines and every column comes back (existing rule).
- Staff's tabs use M5b's phone form: one tab between two arrows, "1 of 3". The $ line stays above.
- At 200% text everything wraps, and sheets scroll with actions pinned. "On notice", "You", "Yours", "Free" and "Finished" are words. No new color, icon, meter or motion.
- Screen readers hear "Trust 34 of 100. On notice. Win 9 or you can lose this job."
- On the fired page focus starts on row 1. A held key does nothing on Season review or Take the job.

## Rejected
- **The franchise ends when he's fired:** it deletes the history B is built to keep.
- **An Owner screen, a Hall of Fame ceremony, or a staff step in the off-season:** nothing to press, slower, and M6 already makes four steps.

## Needed from the sim
1. The goal, set so that weakening the roster before week 1 doesn't pay. Wins so far, trust, on notice, what reaching or missing gives, and the factors behind the last change.
2. The verdict at season's end as a pure function of the save. At least three jobs, each with record, averages, best player and pick.
3. **Take the job as one command:** change team, start the off-season, optionally skip. All or nothing.
4. The team he coached stored with each `history` row. Today it holds no team, so his record is wrong after he moves. Rollover must credit his player's season to the team he coached that year.
5. **From the second season, before it ships:** career totals for every player who gets a line. Without them, early seasons are lost and Records says "since Season 4".
6. Records with name, position, team and season stored. Records broken this season. Rank in a career total.
7. Hall points with their parts, the wait, the class, and who is waiting.
8. Staff: ratings, style, price, pick cost, money owed after firing, the default at week 1. Games missed, and the same injuries under an average trainer.
9. Money: budget, used, left, what goes back, and each upgrade's cost and effect in words and size.

## Build slices
| Slice | Screens | Needs |
|---|---|---|
| A Owner | Owner lines, fired page, Choose your next team | Second season, and Front office from M6 A |
| B History | Career line, Records, Hall of Fame | Career totals saved |
| C Staff [P] | Staff and its sheets, Front office row, skip copy | M3 recommendations A, D and H, with their calling-screen picks. M5 injuries |
| D Stadium | Stadium, money line shared with Staff | C |
| E Gate | None. Playtest | All |

## Acceptance criteria
- **SH1.** No screen exceeds seven choices or five decisions, with M5, M6 and M7 in.
- **SH2.** In 1,000 simulated firings, every one ended a season whose week 1 hub said "On notice". None was in one of his first two seasons with a team, or a title season.
- **SH3.** Trust, goal and wins agree on the hub, Front office and Season review.
- **SH4.** Nothing is saved or cleared before Take the job. A failed save leaves him fired, with the same teams on offer.
- **SH5.** After a move, his old player's line, his total record and every "You" in Past match the seasons he coached.
- **SH6.** Every record equals the highest total the save holds, and shows the season counting began if it isn't Season 1.
- **SH7.** The parts of each Hall score add up to the score shown. Nobody under the line is in.
- **SH8.** Every coach sheet names where his work shows, and changing that coach changes it in a fixture. No copy says a new coach improves results.
- **SH9.** Every price, amount owed and money left equals the state after the press.
- **SH10.** Skip to week 1 never fires, hires over a man he has, or builds, and never leaves a job empty.
- **SH11.** An old franchise shows none of this until its next off-season, then lists exactly what it gains.
- **SH12.** Every state fits 375 and 1280 px, with nothing cut at 200% text, in grayscale. Keyboard alone and touch alone each complete a firing, a hire and a build.
- **SH13.** Playtest: Joseph can say what the owner wants without looking. After a firing he plays on. After a season with a new coach he can name one thing that man did. If he can't, C failed. M8 adds no more than 2 minutes to an off-season done by hand.

## Settled by Joseph, 2026-12-25
He approved the PR's combined list of 15, which covers these. The conditions still apply.

| # | Question | Answer | Weak side |
|---|---|---|---|
| 1 | Can the owner fire you, and you carry on with a weak team? | Yes, if the paper test passes | You lose the team you built |
| 2 | Does your trained player stay behind? | Yes | It may feel like a punishment twice over |
| 3 | A full season's warning before any firing? | Yes | You can never be fired on the spot, so one awful year is safe |
| 4 | Records and Hall of Fame inside Past? | Yes | Up to three presses of V to reach the Hall |
| 5 | Show Hall of Fame points? | Yes | No suspense, since you can see it coming |
| 6 | Staff changes in the off-season only? | Yes | A bad hire stays all year |
| 7 | One stated price for a coach, no haggling? | Yes | Coach trades are simpler than player trades |
| 8 | Drop scouts, which the roadmap promises? | Yes | A planned job goes. Public ratings left it nothing to do |
| 9 | Keep ticket price as one setting a year? | Yes, if it passes its test | Small stakes for one more thing to set |
| 10 | If D's upgrades can't be noticed, ship M8 without D? | Yes | Staff would run on a fixed budget, with nothing to build |
