# M6 A: roster moves, the screens (build spec)
2026-12-26. Fits slice A of [m6-front-office-design.md](m6-front-office-design.md) (screens 1, 2, 3, 5) to the merged app. Joseph approved building these screens. No sim, engine, worker or data change, and no new dependency.

**Read from:** the app at `ace082f` (`m2/playable`, M5 in), the engine on PR 69 (`origin/alf/festive-johnson-la9gu7`), the desktop skin on PR 76 (`origin/alf/kind-fermi-jil3ff`). PR 69 has M5 in it since 98f5508, and this branch is built on that commit. The engine specs named here, `m6a-roster-moves-build.md` and `m6b-trade-answers-build.md`, arrive with PR 69.

**User and problem.** Joseph, running one team. After the draft a trade is his only move. He needs to sign and cut players and see what each does to who plays before he commits. **Read order on every screen:** the player, what changes in his lineup, then the action.

**Assumption:** the depth place ("2nd of 5") is enough to judge a signing. Test: in the playtest, he explains his first signing by who plays. If he opens Roster to check first, it isn't enough.
## 1. The switch
- **What the screens read:** `LeagueFacts.movesOn` (on the `teams` reply). One helper in app.ts, `movesOn()`, is the only reader. It is true when `fr.league?.movesOn === true` or the stored record's `settings.office.moves === true` (`fr.record.save`, read defensively like `readStoredFranchise`).
- **Why both:** on Continue, the hub paints before its `teams` reply, and `fr.league` still holds the startup probe's facts, asked with no franchise open. Without the record the hub would flash "Trades". On every `opened` reply (intents `continue` and `create`), drop `movesOn` from `fr.league`, so another franchise's fact can't stay.
- **What turns it on:** `NEW_FRANCHISE_OFFICE` in the new `ui/officeSettings.ts`: `Partial<OfficeSettings> | null`. The app's one `create` request adds `office` only when it is not null. It stays `null` through all three slices. It becomes `{ moves: true }` only when Joseph says to turn it on. `opinions` and `money` are not sent.
- **Off:** the old UI exactly. Row 5 is Trades. No Front office, Free agents, Cut or Who goes: not as text, key, hidden text or attribute. No `freeAgents`, `evaluateMove` or `makeMove` request, no extra `teamSummary`, no `cuts` key. A franchise made before M6 stays this way until its next off-season, when the second season's rollover turns the switch on (Joseph, 2026-12-25). Nothing here does that.

**Left out of slice A:** all money (price, room, dead money, contracts), Contracts, Your cap, picks, reasons for a refusal, "Not asked", the kept answer, the off-season, "Signed this week". Nothing on screen says these are coming.
## 2. Choices and decisions
Esc counts. A list counts once. Limits: 7 and 5.

| Screen (overlay id) | Choices | Decisions |
|---|---|---|
| Hub (`hub`) | Play, Sim, Roster, League, Front office, Your guy, Esc: 7 | Play, Sim: 2 |
| Front office (`office`) | Trades, Free agents, Esc: 3 | 0 |
| Free agents (`freeAgents`) | Position, Sort, list, Esc: 4 | 0 |
| Free agent card (`faCard`) | Previous, Next, Sign, Esc: 4 | 1 |
| Roster (`fRoster`) | Unit, list, Move up, Automatic, Esc: 5, unchanged | 2 |
| Player card (`fCard`), his own team | Previous, Next, Move up, Automatic, Cut, Esc: 6 | 3 |
| Who goes (`whoGoes`) | List, Esc: 2 | 1 |
| Cut sheet (`moveSheet`) | Do it, Esc: 2 | 1 |
| Trade (`trade`) | Partner, list, Other side, Unit, Who goes, Propose, Esc: 7 | Who goes, Propose: 2 |
## 3. When moves are open
`SeasonView.tradeClosed` can't be reused. After the deadline it always says `deadlinePassed`, which hides a week or game in progress, and signings stay open after the deadline. A new pure function `movesClosed(view)` in `office.ts` returns a reason or null, in the engine's order:

| Check on `SeasonView` | Reason |
|---|---|
| `view` is null | loading the season |
| `phase` is `draft` | the draft isn't over |
| `phase` is `playoffs` | closed for the playoffs |
| `phase` is `complete` | the season is complete |
| `inProgress` is not null | finish or quit your game first |
| Some but not all of the open week's games have a result | finish this week's games first |

It only decides what is drawn off. `evaluateMove` and `makeMove` still decide every move.
## 4. Screens
Rows use `ScreenModel` and `pickRow`, so an off row pressed says "Label: reason." in the status line. Held Space and Enter are already ignored; held C and S must be too.
### 4.1 Hub
Row `5 Front office`, action `hubOffice`, in place of Trades. Order, keys and the opening highlight are otherwise unchanged. It is off only with "loading the season", "closed for the playoffs" or "the season is complete". Its note has up to two parts:
- Under 53: "1 open roster spot." or "2 open roster spots."
- Always: "Trades open until after week 9.", or `tradeClosedReason` as a sentence: "Trading closed after week 9."

Being under 53 never blocks Play or Sim. The hub's hurt note, Play, Sim and your guy keep their rules. Nothing says a hurt man needs replacing. M5's hurt note already says who is out.
### 4.2 Front office
> **Front office**
> 1 Trades. Open until after week 9. / 2 Free agents. 52 of 53 on your roster. / Esc Back

Row 1 is today's Trades row (`hubTrades()`, action `hubTrades`), off with the same reasons. Row 2, action `officeFree`, is always on, since the lists can be read while moves are closed. Its note is left out until the count is in. Opens on the first row that is on. Esc returns to the hub's row 5. `noteClosedPress` also logs key 1 here.
### 4.3 Free agents
> **Free agents** 52 of 53 on your roster.
> (Only while closed: "Signings are closed: finish this week's games first.")
> Name, Pos, OVR, On your team / L. Moss, RB, 71, 2nd of 5
- **Keys:** `1` Position (Left and Right step it, as in the draft room): All, then `DRAFT_POSITIONS`. `S` Sort: Overall, Place on your team. Enter opens his card. Up, Down, Page Up, Page Down, Home and End move. Esc is Back. Both controls start at their first value each time the screen opens. All leaves out kickers and punters, as the draft room's All does (m4-franchise-screens FR25); they are on the K and P tabs, and the sort line says so.
- **Order:** the engine's board order. By place: place, then board order. Out players and players he cut come last.
- **On your team** is the read. "2nd of 5" counts him and the men who can play, like the Depth column. With automatic order the place is `depthRank` less the hurt men ahead of him. Where the position is in `order.byUser`, `depthRank` is wrong: he goes ahead of the first man with a lower overall, else last. That is `depth.ts`'s rule for a newcomer. A man who was in his order, left and is free again takes his old place back; the app reads the stored order, so the list has that right too.
- **A position at its most** (hurt men count toward the most, as in the engine's limit): he is counted in the place of the last man there. "Of" is the most allowed and his place is never past it: with 6 running backs, the worst newcomer is "6th of 6". The list and the card both do this, and the card's Sign note says one has to go. The sheet stays exact for the man actually picked.
- **Out** replaces the place: "Out 3 games", "Out for the season" (`outText`). See section 6.
- **You cut him** replaces it when `cutThisSeason`. His row still opens.
- **States:** waiting: "Loading free agents..." after the client's slow mark. Empty: "No free kickers." On All with only kickers and punters free: "Only kickers and punters are free. They're on the K and P tabs." Error reply: "Couldn't load free agents. Go back and try again." Actions are off in each.
### 4.4 Free agent card
The `franchiseCard` block, no team and no number, for a `PlayerView` built from `FreeAgent`. Under it:

> **He'd be 2nd of 5 at RB, ahead of J. Smith.**
> You'd have 5 running backs. Offense 80.1 to 80.6.
- Line 1 drops "ahead of" when nobody is behind him. Hurt: "He's out 3 games. Healthy, he'd be 2nd of 5 at RB."
- On a sideways phone both lines go over the card, so they show without scrolling.
- Line 2 is how many he'd have at the position, then the unit averages that change, if any, from `evaluateMove({ sign, cut: null })`. The card asks for it on opening and on Left or Right, only when a spot is open and he is under the position's maximum. Drop replies whose id isn't the latest, as `previewId` does.
- `S` **Sign him**, action `moveSign`. Moves closed and `cutThisSeason` win over the other states:

| State | Row |
|---|---|
| Open spot, preview accepted | On. One press signs him |
| 53 on the roster | On. Note: "You'll pick who to cut." Opens Who goes |
| His position is at its maximum | On. Note: "You have 6 running backs, the most allowed. You'll pick which one to cut." Opens Who goes |
| Moves closed | Off, section 3's reason |
| `cutThisSeason` | Off: "you cut him this season" |
| Waiting, or refused | Off: "checking", or section 5's reason |
### 4.5 Who goes
> **Who goes?** 53 of 53. Pick 1 to cut for L. Moss.
> Name, Pos, OVR, Depth / R. Pell, WR, 58, 7th

His whole roster, lowest overall first, ties by id. Depth is `depthText`, so a hurt man reads "Out 3 games" and can be cut. His guy carries the "Your guy" tag. The highlight opens on the first man who can go. Enter on a man who can't go says why, and his row has `aria-disabled` with the reason in its name. Would leave a position short: "you need 2 tight ends". The new man's position is full and this isn't it: "you'd have 7 running backs, the most is 6". With a spot open and his position under its most, nobody can go: "you have a spot open, so nobody has to go", and the line reads "52 of 53. You have a spot open." Work this out from `PositionSummary.count`, `min` and `max` after the move. Cutting and signing at the same position is always allowed. **For a signing**, Enter opens the sheet. **For a trade**, see 4.7.
### 4.6 Cut, and the sheet
**Cut** is on the card of his own player: key `C`, label "Cut", action `fCut`, between Automatic and Back. Drawn only when `movesOn()`, the season view is in, the roster is his and it isn't Pick your guy's full roster. So the draft recap's card has none. Off with section 3's reason, or "you need 2 tight ends".

> **Cut T. Nash?**
> RB 74, 2nd at RB. / J. Smith, 71, moves up to 2nd. / You'd have 3 running backs. Offense 80.1 to 79.6.
> You can't sign him back this season. / 1 Cut him   Esc Keep him
- With a signing the title is "Cut T. Nash and sign L. Moss?", row 1 is "Cut and sign", Esc is "Back", and "L. Moss, RB 71, would be 2nd at RB." is added ("L. Moss, RB 71. Out 3 games." when he is hurt). "You can't sign T. Nash back this season." names him, since the sheet has two men. A count is given only at a position where it changes, so a swap at one position has none.
- The third line names whoever holds his old place after the move. Nobody does: "He was last at RB." He is hurt: "RB 74. Out 3 games.", and no third line. With a signing at the same position, the third line is left out when the new man has that place, and says "drops to 3rd" when he goes in ahead of the man who has it.
- The fourth line is how many he'd have at each position that changes, then the unit averages that change, if any, from `evaluateMove` with the same request `makeMove` will send.
- His guy adds: "Okafor is your guy. If you cut him, you'll pick another." **The sheet opens with the highlight on Esc**, like Replace franchise, so pressing Enter twice can't cut anyone. Row 1 is off with "checking" until the preview is accepted, then with section 5's reason if it is refused.

**Making a move** uses `sendHeld` with `makeMove`, so a failed write undoes only that move. On `accepted`:
1. Save (`heldSave`). Ask again for: his summary, free agents if the list is on the stack, open rosters, `seasonView`, `trainingView`, and league summaries if held. If Pregame is on the stack, update its teams as `onDepthReply` does.
2. A cut returns to Roster, a signing to Free agents. The highlight goes to the next man in the list, clamped to its end. `showRoster` must clamp when its man is gone.
3. Status line and `say`: "T. Nash is cut." "L. Moss is signed. He's 2nd at RB." "T. Nash is cut. L. Moss is signed. He's 2nd at RB."

Save fails: "Couldn't save. L. Moss wasn't signed." "Couldn't save. T. Nash wasn't cut." Both: "Couldn't save. Nothing changed." `heldRevert` also asks again for his summary and the free agents. Add `hubOffice`, `officeFree`, `moveSign`, `fCut` and `moveDo` (row 1) to `WAITS_FOR_SAVE`. **Depth order:** The app sends nothing. The engine drops a cut man from the order and places a new one. The next summary shows it, and "Your order" stays on the position.
### 4.7 Uneven trades (switch on only)
- 1 to 3 a side, any counts. `C` **Who goes?**, action `tradeCuts`, sits between Unit and Propose.
- `over = max(0, his playerCount - give + get - rounds)`. `C` is off with "nobody has to go" when `over` is 0. Its note is "1 to cut", then "R. Pell".
- Who goes leaves out the men he is giving. Counts are after the trade and the cuts already marked. Enter marks a man, "You cut him" in the last column. When `over` men are marked, it closes. Enter on a marked man ("Keep him") unmarks him. Marking one more replaces the oldest mark. He can't mark a man whose loss leaves a position short, or when the cuts left couldn't bring a position back under its most.
- For half a second after Who goes opens, a tap on a man does nothing, and a second press on the man just marked does nothing. For half a second after it closes, no tap on the trade screen counts but Back, and no key that acts there: only the arrows, Page Up and Down, Home, End, Tab and Esc. The same keys are held back after a cut or a signing. The Space or Enter that opened Who goes from its button marks nobody when pressed again.
- `OfferDraft` gains optional `cuts`. `tradeOffer` adds `cuts` only when there are some. If `over` falls, the newest marks go first. A marked man added to "You give" loses his mark. Each change asks for a new preview and clears the answer.
- The offer shows "You cut: R. Pell, WR 58" under You give. On his roster the last column reads "You cut him".
- Beside Propose, over 53: PR 69's sentence, "Choose 1 player to cut to stay at 53." It shows there only. The status line stays empty until he presses something that is off, and the live region says the sentence once when the offer goes over.
- After lines add "You'd have 52 players." when he ends under 53, and "They'd cut J. Hale." or "They'd sign K. Dunn." from `preview.moves`. Section 7 says when these are hidden.
- `tradeWarning` gets `[...give, ...cuts]`. The accepted line adds the cuts: "The trade is made. You cut R. Pell."
- From Propose until the trade is saved, every trade action waits: adding or removing a player, partner, other side, unit, cuts and Propose. A press does nothing but show "Still working on the trade." Only moving the highlight and Back work, so Who goes is never open when a save fails. The hub's and Front office's actions wait as for a move.
- If the save fails, both teams and the exact offer he proposed are back: "Couldn't save. The trade wasn't made." It stays on the page and in the live region until his next action; the new preview says nothing over it. If he went back meanwhile, he sees it on the screen he is on, and Trades opens on that offer once. An answer that comes after he went back shows there too. With roster moves off, a failed save reads as today.
- The help line becomes: "How the trade model values your roster before and after. What they need to say yes is not shown." It is true with opinions on or off.
### 4.8 Focus, touch, phone
- Tables have one tab stop, `aria-activedescendant`, and the legend buttons after it. A row tap highlights and acts, as Roster does. All targets are 44 px on phones.
- Esc goes back one screen and `screenTrail` restores its highlight. From a card, the list highlights the man last shown.
- `freeAgents` and `whoGoes` use the Roster frame's classes plus `lineups`, which turns on `fitDenseTable`, with `data-drop="1"` (Pos goes first). Name is column 0. `office` and `moveSheet` join `NARROW_MENU_SCREENS`. `faCard` uses the player card's frame.
- Reuse existing classes. If a rule is unavoidable, don't put it at the end of `styles.css`: `phone-menus.test.ts` reads that chunk to the end of the file. Nothing new animates.
## 5. Engine answers to sentences
`moveOff(answer, ctx)` in `office.ts` returns the reason for an off row. As a status line it is capitalized with a period. The switch must be exhaustive, so a new code fails typecheck.

| `MoveAnswer` | Reason |
|---|---|
| `accepted` | null |
| `movesOff` | this franchise has no signings or cuts (also `console.error`) |
| `windowClosed` `draft` / `postseason` / `weekInProgress` | section 3's words |
| `gameInProgress` | finish or quit your game first |
| `badMove` (each reason), `unknownPlayer`, `notYourPlayer` | this move can't be made (also `console.error`; lists are asked for again) |
| `notFree` | he's with the Comets now (list asked for again) |
| `cutThisSeason` | you cut him this season |
| `rosterFull` | you'd have 54 players, the most is 53 |
| `positionMax` | you'd have 7 running backs, the most is 6 |
| `positionMin` | you need 2 tight ends |
| `noJerseyNumber` | no free number for him |

| `TradeAnswer`, new or changed | On screen |
|---|---|
| `needsCuts` | PR 69's words: "Choose 2 players to cut to stay at 53.", "This offer needs no cuts." |
| `badOffer` `cutsNotAllowed` | "This offer can't be made." (already an app fault) |
| `notAsked` | Propose on. No line |
| `refused` (any reason) | "The Comets say no." "It doesn't add enough value for them." True for all: the code means they fell short of what they need |
| `createsNeed` | Today's words |
| `accepted` without numbers | "The Comets accept." "The trade is made." |

All other trade codes keep today's sentences. A refused `makeMove` shows its sentence, calls `settleHold` and changes nothing.
## 6. What the engine doesn't send
Only the first row can hold up a slice. The rest have a safe answer in the app.

| Field | Message | Until it exists |
|---|---|---|
| A free agent's absence. `gamesLeft?: number` and `outForSeason?: boolean` on `FreeAgent`, absent when healthy. **In PR 69 since 98f5508** | `freeAgents` reply | Nothing to wait for. One adapter, `freeAbsence(p)`, reads both |
| `LeagueFacts.opinionsOn?: true` | `teams` reply | Not needed in A. A preview with `values.partner === null` means opinions are on |
| Nothing for the null partner: the engine now types it, as `OpinionTradePreview` | `trade` reply | `partnerHidden` in `trade.ts` reads it |
| How your guy left: `tradedAway.how: "trade" \| "cut"` | `training` reply | Neutral words (section 8) |
| Why moves are closed | `season` reply | `movesClosed` |

His roster count comes from `teamSummary` for his team, asked for in `refreshSeason` when `movesOn()` and kept as `SeasonFront.mine` with its `RosterFacts`.
## 7. Trade with opinions on: the minimum
The app doesn't turn opinions on in slice A. A save that has them must still not crash or leak. Today `meterValues`, `valueMeter` and the `tradePropose` action read `values.partner.gap` and would throw.
- `meterValues` stays null when the partner's number is null, as an existing test pins. `ownGap` gives his number then, and the meter shows his side only: no word, nickname or bar for them, and the accessible name ends after his number. "They gain" and "They lose" are gone, as Joseph approved. "Not asked" is slice B.
- The trade log leaves out `partnerGap` and `meterWord`.
- `PROPOSABLE` gains `notAsked` and `refused`. `answerLines` handles both forms of `accepted`.
- **Before Propose, hide the partner's after line and its cuts and signings.** The playtest on PR 69 found those names change with the team's opinion. After a yes, name them: "They cut J. Hale." If its save fails, those names go with the answer.
- Never show or log `tradeProposed.trade.answer`, or a refusal's `reason`.
## 8. Your guy
Cutting him clears the project and keeps his used trainings used. The engine then reports him as `tradedAway` and the hub would say "Okafor was traded". With `movesOn()`, `hubGuy` says "Okafor is gone. Pick your guy", which is true for a cut or a trade and after a reload. That is only for a guy who had trained: the save keeps nothing of one who hadn't, so the hub says "Pick your guy" then, before a reload too (ruled 2026-12-26). With the switch off the words don't change.
## 9. File plan
| File | Work |
|---|---|
| `ui/officeSettings.ts` (new) | The build flag |
| `ui/office.ts` (new, pure) | `movesClosed`, `moveOff`, place text, sort and filter, who can go, sheet lines, status lines, the new `ScreenModel`s |
| `ui/officeDom.ts` (new) | The free agents and who goes tables, the sheet and card blocks |
| `ui/screens.ts` | `hubScreen` gains optional `office`; `franchiseCardScreen` optional `cut`; `tradeScreen` optional `cuts`. Absent means today's rows |
| `ui/trade.ts`, `tradeDom.ts` | Section 4.7's `cuts`, section 7's null partner |
| `ui/training.ts` | `hubGuy`'s neutral words, by an optional argument |
| `ui/stage.ts`, `game-day.css` | The desktop frames, below |
| `ui/app.ts` | `movesOn()`, five overlay ids, request intents, key and action hooks, `WAITS_FOR_SAVE`. Few lines each; words and rules go in `office.ts` |

**Tests:** new files only (`office.test.ts`, `office-screens.test.ts`, `office-trade.test.ts`). One existing test changes, in step 4: `franchise-front.test.ts` line 222, which pins the exact `create` request, gains `office: { moves: true }`. If any other test fails, stop and report it.

**Desktop frames** (built after PR 76's stage merged; `ui/stage.ts`, `game-day.css`, tested in `office-stage.test.ts`):

| Screen | At least 1200x700 | Smaller desktop windows |
|---|---|---|
| `office`, `moveSheet` | Split (GD40) | Split |
| `faCard` | Reading, as the player card (GD43) | Its older frame |
| `freeAgents`, `whoGoes` | The table screens' frame, as Roster (GD45a) | The same |
| `hub` | Hero (GD45), row 5 in the dock | Its older frame |

- **The sheet's title** is 72 px, or 11% of its column when that is less, not the split frame's 160 px: it can hold two names, and every line shows under it.
- **The two lists** fill their sheet, since four columns at their own width used a third of it. The name starts clear of the gold bar.
- **The card's signing lines** are 20 px, the size of the bars above them.
- **The hub's row 5 note** with an open spot takes two lines at 1200x700, inside its row.
- Every rule is under `html[data-stage]`, so phones are as they were.
- **Trade** keeps its own frame. Its seven choices are the Partner line and six legend keys, which wrap at large text.
- **At 200% text** the sheet's title grows by a tenth only, so a long surname stays whole, and Page Up and Page Down scroll its lines in a small desktop window.

## 10. Acceptance criteria
- **SA1. Switch off.** Before any change, record the models and page HTML of the hub (all eight states), Roster, his player card, Trade, the partner list and Pick your guy, and the requests sent. After the build, a franchise without the switch gives the same. Fails on any difference, or if "Front office", "Free agents", "Who goes" or a "Cut" key is anywhere in the HTML.
- **SA2.** Every screen and state in section 2 has at most 7 rows and the decisions listed. Fails if one has more.
- **SA3.** Continue on a moves-on franchise never draws a "Trades" row on the hub, with the `teams` reply held back. Opening a moves-off franchise next draws no Front office. Fails on either flash.
- **SA4.** Pressing 5 then 1 from the hub opens Trade, and Esc returns through Front office to the hub's row 5. Fails if any step lands elsewhere.
- **SA5.** `movesClosed` agrees with `evaluateMove`'s window answer at every step of a season through the real worker, including a half-played week and a game in progress after the deadline. Fails on one mismatch.
- **SA6.** The place shown on the list and card equals his place among men who can play in the next summary after signing, over 200 signings with automatic and user orders and hurt men (a man returning to his own order: card only). Fails on one mismatch.
- **SA7.** Every number and place shown on the card and sheet before a move matches the roster after it. Fails on any difference.
- **SA8.** Signing at 53 sends one `makeMove` with both ids. If it is refused or the save fails, the roster, list and stored save are as before. Fails if one half happens.
- **SA9.** Who goes marks a man off exactly when `evaluateMove` with that pair answers `positionMin` or `positionMax`, over 20 seeded rosters. Fails on one mismatch.
- **SA10.** From a player's card, C then Enter, or C held down, cuts nobody. C then 1 cuts him. Fails if the first cuts or the second doesn't.
- **SA11.** Each `MoveAnswer` and `TradeAnswer` code, with each sub-reason, gives section 5's sentence. Fails on an empty string, "undefined" or a raw code.
- **SA12.** A 1 for 2 at 53 keeps Propose off until one man is marked, sends `cuts` with his id, and after a yes he is gone and the count is 53. A 2 for 1 sends no `cuts` and leaves 52. Fails otherwise.
- **SA13.** Changing partner, removing a player, or giving a marked man leaves exactly `over` or fewer marks, none of them in `give`. Fails if a stale id is sent.
- **SA14.** With a real opinions-on franchise: preview, no, need, yes and uneven trade all run without a throw. The HTML, status line, live region and stored log hold no partner gap or gain word, no refusal reason, and no partner cut or signing before Propose. Fails if any appears.
- **SA15.** Cutting his guy warns first. Afterwards the hub reads "Okafor is gone. Pick your guy" if he had trained, else "Pick your guy", also after a reload, and picking another works. Fails if "was traded" shows.
- **SA16.** At 52 players he can play and sim a week, and the hub shows "1 open roster spot." At 53 it doesn't. Fails otherwise.
- **SA17.** Keyboard alone, and touch alone, each complete a cut, a signing at 53 and an uneven trade. Afterwards the highlight is on the next man and focus is not on the page body. Fails if a step needs the other input.
- **SA18.** Every new screen at 375x667, 667x375, 800x536 and 1280x720, at 100% and 200% text: no sideways scroll, nothing cut off, action rows reachable, touch targets 44 px on phones. Fails on any.
- **SA19.** Each word state (out, cut, can't go, in the offer) reads in grayscale and in its accessible name. Fails if weight or color is the only sign.
## 11. Build order
1. **Cut.** The flag file (still `null`), `movesOn()`, SA1's recording first, hub row, Front office, Free agents to read, Cut on the card, the sheet, your guy. SA1 to SA5, SA10, SA11 (moves), SA15, SA16.
2. **Sign.** The free agent card, Sign, Who goes. Needs the free agent absence field. SA6 to SA9.
3. **Trade.** Uneven trades and the opinions guard. SA11 (trades) to SA14, then SA17 to SA19 on everything.
4. **Turn on, when Joseph says so.** `NEW_FRANCHISE_OFFICE = { moves: true }` and the one test change. Its own commit.

Tests in slices 1 to 3 create the franchise with `office: { moves: true }` straight through the worker.
## Changes from the design
- **Front office has two rows.** Contracts is money.
- **No "Costs" column, "Signed this week" or price.** Costs is slice C. AI teams now sign replacements for hurt men, but no reply lists it.
- **A full position opens Who goes** instead of turning Sign off. The engine allows that swap, and it saves him a trip.
- **The cut sheet opens on "Keep him", and Cut him is key 1.** The design's Enter would cut on a double press.
- **"Not until the off-season" is now "this season".** There is no off-season yet.
- **Who goes shows his depth, not what cutting him does.** The sheet, or the trade's after lines, show that.
- **Front office is off in the playoffs and after.** Both its rows would be closed.
- **The partner's cuts are hidden before Propose with opinions on.** `m6b-trade-answers-build.md` allows showing them, but they hint at the answer.

**Rejected:** a second confirm for a signing into an open spot, since the card already shows the result. A Free agents row on the hub, since that makes eight.
## Open for Joseph
1. When the screens are done, turn signings on for every new franchise? **Recommend: yes, after he has played with them. It waits for his answer.** AI teams now replace hurt men too, when they are short of healthy players at a position.
2. Should opinions stay off until slice B's words are built? **Default: yes.** Turning them on now would give every refusal the same sentence.

**Final:** sections 1 to 5, 7 and 8. **Open:** the two questions above.
