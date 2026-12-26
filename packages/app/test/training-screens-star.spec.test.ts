// Spec tests for his first star play (docs/specs/m5-your-guy-design.md, Screens 4 "The first one", YG6,
// and States): whole franchise games played through the App and a real FranchiseSession, on a team
// whose ratings make star plays common.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, TrainingProjectView, TrainingView } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest, PlayEvent } from "../src/engine/types";
import type { Moment } from "../src/ui/moments";
import { plateWords } from "../src/ui/plate";
import { appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const prepared = prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
beforeAll(() => {
  installFakeDom(1280, 720);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
});

const last = (name: string): string => name.split(" ").slice(1).join(" ");
const nothing = (): unknown => new Proxy({}, { get: (_t, p) => (p === "then" ? undefined : () => (p === "play" ? Promise.resolve() : p === "marks" ? [] : p === "shown" ? null : undefined)) });

type Game = { franchise?: string; request: DecisionRequest | null; events: { t: string }[]; matchup: { home: { pool: { players: { id: string; name: string; position: string }[] } }; away: { pool: { players: { id: string; name: string; position: string }[] } } } } & Record<string, unknown>;

class Rig {
  readonly quick = simGame(1, "away");
  readonly hh = appHarness({ matchup: this.quick.matchup, human: this.quick.human, settings: {} });
  readonly fs = new FranchiseSession(prepared, (m: FromWorker) => this.hh.call("onWorker", structuredClone(m)));
  private readonly held: { id?: number; req: FranchiseRequest }[] = [];
  readonly spoken: string[] = [];

  constructor() {
    const send = (m: ToWorker): void => {
      if (m.t === "franchise") this.held.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req });
    };
    Object.assign(this.hh.app, {
      game: null, stack: [{ id: "title" }], client: { send }, storage: false, hasSave: false, checking: false, pressed: null, queue: Promise.resolve(),
      render: () => undefined, renderStatus: () => undefined, renderTopBar: () => undefined, renderRail: () => undefined, applyMode: () => undefined, wait: () => Promise.resolve(), persist: () => undefined,
      say: (t: string) => void this.spoken.push(t),
      intro: null, flights: nothing(), animator: nothing(), screenTrail: { open: () => undefined, close: () => 0 }, reducedQuery: { matches: true },
    });
  }
  async settle(): Promise<void> {
    do {
      for (let q = this.held.shift(); q !== undefined; q = this.held.shift()) this.fs.handle(structuredClone(q.req), q.id);
      await (this.hh.app as unknown as { queue: Promise<void> }).queue;
    } while (this.held.length > 0);
  }
  async key(k: string): Promise<void> {
    this.hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    await this.settle();
  }
  async load(save: FranchiseState): Promise<void> {
    this.fs.handle({ op: "load", save: structuredClone(save) });
    this.hh.call("storeFranchise", structuredClone(save));
    this.hh.call("openHub");
    await this.settle();
  }
  get state(): FranchiseState {
    return this.fs.current as FranchiseState;
  }
  get season(): { training: TrainingView } {
    return (this.hh.app["fr"] as unknown as { season: { training: TrainingView } }).season;
  }
  get game(): Game {
    return this.hh.app["game"] as unknown as Game;
  }
  get plays(): PlayEvent[] {
    return this.game.events.filter((e) => e.t === "play") as unknown as PlayEvent[];
  }
  /** The hub's Play this game, then Kick off. */
  async start(): Promise<void> {
    await this.key("1");
    await this.key("1");
    expect(this.game?.franchise).toBeDefined();
  }
  async play(until: () => boolean = () => false, salt = 5): Promise<void> {
    for (let i = 0; i < 900 && this.game.request !== null && !until(); i++) {
      this.hh.call("sendAnswer", this.game, scriptedAnswer(this.game.request, salt));
      await this.settle();
    }
  }
  moment(ev: PlayEvent): Moment {
    return this.hh.call<{ moment: Moment }>("momentOf", this.game, ev).moment;
  }
}

/** A drafted league, week 1 open, his team's starters at these positions given `value` in their star ratings. */
function league(seed: number, value: number | null = null): FranchiseState {
  const fs = new FranchiseSession(prepared, () => undefined);
  fs.handle({ op: "create", seed, userTeam: "T00", draftSlot: "random", standouts: true, closeCalls: false });
  fs.handle({ op: "setAutoDraft", on: true });
  fs.handle({ op: "runDraft" });
  const s = structuredClone(fs.current as FranchiseState);
  if (value === null) return s;
  const own = new Set(s.rosters["T00"]);
  const up: Record<string, string> = { RB: "speed", WR: "hands", DL: "passRush", CB: "ballSkills" };
  const players = s.players.map((p) => {
    const r = up[p.position];
    if (r === undefined || !own.has(p.id)) return p;
    const x = p as unknown as { ratings: Record<string, number>; skills: Record<string, number> };
    return (r in x.ratings ? { ...p, ratings: { ...x.ratings, [r]: value } } : { ...p, skills: { ...x.skills, [r]: value } }) as unknown as typeof p;
  });
  return { ...s, players };
}

function ask(save: FranchiseState, ...reqs: FranchiseRequest[]): { state: FranchiseState; last: FranchiseReply } {
  const out: FranchiseReply[] = [];
  const fs = new FranchiseSession(prepared, (m) => void (m.t === "franchise" && out.push(m.res)));
  fs.handle({ op: "load", save: structuredClone(save) });
  expect(out.at(-1)?.op).toBe("opened");
  for (const r of reqs) fs.handle(r);
  return { state: structuredClone(fs.current as FranchiseState), last: out.at(-1) as FranchiseReply };
}

describe("YG6: his first star play", () => {
  /** A team of 95s, and the one of them who makes star plays in game 1 at least twice. */
  async function starGame(): Promise<{ r: Rig; id: string; name: string }> {
    for (const seed of [1, 2, 3, 4]) {
      const r = new Rig();
      const save = league(seed, 96);
      await r.load(save);
      await r.start();
      await r.play();
      const by = new Map<string, number>();
      for (const ev of r.plays) if (ev.standout) by.set(ev.standout.player, (by.get(ev.standout.player) ?? 0) + 1);
      const c = r.season.training.candidates.find((x) => x.star !== null && (by.get(x.playerId) ?? 0) >= 2);
      if (c === undefined) continue;
      // The same league and answers with him named: his training is on a rating already past 90.
      const q = new Rig();
      await q.load(ask(save, { op: "setProject", playerId: c.playerId }).state);
      await q.start();
      return { r: q, id: c.playerId, name: last(c.name) };
    }
    throw new Error("no such game");
  }

  it("fires once, on his first engine standout, holds 1800 ms, reads as the spec says, and survives a reload and the next game", async () => {
    const { r, id, name } = await starGame();
    const his = (ev: PlayEvent): boolean => ev.standout?.player === id;
    await r.play(() => r.plays.some(his));
    const ev = r.plays.find(his);
    if (ev === undefined) throw new Error("he made none with his drill in");
    const s = r.moment(ev).standout as NonNullable<Moment["standout"]>;
    expect(plateWords(s)).toEqual({ block: name.toUpperCase(), strip: `First star play. ${plateWords({ ...s, first: false }).strip as string}` });
    expect(plateWords({ ...s, first: false }).strip).toMatch(/^[A-Z][a-z ]+ 9\d$/);
    expect(r.moment(ev).minHoldMs).toBe(1800);
    // Screen readers hear it too.
    expect(r.spoken.join(" ")).toContain("First star play");

    // Reload in the middle of the game: the same play is still the first one, and no later one is.
    const saved = structuredClone(r.state);
    const q = new Rig();
    await q.load(saved);
    await q.start();
    expect(q.plays.length).toBe(r.plays.length);
    await q.play();
    for (const x of [q]) {
      const firsts = x.plays.filter((e) => x.moment(e).standout?.first === true);
      expect(firsts.map((e) => x.plays.indexOf(e))).toEqual([x.plays.findIndex(his)]);
      for (const e of x.plays) {
        const m = x.moment(e).standout;
        if (m !== null && m !== undefined) expect(plateWords(m).block).toBe(his(e) ? name.toUpperCase() : "STANDOUT");
        if (!e.standout) expect(m ?? null).toBeNull();
      }
    }

    // The next weeks' games: never again, however many he makes.
    let later = 0;
    for (let week = 2; week <= 6 && later === 0; week++) {
      await q.load(ask(q.state, { op: "simWeek", includeUser: false }).state);
      const next = q.state.season.schedule.find((g) => g.week === week && [g.home, g.away].includes("T00"));
      if (next === undefined) {
        await q.load(ask(q.state, { op: "simWeek", includeUser: true }).state);
        continue;
      }
      await q.start();
      expect(q.game.franchise).toBe(next.id);
      await q.play();
      later += q.plays.filter(his).length;
      expect(q.plays.filter((e) => q.moment(e).standout?.first === true)).toEqual([]);
    }
    expect(later).toBeGreaterThan(0);
  });

  it("made in a simmed game first: the moment waits for the first one you see", async () => {
    const save = league(2, 96);
    let s = ask(save, { op: "simWeek", includeUser: true }).state;
    let id: string | undefined;
    for (let w = 2; w <= 5 && id === undefined; w++) {
      id = (s.training?.lines ?? []).flatMap((l) => Object.entries(l.players)).find(([p, l]) => l.starPlays > 0 && ["RB", "WR"].includes(s.players.find((x) => x.id === p)?.position ?? ""))?.[0];
      if (id === undefined) s = ask(s, { op: "simWeek", includeUser: true }).state;
    }
    if (id === undefined) throw new Error("no simmed star play");
    s = ask(s, { op: "setProject", playerId: id }).state;
    const r = new Rig();
    let seen = 0;
    for (let week = 0; week < 12 && seen === 0; week++) {
      await r.load(s);
      const p = r.season.training.project as TrainingProjectView;
      expect(p.firstStarPlay.made).not.toBeNull();
      expect(p.firstStarPlay.shown).toBeNull();
      await r.start();
      await r.play(() => r.plays.some((e) => e.standout?.player === id));
      const his = r.plays.filter((e) => e.standout?.player === id);
      expect(r.plays.filter((e) => r.moment(e).standout?.first === true)).toEqual(his.slice(0, 1));
      seen = his.length;
      if (seen === 0) s = ask(r.state, { op: "simWeek", includeUser: false }).state;
    }
    expect(seen).toBeGreaterThan(0);
  });
});
