# Defense: Auto or Played

Status: ready to build. Joseph, 2026-12-25: "Defense can be auto or played". See docs/specs/m2-shorter-games.md.

About 10 of a game's 27 minutes (estimated) go to the other team's snaps. On Auto the average coach calls his defense and their possession plays out fast. Default: Played.

## What Auto answers

A request is **Auto's** when Defense is Auto, `state` is not null, `state.possession` is not `team`, and `state.phase` is `scrimmage` or `try`. Every other request is his.

| Request | Auto's answer |
|---|---|
| `defenseCall`, tries included | `coach.defenseCall`, as the path to that preset in the request's screens |
| `continue`: `theyLineUp`, `underReview`, `reviewResult` | `continue` |
| `penalty` | `coach.penalty` on the request's outcomes |
| `challenge` | `coach.challenge`: `throwFlag` or `letStand` |

So his: tosses and their results, his offense, kicks, tries and `runoff`, and their kickoffs.

**Timeouts** (changed 2026-12-25, docs/specs/m2-defensive-timeouts.md): when his defense is asked before the run-off, Auto first asks the coach whether to call a timeout. On every other request it never does.

## How it answers

- In the worker. New app messages, checked in `messages.ts`: `{ t: "autoAnswer", seq }` and franchise op `{ op: "autoAnswerUserGame", seq }`. Each builds the answer, then runs the existing answer path (log, step, save).
- Coach: `setup[team].coach`. State: `run.state` overlaid with `request.state`, through `toSituation`.
- Random stream: the first 16 bytes of SHA-256 of `auto-defense:<game seed>:<request seq>` as four big-endian uint32 words, into `Rng.fromState`.
- Challenge: `reversalRate` is the kind's `reversalPer10000 / 10000`. `valueSwing` is his `stateValue` after `applyPlay` of `closeCall.alternative`, minus the same for the ruled play. Never read the verdict.

## What shows

A **run** is a stretch of Auto answers. It ends at a request that is his, Halftime or Final, which open as today.

- **Pace:** wait 400 ms before answering `defenseCall` or `theyLineUp`, at every speed. Answer the rest at once.
- **Animation:** only a committed play whose `playMoment` has a banner or whose score changed, at the speed setting. The ruled play before a penalty, challenge or review isn't shown.
- **Field, score bug, clock:** cut to each committed play's state. "End 1st" clears at the next play. The two-minute warning shows as today and doesn't stop a run.
- **Desktop rail:** "Defense: Auto", the last play's short result, then keys `A Take over` and `S Speed` (in the top bar when there is no rail).
- **Phone:** the same two lines in the "This play" block. Play bar: Speed, Skip, Take over.
- Space and Skip only skip an animated play. Esc, L and M do nothing.

**Drive summary.** The step reply gains `endedDrive`: the other team's box score drive that step closed, else null. Keep the latest from a step answering an Auto request. Show it from the first calling screen after the run (not on Halftime or Final) until he answers a request himself. Auto-advance doesn't clear it.

- Label `{Nickname} drive`, text `7 plays, 48 yards, 3:12. Punt.` Singular `1 play`, `1 yard`. Result words: the game log's.
- Desktop: directly above the Last play block, which shows the last committed play.
- Phone, both orientations: in place of the Last play line. Tapping opens the Last play sheet, summary first.
- Phone fit steps never hide the summary (lead, 2026-12-25): it's his only account of a drive he didn't watch. Where the Last play line would be hidden, the summary shows as one line without its label, `{Nickname}: 7 plays, 48 yards, 3:12. Punt.`, and the field gives up the height.
- Replay replays the last committed play, or is off as today if its record can't be rebuilt.

## Switching

- **A** on the calling screen, during a play or in a run flips and stores the setting. Status: `Defense: Auto.` or `Defense: Played. You have it from the next dead ball.` Key repeats, overlays, replay mode and an open player card ignore it.
- **Take over** (phone play bar) does what A does.
- **Pause row 4** becomes `Defense`, note `Auto` or `Played`, flipping in place. Animation speed leaves Pause.
- **Settings** is full, so row 5 becomes `Game pace` and row 6 goes. Game pace: 1 Defense, 2 Auto-advance, 3 Animation speed, Esc Back.
- Description: `Auto: the average coach calls your defense and their possession plays out fast. Played: you call it. A switches it during a game.`
- To Played: cancel any wait; the first unanswered request is his.
- To Auto with an Auto request on screen: the run starts there (from Pause, on Resume).
- Controls: `A`, `Defense: Auto or Played`. Touch: `Take the defense back`, `Tap Take over while their drive plays out`. Desktop key line: `A Defense`.

## States

- **Auto fails** (a throw while choosing, or a refused answer): show him that request, status `Auto defense couldn't make this call. Make it yourself.` No retry. The setting stays Auto.
- **Resumed mid-possession on Auto:** the run continues after the wait. The resumed step carries the other team's drive when it's the latest one closed, and it shows if Defense is Auto, so a reload doesn't lose the summary.
- **Storage blocked:** lasts for the page, with the existing Settings line. **Missing or unknown stored value:** Played.
- **Hidden tab, or a window too small to play:** send no Auto answer until the game shows.
- **Reduced motion:** same waits; animated plays jump to the last frame.
- **Auto-advance:** Auto is checked first; his requests follow Auto-advance as today. Auto adds nothing to `deadBallSeconds` or `autoAdvanced`.
- **Accessibility:** no live message per play. When a run ends, one message: each animated play's usual text, then `{Nickname} drive: {text}`. A run never moves focus.

## Rejected

- A row on the first defense call screen: it already has seven choices.
- Auto on their kickoffs: that Continue is where a scoring drive's summary lands.

## Acceptance criteria

- **AD1** With no stored setting, Defense is Played and a seeded game's requests and events are unchanged.
- **AD2** Every request kind and `about.what`, for each possession and phase, has the owner given above.
- **AD3** Over 50 seeded games on Auto, every Auto path is legal, and `timeout` appears only on a `defenseCall` asked before the run-off.
- **AD4** The same seed and seq give the same answer after a reload, and the saved log replays to identical events.
- **AD5** Choosing an answer never moves the session's Rng.
- **AD6** Flipping only the verdict doesn't change the challenge answer.
- **AD7** `simCodeHash`, the data hash and `SAVE_SCHEMA_VERSION` are unchanged: no edits under `packages/sim`, `packages/shared` or the rules data.
- **AD8** On a fake clock, a `defenseCall` is answered at 400 ms, not 399, at 1x, 2x and Skip.
- **AD9** In a run, a 6-yard gain never plays; a touchdown, made kick, interception and turnover on downs each play once.
- **AD10** After their punt, his calling screen's summary equals the box score's drive, and the game log lists every play.
- **AD11** After their touchdown, Auto answers the try and the summary shows on the kickoff Continue. With Auto-advance at "Also skip my timeout chances", it shows on his next call.
- **AD12** After his defensive touchdown he gets the try, and the summary ends `Turnover.`
- **AD13** A or Take over during the wait sends no answer and shows that request; during an animated score, the next request shows.
- **AD14** A drive he finishes himself shows no summary.
- **AD15** A on a pending `defenseCall`, half-made or not, starts a run there.
- **AD16** Quick play and franchise pass AD10 and AD13; a reload mid-run resumes at the same request.
- **AD17** A failed Auto answer is sent once, then shows the request and status.
- **AD18** Hidden for 10 seconds, no answer is sent until the tab shows.
- **AD19** A half ending mid-run opens Halftime; the next calling screen shows the summary.
- **AD20** Pause has 7 choices, Settings 6, Game pace 4, each setting with a description.
- **AD21** At 375 x 667 the summary and play bar don't clip or overlap, and Take over is at least 44 px high.
- **AD22** A run with one touchdown makes one live message: touchdown, then summary.

Only tests pinning the old Pause and Settings rows change.

Open for Joseph's playtest: is 400 ms enough to take over?
