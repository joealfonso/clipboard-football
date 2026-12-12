# M4: AI draft tuning (a careful human lands in the top 8, not 1st)

Status: draft for build, 2026-12-12. Branch `m4/ai-draft-tuning`, off `m2/playable` at 8e7b66d (franchise core built, M4 screens not merged). Extends docs/specs/m4-franchise-core.md (the core spec); where this spec is silent, the core spec holds.

## Goal

Joseph's call (docs/DECISIONS.md, "Settled 2026-12-12: M4 screens playtest calls and pending approvals"): tune the AI teams' draft mistakes in data so a careful human lands in the top 8 after the draft, not 1st. For the player drafting by hand on the M4 screens, and for anyone who hands the draft to auto-draft.

## Non-goals

- No hidden ratings, no rating fog on the board, no change to what the human sees. The board keeps showing exact overalls.
- No change to the game engine, data/engine, data/game, or any quick-play calibration pin.
- No change to the trade AI, the bench value finding, the digest key order, or the K and P All-tab change (the screens branch does that; it changes what a human sees, not any AI pick).
- No smarter AI strategy in code (such as value over replacement) in this spec. Listed under options, not built.
- Not tuned toward a win percentage. Win percentage is reported only (open question 2).

## The problem, with numbers

Measure: `TeamSummary.ranks.team`, the rank among 32 of the unweighted mean overall of a team's 33 projected starters (packages/sim/src/franchise/summary.ts:51 and :65). It is the recap's number.

Screens playtest sweep, seeds 2001 to 2040, user team T00, app settings (docs/M4_SCREENS_PLAYTEST.md finding 1; raw data in the session scratchpad, `strength-2001-40.txt`):

| Strategy | Mean rank | Rank 1 | Worst | Mean team average |
|---|---|---|---|---|
| Auto-draft | 1.38 | 29 of 40 | 3 | 66.26 |
| Board's top Starter row (naive) | 1.57 | | 4 | 66.08 |
| Top Starter row, no K or P before round 40 | 1.10 | | 2 | 66.61 |
| Need-first by hand | 1.05 | 38 of 40 | 2 | 66.52 |

For scale, docs/FRANCHISE_REPORT.md (seeds 1 to 100): team spread SD 1.75, mean best team 66.30, mean worst 60.21. The earlier I6 finding (docs/DECISIONS.md, "Open: M4 franchise findings for Joseph") had auto-draft at 1.40 over seeds 1001 to 1040 and 4 titles in 30 soak franchises. Every simple human strategy is at or near the top of the league in every seed.

## Root cause, from the code

1. **The AI's mistakes only point down, so reading the board exactly is the ceiling.** Each AI team's errorSd is drawn uniformly from 0 to 8 (data/franchise/draft-ai.json:23; packages/sim/src/franchise/draft-ai.ts:41-42); its fixed misreading of a player is errorSd x a normal (draft-ai.ts:78) and enters the score as `worth x error` (draft-ai.ts:113-114). The AI cannot see anything the board does not show (core spec B7), so a misreading can only move it off its exact-board choice. The team spread (SD 1.75) is made almost entirely of teams falling below the exact reader. Auto-pick reads exactly (`autoPick.errorSd` 0, draft-ai.json:32; draft-ai.ts:46-48), and so does any human. With uniform 0 to 8, about one AI team in eight has errorSd under 1, and most of those carry a style cost (point 3). This is most of the gap: auto-draft uses the same policy as the AI and still ranks 1.38.
2. **The AI drafts for a different objective than the measure.** The measure counts each of the 33 starters once and the bench not at all (summary.ts:51, :65; until M5 the bench never plays). The AI scores `v x overall + need + noise` (draft-ai.ts:112-114) with:
   - QB slotNeed `[25, 25, 4]` (draft-ai.json:11): the second QB, a backup, gets 25 points while no other starter slot gets more than 10, so a QB2 beats an open starter unless the starter is about 13 overall better. That is why every team takes a QB pair early (550 of 1,600 round-1 picks were QBs, DECISIONS "Open: M4 franchise findings"). A need-first human takes his one QB later and spends those picks on starters.
   - Depth bonuses at every position (draft-ai.json:12-19) and B13's floor of 10% depth or extra picks in rounds 1 to 33 (packages/sim/test/franchise/tolerances.ts:51) make AI teams fill starters later than a human who ignores depth.
   - positionValue under 1 for QB, TE, LB, S (draft-ai.json:5) weighs slots the measure weighs equally.
   This part is small: need-first beats auto-draft (same policy, no error) by 0.26 points of team average.
3. **Styles cost strength.** A style's value multiplies the whole overall (draft-ai.ts:99-100, :112): 1.05 at overall 65 is about 3.3 points of reach toward its positions. `bestPlayer` halves every need bonus (draft-ai.json:30), so it takes extras before starters. 10 of 13 style weight is a non-balanced style. These are the league's flavor and also a systematic deficit against an exact, need-first reader.
4. **K and P are not a cause of the human's edge.** K and P overalls run high and the board ranks by overall, so a naive human takes them early (finding 2), which costs him (1.57 against 1.10 without them). The AI already prices them with a curve and a 0.3 misreading weight (draft-ai.json:5-9, :20-21). The screens branch hiding K and P from the All tab changes the human's behavior only.
5. **Tied to the pool.** pool.json is tuned against the drafted leagues (data/franchise/pool.json:4, `tuning.draftAiSha256` at :90), so any draft-ai.json change needs a pool re-tune (`scripts/franchise/tune-pool.ts`) before A5, A6a, A10 and A11 hold.

## Options

| Option | What | For | Against |
|---|---|---|---|
| A. Smaller misjudgments | Lower `errorSdMax` | Data only | Shrinks the league spread with the deficits it comes from (B14 likely under 0.75); the exact reader stays at the ceiling, so the human stays near 1st. Flattens variance to look fair. Rejected alone. |
| B. Align the AI's objective | Lower the QB2 and depth bonuses below open-starter bonuses for the early rounds; trim style tilts | Data only; low-error AI teams reach the human's level; auto-draft improves too | Alone it adds only the few teams already near errorSd 0 (about 1 per league); B13's early-depth floor and B18's two QBs pull the other way |
| C. Sharp teams | A share of AI teams with errorSd near 0 and a balanced style, the rest as noisy as now or more | Puts several AI teams at the ceiling beside the human while noisy teams keep the spread | Needs a data-shape change: errorSd is one uniform range for all teams (draft-ai.ts:41-42; schema at packages/shared/src/franchise-schema.ts:109). Joseph's go-ahead |
| D. Positional value in AI and auto-pick | Score by value over the player the team would get at that position next time | Gives AI an edge a need-first human lacks, on public data | New code and new data; a bigger AI, beyond "tune mistakes in data". Not now |
| E. Rating fog for the human | Board shows scouted overalls | Levels information | Against Joseph's call and the core's public-board rule (B7); UI work; rejected |

## Recommendation

B first, in data only (milestone 2). If its readings miss the targets with B14 in band, C (milestone 3) with Joseph's go-ahead: an optional per-style `evaluation` range, used by one new `sharp` style (balanced values, need 1) with a low range, the other styles keeping the global range, which may widen to keep the spread. The cap of 8 stays. Crude arithmetic (not measured): with uniform 0 to 8 even a fully aligned objective leaves about one AI team per league above the human, mean rank about 2; around a third of teams near errorSd 0 gives about 4 above him, mean rank about 5. So C is likely needed; milestone 2 is still worth shipping because it is data only and measures what alignment alone buys.

## Milestones

### 1. Measure (no behavior change)

- Commit the strength sweep as `scripts/franchise/draft-strength.ts` (from the playtester's scratch script), run as `node --import ./scripts/engine/register.mjs scripts/franchise/draft-strength.ts --from <seed> --count <n> [--file <draft-ai.json>]`. For each seed it drafts T00 four ways from `createFranchise(data, { seed, userTeam: "T00", standouts: true, closeCalls: true })` (the app's settings) and prints each rank and team average, then per strategy: mean rank, median, worst, share at rank 1, share in the top 8, mean team average, and the AI teams' mean.
  - `auto`: auto-draft on from the start.
  - `need` (H1, the careful human): at each user pick, the position with the most open starting slots (`min - count`, ties in POSITIONS order), the highest legal overall there; with none open, the top legal row whose use is starter, else depth, else the top legal row.
  - `allTab` (H2, the screens' All tab): the top legal non-K, non-P row with use starter, else depth, else the top legal row; K and P only from round 40 or when nothing else is legal.
  - `naive`: the top legal row with use starter, else depth, else the top legal row.
- Add the `need` and `auto` readings to `tune-draft-ai.ts` output beside B16 so tuning sees them.
- Record the baseline (current draft-ai.json) on seeds 1 to 200 and 2001 to 2040, and the B14 reading on seeds 1 to 200, in docs/DECISIONS.md.

Criteria:
- M1-1: on seeds 2001 to 2040 with the current data the script reproduces the playtest table's mean ranks (1.38, 1.57, 1.05; `allTab` near 1.10, since the scratch script's no-K/P rule is the same). Mismatch fails.
- M1-2: the script is deterministic: two runs print identical output.
- M1-3: no file under data/ changes; `pnpm test` unchanged.

### 2. Align the AI's objective (data only)

Changes only data/franchise/draft-ai.json, then data/franchise/pool.json by `tune-pool.ts --write`:
- `slotNeed.QB[1]` (now 25) lowered so a second QB no longer beats an open starter in the early rounds, while B18 still gives every team two QBs.
- Other depth-slot values in `slotNeed` (index at or past the position's `min`) as tuning needs.
- Style `value` tilts (now up to 1.05) and `bestPlayer.need` (0.5) as tuning needs; styles stay, with the same names.
- `evaluation.errorSdMin` and `errorSdMax` (now 0 and 8) as tuning needs, within the cap.
- `autoPick` unchanged (open question 1).
- `positionValue`, `valueCurve`, `slotNeed.K` and `slotNeed.P` unchanged unless B17 fails.
- The file's `note` records the date, the tuning command and seeds, and what moved.

Tuned by hand on tuning seeds 100001 to 100800 only (`tune-draft-ai.ts`, `draft-strength.ts --from 100001`). Never on seeds 1 to 200 or 2001 to 2040.

### 3. Sharp teams (only if milestone 2 misses; needs Joseph's go-ahead)

- Data shape: each style may carry an optional `evaluation: { errorSdMin, errorSdMax }` (same cap of 8, min not above max). A style without it uses the global `evaluation`. `DraftStyle` (packages/shared/src/franchise.ts:98) and the style schema (franchise-schema.ts:110) gain the field; `schemaVersion` stays 1 because old files still parse (to confirm with Joseph).
- Code: `draftProfile` (draft-ai.ts:31-43) reads the drawn style's range when it has one. It draws the same two numbers from the same stream in the same order, so a file with no style ranges gives identical profiles.
- Data: a new style (proposed name `sharp`, no value tilts, need 1) with a low range and a weight set by tuning; the other styles keep or widen the global range to hold B14.
- Then re-tune pool.json.

### Acceptance criteria for milestones 2 and 3 (the gate)

Measured on seeds 1 to 200 (B16's seeds) unless stated. Tolerances go in tolerances.ts before the first run on these seeds.

| # | Criterion | Fails if |
|---|---|---|
| T1 | `need` (H1): mean rank 3.0 to 8.0; rank 1 in at most 25% of seeds; top 8 in at least 70% | Outside any bound |
| T2 | `auto`: mean rank 3.0 to 12.0, and not lower (better) than H1's mean rank | Outside, or auto beats careful hand drafting |
| T3 | Reported, not gated: `allTab` and `naive` readings, and all four on seeds 2001 to 2040 beside the playtest's numbers | Missing |
| T4 | Variance kept: B14's ratio in 0.75 to 1.25, and the drafted SD across teams at least 95% of the milestone 1 baseline on the same seeds; the mean best-minus-worst team gap is reported | Spread under band or shrunk more than 5% |
| T5 | B13, B17 and B18 pass at their current bounds; B15 passes (milestone 3 adds fixtures: a style range over 8, a style min above its max) | Any failure; a bound moved |
| T6 | After the pool re-tune, A5, A6a, A10 and A11 pass at current tolerances; pool.json's `tuning.draftAiSha256` matches the new draft-ai.json | Any failure or a stale hash |
| T7 | Game calibration untouched (core I3): no file under data/engine or data/game changes; `pnpm test`, `pnpm test:heavy`, lint and typecheck pass with no quick-play pin or tolerance edited | Any |
| T8 | Determinism and saves: B5 and B15 pass; same seed gives the same draft twice; the save format is unchanged; a save from before the change loads (H4) | Any |
| T9 | Soak: 100 of 100 franchises reach a champion with 0 invariant violations; docs/FRANCHISE_REPORT.md regenerated by the soak command, not by hand | Any |
| T10 | Reported: the user seat's win percentage in the soak (auto-draft), and round-1 picks ranked outside the top 200 of the board at their pick (the I6 outlier finding) | Missing |
| T11 | Docs: draft-ai.json note, docs/MODEL.md Franchise section (designed), a docs/DECISIONS.md entry with before and after readings | Missing |

The playtester measures T1 to T4 and T10 with `draft-strength.ts` and `tune-draft-ai.ts` on the stated seeds, runs the soak (`node --import ./scripts/engine/register.mjs scripts/franchise/soak.ts --report docs/FRANCHISE_REPORT.md`), and `pnpm test:heavy` for T5 to T9. Sample: 200 seeds per strategy (the SD of a rank is a few places, so the mean's standard error is about 0.2 to 0.3).

## Edge cases that are reachable

- The user's round-1 slot: rank is reported by slot quartile (1 to 8, 9 to 16, 17 to 24, 25 to 32), so a band is not met by early slots alone.
- A human switches to auto-draft mid-draft: covered by T2's two ends; not separately gated.
- A mid-draft save from before this change resumes with the new AI profiles (profiles are derived, never stored; save.ts:1-4). Allowed by H4; noted in DECISIONS.
- Standouts and close calls on or off: the sweep confirms the ranks are the same either way (the draft should not read them); if they differ, report both.

## What must not change

Determinism (one seeded stream per purpose; profiles from the seed), the save format, B7 (the AI reads only the public board and its profile), the core spec's draft contracts (B1 to B18 bounds, legality, auto-pick rule B6, preview B12), the engine and quick-play calibration, the K and P curve's intent (B17), and every test bar. Balance lives in data; the only code change allowed is milestone 3's range lookup.

## Dependencies and sequencing

Milestone 1, then 2 (tune draft-ai.json, then pool.json, then the gate). Milestone 3 only after a miss and Joseph's go-ahead, then the gate again. The franchise season digests in test/fixtures/franchise-season-digests.json change with any draft change and must be re-recorded from the new data. Merges with the screens branch with no shared file except docs.

## Locked and likely to change

Locked: the measure (`ranks.team`), the seed sets, the strategy definitions, T1's band (Joseph's "top 8, not 1st"). Likely to change: every number in draft-ai.json, the style weights, whether milestone 3 is needed.

## Open questions

1. Open: should auto-draft stay an exact reader (`autoPick.errorSd` 0, core open question 13)? Default: yes; T2 requires it to land no better than careful hand drafting. The other choice is a small `autoPick.errorSd`, data only, which would sometimes take a visibly lower-rated player.
2. Open: rank by team average weighs a QB as 1 of 33 starters, while games likely weigh him more; need-first takes its QB late. Should the gate also hold H1's season win percentage? Default: reported only, if the engineer can run it (100 franchises of H1, seeds 1 to 100); Joseph decides after.
3. Open: re-recording the franchise season digests fixture (T9) needs Joseph's OK, as past reference re-records did.
4. Open: milestone 3's schema change (per-style `evaluation`) needs Joseph's go-ahead, and whether it keeps `schemaVersion` 1.
5. Open: B13's floor of 10% early depth picks is itself a cost the human does not pay. If T1 and B13 cannot both pass, the choice goes to Joseph; no bound moves without him.
