# DESIGN_HISTORY.md: how the look got here

DESIGN.md at the repo root holds the current rules only. This file holds the story: what Joseph said, what each revision changed and why, and the rules that were replaced. Nothing here is a rule. If this file and DESIGN.md disagree, DESIGN.md wins.

Revisions so far: paper (2026-11-12), Stadium grass (2026-11-14), Broadcast (2026-11-15), Prime Time (2026-11-15), Under the Lights (2026-11-20, approved 2026-11-27 with the all-flat amendment; main menu amended 2026-11-29, "From the Booth"; elite pip and matchup strip added 2026-12-05; phones added 2026-12-05; phone chunk 2 build rulings 2026-12-06; the PR #4 items, the phone matchup strip and the scrub track's touch-action 2026-12-06; phone chunk 3 build rulings 2026-12-06; replay on the phone's Last play sheet, Joseph's decision, 2026-12-06; the stacked board's camera at the return, 2026-12-07; phone chunk 5 rulings, 2026-12-08; franchise screens added 2026-12-06; trade meter's partner side made a word 2026-12-12; main menu amended 2026-12-12, "The Clipboard"; main menu revised the same day, "The Clipboard, revision 2", after Joseph saw it built; revision 2.1 the same day, rulings on the built revision 2; the lead's rulings on the built 2.1 the same day; the pixel players, 2026-12-13; Home Kit and Builds, 2026-12-13; the bold pass, "Push it further", 2026-12-13; jersey-color pants, Joseph's pick, 2026-12-14; the in-game fun pass, 2026-12-13; the win probability chart, 2026-12-19; season stats review and phone merge rulings, 2026-12-26; Game Day, the desktop rebuild, 2026-12-26).

Newest entry first. The older entries were moved here from DESIGN.md on 2026-11-20, word for word.

## 2026-12-27, Joseph: "way too much all caps text"

Then: "it's fine for short stuff and headline, but there were sentences". The desktop look of 2026-12-26 had put every command and title in caps, whole sentences too. Now text that ends in . ? or !, or has seven words or more, is sentence case, and so are the short last-play result, the hub's place line and the countdown on Your guy. Short labels, headlines, play names and player names keep caps.

## 2026-12-25, Joseph: "take another run at the ui and make it seem more liek a AAA studio made it"

## 2026-12-26, Joseph: road whites

Joseph's request was "fix the team colors next", then, on the mocks, "Use road whites". Spec: docs/specs/m2-team-colors.md. Before this, a team's color came from its league index, and in a clash the home team was moved to another team's slot, so a team could change color from game to game. Now the color belongs to the nickname (`data/teams/colors.json`), the home team never changes, and the away team wears white in a clash. Silver and black no longer clash.

### Replaced in DESIGN.md, word for word

- Team colors: "Slots are by league index mod 8, in `packages/app/src/ui/tokens.ts` (`SWATCHES`, `TEAM_OUTLINE`, `TEAM_END_ZONE`, `TEAM_TRIM`)."
- Team colors: "Matchup rule (as built): a matchup never pairs two slots from the same family or with a fill luminance ratio under 1.4 (`SWATCH_MIN_RATIO`, `matchupSlots`). The players, paths and end zones of a game use the two slots it returns (`matchupInk`), with the field ring exception above (`fieldInk`). There is no green family, because a green team would vanish on grass, and no yellow family, because yellow is the line to gain."
- Open items: "Eight color slots for 32 teams: teams 8 to 31 reuse a slot by index mod 8. One color per team needs 32 entries in tokens.ts or a color field in data/teams/names.json (a schema change)."

## 2026-12-26, designer and lead: Game Day

Spec: docs/specs/m2-game-day-ui.md. Desktop only; phones keep every rule they had. The old desktop build floated small rounded cards on black and left half the window empty. The new one docks everything edge to edge, puts team color in large slabs, sets the one big fact on each screen in very large type, and lays the main menu on the field.

### Replaced in DESIGN.md, word for word

- Principles, 1: "The one exception is the main menu, which shows no field: there the clipboard's paper (`menu.sheet`) is the lit thing, its board is hardboard brown and its clip two flat steels: material, not a team (Main menu)."
- Radii: "Radii: `radius.sm` 6 px (key hints, chips), `radius.md` 10 px (rows, play cards, the bug, banners), `radius.lg` 14 px (sheets, overlays, the board, the face-off band), `radius.pill` 999 px (tags, the "You" tag)."
- Typography, the bug table: "| `type.bugScore` | display | 700 | 44 / 1 | tabular, never above 44 px |"
- Calling screen: "Content width at most 1160 px, centered, side padding `max(24px, (100% - 1160px) / 2)`. 24 px of top padding under the bar."
- Top bar: "It has no fill, no border and no shadow. The only object in it is the score bug, 16 px from the left edge and vertically centered, with key hints at the right edge."
- The clipboard: "`menu.frame`: the full window on flat `color.bg`. The clipboard is centered both ways with at least the stage margin on every side, so the dark shows all around it."
- Do not: "background art behind menus)"

## 2026-12-26, art-director: season stats review and the phone merge rulings

Source: the lead's request to review docs/specs/m4-season-stats-screens.md before its build, and the open choices in docs/specs/m2-phone-layout.md, "After the merge with M5 rosters and player training". Joseph has not seen these. The rulings, with their measurements, are in those two specs. What changed in DESIGN.md and why:

- **Tab strip.** Was: "One line, never wraps; if it would, the 4 px gap between tabs goes to 0", with an exception for the roster's units on a phone. Now desktop keeps that, and every phone strip wraps in even lines. Why: League gets a fifth tab, no tab may be off the screen, and at 320 px the plain wrap left "Leaders" alone at full width.
- **Target button.** Was: "With a target selected, the bar's button shows the diamond, reads "Remove target" and is pressed." Now the word stays "Target". Why: the longer word gave the bar a second row, and Auto-pick, which can't be undone, landed where Target had been.
- **The bar.** New rule from the same finding: no button moves because of what is selected or switched on.
- **`type.screenTitle` on phones.** Added: shrink to fit the longest word, never under 44. Why: "PROSPECTORS" at 66 px is 341 px in a 288 px column. The cap of 1.5 was set by estimate on "CONTROLS" and "HALFTIME", before team names were titles.
- **Dense tables.** Added: Leaders never drops a column, its number sits on the name's line, its headings aren't fixed, and it and the roster's season stats may take two lines on desktop. Team names in game tables never break inside the word; codes stand in, as in the score bug.
- **In-game player card at large text.** Added: the whole header band stops at 125%, and the 240 px placement minimum grows with the text up to 1.5. Why: at 200% about one rating showed.

## 2026-12-19, art-director: the win probability chart

Source: Joseph, 2026-12-19, verbatim: "after each game include the espn win probability like this", with two screenshots of a broadcast panel as a layout reference. The designer's docs/specs/m3-win-probability-chart.md proposed a DESIGN.md delta and asked me to rule on its open question 4: fill each side of the chart in its team's color at 0.16 (a per-slot `TEAM_WP`, the lighter of the slot's fill and end zone color), or a neutral chalk fill with the team plates carrying the color. The lead asked for the ruling against Joseph's standing direction: modern and sleek, broadcast polish, no gradients, phone first-class. Joseph has not seen it.

### The rulings and why

- **The area is neutral: `color.wpArea`, `chalk` at 0.10, on both sides of the 50 line.** The team-color option is rejected, and `TEAM_WP` and `wp.areaAlpha` are not added.
- **The rule.** "Do not put a sheen or tint on team color", Principle 4 ("every other hue on screen is a team, flat and solid") and How depth works ("never a tint or a gradient"). A team color at 0.16 is a tint. The file has removed this idiom before: on 2026-11-20 the drive band went from the team fill at 0.40 to solid. The spec cited the score box's flash at 0.35 as a precedent. That flash is a 600 ms motion (HUD, "How the bug moves"), never a resting state.
- **The figures.** Each is a 0.16 blend in sRGB over `color.surface`, against the bare surface, by hand with the full WCAG formula. The light slots lift the sheet clearly: silver 1.47, lilac 1.35, orange 1.34, azure 1.31. The dark slots barely lift it: cobalt 1.16, red 1.15 (by its end zone color), black 1.15 (by its end zone color), purple 1.14. The dark ones are under the sheet-against-stage step (1.29), and cobalt's blend (about #213051) is the sheet's own navy a shade bluer. So in silver against black, a black lead looks like nothing happened. The same goes for any game between a dark-tier team and a light-tier one: the two teams' leads get unequal weight. No one alpha fixes it. At 0.35 cobalt reaches 1.39, but silver's blend reaches luminance 0.116, above the light stripe's 0.067 (Principle 1), at 2.39 against the sheet, louder than the line. Per-slot alphas would be a new system, and they still can't move cobalt's hue off the sheet's.
- **The pairs.** At 0.16 the closest allowed pair, silver against lilac, is 1.09 between the two areas. Black against red is about 1.0, the same luminance: one reads as a gray step, the other as a muddy maroon. In those games the team color adds nothing that position doesn't already say.
- **The line was never the problem.** `chalk` over every slot's 0.16 area is 8.07 or better (silver over `color.overlay`, the lowest).
- **Neutral extends the style instead of inventing one.** A region of a chalk diagram is the diagram color at 10%. That is the play cards' zone fill, so the chart reads as the coach's chalk diagram of the game, in the same handwriting as the cards (Principle 2). The area is the same for every matchup, so a blowout looks like a blowout whoever wins it. Over the area the line is 10.1 on a sheet and 8.83 on an overlay.
- **Team color stays where a broadcast puts it.** The two plates are flat solid blocks, the home row above the plot and the away row below, each on its own side of the 50 line. Joseph's "modern, sleek" and the all-flat rule are both met: no tint, no ramp, one flat fill.
- **Considered and not taken: solid team-color rules along the plot's two 100 lines**, like the drive tracker's end caps. They would do a job the plates already do from 8 px away, and a 2 to 3 px rule can't carry the inset ring that black and the dark tier need on the dark.
- **The rest of the spec's Look is accepted as written:** the chalk line, the solid gridlines, the playhead bar (never a dot), no gold, no motion and forced colors. Added to them: the paint order (gridlines over the area), and the bar's casing named as the sheet's own color.

Added: `color.wpArea` in the surfaces token table, the "Win probability chart" section after "Halftime and end of game", its Contrast checks line, its Art slots line, a sentence at the end of the Status line, and three Still open items (Joseph's look, the code check, the docs/ASSETS.md row). Nothing was replaced.

## 2026-12-14, Joseph: jersey-color pants

Source: Joseph, 2026-12-14, verbatim: "Jersey-color pants". He saw the built stills: compare_bold_final_dpr3_pants.png and the red against black and purple against black comparisons. The build already drew it: `PANTS_FOLLOW_MARK = true` and `pantsOf` in packages/app/src/ui/tokens.ts, where `TeamInk.pants` is the fill when the marks are the fill, and the trim otherwise. Art-director accepted it as built in docs/specs/m2-8bit-players-art/p8b29-review.md, pending his look.

### The rulings and why

- **Red, cobalt and purple wear pants in the jersey color.** Those are the three teams whose marks are the jersey color. The light helmet with its jersey-color stripe and facemask bar stays.
- **It keeps those figures reading as their team's color.** In the P8B29 review, red's jersey-color pants kept the red figures red.
- **It cuts the light area.** The bold pass named it as the fallback that cuts the light area by about 40% (docs/specs/m2-8bit-players-art/bold-pass.md), so the ball stays the first small thing the eye finds. The helmet is now those figures' one light part.
- **Still four colors, never a fifth.** The pants are the fill or the trim. Every other team keeps pants in its trim, and the clash kit's pants are its fill, as its trim is.
- **No contrast figure moves.** The pants are a color the figure already had, so team against team still checks fill and trim. P8B22's code test passes with the jersey pants; by the lead's run the lowest pair is 2.208, red against black under protanopia.
- **Cost.** On those three the pants no longer split the legs from the body by color. The leg seam and the outline carry the stride and the set there.

### Replaced in DESIGN.md, word for word

- Team colors, Trim: "Trim (`TEAM_TRIM`, Joseph 2026-12-13): on the field, a player's helmet and pants are in his team's trim, and his jersey, sleeves and hands are in its fill." and "Job: the helmet says whose man is on top in a pile, and the pants make the stride and the set read."
- Team colors, Trim, rule 2: "2. Dark tier, except black: a light helmet and pants, with the marks in the jersey color at 2.5:1 or more on the helmet (above the clash kit's accepted 2.18). Black keeps white marks on its black helmet (rule 4) (Joseph 2026-12-13)."
- Marks, Grid: "Four colors only (Joseph 2026-12-13): clear, the team fill (the jersey, sleeves and hands), the team trim (the helmet and the pants; Team colors, Trim), and the team's field ring"

Added: the Pants row in the trim table and the sentence under it, and a sentence at the end of the Status line.

## 2026-12-13, Joseph: "Push it further"

Source: Joseph, 2026-12-13, verbatim: "Push it further". The lead's read, which Joseph saw: orange's kit shows, cobalt looks almost the same as before (navy on blue barely shows at 14 px), and the builds are subtle on the field. Art-director wrote a bolder pass with the kit and the builds as separate options, docs/specs/m2-8bit-players-art/bold-pass.md, and the artist drew stills from it. Joseph saw compare_bold_dpr3.png, the red against black and purple against black comparisons and the bold sample sheet, and picked both, the bold kit and the bold builds, final (Joseph 2026-12-13).

### The rulings and why

- **Light kits for red, cobalt and purple.** Between rule 2's white facemask floor and black's 2.0 floor, a dark helmet on a dark jersey can split from it by about 1.45 at most, and that did not show at 14 px. So those three wear light helmets and pants (mesa platinum, bay ice, sentinel heather), and their facemask bar and back stripe take the jersey color, at 2.5:1 or more on the helmet in all four visions. For the dark tier, rule 7 is now rule 2's 2.5.
- **A mark letter, not a fifth color.** `m` is the facemask bar and the back stripe, drawn in the ring color or, on a light helmet, the jersey color. Figures still use four colors, and the N stripe and S bar keep their shapes, so the facing cues hold.
- **Black stays all black.** Every part of black must be 2.0:1 from every part of red, cobalt and purple, and against their light trims and cobalt's jersey both limits can't hold at once.
- **Lilac and azure take warm neutrals** (loon linen, kingfisher sand), opposite their cool jerseys, so the helmet reads by hue where gray read only by losing color. Orange and silver keep their trims.
- **Big 16 wide, slim 10 wide, mid 14.** The 14/14/12 builds were too close to read on the field. Big's grid widens to 16 at the same `k`, so it can reach up to about 2.2 CSS px past its footprint sideways; slim narrows to the helmet's width plus one pixel a side. Every build stays 14 tall, so labels are unaffected, and the helmet stays pixel-identical and centered on the spot.
- **Read test 1 tightens.** On the phone all 9 figures are sorted right; at ratio 1, big, mid and slim are told apart every time.

### Replaced in DESIGN.md, word for word

- Team colors, Trim, rule 2: "2. Dark tier: the white facemask on the helmet at 4.5:1 or better."
- Team colors, Trim, rule 7: "7. Helmet against jersey in typical vision, black excepted: 1.4:1 or more for a trim in its slot's hue family, 1.2:1 or more for a near-neutral trim (HSL saturation 0.25 or less), whose loss of the jersey's color carries the rest. A same-hue helmet has only value to split it, and at 1.25 it vanished on cobalt at gameplay distance (Joseph 2026-12-13)."
- The trim table rows: "| Trim | #CBBFAC | #575359 | #34518E | #8E9CAE | #1D1E22 (fill) | #554872 | #C2C2C6 | #A9C4DE |" and "| Name | lantern glass | mesa basalt | bay navy | marsh steel | iron | sentinel plum | loon gray | kingfisher ice |"
- Contrast checks, Field, team against team: "Lowest: the trims against black, 2.03 (purple, typical), 2.05 (cobalt, deuteranopia), 2.20 (red); among the fills, red's against black under protanopia, about 2.2 (Joseph 2026-12-13)."
- Contrast checks, Trims: "Dark tier, white facemask on the helmet: 6.66 (cobalt, protanopia) or better.", "Every trim against `color.line`: 1.61 (azure, protanopia) or more." and "Helmet against jersey in typical vision, black excepted: near-neutral trims 1.23 (orange) or more; trims in their slot's family 1.42 (cobalt) or more (Joseph 2026-12-13). Under protanopia red's helmet and jersey meet at about 1.0, and the chin seam splits them."
- Marks, Grid: "Inside a figure, ring pixels have five jobs only: the chin seam, the arm splits, the leg seam, the facemask and the back-view helmet stripe."
- Marks, Build: "Big is full width, with no neck and 3 px legs; slim is 12 wide, with a pinched waist and a longer stride; mid is the base figure. The helmet is pixel-identical in every build,"
- Marks, Facing: "Up (back view: a plain shell with a 2 px ring stripe down from the crown), down (front view: a 4 px ring facemask bar across the helmet)"

Added: the marks sentence in Team colors, Trim, the Marks row in the trim table, and big's sideways overflow in Marks, Size.

## 2026-12-13, Joseph: Home Kit plus Builds

Source: Joseph, 2026-12-13, verbatim: "make it an 8 bit style but add something unique, either in style, model, uniform, something that makes this less bland". Art-director proposed three directions: Home Kit (helmet and pants in a trim), Big Helmet (a new proportion) and Builds (body type by position). The artist drew stills. Joseph saw compare_dpr3.png and chose Home Kit and Builds together, both in this build. A stale answer button briefly read as "A now, C later"; he confirmed both the same day (Joseph 2026-12-13).

### The rulings and why

- **A trim per slot, not per team in data.** It sits in tokens.ts like the end zone color, so it is no schema change. The pixel players spec had called a trim a schema change; that was wrong, and is corrected there.
- **Seven trim rules.** Four came from the directions brief (family, dark-tier facemask at 4.5, light-tier carry at 3, black's trim is its fill). Three came from the stills:
  - a ceiling of 1.6 below the paint, because the cream orange helmet rivalled the ball;
  - the clash kit, so lilac and azure can wear light helmets without losing their white facemask against silver;
  - a 1.2 floor on helmet against jersey, because silver's and lilac's first trims barely showed.

  Cobalt went from slate to a saturated bay blue, because slate read as dull gray and sat near orange in grayscale.
- **Rule 7 raised for same-hue trims, at the grid review (art-director, 2026-12-13).** On the drawn grids cobalt's bay blue helmet vanished into its jersey at 1.25, while orange's near-neutral helmet read at 1.23. A trim in its own family now needs 1.4, a near-neutral one 1.2. Cobalt went to bay navy #34518E and purple to sentinel plum #554872, both boxed between black's 2.0 floor and the new split.
- **Team against team extended.** Where both teams ring white (black against red, cobalt or purple), every part must be 2:1 from every part. Black keeps its fill as trim, because any dark trim would sit between it and red under protanopia.
- **Builds by position only, helmet identical.** The helmet carries every facing cue that passed at 14 px, so it never changes. The game has no size data, so position is the only honest source.
- **One shared down grid.** Under the ball, only the two ends show.
- **The elite pip moves to the back edge (art-director, 2026-12-13).** Centered on the right edge, its top spike covered the E facemask jut in every build, against the pip's own rule. Lowering it covered the stride, and moving it out left it floating, so facing E (and lying head right) it sits on the left edge, over the back.

### Replaced in DESIGN.md, word for word

- Team colors: "Each team slot has a fill, an outline and an end zone color. Slots are by league index mod 8, in `packages/app/src/ui/tokens.ts` (`SWATCHES`, `TEAM_OUTLINE`, `TEAM_END_ZONE`). No schema change. This revision changes no team color."
- Contrast checks, Field: "in every matchup the two teams' figures either ring in opposite tones (`color.line` against `color.outlineDark`) or have fills 2.0:1 or more apart, in typical vision and the three simulations. Lowest: red against black under protanopia, about 2.2."
- Colorblind simulation, Result: "differ in ring tone or by 2:1 in fill".
- Marks, Grid: "Three colors only: clear, the team fill, the team's field ring (white for dark tier, `color.outlineDark` for light tier, and the field ring exception in Team colors)."
- Banned looks: "more than three colors".
- Asset intake 3: "(stand, run and engaged, facing up, right and down)".
- At the grid review (2026-12-13), Team colors, Trim, rule 7: "7. Helmet against jersey 1.2:1 or more in typical vision, black excepted."
- At the grid review, the trim table rows: "| Trim | #CBBFAC | #575359 | #2D54B8 | #8E9CAE | #1D1E22 (fill) | #5E44A6 | #C2C2C6 | #A9C4DE |" and "| Name | lantern glass | mesa basalt | bay blue | marsh steel | iron | sentinel violet | loon gray | kingfisher ice |"
- At the grid review, Contrast checks, Field, team against team: "Lowest: red's fill against black under protanopia, about 2.2; the trims against black, 2.20 (red), 2.24 (purple), 2.27 (cobalt) (Joseph 2026-12-13)."
- At the grid review, Contrast checks, Trims: "Dark tier, white facemask on the helmet: 5.65 (cobalt, protanopia) or better." and "Helmet against jersey in typical vision: 1.23 (orange) or more, black excepted."
- At the grid review, Marks, Elite pip: "Center on the figure's right edge on the footprint's center line, `(x + figurePx / 2, y)`, `figurePx` the figure's drawn size in CSS px (on phones, `markPx`). At 14 px it covers the right arm and pad, never the facemask."

Added: the clash kit, the Trim paragraph, rules and table, the trim contrast line, the Build bullet in Marks, `team.<id>.trim` in Art slots, and a Still open item.

## 2026-12-13, Joseph: "improve the players. use 8 bit graphics"

Source: Joseph, 2026-12-13, verbatim: "improve the players. use 8 bit graphics". On 2026-12-11 he had tried the player sprites prototype (docs/research/prototypes/2026-12-11-player-sprites.html) and kept two directions: the heading notch on the disc and X, and 8-bit players alone with no disc or X under them. He settled the figures at 1x (one mark, 1.5x and 2x rejected) in a slight 3/4 view, had their quality improved (research note sections 8 and 9), and found that up, down and side facings read at phone size and the four diagonals didn't. The lead took the new message as making the 8-bit players the in-game base look, not a settings skin, with the rest of the UI staying modern, sleek and flat.

## 2026-12-13, art-director: the pixel players

Source: the message above, the research note, and the lead's brief. Build: docs/specs/m2-8bit-players.md. Joseph has not seen these rules.

### The rulings and why

- **The ban is lifted for the on-field players only.** "Retro and 8-bit tells" and "Rendered players or helmets in place of X's and O's in the base game" were Joseph's 2026-11 "modern, sleek, not retro" call in rule form. His 2026-12-13 message reverses it for the players and nothing else. So the retro tells stay banned everywhere but the figures, a new Do not keeps pixel art from spreading, and the new banned look names every way a figure could drift (fractional scale, smoothing, rotation, shadow, shading, extra colors, text, diagonals, invented poses).
- **Principle 5 rewritten.** With no disc or X, shape can't say the side on the field. Hue alone isn't allowed to (Do not). So the side is carried by where a player sets and faces at the set (backs against faces at the line), his label's side, his path's style, and his figure's tone. Off the field the disc and X keep their job, because play cards, the side glyph and the matchup meter are diagrams.
- **The field ring exception.** Without shape, the weakest matchups were the two light-tier pairs that both ring dark: silver against lilac (1.45) and silver against azure (1.61). Giving the darker fill a white ring makes the two teams' figures opposite in edge tone. By hand, every matchup then either rings in opposite tones or keeps its fills 2.0:1 apart in every simulation (lowest red against black under protanopia, about 2.2). Text on team blocks is unaffected, so no text contrast moves. Cost: the white facemask on lilac or azure is about 2.2 to 2.4 against the fill, and reads by its shape.
- **Four facings, not eight.** The diagonals didn't read at 14 px even after the 2026-12-11 quality pass. A facing that reads wrong is worse than a coarser one that reads right, and most movement runs up and down the field.
- **No shadow on the figures.** A soft blur under hard pixels smears at 14 px, and a hard offset shadow would tilt the plan view. The ball keeps `shadow.mark`.
- **Size by whole-number scale, up to 1 px past the footprint.** Fractional nearest-neighbor scaling shimmers. Allowing 1 CSS px of overflow on each side lets a 2.625-ratio Android show a 16 px figure instead of 10.7 px, nearer Joseph's "one mark".
- **Labels never on a figure.** The old inside-the-mark label at 20 px and up would cover a figure entirely.
- **The pip moves to the figure's edge.** On phones it is the same point. On desktop, where the figure is smaller than the footprint, it would otherwise float beside the figure.
- **Poses only from data.** Stand, set, run (by distance), engaged (by the timeline's window), throw (by the engine's passer and the ball's release) and down (by a named tackler or sacker, not out of bounds, not a touchdown). No carrying pose, since the ball covers the torso. No celebration, since it is not an engine fact; Joseph, 2026-12-13: celebration poses come later, not in this build.
- **Joseph's answers, 2026-12-13.** The `players` block in `data/ui/motion.json`'s schema: approved. A disc and X setting: not in this build; he revisits after a phone playtest. Celebration poses: later. Player names: they stay on the end screen and in the halftime and final top-player lists; only the Last play card and the standout plate drop them (item 28 of the amendment, docs/specs/m2-8bit-players-art/design-amendment.md).
- **The artist's grids, reviewed the same day.** The 18 ported grids and the three throws: ACCEPT. The down grid: REVISE. Its one-pixel legs with a seam run out to the outline, and a helmet stripe that mirrors the leg seam, read as a plug at 14 px with the ball over the middle. So the down grid has two-row legs, a closed foot end and a solid shell, with no stripe. That revises the 2026-12-13 brief, which asked for the stripe. The artist revised it the same day, and I accepted the revision. With the ball on it, it reads as a man down. The down pose only ever shows with the ball, because without it the figure reads as a capsule (spec P8B17).

### Replaced in DESIGN.md, word for word

- The idea: "On the grass the coach's diagram plays out in team colors: discs for the offense, X's for the defense, routes, the ball. Off the grass the same diagram is drawn in chalk white on the dark: on the play cards and beside each team's call."
- Principle 2: "The diagram (disc, X, route, ball) is the game's handwriting. On the field it is in team colors."
- Principle 5: "5. Shape says the side, color says the team. A disc is offense and an X is defense, on every screen, for both teams. Color never says the side on its own."
- How depth works: "| Mark shadow (`shadow.mark`) | Under every mark and the ball | Lifts players off the grass so the eye finds them before the paint |"
- Elevation: "Canvas shadows are drawn on the mark's outline pass only, never on labels. If 22 shadowed marks cost frames at 60 fps, cache each mark (team, side, size) as an offscreen sprite; the look must not change."
- Team colors: "On grass, each mark has one light part that carries it at 3:1 or better: the white ring for a dark-tier fill, the fill itself for a light-tier fill. In an end zone the ring carries both tiers. The dark ring of a light-tier mark is its edge against white paint, end zones and other marks." and "The marks, paths and end zones of a game use the two slots it returns (`matchupInk`)."
- Contrast checks, Field: "- Marks on grass: white ring 8.34 or better. Light-tier fill 3.42 or better (azure on the light stripe, the lowest; 3.29 under deuteranopia). Fill vs ring 5.06 or better (carried)." and "- Marks in an end zone: white ring 4.22 or better, dark ring 3.37 or better (both carried). End zones are flat team color with nothing over them but paint, so these never move."
- Colorblind simulation, Result: "both lines carry on their cores alone, and shape (disc or X) carries the side, so a team pair that loses its hue still reads."
- Field: "On a change of possession the view flips, so the team with the ball is always the discs, always moving up." and "Anti-aliased everywhere; 1 px lines snap to half pixels so they stay sharp." and, in the paint order, "marks (each with its carrier ring and elite pip)".
- Marks: "Shape is the side cue: a disc is offense, an X is defense, on every screen, for both teams. Color is the team cue. Mark size `markPx` is 1.4 yards, never under 14 px. The drawn footprint, ring included, is `markPx` across." and "- O (`mark.offense`): a filled disc. Fill: team fill. Ring: 1.5 px in the team's ring color (white for dark tier, `color.outlineDark` for light tier), stroked on a circle of radius `markPx / 2 - 0.75`, so its outer edge sits at `markPx / 2`. `shadow.mark` on the disc." and "- X (`mark.defense`): two crossed strokes corner to corner (half-diagonal `(markPx / 2 - 1) * 0.707 * 1.2`), round caps. Drawn twice: first 6 px in the ring color, then 3.5 px in the team fill. `shadow.mark` on the first pass only."
- Marks, Ball: "No laces. Always on top of marks and labels."
- Marks, Mark label: "Under an O, above an X, 2 px off the mark."
- Marks, Elite pip: "Center on the mark's right edge on its center line, `(x + markPx / 2, y)`, for the disc and the X."
- Marks, Ball-carrier ring: "2 px `color.line` ring, 6 px outside the mark, with `glow.carrier`."
- Marks, Side glyph: "- Side glyph (`hud.sideGlyph`): a mark drawn off the field, exactly as on it (fill, ring, no shadow, no label, no pip), in a team's colors."
- Spacing: "Marks never overlap at the snap, rings included."
- Layout, situation line: "- Side glyph: your mark for this play, 24 px, in your team's colors: a disc when your unit is drawn as discs on the board, an X when it is drawn as X's. Then 12 px."
- Motion, Play animation: "- During the play, marks move along straight segments with easing only at start and stop. No squash, no bounce, no camera shake." and "- Reduced motion: skip to the final frame with paths drawn; moments appear in their end state with no motion and add no hold."
- Art slots: "- `mark.offense`, `mark.defense`, `mark.number`, `mark.label`, `mark.ballCarrier`, `mark.elitePip`, `ball`"
- Do: "- Keep the disc for offense and the X for defense everywhere, including menus, cards and glyphs." and "- Give every mark on grass a light part at 3:1 or better: a white ring on a dark fill, the fill itself on a light one. Put every small on-field word on a tag."
- Do not: "- Do not use color alone to carry meaning. Team color is never the side cue; gold is never the only selection cue."
- Banned looks: "- Retro and 8-bit tells: pixel fonts, monospace headings, boxed keycap chips in front of menu rows, hard 1 px black or cream borders around selected items, solid inverted slabs as the selection, hollow hard-edged marks with butt caps." and "- Rendered players or helmets in place of X's and O's in the base game."
- Asset intake checklist: "3. It reads at gameplay distance and speed, next to the reference disc and X, on both turf stripes and in an end zone, in grayscale and the three simulations."

Not applied in this build: item 28 of the amendment (the standout plate's name), because the in-game fun pass owns the plate.

Added: the status line's sentence, the field ring exception, the Team against team contrast line, the end zone note for cobalt and purple, the Player bullet in Marks, the Player poses bullet in Motion, the Do not on pixel art, and three Still open items.

## 2026-12-13, art-director: the in-game fun pass (spec amendments A1 to A10)

Source: Joseph asked on 2026-12-12 to "improve the visuals and make them more fun". The menu half shipped as the clipboard; the designer's docs/specs/m2-in-game-fun.md covers the game screen and proposed ten DESIGN.md amendments for its first chunk: the standout plate, the third-down stop chip, stakes on score banners and the hit ring. The lead asked me to rule on the look as specced (the spec's recommended options), with Joseph's standing direction: modern and sleek, broadcast polish, not retro, no gradients, no blur glow, phones first class, fun over realism. Joseph has not seen these rules, and is deciding which contacts get the ring, the stop chip's words and color, and whether every score banner carries stakes.

### The rulings and why

- **A1, Moments' first rule: accepted with changes.** The old rule ("never says anything the result line does not") was there so a moment never invents anything. The stakes (score arithmetic), the stop (the down before and after) and the plate (the engine's standout) are all committed facts the result line doesn't print, so the rule had to widen. The proposed "A moment never says why" contradicted the plate's own strip, which names the rating that made the play. The rule now lists what a moment may say, names the standout's rating as the one cause it may give, and keeps "never contradicts the result line".
- **A2: accepted, with sequencing.** Two team blocks wiping in from the left on the same frame (a breakaway touchdown's banner and plate, often the same fill) have no read order. The plate now waits for the banner's sub strip to land, or for a chip's pop.
- **A3: accepted with changes.** It kept "held 0.8 s" and removed "Standout" from the two tag lists (Typography and Marks) that still named it.
- **A4, the hit ring: accepted with changes.** Three changes. (1) The stroke is 2 to 1 px, not 3 to 1: at phone scale a 3 px white ring matches the goal line, the heaviest paint, and outweighs the 2 px carrier ring, which marks the one player with the ball. (2) It never shares a frame with the carrier ring. A loss's ring fired at `liveEnd` would expand through the carrier ring and its glow on the whistle frame, a double ring (Banned looks). So it ends by the whistle. (3) A strip's ring starts when the ball leaves the carrier. The "Fumble" tag's time, which the spec proposed, comes 300 to 350 ms later at the loose ball's spot (timeline.ts:1222, 1255, 2025), where no contact happens. Color `color.line` stands: the field's own graphics are white or gold, gold is the line to gain, and dark-tier team fills fall under 2:1 on grass.
- **A5: accepted with changes.** The stop chip is a `radius.sm` team block, not a pill. Slot 0's orange is a light-tier fill with dark text, as FIRST DOWN is dark text on gold, and under deuteranopia the two warm hues converge. A pill shape would leave color and the shared word "DOWN" as the only differences. The chip also never leaves the column. By my estimate "3RD DOWN STOP" is 189 to 209 px at 100% text, and beside a ball at midfield on a 390 px phone there are about 180 px on either side, so it breaks onto two lines when neither side fits. The plate is placed after the banner and the chips, which never move for it, and keeps 8 px from them so two blocks of one fill don't merge. The spec's order (the plate first, yet clear of chips not yet placed) contradicted itself. The chip at the ball is the game state the 4th-down call depends on, and the eye is already there.
- **A6: accepted with changes.** The two-line strip's line height and padding are written out. The Moments table's sub examples now carry stakes.
- **A7: accepted, extended.** The plate also joins the Chip shadow row of How depth works, and both join Elevation's `shadow.toast` line.
- **A8: accepted with changes.** "Nothing else animates" lists sections, and Moments and Play animation already cover the three items. What would have rejected the plate is Banned looks' list of allowed wipes, so the plate goes there instead.
- **A9: accepted with changes.** I recomputed from tokens.ts with the full formula. `CHIP_RING.dark` over #1D1E22 against `turfStripe` is 3.19, not 3.15. It passes 3:1, and it is 3.88 on the dark stripe. The same figure covers the moment banner's edge, which was never listed. In the defense's own end zone (slots 2 and 5) the edge falls to about 2.77. The words carry the block there.
- **A10: accepted.**

### Replaced in DESIGN.md, word for word

- How depth works, Chip shadow row: "| Chip shadow (`shadow.toast`) | Chips and moment banners over the field | Lifts a graphic off the play it sits over |"
- How depth works, Team block row, Where: "Bug plates, banners, face-off halves, end zones, card headers"
- Elevation, `shadow.toast`: "0, 4 px. Under the first-down and big-play chips and the moment banner"
- Typography, field table: "| Tags (Huddle, Flag, Challenge, Standout) | ui | 600 | 14 px times the text scale (on phones, times `min(textScale, 1.25)`) |"
- Field, paint order, its end: "marks (each with its carrier ring and elite pip), ball, labels and tags, chips and banners."
- Marks: "On-field tags (`field.huddleLabel`, the Flag, Challenge and Standout words):"
- Motion, Play animation: "- Standout (`fx.standout`): the ball-carrier ring with `glow.carrier` plus a "Standout" tag by the mark, held 0.8 s."
- Moments, first rule: "- Each fires only from a field of the committed PlayResult or a loop event (the "Fires on" column). A moment never says anything the result line does not."
- Moments, second rule, its start: "A banner suppresses the chips;"
- Banner anatomy, Sub strip: "- Sub strip: attached under the block, same width, 36 px, `radius.md` bottom corners, `color.bannerStrip`, the sub line in `type.momentSub` `chalk`, centered."
- Moments table, sub lines: "sub "Outriders 13, Cranes 7" (scoring team first)", "sub "47 yds. Outriders 10, Cranes 7"", and for the safety and the two-point try "sub with the score".
- Banned looks, the wipe list's start: "(moment banners, the matchup intro, menu change,"
- Art slots: the `fx.` and `moment.` lines without `fx.stop`, `fx.hit`, `moment.stop` and `moment.standout`.

Added: the status line's sentence, the Contrast checks line for team blocks on the field, the `moment.standout` type row, the Hit bullet, the Stakes bullet, and the Third-down stop and Standout plate rows.

## 2026-12-12, the lead: rulings on the built revision 2.1

Source: the lead, from the engineer's measurements and screenshots of the built 2.1. (1) Quick play's note, "(replaces your saved game)", wrapped at 125% text and on the narrowest phones, so its row grew with a save; it is now there without a save too, invisible and `aria-hidden`, on every form. Continue keeps its fixed two-line room. (2) In a held slot without a save, the label and its note were pulled apart, top and bottom, with the key in the middle; now they sit together at the top, the key on the label's line, the spare height below. (3) The play's bottom marks were cut at the canvas's edge: the play kept a mark's center 0.6 yd inside its box, less than a 14 px mark's radius at 5.25 px a yard; the box is now pulled in by the radius plus 1.5 px. (4) CL48's gate is 100% and 125% text at the listed sizes 360 px wide and up. (5) From code review: the Franchise row's note ("checking for a saved franchise" while the save is checked) went when the check settled, so on phones the row lost a note line and the fit could rerun with different steps; Franchise's note is now one line, held on phones.

Replaced in DESIGN.md, word for word:

- Main menu, Room the save would change: "Room the save would change: Continue always holds its note's two lines (the built `bug-slot`, with or without a save, and while the save is checked), and on phones, where notes sit under the labels, Quick play always holds one note line under its label, empty without a save. A note longer than its held room (the longest names on the narrowest phones) grows its row; that is the one case where a save changes a height, and the fit runs again when the save is read."
- The play on the sheet, Size: "`availH` the room measured for it (Fit) less the key's line with a save."
- The play on the sheet, the diagram's yards: "Every mark stays inside it (the toy's box)."

## 2026-12-12, art-director: the Clipboard, revision 2.1 (rulings on the built revision 2)

Source: the lead, the same day, after revision 2 was built: "Revision 2 is built and now clearly reads as a clipboard." From screenshots at every size in the spec's list, with and without a save, the lead named four gaps and made a call on each, "with fun first", for me to turn into rules. These are the lead's calls and my rules; Joseph has not seen them. Build: docs/specs/m2-clipboard-menu.md, Revision 2.1.

What I saw in the screenshots, besides the four gaps: the board, the clip and the sheet under the paper read as a clipboard at every size. At 1280x720 and 1366x768 with a save, a blank band of about 125 px between the tagline and the rows, no play. On the sideways phones the wordmark on two lines at the top left and nothing under it, and a scroll in keys mode with a save. Without a save at 1280x720 and 390x844 the play's bottom marks are cut off at the canvas's lower edge: the room the play was fitted in shrank after the fit. My read of the cause: the sheet's layout changed with the input mode (the footer keys and the phone status line come and go with it), which the fit doesn't rerun for. Ruling 0 below removes the cause.

### The rulings and why

0. **One layout whatever the input mode or the save.** The sheet's layout follows the window, the text size and the fonts only. The footer keys keep their line in touch mode; the status line keeps the same room in both modes; Continue keeps its two-line note room and, on phones, Quick play its one note line, with or without a save; the play's key keeps its line. Why: each of the four gaps, and the cut-off play, is a height that changed after the fit. With nothing to change, a finger landing never moves a row, a first save never resizes the play or restarts its loop, and the fit is the same in every state, so it can be tested once per size.
1. **The play on laptops (the lead's call: it must show at 1280x720, 1366x768 and 1470x823 with a save, the board upright).** Four changes. (a) The compact chrome is slimmer: stage 12, clip band 56, bottom 12, sheet padding 16 / 24 / 12 (was 16, 60, 16 and 20 / 24 / 16), 24 px more height. (b) The regular chrome now starts at 900 px tall, not 760, so 760 to 899 px windows (1366x768, a 1470x823 MacBook) get the compact chrome and about 64 px more paper. The turn threshold stays 760. (c) The gaps above the play and above the rows are 16 px (were 24), and the play and its key are centered in their room, so free paper goes to the play and no blank band is left. (d) Fit steps: the rows at 44 px come first (4 px a row nobody sees, before the tagline, which says what the game is), then the tagline, then a third step that removes the footer keys on desktop. The footer keys are the least needed words on the sheet: the rows carry their number keys, and Controls lists every key. By my estimate: 1280x720 shows the play at step 2 (290 by 142); 1366x768 with no step (290 by 131); 1470x823 with no step (290 by 184); step 3 is about 40 px of margin. Not taken: a lower minimum scale (5.25 px a yard is where the 14 px marks still separate on the line; under it the line is a smear); fewer yards (the routes leave the box); a wider board on short windows (the play is limited by height, not width, and the upright shape is what reads); 40 px rows on desktop (a touch laptop still needs 44).
2. **The sideways phone.** (a) The board may reach into the bottom safe-area inset, as backgrounds may; the sheet's content still clears it (DESIGN.md Size). On an 844x390 iPhone that is 21 px more paper; on a 390x844 one, 34 px. (b) The wordmark on a sideways phone is one line, sized to its column from 44 down to 28 px (40 px at 844x390, 29 at 667x375, 44 at 932x430). (c) The status line holds one line on phones (ruling 3). (d) When the left column can't show the play (667x375, where it is 235 px wide), the brand is centered in it, a title page beside the form, instead of a title over blank paper. By my estimate 844x390 then shows the play under the wordmark with no fit step (290 by 179) and 932x430 too (344 by 249), with no scroll in either mode. Not taken: a narrower rows column at 667x375 (its notes wrap to three lines and the column overflows); the brand across both columns (it takes the rows column's height, the scarce one).
3. **The status line on phones: one line in both modes.** The lead's call. A row's reason on a phone is on the row in both modes (it was kept out of the status line in touch mode only), so the status line carries only a press's status and "Working...". A status longer than one line shows its first line with an ellipsis, the whole text still in the `role=status` element, and the main menu's statuses are written to fit one line at 320 px. Why: the lead's own example (let it grow into the rows' bottom padding) leaves the paper on the sideways phone, whose sheet has 8 px below the rows; the codebase already drops a phone status that doesn't fit its held room rather than move the tiles (the breadcrumb cell). Desktop keeps two lines in both modes.
4. **The key's line is held whenever the play shows**, empty and `aria-hidden` without a save. The lead's call. With ruling 0 this makes the booth spec's test "Decision 10, 12: ... the play takes the teams at the next loop boundary" true as written in a real browser, not only in the test's fake DOM.

Also: **the upright phone's third step** is the wordmark on one line, fitted (as on sideways phones). By my estimate it is what lets a 375x667 phone and a 390x664 one show the play with a save. The 44 px two-line wordmark stays wherever the play fits without it. **The desktop's short-window order** now prefers the play to the upright form: a window under 760 px tall turns when only the turned board shows the play (1024x600, as built), and stays upright otherwise.

## Moved from DESIGN.md on 2026-12-12 (revision 2.1), word for word

Status line, the sentence replaced: "Joseph has not seen it, and none of revision 2 is built."

Typography, the line added to (the two exceptions follow it): "The one fixed font size off the field: the main menu's wordmark, printed on the clipboard's sheet (Main menu), display 700 44 px at every text size, on desktop and on phones, written with no text-scale term."

Main menu, The clipboard, Turned, the sentence replaced: "A desktop window under 760 px tall only when the upright board can't hold the sheet's content even with both fit steps (Fit, step 4)."

Main menu, the chrome table, the rows replaced:

- "| When | the window at least 760 px tall | under 760 px tall, upright or turned | stacked | short, always turned |"
- "| Stage margin (on phones plus each safe-area inset on its side) | 24 | 16 | 8 | 6 |"
- "| Clip band: the board's padding on the clip's side (top upright, left turned) | 72 | 60 | 56 | 48 |"
- "| Board padding on the other sides: upright sides / bottom; turned top, right and bottom | 20 / 20 | 16 / 16 | 12 / 14 | 8 |"
- "| Sheet padding, top / sides / bottom | 24 / 28 / 20 | 20 / 24 / 16 | 16 / 12 / 14 | 8 / 14 / 8 |"

Main menu, On the sheet, the bullets replaced:

- "Upright: one column, top to bottom: the wordmark, the accent bar, the tagline, the storage line when there is one; then the play and its key, centered across the sheet, 24 px under them, when they fit; then, at the bottom of the sheet with at least 24 px above it, the rows column: the rows, the status line, the footer keys. Paper the play doesn't use stays blank between the play and the rows: a sheet with a title at the top and the calls at the bottom."
- "Turned: two columns when the sheet's inner width is at least the rows column plus the gap plus 200 px (desktop `400 * text scale + 40 + 200`; phones `--menu-side + 16 + 200`), at any text size. Left, `minmax(0, 1fr)`: the brand, then the play and its key, left aligned. Right, the rows column, `calc(400px * text scale)` on desktop and `--menu-side` on phones, with the rows at the bottom of the column, under the thumb. Otherwise one column, laid out as upright, at most 640 px wide."
- "`menu.wordmark`: display 700 44 px at every text size and on every form (the one fixed font size, Typography), `color.ink`, live text, caps by CSS, left aligned; on one line where "CLIPBOARD FOOTBALL" fits its column, else "CLIPBOARD" over "FOOTBALL". It is the sheet's printed title: the sheet's size doesn't follow the text size, so neither does its title. Job: the game's name, printed where a form prints its name."
- "Status line: `type.note` `color.clipNote`. It always holds two lines of height, except on a phone in touch mode, where it holds one: there a row's reason is on the row and never in the status line. A reason arriving with the pointer or the highlight therefore moves nothing. Footer keys: key hints in the paper form, labels `type.small` `color.clipNote`; hidden in touch mode, as in Rows."

Main menu, The play on the sheet, the text replaced:

- "A canvas in the room between the brand and the rows (upright, and turned in one column) or under the brand in the left column (turned, two columns), 24 px under the last line above it. Upright, it and its key are centered across the sheet on whole-pixel offsets, `floor((column width - its width) / 2)`, so the 1 px rules stay sharp; turned, left aligned under the brand."
- "It is the first thing on the sheet to give way: the title, the rows and the clipboard's chrome never shrink for it."
- "`menu.diagramKey`, with a save only: 8 px under the diagram, one line in `type.small` `color.clipNote`:"
- "Its line is held whenever there is a save, so nothing moves when the save is read."

Main menu, Fit, the text replaced:

"One ladder on every form, desktop and phones alike, run after every build of the main menu (a resize, a text-size change, the fonts arriving, the save check settling). It reads sizes only: never the pointer, the highlight or a held finger, so nothing on the sheet moves when they do.

1. The form. Upright phones are upright and sideways phones turned. Desktop starts upright.
2. Steps, in order, each measured: none; then (1) the tagline visually hidden (screen readers still read it); then (2) the rows 44 px tall with 4 px between them, never under the 44 px target. The first count of steps at which the sheet's content fits inside the board and the play fits its room is kept, with the play.
3. If no count shows the play: the play and its key are hidden, and the fewest steps with which the content fits inside the board are kept.
4. A desktop window under 760 px tall: if the upright board can't hold the content even with both steps, the board turns, and 2 and 3 run again turned. A window 760 px tall or more never turns.
5. If the content still doesn't fit (large text, the smallest phones): both steps stay on, the play is hidden, the board grows taller than its size and the menu scrolls vertically, never sideways."

Still open, the clipboard item, the parts replaced: "(2) the play gives way first on an upright sheet: by my estimate it shows on desktop windows from about 800 px tall with a save (both fit steps on; the tagline back from about 830, the rows at 48 px from about 870), and not on most laptop windows under that, where the built version showed it;" and "(4) the turned board (clip on the left edge) on sideways phones and on desktop windows under 760 px tall that can't hold the upright one;".

## 2026-12-12, Joseph: "it should be like a clipboard"

He looked at the built clipboard menu (commit 52db71b) and said: "it should be like a clipboard". It did not read as one to him. The lead's read from screenshots, passed on with his words: on desktop a wide landscape panel almost the size of the window, a dark graphite frame with a thin rim around a full-width off-white panel and a small flat clip tab, which reads as a tablet, a monitor bezel or a card; on phones an 8 px rim around a full-screen sheet, so the board almost disappears. The lead also passed on a scroll Joseph saw when hovering an inactive row (a debugger is on it). The standing rules came with it unchanged: modern, not retro; no gradients, textures or blur; phones first class; text size 100 to 200%; reduced motion; at most seven choices; the rows, keys, focus order, touch, the Continue note and the status line behave as now; no new font without his OK.

## 2026-12-12, art-director: the Clipboard, revision 2

Source: docs/specs/m2-clipboard-menu.md, revision 2 (art-director, written with this amendment). It replaces the clipboard's shape, materials, clip, sizing and fit; the sheet's colors, the paper rows, the cursor, the play's drawing and its loop are unchanged.

### What changed and why

I checked the lead's read against the built CSS. It holds, for four reasons: the board was `min(1040px, window - 48)` wide and as tall as its content, so on a laptop it was a landscape slab nearly the window's size; graphite against the stage is 1.51, so the board read as a bezel and needed a hairline ring to show at all; the clip was 200 by 64 units with a plate, a roll and a jaw, and no lever, lip, rivets or hole, the parts that make a clip a clip; and on phones the board was full bleed with an 8 px rim.

1. **Upright, sized to the window.** The desktop board is portrait, 0.72 wide for its height (a 9 by 12.5 inch board), as tall as the window less the stage margin, at most 1000 px, centered with the dark visible on both sides. Upright phones get a stage margin and rounded corners instead of full bleed. Why: the silhouette is the strongest cue there is, and a letter clipboard is upright.
2. **The turned form.** Sideways phones, and desktop windows under 760 px tall that can't hold the upright board's content, get the board turned a quarter, the clip on its left edge, type upright. Why: on a short window the clip band has to come out of width, not height; the turned board is still the same object. Considered and not taken: a landscape board with the clip on the top edge (the band eats the height a short window lacks); scaling the whole sheet down to fit (it would print the text under the player's text-size setting).
3. **Hardboard brown** (`color.clipBoard` #8A5A32, was graphite #2B3240). Why: the material is the second strongest cue, and at 3.32 against the stage the board's edge reads with no ring. It is the one hue in the app that is not a team, so Principle 4 names it, and Principle 1's exception says "material, not a team". Considered and not taken: graphite (the bezel read); a light tan (the paper's edge against it falls to about 2.5); wood grain (banned).
4. **A clip you recognize.** A 240 by 84 box: a plate with two rivets, a lever with a hang hole through it and a rolled lip, the hinge roll and the jaw, two flat steels and one flat shadow, with 2-unit seams between parts. The steels are lighter (#DDE2E8, #9AA3AE) to read on brown, and the shadow darker (0.45) because the jaw on the paper is 1.15 and the shadow line is its edge (3.04). Considered and not taken: a wire hang loop (thin strokes blur at 0.6 scale); a hole in the board above the clip (more clip band, and the hole reads as part of the clip anyway).
5. **The sheet under the paper.** One sliver of a second sheet, 3 px right and 4 px down, drawn as a zero-blur box-shadow. Why: it makes the white a pad of paper on a board, not a card. One, not two: the second adds nothing a glance needs.
6. **No printed form lines.** I considered a header rule, a margin rule and ruled lines under the calls. The margin rule and the ruled lines fight the sliding highlighter and the arrow, the header rule competes with the play's 5-yard rules, and with the board, the clip and the sheet under it the paper already reads as paper. No printed form words either: words with no job.
7. **The play gives way first.** One column on a portrait sheet leaves the play the room the title and the five calls don't take. On a laptop window that is often none. The fit ladder (tagline hidden, then rows at 44 px) runs for the play on desktop too. Why: the clipboard's shape is the request; the play is the bonus. This costs the play on most laptop windows under about 800 px tall with a save, and it is the first item in Still open for Joseph.
8. **The wordmark is a fixed 44 px printed title everywhere.** Why: the 96 px hero is 177 px of a 576 px sheet at 1280x720; the sheet's size doesn't follow the text size, so its printed title doesn't either. `type.hero` and `type.wordmark` stay as tokens, unused.
9. **One fit ladder for every form**, measured, replacing the desktop rule (`clipLayout`) and the phone rules. The 150% rule that hid the play is gone: the play shows wherever it fits. Why: one path is less code and fewer special cases, and the board's height is now fixed by the window, so the room is a measurement, not a formula.
10. **The status line holds two lines** (one on a phone in touch mode, where reasons are on the rows). Why: a reason arriving with the pointer or the highlight must never change the sheet's height, which on a window-sized board would start a scroll.
11. **No new motion.** I considered the board settling in with a small drop on first show. The first paint is already the board (index.html), so the drop would run at page load, before the in-game reduced-motion setting is known. The clip's snap stays the one moment.
12. **Not changed:** the paper, its text colors, the rows and their four selection cues, the cursor arrow, the Continue note, the play's drawing, markers, loop and key, the snap's timing, no marker font, no gradient, other menu screens dark.

### Figures

By hand with the full WCAG formula: the board against the stage 3.32; the paper against the board 5.18; `clipUnder` against the board 3.99 and the paper 1.30; `clipSteel` against the board 4.49; `clipSteelDark` against the board 2.29 and `clipSteel` 1.96; the jaw against the paper 1.15; `clipShadow` (0.45) over the paper against the paper 3.04, and the jaw against it 2.64. Text figures on the paper are unchanged.

## Moved from DESIGN.md on 2026-12-12 (revision 2), word for word

Principle 1, the sentence replaced: "The one exception is the main menu, which shows no field: there the clipboard's paper (`menu.sheet`) is the lit thing, and its board, paper and steel are neutral material, not hues (Main menu)."

Principle 4, the sentence added to: "Every other hue on screen is a team, flat and solid."

Principle 6, the sentence replaced: "On the main menu the sheet is the clipboard's paper, and the board under it is its backing, not a second surface."

How depth works, the row replaced: "| Clipboard steps | The main menu: board, paper, clip | Makes one object you recognize from across the room: a flat board tone, a flat paper tone, two flat steel tones |"

Color: the clipboard, the rows replaced:

- "| `color.clipBoard` | #2B3240 | The board: a graphite step above `color.overlay`, still darker than the grass |"
- "| `color.clipSteel` | #C7CDD6 | The clip's jaw and hinge roll |"
- "| `color.clipSteelDark` | #8A939F | The clip's back plate |"
- "| `color.clipShadow` | rgba(10, 13, 20, 0.28) | The clip's hard shadow, a flat shape (How depth works) |"

Elevation, the paragraph added to: "The clip's shadow on the main menu is not in either table: it is a flat shape in `color.clipShadow`, with no blur (How depth works). Nothing drawn on the clipboard's paper takes a canvas shadow."

Contrast checks, Main menu clipboard, the line replaced: "Decorative, nothing depends on them: the 5-yard rules 1.20 (the stripes' 1.21, on paper); the gold accent bar on the paper 1.34; the board against the stage 1.51 (the paper, at 11.38 against the board, and the clip carry the object's edge); `clipSteel` on the board 8.04 and `clipSteelDark` 4.14, the two steels against each other 1.94; the jaw on the paper 1.41, with its shadow line under it."

Typography, the line replaced: "The one fixed font size off the field: the phone wordmark (Main menu), display 700 44 px at every text size, written with no text-scale term. It is the game's name set as a logotype, live text, and a one-word line: at 88 px "CLIPBOARD" alone is wider than a 320 px phone's frame (by estimate). Pinch zoom still enlarges it."

Type table, the uses replaced: `type.hero` "Main menu wordmark, two lines, letter-spacing 0.005em"; `type.wordmark` "The wordmark when the main menu's band rule does not pick `type.hero` (Main menu); letter-spacing 0.01em".

Banned looks, the line added to: "Photo textures, grass texture beyond the two stripes, fake paper grain, noise."

Main menu, the opening paragraph: "The main menu is the coach's clipboard. On the dark stage sits one object: a graphite board, a sheet of paper under a steel clip, the game's name printed at the top of the sheet, the menu as the sheet's call list, and a play drawn beside it in marker that runs, clears and is drawn again. It is the only light surface in the app (Principle 1), and it is not on a game screen. Build: docs/specs/m2-clipboard-menu.md."

Main menu, The clipboard, whole:

- `menu.frame`: the full window on flat `color.bg`. The clipboard is centered in it both ways, with at least the stage margin around it. The window scrolls vertically if it must, never sideways.
- Chrome: fixed px, not scaled by the text size. Desktop takes the regular set when the window (less the safe-area insets) is at least 760 px tall, else the compact set. Phones (stacked and short) take the phone set.

| | Regular | Compact | Phones |
|---|---|---|---|
| Stage margin | 24 | 16 | 0: the board is full bleed |
| Board padding, top / sides / bottom | 48 / 16 / 16 | 40 / 12 / 12 | 40 + top inset / 8 + side inset / 8 + bottom inset |
| Sheet padding, top / sides / bottom | 32 / 28 / 24 | 24 / 20 / 16 | 24 / 16 / 16 |
| Clip, width by height (scale of its 200 by 64 box) | 200 by 64 (1) | 160 by 51.2 (0.8) | 160 by 51.2 (0.8) |
| Gap between the sheet's two columns | 40 | 40 | 16 (sideways) |

- `menu.board`: flat `color.clipBoard`, `radius.lg`, a 1 px `color.hairlineStrong` inset ring, no shadow. Width `min(1040px, window - 2 * stage margin)` when the sheet has two columns; in one column the sheet's inner width is at most 640 px and the board shrinks to fit it. Height: its content. On phones it is full bleed: no radius, no ring. Job: says "clipboard" before anything is read, and frames the sheet against the dark.
- `menu.sheet`: fills the board inside its padding. Flat `color.clipSheet`, square corners, no border, no shadow, no texture. It is the screen's one sheet (Principle 6): everything you read or pick on the main menu is on it.
- `menu.clip`: inline SVG, `aria-hidden`, drawn in a 200 by 64 box and scaled uniformly (the chrome table), horizontally centered on the board, placed so the sheet's top edge falls at y 42 of its box. Three flat parts and one shadow, back to front:
  1. Shadow: the jaw's shape (below) moved 3 units down, `color.clipShadow`, no blur. It falls on the paper. Job: the jaw presses on the paper.
  2. Back plate: x 30, y 4, 140 by 30, radius 8, `color.clipSteelDark`. Job: anchors the clip to the board.
  3. Hinge roll: x 56, y 26, 88 by 10, radius 5, `color.clipSteel`. Job: the pivot the jaw snaps on.
  4. Jaw: the trapezoid (54, 40), (146, 40), (158, 56), (42, 56), filled and stroked 4 units in `color.clipSteel` with round joins, which rounds its corners (its drawn extent is y 38 to 58). Job: holds the sheet.
  - The 2 units between the roll's bottom (36) and the jaw's top (38) show the board: that is the seam. The jaw lies on the paper below y 42.
  - Two flat steel tones only: no rivets, hang hole, highlight streak, bevel, sheen or gradient.

Main menu, On the sheet, the bullets replaced:

- Two columns when the text size is under 150% and, on desktop, the sheet's inner width is at least `(400 + 230) * text scale + 40` px; sideways, at every text size under 150%. Left, the brand column, `minmax(0, 1fr)`: the wordmark, the accent bar, the tagline, the storage line when there is one, then the diagram and its key. Right, the rows column, `calc(400px * text scale)` (sideways: the side column's width, `--menu-side`): the rows, the status line, the footer keys. Top aligned on desktop; sideways the rows sit at the bottom of their column, under the thumb.
- One column otherwise (150% text and up, narrow desktop windows, upright phones): the brand, then (upright phones only) the diagram, then the rows. Upright, the rows sit at the bottom of the sheet.
- `menu.wordmark`: `color.ink`, live text, caps by CSS, left aligned. `type.hero` on two lines, "CLIPBOARD" over "FOOTBALL", when the sheet has two columns, the chrome is regular and the brand column is at least `390 * text scale` px wide. Otherwise `type.wordmark`, on one line where "CLIPBOARD FOOTBALL" fits the column, else wrapping. On phones, display 700 44 px at every text size (the one fixed size, Typography), on one line where it fits its column, else "CLIPBOARD" over "FOOTBALL".
- Status line: `type.note` `color.clipNote`. Footer keys: key hints in the paper form, labels `type.small` `color.clipNote`; hidden in touch mode, as in Rows.

Main menu, The play on the sheet, the bullets replaced:

- A canvas in the brand column, left aligned (centered across the sheet on an upright phone, Phones), 24 px under the last line above it. Transparent: the paper shows through. `aria-hidden`, not a target. No card, border, fill or shadow of its own.
- Size. `colW` is the brand column's width, `availH` the height it may take. `sW = colW / 55.3`. If `sW` is under 5.25 it is hidden. Else `s = min(sW, availH / 40)`; if `s` is at least 5.25 it shows 40 yards at `s`; else it shows `floor(availH / 5.25)` yards at 5.25 px per yard when that is at least 24, and is hidden when it is not. Width `round(55.3 * s)`, height `round(yards * s)`.
  - Desktop, two columns: `availH` is the window's height less the stage margins, the board and sheet padding, the brand's text, the 24 px gap and, with a save, the key's line, but never less than what makes the brand column as tall as the rows column.
  - Sideways phones: `availH` is the room under the brand in its column, measured, but never past the window: it ends where the sheet's and the board's bottom padding (with the safe-area inset) meet the window's bottom edge, less the key's line with a save. Upright phones: Phones, below.
  - Hidden on desktop in one column, at text size 150% or more, and without Canvas 2D.

Main menu, Phones, whole (replaced by Fit):

- Upright (stacked): the board full bleed; the sheet in one column: the brand, the diagram in the room between the brand and the rows (`colW` the sheet's inner width, `availH` that room, measured), the rows at the bottom. The diagram and its key are centered across the sheet: a play limited by the room's height is narrower than the sheet, and left aligned it left an empty strip on one side. When the diagram would be hidden by its size rule, these fit steps run in order, stopping at the first that shows it: (1) the tagline is visually hidden (screen readers still read it); (2) the rows drop to 44 px tall with 4 px between them, the call tiles' reach step, never under the 44 px target. If neither shows it, both revert and the diagram is hidden.
- Sideways (short): the board full bleed; two columns (one at 150% text and up, with no diagram), the brand and the diagram on the left, both left aligned, the rows on the right at the bottom of the column. When the board is taller than the window, the rows drop to 44 px tall with 4 px between them (fit step 2's form), measured. If it is still taller (a save's two-line notes on the shortest phones), the menu scrolls vertically (`menu.frame`); the diagram and its key still end inside the window.
- Both: hidden at 150% text and up and without Canvas 2D; the loop pauses while the tab is hidden.

Main menu, Entrance, the bullet replaced: "Until the main menu's rows first show (the first paint and loading league data), the clip is open: the jaw and its shadow at `scaleY(0.6)` about the hinge line (y 31 in the clip's box), the shadow 7 units further down."

Still open, the item replaced: "The clipboard main menu (2026-12-12, docs/specs/m2-clipboard-menu.md, Open): (1) the board's tone: graphite `color.clipBoard` as written, or a warm hardboard brown, decided on the built screen; (2) on an upright phone the diagram shows only where there is room, and by my estimate a 390 by 664 browser window shows it only after both fit steps, so on many phones the menu is the sheet and the rows without a play; (3) Settings, Controls and the other menu-mode screens stay dark, not on the clipboard; (4) no marker or handwriting font (still banned); (5) the white sheet is the brightest surface in the app, so going from it into the dark game is a big step in brightness, to judge on the built screen."

Still open, Code checks, the item replaced: "The clipboard figures (Contrast checks, Main menu clipboard), all by hand on 2026-12-12; the spec's CL22 puts them in a code test with the full method. Watch: `clipNote` on a key hint (4.80) and the team markers under deuteranopia (3.70, slot 0)."

Superseded: the 2026-12-12 "Clipboard main menu" entry below, for the board's tone (its Open 1 is answered: brown), its clip, its sizes and its phone layout. Its rows, colors, cursor and play still describe the build.

## 2026-12-12, Joseph: "make the main menu like an actual clipboard"

His words that day, in order: "improve the visuals and make them more fun", then "make the main menu like an actual clipboard". The lead passed them on with his standing rules: modern and sleek, not retro; no gradients; phones first class; fun first; the five rows, their keys, focus order, the Continue note and the status lines unchanged; live text; no new dependency. That request is the reason for the amendment below. He has not seen it drawn or built.

## 2026-12-12, art-director: the Clipboard main menu

Source: docs/specs/m2-clipboard-menu.md (art-director, written with this amendment). It replaces "From the Booth" (2026-11-29) on the main menu only.

### What changed and why

1. **The main menu is a clipboard.** A graphite board on the stage, a sheet of paper on it under a steel clip, the wordmark printed at the top of the sheet, the five rows as its call list, and the toy play drawn on the sheet in marker. Why: Joseph asked for it by name, and it is the game's name made into the screen. It also gives the first screen one object you recognize from across the room, where the booth field was a picture under a band of dark type.
2. **The field leaves the main menu.** `menu.splashArt` is now the diagram on the paper: printed 5-yard rules, a marker line of scrimmage, marks and paths in single marker strokes at the game's fill weights, the ball cut out of the paper. The offense always attacks up the sheet, as on a play card. Why: a lit green field and a white sheet on one screen are two lit things fighting; the clipboard is the request, so the paper is the lit thing. The play keeps the live generated loop, the draw-on rule and the dotted ball flight, so nothing about how it moves changes. The turned field, its yard numbers, end zone names and possession flip on phones are gone from the menu; `turn` stays in field.ts for now (Still open).
3. **Principle 1 gains its one exception** (the clipboard's paper is the lit thing on the main menu, and its board, paper and steel are neutral material, not hues). **Principle 2** now says the menu's diagram is marker on paper. **Principle 6** names the board as the paper's backing, not a second surface. **The idea** says the menu is the coach's clipboard. Why: each of these said, or implied, that the menu shows the field or that no light surface exists.
4. **Ten clipboard tokens and `TEAM_MARKER`.** Board, paper, rules, note text, key fill, highlighter, swatch ring, two steels and the clip's shadow, all flat. Why: every Rows and text color was chosen for the dark and fails on paper (`chalk` on paper is about 1.0). `color.ink` takes the dark-on-light text job on the paper instead of a new near-black. The team markers are the darker of each slot's fill and end zone color, because the four light-tier fills fall under 3:1 on paper (slot 3's fill is about 1.4), while their end zone colors clear 4.1. The token names avoid "paper", which the Under the Lights revision retired with the cream cards and tests still forbid.
5. **Rows on the paper.** Same geometry, keys, travel and touch rules; the selected row is a gold highlighter fill, a marker arrow in a 34 px left gutter in place of the 3 px gold bar, weight 600 and an ink key hint. Why: the 3 px gold bar on a pale highlighter is about 1.2 to 1, invisible; the arrow is the route's own arrowhead, so the cursor speaks the diagram's language. Considered and not taken: a marker circle around the selected row (it is the banned ring), a check mark (it says "done", not "Enter goes here").
6. **The clip snaps.** The clip shows open while the league data loads and snaps shut, 140 ms `ease.slam`, when the rows first show. Why: one small moment of fun that marks a real change (the game is ready), in 2D (a scale from the hinge line, not a 3D flip), with no overshoot. Considered and not taken: a page turn into a game (a 3D flip, banned, and the outgoing screen hides in one frame); a tilted board (it would tilt the type).
7. **The diagram key.** With a save, one line under the diagram names whose play it is, with each team's mark in its marker color. Why: the end zone names did this job on the field.
8. **Do not, Banned looks, Motion and Art slots** follow: the light-surface ban names the clipboard sheet as its one exception; marker is a color and a stroke weight, never a font; the clip is two flat steels, no chrome; the closing Motion list names the main menu's entrance and loop; five new slots (`menu.board`, `menu.sheet`, `menu.clip`, `menu.cursor`, `menu.diagramKey`), and `menu.splashArt` keeps its id.
9. **Not changed:** the five rows and everything they do; the Continue note's words; the storage and status lines; the phone wordmark's fixed 44 px; `type.hero` and `type.wordmark`; the gold accent bar; no handwriting or marker font; no gradient; other menu-mode screens stay dark.

### Figures

All by hand from the token hexes with the formula in DESIGN.md Colorblind simulation (the hand weights, no clamp), not yet in a code test: `ink` on the paper 13.34; `clipNote` on the paper 5.56, on a key hint 4.80; `ink` on the highlighter 11.42; team markers on the paper 4.11 or better (slot 0), 3.70 under deuteranopia; the ball 6.58; the swatch ring 3.45 or better. Decorative: rules 1.20, the gold bar 1.34, the highlighter against the paper 1.17, the board against the stage 1.51. I first drafted `clipNote` as #5B6470 (5.31 on the paper, 4.58 on a key hint) and darkened it to #566170 so the key hint figure isn't within a rounding error of 4.5.

## Moved from DESIGN.md on 2026-12-12, word for word

The idea: "The main menu shows the field itself."

Principle 1 and Principle 6 were added to, not replaced. Principle 2, the sentence replaced: "On the main menu with no saved game there is no team, so the marks and paths are `color.line` over a `color.outlineDark` ring."

Tokens, `color.ink` use: "Text on gold and on signal".

Field, first paragraph: "The one exception is the main menu on a wide frame, where the whole field runs left to right and the team with the ball attacks the other team's end zone, left or right, with no flip (Main menu)."

Field, End zones: "On the main menu's turned field the name runs along the end zone, its baseline toward the goal line."

Contrast checks, Field: "Main menu field: the boundary band against the sideline margin 10.10 (9.73 or better in every simulation), the margin against the stage 1.78, decorative; end zone names on every slot 4.22 or better, 3.66 under deuteranopia (red), large text."

Banned looks: "Cream, paper or any light-colored tile or panel on a game screen."

Main menu (menu mode), the lines replaced:

- `menu.frame`: the full window on flat `color.bg`. Content frame centered, width `min(1040px, 100vw - 64px)`, padding 32 px. On the main menu it holds the band and, 32 px under it, the field (docs/specs/m2-main-menu-booth.md).
- The band: two columns, top aligned, 48 px apart. Left, the brand: wordmark, accent bar, tagline, and the storage line when there is one. Right, `calc(400px * text scale)` wide: the rows, the status line, the footer keys. The band is one column, at most 640 px wide (brand, then rows), when the frame's inner width is under `(400 + 230) * text scale + 48` px, and always at text size 150% or more.
- `menu.wordmark`: `type.hero` `chalk`, on two lines, "CLIPBOARD" over "FOOTBALL", left aligned, when the band is two columns and the frame's inner width is at least `(400 + 390) * text scale + 48` px; otherwise `type.wordmark` (may wrap). Live text.
- Tagline: `type.body`, `chalkSoft`, 16 px under the accent bar.
- Rows: as in Rows, straight on the stage, in the band's right column: Quick play, Continue, Franchise, Settings, Controls.
- Continue row: "... in `type.note` `chalk`, selected or not, because it states facts." (the rest of the line is unchanged)
- `menu.splashArt`: the field, seen from the press box. The game's own field (Field), turned a quarter so it runs left to right, end line to end line plus a yard past each, sideline to sideline plus a yard each side (122 by 55.3 yards). As wide as the frame, and only as tall as the window leaves under the band; hidden when that makes it under 640 px wide, at text size 150% or more, or without Canvas 2D. No card, border, fill or shadow around it. Yard numbers upright on the screen in two rows; the midfield name upright; end zone names along their end zones, baseline toward the goal line. No line of scrimmage, first-down line or down tag.
  - With a saved game: away's end zone on the left, home's on the right, each in its `team.<id>.endZone` color with its nickname; the home nickname at midfield; marks and paths in the matchup's colors.
  - With no saved game: end zones in `color.turf` with no name, no midfield name, marks and paths in `color.line` over a `color.outlineDark` ring.
  - The play: a newly generated snap each loop, a designed toy and never model output. The human's team has the ball first, then the teams alternate, each attacking the other's end zone from its own 35. At the set the call's designed paths show at full strength; at the snap they fade over `dur.base`, then each path draws on behind its mark as in a game (Marks, Draw-on), stopping where the mark leaves it, with nothing drawn off a designed path; at the whistle the paths show in full through the hold; the ball in the air leaves the dotted ball line. Nothing on it shows a score, spot, down, clock, label or result, and no mark enters an end zone. Reduced motion: one still frame, shotgun play action against nickel Cover 3 at the set, paths drawn. This is the one loop in the app, and it is not on a game screen.
- On a phone held upright (stacked): the wordmark in display 700 44 px at every text size (the one fixed size, Typography), on one line where "CLIPBOARD FOOTBALL" fits the frame, else on two, "CLIPBOARD" over "FOOTBALL", never under 44; the accent bar and tagline; then the field, full bleed, running up the screen in game framing, as in a game: it follows Field (the team with the ball attacks up, the view flips on a change of possession with the 200 ms crossfade) and every other `menu.splashArt` rule (no line of scrimmage, first-down line, down tag, label or score; no mark enters an end zone; neutral end zones and `color.line` marks with no save, the matchup's colors with one, the defending team's end zone at the top). Shown when at least 30 yards tall, else hidden; hidden at 150% text and up and without Canvas 2D; the loop pauses while the tab is hidden. Then the rows at the bottom. Sideways (short): brand left, rows right, the turned field by its width rule; the same fixed 44 px wordmark, on one line where it fits the brand column, else on two, because a sideways phone is short of height.
- Entrance (`menu.enter`): on the first show after the app loads only, the wordmark fades in and rises 12 px over 400 ms `ease.out`; the accent bar grows from 0 to 64 px wide over `dur.base`, starting at 200 ms; the rows enter as in Rows, "Menu change", starting at 240 ms. The field has no entrance; the loop's own fade brings the marks. Keys work from the first frame. Reduced motion: all of it shows at once.
- Other menu screens: "... no accent bar, no field." (now "no clipboard")

Superseded: the 2026-11-29 entries below (Joseph's pick of C and art-director's From the Booth amendment), for the main menu. Their figures and Open 4 answers no longer apply to any built rule once the clipboard is built.

## 2026-12-12, art-director: the trade meter's partner side, and auto-draft with no beat

Source: docs/DECISIONS.md, "Settled 2026-12-12: M4 screens playtest calls and pending approvals", and docs/specs/m4-franchise-screens.md revision 3 (N1, F10, A7, Decision 4, F5b). The playtest (docs/M4_SCREENS_PLAYTEST.md, finding 4) found the partner's printed value change was the AI's acceptance line: at +2.0 or more, 773 of 775 offers were accepted on seed 300. The designer proposed the replacement line; I took it with two additions. No color, font size, radius or shadow was added.

### What changed and why

1. Franchise screens, Trade value meter. Was: "not built yet", two center-out bars, each team's signed value change in display 28 at its end with the team's name. Now: one bar, the user's, scaled by `trade.meterMax`, with the signed number and "You"; the partner's half has no track, no bar and no number, only the partner's nickname and "They gain", "They lose" or "No change" in `type.result`, `chalk`, where the number sat. Why: the number gave away the line, and the partner's bar would too (its length is |gap| / `meterMax`). "Not built yet" was out of date: slice 4 built the meter and it passed the gate. My additions to the designer's line: no empty track on the partner's half, because an empty track reads as a zero; and `chalk`, so the word reads as information, not as the trailing side.
2. Franchise screens, Motion. Added: "Auto-draft the rest" has no beat at any speed, only the "Auto-drafting your N picks..." line in `type.note` in the sheet's place, then the recap. Why: the motion line described the Picks in beat alone, and an engineer could read it as applying to auto-draft. Revision 3 runs auto-draft at Skip pace with one request.
3. Still open: a shot of the rebuilt meter with each of the three words, at 100% and 200% text and in grayscale.

Not changed: K and P leaving the board's All tab. Which players a tab lists is the spec's call; the tab strip rule (A3) and the dense table rule are unchanged, and the visible label stays "All".

## 2026-12-08, art-director: phone chunk 5 rulings (spec R17 to R20)

Source: the chunk 5 engineer's build of the phone menu-mode screens (the main menu, halftime and final, the matchup intro, the box score and game log, settings and controls), his measurements and his readings of the spec, passed on by the lead. The full rulings are in docs/specs/m2-phone-layout.md, "Chunk 5 rulings". Nothing here adds a color, font, radius, shadow, motion token or gradient. Joseph has not seen these changes.

### What changed and why

1. **Typography.** Two new bullets. The phone wordmark is the one fixed font size off the field, 44 px at every text size (R17). Capped sizes are listed in one place: 1.25 for the bug and the phone's fixed-height bands, the face-off band and hero line score among them; 1.5 for phone sheet and menu titles (R19). `type.screenTitle` gains its phone cap, and `type.faceoffName` its code rule (R18).
   - Why the wordmark: the build wrote `calc(44px * min(var(--text-scale), 1))`, always 44 px, so it passed two "every font scales" tests by their wording only. The wordmark is a logotype, and "CLIPBOARD" at 88 px is wider than a 320 px phone's frame by estimate. A fixed size, named as the one exception in both tests, says what the screen does.
   - Why the title cap: measured, "HALFTIME" at 88 px (200% text) is about 10 px wider than the 304 px short split column, and by estimate "CONTROLS" and "SETTINGS" overflow a 320 px phone too. A one-word title can't wrap. 150% is the largest step that fits.
2. **Pregame, "On a phone".** When either nickname fails at display 22 px, both halves show `team.<id>.code`; the band's words and the hero line score cap at 125%; the intro band's 200 px is named.
   - Why: measured at 22 px, BADGERHOUNDS 124 px, THUNDERBIRDS 119, PROSPECTORS 111 and KINGFISHERS 102, against 90 px of room in the 320 sheet and 106 in the intro; they ran under the VS disc. The code is the bug's step 11 answer, a designed name. Two lines would cut the word, a smaller disc can't recover 34 px, and a lower floor (about 16 px) is off the type scale.
3. **Layout, Phones, Overlays.** The box score and log, halftime, final and Controls take the Last play sheet's short split form; Settings and Pause stay over the side column. Rows that would take over half a sheet follow its content on chunk 5's sheets.
   - Why: they are mostly content to read with a few rows, the Last play sheet's shape. The spec's "band across the top" for sideways halftime left about 84 px for the title, line score and rows at 656x300 (by estimate). Pinned rows over half a sheet leave the content a slit.
4. **Layout, Phones, Dense tables.** The two-line form shows every column, the dropped ones back too, and 200% text always takes it. Why: once rows are two lines width no longer limits them, and a dropped column is a fact you can't see.
5. **Main menu.** The phone wordmark sentence says "at every text size"; the sideways form names the same 44 px wordmark.
6. **Still open.** The short-sheet item and the nickname item are updated; pregame (built in CSS only) and the title cap are added.

Replaced in DESIGN.md, word for word:

- Typography, `type.faceoffName`: "On phones it may shrink to display 22, never under; if 22 fails for the longest nickname at 320 px, report it to art-director, never wrap or cut it"
- Still open, Phones: "To check on screenshots, and whether the box score, game log and settings sheets in short mode want the same form (chunk 5)."
- Still open, Phones: "\"TURNOVER ON DOWNS\" at 320 px (PH26), and the longest nickname at display 22 in a 320 px face-off half (PH29)."

Added to, not replaced: the status line, Typography (two bullets and the `type.screenTitle` row), Layout, Phones (Overlays and Dense tables), Main menu (the phone bullet), Pregame ("On a phone").

Spec-only the same day (no DESIGN.md change): the Controls touch table's wording (R20 (c)), the per-table drop orders (R20 (d)), and pregame's test path (R20 (g)).

### Follow-up the same day: pregame on a phone (spec R21)

Source: the chunk 5 engineer's browser checks of pregame, rendered from the stack. Measured: at 200% text the tape's bars go to 0 px and its rows overflow, by 28 to 41 px upright at 320x480 and 3 to 12 px in the 267 px sideways column; at 320 wide the pregame sheet's padding leaves the band 238 px, not halftime's 288, so "Prairie Rock" wraps and "Westerly" runs to the VS disc. Neither is new in chunk 5. Nothing here adds a color, font, radius, shadow, motion token or gradient.

1. **Pregame, "Tale of the tape".** On a phone each row is two lines: the unit name, then the values with the bars meeting at the center. The values and names keep the full text size, and each bar is at least 32 px wide (designed).
   - Why: three texts and two bars on one line was the cause, not any one size. A cap at 125% still left the bars about 0 to 20 px (by estimate), and the values are the screen's facts.
2. **Pregame, "On a phone".** The pregame sheet takes the halftime and final sheets' geometry, so the three bands are one width. Every word on a half fits the measured room and never meets the disc. A city wraps at its spaces only, and when one word doesn't fit, both cities step down Inter 17, 15, 13.
   - Why: one band on one kind of sheet should give a pair the same names everywhere, and the menu card's 24 px inside the frame's 16 px had no job on a phone. Full bleed, the intro's form, would break the sheet's edge. The city is sentence type, so it keeps to the scale's sizes.
3. **Still open.** The pregame item gains R21's estimates to measure.

Added to, not replaced: Pregame ("Tale of the tape" and "On a phone"), Still open.

## 2026-12-07, art-director: the stacked board's camera at the return (spec R15)

Source: the engineer's chunk 4 measurement, passed on by the lead. At 390x660 the stacked board shows 25.8 yards. Of seed 1's 134 plays that keep possession and don't score, 4 (a 24-yard pass, a 25-yard run, two deep incompletions) end the return with the line of scrimmage off the board, because the whistle frame's camera follows the ball, as this file asks. The spec's PH7 asked for the line on every frame of both transitions. The full ruling is in docs/specs/m2-phone-layout.md, "Chunk 3 rulings" R15. Nothing here adds a color, font, radius, shadow, motion token or gradient, and no camera rule changes: the build already does what the ruling asks. Joseph has not seen this change.

### What changed and why

1. **Layout, Phones, The snap and the return, stacked.** The return's camera is named: it eases to the camera of the board's resting frame, which on the whistle frame is the follow camera. A sentence says what each transition keeps in view: the snap the line of scrimmage, the return the ball, and the line too whenever both ends of the return show it.
   - Why: "the board camera" could be read as the lineup camera (`boardCamera`), which would cut the ball off the board at rest on every gain longer than about 18 yards at 390x660. At the whistle the eye is on the ball, and the whistle frame's job is the play's end. No camera holds both the ball and the line once the ball ends more than the board's view past the line, and the play's own camera drops the line on a long enough play on every phone, so the old PH7 clause could never hold in general.
   - Cost: after a long play the board at rest doesn't show the line the play left; after a deep incompletion the next play's line is off it until a hold. Added to Still open, Phones, as a playtest item.
2. **Layout, Phones, Replay mode.** Done returns "with the exact resting frame and its camera (the whistle frame's follow camera, or the board's own camera on a lineup)", for the same reason.
3. **Still open, Phones.** New item: the stacked board after a long play.

Replaced in DESIGN.md, word for word:

- Layout, Phones, The snap and the return, stacked: "the field shrinks back to the board's height over `dur.snap` while the camera eases to the board camera;"
- Layout, Phones, Replay mode: "Done and system back return to the calling screen, not to the Last play sheet, with the exact resting frame and the board camera, by the snap's return motion;"

### Follow-up the same day: the respotted ball and the stacked deepest-mark limit (spec R16)

Source: test-writer's tests of R15, passed on by the lead. (1) On an incompletion the timeline draws the ball where it fell until the whistle, then jumps it to the spot (the line of scrimmage). The follow camera stops folding at `liveEnd`, so on seed 1 plays 24 and 92 at 390x660 (falls 33.1 and 33.6 yards past the line) the board at rest showed where the ball fell and drew the ball off the bottom. (2) At 320x480, seed 1 play 10, the stacked board's deepest-mark move put the line of scrimmage about 9 px below the board's bottom on the calling frame itself.

1. **Camera.** New bullet: "the ball" is the ball as drawn, and a respot after the whistle counts. If the spot would leave the view, the camera pans to it over `dur.snap` `ease.standard` from the jump, in the play's own time.
   - Why: this file's rule is that the camera follows the ball so the ball is always on the board, and a reader sees only the drawn ball. Resting the board on the frame before the jump would draw the ball where it no longer is. Dropping the jump would lose the picture of an incompletion's ball going back to the line. A cut moves the whole picture in one frame.
   - The same on desktop: it is the same camera code, and the desktop board and play screen had the same case. On every play with no respot out of view, nothing changes.
   - Cost: after a deep incompletion, where the pass fell may be off the top of the board at rest. It replaces R15's cost: the next play's line is now on the board.
2. **Layout, Calling screen, scrub bar.** The whistle frame bullet says the ball is the ball as drawn.
3. **Layout, Phones, The field on a phone.** Stacked: the deepest-mark move stops where the line of scrimmage would come within 1 yard of the board's edge or its down tag would leave the board.
   - Why: every depth on the board reads from the line, and a line on the board's hairline edge reads as the border. The deepest man is one player.
   - Desktop not changed, because the phone spec's Decision 1 keeps desktop as built and the limit would change desktop frames Joseph has played (kicks you receive). It is a new Still open item.
4. **Still open, Phones.** The R15 item is amended, and two items are added: the stacked deepest-mark cost, and the desktop question.

Replaced in DESIGN.md, word for word:

- Layout, Phones, The field on a phone: "Board camera: as on desktop in stacked mode; in short mode, the play's camera at the set (Short)."
- Still open, Phones, the R15 item: "and after a deep incompletion the line the next play starts from stays off until a hold. The phone playtest notes whether that reads wrong;"

Added to, not replaced: Camera, and Layout, Calling screen, scrub bar (the whistle frame bullet).

Spec-only the same day (no DESIGN.md change): Decision 12, PH22 and the States row for the page discarded in the background now follow Joseph's 2026-12-07 approval to store the last play's replay inputs in the save (docs/DECISIONS.md).

## 2026-12-06, Joseph: replay lives on the Last play sheet

Source: docs/specs/m2-phone-layout.md, "Open question 9: getting into replay when the Last play line is hidden" (written as Open question 5 and renamed 9, because the spec's questions 1 to 8 were already taken). The phone's only touch way into replay mode was a "Replay" button on the Last play line's label row, and the line is a fit step: it hides at stacked step 4 and in short mode on most phones, where the strip has no width for a third button (R8). The designer put three options to him: A, a Replay row on the Last play sheet plus the line's button; B, the row only; C, a Replay button on the call sheet's label line. The designer recommended B. Joseph decided on 2026-12-06:

1. B. Replay lives only on the Last play sheet, as a row after Game log: Copy details, Game log, Replay, Back. The R key opens it. The Last play line loses its Replay button on phones, in stacked and short, so its label row goes back to the label alone.
2. Done in replay mode returns to the calling screen.
3. With no replay record (for example a resumed game whose event can't rebuild it) the row is off with the reason "No replay for this play." Under reduced motion the row works and replay mode shows stills.

Applied by art-director the same day. Nothing here adds a color, font, radius, shadow, motion token or gradient, and no calling screen gains a choice; the Last play sheet goes from 3 choices to 4.

### What changed and why

1. **Layout, Phones, Last play line.** The label row is the label alone; the sheet's rows are Copy details, Game log, Replay, Back; the Replay row's key chip, off reason and reduced-motion state are stated.
   - Why: the 44 px button made the line's label row about 28 px taller on every form (by estimate), so the line and the why, whose only place on a phone screen it is, hid sooner on the first screen of a call; and the button went away with the line. The sheet reaches the last play at every size and fit step, so one path, two taps, the same everywhere.
   - Cost: a second tap on a feature used on the odd big play, and nothing on the calling screen says replay exists. The phone playtest asks whether he found it.
2. **Layout, Phones, Replay mode.** Entered by the sheet's Replay row or R; the sheet leaves in one frame; Done returns to the calling screen, not the sheet, with focus on the Last play line or the strip's Last play button.
3. **Layout, Phones, Overlays on a phone.** The short sheet's rows column holds four rows: 48 px with 6 px gaps, or 44 px with 4 px gaps when that doesn't fit, Back never scrolled out of reach.
4. **Still open.** The item "Replay by touch when the Last play line is hidden" is closed by the decision and replaced by its checks: the playtest question, chunk 4's measurement of the line's forms, and the four short rows at 800x280.

### Moved from DESIGN.md on 2026-12-06, word for word

- Layout, Phones, Last play line: "`type.label` "Last play" with a "Replay" text button (44 px target) at the right end of that line;" and "The text block is one target that opens the Last play sheet: the full Last play card, the drive tracker and drive line, the Details groups, then the rows Copy details, Game log, Back."
- Layout, Phones, Replay mode: "The phone has no scrub bar: the "Replay" button on the Last play line, or R on a keyboard, opens replay mode." and "Done and system back return to the calling screen with the exact resting frame and the board camera, by the snap's return motion."
- Still open, Phones: "Replay by touch when the Last play line is hidden (stacked step 4, short mode on most phones): the line's Replay button is the phone's only way into replay mode. Lead and designer, before chunk 4 builds (docs/specs/m2-phone-layout.md, "Chunk 3 rulings" R10)."

Added to, not replaced: Layout, Phones, Overlays on a phone (the four short rows), and the Status line.

## 2026-12-06, art-director: phone chunk 3 build rulings

Source: the engineer's headless Chrome runs of chunk 3 of docs/specs/m2-phone-layout.md (short, the sideways game screens), with screenshots at five sideways sizes, passed on by the lead with four questions. The full rulings, with figures, are in the spec's "Chunk 3 rulings", R8 to R11. Nothing here adds a color, font, radius, shadow, motion token or gradient, and no screen gains a choice. Joseph has not seen these changes.

### What changed and why

1. **Situation strip, fit steps 4 and 5 (spec R8).** Step 4: the strip's side padding drops to 8 px plus the insets. Step 5: everything in the strip drops to 100% text, the bug's step 7. The bullet also says the strip at 150% and 200% is the 125% strip, and that Menu is never the thing that gives.
   - Why: at 125% text, with both buttons, the strip measured 365 px after step 3, 45 px over a 320 strip and about 5 over 360, and Menu was cut. Short mode hits this at every phone size, because the side column is 320 to 420 px. My 2026-12-06 estimate (about 280 of 296) held only at 100%.
   - Padding goes first because nothing gets smaller. Text at 100% goes second because the strip is the bug's band and that is the bug's own step. A shorter word or a glyph was not taken: a cut word is gibberish, and a glyph would be a new asset for a meaning a word already carries.
2. **Overlays on a phone: the short Last play sheet (spec R9).** In short mode it spans the full usable width under the bug's band, content on the left in the field column's width, rows on the right in the side column's place, pinned at the bottom.
   - Why: over the side column it measured 320 by 304 px, and its title and three pinned rows left the card about one line, with 1012 px of content to scroll. The card is the sheet's job.
   - It covers the field, which an overlay may do and the stacked sheet already does. "The field never hides in short mode" is a rule about the fit steps, not about an overlay you open and close.
3. **Short: the Last play line's forms (spec R10).** The engineer's reading of "one or two lines" is now written down: the largest form that fits two lines of text under the label, the first sentence in state 2, a long first sentence shown whole. One correction: the smaller forms are fit steps, so the line steps down before it becomes the strip's button, as stacked steps 2 and 3 do.
   - Why: on a phone the line is the only place on screen for the result and the why.
4. **The snap's fade (spec R11).** Stacked: the play bar and the "This play" lines fade in together over `dur.screen` `ease.out` from the snap's first frame, with no rise, and take presses from that frame. Short: the same, named instead of "the side column fades in".
   - Why: the spec's snap text already asked stacked for the fade, and chunk 2 missed it. The fade starts at once, not after the field's motion as desktop's rail does, because the bar is a control and a control must be seen from the first frame it takes a press. No rise, because the bar comes in under the thumb that just called.
5. **Still open.** The strip item carries the measurement. New items: the short Last play sheet's form on screenshots (and whether chunk 5's sheets want it), and replay by touch when the Last play line is hidden, for the lead and designer before chunk 4.

### Moved from DESIGN.md on 2026-12-06, word for word

- Layout, Phones, Situation strip: "the down drops to display 700 22 px, the spot's size. The down, the spot and both buttons are never hidden or cut; if a strip still overflows, report the width to art-director."
- Layout, Phones, The snap and the return, stacked: "The play bar and the "This play" lines fade in over `dur.screen`; the strip's down line doesn't move."
- Layout, Phones, Short: "At the snap the field doesn't move; the side column swaps in one frame and fades in."
- Still open, Phones: "The strip at 320 with Menu and the Last play button: by my estimate its third fit step leaves the realistic worst cases at about 280 px of 296. To measure."

Added to, not replaced: Layout, Phones, Overlays on a phone (the short Last play sheet).

### Follow-up the same day: the short camera at the snap (spec R12)

Source: code review of chunk 3, passed on by the lead. The build kept the short field's window fixed at the snap but tweened the camera from the board's camera to the play's; the two differ only when the board's deepest-mark move engages.

1. **Short: the board's camera is the play's camera at the set** (the line of scrimmage 70% down, no deepest-mark move). Layout, Phones, The field on a phone and Short now say so, and Still open, Phones gains the cost as a playtest item.
   - Why: Decision 2 and the Short rule say the field stays put at the snap, and a camera move shifts the whole picture, so it is not one of the content's own transitions; a cut is worse. In short the board is the play's own window at the play's scale, so the board takes the play's camera rather than the play taking the board's. The play's camera is Decision 4's ("unchanged", Final) and the Camera section's, and the deepest-mark move would push the kick spot toward or past the bottom edge on a kick you receive, against PH7.
   - Cost: a punter about 15 yards deep is cut or off the board at 40 to 50 yards of view, and deep returners on kicks you receive are off the top (by estimate). The phone playtest notes whether Joseph misses them.
   - Stacked keeps the desktop board camera; its snap already moves the camera with the field's edges.

Moved from DESIGN.md, word for word:

- Layout, Phones, The field on a phone: "Board camera as on desktop."
- Layout, Phones, Short: "At the snap the field doesn't move; the side column swaps in one frame,"

Spec-only corrections the same day, from test-writer (no DESIGN.md change): the short 844x390 example's side column is 320, not about 336 (42% of 750 is 315, under the clamp's floor), and PH19 now states the requirement (each safe-area inset counted once, nothing placed inside one) instead of a CSS mechanism.

### Follow-up the same day: the status in the short breadcrumb's place (spec R13)

Source: code review of chunk 3, passed on by the lead. To keep tiles still under a finger (PH10), the build held the short breadcrumb cell at the height of the tallest joined status ("Working...", a press's status and the storage warning together): three lines, 63 px at a 320 column, moving the first tile from 137 to 184 px at 656x300. The engineer's cheaper option was to leave the failed-save warning out of the held height.

1. **Short: the status in the breadcrumb's place shows one part at a time**, by priority: "Working...", then the last press's status (else, by keyboard, the off row's reason), then the storage warning as the resting status. The place holds the tallest single part, the storage warning always counted. Layout, Phones, Short gains the rule; nothing was replaced.
   - Why: about 42 px by estimate instead of 63, and the failed-save warning still always reaches a sighted player. Leaving it out would let a game go unsaved with nothing on screen; the side column has no other place for it (the strip has no width, the Last play line is the why's only place, text over the field would be a new element on the board).
   - Cost: while the game can't save, the warning hides the menu's path in short mode. Accepted; the tiles still say which menu it is.
   - Noted for the lead, not ruled: stacked's note line shows the joined status, and a set storage warning there blanks every hold note. (Ruled the same day, R14 below.)

### Follow-up the same day: the stacked note line, one text at a time (spec R14)

Source: the lead, after R13, asked for the stacked note line to get the same treatment. The storage warning lasts until a save succeeds, and as a status it outranked every held tile's note and the help, so in a game that couldn't save no hold note showed again.

1. **Call sheet, phone form: the note line shows one text at a time**, the first that applies: "Working...", the last press's status (else, by keyboard, the off row's reason), the held tile's note or blank while a finger is down, the storage warning at rest, then the one-time help. Status parts are never joined on the line; `role=status` still carries them all. The held height is the tallest single text, the storage warning always counted.
   - Why: a hold is the player's own act under the finger, so it outranks the lasting warning, and the warning never shows under a hold, where it would read as that tile's note. At rest the warning outranks the help, because a player who never holds would otherwise never see it, and an unsaved game costs more than a missed gesture tip.
   - Cost: in a game that can't save, the help waits until the warning clears or the player's first hold; on a menu whose texts were all one line, the line may gain one line (about 21 px at 320 wide, by estimate) for the warning.

Replaced in DESIGN.md, Layout, Phones, Call sheet, word for word: "the status text if any, else the held tile's note, else the one-time help ("Hold a row to see it on the field. Lift to call it, slide off to cancel."), shown until the first hold preview and never again. The note line's height is set when the menu opens, to the tallest text it can show on that menu at the sheet's width, and never changes while the menu is up."

## 2026-12-06, art-director: PR #4 merged, matchup strip on phones, the replay track's touch-action

Source: PR #4 (the play scrubber) merged into m2/playable, and the lead merged that into m2/phone-layout (2ba8567). The merge kept both branches' DESIGN.md text without rewriting rules. The lead also asked for two rulings for chunks 3 and 4 of docs/specs/m2-phone-layout.md. The full rulings are in the spec's "Chunk 3 rulings (2026-12-06)", R6 and R7. Nothing here adds a color, font, radius, shadow, motion token or gradient. Joseph has not seen these changes.

### What changed and why

1. **"Waits on PR #4", items 1 to 11, applied.** The phone spec's list from 2026-12-05 is done, and the spec marks it done.
   - Principle 9 takes the approved replay sentence: the replay plays once, from the playhead (the set when it rests at the whistle), never loops, shows no moments, and any input that changes the screen stops it.
   - The misfire guard's sentence now names "input never waits" in words. "One exception to the last" stopped pointing at it once the replay sentences sat between them.
   - The board's height runs to 8 px above the scrub bar when it shows, else 12 px above the matchup strip.
   - `scrub.button` and `scrub.track` gain their phone forms, and replay mode points at them.
   - The legend reads in the listed order: scrub keys, the pip entry, then the touch-mode sentence.
   - Motion's replay bullet says phones replay in replay mode.
   - The art slots are on one line.
   - The board, bar and strip item in Still open now waits on the strip's build, since PR #4 is in.
   - docs/ASSETS.md: the `scrub.button` row gains its phone form note.
   - Already done by the merge: the scrub bar's bullet sits between the board and the strip, and the stale "arrive with PR #4" art-slot note is gone.
2. **The scrub track's `touch-action` (spec R7).** It is `pinch-zoom` on the track in both forms, never `none`. The Gestures bullet now states the rule for any control that takes a one-finger drag.
   - Why: the spec's item 5 asked for `none` on the phone track. PH18's test forbids `none` in any rule, because pinch zoom of the page must stay (WCAG 1.4.4). `pinch-zoom` already gives a drag the one finger it needs, as the merged desktop track and chunk 2's call tiles show. `none` would only add the loss of a pinch.
   - PH18 now says this in words, as its test already did.
3. **The matchup strip on phones (spec R6).** This was open since 2026-12-05, and is now placed.
   - Its rows always take the rail's wrapped form, at a fixed height.
   - Stacked: it is fit step 1b, after the tracker line and before the why leaves the Last play line. Short: it is the side column's first fit step.
   - Without the board, it gets the board's space after the Last play line, and only if it fits whole.
   - In touch mode with no finger down, it shows "Hold a formation or play to see the matchup." and holds its space. A held tile's matchup shows on the next frame.
   - Why: the why is the engine's own account of the last play and has no other place on a phone screen. The strip is the tallest block above the sheet, about 140 px by my estimate against a 134 px board minimum at 390. In touch mode it has something to show only under a finger.
   - Why not show row 1's matchup at rest: touch mode draws no resting highlight, so it would describe a row nothing points at.
   - Chunk 2 built no strip (it isn't built on any branch). With the strip hidden, every phone layout is exactly chunk 2's.
   - Cost, by my estimate: at 390x660 it never shows beside the board. The phone playtest notes whether Joseph misses it.

### Moved from DESIGN.md on 2026-12-06, word for word

- Status: "The parts of the phone replay mode that build on the play scrubber's text wait on PR #4 (the spec's "Waits on PR #4")."
- Principles, 9: "Nothing loops on a game screen, nothing moves while you read a menu except a replay of the last play that you start yourself, which stops at the whistle, every moment can be skipped and has a still version, and input never waits. One exception to the last: on a phone, ..."
- Layout, Calling screen, board: "Height: what is left down to 12 px above the matchup strip."
- Layout, Calling screen, legend: "In touch mode its key hints hide; the pip entry below stays, because it is a key to a glyph, not a key hint." (It sat before the pip entry; it now follows it.)
- Layout, Phones, Matchup strip: "Where it falls in the stacked fit steps, and what it shows in touch mode with no finger down, are Still open."
- Layout, Phones, Replay mode: "The track, the playhead and the play or pause button take their look from `scrub.track` and `scrub.button`, which arrive with PR #4 (docs/specs/m2-phone-layout.md, "Waits on PR #4")."
- Art slots: "- `calling.board`, `scrub.button`, `scrub.track`" and "- `scrub.prevMarker`, `scrub.stepBack`, `scrub.stepForward`, `scrub.nextMarker` (phone replay mode's glyphs)", as two lines.
- Still open, Phones: "The matchup strip on phones: where it falls in the stacked fit steps (by my estimate, at 390x660 the strip's 98 px and a 19-yard board can't both fit in state 1 without hiding the Last play line), and what it shows in touch mode with no finger down. It must yield before the board does, because the field never leaves. Designer, before chunk 2 builds."
- Still open, Code checks: "The board, the scrub bar and the matchup strip together on the first screen of a call (AC 19 with PR #4 merged)."

Added to, not replaced: the status paragraph, `scrub.button` and `scrub.track` (phone forms, `touch-action`), Motion's replay bullet, Layout, Phones (Gestures).

## 2026-12-06, art-director: phone chunk 2 build rulings

Source: the engineer's headless Chrome measurements of chunk 2 of docs/specs/m2-phone-layout.md (the stacked game screens), passed on by the lead. They showed four failures and seven places where the spec left the engineer to guess. The full rulings, with figures, are in the spec's new section "Chunk 2 build rulings (2026-12-06)". Joseph's bar for this work is that the game must thrive on any phone, 320 px wide included. He has not seen these rulings. Nothing here adds a color, font, radius, shadow, motion token or gradient. Every size used is already on the type scale or the spacing rules.

### What changed and why

1. **HUD, Score bug: phone fit steps 13 to 15.** Step 13 moves the period under the clock. Step 14 sets 6 px cell padding and 8 by 4 px timeout bars. Step 15 sets the score at display 28. The overflow report now runs after step 15, and the worst case includes the widest period word. (Step 15 was dropped later the same day; see "Follow-up the same day" below.)
   - Why: at 320 the bug measured 352 px after step 12, against 304. DESIGN.md's rule says to report the overflow to art-director, and this is the answer.
   - The order runs from no loss, to quiet chrome, to the loudest fact last. Joseph's steps 10 to 12 keep their order; the new ones only append.
2. **Layout, Phones, Situation strip.** Menu is pinned at the right end. The Last play button shows only while the Last play line is hidden. Everything in the strip caps at 125%. The strip gets its own fit order: the side words go, then the side glyph, then the down drops to 22 px.
   - Why: at 320 the Last play button pushed Menu off the screen. The down and distance is a fact and stays as loud as the strip allows. The side glyph says what the board and the breadcrumb already say.
3. **Layout, Phones, Situation strip: the quarter-end line score.** On phones it takes the tracker's line until the next snap. When the line doesn't fit, it heads the Last play sheet instead.
   - Why: the desktop puts it in the situation line, and the phone had no place for it.
4. **Layout, Phones, Call tiles.** Formation, package and off tiles take the play card's two-part form, with a bottom line in `type.small` that turns `chalk` when the tile is held. Pairing is judged on each line separately. A line is as tall as its tallest tile. When a tile sits above the reach line, tiles compact to 44 px with 4 px gaps, short mode's existing step.
   - Why: off reasons and personnel lines sat on the label's line, so each of those tiles took a full line. At 390x660 the Play type tiles then rose above PH11's reach limit (280 px against 297), and the board fell to fit step 4.
5. **Layout, Phones, Call sheet.** When the held tile has no description, the note line stays blank at its fixed height. A held off tile shows its description, not its reason again.
6. **Layout, Phones, Stacked play screen.** The "This play" lines wrap with a hanging indent, take their measured height at the snap, and cap at 125%. They drop to 100% before the field would go under 40 yards. The play bar's padding is stated: 12 px plus the side insets.
   - Why: the lines were clipped after two lines, and DESIGN.md never cuts words.
7. **Layout, Phones, Stacked play screen: the misfire guard.** The guard's window is stated. It runs from the switch until `touch.rowGuardMs` after the sheet starts to fade in.
   - Why: during the return the tiles are not yet visible, and they must not take a press.
8. **Layout, Phones, Overlays: the player card.** Never covering the mark wins over the 240 px minimum. When neither side has 240 px, the card takes the taller side, with the top side measured from under the bug, and its body scrolls between a pinned header and a pinned footer.
   - Why: at 320x480, a mark in the middle of the field leaves about 167 px on each side, so the two rules can't both hold.
9. **Still open.** The bug item now carries the measured width. New items: the strip at 320 (to measure), the restated PH11 (Joseph confirmed it on 2026-12-06), and the 390x660 first screen running at fit step 3 or 4 (P4 decides).

In the spec, PH10, PH11, PH24, PH25 and fit step 5 are amended, and PH11 is restated. PH11 now reads: the bottom 55%, or within 363 px of the bottom, whichever reaches higher. Why: a thumb reaches a distance, not a share of the screen. At 480 px tall, seven choices of 44 px or more plus a note line can't fit in the bottom 55%. From 660 px tall and up, the figures are unchanged. Joseph confirmed this restatement on 2026-12-06: thumb reach is a fixed distance from the bottom, not a share of the screen.

### Moved from DESIGN.md on 2026-12-06, word for word

- HUD, Score bug: "If the bar still overflows after step 9 at 800 px wide with the longest nickname at 125% text, or after step 12 at 320 px wide with the widest codes, two-digit scores and the possession glyph, report the width to art-director rather than add a step."
- Layout, Phones, Call tiles: "Rest: `color.surfaceRaised` fill, label `type.row` `chalk` (11.28 on the sheet, the play card figure). Held: `color.select` fill, the 3 px gold bar, label weight 600. Pressed: `scale(0.98)` for `dur.fast`. Off: no fill, label `chalkSoft`, the reason on the tile, so an off tile differs by fill, color and words. Two to a line (three from 600 px of sheet width) when the tile's one-line label fits half the line at the current text scale, else the full line; always in key order, left to right, top to bottom."
- Layout, Phones, Stacked play screen: "then the "This play" lines (12 px side padding, `type.note` `chalk`, two lines in 42 px, each call led by its side glyph at 14 px), the field, then the play bar. Play bar: on the stage, no surface, two half-width 48 px buttons, "Speed 1x" on the left and "Skip" on the right, as tiles (`color.surfaceRaised` at rest, `color.select` pressed), the bottom inset under them."
- Still open, Phones: "The phone bug at 320 px with the widest `team.<id>.code` pair, two-digit scores and the possession glyph (PH25); my estimate is within about 10 px of 304."

### Follow-up the same day, after the build measured

1. **Step 15 dropped.** The worst cases measured after the build fit at step 14 at 320 (288.8 of 304 px) and at step 13 at 360 and 390, so nothing reaches step 15. It would also break two pinned tests that hold DESIGN.md rules: no fit step shrinks the score, and bar fonts follow `--bar-scale`. A reserve step that contradicts two rules and never runs has no job. DESIGN.md now says "No fit step shrinks the score", and the overflow report runs after step 14. The step's text, which was in DESIGN.md for part of a day, word for word: "15. Phones only: the score at display 700 28 px, tabular, still the largest type in the bug. Last, because the score is the bug's loudest fact."
2. **Phone call tiles in touch mode.** A hidden key hint gives up its space, and the tile keeps its height. Rows, "Touch mode", names the exception.
   - Why: at 320 the empty slot (about 32 px) left about 88 px of text width against a personnel line of about 100, so Formation tiles didn't pair and the sheet scrolled. "Labels keep their alignment" exists so desktop rows don't jump. A phone tile reflows only when the input mode flips, and never under a held finger.

### Wording corrections the same day, from test-writer

These are three places where the phone spec contradicted itself or the approved rules. None changes a rule; each makes the words say what the rule and the build already did.

1. **PH3 and Decision 4: mark size.** They said every phone draws 14 px marks. The unchanged rule is `max(14, 1.4 * s)`, which is 14 wherever `s` is under 10 and 17.04 px at the 673x841 foldable (`s` 12.17). DESIGN.md already states the rule correctly, so it doesn't change.
2. **Decision 10 and DESIGN.md, Layout, Phones, Overlays: the player card.** DESIGN.md said, word for word: "The player card opens from the bottom up to the tapped mark's top less 16 px; if that leaves under 240 px, it opens from under the strip and runs down to 16 px above the mark." Read literally, a card from the bottom up to the mark's top covers the mark. It now says the card's top sits 16 px below the mark's bottom, and that the card from above stops 16 px above the mark's top, as in PH24 and the build.
3. **Decision 5 and DESIGN.md, Call tiles: three columns.** DESIGN.md said "(three from 600 px of sheet width)". It now says 600 px of the sheet's inner width, measured on the sheet after the safe-area insets and its padding, never a viewport width. The build had used a 624 px viewport media query.

Added to, not replaced: the status paragraph, the bug's fit steps (13 and 14, and the rule that no step shrinks the score), the situation strip (Menu pinned, the Last play button, the 125% cap, the strip's fit order, the line score), the call sheet's note line, the misfire guard's window, the player card's fallback, and Still open.

## 2026-12-06, art-director: the franchise screens

Source: docs/specs/m4-franchise-screens.md revision 2, "Proposed DESIGN.md additions" A1 to A10, which Joseph approved with the spec on 2026-12-06 ("go with the recommendations"; docs/DECISIONS.md, "Settled 2026-12-06"). Settled O12 had art-director review the built draft room before slice 3, and I changed some of the proposals at that gate. The review is the gate report for slices 1 and 2 (screenshots at 1280x720 and 1440x900, at 100%, 150% and 200% text). Joseph has not seen the built screens. No color, font size, radius or shadow was added.

### What changed and why

1. Principle 6 gains one sentence: on a dashboard screen the sheet is the table you act on, and reference columns are type on the stage (A1, as proposed).
2. Layout: the menu-mode list names the franchise screens (A10). The window minimum gains a line saying dashboard screens fit 800x536 by their fit steps. Main menu, Rows, lists the five rows with Franchise third (A10).
3. New section "Franchise screens (menu mode)":
   - Dashboard frame (A1). Added at the gate: a chosen table line is the one cursor, and the screen's other choices are legend key hints, never rows under the table. Why: F4, F5c3, F5d and F9 were built with menu rows under their tables, so two gold bars showed at once and the rows pushed choices off screen.
   - Dense table (A2). Added at the gate: column gaps of 16 px, 24 px where a right-aligned number column is followed by text; columns only as wide as their content; a team cell never wraps between swatch and name. Why: "AWR Use", "Rank Depth" and "1 75.0 75.0" ran together, F6's Starters column was 600 px wide, and at 200% the Compare teams swatch wrapped away from its name.
   - Tab strip (A3). Changed at the gate: padding 0 8 px (proposed 0 10 px), one line, never wraps, with the gap going to 0 first. Why: the 13 tabs wrapped at the 584 px board and cost a row of board.
   - Slot strip (A4), as proposed.
   - Draft bug (A6). Added at the gate: it uses the score bug's capped `--bar-scale` and must fit 48 px at 125%. Why: the build set `--bar-scale` from `--text-scale`, and the bug clipped at 150% and 200%.
   - Draft room fit thresholds, as measured at the gate: tracker header 820 px (kept), ticker 720 px (built at 640, which left the board at 7 to 9 rows between 700 and 640 px with the ticker still on).
   - Bracket (A5), trade value meter (A7) and target mark (A8), as proposed, marked not built yet. No shot showed a target.
   - Motion (A9). Added at the gate: the new pick's fade-in at the top of the feed, which the build shows.
4. Motion's "Nothing else animates" sentence and Banned looks' allowed wipes and staggers now name the franchise screens' motion, so the three lists agree.
5. Art slots gain the twelve franchise slots.
6. Still open gains the franchise shots the gate did not see.

To revert: remove the section and the six lines above. The spec's A1 to A10 text is unchanged in docs/specs/m4-franchise-screens.md, and the review is the gate report for slices 1 and 2.

## 2026-12-05, Joseph: "It needs to thrive on it"

After the test site on his phone showed "Make the window larger to play", Joseph said: "This 100% needs to not only accommodate a phone. It needs to thrive on it." On phones, his rule was "It shouldn't matter. It should fit any phone." He plays on an Android phone. The designer wrote docs/specs/m2-phone-layout.md, art-director reviewed it (16 edits, in the spec's "Art-director review"), and on 2026-12-05 Joseph approved the spec, the recommendation on each of its eight open questions, and the delta's rule changes: the down and distance moves to the strip on phones, call tiles get a resting fill, and player labels cap at 125% text on phones. What he approved, by question: install as an app, as part of this milestone's phone gate; hold to preview and tap to call, with "tap twice to call" only as a fallback setting if the playtest shows he doesn't find the hold; no haptics this pass, asked again in the phone playtest; replay mode on desktop windows with no board, as a small follow-up; a phone in the M2 gate (PH33 and one full game he plays on his phone and calls fun); any phone, PH33 on his Android in Chrome first; three-letter team codes designed from the nickname, a schema change he approved; and a lower phone field floor, toward 5.25 px per yard, if Android's large system font needs it and PH4 passes there. I have his approval through the lead, not in his own words. He has seen no phone screenshot; nothing is built.

## 2026-12-05, art-director: phones

Source: the "DESIGN.md delta" in docs/specs/m2-phone-layout.md, items 1 to 16, with my rulings already folded into them. Nothing in this revision adds a color, font, radius, shadow, motion token or gradient.

### What changed and why

1. Layout gains "Layout modes": desktop (800x536 and up, unchanged), stacked and short, picked by the window's size less the safe-area insets, never by the device; and the too-small screen's new copy. Why: a size rule is testable, covers tablets and odd laptop windows, and can't misdetect a device. The short floor is set by scale (5.75 px per yard, a field at least 230 px tall), because the draft's 640x300 gave 5.50.
2. Layout gains "Phones (stacked and short)": one field that never leaves when the board shows, with both of its edges moving at the snap and the return and the scale held; the situation strip's phone form; the Last play line and sheet; the call sheet docked at the bottom with tiles and a fixed-height note line; tap to call and hold to preview; input mode; the stacked play screen and play bar with the misfire guard; short mode's side column; replay mode; overlays as bottom sheets and the player card's placement; targets; dense tables; gestures; viewport and chrome; no haptics.
3. Field, Camera: the 5.75 px per yard phone floor, and at least 40 yards on the stacked play screen and in raised short mode. Marks, Spacing: on phones, labels and tags cap at `min(textScale, 1.25)`, and the named-player rule applies at the set. Why the cap: at 200% a goal-line front can't fit a 307 px field.
4. HUD, Score bug: fit steps 10 to 12, phones only (the down segment leaves for the strip, team names become `team.<id>.code`, smaller timeout bars), in that order so real nicknames survive where they fit. The "never dropped" rule says where the down lives on a phone. New slot `team.<id>.code`, because `abbrev` is the nickname and draws the midfield name.
5. Tokens: `color.surfaceRaised` gains the rest fill of phone call tiles and of the play bar and replay buttons. Principle 6 and Do not name the phone call tiles beside play card tiles. Why: with key hints hidden on touch, nothing else marks where one target ends, and the play card tile is the approved form for a choice drawn as a tile.
6. Principle 9 names its one exception to "input never waits": the misfire guard (`touch.rowGuardMs`). This was not a delta item, but the spec's Decision 9, which Joseph approved, needs it, or the guard would break a principle.
7. Rows gains touch mode; the legend hides its key hints in touch mode and keeps the pip entry.
8. Typography: `type.momentWord` under 480 px of column, floor 36 with a two-line break ("TURNOVER ON DOWNS" can't fit at 320 on one line at 44); `type.faceoffName` floor 22 on phones; field label rows note the phone cap.
9. Main menu: the phone's upright form (the field running up the screen in game framing, the wordmark at 44 on one or two lines); Field's first line says the left-to-right exception is for a wide frame. Pregame: the phone face-off band heights, 16 px padding.
10. Motion, Screen transitions: a pointer to the phone snap and return.
11. Calling screen, Matchup strip: its vertical order with the scrub bar, settled for desktop and phone (board, 8 px, scrub bar, 12 px, strip, 16 px, legend; on phones there is no bar). Why: the bar is the board's transport control and must touch the picture it moves; the strip is about the next call and stays still while the bar comes and goes. No gap figure changes. The reasoning is in the phone spec, "Matchup strip and scrub bar order".
12. Art slots: `scrub.prevMarker`, `scrub.stepBack`, `scrub.stepForward`, `scrub.nextMarker` (replay mode's glyphs), `team.<id>.code`, `app.icon`. docs/ASSETS.md has to-be-made rows for the four glyphs and the icon.
13. Still open gains: the phone screenshot checks (the 5.75 floor, the bug at 320, the moment word and nickname at 320), the Android large-font floor, the matchup strip's place in the phone fit steps and its touch-mode resting content, the pip's meaning on a phone with no legend, the haptics and tap-twice playtest questions, `app.icon`, and the board, scrub bar and strip together at 1280x720 (my estimate puts the state-1 board under 180 px there).

Not done yet: the parts of delta 11 that build on the scrubber's DESIGN.md text (Principle 9's replay exception, `scrub.button` and `scrub.track` and their phone forms, the scrub bar's place in the calling screen and the legend). They wait on PR #4; the list is in the phone spec, "Waits on PR #4".

Items 1 to 11 of "Waits on PR #4" applied on 2026-12-06, when PR #4 merged into this branch (2ba8567); see "2026-12-06, art-director: PR #4 merged, matchup strip on phones, the replay track's touch-action".

### Moved from DESIGN.md on 2026-12-05 (phones), word for word

- Principles, 6: "No surface sits inside another, except play card tiles and key hints."
- Field, first paragraph: "The one exception is the main menu, where the whole field runs left to right"
- Layout: "Window minimum: 800x536. That keeps the floor at 9.44 px per yard, the scale every spacing test is checked at."
- HUD, Score bug: "Score, clock, down and distance and the team names are never dropped, cut or hidden. A cut name ("Outri") is not a real word, and a hidden name leaves the plate's color as the only team cue. If the bar still overflows after step 9 at 800 px wide with the longest nickname at 125% text, report the width to art-director rather than add a step."
- Do not: "and do not put a surface inside a surface (play card tiles and key hints are the only exceptions)."

Added to, not replaced: Principle 9, `color.surfaceRaised`, `type.momentWord`, `type.faceoffName`, `mark.label` and tags, Field, Camera, Marks, Spacing, Layout, Calling screen (the matchup strip order, the legend), the score bug's fit steps and down segment, Rows, Main menu, the window-too-small line, Pregame, Screen transitions, Art slots, Still open.

## 2026-12-05, art-director: the scrub bar

From docs/specs/m2-play-scrubber.md (designer, draft), after Joseph asked for "a timeline at the bottom after each play that you can scrub back and fourth through": Layout, Calling screen, gains the scrub bar under the board (drawing, bullet and legend keys "R Replay" and ", . Step"), Motion gains the replay, the slot list gains `scrub.button` and `scrub.track`, and Principle 9's "nothing moves while you read a menu" gains its one exception, a replay you start yourself that stops at the whistle; three look rules differ from the spec draft (playhead a bar, not a disc; readout in `chalk`; no tween on the playhead), and Joseph has not seen the bar.

## 2026-12-05, Joseph: "color code the names and references if they have team relationships"

His words: "color code the names and references if they have team relationships", about the Last play card on the calling screen. The example headline, all plain chalk text at the time: "Standout: #5 M. Ashgrove to #48 A. Sedgewick for 22. Touchdown." He chose the team chip: each player and team reference on a flat block in that team's fill, text in the slot's outline color, with the tier's inset ring, like the score bug's name plates. Not taken: colored text, because dark-tier fills fail contrast as text on the dark stage and DESIGN.md puts team color only in flat solid blocks; and side glyphs beside each name. The rule is DESIGN.md Report text, `text.teamChip`. He has not seen a built chip.

## 2026-12-05, Joseph: the star pip

Earlier, Joseph had said the X's and O's feel generic, with no connection to the players. From the options the designer put to him he picked two: a pip on elite players' marks, and matchup callouts under the calling screen's board (docs/specs/m2-star-pip-and-matchups.md). On 2026-12-05 he was shown docs/screens/2026-12-05-elite-pip-mockup.png: the board with star pips and with diamond pips side by side, the matchup strip, and a 6x zoom of both glyphs at 10 and 12 px. The lead first relayed that he approved the diamond, then, the same day, that he wants the star. His decision is the star. I have his choice through the lead, not in his own words.

## 2026-12-05, art-director: the elite pip and the matchup strip

Source: docs/specs/m2-star-pip-and-matchups.md (designer, revision 1), its 14 "DESIGN.md changes needed", and my review of them, which changed several and added three.

### What I recommended and what Joseph chose

I recommended the diamond. At the 10 px minimum, the star's points sit 4.25 px from its center and are about 2.5 px wide at the base. The 1.5 px dark edge reaches 0.75 px inside the outline, so it eats the white out of every point, and round joins blunt the tips. I expected what's left to read as a white core in a lumpy dark ring, which is the main menu's no-team offense disc (`color.line` over `color.outlineDark`, principle 2) and the "small dot" the spec rejects because a disc means offense (principle 5). A diamond keeps four sharp corners at any size from 8 px and shares no shape with the disc, X, arrowhead, defense dot, ball or flag marker. Joseph chose the star after seeing both. DESIGN.md now specifies the star with round joins, so its points stay inside the stated footprint (a miter at a 36-degree tip would reach about 2.4 px past it). Still open gains the check that decides it: AC 28 screenshots must show the 10 px star reads as a star, not a ringed white dot, and if it doesn't it goes back to Joseph (a bigger pip or the diamond).

### What changed and why

1. Marks gains the elite pip (`mark.elitePip`): a white five-point star with a dark edge, centered on the mark's right edge, on marks bound to real players who are elite by the engine's standout rule, when standouts are on. Why: it ties a mark to a player by a rule the engine uses, and every standout the player sees comes from a pipped player. Right, because the label is under an O and over an X.
2. Marks, Spacing: a second minimum, `markPx + pipPx / 2 + 4`, when the left mark of a pair carries a pip. Why: a later mark covers the pip, so the pip has to clear its neighbor. It equals today's spacing at the 14 px floor and widens a pipped pair at larger scales; lines with no pip don't move. The spec proposed rewriting the bullet as a sum of half-footprints; I kept the pinned rule, because that rewrite would also have loosened pairs whose labels differ in width.
3. Marks, Spacing, stacked players: a label moved right of a pipped mark starts 2 px right of the pip.
4. Marks, Side glyph: "no pip". Why: a side glyph names a team and a side, not a player.
5. Field, paint order: marks are drawn each with its carrier ring and elite pip.
6. Tokens, Color: field: `color.line` and `color.outlineDark` gain the pip's fill and edge.
7. Contrast checks, Field: the pip's pairs. Every one is a pair already listed. The spec said the simulations change nothing; that was wrong, because the team fills under the pip shift. The lowest are 4.28 against team fills (red, deuteranopia) and 3.66 for the white fill on a red end zone (deuteranopia). All pass 3:1. Added the dark edge against a white ring and under the carrier glow.
8. Contrast checks, Dark surfaces: the matchup meter, by the drive tracker's figures.
9. Layout, Calling screen: the board ends 12 px above the new matchup strip (`hud.matchups`) instead of 16 px above the legend, and it draws your elites' pips, never one on the huddle. The strip is words on the stage, no surface, fixed height, and nothing in it animates. Why the stage: principle 6, text that can sit on the stage is not boxed.
10. Layout, Calling screen: the matchup meter (`hud.matchupMeter`). Three changes from the spec:
    - Offense always on the left and defense on the right, the drive tracker's frame, instead of "you always on the left". On defense the two team-colored bars on one screen would otherwise run opposite ways.
    - The fill is square at the center and rounded only at its outer end, and each third is at least 16 px. A short pill-shaped third in team color, next to a disc glyph, would read as a mark.
    - The center tick is the tracker's midfield tick (1 px `chalkSoft`, 16 px), because `hairlineStrong` over `color.track` barely shows.
11. Layout, Calling screen, legend: ends with the pip and "Elite: can make standout plays (a rating of 90 or more)". The spec's "a key rating" sat among keyboard key hints, where "key" reads as a keyboard key.
12. Layout, Play screen, rail: a new block between "This play" and the key hints, "On the field", with up to two matchup rows from the real calls, always wrapped. Why wrapped: at the 300 px minimum rail, three columns leave the meter about 30 px. The key block ends with the pip key when a pip is on the field.
13. Play cards and the player card: the header pip, an "Elite" section and the pip on the qualifying rating row. The spec also led each Elite line with a pip; I dropped that one, because three pips for one fact on one card breaks principle 8.
14. Art slots: `mark.elitePip`, `hud.matchups`, `hud.matchupMeter`. docs/ASSETS.md has planned rows for all three.
15. Do: mark a player as special only by a rule the engine uses, never by the overall.
16. Still open: the AC 28 screenshots (the star at 10 px, and the ball still the first small thing the eye finds on a deep pass at 1x with 3 or more pips), the pip count per unit (A3, AC 25), and the board's height at 1024x600 with the strip (AC 19).

Not changed: the calling and play screen diagrams in Layout, which are sketches and don't show the strip; every token value; no new color, shadow, glow or motion.

## Moved from DESIGN.md on 2026-12-05, word for word

- Tokens, Color: field, `color.line` use: "All white paint, the ball outline, the white ring of dark-tier marks, text on tags"
- Tokens, Color: field, `color.outlineDark` use, first sentence: "The dark ring of light-tier marks, the casing of both lines, the flag marker and first-down chip outlines."
- Field, paint order: "... pre-snap art, trail, paths, marks, ball, labels and tags, chips and banners."
- Marks, Side glyph: "a mark drawn off the field, exactly as on it (fill, ring, no shadow, no label), in a team's colors."
- Layout, Calling screen, board: "Height: what is left down to 16 px above the legend."
- Layout, Calling screen, What it draws, ending: "marks with labels."
- Layout, Play screen, rail, item 2: "Bottom: Space Skip, S Speed (value), M Player card, as key hints with `type.small` labels. Job: the controls that work right now." (now item 3, with the pip key sentence added)

Added to, not replaced: Marks (the pip bullet), Marks, Spacing (both bullets), Contrast checks (Field and Dark surfaces), Layout, Calling screen (the strip, the meter, the legend), Play cards and the player card, Art slots, Do, Still open.

## 2026-11-29, Joseph: "the plain black landing screen is really poor"

His words, as the designer recorded them: "the plain black landing screen is really poor. take inspiration from other games and create something nice". He was shown three mockups and picked direction C, "From the Booth" (docs/screens/2026-11-28-menu-direction-c.jpg; the screen before it, docs/screens/2026-11-28-menu-before.jpg). That pick is the approval for the amendment below. He has seen the mockup, not the spec's details or a built screen. Two questions are with him and still open in docs/specs/m2-main-menu-booth.md: Open 1 (on a first visit, the neutral field or the matchup Quick play will start) and Open 2 (what to drop if the save peek is slow). The rules below are written for the neutral default. His playtest of the built screen is MB22 in the spec.

## 2026-11-29, art-director: the From the Booth main menu

Source: docs/specs/m2-main-menu-booth.md (designer), revision 2 after my review.

### What changed and why

1. `menu.splashArt` is now the game's own field turned a quarter, running left to right across the full frame under the menu, sized to the window's height, hidden under 640 px wide. It replaces the chalk diagram on the bare stage in a 0.68 box. Why: Joseph's pick of C. The old art was small and floated with nothing to anchor it, and the field is the one lit thing in the game (The idea), so the first screen now shows it.
2. The main menu frame is a band (brand left, rows right, 48 px apart) over the field, 32 px apart. The wordmark size comes from one band rule instead of "under 720 px". The `type.wordmark` row in Typography follows. Why: the full field is 2.21 to 1 and can't sit in a side column, and the rows must stay at the top, where the decision is.
3. With a save, the end zones, midfield name, marks and paths are in the saved game's two teams (`matchupInk`, away left, home right). Without one, the field is neutral: `color.turf` end zones with no name, marks and paths in `color.line` over `color.outlineDark`. Principle 2 gains that case. Why: the matchup is a fact of the save; with no save there is no matchup, and inventing one would put fictional facts on the first screen.
4. The dotted player trails are gone. At the snap the set's designed paths fade and then draw on behind their marks by progress, as in a game, with nothing drawn off a designed path; only the ball's flight is dotted. Why: DESIGN.md keeps the dotted line for the ball. The designer proposed each mark's raw track in path style; I did not take it (Open 4 below).
5. The Continue note is built, from the save's seeds and answer log, and is `chalk` at rest as well as selected. Why: it was a rule waiting on the save; the worker can read it with no schema change. `chalk` because the note states facts (Typography, Help voice; Do not: `chalkSoft` is never a fact).
6. The Field section's first line gains the menu exception, attack direction included, and End zones gains the turned orientation (along the end zone, baseline toward the goal line). The idea no longer lists the main menu among the chalk diagrams. Contrast checks, Field, gains a main menu line.
7. Not changed: "Do not add... background art behind menus" (the field sits under the menu, not behind it); Principle 9 (the main menu was already named as the one loop, off any game screen); the four-row cap; every row's label, key, reason and highlight rule; no gradient anywhere.

### Figures

I checked the spec's figures by hand from the token hexes with the WCAG formula in Colorblind simulation: `color.line` on the stage 18.02; `color.sideline` on the stage 1.78; `color.line` on the red end zone 4.22 typical and 3.66 under deuteranopia; on the orange end zone 4.31, 5.24, 3.86 and 4.34. All match to two decimals. One pair was wrong: the boundary band does not touch the stage, because it is drawn inside the sideline margin. The field's edge figure is the band against the margin, 10.10 (9.73 or better in every simulation), carried from white paint on the dark stripe. The margin against the stage is 1.78, decorative.

### Open 4, on paper

The screenshot review (spec MB21) still decides each one.

1. 640 px minimum field width: approved. Every fixed floor (24 px numbers, 28 px end zone names, 14 px marks) still fits inside the field at 5.25 px per yard.
2. The live play's lines: neither the 22 raw tracks nor the bare fallback as first choice. The designed paths draw on by progress, the game's own rule, so the picture uses only lines the game already draws and the pursuit knot at the tackle never forms. The spec's fallback (set paths only, then the ball's flight) stays the fallback.
3. 400 px rows column and 32 px field gap: approved. The Continue mini bug will often wrap at 400 px, which the note's wrapping rule allows.
4. Neutral empty end zones: approved. Flat `color.turf` with no name is the field's own "no team known" state and invents no matchup.

## Moved from DESIGN.md on 2026-11-29, word for word

The idea: "Off the grass the same diagram is drawn in chalk white on the dark: on the main menu, on the play cards, beside each team's call."

Typography, `type.wordmark` row, use: "The wordmark in narrow menu frames (under 720 px) and at 150% text or more; letter-spacing 0.01em"

Main menu (menu mode), the lines replaced:

- `menu.frame`: the full window on flat `color.bg`. Content frame centered, width `min(1040px, 100vw - 64px)`, padding 32 px.
- `menu.wordmark`: `type.hero` `chalk`, on two lines, "CLIPBOARD" over "FOOTBALL", left aligned; `type.wordmark` (may wrap) when the frame is under 720 px wide or the text scale is 150% or more. Live text.
- Tagline: `type.body`, `chalkSoft`.
- Rows: as in Rows, straight on the stage.
- Continue row: when the save already records the score, teams and clock (no schema change; if it does not, the note stays as built), its note reads like a mini bug: two 12 px team swatches with the nicknames and scores, then the period and clock, "Cranes 7, Outriders 10, 2nd 14:53", in `type.note`.
- `menu.splashArt`: the diagram in chalk on the stage, with no card, border or shadow around it. Only the marks, playing out a newly generated play each loop with dotted `color.line` trails behind them and the ball; a still finished frame under reduced motion (docs/specs/m2-main-menu.md, Splash composition). Marks and paths for both sides in `color.line` with an `outlineDark` ring, no team implied. No turf, no end zone, no first-down line, no labels, no zones, no text. Ratio 0.68. Hidden when its column is under 360 px, at text size 150% or more, or without Canvas 2D. This is the one loop in the app, and it is not on a game screen.
- Entrance (`menu.enter`): on the first show after the app loads only, the wordmark fades in and rises 12 px over 400 ms `ease.out`; the accent bar grows from 0 to 64 px wide over `dur.base`, starting at 200 ms; the rows enter as in Rows, "Menu change", starting at 240 ms. Keys work from the first frame. Reduced motion: all of it shows at once.
- Other menu screens (Settings, Controls, rosters, error screens): title in `type.screenTitle`, `chalk`, then 16 px of space, no accent bar. Each group of content in one sheet (`color.surface`, 1 px `hairline`, `radius.lg`, padding 20 px 24 px).

Added to, not replaced: Principle 2, the Field section's first paragraph, Field End zones, and Contrast checks, Field (the new lines are in DESIGN.md).

Superseded in the 2026-11-15 main menu entry below: items 3 and 5, marked there.

## 2026-11-27, Joseph: "improve the aesthetics. remove gradients"

That was the request, word for word. Then he decided:

1. Build the whole Under the Lights revision, all six Build delta chunks.
2. Remove every gradient, including the three the 2026-11-20 draft kept (`gradient.stage`, `gradient.turfLight`, `gradient.trail`). Nothing in the app may be a CSS gradient or a canvas gradient.
3. Yes to all four Needs Joseph items: the deeper turf greens (#16461D and #1A5422), the near-black stage (#0A0D14), the white line of scrimmage, and the calmer gold selection (a fill, a gold bar and a gold key hint, no tint, ring or glow).

This reverses part of an earlier call. The project's auto-memory recorded on 2026-11-15 that he liked "soft gradients", and the Broadcast revision retired the 2026-11-12 ban ("Gradients banned everywhere, including subtle ones"). Today's request supersedes the soft-gradient note. The ban is back, and stronger: it covers canvas as well as CSS, and one-hue gradients as well as cross-hue ones. His other standing wishes still hold: modern and sleek, broadcast polish, the deep turf and team colors on the grass.

The Prime Time fallbacks kept below ("Prime Time's field tokens and figures", and the "If no" branch of each Needs Joseph item) are no longer needed. They stay here as history.

## 2026-11-27, art-director: the all-flat amendment

### What changed and why

1. The stage is one flat `color.bg` (#0A0D14) on every screen, both modes. `gradient.stage`, `color.bgTop` and `color.bgBottom` are gone, and `menu.frame` and the window-too-small screen sit on `color.bg`. Why: his request. Depth now comes only from the surface steps (stage, sheet, overlay, well), the shadows in Elevation and the carrier glow. The sheet against the stage is 1.29, up from 1.22 at the old stage's lightest pixel, so the sheet reads better, not worse.
2. The field shade is gone: `gradient.turfLight`, `color.turfShade` and the `field.light` slot. The two mowing stripes carry the grass on their own. Why: his request. It costs no contrast. The shade only ever darkened the grass, so every light figure on the field was already taken on the bare light stripe (#1A5422), and that is still the worst pixel.
3. The carrier trail is a flat fill of `color.trail` (rgba(245, 247, 242, 0.45)) with the same taper, from `markPx * 0.45` at the carrier to 0 at the tail. No alpha ramp, and `gradient.trail` is gone. Why: his request. The taper still says which end is the head.
4. The Gradients token section became a short No gradients rule, repeated in Do not and Banned looks, with an acceptance test in Build delta that scans `packages/app/src` for any CSS gradient function or canvas gradient call. The lines "A gradient stays inside one hue" and "the worst pixel of any gradient" are gone with it.
5. Needs Joseph became "Approved by Joseph, 2026-11-27". The waits in Build delta chunks 1, 3 and 4 are gone, and chunks 1, 3, 4 and 6 now list the gradients each one removes from the build.
6. Status: no longer DRAFT. The "stays DRAFT until then" clause on the screenshot review is gone; the review itself is still open.

### Figures

I reran the stage figures with a script (full WCAG formula, unrounded sRGB blends) instead of by hand. The same script reproduced every 2026-11-20 hand figure it replaced to two decimals, so the method matches. On the flat stage: `chalk` 17.35 and `chalkSoft` 9.09 (were 16.43 and 8.61 at the lightest pixel), the sheet against the stage 1.29 (was 1.22), a selected row on the stage 13.66 with its gold bar at 10.10 (were 12.56 and 9.28), the black team block's inset ring against the stage 6.89 (was 6.52), the Under 2:00 tag 9.25 (was 8.52), the tracker against the stage 1.35, decorative (was 1.40), the gold marker and the ball's outline against the track 9.48 and 13.31 (were 8.69 and 12.20). The field figures do not move. The script reproduced the white paint, hash, gold core, azure fill and tag figures exactly. I did not rerun the colorblind table; the change does not touch it.

Later on 2026-11-27, test-writer code-checked the colorblind table with the full Machado method and found the hand tritanopia row wrong: lowest light-tier fill 3.52 became 3.70, the gold core 5.91 / 7.14 became 5.54 / 6.69, and lowest fill vs ring 5.17 (purple) became 4.43 (cobalt), because the clamp lowers gold's and cobalt's red channel; PASS still holds.

## Moved from DESIGN.md on 2026-11-27, word for word

### The Under the Lights draft status line

Status: DRAFT. Revision "Under the Lights" (art-director, 2026-11-20), written from Joseph's 2026-11-20 request, "take another run at the design language. improve it", and from eight screenshots of the running build (docs/screens/2026-11-20-*). The build today is the previous revision, "Prime Time". Build delta, near the end, lists what the build must change to match this file. Four changes touch things Joseph approved by name and wait on him (Needs Joseph).

### The three gradient rules (Tokens, Gradients)

| Token | Value |
|---|---|
| `gradient.stage` | `radial-gradient(120% 90% at 50% 0%, #10141E 0%, #0A0D14 55%, #07090E 100%)` on the full window, every screen, both modes |
| `gradient.turfLight` (canvas) | The field shade. Radial, centered on the field column's center and the view's vertical center, inner radius 0, outer radius `0.5 * hypot(columnWidth, viewHeight)` (the corner of the view). Stops 0: rgba(0, 0, 0, 0), 0.4: rgba(0, 0, 0, 0), 1: `color.turfShade`. Painted over the turf, the stripes and the margin, under the end zones and all paint |
| `gradient.trail` (canvas) | Linear along the trail, `color.trail` at the carrier to rgba(245, 247, 242, 0) at the tail |

No other gradient. Team color is never under one.

### Other lines replaced by the all-flat amendment

How depth works:

| Stage light (`gradient.stage`) | Behind everything | Keeps the dark from being a dead flat fill. Faint enough that a sheet still reads against its lightest pixel |
| Field shade (`gradient.turfLight`) | Grass | Pools the light in the middle of the view, where the play is |

Limits: no backdrop blur, no sheen, no shadow on anything that sits on the stage, no glow but the carrier's. A gradient stays inside one hue. Every contrast figure in this file is taken at the worst pixel of any gradient or translucency under it.

Tokens:

| | `color.bgTop` | #10141E | Lightest stop of the stage light |
| | `color.bgBottom` | #07090E | Darkest stop of the stage light |
| `color.turfShade` | rgba(0, 0, 0, 0.30) | Outer stop of the field shade |
| `color.trail` | rgba(245, 247, 242, 0.45) | Head stop of the carrier trail; the tail stop is the same at 0 |

Field:

- Shade (`field.light`): `gradient.turfLight` over the margin and stripes, under the end zones and all paint. Fixed to the view, not the field, so it does not pan. Job: the middle of the view is the brightest grass, so the eye sits where the play is. It only ever darkens.

Marks, the end of the carrier trail rule: "Width from `markPx * 0.45` at the mark to 0 at the tail, filled with `gradient.trail`."

Banned looks: "Gradients across hues (rainbow, neon, duotone), gradients on team color, and any glow other than `glow.carrier`."

Do not: "Do not put a gradient, sheen or tint on team color."

Contrast checks, stage figures: "Stage: `chalk` 16.43 and `chalkSoft` 8.61 at the lightest stage pixel (#10141E); 17.35 and 9.09 on #0A0D14." and "The sheet against the stage is 1.22 at the lightest stage pixel and 1.32 at the darkest; its 1 px `hairline` edge does the rest."

### Needs Joseph (answered yes on 2026-11-27)

Four changes touch things he approved by name. My recommendation on each is yes. Nothing in chunks 1 to 6 outside these four waits on him.

1. The turf greens. He chose "deep green turf with alternating mowing stripes" on 2026-11-14 and has looked at #2F7237 since. This file moves to #16461D and #1A5422: the same hue, deeper, with stripes at 1.21 instead of 1.07. Why: the build's green is mid, not deep, its stripes can't be seen, and deep turf is what lets white paint reach 8 to 1 and team colors glow. If no: the greens stay, with Prime Time's ring rules and center light (kept in docs/DESIGN_HISTORY.md), and stronger stripes on the old greens would need new figures from me. Everything else in this file still ships.
2. The stage. He chose a "navy scoreboard-style top bar" and "dark navy menu panels" on 2026-11-14. This file moves the stage from #0A1428 to #0A0D14: still navy by hue, much darker and less blue. Why: a sheet can only read against a near-black stage, and a blue stage argues with the blue teams. If no: the stage keeps today's values and I recompute the sheet and overlay colors and their figures against it.
3. The line of scrimmage is white, not blue. Prime Time added the blue line as a broadcast convention fans know. Why change it: two of the eight team color slots are blue, and on pass-cards.jpg the azure offense sits on the blue line and merges with it. With a white line, hue on the field belongs to the two teams only. The yellow line to gain stays. If no: I pick a lighter blue that reaches 3 to 1 on the deep turf and accept the clash with blue teams; that figure is not computed yet.
4. The highlighted row. He chose "a gold highlighted row" on 2026-11-14. This file keeps gold as the cursor color but spends less of it: a lighter row with a gold bar and a gold key hint, no gold tint, ring or glow. Why: in the build the gold ring and the gold focus outline stack into a thick double outline that reads as a debug ring.

## 2026-11-20, Joseph: "take another run at the design language. improve it"

That was the whole request. It is the fourth round. The earlier three, in his words: "too plain" (2026-11-14), "it almost seem like an 8bit game at this point. the UI should be modern and sleek" (2026-11-15), "the aesthetic is better but it needs to be better. it still feels rusty. it needs to leverage modern trends, animations, and also appeal to nfl and football fans" (2026-11-15). Standing wishes that still hold: modern and sleek, not retro or 8-bit; broadcast polish over flat minimalism; approachable, near-sim detail; the portrait field; Stadium grass; marks in team colors with shape as the side cue.

## 2026-11-20, art-director: the Under the Lights revision

### What I looked at

Eight screenshots of the running Prime Time build at 1440x900, in docs/screens/: 2026-11-20-menu.jpg, 2026-11-20-kickoff-call.jpg and its native crop 2026-11-20-kickoff-call-native-crop.png, 2026-11-20-calling.jpg, 2026-11-20-formation-cards.jpg, 2026-11-20-pass-cards.jpg, 2026-11-20-kickoff-play.jpg, 2026-11-20-play.jpg. Also packages/app/src/ui/tokens.ts, packages/app/src/styles.css, packages/app/src/ui/cards.ts, the paint order in packages/app/src/ui/field.ts, the board rules in packages/app/src/ui/layout.ts and docs/specs/m2-calling-screen-pass.md.

### My read, against the lead's nine points

The lead sent a nine-point read (A to I) and asked me to test it. Point by point:

- A, three materials that don't share a world (navy glass, a flat mid-green slab, cream paper tiles): confirmed. On formation-cards.jpg and pass-cards.jpg the cream tiles are the brightest area on the screen and the eye lands on them before the situation or the selected item. One addition: there is a fourth material, the solid team color block (bug plates, end zones), and that one does belong. It is the only one that looked finished.
- B, everything is the same glass card and the calling screen stacks five at one weight: confirmed, with a cause the read did not name. Two dark surfaces cannot be far apart in contrast: with the WCAG formula, a near-black stage and a dark sheet top out around 1.3 to 1. So hierarchy on a dark screen cannot come from surface tone. It has to come from having fewer surfaces. I also counted repeats: on calling.jpg the down and distance is printed three times (bug, plate, down tag on the board) and the field position is shown four times (bug, plate, tracker, board), each in its own box.
- C, the field is the star and looks the cheapest thing on screen: confirmed, and it is worse than the read says. The yard numbers are a fixed 26 px, so on the 936 px play field they are about one yard tall and look like labels, not paint. Yard lines at 0.8 alpha read gray. The boundary is a 3 px line. One correction: the invisible stripes (1.07) and the invisible light (5%) are not build faults. They are this file's own Prime Time values, held down to protect a dark ring that sat at 3.21 to 1.
- D, selection is overbuilt and reads as a debug focus ring: confirmed. The exact cause: the selected row draws `shadow.select` (an inset gold ring and a glow) and the same row also holds keyboard focus, so it draws the 2 px gold outline at 2 px offset as well. Two concentric gold rings. Play cards do the same with an outline and a lift.
- E, a third of the play screen is dead at 1440: confirmed as a measurement (a 936 px field, then a 340 px rail holding two small cards with about 500 px of nothing between them). I disagree on what can be done about it inside this brief. Filling the space means adding content, which is out of scope. What I can fix is that boxes frame the emptiness: two floating cards imply a grid with holes in it. Words set straight on the dark, beside a lit field, read as a caption beside a picture.
- F, type is two-speed, with about 27 tokens and the result line at 20 px: confirmed. One exception I kept: the bug's sizes (22, 44, 24, 16, 26, 12) are fitted to its 48 px height at 125% text, and I left them alone.
- G, color roles are loose: I agree on the symptoms and disagree on one cause. Gold and signal sharing a hex is not the problem. The amount of gold spent on selection is: a tint, a ring, a glow, a bar, a key hint and a focus ring. I kept one hex and cut the cursor down to a bar and a key hint. On the blue line of scrimmage I go further than the read. The clash with blue teams is not a matter of shade. Two of the eight color slots are in the blue family, so any blue line will sit under blue marks in a lot of games. A hue that a team can wear cannot also be a field graphic.
- H, the look is the default dark navy dashboard and nothing says this game: confirmed. The game's own asset is the coach's diagram, and the build already proves it works: the best-looking thing in all eight screenshots is the main menu's art, chalk-white X's and O's running a play on the dark.
- I, the document is hard to use: confirmed. I also found a broken table row in Gradients (two rows on one line), a "Step A, Step B" framing for a board that is built, and a Calling screen drawing that does not match the build (the build follows m2-calling-screen-pass.md U1, with Last play above the board in the left column).

Two things the read missed: the repeats in B, and the fixed-size yard numbers in C.

### The lead's "one world" direction

The lead asked me to weigh one direction: the field language becomes the brand, with deeper turf, bright paint, play cards drawn as small pieces of that field, and chrome that recedes. I took most of it and changed two parts.

- Deeper, striped turf with crisp paint: taken.
- Chrome that recedes, two or three surface roles, a more neutral stage: taken, as a midnight navy and three roles (stage, sheet, overlay).
- Play cards as small pieces of the field: not taken. Five green tiles beside a green board puts six fields on one screen, and the small ones fight the big one for the eye. The cards are chalk diagrams on the dark instead. That is the look the main menu already has, and it gives a rule a new artist can hold in one line: the diagram is in team color on the grass and in chalk off it.
- "Light fills may not need a dark ring on dark turf at all": half right. On deep turf a light-tier fill carries itself against the grass (3.29 to 1 at worst), so the dark ring is no longer what gets the mark to 3 to 1 there. The ring stays anyway, because in an end zone it is still the carrier (3.37 or better) and over white paint it is the edge.

### What changed and why

1. The idea. A night game seen from the coach's booth: the window is the dark, the field is the one lit thing in it, and the coach's diagram is the game's handwriting everywhere. Why: Joseph has now said "better" four times without naming a part, which tells me the parts are not the problem. The build had no single picture holding it together.
2. Turf: #2F7237 and #327739 became #16461D and #1A5422, the same hue, deeper, with the mowing stripes at 1.21 to 1 instead of 1.07. Why: his words on 2026-11-14 were "deep green turf with alternating mowing stripes", and the build was mid green with stripes nobody could see. This needs his yes (DESIGN.md, Needs Joseph 1).
3. The contrast system on the grass was rebuilt. Prime Time needed mid-green turf so a dark ring could reach 3 to 1 against it. On deep turf every mark has a light part that carries it: the white ring for dark-tier fills (8.34 or better), the fill itself for light-tier fills (3.29 or better in every simulation). From that came one rule for everything on the field: light is information, dark is ground. Anything that only tints the grass (stripes, the shade, the midfield name, coverage zones) is darker than the grass, so it can never eat the contrast of a mark.
4. The field's light flipped. The white center light is gone. A shade now darkens the grass toward the edges of the view. Why: adding white in the middle raised the worst pixel for every light mark, and darkening the edges costs nothing now that no dark ring has to read against the grass.
5. Paint got bolder: yard lines at full white and 2 px on the play field, a white boundary band 0.4 yards wide, yard numbers 2 yards tall that scale with the field. Why: on a real field the paint is the brightest thing after the players, and the build's paint was thin and gray.
6. The midfield name is mown in (darker than the grass) instead of a pale gray fill. Why: at 0.18 white it was a smudge, and it could not go brighter without failing marks that cross it.
7. The line of scrimmage is white, not blue. Why: point G. On the field, hue now belongs to the two teams, white belongs to paint and the line of scrimmage, and gold belongs to the line to gain and flags. This removes a broadcast convention Prime Time added for fans five days ago, so it needs Joseph's yes (Needs Joseph 3).
8. Surfaces: glass, sheen, backdrop blur and the shadows on cards are gone. Three roles are left: the stage, one sheet per screen, and overlays. The situation, the last play, the legend and the play rail are words on the stage with no box. The top bar has no fill. Why: point B.
9. The stage went from saturated navy to a midnight navy (#0A1428 to #0A0D14). Why: a sheet needs a near-black stage to read at all, and a blue stage argues with blue teams. He chose "navy" on 2026-11-14, so this needs his yes (Needs Joseph 2).
10. Cream paper is retired. Play cards and the player card are chalk on the dark. Why: point A.
11. Selection is one thing: a lighter fill, a 3 px gold bar and a gold key hint. No tint, ring, glow or focus outline. Why: point D. He chose "a gold highlighted row" on 2026-11-14 and the gold is now smaller, so this is on the Needs Joseph list too (4).
12. Team color is always flat and solid. `gradient.teamBlock` and `gradient.teamTint` are gone. Why: a flat block is what a broadcast uses, and the text on it now has the plain "fill vs outline" figure (5.06 or better) instead of a worst pixel under a sheen (4.74).
13. Type: ten sizes off the field instead of about twenty, in three voices (display caps for the facts of the game, Inter at 17 and 24 for sentences, Inter at 13 and 15 for help). The result line went from 20 to 24 px. Small text went from 12 to 13 px outside the bug.
14. The drive tracker is a track with team-color end caps, not a small green field. Why: green now appears only where there is grass, so the board is the only field on the calling screen.
15. A small side glyph (your disc or your X, in your colors) leads the situation line and each team's call in the calls line. Why: point H. It is the diagram's language doing a job off the field: shape says the side, color says the team.
16. On the board, the focused play's routes are drawn at full strength, not 40%. Why: they are the thing the player is choosing, and at 40% on pass-cards.jpg they wash out.
17. The document: DESIGN.md is current rules only. The superseded lists and the decisions log are below.

### Considered and not taken

- Green mini-field play cards (the lead's suggestion). See above.
- A lighter blue line of scrimmage. Any blue that reaches 3 to 1 on deep turf lands next to the azure team's fill, which makes the clash worse.
- Two hexes for gold and signal, or a white cursor with gold kept for the field. Cleaner on paper, but Joseph chose a gold highlighted row, and a bar plus a key hint is little enough gold that the two roles stop fighting.
- Keeping today's greens and only strengthening the stripes. It is the fallback if Joseph says no to the deep turf. It keeps the field in the daytime and keeps the dark-ring floor that caused the weak stripes.
- A stronger white light on the field. It raises the worst pixel for light-tier marks.
- A brighter white midfield name. Between about 0.18 and 0.22 white on deep turf, light-tier marks over it are carried by neither their fill nor their ring.
- Keeping glass for overlays over the field. Opaque overlays are simpler, cost no blur, and have exact contrast figures.
- A third font or an italic. No case strong enough to open a font intake.
- More in the play rail (the situation, the result after the whistle). It adds content, so it is a proposal for the designer and Joseph, not a rule.
- Moving Last play to the right column so the board runs the full height (Prime Time's Step B as first drawn). docs/specs/m2-calling-screen-pass.md already rejected that for height at 1280x720, with Joseph's approval.
- Showing 40 yards instead of 50 on wide windows to widen the field. It is a camera change that touches motion and pacing. Proposal only.
- A landscape field, a play clock, sound. Fixed constraints.

### Figures

Every contrast and colorblind figure that depends on the stage, the surfaces or the turf was recomputed by hand on 2026-11-20 with the method in DESIGN.md, Colorblind simulation. I had no way to run code in this session, so none of them has been checked by a test yet. DESIGN.md, Still open, lists the tight ones.

## Moved from DESIGN.md on 2026-11-20, word for word

Headings are one level deeper than they were. Nothing else was edited.

### The Prime Time status paragraph

Status: DRAFT. Revision "Prime Time" (art-director, 2026-11-15, from Joseph's 2026-11-15 feedback on the Broadcast build, see Decisions). It builds on "Broadcast": the stage, glass, elevation, rows, marks, Inter and Barlow Condensed all stay. What it adds: a TV-style score bug, a situation plate with a drive tracker on the calling screen, broadcast field paint (blue line of scrimmage, midfield and end zone wordmarks), routes without the candy cane, a ball-carrier trail, named motion "moments", screen transitions, and a hero treatment for the main menu and pregame. One part needs Joseph before it is built: the pre-snap board on the calling screen (Layout, Calling screen), because it brings the field back to a screen he chose to keep field-free on 2026-11-15. Still approved from 2026-11-12: the portrait field. The whole direction stays a draft until Joseph has looked at a rendered screenshot of it (normal, grayscale and the three colorblind simulations, see Still open).

### Superseded by Prime Time

Superseded by Prime Time (kept here so nobody rebuilds them): the 56 px top bar (now 64 px) and `MIN_HEIGHT` 528 (now 536); the score bug's separate pill cells, 6 by 28 px team chip and 34 px score; the down and distance as an Inter header in the call card (now the situation plate, in display caps); the all-dark line of scrimmage (now a cased blue line); "no logos at midfield" (one painted home wordmark is now allowed, nothing else); dashed defense paths and "solid, dashed and dotted keep the three apart" (now weight and end cap); full routes drawn ahead of the runners during the live play (now they draw on behind them); the score and turnover toasts (now moment banners in the same slots); "no swooshes, wipes, staggered entrances" and "nothing else animates in the UI" (now the named moments and transitions in Motion, and nothing outside that list); "nothing covers the field during the play except the player card" (now: during live action; after the whistle a moment banner may cross the half of the field away from the ball); the chalk focus ring on a selected row (now gold).

### Superseded by Broadcast

Superseded by Broadcast (still retired): "flat but bold", "no gradients anywhere, not even subtle ones", "no drop shadows, no glows, no lighting", "depth comes from layer order only", the gold rule under the scoreboard, boxed key chips in menu rows, the paper-slab selected row, IBM Plex Mono, Atkinson Hyperlegible, hollow outlined O marks, stroked text labels on the field, the flush-left field during the play.

### Decisions

#### 2026-11-15, Joseph: "it still feels rusty"

Joseph said, on the Broadcast build: "the aesthetic is better but it needs to be better. it still feels rusty. it needs to leverage modern trends, animations, and also appeal to nfl and football fans". Standing wishes that still hold: modern and sleek, not retro or 8-bit; broadcast polish over flat minimalism; approachable, near-sim detail.

#### 2026-11-15, art-director: the Prime Time revision

Checked against the six 1440x900 screenshots (main menu, pregame, kickoff call, two kickoff play frames, 1st and 10 call) and this file. The lead's five-point read holds, with corrections:

1. Calling screens are a form floating in a void: confirmed. The two cards fill about the top third of an 836 px stage, and the only football on screen is the bug's "1ST & 10".
2. The bug is small and flat: confirmed. Five separate pills, a 6 px team chip, a 34 px score; it reads as a toolbar.
3. The field is flat: confirmed, but three of the causes were rules in this file, not build bugs: "no logos at midfield", the all-dark line of scrimmage, and dashed defense paths with a dashed ring, which is exactly the candy cane in the kickoff frames.
4. No moments: confirmed, and again this file's own doing: "No swooshes, wipes, staggered entrances" and "nothing else animates in the UI". The toasts were the only moment, and they were small.
5. Menu and pregame are plain lists: confirmed. The pregame matchup is one sentence with 12 px swatches.

Two things the read missed: the chalk keyboard focus ring drawn around the gold selected row reads as a hard cream border around the selected item, a banned look (kickoff and 1st and 10 screens); and the pregame status line prints a raw storage key, which is not real words.

Changes and why:

1. Score bug rebuilt as one fused unit with solid team name plates, dark score boxes and a 44 px score; the top bar grows to 64 px and `MIN_HEIGHT` to 536 to keep the 9.44 px per yard floor. Why: the bug is on screen the whole game; this is the single largest "TV, not toolbar" change per line of code.
2. Situation plate with a drive tracker on the calling screen. Why: it fills the void with the two things a fan reads first (down and distance, field position), in broadcast form, without bringing the field back and without adding a choice.
3. Pre-snap board, proposed, pending Joseph (see below).
4. Field: blue cased line of scrimmage plus a down tag, end zone names sized to fill, one midfield home wordmark at 0.18 white, solid paths told apart by weight and end cap, routes that draw on behind their runners, a ball-carrier trail. Why: these are the conventions every football viewer reads, and they remove the candy cane and the mid-play web of lines.
5. Moments: banners for touchdown, field goal, safety, two-point and turnover; chips for first down and big play; bug motion for score, down, possession and period; the matchup intro. Each fires only from the committed result, has a minimum hold in data, is skippable, and has a still version. Why: Joseph asked for animation; tying every motion to an engine change keeps it honest (the animation never shows what the engine did not decide).
6. Main menu hero wordmark and entrance; pregame face-off with a tale of the tape; halftime and final score hero with a line score. Why: the first and last screens of a game should feel like game night.
7. Display type pushed: every game-state number and every screen title in Barlow Condensed. Inter keeps sentences, rows and the clock. No italics (only roman 600 and 700 are bundled, and a third style is not worth a new font intake).
8. Row motion: one highlight that travels, a gold focus ring on rows, a press response, a staggered menu change that never delays input.

Rules superseded: listed at the top of this file under "Superseded by Prime Time". The Broadcast decisions below still stand except where that list names them.

Not taken, and why:

- A play clock in the bug: decision 2 of docs/specs/m2-playable-game-design.md is final, and a play clock that never ticks would be a fake.
- Team logos anywhere: there are no logo assets, and making 32 fictional logos is an asset job with its own intake, not a style change. The name in the display face does the job.
- Team color for the selection or rows: gold stays the one selection accent.
- Sound stingers: not asked for, and they need assets and a mute setting.
- A landscape field: still Joseph's 2026-11-12 decision.

Needs Joseph:

1. The pre-snap board (Layout, Calling screen, Step B) brings the field back onto the calling screen, which reverses his 2026-11-15 "the play-calling menu takes over the screen, then gives way to a full-field play" (docs/specs/m2-screen-switch.md). My recommendation is yes, with the board growing into the play field at the snap. Until he answers, Step A ships alone. If yes, the screen-switch spec needs an amendment (not made here).
2. Moments lengthen the whistle hold: about 1 s more on a touchdown, 0.6 s on a field goal, 1 s on a turnover, 0.5 s on a big play, at 1x. My estimate, not measured: on the order of 10 to 20 s over a full game. Space still skips every one. The values are in `data/ui/motion.json`, so he can tune them.
3. The matchup intro adds 2.4 s once per game, skippable.

#### 2026-11-15, Joseph: modernize the design

Joseph said: "modernize the design. it almost seem like an 8bit game at this point. the UI should be modern and sleek."

This supersedes the parts of Stadium grass that caused the retro read. It does not touch the portrait field, the team colors or shape as the side cue.

#### 2026-11-15, art-director: Broadcast build review (figures from test-writer, additions from engineer)

1. Team cell contrast corrected to 8.15 to 8.98 (silver lowest). My figures left out `surfaceRaised` under the tint. Still passes 4.5.
2. Game cell figures corrected: `signal` clock 8.30, Under 2:00 tag 5.81. Still pass.
3. Black chip ring failed (2.53). Fix: the inset ring is rgba(255, 255, 255, 0.55) on dark-tier fills, 0.35 stays on light-tier fills. Black is now 4.65 against its tinted cell. The same tier rule applies to every `hud.teamSwatch`.
4. Engineer's bar additions: `--bar-scale` capped at 125% accepted. Fit steps 4 (tempo), 5 (Under 2:00 tag), 6 (You tag visually hidden), 8 (type at 100%) and 9 (85%, 8 px padding) accepted, renumbered 4 to 8. Rejected: names cut to 5 characters (makes non-words, Asset intake 7) and names visually hidden (leaves color as the only team cue, Do not). Replaced by step 9, names at 16 px times the bar scale.
5. Rail result card dropped. The whistle hold is pacing in data/ui/templates.json, not a visual call, and the Last play card already shows the result. The rail keeps the This play and Keys cards.
6. Outgoing fade dropped. The outgoing screen hides in the same frame; only the incoming screen fades in. `ease.in` removed from the tokens.
7. Player card with no rail: confirmed over the field on the half away from the player, `min(280px, fieldWidth - 16px)` wide, because opening it pauses the play.

#### 2026-11-15, art-director: building Joseph's decision into the Broadcast revision

What made it read 8-bit, checked against the three screenshots and the code: every fill was one flat color with hard edges (styles.css and field.ts both say so, by this file's old rule); the down and distance, scores and clock were set in a monospace stack (`.mono` on `bar-dd`, `score`, `clock`), and since no font is bundled they fall back to the system mono; every row had a bordered key box (`.row .key`); the selected row was an inverted `paper` slab with the 2 px chalk focus ring around it, which reads as a cream block with a dark border (this file said gold; the code drew paper); marks were 2 px strokes over 5 px white strokes with butt caps, still in the retired offense blue and defense brown; the top bar was one line of text; and during the play the column sat flush left (`layoutFor` puts it there whenever 300 px or more are spare, a rule made for the side column the screen switch removed), leaving about 40% of a 1280 px window empty navy.

Changes and why:

1. Depth allowed, with a job per effect (How depth works). Why: Joseph asked for modern and sleek; soft depth is the most direct signal of it, and listing each effect with its job keeps it from turning into decoration.
2. Fonts: Inter replaces Atkinson Hyperlegible and IBM Plex Mono; Barlow Condensed stays for display. Two families. Why: see Typography. Mono was the loudest retro cue, and tabular Inter does its job.
3. Rows: soft key hints instead of boxed chips; the selection is a gold-tinted card with an accent bar, ring and glow instead of a paper slab. Why: the boxes and the slab are the 8-bit tells Joseph saw; the new selection still changes shape, weight and ring, not only color.
4. Score bug: grouped glass cells with team chips, tinted cells, bars for timeouts and an ellipse for possession, no gold rule. Why: Joseph asked for a real scoreboard; the shadow and hairline now do the gold rule's job of ending the bar.
5. Play screen: the field column and a read-only rail centered together. Portrait kept. Why: it fills the empty side with what you are watching and what happened, with no choices and nothing over the field. A landscape field would use a wide window best, but it would undo Joseph's 2026-11-12 orientation decision and most of the motion and spacing work, so it is not taken.
6. Marks: filled discs and rounded X's with a 1.5 px ring and a soft shadow; labels on tag pills. Why: a solid team chip reads faster than a thin hollow ring, and pills read crisper than stroked text. The footprint stays `markPx`, so spacing holds.
7. Turf: lighter stripe contrast (#327739), a center light, softer yard lines, a cased solid first-down line. Why: the turf reads as lit and calm; the casing keeps the line to gain at 3:1 in every simulation now that the center is lifted.
8. Top bar 56 px and minimum window 800x528. Why: room for a two-line team cell; the minimum moves so the floor scale stays 9.44 px per yard.
9. Main menu: stage gradient, the splash art in a card, `menu.rule` becomes a short gold accent bar. Why: same language as the game screens.

Rules retired or reversed: "flat but bold"; the gradient, shadow, glow and lighting bans; "depth from layer order only"; the gold scoreboard rule; `font.mono`; the 2026-11-15 main menu decision 2 (full-width 2 px gold rule, now a 48 px accent bar); dashed first-down line; stroked on-field text; "The DOM column and top bar sit beside the field" (the top bar sits above it; the rail sits beside it).

#### 2026-11-15, art-director, main menu (docs/specs/m2-main-menu.md, Open 3)

Goal from Joseph: the first screen is a real main menu that sets the tone without too much going on at once.

1. `font.display` for the wordmark: approved. Still holds.
2. Gold rule under the main menu wordmark only. SUPERSEDED 2026-11-15 (Broadcast): `menu.rule` is a 48 px accent bar; still main menu only.
3. Diagram marks and paths in `color.line` over `color.outlineDark`, no team color, both sides: approved. SUPERSEDED 2026-11-29 (From the Booth): it holds only with no saved game; with one, the marks and paths wear the saved game's team colors.
4. Diagram first-down line: not drawn on the splash. Still holds (and the line of scrimmage is not drawn either, 2026-11-29).
5. Art ratio 0.68, hidden under a 360 px art column: approved. SUPERSEDED 2026-11-29 (From the Booth): the field is 55.3 / 122 of its width, hidden under 640 px wide.
6. Play: Shotgun play action against Nickel Cover 3. Still holds.
7. Window too small on the dark background: approved. Still holds, now on `gradient.stage`.
8. One `--font-display` variable for every display use, no web font before intake. Still holds; the fallback after Barlow is now Inter.
9. Slots `menu.frame`, `menu.wordmark`, `menu.rule`, `menu.splashArt`: approved. Still hold.

#### 2026-11-14, Joseph (supersedes his 2026-11-12 decisions 1 and 2)

Joseph looked at the running game and said the style should match what is expected of a football game, the colors needed rework, and it was too plain. He chose:

1. Field: "Stadium grass". Deep green turf with alternating mowing stripes every 5 yards, white yard lines and numbers, end zones in team colors with the team name in white block caps, a navy scoreboard-style top bar with gold accents and big score digits, dark navy menu panels with a gold highlighted row, outlined O's and X's. The palette, end zones and team colors still hold; the flat-only treatment is superseded by Broadcast (2026-11-15).
2. Marks take team colors (home vs away). Shape stays the side cue. Still holds.

#### 2026-11-15, art-director, building the 2026-11-14 decisions into this file

- Paper field, "no team colors on marks", side colors on play cards and rating bars: removed. Still removed.
- Gradients banned everywhere, including subtle ones. SUPERSEDED 2026-11-15 by Broadcast.
- Outlines on every mark, path and the ball. Still holds as rings.
- Mark labels white with a dark stroke. SUPERSEDED 2026-11-15: white on a dark tag pill.
- End zone colors per slot in one luminance band; line of scrimmage near-black; gold as signal; ink on paper play cards. Still hold.
- Three families with Barlow Condensed for display. SUPERSEDED 2026-11-15: two families, Inter and Barlow Condensed.
- `inkSoft` #4F565B, `signal` #FFCB3D, navy `panel` and `panelRaise`. Still hold.

#### 2026-11-12, Joseph

1. Field: paper, cream and ink. SUPERSEDED 2026-11-14.
2. Team colors as a small swatch only. SUPERSEDED 2026-11-14.
3. Orientation: portrait field, the team with the ball attacks up. Why: a play reads like a playbook page, one direction, every time. Still holds.

#### 2026-11-12, art-director, resolving the six conflicts from docs/specs/m2-playable-game-design.md

1. Play clock dropped from the HUD. Still holds.
2. Speed toggle on S, live during the animation. Still holds.
3. Menus in a right-hand side column. SUPERSEDED 2026-11-15 by the screen switch (calling screen) and the play rail.
4. Down and distance in the call panel header, 24 px mono. SUPERSEDED 2026-11-15: 28 px Inter in the call card, and display caps in the score bug.
5. Marks in pixels, line spacing as a diagram rule, depths kept to template yards. Still holds.
6. Missing slots added. Still holds.

### Still open, as it stood under Prime Time

- Joseph's look at a rendered screenshot of Broadcast: calling screen, play screen with the rail, main menu, and a goal-line play in a red end zone with an orange-against-red matchup, in normal, grayscale and the three simulations, before this revision leaves DRAFT.
- Code check of every hand-computed figure here (the usability-pass contrast test and the colorblind test). Watch: dark ring on the dark stripe under deuteranopia (3.21), white ring at the lit center under protanopia (4.35), silver against lilac (1.42 under tritanopia), selected-row notes (4.83).
- Font intake: Inter and Barlow Condensed woff2 plus OFL files, Inter's l and I feature tags, Barlow's tabular figures (docs/ASSETS.md).
- Team colors must reach the field before the new marks can be judged: the build still draws the retired offense and defense colors and the old placeholder swatches.
- The play rail amends docs/specs/m2-screen-switch.md ("the field alone"); the spec should record it.
- Eight color slots for 32 teams: teams 8 to 31 reuse a slot by index mod 8. One color per team needs 32 entries in tokens.ts or a color field in data/teams/names.json (a schema change, needs Joseph).
- Jersey numbers on marks need jersey numbers in the player data (a schema change, needs Joseph).
- Label pills are 2 to 3 px wider than the stroked labels were. Check line spacing and label collisions at 800x536 with a 5-man line and a goal-line formation.
- Mark shadows at 60 fps: if they cost frames, cache sprites (Shadows).
- Prime Time, Joseph: the pre-snap board (yes or no), the longer holds on moments, the matchup intro (Decisions, "Needs Joseph").
- Prime Time, code check: every new figure in Contrast checks, "Prime Time additions". Watch the midfield wordmark under a white ring at the lit center (3.34; 3.17 under protanopia) and banner text on red and cobalt under the sheen (4.74).
- Prime Time, font check: Barlow Condensed's cap height (0.70 em is assumed for end zone sizing) and tabular figures (the plate and the bug score keep fixed digit boxes until confirmed).
- Prime Time, data: the drive line under the tracker ("Drive: 3 plays, 22 yds") and the Continue row's mini score depend on the event log and the save already holding those values; neither may add a schema change. If they are missing, those two lines are hidden, not faked.
- Team colors on the field: the 2026-11-15 kickoff screenshots show team-colored marks (orange O's, red X's), so the "team colors must reach the field" item above looks done; engineer to confirm `color.offense` and `color.defense` are deleted, then close it.
- Bar width at 800 px with the fused bug: estimated about 780 px with the "You" tag; confirm in the build which fit steps run.

### Build order (Prime Time)

Ranked by how much of the rusty feel each chunk removes per unit of work. Each chunk ships on its own, passes the tests, and gets an art-director review on screenshots at 1440x900 and 1024x600, in grayscale and the three simulations, before the next starts.

1. Score bug, situation plate, rows (DOM and CSS, no canvas, no decision needed). The fused bug with team plates, score boxes and its motion (odometer, down swap, first-down flash, possession slide); top bar 64 px and `MIN_HEIGHT` 536 with their layout tests; display type for the bug, plate and screen titles; the situation plate with the drive tracker; the call card's breadcrumb header; the gold focus ring on rows, highlight travel, press and menu change. Why first: the calling screen and the bug are on screen for about 150 dead balls a game, and this removes the "settings form" read with CSS and one small SVG or canvas strip.
2. Field paint (canvas, the field drawing code only). Cased blue line of scrimmage and the down tag; end zone names sized to fill; the midfield wordmark; solid paths by weight and end cap and solid zone edges (the candy cane goes); paths that draw on behind their runners; the carrier trail. Why second: the play screen is the other half of every snap, the changes are local to drawing code and existing slots, and the spacing and contrast tests already cover the field.
3. Moments (play screen overlay plus timeline holds). The banner, the five banner moments through `fx.score` and `fx.turnover`, the first-down and big-play chips, the quarter-end line score in the plate, the two-minute bug change, the `moments` block in `data/ui/motion.json` and the hold rule. Depends on chunk 1 (the bug's score and possession motion syncs to the banner). Why third: the biggest "feel" gain left, but it touches the timeline's hold and needs the bug first.
4. Front door (menu mode). Main menu hero and entrance and the Continue mini score; screen push transitions; the pregame face-off and tale of the tape; the matchup intro into the bug; halftime and final score hero with the line score; the pregame status copy in words. Why fourth: high first impression, but seen a few times per game, not 150.
5. Pre-snap board and the snap growth (only after Joseph says yes). The board on the calling screen with focus previews, the board-to-field growth at the snap and the shrink back, and the amendment to docs/specs/m2-screen-switch.md. Why last: the most work and the only chunk that reverses a decision of Joseph's. If he says yes early, it can move up to third, since it reuses chunk 2's field paint.

### Prime Time's field tokens and figures

Kept because they are the fallback if Joseph says no to the deep turf (DESIGN.md, Needs Joseph 1). Word for word from the Prime Time file.

Color: field

| Token | Value | Use |
|---|---|---|
| `color.turf` | #2F7237 | Unchanged. Dark mowing stripe, the bands starting at each goal line |
| `color.turfStripe` | #327739 | CHANGED from #347A3C. Light mowing stripe. Stripe against turf is now 1.07 (was 1.12), so the bands whisper instead of shout |
| `color.sideline` | #2F7237 | Unchanged. Out-of-bounds margin |
| `color.line` | #F5F7F2 | Unchanged. All white field paint, the ball outline, the white ring of dark-tier marks, text on tags |
| `color.hash` | #D5E0D2 | Unchanged. Hash marks |
| `color.outlineDark` | #0A0D0B | Unchanged value. Line of scrimmage casing (was the whole line; the core is now `color.los`), the dark ring of light-tier marks, the first-down line casing, flag marker outline, "First down" chip outline |
| `color.ball` | #7A4A1E | Unchanged |
| `color.tag` | rgba(7, 12, 22, 0.78) | NEW. Pill behind every piece of on-field text except yard numbers and end zone names |
| `color.turfLight` | rgba(255, 255, 255, 0.05) | NEW. Center stop of the turf light |

Field contrast:

- Field paint: `line` on turf 5.43 (dark stripe), 5.07 (light stripe), 4.58 at the turf light's center on the light stripe (the worst pixel). Yard numbers and end zone names are large text, so they pass with room. No normal-size text sits on bare turf: it is all on tags.
- Yard lines at 0.8 alpha: 4.12 on the dark stripe, 3.55 at the lit light stripe.
- `hash` on turf 4.30, light stripe 4.02, lit light stripe 3.62.
- `outlineDark` (line of scrimmage, dark rings, first-down casing): 3.33 on the dark stripe, 3.56 on the light stripe. The turf light only raises this.
- `signal` first-down core alone: 3.87 dark stripe, 3.61 light stripe, 3.26 at the lit light stripe. The `outlineDark` casing carries the line in every case (see Colorblind).
- Tag pills: `line` text on `color.tag` 14.8 at the lit light stripe, 13 or better over any end zone.
- Mark ring vs turf: white ring 4.58 or better, dark ring 3.33 or better. Fill vs ring 5.06 or better (the "fill vs outline" column). The mark shadow darkens the turf just under a mark's bottom edge; the 3:1 ring check is taken on the top edge, away from the shadow, and the fill-to-ring band reads on every side.
- End zones: unchanged figures. The turf light can fall over an end zone; at 0.05 it keeps white names and white rings above 3.9 (red end zone, the lowest) and lifts dark rings.
- Line of scrimmage: `color.los` core against its `outlineDark` casing 5.89. Core alone on turf 1.77 (dark stripe), 1.65 (light), 1.49 (lit): the casing carries the line at 3.33 or better, exactly as the first-down line's casing does.
- Line of scrimmage against the first-down line (both cores): 2.19 typical, 1.76 protanopia, 2.51 deuteranopia, 2.07 tritanopia. They are also told apart without color: the ball sits on the line of scrimmage, the pre-snap down tag sits on it, and in grayscale the blue core is mid-gray against the gold's near-white.
- Midfield paint (`color.midfieldPaint` over turf): the paint itself is 1.41 against turf at most, quiet on purpose. A white mark ring over it: 3.78 (dark stripe), 3.60 (light), 3.34 (lit, the worst); 3.17 or better under protanopia. A dark ring or any casing over it: 4.78 or better. Do not raise the paint above 0.18: at 0.22 the lit white ring drops to 3.04.

Colorblind table ("Lit" is the light stripe under the turf light's center, the worst pixel for white and for gold):

| Vision | Turf L (light / dark / lit light) | White ring on turf (light / dark / lit) | Dark ring and first-down casing (light / dark) | Gold first-down core alone (light / dark / lit) | Lowest fill vs ring | Lowest allowed matchup |
|---|---|---|---|---|---|---|
| Typical | 0.142 / 0.129 / 0.162 | 5.07 / 5.43 / 4.58 | 3.56 / 3.33 | 3.61 / 3.87 / 3.26 | 5.06 (red, cobalt) | silver vs lilac 1.45 |
| Protanopia | 0.152 / 0.139 / 0.174 | 4.81 / 5.15 / 4.35 | 3.77 / 3.52 | 3.15 / 3.37 / 2.85 | 4.47 (cobalt) | silver vs lilac 1.46 |
| Deuteranopia | 0.134 / 0.122 / 0.154 | 5.28 / 5.65 / 4.76 | 3.43 / 3.21 | 3.96 / 4.23 / 3.56 | 4.28 (red) | silver vs lilac 1.43 |
| Tritanopia | 0.139 / 0.127 / 0.160 | 5.14 / 5.50 / 4.63 | 3.53 / 3.29 | 3.61 / 3.86 / 3.26 | 5.17 (purple) | silver vs lilac 1.42 |

Result: PASS by hand. The gold core alone drops to 2.85 under protanopia at the lit center, which is why the first-down line is always cased: the casing is the 3:1 cue (3.21 or better in every simulation) and the gold is the "this is the line to gain" cue. The tightest remaining figure is the dark ring on the dark stripe under deuteranopia (3.21). Do not darken the turf anywhere (no edge vignette on the turf, no shadow wider than `shadow.mark`). Shape (disc or X) carries the side and the ring carries the mark, so a team pair that loses its hue under simulation still reads.
