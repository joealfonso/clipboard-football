# M4: Back up and load a franchise (design)

**Approved by Joseph, 2026-12-26, with the systems half.** Built in milestone B, except the Season review row (D). Sharing (C) was dropped on 2026-12-26, so the share rows and states below aren't built. File, checks, platforms, milestones (A to D) and his decision table: m4-save-backup-systems.md. This half owns screens, words, focus and phone layout. Names, dates and sizes in samples are made up.

## Result
- Two new rows, **Back up to a file** and **Load a backup**, sit on the franchise screens he already uses. Two new screens. No screen passes seven choices.
- Loading always stops at one screen that compares both franchises and opens on Back.
- The game never says a file was saved, because the browser doesn't tell it.

## User and problem
**User:** Joseph, weeks into a franchise that lives in one browser on one device.
**Problem:** clearing that browser loses it, and he can't move it to his phone. A Home Screen app starts with no franchise at all.
**Untested assumption:** he'll look for a backup on the Franchise screen. **Test:** in milestone B, ask him to get his franchise onto another device, with no hints. It passes if he finds the row in under 30 seconds.

## Where it goes
| Place | Why | Weak side |
|---|---|---|
| Franchise entry (F2) | He sees his franchise named there, next to the row that replaces it | One press deeper than the main menu |
| New franchise setup (F3) | With no franchise, the main menu opens this directly. A new phone lands here | "Load" sits among setup rows |
| Saved franchise error | A franchise that won't open is when a copy matters most | Four rows on an error screen |
| Franchise menu (F7m) | Back up without leaving the season | Hidden behind Esc |
| Season review (m5b, milestone D) | The last moment before box scores are cleared | No reminder before m5b |

New rows go after the existing numbered rows, so no key he knows changes. Main menu, Settings, hub and Draft menu stay as they are. Mid-draft, he backs up from F2.

## Choice count (most allowed is 7)
| Screen | Before | After | Decisions after |
|---|---|---|---|
| F2 Franchise entry | 3 | 5: Continue, New franchise, Back up, Load, Esc | 1 |
| F3 New franchise setup | 5 | 6: adds Load | 1 |
| Saved franchise error | 2 | 4: New franchise, Back up, Load, Esc | 1 |
| F7m Franchise menu | 4 | 5: adds Back up | 0 |
| Season review | 3 | 4: adds Back up | 2 |
| Back up (new) | | 2: Download or Share, Esc | 0 |
| Load confirm (new) | | 3: Replace, Back up this one first, Esc. 2 with nothing to replace | 1 |

## Changed screens
> **FRANCHISE** (F2)
> 1 Continue (Herons, week 5, 3-1)
> 2 New franchise (replaces the Herons franchise)
> 3 Back up to a file
> 4 Load a backup
> Esc Back

- **F3:** "5 Load a backup (from another browser or device)" after Start the draft. Off while the league is being built.
- **Saved franchise error:** 1 New franchise, 2 Back up to a file, 3 Load a backup, Esc Main menu. **It opens on row 2**, not on New franchise as today, because backing up is the row that loses nothing. Its text becomes, for both reasons: "This version of the game can't open your saved franchise. A newer version might. You can keep a copy before you replace it." Today it says "damaged" for most newer saves too, which would push him to throw away a good franchise. **Weak side:** a truly damaged one gets the same hope.
- **F7m:** "4 Back up to a file" after Save and exit.
- **Season review:** "3 Back up to a file (the only way back to these box scores)". Rows 1 and 2 keep their keys. After a backup he returns here and can still start the off-season.
- **F2c, replace confirm:** "This can't be undone." becomes "Only a backup file can bring it back." Same two rows.

## New screen 1: Back up
> **BACK UP TO A FILE**
> **Cobalt Bay Herons**, week 5, 3-1. Last saved Dec 26, 2:30 PM. Seed 2026.
> This is a copy as of now. Later weeks need a new one.
> Your week 5 game goes with it. In another version of the game it starts again from kickoff.
> clipboard-football-herons-2026-12-26-1430.json, 4.4 MB
> 1 Download the file
> Esc Back

- **Read order:** which franchise, how current, what the file won't do, then its name, so he can find it later.
- The third line shows only with a game in progress. In an iPhone or iPad Home Screen app, row 1 reads "Share the file".
- The file is made when the screen opens, so the press that shares is still fresh. **Weak side:** one more press than downloading straight from the menu.

## New screen 2: Load confirm
> **REPLACE THE HERONS FRANCHISE?**
> **This backup is older than what's here.** You'd go back from week 9 to week 5.
> **Here now:** Cobalt Bay Herons, week 9, 6-2. Saved Jan 3, 9:12 PM. Seed 2026.
> **In the file:** Cobalt Bay Herons, week 5, 3-1. Saved Dec 26, 2:30 PM. Seed 2026.
> Only a backup file can bring back what's here.
> 1 Replace with the backup
> 2 Back up this one first
> Esc Back

- **Read order:** the verdict, the two franchises, what he'd lose, the rows. Two columns on desktop, stacked on a phone. Bold is weight 600, never a new color.
- **Older goes by place, never by time.** Save and exit stamps a new time even when nothing changed, so an untouched old copy can carry the later time. The order is in the systems spec, down to plays called in a game in progress. When the place matches, it gives both times and calls neither ahead. **Weak side:** if he played on in both copies, the screen can't say that each has something the other lacks.
- Row 2 opens Back up. Esc there returns here, on row 2.
- With no franchise here: "LOAD THIS FRANCHISE?", the file's line, "1 Load it", Esc Back. It opens on Back too, so the rule never varies. **Weak side:** one wasted key when nothing is at risk.
- Row 1 writes, then opens where Continue would.

## States
| State | Exact words | Where, and what happens |
|---|---|---|
| Preparing | Row 1 off: "(preparing the file)" | Back up. "Working..." after 300 ms |
| Ready | Row 1 on | Back up. No message |
| Couldn't make the file | "Couldn't make the file. Your franchise is unchanged." | Back up. Row 1 stays off |
| Downloaded | "Check your downloads for [name]. If it isn't there, press Download again." | Back up stays open |
| Share handed over | "Handed to the share sheet. Check that it arrived where you sent it." | Back up stays open |
| Share cancelled | "Nothing was saved." | Back up |
| Share failed | "The share sheet didn't open. Nothing was saved." | Back up |
| Can't back up here | Row 1 off: "(this app can't share files here)" | Back up, Home Screen app with no share. Esc works |
| Picker open | None | The screen waits behind it |
| Picker cancelled | "No file chosen." If the browser doesn't report it, nothing | The screen he came from |
| Checking | "Checking the file..." after 300 ms | Same screen. Other rows wait, and Esc drops the check |
| Couldn't open the file | "Couldn't open that file. Nothing changed." | Same screen |
| Wrong file | "That isn't a Clipboard Football franchise. Nothing changed." | Same screen |
| Damaged or changed | "This file is damaged or was changed after it was made. Nothing here changed. Try another copy." | Same screen |
| Can't be read by this version | "This file isn't damaged, but this version of the game can't read it. It probably came from a newer version. Nothing changed." | Same screen |
| Too big | "That file is too big to be a franchise backup. Nothing changed." | Same screen |
| Storage blocked | Load row off: "(this browser window can't keep saves)" | Back up still works |
| Older than what's here | "This backup is older than what's here. You'd go back from week 9 to week 5." | Load confirm |
| Older, other places | The second sentence is "You'd go back from [here] to [file]", with the first pair below that differs:<br>Season: "Season 3, week 2" to "Season 1, week 9"<br>Off-season step: "Get to 53" to "the rookie draft"<br>Draft: "pick 412" to "pick 71"<br>Playoffs: the round names<br>Same week or round: "9 games final" to "2 games final"<br>Same game: "4th 2:10" to "kickoff", then "in your week 5 game" | Load confirm |
| What's here isn't stored | "What's here isn't saved in this browser. Back it up first." | Load confirm, under Here now. After a failed write |
| Newer, same franchise | "This backup is further along than what's here." | Load confirm |
| Same place, contents differ | "Both are at the same point, but they aren't the same." Both saved times are in the lines below | Load confirm |
| Matches what's here, which isn't stored | "This backup matches what you're playing, which isn't saved in this browser. Loading it saves it." Added in B, lead's words | Load confirm, in place of the unsaved line |
| Back up, after a failed write | "Not saved in this browser." in place of "Last saved ...". Added in B, lead's words | Back up |
| Load failed, and the old franchise couldn't be put back | "Couldn't load it. Your Herons franchise is open here but isn't saved in this browser. Back it up first." With nothing here before: "Couldn't open it. The backup is saved in this browser. Reload the page to try again." Added in B, lead's words | Load confirm, redrawn, highlight on Back |
| Couldn't read what's here | Load row off: "(couldn't check for a saved franchise, reload the page)" | F3 and F2. Never treated as no franchise |
| What's here changed while he decided | "What's here has changed. Check again before you replace it." | Load confirm, redrawn, highlight on Back |
| Different franchise | "This is a different franchise." | Load confirm |
| Same file | "This backup matches what's here. There's nothing to load." | Same screen, no confirm. The contents match what is stored, not only what is in memory |
| What's here won't open | "Here now: a franchise that won't open." Team and seed if they can be read | Load confirm. No older or newer line |
| Saved time missing | "Saved time unknown." | Either screen. The place still decides older or newer |
| Game in progress is kept | "Its week 5 game picks up where it stopped." | Load confirm |
| Game in progress restarts | "Its week 5 game starts again from kickoff. Everything else is kept." | Load confirm, above the rows |
| Load warnings | "Made by another version. Some checks were skipped." | Load confirm, then today's hub line |
| Writing | "Loading the franchise..." | Load confirm. Every key waits, Esc included |
| Write failed | "Couldn't save it in this browser. Your Herons franchise is unchanged." With nothing here: "Couldn't save it in this browser. Nothing was loaded." | Load confirm, highlight on Back |
| Loaded | "Loaded from your backup: Herons, week 5, 3-1." | Status line of the hub or draft room, until the next key |

A message stays until he picks a row or leaves. Arrow keys don't clear it.

## Keys, touch and focus
- Number keys, arrows, Enter, Space and Esc work as on every menu. **Held keys do nothing on these rows, number keys included.** Today only Space and Enter ignore repeats, so a held 1 would download again and again.
- **The picker opens inside the key press or tap itself**, with no wait before it. Clear the last choice first, or picking the same file twice does nothing.
- **Opens highlighted:** Back up on row 1. Load confirm on Esc Back. Saved franchise error on Back up.
- **After the picker or share sheet closes,** focus returns to the row that opened it, also after a refusal. The Esc or Enter that closed it must not reach the game.
- Leaving Back up returns to the row that opened it.
- Touch rows are 44 px or taller and show no resting highlight, as today. A tap needs no hold or swipe.

## Screen readers
- Every state above is announced once, politely, through the existing status line. Off rows read their reason.
- Load confirm puts focus on the last row, so opening it announces the title and verdict first: "Replace the Herons franchise? This backup is older than what's here. You'd go back from week 9 to week 5." Back's description points to both franchises.
- "Here now" and "In the file" are headings, read in that order. A size reads "4.4 megabytes".

## Phone, text size and motion
- **Desktop layout (2026-12-27):** both new screens use the Game Day split frame, `m2-game-day-ui.md` GD61 to GD66. On desktop that replaces the layout and 200% text rules here; words, choices, keys and focus stay as written.
- **375 px:** one column, rows pinned at the bottom, text scrolls above.
- **320 px:** the same. The file name breaks at its hyphens and is never cut.
- **200% text:** one column at any width. If the rows would take more than half the height, they follow the text (existing rule). Load confirm still opens scrolled to the top, so the verdict shows before the rows. **Weak side:** Back can start below the fold.
- A refusal scrolls into view if it lands off screen.
- No new color, icon or motion. Existing screen changes are instant with reduced motion.

## Rejected
- **Rows on the main menu or Settings:** Settings is about the device, and the main menu is for starting to play.
- **One "Backups" row opening its own menu:** fewer rows on F2, but a press that only leads to two more.
- **Skipping the confirm when nothing is here:** faster, but he couldn't check that it's the right file.
- **Typing a word to confirm:** slow on a phone. Opening on Back already stops a stray Enter.
- **Drag and drop:** no use on a phone, and a second way to do one thing.
- **Popup, badge, reminder or seven-day warning:** Joseph ruled the warning out. The rest nag.

## Needed from systems
1. The check returns the file's place in full (round, week, record), plus older, newer, same place, identical or different.
2. The Load confirm can be drawn without replacing the open franchise.

## Acceptance criteria
| id | Passes when | Fails if |
|---|---|---|
| SB1 | Every screen has exactly the choices in the count table, and existing number keys do what they did | Over 7, or a key moved |
| SB2 | The picker opens from Enter, Space, the number key, a tap and a screen reader's click, in Chrome, Safari and Firefox | Any one is blocked |
| SB3 | Load confirm opens on Back every time, and Enter there writes nothing | It opens on Replace, or anything is written |
| SB4 | Every state shows its exact words, and is announced once | A missing, different or repeated message |
| SB5 | No screen says a file was saved after a download or share | "Saved" describes the file |
| SB6 | A week 5 copy re-saved today still reads as older than week 9 of the same franchise | It reads as newer |
| SB7 | After the picker or share sheet closes any way, focus is on the row that opened it and the screen hasn't changed, unless the file passed | Focus is lost, or Esc also leaves the screen |
| SB8 | Holding any key starts at most one download, share, picker or replace | A repeat |
| SB9 | Picking the same refused file twice gives its message twice | The second does nothing |
| SB10 | With storage blocked, Load is off with its reason and Back up works | Either is wrong |
| SB11 | At 320, 375 and 1280 px, at 100% and 200% text, nothing is cut or scrolls sideways, and the verdict is visible when Load confirm opens | Any cut text or a hidden verdict |
| SB12 | Keyboard alone, touch alone and a screen reader each finish a backup and a load | Any gets stuck |
| SB13 | In grayscale, the verdict and off rows still read clearly | Meaning is lost |
| SB14 | No popup, badge, reminder or seven-day warning appears anywhere | One does |
| SB15 | Joseph finds the backup row in under 30 seconds, and says from Load confirm which copy is further along | He misses either. Revisit placement or the verdict |
