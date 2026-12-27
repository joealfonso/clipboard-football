# M5: Your quarterback is hurt (design)

Joseph: "Build the QB injury line". Changes "In the game" in m5-rosters-design.md for one player. Status: ready to build.

## Result

When your quarterback goes down, a line as big as the play result says so, and it stays on every calling screen until he is back or the game ends.

> **3 YARD GAIN.**
> **YOUR QB IS HURT. QB 8 IS IN.**

**User:** Joseph, playing fast. **Problem:** today's line is on one screen, in small type, and a backup lineman's reads the same.

- **Why it stays:** a line he can skip once has to still be there on the next screen. It also answers a question he has on every pass call: who is throwing?
- **Why that size:** it reads second, right after the result. Same type as the result (`type.resultShort`, `chalk`, caps by CSS), so nothing new is added and it can't pass for a touchdown banner.
- **How often:** less than once a season, and he is back the same game about half the time (arithmetic from the fitted rates, 65 snaps a game). That is why staying up is affordable. Untested: whether it gets old in the other half (QI12).

## The words

| When | On screen |
|---|---|
| He is hurt, a backup is in | Your QB is hurt. QB 8 is in. |
| His backup is hurt too, a third man is in | Your top 2 QBs are hurt. QB 5 is in. (The number is how many are out ahead of the man playing.) |
| The backup who was hurt returns first | Your QB is hurt. QB 8 is in. |
| Nobody healthy is left | No healthy QB is left. QB 12 plays hurt. |
| He comes back | The big line goes. Today's line shows once: QB 12 is back in. |

"Your guy" goes by his surname, as today: "Your QB is hurt. Okafor is in." Never a body part, and never how long: games out shows after the game.

## States

| State | What shows |
|---|---|
| Next calling screen, and every one after, defense and kicks included | The line, under the last result |
| Defense on Auto, or a skipped kickoff or punt | Nothing during it. The line is on the first screen that waits, under the drive summary on a phone |
| Hurt on a score, or the last play of a quarter or half | Banner, line score and Halftime as today, without the line. It is on the next calling screen |
| Play waiting on a ruling | Nothing about that play until it is settled. A line already up stays. A penalty that wipes out the play doesn't undo the injury |
| Plays hurt | Until 4 plays have followed his own latest injury, or longer if no screen has waited since he came in (Build notes) |
| Plays hurt, and he was already out before the game | The same line for as long as he plays: he never gets healthy during it |
| Hurt and back before any screen waited | Nothing, as today |
| Backup hurt on the same play the starter returns | Today's line only. The starter is in |
| Others hurt on the same play | Today's line under the big one, without your quarterback in its count |
| Reload | The same line as before the reload |
| Final, simmed games | No line. Week results give his games out |
| Other team's quarterback; older franchise; quick play | As today: the small line, and nothing for the last two |

## Where it goes

- **1280 and 375:** in the last play block, directly under the result, above today's injury line. 4 px above it. The board or field gives up the height as the screen opens, then nothing moves.
- **812x375, and any phone that hides the last play or shows the one-line drive summary:** the call sheet's note line, first in the injury text, in `type.note` 600 `chalk`. It keeps today's order there: after "Working...", a press's status and a save warning. While a finger holds a tile, that tile's note shows. The line's height already counts it, so no tile moves.
- **200% text:** full text scale. It wraps at spaces and is never cut or shortened.
- **Motion:** none, so reduced motion changes nothing.

## Screen readers

Said once, after the result, in today's words: "Quarterback 12 is hurt. Quarterback 8 is in." With nobody healthy: "Quarterback 12 is hurt. No healthy quarterback is left. Quarterback 12 plays hurt." Later screens don't announce it again, but the text is there to read. On phones the Last play button's name includes it.

## Build notes

- Work the line out from `g.injuries` (every notice so far) and `g.events`, in a pure function in lineup.ts. Not from `g.hurt`, which empties at the snap. That also makes a reload right with no save change.
- Walk your QB notices in order, returns before injuries within one play, because the list puts injuries first. Keep the order men came in (starter, then each replacement) and who is out. The man playing is the first one not out.
- **A man who plays hurt never gets a "back" notice.** The app can't tell when he is healthy again. So when `cameIn` is null, or is a man already out, he plays hurt, and who was out is forgotten. Show that line while fewer than 4 plays have followed his own latest injury, which can be earlier than the notice that brought him in, or while that notice is still in `g.hurt` (not yet shown). Four is the sim's shortest recovery (`returnDeadBalls`), so only a first showing can be out of date. Comment the 4 in lineup.ts.
- **Out before the game.** "Already out" includes your men who were out before kickoff. No notice names them: take them from the season view's hurt list (`TeamHealth`) when the game opens, a resumed one too. It doesn't change until the game is final. They miss the whole game, so for them the 4 plays don't apply.
- Leave your QB's notices out of today's line while the big line is up. Details and the game log don't change.
- The note line sits in a `role="status"` element that is rewritten as the highlight moves. Left there, the line would be read out again all game. Mark the drawn copy `aria-hidden` and keep a visually hidden copy outside the status element.
- m5-roster-injuries.spec.test.ts expects every line gone after one screen. Change that for your own QB only; every other check there stays.

## Acceptance criteria

- **QI1.** Your QB hurt with a backup in: the next waiting screen and every later calling screen show "Your QB is hurt. QB 8 is in." until his return notice.
- **QI2.** Each row of The words shows its exact text, including a third QB, and a backup returning before the starter.
- **QI3.** Plays hurt: the line is gone once it has been on a waiting screen and 4 plays have followed his own injury. A man out before the game keeps it while he plays.
- **QI4.** On his return the big line is gone and "QB 12 is back in." shows on one waiting screen.
- **QI5.** Another position, the other team's QB, quick play and a franchise without injuries draw exactly what they draw today.
- **QI6.** Request sequence, waits and key presses for a seeded game are the same as before. No change under `packages/sim`, `packages/shared` or the save.
- **QI7.** Hurt during an Auto run, on a touchdown, on the last play of a quarter, and on a play with a penalty choice: the line is on the first calling screen after, and not before the play is settled.
- **QI8.** Reloading on any screen where the line is up shows the same line.
- **QI9.** At 1280x800, 375x812 and 812x375, at 100% and 200% text, the line is whole, overlaps nothing, and no tile or board moves after the screen opens.
- **QI10.** It is `type.resultShort` `chalk` in the last play block, with no icon, chip or animation.
- **QI11.** The live message says the injury once. Moving the highlight on later screens never repeats it.
- **QI12.** Playtest: after a QB injury played with fast Space presses, Joseph can say who is at quarterback, and whether the line got old.

## Rejected

- **A banner or a chip on the field:** that is how good plays look, and it is gone after a second or two.
- **Until the end of the drive:** hurt on 3rd down, the drive ends on the next play and the line with it.
- **Big once, then small:** two forms to build, and the fast player sees only the small one.
- **The score bug or the "You're on offense" line:** phones have no room there, and drop those words first.

## For Joseph

1. **How long it stays.** Taken: until he is back or the game ends. Weak side: if he is out for the day, the line can be there for half the game. The other choice is to drop it after your next full drive.
2. **His number isn't in the line.** Taken: "Your QB" is quicker to read than "QB 12". Weak side: every other injury line has a number. Details and the game log have his name.
