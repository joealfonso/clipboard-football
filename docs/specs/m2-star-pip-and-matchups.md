# M2 star pip and matchups: tie the X's and O's to players

Status: draft, revision 2, 2026-12-05. Owner: Joseph. Author: designer. Branch: m2/playable. Not built.

Revision 2 folds in art-director's review of revision 1 and Joseph's glyph decision of 2026-12-05, made after the mockup at docs/screens/2026-12-05-elite-pip-mockup.png: the star, over art-director's diamond. Every other art-director flag is applied.

Final means decided here. Open means waiting on Joseph, art-director, the lead or a measurement. Every number marked "designed" lives in data and is tuned in playtest.

Where this file says nothing, DESIGN.md, docs/specs/m2-calling-screen-pass.md, docs/specs/m2-usability-pass.md and docs/specs/m2-screen-switch.md stand. This file does not edit DESIGN.md. Art-director applies the rules it needs (listed at the end) and adds the planned-slot rows to docs/ASSETS.md.

## Problem

Joseph: the X's and O's feel generic, with no connection to the players. The screenshot of the play screen (docs/screens/2026-11-20-play.jpg) shows why. During the live play 2 of 22 marks carry a label (DESIGN.md, Marks, Spacing: only players the PlayResult names keep theirs), so 20 marks are anonymous colored shapes. On the calling screen every mark shows its overall, but nothing says which of those numbers matters to the call you are making, and the overall is a display figure the engine never reads (`packages/app/src/ui/ratings.ts`, `overallRating`).

The engine does use ratings, in two ways, and the player sees neither before the snap:

1. Standout plays (`packages/sim/src/engine/standouts.ts`, `data/engine/standouts.json`): a player with a card rating at or above `threshold` (90) in one of a kind's ratings, at one of its positions, raises the chance of that kind's class when he is on the field. This is the only place the engine treats one player as one player.
2. Rating effects (`packages/sim/src/engine/effects.ts`, `data/players/ratings.json`): for each effect, edge = sum of coef x (on-field position-group average - league mean), and the class rate is multiplied by 1 + edge, clamped. These are group against group. There is no one-on-one matchup anywhere in the engine.

Two features, one per mechanism:

- **Star pip**: a small persistent glyph on every mark whose player is elite by the engine's standout rule.
- **Matchups**: two worded group-against-group edges for the focused call, computed with the engine's own effect math.

## Corrections to the brief

- **Standouts are on in the game.** The brief says `enabled: false` today. That value is the calibrated baseline only. The playable app passes `standouts: true` to `prepareGame` (`PLAY_STANDOUTS` in `packages/app/src/engine/session.ts`, the lead's call of 2026-11-14 in docs/DECISIONS.md, "F: the lead's calls"), and the save records it. So every game a player can start today plays standouts.
- **No linebacker can be elite for sacks.** The `sack` kind lists LB, but linebackers have no Pass Rush rating (docs/DECISIONS.md, "F: standout plays", spec gap). The pip follows the rule as it runs, so no LB carries a pip for sacks.

## User

There is no `docs/research/personas/` folder, so I can't point to a persona. Same working assumption as the earlier M2 specs: Joseph and players like him. They know football, play on a landscape laptop, keyboard first, about 150 dead balls a game. Joseph wants near-sim detail without a sim's homework ("when in doubt, more detail") and a modern, flat broadcast look.

Assumptions that carry decisions:

- **A1. A star on a few marks reads as "this one is special" without a key.** It drives the glyph (Joseph's pick, the star). Test: show Joseph a play screen screenshot with pips and the legend cropped out, and ask what the mark on the shoulder means. If he can't say "a star player" or close, the legend entry alone is carrying the meaning, and the glyph goes back to him (Still open).
- **A2. While choosing, the player glances at two worded rows beside the board, and the rows change his call some of the time.** It drives the placement (under the board, next to the picture of the call) and the limit of two rows. Test: in the next playtest, after the first half, ask Joseph what the matchup said on his last call and whether it changed a pick. If he never reads it, the strip is decoration and goes.
- **A3. Elites are scarce: most units carry 0 to 3 pips.** My rough estimate from the rating curve (90 is near the 95th percentile within a position) is about one per unit, but that is an estimate, not a measurement. It drives "no cap on pips". Test: test-writer counts pips per on-field unit over every team in league 2026 (AC 25). If units with 6 or more are common, the pip stops meaning "special" and Joseph decides whether the threshold moves (it is data).

## What the viewer reads first

Calling screen, after this spec:

1. Score bug, then the situation line (unchanged).
2. Last play (unchanged).
3. The call sheet's focused row or card.
4. The board: your unit in the focused call, with pips on your elites.
5. The matchup strip under the board.

Why this order: the matchup refines a choice that is already in focus, so it reads after the row and the picture of it. It is set in `type.note`, below the rows' `type.row`, so it never outshouts the call. The pip is part of the board picture and is read with it; it is small and achromatic, so it never competes with the gold line to gain or the cursor.

Play screen: the field (pips visible on every real player through the whole play), then the rail's "This play" calls, then the rail's "On the field" matchup rows. The ball stays the first small thing the eye finds on the field (AC 28).

## Decision 1: the star pip (`mark.elitePip`)

### Who gets it (Final)

A mark gets a pip when all of these hold:

1. The mark is bound to a real player id. Generic marks (the huddle, the kickoff lineups before the kick, the main menu toy) never carry one.
2. The game is played with standouts on (the session's `standouts` flag, which the save records).
3. For at least one kind in `data/engine/standouts.json`, `eliteRating(kind, card, threshold)` from `packages/sim/src/engine/standouts.ts` returns non-null, where `card` is the player's card rating (the pool before home field, as the engine uses) and `threshold` is read from the same file.

The app calls the sim's `eliteRating`; it does not reimplement it. The threshold is never a literal in app code.

**Why the engine's rule, not the overall:** the overall is display only; the engine never reads it. A pip from the overall would promise an effect that doesn't exist, and would miss the player who does have one: a receiver with a 78 overall and 94 speed is the one the engine boosts on deep balls. With the engine's rule, every standout the player ever sees (the "Standout" tag, the "Standout:" result line) comes from a pipped player, so the pip and the result teach each other.

**Rejected: overall of 85 or more.** Easy to read, but it breaks the project rule that anything shown as a reason comes from factors the engine uses, and it would put stars on offensive linemen the engine never singles out.

### With standouts off (Final)

No pips, no "Elite" section on the player card, no legend entry. The pip says "this player can make plays the engine credits to him alone". With standouts off, the engine has no per-player effect at all: a 94-speed receiver only moves his group's average. A pip then would be the same false claim the overall would make.

Cost: none today. The app always plays with standouts on, so this state is reached only if a later setting or the CLI turns them off. I weighed the brief's suggestion (show them anyway, since the rule still marks real 90+ ratings) and rejected it on the honesty rule; the 90+ rating itself stays visible on the card either way.

### The glyph (Final, Joseph 2026-12-05; one check still open)

- **Shape:** a five-point star, one point straight up, never rotated. Outer radius `R = pipPx / 2 - 0.75`, inner radius `0.5 R` (fatter than a classic star so the points survive at 10 px).
- **Size:** `pipPx = max(10, round(markPx / 2))`, its full drawn footprint, edge included. 10 px at the 14 px floor, 12 px at 1440x900 (markPx about 23). It follows the mark's scale, not the text-size setting, because it is part of the mark.
- **Color:** fill `color.line`, then a 1.5 px `color.outlineDark` stroke, round joins. One look for every team and tier. No shadow of its own (a blur at 10 px is mud; the dark edge lifts it). No gradient.
- **Placement:** its center on the mark's right edge, on the mark's horizontal center line: `(x + markPx / 2, y)`, for both the disc and the X. Right, because the label is under an O and over an X, so the right side is free on both; on the X it sits in the notch between the two right arms.
- **Paint order:** drawn right after its own mark's passes (and the carrier ring when he has it), before the next mark. A mark drawn later covers it, so in a pile the pip stacks with its own player and never floats over someone else. The ball and every label and tag stay above it.
- **Mark size:** unchanged. The disc and the X are drawn exactly as today.
- **Spacing:** DESIGN.md's line-spacing bullet stays as it is. A second minimum is added: when the left mark of a pair carries a pip, the two centers are also at least `markPx + pipPx / 2 + 4` px apart. Lines with no pip don't move. A label moved to the right of a pipped mark starts 2 px right of the pip.

How it reads on each surface. Every pair is one already in DESIGN.md's Contrast checks, because the pip only uses `color.line` and `color.outlineDark`. Team fills shift under the colorblind simulations, so the pip-against-fill pairs move exactly as the fill-against-ring pairs do; the lowest figures are stated:

| Under the pip | What carries it at 3:1 or better | Typical | Lowest in any simulation |
|---|---|---|---|
| Grass, either stripe | White fill | 8.34 or better | 7.97 (protanopia, light stripe) |
| Dark-tier disc or X (red, cobalt, black, purple) | White fill against the fill | 5.06 or better | 4.28 (red, deuteranopia) |
| The white ring of a dark-tier mark | Dark edge against the white ring | 18.11 class | no hue, unchanged |
| Light-tier disc or X (orange, silver, lilac, azure) | Dark edge against the fill | 7.44 or better (azure) | moves with fill-vs-ring, above 4.28 |
| End zone, any slot | White fill; dark edge | 4.22; 3.37 (carried) | white on the red end zone 3.66 (deuteranopia) |
| Under `glow.carrier` | Dark edge against the white glow | 18.11 | no hue, unchanged |
| White paint (a yard line, the boundary) | Dark edge | the line of scrimmage casing pair | no hue, unchanged |

All pass 3:1 in every simulation. Shape (a star, not a disc or an X) means it never reads as a side.

**Rejected:**

- **The diamond** (a square turned 45 degrees, one corner up, miter joins): art-director's pick in review, for the concern under Still open. Joseph's decision 2026-12-05: the star, over art-director's diamond, after seeing both in the mockup.
- Gold: reserved for the cursor, the line to gain and flags (DESIGN.md, principle 4).
- Team color: vanishes on its own mark's fill.
- A bigger mark for elites: forbidden by the brief, and it breaks the line-spacing rule.
- A thicker or second ring: DESIGN.md bans double rings, and it would fight the ball-carrier ring and the player card's focus ring, which are rings.
- A prefix in the label ("★ 92"): labels hide during the live play, and DESIGN.md allows one value per label.
- A small dot: reads as a tiny disc, and the disc means offense.

### Where it shows (Final)

| Place | Pips |
|---|---|
| Board, calling screen | On your lined-up unit. On kicks, on whichever unit is bound to real players |
| Their huddle on the board | None: huddle marks are generic. This keeps the no-leak rule: a pip on a nickel back would say which package they're in |
| Play screen, set phase, live play, whistle hold | On every real player, both teams. Labels hide during the play; pips never do |
| Reduced motion and Skip | On the final frame, as on any frame |
| Play cards, side glyphs, main menu field | None: no real players there |

### The player card says why (Final)

- **Header:** a 12 px pip after the jersey number and position ("#80 WR" then the pip), in the same white and dark edge. On a team fill the pairs are the ones in the table above.
- **Body, first section, before the ratings:** `type.label` `chalkSoft` "Elite". One line per kind he qualifies for, in `type.note` 600 `chalk`, with no pip of its own: the kind's name, then the qualifying rating and value, then the threshold. Under it, in `type.note` `chalkSoft`, what the engine does with it, in the words of the standout plays the player already sees:

| Kind | Line | What it does |
|---|---|---|
| `breakawayRun` | "Breakaway runner. Speed 94 (elite at 90)." | "Can make standout plays: more 20-yard-plus runs when he carries the ball." |
| `bigCatch` | "Big-play target. Hands 93 (elite at 90)." | "Can make standout plays: more 20-yard-plus catches when he is the target." |
| `sack` | "Pass rusher. Pass rush 91 (elite at 90)." | "Can make standout plays: more sacks when he rushes the passer." |
| `pick` | "Ball hawk. Ball skills 95 (elite at 90)." | "Can make standout plays: more interceptions when he is in coverage." |
| `longKick` | "Long-range kicker. Kick power 92 (elite at 90)." | "Can make standout plays: more made field goals from 50 yards and out." |

  The rating shown is the one `eliteRating` returns (his highest of the kind's ratings). Rating names come from the card's existing rating labels. Values and "90" come from data. A player elite for two kinds (a fast receiving back) gets two lines and one header pip.
- **Rating rows:** the qualifying rating's row carries the 12 px pip after its printed value, so the reason sits on the number. The header and these rows are the only places the card draws the pip.
- Names and lines live with the UI copy, keyed by kind id; a test checks every kind in standouts.json has one (AC 11).

### Legend entry (Final)

When at least one pip is on the board, the calling screen's legend ends with a 12 px pip, then `type.small` `chalkSoft` "Elite: can make standout plays (a rating of 90 or more)". "90" is read from data. It is a key to a glyph, not a key hint: no key box, not focusable, not a choice, adds nothing to the seven. Hidden when no pip is on screen. On the play screen the rail's key block carries the same entry when a pip is on the field. The play screen without a rail has no pip key (accepted: the calling screen's legend has already taught it).

## Decision 2: matchups (`hud.matchups`)

### What it computes (Final)

For each row, the engine's own number: `applyEffect(effect, offenseUnit, defenseUnit, means).multiplier` from `packages/sim/src/engine/effects.ts`, with the effect from `data/players/ratings.json` and the league means from `leagueMeans(distributions)`. The units are the players the engine would receive, home field applied (not card ratings). The app calls the sim's functions; it does not reimplement them.

Which effects apply to a call uses the same filter the engine's class draw uses (family, leaf, `maxYardsToGo`, and for kicks `minDistance`). Today that filter is an inline closure in `resolve.ts` (the class draw at about line 476, the kick draws at about line 700). Engineer extracts it to one exported pure function in `packages/sim/src/engine/effects.ts` that both resolve.ts and the app call. No behavior change: the outcome digests must stay identical (AC 22).

What I don't show: the second-order term the engine adds inside a class draw (`m + q (m - 1)^2`, resolve.ts `effectProduct`) depends on the cell's base class shares, which the calling screen doesn't have. It is small and never flips the direction of an edge. The strip shows the edge from `applyEffect`; the rail check (AC 17) confirms the direction matches the engine's trace on every shown effect.

### Before the snap: their side is a scouting unit (Final, pending Joseph's open question 2)

You must not see the opponent's call or alignment before the snap. So on the calling screen their side is a **scouting unit**: their starters, by pool order (the engine's own `onField`, which takes the first n at each position), in one reference personnel set read from data:

- You on offense: their defense in **nickel** (`personnel.json` packages, `nickel`: 4 DL, 2 LB, 3 CB, 2 S).
- You on defense: their offense in **shotgun** (`personnel.json` offense, `shotgun`: 1 QB, 1 RB, 3 WR, 1 TE, 5 OL).

Your side is exact: the unit the focused formation or package puts on the field. The help line under the label says what their side is ("Against their starters in nickel").

How close is the estimate? The defensive line is 4 in base, nickel and dime, so the pass-rush row is nearly exact (only the small LB speed term moves). Coverage and run rows move with their real package. That is honest because it is labeled, and the truth arrives at the snap (below).

After the snap: the play rail shows the true edges, from both real calls' real units and the real leaf, under "On the field". The calls are public at the snap, so nothing leaks.

**Rejected:**

- **True edges only in the set phase, after both calls lock.** Under a second, and after the choice: it can't inform the call, which is the whole goal. I keep it as the rail's truth, not as the only display.
- **Their most-used package for this down and distance, from the AI's fitted caller.** Closer on average, but it shows the player the AI's tendencies, which he has no other window into, and the estimate would jump between downs for reasons he can't see. Fixed and labeled is easier to trust.
- **Lines between two marks.** The engine has no one-on-one matchups. A line from a receiver to a corner would claim a duel that the engine never resolves.

### Which rows (Final)

At most two rows. A designed, ordered list per call context in data; the strip shows the first two entries whose effect applies (by the shared filter) in this situation.

| Context (what the focus is on) | Ordered effect ids |
|---|---|
| A formation, no play yet | `runStuffs`, `sacks` |
| "Run" (no leaf yet) | `runStuffs` |
| "Pass" (no leaf yet) | `sacks`, `incompletions` |
| Inside run | `runStuffs`, `shortYardage`, `runSecondLevel` |
| Outside run | `runStuffs`, `runBreakaway` |
| QB sneak | `shortYardage`, `runStuffs` |
| Short pass | `incompletions`, `afterCatch` |
| Intermediate pass | `incompletions`, `sacks` |
| Deep pass | `sacks`, `bigPlayPass` |
| Play action | `playActionBite`, `sacks` |
| Screen pass | `screenStuffs`, `afterCatch` |
| Any defensive package or play | `runStuffs`, `incompletions` |
| Field goal | `fieldGoalAccuracy`, `fieldGoalRange` (applies from 50 yards) |
| Extra point | `extraPointAccuracy` |
| Punt | `puntDistance`, `puntHangTime` |
| Kickoff | none |

Rows with no leaf ("Run", "Pass", a formation) use only effects with no leaf filter. On defense the rows are the two that your package choice moves: going from base to nickel to dime trades run defense for coverage, and the strip shows that trade as you move the focus. "Same call" and "Earlier call" rows use their stored call's context.

Not shown, and why: penalty effects (not about the call), `runFumbles`, `catchFumbles`, `kickerTackling`, `punterTackling` (rare classes that would crowd out the ones that shape a typical play), `scrambles` (whether more scrambles help the offense depends on what the scramble replaces, so I can't name a side honestly), `kickoffDepth` (under the 2025 kickoff rules a touchback is not clearly good for the kicking team, so I can't name a side honestly), `interceptions` and `deepArm` (kept off to hold two rows; the Details overlay already lists rating factors after the play).

**Rejected: the two largest edges, whatever they are.** Rows would jump from play to play, and rare classes would take the top spot whenever one back has poor ball security. A fixed order per play type lets the eye learn where to look.

### How it is named and how strong (Final)

- **Names** are from your side, in plain words, in data:

| Effect | A higher rate helps | Your side is the offense or kicking team | Your side is the defense or receiving team |
|---|---|---|---|
| `runStuffs` | defense | Run blocking | Run defense |
| `runBreakaway` | offense | Breakaway speed | Open-field tackling |
| `runSecondLevel` | offense | Getting to the second level | Linebacker pursuit |
| `shortYardage` | offense | Short-yardage push | Short-yardage stop |
| `sacks` | defense | Pass protection | Pass rush |
| `incompletions` | defense | Catching against coverage | Coverage |
| `afterCatch` | offense | Yards after the catch | Tackling after the catch |
| `bigPlayPass` | offense | Speed outside | Speed in the secondary |
| `playActionBite` | offense | Selling the fake | Reading the fake |
| `screenStuffs` | defense | Screen blocking | Sniffing out the screen |
| `fieldGoalAccuracy` | defense | Your kicker's accuracy | Their kicker's accuracy |
| `fieldGoalRange` | defense | Your kicker's leg | Their kicker's leg |
| `extraPointAccuracy` | defense | Your kicker's accuracy | Their kicker's accuracy |
| `puntDistance` | offense | Your punter's leg | Their punter's leg |
| `puntHangTime` | defense | Your punter's hang time | Their punter's hang time |

  "A higher rate helps" is in the effect's own side terms (`ratings.json` input `side`: for kicks, "offense" is the kicking team). It is designed, from what each target class means (a sack, an incompletion, a miss, a loss hurt the offense; a 20-yard gain or a long punt helps it).
- **Strength** is a band, not a number. `s = |ln m|`, where m is the clamped multiplier. Bands (designed, data): under 0.05 "Even"; 0.05 to under 0.15 "Slight edge"; 0.15 to under 0.30 "Edge"; 0.30 and up "Big edge". The log makes 0.5 and 2.0 the same size, so a defense edge and an offense edge of equal effect read the same.
- **Side:** if `ln m > 0` the edge goes to the side the effect's higher rate helps, else to the other; then mapped to you or them.
- **Verdict words:** "Even", "Slight edge to you", "Edge to you", "Big edge to you", and the same with "them".

**Rejected: a percent ("+18% sacks").** The multiplier is one of several factors on a class weight that is then renormalized with the scheme matchup and the standout layer, so a printed percent would be a precision the player can't check and the engine doesn't promise. Words in four bands say what the engine is sure of: who has the better players and roughly how much.

### What it looks like (Final, art-director reviewed)

The strip sits on the stage, no surface, no border.

```
Matchups   Against their starters in nickel
Pass protection          (O)[      |====  ](X)   Edge to them
Catching vs coverage     (O)[    ==|      ](X)   Slight edge to you
```

- **Label line:** `type.label` `chalkSoft` "Matchups", then 8 px, then the help line in `type.small` `chalkSoft`: "Against their starters in nickel" (offense), "Against their starters in shotgun" (defense), "The kicking units as they line up" (kicks). Package and formation names are their menu labels.
- **Rows:** 8 px under the label line, each at least 28 px tall, 6 px apart, three columns:
  1. Name: `type.note` `chalk`, left aligned, its column 40% of the strip's width. `chalk`, not `chalkSoft`, because it states a fact.
  2. Meter (`hud.matchupMeter`), the rest of the width.
  3. Verdict: `type.note` 600 `chalk`, right aligned, column wide enough for "Big edge to them" at the current text scale.
- **Meter:**
  - Orientation: the offense's side glyph (a disc, 14 px, in its team's colors) at the left end and the defense's (an X) at the right end, always, matching the drive tracker's frame, where the attack runs left to right. On kicks the kicking team is the offense. The verdict still says "to you" or "to them", so you never have to work out which end is yours.
  - Track: 4 px after the left glyph and before the right one, 8 px tall, `radius` 4 px, `color.track`, at least 96 px wide.
  - Fill: from the center toward the side with the edge, 1, 2 or 3 thirds of that half for Slight edge, Edge and Big edge, in that team's flat fill with the tier's inset ring (the tape-bar rule). Square at its center end, rounded only at its outer end. Each third at least 16 px wide. Even: no fill.
  - Center tick: the drive tracker's midfield tick, 1 px `chalkSoft`, 16 px tall, drawn above the fill.
  - Steps, not a continuous length: the meter never shows more precision than the words.
- **Rail form:** in the rail, rows always use the wrapped form: the name on its own line, the meter and verdict under it. The rail at 300 px can't fit three columns.
- Nothing in it animates: when the focus moves, the rows change on the next frame with no tween (DESIGN.md, nothing moves while you read a menu).

**Rejected:** text on the grass (adds tags over the board's picture), a box around the strip (DESIGN.md: text that can sit on the stage is not boxed), a radar or spider chart (needs study, and implies precision across axes), "you always on the left" (revision 1; the meter would flip sides with possession while the drive tracker doesn't).

### Where it sits (Final)

- **Calling screen, with the board:** 12 px under the board, 16 px above the legend, in the board column, the board's width. Its height is fixed for the screen (label line plus two rows, at the current text scale) so the board never resizes as the focus moves. The board's height becomes "what is left down to 12 px above the strip". By my estimate the board stays over its 180 px minimum at 1280x720 and 1024x600; AC 19 confirms it (Still open). If it doesn't at 1024x600, that comes back to me before anything shrinks.
- **Calling screen, no board, two columns:** the last block of the left column, 16 px under the last play.
- **One column:** directly above the call sheet, 16 px under the last play.
- **Play screen rail:** a new block between "This play" and the key block: `type.label` "On the field", then up to two rows in the wrapped form, from the real calls (the offense's real leaf picks the list; on defense this is the first moment the offense's play is known). Shown from the set phase through the whistle hold. No rail, no block (the rail's own rule).

### Updates (Final)

The strip recomputes when the focused row or card changes, when the menu screen changes, when the down, distance or spot changes (short yardage and field-goal range depend on them) and on a change of possession. If it is computed in the worker, the previous rows stay until the answer arrives; the first time, the reserved space is empty. Never a spinner, never a guessed value.

## States

| State | Pips | Matchups | Status |
|---|---|---|---|
| You on offense, scrimmage | Your unit on the board; their huddle none | Your focused unit against their nickel starters | Final |
| You on defense | Your unit on the board; their offense not drawn | Your focused package against their shotgun starters; rows `runStuffs`, `incompletions` | Final |
| Focus on a row with no lineup (Clock, Kick before a kick type) | As the board draws | Label line, then "Move to a formation or play to see the matchup." in `type.note` `chalkSoft`, space held | Final |
| Kneel, spike | As drawn | "No player matchup on this play." | Final |
| Field goal, extra point (either team kicking) | On the kick units only when bound to real players | Kicker rows, named "Your" or "Their"; exact, so the help line says "as they line up" | Final |
| Punt (either team) | As above | Punter rows | Final |
| Kickoff (either team) | As above; pre-kick lineups are generic today, so none (docs/specs/m2-usability-pass.md U8, open item) | "No player matchup on this play." | Final |
| Two-point try | As scrimmage | As scrimmage | Final |
| Penalty, challenge, run-off and other continue screens | As drawn | Not shown | Final |
| Live play, whistle hold | Every real player, both teams | Rail "On the field", true edges, wrapped rows | Final |
| No elites on either team | None; legend entry hidden; no Elite section on cards | Unchanged | Final |
| Many elites (6 or more on a unit) | One pip each, no cap | Unchanged | Final; A3 measures how often |
| Standouts off for the game | None anywhere | Unchanged (rating effects run either way) | Final |
| Their pool can't fill the reference set (`onField` throws `badPlayers`) | Unchanged | "Matchup unavailable." in `type.note` `chalkSoft`; the error goes to the log | Final |
| Data invalid (an effect id or reference missing) | n/a | Caught by the zod schema at load: the existing fatal data error screen | Final |
| Loading | n/a | Space reserved, empty | Final |
| Permission denied | Not applicable: nothing here reads storage | Not applicable | Final |
| Reduced motion | Same pips on every frame shown | Nothing in this feature animates | Final |
| Text size 125% | Pips unchanged (mark scale) | Strip text scales; fixed height recomputed per scale | Final |
| Text size 150% and up | Unchanged | Board hides (existing rule); strip moves under the last play. Each row wraps: name on its own line, meter and verdict under it | Final |
| Colorblind, grayscale | Achromatic glyph; pairs as in the contrast table, all 3:1 or better | Words and side glyph shapes carry it; fill color is extra | Final |

## Accessibility baseline

- Contrast: the pip's pairs and their lowest simulated figures are in the table under The glyph. Strip text on the stage: `chalk` 17.35, `chalkSoft` 9.09 (flat). The meter is read like the drive tracker: the track is decorative, the fill is a team block with the tier's inset ring (existing figures), the `chalkSoft` tick is the tracker's, and the verdict always prints the meaning.
- Not color alone: the pip is a shape; the meter's ends are told by the glyph shapes (disc and X) and the verdict words.
- Keyboard: no new keys, no new focusable element. Nothing is added to the seven choices.
- Screen readers: the canvas stays `aria-hidden`. The strip is DOM text in reading order ("Matchups. Against their starters in nickel. Pass protection: edge to you."), the meter `aria-hidden`. The focused row or card gets `aria-describedby` pointing at the strip, so moving the focus reads the matchup. The player card's Elite lines are text. Pips themselves are reached through the player card (M, or hover).
- Text scale: every strip size uses `var(--text-scale)`; the pip follows the mark.
- Motion: none added.

## Engine output: uncertainty, wrong answers, corrections

- **Uncertainty:** the calling-screen strip is an estimate on their side and says what it assumes. Four bands, never a percent. The rail then shows the truth.
- **When the estimate is wrong:** the rail's "On the field" rows can disagree with the strip (they came out in dime, not nickel). Both are labeled for what they are; the strip never claims to be the real matchup. Playtest measure (not a gate): over 1,000 AI-against-AI games, how often the scouting verdict and the rail verdict differ for the same row (AC 26). Joseph judges whether that rate is acceptable.
- **When there is no answer:** the strip says so in words (States). It never shows a default "Even" for a call it couldn't compute.
- **When the app is wrong (a bug):** AC 12, 13 and 17 tie every shown value to the engine's own functions and trace. The player's path is unchanged: D for details and "Copy details" for a report.
- **The pip and the result:** every standout comes from a pipped player (AC 3). A pipped player can still have a quiet game; the card's line says "can make standout plays", never "will".

## Data (new file, designed)

`data/ui/matchups.json`, validated with zod at load:

- `scouting`: `{ "defensePackage": "nickel", "offenseFormation": "shotgun" }`, keys that must exist in `data/engine/personnel.json`.
- `bands`: `[0.05, 0.15, 0.30]`, on `|ln m|`.
- `effects`: per effect id, `favors` ("offense" or "defense") and the two names in the table above.
- `rows`: the context lists in the table above.

The kind copy for the player card stays with the app's UI copy, keyed by kind id.

## Acceptance criteria

Unit-testable (test-writer):

1. The pipped set equals the players for whom the sim's `eliteRating(kind, card, threshold)` is non-null for some kind, with `threshold` read from standouts.json. Changing `threshold` in a fixture changes the set with no code change. No literal 90 in `packages/app/src`.
2. The pip reads card ratings: a fixture player at 89 on the card who is 90 or more after home field gets no pip.
3. Over 20 seeded games of league 2026, every play event with a final `standout` names a player who carries a pip.
4. No generic mark (huddle, pre-kick lineup) ever gets a pip. On offense, no X on the board has one before the snap.
5. Pip geometry: a five-point star, one point up, outer radius `pipPx / 2 - 0.75`, inner radius half the outer; center at `(x + markPx / 2, y)` for discs and X's; `pipPx = max(10, round(markPx / 2))`; fill `COLOR.line`, then a 1.5 px `COLOR.outlineDark` stroke, round joins; `shadowBlur` is 0 while it draws.
6. Mark drawing is byte-identical with and without a pip, before the pip pass (the disc and X passes are unchanged).
7. Spacing: at 800x536 and 1024x600, a fixture with every skill player and every DB elite (trips, a stacked pair, a 5-man line) has no pip overlapping another mark, ring or label. Where the left mark of a pair carries a pip, the centers are at least `markPx + pipPx / 2 + 4` apart. A line with no pip is spaced exactly as before. A label moved right starts 2 px right of the pip.
8. Pips are drawn in the board frame, the set phase, live frames and the whistle frame. Hiding a label never hides a pip.
9. With the session's `standouts` false: no pips, no Elite card section, no legend entry.
10. The player card's Elite section lists one line per qualifying kind, with the rating name and value `eliteRating` returns and the threshold from data, and no pip on the line; the qualifying rating row carries the pip after its value; the header pip shows only for elites; a non-elite's card has no section and no pip.
11. Every kind in standouts.json has card copy; every effect id in matchups.json exists in ratings.json; both scouting keys exist in personnel.json; `favors` matches the designed table for each listed effect.
12. For every context in the rows table and a spread of situations (1st and 10, 3rd and 1, 4th and goal, field goals of 35 and 52 yards), the strip's effect ids equal the first two applicable entries of the list, by the shared filter exported from the sim.
13. Each row's multiplier equals the sim's `applyEffect(effect, offense, defense, means).multiplier` for the units described (your focused unit, their scouting unit, home field applied).
14. No leak, offense: two runs from the same state with different opponent defensive calls produce identical strip DOM and identical board pixels before the snap.
15. No leak, defense: the same with different opponent offensive calls.
16. Band and verdict mapping: `|ln m|` at 0.049, 0.05, 0.149, 0.15, 0.299, 0.30 lands in the right bands; m = 0.5 and m = 2.0 give the same band; direction follows `favors` and the human's side.
17. Rail truth: over 1,000 seeded plays, for every shown effect that appears in the play's trace as a `rating` entry, `sign(ln m)` from the rail equals `sign(ln multiplier)` from the trace.
18. The strip, the rail block and the legend entry add no button and no focusable element; the existing 7-choice test passes unchanged.
19. Layout: at 1280x720 and 1024x600 (100% text), two columns, the board shows and is at least 180 px tall with the strip; the strip's height does not change across focus moves on one screen.
20. At 200% text nothing in the strip, rail or card clips; the strip sits under the last play.
21. The no-gradient test passes.
22. After the filter extraction in the sim, the outcome digest check (`scripts/game/outcome-digests.ts --check`) reports every digest identical.
23. Screen reader: the strip's text reads as one block with the verdict words; the meter is `aria-hidden`; the focused row or card has `aria-describedby` pointing at the strip.
24. Every contrast figure quoted here, including the simulated lows, recomputes from the hex values within 0.05.
25. Report (not a gate): pips per on-field unit for every team in league 2026, for the starting offense in shotgun and the starting defense in nickel.
26. Report (not a gate): scouting verdict against rail verdict agreement, per row, over 1,000 AI-against-AI games.
27. `pnpm test && pnpm lint && pnpm typecheck` pass.
28. Meter: the disc is at the left end and the X at the right end in every state, including when you are on defense and on kicks (kicking team at the left); the fill is square at the center end and rounded at the outer end; each third is at least 16 px; the center tick is 1 px `chalkSoft`, 16 px tall, drawn after the fill. In the rail every row is in the wrapped form.

Manual (engineer screenshots, reviewed by art-director and test-writer):

29. At 9.44 px per yard (800x536) and at 1440x900: a pipped disc and X on each stripe, on each tier (orange and red at least), in a red end zone, over a yard line and under the carrier glow; normal, grayscale and the three simulations. The star must still read as a star at 10 px, not as a ringed white dot. If it doesn't, it goes back to Joseph (a bigger pip or the diamond); it is not changed in review.
30. A deep pass at 1x with 3 or more pips on the field: the ball is still the first small thing the eye finds.
31. Calling screen at 1280x720 on offense (deep pass focused) and on defense (moving base, nickel, dime): the rows change in place, nothing moves, the board doesn't resize.
32. Play screen with a rail: pips on through the live play, "On the field" rows in the wrapped form under the calls.

## Needs sign-off (pending Joseph)

- The new data file `data/ui/matchups.json` and its schema (CLAUDE.md asks first for schema changes).
- The filter extraction in `packages/sim/src/engine` (no behavior change, proven by AC 22).

## Open questions for Joseph

Each has a default; the spec is written to the default until he says otherwise.

1. **Linemen and linebackers never get a pip.** Default: keep it that way. The engine singles out no offensive lineman, and no linebacker can reach the sack rule, so a 96 pass-blocking tackle shows no star. A star he can't explain is the thing Joseph asked to avoid. If he wants stars on linemen, the honest route is a new standout kind in the engine first, not a UI-only star.
2. **Scouting their side as "starters in nickel" (on offense) and "starters in shotgun" (on defense).** Default: this fixed, labeled reference, with the rail showing the real matchup at the snap. The alternative is a reference that follows the situation (goal line near the goal line, dime on 3rd and long), as a designed rule in data, not the AI's numbers.

## Still open

- **The star at 10 px (art-director's concern, recorded as given).** At 10 px the 1.5 px edge eats the star's points, and it can collapse into a white core in a dark ring, which is the main menu's no-team offense disc (DESIGN.md, principles 2 and 5). Joseph chose the star knowing this. AC 29 screenshots must show it still reads as a star; if not, it comes back to Joseph: a bigger pip or the diamond.
- AC 29 and AC 30 screenshots, including the ball at speed with pips on the field.
- A3: the pip count per unit (AC 25).
- Board height at 1024x600 with the strip (AC 19).

## Not doing, and why

- No pip or matchup on the roster screens, the pregame tape or the box score: not asked for; the player card already reaches every player.
- No new key, toggle or setting: the strip is read only, and a hide setting can come after the A2 test if Joseph finds it noisy.
- No percent, no ratings math on screen: the bands are the claim.
- No change to labels, mark size, the huddle, the no-leak rule or any engine outcome.
- No change to when standouts are on: that stays the lead's and Joseph's call.

## DESIGN.md changes (applied 2026-12-05)

Art-director applied these to DESIGN.md on 2026-12-05 with the star, plus docs/ASSETS.md planned-slot rows for `mark.elitePip`, `hud.matchups` and `hud.matchupMeter` and the history in docs/DESIGN_HISTORY.md. The list below is the request as written; where DESIGN.md's applied wording differs, DESIGN.md wins.

1. **Marks, new bullet after the mark label:** "Elite pip (`mark.elitePip`): a five-point star, one point up, on any mark bound to a real player who is elite by the engine's standout rule (data/engine/standouts.json, `threshold`, card ratings), when the game plays standouts. Footprint `pipPx = max(10, round(markPx / 2))`; outer radius `pipPx / 2 - 0.75`, inner radius half of that. Fill `color.line`, then a 1.5 px `color.outlineDark` stroke, round joins, no shadow. Center at the mark's right edge on its center line, `(x + markPx / 2, y)`, for the disc and the X. Drawn right after its own mark (and the carrier ring), so later marks cover it; the ball, labels and tags stay above it. Never on generic marks (huddle, pre-kick lineups, the main menu). It does not change the mark's size. Unlike labels, it stays drawn through the live play. Job: says which players the engine can credit with a standout, on every frame."
2. **Marks, Spacing, first bullet:** unchanged. Add after it: "When the left mark of a pair carries an elite pip, the two centers are also at least `markPx + pipPx / 2 + 4` px apart. Lines with no pip don't move."
3. **Marks, Spacing, stacked players, add:** "A label moved to the right of a pipped mark starts 2 px right of the pip."
4. **Field, paint order, amend "marks" to:** "marks (each with its carrier ring and elite pip)".
5. **Color, field table:** `color.line` use adds "the elite pip's fill"; `color.outlineDark` use adds "the elite pip's edge".
6. **Contrast checks, Field, add:** "Elite pip: the white fill on grass 8.34 or better (7.97 under protanopia); against a dark-tier fill 5.06 or better, moving with fill-vs-ring under simulation, lowest 4.28 (red, deuteranopia); the dark edge against a light-tier fill 7.44 or better, also moving with fill-vs-ring; the dark edge against a dark-tier mark's white ring and under `glow.carrier` 18.11; in an end zone 4.22 (fill) and 3.37 (edge) or better, the white fill on the red end zone 3.66 under deuteranopia. All pass 3:1 in every simulation."
7. **Layout, Calling screen, board:** amend "Height: what is left down to 16 px above the legend" to "Height: what is left down to 12 px above the matchup strip". In "What it draws", add "your elites' pips; never a pip on the huddle".
8. **Layout, Calling screen, new bullet after the board:** "Matchup strip (`hud.matchups`): on the stage, no surface, 12 px under the board and 16 px above the legend, the board's width, fixed height (label line plus two rows at the current text scale). Without the board it is the last block of the left column; in one column it sits above the call sheet. Label line: `type.label` `chalkSoft` 'Matchups', 8 px, help in `type.small` `chalkSoft`. Rows: at least 28 px, 6 px apart: name in `type.note` `chalk` (40% of the width), the meter, the verdict in `type.note` 600 `chalk` right aligned. Read only; it adds nothing to the seven. Nothing in it animates; when the focus moves, the rows change on the next frame. Content: docs/specs/m2-star-pip-and-matchups.md."
9. **New component, under the strip:** "Matchup meter (`hud.matchupMeter`): the offense's side glyph (disc, 14 px) at the left end and the defense's (X) at the right end, always, the drive tracker's frame; on kicks the kicking team is the offense. Between them, 4 px in from each glyph, a track 8 px tall, `radius` 4 px, `color.track`, at least 96 px wide. The fill grows from the center toward the side with the edge in 1, 2 or 3 thirds of that half, each third at least 16 px, in that team's flat fill with the tier's inset ring, square at the center end and rounded only at its outer end; none when even. The center tick is the drive tracker's midfield tick, 1 px `chalkSoft`, 16 px tall, drawn above the fill. Never animated. The verdict always prints the meaning, in 'you' and 'them'."
10. **Layout, Play screen, rail:** insert a block between "This play" and the key hints: "`type.label` 'On the field', then up to two matchup rows from the real calls, from the set phase through the hold, always in the wrapped form (the name on its own line, the meter and verdict under it)." The key block gains the pip legend entry when a pip is on the field.
11. **Layout, Calling screen, legend:** add "When a pip is on the board, the legend ends with a 12 px pip and `type.small` `chalkSoft` 'Elite: can make standout plays (a rating of 90 or more)', the number from data. A key to a glyph: no key box, not focusable, not a choice. The play screen without a rail has no pip key."
12. **Play cards and the player card, player card bullet, add:** "Elite pip after the number and position in the header. Body opens, for an elite, with an 'Elite' section (`type.label`), one line per standout kind (`type.note` 600 `chalk`, no pip) and what it does (`type.note` `chalkSoft`). The qualifying rating row carries the 12 px pip after its value. The card draws the pip nowhere else."
13. **Art slots:** add `mark.elitePip`, `hud.matchups`, `hud.matchupMeter`.
14. **Do, add:** "Mark a player as special only by a rule the engine uses (the elite pip), never by the overall."
15. **Marks, side glyph, add:** "No elite pip."
16. **Contrast checks, Dark surfaces, add:** "Matchup meter: read as the drive tracker. The track is decorative, the fill is a team block with the tier's inset ring, the `chalkSoft` center tick is the tracker's, and the verdict prints the meaning."
17. **Still open, add:** "AC 29 and AC 30 screenshots from docs/specs/m2-star-pip-and-matchups.md, including the ball at speed with pips on the field, and whether the star still reads as a star at 10 px (Joseph chose the star over art-director's diamond on 2026-12-05; if it reads as a ringed white dot, it goes back to him); the pip count per unit (A3); the board height at 1024x600 with the strip (AC 19)."
