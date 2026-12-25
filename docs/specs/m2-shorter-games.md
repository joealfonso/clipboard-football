# Shorter games: where the time goes, and three ways to cut it

Status: settled 2026-12-25. Joseph: "Defense can be auto or played." So option A, as a choice: each player sets defense to Auto or Played. Quarters stay at 15 minutes. Build spec: docs/specs/m2-auto-defense.md. Owner: Joseph.

Joseph, 2026-12-25: "Make each game shorter." That can mean fewer plays or less waiting. The numbers below say which one pays.

## Result

A full game takes about 27 minutes: about 11 of animation and about 16 of calling plays. The animation is measured. The calling time is an estimate, because nobody has timed Joseph playing. Playing at 2x saves under 6 minutes, so the big cut has to come from calling fewer plays.

## Measured

`PACE_GAMES=300 PACE_DRAWN=10 PACE_QUARTERS=15,10,8 npx vitest run --config scripts/game/pace.config.ts`, league 2026, seeds 1 to 300, two average AI coaches. Counts are means over 300 games. Minutes are means over the first 10 games of each row, at 1x.

| Quarter | Plays | Your snaps | Their snaps | Kicks, tries, kneels, spikes | Animation, min | of which their snaps | Points, both teams | Busiest back's carries | Overtime |
|---|---|---|---|---|---|---|---|---|---|
| 15 min (now) | 163 | 68 | 67 | 28 | 11.2 | 4.7 | 43 | 27 | 3% |
| 10 min | 115 | 47 | 48 | 20 | 8.1 | 3.3 | 30 | 20 | 8% |
| 8 min | 96 | 39 | 40 | 17 | 6.7 | 3.0 | 24 | 16 | 8% |

Of the 11.2 minutes, 8.0 is the live play, 1.9 is lining up before the snap and 1.3 is the hold after the whistle.

## Options

The estimate assumes 8 seconds for an offensive call, 5 for a defensive call and 3 for a kick or a Continue. The range runs from a quick caller (5, 3, 2) to a slow one (12, 8, 4). Penalty choices, timeouts, challenges and halftime are not counted.

| Option | Minutes | Range | What it costs |
|---|---|---|---|
| Today | 27 | 21 to 36 | |
| A. Coach your offense, the AI runs your defense | 17 | 13 to 22 | You stop calling defense unless you take it back |
| A plus 2x and auto-advance | 13 | 9 to 18 | The same, and plays run fast |
| B. 8-minute quarters | 16 | 13 to 21 | Points and player stats drop by about 45% |
| B. 10-minute quarters | 19 | 15 to 25 | Points and player stats drop by about 30% |
| C. 2x and auto-advance on by default | 21 | 15 to 29 | Nothing new: both settings exist today, off by default |

**A. Coach your offense.** Their possession plays out at once and you get the result: how the drive ended, and any score or turnover shown. You can take the defense back at any dead ball. Your defense is called by the average coach, who called both sides in the calibration games, so full-game totals should hold. The rules data doesn't change. This is "Sim through part of a game", already approved for M3 (docs/ROADMAP.md) and C3 in docs/specs/m2-phone-polish.md.

**B. Shorter quarters.** You call both sides of a smaller game. It changes the rules data, every short game's box score needs a label, calibration stays on 15-minute games, and a franchise has to fix one length for all 32 teams. C5 in docs/specs/m2-phone-polish.md recommended against it.

**C. Less waiting.** The smallest build, and the smallest cut.

## Recommendation

A, with the 2x default left alone. It cuts about 10 minutes and keeps full-size stats, which the fun pass needs: a back with 27 carries is easier to care about than one with 16.

Where this is weak: defense is half the football. If Joseph likes calling it, A removes the wrong half and B is the better answer.

## To replace the estimate with real numbers

The app already logs seconds per call in the browser. On the Mac where he plays, in the browser console on the game's page:

`JSON.parse(localStorage["clipboard-football.log"]).deadBallSeconds`

It holds the last 500 calls.
