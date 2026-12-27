# M4: Franchise screens

Status: revision 3, 2026-12-12. Owner: Joseph. Author: designer. Branch: m4/franchise-screens (from m2/playable).

Companion to docs/specs/m4-franchise-core.md ("the core"), which owns the systems: the league, the pool, the draft rules, the AI, trades, the schedule, standings and playoffs. The core is built (packages/sim/src/franchise, types in packages/shared/src/franchise.ts, the worker side in packages/app/src/engine/franchise.ts and its messages in packages/app/src/engine/protocol.ts). This file owns flows, screens, states and interaction. Each screen ends with a "Needs from the sim" list naming the exact core function, type or worker message it reads, or "app-side: derived from X". Where the two disagree on a number or a rule, the core wins and this file is corrected.

On phones, docs/specs/m2-phone-layout.md rules: its screen table (Every screen) and "Chunk 6 as built" (2026-12-25).

Final means decided here, change only with a reason. Open means waiting on art-director or a measurement in the build. Nothing here waits on Joseph (Settled 2026-12-06 and Settled 2026-12-12, at the end).

## Changes in revision 3

On 2026-12-12, after the headless playtest (docs/M4_SCREENS_PLAYTEST.md, findings 2 to 4), Joseph settled three screen changes (docs/DECISIONS.md, "Settled 2026-12-12: M4 screens playtest calls and pending approvals"). Everything else in revision 2 stands. No sim, shared type, zod schema, save or worker change.

- Draft room: the All tab leaves out kickers and punters. They stay on the K and P tabs and on the Targets tab when marked. The All tab still sorts by overall. Auto-pick and auto-draft are unchanged: they read the whole legal pool, so A can still take a K or P from the All tab. Amends assumption 2, the board, the tab strip, the empty states and FR8; adds FR25.
- Auto-draft: "Auto-draft the rest" runs at Skip pace whatever the Animation speed setting. One request, a working line, then the recap. No beat, so no Space to stop it; the confirm is the guard. The Picks in beat between hand picks is unchanged. Amends Decision 4 and settled O1 for auto-draft only, F5b, F5c2, the states table and FR10; adds FR26.
- Trade meter: your side keeps its signed number and bar. The partner's side shows a word, "They gain", "They lose" or "No change", with no number and no bar, on screen and to assistive tech. The answer sentences after Propose no longer print the partner's number either. The FR18 log keeps the number, since it is never shown. Amends N1, F10, A7, the accessibility baseline and FR20; adds FR27.

## Changes in revision 2

Revision 1 (2026-11-23) was written before the core was built. Revision 2 reconciles every screen with the built core. On 2026-12-06 Joseph answered "go with the recommendations" (docs/DECISIONS.md, "Settled 2026-12-06: M4 franchise screens reconciliation"). What changed:

- Every "Needs from the sim" list names the core function, type or worker message it uses.
- Four worker additions, each minimal, in "Worker additions" below. No shared type, zod schema or save change.
- Contradictions C1 to C12 with the core are fixed in the screens (the core wins). Each fix is marked "(C n)" where it lands.
- "Start the season" and "Continue" after a week are navigation, not commands. The trade meter shows each team's whole-roster value change. The bracket says "To be decided". The trade partner list drops "Needs". Copy says "Seed".
- The Franchise menu (Esc from the hub) is in the screen table and the cap test.
- The open questions for Joseph are answered and listed under "Settled 2026-12-06".
- A build order in four slices, with an art-director review gate after the draft room.
- The open M4 findings in docs/DECISIONS.md ("Open: M4 franchise findings for Joseph") stay unfixed. They appear here only as notes where a screen shows them, and the playtest questions go into FR18's log.

## Problem

Joseph, 2026-11-23: "franchise mode: there is a global draft to create teams. snake format. the ui should track your positions, their ratings, how many are still needed. the avg rating. other team's ratings if needed. use madden and other games as examples. allow trading. model everything off of the nfl with amount of games and playoffs".

What exists today, from the code: the main menu has Quick play, Continue, Settings, Controls (`titleScreen` in packages/app/src/ui/screens.ts). A game is one random matchup. There is a read-only roster screen by unit (`rosterScreen`), a player card overlay with rating bars (`card.panel`, `bar` in dom.ts), a face-off band, a box score and a line score. The franchise core runs headless behind the worker. There is no league screen, no table denser than the roster, no draft room, no trade screen and no season screen.

The hard part is the draft. The roster is 53 players (`RosterConfig.rosterSize`), so the draft is 53 rounds and 1,696 picks (`DraftView.rounds`, `DraftView.totalPicks`), of which the user makes 53. The user has to answer the same question 53 times ("who do I take now?") without losing track of what the team still lacks, and without the screen turning into a spreadsheet.

Two things in this request pull work forward from later milestones in docs/ROADMAP.md: a read-only roster with depth (M5) and player-for-player trades (M6). The roadmap should be updated by the lead; this file does not edit it.

## User

No personas exist (docs/research/personas/ is missing). Same working assumption as the M2 specs: Joseph and players like him. Keyboard first, landscape laptop, knows football, has played management games in the genre.

Assumptions that carry decisions, each with its test:

1. **He drafts the early rounds by hand and wants to hand off the tail.** This is why Auto-pick shows its pick before you press it, why targets exist, and why "Auto-draft the rest" is two keys away at every pick. Test: FR18's log records the round of his first auto-pick, the round where he hands off (if he does) and the wall-clock time of the draft. If he hand-picks more than 30 rounds and says it dragged, the next step is a bigger batch tool, not a faster reveal.
2. **He chooses by overall first and by need second, and a kicker's overall is not comparable to a receiver's.** This is why the board opens sorted by overall across every position except kicker and punter, and need shows as a word on each row instead of as the sort. Amended 2026-12-12: revision 2 put K and P on the All tab, and the headless playtest found a K or P was the top legal row at the user's first pick in 39 of 40 seeds (4.75 of the top 10 on average; docs/M4_SCREENS_PLAYTEST.md, finding 2). A specialist's overall is on his own scale, so "sorted by overall" across all eleven positions pointed him at the wrong player. Joseph's call: the All tab leaves out K and P, which keep their own tabs. Test: FR18 counts position-tab changes per pick and the round of his first K and first P pick. If he filters on most picks, the board should open on his thinnest starting position. If he never opens the K or P tab before the draft forces it (`everyPickMustFill`), the All tab is hiding them too well.
3. **After a snake draft the 32 team averages sit close together.** A snake is built to even teams out. This is why every average carries a league rank and one decimal (`TeamSummary.averages` are one decimal). Test: the build logs the min, max and spread of team and unit averages for seed 2026 after an all-AI draft, in the PR. If the spread of a number is over 5 points, drop its decimal.
4. **A wrong pick is rare and cheap enough that a confirm on every pick costs more than it saves.** 53 confirms to stop a handful of slips. This is why Enter drafts at once, with a guard only on unusual picks (Decision 6). Test: FR18 asks whether he ever drafted the wrong player. There is no undo (settled O3); if wrong picks show up, that is a new decision for Joseph.

## Decisions

1. **Franchise screens are menu mode, in a wider frame.** They run while `game === null`, so the score bug and the field stay hidden, as the main menu spec decided. Why: there is no play to show. The draft room, trade and league screens need more width than the 1,040 px menu frame, so they use a dashboard frame (Proposed DESIGN.md additions, A1). Rejected: reusing the game layout with the field column empty, which the main menu spec already removed once. Final.

2. **One sheet per screen still holds.** In the draft room the board (the list you choose from) is the sheet. The roster tracker and the player detail sit on the stage as type, with no surface. Why: DESIGN.md principle 6, and the banned "stacks of same-weight rounded boxes". Three cards side by side would make the three regions equal, and they are not: one is the decision, two are reference. Rejected: a tiled dashboard of cards, the common pattern in the genre and in docs/research/2026-11-15-dribbble-ui-trends.md, because the design language spends surfaces on the one place you choose. Final.

3. **The draft has two beats, like the game's calling and play screens.** "Your pick": the board is live and the draft waits on you with no pick clock. "Picks in": the picks made since yours are revealed in the sheet, newest on top, and you watch or skip. Why: DESIGN.md principle 9 says nothing moves while you read a menu, so the pool must not reshuffle under the cursor. The game already teaches this rhythm (choose, watch or skip, choose). Rejected: one screen where AI picks roll while the board stays live, which needs pause, skip, filter, sort, target and compare all at once (over the seven) and moves rows while you read them. Rejected: a countdown pick clock. The draft is turn-based, so a clock that pressures nothing is a fake, the same reason DESIGN.md has no play clock. Final.

4. **The reveal is bounded and follows the existing Animation speed setting.** At 1x each pick in the gap shows for `draft.revealMs` (200 ms), and the whole beat never runs longer than `draft.revealMaxMs` (6000 ms): the per-pick time shrinks to fit. At 2x both halve. At Skip, or with reduced motion, there is no beat: you land on your next pick with the digest line. Both values live in data/ui/motion.json. Why: no new control on the screen, and a draft of 53 rounds is never slower than the player chose. Rejected: a separate draft-speed control (an eighth choice in the room). Final (settled O1). The two values may be tuned after the playtest, in data only.

   **Amended 2026-12-12 (auto-draft only).** "Auto-draft the rest" runs at Skip pace whatever the Animation speed setting and with or without reduced motion: no beat, one request, then the recap (F5b, "Auto-draft"). The Picks in beat between your own hand picks keeps the setting's pace as above. Why: the playtest measured a full auto-draft at 337 s at 1x, 179 s at 2x and 2.2 s at Skip, and the only fast path was to find Settings, Animation speed, Skip (docs/M4_SCREENS_PLAYTEST.md, finding 3). A player who hands off the draft has said he doesn't want to watch it, which is assumption 1. The beat between hand picks stays because there you are still drafting and the picks since yours are what you read before your next one. Rejected: a faster auto-draft beat (still minutes, for up to 1,600 picks nobody reads); per-round batches at Skip pace with a progress count and a stop key (each batch reply froze the page 650 to 780 ms in the playtest, so up to 53 batches would turn about 2 s into up to about 40 s of stutter, to offer a stop the player would have about 2 s to use).

5. **Targets, not an ordered queue.** T marks or unmarks the highlighted player as a target (`setTarget`). A target shows a filled diamond and the word "Target" in its row, the Targets tab lists only targets still available (`DraftView.user.targetsAvailable`, kickers and punters included), the digest says which targets were taken, and Auto-pick takes your best available target that the roster can use before it looks at the rest of the pool (`AutoPickReason` `target`), a K or P target included. Why: it lets you decide once and act with one key later, which is what speed over 53 rounds needs. Rejected: an ordered queue with move up and move down. That is two more controls and a second ranking to maintain beside the sort, a layer that repeats the same decision. Final.

6. **Enter drafts at once. Only an unusual pick asks twice. No undo.** If the player's `use` is `extra` (his position is at or past its target), the first Enter writes the reason in the status line ("You have 4 of 4 tight ends. Enter again to draft a 5th.", from `DraftPositionRule.count` and `target`) and the second Enter drafts. A player whose `legal` is false is off with the sentence for his `blockedBy` rule (F5, Use column) and cannot be drafted. A held key never drafts: `event.repeat` is ignored, so a back-to-back pick at the snake turn cannot be taken by a bounced key. Why: assumption 4. Rejected: undo (settled O3): after AI picks it lets you see who went and choose again, and the core has no unpick. Final.

7. **Need is words and shape, never a hue.** DESIGN.md gives every color one job: gold is the cursor, every other hue is a team, and there is no green or red to spend. So a filled roster slot is the player's overall as a number, an open slot is a hollow pip, an open starting slot is a heavier hollow pip, and each board row says "Starter", "Depth" or "Extra" in words (`DraftUse`). Final.

8. **Ranks, not grades.** The recap and every team summary show an average and its rank of 32 ("4th of 32", `TeamSummary.ranks`). Why: a rank is a fact computed from the ratings. A letter grade is a judgment nothing in the sim makes. Same rule as the team select spec: nothing here predicts a result. Rejected: letter grades, a projected record, a win probability. Final (settled O11).

9. **The detail pane is the player card.** In the draft room the highlighted player's full ratings are always on screen, on the stage, in the card's layout. There is no "open card" step and no extra key. Elsewhere (roster, trade) Enter opens the existing `card.panel` overlay. Why: "key numbers up front, full detail one click away" is met with zero clicks where the decision is made 53 times. Final.

10. **Comparing teams is one overlay, the same component as the league's Teams view.** C opens it over the draft room. Final.

11. **New franchise over an existing one asks once. One franchise at a time.** Quick play replaces its save with a note and no confirm (usability pass U9). A franchise is hours of choices, so replacing it gets its own two-row screen. Storage holds one franchise record (`readFranchiseSave`, `writeFranchiseSave` in packages/app/src/ui/storage.ts). Rejected: save slots, which need a slot screen and a storage keying change (settled O6). Final.

12. **No team color in dense tables beyond the 12 px swatch, and the name is always beside it.** Eight color slots serve 32 teams (DESIGN.md, Still open), so in a league table color cannot identify a team. Names do. Team blocks (flat fill, inset ring) appear only where one or two teams are the subject: the draft bug's plate, the hub's face-off band, a roster header, the champion block. A team's color slot is app-side: the number in its id (`T07` is 7, `teamId` in packages/sim/src/franchise/league.ts) through the existing `teamInk` and `matchupSlots` (packages/app/src/ui/tokens.ts). Final.

13. **Franchise player cards show no rating ranks.** The existing card's "rank among the league" line comes from the `ranks` message, which ranks a quick-play league (`ranks { playerId, leagueSeed }`, protocol.ts). On franchise screens the card hides that line. Why: hiding costs nothing and shows no wrong number; a franchise-ranks worker message would rank a league whose rosters change every pick and every trade, for a line the draft room already covers with its own rank among available players (`AvailablePlayer.positionRank`) and the team screens cover with position and unit ranks. Rejected: a worker message ranking the franchise league's rostered players (a new message, a cache to invalidate on every pick and trade, and a test, for a secondary line). Revisit if FR18 shows he wants it. Final.

14. **A game in progress is simmed only from where you stopped.** Changed by Joseph, 2026-12-25 (docs/specs/m3-sim-through-and-speed.md); until then Sim stayed off while it was in progress, and quitting it simmed it from kickoff. The hub's row 2 finishes your game with the coach's answers, then sims the others. Pregame's "Finish it for me" does the same for your game alone. Why: simming from kickoff let a player who was losing re-roll the game; going on from his last answer keeps the score. The worker's `simGame` does this for any game in progress, so nothing on screen can sim one from kickoff.

15. **One week at a time.** Sim this week sims one week or one playoff round (settled O8). Rejected for now: "Sim to the end of the regular season" (`simTo` exists), because 18 presses plus results is the playtest's question. Final.

## Flow

```
Main menu
  3 Franchise
      no franchise ......... New franchise setup -> Pick your team (list) -> back to setup -> Start the draft
      franchise exists ..... Franchise entry: 1 Continue, 2 New franchise (asks once)
Draft room  <->  Picks in beat  ... 53 rounds ...  -> Draft recap -> Hub
Hub
  1 Play this game -> Pregame (existing face-off) -> the game (existing UI) -> Final -> Week results -> Hub
  2 Sim this week  -> Week results (fills in as games finish) -> Hub
  3 Roster         -> player card
  4 League         -> Standings | Schedule | Bracket | Teams -> a team's roster, a box score
  5 Trades         -> pick a partner -> Trade screen
  Esc Franchise menu (Settings, Controls, Save and exit)
Playoffs: same hub, the next game is the round. Title game -> Champion -> Hub (season complete).
```

Continue on the Franchise entry screen sends `load` with the stored record and lands by the `opened` reply's `phase`: `draft` lands in the draft room at the current pick; any other phase lands on the hub. A game in progress shows on the hub as "Resume the game" (`SeasonView.inProgress`). There is no "results not yet seen" state: the core stores none (C1), so a week whose results were never viewed is simply the hub with last week's result line.

"Start the season" on the recap and "Continue" on Week results are navigation (C1). The core has no `startSeason` or `advanceWeek` command: the schedule exists when the draft ends, and a week opens when the last one is final (core H).

## Screen list and the choice count

House counting, as in screens.ts: every key-bound row counts, Esc counts, a scrollable list counts once, a control that cycles or a tab strip that sets one value counts once (settled O2). Home, End, Page Up, Page Down and pointer shortcuts to a counted control do not count again. A decision changes the franchise save. Browse changes only what you are looking at. Saving the state as it stands is not a decision.

| # | Screen | Choices | Of which decisions |
|---|---|---|---|
| F1 | Main menu (amended) | Quick play, Continue, Franchise, Settings, Controls (5) | n/a |
| F2 | Franchise entry | Continue, New franchise, Esc (3) | 1: New franchise (via its confirm) |
| F2c | Replace confirm | Replace and start new, Esc (2) | 1 |
| F3 | New franchise setup | Your team, Draft position, Seed, Start the draft, Esc (5) | 1: Start the draft (nothing is saved before it) |
| F4 | Pick your team | The list, Esc (2) | 0 (the choice returns to F3 unsaved) |
| F5 | Draft room, your pick | The board (Enter drafts), Target, Auto-pick, Position, Sort, Compare teams, Esc Draft menu (7) | 3: draft, target, auto-pick |
| F5b | Draft room, picks in | Skip to my pick, Pause, Esc Draft menu (3) | 0 |
| F5c | Draft menu | Resume, Auto-draft the rest, Draft log, Settings, Save and exit (5, with Esc as Resume) | 1: auto-draft |
| F5c2 | Auto-draft confirm | Auto-draft, Esc (2) | 1 |
| F5c3 | Draft log | The list, Show, Esc (3) | 0 |
| F5d | Compare teams (overlay) | The list, Sort, Enter Roster, Esc (4) | 0 |
| F6 | Draft recap | Start the season, Roster, League, Esc Franchise menu (4) | 0 (C1: Start the season is navigation) |
| F7 | Hub | Play, Sim, Roster, League, Trades, Esc Franchise menu (6) | 2: play, sim |
| F7m | Franchise menu (Esc from the hub, the recap and week results) | Settings, Controls, Save and exit, Esc Back (4) | 0 |
| F8 | League (five tabs) | Tab strip, View, the list (Enter opens), Week left and right on Schedule only, Esc (at most 5) | 0 |
| F9 | Roster | Unit, V Ratings or Season stats (after the draft), the list (Enter opens the card), Esc (4; your own adds Move up and Automatic, 6) | 0 |
| F10 | Trade | Partner, Your players, Their players, Propose, Unit, Esc (6) | 1: Propose |
| F11 | Week results | Continue, the list (Enter opens a box score), Standings, Esc Franchise menu (4) | 0 |
| F12 | Champion | Continue, Bracket (2) | 0 |
| F13 | Pregame and Final in a franchise | Pregame: Start (Resume the game when one is in progress), Your roster, Their roster, Esc (4); on resume also 4 Finish it for me (5). Final: Box score, Continue (2) | Pregame 1: Start; on resume 2: Resume, Finish it for me |

Revision 1 counted F10's decisions as 4 and F7's as 3. By this table's own definition only Propose changes the save on F10 (building an offer changes nothing until Propose), and on F7 the Trades row opens a screen. Neither count was over the cap either way. The Sim row is a decision (it commits results), Play is (it starts a game in the save).

## Worker additions

Four additions to the franchise messages in packages/app/src/engine/protocol.ts (`FranchiseRequest`, `FranchiseReply`, `SeasonView`), handled in packages/app/src/engine/franchise.ts (`FranchiseSession.dispatch`). All four are app-side protocol types. None changes a shared type in packages/shared/src/franchise.ts, a zod schema or the franchise save. Each reads data the worker already holds. Approved by Joseph on 2026-12-06.

Note: `SeasonView` is declared in protocol.ts, not in the shared package, so adding `afterWeek` is a protocol widening, not a shared-type change.

### W1. `afterWeek` on `SeasonView`

For the hub's and the trade screen's "Trading closes after week 9" while trading is open (`tradeClosed` is null then, so the week has no source today).

```ts
export interface SeasonView {
  // ... every existing field, unchanged
  /** trade-ai.json tradeDeadline.afterWeek: trading closes for good once a game after this week is final. */
  readonly afterWeek: number;
}
```

Filled in `FranchiseSession.seasonView` from `data.tradeAi.tradeDeadline.afterWeek`. Every reply carrying a `SeasonView` (`season`, `sim`) carries it.

### W2. League facts on the `teams` reply

For F3 (rounds before a franchise exists), F4 (conference names), F9 (which positions make each unit) and F10 (the per-side player cap). All four are static data; the `teams` request already works with or without a franchise, and the app sends it after `opened` for team names anyway.

```ts
// FranchiseReply, the existing teams variant, widened:
| { readonly op: "teams"; readonly seed: number; readonly teams: readonly FranchiseTeam[]; readonly league: LeagueFacts }

export interface LeagueFacts {
  /** roster.json rosterSize: the draft's rounds (equal to DraftView.rounds once a franchise exists). */
  readonly rounds: number;
  /** league.json conferences in league order; FranchiseTeam.conference is an id here. */
  readonly conferences: readonly FranchiseConference[];
  /** roster.json units: the positions each unit average is taken over. */
  readonly units: Readonly<Record<RosterUnit, readonly Position[]>>;
  /** trade-ai.json maxPerSide: the most players on each side of an offer. */
  readonly maxPerSide: number;
}
```

`FranchiseConference`, `RosterUnit` and `Position` are existing shared types, imported, not changed. The request is unchanged: `{ op: "teams"; seed: number }`.

### W3. `slotPicks`: the user's picks for a draft slot

For F3's preview line ("You pick 7th in round 1, 58th overall in round 2, 71st in round 3"). The rule is the sim's `picksForSlot(slot, teams, rounds)` (packages/sim/src/franchise/draft-order.ts); the UI thread imports no sim runtime function, and the spec forbids the UI computing the snake.

```ts
// FranchiseRequest:
| { readonly op: "slotPicks"; readonly slot: number }
// FranchiseReply:
| { readonly op: "slotPicks"; readonly slot: number; readonly picks: readonly number[] }
```

`picks` is `picksForSlot(slot, teams, rounds)`: one overall pick per round, round 1 first, with `teams` the league's team count and `rounds` `rosterSize`. A slot that is not an integer from 1 to the team count gets the existing error reply with the existing `badDraftSlot` error (`{ code: "badDraftSlot", slot, teams }`). Works with or without a franchise. "Random" sends nothing: the preview line says the position is drawn when the draft opens.

### W4. `peekUserGame`: a read-only look at the game in progress

For the hub's "Resume the game" note ("Comets 7, Herons 10, 2nd 14:53"). `SeasonView.inProgress` is the game id only, and the score and clock come only from `startUserGame`, which begins the session. Built the way quick play's `peekSave` is (packages/app/src/engine/session.ts).

```ts
// FranchiseRequest:
| { readonly op: "peekUserGame" }
// FranchiseReply:
| { readonly op: "userGamePeek"; readonly peek: FranchiseGamePeek | null }

export interface FranchiseGamePeek {
  readonly gameId: string;
  readonly home: TeamId;
  readonly away: TeamId;
  /** The user's side. */
  readonly human: Team;
  readonly score: { readonly away: number; readonly home: number };
  readonly period: number;
  /** Seconds left in the period. */
  readonly clock: number;
  /** False before the opening toss is settled ("Coin toss", 0 to 0). */
  readonly started: boolean;
  /** Regulation periods, for periodText. */
  readonly regulation: number;
}
```

The worker replays `state.userGameInProgress.log` against `currentUserGame(state, data)` in a throwaway session (`replaySession`). The franchise state, the held game and the stored log are untouched. `peek` is null when no game is in progress, or when the log does not replay under this build (Resume will then restart it, and `userGame.restarted` says so on Start).

### Not added

- Rating ranks for the franchise player card: hidden instead (Decision 13).
- A per-game progress message for Sim this week: the app sends `simGame` per game instead (F11), which the protocol already has.
- A pairing rule on `BracketRound`: the bracket says "To be decided" (C11).
- Sort orders other than overall: app-side, mirroring `sortAvailable` (packages/sim/src/franchise/draft.ts), with a test against it (F5).

## F1. Main menu (amended)

Purpose: the front door gains one row. Question it answers: "what do I want to play?"

Rows: 1 Quick play, 2 Continue, 3 Franchise, 4 Settings, 5 Controls. Franchise goes third so the three play rows sit together and Settings and Controls keep their order.

- Franchise row note, `type.note`: with no franchise, none. With one, where it stands in words: "Herons, draft, round 12", "Herons, week 5, 3-1", "Herons, [round name]", "Herons, season complete".
- How the note is made: first a short form from the stored record alone (the nickname from `state.teams` and the phase word: "Herons, draft", "Herons, regular season", "Herons, playoffs", "Herons, season complete"). Then the app sends `load` with the record, and on `opened` fills the rest from `draftView` (round), `seasonView` (open week) with `standings` (record), or `bracket` (the open round's `BracketRound.name`). If the load fails the short form stays and F2 shows the save error.
- Continue stays the quick game's save. Its note already names the game (DESIGN.md, Continue row), so the two rows can't be confused.
- Opening highlight: the row of whichever save was written last, Continue or Franchise (`writtenAt` on each record). Neither: Quick play. If the player moved the highlight before the save check resolved, it stays (MM8).
- States: checking for saves ("checking for a saved franchise", row stays on, since it can always start a new one, but the note waits); storage blocked (the row stays on, and F3 carries the warning).

Needs from the sim:
- Whether a franchise save exists, and its last-written time: `readFranchiseSave` (storage.ts), `writtenAt`.
- The short status: app-side, derived from the stored `FranchiseState` (`phase`, `settings.userTeam`, `teams`).
- The full status: `load`, then `draftView`, `seasonView` and `standings`, or `bracket`.

## F2. Franchise entry

Shown only when a franchise exists. Otherwise the Franchise row opens F3 directly: a screen with one live row is a wasted step.

```
FRANCHISE
+----------------------------------------------------------+
| [1] Continue        Cobalt Bay Herons, week 5, 3-1       |
| [2] New franchise   (replaces the Herons franchise)      |
| [Esc] Back                                               |
+----------------------------------------------------------+
Seed 2026.
```

- The seed line reads "Seed", not "League seed" (C6: the core's franchise seed, `FranchiseState.seed`).
- 2 New franchise opens a confirm screen (F2c): title "Replace the Herons franchise?", one body line with what is lost ("Week 5, 3-1. This can't be undone."), rows 1 Replace and start new, Esc Back. The highlight opens on Esc Back.
- States: damaged or older franchise save (the `loadError` reply, `reason` `unknownVersion` or `damaged`): the existing save error screen, with "1 New franchise" and "Esc Main menu". Load warnings (`opened.warnings` not empty): Continue works, and the hub shows one status line "This franchise was saved by another version. Some checks were skipped." Loading the save: "Working..." after 300 ms (existing rule).

Needs from the sim:
- The status line: as F1.
- The seed: `FranchiseState.seed` in the stored record.
- Continue: `load` and its `opened` or `loadError` reply.

## F3. New franchise setup

Purpose: three facts, then the draft. Question: "who am I, and when do I pick?"

Reads first: the title, then the highlighted row and its note, then the preview line under the rows. The preview is the one place the snake is explained before it matters.

```
NEW FRANCHISE
+------------------------------------------------------------------------+
| [1] Your team        [sw] Cobalt Bay Herons, Founders Conference, North |
| [2] Draft position   Random                                            |
| [3] Seed             2026   (Enter draws a new one)                    |
| [4] Start the draft                                                    |
| [Esc] Back                                                             |
+------------------------------------------------------------------------+
Snake draft: 32 teams, 53 rounds. The order reverses every round.
With a random position you find out when the draft opens.
The seed sets the player pool, the teams, a random draft order and the schedule.
```

- 1 Your team opens F4 and returns here with the choice. It opens on the last team coached in a franchise if that team is in this seed's `teams`, else the first team.
- 2 Draft position: Left and Right (or Enter to cycle) step through Random, 1, 2 ... 32. With a number chosen the preview reads "You pick 7th in round 1, 58th overall in round 2, 71st in round 3." from the `slotPicks` reply (W3), never computed by the UI.
- 3 Seed: shown always. Enter draws a new random seed and sends `teams { seed }` again. A seed picks 32 of the 36 names, so the chosen team can vanish (C7): if the chosen team's id and name are still in the new `teams`, it stays; otherwise row 1 moves to the first team and the status line says "The Herons aren't in this league. Your team is now the Loons." No typed seed (settled O5).
- 4 Start the draft: sends `create { seed, userTeam, draftSlot, standouts, closeCalls }`, with `draftSlot` the number or `"random"`, and `standouts` and `closeCalls` the app's quick-play settings (as session.ts passes them). On `opened` the app sends `save` and writes the record, then cuts to the draft room. "Building the player pool..." replaces the status line after 300 ms. There is no progress bar: `create` answers once.
- Rounds and team count in the copy come from `LeagueFacts.rounds` and `teams.length` (W2), never literals.
- States: storage blocked: a body line once, "This franchise can't be saved in this browser window. It lasts until you close the page.", and Start stays on. Build error (an `error` reply to `create`): stay here, status line "Couldn't build the league. Try another seed.", logged with the seed and the error code. Franchise data failed to load (`noFranchiseData`): the Franchise row on F1 is off with "franchise data didn't load", logged with the file.
- Decision vs browse: only Start changes a save. Nothing is saved until Start.
- Responsive: rows-only screen, at most 640 px wide, as Settings.

Needs from the sim:
- The 32 team identities (place, nickname, conference id, division): `teams { seed }` reply, `FranchiseTeam` (via `leagueTeams`).
- Conference display names and rounds: `LeagueFacts.conferences`, `LeagueFacts.rounds` (W2).
- Color slot: app-side, derived from the team id's number through `teamInk` (Decision 12).
- The picks for a slot: `slotPicks` (W3).
- `create`, then `save` (protocol.ts), the `opened` reply.

## F4. Pick your team

Purpose: choose an identity. Every roster is empty, so there is nothing to compare: this is a name, a color and a division. Question: "which team is mine?"

- One list of 32, grouped under eight `type.label` division headings ("Founders Conference, North") inside one sheet, dense rows (A2): swatch, place and nickname. The right side of the stage shows the highlighted team as a flat team block (place in `type.row` 600, nickname in `type.faceoffName`, in the outline color) and under it its three division rivals as names.
- Groups follow league order, which is the `teams` order (ids are in conference, division, place order).
- Up and Down move, a letter jumps to the next place starting with it, Enter picks and returns to F3, Esc returns without changing.
- States: long names never truncate here (the list column is as wide as the longest name at the current text scale). At 150% text and above the team block hides and the list takes the width.

Needs from the sim:
- Identities with conference and division: `teams` reply, `FranchiseTeam`.
- Conference display names: `LeagueFacts.conferences` (W2), matched on `FranchiseTeam.conference`.

## F5. The draft room

Purpose: make 53 picks with the needs of the roster in view. Question, on every pick: "who is the best player I can use right now?"

### What you read first, and why

1. The draft bug, top left: the round, the pick, and your plate with "ON THE CLOCK". It is the state of the draft, and it sits where the score bug sits in a game.
2. The highlighted row on the board: the gold bar, the only gold on screen. It is the decision.
3. The detail pane to its right: that player's name and overall, then his bars. It answers "how good, at what".
4. The tracker to the left: your team average, then the position rows. It answers "do I need him". It is left of the board because need is read before a pick and the eye returns left after each one.
5. The digest and ticker lines under the bug: what changed since you last looked.
6. The legend.

### Layout at 1280x720, 100% text

```
+------------------------------------------------------------------------------------------------------+
| [ RD 3 | PICK 71 of 1,696 | HERONS  You   ON THE CLOCK | NEXT: PICK 122, RD 4 ]            Esc Menu  |
| Since your last pick: 12 picks. Targets taken: WR D. Hale (Comets).                                   |
| 70 Comets WR D. Hale 86 . 69 Loons OL R. Baptiste 85 . 68 Otters CB K. Vance 85 . 67 Smelters ...     |
|                                                                                                      |
| Your team             +--------------------------------------------------------+   Wide receiver     |
| HERONS                | [All] Targets QB RB WR TE OL DL LB CB S K P            |   JALEN SMITH       |
| 86.5  9th of 32       | Sorted by Overall                      1,625 available |   84  Overall       |
| Off 87.0 6th          |  #   Name               Pos OVR SPD STR AGI AWR  Use   |   4th of 212 WR left|
| Def 86.0 14th         | >1  <>J. Smith          WR   84  91  62  88  79 Starter|                     |
| ST  none yet          |  2   T. Reyes           CB   84  89  60  86  80 Starter|   Speed     ====== 91|
| 2 of 53 picks         |  3   M. Okafor          DL   83  70  90  74  78 Starter|   Strength  ===    62|
| Starters open: 22     |  4   A. Cole            RB   83  90  71  87  72 Depth  |   Agility   ====== 88|
| ----------------------|  ... 11 rows at this size                              |   Awareness =====  79|
| QB 1/3  88 o o     88 |                                                        |   Route run ====== 85|
| RB 1/4  85 o o o   85 |                                                        |   Hands     =====  81|
| WR 0/6  O O O O|o o   | Auto-pick would take CB T. Reyes, 84: fills an open    |   Release   =====  77|
| TE 0/4  O O O|o       | starting spot.                                         |                     |
| OL 0/9  O O O O O O|o.+--------------------------------------------------------+   Would be your 1st |
| DL ...  (11 rows)                                                                  WR. Lines up in 4 |
|                                                                                    of 5 formations.  |
| Enter Draft   T Target   A Auto-pick   Left Right Position   S Sort   C Compare teams                 |
+------------------------------------------------------------------------------------------------------+
```

`o` is an open depth slot, `O` an open starting slot, `|` the line between starters and depth, `<>` the target diamond. Figures are placeholders, except that the starting-slot counts follow the core (C5): a position's starters are its `min`, the engine's slot needs (for example WR 4, TE 3, OL 6, DL 5, LB 4, CB 4, S 3), and its strip has `target` cells. The legend's help adds one line: "A starter is anyone the engine fields in some formation or package."

Frame: the dashboard frame (A1), `min(1400px, 100vw - 48px)`. Three columns, gap 24: tracker 320 px, board the rest (584 px at 1280, never under 520), detail 280 px.

### Regions

**Draft bug (`draft.bug`, A6).** In the 64 px top band, built like the score bug: one fused 48 px unit, segments flush. Segments: round ("RD 3", `type.bugPeriod` label with the number in `type.bugDown`, from `DraftView.round`); pick ("PICK 71", "of 1,696" in bug small, from `overallPick` and `totalPicks`); the plate of the team on the clock (`onClockTeam`) in its flat fill with the inset ring, nickname in `type.bugName`, the "You" tag when `userOnClock`, and "ON THE CLOCK" in bug small 600 in the outline color; your next pick after this one ("NEXT: PICK 122, RD 4", and "50 picks away" under it in bug small, from `userNextPick`). When `userNextPick.backToBack` the last segment reads "NEXT: PICK 72, you pick again". When `userNextPick` is null it reads "Your last pick". Esc Menu key hint at the right edge of the band. Not focusable. Its change is announced (Accessibility).

**Digest line.** On the stage, `type.note`, `chalk`. What happened since your last pick, in one sentence, built only from the pick log (`DraftView.picks.slice(n)` with n your last pick's overall number): "Since your last pick: 12 picks. Targets taken: WR D. Hale (Comets)." or "No targets taken." At your first pick: "The draft is open. You pick 7th." If more than three targets went: the first three and "and 2 more". When `user.everyPickMustFill`: "Every pick left must fill a starting spot: K, P, OL 2." from `user.mustFill`.

**Ticker (`draft.ticker`).** On the stage under the digest, one line, `type.small`: the most recent picks, newest at the left, each "70 Comets WR D. Hale 86" with the team's 12 px swatch before the nickname. It shows as many whole entries as fit and never cuts one. Your picks carry the "You" tag. Read only. The full history is the Draft log in the draft menu.

**Tracker (`draft.tracker`).** On the stage, no surface. Read only for the keyboard: it is a table, not a control. All of it reads the user's `TeamSummary` from `DraftView.summaries` and the user's `DraftTeamBoard` (`DraftView.user`). Top to bottom:

- `type.label` "Your team", then the nickname in `type.cardName`.
- Team average (`averages.team`) in display 44 with one decimal, then "9th of 32" (`ranks.team`) in `type.note`. Labelled "average of your projected starters" for screen readers and in the legend's help (the core's `team` average is over projected starters, settled O4).
- Unit lines in `type.note`: "Off 87.0 6th", "Def 86.0 14th", "ST none yet" while `averages.specialTeams` is null.
- "2 of 53 picks" (`userPicksMade` of `userPicksTotal`), then "Starters open: 22" (`user.requiredLeft`), which becomes "Starters open: OL 2, CB, K" in words from `user.mustFill` once five or fewer positions have one (a count of 1 prints the position alone, as in the digest).
- A hairline, then 11 position rows, 28 px each, in the fixed order QB RB WR TE OL, DL LB CB S, K P, with 8 px of space between the three units. Each row: the position (`type.small` 600); the count "1/3", `PositionSummary.count` of `target` (tabular); the slot strip; the starters' average (`startersAverage`, tabular, blank while null).
- The slot strip (`roster.slotStrip`, A4): one cell per target slot, in depth order (`PositionSummary.players`). A filled cell is the player's overall in Inter 600 13 px tabular. An open cell is a hollow pip. A thin divider follows the last starting slot (`min`). A player past the target count is drawn after the strip with a "+" before his number.
- The row of the position the board is filtered to carries `color.select` and weight 600, so the tracker and the tab strip always agree. No gold: the cursor is on the board.
- Pointer: clicking a position row sets the board's Position to it. This is a shortcut to the tab strip, not a new control.

**Board (`draft.board`).** The one sheet. `color.surface`, `radius.lg`, padding 20 px 16 px.

- Position tab strip (A3): All, Targets, then the 11 positions. One control with 13 values (settled O2). Each tab shows a count only when it is useful: Targets shows its number ("Targets 4", `user.targetsAvailable.length`, K and P targets counted).
- What each tab lists (amended 2026-12-12). All: every available player except kickers and punters. Targets: every available target, K and P included, because he marked them himself. A position tab: that position, K and P on theirs. The board opens on All, as before. The visible label stays "All": it is Joseph's word, the strip is already 13 tabs wide at 584 px, and the sort line says what it leaves out. Its accessible name is "All but kickers and punters".
- Sort line: "Sorted by Overall." (a full sentence, amended 2026-12-12 at the revision 3 gate) in `type.small`, and the count of the rows this tab lists at the right ("1,600 available"). On All, with K and P left out, the sort line adds "Kickers and punters are on the K and P tabs." in `type.small` `chalkSoft` as its own sentence after "Sorted by Overall.". Counts: All is `availableCount` minus `user.positions.K.available` minus `user.positions.P.available`; a position tab is `user.positions[position].available`; Targets is `user.targetsAvailable.length`. App-side, from fields the worker already sends.
- The table (dense table, A2), 32 px rows, at least 10 visible at 1280x720. Columns: rank in the current sort; the target diamond; name (first initial and last name); Pos; OVR; rating columns; Use.
- Order: by Overall, `DraftView.available` as sent (a total order), then filtered to the tab. By any other column: app-side, the same rule as the sim's `sortAvailable` (that value descending, then overall descending, then id), so ranks never flicker; a test checks the app's order equals `sortAvailable` for every sortable column on a seeded board. The tab filters after the sort, so the All tab's order is `sortAvailable`'s with K and P removed, and the rank column counts the rows this tab shows (1, 2, 3 with no gaps where a kicker was).
- Rating columns: with All or Targets, the four base ratings (SPD, STR, AGI, AWR). With a position tab, the Pos column drops and that position's skills come first (up to three, in the order of their weight in `overallWeights`), then the base ratings as far as the width allows, dropping from the right. The sorted column is never dropped. Every rating is always in the detail pane.
- Use column, in words, from `AvailablePlayer.use`: "Starter", "Depth", "Extra". When `legal` is false the Use column shows a short reason for `blockedBy` instead, and the status line gives the sentence (C8), one per `DraftRule`:

| `blockedBy` | Use column | Sentence |
|---|---|---|
| `positionMax` | "Full" | "You have the most [position plural] a roster can carry." |
| `minimumsReachable` | "Need elsewhere" | "Every pick you have left must fill an open starting spot." |
| `poolCoversMinimums` | "Held back" | "The league needs the [position plural] left to fill its starting spots." |
| `completionExists` | "Held back" | "Taking him would leave a team unable to finish its roster." |

- The selected line follows DESIGN.md Rows, "A selected line in a table": `color.select` across the line, the 3 px gold bar, weight 600. The highlight slides between rows over `dur.base`.
- Status line at the bottom of the sheet, `type.note`: by default the Auto-pick preview (`autoPickPreview` reply), "Auto-pick would take CB T. Reyes, 84: fills an open starting spot." The reason words come from `AutoPickReason` only: `target` "your target"; `needStarter` "fills an open starting spot"; `needDepth` "fills an open depth spot"; `bestAvailable` "no open spot, the top of his board". It is replaced, until the next key, by a guard message (Decision 6), an off row's sentence, or "You drafted WR J. Smith, 84, with pick 71."
- Auto-pick and the All tab (2026-12-12). The tab is a view; it changes nothing the sim reads. `autoPickPreview` and `autoPick` choose from the whole legal pool, so the preview can name a kicker or punter while the board is on All, and A drafts him. When it does and the tab does not list him, the preview adds "He's on the K tab." (or P), so the named player can be found. Why A still takes him: auto-pick is "what the roster needs", and every roster needs a kicker and a punter (each position has a starting slot, `PositionSummary.min`); hiding them from auto-pick would only move the problem to the last rounds, when `everyPickMustFill` forces them. The core already holds specialists back: a K or P goes on a steep value curve and a need bonus only for the first one (data/franchise/draft-ai.json `valueCurve`, `slotNeed`; DECISIONS.md "Standout kickers can go earlier in the franchise draft"), so by the core's design targets (core B17) auto-pick takes one of each, under 90 overall not before round 12, a standout of 90 or more earlier, and a second only as `bestAvailable`, up to `max` 2. T only marks the highlighted row, so a K or P is marked from his own tab (or unmarked from Targets); there is no way to mark one from All, and none is needed. No sim change.

**Detail pane (`draft.detail`).** On the stage, no surface, the player card's content without its overlay: the position in words in `type.label`; the name in `type.cardName`, wrapping to two lines before it shrinks; the overall in display 44 with "Overall" in `type.note`; "4th of 212 WR left" (`positionRank` of the available count at his position, `DraftPositionRule.available`); rating rows (`card.ratingBar`, value printed): four base ratings, a hairline, then his position skills; then the fit lines in `type.note` `chalk`: "Would be your 1st WR." (`depthRank`) and "Lines up in 4 of 5 formations." (app-side from `UiData.personnel`, as the team select spec defines). For a target: "Target" with the diamond under the name. No league rating ranks (Decision 13).

**Legend (`hud.legend`).** On the stage at the bottom: Enter Draft, T Target, A Auto-pick, Left Right Position, S Sort, C Compare teams. Each is also a button for the pointer, 32 px tall at least.

### Your pick: keys and pointer

| Input | Does | Kind |
|---|---|---|
| Up, Down, Page Up, Page Down, Home, End | Move the highlight. The detail pane follows on the next frame | Browse |
| Enter, or double-click a row | Draft the highlighted player (Decision 6): `pick { playerId }` | Decision |
| T | Mark or unmark the highlighted player as a target: `setTarget { playerId, on }` | Decision (saved) |
| A | Auto-pick: draft the player the status line names: `autoPick` | Decision |
| Left, Right, or click a tab or a tracker row | Position: previous or next tab. The highlight goes to the first row | Browse |
| S, Shift+S, or click a column heading | Sort: next or previous. Overall, the visible skill columns, then the base ratings, highest first | Browse |
| C | Compare teams overlay (F5d) | Browse |
| Esc | Draft menu (F5c) | n/a |
| Hover a row | Moves the highlight, as in Rows | Browse |

A pick by need is Left or Right to the position, then Enter. One key takes the recommended pick: A. Two keys a round is the floor for a hand draft at 1x: Enter, then Space to skip the reveal.

After Enter or A: the app sends `save` after the `draft` reply and writes the record (saved after every pick). The row leaves the board, the tracker cell fills with his overall (the pip is replaced over `dur.base`), the averages update with no motion, the status line confirms, and the Picks in beat starts, unless you are on the clock again (`userOnClock` in the reply), in which case the bug's last segment says so and the board stays live. Position and Sort keep their values between picks. The highlight returns to the first row.

The Picks in beat gets its picks from `runDraft { through: "nextUserPick" }` (the `draft` reply's `picks`, in order). The beat only reveals picks already made; the board behind it is never shown until the beat ends.

### F5b. Picks in

```
| [ RD 3 | PICK 84 of 1,696 | LOONS   ON THE CLOCK | YOUR PICK: 122, 38 away ]             Esc Menu  |
|                                                                                                    |
| Your team             +--------------------------------------------------------+                   |
| (tracker, unchanged)  | Picks since yours                             13 of 50 |                   |
|                       |  83  [sw] Sentinels    LB  O. Marsh            82      |   (last pick's    |
|                       |  82  [sw] Kingfishers  WR  D. Hale  <> Target  86      |    detail)        |
|                       |  81  [sw] Otters       QB  P. Lindqvist        85      |                   |
|                       |  ... newest on top                                     |                   |
|                       +--------------------------------------------------------+                   |
| Space Skip to my pick   P Pause                                                                    |
```

- The sheet's content switches from the pool to the feed in one frame. Each pick enters at the top and the rows below move down over `dur.base`. A pick of one of your targets carries the diamond and "Target". The bug's plate changes with each pick.
- Timing: Decision 4. The beat ends by itself at your next pick and cuts back to the board with the digest written.
- Space: skip to my pick. Every remaining revealed pick shows at once. P: pause and resume ("Paused" in the sheet's header, and the P hint reads Resume). Esc: the draft menu, which also pauses.
- The feed is read only. Nothing in it is a choice.
- No beat at Skip speed or with reduced motion.

**Auto-draft (amended 2026-12-12: Decision 4, Skip pace always).** Auto-draft no longer uses this beat, at any Animation speed. After F5c2 the app sends `setAutoDraft { on: true }`, then one `runDraft { through: "end" }`, and saves once after its reply. What the player sees:

- At once, in the sheet's place: "Auto-drafting your 41 picks..." in `type.note` (the count is `userPicksTotal - userPicksMade` at the confirm). The bug, the tracker and the detail pane stay as they were at the confirm; nothing reveals pick by pick. No progress bar or count: the worker answers once, as with "Building the player pool". Live region (polite): "Auto-drafting your 41 picks."
- Keys and pointer are ignored until the reply, Esc included: there is nothing to pause or stop, and the confirm said so. The playtest measured about 2.2 s for a full auto-draft at Skip, most of it one freeze on the reply.
- On the reply the recap (F6) opens. The recap is the digest: "41 of your picks were auto-drafted." (its existing line) with the team, unit and position ranks. Live region: "Draft complete. 41 of your picks were auto-drafted." Who went where is in the recap's roster and the League screens; the Draft log is a draft-room screen and closes with it.
- An `error` reply or `simError`: the existing sim error screen, "Esc Franchise menu". Nothing was saved since the confirm, so the save holds the last committed pick.
- Resume with `DraftView.autoDraft` true (only after such an error, if a save landed between the two requests): the room sends `setAutoDraft { on: false }` and opens on the board at your pick with the status line "Auto-draft didn't finish. You're on the clock." It does not restart auto-draft without a fresh confirm.
- If auto-draft is confirmed from the draft menu opened during a Picks in beat, the beat is dropped: those picks are already made, and the recap counts them.

F5b therefore has one form, the hand-draft one: Space Skip to my pick, P Pause or Resume, Esc Draft menu. The "Auto-drafting your picks too" header and the "Stop at my next pick" row are removed.

### F5c. Draft menu (Esc)

An overlay. Rows: 1 Resume, 2 Auto-draft the rest (note: "your 41 picks left are made for you", from `userPicksTotal - userPicksMade`), 3 Draft log, 4 Settings, 5 Save and exit to main menu (note: "saved after every pick"). The seed line ("Seed 2026") shows under the rows, as in the pause menu. Esc is Resume.

- 2 opens one confirm screen (F5c2): "Auto-draft your 41 remaining picks?", a body line "Targets are taken first when the roster can use them. The draft will finish at once and can't be stopped.", rows 1 Auto-draft, Esc Back. The body line is the same at every Animation speed (amended 2026-12-12; revision 2 promised "Space stops it at your next pick" below Skip).- The auto-drafted team is likely to rank near the top of the league (DECISIONS.md, "Open: M4 franchise findings for Joseph": auto-pick reads overall exactly, mean rank 1.40 over 40 drafts). The copy never calls auto-pick a weaker or rough choice. It states what it does: "Targets are taken first."
- 3 Draft log (F5c3): an overlay table of every pick so far (`DraftView.picks`), by round, newest round first: pick, team, position, player, overall. Rows: the list, 1 Show (All picks, My picks), Esc.

### F5d. Compare teams (overlay)

```
+--------------------------------------------------------------------------------------------+
| COMPARE TEAMS                                              Sorted by Team average          |
|  #  Team              Picks  Avg   Off   Def   ST   |        You: Herons    Comets          |
|  1  [sw] Loons          3   87.3  88.0  86.0   -    |  Avg   86.5  9th      87.0  4th       |
| >2  [sw] Comets         3   87.0  87.0  87.0   -    |  QB    1/3   88       0/3             |
|  3  ...                                             |  RB    1/4   85       1/4   87        |
|  9  [sw] Herons  You    2   86.5  87.0  86.0   -    |  WR    0/6            2/6   86.5      |
|  ... 32 rows, scrolls                               |  ... 11 positions                     |
| S Sort   Enter Roster   Esc Close                                                          |
+--------------------------------------------------------------------------------------------+
```

- `color.overlay`, `shadow.3`, width `min(1100px, 100vw - 96px)`. Left: all 32 teams in a dense table, from `DraftView.summaries` (`playerCount`, `averages`, `ranks`). Right: your team and the highlighted team side by side, one line per position: count of target and starters' average. The higher average in each line is weight 600 and screen readers hear "higher" or "level". No difference column, for the reason the team select spec gives: "+3" reads as a predicted margin.
- Your row carries the "You" tag. With your own row highlighted the right side shows your column alone.
- S cycles the sort: Team average, Offense, Defense, Special teams, Name. Ties keep league order. The highlight keeps its team. Enter opens that team's roster (F9) over the overlay; Esc there returns here.
- Mid-round, teams have different pick counts, so the Picks column is always shown, and averages of teams one pick apart are not strictly like for like. The header carries the note "Averages are of the players drafted so far." in `type.small`.
- Compare shows rosters, not why a team picked (C9). AI teams misread overall and draft by a style the screens do not show in v1 (core B).

### States

| State | What the player sees |
|---|---|
| Building the pool | The frame with the bug's segments empty, "Building the player pool..." where the board goes. No progress bar (`create` answers once). Keys ignored |
| Not your pick yet at the open | The Picks in beat for the picks before yours, or at Skip speed the board with "The draft is open. 6 picks were made before yours." |
| Your first pick | Tracker all hollow, averages read "none yet", ticker shows the picks before yours or "No picks yet" |
| Board empty under a tab | "No quarterbacks left." in the table area. Targets tab with none: "No targets yet. Press T on a player to mark him." All tab with only kickers and punters left in the pool: "Only kickers and punters are left. They're on the K and P tabs." Enter and T do nothing and say so in the status line |
| Only a kicker or punter is legal for you (2026-12-12): every row on All is off, and `user.positions.K.legal` or `user.positions.P.legal` is true (for example `everyPickMustFill` with `mustFill` K and P only) | The All tab keeps its rows, each off with its reason ("Need elsewhere"), and a line above the table in `type.note`: "You can only draft a kicker or punter now. They're on the K and P tabs." (or just the one that is legal). The digest already names them. The tab does not change by itself: Position keeps its value between picks, and a board that switches under the player is the reshuffle Decision 3 rules out. The Auto-pick preview names the K or P ("He's on the K tab.") and A drafts him from here. Enter on an off row repeats its sentence |
| Position at its target | Rows there read "Extra". Enter asks twice (Decision 6) |
| Pick not legal | The row is off as in Rows: `chalkSoft` label, the short reason in the Use column, a dashed outline when highlighted. Enter repeats the sentence |
| Picks left equal required slots left (`user.everyPickMustFill`) | Digest line adds "Every pick left must fill a starting spot: K, P, OL 2." Rows that don't are off (their `legal` is false). Auto-pick obeys the same rule |
| Target taken by another team | He leaves the Targets tab. The digest names him |
| Auto-pick has no preview (`preview` null) | Status line "Auto-pick isn't available." and A is off with the reason. Should never happen while a legal player exists; logged |
| Worker slow | "Working..." in the status line after 300 ms. The highlight still moves. Enter and A are ignored until the reply and the status line says "Still drafting J. Smith..." |
| Refused draft request (`error` reply with `alreadyDrafted`, `notOnClock`, `illegalPick`, `unknownPlayer` or `draftComplete`) | A status line naming the reason, and a fresh `draftView`. The room stays open and the save is unchanged |
| Any other worker or draft error (`error` reply, or `simError`) | The existing sim error screen, "Esc Franchise menu". The save holds the last committed pick, so Continue returns there |
| Save failed | Status line "Couldn't save this pick. The last saved point is pick 70." Drafting continues |
| Long names | In the table, first initial and last name. If still wider than the name column, it ends in an ellipsis: allowed only here, because the highlighted row's full name is always in the detail pane and in the row's accessible name. The pane, the ticker, the feed and the log never cut a name: the pane wraps, the others show fewer columns or entries |
| Roster full (your last pick made, `userNextPick` null) | Status "Your roster is full." The rest of the league's picks are applied (`runDraft { through: "end" }`, the beat, or at once), then the recap |
| Draft complete (`done` true) | Cut to F6 |
| Resume mid-draft | The draft room at the current pick (`draftView` after `load`), the digest computed from your last pick, targets as saved |
| Auto-drafting (2026-12-12) | "Auto-drafting your 41 picks..." in the sheet's place, inputs ignored, then the recap. Details under F5b, "Auto-draft" |
| Resume with `autoDraft` still on | Auto-draft is turned off and the board is live at your pick: "Auto-draft didn't finish. You're on the clock." |

Note for the playtest, not a screen change: round-1 picks under 65 overall happen (21 of 1,600 in 50 drafts; DECISIONS.md "Open: M4 franchise findings for Joseph"). They show in the ticker, the feed and the log, and nothing on screen explains them.

### Responsive

Fit steps, applied in order, stopping at the first that fits:

1. The detail pane shows only while the board is at least 520 px wide. When it hides, the highlighted player's position skills print in the status line's place when the Auto-pick preview is not needed ("Route running 85, Hands 81, Release 77"), and the base ratings are already in the row. This is the case at 1280 px wide with 125% text.
2. The tracker's header collapses to two lines (nickname with average and rank; units) when the 11 rows would not fit the column height. As built: it collapses when the window is under 820 px tall at 100% text (scaled by the text size; `DASHBOARD.trackerFullHeight` in packages/app/src/ui/tokens.ts). Chosen from a headless Chrome render at 1280x720, where the full header cut the S row and the collapsed one fit all 11; 820 leaves room for the full header's lines. Not derived from tokens, since the band, digest, ticker and legend heights aren't tokens. Re-measure at the art-director gate.
3. Under 960 px of frame, or at 150% text and above: one column. The tracker becomes one needs line above the board in `type.note` ("Open: QB 2, RB 3, WR 6 ... Starters open: 22"), the ticker hides, the digest stays. The full tracker is the first thing in Compare teams, with your row highlighted on open.
4. Under 10 visible board rows at 100% text the ticker hides before the board loses another row. As built: the ticker hides when the window is under 720 px tall at 100% text (scaled; `DASHBOARD.tickerHeight`). Measured at the art-director gate (2026-12-06): with the ticker on, the board shows 10 rows at 720 and 740 px and 9 at 700, so the ticker is on at 720 and off at 700.

At 1440x900 the board is about 700 px wide and shows 15 or more rows, and with a position tab all of that position's skills fit.

Nothing truncates at 200% text at 1280x720 except the table name rule above. The page never scrolls as a whole: only the board's rows scroll, inside the sheet, with the heading row fixed.

### Needs from the sim

1. Draft status: `DraftView` (`round`, `pickInRound`, `overallPick`, `totalPicks`, `onClockTeam`, `userOnClock`, `userNextPick` with `picksAway` and `backToBack`, `userPicksMade`, `userPicksTotal`, `done`), from `draftView` and every `draft` reply.
2. The available pool in board order with count: `DraftView.available` (`AvailablePlayer`), `availableCount`. Other sorts: app-side, mirroring `sortAvailable`, tested against it. The All tab's rows and count (K and P left out) and each tab's count: app-side, from `available`, `availableCount`, `user.positions[position].available` and `user.targetsAvailable`. Nothing new from the sim: `autoPickPreview` and `autoPick` already read the whole legal pool, whatever the tab.
3. Per team summaries: `DraftView.summaries` (`TeamSummary`, `PositionSummary`), on every `draft` reply; one team on request: `teamSummary`.
4. Use and legality per player: `AvailablePlayer.use`, `legal`, `blockedBy`; per position: `DraftView.user.positions` (`DraftPositionRule`).
5. Positions that must still be filled: `DraftView.user.mustFill`, `requiredLeft`, `everyPickMustFill`.
6. Auto-pick preview: `autoPickPreview` reply (`AutoPickPreview`, `reason`).
7. Commands: `pick`, `autoPick`, `setTarget`, `setAutoDraft`, `runDraft { through, maxPicks }`, then `save` after each reply. Auto-draft sends one `runDraft { through: "end" }` with no `maxPicks` (2026-12-12).
8. The pick log: `DraftView.picks` (`DraftPickEntry`), "since pick n" is `picks.slice(n)`.
9. Targets: `DraftView.user.targets`, `targetsAvailable` (stored in `DraftState.targets`).
10. Rank at his position among available: `AvailablePlayer.positionRank`; depth place: `depthRank`.
11. Formations he lines up in: app-side, derived from `UiData.personnel`.

## F6. Draft recap

Purpose: see what you built against the league before the season starts. Question: "where am I strong, where am I thin?"

Reads first: the title, then your team average and rank (the largest number), then the three unit rows, then the position table.

```
DRAFT COMPLETE
[ HERONS team block ]   78.4   Team average, 6th of 32

  Offense         80.1   4th of 32   =================
  Defense         76.0  11th of 32   ===============
  Special teams   71.0  20th of 32   ==============
+------------------------------------------------------------------------------------+
| Pos   Starters              Avg    Rank       Depth                                |
| QB    88                    88.0   3rd        74 70                                |
| WR    84 82 79 77           80.5   9th        72 70                                |
| OL    81 80 78 77 75 74     77.5   22nd       70 69 66                             |
| ... 11 rows                                                                        |
+------------------------------------------------------------------------------------+
Strongest: QB, 3rd of 32.   Thinnest: OL, 22nd of 32.
[1] Start the season   [2] Roster   [3] League   [Esc] Franchise menu
```

- The team block and the average sit on the stage. Unit rows reuse the tale of the tape's parts on one side only: value in display 28, rank in `type.note`, a `card.ratingBar` (never team color). The position table is the one sheet (dense table).
- Starters are the first `min` of `PositionSummary.players`, depth the rest, in depth order. Avg is `startersAverage`.
- Rank is of the starters' average at that position against the other 31 teams. The core ranks only the five team averages, so this rank is app-side from `leagueSummaries`, with the core's shared-rank rule (teams level on the one-decimal average share a rank and the next is skipped: 1, 2, 2, 4; `TeamSummary.ranks` doc). A test checks the app's rule gives the core's ranks when applied to the five team averages.
- "Strongest" and "Thinnest" are the best and worst position ranks, stated as ranks, with ties broken by the fixed position order. No adjectives, no grade.
- 1 Start the season is navigation to the hub (C1); the schedule already exists. 2 Roster opens F9. 3 League opens F8 on the Teams tab.
- States: a draft finished with auto-picks adds one line, "38 of your picks were auto-drafted." (count of `DraftView.picks` entries with your team and `by === "auto"`). Loading: "Working..." after 300 ms. Text 150% and above: the bars hide and the depth column wraps under the row.
- An auto-drafted team will usually rank 1st to 3rd of 32 here (DECISIONS.md, "Open: M4 franchise findings for Joseph"). The screen shows the rank as computed; FR18 logs whether he notices.
- This screen stays reachable after the season starts as the Roster screen's content. It is not a separate archive.

Needs from the sim:
- Team and unit averages with ranks: `teamSummary` for the user's team (`averages`, `ranks`).
- Per position starters, depth and starters' average: `PositionSummary.players`, `min`, `startersAverage`.
- The starters' average rank per position: app-side, derived from `leagueSummaries`.
- User picks auto-drafted: app-side, counted from `DraftView.picks` (`by`).
- `startSeason()`: none; navigation (C1).

## F7. Franchise hub

Purpose: the home of the season. Question: "what's next, and how am I doing?"

Reads first: the face-off band (who you play next, in team colors, the largest thing on screen), then your record in the header line, then the highlighted row, then the division table.

```
+--------------------------------------------------------------------------------------------+
| HERONS  3-1   2nd in the Founders Conference North                         Week 5 of 18    |
| +----------------------------------------/-----------------------------------------------+ |
| | AWAY                                  /                                   HOME   You   | |
| | Red Mesa  2-2                        / (VS)                    Cobalt Bay  3-1         | |
| | COMETS                              /                                      HERONS      | |
| +----------------------------------/-----------------------------------------------------+ |
|                                                                                            |
| [1] Play this game                      +---- Founders Conference North -------------+   |
| [2] Sim this week                       |    Team            W  L  T   PF   PA  Strk  |   |
| [3] Roster                              | 1  [sw] Loons      4  0  0  112   70  W4    |   |
| [4] League Standings, schedule, leaders | 2  [sw] Herons You 3  1  0   98   81  W2    |   |
| [5] Trades    Open until after week 9   | 3  [sw] Otters     2  2  0   ...            |   |
| [Esc] Franchise menu                    | 4  [sw] Smelters   0  4  0   ...            |   |
|                                         +---------------------------------------------+   |
|                                         Last week: Herons 24, Otters 17.                   |
|                                         If the season ended today: 5th seed.               |
+--------------------------------------------------------------------------------------------+
```

- Header line on the stage: nickname and record in `type.screenTitle`, division place in `type.note`, the week at the right in `type.plateSpot`.
- The band is `pregame.faceoff` at 160 px with each team's record after the city. No tale of the tape here: it is on Pregame, one key away, after 1 Play.
- Rows on the stage. The division table is the one sheet (dense table). The two lines under it are words on the stage.
- 1 Play this game (`startUserGame`): Pregame as built, with rows 1 Start, 2 Your roster, 3 Their roster, Esc Back (F13). "Coach the other team" and "New matchup" are not offered in a franchise. With a game in progress the row reads "Resume the game" with the peek's note (W4).
- 2 Sim this week: sims your game and every other game in the open week or round, then opens F11 (F11 says how). No confirm: it is the normal way to advance, the note says what it does ("your game is simmed too"), and the box score is there after. After a partial week (C2) the row reads "Sim the rest of the week".
- 5 Trades: while open, the note reads "Open until after week 9" (`SeasonView.afterWeek`, W1). Off with a reason when `SeasonView.tradeClosed` is set (C3), one per code:

| `tradeClosed` | Row note |
|---|---|
| `windowClosed`, `draft` | not shown on the hub (the hub opens after the draft) |
| `windowClosed`, `weekInProgress` | "finish this week's games first" |
| `windowClosed`, `deadlinePassed` | "trading closed after week 9" |
| `windowClosed`, `postseason`, phase `playoffs` | "closed for the playoffs" |
| `windowClosed`, `postseason`, phase `complete` | "the season is complete" |
| `gameInProgress` | "finish your game first" |

- Choices: 6. Decisions: Play, Sim. Room is left for one more row before the cap.

Which next-game state applies is app-side, because `SeasonView.userGame` is null for a bye, for a user game already final in an open week, and when eliminated: from `phase`, `openWeek` or `openRound`, `schedule`, `results`, `playoffGames` and `playoffResults`.

States:

| State | What the player sees |
|---|---|
| Bye week (no game of yours in `schedule` for `openWeek`) | No band. A stage line in `type.result`: "Bye week." Row 1 is off: "no game this week". Row 2 reads "Sim the week" |
| Your game is final, others in the week are not (C2) | No band. "Your game: Herons 24, Otters 17." Row 1 off: "your game is final". Row 2 "Sim the rest of the week". Trades off ("finish this week's games first") |
| Game in progress (`inProgress` set) | Row 1 "Resume the game", note from `peekUserGame` ("Comets 7, Herons 10, 2nd 14:53"; "Coin toss" when not `started`; no note while the peek is null or pending). Row 2 "Sim the rest of the week" (or "round"), note "your game goes on from where you stopped" (Decision 14). A game this version starts again from kickoff (H4): off, "it starts again from kickoff in this version", with the line "Your game couldn't be resumed in this version. It starts again from kickoff." above the rows, until your first answer; Pregame's row 4 the same |
| Playoffs, you are in | The week reads the round's name (`BracketRound.name` for `openRound`). The band carries each seed before the city (`bracket` seeds). The standings sheet becomes your conference's seeds |
| Playoffs, you are out | A stage line: "Your season is over. 9-8, 3rd in the Founders Conference North." Row 1 off: "your season is over". Row 2 "Sim the round" |
| You have a first-round bye (`BracketRound.byes`) | As Bye week, with "First-round bye." |
| Season complete | The band is replaced by the champion's block and "Clipboard Cup champions" (the title game's name from `bracket`). Rows 1, 2 and 5 are off with "the season is complete". Roster and League stay. A stage line: "More seasons come with a later update." (settled O9) |
| Load warnings | One status line, as F2 |
| Loading | Header and rows at once; the band and table fill when the worker replies. "Working..." after 300 ms |
| Error | The sim error screen, "Esc Main menu". The save is untouched |
| Long names | The band shrinks the nickname to fit and never wraps (existing rule). The table shows nicknames only |

Responsive: under 900 px of content the band is 160 px and the table drops PF, PA and Strk. At 150% text and above: one column, rows first, then the table. The band stays.

Needs from the sim:
- Phase, week of weeks, open round: `seasonView` (`SeasonView.phase`, `openWeek`, `weeks`, `openRound`); the round's name: `bracket` (`BracketRound.name`).
- Record, division place and division rows: `standings` (`TeamStanding`, `DivisionStanding.order`).
- Next game, bye, or own game final: app-side, derived from `SeasonView.userGame`, `schedule`, `results`, `playoffGames`, `playoffResults`; seeds from `bracket`.
- Last result: `SeasonView.results` (app-side: the user's latest).
- Seed today or outside: `standings` (`ConferenceStanding.seeds`), any week.
- In-progress game's summary: `peekUserGame` (W4).
- Trade deadline and window: `SeasonView.afterWeek` (W1), `SeasonView.tradeClosed`.
- Commands: `startUserGame`, `simGame` (per game, F11), `abandonUserGame` (existing; no longer sent).

## F7m. Franchise menu

Esc from the hub, the recap and week results. An overlay, like the pause menu. Rows: 1 Settings, 2 Controls, 3 Save and exit to main menu (note: "saved after every change"), Esc Back. The seed line ("Seed 2026") under the rows. Save and exit sends `save` and writes the record before leaving; if the write fails, the status line says "Couldn't save. The last saved point is [the last written status]." and stays here.

Choices: 4. Decisions: 0.

Needs from the sim: `save`.

## F8. League: standings, schedule, bracket, teams, leaders

Purpose: everything about the other 31 teams, read only. One screen with a tab strip (A3), keys 1 to 5. It opens on Standings in the regular season and on Bracket in the playoffs.

Shared: title "LEAGUE" in `type.screenTitle`, the tab strip under it, one sheet with a dense table (or the bracket on the stage), a status line, the legend. V cycles the tab's view. Enter opens the highlighted line. Esc returns to the hub. Your team's line always carries the "You" tag and weight 600.

### Standings (1)

Question: "where does everyone stand, and am I in?"

- V cycles Division (default), Conference, Playoff picture.
- Division: eight groups of four under `type.label` headings ("Founders Conference North") in one scrolling table, your division first. Columns: place, swatch and nickname, W, L, T, Pct, PF, PA, Div, Conf, Strk (`TeamStanding`, `DivisionStanding.order`).
- Conference: two groups of 16 in `ConferenceStanding.order`.
- Playoff picture: per conference, the seeds in order (`ConferenceStanding.seeds`) with what each holds in words ("1st seed, first-round bye", "5th seed"), a hairline labelled "Playoff line" in `type.label` after the last seed, then the teams outside in order with their W-L-T and Pct. No "games back" column (C10): the core's `gamesBack` is to the division leader, and a games-back-of-the-line figure would be a number the worker doesn't send, and could say "0 games back" of a team that is out on a tiebreaker. The record beside the last seed's record shows the distance. No Clinched or Out column: the core computes neither in v1 (core D).
- Enter opens that team's roster (F9).
- Before week 1: every record 0-0, order by the core's rule, and a status line "No games played yet."

### Schedule (2)

Question: "who do I play, and what happened around the league?"

- V cycles My team (default), By week.
- My team: one line per week: week, "at" or "vs", swatch and opponent, their record, then the result ("W 24-17", "L 13-20", "T 20-20") or "Bye", or blank when unplayed. Byes are the weeks with no game of yours in `schedule`. The current week's line is where the highlight opens.
- By week: Left and Right change the week (the header reads "Week 5 of 18"). One line per game: away, score, home, score. The winner is weight 600. Unplayed: no scores.
- Enter on a played game opens its box score: the existing box score sheet with the Team tab and the line score only, from `SeasonResult.box` (both `StoredTeamBox`, with `byPeriod`) through an app-side adapter to the sheet's `BoxScore`. No player lines and no drives exist for any franchise game (core FC1), so the Players and Game log tabs are absent, never empty. Enter on an unplayed game says "Not played yet." in the status line.

### Bracket (3)

```
Founders Conference                         Clipboard Cup                     Frontier Conference
First round      Second round   Conf. final                          Conf. final  Second round    First round
                 1 Loons  bye                                                  bye  1 Comets
2 Herons   24 -+                                                                             +- 13 Otters   2
7 Smelters 10 -+- Herons   17 -+                                             +-  ...        -+- 20 Cranes   7
3 ...          -+             -+- To be decided                 ...
6 ...          -+- To be decided
4 ...          -+- ...
5 ...          -+
```

- Drawn on the stage, no sheet (`league.bracket`, A5). One conference flows in from the left, the other from the right, the title game in the middle. Round names, conference names and the title game's name come from `bracket` (`BracketRound.name`) and `LeagueFacts.conferences`, never literals.
- A game whose teams are not yet known (`BracketGame.home` or `away` null) reads "To be decided" in `type.note` `chalkSoft` in each empty slot (C11), and connectors are drawn only once both teams exist. Rounds 2 and 3 reseed, so the screen does not say which seed an empty slot will hold.
- Before the playoffs (`Bracket.provisional` true): the bracket is drawn from the seeds as they stand, under the heading "If the season ended today". No scores.
- Up, Down, Left, Right move between games. Enter opens a played game's box score (`BracketGame.gameId`, its `SeasonResult` in `SeasonView.playoffResults`).
- Under 1100 px of frame, at 150% text and above, or when the stage bracket measures wider than its frame (rounds 16 px apart): the bracket becomes a dense table, one group per round, the same data. The measured trigger was accepted at the slice 3 art-director gate (2026-12-07): it replaces sideways scrolling or cut names.

### Teams (4)

The Compare teams component (F5d) as a full screen, with records added after the draft: all 32 teams with record, team average, Offense, Defense, Special teams, from `leagueSummaries` and `standings`. On this tab V cycles the sort and its label reads "Sort". Enter opens the roster. This is the "league view".

### Leaders (5)

Added 2026-12-26: docs/specs/m4-season-stats-screens.md. V cycles Passing, Rushing, Receiving, Defense and Kicking. Enter opens the player's team on Roster's season stats, with the cursor on him.

States for all tabs: loading ("Working..." after 300 ms, the previous tab's content never lingers); error (the sim error screen); long names (nicknames in tables, the full name in the roster header).

Needs from the sim:
- Standings rows and orders: `standings` (`TeamStanding` incl. `streak`, `divisionRecord`, `conferenceRecord`; `DivisionStanding.order`; `ConferenceStanding.order`).
- Conference seeds and the playoff line: `ConferenceStanding.seeds` (the line falls after `seeds.length`).
- Clinched and eliminated: none in the core (core D); no column.
- Schedule, results, byes: `SeasonView.schedule`, `results`; byes app-side, derived from `schedule`.
- Box score: `SeasonResult.box`, `byPeriod`, through an app-side adapter to `BoxScore`.
- Bracket: `bracket` (`Bracket`, `BracketRound`, `BracketGame`, `byes`, `champion`, `provisional`); conference names `LeagueFacts.conferences` (W2).
- The 32 team summaries with ranks: `leagueSummaries`.

## F9. Roster (yours and any team's)

Purpose: who is on the team, in depth order, with ratings. Read only in this slice. Question: "who plays, and how good are they?"

```
[ HERONS team block: Cobalt Bay HERONS  3-1 ]     78.4  Team average, 6th of 32
[Offense 80.1, 4th]  Defense 76.0, 11th   Special teams 71.0, 20th
+--------------------------------------------------------------------------------------+
| Pos  Depth    #   Name              OVR  SPD  STR  AGI  AWR   Skills                 |
| QB   Starter  12  M. Alvarez         88   70   64   72   90   Accuracy 91, Power 86  |
| QB   2nd      7   D. Pruitt          74   ...                                        |
| RB   Starter  ...                                                                    |
+--------------------------------------------------------------------------------------+
1 Unit   Enter Player card   Esc Back
```

- The existing `rosterScreen`, with a header (team block, average, the three units as a tab strip with average and rank on each tab) and the dense table. 1 or Left and Right change the unit. The positions in each unit are `LeagueFacts.units` (W2).
- Depth reads "Starter" for the first `min` players at a position and "2nd", "3rd" behind them, from `PositionSummary.players` (depth order: the engine fields them in that order, core E).
- The # column is blank until the draft ends (`PlayerView.number` is null until then).
- Enter opens the existing player card overlay (`card.panel`), with Left and Right for the previous and next player. The card's rating-rank line is hidden (Decision 13).
- V switches between Ratings and Season stats once the draft is over, and the card carries his season line (added 2026-12-26: docs/specs/m4-season-stats-screens.md).
- Reached from the hub (yours), from League, from Compare teams and from Pregame. No "Trade with this team" row (settled O10): trades start from the hub.
- States: before the draft ends, a team's roster shows what it has, and "Roster: 12 of 53" in the header (`playerCount` of `LeagueFacts.rounds`). An empty unit: "No players in this unit yet." and Enter is off ("no players"). Long names: first initial and last name in the table, the full name on the card.
- Room left: the table's right side takes more columns later (age, contract, status) at 1440 px and up, and the header has space for a fourth tab.
- Responsive: under 1100 px the Skills column drops (it is on the card). At 150% text and above SPD, STR, AGI and AWR drop too, leaving Pos, Depth, Name, OVR.

Needs from the sim:
- Roster by position in depth order with ratings and numbers: `teamSummary { teamId }` (`PositionSummary.players`, `PlayerView`).
- Which positions make each unit: `LeagueFacts.units` (W2).
- Starting-slot counts: `PositionSummary.min`.
- Unit and team averages with ranks: `TeamSummary.averages`, `ranks`.
- The record: `standings`.

## F10. Trade

Purpose: swap players with one AI team. Question: "is this deal good for me, and will they take it?"

Reads first: the answer line when there is one (it is the news), otherwise the offer (what you give and get, with each team's value change), then the highlighted roster line.

```
+------------------------------------------------------------------------------------------------+
| TRADE                                                  Trading closes after week 9             |
| With: [sw] Red Mesa Comets, 2-2                                                                |
|                                                                                                |
|  You give                     Change in roster value              You get                      |
|  WR J. Smith  84        You  -1.8  =====|   They gain  Comets       CB T. Reyes  88             |
|  RB A. Cole   77                                                                               |
|                                                                                                |
|  After the trade, you:  WR 5/6, CB 6/5.  Offense 80.1 to 79.2.  Defense 76.0 to 77.4.          |
|  After the trade, they: WR 6/6, RB 5/4, CB 4/5.                                                |
| +---------------------------------------------+----------------------------------------------+ |
| | Your roster: Offense                        | Comets roster: Defense                       | |
| | > WR  Starter  J. Smith   84   In the offer |   CB  Starter  T. Reyes  88   In the offer   | |
| |   WR  Starter  L. Banks   82                |   CB  Starter  ...                           | |
| +---------------------------------------------+----------------------------------------------+ |
| Enter Add or remove   Tab Other side   U Unit   P Partner   Space Propose   Esc Back           |
+------------------------------------------------------------------------------------------------+
```

- One sheet holding the two rosters, divided by a hairline. Everything above it is words and a meter on the stage.
- Opening the screen with no partner opens the partner list first: an overlay with the Teams table (record, team and unit averages; no "Needs" column (C12): after the draft every roster is at target and the core defines no team need). Enter picks. P reopens it. Changing partner clears their side of the offer and says so.
- Enter on a roster line adds the player to the offer or removes him. A line in the offer carries the words "In the offer" and weight 600. Tab, or Left and Right, moves between the two rosters. U changes the unit shown on the focused side. An offer holds at most `LeagueFacts.maxPerSide` players a side (W2); Enter on one more says "At most 3 players a side." in the status line.
- After each change the app sends `evaluateTrade { offer }` and draws from its `TradePreview`.
- Value meter (`trade.valueMeter`, A7), C4, amended 2026-12-12 (N1). The heading reads "Change in roster value".
  - Your side: `values.user.gap` as the trade model computes it, signed, one decimal, in display 28, labelled "You", with one bar growing from the center toward your end on `color.track`, filled `chalkSoft`, scaled by `trade.meterMax` (data/ui/motion.json) as built.
  - Their side: the partner's nickname and one word from the sign of `values.partner.gap` rounded to one decimal: "They gain" above 0.0, "They lose" below, "No change" at 0.0. No number and no bar. The word sits where the number sat, in `type.result` (proposed; A7).
  - Why a word: the playtest found the partner's number was the answer. At a partner change of 2.0 or more, 773 of 775 offers were accepted on seed 300 and 899 of 908 on seed 7; below 2.0, none (docs/M4_SCREENS_PLAYTEST.md, finding 4). The direction is still worth showing: "They lose" tells him at a glance an offer is hopeless, which saves a Propose, and it is a fact, not a forecast.
  - Why the partner's bar goes: its length is |gap| / `meterMax`, so the 2.0 line is a tenth of the half, and a player who learned "+2 is a yes" would learn "a tenth of the bar is a yes" just as fast. A bar of fixed length for the direction only would repeat the word in a shape that looks like a measurement. Rejected: banded words ("They gain a little", "a lot"), because a band edge near 2.0 would put the line back on screen in steps.
  - Rounding: the word follows the one-decimal value, so a gap of +0.04 reads "No change", matching what revision 2 would have printed. The AI never accepts at "No change" (its margin is above zero), and the screen does not say so.
  - The legend's help line: "How the trade model values each roster before and after. You see your number. For them you see only whether they gain or lose; what they need to say yes is not shown." There is no sum of the players sent, no "You get more value" sentence, and the AI's required margin is never shown (N1).
  - Nowhere in the DOM: the partner's gap is not in any text, hidden text, `title`, `aria-*` or `data-*` attribute of the trade screen. The meter's accessible name reads "Change in roster value. You: minus 1.8. Comets: they gain." Your side's number may carry its value in its own element; the partner's side carries only the word.
  - The partner's after-the-trade lines are unchanged (positions as count of target, unit averages that move). They are starters' averages, not the trade model's value, so they don't carry the line. Whether he reads them as a yes is a playtest question (FR18).
- Need impact, both teams, in words, from `TradePreview.after` (each team's `TeamSummary` after) against the current summaries: only the positions the offer changes, as count of target, then the unit averages that move, before and after. A position that would fall under its starting slots adds "short a starter".
- Space Propose (`proposeTrade { offer }`). Off, with the reason, while the offer is empty or the preview's answer is a legality code. Propose is off for: `badOffer` (sentence per `TradeOfferProblem`: `noPlayers` "Add a player from each side."; `unequalCounts` "Rosters must stay at 53: trade the same number of players."; `tooManyPlayers` "At most 3 players a side."; `duplicatePlayer`, `unknownTeam`, `ownTeam` logged as app faults), `notYourPlayer`, `invalidRoster` ("The Comets would have [count] [position plural]. A roster carries [min] to [max].", from its `teamId`, `position`, `count`, `min`, `max`), `windowClosed` and `gameInProgress` (the hub's sentences), `noJerseyNumber` (logged). For `accepted`, `valueTooLow` and `createsNeed` Propose is on, and the preview's answer is not shown until Propose (FC9(b)). A note beside it: "If they accept, the trade is made."
- The answer (`tradeProposed`) replaces the "After the trade" lines until the offer next changes. Every sentence is built only from the answer's code and its numbers:
  - `accepted`: `type.result` "The Comets accept." then "Their roster value rises. The trade is made." in `type.body`. Both rosters update (`teamSummary` for both), the offer empties, the highlight returns to your roster. The app sends `save` and writes the record. Polite live region reads both lines.
  - `valueTooLow`: "The Comets say no." then "It doesn't add enough value for them." The offer stays as built so you can change it and propose again.
  - No partner number after the answer either (2026-12-12). Revision 2 printed it ("rises by 3.4", "would change by +0.8"). The answer for that offer is known by then, but the number is not harmless: the AI has no limit on repeated offers (core G), so a "no" that prints "+0.8" turns Propose into a probe that reports the gap, and a few yes and no answers with numbers pin the line near 2.0. That is the meter's leak again, one Propose at a time. Without the number, a "no" still tells him to add value, and the meter's word still tells him when an offer costs them outright. FR18's log keeps the partner's gap with each offer (`partnerGap`, packages/app/src/ui/storage.ts): the log lives in this browser's storage, no screen shows it, and the playtest needs it to tell whether he found the line anyway. If a later screen ever shows the log, it leaves `partnerGap` out.
  - `createsNeed`: "The Comets say no." then "It leaves them short at cornerback." The offer stays.
- The AI will sometimes accept a deal whose own "After the trade, they" lines show it losing a starter for a player who goes to its bench (DECISIONS.md, "Open: M4 franchise findings for Joseph": a benched QB valued at 1.5 x 0.35). The screen shows the model's numbers as they are and does not hide this.
- Choices: Partner, Your players, Their players, Propose, Unit, Esc (6). Decisions: 1 (Propose). Rejected: a Clear row (an offer holds a few players, Enter removes each, and changing partner clears the far side); a "what would they accept" helper (it turns Propose into a formality and is a system nobody asked for).

States:

| State | What the player sees |
|---|---|
| Empty offer | "Add players from each roster." where the offer goes. No meter. Propose off |
| One side empty | No meter (`values` is null for `badOffer`). Propose off with the reason |
| Not legal | Propose off, the sentence in the status line and beside the row |
| Waiting for the answer | "Waiting for the Comets..." after 300 ms. Keys ignored |
| Answer missing or error | "No answer came back. Nothing changed. Try again." The offer stays. Logged |
| Trading closed (`tradeClosed` set, any reason) | Propose off with the hub's sentence. The rosters stay browsable. A Propose press while closed is written to FR18's log (offers tried after it closes) |
| Player in the offer no longer on the roster | Removed from the offer with a status line. Can't happen in this slice (one trade at a time); stated so the next slice inherits it |
| Long names | First initial and last name in the roster lines, full names in the offer |

Responsive: under 1100 px of frame, or at 150% text and above, one roster shows at a time (Tab switches), and the offer's two sides stack. The meter keeps your printed value and their word.

Room left: the offer area has a third line per side for picks later, and the partner list can take a second partner. Neither is drawn now.

Needs from the sim:
- Partners with record and averages: `standings`, `leagueSummaries`. No needs (C12).
- Both rosters: `teamSummary { teamId }`.
- Each team's value change and the after-summaries: `evaluateTrade { offer }` reply (`TradePreview.values.user.gap`, `values.partner.gap`, `after`, `answer`). The partner's gap is read for its sign only (app-side: the word) and for FR18's log; it is never drawn.
- Propose: `proposeTrade { offer }` reply (`TradeAnswer`, `TradeRecord`), then `save`.
- Window and deadline: `SeasonView.tradeClosed`, `SeasonView.afterWeek` (W1).
- Cap on players per side: `LeagueFacts.maxPerSide` (W2).

## F11. Week results

Purpose: what happened this week. Question: "did I win, and what did everyone else do?"

Reads first: your game (the band with the score, the largest numbers), then the list of other finals, then Continue.

```
WEEK 5 RESULTS                                                    Simulating: 9 of 16 games
+------------------------------------/---------------------------------------------+
| AWAY  Red Mesa COMETS   17        / FINAL         24   Cobalt Bay HERONS  You    |
+------------------------------------------------------------------------------------+
+------------------------------------------------------------------------------------+
| [sw] Loons        31    [sw] Otters        14     Final                            |
| [sw] Sentinels    20    [sw] Kingfishers   23     Final, OT                        |
| [sw] Smelters      -    [sw] Cranes         -     Simulating...                    |
| ... 16 lines, your game first                                                      |
+------------------------------------------------------------------------------------+
Space Continue   Enter Box score   2 Standings   Esc Franchise menu
```

- How the week is simmed: the app sends `simGame { gameId }` once per game not yet final in the open week (the open round in the playoffs), your game first, then schedule order, one at a time, and saves after each `sim` reply. Each line fills in from that reply's `played`. Why: the worker's `simWeek` replies once at the end, so per-game progress needs per-game requests, and `simGame` already exists. Results do not depend on the order (each game's seed comes from its id).
- Your game: `menu.scoreHero` at 120 px (scores in display 72 instead of 96), with "FINAL" over the seam. On a bye: a stage line "Bye week." instead.
- The other games: the one sheet, dense table, one line per game: away swatch, nickname and score, home swatch, nickname and score, status ("Final", "Final, OT" from `SeasonResult.overtime`). The winner's name and score are weight 600; a tie reads "Tie". Division games of yours are not marked: the standings tab does that job.
- While simulating: the header shows "Simulating: 9 of 16 games" (app-side: results in the week against the week's games) with a progress bar (value in words). Lines fill in as each game finishes, with no motion beyond the text appearing. The list can be browsed and finished games opened while the rest run. Continue is off until all are final: "games still running".
- When you played your game: the existing Final screen comes first, with rows 1 Box score, 2 Continue (Rematch and New matchup are not offered in a franchise). Continue lands here, with the other games simulating.
- Enter opens the box score for the highlighted game (as F8 Schedule). Your game is also the first line of the table, with the "You" tag, and the highlight opens there, so the keyboard has one list and one path. The band is read only; clicking it is a pointer shortcut to the same box score. Rejected: making the band itself selectable, which needs a cursor rule for team blocks that DESIGN.md does not have.
- 2 Standings opens League on the Standings tab; Esc there returns here.
- Space Continue is navigation to the hub (C1); the next week is already open. In the playoffs the title reads the round's name, and after the title game (`Bracket.champion` set) Continue opens F12.
- States: a game errors (a `sim` reply with `failed`, or an `error` reply): the games already final stay final (C2); the line reads "Couldn't finish" and the status line "A game couldn't be simmed. The finished games are saved." with the game id and seed logged; Continue goes to the hub, which shows the week partly played and "Sim the rest of the week". Storage full on save: status line, the results stay on screen. Reduced motion: no change, nothing here animates.

F12 Champion: the stage, the champion's flat team block full width at 200 px with the nickname in `type.faceoffName` and "CLIPBOARD CUP CHAMPIONS" (the title game's name from `bracket`) in `type.screenTitle` above it, the final score line under it in display 28, then rows 1 Continue (to the hub, season complete) and 2 Bracket. If it is your team the "You" tag sits on the block. The block wipes in as a moment banner does (`dur.wipe`, `ease.out`), once; static with reduced motion. No confetti, no particles (DESIGN.md Banned looks). After it the franchise is complete and browsable (settled O9).

Needs from the sim:
- The week's games and status: `SeasonView.schedule` (or `playoffGames`) for the open week or round; each result from a `sim` reply's `played` (`SeasonResult.score`, `overtime`).
- The user's played game: the `userGame` reply's `result`.
- Box score: `SeasonResult.box` through the app-side adapter (F8).
- Progress count: app-side, derived from the week's games against results.
- `advanceWeek()`: none; navigation (C1).
- Champion and the title game's name: `bracket` (`Bracket.champion`, last `BracketRound.name`).

## Proposed DESIGN.md additions

Not applied. Each is for art-director to accept, change or reject. Nothing here adds a color, a font size, a radius or a shadow.

- **A1. Dashboard frame (`franchise.frame`).** Menu mode, content width `min(1400px, 100vw - 48px)`, for screens whose subject is a table: the draft room, League, Roster, Trade, Week results. A 64 px top band may hold one fused unit built like the score bug. Read-only columns may sit on the stage beside the one sheet, headed by a `type.label`, with no fill, border or shadow. Rule to add to principle 6: "On a dashboard screen the sheet is the table you act on; reference columns are type on the stage."
- **A2. Dense table (`table.dense`).** For any list longer than seven that is browsed, not a menu. Row height 32 px (28 px in a read-only stage column). Cells `type.note` (15 px), numbers tabular and right aligned, names left. Heading row `type.small` `chalkSoft`, fixed while the body scrolls, on the sheet's own color. No zebra, no cell borders; a 1 px `hairline` only between groups. The selected line is DESIGN.md's "selected line in a table". An off line follows Rows, Off. Group headings inside a table are `type.label`. The whole line is the pointer target. Row height does not scale below 32 px; it grows with the text scale.
- **A3. Tab strip (`hud.tabs`).** One control that sets one value. Tabs are `type.small` at 600, `chalk`, 28 px tall, padding 0 10 px, `radius.sm`, 4 px apart. The selected tab has the `color.select` fill and weight 700; the others no fill. No gold: gold stays the one cursor. Left and Right change it from anywhere on the screen unless the screen says otherwise. `role="tablist"`, one tab stop.
- **A4. Slot strip (`roster.slotStrip`).** One cell per roster slot at a position, 20 px wide. Filled: the overall, Inter 600 13 px tabular, `chalk`. Open depth slot: a hollow 10 px rounded square, 1 px `chalkSoft`. Open starting slot: the same with a 2 px `chalk` outline. A 1 px `hairlineStrong` divider, 16 px tall, after the last starting slot. The count is always printed beside the strip, so the strip never carries a number alone.
- **A5. Bracket (`league.bracket`).** On the stage. A game is two lines, 24 px each: seed (`type.small` `chalkSoft`), 12 px swatch, nickname (`type.note`), score (display 22, tabular). The winner's name and score are weight 600 `chalk`, the loser's `chalkSoft` (the tale of the tape's rule for the trailing side), and screen readers hear "won". An undecided slot reads "To be decided" in `type.note` `chalkSoft`. Connectors are 1 px `hairlineStrong` with square corners, drawn only for decided pairings. The champion is a flat team block.
- **A6. Draft bug (`draft.bug`).** The score bug's construction (48 px, fused segments, `hairlineStrong` ring, `--bar-scale`) with the segments named in F5. Its fit steps when narrow, in order: hide "of 1,696"; hide "50 picks away"; team name at 16 px. Round, pick and the team on the clock are never dropped.
- **A7. Trade value meter (`trade.valueMeter`).** The tale of the tape's center-out bars on `color.track`, filled `chalkSoft` (not team fills: value is not a team), each team's signed value change in display 28 at its end with the team's name. No difference sentence. Proposed change of 2026-12-12 (N1, F10), for art-director; DESIGN.md is not edited by this spec: one bar, the user's, from the center toward the user's end on `color.track`, filled `chalkSoft`, the user's signed value change in display 28 at its end with "You". At the partner's end, no bar and no number: the partner's name and one word, "They gain", "They lose" or "No change", in `type.result`. No difference sentence.
- **A8. Target mark (`draft.target`).** A 10 px filled diamond in `chalk`, always with the word "Target" in the same row or line.
- **A9. Motion.** Add to data/ui/motion.json: `draft.revealMs` 200 and `draft.revealMaxMs` 6000 (designed). Add to Motion's list of what may animate: the feed's rows moving down by one over `dur.base` in the Picks in beat; a slot strip cell changing from pip to number over `dur.base`; the champion block's one wipe. All are instant with reduced motion.
- **A10. Menu mode list.** Layout says "Three screens". Add the franchise screens to the menu-mode list, and "Franchise" to the main menu rows.

## Accessibility (baseline)

- **Not color alone.** Need: a count, a pip's shape and weight, and the words Starter, Depth, Extra. Target: a diamond and the word. Winner, higher average, in the offer: weight and a word. Team: the name beside every swatch. Trade value: your signed number with "You"; their name with "They gain", "They lose" or "No change". Every screen must pass the grayscale check.
- **Focus order, draft room:** Position tab strip, Sort, the board (one tab stop, arrow keys inside, `aria-activedescendant`), then the legend's buttons in the order drawn, then Esc Menu. The tracker, ticker, digest and detail pane are not in the tab order: they are read-only tables and text with headings. In the Picks in beat: Skip, Pause, Esc Menu.
- **Focus order, trade:** Partner, your roster, their roster, Unit, Propose, Esc. Hub and every rows-only screen: the rows top to bottom.
- **Names.** A board row's accessible name carries the row: "Jalen Smith, wide receiver, overall 84, speed 91, strength 62, agility 88, awareness 79. Starter. Target." A tracker row: "Wide receiver, 0 of 6, 4 starting spots open." Positions are spoken in full.
- **Live region (polite).** Your turn: "Pick 71. You're on the clock. 12 picks since your last. Targets taken: D. Hale." After your pick: "You drafted Jalen Smith, wide receiver, 84." Sort and Position changes: "Wide receivers, sorted by speed, 212 available." On the All tab: "All but kickers and punters, sorted by overall, 1,600 available." The Picks in feed is not announced pick by pick; the digest covers it. Auto-draft: "Auto-drafting your 41 picks." then "Draft complete. 41 of your picks were auto-drafted." Trade answers and week progress ("All 16 games are final.") are announced. No announcement carries the partner's trade value as a number.
- **Targets.** Every pointer target is at least 24 by 24 px (WCAG 2.2 AA): table lines 32 px tall and full width, tabs 28 px tall and at least 28 wide, legend buttons 32 px, tracker rows 28 px.
- **Text.** The smallest text is 13 px, used for headings, the ticker and slot numbers; every sentence is 15 px or larger. All sizes scale with `--text-scale`; layouts at 125, 150 and 200% are given per screen.
- **Contrast.** Only token pairs DESIGN.md already checks: `chalk` and `chalkSoft` on stage, sheet and overlay; `chalk` on `color.select`; text on team blocks in the outline color with the inset ring. The 1 px `chalkSoft` pip outline on the stage is 9.09 or better. No new figure is introduced.
- **Timing.** Nothing times out. The draft waits on the player. The reveal is skippable, pausable and absent with reduced motion. Auto-draft has no reveal at all.
- **Keyboard and pointer** each complete every flow alone.

## Model output: uncertainty, wrong results, correction

Four things on these screens come from the AI or the sim.

| Output | Uncertainty | When it is wrong or missing | Correction |
|---|---|---|---|
| Auto-pick's choice | Shown before you commit, with its reason from `AutoPickReason` only, labelled "Auto-pick would take", never "best pick". It reads every overall exactly (DECISIONS.md open finding), so the copy makes no claim that it is weaker or rougher than a hand pick | No preview: A is off with a reason, hand picks still work | Don't press A. Pick by hand. Targets steer it. Auto-draft asks once and then can't be stopped (it finishes in seconds); the confirm says so |
| AI draft picks | None shown as a judgment. They are facts once made. Nothing on screen explains why a team picked (C9) | Odd picks (round-1 outliers, DECISIONS.md open finding) show as they are | Nothing to correct: they are the other teams' picks |
| Trade answer | You see your roster value change as the trade model's number, not as the truth, and only whether theirs rises or falls. The answer comes only after Propose, without their number | No answer: nothing changes, the offer stays, try again. The model can accept a deal that benches a starter (DECISIONS.md open finding); the after-lines show it | A rejection keeps the offer for editing. An accepted trade is final and the note says so before you propose |
| Averages, ranks, seeds "if the season ended today" | Labelled with how each is made. Ranks beside close averages. No projection, grade, favourite or win probability anywhere | A team that ranks high and plays badly: the roster and cards show the ratings behind the number, the box score shows the game | The seed and the picks reproduce the franchise for a report |

## Reconciled with the core

The ten questions revision 1 left for the core, as the built core answers them:

1. 53 rounds, 1,696 picks: `DraftView.rounds`, `totalPicks`; before a franchise exists, `LeagueFacts.rounds`.
2. Per position `min` (the engine's slot needs), `target`, `max`: `PositionSummary`, `DraftPositionRule`.
3. Team and unit averages are over projected starters; `roster` is the separate whole-roster average (`TeamAverage`). Screens show `team` and the three units.
4. Depth order is pool order, overall descending, ties by id, and the first `min` are who the engine fields (core E, `depthChart`).
5. The trade AI is deterministic, with no limit on repeated offers (core G). No "won't hear another offer" line.
6. No player lines or drives for any franchise game (core FC1): box scores show the Team tab and the line score.
7. Seven seeds a conference, one bye, rounds 2 and 3 reseed; round names and the title game's name from data/franchise/playoffs.json and league.json, read through `bracket`.
8. Targets live in the save (`DraftState.targets`) and auto-pick and auto-draft read them.
9. A game in progress is inside the franchise save (`userGameInProgress`), separate from the quick game's save.
10. One bye per team in weeks 5 to 14; ties count half (`TeamStanding.pct`).

## Build order

Four slices. Each ends with the tests passing and the cap test covering every screen built so far. All new worker messages land first so the protocol changes once.

| Slice | Contents | Ends with |
|---|---|---|
| 1 | Worker additions W1 to W4 with their tests. F1 (Franchise row and note), F2 and F2c, F3, F4 | Start the draft creates and saves a franchise; the main menu note reads "Herons, draft, round 1"; Continue opens the draft-room route (an empty frame until slice 2) |
| 2 | F5 draft room with F5b, F5c (and F5c2, F5c3), F5d. F9 roster (pulled forward, see below). F6 recap with Roster and Esc only | A full draft by hand and by auto-draft, saved per pick, resumable. Then the art-director review gate |
| Gate | art-director reviews the draft room, F5d and F6 at 1280x720 and 1440x900, at 100%, 150% and 200% text, against A1 to A10 (settled O12) | Accepted or changed A1 to A10 in DESIGN.md before slice 3 reuses them |
| 3 | F7 hub, F7m Franchise menu, F8 league (four tabs), F11 week results and F12 champion (pulled forward, see below), F13 Pregame and Final in a franchise. F6 gains Start the season and League | A full season played or simmed to the champion, browsable after |
| 4 | F10 trade, the hub's Trades row, FR18's playtest log hooks | One proposed trade each way; then the FR18 playtest |

Changes from the order asked for, and why:

- **F9 roster moves from slice 3 to slice 2.** Compare teams (F5d) opens a team's roster with Enter, and the recap's Roster row opens it. F9 is the existing `rosterScreen` with a header and a dense table, so it is small, and the art-director gate then reviews the dense table on two screens instead of one.
- **F11 and F12 move from slice 4 to slice 3.** The hub's Sim this week and Play this game both land on Week results, so a hub without F11 cannot advance a week, and a season cannot reach its champion without F12. Slice 4 keeps the trade, which nothing else depends on.
- **The hub's Trades row arrives in slice 4.** In slice 3 the hub has five choices (Play, Sim, Roster, League, Esc); the row is not drawn rather than drawn off with "coming later".
- **F6 in slice 2 shows only Roster and Esc (to the main menu).** Start the season and League need the hub and League, which come in slice 3.

## Acceptance criteria

| # | Criterion | How it fails |
|---|---|---|
| FR1 | Every screen model in the "Screen list" table, F7m included, has at most 7 rows with unique keys, and at most 5 rows that change the franchise save. The cap test includes them all, in each state listed (hub: bye, own game final, game in progress, playoffs in, playoffs out, first-round bye, complete; trade: open and each closed reason). | A screen over either cap, or a listed screen or state missing from the test. |
| FR2 | Main menu rows are Quick play, Continue, Franchise, Settings, Controls. The highlight opens on the row of the save with the later `writtenAt`. | Wrong rows or highlight. |
| FR3 | New franchise over an existing one always passes F2c, which opens on Esc Back. | A franchise replaced in one key. |
| FR4 | At 1280x720 and 100% text the draft room shows, without the page scrolling: the bug with round, pick, team on the clock and the user's next pick; at least 10 board rows; the detail pane with every rating of the highlighted player; all 11 tracker rows with count, strip and average; the team and unit averages with ranks; the digest and at least 3 ticker entries. | Any of them clipped or missing. |
| FR5 | Every number on the tracker, board, detail pane, Compare, recap, hub, standings and trade equals the field this spec names for it in the worker's reply, or the app-side derivation this spec names (recap position rank, auto-drafted count, sort order, progress count). No other number appears. Checked on a seeded franchise at the draft's open, mid-draft, after the draft and at week 5. | An invented or mismatched number. |
| FR6 | Enter sends `pick` in one press when the row's `use` is `starter` or `depth` and `legal` is true; takes two presses with the count-of-target sentence shown when `use` is `extra`; never sends `pick` for a row with `legal` false and shows the sentence for its `blockedBy`; never acts on `event.repeat`. | Any difference. |
| FR7 | For 200 seeded draft states with the user on the clock, the preview's `playerId` equals the player in the `autoPick` reply's `picks`, and the status line names that player. | A mismatch. |
| FR8 | T sends `setTarget`; the Targets tab lists exactly `user.targetsAvailable`, kickers and punters included; the digest names the targets drafted by other teams since the user's last pick; targets survive `save`, `load` and resume. | Any difference, or a K or P target missing from Targets. |
| FR9 | Between hand picks, the Picks in beat lasts at most `draft.revealMaxMs` at 1x and half that at 2x; Space ends it within one frame; it does not run at Skip speed or with reduced motion; the pool table is never shown while it runs. | Over the limit, or the board shown under the beat. |
| FR10 | Auto-draft the rest passes F5c2, whose body line is the same at 1x, 2x and Skip and says it can't be stopped. Confirming sends `setAutoDraft { on: true }`, then exactly one `runDraft { through: "end" }` with no `maxPicks`, at 1x, 2x and Skip, with and without reduced motion. No beat timer starts and no pick is revealed one at a time; the sheet shows "Auto-drafting your [n] picks..." until the reply, inputs (Esc included) do nothing meanwhile, and the recap opens on the reply with "[n] of your picks were auto-drafted." The app saves once, after the reply. At 1x the time from confirm to recap is within 1 s of the same draft state at Skip. | A beat, more than one `runDraft`, a `maxPicks`, a key that acts mid-run, the old "Space stops it" line, or 1x measurably slower than Skip. |
| FR11 | In grayscale screenshots of the draft room, trade and standings, a reviewer can name: which positions need a starter, which rows are targets, which team's roster value rises in a trade, which team won. | Any carried by hue alone. |
| FR12 | Keyboard alone and pointer alone each go from the main menu through a full draft (with auto-draft), one played and one simmed week, one proposed trade, and the bracket. | Either device needed. |
| FR13 | Propose is off for an empty offer and for every preview answer code in F10's off list, each with its sentence; on for `accepted`, `valueTooLow` and `createsNeed`, with no answer shown before Propose. A rejection leaves the offer unchanged. An acceptance updates both rosters on screen and, after `save`, in the stored record. | Any difference. |
| FR14 | Week results lines appear only from `sim` replies, one `simGame` per game; Continue is off until all are final. On the same seeded state, the week's results from per-game `simGame` equal (by `digest`) those from one `simWeek { includeUser: true }`, in the regular season and in a playoff round. | A score shown early, the hub reached with games running, or a digest mismatch. |
| FR15 | No real team, league or trophy name appears; conference names, round names and the title game's name come from the worker (`LeagueFacts.conferences`, `bracket`). | A literal in the UI. |
| FR16 | The automated WCAG 2.2 AA check passes on every screen here; at 200% text at 1280x720 nothing truncates except table names under the stated rule; every pointer target is at least 24 by 24 px. | A failure. |
| FR17 | No color, size, radius, shadow or duration literal in the new code: tokens and data/ui/motion.json only. | A literal. |
| FR18 | Playtest: Joseph drafts a team and plays a season. The log records: draft time, the round of his first auto-pick and of any hand-off, tab changes per pick, the round of his first K and first P pick and how each was made (by hand from the K or P tab, by Auto-pick, or auto-drafted), any wrong pick, whether he could say what his team needed at round 10 without leaving the room; whether he notices his auto-drafted team ranks near the top, and whether it changes whether he trades; whether he opens the trade screen after the draft and how many offers he sends before he stops; what he does after a `valueTooLow` answer (changes the offer or leaves); with each offer, the word the meter showed and the partner's gap (logged, never shown), so the playtest can see whether he still finds the acceptance line; whether he reads "They gain", or the partner's after-the-trade lines, as a yes; whether he uses the deadline week or is surprised when trading closes; every Propose pressed while trading is closed. | Not run, or a question missing from the log. |
| FR19 | Worker additions: W1 `afterWeek` equals trade-ai.json's `tradeDeadline.afterWeek` on every `season` and `sim` reply. W2 `league` equals the data (`rounds` = `rosterSize`, `conferences` = league.json's, `units` = roster.json's, `maxPerSide` = trade-ai.json's) with and without a franchise open. W3 `picks` equals `picksForSlot(slot, 32, 53)` for every slot 1 to 32, and slots 0, 33 and 1.5 get the `badDraftSlot` error. W4 on a game in progress returns the score, period and clock the `userGame` reply showed at its last answer; the `save` reply before and after a `peekUserGame` is identical; with no game in progress `peek` is null. | Any difference. |
| FR20 | The trade meter shows `values.user.gap` to one decimal with its sign and its bar; no screen shows a sum of the players sent, the AI's `margin`, or a preview answer before Propose. | A sum, a margin, or an early answer on screen. |
| FR21 | The hub's Trades row and the trade screen's Propose show the sentence for each `tradeClosed` code in F7's table, and "Open until after week [afterWeek]" when it is null. | A missing or wrong reason. |
| FR22 | On franchise screens the player card shows no rating-rank line and sends no `ranks` request. | A rank line or a `ranks` request. |
| FR23 | Redrawing the seed on F3 keeps the chosen team when its id and name are in the new `teams`; otherwise row 1 is the first team and the status line says so. | A team that is not in the league chosen, or a silent change. |
| FR24 | The bracket shows "To be decided" in every slot whose `home` or `away` is null, and draws no connector to it. | A seed or team name guessed for an undecided slot. |
| FR25 | On a seeded board at the draft's open, mid-draft and in a state where only a K or P is legal for the user: the All tab's rows equal `sortAvailable`'s order for the current sort with every K and P removed, its rank column runs 1 to n with no gaps, and its count equals `availableCount` minus `user.positions.K.available` minus `user.positions.P.available`; the K and P tabs list exactly that position's available players; the board opens on All; the sort line on All names the K and P tabs. When the preview names a K or P and the tab is All, the status line adds "He's on the [K or P] tab." and A drafts him (the `autoPick` reply's player equals the preview's). The two empty states show their lines ("Only kickers and punters are left..." and "You can only draft a kicker or punter now..."), and the tab never changes by itself. | A K or P on All, a gap in the rank, a wrong count, A refused or a different player drafted, a missing line, or a tab that moves on its own. |
| FR26 | The hand-draft Picks in beat is unchanged by the auto-draft change: on the same seeded state at 1x, 2x and Skip, the beat between two hand picks times as FR9 says. F5b has no "Auto-drafting your picks too" header and no "Stop at my next pick" row in any state. Resuming a save with `autoDraft` true sends `setAutoDraft { on: false }` and opens the board live at the user's pick with "Auto-draft didn't finish. You're on the clock." | Auto-draft pace leaking into hand picks, an old auto-draft row, or auto-draft restarting on resume without a confirm. |
| FR27 | For every `evaluateTrade` preview with `values` set, on a seeded trade sweep that includes gaps above, below and at 0.0 when rounded: the partner's end of the meter shows exactly "They gain", "They lose" or "No change" by the sign of `values.partner.gap` rounded to one decimal, and draws no bar; the partner's gap, formatted to one decimal with or without its sign, appears in no text node, `title`, `aria-*` or `data-*` attribute of the trade screen, unless the same figure is also another number this spec names on the screen; the meter's accessible name follows F10. After Propose, the `accepted` and `valueTooLow` sentences are exactly F10's and carry no number; no live-region message carries the partner's gap. FR18's `offer` log entries still carry `partnerGap`. | A partner number or bar anywhere on screen or to assistive tech, a wrong word, a number in an answer sentence, or the logged gap missing. |

## Art slots for docs/ASSETS.md ("Planned slots")

New: `franchise.frame`, `table.dense`, `hud.tabs`, `draft.bug`, `draft.ticker`, `draft.tracker`, `draft.board`, `draft.detail`, `draft.target`, `roster.slotStrip`, `league.bracket`, `trade.valueMeter`.

Reused, no change: `hud.playMenu` and its states, `hud.keyHint`, `hud.legend`, `hud.teamSwatch`, `hud.lineScore`, `card.panel`, `card.ratingBar`, `pregame.faceoff`, `menu.scoreHero`, `menu.frame`, `moment.banner` (the champion block's wipe only).

## Settled 2026-12-06

Joseph answered "go with the recommendations" on 2026-12-06. Recorded in docs/DECISIONS.md, "Settled 2026-12-06: M4 franchise screens reconciliation".

- O1. Reveal pace: 200 ms a pick, 6 s at most, tied to Animation speed, no draft-speed control (Decision 4). Amended 2026-12-12: auto-draft runs at Skip pace at every setting; the beat between hand picks is unchanged.
- O2. A tab strip counts as one choice.
- O3. No pick undo (Decision 6).
- O4. Team average is the core's `team` average, over projected starters.
- O5. No typed seed.
- O6. One franchise at a time (Decision 11).
- O7. No sim of your game after quitting midway; Sim stays off while it is in progress. Reversed 2026-12-25: it is simmed from where you stopped (Decision 14).
- O8. One week at a time (Decision 15).
- O9. After the champion: season complete, browsable.
- O10. No trades started from another team's roster.
- O11. Ranks, not letter grades (Decision 8).
- O12. art-director reviews the draft room before the other screens are built (Build order, Gate).
- N1. The trade meter shows each team's whole-roster value change; the AI's margin is never shown. Amended 2026-12-12: your side keeps its number and bar; the partner's side shows only "They gain", "They lose" or "No change", and the answer sentences carry no partner number (F10).
- Worker additions W1 to W4 approved as specified. `afterWeek` goes on `SeasonView`. No other schema change.
- The bracket's undecided slots read "To be decided"; no `BracketRound` change.
- Franchise player cards hide rating ranks (Decision 13).
- "Building the player pool" keeps its words and drops its progress bar.
- The Franchise menu is in the screen table and the cap test.
- Contradictions C1 to C12: the core wins; the screens are rewritten to match.
- The open M4 findings in docs/DECISIONS.md stay unfixed: notes where a screen shows them, and the playtest questions in FR18.

## Settled 2026-12-12

Joseph took every recommendation after the headless playtest (docs/M4_SCREENS_PLAYTEST.md). Recorded in docs/DECISIONS.md, "Settled 2026-12-12: M4 screens playtest calls and pending approvals". The screen parts, as this revision builds them:

- Kickers and punters (finding 2): the All tab leaves them out; they stay on the K and P tabs and on Targets; All still sorts by overall. Auto-pick and auto-draft are unchanged and can take a K or P from any tab (assumption 2, F5 Board, FR25).
- Auto-draft pace (finding 3): Skip pace at every setting, one request, no stop once confirmed; the hand-draft beat is unchanged (Decision 4, F5b, F5c2, FR10, FR26).
- Trade meter (finding 4): the partner's side is a word, with no number and no bar, before and after Propose (N1, F10, FR27).
- Draft strength (finding 1) and digest order (finding 7) are sim and data work on their own branches; no screen change here.

## Open

- Assumptions 1 to 4: tested in FR18 and in the build's spread log (assumption 3).
- A1 to A10: art-director, at the Gate.
- A7's 2026-12-12 change (one bar, the partner's word in `type.result`): art-director, before F10's change is merged.
- `draft.revealMs` and `draft.revealMaxMs`: tuned after FR18, in data only.
