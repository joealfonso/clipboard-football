# M6 A: roster moves (build spec)

2026-12-26. Builds step A of docs/specs/m6-front-office-systems.md ([PR 58](https://github.com/joealfonso/clipboard-football/pull/58)): the user signs and cuts players, trades may be uneven, AI teams fill their holes. That spec owns the rules and A1 to A8. Joseph approved its order and save fields on 2026-12-25. This page says how A is built on today's `m2/playable`, and settles what that spec leaves open. Rulings marked **(ruling)** were made in the session that built it, while Joseph was away, and are his to overturn.

## In this build

The sim, the shared types and schema, the data file, the worker requests, tests. **Not in it:** screens, the app turning the switch on, M5's injury half of the rules, step B.

## Switch

`settings.office?: { moves, opinions, money }`, booleans. Absent is off. `CreateFranchiseOptions.office?` takes a partial, missing keys false; with no `office` option the key is not written, so a new franchise is byte for byte today's. Only `moves` does anything here. With `moves` off, every function answers exactly as before: same trade answers, same previews (no new keys), same load checks, same season digests.

## Data

`data/franchise/office.json` (new, designed, zod-checked, loaded as `FranchiseData.office` in the scripts and the app, in the franchise data hash). Holds `replacement`: one overall per position, what an empty roster spot is worth to an AI team. Values are the lowest best-free-player overall at each position over 40 simulated auto-drafted leagues (seeds 1 to 40): QB 46, RB 44, WR 44, TE 46, OL 44, DL 44, LB 45, CB 44, S 45, K 40, P 44. The lowest is used so an AI team never overrates an empty spot. `scripts/franchise/free-agents.ts` prints the table again.

## State

`moves?: [{ season, week, teamId, playerId, kind: "sign" | "cut" }]`, in the order made, written only with the switch on and only once there is a move. `week` is the open week, or null when none is open (as in `TradeRecord`). `trades` may hold uneven trades. `rosters` and `numbers` stay the live truth: a cut player loses his number, a signed one gets one.

## Moves

One request: `{ sign: id | null, cut: id | null }`. Both together are one move, applied together or not at all. `evaluateMove(state, data, request)` previews: the answer, the user's team summary before and after, the log entries. `makeMove` gives the same answer and applies it when accepted. Anything else returns the same state object.

Answers, checked in this order. Every one carries only the facts that decided it.

1. `movesOff`: the switch is off.
2. `windowClosed` with reason `draft` or `postseason`; `gameInProgress`; `windowClosed` with `weekInProgress`. The trade window's own check without the deadline, shared rather than copied.
3. `badMove`: neither player named, a non-string, or the same player twice.
4. `unknownPlayer`.
5. `notFree`: the player to sign is on a roster. `notYourPlayer`: the player to cut is not on the user's.
6. `cutThisSeason`: the user cut the player he wants to sign, this season.
7. `rosterFull`: the result is over `rosterSize`.
8. `positionMax`, then `positionMin`, judged on the result, so a lone kicker can be swapped.
9. `noJerseyNumber`.
10. `accepted`.

A cut with a signing is allowed below 53 too. New numbers come from stream 16, `officeNumbers`, counters (season index x number of teams + team's place) and `idKey(player id)`, so repeating a move gives the same number. If two newcomers join one team at once, draw them in id order, each from the numbers left.

`freeAgents(state, data)`: every unrostered player in board order, with his overall, the place he would take in the user's depth order at his position, and whether the user cut him this season.

## AI fill rule

`fillRoster(roster, teamId, pool, ...)`: a pure function used in both places. Steps and tie rules are the M6 spec's. Clarified:

- "Value" is the trade model's value to that team: position weight x curve x role factor, with the role the player holds, or would hold, on that roster. **(ruling)**
- A position with nobody free is skipped, not an error. The caller checks legality.
- A team never signs back a player it cut this season, AI teams included.
- It runs for every AI team, never the user's, when a week closes: inside the commit of the week's last game, so it is in the same saved state. Teams go worst record first (win percentage, ties count half), ties in league order. With injuries unbuilt this finds nothing to do, and a week's close must then return the state unchanged with no `moves` key added.
- It never makes a position go over its maximum.

## Uneven trades

`TradeOffer.cuts?: string[]` names the user's cuts. With the switch on:

- 1 to `maxPerSide` a side, counts may differ. With it off, `unequalCounts` as today, and `cuts` with any id is `badOffer`.
- The user must name exactly as many cuts as he would be over 53: too few or too many is the new answer `needsCuts { count, named }`. `count` 0 with cuts named is the same answer. **(ruling)** A cut must be on his roster and not in `give`, else `notYourPlayer`. He can't cut a player he is getting. **(ruling)**
- The user's result must be legal, else `invalidRoster`.
- The partner is filled by the fill rule against the live pool. If it still can't be legal at 53 (no kicker to sign), or a position is over its maximum, the answer is `invalidRoster` for the partner. The user's own cuts from this offer are not in the pool the partner fills from, so cutting a man can't turn a no into a yes. **(ruling)**
- **What the partner decides on** is not the live result. It is the partner's roster brought back to its old count by the same fill steps, with replacement-level men from `office.json` in place of free players. So the answer never depends on who is free, bench bodies who would be cut add nothing (A7), and taking his only kicker is judged against a 40 (`createsNeed`).
- `TradeSideValue.changes` lists real players only. The replacement men counted are in `replacements`, present only when there are some, so the numbers still add up.
- The preview and the outcome carry `moves`, both teams' cuts and signings, present only with the switch on. The state logs them. One accepted offer adds one trade and its moves, together.
- Traded players' numbers keep stream 12. Signed ones use stream 16. Cuts give their numbers up first.

## Loading

With the switch off the checks are today's, plus: `moves` present with the switch off is `badSave`.

With it on, "rosters are exactly the drafted players" and "a team has as many as it drafted" are replaced by a ledger that doesn't depend on order. For each team and player: drafted by the team (1), plus signings, minus cuts, plus trades in, minus trades out. The total must be 1 exactly when he is on that roster and 0 otherwise. So every roster must be explained by the draft, the trades and the moves. A player on two rosters, an unknown id, a team not in the league, or a move in a season after the current one is still `badSave`.

Rule-dependent checks (a refusal under the same build, a warning under another) gain `rosterSize`: an AI team not at `rosterSize`, or the user's over it.

## Worker

`create` takes the option and passes it through. New requests `freeAgents`, `evaluateMove`, `makeMove`, each one sim call. `evaluateTrade` and `proposeTrade` pass `cuts` through. The messages file validates them like their neighbors. The league facts say whether moves are on.

## Off limits

No file in the calibration import graph (`a9-pinned.test.ts` lists it), no existing data file, no committed digest, no existing test edited except where a list of data files or op names has to grow. Say which.

PR 57 and PR 61 are editing `season.ts`, `save.ts`, `league.ts`, `trade.ts` and the shared franchise files. Put new logic in new files (`moves.ts`, `fill.ts`) and keep the hooks in those files to a few lines.

## Tests to pass

A1 to A8 of the M6 spec, the answers table above one case each, and:

| # | Passes when |
| --- | --- |
| R1 | The partner's answer to an offer is the same whoever is in the free pool, as long as the partner can be made legal. |
| R2 | Moving one id between two rosters in a save, or dropping one entry from `moves`, is `badSave`. |
| R3 | Signings, cuts, uneven trades and simmed weeks, saved and loaded at every step, give the state an unbroken run gives. |
| R4 | Over random franchises, no accepted uneven trade lowers the partner's own decision value. |
| R5 | A save made with the switch on is under the 5 MB budget after a season with 1,000 user moves. |
