// Sim ahead (docs/specs/m3-sim-through-and-speed.md): a stretch of the game handed to the coach, where
// each kind ends, and the line that says what happened in it. Pure.

import type { Drive } from "@clipboard-football/sim";
import type { DecisionRequest, GameEvent, PlayEvent, Team } from "../engine/types";
import { driveSpans, driveSummaryText, type DriveRules } from "./gamelog";
import { periodText } from "./text";

export type StretchKind = "drive" | "quarter" | "half" | "game";

/** Before each answer of a stretch (designed): the time to take over. */
export const STRETCH_WAIT_MS = 50;
export const STRETCH_FAILED = "The coach couldn't make this call. Make it yourself.";

export interface Stretch {
  readonly kind: StretchKind;
  /** "Simming to the end of the half". */
  readonly line: string;
  /** What it started from: the events before it, the drives ended by then, the period played and the score. */
  readonly from: { readonly events: number; readonly drives: number; readonly period: number; readonly score: { readonly home: number; readonly away: number } };
  /** Take over was pressed with an answer out: the next request is his. */
  taken: boolean;
  /** Its latest play, when the field only moved to the new spot: the end of the stretch draws its whistle frame. */
  undrawn: PlayEvent | null;
}

/** Why Sim ahead is off as a whole, or null. */
export function simAheadOff(o: { readonly started: boolean; readonly final: boolean; readonly halftime: boolean }): string | null {
  if (o.final) return "the game is over";
  if (!o.started) return "after the coin toss";
  return o.halftime ? "start the second half first" : null;
}

/** The period a request's stretch plays in: at the overtime toss, the one the toss opens. */
export function stretchPeriod(req: DecisionRequest): number {
  const s = req.state;
  return s === null ? 1 : s.phase === "overtimeToss" ? s.period + 1 : s.period;
}

/** The end each kind plays to from a request, as the menu's rows ("End of the half") and the rail say it. A drive is on from its first call, before the box score has a play of it. */
export function stretchEnds(req: DecisionRequest | null, regulation: number): Readonly<Record<StretchKind, string>> {
  const period = req === null ? 1 : stretchPeriod(req);
  return {
    drive: req?.state?.phase === "scrimmage" ? "end of this drive" : "end of the next drive",
    quarter: period > regulation ? "end of overtime" : `end of the ${periodText(period, regulation)} quarter`,
    half: "end of the half",
    game: "end of the game",
  };
}

const drivesEnded = (events: readonly GameEvent[], rules: DriveRules): number => driveSpans(events, rules).filter((d) => !d.open).length;

export function startStretch(kind: StretchKind, req: DecisionRequest, events: readonly GameEvent[], rules: DriveRules): Stretch {
  const score = req.state?.score ?? { home: 0, away: 0 };
  return { kind, line: `Simming to the ${stretchEnds(req, rules.regulationPeriods)[kind]}`, from: { events: events.length, drives: drivesEnded(events, rules), period: stretchPeriod(req), score }, taken: false, undrawn: null };
}

/** Whether the stretch is over at `next` (null: the game is final), with the game's events up to it. */
export function stretchOver(s: Stretch, next: DecisionRequest | null, events: readonly GameEvent[], rules: DriveRules): boolean {
  if (next === null || s.taken) return true;
  const at = next.state;
  switch (s.kind) {
    case "drive":
      return at?.phase !== "try" && drivesEnded(events, rules) > s.from.drives;
    case "quarter":
      return at?.phase === "overtimeToss" || stretchPeriod(next) !== s.from.period;
    case "half":
      return stretchPeriod(next) > rules.periodsPerHalf;
    case "game":
      return false;
  }
}

/** The calling screen's summary: a label over a text, for a drive or a stretch. */
export interface StretchSummary {
  readonly label: string;
  /** What the text's numbers count, where the screen has room for it: after the label. */
  readonly counts?: string;
  readonly text: string;
}

/** The small label over the text: "Simmed: plays and kicks, then points". */
export const summaryLabel = (s: StretchSummary): string => (s.counts === undefined ? s.label : `${s.label}: ${s.counts}`);

/**
 * What the stretch did: one drive reads as the drive summary, for either team (`drive`: the last one
 * that closed in it); anything else as its plays, kicks and tries included, and the points each team
 * scored in it, his first. Null when nothing ran.
 */
export function stretchSummary(s: Stretch, events: readonly GameEvent[], drive: Drive | null, names: Readonly<Record<Team, string>>, rules: DriveRules, human: Team): StretchSummary | null {
  const plays = events.slice(s.from.events).filter((e): e is PlayEvent => e.t === "play");
  const last = plays.at(-1);
  if (last === undefined) return null;
  const drives = driveSpans(events, rules).filter((d) => d.end >= s.from.events);
  if (drive !== null && drives.length === 1 && drives[0]?.open === false) return { label: `${names[drive.team]} drive`, text: driveSummaryText(drive) };
  const points = (t: Team): string => `${names[t]} ${last.after.score[t] - s.from.score[t]}`;
  return { label: "Simmed", counts: "plays and kicks, then points", text: `${plays.length} play${plays.length === 1 ? "" : "s"}. ${points(human)}, ${points(human === "home" ? "away" : "home")}.` };
}
