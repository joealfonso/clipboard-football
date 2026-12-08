# Mobile game UX patterns for Clipboard Football

Research date: 2026-12-07. Scope: what successful phone games (sports, management, strategy, card games) and the platform guidelines say, beyond layout, for a turn-based play-calling game that runs in Android Chrome first and iPhone Safari second.

## How to read this

- Each theme lists patterns, then: which games or guidelines use them (with links), why the pattern works, and a "For Clipboard Football" suggestion with a value tag: **High**, **Medium** or **Low** for a turn-based play-calling game.
- **Source quality.** Primary sources are Apple's Human Interface Guidelines (HIG), Material and Android docs, web.dev, MDN, Chrome and WebKit blogs, EA's own accessibility and help pages, Sports Interactive's manuals and site, and developer interviews. Where I relied on a review, a forum, a fan guide or a search-engine summary of a page I could not open, I say so in the entry as **(secondary)** or **(unverified)**.
- **Already built, so not re-recommended:** layouts by window size, bottom-docked call tiles, tap to call and hold to preview, the persistent field, bottom sheets, safe-area insets, no page scroll or pull to refresh, Back closes sheets, freeze on hidden tab, autosave, the planned manifest. I also found in the repo that these exist already: a phone play bar with **Speed (1x, 2x, skip)** and **Skip**, a misfire guard and slide-off cancel on call tiles, a one-time help line that teaches hold-to-preview, a storage warning when saving fails, and franchise "sim week" and "sim to a week" in the worker. Where a source confirms one of these, I note it under "Confirms what's built".
- **Gaps.** I could not find primary sources for Retro Bowl's in-game options, Madden NFL Mobile's play-call screen, NBA 2K Mobile or MyNBA, Pocket GM, Underdog's flows, Clash Royale's onboarding or OOTP Go's screen layouts. Several pages refused automated fetches (Sports Interactive's FM Mobile 2024 manual, TouchArcade's Into the Breach interview, Material 3 pages). I mark claims that rest on search summaries of those pages.

---

## 1. Session length and pacing

### 1a. Let the player skip the half of the game they don't drive
- **Who:** Retro Bowl and Retro Goal. Simon Read (New Star Games) says the player controls only the attacking phases and defense passes quickly, with its result decided by the team the player built. ([Nintendo Life interview](https://www.nintendolife.com/features/from-retro-bowl-to-retro-goal-how-new-star-games-returned-to-its-grass-roots)). Pocket Club Manager has players set the team before the match and then watch, built for one hand and short sessions ([Pocket Gamer](https://www.pocketgamer.com/sega-pocket-club-manager/how-football-sim-pocket-club-manager-was-changed-for-the-west/)).
- **Why it works:** it halves the decisions per game without cutting the decisions the player cares about, and the sim still owns the outcome, so nothing is faked.
- **For Clipboard Football (High):** make "sim to our ball" one of the sim-ahead stops in 1b, rather than a new Settings row (Settings is at its seven). The baseline caller already calls plays for the AI. Let it call your defense until you have the ball, then show what happened as a drive summary in the Last play sheet, with replays still there.

### 1b. Sim ahead to a stop point, and stop at moments that need the coach
- **Who:** Madden's Supersim lets you sim forward to a chosen quarter or to the end and then come back to play, for example to play only the fourth quarter ([Madden 24 fan guide, secondary](https://maddenguide.blogspot.com/2023/10/m24-guide-cpu-cpu-play-the-moment-super-sim.html)). Football Manager Mobile has offered "Key moments" against "Extended" highlights plus a highlight speed from Slow to Very Fast ([FM Mobile 2020 manual](https://community.sports-interactive.com/manual/football-manager-mobile-2020/matchday-r755), unverified: page refused fetching, summary from search). FM24 Mobile adds in-match notifications that prompt you to act on an injury, a late corner or a chance to go defensive ([footballmanager.com, FM24 Mobile features](https://www.footballmanager.com/features/football-manager-2024-mobile-new-features-revealed)). Madden 11's GameFlow let the game call each play from team tendencies, and the player could override it between downs ([Engadget preview](https://www.engadget.com/2010/08/09/madden-nfl-11-preview/)).
- **Why it works:** a phone sitting is often a few minutes. Skipping ahead in coherent chunks (a drive, a quarter) and being pulled back in for real decisions keeps the player as the coach without forcing 130 calls.
- **For Clipboard Football (High):** a "Let the coordinator call it" row in the pause sheet with at most five stops: **Our next possession**, **End of the quarter**, **Two-minute warning**, **End of the game**, and Cancel. The worker sims plays with the baseline caller for both sides at engine speed. It always stops early, and hands the call back, on moments a coach must own: 4th down in opponent territory, a challenge window, a penalty choice, an injury notice, and the two-minute warning. While simming, animate only scores and turnovers, and show everything else as lines in the log. This is FM's "Key moments" idea on top of Madden's Supersim. Every result still comes from the engine, and the game log and replays still work.

### 1c. Fixed, short match length as a design target
- **Who:** Marvel Snap was built around matches of about three minutes, with roughly five as the most if every turn runs out the clock (Ben Brode to [GamesBeat](https://gamesbeat.com/ben-brode-bets-super-speed-will-make-marvel-snap-stand-out/), via search summary). Madden lets you set quarter length from 1 to 15 minutes, default 6 ([EA accessibility, Madden 21 game options](https://www.ea.com/able/resources/madden/madden-nfl-21/pc/game-options), via search summary). Madden also has an "Accelerated Clock" that runs the clock down after a quick play call, to a minimum play clock from 10 to 25 seconds ([EA accessibility, Madden 22 game options](https://www.ea.com/able/resources/madden/madden-nfl-22/ps4/game-options)).
- **Why it works:** players can pick a game that fits a bus ride. The rules stay real; only the clock shortens.
- **Arithmetic on your own numbers:** 120 to 150 plays at 5 to 10 seconds of animation is 10 to 25 minutes of watching before any thinking time. At 2x it is 5 to 12.5 minutes. I have no measurement of decision time per call; the phone playtest could log it.
- **For Clipboard Football (High, needs Joseph's call):** a game-length choice at New game: **Short / Standard / Full** mapped to quarter minutes in the rules data, which the step 3 spec already keeps as data (quarter length is a rule-set field). Two cautions. First, the calibration gate is defined on full games; a shorter game has the same per-play model but fewer plays, so totals and box scores shrink, and the setting must be labeled so nobody compares them to real NFL totals. Second, I would not copy Accelerated Clock: it changes plays per game by running clock the player did not choose, which is exactly the kind of hidden balance change CLAUDE.md warns about. This touches the rules schema and the season stats in franchise mode, so it needs a spec and Joseph's yes.

### 1d. Fast animation modes
- **Who:** Slay the Spire's Fast Mode shortens animations rather than removing them (Steam community and fan guides, secondary). FM Mobile's highlight speed slider (above).
- **Confirms what's built:** the play bar's Speed (1x, 2x, skip) and Skip already cover this. One idea to check in the playtest: whether the chosen speed should persist across sessions (players who pick 2x tend to want it every time).

---

## 2. One hand, thumbs and gestures

### 2a. Bottom-weighted controls for one-handed use
- **Who and why:** Steven Hoober's field study of 1,333 people using phones ([UXmatters, 2013](https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php)). Adrian Roselli's write-up reports 49% one-handed, 36% cradled and 15% two-handed among people touching the screen ([Roselli, secondary summary](https://adrianroselli.com/2013/03/observing-users-with-mobile-devices.html)). The study is old and predates today's taller phones, so treat it as direction, not a number to design to.
- **Confirms what's built:** bottom-docked tiles and the bottom play bar.

### 2b. Target size and spacing
- **Who:** Apple: buttons on iOS at least 44x44 pt, with 28x28 pt as an absolute floor ([HIG, Designing for games](https://developer.apple.com/design/human-interface-guidelines/designing-for-games)). Material and Android: at least 48x48 dp with 8 dp between targets, about 9 mm on any screen ([material.io spacing methods](https://material.io/design/layout/spacing-methods.html), [Android accessibility help](https://support.google.com/accessibility/android/answer/7101858)); web.dev repeats 48 px with about 8 px spacing ([web.dev, accessible tap targets](https://web.dev/articles/accessible-tap-targets)).
- **Confirms what's built:** the 48 px play bar buttons and 44 px scrubber touch area.

### 2c. Standard gesture meanings
- **Who:** HIG lists swipe as reveal or dismiss, touch and hold as reveal more, and warns against reusing tap or swipe for app-only actions or fighting system edge gestures ([HIG, Gestures](https://developer.apple.com/design/human-interface-guidelines/gestures)). Custom gestures should never be the only way to do something important.
- **For Clipboard Football (Low to Medium):** if sheets do not already follow the finger when dragged down, add swipe-down to dismiss on read-only sheets (Last play, box score, player card), keeping Back and the close control. Do not put swipe-to-dismiss on the call sheet, where a mis-swipe would be a lost choice.
- **Confirms what's built:** hold to preview matches HIG's "touch and hold reveals more". The 32 px margins keep clear of Android's back gesture.

### 2d. Inspect without committing
- **Who:** Slay the Spire's phone port drew complaints that players played cards by accident while trying to read them, and that a finger covers the text ([148apps review](https://www.148apps.com/slay-the-spire/review/), secondary). Hearthstone on phones shows only part of each card in hand and enlarges the hand on tap before you play ([KitGuru](https://www.kitguru.net/gaming/apps-software/matthew-wilson/hearthstone-has-finally-arrived-for-smartphones/), secondary). Into the Breach's team said every UI window had to be reworked for touch and small screens ([TouchArcade interview](https://toucharcade.com/2022/08/08/into-the-breach-mobile-interview-subset-games-ftl-nintendo-switch-netflix-games-ipad-iphone/), unverified: page refused fetching, summary from search); the game also lets you undo moves before ending a turn (reviews, secondary).
- **Confirms what's built:** hold to preview with slide-off to cancel and the misfire guard address exactly the Slay the Spire complaint. Keep the preview on the field, not under the thumb.

---

## 3. Feedback on touch: haptics, sound, micro-animation

### 3a. Haptics: what the platforms allow
- **Facts:** `navigator.vibrate()` needs a prior user gesture, is "limited availability" on MDN, and does nothing in Safari on iOS; it works in Chromium on Android ([MDN, Navigator.vibrate](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/vibrate)). Safari 18 added a haptic tick when a user toggles `<input type=checkbox switch>` on iOS ([Safari 18 release notes](https://developer.apple.com/documentation/safari-release-notes/safari-18-release-notes)). Some libraries trigger it from script to fake haptics; that is a browser quirk, a WebKit bug proposes tying it to user activation, and I would not rely on it.
- **Guidance:** Apple says to make haptics optional, use them consistently for one meaning each, keep them short for discrete events, pair them with matching visual and sound feedback, and not overuse them; good haptics are ones people miss when turned off ([HIG, Playing haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics)).
- **For Clipboard Football (Medium):** if haptics come back, use at most three distinct Android pulses: a light tick when a call locks, a firmer one for a score or turnover against the player's expectation, and nothing during animation playback otherwise. See 3c for where the off switch can go.

### 3b. Sound defaults and the silent switch
- **Guidance:** on iPhone, silent mode should mute game soundtracks and sound effects; only sound people explicitly start plays through. Games should use an "ambient" style category that obeys the switch, and can resume their audio after an interruption without asking ([HIG, Playing audio](https://developer.apple.com/design/human-interface-guidelines/playing-audio)).
- **Web facts:** Chrome starts an `AudioContext` suspended until a user gesture; create or resume it on the first tap ([Chrome, Autoplay policy](https://developer.chrome.com/blog/autoplay)). Safari exposes `navigator.audioSession.type` ([MDN, AudioSession.type](https://developer.mozilla.org/en-US/docs/Web/API/AudioSession/type)). WebKit's own bug threads say Web Audio is treated as ambient by default on iOS and so is muted by the silent switch, and that "playback" overrides it ([WebKit bug 237322](https://bugs.webkit.org/show_bug.cgi?id=237322), developer discussion, not formal docs). Android has no ringer switch for web audio; it plays at media volume.
- **For Clipboard Football (Medium, only when sound exists; the phone spec notes none exists today):** start audio on the first tap in the game, set `navigator.audioSession.type = "ambient"` where it exists so iPhone silent mode mutes it, and never use "playback" for effects. Because Android has no silent switch for the web, default to quiet effects and put the mute where it is reachable (see 3c).

### 3c. One switch for sound and feel
- **Why:** the haptics blocker in the phone spec is Settings' seven-choice cap. HIG says settings should hold things people rarely change ([HIG, Settings](https://developer.apple.com/design/human-interface-guidelines/settings), via search summary), and that haptics must be optional.
- **For Clipboard Football (Medium):** when sound lands, add one row, **Sound and vibration: On / Sound only / Off**, which gives haptics their off switch without a second row. Until sound exists, haptics stay deferred.

### 3d. Micro-animation on tap
- **Guidance:** respond to every gesture immediately and show when a control is unavailable, so people don't think the app froze ([HIG, Gestures](https://developer.apple.com/design/human-interface-guidelines/gestures)). Broadcast graphics teams use motion to mark a state change (a first down sliding in) and then return to a calm base state ([Sports Video Group, 2026](https://www.sportsvideo.org/2026/06/09/designing-the-modern-scorebug-how-broadcast-graphics-teams-are-rethinking-the-most-important-element-on-screen/)).
- **For Clipboard Football (Low):** a pressed state on every tile within one frame is already in the spec (`color.select`). Add a brief, flat state-change motion only on the bug (first down, score, timeout used); no motion on idle chrome. Honor `prefers-reduced-motion` for these ([HIG, Designing for games](https://developer.apple.com/design/human-interface-guidelines/designing-for-games) asks games to let players reduce motion intensity).

---

## 4. Onboarding and teaching play calling

### 4a. Teach through play, in context, and keep any tutorial optional
- **Guidance:** HIG says teach by doing, prefer context-specific tips placed next to the part of the screen they describe over one long flow, keep any required flow short, make a separate tutorial optional and findable later, and give good defaults so people can start without setup ([HIG, Onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding); [HIG, Designing for games](https://developer.apple.com/design/human-interface-guidelines/designing-for-games)).
- **Confirms what's built:** the one-time note that teaches hold-to-preview is this pattern.
- **For Clipboard Football (Medium to High):** generalize it into a small set of one-time notes, each shown once, next to its control, the first time it matters: the first 4th down (go, punt, kick), the first two-minute situation (timeouts and clock), the first challenge window, and the first time the "why" line credits a matchup. Store a seen flag per note, as `touchHintSeen` already does. Put a "How to call plays" page under Controls for people who want it.

### 4b. Show a recommended choice, let the player overrule it
- **Who:** Madden 11 GameFlow suggested the call a real coordinator would make from team tendencies; you could still pick your own between downs ([Engadget](https://www.engadget.com/2010/08/09/madden-nfl-11-preview/)). Coverage at the time reported EA's telemetry finding that the average player used only about 13 plays a game out of hundreds ([Kotaku](https://kotaku.com/madden-11-to-explore-the-difference-between-simplified-5525812), unverified: from a search snippet). FM24 Mobile shows each tactic's strengths and weaknesses for your squad when you pick it ([footballmanager.com](https://www.footballmanager.com/features/football-manager-2024-mobile-new-features-revealed)).
- **Why it works:** new players learn what a sensible call looks like in each situation by seeing it, and experienced players save time by accepting it.
- **For Clipboard Football (High):** mark one tile per screen with a small "Coordinator" tag: the baseline caller's most likely call for this situation. It adds no choice (it marks an existing tile), so the seven-choice cap holds. Two rules: the tag must say it is the coordinator's tendency, not a prediction of success, because the caller is fitted to NFL play-calling frequencies, not to outcomes; and the "why" line still only cites engine factors. Add a Settings value later only if players find it noisy.

### 4c. Make the first sessions go right without rigging the sim
- **Who:** Marvel Snap's team found new players complained of having no card to play on turn one; rather than add a mulligan system, they made a cheap card always start in hand, and they order early card unlocks so each new card teaches a combination ([mobilegamer.biz, GDC talk report](https://mobilegamer.biz/second-dinner-reveals-the-secrets-of-marvel-snaps-onboarding-and-card-design/)).
- **For Clipboard Football (Medium):** the lesson that transfers is controlling what the player meets first, not the dice. Options that keep the engine honest: default the first game to a matchup where the player's team is rated a little higher, and reveal deeper menus (formations, then routes in M3) after the first game rather than all at once. Never adjust outcomes, per CLAUDE.md.

---

## 5. Interruptions and resume

### 5a. Resume exactly, with a reminder of where you were
- **Guidance:** restore the previous state with as much detail as possible so people never retrace steps ([HIG, Launching](https://developer.apple.com/design/human-interface-guidelines/launching)). FM24 Mobile frames matches with a Pre-Match Hub and a Post-Match Hub ([footballmanager.com](https://www.footballmanager.com/features/football-manager-2024-mobile-new-features-revealed)).
- **Confirms what's built:** autosave before the animation, and Continue lands on the calling screen.
- **For Clipboard Football (Medium):** when Continue resumes a game after a long gap (say more than an hour), open with a one-screen "Previously" card: score, quarter and clock, down and distance, the last two plays in one line each, timeouts left. One tap to dismiss. In franchise mode, the same card shows the week, record and next opponent. This is what makes two-to-five-minute sittings work.

### 5b. Make sure the save survives
- **Facts:** Safari evicts script-writable storage, IndexedDB included, after seven days of Safari use without interaction with the site; this does not apply to sites added to the Home Screen ([web.dev, Storage for the web](https://web.dev/articles/storage-for-the-web)). WebKit also evicts least-recently-used origins under storage pressure, unless the origin is in persistent mode; `navigator.storage.persist()` requests it, and WebKit's heuristics weigh whether the site runs as a Home Screen web app ([WebKit, Updates to Storage Policy](https://webkit.org/blog/14403/updates-to-storage-policy/)). Writes past quota fail with `QuotaExceededError`.
- **Why it matters here:** a franchise is weeks of play. A player who stops for ten days on an iPhone without installing can lose the league.
- **For Clipboard Football (High):** (1) call `navigator.storage.persisted()` and, if false, `persist()` after the first completed save; (2) on iPhone in a browser tab (display-mode `browser`), tie the install nudge in 7a to this: "Add to Home Screen so your league isn't cleared"; (3) add **Export save** and **Import save** (a JSON file) under the save screen, so a player can back up a franchise; (4) treat `QuotaExceededError` like the existing storage warning. Export and import change the save format's contract, so they need a spec.

### 5c. Notifications
- **For Clipboard Football (Low):** none. A single-player turn-based game gains little from pushes, and web push on iPhone only works for Home Screen apps with permission. Skip.

---

## 6. Readability at phone scale

### 6a. Score bug conventions
- **Sources:** broadcast teams protect score and clock first, put secondary stats in a separate layer, keep the base state minimal with gradients removed, let type carry identity, and judge by legibility through contrast, spacing and restraint, across phones as well as TVs ([Sports Video Group, 2026](https://www.sportsvideo.org/2026/06/09/designing-the-modern-scorebug-how-broadcast-graphics-teams-are-rethinking-the-most-important-element-on-screen/)). Commentary on Fox's 2025 bug praises making timeouts left prominent and placing down and distance over the team with the ball to show possession ([Daring Fireball](https://daringfireball.net/2025/02/fox_new_scorebug_graphic_design), secondary). Fans have complained when a yellow or gold down-and-distance flash looked like a penalty flag (SI and others, secondary).
- **Confirms what's built:** the flat, no-gradient direction in DESIGN.md matches where broadcast bugs are going.
- **For Clipboard Football (Medium):** a checklist for the phone bug: score and clock read first; timeouts left always visible for both teams; possession shown by position, not only by color; down and distance never in the flag color (`signal`), so it can't be mistaken for a flag; a play clock only if the game uses one.

### 6b. Type size and contrast
- **Guidance:** iOS default text 17 pt, minimum 11 pt; text must contrast well with its background; let players change text size ([HIG, Designing for games](https://developer.apple.com/design/human-interface-guidelines/designing-for-games)). WCAG 2.2 asks 4.5:1 for normal text and 3:1 for large text and UI parts ([WCAG 2.2, Contrast minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html); [Non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html); standard figures, not re-checked this session).
- **For Clipboard Football (Low to Medium):** for outdoor play, the dark stage helps in shade and hurts in direct sun. Respect `prefers-contrast: more` by raising secondary text (`chalkSoft` and similar) to full `chalk`. The phone playtest at the largest system font (PH33) already covers text size.

---

## 7. Web and PWA specifics

### 7a. Install prompts done well
- **Guidance:** on Chromium, catch `beforeinstallprompt`, prevent the mini-infobar, save the event and show your own Install control only after the event fires and after a sign of engagement; never on load, never inside a task; let people dismiss and remember the dismissal ([web.dev, Patterns for promoting PWA installation](https://web.dev/articles/promote-install)). iOS has no `beforeinstallprompt`; show manual Share then Add to Home Screen steps, only when display-mode is `browser` ([web.dev, Installation prompt](https://web.dev/learn/pwa/installation-prompt)). Since iOS 26, any site added to the Home Screen opens as a web app by default and a manifest is no longer required, though its icons still apply ([WebKit, Safari 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/)).
- **For Clipboard Football (Medium):** one Install row on the main menu, shown after the player finishes a first game (or first draft in franchise), never mid-game. On Android it calls the saved prompt; on iPhone it opens a sheet with the two steps and the save-safety reason from 5b. Remember a dismissal.

### 7b. Offline play
- **Facts:** the sim, rules and data all run locally in a worker, so a service worker that precaches the app shell and the data files would let a full game and a franchise week run with no network (subway, flights).
- **For Clipboard Football (High to Medium):** add a precaching service worker with a versioned cache and an "Update ready, restart" note between games, never mid-play. Workbox or vite-plugin-pwa would be a new dependency, so that is Joseph's call per CLAUDE.md; a small hand-written service worker is the alternative.

### 7c. Manifest, splash and launch
- **Guidance:** Chrome builds the Android splash from `name`, `background_color` and icons; match `background_color` to the first screen; give `start_url` straight into the game; set an explicit `id`; `shortcuts` can jump to an action such as resuming ([web.dev, Add a web app manifest](https://web.dev/articles/add-manifest)). HIG says a launch screen should look nearly identical to the first screen and carry no text or branding ([HIG, Launching](https://developer.apple.com/design/human-interface-guidelines/launching)).
- **Confirms what's planned:** PH34 already sets `background_color` to `color.bg`.
- **For Clipboard Football (Low):** add an explicit `id` and one `shortcuts` entry, "Continue", that opens straight to the saved game.

### 7d. Android Back
- **Facts:** Chrome 120 shipped `CloseWatcher` and made `<dialog>` and popovers respond to Android Back; to stop back-trapping, a close watcher only intercepts Back after user activation ([Chrome, New in Chrome 120](https://developer.chrome.com/blog/new-in-chrome-120)).
- **Confirms what's built:** Back closes sheets. In standalone mode, Back with nothing open leaves the app, so the autosave-before-animation rule is what protects the player.

### 7e. Battery and frame work
- **Guidance:** pre-render repeated content offscreen, split layers that change at different rates into separate canvases, use `alpha: false` when the canvas is opaque, draw at integer coordinates, and use `requestAnimationFrame` ([MDN, Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)).
- **For Clipboard Football (Medium):** the game spends most of its time waiting for a call. Stop the frame loop when nothing moves and redraw only on input (hold preview, sheet, scrub); cap the backing store at a device pixel ratio of 2; keep the field markings on their own pre-rendered layer. These two suggestions (idle stop, DPR cap) are my engineering judgment, not from MDN. Measure on the Android phone before and after. This fits the reason wake lock was rejected.

### 7f. Load-time budget
- **Facts:** Poki, a large web-games portal, says players tend to leave if loading takes more than 10 seconds, and asks for small initial downloads with progressive loading ([Poki, quality requirements](https://developers.poki.com/guide/requirements-quality)). I saw 5 MB and 8 MB initial-download figures attributed to Poki in search results but could not confirm either on their live page. HIG says launch instantly ([HIG, Launching](https://developer.apple.com/design/human-interface-guidelines/launching)).
- **For Clipboard Football (Medium):** measure the current first-load bytes and time on the Android phone over a throttled connection first (no figure exists yet). Then load franchise and draft code and data only when franchise mode opens, so a quick single game loads first.

---

## 8. Management screens on phones

### 8a. Glanceable summary first, detail on demand
- **Who:** FM24 Mobile's revamped squad and tactics screen lets you pick and swap players, shows replacement options with Ability, Aptitude and Condition, and compares an underperforming player with positional rivals ([footballmanager.com](https://www.footballmanager.com/features/football-manager-2024-mobile-new-features-revealed)). Hearthstone delayed its phone release by about a year to rework the UI for the smaller screen ([GamesBeat](https://gamesbeat.com/blizzard-delays-hearthstone-on-smartphones-while-it-works-on-figuring-out-the-interface-on-smaller-screens/)). OOTP Go's developer named the interface, with its numbers, charts and text, as the biggest porting challenge, without describing the solution ([Pocket Gamer interview](https://www.pocketgamer.com/articles/087068/out-of-the-park-baseball-go-interview-rich-grisham-discusses-adapting-a-pc-game-for-mobile-and-what-players-can-expect-in-future-updates/)).
- **Why it works:** a phone row has room for a name, a position and two or three values. Everything else goes one tap away.
- **For Clipboard Football (High for M4 screens):** roster and depth rows show name, position, one rating bar and one context value; tap a row to open the player card sheet. The three values FM uses map well: overall rating, fit for this slot, and health or fatigue.

### 8b. Tables on a narrow screen
- **Guidance:** design the large-screen table first; wordy comparisons fit about two columns on a phone, numeric tables more; horizontal scroll is acceptable only if it is obvious there is more; lock the identifying column; let people choose which columns to see ([Nielsen Norman Group, Mobile tables](https://www.nngroup.com/articles/mobile-tables/)). An Adobe Research study found frozen headers and tighter cell padding sped up tasks ([Adobe Research](https://research.adobe.com/publication/web-table-formatting-affects-readability-on-mobile-devices), via search summary).
- **For Clipboard Football (High for the draft board and stats):** lock the name column; show two or three numeric columns; one "Show" chip cycles the column set (for example Ratings, Measurables, College stats), which counts as one decision toward the five-per-screen cap; sort by tapping a header.

### 8c. Swapping on a depth chart
- **For Clipboard Football (Medium):** tap a player, then tap the slot to swap, as FM24 Mobile's pick-and-swap describes. Drag on a phone fights vertical scrolling and needs precise thumbs; tap-tap works one-handed and is easy to undo.

---

## Ranked top 10 (excluding what's built)

1. **Sim ahead with the coordinator calling, stopping at coach moments (High).** Pause-sheet row with Our next possession, End of quarter, Two-minute warning, End of game; auto-stops on 4th down in opponent territory, challenges, penalty choices and injuries; only scores and turnovers animate. Retro Bowl, Madden Supersim, FM Key moments and in-match prompts.
2. **Save durability (High).** `storage.persist()`, an iPhone install nudge that names the seven-day eviction, Export and Import save, and `QuotaExceededError` handling. web.dev and WebKit storage policy.
3. **Coordinator tag on one tile (High).** The baseline caller's most likely call, marked on an existing tile, labeled as tendency, not advice; teaches play calling and speeds up experienced players. Madden GameFlow.
4. **Game length at New game: Short, Standard, Full (High, needs Joseph and a spec).** Quarter minutes from the rules data; labeled so short-game totals are never compared with NFL totals; no accelerated clock. Marvel Snap's fixed short matches, Madden quarter length.
5. **Offline play through a precaching service worker (High to Medium).** Updates applied between games only; new dependency or hand-written. web.dev PWA guidance.
6. **Context tips instead of a tutorial (Medium to High).** One-time notes beside the control the first time a 4th down, two-minute drill, challenge or matchup-driven "why" appears, plus an optional "How to call plays" page. HIG Onboarding.
7. **Phone management patterns for M4 (High for those screens).** Summary row plus card sheet, locked name column, one "Show" chip for column sets, tap-tap swap on the depth chart. FM24 Mobile, NN/g mobile tables.
8. **"Previously" card on resume after a long gap (Medium).** Score, clock, situation, last two plays, timeouts; in franchise, week, record, next opponent. HIG Launching, FM pre-match hub.
9. **Idle rendering and a DPR cap (Medium).** Stop the frame loop while waiting for a call, redraw on input, cap pixel ratio at 2, pre-render the field. MDN canvas optimization; consistent with rejecting wake lock.
10. **One "Sound and vibration" row when sound lands (Medium).** On, Sound only, Off; ambient audio session on iPhone so the silent switch mutes it; AudioContext on first tap; up to three Android pulses. HIG Playing audio and Playing haptics, Chrome autoplay policy. Gives haptics their off switch without breaking the seven-choice Settings cap.

Also worth doing, just outside the ten: an Install row shown after the first finished game (7a); the score bug checklist, especially timeouts always visible and down and distance never in the flag color (6a); swipe-down to dismiss read-only sheets (2c); a first-load measurement and lazy-loading franchise code (7f).
