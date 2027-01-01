// Roster moves (M6 A, docs/specs/m6a-roster-moves-build.md): the user signs free players and cuts his
// own. evaluateMove previews a move without changing anything; makeMove gives the same answer and,
// when it is `accepted`, applies the move and logs it with the week. Any other answer leaves the state
// as it was (Locked 8). A cut and a signing in one request are one move, judged on the roster they
// leave, so a lone kicker can be swapped. The AI teams' own moves are fill.ts's.
//
// Only a franchise created with `settings.office.moves` has them: with the switch off every request
// answers `movesOff`. A move is allowed whenever a trade is, and after the trade deadline too
// (trade.ts rosterWindow).
//
// The rosters stay the live truth. The log exists so a save can be checked: movesProblem adds up the
// draft, the trades and the moves and compares that with every roster.

import type { FranchiseData, FranchiseState, FreeAgent, MoveAnswer, MovePreview, MoveRecord, MoveRequest, TeamSummary } from "../../../shared/src/franchise";
import { cutThisSeason, freePool, moveRecords, movesOn, numberSigned, ratedRoster, withMoves } from "./fill";
import type { FillMove } from "./fill";
import { gamesToPlay } from "./injuries";
import { rosterLimits } from "./limits";
import { byOverallThenId, overalls } from "./overall";
import { playerIndex } from "./pool";
import { openWeek } from "./season";
import { leagueSummaries } from "./summary";
import { rosterWindow } from "./trade";
import type { RatedPlayer } from "./trade-ai";
import { currentPlayers, withTradedProject } from "./training";

/** Every player on no roster, in board order (overall descending, ties by id). */
export function freeAgents(state: FranchiseState, data: FranchiseData): FreeAgent[] {
  const index = playerIndex(currentPlayers(state));
  const mine = ratedRoster(state, data, state.settings.userTeam);
  const cut = cutThisSeason(state, state.settings.userTeam);
  const most = gamesToPlay(state, data, state.settings.userTeam);
  return freePool(state, data, state.settings.userTeam)
    .sort(byOverallThenId)
    .flatMap((r) => {
      const p = index.get(r.id);
      if (p === undefined) return [];
      const depthRank = 1 + mine.filter((x) => x.position === r.position && byOverallThenId(x, r) < 0).length;
      return [{ ...p, overall: r.overall, depthRank, cutThisSeason: cut.has(r.id), ...(r.out === undefined ? {} : { gamesLeft: r.out, outForSeason: r.out >= most }) }];
    });
}

interface Built {
  readonly answer: MoveAnswer;
  readonly moves: readonly MoveRecord[];
  /** The state after the move, when the answer is accepted. */
  readonly next: FranchiseState | null;
}

function badShape(request: MoveRequest): MoveAnswer | null {
  const sign: unknown = request?.sign ?? null;
  const cut: unknown = request?.cut ?? null;
  if (sign === null && cut === null) return { code: "badMove", reason: "noPlayer" };
  if ([sign, cut].some((id) => id !== null && typeof id !== "string")) return { code: "badMove", reason: "badId" };
  return sign === cut ? { code: "badMove", reason: "samePlayer" } : null;
}

function build(state: FranchiseState, data: FranchiseData, request: MoveRequest): Built {
  const refuse = (answer: MoveAnswer): Built => ({ answer, moves: [], next: null });
  if (!movesOn(state)) return refuse({ code: "movesOff" });
  const shut = rosterWindow(state);
  if (shut !== null) return refuse(shut.code === "gameInProgress" ? shut : { ...shut, openWeek: openWeek(state) });
  const shape = badShape(request);
  if (shape !== null) return refuse(shape);

  const teamId = state.settings.userTeam;
  const index = playerIndex(state.players);
  const ovr = overalls(currentPlayers(state), data.overallWeights);
  const sign = request.sign ?? null;
  const cut = request.cut ?? null;
  const rated = (id: string | null): RatedPlayer | null => {
    const p = id === null ? undefined : index.get(id);
    return p === undefined ? null : { id: p.id, position: p.position, overall: ovr.get(p.id) ?? 0 };
  };
  const signed = rated(sign);
  const dropped = rated(cut);
  if (sign !== null && signed === null) return refuse({ code: "unknownPlayer", playerId: sign });
  if (cut !== null && dropped === null) return refuse({ code: "unknownPlayer", playerId: cut });
  const holder = signed === null ? undefined : state.teams.find((t) => (state.rosters[t.id] ?? []).includes(signed.id));
  if (signed !== null && holder !== undefined) return refuse({ code: "notFree", playerId: signed.id, teamId: holder.id });
  const before = ratedRoster(state, data, teamId);
  if (dropped !== null && !before.some((p) => p.id === dropped.id)) return refuse({ code: "notYourPlayer", playerId: dropped.id, teamId });
  if (signed !== null && cutThisSeason(state, teamId).has(signed.id)) return refuse({ code: "cutThisSeason", playerId: signed.id });

  const after = [...before.filter((p) => p.id !== dropped?.id), ...(signed === null ? [] : [signed])];
  const limits = rosterLimits(data);
  const { rosterSize } = data.roster;
  // Only what this move makes worse is judged, so a roster from a build with other limits can be mended step by step.
  if (signed !== null && after.length > rosterSize) return refuse({ code: "rosterFull", count: after.length, rosterSize });
  if (signed !== null) {
    const { position } = signed;
    const count = after.filter((p) => p.position === position).length;
    if (count > limits[position].max && dropped?.position !== position) return refuse({ code: "positionMax", position, count, max: limits[position].max });
  }
  if (dropped !== null) {
    const { position } = dropped;
    const count = after.filter((p) => p.position === position).length;
    if (count < limits[position].min && signed?.position !== position) return refuse({ code: "positionMin", position, count, min: limits[position].min });
  }

  const numbers: Record<string, number> = { ...state.numbers };
  if (dropped !== null) Reflect.deleteProperty(numbers, dropped.id);
  const ids = after.map((p) => p.id);
  const unnumbered = numberSigned(state, data, teamId, ids, signed === null ? [] : [signed], numbers);
  if (unnumbered !== null) return refuse({ code: "noJerseyNumber", teamId, playerId: unnumbered.id, position: unnumbered.position });
  const made: FillMove[] = [...(dropped === null ? [] : [{ kind: "cut" as const, player: dropped }]), ...(signed === null ? [] : [{ kind: "sign" as const, player: signed }])];
  const moves = moveRecords(state, openWeek(state), teamId, made);
  return { answer: { code: "accepted" }, moves, next: withMoves(withTradedProject({ ...state, rosters: { ...state.rosters, [teamId]: ids }, numbers }), moves) };
}

/** The answer makeMove would give, with the user's team before and after and what would be logged. Changes nothing. */
export function evaluateMove(state: FranchiseState, data: FranchiseData, request: MoveRequest): MovePreview {
  const { answer, moves, next } = build(state, data, request);
  if (next === null) return { answer, before: null, after: null, moves };
  const mine = (s: FranchiseState): TeamSummary | null => leagueSummaries(s, data).find((t) => t.teamId === s.settings.userTeam) ?? null;
  return { answer, before: mine(state), after: mine(next), moves };
}

export interface MoveOutcome {
  /** The state after the move when accepted; otherwise the state given, unchanged. */
  readonly state: FranchiseState;
  readonly answer: MoveAnswer;
  /** The logged moves, the cut first. Empty when refused. */
  readonly moves: readonly MoveRecord[];
}

/** Makes the move: an accepted one is applied and logged with the week; any other answer changes nothing. */
export function makeMove(state: FranchiseState, data: FranchiseData, request: MoveRequest): MoveOutcome {
  const { answer, moves, next } = build(state, data, request);
  return { state: next ?? state, answer, moves };
}

/**
 * How a parsed save's moves fail to hang together with its draft, trades and rosters, or null
 * (save.ts). For each team and player: drafted by the team, plus signings and trades in, minus cuts
 * and trades out, is 1 when he is on its roster and 0 when he is not. The order of the log doesn't
 * matter, and no rule or data is read. With roster moves off the only check is that no moves are stored.
 */
export function movesProblem(state: FranchiseState): string | null {
  if (!movesOn(state)) return state.moves === undefined ? null : "roster moves are stored and the franchise has them off";
  const index = playerIndex(state.players);
  const teams = new Set(state.teams.map((t) => t.id));
  const ledger = new Map<string, Map<string, number>>(state.teams.map((t) => [t.id, new Map<string, number>()]));
  const add = (teamId: string, playerId: string, n: number): void => {
    const team = ledger.get(teamId);
    team?.set(playerId, (team.get(playerId) ?? 0) + n);
  };
  for (const m of state.moves ?? []) {
    if (!teams.has(m.teamId)) return `a move names ${m.teamId}, a team not in the league`;
    if (!index.has(m.playerId)) return `a move names unknown player ${m.playerId}`;
    if (m.season > state.season.index) return `a move is in season ${m.season}, the franchise is in season ${state.season.index}`;
    add(m.teamId, m.playerId, m.kind === "sign" ? 1 : -1);
  }
  for (const p of state.draft.picks) add(state.draft.slots[p.overallPick - 1] ?? "", p.playerId, 1);
  for (const t of state.trades) {
    for (const [ids, from, to] of [
      [t.give, state.settings.userTeam, t.partner],
      [t.get, t.partner, state.settings.userTeam],
    ] as const) {
      for (const id of ids) {
        add(from, id, -1);
        add(to, id, 1);
      }
    }
  }
  for (const t of state.teams) {
    const held = new Set(state.rosters[t.id] ?? []);
    const entries = ledger.get(t.id) ?? new Map<string, number>();
    for (const id of held) if (entries.get(id) !== 1) return `${id} is on ${t.id}, which the draft, the trades and the moves don't explain`;
    for (const [id, n] of entries) if (n !== 0 && !held.has(id)) return `${id} is not on ${t.id}, where the draft, the trades and the moves put him`;
  }
  return null;
}
