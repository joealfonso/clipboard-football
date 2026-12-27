// The UI thread's handle on the sim worker. Says "Working..." when a reply takes over 300 ms
// (no fake delays anywhere), and turns a worker crash into a sim error.

import { isFromWorker } from "./messages";
import type { FromWorker, ToWorker } from "./protocol";

export const SLOW_MS = 300;

export class SimClient {
  private readonly worker: Worker;
  private slowTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly onMessage: (m: FromWorker) => void,
    private readonly onSlow: (slow: boolean) => void,
  ) {
    this.worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e: MessageEvent<unknown>) => {
      const m = e.data;
      if (!isFromWorker(m)) {
        // Advice that can't be read costs the picks for that snap, never the game. With no seq to say
        // which snap it was for, nobody hears of it: Home's own wait runs out, and no other snap's picks change.
        const { t, seq } = (m ?? {}) as { readonly t?: unknown; readonly seq?: unknown };
        if (t === "recommendation") {
          const known = Number.isSafeInteger(seq);
          console.warn(known ? `The advice on request ${String(seq)} is malformed.` : "Malformed advice, for no request it names.");
          if (known) this.onMessage({ t, seq: seq as number, recommendation: null });
          return;
        }
        this.settle();
        this.onMessage({ t: "simError", error: { name: "WorkerError", message: "the sim worker sent a malformed message", seed: null, playCount: null } });
        return;
      }
      if (m.t !== "progress" && m.t !== "recommendation") this.settle();
      this.onMessage(m);
    };
    this.worker.onerror = (e) => {
      this.settle();
      this.onMessage({ t: "simError", error: { name: "WorkerError", message: e.message || "the sim worker stopped", seed: null, playCount: null } });
    };
    this.worker.onmessageerror = () => {
      this.settle();
      this.onMessage({ t: "simError", error: { name: "WorkerError", message: "a worker message could not be read", seed: null, playCount: null } });
    };
  }

  send(m: ToWorker): void {
    // Nothing waits for advice, so asking for it is never "Working...".
    if (this.slowTimer === null && m.t !== "init" && m.t !== "recommend") this.slowTimer = setTimeout(() => this.onSlow(true), SLOW_MS);
    this.worker.postMessage(m);
  }

  private settle(): void {
    if (this.slowTimer !== null) clearTimeout(this.slowTimer);
    this.slowTimer = null;
    this.onSlow(false);
  }
}
