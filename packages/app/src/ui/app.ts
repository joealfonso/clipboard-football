// The app controller: screen flow, keyboard and mouse, the worker conversation, and the panel and
// top bar DOM. The sim runs in the worker; this thread only sees requests, committed events and
// box scores. The opponent's call reaches this thread only in a committed play event, after the
// snap (spec F5). Number keys during the animation are dropped, not buffered (decision 8).

import type { PlayResult, Position, TeamPool } from "@clipboard-football/shared";
import type { BoxScore, TeamBox } from "@clipboard-football/sim";
import type { SaveData, SaveReplay } from "../engine/session";
import { SimClient } from "../engine/client";
import { whyHeadline } from "../engine/headline";
import type { FromWorker, Matchup, OpenDrive, SavePeek, SimErrorInfo, TeamSummary, UiData } from "../engine/protocol";
import { readDetail, type DecisionRequest, type GameEvent, type GameState, type PlayEvent, type PlayerLine, type RatingRank, type Team } from "../engine/types";
import { Animator, withScene } from "./animator";
import { BOARD_ROUTE_ALPHA, boardViewOf, COMPACT_CARD_PX, ownLinedUpYs } from "./board";
import { pendingKey, pendingPlay, unruledPlay, type PendingPlay } from "./pending";
import { bar, h, swatch } from "./dom";
import { downTagReachPx, drawField, drawFrame, markPositions, teamScene, type FieldScene, type FrameOpts, type SideInk, type View } from "./field";
import { BOARD, boardCamera, boardLayout, callCardFit, callingCardBox, cameraAt, followCamera, layoutFor, layoutMode, NO_INSETS, playStage, shortSideWidth, type BoardLayout, type Layout, type LayoutMode } from "./layout";
import { callingReturn, canvasCamera, stackedBoardCamera, canvasSpan, lerp, lerpSpan, markAt, PHONE, PHONE_BAR_FIT_STEPS, phoneCardBox, reachLine, rowGuarded, shortFit, shortGeometry, shortLastForm, shortLayout, STRIP_FIT_MORE, STRIP_FIT_STEPS, stackedFit, stackedGeometry, stackedLayout, swipePage, thisPlayFit, tileColumns, tileSpans, tossCamera, type LastPlayForm, type ShortGeometry, type Span, type StackedFit, type StackedGeometry, type TileMeasure } from "./phone";
import { hoverAllowed, nextInputMode, type InputMode, type InputSignal } from "./input";
import { SystemBack } from "./back";
import { readInsets, tooSmallText } from "./viewport";
import { jumpT, REPLAY_MODE, replayFrom, replayPanelEstimate, replaySpeed, SCRUB, settleT, stepT } from "./scrub";
import { ScrubBar } from "./scrubbar";
import { callingPlacement, deepestUnit, FocusTrail, gameScreen, OVERLAY_IDS, overlayBackground, floatingCardPlacement, overlaysShown, placeOverlay, playCardPlacement, rgbOf, unitDepth, type GameScreen, type Guard, type OverlayId, type Placement } from "./overlay";
import { ClickPicker, clickPicks } from "./click";
import { breadcrumb, current, EARLIER_CALL, isFirstScreen, MAX_ROWS, openMenu, press, rows as menuRows, title as menuTitle, type MenuData, type MenuExtra, type MenuKey, type MenuState, type Row } from "./menu";
import { earlierCall } from "./recent";
import { autoAnswer } from "./autoadvance";
import { detailSheet, EDGES_NOTE, NO_EXPLANATION, NO_FACTORS } from "./details";
import { driveSpans, inSpan, logRows, type DriveSpan } from "./gamelog";
import {
  LABEL_LEGEND,
  SETTINGS_DESCRIPTION,
  SETTINGS_NOT_STORED,
  UNITS,
  boxScreen,
  cardScreen,
  continueNote,
  controlsScreen,
  detailsScreen,
  lastPlaySheetScreen,
  endScreen,
  halftimeScreen,
  noticeScreen,
  openingHighlight,
  pauseScreen,
  pickRow,
  pregameScreen,
  ratingDetailScreen,
  rosterScreen,
  saveErrorScreen,
  settingsScreen,
  simErrorScreen,
  titleScreen,
  type BoxTab,
  type ScreenModel,
  type ScreenRow,
  type Unit,
} from "./screens";
import { DEFAULT_SETTINGS, bumpLog, deleteSave, loadSettings, loadTouchHintSeen, readSave, saveSettings, saveTouchHintSeen, setSaveAside, storageAvailable, writeSave, type Settings } from "./storage";
import { MotionError, parseMotion, parseTemplates, type Motion, type Templates } from "./templates";
import {
  callsLine,
  callsParts,
  catalogLabels,
  clockText,
  eventLine,
  eventLineRefs,
  requestEventLineRefs,
  continueText,
  other,
  penaltyChoiceText,
  penaltyTextRefs,
  periodText,
  plainText,
  playResultRefs,
  playResultText,
  playTextRefs,
  resultHeadRefs,
  reasonText,
  resultLine,
  sideText,
  situationText,
  tempoText,
  textSegs,
  yardLineText,
  type CallPart,
  type PlayerText,
  type RefText,
  type TextCtx,
} from "./text";
import { at as atKeys, timeline, type Timeline, type TimelineCtx } from "./timeline";
import { callingFrame, glide, publicLineupFrame, type PublicCall } from "./presnap";

/** Line-ups shown before the snap with no input (calling screen pass U1). */
const PUBLIC_CALLS: ReadonlySet<string> = new Set(["punt", "fieldGoal", "extraPoint", "kneel", "spike"]);
import { cardArt, cardScreen as cardKind, cardSvg, personnelLine } from "./cards";
import { NO_PLAY_STAT, overallRating, playLines } from "./ratings";
import { lineScore, NO_MOMENT, playMoment, type Moment } from "./moments";
import { fitDenseTable, tableOver } from "./denseTable";
import { faceoffBand, fitFaceoffBand, lineScoreTable, nameCode, PHONE_FACEOFF, taleOfTape, COUNT_UP_MS, type FaceoffTeam, type Side } from "./faceoff";
import { matchupIntro, pauseRunning, playAll } from "./intro";
import { BUG_MOTION, MENU_ENTER, EASE, ease, COLOR, darkTier, DUR, matchupInk, matchupSwatches, type TeamInk } from "./tokens";
import { sideGlyphSvg } from "./marks";
import { regionsHidden, uiMode } from "./mode";
import { fitBar, newFirstDown, playEnd, playStood, TOP_BAR_FIT_STEPS } from "./topbar";
import { Flights, resume } from "./flights";
import { whenCanvasFontsReady } from "./fonts";
import { MENU_LAYOUT, menuLayout, menuScene, PEEK_WAIT_MS, PEEK_TEAMS_ONLY, phoneMenuField, splashFrame, SplashLoop, wordmarkOneLine, type PortraitFrame } from "./splash";
import type { SplashCall } from "./splashSim";

/**
 * Controls' touch table on a phone in touch mode (phone layout spec, Chunk 5 rulings, R20 c, word for
 * word): what to do, then the touch for it.
 */
export const TOUCH_CONTROLS: readonly (readonly [string, string])[] = [
  ["Pick a row", "Tap it"],
  ["Preview a call", "Hold its row to see it on the field. Lift to call it, slide off to cancel"],
  ["Go back", "Tap Back, or use your phone's back gesture or button"],
  ["Pause", "Tap Menu at the top right"],
  ["Last play, details, replay", "Tap the Last play lines, or the Last play button at the top right"],
  ["Skip a play or change its speed", "Tap Skip or Speed at the bottom while the play runs"],
  ["Player card", "Tap a player on the field. Previous and Next, or a swipe on the card, page it"],
  ["Replay", "Play, step or jump with the buttons; drag or tap the bar"],
  ["Game log", "Scroll it with a finger"],
  ["Matchup intro", "Tap anywhere to skip it"],
];

/** Menu-mode screens with rows only: the frame is at most 640 px wide (main menu spec). */
const NARROW_MENU_SCREENS: ReadonlySet<string> = new Set(["settings", "controls", "saveError", "simError"]);
const STORAGE_BLOCKED = "This game can't be saved in this browser window.";
/** The stacked call sheet's one-time help (phone layout spec, Layout, Stacked). */
const TOUCH_HELP = "Hold a row to see it on the field. Lift to call it, slide off to cancel.";
/** Statuses the calling screen can show (crumbStatusTexts holds room for them in short mode). */
const PICK_REFUSED = "That call isn't allowed now.";
const COPY_BLOCKED = "Couldn't copy: the browser blocked the clipboard.";
const SAVE_FAILED = "Your last game couldn't be saved. Continue resumes the last save that was written.";

/** A menu row as displayed: its reason already in words. */
type MenuRow = Omit<Row, "reason"> & { readonly reason?: string };

type Overlay =
  | { readonly id: "title" }
  | { readonly id: "pregame" }
  | { readonly id: "roster"; readonly team: Team; unit: Unit; sel: number }
  | { readonly id: "card"; readonly ids: readonly string[]; index: number }
  | { readonly id: "ratingDetail"; readonly playerId: string }
  | { readonly id: "game" }
  | { readonly id: "pause" }
  | { readonly id: "settings" }
  | { readonly id: "controls" }
  | { readonly id: "details" }
  | { readonly id: "box"; tab: BoxTab }
  | { readonly id: "notice"; readonly title: string; readonly lines: readonly string[]; readonly done: () => void }
  | { readonly id: "halftime"; readonly done: () => void }
  | { readonly id: "end" }
  | { readonly id: "saveError"; readonly reason: "older" | "damaged" }
  | { readonly id: "simError"; readonly info: SimErrorInfo };

interface GameView {
  readonly matchup: Matchup;
  readonly human: Team;
  /** null until the opening toss is settled. */
  state: GameState | null;
  request: DecisionRequest | null;
  menu: MenuState | null;
  events: GameEvent[];
  lastPlay: PlayEvent | null;
  /** The live region's result line (with where things stand). */
  result: string;
  /** The Last play card's result line (U2): the result without the "Your ball, ..." tail, its team references marked (text.teamChip). */
  cardResult: RefText;
  /** Q1: the auto-advanced plays just before the last play (at most 2), for "Before that:". */
  before: PlayEvent[];
  /** Q1: the auto-advanced plays since the last decision the player saw. */
  autoChain: PlayEvent[];
  /** U5: the last answer sent was Earlier call (an answer error then says the call isn't allowed). */
  earlierSent?: boolean;
  /** The request in view is the first after resuming a save (Q1 never skips it). */
  firstAfterResume?: boolean;
  calls: string;
  /** The Last play card's event lines, team references marked (text.teamChip); the live region reads them through plainText. */
  eventLines: RefText[];
  why: string | null;
  save: SaveData | null;
  /** Possession of the frame on the field, for the flip at the next dead ball. */
  framePossession: Team | null;
  /** The pending play a penalty request already showed, so the commit doesn't animate it twice. */
  shownPending: string | null;
  /** Whether that showing started your side in its huddle (lastSame then): the answer to the request resets lastSame. */
  shownSame?: boolean;
  requestAt: number;
  /** The last call was Same call: your side starts in the huddle too (Pre-snap). */
  lastSame: boolean;
  /** Run-off seconds a request snapshot already showed, so the snap doesn't count them down again. */
  runoffShown: number;
  /** The drive in progress (the worker's step), for the situation plate's tracker; null when none is open. */
  drive: OpenDrive | null;
  /** What the last logged play was drawn with beyond its event: the save's replay hint (Decision 12, PH22). */
  replayHint?: SaveReplay;
  /** moment.periodEnd: the 1st or 3rd quarter just ended; the bug says "End 1st" and the plate shows the line score until the next snap. */
  periodEnd?: number | null;
  /**
   * A play of this step has committed (or its banner's sub line is up): the bug shows g.state, not
   * the answered request's pre-snap snapshot, which is stale from then until the next request.
   */
  committed?: boolean;
}

/** What the score bug showed at its last build: a change from it starts the bug's motion. */
interface BugShown {
  readonly seed: number;
  readonly score: { readonly home: number; readonly away: number };
  readonly ball: Team | null;
  readonly dd: string;
  readonly spot: string;
}

/** What the drive tracker showed at its last build, in % of its width. */
interface TrackerShown {
  readonly seed: number;
  readonly possession: Team;
  readonly los: number;
  readonly fd: number | null;
  readonly band: readonly [number, number] | null;
}

/** Where a menu's travelling highlight sat at the last build (or mid-slide, read just before a rebuild). */
interface HighlightShown {
  readonly screen: unknown;
  readonly label: string;
  readonly top: number;
  readonly height: number;
}

/** A tracker spot (yards from the attacking team's goal line) as a left offset: end zones are 10 of 120 yards each. */
const trackerX = (yards: number): number => ((10 + yards) / 120) * 100;

const POSITION_UNIT: Readonly<Record<Position, Unit>> = { QB: "Offense", RB: "Offense", WR: "Offense", TE: "Offense", OL: "Offense", DL: "Defense", LB: "Defense", CB: "Defense", S: "Defense", K: "Special teams", P: "Special teams" };
const POSITION_PLURAL: Readonly<Record<string, string>> = { QB: "QBs", RB: "RBs", WR: "WRs", TE: "TEs", OL: "offensive linemen", DL: "defensive linemen", LB: "linebackers", CB: "cornerbacks", S: "safeties", K: "kickers", P: "punters" };
const RATING_NAME: Readonly<Record<string, string>> = {
  speed: "Speed", strength: "Strength", agility: "Agility", awareness: "Awareness", throwPower: "Throw power", accuracy: "Accuracy", ballSecurity: "Ball security", elusiveness: "Elusiveness",
  hands: "Hands", routeRunning: "Route running", runBlock: "Run block", passBlock: "Pass block", passRush: "Pass rush", runStop: "Run stop", tackling: "Tackling", coverage: "Coverage", ballSkills: "Ball skills", kickPower: "Kick power", kickAccuracy: "Kick accuracy",
};

const randomSeed = (): number => Math.floor(Math.random() * 0xffffffff);

/** A key hint (hud.keyHint) and its label, and a value when the key has one (S Speed 1x). */
function keyHint(key: string, label: string, value?: string): HTMLElement {
  return h("span", { class: "chip" }, h("kbd", {}, key), h("span", { class: "chip-label" }, label), value === undefined ? null : h("span", { class: "chip-value" }, value));
}

/**
 * Continue's mini bug note (booth spec Decision 10): "swatch Lanterns 7, swatch Herons 10, 2nd 14:53",
 * each group kept on one line (the note wraps between groups), the swatches aria-hidden. type.note in
 * chalk at rest and selected: it states facts.
 */
function bugNote(text: string, sw: { readonly away: string; readonly home: string }): HTMLElement {
  const parts = text.split(", ");
  const el = h("span", { class: "note bug-note" });
  parts.forEach((p, i) => {
    if (i > 0) el.append(" ");
    el.append(h("span", { class: "bug-group" }, i === 0 ? swatch(sw.away) : i === 1 ? swatch(sw.home) : null, i < parts.length - 1 ? `${p},` : p));
  });
  return el;
}

/** A row without its note (a phone tile shows only a personnel line or an off reason under its label). */
function withoutNote<T extends { note?: string }>(r: T): T {
  if (r.note === undefined) return r;
  const out = { ...r };
  delete out.note;
  return out;
}

/** Runs a one-shot CSS entrance again (the class is removed, the style flushed, the class put back). */
/**
 * The strip's fit steps (chunk 2 build rulings, R2; ui/phone.ts STRIP_FIT_STEPS), in order until it
 * fits: the side words visually hidden (still read), the side glyph hidden, the down at 22 px.
 */
function fitStrip(strip: HTMLElement): void {
  // R2's three steps, then R8's two (the side padding to 8 px, the strip to 100% text).
  const steps = [...STRIP_FIT_STEPS, ...STRIP_FIT_MORE];
  strip.classList.remove(...steps);
  for (const step of steps) {
    if (strip.scrollWidth <= strip.clientWidth) break;
    strip.classList.add(step);
  }
}

/** The phone wordmark (Every screen, Main menu): on one line only where "CLIPBOARD FOOTBALL" fits the frame at 44 px, else two. */
function fitWordmark(frame: HTMLElement): void {
  const wm = frame.querySelector<HTMLElement>(".wordmark");
  if (wm === null) return;
  wm.classList.add("one-line");
  if (!wordmarkOneLine(wm.scrollWidth, wm.clientWidth)) wm.classList.remove("one-line");
}

function restartAnimation(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

/**
 * The field's view in yards changed between two layouts: the yards it shows, or where its view starts
 * (the animator's viewYards and viewOffset). Cameras are in yards, so a new scale alone (a height-bound
 * short window growing or shrinking, still 50 yards) leaves every camera right.
 */
function viewChanged(a: Layout | undefined, b: Layout): boolean {
  if (a === undefined) return true;
  const yards = (l: Layout): number => (l.view === undefined || l.s <= 0 ? l.visibleYards : l.view.height / l.s);
  const offset = (l: Layout): number => (l.view === undefined || l.s <= 0 ? 0 : l.view.top / l.s);
  return Math.abs(yards(a) - yards(b)) > 1e-9 || Math.abs(offset(a) - offset(b)) > 1e-9;
}

/**
 * A tap target that opens a view: a press and a release on this element open it, as does a click no
 * pointer made (Enter or Space, assistive tech; the rule of click.ts clickPicks). A browser's click that follows
 * a tap on a tile lands on whatever the next screen put under the finger (the Last play line, when a
 * short side column shows it there), so a click with no press on this element opens nothing; a
 * release off the element (a slide away) opens nothing either.
 */
/**
 * What the live path gives timeline() for the last play of a step (onStep's loop and showPending,
 * mirrored): the save's replay hint (Decision 12, PH22). Read before the loop changes `g`. Null: the
 * step holds no play, and the hint the save had stands.
 */
function drawnLastPlay(g: Pick<GameView, "state" | "runoffShown" | "shownPending" | "shownSame" | "lastSame">, events: readonly GameEvent[], playsBefore: number): SaveReplay | null {
  let prev = g.state;
  let runoff = 0;
  let shownRunoff = g.runoffShown;
  let shownPending = g.shownPending;
  let plays = playsBefore;
  let out: SaveReplay | null = null;
  for (const ev of events) {
    if (ev.t === "runoff") runoff += ev.seconds;
    if (ev.t !== "play") continue;
    plays++;
    // Shown already while a request was pending: that showing (showPending) is the drawing kept.
    const pending = shownPending === pendingKey(ev.play);
    const kick = prev?.trySpots?.kick;
    // The showing drew from the state it had then (its clock before any run-off since).
    const clock = pending && prev !== null && prev.clock !== ev.before.clock ? { clock: prev.clock } : {};
    out = { plays, runoffSeconds: pending ? 0 : Math.max(0, runoff - shownRunoff), ...(kick === undefined ? {} : { tryKickSpot: kick }), ownStart: (pending ? (g.shownSame ?? g.lastSame) : g.lastSame) ? "huddle" : "lined", pending, ...clock };
    shownRunoff = 0;
    shownPending = null;
    runoff = 0;
    prev = { ...prev, ...ev.after } as GameState;
  }
  return out;
}

/** The save with the UI's replay hint, or without one. */
function withReplay(save: SaveData, hint: SaveReplay | undefined): SaveData {
  const { replay: _old, ...rest } = save;
  void _old;
  return hint === undefined ? rest : { ...rest, replay: hint };
}

/** The play event a request's showing draws (showPending): the ruled play from the state before it, nothing enforced yet. */
function pendingEvent(s: PlayEvent["before"], req: PendingPlay): PlayEvent {
  const before = { period: s.period, clock: s.clock, phase: s.phase, possession: s.possession, spot: s.spot, down: s.down, distance: s.distance, goalToGo: s.goalToGo, score: s.score, timeouts: s.timeouts, clockRunning: s.clockRunning, safetyKick: s.safetyKick };
  return { t: "play", before, offense: req.offenseCall, defense: req.defenseCall, play: req.play, penalty: null, runoffTimeout: false, after: before };
}

/** Two drawings of a play agree from the set on: every mark and the ball, every 50 ms of the span. */
function sameFromSet(a: Timeline, b: Timeline): boolean {
  if (a.total - a.setAt !== b.total - b.setAt || a.marks.length !== b.marks.length) return false;
  const near = (p: { x: number; y: number }, q: { x: number; y: number }): boolean => Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6;
  for (let d = 0; a.setAt + d <= a.total; d += 50) {
    if (!near(atKeys(a.ball, a.setAt + d), atKeys(b.ball, b.setAt + d))) return false;
    for (const m of a.marks) {
      const o = b.marks.find((x) => x.playerId === m.playerId);
      if (o === undefined || !near(atKeys(m.keys, a.setAt + d), atKeys(o.keys, b.setAt + d))) return false;
    }
  }
  return true;
}

function opensOnPress(el: HTMLElement, open: () => void): void {
  let pressed = false;
  el.addEventListener("pointerdown", (e: PointerEvent) => {
    pressed = e.button === 0;
    // A release anywhere ends the press, a mouse's off this element included (it gets no pointerup):
    // the window hears it after this element's own pointerup, then stops listening.
    if (!pressed || typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    const done = new AbortController();
    const clear = (): void => {
      pressed = false;
      done.abort();
    };
    window.addEventListener("pointerup", clear, { signal: done.signal });
    window.addEventListener("pointercancel", clear, { signal: done.signal });
  });
  el.addEventListener("pointercancel", () => (pressed = false));
  el.addEventListener("pointerup", (e: PointerEvent) => {
    const was = pressed;
    pressed = false;
    // A touch stays captured by the element it pressed: a release off it (a slide away) opens nothing.
    const r = el.getBoundingClientRect();
    if (was && e.button === 0 && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) open();
  });
  el.addEventListener("click", (e: MouseEvent) => {
    // A pointer's click counts its presses (detail 1 or more); Enter, Space and assistive tech don't.
    if (!(e.detail >= 1)) open();
  });
}

export class App {
  private readonly client: SimClient;
  private readonly animator: Animator;
  private ui: UiData | null = null;
  private templates: Templates | null = null;
  private motion: Motion | null = null;
  private labels: Record<string, string> = {};
  private stack: Overlay[] = [];
  private loading: { file: string; done: number; total: number } | null = { file: "", done: 0, total: 1 };
  private fatal: { readonly title: string; readonly lines: readonly string[] } | null = null;
  private settings: Settings = { ...DEFAULT_SETTINGS };
  private storage = true;
  private hasSave = false;
  /** The save check (storage, then the save) hasn't resolved yet: Continue says "checking". */
  private checking = true;
  /** The main menu's highlight follows Continue until the player moves or picks (spec decision 4). */
  private autoHighlight = true;
  /** A key moved the highlight: the next render scrolls the selected row into view (revealHighlight). */
  private revealPending = false;
  /** The screen (clickScreen) the last reveal ran on: a new screen reveals its highlighted row once. */
  private revealedScreen: unknown = undefined;
  /**
   * A key came after the pointer's last real move. Until the pointer moves again, a mouseenter is
   * not a hover: the reveal scroll (or a rebuild) slides rows under a resting cursor, and that must
   * not take the highlight back from the keys.
   */
  private keyedSinceMove = false;
  /** Where the pointer was at its last pointermove (pointerMoved). */
  private pointerAt: { readonly x: number; readonly y: number } | null = null;
  /** The last settings write was stored; false: Settings says they last for this page. */
  private settingsStored = true;
  /** The last save write failed (storage works, the write didn't): the main menu says so once. */
  private saveFailed = false;
  /** The main menu's play diagram, kept across renders and redrawn only when its key changes. */
  private readonly menuArt: HTMLCanvasElement;
  private menuArtKey = "";
  private readonly splashLoop = new SplashLoop();
  private readonly canvas2d: boolean;
  /**
   * What the stored save holds (the worker's savePeek, booth spec Decision 11): undefined while the
   * answer is awaited, null when the save can't be read (or there is none).
   */
  private peek: SavePeek | null | undefined = undefined;
  /** The menu has waited PEEK_WAIT_MS for the peek and starts its loop neutral (Decision 12). */
  private peekWaitOver = false;
  /** The latest wait's id, so an older wait's timer can't end a newer one. */
  private peekWaitId = 0;
  /** The main menu band's height at its last build, CSS px (menuLayout's input). */
  private bandHeight = 0;
  /** The main menu field's width from menuLayout at the last build, or null: hidden. */
  private menuFieldWidth: number | null = null;
  /** The upright phone's menu field height (fitPhoneMenu), or null: the turned field, or none. */
  private menuFieldHeight: number | null = null;
  /** Whether the Controls screen last drawn led with the touch table (controlsFollowInput). */
  private controlsTouch: boolean | undefined;
  private storageWarning: string | null = null;
  private leagueSeed = 2026;
  private seed = randomSeed();
  private human: Team = "home";
  private matchup: Matchup | null = null;
  /** A rematch asked the worker for a matchup: start the game as soon as it answers. */
  private startOnMatchup = false;
  private game: GameView | null = null;
  private animating = false;
  /** Q1: the app answered Continue itself and the next play hasn't started: the calling screen stays hidden. */
  private autoAdvancing = false;
  /** Q1: the next play to animate was auto-advanced (the rail says "This play (auto)"). */
  private autoPlay = false;
  /** U1: the calling screen's field board, kept across renders; its layout when shown, else null. */
  private readonly board: HTMLCanvasElement;
  private boardShown: BoardLayout | null = null;
  private boardView: View | null = null;
  /** The compact card was showing with the board at the last fit (the switch crossfades). */
  private boardCompact = false;
  /** The open player card was opened by hovering the board (mouse-off closes it), not with M (N4). */
  private markCardHovered = false;
  /** The scrub bar under the board (docs/specs/m2-play-scrubber.md), built on its first show and kept across renders. */
  private scrubBar: ScrubBar | null = null;
  /** The bar shows now (fitBoard decides, PS2). */
  private scrubOn = false;
  /** A drag on the track: its pointer, and the t waiting for the next animation frame (PS10, coalesced). */
  private scrubDrag: { readonly id: number; next: number | null; raf: number; readonly off: () => void } | null = null;
  /** The calling screen's cards row as last measured (plate bottom + 16 to the legend's top). */
  private cardsRow: { readonly top: number; readonly legendTop: number } | null = null;
  /** The call menu screen whose cards didn't fit even with small art: it shows the text rows (K5). */
  private textRowsFor: MenuState | null = null;
  /** Q2: the game log just opened: focus goes to its list at the next render. */
  private focusLog = false;
  private working = false;
  private status = "";
  private highlight = 0;
  /** The player whose card is open over a mark (hover or the M key), or null. */
  private markCard: string | null = null;
  /** On a first screen the preview waits for the first input (Pre-snap, state 1). */
  private previewArmed = false;
  private previewFrame: Timeline | null = null;
  private previewKey = "";
  /** Click to pick: a press and release on one row of one screen (click.ts). */
  private readonly clicks = new ClickPicker<unknown>();
  /** Data warnings from timeline() (States: a mark with no template), each logged once per session. */
  private readonly warned = new Set<string>();
  /** The last box score, with the number of game events it was built over (code review S2: a box from before the latest play is stale). */
  private box: { box: BoxScore; players: readonly PlayerLine[]; events?: number; seed?: number } | null = null;
  /** Q2: the game log list, built once per new event (and box), kept across renders with its scroll. */
  private logCache: { readonly key: string; readonly el: HTMLElement } | null = null;
  private ranks = new Map<string, Readonly<Record<string, RatingRank>>>();
  private clockOverride: number | null = null;
  private layoutNow: Layout;
  /** Where the panel overlay sits now (recomputed every render). */
  private placement: Placement | null = null;
  /** Focus goes back here when a screen or the player card closes (the full-screen amendment). */
  private readonly screenTrail = new FocusTrail<Overlay, number>();
  private readonly cardTrail = new FocusTrail<"markCard", Element | null>();
  private queue: Promise<void> = Promise.resolve();
  /**
   * The play rail's text for the play on the field (DESIGN.md Play screen): the calls, shown from
   * the snap. Text only from the committed play event.
   */
  private railPlay: { readonly calls: readonly CallPart[]; phase: "pre" | "snap"; readonly auto?: boolean } | null = null;
  /** The screen shown at the last render, so a switch fades the incoming screen in (DESIGN.md UI transitions). */
  private screenShown: GameScreen | null = null;
  private railKey = "";
  private readonly reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  /** The bug's, the tracker's and the plate's changes in flight (ui/flights.ts). */
  private readonly flights = new Flights<Readonly<Record<string, string>>>();
  private bugShown: BugShown | null = null;
  private trackerShown: TrackerShown | null = null;
  private hlShown: HighlightShown | null = null;
  private slideTimer: number | undefined;
  private barTimer: number | undefined;
  /** menu.enter: the main menu's entrance, on its first show after load only (start time; null once shown or skipped). */
  private heroEnter: number | null | undefined = undefined;
  /** The menu-mode screen shown last and the stack depth then, for the screen push (Back enters from the left). */
  private menuShown: { readonly top: unknown; readonly depth: number } | null = null;
  /** The game-mode overlay shown last, so a sheet (pause, details, box score) rises in once when it opens. */
  private sheetShown: unknown = null;
  /** moment.matchupIntro while it runs: any key or click skips it. */
  private intro: { readonly el: HTMLElement; skip(): void; setHidden(hidden: boolean): void } | null = null;
  /** The bug's intro animation, paused while the tab is hidden (onVisibility). */
  private barPaused: Animation[] = [];
  /** The halftime and final score hero: when its count-up started (Flights would forget it on a rebuild). */
  private heroAt: { readonly id: string; readonly at: number } | null = null;
  /** The menu a pick or Back just opened: its rows enter (DESIGN.md Rows, Menu change). */
  private menuEnter: { readonly menu: MenuState; readonly back: boolean; readonly at: number } | null = null;
  /** The key just pressed on this screen, so its row answers even if the panel is rebuilt. */
  private pressed: { readonly key: string; readonly screen: unknown; readonly at: number } | null = null;
  /** Phone layout spec Decision 1: the layout mode of the window less its safe-area insets. */
  private layoutModeNow: LayoutMode = "desktop";
  /** Decision 6: touch, or keyboard and mouse, by the last input. Undefined reads as keys. */
  private inputMode: InputMode = "keys";
  /**
   * Phone call tiles without the key chip's slot (touch mode, art-director ruling): follows the input
   * mode, but a flip while a finger is down waits for it to lift, so tiles never reflow under a press.
   */
  private tileKeyless = false;
  /** The pointerType of the last pointerdown or pointermove; undefined before any (a mouse, for hover). */
  private lastPointer: string | undefined;
  /** Decision 11: the system and browser Back do what Esc does in a game. */
  private systemBack: SystemBack | undefined;
  /** The element whose padding is the safe-area insets (styles.css .safe-probe). */
  private insetProbe: HTMLElement | undefined;
  /** Stacked mode's geometry (phone layout spec, Layout, Stacked); null in every other mode. */
  private phoneGeo: StackedGeometry | null = null;
  /** Short mode's geometry (phone layout spec, Layout, Short); null in every other mode. */
  private shortGeo: ShortGeometry | null = null;
  /** The stacked calling screen's fit at its last build: the board's window (or none), the Last play line's form. In short mode the board is the whole field. */
  private phoneFit: StackedFit | null = null;
  /** When the phone play screen's chrome first showed for this play (the snap's first frame, R11); null while it is hidden. */
  private phoneRailAt: number | null = null;
  /** The "This play" block's height as measured at the last snap (R4); the play's field starts under it. */
  private thisPlayH: number = PHONE.thisPlay;
  private thisPlayAt100 = false;
  private thisPlayKey = "";
  /** The stacked field's visible window now (window px); null while it is hidden. */
  private phoneWin: Span | null = null;
  /** The screen the stacked field was last placed for ("replay": phone replay mode). */
  private phoneScreen: GameScreen | "replay" | null = null;
  /**
   * The snap or the return in flight (The snap and the return, stacked): the window and camera it
   * started from, where it goes, and its eased progress, which the window and the camera share.
   */
  private phoneTween: { readonly from: { readonly win: Span; readonly camera: number }; readonly to: "board" | "play" | "replay"; readonly t0: number; f: number; raf: number } | null = null;
  /** When the routes' drop to the play's strength started (the snap); null: none running. */
  private routeFadeAt: number | null = null;
  /** When the stacked calling screen appeared (after its return motion), for the misfire guard (Decision 9). */
  private callingAt = 0;
  /** The tile a finger holds (stacked, touch), or null. */
  private heldKey: string | null = null;
  /** The call sheet's one-time help has been seen (a row was held). */
  private touchHintSeen = false;
  /** The field's 1 px hairlines, top and bottom, on the stacked field's visible window. */
  private fieldFrame: HTMLElement | undefined;
  /** A finger down on the stacked player card, for a sideways swipe. */
  private swipeFrom: { readonly x: number; readonly y: number } | null = null;
  /** The game whose coin toss stage was set on the stacked field. */
  private tossFor: unknown = null;
  /**
   * Phone replay mode (phone layout spec, Decision 8, Layout, Replay mode), or null. `mode`: the
   * layout mode it opened in (a turn to the other phone mode recomputes the resting camera on Done);
   * `note`: the replay-off reason the readout shows after a press under reduced motion, until the
   * playhead moves.
   */
  private replay: { readonly mode: LayoutMode; note: string | null } | null = null;
  /** Replay mode's chrome, built once and kept across renders (a drag's pointer capture survives them). */
  private replayChrome: { readonly strip: HTMLElement; readonly gap: HTMLElement; readonly bar: ScrubBar } | null = null;
  /** The field's window in replay mode (stacked): under the strip, over the scrub panel. */
  private replayWin: Span | null = null;
  /** A drag on the replay track: its pointer, and the coalesced move waiting for the next frame. */
  private replayDrag: { readonly id: number; next: number | null; raf: number } | null = null;
  /** A step button held: its repeat timer (400 ms, then every 100 ms). */
  private replayRepeat: number | undefined;
  /** Where the field's window and camera were just before replay mode came in or went out (its edge motion starts there). */
  private replaySwitchFrom: { readonly win: Span; readonly camera: number } | null = null;

  constructor(
    private readonly root: { topBar: HTMLElement; panel: HTMLElement; canvas: HTMLCanvasElement; live: HTMLElement; small: HTMLElement; markCard: HTMLElement; main: HTMLElement; menu: HTMLElement; rail: HTMLElement },
  ) {
    this.settings = loadSettings();
    this.menuArt = document.createElement("canvas");
    this.menuArt.id = "menu-art";
    this.menuArt.className = "menu-art";
    this.menuArt.setAttribute("aria-hidden", "true");
    this.canvas2d = this.menuArt.getContext("2d") !== null;
    // U1: the calling screen's board, read only; it shows your own call and a huddle that carries no fact.
    this.board = document.createElement("canvas");
    this.board.className = "call-board";
    this.board.setAttribute("aria-hidden", "true");
    this.board.addEventListener("mousemove", (e) => this.onBoardHover(e));
    this.board.addEventListener("mouseleave", (e) => {
      if (this.markCardHovered && !(e.relatedTarget instanceof Node && this.root.markCard.contains(e.relatedTarget))) this.closeMarkCard();
    });
    this.layoutNow = layoutFor(window.innerWidth, window.innerHeight);
    this.animator = new Animator(root.canvas, () => this.fieldLayout(), () => this.templates as Templates, () => this.frameOpts());
    this.animator.onRedraw = () => {
      this.drawBoard();
      // The bar follows whatever the board now shows (restoreLast, a still, a scrub).
      this.syncScrub();
      // Phone replay mode's panel follows the playhead the same way.
      this.syncReplayBar();
    };
    // Stacked mode draws the calling board on the field itself, at the board's camera (Decision 2).
    this.animator.cameraOverride = () => this.phoneCamera();
    this.touchHintSeen = loadTouchHintSeen();
    this.client = new SimClient(
      (m) => this.onWorker(m),
      (slow) => {
        this.working = slow;
        this.renderStatus();
      },
    );
    window.addEventListener("keydown", (e) => {
      this.noteInput({ type: "keydown", key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey });
      // A key an element already handled (the Last play line's Enter or Space) goes no further.
      if (e.defaultPrevented) return;
      this.onKey(e);
    });
    // Input mode (phone layout spec, Decision 6), in the capture phase so a row's own pointer
    // handlers already see the mode this press or move sets.
    window.addEventListener("pointerdown", (e) => this.noteInput({ type: "pointerdown", pointerType: e.pointerType }), { capture: true });
    window.addEventListener("pointermove", (e) => this.noteInput({ type: "pointermove", pointerType: e.pointerType }), { capture: true });
    // A press is over (in the bubble phase, after a row's own release): no tile is held any more,
    // even if the lift landed off the panel (on the board, say), and tiles take the input mode now.
    window.addEventListener("pointerup", () => {
      this.releaseTile();
      this.applyTileKeyless();
      this.controlsFollowInput();
    });
    window.addEventListener("pointercancel", () => {
      this.releaseTile();
      this.applyTileKeyless();
    });
    // Decision 11: Back in a game is Esc; the app keeps one history entry only while a game is on.
    this.systemBack = new SystemBack(window.history, () => this.systemEscape());
    window.addEventListener("popstate", () => this.systemBack?.pop(() => uiMode(this.game) === "game"));
    // Decision 12: a hidden tab freezes the play; it carries on from the same frame on return.
    document.addEventListener("visibilitychange", () => this.onVisibility(document.hidden));
    this.onVisibility(document.hidden);
    this.insetProbe = h("div", { class: "safe-probe", "aria-hidden": "true" });
    document.body.append(this.insetProbe);
    // The pointer's place, wherever it moves (over a gap between rows too): see pointerMoved.
    window.addEventListener("pointermove", (e) => (this.pointerAt = { x: e.clientX, y: e.clientY }));
    // Click to pick (Joseph): pointer up over the row pressed picks it, even if the panel was rebuilt
    // in between (click.ts).
    // A modifier held (Ctrl-click opens the context menu on a Mac) picks nothing.
    // The same rule on the main menu (main menu spec MM21).
    for (const el of [root.panel, root.menu]) {
      el.addEventListener("pointerdown", (e) => this.rowDown(e));
      el.addEventListener("pointermove", (e) => this.tileMove(e));
      el.addEventListener("pointerup", (e) => this.rowUp(e));
      el.addEventListener("pointercancel", () => {
        this.clicks.cancel();
        this.releaseTile();
      });
    }
    window.addEventListener("resize", () => this.onResize());
    // Hover a mark for his player card; leaving the field closes it.
    root.canvas.addEventListener("mousemove", (e) => this.onFieldHover(e));
    root.canvas.addEventListener("mouseleave", (e) => {
      // Moving onto the card itself (it sits over the field) keeps it open.
      if (!(e.relatedTarget instanceof Node && root.markCard.contains(e.relatedTarget))) this.closeMarkCard();
    });
    root.markCard.addEventListener("mouseleave", (e) => {
      if (e.relatedTarget !== root.canvas && e.relatedTarget !== this.board) this.closeMarkCard();
    });
    // Stacked: tap a mark for his player card (Decision 10); a sideways swipe on the card pages it.
    root.canvas.addEventListener("pointerup", (e) => this.onFieldTap(e));
    root.markCard.addEventListener("pointerdown", (e) => (this.swipeFrom = { x: e.clientX, y: e.clientY }));
    root.markCard.addEventListener("pointerup", (e) => this.onCardSwipe(e));
    root.markCard.addEventListener("pointercancel", () => (this.swipeFrom = null));
    this.fieldFrame = h("div", { class: "field-frame", "aria-hidden": "true", hidden: true });
    root.main.append(this.fieldFrame);
    this.reducedQuery.addEventListener("change", () => this.render());
    this.applyTextSize();
    this.onResize();
    void storageAvailable().then(async (ok) => {
      this.storage = ok;
      if (!ok) this.storageWarning = STORAGE_BLOCKED;
      else {
        const save = await readSave().catch(() => undefined);
        this.hasSave = save !== undefined;
        // The main menu's Continue note and field: ask the worker what the save holds.
        if (save !== undefined) this.askPeek(save);
      }
      this.checking = false;
      this.render();
    });
    this.client.send({ t: "init" });
    this.render();
    // The bundled fonts arrive after the first paint: redraw the canvas (field and splash) and
    // re-fit the score bug in the loaded faces.
    void whenCanvasFontsReady(document.fonts, () => {
      this.menuArtKey = "";
      this.animator.redraw();
      this.render();
    });
  }

  // ------------------------------------------------------------ worker

  /** Asks the worker what a save holds (read only; booth spec Decision 11). */
  private askPeek(save: unknown): void {
    this.peek = undefined;
    this.peekWaitOver = false;
    this.peekWaitId = (this.peekWaitId ?? 0) + 1;
    if (this.ui !== null) this.armPeekWait();
    this.client.send({ t: "peekSave", save });
  }

  /** The menu waits PEEK_WAIT_MS for the peek before its loop starts neutral (Decision 12). */
  private armPeekWait(): void {
    const id = (this.peekWaitId = (this.peekWaitId ?? 0) + 1);
    this.peekWaitOver = false;
    window.setTimeout(() => {
      if (id !== this.peekWaitId) return;
      this.peekWaitOver = true;
      if (this.peek === undefined && this.game === null) this.render();
    }, PEEK_WAIT_MS);
  }

  /**
   * Back on the main menu after a game: the stored save may be another game now, so it is read and
   * peeked again. `running`: the menu's loop is already running (a first save landed after quitting),
   * so it keeps running and the teams reach it at its next boundary (Decision 12).
   */
  private peekStored(running = false): void {
    if (!this.storage) return;
    this.peek = undefined;
    this.peekWaitOver = running;
    this.peekWaitId = (this.peekWaitId ?? 0) + 1;
    void readSave()
      .then((save) => {
        if (save === undefined) this.peek = null;
        else {
          this.askPeek(save);
          if (running) {
            this.peekWaitId = (this.peekWaitId ?? 0) + 1;
            this.peekWaitOver = true;
          }
        }
      })
      .catch(() => (this.peek = null))
      .then(() => this.render());
  }

  /** Whether the main menu knows which teams its field shows: no save, a peek answered, or the wait over (Decision 12). */
  private menuSettled(): boolean {
    if (this.checking) return false;
    if (!this.hasSave) return true;
    return this.peek !== undefined || this.peekWaitOver === true;
  }

  private onWorker(m: FromWorker): void {
    switch (m.t) {
      case "progress":
        this.loading = { file: m.file, done: m.done, total: m.total };
        this.render();
        return;
      case "ready":
        try {
          this.templates = parseTemplates(m.ui.uiTemplates);
          this.motion = parseMotion(m.ui.uiMotion);
        } catch (e) {
          const file = e instanceof MotionError ? "data/ui/motion.json" : "data/ui/templates.json";
          this.fatal = { title: `Game data failed its check: ${file}. This build can't run.`, lines: [(e as Error).message] };
          this.render();
          return;
        }
        this.ui = m.ui;
        this.leagueSeed = m.leagueSeed;
        this.labels = { ...m.ui.labels, ...catalogLabels(m.ui.catalog) };
        // The calls line and Same call read "Short pass", not "Short".
        for (const s of m.ui.catalog.screens) if (s.id === "offense.pass") for (const c of s.choices) this.labels[c.id] = `${c.label} pass`;
        this.loading = null;
        this.stack = [{ id: "title" }];
        // A save peek asked before the data loaded is answered now; the menu waits for it at most 1 s.
        if (this.peek === undefined) this.armPeekWait();
        this.render();
        return;
      case "savePeek":
        this.peek = m.peek;
        this.render();
        return;
      case "dataError":
        this.fatal = { title: `Game data failed its check: ${m.file}. This build can't run.`, lines: [m.message] };
        this.render();
        return;
      case "matchup":
        this.matchup = m.matchup;
        this.seed = m.matchup.seed;
        if (this.startOnMatchup) {
          this.startOnMatchup = false;
          this.client.send({ t: "newGame", leagueSeed: m.matchup.leagueSeed, seed: m.matchup.seed, human: this.human });
          return;
        }
        this.render();
        return;
      case "step":
        this.queue = this.queue.then(() => this.onStep(m)).catch((e: unknown) => this.showSimError({ name: "Error", message: (e as Error).message, seed: this.seed, playCount: this.game?.state?.playCount ?? null }));
        return;
      case "answerError":
        // The run is unchanged: put the same request's menu back.
        if (this.game !== null && this.game.request !== null) this.game.menu = openMenu(this.game.request);
        // The menu is back on its first screen: Pre-snap state 1, and no auto-advance in flight (N1).
        this.autoAdvancing = false;
        this.autoPlay = false;
        this.previewArmed = false;
        // U5: an Earlier call the engine rejects (should be unreachable): the menu reopens on the first screen.
        if (this.game?.earlierSent === true) {
          console.warn(`Earlier call rejected by the engine: ${m.code} ${m.message}`);
          this.status = PICK_REFUSED;
        } else this.status = `That choice wasn't accepted (${m.message}).`;
        if (this.game !== null) this.game.earlierSent = false;
        this.render();
        return;
      case "saveError":
        this.stack = [{ id: "title" }, { id: "saveError", reason: m.reason }];
        this.render();
        return;
      case "box":
        // The reply carries the tag its request was sent with (R1): no queue to fall out of step.
        this.box = { box: m.box, players: Object.values(m.players.players), ...(m.tag === undefined ? {} : { events: m.tag.events, seed: m.tag.seed }) };
        this.render();
        return;
      case "ranks":
        this.ranks.set(m.playerId, m.ranks);
        this.render();
        return;
      case "simError":
        this.showSimError(m.error);
        return;
    }
  }

  private showSimError(info: SimErrorInfo): void {
    this.animator.stop();
    this.animating = false;
    this.stack = [{ id: "title" }, { id: "simError", info: { ...info, seed: info.seed ?? this.game?.matchup.seed ?? null, playCount: info.playCount ?? this.game?.state?.playCount ?? null } }];
    this.render();
  }

  private textCtx(g: GameView): TextCtx {
    const players = new Map<string, PlayerText>();
    for (const team of ["home", "away"] as const) for (const p of g.matchup[team].pool.players) players.set(p.id, { name: p.name, number: p.number, team });
    return {
      human: g.human,
      teams: { home: g.matchup.home, away: g.matchup.away },
      players,
      labels: this.labels,
      regulationPeriods: this.ui?.rules.game.regulationPeriods ?? 4,
      endZoneYards: this.ui?.rules.field.endZoneYards ?? 10,
    };
  }

  private numbers(): Record<string, number> {
    const m = this.game?.matchup ?? this.matchup;
    if (m === null || m === undefined) return {};
    return Object.fromEntries([...m.home.pool.players, ...m.away.pool.players].map((p) => [p.id, p.number]));
  }

  /** Each player's card ratings (base ratings and his position's skills), for the field motion (decision 12 reversed: ratings drive how he moves). */
  private motionRatings(): NonNullable<TimelineCtx["ratings"]> {
    const m = this.game?.matchup ?? this.matchup;
    if (m === null || m === undefined) return {};
    return Object.fromEntries([...m.home.pool.players, ...m.away.pool.players].map((p) => [p.id, { ...p.ratings, ...p.skills }]));
  }

  private reducedMotion(): boolean {
    return this.settings.reducedMotion === "on" || (this.settings.reducedMotion === "system" && this.reducedQuery.matches);
  }

  private frameOpts(): FrameOpts {
    return {
      numbers: this.numbers(),
      ratings: this.ratingLabels(),
      labelContent: this.settings.labelContent,
      focused: this.markCard,
      markLabels: this.settings.markLabels,
      routeAlpha: this.phone() ? this.phoneRouteAlpha(this.templates?.timing.routeAlpha ?? 0.4) : (this.templates?.timing.routeAlpha ?? 0.4),
      // On a phone, field labels never draw over the 125% size (Decision 4, PH4).
      textScale: this.phone() ? Math.min(this.settings.textSize / 100, PHONE.labelTextCap) : this.settings.textSize / 100,
    };
  }

  /** Each player's overall (position-weighted card ratings, before home field), shown beside his number. */
  private ratingLabels(): Record<string, number> {
    const m = this.game?.matchup ?? this.matchup;
    const t = this.templates;
    if (m === null || m === undefined || t === null) return {};
    return Object.fromEntries([...m.home.pool.players, ...m.away.pool.players].map((p) => [p.id, overallRating(p, t.overallWeights)]));
  }

  /** The field's scene; `downTag` is the bug's down block text for a play's set phase (field.downTag). */
  private sceneFor(possession: Team, los: number, firstDown: number | null, downTag?: string): FieldScene {
    const m = this.game?.matchup ?? this.matchup;
    // One rule for the game's field and the main menu's (teamScene).
    return teamScene(m ?? null, possession, { los, firstDown, endZoneYards: this.ui?.rules.field.endZoneYards ?? 10, ...(downTag === undefined ? {} : { downTag }) });
  }

  /** Each team's field colors in this matchup (the slots matchupSwatches resolves). */
  private inks(m: Matchup): { readonly away: TeamInk; readonly home: TeamInk } {
    return matchupInk(m.away.index, m.home.index);
  }

  /** A team's colors in the matchup on screen, or null with none. */
  private teamInkOf(team: TeamSummary): TeamInk | null {
    const m = this.game?.matchup ?? this.matchup;
    return m === null || m === undefined ? null : this.inks(m)[m.home === team ? "home" : "away"];
  }

  /** The field layout the canvas draws: the play stage's centered column (DESIGN.md Play screen). */
  private fieldLayout(): Layout {
    // Stacked: the column is the width less the side insets, full bleed (Layout, Stacked).
    if (this.phone()) return this.layoutNow;
    return { ...this.layoutNow, column: playStage(this.layoutNow, this.settings.textSize / 100).column };
  }

  // ------------------------------------------------------------ the game loop on this side

  private async onStep(m: Extract<FromWorker, { t: "step" }>): Promise<void> {
    const fresh = this.game === null || m.resumed || this.game.matchup.seed !== m.matchup.seed;
    if (fresh) {
      this.game = { matchup: m.matchup, human: m.human, state: m.state, request: null, menu: null, events: [], lastPlay: null, result: "", cardResult: "", before: [], autoChain: [], calls: "", eventLines: [], why: null, save: null, framePossession: null, shownPending: null, requestAt: 0, runoffShown: 0, lastSame: false, drive: null };
      this.flights.clear();
      // The scrub bar: no last play until this game's first (scrub spec, States).
      this.animator.clearRecord?.();
      // S2: no box score or log from the last game.
      this.box = null;
      this.logCache = null;
      // A new or resumed game's halftime and end screens slide and count up again.
      this.heroAt = null;
      this.bugShown = null;
      this.trackerShown = null;
      this.stack = [{ id: "game" }];
      // Game mode from the first step: the cut (main menu spec decision 10).
      this.applyMode();
      if (!m.resumed)
        bumpLog((l) => {
          l.gamesStarted++;
          l.games = [...(l.games ?? []), { seed: m.matchup.seed, leagueSeed: m.matchup.leagueSeed, at: new Date().toISOString() }];
        });
    }
    const g = this.game as GameView;
    const before = g.state;
    // The save carries what this step's last play is drawn with (Decision 12, PH22), worked out
    // before the loop below changes the run-off and pending bookkeeping it reads. A resumed save's
    // own hint comes back from the worker.
    if (m.resumed) {
      if (m.save.replay !== undefined) g.replayHint = m.save.replay;
    } else {
      const hint = drawnLastPlay(g, m.events, g.events.filter((e) => e.t === "play").length);
      if (hint !== null) g.replayHint = hint;
    }
    g.save = withReplay(m.save, g.replayHint);
    this.persist(g.save);
    if (m.resumed) {
      g.events = [...m.events];
      g.state = m.state;
      const last = [...m.events].reverse().find((e): e is PlayEvent => e.t === "play");
      if (last !== undefined) {
        this.setPlayText(g, last);
        // Decision 12 (PH22): the last play's replay record, rebuilt from the event log.
        this.rebuildRecord(g, last, m.events, g.replayHint);
      }
    } else {
      let prev = before;
      let runoff = 0;
      let pre: RefText[] = [];
      // The drive line waits for the step's drive: the plays in between would show the old one.
      if (m.events.some((e) => e.t === "play")) g.drive = null;
      for (const ev of m.events) {
        g.events.push(ev);
        const ctx = this.textCtx(g);
        if (ev.t === "runoff") {
          runoff += ev.seconds;
          pre.push(eventLineRefs(ev, ctx) ?? "");
          continue;
        }
        if (ev.t === "timeout") {
          // Timeouts come before the snap of their dead ball; they show with that play.
          pre.push(eventLineRefs(ev, ctx) ?? "");
          continue;
        }
        if (ev.t === "play") {
          // Q1: this play ran because the app continued its dead ball itself.
          const wasAuto = this.autoPlay;
          // Compared without a close call's verdict: a ruling that stood was shown without it (code review).
          const key = pendingKey(ev.play);
          g.eventLines = pre;
          pre = [];
          // A run-off the request's snapshot already showed before the snap isn't counted down again.
          if (g.shownPending !== key) await this.animate(g, ev, runoff, prev);
          // Shown already while a request was pending: its moment fires now, from the committed result.
          else await this.replayMoment(g, ev);
          g.runoffShown = 0;
          g.shownPending = null;
          runoff = 0;
          this.setPlayText(g, ev);
          // Q1 "Before that:": the auto-advanced plays right before this one, when it was auto-advanced too.
          g.before = wasAuto ? g.autoChain.slice(-2) : [];
          g.autoChain = wasAuto ? [...g.autoChain, ev] : [];
          this.autoPlay = false;
          // fx.firstDown in the bug: a new set of downs for the same team flashes the down segment once.
          if (newFirstDown(ev.before, ev.after, { kind: ev.play.kind, stood: playStood(ev, this.ui?.rules.penalties ?? {}), endSpot: playEnd(ev.play) })) this.flights.start("firstDown", {}, performance.now());
          prev = { ...prev, ...ev.after } as GameState;
          // The scoreboard follows each play, not the end of the batch.
          this.showCommitted(g, ev);
          this.render();
          continue;
        }
        const line = eventLineRefs(ev, ctx);
        if (line !== null) g.eventLines.push(line);
        // moment.periodEnd: the end of the 1st and 3rd quarters (the half and the game have their own screens).
        if (ev.t === "endPeriod" && this.ui !== null && ev.period < this.ui.rules.game.regulationPeriods && ev.period % this.ui.rules.game.periodsPerHalf !== 0) {
          g.periodEnd = ev.period;
          this.flights.start("lineScore", {}, performance.now());
        }
        if (ev.t === "endPeriod" && this.ui !== null && ev.period === this.ui.rules.game.periodsPerHalf && m.state?.phase !== "final") {
          this.render();
          await this.wait((done) => ({ id: "halftime", done }));
          this.requestBox();
        }
      }
      if (pre.length > 0) g.eventLines.push(...pre);
      g.state = m.state;
    }
    g.drive = m.drive ?? null;
    g.request = m.request;
    g.committed = false;
    g.menu = m.request === null ? null : openMenu(m.request);
    // A new call starts in Pre-snap state 1: the last play's frame and the full Last play card (U1).
    this.previewArmed = false;
    // What happened in this dead ball before the decision (request.events): the run-off, timeouts,
    // the two-minute warning. A human defense is asked after the run-off, so it shows before the snap.
    if (m.request !== null && m.request.events.length > 0) {
      const ctx = this.textCtx(g);
      const lines = m.request.events.map((e) => requestEventLineRefs(e, ctx));
      g.eventLines = [...g.eventLines, ...lines.filter((l) => !g.eventLines.includes(l))];
      g.runoffShown = m.request.events.reduce((a, e) => a + (e.t === "runoff" ? e.seconds : 0), 0);
    }
    // moment.twoMinute: the warning event turns the clock signal and brings in the Under 2:00 tag.
    if (!m.resumed && [...m.events, ...(m.request?.events ?? [])].some((e) => e.t === "twoMinuteWarning")) this.flights.start("twoMin", {}, performance.now());
    g.requestAt = performance.now();
    this.highlight = 0;
    const pending = pendingPlay(m.request);
    if (pending !== null) await this.showPending(g, pending);
    this.idleField(g);
    this.autoAdvancing = false;
    // Q1: a dead ball with nothing to decide continues itself in the frame the calling screen would
    // have shown; the calling screen never renders (no timer, no flash). Only from the game screen.
    const auto = autoAnswer(m.request, this.settings.autoAdvance, { events: g.events, firstAfterResume: m.resumed, stepEvents: m.events });
    if (auto !== null && this.stack.length === 1 && this.top()?.id === "game") {
      this.autoPlay = true;
      this.autoAdvancing = true;
      g.menu = null;
      bumpLog((l) => (l.autoAdvanced = (l.autoAdvanced ?? 0) + 1));
      this.client.send({ t: "answer", answer: auto });
      this.render();
      return;
    }
    if (m.request === null && g.state?.phase === "final") {
      bumpLog((l) => l.gamesFinished++);
      this.stack = [{ id: "game" }, { id: "end" }];
      this.requestBox();
    }
    this.render();
    // moment.matchupIntro: once per game, as it starts (Quick play goes straight in); never on a resume.
    if (fresh && !m.resumed && !this.reducedMotion()) this.startIntro(g);
  }

  /**
   * moment.matchupIntro (DESIGN.md Moments): the face-off band over the stage, the halves shrinking
   * into the bug's name plates while the bug fades in, then the coin toss rows enter. Any key or
   * click skips it at once.
   */
  private startIntro(g: GameView): void {
    this.intro?.skip();
    const bar = this.root.topBar;
    const intro = matchupIntro(
      this.faceoffTeams(g.matchup),
      g.human,
      () => {
        const p = bar.querySelectorAll<HTMLElement>(".bug .plate");
        return { away: p[0]?.getBoundingClientRect() ?? null, home: p[1]?.getBoundingClientRect() ?? null };
      },
      () => {
        this.intro = null;
        bar.classList.remove("intro-wait", "intro-frozen");
        // 2300 ms on: the coin toss rows enter as in Rows, Menu change.
        if (g.menu !== null && !this.reducedMotion()) this.menuEnter = { menu: g.menu, back: false, at: performance.now() };
        this.render();
      },
    );
    this.intro = intro;
    restartAnimation(bar, "intro-wait");
    // A game started in a hidden tab (the step arrived while away) waits for the tab to show.
    if (document.hidden) this.onVisibility(true);
    intro.el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      intro.skip();
    });
    document.body.append(intro.el);
    this.placeIntro(intro.el);
    requestAnimationFrame(() => intro.land());
  }

  /**
   * On a phone (Every screen, Matchup intro): under the bug's band, the band 200 px across the full
   * width, its words fitted as every phone face-off's are. Again on a layout change while it runs (a turn).
   */
  private placeIntro(el: HTMLElement): void {
    const chrome = this.phoneChrome();
    const band = el.querySelector<HTMLElement>(".intro-band");
    if (chrome === null) {
      el.style.removeProperty("--intro-top");
      band?.style.removeProperty("--fo-h");
      return;
    }
    el.style.setProperty("--intro-top", `${chrome.bandBottom}px`);
    if (band !== null) fitFaceoffBand(band, PHONE_FACEOFF.intro, Math.min(this.settings.textSize / 100, PHONE.labelTextCap));
  }

  /** Both teams as the face-off shows them: the matchup's resolved slots (fill, outline) and their words. */
  private faceoffTeams(m: Matchup): Record<Side, FaceoffTeam> {
    const inks = this.inks(m);
    // On a phone each half carries its team code, for when a nickname doesn't fit (R18, fitFaceoffBand).
    const code = (side: Side): { code?: string } => {
      const c = this.phone() ? m[side].code : undefined;
      return c === undefined ? {} : { code: c };
    };
    const t = (side: Side): FaceoffTeam => ({ fill: inks[side].fill, ring: inks[side].ring, place: m[side].place, nickname: m[side].nickname, ...code(side) });
    return { away: t("away"), home: t("home") };
  }

  /**
   * menu.scoreHero (DESIGN.md Halftime and end of game): the face-off band with each score beside
   * its nickname, then the line score. The halves slide in 40 px from their outer edges over
   * dur.screen and the scores count up from 0 over 600 ms; reduced motion: static.
   */
  private scoreHero(g: GameView, id: string): HTMLElement[] {
    const s = g.state;
    if (s === null) return [];
    const reg = this.ui?.rules.game.regulationPeriods ?? 4;
    const periods = Math.max(reg, s.period);
    const box = lineScore(g.events, periods);
    const teams = this.faceoffTeams(g.matchup);
    const band = faceoffBand(teams, { you: g.human, scores: s.score });
    const now = performance.now();
    if (this.heroAt?.id !== id) this.heroAt = { id, at: now };
    const elapsed = now - this.heroAt.at;
    if (!this.reducedMotion()) {
      if (elapsed < DUR.screen) resume(band, "hero-in", elapsed);
      if (elapsed < COUNT_UP_MS) {
        for (const el of band.querySelectorAll<HTMLElement>(".fo-score")) el.textContent = String(Math.round(Number(el.dataset["to"] ?? 0) * ease(EASE.out, elapsed / COUNT_UP_MS)));
        requestAnimationFrame(() => this.countUp());
      }
    }
    // On a phone the line score carries each team's code for when the nickname doesn't fit (fitPhoneTables).
    const code = (side: Side): { code?: string } => {
      const c = this.phone() ? g.matchup[side].code : undefined;
      return c === undefined ? {} : { code: c };
    };
    const row = (side: Side) => ({ fill: teams[side].fill, nickname: teams[side].nickname, ...code(side), byPeriod: box[side], total: s.score[side] });
    return [band, lineScoreTable({ heads: Array.from({ length: periods }, (_, i) => periodText(i + 1, reg)), rows: { away: row("away"), home: row("home") } })];
  }

  /** One frame of the score hero's count-up, on the panel as built (ends at 600 ms, the final value). */
  private countUp(): void {
    const at = this.heroAt;
    if (at === null || this.top()?.id !== at.id) return;
    const f = (performance.now() - at.at) / COUNT_UP_MS;
    const els = this.root.panel.querySelectorAll<HTMLElement>(".faceoff .fo-score");
    for (const el of els) el.textContent = String(Math.round(Number(el.dataset["to"] ?? 0) * ease(EASE.out, Math.min(1, f))));
    if (f < 1 && els.length > 0) requestAnimationFrame(() => this.countUp());
  }

  /** Pushes an overlay and resolves when its Continue is picked. */
  private wait(make: (done: () => void) => Overlay): Promise<void> {
    return new Promise((resolve) => {
      const o = make(() => {
        this.stack = this.stack.filter((x) => x !== o);
        this.render();
        resolve();
      });
      this.stack.push(o);
      this.highlight = 0;
      this.render();
    });
  }

  private setPlayText(g: GameView, ev: PlayEvent): void {
    const ctx = this.textCtx(g);
    g.lastPlay = ev;
    g.result = resultLine(ev, ctx);
    g.cardResult = playResultRefs(ev, ctx);
    g.calls = callsLine(ev, ctx);
    g.why = whyHeadline(ev.play, ev.standout);
    if (g.why === null) console.warn(`No explanation for play ${ev.after.period}:${ev.before.clock} (seed ${g.matchup.seed}, event ${g.events.length - 1}).`);
    this.announce(g);
  }

  private announce(g: GameView): void {
    this.root.live.textContent = [g.result, g.calls, ...g.eventLines.map(plainText), g.why ?? "No explanation for this play."].filter((x) => x !== "").join(" ");
  }

  /** The bug shows this committed play's state from now on (the banner's sub line, or the play's commit). */
  private showCommitted(g: GameView, ev: PlayEvent): void {
    if (g.state === null) return;
    g.state = { ...g.state, ...ev.after };
    g.committed = true;
    this.renderTopBar();
  }

  /** The moment a committed play fires, with its banner team's colors (DESIGN.md Moments). */
  private momentOf(g: GameView, ev: PlayEvent): { readonly moment: Moment; readonly ink: SideInk | null } {
    if (this.motion === null || this.ui === null) return { moment: NO_MOMENT, ink: null };
    const moment = playMoment(ev, { teams: g.matchup, human: g.human, endZoneYards: this.ui.rules.field.endZoneYards, penalties: this.ui.rules.penalties ?? {}, moments: this.motion.moments });
    const ink = moment.banner === null ? null : this.inks(g.matchup)[moment.banner.team];
    return { moment, ink: ink === null ? null : { fill: ink.fill, ring: ink.ring } };
  }

  /**
   * The committed result of a play already shown during a pending request: its moment on the last
   * play's whistle frame (the play screen again, for the moment's hold), the bug changing with it.
   */
  private async replayMoment(g: GameView, ev: PlayEvent): Promise<void> {
    const mo = this.momentOf(g, ev);
    const m = mo.moment;
    if (m.banner === null && !m.firstDown && m.bigPlay === null) return;
    this.animating = true;
    this.render();
    await this.animator.replayMoment(mo, { speed: this.settings.speed, reducedMotion: this.reducedMotion(), onMoment: () => this.showCommitted(g, ev) });
    this.animating = false;
  }

  /** `withMoment` false: a pending request's showing, whose result is not committed yet, fires no moment. */
  private async animate(g: GameView, ev: PlayEvent, runoff: number, prev: GameState | null, withMoment = true): Promise<void> {
    if (this.templates === null || this.ui === null) return;
    // The rail's calls, from this committed event only; they show from the snap.
    this.railPlay = { calls: callsParts(ev, this.textCtx(g)), phase: "pre", auto: this.autoPlay };
    const tl = timeline(
      {
        event: ev,
        runoffSeconds: Math.max(0, runoff - g.runoffShown),
        ...(prev === null || prev.trySpots === null ? {} : { tryKickSpot: prev.trySpots.kick }),
        // Their side breaks its huddle; yours starts lined up after the Calling state, or in the huddle after Same call.
        human: ev.before.possession === g.human ? "offense" : "defense",
        ownStart: g.lastSame ? "huddle" : "lined",
      },
      this.templates,
      this.timelineCtx(),
    );
    for (const w of tl.warnings ?? []) {
      if (this.warned.has(w)) continue;
      this.warned.add(w);
      console.warn(w);
    }
    const flip = g.framePossession !== null && g.framePossession !== ev.before.possession;
    if (flip) this.animator.idle(this.sceneFor(ev.before.possession, ev.before.spot, null), false, !this.reducedMotion());
    g.framePossession = ev.before.possession;
    // The next snap ends moment.periodEnd's line score and "End 1st".
    g.periodEnd = null;
    this.animating = true;
    this.autoAdvancing = false;
    this.render();
    // Moments (DESIGN.md Motion, Moments): what the committed play fired; the animation holds and draws it, never decides it.
    const mo = withMoment ? this.momentOf(g, ev) : { moment: NO_MOMENT, ink: null };
    const moment = mo.moment;
    // field.downTag: the same text as the bug's down block, for the situation before this snap.
    const sit = situationText(ev.before, g.human);
    const at = sit.indexOf(" at ");
    await this.animator.play(tl, this.sceneFor(ev.before.possession, tl.los, tl.firstDown, at < 0 ? sit : sit.slice(0, at)), {
      speed: this.settings.speed,
      reducedMotion: this.reducedMotion(),
      onClock: (s) => {
        this.clockOverride = s;
        this.renderTopBar();
      },
      onSnap: () => {
        if (this.railPlay === null || this.railPlay.phase === "snap") return;
        this.railPlay.phase = "snap";
        this.renderRail();
      },
      moment: mo,
      // The bug's score and possession change on the frame the banner's sub line appears.
      onMoment: () => {
        if (moment.banner !== null) this.showCommitted(g, ev);
      },
    });
    this.clockOverride = null;
    this.animating = false;
    this.railPlay = null;
  }

  /**
   * A penalty choice, a ten-second run-off, a challenge or a review comes after the snap: show the
   * ruled play first, then ask.
   */
  private async showPending(g: GameView, req: PendingPlay): Promise<void> {
    const key = pendingKey(req.play);
    if (g.shownPending === key || g.state === null) return;
    const ev = pendingEvent(g.state, req);
    // The drawing's start (animate reads lastSame), kept for the save's hint: answering the request resets lastSame.
    g.shownSame = g.lastSame;
    g.eventLines = [];
    const ctx = this.textCtx(g);
    const flag = penaltyTextRefs(ev, ctx);
    // Marked for the card's chips. A leading mark has no case and a player reference starts with "#", so the words are unchanged.
    const marked = `${playTextRefs(ev, ctx).replace(/^./, (c) => c.toUpperCase())}.${flag === "" ? "" : ` ${flag}`}`;
    const result = plainText(marked);
    const why = whyHeadline(ev.play);
    await this.animate(g, ev, 0, g.state, false);
    g.shownPending = key;
    g.lastPlay = ev;
    g.result = result;
    g.cardResult = marked;
    g.before = [];
    g.calls = callsLine(ev, ctx);
    g.why = why;
    this.announce(g);
  }

  private idleField(g: GameView): void {
    const s = g.state;
    if (s === null || s.phase === "final" || s.phase === "overtimeToss") return;
    const flip = g.framePossession !== null && g.framePossession !== s.possession;
    if (g.framePossession === null || flip) {
      this.animator.idle(this.sceneFor(s.possession, s.spot, s.phase === "scrimmage" && !s.goalToGo ? s.spot + s.distance : null), false, flip && !this.reducedMotion());
      g.framePossession = s.possession;
    }
  }

  private persist(save: SaveData): void {
    if (!this.storage) return;
    writeSave(save)
      .then(() => {
        const first = !this.hasSave;
        this.hasSave = true;
        this.saveFailed = false;
        if (this.storageWarning !== null) {
          this.storageWarning = null;
          this.renderStatus();
        }
        // Back on the main menu before this write landed: Continue turns on (and takes the highlight),
        // and the menu peeks the save it now has, for the note and the field's teams.
        if (first && this.game === null && this.top()?.id === "title") this.peekStored(true);
      })
      .catch(() => {
        // Quota or a denied write: say so, retry at the next dead ball, never block play.
        this.storageWarning = STORAGE_BLOCKED;
        this.saveFailed = true;
        this.renderStatus();
      });
  }

  // ------------------------------------------------------------ input

  private top(): Overlay | undefined {
    return this.stack[this.stack.length - 1];
  }

  private onResize(): void {
    const insets = this.insetProbe === undefined ? undefined : readInsets(getComputedStyle(this.insetProbe));
    const was = this.layoutModeNow;
    const viewWas = this.layoutNow as Layout | undefined;
    this.layoutModeNow = layoutMode(window.innerWidth, window.innerHeight, insets);
    const l = layoutFor(window.innerWidth, window.innerHeight, this.templates?.field);
    // Stacked and short have their screens (phone layout spec, chunks 2 and 3). Stacked: one canvas
    // from the strip to the play bar at s = (width - side insets) / 55.3. Short: the field column on
    // the left at its full height, the side column on the right. Every window under the floors shows
    // the too-small screen.
    this.phoneGeo = this.layoutModeNow === "stacked" ? stackedGeometry(window.innerWidth, window.innerHeight, insets ?? NO_INSETS, this.thisPlayH ?? PHONE.thisPlay) : null;
    this.shortGeo = this.layoutModeNow === "short" ? shortGeometry(window.innerWidth, window.innerHeight, insets ?? NO_INSETS) : null;
    const style = this.templates?.field ?? { markYards: 1.4, markMinPx: 14 };
    this.layoutNow = this.phoneGeo !== null ? stackedLayout(this.phoneGeo, style) : this.shortGeo !== null ? shortLayout(this.shortGeo, style) : this.layoutModeNow === "desktop" ? l : { ...l, tooSmall: true };
    // html.layout-stacked carries the phone screens' shared parts (strip, tiles, sheets, the bug's
    // phone steps) in both phone modes; html.layout-short adds what differs in the side column.
    const html = (document as Partial<Document>).documentElement;
    html?.classList.toggle("layout-stacked", this.phoneGeo !== null || this.shortGeo !== null);
    html?.classList.toggle("layout-short", this.shortGeo !== null);
    this.placeTopBar();
    this.root.small.hidden = !this.layoutNow.tooSmall;
    const words = this.root.small.querySelector("p");
    if (words !== null) words.textContent = tooSmallText(this.layoutModeNow);
    // A matchup intro running through a turn or resize is placed and fitted again for the new layout.
    if (this.intro != null) this.placeIntro(this.intro.el);
    // Turned between stacked and short (Decision 12, PH20): a held finger picks nothing, a snap or
    // return in flight cuts, "This play" is measured again for the new column, and a play keeps its
    // t with the camera at followCamera for the new view.
    // Phone replay mode draws the record's frames on the field itself (desktop's board draws them there).
    if (this.animator !== undefined) this.animator.scrubPaints = this.phone();
    // Out of the phone modes, replay mode ends at once (a cut: the mode changed), back to the resting frame.
    if (this.replay != null && !this.phone()) this.closeReplay(true);
    if (was !== this.layoutModeNow && (was === "stacked" || was === "short" || this.phone())) {
      this.clicks?.cancel();
      this.releaseTile();
      this.stopPhoneTween();
      this.phoneScreen = null;
      this.thisPlayKey = "";
      this.animator.relayout?.();
    } else if (this.phone() && viewChanged(viewWas, this.layoutNow)) {
      // The same phone mode with a new view (a window drag, the browser's toolbar coming or going):
      // the play's camera and the saved whistle frame's are recomputed for it, so the ball stays on
      // the field (PH20; R12's whistle frame uses the animator's camera).
      this.animator.relayout?.();
    }
    this.animator.redraw();
    this.render();
  }

  /**
   * The last input sets the input mode (Decision 6). Touch mode hides the key hints, the legend's
   * keys and the resting highlight (styles.css `.input-touch`); the layout mode never changes.
   */
  private noteInput(e: InputSignal): void {
    if (e.type !== "keydown") this.lastPointer = e.pointerType;
    const next = nextInputMode(this.inputMode ?? "keys", e);
    if (next === (this.inputMode ?? "keys")) return;
    this.inputMode = next;
    document.documentElement.classList.toggle("input-touch", next === "touch");
    if (e.type !== "pointerdown") this.controlsFollowInput();
    // The flip that comes with a press waits for its release (the window's pointerup), as does one
    // while a tile is held.
    if (e.type !== "pointerdown") this.applyTileKeyless();
  }

  /**
   * Controls on a phone leads with the touch table in touch mode (Every screen, Controls): an open
   * Controls screen follows a flip, after the press that made it (a press keeps its rows).
   */
  private controlsFollowInput(): void {
    if (this.top()?.id !== "controls" || this.controlsTouch === undefined) return;
    if (this.controlsTouch !== (this.phone() && this.inputMode === "touch")) this.render();
  }

  /** Tiles take the input mode's key slot (with or without the chip) when no tile is held, refit at once. */
  private applyTileKeyless(): void {
    const want = this.inputMode === "touch";
    if (want === (this.tileKeyless === true) || this.heldKey != null) return;
    this.tileKeyless = want;
    if (this.phone() && uiMode(this.game) === "game" && this.root.panel.querySelector(".tiles") !== null) this.render();
  }

  /**
   * The tab was hidden or shown (Decision 12): the play, its moments and holds (the animator) and
   * the matchup intro freeze where they are, and carry on from there on return.
   */
  private onVisibility(hidden: boolean): void {
    this.animator.setHidden(hidden);
    this.intro?.setHidden(hidden);
    // The main menu's loop pauses too and carries on from the same moment (phone layout spec, Main menu).
    this.splashLoop?.setHidden(hidden);
    const bar = this.root.topBar;
    bar.classList.toggle("intro-frozen", hidden && this.intro != null);
    // The bug's own intro animation (intro-bug on .top-bar.intro-wait), paused through the Web
    // Animations API: the class above can't take effect in a hidden tab (intro.ts pauseRunning).
    if (hidden && this.intro != null) this.barPaused = [...(this.barPaused ?? []), ...pauseRunning(bar, false, (a) => (a as CSSAnimation).animationName === "intro-bug")];
    else if (!hidden) {
      playAll(this.barPaused ?? []);
      this.barPaused = [];
    }
  }

  /** The system or browser Back in a game (Decision 11, PH17): exactly what Esc does on this screen. */
  private systemEscape(): void {
    this.onKey({ key: "Escape", repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined } as unknown as KeyboardEvent);
  }

  private onKey(e: KeyboardEvent): void {
    this.keyedSinceMove = true;
    // moment.matchupIntro: any key skips to the coin toss with the bug in place, at once.
    // Modifier shortcuts and Tab still skip it but keep their browser meaning (no preventDefault).
    if (this.intro != null) {
      const shortcut = e.ctrlKey || e.metaKey || e.altKey || e.key === "Tab";
      if (!shortcut) e.preventDefault();
      this.intro.skip();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.layoutNow.tooSmall || this.fatal !== null || this.loading !== null) return;
    const k = e.key;
    // A held Space or Enter (a key repeat) never skips, continues or clicks the focused row: the
    // repeat of the Continue press reached the play and the next menu (debugger, U8).
    if (e.repeat && (k === " " || k === "Enter")) {
      e.preventDefault();
      return;
    }
    // Q2: the focused game log scrolls natively (a line, a screen, Home newest, End oldest).
    if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(k) && this.top()?.id === "box" && this.root.panel.querySelector(".game-log") === document.activeElement) return;
    if (k === "m" || k === "M") {
      // Cycle the player cards over the marks on the field (Joseph's amendment: hover or focus).
      if (uiMode(this.game) === "game") this.cycleMarkCard();
      e.preventDefault();
      return;
    }
    if (this.markCard !== null && (k === "Escape" || k === "Enter")) {
      this.closeMarkCard();
      e.preventDefault();
      return;
    }
    // Q3: the player card over the calling screen's call column makes the covered rows inert: no
    // number key, T, arrow or Enter-on-a-row reaches the menu while it is open (M and Esc above).
    if (this.markCard !== null && !this.animating && this.stack[0]?.id === "game" && this.top()?.id === "game") {
      e.preventDefault();
      return;
    }
    // Phone replay mode: its own keys; the call sheet is not reachable (Layout, Replay mode).
    if (this.replay != null) {
      this.replayKey(e);
      return;
    }
    // Q2: L opens the game log from the calling screen or the pause menu, and closes it (never during a play).
    if ((k === "l" || k === "L") && !this.animating && !this.autoAdvancing && this.game !== null) {
      const top = this.top();
      if (top?.id === "box" && top.tab === "Game log") this.back();
      else if (top?.id === "game" || top?.id === "pause") this.openOverlay({ id: "box", tab: "Game log" });
      e.preventDefault();
      return;
    }
    if (this.animating || this.autoAdvancing) {
      // Only skip and speed work during the animation; nothing else is buffered.
      if (k === " " || k === "Enter") this.animator.skip();
      else if (k === "s" || k === "S") {
        this.settings.speed = this.animator.cycleSpeed(this.settings.speed);
        this.settingsStored = saveSettings(this.settings);
        this.status = `Animation speed: ${this.settings.speed}`;
        this.renderStatus();
        this.renderTopBar();
        this.renderRail();
      }
      e.preventDefault();
      return;
    }
    // The scrub bar's keys (PS11, PS12): none of them moves the highlight or arms a preview.
    if (this.scrubKey(e)) return;
    // Phones: R opens replay mode from the calling screen (nothing with no record, as on desktop), and
    // picks the Last play sheet's Replay row while it is open (Open question 9).
    if ((k === "r" || k === "R") && this.phone() && uiMode(this.game) === "game") {
      const top = this.top()?.id;
      if (top === "game" || top === "details") {
        e.preventDefault();
        if (e.repeat) return;
        if (top === "details") this.pick("R");
        else this.openReplay();
        return;
      }
    }
    const list = this.currentRows();
    let key: string | null = null;
    if (/^[1-7]$/.test(k)) key = k;
    else if (k === "t" || k === "T") key = "T";
    else if (k === "Escape" || k === "Backspace") key = "Esc";
    else if (k === " ") key = list.some((r) => r.key === "Space") ? "Space" : null;
    else if ((k === "ArrowLeft" || k === "ArrowRight") && this.top()?.id === "game") {
      // On a card grid, left and right move across the grid in reading order (wrapping).
      if (list.length > 0) this.highlight = (this.highlight + (k === "ArrowRight" ? 1 : list.length - 1)) % list.length;
      this.revealPending = true;
      this.previewArmed = true;
      this.render();
      e.preventDefault();
      return;
    } else if (k === "ArrowLeft") key = "Left";
    else if (k === "ArrowRight") key = "Right";
    else if (k === "d" || k === "D") {
      if (this.top()?.id === "game" && this.game?.lastPlay !== null && this.game !== null) this.openOverlay({ id: "details" });
      e.preventDefault();
      return;
    } else if (k === "ArrowDown" || k === "ArrowUp") {
      // Once the player moves the highlight on the main menu, it is his (main menu spec decision 4).
      if (this.top()?.id === "title") this.autoHighlight = false;
      if (this.top()?.id === "roster") {
        this.moveRosterSelection(k === "ArrowDown" ? 1 : -1);
        this.revealPending = true;
      } else if (list.length > 0) {
        // Up and down move within a column of the card grid (as many columns as fit); elsewhere one row.
        const step = this.onCardScreen() ? this.gridColumns() : 1;
        const n = list.length;
        this.highlight = Math.max(0, Math.min(n - 1, this.highlight + (k === "ArrowDown" ? step : -step)));
        this.revealPending = true;
      }
      this.previewArmed = true;
      this.render();
      e.preventDefault();
      return;
    } else if (k === "Enter") key = this.top()?.id === "roster" ? "Enter" : (list[this.highlight]?.key ?? null);
    if (key === null) return;
    e.preventDefault();
    // A key that picks can move the highlight on the same screen (a number with no row sends it to
    // the first row): that row comes into view too.
    this.revealPending = true;
    this.notePress(key);
    this.pick(key);
  }

  /**
   * The row of the key just pressed answers (DESIGN.md Rows, Pressed): the press is noted with the
   * screen it was made on, so a rebuild of the same screen keeps it, and the row in the page now
   * starts it at once. A pick that changes the screen shows the menu change instead.
   */
  private notePress(key: string): void {
    if (this.reducedMotion()) {
      this.pressed = null;
      return;
    }
    this.pressed = { key, screen: this.clickScreen(), at: performance.now() };
    const b = this.container().querySelector<HTMLElement>(`button.row[data-key="${key}"]:not(.off)`);
    if (b === null) return;
    b.style.setProperty("--since", "0ms");
    restartAnimation(b, "pressed");
  }

  /** The rows the current screen shows, as key and label (for Enter and the highlight). */
  private currentRows(): readonly { key: string }[] {
    const top = this.top();
    if (top?.id === "game") {
      const g = this.game;
      if (g?.menu === null || g?.menu === undefined || this.ui === null) return [];
      return menuRows(g.menu, this.menuData(), this.menuExtra(g));
    }
    return this.screenModel()?.rows ?? [];
  }

  private menuData(): MenuData {
    return { catalog: (this.ui as UiData).catalog, labels: this.labels };
  }

  private menuExtra(g: GameView): MenuExtra {
    const req = g.request;
    const left = g.state === null ? undefined : g.state.timeouts[g.human];
    const base: MenuExtra = left === undefined ? {} : { timeoutsLeft: left };
    // U5: the offense's Earlier call, from your own committed play events.
    if (req?.kind === "offenseCall") return { ...base, earlierCall: earlierCall(g.events, g.human, req) };
    if (req?.kind !== "penalty") return base;
    const ctx = this.textCtx(g);
    return { ...base, penaltyLabels: Object.fromEntries(req.outcomes.map((o) => [o.option, penaltyChoiceText(o.option, o.after, ctx, req.play.fouls)])) };
  }

  private pick(key: string): void {
    const top = this.top();
    if (top === undefined) return;
    if (top.id === "game") {
      this.status = "";
      return this.pickInGame(key);
    }
    const picked = pickRow(this.screenModel(), key);
    // The pause menu's seven rows leave no room for Esc; Esc there resumes.
    if (picked.t === "none" && key === "Esc" && top.id === "pause") {
      this.status = "";
      return this.back();
    }
    // A key with no row (Esc on the main menu) changes nothing, the status line included.
    if (picked.t === "none") return;
    this.status = "";
    if (picked.t === "reason") {
      this.status = picked.text;
      this.renderStatus();
      return;
    }
    this.act(top, picked.row);
  }

  private pickInGame(key: string): void {
    const g = this.game;
    if (g === null || g.menu === null || this.ui === null) return;
    const wasFirst = isFirstScreen(g.menu);
    const was = g.menu;
    const extra = this.menuExtra(g);
    const { menu, effect } = press(g.menu, key as MenuKey, this.menuData(), extra);
    if (key === "Esc" && !wasFirst) bumpLog((l) => l.escBackOuts++);
    g.menu = menu;
    // Esc back to a first screen returns to state 1 (calling spec, Pre-snap; U1: the full card again).
    if (key === "Esc" && !wasFirst && isFirstScreen(menu)) this.previewArmed = false;
    // A pick that opens the next menu, or Back: its rows enter (DESIGN.md Rows, Menu change).
    if (menu !== was && !this.reducedMotion()) this.menuEnter = { menu, back: menu.screens.length < was.screens.length, at: performance.now() };
    this.highlight = 0;
    switch (effect.t) {
      case "reason":
        this.status = reasonText(effect.reason);
        break;
      case "note":
        this.status = effect.text;
        break;
      case "pause":
        this.openOverlay({ id: "pause" });
        return;
      case "submit": {
        const path = effect.answer.path;
        const row = menuRows(g.menu, this.menuData(), extra).find((r) => r.key === key);
        if (row?.option === "sameCall") bumpLog((l) => l.sameCalls++);
        if (row?.option === EARLIER_CALL) bumpLog((l) => (l.earlierCalls = (l.earlierCalls ?? 0) + 1));
        // Earlier call starts both sides in the huddle, like Same call (U5).
        g.lastSame = row?.option === "sameCall" || row?.option === EARLIER_CALL;
        g.earlierSent = row?.option === EARLIER_CALL;
        const tempo = path[0] === "clock" && ["hurryUp", "normal", "runClock"].includes(path[1] ?? "");
        if (!tempo) {
          const secs = (performance.now() - g.requestAt) / 1000;
          bumpLog((l) => l.deadBallSeconds.push(Math.round(secs * 10) / 10));
        }
        g.menu = null;
        this.client.send({ t: "answer", answer: effect.answer });
        break;
      }
      case "none":
        break;
    }
    this.render();
  }

  /** Asks the worker for the box score, tagged with the game and its event count now (S2, R1). */
  private requestBox(): void {
    const g = this.game;
    this.client.send(g === null ? { t: "box" } : { t: "box", tag: { seed: g.matchup.seed, events: g.events.length } });
  }

  private openOverlay(o: Overlay): void {
    // Nothing opens over replay mode but the player card; anything that must (an error) ends it first.
    if (this.replay != null) this.closeReplay(true);
    if (o.id === "box" && o.tab === "Game log") this.focusLog = true;
    if (o.id === "details") bumpLog((l) => l.detailsOpens++);
    if (o.id === "box" || o.id === "card") this.requestBox();
    this.screenTrail.open(o, this.highlight);
    this.stack.push(o);
    this.highlight = 0;
    this.render();
  }

  private back(): void {
    const closed = this.stack.length > 1 ? this.stack.pop() : undefined;
    this.highlight = closed === undefined ? 0 : (this.screenTrail.close(closed) ?? 0);
    // Back on the main menu by any path: the highlight follows Continue again (decision 4).
    if (this.top()?.id === "title") this.autoHighlight = true;
    this.render();
  }

  /** Leaving the game: a player card open over the field closes and its pause on the animator ends. */
  private dropMarkCard(): void {
    if (this.markCard === null) return;
    this.markCard = null;
    this.animator.resume();
    this.cardTrail.close("markCard");
  }

  /** Quick play: a fresh random matchup with you as the home side, started at once. */
  private quickPlay(): void {
    this.seed = randomSeed();
    this.human = "home";
    this.matchup = null;
    this.startOnMatchup = false;
    this.client.send({ t: "newGame", leagueSeed: this.leagueSeed, seed: this.seed, human: this.human });
  }

  private act(top: Overlay, row: ScreenRow): void {
    const a = row.action;
    // A pick on the main menu ends the highlight following Continue; coming back restores his row.
    if (top.id === "title") this.autoHighlight = false;
    switch (a) {
      case "back":
        if (top.id === "saveError") this.stack = [{ id: "title" }];
        this.back();
        return;
      case "newGame":
        // Quick play: a random matchup, you coach the home side, straight into the game (no pregame).
        this.quickPlay();
        return;
      case "continue":
        if (top.id === "title") {
          void readSave()
            .then((save) => this.client.send({ t: "resume", save }))
            .catch(() => {
              this.status = "The save couldn't be read.";
              this.renderStatus();
            });
          return;
        }
        if (top.id === "notice" || top.id === "halftime") top.done();
        return;
      case "settings":
        this.openOverlay({ id: "settings" });
        return;
      case "start":
        this.client.send({ t: "newGame", leagueSeed: this.leagueSeed, seed: this.seed, human: this.human });
        return;
      case "swap":
        this.human = other(this.human);
        this.render();
        return;
      case "newMatchup":
        this.dropMarkCard();
        this.game = null;
        this.quickPlay();
        return;
      case "rematch":
        this.dropMarkCard();
        if (this.game !== null) {
          this.human = this.game.human;
          this.matchup = null;
          // The worker answers with the same two teams under a new seed; the game starts on that answer.
          this.startOnMatchup = true;
          this.client.send({ t: "rematch", leagueSeed: this.game.matchup.leagueSeed, seed: this.game.matchup.seed });
          this.game = null;
        }
        this.render();
        return;
      case "yourRoster":
      case "theirRoster": {
        const team = a === "yourRoster" ? this.human : other(this.human);
        this.openOverlay({ id: "roster", team, unit: "Offense", sel: 0 });
        return;
      }
      case "unit":
        if (top.id === "roster") {
          top.unit = UNITS[(UNITS.indexOf(top.unit) + 1) % UNITS.length] as Unit;
          top.sel = 0;
        }
        this.render();
        return;
      case "open":
        if (top.id === "roster") {
          const ids = this.rosterIds(top.team, top.unit);
          this.openCard(ids, top.sel);
        }
        return;
      case "prev":
      case "next":
        if (top.id === "card") {
          top.index = Math.max(0, Math.min(top.ids.length - 1, top.index + (a === "next" ? 1 : -1)));
          this.requestRanks(top.ids[top.index] as string);
        }
        this.render();
        return;
      case "ratingDetail":
        if (top.id === "card") this.openOverlay({ id: "ratingDetail", playerId: top.ids[top.index] as string });
        return;
      case "resume":
        this.back();
        return;
      case "details":
        this.openOverlay({ id: "details" });
        return;
      case "replay":
        // The Last play sheet's Replay row (Open question 9): the sheet leaves in one frame, replay mode comes in.
        this.openReplay();
        return;
      case "log":
        // The Last play sheet's row 2 (L's touch path).
        this.openOverlay({ id: "box", tab: "Game log" });
        return;
      case "box":
        this.openOverlay({ id: "box", tab: "Team" });
        return;
      case "speed":
        this.settings.speed = this.settings.speed === "1x" ? "2x" : this.settings.speed === "2x" ? "skip" : "1x";
        this.settingsStored = saveSettings(this.settings);
        this.render();
        return;
      case "controls":
        this.openOverlay({ id: "controls" });
        return;
      case "quit":
      case "title":
        this.dropMarkCard();
        this.animator.stop();
        this.animating = false;
        this.game = null;
        this.stack = [{ id: "title" }];
        this.autoHighlight = true;
        this.root.live.textContent = this.hasSave && !this.saveFailed && this.storageWarning === null ? "Main menu. Your game is saved." : "Main menu.";
        this.peekStored();
        this.render();
        return;
      case "pause":
        this.openOverlay({ id: "pause" });
        return;
      case "textSize":
        this.settings.textSize = this.settings.textSize === 100 ? 125 : this.settings.textSize === 125 ? 150 : this.settings.textSize === 150 ? 200 : 100;
        this.applyTextSize();
        break;
      case "reducedMotion":
        this.settings.reducedMotion = this.settings.reducedMotion === "system" ? "on" : this.settings.reducedMotion === "on" ? "off" : "system";
        break;
      case "markLabels":
        this.settings.markLabels = this.settings.markLabels === "involved" ? "all" : this.settings.markLabels === "all" ? "none" : "involved";
        break;
      case "labelContent":
        this.settings.labelContent = this.settings.labelContent === "rating" ? "number" : "rating";
        break;
      case "autoAdvance":
        this.settings.autoAdvance = this.settings.autoAdvance === "off" ? "noDecision" : this.settings.autoAdvance === "noDecision" ? "all" : "off";
        break;
      case "copy":
        this.copyDetails(top);
        return;
      case "newGameAside":
        // Keep the save that can't be resumed (for a bug report), then start fresh.
        void setSaveAside()
          .catch(() => null)
          .then((key) => {
            this.hasSave = false;
            // Words only on screen (DESIGN.md Pregame); the storage key goes to the log.
            if (key !== null) console.info(`Old save kept aside as ${key}.`);
            this.status = key === null ? "" : "Your old save is kept.";
            this.act({ id: "title" }, { key: "1", label: "Quick play", on: true, action: "newGame" });
          });
        return;
      case "deleteSave":
        void deleteSave().finally(() => {
          this.hasSave = false;
          this.stack = [{ id: "title" }];
          this.autoHighlight = true;
          this.render();
        });
        return;
      case "restart":
        void readSave()
          .then((save) => (save === undefined ? Promise.reject(new Error("no save")) : this.client.send({ t: "resume", save })))
          .catch(() => {
            this.status = "There is no save to restart from.";
            this.renderStatus();
          });
        return;
      default:
        if (a.startsWith("tab:") && top.id === "box") top.tab = a.slice(4) as BoxTab;
        if (top.id === "box" && top.tab === "Game log") this.focusLog = true;
        this.render();
        return;
    }
    this.settingsStored = saveSettings(this.settings);
    this.animator.redraw();
    this.render();
  }

  private applyTextSize(): void {
    document.documentElement.style.setProperty("--text-scale", String(this.settings.textSize / 100));
  }

  private copyDetails(top: Overlay): void {
    let text = "";
    if (top.id === "simError") text = JSON.stringify({ error: top.info, save: this.game?.save ?? null });
    else if (this.game?.lastPlay !== null && this.game !== null) {
      const g = this.game;
      text = JSON.stringify({ seed: g.matchup.seed, leagueSeed: g.matchup.leagueSeed, playNumber: g.state?.playCount ?? null, event: g.lastPlay });
    }
    // navigator.clipboard exists only in secure contexts: a phone on the LAN over http has none.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    (typeof clipboard?.writeText === "function" ? clipboard.writeText(text) : Promise.reject(new Error("no clipboard")))
      .then(() => (this.status = "Copied."))
      .catch(() => (this.status = COPY_BLOCKED))
      .finally(() => this.renderStatus());
  }

  private rosterIds(team: Team, unit: Unit): string[] {
    const m = this.game?.matchup ?? this.matchup;
    if (m === null || m === undefined) return [];
    return m[team].pool.players.filter((p) => POSITION_UNIT[p.position] === unit).map((p) => p.id);
  }

  private moveRosterSelection(d: number): void {
    const top = this.top();
    if (top?.id !== "roster") return;
    const n = this.rosterIds(top.team, top.unit).length;
    if (n > 0) top.sel = (top.sel + d + n) % n;
  }

  private openCard(ids: readonly string[], index: number): void {
    if (ids.length === 0) return;
    this.requestRanks(ids[index] as string);
    this.openOverlay({ id: "card", ids, index });
  }

  private requestRanks(id: string): void {
    if (!this.ranks.has(id)) this.client.send({ t: "ranks", playerId: id, leagueSeed: this.game?.matchup.leagueSeed ?? this.leagueSeed });
  }

  // ------------------------------------------------------------ cards and the Calling preview

  private onCardScreen(): boolean {
    const m = this.game?.menu;
    return this.top()?.id === "game" && m !== null && m !== undefined && cardKind(current(m)) !== null;
  }

  /** Compact fallback: an overlay too short for art, or large text, drops the art (spec, Layout of cards). */
  private compact(): boolean {
    return (this.placement?.compact ?? false) || this.settings.textSize >= 150 || (this.textRowsFor !== null && this.textRowsFor === this.game?.menu);
  }

  /** Cards in the grid's first row: the columns that fit the overlay now. */
  private gridColumns(): number {
    const cards = [...this.root.panel.querySelectorAll<HTMLElement>(".cards .play-card")];
    const top = cards[0]?.offsetTop;
    return Math.max(1, cards.filter((c) => c.offsetTop === top).length);
  }

  /**
   * What the overlay must leave visible (full-screen amendment): the line of scrimmage, the line to
   * gain and your lineup at the set. Your lineup's depth covers every unit the current call screen
   * can put on the field, so the overlay doesn't move as the focus moves. Null off the field.
   */
  private guard(): Guard | null {
    const g = this.game;
    const t = this.templates;
    if (g === null || t === null || this.stack[0]?.id !== "game") return null;
    const s = this.hudState(g);
    if (s === null || s.phase === "final") return null;
    const side = s.possession === g.human ? "offense" : "defense";
    const req = g.request;
    let depth = 0;
    if (g.menu !== null && req !== null && (req.kind === "offenseCall" || req.kind === "try" || req.kind === "defenseCall")) {
      const m = g.menu;
      const units = menuRows(m, this.menuData()).flatMap((r) => {
        const c = r.option === undefined ? null : this.countsFor(m, r.option);
        return c === null ? [] : [unitDepth(t, c.side, c.unit, c.call)];
      });
      const f = m.picks.includes("formation") ? m.picks[m.picks.indexOf("formation") + 1] : undefined;
      if (f !== undefined) units.push(unitDepth(t, "offense", f, null));
      depth = units.length > 0 ? Math.max(...units) : deepestUnit(t, side);
    }
    const preview = this.previewFrame;
    // Only a call's lineup moves the guard: a kickoff lineup (U8) is 60 yards deep and public.
    const calling = req !== null && (req.kind === "offenseCall" || req.kind === "try" || req.kind === "defenseCall");
    if (preview !== null && calling) {
      // The lineup actually shown, in case it sits deeper than its template (never shallower).
      const own = preview.marks.filter((x) => !x.huddle && x.side === (side === "offense" ? "O" : "X"));
      for (const x of own) depth = Math.max(depth, Math.abs((x.keys[0]?.y ?? s.spot) - s.spot));
    }
    return { los: s.spot, lineToGain: s.phase === "scrimmage" && !s.goalToGo ? s.spot + s.distance : null, side, depth };
  }

  /** Places the panel and the player card over the field, and hides the panel during the live play. */
  private placeOverlays(): void {
    const l = this.layoutNow;
    const markYards = l.markPx / Math.max(1e-9, l.s);
    // Q1: while the app continues a dead ball itself, the calling screen stays hidden (the field shows).
    // Phone replay mode: the call sheet is not reachable (Layout, Replay mode), so the panel hides as during a play.
    const shown = overlaysShown({ animating: this.animating || this.autoAdvancing || this.replay != null, markCard: this.markCard !== null });
    // In a game the screens switch (docs/specs/m2-screen-switch.md): calling fills the window, the
    // play is the field alone. Out of a game, placeOverlay as before.
    const screen = gameScreen({ inGame: this.game !== null && this.stack[0]?.id === "game", animating: this.animating || this.autoAdvancing });
    const geo = this.phoneChrome();
    // Stacked (Layout, Stacked; Decision 10): the calling screen and every overlay over a game run from
    // the bug's band to the window's bottom, full width; the calling screen is on the stage, and every
    // other screen over a game is a sheet from the bottom (an overlay panel, not .screen). Short: the
    // same, in the side column (Every screen: sheets over the side column).
    // Short's Last play sheet spans the usable width (R9); every other phone screen, the chrome's.
    const sg = this.shortSplit() ? this.shortGeo : null;
    const across = sg != null ? { left: sg.insets.left, width: Math.max(0, sg.width - sg.insets.left - sg.insets.right) } : geo;
    const p: Placement =
      geo !== null && across !== null
        ? { left: across.left, width: across.width, top: geo.bandBottom, maxHeight: Math.max(0, geo.height - geo.bandBottom), anchor: "top", where: this.top()?.id === "game" ? "screen" : "sheet", compact: true, fill: true }
        : screen === "calling"
          ? callingPlacement(l)
          : placeOverlay(l, this.animator.cameraY(), this.loading !== null || this.fatal !== null ? null : this.guard(), markYards, this.animator.ballX());
    // Stacked: placePhoneField shows or hides the one field.
    if (geo === null) this.root.canvas.style.visibility = screen === "calling" ? "hidden" : "";
    // A switch fades the incoming screen in (DESIGN.md UI transitions); the timeline never waits on it.
    // Stacked: the field never fades (it stays from call to whistle); its chrome has its own motion.
    if (geo !== null) this.screenShown = screen;
    else if (screen !== this.screenShown) {
      if (screen === "play") for (const el of [this.root.canvas, this.root.rail]) restartAnimation(el, "screen-in");
      else if (screen === "calling" && this.screenShown === "play") restartAnimation(this.root.panel, "screen-in");
      this.screenShown = screen;
    }
    this.placement = p;
    const panel = this.root.panel;
    const hadFocus = panel.contains(document.activeElement);
    // Every overlay element, shown or hidden by the one rule. Inline display too, so no class rule
    // (.panel.wide is a grid) can show a hidden overlay.
    const els: Record<OverlayId, HTMLElement> = { panel, "mark-card": this.root.markCard };
    for (const id of OVERLAY_IDS) {
      els[id].hidden = !shown[id];
      els[id].style.display = shown[id] ? "" : "none";
    }
    if (!shown.panel && hadFocus) this.root.main.focus({ preventScroll: true });
    this.position(panel, p.left, p.width, p.top, p.maxHeight, p.anchor);
    // The calling screen has no panel background: the stage shows through and the call sheet is the
    // one sheet (DESIGN.md Calling screen). Panels placed by placeOverlay are overlays: opaque color.overlay.
    const sheet = geo !== null && this.top()?.id !== "game";
    panel.style.background = sheet ? overlayBackground() : p.where === "screen" ? "transparent" : overlayBackground();
    panel.classList.toggle("phone-screen", geo !== null && !sheet);
    panel.classList.toggle("phone-sheet", sheet);
    panel.classList.toggle("short-split", sg != null);
    panel.style.setProperty("--split-left", sg == null ? "" : `${sg.column.left - sg.insets.left}px`);
    panel.style.setProperty("--split-content-w", sg == null ? "" : `${sg.column.width}px`);
    panel.style.setProperty("--split-rows-w", sg == null ? "" : `${sg.side.width}px`);
    // In the side column the panel fills it, top bar to window bottom, so the footer sits at the bottom.
    panel.style.height = p.fill ? `${p.maxHeight}px` : "";
    panel.classList.toggle("side", p.where === "side");
    panel.classList.toggle("screen", p.where === "screen");
    // Two cards side by side at 760 px of content width and up (the content is at most 1160 px, 24 px padding each side).
    const content = p.where === "screen" ? Math.min(1160, p.width - 48) : p.width;
    panel.classList.toggle("wide", geo === null && this.top()?.id === "game" && p.where !== "sheet" && p.where !== "side" && content >= 760);
    panel.classList.toggle("compact", p.compact);
    const card = this.root.markCard;
    card.classList.toggle("phone-card", geo !== null);
    card.style.height = "";
    if (shown["mark-card"] && geo !== null && this.short()) {
      // Short: over the side column, under the bug (Every screen, Player card), so never over the field.
      this.position(card, geo.left, geo.width, geo.bandBottom, geo.height - geo.bandBottom, "top");
      card.style.height = `${geo.height - geo.bandBottom}px`;
    } else if (shown["mark-card"] && geo !== null) {
      // Decision 10: from the bottom up to 16 px under the mark, else from under the strip down to 16 px above it.
      const hit = this.animator.marks().find((x) => x.id === this.markCard);
      const my = hit === undefined ? geo.height / 2 : l.field.top + hit.y;
      const r = l.markPx / 2;
      const box = phoneCardBox({ top: my - r, bottom: my + r }, { windowHeight: geo.height, stripBottom: geo.stripBottom, bandBottom: geo.bandBottom });
      this.position(card, 0, geo.width, box.top, box.bottom - box.top, "top");
      card.style.height = `${box.bottom - box.top}px`;
    } else if (shown["mark-card"]) {
      // The play screen places the card from the drawn stage (the centered column and rail), never
      // from layoutFor's flush-left side margin, so it never lands on the column.
      const onCard = screen === "play" ? playCardPlacement(playStage(l, this.settings.textSize / 100)) : null;
      if (onCard !== null) {
        this.position(card, onCard.left, onCard.width, onCard.top, onCard.maxHeight, "top");
      } else if (screen !== "play" && (p.where === "side" || p.where === "screen")) {
        // Over the calling screen's panel (the field isn't shown), or menu mode's side column.
        this.position(card, p.left, Math.min(360, p.width), p.top, p.maxHeight, "top");
      } else {
        // Beside the panel's stretch, on the side away from the player; full height while the play is paused.
        const hit = this.animator.marks().find((x) => x.id === this.markCard);
        const f = floatingCardPlacement(l, hit?.x ?? null);
        if (shown.panel) this.position(card, f.left, f.width, p.top, p.maxHeight, p.anchor);
        else this.position(card, f.left, f.width, f.top, f.maxHeight, "top");
      }
    }
  }

  private position(el: HTMLElement, left: number, width: number, top: number, maxHeight: number, anchor: "top" | "bottom"): void {
    el.style.left = `${left}px`;
    el.style.width = `${width}px`;
    el.style.maxHeight = `${maxHeight}px`;
    if (anchor === "top") {
      el.style.top = `${top}px`;
      el.style.bottom = "auto";
    } else {
      el.style.top = "auto";
      el.style.bottom = `${window.innerHeight - (top + maxHeight)}px`;
    }
  }

  private countsFor(m: MenuState, optionId: string): { counts: Readonly<Partial<Record<string, number>>>; side: "offense" | "defense"; unit: string; call: string | null } | null {
    const ui = this.ui;
    if (ui === null) return null;
    const kind = cardKind(current(m));
    const formation = m.picks[m.picks.indexOf("formation") + 1];
    switch (kind) {
      case "formation":
        return { counts: ui.personnel.offense[optionId] ?? {}, side: "offense", unit: optionId, call: null };
      case "play":
        return formation === undefined ? null : { counts: ui.personnel.offense[formation] ?? {}, side: "offense", unit: formation, call: optionId };
      case "package": {
        const pkg = optionId === "specials" ? "goalLine" : optionId;
        return { counts: ui.personnel.packages[pkg] ?? {}, side: "defense", unit: pkg, call: null };
      }
      case "coverage": {
        const pkg = ui.presetPackage[optionId] ?? "base";
        return { counts: ui.personnel.packages[pkg] ?? {}, side: "defense", unit: pkg, call: optionId };
      }
      default:
        return null;
    }
  }

  /**
   * U1: focusing Same call or Earlier call previews that call on its own lineup, formation (or
   * package) plus play art, drawn from the call only (calling spec decision 9, P3). Null for a call
   * with no lineup (a kick, a kneel) or no call yet: the committed state stays.
   */
  private recentCallCounts(g: GameView, option: string): ReturnType<App["countsFor"]> {
    const ui = this.ui;
    const req = g.request;
    if (ui === null || req === null) return null;
    if (req.kind === "defenseCall") {
      if (option !== "sameCall" || req.sameCall === null) return null;
      const pkg = ui.presetPackage[req.sameCall] ?? "base";
      return { counts: ui.personnel.packages[pkg] ?? {}, side: "defense", unit: pkg, call: req.sameCall };
    }
    if (req.kind !== "offenseCall" && req.kind !== "try") return null;
    const e = option === EARLIER_CALL && req.kind === "offenseCall" ? earlierCall(g.events, g.human, req) : null;
    const call = option === EARLIER_CALL ? (e?.on === true ? e.call : null) : req.sameCall;
    if (call === null || call.formation === undefined) return null;
    const leaf = call.call === "goForTwo" ? (call.twoPointPlay ?? null) : call.call;
    return { counts: ui.personnel.offense[call.formation] ?? {}, side: "offense", unit: call.formation, call: leaf };
  }

  /** Text rows with the personnel line as the note (the compact fallback). */
  private withPersonnel(m: MenuState, list: readonly MenuRow[]): MenuRow[] {
    return list.map((r) => {
      const c = r.option === undefined ? null : this.countsFor(m, r.option);
      return c === null || (cardKind(current(m)) !== "formation" && cardKind(current(m)) !== "package") ? r : { ...r, note: personnelLine(c.counts, c.side) };
    });
  }

  /** The card grid: each row as a card with its play art; Esc, Same call and T stay text rows under it. */
  private cardGrid(m: MenuState, list: readonly MenuRow[]): HTMLElement {
    const t = this.templates;
    const kind = cardKind(current(m));
    const grid = h("div", { class: "cards", role: "group", "aria-label": menuTitle(m) });
    const rest: HTMLElement[] = [];
    list.forEach((r, i) => {
      const c = r.option === undefined || r.option === "sameCall" || r.option === "timeout" ? null : this.countsFor(m, r.option);
      if (c === null || t === null || kind === null) {
        rest.push(this.rowButton(r, i, () => (this.animating ? undefined : this.pick(r.key))));
        return;
      }
      const personnel = kind === "formation" || kind === "package" ? personnelLine(c.counts, c.side) : null;
      const desc = this.ui?.catalog.screens.flatMap((s) => s.choices).find((x) => x.id === r.option)?.description ?? "";
      const name = [r.key, r.label, personnel].filter((x) => x !== null).join(", ");
      const b = h(
        "button",
        { class: `play-card${r.on ? "" : " off"}${i === this.highlight ? " hl" : ""}`, type: "button", "data-i": String(i), "data-key": r.key, "aria-label": name, "aria-description": desc, "aria-disabled": r.on ? undefined : "true" },
        h("span", { class: "play-card-label" }, h("span", { class: "key" }, r.key), " ", r.label, r.on ? "" : ` (${r.reason ?? "not now"})`),
      );
      const art = h("span", { class: "play-card-art", "aria-hidden": "true" });
      art.innerHTML = cardSvg(cardArt(kind, c.unit, c.call, c.counts, t), c.side);
      b.append(art);
      if (personnel !== null) b.append(h("span", { class: "play-card-personnel" }, personnel));
      b.addEventListener("click", (e) => {
        if (clickPicks(e.detail) && !this.animating) this.pick(r.key);
      });
      // Hover moves the highlight and the field preview in place: rebuilding the panel here swapped
      // the card out between press and release, and the click never picked (click.ts).
      const take = (): void => {
        if (this.highlight === i && this.previewArmed && this.status === desc) return;
        this.highlight = i;
        this.previewArmed = true;
        this.status = desc;
        this.markHighlight();
        if (this.markCard === null && document.activeElement !== b) b.focus({ preventScroll: true });
        this.updatePreview();
        this.renderStatus();
      };
      // After a key, only a pointer that really moves takes the highlight (keyedSinceMove). Hover is
      // a mouse's only (phone layout spec, Decision 6): a tap's mouseenter takes nothing.
      b.addEventListener("mouseenter", () => {
        if (!this.keyedSinceMove && hoverAllowed(this.inputMode, this.lastPointer)) take();
      });
      b.addEventListener("pointermove", (e) => {
        if (!hoverAllowed(this.inputMode, e.pointerType)) return;
        if (!this.pointerMoved(e)) return;
        this.keyedSinceMove = false;
        take();
      });
      grid.append(b);
    });
    return h("div", {}, grid, h("div", { class: "rows" }, ...rest));
  }

  /**
   * The field while calling (Pre-snap state 2): your lineup for the focused or picked formation or
   * package, the focused play's art faint, their huddle. State 1 (the last play's frame) until the
   * first input on a first screen, and again on Esc back to it.
   */
  private updatePreview(): void {
    const g = this.game;
    // A state 2 input that didn't rebuild the panel (hovering a card): the scrub bar goes, back to the resting frame (PS6).
    if (this.scrubOn === true && g !== null && this.callingState2(g)) this.hideScrub();
    // Replay mode holds the record's frame; the calling screen's preview waits for Done.
    if (this.replay != null) return;
    if (g === null || g.menu === null || g.request === null || this.animating || this.templates === null || this.motion === null || g.state === null) return;
    const req = g.request;
    // Before a kickoff, theirs or yours: both units lined up from the moment the dead ball shows (U8).
    if (req.kind === "kickoff" || (req.kind === "continue" && req.about.what === "theyKickOff")) return this.showPublic(g, req.seq, "kickoff");
    // U1: their visible line-up (punt, field goal, extra point, kneel, spike): both units, no input needed.
    if (req.kind === "continue" && req.about.what === "theyLineUp" && PUBLIC_CALLS.has(req.about.call)) return this.showPublic(g, req.seq, req.about.call as PublicCall);
    if (req.kind !== "offenseCall" && req.kind !== "try" && req.kind !== "defenseCall") return;
    const m = g.menu;
    const s = g.state;
    const list = menuRows(m, this.menuData(), this.menuExtra(g));
    const focused = list[this.highlight]?.option;
    // U1: your Kick rows on focus line up your kick unit and their return unit (public before every kick).
    if (current(m) === "offense.kick" && (focused === "punt" || focused === "fieldGoal") && this.previewArmed) return this.showPublic(g, req.seq, focused);
    let c = focused === undefined ? null : focused === "sameCall" || focused === EARLIER_CALL ? this.recentCallCounts(g, focused) : this.countsFor(m, focused);
    // Off a card (the Back row) on a deeper screen: the picked formation, no art.
    if (c === null && m.picks.includes("formation")) {
      const f = m.picks[m.picks.indexOf("formation") + 1];
      if (f !== undefined && this.ui !== null) c = { counts: this.ui.personnel.offense[f] ?? {}, side: "offense", unit: f, call: null };
    }
    const first = isFirstScreen(m);
    if (c === null || (first && !this.previewArmed)) {
      if (this.previewKey !== "") {
        this.previewKey = "";
        this.previewFrame = null;
        this.animator.restoreLast(this.sceneFor(s.possession, s.spot, null));
      }
      return;
    }
    const scale = this.previewScale();
    const key = JSON.stringify([req.seq, c.unit, c.call, scale.s]);
    if (key === this.previewKey) return;
    this.previewKey = key;
    const frame = callingFrame({
      side: c.side,
      los: s.spot,
      firstDown: s.phase === "scrimmage" && !s.goalToGo ? s.spot + s.distance : null,
      unit: c.unit,
      call: c.call,
      lineups: req.lineups,
      counts: c.counts,
      opponentCount: 11,
      templates: this.templates,
      motion: this.motion,
      pxPerYard: scale.s,
      markPx: scale.markPx,
      endZoneYards: this.ui?.rules.field.endZoneYards ?? 10,
    });
    const ms = this.reducedMotion() ? 0 : this.motion.preSnap.glideMs;
    const shown = glide(this.previewFrame, frame, ms);
    this.previewFrame = frame;
    this.animator.still(shown, this.sceneFor(s.possession, s.spot, frame.firstDown), this.previewFrame === null ? 0 : ms);
  }

  // ------------------------------------------------------------ stacked mode (phone layout spec, chunk 2)

  /** Stacked mode: an upright phone (Decision 1). */
  private stacked(): boolean {
    return this.layoutModeNow === "stacked" && this.phoneGeo !== null;
  }

  /** Short mode: a sideways phone (Decision 1). `!= null`: an App made without its constructor has no field. */
  private short(): boolean {
    return this.layoutModeNow === "short" && this.shortGeo != null;
  }

  /** Either phone mode: the phone parts (strip, tiles, Last play line, play bar, sheets) are the same in both. */
  private phone(): boolean {
    return this.stacked() || this.short();
  }

  /**
   * Where the phone screens' parts sit across: the window in stacked mode, the side column in short
   * mode (Layout, Short). Down: the bug's band, the strip, then everything to the window's bottom.
   */
  private phoneChrome(): { readonly left: number; readonly width: number; readonly bandBottom: number; readonly stripBottom: number; readonly height: number } | null {
    const st = this.stacked() ? this.phoneGeo : null;
    if (st !== null) return { left: 0, width: st.width, bandBottom: st.bandBottom, stripBottom: st.stripBottom, height: st.height };
    const sh = this.short() ? this.shortGeo : null;
    if (sh !== null && sh !== undefined) return { left: sh.side.left, width: sh.side.width, bandBottom: sh.bandBottom, stripBottom: sh.stripBottom, height: sh.height };
    return null;
  }

  /** Short mode's Last play sheet: the two-part form over the full usable width (Chunk 3 rulings, R9). */
  private shortSplit(): boolean {
    const id = this.top()?.id;
    // Chunk 5 (R20 a): the box score and game log, halftime, final and Controls take the same form:
    // content to read and a few rows, which don't both fit the side column. Settings and Pause, rows
    // only, stay over the side column; in menu mode Controls stays a centered sheet.
    return this.short() && (id === "details" || id === "box" || id === "halftime" || id === "end" || (id === "controls" && uiMode(this.game) === "game"));
  }

  /** The phone canvas's span on the window: stacked, the strip to the play bar; short, the field column. */
  private phoneCanvas(): Span | null {
    if (this.stacked() && this.phoneGeo !== null) return canvasSpan(this.phoneGeo);
    if (this.short() && this.shortGeo != null) return this.shortGeo.field;
    return null;
  }

  /** The bug's band: at the top of the side column in short mode (Layout, Short); else where styles.css puts it. */
  private placeTopBar(): void {
    const bar = this.root.topBar;
    const geo = this.short() ? this.shortGeo : null;
    bar.style.left = geo == null ? "" : `${geo.side.left}px`;
    bar.style.width = geo == null ? "" : `${geo.side.width}px`;
    bar.style.setProperty("--bug-pad", geo == null ? "" : `${geo.bugPad}px`);
  }

  /** A call tile under the pointer (stacked call sheet), or null. */
  private tileAt(e: PointerEvent): HTMLElement | null {
    if (!this.phone()) return null;
    const at = document.elementFromPoint(e.clientX, e.clientY);
    const b = at !== null && this.root.panel.contains(at) ? at.closest<HTMLElement>(".tiles > button[data-key]") : null;
    return b;
  }

  /**
   * A press on a row. Stacked, by touch: a call tile pressed within `touch.rowGuardMs` of the calling
   * screen appearing picks nothing (Decision 9; keys are never guarded), and a tile held shows its
   * preview and note through the desktop hover's path (PH12) until the finger lifts or slides off.
   */
  private rowDown(e: PointerEvent): void {
    let key = e.ctrlKey || e.metaKey || e.altKey ? null : this.rowKeyAt(e);
    const tile = key === null ? null : this.tileAt(e);
    if (tile !== null && rowGuarded({ now: performance.now(), appearedAt: this.callingAt, guardMs: this.motion?.touch.rowGuardMs ?? 0, touch: e.pointerType === "touch" })) key = null;
    this.clicks.down(key, this.clickScreen(), e.button);
    if (key !== null && tile !== null && e.pointerType === "touch" && !this.animating) {
      this.heldKey = "";
      this.holdTile(tile);
    }
  }

  /** Pointer up: the row pressed picks if the pointer is still on it (click.ts); a held tile lets go. */
  private rowUp(e: PointerEvent): void {
    const key = this.clicks.up(this.rowKeyAt(e), this.clickScreen(), e.button);
    this.releaseTile();
    if (key !== null && !this.animating) this.pick(key);
  }

  /** A finger moving over the sheet: the hold follows it from tile to tile; off the tiles it lets go (release there picks nothing). */
  private tileMove(e: PointerEvent): void {
    if (this.heldKey === null || e.pointerType !== "touch") return;
    const b = this.tileAt(e);
    if (b === null) {
      if (this.heldKey === "") return;
      this.heldKey = "";
      for (const x of this.root.panel.querySelectorAll<HTMLElement>(".tiles .held")) x.classList.remove("held");
      this.renderStatus();
      return;
    }
    this.holdTile(b);
  }

  private holdTile(b: HTMLElement): void {
    const key = b.dataset["key"] ?? "";
    if (key === this.heldKey) return;
    for (const x of this.root.panel.querySelectorAll<HTMLElement>(".tiles .held")) x.classList.remove("held");
    this.heldKey = key;
    b.classList.add("held");
    if (!this.touchHintSeen) {
      this.touchHintSeen = true;
      saveTouchHintSeen();
    }
    // The desktop hover's path (cardGrid's take): the highlight, the armed preview, the status.
    this.highlight = Number(b.dataset["i"] ?? "0");
    this.previewArmed = true;
    // A stale status (the Speed button's "Animation speed: 2x", say) would mask the held tile's note.
    this.status = "";
    this.markHighlight();
    this.updatePreview();
    this.renderStatus();
  }

  /** The finger lifted or was taken away: no tile is held. */
  private releaseTile(): void {
    if (this.heldKey == null) return;
    this.heldKey = null;
    for (const x of this.root.panel.querySelectorAll<HTMLElement>(".tiles .held")) x.classList.remove("held");
    this.renderStatus();
  }

  /** The marks inside the stacked field's visible window, in canvas px. */
  private phoneMarks(): { id: string; x: number; y: number }[] {
    const win = this.phoneWin;
    if (win === null) return [];
    const top = this.layoutNow.field.top;
    return this.animator.marks().filter((m) => top + m.y >= win.top && top + m.y <= win.bottom);
  }

  /** Stacked: a tap on a mark opens his player card (the M key's touch path); a tap on empty field does nothing. */
  private onFieldTap(e: PointerEvent): void {
    if (!this.phone() || uiMode(this.game) !== "game" || e.button !== 0) return;
    const rect = this.root.canvas.getBoundingClientRect();
    const hit = markAt(this.phoneMarks(), e.clientX - rect.left, e.clientY - rect.top, this.layoutNow.markPx);
    if (hit === null) return;
    this.openMarkCard(hit.id);
    this.markCardHovered = false;
  }

  /** The player card's Previous and Next (Left and Right): the marks on the field in turn. */
  private stepMarkCard(d: number): void {
    const marks = (this.phone() ? this.phoneMarks() : this.animator.marks()).map((m) => m.id);
    if (marks.length === 0) return;
    const i = marks.indexOf(this.markCard ?? "");
    this.openMarkCard(marks[(((i < 0 ? 0 : i + d) % marks.length) + marks.length) % marks.length] as string);
    this.markCardHovered = false;
  }

  private onCardSwipe(e: PointerEvent): void {
    const from = this.swipeFrom;
    this.swipeFrom = null;
    if (from === null || !this.phone() || this.markCard === null) return;
    const d = swipePage(from, { x: e.clientX, y: e.clientY }, window.innerWidth);
    if (d !== 0) this.stepMarkCard(d);
  }

  /**
   * The camera the stacked field draws at: the board's while the calling screen shows it, and
   * through the snap and the return the eased blend of the two (Decision 2). Null: the play's own.
   */
  private phoneCamera(): number | null {
    if (!this.phone()) return null;
    const tw = this.phoneTween;
    if (tw !== null) {
      // To the play or to replay mode: the animator's own camera (the play's, or followCamera at the playhead).
      const to = tw.to === "board" ? this.boardCanvasCamera() : this.animator.rawCamera();
      return to === null ? null : lerp(tw.from.camera, to, tw.f);
    }
    return this.phoneScreen === "calling" ? this.boardCanvasCamera() : null;
  }

  /**
   * Short (Chunk 3 rulings, R12): the board is the play's field, so its camera is the play's. The last
   * play's frame (the whistle frame) keeps the animator's own camera, the one the play ended on
   * (followCamera); previews and lineups take the play's camera at the set, the line of scrimmage
   * losFromTop down the whole column with no deepest-mark move; the coin toss keeps tossCamera. So the
   * camera doesn't change at the snap or the return. Null: the animator's own.
   */
  private shortBoardCamera(): number | null {
    const f = this.animator.shown();
    const t = this.templates;
    const g = this.game;
    const s = this.layoutNow.s;
    if (f === null || t === null || g === null || !(s > 0)) return null;
    const yards = this.layoutNow.field.height / s;
    if (g.state === null) return tossCamera(yards);
    const rec = this.animator.replayRecord?.() ?? null;
    if (rec !== null && f.tl === rec.tl) return null;
    return cameraAt(f.tl.los, yards, t.field.losFromTop);
  }

  /**
   * The board's camera on the stacked canvas: boardCamera for the frame shown, in the board's window
   * (the coin toss: the 50 at 40% of it), moved to the canvas's top.
   */
  private boardCanvasCamera(): number | null {
    if (this.short()) return this.shortBoardCamera();
    const canvas = this.phoneCanvas();
    const s = this.layoutNow.s;
    const board = this.phoneFit?.board ?? null;
    const f = this.animator.shown();
    const t = this.templates;
    const g = this.game;
    if (canvas === null || board === null || f === null || t === null || g === null || s <= 0) return null;
    const yards = (board.bottom - board.top) / s;
    const own = g.framePossession === null || g.framePossession === g.human ? "O" : "X";
    // The last play's frame (the whistle frame) follows the ball as the live play did, at the board's
    // own visible yards (Layout, Stacked: "followCamera for the whistle frame"; scrub spec decision 4);
    // previews and lineups keep boardCamera, the toss tossCamera.
    const rec = this.animator.replayRecord?.() ?? null;
    // R16: the whistle frame follows a respotted ball; the board's own camera (lineups, previews)
    // keeps the line of scrimmage a yard inside the board with its down tag on it.
    // The tag is drawn at the phone's capped label size (frameOpts, PH4), so its reach is too.
    const cam =
      g.state === null
        ? tossCamera(yards)
        : rec !== null && f.tl === rec.tl
          ? followCamera(f.tl, f.t, yards, t.field.losFromTop, t.field.panEdgeYards, { ms: DUR.snap, reduced: this.reducedMotion() })
          : stackedBoardCamera(boardCamera(f.tl.los, yards, ownLinedUpYs(f.tl, f.t, own), own, t.field.losFromTop), f.tl.los, yards, s, downTagReachPx(Math.min(this.settings.textSize / 100, PHONE.labelTextCap)));
    return canvasCamera(cam, board.top, canvas.top, s);
  }

  /** Where the phone field's visible window goes on the current screen; null: the field is hidden. Short: the whole field column on both screens. */
  private phoneTarget(): Span | null {
    const canvas = this.phoneCanvas();
    if (canvas === null) return null;
    if (this.phoneScreen === "play") return this.stacked() && this.phoneGeo !== null ? this.phoneGeo.play : canvas;
    // Replay mode: the field under the strip, over the scrub panel (stacked); short, the whole column.
    if (this.phoneScreen === "replay") return this.stacked() ? (this.replayWin ?? this.phoneGeo?.play ?? canvas) : canvas;
    // Short: the whole column on the calling screen too, whether or not fitPhone has run yet, so the field never hides.
    if (this.phoneScreen === "calling") return this.short() ? canvas : (this.phoneFit?.board ?? null);
    return null;
  }

  /**
   * Places the stacked field for the screen now: the board's window on the calling screen, the play's
   * under the "This play" lines. A switch between the two moves the window's edges and the camera
   * together over dur.snap on ease.standard (the snap and the return); reduced motion cuts. With no
   * board the field is hidden on the calling screen and fades in at the snap (Without the board).
   * Short: the window is the whole field column on both screens and the board's camera is the play's
   * (R12), so nothing on the field moves at the snap or the return; the side column swaps in one frame
   * and fades in (Layout, Short).
   */
  private placePhoneField(): void {
    const c = this.root.canvas;
    const frame = this.fieldFrame;
    const canvas = this.phoneCanvas();
    if (canvas === null || !this.phone()) {
      this.stopPhoneTween();
      this.phoneScreen = null;
      this.phoneWin = null;
      c.style.top = "";
      c.style.clipPath = "";
      if (frame !== undefined) frame.hidden = true;
      return;
    }
    const inGame = uiMode(this.game) === "game" && this.stack[0]?.id === "game";
    const played = gameScreen({ inGame, animating: this.animating || this.autoAdvancing });
    const screen = played === "calling" && this.replay != null ? "replay" : played;
    const before = this.phoneScreen;
    // Into or out of replay mode: the window and camera on screen just before the switch (the
    // animator's camera has already moved to the replay, or back to the resting frame).
    const switchFrom = this.replaySwitchFrom;
    this.replaySwitchFrom = null;
    const camBefore = switchFrom?.camera ?? this.animator.cameraY();
    this.phoneScreen = screen;
    c.style.top = `${canvas.top}px`;
    const now = performance.now();
    const still = this.reducedMotion();
    // The return's rise and the misfire guard come from one answer, made from the fit fitPhone just
    // made for this calling screen: the guard runs from the switch until rowGuardMs after the sheet
    // starts to fade in (gap ruling 5), and the sheet rises then.
    if (screen === "calling" && before !== "calling") {
      // Short: the field doesn't shrink back, so the side column fades in at once (the "rise-now" form).
      // Done in replay mode returns as the play does: the field's edges move back, then the rest rises in.
      const ret = callingReturn(now, { fromPlay: before === "play" || before === "replay", still, withBoard: this.stacked() && this.phoneFit?.board != null, snapMs: DUR.snap });
      this.callingAt = ret.appearsAt;
      if (ret.rise !== null) {
        this.root.panel.querySelector<HTMLElement>(".phone-last")?.classList.add(ret.rise);
        this.root.panel.querySelector<HTMLElement>(".phone-call")?.classList.add(ret.rise, "rise-2");
      }
    }
    if (screen === "play" && before === "calling") this.routeFadeAt = still ? null : now;
    const target = this.phoneTarget();
    if (target === null) {
      this.stopPhoneTween();
      this.phoneWin = null;
      c.style.visibility = "hidden";
      if (frame !== undefined) frame.hidden = true;
      return;
    }
    const wasHidden = c.style.visibility === "hidden";
    c.style.visibility = "";
    // The 1 px hairlines are the stacked field's top and bottom edges; the short field is a full-height column.
    if (frame !== undefined) frame.hidden = !this.stacked();
    // Without the board (fit step 5): the field fades in at the snap, and into replay mode the same way.
    if (wasHidden && (screen === "play" || screen === "replay") && !still) restartAnimation(c, "screen-in");
    const from = switchFrom?.win ?? this.phoneWin;
    // Short has no tween: the window is the whole column on both screens and the camera is the same
    // on either side of the snap and the return (Chunk 3 rulings, R12).
    if (this.stacked() && before !== null && before !== screen && from !== null && !still && screen !== null) {
      this.stopPhoneTween();
      this.phoneTween = { from: { win: from, camera: camBefore }, to: screen === "calling" ? "board" : screen, t0: now, f: 0, raf: 0 };
      this.stepPhoneTween();
      return;
    }
    if (this.phoneTween === null) {
      this.applyPhoneWin(target);
      this.animator.redraw();
    }
  }

  private stepPhoneTween(): void {
    const tw = this.phoneTween;
    const target = this.phoneTarget();
    if (tw === null) return;
    if (target === null) {
      this.stopPhoneTween();
      return;
    }
    const lin = Math.min(1, (performance.now() - tw.t0) / DUR.snap);
    tw.f = ease(EASE.standard, lin);
    this.applyPhoneWin(lerpSpan(tw.from.win, target, tw.f));
    if (lin >= 1) {
      this.phoneTween = null;
      this.applyPhoneWin(target);
    } else tw.raf = requestAnimationFrame(() => this.stepPhoneTween());
    this.animator.redraw();
  }

  private stopPhoneTween(): void {
    // `!= null`: an App made without its constructor (the test harness) has no tween field at all.
    if (this.phoneTween != null) cancelAnimationFrame(this.phoneTween.raf);
    this.phoneTween = null;
  }

  /** The field's visible window: the canvas clipped to it, the hairlines on its edges. */
  private applyPhoneWin(win: Span): void {
    const c = this.phoneCanvas();
    if (c === null) return;
    this.phoneWin = win;
    this.root.canvas.style.clipPath = `inset(${Math.max(0, win.top - c.top)}px 0 ${Math.max(0, c.bottom - win.bottom)}px 0)`;
    const frame = this.fieldFrame;
    if (frame !== undefined) {
      frame.style.top = `${win.top}px`;
      frame.style.height = `${Math.max(0, win.bottom - win.top)}px`;
    }
  }

  /** The routes on the stacked field: full strength on the board, dropping to the play's over dur.fast at the snap. */
  private phoneRouteAlpha(base: number): number {
    if (this.phoneScreen === "calling" || this.phoneTween?.to === "board") return BOARD_ROUTE_ALPHA;
    const at = this.routeFadeAt;
    if (at === null) return base;
    const f = Math.min(1, (performance.now() - at) / DUR.fast);
    if (f >= 1) this.routeFadeAt = null;
    return lerp(BOARD_ROUTE_ALPHA, base, f);
  }

  /**
   * The stacked calling screen's fit (Layout, Stacked), on the built panel: the tiles paired by width
   * (PH10), then the fit steps in order on the measured Last play line until the board is 19 yards
   * tall, or no board (PH8). The coin toss's stage goes on the field the first time it shows. Short
   * mode pairs the tiles the same way, then runs its own fit steps in the side column (fitShort).
   */
  private fitPhone(): void {
    const geo = this.phoneGeo;
    const panel = this.root.panel;
    const g = this.game;
    if (!this.phone()) return;
    const sheet = panel.querySelector<HTMLElement>(".phone-call");
    // Replay mode keeps the calling screen's last fit (the board's window it returns to); Done fits again.
    if (g === null || sheet === null || panel.hidden || this.top()?.id !== "game" || this.animating || this.autoAdvancing || this.replay != null) return;
    const ts = this.settings.textSize / 100;
    const tiles = sheet.querySelector<HTMLElement>(".tiles");
    const last = panel.querySelector<HTMLElement>(".phone-last");
    const tracker = panel.querySelector<HTMLElement>(".phone-tracker");
    // The note line's height is set here, with this screen's status in its cell, and holds until the
    // next fit: a status that changes later (a hold clears it, "Working...") never moves the tiles
    // under a finger.
    const note = sheet.querySelector<HTMLElement>(".note-line");
    const noteStatus = note?.querySelector<HTMLElement>(".status") ?? null;
    if (note !== null && noteStatus !== null) {
      this.writeStatus(noteStatus);
      note.style.height = "";
      const nh = note.offsetHeight;
      if (typeof nh === "number" && nh > 0) note.style.height = `${nh}px`;
    }
    // The sheet's own top, without the return's 8 px rise: the panel runs to the window's bottom and
    // the sheet is docked at its bottom.
    const sheetTop = (): number => {
      const hgt = sheet.offsetHeight;
      return typeof hgt === "number" ? panel.getBoundingClientRect().bottom - hgt : sheet.getBoundingClientRect().top;
    };
    if (tiles !== null) {
      const list = [...tiles.querySelectorAll<HTMLElement>(":scope > button[data-key]")];
      // Decision 5: three tiles per line from 600 px of the sheet's own inner width (the tiles' box,
      // inside the sheet's insets and padding), set before the pairing is measured.
      const inner = tiles.clientWidth;
      tiles.classList.toggle("three", typeof inner === "number" && tileColumns(inner) === 3);
      tiles.classList.toggle("scrolls", ts > PHONE.maxBoardText);
      tiles.classList.remove("reach");
      sheet.classList.remove("note-off");
      // PH10 as amended (R3): each tile measured in a shared cell, label and personnel line on one line each.
      for (const b of list) b.classList.remove("wide");
      tiles.classList.add("measuring");
      const measures: TileMeasure[] = list.map((b) => {
        const label = b.querySelector<HTMLElement>(".label");
        const personnel = b.querySelector<HTMLElement>(".tile-sub.personnel");
        const reason = b.querySelector<HTMLElement>(".tile-sub.reason");
        const lineH = reason === null ? 0 : parseFloat(getComputedStyle(reason).lineHeight);
        return {
          label: label?.scrollWidth ?? 0,
          room: label?.clientWidth ?? 0,
          ...(personnel === null ? {} : { personnel: personnel.scrollWidth }),
          ...(reason === null || !(lineH > 0) ? {} : { reasonLines: Math.round(reason.getBoundingClientRect().height / lineH) }),
        };
      });
      tiles.classList.remove("measuring");
      const spans = tileSpans(measures, ts);
      list.forEach((b, i) => b.classList.toggle("wide", spans[i] === true));
      // Reach (R3; PH11 restated): a tile's top above the reach line drops the tiles to 44 px.
      if (geo !== null && ts <= PHONE.maxBoardText && list.length > 0) {
        if (last !== null) last.dataset["form"] = "hidden";
        const sheetBox = sheet.getBoundingClientRect();
        const top = sheetTop() + Math.min(...list.map((b) => b.getBoundingClientRect().top - sheetBox.top));
        tiles.classList.toggle("reach", top < reachLine(geo.height));
      }
    }
    const height = (form: string): number => {
      if (last === null) return 0;
      last.dataset["form"] = form;
      return last.getBoundingClientRect().height;
    };
    if (geo === null) this.fitShort(g, panel, sheet, tiles, last, height);
    else this.fitStacked(g, geo, panel, last, tracker, ts, sheetTop, height);
    const strip = panel.querySelector<HTMLElement>(".phone-strip");
    if (strip !== null) fitStrip(strip);
    // The coin toss stage: the field from the first frame, no lines on it (Every screen, Coin toss stage).
    if (g.state === null && this.tossFor !== g) {
      this.tossFor = g;
      this.animator.idle({ ...this.sceneFor("home", 50, null), lines: false }, false, false);
    }
  }

  /** The stacked fit steps on the measured Last play line and tracker (Layout, Stacked; PH8). */
  private fitStacked(g: GameView, geo: StackedGeometry, panel: HTMLElement, last: HTMLElement | null, tracker: HTMLElement | null, ts: number, sheetTop: () => number, height: (form: string) => number): void {
    const heights = { full: height("full"), noWhy: height("noWhy"), first: height("first") };
    height("hidden");
    const trackerHeight = tracker === null ? undefined : tracker.getBoundingClientRect().height;
    const fit = stackedFit({ stripBottom: geo.stripBottom, sheetTop: sheetTop(), s: geo.s, textScale: ts, state2: this.callingState2(g), heights, hasTracker: tracker !== null, ...(trackerHeight !== undefined && trackerHeight > 0 ? { trackerHeight } : {}) });
    if (last !== null) last.dataset["form"] = fit.lastPlay;
    if (tracker !== null) tracker.hidden = !fit.tracker;
    panel.classList.toggle("phone-last-hidden", fit.lastPlay === "hidden");
    this.phoneFit = fit;
  }

  /**
   * The short fit steps (Layout, Short; Chunk 3 rulings, R10), measured in the side column: the Last
   * play line in its own form ("one or two lines"), then, while the column's content runs past its
   * bottom, in order: the line steps down through its smaller forms, the line becomes the strip's Last
   * play button, the note line hides, the tiles drop to 44 px with 4 px gaps, the sheet scrolls inside
   * itself. The board is the whole field column; there is no tracker line.
   */
  private fitShort(g: GameView, panel: HTMLElement, sheet: HTMLElement, tiles: HTMLElement | null, last: HTMLElement | null, height: (form: string) => number): void {
    const geo = this.shortGeo;
    if (geo == null) return;
    // The breadcrumb's cell holds the status once the note line hides (step 2): measured with every
    // status it can show on this menu (.crumb-cand), then held at that height (PH10).
    const cell = sheet.querySelector<HTMLElement>(".crumb-cell");
    if (cell !== null) cell.style.height = "";
    // The text lines each form takes under the label (the result, and the why when it shows).
    const lines = (form: string): number => {
      if (last === null) return 0;
      last.dataset["form"] = form;
      let n = 0;
      for (const p of last.querySelectorAll<HTMLElement>(".lp-result, .lp-why")) {
        const lh = parseFloat(getComputedStyle(p).lineHeight);
        const ph = p.getBoundingClientRect().height;
        if (lh > 0 && ph > 0) n += Math.round(ph / lh);
      }
      return n;
    };
    const form = shortLastForm({ full: lines("full"), noWhy: lines("noWhy"), first: lines("first") }, this.callingState2(g));
    const lastH = height(form);
    const order: readonly LastPlayForm[] = ["full", "noWhy", "first"];
    const smaller = order.slice(order.indexOf(form) + 1).map((f) => ({ form: f, height: height(f) }));
    height("hidden");
    // The sheet's own height (it fills the column's bottom when it is shorter), so measured unstretched.
    const sheetH = (note: boolean, compact: boolean): number => {
      sheet.classList.toggle("note-off", !note);
      tiles?.classList.toggle("reach", compact);
      panel.classList.add("short-measuring");
      const hgt = sheet.getBoundingClientRect().height;
      panel.classList.remove("short-measuring");
      return hgt;
    };
    const fit = shortFit({ room: geo.height - geo.stripBottom, lastPlay: form, last: lastH, smaller, sheet: sheetH });
    sheet.classList.toggle("note-off", !fit.note);
    tiles?.classList.toggle("reach", fit.compact);
    if (cell !== null && !fit.note) {
      const ch = cell.offsetHeight;
      if (typeof ch === "number" && ch > 0) cell.style.height = `${ch}px`;
    }
    if (last !== null) last.dataset["form"] = fit.lastPlay;
    panel.classList.toggle("phone-last-hidden", fit.lastPlay === "hidden");
    this.phoneFit = { step: fit.step, tracker: false, lastPlay: fit.lastPlay, board: geo.field };
  }

  /**
   * The stacked calling screen (Layout, Stacked): the strip, the tracker line, the Last play line, the
   * board's gap, the docked call sheet. Short (Layout, Short), in the side column: the strip, the Last
   * play line and the call sheet filling the rest; no tracker line (it is in the Last play sheet). The
   * matchup strip goes between the Last play line and the sheet once it is built (Chunk 3 rulings, R6:
   * not built on any branch, so hidden, with no space held and no fit step).
   */
  private phoneGamePanel(g: GameView, s: GameState | null): HTMLElement[] {
    const now = performance.now();
    const still = this.reducedMotion();
    const short = this.short();
    const onField = s !== null && (s.phase === "scrimmage" || s.phase === "kickoff" || s.phase === "try");
    // The tracker's line; from a quarter's end to the next snap the line score takes it (gap ruling 3).
    const tracker = !onField || s === null || short ? null : g.periodEnd != null ? h("div", { class: "phone-tracker phone-ls-line" }, this.phoneLineScore(g, now, still)) : h("div", { class: "phone-tracker" }, this.driveTracker(g, s, now, still));
    const out: HTMLElement[] = [];
    if (g.menu !== null && g.request !== null && !this.animating) {
      const m = g.menu;
      const crumbs = breadcrumb(m, this.menuData());
      const req = g.request;
      const crumbLine = h("h2", { class: "section-label crumbs" }, crumbs === "" ? menuTitle(m) : `${menuTitle(m)}, ${crumbs}`);
      // Short, once the note line hides (fit step 2): the status takes the breadcrumb's place while it
      // shows, in one cell, so the tiles under it don't move (renderNoteLine).
      // Every status the cell can show on this menu sits in it too, unseen, so it is as tall as the
      // tallest from the fit on and no tile moves when one shows (PH10).
      const cands = short ? this.crumbStatusTexts(g, m).map((t) => h("p", { class: "crumb-cand", "aria-hidden": "true" }, t)) : [];
      out.push(short ? h("div", { class: "crumb-cell" }, crumbLine, h("p", { class: "crumb-status", "aria-hidden": "true" }), ...cands) : crumbLine);
      if (req.kind === "continue") out.push(h("p", { class: "lineup" }, continueText(req.about, this.textCtx(g))));
      if (req.kind === "challenge") out.push(h("p", { class: "lineup" }, `Close call: ${req.closeCall.question} ${req.challengesLeft} challenge${req.challengesLeft === 1 ? "" : "s"} left; ${req.failedCostsTimeout ? `a failed challenge costs a timeout (${req.timeoutsLeft} left)` : "a failed challenge costs nothing"}.`));
      let list = menuRows(m, this.menuData(), this.menuExtra(g)).map((r: Row) => (r.on ? r : { ...r, reason: r.reasonText ?? reasonText(r.reason) }));
      // A first screen's Esc row ("Menu") is the strip's Menu button on a phone; Back rows stay tiles.
      if (isFirstScreen(m) && list[list.length - 1]?.key === "Esc") list = list.slice(0, -1);
      // A tile's bottom line is the personnel line (formation and package tiles) or the off reason (R3);
      // any other row note moves to the note line (DESIGN.md Call tiles).
      const kind = cardKind(current(m));
      const tileRows = kind === "formation" || kind === "package" ? this.withPersonnel(m, list) : list.map((r) => withoutNote(r));
      const tiles = this.rowsGroup(menuTitle(m), tileRows, m, true);
      tiles.classList.add("tiles");
      if (this.tileKeyless === true) tiles.classList.add("keyless");
      out.push(tiles);
      if (current(m) === "offense.clock" && req.kind === "offenseCall") out.push(h("p", { class: "soft" }, `Clock ${req.clockRunning ? "running" : "stopped"}. Tempo: ${tempoText(req.tempo)} (resets each drive).`));
    }
    out.push(this.noteLine(g));
    const last = this.phoneLastPlay(g);
    // The return's rise (the Last play line and the sheet, 40 ms apart) is set in placePhoneField,
    // after fitPhone, from the same fit as the misfire guard.
    const sheet = h("section", { class: "ov-menu sheet phone-call", "aria-label": "Your call" }, ...out);
    return [this.phoneStrip(g, s, true), tracker, last, short ? null : h("div", { class: "board-gap", "aria-hidden": "true" }), sheet].filter((x): x is HTMLElement => x !== null);
  }

  /**
   * The situation strip (Layout, Stacked): your side glyph, the down, the spot, the side words; on the
   * calling screen, the Menu button on first screens and (fit step 4) the Last play button. The same
   * down line on the play screen, where "This play (auto)" replaces the side words under auto-advance.
   */
  private phoneStrip(g: GameView, s: GameState | null, calling: boolean): HTMLElement {
    const strip = h("section", { class: "phone-strip", "aria-label": "Situation" });
    if (s === null) strip.append(h("div", { class: "sit-down" }, h("span", { class: "sit-dd" }, "Coin toss")));
    else {
      const now = performance.now();
      const ownMark = (g.framePossession ?? s.possession) === g.human ? "O" : "X";
      const sit = situationText(s, g.human);
      const at = sit.indexOf(" at ");
      const dd = at < 0 ? sit : sit.slice(0, at);
      const down = h("div", { class: "sit-down" }, h("span", { class: "sit-dd" }, dd));
      // The bug's down-change motion: the old down up and out, the new one up into place.
      const swap = this.reducedMotion() ? null : this.flights.get("down", DUR.base, now);
      if (swap !== null && swap.data["dd"] !== undefined && swap.data["dd"] !== dd) {
        down.append(h("span", { class: "sit-dd-old", "aria-hidden": "true" }, swap.data["dd"]));
        resume(down, "swap", swap.elapsed);
      }
      strip.append(sideGlyph(ownMark, this.inks(g.matchup)[g.human], SIDE_GLYPH.situation), down);
      const onField = s.phase === "scrimmage" || s.phase === "kickoff" || s.phase === "try";
      if (onField) strip.append(h("span", { class: "sit-yard" }, yardLineText(s.spot, s.possession, g.human)));
      const auto = !calling && this.railPlay?.auto === true;
      const side = auto ? "This play (auto)" : onField ? sideText(s, g.human) : "";
      if (side !== "") strip.append(h("span", { class: "sit-side" }, side));
    }
    if (!calling) return strip;
    // Menu pinned at the right end, the Last play button 6 px before it, the free space before the pair (R2).
    const lastBtn = h("button", { class: "strip-btn strip-last", type: "button" }, "Last play");
    opensOnPress(lastBtn, () => this.openLastPlaySheet());
    const btns = h("span", { class: "strip-btns" }, lastBtn);
    const m = g.menu;
    if (m !== null && isFirstScreen(m) && this.top()?.id === "game") {
      // Esc on a first screen: the pause menu, through the same pick as the key (data-key, click.ts).
      const menuBtn = h("button", { class: "strip-btn", type: "button", "data-key": "Esc" }, "Menu");
      menuBtn.addEventListener("click", (e) => {
        if (clickPicks(e.detail) && !this.animating) this.pick("Esc");
      });
      btns.append(menuBtn);
    }
    strip.append(btns);
    return strip;
  }

  /** D's touch path (Touch for every key): the Last play sheet. */
  private openLastPlaySheet(): void {
    if (this.top()?.id === "game" && this.game !== null && !this.animating) this.openOverlay({ id: "details" });
  }

  /**
   * The Last play line (Decision 7): "Last play", the result line, the why headline. Each form the
   * fit steps use is in the element (data-form picks one); the whole block opens the Last play sheet.
   */
  private phoneLastPlay(g: GameView): HTMLElement {
    const ev = g.lastPlay;
    const sec = h("section", { class: "ov-report phone-last", "aria-label": "Last play, open details", role: "button", tabindex: "0", "data-form": "full" }, h("p", { class: "section-label" }, "Last play"));
    opensOnPress(sec, () => this.openLastPlaySheet());
    // A role=button: Enter or Space opens it too (a held key's repeat goes on to onKey's repeat guard).
    sec.addEventListener("keydown", (e: KeyboardEvent) => {
      if ((e.key !== "Enter" && e.key !== " ") || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      this.openLastPlaySheet();
    });
    if (ev === null || g.cardResult === "") {
      sec.append(h("p", { class: "lp-result" }, "No plays yet."));
      return sec;
    }
    const inks = this.inks(g.matchup);
    const ctx = this.textCtx(g);
    sec.append(h("p", { class: "lp-result lp-full" }, ...teamChips(g.cardResult, inks)), h("p", { class: "lp-result lp-first" }, ...teamChips(resultHeadRefs(ev, ctx), inks)));
    if (g.why !== null && g.why !== "") sec.append(h("p", { class: "lp-why" }, g.why));
    return sec;
  }

  /** A tile's note while held: the choice's description (the desktop status line's text on hover). */
  private tileNote(r: Row): string {
    return r.option === undefined ? "" : (this.ui?.catalog.screens.flatMap((x) => x.choices).find((x) => x.id === r.option)?.description ?? "");
  }

  /**
   * The note line (Layout, Stacked): the status, else the held tile's note, else the one-time help.
   * Every text it can show on this menu is in it, stacked in one cell, so its height is the tallest
   * from the start and no tile moves while a finger is down (PH10).
   */
  private noteLine(g: GameView): HTMLElement {
    const line = h("div", { class: "note-line" }, h("p", { class: "status", role: "status" }));
    const m = g.menu;
    if (m !== null)
      menuRows(m, this.menuData(), this.menuExtra(g)).forEach((r, i) => {
        // An off tile's reason is on the tile itself (R3), so the line holds only descriptions, and a
        // row note that has no place on its tile (a timeout's "3 left").
        const kind = cardKind(current(m));
        const extra = r.note !== undefined && kind !== "formation" && kind !== "package" ? `${r.label}: ${r.note}.` : "";
        const n = [this.tileNote(r), extra].filter((x) => x !== "").join(" ");
        if (n !== "") line.append(h("p", { class: "note-cand", "data-note": String(i), "aria-hidden": "true" }, n));
      });
    if (!this.touchHintSeen) line.append(h("p", { class: "note-cand", "data-note": "help", "aria-hidden": "true" }, TOUCH_HELP));
    // R14: each status part it can show, one at a time, never seen here: they hold the line at the
    // tallest single text (the storage warning always among them).
    for (const t of this.crumbStatusTexts(g, m)) line.append(h("p", { class: "note-sizer", "aria-hidden": "true" }, t));
    return line;
  }

  /**
   * The parts the short breadcrumb cell can show on this menu once the note line hides, one at a time
   * (Chunk 3 rulings, R13): "Working..."; the status a press sets on the calling screen (the one in
   * force, a refused call, the copy results, S's speeds, R's replay-off line under reduced motion) or,
   * by keyboard, each off row's reason; and the storage warning, which always counts (a failed save can
   * arrive while the menu is up). The cell is held at the tallest. Anything else that arrives is shown
   * only if it fits (renderNoteLine).
   */
  private crumbStatusTexts(g: GameView, m: MenuState | null): string[] {
    const reasons = this.inputMode === "touch" || m === null ? [] : menuRows(m, this.menuData(), this.menuExtra(g)).filter((r) => !r.on).map((r) => `${r.label}: ${r.reasonText ?? reasonText(r.reason)}.`);
    const speeds = (["1x", "2x", "skip"] as const).map((v) => `Animation speed: ${v}`);
    const presses = [this.status, PICK_REFUSED, "Copied.", COPY_BLOCKED, ...speeds, ...(this.reducedMotion() ? [REPLAY_OFF] : [])];
    return [...new Set(["Working...", ...presses, ...reasons, this.storageWarning ?? "", STORAGE_BLOCKED].filter((t) => t !== ""))];
  }

  /**
   * The one part of the status the short breadcrumb cell shows (R13), the first set: "Working..." while
   * the sim's reply is late; the status the player's last press set, else by keyboard the highlighted
   * off row's reason; else the storage warning, the resting status. The note line's role=status keeps
   * the whole joined text (statusText).
   */
  private crumbStatusPart(): string {
    return this.statusParts()[0]?.text ?? "";
  }

  /**
   * Which one text the note line shows (Chunk 3 rulings, R14), the first that applies: "Working...";
   * the last press's status (else, by keyboard, the highlighted off row's reason); while a finger holds
   * a tile, its note or a blank line; the storage warning at rest; the one-time help. The role=status
   * element keeps every status part for screen readers; only the chosen one is drawn.
   */
  private renderNoteLine(box: HTMLElement): void {
    const line = box.querySelector<HTMLElement>(".note-line");
    const status = line?.querySelector<HTMLElement>(".status") ?? null;
    if (line === null || status === null) return;
    const statusOn = status.textContent !== "";
    const spans = [...status.querySelectorAll<HTMLElement>(".part")];
    // A line written as plain text (no parts) is one press's status.
    const parts = spans.length > 0 ? spans.map((el) => ({ kind: el.dataset["part"] ?? "press", el })) : statusOn ? [{ kind: "press", el: null }] : [];
    const held = this.heldKey !== null && this.heldKey !== "" ? String(this.highlight) : null;
    const cands = [...line.querySelectorAll<HTMLElement>(".note-cand")];
    const first = parts.find((p) => p.kind === "working") ?? parts.find((p) => p.kind === "press") ?? (held === null ? parts.find((p) => p.kind === "warning") : undefined);
    // A held tile with no description leaves the line blank at its height; the help never comes back (gap ruling 7).
    const on = first !== undefined ? null : held !== null ? (cands.some((c) => c.dataset["note"] === held) ? held : null) : this.touchHintSeen ? null : "help";
    status.classList.toggle("on", first !== undefined);
    for (const p of spans) p.classList.toggle("vis", first?.el === p);
    for (const c of cands) c.classList.toggle("on", on !== null && c.dataset["note"] === on);
    // Short fit step 2: the note line is hidden, so the status shows in the breadcrumb's place.
    const cell = box.querySelector<HTMLElement>(".crumb-cell");
    const crumbStatus = cell?.querySelector<HTMLElement>(".crumb-status") ?? null;
    if (cell !== null && crumbStatus !== null) {
      // One part at a time (R13); the note line's role=status above keeps the whole joined text.
      const part = statusOn && box.querySelector(".phone-call.note-off") !== null ? this.crumbStatusPart() : "";
      const over = part !== "";
      crumbStatus.textContent = part;
      // A status that doesn't fit the cell's held height (one no candidate covered) never paints over
      // the tiles or moves them: the breadcrumb stays, and the note line's role=status still reads it.
      const fits = !over || crumbStatus.getBoundingClientRect().height <= cell.getBoundingClientRect().height + 0.5;
      if (!fits) crumbStatus.textContent = "";
      cell.classList.toggle("status-on", over && fits);
    }
  }

  /**
   * The stacked play screen's chrome, in the rail's element (Layout, Stacked play screen): the strip's
   * same down line, the "This play" lines from the snap, and the play bar (Speed, Skip) at the bottom.
   */
  private renderPhoneRail(): void {
    const el = this.root.rail;
    // Stacked: the window under the bug; short: the side column under the bug (Layout, Short).
    const geo = this.phoneChrome();
    const g = this.game;
    if (this.replay != null && geo !== null && g !== null && uiMode(g) === "game") {
      this.renderReplayChrome(el, geo);
      return;
    }
    const show = geo !== null && g !== null && (this.animating || this.autoAdvancing) && uiMode(this.game) === "game" && this.stack[0]?.id === "game";
    el.hidden = !show;
    if (!show || geo === null || g === null) {
      this.railKey = "";
      this.phoneRailAt = null;
      return;
    }
    // R11: the snap's first frame on the play screen; the lines and the play bar fade in from it.
    const now = performance.now();
    if (this.phoneRailAt == null) this.phoneRailAt = now;
    const sinceSnap = now - this.phoneRailAt;
    const snapFade = sinceSnap < DUR.screen && !this.reducedMotion();
    el.style.left = `${geo.left}px`;
    el.style.top = `${geo.bandBottom}px`;
    el.style.width = `${geo.width}px`;
    el.style.height = `${Math.max(0, geo.height - geo.bandBottom)}px`;
    const r = this.railPlay;
    const inks = this.inks(g.matchup);
    const calls = r !== null && r.phase !== "pre" ? r.calls : [];
    const lines = h("section", { class: "phone-this-play", "aria-label": "This play" }, ...calls.map((c) => h("p", { class: "rail-calls" }, sideGlyph(c.mark, inks[c.team], SIDE_GLYPH.calls), c.text)));
    const key = JSON.stringify([r?.calls ?? null, r?.phase ?? null]);
    // R11: the This play lines and the play bar fade in together over dur.screen from the snap's
    // first frame, no rise (a rebuild during it resumes it). The calls, which come at the ball's snap
    // after the set, fade in once when they arrive after that.
    const fade = key !== this.railKey && calls.length > 0 && !this.reducedMotion();
    if (snapFade) resume(lines, "screen-fade", sinceSnap);
    else if (fade) lines.classList.add("fade-once");
    this.railKey = key;
    // R4: measured once, when this play's calls arrive at the snap.
    const callsKey = JSON.stringify(calls.map((c) => c.text));
    const arrived = calls.length > 0 && callsKey !== this.thisPlayKey;
    this.thisPlayKey = calls.length > 0 ? callsKey : "";
    lines.classList.toggle("at-100", this.thisPlayAt100 === true);
    lines.style.height = `${this.thisPlayH ?? PHONE.thisPlay}px`;
    const parts: HTMLElement[] = [this.phoneStrip(g, this.hudState(g), false), lines, h("div", { class: "board-gap", "aria-hidden": "true" })];
    // The keys work during an auto-advance too (Space skips, S cycles), so the bar shows then as well.
    if (this.animating || this.autoAdvancing) {
      const speed = h("button", { class: "bar-btn", type: "button", "aria-label": `Speed ${this.settings.speed}` }, `Speed ${this.settings.speed}`);
      speed.addEventListener("click", () => this.cycleSpeedSetting());
      const skip = h("button", { class: "bar-btn", type: "button" }, "Skip");
      skip.addEventListener("click", () => this.animator.skip());
      // R11: with the lines, in both phone modes; Skip and Speed take presses from the first frame.
      const playBar = h("div", { class: "play-bar" }, speed, skip);
      if (snapFade) resume(playBar, "screen-fade", sinceSnap);
      parts.push(playBar);
    }
    el.replaceChildren(...parts);
    fitStrip(parts[0] as HTMLElement);
    if (arrived) this.measureThisPlay(lines);
  }

  /**
   * R4: at the snap, the "This play" block takes the height its two calls need (each wraps, never
   * clips), at min(textScale, 1.25), or at 100% if that would leave the field under 40 yards. The
   * height then holds through the play, and the play's field starts at its bottom.
   */
  private measureThisPlay(lines: HTMLElement): void {
    const geo = this.stacked() ? this.phoneGeo : null;
    if (geo === null) {
      // Short: the field is its own column, so the block only takes its height at the capped scale.
      if (!this.short()) return;
      lines.style.height = "auto";
      lines.classList.remove("at-100");
      this.thisPlayAt100 = false;
      this.thisPlayH = Math.max(PHONE.thisPlay, Math.ceil(lines.getBoundingClientRect().height));
      lines.style.height = `${this.thisPlayH}px`;
      return;
    }
    lines.style.height = "auto";
    const fit = thisPlayFit(geo, this.settings.textSize / 100, (capped) => {
      lines.classList.toggle("at-100", !capped);
      return lines.getBoundingClientRect().height;
    });
    const h = Math.max(PHONE.thisPlay, Math.ceil(fit.height));
    lines.classList.toggle("at-100", fit.at100);
    lines.style.height = `${h}px`;
    this.thisPlayAt100 = fit.at100;
    if (!(h > 0) || h === this.thisPlayH) return;
    this.thisPlayH = h;
    this.phoneGeo = stackedGeometry(geo.width, geo.height, geo.insets, h);
    this.layoutNow = stackedLayout(this.phoneGeo, this.templates?.field ?? { markYards: 1.4, markMinPx: 14 });
    if (this.phoneTween === null && this.phoneScreen === "play") this.applyPhoneWin(this.phoneGeo.play);
    this.animator.redraw();
  }

  /** S, and the play bar's Speed button: 1x, 2x, skip. */
  private cycleSpeedSetting(): void {
    this.settings.speed = this.animator.cycleSpeed(this.settings.speed);
    this.settingsStored = saveSettings(this.settings);
    this.status = `Animation speed: ${this.settings.speed}`;
    this.renderStatus();
    this.renderTopBar();
    this.renderRail();
  }

  /** The Last play sheet's body (Decision 7): the full Last play card, the drive tracker, then the details groups. */
  private lastPlaySheetBody(): HTMLElement[] {
    const g = this.game;
    if (g === null) return [];
    const s = this.hudState(g);
    const onField = s !== null && (s.phase === "scrimmage" || s.phase === "kickoff" || s.phase === "try");
    const out: HTMLElement[] = [];
    // The quarter-end line score heads the sheet when it yielded its line on the calling screen (gap ruling 3).
    if (g.periodEnd != null && onField && this.phoneFit?.tracker !== true) out.push(h("div", { class: "phone-tracker phone-ls-line" }, this.phoneLineScore(g, performance.now(), true)));
    if (g.lastPlay !== null) out.push(h("section", { class: "ov-report", "aria-label": "Last play" }, this.lastPlayCard(g, false)));
    if (onField && s !== null) out.push(h("div", { class: "phone-tracker" }, this.driveTracker(g, s, performance.now(), this.reducedMotion())));
    return [...out, ...this.detailsBody()];
  }


  /** What timeline() reads besides the event: the data, the jerseys and ratings, and the field's scale now. */
  private timelineCtx(): TimelineCtx {
    const ui = this.ui as UiData;
    return { presetPackage: ui.presetPackage, endZoneYards: ui.rules.field.endZoneYards, numbers: this.numbers(), ratings: this.motionRatings(), pxPerYard: this.layoutNow.s, markPx: this.layoutNow.markPx, motion: this.motion as Motion };
  }

  /**
   * A resumed game's replay record (phone layout spec, Decision 12, PH22): the last play's timeline,
   * rebuilt from its committed event, since timeline() is pure, with what the save's replay hint
   * says the live drawing was given beyond the event (the run-off, a kick try's spot, the start, and
   * whether the request's showing of the ruled play drew it, and that showing's clock). An older
   * save has no hint: the play is rebuilt only when every way it could have been drawn gives the
   * same frames from the set on (the run-off logged since the play before, or none; the request's
   * showing, at either clock, when the play had a penalty or a close call); a kick try, whose spot
   * the event doesn't carry, gets none. No record:
   * the Replay row is off ("no replay for this play"). Any failure gives no record, never an error.
   */
  private rebuildRecord(g: GameView, ev: PlayEvent, events: readonly GameEvent[], hint?: SaveReplay): void {
    if (this.templates === null || this.ui === null || this.motion === null) return;
    try {
      const templates = this.templates;
      const ctx = this.timelineCtx();
      const human = ev.before.possession === g.human ? "offense" : "defense";
      const shown = (clock = ev.before.clock): PlayEvent => pendingEvent({ ...ev.before, clock }, { play: unruledPlay(ev.play), offenseCall: ev.offense, defenseCall: ev.defense });
      const plays = events.filter((e) => e.t === "play");
      let tl: Timeline;
      if (hint !== undefined && hint.plays === plays.length && plays[plays.length - 1] === ev) {
        tl = timeline({ event: hint.pending ? shown(hint.clock) : ev, runoffSeconds: hint.runoffSeconds, ...(hint.tryKickSpot === undefined ? {} : { tryKickSpot: hint.tryKickSpot }), human, ownStart: hint.ownStart }, templates, ctx);
      } else {
        if (ev.play.kind === "extraPoint" || (ev.play.kind === "noPlay" && ev.offense.call === "extraPoint")) return;
        let runoff = 0;
        for (let j = events.lastIndexOf(ev) - 1; j >= 0; j--) {
          const e = events[j] as GameEvent;
          if (e.t === "play") break;
          if (e.t === "runoff") runoff += e.seconds;
        }
        tl = timeline({ event: ev, runoffSeconds: runoff, human, ownStart: "lined" }, templates, ctx);
        const others: Timeline[] = [];
        if (runoff > 0) others.push(timeline({ event: ev, runoffSeconds: 0, human, ownStart: "lined" }, templates, ctx));
        // A request's showing drew from its own state: the clock before the run-off logged since.
        if (ev.penalty !== null || readDetail(ev.play).closeCall !== undefined) for (const c of new Set([ev.before.clock, ev.before.clock + runoff])) others.push(timeline({ event: shown(c), runoffSeconds: 0, human, ownStart: "lined" }, templates, ctx));
        if (others.some((o) => !sameFromSet(tl, o))) return;
      }
      const sit = situationText(ev.before, g.human);
      const at = sit.indexOf(" at ");
      this.animator.setRecord?.(tl, this.sceneFor(ev.before.possession, tl.los, tl.firstDown, at < 0 ? sit : sit.slice(0, at)));
    } catch {
      // An event the drawing can't take (an older save's): no record, as before the rebuild.
      return;
    }
  }

  // ------------------------------------------------------------ phone replay mode (phone layout spec, Decision 8, Layout, Replay mode)
  // Look only, as the desktop bar (PS9): it shows the record at a t and never touches the sim, the
  // worker, the save, the clock, the bug or onMoment, and never sets animating. The call sheet is
  // not reachable while it is up; Done and system back return to the calling screen.

  /** The record replay mode plays, when it has a span to play (total past the set); else null. */
  private replayTl(): Timeline | null {
    const rec = this.animator?.replayRecord?.() ?? null;
    return rec !== null && rec.tl.total > rec.tl.setAt ? rec.tl : null;
  }

  /**
   * Opens replay mode: from the Last play sheet's Replay row (the sheet leaves in one frame) or R on
   * the calling screen. The field's edges move to the replay window by the snap's motion (a cut under
   * reduced motion, and in short mode the field doesn't move); the replay plays from the set at the
   * speed setting, or, under reduced motion, the set shows as a still.
   */
  private openReplay(): void {
    const g = this.game;
    const rec = this.replayTl();
    if (!this.phone() || g === null || rec === null || this.replay != null || this.animating || this.autoAdvancing || g.menu === null || this.stack[0]?.id !== "game") return;
    while (this.stack.length > 1) {
      const closed = this.stack.pop() as Overlay;
      this.highlight = this.screenTrail.close(closed) ?? this.highlight;
    }
    this.clicks.cancel();
    this.releaseTile();
    const from = this.phoneWin === null ? null : { win: this.phoneWin, camera: this.animator.cameraY() };
    this.replay = { mode: this.layoutModeNow, note: null };
    this.animator.scrubPaints = true;
    // The chrome first: its panel's height sets the field's window, and the replay's camera is computed in it.
    this.renderPhoneRail();
    this.replaySwitchFrom = from;
    if (this.reducedMotion()) this.animator.scrubTo(rec.setAt);
    else this.animator.replay(rec.setAt, replaySpeed(this.settings.speed), () => this.syncReplayBar());
    this.render();
    this.syncReplayBar();
    this.replayChrome?.bar.button.focus({ preventScroll: true });
  }

  /**
   * Done (and system back): back to the calling screen, not the sheet, with the exact resting frame
   * and the board camera, by the snap's return motion. `cut`: no motion and no render of its own (the
   * layout mode changed, or an error screen takes over).
   */
  private closeReplay(cut = false): void {
    const r = this.replay;
    if (r == null) return;
    this.stopReplayRepeat();
    this.endReplayDrag();
    const from = this.phoneWin === null ? null : { win: this.phoneWin, camera: this.animator.cameraY() };
    this.replay = null;
    this.replayWin = null;
    const style = this.templates?.field ?? { markYards: 1.4, markMinPx: 14 };
    if (this.phoneGeo !== null) this.layoutNow = stackedLayout(this.phoneGeo, style);
    else if (this.shortGeo != null) this.layoutNow = shortLayout(this.shortGeo, style);
    this.animator.endScrub();
    // The resting frame's own camera for the view it returns to: the other phone mode after a turn,
    // or the same mode after a resize in replay (short mode's camera is the field column's).
    this.animator.relayout?.();
    if (cut) {
      this.phoneScreen = null;
      return;
    }
    this.replaySwitchFrom = from;
    this.render();
    // Focus: the Last play line, or the strip's Last play button when the line is hidden.
    const panel = this.root.panel;
    const line = panel.querySelector<HTMLElement>(".phone-last");
    const target = line !== null && line.dataset["form"] !== "hidden" ? line : panel.querySelector<HTMLElement>(".strip-last");
    target?.focus({ preventScroll: true });
  }

  /** Replay mode's strip line and scrub panel, built once (Layout, Replay mode). */
  private replayDom(): { readonly strip: HTMLElement; readonly gap: HTMLElement; readonly bar: ScrubBar } {
    if (this.replayChrome != null) return this.replayChrome;
    const done = h("button", { class: "strip-btn strip-done", type: "button" }, "Done");
    // Press-based, as every phone control here: the browser's click after the tap that opened replay
    // mode (the Last play sheet's Replay row) lands on whatever now sits under the finger.
    opensOnPress(done, () => this.closeReplay());
    const strip = h("section", { class: "phone-strip replay-strip", "aria-label": "Replay" }, h("span", { class: "replay-title" }, "Replay: last play"), h("span", { class: "strip-btns" }, done));
    const gap = h("div", { class: "board-gap", "aria-hidden": "true" });
    const bar = new ScrubBar(true);
    const b = bar.buttons as NonNullable<ScrubBar["buttons"]>;
    opensOnPress(b.play, () => this.replayToggle());
    const jump = (dir: 1 | -1) => (): void => this.replayMove((tl, t) => jumpT(tl, bar.markers, t, dir));
    opensOnPress(b.prevMarker, jump(-1));
    opensOnPress(b.nextMarker, jump(1));
    // The steps: one on the press, then, held, every 100 ms after 400 ms (designed). A keyboard's click (detail 0) steps once.
    for (const [btn, dir] of [[b.stepBack, -1], [b.stepForward, 1]] as const) {
      const step = (): void => this.replayMove((tl, t) => stepT(tl, t, dir * SCRUB.stepMs));
      btn.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        this.stopReplayRepeat();
        step();
        const again = (ms: number): void => {
          this.replayRepeat = window.setTimeout(() => {
            step();
            again(REPLAY_MODE.repeatMs);
          }, ms);
        };
        again(REPLAY_MODE.repeatDelayMs);
      });
      for (const type of ["pointerup", "pointercancel", "pointerleave", "lostpointercapture"]) btn.addEventListener(type, () => this.stopReplayRepeat());
      btn.addEventListener("click", (e) => {
        if (e.detail === 0) step();
      });
    }
    const tr = bar.track;
    tr.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || this.replay == null) return;
      e.preventDefault();
      this.endReplayDrag();
      const t = bar.tAt(e.clientX);
      if (t === null) return;
      tr.setPointerCapture?.(e.pointerId);
      this.replayDrag = { id: e.pointerId, next: null, raf: 0 };
      bar.el.classList.add("dragging");
      // A press during a replay pauses it at the pressed t.
      this.replayAt(t);
    });
    tr.addEventListener("pointermove", (e) => {
      const d = this.replayDrag;
      if (d === null || d.id !== e.pointerId) return;
      d.next = bar.tAt(e.clientX);
      if (d.raf !== 0) return;
      d.raf = requestAnimationFrame(() => {
        d.raf = 0;
        const t = d.next;
        d.next = null;
        if (this.replayDrag === d && t !== null) this.replayAt(t);
      });
    });
    tr.addEventListener("pointerup", (e) => {
      const d = this.replayDrag;
      if (d === null || d.id !== e.pointerId) return;
      const t = bar.tAt(e.clientX);
      const rec = this.replayTl();
      this.endReplayDrag();
      // Phone only: a release within 8 px of a tick settles on its marker (a fingertip can't hit 2 px).
      if (t !== null && rec !== null) this.replayAt(settleT(rec, bar.markers, t, bar.trackWidth()));
    });
    tr.addEventListener("pointercancel", (e) => {
      if (this.replayDrag?.id === e.pointerId) this.endReplayDrag();
    });
    tr.addEventListener("lostpointercapture", (e) => {
      if (this.replayDrag?.id === e.pointerId) this.endReplayDrag();
    });
    this.replayChrome = { strip, gap, bar };
    return this.replayChrome;
  }

  /**
   * Replay mode's chrome in the rail's element, under the bug: the strip line ("Replay: last play",
   * Done), the field's gap, the scrub panel at the bottom. Its height sets the field's window
   * (stacked): from the strip's bottom to the panel's top, the play screen's form.
   */
  private renderReplayChrome(el: HTMLElement, geo: { readonly left: number; readonly width: number; readonly bandBottom: number; readonly stripBottom: number; readonly height: number }): void {
    const c = this.replayDom();
    el.hidden = false;
    el.style.left = `${geo.left}px`;
    el.style.top = `${geo.bandBottom}px`;
    el.style.width = `${geo.width}px`;
    el.style.height = `${Math.max(0, geo.height - geo.bandBottom)}px`;
    this.railKey = "";
    if (c.strip.parentElement !== el || c.bar.el.parentElement !== el) el.replaceChildren(c.strip, c.gap, c.bar.el);
    fitStrip(c.strip);
    this.syncReplayBar();
    const sg = this.phoneGeo;
    const canvas = this.phoneCanvas();
    if (!this.stacked() || sg === null || canvas === null) return;
    const measured = c.bar.el.getBoundingClientRect().height;
    const panelH = measured > 0 ? measured : replayPanelEstimate(this.settings.textSize / 100, sg.insets.bottom);
    const win = { top: sg.stripBottom, bottom: Math.max(sg.stripBottom, sg.height - panelH) };
    this.replayWin = win;
    const was = this.layoutNow;
    const base = stackedLayout(sg, this.templates?.field ?? { markYards: 1.4, markMinPx: 14 });
    const view = { top: win.top - canvas.top, height: win.bottom - win.top };
    this.layoutNow = { ...base, view, visibleYards: sg.s > 0 ? view.height / sg.s : 0 };
    // A new window under a scrub (a turn, the browser's bars): the playhead's camera for it, same t.
    if (viewChanged(was, this.layoutNow) && (this.animator.scrubState?.() ?? null) !== null) this.animator.relayout?.();
    if (this.phoneScreen === "replay" && this.phoneTween === null && (this.phoneWin === null || this.phoneWin.top !== win.top || this.phoneWin.bottom !== win.bottom)) {
      this.applyPhoneWin(win);
      this.animator.redraw();
    }
  }

  /** Replay mode's panel shows what the animator holds: the playhead, the glyph, the readout (or the replay-off reason). */
  private syncReplayBar(): void {
    const r = this.replay;
    const c = this.replayChrome;
    const rec = this.replayTl();
    if (r == null || c == null || rec === null) return;
    const reduced = this.reducedMotion();
    const off = this.inputMode === "touch" ? REPLAY_OFF_TOUCH : REPLAY_OFF;
    c.bar.setRecord(rec, reduced ? [off] : []);
    const st = this.animator.scrubState();
    c.bar.update({ mode: st !== null ? "scrubbed" : this.animator.shown()?.tl === rec ? "rest" : "away", t: st?.t ?? rec.total, replaying: st?.replaying ?? false, reduced, note: reduced ? r.note : null });
  }

  /** The record's frame at t, still (a replay running pauses there); the readout's note clears. */
  private replayAt(t: number): void {
    if (this.replay == null) return;
    this.replay.note = null;
    this.animator.scrubTo(t);
    this.syncReplayBar();
  }

  /** A step or a jump from the playhead. */
  private replayMove(to: (tl: Timeline, t: number) => number): void {
    const rec = this.replayTl();
    if (rec === null || this.replay == null) return;
    this.replayAt(to(rec, this.animator.scrubState()?.t ?? rec.total));
  }

  /** R and the play button: replay from the playhead (the set from the end), or pause; under reduced motion, the reason in the readout (PS17). */
  private replayToggle(): void {
    const rec = this.replayTl();
    const r = this.replay;
    if (rec === null || r == null) return;
    if (this.reducedMotion()) {
      r.note = this.inputMode === "touch" ? REPLAY_OFF_TOUCH : REPLAY_OFF;
      this.syncReplayBar();
      return;
    }
    if (this.animator.scrubState()?.replaying === true) {
      this.animator.pauseReplay();
      this.syncReplayBar();
      return;
    }
    r.note = null;
    this.animator.replay(replayFrom(rec, this.animator.scrubState()?.t ?? rec.total), replaySpeed(this.settings.speed), () => this.syncReplayBar());
  }

  /** Replay mode's keys (Touch for every key; PS11, PS12): R , . < >, the focused track's, and Esc or Backspace for Done. Nothing reaches the call sheet. */
  private replayKey(e: KeyboardEvent): void {
    const k = e.key;
    const bar = this.replayChrome?.bar ?? null;
    const focused = bar !== null && document.activeElement === bar.track;
    const step = (ms: number): void => this.replayMove((tl, t) => stepT(tl, t, ms));
    if (k === "Tab") return;
    // Space and Enter on a focused button are its own click (Done, a step, a jump, play).
    if ((k === " " || k === "Enter") && !focused && document.activeElement instanceof HTMLElement && document.activeElement.tagName === "BUTTON" && bar !== null && (bar.el.contains(document.activeElement) || this.replayChrome?.strip.contains(document.activeElement) === true)) return;
    e.preventDefault();
    if (k === "Escape" || k === "Backspace") {
      // Esc during a drag ends the drag only.
      if (this.replayDrag !== null) this.endReplayDrag();
      else this.closeReplay();
    } else if (k === "," || k === ".") step(k === "," ? -SCRUB.stepMs : SCRUB.stepMs);
    else if (k === "<" || k === ">") this.replayMove((tl, t) => jumpT(tl, bar?.markers ?? [], t, k === ">" ? 1 : -1));
    else if (k === "r" || k === "R") {
      if (!e.repeat) this.replayToggle();
    } else if (!focused) return;
    else if (k === "ArrowLeft" || k === "ArrowDown") step(-SCRUB.stepMs);
    else if (k === "ArrowRight" || k === "ArrowUp") step(SCRUB.stepMs);
    else if (k === "PageDown" || k === "PageUp") step(k === "PageDown" ? -SCRUB.pageMs : SCRUB.pageMs);
    else if (k === "Home" || k === "End") this.replayMove((tl) => (k === "Home" ? tl.setAt : tl.total));
    else if ((k === " " || k === "Enter") && !e.repeat) this.replayToggle();
  }

  private endReplayDrag(): void {
    const d = this.replayDrag;
    if (d == null) return;
    this.replayDrag = null;
    cancelAnimationFrame(d.raf);
    const bar = this.replayChrome?.bar;
    bar?.el.classList.remove("dragging");
    if (bar?.track.hasPointerCapture?.(d.id) === true) bar.track.releasePointerCapture(d.id);
  }

  private stopReplayRepeat(): void {
    if (this.replayRepeat === undefined) return;
    window.clearTimeout(this.replayRepeat);
    this.replayRepeat = undefined;
  }

  // ------------------------------------------------------------ the player card over a mark

  private onFieldHover(e: MouseEvent): void {
    // A tap's compatibility mousemove is not a hover (Decision 6).
    if (!hoverAllowed(this.inputMode, this.lastPointer)) return;
    const rect = this.root.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const r = this.layoutNow.markPx / 2 + 4;
    const hit = this.animator.marks().find((m) => Math.hypot(m.x - x, m.y - y) <= r);
    if (hit === undefined) {
      if (this.markCard !== null) this.closeMarkCard();
      return;
    }
    if (hit.id !== this.markCard) this.openMarkCard(hit.id);
  }

  private openMarkCard(id: string): void {
    if (this.markCard === null) this.cardTrail.open("markCard", document.activeElement);
    this.markCard = id;
    this.animator.pause();
    this.requestRanks(id);
    if (this.game !== null && this.box === null) this.requestBox();
    this.render();
    this.animator.redraw();
    this.root.markCard.querySelector<HTMLElement>(".mark-card")?.focus({ preventScroll: true });
  }

  private closeMarkCard(): void {
    if (this.markCard === null) return;
    this.markCard = null;
    this.animator.resume();
    this.render();
    this.animator.redraw();
    const back = this.cardTrail.close("markCard");
    if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    else if (this.root.panel.hidden) this.root.main.focus({ preventScroll: true });
  }

  /** M cycles the player cards over the marks on the field, offense and defense alike. */
  private cycleMarkCard(): void {
    // U1: when the board shows, M cycles the marks on the board; else the field's.
    const marks = this.phone() ? this.phoneMarks().map((m) => m.id) : (this.boardMarks() ?? this.animator.marks().map((m) => m.id));
    if (marks.length === 0) return;
    const i = marks.indexOf(this.markCard ?? "");
    this.openMarkCard(marks[(i + 1) % marks.length] as string);
    this.markCardHovered = false;
  }

  /** The card: name, number, position; every rating with its league rank; this play's credited roles; game totals. */
  private markCardContent(): HTMLElement[] {
    const id = this.markCard;
    if (id === null) return [];
    const found = this.playerById(id);
    if (found === null) return [];
    const { p, team } = found;
    const ranks = this.ranks.get(id);
    const plural = POSITION_PLURAL[p.position] ?? `${p.position}s`;
    // The header band in the team's fill, its text in the slot's outline color (DESIGN.md card.panel).
    const ink = this.teamInkOf(team);
    // One row per rating: name, value, league rank. "of N TEs" goes once in the header, not on every row.
    let of: number | undefined;
    const ratings = [...Object.entries(p.ratings), ...Object.entries(p.skills)].map(([k, v]) => {
      const r = ranks?.[k];
      if (r !== undefined) of = r.of;
      return h("tr", {}, h("th", { scope: "row" }, RATING_NAME[k] ?? k), h("td", { class: "val" }, String(v)), h("td", { class: "rank" }, r === undefined ? "" : ordinalRank(r.rank)));
    });
    const ratingHead = h("tr", {}, h("th", { scope: "col" }, ""), h("th", { scope: "col", class: "val" }, ""), h("th", { scope: "col", class: "rank" }, of === undefined ? "" : `Rank of ${of} ${plural}`));
    const play = playLines(id, this.game?.lastPlay ?? null);
    const line = this.box?.players.find((l) => l.id === id);
    return [
      h(
        "section",
        { class: "mark-card", role: "dialog", tabindex: "-1", "aria-label": `${p.name}, #${p.number}, ${p.position}`, "aria-live": "polite" },
        teamHead(ink, h("span", { class: "name" }, p.name), h("span", { class: "mono num" }, `#${p.number}`), h("span", { class: "pos" }, p.position), h("span", { class: "team-word" }, team.nickname)),
        h("h3", {}, "Ratings"),
        h("table", { class: "ratings" }, h("thead", {}, ratingHead), h("tbody", {}, h("tr", { class: "overall" }, h("th", { scope: "row" }, "Overall"), h("td", { class: "val" }, this.templates === null ? "" : String(overallRating(p, this.templates.overallWeights))), h("td", { class: "rank" }, "")), ...ratings)),
        h("h3", {}, "This play"),
        play.length === 0 ? h("p", { class: "soft" }, NO_PLAY_STAT) : h("ul", {}, ...play.map((x) => h("li", {}, x))),
        h("h3", {}, "This game"),
        h("p", {}, line === undefined ? "No stats yet" : statLine(line)),
        // Stacked: the footer's buttons are the card's controls (Decision 10).
        this.phone() ? this.cardFooter() : h("p", { class: "hint" }, "M: next player. Esc or Enter: close."),
      ),
    ];
  }

  /** The stacked player card's footer (Decision 10): Previous, Next and Back, under the thumb. */
  private cardFooter(): HTMLElement {
    const btn = (label: string, run: () => void): HTMLElement => {
      const b = h("button", { class: "bar-btn", type: "button" }, label);
      b.addEventListener("click", run);
      return b;
    };
    return h("div", { class: "card-foot" }, btn("Previous", () => this.stepMarkCard(-1)), btn("Next", () => this.stepMarkCard(1)), btn("Back", () => this.closeMarkCard()));
  }

  // ------------------------------------------------------------ rendering

  private screenModel(): ScreenModel | null {
    const top = this.top();
    if (top === undefined) return null;
    switch (top.id) {
      case "title":
        return titleScreen({ hasSave: this.hasSave, storage: this.storage, checking: this.checking, ...this.continueNote() });
      case "pregame":
        return pregameScreen();
      case "roster":
        return rosterScreen({ team: this.teamOf(top.team)?.name ?? "", unit: top.unit, empty: this.rosterIds(top.team, top.unit).length === 0 });
      case "card":
        return cardScreen({ hasPrev: top.index > 0, hasNext: top.index < top.ids.length - 1 });
      case "ratingDetail":
        return ratingDetailScreen();
      case "pause":
        return pauseScreen({ hasPlay: this.game?.lastPlay !== null && this.game !== null, speed: this.settings.speed, ...(this.game === null ? {} : { seed: this.game.matchup.seed, leagueSeed: this.game.matchup.leagueSeed }) });
      case "settings":
        return settingsScreen({ ...this.settings, systemReduced: this.reducedQuery.matches });
      case "controls":
        return controlsScreen();
      case "details":
        // Stacked: D's sheet and the Last play card are one sheet (Decision 7).
        return this.phone() ? lastPlaySheetScreen({ hasPlay: this.game?.lastPlay != null, hasReplay: this.replayTl() !== null }) : detailsScreen();
      case "box":
        return boxScreen(top.tab);
      case "notice":
        return noticeScreen("notice", top.title);
      case "halftime":
        return halftimeScreen();
      case "end":
        return endScreen();
      case "saveError":
        return saveErrorScreen(top.reason);
      case "simError":
        return simErrorScreen();
      case "game":
        return null;
    }
  }

  /** Continue's mini bug (booth spec Decision 10) from the save peek; nothing without one. */
  private continueNote(): { continueNote?: string; swatches?: { readonly away: string; readonly home: string } } {
    const p = this.peek;
    if (!this.hasSave || p === undefined || p === null) return {};
    return { continueNote: continueNote(p, PEEK_TEAMS_ONLY), swatches: matchupSwatches(p.away.index, p.home.index) };
  }

  private teamOf(t: Team): TeamSummary | undefined {
    return (this.game?.matchup ?? this.matchup ?? undefined)?.[t];
  }

  /** Shows the regions of the current mode and hides the others, together (main menu spec decision 1). */
  private applyMode(): void {
    const mode = uiMode(this.game);
    const hidden = regionsHidden(mode);
    this.root.menu.hidden = hidden.mainMenu;
    this.root.topBar.hidden = hidden.topBar;
    this.root.main.hidden = hidden.layout;
    // Decision 11: no pull to refresh or bounce in a game (styles.css html.in-game).
    document.documentElement.classList.toggle("in-game", mode === "game");
    this.systemBack?.sync(mode === "game");
  }

  /** Where the current screen's rows are: #main-menu in menu mode, the game panel in game mode. */
  private container(): HTMLElement {
    return uiMode(this.game) === "menu" ? this.root.menu : this.root.panel;
  }

  private render(): void {
    // The in-game reduced-motion setting turns UI transitions off like the system setting does.
    document.documentElement.classList.toggle("reduce-motion", this.reducedMotion());
    // A respot's camera pan cuts under reduced motion (R16), the setting as it is now.
    if (this.animator !== undefined) this.animator.reduceCamera = this.reducedMotion();
    this.applyMode();
    if (uiMode(this.game) === "menu") {
      // The play screen is left for the menu: the next phone play's chrome fades in again (R11).
      this.phoneRailAt = null;
      return this.renderMenu();
    }
    this.renderTopBar();
    const p = this.root.panel;
    this.captureHighlight();
    // S1: the game log keeps its focus and scroll through a rebuild (the box score's reply re-renders).
    const oldLog = p.querySelector<HTMLElement>(".game-log");
    const logFocused = oldLog !== null && document.activeElement === oldLog;
    const logScroll = oldLog?.scrollTop ?? 0;
    // The scrub bar keeps focus through a rebuild (PS12): it leaves the page with the old panel for a moment.
    const scrubFocus = this.scrubFocus();
    p.replaceChildren(...this.panelContent());
    const newLog = p.querySelector<HTMLElement>(".game-log");
    if (newLog !== null && newLog === oldLog) newLog.scrollTop = logScroll;
    this.sheetMotion(p);
    this.root.markCard.replaceChildren(...this.markCardContent());
    this.placeOverlays();
    this.fitPhoneTables(p);
    this.fitSplitRows();
    this.fitSheetRows(p);
    // The board first: the calling previews line up at its scale when it shows (U1).
    this.fitBoard();
    if (scrubFocus !== null && scrubFocus.isConnected && document.activeElement !== scrubFocus) scrubFocus.focus({ preventScroll: true });
    if (this.fitCallCard()) return;
    // Stacked: the fit steps, then the one field's window for this screen (the snap and the return).
    this.fitPhone();
    this.placePhoneField();
    this.updatePreview();
    // fitBoard drew the bar before updatePreview set the frame (Esc back from state 2 restores the whistle frame here).
    this.syncScrub();
    this.placeCallingCard();
    this.fitTracker();
    this.placeHighlights();
    this.revealHighlight();
    this.renderRail();
    this.renderStatus();
    // Keep keyboard focus on the highlighted row or card, so screen readers follow the menu; the
    // player card keeps focus while it is open.
    const btn = p.querySelector<HTMLButtonElement>(`button[data-i="${this.highlight}"]`);
    if (btn !== null && !p.hidden && this.markCard === null && document.activeElement !== btn && !this.focusLog && !logFocused && this.scrubFocus() === null) btn.focus({ preventScroll: true });
    // Q2: on opening the game log, focus goes to the list (it scrolls with the arrows, Page Up and Down, Home and End).
    const log = p.querySelector<HTMLElement>(".game-log");
    if (log !== null && (this.focusLog || logFocused)) log.focus({ preventScroll: true });
    this.focusLog = false;
  }

  /**
   * A phone sheet's pinned rows (Decision 10) follow the content instead when they would take more
   * than half the sheet (large text, the box score's tabs): "rows at the bottom" when the content is
   * short, "otherwise they follow the content and the screen scrolls" (Every screen), so no content
   * sits unreachable behind them. Short's split form has its own rule (fitSplitRows). Chunk 5's
   * sheets (box score and log, halftime, final, settings, controls) and Pause (R20 e: measured at
   * 320x480, its seed line sits under its pinned rows at 100% and 200% text); the others keep Decision 10.
   * The choice is made when the sheet opens and again on a resize or a text size change, never on a
   * box score tab change (R20 e), so the rows don't jump between tabs.
   */
  /** fitSheetRows' choice for the open sheet (the overlay itself, the window and text size it was made at). */
  private sheetRowsChoice: { readonly top: Overlay; readonly key: string; readonly follow: boolean } | null = null;

  private fitSheetRows(p: HTMLElement): void {
    const top = this.top();
    const id = top?.id;
    const mine = id === "box" || id === "halftime" || id === "end" || id === "settings" || id === "controls" || id === "pause";
    const rows = mine && this.phone() && !this.shortSplit() && p.classList.contains("phone-sheet") ? p.querySelector<HTMLElement>(":scope > section > .rows") : null;
    if (rows === null || top === undefined) return;
    const key = `${window.innerWidth}x${window.innerHeight}@${this.settings.textSize}`;
    const kept = this.sheetRowsChoice;
    if (kept != null && kept.top === top && kept.key === key) {
      rows.classList.toggle("follow", kept.follow);
      return;
    }
    rows.classList.remove("follow");
    const follow = rows.offsetHeight > p.clientHeight / 2;
    rows.classList.toggle("follow", follow);
    this.sheetRowsChoice = { top, key, follow };
  }

  /** A team's nickname in a table header: on a phone with its code too, for fitPhoneTables. */
  private teamWord(t: { readonly nickname: string; readonly code?: string }): (HTMLElement | string)[] {
    return this.phone() && t.code !== undefined ? nameCode(t.nickname, t.code) : [t.nickname];
  }

  /**
   * The phone's face-off bands and tables (phone layout spec, Every screen; chunk 5), measured on the
   * live DOM after placement: each band at its phone height (pregame 140, halftime and final 160)
   * with its nicknames fitted (faceoff.ts fitFaceoffBand); then every table that carries codes shows
   * them where a nickname doesn't fit; then the dense tables (Dense tables on a phone). Desktop: none.
   */
  private fitPhoneTables(root: HTMLElement): void {
    if (!this.phone()) return;
    // The band's words cap at 125% text (styles.css --fo-ts).
    const ts = Math.min(this.settings.textSize / 100, PHONE.labelTextCap);
    for (const band of root.querySelectorAll<HTMLElement>(".faceoff")) if (!band.classList.contains("intro-band")) fitFaceoffBand(band, band.classList.contains("scored") ? PHONE_FACEOFF.hero : PHONE_FACEOFF.pregame, ts);
    for (const table of root.querySelectorAll<HTMLElement>("table")) {
      if (table.querySelector(".nick") !== null) {
        table.classList.remove("codes");
        if (tableOver(table)) table.classList.add("codes");
      }
      if (table.classList.contains("box")) fitDenseTable(table, this.settings.textSize >= 200);
      // Controls' two-column tables: when wider than the column, each row becomes two lines, the key or
      // action, then what it does (the dense-table rule's two-line form; no sideways scroll).
      if (table.classList.contains("keys")) {
        table.classList.remove("lines");
        if (tableOver(table)) table.classList.add("lines");
      }
    }
  }

  /**
   * Short's Last play sheet (Chunk 3 rulings, R9; Open question 9): when its four rows don't fit the
   * pinned rows column, they drop to 44 px with 4 px gaps (short mode's tile step, still the target
   * minimum). If even that runs past the column's top, the column scrolls, held at its bottom, so Back
   * is never scrolled out of reach and the rows above it are a scroll away.
   */
  private fitSplitRows(): void {
    const col = this.shortSplit() ? this.root.panel.querySelector<HTMLElement>(".split-rows") : null;
    if (col === null) return;
    const rows = col.querySelector<HTMLElement>(".rows");
    col.classList.remove("rows-44", "rows-over");
    if (rows === null) return;
    const pad = parseFloat(getComputedStyle(col).paddingTop) || 0;
    const over = (): boolean => rows.getBoundingClientRect().top < col.getBoundingClientRect().top + pad - 0.5;
    if (!over()) return;
    col.classList.add("rows-44");
    if (!over()) return;
    col.classList.add("rows-over");
    col.scrollTop = col.scrollHeight;
  }

  /** Sheets (pause, details, box score) rise 12 px and fade in over dur.slow when they open; hide in one frame. */
  private sheetMotion(p: HTMLElement): void {
    const top = this.top();
    const was = this.sheetShown;
    this.sheetShown = top;
    if (top === was || this.reducedMotion()) return;
    if (top?.id === "pause" || top?.id === "details" || top?.id === "box") restartAnimation(p, "sheet-in");
  }

  /** Menu mode (no game): the screen fills #main-menu; no top bar, no field, no frame loop. */
  private renderMenu(): void {
    const top = this.top();
    if (top?.id === "title" && this.autoHighlight) this.highlight = openingHighlight(this.screenModel() as ScreenModel);
    const menu = this.root.menu;
    this.captureHighlight();
    const frame = this.menuFrame();
    menu.replaceChildren(frame);
    this.fitMenuField(frame);
    this.fitPhoneTables(frame);
    this.menuMotion(frame, top);
    this.placeHighlights();
    this.revealHighlight();
    this.root.markCard.replaceChildren();
    this.renderStatus();
    this.drawMenuArt();
    const btn = menu.querySelector<HTMLButtonElement>(`button[data-i="${this.highlight}"]`);
    if (btn !== null && document.activeElement !== btn) btn.focus({ preventScroll: true });
  }

  /**
   * Menu-mode motion (DESIGN.md Main menu, menu.enter; Screen transitions, menu mode). The main
   * menu's entrance runs on its first show after load only; a new screen enters from 24 px right,
   * Back from 24 px left. Rebuilds of the same screen start nothing. Reduced motion: none of it.
   */
  private menuMotion(frame: HTMLElement, top: Overlay | undefined): void {
    const now = performance.now();
    const still = this.reducedMotion();
    const depth = this.stack.length;
    const last = this.menuShown;
    this.menuShown = { top, depth };
    if (this.splashScreen() && this.loading === null && top?.id === "title") {
      if (this.heroEnter === undefined) this.heroEnter = still ? null : now;
      const at = this.heroEnter;
      if (at !== null && now - at < MENU_ENTER.wordmarkMs + MENU_ENTER.rowsAt) {
        resume(frame, "enter", now - at);
        const rows = frame.querySelector<HTMLElement>(".rows");
        // The rows enter as in Rows, Menu change, starting at 240 ms.
        if (rows !== null) resume(rows, "enter", now - at - MENU_ENTER.rowsAt);
        return;
      }
      this.heroEnter = null;
    }
    if (still || last === null || last.top === top) return;
    restartAnimation(frame, depth < last.depth ? "push-back" : "push-in");
  }

  /** The splash from first paint until a screen other than the main menu is up (no bare frame while loading). */
  private splashScreen(): boolean {
    return this.fatal === null && (this.loading !== null || this.stack.length === 0 || this.top()?.id === "title");
  }

  /** The main menu's layout (booth spec Decisions 2 and 4) for this window and text size, at the band's last measured height. */
  private menuLayoutNow(): ReturnType<typeof menuLayout> {
    return menuLayout({ windowWidth: window.innerWidth, windowHeight: window.innerHeight, textSize: this.settings.textSize, canvas2d: this.canvas2d, bandHeight: this.bandHeight ?? 0 });
  }

  /**
   * The main menu's layout on a phone (phone layout spec, Every screen, Main menu). Upright: brand,
   * the field in game framing, then the rows at the bottom; the wordmark at 44 px (styles.css), and
   * the field sized by fitMenuField. Sideways: brand left, the rows right in the side column's width
   * (one column, brand then rows, at 150% text and up, as on desktop), the turned field by its width
   * rule as built. The wordmark is the phone's 44 px one in both (styles.css), whatever menuLayout's
   * hero rule says. Null on desktop.
   */
  private phoneMenuLayout(): { readonly mode: "stacked" | "short"; readonly band: "one" | "two"; readonly side: number } | null {
    if (this.stacked()) return { mode: "stacked", band: "one", side: 0 };
    const geo = this.short() ? this.shortGeo : null;
    if (geo == null) return null;
    const side = shortSideWidth(geo.width - geo.insets.left - geo.insets.right);
    return { mode: "short", band: this.settings.textSize >= MENU_LAYOUT.maxText ? "one" : "two", side };
  }

  private menuFrame(): HTMLElement {
    if (this.splashScreen()) {
      // One rule (menuLayout) sets the band's columns, the wordmark's size and whether the field shows.
      const lay = this.menuLayoutNow();
      const ph = this.phoneMenuLayout();
      const band = ph?.band ?? lay.band;
      const frame = h(
        "div",
        { class: `menu-frame splash${band === "one" ? " band-one" : ""}${lay.fieldWidth === null && ph?.mode !== "stacked" ? " no-art" : ""}` },
        h(
          "div",
          { class: "menu-band" },
          h("div", { class: "menu-brand" }, ...this.splashBrand(lay.hero)),
          h("div", { class: "menu-rows-col" }, ...this.splashRows()),
        ),
        // The field box, 32 px under the band; fitMenuField drops it when the field can't fit.
        this.canvas2d && this.settings.textSize < MENU_LAYOUT.maxText ? h("div", { class: "menu-art-col" }, this.menuArt) : null,
      );
      if (ph?.mode === "short") frame.style.setProperty("--menu-side", `${ph.side}px`);
      return frame;
    }
    const top = this.top();
    if (this.fatal !== null || top === undefined) {
      const f = this.fatal;
      return h("div", { class: "menu-frame narrow" }, h("h1", { class: "menu-title" }, f?.title ?? "Clipboard Football"), ...(f?.lines ?? []).map((l) => h("p", { class: "soft" }, l)));
    }
    const model = this.screenModel() as ScreenModel;
    return h(
      "div",
      { class: `menu-frame${NARROW_MENU_SCREENS.has(top.id) ? " narrow" : ""}` },
      // Pregame: the face-off is the title; the screen title shrinks to a type.label line.
      top.id === "pregame" ? h("h1", { class: "pregame-label" }, model.title) : h("h1", { class: "menu-title" }, model.title),
      // Pregame's sheet is marked so the sideways form can put the tape and the rows side by side (styles.css).
      h("section", { class: top.id === "pregame" ? "sheet pregame-sheet" : "sheet" }, ...(model.lines ?? []).map((l) => h("p", { class: "soft mono seeds" }, l)), ...this.screenBody(top), this.screenRows(top, model), ...this.afterRows(top), h("p", { class: "status", role: "status" })),
      this.footer(false),
    );
  }

  /** The main menu's brand column: the wordmark (type.hero or, `small`, type.wordmark), the accent bar, the tagline, the storage line when there is one. */
  private splashBrand(hero: boolean): HTMLElement[] {
    // One storage line at most, once the rows show: blocked storage, else a failed last write (Continue resumes an older save).
    const storageLine = this.loading !== null || this.stack.length === 0 ? null : !this.storage ? STORAGE_BLOCKED : this.saveFailed ? SAVE_FAILED : null;
    return [
      // menu.wordmark: "CLIPBOARD" over "FOOTBALL" in type.hero, else type.wordmark; the class comes from menuLayout's hero.
      h("h1", { class: hero ? "wordmark" : "wordmark small" }, h("span", { class: "wm-line" }, "Clipboard"), " ", h("span", { class: "wm-line" }, "Football")),
      h("div", { class: "menu-rule", "aria-hidden": "true" }),
      h("p", { class: "tagline" }, "Call the plays. The X's and O's run them."),
      storageLine === null ? null : h("p", { class: "soft storage-line" }, storageLine),
    ].filter((x): x is HTMLElement => x !== null);
  }

  /** The main menu's rows column: the loading meter, or the rows, the status line and the footer keys. */
  private splashRows(): HTMLElement[] {
    // Before the worker's first progress message: the first paint's "Loading...", unchanged.
    if (this.loading === null ? this.stack.length === 0 : this.loading.file === "" && this.loading.done === 0) return [h("p", { class: "menu-lead" }, "Loading...")];
    if (this.loading !== null) {
      const pct = Math.round((this.loading.done / Math.max(1, this.loading.total)) * 100);
      const meter = h("div", { class: "progress", role: "progressbar", "aria-label": "Loading league data", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct) });
      const fill = h("div", { class: "progress-fill" });
      fill.style.width = `${pct}%`;
      meter.append(fill);
      return [h("p", { class: "menu-lead" }, "Loading league data"), h("div", { class: "progress-row" }, meter, h("span", { class: "soft mono" }, `${pct}%`)), h("p", { class: "soft mono" }, `${this.loading.done} of ${this.loading.total} files`)];
    }
    const model = this.screenModel() as ScreenModel;
    const rows = this.rowsGroup("Main menu", model.rows);
    // On a phone the notes sit under the labels, so Continue's mini bug wraps under its row's label.
    if (this.phone()) rows.classList.add("notes-under");
    // With a save, Continue keeps room for its two-line note from the start, so the band's height
    // and the field's width don't change when the note lands (booth spec Decisions 12 and 15).
    if (this.hasSave && this.storage && !this.checking) rows.querySelector<HTMLElement>('button[data-key="2"]')?.classList.add("bug-slot");
    return [rows, h("p", { class: "status", role: "status" }), this.footer(false)];
  }

  /**
   * Fits the main menu's field to the window (booth spec Decision 4): the band is measured once it is
   * in the page, and menuLayout, the same rule menuFrame used, gives the field's width from what the
   * window leaves under it. Runs on every menu build, so a resize, a text-size change or the fonts
   * arriving (document.fonts.ready, which changes the band's height) refits it.
   */
  private fitMenuField(frame: HTMLElement): void {
    this.menuFieldWidth = null;
    this.menuFieldHeight = null;
    const band = frame.querySelector<HTMLElement>(".menu-band");
    if (!this.splashScreen() || band === null) return;
    if (this.phone()) fitWordmark(frame);
    if (this.stacked()) return this.fitPhoneMenu(frame);
    this.bandHeight = Math.ceil(band.getBoundingClientRect().height);
    const lay = this.menuLayoutNow();
    frame.classList.toggle("no-art", lay.fieldWidth === null);
    if (lay.fieldWidth === null) frame.querySelector<HTMLElement>(".menu-art-col")?.remove();
    else this.menuFieldWidth = lay.fieldWidth;
  }

  /**
   * The upright phone's main menu (phone layout spec, Every screen, Main menu; DESIGN.md Main menu,
   * stacked): the field takes the room between the brand and the rows (styles.css: flex), full bleed, and
   * shows only when that is at least 30 yards at the stacked scale, under 150% text, with Canvas 2D.
   * Without it the rows still sit at the bottom.
   */
  private fitPhoneMenu(frame: HTMLElement): void {
    const col = frame.querySelector<HTMLElement>(".menu-art-col");
    const geo = this.phoneGeo;
    if (col === null || geo === null) {
      frame.classList.add("no-art");
      return;
    }
    const f = phoneMenuField({ width: geo.width, room: col.clientHeight, insetLeft: geo.insets.left, insetRight: geo.insets.right, textSize: this.settings.textSize, canvas2d: this.canvas2d });
    frame.classList.toggle("no-art", !f.show);
    if (!f.show) {
      col.remove();
      return;
    }
    this.menuFieldWidth = geo.width;
    this.menuFieldHeight = col.clientHeight;
  }

  /**
   * The main menu's field (booth spec Decisions 6, 7, 12 and 15): painted neutral from the first
   * render; once the league data is in and the save check settles, the loop starts with the saved
   * game's teams or neutral. Teams that arrive later reach a running loop at its next boundary.
   * Restarts when the field's width, the motion setting or the device pixel ratio changes, or when
   * the loop stopped because the canvas left the page.
   */
  private drawMenuArt(): void {
    const c = this.menuArt;
    const width = this.menuFieldWidth;
    if (!c.isConnected || width === null || width <= 0) return;
    const t = this.templates;
    const ui = this.ui;
    const still = this.reducedMotion();
    const settled = t !== null && ui !== null && this.menuSettled();
    const peek = settled && this.hasSave ? (this.peek ?? null) : null;
    const scene = menuScene(peek);
    const human: Team = peek?.human ?? "away";
    // Upright phone: the field in game framing, as tall as fitPhoneMenu measured (phone layout spec, Main menu).
    const height = this.menuFieldHeight;
    const f = t?.field;
    const portrait: PortraitFrame | null = height === null || this.phoneGeo === null ? null : { height, insetLeft: this.phoneGeo.insets.left, insetRight: this.phoneGeo.insets.right, losFromTop: f?.losFromTop ?? 0.7, panEdge: f?.panEdgeYards ?? 5, crossfadeMs: t?.timing.crossfadeMs ?? 0 };
    const key = JSON.stringify([width, height, this.settings.textSize, settled, window.devicePixelRatio, still, still || !settled ? [scene, human] : null]);
    if (key === this.menuArtKey && (this.splashLoop.running || still || !settled)) {
      // A running loop takes the teams at its next boundary, never mid-play (Decision 12).
      if (this.splashLoop.running) this.splashLoop.setScene(scene, human);
      return;
    }
    this.menuArtKey = key;
    const art = settled ? (call: SplashCall, s: number) => splashFrame(t, { offense: ui.personnel.offense[call.formation] ?? {}, defense: ui.personnel.packages[call.pkg] ?? {} }, s, call) : null;
    this.splashLoop.run(c, width, t?.field ?? { markYards: 1.4, markMinPx: 14 }, art, still, scene, human, portrait);
  }

  /** The status line's text: working, the status (else the highlighted off row's reason), the storage warning. */
  private statusText(): string {
    return this.statusParts()
      .map((p) => p.text)
      .join(" ");
  }

  /**
   * The status line's parts, in priority order (Chunk 3 rulings, R13 and R14): "Working..." while the
   * sim's reply is late; the status the last press set, else the highlighted off row's reason; the
   * storage warning. Desktop and the role=status line show them joined; a phone draws one at a time.
   */
  private statusParts(): { readonly kind: "working" | "press" | "warning"; readonly text: string }[] {
    // In menu mode the storage line shows once, in the main menu's body (main menu spec decision 11).
    const warning = uiMode(this.game) === "menu" ? "" : (this.storageWarning ?? "");
    // Stacked, an off tile's reason is on the tile (R3): by touch the status never repeats it (no
    // finger down there is no highlighted row; a held tile's note is its description), and nor does
    // any held tile.
    const held = (this.heldKey ?? "") !== "";
    const reason = this.phone() && (this.inputMode === "touch" || held) ? "" : this.offReason();
    const parts = [
      { kind: "working" as const, text: this.working ? "Working..." : "" },
      { kind: "press" as const, text: this.status === "" ? reason : this.status },
      { kind: "warning" as const, text: warning },
    ];
    return parts.filter((p) => p.text !== "");
  }

  /**
   * Writes the status into its line. On a phone each part is its own span, so the role=status line
   * keeps the whole joined text for screen readers while renderNoteLine draws one part (R14).
   */
  private writeStatus(el: HTMLElement): void {
    if (!this.phone()) {
      el.textContent = this.statusText();
      return;
    }
    const nodes: Node[] = [];
    for (const p of this.statusParts()) {
      if (nodes.length > 0) nodes.push(document.createTextNode(" "));
      nodes.push(h("span", { class: "part", "data-part": p.kind }, p.text));
    }
    el.replaceChildren(...nodes);
  }

  private renderStatus(): void {
    const box = this.container();
    const el = box.querySelector<HTMLElement>(".status");
    if (el !== null) this.writeStatus(el);
    if (this.phone()) this.renderNoteLine(box);
    // Settings: what the highlighted row changes (decision 7).
    const desc = box.querySelector<HTMLElement>(".setting-desc");
    if (desc !== null) desc.textContent = SETTINGS_DESCRIPTION[this.screenModel()?.rows[this.highlight]?.action ?? ""] ?? "";
  }

  /** Lines under a screen's rows: on Settings, the highlighted row's description and the not-stored line. */
  private afterRows(top: Overlay): HTMLElement[] {
    if (top.id !== "settings") return [];
    return [h("p", { class: "setting-desc soft" }), this.settingsStored ? null : h("p", { class: "soft" }, SETTINGS_NOT_STORED)].filter((x): x is HTMLElement => x !== null);
  }

  /** An off row under the highlight says why it is off in the status line too (usability pass U2). */
  private offReason(): string {
    const top = this.top();
    if (top === undefined) return "";
    if (top.id === "game") {
      const g = this.game;
      if (g === null || g.menu === null || this.ui === null || this.animating) return "";
      const r = menuRows(g.menu, this.menuData(), this.menuExtra(g))[this.highlight];
      return r === undefined || r.on ? "" : `${r.label}: ${r.reasonText ?? reasonText(r.reason)}.`;
    }
    const r = this.screenModel()?.rows[this.highlight];
    return r === undefined || r.on ? "" : `${r.label}: ${r.reason ?? "not available"}.`;
  }

  /** The state the HUD shows: the open request's state (the moment it is decided in) over the committed state. */
  private hudState(g: GameView): GameState | null {
    const s = g.state;
    const r = g.request?.state ?? null;
    if (s === null || r === null || g.committed === true) return s;
    return { ...s, ...r };
  }

  /** The two team swatches of the matchup on screen: never the same family or value (U4). */
  private swatches(m: Matchup): { readonly away: string; readonly home: string } {
    return matchupSwatches(m.away.index, m.home.index);
  }

  /**
   * The score bug (DESIGN.md Prime Time, HUD Score bug; usability pass U5): one fused unit, away then
   * home, each a name plate in its team's fill (name over timeout bars, the You tag) and a dark score
   * box (possession glyph, score), then the game segment (period and clock over the clock state) and
   * the down segment. Outside it: the Under 2:00 tag, the tempo tag, then the key hints that work now.
   * A change from the last build starts its motion (noteBug); the clock itself never animates.
   */
  private renderTopBar(): void {
    const bar = this.root.topBar;
    const g = this.game;
    if (g === null) {
      bar.replaceChildren(h("span", { class: "brand" }, "Clipboard Football"));
      return;
    }
    const inks = this.inks(g.matchup);
    const s = this.hudState(g);
    const now = performance.now();
    const still = this.reducedMotion();
    // During the play the rail holds Space, S and M when it fits; otherwise they show here.
    const railShown = playStage(this.layoutNow, this.settings.textSize / 100).rail !== null;
    // Stacked: no key hints in the band; the strip's Menu button and the play bar do their work.
    const keys = this.phone()
      ? h("span", { class: "bar-keys" })
      : this.animating
      ? h("span", { class: "bar-keys" }, ...(railShown ? [] : this.playKeys()))
      : this.top()?.id === "game"
        ? h("span", { class: "bar-keys" }, keyHint("Esc", "Menu"))
        : h("span", { class: "bar-keys" });
    const perHalf = this.ui?.rules.timeouts.perHalf ?? 3;
    // "1st & 10 at OPP 39": the down and distance in display caps, the spot under it.
    const sit = s === null ? "" : situationText(s, g.human);
    const at = sit.indexOf(" at ");
    const dd = at < 0 ? sit : sit.slice(0, at);
    const spot = at < 0 ? "" : sit.slice(at + 4);
    const ball = s !== null && s.phase !== "final" ? s.possession : null;
    this.noteBug({ seed: g.matchup.seed, score: { home: s?.score.home ?? 0, away: s?.score.away ?? 0 }, ball, dd, spot }, now, still);
    const plate = (t: Team): HTMLElement => {
      const ink = inks[t];
      const el = h("div", { class: darkTier(ink.fill) ? "cell plate dark" : "cell plate" });
      el.style.background = ink.fill;
      el.style.color = ink.ring;
      const left = s === null ? perHalf : s.timeouts[t];
      const pips = h("span", { class: "pips", "aria-label": `${left} timeouts left` });
      for (let i = 0; i < perHalf; i++) pips.append(h("span", { class: i < left ? "pip on" : "pip", "aria-hidden": "true" }));
      el.append(h("span", { class: "name" }, g.matchup[t].nickname), h("span", { class: "plate-sub" }, pips, t === g.human ? h("span", { class: "you" }, "You") : null));
      // On a phone the name also holds the team's code: fit step 11 shows it in the nickname's place,
      // and the nickname stays for screen readers (Decision 14).
      const code = this.phone() ? g.matchup[t].code : undefined;
      if (code !== undefined) el.querySelector(".name")?.replaceChildren(h("span", { class: "nick" }, g.matchup[t].nickname), h("span", { class: "code", "aria-hidden": "true" }, code));
      return el;
    };
    const scoreBox = (t: Team): HTMLElement => {
      const box = h("div", { class: "cell score-box" });
      const digits = h("span", { class: "score" }, h("span", { class: "score-now" }, String(s === null ? 0 : s.score[t])));
      // Odometer: the old number rolls up and out, the new one up into place, while the box takes
      // the scoring team's fill at 0.35 and lets it go.
      const f = still ? null : this.flights.get(`score-${t}`, DUR.fast * 5, now);
      if (f !== null) {
        digits.classList.add("odo");
        digits.append(h("span", { class: "score-old", "aria-hidden": "true" }, f.data["from"] ?? ""));
        const [r, gg, b] = rgbOf(inks[t].fill);
        box.style.setProperty("--flash", `rgba(${r}, ${gg}, ${b}, 0.35)`);
        resume(box, "flash", f.elapsed);
      }
      box.append(h("span", { class: "poss" }, ball === t ? h("span", { class: "dot", "aria-hidden": "true" }) : null), digits);
      if (ball === t) box.append(h("span", { class: "visually-hidden" }, "ball"));
      return box;
    };
    if (s === null) {
      // Before the opening toss is settled.
      bar.replaceChildren(h("div", { class: "bug" }, plate("away"), scoreBox("away"), plate("home"), scoreBox("home"), h("div", { class: "cell seg game" }, h("span", { class: "period" }, "Coin toss"))), keys);
      this.fitTopBar();
      return;
    }
    const clock = this.clockOverride ?? s.clock;
    const regulation = this.ui?.rules.game.regulationPeriods ?? 4;
    const lateHalf = s.phase !== "final" && clock <= 120 && (s.period % 2 === 0 || s.period > regulation);
    const game = h(
      "div",
      { class: "cell seg game" },
      h("span", { class: "game-line" }, h("span", { class: "period" }, s.phase === "final" ? "Final" : g.periodEnd != null ? `End ${periodText(g.periodEnd, regulation)}` : periodText(s.period, regulation)), h("span", { class: lateHalf ? "clock late" : "clock" }, clockText(clock))),
      s.phase === "final" ? null : h("span", { class: "clock-state" }, s.clockRunning ? "Running" : "Stopped"),
    );
    // Hidden at Final: the bug ends at the game segment.
    const down = s.phase === "final" ? null : this.downSegment(dd, spot, now, still);
    const late = lateHalf ? h("span", { class: "tag late-tag" }, "Under 2:00") : null;
    // moment.twoMinute: the clock turns signal over dur.base and the tag comes in from 8 px left.
    const tm = still || !lateHalf ? null : this.flights.get("twoMin", DUR.base, now);
    if (tm !== null) {
      const c = game.querySelector<HTMLElement>(".clock");
      if (c !== null) resume(c, "two-min", tm.elapsed);
      if (late !== null) resume(late, "two-min", tm.elapsed);
    }
    const tempo = g.request?.kind === "offenseCall" && g.request.tempo !== "normal" ? h("span", { class: "tag tempo" }, tempoText(g.request.tempo)) : null;
    bar.replaceChildren(...[h("div", { class: "bug" }, plate("away"), scoreBox("away"), plate("home"), scoreBox("home"), game, down), late, tempo, keys].filter((x): x is HTMLElement => x !== null));
    this.fitTopBar();
    // Possession change: the glyph slides from the other score box along the bug (measured once laid out).
    const pf = still || ball === null ? null : this.flights.get("poss", DUR.tick, now);
    if (pf !== null) {
      const slots = bar.querySelectorAll<HTMLElement>(".score-box .poss");
      const slot = (t: string | null | undefined): HTMLElement | undefined => slots[t === "away" ? 0 : 1];
      const to = slot(ball);
      const from = slot(pf.data["from"]);
      const dot = to?.querySelector<HTMLElement>(".dot") ?? null;
      if (dot !== null && to !== undefined && from !== undefined) {
        dot.style.setProperty("--poss-dx", `${Math.round(from.getBoundingClientRect().left - to.getBoundingClientRect().left)}px`);
        resume(dot, "slide", pf.elapsed);
      }
    }
  }

  /**
   * The bug's motion marks a change the engine made (DESIGN.md "How the bug moves"): a score, the
   * team with the ball, the down and distance or the spot. Compared with the last build of the same
   * game; reduced motion starts nothing (the new value shows at once).
   */
  private noteBug(v: BugShown, now: number, still: boolean): void {
    const last = this.bugShown;
    this.bugShown = v;
    if (last === null || last.seed !== v.seed || still) return;
    for (const t of ["away", "home"] as const) if (v.score[t] !== last.score[t]) this.flights.start(`score-${t}`, { from: String(last.score[t]) }, now);
    if (v.ball !== null && last.ball !== null && v.ball !== last.ball) this.flights.start("poss", { from: last.ball }, now);
    if (v.dd !== last.dd || v.spot !== last.spot) this.flights.start("down", { dd: last.dd, spot: last.spot }, now);
  }

  /**
   * hud.downDistance: "3RD & 4" over the spot. A change swaps it (the old text up and out over
   * dur.fast, the new up from 8 px below over dur.base); a new first down then fills it signal once.
   */
  private downSegment(dd: string, spot: string, now: number, still: boolean): HTMLElement {
    const seg = h("div", { class: "cell seg down" }, h("span", { class: "dd-now" }, h("span", { class: "bar-dd" }, dd), spot === "" ? null : h("span", { class: "bar-spot" }, spot)));
    const f = still ? null : this.flights.get("down", DUR.base, now);
    if (f !== null) {
      const oldSpot = f.data["spot"] ?? "";
      seg.append(h("span", { class: "dd-old", "aria-hidden": "true" }, h("span", { class: "bar-dd" }, f.data["dd"] ?? ""), oldSpot === "" ? null : h("span", { class: "bar-spot" }, oldSpot)));
      resume(seg, "swap", f.elapsed);
    }
    // One flash, never repeated. Reduced motion: the fill shows as a state for the same time.
    // 900 ms in all, from data/ui/motion.json moments.firstDown (the CSS animation reads it from the element).
    const flash = this.motion?.moments.firstDown.flashMs ?? BUG_MOTION.firstDownFlash;
    seg.style.setProperty("--first-down-flash", `${flash}ms`);
    const fd = this.flights.get("firstDown", still ? flash : DUR.base + flash, now);
    if (fd !== null) {
      if (!still) resume(seg, "first-down", fd.elapsed, "--fd-since");
      else {
        seg.classList.add("first-down-still");
        window.clearTimeout(this.barTimer);
        this.barTimer = window.setTimeout(() => this.renderTopBar(), Math.max(0, flash - fd.elapsed));
      }
    }
    return seg;
  }

  /** Space, S and M: the keys that work during the play (top bar or rail). */
  private playKeys(): HTMLElement[] {
    return [keyHint("Space", "Skip"), keyHint("S", "Speed", this.settings.speed), keyHint("M", "Player card")];
  }

  /**
   * The bar never clips a score, the clock or down and distance (U5): when it is wider than the
   * window it applies TOP_BAR_FIT_STEPS in order (ui/topbar.ts).
   */
  private fitTopBar(): void {
    const bar = this.root.topBar;
    bar.classList.remove(...TOP_BAR_FIT_STEPS, ...PHONE_BAR_FIT_STEPS);
    fitBar(
      () => bar.scrollWidth > bar.clientWidth,
      (c) => bar.classList.add(c),
      this.phone() ? PHONE_BAR_FIT_STEPS : [],
    );
    // The phone line score names the teams as the bug does (gap ruling 3).
    (document as Partial<Document>).documentElement?.classList.toggle("bug-codes", this.phone() && bar.classList.contains("fit-11"));
  }

  /**
   * The play rail (DESIGN.md Play screen, hud.playRail): read only, beside the field when it fits.
   * This play from the snap and the keys that work now, pinned to the bottom (no result card:
   * DESIGN.md Broadcast build review 5). Rebuilt only when its text or phase changes.
   */
  private renderRail(): void {
    if (this.phone()) return this.renderPhoneRail();
    // Off the phone play screen: the next phone play's chrome fades in from its own first frame (R11).
    this.phoneRailAt = null;
    const el = this.root.rail;
    const stage = playStage(this.layoutNow, this.settings.textSize / 100).rail;
    const r = this.railPlay;
    const show = this.animating && r !== null && stage !== null && uiMode(this.game) === "game" && !this.layoutNow.tooSmall;
    el.hidden = !show;
    if (!show || r === null || stage === null) {
      this.railKey = "";
      return;
    }
    el.style.left = `${stage.left}px`;
    el.style.top = `${stage.top}px`;
    el.style.width = `${stage.width}px`;
    el.style.height = `${stage.height}px`;
    const key = JSON.stringify([r.calls, r.phase]);
    // hud.playRail (DESIGN.md Play screen): words on the stage beside the field, no cards.
    const keys = h("div", { class: "rail-keys" }, ...this.playKeys());
    if (key === this.railKey) {
      el.querySelector(".rail-keys")?.replaceWith(keys);
      return;
    }
    this.railKey = key;
    const parts: HTMLElement[] = [];
    const inks = this.game === null ? null : this.inks(this.game.matchup);
    // Each team's call on its own line in type.row, led by that team's side glyph at 14 px.
    if (r.phase !== "pre") parts.push(h("section", { class: "rail-play", "aria-label": "This play" }, h("p", { class: "section-label" }, r.auto === true ? "This play (auto)" : "This play"), ...r.calls.map((c) => h("p", { class: "rail-calls" }, inks === null ? null : sideGlyph(c.mark, inks[c.team], SIDE_GLYPH.calls), c.text))));
    el.replaceChildren(...parts, keys);
  }

  /**
   * `tile`: a phone call tile (chunk 2 build rulings, R3), the play card tile's two parts: the label,
   * then a bottom line with the personnel line or the off reason, in words without brackets.
   */
  private rowButton(r: { key: string; label: string; on: boolean; reason?: string; note?: string; option?: string; swatches?: ScreenRow["swatches"] }, i: number, onClick: () => void, tile = false): HTMLElement {
    const keyText = r.key === "Esc" ? "Esc" : r.key === "Space" ? "Space" : r.key === "Left" ? "←" : r.key === "Right" ? "→" : r.key;
    const bug = r.note !== undefined && r.swatches !== undefined;
    const sub = !tile ? null : !r.on ? h("span", { class: "tile-sub reason" }, r.reason ?? "not now") : r.note !== undefined && !bug ? h("span", { class: "tile-sub personnel" }, r.note) : null;
    const b = h(
      "button",
      // U5: Earlier call's accessible name carries its key ("5, Earlier call: Under center, Inside run").
      // A mini bug note is in the name, the swatches aren't ("Continue, Lanterns 7, Herons 10, 2nd 14:53").
      { class: `row${r.on ? "" : " off"}${i === this.highlight ? " hl" : ""}`, type: "button", "data-i": String(i), "data-key": r.key, "aria-disabled": r.on ? undefined : "true", "aria-label": r.option === EARLIER_CALL ? `${r.key}, ${r.label}${r.on ? "" : ` (${r.reason ?? "not now"})`}` : bug ? `${r.label}, ${r.note ?? ""}` : undefined },
      h("span", { class: "key" }, keyText),
      h("span", { class: "label" }, r.label),
      ...(sub !== null
        ? [sub]
        : [r.note === undefined ? null : r.swatches === undefined ? h("span", { class: "note" }, `(${r.note})`) : bugNote(r.note, r.swatches), r.on ? null : h("span", { class: "reason" }, `(${r.reason ?? "not now"})`)]),
    );
    if (sub !== null) b.classList.add("two-part");
    const pr = this.pressed;
    if (pr !== null && r.on && pr.key === r.key && pr.screen === this.clickScreen()) {
      const elapsed = performance.now() - pr.at;
      if (elapsed < DUR.fast) resume(b, "pressed", elapsed);
      else this.pressed = null;
    }
    b.addEventListener("click", (e) => {
      if (clickPicks(e.detail)) onClick();
    });
    const hover = (): void => {
      this.highlight = i;
      this.markHighlight();
      this.renderStatus();
    };
    // On the main menu only a moving pointer takes the highlight: a row rebuilt under a resting
    // cursor gets mouseenter too, and that must not pull the highlight off Continue (decision 4).
    // Elsewhere mouseenter hovers, except after a key until the pointer really moves
    // (keyedSinceMove): the reveal scroll slides rows under a resting cursor.
    // Hover is a mouse's only (phone layout spec, Decision 6): a tap's mouseenter moves nothing.
    b.addEventListener("mouseenter", () => {
      if (this.top()?.id !== "title" && !this.keyedSinceMove && hoverAllowed(this.inputMode, this.lastPointer)) hover();
    });
    b.addEventListener("pointermove", (e) => {
      if (!hoverAllowed(this.inputMode, e.pointerType)) return;
      if (!this.pointerMoved(e)) return;
      this.keyedSinceMove = false;
      if (this.top()?.id !== "title") {
        if (this.highlight !== i) hover();
        return;
      }
      if (!this.autoHighlight && this.highlight === i) return;
      this.autoHighlight = false;
      hover();
    });
    return b;
  }

  /**
   * A pointermove that really moved the pointer: by its movement, or (where a browser or device
   * reports 0 movement for real moves) to a place other than its last pointermove's. A row sliding
   * under a resting pointer is neither: the pointer is where it was, at the last key and since.
   * Records the place either way (the window's listener runs after the row's and records it too).
   */
  private pointerMoved(e: PointerEvent): boolean {
    const at = this.pointerAt;
    this.pointerAt = { x: e.clientX, y: e.clientY };
    return e.movementX !== 0 || e.movementY !== 0 || (at !== null && (e.clientX !== at.x || e.clientY !== at.y));
  }

  /** The .hl class on the highlighted row or card only (rows and cards share data-i); the highlight follows. */
  private markHighlight(): void {
    // Only hover gets here: a key that picked nothing (and so built nothing) left a reveal waiting,
    // and the next build must not scroll the hovered row.
    this.revealPending = false;
    for (const x of this.container().querySelectorAll<HTMLElement>("button[data-i]")) x.classList.toggle("hl", x.dataset.i === String(this.highlight));
    this.placeHighlights();
  }

  /**
   * The selected row in sight (DESIGN.md hud.legend): after a key moves the selection, the
   * highlighted row or card (on the roster, the selected player's line) scrolls inside its scroller
   * (the panel in a game, the main menu itself in menu mode) until it is fully clear of a sticky
   * legend. A screen that opens starts at the top, then does the same, and a move to the first row
   * or line scrolls to the top. The smallest scroll that does it, vertical only, at once (no smooth
   * scroll, so reduced motion needs nothing). Hover never gets here: it moves the highlight with
   * markHighlight, not render.
   */
  private revealHighlight(): void {
    const box = this.container();
    if (box.hidden) return;
    // The sticky legend's height, measured each build (it changes with wrapped lines and the text
    // size). It also goes to scroll-padding-bottom (styles.css), so the browser's own focus scroll
    // (Tab) clears the legend too.
    const foot = box.querySelector<HTMLElement>(".panel-foot");
    const clear = foot !== null && window.getComputedStyle(foot).position === "sticky" ? foot.getBoundingClientRect().height : 0;
    box.style.setProperty("--legend-clear", `${clear}px`);
    const screen = this.clickScreen();
    const fresh = screen !== this.revealedScreen;
    if (!this.revealPending && !fresh) return;
    this.revealPending = false;
    this.revealedScreen = screen;
    const shown = this.top();
    const roster = shown?.id === "roster" ? shown : null;
    // The panel is shared by every screen: a new one must not open at the last one's scroll. The
    // first row or line goes back to the top too, so the heading, breadcrumb or table header above
    // it shows.
    if (fresh || (roster === null ? this.highlight === 0 : roster.sel === 0)) box.scrollTop = 0;
    // A phone menu screen in touch mode opens at its top: touch mode shows no resting highlight to
    // scroll to, and the content (Controls' touch table, say) comes first.
    if (this.phone() && this.inputMode === "touch" && uiMode(this.game) === "menu") return;
    const el = roster !== null ? box.querySelector<HTMLElement>(".roster .sel") : box.querySelector<HTMLElement>(`button[data-i="${this.highlight}"]`);
    if (el === null || el.offsetHeight === 0) return;
    const port = box.getBoundingClientRect();
    const top = port.top + box.clientTop;
    const bottom = top + box.clientHeight - clear;
    const r = el.getBoundingClientRect();
    // Like block "nearest": up to its top when above, down to its bottom when below. One difference:
    // a row taller than the visible area lines up its top (native nearest would leave it alone).
    // Rounded outward, so a fractional box still ends fully clear; float noise moves nothing.
    const d = r.top < top ? r.top - top : r.bottom > bottom ? Math.min(r.bottom - bottom, r.top - top) : 0;
    if (Math.abs(d) > 0.01) box.scrollTop += d > 0 ? Math.ceil(d) : Math.floor(d);
  }

  /** Just before a rebuild: where the travelling highlight is drawn now, mid-slide included. */
  private captureHighlight(): void {
    const hl = this.container().querySelector<HTMLElement>(".rows.travel > .row-hl:not([hidden])");
    const group = hl?.parentElement ?? null;
    if (hl === null || group === null || this.hlShown === null) return;
    const a = hl.getBoundingClientRect();
    const b = group.getBoundingClientRect();
    if (a.height > 0) this.hlShown = { ...this.hlShown, top: a.top - b.top, height: a.height };
  }

  /**
   * Selection travel (DESIGN.md Rows): each menu's one highlight slides to the selected row over
   * dur.base. A rebuilt menu of the same screen slides on from where the last build left it; a new
   * screen starts on its row with no slide; reduced motion jumps. The selected row's weight and
   * gold key wait for the end of the slide (.sliding). Off rows show their own dashed outline.
   */
  private placeHighlights(): void {
    const screen = this.clickScreen();
    const still = this.reducedMotion();
    for (const group of this.container().querySelectorAll<HTMLElement>(".rows")) {
      const hl = group.querySelector<HTMLElement>(":scope > .row-hl");
      if (hl === null) continue;
      // The box score's tab strip (phone) wraps across: its rows paint their own selection, no travel.
      if (group.classList.contains("tab-strip")) {
        group.classList.remove("travel");
        continue;
      }
      const row = group.querySelector<HTMLElement>(":scope > .row.hl");
      if (row === null || row.offsetHeight === 0) {
        group.classList.remove("travel");
        continue;
      }
      const label = group.getAttribute("aria-label") ?? "";
      const to = { top: row.offsetTop, height: row.offsetHeight };
      const placed = hl.dataset["top"] !== undefined;
      const last = this.hlShown;
      const from = placed ? { top: Number(hl.dataset["top"]), height: Number(hl.dataset["height"]) } : last !== null && last.screen === screen && last.label === label ? last : null;
      const moves = !still && from !== null && (Math.abs(from.top - to.top) > 0.5 || Math.abs(from.height - to.height) > 0.5);
      const put = (b: { top: number; height: number }): void => {
        hl.style.transform = `translateY(${b.top}px)`;
        hl.style.height = `${b.height}px`;
      };
      if (!placed) {
        hl.classList.add("no-anim");
        group.classList.add("travel");
        put(moves && from !== null ? from : to);
        void hl.offsetWidth;
        hl.classList.remove("no-anim");
      }
      put(to);
      hl.dataset["top"] = String(to.top);
      hl.dataset["height"] = String(to.height);
      hl.hidden = row.classList.contains("off");
      if (moves) {
        group.classList.add("sliding");
        window.clearTimeout(this.slideTimer);
        this.slideTimer = window.setTimeout(() => group.classList.remove("sliding"), DUR.base);
      }
      this.hlShown = { screen, label, ...to };
    }
  }

  /**
   * The row key under the pointer, or null off any row. Read at the point, not from the event
   * target: a touch keeps its pressed button as the target, so lifting over another row would pick
   * the first.
   */
  private rowKeyAt(e: PointerEvent): string | null {
    const at = document.elementFromPoint(e.clientX, e.clientY);
    const b = at !== null && this.container().contains(at) ? at.closest<HTMLElement>("button[data-key]") : null;
    return b?.dataset.key ?? null;
  }

  /** What a click must start and end on: the game menu screen (a new object per screen), else the top overlay. */
  private clickScreen(): unknown {
    const top = this.top();
    return top?.id === "game" ? (this.game?.menu ?? null) : top;
  }

  /**
   * A menu's rows, with its travelling highlight (placeHighlights). `menu`: the game menu these rows
   * show, so a pick or Back that just opened it plays the menu change entrance.
   */
  private rowsGroup(label: string, list: readonly { key: string; label: string; on: boolean; reason?: string; note?: string; swatches?: ScreenRow["swatches"] }[], menu: MenuState | null = null, tiles = false): HTMLElement {
    const group = h("div", { class: "rows", role: "group", "aria-label": label }, h("span", { class: "row-hl", "aria-hidden": "true" }));
    list.forEach((r, i) => {
      const b = this.rowButton(r, i, () => (this.animating ? undefined : this.pick(r.key)), tiles);
      b.style.setProperty("--row-i", String(i));
      group.append(b);
    });
    const e = this.menuEnter;
    if (menu !== null && e !== null && e.menu === menu) {
      const elapsed = performance.now() - e.at;
      if (elapsed < DUR.base + BUG_MOTION.rowStagger * (MAX_ROWS - 1)) resume(group, e.back ? "enter-back" : "enter", elapsed);
      else this.menuEnter = null;
    }
    return group;
  }

  /** A screen's rows; Settings on a phone has its notes under the labels (Every screen, Settings). */
  private screenRows(top: Overlay, model: ScreenModel): HTMLElement {
    const rows = this.rowsGroup(model.title, model.rows);
    if (this.phone() && top.id === "settings") rows.classList.add("notes-under");
    // The box score's tabs on a phone: a strip that wraps rather than a column of rows (Every screen, Box score).
    if (this.phone() && top.id === "box") {
      rows.classList.add("tab-strip");
      const buttons = rows.querySelectorAll<HTMLElement>(".row");
      model.rows.forEach((r, i) => {
        if (r.action === "back") buttons[i]?.classList.add("back-row");
        if (r.note === "shown") buttons[i]?.classList.add("shown-tab");
      });
    }
    return rows;
  }

  private panelContent(): HTMLElement[] {
    if (this.fatal !== null) return [h("h1", {}, this.fatal.title), ...this.fatal.lines.map((l) => h("p", { class: "soft" }, l))];
    if (this.loading !== null) {
      const pct = Math.round((this.loading.done / Math.max(1, this.loading.total)) * 100);
      const meter = h("div", { class: "progress", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct) });
      const fill = h("div", { class: "progress-fill" });
      fill.style.width = `${pct}%`;
      meter.append(fill);
      return [h("h1", {}, "Loading league data"), meter, h("p", { class: "soft mono" }, `${this.loading.done} of ${this.loading.total} files${this.loading.file === "" ? "" : `: ${this.loading.file}`}`)];
    }
    const top = this.top();
    if (top === undefined) return [];
    if (top.id === "game") return this.gamePanel();
    const model = this.screenModel() as ScreenModel;
    // "FINAL, OT" when overtime was played (DESIGN.md Halftime and end of game).
    const ot = top.id === "end" && this.game?.state != null && this.game.state.period > (this.ui?.rules.game.regulationPeriods ?? 4);
    // The title, then the screen's content in one sheet (DESIGN.md Main menu, other screens). Over a
    // game these screens (pause, settings, halftime, end, box score, log) take the calling screen's
    // placement (.panel.screen, transparent), so the section is the sheet, with its padding. Only a
    // panel placed as an overlay is itself the surface (.panel:not(.screen) > .sheet adds none).
    const title = h("h1", {}, ot ? `${model.title}, OT` : model.title);
    const lines = (model.lines ?? []).map((l) => h("p", { class: "soft mono seeds" }, l));
    // Short, the Last play sheet (Chunk 3 rulings, R9): the content scrolls on the left, the rows sit
    // on the right in the side column's place, pinned at the bottom; one sheet (placeOverlays).
    if (this.shortSplit())
      return [
        h("div", { class: "split-content" }, title, h("section", { class: "sheet" }, ...lines, ...this.screenBody(top), ...this.afterRows(top), h("p", { class: "status", role: "status" }))),
        h("div", { class: "split-rows" }, this.screenRows(top, model)),
        this.footer(false),
      ];
    return [title, h("section", { class: "sheet" }, ...lines, ...this.screenBody(top), this.screenRows(top, model), ...this.afterRows(top), h("p", { class: "status", role: "status" })), this.footer(false)];
  }

  private gamePanel(): HTMLElement[] {
    const g = this.game;
    if (g === null || this.ui === null) return [];
    const s = this.hudState(g);
    if (this.phone()) return this.phoneGamePanel(g, s);
    // U1: in state 2 the Last play card goes compact so the board takes the height it frees.
    const compact = this.compactCard(g);
    const playText = this.lastPlayCard(g, compact);
    // The situation plate, then the report, then the call (DESIGN.md Prime Time, Calling screen):
    // the down and distance and "You're on..." left the call card for the plate.
    const out: HTMLElement[] = [];
    if (g.menu !== null && g.request !== null && !this.animating) {
      const m = g.menu;
      const crumbs = breadcrumb(m, this.menuData());
      const req = g.request;
      // The card opens with the breadcrumb in type.label: the step name, then the earlier pick that
      // changes what the rows mean (U3), on one line.
      out.push(h("h2", { class: "section-label crumbs" }, crumbs === "" ? menuTitle(m) : `${menuTitle(m)}, ${crumbs}`));
      if (req.kind === "continue") out.push(h("p", { class: "lineup" }, continueText(req.about, this.textCtx(g))));
      // M2 G: what is in doubt, then what a challenge risks, from the rule set (design "Challenge prompt").
      if (req.kind === "challenge") out.push(h("p", { class: "lineup" }, `Close call: ${req.closeCall.question} ${req.challengesLeft} challenge${req.challengesLeft === 1 ? "" : "s"} left; ${req.failedCostsTimeout ? `a failed challenge costs a timeout (${req.timeoutsLeft} left)` : "a failed challenge costs nothing"}.`));
      const list = menuRows(m, this.menuData(), this.menuExtra(g)).map((r: Row) => (r.on ? r : { ...r, reason: r.reasonText ?? reasonText(r.reason) }));
      out.push(this.onCardScreen() && !this.compact() ? this.cardGrid(m, list) : this.rowsGroup(menuTitle(m), this.compact() ? this.withPersonnel(m, list) : list, m));
      if (current(m) === "offense.clock" && req.kind === "offenseCall") out.push(h("p", { class: "soft" }, `Clock ${req.clockRunning ? "running" : "stopped"}. Tempo: ${tempoText(req.tempo)} (resets each drive).`));
    }
    out.push(h("p", { class: "status", role: "status" }));
    // The left column: the Last play card, then the board when it fits (U1, placed by fitBoard).
    // The last play sits on the stage as words, with no surface; the call sheet is the one sheet on the screen (DESIGN.md Calling screen).
    const left = h("div", { class: "call-left" }, h("section", { class: compact ? "ov-report compact" : "ov-report", "aria-label": "Last play" }, playText));
    return [this.situationPlate(g, s), left, h("section", { class: "ov-menu sheet", "aria-label": "Your call" }, ...out), this.footer(true)];
  }

  /**
   * The Last play card: the result line with names and the D Details hint, the event lines, then
   * "Before that:" with the auto-advanced plays (Q1). No calls line and no why headline: Joseph
   * removed both again on 2026-11-28 (docs/DECISIONS.md). The why stays in Details and the game log.
   * Compact (U1 state 2): the label, the result's first sentence and the hint.
   */
  private lastPlayCard(g: GameView, compact: boolean): HTMLElement {
    const ev = g.lastPlay;
    const label = h("p", { class: "section-label" }, "Last play");
    const hint = h("p", { class: "key-hints" }, keyHint("D", "Details"));
    if (ev === null || g.cardResult === "") return h("div", { class: "report" }, label, h("p", { class: "result soft" }, "No plays yet."));
    const ctx = this.textCtx(g);
    // The label and the D hint share one line, so the compact card is the result's first sentence plus one line.
    // text.teamChip: each player and nickname the text builders marked sits on its team's chip.
    const inks = this.inks(g.matchup);
    if (compact) return h("div", { class: "report compact-card" }, h("div", { class: "compact-head" }, label, hint), h("p", { class: "result" }, ...teamChips(resultHeadRefs(ev, ctx), inks)));
    const before = g.before.length === 0 ? [] : [h("p", { class: "before-label" }, "Before that:"), ...g.before.map((b) => h("p", { class: "event before" }, ...teamChips(playResultRefs(b, ctx), inks))), h("p", { class: "key-hints" }, keyHint("L", "Game log"))];
    return h(
      "div",
      { class: "report" },
      label,
      h("p", { class: "result" }, ...teamChips(g.cardResult, inks)),
      hint,
      ...g.eventLines.map((l) => h("p", { class: "event" }, ...teamChips(l, inks))),
      ...before,
    );
  }

  /** U1 state 2: after the first input on a first screen, or on any screen past it (a call's screens only). */
  private callingState2(g: GameView): boolean {
    const req = g.request;
    if (g.menu === null || req === null || (req.kind !== "offenseCall" && req.kind !== "try" && req.kind !== "defenseCall")) return false;
    return !isFirstScreen(g.menu) || this.previewArmed;
  }

  /** The compact card only where the board then fits (else the full card alone, as before U1). */
  private compactCard(g: GameView): boolean {
    if (!this.callingState2(g) || this.animating || this.autoAdvancing) return false;
    const win = { width: window.innerWidth, height: window.innerHeight };
    const ts = this.settings.textSize / 100;
    return boardLayout(win, ts, Math.round(COMPACT_CARD_PX * ts), this.cardsRow ?? undefined) !== null;
  }

  /**
   * U1: shows the board under the Last play card when all four conditions hold, measured on the
   * built panel (the cards row from the plate to the legend, the card's own height). It never adds
   * height: the board takes only what the cards row leaves. Otherwise the left column is the card alone.
   */
  private fitBoard(): void {
    const panel = this.root.panel;
    const left = panel.querySelector<HTMLElement>(".call-left");
    const g = this.game;
    panel.style.gridTemplateColumns = "";
    const was = this.boardShown;
    this.boardShown = null;
    this.boardView = null;
    const win = { width: window.innerWidth, height: window.innerHeight };
    const ts = this.settings.textSize / 100;
    const possible = boardLayout(win, ts, 0, { top: 0, legendTop: Number.MAX_SAFE_INTEGER });
    if (left === null || g === null || g.state === null || this.animating || this.autoAdvancing || panel.hidden || !panel.classList.contains("wide") || !this.canvas2d || possible === null || this.templates === null) {
      this.board.remove();
      this.hideScrub();
      return;
    }
    panel.style.gridTemplateColumns = `${possible.boardW}px minmax(0, 1fr)`;
    const plate = panel.querySelector<HTMLElement>(".situation-plate");
    const report = left.querySelector<HTMLElement>(".ov-report");
    const foot = panel.querySelector<HTMLElement>(".panel-foot");
    if (plate === null || report === null || foot === null) {
      panel.style.gridTemplateColumns = "";
      this.board.remove();
      this.hideScrub();
      return;
    }
    const pr = panel.getBoundingClientRect();
    let row = { top: plate.getBoundingClientRect().bottom + BOARD.rowGap, legendTop: pr.bottom - foot.getBoundingClientRect().height };
    this.cardsRow = row;
    let lay = boardLayout(win, ts, report.getBoundingClientRect().height, row);
    // The compact card was chosen from the last measurement; with no room after all, the full card comes back.
    if (lay === null && report.querySelector(".compact-card") !== null) {
      report.classList.remove("compact");
      report.replaceChildren(this.lastPlayCard(g, false));
    }
    if (lay === null) {
      panel.style.gridTemplateColumns = "";
      this.board.remove();
      this.hideScrub();
      return;
    }
    // The scrub bar (PS2, PS3): 8 px under the board in a 32 px row, both taken from the board's
    // height, and only when the board keeps at least 180 px. The legend's two keys came with the
    // footer; without the bar they go and the legend is measured again.
    const rec = this.scrubRecord(g);
    const cut = SCRUB.gap + SCRUB.rowH;
    const bar = rec !== null && lay.boardH - cut >= SCRUB.minBoardH ? this.scrubDom() : null;
    if (bar === null) {
      this.hideScrub();
      if (rec !== null) {
        row = { top: row.top, legendTop: panel.getBoundingClientRect().bottom - foot.getBoundingClientRect().height };
        this.cardsRow = row;
        lay = boardLayout(win, ts, report.getBoundingClientRect().height, row) ?? lay;
      }
    } else lay = { ...lay, boardH: lay.boardH - cut };
    const dpr = window.devicePixelRatio || 1;
    if (this.board.width !== Math.round(lay.boardW * dpr) || this.board.height !== Math.round(lay.boardH * dpr)) {
      this.board.width = Math.round(lay.boardW * dpr);
      this.board.height = Math.round(lay.boardH * dpr);
    }
    this.board.style.width = `${lay.boardW}px`;
    this.board.style.height = `${lay.boardH}px`;
    if (this.board.parentElement !== left) left.append(this.board);
    if (bar !== null && rec !== null) {
      bar.setRecord(rec);
      bar.el.style.width = `${lay.boardW}px`;
      if (bar.el.parentElement !== left) left.append(bar.el);
      this.scrubOn = true;
      this.recapture(bar);
    }
    // The compact switch crossfades in the left column only (dur.base; reduced motion: a cut).
    const compact = report.querySelector(".compact-card") !== null;
    if (was !== null && (this.boardCompact !== compact) && !this.reducedMotion()) restartAnimation(left, "swap-in");
    this.boardCompact = compact;
    lay = { ...lay };
    this.boardShown = lay;
    this.drawBoard();
    this.syncScrub();
  }

  /**
   * Calling spec K5: no call screen scrolls. When the call card runs past the legend's top, its card
   * art shrinks so it fits (`--card-art-max`); when even the smallest art doesn't, this screen shows
   * the text rows instead and the panel is built again (returns true: that render has done the rest).
   */
  private fitCallCard(): boolean {
    // Stacked: the docked sheet has its own fit (fitPhone); text over 125% scrolls the sheet.
    if (this.phone()) return false;
    const panel = this.root.panel;
    const menu = panel.querySelector<HTMLElement>(".ov-menu");
    const foot = panel.querySelector<HTMLElement>(".panel-foot");
    const g = this.game;
    if (menu === null || foot === null || g === null || g.menu === null || panel.hidden || this.top()?.id !== "game") return false;
    const limit = (): number => panel.getBoundingClientRect().bottom - foot.getBoundingClientRect().height - BOARD.rowGap;
    const over = (): number => menu.getBoundingClientRect().bottom - limit();
    const cards = [...menu.querySelectorAll<HTMLElement>(".play-card")];
    // Text rows that still run past: the tight spacing (smaller padding, gaps and row height).
    if (cards.length === 0) {
      if (over() > 0.5) menu.classList.add("tight");
      return false;
    }
    // Rows by layout position (offsetTop), one per distinct card top.
    const rows = new Set(cards.map((c) => c.offsetTop)).size;
    const art = menu.querySelector<HTMLElement>(".play-card-art svg")?.getBoundingClientRect().height ?? 0;
    const fit = callCardFit(over(), rows, art);
    if (fit === null) return false;
    if (fit !== "rows") {
      menu.style.setProperty("--card-art-max", `${fit}px`);
      if (callCardFit(over(), rows, menu.querySelector<HTMLElement>(".play-card-art svg")?.getBoundingClientRect().height ?? 0) === null) return false;
    }
    if (this.textRowsFor === g.menu) return false;
    this.textRowsFor = g.menu;
    this.render();
    return true;
  }

  /** Draws the frame the field shows now on the board, at the board's scale and camera (U1). */
  private drawBoard(): void {
    const lay = this.boardShown;
    const f = this.animator.shown();
    const g = this.game;
    const t = this.templates;
    if (lay === null || f === null || g === null || t === null || !this.board.isConnected) return;
    const c = this.board.getContext("2d");
    if (c === null) return;
    const dpr = window.devicePixelRatio || 1;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, lay.boardW, lay.boardH);
    // The last play's frame (at rest on the whistle or scrubbed) follows the ball as the live play did,
    // at the board's own visible length (scrub spec decision 4, PS7); previews and lineups keep boardCamera.
    const rec = this.animator.replayRecord?.() ?? null;
    const cam = rec !== null && f.tl === rec.tl ? followCamera(f.tl, f.t, lay.boardH / lay.sB, t.field.losFromTop, t.field.panEdgeYards, { ms: DUR.snap, reduced: this.reducedMotion() }) : undefined;
    const view = boardViewOf(lay, f, g.framePossession === null || g.framePossession === g.human ? "O" : "X", t, cam);
    this.boardView = view;
    drawField(c, view, f.scene, this.settings.textSize / 100);
    // The carrier trail only while a replay runs, as it did live; never on a still (PS8).
    const live = this.animator.replaySpeed?.() ?? null;
    // Your call's art at full strength on the board (DESIGN.md Field, Preview strength).
    drawFrame(c, view, f.tl, f.t, { ...withScene(this.frameOpts(), f.scene), routeAlpha: BOARD_ROUTE_ALPHA, ...(live === null ? {} : { live: { speed: live } }) });
  }

  // ------------------------------------------------------------ the scrub bar (docs/specs/m2-play-scrubber.md)
  // Look only: it shows the record at a t you pick and never touches the sim, the worker, the save,
  // the clock, the bug or onMoment, and never sets animating (PS9).

  /** The record the bar scrubs when every PS2 condition but the board's height holds (the calling screen's first screen); else null. */
  private scrubRecord(g: GameView | null): Timeline | null {
    // Desktop only: on phones (stacked, short) replay is its own mode (phone layout spec, Replay mode, chunk 4).
    if (this.layoutModeNow === "stacked" || this.layoutModeNow === "short") return null;
    if (g === null ||g.menu === null || g.request === null || this.animating || this.autoAdvancing || this.top()?.id !== "game" || this.callingState2(g)) return null;
    const rec = this.animator?.replayRecord?.() ?? null;
    return rec !== null && rec.tl.total > rec.tl.setAt ? rec.tl : null;
  }

  /** The legend's "R Replay" and ", . Step" while the bar can show (PS18); fitBoard drops them when it doesn't. */
  private scrubKeys(): HTMLElement[] {
    if (this.scrubRecord(this.game) === null) return [];
    return [keyHint("R", "Replay"), keyHint(", .", "Step")].map((c) => {
      c.classList.add("scrub-key");
      return c;
    });
  }

  /** The bar's elements, built once with their pointer input (PS10). */
  private scrubDom(): ScrubBar {
    if (this.scrubBar != null) return this.scrubBar;
    const bar = new ScrubBar();
    const tr = bar.track;
    const release = (e: PointerEvent, at: boolean): void => {
      const d = this.scrubDrag;
      if (d === null || d.id !== e.pointerId) return;
      const t = at ? bar.tAt(e.clientX) : null;
      if (t !== null) this.scrubAt(t);
      this.endDrag();
      this.focusSelectedRow();
    };
    tr.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || this.scrubOn !== true) return;
      // No focus or text selection from the press: focus stays on the selected row (PS10).
      e.preventDefault();
      this.closeHoverCard();
      this.endDrag();
      const t = bar.tAt(e.clientX);
      if (t === null) return;
      tr.setPointerCapture(e.pointerId);
      // A rebuild takes the track out of the page for a moment and the browser drops the capture: a
      // release anywhere still ends the drag (fitBoard takes the capture back while the button is
      // down). Bubble phase, so the track's own pointerup, with its final t, runs first.
      const up = (ev: PointerEvent): void => release(ev, false);
      window.addEventListener?.("pointerup", up);
      window.addEventListener?.("pointercancel", up);
      const off = (): void => {
        window.removeEventListener?.("pointerup", up);
        window.removeEventListener?.("pointercancel", up);
      };
      this.scrubDrag = { id: e.pointerId, next: null, raf: 0, off };
      bar.el.classList.add("dragging");
      // A press during a replay pauses it; from rest-away it cuts to the record at the pressed t (PS6).
      this.scrubAt(t);
    });
    tr.addEventListener("pointermove", (e) => {
      const d = this.scrubDrag;
      if (d === null || d.id !== e.pointerId) return;
      // The button came up where the track never heard it: plain hover never scrubs.
      if (e.buttons === 0) {
        this.endDrag();
        return;
      }
      d.next = bar.tAt(e.clientX);
      if (d.raf !== 0) return;
      d.raf = requestAnimationFrame(() => {
        d.raf = 0;
        const t = d.next;
        d.next = null;
        if (this.scrubDrag === d && t !== null) this.scrubAt(t);
      });
    });
    tr.addEventListener("pointerup", (e) => release(e, true));
    tr.addEventListener("pointercancel", (e) => release(e, false));
    tr.addEventListener("lostpointercapture", (e) => {
      if (this.scrubDrag?.id === e.pointerId) this.endDrag();
    });
    bar.button.addEventListener("pointerdown", (e) => {
      if (e.button === 0) this.closeHoverCard();
    });
    bar.button.addEventListener("click", (e) => {
      // A keyboard click (detail 0) was the key's already (scrubKey).
      if (e.detail === 0 || this.scrubOn !== true) return;
      this.scrubToggle();
      this.focusSelectedRow();
    });
    this.scrubBar = bar;
    return bar;
  }

  /** Takes the bar off the screen. Under an overlay the replay stops and the position stays; anything else ends scrubbing (back to the resting frame). */
  private hideScrub(): void {
    this.scrubBar?.el.remove();
    for (const k of this.root.panel.querySelectorAll<HTMLElement>(".scrub-key")) k.remove();
    this.scrubOn = false;
    this.endDrag();
    // Phone replay mode owns the scrub (this bar is desktop's): only its own Done ends it.
    if (this.replay != null) return;
    if ((this.animator?.scrubState?.() ?? null) === null) return;
    if (this.top()?.id !== "game") this.animator.pauseReplay();
    else this.animator.endScrub();
  }

  /** The bar shows what the animator holds: the record at rest, another frame (rest-away), or the record at the playhead. */
  private syncScrub(): void {
    const bar = this.scrubBar;
    if (bar == null || this.scrubOn !== true) return;
    const rec = this.animator.replayRecord();
    if (rec === null) return;
    const st = this.animator.scrubState();
    const mode = st !== null ? "scrubbed" : this.animator.shown()?.tl === rec.tl ? "rest" : "away";
    bar.update({ mode, t: st?.t ?? rec.tl.total, replaying: st?.replaying ?? false, reduced: this.reducedMotion() });
  }

  /** The playhead's t: scrubbed, or the end at rest; null when rest-away (the board shows another frame). */
  private scrubT(): number | null {
    const rec = this.animator.replayRecord();
    if (rec === null) return null;
    const st = this.animator.scrubState();
    if (st !== null) return st.t;
    return this.animator.shown()?.tl === rec.tl ? rec.tl.total : null;
  }

  /** The record's frame at t, still. */
  private scrubAt(t: number): void {
    this.animator.scrubTo(t);
    this.syncScrub();
  }

  /** A key's move from the playhead; the first key from rest-away goes to the end (PS6). */
  private scrubMove(to: (tl: Timeline, t: number) => number): void {
    const rec = this.animator.replayRecord();
    if (rec === null) return;
    const now = this.scrubT();
    this.scrubAt(now === null ? rec.tl.total : to(rec.tl, now));
  }

  /** R, Space or Enter on the bar, or the button: replay from the playhead (the set from the end or rest-away), or pause (PS13, PS17). */
  private scrubToggle(): void {
    const rec = this.animator.replayRecord();
    if (rec === null) return;
    if (this.reducedMotion()) {
      this.status = REPLAY_OFF;
      this.renderStatus();
      return;
    }
    if (this.animator.scrubState()?.replaying === true) {
      this.animator.pauseReplay();
      this.syncScrub();
      return;
    }
    const now = this.scrubT();
    this.animator.replay(now === null ? rec.tl.setAt : replayFrom(rec.tl, now), replaySpeed(this.settings.speed), () => this.syncScrub());
  }

  /** The scrub bar's keys (PS11, PS12), true when the key was the bar's. A player card or an overlay leaves them to the rest of onKey. */
  private scrubKey(e: KeyboardEvent): boolean {
    const bar = this.scrubBar;
    if (bar == null || this.scrubOn !== true || this.markCard !== null || this.top()?.id !== "game") return false;
    const k = e.key;
    let done = true;
    const focused = bar.el.contains(document.activeElement);
    const step = (ms: number): void => this.scrubMove((tl, t) => stepT(tl, t, ms));
    // Esc during a drag ends the drag only.
    if (k === "Escape" && this.scrubDrag != null) this.endDrag();
    else if (k === "," || k === ".") step(k === "," ? -SCRUB.stepMs : SCRUB.stepMs);
    else if (k === "<" || k === ">") this.scrubMove((tl, t) => jumpT(tl, bar.markers, t, k === ">" ? 1 : -1));
    else if (k === "r" || k === "R") {
      if (!e.repeat) this.scrubToggle();
    } else if (!focused) done = false;
    // Focused (the ARIA slider): the arrows, pages, Home, End, Space and Enter drive the bar, never the menu.
    else if (k === "ArrowLeft" || k === "ArrowDown") step(-SCRUB.stepMs);
    else if (k === "ArrowRight" || k === "ArrowUp") step(SCRUB.stepMs);
    else if (k === "PageDown" || k === "PageUp") step(k === "PageDown" ? -SCRUB.pageMs : SCRUB.pageMs);
    else if (k === "Home" || k === "End") this.scrubMove((tl) => (k === "Home" ? tl.setAt : tl.total));
    else if (k === " " || k === "Enter") this.scrubToggle();
    else if (k === "Escape" || k === "Backspace") {
      // Ends scrubbing: the resting frame and playhead, focus back on the menu; no pause menu, no Back.
      this.animator.endScrub();
      this.syncScrub();
      this.focusSelectedRow();
    } else done = false;
    if (done) e.preventDefault();
    return done;
  }

  /** A drag through a rebuild: the track left the page and lost its capture; take it back while the button is still down. */
  private recapture(bar: ScrubBar): void {
    const d = this.scrubDrag;
    if (d == null || typeof bar.track.setPointerCapture !== "function" || bar.track.hasPointerCapture(d.id)) return;
    try {
      bar.track.setPointerCapture(d.id);
    } catch {
      // The pointer is no longer down.
      this.endDrag();
    }
  }

  private endDrag(): void {
    const d = this.scrubDrag;
    if (d == null) return;
    this.scrubDrag = null;
    d.off();
    cancelAnimationFrame(d.raf);
    this.scrubBar?.el.classList.remove("dragging");
    const tr = this.scrubBar?.track;
    if (tr?.hasPointerCapture?.(d.id) === true) tr.releasePointerCapture(d.id);
  }

  /** The element in the scrub bar that has focus, or null. */
  private scrubFocus(): HTMLElement | null {
    const a = document.activeElement;
    const bar = this.scrubBar;
    return bar != null && a instanceof HTMLElement && bar.el.contains(a) ? a : null;
  }

  private focusSelectedRow(): void {
    this.root.panel.querySelector<HTMLElement>(`button[data-i="${this.highlight}"]`)?.focus({ preventScroll: true });
  }

  /** Pressing on the bar closes a player card that hovering the board opened (PS16). */
  private closeHoverCard(): void {
    if (this.markCard !== null && this.markCardHovered) this.closeMarkCard();
  }

  /**
   * The scale the calling previews are lined up at: the board's when it shows (U1: the board draws
   * them, and the line's spacing and the huddle are in pixels), else the field's.
   */
  private previewScale(): { readonly s: number; readonly markPx: number } {
    const b = this.boardShown;
    const f = this.templates?.field;
    if (b === null || f === undefined) return { s: this.layoutNow.s, markPx: this.layoutNow.markPx };
    return { s: b.sB, markPx: Math.max(f.markMinPx, f.markYards * b.sB) };
  }

  /** Both units lined up for a public call (U8, U1), still, on the field and the board. */
  private showPublic(g: GameView, seq: number, call: PublicCall): void {
    const t = this.templates;
    const ui = this.ui;
    const s = this.hudState(g) ?? g.state;
    if (t === null || s === null) return;
    const scale = this.previewScale();
    const key = JSON.stringify([seq, "public", call, scale.s]);
    if (key === this.previewKey) return;
    this.previewKey = key;
    const counts = ui === null ? undefined : { offense: ui.personnel.offense["underCenter"] ?? {}, defense: ui.personnel.packages["base"] ?? {} };
    // An extra point lines up at the try's kick spot, as its timeline does (R2); the state's spot is the two-point spot.
    const los = call === "extraPoint" ? (g.state?.trySpots?.kick ?? s.spot) : s.spot;
    const frame = publicLineupFrame({ los, humanKicks: s.possession === g.human, templates: t, pxPerYard: scale.s, call, ...(counts === undefined ? {} : { counts }) });
    this.previewFrame = frame;
    this.animator.still(frame, this.sceneFor(s.possession, los, null), 0);
  }

  /** Hovering a mark on the board opens his player card, as on the field; huddle marks are skipped. */
  private onBoardHover(e: MouseEvent): void {
    // A tap's compatibility mousemove is not a hover (Decision 6).
    if (!hoverAllowed(this.inputMode, this.lastPointer)) return;
    const v = this.boardView;
    const f = this.animator.shown();
    if (v === null || f === null) return;
    const rect = this.board.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = markPositions(v, f.tl, f.t).find((m) => Math.hypot(m.x - x, m.y - y) <= v.markPx / 2 + 4);
    if (hit === undefined) {
      // Only a card hovering opened closes when the mouse leaves the marks; one opened with M stays (N4).
      if (this.markCard !== null && this.markCardHovered) this.closeMarkCard();
      return;
    }
    if (hit.id !== this.markCard) {
      this.openMarkCard(hit.id);
      this.markCardHovered = true;
    }
  }

  /** The marks inside the board's edges (M cycles these when the board shows). */
  private boardMarks(): string[] | null {
    const v = this.boardView;
    const f = this.animator.shown();
    if (this.boardShown === null || v === null || f === null) return null;
    return markPositions(v, f.tl, f.t)
      .filter((m) => m.x >= 0 && m.x <= v.width && m.y >= 0 && m.y <= v.height)
      .map((m) => m.id);
  }

  /** Q3: on the calling screen the player card opens over the call column, under the plate, down to the legend; the covered rows are inert. */
  private placeCallingCard(): void {
    const menu = this.root.panel.querySelector<HTMLElement>(".ov-menu");
    const open = this.markCard !== null && !this.animating && this.stack[0]?.id === "game" && this.top()?.id === "game";
    if (menu !== null) menu.inert = open;
    // Stacked: placeOverlays places the card by its mark (Decision 10).
    if (!open || menu === null || this.root.panel.hidden || this.phone()) return;
    const foot = this.root.panel.querySelector<HTMLElement>(".panel-foot");
    const pr = this.root.panel.getBoundingClientRect();
    const legendTop = foot === null ? pr.bottom : pr.bottom - foot.getBoundingClientRect().height;
    const r = menu.getBoundingClientRect();
    const box = callingCardBox({ left: r.left, top: r.top, width: r.width }, legendTop, window.innerHeight);
    this.position(this.root.markCard, box.left, box.width, box.top, box.maxHeight, "top");
  }

  /**
   * The situation line (DESIGN.md hud.situation): on the stage, no surface. Your side glyph, the down,
   * the spot with "You're on...", and the drive tracker. Read only: nothing in it is a choice.
   */
  private situationPlate(g: GameView, s: GameState | null): HTMLElement {
    const plate = h("section", { class: "situation-plate", "aria-label": "Situation" });
    if (s === null) {
      plate.append(h("div", { class: "sit-down" }, h("span", { class: "sit-dd" }, "Coin toss")));
      return plate;
    }
    const now = performance.now();
    const still = this.reducedMotion();
    // Your mark for this play, in your team's colors: a disc when your unit is drawn as discs on the
    // board (your team has the ball, as the board's frame does), an X when it is drawn as X's.
    const ownMark = (g.framePossession ?? s.possession) === g.human ? "O" : "X";
    const glyph = sideGlyph(ownMark, this.inks(g.matchup)[g.human], SIDE_GLYPH.situation);
    // The same string the bug's down segment shows.
    const sit = situationText(s, g.human);
    const at = sit.indexOf(" at ");
    const dd = at < 0 ? sit : sit.slice(0, at);
    const down = h("div", { class: "sit-down" }, h("span", { class: "sit-dd" }, dd));
    const swap = still ? null : this.flights.get("down", DUR.base, now);
    if (swap !== null && swap.data["dd"] !== undefined && swap.data["dd"] !== dd) {
      down.append(h("span", { class: "sit-dd-old", "aria-hidden": "true" }, swap.data["dd"]));
      resume(down, "swap", swap.elapsed);
    }
    const onField = s.phase === "scrimmage" || s.phase === "kickoff" || s.phase === "try";
    const side = sideText(s, g.human);
    plate.append(glyph, down);
    if (onField)
      plate.append(
        h("div", { class: "sit-spot" }, h("span", { class: "sit-yard" }, yardLineText(s.spot, s.possession, g.human)), side === "" ? null : h("span", { class: "sit-side" }, side)),
        g.periodEnd != null ? this.lineScorePlate(g, now, still) : this.driveTracker(g, s, now, still),
      );
    return plate;
  }

  /**
   * The drive tracker (DESIGN.md hud.driveTracker): a track, not a field (nothing in it is green),
   * in the field's frame on its side, so the team with the ball attacks right. Back to front: the
   * color.track bar, the end caps in end zone colors, ticks every 10 yards, the drive band in the
   * solid team fill, the first-down marker, the ball. The ball, the marker and the band slide from
   * their last spots after a play; a change of possession redraws it with a fade. The drive line
   * comes from the worker's drive count (the box score's), and is hidden when there is none or no play yet.
   */
  private driveTracker(g: GameView, s: GameState, now: number, still: boolean): HTMLElement {
    const inks = this.inks(g.matchup);
    const own = inks[s.possession];
    const opp = inks[other(s.possession)];
    const los = s.spot;
    const fd = s.phase === "scrimmage" && !s.goalToGo ? Math.min(100, s.spot + s.distance) : null;
    const drive = s.phase === "scrimmage" && g.drive !== null && g.drive.team === s.possession ? g.drive : null;
    const band: readonly [number, number] | null = drive === null ? null : [Math.min(drive.start, los), Math.abs(los - drive.start)];
    const last = this.trackerShown;
    const ms = Math.max(DUR.tick, DUR.base);
    if (last !== null && last.seed === g.matchup.seed && !still) {
      // One play is one slide from its pre-play spots: a step builds the plate more than once (the
      // play's render, then the step's with its drive), so a change inside a slide already running
      // keeps that slide's start and its "from" (the end is always the spot drawn now).
      const running = this.flights.get("tracker", ms, now);
      if (last.possession !== s.possession) this.flights.start("tracker", { mode: "fade" }, now);
      else if (running === null && (last.los !== los || last.fd !== fd || last.band?.[0] !== band?.[0] || last.band?.[1] !== band?.[1]))
        this.flights.start("tracker", { mode: "slide", los: String(last.los), fd: last.fd === null ? "" : String(last.fd), bandLeft: last.band === null ? "" : String(last.band[0]), bandWidth: last.band === null ? "" : String(last.band[1]) }, now);
    }
    this.trackerShown = { seed: g.matchup.seed, possession: s.possession, los, fd, band };
    const f = still ? null : this.flights.get("tracker", ms, now);
    const pct = (n: number): string => `${n}%`;
    const tk = h("div", { class: "tracker", "aria-hidden": "true" });
    const at = (cls: string, yards: number, fromYards?: string): HTMLElement => {
      const el = h("span", { class: cls });
      el.style.left = pct(trackerX(yards));
      if (f?.data["mode"] === "slide" && fromYards !== undefined && fromYards !== "" && Number(fromYards) !== yards) {
        el.classList.add("from");
        el.style.setProperty("--from-left", pct(trackerX(Number(fromYards))));
      }
      return el;
    };
    // End caps with the tier's inset ring (an end zone color takes its slot's tier).
    const cap = (side: "left" | "right", ink: TeamInk): HTMLElement => {
      const el = h("span", { class: `tk-ez ${side}${darkTier(ink.fill) ? " dark" : ""}` });
      el.style.background = ink.endZone;
      return el;
    };
    const ezLeft = cap("left", own);
    ezLeft.style.left = "0";
    tk.append(h("span", { class: "tk-track" }), ezLeft, cap("right", opp));
    for (let y = 0; y <= 100; y += 10) tk.append(at(y === 50 ? "tk-yl mid" : "tk-yl", y));
    if (band !== null) {
      const el = at("tk-band", band[0]);
      el.style.width = pct((band[1] / 120) * 100);
      // color.driveBand: the fill of the team with the ball, solid, with the tier's inset ring.
      el.style.background = own.fill;
      if (darkTier(own.fill)) el.classList.add("dark");
      const fromW = f?.data["bandWidth"];
      if (f?.data["mode"] === "slide" && fromW !== undefined && fromW !== "") {
        el.classList.add("from");
        el.style.setProperty("--from-left", pct(trackerX(Number(f.data["bandLeft"]))));
        el.style.setProperty("--from-width", pct((Number(fromW) / 120) * 100));
      }
      tk.append(el);
    }
    if (fd !== null) tk.append(at("tk-fd", fd, f?.data["fd"]));
    tk.append(at("tk-ball", los, f?.data["los"]));
    if (f !== null) resume(tk, f.data["mode"] === "fade" ? "fade" : "slide", f.elapsed);
    const plays = drive?.plays ?? 0;
    const yards = drive === null ? 0 : los - drive.start;
    const line = drive === null || plays === 0 ? null : h("p", { class: "drive-line" }, `Drive: ${plays} play${plays === 1 ? "" : "s"}, ${yards} yd${Math.abs(yards) === 1 ? "" : "s"}`);
    return h("div", { class: "tracker-wrap" }, tk, line);
  }

  /**
   * hud.lineScore in the plate (moment.periodEnd): after the 1st and 3rd quarters, in place of the
   * drive tracker until the next snap, wiping in over dur.wipe. Points by quarter from the
   * committed play events, then the total; display 700 tabular, quarters chalkSoft, totals chalk.
   */
  private lineScorePlate(g: GameView, now: number, still: boolean): HTMLElement {
    const regulation = this.ui?.rules.game.regulationPeriods ?? 4;
    const box = lineScore(g.events, regulation);
    const sw = this.swatches(g.matchup);
    const row = (t: Team): HTMLElement =>
      h(
        "tr",
        {},
        h("th", { scope: "row" }, swatch(sw[t]), ` ${g.matchup[t].nickname}`),
        ...box[t].map((n, i) => h("td", { class: "ls-q" }, i < (g.periodEnd ?? 0) ? String(n) : "")),
        h("td", { class: "ls-total" }, String(g.state?.score[t] ?? 0)),
      );
    const head = h("tr", {}, h("th", {}, ""), ...box.home.map((_, i) => h("th", { scope: "col" }, periodText(i + 1, regulation))), h("th", { scope: "col" }, "T"));
    const table = h("table", { class: "line-score", "aria-label": "Score by quarter" }, head, row("away"), row("home"));
    const wrap = h("div", { class: "line-score-wrap" }, table);
    const f = still ? null : this.flights.get("lineScore", DUR.wipe, now);
    if (f !== null) resume(wrap, "wipe-in", f.elapsed);
    return wrap;
  }

  /**
   * hud.lineScore, phone form (gap ruling 3): one row per team, no heading row: the 12 px swatch, the
   * name as the bug shows it (the nickname, or the code from fit step 11), the quarters, the total.
   */
  private phoneLineScore(g: GameView, now: number, still: boolean): HTMLElement {
    const regulation = this.ui?.rules.game.regulationPeriods ?? 4;
    const box = lineScore(g.events, regulation);
    const sw = this.swatches(g.matchup);
    const row = (t: Team): HTMLElement => {
      const code = g.matchup[t].code;
      const name = code === undefined ? h("span", {}, g.matchup[t].nickname) : h("span", {}, h("span", { class: "nick" }, g.matchup[t].nickname), h("span", { class: "code", "aria-hidden": "true" }, code));
      return h(
        "tr",
        {},
        h("th", { scope: "row" }, swatch(sw[t]), " ", name),
        ...box[t].map((n, i) => h("td", { class: "ls-q" }, i < (g.periodEnd ?? 0) ? String(n) : "")),
        h("td", { class: "ls-total" }, String(g.state?.score[t] ?? 0)),
      );
    };
    const wrap = h("div", { class: "line-score-wrap" }, h("table", { class: "line-score phone-ls", "aria-label": "Score by quarter" }, row("away"), row("home")));
    const f = still ? null : this.flights.get("lineScore", DUR.wipe, now);
    if (f !== null) resume(wrap, "wipe-in", f.elapsed);
    return wrap;
  }

  /** The tracker takes the rest of the plate's width, at least 280 px; under that it hides and the plate keeps down and spot. */
  private fitTracker(): void {
    const w = this.root.panel.querySelector<HTMLElement>(".tracker-wrap");
    if (w !== null && w.clientWidth < 280) w.hidden = true;
  }

  /**
   * The panel footer (usability pass U9): the keys you can use, and on game screens what the mark
   * labels are (U7). Visible text, not choices: no buttons, so the seven-choice count is unchanged.
   */
  private footer(game: boolean): HTMLElement {
    const chip = (key: string, label: string): HTMLElement => keyHint(key, label);
    const keys = game
      ? [chip("Arrows", "Move"), chip("Enter", "Pick"), chip("D", "Details"), chip("L", "Log"), chip("M", "Player cards"), ...this.scrubKeys()]
      : this.top()?.id === "title"
        ? [chip("Arrows", "Move"), chip("Enter", "Pick")]
        : [chip("Esc", "Back"), chip("Enter", "Pick")];
    const legend = game || this.top()?.id === "settings" ? h("p", { class: "legend" }, LABEL_LEGEND[this.settings.labelContent]) : null;
    return h("footer", { class: "panel-foot" }, h("p", { class: "keys-line" }, ...keys), legend);
  }

  private screenBody(top: Overlay): HTMLElement[] {
    switch (top.id) {
      case "pregame":
        return this.pregameBody();
      case "roster":
        return this.rosterBody(top);
      case "card":
        return this.cardBody(top.ids[top.index] as string);
      case "ratingDetail":
        return this.ratingDetailBody(top.playerId);
      case "notice":
        return top.lines.map((l) => h("p", {}, l));
      case "halftime":
        return this.halftimeBody();
      case "end":
        return this.endBody();
      case "box":
        return this.boxBody(top.tab);
      case "details":
        return this.phone() ? this.lastPlaySheetBody() : this.detailsBody();
      case "controls": {
        // In touch mode on a phone the touch table comes first, then the keys (Every screen, Controls).
        const touch = this.phone() && this.inputMode === "touch";
        this.controlsTouch = touch;
        return [
          ...(touch ? [h("h3", {}, "Touch"), h("table", { class: "keys touch-keys" }, ...TOUCH_CONTROLS.map(([k, v]) => h("tr", {}, h("th", {}, k), h("td", {}, v)))), h("h3", {}, "Keys")] : []),
          h(
            "table",
            { class: "keys" },
            ...[
              ["1-7", "Pick the numbered row"],
              ["Esc, Backspace", "Back one menu; on a first screen, the pause menu"],
              ["T", "Timeout (first screen only)"],
              ["D", "Last play details"],
              ["Space, Enter", "Continue; during the animation, skip to the end"],
              ["S", "Animation speed 1x, 2x, skip (during the animation)"],
              ["Arrows", "Move the highlight; Enter picks it. Left and right page player cards"],
              ["Arrows", "On play cards, move across and down the grid"],
              ["M", "Player card for each mark in turn; Esc or Enter closes it"],
              ["L", "Game log (drives and plays); L or Esc closes it"],
              ["Space", "Continue a dead ball"],
            ].map(([k, v]) => h("tr", {}, h("th", { class: "mono" }, k as string), h("td", {}, v as string))),
          ),
        ];
      }
      case "saveError":
        return [h("p", {}, top.reason === "older" ? "This save is from an older version and can't be resumed." : "This save is damaged and can't be resumed.")];
      case "simError":
        return [h("p", {}, `Seed ${top.info.seed ?? "unknown"}, play ${top.info.playCount ?? "unknown"}.`), h("p", { class: "soft mono" }, `${top.info.name}: ${top.info.message}`)];
      default:
        return [];
    }
  }

  private unitAverage(pool: TeamPool, unit: Unit): number {
    const vals = pool.players.filter((p) => POSITION_UNIT[p.position] === unit).flatMap((p) => [...Object.values(p.ratings), ...Object.values(p.skills)]);
    return vals.length === 0 ? 0 : Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }

  /** pregame.faceoff (DESIGN.md Prime Time): the face-off band, then the tale of the tape by unit. */
  private pregameBody(): HTMLElement[] {
    const m = this.matchup;
    if (m === null) return [h("p", { class: "soft" }, "Drawing a matchup...")];
    const teams = this.faceoffTeams(m);
    const rows = UNITS.map((u) => ({ label: u, away: this.unitAverage(m.away.pool, u), home: this.unitAverage(m.home.pool, u) }));
    return [faceoffBand(teams, { you: this.human }), taleOfTape(rows, { away: teams.away.fill, home: teams.home.fill })];
  }

  private rosterBody(top: Extract<Overlay, { id: "roster" }>): HTMLElement[] {
    const t = this.teamOf(top.team);
    if (t === undefined) return [];
    const players = t.pool.players.filter((p) => POSITION_UNIT[p.position] === top.unit);
    const table = h("table", { class: "roster", "aria-label": `${t.name} ${top.unit}` }, h("tr", {}, ...["#", "Name", "Pos", "Spd", "Str", "Agi", "Awr"].map((c) => h("th", {}, c))));
    players.forEach((p, i) => {
      const tr = h("tr", { class: i === top.sel ? "sel" : "", "aria-selected": i === top.sel ? "true" : "false" }, h("td", { class: "mono" }, String(p.number)), h("td", {}, p.name), h("td", {}, p.position), ...["speed", "strength", "agility", "awareness"].map((r) => h("td", { class: "mono" }, String((p.ratings as Record<string, number>)[r]))));
      tr.addEventListener("click", () => {
        top.sel = i;
        this.openCard(players.map((x) => x.id), i);
      });
      table.append(tr);
    });
    return [h("p", { class: "soft" }, `Unit: ${top.unit}. Up and down choose a player.`), table];
  }

  private playerById(id: string): { p: TeamPool["players"][number]; team: TeamSummary } | null {
    const m = this.game?.matchup ?? this.matchup;
    if (m === null || m === undefined) return null;
    for (const team of [m.home, m.away]) {
      const p = team.pool.players.find((x) => x.id === id);
      if (p !== undefined) return { p, team };
    }
    return null;
  }

  private cardBody(id: string): HTMLElement[] {
    const found = this.playerById(id);
    if (found === null) return [];
    const { p, team } = found;
    const ranks = this.ranks.get(id);
    const plural = POSITION_PLURAL[p.position] ?? `${p.position}s`;
    const bars = [...Object.entries(p.ratings), ...Object.entries(p.skills)].map(([k, v]) => {
      const r = ranks?.[k];
      const fill = r === undefined ? 0 : r.of <= 1 ? 1 : (r.of - r.rank) / (r.of - 1);
      return bar(RATING_NAME[k] ?? k, v, fill);
    });
    const line = this.box?.players.find((l) => l.id === id);
    return [
      h("div", { class: "card" }, teamHead(this.teamInkOf(team), h("span", { class: "name" }, p.name), h("span", { class: "mono num" }, `#${p.number}`), h("span", { class: "pos" }, p.position), h("span", { class: "team-word" }, team.nickname)), h("p", { class: "soft" }, `Compared with other ${plural}${ranks === undefined ? " (loading)" : ""}`), ...bars),
      h("p", {}, `Today: ${line === undefined ? "no stats" : statLine(line)}`),
    ];
  }

  private ratingDetailBody(id: string): HTMLElement[] {
    const found = this.playerById(id);
    const ranks = this.ranks.get(id);
    if (found === null || ranks === undefined) return [h("p", { class: "soft" }, "Loading ranks...")];
    const plural = POSITION_PLURAL[found.p.position] ?? `${found.p.position}s`;
    return [h("p", {}, `#${found.p.number} ${found.p.name}, ${found.p.position}`), ...Object.entries(ranks).map(([rating, r]) => h("p", { class: "mono" }, `${RATING_NAME[rating] ?? rating} ${r.value}: ${ordinalRank(r.rank)} of ${r.of} ${plural}`)), h("p", { class: "soft" }, "Ranks are across the whole generated league. Ties share the higher rank.")];
  }

  private halftimeBody(): HTMLElement[] {
    const g = this.game;
    if (g === null || g.state === null) return [];
    const s = g.state;
    const t = g.matchup;
    const receiver = s.toss.secondHalfReceiver;
    const out: HTMLElement[] = this.scoreHero(g, "halftime");
    if (this.box !== null) {
      const b = this.box.box;
      const stat = (name: string, f: (x: TeamBox) => string): HTMLElement => h("tr", {}, h("th", {}, name), h("td", { class: "mono" }, f(b.away)), h("td", { class: "mono" }, f(b.home)));
      out.push(h("table", { class: "box" }, h("tr", {}, h("th", {}, ""), h("th", {}, ...this.teamWord(t.away)), h("th", {}, ...this.teamWord(t.home))), stat("Total yards", (x) => String(x.rushYards + x.passYards - x.sackYards)), stat("Turnovers", (x) => String(x.interceptions + x.fumblesLost)), stat("3rd down", (x) => `${x.thirdDownConversions}-${x.thirdDownAttempts}`)));
    } else out.push(h("p", { class: "soft" }, "Loading the box score..."));
    out.push(this.topPlayers(3));
    out.push(h("p", {}, receiver === g.human ? "You receive the second-half kickoff." : `The ${t[receiver].nickname} receive the second-half kickoff.`));
    return out;
  }

  private topPlayers(n: number): HTMLElement {
    const lines = this.box?.players ?? [];
    const scored = lines
      .map((l) => ({ l, y: (l.passing?.yards ?? 0) + (l.rushing?.yards ?? 0) + (l.receiving?.yards ?? 0) + 20 * ((l.defense?.sacks ?? 0) + (l.defense?.interceptions ?? 0)) }))
      .sort((a, b) => b.y - a.y)
      .slice(0, n);
    if (scored.length === 0) return h("p", { class: "soft" }, "No player stats yet.");
    return h("div", {}, h("h3", {}, "Top players"), ...scored.map(({ l }) => h("p", {}, `${this.nameOf(l.id)}: ${statLine(l)}`)));
  }

  private nameOf(id: string): string {
    const f = this.playerById(id);
    return f === null ? id : `#${f.p.number} ${f.p.name}`;
  }

  private endBody(): HTMLElement[] {
    const g = this.game;
    if (g === null || g.state === null) return [];
    const s = g.state;
    const t = g.matchup;
    const winner = s.result?.winner ?? null;
    const verdict = winner === null ? "Tie." : winner === g.human ? "You win." : "You lose.";
    const standouts = g.events.filter((e): e is PlayEvent => e.t === "play" && (e.standout ?? readDetail(e.play).standout) !== undefined);
    return [
      ...this.scoreHero(g, "end"),
      h("p", {}, verdict),
      this.topPlayers(3),
      h("h3", {}, "Standout plays"),
      standouts.length === 0 ? h("p", { class: "soft" }, "None this game.") : h("div", {}, ...standouts.map((e) => h("p", {}, resultLine(e, this.textCtx(g))))),
      h("p", { class: "soft mono" }, `Seed ${t.seed}, league seed ${t.leagueSeed}.`),
    ];
  }

  private boxBody(tab: BoxTab): HTMLElement[] {
    const g = this.game;
    if (g === null) return [h("p", { class: "soft" }, "No game.")];
    const t = g.matchup;
    const sw = this.swatches(t);
    const teams = h("p", {}, swatch(sw.away), ` ${t.away.name} at `, swatch(sw.home), ` ${t.home.name}`);
    if (this.box === null) return [teams, h("p", { class: "soft" }, "Loading...")];
    const { box, players } = this.box;
    const reg = this.ui?.rules.game.regulationPeriods ?? 4;
    const byQ = h(
      "table",
      { class: "box" },
      h("tr", {}, h("th", {}, ""), ...Array.from({ length: box.periods }, (_, i) => h("th", {}, periodText(i + 1, reg))), h("th", {}, "Final")),
      ...(["away", "home"] as const).map((side) => h("tr", {}, h("th", {}, swatch(sw[side]), " ", ...this.teamWord(t[side])), ...box[side].byPeriod.map((x) => h("td", { class: "mono" }, String(x))), h("td", { class: "mono" }, String(g.state?.score[side] ?? 0)))),
    );
    const out: HTMLElement[] = [teams, byQ];
    if (!g.events.some((e) => e.t === "play")) return [...out, h("p", { class: "soft" }, "No plays yet.")];
    const dash = (v: number | undefined): string => (v === undefined ? "-" : String(v));
    // `drop`: the columns a phone drops first when the table is too wide, in order (denseTable.ts).
    const table = (head: readonly (string | readonly (HTMLElement | string)[])[], rows: readonly (readonly string[])[], drop = ""): HTMLElement =>
      rows.length === 0 ? h("p", { class: "soft" }, "No player stats yet.") : h("table", { class: "box", ...(drop === "" ? {} : { "data-drop": drop }) }, h("tr", {}, ...head.map((c) => h("th", {}, ...(typeof c === "string" ? [c] : c)))), ...rows.map((r) => h("tr", {}, ...r.map((c, i) => h(i === 0 ? "th" : "td", { class: i === 0 ? "" : "mono" }, c)))));
    const who = (l: PlayerLine): string => `${this.nameOf(l.id)} (${t[l.team].nickname})`;
    switch (tab) {
      case "Team": {
        const stat = (name: string, f: (x: TeamBox) => string): readonly string[] => [name, f(box.away), f(box.home)];
        out.push(
          table(
            ["", this.teamWord(t.away), this.teamWord(t.home)],
            [
              stat("First downs", (x) => String(x.firstDowns)),
              stat("Total yards", (x) => String(x.rushYards + x.passYards - x.sackYards)),
              stat("Rushing (att-yds)", (x) => `${x.rushAttempts}-${x.rushYards}`),
              stat("Passing (comp-att, yds)", (x) => `${x.completions}-${x.passAttempts}, ${x.passYards}`),
              stat("Sacks-yards lost", (x) => `${x.sacks}-${x.sackYards}`),
              stat("Turnovers", (x) => String(x.interceptions + x.fumblesLost)),
              stat("Penalties-yards", (x) => `${x.penalties}-${x.penaltyYards}`),
              stat("3rd down", (x) => `${x.thirdDownConversions}-${x.thirdDownAttempts}`),
              stat("4th down", (x) => `${x.fourthDownConversions}-${x.fourthDownAttempts}`),
              stat("Time of possession", (x) => clockText(x.possessionSeconds)),
              stat("Punts", (x) => String(x.punts)),
              stat("Field goals", (x) => `${x.fieldGoalsMade}-${x.fieldGoalAttempts}`),
            ],
          ),
        );
        break;
      }
      case "Offense players":
        out.push(h("h3", {}, "Passing"), table(["Player", "C/A", "Yds", "TD", "INT", "Sk"], players.filter((l) => l.passing !== undefined).map((l) => [who(l), `${l.passing?.completions}/${l.passing?.attempts}`, dash(l.passing?.yards), dash(l.passing?.touchdowns), dash(l.passing?.interceptions), dash(l.passing?.sacked)]), "5"));
        out.push(h("h3", {}, "Rushing"), table(["Player", "Att", "Yds", "TD", "Long"], players.filter((l) => l.rushing !== undefined).map((l) => [who(l), dash(l.rushing?.attempts), dash(l.rushing?.yards), dash(l.rushing?.touchdowns), dash(l.rushing?.long)]), "4"));
        out.push(h("h3", {}, "Receiving"), table(["Player", "Tgt", "Rec", "Yds", "TD", "Long"], players.filter((l) => l.receiving !== undefined).map((l) => [who(l), dash(l.receiving?.targets), dash(l.receiving?.catches), dash(l.receiving?.yards), dash(l.receiving?.touchdowns), dash(l.receiving?.long)]), "5,1"));
        break;
      case "Defense players":
        out.push(table(["Player", "Tkl", "Sk", "INT", "FF", "FR"], players.filter((l) => l.defense !== undefined).map((l) => [who(l), dash(l.defense?.tackles), dash(l.defense?.sacks), dash(l.defense?.interceptions), dash(l.defense?.forcedFumbles), dash(l.defense?.recoveries)]), "5,4"));
        break;
      case "Kicking":
        out.push(h("h3", {}, "Kicking"), table(["Player", "FG", "Long", "XP"], players.filter((l) => l.kicking !== undefined).map((l) => [who(l), `${l.kicking?.fieldGoalsMade}/${l.kicking?.fieldGoalAttempts}`, dash(l.kicking?.long), `${l.kicking?.extraPointsMade}/${l.kicking?.extraPointAttempts}`]), "2"));
        out.push(h("h3", {}, "Punting"), table(["Player", "Punts", "Yds", "Avg"], players.filter((l) => l.punting !== undefined).map((l) => [who(l), dash(l.punting?.punts), dash(l.punting?.yards), l.punting === undefined ? "-" : l.punting.average.toFixed(1)]), "2"));
        break;
      case "Game log":
        out.push(...this.gameLogBody(g));
        break;
    }
    return out;
  }

  /**
   * Last play details in plain words (U3): the why headline once, the trace in four groups (each an
   * h3 and a list; an empty group is left out), the note on edges, the seed. detail.why, the cell key
   * and the raw multipliers stay in Copy details only.
   */
  private detailsBody(): HTMLElement[] {
    const g = this.game;
    const ev = g?.lastPlay ?? null;
    if (g === null || ev === null) return [h("p", { class: "soft" }, "No plays yet.")];
    const sheet = detailSheet(ev, this.textCtx(g));
    const out: HTMLElement[] = [h("p", { class: "why" }, sheet.headline)];
    if ((readDetail(ev.play).trace ?? []).length === 0) out.push(h("p", { class: "soft" }, NO_FACTORS));
    for (const grp of sheet.groups) out.push(h("section", { class: "detail-group", "aria-label": grp.title }, h("h3", {}, grp.title), h("ul", { class: "trace" }, ...grp.lines.map((l) => h("li", {}, l)))));
    out.push(h("p", { class: "note soft" }, EDGES_NOTE));
    out.push(h("p", { class: "soft mono" }, `Seed ${g.matchup.seed}, play ${g.state?.playCount ?? 0}.`));
    return out;
  }

  /**
   * Q2: the game log tab: every play and loop event, newest first, under a header where each of the
   * box score's drives starts. Headers come from driveSpans, pinned to boxScore; when its count
   * disagrees with the box score's drives the log shows no headers (one warning), never a wrong one.
   */
  private gameLogBody(g: GameView): HTMLElement[] {
    const ui = this.ui;
    if (ui === null) return [];
    const ctx = this.textCtx(g);
    const reg = ui.rules.game.regulationPeriods;
    if (!g.events.some((e) => e.t === "play")) return [h("p", { class: "soft" }, "No plays yet.")];
    // S2: a box built over fewer events (or another game) is stale: the drive totals load again.
    const b = this.box;
    const current = b !== null && (b.seed === undefined || b.seed === g.matchup.seed) && (b.events === undefined || b.events === g.events.length);
    // (Opening the box score asks for a fresh one; until it arrives the headers say their totals are loading.)
    const box = current ? (b?.box ?? null) : null;
    // Built once per new event or box (S1): a render in between keeps the same list, its focus and scroll.
    const key = JSON.stringify([g.matchup.seed, g.events.length, box === null ? -1 : box.drives.length, g.drive?.plays ?? null, g.state?.phase ?? null]);
    if (this.logCache?.key === key) return [this.logCache.el];
    let spans: DriveSpan[] | null = driveSpans(g.events, { scoring: ui.rules.scoring, regulationPeriods: reg, periodsPerHalf: ui.rules.game.periodsPerHalf });
    if (box !== null && spans.length !== box.drives.length) {
      if (!this.warned.has(`log:${g.matchup.seed}:${g.events.length}`)) {
        this.warned.add(`log:${g.matchup.seed}:${g.events.length}`);
        console.warn(`Game log: ${spans.length} drives in the log, ${box.drives.length} in the box score (seed ${g.matchup.seed}). Drive headers left out.`);
      }
      spans = null;
    }
    const rows = logRows(g.events, spans, (e) => e.t !== "play" && e.t !== "runoff" && eventLine(e, ctx) !== null);
    const sw = this.swatches(g.matchup);
    const res: Record<string, string> = { touchdown: "Touchdown", fieldGoal: "Field goal", missedFieldGoal: "Missed field goal", punt: "Punt", turnover: "Turnover", downs: "Turnover on downs", endOfHalf: "End of half", safety: "Safety" };
    const list = h("div", { class: "game-log", tabindex: "0", role: "region", "aria-label": "Game log, newest first" });
    let group: HTMLElement = list;
    for (const r of rows) {
      if (r.t === "drive") {
        const span = (spans as DriveSpan[])[r.drive] as DriveSpan;
        const start = g.events[span.start] as PlayEvent;
        const where = yardLineText(start.before.spot, span.team, g.human);
        const d = box?.drives[r.drive];
        const inProgress = span.open && g.state?.phase !== "final";
        const plays = g.drive !== null && inProgress ? g.drive.plays : d?.plays;
        const line =
          d === undefined && !inProgress
            ? `drive, started ${where}. Loading drive totals...`
            : inProgress
              ? `drive in progress, started ${where}: ${plays ?? 0} play${plays === 1 ? "" : "s"}, ${(g.state?.possession === span.team ? (g.state?.spot ?? start.before.spot) : start.before.spot) - start.before.spot} yds.`
              : `drive, started ${where}: ${d?.plays ?? 0} play${d?.plays === 1 ? "" : "s"}, ${d?.yards ?? 0} yds, ${clockText(d?.seconds ?? 0)}. ${res[d?.result ?? ""] ?? d?.result ?? ""}.`;
        group = h("section", { class: "log-drive", role: "group", "aria-label": `${g.matchup[span.team].nickname} ${line}` }, h("p", { class: "log-head" }, swatch(sw[span.team]), ` ${g.matchup[span.team].nickname} ${line}`));
        list.append(group);
        continue;
      }
      const e = g.events[r.index] as GameEvent;
      // A row outside every drive (a kickoff, a try, an event between drives) sits outside the drive groups.
      if (!this.inDrive(spans, r.index)) group = list;
      if (r.t === "event") {
        group.append(h("p", { class: "log-event" }, eventLine(e, ctx) ?? ""));
        continue;
      }
      const ev = e as PlayEvent;
      const sit = `${situationText(ev.before, g.human)}, ${periodText(ev.before.period, reg)} ${clockText(ev.before.clock)}`;
      group.append(h("div", { class: "log-play" }, h("p", { class: "section-label" }, sit), h("p", { class: "result" }, playResultText(ev, ctx)), h("p", { class: "calls" }, ...callParts(callsParts(ev, ctx), this.inks(g.matchup))), h("p", { class: "note" }, whyHeadline(ev.play, ev.standout) ?? NO_EXPLANATION)));
    }
    this.logCache = { key, el: list };
    return [list];
  }

  private inDrive(spans: readonly DriveSpan[] | null, i: number): boolean {
    return spans !== null && spans.some((s) => inSpan(s, i));
  }
}

/** PS17: the status line when Replay is pressed under reduced motion. */
const REPLAY_OFF = "Replay is off with reduced motion. Step with , and .";
/** PS17 in phone replay mode by touch: the reason alone (the keys mean nothing without a keyboard; the step buttons are on screen). */
const REPLAY_OFF_TOUCH = "Replay is off with reduced motion.";

/** Side glyph sizes (DESIGN.md Marks, hud.sideGlyph): 24 px in the situation line, 14 px in the calls line and the rail. */
const SIDE_GLYPH = { situation: 24, calls: 14 } as const;

/** hud.sideGlyph: a mark off the field, exactly as on it, in a team's colors (marks.ts sideGlyphSvg). */
function sideGlyph(mark: "O" | "X", ink: TeamInk, px: number): HTMLElement {
  const el = h("span", { class: `side-glyph ${mark === "O" ? "disc" : "x"}`, "aria-hidden": "true" });
  el.innerHTML = sideGlyphSvg(mark, ink.fill, ink.ring, px);
  return el;
}

/** The calls line's parts (hud.callsLine): each team's call led by that team's side glyph at 14 px. */
function callParts(parts: readonly CallPart[], inks: { readonly away: TeamInk; readonly home: TeamInk }): Node[] {
  return parts.flatMap((p, i) => [...(i > 0 ? [document.createTextNode(" ")] : []), h("span", { class: "call" }, sideGlyph(p.mark, inks[p.team], SIDE_GLYPH.calls), p.text)]);
}

/**
 * A Last play line with its references on chips (DESIGN.md Report text, text.teamChip): each
 * reference's words on its team's flat slot fill, in the slot's outline color, with the tier's
 * inset ring. The words are unchanged, so the line reads the same; the chip adds no role or label.
 */
function teamChips(t: RefText, inks: { readonly away: TeamInk; readonly home: TeamInk }): (HTMLElement | string)[] {
  return textSegs(t).map((s) => {
    if (s.team === undefined) return s.text;
    const ink = inks[s.team];
    const el = h("span", { class: darkTier(ink.fill) ? "team-chip dark" : "team-chip" }, s.text);
    el.style.background = ink.fill;
    el.style.color = ink.ring;
    return el;
  });
}

/** A player card's header band: the team fill with its outline color for text, or plain without a team. The name comes first, in the DOM too, so screen readers read it first. */
function teamHead(ink: TeamInk | null, ...children: HTMLElement[]): HTMLElement {
  const el = h("div", { class: ink === null ? "card-head" : "card-head team-band" }, ...children);
  if (ink !== null) {
    el.style.background = ink.fill;
    el.style.color = ink.ring;
  }
  return el;
}

function ordinalRank(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

/** One line of a player's stats today. */
export function statLine(l: PlayerLine): string {
  const parts: string[] = [];
  if (l.passing !== undefined) parts.push(`${l.passing.completions}/${l.passing.attempts}, ${l.passing.yards} yds, ${l.passing.touchdowns} TD, ${l.passing.interceptions} INT`);
  if (l.rushing !== undefined) parts.push(`${l.rushing.attempts} carries, ${l.rushing.yards} yds`);
  if (l.receiving !== undefined) parts.push(`${l.receiving.catches} catches, ${l.receiving.yards} yds`);
  if (l.defense !== undefined) parts.push(`${l.defense.tackles} tackles, ${l.defense.sacks} sacks, ${l.defense.interceptions} INT`);
  if (l.kicking !== undefined) parts.push(`FG ${l.kicking.fieldGoalsMade}/${l.kicking.fieldGoalAttempts}, XP ${l.kicking.extraPointsMade}/${l.kicking.extraPointAttempts}`);
  if (l.punting !== undefined) parts.push(`${l.punting.punts} punts, ${l.punting.average.toFixed(1)} avg`);
  return parts.length === 0 ? "no stats" : parts.join("; ");
}

export { COLOR, type PlayResult };
