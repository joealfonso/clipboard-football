# One tap does one thing (phone)

## Goal

For a player on a phone, one tap does one thing: it never acts on one screen and then acts again on whatever appears under the finger.

## Cause

Menu rows and `opensOnPress` elements act when the finger lifts. The app swaps in the new screen, and then the browser sends the touch's `click` to whatever is now there. Menu rows ignore pointer clicks, but plain `click` listeners don't. Reproduced in Chromium touch emulation: tapping "Your team" on New franchise opens Pick your team and the same tap picks a team.

## Behavior

1. A touch or pen press that has already acted (on the press or the release) is used up. The browser `click` that belongs to it does nothing, anywhere on the page.
2. A touch or pen press that began on one screen (as `App.clickScreen` defines it) and whose `click` arrives on another does nothing.
3. If the press did nothing and the screen is the same, the click works as before, even if the panel was redrawn in between. A tap in a gap that the browser sends to a nearby control still works.
4. The next press starts fresh, however soon it comes.
5. Mouse clicks, keyboard, and clicks no pointer made (`detail` 0: Space or Enter on a focused button, assistive tech) are unchanged.
6. The mouse events a browser makes from a touch or pen (`mouseenter`, `mousemove`, `mouseleave`) hover nothing, and open or close nothing (Decision 6 of docs/specs/m2-phone-layout.md). By touch or pen an open player card closes by Back, system back, or a touch or pen tap that starts outside the card, the field and the board. What was tapped still acts (Skip, Speed, Last play); the close does not use up the press. A cancelled press closes nothing.

"Acted" means the app did something the player asked for: picked a row (an off row giving its reason counts), opened, closed or paged a view, skipped the intro, or moved the replay position. Highlighting a row, holding a tile for its preview, or closing a hover card on the way to a click does not count.

The rule lives in one shared place, not in each list's handler. No timers or delays.

## Non-goals

Moving lists to act on pointer-up, any layout or visual change, the team block on Pick your team (PR 88), schema or dependency changes.

## Milestone (one, shippable)

The rules above, plus the automated test.

## Acceptance criteria

1. Chromium touch emulation at 390x844, 320x568 and 430x932, each at 100, 125, 150 and 200% text (12 runs): one tap on "Your team" opens Pick your team and the team is unchanged. A second tap on a team row picks that team.
2. Desktop, mouse: one click on "Your team" opens the list with the team unchanged, and one click on a team picks it. Keyboard: the same with Enter and the arrow keys.
3. Touch: a tap that opens one of these does nothing else, and the next tap on it works: roster rows and the player card they open; the player card opened from a mark (field tap) and its Previous, Next and Back buttons, including a swipe that pages the card; week results and its game band; the Speed and Skip bar; the draft room tables, tabs and sort headers; the trade tables; the season tables and bracket.
4. Touch: tapping the matchup intro to skip it does nothing to the screen underneath.
5. Touch: a tap whose press did nothing still works when the panel is redrawn on the same screen between release and click.
6. Draft board: a quick tap after a tap that changed screens only selects a row. It never counts as a double tap that drafts.
7. A test in the repo (node, fake DOM, no new dependency) drives a touch press on "Your team" followed by the browser's click on a team row, through the app's own wiring, and checks the team is unchanged. It fails without the fix. It also checks that the next press and click picks, and that a `detail` 0 click still works. Existing tests stay as strong as they are.

## Edge cases

- The screen changes by itself between press and click (a worker reply, auto-advance): the click does nothing (rule 2).
- Some things change what is on screen without changing `App.clickScreen` (player card, replay mode). Rule 1 has to cover these.
- The press scrolls or is cancelled: no click follows, and nothing is left over for the next press.
- A click from a touch may not say it came from a touch in every browser. The behavior must not depend on that.

## Dependencies

None. `ClickPicker` and `clickPicks` (`ui/click.ts`) keep their current behavior.

## Locked and likely to change

Locked: rules 1 to 5, one shared place, no timers. May change: where the shared place lives.

## Open

- Real phone check (Joseph): not yet verified. Emulation does not prove iOS Safari or Android behavior.
- Criterion 6 comes from reading the code. The stray double tap has not been reproduced.
