// The depth chart, snaps and injuries in words (docs/specs/m5-rosters-design.md): what Roster, the
// player card, Trade, the hub, week results, your guy's screens and the calling screen say. Every
// fact comes from the worker (protocol RosterFacts, TeamHealth, the sim's InjuryNotice); this file
// only words it. Pure: no DOM, no sim. No line names a body part or links stamina to a result (RD8).

import type { HurtPlayer, InjuryNotice, PlayerView, Position } from "@clipboard-football/shared";
import type { GameHealth, RosterFacts, TeamHealth } from "../engine/protocol";
import type { GameEvent, PlayEvent, Team } from "../engine/types";
import { depthLabel, positionName, positionPlural, positionTitle, shortName } from "./draftRoom";
import { ordinal } from "./franchiseMenu";

type Facts = RosterFacts | null | undefined;

// ---------------------------------------------------------------- who is out

export function hurtOf(facts: Facts, playerId: string): HurtPlayer | undefined {
  return facts?.hurt.find((h) => h.playerId === playerId);
}

type Absence = Pick<HurtPlayer, "gamesLeft" | "outForSeason">;

/** "Out 3 games", "Out 1 game", "Out for the season". */
export function outText(h: Absence): string {
  return h.outForSeason ? "Out for the season" : `Out ${h.gamesLeft} ${h.gamesLeft === 1 ? "game" : "games"}`;
}

/** What a hurt man's line says: "Plays hurt" when too few are healthy, else how long he is out. */
export function hurtText(h: HurtPlayer): string {
  return h.playsHurt ? "Plays hurt" : outText(h);
}

// ---------------------------------------------------------------- Depth and Snaps

/** The men at a position who can play, in depth order: a hurt man keeps his place in the order and the next one plays. */
const canPlay = (players: readonly PlayerView[], facts: Facts): PlayerView[] => players.filter((p) => hurtOf(facts, p.id) === undefined);

/** The Depth column: "1st", "2nd" among the men who can play, or why he can't. With no depth chart in the franchise it is F9's old wording. */
export function depthText(players: readonly PlayerView[], i: number, min: number, facts: Facts): string {
  const p = players[i] as PlayerView;
  const hurt = hurtOf(facts, p.id);
  if (hurt !== undefined) return hurtText(hurt);
  return facts?.depth === true ? ordinal(canPlay(players, facts).indexOf(p) + 1) : depthLabel(i, min);
}

/** The line that carries "Your order" at a position the user has ordered: the first man who can play, else the first. */
export function orderTagAt(players: readonly PlayerView[], position: Position, facts: Facts): string | null {
  if (facts?.order?.byUser.includes(position) !== true) return null;
  return (canPlay(players, facts)[0] ?? players[0])?.id ?? null;
}

/** An expected share to the nearest 5% (RD4). */
export const snapPercent = (share: number): string => `${Math.round(share * 20) * 5}%`;

/** The Snaps cell: empty for a kicker or punter, who plays none of these snaps, and for a man who is out. */
export function snapsCell(facts: Facts, playerId: string): string {
  const share = facts?.snaps?.[playerId];
  const hurt = hurtOf(facts, playerId);
  return share === undefined || share === null || (hurt !== undefined && !hurt.playsHurt) ? "" : snapPercent(share);
}

/** A man who has to play hurt but whose share rounds to nothing: only a rare formation or a kick brings him in. */
function hardlyPlays(facts: Facts, playerId: string): boolean {
  return hurtOf(facts, playerId)?.playsHurt === true && snapsCell(facts, playerId) === "0%";
}

/** "Plays about 65% of snaps", or null where the Snaps cell is empty and for a man who plays hurt and hardly plays. */
export function snapsLine(facts: Facts, playerId: string): string | null {
  if (hardlyPlays(facts, playerId)) return null;
  const cell = snapsCell(facts, playerId);
  return cell === "" ? null : `Plays about ${cell} of snaps`;
}

export const SNAPS_HELP = "Snaps: about how much he'll play.";
export const STAMINA_HELP = "Higher stamina keeps him on the field longer.";

// ---------------------------------------------------------------- Move up and Automatic

export interface OrderKeys {
  /** Why Move up is off, or null. */
  readonly move: string | null;
  readonly auto: string | null;
}

/** Whether M and A are drawn for this team, and why each is off. Null: not drawn (another team, the draft, or no depth chart in the franchise). */
export function orderKeys(facts: Facts, players: readonly PlayerView[], at: PlayerView | undefined): OrderKeys | null {
  const order = facts?.order;
  if (order === undefined) return null;
  const shut = order.closed === "gameInProgress" ? "finish or quit your game first" : order.closed === "seasonOver" ? "your season is over" : at === undefined ? "no players" : null;
  if (shut !== null || at === undefined) return { move: shut, auto: shut };
  return {
    move: players.length < 2 ? `no one else at ${at.position}` : players[0]?.id === at.id ? "already first" : null,
    auto: order.byUser.includes(at.position) ? null : "already automatic",
  };
}

/** While the roster is on its way both keys are off. */
export const ORDER_LOADING: OrderKeys = { move: "loading the roster", auto: "loading the roster" };

/** The status line at rest: whose order the position is in, or that he has to play hurt. `touch`: it names the button, not its key. */
export function orderNote(facts: Facts, players: readonly PlayerView[], at: PlayerView | undefined, min: number, touch = false): string {
  if (at === undefined) return "";
  if (hurtOf(facts, at.id)?.playsHurt === true) return playsHurtNote(at.position, canPlay(players, facts).length, min, !hardlyPlays(facts, at.id), facts?.order !== undefined);
  if (facts?.order === undefined) return "";
  return facts.order.byUser.includes(at.position) ? `${at.position}: your order. ${touch ? "Automatic goes back to best overall first." : "A goes back to automatic."}` : automaticText(at.position);
}

/** What Automatic says once it is done, and the status line of a position nobody has touched. */
export const automaticText = (position: Position): string => `${position}: automatic, best overall first.`;

/** "Only 2 healthy safeties, and 3 play. He plays below his ratings.", or for a man who is there to fill in, "... and we need 3. He's the backup." `ours`: the user's own team. */
function playsHurtNote(position: Position, healthy: number, needed: number, plays: boolean, ours: boolean): string {
  const word = healthy === 1 ? positionName(position) : positionPlural(position);
  const only = `${healthy === 0 ? "No" : `Only ${healthy}`} healthy ${word}, and`;
  if (!plays) return `${only} ${ours ? "we" : "they"} need ${needed}. He's the backup.`;
  return `${only} ${needed} ${needed === 1 ? "plays" : "play"}. He plays below his ratings.`;
}

/** What Move up did: "J. Smith is now 1st at RB. T. Nash is 2nd.", or that nothing changes while one of the two is hurt. */
export function movedText(players: readonly PlayerView[], facts: Facts, playerId: string): string {
  const i = players.findIndex((p) => p.id === playerId);
  const me = players[i];
  const passed = players[i + 1];
  if (me === undefined || passed === undefined) return "";
  const hurt = [me, passed].find((p) => hurtOf(facts, p.id) !== undefined);
  if (hurt !== undefined) return `No change until ${shortName(hurt.name)} is back.`;
  const place = canPlay(players, facts).indexOf(me) + 1;
  return `${shortName(me.name)} is now ${ordinal(place)} at ${me.position}. ${shortName(passed.name)} is ${ordinal(place + 1)}.`;
}

// ---------------------------------------------------------------- the hub and week results

/** The hub's Roster note: "3 out, 1 starter", "1 plays hurt, 2 out"; null when everyone is healthy. */
export function rosterNote(health: TeamHealth | undefined): string | null {
  const hurt = health?.roster.hurt ?? [];
  const playing = hurt.filter((h) => h.playsHurt).length;
  const out = hurt.length - playing;
  if (hurt.length === 0) return null;
  if (playing > 0) return [`${playing} ${playing === 1 ? "plays" : "play"} hurt`, ...(out === 0 ? [] : [`${out} out`])].join(", ");
  const starters = health?.startersOut ?? 0;
  return [`${out} out`, ...(starters === 0 ? [] : [`${starters} ${starters === 1 ? "starter" : "starters"}`])].join(", ");
}

const lower = (s: string): string => `${s.charAt(0).toLowerCase()}${s.slice(1)}`;

/** How many hurt men week results name before the count of the rest. */
const NAMED = 2;

/** Week results' lines: "Hurt: A. Cole, RB, out 3 games. J. Dane, CB, out 1 game. 2 more on your roster.", "Back: T. Ruiz, S." */
export function gameHurtLines(game: GameHealth | null | undefined): string[] {
  if (game === null || game === undefined) return [];
  const rest = game.hurt.length - NAMED;
  return [
    ...(game.hurt.length === 0 ? [] : [`Hurt: ${game.hurt.slice(0, NAMED).map((h) => `${shortName(h.name)}, ${h.position}, ${lower(hurtText(h))}.`).join(" ")}${rest > 0 ? ` ${rest} more on your roster.` : ""}`]),
    ...(game.back.length === 0 ? [] : [`Back: ${game.back.map((b) => `${shortName(b.name)}, ${b.position}.`).join(" ")}`]),
  ];
}

// ---------------------------------------------------------------- trade

/** A hurt man in the offer: "A. Cole, RB 84. Out 3 games. Worth less until he's back." His games out, whatever his own team needs of him. */
export function offerHurtText(p: PlayerView, h: Absence): string {
  return `${shortName(p.name)}, ${p.position} ${p.overall}. ${outText(h)}. ${h.outForSeason ? "Worth nothing this season." : "Worth less until he's back."}`;
}

// ---------------------------------------------------------------- in the game

/** The one player in a franchise game who goes by his name (RD6), or null. */
export type Named = { readonly playerId: string; readonly surname: string } | null;

type Man = { readonly playerId: string; readonly number: number };

/** The notices that still say something: a man hurt and back again since is dropped, and the other side's returns are never told. */
function news(notices: readonly InjuryNotice[], side: Team, human: Team): { readonly hurt: readonly InjuryNotice[]; readonly back: readonly InjuryNotice[] } {
  const mine = notices.filter((n) => n.side === side);
  const returned = (n: InjuryNotice): boolean => mine.some((b) => b.kind === "back" && b.play > n.play && b.cameIn?.playerId === n.left?.playerId);
  const hurt = mine.filter((n) => n.kind === "hurt" && !returned(n));
  const gone = new Set(mine.filter((n) => n.kind === "hurt").map((n) => n.left?.playerId));
  return { hurt, back: side !== human ? [] : mine.filter((n) => n.kind === "back" && !gone.has(n.cameIn?.playerId)) };
}

const andList = (xs: readonly string[]): string => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1] as string}`);

/**
 * The line under the last result, one per team, yours first: "RB 22 is hurt. RB 31 is in.", "Their
 * CB 24 is hurt. CB 30 is in.", "RB 22 is back in.", or with several hurt "RB 22 and OL 71 are hurt.
 * Details has the rest." `spoken` says the positions in full, for screen readers.
 */
export function injuryLines(notices: readonly InjuryNotice[], human: Team, guy: Named, spoken = false): string[] {
  const line = (side: Team): string => {
    const { hurt, back } = news(notices, side, human);
    const their = side === human ? "" : "Their ";
    const man = (n: InjuryNotice, m: Man, first: boolean): string => {
      if (m.playerId === guy?.playerId) return guy.surname;
      return `${!spoken ? n.position : first ? positionTitle(n.position) : positionName(n.position)} ${m.number}`;
    };
    const left = hurt.map((n, i) => (n.left === null ? "" : man(n, n.left, i === 0 && their === "")));
    if (hurt.length > 1) return `${their}${andList(left)} are hurt. Details has the rest.`;
    const n = hurt[0];
    return [
      ...(n === undefined ? [] : [`${their}${left[0] ?? ""} is hurt.`, ...(n.cameIn === null ? [] : [`${man(n, n.cameIn, true)} is in.`])]),
      ...back.map((b) => (b.cameIn === null ? "" : `${man(b, b.cameIn, true)} is back in.`)),
    ].join(" ");
  };
  return ([human, human === "home" ? "away" : "home"] as const).map(line).filter((l) => l !== "");
}

/**
 * The sim's shortest recovery (`returnDeadBalls` in data/franchise/roster-play.json), counted in plays
 * from a man's own latest injury. A man who plays hurt never gets a "back" notice: until this many
 * plays have followed his injury he is surely still hurt, after it he may not be, and the line about
 * him goes. A man out since before kickoff misses the whole game, so his stays.
 */
const PLAYS_HURT_FOR = 4;

/** Your own quarterback's notices: they have a line of their own (docs/specs/m5-qb-injury.md). */
const ownQb = (n: InjuryNotice, human: Team): boolean => n.side === human && n.position === "QB";

/** Whose game it is, who goes by his name, and your players who were already out at kickoff, by id. */
export interface QbLineFor {
  readonly human: Team;
  readonly guy: Named;
  readonly outBefore: ReadonlySet<string>;
}

interface PlaysHurt {
  readonly man: Man;
  /** The play of his own latest injury, or null when he has been out since before kickoff. */
  readonly since: number | null;
}

interface QbWalk {
  /** The men in the order they came in, the starter first; the first who isn't out is playing. */
  readonly order: readonly Man[];
  readonly out: ReadonlySet<string>;
  /** The latest notice, when it left nobody healthy. */
  readonly now: InjuryNotice | null;
  /** Each notice that left nobody healthy, and who plays hurt after it. */
  readonly playsHurt: ReadonlyMap<InjuryNotice, PlaysHurt>;
}

function walkQbs(notices: readonly InjuryNotice[], { human, outBefore }: QbLineFor): QbWalk {
  let order: Man[] = [];
  const out = new Set(outBefore);
  const hurtAt = new Map<string, number>();
  const playsHurt = new Map<InjuryNotice, PlaysHurt>();
  let now: InjuryNotice | null = null;
  const joins = (m: Man): void => {
    if (!order.some((x) => x.playerId === m.playerId)) order.push(m);
  };
  // The list puts a play's injuries before its returns; the man who came back is there for the next snap.
  const mine = notices.filter((n) => ownQb(n, human)).sort((a, b) => a.play - b.play || Number(a.kind === "hurt") - Number(b.kind === "hurt"));
  for (const n of mine) {
    // Whatever it says, it is newer than a man playing hurt.
    now = null;
    if (n.kind === "back") {
      if (n.cameIn !== null) out.delete(n.cameIn.playerId);
      continue;
    }
    if (n.left === null) continue;
    joins(n.left);
    out.add(n.left.playerId);
    hurtAt.set(n.left.playerId, n.play);
    if (n.cameIn !== null && !out.has(n.cameIn.playerId)) {
      joins(n.cameIn);
      continue;
    }
    // Nobody healthy: he plays hurt, and who was ahead of him is forgotten.
    const man = n.cameIn ?? n.left;
    const before = outBefore.has(man.playerId);
    playsHurt.set(n, { man, since: before ? null : (hurtAt.get(man.playerId) ?? n.play) });
    now = n;
    order = [];
    if (!before) out.delete(man.playerId);
  }
  return { order, out, now, playsHurt };
}

/**
 * The big line while your quarterback is out (docs/specs/m5-qb-injury.md), or null: "Your QB is hurt.
 * QB 8 is in.", "Your top 2 QBs are hurt. QB 5 is in.", "No healthy QB is left. QB 12 plays hurt."
 * `notices` and `events` are the whole game's so far, so a reload says the same; `unseen` are the
 * notices no waiting screen has shown before this one.
 */
export function qbHurtLine(notices: readonly InjuryNotice[], events: readonly GameEvent[], o: QbLineFor & { readonly unseen: readonly InjuryNotice[] }): string | null {
  const { order, out, now, playsHurt } = walkQbs(notices, o);
  const name = (m: Man): string => (m.playerId === o.guy?.playerId ? o.guy.surname : `QB ${m.number}`);
  const hurt = now === null ? undefined : playsHurt.get(now);
  if (now !== null && hurt !== undefined) {
    const { man, since } = hurt;
    const still = since === null || events.filter((e, i) => e.t === "play" && i > since).length < PLAYS_HURT_FOR;
    return still || o.unseen.includes(now) ? `No healthy QB is left. ${name(man)} plays hurt.` : null;
  }
  const ahead = order.findIndex((m) => !out.has(m.playerId));
  if (ahead < 1) return null;
  return `${ahead === 1 ? "Your QB is hurt." : `Your top ${ahead} QBs are hurt.`} ${name(order[ahead] as Man)} is in.`;
}

/** The injury line's notices while the big line is up: your quarterbacks' are in that one. */
export const withoutOwnQb = (notices: readonly InjuryNotice[], human: Team): InjuryNotice[] => notices.filter((n) => !ownQb(n, human));

/**
 * What the live message says of some notices while the big line is up: your quarterbacks' first, each
 * in the injury line's words ("Quarterback 12 is hurt. Quarterback 8 is in."), then the rest. `all`:
 * the game's so far.
 */
export function qbHurtWords(notices: readonly InjuryNotice[], all: readonly InjuryNotice[], o: QbLineFor): string {
  const { human, guy } = o;
  const { playsHurt } = walkQbs(all, o);
  const { hurt, back } = news(notices.filter((n) => ownQb(n, human)), human, human);
  const qbs = [...hurt, ...back].flatMap((n) => {
    const man = playsHurt.get(n)?.man;
    if (man === undefined) return injuryLines([n], human, guy, true);
    return [...injuryLines([{ ...n, cameIn: null }], human, guy, true), `No healthy quarterback is left. ${man.playerId === guy?.playerId ? guy.surname : `${positionTitle("QB")} ${man.number}`} plays hurt.`];
  });
  return [...qbs, ...injuryLines(withoutOwnQb(notices, human), human, guy, true)].join(" ");
}

/** Details and the game log, with names: "#22 A. Cole is hurt. #31 T. Nash is in." Returns too, both sides. */
export function injuryDetail(notices: readonly InjuryNotice[], ref: (playerId: string) => string | undefined): string[] {
  return notices.flatMap((n) => {
    const left = n.left === null ? undefined : ref(n.left.playerId);
    const cameIn = n.cameIn === null ? undefined : ref(n.cameIn.playerId);
    if (n.kind === "back") return cameIn === undefined ? [] : [`${cameIn} is back in.`];
    return left === undefined ? [] : [`${left} is hurt.${cameIn === undefined ? "" : ` ${cameIn} is in.`}`];
  });
}

const LINE_UPS: ReadonlySet<string> = new Set(["punt", "fieldGoal", "extraPoint", "kneel", "spike"]);

/**
 * The notices a resumed game opens with: those since the last call he made himself. Everything after
 * the play before that call has not been on a screen that stopped, by his settings now (`autoAdvance`,
 * defense on Auto): the save doesn't keep which screens he saw.
 */
export function unseenNotices(notices: readonly InjuryNotice[], events: readonly GameEvent[], o: { readonly human: Team; readonly autoAdvance: boolean; readonly autoDefense: boolean }): InjuryNotice[] {
  const skipped = (e: PlayEvent): boolean => {
    if (e.before.possession === o.human) return false;
    return o.autoDefense || (o.autoAdvance && (e.play.kind === "kickoff" || e.play.kind === "onsideKick" || LINE_UPS.has(e.offense.call)));
  };
  let from = events.length;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i] as GameEvent;
    if (e.t !== "play") continue;
    from = i;
    if (!skipped(e)) break;
  }
  return notices.filter((n) => n.play >= from);
}
