# M2 revision: visual play calling, pre-snap, and live motion

Status: draft, revision 1, 2026-11-14. Owner: Joseph. Author: designer. Branch: m2/playable.

Amends docs/specs/m2-playable-game-design.md (called "the M2 design" below) where they conflict. Every conflict is listed in "Amendments". Where this file says nothing, the M2 design stands.

Final means decided here, change only with a reason. Open means waiting on Joseph, the lead, art-director or playtest. Every number in "Motion" is a designed starting value that lives in data and is tuned in playtest. None is fitted.

## Problem

Joseph played the M2 build and said: "it seems like a simulation. the x's and o's move awkwardly, like it's not live. also show formation and have play selection like madden".

Three problems, in the order they cost the game:

1. **The play doesn't read as football happening.** Every mark moves on straight segments at constant speed. All 22 start on the same frame and stop on the same frame. Defenders run their drops whether or not anyone has the ball. The ball slides along the ground. The current motion is a diagram that slides. Nothing reacts, so nothing feels caused. That is what "like a simulation" means here, and it hurts the core loop, because the player is supposed to connect a call to what happened.
2. **The call is words, not football.** Formation and play are text rows. The player picks "Shotgun" without seeing it and never sees his formation on the field until the snap. A coach thinks in pictures, and the game is called Clipboard Football.
3. **A leak I found while reading the code.** At the set, the faint route preview is drawn only for marks that are not engine facts (field.ts skips `m.fact` in the preview). The engine's target has a fact-driven path, so his preview route is missing. A sharp player can see who gets the ball before the snap. The fix is in decision 9 and criterion P3.

## User

There are no personas in docs/research/personas/ (the folder doesn't exist). I'm working from the same assumption as the M2 design: Joseph and players like him. They know football, they play on a landscape laptop with a keyboard first, and they have played modern console football, so they expect to pick formation and play from pictures and to see the play line up.

Assumption that carries decisions: **"live" means cause and effect you can see (reaction, pursuit, contact, a thrown ball), not realism of bodies.** It drives the motion design. It rules out rendered players, which DESIGN.md bans anyway. Test: in the next playtest, Joseph watches 20 plays at 1x and says whether it still reads like a simulation. If he does, ask him which moment, and log the answer in the playtest log.

Assumption that carries decisions: **speed of calling still matters more than a confirm step** (M2 design decision 7). Visual cards must not add keystrokes. Test: same as the M2 design (misfires, Esc back-outs).

## Decisions

1. **Cards are a rendering of the same menu rows, not a new menu.** The engine's DecisionRequest screens, the option order, the keys and `menu.ts` are unchanged. Four screen types draw their rows as cards with play art: Formation, Run or Pass play, Defense package, Defense play. Why: no engine change, no change to keystroke counts (C1), the 7-choice count and the off-row rules carry over as they are, and existing menu tests keep testing the logic. Rejected: a new card-first menu tree, which would need new request screens from the engine. Final.

2. **Order stays Run or Pass, then Formation, then play.** Why: the engine's request already asks it that way (`offense.playType` opens `offense.formation.run` or `.pass`), it fits 7 choices on every screen, and it keeps a run or pass at 3 keys. Rejected: formation first, then every play for it on one screen, the way console games do it. That is 3 runs plus 5 passes plus Back, 9 choices, so it needs two pages or a Run and Pass split anyway, plus new engine screens. It is a question for Joseph only if he wants the formation-first feel badly enough to pay a page step (Open decisions, item 3). Final unless he says otherwise.

3. **A card is the play art of a class in a formation, drawn from designed templates.** The engine resolves by formation and class. So "Shotgun, Short pass" is one card whose art is the Shotgun alignment plus the short-pass route template. Card labels are our call names from the catalog ("Short pass", "Nickel Cover 1"). Why: that is exactly the call the engine resolves, so the card promises nothing it can't keep. Rejected: named plays ("Slant Flat", "HB Dive") as cosmetic variants of one class. They would suggest choices that change nothing, which is dishonest in a game about decisions. Final.

4. **Card art never shows the ball, a target, a hole or a result.** No ball, no ball path, no highlighted receiver, no yardage. Pass cards show every eligible receiver's route and a shaded depth band for the class (short 0 to 9 yd past the line, intermediate 10 to 19, deep 20 and more, screen behind the line, play action like intermediate). That band is the class definition from MENUS.md, not a prediction. Outside-run art forks to both edges, because the engine picks the side. Why: the engine decides target, side and outcome. The card is the call, not the result. Final.

5. **Card art and the field are the same drawing.** One pure geometry function makes the art for a (formation, class) or a defense preset. The card draws it small. The field preview draws it on your lineup. The live play runs it for every player the engine doesn't name. Why: what you picked is what you see on the field, which is how a player learns the matchup table. Rejected: separate card art, which drifts. Final.

6. **Your formation lines up on the field as soon as you start your next call, and stays lined up through the snap.** Focus or hover a formation card and your 11 line up on the ball. Focus or hover a play card and its art is drawn faint (40%) on that lineup. After the last key, the lineup stays. Why: Joseph asked for it, and it is the clipboard: a play drawn on your own players. Final.

7. **The opponent stays in a huddle until the snap (my recommendation; Open decision 1).** Before your last key, the other side's 11 marks sit in a huddle ring off the ball, with no numbers. After your last key, they break the huddle and move to their real alignment (450 ms), then everyone is set (300 ms), then the snap. Why: it shows nothing about their call, so E6 holds by construction and gameplay is unchanged. It is also true to football: before you call, they haven't lined up. Breaking the huddle gives the pre-snap moment real motion. Rejected: a neutral base look (a fixed 4-3 two-high or a fixed offense set). It looks like a real alignment, so players would read it as their call and be misled every down. Rejected for M2 without Joseph: their real alignment before you call (Open decision 1), because it changes gameplay.

8. **Motion is built in the timeline as dense keys, not eased in the animator.** `timeline()` stays pure and outputs keys every 25 ms that already carry acceleration, curves, reaction and settle. `at()` stays linear between them, and the animator stays dumb. Why: every frame that is drawn is a frame the tests can check. Ball at the engine's spot, no diagram mark touching the ball, the tackler at the tackle: all of it is checked on the same data that is drawn. Rejected: a tweening layer in the animator. It is easier, but what's drawn would no longer be what's tested, and A2 and A3 would turn into claims about data rather than about the screen. Final.

9. **The set-phase preview is drawn from the calls, never from the result.** The faint art at the set comes from the play-art function for your call, for every player, fact or not. Why: it fixes the target leak (Problem 3). Final.

10. **Fact anchors are fixed. Motion only shapes what lies between them.** Anchors: snap, handoff, throw, catch, interception, fumble spot, sack, kick, landing, end spot at the whistle, tackler at the ball. They keep the time and place the engine's facts give them. Curves, easing, reaction and pursuit change only the path and speed between anchors. Why: this is how "live" and "the engine decides" coexist. Final.

11. **Screen length comes from geometry, not from `play.seconds`.** Live time is the sum of the phase budgets below, built from distances and speeds, clamped to 1.5 to 4.0 s at 1x. Why: mapping the engine's clock seconds into 2 to 4 s made a 2-yard run last as long as a 30-yard gain, which reads as slow motion. Speed has to look the same on every play to look live. The clock seconds still show on the game clock, where they belong. Rejected: keeping the `play.seconds` mapping. Final, with the values open to playtest.

12. **Player ratings don't change how fast a mark moves in M2.** Speeds are by position group. Why: a fast receiver drawn visibly faster who is then caught from behind (because the engine says so) implies a result the engine didn't explain. Ratings show on the card and in the why line. Rejected for now: rating-scaled speed, which is worth trying once the why line can name the reason. Final for M2.

13. **Pursuit is drawn as motion, not as a path.** After the whistle, a defender's dashed path shows his drop or rush up to the read moment (the handoff or the throw), not his pursuit. Named players (tackler, interceptor, sacker, recoverer) keep their whole path. Why: the drop is the call, which is what the player learns from. Eleven pursuit squiggles would bury the routes. Final.

## Play calling with cards

### Which screens use cards

| Screen (engine id) | Cards (count) | Other rows | Total choices |
|---|---|---|---|
| Offense: Formation (`offense.formation.run`, `.pass`) | Shotgun, Under center, Pistol, Empty, Heavy (5) | Esc Back | 6 |
| Offense: Run (`offense.run`) | Inside run, Outside run, QB sneak (3) | Esc Back | 4 |
| Offense: Pass (`offense.pass`) | Short pass, Intermediate pass, Deep pass, Screen, Play action (5) | Esc Back | 6 |
| Defense: Package (`defense.package`, a first screen) | Base, Nickel, Dime, Specials (4) | 5 Same call, T Timeout, Esc Menu | 7 |
| Defense: Base, Nickel, Dime, Specials | 3, 6, 2, 2 cards | Esc Back | 4, 7, 3, 3 |

Every other screen keeps text rows: Play type, Kick, Clock, Try, Kickoff, penalty, review and the rest. Why: their choices have no alignment worth a picture, or a picture would add nothing to the words. Kick and Kickoff rows still trigger the field preview of their unit on focus (see "Pre-snap").

No screen needs pages. Nickel is the largest at 6 cards plus Back, which makes 7. If a future catalog change pushes a card screen past 7, the screen splits into steps, each with its own Back. A "More" card would count as a choice, so it is not allowed as a way around the cap.

### Card anatomy (`card.formation`, `card.play`, `card.package`, `card.coverage`)

Top to bottom, which is also the reading order:

1. **Key and label**, one line: the key in `font.mono` ("1"), then the catalog label in `font.ui` 16 px `color.ink` ("Short pass"). Read first, because the key is how you pick it and the label is what the engine resolves.
2. **Art**, 4:3 portrait-to-field orientation (up is upfield, as on the field). Line of scrimmage as a 1 px `color.ink` line. Marks at 8 px, 1.5 px stroke, O in `color.offense`, X in `color.defense`, with no numbers. Card marks are a thumbnail slot, not the field's 14 px marks.
3. **Personnel line** on formation and package cards only, `font.ui` 16 px `color.inkSoft`: "1 RB, 3 WR, 1 TE" or "4 DL, 2 LB, 5 DB", from personnel.json. Why: personnel is the one fact a coach reads off a formation, and the engine uses it.

What the art draws:

- **Formation card:** the formation's alignment only.
- **Offense play card:** the alignment plus the class template.
  - Routes: solid `color.offense` with arrowheads and rounded breaks, the same shape as on the field.
  - Blocks: OL short strokes ending in the `path.block` tick.
  - Run path: solid from the backfield spot through the class's gap zone. Inside run goes between the guards. Outside run forks to both edges. QB sneak goes straight behind the center.
  - Play action: a short fake arrow from the QB toward the back, then the drop.
  - Pass classes: the depth band (decision 4), a `color.paperShade` band across the art with no border.
- **Package card:** the package's base alignment. Specials shows Goal line on the left half and Prevent on the right, each labelled underneath in 16 px text ("Goal line", "Prevent").
- **Coverage card:** the preset's alignment.
  - Rush arrows: dashed `color.defense` lines toward the backfield.
  - Zones: `art.zone` shapes, a `color.paperShade` fill with a 1.5 px dashed `color.defense` outline, deep zones taller than under zones.
  - Man coverage: `art.manTether`, a short solid `color.defense` line from the defender to a small `color.offense` O at a generic receiver spot.

Card art is a visual aid. Every fact on it is also in the label, the personnel line or the catalog description (see Accessibility).

### Layout of cards in the panel

- The cards sit in the menu slot of the side column, where the rows are now. Above them stay the situation header, result, calls and why lines, so the play report block keeps its fixed height and the cards never move.
- Grid: 3 columns, in key order, left to right and then top to bottom. The Esc row, plus Same call and T on the package screen, sit under the grid as text rows, as today.
- Size at 1280x720: art about 160 by 120 px. At 1024x600, the art shrinks to fit the height left, with a floor of 120 by 72 px.
- **Compact fallback (a state):** below the floor, or at 150% text size and above when the grid would push the Esc row off screen, cards drop the art and render as today's text rows with the personnel line as the row note. The field preview still works. Why: the cards must never make the panel scroll on a call screen at 100%.
- At 200% text size the grid is 2 columns and the panel scrolls before it truncates (M2 design X2).

### Keyboard and mouse

| Input | Does |
|---|---|
| 1 to 7 | Picks that card or row, exactly as today. The last key snaps; no confirm (M2 design decision 7). |
| Arrows | Move focus across the grid in reading order. Left and right wrap across rows. Up and down move within a column, and Down from the bottom row goes to the rows under the grid. Focus drives the field preview. |
| Enter | Picks the focused card. |
| Esc, Backspace | Back one screen, or the pause menu on a first screen, as today. |
| Tab | Moves through cards in key order, then the rows. |
| Mouse hover | Focus and preview the card. Leaving the grid returns the preview to the committed state (decision 6, "Pre-snap"). |
| Mouse click | Picks the card. |

Default focus when a card screen opens: card 1 on a second or third screen, which starts the preview at once. On the defense package screen, which is a first screen, the focus outline sits on card 1 but the preview waits for the first input (see "Pre-snap", state 1).

Focus style: 2 px `color.ink` outline around the whole card, plus a `color.paperShade` fill on the label line only, never on the art. Why: zones use paperShade, so a full-card fill would wipe them out.

## Pre-snap

### Field states in a dead ball, in order

| # | State | Your side | Their side | Ends when |
|---|---|---|---|---|
| 1 | **Last play** | The last play's whistle frame with paths and numbers | Same | Your first input of the new call: an arrow key, a hover, or a key that opens a deeper screen. Esc back to the first screen returns to this state. |
| 2 | **Calling** | Lined up in the focused or picked formation, with numbers. The focused play card's art at 40%. Moving focus between cards glides marks to the new spots over 150 ms (cut under reduced motion). | Huddle ring, no numbers (decision 7) | Your last key |
| 3 | **Line-up** | Holds the lineup, with the art at 40% | Breaks the huddle to their real alignment, 450 ms. The run-off clock counts down at the same time (at most 600 ms, M2 design). Phase length is the longer of the two. | Phase time |
| 4 | **Set** | Still, art at 40% | Still, now with numbers. Their art is not drawn: it adds clutter, and the calls line shows their call after the snap. | 300 ms |
| 5 | **Snap**, then the live play, the settle and the hold | See "Motion" | | |

Details:

- **Huddle ring** (`field.huddle`):
  - Offense huddle: centred 7 yd behind the line. Defense huddle: 6 yd past it.
  - Radius: the smallest radius that keeps 14 px marks at least 4 px apart, so about 3 yd at 1280x720 and 3.5 yd at 1024x600.
  - Clamped inside the end lines. Never overlaps your lineup, because the two are on opposite sides of the line.
  - Positions come from a fixed template and the layout only, never from the opponent's call. Criterion P1 tests this.
- **Same call** snaps with no Calling state. In that case your side also starts in a huddle and breaks it in the Line-up phase alongside theirs. `timeline` takes an input flag, `ownStart: "lined" | "huddle"`, so it stays pure.
- **Public line-ups skip the huddle.** On kickoffs, AI punts, field goals, kneels and spikes (`continue` with `theyLineUp`), both units are lined up from state 2 on, because the request already makes the unit public. Your Kick and Kickoff rows preview your unit on focus.
- **Your lineup's players.** The numbers in state 2 need the players the engine will put on the field for that formation or package. See "Needs from the engine and loop". Until that exists, the marks show without numbers in state 2, and the numbers appear at the Set.
- **Crossfade.** A possession flip is a crossfade at the start of the dead ball (M2 design A5), before state 1. Nothing about it changes.

### Why the opponent's real look waits for the snap

The AI never sees your call (m2 engine spec, item 7). If you saw its alignment before calling, you would have information it doesn't have, and in real football that information comes with audibles, which M2 doesn't have. So showing it changes the game, and that call belongs to Joseph (Open decision 1).

## Motion

### Contract

1. Anchors from facts are fixed in time and place (decision 10). The ball is at `end.spot` at the whistle. The engine's holder has the ball. The engine's tackler is at the ball. Only named players touch the ball.
2. Every other mark's motion is diagram plus reaction. It is drawn from the calls and from the ball's anchored path, never from the outcome's cause.
3. **Diagram defenders keep 2.5 yd from the ball at all times** (`clearOfBallYards`, now a hard rule rather than a soft push). They also stay out of a 2 yd half-width corridor along the carrier's next 1.0 s of path. Why: a defender standing in a lane the carrier then runs through implies a missed tackle the engine didn't decide.
4. No randomness. Stagger and variety come from tables and from a fixed per-slot offset (slot index mod 3 times 15 ms).

### Elements

**Acceleration and deceleration.**
- Every mark starts from rest and ends at rest, with no instant starts or stops. A linear ramp over `accelMs` brings it to top speed, and a ramp over `decelMs` brings it to a stop.
- Speeds are in yards per second of screen time at 1x, about 1.5 times real speed, so plays fit the budget:

  | Group | Top speed | Accel |
  |---|---|---|
  | WR, RB, CB, S | 15 | 300 ms |
  | TE, LB | 13 | 300 ms |
  | QB | 11 | 250 ms |
  | OL, DL | 6 | 150 ms |
  | K, P | 10 | 250 ms |

- Decel to stop: 250 ms.
- When an anchor needs more speed than the top speed, the speed rises with no cap. When it needs less, the mark jogs at a lower cruise speed and never parks and waits, except a sacked QB and blockers.

**The snap and staggered starts.**
- The ball moves from the center to the QB: 80 ms under center, 140 ms pistol, 160 ms shotgun, 200 ms field goal or extra point, 300 ms punt.
- Starts, in ms after the snap, plus the per-slot offset:

  | OL | QB | TE | WR | RB | DL | CB | LB | S | K, P |
  |---|---|---|---|---|---|---|---|---|---|
  | 0 | 0 | 20 | 30 | 60 | 60 | 120 | 140 | 200 | by kick |

- Why the order: the offense knows the count and the defense reacts, and the order is what makes a snap read as a snap.

**Curved route stems and breaks.**
- Routes are the template waypoints joined with circular fillets.
- A round break (60 degrees or less) gets a 2.0 yd radius and drops to 85% speed.
- A sharp break (over 60 degrees) gets a 0.6 yd radius and drops to 55% speed before re-accelerating.
- Stems have a slight release: the first 1 yd bends 0.3 yd away from the nearest defender's alignment, a fixed offset from the template.
- The **target's** route follows his template until its last break, then bends to the catch point and arrives exactly at catch time.

**Defenders reacting and pursuing.**
- Before the read, defenders run their preset's drop: zone defenders go to their zone landmark (the center of their `art.zone`), man defenders mirror their generic receiver spot, and rushers rush.
- The **read**, where pursuit starts, is one of these, plus a reaction delay (150 ms for LB, 200 ms for DB, 250 ms for DL):
  - the handoff on runs;
  - the catch on completions and interceptions;
  - the throw on incompletions;
  - the QB crossing the line on a scramble.

  (Amended 2026-11-15, lead: this matches the code's `plan.read`.)
- After the read, each diagram defender steers toward the point where the ball will be 400 ms ahead. It turns at most 180 degrees per second and slows as it nears the 2.5 yd ring (contract 3).
- DL stay engaged until the carrier is 3 yd past the line, or 400 ms after the throw. Then they disengage upfield and pursue at lineman speed. They never pass below the OL they faced (existing block rule).

**Ball flight arc and a timed throw.**
- The throw is released when the QB's drop ends, plus an 80 ms hitch. Drop times from the snap:

  | Short | Intermediate | Deep | Screen | Play action |
  |---|---|---|---|---|
  | 450 | 700 | 900 | 800 | 950, with the fake at 350 |

- Flight time is 220 ms plus 14 ms per yard, clamped between 300 and 1000 ms. Ground speed is constant along a straight ground track, which is true from above.
- Height shows as ball size only: scale 1 at release, rising on a parabola to the apex scale at mid-flight, and back to 1 at the catch. Apex scale is 1 + air yards / 50, capped at 1.6.
- No shadow. DESIGN.md bans shadows, and size alone reads.
- Incomplete: the ball reaches the target point, then over 300 ms slides 1.5 yd and shrinks to 0.8 scale. At the whistle it jumps to the respot, as today.

**The carrier's cuts.**
- From the mesh point to the line: through the gap the engine gives (`runLocation`), or the middle when it isn't given.
- If the end spot's x is more than 2 yd from his line, he cuts 1.5 to 3 yd past the line. He slows to 70% over 120 ms, turns on a 1.5 yd radius, and re-accelerates over 200 ms.
- An outside run first stretches sideways, then turns upfield on a 2 yd radius.
- At most two cuts per carry, and the last one points at the end spot.
- A carrier stopped behind the line doesn't cut.

**Blocks engaging and holding.**
- OL step 0.3 yd and DL step -0.3 yd, and they meet by 200 ms after the snap.
- On runs, engaged pairs drift together up to 0.6 yd toward the run side over the play.
- On passes, the OL set back 1.5 yd over 600 ms with the DL pressed against them.
- Nobody is drawn winning a block (existing rule).

**Tackles converging.**
- In the last 300 ms, the carrier decelerates and the engine's tackler arrives on a pursuit curve. They meet at the ball at the whistle, both at rest.
- Up to 2 more diagram defenders, the nearest ones, close to the 2.5 yd ring. Never closer.
- On a touchdown the carrier decelerates to rest at `end.spot`. Out of bounds, he runs to the sideline spot and stops on it.

**Sacks.**
- The sacker's rush curves around the OL marks, never through them, and reaches the QB at max(drop end + `sack.minDelayMs`, the sacker's arrival). `sack.minDelayMs` is a designed value in `data/ui/motion.json`, 600 ms to start. The sacker's arrival is estimated as in docs/DECISIONS.md, "Sack time from the sacker's arrival (lead, 2026-11-15; designed)". The QB may step up 0.5 yd in that window. (Amended 2026-11-15: was "the drop end plus 600 ms".)
- Fumbles: the ball pops 1 to 2 yd at 0.8 scale (it is low) and the recoverer arrives, as the timeline does now.

**Kicks.**
- Punt: the snap takes 300 ms, the kick comes 450 ms later, and hang time is 900 ms plus 8 ms per gross yard, capped at 1500. Apex scale 1.8.
- Kickoff: a 400 ms approach, then hang time of 1000 ms plus 6 ms per yard, capped at 1500. Apex scale 2.0. Onside: 600 ms, two low bounces at scale 1.15.
- Field goal or extra point: the hold at 200 ms, the kick at 450 ms, then flight of 600 ms plus 6 ms per yard, capped at 1100. Scale rises to 1.5 and ends at 1.25 at the posts, so it reads as high over the bar.
- Returns use the carrier rules.

**The settle at the whistle.**
- The settle is the first 300 ms after the whistle. The ball, the holder and the tackler don't move.
- Every other mark eases to rest within 1.5 yd of where it was at the whistle. Defenders drift toward the ball but stop at the 2.5 yd ring.
- The settle runs inside the hold. When a play has no hold, it adds 300 ms.

**No play (pre-snap foul).** Nobody moves. The flag drops at the snap time and the fouler is ringed, as today. Rejected: animating a false start, because the engine records the foul, not the motion.

**Camera.** It starts still and follows the ball after the snap with a critically damped follow (time constant 250 ms). It moves only when the ball comes within 5 yd of an edge (unchanged). It cuts under reduced motion.

### Timing budgets at 1x

Pre-snap phases are not counted in live time.

| Phase | Budget |
|---|---|
| Calling preview glide | 150 ms, not scaled by speed (it answers a key) |
| Line-up: huddle break, with the run-off clock running at the same time | max(450, run-off up to 600) ms |
| Set | 300 ms |
| Live | sum of the phases below, clamped to 1500 to 4000 ms |
| Settle | 300 ms, inside the hold |
| Hold | 400 ms for a catch, tackle or turnover; 800 ms for a score or standout (unchanged) |

Live phase sums, worked examples for the engineer's sanity check:

| Play | Phases | Live |
|---|---|---|
| Inside run, under center, +4 | snap 80, handoff 380, carry 8 yd about 650, converge 300 | about 1400, floored to 1500 |
| Short pass, shotgun, 6 air + 4 after the catch | throw 530, flight 330, run after the catch 350, converge 300 | about 1510 |
| Deep pass, 32 air + 5 after the catch | throw 980, flight 720, run after the catch 400, converge 300 | about 2400 |
| Sack | drop 700, plus 600, contact 300 | about 1760 |
| Punt, 45 gross, 8-yard return | 300 + 450 + 1260 + 600 + 300 | about 2900 |
| 60-yard touchdown run | over 4000 | compressed to 4000 |

Rules:

- **Under the floor:** scale every live phase up uniformly to 1500.
- **Over the cap:** compress every live phase uniformly, so everyone moves faster and anchors keep their order.
- **Fixed lengths:** kneel 900 ms and spike 700 ms are exempt from the clamp, and no-play has no live phase.

Why the floor drops from 2.0 to 1.5 s: with real acceleration a short run reads at 1.5 s, and stretching it to 2.0 s looks like slow motion, which is the complaint.

### 2x

Every timed phase is halved: line-up, run-off, set, live, settle and hold. Curves and easing shapes are identical, because 2x is the same timeline played at double rate (the animator already does this). The preview glide is not halved. S still cycles 1x, 2x, skip during the play.

### Reduced motion (and skip)

Nothing tweens anywhere:

- The preview lineup and focus changes cut.
- The huddle is shown in states 1 to 2, and their alignment appears at the Set with no break motion.
- The play jumps to the final frame, which is the post-settle positions, with paths drawn and the ball at scale 1.
- The camera cuts. The only hold is the whistle frame, held before a possession flip so it is painted (amended 2026-11-14, docs/specs/m2-usability-pass.md U8).

The field still reads: the paths show what happened and the panel text says it. Skip shows the same final frame.

### Data and modules (for the engineer; no code here)

- **`data/ui/motion.json`** (new, zod-validated, designed): every number in this section.
- **`data/ui/templates.json`** gains:
  - `huddle`: offense and defense ring centres.
  - `presetAlignment`: per-preset overrides of the package alignment. Cover 2 is two-high at 12 yd, Cover 3 and Cover 1 are single-high with a rotated safety, Cover 0 has no deep safety, and Cover 4 is two-high deeper.
  - `zones`: per preset, rectangles in yards marked deep or under.
  - `manTargets`: generic receiver spots.
  - `playArt.overrides`: per formation and class, for example runs from Empty start from the QB.
  - `depthBands`.
  - Drops for zone presets go to their zone centres.
- **A pure `playArt(...)`** returns primitives (marks, paths, zones, bands) for a call. Both the card renderer (inline SVG recommended: crisp at any device pixel ratio, scales with text size, aria-hidden) and the field preview draw from it.
- **A pure motion builder** turns waypoints plus anchors into 25 ms keys (fillets, speed profile, reaction, pursuit with the clearance ring and corridor). `timeline()` calls it. `at()` doesn't change.
- **Performance:** `timeline()` on Joseph's machine must stay inside the 100 ms snap budget (M2 design C1). Target 20 ms, recorded in PERF.md.

## Needs from the engine and loop

1. **Your lineups before the snap** (additive, own side only). `offenseCall`, `try` and `defenseCall` requests carry the human team's on-field slots for each formation or package on offer (`lineups: Record<id, OnFieldSlot[]>`). The players must be the ones `onField()` will choose at the snap. Nothing about the opponent goes in. This is a change to a shared type, so it is ask-first (Open decision 4).
   - Fallback if it's declined: the UI shows state-2 marks without numbers, and nothing duplicates the engine's slot filling.
2. Nothing else. No change to `resolvePlay`, the caller, the catalog or the PlayResult.

## States

| State | What shows |
|---|---|
| First call of the game (no last play) | State 1 is an empty field with the ball on the spot, and both huddles. |
| Calling, nothing focused yet (defense first screen) | The last play's whistle frame. |
| Calling, card focused | Your lineup plus faint art; their huddle. |
| Calling, formation picked, focus on the Back row | The picked formation, no art. |
| Mouse leaves the grid | Back to the committed state: the picked formation, or the last play if nothing is picked yet. |
| Esc back to a first screen | The last play's whistle frame again. |
| Same call | No Calling state. Both sides break the huddle in Line-up. |
| Public line-up (kickoff, their punt, field goal, kneel, spike) | Both units lined up, no huddle. |
| Lineups missing from the request | Your marks without numbers until the Set. Nothing in the status line, because it isn't an error the player can act on. |
| Card art missing for a (formation, class) pair | The card shows its label and "No diagram for this call", still pickable. The field preview shows the formation only. A test makes this unreachable in shipped data (K2). |
| Compact fallback (small height or large text) | Text rows with personnel notes; the field preview unchanged. |
| Window resized during a preview or a play | Redraw at the same t. Cards reflow. |
| Templates or motion data fail validation | The existing "Game data failed its check: [file]" state, naming the file. |
| Sim error during Line-up | The existing sim error state. Line-up is aborted and nothing is drawn as if snapped. |
| Reduced motion, 2x, skip | As in "Motion". |
| Loading | No new state. Card art is drawn synchronously from data that loads at startup. |
| Permission denied | Not applicable: this feature needs no permission. Storage states are unchanged. |
| Feature-specific | Goal-to-go near the end zone: the defense huddle clamps inside the end line. Their offense at its own 1: the huddle sits in the end zone, above the end line. Two-point try: lined up at the try spot. A turnover play: the settle and the hold as usual, then the possession crossfade at the next dead ball. |

## Accessibility

- **Cards are real buttons** in the labelled menu group.
  - Accessible name: "1, Short pass". For formation and package cards, the personnel follows: "1, Shotgun, 1 RB, 3 WR, 1 TE".
  - Accessible description: the catalog description, which is also shown in the status line for the focused card.
  - The art is aria-hidden, because every fact it carries is in that text.
- **The field preview adds no fact.** It shows your own call and their huddle. The live region doesn't announce the preview, to avoid chatter on every arrow key.
- **Focus:** a 2 px `color.ink` outline, never fill alone. Arrow and Tab orders are as specified. Every card is far larger than 44 by 44 px.
- **Contrast:**
  - Card art: offense 6.5:1 and defense 5.4:1 on paper; defense on paperShade (zones) 4.6:1. All of these pass the 3:1 mark rule.
  - Depth bands and zone fills are not the only cue: zones also have a dashed outline, and bands are named by the card label.
  - Grayscale check on every card type (art-director, X1).
- **Shape before color:** O and X on cards as on the field. Zones are dashed and routes solid.
- **Motion:** reduced motion as specified, following `prefers-reduced-motion` with the in-game override. Nothing flashes. The ball's size change is a slow change, not a flash.
- **Text size:** card labels and personnel lines scale. Compact fallback and the 2-column grid behave as specified.

## Model output: uncertainty, wrong results, correction

- **Cards are intent, not prediction.** No card shows odds, a target, a hole or a result. Pre-snap odds stay out of M2 (M2 design decision 14).
- **When motion and the result disagree, the result wins.** The panel text comes from the engine. If the field ever implies something different (a defender seeming to make a tackle the engine gave to someone else, a ball path toward the wrong receiver), that is a bug, not ambiguity. "Copy details" adds the timeline version hash next to the seed and play number, so the exact play can be replayed and fixed.
- **No answer from the engine:** when a fact is missing (no side, no catch point, no tackler), motion is neutral, as the M2 design says. A carrier with no named tackler decelerates alone. Nobody arrives to "make" the tackle.

## Amendments to the M2 design (docs/specs/m2-playable-game-design.md)

| Where | Was | Now |
|---|---|---|
| Decision 6 | Open: formation before play | Stays, after Run or Pass (decision 2 here). Final unless Joseph changes it. |
| Layout, panel item 4 | "The menu (rows prefixed with their key)" | Rows, or a card grid on the four screen types in "Which screens use cards". Same keys and order. |
| "What counts as a choice" | Rows | A card counts exactly like the row it replaces. |
| Timeline at 1x, 2. Set | Routes faint for under 1 s | Calling preview (state 2), Line-up 450 to 600 ms with the run-off, Set 300 ms. The set art comes from the calls (decision 9). |
| Timeline at 1x, 1. Run-off | The field is still for up to 0.6 s | Runs during the huddle break. |
| Timeline at 1x, 3. Live | `play.seconds` scaled into 2 to 4 s; straight segments, easing at start and stop only | Geometry phase budgets clamped to 1.5 to 4.0 s; curves, acceleration, reaction, pursuit, arcs, cuts, blocks, convergence (decisions 8, 10, 11). |
| Timeline at 1x, 4. Holds | Holds only | The 300 ms settle runs inside the hold. |
| Rule for what may be drawn | Facts and diagram | Adds reaction (pursuit, convergence, settle) as diagram, bound by the 2.5 yd ring and the carrier corridor (Motion, contract 3). |
| Reduced motion (Accessibility) | Final frame held for the whistle hold, no pans, no other holds (amended 2026-11-14) | Also: preview and huddle break cut, and the final frame shows post-settle positions. |
| A4 | Snap to whistle 2 to 4 s | 1.5 to 4 s for scrimmage plays and kicks; kneel 900 ms and spike 700 ms fixed. |
| DESIGN.md Motion, for art-director | "Pre-snap: routes faint under a second"; "straight segments with easing only at start and stop"; "paths stay drawn until the next snap" | Pre-snap states 1 to 4; motion as in this file; paths stay until the Calling state starts. Defender paths drawn only to the read, except named players (decision 13). |
| DESIGN.md Shapes, path lines, for art-director | Implicitly straight | Routes have rounded breaks (fillets); the ball's size grows with height in flight. |

## Art slots for art-director (to log in docs/ASSETS.md, "Planned slots")

New:

| slot | added because |
|---|---|
| `card.formation` | Formation diagram card: alignment, line of scrimmage, personnel line |
| `card.play` | Offense play-art card: routes, run paths, blocks, depth band; no ball |
| `card.package` | Defense package card: base alignment and personnel line; split art for Specials |
| `card.coverage` | Defense play card: alignment, zones, rush arrows, man tethers |
| `card.focus` | Focused or hovered card: 2 px ink outline plus a shaded label line only |
| `card.mark` | 8 px card-thumbnail O and X, 1.5 px stroke, no numbers |
| `art.zone` | Zone shape on coverage cards (paperShade fill, dashed defense outline) |
| `art.depthBand` | Throw depth band on pass cards |
| `art.manTether` | Man-coverage line from a defender to a generic receiver O |
| `field.huddle` | Opponent huddle ring before the snap, no numbers |
| `path.preview` | Your play art at 40% on your lineup (states 2 to 4) |

Revise:

| slot | change |
|---|---|
| `ball` | Scale with height in flight (apex values in Motion); scale 1 at rest |
| `path.offenseRoute` | Rounded breaks; dense polyline from keys; arrowhead at the mark's edge, as now |
| `path.defenseRoute` | Drawn only to the read, except named players |
| `hud.playMenu`, `hud.playMenu.selected` | Card grid on four screen types; text rows elsewhere and in compact fallback |

Checks for art-director at review:
- every card type in grayscale and the three simulations;
- the huddle at 1024x600 with no mark overlap;
- the depth band against zones on the same card style (both use paperShade, so they must stay on different card types).

## Existing tests that change

None is weakened. Each change follows a rule that moved.

| Test | Change | Why |
|---|---|---|
| timeline.test.ts, `checkPlay` A4 | The bounds read the new `liveMinMs` 1500 and `liveMaxMs` 4000 from data. Kneel and spike are checked against their fixed lengths. | Decision 11 |
| timeline.test.ts, A3 "diagram marks touching the ball" | Threshold from 1 yd to the 2.5 yd ring, and the corridor check added | Contract 3 is stronger |
| timeline.test.ts, A1 purity | Unchanged. It now also covers the motion builder and `playArt` (no Rng, no DOM, no `Math.random`). | |
| art.test.ts, "the line is at least 19 px" | Samples at `tl.snapAt`, not `t = 0`, because the opponent starts in the huddle. | State 2 |
| art.test.ts, "OL use the block tick" (a regex on field.ts source) | Becomes a behaviour test on the drawn primitives: OL path ends are `block`, others `arrow`. | The source regex breaks on any refactor and tests text, not drawing. |
| art.test.ts, `numberShown` | Adds the `lineup` phase: opponent numbers hidden in the huddle, shown from the Set. | State 2 |
| art.test.ts, "paths end at the mark's edge" | Unchanged on dense keys. | |
| layout.test.ts, `parseTemplates` "malformed file" | Extended to the new template keys and to motion.json. | New data |
| layout.test.ts, "every preset has a drop" | Also: every zone preset has zones and every man preset has man targets. | New data |
| menu.test.ts | Unchanged: the menu state machine doesn't change (decision 1). | |
| messages.test.ts (F5) | Also asserts `lineups` holds only the human team's players. | Need 1 |

## Acceptance criteria

These add to the M2 design's criteria. A2, A3 and A4 are amended as above.

| # | Criterion | How it fails |
|---|---|---|
| K1 | The Formation, Run, Pass, Package and the four defense play screens render as cards with art. Keys, order, off-row behaviour and keystroke counts match today's rows (menu.test.ts passes unchanged). | Different keys or counts. |
| K2 | `playArt` returns art for every formation and class in the catalog and every defense preset. Shipped data never hits "No diagram". | A missing pair. |
| K3 | Card art primitives never include a ball, a ball path or a highlighted player. Pass cards' depth band matches the class definition in MENUS.md. Outside run forks to both edges. | A ball, a target, or a wrong band. |
| K4 | Arrows, Enter, Tab and mouse hover and click work as in the input table. Focus moves the field preview on the next frame. | Missing or late. |
| K5 | At 1024x600 and 1280x720 at 100% text, no call screen scrolls. At 150% or more, compact fallback or the 2-column grid applies, and nothing truncates. | Scroll at 100%, or truncation. |
| P1 | **No leak before the snap.** For one human call, building frames with every possible opponent call gives identical opponent positions for every t before Line-up starts. Their positions until then come only from the huddle template and the layout. | Any dependence on their call. |
| P2 | The Calling-state lineup positions equal the timeline's set positions for the same formation. When `lineups` is present, the player ids equal the engine's `onField` at the snap, over every call of 12 simulated games. | Mismatch. |
| P3 | **No result leak at the set.** Two events with the same calls and different results draw identical frames for every t before the snap. | Different preview. |
| M1 | Anchors: the ball is at `end.spot` at the whistle; the holder and the tackler are at the ball at the whistle; the ball leaves the QB at the throw time; the receiver or interceptor is within 0.5 yd of the ball at catch time. These hold over every play of 1,000 simulated games (extends A2). | Any miss. |
| M2 | Easing: every mark starts and ends at rest. Between consecutive 25 ms keys, the speed change stays within the group's top speed divided by its accel time (with 10% tolerance), except at the snap, the catch and contact, where the motion builder lists the events. | A jump. |
| M3 | Stagger: on every scrimmage play, mark start times follow the reaction table plus offsets, and there are at least 4 distinct start times. | All start together. |
| M4 | Breaks: at over 50% of top speed, no mark turns more than the turn rate between keys. Sharp breaks happen at 55% speed or less. | A hard corner at speed. |
| M5 | Pursuit: no diagram defender comes within 2.5 yd of the ball, or into the carrier corridor, at any time after the snap window. After the read, at least half of the diagram defenders end the play closer to the ball than they were at the read. | Touching, blocking a lane, or ignoring the ball. |
| M6 | Blocks: engaged OL-DL pairs stay within contact distance from 200 ms after the snap until release. No DL ends behind the OL he faced (existing test). | A beaten or floating block. |
| M7 | Settle: from the whistle to 300 ms after, the ball, holder and tackler don't move. Every other mark's speed falls monotonically to 0, and it moves at most 1.5 yd. | A move after the whistle. |
| M8 | Ball scale is 1 at rest, peaks at mid-flight no higher than the table, and changes only during flight, fumbles and kicks. | Scale outside flight. |
| M9 | Live time is 1.5 to 4.0 s at 1x (kneel and spike fixed). At 2x every phase is half, including line-up, set, settle and hold. Under skip and reduced motion, only the final post-settle frame shows, and preview glides and the huddle break cut (extends A4 and X4). | Out of range, or any tween under reduced motion. |
| M10 | Defender paths drawn after the whistle end at the read, except for named players. Their paths are complete. | Pursuit drawn, or a named path cut short. |
| M11 | `timeline()` takes 20 ms or less per play on Joseph's machine, with the median and p95 over 1,000 plays recorded in PERF.md. The snap still starts within 100 ms of the last key (C1). | Over budget. |
| G2 | Joseph plays at least 20 plays at 1x and 2x and says whether it still reads like a simulation. If it does, the moment is logged in the playtest log. | Not run. |

## Open decisions for Joseph

1. **Their pre-snap look.** My recommendation is (a): they stay in the huddle until after your call, then line up and snap.
   - Option (b): their real alignment shows before you call.
   - (b) changes gameplay. You would read their front and coverage, which the AI can't do to you, and the natural next step would be audibles (not in M2).
   - (b) also needs the AI to commit its call before yours and relaxes engine criterion E6.
2. **A snap step.** Today the last key snaps. A console-style "at the line, press Space to snap" step adds a key to every play.
   - It only earns that key if you pick 1(b), because there would be something new to read at the line. With (a) I recommend no snap step.
3. **Formation first.** Keep Run or Pass, then Formation, then play (recommended, same keys as today). The alternative is formation first, then a Runs page and a Passes page, which is the console order at the cost of one extra step on some calls.
4. **Ask-first approval: your lineups in the call request** (Need 1). This is a small additive change to a shared type, so your numbered players can line up before the snap. Without it, your marks show no numbers until the Set.

## Final and open

Final: decisions 1 to 13, the card screens and inputs, pre-snap states 1 to 5 with the huddle (pending Open decision 1), the motion contract, the 2x and reduced-motion rules, the states, the accessibility baseline, and the test changes.

Open:
- The four decisions above (Joseph).
- Every number in "Motion" and the card sizes (playtest, art-director).
- The new and revised art slots (art-director review against DESIGN.md).

## Resolved (Joseph, question dialog, 2026-11-14)

1. Pre-snap look: the opponent stays in the huddle until the player's last key, then lines up in its real alignment and snaps. This is the designer's recommendation. E6 holds, and there is no Space-to-snap step (open decision 2 lapses).
2. Call order: formation first. Offense picks a formation card, then a play card from that formation, with run and pass plays on one play screen or split by the 7-choice rule. Defense picks its front, then its play. This replaces "the order stays Run or Pass, then Formation, then play". The builder amends the engine's request screens so the order is formation first. Outcomes stay byte-identical: only the order the same final call is assembled in changes.
3. Lineups in the call request: approved, as a shared type change. The request carries the human side's own lineup only, never the opponent's.

Lead: the set-preview leak the designer found (field.ts skips the preview for the mark the result names) is fixed as part of this build (P3).

## Amended (Joseph, 2026-11-14): all 22 players move as in a real play

Joseph: "all players on the field should move at the same time as if a real play". From the snap, every one of the 22 marks moves, and nobody stands still while the play runs:
- The line blocks and rushes.
- Receivers run routes.
- Backs run, block or check down.
- Linebackers read, then flow or drop.
- Defensive backs backpedal, turn and cover.
- Everyone off the ball pursues the ball carrier once the ball is caught or handed off.
Staggered starts mean reaction time only, at most 150 ms after the snap for any player. Unnamed players' motion is drawing only: it still obeys the 2.5-yard ring and lane rule, and never implies a different result. This replaces any reading of "staggered starts" that leaves players idle.

## Amended (Joseph, 2026-11-14): player ratings on the field, hover for detail

Joseph: "each player should have a rating on them that i can hover over to see more stats about that play. same with the defense".
- Every mark on both sides can show the player's key rating for his position, beside his jersey number. Use the rating the position is judged on (for example Speed for a WR, Pass Rush for a DL), from the player's card, before the home-field shift. A field setting turns the rating labels on or off, and they are on by default. The number-collision rule still applies; when space is short, the rating hides before the number does.
- Hovering a mark (mouse), or focusing it (keyboard: a key cycles marks, Enter or Esc closes), opens a card with:
  - the player's name, number and position;
  - every rating on his card, with its league rank where `ratingRanks` provides one;
  - what he did on this play: only roles the engine credited (carrier, passer, target, tackler, sacker, interceptor, fouler and so on), with the yards from the result. A player with no credited role reads "No recorded stat on this play". The card never invents per-play stats the engine didn't decide;
  - his game totals so far, from the player box score.
- This works the same for offense and defense, at the set, during the play (it pauses the animation while the card is open) and at the whistle.
- Accessibility: the card is reachable without a mouse, is announced to screen readers, and stays legible at 200% text.
- Tests: every mark has a reachable card. A card's play section lists exactly the roles in `detail.participants` for that player, and no others. The ratings shown equal the card ratings.

## Amended (Joseph, 2026-11-14): full-screen field, menus over it

Joseph: "the field can be the full screen and the menu can appear over it since they happened at different times".
- The field takes the whole window, under the top bar. There is no fixed side panel any more.
- While you call (formation, play and other decision screens), the menu appears as an overlay panel over part of the field. It is translucent paper over the field, and it never covers the line of scrimmage, the line to gain, or your lineup. Place it on the side away from the ball, or let it collapse, so the pre-snap lineup stays visible.
- When you confirm the last key, the overlay closes and the play runs on the full field.
- At the whistle, the result line, the why line and the next call screen appear in the overlay again. The details view, box score and player cards are overlays too. Esc closes the top overlay.
- The HUD top bar stays.
- The 7-choice limit, the keys and the accessibility rules are unchanged. Overlay text keeps 4.5:1 contrast over the field, so use an opaque enough paper backing. Focus moves into the overlay when it opens and back when it closes.
- At small windows the overlay may cover more of the field, but the "Make the window larger" floor is lowered wherever the field still fits.
- Layout tests change from the two-column table to the overlay rules: the overlay never covers the line of scrimmage, the line to gain or your lineup at the set; no overlay shows during the live play; focus order holds.

## Revision 2026-11-14: real routes and slower pace

Status: draft, for build after Joseph confirms the schema change (R-Open 1). Amends "Motion" and "Data and modules" above where they conflict. Everything else in this file stands. Every template and number in this section is **designed, not fitted**. Nothing here is derived from tracking data, and none of it may be called data-derived.

### Problem

Joseph (playtest, 2026-11-14): "the movement of the players is still odd. everything moves in a linear fashion. it should represent real plays. maybe slow it down a little."

What I verified in the code and data:

1. **Every player of a position runs the same route.** `templates.json` `routes` is keyed by play class and position group, and `waypoints()` (art.ts) mirrors one list toward the middle. On a deep pass every WR runs `[0, 26]`, one straight segment, so the whole field moves in parallel lines. Short and intermediate have two points, but both WRs still make the same break.
2. **One-segment routes have nothing to curve.** `fillet()` (motion.ts) only rounds interior points. `drive()` ramps speed at the two ends only.
3. **Routes are stretched to fill time.** `diagramKeys()` (timeline.ts) runs every unnamed route over `max(read, natural)`. When the route is short and the read is late, he jogs the whole route at one slow, even speed. That even speed is the "linear" look as much as the straight lines are.
4. **Runs are flat too.** `lineContact.run` is `[0, 0.3]` for every OL, with no lateral step. Every WR runs `[1, 4]` and stops. The outside run stretches toward the RB's own side (`rb0.x <= MID_X`, timeline.ts line 381), not toward the engine's `runLocation`, so a shotgun outside run to the right goes left first and then cuts all the way across. That is a bug, and this revision fixes it.
5. **Defense is one straight leg each.** Zone defenders go straight to their zone centre and man defenders go straight to a fixed spot 4 yd off the generic receiver. `drops` are single points. There is no backpedal, no read step, no rotation, and the DL rush straight ahead.
6. **The pace runs faster than real.** Top speeds are 15 yd/s for WR, RB, CB and S, against real top speeds that I believe are about 10 to 11 yd/s. That number is **unverified**: [gap: primary source, NFL Next Gen Stats ball-carrier top speeds, nextgenstats.nfl.com]. I could not open a primary source in this session, so the new speeds below are designed values toward that range, not cited facts. The break slowdowns (0.55 and 0.85) are hard-coded in motion.ts line 90, which breaks the rule that tuning lives in data.

### User and assumption

Same user as above: Joseph and players like him, who know football and have watched real plays from the all-22 or a broadcast. The assumption that carries this revision: **"real" means recognisable concepts (receivers on one play doing different, complementary things, with a plant at each break), not biomechanics.** Test: G3 below. Joseph watches 20 plays at 1x and names any route or movement that still looks wrong. If he says "linear" again, ask which player and which moment.

### Decisions

**Term: "the read" (amended 2026-11-15).** In this revision, "the read" means the **throw** on every pass play (completion, incompletion or interception) and the **handoff** on handoff runs. On a QB sneak it is the code's sneak read (60% of his travel to the line), and on a scramble it is the QB crossing the line. It is never the catch. The code's `plan.read` in timeline.ts is different: it is the throw on incompletions but the **catch** on completions and interceptions (timeline.ts, the complete and interception branches), and pursuit starts there. Every R-C criterion below uses this revision's read (the throw or the handoff), computed from the timeline's throw time and `handoffMs`, not from `plan.read`. M5 and M10 keep `plan.read` unchanged. The lead settled this on 2026-11-15 (R-Open 7, closed): `plan.read` stays as the catch on completions and interceptions, and the "Motion" text now says so.

R1. **Routes are keyed by receiver role, not by position.** The role is the receiver's alignment, numbered the way coaches number them: on each side, eligible receivers (WR and TE) are counted from the sideline in. #1 is the widest. The **strong side** is the side with more receivers. On a tie it is the side with more TEs, and on a second tie it is the offense's right. Roles are `s1`, `s2`, `s3` (strong) and `w1`, `w2`, `w3` (weak). Backs, the QB and linemen keep position keys. Why: this is how a concept gives each receiver a different job, and it mirrors itself to the formation with no per-formation tables. Rejected: hand-written routes per formation and class (25 tables that drift apart). Rejected: picking route variants at random or by seed, because the UI has no randomness (contract 4) and because different art for the same call suggests a choice that changes nothing (decision 3). Final.

Roles in shipped formations (derived by the rule above, and a test asserts them):

| Formation | Strong side | s1 | s2 | s3 | w1 | w2 |
|---|---|---|---|---|---|---|
| shotgun | left (2-2 tie, TE side) | WR1 | TE1 | | WR2 | WR3 |
| underCenter | right (2-2, TE tie, right) | WR2 | TE2 | | WR1 | TE1 |
| pistol | right (2-2 tie, TE side) | WR2 | TE1 | | WR1 | WR3 |
| empty | left (3-2) | WR1 | WR3 | TE1 | WR2 | WR4 |
| heavy | right (2-1) | TE3 | TE2 | | TE1 | |

R2. **One concept per pass class.** Every role gets its own route, with a stem, a break and a finish, and the routes complement each other. The engine still picks the target. The concept never names one, and every route is drawn the same way. Final in structure. Routes are open to playtest.

R3. **Each template states its own mirror axis.** `in` means toward the middle of the field, as today, and is used for receivers and pass-protection linemen. `strong` means toward the strong side, for backs and the QB on passes and for the play-action fake. `play` means toward the run's play side, for run blocking, the run QB carry-out and the defense's run read step. The play side is the side of the engine's `runLocation`. When `runLocation` is middle or missing, it is the strong side. Nothing about the play side is ever taken from the end spot. Final.

R4. **Cards and the set preview draw `play`-axis templates with the lateral part removed.** The play side is the engine's decision, so a card can't know it, the same reason outside-run art forks (decision 4). The card shows each blocker's step up to its contact depth. From the snap, the live play adds the lateral step toward the engine's side. Coverage cards also leave out the defense's read step, which depends on the offense's call. Everything else on a card is the same drawing as the field (decision 5). Rejected: drawing runs to the strong side on cards, because it would promise a side the engine doesn't. Final.

R5. **Routes run at their own pace, then finish.** No unnamed route is stretched to fill time. A receiver runs his route at `routePace` × top speed. After his last waypoint he does what his `finish` says until the read:
- `sit`: settles and drifts at most `sit.maxYards`, at `sit.pace`, so he never stands frozen (Joseph's "all 22 move" amendment);
- `continue`: keeps the last direction at `continuePace`, and turns upfield along the sideline margin if he reaches it;
- `block`: holds his spot in pass protection and shuffles at most 0.5 yd;
- `stalk`: shadows his assigned defender (R9).

After the read, everyone pursues as today. Why: speed that changes, fast stem then plant then finish, is what reads as a person running a route. Final.

R6. **A visible plant at every break.** Before each fillet, speed ramps down over `plantYards` to `sharpPace` (a break over `sharpDeg`) or `roundPace`, holds through the arc, then ramps back up over `reaccelYards`. The numbers move from code into `motion.json`. Final in structure. Values are open to playtest.

R7. **The target leaves his template at the throw, never before** (amended 2026-11-15). The target runs his template exactly until the throw (code review: decision 9 and P3 forbid an earlier departure), then curves to the catch point and arrives at catch time. This replaces both "until its last break" and the first draft of R7 ("the template point nearest the catch point"). Why: on a multi-break route, "the last break" can be a corner pointing away from the ball, and the bend would draw as a hook. Final.

The catch point itself is set by two lead decisions, both designed and display only, both in docs/DECISIONS.md (2026-11-15):
- **"Neutral catch depth when the engine gives no air yards".** With no `airYards`, which is every completion today, the catch is at the class's `passDepth` past the line, capped at the gain and kept between the line and the dead spot.
- **"Neutral catch x inside the engine's pass third".** The catch x is the point of the engine's `passLocation` third nearest the target's template position at the throw, or the third's nearest edge. With no `passLocation`, which is every completion today, it is his x at the throw, inside the sideline margin.

These replace the air-yards catch point that the first draft's worked examples assumed. The worked live times below now use the neutral depth.

R8. **The throw waits for the route, up to a limit.** Throw time = max(drop end + hitch, the target's arrival at natural pace minus flight time), with the wait capped at `throwHold.maxMs` after the drop end. Past the cap the target speeds up, as the existing "speed rises with no cap" rule allows. Why: at real speeds a deep route takes about 3 s, and throwing at the 0.9 s drop end would force the receiver to run 15 yd/s. The engine gives no throw time in ms, so this changes no fact (decision 10). Sacks keep their own timing. Final.

R9. **Defense behaviours, all from the calls only before the read:**
- **Read step.** A non-rushing LB, S or CB first takes a short step from `readStep[offense family]` at a reduced pace (downhill and toward the play side on runs, a short hop then the drop on passes, a bite toward the fake on play action), then runs his drop.
- **Backpedal then break.** Zone and man CBs, and two-high safeties whose landmark is deep, open with a `pace` 0.55 pedal segment, then break at an angle to their landmark at full pace. A safety whose landmark is under (the down safety in a rotation) skips the pedal and goes straight to it.
- **Zone sink.** After reaching his landmark, a zone defender drifts toward the nearest receiver's *template* position, staying inside his zone rect and at most `zoneDrift.maxYards` from the landmark.
- **Man trail.** A man defender is assigned the receiver nearest his `manTargets` spot at the set. He trails that receiver's *template* route `man.lagMs` behind, with `man.cushionYards` of cushion (`pressCushionYards` in blitz presets).
- **Safety rotation.** baseCover3, nickelCover3 and nickelCover1 now align two-high at the set (their S1 and S2 entries in `presetAlignment` are deleted). At the snap, S1 rotates to the deep middle and S2 spins down to his assignment. nickelCover1 gains `zones.nickelCover1.S1 = [-9, 12, 9, 24, "deep"]`, the same deep middle as Cover 3, so its free safety has a landmark to rotate to; today he only backpedals straight. Blitz presets and runStuff keep their current alignment.
- **Edge rush arc.** The outermost DL on each side (`DLE`) rushes on an arc outside the tackle, and the tackle (`OLT`, the outermost OL each side) kick-slides out to meet him. Interior DL rush straight. Blitzing LBs take a slight arc through the gap.
- **Stalk targets.** On runs and screens, a WR's assigned defender is the nearest CB or S at the set on his side. If that defender is a named player, the WR releases and pursues instead, so a block never sits in the tackler's path.

Before the read, nothing in the defense depends on the target, the catch point or the result, only on the two calls and (on runs) the play side. Why: a defender drifting toward the real target before the throw would tell the player who gets the ball. Final.

R10. **Run game:**
- **Line.** OL and TE take a zone step toward the play side: inside run 1.0 yd lateral, outside run 1.8 yd, QB sneak 0. DL mirror the step so the pair stays in contact, and engaged pairs drift together by `runDrift[leaf]`. Nobody is drawn winning a block (unchanged).
- **Mesh.** QB and RB meet at a `mesh` point from data (play side, depth off the ball) at `handoffMs`.
- **QB.** After the handoff he carries out a fake away from the play side.
- **Outside run.** The carrier stretches toward the play side (the bug fix in Problem 4), then turns upfield on the existing 2 yd radius.
- **WRs.** They stalk: a 3 yd release, then they shadow a point at `stalk.contactYards` from their defender, `stalk.lagMs` behind his motion. While the defender runs at top speed the lag opens the gap by about his speed × the lag (1.6 yd at current values), and R-C8 allows for it.

Final in structure. Values are open.

R11. **Slower pace, real-ish speeds.** The new numbers are in the table below. Accel ramps are about twice as long. The live clamp rises to 1.8 to 7.0 s, so long plays are no longer compressed. 2x and skip are unchanged: 2x is the same timeline at double rate, and skip shows the final frame. Kneel 900 ms and spike 700 ms stay fixed. Open to playtest.

Not done, on purpose:
- No rating-scaled speed (decision 12 stands).
- No facing glyph for the backpedal: marks stay O and X, and the backpedal reads as a slow segment followed by an angled break.
- No change to kick coverage or return lanes (R-Open 4): Joseph's note was about scrimmage plays.
- No engine change.

### Route concepts (designed)

Units: `[in, up]` yards from the alignment, where `up` is upfield for the offense and away from the line for the defense. "pause" means a sit of that many ms at that waypoint. "Band" is the class's depth band (decision 4). Sideline and end-line clamps are under States.

| Class (concept) | s1 | s2 | s3 | w1 | w2 | RB (axis strong) | QB (axis strong) |
|---|---|---|---|---|---|---|---|
| shortPass (slant-flat strong, hitch-out weak) | slant `[0,3] [5,8]` continue | flat `[-1,2] [-7,4]` continue | stick `[0,5] [-1,6]` sit | hitch `[0,6] [0.8,5]` sit | speed out `[0,2.5] [-4,3]` continue | swing weak `[-2,-0.5] [-6,1.5] [-8,4]` continue | 3-step `[0,-1.5]` sit |
| intermediatePass (dig-curl strong, comeback-in weak) | dig `[-0.5,4] [0,14] [7,14.5]` continue | curl `[0,11] [0.8,9.5]` sit | shallow `[0,2] [6,4] [14,5]` continue | comeback `[0,13] [-3,11.5]` sit | square-in `[0,10] [6,10.5]` continue | check-release `[1,0.5] pause 600, [-4,2]` sit | `[0,-2]` sit |
| deepPass (go + seam-post strong, Mills weak) | go `[-1,2] [-1.5,30]` continue | seam-post `[0,12] [5,22]` continue (a straight seam stem, then a 27-degree bend to the post; amended 2026-11-15) | hook outlet `[0,10] [0.8,8.5]` sit | post `[0,12] [6,24]` continue | dig `[0,15] [7,15.5]` continue | pass pro `[1,1]` block | `[0,-3] [0,-2.5]` (drop, step up) sit |
| screenPass (RB slow screen strong, clear-outs weak) | stalk `[0,4]` stalk | bubble `[-1,-1] [-4,0]` sit; TE (`s2:TE`) arc block `[-2,2]` stalk | stalk `[-2,3]` stalk | go clear `[-1,2] [-1.5,18]` continue | dig clear `[0,8] [5,9]` continue | screen `[1,0.5] pause 500, [5,-0.5]` sit | drift `[0,-3]` sit |
| playAction (run fake strong, boot weak, flood) | deep over `[0,6] [14,16]` continue | TE leak `[0,1] pause 250, [6,3] [14,5]` continue | dig `[0,10] [6,10.5]` continue | go clear `[-1,2] [-1.5,24]` continue | sail `[0,7] [-5,12]` continue | fake and fill `[2,1.5] [3,3]` block | fake `[1,-0.5] pause 150`, boot `[-5,-3]` sit |

Runs (axis `play` for line, TE and QB, so positive is toward the play side):

| Leaf | OL and TE step (`lineContact[leaf]`) | DL (`lineContact[leaf]`) | TE (`routes[leaf].TE`) | WR | RB not carrying | QB (carry-out from the mesh) | `mesh` [play, depth] |
|---|---|---|---|---|---|---|---|
| insideRun | `[1.0, 0.3]`, drift 1.0 | `[1.0, -0.3]` | `[1.2, 0.8]` block | stalk `[0,3]` stalk | | `[-3.5, -1.5]` sit | `[1.0, 4.5]` |
| outsideRun | `[1.8, 0.2]`, drift 1.5 | `[1.8, -0.2]` | reach `[2, 0.5] [3, 1.5]` block | stalk `[0,3]` stalk | | `[-3.5, -1.5]` sit | `[2.5, 4.5]` |
| qbSneak | `[0, 0.3]`, drift 0 | `[0, -0.3]` | `[0, 0.5]` block | stalk `[0,3]` stalk | push `[0, 1.5]` block | carrier (fact) | none |

Pass line (`lineContact`, axis `in`):
- `pass.OL` stays `[0,-1.5]`. `pass.OLT` kick-slide `[-1.2,-1.8]`. `pass.DL` stays `[0,-2.1]`. `pass.DLE` arc `[-1.5,-0.5] [-1.7,-2.1]`.
- `screenPass.OL`: `[0,-1] pause 400, [4,1.5]` (axis strong; interior linemen release into a convoy). `screenPass.OLT`: `[0,-1.5]` (they stay in).
- `screenPass.DL`: `[0,-2.6] [0,-4]`, to the ring around the QB, never closer.
- `playAction.OL` and `.OLT`: `[0.8,1] [0.8,0.6]` (axis strong, the run fake).

Defense (`readStep`, axis `play` on runs and `strong` on play action; the pedal segments go in `drops`):

| | LB | S | CB |
|---|---|---|---|
| readStep.run | `[0,-0.8]` pace 0.5, `[1.5,-1.5]` pace 0.6 | `[0,-1]` pace 0.5 | `[0,1.5]` pace 0.5 |
| readStep.pass | `[0,-0.5]` pace 0.4 | none | none |
| readStep.playAction | `[0.5,-1.5]` pace 0.6 (bite) | `[0,-1]` pace 0.5 | none |
| drops.zone (before the landmark) | none | two-high: `[0,2]` pace 0.55 | `[0,3]` pace 0.55 |
| drops.man (before the trail) | none | none | `[0,1.5]` pace 0.55 |
| drops.blitz | arc `[0.8,-2] [0.5,-6]` | as today | as today |

### Pace: `data/ui/motion.json` (designed starting values)

| Key | Was | Now |
|---|---|---|
| `speed` WR, CB | 15 | 10.5 |
| `speed` RB, S | 15 | 10 |
| `speed` TE, LB | 13 | 9.5 |
| `speed` QB | 11 | 8.5 |
| `speed` OL, DL | 6 | 5 |
| `speed` K, P | 10 | 8 |
| `accelMs` WR, RB, CB, S | 300 | 650 |
| `accelMs` TE, LB | 300 | 600 |
| `accelMs` QB, K, P | 250 | 450 |
| `accelMs` OL, DL | 150 | 300 |
| `decelMs` | 250 | 350 |
| `dropMs` short, intermediate, deep, screen, play action | 450, 700, 900, 800, 950 | 600, 1250, 1700, 1100, 1400 (intermediate and deep revised 2026-11-16, were 950 and 1250: see "Revision 2026-11-16: deeper drops, shorter holds") |
| `handoffMs` | 380 | 550 |
| `flight` baseMs, perYardMs, minMs, maxMs | 220, 14, 300, 1000 | 250, 22, 350, 1500 |
| `live` minMs, maxMs | 1500, 4000 | 1800, 7000 (maxMs 14000 since 2026-11-16) |
| `startMs`, `maxStartMs` 150, `snapMs`, kicks, `preSnap`, `settleMs`, holds | | unchanged |

New keys:
- `routePace` 0.9, `continuePace` 0.75
- `fillet.roundPace` 0.8, `fillet.sharpPace` 0.45, `fillet.plantYards` 1.2, `fillet.reaccelYards` 2.0
- `sit` {pace 0.25, maxYards 1.0}
- `throwHold.maxMs` 1200, and per class `throwHold.leafMaxMs` {shortPass 600, screenPass 600, playAction 600, intermediatePass 900, deepPass 1250} (revised 2026-11-16, see "Revision 2026-11-16: deeper drops, shorter holds")
- `man` {cushionYards 1.5, pressCushionYards 1.0, lagMs 150}
- `zoneDrift` {maxYards 2.5, pace 0.5}
- `stalk` {contactYards 1.4, lagMs 150}
- `runDrift` {insideRun 1.0, outsideRun 1.5, qbSneak 0}
- `fakeMs` 450 (the play-action fake time, now data)
- `sidelineMarginYards` 1.5

Worked live times at 1x, for the engineer's sanity check:

| Play | Live, about |
|---|---|
| Inside run +4 | 550 handoff + 850 carry + 300 converge = 1700, floored to 1800 |
| Short pass, neutral depth 6 + 4 after the catch | catch at 1250 (slant arrival), + 400 + 300 = 1950 |
| Deep pass, neutral depth 28 + 5 after the catch | throw about 2530 (hold capped), catch about 3400, + 500 + 300 = 4200 |
| Sack, intermediate | 950 + 600 + 300 = 1850 (1250 + 600 + 300 = 2150 after the 2026-11-16 revision) |
| 60-yard touchdown run | about 7100, compressed 2% to 7000 (uncompressed since the 2026-11-16 cap of 14 s) |

**Revision 2026-11-29 (Joseph's ruling): the onside hang is 675 ms.** This amends the Pace table's "kicks unchanged" for one key, and R-C13's pin. Joseph approved the lead's recommendation, to raise `onsideMs` to about 650 ms, on 2026-11-29 ("Yes, go ahead"; docs/DECISIONS.md, "CI motion rulings"). 675 is the value this revision chose within that recommendation, for the reason below, and the lead confirms it. Designed, display only. It is a value change in an existing key, with no schema change and no code change.

- **Problem.** On the two onside fixtures the recoverer can't run his leg to the landing inside `kickoff.onsideMs` 600 within N1. The lead measured these on the leg counted as anchor-demanded: ONSIDE_KICKERS OLB1 peaks at 21.20 yd/s against the leg's cap of 21.06 (1.25 x its mean), and ONSIDE_RECEIVERS XWR1 peaks at 44.64 against 43.42.
- **Decision.** `motion.json` `kickoff.onsideMs` is 675 (was 600). The ball still lands at `approachMs` + `onsideMs`, and his leg still ends there.
- **Why 675 and not 650.** On that leg, N1's cap is 1.25 x the leg's own mean. A longer hang lowers the mean along with the peak, so the gap closes only through the share of the leg he spends speeding up. Today's peak / mean is 1.258 for OLB1 and 1.285 for XWR1, against 1.25. If he speeds up at a fixed acceleration, that excess falls with the square of the leg's length. XWR1 then needs a leg 5.3% longer. That is 632 ms if his leg starts at the kick, or 652 ms if it starts at his own start after the snap (about 30 ms). OLB1 needs about 608 to 611 ms. 650 doesn't clear the second reading for XWR1, and 675 clears both by 23 ms or more. These estimates come from two numbers, not from a run, and OK-C1 measures them. If 675 fails OK-C1, the engineer reports the measured peaks to the lead and doesn't pick another value.
- **What changes.** Every onside kick's keys after the kick, and its raw live time, which grows by 75 ms. KR8 pins onside kicks, so their KR8 entries change by design. They go into the KR8 recapture listed by count (see "Revision 2026-11-29" under KR8). No other play changes.
- **Not this ruling's gate.** The other KR1 entries on these two fixtures have their own causes: OK1's N1 and N4 (the kick legs, motion-diagnosis-2026-11-28.md, A1), the N5 "moving" shares on OLB1 and XWR1, and N3 OCB1/CB3 (see the N3 revision under N1 to N7). The engineer reports whether this change moves them.

| # | Pass | Fail |
|---|---|---|
| OK-C1 | On ONSIDE_KICKERS and ONSIDE_RECEIVERS, KR1's N1 reports no entry for the recoverer (OLB1, XWR1). For margin, his peak on his leg to the landing is at most 0.98 x that leg's cap (1.25 x its mean). N1 itself is unchanged. | An N1 entry for either, or a peak within 2% of the cap. |
| OK-C2 | R-C13's pin changes. In routes-pace.spec.test.ts, "the values the table keeps unchanged", the `motion.kickoff` deep-equal (near line 1765) reads `onsideMs: 675`. Every other kickoff value stays as it is. kickoff-return.spec's check of the kickoff key list is unchanged. | The old value, or any other kickoff value changed. |
| OK-C3 | Every timeline that is not an onside kick is identical, key for key, before and after, over ALL_FIXTURES, the kickoff fixtures and app games seeds 1 to 50. | Any other play changes. |

### Schema change (ask first: Joseph to confirm)

`data/ui/templates.json`, version 1 to 2:
1. **A route value can be an object** `{ "pts": [...], "finish": "sit"|"continue"|"block"|"stalk", "axis": "in"|"strong"|"play" }`. A bare array still means `{ finish: "sit", axis: "in" }`, so the existing entries stay valid.
2. **A waypoint can be an object** `{ "p": [in, up], "pauseMs"?: n, "pace"?: f }` as well as a pair.
3. **The `routes[class]` lookup chain** is `role:position` (for example `s2:TE`), then the role (`s1` to `w3`), then the position. The shared `routes.run` key splits into `insideRun`, `outsideRun` and `qbSneak`, and `routeKey()` returns the leaf.
4. **`lineContact`** gains per-leaf keys (`insideRun`, `outsideRun`, `qbSneak`, `screenPass`, `playAction`) that fall back to the family keys, plus the `OLT` and `DLE` position keys.
5. **New top-level keys:** `readStep` (by offense family, then position) and `mesh` (by run leaf).
6. **Data removal, not schema:**
   - `routes.*.OL` entries go: they are dead today, since both art.ts and timeline.ts read `lineContact` for linemen.
   - The S1 and S2 `presetAlignment` entries for baseCover3, nickelCover3 and nickelCover1 go (the safety rotation). This replaces "Cover 3 and Cover 1 are single-high with a rotated safety" in "Data and modules".
   - Added: `zones.nickelCover1.S1` deep middle (R9). This is a new entry in an existing map, not a schema change.

`data/ui/motion.json`, version 1 to 2: the new required keys listed above. `parseMotion` validates them.

Possibly: `templates.json` `timing.liveMinMs` and `timing.liveMaxMs` (2000 and 4000) look like leftovers from before `motion.json`. The engineer confirms whether anything still reads them. If nothing does, they are removed in this change, which is also a schema change (R-Open 5).

No change to `packages/sim`, the PlayResult, `data/engine` or any engine type.

### Hard rules kept

- **Fact anchors fixed (decision 10).** Throw time and target path are timeline choices between anchors, never facts. The ball is at `end.spot`, the holder and tackler are at the ball, the catch is at the catch point.
- **No reveal (decisions 4 and 9, P3).** Cards draw every route alike, with no ball, no target and no side (R4). Before the read, defense motion depends on the calls and the run side only (R9, criterion R-C9).
- **Card art equals field routes (decision 5),** except the two documented omissions in R4.
- **Data, not code:** every route, step and speed is in JSON, including the break paces that are hard-coded today.
- **At most seven choices per screen:** this revision touches no menu.
- **No engine changes.**

### States

| State | Behaviour |
|---|---|
| A formation lacks a role (heavy has no w2 or s3) | That role's template is unused. No fallback is needed. |
| A mark resolves no template | Unreachable in shipped data (R-C1). At runtime: the existing check-down default. `timeline()` adds a warning naming the file and key to `tl.warnings`, and the app logs each distinct warning once per session. Nothing appears on screen. |
| A route would cross the sideline | Waypoints clamp to `sidelineMarginYards` inside the line. The break still happens, and a `continue` finish turns upfield along the margin. |
| Goal to go or red zone | Waypoints past the end line minus 1 yd clamp to that depth. A go becomes a fade that sits at the back line. Zones clamp the same way. |
| Run with `runLocation` middle or missing | Play side = strong side. |
| The target is a back in pass pro, or a stalking WR | He leaves his template at the throw (R7), releasing from the block, and arrives at the catch. |
| Screen thrown to the weak side | The convoy has still gone strong, as the call drew it. The ball goes where the engine says. Accepted: the diagram is the call. |
| Stalk defender is named (tackler, interceptor) | The WR releases and pursues instead of shadowing. |
| Sack | Routes run until the sack time, then pursuit as today. |
| Live time clamped (floor or cap) | Uniform scaling as today. R-C9 only applies to unclamped plays. |
| No play, kneel, spike | Unchanged. |
| 2x, skip, reduced motion | Unchanged. The final frame draws the new paths. |
| Template or motion data invalid | The existing "Game data failed its check: [file]" state. |
| Loading, permission denied | Not applicable, as above. |

### Acceptance criteria

These add to K1 to M11. M2, M4 and M9 are amended as noted.

| # | Criterion | How it fails |
|---|---|---|
| R-C1 | For every formation × offense class and every package × preset in the catalog, every mark resolves a template through the lookup chain (extends K2). | A mark with no template. |
| R-C2 | Roles derived by the R1 rule equal the table in R1 for the five shipped formations. Mirroring a formation's alignment left to right swaps the strong side and mirrors every resolved path to within 1e-6 yd. | Wrong role, or asymmetry. |
| R-C3 | In every (formation, pass class) with 2 or more receivers, no two receivers' resolved routes are the same. Compared on a common side, they differ by more than 2 yd at some waypoint, or they have a different waypoint count. | Two identical routes. |
| R-C4 | Every receiver route in short, intermediate, deep and play action has at least 2 waypoints and at least one turn of 20 degrees or more, except a `stalk` or `block` finish. Turns are measured between consecutive segments of the polyline [alignment, waypoint 1, waypoint 2, ...], so the release from the alignment counts. In every (formation, pass class) at least 2 routes reach a point inside the class's depth band. | A one-segment route, or a concept that misses its band. |
| R-C5 (amended 2026-11-15) | **No unnamed receiver's route is stretched.** Split his route at its rests (his start and each `pauseMs` waypoint) into stretches, ending at his last waypoint. Mean speed is not used, because the `accelMs` ramp from rest, the `sharpPace` plant and the `sit` finish pull the mean down on short routes. The bound is on peak speed per stretch, where `top` is his group's `speed`:<br>- stretch polyline 6 yd or longer: peak at least 0.85 × `routePace` × top (8.0 yd/s for a WR at current values);<br>- 2 to 6 yd: peak at least 0.6 × `routePace` × top (5.7 yd/s);<br>- under 2 yd: no bound.<br>**Nobody frozen before the read.** From each mark's start time to the read (the throw or the handoff), every unnamed mark on both sides has speed above 0. `sit` and `block` finishes move at `sit.pace`. The bound applies only in that window. After the read, pursuers may brake to rest at the 2.5 yd ring (contract 3), named players stop at their anchors, and the settle applies (M7). | A jogged route, or a mark frozen before the read. |
| R-C6 (amends M4; amended 2026-11-15) | **Apex.** At each break over `sharpDeg`, speed at the arc apex is at most 1.1 × `sharpPace` × `routePace` × top. Round breaks use `roundPace`.<br>**Plant.** On a long stem (at least L = `plantYards` + 0.5 × `routePace` × top × `accelMs` / 1000 from the previous rest; 4.3 yd for a WR at current values), speed falls monotonically over the `plantYards` before the arc. On a shorter stem he never reaches cruise, so the plant is measured against that stem's own peak: speed at the apex is no higher than the stem's peak, so he never speeds up into the break. That covers the 2.2 yd round-break stem and the 1.4 yd screen stem.<br>**Re-accel.** Speed rises over the `reaccelYards` after the arc, with one exception (lead, 2026-11-15): when the leg after the break is his last one and ends in a `sit` or `block` finish, R5's finish pace wins and the rise isn't required.<br>No pace constant remains in motion.ts. | A corner at speed, a speed-up into a break, or a hard-coded pace. |
| R-C7 (amended 2026-11-15) | Target: from his start to the throw, his path equals his template track (within 0.1 yd). After the throw he reaches the catch point at catch time. The catch point follows the two 2026-11-15 DECISIONS.md entries (neutral catch depth, neutral catch x), not air yards. Throw time follows R8. Over 1,000 simulated games, the target's peak speed is at most 1.15 × top on at least 95% of completions. Report the share in PERF.md. | Hook artefacts, early throws, or sprinting receivers. |
| R-C8 | Runs, at engage end: every OL and inline TE has moved toward the play side by at least 0.7 yd (insideRun) or 1.4 yd (outsideRun), and by at most 0.5 yd on qbSneak. Engaged pairs stay within contact distance (M6). The QB moves at least 2.5 yd away from the play side after the handoff. On an outside run, the carrier's x motion from mesh to line has the sign of the play side. **Stalk (amended 2026-11-15).** Each WR releases at least 2 yd upfield. On plays where his assigned defender is never named, B = `stalk.contactYards` + v × `stalk.lagMs` / 1000 + 0.5 yd, with v the defender's group `speed`: 3.5 yd against a CB at current values. Two checks (amended 2026-11-15):
- **Hold.** The window starts the first time he comes within B and ends at the whistle. In every window of 300 ms or longer, he is within B for at least 60% of it.
- **Approach.** Over all plays with at least 1,000 ms from his release end to the whistle, on at least 80% of them he comes within B before the whistle, or is closer to his defender at the whistle than at his release end.

Why this option: the misses come from how it was measured, not from bad behaviour. The corner starts 7 to 9 yd off and backpedals, and on short runs only about 300 ms are left, so the old window charged the WR for his approach. A window that starts once he has closed tests the stalk itself. The approach check stops a WR who never closes from passing by having no window. Rejected: a new approach phase, which adds code and data for behaviour that the feed-forward in `follow()` already gives. Rejected: dropping short plays alone, because the approach time would still count against him on longer ones. Why B: the 150 ms lag behind a defender at top speed keeps the WR about 1.5 yd back of contact, so contact + 0.3 yd was met only 0 to 21% of the time. If either check misses, that is a FLAG to tune `stalk.lagMs` in data, not to loosen B or the shares. | A flat line, a wrong-way stretch, or a WR who stops or drifts off his man. |
| R-C9 | **No pre-read leak.** Two events with identical calls (and the same play side on runs) but different targets, catch points or results, both unclamped, give identical defender positions at every t from the snap to the read (the throw, or the handoff; not `plan.read`). | Any defender reacting to the target early. |
| R-C10 (amended 2026-11-15) | Defense. "Deep" and "shallow" are yards past the line, and \|x\| is measured from the middle of the field.<br>(a) **Pedal.** Zone and man CBs move at most 0.65 × top over their pedal segment. When the pedal ends before the read, the next segment changes direction by at least 30 degrees. Exempt (lead, 2026-11-15): a man defender trailing a vertical route, meaning one that stays within 15 degrees of straight upfield after its break.<br>(b) **Rotation, pass plays in baseCover3, nickelCover3 and nickelCover1.**<br>- At the set, both safeties are 10 yd or deeper with \|x\| ≥ 7.<br>- At the read (the throw), each safety has moved at least 1 yd from his set spot. His displacement has a positive component toward his assignment point: his zone landmark, or for the man safety, his receiver's template trail point at that time.<br>- On plays whose throw is at least 2,000 ms after the snap, at snap + 2,000 ms the deep-middle safety is 14 yd or deeper with \|x\| ≤ 3. On play action, the check runs at snap + 2,300 ms (and only when the throw is at least that late) instead (lead, 2026-11-15), because his 1 yd bite toward the fake costs time. All other numbers stay the same.<br>- In the two zone presets only, the down safety is also 9 yd or shallower at that time. In nickelCover1 he trails his receiver, who may be deep.<br>Quick reads are covered by the direction check, not by position: on a short pass or a run there isn't time to rotate about 7 yd at 10 yd/s with a 650 ms ramp. Runs are exempt from (b), because the read step and pursuit take over at the handoff.<br>(c) **LB read step.** Each non-rushing LB moves at most 1.5 yd in the 300 ms after his start. On runs he never moves away from the line in that window.<br>(d) **Edge rush.** On pass plays, the outermost DL on each side moves at least 1 yd outward (away from the middle) before contact. | A straight drop, no rotation, or no arc. |
| R-C11 | Cards and the set preview: `play`-axis templates draw with lateral 0. Coverage cards show no read step. P3 still passes. Every other card path equals the field path for that call. | A side on a run card, or card and field drifting apart. |
| R-C12 (amends M9; amended 2026-11-16, see "Revision 2026-11-16: live cap raised to 14 s") | Live time is 1.8 to 14.0 s at 1x (from `motion.json`; was 7.0 s). Kneel and spike are fixed. 2x halves every phase. Skip and reduced motion show only the final post-settle frame. | Out of range. |
| R-C13 (amended 2026-11-16) | `motion.json` holds the values in the Pace table, with the 2026-11-16 values: `dropMs` {shortPass 600, intermediatePass 1250, deepPass 1700, screenPass 1100, playAction 1400} and `throwHold.leafMaxMs` {shortPass 600, screenPass 600, playAction 600, intermediatePass 900, deepPass 1250}, `throwHold.maxMs` 1200. `parseMotion` and `parseTemplates` reject a malformed route object, waypoint object, `readStep`, `mesh` or any new motion key (extends the layout.test "malformed file" case). | Missing validation. |
| R-C14 | No diff under `packages/sim` or `data/engine`. Engine and calibration tests pass unchanged. | Any engine change. |
| R-C15 | M11 still holds: `timeline()` takes 20 ms or less per play (median and p95 over 1,000 plays in PERF.md). | Over budget. |
| G3 | Joseph watches at least 20 plays at 1x (runs, each pass class, at least one Cover 3 and one man look) and says whether they read as real plays and whether the pace is right. Each named problem goes in the playtest log. | Not run. |

Existing tests that change: M2's easing bound reads the new `accelMs`. M4's 55% becomes `fillet.sharpPace`. A4 and M9 read the new `live` bounds. Any test that relies on `routeKey()` returning `"run"`. None is weakened.

Note on M5 (lead, 2026-11-15; designed): the M5 check that "at least half of the diagram defenders end the play closer to the ball than they were at the read" skips plays that end out of bounds. On those plays the carrier runs to the sideline, away from the defenders, after the read. Why: the neutral catch point (DECISIONS.md, 2026-11-15) now puts a real run after the catch. Defenders 10 to 40 yd off can't gain ground in 850 ms on a carrier heading for the sideline at about 10 yd/s. The rest of M5 (the 2.5 yd ring and the corridor) still applies to those plays.

**Revision 2026-11-29 (Joseph's ruling): two tests that predate deliberate 2026-11-15 rules.** Joseph approved the lead's recommendations on 2026-11-29 ("Yes, go ahead"; docs/DECISIONS.md, "CI motion rulings"). Both are test-side changes. No drawing changes, and no unrated key changes.

*(a) M5 counts only the defenders who can reach the ball.* This amends M5's second sentence and the note above. The likely trigger is DECISIONS.md "Incompletions drawn as misses" (Joseph, 2026-11-15; this spec's A2): the ball is aimed at the target's neutral catch point, so an incompletion can land well wide of the defenders. The debugger rates this LIKELY, not proven, because the b8a37eb build was not run. The failing play is seed 71-73 play 289 (screenPass vs nickelCover2, incomplete to RB1). The ball lands 12.3 yd from the throw point, and the whistle comes 1,106 ms after the read. LB2, CB2, CB3 and S2 each needed net gains of 5.6 to 9.7 yd in that time, so only 3 of 7 end closer.

The half is now taken over the reachable set. An unnamed defender that M5 counts today (side X, not a fact, not a DL) is reachable when d - `pursuit.ringYards` <= v x t / 1000, where:
- d is the distance from his drawn spot at the read to the ball at the whistle (the ball at `liveEnd` - 1 ms, as the test reads it today);
- v is his own top, `nat.top` / k;
- t = `liveEnd` - the read - his own reaction to the read - his own `accelMs` / 2, floored at 0. "Own" means the values the timeline used for him (NM4, and his ratings where he has them).

- Not reachable (lead's call, 2026-11-29): a defender already within `pursuit.ringYards` + 0.25 yd of the ball at the read. The ring holds him there, so he can't end closer (seed 71-73 play 10: LB1 2.45 yd from the ball at the read, 2.74 at the whistle).
- Not reachable (lead's call, 2026-11-30, agreed with the tackler session): a pursuer that TM6b.4 eases (docs/specs/m2-tackler-merged.md, TM6b.4; Joseph, 2026-11-28, "Yes, ease them"). On an extended drawing he can't reach the ball from the old whistle in the added time, so from it he jogs at `sit.pace` x his top by design (seed 71-73 play 108: XCB1 was the one reachable defender, 0 of 1 ended closer). The test reads the set from the build: drawn with the test hook `ctx.reportEased`, each pursuer the ease eased carries `react.easedAt`, the old whistle on the drawn clock. In M5's place, each such pursuer must be no farther from the ball at the whistle than at the old whistle. One already at the pile at the old whistle, within TM-C23's pile radius of the ball, is held by the ring, so instead he must still be at the pile at the whistle, within the same radius (`clearOfBallYards` + 0.5 yd; docs/specs/m2-tackler-merged.md, "Lead ruling, 2026-11-28, on TM-C23") (lead's call, 2026-11-30, as the 2026-11-29 ring call).

At least ceil(n / 2) of the n reachable defenders must end closer, measured as M5 measures it now. When n = 0 the half check is skipped on that play, and the play doesn't count toward `plays`. The ring, the corridor and M5's existing skips are unchanged.

| # | Pass | Fail |
|---|---|---|
| M5-C1 | motion.test M5 passes over its existing sample, seed 71-73 play 289 included, and `plays` is still over 50. | A failure, or 50 plays or fewer counted. |
| M5-C2 | Not weakened. In a constructed case, one sampled play has its reachable defenders' drawn keys held at their read spots from the read on. That case fails the check. | The constructed case passes. |
| M5-C3 | The test output reports how many plays left at least one counted defender out of the reachable set, and how many had none reachable. | Not reported. |

*(b) oob-carry test 5 builds its own deep-and-wide carry.* This follows DECISIONS.md "Dead spot x follows the carrier" (Joseph, 2026-11-15). With no location sent, the dead spot's x is the catch x. In the sample, the widest in-bounds carry is 0.167 yd, and no sampled completion carries a location. So the precondition "some in-bounds carry is deep and wide" can't be met by the sample any more. The straight-line check itself has 0 problems over 143 carries. Test 5 keeps its sweep: more than 50 in-bounds completions with a carry of at least 0.5 yd, each one the straight line. It drops the sample precondition. In its place it builds an in-bounds completion whose drawn carry is deep and wide, and asserts that carry is the straight line. The existing constructed in-bounds case (`make(70, 8, "left", false)`) may serve if its drawn carry meets the geometry. The debugger reads it as deep and wide.

| # | Pass | Fail |
|---|---|---|
| OC-C1 | Test 5 passes. The sweep is as today. The constructed carry, read from its drawn keys, has \|dy\| > \|dx\| + 4 and \|dx\| >= 4, and `straight()` finds no problem on it. **Amended 2026-12-12 (ruling 4, docs/DECISIONS.md "Two more rulings"; docs/specs/m2-motion-playtest-fixes.md F2):** `straight()` is `straightWithinWeave()`, which allows the run after the catch to stay within `natural.weave.amplitudeYards` max (1.0 yd, read from data) of the straight catch-to-dead-spot line; upfield-then-cut still fails. | A failure, or a constructed carry that doesn't meet the geometry. |
| OC-C2 | Not weakened. The 4 yd and +4 yd thresholds and the more-than-50 count stay. If no in-bounds event can give a 4 yd lateral carry under the current rules, the test-writer reports that to the lead, and the thresholds don't move. | A threshold lowered, or the geometry no longer asserted. |

Art-director checks:
- card legibility with five distinct routes at 160 × 120 px and at the 120 × 72 floor;
- the DESIGN.md "Motion" line about straight segments, already marked revised above, now also covers multi-break routes and the plant.

### Amendment 2026-12-07 to R-C8: a stalker who misses falls back to the rated engagement

**Problem.** R-C8's stalk check (hold within B, close on 80% of longer plays) fails on two plays: underCenter outsideRun to the right, and underCenter outsideRun with no run location (which also runs right). WR1 on CB1 is within B (3.475 yd) for only 23% and 38% of the window. It first failed at 59e1f6f (2026-11-16) and has been tracked since 2026-11-30. About 11% of unrated sim-game plays have a stalker who never locks.

**Cause.** The unrated stalk branch in `trackOf` (`timeline.ts`) shadows a point behind the man with a lock gate of `reach(150)`, 2.936 yd for CB1. `follow()` (`motion.ts`) locks only once he is inside the gate. WR1's closest approach is 3.06 yd, so he never locks. After a miss he cannot recover: his speed changes by at most top / `accelMs`, he is only about 0.5 yd/s faster than CB1, and he overshoots upfield as CB1 breaks across toward the play.

**Decision (Joseph, 2026-12-07, "Fallback on miss").** The unrated stalk shadow runs as today, with a `met` callback. Only if he never locks by the whistle does he use the existing rated-engagement code, with the neutral lag (`ownBand` gives 0, so lag 150; met at `reach(300)`; engage at met + 40 ms; capped at his own top; backed off at `ratings.scrimmage.stalk.clearYards` 1.2). No `motion.json` value changes. Rated stalkers are untouched. Rejected: widening the gate or changing `stalk.lagMs`, which moves every stalker and every bar.

**Designed exception to PR1** (m2-player-reactions.md: "a player ... without the rating an effect reads, moves exactly as he does today"). An unrated stalker who misses uses the stalk rating band's neutral point (lag 150, band 0) instead of today's shadow. It applies to that miss only. A stalker who locks, and every other unrated mark, still moves as today. PR1's note points here.

| # | Pass | Fail |
|---|---|---|
| RC8-1 | The R-C8 test "the run game stalk (amended 2026-11-15)" passes as written, on every play it samples, including both underCenter outsideRun plays. No threshold, B, window length, share (60%, 80%), sample or play list in it changes. Its entry is removed from `test/known-failures.json`. | A bar edited, or the entry left in the file. |
| RC8-2 | A stalker who locks on the unrated shadow before the whistle is drawn exactly as today: every key of every mark, frame for frame. | Any key differs on a play where every stalker locks. |
| RC8-3 | No frame at or before the read (the throw or the handoff) differs from today's for any mark, on any play. Two events with identical calls but different results give identical positions to the read (R-C9 holds). The fallback is decided from the drawn shadow run and starts no earlier than the read. | A stalker or any other mark moves earlier than today before the read. |
| RC8-4 | Same seed, same calls, same ratings: the same Timeline, key for key, on repeat builds. The fallback reads only ids, calls, ratings, the drawn keys and the clock, with no RNG draw, `Date`, DOM or module state. | Two builds differ. |
| RC8-5 | A stalker with a rating entry (rated WR or TE) is drawn exactly as before this amendment, key for key. PR-C12 (a) and (b) give the same results as before this amendment. | Any key of a rated stalker differs, or a PR-C12 result changes. |
| RC8-6 | `motion.json` and its schema are byte for byte unchanged, and no new key is read. The fallback uses lag 150, `reach(300)`, engage at met + 40 ms, `stalk.clearYards` 1.2, and his own top. | A data value or key changed or added. |
| RC8-7 | The fallback keeps N1 (speed at most the cap over his own top) and N2 and N3 (acceleration) as they stand. No mark that passes any of them today fails one after the fix, and N1, N3, N4, N5 and N6 failure counts do not rise above the tracked list's. | A new cap breach on a stalker, or a higher count. |
| RC8-8 | Contract 3 holds: no mark inside the 2.5 yd ring after the read except as it does today. The fallback stalker is backed off at 1.2 yd from the man he is blocking. | A new ring breach. |
| RC8-9 | Re-record only the references the fix moves: PR-C1 legacy no-ratings (no fixtures), TM-C19 and its no-tackler test, and LC-C5 (d)'s two key-for-key tests. Every other reference file is byte for byte unchanged. Each re-saved file carries a meta note citing DECISIONS.md "R-C8 stalk fallback on miss". For each, the count of plays or tests changed equals the count logged in that entry, and each changed play is one with a stalker who missed. | A reference changed that is not listed, or a changed play with no missed stalker, or a count that differs from the log. |
| RC8-10 | Every other test is unchanged, and the tracked-failures file is otherwise identical: only the R-C8 entry is removed. `pnpm test`, `pnpm lint` and `pnpm typecheck` pass off the list. | Another entry added, removed or reworded, or any other test edited. |

**Edge cases.** A stalker who locks late, close to the whistle, counts as locked (RC8-2). A play with no stalker, or with a named defender, is unchanged. A missed stalker whose man is a TE or LB, not a CB, takes the same fallback. A play that ends before the read has no fallback.

**Open.** If the fallback cannot start until the read and R-C8 still misses on the two plays, the engineer reports the measured windows and stops. No bar is loosened and no data value changes without a new ruling.

### Open (R-Open)

1. **Schema change approval (Joseph).** Both files go to version 2, as listed above. Without it, none of R1 to R10 can live in data.
2. **Speeds against a primary source.** Check NFL Next Gen Stats top speeds before anyone calls the 10 to 10.5 yd/s values "real". Until then they are designed.
3. **Safety rotation shows two-high at the set for Cover 3 and Cover 1.** No decision falls between the set and the snap, so I recommend it. It does make their look harder to read after the snap.
4. **Kickoff and punt coverage lanes** are still straight lines. They need a later revision if Joseph sees the same problem there.
5. **The legacy `templates.timing.live*` keys:** remove them if nothing reads them.
6. **The live cap (7.0 s, 14 s since 2026-11-16).** Is a long touchdown at 1x too long? 2x is one key away. Ask after G3.
7. **Closed 2026-11-15 (lead): `plan.read` stays as the catch on completions and interceptions.** The code is unchanged. The "Defenders reacting and pursuing" sentence in "Motion" now says pursuit starts at the handoff on runs, at the catch on completions and interceptions, at the throw on incompletions, and when the QB crosses the line on a scramble. The R-C criteria still measure to the throw or the handoff (see "Term: the read"), and that window ends before or at pursuit start, so no criterion changes.

## Amended (Joseph, 2026-11-15): misses that read as misses, deep catches that read deep

### Problem and user

Joseph played the app: "the deep passes never connect, the plays are thin, it's just really not fun and doesn't seem to work." Same user as above. Two display bugs, both verified in timeline.ts, both approved for a fix:
1. **Every incompletion is drawn as a catch.** The ball flies to a fixed point (`passDepth`, x from `passLocation`) and `plan.target` steers the target onto it. Over 1,542 deep incompletions the ball-to-target gap at arrival is 0.0 yd at p10, p50 and p90, and the nearest defender is 7.2 yd off (median). The player sees a wide-open catch, then "Incomplete". This holds for every pass class.
2. **About 21% of deep completions are drawn short.** The neutral catch point follows the receiver's route. The RB on deepPass is in pass pro, and the empty s3 runs a hook outlet, so every RB deep catch lands about 5.7 yd behind the line and TEs land at about 8.3 yd.

What the viewer reads first, in order: the ball's flight against the target, where it lands relative to him and to the nearest defender, then the "Incomplete" label. The label stays 300 ms after the landing so the motion is read before the text. Hard limits: no engine or record change (R-C14). The engine names no defender on an incompletion and sends no `airYards` or `passLocation`. The drawing may pick a cause, but it must never imply a catch or an interception.

### Decisions (designed, display only)

A1. **The target keeps his template on an incompletion.** `plan.target` is no longer set on incompletions. He runs his template and finish to the whistle. In the last `miss.reachMs` before arrival he may reach toward the ball, at most `miss.reachYards` off his track, and blend back over the same time. Why: steering him onto the ball is the bug. Final.

A2. **The aim point is where a completion to him would be caught.** A = the neutral catch point (DECISIONS.md "Neutral catch depth" and "Neutral catch x", including the deep floor in B1), computed on his template with no gain cap (an incompletion has no dead spot). The top of the band is the class depth, clamped at the end line minus 1 yd. R8 times the throw for A, and catchT = throwT + flight(A). T = his template position at catchT. With no known offensive target, today's fixed point stays as the aim and nobody reaches. Why: the throw time and everything before it are the same for every kind of miss, so the miss kind can't leak before the throw (R9, decision 4, P3). Final.

A3. **The kind of miss is chosen by geometry, never by chance.** In order:
- **Break-up.** P = T + `miss.breakup.gapYards` toward the breaker's position at the throw. The breaker is the non-rushing CB, S or LB (not blitzing in his preset, and unnamed, since no defender is named on an incompletion) who needs the lowest pace to reach within `miss.breakup.handYards` of P by catchT from his drawn spot at the throw. He must need at most `miss.breakup.maxPace` × his top speed, with his `accelMs` ramp. If none qualifies, use the next rule.
- **Overthrow.** He is moving at `miss.movingYps` or faster and within 45 degrees of upfield at catchT. P = T + `miss.overYards` along his travel.
- **Behind.** He is moving at that speed but more across than up. P = T − `miss.behindYards` along his travel.
- **Short.** He is slower than that, or coming back. P = T + `miss.shortYards` toward the passer's release point, into the ground at his feet.
- **Clear check.** If any defender is within `miss.clearYards` of an overthrow, behind or short P at catchT, that defender becomes the breaker and the break-up rule is redrawn with him. An open defender near a loose ball would otherwise read as a dropped interception.
- **Off the field.** P may lie up to `miss.outYards` past a sideline or end line. Past that, it is clamped there.

Why geometry: covered receivers get broken up, open ones get a bad throw, and the cause can be read from the picture. Rejected: a seeded mix hashed from the play record. It is deterministic, but it would sometimes draw a break-up with nobody near or an overthrow on a sitting hitch. The UI has no randomness (contract 4), and R1 already rejected seed-picked variety. Rejected: a drop, because a ball in the target's hands is the bug itself. Final in structure. Values are open to playtest.

A4. **Where the ball ends.** The ball's flight ends at P at catchT, with the flight time from A (the at most 4 yd of difference is under 90 ms and can't be seen). It ends on the ground: `endScale` at most 0.6. On a break-up it then deflects `miss.breakup.deflectYards` away from the midpoint of the target and the breaker in 300 ms, with apex 0.6. Otherwise it rolls `miss.rollYards` on along its flight in 300 ms. No mark holds the ball between the throw and the jump to the spot. The label "Incomplete" sits at the ball's final point at catchT + 300. No text, box score or card credits the breaker. Final.

A5. **The breaker is drawn only after the throw.** He becomes a converge from throwT to his hand point at catchT, then idles. Before the throw he is exactly his unnamed self (R9). Final.

B1. **Deep completions have a catch floor, with two routes made deep enough to meet it.** Rule: on a completion with no `airYards` whose leaf has `catchFloorYards[leaf]` in templates.json (deepPass 20, designed), the catch y is max(the neutral catch y, los + min(floor, gain)). So the catch is at least 20 yd past the line, or at the dead spot when the gain is shorter. The catch x is unchanged. R8 times the throw for the raised point, and R7 bends his path after the throw. Data change, so the bend stays short enough for R-C7:
- deepPass `RB`, from pass pro to check-release seam: `{p:[1,0.5], pauseMs:400}, [-1,4], [-2,26]`, finish continue, axis strong.
- deepPass `s3` (empty TE1), from hook outlet to bender: `[0,8] [5,20]`, finish continue.
- deepPass `w2`, dig deepened: `[0,17] [7,17.5]`.

Why both: the floor alone forces a pass-pro back to cover about 25 yd in one flight (about 27 yd/s, which breaks R-C7). New routes alone don't guarantee the floor on every play. Rejected: a floor for intermediatePass and playAction. Their RB check-release and leak are designed check-downs, and the complaint was about deep shots. Revisit if G4 names them. Rejected: picking a different receiver, because the receiver is the engine's fact. Final in rule. Route values are open.

New data (designed starting values):
- `motion.json` `miss`: `reachMs` 250, `reachYards` 0.5, `movingYps` 3, `overYards` 4, `behindYards` 3, `shortYards` 3, `clearYards` 2, `outYards` 2, `rollYards` 1.5, and `breakup` {`gapYards` 1.5, `handYards` 0.6, `maxPace` 1.0, `deflectYards` 3}.
- `templates.json` `catchFloorYards` {deepPass 20}.
- parseMotion and parseTemplates validate them.

### States

| State | Behaviour |
|---|---|
| Target unknown or not offense | Aim at today's fixed point. The ball lands and rolls. No reach, no breaker. |
| Target is a blocker or stalker | Same rules. He is usually slow at catchT, so the miss is drawn short. |
| No eligible breaker | Overthrow, behind or short (A3). |
| Red zone, sideline | P up to `outYards` out of bounds (A3). The floor stays capped by the gain. |
| Gain under the floor | Caught at the dead spot (B1). |
| Live time clamped, 2x, skip, reduced motion | As today. The final frame shows the ball at the spot. The miss kind is not a fact, so losing it in reduced motion is accepted. |
| Interception, sack, completion with `airYards` | Unchanged. |
| Data invalid | The existing "Game data failed its check: [file]". |

Accessibility: the result text stays "Pass incomplete." and no new information is carried by colour or by motion alone. Model output: the drawn cause is a display guess about a result the engine decided without one. It is never written as text, so it can't be quoted as a fact. A drawing that contradicts the record is a bug, and the record wins.

### Acceptance criteria (add to R-C1 to R-C15)

| # | Criterion | How it fails |
|---|---|---|
| R-C16 | Over 1,000 simulated games, on 100% of incompletions with a known target, the ball at arrival is at least `overYards`/`behindYards`/`shortYards` − `reachYards` (2.5 yd at current values) from the target on a miss, and at least `gapYards` − `reachYards` (1.0 yd) from him on a break-up. Report the p10, p50 and p90 gap in PERF.md. | A ball in his hands. |
| R-C17 | On 100% of break-ups, the breaker is within `handYards` + 0.2 yd of the ball at arrival, nearer to it than the target, is a non-rushing CB, S or LB, and peaks at no more than 1.15 × top. On 100% of other misses, no defender is within `clearYards` of P at arrival. | An implied interception, or a sprinting breaker. |
| R-C18 | From the throw to the whistle, no mark holds the ball. The ball's last flight segment ends at P with `endScale` ≤ 0.6, and the label "Incomplete" is at the final ball point. | An implied catch. |
| R-C19 (amends R-C7 for incompletions) | On incompletions the target is within 0.1 yd of his template track at every t, except in [catchT − `reachMs`, catchT + `reachMs`], where he is within `reachYards` + 0.1. R-C7's catch-point clause applies to completions only. | Steering onto the ball. |
| R-C20 (extends R-C9) | The same incompletion drawn with each miss kind forced (a test hook) gives identical frames, all 22 marks and the ball, at every t up to the throw. The R-C9 leak cases pass unchanged. The same event drawn twice gives an identical timeline. | The miss leaks before the throw, or nondeterminism. |
| R-C21 | Every deepPass completion with no `airYards` has its catch at least min(`catchFloorYards.deepPass`, gain) past the line and no further than the dead spot (100%, over 1,000 games). Report the share by receiver position. | A short deep catch. |
| R-C22 | R-C7's speed bound holds on all completions and separately on deepPass completions to RBs and TEs: at least 95% peak at no more than 1.15 × top. If either misses, that is a FLAG to tune the route data (or Open item 2), never the floor or the bound. | Sprinting deep backs. |
| R-C23 | With the line at midfield, in every formation, every WR, TE and RB deepPass template track reaches 20 yd past the line at a point a throw can time (the R8 window). R-C1 to R-C4 and R-C11 still pass on the new routes. | A deep route that can't get deep. |
| R-C24 | Report the shares of break-up, overthrow, behind and short by class over 1,000 games in PERF.md. There is no target share, because it is a result of the geometry. | Not reported. |
| G4 | Joseph watches 20 or more passes at 1x, including at least 5 deep shots and 5 incompletions, and says whether misses read as misses and deep catches read deep. | Not run. |

Existing tests that change (none weakened):
- routes-pace "an incompletion uses the class's neutral depth" (line 1670). The flight now ends at P, not at `passDepth`. It is rewritten to check A against the neutral rule plus R-C16.
- `expectedCatch` in routes-pace gains the B1 floor.
- Any R-C7 sweep that sets an incompletion's target on the ball (the heavy file) narrows to completions.
- Card art and preview expectations for deepPass RB, s3 and w2 change with the data. R-C11 still requires card = field.
- timeline.test "an incompletion: ... labelled Incomplete" keeps its label and holder checks.

### Open

1. **Schema (ask first).** The new `miss` and `catchFloorYards` keys are additive and validated. Joseph confirms them, and decides whether they bump the version, before the build.
2. If R-C22 or R-C23 misses after route tuning, the next lever is a deepPass-only `throwHold` (about 1700 ms, a new key). Joseph's call. **Settled 2026-11-15 (Joseph approved): built, see "Settled while building" below.**
3. A completion overturned to incomplete on review: the engineer confirms the timeline draws the final ruling, so these rules apply.
4. The real share of break-ups to overthrows is not looked up (no primary source checked). G4 judges it by eye.

### Settled while building (2026-11-15)

Both are designed and display only. Neither changes an engine outcome or the record.

- **A deepPass-only throw hold (Open item 2, Joseph approved).** `motion.json` `throwHold.leafMaxMs` holds `{ "deepPass": 1700 }`. On a pass play with an entry, R8's wait after the drop end is capped at that value instead of `throwHold.maxMs` (1200 ms, unchanged for every other class). The R8 window everywhere (the throw, the neutral catch point and R-C23's timeable point) uses the same hold. Why: a back aligned 7 yd deep (underCenter, pistol, heavy) could not reach 20 yd past the line inside the 1200 ms window at his pace (R-C23 measured 16.5 to 19.4 yd at the deepest timeable point), so the B1 floor forced a sprint after the throw (R-C22). With 1700 ms every WR, TE and RB deepPass track reaches 20 yd in every formation. No route data changed for it. parseMotion validates it: each key must be a pass play in `dropMs` and each value a non-negative number of ms. (Revised 2026-11-16: the deepPass hold is now 1250 after a 1700 ms drop, the same 2950 ms window end. See "Revision 2026-11-16: deeper drops, shorter holds".)
- **The whistle on a miss (A4 timing).** The roll or deflection takes `miss.rollMs` (300), then the ball rests where it stopped for `miss.restMs` (400) before the whistle and the respot. So the "Incomplete" label sits beside the resting ball before the ball jumps to the spot. Every incompletion is 0.4 s longer on screen than the landing plus the roll alone.
- **The clear check reads the drawn marks.** The first drawing estimates where each defender will be at the arrival. When a drawn defender still ends up within `clearYards` of an overthrow, behind or short P, the play is drawn again with what was seen, and A3's rule is applied to him: he becomes the breaker if he is an eligible breaker within the pace limit, otherwise P moves to where the ball reads as a miss (at most 4 redraws, then a warning). Only frames after the throw change, so R-C20 holds. A miss point is also kept at least the smallest miss distance off the target, so a point clamped at an end line can't break R-C16.
- **R-C20 and the first keys after the throw.** For its first two keys the ball flies toward the aim point A, whatever the kind of miss, then on to P. One key was not enough: natural motion reads the ball half a key past the first key after the throw for its line of flight, and frames just before the throw are drawn between keys.

## Revision 2026-11-16: deeper drops, shorter holds

Status: draft, revision dated 2026-11-16, Joseph approved the direction (a longer, deeper drop with a shorter hold after it, the same throw window end). Author: spec-writer. Amends the Pace table, R-C13 and the deepPass hold in "Settled while building" above. Every value here is **designed, not fitted**. None comes from tracking data. Display only: no engine outcome, record or why line changes.

### Problem

After the QB throw pace work (docs/DECISIONS.md, "QB throw pace"), the QB still stands with the ball after his drop: hold p90 about 1,200 ms on intermediatePass and about 1,700 ms on deepPass. The holds could not be cut alone, because R8's window end is the drop end plus the hold. The intermediate window (950 + 1200 = 2150 ms) is what lets an intermediate route reach its 14 yd class depth (routes-pace, "an incompletion is aimed at the class's neutral point"). The deep window (1250 + 1700 = 2950 ms) is what R-C23 needs, because backs aligned 7 yd deep must reach 20 yd. What the viewer reads: the QB drops in about 1 s, then stands still for a beat longer than his drop took. A real drop on a deep shot is longer and deeper, so the throw comes soon after the set.

### Decisions (designed, display only)

QD1. **Longer, deeper drops, the same window end.**

| Class | `dropMs` | QB drop in templates.json | Drop length | `throwHold.leafMaxMs` | Window end (drop + hold) |
|---|---|---|---|---|---|
| intermediatePass | 1250 (was 950) | `[-1.5, -4.7]` (was `[0, -3.5]`) | 4.9 yd (was 3.5) | 900 (was `maxMs` 1200) | 2150 (unchanged) |
| deepPass | 1700 (was 1250) | `[-2, -6.8]` (was `[-2, -4.2]`) | 7.1 yd (was 4.7) | 1250 (was 1700) | 2950 (unchanged) |

The drop is a template displacement from the QB's alignment, so the set point in the drawing, in yards behind the line, is: intermediate 8.0 under center, 8.7 pistol, 9.7 shotgun and empty; deep 10.1 under center, 10.8 pistol, 11.8 shotgun and empty. Why these values:
- **Speed floor.** A longer drop at the same depth would be a slow walk back. A rest-to-rest leg of length L over the drop plus the 80 ms hitch, with the QB's `accelMs` 450 and `decelMs` 350 ramps, cruises at about L / (drop + 80 − 444 ms). Holding 5 yd/s or more over 1,700 ms needs about 7 yd. Drop peak as measured (below): intermediate 5.6 to 5.9 yd/s, deep 5.5 to 6.3 yd/s, against his top of 8.5.
- **Why not a 900 ms deep hold.** With a 2950 ms window end, a 900 ms hold needs a 2050 ms drop, and at 5 yd/s that is about 8.4 yd: a set point 13.4 yd deep in shotgun. A 1800 ms drop to 7.6 yd (hold 1150) was measured too (peak 5.4 yd/s, set 12.3 yd in shotgun). I chose 1700 and 7.1 yd as the deepest set that still reads as a pocket. Joseph can pick 1800 (Open 1).
- **Leans weak, both classes.** Deep keeps its 2 yd weak lean (DECISIONS.md, "QB throw pace": the held ball stays out of the strong-side back's release). Intermediate gains a 1.5 yd weak lean. Straight back 4.9 yd, the QB passes through the 7 yd alignment of the pistol back, and the 1.5 yd ring pushes the back off his route: with the lean, intermediate completions to RBs within R-C7's bound go from 63.1% today (55.1% straight back) to 100% of 336.
- **Unchanged:** shortPass, screenPass and playAction drops, templates and holds (600, 1100, 1400 ms; 600 ms holds), `throwHold.maxMs` 1200, `hitchMs`, `pocket`, `sit`, `flight`, every route.

QD2. **The plant throw.** R8's earliest throw stays the drop end plus the hitch, E = `dropMs` + `hitchMs`, with one exception, on intermediatePass and deepPass only (amended 2026-11-16 after build: on short passes the plant throw came about 290 ms after the snap and broke A2 and R-C31, so shortPass, screenPass and playAction keep E). When the point the ball is thrown to (the catch point on a completion, the aim point A on an incompletion, the interception point) is nearer the line than the target's drawn track at E, the earliest throw is the start of the QB's plant, P = E − RAMP × `decelMs` (about 390 ms before E). The throw is then max(P, min(arrival − flight, `dropMs` + hold)). No new key: P comes from `hitchMs`, `decelMs` and RAMP. Before the throw the QB is on his own drop leg, from the calls only, so R9, R-C9 and R-C20 are untouched. The ball leaves from where he is on that leg, and the flight is measured from there. After a throw in [P, E) he finishes his stop on the same leg to his drop point, then follows through as today. Why: the longer drop delays E by 300 to 450 ms. On a deep completion with a short gain (2 to 5 yd, caught at the dead spot) the target is then several yards past the catch point at the throw and has to sprint back. Measured over 1,000 games: without this rule, deepPass TEs fall from 95.0% to 92.4% within R-C7's bound and WRs from 96.7% to 95.8%. At a 1600 ms drop, 14 of the 17 new misses were short gains thrown at E. With the rule, P at a 1700 ms drop is 1391 ms against today's E of 1330 ms. Three WR short-gain cases stay over the bound, and the WR share (96.4%) is still above the gate. Real QBs throw on the plant of a deep drop when the outlet is early.

QD3. **The sack waits for the QB's own step up.** The sack spot is the engine's dead spot, so a deeper drop means a longer step up to it (from an 11.8 yd shotgun set to a 7 yd sack, about 4.8 yd). Sack time = max(drop end + `sack.minDelayMs`, the sacker's arrival, `dropMs` + `hitchMs` + the QB's walk from his drop point to the sack spot at his own top speed with his `accelMs` and `decelMs`). (Amended 2026-11-16 after build: the walk starts when his drop leg ends, at `dropMs` + `hitchMs`, not at `dropMs`.) This adds a third term to the rule in "Motion" (amended 2026-11-15) and replaces its "may step up 0.5 yd" wherever the dead spot is nearer the line than the drop point. Measured today on 12 games: one intermediate sack draws the QB at 1.26 × top, and 1.46 × top with the deeper drop. This term holds it at his top.

QD4. **A sack releases the line as a throw does** (amended 2026-11-16 after build). With the longer drop, R-C9's "a sack against a completion" case showed DL1 0.0003 yd apart 20 ms before the read (1230 ms, intermediatePass, shotgun). The cause was not a drop-leg mismatch. A sack released the DLs at its read (`releaseAt` = the drop end), and the natural-motion governor's smoothing reached about 20 ms back from a release into frames before the read. The fix as built: a sack releases the line at the drop end + `release.afterThrowMs`, as a throw does, so unnamed DLs hold their blocks 400 ms longer after the read. The named sacker uses his own departure, unchanged. The sack and the pass still draw the QB's drop from the same legs (`dropLegs()`). R-C9 stays exact, with no tolerance.

### What else changes, measured

Measured on a scratch copy of the working tree (2026-11-16, nothing committed). Holds and drop peaks are from playGame seeds 1 to 12. Shares are from 1,000 games of cached engine events. These are a check on the values, not acceptance numbers.

| Measure | Today | With QD1 | With QD1 and QD2 |
|---|---|---|---|
| intermediatePass hold p50 / p90 | 235 / 1197 ms | 97 / 897 ms | not built |
| deepPass hold p50 / p90 | 1635 / 1700 ms | 954 / 1246 ms | not built |
| deepPass snap to throw, median | 2.86 s | 2.65 s (the deeper release lengthens the flight) | |
| Drop peak, intermediate / deep | 5.7 to 6.2 / 5.3 to 6.2 yd/s | 5.6 to 5.9 / 5.5 to 6.3 yd/s | |
| R-C22 deepPass within 1.15 × top: TE / WR / RB | 95.0 / 96.7 / 94.3% | 92.4 / 95.8 / 94.3% | 94.8 / 96.4 / 94.3% (prototype) |
| R-C7, intermediatePass completions: TE / WR / RB | 99.7 / 100.0 / 63.1% | 99.3 / 99.7 / 100.0% | |
| routes-pace neutral point, R-C23, R-C19, timeline A2 to A4 | pass | pass | |

Two gaps stay open (Open 2 and 3). With QD2 prototyped, deepPass TEs are at 94.8%, one play short of the 95% gate. The rest are three long catch-and-runs (gains 51 to 53) at 1.17 to 1.21 × top: the deeper release lengthens the flight by about 40 ms, so the throw comes earlier and the bend is longer. R-C22 already says what to do with such a miss: tune the route data, never the floor or the bound. deepPass RBs are at 94.3% both before and after this revision. That is a known miss today, not something this revision causes.

Pass rush: unnamed rushers keep their tracks, and the QB is deeper, so at the throw they are farther from him. Sacks draw later (deep: 1700 + 600 + 300 = 2600 ms, up from 2150), which is still short of real time to sack. Play action is unchanged.

### Acceptance criteria (add to R-C1 to R-C24)

| # | Criterion | How it fails |
|---|---|---|
| R-C25 | Hold, intermediatePass and deepPass, measured as in qb-throw-pace.checks.ts (drop end = the first 25 ms sample under 1 yd/s after his peak; hold = throw − drop end; natural motion on, 1x). p90 ≤ 900 ms intermediate and ≤ 1250 ms deep, over playGame seeds 1 to 6 (the fast suite) and the heavy sweep. They replace the two `it.todo` A1 rows in qb-throw-pace.spec.test.ts and qb-throw-pace.heavy.test.ts. The short, screen and play action A1 rows (≤ 600 ms) still pass. | The QB still stands with the ball. |
| R-C26 | Drop speed band. On every intermediatePass and deepPass pass and sack, the QB's peak drawn speed from the snap to the drop end is at least 5.0 yd/s and at most his own top (`mark.nat.top`) at 1x. A4 (at most 1.05 × top from the snap to the throw) still passes. | A walk back, or a sprint back. |
| R-C27 | Window end preserved. In data, `dropMs` + `throwHold.leafMaxMs` is at least 2150 for intermediatePass and at least 2950 for deepPass. routes-pace "an incompletion is aimed at the class's neutral point" and R-C23 pass with no change to the tests. | A route that can no longer reach its depth. |
| R-C28 (amended 2026-11-16 after build) | The plant throw (QD2), intermediatePass and deepPass only. (a) On those classes, a completion to a target whose catch point is nearer the line than his drawn track at E is thrown at max(P, min(arrival − flight, `dropMs` + hold)), never before P. (b) Every other pass is thrown no earlier than E, and every shortPass, screenPass and playAction pass is thrown no earlier than E whatever its catch point. (c) Each of these gives frames identical from the snap to the throw: the same play as a completion, an incompletion and a sack, and a plant throw against the same calls with the throw at E (R-C9 and R-C20, no tolerance). (d) From the throw to his follow-through, the QB never moves away from his drop point and back. | An early throw that leaks, or a jerk at the plant. |
| R-C29 | R-C7 and R-C22 pass at their current bounds over 1,000 games. R-C22 is checked separately for deepPass TEs and RBs, and intermediatePass completions to RBs stay at 95% or more. A miss is a FLAG to tune route data, never the bound, the floor or this revision's holds. Report the shares by class and position in PERF.md. | Sprinting receivers come back. |
| R-C30 | Sacks (QD3, QD4). From the snap to the sack time, the QB peaks at no more than his own top on 100% of intermediatePass and deepPass sacks over 1,000 games, fumble legs excluded. R-C9's "a sack against a completion" passes exactly. The sacker check ("at least 95% of sackers peak at no more than 1.15 × top") is no worse than it is today: the share within 1.15 × group top over every sack in 1,000 games is at least 84.4%, the pre-revision baseline (2,918 of 3,457, measured 2026-11-16; 86.3% after the build). The check's own 95% bound already failed before this revision and is a separate open item. (Amended 2026-11-16 after build.) | A QB sprinting into the sack, or a leak at the read. |
| R-C31 | Play action, short and screen are unchanged: their `dropMs`, QB templates and `leafMaxMs` equal the values before this revision, and their qb-throw-pace A1 and A2 rows pass unchanged. | A side effect on other classes. |
| R-C32 | No engine change: R-C14 holds (no diff under `packages/sim` or `data/engine`). The engine and calibration tests pass unchanged. | Any engine change. |
| G7 | Joseph watches at least 10 deep and 10 intermediate passes at 1x, plus 2 sacks, and says whether the drop reads as a real drop and whether the QB still waits too long. | Not run. |

Existing tests that change (none weakened): routes-pace R-C13 "the Pace table's new values" reads the new `dropMs`; any test that pins `throwHold.leafMaxMs`; card art and preview expectations for the intermediate and deep QB drop. The worked live-time table above is a sanity check, not a gate.

### Open (QD-Open)

1. **Deep depth (Joseph).** I recommend 1700 ms to 7.1 yd with a 1250 ms hold. The alternative is 1800 ms to 7.6 yd with a 1150 ms hold, which sets 12.3 yd deep in shotgun. A hold under 1 s on deep shots needs a drop of more than 8 yd, or a shorter window end, which R-C23 rules out until the deep back routes change.
2. **R-C22 for deepPass TEs (engineer, then Joseph if route tuning can't close it).** With QD2 prototyped the share is 94.8% against a 95% gate. The fix R-C22 names is route data.
3. **deepPass RBs at 94.3%** are a miss today, unchanged by this revision. It is listed so nobody charges it to the deeper drop.
4. **Schema:** none. QD1 changes values in existing keys, and QD2 to QD4 add no key.

## Revision 2026-11-16: live cap raised to 14 s

Joseph approved this on 2026-11-16 ("14 s, fix sacks"). The decision is in docs/DECISIONS.md, "Live cap raised to 14 s".

### Problem

When a play's raw whistle runs past `live.maxMs`, every key is scaled by k = live / whistle < 1, so everyone is drawn faster than his top speed. With the 7.0 s cap the QB is drawn over his top on 25 of 9,834 passes in 200 games (A4) and on 4 of 1,189 intermediate and deep sacks in 1,000 games (R-C30, up to 2.48 x at k 0.357). Over seeds 1 to 300, 240 of 53,498 plays (0.45%) run over 7 s raw. The longest are a pass at 14.0 s, a run at 12.1 s, a kickoff at 12.0 s, a punt at 9.7 s and a sack at 20.8 s.

### Decision (designed, display only)

LC1. **`live.maxMs` is 14000** (was 7000). It is a value change in an existing key, with no schema change and no code change. Every pass, run, kickoff and punt measured fits uncompressed at 1x, so speed looks the same on every play (decision 11). Uniform scaling stays as the rule for any play still over the cap. The floor (1800), kneel (900) and spike (700) are unchanged. 2x and skip are unchanged.

LC2. **The long sacks are strip-sack returns. The engine fix has landed, and the long returns are open** (corrected 2026-11-20). This item used to say that a sack the engine scores at -40 to -90 yd puts the sack spot up to 90 yd behind the drop, and that the QB's walk there (QD3) runs the raw whistle up to 20.8 s. That cause was wrong. The long whistle was never the QB's walk. Those plays are strip-sacks the defense recovered and returned for a touchdown, and the long part is the recoverer's return from the ball to the dead spot, as "Out of scope" in docs/specs/m2-strip-sack-yards.md says. The engine session fixed what was wrong in the sim: the sack yards the box score books and, through `detail.fumbleSpot`, where the QB goes down. It does not shorten the return, which is the engine's outcome and is drawn at the recoverer's own speed (LC3).

Measured 2026-11-20, after the engine fix, over 1,000 app games: 6 of 3,457 sacks still have a raw whistle of 17.8 to 22.1 s (seed/play 40/6, 747/129, 18/63, 248/118, 269/133, 502/34). All six are strip-sacks returned 58 to 89 yd for a touchdown by a defensive lineman at his 5 yd/s top. They are still compressed by the 14 s cap, and R-C30 (QB on sacks) still fails on seed 747 play 129 (QB 1.39 x top at k 0.638).

Added 2026-11-21, two facts measured in the review of that day. LC3 adds about 0.8 to 1.3 s to those returns, because the recoverer now picks the ball up by the sack spot and carries it the whole way. Seed 144 play 127 with the app's ratings is over the cap only since LC3: 13,955 ms at the last commit (59e1f6f), 14,761 ms now. And a sack is not the only way past 14 s: a carry fumble returned about 57 yd or more by a lineman passes it too (a built fixture with a 61 yd return runs 14,603 ms; none was seen in 70 games).

**Open for Joseph, now specced.** A rule for these returns is written in "Revision 2026-11-21: long fumble returns fit the cap" below; it is not built and waits on his confirmation. Corrected 2026-11-21: "none was seen in 70 games" above holds for those 70 games only. In app games seeds 1 to 400, drawn with the app's ratings, 3 completed passes fumbled and returned by a defensive lineman pass the cap (seed/play 307/80, 301/6, 282/45), next to 5 strip-sacks.

Update 2026-11-16 (engine sack session, docs/specs/m2-strip-sack-yards.md): the long "sacks" were strip-sacks the defense recovered and returned for a touchdown, and the engine now records `detail.fumbleSpot` on every lost fumble that stands, so the QB goes down at the real fumble spot (a 0 to 9 yd loss on the four reported plays).

LC3. **A strip-sack's loose ball stays near the sack spot.** It pops 1.5 yd and rolls `fumble.rollYards` until the recoverer gets there, as a carry's fumble already does, and the recoverer returns it to the dead spot at his own top speed; the whistle is when he gets there. It used to fly from the sack spot to the dead spot (up to 90 yd) in 300 ms while the recoverer ran the whole way to the dead spot. With no known recoverer the ball goes to the dead spot in 300 ms after the sack as before. Display only: the dead spot, the recoverer and possession are the engine's.

There is no LC4: LC5 is numbered to match its criterion, LC-C5.

LC5. **A fumbled carry is timed to the fumble spot, and the return is the recoverer's** (added 2026-11-20, amended the same day: nothing is taken off the carrier's time). This covers a lost fumble on any carry that is not a sack: a run, a sneak, a scramble, a catch and run, a kickoff return, and a two-point try, which takes the same path. It applies whenever the play has a `detail.fumbleSpot`. The engine sets one on every lost fumble on a scrimmage play, and a fumble spot whose y is the dead spot's y counts like any other.

- **The carrier.** He runs to the fumble spot and the ball comes loose when he gets there. The time from the start of his carry (the handoff, the catch, the snap on a sneak) to the ball coming loose is the time `carry()` gives the same carry over the same points when it ends at the fumble spot with no fumble: the path's length at his own top speed plus the carry's slack. Nothing is taken off, so the fumble never draws him faster than the same carry with no fumble.
  - Corrected 2026-11-20: this bullet said "less 350 ms", and the first build did that. The spec was wrong, not the build. The 350 ms dates from when the pop and roll had to fit inside the carry's own end time. On a short path to the fumble spot it is a large share of the leg, so the carrier was drawn over his top speed to make it: 44 of the 52 lost-fumble carries in 150 app games peaked over 1.15 x his top before the fumble, up to 1.91 x ("LC5 as built"). The 14 s cap exists so that marks are not drawn faster than their top speed (LC1).
  - Before LC5 the carrier's time was sized from the path to the dead spot, where the defense's return ended. With the engine's fumble spot that drew the carrier in slow motion (seed 68 play 89, as the code review measured it: a QB taking 5.7 s to cover 7.5 yd) and then added the return on top.
- **The loose ball and the return, with a known recoverer.** One rule, shared with LC3's strip-sack (one helper in timeline.ts, `looseBall`). The ball pops 1.5 yd in 200 ms and rolls `fumble.rollYards` until the recoverer gets there. The roll lasts at least as long as the pop, so he picks the ball up no sooner than 400 ms after it came loose, and it never jumps onto a recoverer who is already there. He returns it from there to the dead spot at his own top speed: the path's length / his top speed, plus half his `accelMs` and half `decelMs`. The whistle is when he gets there. A fumble spot on the dead spot's y takes the same rule: the return is then the short run from where the ball rolled back to the dead spot. The first build kept the old timing for that case, and that is gone.
- **In bounds** (added 2026-11-21). The pop and the roll go toward +x. When that would end past the far sideline (the roll's end over `FIELD_WIDTH`, 53.3 yd, the bound that already stops the recoverer's mark), they go toward -x instead. The rule is in `looseBall`, so LC3's strip-sack takes it too. Before it, a ball that came loose within 2 yd of that sideline rolled out of bounds (about 0.15 yd on the plays seen), the recoverer's mark stopped at the sideline, the ball snapped onto him at the pick-up, and the return was timed for a path the ball did not travel: app games seed 207 play 127 and seed 211 play 74, and one built pass whose return ran 719 ms against LC-C5 (b)'s 689. Every loose ball whose +x roll stays in bounds is drawn exactly as before. Checked by hashing whole timelines before and after: in app games seeds 1 to 250 (44,559 plays, each drawn with the app's ratings and with none) only those two plays changed, and of the 7,298 timelines the spec tests draw (fumble-carry, strip-sack-ball, strip-sack-yards, timeline, oob-carry, kickoff-return) 4 changed, the 4 fumbles whose ball had gone past the sideline.
- **No known recoverer.** No return is drawn, as in LC3's fallback. The ball pops, goes from the pop to the dead spot in 150 ms, and the whistle is 350 ms after the ball came loose.
- **No fumble spot.** When `detail.fumbleSpot` is undefined the timeline is the same, key for key, as before LC5: the ball comes loose at the dead spot, 350 ms before the carry's own end. Today that is a fumble the offense keeps (class `fumble` or `fumbleCatch` with no turnover) and an old record. Corrected 2026-11-21: this bullet listed a kickoff or punt return as a live case. The engine sets no fumble on a kickoff or a punt today (the kick branches of packages/sim/src/engine/resolve.ts), so a kick return takes this path only from a built fixture or an old record.
- Labels are unchanged: the fumble label stays at the fumble spot, at the whistle.

Display only: the fumble spot, the dead spot, the recoverer and possession are the engine's. The engine sets `detail.fumbleSpot` on runs, scrambles, passes and two-point tries (docs/specs/m2-strip-sack-yards.md), not on kicks, so today a kickoff return reaches this only from a built fixture.

Rejected: a cap of about 21 s, sized only to fit those sacks. Rejected: not compressing the snap-to-throw phase and compressing only after the read; it fixes passes but not sacks, whose long phase is before the sack, and it rewrites a clock that every unnamed track in timeline.ts assumes is uniform. Rejected: capping each mark's drawn speed, which moves fact anchors (decision 10).

Cost: about 0.45% of plays now run 7 to 14 s at 1x. Open item 6 ("Is a long touchdown at 1x too long?") stays open for G3.

### Acceptance criteria

| # | Pass | Fail |
|---|---|---|
| LC-C1 | R-C12 as amended: live time is 1.8 to 14.0 s at 1x, read from `motion.json`, which holds `live` {minMs 1800, maxMs 14000, kneelMs 900, spikeMs 700}. | Out of range, or other values. |
| LC-C2 | A4 and R-C26 in test/game/qb-throw-pace.heavy.test.ts pass at their current bounds. R-C30 (QB on sacks) in test/game/routes-pace.heavy.test.ts passes on every sack whose raw whistle is 14 s or less. Status 2026-11-20: the engine fix has landed and the sacks over 14 s remain. They are the six strip-sack touchdown returns listed in LC2. R-C30 stays red on them (it fails on seed 747 play 129) until Joseph decides. They are listed, not hidden, and neither R-C30 nor its test is loosened. | Any QB over the bound on a play at k = 1. |
| LC-C3 (amended 2026-11-20) | No diff under `packages/sim` or `data/engine` for this revision. The only `packages/app/src` changes are in timeline.ts: LC3's strip-sack branch, LC5's fumbled carry in `carry()`, the loose-ball rule the two share (`looseBall`), the kickoff return's cut-speed estimate (it assumes the 350 ms only when there is no fumble spot), and the header comment's live range. The engine change of docs/specs/m2-strip-sack-yards.md is a separate change with its own R-C14 amendment (docs/DECISIONS.md). | Any other. |
| LC-C4 | On every strip-sack with a known recoverer, the ball is never more than 3 yd from the sack spot until the recoverer reaches it, the recoverer holds it from then to the whistle, and his peak speed on the return is at most 1.15 x his own top at k = 1. Peak speed (added 2026-11-20) is the shared measurement of "Revision 2026-11-15: natural motion", "Acceptance criteria (N1 to N7)": samples p_i = at(keys, snapAt + 25i) and the central difference v_i = \|p_{i+1} − p_{i−1}\| / 0.05 s, over the keys from the pick-up to the whistle. "At k = 1" means on the raw clock: the drawn speed x k is held to 1.15 x the mark's own top (`nat.top`), so a play the cap still compresses is not charged for the compression. | A ball jump, or a return faster than that. |
| LC-C5 (added 2026-11-20, amended the same day) | On the raw clock (drawn time from the snap / k), on every lost fumble that is not a sack and has a `detail.fumbleSpot`, on the dead spot's y or off it:<br>(a) **The carrier, time.** The ball leaves the carrier with its y at the fumble spot (within 0.5 yd). When the carry is at least 1 yd long, that happens at the twin's whistle, within one 25 ms key: the fumbled carry and its twin reach the fumble spot at the same time, and no 350 ms is taken off. The twin (defined 2026-11-21) is the same play with no fumble, ending at the fumble spot: the fumble class (`fumble` or `fumbleCatch`) and `detail.fumbleSpot` are removed, and the return's touchdown and out-of-bounds flags are dropped, because they belong to the return. As before, it has no turnover, no forcer or recoverer and no tackler, the offense is in possession, the dead spot is the fumble spot, and on a pass the `airYards` are the same. The two are compared when both carries start at the same place and time: the first sample with the ball on the carrier's mark is within one key and within 0.5 yd in both. That is every run, sneak and scramble measured. A pass can differ, because the catch is placed between the line and the dead spot, which on the fumbled play is where the return ended ("LC5 as built").<br>(a2) **The carrier, speed** (reworded 2026-11-21). The fumble adds no speed. From the first sample with the ball on the carrier to the last before it leaves him, his peak speed is at most his no-fumble twin's peak over the same window plus 0.01 x his own top (`nat.top`). The two are compared where the two carries start at the same place and time, as in (a), and both plays are drawn at the same k. A twin under the 1.8 s live floor is stretched (k above 1) and a fumbled play over the 14 s cap is compressed (k below 1), so their speeds are not comparable: those pairs are counted, not compared. Speed is measured as in LC-C4: the samples are p_i = at(keys, snapAt + 25i), and v_i is taken where i − 1 and i + 1 are both in the window. The absolute bound of 1.15 x his own top is not LC-C5's. It is N1 of "Revision 2026-11-15: natural motion", which has its own tests. This item used to state that absolute bound, and as worded it could not hold: 14 of the 52 lost-fumble carries in 150 app games peak over 1.15 x, and each one's twin peaks at the same value. They stay listed in "LC5 as built" with their causes (the fixed-time handoff mesh leg on 11 outside runs, the catch-near-rest slack on 3 passes) as known N1 misses that exist with or without a fumble.<br>(b) **A known recoverer.** The ball is never more than 3 yd from where it came loose until he reaches it. "Reaches it" means the pick-up, the sample from which the recoverer holds the ball, not the first sample within 0.1 yd of his mark (worded 2026-11-21): a recoverer running beside the rolling ball can be within 0.1 yd of it before the pick-up (seed 62 play 196 with no ratings, "LC5 as built"). He holds it from the pick-up to the whistle. The pick-up is at least 400 ms after the ball came loose, within one key. At the whistle the ball is on the engine's dead spot and he is the holder. His peak speed on the return is at most 1.15 x his own top, measured as in LC-C4. On a play that does not end out of bounds, the time from his pick-up to the whistle is d / his `nat.top` x 1000 + his `nat.accelMs` / 2 + `decelMs` / 2, within one 25 ms key, where d is the straight-line distance from the ball at the pick-up to the ball at the whistle. This holds with the fumble spot on the dead spot's y too (it used to keep the old timing there).<br>(c) **No known recoverer.** The whistle is 350 ms after the ball leaves the carrier, within one key. At the whistle the ball is on the dead spot and nobody holds it.<br>(d) **No fumble spot.** An event with no `detail.fumbleSpot` (a fumble the offense keeps, an old record; a kickoff or punt return only from a built fixture or an old record, as LC5 says) gives the same Timeline, key for key, as before LC5. What a test can read: the ball leaves the carrier at the dead spot 350 ms before the whistle of the same carry with no fumble, and with no known recoverer the whistle is that carry's whistle. That reading applies when the carry with no fumble lasts at least 375 ms (worded 2026-11-21). A shorter one loses the ball as it starts, and the whistle is 350 ms later: the old behaviour, unchanged, on 8 of the 54 kept fumbles in app games seeds 1 to 150. A fumble spot on the dead spot's y is no longer the same Timeline as none.<br>A two-point try that loses a fumble meets (a) to (d) as a run or a pass does. | A carrier timed from the path to the dead spot or run 350 ms short, a carrier drawn faster by the fumble than his twin allows, a return squeezed or stretched, or any change to a play with no fumble spot. |

Existing tests that change (none weakened): the R-C12 tests in packages/app/test/routes-pace.spec.test.ts read the new cap; the long touchdown run test checks it is no longer compressed (live past 7 s at k = 1) instead of "up to the 7 s cap".

LC5 as built (engineer, 2026-11-20). The app games are `playGame(seed, seed % 2 === 0 ? "home" : "away", seed)` from packages/app/test/support.ts, and play N is the N-th event with t === "play", counting from 1.

Two builds on 2026-11-20. The first took 350 ms off the carrier's time, as LC5 then said. The second, described here, takes nothing off and shares the loose-ball rule with LC3. Every figure below is from seeds 1 to 150 (26,753 plays) with no ratings passed to `timeline()` unless it says otherwise, and compares the first build with the second on the same events in one process. The 150 games hold 52 lost-fumble carries with a fumble spot (25 runs, 26 passes, 1 scramble; 35 with the fumble spot on the dead spot's y), all with a known recoverer.

- Raw whistle. Before LC5 (as the first build's note had it), first build, second build: seed 68 play 89 (qbSneak, line at the 52, fumble at the 47, defensive touchdown) 16,982, 12,077, 12,077 ms; seed 15 play 153 (insideRun) 6,979, 5,939, 5,939 ms; seed 78 play 6 (outsideRun) 8,392, 6,763, 7,009 ms. Seed 103 play 168 (outsideRun, fumble spot on the dead spot): first build 2,696 ms, second 3,093 ms. On all 52 the ball comes loose 347 to 350 ms later than in the first build (seed 68 play 89: 1,305 to 1,655 ms), and the whistle moves 0 to 901 ms later, 328 ms on average. It does not move on 8 plays, where the recoverer's own run to the ball sets the pick-up. No carry's raw whistle is over 14 s (longest 12,077 ms). Two plays are over 14 s before and after, both strip-sacks this build does not touch: seed 18 play 63 (21,511 ms) and seed 40 play 6 (22,052 ms). With the app's ratings there is a third, seed 144 play 127 (14,761 ms).
- (a2) as first worded (the absolute 1.15 x bound, now N1's: see LC-C5 (a2)), the reason for the second build. Carriers peaking over 1.15 x their own top between first holding the ball and losing it: 44 of 52 in the first build (worst 1.907 x), 14 of 52 in the second (worst 1.490 x; with the app's ratings 14 of 52, worst 1.672 x). The other 38 peak at 1.140 x or less.
- The 14 still over 1.15 x. Reworded 2026-11-21: these are known N1 misses, not LC-C5 misses, and they exist with or without a fumble. On each the twin's carrier peaks at the same value (to 0.001 x), so the fumble adds nothing and (a2) as reworded holds. Two causes, neither in the fumble code:
  - 11 outside runs handed to a back: seed/play 20/67, 39/71, 62/196, 78/6, 81/169, 83/27, 103/168, 137/98, 138/49, 142/153, 150/161, at 1.400 to 1.490 x. The peak is the first sample of the carry, 25 ms after the handoff. The back's run to the mesh point is timed to the fixed `handoffMs` (550 ms), so he takes the handoff at 1.43 to 1.52 x his top and carries that speed in. From 300 ms into the carry his peak is 0.82 to 0.91 x. This is the leg before the carry, on every outside run with that geometry, fumble or not.
  - 3 passes caught by a back: 62/4 (screenPass, 1.292 x), 136/108 (playAction, 1.238 x), 40/112 (playAction, 1.163 x). The peak is 725 to 775 ms into the carry. `carry()`'s slack gives a carry that does not start at the snap half his speed-up, as if he were already moving, and these backs catch the ball at 0.00 to 0.71 x their top. Checked on a throwaway copy: with his whole speed-up in the slack the three peak at 0.988, 1.040 and 1.040 x, and the two outside runs tried (20/67 and 78/6) do not change. LC5 says the fumbled carry uses the same slack as the carry with no fumble, so this is not changed here.
- (a), time. On the 42 plays whose carry is at least 1 yd long and starts where the twin's does (all 25 runs, the scramble and 16 passes), the ball leaves the carrier within 2.1 ms of the twin's whistle, read at 1 ms steps. Not compared: 6 passes caught on the fumble spot (a carry under 1 yd; the ball comes loose the carry's slack after the catch, 53 to 89 ms later than the twin's whistle), and 4 passes whose catch is drawn somewhere else than the twin's: 7/22, 41/118, 48/18 and 110/46 (1.0 to 5.9 yd apart; against the twin's whistle the ball comes loose 66 and 465 ms early on two, 143 and 512 ms late on the other two). On those four the return ended behind the fumble spot. The likely cause, read from the code and not traced play by play: the pass branch places the catch between the line and the dead spot, which on a fumbled play is where the return ended. That is outside `carry()`, the same in both builds, and open: it is not fixed here.
- (b). On all 52 the ball stays within 2.0 yd of where it came loose until the pick-up, the pick-up is 398 ms or more after it came loose (198 ms in the first build), the recoverer is the holder at the whistle with the ball on the dead spot, his return peaks at 1.024 x his top or less (1.027 x with the app's ratings), and in bounds the return time is within 2.5 ms of the formula (4.8 ms with the app's ratings; up to 351 ms off in the first build, on the plays with the fumble spot on the dead spot). One reading to know about: on seed 62 play 196 with no ratings the recoverer is the linebacker beside the carrier, and he runs next to the rolling ball. For about one key, 325 ms before the pick-up, the ball is 0.09 yd from his mark, then up to 0.38 yd ahead of him. A test that reads "reaches it" as the first sample within 0.1 yd (LC-C4's reading) sees a touch and then a gap on that play. It does not happen with the app's ratings.
- (d) and the count of changes, checked by diffing whole timelines from the two builds, not by reasoning. Games: 52 of 26,753 timelines changed and 52 were expected to, the 52 lost-fumble carries with a fumble spot; the same with the app's ratings. Byte-identical: every other play, among them all 38 strip-sacks and the 54 plays classed as a fumble with no turnover and no fumble spot (26 runs and 28 passes). The 150 games have no fumble on a kickoff or punt return, so that path rests on fixtures. Built fixtures: of 10,798, the 4,548 with a fumble spot on a run, sneak, scramble, pass, two-point try or kickoff return changed (852 of them with the fumble spot on the dead spot), and the other 6,250 are byte-identical: 4,501 runs, sneaks, scrambles, passes and two-point tries with no fumble spot, 12 kickoff returns and 9 punt returns with none, and 1,728 strip-sacks with and without a fumble spot and a known recoverer.
- Built fixtures on (a2), 4,500 runs, sneaks, scrambles, passes and two-point tries with a fumble spot. Leaving out the fixtures whose location is "right" and those with a raw whistle over 14 s, 28 of 2,874 peak over 1.15 x (1,711 in the first build). The 28 are one shape, a two-point pass run out of bounds from the 1, and its twin peaks at the same 1.242 x. Left out, and why: 676 fixtures whose location is "right" are over the bound (up to 9.4 x) because they send a carrier who lines up on the left across the field, and on all but one the twin is over it too (that one has a raw whistle over 14 s). Six more with a raw whistle over 14 s are over it (a defensive lineman returning the ball 74 yd or more; 1.23 to 2.25 x, and 1.22 to 2.24 x in the first build).
- Not seen in this build: the first build's known miss on (b), a recoverer already standing on the ball who started his return at speed (1.18 to 1.26 x for one key in its note; 1 of the 3,624 built fixtures with a known recoverer here, at 1.220 x). In this build no return in those 3,624 peaks over 1.077 x.
- Found, not fixed, the same in both builds: on 46 of the 51 plays read for it, the carrier's mark moves about 2 yd in one 25 ms key (6 to 9 x his top) in the 100 ms after the ball leaves him. It is after the ball is loose, so outside (a2). I did not trace the cause.

## Revision 2026-11-21: long fumble returns fit the cap

Specced 2026-11-21. Not built. Waiting on Joseph: the rule and the new key.

Goal: a long fumble return is drawn so the whole play fits under the 14 s live cap at 1x, so nobody is drawn over his top speed before the pick-up. For Joseph and players like him, watching at 1x. Joseph asked for this spec on 2026-11-21: "Yes, spec it", to the question "should long fumble returns be drawn at a designed open-field speed so they fit under 14 s (it needs a new key in motion.json), or left as they are?". He approved the spec, not the build. This answers "Open for Joseph" in LC2 above. Author: spec-writer.

Every rule and value here is **designed, not fitted**, and display only. No engine outcome, record, box score or why line changes.

### Problem (measured by the lead, 2026-11-21)

A fumble return is drawn at the recoverer's own top speed. Linemen (OL, DL) have a base top of 5 yd/s in `motion.json` `speed`, and the other positions 8 to 10.5. When the raw whistle passes `live.maxMs` the whole play is scaled by k < 1, which draws everyone over his top, the QB included (R-C30 is red on seed 747 play 129).

Sample: the working tree on 2026-11-21, app games `playGame(seed, seed % 2 === 0 ? "home" : "away", seed)` from packages/app/test/support.ts, league seed 2026, seeds 1 to 400, play N = the N-th event with t === "play". The table is drawn with the app's ratings. "Need" is the return speed at which the whistle lands on 14,000 ms: return yd / ((14,000 - pick-up - 300) / 1000). The 300 ms stands for half his `accelMs` plus half `decelMs`. It is the lead's approximation: by the bands in `motion.json` the real term is about 290 to 360 ms for a lineman and 425 to 575 ms for a 650 ms position. "k today" and "on screen today" (his own top / k) are my arithmetic from the measured columns.

| Seed/play | Kind, class | Raw whistle ms | Recoverer, own top yd/s | Pick-up ms | Return yd | Return ms | k today | On screen today yd/s | Need yd/s |
|---|---|---|---|---|---|---|---|---|---|
| 40/6 | sack | 22,020 | DL, 5.14 | 5,330 | 84.1 | 16,690 | 0.636 | 8.08 | 10.05 |
| 248/118 | sack | 20,520 | DL, 5.03 | 5,065 | 76.1 | 15,455 | 0.682 | 7.37 | 8.82 |
| 18/63 | sack | 20,101 | DL, 5.21 | 5,741 | 73.1 | 14,360 | 0.696 | 7.48 | 9.18 |
| 307/80 | pass, fumbleCatch | 20,072 | DL, 5.16 | 4,262 | 80.0 | 15,810 | 0.697 | 7.40 | 8.48 |
| 301/6 | pass, fumbleCatch | 20,015 | DL, 4.36 | 4,955 | 64.1 | 15,060 | 0.699 | 6.23 | 7.33 |
| 269/133 | sack | 18,246 | DL, 5.10 | 6,306 | 59.1 | 11,940 | 0.767 | 6.65 | 8.00 |
| 144/127 | sack | 14,761 | S, 8.55 | 3,306 | 94.1 | 11,455 | 0.948 | 9.01 | 9.05 |
| 282/45 | pass, fumbleCatch | 14,351 | DL, 5.56 | 6,261 | 43.1 | 8,090 | 0.976 | 5.70 | 5.80 |
| 747/129 (outside 1 to 400) | sack | 21,268 | DL, 5.23 | 3,703 | 90.0 | 17,565 (raw less pick-up) | 0.658 | 7.95 | 9.01 |
| 502/34 (outside 1 to 400) | sack | 17,300 | DL, 5.27 | 4,405 | 66.1 | 12,895 (raw less pick-up) | 0.809 | 6.51 | 7.11 |

- In 400 games, 8 plays pass the cap with the app's ratings: 5 strip-sacks and 3 completed passes fumbled and returned. All 8 are returns through `looseBall`. No interception, run, kickoff or punt in the 400 passes it. GAP: the number of plays in those 400 games, so no share is given.
- This corrects LC2: "none was seen in 70 games" was true of 70 games, but a fumbled carry does pass the cap in games (3 in 400).
- 144/127 is a safety, not a lineman: his own top does not fit either. His real term, read back from his return time, is about 449 ms, which puts his need at about 9.19, not 9.05.
- With no ratings, the same plays: 40/6 22,052 ms (need 9.70), 18/63 21,511 (9.73), 248/118 20,806 (8.88), 307/80 20,557 (8.57), 269/133 18,671 (8.11), 301/6 17,805 (7.00), 282/45 15,848 (6.28). 144/127 is under the cap (13,183). So 7 plays pass it unrated. Outside seeds 1 to 400, unrated (the lead's measurement of 2026-11-21, added after the spec was drafted): 747/129 21,957 ms, pick-up 3,742, return 90.0 yd, need 9.04; 502/34 17,757 ms, pick-up 4,517, return 66.1 yd, need 7.20. Both fit at 10.5. The R-C30 heavy check draws with no ratings, so that is the reading its gate needs.
- Under the cap, for scale (rated): 203/20 interception by a CB (own top 10.74), 13,431 ms, return path 111.0 yd (13,940 unrated); 371/55 interception by a CB, 12,854; 68/89 run fumble returned by a DL, 12,839; 139/117 sack returned by an LB, 12,539; 93/47 kickoff return touchdown, 12,527.
- GAP: seeds 401 to 1,000 were swept for sacks only, so fumbled carries over the cap there are not known.

### Decision (designed, display only)

LR1. **Fit the return to the cap.** In `looseBall`, the recoverer returns the ball at his own top speed, as today, unless the whistle would then pass `live.maxMs`. In that case his return speed is the one that puts the whistle on `live.maxMs`, and never more than a designed bound. If even the bound does not fit, he runs at the bound and uniform scaling handles the rest (LC1). Only the return leg and the whistle change. The fumble spot, the pick-up's time and place, the recoverer, possession and the dead spot do not.

LR2. **The formula**, in `looseBall`'s own terms. P = the pick-up, raw ms after the snap (`tRec`). L = the length of the return path, from where the ball rolled to, to the dead spot (by the out-of-bounds path when the play ends out of bounds). own = his own top (`speedOf`). A = half his own `accelMs` (`accOf`) + half `decelMs`. cap = `live.maxMs`. bound = `fumble.returnMaxSpeed`.

1. U = P + L / own x 1000 + A. This is today's whistle.
2. If U is at most cap: return speed s = own and the whistle is U. Nothing changes, to the byte (LR-C2, LR-C3).
3. Otherwise vmax = max(own, bound) and room = cap - P - A.
   - If room is above 0 and L / room x 1000 is at most vmax: s = L / room x 1000, and the whistle is cap itself, not a recomputed sum, so k is exactly 1.
   - If not: s = vmax and the whistle is P + L / vmax x 1000 + A, which is over cap. The play is scaled uniformly as today, with a k nearer 1 than today's.
4. The return leg, the ball's hold on him and the recovery label end at that whistle, as they end at `t2` today. His `accelMs` stays his own, and `nat.top` stays his own top.

Three things here are mine, added to the lead's draft. The bound is max(own, bound), so it never slows a recoverer whose own top is above it (a rated CB at 10.74). The fitted whistle is the cap itself, so k = 1 exactly and the frames before the pick-up can be compared with no tolerance. And s rises smoothly from own as U passes the cap, so there is no jump between a 13.9 s play and a 14.1 s play.

LR3. **New key `fumble.returnMaxSpeed`, yd/s, designed.** Proposed value 10.5, the fastest base position speed in `speed` (WR and CB), so no return is drawn faster than the fastest position's base top. It is a schema change to `data/ui/motion.json` and needs Joseph's yes before the build. `parseMotion` requires it: a number above 0. Note for the lead: R-C13 says `parseMotion` rejects a malformed new key. It does not reject unknown keys, and `parseMotion` has no such check today (`onlyKeys` in templates.ts is used for route and waypoint objects only).

LR4. **Scope: every return drawn by `looseBall`, and nothing else.**
- In: a strip-sack with a known recoverer (LC3), and a lost fumble with a fumble spot and a known recoverer on a run, sneak, scramble, catch and run or two-point try (LC5). A kickoff return with a fumble spot takes the same helper, so it takes the rule, but the engine sets no fumble on a kick today and it is reached only from a built fixture.
- Out: interception returns. They do not go through `looseBall` (the branch times the return with `travel`). A lineman cannot be named interceptor with the shipped data: `interceptor` in data/engine/participants.json draws from CB, S and LB only and has no fallback list. None passed the cap in 400 games. The longest is 13,940 ms unrated, 60 ms under, so one over 14 s is possible and is left as it is (Open 4).
- Out: an interception fumbled back to the offense (no return is drawn after the fumble), a fumble with no fumble spot (LC-C5 (d), kept key for key), a fumble with no known recoverer (no return is drawn), and kick and punt returns.

LR5. **What else moves on a fitted play.** Read from timeline.ts, not measured.
- On the raw clock, only the end of the return leg, the end of the ball's hold on the recoverer and the time of the recovery label move. Everything up to the pick-up keeps its raw time.
- On the screen, k goes from under 1 to 1. Everything before the pick-up is drawn later and slower than today, at its raw time and at each mark's own speed. The whistle stays where it is today, at the snap + 14,000 ms. So `liveEnd`, the labels placed at the whistle (the recovery label, "Touchdown", "Standout", flags), the settle, the whistle hold and the turnover and touchdown `moments` holds all start when they do today, and the play's total time at 1x is the same.
- Nobody but the ball is timed to the returner. Every other mark runs to `liveEnd` on his own rule: unnamed defenders and released linemen pursue the ball (aimed `pursuit.leadMs` ahead of it), marks whose own legs are over drift toward it at 0.6 x their top (`idleUntil`), template finishes and blocks run on, and the sacked QB and his sacker stay down. They now move at their own top during the return (today at top / k), so the returner pulls away from them faster than today. Their final spots differ from today's. The ball, the holder and the dead spot at the final frame do not.
- A named tackler (a return that ends in a tackle, not a touchdown) still runs to the ball's last spot and arrives at the whistle (`tacklerRun`). See the edge cases.
- The natural-motion record lists the fitted return as an anchor-demanded leg (NM3: its mean is over 1.15 x his own top), by the bookkeeping that exists today.

LR6. **When it does not fit.** The return fits when L is at most vmax x (cap - P - A) / 1000. At 10.5 yd/s and A = 300 ms (the lineman approximation), the longest return that fits is 112.3 yd for a pick-up at 3,000 ms, 101.8 yd at 4,000, 91.3 at 5,000, 80.8 at 6,000 and 70.3 at 7,000. The longest fumble return the field allows is about 100 yd (a fumble spot of at most 99 and a defensive touchdown drawn at -1, docs/specs/m2-strip-sack-yards.md), and it fits only when the pick-up is at 4,176 ms or sooner. All ten measured plays fit at 10.5. The tightest is 40/6, which needs 10.05 (about 10.1 with his real term). A late pick-up and a long return will not fit: 269/133's pick-up (6,306 ms) with a return of 78 yd or more is one. Then he runs at the bound, the raw whistle is over the cap, the play is scaled as today, and R-C30 can still fail on such a sack. LR-C9 says how that is reported.

### The cost, stated plainly

On a fitted play a lineman is drawn on the return at 5.8 to 10.05 yd/s (the "need" column), which is 1.04 to 1.96 x his own top on the ten plays, and could reach about 2.4 x (10.5 against the slowest lineman seen, 4.36). It is the return leg compressed instead of the whole play. Against today's screen: the returner goes from 5.70 to 9.01 yd/s to 5.80 to 10.05 (the largest rise is 40/6, 8.08 to 10.05), and everyone else goes from 1.03 to 1.57 x his own top (1 / k) to exactly his own top. The same lineman is drawn at different speeds on different plays, by how long the return is.

### Alternatives, with their measured outcome

- **Recommended: LR1.** One rule, one key. Only plays over the cap change (8 in 400 games), which a hash of every timeline before and after can prove. Everything before the pick-up is at k = 1, so the QB is no longer drawn over his top.
- **A. A fixed open-field floor for every fumble return** (he runs at max(own top, value)). It fits all ten plays only at 10.05 or more, so 10.5. Then every fumble return by a lineman, short ones included, is drawn at a wide receiver's speed. DL hold 35 of the 100 share points of `defenseRecoverer` in data/engine/participants.json. GAP: the count of lineman fumble returns in the 400 games.
- **C. A realistic open-field speed for a lineman carrying the ball** (for example 8 yd/s, designed). At 8, by pick-up + return yd / 8 x 1000 + 300 ms: 40/6 about 16.1 s, 747/129 about 15.3 s, 18/63 about 15.2 s, 248/118 about 14.9 s, 307/80 about 14.6 s, 144/127 unchanged at 14.8 s (his own top is above 8), and 269/133 about 14.0 s, too close to call. Three fit (301/6, 502/34, 282/45). C alone does not meet the goal. It may be worth its own look at the G3 playtest (does a 5 yd/s lineman return read right?), outside this build. GAP: no primary source for a lineman's open-field speed was checked. `motion.json`'s note already says its speeds are unverified.
- **Leave it, or raise the cap to about 22 s.** The cap of about 21 s is rejected in the 2026-11-16 revision. Leaving it keeps R-C30 red on 747/129.

### Against the 2026-11-16 "Rejected" paragraph

- "Capping each mark's drawn speed, which moves fact anchors (decision 10)." LR1 caps nobody's speed. It raises one mark's speed on one leg. No anchor's place moves, and no anchor's raw time moves except the whistle. The whistle time is not an engine fact: it is the timeline's own design, and everything timed to it reads `liveEnd`, which stays at the snap + 14,000 ms on screen (LR5). On screen the anchors that move are the ones before the pick-up, which go back to their raw times. That is the goal.
- "Compressing only after the read ... rewrites a clock that every unnamed track in timeline.ts assumes is uniform." LR1 keeps one k for the whole play. It changes a planned time on the raw clock, as LC5 and QD3 did, and adds no second clock.
- What is left of that objection: for the returner alone, the play does run at two rates. Pursuers chase him at their own top while he runs at up to about twice his. That is the cost above, and it is why the bound exists.

### Edge cases and states

| State | Behaviour |
|---|---|
| Own-top whistle at or under the cap | Unchanged, key for key (LR-C2, LR-C3). |
| Over the cap, fits at or under the bound | Whistle on the cap, k = 1, return at the fitted speed. |
| Over the cap, does not fit at the bound | Return at max(own top, bound), still scaled, k nearer 1 than today (LR6). |
| Recoverer's own top at or above the bound | He runs at his own top. Same drawing as today. |
| Pick-up so late that cap - P - A is 0 or less | Return at max(own top, bound), scaled. |
| Return that ends out of bounds | L is the out-of-bounds path. Same rule. |
| Return that ends in a tackle | The named tackler arrives at the whistle as today. He is now measured against his own top, not top / k, so the tackler gate of docs/specs/m2-plausible-tackler.md can read differently on that play. Reported by the playtester (LR-M3), not gated here. None of the ten plays ends in a tackle: each has `end.spot` -1, a defensive touchdown (the lead's measurement of 2026-11-21), so this state rests on built fixtures. |
| Recoverer is also the sacker | Same rule. He goes on from the end of his own path, as today. |
| With ratings, and with none | Same rule. Own top and A differ, so the same play can be fitted in one and not the other (144/127). |
| `ctx.natural = false` | Same rule. It is in the plan, before natural motion. |
| 2x | The same keys at double rate. |
| Skip, reduced motion | The final frame. The ball and the holder are on the dead spot as today. Other marks' final spots can differ on a fitted play (LR5). |
| `fumble.returnMaxSpeed` missing or bad | The existing "Game data failed its check: data/ui/motion.json". |

### Acceptance criteria

Readings shared by the rows. The raw clock is (t - snapAt) / k. The pick-up, d and "peak speed" are read as LC-C4 and LC-C5 (b) read them. The **own-top whistle** is U = pick-up (raw ms after the snap) + d / `nat.top` x 1000 + `nat.accelMs` / 2 + `decelMs` / 2. A return is **fitted** when U is more than one 25 ms key over `live.maxMs`, and **unfitted** when U is at least one key under it. Within one key of the cap either reading passes. The **return speed** s is d / (return ms - `nat.accelMs` / 2 - `decelMs` / 2) x 1000, with the return ms from the pick-up to the whistle on the raw clock. "The ten plays" are the table's, drawn with the app's ratings. With no ratings they are the seven listed plus 747/129 and 502/34, nine plays.

| # | Pass | Fail |
|---|---|---|
| LR-C1 | `motion.json` holds `fumble` {rollYards 0.5, returnMaxSpeed 10.5}, or the value Joseph confirms. `parseMotion` throws when `fumble.returnMaxSpeed` is missing, is not a number, or is 0 or less. The shipped file parses. R-C13's malformed-file case gains the key. | A bad value loads. |
| LR-C2 | Unfitted plays do not read the key. Every play with an unfitted return, and every play with no `looseBall` return, gives the same Timeline key for key when the test's motion object has `fumble.returnMaxSpeed` changed to another value above 0 (two test values, one below 10.5 and one above). Sample: the fumble-carry and strip-sack-ball tests' games and built fixtures, rated and unrated. | The key changes a play under the cap. |
| LR-C3 | Before and after, once, by hashing whole timelines. Every timeline whose raw whistle is 14,000 ms or less before the build is byte-identical after it. Sample: app games seeds 1 to 400, each play drawn with the app's ratings and with none. The changed set is exactly the 8 rated and 7 unrated plays listed above. Among the timelines the spec tests draw (fumble-carry, strip-sack-ball, strip-sack-yards, timeline, oob-carry, kickoff-return), only fixtures whose raw whistle is over 14,000 ms before the build change. The counts go in PERF.md. | Any other timeline changes, or a listed one does not. |
| LR-C4 | On each of the ten plays the raw whistle is `live.maxMs` (14,000 ms) within one 25 ms key, k is 1, and the live time is 14.0 s. | A play still over the cap, or one cut short of it. |
| LR-C5 | On each of the ten plays, against the same event drawn with the same code and a test motion object whose `live.maxMs` is lifted (a test constant high enough that no return is fitted): (a) the passer's keys from the snap to the sack, or to the throw, are identical; (b) the ball's keys, the carrier's and the recoverer's are identical up to the pick-up; (c) every other mark's keys are identical up to the pick-up less `pursuit.leadMs` less `natural.smoothMs`. No tolerance, as R-C9 compares. The window in (c) is my reading of the code (pursuit aims `leadMs` ahead of the ball, and smoothing reaches back), not a measurement. GAP: whether any unnamed track depends on `liveEnd` before the pick-up. If the build shows a difference inside these windows, the engineer reports the mark, the time and the size. The window is not widened without the lead. | The fit leaks into the play before the pick-up. |
| LR-C6 | On every fitted return, in games and in built fixtures: `nat.top` < s, and s is at most max(`nat.top`, `fumble.returnMaxSpeed`), within one key of return time. His peak speed on the return is at most 1.15 x s on the raw clock, measured as in LC-C4. When s is under that maximum by more than one key of return time, the raw whistle is `live.maxMs` within one key. `nat.top` and `nat.accelMs` are his own values, unchanged. | A return under his own top, over the bound, or with a pop. |
| LR-C7 | The facts hold on every fitted play: LC-C4's and LC-C5 (b)'s ball checks pass unchanged (within 3 yd of where it came loose until the pick-up, the pick-up 400 ms or more after it came loose, he holds it from the pick-up to the whistle, the ball on the engine's dead spot at the whistle, he is the holder). The recovery label keeps its text and place and is at the whistle. No governor warning in `tl.warnings`. | A moved fact, a dropped ball, or a warning. |
| LR-C8 | Does not fit, on a built fixture (a late pick-up and a long return, sized from LR6): s equals max(`nat.top`, bound) within one key of return time, the raw whistle is over `live.maxMs`, the live time is 14.0 s, and k is above the k of the same event drawn with the key set below his own top. A second fixture whose recoverer's own top is at or above the bound is drawn at his own top. | A return over the bound, or a cap that is passed on screen. |
| LR-C9 | Heavy, 1,000 games, tests unchanged. R-C30 (QB on sacks) in test/game/routes-pace.heavy.test.ts passes with 0 over. If any sack is still over, it is a strip-sack whose return does not fit at the bound (LR6), and each is listed in PERF.md with seed/play, pick-up, return yards and k. Any other failing sack is a FLAG. A4 and R-C26 in test/game/qb-throw-pace.heavy.test.ts pass at their current bounds. R-C15 holds. Neither test is loosened. | A QB over his top on a play that fits, or a loosened test. |
| LR-C10 | Out-of-scope branches are untouched: LC-C5 (c) and (d) pass unchanged, with (d)'s key-for-key digest. The timeline, kickoff-return and oob-carry spec tests pass unchanged. | A change outside `looseBall`'s returns. |
| LR-C11 | No diff under `packages/sim` or `data/engine` (R-C14). The only `packages/app/src` changes are `looseBall` in timeline.ts, and the `Motion` type and `parseMotion` in templates.ts. `data/ui/motion.json` changes only by the new key and its note. | Any other. |
| LR-C12 | R-C12 holds with its tests unchanged: live time 1.8 to 14.0 s, 2x halves every phase, skip and reduced motion show the final post-settle frame. | Out of range, or a change to 2x or skip. |
| LR-C13 | `pnpm test && pnpm lint && pnpm typecheck` pass. `pnpm test:heavy` shows no new failure (run at LR-M3). The new checks can fail: a test shows that a fitted return drawn at 1.3 x its fitted speed, and a fitted play whose whistle is 100 ms past the cap, are both caught. | A check that cannot fail. |
| LR-G1 | Joseph, or the lead at G3, watches at least three of the ten plays at 1x, a sack and a completion among them, and says whether the lineman's return reads right. | Not run. |

### Criteria reworded at build (none weakened)

These take effect when the build lands. The rows above this section are not edited until then. Plays under the cap are held to exactly the old bounds.

- **LC-C4.** "His peak speed on the return is at most 1.15 x his own top at k = 1" stays as written for every unfitted return. On a fitted return the bound is 1.15 x s (LR-C6). Reads it: packages/app/test/strip-sack-ball.spec.test.ts, `lcC4()`, in the built-fixture test, the simulated-games tests (rated and unrated) and "the four reported plays" (502/34 and 747/129 are fitted). Its test "most fixtures are drawn on the raw clock" keeps its rule. Fixtures that were scaled by the cap move to k = 1 when they fit.
- **LC-C5 (b).** The peak bound as LC-C4. The time from the pick-up to the whistle stays d / `nat.top` x 1000 + `nat.accelMs` / 2 + `decelMs` / 2 within one key on every unfitted return. On a fitted one it is that formula with s in place of `nat.top`, which is LR-C4 and LR-C6. Reads it: packages/app/test/fumble-carry.spec.test.ts, the (b) tests on built fixtures and on games.
- **LC-C5 (a2).** No rewording. A fitted play is now at k = 1, so pairs that were "counted, not compared" for being over the cap are compared. That is stricter. The comment by `A2_COMPARED` ("in 50 the fumbled play is over the 14 s cap") goes out of date, and the floors may be raised, never lowered.
- **LC-C2.** The criterion stands. Its status line changes: the listed sacks fit, and R-C30 is expected green over 1,000 games (LR-C9). Until the heavy run says so, it is not recorded as green.
- **LC-C3.** Not reworded. It scopes the 2026-11-16 revision. This revision's files are LR-C11.
- **R-C13.** `motion.json` also holds `fumble.returnMaxSpeed`, and `parseMotion` rejects it when missing, not a number or not above 0 (LR-C1).
- **N1 and N2.** No rewording. A fitted return is an anchor-demanded leg under NM3 as worded. One conflict to know about: row 2.3 of docs/specs/m2-plausible-tackler.md (N1-cap) holds any demanded leg in the fixtures to 1.5 x own top. I found no test by that name, and ALL_FIXTURES holds no fumble with a fumble spot, so nothing fails today. A fitted lineman return in that fixture set would break 2.3 as worded (Open 6).

### Milestones

Each one can ship on its own. None starts before Joseph confirms (below).

- **LR-M1, the key (engineer).** `fumble.returnMaxSpeed` in `motion.json`, with a line in the file's note, the `Motion` type and `parseMotion`. No drawing changes. Done when LR-C1 passes and every timeline is byte-identical.
- **LR-M2, the rule (engineer, then code-reviewer on the diff and test-writer against LR-C1 to LR-C13, in parallel).** Before changing timeline.ts the engineer records the before hashes for LR-C3 from the working tree as it stands. timeline.ts holds uncommitted LC3 and LC5 work, so commit 59e1f6f is not the baseline. No stash and no reset: other sessions share this checkout. Done when LR-C1, LR-C2, LR-C4 to LR-C8 and LR-C10 to LR-C13 pass (the heavy part of LR-C13 aside) and both checks are clean. FLAGS go back to the engineer, then both check again. LR-C3 and LR-C9 are LR-M3's.
- **LR-M3, playtest gate (playtester).** The 1,000-game heavy runs of routes-pace and qb-throw-pace (LR-C9), the hash comparison of LR-C3, the unrated readings for 747/129 and 502/34, any fitted return that ends in a tackle with the tackler's peak against his own top, and LR-G1. Results go in PERF.md. LC-C2's status and the DECISIONS.md entry are updated then.

Dependencies and sequencing: Joseph's confirmation first. LR-M1 before LR-M2, or both in one pass. No new dependency and no engine change. The R-C30 heavy check is red today and stays red until LR-M2 lands.

### Locked, and likely to change

- Locked once Joseph confirms: display only, the engine's facts never move, the cap stays 14,000 ms, plays under the cap stay byte-identical, the bound never slows anyone below his own top, one k per play.
- Likely to change: the value 10.5 (playtest), the key's name, whether interception returns join the rule, and a lineman's open-field speed if alternative C is taken up at G3. The seed and play lists move whenever an engine change shifts the games.

### Open, and what Joseph has to confirm before the engineer starts

1. **The rule (Joseph).** LR1, fit the return to the cap (recommended), or alternative A, or leave it as it is. C alone does not meet the goal.
2. **The schema change (Joseph, ask-first).** A new key `fumble.returnMaxSpeed` in data/ui/motion.json, with its name and its value. At 10.5 all ten plays fit. At 10, 40/6 with ratings misses by about 40 ms by the 300 ms approximation (k about 0.997). A variant needs no key: take the bound as the highest value in `speed`. It avoids the schema change but cannot be tuned apart from WR and CB speed, and it moves if those do.
3. **The file's `version` (Joseph or the lead).** Resolved 2026-11-29: Joseph set it to 7 ("Yes, use 7"); the file was at 6, not 4, when this was settled. Original text: It is 4. Versions 3 and 4 came with new top-level blocks (`natural`, `kickReturn`). `miss` and the new `throwHold.leafMaxMs` entries were added with no bump. Open: whether one new entry in `fumble` bumps it.
4. **Scope (Joseph).** `looseBall` returns only. Interception returns are left out. None passed the cap in 400 games, and the longest is 60 ms under it unrated.
5. **A look question for G3, not this build.** Does a lineman returning a fumble at 5 yd/s read right on plays under the cap (alternative C)?
6. **N1-cap (lead).** Whether row 2.3 of docs/specs/m2-plausible-tackler.md exempts a fitted return, if a fixture ever holds one.
7. **GAPs to fill at LR-M3 or before:** carries over the cap in seeds 401 to 1,000; the play count for seeds 1 to 400; the count of lineman fumble returns (for A); whether unnamed tracks depend on `liveEnd` before the pick-up (LR-C5).

## Revision 2026-11-15: natural motion

Status: draft, for build after the lead confirms NM-Open 1 and 2. Amends "Motion" (contract 4, "Acceleration and deceleration", "Blocks engaging and holding", "The settle") and the 2026-11-14 revision where they conflict. Every value here is **designed, not fitted**, and none of it is derived from tracking data.

### Problem

Joseph, twice: "make the movement of the players more natural, it's still so stiff."

The lead probed the COMPLETE, RUN and SACK fixtures (speed in yd/s every 50 ms, `packages/app/test/zz-motion-probe.test.ts`). I traced each finding to code:

1. **Clones.** Players at the same position have identical speed curves (RUN: CB1, CB2 and CB3 sample for sample; SACK: LB1 = LB2, DL1 = DL4; OL1 to OL5 nearly identical). Cause: one `speed`, `accelMs` and `reactionMs` per group, and a start offset of `i % 3` × 15 ms that repeats every third slot.
2. **Cruise control.** WR, CB and S hold exactly 10.5 or 10.0 for 2 s or more. Cause: `pursue()` and `follow()` clamp to top speed and hold it, and `cruise()` holds `continuePace` × top.
3. **Pops of 15 to 38 yd/s** for one sample (COMPLETE: LB1 36.3, LB2 38.5, WR3 14.9; RUN: DL3 15.9). Sources I can see in the code, for the engineer or debugger to confirm with the probe before fixing:
   - `drive()` with `restStart: false` starts at the leg's mean speed whatever the incoming speed was (converge run, timeline.ts 1175; `toCatch` bend, 1472; `tacklerRun`, 1629).
   - `ringFix` radial push: a mark inside the ring jumps out to it, turning up to 45 degrees per key. The LB pops on a short pass fit a ball in flight passing over the linebackers.
   - `settle()`: a defender who would end inside the ring is placed on it in one key (motion.ts 366 to 370).
   - `follow()` lock (stalk): on contact he takes the defender's velocity in one key.
4. **Abrupt drops (9 to 3.5, 10 to 1 in 100 ms).** `driftSamples()` is hyperbolic. From v0 = 9.45 yd/s with L = 1 yd its first deceleration is 2·v0²/L, about 180 yd/s². Every `sit` and `block` finish, the end of every pause and the lineman engagement start this way.
5. **Statue line.** The same hyperbola makes engaged linemen creep at 0.1 to 0.3 yd/s, "still" on about 30 of 75 samples on a pass. DL hold a flat 5.0 in pursuit.

### User and what the viewer reads first

Same user: Joseph and players like him, watching the all-22 view at 1x. Assumption that carries this revision: **"stiff" means machine regularity (identical twins, perfect cruise, instant speed changes, frozen linemen), not missing body detail.** Test: G5 below. If Joseph still says "stiff", ask which player and which moment, and log it.

Reading order stays: the ball, then the carrier and the man closing on him, then routes and coverage, then the line. So the new secondary motion (wobble, sway, hand fight) is kept small enough that it never outranks the ball. The sway and push amplitudes (0.2 to 0.3 yd, about 3 to 4 px at 13.3 px per yard) are under the carrier ring's 6 px offset.

### Decisions

NM1. **One motion governor shapes every mark's keys, after the existing builders.** A new pure function in motion.ts takes a mark's raw keys (what timeline builds today), his limits and his anchors. It returns keys on the same 25 ms grid that track the raw path under four limits:
- speed-up at most top / `accelMs`;
- slow-down at most top / `decelMs`;
- lateral acceleration at most `natural.govern.lateralAccel`, raised to `breakLateralAccel` inside designed break and cut arcs (the fillet arcs, flagged by the builder), so plants and cuts keep their shape;
- the change in acceleration spread over at least `jerkMs`, so there is no flip from full speed-up to full braking in one key.

Why: the measured problems sit at about 15 seams across many builders. A single shaping pass fixes all of them and every seam a later builder adds, and its output is what is drawn and tested (decision 8). Rejected: fixing each builder only. Plateaus and clones would remain, and each new builder would bring new seams. Rejected: easing in the animator, because decision 8 forbids it. Rejected: two-sided smoothing (a centered filter over the keys). It moves anchors, and it pulls post-read motion into pre-read frames, which breaks R-C9 and P3. Final.

NM2. **The governor is causal.** Its output at t depends on raw keys up to t + `lookaheadMs` (25 ms, one key) and on anchors, never beyond a mark's **departure**. A mark departs when he leaves his unnamed track: the read plus his reaction for a pursuer, the throw for the target, `conv.read` for a converging defender, the read for the tackler. Call-only anchors (the snap, the mesh, the drop end) may be looked ahead to at any time. Result anchors (catch, tackle, sack, end spot) may only be looked ahead to from keys at or after the departure. Why: a named player is then exactly his unnamed self until he departs, so R-C7, R-C9 and R-C20 hold by construction. Final.

NM3. **Anchors are met by a blend, not a jump (decision 10 kept).** Over the last `anchorBlendMs` before each anchor, the governed offset from raw is blended to zero with smoothstep. The window starts no earlier than the mark's departure. At the anchor, time and place are exact. A leg whose anchors need a mean speed above 1.15 × top is **anchor-demanded**: the speed may rise as far as the anchor needs (the existing "speed rises with no cap" rule), with the limits in N1 and N2. The ball in a hold rides the holder's final keys, so "the engine's holder has the ball" holds on what is drawn. Build order (facts and holders, then the ball, then everyone else) is the engineer's call. Final.

NM3 revision (2026-11-29, the engineer's build of the 2026-11-28 kick-leg fix, scoped after code review): a leg starts at the mark's departure, at an anchor, or at one of his own leg stops, as before. One start is added: for a mark that is a fact from the snap (a named mark whose departure is the snap: the kicker, a kick returner, an onside recoverer), the first leg runs from the snap to his first anchor, so a hurried run to a catch is listed as anchor-demanded when its mean is over 1.15 x top. No other mark gets the snap as a stop. Measured on ALL_FIXTURES plus the kickoff fixtures, the legs this lists that weren't listed before are exactly two: ONSIDE_KICKERS OLB1, snap to 1407 ms, mean 16.57 yd/s (top 7.44), and ONSIDE_RECEIVERS XWR1, snap to 1407 ms, mean 34.18 yd/s (top 7.82).

NM4. **Per-player variation, deterministic, from the hash of the player id (amends contract 4).** For each mark, u = FNV-1a 32-bit of `${playerId}|${salt}` divided by 2^32. With no player id, the slot is used. The variation is **stratified within a group**: same side, same position, ranked by u, then r of n maps to −1 + 2r/(n − 1) (2u − 1 when n = 1). So no two marks in a group ever get the same value. It applies to:
- top speed × (1 + `spread.topShare` × s);
- `accelMs` × (1 + `spread.accelShare` × s′);
- `reactionMs` + `spread.reactionMs` × s″;
- start + `spread.startMs` × s‴, clamped to 0 or later, with the QB and the snapper exempt because the snap is an anchor.

Each uses its own salt. The variation comes only from the id and the on-field set, both known before the snap, never from calls, target or result. It never changes a route shape, a choice or a card (decision 3, R1). Everything that reads `speed`, `accelMs` or `reactionMs` (R8's throw timing, the pursuit start, the stalk bound) uses the mark's own value. Why stratified: a plain hash can give two corners nearly the same value by chance, which is a clone again. Rejected: seeded randomness, because contract 4 forbids it and it can't be reproduced in tests. Rejected: rating-scaled speed, because decision 12 stands. ±3% is about 0.3 yd/s, which I assume nobody can rank by eye (NM-Open 3). Final in structure, values open.

NM5. **No cruise plateau.** On cruise stretches only, the governor plays the raw track through a time warp τ′(t) = 1 + `wobble.share` × sin(2πt / P + φ). P is between `periodMinMs` and `periodMaxMs`, and P and φ come from the mark's hash. The path is unchanged (a warp keeps its shape) and the position offset stays under about 0.06 yd. The warp fades to zero inside plants, arcs, re-accelerations and anchor blends, so R-C6's monotone plant still holds. Pursuit and follow run on top of it. Why: speed that breathes reads as a runner. A clamp at exactly top reads as a machine. Rejected: random noise per key, which flickers. Final in structure, values open.

NM6. **Seams carry velocity at the source as well.** The governor must not hide a broken builder, which is why N6 caps its offset from raw. The engineer fixes these sources:
- `drive()` with `restStart: false` starts at the incoming velocity and ramps within limits;
- the `follow()` lock blends to the defender's velocity over `govern.jerkMs`;
- the `ringFix` and `settle` ring pushes become a repulsion that starts at ring + 0.5 yd, applied inside the governor's step, so a mark slides along the ring instead of jumping onto it;
- `driftSamples` is replaced by an eased stop: deceleration within `decelMs`, then the idle sway (NM7).

The contract 3 ring itself stays a hard rule (see NM-Open 1 for the ball in flight). Final.

NM7. **Nobody is a statue, and nobody is drawn winning.**
- **Engaged linemen (amends "Blocks engaging and holding").** The pocket set or run drift is eased (smoothstep over the time it takes at `pocket.pace` or `sit.pace`), not hyperbolic. On top of it, the pair gets a hand fight: a push and give along the pair's axis of amplitude `line.pushYards`, and a lateral shuffle of `line.shuffleYards`. Each is a sum of two sines with periods between `periodMinMs` and `periodMaxMs`, from the OL's hash, ramped in over `rampMs` from contact. Both men in a pair (as M6 pairs them) get the same offset, so contact holds and the fight averages to zero: nobody wins. An unpaired lineman uses his own hash. At the DL release he leaves with his current velocity.
- **Idle sway.** When a sit, block or zone finish, or a pursuer braking at the ring, falls below `idle.minYps`, he sways at `idle.swayYards` over a hash period between `idle.periodMinMs` and `idle.periodMaxMs`. Within ring + 1 yd of the ball he sways along the ring, never into it.

Rejected: a relative push between the OL and the DL, which implies a winner. Rejected: rendering facing ticks, stride bob or limbs. DESIGN.md keeps marks as X's and O's with no bounce, and speed, arcs and timing carry "natural" on their own. Final.

**Revision 2026-11-29 (round 4, Joseph's ruling): engaged pairs move together under a push.** *Deferred, 2026-11-30: built, then taken out. It raised player-reactions-standing PR-C10 "Sample S, N4" from 88 plays to 95, past its bar of 88. Joseph chose "Track, land the rest", so EP-C1 to EP-C5 are deferred and tracked, and the N5 engaged entries below stay red until this comes back. The rule as written stays for that later build.* Amends NM6's ring push and NM7's "Engaged linemen". Joseph approved the lead's proposal on 2026-11-29 ("Yes, go ahead"; docs/DECISIONS.md, "CI motion rulings, round 4"). Designed, not fitted. Display only. No new key.

- **Problem (engineer's trace).** 16 of the 24 N5 engaged entries on ALL_FIXTURES come from the 2.5 yd ball ring pushing one man of an engaged OL/DL pair and not the other. Contact breaks: the pair's distance goes to 1.42 to 1.85 yd, and the engaged mean rises from 3.0 to 4.3 yd/s, over N5's 3.0.
- **Rule.** When a push moves one man of an engaged pair (paired as M6 pairs them), his opponent shifts by the same offset on the same keys. Their contact distance holds, and so does the pair's mean axis offset (N5's "nobody wins"). It applies with ratings and without.
- **Pushes covered.** Three: contract 3's 2.5 yd ball ring (`pursuit.ringYards`) on a held or loose ball, the carrier corridor (`pursuit.corridorHalfYards` over `pursuit.corridorMs`), and the flight ring (`natural.flightRingYards`, 1.0 yd) while a pass is in the air. They are covered from engage end to the release, and through the settle for a pair still engaged at the whistle. Not covered: anything after the DL's release, when they are no longer a pair. The hand fight and the run drift are already shared (NM7).
- **Speed caps.** Each man stays within his own N1 cap (1.15 × his own top, NM4) and his N2 limits. If the shared shift would put either man over his cap, it is spread over more keys, for both men alike, so contact holds on every key. Spreading never lets the pushed man inside the ring or the corridor on any key (contract 3 is Final; item 1 of "Open (round 4)" under N1 to N7).
- **Named men.** A man who is a fact later (an engaged DL who becomes the tackler) shifts like anyone before his anchors. His anchors are still met exactly by the NM3 blend (N6).

| # | Pass | Fail |
|---|---|---|
| EP-C1 | On ALL_FIXTURES, rated and unrated, every engaged pair keeps M6 contact (the distance it engaged at, within 0.3 yd) on every key from engage end to the release, or to the end of the settle for a pair still engaged at the whistle. N5's engaged mean is at most 3.0 yd/s. None of the 16 traced entries is reported. | One of the 16 still reported, or contact broken on any key. |
| EP-C2 | Not weakened. A constructed play has the ring push the DL of an engaged pair by at least 0.5 yd. Over the push, the OL's displacement equals the DL's within 0.05 yd, and the OL moves at least 0.45 yd. The same case with the opponent left unshifted fails EP-C1. | The OL stays put, or the unshifted case passes. |
| EP-C3 | Each covered push (ball ring, corridor, flight ring) acts on an engaged pair at least once in the sample or a constructed case. On every shifted pair, the ring, the corridor and the flight ring hold on every key (N6, A3, M5), and N1 and N2 report no entry for either man that they don't report with this ruling undone. The output lists any key where the ring, the caps and contact can't all hold, and any key where both men are pushed. | A push type never exercised, a ring or corridor breach, a new N1 or N2 entry, or no list. |
| EP-C4 | N5's "nobody wins" holds on every shifted pair (mean axis offset within 0.15 yd of the designed drift). N7: two builds give identical keys. Every fact anchor is within 1e-6 yd (N6). | A pair drawn winning, nondeterminism, or a moved anchor. |

Lead's call, 2026-11-29 (items 1 and 4 of "Settled" under the round 4 revision):
- On a key where the ring, both caps and contact can't all hold, the ring wins first, then both caps, and contact gives way on that key only. EP-C1 doesn't count such a key as a contact failure if EP-C3 lists it, and contact must hold again on the next key that can hold all three.
- When both men are pushed on one key, their offsets add, and each man stays within his own cap.

| # | Pass | Fail |
|---|---|---|
| EP-C5 | In a constructed key where the ring and both caps leave no room for contact, the pushed man is outside the ring, both men are within their own caps, the key is listed by EP-C3, and contact holds again on the next key that allows it. In a constructed key where both men are pushed, each man's shift is the sum of the two offsets (within 0.05 yd), unless his cap stops it, and neither man is over his cap. | A ring breach, a man over his cap, contact lost on an unlisted key or past the next key that allows it, or offsets not added. |

NM8. **The settle eases from the whistle speed.** Speed never rises in the settle and reaches 0.2 yd/s or less at its end. A defender comes to rest on the ring by decelerating into it, not by a placement. The sway amplitude fades to 0 over the settle, so the final frame (reduced motion, skip) is still. Final.

**Revision 2026-11-29 (round 4, Joseph's ruling): for three kinds of mark the settle starts at the whistle.** Amends NM8 as built and "The settle at the whistle". Joseph approved the lead's proposal on 2026-11-29 ("Yes, go ahead"; docs/DECISIONS.md, "CI motion rulings, round 4"). Designed, not fitted. Display only. No new key.

- **Problem (engineer's trace).** The build can start a mark's settle before the whistle: its slow-down window is at least `settleMs`, and twice `settleMs` for a lineman still fighting and for the incompletion's pass breaker. So they start slowing about 300 ms before the whistle, and their last keys fall under N5's 0.3 yd/s. On game plays, 27 QBs drop to 92 to 95% of keys moving after the throw for the same reason, under N5's 95%.
- **Rule.** For these marks the settle starts at the whistle (`liveEnd`), and nothing slows them before it:
  - an OL or DL still engaged at the whistle (paired as M6 pairs them, not yet released);
  - the incompletion's pass breaker;
  - the QB who threw, from the throw to the whistle, unless he is the engine's holder or tackler at the whistle.
- Up to the whistle their keys are the live play's: the hand fight, the sway, the follow-through and the breaker's run. Every other mark keeps today's settle, including a fast mark who starts slowing before the whistle. NM8 as written already eases from the whistle speed, so this holds these three kinds of mark to NM8's text.
- **N6.** N6's settle rules apply from the whistle, unchanged. Speed never rises (v_i ≤ v_{i−1} + 0.05 yd/s), and v ≤ 0.2 yd/s at `liveEnd` + `settleMs`. So the hand fight and the sway fade from the whistle and can't speed a lineman up in the settle, which was the reason for the early start. N2's slow-down limit holds in the settle too (see item 2 of "Open (round 4)" under N1 to N7).
- **M7.** In a 300 ms settle that eases from whistle speed v to rest, a mark covers about v × 0.15 s. M7's 1.5 yd therefore holds for v up to about 10 yd/s. Engaged linemen fight at a mean of 0.8 to 3.0 yd/s (N5's bar), and from 3.0 yd/s the settle covers about 0.45 yd. The breaker's and the QB's whistle speeds are measured by WS-C3, not by this estimate. Holder, ball and tackler still don't move.
- **States.** A lineman released before the whistle keeps today's settle. On a kneel or a spike nobody sways, as today. 2x halves the settle as today. Reduced motion and skip show the post-settle frame, which is still (NM8), at the new positions.

| # | Pass | Fail |
|---|---|---|
| WS-C1 | On ALL_FIXTURES, rated and unrated, every mark of the three kinds has `settleFrom` equal to `liveEnd`. Every other mark's `settleFrom` is the same as with this ruling undone. | Earlier than the whistle for one of the three, or any other mark changed. |
| WS-C2 | N5, with its bars and its window to the whistle unchanged, reports none of the entries traced to the early settle: the fighting linemen and the breaker on ALL_FIXTURES, and the 27 QBs on the game sample the engineer counted them in (the test uses that sample and names it). | One of those entries still reported. |
| WS-C3 | For the three kinds of mark, N6's settle rows and M7 report no entry, rated and unrated. The test output reports how many reach the whistle above 0.7 × their own top, and the highest share. | An N6 or M7 entry, or the count not reported. |
| WS-C4 | Outside the three kinds of mark, N1 to N7, M6 and M7 report no entry they don't report with this ruling undone. | A new entry. |

Lead's call, 2026-11-29 (items 2 and 3 of "Settled" under the round 4 revision):
- A breaker or QB faster than about 0.7 × his own top at the whistle starts his settle just early enough that his stop fits N2. It is the latest start that fits, and it applies only to him. In WS-C1, his `settleFrom` is that start, not `liveEnd`.
- KR5 pairs keep today's behavior. WS-C1's "every other mark" includes them.

| # | Pass | Fail |
|---|---|---|
| WS-C5 | For each breaker or QB whose `settleFrom` is before `liveEnd`, N2's slow-down limit holds over his settle, and with a start one key (25 ms) later it would not. Each such mark is listed with his whistle speed as a share of his own top. Every other mark of the three kinds has `settleFrom` equal to `liveEnd`. | An early start that isn't the latest that fits, an early start for anyone else of the three kinds, an N2 entry in his settle, or no list. |

### New `data/ui/motion.json` keys (designed starting values; schema change, NM-Open 2)

```json
"natural": {
  "spread": { "topShare": 0.03, "accelShare": 0.12, "reactionMs": 50, "startMs": 20 },
  "wobble": { "share": 0.04, "periodMinMs": 700, "periodMaxMs": 1100 },
  "govern": { "lateralAccel": 14, "breakLateralAccel": 35, "jerkMs": 100, "lookaheadMs": 25, "maxOffYards": 0.5, "anchorBlendMs": 200 },
  "line": { "pushYards": 0.2, "shuffleYards": 0.25, "periodMinMs": 450, "periodMaxMs": 900, "rampMs": 200 },
  "idle": { "swayYards": 0.3, "minYps": 0.5, "periodMinMs": 900, "periodMaxMs": 1500, "rampMs": 250 },
  "flightRingYards": 1.0
}
```

Units: yd/s² for the accelerations, yards, and ms on the timeline clock. Under uniform live scaling (factor k), speeds and accelerations scale with top / k as today. Wobble and sway periods do not scale. The lateral acceleration values are designed, not looked up: [gap: primary source for NFL player lateral and braking acceleration]. `parseMotion` validates every key, rejects min > max, and rejects shares outside [0, 0.2].

The acceptance multipliers below (1.15, 1.25, 1.5, 0.02, 0.3) are **test constants in this spec, not data**. Why: tuning data must never be able to loosen its own acceptance test.

**Revision 2026-11-29 (round 4, Joseph's ruling): `natural.spread.reactionMs` goes from 25 to 50.** Amends the value in data/ui/motion.json. Joseph approved the lead's proposal on 2026-11-29 ("Yes, go ahead"; docs/DECISIONS.md, "CI motion rulings, round 4"). Designed, not fitted. Display only. It is a value change, not a schema change: `parseMotion` and the file's `version` (7) are untouched.

- **Problem.** N3 is still red on two pairs: RUN XCB2/CB3 at 0.185 yd/s and KNEEL XDL2/DL3 at 0.117 yd/s, against a bar of 0.2. The engineer traces both to a reaction spread too small to separate men in one group.
- **The change.** Each mark's own reaction (NM4) is his group's `reactionMs` + 50 × s″ instead of + 25 × s″. In a group of three, neighbours are 50 ms apart instead of 25. Ratings add to it as they do today.
- **Reach.** It moves every mark. Everything that reads a mark's own `reactionMs` (R8's throw timing, the pursuit start, the stalk bound, M5's reachable set) reads the new value, on every play, rated and unrated.
- **History.** The 2026-11-15 starting values above had 50. The file has held 25 (with `topShare` 0.025, `accelShare` 0.08 and `startMs` 10, also under the starting values). I found no logged reason for the 25. [gap: when and why the spread values were lowered]
- N3's bar stays at 0.2 yd/s.

| # | Pass | Fail |
|---|---|---|
| RS-C1 | data/ui/motion.json has `natural.spread.reactionMs` 50. No other key or the `version` changes. `parseMotion` accepts the file. | Another key changed, or the file rejected. |
| RS-C2 | N3 passes at 0.2 yd/s on RUN XCB2/CB3 and KNEEL XDL2/DL3, with the test's rating table and with none. The test output prints both RMS values, and OCB1/CB3's on the two onside fixtures. | Either pair under 0.2, either way. |
| RS-C3 | On ALL_FIXTURES, rated and unrated, N1, N2, N3 (any other pair), N4, N5, N6, M5, M6, M7 and R-C12 report no entry they don't report with the value at 25. | A new entry. |
| RS-C4 | N7: two builds give identical keys. Each mark's own reaction is within 50 ms of his group's value (before ratings), no two marks in one group share it, and it is unchanged when only the target, the result or the end spot changes. | Nondeterminism, a tie, a value out of range, or a value that reads the result. |

### States

| State | Behaviour |
|---|---|
| Normal scrimmage play | NM1 to NM8. |
| Kicks and returns | The same. Kick lanes stay straight (R-Open 4), but they breathe and vary. |
| Anchor-demanded leg (a far tackler, a hurried target) | He speeds up as needed, within N1 and N2's exemption. The leg is listed in the test output. |
| Governor can't meet a limit without breaking an anchor | The anchor wins. A warning naming the mark and time goes into `tl.warnings`. The tests fail on any such warning in ALL_FIXTURES. |
| Sacked QB and his sacker after the sack, holder and tackler in the last `convergeMs` | At rest is correct. Exempt from N5. |
| No play, kneel, spike | Nobody sways. Exempt from N4 and N5. |
| 2x | The same keys at double rate (unchanged). |
| Reduced motion, skip | The final post-settle frame, which is still (NM8). |
| Live time clamped | NM rules apply on the scaled clock (see Units). |
| Motion data invalid | The existing "Game data failed its check: data/ui/motion.json". |
| Loading, permission denied | Not applicable: a pure function with no I/O. |
| Test hook `ctx.natural = false` | The raw keys, used only by N6 and for A/B in playtest. |

Model output: the motion between anchors is a display guess. The variation carries no information, since it is independent of calls, target and result (N7). If a drawing contradicts the record, that is a bug and the record wins. Accessibility: nothing new is carried by motion alone, there is no flashing, and reduced motion is unchanged.

### Acceptance criteria (N1 to N7, over every event in ALL_FIXTURES at 1x)

**Measurement, shared by all seven.**
- Sample p_i = at(keys, snapAt + 25i) up to liveEnd + settleMs.
- Speed: v_i = |p_{i+1} − p_{i−1}| / 0.05 s.
- Tangential acceleration: a_i = (v_{i+1} − v_{i−1}) / 0.05 s.
- Lateral acceleration: v_i × the heading change of (p_{i+1} − p_{i−1}) per 0.05 s, measured where v_i ≥ 1 yd/s.
- `top`, `accelMs` and `reactionMs` are the mark's own values (NM4), with top divided by k.
- The ball is not a mark. Pre-snap motion is out of scope.

| # | Criterion | How it fails |
|---|---|---|
| N1 | **No teleports.** For every mark at every key, v_i ≤ 1.15 × top. On an anchor-demanded leg (NM3), v_i ≤ 1.25 × the leg's required mean speed. | A pop (today: LB2 38.5 on COMPLETE). |
| N2 | **Continuous velocity.**<br>- Speed-up: a_i ≤ 1.25 × top / `accelMs`.<br>- Slow-down: −a_i ≤ 1.25 × top / `decelMs`.<br>- Lateral: ≤ 1.25 × `lateralAccel`, or × `breakLateralAccel` inside flagged break and cut arcs.<br>- Jerk: \|a_{i+1} − a_i\| ≤ 2 × (top / `accelMs`) × 25 / `jerkMs`.<br>On anchor-demanded legs every limit is × 1.5. | An abrupt drop (10 to 1 in 100 ms), or a snap turn. |
| N3 | **No clones.** For every pair of marks on one side at one position, over the keys where both have v ≥ 1 yd/s (pairs with under 400 ms in common are skipped), the RMS of their speed difference is at least 0.2 yd/s. | CB1 = CB2 = CB3 on RUN. |
| N4 | **No cruise plateau.** In every 500 ms window where a mark's v stays above 0.5 × top, max v − min v ≥ 0.02 × top. | A flat 10.5 for 2 s. |
| N5 | **Never frozen.**<br>- Every mark not exempt under States has v ≥ 0.3 yd/s on at least 95% of keys from his start to the whistle.<br>- Engaged linemen, from engage end to the release or the whistle: v ≥ 0.4 yd/s on at least 90% of keys, with mean v between 0.8 and 3.0 yd/s.<br>- M6 contact holds.<br>- Each pair's mean offset along its axis is within 0.15 yd of the designed drift, so nobody wins. | Statue OL (30 of 75 still), or a lineman drawn winning. |
| N6 | **Anchors exact, governor honest, settle eased.**<br>- Every fact anchor is at its time and place within 1e-6 yd (decision 10).<br>- At every key, \|governed − raw\| ≤ `maxOffYards`, where raw is from `ctx.natural = false`.<br>- In the settle, v_i ≤ v_{i−1} + 0.05 yd/s, and v ≤ 0.2 yd/s at its end.<br>- Contract 3's ring holds at every key (as amended by NM-Open 1).<br>- No `tl.warnings` entry from the governor. | A missed anchor, a governor masking a broken builder, or a settle jerk. |
| N7 | **Deterministic, no leak, in budget.**<br>- Two runs of the same input give identical keys.<br>- For every mark, the NM4 values are unchanged when only target, result or end spot change.<br>- R-C7, R-C9, R-C19 and R-C20 pass with natural motion on.<br>- R-C15 holds: `timeline()` at 20 ms or less, median and p95 over 1,000 plays, reported in PERF.md. | Nondeterminism, a pre-read leak, or over budget. |

**Revision 2026-11-28 (the lead's call, amended 2026-11-29): N4 and N5 and the QB holding the ball.** DECISIONS.md's 2026-11-16 code review (under "Deeper drops, shorter holds") says that on a pass or a sack the QB has no cruise wobble while he holds the ball, and NM7 gives no sway "with the ball". Those came after N4 and N5, and the lead ruled that they win for exactly that window. On a pass or a sack, the QB's window runs from the snap, while he receives the ball, to the last sample of his first hold with the ball on his mark (amended 2026-11-29: it used to be only the samples with the ball on him). Those samples are left out of N5's count, and an N4 window that contains one of them is not checked. Nothing else is exempt. The incompletion's pass breaker has no such rule, so his run from the throw to his hand at the ball is decorated like anyone's (his place at the throw and his hand at the ball stay exact) and N4 and N5 apply to him unchanged. This was first written here as "Joseph's ruling" citing R-C28 and R-C30. That was wrong: it is the lead's call, and the rule it follows is the 2026-11-16 code review and NM7.

**Revision 2026-11-29 (Joseph's ruling): each man in the kick rush gets his own release and pace (`natural.kickRush`).** Amends NM4 (a new per-man variation, for the kick rush only) and the `natural` block of motion.json. This is a schema change. Joseph approved the lead's recommendation on 2026-11-29 ("Yes, go ahead"; docs/DECISIONS.md, "CI motion rulings"). Designed, not fitted. Display only.

- **Problem.** On a field goal, every unnamed DL leaves at the same line release (529 ms for all four) and runs the same straight 4.5 yd rush at the same share of his own top (cruise / top 0.851). Kick plays keep `default.reactionMs`, so `ratings.scrimmage.read`'s release spread never reaches them. The NM4 spreads can't separate men at 5 yd/s. N3 measures, against a bar of 0.2 yd/s: FIELD_GOAL_GOOD DL2/DL3 0.164 and DL1/DL2 0.195, FIELD_GOAL_MISS DL2/DL3 0.163 and DL1/DL2 0.199. Neither existing knob passes alone: `topShare` 0.05 gives 0.187 / 0.190, and `wobble.share` 0.06 gives 0.196 / 0.198 (debugger, motion-diagnosis-2-2026-11-28.md, item 1).
- **The key.** `data/ui/motion.json`, inside `natural`: `"kickRush": { "releaseMs": 80, "paceShare": 0.08 }`. It lives in motion.json, not templates.json, because it is timing and pace. templates.json holds the rush's path (`drops.kick`), which doesn't change.
- **Who it applies to.** Every defender on a field goal or an extra point, the plays drawn with `drops.kick`. Kneels and spikes, which also read `drops.kick`, are excluded. It applies with or without ratings. The value comes only from the player id (the slot when there is none) and the on-field set, never from ratings, calls, target or result (N7). For a rated man it adds to whatever his ratings already do on a kick. Not covered: punts, kickoffs and onside kicks, whose units run `drops.return` and the kickoff lanes. So this key never touches KR8.
- **Release.** He leaves `releaseMs` x (s + 1) / 2 after the line's release, so 0 to 80 ms later and never earlier. s is in [-1, 1], stratified within his group as in NM4 (same side, same position, ranked by an FNV-1a hash of his id with its own salt), so no two men in a group share a delay.
- **Pace.** His rush runs at (1 + `paceShare` x s') times the pace it runs at today. s' is stratified the same way with a second salt, so the earliest man is not always the fastest.
- **Ranges.** `parseMotion` requires the block. `releaseMs` must be a number in [0, 150], since 150 is `maxStartMs`, and `paceShare` must be in [0, 0.2], the existing rule for `natural` shares. Anything else gives "Game data failed its check: data/ui/motion.json".
- **Why these values.** In a group of four, neighbours differ by about 27 ms of release and about 2/3 x 0.08 x 4.25 = 0.23 yd/s of cruise. Combined with today's 0.16, that puts the pair RMS near 0.28. This is an estimate, and KS-C1 measures it. The fastest rusher cruises at 0.851 x 1.08 = 0.92 x top, inside N1.
- **Version.** motion.json goes from 6 to 7, together with `fumble.returnMaxSpeed` (Joseph, 2026-11-29, "Yes, use 7"; DECISIONS.md "Long fumble returns fit the cap"). `ratings.kick`, which had been promised 7, takes the next free number.
- **Keys that change.** Field goals and extra points only. That is every defender's keys and the keys of the OL paired with them. Every other play is identical.

| # | Pass | Fail |
|---|---|---|
| KS-C1 | N3, with its bar unchanged at 0.2 yd/s, passes on FIELD_GOAL_GOOD and FIELD_GOAL_MISS (every pair, DL2/DL3 and DL1/DL2 included) and on every other field-goal or extra-point fixture in ALL_FIXTURES. | Any pair under 0.2. |
| KS-C2 | KS-C1 holds both with the test's rating table passed to `timeline()` and with no ratings. | A pair under 0.2 either way. |
| KS-C3 | On those fixtures, N1, N2, N4, N5, N6 and M6 report no entry that they don't report before the change. Each man's delay is in [0, `releaseMs`] after the line's release. His pace multiplier is in [1 - `paceShare`, 1 + `paceShare`]. No two men in one group share a delay or a multiplier. | A new entry, an early release, a value out of range, or a tie. |
| KS-C4 | N7: two builds give identical keys, and each man's delay and multiplier are unchanged when only the target, the result or the end spot changes. | Nondeterminism, or a value that reads the result. |
| KS-C5 | Every timeline that is not a field goal or extra point is identical, key for key, before and after. Checked over ALL_FIXTURES, the kickoff and punt fixtures and app games seeds 1 to 50. Any baseline that pins field-goal or extra-point keys is recaptured once, with the count of changed entries reported. | Any other play changes. |
| KS-C6 | `parseMotion` rejects a missing `kickRush`, a `releaseMs` outside [0, 150] and a `paceShare` outside [0, 0.2] (the layout.test "malformed file" case). | Malformed data accepted. |

Built 2026-11-29 (the lead's call, same day): the key is applied to the defensive linemen only, the rush from the line. On a linebacker the release delay put him under the kick: timeline.test A3, seed 6 play 966, XLB2 0.85 yd from the ball in flight. KS-C1 holds with it on the DLs alone.

Not reached by this key, and still red under N3: RUN XCB2/CB3 at 0.185 (0.136 raw), which is scrimmage corners, and OCB1/CB3 at 0.193 on the two onside fixtures, which is kickoff coverage. So natural-motion's N3 test goes fully green only when these have their own fix. Open, for the lead.

Also run N1 to N5 over 1,000 simulated plays in the heavy suite, and report the worst value and the share of passing marks in PERF.md. No pass bar is set there until the fixtures pass.

**Revision 2026-11-29 (round 4, Joseph's ruling): what is left of N1 to N7, the order, and the baselines.** Joseph approved the lead's proposal of three display rulings on 2026-11-29 ("Yes, go ahead"; docs/DECISIONS.md, "CI motion rulings, round 4"). Designed, not fitted. Display only. Each has its own block and criteria:
- engaged pairs move together under a push, after NM7 (EP-C1 to EP-C5; deferred 2026-11-30, see that block);
- the settle starts at the whistle for engaged linemen, the pass breaker and the QB after the throw, after NM8 (WS-C1 to WS-C5);
- `natural.spread.reactionMs` goes from 25 to 50, after the `natural` keys (RS-C1 to RS-C4).

This answers the "Open, for the lead" above for RUN XCB2/CB3. Onside OCB1/CB3 (0.193) is not a target of any of the three and stays open. No bar in N1 to N7, M5, M6 or M7 moves.

- **Order.** Each ruling is measured on its own, then all three together. A "no new entry" criterion compares against the same build with that one ruling undone, as KS-C3 does. The build order is the engineer's call.
- **Done when.** N1 to N7 on ALL_FIXTURES no longer report the entries the engineer traced to these three causes (the 16 pushed-pair N5 engaged entries, the settle entries on fighting linemen and the breaker, the two N3 pairs), and report nothing new. Amended 2026-11-30: with ruling 1 deferred, the 16 pushed-pair entries are out of this round and tracked; the round is done on the other two causes.

Baselines that change. None is re-recorded in the round 4 build. They are re-recorded after a later merge. Until then the entries that change are listed as red with this revision cited, by ruling and count.

| Test | Why it changes | When |
|---|---|---|
| KR8 (kr8-baseline.json, kr8-digest.ts) | Kick plays with no return: line pairs, the settle, every reaction | After the later merge, as KR8-R1's fifth group (see the round 4 note under KR8) |
| The legacy pr-baseline digests (pr-baseline.json, player-reactions-legacy.spec) | Their key-for-key entries, rated and unrated | After the later merge |
| TM-C8 and TM-C12 (docs/specs/m2-tackler-merged.md) | TM-C12 reads the recaptured pr-baseline.json key for key. TM-C8's frames up to E and its clamped-play counts move with the keys | After the same merge, with pr-baseline.json |

player-reactions-standing's `S_BAR` counts are bars, not baselines, and stay. If a ruling raises one, the engineer reports it to the lead.

| # | Pass | Fail |
|---|---|---|
| BL-C1 | Before any recapture, one run lists every changed entry in kr8-baseline.json and pr-baseline.json and gives each to one ruling, by undoing the rulings one at a time. The count per ruling is reported. | An entry no ruling explains, or no list. |
| BL-C2 | In the round 4 build no baseline file is re-recorded and no test bar changes. | A recapture before the merge, or a bar moved. |

Locked: the three rulings as worded, contract 3's ring and corridor (Final), and every N1 to N7, M5, M6 and M7 bar. Locked by the lead's call (2026-11-29): the five answers under "Settled" below, including no further raise of the `reactionMs` spread. Likely to change: whatever follows if RS-C2 misses, which needs a new ruling.

Open (round 4). Note, 2026-11-30: items 1 and 4 concern ruling 1, which is deferred; they come back with it.
1. **Ring, caps and contact on one key (lead).** If the ring, both men's caps and contact can't all hold on one key for a shifted pair, the ring wins, because contract 3 is Final. Which of contact and the cap gives way is open. The engineer's trace shows no such key. EP-C3 reports any.
2. **A fast breaker or QB at the whistle (lead).** An eased stop in 300 ms from whistle speed v has a peak slow-down of about 5 × v per second. N2 allows 1.25 × top / `decelMs`, which is 3.57 × top per second at `decelMs` 350. So N2 holds in a settle that starts at the whistle only while v is at most about 0.7 × his own top. Engaged linemen are well under that. The breaker and the QB are not measured. Open: what a mark of the three kinds over 0.7 × top at the whistle does. WS-C3 reports the count.
3. **Kickoff return block pairs (lead).** Ruling 1 names OL/DL pairs, and ruling 2 names engaged linemen. KR5 pairs keep today's push handling and today's settle. Open: whether either ruling extends to them.
4. **Both men of a pair pushed on one key (lead).** Contract 3 pushes defenders only, but the build has pushed offense marks under the flight ring (COMPLETE OL5, the 2026-11-15 findings in NM-Open 4). Which offset the pair takes is open. EP-C3 reports any such key.
5. **If 50 ms doesn't clear N3 on RUN or KNEEL (lead).** No further raise and no change to N3's 0.2 bar without a new ruling.

Settled (lead's call, 2026-11-29; docs/DECISIONS.md, "CI motion rulings, round 4"):
1. The ring wins first, then both men's caps. Contact gives way on that key only. EP-C1 and EP-C3 read this way (see the note after EP-C4).
2. A breaker or QB faster than about 0.7 × his own top at the whistle starts his settle just early enough that his stop fits N2. It is the latest start that fits, and it applies only to him. Every other mark of the three kinds starts at the whistle. WS-C1 reads this way (see the note after WS-C4).
3. KR5 pairs keep today's behavior: today's push handling and today's settle.
4. When both men of a pair are pushed on one key, their offsets add, and each man stays within his own cap.
5. If 50 doesn't clear N3, that is reported. There is no further raise. RS-C2 stays a fail in that case, and N3's bar stays at 0.2.

Existing tests that change, none weakened:
- Every "top" in M2, R-C5, R-C6, R-C7, R-C8 and R-C10 becomes the mark's own top.
- R-C5's "speed above 0" window is unaffected, because sway only raises speed.
- R-C6 is unchanged, because the wobble fades out in plants (NM5).
- R-C7's "template track" is the governed template track, built through the same pipeline.
- The probe file `zz-motion-probe.test.ts` is replaced by these tests. It is not shipped.

Playtest gate **G5**: Joseph watches 20 or more plays at 1x (runs, each pass class, a sack, a kick), first with `ctx.natural` off and then on, and says whether the stiffness is gone. Every named moment goes in the playtest log.

For art-director: DESIGN.md "Motion" still says "straight segments with easing only at start and stop". It needs a line for breathing speed, the hand fight and the sway. This file doesn't change DESIGN.md.

### Final and open

Final: NM1 to NM3 and NM6 to NM8 in structure. Open for values: everything in `natural`.

NM-Open:
1. **The ring for a ball in flight (lead; this amends contract 3, which is Final).** Physically, a defender can't clear 2.5 yd of a short pass's flight line within his limits when the ball passes him about 150 ms after the throw. My recommendation: while the ball is in the air, the ring is `flightRingYards` (1.0 yd). A pass 1 yd from a linebacker is a tight-window throw, not an implied breakup. Held or loose balls keep 2.5 yd and the carrier's corridor. If rejected, N1 and N2 get an exemption for ring slides during flight, and the count is reported in PERF.md.
2. **Schema change (Joseph, ask first):** `motion.json` gets the required `natural` block, version 2 to 3, and `parseMotion` changes.
3. **The ±3% speed spread against decision 12.** Ask in G5 whether any mark looks faster than its rating would justify. If yes, the next step is `topShare` 0.015, not removing the spread.
4. **Source of the pops.** NM6's list comes from reading the code. The debugger or engineer confirms each one with the probe before the fix, and adds any source I missed to that list.

Settled (Joseph, 2026-11-15; docs/DECISIONS.md, "Natural motion: open items settled"):
1. Approved: while the pass is in the air the ring is `flightRingYards`, 1.0 yd. This amends contract 3 for ball flight only. Held and loose balls keep 2.5 yd and the corridor.
2. Approved: `motion.json` goes to version 3 with the required `natural` block, and `parseMotion` changes with it.
3. The ±3% speed spread stays. Playtest G5 checks it.
4. Each pop source is confirmed with the probe before it is fixed. Engineer's findings, 2026-11-15: confirmed `drive()` with `restStart: false` starting at the leg's mean speed (a receiver who caught the ball standing went from 0 to 9.8 yd/s in one key on COMPLETE), confirmed the ring push with a ball in flight (on COMPLETE the pass passes 0.75 yd from OL5 and 0.23 yd from WR3, and both pop to 20 to 30 yd/s; the linebacker pops on COMPLETE are the same cause), and confirmed the hyperbolic `driftSamples` (the statue line and the abrupt drops). The `settle()` placement and the `follow()` lock were not isolated with the probe. Sources added: the QB's short drop (1.5 yd from rest to rest in 600 ms) is beyond his own limits; a target who sits near the catch point and leaves late needs 0 to 19 yd/s in 300 ms; pursuit's 180 degrees per second turn is about 31 yd/s² of lateral acceleration at 10 yd/s; the tackler's run starts with an instant change of heading; a carry from rest leaves too little time for smooth ramps, so the carrier cruises at 1.14 to 1.22 times his top.

## Amended (Joseph, 2026-11-15): kickoff return pass (KR1 to KR9)

**Problem.** Joseph's playtest: "on the kickoff return the blockers wait and get BEHIND the returner. that's bad. also the returner always goes straight." Today the return unit runs its `drops.return` step, stands through the hang, then pursues the ball like defenders, so it trails the returner. The returner runs one straight line from the landing spot to the dead spot.

**User.** Joseph, and any player watching a kickoff at 1x. What he should see: blockers who set up a wall during the hang and lead the return, and a returner who starts upfield and cuts.

**Overrides, for kickoffs only.** This replaces R-Open 4, the R11 "Not done" line "No change to kick coverage or return lanes", and the natural-motion States row "Kick lanes stay straight". On a kickoff return the return unit are the carrier's teammates, not diagram defenders. Contract 3's corridor does not apply to them. The 2.5 yd ring (and A3's check on side X) still does. Punts, onside kicks, touchbacks, fair catches and kicks out of bounds are unchanged.

**Frame and terms.** Kicking team's frame: the kick goes up the screen, and the return comes back down (decreasing y). *Catch* = `plan.read` (the ball lands with the returner). *Blockers* = unnamed return-unit marks: side X, not the returner, a fouler or a fumble recoverer. *Coverage* = unnamed kicking-team marks, not the kicker or the engine's tackler. *Behind by b* = blocker.y − carrier.y. *Return length* = landing y − dead spot y.

**Decisions (designed, display only).** The engine still decides the dead spot yard line, the returner, the tackler and the outcome. The animation decides only the lateral path, the wall and the blocks. The returner cuts toward the side where more of his blockers are engaged (settled, KR-Open 3). He counts them on the marks' own drawn positions at the moment of the cut. A tie is broken by a hash of ids the timeline already has (as in the NM4 spread). The cut never comes from randomness or from the tackler. On kickoff returns, the kicking team's unnamed coverage also keeps out of the carrier's corridor (settled, KR-Open 2; KR9). New tuning values go in a new `motion.json` block `kickReturn`, not inside `kickoff`, so `routes-pace.spec.test.ts` line 1519 (the `motion.kickoff` deep-equal) stays as it is. Per-slot lane order, if it lives in data, goes in `templates.json`. Both are validated by `parseMotion` and `parseTemplates`. Starting values for the engineer to tune: wall depth, lane spread, engage distance, behind tolerance, whistle window, upfield yards, cut size, cut minimum return.

### Acceptance criteria (KR1 to KR9)

These run headless on the Timeline from `timeline()` at 1x. Fixtures: KICKOFF_RETURN plus new fixtures for a return of 40 yd or more, a return shorter than `kickReturn.cutMinReturnYards`, and a return fumble. The heavy suite also runs 1,000 simulated kickoff returns: each KR criterion must pass on 100% of fixtures and on at least 95% of simulated returns, with the share reported in PERF.md. The test floors named below are test constants, so the data can't loosen its own test (as in NM).

| # | Criterion | How it fails |
|---|---|---|
| KR1 | **Facts unchanged.** A2, A3 (the ring), the anchors (N6: ball at the dead spot y at the whistle, tackler at the ball, returner holding it), `kickoffFrame` = timeline at t = 0 (usability-pass AC 11), A1 determinism, and N1 to N7 all pass on every kickoff fixture. | A moved anchor, a mark at t = 0 off the frame, a pop. |
| KR2 | **Setup during the hang.** From the kick to the catch, every blocker whose set spot is more than `kickReturn.wallDepthYards` short of the landing spot gains at least `kickReturn.setupYards` toward it in y (test floor: 3 yd). No blocker is still (v under 0.3 yd/s) for more than 300 ms of the hang. | Blockers standing through the hang (today). |
| KR3 | **Wall at the catch.** At the catch, no blocker is behind the returner by more than `kickReturn.behindToleranceYards` (test floor: at most 1.0 yd). The blockers' x positions span at least `kickReturn.laneSpreadYards` (test floor: at least 20 yd). | A bunch in the middle, or a blocker behind the returner. |
| KR4 | **Lead the return.** At every 25 ms key from the catch to the whistle minus `kickReturn.whistleWindowMs` (test floor: at most 500 ms), every blocker is either behind the carrier by at most `behindToleranceYards`, or engaged. *Engaged* means within `kickReturn.engageYards` of a coverage mark (test floor: at most 2.0 yd) in a contact that began at a key where he wasn't behind. A block the returner has run past counts; a blocker who chases him from behind doesn't. | A blocker who trails the returner (Joseph's note). |
| KR5 | **Blocks happen.** On returns of at least `cutMinReturnYards`, at least half of the blockers are engaged for 300 ms or more before the whistle, each with a different coverage mark. The engine's tackler is never engaged. While engaged, the pair holds contact and neither is drawn winning (the N5 rule for linemen). | Blockers drifting past coverage, or a block on the tackler that implies a shed. |
| KR6 | **The returner cuts.** On returns of at least `cutMinReturnYards`, the returner runs within 20 degrees of straight upfield for the first `kickReturn.upfieldYards` after the catch, then makes at least one heading change of 25 degrees or more (each heading measured over 300 ms, before and after). His x at some point differs from his catch x by at least `kickReturn.cutYards` (test floor: at least 4 yd). Cut arcs are flagged and meet N2's `breakLateralAccel`. He stays at least `sidelineMarginYards` inside both sidelines unless the engine ends the play out of bounds. | A straight vertical return (today). |
| KR7 | **He cuts toward the blocks, deterministically, with no leak.** Two builds of the same event give identical keys. Two events that differ only in the dead spot, the tackler or the result give identical returner and blocker positions from the kick to the catch. At his first KR6 heading change, the sign of his new heading's x points to the side (left or right of his own x) with more blockers engaged (as KR4 defines it) at that key. On a tie, it points to the id hash's side. Over the simulated returns, each cut direction (left, right) is at least 30% of returns. | A cut away from the blocks, the same side every time, or a pre-catch wall that knows the result. |
| KR8 | **Unchanged where there is no return.** For touchbacks, fair catches, kicks out of bounds, onside kicks and every punt, keys are identical to the build before this pass. A return shorter than `cutMinReturnYards` doesn't need to cut (KR6 is exempt) but keeps KR2 to KR4. A return fumble: KR4 and KR6 run up to the fumble. After it, the existing R9 recovery rules apply. | A changed punt or touchback, or a fumble path broken. |
| KR9 | **Coverage keeps out of the carrier's corridor.** From the catch to the whistle (to the fumble on a return fumble), at every 25 ms key, every coverage mark keeps at least `pursuit.corridorHalfYards` from the carrier's drawn path over [t, t + `pursuit.corridorMs`], cut off at the whistle. Engaged coverage counts too. This is the same corridor side X keeps on scrimmage plays (test floor: at least 2.0 yd and 1,000 ms, the contract 3 values). Only the engine's tackler comes to the ball. | Coverage swarming the returner before the tackler gets there. |

**Revision 2026-11-29 (Joseph's ruling): KR8 is re-recorded for the traced, deliberate changes.** Amends KR8 only. Joseph approved the lead's recommendation on 2026-11-29 ("Yes, go ahead"; docs/DECISIONS.md, "CI motion rulings"). The ruling was to trace the punter change before any recapture. The trace is done (debugger, 2026-11-29; scratchpad motion-diagnosis-2-2026-11-28.md, "Addendum (2026-11-29)"). It matched the old baseline exactly, by hash, once the changes were reverted. At d63052d, 94 of the 1,058 KR8 entries differ from the 2026-11-15 baseline:
- 67 come from two deliberate changes to `fit()` inside `drive()` (packages/app/src/ui/motion.ts): the stop share and the start-speed cap, from docs/DECISIONS.md "QB throw pace" (2026-11-15, code review 2026-11-16, landed in 59e1f6f). These are the punter P1 on all 27 punts, PUNT_RETURNED's 14, 13 on seed 4 play 78, 14 on seed 3 play 175, and seed 1 play 43 LB1. His follow-through and a punt returner's carry have the leg shape that rule targets.
- 21 come from the deliberate out-of-bounds kickoff respot to the middle (KO_OOB; timeline.ts, the kickoff `endPt`, 59e1f6f).
- 6 are plausible-tackler entries (seed 1 play 88 OL1/OL3, seed 2 play 122 OL3/OL4, seed 4 play 78 TE2/OL2). They follow K4 in docs/specs/m2-tackler-merged.md, not this ruling.

So KR8 is re-recorded for the 88 deliberate entries. The 6 tackler entries are re-recorded when K4 is settled, not before. If the onside hang of the 2026-11-29 Pace revision has landed by then, its onside entries are a documented change too, and the recapture lists them by count.

| # | Pass | Fail |
|---|---|---|
| KR8-R1 | One recapture, by a person, as kr8-digest.ts requires, on code whose only differences from the 2026-11-15 capture are the documented changes above. Before it, a run lists every changed entry. Each one is in the 67 `drive()` entries, the 21 KO_OOB entries, the 6 tackler entries or (if landed) the onside entries, and the counts match. | An entry in none of the groups, or a different count. |
| KR8-R2 | After the recapture, KR8 passes on the new baseline. The 6 tackler entries are either in it with K4 settled, or still listed as red with K4 cited. KR8's own rule (keys identical for touchbacks, fair catches, kicks out of bounds, onside kicks and every punt) is unchanged. | KR8 red for any other entry, or the 6 taken in before K4. |

**Revision 2026-11-29 (round 4): more KR8 entries change, and they are recaptured after a later merge.** Amended 2026-11-30: ruling 1 (engaged pairs) is deferred and not in the build, so only the settle at the whistle and `natural.spread.reactionMs` 50 can change KR8 entries now. Any of the round 4 rulings (the settle at the whistle, `natural.spread.reactionMs` 50, and later engaged pairs moving together; see the round 4 revision under N1 to N7) can change the keys of a kick play with no return. Their entries are a fifth group for KR8-R1, listed by ruling and count (BL-C1). KR8 is not re-recorded in the round 4 build. It is re-recorded after a later merge, in the one recapture KR8-R1 describes. Until then its round 4 entries are listed as red with this revision cited. KR8's own rule is unchanged.

**States that are reachable.**
- A long return or a return touchdown: live time may exceed the live cap (7.0 s then, 14 s since 2026-11-16). Uniform scaling applies as it does today, and KR runs on the scaled clock.
- A foul on the return: the fouler is named and exempt from KR2 to KR5.
- The returner set deep (RB1, WR1 at los + 60) against one set short (S1, as in the fixture): KR2's depth exemption covers the deep men.
- Invalid `kickReturn` data: the existing "Game data failed its check: data/ui/motion.json". R-C13's malformed-file case gains the new keys.

**Existing tests.** No test pins straight kick lanes. I checked `timeline.test.ts`, `routes-pace.spec.test.ts`, `natural-motion.spec.test.ts`, `usability-pass*.spec.test.ts` and `art.test.ts`. Tests that constrain this pass, and that stay unweakened:
- `routes-pace.spec.test.ts` 1519, the `motion.kickoff` deep-equal. It is the reason the new keys get their own block.
- `timeline.test.ts` A3, the ring on side X. It still applies to blockers.
- `usability-pass.spec.test.ts` AC 11, the frame at t = 0.
- N3, no clones. Convoy blockers at one position must still differ.
`zz-nm-dbg7.test.ts` is a probe with no assertions.

**Locked:** the engine facts, KR1, and punts out of scope. **Likely to change:** every `kickReturn` value, and the 25-degree and 300 ms constants in KR6, after playtest.

**Playtest gate G6.** Joseph watches 10 or more kickoff returns at 1x, including one long return, and says whether the blockers lead and the returner cuts.

### KR-Open: resolved (Joseph, 2026-11-15; docs/DECISIONS.md, "Kickoff return pass: open items settled")
1. Schema change approved: `motion.json` goes to version 4 with a required `kickReturn` block, and `parseMotion` validates it. Per-slot lanes in `templates.json`, if used, need the same approval.
2. Yes: on kickoff returns, the kicking team's unnamed coverage keeps out of the same 2 yd carrier corridor that side X keeps on scrimmage plays (KR9).
3. Toward the blocks: the returner cuts to the side with more of his blockers engaged, and the id hash breaks a tie (KR7). Each direction stays at least 30% of returns, because both units line up close to mirrored (the return unit exactly, the kick unit within a slot), so a bias to one side is still a bug.
