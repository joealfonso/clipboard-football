# Defensive timeouts save clock

Approved by Joseph, 2026-12-25 (docs/DECISIONS.md). Lead's spec.

## Problem

When the player's team is on defense, `stepGame` (packages/sim/src/loop/play.ts) runs the clock down first and asks for his call after. A timeout on that screen costs a timeout and saves no time. Late in a half it's worse: a run-off that reaches 0:00 ends the half before he is asked at all. AI defenses decide before the run-off, so only the player has this.

## Rule

Before a scrimmage snap, with the player on defense, **his defense call is asked before the run-off** when all of these hold:

- the clock is running;
- his team can call a timeout now (one left, none taken in this dead ball);
- it's 1st, 2nd or 3rd down, or any down in the last 5:00 of a half or in overtime.

Then:

- **He calls a defense:** the run-off happens as today and the snap uses that call. He isn't asked again.
- **He calls timeout:** the AI defense's existing path: the clock runs only until the timeout is called (`runoff(true)`), then the timeout, then he is asked for his defense with Timeout off.
- **They line up to punt, kick, kneel or spike:** his call isn't used, and the "They line up to..." Continue shows as today.
- **The run-off ends the quarter or half, or stops the clock at the two-minute warning:** his call is dropped if the period ended, and he is asked again at the next snap. After a two-minute warning it stands.

In every other case the flow is unchanged. That includes 4th down before the last 5:00, so a punt never costs an extra screen there. The 5:00 is a designed number and goes in data next to the loop's other settings if one exists that's outside the calibration and save hashes; otherwise a named constant.

The request is the existing `defenseCall`. Its `state` shows the clock before the run-off, still running, and its events carry no run-off. The run-off then shows before the snap, as it does after an offensive call.

## Auto defense

Auto may now call timeouts, on these early requests only: `coach.timeout(view, "defense", rng)` first, from the same seeded stream, then `coach.defenseCall`. This replaces "Auto never calls a timeout" in docs/specs/m2-auto-defense.md.

## Limits

- Games with no human seat are byte-identical, so calibration and every committed digest of AI games hold.
- No save, schema, rules or request-type change. Saves in progress stop resuming, because the sim's code hash changes; Joseph knows.

## Acceptance criteria

- **DT1** Every committed digest of games without a human seat is unchanged.
- **DT2** Clock running at 1:30 in the 4th, player on defense with a timeout: the request arrives before any run-off, and a timeout leaves the same clock an AI defense's timeout would from the same draws.
- **DT3** Clock running at 0:20 in the 4th against a team that would run it out: he is asked, and a timeout leaves time and a snap.
- **DT4** A normal call leads to one run-off, one snap with that call, and no second defense request.
- **DT5** With no timeouts left, a stopped clock, or 4th down before the last 5:00: the order is as before.
- **DT6** Each of punt, field goal, kneel and spike after an early call: one Continue, and the call isn't logged as the play's defense.
- **DT7** A period ending or a two-minute warning during the run-off behaves as in Rule.
- **DT8** Over 50 seeded games with a human defense seat: no two timeouts in one dead ball, never a negative clock, and replaying the log gives identical events.
- **DT9** Over 100 seeded games, Auto's defensive timeouts per game are within 25% of an AI defense's in the same league, and at least one comes in the last 2:00.
- **DT10** On screen, the call screen shows the clock running before the run-off, and the clock runs down after the call.
