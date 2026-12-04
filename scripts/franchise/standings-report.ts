// M4 milestone D, D6 and D7 (docs/specs/m4-franchise-core.md): standings over simulated seasons.
// The seasons are random results on a simple pairing of this script's own, not the real schedule
// (milestone C) and not played games (milestone E, not built): each division plays a double round
// robin in weeks 1 to 6, then weeks 7 to 17 are random pairings of the whole league (opponents can
// repeat, no byes). A team's score is 7 x touchdowns + 3 x field goals, touchdowns 0 to 5 and field
// goals 0 to 4, uniform, so ties happen. Designed for this check only.
//
// D6: shuffling the order of the teams and of the results never changes a division order or a seed.
// D7: how often each step decided a division title or a wild-card spot.
//
// Run: node --import ./scripts/engine/register.mjs scripts/franchise/standings-report.ts [--seasons 200] [--first 1]

import type { FranchiseData, FranchiseTeam, GameResult, PlaceReason, Standings, StandingsSource } from "../../packages/shared/src/franchise";
import { leagueTeams, standings } from "../../packages/sim/src/franchise/index";
import { Rng } from "../../packages/sim/src/rng";
import { loadFranchise } from "./data";

/** Seeds for these seasons start here, apart from every other franchise seed range in use. */
export const REPORT_FIRST_SEED = 300001;

function shuffle<T>(xs: readonly T[], rng: Rng): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng.nextFloat() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

const int = (rng: Rng, n: number): number => Math.floor(rng.nextFloat() * n);

/** A random season of results on the simple pairing above, for `weeks` weeks (17 for a full season). */
export function randomSeason(data: FranchiseData, seed: number, weeks = 17): StandingsSource {
  const made = leagueTeams(data, seed);
  if (!made.ok) throw new Error(JSON.stringify(made.error));
  const teams = made.value;
  const rng = Rng.fromSeed(seed);
  const results: GameResult[] = [];
  const play = (week: number, home: string, away: string): void => {
    const td = [int(rng, 6), int(rng, 6)] as const;
    const fg = [int(rng, 5), int(rng, 5)] as const;
    results.push({ gameId: `${away}@${home}#${week}`, week, home, away, score: { home: 7 * td[0] + 3 * fg[0], away: 7 * td[1] + 3 * fg[1] }, touchdowns: { home: td[0], away: td[1] } });
  };
  const per = data.league.teamsPerDivision;
  const rounds = [
    [0, 1, 2, 3],
    [0, 2, 1, 3],
    [0, 3, 1, 2],
  ];
  for (let w = 1; w <= Math.min(weeks, 6); w++) {
    const round = rounds[(w - 1) % 3] as number[];
    for (let d = 0; d < teams.length / per; d++) {
      const div = teams.slice(d * per, d * per + per);
      for (let k = 0; k < round.length; k += 2) {
        const a = div[round[k] as number] as FranchiseTeam;
        const b = div[round[k + 1] as number] as FranchiseTeam;
        if (w <= 3) play(w, a.id, b.id);
        else play(w, b.id, a.id);
      }
    }
  }
  for (let w = 7; w <= weeks; w++) {
    const order = shuffle(teams, rng);
    for (let k = 0; k + 1 < order.length; k += 2) play(w, (order[k] as FranchiseTeam).id, (order[k + 1] as FranchiseTeam).id);
  }
  return { seed, teams, season: { index: 0, results } };
}

/** What D6 compares: every division order and every seed. */
export function orderKey(s: Standings): string {
  return JSON.stringify({ divisions: s.divisions.map((d) => d.order.map((p) => [p.teamId, p.decidedBy])), seeds: s.conferences.map((c) => c.seeds) });
}

const label = (r: PlaceReason): string => (r.by === "record" ? "record" : `${r.kind}.${r.clubs}.${r.step}`);

interface Report {
  readonly seasons: number;
  readonly unstable: number[];
  readonly titles: ReadonlyMap<string, number>;
  readonly wildCards: ReadonlyMap<string, number>;
  readonly ms: number;
}

export function report(data: FranchiseData, seasons: number, first = REPORT_FIRST_SEED): Report {
  const titles = new Map<string, number>();
  const wildCards = new Map<string, number>();
  const unstable: number[] = [];
  const bump = (m: Map<string, number>, k: string): void => void m.set(k, (m.get(k) ?? 0) + 1);
  let ms = 0;
  for (let seed = first; seed < first + seasons; seed++) {
    const source = randomSeason(data, seed);
    const t0 = performance.now();
    const s = standings(source, data);
    ms += performance.now() - t0;
    if (!s.ok) throw new Error(JSON.stringify(s.error));
    const key = orderKey(s.value);
    const rng = Rng.fromSeed(seed + 7);
    for (let k = 0; k < 3; k++) {
      const shuffled = standings({ ...source, teams: shuffle(source.teams, rng), season: { ...source.season, results: shuffle(source.season.results, rng) } }, data);
      if (!shuffled.ok || orderKey(shuffled.value) !== key) {
        unstable.push(seed);
        break;
      }
    }
    for (const d of s.value.divisions) if (d.order[0] !== undefined) bump(titles, label(d.order[0].decidedBy));
    for (const c of s.value.conferences) for (const seedRow of c.seeds) if (!seedRow.divisionWinner) bump(wildCards, label(seedRow.decidedBy));
  }
  return { seasons, unstable, titles, wildCards, ms };
}

function table(title: string, m: ReadonlyMap<string, number>, total: number): string {
  const rows = [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return [`${title} (${total})`, ...rows.map(([k, n]) => `  ${k.padEnd(48)} ${String(n).padStart(6)}  ${((100 * n) / total).toFixed(1).padStart(5)}%`)].join("\n");
}

if (import.meta.main) {
  const args = process.argv.slice(2).filter((a) => a !== "--");
  const opt = (name: string, d: number): number => {
    const i = args.indexOf(name);
    return i === -1 ? d : Number(args[i + 1]);
  };
  const data = loadFranchise();
  const seasons = opt("--seasons", 200);
  const first = opt("--first", REPORT_FIRST_SEED);
  const r = report(data, seasons, first);
  const titleTotal = [...r.titles.values()].reduce((a, b) => a + b, 0);
  const wildTotal = [...r.wildCards.values()].reduce((a, b) => a + b, 0);
  process.stdout.write(
    [
      `standings report: ${seasons} random seasons, seeds ${first} to ${first + seasons - 1} (simple pairing, not the real schedule)`,
      `D6 stability: ${r.unstable.length === 0 ? "every season stable under 3 shuffles of teams and results" : `UNSTABLE seeds ${r.unstable.join(", ")}`}`,
      `standings time: ${(r.ms / seasons).toFixed(2)} ms per call`,
      table("D7 division titles decided by", r.titles, titleTotal),
      table("D7 wild-card spots decided by", r.wildCards, wildTotal),
      "",
    ].join("\n"),
  );
  if (r.unstable.length > 0) process.exitCode = 1;
}
