# Playtest: live play spike after the milestone 4 re-tune (headless, plus frames)

Verdict: FINDINGS. Nothing crashed and no result was impossible in the 110,000-play soak. Four things need a ruling before the holdout run: the realism gates pass on the tuned 32 teams and miss on every other set I drew, Heavy is the best call against every defense, one good back is worth too many yards, and beaten defenders ride along beside the runner on long runs. Nothing here says whether it is fun. That is Joseph's session, planned at the end and not run.

## What was run

- Commit: `6f0c342`. The branch moved to `2580ed3` while I worked. That commit changes docs, one test's timeout and the text in `scripts/live/replay.ts`, no sim code or data, so the numbers hold for both.
- Scratch scripts are in `/tmp/claude-0/s/108217926546/scratchpad/playtest4/`. No source, data, test or limit was changed.
- Data: in-sample 2016 to 2023 only. Nothing from 2024 or 2025 was read or run.
- New seeds. Play k of the soak is seed 300,000,000 + k, its situation comes from seed 400,000,000 + k, and its teams from 710,000 to 710,255. Everything else is listed where it is used.

| Run | Plays | Seeds |
|---|---|---|
| Soak | 104,000 (4 formations x 13 presets x 4 spots x 500) plus 6,000 from the own 1 to 3 | 300,000,000 to 300,109,999 |
| F2 to F5, case E's mix rebuilt | 3 blocks of 20,000 | 500,000,000, 500,100,000 and 500,200,000; teams 720,000, 720,100 and 720,200 |
| F1, case A | 30 blocks of 2,000 on the gated teams, 60 blocks on other pairs, 1 block for each of the 52 calls | 700,000,000, 710,000,000 and 720,000,000 |
| In-sample replay | 3 at K = 4, 12 at K = 2 | in finding 1 |
| K1 to K8 | `ratings.ts --team-seed 750000` | the script's own play seeds |
| Calls | 52 calls x 5 situations x 3,000, paired | 800,000,000; teams 740,000 to 740,063 |
| Extreme teams | 17 match-ups x 4 calls x 6,000, paired | 820,000,000 |

## Pass or fail, gated seeds against mine

| # | Gated | On my seeds | Holds? |
|---|---|---|---|
| F1 | SD 3.48, 5 types | Same teams: SD 2.64 to 4.50, median 3.67, 29 of 30 blocks pass. Other teams: SD 2.98 to 9.98, 59 of 60 pass. At least 4 decisive types in all 90 | Yes. The odd block of 2,000 dips under 3.0 |
| F2 | 87.2% with a moment, 3.5% over 4, gap 0.48 s | 86.7 to 87.2%, 3.1 to 3.6%, 0.46 to 0.47 s | Yes |
| F3 | Fails on the carrier, 0.01% | Any idle player 0.19 to 0.30%; the carrier 1 or 2 in 20,000 | Same failure |
| F4 | Fails on sharp turns, 0.02% | 1 to 9 in 20,000. Overlaps, flips and distant tackles 0 | Same failure |
| F5 | Median 2.15 s, 95th 3.40 s, shortest 1.05 s | 2.15 to 2.20 s, 3.35 to 3.45 s, 1.00 to 1.05 s | Yes, with no room on the shortest |
| K1 to K8 | All pass | All pass. K1 1.33x, K4 1.27x, K7's 4 to 9 gap 1.87x and 1.89x of a 2x limit | Yes. K7 stays thin |
| K9, realism | Only binnedTv misses | At least one more gate misses on all 11 other team sets | **No (finding 1)** |

F1 and F2 are gated on one call and one mix. Call by call, on one pair of teams each, F1 passes on 47 of 52. The misses are Prevent from shotgun, pistol and heavy, and Heavy against Nickel Cover 2 (3 decisive types each), and Pistol against Dime Cover 0 Blitz (SD 2.81, 3 types). In 19 of 52 calls more than 5% of plays have over 4 moments, 14.1% at worst.

## Soak: 110,000 plays

- Crashes 0. NaN 0. Plays that hit the 14 s cap 0 (longest 12.8 s, a 99 yard run). Players off the field 0. Ball without an owner, or away from him after the exchange, 0. Anyone over his top speed 0. Bodies under 0.4 yards apart 0. Tackle events from over 1 yard 0.
- Yards against the ball's position, touchdowns, safeties, out of bounds, fumbles and stuffs: 0 contradictions. My check first flagged 49 plays. All 49 were my mistake: I counted the quarterback's spot at the snap, before the handoff.
- Determinism: 3,300 plays run twice were identical in every position, event and line. A second pass from the recorded intents matched on all 110,000.
- Endings: tackled 94,243, touchdown 14,789, fumble kept 425, fumble lost 369, out of bounds 99, safety 75.
- Why lines: 72 of the 300 big-hit lines give the wrong yards (finding 7).
- The cap can still be hit with odd teams: one play in 408,000 in the extreme-team runs (finding 6).

## The two known failures, tick by tick

In 110,000 plays the runner stood still over a second in 14 (1.3 in 10,000) and made more than 2 sharp turns in 22 (2 in 10,000). No play did both.

**Standing still, seed 300093264** (shotgun, Nickel Cover 1, midfield, 3rd and 15, teams 710127 and 710060, loss of 1). At 1.6 s he runs into the backs of his own two linemen, 0.5 yards to each side, 2 yards behind the line. From 1.8 to 3.0 s he moves 0.13 yards. No defender touches him: the nearest is held in a block a yard away. At 3.1 s a gap opens to his right, he starts again, and two linemen take him down at 3.45 s. On screen the ball sits still in a knot of helmets while everyone else keeps moving.

**Standing still, seed 300060082** (pistol, Nickel Cover 2, goal to go at the 1, teams 710052 and 710243, no gain). He reaches the line at 2.55 s. A safety and a corner bounce off him, another safety misses, and those three stand around him unable to tackle again. He creeps 0.2 yards in 1.2 s, half a yard from three defenders who don't touch him. This looks more wrong than the first one.

**Standing still, then a touchdown, seed 300004681** (under center, Base Cover 3, at the 15, 2nd and 15, teams 710082 and 710179). He runs 6.8 yards through a broken and a missed tackle, stops at 2.6 s and stands in a ring of seven bodies for over a second. Defenders grab him twice and he breaks both. He squeezes out at 4.7 s and scores untouched. A whistle would take this touchdown away.

**Sharp turns, seed 300022278** (pistol, Nickel Cover 2, own 25, 1st and 14, teams 710172 and 710165, gain of 1). For 2.2 s behind the line he shuffles right, left, right, left between his own linemen at 1 to 3 yards a second, about half a yard each way. It reads as jitter, not as a cut.

### Is a forward-progress whistle right?

Partly. It would clear F3, not F4, and it is not quite the NFL's rule.

- Rule 7-2-1 (b) of the 2026 rulebook kills the play "when a runner is held or otherwise restrained so that his forward progress ends". In most of these plays nobody holds him. His own linemen are in the way.
- I replayed two versions. The mean effect is on 20,800 soak plays.

| Whistle when he gains no more than 0.25 yd in | Still-runner plays it ends in time | Sharp-turn plays it ends in time | Plays it touches | A defender has hold of him then | Yards given up, mean | Mean yards, all plays |
|---|---|---|---|---|---|---|
| 1.0 s | 14 of 14 | 1 of 22 | 0.24% | 10 of 49 | 0.84 | -0.002 |
| 0.5 s | 14 of 14 | 11 of 22 | 2.41% | 67 of 502 | 2.01 | -0.049 |

- My read: a 1.0 s whistle is cheap and ends the worst-looking plays. It needs Joseph's yes as a designed rule ("stuck in the pile"), and it won't fix the turns. Those need a change in how he picks a way through his own men.

## Findings, ranked

### 1. The realism gates pass on the 32 teams they were tuned on, and on none of the others I tried

Severity: breaks balance (a go or no-go gate, and it bears on the one holdout run).

- Repro: `playtest4/real.ts` (K = 4) and `real2.ts` (K = 2), the in-sample replay with other team seeds.
- Expected: only binnedTv misses, whichever league-average teams are drawn. Actual: all 11 other sets miss at least one more gate.

| Play seed, team seed | K | Mean (4.02, 0.15) | Stuffed (16.8%, 1 pp) | 40+ (0.29 to 0.51%) | Red zone stuffed (25.7%, 3 pp) | Gates missed besides binnedTv |
|---|---|---|---|---|---|---|
| 900000000, 750000 | 4 | 4.37 | 16.2 | 0.58 | 21.2 | mean, 20+, SD, 40+, red zone |
| 910000000, 760000 | 4 | 4.16 | 17.0 | 0.49 | 22.4 | red zone |
| 920000000, 770000 | 4 | 4.00 | 17.1 | 0.37 | 22.4 | red zone |
| 930000000, 780001 to 780008 | 2 | 3.80 to 4.32 | 15.8 to 18.2 | 0.27 to 0.61 | 20.6 to 24.2 | 1 to 5 each |

- With the tuned teams and other play seeds (3 runs at K = 2) the red zone gate misses twice, at 22.6% and 22.7%, and stuffed once, at 17.86%.
- **Lucky: red zone stuffed.** It misses on 7 of the 11 other team sets. It passed at 23.26% with a floor of 22.74%. Mean, stuffed, 40+ and short yardage lean on the draw of teams too.
- The holdout limits are wider. On these in-sample runs the mean and stuffed would sit inside them every time. Red zone stuffed would miss its 4 pp on 3 of 11.
- Likely cause, not isolated: 32 random teams don't average out, because one position moves the result so much (finding 3).

### 2. Heavy is the best call against every defense

Severity: breaks balance (an exploit).

- Repro: `playtest4/exploit.ts --job m`, seeds from 800,000,000.
- Expected: Heavy trades something away. Actual, averaged over the 13 defenses:

| Formation | Midfield, 1st and 10 | 10+ share | 3rd and 1 converts | Touchdown from the 2 | Current engine, midfield |
|---|---|---|---|---|---|
| Heavy | **6.79 yd** | 22.3% | 85.6% | 68.8% | 4.57 yd |
| Under Center | 4.82 | 12.2% | 78.6% | 46.0% | 4.50 |
| Pistol | 4.55 | 9.2% | 55.2% | 31.9% | 4.58 |
| Shotgun | 4.42 | 9.0% | 60.5% | 32.7% | 4.51 |

- At midfield Heavy wins against all 13. It still makes 4.75 yards into Run Stuff.
- The calibration hides it. On the real situations Heavy averages 5.3 to 5.5 yards a carry against the current engine's 3.6 to 3.8, and that engine is fitted to the same seasons. The all-formation mean comes out right because shotgun and pistol are too weak on short yardage: 37 to 48% stuffed at 2 yards or less, against the engine's 21 to 24%. No gate looks at formations.

### 3. One good running back is worth 4 to 10 yards a carry

Severity: breaks balance (drafting and trades).

- Repro: `playtest4/cap.ts`, seeds from 830,000,000: every player at 65, only the back changed (all his ratings), own 25, 1st and 10, shotgun against Nickel Cover 3.

| Back | 48 | 65 | 75 | 82 | 90 | 99 |
|---|---|---|---|---|---|---|
| Yards a carry | 2.9 | 4.6 | 6.8 | 8.4 | 11.4 | 14.5 |
| 20+ share | 1.2% | 2.6% | 4.9% | 6.4% | 10.0% | 14.2% |

- A whole offensive line at 99 gives 4.9. The back at 99 gives about 14.
- Ordinary generated teams are far apart too: 64 offenses against one level defense run from 2.9 to 7.9 yards a carry (seeds from 840,000,000), and the backs at the top have Speed and elusiveness near 80.
- K1 and K4 hold the lines to 2x the engine's effect. K2 and K3 only ask for a direction, so nothing caught this. Speed's effect is 7.2x the engine's and elusiveness's 4.2x (8.1x and 4.3x with other teams).

### 4. Beaten defenders glide along with the runner

Severity: rough edge, and the most visible fault on long runs.

- Repro: seed 300001971 (teams in the table below), from 2.4 s to 5.3 s. Two defenders hang on the runner's front shoulder for the whole diagonal, one beaten for 34 of his yards, and neither tackles him. `playtest4/glue.ts` counts it.
- Expected: a man who misses falls behind. Actual: in 45.6% of 10+ yard runs (1,929 in the sample) a beaten defender stays within 1.25 yards of a runner at speed for a second or more. In 55.7% he goes 5 or more yards with him. Over all 20,800 plays it is 5.9% and 8.8%.
- Cause: a beaten man can't tackle for 20 to 24 ticks, but he may still run, and he chases at full speed. He is back beside the runner, or in front of him, long before he may try again.

### 5. Short yardage and the goal line

Severity: rough edge.

- Goal Line is no better than Run Stuff near the goal. Touchdowns allowed from the 1: 40.1% against 40.2%. From the 2: 27.4% against 20.7%. From the 4: 21.3% against 18.7% (12,000 plays each).
- Against Heavy on 3rd and 1 Goal Line gives up 4.9 yards on average and a 20+ run 5.1% of the time, with every player at 65.
- Other than Goal Line and Run Stuff, fronts don't tighten at the goal line. In seed 300000156, at the 3, Base Cover 3's three linebackers stand about 3 yards deep in the end zone and the safety near the back line.

### 6. All 99 against all 40, and one play that ran out of time

Severity: rough edge.

| 1st and 10, shotgun against Nickel Cover 3 | Live mean | Stuffed | 20+ | Current engine |
|---|---|---|---|---|
| All 99 against all 40 | 21.0 yd | 1.5% | 22.3% | 4.9 yd |
| All 40 against all 99 | -0.1 yd | 66.5% | 0.0% | 3.7 yd |
| All 99 against all 99 | 5.3 yd | 8.7% | 2.4% | 4.5 yd |
| All 40 against all 40 | 3.7 yd | 23.4% | 1.8% | 4.1 yd |

- No crash or NaN in 408,000 plays.
- One play hit the 14 s cap: seed 820005895 (`cap.ts`), everyone at 65 except defensive backs at 40. The runner drifts 23 yards sideways behind the line, turns up at 4.9 s, breaks away, and is whistled dead a yard from the goal line with nobody touching him. The cap shouldn't be able to stop a runner in the open.

### 7. Smaller things

- **Big-hit lines give the yards at first contact, not at the end.** 72 of 300 are a yard off. Seed 300008222: "laid a big hit on Stellan Rookwood for a loss of 1 yard", on a play that lost nothing. Seed 300014859 says "at the line" on a gain of 1.
- **No deep losses.** The worst loss in 110,000 plays is 3 yards. In the replays 0.08 to 0.09% lose 3 or more and none loses 4. The engine's fitted table for 2016 to 2023 has about 1.8% and 0.8%. The lowest bin is "1 or worse", so no gate sees it.
- **Runner praised on a stuff:** 13 plays of no gain say he "cut past" a man behind the line (seed 300014313).
- **Why line that hides the story:** seed 300104412 stands still for 1.1 s, and the line says only that he "hit the hole".
- **Shortest plays:** 7.2% of plays end inside 1.5 s, 11% from Heavy. One lasts exactly 1.00 s (seed 300000727, a fumble).

## Presets against the run

Mean yards at midfield, 1st and 10, over the four formations. Lower is better for the defense.

Run Stuff 3.43, Goal Line 4.00, Base Cover 3 4.04, Base Cover 2 4.45, Nickel Cover 1 4.91, Nickel Cover 3 4.92, Nickel Cover 1 Blitz 5.00, Nickel Cover 4 5.00, Nickel Cover 2 5.45, Nickel 2 Man 5.63, Dime Cover 4 5.83, Dime Cover 0 Blitz 6.07, Prevent 8.16.

The order makes football sense, and Run Stuff now differs from Base Cover 3, unlike in milestone 3. The current engine spreads them only from 4.28 to 4.93. No defense is hopeless, but Prevent is close to a free first down on the ground.

## What the frames show

I read the results and why lines of 60 plays (20 each on 1st down at midfield, short yardage and goal to go; the first in seed order, not picked) and looked at frames of 8 plays from the watch page. I saw stills, not motion.

| Seed | Offense, defense team | What it shows |
|---|---|---|
| 300000056 | 710139, 710231 | A stuff. The two men meet and the ball changes hands cleanly, no jump |
| 300000067 | 710091, 710173 | 14 yards. Hole, cut and two misses, easy to follow |
| 300000559 | 710120, 710021 | 15 yard touchdown from 4th and 1. Reads well |
| 300000156 | 710111, 710174 | Linebackers deep in the end zone at the 3 |
| 300000727 | 710155, 710156 | A 1.00 s fumble, over before it can be read |
| 300001971 | 710020, 710196 | Two defenders glued to the runner |
| 300022278 | 710172, 710165 | Jitter behind the line |
| 300093264 | 710127, 710060 | The runner stuck behind his own line |

What a football fan would call wrong:

- **Handoff:** better, no longer a pitch. In shotgun the back stands still for 0.40 s of the 0.70 s before the exchange, and the quarterback for 0.61 s. The two wait side by side while the lines collide. Under center and heavy look right.
- **Linebackers:** they drift, so they don't look frozen. They still stand 4 to 6 yards off for about 0.8 s while the line fights, then all go together.
- **Cuts:** single cuts read as cuts. In seed 300001971 he then holds one 45 degree line for over 20 yards.
- **Pile-ups:** four or more helmets and number tags overlap, and the ball disappears under them. 4.3% of plays have 5 or more men within 1.2 yards of him.
- **Line play:** good. Double teams stand side by side and climb.
- **Quarterback:** he rolls out, then turns upfield at a right angle, which his drawn path makes obvious.

## Best and worst, as seeds

- Best: 300000067, 300000559, 300000271 (9 yards, a cut into Run Stuff), 300000076 (14 yards, one cut), 300000161 (4 yard touchdown through a miss).
- Worst: 300001971 (glued defenders), 300060082 (three defenders stand and watch), 300093264 (stuck behind his own men), 300022278 (jitter), 300000727 (1.00 s).

I picked these from results, why lines, traces and frames, not from watching at speed. 300000271, 300000076 and 300000161 I only read. Teams not in the table above: 710078 and 710023, 710172 and 710182, 710050 and 710168, in that order.

## Blind A and B, for Joseph (ready, not run)

**Needed first.** No page can do this yet. An engineer has to build a small dev page that plays both engines through the same field drawing. It is a small job, but it is a build.

**What he watches.** 20 inside runs, 10 from the current engine and 10 from the live sim, at 1x, about 15 minutes. Ten situations are drawn by the replay's own rule from 2016 to 2023 inside runs, with play seeds 950,000,000 to 950,000,009. Each is played once by each engine with the same call, defense and teams. Nobody swaps a play out. The two versions of a situation are at least four plays apart.

**How the sides are hidden.** Seed 951,000,000 shuffles the order. The page shows "Play 7 of 20", the down and distance and the two calls. It does not show the seed, the engine or a score so far. The key is saved with the answers and opens only after play 20. These would give a side away, so the page makes them the same:

- Drawn paths and event words are off for both.
- The same hold before the snap and after the whistle, and no huddle.
- The same jersey colors, number tags, camera and players' starting spots where the two engines allow it.
- After the whistle, only the yards gained. The why line comes after he has answered.

Play length and the way players move can't be hidden, since they are what is being judged. He has watched the live sim before and may recognize it, so the page asks after play 20 which side he thinks was which. If he gets 15 or more right, call the result "not blind".

**How he answers.** Keys, after each play. One replay is allowed, and it is logged.

1. I can tell why it gained that: yes or no.
2. Something looked wrong: yes or no, and if yes, a few words.
3. Then the why line appears: does it match what you saw, yes or no. This is a note, not part of the bar.

After play 20: which group was more fun to watch, before the key opens.

**What counts.** Fixed now, before he watches:

| | Pass |
|---|---|
| Can tell why, live sim | At least 7 of 10, and no fewer than the current engine |
| Looked wrong, live sim | At most 1 of 10, and no more than the current engine |
| A physically impossible motion | None |
| More fun | He says the live sim |

Ten plays a side is a small sample. A sim that is really readable 60% of the time still gets 7 of 10 about 38% of the time, and one that looks wrong on 20% of plays still passes that row about 38% of the time. If either live sim count is within one play of its line, watch a second set of 20 (seeds 950,000,010 to 950,000,019) and judge the two together: 14 of 20 and at most 2 of 20.

**When.** After a decision on finding 4. It shows on nearly half of the 10+ yard runs and could decide the "looked wrong" row by itself.

**Then ask, without the blind.** Watch 300093264, 300060082 and 300004681 and say for each whether a whistle should have ended it, and when.

## Not done

- The holdout, on purpose.
- The spec's 80 watched plays. I read 60 as text and looked at 8 as frames. The strong against weak case was run by the numbers only.
- "Same call ten times" by eye. F1 covers it in numbers.
- The golden digest on Joseph's Mac, and speed.

## Obstacles

- Importing my soak script from another script emptied one of its three result files. I fixed the script and re-ran that third. The seeds are fixed, so it gave the same plays, and every count here is from the full 110,000.
- The current engine's `sampledYards` don't show its goal-line touchdown rate, so I used no engine figure for scoring from the 1, 2 or 4.
- The watch page takes no teams outside its list. To see my plays I replaced the list in a scratch copy: `playtest4/watch-mine.html`.

# Playtest at beb5fb8, 2026-12-27 (headless)

After the fifth re-tune: the safeties up near the goal line and the runner who does not turn back. The scripts and logs are in `/tmp/claude-0/s/108217926546/scratchpad/playtest5/`. In-sample data only. Nothing here says whether it is fun.

| | Finding | Status |
|---|---|---|
| A | Goal Line is a poor call against Heavy. Heavy scores on 54, 57, 57 and 33% from the 1, 2, 3 and 5, against 54, 40, 33 and 14% into Base Cover 3 and 69, 49, 45 and 19% into Nickel Cover 3 (2,000 plays a cell). The old depth gave 58% at the 3, so moving up is not the cause. | Fixed: now 39, 41, 37 and 16% |
| B | Heavy converts 84.9% on 3rd and 1, under center 83.1%, shotgun 73.3%, pistol 71.0%. | For Joseph |
| C | Runs into Prevent are nearly all alike: 59% of them from shotgun gain 6 to 9 yards. | For Joseph |
| D | Defenders stand on the ball. With it at the 1, a man who is not a lineman is exactly on its line on 25% of snaps and inside its length on 33% (9.6 and 12.9% at the 2, about 1 to 1.7% from the 5 out). | Fixed: 0 everywhere |
| E | Nickel Cover 2 and Nickel 2 Man are the same front at the 1 to 3. | For Joseph |
| F | The runner is still for a quarter of a second or more on 1.38% of plays, 0.94% without the rule that he does not turn back. | Fixed: 0.34% |
| G | The why line is accurate. But a lost fumble never says the defense recovered it, and two players with the same name make 1.2% of plays confusing. | For Joseph |
| H | No loss is deeper than 3 yards. | For Joseph |

Four plays from this run that Joseph watched and flagged on 2026-12-27 (k 5204, 37848, 76224 and 2011718), as three faults. The rates are the playtest's; docs/DECISIONS.md, "Milestone 4: the bounce, the pile and the chase", measures them again just before the fix.

| | Finding | Status |
|---|---|---|
| I | The runner jogs sideways: 3.0% of plays flat for 0.5 s or more, 1.5% for 0.75 s. | Fixed: 1.9 and 0.16% |
| J | He is stuck behind his own men: still for 0.5 s or more on 0.122% of plays. | Fixed: 0.013% |
| K | A chaser stays within 1.5 yards and never arrives: for 1 s on 40% of runs of 10 yards or more, for 2 s on 8%. | Better: 26 and 2.4%. A dive from behind needs new data, for Joseph |

The fixes, their causes and the numbers after them are in docs/DECISIONS.md, "Milestone 4: nobody offside, and the Goal Line front". B, C and E to H were measured before the fixes and not again. B's figures are averages over the fronts, so A's fix will have moved them a little.
