# M4: the quarterback in the AI draft and in the draft gate

Status: milestones 1 and 2 built and gated, 2026-12-13 (docs/DECISIONS.md, The QB in the AI draft, milestones 1 and 2); milestone 3 (the relabel) dropped by Joseph on 2026-12-15, with option (b) (docs/DECISIONS.md, Settled 2026-12-15: no relabel, no value-weighted measure). Draft 1, 2026-12-12; Joseph took every recommended answer. Branch `m4/ai-draft-qb`, off e7d995d (the head of PR #9, `m4/ai-draft-tuning`). This spec follows docs/specs/m4-ai-draft-tuning.md (the tuning spec). Where this spec says nothing, the tuning spec and docs/specs/m4-franchise-core.md hold.

## Goal

Joseph's call (2026-12-12): merge PR #9 and fix the quarterback problem the playtest found as its own piece of work. The goal is that the draft gate stops rewarding a careful human for ignoring the QB, and the sharp AI teams stop starting the league's worst QBs, while a careful human still lands in the top 8 and not 1st. It is for the player who drafts by hand on the M4 screens and reads the recap.

## Non-goals

- No change to the game engine, data/engine, data/game, or any quick-play calibration pin.
- No change to the trade AI, the auto-pick rule (it stays an exact reader of the board), or the rule that the AI reads only the public board (B7).
- No new AI strategy in code, such as value over replacement.
- No new screen or new number on a screen. A label change is in scope only if Joseph picks option (e).

## The problem, with numbers

All readings are from the PR #9 playtest (scratchpad pt9/PLAYTEST_REPORT.md; raw rows in main.jsonl), seeds 1 to 100, regular season, user games simmed, no trades. Numbers marked "from main.jsonl" were computed from those rows for this spec.

1. **The gate rewards ignoring the QB.** The gate's careful human, H1 (`need` in scripts/franchise/draft-strength.ts), fills the position with the most open starter slots. QB comes first in tie order, so it waits until every other position is down to one open slot, and takes its QB in round 23 every time. Its QB1 averages 60.6, 21st in the league. A QB-aware careful human (`needQB1`: the best legal QB at its first pick, then need) takes its QB in round 1 (71.8, 4.7th).

| Strategy | Mean rank | Rank 1 | Top 8 | QB1 overall, round | Win% | Place by record | Best record |
|---|---|---|---|---|---|---|---|
| need (H1, the gate) | 3.95 | 3% | 100% | 60.6, r23 | 0.533 | 14.2 | 8% |
| needQB1 | 5.29 | 0% | 98% | 71.8, r1 | 0.591 | 10.7 | 10% |
| auto | 7.65 | 0% | 65% | 71.3, r1 | 0.589 | 10.9 | 14% |
| allTab (H2) | 5.11 | 3% | 98% | 60.9, r21 | 0.519 | 15.4 | 5% |

   Paired over seeds 1 to 100: needQB1 minus need +0.058 win% (t +3.4); need minus auto -0.056 (t -3.4). So T1 passes on the drafter who wins least of the careful ones.

2. **Rank by team average barely tracks winning in the top half.** League-wide (25,600 team-seasons), win% by team-average rank: 1-4 0.542, 5-8 0.541, 9-16 0.537, 17-24 0.487, 25-32 0.432. Team average alone explains 10% of win% variance (r 0.32), 16.3% with QB1 overall added; luck caps what can be explained at about 23%. Before PR #9: 17.7% and 24.4%. Team average and QB1 now correlate -0.21 across teams (was +0.28).

3. **The sharp teams start the worst QBs.** About 7.1 sharp teams a league. They hold 6.1 to 6.4 of the top 8 by rank under every strategy, with team average 65.58 against 62.0 to 62.5 for other styles. Their QB1 averages 58.3, the worst of any style (others 66 to 68; non-sharp AI teams together 66.6, from main.jsonl). They win 0.520 (0.522 against 0.489 for non-sharp AI teams in the auto runs, from main.jsonl). Why: the measure counts the QB as 1 of 33 starters, and the sharp style's QB1 bonus is 10 like every starter slot while QB positionValue is 0.92, so a QB scores below a non-QB of the same overall (data/franchise/draft-ai.json). Games weigh him far more: a rough, correlational estimate puts one QB overall point at about 0.006 win% and one starter-slot point at about 0.0008, so about 7x an average starter. That estimate is confounded (point 2's -0.21) and is not a fitted weight.

4. **Round-1 QB reaches.** In auto runs, 10.0 round-1 QBs a draft, 40 of 100 first overall picks are QBs. 92 round-1 QBs (0.9 a draft) were 5 or more overall below the best QB available, all by non-sharp teams with errorSd 4 to 8. Example: seed 94, pick 1, a groundGame team takes a 65 QB with an 80 QB available. The QB pool is thin at the top (seed 1: best QBs 76, 73, 73, 72, 72; best WR 85), so "outside the board's top 200" overstates reaches; this spec measures a reach as "below the best QB available".

## Where the recap number comes from

`TeamSummary.ranks.team`, from `leagueSummaries` (packages/sim/src/franchise/summary.ts): the rank among 32 of the unweighted one-decimal mean overall of the 33 projected starters. It is read by:

- the draft recap and the season roster screen, "Team average, 9th of 32" (packages/app/src/ui/app.ts, the `recap-avg` lines near 6086 and 6117, via `rankOf` in packages/app/src/ui/draftRoom.ts);
- the draft tracker and Compare teams (packages/app/src/ui/draftDom.ts, `tracker` and the compare row);
- the FR18 rank-exposure log (app.ts `logRankView`);
- the CLI season report (scripts/franchise/season.ts), the trade preview's summaries (packages/sim/src/franchise/trade.ts) and draft-strength.ts.

docs/specs/m4-franchise-screens.md fixes the label: "average of your projected starters". Summaries are computed from state for each view (packages/sim/src/franchise/draft.ts builds them for the draft view); no save field holds them. The build confirms that before any change to the measure.

## Options

Each is a decision. They combine.

| | Option | What changes | For | Against | Needs Joseph |
|---|---|---|---|---|---|
| a | **Sharp teams value the QB** | Data only: the sharp style's own QB `slotNeed` (QB1 above the other starter slots) and, if needed, a sharp `value` tilt for QB. Then re-tune pool.json. | Fixes finding 3 at its cause. No code, no format change: both fields exist since milestone 3. Sharp teams become good GMs by winning, not only by the number. | Sharp teams spend early picks on a thin QB class, so their team average falls. A QB-blind H1 then ranks higher, and T1's 3.0 floor is at risk (the playtester's warning). Re-tune of draft-ai.json and pool.json; digests re-recorded. | No, beyond the data change and digests |
| b | **A value-weighted measure** (the tuning spec's option d) | The team number weights the QB more, for example the QB counts as k starter slots. | The recap number would track winning better (finding 1). | It moves the yardstick Joseph settled ("rank by projected-starter team average, as the screens show it"). It changes the number on every screen listed above. The weight has no good source: designed (Joseph picks k) is arbitrary; fitted on simulated seasons (regress win% on position starter averages) ties the measure to the engine and must be re-fitted whenever the engine or data move, and MODEL.md would mark it fitted on simulated games, not nflverse. The 7x above is correlational and not usable as is. The sharp style would also need re-tuning to draft for the new measure, so (b) implies (a) and (c). | Yes: the measure is his, and the screens change |
| c | **Re-gate on a QB-aware careful human, and add win%** | T1 and T2 read `needQB1` instead of `need`. H1 and allTab become reported. Win% readings join the gate (W1 to W3 below). | The gate stops rewarding a QB-blind drafter. Cheap: scripts and tolerances only. needQB1 already sits inside T1's bands today (5.29, 0%, 98%). | On its own it changes nothing in the game: it passes today with no data change, so it only moves the yardstick, and the sharp teams still start the worst QBs. Win% is noisy and costs about 6.7 s per franchise season on the playtester's machine (tSeason in main.jsonl). | Yes: a gate definition change |
| d | **Narrow misreading for QBs only** | A per-position scale on the evaluation error, for example QB 0.5. | Cuts the 0.9 visible reaches a draft. | New draft-ai.json field: a format change plus a code lookup. Reaches are also plausible flavor (real teams reach on QBs). It does not touch findings 1 to 3. | Yes: format change |
| e | **Relabel the recap number** | Copy only: "Team average" becomes "Starter average" (or similar) on the recap, tracker, Compare and roster screens. Designer's call on wording. | Honest about what the number is (finding 1) without moving it. Cheap. | Does not make the number track winning. Touches settled screen copy and any copy tests. | Yes: settled screen copy |

## Recommendation

**(a) + (c), with (e) as a small follow-on if Joseph wants it. Not (b) or (d) now.**

- (a) fixes the cause the playtest found: sharp teams draft for a measure that undervalues the QB. It is data only, inside the format Joseph already approved.
- (c) makes the gate test the careful human a player would actually be, and adds the win% reading Joseph asked to see. It also absorbs the main risk of (a): with the QB-blind H1 no longer the gate, a better-ranking H1 is reported, not a failure.
- (e) is cheap honesty about the number. It is the designer's call, and it can ship apart.
- (b) is the truer fix for finding 1, but its weight has no defensible source today and it reopens a settled call. Keep it as the next step if the W readings show the recap number still misleads after (a).
- (d): report the reach rate; decide on it after (a), since (a) does not change non-sharp teams.

Where it is weak:

- The recap number still ignores QB weight. After (a) the sharp teams may rank lower and win more, so rank could track winning even less than now. (e) only labels this; (b) is the fix.
- needQB1 is one QB-aware human. A player who takes his QB in round 2 or 3 is not gated (needQB2 is reported).
- If sharp teams take the top QBs, needQB1's round-1 QB gets worse and its team average may rise relative to the sharp teams. needQB1 could then fall under T1's 3.0 floor. The fallback is to retune the sharp weight or range, not to widen the band.
- Win% bands can only be loose: luck caps explained variance at about 23%.

## Milestones

### 1. Measure (scripts only, no data change)

- draft-strength.ts gains `needQB1` (defined as in the playtest's run.ts: at the user's first pick, if he holds no QB, the best legal QB; otherwise and after, H1's rule) and `needQB2` (the same at his second pick), and prints per style: mean QB1 overall, and round-1 QB reaches.
- A reach: an AI round-1 pick of a QB whose overall is 5 or more below the best legal QB on the board at that pick. Reported per draft and by style.
- A kept script (not scratch) drafts T00 by a named strategy, plays the regular season with user games simmed and no trades, and prints win%, its SE, place by record, and the share of seasons with the best record (ties counted), for T00 and per AI style. Same seeds and data give the same output; it reads no clock.
- Record the PR #9 baseline on seeds 1 to 200 for every reading below.

Shippable alone: it changes no game behavior.

### 2. Sharp teams value the QB (data)

- Tune the sharp style's own QB `slotNeed` and, only if that is not enough, a sharp QB `value` tilt. The engineer picks the knobs. The non-sharp styles and the global lists stay as they are, unless B13 or B18 force a change, which is reported.
- Tune on franchise seeds 100001 to 100600 only (ranks) and 100001 to 100200 (win%). Never on 1 to 200 or 500001 to 500800.
- Re-tune pool.json with tune-pool.ts; `draftAiSha256` matches.
- Update the gate per (c) once Joseph approves: T1 and T2 read needQB1.

### 3. Relabel (only if Joseph picks e)

- Designer gives the wording; engineer changes the copy on the screens listed under "Where the recap number comes from". The number and its rank rule do not change.

## Acceptance criteria

Milestone 2's gate. Ranks on seeds 1 to 200 (`draft-strength.ts --from 1 --count 200`); report seeds 500001 to 500800 (`tune-draft-ai.ts --first 500001 --leagues 800`); win% on seeds 1 to 200.

Sample size for win%: per-seed SD of a team's win% is about 0.13 and of a paired difference between two strategies about 0.17 (from main.jsonl). So the SE of one strategy's win% is about 0.013 at 100 seeds and 0.009 at 200; of a paired difference, about 0.017 at 100 and 0.012 at 200. 200 seeds tell apart a paired difference of about 0.025 at 2 SE. At about 6.7 s per franchise season, three strategies on 200 seeds take about 67 minutes on one thread (measured on the playtester's machine; with three jobs about a third). The win readings are script readings for the playtester, not vitest tests.

Bands marked "proposed" are designed for this spec from the baseline readings; Joseph confirms them (open question 3).

| # | Criterion | Fails if |
|---|---|---|
| Q1 | needQB1: mean rank 3.0 to 8.0, rank 1 in at most 25% of seeds, top 8 in at least 70% (T1's bands, unchanged; only the drafter changes) | Outside any bound |
| Q2 | auto: mean rank 3.0 to 12.0, and no better than needQB1's mean rank (T2's bands) | Outside, or auto beats needQB1 |
| Q3 | Reported: need (H1), needQB2, allTab, naive mean rank, rank 1, top 8, QB1 overall and QB round; need by slot quartile | Missing |
| Q4 | Sharp teams' mean QB1 overall (auto runs, seeds 1 to 200) at least the non-sharp AI teams' mean minus 1.0 (proposed; baseline 58.3 against about 66.6) | Under |
| W1 | needQB1's share of seasons with the league's best record (ties counted) at most 25% (proposed, T1's rank-1 cap read by record; baseline 10%) | Over |
| W2 | needQB1's win% not below auto's by more than 2 paired SE (proposed: careful drafting is not worse than auto-draft; baseline +0.001) | Below |
| W3 | Reported with SE: win% and place by record for needQB1, need, auto; win% of sharp and non-sharp AI teams; the share of win% variance explained by team average, and by team average plus QB1 | Missing |
| R1 | Reported: round-1 QB reaches (5 or more below the best QB available) per draft, by style; baseline 0.92 a draft in auto runs. No gate unless Joseph picks (d) | Missing |
| G1 | T4 (B14 ratio 0.75 to 1.25, SD at least 95% of 1.744), T5 (B13, B17, B18 on seeds 1 to 200 and 500001 to 500800, 0 teams under 2 QBs), T6 (sharp teams a league, minus needQB1, share above needQB1, reported) | Any failure |
| G2 | T7: after the pool re-tune, A5, A6a, A10, A11 pass; `draftAiSha256` matches | Any |
| G3 | T8: no data/engine or data/game change; `pnpm test`, `pnpm test:heavy`, lint and typecheck pass, no quick-play pin or tolerance edited except the T1 and T2 drafter change Joseph approves | Any |
| G4 | Determinism and saves: same seed, same draft and season; B5 and B15 pass; save format unchanged; old saves load; a mid-draft save from PR #9 resumes with the new profiles | Any |
| G5 | B7: the AI's input is unchanged (DraftAiInput and its profile only) | Any new input |
| G6 | test/fixtures/franchise-season-digests.json re-recorded only because draft-ai.json or pool.json changed, with `soak.ts --count 3 --digests`, and only if they differ | Re-recorded for any other reason |
| G7 | No test weakened or deleted. The only test edits are ones Joseph approves, listed in the DECISIONS entry | Any other edit |
| G8 | Soak: 100 of 100 franchises reach a champion, 0 violations; docs/FRANCHISE_REPORT.md regenerated, not edited | Any |
| G9 | Docs: draft-ai.json note, docs/MODEL.md draft AI section (designed), a DECISIONS entry with before and after readings for every row above | Missing |

Milestone 1's criteria: the new readings print on seeds 1 to 200 and match the playtest's on seeds 1 to 100 to within rounding for need, needQB1 and auto (rank, QB1, win%); the same command twice gives the same output; no data, engine or test change.

Milestone 3's criteria (if chosen): the number and rank are unchanged on every screen (same seed, same values); only the label text moves; screen-reader names carry the new wording.

## Edge cases that are reachable

- A league with no sharp team: 0 of 200 on seeds 1 to 200, 0.3% of report seeds (tuning spec, T6). Q4 then has no sharp row for that seed; average over leagues that have them.
- A thin QB class with several sharp teams early in round 1: later sharp teams and needQB1 get worse QBs. That is variance; report needQB1 by slot quartile.
- needQB1 at a late slot: the best QB left may be well under 70. Its rule still takes him.
- A sharp team that values QB1 more may also take QB2 earlier if the tilt is a `value` tilt (it applies to every QB pick). B13 and B18 catch the effect; report sharp teams' QB count after round 10.
- Two QBs level on overall: the board's tie order (id) decides; the reach rule compares overalls only.
- needQB1 below T1's 3.0 floor after (a): stop and report with the readings. Don't widen the band.

## Dependencies and sequencing

- PR #9 merged into `m2/playable` first; this branch starts at its head.
- Milestone 1 before 2: the baseline must exist before any data moves.
- Joseph's answers to open questions 1 to 3 before milestone 2's gate is read; question 4 before milestone 3.
- Milestone 3 depends only on Joseph's answer and the designer; it can run beside milestone 2.

## Locked and likely to change

- Locked: the engine, B7, auto-pick exact, the format of draft-ai.json, T1's and T2's bands, B1 to B18 bounds.
- Likely to change: the sharp style's QB numbers, pool.json, which drafter T1 reads, the proposed W and Q4 bands, the recap label.

## For Joseph (go-ahead needed)

1. T1 and T2 read needQB1 instead of need (a gate definition change in draft-strength.ts and the tolerances' naming).
2. Win% readings W1 and W2 as gate rows, and Q4, with the proposed bands.
3. Re-recording the franchise season digests after the data change.
4. If chosen: the label change (e), which edits settled screen copy.
5. If chosen later: (b), a change to the measure and every screen that shows it; (d), a draft-ai.json format change.

## Open questions

Settled 2026-12-12: Joseph took every recommended answer below (docs/DECISIONS.md, "Settled 2026-12-12: the QB in the AI draft").

1. Which path: (a) + (c), with or without (e)? Recommended: (a) + (c) now; (e) if the designer finds wording that fits; (b) only if W3 still shows rank not tracking wins after (a).
2. Should H1 (QB-blind need) keep any guard once it is reported only, for example Joseph's earlier fallback band of mean rank 2 to 4? Recommended: no guard, report only; it is no longer the careful human the gate stands for.
3. The proposed bands: Q4 (sharp QB1 within 1.0 of non-sharp), W1 (best record at most 25%), W2 (not worse than auto by more than 2 paired SE). Recommended: accept them as set; they are loose on purpose because luck caps explained variance at about 23%.
4. Round-1 QB reaches by high-error teams (0.9 a draft): flavor or fix? Recommended: keep as flavor and report R1; revisit (d) only if a human playtest finds them jarring.
5. Win% seed count: 200 seeds (paired SE about 0.012, about 67 minutes single-thread for three strategies) or 100 (about 0.017)? Recommended: 200 for the gate, 100 for tuning passes.
