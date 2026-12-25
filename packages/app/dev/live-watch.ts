// Live play spike viewer (dev only): the watch list's pure parts (docs/PLAYTEST_LIVE_M3.md, Needs a
// human; the spec's resolved question 8). Joseph watches 20 fixed plays at 1x and says whether each
// is too short, about right or too long, whether he could tell why it gained that, and whether
// something looked wrong. No DOM, no Rng, no outcome logic: what each play did comes from the
// worker's reply.
//
// The list (watch-list.json) holds inputs, never outcomes, so it replays whatever the sim is now. It
// is a fair sample, not a pick: twenty consecutive seeds from 6,000,000, each over a situation, call
// and pair of teams drawn at random from real 2016 to 2023 inside runs. The full rule and the script
// that prints the list are in packages/app/test/watch-list.capture.ts. Never swap a play by hand.

import catalog from "../../../data/calls/catalog.json";
import type { LiveEndState } from "../../sim/src/live/types";
import type { LiveReply, LiveRequest } from "./live-protocol";
import { downText } from "./live-viewer";
import list from "./watch-list.json";

export type WatchRequest = LiveRequest & { readonly teams: readonly [number, number] };
export type PlayedReply = LiveReply & { readonly ok: true };

export const WATCH_LIST = list as unknown as readonly WatchRequest[];

export type Length = "short" | "right" | "long";

/** One play's marks. `saw` is what the play did when it was marked, so a later re-tune shows. */
export interface Marks {
  readonly length?: Length;
  readonly toldWhy?: boolean;
  readonly lookedWrong?: boolean;
  readonly note?: string;
  readonly saw?: { readonly yards: number; readonly seconds: number };
}

/** The marks for one play, and any made before a re-tune changed what the play does, oldest first. */
export interface Answer extends Marks {
  readonly earlier?: readonly Marks[];
}

/** The marks by seed. */
export type Answers = Readonly<Record<string, Answer>>;
/** A new mark, or undefined to take one back. */
export type Change = { readonly [K in "length" | "toldWhy" | "lookedWrong" | "note"]?: Marks[K] | undefined };

/** What a reload keeps: the marks, and apart from them the play on screen, so moving never writes a mark. */
export const WATCH_KEY = "clipboard-football.dev.live-watch-list.v1";
export const WATCH_AT_KEY = `${WATCH_KEY}.at`;

export const LENGTH_WORDS: Readonly<Record<Length, string>> = { short: "too short", right: "about right", long: "too long" };

const END_WORDS: Readonly<Record<LiveEndState, string>> = {
  tackled: "tackled",
  touchdown: "touchdown",
  safety: "safety",
  fumbleLost: "fumble, lost",
  fumbleRetained: "fumble, kept",
  outOfBounds: "out of bounds",
  whistled: "whistled dead",
};

const LABELS: ReadonlyMap<string, string> = new Map(catalog.screens.flatMap((s) => s.choices.map((c): [string, string] => [c.id, c.label])));
/** The game's own menu label for a formation or a defense. */
const label = (id: string): string => LABELS.get(id) ?? id;

export function situationText(r: LiveRequest): string {
  const y = r.yardLine100;
  const spot = y === 50 ? "midfield" : y > 50 ? `own ${100 - y}` : `opponent ${y}`;
  return `${downText(r.down, r.distance, y)}, ${spot}`;
}

export function callText(r: LiveRequest): string {
  return `${label(r.formation)} inside run against ${label(r.preset)}`;
}

export function seedText(r: WatchRequest): string {
  return `Seed ${r.seed}, teams ${r.teams[0]} and ${r.teams[1]}`;
}

/** Snap to whistle, seconds. */
export function whistleSeconds(r: PlayedReply): number {
  return ((r.record.ticks.length - 1) * r.record.tickMs) / 1000;
}

const yardsText = (yards: number): string => `${yards > 0 ? "+" : ""}${yards} yd`;

export function outcomeText(r: PlayedReply): string {
  return `${yardsText(r.yards)}, ${END_WORDS[r.endState]}. Whistle at ${whistleSeconds(r).toFixed(2)} s.`;
}

const hasMarks = (a: Marks): boolean => a.length !== undefined || a.toldWhy !== undefined || a.lookedWrong !== undefined || (a.note ?? "").trim() !== "";

/**
 * The marks split by the play they are about: `now`, for what the play does today, and `earlier`, made
 * when it did something else. Until the play has loaded there is nothing to tell them apart by.
 */
export function splitAnswer(a: Answer | undefined, r: LiveReply | undefined): { readonly now: Marks; readonly earlier: readonly Marks[] } {
  const { earlier = [], ...marks } = a ?? {};
  if (r?.ok !== true || !hasMarks(marks) || (marks.saw?.yards === r.yards && marks.saw.seconds === whistleSeconds(r))) return { now: marks, earlier };
  return { now: {}, earlier: [...earlier, marks] };
}

/** The answer with one change to today's marks. Marks about an earlier version of the play are kept beside them, never merged in. */
export function mark(a: Answer | undefined, change: Change, r: PlayedReply): Answer {
  const { now, earlier } = splitAnswer(a, r);
  const next = Object.fromEntries(Object.entries({ ...now, ...change }).filter(([, v]) => v !== undefined));
  return { ...next, saw: { yards: r.yards, seconds: whistleSeconds(r) }, ...(earlier.length === 0 ? {} : { earlier }) };
}

/** All three questions answered; the note is optional. */
export function isAnswered(a: Marks): boolean {
  return a.length !== undefined && a.toldWhy !== undefined && a.lookedWrong !== undefined;
}

/** A line when the play had marks from before the sim was re-tuned, else "". */
export function changedText(earlier: readonly Marks[]): string {
  const a = earlier.at(-1);
  return a === undefined ? "" : `This play has changed since you marked it. Your earlier answer is kept. ${sawText(a)} ${marksText(a)}`;
}

const sawText = (a: Marks): string => (a.saw === undefined ? "What the play did then wasn't saved." : `It was ${yardsText(a.saw.yards)}, whistle at ${a.saw.seconds.toFixed(2)} s.`);

const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function parseMarks(v: unknown): Marks {
  const { length, toldWhy, lookedWrong, note, saw } = obj(v);
  const { yards, seconds } = obj(saw);
  return {
    ...(length === "short" || length === "right" || length === "long" ? { length } : {}),
    ...(typeof toldWhy === "boolean" ? { toldWhy } : {}),
    ...(typeof lookedWrong === "boolean" ? { lookedWrong } : {}),
    ...(typeof note === "string" ? { note } : {}),
    ...(typeof yards === "number" && typeof seconds === "number" ? { saw: { yards, seconds } } : {}),
  };
}

/** Reads the saved marks; anything missing or malformed is dropped, never thrown on. */
export function parseAnswers(text: string | null): Answers {
  let raw: Record<string, unknown> = {};
  try {
    raw = obj(JSON.parse(text ?? "{}"));
  } catch {
    // Not JSON: start fresh.
  }
  const saved = obj(raw["answers"]);
  const answers: Record<string, Answer> = {};
  for (const { seed } of WATCH_LIST) {
    if (saved[seed] === undefined) continue;
    const old = obj(saved[seed])["earlier"];
    const earlier = Array.isArray(old) ? old.map(parseMarks).filter(hasMarks) : [];
    answers[seed] = { ...parseMarks(saved[seed]), ...(earlier.length === 0 ? {} : { earlier }) };
  }
  return answers;
}

/** The play a reload opens on. */
export function parseAt(text: string | null): number {
  const at = Number(text ?? 0);
  return Number.isInteger(at) && at >= 0 && at < WATCH_LIST.length ? at : 0;
}

const yesNo = (v: boolean | undefined): string => (v === undefined ? "not answered" : v ? "yes" : "no");

function marksText(a: Marks): string {
  const note = (a.note ?? "").trim().replace(/\s+/g, " ");
  return `Length: ${a.length === undefined ? "not answered" : LENGTH_WORDS[a.length]}. Could tell why: ${yesNo(a.toldWhy)}. Looked wrong: ${yesNo(a.lookedWrong)}.${note === "" ? "" : ` Note: ${note}`}`;
}

/**
 * The plain text Copy results gives: a tally of the marks on the plays as they are now, then every
 * play with its inputs, what it did and its marks. Marks from before a re-tune are listed as earlier
 * and never counted.
 */
export function resultsText(replies: readonly (LiveReply | undefined)[], answers: Answers): string {
  const split = WATCH_LIST.map((r, i) => splitAnswer(answers[r.seed], replies[i]));
  const n = (f: (a: Marks) => boolean): number => split.filter((x) => f(x.now)).length;
  const old = split.reduce((k, x) => k + x.earlier.length, 0);
  const lines = [
    "Live play watch list",
    `Answered in full: ${n(isAnswered)} of ${WATCH_LIST.length}`,
    `Length: too short ${n((a) => a.length === "short")}, about right ${n((a) => a.length === "right")}, too long ${n((a) => a.length === "long")}`,
    `Could tell why it gained that: yes ${n((a) => a.toldWhy === true)}, no ${n((a) => a.toldWhy === false)}`,
    `Something looked wrong: yes ${n((a) => a.lookedWrong === true)}, no ${n((a) => a.lookedWrong === false)}`,
    ...(old === 0 ? [] : [`Earlier answers, about plays that have changed since (not counted above): ${old}`]),
  ];
  WATCH_LIST.forEach((r, i) => {
    const reply = replies[i];
    const { now, earlier } = split[i] as (typeof split)[number];
    lines.push("", `Play ${i + 1}. ${seedText(r)}. ${situationText(r)}. ${callText(r)}.`);
    lines.push(`  ${reply === undefined ? "Not loaded." : reply.ok ? `${outcomeText(reply)} Why line: ${reply.why}` : `Error: ${reply.message}`}`);
    lines.push(`  ${marksText(now)}`);
    for (const a of earlier) lines.push(`  Earlier answer, before the play changed. ${sawText(a)} ${marksText(a)}`);
  });
  return `${lines.join("\n")}\n`;
}
