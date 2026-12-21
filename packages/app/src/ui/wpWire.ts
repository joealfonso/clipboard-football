// The win probability chart's messages across the worker boundary (docs/specs/m3-win-probability.md,
// Data contract and Franchise; docs/specs/m3-win-probability-chart.md, States). Every name the UI
// side expects is in WP_WIRE, here and nowhere else, so the worker side can be lined up with it in
// one place. The worker computes and stores the series; the UI only reads what it is handed.
//
// engine/protocol.ts types the same three messages and engine/messages.ts checks their outline; the
// readers here take `unknown` and keep the chart's own shape check (wpchart.ts checkSeries).

import type { WinProbabilityReply, WpUnavailableReason } from "@clipboard-football/shared";
import type { FranchiseRequest } from "../engine/protocol";

export const WP_WIRE = {
  /**
   * Worker to UI, quick play: `{ t: "winProbability", seed, reply }`, pushed when a quick game becomes
   * final (and again when Continue reopens a finished game). `seed` is the game's matchup seed.
   */
  quickPush: "winProbability",
  /** UI to worker, a franchise request: `{ op: "gameWinProbability", gameId }`, the stored series of one final game. */
  franchiseRead: "gameWinProbability",
  /**
   * Worker to UI, its franchise reply: `{ op: "winProbability", gameId, reply }`. A typed
   * `{ op: "error", request: "gameWinProbability", ... }` in its place reads as unavailable.
   */
  franchiseReply: "winProbability",
} as const;

export interface WpQuickPush {
  readonly t: typeof WP_WIRE.quickPush;
  readonly seed: number;
  readonly reply: WinProbabilityReply;
}

export interface WpFranchiseRead {
  readonly op: typeof WP_WIRE.franchiseRead;
  readonly gameId: string;
}

export interface WpFranchiseReply {
  readonly op: typeof WP_WIRE.franchiseReply;
  readonly gameId: string;
  readonly reply: WinProbabilityReply;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The franchise read for one game. */
export function wpReadRequest(gameId: string): FranchiseRequest & WpFranchiseRead {
  return { op: WP_WIRE.franchiseRead, gameId };
}

/**
 * Whether a reply has the outline of a series or a reason. Only the outline: checkSeries (wpchart.ts)
 * checks every point against the contract and shows Unavailable for anything malformed.
 */
function isReply(v: unknown): v is WinProbabilityReply {
  return isObj(v) && (typeof v["unavailable"] === "string" || Array.isArray(v["points"]));
}

/** A worker message that is the quick game's push, or null. */
export function asWpQuickPush(m: unknown): WpQuickPush | null {
  return isObj(m) && m["t"] === WP_WIRE.quickPush && Number.isSafeInteger(m["seed"]) && isReply(m["reply"]) ? (m as unknown as WpQuickPush) : null;
}

/**
 * A franchise reply to the read: the series or why there is none. A typed error, or any reply that is
 * not the read's, is unavailable for no stated reason (the chart's generic line).
 */
export function wpFranchiseAnswer(res: unknown): WinProbabilityReply {
  if (isObj(res) && res["op"] === WP_WIRE.franchiseReply && isReply(res["reply"])) return res["reply"];
  const reason: WpUnavailableReason = isObj(res) && res["op"] === "error" && isObj(res["error"]) && res["error"]["code"] === "noFranchise" ? "noFranchise" : "unknownGame";
  return { unavailable: reason };
}
