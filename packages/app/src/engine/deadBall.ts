// One timeout a dead ball, dropped ones included. A timeout called with the clock running lets the clock
// run first; when that reaches the two-minute warning or the end of the 1st or 3rd quarter the sim drops
// the timeout uncharged, asks the offense again with timeout still legal, and throws on a second one.
// The app's sessions come through here, so the option is off on that request for the screen, for the
// coach and for the sim's own check of the answer, which refuses it as it does any option that is off.

import { answerSession as simAnswer, replaySession as simReplay, startSession as simStart, type AnswerResult, type Session } from "@clipboard-football/sim";
import type { DecisionRequest } from "./types";

/** Whether the pending request's dead ball has had its timeout call, charged or dropped. `pending` holds the answers since the last snap. */
export function timeoutAsked(s: Pick<Session, "request" | "pending">): boolean {
  return s.request?.kind === "offenseCall" && s.pending.some((path) => path.at(-1) === "timeout");
}

/** The session with timeout off on a request whose dead ball has had one. */
function offered(s: Session): Session {
  if (s.request === null || !timeoutAsked(s)) return s;
  const screens = s.request.screens.map((x) => ({ ...x, options: x.options.map((o) => (o.id === "timeout" && o.legal ? { id: o.id, legal: false, reason: "timeoutTaken" as const } : o)) }));
  return { ...s, request: { ...s.request, screens } as DecisionRequest };
}

export const startSession = (...a: Parameters<typeof simStart>): Session => offered(simStart(...a));

export const replaySession = (...a: Parameters<typeof simReplay>): Session => offered(simReplay(...a));

export function answerSession(...a: Parameters<typeof simAnswer>): AnswerResult {
  const r = simAnswer(...a);
  return r.ok ? { ok: true, session: offered(r.session) } : r;
}
