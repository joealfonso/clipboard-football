# M2: Player cards

Status: built 2026-12-27, waiting on Joseph's look (PC18). Numbers are **designed** unless marked **measured**.

Joseph, 2026-12-27, with a screenshot of a mobile baseball sim: "include player cards like this".

## Problem and user

The player card is a plain list. On a 390x844 phone four ratings and the overall show before scrolling, and the man's stats are below the fold (**measured**, before screenshot). The reference puts the man first, then a stat table, then the detail in columns.

User: Joseph, on a phone or a laptop, between plays. No personas exist in docs/research/personas, so this is an assumption. The question the card answers: who is this, how is he doing, what is he good at? The assumption that carries the order is that stats matter more than ratings mid-game. It is cheap to reverse. Test: after a half, ask Joseph which part he looked at.

**Reading order:** portrait and name, the highlighted stat row, last play, ratings, buttons. Who he is must come first because the mark on the field is small.

## Decisions

| # | Decision | Reason |
| --- | --- | --- |
| 1 | One card, built by one function, in all three places: the in-game mark card, the quick-play roster card, the franchise roster card. The draft detail pane stays as it is. | They should look like one thing. The three builds have drifted. |
| 2 | Portrait: head and shoulders cropped from the player's own field figure, in his team's colors, on `color.turf`. | It is the man on the field, larger. No new asset, no face, no likeness. The figure's colors are already checked against grass. |
| 3 | Overall moves into the meta line. | It frees a row, and the header then answers "who". |
| 4 | A stat table with columns for his position. Rows: "This game" and, in a franchise, "This season", or "Since week 6" when `from` is set. | As the reference. |
| 5 | The row that applies now has a flat band in the team's fill, its text in the team's outline color, weight 600. It shows **only when both rows show**. | Solid, like the reference. Gold and `color.select` both mean the cursor. The header already uses this pair at 5.06:1 or better. With one row, a highlight says nothing. |
| 6 | Ratings in up to three columns: label, value and rank. No bars on the card. | Bars need a line each. The rank says the same thing exactly. Bars stay in the draft and training screens. |
| 7 | "This play" becomes "Last play", on one line. | While a play runs, the card still shows the play before it, so "This play" was wrong. |
| 8 | No tabs. | Below. |
| 9 | No elite pip and no Elite section. | **Checked**: neither is built. Adding them is its own work (m2-star-pip-and-matchups.md). |

### Why no tabs

The reference's tabs work because baseball always has one batter and one pitcher. Here there are 22 men and the engine has no one-on-one matchup, so "Your man / His man" would be invented. The defense's huddle is generic before the snap, so a defender tab would be empty or leak. "Last play" could only be a jump to the credited men: a dozen roles plus fouls, which breaks the seven-choice cap or needs a list. A tab row also costs 52 px on a phone, about two ratings rows. The one honest gain is reaching a credited defender after the whistle (Open question 1).

### Rejected

- **Round portrait:** it cuts pixel corners into steps that aren't in the art.
- **Whole figure instead of a bust:** the head is 8 of 14 pixels wide, so it reads as a second mark, not a portrait.
- **Portrait on the team band with no tile:** the jersey is the band's color and disappears.
- **`color.select` or a new brown for the band:** the first reads as the cursor, the second breaks "every other hue is a team".
- **Rushing and receiving columns side by side:** two YDS columns. The other group goes in words.
- **Passer rating column:** the game line has none, and the UI must not work one out.

## Content

**Header.** Portrait; name (`type.cardName`); meta line `#17 QB Gales, 51 overall` (`type.note` 600). No number assigned yet: leave it out. No team known: plain header, no portrait. Weights not loaded: leave out ", 51 overall".

**Stat columns.** Full words go to screen readers. Never drop a column.

| Position | Columns | Fields |
| --- | --- | --- |
| QB | CMP ATT YDS TD INT SCK | passing: completions, attempts, yards, touchdowns, interceptions, sacked |
| RB | CAR YDS TD LNG | rushing: attempts, yards, touchdowns, long |
| WR, TE | TGT REC YDS TD LNG | receiving: targets, catches, yards, touchdowns, long |
| DL, LB, CB, S | TKL SCK INT FF FR | defense: tackles, sacks, interceptions, forcedFumbles, recoveries |
| K | FGM FGA LNG XPM XPA | kicking: the same names in order |
| P | NO YDS AVG | punting: punts, yards, average (one decimal) |
| OL | none | No table. One line: "Blocking stats aren't kept." |

- He has a line but nothing in this group: every cell is "-", never 0. LNG is "-" with no carry, no catch or no field goal made. Yards take a thousands comma.
- Anything in another group goes in words under the table: "Also this game: 3 carries, 14 yards, 1 TD." and "Also this season: ...". Counts of 1 are singular. An OL with a stat gets this line too.
- No total, rank or rating is worked out in the UI.

**Season row label.** With `from` set the row counts only part of the season, so it is "Since week 6" in a game and on the roster, and the words under the table begin "Also since week 6:". Until the reply is here it is "This season", with no numbers. At fit step 2 it has no shorter word that is true, so it takes two lines.

**Caption**, franchise only, `type.small` `chalkSoft`:

| Case | Words |
| --- | --- |
| A playoff game, or his game is final | "Regular season. 12 starts." |
| During a regular-season game | "Regular season before this game. 12 starts." |
| `from` is set | "Regular season since week 6. 12 starts." or "Regular season since week 6, before this game. 12 starts." |
| Franchise roster card | "Regular season. 12 starts." or, with `from` set, "Since week 6. 12 starts." |
| `kept` is false | No season row. "This season started before stats were kept." |

One start: "1 start". Zero: leave it out. An OL gets the caption without a table.

**Last play** (in-game mark card only): "Last play" in `type.label`, then the credited roles from `playLines`, joined by "; ", or `NO_PLAY_STAT` as now.

**Ratings.** Heading: "Ratings, rank of 32 QBs", or "Ratings" when there are no ranks. The four base ratings, then the position's skills, in today's order. Label in `type.small` `chalkSoft`; under it the value in `type.note` 600 `chalk` and the rank in `type.small` `chalkSoft` ("11th"). A franchise shows no ranks, on the roster or in a game (Decision 13 of m4-franchise-screens.md), and asks for none.

**Franchise roster facts.** Injury and snaps lines go under the header, above the table, when they exist. Stamina is one more ratings cell, with its help line under the grid. Same words as now.

## States

| State | This game | This season |
| --- | --- | --- |
| No play yet, or no stat | "No stats yet" | "No stats yet" |
| Reply on its way | "Loading..." | "Loading..." |
| A play is running and the line is older than it | "Shown after the play" | Unchanged; it never includes this game |
| The game's last play is running and the season reply already counts this game | "Shown after the play" | "Loading...", as for any reply on its way: other words would tell that the game is ending |
| Request failed | As for the box score | "Couldn't load season stats." |

**Franchise roster card.** Its season row takes the words of Roster's season stats view for the same state (m4-season-stats-screens.md, States): "Working..." in the row while the reply is on its way; no row, only the sentence, for "No games played yet.", "Stats start with week 6. Nothing counted yet." and "This season started before stats were kept." A failed request goes to the sim error screen, as for all of Roster. Before the draft is over there is no season row, no caption and no request.

- These words fill the row across all columns, left aligned. The headings stay, so nothing moves when numbers arrive. The band stays too.
- **This game.** `gameLine` returns the line or one of the three states, by the rules of `boxNow` and `askStats` (DECISIONS.md, halftime stats); the card and the roster card both read it. Never read `this.box` directly. The roster card's "Today: no stats" becomes "No stats yet".
- **Season request.** On the franchise roster the card sends none: it reads the `teamStats` reply Roster asked for with its list. In a game, `teamStats` for the player's team when a card opens, and when paging reaches another team. Not again while paging one team. Ignore a reply for a team no longer shown. Never show numbers from an earlier opening: the week may have moved on.
- Ranks not here yet: values show, the ranks and heading fill in, the grid doesn't move.
- Nothing here can be wrong in a way the player corrects: it is recorded data. No confirm, no edit.

## Layout

Tokens only. Card: `color.overlay`, as now. Side padding 16 px. 8 px between blocks.

- **Header:** at least 60 px tall, team fill, the existing inset ring. The portrait tile is 60 px wide, flush with the left edge and full height, on `color.turf`, with a 2 px `color.bg` seam on its right. Text padding 4 px 12 px, centered. Name and meta wrap; the header grows and the figure stays at the tile's bottom.
- **Room for PR 88's logo:** it may take the header's right end, at most 40 px, and drops first when the name would wrap. It never replaces the portrait.
- **Portrait crop:** `PLAYER_GRIDS[buildOf(position)].S.set`, rows 0 to 9, the 10 middle columns (2 to 11 for mid and slim, 3 to 12 for big). Scale by whole device pixels, `k = figureScale` for a 60 px box of 10; draw it at `10k / bs` CSS px, never stretched, smoothing off. In a game use `fieldInk`, so it matches his figure; elsewhere the team's own ink. `aria-hidden`. It doesn't grow with text size.
- **Table:** 28 px rows (20 px line, 4 px padding) at 100% text, numbers right aligned and tabular. Headings `type.small` `chalkSoft`, cells `type.note`, row labels `type.small`. The table and its band run 8 px past the text on both sides, with 8 px padding inside. The band has the tier's inset ring (road white: its road ink) and square corners.
- **Table fit, measured, first that fits:** (1) as above; (2) row labels "Game" and "Season", full words to screen readers; (3) each row becomes its label on a line, then "CMP 12", "ATT 19" pairs that wrap, with the band behind both lines. Never sideways scrolling, never smaller text.
- **Ratings grid:** 12 px column gap (8 px at a card width under 360), 4 px cell padding, 1 px `hairline` under each cell. A label may wrap.

| Form | Card box | Ratings columns | Notes |
| --- | --- | --- | --- |
| Desktop rail | As now: the rail's width, 440 px on the wide stage | 3 | Square corners on the wide stage, as now |
| Over the calling panel | As now, up to 360 px | 3 | |
| Floating over the field | As now, 280 px | 2 | Table step 2 (**measured**: step 1 is 15 px too wide for a QB season line) |
| Phone 390 | `phoneCardBox`, unchanged | 3 | Header and footer pinned |
| Phone 320 | `phoneCardBox`, unchanged | 3 | Table step 1 fits at 100% text |
| Text 150% to 200%, any form | Unchanged | 1, label left, value and rank right | Table step 3. On a phone the header scrolls with the body, because pinned it would take a third of the card. The footer stays pinned. In a game on a phone the whole header band stops growing at 125%; on a roster, the name. Over 100% text a roster card under 266 px wide (phones of 320 to 360 px) drops the portrait, so no surname is split mid-word |
| Short landscape | Over the side column, unchanged | 3 | Header and footer pinned |
| Roster cards | The screen's own content area | 3; 2 under 300 px | No surface or shadow of their own, as now |

**Phone footer:** Previous, Next, Back, unchanged, 44 px, with 8 px above and below plus the safe area (12 px above today). Desktop keeps "M: next player. Esc or Enter: close."

**Fit, measured** in a throwaway page with the app's fonts, in the 331 px box the before screenshot shows: a quick-play QB takes 329 px, so no scroll. A franchise QB takes about 368 px, so the second ratings row scrolls. A tight end adds one ratings row, and a two-line name adds 25 px. At 320x640 (402 px box) both fit or miss by under 20 px. Real scrolling remains at 200% text and in short landscape.

## Scroll

The card keeps its scroll while it shows the same man: a late reply, a resize, Move up. Another man's card (Next, Previous, M, another mark), or a card opened again, starts at the top, so his name shows. The same on the roster cards.

## Behavior that must not change

M, Left, Right, Esc, Enter, tap on a mark, swipe, pause while open, focus return, card placement, no card for a generic huddle mark, no card during an Auto run. The dialog keeps its role, label and `aria-live`. No new motion.

Screen readers: the table is a real `table` with column and row headers and the hidden caption "Stats". Ratings are a `dl`: "Speed, 76, 11th". The band is never the only cue: the row is labeled. Under forced colors the band drops and weight 600 stays.

Choices: phone 3, quick-play roster card 4, franchise card at most 5. No change.

## What else must change

- **DESIGN.md:** the `card.panel` bullet (edited with this spec). When this is built, also: "Franchise screens at large text" (drop its two player card clauses), Contrast checks "Player card" (add the band, same pair as the header), and Art slots (add `card.portrait`).
- **docs/ASSETS.md:** a row for `card.portrait`: cropped in code from `mark.player`, no new art.
- **docs/specs/m2-game-day-ui.md 24:** a player card has no rating bars now. Pregame's tape is unchanged.
- **under-the-lights.test.ts**, the player card case: the `.mark-card .ratings ...` selectors move to the new cells with the same tokens (labels, headings and ranks `chalk-soft`; the hairline). Its overlay, focus ring and color checks stay.
- **The halftime stats and season stats tests:** only their readers of the old card wording. Every state and number they check must still be checked.
- Tests that read `.card-head`, `.team-band` and `--team-fill`, the "Rank of|Compared with" ban, `NO_PLAY_STAT`, `cardFooter` and `phoneCardBox` must pass unchanged. No test is weakened.

## Acceptance criteria

1. **PC1.** One function builds all three cards. With the same view model, their header, table and ratings markup is identical. The draft detail pane's markup is byte-identical to before.
2. **PC2.** For all 11 positions, the headings and fields equal the column table above, and every number equals the worker's reply.
3. **PC3.** An RB with 3 catches, a QB with a rushing touchdown and a WR with a carry each show the extra line in words, touchdowns included. A WR with only a carry shows "-" in every receiving column.
4. **PC4.** An OL shows no table and "Blocking stats aren't kept.", in a franchise with his starts.
5. **PC5.** Each state in the States table shows its words. While a play runs, neither the table nor Last play shows anything from that play.
6. **PC6.** In a franchise game both rows show and only "This game" has the band. In quick play and on the franchise roster there is one row and no band.
7. **PC7.** Captions match for: a normal week, a playoff game, a final game, `from` = 6, `kept` false, 0, 1 and 12 starts. The franchise roster card says every state in Roster's words.
8. **PC8.** In a franchise game `teamStats` goes out once when a card opens and once per change of team while paging. Opening or paging a card on the franchise roster sends none, and during the draft Roster and its card neither ask for nor show the season. Quick play never sends it. A late reply for another team changes nothing.
9. **PC9.** Franchise cards show no rank and send no `ranks` request, on the roster and in a game.
10. **PC10.** The portrait's pixels equal the cropped grid for all three builds, at device pixel ratios 1, 1.5, 2 and 3, each source pixel a whole square of device pixels. In a game its colors equal the field figure's, clash and road kits included.
11. **PC11.** At 390x844, 100% text, a quick-play QB's card opened from his mark in the opening formation needs no scrolling, and a franchise QB's needs at most 45 px.
12. **PC12.** At 320, 390 and 280 px card widths and at 100, 125, 150 and 200% text, nothing scrolls sideways or is clipped, with a season line of 502 attempts and 4,643 yards. Every column is there at every step.
13. **PC13.** At 200% text on 320x480 and in short landscape at 844x390 and 568x270, Previous, Next and Back stay visible, 44 px tall, and every fact can be scrolled to.
14. **PC14.** The keyboard, tap, swipe, focus and pause tests that exist today pass unchanged.
15. **PC15.** The band's text is at least 4.5:1 on all eight fills and road white. No gold, `color.select`, gradient or new color token is in the card.
16. **PC16.** A screen reader gets the full column names, "This game" and "This season" (or "Since week 6") at every fit step, and nothing from the portrait.
17. **PC17.** No change under packages/sim, packages/shared or data, no save change, no new dependency.
18. **PC18.** Joseph opens three cards on a phone and says who each man is and how he is doing without scrolling.

## Open questions

Each has a default, so the build isn't blocked.

1. Should the Last play sheet's names open that man's card? **Default: no, not in this build.** It is the best way to reach a defender after the whistle, but it is a new feature.
2. Is grass the right backing for the portrait? **Default: yes.** art-director confirms on a render of all eight fills.
3. Should the quick-play roster card keep its "Rating detail" row, now that ranks show on the card? **Default: keep it.** It still explains ties.
4. The elite pip and Elite section are in DESIGN.md but not built. **Default: leave them for their own spec**; the header and ratings cells have room.
