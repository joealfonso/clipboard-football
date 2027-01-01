// Your guy (docs/specs/m5-your-guy-design.md, docs/specs/m5-your-guy-systems.md): every word the training
// screens, the hub, week results and his games show, from the worker's TrainingView and the committed
// play events only. Pure: no DOM, no sim. No line here says a gain changed a result (YG10), and no
// name here is anyone's but his (YG4).

import type { FranchiseError, PlayerSeasonLine, Position, SeasonResult, StarDistance, StoredPlayerLine, TeamId, TrainingCandidate, TrainingProjectView, TrainingView } from "@clipboard-football/shared";
import type { RosterFacts, TeamHealth } from "../engine/protocol";
import { readDetail, type ParticipantRole, type PlayEvent } from "../engine/types";
import { count, ratingLabel, shortName, yardsText } from "./draftRoom";
import { kickStands } from "./gamelog";
import { isPendingShowing } from "./pending";
import { hurtOf, hurtText, outText, snapsLine } from "./lineup";
import type { ScreenRow } from "./screens";
import { playStood } from "./topbar";

/** "Okafor": what the field, the results and the hub call him. */
export function surname(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length < 2 ? name.trim() : parts.slice(1).join(" ");
}

// ---------------------------------------------------------------- the countdown

/** Where he stands, as a sentence: "4 trainings to go.", "Star plays are on." or "Can't reach 90 this season." */
export function distanceText(star: StarDistance, threshold: number): string {
  if (star.trainingsToGo === 0) return "Star plays are on.";
  if (!star.reachable) return `Can't reach ${threshold} this season.`;
  return `${star.trainingsToGo} ${star.trainingsToGo === 1 ? "training" : "trainings"} to go.`;
}

const ratingAt = (star: StarDistance): string => `${ratingLabel(star.rating)} ${star.value}`;

/** What a drill did, for the status line and screen readers: "Speed 87. 3 to go." after "Speed 86, now 87. 3 to go." */
export function drilledText(p: TrainingProjectView, threshold: number): { readonly shown: string; readonly spoken: string } {
  const c = p.choices.find((x) => x.chosen);
  const where = p.star.trainingsToGo === 0 || !p.star.reachable ? distanceText(p.star, threshold) : `${p.star.trainingsToGo} to go.`;
  if (c === undefined) return { shown: where, spoken: where };
  return { shown: `${ratingLabel(c.rating)} ${c.from}, now ${c.to}. ${where}`, spoken: `${ratingLabel(c.rating)} ${c.to}. ${where}` };
}

// ---------------------------------------------------------------- why something is off

/** A training refusal in the player's words, as an off row's reason. */
export function trainingOff(e: { readonly code: string }): string {
  switch (e.code as FranchiseError["code"]) {
    case "gameInProgress":
    case "weekStarted":
      return "finish this week's games first";
    case "trainingCapReached":
      return "no training left this season";
    case "teamEliminated":
    case "notRegularSeason":
      return "your season is over";
    case "weekTrained":
      return "this week's training is used";
    case "ratingAtMax":
      return "as high as it goes";
    case "playerOut":
      return "he's hurt";
    case "noStarRating":
      return NO_STAR;
    default:
      return "not available now";
  }
}

const NO_STAR = "no star plays at this position";

/** Why he can't be picked, or null: the one rule both the suggestions and the full roster read. */
export function pickBlock(c: Pick<TrainingCandidate, "star">): string | null {
  if (c.star !== null) return null;
  // Which positions train is data (data/franchise/training.json).
  return NO_STAR;
}

/** Why nobody can be picked now, or null: a game of his in progress, or the season is complete (the worker refuses both). */
export function pickClosed(view: { readonly phase: string; readonly inProgress: string | null } | null): string | null {
  if (view === null) return "loading the season";
  if (view.inProgress !== null) return "finish your game first";
  return view.phase === "complete" ? "your season is over" : null;
}

// ---------------------------------------------------------------- pick your guy

export const SUGGESTED = 5;

/**
 * The players the pick screen names: starters who can reach the threshold this season, those 3 to 8
 * trainings away first so the wait lasts weeks, and one training away last (never suggested first).
 * With none, the closest starters, and `none` says so.
 */
export function suggestions(view: TrainingView): { readonly list: readonly TrainingCandidate[]; readonly none: boolean } {
  const open = view.candidates.filter((c) => c.starter && c.playerId !== view.project?.playerId && pickBlock(c) === null && c.star !== null && c.star.trainingsToGo > 0);
  const able = open.filter((c) => c.star?.reachable === true);
  const rank = (c: TrainingCandidate): number => {
    const n = c.star?.trainingsToGo ?? 0;
    return n >= 3 && n <= 8 ? 0 : n === 1 ? 2 : 1;
  };
  // The view's own order (fewest trainings first) holds inside each group: the sort is stable.
  return { list: (able.length > 0 ? [...able].sort((a, b) => rank(a) - rank(b)) : open).slice(0, SUGGESTED), none: able.length === 0 };
}

/** "D. Okafor, WR. Speed 86. 4 trainings to go.", and how long he is out when he is. */
export function candidateText(c: TrainingCandidate, threshold: number, facts?: RosterFacts): string {
  const hurt = hurtOf(facts, c.playerId);
  return `${shortName(c.name)}, ${c.position}.${c.star === null ? "" : ` ${ratingAt(c.star)}. ${distanceText(c.star, threshold)}`}${hurt === undefined ? "" : ` ${outText(hurt)}.`}`;
}

/** The full roster's line for the player under the cursor: his snaps where the franchise has them, else whether he starts. */
export function rosterPickText(c: TrainingCandidate, threshold: number, facts?: RosterFacts): string {
  const text = candidateText(c, threshold, facts);
  if (hurtOf(facts, c.playerId) !== undefined) return text;
  const snaps = snapsLine(facts, c.playerId);
  return snaps !== null ? `${text} ${snaps}.` : `${text}${c.starter ? "" : " Backup. May not play."}`;
}

// ---------------------------------------------------------------- his stats

type Line = Pick<PlayerSeasonLine, "passing" | "rushing" | "receiving" | "defense" | "kicking">;

const some = (n: number | undefined, one: string, many = `${one}s`): string => `${count(n ?? 0)} ${n === 1 ? one : many}`;
const more = (n: number | undefined, unit: string): string[] => (n === undefined || n === 0 ? [] : [`${n} ${unit}`]);

/** His position's numbers: "31 catches, 402 yds". A group no game has reads as zeros. */
export function statText(l: Line, position: Position): string {
  switch (position) {
    case "QB":
      return [`${l.passing?.completions ?? 0} of ${l.passing?.attempts ?? 0}`, yardsText(l.passing?.yards ?? 0), ...more(l.passing?.touchdowns, "TD"), ...more(l.passing?.interceptions, "INT")].join(", ");
    case "RB":
      return [some(l.rushing?.attempts, "carry", "carries"), yardsText(l.rushing?.yards ?? 0), ...more(l.rushing?.touchdowns, "TD")].join(", ");
    case "WR":
    case "TE":
      return [some(l.receiving?.catches, "catch", "catches"), yardsText(l.receiving?.yards ?? 0), ...more(l.receiving?.touchdowns, "TD")].join(", ");
    case "K":
      return `field goals ${l.kicking?.fieldGoalsMade ?? 0} of ${l.kicking?.fieldGoalAttempts ?? 0}, extra points ${l.kicking?.extraPointsMade ?? 0} of ${l.kicking?.extraPointAttempts ?? 0}`;
    case "DL":
      return [some(l.defense?.tackles, "tackle"), some(l.defense?.sacks, "sack")].join(", ");
    default:
      return [some(l.defense?.tackles, "tackle"), some(l.defense?.interceptions, "interception")].join(", ");
  }
}

/**
 * "Okafor for your team, playoffs included: 5 games, 31 catches, 402 yds. Star plays: 0."; "Since week
 * 6, Okafor ..." when his early games weren't kept. Null before his first game. It says what it counts
 * because Roster's season stats count neither (docs/specs/m4-season-stats-screens.md, Your guy).
 */
export function seasonLineText(p: TrainingProjectView): string | null {
  const l = p.season;
  if (l.games === 0) return null;
  return `${p.linesSince === null ? "" : `Since week ${p.linesSince}, `}${surname(p.name)} for your team, playoffs included: ${some(l.games, "game")}, ${statText(l, p.position)}. Star plays: ${l.starPlays}.`;
}

/** His line in one game: "Okafor: 6 catches, 84 yds. Star plays: 1." */
export function gameLineText(p: Pick<TrainingProjectView, "name" | "position">, l: StoredPlayerLine): string {
  return `${surname(p.name)}: ${statText(l, p.position)}. Star plays: ${l.starPlays}.`;
}

// ---------------------------------------------------------------- the hub and week results

/** The hub's row 6; null while the view is out. While he is hurt it says for how long: "Out 2 games. No training." `moves`: the franchise has roster moves, so a guy who left may have been cut, not traded. */
export function hubGuy(view: TrainingView | null, facts?: RosterFacts, moves = false): { readonly label: string; readonly note?: string } | null {
  if (view === null) return null;
  const p = view.project;
  if (p === null) return { label: view.tradedAway === null ? "Pick your guy" : `${surname(view.tradedAway.name)} ${moves ? "is gone" : "was traded"}. Pick your guy` };
  const hurt = hurtOf(facts, p.playerId);
  if (hurt !== undefined) return { label: `Your guy: ${surname(p.name)}`, note: `${hurtText(hurt)}. No training.` };
  const drill = p.choices.some((c) => c.chosen) ? " Trained this week." : p.choices.some((c) => c.blocked === null) ? " Ready to train." : "";
  return { label: `Your guy: ${surname(p.name)}`, note: `${distanceText(p.star, view.starThreshold)}${drill}` };
}

/** Week results' lines about him: his training, his game, and his first star play when it came in a simmed game. */
export function weekLines(view: TrainingView | null, week: number | null, results: ReadonlyMap<string, SeasonResult>): string[] {
  const p = view?.project ?? null;
  if (view === null || p === null || week === null) return [];
  const out: string[] = [];
  const t = view.sessions.find((s) => s.week === week && s.playerId === p.playerId);
  if (t !== undefined) out.push(`${surname(p.name)} trained ${ratingLabel(t.rating).toLowerCase()}: ${t.from}, now ${t.to}.`);
  const g = p.games.find((x) => x.week === week);
  if (g !== undefined) out.push(gameLineText(p, g.line));
  const made = p.firstStarPlay.made;
  if (made !== null && made.week === week && results.get(made.gameId)?.playedBy === "sim") out.push(`${surname(p.name)} made his first star play.`);
  return out;
}

// ---------------------------------------------------------------- his screen's rows

/** The drills as rows 1 to 3, then Change your guy. `changeOff`: why he can't be changed now. */
export function drillRows(view: TrainingView, p: TrainingProjectView, changeOff: string | null): ScreenRow[] {
  const rows = p.choices.map((c, i): ScreenRow => {
    const base = { key: String(i + 1), label: `${ratingLabel(c.rating)}: ${c.to === c.from ? c.from : `${c.from} to ${c.to}`}`, action: `guyDrill:${c.rating}` };
    if (c.blocked !== null) return { ...base, on: false, reason: c.chosen ? `this week's training; ${trainingOff(c.blocked)}` : trainingOff(c.blocked) };
    const kind = c.star ? "Star rating." : "Too small to notice in a game.";
    return { ...base, on: true, note: `${c.chosen ? "This week's training. " : ""}${kind}${c.putsStarOutOfReach ? ` Puts ${view.starThreshold} out of reach this season.` : ""}` };
  });
  const change = { key: String(rows.length + 1), label: "Change your guy", action: "guyChange" };
  return [...rows, changeOff === null ? { ...change, on: true } : { ...change, on: false, reason: changeOff }];
}

/** The line under his countdown, and what happens if he plays the week without choosing. */
export function guyFacts(view: TrainingView, p: TrainingProjectView): string[] {
  const on = p.star.trainingsToGo === 0;
  return [
    `${ratingAt(p.star)}. ${on ? "" : `Star plays start at ${view.starThreshold}. `}Trainings left this season: ${view.trainingsLeft}.`,
    ...(p.ifNotChosen === null ? [] : [`If you don't choose this week, he trains ${ratingLabel(p.ifNotChosen).toLowerCase()}.`]),
  ];
}

/**
 * The top of his screen: the countdown, or while he is hurt how long he is out, and the lines right
 * under it. Healthy, his snaps and that he can't get hurt; hurt, where the countdown stands.
 */
export function guyHead(view: TrainingView, p: TrainingProjectView, health?: TeamHealth): { readonly big: string; readonly under: readonly string[] } {
  const distance = distanceText(p.star, view.starThreshold);
  const hurt = hurtOf(health?.roster, p.playerId);
  if (hurt === undefined) {
    const snaps = snapsLine(health?.roster, p.playerId);
    return { big: distance.replace(/\.$/, ""), under: [...(snaps === null ? [] : [snaps]), ...(health?.guySafe === true ? ["He can't get hurt while he's your guy."] : [])] };
  }
  const still = p.star.trainingsToGo > 0 && p.star.reachable ? `Still ${distance}` : distance;
  return { big: hurtText(hurt), under: [`${still}${hurt.outForSeason ? "" : " He trains again when he's back."}`] };
}

/** The row his screen opens on: this week's drill, else the one he gets if none is chosen, else the first. */
export function defaultDrill(p: TrainingProjectView): number {
  const chosen = p.choices.findIndex((c) => c.chosen);
  return Math.max(0, chosen >= 0 ? chosen : p.choices.findIndex((c) => c.rating === p.ifNotChosen));
}

/**
 * The view, remembering a guy traded away before his first training: the worker names a traded guy
 * from his trainings and the save keeps nothing else of him, so only the view before the trade
 * knows. A reload forgets him and the hub says "Pick your guy".
 */
export function keepTradedAway(was: TrainingView | null, now: TrainingView): TrainingView {
  const guy = was?.project ?? was?.tradedAway ?? null;
  if (now.project !== null || guy === null || now.candidates.some((c) => c.playerId === guy.playerId)) return now;
  return { ...now, tradedAway: { playerId: guy.playerId, name: guy.name } };
}

// ---------------------------------------------------------------- trade

/** The trade screen's warning while he is in the offer; null otherwise. */
export function tradeWarning(view: TrainingView | null, give: readonly string[]): string | null {
  const p = view?.project ?? null;
  return p === null || !give.includes(p.playerId) ? null : `${surname(p.name)} is your guy. If this goes through, you'll pick another.`;
}

// ---------------------------------------------------------------- in his games

/** His roles in the order the short result names them: a play credits him once, for the most it says. */
const CREDIT: readonly (readonly [ParticipantRole, string])[] = [
  ["interceptor", "interception"],
  ["sacker", "sack"],
  ["fumbleForcer", "forced fumble"],
  ["fumbleRecoverer", "fumble recovery"],
  ["receiver", "catch"],
  ["ballCarrier", "run"],
  ["passer", "pass"],
  ["target", "target"],
  ["returner", "return"],
  ["kicker", "kick"],
  ["punter", "punt"],
  ["tackler", "tackle"],
];

/**
 * What follows the short result when the engine credits him: "Okafor catch.", or null. A play a flag
 * wiped out credits nobody, as in the box score.
 */
export function creditText(ev: PlayEvent, p: Pick<TrainingProjectView, "playerId" | "name">, penalties: Readonly<Record<string, { readonly enforcement: string }>>): string | null {
  // A punt or a field goal try with a flag on the return still counts, the tackle on it too. One
  // waiting on a decision has nothing enforced yet, so it counts as it was run.
  const kick = ev.play.kind === "punt" || ev.play.kind === "fieldGoal";
  if (!(kick ? isPendingShowing(ev) || kickStands(ev) : playStood(ev, penalties))) return null;
  const detail = readDetail(ev.play);
  // The engine names the man who made a fair catch the returner; there was no return.
  const fairCatch = detail.class?.startsWith("fairCatch") === true;
  const word = CREDIT.find(([role]) => detail.participants?.[role] === p.playerId && !(fairCatch && role === "returner"));
  if (word === undefined) return null;
  return `${surname(p.name)} ${word[0] === "passer" && ev.play.kind === "sack" ? "sacked" : word[1]}.`;
}

/**
 * Whether this play is the first star play of his the player sees (YG6): the engine made it his
 * standout, no game played earlier had one, and none came before it in this game's log. Read from the
 * log each time, so a reload never fires it twice.
 */
export function firstStarPlay(ev: PlayEvent, events: readonly { readonly t: string }[], gameId: TeamId, p: Pick<TrainingProjectView, "playerId" | "firstStarPlay">): boolean {
  const his = (e: { readonly t: string }): boolean => e.t === "play" && (e as PlayEvent).standout?.player === p.playerId;
  const shown = p.firstStarPlay.shown;
  if (!his(ev) || (shown !== null && shown.gameId !== gameId)) return false;
  return events.find(his) === ev;
}
