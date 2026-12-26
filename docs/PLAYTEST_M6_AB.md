# M6 A and B: exploit gate and headless playtest

2026-12-26. Specs: docs/specs/m6a-roster-moves-build.md and docs/specs/m6b-trade-answers-build.md. Nobody has played either by hand, because neither has a screen yet.

## B7: the exploit bot

Commit 1b47c4a, `data/franchise/office.json` as shipped, seeds 1001 to 1100, run once. The bot can read every team's opinion, which a player can't.

| Opinions | Median gain | Mean | Least | Most | Trades a season | Win% |
| --- | --- | --- | --- | --- | --- | --- |
| Off | 1.091 | 1.108 | 0.667 | 1.546 | 8.7 | .603 |
| On | 2.424 | 2.458 | 1.121 | 3.242 | 19.9 | .649 |

Gain is in points of the projected starters' mean overall, from the draft to the deadline. **Pass:** 1.333 over off (limit 2.0) and 2.424 in total (limit 5.0).

Reported beside the gate and not judged by it, on tuning seeds 1 to 20:

| Bot | Gain over off | Total gain on |
| --- | --- | --- |
| The gate's bot | 1.409 | 2.485 |
| With training on, as the app creates franchises | 1.409 | 2.485 |
| Also signs free players | 1.409 | 2.485 |
| Makes 1 for 1s that raise its roster's value first (`--bank`) | 1.758 | 2.758 |

The first three match because the changes hardly matter, not because they were off. Training had moved 31 of 1,871 players' overalls by 1 to 3 points after nine weeks (seed 1), and changed 4 of the 40 runs. The signing bot never found a signing worth making.

Repeat with `node --import ./scripts/engine/register.mjs scripts/franchise/office-bot.ts --from 1001 --count 100 --mode both --jobs 4`. Add `--training`, `--sign` or `--bank` for the others.

## Playtest of B

Commit beeef80, training, moves and opinions on. 13,392 sampled offers over 6 leagues, close looks at two leagues, and 5 seasons played to a champion.

What held up: 31.2% of sampled offers got a yes (30.5% with opinions off), and every team said yes to something. Asking again never changed an answer (600 offers), nor did an unrelated trade (421). No accepted 1 for 1 could be reversed at once (401). Stripping one team stopped after 2 or 3 trades. No roster was ever illegal, the same seed gave the same season, and a season took about 10 seconds.

Findings, all rough edges:

1. **"Value" is the most common reason (46% of refusals), even when you offer the better player.** 915 of 1,594 same-position 1 for 1s where the user gave the higher overall were refused. The reason is true, since low ratings are worth little and close to each other, but it will read as "I offered more and they said no".
2. **A straight upgrade is almost never accepted.** 3.5% of offers that raised the user's starters got a yes, against 2.7% with opinions off. Among 1 for 1s it was 282 of 24,903 (seed 5001) and 130 of 23,476 (seed 5004), and none brought in a QB, RB, K or P. Mostly older than step B.
3. **"They rate him higher" often means about 1 point.** The screen's wording shouldn't suggest a big disagreement.
4. **Some starters couldn't be had by any offer tried.** At safety the best man was out of reach on 15 of 31 teams (seed 5001) and 13 (seed 5004), usually because the partner would be left short there. The search was every 1 for 1, and 3 for 1s from the user's 12 most valued players.
5. **The free preview hints at the partner's opinion.** The names it would cut or sign change with opinions on in 48 of 150 2 for 1s and 71 of 150 1 for 2s. No number ever shows, and the spec allows the names.

Not tested: a second season, since there isn't one yet, and whether any of it is fun or feels fair.

## Before the screens turn this on

- The trade screen reads the partner's values, which are null with opinions on, so it would crash. It also has no words for `refused`.
- Cutting the player you train shows the training screen's "was traded" message (`tradedAway` in `packages/sim/src/franchise/training.ts`).
- Offers with `needsCuts` hide the partner's answer until the cuts are chosen, and a cut can't be undone that season, so ask before cutting.

For a session with a person: after a "value" refusal, what do they change, and when do they give up? Can they name one team's preference after a season? Do they act on "they rate him higher"? How many trades do they finish before the deadline?
