// Pace report: where one game's time goes. Plays whole AI-vs-AI games (the average coach on both
// sides, standouts and close calls on, as the app plays), builds every play's Timeline the way the
// App does and adds up what the app makes a player wait: the snap-to-whistle play, the pre-snap
// line-up, the whistle and moment holds. "You" are one team, home and away in turn.
//
// Run: PACE_GAMES=300 PACE_DRAWN=10 [PACE_QUARTERS=15,10,8] npx vitest run --config scripts/game/pace.config.ts
// The counts read every game; the minutes read the first PACE_DRAWN of each row (a drawn game takes about 3 s).
//
// Read only. A quarter length other than 15 changes the rules in memory for this report, never the
// data file. Calling time is not measured here (only a person can be): the report counts the calls.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { GameData } from "../../packages/shared/src/game";
import type { PlayEvent } from "../../packages/app/src/engine/types";
import { momentEnd, playMoment } from "../../packages/app/src/ui/moments";
import { parseMotion, parseTemplates } from "../../packages/app/src/ui/templates";
import { timeline, type TimelineCtx } from "../../packages/app/src/ui/timeline";
import { averageCoachFor, leagueFromSeed, playGame, playStands, prepareGame, setupGame } from "../../packages/sim/src/index";
import { Rng } from "../../packages/sim/src/rng";
import { loadGameData } from "./data";

const root = join(import.meta.dirname, "../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const KICKS: ReadonlySet<string> = new Set(["kickoff", "onsideKick", "punt", "fieldGoal", "extraPoint", "kneel", "spike"]);

export interface PaceRow {
  readonly quarterMinutes: number;
  readonly plays: number;
  readonly snaps: number;
  readonly yourSnaps: number;
  readonly theirSnaps: number;
  readonly kicks: number;
  /** Minutes at 1x, mean per game. */
  readonly preSnapMin: number;
  readonly liveMin: number;
  readonly holdMin: number;
  readonly totalMin: number;
  readonly theirMin: number;
  readonly kickMin: number;
  readonly totalP10: number;
  readonly totalP90: number;
  readonly pointsPerGame: number;
  readonly drivesPerTeam: number;
  readonly ties: number;
  readonly overtime: number;
  /** Carries by the game's busiest back: how much one player shows up. */
  readonly topBackCarries: number;
  /** Share of decided games won by the team with the higher mean rating, over games whose teams differ. */
  readonly betterTeamWins: number;
}

const mean = (x: readonly number[]): number => x.reduce((a, b) => a + b, 0) / Math.max(1, x.length);
const pct = (x: readonly number[], p: number): number => [...x].sort((a, b) => a - b)[Math.min(x.length - 1, Math.floor(p * x.length))] ?? 0;

export function paceReport(): PaceRow[] {
  const games = Number(process.env["PACE_GAMES"] ?? "100");
  const drawn = Math.min(games, Number(process.env["PACE_DRAWN"] ?? "10"));
  const quarters = (process.env["PACE_QUARTERS"] ?? "15").split(",").map(Number);
  const templates = parseTemplates(read("data/ui/templates.json") as Record<string, unknown>);
  const motion = parseMotion(read("data/ui/motion.json") as Record<string, unknown>);
  const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };
  const base = loadGameData();
  const rows: PaceRow[] = [];
  for (const q of quarters) {
    const rules = { ...base.engine.rules, game: { ...base.engine.rules.game, periodSeconds: q * 60 } };
    const data: GameData = { ...base, engine: { ...base.engine, rules } };
    const kit = prepareGame(data, { standouts: true, closeCalls: true });
    const { teams } = leagueFromSeed(data, 2026);
    const coach = averageCoachFor(data);
    const n: Record<string, number[]> = {};
    const put = (k: string, v: number): void => void (n[k] ??= []).push(v);
    for (let seed = 1; seed <= games; seed++) {
      const setup = setupGame(teams, 2026, seed, () => coach, "regularSeason");
      const human = seed % 2 === 0 ? "home" : "away";
      const rec = playGame(setup, kit, Rng.fromSeed(seed));
      const pool = [...setup.home.pool.players, ...setup.away.pool.players];
      const ratings = Object.fromEntries(pool.map((p) => [p.id, { ...p.ratings, ...p.skills }])) as NonNullable<TimelineCtx["ratings"]>;
      const ctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, ratings, pxPerYard: 9.26, markPx: 14, motion };
      const names = (t: "home" | "away"): { name: string; nickname: string } => ({ name: setup[t].name, nickname: setup[t].name });
      let pre = 0, live = 0, hold = 0, their = 0, kickMs = 0, mine = 0, theirs = 0, kicks = 0;
      const drives = new Set<string>();
      let drive = 0;
      let last = "";
      const carries = new Map<string, number>();
      const plays = rec.events.filter((e): e is PlayEvent => e.t === "play");
      for (const ev of plays) {
        const offense = ev.before.possession === human;
        const draw = seed <= drawn;
        const tl = !draw ? { snapAt: 0, liveEnd: 0, total: 0 } : timeline({ event: ev, runoffSeconds: 0, human: offense ? "offense" : "defense", ownStart: "lined" }, templates, ctx);
        const mo = !draw ? { minHoldMs: 0 } : playMoment(ev, { teams: { home: names("home"), away: names("away") } as never, human, endZoneYards: 10, penalties: (rules.penalties ?? {}) as never, moments: motion.moments, regulationPeriods: 4 });
        const end = momentEnd(tl, mo as Parameters<typeof momentEnd>[1]);
        pre += tl.snapAt;
        live += tl.liveEnd - tl.snapAt;
        hold += end - tl.liveEnd;
        if (KICKS.has(ev.play.kind)) {
          kicks++;
          kickMs += end;
          last = "";
        } else {
          if (offense) mine++;
          else {
            theirs++;
            their += end;
          }
          if (last !== ev.before.possession) drives.add(`${drive++}`);
          last = ev.before.possession;
          if (ev.play.kind === "run" && playStands(ev, rules)) {
            const id = (ev.play.detail as { participants?: { ballCarrier?: string } } | undefined)?.participants?.ballCarrier;
            if (id !== undefined) carries.set(id, (carries.get(id) ?? 0) + 1);
          }
        }
      }
      const st = plays.at(-1)?.after.score ?? { home: 0, away: 0 };
      put("plays", plays.length);
      put("mine", mine);
      put("theirs", theirs);
      put("kicks", kicks);
      if (seed <= drawn) put("pre", pre / 60000);
      if (seed <= drawn) put("live", live / 60000);
      if (seed <= drawn) put("hold", hold / 60000);
      if (seed <= drawn) put("total", (pre + live + hold) / 60000);
      if (seed <= drawn) put("their", their / 60000);
      if (seed <= drawn) put("kickMin", kickMs / 60000);
      put("points", st.home + st.away);
      put("drives", drives.size / 2);
      put("tie", st.home === st.away ? 1 : 0);
      put("ot", plays.some((e) => e.before.period > 4) ? 1 : 0);
      const quality = (t: "home" | "away"): number => mean(setup[t].pool.players.flatMap((p) => Object.values(p.ratings) as number[]));
      const edge = quality("home") - quality("away");
      const won = st.home - st.away;
      if (Math.abs(edge) > 1 && won !== 0) put("better", Math.sign(edge) === Math.sign(won) ? 1 : 0);
      put("top", Math.max(0, ...carries.values()));
    }
    const m = (k: string): number => mean(n[k] ?? []);
    rows.push({ quarterMinutes: q, plays: m("plays"), snaps: m("mine") + m("theirs"), yourSnaps: m("mine"), theirSnaps: m("theirs"), kicks: m("kicks"), preSnapMin: m("pre"), liveMin: m("live"), holdMin: m("hold"), totalMin: m("total"), theirMin: m("their"), kickMin: m("kickMin"), totalP10: pct(n["total"] ?? [], 0.1), totalP90: pct(n["total"] ?? [], 0.9), pointsPerGame: m("points"), drivesPerTeam: m("drives"), ties: m("tie"), overtime: m("ot"), topBackCarries: m("top"), betterTeamWins: m("better") });
  }
  console.log(`pace: ${games} games per row (${drawn} drawn), league 2026, seeds 1 to ${games}`);
  console.log(JSON.stringify(rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v * 100) / 100]))), null, 1));
  return rows;
}
