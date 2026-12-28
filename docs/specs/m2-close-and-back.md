# Close button and phone Back

Status: ready to build. Designer, 2026-12-28. "Final" unless marked open.

## Problem

Joseph, playing on 2026-12-28: "When I go into a menu there's no way to get back. If I press back it goes to the last webpage. I need a close button."

Seen in Chromium on 11d97c47:

- Controls, 390x844: its Back row is at y 2023, under the whole list.
- Settings and New franchise: Back looks like one more setting, on phone and desktop. Sideways it is below the window's edge.
- Pick your team, League, Roster, Compare teams: Back or Close is one button in the bottom bar.
- The browser's Back in any menu before a game leaves the site.

For: a player on a phone who opened a screen and wants out without reading it. Desktop gets the same button.

## Decisions

1. **One Close button, top right, on every screen that Esc closes** (table below).
   - The word "Close", no icon. An X is the defense's mark in this game, and the calling plate already shows one in this corner. An arrow alone needs learning. Joseph asked for a close button.
   - Always "Close", even when it leads to another menu (Game pace closes to Settings). One word in one place is easier to find than two.
   - Top right, because on a phone that is where Menu sits: the thumb that opened the pause menu is already there. Rejected: the bottom bar, where it reads as one more choice.
2. **It does what Esc does there.** Close, Esc and the phone's Back run one action. Close and Back skip the guards meant only for a real key (the file picker's Esc guard, key repeats): after a cancelled file picker the first tap on Close closes.
3. **Where Close shows, the Esc row or button isn't drawn**, on phone or desktop. The bottom legend's "Esc Back" goes too, because the button carries the Esc key hint. Two ways out that look different is what confused him.
   - The screen models keep their Esc row, because that row says what Esc does. Drawing, highlight, arrows and Enter skip it.
   - Screens with no Close keep their Esc row as it is.
4. **The browser's and phone's Back goes up one screen anywhere past the main menu.** On the main menu it leaves the site. This replaces the menu half of Decision 11 and PH17 in m2-phone-layout.md, and settles "Android Back in franchise screens".
5. **Close is not one of a screen's seven choices.** It has no number and never takes the gold highlight.

## Screens

"Close" does what the last column says. So do Esc and Back.

| Screen | Close | What it does |
|---|---|---|
| Main menu | No | Nothing is under it. Esc does nothing, Back leaves the site |
| Settings, Controls | Yes | To the main menu, Pause, Franchise menu or Draft menu, whichever opened it |
| Game pace | Yes | To Settings |
| Saved game error, saved franchise error, "franchise route" screen | Yes | To the main menu. Replaces the Back or "Main menu" row |
| Franchise entry | Yes | To the main menu. While a backup is being checked, the first press drops the check, as Esc does |
| New franchise | Yes | To the screen before it |
| Pick your team | Yes | To New franchise, team unchanged |
| Back up to a file | Yes | To the screen that opened it |
| Replace franchise, Load or replace with a backup, Auto-draft the rest | No | A question: Back is the safe answer and stays a row beside the other one |
| Draft room, Picks in | No | Esc opens the Draft menu. Its Menu button stays |
| Draft room's player sheet (phone) | Yes | Shuts the sheet. Its own Close becomes this one |
| Auto-drafting | No | Esc does nothing until the recap |
| Draft menu | Yes | Resumes the draft |
| Draft log, Compare teams | Yes | To the screen that opened it. Compare's own Close button goes |
| Draft recap, hub, week results | No | Esc opens the Franchise menu. That row or button stays |
| Champions | No | Continue is the way on. Esc does nothing |
| Franchise menu | Yes | To the hub, recap or week results |
| League, franchise roster, player card (roster), franchise box score | Yes | To the screen that opened it |
| Trade | Yes | To the hub. While an answer is out it stays and says so, as Esc does |
| Trade with (partner list) | Yes | To Trade, or past it when no partner is chosen |
| Pick your guy, Your guy | Yes | To the screen before. Replaces "Not now" too: nothing is picked, and the hub's row still offers it |
| Pregame | Yes | To the main menu, or the hub in a franchise |
| Quick play roster, player card, rating detail | Yes | To the screen before |
| Calling screens, coin toss | No | Menu on the first screen, the Back tile on later ones, both in view |
| Live play | No | Nothing to close |
| Pause | Yes | Resumes. Row 1 Resume stays |
| Sim ahead, box score, game log | Yes | To the screen that opened it |
| Details (desktop), Last play sheet (phone) | Yes | To the screen that opened it |
| Replay mode (phone) | No | "Done" is already at the top right, pinned. Unchanged |
| Player card in a game, phone | In its footer | Closes the card. The footer's "Back" now says "Close" |
| Player card in a game, desktop | No | It closes when the mouse leaves, or by Esc or Enter, as its hint says |
| Notice | No | Continue is the only way on |
| Halftime | No | Esc opens Pause. The Menu row stays |
| Final | No | Its rows are the way on |
| Something went wrong in the game | No | "Main menu" leaves the game: a real answer |
| Page error, loading, window too small | No | No screen to close |

Why the in-game player card differs: it is a small card beside a mark, opening above or below it, so its top right moves. Its footer is pinned under the thumb, and PR 94 keeps that footer.

A later screen that Esc closes gets Close by default.

## Look and place

- Fill `color.surface` with `color.surfaceRaised` over it (opaque, so nothing shows through), 1 px `color.hairlineStrong` edge, `radius.md`. "Close" in Inter 600 15 px `chalk`, following the text size. At least 44 px tall and wide on every form, padding 0 14 px.
- With a keyboard, the key hint "Esc" sits before the word; in touch mode it is hidden and gives up its space. The right edge never moves.
- Hover and pressed: `color.select`. Focus: the standard `chalk` ring. No gold, no motion of its own.
- Accessible name: "Close" and the screen's title ("Close Settings"). `aria-keyshortcuts="Escape"`.
- On opening, focus goes where it goes now. When the screen has no other row (Controls, box score of a franchise game, rating detail), Close takes focus, so Enter closes it.
- Tab reaches it right after the title.

### The header line

On phones and on every dashboard frame, the screen's title and Close share one header line. It stays at the top while the content scrolls under it, on the screen's own opaque color.

- Phone, menu mode: at the window's top, inside the safe areas, 16 px from the sides.
- Phone, over a game or the draft room: the top line of the sheet, 12 px from its right edge. The bug stays visible above it. Sideways, the sheet's own top right, whether it spans the window or the side column.
- A title too long for one line wraps beside Close, never under it. If the line would then pass a quarter of the window's height, the title scrolls away with the content and a line with Close alone stays.
- Pregame: its "Pregame" label is the title.

```
Phone, menu mode          Phone, over a game       Phone, sideways (split)
+----------------------+  +---------------------+  +--------------------------------+
| CONTROLS     [Close] |  | bug                 |  | NEW FRANCHISE          [Close] |
|----------------------|  |---------------------|  |--------------------------------|
| Pick a row   Tap it  |  | PAUSED      [Close] |  |            | Your team         |
| Preview a call ...   |  | 1 Resume            |  |            | Draft position    |
| (scrolls)            |  | 2 Last play details |  |            | (scrolls)         |
+----------------------+  +---------------------+  +--------------------------------+
```

### Desktop

- Split and reading frames (Settings, Pause, box score, player card and the like): a 48 px band at the top of the right dock, `color.surface`, with Close at its right end and a 2 px `bg` seam under it. The rows start under the band. In a game it is under the bug's bar, and the bar doesn't change. The dock's list scrolls under the band, never with it.
- Pick your team: the same band over the team list.
- Pregame: at the window's top right, over the face-off, 12 px in from both edges. If it would touch the home side's words, those words move down, not Close.
- Dashboard frames (League, Roster, Trade, franchise box score): the header line.
- Boxes over the draft room or a trade: the box's title line, at its right end.

```
Split frame, 1280x800                       Dashboard frame
+------------------------+----------------+ +----------------------------------------+
| SETTINGS               |    [Esc Close] | | LEAGUE                     [Esc Close] |
| Changes every screen.  |----------------| | Standings Schedule Bracket ...         |
|                        | 1 TEXT SIZE    | | table (scrolls)                        |
|      (field)           | 2 REDUCED ...  | |                                        |
+------------------------+----------------+ +----------------------------------------+
| Enter Pick                              | | 1 to 5 Tab  V View  Enter Roster       |
+-----------------------------------------+ +----------------------------------------+
```

## One tap

Close acts on the click, and only when the press started on that same Close button on that same screen. A keyboard or screen reader press always counts. Why: Close can sit where a row was a moment ago, and until PR 97 lands the opening tap could close the new screen at once.

Lead rulings, 2026-12-28:

- A fast double tap on Close closes one screen. After Close, Esc or Back closes a screen, a press on Close that starts within `touch.rowGuardMs` (300 ms) does nothing, by touch and by mouse. Separate quick presses of the Esc key still each count.
- Esc held down closes one screen. Its key repeats do nothing on any screen, as those of a held number key already do. Backspace, the same key here, follows it.

## Browser and phone Back

Today back.ts keeps one history entry and puts it back after each Back. That can fail on Joseph's phone. Chrome's Back button skips entries a page adds without a touch, and after a Back the earlier touches stop counting. So the second of two Backs in a row could leave the site from Game pace. (Source: Chromium's history_manipulation_intervention.md, read through a search summary; the page itself was blocked here. Not reproduced: Playwright's Back doesn't go through Chrome's button.)

So the entries go on when screens open, not after a Back:

1. **Levels.** The main menu is level 0. A screen's level is the number of screens to close to reach it. A game's or franchise's base screen is level 1. Each menu, sheet, player card, replay mode and later calling screen over it adds one.
2. **Entries.** The app holds one entry per level, each carrying its number, plus one spare where Esc opens a menu instead of closing (calling, draft room, recap, hub, week results, halftime). Never more.
3. **Adding** happens only when the player has touched, clicked or pressed a key other than Esc since the last Back. Otherwise it waits for the next such input. Nothing is added in answer to a Back.
4. **Back** (a `popstate` to a lower number) runs Esc's action once, however far the browser jumped.
5. **Going up by Close, Esc or a row** takes the extra entries off in one step. The app's own steps never count as a Back. While one is under way the app starts no other; when it lands, the app settles to the screen showing then.
6. **Forward** onto an old entry is undone. It never opens or closes a screen.
7. **Reload** in a menu shows the main menu, as today. Entries left from before the reload are kept in the count and not touched at load, for the reasons in back.ts. They are used before new ones are added. The first Back on the main menu then clears what is left, and the next one leaves the site: two presses at most, as today.
8. **No traps.** Where Esc does nothing (auto-drafting, a franchise's Final, window too small), Back does nothing visible and isn't put back until the next touch. So Backs in a row always end by leaving the site. Games and franchises are saved after every play or change, so that loses nothing already saved. A page error counts as level 0.

Known limit (lead ruling, 2026-12-28): where Esc acts but the screen stays (Trade waiting for an answer, a backup being checked), Back uses up an entry. A second Back without a touch between may then leave early or land a level short. Accepted. The entry isn't put back at once, because Chrome's Back button would skip one added without a touch (rule 3); the next touch or key puts it back.

Known limit, reloads (lead ruling, 2026-12-28): CB16's two presses hold where the browser keeps one page for the old entries, which is what Chromium does (measured). In a browser that loads the page again for each entry from before the reload, leaving takes one press per old entry plus one, so three from a menu one level deep. The phone-foundations reload tests model that browser and expect three. Not checked in Safari or Firefox.

Known limit, calling screen (rules 2, 3 and 8): three Backs in a row from a game's calling screen, with no touch or key between, leave the site. The game is saved after every play.

The address never changes. No save, worker or dependency change.

Rejected: keeping one entry and re-adding it (above). Entries with addresses per screen: a reload or shared link would then have to open that screen, which nobody asked for.

## Words

- Controls, touch, "Go back": "Tap Close or Back, or use your phone's back gesture or button".
- Controls, keys, "Esc, Backspace": "Close or go back one screen. On the first call screen and the franchise hub, open the menu".
- Everything else on Controls stays true, including "Tap Menu at the top right".
- Comments that say menus keep no history entry (back.ts, app.ts) change with the code.

## States

| State | Close |
|---|---|
| Content loading or empty | Shown from the first frame, works |
| Saving or writing a backup | As Esc: it closes, or stays where Esc stays. Never dimmed |
| 200% text | Whole word, in view |
| Reduced motion | Same |

## Meeting the open pull requests

- **PR 94, player cards:** no change to the card's header or content. They meet at `cardFooter()` in app.ts (one word) and at tests that expect "Previous, Next, Back". On roster cards the header line is above PR 94's card.
- **PR 91, calling screen:** the calling screen and top bar aren't touched. Its Why sheet closes by Esc, so it owes a Close in this style when the second of the two merges, and it adds a level for Back.
- **PR 97, one tap does one thing:** it targets m1/full-game. Its shared rule will cover Close as well; keep the rule above until then. Its text says a card closes "by Back": the button now says Close.

## Acceptance criteria

Sizes: 320x568, 390x844, 430x932 upright; 844x390, 667x375 sideways; 1280x800 and 1920x1080. Text at 100% and 200%.

- **CB1.** Every screen marked "Yes" shows exactly one Close button. Every screen marked "No" shows none. The test lists every overlay id, so a new one fails until it is ruled on.
- **CB2.** At every size and text step, Close is wholly inside the window and safe areas, at least 44 by 44 px, on top at its center point (`elementFromPoint`), at scroll top, middle and end.
- **CB3.** Its right edge is within 32 px of the right edge of the window, or of the sheet, box or side column it closes, and it is on that surface's first line.
- **CB4.** On each "Yes" screen, Close, Esc and Back from the same start give the same stack, highlight and status.
- **CB5.** One tap closes one screen. A tap that opens a screen under the finger never presses its Close. After a cancelled file picker, the first tap on Close closes.
- **CB6.** No "Yes" screen draws an Esc row, bar button or "Esc Back" legend hint. Arrows never land on a row that isn't drawn. Esc and Backspace still work. "No" screens keep their Esc row.
- **CB7.** On Controls, franchise box score and rating detail, Enter closes the screen on opening.
- **CB8.** Close's accessible name starts with "Close" and has the title; `aria-keyshortcuts` is "Escape". Text contrast is at least 4.5:1. The seven-choice test doesn't count it.
- **CB9.** The in-game phone card's footer reads Previous, Next, Close, each 44 px. Replay mode still shows Done.
- **CB10.** At 100% text no row, table or title is covered or cut by the header line or dock band, and no list that fits today at 1280x800 needs scrolling.
- **CB11.** Main menu, Settings, Game pace, then Back twice with no input between: Settings, then the main menu. A third Back leaves the site. The same through franchise entry, New franchise, Pick your team; and hub, League, roster, player card down to the hub.
- **CB12.** With a fake history that skips entries added without input since the last Back, CB11 passes, and Back from a call screen twice gives Pause, then the call screen.
- **CB13.** Opening and closing Settings 20 times, by Close, Esc and Back, never leaves the app holding more entries than rule 2 allows. On the main menu one Back then leaves.
- **CB14.** Close and an immediate tap on another row, before the browser reports the step: the new screen is up, and one Back closes it.
- **CB15.** After Back to the main menu, Forward changes nothing on screen, and the next Back leaves.
- **CB16.** Reload in Game pace: the main menu, no added entry. Opening Settings and pressing Back closes Settings. From the main menu, leaving takes two presses at most, after any number of reloads.
- **CB17.** In a game Back still does what Esc does on every screen. On screens where Esc does nothing, repeated Backs leave the site.
- **CB18.** The two Controls lines read as in Words.
- **CB19 (Joseph's phone, Chrome).** CB11 with the real back gesture and no touch between. If it fails, Back comes back to design. Close is not held up by it.

Tests this supersedes: those that expect a drawn Back row on a "Yes" screen, "Back" in the card footer, no entry in menus, or exactly one entry in a game (phone-foundations and its spec test). Change them to these rules, name this spec in each, and drop no other check in them. Tests of screen models that list an Esc row stay as they are.

## Open

- CB19, above.
- A tablet in the desktop layout has no Close on the in-game player card. Left out: PR 97 closes it by a tap outside.
