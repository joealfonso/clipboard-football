// What an AI team thinks of players (M6 B, designed, docs/specs/m6b-trade-answers-build.md). Its
// opinion of a player is his public overall plus a misreading: the team's evaluation error SD (from
// its draft profile) x errorScale x coachLevel x scoutQuality x a normal draw, clamped to 0 to 99 and
// not rounded. The draw is a function of the franchise seed, the season, the team and the player,
// nothing else, so it can't move with an offer, a week or a second asking. It is fresh each season
// and never stored.
//
// teamEye turns that into values: position weight x the style's multiplier x the curve at the opinion,
// times the role's need factor, or with rotation or injuries on what the team can use of him (need.ts),
// and starterFactor more for a starter when the team is a contender.
// Who starts goes by public overall (trade-ai.ts), because that is who plays. A replacement-level man
// (fill.ts) is nobody's to misread. Read only with `settings.office.opinions` on.

import type { Position } from "../../../shared/src/engine";
import type { FranchiseData, FranchiseState, PoolPlayer, TeamId } from "../../../shared/src/franchise";
import { normal } from "../loop/league";
import { curveValue, draftProfiles } from "./draft-ai";
import { playerIndex } from "./pool";
import { idKey, OFFICE_STREAMS, shortStream } from "./streams";
import { publicEye } from "./trade-ai";
import type { Eye, RatedPlayer } from "./trade-ai";

/** Whether this franchise's AI teams have opinions. They need roster moves. */
export function opinionsOn(state: FranchiseState): boolean {
  return state.settings.office?.moves === true && state.settings.office.opinions;
}

const place = (state: FranchiseState, teamId: TeamId): number => state.teams.findIndex((t) => t.id === teamId);

/** The draws made so far for a pool, by team and season then player. Only the last seed's are kept. */
const drawCache = new WeakMap<readonly PoolPlayer[], { readonly seed: number; readonly byTeam: Map<number, Map<string, number>> }>();

/** The normal draw behind one team's misreading of one player this season. */
function draw(state: FranchiseState, team: number, playerId: string): number {
  let kept = drawCache.get(state.players);
  if (kept === undefined || kept.seed !== state.seed) drawCache.set(state.players, (kept = { seed: state.seed, byTeam: new Map() }));
  const counter = state.season.index * state.teams.length + team;
  let drawn = kept.byTeam.get(counter);
  if (drawn === undefined) kept.byTeam.set(counter, (drawn = new Map()));
  let x = drawn.get(playerId);
  if (x === undefined) drawn.set(playerId, (x = normal(shortStream(state.seed, OFFICE_STREAMS.opinion, counter, idKey(playerId)))));
  return x;
}

/** The overall a team reads a player at this season. Never sent to the user: it would hand him every bargain. */
export function opinion(state: FranchiseState, data: FranchiseData, teamId: TeamId, player: Pick<RatedPlayer, "id" | "overall">): number {
  const team = place(state, teamId);
  const profile = draftProfiles(data.draftAi, state.seed, state.teams.length)[team];
  const { errorScale, coachLevel, scoutQuality } = data.office.opinion;
  const sd = (profile?.errorSd ?? 0) * errorScale * coachLevel * scoutQuality;
  return sd === 0 ? player.overall : Math.max(0, Math.min(99, player.overall + sd * draw(state, team, player.id)));
}

/** A team's position multipliers, from its draft style; 1 where not listed. */
export function styleMultipliers(state: FranchiseState, data: FranchiseData, teamId: TeamId): Readonly<Partial<Record<Position, number>>> {
  const profile = draftProfiles(data.draftAi, state.seed, state.teams.length)[place(state, teamId)];
  return data.office.styles[profile?.style ?? ""] ?? {};
}

export interface SeasonRecord {
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
  /** A tie counts half; 0 with no game finished. */
  readonly pct: number;
}

/** A team's record over the season's finished games. */
export function seasonRecord(state: FranchiseState, teamId: TeamId): SeasonRecord {
  let wins = 0;
  let losses = 0;
  let ties = 0;
  for (const { home, away, score } of state.season.results) {
    if (home !== teamId && away !== teamId) continue;
    const margin = home === teamId ? score.home - score.away : score.away - score.home;
    if (margin > 0) wins++;
    else if (margin < 0) losses++;
    else ties++;
  }
  const games = wins + losses + ties;
  return { wins, losses, ties, pct: games === 0 ? 0 : (wins + ties / 2) / games };
}

/** Whether a team is winning enough to value its starters more. */
export function isContender(state: FranchiseState, data: FranchiseData, teamId: TeamId): boolean {
  const { wins, losses, ties, pct } = seasonRecord(state, teamId);
  return wins + losses + ties >= data.office.contender.minGames && pct >= data.office.contender.winPct;
}

/** One factor taken out of a team's eye, to see what the offer would gain without it. */
export type Neutral = { readonly playerId: string } | { readonly position: Position } | "contender";

/** How a team values players: its opinion of each, its style and its record, but for `without`. */
export function teamEye(state: FranchiseState, data: FranchiseData, teamId: TeamId, without: Neutral | null = null): Eye {
  const config = data.tradeAi;
  const plain = publicEye(config);
  const real = playerIndex(state.players);
  const style = styleMultipliers(state, data, teamId);
  const starter = without !== "contender" && isContender(state, data, teamId) ? data.office.contender.starterFactor : 1;
  const readPlainly = without !== null && without !== "contender" && "playerId" in without ? without.playerId : null;
  const noStyleAt = without !== null && without !== "contender" && "position" in without ? without.position : null;
  return {
    base: (player) => {
      const read = player.id === readPlainly || !real.has(player.id) ? player.overall : opinion(state, data, teamId, player);
      const multiplier = player.position === noStyleAt ? 1 : (style[player.position] ?? 1);
      return config.positionWeight[player.position] * multiplier * curveValue(config.valueCurve, read);
    },
    factor: (role) => plain.factor(role) * (role === "starter" ? starter : 1),
    starterFactor: starter,
  };
}
