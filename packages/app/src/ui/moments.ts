// Moments (DESIGN.md Motion, Moments, Prime Time): short motion graphics that mark a change the
// engine made. Pure: which moment a committed play event fires, its words, how long it holds the
// whistle frame, where its banner sits and how far along each part of it is at a time. Nothing
// here decides anything about the play: every field read is the PlayEvent the loop committed.

import { besideOf, readDetail, type PlayEvent, type Team } from "../engine/types";
import { clockText, gainOf, other, yardLineText } from "./text";
import { newFirstDown, playEnd, playStood } from "./topbar";
import type { Moments } from "./templates";
import { DUR, EASE, ease } from "./tokens";

// ---------------------------------------------------------------- data (data/ui/motion.json moments)

export type BannerKind = "touchdown" | "safety" | "turnover" | "fieldGoal" | "twoPoint";

/** data/ui/motion.json `moments` (typed and checked with the rest of motion.json in templates.ts). */
export type { Moments };

// ---------------------------------------------------------------- which moment a play fires

export interface Banner {
  readonly kind: BannerKind;
  /** The team whose fill the banner takes: the scorer, or the team that gains the ball. */
  readonly team: Team;
  /** The banner word, caps ("TOUCHDOWN", "INTERCEPTION"). */
  readonly word: string;
  /** The sub line ("Outriders 13, Cranes 7. Takes the lead.", "Cranes ball at OPP 41"). */
  readonly sub: string;
  /**
   * A score banner's sub line in its two-line form (docs/specs/m2-in-game-fun.md C3): the score (with
   * a field goal's yards), then the stakes ("Outriders 13, Cranes 7.", "Takes the lead, 0:42 left.").
   * `sub` is the two joined by a space. Absent on turnover banners.
   */
  readonly subLines?: readonly [string, string];
}

/** The plate's player (moment.standout): the play event's standout, as the timeline reads it. */
export interface StandoutWho {
  readonly player: string;
  readonly number: number;
  /** The player's name, for the deeper views; the plate never reads it (C1, Joseph 2026-12-13). */
  readonly name?: string;
  /** The plate's strip ("Speed 94"); absent: the block alone. */
  readonly ratingLabel?: string;
  readonly value: number;
  /** Whose mark the plate goes beside when it isn't his own (`besideOf`). */
  readonly beside?: string;
  /** The project's surname, on his plate in place of "STANDOUT" (docs/specs/m5-your-guy-design.md, In your games); nobody else has one. */
  readonly called?: string;
  /** The first of his star plays the player sees: its strip says so and it holds like a touchdown. */
  readonly first?: boolean;
}

export interface Moment {
  /** At most one per play (priority: touchdown, safety, turnover, field goal, two-point try). */
  readonly banner: Banner | null;
  /** fx.firstDown: a new first down for the same team (topbar.newFirstDown); never with a banner. */
  readonly firstDown: boolean;
  /** fx.bigPlay: the gain from scrimmage, when at or over bigPlay.minYards and no score; never with a banner. */
  readonly bigPlay: number | null;
  /** fx.stop: a 3rd-down stop (docs/specs/m2-in-game-fun.md C2); never with a banner or a first down. */
  readonly stop: boolean;
  /** moment.standout: the play's standout (C1), shown beside his mark; a banner never suppresses it. */
  readonly standout: StandoutWho | null;
  /** The moment's minimum whistle hold at 1x (0 for none); the hold is the larger of this and the play's own. */
  readonly minHoldMs: number;
}

export const NO_MOMENT: Moment = { banner: null, firstDown: false, bigPlay: null, stop: false, standout: null, minHoldMs: 0 };

export interface MomentCtx {
  readonly teams: Readonly<Record<Team, { readonly nickname: string }>>;
  readonly human: Team;
  readonly endZoneYards: number;
  readonly penalties: Readonly<Record<string, { readonly enforcement: string }>>;
  readonly moments: Moments;
  /** rules.game.regulationPeriods, for the stakes' clock clause; absent: 4. */
  readonly regulationPeriods?: number;
}

const SCRIMMAGE = new Set(["run", "pass", "sack", "scramble", "kneel", "spike"]);

/** "Outriders 13, Cranes 7": the scoring team first, from the score after the play. */
function scoreLine(ev: PlayEvent, first: Team, ctx: MomentCtx): string {
  const second = other(first);
  return `${ctx.teams[first].nickname} ${ev.after.score[first]}, ${ctx.teams[second].nickname} ${ev.after.score[second]}`;
}

/** A score banner with its stakes (C3): the sub line `{score}. {Stakes}.`, and its two-line form. */
function scoreBanner(ev: PlayEvent, kind: Exclude<BannerKind, "turnover">, team: Team, word: string, score: string, ctx: MomentCtx): Banner {
  const stakes = stakesOf(ev, team, { regulationPeriods: ctx.regulationPeriods ?? 4 });
  const lines: [string, string] = [`${score}.`, `${stakes}.`];
  return { kind, team, word, sub: lines.join(" "), subLines: lines };
}

/**
 * The stakes of a score (docs/specs/m2-in-game-fun.md C3), for the banner's team S: d0 and d1 are S's
 * lead before and after the play. First match: the final whistle with S ahead "Wins it"; from level or
 * behind to ahead "Takes the lead"; from behind to level "Ties it"; still behind "Within {n}"; ahead
 * before "Leads by {n}". In the last 2:00 of the last regulation period and of overtime (not at the
 * final whistle, and not at 0:00, lead 2026-12-13) it adds ", {m:ss} left" from the after snapshot.
 * Score arithmetic only, never a why.
 */
export function stakesOf(ev: Pick<PlayEvent, "before" | "after">, team: Team, rules: { readonly regulationPeriods: number }): string {
  const o = other(team);
  const d0 = ev.before.score[team] - ev.before.score[o];
  const d1 = ev.after.score[team] - ev.after.score[o];
  const final = ev.after.phase === "final";
  const words = final && d1 > 0 ? "Wins it" : d0 <= 0 && d1 > 0 ? "Takes the lead" : d0 < 0 && d1 === 0 ? "Ties it" : d0 < 0 && d1 < 0 ? `Within ${-d1}` : `Leads by ${d1}`;
  const late = !final && ev.after.period >= rules.regulationPeriods && ev.after.clock > 0 && ev.after.clock <= 120;
  return late ? `${words}, ${clockText(ev.after.clock)} left` : words;
}

function bannerOf(ev: PlayEvent, ctx: MomentCtx): Banner | null {
  const { play, before, after } = ev;
  const off = before.possession;
  const def = other(off);
  const gOff = after.score[off] - before.score[off];
  const gDef = after.score[def] - before.score[def];
  const kick = play.kind === "extraPoint" || play.kind === "twoPoint" || play.kind === "fieldGoal";
  // The same reading of the score as the result line (text.resultLine), so the two never disagree.
  if (!kick && (gOff >= 6 || gDef >= 6)) {
    const team = gOff >= 6 ? off : def;
    return scoreBanner(ev, "touchdown", team, "TOUCHDOWN", scoreLine(ev, team, ctx), ctx);
  }
  if (!kick && gDef === 2 && after.safetyKick) return scoreBanner(ev, "safety", def, "SAFETY", scoreLine(ev, def, ctx), ctx);
  const end = "end" in play ? play.end : undefined;
  const changed = after.possession !== off && (after.phase === "scrimmage" || after.phase === "try");
  if (SCRIMMAGE.has(play.kind) && changed) {
    const lost = end !== undefined && end.possession === "defense";
    const possessed = "defensePossessedDuringPlay" in play && play.defensePossessedDuringPlay === true;
    const where = after.phase === "scrimmage" ? `${ctx.teams[after.possession].nickname} ball at ${yardLineText(after.spot, after.possession, ctx.human)}` : `${ctx.teams[after.possession].nickname} ball`;
    if (lost || possessed) {
      const kind = "turnover" in play ? play.turnover : undefined;
      const word = kind === "interception" ? "INTERCEPTION" : kind === "fumble" ? "FUMBLE" : "TURNOVER";
      return { kind: "turnover", team: after.possession, word, sub: where };
    }
    // The offense kept the ball on 4th down and the other team takes over: a turnover on downs.
    if (before.phase === "scrimmage" && before.down === 4 && after.phase === "scrimmage") return { kind: "turnover", team: after.possession, word: "TURNOVER ON DOWNS", sub: where };
  }
  // A kick the receivers lost (end.possession says the kickers hold it): a muffed punt or a fumbled
  // return the kickers recover, or a lost kickoff return. The result names no kind: "TURNOVER".
  // Normal punts and kickoffs (the receivers keep the ball) and onside kicks are not turnovers.
  const kickLost =
    (play.kind === "punt" && play.crossedLine && play.touchedByReceivers && end !== undefined && end.possession === "offense") ||
    (play.kind === "kickoff" && play.outcome === "inPlay" && end !== undefined && end.possession === "offense");
  // The committed after-state must agree: an accepted foul can hand the ball back to the receivers.
  if (kickLost && after.phase === "scrimmage" && after.possession === off) return { kind: "turnover", team: after.possession, word: "TURNOVER", sub: `${ctx.teams[after.possession].nickname} ball at ${yardLineText(after.spot, after.possession, ctx.human)}` };
  if (play.kind === "fieldGoal" && play.good && gOff === 3) {
    const dist = 100 - play.kickSpot + ctx.endZoneYards;
    return scoreBanner(ev, "fieldGoal", off, "FIELD GOAL", `${dist} yds. ${scoreLine(ev, off, ctx)}`, ctx);
  }
  if (play.kind === "twoPoint" && gOff === 2) return scoreBanner(ev, "twoPoint", off, "TWO-POINT GOOD", scoreLine(ev, off, ctx), ctx);
  return null;
}

/** The plays a 3rd-down stop can come from: never a kneel or a spike (running out the clock is not a stop). */
const STOP_KINDS = new Set(["run", "pass", "sack", "scramble"]);

/**
 * The play's standout as the timeline reads it (timeline.ts, M2 F): the loop's final standout, the
 * detail hook as a fallback. The plate's words read only these fields; nothing is guessed.
 */
export function standoutOf(ev: PlayEvent): StandoutWho | null {
  const s = ev.standout ?? readDetail(ev.play).standout;
  if (s === undefined) return null;
  const named = s as { readonly name?: unknown; readonly ratingLabel?: unknown };
  const beside = besideOf(s.kind, readDetail(ev.play).participants);
  return {
    player: s.player,
    number: s.number,
    value: s.value,
    ...(typeof named.name === "string" && named.name !== "" ? { name: named.name } : {}),
    ...(typeof named.ratingLabel === "string" && named.ratingLabel !== "" ? { ratingLabel: named.ratingLabel } : {}),
    ...(beside === undefined ? {} : { beside }),
  };
}

/** The moment a committed play event fires (DESIGN.md Moments table). */
export function playMoment(ev: PlayEvent, ctx: MomentCtx): Moment {
  const banner = bannerOf(ev, ctx);
  const standout = standoutOf(ev);
  if (banner !== null) return { banner, firstDown: false, bigPlay: null, stop: false, standout, minHoldMs: ctx.moments[banner.kind].minHoldMs };
  const stood = playStood(ev, ctx.penalties);
  const firstDown = newFirstDown(ev.before, ev.after, { kind: ev.play.kind, stood, endSpot: playEnd(ev.play) });
  const { play, before, after } = ev;
  const scored = after.score.home !== before.score.home || after.score.away !== before.score.away;
  const kept = "end" in play && play.end !== undefined && play.end.possession === "offense";
  const gain = before.phase === "scrimmage" && SCRIMMAGE.has(play.kind) && stood && kept && !scored ? gainOf(ev) : 0;
  const bigPlay = gain >= ctx.moments.bigPlay.minYards ? gain : null;
  // C2: a 3rd-down run, pass, sack or scramble that stood, scored nothing and left the same team at
  // 4th down in scrimmage. A penalty that replays the down, a conversion and the end of a half fire nothing.
  const stop = before.phase === "scrimmage" && before.down === 3 && STOP_KINDS.has(play.kind) && stood && !scored && after.phase === "scrimmage" && after.possession === before.possession && after.down === 4;
  return { banner: null, firstDown, bigPlay, stop, standout, minHoldMs: bigPlay === null ? 0 : ctx.moments.bigPlay.minHoldMs };
}

/**
 * The labels a banner says already (timeline labels at the whistle: the score words), so the field
 * draws them once, in the banner. Every other label stays a tag ("No good", "Good", "Fumble").
 */
export function bannerCovers(source: string, text: string): boolean {
  return source === "after.score" || (source === "good" && text === "Field goal good");
}

// ---------------------------------------------------------------- the hold

/**
 * When the whistle hold ends, in timeline ms: the larger of the play's own hold (its `total`) and
 * the moment's minimum from the whistle. The hold runs at the speed setting up to playSpeeds.holdCap, so 2x halves it.
 */
export function momentEnd(tl: { readonly liveEnd: number; readonly total: number }, m: Moment): number {
  return Math.max(tl.total, tl.liveEnd + m.minHoldMs);
}

// ---------------------------------------------------------------- the banner's motion and place

/** DESIGN.md banner anatomy: the word slams in at 120 ms for 200 ms; the sub strip drops at 320 ms. */
export const BANNER_T = { wordAt: 120, wordMs: 200, subAt: 320, subRisePx: 8, wordScale: 1.15 } as const;

export interface BannerPose {
  /** Clip of the team block and strip: visible from `left` to `right`, shares of the width. */
  readonly left: number;
  readonly right: number;
  readonly wordAlpha: number;
  readonly wordScale: number;
  readonly subAlpha: number;
  /** px the sub strip still sits above its place. */
  readonly subLift: number;
}

/** The end state (reduced motion, skip, a redraw after the hold): everything in place. */
export const BANNER_STILL: BannerPose = { left: 0, right: 1, wordAlpha: 1, wordScale: 1, subAlpha: 1, subLift: 0 };

/**
 * The banner at `bt` ms after the whistle, with the hold ending `holdMs` after the whistle:
 * in over dur.wipe (ease.out) from the left, the word at 120 ms (ease.slam), the sub strip at
 * 320 ms (dur.base, ease.out), out to the right over the hold's last dur.wipe (ease.exit).
 */
export function bannerPose(bt: number, holdMs: number): BannerPose {
  if (bt < 0) return { left: 0, right: 0, wordAlpha: 0, wordScale: BANNER_T.wordScale, subAlpha: 0, subLift: BANNER_T.subRisePx };
  const right = ease(EASE.out, bt / DUR.wipe);
  const w = ease(EASE.slam, (bt - BANNER_T.wordAt) / BANNER_T.wordMs);
  const s = ease(EASE.out, (bt - BANNER_T.subAt) / DUR.base);
  const outFrom = holdMs - DUR.wipe;
  const left = holdMs > DUR.wipe && bt > outFrom ? ease(EASE.exit, (bt - outFrom) / DUR.wipe) : 0;
  return { left, right, wordAlpha: w, wordScale: BANNER_T.wordScale - (BANNER_T.wordScale - 1) * w, subAlpha: s, subLift: BANNER_T.subRisePx * (1 - s) };
}

/**
 * Banner geometry (DESIGN.md banner anatomy), px. `stripH2`: the sub strip with two lines (C3),
 * 2 x 17 x 1.25 plus 8 px top and bottom; `subPadX`: the strip's side padding a one-line sub must fit inside.
 */
export const BANNER = { maxW: 720, sideGap: 48, h: 112, hNarrow: 88, narrowBelow: 600, stripH: 36, stripH2: 58, subLineHeight: 1.25, subPadX: 12, wordPx: 72, wordPxNarrow: 56, subPx: 17 } as const;

/**
 * The sub strip's lines (C3 Fit): one line when the whole sub fits the strip less 24 px of padding at
 * type.momentSub, else a score banner's two lines (the score, then the stakes). A turnover's sub is
 * always one line. `measure`: the text's width at type.momentSub.
 */
export function subFit(banner: Pick<Banner, "sub" | "subLines">, stripW: number, measure: (text: string) => number): readonly string[] {
  if (banner.subLines === undefined || measure(banner.sub) <= stripW - 2 * BANNER.subPadX) return [banner.sub];
  return banner.subLines;
}

/**
 * The banner's box in canvas px: `min(columnWidth - 48, 720)` wide, centered on the column; its
 * center (block and strip together) at 30% of the view height when the ball's final spot is in the
 * lower half, at 70% otherwise. `others` (the carrier's and the tackler's final canvas y) and `pad`
 * (a mark's reach, px) keep it off them too: the ball's slot when it clears all three, else the
 * other slot when that does, else whichever slot clears the ball. `viewTop`: the view's top in
 * canvas px (stacked phone: the play's window under the "This play" lines, inside a canvas that also
 * holds the board's); 0, the whole canvas. `stripH`: the sub strip's real height (36, or 58 with two lines).
 */
export function bannerBox(col: { readonly left: number; readonly width: number }, viewH: number, ballY: number, others: readonly number[] = [], pad = 0, viewTop = 0, stripH: number = BANNER.stripH): { x: number; y: number; w: number; blockH: number; stripH: number } {
  const w = Math.min(col.width - BANNER.sideGap, BANNER.maxW);
  const narrow = col.width < BANNER.narrowBelow;
  const blockH = narrow ? BANNER.hNarrow : BANNER.h;
  const total = blockH + stripH;
  // The strip drops from 8 px above its place, so the slot reaches 8 px higher.
  const clears = (share: number, ys: readonly number[]): boolean => {
    const top = viewTop + share * viewH - total / 2 - BANNER_T.subRisePx;
    const bottom = viewTop + share * viewH + total / 2;
    return ys.every((y) => y < top - pad || y > bottom + pad);
  };
  const first = ballY - viewTop >= viewH / 2 ? 0.3 : 0.7;
  const second = first === 0.3 ? 0.7 : 0.3;
  const all = [ballY, ...others];
  const share = clears(first, all) ? first : clears(second, all) ? second : clears(first, [ballY]) ? first : clears(second, [ballY]) ? second : first;
  return { x: col.left + (col.width - w) / 2, y: viewTop + share * viewH - total / 2, w, blockH, stripH };
}

/**
 * The moment word's size and lines (DESIGN.md type.momentWord; phone layout spec, Stacked play screen,
 * PH26). A word wider than its block shrinks to fit, never under 48 px; in a column under 480 px the
 * floor is 36 px, and a word still too wide at 36 breaks at the space nearest its middle onto two
 * lines ("TURNOVER" over "ON DOWNS") inside the 88 px block. `measure` is the text's width at basePx;
 * width scales with the size.
 */
export const WORD_FIT = { phoneBelow: 480, floorPx: 48, phoneFloorPx: 36, lineHeight: 1 } as const;

export function fitMomentWord(word: string, avail: number, basePx: number, columnWidth: number, measure: (text: string) => number): { readonly px: number; readonly lines: readonly string[] } {
  const one = measure(word);
  if (one <= avail) return { px: basePx, lines: [word] };
  const phone = columnWidth < WORD_FIT.phoneBelow;
  const floor = phone ? WORD_FIT.phoneFloorPx : WORD_FIT.floorPx;
  const px = Math.floor((basePx * avail) / Math.max(1, one));
  if (px >= floor || !phone) return { px: Math.max(floor, px), lines: [word] };
  const mid = word.length / 2;
  let at = -1;
  for (let i = 0; i < word.length; i++) if (word[i] === " " && (at < 0 || Math.abs(i - mid) < Math.abs(at - mid))) at = i;
  if (at < 0) return { px: floor, lines: [word] };
  const lines = [word.slice(0, at), word.slice(at + 1)];
  const widest = Math.max(...lines.map(measure));
  const most = Math.floor(BANNER.hNarrow / (2 * WORD_FIT.lineHeight));
  return { px: Math.max(floor, Math.min(most, basePx, Math.floor((basePx * avail) / Math.max(1, widest)))), lines };
}

/** The big-play chip counts from +0 to the gain over 500 ms, ease.out. */
export const COUNT_MS = 500;
export function bigPlayCount(gain: number, bt: number): number {
  return Math.round(gain * ease(EASE.out, bt / COUNT_MS));
}

// ---------------------------------------------------------------- the quarter-end line score

/**
 * hud.lineScore: points by period for each team, from the committed play events (each scoring
 * play's points go to the period it was snapped in). `periods` is how many columns to show.
 */
export function lineScore(events: readonly { readonly t: string }[], periods: number): Record<Team, number[]> {
  const out: Record<Team, number[]> = { home: Array.from({ length: periods }, () => 0), away: Array.from({ length: periods }, () => 0) };
  for (const e of events) {
    if (e.t !== "play") continue;
    const ev = e as PlayEvent;
    const p = ev.before.period - 1;
    if (p < 0 || p >= periods) continue;
    for (const t of ["home", "away"] as const) (out[t][p] as number) += ev.after.score[t] - ev.before.score[t];
  }
  return out;
}
