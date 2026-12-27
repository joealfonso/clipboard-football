# Roadmap

Status: open questions settled by Joseph on 2026-11-11. Each milestone still gets its own spec and sign-off before it is built.

Note, 2026-11-23: Joseph asked for four features: a franchise mode, better and more plays with recommendations, custom drawn routes on offense and defense, and better visuals and feel. Work on them is planned and has started ahead of the old M3 to M8 order. See "Request of 2026-11-23" below for where each one sits, what it pulls forward and what waits on him.

The milestones M1 to M9 come from the original brief. This file places everything Joseph asked for since then. Each feature goes in the earliest milestone that already builds what it depends on, so nothing gets built ahead. The 2026-11-23 request is the one exception: it pulls named parts forward on purpose, and only those parts.

Rules that still apply to every new feature:
- Depth target (Joseph, 2026-11-11): detailed to the point of a sim without being one, and approachable. When in doubt, more detail. Leave out layers that only repeat the same decision, and put full detail one click behind the headline numbers. The depth goes mainly into year-to-year change: players growing and aging, rosters turning over, contracts, drafts, coaching changes and the team's history across seasons, rather than micro-management inside one week.
- At most seven choices on a screen. Each management screen gets at most five decisions.
- Balance lives in data. Designed layers (coach styles, stamina, standout plays) are centered, so the league as a whole still matches real NFL totals and only individual teams and players differ.
- Borrow general ideas only. Never copy another game's named systems, look or branding.

## Where everything goes

| Milestone | From the brief | Added on request |
|---|---|---|
| M1 (done, gate passed 2026-12-25) | Pipeline, play engine, one full game as text, 10,000-game calibration | Done: ratings 0-99 for every player (Speed, Strength, Agility, Awareness plus position skills). In step 5: room left for stamina and coaches |
| M2 | Play calling UI, X's and O's animation, one quick game | Rating bars on player cards. The engine names which player made each play (needed for the animation anyway). Standout plays. Per-player game stats in the box score. 2026-11-23: the visual and feel pass continues this polish. 2026-12-26: closes on Joseph's full game on a phone. The AI coach clock fixes and the app icon follow right after |
| M3 | AI coordinators with personalities, win probability decisions, hints | Coaches change how a team calls plays: each coordinator's style shifts run/pass, aggression on fourth down, blitz rate and tempo. 2026-11-23: recommendations before every call, a bigger playbook of named plays, and custom drawn routes. Started early. 2026-12-13: sim through part of a game, and more speed steps. 2026-12-19: post-game win probability (a chart after every game, fitted from real NFL) is specced in docs/specs/m3-win-probability.md and docs/specs/m3-win-probability-chart.md; pregame win probability stays out |
| M4 | 32 teams, schedule, standings, playoffs, season sim, box scores | Season player stats and leaders. 2026-12-25: the news feed moved to M8. 2026-11-23: the league, schedule, standings and playoffs are pulled forward as franchise mode, with a start-of-franchise fantasy draft. Started early |
| M5 | Roster, depth chart, injuries, progression and aging | Stamina and in-game fatigue. RPG growth and decline (approved). Weekly training focus (approved) |
| M6 | Contracts, cap, free agency, trades | Trades of players and draft picks, including trades with three or more teams. Morale and re-signing (approved). Team money: ticket prices and revenue. 2026-11-23: player-for-player trades with AI teams are pulled forward into franchise mode. The rest stays here. 2026-12-13: AI trade answers vary by coach, scouts, ratings, needs and other factors |
| M7 | Draft and scouting | Each prospect shows college stats and one set of combine results inside scouting, with no extra rounds of workouts or reports (Joseph: depth, not extreme depth). Trading picks during the draft. Settled 2026-12-25: ratings stay public, combine and college lines are color, trading slots in the fantasy draft is out. Specs: m7-draft-scouting-*.md |
| M8 | Coaching staff, job security, multi-season saves | Hire, fire, manage and trade coaches. Staff budgets. Stadium upgrades in the off-season. Records, retirements and Hall of Fame (approved). News feed (approved), moved from M4 on 2026-12-25: newspaper articles, real and funny, AI-written, with summaries of games, weeks and seasons. Settled 2026-12-25: owner and firing, then history, then coordinators and a trainer, then tickets and stadium. Scouts, extra seats and selling coaches are out. Specs: m8-staff-and-history-*.md |
| M10 (new, after the franchise game) | | Built-in fantasy football. Sportsbook with odds and spreads, play money only |
| M9 (stretch) | Historical dream matchups | Settled 2026-12-25: teams from your own league's past, not real NFL teams. Spec: m9-dream-matchups.md |

Reinstated by Joseph on 2026-11-11: ticket prices, revenue and off-season stadium upgrades. Still cut: relocation.

## Request of 2026-11-23: four features pulled forward

Six specs were written that day, in parallel. docs/specs/m3-m4-reconciliation.md lists where they disagree, the fix for each and one list of decisions for Joseph. Updated 2026-12-13: "Where it stands" below says what is built.

### Where each feature sits

- **Franchise mode.** Specs: docs/specs/m4-franchise-core.md (systems) and docs/specs/m4-franchise-screens.md (screens).
  - Pulls forward from M4: the 32-team league with conferences and divisions, the NFL-shaped schedule (17 games in 18 weeks), standings with the full tiebreakers, and the 14-team playoffs.
  - Pulls forward from M6: player-for-player trades with AI teams, equal swaps of 1 to 3 players, up to the trade deadline.
  - New: a league-wide snake draft at the start of a franchise that builds all 32 rosters from one pool. This is not M7's rookie draft, which stays in M7 with scouting and pick trades.
  - Also new, and smaller than it sounds: rosters of 53 in a franchise, with a read-only roster in depth order. Quick play keeps its 33 players. The backups do not take the field until M5 brings the depth chart, injuries and fatigue.
  - One franchise is one draft and one season through the title game. Each team calls through its own coordinators since M3's coach styles were merged (2026-12-27); a franchise started before that keeps the average coach.
- **Recommendations and coordinator styles.** Spec: docs/specs/m3-recommendations.md. This is M3 as the brief had it (hints and AI coordinators), built early. It uses expected points, not win probability, which keeps its own later M3 spec. Each team gets an offensive and a defensive coordinator with ratings and a style. Hiring, firing and paying them stays in M8.
- **Bigger playbook and drawn routes.** Specs: docs/specs/m3-playbook-and-custom-routes.md (play model, classifier, engine contract) and docs/specs/m3-calling-screen-playbook-and-routes.md (the in-game flow for the playbook, the coordinator's picks and route drawing). New M3 work, not in the brief: about 147 named play designs that each change what happens, and one player's assignment redrawn per snap on either side of the ball.
- **Visuals and feel.** Spec: docs/specs/m3-visual-and-feel-pass.md. Continues M2's polish. Its first job is to build the DESIGN.md revision the code is still behind, then motion, the camera, impact at the catch and the tackle, and sound if Joseph says yes.

### What stays where it was

- M5: depth chart editing, injuries, progression and aging, stamina and fatigue, weekly training.
- M6: contracts, the cap, free agency, trades with picks or more than two teams, uneven trades, morale and re-signing, tickets and revenue.
- M7: the rookie draft, scouting, trading picks and draft slots.
- M8: hiring, firing and trading coaches, staff budgets, stadium upgrades, job security, a second season and multi-season saves, records and the Hall of Fame.
- M4, with its own spec: season player stats and leaders (Joseph, 2026-12-25: build them). The news feed moved to M8 the same day.
- M10 and M9: unchanged.

### Where it stands (2026-12-13)

- **Franchise mode.** Built and merged into `m2/playable` and `m1/full-game`: the core, milestones A to I, headless (PR 2), the screens (PR 6) and the AI draft tuning (PR 9). Not built yet: the bracket, the trade value meter and the target mark (DESIGN.md, Franchise screens). The M4 screens' playtest is not finished. The spec for the QB in the AI draft and the draft gate is merged (PR 24), not built.
- **Bigger playbook and drawn routes.** Milestones A and B are built: the catalog in data/plays and the path classifier in packages/sim/src/playbook. C to G are not started.
- **Recommendations and coordinator styles.** Not started.
- **Visuals and feel.** The spec, docs/specs/m3-visual-and-feel-pass.md, is still a draft. DESIGN.md's "Under the Lights" revision was approved on 2026-11-27, and its Build delta lists what the code still has to change. The phone layout and the main menu went ahead of the rest of this pass.
- **Not part of this request, started since:** the live play sim spike (PR 23, milestones 1 and 2) and the player figures exploration (PR 21). See STATUS.md.

### Build order

What can run side by side, and what has to wait.

1. Now, in parallel, no answer from Joseph needed:
   - Franchise core A to D. Done.
   - Playbook A and B. Done.
   - Recommendations A to E (coordinators, lineups and values, opponent belief, play and decision advice), as pure sim in new files that stay out of the calibration import graph.
   - The parts of the visual pass that wait on nobody: field paint on today's greens, removing the boxes and glass, type sizes, the two-column bottom edge, the main menu's art.
2. After Joseph signs off the schema changes (signed off 2026-11-24, decision 1):
   - Franchise core E (season weeks), F (playoffs), G (trades), H (save and worker messages), I (headless season, soak and the playtest gate). Done.
   - Playbook C (designs and drawings travel in the calls), D (design effects), E (drawings change the play), with F (animation) beside D and E.
   - Recommendations F (worker message), G (headless check and playtest gate), H (AI teams call through their coordinators).
3. Screens, in this order, because each is drawn with tokens and data the step before provides:
   - Visual pass selection, chrome, type and chalk cards first. Both new sets of screens are specified on those tokens.
   - Franchise screens: setup and the draft room (needs core A and B plus the draft's worker messages), then the hub, league, roster and week results (needs C to F), then trades (needs G). Done, except the bracket, the trade value meter and the target mark.
   - Calling screen: Home and the Why sheet (needs recommendations F), then playbook browsing and design cards (needs playbook C and D), then the line and route drawing (needs playbook E and F).
4. Last: playbook G turns designs on, with the playtest and calibration. Every M3 edit to a pinned file is re-pinned once there, with one counted holdout run, if Joseph agrees.

Each milestone still ends with code-reviewer and test-writer, and a playtest gate where the spec names one.

### Waiting on Joseph

On 2026-11-24 Joseph approved the recommended defaults for decisions 1 to 11 in docs/specs/m3-m4-reconciliation.md (docs/DECISIONS.md, "Defaults approved for decisions 1 to 11"). That settled the schema changes, rosters of 53, the four DESIGN.md items, stopping at the line on every call, play type first in the playbook, AI coach styles in with injuries left in M5, names, sound, the whistle hold and designs in the baseline.

Still open: decision 12, the threshold for a drawing exploit. Joseph sets it after the first soak report (playbook E9).

## The new features in a line or two each

- **Standout plays (M2).** Elite players, around 90 and up, get a higher chance of a standout play, like a long run, a one-handed catch or a strip sack. Average players are unchanged, so league totals hold. The why line names it. It needs the engine to know which player made the play, which M2 adds.
- **Coaches change play calling (M3).** Each coordinator is a designed style layered on the fitted average coach. An aggressive coach goes for it more on fourth down, and a pass-first coach throws more. Step 5 already gives each team its own play caller, so a coach slots in without rewriting the game.
- **Fantasy football (M10).** Placed after the franchise game (Joseph, 2026-11-11). It needs a season and per-player stats. Proposal: your own fantasy league against AI managers, drawn from the sim's players. One draft screen, then one weekly lineup screen with at most five decisions, plus waivers and trades between fantasy managers. Scoring is configurable in data.
- **Sportsbook (M10).** Bet on any sim game with play money: moneyline odds, point spreads and over/unders. Lines come from the sim's own win probability and score projections (M3, M4), with a designed bookmaker margin. Results settle from the simulated game, never the other way round: a bet can't change an outcome. One betting screen with at most five decisions. No real money, no purchases, nothing that converts to cash.
- **Stamina (M5).** A 0-99 rating for every player. Players tire over long drives and late in games, and recover some between drives and at halftime. Tired players play a little below their ratings. It lands with the depth chart, because fatigue only matters once you can rotate players.
- **Trades with picks and several teams (M6, M7).** Any trade can include players and draft picks, current or future, and can involve three or more teams. AI teams value picks with a draft value chart from nflverse (license checked before use). One trade screen: pick partners, add assets, and see each side's value before you propose.
- **Tickets and revenue (M6).** Each team earns money from tickets and other designed revenue. You set ticket prices. Higher prices bring in more money but lower attendance, and a thinner crowd shrinks home-field advantage. Winning, star players and the stadium raise demand.
- **Staff budget (M8).** Revenue pays for coaches and staff. A bigger staff budget buys better coordinators, trainers (faster injury recovery) and scouts (sharper draft grades). The owner sets a limit, and overspending hurts job security.
- **Stadium upgrades (M8, off-season).** Spend money between seasons on upgrades that matter on the field or in the budget, for example more seats, a louder crowd (home-field edge) or a better training facility (player growth). One off-season screen with at most five choices.
- **Trade answers with variation (M6, Joseph, 2026-12-13).** Trades have to happen, but an AI team's answer can't be pure math. How a team values a player depends on its coach's level, its scouts, the player's ratings, the team's needs and other factors, so two teams can judge the same offer differently. This reverses M4's rule that the AI's answer has no randomness. The variation stays seeded, and the spec decides how, so that proposing the same offer again can't reroll the answer. Scouts arrive in M7 and coaches with ratings in M3 and M8, so the full version lands in M6 and grows as they do. The trade answer keeps naming only the factors it used.
- **Sim through part of a game (M3, Joseph, 2026-12-13).** Hand the calls to the AI for a stretch, for example to the end of the drive, the quarter, the half or the game, then take back over. Your coordinators call the plays when M3 has them; until then the baseline play caller does. This reverses the franchise default of 2026-12-06 that a half-played game can't be simmed.
- **More speed steps (M3, Joseph, 2026-12-13).** A few more steps between 2x and skip on the S key. The steps are designed values in data/ui/motion.json, settled in the visual pass.
- **Newspaper articles (M8, moved from M4 on 2026-12-25; Joseph, 2026-12-13).** The approved news feed is written as newspaper articles: straight reports of what happened (scores, standouts, streaks, trades, injuries once M5 has them) and funny ones. Every fact in an article comes from the sim's own records, as with the why line. No real names, teams or trademarks.
- **AI-generated news and summaries (M8, moved from M4 on 2026-12-25; Joseph, 2026-12-14).** AI writes the newspaper articles above, plus short summaries of a game, a week and a season, so they don't read like the same few templates. The facts still come only from the sim's own records: the AI is handed them and only does the wording, and anything it names or counts is checked against those records before it's shown. If the AI is off, offline or fails the check, a template version runs instead. The finished text is saved with the franchise, so it reads the same later, and it never changes a result. It needs the season player stats M4 adds. Open: what writes it (a hosted AI model, with a connection, a server and a cost per article, or a small one on the device). Same question as "Describe a play" below, so decide both together, and ask first with the price.
- **Hire, fire, manage and trade coaches (M8).** Coaches have ratings, a style, a contract and job security. You can hire, fire, extend or trade them. Coach trades follow how NFL teams trade for coaches under contract, looked up and cited when built, not written from memory.

## Questions Joseph settled

1. Settled 2026-11-11: fantasy football and a play-money sportsbook come after the franchise game, as M10.
2. Settled 2026-11-11: tickets, revenue, staff budgets and off-season stadium upgrades are in (M6 and M8). Every money decision has to change something on the field or in the budget you can see.
3. Settled 2026-11-11: stamina comes in M5 with the depth chart.
4. Settled 2026-11-11: standout plays are player moments only. Team momentum is a possible future feature, not scheduled, and would need its own calibration.

## Possible future features (not scheduled)

- Team momentum swings within a game.
- Cheerleaders (Joseph, 2026-12-13). Each team's own squad on the sideline in team colors, in the margins the camera already shows, with a short routine on big moments (Motion, Moments). Fictional, art-director's call, judged at phone size. Likely home: a visual pass after M3's.
- Funny halftime events (Joseph, 2026-12-13). A short, skippable event at the half, for example a mascot race or a fan trying a long kick. Seeded and logged, and it never changes the score, the clock or any player. Likely home: with the newspaper in M8 or a later visual pass.
- Describe a play and have it made for you (Joseph, 2026-12-14). Type a play in plain words, for example "trips right, slot runs a wheel, fake the run first", and AI or something like it builds the play on the fly, drawn up and ready to call. Likely home: M3, after playbook E. What it would take:
  - The result is an ordinary play design, the same format as data/plays, checked by the same rules. The AI only writes the design. The engine still decides what happens, so describing a play that "always scores" gains nothing.
  - You see the drawn play before you call it, and it says what it could not do from your words.
  - Whole custom plays, which the M3 specs rule out today (one redrawn assignment per snap). The guard against a custom play beating every defense has to cover them.
  - The finished design is stored with the game, so the same seed and calls still replay the same game without asking the AI again.
  - Open: what reads the words. A word matcher over the playbook's own terms is free and works offline but understands less. A hosted AI model understands more but needs a connection, a server to hold the key and a cost per play, so ask first with the price. A small model on the device sits between, with a large download on a phone.
  - Open: offense only or defense too, and whether made plays are saved to your playbook.
  - Waits on: playbook C to E (designs travel in the calls and change the play).
- 3D 8-bit player models, staged for a later version that lets the camera move (Joseph, 2026-12-13). Blocky, low-poly players that carry the 8-bit figures (docs/research/2026-12-11-player-sprites.md) into 3D, so the camera could tilt, orbit or drop to a sideline or end-zone view. What it would take:
  - A 3D renderer. Today the field is Canvas 2D with a top-down camera that pans only up and down (DESIGN.md, Camera). A renderer is a new dependency, so ask first.
  - Models and animation from art-director and artist, logged in docs/ASSETS.md.
  - Camera rules in DESIGN.md for a camera that moves, judged on a phone first.
  - A speed check on phones (docs/PERF.md).
  - No sim change: the models read the play's positions and facing, and animation still never decides anything.
  - Waits on: the open pick between the 2D 8-bit figures as a skin or as the base look (STATUS.md, Open questions).
