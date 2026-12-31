// QI1 to QI8, QI10 and QI11 (docs/specs/m5-qb-injury.md): the big line while your own quarterback is
// out. The words are tested on hand-made notices. The rest plays real franchise games on the App over
// the fake DOM: some with the QB injury rate raised, some with nobody hurt by the sim and one notice
// put on a chosen play (a touchdown, the last play of a quarter, a flag), so the case is always there.
// The worker alone finds the seed that holds a case, and only that game is played on the App.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState, InjuryNotice, Position } from "@clipboard-football/shared";
import type { DecisionRequest, GameEvent, PlayEvent, Team } from "../src/engine/types";
import type { FranchiseReply } from "../src/engine/protocol";
import * as L from "../src/ui/lineup";
import { isPendingShowing, pendingPlay } from "../src/ui/pending";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { BANNED, Rig, data, drafted as draft, prepare, summary, withHurt, withInjuryRate, worker, type Prep } from "./m5-roster-spec-support";
import { simGame } from "./sim-games";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });
beforeAll(() => {
  installFakeDom(1280, 720);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
});

// ---------------------------------------------------------------- the words

const man = (side: Team, number: number): { playerId: string; number: number } => ({ playerId: `${side}${number}`, number });
const hurt = (play: number, left: number, cameIn: number | null, position: Position = "QB", side: Team = "home"): InjuryNotice => ({ kind: "hurt", play, side, position, left: man(side, left), cameIn: cameIn === null ? null : man(side, cameIn) });
const back = (play: number, number: number, position: Position = "QB", side: Team = "home"): InjuryNotice => ({ kind: "back", play, side, position, left: null, cameIn: man(side, number) });
const plays = (n: number): GameEvent[] => Array.from({ length: n }, () => ({ t: "play" }) as unknown as GameEvent);
const ids = (numbers: readonly number[]): Set<string> => new Set(numbers.map((x) => `home${x}`));
const line = (notices: readonly InjuryNotice[], o: { events?: GameEvent[]; unseen?: readonly InjuryNotice[]; guy?: L.Named; before?: readonly number[] } = {}): string | null => L.qbHurtLine(notices, o.events ?? plays(100), { human: "home", guy: o.guy ?? null, outBefore: ids(o.before ?? []), unseen: o.unseen ?? [] });

const ONE = "Your QB is hurt. QB 8 is in.";

describe("QI2: the words", () => {
  it("a backup in, then a third man, and the backup back before the starter", () => {
    expect(line([])).toBeNull();
    const a = [hurt(5, 12, 8)];
    expect(line(a)).toBe(ONE);
    const b = [...a, hurt(9, 8, 5)];
    expect(line(b)).toBe("Your top 2 QBs are hurt. QB 5 is in.");
    const c = [...b, back(13, 8)];
    expect(line(c)).toBe(ONE);
    expect(line([...c, back(20, 12)])).toBeNull();
    // The starter back while his backup is out, and hurt again.
    const d = [...b, back(13, 12)];
    expect(line(d)).toBeNull();
    expect(line([...d, hurt(15, 12, 5)])).toBe("Your top 2 QBs are hurt. QB 5 is in.");
    expect(line([...d, back(14, 8), hurt(15, 12, 8)])).toBe(ONE);
  });

  it("a play's returns come before its injuries: the backup hurt as the starter returns is still out later", () => {
    expect(line([hurt(5, 12, 8), hurt(9, 8, 12), back(9, 12), hurt(11, 12, 5)])).toBe("Your top 2 QBs are hurt. QB 5 is in.");
  });

  it("nobody healthy: he stays in, or a man already out comes back in", () => {
    const now = { events: plays(10) };
    expect(line([hurt(5, 12, 8), hurt(9, 8, null)], now)).toBe("No healthy QB is left. QB 8 plays hurt.");
    const in12 = hurt(9, 8, 12);
    expect(line([hurt(5, 12, 8), in12], { ...now, unseen: [in12] })).toBe("No healthy QB is left. QB 12 plays hurt.");
    expect(line([hurt(9, 12, null)], now)).toBe("No healthy QB is left. QB 12 plays hurt.");
  });

  it("the starter back on the play that hurts his backup: he is in, and only today's line shows", () => {
    // The sim lists a play's injuries first, and the lineup it names already has the starter back.
    const all = [hurt(5, 12, 8), hurt(9, 8, 12), back(9, 12)];
    expect(line(all, { events: plays(10), unseen: all.slice(1) })).toBeNull();
    expect(L.injuryLines(all.slice(1), "home", null)).toEqual(["QB 8 is hurt. QB 12 is in. QB 12 is back in."]);
  });

  it("your guy goes by his surname", () => {
    const guy = { playerId: "home8", surname: "Okafor" };
    expect(line([hurt(5, 12, 8)], { guy })).toBe("Your QB is hurt. Okafor is in.");
    expect(line([hurt(5, 8, null)], { events: plays(6), guy })).toBe("No healthy QB is left. Okafor plays hurt.");
  });

  it("QI5: other positions and the other team's quarterback never have it", () => {
    expect(line([hurt(5, 22, 31, "RB"), hurt(6, 71, null, "OL"), hurt(7, 12, 8, "QB", "away"), hurt(8, 8, null, "QB", "away")], { events: plays(9) })).toBeNull();
  });

  it("no body part, and nothing of how long", () => {
    for (const l of [line([hurt(5, 12, 8)]), line([hurt(5, 12, 8), hurt(6, 8, 5)]), line([hurt(99, 12, null)])]) {
      expect(l).not.toBeNull();
      expect(l).not.toMatch(BANNED);
      expect(l).not.toMatch(/game|week|season/i);
    }
  });
});

describe("QI3: plays hurt", () => {
  const n = hurt(5, 12, null);
  const text = "No healthy QB is left. QB 12 plays hurt.";

  it("goes once 4 plays have followed, if a waiting screen has shown it", () => {
    for (const after of [0, 1, 2, 3]) expect(line([n], { events: plays(6 + after) }), `${after} plays`).toBe(text);
    expect(line([n], { events: plays(10) })).toBeNull();
    expect(line([n], { events: plays(30), unseen: [n] })).toBe(text);
    // Only plays count.
    expect(line([n], { events: [...plays(9), { t: "timeout" } as unknown as GameEvent, { t: "endPeriod" } as unknown as GameEvent] })).toBe(text);
  });

  it("the plays count from his own injury, not from the one that brought him back in", () => {
    const all = [hurt(5, 12, 8), hurt(7, 8, 12)];
    for (const total of [8, 9]) expect(line(all, { events: plays(total) }), `${total} plays`).toBe("No healthy QB is left. QB 12 plays hurt.");
    expect(line(all, { events: plays(10) })).toBeNull();
    expect(line(all, { events: plays(10), unseen: all.slice(1) })).toBe("No healthy QB is left. QB 12 plays hurt.");
    // Hurt again while he plays hurt: that is his latest.
    expect(line([...all, hurt(20, 12, null)], { events: plays(24) })).toBe("No healthy QB is left. QB 12 plays hurt.");
  });

  it("out since before kickoff: he plays hurt for as long as he plays", () => {
    const all = [hurt(50, 8, null), hurt(74, 8, 12)];
    expect(line(all, { before: [12] })).toBe("No healthy QB is left. QB 12 plays hurt.");
    expect(line([...all, hurt(80, 12, null)], { before: [12], events: plays(200) })).toBe("No healthy QB is left. QB 12 plays hurt.");
    // A healthy man comes back: he is in, and nobody plays hurt.
    expect(line([...all, back(78, 8)], { before: [12] })).toBeNull();
    // He plays hurt, gives way to another who does, and comes back in: still out since before kickoff.
    expect(line([...all, hurt(80, 12, 8), hurt(90, 8, 12)], { before: [12], events: plays(200) })).toBe("No healthy QB is left. QB 12 plays hurt.");
    // A healthy man comes back and is hurt again: that return says nothing about the man out since before kickoff.
    expect(line([...all, back(78, 8), hurt(90, 8, 12)], { before: [12], events: plays(200) })).toBe("No healthy QB is left. QB 12 plays hurt.");
    // Out and never in: he changes nothing.
    expect(line([hurt(5, 8, 5)], { before: [12] })).toBe("Your QB is hurt. QB 5 is in.");
  });

  it("the 4 is the sim's shortest recovery", () => {
    expect(data.rosterPlay?.injuries.returnDeadBalls).toBe(4);
  });

  it("who was out before it is forgotten, and a return ends it", () => {
    expect(line([hurt(2, 12, 8), hurt(5, 8, null)], { events: plays(20) })).toBeNull();
    expect(line([hurt(2, 12, 8), hurt(5, 8, null), back(6, 12)], { events: plays(7) })).toBeNull();
    // Healthy again as far as anyone knows, he is hurt again with a healthy man to come in.
    expect(line([n, hurt(20, 12, 8)], { events: plays(40) })).toBe(ONE);
    expect(line([hurt(5, 12, 8), hurt(6, 8, null), hurt(30, 8, 5)])).toBe("Your QB is hurt. QB 5 is in.");
  });
});

describe("QI11: the live message's words", () => {
  const said = (now: readonly InjuryNotice[], all = now, guy: L.Named = null, before: readonly number[] = []): string => L.qbHurtWords(now, all, { human: "home", guy, outBefore: ids(before) });

  it("positions in full, and nobody healthy in three sentences", () => {
    expect(said([hurt(5, 12, 8)])).toBe("Quarterback 12 is hurt. Quarterback 8 is in.");
    expect(said([hurt(5, 12, null)])).toBe("Quarterback 12 is hurt. No healthy quarterback is left. Quarterback 12 plays hurt.");
    const all = [hurt(5, 12, 8), hurt(9, 8, 12)];
    expect(said(all.slice(1), all)).toBe("Quarterback 8 is hurt. No healthy quarterback is left. Quarterback 12 plays hurt.");
    expect(said(all.slice(1), all, { playerId: "home12", surname: "Okafor" })).toBe("Quarterback 8 is hurt. No healthy quarterback is left. Okafor plays hurt.");
  });

  it("a man out since before kickoff comes in", () => {
    expect(said([hurt(74, 8, 12)], undefined, null, [12])).toBe("Quarterback 8 is hurt. No healthy quarterback is left. Quarterback 12 plays hurt.");
  });

  it("others hurt on the play come after him, without him in their count", () => {
    expect(said([hurt(5, 71, 60, "OL"), hurt(5, 12, 8), hurt(5, 24, 30, "CB", "away")])).toBe("Quarterback 12 is hurt. Quarterback 8 is in. Offensive lineman 71 is hurt. Offensive lineman 60 is in. Their cornerback 24 is hurt. Cornerback 30 is in.");
  });
});

// ---------------------------------------------------------------- played games

/** Only quarterbacks are hurt, `factor` times as often as shipped. */
function withQbRate(factor: number): FranchiseData {
  const d = structuredClone(withInjuryRate(0)) as unknown as { injuryRates: { positions: Record<string, { injuriesPer1000Snaps: number }> } };
  const shipped = (data as unknown as typeof d).injuryRates.positions["QB"] as { injuriesPer1000Snaps: number };
  (d.injuryRates.positions["QB"] as { injuriesPer1000Snaps: number }).injuriesPer1000Snaps = shipped.injuriesPer1000Snaps * factor;
  return d as unknown as FranchiseData;
}

interface Game {
  request: DecisionRequest | null;
  events: GameEvent[];
  human: Team;
  injuries?: InjuryNotice[];
  hurt?: InjuryNotice[];
  run?: { waiting: { timer?: ReturnType<typeof setTimeout> } | null } | null;
}
const gameOf = (r: Rig): Game => (r.hh.app as unknown as Record<string, unknown>)["game"] as Game;
const texts = (el: FakeEl, sel: string): string[] => el.querySelectorAll(sel).map((x) => x.textContent);
const card = (r: Rig): FakeEl => r.hh.call<FakeEl>("lastPlayBlock", gameOf(r));
const bigLine = (r: Rig): string | null => {
  const big = texts(card(r), ".qb-line");
  expect(big.length).toBeLessThanOrEqual(1);
  expect(texts(r.hh.call<FakeEl>("phoneLastPlay", gameOf(r)), ".qb-line"), "the phone's line says the same").toEqual(big);
  return big[0] ?? null;
};

/** Drafting is slow, so each franchise is drafted once. */
const drafts = new Map<Prep, Map<number, FranchiseState>>();
function drafted(prep: Prep, seed: number): FranchiseState {
  const of = drafts.get(prep) ?? new Map<number, FranchiseState>();
  drafts.set(prep, of);
  const s = of.get(seed) ?? draft(prep, seed);
  of.set(seed, s);
  return s;
}

type Step = Extract<FranchiseReply, { op: "userGame" }>;
/** The user's game as the worker alone plays it, with the answers playOn gives: every reply, in order. */
function alone(prep: Prep, seed: number): Step[] {
  const w = worker(prep, drafted(prep, seed));
  const steps = [w.want({ op: "startUserGame" }, "userGame")];
  for (let req = steps[0]?.request ?? null; req !== null; req = steps.at(-1)?.request ?? null) steps.push(w.want({ op: "answerUserGame", answer: scriptedAnswer(req) }, "userGame"));
  return steps;
}
/** The first seed from `from` whose game the worker says holds the case. */
function seedWhere(prep: Prep, from: number, has: (steps: readonly Step[]) => boolean): { seed: number; steps: Step[] } {
  for (let seed = from; seed < from + 60; seed++) {
    const steps = alone(prep, seed);
    if (has(steps)) return { seed, steps };
  }
  throw new Error("no game holds the case");
}

/** A Rig that commits its plays without drawing them (`drawn`: with the App's own animate, as the fake DOM runs it). */
function newRig(prep: Prep, settings: object = {}, drawn = false): Rig {
  const r = new Rig(prep);
  Object.assign(r.hh.app["settings"] as object, { autoAdvance: "off", defense: "played", ...settings });
  if (!drawn) Object.assign(r.hh.app, { animate: () => Promise.resolve() });
  return r;
}
/** The same franchise opened again, its game resumed. */
async function reload(prep: Prep, save: FranchiseState, setup: (r: Rig) => void = () => undefined): Promise<Rig> {
  const again = newRig(prep);
  setup(again);
  await again.load(save);
  await again.key("1");
  if (again.hh.app["game"] == null) await again.key("1");
  return again;
}

async function kickoff(prep: Prep, seed: number, settings: object = {}, setup: (r: Rig) => void = () => undefined, o: { drawn?: boolean; save?: FranchiseState } = {}): Promise<Rig> {
  const r = newRig(prep, settings, o.drawn);
  setup(r);
  await r.load(o.save ?? drafted(prep, seed));
  await r.key("1");
  await r.key("1");
  expect(gameOf(r)).toBeTruthy();
  return r;
}

/** Plays on to the end, calling `look` at every screen that waits. A true answer stops there. */
async function playOn(r: Rig, look: (g: Game) => boolean | void | Promise<boolean | void>): Promise<void> {
  for (let guard = 0; guard < 1500; guard++) {
    const g = gameOf(r);
    if (g.run != null) {
      clearTimeout(g.run.waiting?.timer);
      r.hh.call("sendAuto", g);
      await r.settle();
      continue;
    }
    if (g.request === null || (await look(g)) === true) return;
    r.hh.call("sendAnswer", g, scriptedAnswer(g.request));
    await r.settle();
  }
  throw new Error("the game never ended");
}

/** The quarterback on the field for a side on a run or pass, by number. */
function quarterback(r: Rig, e: GameEvent, side: Team): number | null {
  if (e.t !== "play" || e.before.possession !== side) return null;
  const id = (e.play.detail?.["onField"] as { offense: Record<string, string[]> } | undefined)?.offense["QB"]?.[0];
  const m = (gameOf(r) as unknown as { matchup: Record<Team, { pool: { players: { id: string; number: number }[] } }> }).matchup;
  return id === undefined ? null : (m[side].pool.players.find((p) => p.id === id)?.number ?? null);
}

describe("QI1, QI4, QI6, QI8: games with the QB rate raised", () => {
  const prep = prepare(withQbRate(25));

  it("the line names the man who takes the next snap, from the injury to the return; a reload says the same; and the App asks what the worker alone asks", async () => {
    const t = { up: 0, named: 0, returns: 0, reloads: 0, dropped: 0 };
    // Two games: one where he comes back, and one where a backup plays on for long.
    const own = (steps: readonly Step[]): InjuryNotice[] => steps.flatMap((x) => (x.injuries ?? []).filter((n) => n.side === x.human && n.position === "QB"));
    const returns = seedWhere(prep, 61, (steps) => own(steps).some((n, i, all) => n.kind === "back" && all[i - 1]?.kind === "hurt" && n.play - (all[i - 1]?.play ?? 0) > 4));
    const stays = seedWhere(prep, returns.seed + 1, (steps) => own(steps).filter((n) => n.kind === "hurt" && n.cameIn !== null && n.play < 80).length > 0 && !own(steps).some((n) => n.kind === "back"));
    for (const { seed, steps } of [returns, stays]) {
      const r = await kickoff(prep, seed);
      // QI6: what the App asks, against the worker alone.
      const asked: { seq: number; kind: string }[] = [];
      const human = gameOf(r).human;
      let promised: { number: number; from: number } | null = null;
      let seen = 0;
      let before: string | null = null;
      await playOn(r, async (g) => {
        asked.push({ seq: (g.request as DecisionRequest).seq, kind: (g.request as DecisionRequest).kind });
        const own = (g.injuries ?? []).filter((n) => n.side === human);
        const fresh = own.filter((n) => n.play >= seen);
        // The number it gave is the man who took your next run or pass.
        if (promised !== null) {
          const from = promised.from;
          const at = g.events.findIndex((e, i) => i >= from && quarterback(r, e, human) !== null);
          if (at >= 0) {
            if (!own.some((n) => n.play >= from && n.play < at)) {
              expect(quarterback(r, g.events[at] as GameEvent, human), `seed ${seed}, event ${at}`).toBe(promised.number);
              t.named++;
            }
            promised = null;
          }
        }
        const big = bigLine(r);
        const small = texts(card(r), ".injury-line").join(" ");
        const number = /^(?:Your QB is hurt|Your top \d QBs are hurt)\. QB (\d+) is in\.$|^No healthy QB is left\. QB (\d+) plays hurt\.$/.exec(big ?? "");
        if (big !== null) {
          t.up++;
          expect(number, big).not.toBeNull();
          promised ??= { number: Number(number?.[1] ?? number?.[2]), from: g.events.length };
          // The small line never counts him too.
          expect(small.replace(/Their .*/, "")).not.toContain("QB");
        }
        // Up on every screen until something new is said of him; only "plays hurt" runs out by itself.
        if (fresh.length === 0 && before !== null && !before.startsWith("No healthy")) expect(big, `seed ${seed}, event ${g.events.length}`).toBe(before);
        if (fresh.length === 0 && before === null) expect(big).toBeNull();
        if (before !== null && big === null && fresh.length === 0) t.dropped++;
        const last = fresh.at(-1);
        if (before?.startsWith("Your QB is hurt") === true && fresh.length === 1 && last?.kind === "back") {
          t.returns++;
          expect(big).toBeNull();
          expect(small).toContain(`QB ${last.cameIn?.number} is back in.`);
        }
        if (big !== null && t.reloads < 8 && g.events.length % 4 === 0) {
          t.reloads++;
          const again = await reload(prep, r.state);
          expect(gameOf(again).events.length).toBe(g.events.length);
          expect(bigLine(again), `seed ${seed}, reloaded at event ${g.events.length}`).toBe(big);
          expect(texts(card(again), ".injury-line")).toEqual(texts(card(r), ".injury-line"));
        }
        seen = g.events.length;
        before = big;
      });
      // The final screen has no line.
      expect(gameOf(r).request).toBeNull();
      expect(bigLine(r)).toBeNull();
      expect(asked).toEqual(steps.flatMap((x) => (x.request === null ? [] : [{ seq: x.request.seq, kind: x.request.kind }])));
      expect(r.waits.filter((x) => x !== "halftime")).toEqual([]);
      expect(r.stack.map((o) => o.id)).toEqual(["game", "end"]);
    }
    expect(t.up).toBeGreaterThan(19);
    expect(t.named).toBeGreaterThan(5);
    expect(t.returns).toBeGreaterThan(0);
    expect(t.reloads).toBeGreaterThan(5);
  });
});

// ---------------------------------------------------------------- one notice on a chosen play

/** Nobody is hurt by the sim; the first play `when` picks hurts your quarterback, 12, and 8 (or `cameIn`) comes in. `state`: after the step. */
function hurtOn(when: (e: PlayEvent, i: number, events: readonly GameEvent[], state: { readonly phase: string } | null) => boolean, cameIn: number | null = 8, men?: { left: InjuryNotice["left"]; cameIn: InjuryNotice["cameIn"] }): { setup: (r: Rig) => void; put: InjuryNotice[] } {
  const put: InjuryNotice[] = [];
  return {
    put,
    setup: (r) => {
      const app = r.hh.app as unknown as { onStep(m: object): Promise<void> };
      const real = app.onStep.bind(r.hh.app);
      app.onStep = (m) => {
        const step = m as { human: Team; events: readonly GameEvent[]; resumed: boolean; state: { phase: string } | null };
        const base = step.resumed ? 0 : (gameOf(r)?.events.length ?? 0);
        const at = put.length > 0 ? -1 : step.events.findIndex((e, i) => e.t === "play" && when(e, i, step.events, step.state));
        const add = at < 0 ? [] : [{ ...hurt(base + at, 12, cameIn, "QB", step.human), ...men }];
        put.push(...add);
        return real({ ...m, injuries: step.resumed ? put : add });
      };
    },
  };
}

/** Nobody is ever hurt by the sim. */
const none = prepare(withInjuryRate(0));

describe("QI7: hurt where no calling screen follows at once", () => {
  /** How the play that hurt him ended, checked by the caller; then the first waiting screen with it settled has the line, and none before. */
  const follow = async (settings: object, when: Parameters<typeof hurtOn>[0], check?: (r: Rig, g: Game) => void, drawn = false): Promise<Rig> => {
    const h = hurtOn(when);
    let screens = 0;
    const { seed } = seedWhere(none, 71, (steps) => steps.some((x) => x.events.some((e, i) => e.t === "play" && when(e, i, x.events, x.state))));
    const r = await kickoff(none, seed, settings, h.setup, { drawn });
    await playOn(r, (g) => {
      const n = h.put[0];
      if (n === undefined) {
        expect(bigLine(r)).toBeNull();
        return false;
      }
      expect(g.events.length).toBeGreaterThan(n.play);
      expect(bigLine(r), `screen ${screens} after him`).toBe(ONE);
      expect(texts(card(r), ".injury-line")).toEqual([]);
      if (screens === 0) check?.(r, g);
      return ++screens >= 25;
    });
    expect(screens, "the case came up").toBeGreaterThan(0);
    return r;
  };

  it("on a touchdown, with every play drawn", async () => {
    let scored = 0;
    await follow({}, (e) => e.after.score.home - e.before.score.home === 6 || e.after.score.away - e.before.score.away === 6, () => scored++, true);
    expect(scored).toBe(1);
  });

  it("on the last play of a quarter, and of the half", async () => {
    const ends = (period: number) => (_e: PlayEvent, i: number, all: readonly GameEvent[]): boolean => {
      const next = all.slice(i + 1).find((x) => x.t === "endPeriod" || x.t === "play");
      return next?.t === "endPeriod" && next.period === period;
    };
    await follow({}, ends(1));
    const r = await follow({}, ends(2));
    expect(r.waits).toContain("halftime");
  });

  it("while Auto plays the defense: on the first screen that waits, even when he only gets the ball much later", async () => {
    let gap = 0;
    await follow({ defense: "auto", autoAdvance: "all" }, (e, i) => i >= 0 && e.before.phase === "scrimmage" && e.play.kind !== "punt", (_r, g) => (gap = g.events.length));
    expect(gap).toBeGreaterThan(1);
  });

  it("on a play with a flag to rule on: nothing until it is settled", async () => {
    // The play is on the ruling screen before it is in the log; the notice comes with the log.
    let asked = 0;
    let ruled: string | null = null;
    const h = hurtOn((e) => ruled !== null && !isPendingShowing(e));
    const { seed } = seedWhere(none, 71, (steps) => steps.some((x) => x.request?.kind === "penalty"));
    const r = await kickoff(none, seed, {}, h.setup);
    await playOn(r, (g) => {
      if (h.put.length > 0) {
        expect(bigLine(r)).toBe(ONE);
        return true;
      }
      expect(bigLine(r)).toBeNull();
      ruled = g.request?.kind === "penalty" && pendingPlay(g.request) !== null ? "asked" : null;
      if (ruled !== null) asked++;
      return false;
    });
    expect(asked).toBeGreaterThan(0);
    expect(h.put).toHaveLength(1);
  });

  it("a line already up stays through a later play's ruling, live and reloaded", async () => {
    const h = hurtOn(() => true);
    const r = await kickoff(none, seedWhere(none, 71, (steps) => steps.some((x) => pendingPlay(x.request) !== null)).seed, {}, h.setup);
    let rulings = 0;
    await playOn(r, async (g) => {
      if (h.put.length > 0) expect(bigLine(r)).toBe(ONE);
      if (h.put.length === 0 || pendingPlay(g.request) === null) return false;
      const onStep = hurtOn(() => false);
      onStep.put.push(...h.put);
      const again = await reload(none, r.state, onStep.setup);
      expect(pendingPlay(gameOf(again).request)).not.toBeNull();
      expect(bigLine(again)).toBe(ONE);
      return ++rulings >= 2;
    });
    expect(rulings).toBeGreaterThan(0);
  });

  it("QI11: said once, on his play, and never again", async () => {
    const h = hurtOn((_e, i) => i === 0);
    const r = await kickoff(none, 71, {}, h.setup);
    let after = 0;
    await playOn(r, () => h.put.length > 0 && ++after > 30);
    const said = r.spoken.filter((x) => /quarterback 12|QB is hurt/i.test(x));
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("Quarterback 12 is hurt. Quarterback 8 is in.");
    // After the result, before the rest.
    expect((said[0] as string).indexOf("Quarterback 12")).toBeGreaterThan(0);
  });
});

describe("the last play of the game", () => {
  it("nobody comes in because there is no next snap: today's words, and no line", async () => {
    // As the sim says it: cameIn is null at the end of the game.
    // Some games end on the clock, with no play in their last step.
    const ends: Parameters<typeof hurtOn>[0] = (e, _i, all, state) => state?.phase === "final" && e === all.filter((x) => x.t === "play").at(-1);
    const h = hurtOn(ends, null);
    const { seed } = seedWhere(none, 71, (steps) => steps.some((x) => x.request === null && x.events.some((e, i) => e.t === "play" && ends(e, i, x.events, x.state))));
    const r = await kickoff(none, seed, {}, h.setup);
    await playOn(r, () => undefined);
    expect(h.put).toHaveLength(1);
    expect(gameOf(r).request).toBeNull();
    expect(bigLine(r)).toBeNull();
    const said = r.spoken.filter((x) => x.includes("Quarterback 12"));
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("Quarterback 12 is hurt.");
    expect(said[0]).not.toMatch(/healthy|plays hurt/);
  });
});

describe("a quarterback already out when the game starts", () => {
  it("comes in hurt: the line says so for as long as he plays, live and reloaded, and so does the live message", async () => {
    const w = worker(none, drafted(none, 71));
    w.want({ op: "simTo", week: 2 }, "sim");
    const [first, second] = summary(none, w.state).positions.QB.players;
    if (first === undefined || second === undefined) throw new Error("two quarterbacks");
    const save = withHurt(w.state, [second.id, 6]);
    const who = (id: string): { playerId: string; number: number } => ({ playerId: id, number: save.numbers[id] ?? 0 });
    const n = who(second.id).number;
    const h = hurtOn((_e, i) => i === 0, 8, { left: who(first.id), cameIn: who(second.id) });
    const r = await kickoff(none, 71, {}, h.setup, { save });
    const text = `No healthy QB is left. QB ${n} plays hurt.`;
    let up = 0;
    await playOn(r, () => {
      if (h.put.length > 0) expect(bigLine(r), `screen ${up}`).toBe(text);
      return h.put.length > 0 && ++up > 12;
    });
    expect(up).toBeGreaterThan(12);
    expect(gameOf(r).events.filter((e) => e.t === "play").length).toBeGreaterThan(5);
    expect(r.spoken.filter((x) => x.includes(`No healthy quarterback is left. Quarterback ${n} plays hurt.`))).toHaveLength(1);
    const same = hurtOn(() => false);
    same.put.push(...h.put);
    expect(bigLine(await reload(none, r.state, same.setup))).toBe(text);
  });
});

// ---------------------------------------------------------------- how it is drawn

describe("QI5, QI10, QI11: where and how it is drawn", () => {
  const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");
  const g0 = simGame(3, "home");
  const last = [...g0.events].reverse().find((e): e is PlayEvent => e.t === "play") as PlayEvent;
  const make = (injuries?: InjuryNotice[], unseen: InjuryNotice[] = injuries ?? []): ReturnType<typeof appHarness> => {
    const hh = appHarness({ matchup: g0.matchup, human: "home", events: [...g0.events] });
    Object.assign(hh.game, { lastPlay: last, cardResult: "x", state: { ...last.after, phase: "scrimmage" }, ...(injuries === undefined ? {} : { injuries, hurt: unseen }) });
    return hh;
  };
  const at = g0.events.length - 1;

  it("QI10: directly under the result, in its type, above the small line, with nothing else on it", () => {
    const hh = make([hurt(at, 71, 60, "OL"), hurt(at, 12, 8), hurt(at, 24, 30, "CB", "away")]);
    const block = hh.call<FakeEl>("lastPlayBlock", hh.game);
    const ps = block.elements.filter((e) => e.tagName === "p");
    expect(ps.map((p) => p.classes)).toEqual([["result-short"], ["result-short", "qb-line"], ["note", "injury-line"], ["note", "injury-line"]]);
    expect(ps.slice(1).map((p) => p.textContent)).toEqual([ONE, "OL 71 is hurt. OL 60 is in.", "Their CB 24 is hurt. CB 30 is in."]);
    expect(ps[1]?.elements).toEqual([]);
    expect(ps[1]?.getAttributeNames()).toEqual(["class"]);
    // In styles.css its only rules of its own are the gap on a phone, the note line's weight and hiding the copy.
    const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]*\.qb-(?:line|copy)[^{}]*)\{([^}]*)\}/g)].map((m) => (m[2] as string).trim());
    expect(rules).toEqual(["margin-top: 4px;", "font-weight: 600;", "display: none;"]);
  });

  it("the phone's button says it in its name, after the result and before the rest", () => {
    const hh = make([hurt(at, 71, 60, "OL"), hurt(at, 12, 8)]);
    expect(hh.call<FakeEl>("phoneLastPlay", hh.game).getAttribute("aria-label")).toMatch(/^Last play: .+ Your QB is hurt\. QB 8 is in\. OL 71 is hurt\. OL 60 is in\. Open details\.$/);
  });

  it("QI5: any other injury, quick play and no injuries draw what they drew", () => {
    const draw = (hh: ReturnType<typeof make>): string => {
      const show = (e: FakeEl): string => `<${e.tagName} ${[...e.attrs].map(([k, v]) => `${k}=${v}`).join(" ")}>${e.children.map((c) => (c instanceof FakeEl ? show(c) : c.textContent)).join("|")}`;
      return `${show(hh.call<FakeEl>("lastPlayBlock", hh.game))}${show(hh.call<FakeEl>("phoneLastPlay", hh.game))}`;
    };
    const quick = draw(make());
    expect(quick).not.toMatch(/injury-line|qb-/);
    expect(draw(make([]))).toBe(quick);
    const others = [hurt(at, 22, 31, "RB"), hurt(at, 12, 8, "QB", "away")];
    const el = make(others).call<FakeEl>("lastPlayBlock", make(others).game);
    expect(texts(el, ".injury-line")).toEqual(L.injuryLines(others, "home", null));
    expect(texts(el, ".injury-line")).toEqual(["RB 22 is hurt. RB 31 is in.", "Their QB 12 is hurt. QB 8 is in."]);
    expect(draw(make(others))).not.toContain("qb-");
    // And once they are read, nothing.
    expect(draw(make(others, []))).toBe(quick);
  });

  it("QI11: in a phone's note line the drawn copy is hidden from screen readers, and one copy sits outside the live element", () => {
    const hh = make([hurt(at, 12, 8), hurt(at, 71, 60, "OL")]);
    Object.assign(hh.app, { layoutModeNow: "stacked", phoneGeo: {}, phoneFit: { lastPlay: "hidden" }, heldKey: null, highlight: 0, touchHintSeen: true, storageWarning: null });
    const status = new FakeEl("p");
    status.className = "status";
    const row = new FakeEl("div");
    row.className = "note-line";
    row.append(status);
    const box = new FakeEl("div");
    box.append(row);
    /** What a screen reader hears of the live element: everything not under aria-hidden. */
    const heard = (e: FakeEl): string => (e.getAttribute("aria-hidden") === "true" ? "" : e.children.map((c) => (c instanceof FakeEl ? heard(c) : c.textContent)).join(""));
    const write = (): void => {
      hh.call("writeStatus", status);
      hh.call("renderNoteLine", box);
    };
    for (const highlight of [0, 1, 2]) {
      hh.app["highlight"] = highlight;
      write();
      expect(texts(status, ".part.vis")).toEqual([`${ONE} OL 71 is hurt. OL 60 is in.`]);
      expect(heard(status)).not.toContain("QB");
      expect(heard(status)).toContain("OL 71 is hurt.");
    }
    // A press's status comes first, as today.
    hh.app["status"] = "A press's words.";
    write();
    expect(texts(status, ".part.vis")).toEqual(["A press's words."]);
    hh.app["status"] = "";
    // While a finger holds a tile, the tile's note has the line.
    hh.app["heldKey"] = "1";
    write();
    expect(texts(status, ".part.vis")).toEqual([]);
    hh.app["heldKey"] = null;

    const parts = hh.call<FakeEl[]>("phoneGamePanel", hh.game, null);
    const copies = parts.flatMap((p) => p.querySelectorAll(".qb-copy"));
    expect(copies.map((c) => c.textContent)).toEqual([ONE]);
    for (let e: FakeEl | null = copies[0] as FakeEl; e !== null; e = e.parentElement) {
      expect(e.getAttribute("role")).not.toBe("status");
      expect(e.getAttribute("aria-hidden")).toBeNull();
    }
    // The line's height counts it from the start.
    expect(parts.flatMap((p) => p.querySelectorAll(".note-sizer")).map((s) => s.textContent)).toContain(`${ONE} OL 71 is hurt. OL 60 is in.`);
  });
});
