# M6 A and B: exploit gate and headless playtest

2026-12-26. Specs: docs/specs/m6a-roster-moves-build.md and docs/specs/m6b-trade-answers-build.md. Nobody has played either by hand, because neither has a screen yet.

## B7: the exploit bot, without M5's rosters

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

## B7 again, with M5's rosters

Commit 98f5508, franchises as the app creates them (training, depth, rotation and injuries on) with roster moves, so AI teams sign injury replacements. `data/franchise/office.json` as shipped, seeds 2001 to 2100, each run once. The gate is both runs, with the same limits: at most 2.0 over off and 5.0 in total.

| Bot | Opinions | Median gain | Mean | Least | Most | Trades a season | Win% |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Never trades for a hurt man | Off | 1.364 | 1.353 | 0.758 | 2.121 | 11.0 | .587 |
| Never trades for a hurt man | On | 1.849 | 1.867 | 1.212 | 2.758 | 16.5 | .582 |
| Trades for anyone | Off | 4.318 | 4.270 | 2.939 | 5.788 | 27.3 | .531 |
| Trades for anyone | On | 4.485 | 4.558 | 2.485 | 6.667 | 31.5 | .542 |

**Pass, both:** 0.485 over off and 1.849 in total without hurt men, 0.167 and 4.485 with them. The bot's sums matched the sim's answer on every offer.

The second total is close to the limit, and nearly all of it is there with opinions off. The bot buys men who are out for the season, whom AI teams value at zero, and its gain counts them in full. They don't help this year: it won .542, against .582 without them. They would once there is a second season, so AI teams have to value next year before then.

Repeat with `--from 2001 --count 100 --mode both --jobs 4 --app`, with and without `--healthy`.

## Playtest of B, without M5's rosters

Commit beeef80, training, moves and opinions on. 13,392 sampled offers over 6 leagues, close looks at two leagues, and 5 seasons played to a champion.

What held up: 31.2% of sampled offers got a yes (30.5% with opinions off), and every team said yes to something. Asking again never changed an answer (600 offers), nor did an unrelated trade (421). No accepted 1 for 1 could be reversed at once (401). Stripping one team stopped after 2 or 3 trades. No roster was ever illegal, the same seed gave the same season, and a season took about 10 seconds.

Findings, all rough edges:

1. **"Value" is the most common reason (46% of refusals), even when you offer the better player.** 915 of 1,594 same-position 1 for 1s where the user gave the higher overall were refused. The reason is true, since low ratings are worth little and close to each other, but it will read as "I offered more and they said no".
2. **A straight upgrade is almost never accepted.** 3.5% of offers that raised the user's starters got a yes, against 2.7% with opinions off. Among 1 for 1s it was 282 of 24,903 (seed 5001) and 130 of 23,476 (seed 5004), and none brought in a QB, RB, K or P. Mostly older than step B.
3. **"They rate him higher" often means about 1 point.** The screen's wording shouldn't suggest a big disagreement.
4. **Some starters couldn't be had by any offer tried.** At safety the best man was out of reach on 15 of 31 teams (seed 5001) and 13 (seed 5004), usually because the partner would be left short there. The search was every 1 for 1, and 3 for 1s from the user's 12 most valued players.
5. **The free preview hints at the partner's opinion.** The names it would cut or sign change with opinions on in 48 of 150 2 for 1s and 71 of 150 1 for 2s. No number ever shows, and the spec allows the names.

Not tested: a second season, since there isn't one yet, and whether any of it is fun or feels fair.

## Playtest with M5's rosters

Commit 98f5508, everything on as the app creates franchises, plus roster moves and opinions. Eight leagues each played to a champion three ways (idle, trading heavily, draining positions), 13,392 sampled offers over 6 leagues, and 68 offers for hurt men. No crash, illegal roster, refused load or seed mismatch.

Against the spec, both about the reason given and not the answer:

1. **A refusal over the user's hurt player often names something else.** In 422 refusals that would be a yes if he were healthy, the reason was value 61%, contender 21%, a rating disagreement 12% and style 5%. Ruling 8 in m6b-trade-answers-build.md expected value. Joseph, the same day: add an injury reason. Built after this playtest.
2. **`noRosterSpot` never comes up with M5 on** (0 of 9,950 refusals, 1.2% with it off). A man the partner would cut plays no snaps, so keeping him adds next to nothing by the need model. The likely cause, from reading the code, not tested.

Against last time:

| | Without M5 | As the app plays |
| --- | --- | --- |
| Sampled offers accepted, opinions on (off) | 30.6% (30.2%) | 23.7% (23.0%) |
| Refusals that say value | 44% | 60% |
| Same-position 1 for 1s refused though the user gives the higher overall | 980 of 1,614 | 1,157 of 1,589 |
| Offers that raise the user's starters, accepted | 2.7% | 3.2% |

The lower yes rate comes from M5, not opinions. Every team still said yes to something. "They rate him higher" is still about 1 point. The best safety was still out of reach on 11 and 14 of 31 teams.

Injuries:

- AI teams signed 0.37 players a team-season at week closes with a user trading heavily, 0.30 with him idle on the same seeds. Cut men averaged 46.5. One starter went, a 63 tight end out for the season on a team at the position's maximum. No AI team was ever short of healthy men.
- The user can't drain a position. His own maximums stop him first.
- The user could always field a team, and sign a replacement whenever he was short.
- A hurt man's price recovers as he nears return, from 0.59 of his healthy price with 10 or more games left to 0.97 with 1. Buying hurt and selling healthy lost 1.9 value points on average over 12 tries.

Saves reached 4.59 MB against the 5 MB limit. A season took about 20 seconds idle.

Not tested: the screens and the worker, a second season, buy-and-sell loops with uneven trades, and whether any of it is fun or feels fair.

## Before the screens turn this on

- The trade screen has no words for `refused` or its reasons, the injury one included. (It no longer crashes on the partner's hidden values.)
- Cutting the player you train shows the training screen's "was traded" message (`tradedAway` in `packages/sim/src/franchise/training.ts`).
- A player who is cut keeps his season stats but is on no leader list until a team signs him, because a list row needs a team (`leagueLeaders`).
- Offers with `needsCuts` hide the partner's answer until the cuts are chosen, and a cut can't be undone that season, so ask before cutting.

For a session with a person: after a "value" refusal, what do they change, and when do they give up? Can they name one team's preference after a season? Do they act on "they rate him higher"? How many trades do they finish before the deadline?
