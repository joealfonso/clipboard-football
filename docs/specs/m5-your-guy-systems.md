# Your guy: systems (Franchise)

Approved by Joseph, 2026-12-25 (docs/DECISIONS.md). Screens: m5-your-guy-design.md. Numbers are designed unless marked measured.

## Goal

For Joseph ("It's just hard to connect and want to improve a player"): name one player as your project, train him weekly, see him turn into a star and read what he did.

## The catch

Measured: raising a receiver's speed, hands and agility from 65 to 89 adds about 16 yards a game, with a game SD of 35 to 40. You will not see that. One star rating going 89 to 90 takes a back from about 1.6 to 14 star plays per 17 games, a receiver from about 5 to 22 (averages over many teams; the starting numbers come from players whose speed was already 90). **The payoff is reaching 90.**

## Non-goals

Aging, decline, injuries, depth chart editing, a second season, news, league leaders. No calibration, holdout or live sim changes.

## Rules

**Project.** One of your players at a time, switchable any week, but not while a game of yours is in progress (`gameInProgress`). He can't be hurt until a second season exists (Joseph, 2026-12-25, relayed by the M5 rosters session; the rule is in its spec). He needs a star rating: RB speed or elusiveness; WR and TE speed or hands; DL pass rush; CB and S ball skills; K kick power. OL, LB and P have none and cannot be picked. QB accuracy or throw power, since the deep ball (docs/specs/m5-qb-star-play.md); before it they were left out (Joseph, 2026-12-25), because at 90 a QB made 0.010 star plays a game.

**Training.** One choice a week, of these ratings:

| Position | Choices (star ratings first) |
| --- | --- |
| RB | speed, elusiveness, ballSecurity |
| WR | speed, hands, routeRunning |
| TE | speed, hands, runBlock |
| DL | passRush, runStop, strength |
| CB, S | ballSkills, coverage, speed |
| K | kickPower, kickAccuracy |

**Gain: fixed, not seeded.** Each session adds 1 point to that rating. No reroll is possible, and "4 to go" means four weeks.

**Cap: 10 points per team per season** (ratings stop at 99). The cap covers whoever gets the points, so switching gains nothing extra. Points left after your guy reaches 90 can go to the next one.

Trained weekly from week 1: 86 reaches 90 in week 4, 85 in week 5, 83 in week 7, 80 in week 10. 79 or lower cannot.

**Timing.** The choice can change until the week's first game. If you play or sim without choosing, he repeats his last drill (the first time, his star rating closest to 90). With no project named, nothing happens. Training works on byes, and in the playoffs while your team is alive.

**AI teams** use the same gain and cap. Each picks one project at the first training week: the starter whose highest below-90 star rating is highest, no higher than 86, ties by id. It trains that rating only, and picks again only if he is traded away. At 90 it stops. So each AI team makes at most one new star.

**Ratings.** Drafted ratings are never rewritten: current = drafted + points from a stored log.

**Stat lines.** Keep `playerBoxScore` lines plus a star play count for the whole **user's team**, sim or played, so switching projects does not start blank. Totals are summed, not stored.

**Balance file.** `data/franchise/training.json`: `pointsPerSession` 1, `teamSeasonCap` 10, `aiMaxStartRating` 86, the choices table, `standoutCentering`. It joins the franchise data hash only.

## Keeping league totals

Today about 1.4 starters per team are already 90+ in a star rating and 2.5 sit at 80 to 89 (measured). One AI project each could add roughly 30 stars to about 45 (arithmetic), most of them by week 7. Current centering assumes drafted ratings, so big plays would rise.

Fix: with training on, use `training.json` centering, tuned on seeds 100001 and up with training. Early weeks run slightly low and late weeks slightly high. Without training, `pool.json` centering stays.

Check: seeds 1 to 20, full regular seasons, standouts on, with against without training. Tolerances are committed before the first run:

| League figure | Allowed difference |
| --- | --- |
| Points per team-game | 0.7 |
| Yards per team-game | 6 |
| Turnovers per team-game | 0.1 |
| Sacks, interceptions, 20+ yard runs and catches | 5% each |
| 50+ yard field goals made | 15% |
| Tagged star plays | 0 to +70% |

Centering holds how often big plays happen, not who gets the credit, so tagged star plays should rise. A failure is fixed in data on tuning seeds, never by moving a bound.

## Save change (needs approval)

One optional object, schemaVersion stays 1:

```
training?: {
  project: playerId | null,
  log: [{ week, teamId, playerId, rating, points, source: "training" }],
  lines: [{ gameId, players: { playerId: line + starPlays } }]
}
```

`source` lets M5 add other changes (aging) to the same log later; the cap and the countdown read training entries only. Storing `points` stops a balance change rewriting history. Size estimate: log 50 KB, lines up to 150 KB, so 4.4 MB (measured) becomes about 4.6 MB, under the 5 MB cap.

Old saves load unchanged; training starts, for AI teams too, when the user first names a project. New app franchises start with it on. Headless scripts and tests leave it off, so committed digests hold.

## Code that must change

No calibration import graph file is edited.

- **New effective-players function**: returns the same array until the log changes, so `overall.ts` and `playerIndex` caches stay correct.
- **summary.ts** (`depthChart`): uses it, so `games.ts` `teamPool` and depth order follow.
- **trade.ts**: values use current ratings; the `createsNeed` baseline uses drafted ones. `trade-ai.ts` is unchanged.
- **kit.ts**: picks the centering and includes it in the cache key.
- **games.ts**, **season.ts**, **playoffs.ts**: apply AI sessions before the week's first game; store lines.
- **save.ts**: checks log ids, one session per team per week, no future week. Stored points survive a cap change.
- Shared franchise types and schema, the app's data loader and worker messages.

## Milestones

**T1: training, headless.**

| # | Passes when |
| --- | --- |
| T1.1 | Weekly sessions from week 1 take an 80, 83, 85 to 90 in weeks 10, 7, 5. A 79 ends at 89. |
| T1.2 | Same seed and choices give byte-identical states, including after save and load mid-week. |
| T1.3 | A second choice in a week replaces the first. A week with no choice repeats the last drill once. Refusals return a typed error and change nothing: draft phase, week started, game in progress, not your player, no star rating, rating not offered, cap reached, team eliminated. |
| T1.4 | `state.players` is unchanged after a season; the next game's pool holds the trained ratings; stored results are untouched. |
| T1.5 | Each AI team follows the project rule and stops at 90. |
| T1.6 | An old save loads; with no project named it plays exactly as before. |

**T2: stat lines.**

| # | Passes when |
| --- | --- |
| T2.1 | Stored lines equal `playerBoxScore` of the record for the user's players, sim and played, playoffs included. |
| T2.2 | Star play counts equal the record's standout events for that player. |
| T2.3 | A full season save with series, training and lines is at most 5 MB, size in PERF.md. |

**T3: balance gate.**

| # | Passes when |
| --- | --- |
| T3.1 | The league check above passes. |
| T3.2 | On those seeds a project that reaches 90 makes more star plays per game after than before, averaged over all such projects. |
| T3.3 | The report gives how many teams can reach 90, and new stars per season. MODEL.md and DECISIONS.md are updated. |

## Edge cases

- **Project traded away:** the project clears; his points stay with him and stay spent.
- **Bye:** training works; no line.
- **Week simmed, or "sim to week", with no choice:** the last drill repeats, once per week.
- **User game in progress:** training returns `gameInProgress`, so the answer log replays the same.
- **Cap reached:** no more sessions; stats continue.
- **Already 90+:** trainable, no new payoff. **89:** a star in one session.
- **Bench project:** no stats unless growth makes him a starter.
- **Standouts off:** training works, no star plays.

## Locked and likely to change

Order: T1, T2, T3. No new dependencies. Locked: determinism, drafted ratings kept, calibration files untouched, `resolvePlay` decides. Likely to change: every number and the choices table.

## Approve

The save change; a per-team cap of 10; star plays up to 70% higher (about 2.4 a game to at most about 4, estimated).

## Open questions

1. Your team may have nobody at 80 to 89. An auto-drafted team averages about 2.5 such starters, so this should be rare (T3.3 counts it). Default: accept, and say so on screen.
2. Should an 89 be allowed (a star in week 1)? Default: yes, but never suggested first.
3. QB, OL, LB and P cannot be projects. Settled for QB (Joseph, 2026-12-25); default for the rest: accept.
