// The phone draft room for tests: a real franchise session behind the App, on the fake DOM.

import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseRequest, ToWorker } from "../src/engine/protocol";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

type Any = Record<string, unknown>;

/** A franchise in its draft room (slot 6, seed 2026, on the clock), the App on a phone of this size in touch mode. */
export function phoneDraft(w: number, hgt: number) {
  installFakeDom(w, hgt);
  (globalThis as Any)["document"] = { ...(globalThis as unknown as { document: object }).document, documentElement: new FakeEl("html") };
  (globalThis as Any)["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" });
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human });
  const app = hh.app as unknown as Any & { fr: { room: Any; record: unknown } };
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  const fs = new FranchiseSession(prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64)), (m) => hh.call("onWorker", structuredClone(m)));
  const small = new FakeEl("div");
  small.append(new FakeEl("p"));
  Object.assign(app, {
    game: null,
    stack: [{ id: "title" }],
    client: { send: (m: ToWorker) => (m.t === "franchise" ? queue.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req }) : 0) },
    storage: false,
    hasSave: false,
    checking: false,
    render: () => undefined,
    renderStatus: () => undefined,
    screenTrail: { open: () => undefined, close: () => 0 },
    insetProbe: undefined,
    animator: { redraw: () => undefined, cameraY: () => 0 },
    inputMode: "touch",
    pressed: null,
  });
  (app["root"] as Any)["small"] = small;
  hh.call("onResize");
  const pump = (): void => {
    for (let q = queue.shift(); q !== undefined; q = queue.shift()) fs.handle(structuredClone(q.req), q.id);
  };
  const key = (k: string): void => {
    hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    pump();
  };
  app.fr.record = null;
  key("3");
  const f = ((app["stack"] as Any[]).at(-1) as { f: Any }).f;
  f["seed"] = 2026;
  hh.call("frSend", { op: "teams", seed: 2026 }, "setupTeams");
  pump();
  f["slot"] = 6;
  key("4");
  const frame = (): FakeEl => hh.call<FakeEl>("draftFrame", (app["stack"] as Any[]).at(-1));
  return { hh, app, pump, key, frame, top: () => (app["stack"] as { id: string }[]).at(-1) as { id: string }, room: () => app.fr.room as Any & { sel: number; tab?: string; detailUp?: boolean } };
}

export type PhoneDraft = ReturnType<typeof phoneDraft>;
