// Franchise mode's front door (docs/specs/m4-franchise-screens.md, slice 1: F1 to F4): the words
// the main menu's Franchise row, the entry screen and the new franchise setup show, derived from the
// stored record and the worker's replies only. Pure: no DOM, no storage, no sim. The snake is never
// computed here: the setup's preview reads the worker's slotPicks reply (W3).

import type { Bracket, DraftView, FranchisePhase, FranchiseTeam, Standings, TeamId } from "@clipboard-football/shared";
import type { LeagueFacts, SeasonView } from "../engine/protocol";
import { slotOf } from "./tokens";

/** The franchise's facts the menu reads from a stored record, before the worker has checked it. */
export interface StoredFranchise {
  readonly seed: number;
  readonly phase: FranchisePhase;
  readonly team: FranchiseTeam;
}

const PHASES: readonly FranchisePhase[] = ["draft", "regularSeason", "playoffs", "complete"];

/**
 * The seed, phase and user team of a stored franchise state, read defensively (the worker checks the
 * save in full when it loads it). null when the record doesn't carry them.
 */
export function readStoredFranchise(save: unknown): StoredFranchise | null {
  if (typeof save !== "object" || save === null) return null;
  const s = save as { seed?: unknown; phase?: unknown; settings?: { userTeam?: unknown }; teams?: unknown };
  const id = s.settings?.userTeam;
  if (typeof s.seed !== "number" || !PHASES.includes(s.phase as FranchisePhase) || typeof id !== "string" || !Array.isArray(s.teams)) return null;
  const team = (s.teams as unknown[]).find((t): t is FranchiseTeam => typeof t === "object" && t !== null && (t as { id?: unknown }).id === id && typeof (t as { nickname?: unknown }).nickname === "string" && typeof (t as { place?: unknown }).place === "string");
  return team === undefined ? null : { seed: s.seed, phase: s.phase as FranchisePhase, team };
}

/**
 * The teams a stored franchise holds, or null when the record doesn't carry them. The `teams` reply
 * goes by the seed and today's data/teams/names.json, so for a franchise written under another name
 * list it names other teams: an open franchise's names come from here.
 */
export function storedTeams(save: unknown): FranchiseTeam[] | null {
  const teams = typeof save === "object" && save !== null ? (save as { teams?: unknown }).teams : undefined;
  const ok = (t: unknown): t is FranchiseTeam => typeof t === "object" && t !== null && ["id", "place", "nickname"].every((k) => typeof (t as Record<string, unknown>)[k] === "string");
  return Array.isArray(teams) && teams.length > 0 && teams.every(ok) ? [...teams] : null;
}

const PHASE_WORD: Readonly<Record<FranchisePhase, string>> = { draft: "draft", regularSeason: "regular season", playoffs: "playoffs", complete: "season complete" };

/** F1's short form, from the stored record alone: "Herons, draft", "Herons, season complete". */
export function shortFranchiseNote(f: StoredFranchise): string {
  return `${f.team.nickname}, ${PHASE_WORD[f.phase]}`;
}

/** What the worker said after `load`, for F1's full form. Each part is the reply it came from. */
export interface FranchiseNoteFacts {
  readonly draft?: DraftView;
  readonly season?: SeasonView;
  readonly standings?: Standings;
  readonly bracket?: Bracket;
}

/** "3-1", or "3-1-1" with ties. */
export function recordText(r: { readonly wins: number; readonly losses: number; readonly ties: number }): string {
  return r.ties > 0 ? `${r.wins}-${r.losses}-${r.ties}` : `${r.wins}-${r.losses}`;
}

/**
 * F1's full form: "Herons, draft, round 12", "Herons, week 5, 3-1", "Herons, [round name]",
 * "Herons, season complete". Falls back to the short form for any part the facts don't carry.
 */
export function fullFranchiseNote(f: StoredFranchise, phase: FranchisePhase, facts: FranchiseNoteFacts): string {
  const nick = f.team.nickname;
  const short = shortFranchiseNote({ ...f, phase });
  switch (phase) {
    case "draft":
      return facts.draft !== undefined && !facts.draft.done ? `${nick}, draft, round ${facts.draft.round}` : short;
    case "regularSeason": {
      const week = facts.season?.openWeek ?? null;
      const mine = facts.standings?.teams.find((t) => t.teamId === f.team.id);
      if (week === null || mine === undefined) return short;
      return `${nick}, week ${week}, ${recordText(mine)}`;
    }
    case "playoffs": {
      const round = facts.season?.openRound ?? null;
      const name = round === null ? undefined : facts.bracket?.rounds.find((r) => r.round === round)?.name;
      return name === undefined ? short : `${nick}, ${name}`;
    }
    case "complete":
      return short;
  }
}

/** F2c's body line: what replacing loses ("Week 5, 3-1. This can't be undone."). */
export function replaceBody(note: string, nickname: string): string {
  const prefix = `${nickname}, `;
  const where = note.startsWith(prefix) ? note.slice(prefix.length) : "";
  return where === "" ? "This can't be undone." : `${where.charAt(0).toUpperCase()}${where.slice(1)}. This can't be undone.`;
}

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st. */
export function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th";
  return `${n}${suffix}`;
}

/**
 * F3's preview from the slotPicks reply (W3): "You pick 7th in round 1, 58th overall in round 2,
 * 71st in round 3." Round 1's pick is the slot itself, so it reads as a place in the round.
 */
export function slotPreview(picks: readonly number[]): string {
  const parts = picks.slice(0, 3).map((p, i) => (i === 0 ? `${ordinal(p)} in round 1` : i === 1 ? `${ordinal(p)} overall in round 2` : `${ordinal(p)} in round ${i + 1}`));
  return parts.length === 0 ? "" : `You pick ${parts.join(", ")}.`;
}

/** The lines under F3's rows: the snake, the random position or the preview, the seed. Counts from W2 and the teams reply, never literals. */
export function setupLines(o: { readonly teams: number; readonly league: LeagueFacts; readonly slot: number | "random"; readonly picks: readonly number[] | null }): string[] {
  const second = o.slot === "random" ? "With a random position you find out when the draft opens." : o.picks === null ? "" : slotPreview(o.picks);
  return [`Snake draft: ${o.teams} teams, ${o.league.rounds} rounds. The order reverses every round.`, second, "The seed sets the player pool, the teams, a random draft order and the schedule."].filter((l) => l !== "");
}

/** The conference's display name for a team's conference id (W2), or the id when the data lacks it. */
export function conferenceName(league: LeagueFacts | null, id: string): string {
  return league?.conferences.find((c) => c.id === id)?.name ?? id;
}

/** "Cobalt Bay Herons, Founders Conference, North". */
export function teamLine(t: FranchiseTeam, league: LeagueFacts | null): string {
  return `${t.place} ${t.nickname}, ${conferenceName(league, t.conference)}, ${t.division}`;
}

/**
 * A team's color slot (Decision 12) by its nickname (slotOf), for teamInk. A nickname with no fixed
 * slot takes the number in its id ("T07" is 7: the sim's teamId, "T" and the league index) mod 8.
 */
export function teamSlot(id: TeamId, nickname: string): number {
  const n = Number.parseInt(id.replace(/^\D+/, ""), 10);
  return slotOf({ nickname, index: Number.isFinite(n) ? n : 0 });
}

/** The next draft position after `slot` (Left -1, Right or Enter +1): Random, 1, 2 ... teams, wrapping. */
export function stepSlot(slot: number | "random", teams: number, d: 1 | -1): number | "random" {
  const order: (number | "random")[] = ["random", ...Array.from({ length: teams }, (_, i) => i + 1)];
  const i = Math.max(0, order.indexOf(slot));
  return order[(i + d + order.length) % order.length] as number | "random";
}

/**
 * FR23: after a new seed, the chosen team stays when its name is in the new league (its id and
 * division can change); otherwise the first team is chosen and `moved` names both, for the status line.
 */
export function keepTeam(chosen: FranchiseTeam | null, teams: readonly FranchiseTeam[]): { readonly team: FranchiseTeam | null; readonly moved: string | null } {
  const first = teams[0] ?? null;
  if (chosen === null) return { team: first, moved: null };
  const same = teams.find((t) => t.place === chosen.place && t.nickname === chosen.nickname);
  if (same !== undefined) return { team: same, moved: null };
  return { team: first, moved: first === null ? null : `The ${chosen.nickname} aren't in this league. Your team is now the ${first.nickname}.` };
}

/** F4's groups in league order (the teams order): "Founders Conference, North" and its teams. */
export function divisionGroups(teams: readonly FranchiseTeam[], league: LeagueFacts | null): { readonly heading: string; readonly teams: readonly FranchiseTeam[] }[] {
  const out: { heading: string; teams: FranchiseTeam[] }[] = [];
  for (const t of teams) {
    const heading = `${conferenceName(league, t.conference)}, ${t.division}`;
    const last = out[out.length - 1];
    if (last !== undefined && last.heading === heading) last.teams.push(t);
    else out.push({ heading, teams: [t] });
  }
  return out;
}

/** F4: a letter jumps to the next team after `from` whose place starts with it (wrapping); `from` when none does. */
export function jumpToLetter(teams: readonly FranchiseTeam[], from: number, letter: string): number {
  const l = letter.toLowerCase();
  for (let k = 1; k <= teams.length; k++) {
    const i = (from + k) % teams.length;
    if (teams[i]?.place.toLowerCase().startsWith(l) === true) return i;
  }
  return from;
}

/** Which save the main menu's highlight opens on (FR2): the one written later; "" or a missing time counts as never. */
export function laterSave(quick: string | null, franchise: string | null): "continue" | "franchise" | null {
  const q = quick === null ? null : Date.parse(quick);
  const f = franchise === null ? null : Date.parse(franchise);
  const qn = q === null || Number.isNaN(q) ? null : q;
  const fn = f === null || Number.isNaN(f) ? null : f;
  if (qn === null && fn === null) return quick !== null ? "continue" : franchise !== null ? "franchise" : null;
  if (fn === null) return "continue";
  if (qn === null) return "franchise";
  return fn > qn ? "franchise" : "continue";
}
