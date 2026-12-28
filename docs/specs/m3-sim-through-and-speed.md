# M3: sim ahead, and more speed steps

Status: approved by Joseph, 2026-12-25, with the recommended answers to both questions and the Defense row moving into Sim ahead. Written 2026-12-25 against commit 997bee8. Approved in docs/ROADMAP.md (Joseph, 2026-12-13): "Sim through part of a game" and "More speed steps".

## Goal

For Joseph, playing on a laptop or phone: hand every call to the coach for a stretch of a game, then take back over. And run the plays he does watch faster than 2x without skipping them.

A **stretch** is the part of a game handed over. "Designed" marks a number that is chosen, not fitted.

## Not in this spec

- Coordinators or coaching styles. The caller is the average coach, read from `setup[team].coach`, so coordinators take over the calls when they exist (docs/specs/m3-recommendations.md).
- Shorter quarters, a typed stop time, or stop rules the player sets.
- Simming part of an AI team's game.
- Changes to play outcomes, `packages/sim`, `packages/shared` or the save format.

## What exists

- **Defense on Auto** (PR 53, docs/specs/m2-auto-defense.md) already does half of this. The worker answers a request for the player (`autoDefenseAnswer`), each answer is saved, and the app plays the run out, cutting past ordinary plays. It covers only the other team's scrimmage snaps and tries.
- **The save** is the seed plus the answer log. Auto's answers are logged like the player's own.
- **Speeds** are 1x, 2x and skip, hardcoded in several files under packages/app/src/ui.

**Decision: a stretch is Auto with every request in scope.** Same answer function, random stream, messages, run and Take over. Rejected: letting the engine play both sides for the stretch. It would need a marker in the log, a save change and a sim change that makes every game in progress "older".

### Measured: do these answers play like the average coach?

A throwaway script (not in the repo) played 4,000 games, league 2026, seeds 1 to 4,000, standouts and close calls on. Each was played once headless and once with one team answered request by request as below, except that it never challenged and used a different random stream.

| Per game | Headless | Answered |
|---|---|---|
| Win rate of the answered team | 0.500 | 0.505 (standard error 0.008) |
| Its points | 21.7 | 21.4 |
| Its timeouts | 3.4 | 1.8 |
| Plays, both teams | 162.7 | 161.1 |

No answer was refused. The timeouts are the known gap: the defense is asked after the clock has run, so it can't save time with one. Over whole games no cost to winning showed. The cost when trailing late wasn't measured (B5).

## Design: the stretch

### Choosing one

Pause row 4 becomes **Sim ahead**, which opens:

| Key | Row | Ends at the first request where |
|---|---|---|
| 1 | End of this drive ("End of the next drive" with none open) | a drive by either team has closed since the start, and no try is pending |
| 2 | End of the 2nd quarter (the current period's name) | the period has changed, or the overtime toss is up |
| 3 | End of the half | the 3rd quarter has begun. Off after halftime: "use the quarter or the game" |
| 4 | End of the game | none: it runs to Final, through overtime |
| 5 | Defense: Auto or Played | (the setting Pause row 4 holds today) |
| Esc | Back | |

That is six choices, and Pause stays at seven. Defense moves here because Pause and, once Sound lands, Settings are both full. A still flips it in a game, and Game pace still has it. Keyboard: Esc, 4, then a number. Phone: the same rows by tap, through Menu.

Picking a row closes both sheets and starts at the pending request, dropping a half-made call. Sim ahead is off, with a reason, before the opening toss is settled ("after the coin toss"), at halftime until he continues ("start the second half first") and once the game is final ("the game is over").

### Who answers

During a stretch the coach answers **every** request. Outside one, Auto's ownership is unchanged. Order: stretch, Auto, Auto-advance, the player.

| Request | Answer |
|---|---|
| Those Auto answers today | unchanged, for the same seed and seq |
| `offenseCall` | `coach.timeout` first when legal, then `coach.offenseCall`. If the drive's tempo isn't Normal, it is set to Normal first |
| `try` (his) | `coach.specialTimeout`, then `coach.offenseCall` |
| `kickoff` (his) | `coach.specialTimeout`, then `coach.onside` when legal |
| `runoff` | the timeout when legal and `coach.runoffTimeout` says so |
| `penalty`, `challenge` on his snaps | as Auto does on theirs |
| `overtimeToss` | `receive`, the designed default |
| any `continue` | `continue`, never a timeout |

Each answer depends only on the game, its seed and the request's seq. So reloading can't re-roll a stretch, and simming four drives one at a time gives the same game as simming them together.

### What he sees during it

As a run on Auto, with these differences:

- **Pace:** wait 50 ms before each answer (designed), not 400. That is about 9 seconds for a whole game plus the plays shown. Browser and save time aren't measured (C8).
- **Shown:** plays with a banner or a score change animate at the speed setting; the rest cut. The measured games had about 16 scores and turnovers each, so a whole game shows roughly a minute at 1x (estimate).
- **Rail, or the phone's "This play" block:** "Simming to the end of the half", then the last play's short result.
- **Halftime** opens only when the stretch ends there.
- **Keys:** A Take over, S Speed, Space Skip. Phone play bar: Speed, Skip, Take over. Esc, L and M do nothing, as on Auto.

**Take over** ends the stretch: the first unanswered request is his. It doesn't change the Defense setting. If that request is Auto's, the Auto run carries on and Take over then works as it does today, but a press within `touch.rowGuardMs` (300 ms) of the stretch ending does nothing, by key or touch, so a double tap can't flip Defense (ruled 2026-12-27).

### After it

- He lands on the next call, Halftime or Final, whichever the stretch reached.
- On the calling screen the drive summary's slot shows the stretch until he answers a request or a play runs after it. Its plays and points are out of date by then, so the summary of the drive Auto played takes its place (ruled 2026-12-27). One drive: the drive summary, for either team. Otherwise label `Simmed`, text `42 plays. Herons 10, Otters 3.`, the points being those scored in the stretch.
- The box score, player stats, game log, drives and win probability chart include every simmed play and don't mark it as simmed. Marking would need a save change.
- Same call and Earlier call offer the coach's last calls, because those are the calls the team made. Seconds per call aren't logged for simmed calls.

### Saves

Every answer is saved as it is taken, in quick play and franchise. A reload resumes at the last saved answer with the calls back in his hands; the stretch doesn't restart. The summary line is lost.

### Franchise

The 2026-12-06 rule (Decision 14 in docs/specs/m4-franchise-screens.md) kept Sim off during a game because it sims from kickoff, so a losing player could re-roll. Simming from where he stopped keeps the score, so the reason is gone.

- In the game, Sim ahead works as in quick play. Final hands in the result as today.
- On the hub with a game in progress, row 2 turns on: `Sim the rest of the week` (or `round`), note `your game goes on from where you stopped`. The worker finishes his game with the same answers and shows nothing, then sims the others.
- A game in progress is never simmed from kickoff by this row. If finishing it fails, it stays in progress at its last saved answer, the others aren't simmed, and the status line says so.
- `Quit this game` is question 2.

## Design: speed steps

- Steps: **1x, 2x, 3x, 4x, 6x, skip** (3x, 4x and 6x designed, for the visual pass to settle). S, the phone's Speed button and Game pace cycle through them in that order.
- They live in `data/ui/motion.json` as a required `playSpeeds` block (`steps` and `holdCap`; `speed` there already means player speeds), with the version raised. No step is written in code.
- The line-up and the live play run at the step. **Holds after the whistle, banners included, never run faster than at 2x** (designed cap). At 6x a touchdown banner would last 300 ms, too short to read.
- 1x, 2x and skip don't change. Skip keeps its full banner hold, so a touchdown can take longer on skip than at 6x.
- Replay and the draft's Picks in beat run at the step. Replay on skip stays at 1x.
- A stored speed that isn't a step reads as 1x.

Estimate from the measured 11.2 minutes of animation a game (docs/specs/m2-shorter-games.md): 5.6 at 2x, 4.0 at 3x, 3.1 at 4x, 2.3 at 6x.

**Cost to know before merging:** motion.json is part of the save's data hash. Any edit to it makes a quick game in progress "older" and restarts a franchise game in progress from kickoff. Settle the values before release, or first take `data/ui` out of that hash as its own change.

## Milestones

Each ships alone. A doesn't depend on B to D, which go in order.

### A. Speed steps

| # | Criterion | Fails when |
|---|---|---|
| A1 | From 1x, six presses of S visit 2x, 3x, 4x, 6x, skip, 1x. The Speed button and Game pace give the same order. | Any order differs |
| A2 | On a fake clock, 1x, 2x and skip end each fixture play at the same ms as before this change. | Any ms differs |
| A3 | At each step k, line-up plus live play takes its 1x time / k, within one frame. The hold takes its 1x time / min(k, 2). | Either is off |
| A4 | At 6x, a run-off, snap, first down, touchdown and turnover each fire their callback once, and the last frame equals 1x's. | One is missed or doubled, or the frame differs |
| A5 | Pressing S mid-play changes that play's speed without moving the ball back. | The timeline jumps back or restarts |
| A6 | motion.json is refused with a missing block, steps out of order, a step under 1, or no 1 or 2. | A bad file loads |
| A7 | A stored "4x" survives a reload; "5x" reads as 1x. | Otherwise |
| A8 | At 320 px and 200% text, Speed, Skip and Take over don't clip and are at least 44 px high. | Any clips or is smaller |

### B. The coach answers every request (worker)

| # | Criterion | Fails when |
|---|---|---|
| B1 | 200 seeded games answered from the toss's end to Final: every path is legal and every game ends. The set includes an overtime toss, a run-off, a challenge and a penalty on his snap. | A refusal, a throw, or a kind never seen |
| B2 | Each game's saved log replays to identical events. | Any event differs |
| B3 | For requests Auto owns, answers equal today's for the same seed and seq. Auto still refuses requests it doesn't own unless a stretch asks. | Either changes |
| B4 | Choosing an answer never moves the session's Rng, and flipping only a challenge's verdict doesn't change the answer. | Either happens |
| B5 | Headless report, 4,000 games: win rate within 0.02 of headless, points within 1.0 (designed bounds). It also reports win rate from states trailing by 1 to 8 with under 4 minutes left, against headless from the same states. | A bound is missed. The late figure is reported, not gated; over 0.03 worse goes to Joseph |
| B6 | After Hurry up, the coach's first offensive answer sets Normal. | The tempo stays |
| B7 | `simCodeHash`, the data hash and `SAVE_SCHEMA_VERSION` are unchanged. | Any changes |

### C. Sim ahead in quick play

| # | Criterion | Fails when |
|---|---|---|
| C1 | From starts on his ball, their ball, a kickoff and a try, in quarters 1 to 4 and overtime, each row ends at the request its definition names. | It ends early or late |
| C2 | Simming drive by drive to Final gives the same event log as End of the game from the same request. | The logs differ |
| C3 | Take over during a wait sends no answer and shows that request; during an animated play, the next request shows. Defense is unchanged. | An extra answer goes out, or the setting flips |
| C4 | With Defense on Auto, a stretch ending on their snap goes into an Auto run with its 400 ms wait. | It stops, or keeps the 50 ms pace |
| C5 | A reload mid-stretch resumes at the last saved answer, on his call. | Answers are lost, or the stretch restarts |
| C6 | End of the half opens Halftime. End of the game from the 1st quarter doesn't, and ends on Final with the win probability chart. | Either is wrong |
| C7 | The line's play count and points equal the event log's between start and end. The box score equals the one computed from the log. | Any number differs |
| C8 | On Joseph's Mac in Chrome, a whole game takes at most 20 s beyond the animated plays (designed budget), in quick play and franchise. Logged in docs/PERF.md. | Over budget |
| C9 | Keys alone and touch alone can each start, take over from and finish a stretch. No screen has over seven choices. | Either can't, or a screen has eight |
| C10 | A failed answer ends the stretch and shows that request with `The coach couldn't make this call. Make it yourself.` It isn't retried. | It loops or hangs |
| C11 | A hidden tab sends no answer until it shows. A stretch makes one live message, at its end. | Either breaks |
| C12 | Each off state in "Choosing one" shows its reason. | A row starts a stretch there |

### D. Franchise

| # | Criterion | Fails when |
|---|---|---|
| D1 | C1, C3, C5 and C6 pass in a franchise game. | Any fails |
| D2 | From one mid-game save, the hub's row 2 and End of the game give the same digest, box score and win probability series. | Any differs |
| D3 | After the hub's row, every event up to the resume point is unchanged and his game is final before the others start. | The score resets, or the order is wrong |
| D4 | A forced failure leaves his game in progress at its last saved answer, with the other games unplayed. | The game is dropped or restarted |
| D5 | A playoff game does the same with "round", and a tie goes to overtime until someone wins. | A tie stands, or the wording is wrong |

**Playtest gate:** Joseph plays one franchise week on his phone, simming one drive and one half. Ask: could you tell what happened? Did 50 ms leave time to take over? Did you miss Defense on the pause menu?

## Locked, and likely to change

- **Locked:** answers go in the ordinary log; one answer function shared with Auto; every answer saved; the four stretches the roadmap names.
- **Likely to change:** the 50 ms wait, the speed steps, the 2x cap on holds, wording and row order (designer).
- **Docs to update when built:** DESIGN.md (rail, play bar, speeds, Pause), Decision 14 in m4-franchise-screens.md, DECISIONS.md, and tests that pin Pause row 4, the hub's row 2 and the motion.json version.

## Questions settled (Joseph, 2026-12-25: each recommendation approved)

1. **Should a stretch stop early for a big call, such as 4th down in their half or the two-minute warning?**
   Recommended: no. It ends where you said, and Take over is always there. Weak side: the coach can make a game-deciding call before you react. If that stings, stop only in the last two minutes of a one-score game.
2. **Should "Quit this game" in a franchise finish from where you stopped, instead of replaying from kickoff?**
   Recommended: yes, renamed "Finish it for me". Today a player who is losing can quit and take a fresh result from kickoff, which this feature otherwise closes. Weak side: it changes the rule you approved on 2026-12-12, and a game you've wrecked can no longer be thrown away.
