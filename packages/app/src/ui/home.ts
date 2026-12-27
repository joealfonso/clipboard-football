// Home, the calling screen in front of today's menus (docs/specs/m3-calling-screen-playbook-and-routes.md,
// "First slice"): the coordinator's picks on keys 1 to 3, then All calls, Same call and Timeout. The
// screen itself is in the menu state machine (menu.ts). This module turns a recommendation into picks
// and words, keeps track of what was asked and answered, and reads Home's keys. No DOM and no sim.
//
// A pick is never called by habit (FS2): on Home a number only shows a call and Enter calls the
// highlighted one, which starts on All calls.

import type { ClockAction, ReasonsConfig, ReasonText, RecommendCoach, Recommendation, RecommendedCall } from "@clipboard-football/shared";
import type { DecisionRequest } from "../engine/types";
import { homeReason, reasonProblem, type ReasonFacts } from "./advice";
import { pathLegal, pathOf } from "./recent";
import { whyOf, type Why } from "./why";

/** Off until the whole slice is built (step 7). Nothing asks for advice and no screen changes while it is off. */
export const HOME_ON: boolean = false;

/** With no reply for this long, Home says there are no picks. */
export const REPLY_WAIT_MS = 2000;

const MAX_PICKS = 3;
const LAST_DOWN = 4;
/** Confidence 1 to 3 in words, least first. */
export const CONFIDENCE = { 1: "Leans", 2: "Likes it", 3: "Strong pick" } as const;

export const PICKS_COMING = "Picks are on the way.";
export const NO_PICKS = "No picks for this snap.";
export const CLOSE_CALL = "Close call between 1 and 2. ";

/** The note on a row the coordinator would take: the try's, Timeout, Clock and the rows of the Clock screen. */
export const PICKED = "coordinator's pick";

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

/** The try's two rows as the coordinator sees them, in the rows' order, and the one it would take. */
interface TryPicks {
  readonly picks: readonly HomePick[];
  readonly best: HomePick | null;
}

/** The clock advice (FS5): its line, and the path to the row it is about. */
export interface HomeClock {
  readonly line: string;
  /** What the line opens with, in the heavier weight: "Clock: kneel". */
  readonly call: string;
  readonly path: readonly string[];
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

/** Whether the picks are a choice to go or to kick (FS4), not three plays. */
const goOrKick = (r: Recommendation, req: DecisionRequest): boolean => req.kind === "offenseCall" && (r.decision?.options ?? []).some((o) => o.id !== "go");

/** Home's heading when its picks are that choice. */
export const choiceTitle = (down: number): string => `${down === LAST_DOWN ? "4th down" : "Go or kick"}: coordinator's picks`;

interface Choice {
  readonly option: Option;
  readonly title: string;
  readonly sub: string;
  /** The title names the call it makes. */
  readonly named: boolean;
  readonly play: boolean;
}

/** Fourth down (FS4): the decision's options are the picks. With only going for it, or nothing, the plays are. */
function choicesOf(r: Recommendation, req: DecisionRequest, words: PickWords): Choice[] {
  const options = goOrKick(r, req) ? (r.decision?.options ?? []) : [];
  if (options.length === 0) return r.plays.map((option) => ({ option, ...playText(option.call, words), named: true, play: true }));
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
  const legal = choicesOf(r, req, words).filter((c) => fits(c, req, pathMakes, warn));
  return legal.slice(0, MAX_PICKS).map((c, i) => pickOf(c, String(i + 1) as PickKey, r, words, warn));
}

const factsOf = (r: Recommendation, words: PickWords): ReasonFacts => ({ reasons: words.reasons, rosters: words.rosters, coach: r.coach });

function fits({ option, title, named }: Choice, req: DecisionRequest, makes: typeof pathMakes, warn: (text: string) => void): boolean {
  const problem = !pathLegal(option.path, req) ? "isn't legal" : !named || !makes(option.path, option.call, req) ? "makes another call" : null;
  if (problem !== null) warn(`The pick ${title} (${option.path.join(" ")}) ${problem} on request ${req.seq}.`);
  return problem === null;
}

function pickOf({ option, title, sub, play }: Choice, key: PickKey, r: Recommendation, words: PickWords, warn: (text: string) => void): HomePick {
  const facts = factsOf(r, words);
  const confidence = (CONFIDENCE as Readonly<Record<number, HomePick["confidence"] | undefined>>)[option.confidence];
  if (confidence === undefined) throw new TypeError(`confidence ${String(option.confidence)}`);
  return { key, title, sub, confidence, call: option.call, path: [...option.path], reason: reasonLine(title, option.reason, facts, warn), why: whyOf(option, play, r.clock, facts, warn) };
}

const KICK_IT = "extraPoint";

/** The try's options (FS3), each under its row's own key. When the one the coordinator would take can't be taken, no row is its pick. */
export function readTry(r: Recommendation, req: DecisionRequest, words: PickWords, warn: (text: string) => void): TryPicks {
  const options = req.kind === "try" ? (r.decision?.options ?? []) : [];
  const makes: typeof pathMakes = (path, call, on) => (call.call === KICK_IT ? path.length === 1 && path[0] === KICK_IT : pathMakes(path, call, on));
  const read = options.map((option) => {
    const play = playText(option.call, words);
    const kick = option.id === KICK_IT;
    const choice: Choice = { option, title: named(words.labels, option.id), sub: kick ? "" : [play.sub, play.title].join(", "), named: option.call.call === option.id, play: false };
    const at = req.screens[0]?.options.findIndex((o) => o.id === option.id) ?? -1;
    return at >= 0 && fits(choice, req, makes, warn) ? pickOf(choice, String(at + 1) as PickKey, r, words, warn) : null;
  });
  return { picks: read.filter((p) => p !== null).sort((a, b) => Number(a.key) - Number(b.key)), best: read[0] ?? null };
}

const CLOCK_WORDS: Readonly<Record<ClockAction, string>> = { kneel: "kneel", spike: "spike", timeout: "timeout", hurryUp: "hurry-up", runClock: "run the clock" };

/** The clock's line (FS5), ending with where to do it; null with no advice, or advice for a row that is off. The try has none (FS3). */
export function readClock(r: Recommendation, req: DecisionRequest, words: PickWords, warn: (text: string) => void): HomeClock | null {
  const { clock } = r;
  if (clock === null || req.kind === "try") return null;
  const { action, path } = clock;
  const [place, want] = action === "timeout" ? ["T", ["timeout"]] : ["All calls, Clock", ["clock", action]];
  if (!Object.hasOwn(CLOCK_WORDS, action) || path.join() !== want.join() || !pathLegal(path, req)) {
    warn(`The clock advice ${action} (${path.join(" ")}) isn't legal on request ${req.seq}.`);
    return null;
  }
  const call = `Clock: ${CLOCK_WORDS[action]}`;
  const problem = reasonProblem(clock, factsOf(r, words));
  if (problem !== null) warn(`The clock advice's sentence isn't shown: ${problem}.`);
  return { call, path: [...path], line: `${call}. ${problem === null ? `${homeReason(clock, words.reasons)} ` : ""}${place}.` };
}

// ---------------------------------------------------------------- what was asked, and what came back

const NO_TRIES: TryPicks = { picks: [], best: null };

interface Current {
  readonly game: object;
  readonly request: DecisionRequest;
  readonly state: "waiting" | "none" | "ready";
  readonly picks: readonly HomePick[];
  readonly tries: TryPicks;
  readonly clock: HomeClock | null;
  /** The player went on from Home before the reply: the screens past it stay as they were drawn. */
  readonly passed: boolean;
  /** The whole reply. */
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
    const current: Current = { game, request, state: words === null ? "none" : "waiting", picks: [], tries: NO_TRIES, clock: null, passed: false, advice: null };
    this.now = current;
    if (words === null) return;
    this.asked.push({ game, seq: request.seq });
    send(request.seq);
    this.timer = setTimeout(() => {
      if (this.now?.request !== request || this.now.state !== "waiting") return;
      this.now = { ...this.now, state: "none" };
      onLate();
    }, REPLY_WAIT_MS);
  }

  /** The player did something on Home, so a reply that comes after the wait must not change it any more. */
  touch(): void {
    this.touched = true;
  }

  /** The player left Home for the screens past it. A note comes there only with the screen, so a reply after this moves none of their rows. */
  leave(): void {
    this.touch();
    if (this.now !== null) this.now = { ...this.now, passed: this.now.advice === null };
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
      const { request } = now;
      const warn = (text: string): void => console.warn(text);
      const clock = readClock(advice, request, words, warn);
      // The Why sheet has the clock's sentence only where the line stands.
      const said = clock === null ? { ...advice, clock: null } : advice;
      this.now = { ...now, state: "ready", advice, clock, tries: readTry(said, request, words, warn), picks: readPicks(said, request, words, warn) };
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

  /** The try's two options: the Why sheet's tabs there, and the row that has the note and the reason. */
  tries(game: object, request: DecisionRequest | null): TryPicks {
    return this.for(game, request)?.tries ?? NO_TRIES;
  }

  /** The clock advice on Home and Continue, or past Home (`past`) when it was there as the player went on. */
  clock(game: object, request: DecisionRequest | null, past = false): HomeClock | null {
    const now = this.for(game, request);
    return now == null || (past && now.passed) ? null : now.clock;
  }

  /** Whether Home's picks are a fourth down's options (FS4). */
  choice(game: object, request: DecisionRequest | null): boolean {
    const now = this.for(game, request);
    return now != null && now.advice !== null && now.picks.length > 0 && goOrKick(now.advice, now.request);
  }

  /** Whether advice can come for this request: its places are kept from the start, whenever it comes. */
  asks(game: object, request: DecisionRequest | null): boolean {
    return this.words !== null && this.for(game, request) !== null;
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
