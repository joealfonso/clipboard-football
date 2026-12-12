# M4: AI draft tuning (a careful human lands in the top 8, not 1st)

Status: revision 2, 2026-12-12, after milestone 2's results; milestone 3 done 2026-12-12 and its gate (T1 to T12) passes. Branch `m4/ai-draft-tuning`, off `m2/playable` at 8e7b66d. Milestone 1 is committed (51c0374), milestone 2's data (8286983) and milestone 3 after it. Readings and runs: docs/DECISIONS.md, "AI draft tuning, milestone 3: sharp teams". This spec extends docs/specs/m4-franchise-core.md (the core spec). Where this spec says nothing, the core spec holds.

## Goal

Joseph's call (docs/DECISIONS.md, "Settled 2026-12-12: M4 screens playtest calls and pending approvals"): tune the AI teams' draft mistakes in data so that a careful human lands in the top 8 after the draft, not 1st. This is for the player who drafts by hand on the M4 screens, and for anyone who hands the draft to auto-draft.

## Non-goals

- No change to the game engine, data/engine, data/game, or any quick-play calibration pin.
- No change to the trade AI, the digest key order, or the K and P All-tab change.
- No smarter AI strategy in code, such as value over replacement. It is listed as an option, not built.

## The problem, with numbers

The measure is `TeamSummary.ranks.team`: the rank among 32 of the unweighted mean overall of a team's 33 projected starters (packages/sim/src/franchise/summary.ts:51, :65). The bench is not counted, and until M5 it never plays.

Readings from `draft-strength.ts` on seeds 1 to 200 (docs/DECISIONS.md, "AI draft tuning, milestone 1" and "milestone 2"):

| Strategy | Baseline: mean rank, rank 1 | Milestone 2: mean rank, rank 1 |
|---|---|---|
| need (H1, the careful human) | 1.06, 94.0% | 1.26, 77.5% |
| auto | 1.38, 73.5% | 1.56 |
| allTab (H2) | 1.07 | 1.26 |
| naive | 1.56 | 2.33 |

Under the baseline, the spread across teams was SD 1.744 (B14 ratio 0.961), with a best-minus-worst gap of 6.09.

Milestone 2 changed the second QB slot from 25 to 20 and halved the style tilts, then re-tuned pool.json. T4 passes (SD 1.753). T1 and T2 fail. On report seeds 500001 to 500800, one team ends with a single QB, which breaks B18. The B5 test "a different user pick changes later picks" (packages/sim/test/franchise/b-draft.test.ts:327, seed 22) fails.

## Root cause, revised

1. **The main cause is the objective, not the noise.** On the milestone 2 data, AI teams with errorSd under 1 still average 0.66 below the careful human and beat him 3.5% of the time. On the baseline those figures were 0.91 and 0.6%. Auto-draft is the same policy read exactly, and it averages 0.14 below him (0.3 on the baseline). Each further point of errorSd costs about 0.8. A smaller error range lowers the human's own average about as much as the league's. So it shrinks the spread without moving his rank: errorSdMax 6, 4 and 2 gave need-first ranks of 1.48, 1.65 and 1.52, at SDs of 1.44, 1.11 and 0.73.
2. **The AI's score is not the measure.**
   - The score is `v x overall + need + noise` (draft-ai.ts:112-114).
   - slotNeed gives a different bonus to each starter slot (data/franchise/draft-ai.json slotNeed). For example, OL runs 10, 10, 9, 9, 8, 7 and WR runs 9, 9, 8, 7. It also gives bonuses to depth slots, and the QB2 bonus is 20 to 25.
   - positionValue is under 1 for QB, TE, LB and S.
   - The measure weighs all 33 starter slots equally and depth at zero. A need-first human fills the starter slots in the order of how many are open, which is close to optimal for the measure. Milestone 2 was not allowed to change the starter-slot bonuses.
   - In a probe, setting every starter slot to 10 moved the human most (need-first 1.54). It also broke B13 (7.3% early depth) and B18 (121 teams short).
3. **Two core bounds require an AI cost that the human doesn't pay.**
   - B13 requires at least 10% depth or extra picks in rounds 1 to 33 (tolerances.ts:51).
   - B18 requires every team to hold two QBs.
   - Under the measure, both are dead weight. They are the binding bounds: lower depth bonuses fall under B13's floor, and a lower QB2 bonus leaves teams with one QB. bestPlayer need 1 fails B17.
4. **Styles cost strength.** Every style sat 3.3 to 3.8 below the human on the baseline. Halving the tilts moved need-first only from 1.05 to about 1.15 on tuning seeds.
5. **The ceiling argument still holds.** The AI reads only the public board (B7), so no AI can beat a human who reads it exactly and drafts for the measure, unless that AI also drafts for the measure with near-zero error.

**Is "top 8" reachable without making AI teams draft like the measure? No.** For the human to sit about 5th on average, roughly 4 to 8 AI teams per league must draft at least as well as he does for the measure. That means near-zero error and starter-first bonuses that match his need order. Then each one beats him about half the time. Any path that keeps every AI team's objective as it is leaves him 1st most of the time, unless the measure or the information changes (options c and d).

## Options, re-ranked

| Rank | Option | What changes | For | Against | Joseph |
|---|---|---|---|---|---|
| 1 | **(b+) Sharp teams with their own objective** | Styles may carry an optional `evaluation` range and an optional `slotNeed` override. A new `sharp` style has errorSd near 0, no tilts, need 1, and starter-first slotNeed: every starter slot equal and above every depth slot, with QB2 after the starters. The other styles keep the global numbers. | Only about a quarter of teams draft like the measure, so the others keep their flavor and carry B13 and B18. The spread is kept or widened by the noisy teams. Auto-draft lands mid-top. | A file-format change plus one small code lookup. Sharp teams are visibly "good GMs". B13 is league-wide, so it may dip. | Format change; possibly B13 |
| 2 | (a) Data only, global starter and depth bonuses | Every team's slotNeed is realigned. | No format change. | The probe broke B13 (7.3%) and B18 (121 short). It drags every style toward one objective (less flavor). Without sharp teams there are still few near-zero-error teams, so the human only moves to about 1.5. | B13 and B18 would have to give |
| 3 | (d) Change what the rank measures | Weigh positions by value (for example, a QB counts more), or gate on H1's season win percentage | It may be the truer target: games likely weigh a QB more, and need-first takes its QB late | It moves the yardstick until the result looks fair. It changes the recap number the screens show. Win percentage is noisy and expensive (100 franchises). | Yes, the measure is his |
| 4 | (c) Rating fog on what the human sees | The board shows scouted overalls with an error | It levels information, so noisy AI can beat a fogged human | It goes against "tune the AI's mistakes" and the public-board rule (B7). It needs screens work, and a human can't check his picks. | Yes, reverses a settled call |

Rejected: a smaller error range on its own (point 1 above).

## Recommendation

**(b+), with (d)'s win percentage reported only.**

- Ship milestone 2's data as the base. Its halved tilts and QB2 20 hold T4, and B18 gets fixed in milestone 3.
- Add the two optional style fields and a `sharp` style tuned so that its teams' mean team average sits within 0.3 of H1.
- Tune its weight until T1 and T2 hold. By arithmetic (not measured), about 8 sharp teams per league, each beating the human about half the time, put him near 5th.

If B13's league-wide 10% can't hold with sharp teams drafting starters first, the fallback is to count B13 over non-sharp teams only. That is a bound change, and it needs Joseph's approval. If (b+) still misses T1 on tuning seeds, stop and report. Don't widen the bands.

## Milestones

### 1. Measure: done (51c0374)

`scripts/franchise/draft-strength.ts`, readings in `tune-draft-ai.ts`, and the T1, T2 and T4 constants in tolerances.ts:113-120. Baseline recorded.

### 2. Align in data: done, misses on its own

Its data (QB2 20, halved tilts, re-tuned pool.json) is the base for milestone 3. Commit it only together with milestone 3, or with Joseph's OK as an interim step: it fails T1, T2, B18 (report seeds) and the B5 fixture.

### 3. Sharp teams: done, passes its gate

Joseph's go-ahead for the format change: docs/DECISIONS.md, "Settled 2026-12-12: AI draft tuning path after milestone 2". Shipped as `sharp` (weight 4, errorSd 0 to 1.5, starter slots 10, depth 3, 2, 1, QB 10, 8, 2), the global depth values past min times 1.25. Need-first mean rank 3.89 on seeds 1 to 200. B13 held league-wide (11.66%), so its non-sharp fallback was not used. The B5 fixture did not need to move: seed 22 passes on the milestone 3 data.

- **Shape.** `DraftStyle` (packages/shared/src/franchise.ts:98) and the style schema (packages/shared/src/franchise-schema.ts:110) gain two optional fields:
  - `evaluation: { errorSdMin, errorSdMax }`, with the same cap of 8 and min not above max.
  - `slotNeed`: per position, the same rules as the global list (length equals the target, never rising, `min(0)`). A style may list only some positions; unlisted positions use the global list.
  - Absent fields fall back to the global ones. `schemaVersion` stays 1 if Joseph agrees, since old files still parse.
- **Code.**
  - `draftProfile` (draft-ai.ts:31-43) uses the drawn style's range when it has one. It draws the same two numbers from the same stream in the same order.
  - `scoreBoard` (draft-ai.ts:98) reads the style's slotNeed for a listed position.
  - `parseFranchiseData` holds each style list's length to the target, as it does for the global list.
  - A file with no style overrides gives identical picks.
- **Data.** A `sharp` style with no value tilts, need 1, an evaluation range near 0, and starter-first slotNeed. Its weight, range and values are set by tuning. QB2 and the other bonuses are retuned until B18 holds on report seeds. Then re-tune pool.json.
- **Tests.**
  - B15 gains fixtures: a style range over 8, a style min above its max, and a style slotNeed that rises or has the wrong length.
  - A file with no style overrides scores like today's file, checked on fixed seeds.
  - The B5 property stays as written. Its fixture moves to a seed and pick pair where both picks are players the next AI teams want, so the property is reachable. This is a test edit, and it needs Joseph's OK (point 3 under "For Joseph").

Tuned on seeds 100001 to 100800 only.

## Acceptance criteria (the gate for milestone 3)

These are measured on seeds 1 to 200 unless stated. The bands are the existing tolerances.ts constants, unchanged.

| # | Criterion | Fails if |
|---|---|---|
| T1 | need (H1): mean rank 3.0 to 8.0; rank 1 in at most 25% of seeds; top 8 in at least 70% | Outside any bound |
| T2 | auto: mean rank 3.0 to 12.0, and no better than H1's mean rank | Outside, or auto beats careful hand drafting |
| T3 | Reported: allTab and naive, and all four on seeds 2001 to 2040; need by slot quartile | Missing |
| T4 | B14 ratio 0.75 to 1.25; SD across teams at least 95% of 1.744; best-minus-worst gap reported | Under band or shrunk |
| T5 | B13, B17 and B18 pass at current bounds, B18 on seeds 1 to 200 and on report seeds 500001 to 500800 (0 teams under 2 QBs) | Any failure, unless Joseph rules on B13 |
| T6 | Reported: the sharp teams' mean team average minus H1's, and how often a sharp team outranks H1 (target about half) | Missing |
| T7 | After the pool re-tune, A5, A6a, A10 and A11 pass; `tuning.draftAiSha256` matches | Any |
| T8 | Game calibration untouched (core I3): no data/engine or data/game change; `pnpm test`, `pnpm test:heavy`, lint and typecheck pass with no quick-play pin or tolerance edited | Any |
| T9 | Determinism and saves: B5 (with its moved fixture, if approved) and B15 pass; same seed, same draft; save format unchanged; old saves load (H4); a mid-draft save from before resumes with the new profiles | Any |
| T10 | Soak: 100 of 100 franchises reach a champion with 0 violations; docs/FRANCHISE_REPORT.md regenerated by the soak command; the user seat's win percentage reported | Any |
| T11 | Reported: H1's regular-season win percentage over 100 franchises (seeds 1 to 100) beside auto's; round-1 picks outside the board's top 200 at their pick | Missing |
| T12 | Docs: draft-ai.json note, docs/MODEL.md Franchise section (designed), a DECISIONS entry with before and after readings | Missing |

The playtester measures these with:

- `draft-strength.ts --from 1 --count 200` and `--from 2001 --count 40`
- `tune-draft-ai.ts --first 1 --leagues 200` and `--first 500001 --leagues 800`
- the soak
- `pnpm test:heavy`

## Edge cases that are reachable

- The user's slot: need-first's rank by quartile ran 1.17 to 1.42 under milestone 2. It is reported, not gated.
- A league that draws no sharp team: this is allowed and is part of the variance. Report how often it happens.
- A human who switches to auto-draft mid-draft lands between H1 and auto. Not gated.

## What must not change

- Determinism and the save format.
- B7: the AI reads only the public board and its profile.
- B1 to B18 bounds, except as Joseph rules on B13.
- The engine and quick-play calibration.
- The K and P intent (B17).
- Balance lives in data. The only code is milestone 3's two lookups.

## For Joseph (go-ahead needed)

1. The file-format change: two optional style fields, with `schemaVersion` staying at 1.
2. Whether B13's 10% early-depth floor may be counted over non-sharp teams only, if league-wide it can't hold.
3. Moving the B5 fixture "a different user pick changes later picks" off seed 22 to a reachable seed. The property is unchanged.
4. Re-recording test/fixtures/franchise-season-digests.json (already re-recorded on milestone 2).
5. Committing milestone 2's data now as an interim step, or only together with milestone 3.

## Open questions

1. Settled (Joseph, 2026-12-12): rank by team average is the gate; win percentage is reported (T11). Was: is "top 8" about rank by team average, or about winning? Need-first takes its QB late, and games likely weigh a QB more. Default: rank stays the gate, and H1's win percentage is reported (T11). Joseph decides after seeing it.
2. Settled (Joseph, 2026-12-12): yes. Was: is it acceptable that about a quarter of AI teams draft like a careful human ("sharp GMs"), visible as near-perfect drafters? It is the only path found to "top 8" that keeps the board exact.
3. Settled (Joseph, 2026-12-12): yes, exact. Was: should auto-draft stay an exact reader (`autoPick.errorSd` 0)? Default: yes. T2 keeps it at or below hand drafting.
4. Settled (Joseph, 2026-12-12): mean rank 2 to 4 is the acceptable fallback; not needed, (b+) passes T1. Was: if (b+) misses T1, which comes next: (d) a value-weighted measure, (c) fog, or accepting a band like mean rank 2 to 4?
