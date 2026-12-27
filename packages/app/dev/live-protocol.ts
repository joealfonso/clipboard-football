// Live play spike viewer (dev only): the messages between the dev page and its worker. The page
// sees the sim only through these: the request it sends and the record that comes back.

import type { LiveEndState, LiveFormation, LiveRecord } from "../../sim/src/live/types";

export interface LiveRequest {
  readonly seed: number;
  readonly formation: LiveFormation;
  readonly preset: string;
  readonly yardLine100: number;
  readonly down: number;
  readonly distance: number;
  /** The offense's and the defense's generated team seeds. Left out: the page's own pair (TEAM_SEED and the next). */
  readonly teams?: readonly [number, number];
}

export type LiveReply =
  | { readonly ok: true; readonly request: LiveRequest; readonly teamSeed: number; readonly record: LiveRecord; readonly why: string; readonly yards: number; readonly endState: LiveEndState; readonly tickCapped: boolean }
  | { readonly ok: false; readonly request: LiveRequest | null; readonly message: string };

/** What the worker posts once its data is loaded, or when it fails to load. */
export type LiveReady = { readonly ready: true; readonly formations: readonly LiveFormation[]; readonly presets: readonly string[]; readonly teamSeed: number } | { readonly ready: false; readonly message: string };
