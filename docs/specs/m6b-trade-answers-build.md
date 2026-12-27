# M6 B: trade answers that vary (build spec)

2026-12-26. Builds step B of docs/specs/m6-front-office-systems.md ([PR 58](https://github.com/joealfonso/clipboard-football/pull/58)) on top of step A (m6a-roster-moves-build.md). That spec owns the rules and B1 to B7. This page settles what it leaves open. Rulings marked **(ruling)** were made in the session that built it, while Joseph was away, and are his to overturn.

## In this build

The sim, shared types, data, worker, tests, and the exploit bot (B7). **Not in it:** the answer's words on the trade screen beyond what typecheck needs, "Not asked" on screen, the kept answer (FO5), coach and scout ratings, contracts, age, M5 D's snap-share formula.

## Switch

`settings.office.opinions`. It needs `moves`: `createFranchise` with `opinions` on and `moves` off is the typed error `badOffice`, and a save like that is `badSave`. Off, every answer, preview and record equals step A's exactly (B5).

## Data (`data/franchise/office.json`, designed)

- `opinion.errorScale`: multiplies each team's evaluation error SD from its draft profile. This is the knob for B7.
- `opinion.coachLevel` and `opinion.scoutQuality`: both 1. They multiply the SD too, and are the named inputs M7 and M8 will set.
- `styles`: per draft style, a multiplier per position, 1 where not listed. Stronger than the draft's, so a player can notice one. Every style in draft-ai.json must be here, and no other. The M6 spec puts these in trade-ai.json. They're here so everything B reads sits in one file that is only read with the switch on. **(ruling)**
- `contender`: `minGames` 4, `winPct` 0.5, `starterFactor` 1.1.
- `reasonMin`: the smallest gain, in value points, that makes a factor worth naming.

## A team's opinion

`opinion(team, player) = public overall + misreading`, clamped to 0 to 99, not rounded. `misreading = profile errorSd x errorScale x coachLevel x scoutQuality x normal draw`. The draw comes from stream 17, `opinion`, counters (season index x number of teams + team's place) and `idKey(player id)`. Nothing else enters it: not the offer, the week or how many times he asked (B1, B2). Fresh each season. Derived, never stored.

**Who starts is public.** Roles on a roster (starter or bench) go by public overall, because that is who plays. Only the value of each man uses the opinion. **(ruling)** So a team can think its starter is worse than his backup, and that shows up as a bargain.

Value = position weight x style multiplier x curve(opinion) x role factor, and x `starterFactor` for starters when the team is a contender: at least `minGames` finished and a win percentage of `winPct` or better, ties half.

- The fill rule uses this value for that team's own cuts, in the decision and in the real move, so the two never disagree about who goes. Free players it might sign get its opinion too. **(ruling)**
- Replacement-level men have no misreading.
- `createsNeed` stays on public overalls, with public replacement levels.
- The user's own side of the preview stays public: his number is about his team.

## What comes back

With opinions on:

- `evaluateTrade`: legality answers as before. When only the AI's judgment is left, the answer is `notAsked`, and `values.partner` is null. The preview must hold nothing an opinion could be worked out from.
- `proposeTrade`: `accepted`, `createsNeed`, or `refused { reason }`. No number of the partner's is in any of them.
- An accepted `TradeRecord` needs its four numbers (the save's schema). They are the partner's numbers **at public overalls**, not its opinions, so the save doesn't hand over the misreading either. **(ruling)** That recorded gap can be negative.
- `moves` in a preview names the men the partner would cut or sign. That is a hint of its opinion of its own bench, and stays: he'd see it the moment the trade is made.

**The reason.** For a refusal under the margin, each candidate factor is set to neutral on its own and the gap worked out again. The one whose removal helps the offer most is named, if it helps by at least `reasonMin`. Ties go in this order, then by lower player id:

| Code | Neutral means | Names |
| --- | --- | --- |
| `injury` | this hurt player of the user's is healthy; injuries on only | him |
| `opinionGive` | this player of the user's is read at his public overall | him, `lower` or `higher` |
| `opinionGet` | this player of theirs is read at his public overall | him, direction |
| `style` | this position's multiplier is 1; only a position of a player in `give` or `get` is a candidate, else the next best factor is named, or `value` **(ruling)** | the position, `less` or `more` |
| `contender` | the starter factor is 1 | the team's record |
| `noRosterSpot` | a player the user gives whom the decision roster cuts is kept at bench value | him |
| `value` | nothing stands out | nobody |

A factor that is already neutral is never a candidate (B6). Directions come from the sign, never the size.

## B7: the exploit bot

`scripts/franchise/office-bot.ts`. One franchise per seed, auto-drafted, all 32 teams. Before each open week through the deadline the bot, which can read every team's opinion, makes the accepted trade that raises its own projected-starter mean (public overalls, unrounded, all starters) the most, and repeats until none raises it or it has made 10 that week. It looks at 1 for 1 across every pair of its players and each partner's at positions where the result is legal, then 2 for 1 built from the best 1 for 1 near misses. Weeks are simmed so records are real.

Gain = mean at the deadline minus mean after the draft. Seeds 1001 to 1100 are the gate. Seeds 1 to 20 are for tuning.

**Band, set before the first run and not to be moved** (from the M6 spec): the median gain with opinions on is at most 2.0 points above off, and at most 5.0. Win percentage is reported beside it. If off alone breaks 5.0, that is a finding for Joseph.

A miss is fixed in `office.json` on the tuning seeds. The gate seeds run once per fix, and every run is reported.

## Also required

| # | Passes when |
| --- | --- |
| O1 | Nothing from `evaluateTrade`, `proposeTrade` or the worker's replies with opinions on has a partner value, gap or margin other than the logged record. |
| O2 | The reason named is always a factor whose removal raises the gap by `reasonMin` or more, checked by redoing the sum. |
| O3 | Over seeded offers, every reason code comes up at least once, and no code is more than 70% of refusals. `injury` needs injuries on. `noRosterSpot` needs depth, rotation and injuries off: with them on a man the partner would cut plays no snaps and is worth next to nothing. **(ruling, after the playtest)** |
| O4 | A contender and the same roster with a losing record give different values for the same starter. |
| B3, read strictly | Two teams with identical rosters and drafts give a different **outcome** (accepted, or not) on at least 10% of a fixed sample of close offers. A different reason for the same refusal doesn't count. **(ruling, set after the first build measured 7 to 8% and before any retuning)** "Close" is close to a yes or no: legal, and the partner's gap by the public model is within one required margin of the margin. Joseph, 2026-12-27: "Close in trade value". Measured over 24 leagues of 180 offers each (seeds 9101 to 9124, standard error in brackets): 21.1% (0.7) with M5's rosters off. As the app plays, with depth, rotation, injuries and training on, 11.4% (0.5) in week 1 and 10.7% (0.5) after six weeks with every record level. Single leagues run from 6.7% to 16.1% there, so it passes narrowly. The first definition, players within 6 overall of each other, gave 7.6% with M5 off. |

## Added after the first build, before the gate ran

- To meet B3, tune `styles` first, since they cost almost nothing against the bot. `errorScale` moves only if styles alone can't do it.
- The bot also gets a mode that signs, on the tuning seeds, for the case where a partner cuts a man it misreads and the user picks him up. B7's band is judged on the bot the M6 spec describes. The signing mode is reported beside it, and if it breaks the band that is a finding for Joseph.

## With M5's rosters on (added 2026-12-26, when PR 57 merged)

The app now creates every franchise with depth, rotation and injuries on, so A and B have to work with M5's need model (`need.ts`). The M6 spec sets the formula: position weight x curve of the team's opinion x expected snap share x the games he can play. Each line below is a **(ruling)** unless it only restates a spec.

1. **One model.** `rosterValues`, `sideValue` and the rest take the need model in M5's argument position and the eye after it. Base comes from the eye. With a model the factor is share x available, and a contender's `starterFactor` multiplies projected starters on top. Without a model, and without an eye, every value is what it was in M4, M5 and M6 before the merge, to the last digit.
2. **Margin.** Opinions, reasons and the logged public numbers use the model's `requiredMargin` when there is one.
3. **The fill rule keeps the starter and bench factors, model or not.** With snap shares a second kicker and a third quarterback are both worth 0, so cuts and signings would be settled by player id. It also keeps the spec's rule that a cut ignores injury.
4. **Hurt free players.** A man on no team keeps his injury. Step 1 of the fill rule signs healthy men only. The user may sign a hurt man, and the free agent list says how many games he misses.
5. **AI teams sign injury replacements.** Joseph, 2026-12-26: "Let AI teams sign". This replaces my first ruling, which left them out, and is the M6 spec's own rule. Details below.
6. **Injury history follows the moves log.** The save check that a player was hurt in his own team's game reads signings and cuts as well as trades.
7. **Order when a week closes:** stat lines, injuries, the fill, then the playoff field.
8. **An injury reason.** Joseph, 2026-12-26: "Add an injury reason". This replaces my first ruling, which left it at `value`. If the offer would be a yes with every hurt player the user gives healthy, the reason is `injury`, before any other factor and however small the difference. It names the one whose healing helps most, ties to the lower id. **(ruling)** Otherwise each hurt player he gives is one more candidate in the table, by the same rule as the rest. A hurt player he asks for is never named: his injury makes him cheaper. No answer changes, and refusals aren't saved.

### The exploit gate, again

The first gate (seeds 1001 to 1100) ran without M5's rosters, so it doesn't cover the game as the app makes it. The bot gets `--app`: training, depth, rotation and injuries on, as `packages/app/src/engine/franchise.ts` creates a franchise. The band doesn't move. Tuning uses seeds 1 to 20. **The gate for `--app` is seeds 2001 to 2100, run once**, because 1001 to 1100 have been seen. Its gain is measured on current public overalls of the projected starters, hurt or not, so luck with injuries isn't counted as trading.

**Added after the tuning runs and before any gate seed.** Teams value a man who is out for the season at 0, so the bot buys hurt stars for almost nothing and the public mean above counts them. On seeds 1 to 20 `--app` gained 0.273 over off and 4.167 in total, and `--app --healthy`, which never trades for a man who is out, gained 0.606 and 1.879. So the gate is **both**, each inside the same band (at most 2.0 over off, at most 5.0 in total), on seeds 2001 to 2100, once each. **(ruling)** That hurt stars are nearly free is a finding for Joseph: it does little in one season, and a lot once there is a second.

### AI teams sign injury replacements

From the M6 spec: with injuries on, "below a minimum" counts healthy players, a replacement costs a roster spot, a cut ignores injury, and "plays hurt" stays as the fallback when no legal signing exists. The lines marked **(ruling)** fill in the rest.

- Healthy means he misses none of his team's coming games, so a team that is out of the playoffs when week 18 closes replaces nobody. With injuries off, nothing changes.
- When a week closes, an AI team with fewer healthy men at a position than its minimum signs the healthy free man there it values most, and repeats until it has enough. The user's team is never touched.
- At 53 it first cuts the man it values least by starter and bench factors, injury ignored. The cut may not leave any position under its minimum of all men or of healthy men, and is never a man signed in the same fill. **(ruling)** If the position is at its maximum, the cut has to come from that position. **(ruling)** With no legal cut or nobody healthy to sign, nothing happens there and the hurt man plays.
- After a trade, the partner's real roster is filled by the same rule. The roster it decides on, with replacement-level men, still counts every man, so an offer's answer doesn't change because someone is hurt beyond what his value already says. **(ruling)**
- A man he replaced stays on the roster when he's healthy again. Nobody is cut to undo a signing. **(ruling)**
- Measured and shown to Joseph before the gate runs: signings and cuts per AI team per season, the most by one team, how often a hurt man still has to play, and how good the free men left are by the end. No limit is set in advance.

The gate on seeds 2001 to 2100 was started on 6d779cd and stopped for this change before any seed finished. No result was seen, so the seeds stand.
