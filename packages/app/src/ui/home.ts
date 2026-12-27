// Home, the calling screen in front of today's menus (docs/specs/m3-calling-screen-playbook-and-routes.md,
// "First slice"): the coordinator's picks on keys 1 to 3, then All calls, Same call and Timeout. The
// screen itself is in the menu state machine (menu.ts). This module turns a recommendation into picks
// and words, keeps track of what was asked and answered, and reads Home's keys. No DOM and no sim.
//
// A pick is never called by habit (FS2): on Home a number only shows a call and Enter calls the
// highlighted one, which starts on All calls.

import type { ReasonsConfig, ReasonText, RecommendCoach, Recommendation, RecommendedCall } from "@clipboard-football/shared";
import type { DecisionRequest } from "../engine/types";
import { homeReason, reasonProblem, type ReasonFacts } from "./advice";
import { pathLegal, pathOf } from "./recent";
import { whyOf, type Why } from "./why";

/** Off until the whole slice is built (step 7). Nothing asks for advice and no screen changes while it is off. */
export const HOME_ON: boolean = false;

/** With no reply for this long, Home says there are no picks. */
export const REPLY_WAIT_MS = 2000;

const MAX_PICKS = 3;
/** Confidence 1 to 3 in words, least first. */
export const CONFIDENCE = { 1: "Leans", 2: "Likes it", 3: "Strong pick" } as const;

export const PICKS_COMING = "Picks are on the way.";
export const NO_PICKS = "No picks for this snap.";
export const CLOSE_CALL = "Close call between 1 and 2. ";

export type PickKey = "1" | "2" | "3";

/** One of the coordinator's picks, ready to show. */
export interface HomePick {
  readonly key: PickKey;
  /** The play, or the choice on fourth down: "Short pass", "Go for it". */
  readonly title: string;
  /** What goes under it: the formation, the package, "Shotgun, Short pass", "47 yards". */
  readonly sub: string;
  readonly confidence: (typeof CONFIDENCE)[keyof typeof CONFIDENCE];
  readonly call: RecommendedCall;
  /** The answer that makes this call, legal on this request. */
  readonly path: readonly string[];
  /** "Short pass: Coaches go to Inside run more often here." */
  readonly reason: string;
  /** What the Why sheet says about it, numbers and all; none of it is for Home. */
  readonly why: Why;
}

// ---------------------------------------------------------------- which requests have advice (FS3)

/** Whether the coordinator has advice on this request: a call, a try, or a dead ball where a timeout is legal. */
export function hasAdvice(req: DecisionRequest): boolean {
  if (req.kind === "offenseCall" || req.kind === "defenseCall" || req.kind === "try") return true;
  return req.kind === "continue" && req.screens[0]?.options.some((o) => o.id === "timeout" && o.legal) === true;
}

// ---------------------------------------------------------------- a recommendation as picks

export interface PickWords {
  readonly labels: Readonly<Record<string, string>>;
  readonly presetPackage: Readonly<Record<string, string>>;
  readonly reasons: ReasonsConfig;
  readonly rosters: ReasonFacts["rosters"];
}

const named = (labels: PickWords["labels"], id: string): string => labels[id] ?? id;

/** The play and what goes under it. */
function playText(call: RecommendedCall, { labels, presetPackage }: PickWords): { readonly title: string; readonly sub: string } {
  if (call.side === "defense") return { title: named(labels, call.call), sub: named(labels, presetPackage[call.call] ?? "") };
  return { title: named(labels, call.twoPointPlay ?? call.call), sub: call.formation === undefined ? "" : named(labels, call.formation) };
}

type Option = Recommendation["plays"][number];

/** Whether the answer makes the very call Home names; each part of the call has to be on its path. */
function pathMakes(path: readonly string[], call: RecommendedCall, req: DecisionRequest): boolean {
  // A preset's path is its package, then the preset (pathLegal has the package lead to it).
  if (call.side === "defense") return req.kind === "defenseCall" && path.length === 2 && path[1] === call.call;
  if (req.kind !== "offenseCall" && req.kind !== "try") return false;
  const two = req.kind === "try";
  if (two !== (call.call === "goForTwo") || two !== (call.twoPointPlay !== undefined)) return false;
  const inner = pathOf({ ...call, call: call.twoPointPlay ?? call.call }, req);
  const want = inner === null ? null : two ? ["goForTwo", ...inner] : inner;
  return want !== null && want.length === path.length && want.every((id, i) => id === path[i]);
}

/** Fourth down (FS4): the decision's options are the picks. With only going for it, or nothing, the plays are. */
function choicesOf(r: Recommendation, req: DecisionRequest, words: PickWords): { readonly option: Option; readonly title: string; readonly sub: string; readonly named: boolean; readonly play: boolean }[] {
  const options = req.kind === "offenseCall" ? (r.decision?.options ?? []) : [];
  if (!options.some((o) => o.id !== "go")) return r.plays.map((option) => ({ option, ...playText(option.call, words), named: true, play: true }));
  return options.map((option) => {
    const play = playText(option.call, words);
    // "Go for it" on a kick, or a punt's choice with a field goal's call, names a call it doesn't make.
    if (option.id === "go") return { option, title: "Go for it", sub: `${play.sub}, ${play.title}`, named: option.call.side === "offense" && option.call.formation !== undefined, play: false };
    return { option, title: play.title, named: option.call.call === option.id, play: false, sub: option.id === "fieldGoal" && req.kind === "offenseCall" ? `${req.fieldGoalYards} yards` : "" };
  });
}

function reasonLine(title: string, reason: ReasonText, facts: ReasonFacts, warn: (text: string) => void): string {
  const problem = reasonProblem(reason, facts);
  if (problem === null) return `${title}: ${homeReason(reason, facts.reasons)}`;
  warn(`The reason for ${title} isn't shown: ${problem}.`);
  return `${title}: no reason to show.`;
}

/** Home's picks for a request: at most three, best first, those the engine wouldn't take now, or whose path makes another call, left out. Throws on a reply it can't read. */
export function readPicks(r: Recommendation, req: DecisionRequest, words: PickWords, warn: (text: string) => void): HomePick[] {
  const facts: ReasonFacts = { reasons: words.reasons, rosters: words.rosters, coach: r.coach };
  const legal = choicesOf(r, req, words).filter(({ option, title, named }) => {
    const problem = !pathLegal(option.path, req) ? "isn't legal" : !named || !pathMakes(option.path, option.call, req) ? "makes another call" : null;
    if (problem !== null) warn(`The pick ${title} (${option.path.join(" ")}) ${problem} on request ${req.seq}.`);
    return problem === null;
  });
  return legal.slice(0, MAX_PICKS).map(({ option, title, sub, play }, i): HomePick => {
    const confidence = (CONFIDENCE as Readonly<Record<number, HomePick["confidence"] | undefined>>)[option.confidence];
    if (confidence === undefined) throw new TypeError(`confidence ${String(option.confidence)}`);
    return { key: String(i + 1) as PickKey, title, sub, confidence, call: option.call, path: [...option.path], reason: reasonLine(title, option.reason, facts, warn), why: whyOf(option, play, r.clock, facts, warn) };
  });
}

// ---------------------------------------------------------------- what was asked, and what came back

interface Current {
  readonly game: object;
  readonly request: DecisionRequest;
  readonly state: "waiting" | "none" | "ready";
  readonly picks: readonly HomePick[];
  /** The whole reply, for the clock line and the Why sheet. */
  readonly advice: Recommendation | null;
}

export interface Ask {
  /** The game's own object: a franchise's and quick play's requests can share a seq. */
  readonly game: object;
  readonly request: DecisionRequest;
  /** Null when the advice files didn't load: there is nothing to ask for. */
  readonly words: PickWords | null;
  readonly send: (seq: number) => void;
  /** The wait ran out: Home has new words to show. */
  readonly onLate: () => void;
}

/**
 * The coordinator's side of the screen for the request that waits for the player. The worker answers
 * every `recommend` once and in order, so the asks are a queue and each reply belongs to the first one
 * with its seq. A reply to anything but the current ask is dropped.
 */
export class HomeAdvice {
  private asked: { readonly game: object; readonly seq: number }[] = [];
  private now: Current | null = null;
  private words: PickWords | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private touched = false;

  /** `on`: whether the app has Home at all. */
  constructor(readonly on: boolean = HOME_ON) {}

  /** Asks about a request once; `again` asks afresh (the player took over from Auto). */
  ask({ game, request, words, send, onLate }: Ask, again = false): void {
    if (!this.on || !hasAdvice(request) || (!again && this.now !== null && this.now.game === game && this.now.request.seq === request.seq)) return;
    clearTimeout(this.timer);
    this.touched = false;
    this.words = words;
    const current: Current = { game, request, state: words === null ? "none" : "waiting", picks: [], advice: null };
    this.now = current;
    if (words === null) return;
    this.asked.push({ game, seq: request.seq });
    send(request.seq);
    this.timer = setTimeout(() => {
      if (this.now !== current) return;
      this.now = { ...current, state: "none" };
      onLate();
    }, REPLY_WAIT_MS);
  }

  /** The player did something on Home, so a reply that comes after the wait must not change it any more. */
  touch(): void {
    this.touched = true;
  }

  /** A `recommendation` from the worker. True when the current request now has its answer. */
  reply(seq: number, advice: Recommendation | null): boolean {
    const at = this.asked.findIndex((a) => a.seq === seq);
    if (at < 0) return false;
    const [ask] = this.asked.splice(0, at + 1).slice(-1);
    const { now, words } = this;
    if (ask === undefined || now === null || words === null || now.game !== ask.game || now.request.seq !== seq || now.advice !== null) return false;
    const late = now.state === "none";
    if (late && this.touched) return false;
    clearTimeout(this.timer);
    this.now = { ...now, state: "none" };
    if (advice === null) return true;
    try {
      this.now = { ...now, state: "ready", advice, picks: readPicks(advice, now.request, words, (text) => console.warn(text)) };
    } catch (e) {
      console.warn(`The advice on request ${seq} can't be read`, e);
    }
    return true;
  }

  private for(game: object, request: DecisionRequest | null): Current | null {
    return this.now !== null && this.now.game === game && this.now.request.seq === request?.seq ? this.now : null;
  }

  picks(game: object, request: DecisionRequest | null): readonly HomePick[] {
    return this.for(game, request)?.picks ?? [];
  }

  /** Who gave the advice on screen; null until it comes. */
  coach(game: object, request: DecisionRequest | null): RecommendCoach | null {
    return this.for(game, request)?.advice?.coach ?? null;
  }

  /** What leads the first pick's reason when it and the second are near each other, else "". */
  close(game: object, request: DecisionRequest | null, highlighted: string): string {
    const now = this.for(game, request);
    if (now == null || now.advice === null || highlighted === "2" || highlighted === "3") return "";
    return closeOnHome(now.advice, now.picks) ? CLOSE_CALL : "";
  }

  /** The line under the picks: the highlighted pick's reason, else the first one's, or why there are no picks. */
  line(game: object, request: DecisionRequest | null, highlighted: string): string {
    const now = this.for(game, request);
    if (now?.state === "waiting") return PICKS_COMING;
    return (now?.picks.find((p) => p.key === highlighted) ?? now?.picks[0])?.reason ?? NO_PICKS;
  }
}

/** Whether the two calls the coordinator finds close are the ones Home shows as 1 and 2. */
function closeOnHome({ closeCall, decision, plays }: Recommendation, picks: readonly HomePick[]): boolean {
  const judged = decision?.options ?? plays;
  return closeCall && [0, 1].every((i) => picks[i] !== undefined && picks[i].call === judged[i]?.call);
}

// ---------------------------------------------------------------- the keys (FS2)

/** The rows' places in the order they are read: the picks are first on the screen and last in the list (menu.ts homeRows). */
export function readingOrder(list: readonly { readonly option?: string; readonly key: string }[]): number[] {
  const places = list.map((_, i) => i);
  const isPick = (i: number): boolean => isPickOption(list[i]?.option);
  return [...places.filter(isPick), ...places.filter((i) => !isPick(i))];
}

const PICK_OPTION = "pick";
/** The UI's own option id for a pick's row; never sent to the engine, which gets the call's path. */
export const pickOption = (key: PickKey): string => `${PICK_OPTION}${key}`;
export const isPickOption = (option: string | undefined): boolean => option !== undefined && /^pick[1-3]$/.test(option);

const PICKING = /^([1-7]|t|T|Escape|Backspace)$/;

/**
 * What a key does before the menu sees it: "swallow" it, move the highlight to a row, or null to let
 * the menu take it. With Home in the app a held key's repeats never pick, on any call menu: a held 4
 * would open All calls and then call Same call.
 */
export function homeKey(key: string, repeat: boolean, onHome: boolean, list: readonly { readonly option?: string; readonly key: string }[], highlight: number): "swallow" | number | null {
  if (repeat && PICKING.test(key)) return "swallow";
  if (!onHome) return null;
  if (key === " ") return "swallow";
  if (/^[1-7]$/.test(key) && key !== "4") {
    const row = list.findIndex((r) => r.key === key);
    return row < 0 ? "swallow" : row;
  }
  const order = readingOrder(list);
  const at = order.indexOf(highlight);
  const n = order.length;
  const to = key === "ArrowDown" ? Math.min(n - 1, at + 1) : key === "ArrowUp" ? Math.max(0, at - 1) : key === "ArrowRight" ? (at + 1) % n : key === "ArrowLeft" ? (at + n - 1) % n : null;
  return to === null ? null : (order[to] ?? "swallow");
}
