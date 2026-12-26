// Shared by the m5-roster-*.spec.test.ts files: a franchise worker, the App over it on the fake DOM,
// and fixtures made by changing the injury rates (none, or many) in a copy of the franchise data.

import type { FranchiseData, FranchiseState, PlayerInjury, Position, TeamSummary } from "@clipboard-football/shared";
import { expect } from "vitest";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import type { ScreenModel, ScreenRow } from "../src/ui/screens";
import { FakeEl, appHarness } from "./fake-dom";
import { simGame } from "./sim-games";

export const ME = "T00";
export const data: FranchiseData = loadFranchise();
export const prepare = (d: FranchiseData = data): ReturnType<typeof prepareFranchise> => prepareFranchise({ ok: true, data: d, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
export type Prep = ReturnType<typeof prepareFranchise>;

/** The same data with every position's injury rate times `factor` (0: nobody is ever hurt). */
export function withInjuryRate(factor: number): FranchiseData {
  const d = structuredClone(data) as unknown as { injuryRates: { positions: Record<string, { injuriesPer1000Snaps: number }> } };
  for (const p of Object.values(d.injuryRates.positions)) p.injuriesPer1000Snaps *= factor;
  return d as unknown as FranchiseData;
}

export type Reply<O extends FranchiseReply["op"]> = Extract<FranchiseReply, { op: O }>;
export interface Worker {
  readonly fs: FranchiseSession;
  want<O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O): Reply<O>;
  readonly state: FranchiseState;
}

export function worker(prep: Prep, save?: FranchiseState): Worker {
  const out: FromWorker[] = [];
  const fs = new FranchiseSession(prep, (m) => void out.push(structuredClone(m)));
  const want = <O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O): Reply<O> => {
    fs.handle(structuredClone(req));
    const m = out.pop();
    if (m?.t !== "franchise" || m.res.op !== op) throw new Error(`${req.op}: ${JSON.stringify(m).slice(0, 300)}`);
    return m.res as Reply<O>;
  };
  if (save !== undefined) want({ op: "load", save: structuredClone(save) }, "opened");
  return {
    fs,
    want,
    get state() {
      return fs.current as FranchiseState;
    },
  };
}

/** A new franchise, drafted, with week 1 ahead. */
export function drafted(prep: Prep, seed: number): FranchiseState {
  const w = worker(prep);
  w.want({ op: "create", seed, userTeam: ME, draftSlot: "random", standouts: true, closeCalls: false }, "opened");
  w.want({ op: "setAutoDraft", on: true }, "draft");
  w.want({ op: "runDraft" }, "draft");
  return structuredClone(w.state);
}

export const summary = (prep: Prep, s: FranchiseState, teamId = ME): TeamSummary => worker(prep, s).want({ op: "teamSummary", teamId }, "teamSummary").summary;
export const short = (name: string): string => `${name.charAt(0)}. ${name.split(" ").slice(1).join(" ")}`;

/** RD8: no body part, and nothing that ties stamina or tiredness to how he plays. */
export const BANNED = /\b(knee|ankle|shoulder|hamstring|concussion|achilles|groin|head|foot|leg|arm|hand|tired|fatigue|fresh|slower|worse|weaker)\b/i;

/** Games left, worked out here from the save: gamesOut less his team's final games in later weeks, the longest absence. */
export function gamesLeftByHand(s: FranchiseState, playerId: string): number {
  const team = Object.entries(s.rosters).find(([, ids]) => ids.includes(playerId))?.[0];
  const finals = [...s.season.results, ...s.season.playoffs.results].filter((r) => r.home === team || r.away === team);
  return Math.max(0, ...(s.injuries ?? []).filter((i) => i.playerId === playerId).map((i) => i.gamesOut - finals.filter((r) => r.week > i.week).length));
}

/** The save with these men hurt in the user's latest final game, for so many games each. */
export function withHurt(s: FranchiseState, ...men: readonly (readonly [string, number])[]): FranchiseState {
  const g = s.season.results.filter((r) => r.home === ME || r.away === ME).at(-1) as { gameId: string; week: number };
  const injuries: PlayerInjury[] = men.map(([playerId, gamesOut]) => ({ playerId, gameId: g.gameId, week: g.week, gamesOut }));
  return { ...structuredClone(s), injuries };
}

export const positionOf = (s: FranchiseState, id: string): Position => (s.players.find((p) => p.id === id) as { position: Position }).position;

const nothing = (): unknown => new Proxy({}, { get: (_t, p) => (p === "then" ? undefined : () => (p === "play" ? Promise.resolve() : p === "marks" ? [] : p === "shown" ? null : undefined)) });

/** The App on the fake DOM over a real franchise worker (installFakeDom first). */
export class Rig {
  readonly g = simGame(1, "away");
  readonly hh = appHarness({ matchup: this.g.matchup, human: this.g.human, settings: {} });
  readonly fs: FranchiseSession;
  private readonly held: { id?: number; req: FranchiseRequest }[] = [];
  readonly spoken: string[] = [];
  /** Every franchise reply the worker sent the page. */
  readonly replies: FranchiseReply[] = [];
  readonly waits: string[] = [];
  constructor(prep: Prep) {
    this.fs = new FranchiseSession(prep, (m: FromWorker) => {
      if (m.t === "franchise") this.replies.push(structuredClone(m.res));
      this.hh.call("onWorker", structuredClone(m));
    });
    const send = (m: ToWorker): void => {
      if (m.t === "franchise") this.held.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req });
    };
    Object.assign(this.hh.app, {
      game: null, stack: [{ id: "title" }], heldKey: null, client: { send }, storage: false, hasSave: false, checking: false, pressed: null, queue: Promise.resolve(),
      render: () => undefined, renderStatus: () => undefined, renderTopBar: () => undefined, renderRail: () => undefined, applyMode: () => undefined, persist: () => undefined,
      wait: (make: (done: () => void) => { id: string }) => {
        this.waits.push(make(() => undefined).id);
        return Promise.resolve();
      },
      say: (t: string) => void this.spoken.push(t),
      intro: null, flights: nothing(), animator: nothing(), screenTrail: { open: () => undefined, close: () => 0 }, reducedQuery: { matches: true },
    });
  }
  pump(): void {
    for (let q = this.held.shift(); q !== undefined; q = this.held.shift()) this.fs.handle(structuredClone(q.req), q.id);
  }
  async settle(): Promise<void> {
    do {
      this.pump();
      await (this.hh.app as unknown as { queue: Promise<void> }).queue;
    } while (this.held.length > 0);
  }
  press(k: string): void {
    this.hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
  }
  async key(k: string): Promise<void> {
    this.press(k);
    await this.settle();
  }
  async load(save: FranchiseState): Promise<this> {
    this.fs.handle({ op: "load", save: structuredClone(save) });
    this.hh.call("storeFranchise", structuredClone(save));
    this.hh.call("openHub");
    await this.settle();
    return this;
  }
  get stack(): ({ id: string } & Record<string, unknown>)[] {
    return this.hh.app["stack"] as unknown as ({ id: string } & Record<string, unknown>)[];
  }
  get top(): { id: string } & Record<string, unknown> {
    return this.stack.at(-1) as { id: string } & Record<string, unknown>;
  }
  get status(): string {
    return this.hh.call<string>("statusText");
  }
  get state(): FranchiseState {
    return this.fs.current as FranchiseState;
  }
  rows(): readonly ScreenRow[] {
    const { rows } = this.hh.call<ScreenModel>("screenModel");
    // RD1, on every screen a test looks at.
    expect(rows.length, `${this.top.id}: at most seven choices`).toBeLessThanOrEqual(7);
    return rows;
  }
  row(k: string): ScreenRow {
    const r = this.rows().find((x) => x.key === k);
    if (r === undefined) throw new Error(`no row ${k} on ${this.top.id}`);
    return r;
  }
  frame(): FakeEl {
    const f = this.hh.call<FakeEl>("menuFrame");
    expect(f.textContent).not.toMatch(BANNED);
    return f;
  }
  text(): string {
    return this.frame().textContent;
  }
  /** The roster's lines by the table's order: position, depth (with its tag), short name, snaps. */
  lines(): { pos: string; depth: string; name: string; snaps: string; id: string }[] {
    const cells = (this.frame().querySelectorAll("tr") as unknown as FakeEl[]).slice(1).map((tr) => [...(tr.children as unknown as FakeEl[])].map((x) => x.textContent.trim()));
    const ids = this.hh.call<{ p: { id: string } }[]>("rosterLines", this.top).map((l) => l.p.id);
    return cells.map((c, i) => ({ pos: c[0] as string, depth: c[1] as string, name: c[3] as string, snaps: c[5] ?? "", id: ids[i] as string }));
  }
  /** Moves the roster's highlight to a player on the unit shown. */
  async to(id: string): Promise<void> {
    const n = this.hh.call<{ p: { id: string } }[]>("rosterLines", this.top).findIndex((l) => l.p.id === id);
    if (n < 0) throw new Error("not on this unit");
    await this.key("Home");
    for (let i = 0; i < n; i++) await this.key("ArrowDown");
  }
  /** Back to the hub, however deep. */
  async hub(): Promise<void> {
    // Week results goes on with Space; Esc there is the Franchise menu.
    for (let i = 0; i < 6 && this.top.id !== "hub"; i++) await this.key(this.top.id === "weekResults" ? " " : "Escape");
    expect(this.top.id).toBe("hub");
  }
}
