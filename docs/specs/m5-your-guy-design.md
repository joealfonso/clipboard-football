# M5: Your guy (design)

Approved by Joseph, 2026-12-25 (docs/DECISIONS.md). Systems half, whose numbers this uses: docs/specs/m5-your-guy-systems.md.

## Problem and user

Joseph: "do a fun pass. It's just hard to connect and want to improve a player." The user is a franchise player in one season. Today no player is theirs.

Small gains don't show in results. At 90 in a star rating, star plays turn on. So the screens count down to 90 and never promise that a small gain is felt.

## Flow

Draft, recap, **pick your guy**, hub. Each week: train, play, see his line. At 90, his first star play is a moment.

**Challenge.** The weekly drill is a weak choice, because the rating closest to 90 is nearly always right. The real choice is who you pick. I'd still build it: one tap a week makes the gain yours.

One training adds 1 to a rating, so the countdown drops by one with every star drill.

## Screens

### 1. Pick your guy (new)

Opens once, from Start the season.

> **Pick your guy**
> Train him every week. At 90 in a star rating, star plays turn on.
>
> 1 D. Okafor, WR. Speed 86. 4 trainings to go.
> 2 to 5 (same form)
> 6 Full roster
> Esc Not now

- Seven choices, five decisions. Suggestions: starters who can reach 90 this season (80 to 89), those 3 to 8 trainings away first, so the wait lasts weeks.
- Full roster opens Roster, where Enter picks. Backups read "Backup. May not play." OL, LB and P are off: "no star plays at this position". QBs are off too: "quarterbacks can't train yet" (Joseph, 2026-12-25).
- You can change him any week. A team gets 10 points of training a season, whoever gets them, so switching gains nothing extra.

### 2. Hub

Row 6, the last free slot (now 7 of 7), and one line under last week's result:

> 6 Your guy: Okafor. 4 trainings to go. Ready to train.

> Okafor: 5 games, 31 catches, 402 yds. Star plays: 0.

### 3. Your guy (new, from row 6)

The countdown is the largest type.

> **D. OKAFOR**, WR, #22
> **4 TRAININGS TO GO**
> Speed 86. Star plays start at 90. Trainings left this season: 10.
>
> 1 Speed: 86 to 87. Star rating.
> 2 Hands: 81 to 82. Star rating.
> 3 Route running: 78 to 79. Too small to notice in a game.
> 4 Change your guy
> Esc Back

- Five choices, four decisions. The numbers shown are exactly what you get.
- Row 1 is the star rating closest to 90. Then the other star ratings under 90 from high to low, those already at 90, and the rest (Joseph, 2026-12-27).
- After a drill: "Speed 86, now 87. 3 to go." Its row reads "This week's training". You can switch drills until the week's first game.
- A drill that would put 90 out of reach this season says so on its row.
- At 90: "Speed 90. Star plays are on." (Lead, 2026-12-25: the line about a white star is gone, because the game draws no star.)
- If you play or sim without choosing, he repeats his last drill (the first time, his star rating closest to 90). Week results say "Okafor trained speed: 86, now 87."

### 4. In your games

**This reverses Joseph's ruling.** On 2026-12-13 he removed names because "everything is fake so names don't matter". This brings back one name, for one player, in franchise only.

- **Field:** his label reads "OKAFOR" instead of his number, whenever labels show. If the name would cover another player, his number shows.
- **Last play:** when the engine credits him, his part follows the result: "12 yard gain. Okafor catch." Also run, pass, sack, tackle, interception, kick.
- **Star play:** his plate says "OKAFOR" over "Speed 90", in place of "STANDOUT".
- **The first one:** the strip reads "First star play. Speed 90" and holds 1800 ms, like a touchdown. Space skips it.
- If his first comes in a simmed game, week results say "Okafor made his first star play." The moment waits for the first you see.

### 5. Roster, week results, trade

- **Roster:** a "Your guy" tag on his row; his season line above.
- **Week results:** his training and game lines.
- **Trade:** "Okafor is your guy. If this goes through, you'll pick another."

## States

| State | What shows |
|---|---|
| Nobody can reach 90 | "Nobody can reach 90 this season." Lists your five closest starters |
| Not picked, or old save | Hub row: "Pick your guy". If earlier stats are missing, his line starts "Since week 6" |
| Traded away | Hub row: "Okafor was traded. Pick your guy." His gains go with him |
| Bye week | Training works. No game line |
| Game or week in progress | Drills off: "finish this week's games first" |
| Already 90, or reaches it | "Star plays are on." Drills still work |
| 90 out of reach | "Can't reach 90 this season." replaces the countdown |
| Season's training used up | Drills off: "no training left this season" |
| Eliminated or season over | Drills off: "your season is over". His final line stays |
| Save fails | "Couldn't save the training." The old rating shows |

## Accessibility and phone

- The star and tag are never the only cue.
- Screen readers hear "Speed 87. 3 to go." after a drill, and his name in the result.
- At 375 px: one column, rows at least 44 px tall. Text wraps, never cut, to 200%.
- Keyboard and touch each complete the loop. Reduced motion: the first star play is still. No new color or gold.

## Rejected

- **Names for everyone:** more reversal than the loop needs.
- **Several projects:** splits attention.
- **"His training paid off":** false for small gains.
- **A forced weekly screen:** a chore.

## Needed from the sim, beyond the systems spec

1. Trainings to 90, and whether 90 is still reachable.
2. Whether his first star play has happened, and been shown.

## Acceptance criteria

- **YG1.** No screen exceeds seven choices or five decisions.
- **YG2.** Every drill's result equals the number shown before it.
- **YG3.** Taking the shown number of trainings in his closest star rating reaches 90; one fewer doesn't.
- **YG4.** No other player's name appears on the field or in the short result. In quick play, none does.
- **YG5.** His name is in the short result on every play that credits him, and no other.
- **YG6.** The first star play moment fires once, only on an engine standout, and survives reload. Known exception (lead, 2026-12-25): it can fire again if he quits the game he saw it in, because that game is simmed instead. Storing it would need another save field.
- **YG7.** His season line equals the sum of his game lines.
- **YG8.** A week simmed without choosing trains him exactly once, while trainings are left.
- **YG9.** Every state fits 375 and 1280 px, nothing cut at 200% text.
- **YG10.** No copy links a gain to a result.
- **YG11.** After five weeks Joseph can name him and his distance to 90 without looking. If not, the loop failed. (Untested assumption: a name and a countdown make you care.)

## Decisions for Joseph

1. **Bring back one name?** Yes. Otherwise he is one of 22 numbers.
2. **Repeat the last drill if you forget?** Yes. The alternative is losing the week.
3. **Use the hub's last row?** Yes. The next feature must then replace something.
