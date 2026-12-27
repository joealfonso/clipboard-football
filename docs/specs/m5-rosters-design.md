# M5: Depth chart, injuries, stamina (design)

Approved by Joseph on 2026-12-25 with the recommended answers (docs/DECISIONS.md, M5). Systems half: m5-rosters-systems.md. Fits around PR 53 (Your guy), also not approved.

## Result

No new screens. Roster gains two keys, and existing screens gain a few lines. The game never asks him to fix a lineup.

**User:** Joseph, playing one franchise season. **Problem:** backups never play, nobody gets hurt, and he can't choose who starts.

**Untested assumption:** he will rarely change the order, because automatic already plays the best man. RD11 tests it.

## Roster

Read first: who is out, then the order, then ratings.

```
Pos  Depth                  #   Name       OVR  Snaps  SPD ...
RB   Out 3 games            22  A. Cole     84
RB   1st   Your order       31  T. Nash     74   65%
RB   2nd                    28  J. Smith    77   30%
RB: your order. A goes back to automatic.
1 Unit   Enter Player card   M Move up   A Automatic   Esc Back
```

Five choices, two decisions.

- **M Move up** swaps the highlighted man with the one above, at his position. The highlight follows him. "J. Smith is now 1st at RB. T. Nash is 2nd."
- **A Automatic** puts that position back to best overall first. No confirm: it is quick to redo.
- "Your order" marks a position he changed. Otherwise the status line reads "RB: automatic, best overall first."
- **Depth** reads 1st, 2nd, 3rd. "Starter" goes, here and on Trade: a third tight end would say "Starter" and play about 14% of snaps (measured).
- **Snaps** is his expected share, to the nearest 5%. Help line: "Snaps: about how much he'll play."
- An injured man keeps his place, and the next man plays until he's back.

**Player card:** Previous, Next, Move up, Automatic, Back (five choices, two decisions). The keys repeat here because a tap on a roster row opens the card. It adds a Stamina bar, "Plays about 65% of snaps", and "Out 3 games" when hurt. Stamina's help: "Higher stamina keeps him on the field longer." Nothing says a tired player will look worse.

Other teams' rosters show the same facts without M and A.

Team and unit averages, here and on Pregame, count the men who will play this week.

## Hub

Row 3's note: "3 out, 1 starter", or "1 plays hurt, 2 out". Blank when everyone is healthy.

## In the game

Substitutions happen with no notice. The lineup drawn before the snap is the one that plays.

An injury is one line under the last result, on the calling screen, in `type.note` `chalk`:

> **6 YARD GAIN.**
> RB 22 is hurt. RB 31 is in.

- **Other side:** "Their CB 24 is hurt. CB 30 is in."
- **Return, your team only:** "RB 22 is back in."
- **PR 53's player:** "Okafor is hurt. WR 84 is in."
- **How long:** until he calls the play. If the app skips that screen (a kickoff, a punt), it waits for the next one that stops. No timer, extra key or pause.
- **How often:** about four lines a game (arithmetic from measured rates).
- **Several at once:** one line per team. "RB 22 and OL 71 are hurt. Details has the rest."
- **Space:** the board gives up the line's height when the screen opens, then nothing moves. On phones that hide the last play, the call sheet's note line carries it, after any press status or save warning.
- Details and the game log give names, as now. Games out shows after the game.
- **Your own quarterback** stands out and stays up longer: docs/specs/m5-qb-injury.md. It replaces "until he calls the play" for him alone.

Simmed games show no notices. Week results carry them, and any injury on a game's last play.

## Week results

Up to two lines under your game, after PR 53's, longest absence first:

> Hurt: A. Cole, RB, out 3 games. J. Dane, CB, out 1 game. 2 more on your roster.
> Back: T. Ruiz, S.

Players who came back in the same game, and other teams' injuries, aren't listed.

## Trade

An injured man reads "Out 3 games" in both rosters. In the offer: "A. Cole, RB 84. Out 3 games. Worth less until he's back."

## Your guy, hurt

He can't get hurt while he is your guy (Joseph, 2026-12-25). His screen says so once: "He can't get hurt while he's your guy." The states below apply only when you pick a man who is already hurt, and to everyone once protection is turned off.

- **Hub row 6:** "Your guy: Okafor. Out 2 games. No training."
- **His screen:** "OUT 2 GAMES" replaces the countdown. Under it: "Still 4 trainings to go. He trains again when he's back." Drills are off: "he's hurt". Change your guy stays on.
- If he has to play hurt, both say "Plays hurt" instead.
- If lost weeks put 90 out of reach, PR 53's line shows: "Can't reach 90 this season."
- Healthy, his screen adds "Plays about 65% of snaps", because he will sit some plays.

## States

| State | What shows |
|---|---|
| Already 1st | M off: "already first" |
| Position not changed | A off: "already automatic" |
| Only one man there | M off: "no one else at K" |
| Game in progress | M and A off: "finish or quit your game first" |
| Eliminated, or season over | M and A off: "your season is over" |
| Moved above an injured man | "No change until A. Cole is back." |
| Too few healthy | Depth: "Plays hurt". Status: "Only 2 healthy safeties, and 3 play. He plays below his ratings." |
| Out past his last possible game | "Out for the season" |
| Injured man traded | He leaves with his injury. The order closes up |
| Bye week | Games out doesn't drop |
| New player, your order | Goes above the first man he outrates |
| Loading | "Loading the roster..." M and A off |
| Save fails | "Couldn't save the order." The old order shows |
| PR 53's Full roster picker | Enter picks. M and A are not drawn |
| Old franchise, or a switch is off | That part is not drawn |

## Access and phone

- Keyboard and touch each do everything. On touch: tap a row, then Move up on the card. Targets are 44 px.
- At 375 px the table keeps Depth, Name, OVR and Snaps. If that overflows, each row takes two lines (existing rule).
- At 200% text everything wraps and nothing is cut.
- Injury is always words. No red, icon or new color.
- Screen readers hear "Running back 22 is hurt. Running back 31 is in." after the result, and M's sentence after a move.
- Nothing here animates, so reduced motion changes nothing.

## Rejected

- **A depth chart screen:** Roster already lists the order, and the hub is full.
- **Drag to reorder:** needs a second method for keyboards.
- **Move down:** moving the next man up does it.
- **Reset the whole team:** one key would wipe several choices.
- **A warning before Play:** automatic has already filled the spot.
- **A banner or pause for an injury:** stops the game with nothing to decide.
- **Severity words:** "Out 3 games" says more than "long".
- **A tired mark on the field:** the effect is too small to see.

## Needed from the sim

1. Per position: the order, whether it is his, and each man's expected snaps.
2. Move up and automatic commands, with typed refusals.
3. Per player: stamina, games out, out for the season, plays hurt.
4. Per game: each injury and return, with the play, side, who left and who came in. The same after a resume.

## Build slices

| Slice | Screens |
|---|---|
| A Depth chart | Move up, Automatic, "Your order", 1st and 2nd wording |
| B Rotation, stamina | Snaps, Stamina, his snaps line. PR 53's "Backup. May not play." becomes his snaps |
| C Injuries | Out, Plays hurt, hub note, game line, week results, your guy hurt |
| D Trades | Out in rosters and offer |
| E Turn-on | No new screens. Playtest |

## Acceptance criteria

- **RD1.** No screen exceeds seven choices or five decisions.
- **RD2.** M swaps exactly two places. A restores the order an unedited position would have.
- **RD3.** The next game fields the order shown, minus men who are out.
- **RD4.** Shown snaps match the sim's expected share, to the nearest 5%.
- **RD5.** Every notice shows on the next screen that waits and leaves at the snap. It adds no key press and no delay.
- **RD6.** Notices hold positions and numbers only, except PR 53's player.
- **RD7.** Week results, hub, Roster, card and Trade agree on games out.
- **RD8.** No copy names a body part, or links stamina to a result.
- **RD9.** Every state fits 375 and 1280 px, with nothing cut at 200% text.
- **RD10.** Keyboard alone and touch alone each change a starter and undo it.
- **RD11.** Playtest, one season: Joseph can say who replaced his last injured starter. Count order changes and missed notices.

## Decisions for Joseph

1. **Can your guy get hurt?** Settled: not for now. The reason: a long injury can end the chase, with no next season. A starting receiver would miss games in roughly one season in four (arithmetic from the measured rates).
2. **Should an injury stop the game?** No, one line. Weak side: he may miss his quarterback going down.
3. **Show the other team's injuries?** Yes, they explain who he is throwing at. Weak side: about two thirds more lines.
4. **Show snaps as a number?** Yes. It is where stamina and depth visibly matter. Weak side: one more column, and no game matches it exactly.
5. **An off switch for injuries?** No, Settings is full at seven. Weak side: if he hates them, he is stuck for that franchise.
