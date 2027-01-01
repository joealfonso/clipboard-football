// What the app shows and asks with roster moves off (docs/specs/m6a-screens-build.md, SA1): the hub in
// its eight states, Roster, the player card, Trade, the partner list and Pick your guy, each as its
// ScreenModel, its page as HTML, its status line and the worker requests sent to reach it.
// office-off.before.json is this recording taken before the roster move screens were built
// (office-off.capture.ts); office-off.test.ts takes it again and compares.

import { createHash } from "node:crypto";
import type { FranchiseState } from "@clipboard-football/shared";
import type { FranchiseRequest, ToWorker } from "../src/engine/protocol";
import { FocusTrail } from "../src/ui/overlay";
import type { ScreenModel } from "../src/ui/screens";
import { FakeEl, FakeText } from "./fake-dom";
import { ME, Rig, worker, type Prep } from "./m5-roster-spec-support";

/** An element as HTML: tag, attributes and inline styles in the order they were set, text escaped. */
export function html(n: FakeEl | FakeText): string {
  const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  if (n instanceof FakeText) return esc(n.data);
  const style = Object.entries(n.style).filter(([, v]) => typeof v === "string");
  const attrs = [...n.attrs, ...(style.length === 0 ? [] : [["style", style.map(([k, v]) => `${k}:${v}`).join(";")] as const])];
  return `<${n.tagName}${attrs.map(([k, v]) => ` ${k}="${esc(v)}"`).join("")}>${n.children.map(html).join("")}</${n.tagName}>`;
}

/** The rig with the app's own highlight trail, and every franchise request it sends noted. */
export class OfficeRig extends Rig {
  readonly asked: FranchiseRequest[] = [];
  /** Requests of this op are kept from the worker until release(). */
  holdBack: FranchiseRequest["op"] | null = null;
  private late: ToWorker[] = [];
  /** The hub's row 5 at every render the app asked for. */
  readonly fives: string[] = [];
  constructor(prep: Prep) {
    super(prep);
    const app = this.hh.app as unknown as { client: { send: (m: ToWorker) => void }; screenTrail: unknown };
    const { send } = app.client;
    app.client = {
      send: (m) => {
        if (m.t === "franchise") this.asked.push(structuredClone(m.req));
        if (m.t === "franchise" && m.req.op === this.holdBack) this.late.push(m);
        else send(m);
      },
    };
    this.release = (): void => {
      this.holdBack = null;
      for (const m of this.late.splice(0)) send(m);
    };
    app.screenTrail = new FocusTrail();
    (this.hh.app as unknown as { render: () => void }).render = () => {
      if (this.top.id === "hub") this.fives.push(this.rows().find((r) => r.key === "5")?.label ?? "");
    };
  }
  readonly release: () => void;
  get highlight(): number {
    return this.hh.app["highlight"] as unknown as number;
  }
  /** The requests sent since the last call. */
  sent(): FranchiseRequest[] {
    return this.asked.splice(0);
  }
  html(): string {
    return html(this.frame());
  }
}

export interface Step {
  readonly step: string;
  readonly model: ScreenModel;
  readonly status: string;
  readonly text: string;
  /** The page's HTML, hashed: `text` and `model` say most of what changed when it differs. */
  readonly html: string;
  /** The requests, `load` by name only. */
  readonly sent: readonly unknown[];
}

/** One franchise with the switch off through its season. `page` sees each page's HTML. */
export async function recordOff(prep: Prep, drafted: FranchiseState, page: (step: string, html: string) => void = () => undefined): Promise<Step[]> {
  const out: Step[] = [];
  let r = new OfficeRig(prep);
  const note = (step: string): void => {
    const markup = r.html();
    page(step, markup);
    out.push({
      step,
      model: structuredClone(r.hh.call<ScreenModel>("screenModel")),
      status: r.status,
      text: r.text(),
      html: createHash("sha256").update(markup).digest("hex"),
      sent: r.sent().map((q) => (q.op === "load" ? { op: q.op } : q)),
    });
  };
  const open = async (save: FranchiseState): Promise<void> => {
    r = new OfficeRig(prep);
    await r.load(save);
  };
  const press = async (step: string, ...keys: string[]): Promise<void> => {
    for (const k of keys) await r.key(k);
    note(step);
  };

  // A new franchise from the setup screen, its seed fixed: the create request, and the draft room it opens.
  r.hh.call("openFranchiseSetup");
  await r.settle();
  Object.assign((r.top as unknown as { f: object }).f, { seed: drafted.seed, team: drafted.teams.find((t) => t.id === ME) });
  r.sent();
  await press("start the draft", String(r.rows().find((x) => x.action === "startDraft")?.key));

  // Continue: the hub before any reply, then with the week's game ahead.
  r = new OfficeRig(prep);
  r.fs.handle({ op: "load", save: structuredClone(drafted) });
  r.hh.call("storeFranchise", structuredClone(drafted));
  r.hh.call("openHub");
  note("hub, loading");
  await r.settle();
  note("hub, game");
  await press("roster", "3");
  await press("roster, defense", "1");
  await press("player card", "Enter");
  await press("player card, next man, C pressed", "ArrowRight", "c");
  await press("player card, moved up", "m");
  await press("roster again", "Escape");
  await press("hub from the roster", "Escape");
  await press("partner list", "5");
  await press("trade", "Enter");
  await press("trade, one for one", "Enter", "Tab", "Enter");
  await press("trade, two for one", "ArrowDown", "Enter");
  await press("trade, C pressed", "c");
  await press("hub from trade", "Escape");
  await press("pick your guy", "6");
  await press("pick your guy, full roster", String(r.rows().findIndex((x) => x.action === "guyRoster") + 1));
  await press("hub with your guy", "Escape", "1");

  // His game started, then left.
  const w = worker(prep, drafted);
  w.want({ op: "startUserGame" }, "userGame");
  await open(structuredClone(w.state));
  note("hub, inProgress");
  await press("trades pressed, inProgress", "5");
  w.want({ op: "abandonUserGame" }, "season");
  const mine = w.state.season.schedule.find((g) => g.week === 1 && (g.home === ME || g.away === ME)) as { id: string };
  w.want({ op: "simGame", gameId: mine.id }, "sim");
  await open(structuredClone(w.state));
  note("hub, ownFinal");
  const played = new Set(w.state.season.schedule.filter((g) => g.home === ME || g.away === ME).map((g) => g.week));
  w.want({ op: "simTo", week: [...Array(18).keys()].map((i) => i + 1).find((n) => !played.has(n)) as number }, "sim");
  await open(structuredClone(w.state));
  note("hub, bye");

  // The playoffs, as the best seed, as a team that is out, and when it is over.
  w.want({ op: "simTo", week: 19 }, "sim");
  const seeds = w.want({ op: "standings" }, "standings").standings.conferences[0] as { seeds: readonly { teamId: string }[]; order: readonly { teamId: string }[] };
  const as = (userTeam: string): FranchiseState => {
    const s = structuredClone(w.state);
    return { ...s, settings: { ...s.settings, userTeam } };
  };
  await open(as((seeds.seeds[0] as { teamId: string }).teamId));
  note("hub, firstRoundBye");
  await open(as((seeds.order.at(-1) as { teamId: string }).teamId));
  note("hub, out");
  await press("trades pressed, out", "5");
  w.want({ op: "simTo", week: 23 }, "sim");
  await open(structuredClone(w.state));
  note("hub, complete");
  await press("trades pressed, complete", "5");
  await press("roster, complete", "3");
  await press("player card, complete", "Enter");
  return out;
}
