# M3: the post-game win probability chart

Status: draft, 2026-12-19. Author: designer. Owner: Joseph.
Source, Joseph's words (2026-12-19): "after each game include the espn win probability like this", with two screenshots of a broadcast win probability panel. His picks the same day: the model is fitted from real NFL play-by-play; the chart shows on every game, his and the AI-simmed ones.

Scope: the chart, its card for one play, where they sit, how they behave and every state. The model, the data and the stored series are docs/specs/m3-win-probability.md (spec-writer). That spec's data contract wins wherever this file differs. The screenshots are a layout reference only: no broadcast's look, type, colors or marks, and no "Cover probability" tab (there are no spreads; the sportsbook is M10).

"Final" below means decided here, change only with a reason. "Open" means waiting on Joseph, art-director or the playtest.

## Problem

When a game ends, the Final screen says who won and the line score says how many points came in each quarter. Neither says when the game turned. A 24 to 20 game where the winner trailed by 10 with three minutes left reads the same as one where the winner led all day. Joseph wants to see that story after every game, his own and the AI's, the way a broadcast shows it: one line that rises and falls with each team's chance to win, and any play on it a touch away.

## User

There is no docs/research/personas/ folder. The working user is the one every M2 to M4 spec uses: Joseph and players like him. He knows football, plays on a laptop with keys or on his Android phone by touch (phone is first-class), and runs a franchise where most games are simmed.

Assumptions that carry decisions, each with its test:

1. **He reads the chart to find the turning point, not to confirm who won.** The band and the line score already say who won. This is why the chart opens on the biggest swing (decision 6). Test: in the playtest log, after opening the chart, where does he move the selection first? If End (the last play) is his first move in most games, the default should be the last play.
2. **On a phone he scrolls the Final screen to find the chart.** With four rows pinned at the bottom of a 375 by 667 phone, the chart starts below the fold (Layout). Test: in the phone playtest, does he reach the chart on his first Final screen without being told? If not, see Open question 6.
3. **Quarters of uneven width don't confuse him.** The x axis is plays, not minutes (decision 4). Test: ask him after his first look what the wide 4th quarter means. If he reads it as "longer in time", switch to elapsed time; it is one mapping function.

## Decisions

1. **After the game only. The ban holds everywhere else.** The chart appears on two screens: the Final screen of a game you coached (quick play and franchise), and the franchise box score sheet of any final franchise game. Nowhere else: not on halftime, not in the in-game box score (from Pause or Halftime), not in Last play details, the calling screen, pregame, team select, the hub, standings, schedule, week results rows, the bracket, trades or the draft. M2 decision 14, m3-calling-screen-playbook-and-routes decision 2, m4-franchise-screens decision 8 and m2-team-select stay in force. Why: a finished game's chart describes; a chart while a game can still change would advise. Final.
   - Rejected: a "Win probability" tab in the in-game box score. The tab would exist only after the final whistle, so the box score's keys would change between halftime and the end, and the Final screen already shows the chart one step earlier.
   - Rejected: a small line per game in the week results table. Not asked for, and it puts the phrase on a franchise summary screen (WP28 in the model spec).
2. **On the Final screen it is a section, not a row.** It sits right after the verdict line ("You win."), before Top players. Why: Joseph said "after each game include", so it must be seen without asking; the band and line score say who won and by how much, and the chart says how, so it follows them. It is the screen's own group (on desktop its own sheet, as Final's other groups are; on a phone a section of the one sheet). Rejected: a "Win probability" row opening its own sheet. It adds a choice and hides the thing he asked to see. Final.
3. **On the franchise box score it is a section inside the one sheet, between the line score and the team stats.** Why: the same order as Final (result, then how, then the numbers), and principle 6 (one sheet per screen) holds because it is a section of the existing sheet, under its own heading. This one screen covers every AI game: week results (F11), League's schedule and bracket, and team screens all open it. Your own franchise game shows the chart on its Final screen and again here when you open it later. Final. **Ruled 2026-12-20 by the lead:** this sheet's line score takes its swatches from `matchupSlots`, like the chart's plates and the week results hero, because one sheet must not show one team in two colors. Only this line score: standings, schedules and every other dense table keep each team's own color (m4-franchise-screens.md decision 12).
4. **The x axis is plays (the contract's `index`), not minutes (`elapsed`).** Each point gets the same width; quarter dividers fall where each period's first snap is. Why: the game is played one call at a time, so a play is its unit of time. The last two minutes, where most swings happen, often hold 15 to 25 snaps; by minutes they would be about 3% of the width (8 px on a 320 px phone), a near-vertical cliff that is the hardest part to read and to touch. By plays they get their real share. Rejected: elapsed time with equal quarters, the broadcast convention. It reads as a clock but squeezes the drama into a sliver. Cheap to reverse (one mapping function), so decided here and tested by assumption 3. Final unless Joseph says otherwise (Open question 2).
5. **Home on top, always.** The top edge is 100% for the home team, the bottom edge 100% for the away team, the home team's row above the chart and the away team's below. On a neutral site (the title game) "home" is the record's home team. Why: if the top followed "you", the same picture would mean opposite things on two box scores in the same week. Your team carries the "You" tag. Rejected: your team on top. Final.
6. **It opens on the biggest swing.** The selected point on open is the play point with the largest change in home win chance from the point before it (`|wp[i] - wp[i-1]|`, i from 1), the later one on a tie. The last point is a candidate only when the score changed on it (a walk-off score); otherwise the swing is picked from the other play points (with no other play point, it is the last point). Its card says "Biggest swing". Why the last-point rule (lead, 2026-12-20, from the playtest): the last point jumps to 100%, 0% or 50% because the game is over, so on a kneel or a stop as the clock ran out it was the biggest swing in 17 of 200 games (seed 14 play 137, a run for -2, 80.1% to 0%; seed 36 play 154, a pass for no gain, 84.9% to 100%), and it read as one play deciding the game. The hidden summary's "Biggest swings" follow the same rule. Why: it answers "when did it turn?" with zero input, which is what the chart is for (assumption 1), and it is the fun part of a close game. Rejected: the last play, the broadcast default, which shows 100% and 0%, facts the score already gave. Rejected: the kickoff point, which says the least. Open for Joseph (Open question 1); the default is cheap to change.
7. **Ruled 2026-12-19 by art-director (DESIGN.md "Win probability chart"): one neutral area, `color.wpArea` (chalk at 0.10), on both sides of the 50 line; team color appears only in the two team plates. No `TEAM_WP`, no `wp.areaAlpha`. This replaces the team-color proposal in this item.** **The line is chalk; the two halves are team color.** The line is `color.chalk`, 2 px, on every matchup. The area between the line and the 50 line is filled in the home team's color where the line is above 50, and in the away team's where it is below, so each team owns its half next to its own row. Why: a team-colored line fails 3:1 on the dark for red, cobalt, purple and black (2.61 to 2.77, black 1.10; DESIGN.md Contrast checks), and the line is the fact. The areas never overlap, so two close colors (the closest allowed pair is silver against lilac, 1.45) never sit on each other, and position (above or below 50) and the labeled rows carry the team in grayscale and every simulation. Hue is never the cue. Rejected: one area color under the whole line (it loses "who was ahead" at a glance). Rejected: solid full-strength team fills (half the chart in solid silver or orange is the brightest thing on the screen and outshouts the line). The area's exact color is a ruling art-director owns (Open question 4, and the DESIGN.md delta). Open.
8. **The selected play is marked with a playhead bar, never a dot.** A 1 px `chalkSoft` guide runs the plot's full height at the selected x, and where it meets the line sits a chalk bar 6 by 14 px, radius 3, with a 2 px casing in the panel's surface color. Why: off the field a chalk disc is the offense mark (principle 5), and the game's scrub bar already marks a moment with a bar, so this is the same object in the same job. Rejected: the screenshot's dot. Final.
9. **Percentages: whole numbers that always add to 100, never 0 or 100 before the end.** From the contract's permille `wp`: home `p = wp / 10`. If `p < 1`, home "<1%" and away ">99%"; if `p > 99`, home ">99%" and away "<1%"; else home `round(p)` (half up) and away `100 - home`. Only the last point can show "100%" and "0%" (a win) or "50%" and "50%" (a tie). Why: a model that said 100% with time left would be wrong the day a comeback happens; the contract clamps 1 to 999 for the same reason. Final.
10. **One card for the selected play, on the sheet, not boxed.** Under the away row: the play number with step buttons, the clock and situation before the snap, the play's line, the score after, and the change in win chance in words (Words). Why: principle 6 (no surface inside a surface), and the card is text that can sit on the sheet. It mixes no moments: situation from before the snap, score and chance after, as the contract defines. Final.
11. **The chart is one control that sets one value: the selected play.** Pointer: press or drag along the plot selects the point nearest the pointer's x, at once, no long press. Hover does nothing (a mouse crossing the chart on its way to the rows would lose the play). Keys: Left and Right step one point, Home and End go to the kickoff point and the last play, Page Up and Page Down go to the first snap of the previous and next period; with the chart focused, Down and Up also step (the ARIA slider pattern). The card's two step buttons are pointer shortcuts to the same value. Why: a 320 px phone gives each play about 1.4 px and a finger covers the card while dragging, so the buttons give exact steps by touch. Final.
12. **No motion of its own.** The line does not draw on, the playhead does not tween, the percentages do not count. Selection changes in one frame, like the scrub bar's playhead. The section arrives with its screen (Final's existing entrance, the box score sheet's rise). Why: principle 9 (motion marks a change the engine made); the game is over and nothing changed. Rejected: a draw-on in time with the score count-up, which would make you wait 600 ms to read the thing you came for. Final.
13. **It adds no decision.** House counting: the chart counts once (a control that sets one value); its keys and step buttons don't count again. Final in quick play: Box score, Rematch, New matchup, Esc, the chart (5). Final in a franchise: Box score, Continue, the chart (3). Franchise box score: Esc, the chart (2). Decisions on each: 0. Final.

## Reading order

1. The heading "Win probability" names the panel.
2. The line: the largest object and the only bright stroke, so its shape (close, blowout, comeback) is read before any number. This is the point of the chart.
3. The two percentages, the readout of the selected play, at display 28 rather than larger, because they are a readout of the selection, not the result (the band above already shows the result at 96 px).
4. The card: which play that was, and what it did.
5. The help line and key line last; they are help, in `chalkSoft`.

The screenshot leads with large percentages. Here they are smaller on purpose: on the Final screen they would compete with the score, and a percentage that changes while you scrub reads as a readout.

## Layout

Top to bottom, the same on both screens:

1. **Heading:** "Win probability", the sheet's group heading (`type.row` 600 `chalk`). 4 px under it, the help line (`type.small` `chalkSoft`), wrapping.
2. **Home row**, 12 px down: the team plate, the "You" tag when it is yours, and the percentage right aligned. Min height 44 px.
   - Plate: a flat team block (the bug's name plate construction), `radius.sm`, the tier's inset ring, padding 0 8 px, 28 px tall, the nickname in display 700 22 px in the slot's outline color. Slot from `matchupSlots(away, home)`, the same slots as that game's bug and face-off band. On a phone the nickname shrinks to fit, never under display 16, never cut; text caps at 125% (a fixed-height row, like the bug).
   - "You" tag: the bug's pill (`color.scoreBox`, `chalk`), 8 px after the plate.
   - Percentage: display 700 28 px tabular in a fixed box (`min-width: 4ch`, right aligned) so scrubbing never moves anything. The higher of the two in `chalk`, the lower in `chalkSoft`, both `chalk` at 50 (the tale of the tape's rule for the trailing side).
3. **Plot**, 8 px down. Its box: plot width by plot height, `clamp(120px, 0.45 x plot width, 200px)`, not scaled by text size.
   - Vertical padding: the 100 lines sit 8 px inside the box's top and bottom, so a line pinned at 99% and the 14 px playhead bar are never clipped.
   - Right labels column, 28 px wide, 8 px right of the plot (4 px clear of the focus ring): "100" at the top line, "50" at the midline, "100" at the bottom line, `type.small` `chalkSoft`, capped at 125% text, `aria-hidden`.
   - 8 px under the plot (4 px clear of the focus ring), a 18 px row of period labels ("1st", "2nd", "3rd", "4th", "OT", "OT2" from `periodText`), `type.small` `chalkSoft`, capped at 125%, each centered under its period's span. When two labels would come closer than 4 px they push apart, staying inside the plot; a label never hides.
4. **Away row**, 8 px under the period labels, as the home row.
5. **Card**, 16 px down (Words for its lines):
   - Label row: the step-back button, the label (`type.label` `chalkSoft`), the step-forward button. Buttons are the replay glyphs `scrub.stepBack` and `scrub.stepForward` (open chevrons, 2 px, round caps) in `chalk` on `color.surfaceRaised`, `radius.sm`, 44 by 44 px on phones and 32 by 32 with a mouse on desktop, `aria-label` "Previous play" and "Next play". At the first or last point the button is off: no fill, glyph `chalkSoft`, `aria-disabled`, its reason "first play" or "last play" in its name.
   - Fact line: display 700 22 px `chalk`: the period and clock, 12 px, the offense's side glyph (`hud.sideGlyph`, the disc, 14 px, in its colors), 6 px, the situation. The glyph and the situation are one unit: the line wraps before the glyph, never between them, and is never cut.
   - Score line: display 700 22 px tabular `chalk`, away first (the bug's order).
   - Play line: `type.body` `chalk`. Absent when the series has no text for the point (the model spec's storage fallback, its OQ2); nothing else moves when it is absent.
   - Chance line: `type.note` `chalk` (it states a fact).
   - Lines measure at most 640 px.
6. **Key line**, 12 px down, `type.small` `chalkSoft`: in keys mode, key hints "Left Right" Step through plays, "Home End" Kickoff, last play; in touch mode, "Drag along the chart, or use the arrows, to see any play." The line keeps its height when the input mode flips.

Sizes:

| Window | Where | Plot |
|---|---|---|
| 320 wide (stacked) | Final: one sheet, 16 px side padding, content 288 px; the plot starts 16 px further in, so a drag never starts within 32 px of the screen edge (the system back gesture, as the replay track). Box score: the dashboard sheet's phone form | 236 by 120 px, about 1.8 px a point at 130 points |
| 375 wide (stacked) | As 320 | 291 by 131 px |
| Short (sideways phone) | Final and box score take R9's split form: the chart in the left content column, rows right | the column's width less the inset and labels, by the same formula |
| Desktop | Final: its own group sheet. Franchise box score: inside the dashboard sheet, the section at most 960 px wide, left aligned with the tables | up to 200 px tall |

Everything in the section except the capped labels, plates and percentages follows the full text size. At 150% and 200% the help, card and key lines wrap; the plot's height doesn't change.

On a phone the Final screen's content scrolls above its pinned rows. With Quick play's four rows on a 375 by 667 phone the chart starts below the fold, after the band and line score (assumption 2, Open question 6). Nothing scrolls the screen to it on open. In every window Final opens at its top, even when its highlighted row is below the fold; moving through the rows scrolls the highlighted one into view (lead, 2026-12-20).

## Look

- Line: `color.chalk`, 2 px, round joins and caps, straight segments between points. 13.49 against `color.surface`, 11.76 against `color.overlay`.
- **Ruled 2026-12-19 by art-director (DESIGN.md "Win probability chart"): one neutral area, `color.wpArea` (chalk at 0.10), on both sides of the 50 line; team color appears only in the two team plates. No `TEAM_WP`, no `wp.areaAlpha`. This replaces the team-color proposal in this item.** Areas: the team's area color from the line to the 50 line, one flat color each, no alpha ramp, never a gradient. Proposed (art-director rules): a per-slot `TEAM_WP` color, the lighter by luminance of the slot's fill and end zone color (the mirror of `TEAM_MARKER`'s rule on paper, so black uses its #62666C end zone and does not vanish), at one alpha, `wp.areaAlpha`, proposed 0.16, over the panel's surface. At 0.16 the lightest slot (silver) over `color.overlay` is about L 0.065, under the grass's light stripe (0.067), so principle 1 holds. Decorative: the percentages and the card carry every fact.
- Gridlines: the 50 line 1 px `color.hairlineStrong`; the 25 and 75 lines and the two 100 lines 1 px `color.hairline`; period dividers 1 px `color.hairline`, the plot's full height. All solid. Rejected: the screenshot's dotted gridlines. Here a dotted line is the ball's flight, on the field and on the clipboard.
- Playhead: decision 8. The bar against the line is cut out by its casing; the guide in `chalkSoft` is help.
- Focus: `:focus-visible` on the plot draws the standard 2 px `chalk` ring, offset 2 px, around the plot box. No gold anywhere in the section: gold is the rows' cursor on Final.
- `forced-colors: active`: areas drop; the line is CanvasText, gridlines GrayText, the bar Highlight.
- Drawn as inline SVG in the DOM, the graphic `aria-hidden`. Why: about 130 points, crisp at any device ratio, CSS for forced colors, and text stays DOM text (M2 decision 1). Engineer may choose canvas if the screen-reader and forced-colors rules above still hold.

## Words

| Where | Text |
|---|---|
| Heading | Win probability |
| Help line | Each team's chance to win after every snap, from real NFL games in the same situation. It doesn't know either team's ratings. (The second sentence follows the model spec's roster-blind default; it is dropped if that changes. Wording of the first follows the final feature list.) |
| Card label, start point | Kickoff |
| Card label, a play | Play 87 of 131 (the point's `index` of the last `index`); ", biggest swing" after it on that point; ", last play" on the last point |
| Fact line, start point | 1ST 15:00, then KICKOFF (no glyph) |
| Fact line, a play | 2ND 4:03, (disc) HERONS: 1ST & 10 AT LANTERNS 39. The spot is named by the team whose half it is (`spot` under 50: the offense's nickname and `spot`; over 50: the defense's nickname and `100 - spot`; 50: "AT 50"). Goal to go: 1ST & GOAL AT LANTERNS 4. Period 5 and up: OT, OT2 |
| Score line | LANTERNS 7   HERONS 10 |
| Play line | the point's `text` |
| Chance line, a play | Chance to win, Herons: 50% before this play, 62% after. (Names the team whose chance rose; the home team when it didn't change. Before is the previous point.) |
| Chance line, start point | Chance to win at kickoff: Herons 54%, Lanterns 46%. |
| Chance line, last point | Chance to win, Herons: 81% before this play. Herons win. (or "Tie.") |
| Key line | Keys: Left Right Step through plays, Home End Kickoff, last play. Touch: Drag along the chart, or use the arrows, to see any play. |
| Loading | Loading win probability... |
| Unavailable, no stored series | Win probability isn't available for this game. It was played before the game kept it. |
| Unavailable, a game whose series was never made (the model didn't load when it was played, or the record gave none: `noModel`, `noSeries`) | Win probability wasn't recorded for this game. |
| Unavailable, any other cause (a reason the app doesn't know included) | Win probability isn't available for this game. |

Why "AT LANTERNS 39" and not "OPP 39": on a chart of two teams, and on AI games with no "you", OWN and OPP would read from the team with the ball, a third frame of reference. Why nicknames and not codes: franchise teams have no code (`FranchiseTeam` is id, place, nickname); a code is the bug's phone fit step, not a name.

The start point is labeled "Kickoff", never "50%": its value is the model's own (the home term moves it).

## States

| State | What shows | Status |
|---|---|---|
| Loading | Heading and help; both rows with "-" percentages; the plot box at its full size with its gridlines and no line, no labels; "Loading win probability..." centered in it, `type.note` `chalkSoft`; card and key line hold their space empty. No spinner (nothing loops). Height held, so Final's rows and the box sheet don't move when the series arrives. Quick play: until the worker hands over the series computed at the end of the game (or recomputed when Continue reopens a finished game, model spec OQ6). Franchise: until the worker's `gameWinProbability` read replies | Final |
| Ready | Everything above, the biggest swing selected | Final |
| Unavailable | Heading, then the one line from Words in `type.note` `chalkSoft`. No rows, plot, card or key line; the section shrinks. Causes: an old franchise save with no stored series (`unavailable`), a missing or invalid wp.json (the series function's error value), or a series the app rejects (fewer than two points, a non-terminal last point, a `wp` out of range, an index gap, or any point missing a field the contract requires or holding the wrong type). The app never draws part of a series and never computes one from the seed. A console warning names the cause and the game's seed | Final |
| Permission denied | Not applicable: nothing is asked of the browser | Final |
| Empty | Not reachable: a game that isn't final has no box score to open (F11 says "Not played yet."), and a final game has at least its start and last points | Final |
| Tie | Last point at 50: both rows "50%" in `chalk`, the line ends on the midline, "Tie." on the card | Final |
| Overtime | Periods 5 and up get dividers and labels ("OT", "OT2" in postseason); a short overtime gets a narrow span and its label pushes clear of its neighbor | Final |
| Blowout | The line rides near one edge in a large area of one team's color; the 8 px padding keeps the line and the bar whole; percentages read ">99%" and "<1%" until the last play; the biggest swing may be in the 1st quarter, and that is the true story | Final |
| No play text | The card without its play line (model spec storage fallback) | Final, if that fallback is picked |
| Text 150% and 200% | As Layout: wrapping lines, capped plot labels and rows, unchanged plot height | Final |
| Input mode flips | The key line swaps words, same height | Final |
| Resize or rotation | Re-lays out; the selection is kept by index | Final |
| Reduced motion | Nothing differs: the section has no motion | Final |
| Storage blocked | No effect: the chart reads the save or the worker, never writes | Final |

## Model output: uncertainty, wrong answers, no answer

- **Uncertainty.** The number is itself a probability, so the chart shows it as one: a percentage, never "will win". Whole percent, never 0 or 100 before the end (decision 9). No confidence band: the contract has no interval, and a band around the line would double the drawing for a nuance a player can't act on.
- **Where it is knowingly blind.** The help line says it doesn't know the teams' ratings, so a mismatch that starts near even reads as the model's limit, not a bug.
- **When it is wrong.** A team at 90% that loses is a comeback, and the chart shows it as one; that is the fun of it, not an error. A model that is miscalibrated is caught by the model spec's holdout gate, not by the player. Nothing in the game reads the number (model spec WP10), so a wrong one costs the player nothing in play.
- **No answer.** All or nothing: if the series is missing or fails the app's checks, the section shows Unavailable. No partial line, no interpolated point, no guessed value.
- **How a user corrects a bad output.** There is nothing to edit; the correction path is a report. The Final screen prints the seed, and the card prints "Play 87 of 131", which together reproduce the point with the model spec's series script. The playtester logs any point Joseph calls wrong that way.

## Accessibility

- The plot is one focusable element (`tabindex="0"`, `role="slider"`, `aria-label="Win probability, play by play"`, `aria-valuemin` 0, `aria-valuemax` the last index, `aria-valuenow` the selected index), in tab order after the section's heading and before the card's buttons.
- `aria-valuetext`, short so each step reads fast: "Play 87 of 131. 2nd 4:03. Herons 62%, Lanterns 38%." Start point: "Kickoff. Herons 54%, Lanterns 46%." The card is not a live region, so nothing is read twice; it sits right after the slider for anyone who wants the rest.
- A summary for screen readers, visually hidden, tied to the slider by `aria-describedby`: "Herons win 24 to 20. At kickoff, Herons 54%. The win chance changed sides 3 times. Lowest for the Herons: 18%, 3rd 9:40. Biggest swings: 4th 1:12, Herons 38% to 81%, (play text); ..." up to three swings, largest first. "Changed sides" counts the times the line crosses from one side of 50 to the other. Rejected: a table of every point; the slider steps through every one, and the box score's game log already lists every play.
- Keys work screen-wide on both screens, no focus needed, for Left, Right, Home, End, Page Up and Page Down: neither screen binds them today (rows dispatch maps arrows to "Left" and "Right" row keys, app.ts, and neither screen has such a row). The engineer confirms; any conflict means those keys need the chart's focus instead. Up and Down step only when the chart has focus, so they keep moving Final's rows otherwise.
- Touch: the plot uses `touch-action: pan-y pinch-zoom` (its sheet scrolls), so a vertical swipe scrolls and a sideways drag selects; pinch zoom stays. Targets: the plot is at least 120 px tall and full width; the step buttons are 44 by 44 on phones.
- Color is never the only cue: position (above or below 50), the labeled rows and the printed percentages carry every team fact. Contrast: line 11.76 or better; text as the tokens it uses.
- Reduced motion: nothing to reduce.

## Proposed DESIGN.md delta (art-director rules on it)

- New component `chart.winProbability`, with slots `chart.wpLine`, `chart.wpArea`, `chart.wpPlayhead`. Where it may appear: the Final screen and the franchise box score only.
- **Ruled 2026-12-19 by art-director (DESIGN.md "Win probability chart"): one neutral area, `color.wpArea` (chalk at 0.10), on both sides of the 50 line; team color appears only in the two team plates. No `TEAM_WP`, no `wp.areaAlpha`. This replaces the team-color proposal in this item.** New per-slot token `TEAM_WP` and the value `wp.areaAlpha` (Look). This needs a ruling against "Do not put a sheen or tint on team color" and Banned looks' "tinted team blocks": the area is a chart region bounded by the line, not a team block, and the bug's score box already flashes a team fill at 0.35. If art-director rules it out, the fallback is the play cards' zone fill (`chalk` at 0.10) for both areas, with the team plates carrying the team (Open question 4).
- The off-field playhead bar (decision 8) and the solid gridline rule (Look).
- Motion: none (decision 12), so Motion's list does not grow.

## Acceptance criteria

Test-writer writes these from this section.

- WPC1. The chart's section appears on the Final screen (quick play and franchise) and the franchise box score, and on no other screen: halftime, the in-game box score, Pause, Last play details, calling, pregame, team select, hub, standings, schedule, bracket, week results, trades and the draft show neither the section nor the words "Win probability". The model spec's WP28 test passes unedited.
- WPC2. On open, the selected point is the play point with the largest `|wp[i] - wp[i-1]|`, the later on a tie, where the last point counts only if the score changed on it; its card label carries "biggest swing". A game ending on a clock-out play never opens on that play.
- WPC3. Home is the top row and the top of the plot in every game, the user's team home or away.
- WPC4. Percentages follow decision 9 for every point of 1,000 sim series: they add to 100, "<1%" and ">99%" at the clamps, and 0 or 100 only on the last point; 50 wherever the wp rounds to it (495 to 504), per the data contract (amended by the lead 2026-12-19).
- WPC5. x is by index: point i sits at `i / last index` of the plot width; each period divider sits at its period's first snap.
- WPC6. Left and Right move one point, Home and End to the first and last, Page Up and Page Down to the previous and next period's first snap; a pointer press at any x selects the nearest point; the step buttons move one point and are off with their reasons at the ends; hover changes nothing.
- WPC7. The fact, score and chance lines for a point match its contract fields (situation before the snap, score and chance after), for start, play and last points, a goal-to-go point and an overtime point.
- WPC8. Loading holds the section's height: Final's rows and the box sheet's tables don't move when the series arrives (measured before and after).
- WPC9. Unavailable shows for an old save with no series, a missing wp.json and each malformed series in the States table (a null point or one missing a required field included, with no error thrown), with the words for its cause, draws no line, and never asks the worker to compute a series from a seed.
- WPC10. Layout at 320x568, 375x667, 667x375 and 1440x900, at 100% and 200% text: nothing overflows sideways, the plot is at least 120 px tall, on phones its left edge is at least 32 px from the screen edge, and the percentage boxes keep their width while scrubbing.
- WPC11. No gradient (CSS or canvas) and no motion in the section; the line is `color.chalk` on every matchup; the two areas never overlap.
- WPC12. Accessibility: the slider's role, values and valuetext; the hidden summary's facts match the series; focus ring on `:focus-visible`; forced-colors rendering as Look.
- WPC13. Choice counts as decision 13, checked by the existing cap test.
- WPC14. A card renders without its play line when `text` is absent, and nothing else in the section moves.

## Final and open

Final: decisions 1 to 3, 5 and 8 to 13, the layout, the words (pending the model's final feature list for the help line), the states, the model-output rules and accessibility.
Open: decisions 4, 6 and 7 (questions 1, 2 and 4), the area color, and the phone placement (question 6).

## Open questions

Settled by Joseph, 2026-12-19: OQ1 open on the biggest swing; OQ2 x by plays; OQ3 the start point at the model's own value. Model spec OQ2 settled as "store it all", so AI games keep their play text and OQ7 falls away. OQ4 settled by art-director's ruling (neutral `color.wpArea`); Joseph sees it on screenshots. Still open: OQ5 (not built), OQ6 (after the phone playtest).

1. For Joseph: open on the biggest swing (recommended) or on the last play, the broadcast default?
2. For Joseph: x by plays (recommended: the last two minutes get room to read and touch) or by game time with equal quarters, like the broadcast?
3. For Joseph, shared with the model spec's OQ3: keep the start point at the model's own value (recommended; it shows the home edge, and the card names it "Kickoff", not 50%), or force it to 50?
4. For art-director, then Joseph on a screenshot: team-colored areas at one alpha (recommended) against the "no tint on team color" rule, or neutral chalk areas with the team plates carrying the color?
5. For Joseph, not recommended now: a visible one-line story under the heading ("Comeback from 18%"). Fun, but not asked for; the screen reader summary already computes it.
6. For Joseph after the phone playtest: on a phone with four pinned rows the chart starts below the fold. Keep it (recommended until assumption 2 is tested), or move it above the line score on phones?
7. Depends on the model spec's OQ2 (save size): if AI games are stored without play text, the card works without its play line (WPC14). Is a card with only situation and score enough for AI games?
