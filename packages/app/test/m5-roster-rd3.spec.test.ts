// RD3 and RD4 (docs/specs/m5-rosters-design.md): over several games played through the app's worker,
// the men fielded are the men of the order shown, minus those who are out; and the Snaps the screens
// show are the sim's expected share to the nearest 5%, and near what the games then give him.
// The orders are changed with the App's own keys. Nothing here pins the outcome of a game.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, InjuryNotice, Position } from "@clipboard-football/shared";
import { currentUserGame, expectedSnapShares, playFranchiseGame } from "@clipboard-football/sim";
import { snapField } from "../../sim/src/franchise/snaps";
import type { DecisionRequest, GameEvent, PlayEvent, Team } from "../src/engine/types";
import { installFakeDom } from "./fake-dom";
import { ME, Rig, data, drafted, gamesLeftByHand, prepare, summary, withHurt, withInjuryRate, worker, type Prep, type Worker } from "./m5-roster-spec-support";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });
beforeAll(() => {
  installFakeDom(1280, 720);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
});

const UNITS: readonly (readonly Position[])[] = [["QB", "RB", "WR", "TE", "OL"], ["DL", "LB", "CB", "S"], ["K", "P"]];

/** On the user's Roster, moves a man up at every position with two or more: the second man to first, or the last one up one. */
async function reorder(r: Rig): Promise<void> {
  await r.hub();
  await r.key("3");
  for (const [u, positions] of UNITS.entries()) {
    for (const [n, pos] of positions.entries()) {
      const men = r.lines().filter((l) => l.pos === pos);
      if (men.length < 2) continue;
      // Every other position: the third man to second, so not only the top two change.
      const i = men.length > 2 && n % 2 === 1 ? 2 : 1;
      await r.to(men[i]?.id as string);
      await r.key("m");
      expect(r.lines().filter((l) => l.pos === pos)[i - 1]?.id, `${pos} moved`).toBe(men[i]?.id);
    }
    if (u < 2) await r.key("ArrowRight");
  }
}

interface Shown {
  readonly order: Record<Position, string[]>;
  /** Who is out before kickoff, by the save's own count. */
  readonly out: ReadonlySet<string>;
  /** Hurt before kickoff too, but the Roster says he plays. */
  readonly hurtPlaying: ReadonlySet<string>;
  readonly snaps: ReadonlyMap<string, number>;
}

/** The Roster as the screen reads it now: order by position, and each man's Snaps cell. */
async function shown(r: Rig): Promise<Shown> {
  await r.hub();
  await r.key("3");
  const order = {} as Record<Position, string[]>;
  const snaps = new Map<string, number>();
  const out = new Set<string>();
  /** Hurt, but too few are healthy, so he plays. */
  const hurtPlaying = new Set<string>();
  for (const [u, positions] of UNITS.entries()) {
    const lines = r.lines();
    for (const pos of positions) order[pos] = lines.filter((l) => l.pos === pos).map((l) => l.id);
    for (const l of lines) {
      if (/^Out /.test(l.depth)) out.add(l.id);
      if (l.depth.startsWith("Plays hurt")) hurtPlaying.add(l.id);
      if (l.snaps !== "") snaps.set(l.id, Number.parseInt(l.snaps, 10) / 100);
    }
    if (u < 2) await r.key("ArrowRight");
  }
  expect([...out, ...hurtPlaying].sort(), "the Roster's Out and Plays hurt lines are the save's").toEqual((r.state.rosters[ME] ?? []).filter((id) => gamesLeftByHand(r.state, id) > 0).sort());
  return { order, out, hurtPlaying, snaps };
}

/** Plays the user's next game from this save through the worker, then finishes the week. */
function playWeek(prep: Prep, save: FranchiseState): { readonly events: readonly GameEvent[]; readonly side: Team; readonly notices: readonly InjuryNotice[]; readonly after: FranchiseState } {
  const w: Worker = worker(prep, save);
  // His bye: the week goes by without him.
  if (w.want({ op: "seasonView" }, "season").view.userGame === null) w.want({ op: "simWeek", includeUser: true }, "sim");
  let step = w.want({ op: "startUserGame" }, "userGame");
  const side = step.human;
  const notices = [...(step.injuries ?? [])];
  const held = (w.fs as unknown as { game: { session: { run: { events: GameEvent[] } } } }).game;
  while (step.request !== null) {
    step = w.want({ op: "answerUserGame", answer: scriptedAnswer(step.request as DecisionRequest) }, "userGame");
    notices.push(...(step.injuries ?? []));
  }
  const events = held.session.run.events;
  w.want({ op: "simWeek", includeUser: true }, "sim");
  return { events, side, notices, after: structuredClone(w.state) };
}

/** The user's side's on-field lists, run and pass snaps only, with each play's event index. */
function fielded(events: readonly GameEvent[], side: Team): { readonly index: number; readonly men: Readonly<Partial<Record<Position, readonly string[]>>> }[] {
  return events.flatMap((e, index) => {
    const f = snapField(e);
    return f === null ? [] : [{ index, men: (e as PlayEvent).before.possession === side ? f.offense : f.defense }];
  });
}

/** A side's men hurt in the game and not back before this play, from the notices the page is sent. */
function hurtBefore(notices: readonly InjuryNotice[], side: Team, play: number): ReadonlySet<string> {
  const hurt = new Set<string>();
  for (const n of notices) {
    if (n.side !== side || n.play >= play) continue;
    if (n.kind === "hurt") hurt.add(n.left?.playerId as string);
    else hurt.delete(n.cameIn?.playerId as string);
  }
  return hurt;
}

describe("RD3: the games field the order shown, minus the men who are out", () => {
  it("rotation off and nothing new going wrong, so the order is the whole story: every snap of four games fields the first healthy men shown", async () => {
    const prep = prepare(withInjuryRate(0));
    const save = structuredClone(drafted(prep, 41)) as FranchiseState & { settings: { roster: { rotation: boolean } } };
    save.settings.roster.rotation = false;
    const r = await new Rig(prep).load(save);
    await reorder(r);
    // A week on, so that there is a game to have been hurt in: the man now first at RB, WR and CB are out two, one and three games.
    const w = worker(prep, r.state);
    w.want({ op: "simWeek", includeUser: true }, "sim");
    const first = (pos: Position): string => summary(prep, w.state).positions[pos].players[0]?.id as string;
    const gone = [first("RB"), first("WR"), first("CB")];
    let state = withHurt(w.state, [gone[0] as string, 2], [gone[1] as string, 1], [gone[2] as string, 3]);
    let checked = 0;
    const outByWeek: number[] = [];
    for (let week = 0; week < 4; week++) {
      const s = await shown(await new Rig(prep).load(state));
      outByWeek.push(s.out.size);
      const game = playWeek(prep, state);
      for (const snap of fielded(game.events, game.side)) {
        for (const [pos, ids] of Object.entries(snap.men) as [Position, readonly string[]][]) {
          const healthy = s.order[pos].filter((id) => !s.out.has(id));
          expect([...ids], `week ${week + 2}, play ${snap.index}, ${pos}`).toEqual(healthy.slice(0, ids.length));
          checked++;
        }
      }
      state = game.after;
    }
    expect(checked).toBeGreaterThan(1500);
    // They came back one by one, and each was fielded in his old place once back (the loop above).
    expect(outByWeek[0]).toBe(3);
    expect(outByWeek[3]).toBe(0);
  });

  it("rotation on, nobody hurt: over fourteen games simmed for him each man takes about the Snaps the Roster showed, and the man moved up takes more than the man he passed", async () => {
    const prep = prepare(withInjuryRate(0));
    const save = drafted(prep, 42);
    const before = summary(prep, save);
    const r = await new Rig(prep).load(save);
    await reorder(r);
    let state = structuredClone(r.state);
    const s = await shown(await new Rig(prep).load(state));
    const moved = (["RB", "WR", "DL"] as const).map((pos) => {
      const was = before.positions[pos].players.map((p) => p.id);
      const i = s.order[pos].findIndex((id, k) => was.indexOf(id) > k);
      return { pos, up: s.order[pos][i] as string, down: s.order[pos][i + 1] as string };
    });

    const played = new Map<string, number>();
    const sides = new Map<Position, number>();
    // Simmed, so both coaches call a normal mix of formations: the Snaps figure is for a normal game, and the scripted human's calls are not one.
    const d = withInjuryRate(0);
    const w = worker(prep, state);
    for (let games = 0; games < 14; ) {
      const cur = currentUserGame(w.state, d);
      if (!cur.ok) throw new Error(JSON.stringify(cur.error));
      if (cur.value !== null) {
        const side = cur.value.side;
        const record = playFranchiseGame(w.state, d, cur.value.setup, cur.value.kit);
        for (const snap of fielded(record.events, side)) {
          for (const [pos, ids] of Object.entries(snap.men) as [Position, readonly string[]][]) {
            sides.set(pos, (sides.get(pos) ?? 0) + 1);
            for (const id of ids) {
              expect(s.order[pos], `${pos}: a man not on the Roster`).toContain(id);
              played.set(id, (played.get(id) ?? 0) + 1);
            }
          }
          // The quarterback shown first takes every snap he is fielded on.
          if (snap.men.QB !== undefined) expect([...snap.men.QB]).toEqual([s.order.QB[0]]);
        }
        games++;
      }
      w.want({ op: "simWeek", includeUser: true }, "sim");
    }
    state = w.state;
    expect(state.injuries ?? []).toEqual([]);
    const worst: string[] = [];
    for (const pos of ["RB", "WR", "TE", "OL", "DL", "LB", "CB", "S"] as const) {
      const offense = ["RB", "WR", "TE", "OL"].includes(pos);
      const snaps = offense ? (sides.get("QB") ?? 0) : Math.max(sides.get("DL") ?? 0, sides.get("LB") ?? 0, sides.get("CB") ?? 0, sides.get("S") ?? 0);
      expect(snaps).toBeGreaterThan(300);
      for (const id of s.order[pos]) {
        const actual = (played.get(id) ?? 0) / snaps;
        const said = s.snaps.get(id) as number;
        expect(said, `${pos} ${id} has a Snaps cell`).toBeGreaterThanOrEqual(0);
        if (Math.abs(actual - said) > 0.1) worst.push(`${pos} ${id}: shown ${said}, played ${actual.toFixed(2)}`);
      }
    }
    expect(worst).toEqual([]);
    for (const { pos, up, down } of moved) expect(played.get(up) ?? 0, `${pos}: the man moved up plays more than the man he passed`).toBeGreaterThan(played.get(down) ?? 0);
  });

  // A man out at kickoff can still have to play: when more men are hurt in the game than the position can
  // lose, those who miss the fewest games play hurt behind the healthy ones, at every dead ball
  // (m5-rosters-systems.md C, "No empty positions"; docs/MODEL.md, "Plays hurt"). Only then.
  it("many injuries, everything on: nobody shown as out is on the field unless men hurt in the game leave too few, and then behind every healthy man, in five games", async () => {
    const prep = prepare(withInjuryRate(8));
    const r = await new Rig(prep).load(drafted(prep, 44));
    await reorder(r);
    let state = structuredClone(r.state);
    let outSeen = 0;
    for (let week = 0; week < 5; week++) {
      const s = await shown(await new Rig(prep).load(state));
      outSeen += s.out.size;
      const game = playWeek(prep, state);
      for (const snap of fielded(game.events, game.side)) {
        for (const [pos, ids] of Object.entries(snap.men) as [Position, readonly string[]][]) {
          const out = ids.filter((id) => s.out.has(id));
          if (out.length > 0) {
            const at = `week ${week + 1}, play ${snap.index}: ${pos} ${out.join()} shown as out and on the field`;
            const hurtNow = hurtBefore(game.notices, game.side, snap.index);
            expect(s.order[pos].some((id) => hurtNow.has(id)), `${at}, nobody hurt in the game`).toBe(true);
            const healthy = s.order[pos].filter((id) => !s.out.has(id) && !s.hurtPlaying.has(id) && !hurtNow.has(id));
            expect(healthy.filter((id) => !ids.includes(id)), `${at}, a healthy man on the bench`).toEqual([]);
          }
          expect(new Set(ids).size).toBe(ids.length);
        }
      }
      state = game.after;
    }
    expect(outSeen).toBeGreaterThan(5);
    // The user's order is still his after five games of injuries.
    expect(state.depth).toEqual(r.state.depth);
  });
});

describe("RD4: the Snaps shown are the sim's expected share to the nearest 5%", () => {
  /** Every Snaps cell of a team's Roster, and each card's sentence, against the sim asked directly. */
  async function matches(r: Rig, prep: Prep, d: typeof data, teamId: string): Promise<number> {
    await r.hub();
    r.hh.call("openRoster", teamId);
    await r.settle();
    const exp = expectedSnapShares(r.state, d, teamId);
    if (!exp.ok) throw new Error(JSON.stringify(exp.error));
    let n = 0;
    for (const [u] of UNITS.entries()) {
      for (const l of r.lines()) {
        const share = exp.value[l.id];
        // Kickers and punters play none of these snaps; a man out has no cell.
        const want = share === null || share === undefined || /^Out /.test(l.depth) ? "" : `${Math.round(share * 20) * 5}%`;
        expect(l.snaps, `${teamId} ${l.pos} ${l.name}`).toBe(want);
        await r.to(l.id);
        await r.key("Enter");
        const card = r.text();
        // A man who plays hurt behind enough healthy ones hardly plays: his card says so in place of a share (m5-rosters-design.md).
        const hurt = want === "0%" && l.depth === "Plays hurt";
        if (hurt) expect(card).toContain("Plays hurt");
        if (want === "" || hurt) expect(card).not.toContain("Plays about");
        else expect(card).toContain(`Plays about ${want} of snaps`);
        await r.key("Escape");
        n++;
      }
      if (u < 2) await r.key("ArrowRight");
    }
    return n;
  }

  it("on his team and another, before an order change, after it, and weeks later with men out", async () => {
    const d = withInjuryRate(6);
    const prep = prepare(d);
    const r = await new Rig(prep).load(drafted(prep, 44));
    expect(await matches(r, prep, d, ME)).toBe(53);
    await reorder(r);
    await matches(r, prep, d, ME);
    const w = worker(prep, r.state);
    w.want({ op: "simTo", week: 5 }, "sim");
    expect((w.state.injuries ?? []).length).toBeGreaterThan(0);
    const later = await new Rig(prep).load(w.state);
    await matches(later, prep, d, ME);
    expect(await matches(later, prep, d, "T07")).toBe(53);
  });
});
