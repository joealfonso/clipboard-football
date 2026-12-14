// The short result of a play (docs/specs/m2-result-label-and-replay.md, "Tag wording", LR1 to LR6;
// docs/specs/m2-in-game-fun.md C5): what happened to the ball, in a few words, with no player name,
// jersey number or team nickname. Pure: built only from the committed play event (or the pending play
// shown before a prompt) through the readers the result line uses, so it never states a number the
// result line doesn't print and never guesses. The field tag, when built, reads the same function.
// A pending play's score hasn't moved (nothing is enforced yet), so its score facts come from the play
// as run or ruled on the field (`scoredAsRun`), never from the score's change.

import { readDetail, type PlayEvent } from "../engine/types";
import { playMoment, type MomentCtx } from "./moments";
import { isPendingShowing } from "./pending";
import { foulName, fumbledOn, gainOf, other, puntReturnShown } from "./text";
import { playStood } from "./topbar";

export interface ResultCtx extends MomentCtx {
  /** why.json labels (penalty names among them), as the result line reads them. */
  readonly labels: Readonly<Record<string, string>>;
}

export interface ResultTag {
  /** What happened to the ball, sentence case ("9 yard gain", "Flag: holding"). */
  readonly line1: string;
  /** The one other fact that changes the game ("Touchdown", "Flag declined"), or null. */
  readonly note: string | null;
  /** playMoment's big-play gain, for the tag's signal bar when it is built. */
  readonly bigPlay: number | null;
}

const RUN_LIKE = new Set(["run", "scramble"]);
const KICKS = new Set(["punt", "kickoff", "onsideKick"]);
/** playMoment's scrimmage kinds (moments.ts SCRIMMAGE), for a pending turnover on downs. */
const SCRIMMAGE = new Set(["run", "pass", "sack", "scramble", "kneel", "spike"]);
const warned = new Set<string>();

/** "1 yard", "7 yard": a yard count before a noun stays singular (Joseph's "15 yard gain"). */
const yd = (n: number): string => `${n} yard`;

/** What a play scored, as the tag reads it. */
interface Scored {
  /** The offense (the team that snapped or kicked) scored a touchdown. */
  readonly tdOff: boolean;
  /** The defense scored a touchdown (a return). */
  readonly tdDef: boolean;
  /** The offense was tackled in, or put the ball out of, its own end zone. */
  readonly safety: boolean;
  /** A try that scored. */
  readonly tryGood: boolean;
}

/**
 * A pending play's score facts (C5, lead 2026-12-13): the play as run or ruled on the field, read from
 * where the ball died and who held it (BallEnd, packages/shared/src/play.ts: 100 and past is the
 * defense's end zone, 0 and below the offense's). The touchdown is text.ts's "reached" rule, the one
 * the result line uses. No foul is applied: that is the decision the prompt is asking for.
 */
function scoredAsRun(ev: PlayEvent): Scored {
  const { play, before } = ev;
  const end = "end" in play ? play.end : undefined;
  const held = end?.possession;
  const inOpp = end !== undefined && end.spot >= 100;
  const inOwn = end !== undefined && end.spot <= 0;
  const tryGood = play.kind === "extraPoint" ? play.good : play.kind === "twoPoint" && play.incomplete !== true && held === "offense" && inOpp;
  return {
    tdOff: held === "offense" && inOpp && before.phase === "scrimmage",
    tdDef: held === "defense" && inOwn,
    safety: held === "offense" && inOwn && (end?.impetus ?? "offense") === "offense",
    tryGood,
  };
}

/**
 * Who has the ball after a kick, as run (C5, lead 2026-12-13; the same reading as `scoredAsRun`),
 * for pending and committed kicks alike, so the two agree by construction. The committed after-state
 * can't be read here: at the end of the 2nd or 4th quarter it has moved on to a kickoff, the final or
 * the overtime toss. "offense" when the kicking team holds it in the field and may keep it (a kickoff
 * or onside kick in play, a punt the receivers touched past the line, a blocked punt the kickers
 * recover before 4th down); "defense" when the receivers hold it short of a score (a touchback
 * included), a punt they never touched ends with the kickers (which gives it to them), or the kickers
 * recover a blocked punt on 4th down (the engine's recovery spot, behind the line, is always short of
 * the line to gain). Null for a score or a kick with no end.
 */
function kickHeldAsRun(ev: PlayEvent): "offense" | "defense" | null {
  const { play, before } = ev;
  const end = "end" in play ? play.end : undefined;
  if (end === undefined) return null;
  if (end.possession === "defense") return end.spot > 0 ? "defense" : null;
  if (end.spot <= 0 || end.spot >= 100) return null;
  if (play.kind !== "punt") return "offense";
  if (!play.crossedLine) return before.down < 4 ? "offense" : "defense";
  return play.touchedByReceivers ? "offense" : "defense";
}

/**
 * A pending play's turnover on downs, as run: playMoment's "TURNOVER ON DOWNS" rule (a 4th-down
 * scrimmage play the offense kept, short of the line to gain) read from the play's end, because on a
 * pending showing the possession hasn't changed yet.
 */
function downsAsRun(ev: PlayEvent): boolean {
  const { play, before } = ev;
  const end = "end" in play ? play.end : undefined;
  if (!SCRIMMAGE.has(play.kind) || before.phase !== "scrimmage" || before.down !== 4 || end === undefined || end.possession !== "offense") return false;
  if ("defensePossessedDuringPlay" in play && play.defensePossessedDuringPlay === true) return false;
  return end.spot > 0 && end.spot < 100 && end.spot < before.spot + before.distance;
}

/** A committed play's score facts: the score's change, which a foul enforced on the play has already moved. */
function scoredCommitted(ev: PlayEvent): Scored {
  const { play, before, after } = ev;
  const off = before.possession;
  const def = other(off);
  const gOff = after.score[off] - before.score[off];
  const gDef = after.score[def] - before.score[def];
  return { tdOff: gOff >= 6, tdDef: gDef >= 6, safety: gDef === 2 && after.safetyKick, tryGood: gOff === (play.kind === "extraPoint" ? 1 : 2) };
}

/**
 * The tag's two lines, the first row of each table that matches, or null for a shape no row covers
 * (with one console warning per shape). C5's fix: an accepted foul whose play stood (a succeeding-spot
 * foul) keeps the play's own line, and the flag goes in the note, after a score's notes.
 */
export function resultTag(ev: PlayEvent, ctx: ResultCtx): ResultTag | null {
  const { play, before } = ev;
  const d = readDetail(play);
  const fouls = play.fouls ?? [];
  const pen = ev.penalty;
  const stood = playStood(ev, ctx.penalties);
  // A pending showing's `after` is its `before`: every fact that needs the play's result reads the play instead.
  const pending = isPendingShowing(ev);
  const scored = pending ? scoredAsRun(ev) : scoredCommitted(ev);
  // Read only by the kick recovery notes, which apply to kicks only.
  const kickHeld = KICKS.has(play.kind) ? kickHeldAsRun(ev) : null;
  // A committed play reads playMoment's banner, which needs a scrimmage after-state. When the clock runs
  // out on the play (end of the half, the game or an overtime period), the state has already moved on,
  // so it reads the play as run, the same as a pending showing (lead 2026-12-14).
  const downs = pending || ev.after.phase !== "scrimmage" ? downsAsRun(ev) : playMoment(ev, ctx).banner?.word === "TURNOVER ON DOWNS";
  const tryKind = play.kind === "extraPoint" || play.kind === "twoPoint";
  const end = "end" in play ? play.end : undefined;
  const lost = end !== undefined && end.possession === "defense";
  const y = gainOf(ev);
  const accepted = pen !== null && pen.kind === "accept" ? (fouls[pen.foul ?? -1] ?? fouls[0]) : undefined;
  const name = (f: { readonly penalty: string } | undefined): string | null => (f === undefined ? null : foulName(f.penalty, ctx.labels));
  const cls = d.class ?? ("outcome" in play ? play.outcome : "");
  const onside = play.kind === "onsideKick" || (play.kind === "kickoff" && cls.startsWith("onside"));
  const completed = play.kind === "pass" && play.incomplete !== true && play.turnover !== "interception";

  const ownLine = (): string | null => {
    if (RUN_LIKE.has(play.kind) || completed) {
      if (lost) return "Fumble lost";
      if (scored.tdOff && before.phase !== "try") return `${yd(y)} touchdown`;
      return y > 0 ? `${yd(y)} gain` : y === 0 ? "No gain" : `${yd(-y)} loss`;
    }
    switch (play.kind) {
      case "sack":
        if (lost) return "Sacked, fumble lost";
        if (scored.safety) return "Sacked for a safety";
        return y < 0 ? `Sacked for a loss of ${-y} yard${y === -1 ? "" : "s"}` : y === 0 ? "Sacked for no gain" : `Sacked, ${yd(y)} gain`;
      case "pass":
        return play.turnover === "interception" ? "Intercepted" : "Incomplete pass";
      case "kneel":
        return "Kneel-down";
      case "spike":
        return "Spike, clock stopped";
      case "punt": {
        if (cls === "muffed") return "Muffed punt";
        if (cls === "blocked") return "Blocked punt";
        const base = d.gross === undefined ? "Punt" : `${yd(d.gross)} punt`;
        if (cls.startsWith("touchback")) return `${base}, touchback`;
        if (cls.startsWith("fairCatch")) return `${base}, fair catch`;
        if (cls.startsWith("downed")) return `${base}, downed`;
        if (cls.startsWith("outOfBounds")) return `${base}, out of bounds`;
        if (d.participants?.returner !== undefined || cls.startsWith("returned")) {
          // A return that lost ground has no "N yard return" form: it says "returned", as when the spots disagree.
          const r = puntReturnShown(ev);
          return r === null || r <= 0 ? `${base}, returned` : `${base}, ${yd(r)} return`;
        }
        return base;
      }
      case "kickoff":
      case "onsideKick":
        if (onside) return "Onside kick";
        if (cls === "touchbackEndZone" || cls === "touchbackLandingZone") return "Kickoff, touchback";
        if (cls === "short") return "Kickoff lands short";
        if (cls === "outOfBounds") return "Kickoff out of bounds";
        if (cls === "fairCatch") return "Kickoff, fair catch";
        if (cls === "returned" || cls === "returnTD") return "Kickoff returned";
        return "Kickoff";
      case "fieldGoal":
        return `${yd(100 - play.kickSpot + ctx.endZoneYards)} field goal, ${d.class === "blocked" ? "blocked" : play.good ? "good" : "no good"}`;
      case "extraPoint":
        return `Extra point, ${scored.tryGood ? "good" : "no good"}`;
      case "twoPoint":
        return `Two-point try, ${scored.tryGood ? "good" : "no good"}`;
      default:
        return null;
    }
  };

  // Line 1: rows 1 to 4 (the flag rows) replace the play's own line only when the play didn't stand.
  let line1: string | null;
  let flagLine = false;
  if (fouls.length > 1 && (pen === null || pen.kind === "offset")) {
    line1 = "Offsetting fouls";
    flagLine = true;
  } else if (accepted !== undefined && !stood) {
    line1 = `Flag: ${name(accepted)}`;
    flagLine = true;
  } else if (play.kind === "noPlay") {
    // A declined pre-snap foul (about one a game in the engine's data) says it in line 1, with no note:
    // "False start, declined." (lead 2026-12-13).
    const first = name(fouls[0]) ?? "";
    line1 = fouls.length === 0 ? "No play" : pen === null ? `Flag: ${first}` : pen.kind === "decline" ? `${first.charAt(0).toUpperCase()}${first.slice(1)}, declined` : null;
    flagLine = fouls.length > 0;
  } else line1 = ownLine();
  if (line1 === null) {
    const shape = `${play.kind}|${cls}|${pen?.kind ?? "none"}|${fouls.length}`;
    if (!warned.has(shape)) {
      warned.add(shape);
      console.warn(`No short result for a play of shape ${shape}.`);
    }
    return null;
  }

  // The note: the first that applies, at most one.
  const said = line1.toLowerCase();
  const reached = end !== undefined && end.possession === "offense" && end.spot >= 100 && before.phase === "scrimmage";
  const kept = fumbledOn(play) && !lost && (RUN_LIKE.has(play.kind) || completed || play.kind === "sack");
  const notes: readonly (readonly [boolean, string])[] = [
    [!tryKind && before.phase !== "try" && (scored.tdOff || scored.tdDef) && !said.includes("touchdown"), "Touchdown"],
    [!tryKind && scored.safety && !said.includes("safety"), "Safety"],
    // Only when a foul took a score away: a pending play's touchdown is read as run, so it never fires there.
    [reached && !scored.tdOff, "Touchdown doesn't count"],
    // C5's fix: a foul enforced after a play that counts.
    [accepted !== undefined && stood && !flagLine, `Flag: ${name(accepted)}`],
    [downs, "Turnover on downs"],
    [onside && (cls === "onsideOutOfBounds" || ("outcome" in play && play.outcome === "outOfBounds")), "Out of bounds"],
    // A kick's recovery notes describe the kick as run, so only on a kick that stood.
    [KICKS.has(play.kind) && stood && kickHeld === "offense", "Kicking team recovers"],
    [(cls === "muffed" || onside) && stood && kickHeld === "defense", "Receivers recover"],
    [pen !== null && pen.kind === "decline" && !said.includes("declined"), "Flag declined"],
    [pen === null && fouls.length === 1 && !flagLine, `Flag: ${name(fouls[0])}`],
    [kept, "Fumble, offense recovers"],
  ];
  const note = notes.find(([on]) => on)?.[1] ?? null;
  return { line1, note, bigPlay: playMoment(ev, ctx).bigPlay };
}

/** C5's one-line form, sentence case (drawn in caps by CSS): "{Line 1}." or "{Line 1}. {Note}.", or null. */
export function shortResult(ev: PlayEvent, ctx: ResultCtx): string | null {
  const t = resultTag(ev, ctx);
  return t === null ? null : t.note === null ? `${t.line1}.` : `${t.line1}. ${t.note}.`;
}
