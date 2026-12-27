# QB star play: the deep ball

Status: Joseph said "Continue" on 2026-12-26 to the request to approve this spec, taken as the go-ahead to build. He asked for it on 2026-12-26; QBs were left out of training until they have it (docs/specs/m5-your-guy-systems.md).

## Problem

A QB's only star play is a long scramble. At 90 he makes 0.010 star plays a game, so training him to 90 pays nothing. Backs, receivers and defenders who reach 90 average 0.87.

## The rule

A new standout kind, `deepBall`: a QB at 90 or more in **accuracy** or **throw power** makes a gain of 20 or more yards more likely when a **deep pass** is called.

- Only the deep pass call. If he were credited on every completion of 20 or more, he would star about three times a game, more than three times anyone else.
- It boosts the same class as a receiver's `bigCatch` (`c20`), and both can apply to one throw.
- Below 90 he adds nothing, like every other kind.
- Starting multiplier 1.35, the same as `breakawayRun`. It is designed and lives in data/engine/standouts.json.

**Who gets the credit.** One play has one star. If the receiver who caught it is also a star, it's the receiver's. Otherwise it's the QB's. A receiver's star count is then not cut by having a good QB.

**On the field.** His plate goes beside the catch, not beside him, because he is 30 or more yards behind the ball and can be off the screen. It reads "Throw power 90" or "Accuracy 90" under "STANDOUT", or under his name if he's the player you train. The ring stays on the receiver.

## How often

Measured on 16 AI-drafted leagues, one full season each (franchise seeds 100001 to 100016, 8,704 team-games, standouts on, no training):

| Call | Calls a team a game | Gains of 20+ a team a game | Already a receiver's star play |
|---|---|---|---|
| Deep pass | 3.56 | 0.98 | 0.22 |
| Play action | 7.35 | 0.88 | 0.19 |
| Intermediate | 6.39 | 0.64 | 0.15 |
| Short | 19.02 | 0.36 | 0.08 |
| Screen | 3.79 | 0.15 | 0.02 |

Estimate, not measured: about 1.0 star play a game for a QB at 90, or 17 over a full season at 90. The target is 0.7 to 1.2 a game under AI play calling.

14% of starting QBs are already at 90 in one of the two ratings, and 22% start at 80 to 89, close enough to train there in a season.

You call the plays, so you can beat the average by calling deep more often. That is the point of having him, and deep passes keep their usual risk of sacks and interceptions.

## Training

QB joins the training list with accuracy, throw power and awareness. The line "quarterbacks can't train yet" goes away. AI teams may train their QBs by the same rule they use now.

## Keeping league totals

The layer is centered, so long passes happen as often as before and only who makes them changes. Four centerings are set, on simulated leagues only: data/engine/standouts.json, and data/franchise's pool.json, training.json and roster-play.json (the one new franchises use).

## What changes

- Data schema: a new kind id, a `passer` role, and an optional `leaves` list on a kind. **No save format change** and no new dependency.
- Engine: standouts.ts (the passer role and `leaves`) and resolve.ts (the credit rule).
- why.json: one line and one headline for the kind.
- App: where the plate goes, and QBs in the training screens.
- An update that changes the sim makes a quick game in progress unresumable, and a franchise game in progress restarts from kickoff. Franchises load as before.

## Passes when

| # | Check |
|---|---|
| Q1 | With standouts off, every one of the 1,000 slice digests is unchanged. |
| Q2 | With standouts on against off, the checks and bounds in data/game/m2-standout-tolerances.json pass for the league. That file is frozen, so the new kind's bounds go in a new file, committed before the first run. |
| Q3 | A QB at 90 against one at 65, all else equal: gains of 20+ on deep passes are at least 10% more likely, relative. |
| Q4 | A QB at 90 makes 0.7 to 1.2 star plays a game over full simulated seasons. |
| Q5 | Star plays by receivers fall by no more than 5%. |
| Q6 | The training league check passes with QBs on the list, bounds unmoved. |
| Q7 | The kind never applies to another call, to a QB under 90, or to a play a flag wiped out. A star receiver keeps his credit. |
| Q8 | The plate is on screen and readable on desktop and phone for a deep ball. |

If Q4 misses, the multiplier changes, on tuning seeds. The bounds don't move.

## Needs Joseph's approval

1. The rule, with the receiver keeping the credit when both are stars.
2. The plate beside the catch.
3. One more pins-only calibration run, in-sample and 2024-2025 holdout. Star plays are off in it, so every number must match run 24. Nothing is tuned on it. Run on 2026-12-27 (Joseph: "Rerun all the reports"): identical. The spec missed that the engine's own validation pins resolve.ts and why.json; that was rerun too, on the shipped tables.

## The weak spot

A gain of 20 on a deep pass is mostly a play that would have happened anyway: the star raises its chance by about a fifth, estimated. The plate can feel like a label on a normal long pass. If it does in a playtest, the fix is a bigger multiplier on fewer plays, not more plates.
