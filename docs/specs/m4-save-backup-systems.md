# M4: Back up and load a franchise (systems)

**Approved by Joseph, 2026-12-26: all eight decisions, as recommended** (docs/DECISIONS.md, Save backup). Milestone A is built, headless; B to D are not. Screens, wording, choice counts, focus and phone layout: m4-save-backup-design.md. This half owns the file, the checks, replacing, platforms and tests. Numbers are labelled **measured**, **designed** or **arithmetic**.

## Result
- One franchise goes into one readable JSON file and comes back byte for byte.
- A bad file changes nothing. Nothing is written before he confirms.
- It is also the only way to move a franchise from iPhone Safari to a Home Screen app: they [share no storage](https://web.dev/articles/storage-for-the-web).
- The franchise save schema doesn't change. The file is a new format.

**Goal:** Joseph can keep a copy of a franchise that takes weeks to play, and move it to another device.
**Non-goals:** quick game (its save dies with any code change), settings, playtest log, cloud or account sync, save slots, automatic backups, undo, compression, signing, using another franchise's teams in M9.

## The file
`{ "format": "clipboard-football-franchise", "fileVersion": 1, "savedAt", "sha256", "save" }`, in that order.

- `save` is the franchise state as stored. Nothing else from the device goes in: no settings, log, email or device info.
- `savedAt` is the stored record's `writtenAt` (the time of export if there is none). The imported record keeps it, so his copies stay in order. That means that right after an import, the main menu may still open on a newer quick game.
- `sha256` covers the UTF-8 bytes of `JSON.stringify(save)`, worked out again after parsing. Re-indenting passes. A changed value in `save` fails. `savedAt` is not covered.
- It works without `crypto.subtle` (plain http), using the app's own sha256.
- Name: `clipboard-football-herons-2026-12-26-1430.json`: nickname cut to a-z, 0-9 and hyphen, local time of `savedAt`.
- "Byte for byte" means `JSON.stringify(save)` before export equals it after import.
- Export takes the franchise as the app last saved it, from memory, so it works when storage is blocked or a write has just failed. A stored franchise that won't open is exported as is. If it can't be turned into JSON, the app says so and makes no file.
- Size: a finished season with everything M5 adds is 4.52 to 4.58 MB (**measured** 2026-12-26, docs/PERF.md; 4.39 MB before M5). gzip would make it 0.80 to 0.81 MB (**measured**). Rejected: it adds a bomb guard and an unreadable file to save the size of one photo.

## Import: checks in order
Each step stops on failure. The designer words the four refusals.

| # | Check | On failure |
|---|---|---|
| 1 | At most 16 MB (**designed**), checked before reading | too big |
| 2 | Parses as JSON (a leading byte order mark is ignored) | damaged if the text opens with `{` and has our format string near the start, else wrong file |
| 3 | `format` matches | wrong file |
| 4 | `fileVersion` is 1 | a higher whole number: can't read (newer). Anything else: damaged |
| 5 | `savedAt` is a time, `save` is present, `sha256` matches. An error while hashing (very deep nesting) counts | damaged or changed |
| 6 | The worker's `parseFranchiseSave`, then `restoreFranchise` | can't read |
| 7 | Confirm screen | Back: nothing happens |
| 8 | Write, then the worker loads it, then it opens | write failed, the old franchise stays |

- **Can't read** covers step 6: "This file isn't damaged, but this version of the game can't read it. It probably came from a newer version." A newer save looks like this because the schema is strict: an added field reads as damaged, not unknown version (**measured** with `lines`). *Weak side:* a real bug or a hand edit with a new checksum gets the same words.
- Step 6 is a **new read-only check** in the worker protocol. Today's `load` replaces the live franchise when it succeeds, so it can't be used to check. The check changes no state, game in progress or box score.
- The check reports what the confirm needs: team, where it stands (season, phase, round or week, games played, record), seed, load warnings, and whether a game in progress is kept or restarts.
- If the game's own franchise data didn't load, both are off: the main menu already switches the Franchise row off then, and its reason stays as today.

## Replacing and failure
- The confirm shows both franchises: team, where it stands, when saved. For the same franchise (same seed and team) it says which copy is further along: by season, then phase, then place in it. Phase order inside a season is off-season (m5b), draft, regular season, playoffs, complete. Place is the off-season step and picks made, draft picks made, games final, then plays called in a game in progress. When all of that matches, it gives both saved times and calls neither ahead. Save and exit stamps a new time even when nothing changed, so time alone would mislead. A file identical to the **stored** record stops with "nothing to load". It offers to back up the current one first.
- **"Couldn't read" is not "none".** Fixed 2026-12-26 (PR 74): a failed read at startup no longer counts as no franchise, and New franchise is off after one. Import follows the same rule: after a failed read, Load is off until a read works, or it could overwrite a franchise he never saw.
- **After a failed write, memory is ahead of storage.** "What's here" is then the copy in memory, the one he is playing: the confirm shows it, compares with it, backs it up, and says it isn't saved in this browser. Only the "nothing to load" test uses the stored record.
- **Read again just before writing.** Compare the stored record with the stored record as it was when the confirm opened, never with memory. If it changed (another tab saved), nothing is written and the confirm is drawn again.
- With no stored franchise there is nothing to replace. With a stored one that won't open, it says what is known and still offers the backup.
- **A write counts only when the IndexedDB transaction completes.** Fixed 2026-12-26 (PR 74): `tx()` in storage.ts now resolves on completion, so a later abort (full disk) is caught. Import can use it.
- Storage and the running game end up both old or both new. If the tab closes after the write, the new one opens next time.
- After an import nothing from the old franchise shows: hub, draft room, notes, warnings, box score, win chart (game ids repeat across franchises).
- **M8 owes one rule.** Once he can be fired and change teams, seed and team no longer match two copies of one franchise. M8 must say what does.
- No undo. The old franchise comes back only from a file. From M9 D, the held matchup is deleted, as on New franchise.
- Storage blocked: import is off ("this browser window can't keep saves").
- A second open tab can still write the old franchise back on its next save, after the import. Same as New franchise today. Not guarded.

## Versions and the game in progress
| File from | Result |
|---|---|
| Same build | Loads. A game in progress keeps its play |
| Older build | Loads by the H4 rule, with any warnings. A game in progress restarts from kickoff |
| Newer build, no new fields | Same as the older-build row |
| Newer build, new fields | Can't read |

- A game whose answer log won't replay also restarts. The check tries the replay, so the confirm is right either way.
- **Promise from the first release:** a committed fixture file (may be stored compressed) keeps loading. Every milestone that adds save fields keeps all earlier fixtures loading and adds one.
- **Merge needed:** on m2/playable, Windows and Mac builds of one commit hash differently, so moving between them restarts the game. PR 51 fixed it on m1/full-game, not yet merged. Not run on Windows here.

## Cheating, real rosters, M9
- The checksum catches damage; it isn't a lock. No signing or encryption: single player, no leaderboard. *Weak side:* if franchises are ever compared between players, this gets redone.
- All 1,871 player names on seeds 1 and 2 come from data/players/names.json (**measured**), and no code loads nflverse rosters into the app. A file copies names, so a local real-roster build must have export off.
- Text is drawn as text. Text fields have no length limit of their own; only the file cap.
- PR 60's saved teams, careers, lines and bests are inside the save, so the file carries them. Season 30 is about 5.7 to 5.8 MB (**arithmetic**, their specs). A damaged saved team never refuses a franchise, but changed bytes fail step 5 first.
- A backup taken before rollover is the only way back to the cleared box scores. That is why D sits on Season review.

## Platforms
Rule: **share only in an iPhone or iPad Home Screen app, download everywhere else.** Load is a file input opened straight from the key or tap; [`accept` is only a hint](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/file).

| Where | Export | Import | Known | Only a phone can tell |
|---|---|---|---|---|
| Desktop | Download | File input | [`download`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/a): Chrome 14, Firefox 20, Safari 10.1; may open or prompt | n/a |
| iPhone Safari tab | Download | File input | iOS 13+ ([WebKit 167341](https://bugs.webkit.org/show_bug.cgi?id=167341); a 2023 comment says TXT and XML opened on 16.6.1) | Saves or opens .json; is our file greyed out |
| iPhone Home Screen | Share the file | File input | Download can strand the user (WebKit [236943](https://bugs.webkit.org/show_bug.cgi?id=236943), [275288](https://bugs.webkit.org/show_bug.cgi?id=275288), both moved to Apple). [Share](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share): Safari 14+, https, fresh tap | Does it take a .json; is our file greyed out |
| Android Chrome | Download | File input | [Chrome's share list](https://raw.githubusercontent.com/chromium/chromium/main/chrome/browser/webshare/share_service_impl.cc) has no .json | Picker shows the file |
| Plain http on the LAN | Download; Home Screen app: off with a reason | File input | Share and `crypto.subtle` need a [secure context](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts) | Warns about or blocks the download |

- A download gives no success signal, so the app never says "Saved". Share resolving means handed over; `AbortError` means nothing was saved.
- `showSaveFilePicker` rejected: Chrome only.

## Milestones
| | What | Needs | Merge of m1/full-game first |
|---|---|---|---|
| A | Headless: build and check a file, worker check, fixtures, names guard | nothing | No |
| B | Screens on desktop, Android and Safari tab; durable write. Home Screen app: load works, back up off | A, design spec | **Yes**, for Mac to Windows PC |
| C | Home Screen share, then the real phone checks | B, an https address | Already in B |
| D | Season review row | B, m5b S5 | No |

Each ships alone. Until D there is no reminder. No popup, badge or seven-day warning ever.

## Acceptance criteria
### A
| id | Passes when | Fails if |
|---|---|---|
| EX1 | Export then import is byte for byte at: draft start, mid-draft, draft done, mid-season, mid-game, playoffs, complete, and after a trade. From m5b, also at each off-season step | Any byte differs |
| EX2 | A file holds exactly the five keys, `save` equals the stored state, and seeded settings and log values appear nowhere in it | An extra key or device data |
| EX3 | Re-indented file loads. One changed digit in `save`, or a changed `sha256`, is damaged or changed | Either goes the other way |
| EX4 | Refused with the table's reason: cuts at byte 1, inside the header, mid-`save` and one byte short; other JSON; plain text; a photo; 16 MB + 1; empty; unknown `fileVersion` | A throw, a wrong reason, or a load |
| EX5 | With a recomputed checksum, refused as **can't read**: an added field (newer save), a `__proto__` key at depth, a player on two rosters, 100 nested arrays, `schemaVersion` 2. Refused as damaged: 100,000 nested arrays, which can't be hashed | It loads, throws, hangs, or gives the other reason |
| EX6 | After every EX3 to EX5 case, the stored record and the worker's franchise are byte for byte as before. The same after a passing check | Either changed |
| EX7 | A committed older-build fixture loads | Refused |
| EX8 | A game in progress: same build keeps the play; another build, or a log that won't replay, restarts it. The check says which beforehand | Wrong outcome or wrong notice |
| EX9 | Every player name in a generated file, at season end, is built from names.json; every team place and nickname is in data/teams/names.json (from m5b, its lists) | Any other name |
| EX10 | With no `crypto.subtle`, the checksum is the same and EX1 passes | Error or a different value |
| EX11 | The file name follows the pattern for every team nickname | Another character or format |

### B
| id | Passes when | Fails if |
|---|---|---|
| EX12 | Every refusal and Back on the confirm write nothing | Any write |
| EX13 | A write that errors or aborts after the request succeeded leaves the old franchise stored and running, and says so | "Loaded", a mix, or a silent loss |
| EX14 | After a confirmed import, reload gives the file's franchise and `writtenAt` = `savedAt`; nothing of the old one shows | Old data anywhere |
| EX15 | Behind, ahead, same place, identical and different are each named right, also when the copy that is behind has the later saved time, and between two points in one game. From m5b: an off-season copy is behind week 1 of its season | One is wrong |
| EX21 | With the storage read made to fail, Load is off and nothing can be written. With the record changed by another tab while the confirm is open, Replace writes nothing and shows the new record | A write in either case |
| EX22 | After a failed write, a file made from memory still loads once storage works. With memory at week 9, storage at week 5 and a week 7 file, the confirm says he'd go back from week 9 to week 7 and that week 9 isn't saved | "Nothing to load", "further along", or a confirm that keeps redrawing |
| EX16 | Storage blocked: export works, import is off with its reason. Unopenable stored franchise: export works | Either fails |
| EX17 | No download is ever started in an iPhone or iPad Home Screen app; no screen says "Saved" after a download | Either happens |

### C
| id | Passes when | Fails if |
|---|---|---|
| EX18 | Share is called from a tap with the file already built; resolve, abort and no-share each show their result | Share after a wait, or a download |
| EX19 | On Joseph's iPhone: back up in a Safari tab, load in the Home Screen app, and back again. EX1 holds. Results for each phone-only cell are recorded | Any step fails or is unrecorded |

### D
| id | Passes when | Fails if |
|---|---|---|
| EX20 | Season review has the row; the file holds the season's box scores; he can still start the off-season after | Cleared data missing, or the row blocks |

## Locked, likely to change, open
- **Locked once shipped:** the format string, the five fields, what the checksum covers, the fixture promise.
- **Likely to change:** the 16 MB cap, the file name, where rows sit, the platform rule after phone checks.
- **Open, https address for C.** The repo has no deploy, and share needs https. How the phone reaches one is a separate ask.
- **Open, Home Screen app.** index.html has no manifest or `apple-mobile-web-app-capable`. Whether his icon opens a separate app, with its own storage, depends on iOS. Check on his phone first; C may shrink to nothing.

## Decisions (approved 2026-12-26)
| # | Question | Recommendation | Weak side |
|---|---|---|---|
| 1 | What goes in a backup, in what format? | The franchise only, plain JSON with a checksum | 4 to 6 MB, slower to email than gzip |
| 2 | What happens to the franchise it replaces? | Confirm side by side, offer a backup, no undo | Skip the backup and it's gone |
| 3 | A file this build can't read? | "Not damaged, probably from a newer version" | A real bug gets the same words |
| 4 | A game in progress from another build? | Restart that game, say so first. Merge m1/full-game before B | Lost plays; Windows and Mac differ until merged |
| 5 | Guard against editing the file? | No | Must be redone if files are ever compared |
| 6 | Real-roster local builds? | Export off | Those franchises have no backup |
| 7 | How does it get onto each device? | Share in an iPhone Home Screen app, download elsewhere | Needs https and checks on your phone |
| 8 | Ever remind you to back up? | One row on Season review, from m5b | Nothing reminds you until then, or mid-season |
