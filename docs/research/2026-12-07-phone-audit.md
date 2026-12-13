# Phone audit, 2026-12-07

Build: worktree `.claude/worktrees/m2-phone-layout` (branch m2/phone-layout, chunks 1 to 3 committed, chunk 4 replay uncommitted), dev server, in-app browser emulating 375x812 upright and 844x390 sideways. Touch mode forced by dispatching a touch pointerdown, because the emulator's clicks arrive as mouse events. Screenshots were taken but not saved; reproduce by playing Quick play from the main menu.

Findings, most important first:

1. **Taps per play.** A normal offensive snap takes 5 taps: Continue (dead ball) > Formation > Shotgun > Run or Pass > the play. The Run/Pass screen holds only 2 choices plus Back. Over roughly 65 offensive snaps that is about 325 taps on offense alone, before defense calls. Mobile sports games keep a snap to 1 or 2 taps (see the research file).
2. **Dead tiles on the first screen.** At 1st and 10, the Play type sheet shows 6 tiles and 3 are off (Kick "4th down or last 2:00 only", Same call "no earlier call", Earlier call "no earlier call"). Half the thumb zone is greyed out on most snaps.
3. **The help line never leaves.** "Hold a row to see it on the field. Lift to call it, slide off to cancel." sits under every sheet, every snap, costing two lines of a short screen. Onboarding text that never retires.
4. **Last play text repeats itself.** After an encroachment the headline read: "Flag before the snap: encroachment on #41 T. Greenhalgh (Quarrymen). Flag: encroachment on #41 T. Greenhalgh (Quarrymen)." and the note line under it said it a third time. The kickoff line also repeats the headline in the note ("Kickoff by #93 F. Ravenscroft, touchback." then "Kickoff by #93 Fletcher Ravenscroft: a touchback in the end zone."). On a phone this pushes the field down 3 to 4 lines. Also an orphaned "(" wrapped at a line end.
5. **Empty band during the play.** About 2 seconds into a play at 375x812, the area between the strip and the field (about 180 px, where the Last play line was) was empty black while the field sat in the middle. The moment that matters most had the field at about half the screen. May be mid-transition of the snap motion; needs checking against the spec's "snap" rules.
6. **Label collisions on the field.** The "1ST & 10" down tag sat on top of a receiver mark at the 40, and the "Flag" label overlapped two defender marks, at 7 px per yard.
7. **Sideways sheet scrolls.** At 844x390 the Play type sheet in the side column needs a scrollbar to reach Earlier call and Timeout. Tiles below the fold in a 6-tile menu.
8. **Field stale after the snap was waved off.** Sideways, after accepting the encroachment (1st & 5 at OWN 40), the field still showed the old formation at the 35 with the Flag mark.
9. **Keycap hints before the first touch.** Input mode starts as "keys" (`packages/app/src/ui/app.ts:526`) until the first touch, so the first screen on a phone shows "Space", "T", "1", "2", "Esc" keycaps. `matchMedia('(pointer: coarse)')` and `(hover: none)` were both true and could seed the mode.
10. **Menus are not phone screens yet (chunk 5, known).** Main menu rows sit mid-screen, not at the bottom; side notes like "(replaces your saved game)" and "(the old save is kept aside)" wrap into a 4-line column beside a 1-word label. No splash field.
11. **Load.** "Loading..." showed for about 5 to 8 seconds on the dev server before the menu appeared (not measured on a production build or a phone). 3.2 MB of data JSON in the repo; the app fetches about 10 data files. No service worker, no manifest yet (chunk 7, planned), so no offline play.

What is good: the score bug, strip, and field read well at 375; tiles are big and in the thumb zone; the field stays on screen while calling; the formation preview on hold works; the penalty choice sheet is clear.
