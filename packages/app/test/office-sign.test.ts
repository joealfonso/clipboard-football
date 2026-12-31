// Signing (docs/specs/m6a-screens-build.md, slice 2): the free agent card, Who goes and the sheet of a
// cut and a signing, over a real franchise worker. SA6 to SA9, and SA2, SA10 and SA11 for these screens.

import { beforeAll, describe, expect, it, vi } from "vitest";
import { POSITIONS, type FranchiseState, type FreeAgent, type PlayerInjury, type PlayerView, type Position, type TeamSummary } from "@clipboard-football/shared";
import type { FranchiseRequest } from "../src/engine/protocol";
import { freeLines, noFreeText, placeOn, savedOrder, signLines, whoLines, whoOff, type MyTeam } from "../src/ui/office";
import { ClickPicker } from "../src/ui/click";
import { FakeEl, installFakeDom } from "./fake-dom";
import { ME, prepare, short, worker, type Prep, type Worker } from "./m5-roster-spec-support";
import { OfficeRig } from "./office-off.record";

vi.setConfig({ testTimeout: 400_000, hookTimeout: 240_000 });

let prep: Prep;
/** Week 2, moves on, with good men free (cut by AI teams), some of them hurt, some of his own men hurt, and 53 on his roster. */
let full: FranchiseState;
/** The same with room for one. */
let open: FranchiseState;

function make(seed: number): Worker {
  const w = worker(prep);
  w.want({ op: "create", seed, userTeam: ME, draftSlot: "random", standouts: true, closeCalls: false, office: { moves: true } }, "opened");
  w.want({ op: "setAutoDraft", on: true }, "draft");
  w.want({ op: "runDraft" }, "draft");
  return w;
}
const sum = (w: Worker): TeamSummary => w.want({ op: "teamSummary", teamId: ME }, "teamSummary").summary;
const pool = (w: Worker): readonly FreeAgent[] => w.want({ op: "freeAgents" }, "freeAgents").players;
const move = (w: Worker, sign: string | null, cut: string | null): string => w.want({ op: "makeMove", move: { sign, cut } }, "moveMade").answer.code;
const mine = (w: Worker): MyTeam => {
  const r = w.want({ op: "teamSummary", teamId: ME }, "teamSummary");
  return { summary: r.summary, ...(r.roster === undefined ? {} : { facts: r.roster }), stored: savedOrder(w.state) };
};
/** His place among the men who can play, from the summary itself. */
function placeIn(w: Worker, p: FreeAgent): string {
  const r = w.want({ op: "teamSummary", teamId: ME }, "teamSummary");
  const hurt = new Set(r.roster?.hurt.map((h) => h.playerId));
  const men = r.summary.positions[p.position].players.filter((x) => x.id === p.id || !hurt.has(x.id));
  return `${men.findIndex((x) => x.id === p.id) + 1} of ${men.length}`;
}

/** AI teams have cut their first or second man at each position for a free one, who took his number. */
function starsFree(s: FranchiseState): FranchiseState {
  const w = worker(prep, s);
  const free = [...pool(w)];
  const [rosters, numbers, moves] = [structuredClone(s.rosters) as Record<string, string[]>, { ...s.numbers } as Record<string, number>, [...(s.moves ?? [])]];
  for (const [n, t] of s.teams.slice(1, 17).entries()) {
    const team = w.want({ op: "teamSummary", teamId: t.id }, "teamSummary").summary;
    for (const pos of POSITIONS) {
      const out = team.positions[pos].players[n % 2]?.id ?? "";
      const i = free.findIndex((p) => p.position === pos);
      const sub = free[i]?.id;
      if (out === "" || sub === undefined || i < 0) continue;
      free.splice(i, 1);
      rosters[t.id] = (rosters[t.id] ?? []).map((x) => (x === out ? sub : x));
      numbers[sub] = numbers[out] as number;
      Reflect.deleteProperty(numbers, out);
      moves.push({ season: 0, week: 2, teamId: t.id, playerId: out, kind: "cut" }, { season: 0, week: 2, teamId: t.id, playerId: sub, kind: "sign" });
    }
  }
  return { ...structuredClone(s), rosters, numbers, moves } as FranchiseState;
}

beforeAll(() => {
  installFakeDom(1280, 720);
  prep = prepare();
  const w = make(32);
  w.want({ op: "simWeek", includeUser: true }, "sim");
  const s = starsFree(w.state);
  const his = s.season.results.find((r) => r.home === ME || r.away === ME) as { gameId: string };
  const own = sum(worker(prep, s)).positions;
  const free = pool(worker(prep, s));
  const home = (id: string): string => s.season.results.find((r) => [r.home, r.away].includes((s.moves ?? []).find((m) => m.playerId === id && m.kind === "cut")?.teamId ?? ""))?.gameId ?? "";
  const hurt = (id: string, gameId: string, gamesOut: number): PlayerInjury => ({ playerId: id, gameId, week: 1, gamesOut });
  const theirs = (["RB", "WR", "CB"] as Position[]).map((pos) => free.find((p) => p.position === pos && home(p.id) !== "")?.id as string);
  const injuries = [hurt(own.RB.players[0]?.id as string, his.gameId, 3), hurt(own.CB.players[1]?.id as string, his.gameId, 4), ...theirs.map((id, i) => hurt(id, home(id), i === 2 ? 21 : 3))];
  full = { ...s, injuries } as FranchiseState;
  const x = worker(prep, full);
  expect(move(x, null, sum(x).positions.OL.players.at(-1)?.id as string)).toBe("accepted");
  open = structuredClone(x.state);
});

const rig = async (s: FranchiseState): Promise<OfficeRig> => (await new OfficeRig(prep).load(structuredClone(s))) as OfficeRig;
/** From the hub to a free agent's card, on his position's tab. */
async function toFree(r: OfficeRig, p: { id: string; position: Position }): Promise<void> {
  await r.hub();
  await r.key("5");
  await r.key("2");
  for (let i = 0; i < 12 && r.row("1").note !== p.position; i++) await r.key("ArrowRight");
  for (let i = 0; i < 400 && selected(r) !== p.id; i++) await r.key("ArrowDown");
  expect(selected(r)).toBe(p.id);
  await r.key("Enter");
  expect(r.top.id).toBe("faCard");
}
const selected = (r: OfficeRig): string | undefined => r.hh.call<{ p: FreeAgent }[]>("freeLines", r.stack.find((o) => o.id === "freeAgents"))[r.stack.find((o) => o.id === "freeAgents")?.["sel"] as number]?.p.id;
const list = (r: OfficeRig): string[] => r.hh.call<{ p: FreeAgent }[]>("freeLines", r.stack.find((o) => o.id === "freeAgents")).map((l) => l.p.id);
const press = async (r: OfficeRig, k: string, repeat = false): Promise<void> => {
  r.hh.call("onKey", { key: k, repeat, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
  await r.settle();
};
const body = (r: OfficeRig): string => (r.hh.call<{ body?: string[] }>("screenModel").body ?? []).join(" ");
const moves = (r: OfficeRig): FranchiseRequest[] => r.asked.filter((q) => q.op === "makeMove");
const healthy = (s: FranchiseState, pos: Position): FreeAgent => pool(worker(prep, s)).find((p) => p.position === pos && p.gamesLeft === undefined && !p.cutThisSeason) as FreeAgent;
const count = (r: OfficeRig, rows: number, picks: number): void => {
  expect([r.rows().length, r.rows().filter((x) => /^(moveSign|whoPick|moveDo)$/.test(x.action)).length], r.top.id).toEqual([rows, picks]);
};

describe("SA6: the place on the list and the card is his place once he is signed", () => {
  it("over 200 signings, with automatic and user orders, hurt men, and newcomers already in his order", () => {
    // Room at every position; then the same with his own order nearly everywhere.
    const w = worker(prep, open);
    for (const pos of POSITIONS) {
      const ps = sum(w).positions[pos];
      for (const p of ps.players.slice(Math.max(ps.min, ps.count - 2))) move(w, null, p.id);
    }
    const auto = structuredClone(w.state);
    for (const pos of POSITIONS) {
      const men = sum(w).positions[pos].players;
      for (const p of [men.at(-1), men.at(-1), men[1]]) {
        if (men.length > 1 && p !== undefined && sum(w).positions[pos].players[0]?.id !== p.id) w.want({ op: "moveUpDepth", position: pos, playerId: p.id }, "depth");
      }
    }
    const ordered = structuredClone(w.state);
    let signed = 0;
    const seen = new Set<string>();
    for (const base of [auto, ordered]) {
      for (const pos of POSITIONS) {
        const men = pool(worker(prep, base)).filter((p) => p.position === pos && !p.cutThisSeason);
        // Good men, the board's middle and equals next to each other; each pair signed one after the other.
        const picks = [...men.slice(0, 9), ...men.slice(-3)];
        for (let i = 0; i < picks.length; i += 2) {
          const x = worker(prep, base);
          for (const p of picks.slice(i, i + 2)) {
            const team = mine(x);
            const now = pool(x).find((q) => q.id === p.id) as FreeAgent;
            if (team.summary.positions[pos].count >= team.summary.positions[pos].max) continue;
            const at = placeOn(now, team);
            const preview = x.want({ op: "evaluateMove", move: { sign: p.id, cut: null } }, "move").preview;
            expect(preview.answer.code).toBe("accepted");
            const [line] = signLines(now, team, preview);
            expect(move(x, p.id, null)).toBe("accepted");
            const after = placeIn(x, now);
            const what = `${pos} ${p.overall} ${base === auto ? "automatic" : "his order"}`;
            expect(`${at.place} of ${at.of}`, what).toBe(after);
            expect(line, what).toMatch(new RegExp(`\\b${after.replace(" of ", "(st|nd|rd|th) of ")} at ${pos}\\b`));
            signed++;
            seen.add(`${base === auto ? "auto" : "his"} ${now.gamesLeft === undefined ? "" : "hurt "}${at.place === at.of ? "last" : at.place === 1 ? "first" : "between"}`);
          }
        }
      }
    }
    expect(signed).toBeGreaterThanOrEqual(200);
    for (const k of ["auto first", "auto between", "auto last", "his first", "his between", "his last"]) expect([...seen], k).toContain(k);
    expect([...seen].some((k) => k.includes("hurt"))).toBe(true);
  });

  it("a man his order still lists takes his old place back, on the list too", () => {
    const players = [["a", 90], ["b", 60], ["c", 80]].map(([id, overall]) => ({ id, name: `A ${id}`, position: "RB", overall })) as unknown as PlayerView[];
    const team = { summary: { positions: { RB: { players } } }, facts: { hurt: [], order: { byUser: ["RB"], closed: null } }, stored: { RB: ["a", "x", "b", "c"] } } as unknown as MyTeam;
    const p = (id: string, overall: number): FreeAgent => ({ id, position: "RB", overall, depthRank: 9 }) as unknown as FreeAgent;
    expect(placeOn(p("x", 40), team)).toEqual({ place: 2, of: 4 });
    expect(placeOn(p("y", 85), team)).toEqual({ place: 2, of: 4 });
    expect(placeOn(p("y", 40), team)).toEqual({ place: 4, of: 4 });
  });
});

describe("SA7: what the card and the sheet promise is what happens", () => {
  it("the card: open spot, one press, and the status names his place", async () => {
    for (const pos of ["RB", "DL", "K"] as const) {
      const p = healthy(open, pos);
      const r = await rig(open);
      await toFree(r, p);
      const before = sum(worker(prep, open));
      const said = r.text();
      const next = list(r)[list(r).indexOf(p.id) + 1];
      await r.key("s");
      expect(moves(r)).toEqual([{ op: "makeMove", move: { sign: p.id, cut: null } }]);
      const w = worker(prep, r.state);
      const after = sum(w);
      expect(after.playerCount).toBe(53);
      const [place, of] = placeIn(w, p).split(" of ") as [string, string];
      expect(said).toMatch(new RegExp(`He'd be ${place}(st|nd|rd|th) of ${of} at ${pos}`));
      expect(said).toMatch(new RegExp(`You'd have ${after.positions[pos].count} `));
      expect(said).not.toMatch(/\b[A-Z]{1,2} \d+\/\d+/);
      for (const [word, u] of [["Offense", "offense"], ["Defense", "defense"], ["Special teams", "specialTeams"]] as const) {
        const [a, b] = [before.averages[u] as number, after.averages[u] as number];
        if (a === b) expect(said).not.toContain(`${word} ${a.toFixed(1)} to`);
        else expect(said).toContain(`${word} ${a.toFixed(1)} to ${b.toFixed(1)}.`);
      }
      expect(r.status).toMatch(new RegExp(`^${short(p.name)} is signed\\. He's ${place}(st|nd|rd|th) at ${pos}\\.$`));
      expect(r.spoken.at(-1)).toBe(r.status);
      expect([r.top.id, selected(r)]).toEqual(["freeAgents", next]);
      expect(list(r)).not.toContain(p.id);
    }
  });

  it("the sheet: another position, the same position, and a hurt man", async () => {
    const hurt = pool(worker(prep, full)).find((p) => p.position === "RB" && p.gamesLeft !== undefined) as FreeAgent;
    const own = sum(worker(prep, full)).positions;
    // Positions that can spare a man, for the cuts that aren't at the new man's own.
    const spare = POSITIONS.map((x) => own[x]).filter((x) => x.count > x.min && !["WR", "TE", "QB"].includes(x.position));
    const cases: [FreeAgent, PlayerView][] = [
      [healthy(full, "WR"), spare[0]?.players.at(-1) as PlayerView],
      [healthy(full, "WR"), own.WR.players[1] as PlayerView],
      [healthy(full, "LB"), own.LB.players.at(-1) as PlayerView],
      [hurt, own.RB.players[1] as PlayerView],
      [healthy(full, "QB"), spare.at(-1)?.players[0] as PlayerView],
    ];
    for (const [p, cut] of cases) {
      const r = await rig(full);
      await toFree(r, p);
      if (p === hurt) expect(r.text()).toMatch(/He's out 3 games\. Healthy, he'd be \d(st|nd|rd|th) of \d+ at RB\./);
      await r.key("s");
      expect(r.top.id).toBe("whoGoes");
      const to = whoLines(mine(worker(prep, full)), p, 53).findIndex((l) => l.p.id === cut.id);
      await r.key("Home");
      for (let i = 0; i < to; i++) await r.key("ArrowDown");
      await r.key("Enter");
      expect([r.top.id, r.highlight], `${p.position} for ${cut.position}: ${r.status}`).toEqual(["moveSheet", 1]);
      count(r, 2, 1);
      const model = r.hh.call<{ title: string }>("screenModel");
      expect(model.title).toBe(`Cut ${short(cut.name)} and sign ${short(p.name)}?`);
      expect(r.rows().map((x) => x.label)).toEqual(["Cut and sign", "Back"]);
      const said = body(r);
      const teamBefore = worker(prep, full).want({ op: "teamSummary", teamId: ME }, "teamSummary");
      await r.key("1");
      expect(moves(r)).toEqual([{ op: "makeMove", move: { sign: p.id, cut: cut.id } }]);
      const w = worker(prep, r.state);
      const now = w.want({ op: "teamSummary", teamId: ME }, "teamSummary");
      expect(now.summary.playerCount).toBe(53);
      const place = placeIn(w, p).split(" of ")[0] as string;
      if (p === hurt) expect(said).toContain(`${short(p.name)}, RB ${p.overall}. Out 3 games.`);
      else expect(said).toMatch(new RegExp(`${short(p.name)}, ${p.position} ${p.overall}, would be ${place}(st|nd|rd|th) at ${p.position}\\.`));
      expect(said).toContain(`You can't sign ${short(cut.name)} back this season.`);
      if (p.position === cut.position) expect(said).not.toContain("You'd have");
      else for (const pos of [p.position, cut.position]) expect(said).toMatch(new RegExp(`You'd have .*\\b${now.summary.positions[pos].count} `));
      // Whoever is named in the cut man's place holds it.
      const isHurt = (id: string, t: typeof now): boolean => t.roster?.hurt.some((h) => h.playerId === id) === true;
      const at = teamBefore.summary.positions[cut.position].players.filter((x) => !isHurt(x.id, teamBefore)).findIndex((x) => x.id === cut.id);
      const heir = now.summary.positions[cut.position].players.filter((x) => !isHurt(x.id, now))[at];
      if (at >= 0 && heir !== undefined && heir.id !== p.id) expect(said).toMatch(new RegExp(`${short(heir.name)}, ${heir.overall}, (moves up|drops) to ${at + 1}(st|nd|rd|th)\\.`));
      else expect(said).not.toMatch(/moves up|drops/);
      expect(r.status).toBe(`${short(cut.name)} is cut. ${short(p.name)} is signed. ${p === hurt ? "He's out 3 games." : r.status.split(". ").at(-1)}`);
      if (p !== hurt) expect(r.status).toMatch(new RegExp(`He's ${place}(st|nd|rd|th) at ${p.position}\\.$`));
      expect(r.top.id).toBe("freeAgents");
    }
  });
});

describe("SA8: a signing at 53 is one move or none", () => {
  const start = async (): Promise<{ r: OfficeRig; p: FreeAgent; cut: string; was: unknown[] }> => {
    const p = healthy(full, "WR");
    const r = await rig(full);
    await toFree(r, p);
    const was = [list(r), selected(r), r.state.rosters[ME], r.state.moves, r.row("S").note];
    expect(r.row("S").note).toBe("You'll pick who to cut.");
    await r.key("s");
    await r.key("Enter");
    return { r, p, cut: (r.top["cut"] as PlayerView).id, was };
  };

  it("refused: both men stay where they are, and the row says why", async () => {
    const { r, was } = await start();
    r.fs.handle({ op: "startUserGame" });
    await r.key("1");
    expect(moves(r)).toHaveLength(1);
    expect(r.status).toBe("Finish or quit your game first.");
    expect(r.row("1")).toMatchObject({ on: false, reason: "finish or quit your game first" });
    expect([list(r), selected(r), r.state.rosters[ME], r.state.moves]).toEqual(was.slice(0, 4));
  });

  it("a save that fails puts the roster, the list, the highlight and the stored save back", async () => {
    const { r, was } = await start();
    const record = (): FranchiseState => (r.hh.app["fr"] as unknown as { record: { save: FranchiseState } }).record.save;
    const stored = structuredClone(record());
    Object.assign(r.hh.app, { storage: true });
    await r.key("1");
    await vi.waitUntil(() => r.status.startsWith("Couldn't"), { timeout: 5_000 });
    await r.settle();
    expect(r.status).toBe("Couldn't save. Nothing changed.");
    expect(r.top.id).toBe("freeAgents");
    expect([list(r), selected(r), r.state.rosters[ME], r.state.moves]).toEqual(was.slice(0, 4));
    expect(record()).toEqual(stored);
    expect(r.text()).toContain("53 of 53 on your roster.");
  });

  it("the same from an open spot, in its own words", async () => {
    const p = healthy(open, "WR");
    const r = await rig(open);
    await toFree(r, p);
    Object.assign(r.hh.app, { storage: true });
    await r.key("s");
    await vi.waitUntil(() => r.status.startsWith("Couldn't"), { timeout: 5_000 });
    await r.settle();
    expect(r.status).toBe(`Couldn't save. ${short(p.name)} wasn't signed.`);
    expect([selected(r), r.state.rosters[ME]]).toEqual([p.id, open.rosters[ME]]);
  });
});

describe("SA9: Who goes marks a man off exactly when the worker refuses the pair", () => {
  it("over 20 seeded rosters, with a full position and without", () => {
    const codes = new Map<string, number>();
    for (let seed = 101; seed <= 120; seed++) {
      const w = make(seed);
      // Fill one position to its maximum with free men, cutting where there are men to spare.
      const pos = (["RB", "WR", "TE", "OL", "DL", "LB", "CB", "S", "K", "P"] as const)[seed % 10] as Position;
      for (;;) {
        const s = sum(w).positions;
        if (s[pos].count >= s[pos].max) break;
        const from = POSITIONS.map((x) => s[x]).filter((x) => x.position !== pos && x.count > x.min).sort((a, b) => b.count - b.min - (a.count - a.min))[0];
        expect(move(w, pool(w).find((p) => p.position === pos)?.id as string, from?.players.at(-1)?.id as string)).toBe("accepted");
      }
      const team = sum(w);
      const men = pool(w).filter((p) => !p.cutThisSeason);
      for (const sign of [men.find((p) => p.position === pos), men.find((p) => p.position !== pos)] as FreeAgent[]) {
        // One man a position: the rule reads nothing else of him.
        for (const cut of POSITIONS.map((x) => team.positions[x].players.at(-1) as PlayerView)) {
          const a = w.want({ op: "evaluateMove", move: { sign: sign.id, cut: cut.id } }, "move").preview.answer;
          const want = a.code === "positionMax" ? `the most is ${a.max}` : a.code === "positionMin" ? `you need ${a.min}` : null;
          const off = whoOff(team, sign, cut);
          if (want === null) expect(off, `${seed} ${sign.position} for ${cut.position}: ${JSON.stringify(a)}`).toBeNull();
          else expect(off, `${seed} ${sign.position} for ${cut.position}`).toContain(want);
          codes.set(a.code, (codes.get(a.code) ?? 0) + 1);
        }
      }
    }
    for (const c of ["accepted", "positionMax", "positionMin"]) expect(codes.get(c) ?? 0, c).toBeGreaterThan(10);
  });

  it("the row says it, in words and to a screen reader, and Enter gives the reason", async () => {
    const r = await rig(full);
    await toFree(r, healthy(full, "WR"));
    await r.key("s");
    count(r, 2, 1);
    expect(r.text()).toContain(`53 of 53. Pick 1 to cut for ${short(healthy(full, "WR").name)}.`);
    const lines = whoLines(mine(worker(prep, full)), healthy(full, "WR"), 53);
    expect(lines.map((l) => l.p.overall)).toEqual([...lines.map((l) => l.p.overall)].sort((a, b) => a - b));
    expect(lines).toHaveLength(53);
    expect(r.top["sel"]).toBe(lines.findIndex((l) => l.off === null));
    const k = lines.findIndex((l) => l.p.position === "K");
    await r.key("Home");
    for (let i = 0; i < k; i++) await r.key("ArrowDown");
    const row = (r.frame().querySelectorAll("tr") as unknown as FakeEl[])[k + 1] as FakeEl;
    expect(row.getAttribute("aria-disabled")).toBe("true");
    expect(row.getAttribute("aria-label")).toContain("Can't go: you need 1 kicker.");
    expect(row.textContent).toContain("Can't go");
    await r.key("Enter");
    expect([r.top.id, r.status]).toEqual(["whoGoes", "Cut him: you need 1 kicker."]);
    // A hurt man can go.
    const h = lines.find((l) => l.depth === "Out 3 games");
    expect(h?.off).toBeNull();
  });
});

describe("the Sign row's states", () => {
  it("SA2: four choices, one decision; Left and Right step, and the list follows", async () => {
    const r = await rig(open);
    const [a, b] = pool(worker(prep, open)).filter((p) => p.position === "WR" && p.gamesLeft === undefined && !p.cutThisSeason) as [FreeAgent, FreeAgent];
    await toFree(r, a);
    count(r, 4, 1);
    expect(r.rows().map((x) => x.key)).toEqual(["Left", "Right", "S", "Esc"]);
    expect(r.text()).toContain(a.name);
    r.holdBack = "evaluateMove";
    await r.key("ArrowRight");
    expect(r.text()).toContain(b.name);
    expect(r.row("S")).toMatchObject({ on: false, reason: "checking" });
    await r.key("s");
    expect([moves(r).length, r.status]).toEqual([0, "Sign him: checking."]);
    r.release();
    await r.settle();
    expect(r.row("S").on).toBe(true);
    await r.key("Escape");
    expect([r.top.id, selected(r)]).toEqual(["freeAgents", b.id]);
  });

  it("a late answer for the man before is dropped", async () => {
    const r = await rig(open);
    await toFree(r, healthy(open, "WR"));
    r.holdBack = "evaluateMove";
    await r.key("ArrowRight");
    await r.key("ArrowRight");
    const last = (r.top["players"] as FreeAgent[])[r.top["index"] as number] as FreeAgent;
    r.release();
    await r.settle();
    const { preview } = r.top as unknown as { preview: { after: TeamSummary } };
    expect(preview.after.positions[last.position].players.map((p) => p.id)).toContain(last.id);
  });

  it("closed, cut this season, and a full position", async () => {
    // His own cut is on the list, and can't be signed back.
    let r = await rig(open);
    const cut = pool(worker(prep, open)).find((p) => p.cutThisSeason) as FreeAgent;
    await toFree(r, cut);
    expect(r.row("S")).toMatchObject({ on: false, reason: "you cut him this season" });
    await r.key("s");
    expect([moves(r).length, r.status]).toEqual([0, "Sign him: you cut him this season."]);

    const w = worker(prep, open);
    w.want({ op: "startUserGame" }, "userGame");
    r = await rig(w.state);
    await toFree(r, healthy(open, "WR"));
    expect(r.row("S")).toMatchObject({ on: false, reason: "finish or quit your game first" });

    // Running backs to the maximum, with a spot still open.
    const x = worker(prep, open);
    while (sum(x).positions.RB.count < sum(x).positions.RB.max) move(x, healthy(x.state, "RB").id, sum(x).playerCount < 53 ? null : (sum(x).positions.LB.players.at(-1)?.id as string));
    move(x, null, sum(x).positions.WR.players.at(-1)?.id as string);
    expect(sum(x).playerCount).toBe(52);
    r = await rig(x.state);
    await toFree(r, healthy(x.state, "RB"));
    expect(r.row("S")).toMatchObject({ on: true, note: "You have 6 running backs, the most allowed. You'll pick which one to cut." });
    await r.key("s");
    const lines = whoLines(mine(worker(prep, x.state)), healthy(x.state, "RB"), 53);
    expect(new Set(lines.filter((l) => l.off === null).map((l) => l.p.position))).toEqual(new Set(["RB"]));
    expect(lines.find((l) => l.p.position === "WR")?.off).toBe("you'd have 7 running backs, the most is 6");
  });

  it("only kickers and punters are free: All says where they are", () => {
    const r = worker(prep, open);
    const kicks = pool(r).filter((p) => p.position === "K" || p.position === "P");
    expect(freeLines(kicks, null, "All", "overall")).toEqual([]);
    expect(noFreeText("All", false, true)).toBe("Only kickers and punters are free. They're on the K and P tabs.");
    expect(noFreeText("All", false, false)).toBe("No free agents.");
  });
});

describe("SA10: no press does more than one move", () => {
  it("S held, or pressed twice, signs one man and leaves the list as it is", async () => {
    const r = await rig(open);
    const p = healthy(open, "WR");
    await toFree(r, p);
    await press(r, "s", true);
    expect([r.top.id, moves(r).length]).toEqual(["faCard", 0]);
    await press(r, "s");
    const now = (): unknown[] => [r.top.id, r.top["sort"], r.top["tab"], selected(r), r.status, moves(r).length];
    const was = now();
    expect(was[0]).toBe("freeAgents");
    for (const [k, repeat] of [["s", true], ["s", false], ["Enter", false], ["1", true]] as const) {
      await press(r, k, repeat);
      expect(now(), k).toEqual(was);
    }
    Object.assign(r.hh.app, { cutAt: performance.now() - 5_000 });
    await press(r, "s", true);
    expect(now()).toEqual(was);
    await press(r, "s");
    expect(r.top["sort"]).toBe(1);
  });

  it("at 53, S then Enter twice, or any of them held, cuts and signs nobody", async () => {
    const r = await rig(full);
    await toFree(r, healthy(full, "WR"));
    await press(r, "s");
    for (const k of ["s", "Enter", "1", "c"]) await press(r, k, true);
    expect(r.top.id).toBe("whoGoes");
    await press(r, "Enter");
    for (const k of ["Enter", "1", "s"]) await press(r, k, true);
    expect(r.top.id).toBe("moveSheet");
    await press(r, "Enter");
    expect([r.top.id, moves(r).length]).toEqual(["whoGoes", 0]);
    await r.key("Escape");
    expect([r.top.id, r.rows()[r.highlight]?.key]).toEqual(["faCard", "S"]);
  });

  it("a Sign pressed while the last move is saving waits, and is dropped when he steps to another man", async () => {
    const r = await rig(open);
    await toFree(r, healthy(open, "WR"));
    const hold = { words: { waiting: "Saving the move.", failed: "" }, before: null, next: [] };
    (r.hh.app["fr"] as unknown as { season: { saveHold: unknown } }).season.saveHold = hold;
    await r.key("s");
    expect([r.status, moves(r).length, hold.next.length]).toEqual(["Saving the move.", 0, 1]);
    await r.key("ArrowRight");
    r.hh.call("settleHold");
    await r.settle();
    expect(moves(r)).toHaveLength(0);
  });
});

describe("a tap on a move's row", () => {
  /** A press and release on a row, `ms` after its screen opened, by touch or mouse. `between` runs with the pointer down. */
  const tapping = (r: OfficeRig) => {
    let now = performance.now();
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    let at = "";
    Object.assign(r.hh.app, { clicks: new ClickPicker(), rowKeyAt: () => at, tileAt: () => null, releaseTile: () => undefined });
    return {
      wait: (ms: number): void => void (now += ms),
      stop: (): void => clock.mockRestore(),
      tap: async (key: string, pointerType = "touch", between: () => Promise<void> = () => Promise.resolve()): Promise<void> => {
        at = key;
        const e = { pointerType, button: 0, target: new FakeEl("button"), ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined };
        r.hh.call("onRowPointerDown", e);
        await between();
        r.hh.call("onRowPointerUp", e);
        await r.settle();
      },
    };
  };

  it.each(["touch", "mouse"])("does nothing just after its screen opened, by %s: Sign him, Cut and sign, and Cut; Back works at once", async (by) => {
    let r = await rig(open);
    let t = tapping(r);
    try {
      await toFree(r, healthy(open, "WR"));
      t.wait(200);
      expect(r.row("S").on).toBe(true);
      await t.tap("S", by);
      expect([r.top.id, moves(r).length]).toEqual(["faCard", 0]);
      await t.tap("Esc", by);
      expect(r.top.id).toBe("freeAgents");
      await r.key("Enter");
      t.wait(600);
      await t.tap("S", by);
      expect([r.top.id, moves(r).length]).toEqual(["freeAgents", 1]);

      t.stop();
      r = await rig(full);
      t = tapping(r);
      await toFree(r, healthy(full, "WR"));
      await r.key("s");
      await r.key("Enter");
      expect(r.top.id).toBe("moveSheet");
      t.wait(200);
      expect(r.row("1").on).toBe(true);
      await t.tap("1", by);
      expect([r.top.id, moves(r).length]).toEqual(["moveSheet", 0]);
      await t.tap("Esc", by);
      expect(r.top.id).toBe("whoGoes");

      await r.hub();
      await r.key("3");
      await r.key("ArrowDown");
      await r.key("Enter");
      t.wait(200);
      await t.tap("C", by);
      expect(r.top.id).toBe("fCard");
      t.wait(400);
      await t.tap("C", by);
      expect(r.top.id).toBe("moveSheet");
      t.wait(200);
      await t.tap("1", by);
      expect([r.top.id, moves(r).length]).toEqual(["moveSheet", 0]);
      t.wait(400);
      await t.tap("1", by);
      expect([r.top.id, moves(r).length]).toEqual(["fRoster", 1]);
    } finally {
      t.stop();
    }
  });

  it("counts from the opening, not the preview, and a press that began while the row was off makes no move", async () => {
    const r = await rig(open);
    const t = tapping(r);
    try {
      r.holdBack = "evaluateMove";
      await toFree(r, healthy(open, "WR"));
      t.wait(600);
      await t.tap("S");
      expect(r.status).toBe("Sign him: checking.");
      await t.tap("S", "touch", async () => {
        r.release();
        await r.settle();
      });
      expect([r.row("S").on, r.top.id, moves(r).length]).toEqual([true, "faCard", 0]);
      // The preview is in and the screen long open: no further wait.
      await t.tap("S");
      expect([r.top.id, moves(r).length]).toEqual(["freeAgents", 1]);
    } finally {
      t.stop();
    }
  });
});

describe("a spot open", () => {
  it("S pressed while a failed signing is undone never opens Who goes", async () => {
    const r = await rig(open);
    await toFree(r, healthy(open, "WR"));
    // The save's failure is held until he is on the next card.
    let fail: () => void = () => undefined;
    Object.assign(r.hh.app, {
      storeFranchise: (_save: unknown, failed: () => string) => {
        fail = () => void Object.assign(r.hh.app, { status: failed() });
      },
    });
    await r.key("s");
    expect(r.state.rosters[ME]).toHaveLength(53);
    Object.assign(r.hh.app, { cutAt: null });
    await r.key("Enter");
    expect(r.top.id).toBe("faCard");
    fail();
    const said = r.status;
    expect(said).toMatch(/^Couldn't save\./);
    // Between the failure and the undone franchise, and again before the fresh roster is in.
    r.press("s");
    expect(r.top.id).toBe("faCard");
    r.holdBack = "teamSummary";
    await r.settle();
    expect([r.top.id, r.status]).toEqual(["faCard", said]);
    await r.key("s");
    expect(r.top.id).toBe("faCard");
    r.release();
    await r.settle();
    expect(r.state.rosters[ME]).toHaveLength(52);
    expect([r.top.id, moves(r).length, r.row("S").on, r.row("S").note]).toEqual(["faCard", 1, true, undefined]);
  });

  it("Who goes takes nobody then, however it was reached", async () => {
    const r = await rig(open);
    r.hh.call("openOverlay", { id: "whoGoes", sign: healthy(open, "WR"), sel: 0 });
    expect(r.text()).not.toContain("Pick 1 to cut");
    expect(r.text()).toContain("52 of 53. You have a spot open.");
    expect(r.row("Enter")).toMatchObject({ on: false, reason: "you have a spot open, so nobody has to go" });
    await r.key("Enter");
    expect(r.top.id).toBe("whoGoes");
  });
});

describe("a position at its most", () => {
  it("counts him in the last man's place: never past the most allowed, and what the signing does", async () => {
    const x = worker(prep, full);
    while (sum(x).positions.RB.count < 6) move(x, healthy(x.state, "RB").id, sum(x).positions.LB.players.at(-1)?.id as string);
    const auto = structuredClone(x.state);
    // His own order too: the last man first.
    for (let i = 0; i < 5; i++) x.want({ op: "moveUpDepth", position: "RB", playerId: sum(x).positions.RB.players.at(-1 - i)?.id as string }, "depth");
    const seen = new Set<string>();
    for (const base of [auto, structuredClone(x.state)]) {
      const w = worker(prep, base);
      const team = mine(w);
      expect(team.summary.positions.RB.players.some((p) => team.facts?.hurt.some((h) => h.playerId === p.id))).toBe(true);
      const last = team.summary.positions.RB.players.at(-1) as PlayerView;
      const men = pool(w).filter((p) => p.position === "RB" && !p.cutThisSeason);
      for (const p of [...men.slice(0, 5), ...men.slice(-2)]) {
        const { place, of } = placeOn(p, team);
        expect(of).toBe(6);
        expect(place).toBeLessThanOrEqual(6);
        const y = worker(prep, base);
        expect(move(y, p.id, last.id)).toBe("accepted");
        expect(`${place}`, `RB ${p.overall}`).toBe(placeIn(y, p).split(" of ")[0]);
        seen.add(`${place}`);
        expect(signLines(p, team, null)[0]).toMatch(new RegExp(`\\b${place}(st|nd|rd|th) of 6 at RB`));
      }
    }
    expect(seen.size).toBeGreaterThan(1);
    const r = await rig(auto);
    await toFree(r, healthy(auto, "RB"));
    expect(r.text()).toContain("You have 6 running backs, the most allowed. You'll pick which one to cut.");
  });

  it("six healthy backs and a worse one: 6th of 6, ahead of nobody", () => {
    const players = [90, 80, 70, 60, 50, 40].map((overall, i) => ({ id: `r${i}`, name: `A R${i}`, position: "RB", overall })) as unknown as PlayerView[];
    const team = { summary: { positions: { RB: { players, count: 6, min: 1, max: 6 } } }, facts: { hurt: [] } } as unknown as MyTeam;
    const p = (overall: number, depthRank: number): FreeAgent => ({ id: "x", name: "B X", position: "RB", overall, depthRank, cutThisSeason: false }) as unknown as FreeAgent;
    expect(signLines(p(30, 7), team, null)).toEqual(["He'd be 6th of 6 at RB."]);
    expect(signLines(p(75, 3), team, null)).toEqual(["He'd be 3rd of 6 at RB, ahead of A. R2."]);
    expect(freeLines([p(30, 7)], team, "RB", "overall")[0]?.team).toBe("6th of 6");
  });
});
