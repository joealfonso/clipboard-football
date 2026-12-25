// Live deep pass prototype viewer (dev only): the watch list's pure parts. Ten fixed plays, the same
// three questions as the inside run's page, and the text Copy results gives. No DOM, no Rng.
//
// The list (pass-watch-list.json) holds inputs, never outcomes. It was fixed before any of its plays
// was run: ten consecutive seeds from 7,000,000, each with a defense, situation and pair of teams set
// by hand to vary them. Never swap a play for how it came out.

import catalog from "../../../data/calls/catalog.json";
import { downText } from "./live-viewer";
import type { PassReply, PassRequest } from "./pass-protocol";
import list from "./pass-watch-list.json";

export const PASS_LIST = list as unknown as readonly PassRequest[];
export const PASS_KEY = "clipboard-football.dev.live-pass-watch-list.v1";
export const PASS_AT_KEY = `${PASS_KEY}.at`;

export interface PassMarks {
  readonly length?: "short" | "right" | "long";
  readonly toldWhy?: boolean;
  readonly lookedWrong?: boolean;
  readonly note?: string;
  /** What the play did when he marked it, so marks on a play that has changed since are not counted. */
  readonly saw?: string;
}
export type PassAnswers = Readonly<Record<string, PassMarks>>;
export type Played = PassReply & { readonly ok: true };

const LENGTH = { short: "too short", right: "about right", long: "too long" } as const;
const LABELS: ReadonlyMap<string, string> = new Map(catalog.screens.flatMap((s) => s.choices.map((c): [string, string] => [c.id, c.label])));
const label = (id: string): string => LABELS.get(id) ?? id;

export function situation(r: PassRequest): string {
  const y = r.yardLine100;
  return `${downText(r.down, r.distance, y)}, ${y === 50 ? "midfield" : y > 50 ? `own ${100 - y}` : `opponent ${y}`}`;
}
export const call = (r: PassRequest): string => `${label(r.formation)} deep pass against ${label(r.preset)}`;
export const seeds = (r: PassRequest): string => `Seed ${r.seed}, teams ${r.teams[0]} and ${r.teams[1]}`;

const yardsText = (y: number): string => `${y > 0 ? "+" : ""}${y} yd`;
export function outcome(r: Played): string {
  const s = (((r.record.ticks.length - 1) * r.record.tickMs) / 1000).toFixed(2);
  const end = r.endState === "touchdown" ? ", touchdown" : r.endState === "outOfBounds" ? ", out of bounds" : r.endState === "fumbleLost" ? ", fumble lost" : r.endState === "safety" ? ", safety" : "";
  const what = r.outcome === "complete" ? `Complete, ${yardsText(r.yards)}${end}` : r.outcome === "sacked" ? `Sack, ${yardsText(r.yards)}${end}` : r.outcome === "intercepted" ? `Intercepted${end}` : "Incomplete";
  return `${what}. Whistle at ${s} s.`;
}

/** His marks on the play as it is now: marks made when it did something else don't count. */
export function marksOn(a: PassMarks | undefined, r: PassReply | undefined): PassMarks {
  return a === undefined || (r?.ok === true && a.saw !== undefined && a.saw !== outcome(r)) ? {} : a;
}
export const answered = (a: PassMarks): boolean => a.length !== undefined && a.toldWhy !== undefined && a.lookedWrong !== undefined;

export function parsePassAnswers(text: string | null): PassAnswers {
  try {
    const raw = JSON.parse(text ?? "{}") as { answers?: Record<string, Record<string, unknown>> } | null;
    const out: Record<string, PassMarks> = {};
    for (const { seed } of PASS_LIST) {
      const m = raw?.answers?.[seed];
      if (typeof m !== "object" || m === null) continue;
      const { length, toldWhy, lookedWrong, note, saw } = m;
      out[seed] = {
        ...(length === "short" || length === "right" || length === "long" ? { length } : {}),
        ...(typeof toldWhy === "boolean" ? { toldWhy } : {}),
        ...(typeof lookedWrong === "boolean" ? { lookedWrong } : {}),
        ...(typeof note === "string" ? { note } : {}),
        ...(typeof saw === "string" ? { saw } : {}),
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function parsePassAt(text: string | null): number {
  const i = Number(text ?? 0);
  return Number.isInteger(i) && i >= 0 && i < PASS_LIST.length ? i : 0;
}

const yesNo = (v: boolean | undefined): string => (v === undefined ? "not answered" : v ? "yes" : "no");

export function passResults(replies: readonly (PassReply | undefined)[], answers: PassAnswers): string {
  const now = PASS_LIST.map((r, i) => marksOn(answers[r.seed], replies[i]));
  const n = (f: (a: PassMarks) => boolean): number => now.filter(f).length;
  const lines = [
    "Live deep pass watch list",
    `Answered in full: ${n(answered)} of ${PASS_LIST.length}`,
    `Length: too short ${n((a) => a.length === "short")}, about right ${n((a) => a.length === "right")}, too long ${n((a) => a.length === "long")}`,
    `Could tell why it ended that way: yes ${n((a) => a.toldWhy === true)}, no ${n((a) => a.toldWhy === false)}`,
    `Something looked wrong: yes ${n((a) => a.lookedWrong === true)}, no ${n((a) => a.lookedWrong === false)}`,
  ];
  PASS_LIST.forEach((r, i) => {
    const m = replies[i];
    const a = now[i] as PassMarks;
    const note = (a.note ?? "").trim().replace(/\s+/g, " ");
    lines.push("", `Play ${i + 1}. ${seeds(r)}. ${situation(r)}. ${call(r)}.`);
    lines.push(`  ${m === undefined ? "Not loaded." : m.ok ? `${outcome(m)} Why line: ${m.why}` : `Error: ${m.message}`}`);
    lines.push(`  Length: ${a.length === undefined ? "not answered" : LENGTH[a.length]}. Could tell why: ${yesNo(a.toldWhy)}. Looked wrong: ${yesNo(a.lookedWrong)}.${note === "" ? "" : ` Note: ${note}`}`);
  });
  return `${lines.join("\n")}\n`;
}
