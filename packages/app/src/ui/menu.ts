// The call menus: a pure state machine over the screens the engine's DecisionRequest carries
// (packages/shared game.ts). The engine decides which options exist and which are legal, with a
// reason code for each one that isn't; this module only numbers the rows, walks the screens and
// builds the answer path. Off options keep their number and only repeat their reason (design
// decision 9); the last key snaps (decision 7); Esc goes back, or opens the pause menu on a first
// screen. Every engine screen has at most six options, so with Esc no screen passes seven rows.
// Home (home.ts) is the app's own screen in front of the first play screen: the coordinator's picks,
// then All calls, which opens the engine's screens as they are.

import type { Catalog } from "@clipboard-football/shared";
import type { DecisionAnswer, DecisionRequest, OffenseCallChoice, ReasonCode, RequestOption, RequestScreen } from "../engine/types";
import { pickOption, type HomePick } from "./home";
import { NO_EARLIER, type EarlierCall } from "./recent";

export const MAX_ROWS = 7;

export type MenuKey = "1" | "2" | "3" | "4" | "5" | "6" | "7" | "T" | "Esc" | "Space";

export interface Row {
  readonly key: MenuKey;
  readonly label: string;
  readonly on: boolean;
  readonly reason?: ReasonCode;
  /** An off row's reason in UI words, for a row the UI adds (Earlier call): not an engine reason code. */
  readonly reasonText?: string;
  readonly note?: string;
  /** The option id, absent for Esc. */
  readonly option?: string;
  /** True: the coordinator would take this row, after its note (pickedNote). False: it may still come to that while the screen shows, so the row keeps the room. */
  readonly pick?: boolean;
  /** Where past this row the coordinator's pick is ("Clock"): it leads the note, once there is one. */
  readonly place?: string;
}

export interface MenuState {
  readonly request: DecisionRequest;
  /** Screen ids from the first screen down; the last is shown. */
  readonly screens: readonly string[];
  /** Option ids picked on the way down (the answer path so far). */
  readonly picks: readonly string[];
  /** Whether Home stands in front of the first play screen (true), or All calls was opened from it (false). Absent: this request has no Home. */
  readonly home?: boolean;
}

export type Effect =
  | { readonly t: "submit"; readonly answer: DecisionAnswer }
  | { readonly t: "reason"; readonly reason: ReasonCode }
  /** An off UI row's reason in words (Earlier call). */
  | { readonly t: "note"; readonly text: string }
  | { readonly t: "pause" }
  | { readonly t: "none" };

export interface MenuData {
  readonly catalog: Catalog;
  /** Display labels by id (catalog labels, "Short pass", formation names). */
  readonly labels: Readonly<Record<string, string>>;
}

export interface MenuExtra {
  /** Timeouts the human's team has left, for the T row's note. */
  readonly timeoutsLeft?: number;
  /** Penalty option text by option id ("Accept holding: 1st & 10 at OPP 33"). */
  readonly penaltyLabels?: Readonly<Record<string, string>>;
  /** The offense's Earlier call row (U5), from your own play events; absent: off, "no earlier call". */
  readonly earlierCall?: EarlierCall;
  /** Home's picks, best first; absent or empty: none (yet). */
  readonly homePicks?: readonly HomePick[];
  /** What the coordinator would do on the way through these screens; absent: nothing asked. */
  readonly advice?: MenuAdvice;
}

export interface MenuAdvice {
  /** The options on its path: Clock, then Kneel. Empty with none (yet). */
  readonly path: readonly string[];
  /** The advice can arrive while this screen shows. */
  readonly wait: boolean;
}

/** The UI's own option id for the Earlier call row (U5); never sent to the engine, which gets the call's path. */
export const EARLIER_CALL = "earlierCall";

/** Home's screen id, and the option id of its "4 All calls" row; neither is ever sent to the engine. */
export const HOME = "home";
export const ALL_CALLS = "allCalls";

/** How many engine screens are open when Home shows (FS3): on a try it comes after Go for two. */
const HOME_AT: Readonly<Partial<Record<DecisionRequest["kind"], number>>> = { offenseCall: 1, defenseCall: 1, try: 2 };

const atHomeDepth = (m: MenuState): boolean => m.screens.length === HOME_AT[m.request.kind];

/** `home`: whether the app has Home (home.ts HOME_ON). */
export function openMenu(request: DecisionRequest, home = false): MenuState {
  return { request, screens: [request.screens[0]?.id ?? ""], picks: [], ...(home && HOME_AT[request.kind] !== undefined ? { home: true } : {}) };
}

export function onHome(m: MenuState): boolean {
  return m.home === true && atHomeDepth(m);
}

/** The screen shown: Home, or the last engine screen opened. */
export function current(m: MenuState): string {
  return onHome(m) ? HOME : (m.screens[m.screens.length - 1] as string);
}

/** Esc opens the pause menu here. All calls is one step in from Home. */
export function isFirstScreen(m: MenuState): boolean {
  return m.screens.length === 1 && m.home !== false;
}

/** The engine screen open now; on Home, the one All calls shows. */
function screenOf(m: MenuState): RequestScreen | undefined {
  return m.request.screens.find((s) => s.id === m.screens[m.screens.length - 1]);
}

const FIXED: Readonly<Record<string, string>> = {
  formation: "Formation",
  run: "Run",
  pass: "Pass",
  timeout: "Timeout",
  continue: "Continue",
  hurryUp: "Hurry-up",
  normal: "Normal",
  runClock: "Run the clock",
  receive: "Receive",
  defer: "Defer",
  kick: "Kick",
  runoff: "Take the run-off",
  decline: "Decline",
  offset: "Offsetting fouls: replay the down",
  specials: "Specials",
  // M2 G: the challenge prompt.
  throwFlag: "Throw the flag",
  letStand: "Let it stand",
};

function callTextOf(c: OffenseCallChoice, labels: Readonly<Record<string, string>>): string {
  const leaf = c.call === "goForTwo" ? (c.twoPointPlay ?? "") : c.call;
  const play = labels[leaf] ?? leaf;
  return c.formation === undefined ? play : `${labels[c.formation] ?? c.formation}, ${play}`;
}

/** "Under center, Inside run": a call as Same call and Earlier call name it. */
export function callText(c: OffenseCallChoice, labels: Readonly<Record<string, string>>): string {
  return callTextOf(c, labels);
}

function sameCallLabel(req: DecisionRequest, data: MenuData): string {
  if (req.kind === "defenseCall") return req.sameCall === null ? "Same call" : `Same call: ${data.labels[req.sameCall] ?? req.sameCall}`;
  if ((req.kind === "offenseCall" || req.kind === "try") && req.sameCall !== null) return `Same call: ${callTextOf(req.sameCall, data.labels)}`;
  return "Same call";
}

function label(o: RequestOption, screen: string, req: DecisionRequest, data: MenuData, extra: MenuExtra): string {
  if (o.id === "sameCall") return sameCallLabel(req, data);
  if (screen === "penalty") return extra.penaltyLabels?.[o.id] ?? FIXED[o.id] ?? o.id;
  if (o.id === "timeout" && req.kind === "runoff") return "Use a timeout";
  if (o.id === "fieldGoal" && req.kind === "offenseCall") return `${data.labels["fieldGoal"] ?? "Field goal"} (${req.fieldGoalYards} yd)`;
  if (o.id === "kick" && screen === "overtimeToss") return "Kick";
  return data.labels[o.id] ?? FIXED[o.id] ?? o.id;
}

/** Timeout is T and Continue is Space on a call's screens (on the run-off screen Timeout is numbered); null for a numbered option. */
function letterKey(o: RequestOption, req: DecisionRequest): MenuKey | null {
  if (o.id === "continue") return "Space";
  if (o.id === "timeout" && req.kind !== "runoff") return "T";
  return null;
}

const offReason = (o: RequestOption): Pick<Row, "reason"> => (o.reason === undefined ? {} : { reason: o.reason });
const timeoutNote = (o: RequestOption, extra: MenuExtra): string | undefined => (o.id === "timeout" && o.legal && extra.timeoutsLeft !== undefined ? `${extra.timeoutsLeft} left` : undefined);

const CLOCK = "clock";

/** The rows advice can come to while its screen shows: the try's two, and Timeout where the clock's advice is waited for. */
const ADVISED_LATE: Readonly<Record<string, boolean>> = { extraPoint: true, goForTwo: true, timeout: true };

function pickIn(o: RequestOption, req: DecisionRequest, { advice }: MenuExtra): Pick<Row, "pick"> {
  if (advice === undefined || !o.legal) return {};
  if (advice.path.includes(o.id)) return { pick: true };
  return advice.wait && ADVISED_LATE[o.id] === true && (o.id === "timeout") !== (req.kind === "try") ? { pick: false } : {};
}

/** All calls on Home, where the Clock screen is behind it: a kneel, a spike or a tempo is there (FS5). */
function clockBehind(m: MenuState, { advice }: MenuExtra): Pick<Row, "pick" | "place"> {
  const clock = screenOf(m)?.options.find((o) => o.id === CLOCK);
  if (advice === undefined || clock?.legal !== true) return {};
  const pick = advice.path.includes(CLOCK);
  return pick || advice.wait ? { pick, place: "Clock" } : {};
}

/**
 * Home's rows. All calls is first in the list, so every highlight that starts over (a new request, a
 * closed overlay) lands on it and never on a pick, and the picks are last, so their arrival moves no
 * other row. The screen draws the picks first (home.ts readingOrder).
 */
function homeRows(m: MenuState, data: MenuData, extra: MenuExtra): Row[] {
  const out: Row[] = [{ key: "4", label: "All calls", on: true, option: ALL_CALLS, ...clockBehind(m, extra) }];
  for (const [id, key] of [["sameCall", "5"], ["timeout", "T"]] as const) {
    const o = screenOf(m)?.options.find((x) => x.id === id);
    if (o === undefined) continue;
    const note = timeoutNote(o, extra);
    out.push({ key, label: label(o, m.request.screens[0]?.id ?? "", m.request, data, extra), on: o.legal, option: o.id, ...offReason(o), ...(note === undefined ? {} : { note }), ...pickIn(o, m.request, extra) });
  }
  out.push(escRow(m));
  for (const p of extra.homePicks ?? []) out.push({ key: p.key, label: p.title, on: true, option: pickOption(p.key), note: [p.sub, p.confidence].filter((x) => x !== "").join(". ") });
  return out;
}

const escRow = (m: MenuState): Row => ({ key: "Esc", label: isFirstScreen(m) ? "Menu" : "Back", on: true });

/** Every row of the current screen, in order: the engine's options, then Esc. */
export function rows(m: MenuState, data: MenuData, extra: MenuExtra = {}): Row[] {
  if (onHome(m)) return homeRows(m, data, extra);
  const req = m.request;
  const sc = screenOf(m);
  const out: Row[] = [];
  let n = 0;
  for (const o of sc?.options ?? []) {
    const key = letterKey(o, req) ?? (String(++n) as MenuKey);
    const base = { key, label: label(o, current(m), req, data, extra), on: o.legal, option: o.id };
    let note = timeoutNote(o, extra);
    if (req.kind === "offenseCall" && o.id === req.tempo) note = "now";
    out.push({ ...base, ...offReason(o), ...(note === undefined ? {} : { note }), ...pickIn(o, req, extra) });
    // U5: 5 Earlier call, right after Same call on the offense's first screen (never on the try or the defense).
    if (o.id === "sameCall" && req.kind === "offenseCall" && current(m) === "offense.playType") {
      const e = extra.earlierCall ?? { on: false, reason: NO_EARLIER };
      const key = String(++n) as MenuKey;
      out.push(e.on ? { key, label: `Earlier call: ${callTextOf(e.call, data.labels)}`, on: true, option: EARLIER_CALL } : { key, label: "Earlier call", on: false, reasonText: e.reason, option: EARLIER_CALL });
    }
  }
  out.push(escRow(m));
  return out;
}

/** One row called: its key, Enter on it, or a tap. Unknown keys and keys with no row do nothing. On Home a number key only shows its row; it never gets here (home.ts homeKey). */
export function press(m: MenuState, key: MenuKey, data: MenuData, extra: MenuExtra = {}): { menu: MenuState; effect: Effect } {
  const row = rows(m, data, extra).find((r) => r.key === key);
  const stay = (effect: Effect = { t: "none" }): { menu: MenuState; effect: Effect } => ({ menu: m, effect });
  if (row === undefined) return stay();
  if (!row.on) return stay(row.reason !== undefined ? { t: "reason", reason: row.reason } : row.reasonText !== undefined ? { t: "note", text: row.reasonText } : { t: "none" });
  // U5: Earlier call submits the path the menus would build for that call.
  if (row.option === EARLIER_CALL) return extra.earlierCall?.on === true ? stay({ t: "submit", answer: { seq: m.request.seq, path: [...extra.earlierCall.path] } }) : stay();
  if (row.key === "Esc") {
    if (isFirstScreen(m)) return stay({ t: "pause" });
    if (m.home === false && atHomeDepth(m)) return { menu: { ...m, home: true }, effect: { t: "none" } };
    return { menu: { ...m, screens: m.screens.slice(0, -1), picks: m.picks.slice(0, -1) }, effect: { t: "none" } };
  }
  if (row.option === ALL_CALLS) return { menu: { ...m, home: false }, effect: { t: "none" } };
  const pick = onHome(m) ? extra.homePicks?.find((p) => pickOption(p.key) === row.option) : undefined;
  if (pick !== undefined) return stay({ t: "submit", answer: { seq: m.request.seq, path: [...pick.path] } });
  const o = screenOf(m)?.options.find((x) => x.id === row.option);
  if (o === undefined) return stay();
  if (o.opens !== undefined) return { menu: { ...m, screens: [...m.screens, o.opens], picks: [...m.picks, o.id] }, effect: { t: "none" } };
  return stay({ t: "submit", answer: { seq: m.request.seq, path: [...m.picks, o.id] } });
}

/** The screens whose pick changes what the later rows mean: only these show under "So far". */
export const SO_FAR_SCREENS: ReadonlySet<string> = new Set(["offense.formation", "offense.try"]);

/**
 * "Go for two, Shotgun": the picks so far that the heading doesn't already name (usability pass
 * U3). picks[i] is the pick made on screens[i]; only the formation and the try pick are kept, so
 * navigation picks ("Formation", "Run") never repeat the heading. "" when there are none.
 */
export function breadcrumb(m: MenuState, data: MenuData): string {
  return m.picks
    .filter((_, i) => SO_FAR_SCREENS.has(m.screens[i] ?? ""))
    .map((p) => data.labels[p] ?? FIXED[p] ?? (p === "goForTwo" ? "Go for two" : p))
    .join(", ");
}

/** The step name only: "You're on offense" sits right above it, so no "Offense:" prefix. */
const TITLES: Readonly<Record<string, string>> = {
  [HOME]: "Coordinator's picks",
  "offense.playType": "Play type",
  "offense.playType.try": "Two-point try: play type",
  "offense.formation": "Formation",
  "offense.playClass": "Run or pass",
  "offense.run": "Run plays",
  "offense.pass": "Pass plays",
  "offense.kick": "Kick",
  "offense.clock": "Clock and tempo",
  "offense.try": "After the touchdown",
  kickoff: "Kickoff",
  "defense.package": "Defensive package",
  "defense.base": "Base plays",
  "defense.nickel": "Nickel plays",
  "defense.dime": "Dime plays",
  "defense.specials": "Specials",
  continue: "Dead ball",
  penalty: "Penalty: your choice",
  runoff: "Ten-second run-off",
  challenge: "Challenge?",
  toss: "Coin toss: you won",
  overtimeToss: "Overtime coin toss: you won",
};

export function title(m: MenuState): string {
  return TITLES[current(m)] ?? current(m);
}
