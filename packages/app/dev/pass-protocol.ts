// Live deep pass prototype viewer (dev only): the messages between the page and its worker.

import type { LivePassRecord, LivePassRun, PassFormation } from "../../sim/src/live/pass/types";

export interface PassRequest {
  readonly seed: number;
  readonly formation: PassFormation;
  readonly preset: string;
  readonly yardLine100: number;
  readonly down: number;
  readonly distance: number;
  /** The offense's and the defense's generated team seeds. */
  readonly teams: readonly [number, number];
}

export type PassReply =
  | { readonly ok: true; readonly request: PassRequest; readonly record: LivePassRecord; readonly why: string; readonly outcome: LivePassRun["outcome"]; readonly endState: LivePassRun["endState"]; readonly yards: number }
  | { readonly ok: false; readonly request: PassRequest; readonly message: string };

export type PassReady = { readonly ready: true } | { readonly ready: false; readonly message: string };
