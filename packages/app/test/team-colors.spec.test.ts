// docs/specs/m4-fixed-team-colors.md, milestone B, on the app's own screens: the new-franchise swatch
// and team select (B2), a franchise game's pregame face-off, matchup and field, started and resumed
// (B3), the main menu's Continue swatches and clipboard diagram (B2, B3), and the values and pairing
// rule B leaves as they were (B5). team-slots.test.ts holds the map's coverage (B1) and fallback (B4).

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, FranchiseTeam } from "@clipboard-football/shared";
import { leagueTeams } from "../../sim/src/franchise/league";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest } from "../src/engine/types";
import { clipInk } from "../src/ui/clipboard";
import { teamScene } from "../src/ui/field";
import { keepTeam } from "../src/ui/franchiseMenu";
import * as S from "../src/ui/screens";
import { fieldInk, matchupInk, matchupSlots, SWATCHES, TEAM_END_ZONE, TEAM_MARKER, TEAM_OUTLINE, TEAM_TRIM } from "../src/ui/tokens";
import { appHarness, installFakeDom, type FakeEl } from "./fake-dom";
import { simGame } from "./sim-games";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 900_000, hookTimeout: 900_000 });

const data = loadFranchise();

// The spec's table, typed out (not read from tokens.ts).
const TABLE = [
  ["Lanterns", "Embers", "Foxes", "Prospectors"],
  ["Comets", "Lumberjacks", "Drovers", "Wranglers"],
  ["Herons", "Mariners", "Cyclones", "Stingrays"],
  ["Otters", "Quarrymen", "Lynx", "Masons"],
  ["Smelters", "Badgerhounds", "Anchors", "Outriders"],
  ["Sentinels", "Stags", "Owls", "Rattlers"],
  ["Loons", "Cranes", "Coyotes", "Gales"],
  ["Kingfishers", "Pelicans", "Ospreys", "Pilots"],
];
const slotFor = (nickname: string): number => TABLE.findIndex((r) => r.includes(nickname));
const fillFor = (nickname: string): string => SWATCHES[slotFor(nickname)] as string;

const league = (seed: number): FranchiseTeam[] => {
  const r = leagueTeams(data, seed);
  if (!r.ok) throw new Error("no league");
  return r.value;
};

const store = new Map<string, string>();
beforeAll(() => {
  installFakeDom(1280, 720);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
});
installFakeDom();

const norm = (c: string | undefined): string => (c ?? "").toUpperCase();

describe("B5: values and pairing are what they were", () => {
  it("token values", () => {
    expect([...SWATCHES]).toEqual(["#F29A2E", "#C62F2F", "#3263D2", "#C3CCD3", "#1D1E22", "#7A4EBA", "#B99BE8", "#45A8E6"]);
    expect([...TEAM_END_ZONE]).toEqual(["#B85A1E", "#CC4A3C", "#3263D2", "#5E6B78", "#62666C", "#7A4EBA", "#7656B0", "#1F6FA8"]);
    expect([...TEAM_TRIM]).toEqual(["#CBBFAC", "#C0C2C7", "#B8C4D6", "#8E9CAE", "#1D1E22", "#C0BACD", "#C6BEB0", "#C9BFAE"]);
    expect([...TEAM_MARKER]).toEqual(["#B85A1E", "#C62F2F", "#3263D2", "#5E6B78", "#1D1E22", "#7A4EBA", "#7656B0", "#1F6FA8"]);
    expect(TEAM_OUTLINE).toHaveLength(8);
  });

  it("matchupSlots gives, for each of the 64 slot pairs, what the parent commit gave", () => {
    // home slot by [away][home], recorded from 51100d1's tokens.ts.
    const HOME = Array.from({ length: 8 }, (_, a) => Array.from({ length: 8 }, (_, h) => matchupSlots(a, h).home).join("")).join(" ");
    expect(HOME).toBe(RECORDED);
  });
});

/** matchupSlots(away, home).home, away by away, as 51100d1 computed it. */
const RECORDED = "11244511 03334667 03334660 11255567 01255567 03334777 11234111 11334511";

/** A franchise game through the App and a real FranchiseSession; drawing and timers are no-ops. */
function gameApp() {
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: {} });
  const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  const fs = new FranchiseSession(prepared, (m: FromWorker) => hh.call("onWorker", structuredClone(m)));
  const inert: unknown = new Proxy({}, { get: (_t, p) => (p === "then" ? undefined : () => (p === "play" ? Promise.resolve() : p === "marks" ? [] : p === "shown" ? null : undefined)) });
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    client: {
      send: (m: ToWorker) => {
        if (m.t === "franchise") queue.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req });
        if (m.t === "box" && m.franchise === true) fs.box(m.tag);
      },
    },
    storage: false,
    hasSave: false,
    checking: false,
    pressed: null,
    queue: Promise.resolve(),
    render: () => undefined,
    renderStatus: () => undefined,
    renderTopBar: () => undefined,
    renderRail: () => undefined,
    applyMode: () => undefined,
    wait: () => Promise.resolve(),
    persist: () => undefined,
    intro: null,
    flights: inert,
    animator: inert,
    screenTrail: { open: () => undefined, close: () => 0 },
    reducedQuery: { matches: true },
  });
  const pump = (): void => {
    for (let k = 0; queue.length > 0 && k < 100_000; k++) {
      const q = queue.shift() as { id?: number; req: FranchiseRequest };
      fs.handle(structuredClone(q.req), q.id);
    }
  };
  const settle = async (): Promise<void> => {
    for (let k = 0; k < 1000; k++) {
      pump();
      await (hh.app as unknown as { queue: Promise<void> }).queue;
      if (queue.length === 0) return;
    }
  };
  const key = (k: string): void => {
    hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    pump();
  };
  const top = () => (hh.app["stack"] as ({ id: string } & Record<string, unknown>)[]).at(-1) as { id: string } & Record<string, unknown>;
  return { hh, app: hh.app, pump, settle, key, top };
}

describe("B2: setup screens show the team's fixed color, not its league index's", () => {
  it("the new-franchise swatch and team block, and every team select row, for two league seeds", () => {
    let indexWouldDiffer = 0;
    for (const seed of [2026, 7]) {
      const a = gameApp();
      (a.app as unknown as { fr: { record: null } }).fr.record = null;
      a.key("3");
      const f = a.top()["f"] as { seed: number; team: FranchiseTeam | null };
      f.seed = seed;
      f.team = null;
      (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed }, "setupTeams");
      a.pump();
      const teams = league(seed);
      indexWouldDiffer += teams.filter((t, i) => i % 8 !== slotFor(t.nickname)).length;
      const chosen = f.team as unknown as FranchiseTeam;
      expect(norm(a.hh.call<S.ScreenModel>("screenModel").rows[0]?.swatch)).toBe(norm(fillFor(chosen.nickname)));
      a.key("1");
      expect(a.top().id).toBe("franchiseTeam");
      for (const sel of [0, 13, 31]) {
        a.top()["sel"] = sel;
        const frame = a.hh.call<FakeEl>("menuFrame");
        const rows = [...frame.querySelectorAll("tr")].filter((r) => r.querySelector(".swatch") !== null);
        expect(rows).toHaveLength(32);
        for (const r of rows) {
          const nick = teams.find((t) => r.textContent.includes(`${t.place} ${t.nickname}`))?.nickname as string;
          expect(norm(r.querySelector(".swatch")?.style["background"]), nick).toBe(norm(fillFor(nick)));
        }
        const block = frame.querySelector(".team-block") as FakeEl;
        const shown = teams.find((t) => block.textContent.includes(t.nickname))?.nickname as string;
        expect(norm(block.style["--team-fill"]), shown).toBe(norm(fillFor(shown)));
      }
    }
    expect(indexWouldDiffer).toBeGreaterThan(30);
  });

  it("settled 1: a redrawn seed keeps the chosen team by name, with its own color, for any seed", () => {
    const chosen = league(2026)[3] as FranchiseTeam;
    for (let seed = 1; seed <= 200; seed++) {
      const k = keepTeam(chosen, league(seed));
      expect(k.moved).toBeNull();
      expect(k.team?.nickname).toBe(chosen.nickname);
    }
  });
});

describe("B3: a franchise game has one pair of slots from pregame to field, resumed or not", () => {
  it("pregame face-off, the matchup, the field; then after a reload", async () => {
    const a = gameApp();
    (a.app as unknown as { fr: { record: null } }).fr.record = null;
    a.key("3");
    const f = a.top()["f"] as { seed: number; team: unknown; slot: number };
    f.seed = 2026;
    f.team = null;
    (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed: 2026 }, "setupTeams");
    a.pump();
    f.slot = 6;
    for (const k of ["4", "Escape", "2", "1", "1"]) a.key(k);
    expect(a.top().id).toBe("hub");

    const app = a.app as unknown as {
      fr: { record: { writtenAt: string; save: FranchiseState }; season: { play: { game: { home: string; away: string }; matchup: { home: { index: number; nickname: string }; away: { index: number; nickname: string } } | null } | null } };
      seasonFaceoff: (g: unknown, p: boolean) => Record<"away" | "home", { fill: string }>;
    };
    const check = (what: string): { away: string; home: string } => {
      const play = app.fr.season.play;
      const m = play?.matchup;
      if (play === null || m === null || m === undefined) throw new Error(`${what}: no matchup`);
      const teams = league(2026);
      for (const side of ["away", "home"] as const) {
        const t = teams.find((x) => x.id === play.game[side]) as FranchiseTeam;
        expect(m[side].nickname, what).toBe(t.nickname);
        expect(m[side].index, `${what} ${side} slot`).toBe(slotFor(t.nickname));
      }
      const own = [slotFor(m.away.nickname), slotFor(m.home.nickname)] as const;
      const face = app.seasonFaceoff(play.game, false);
      const want = matchupInk(own[0], own[1]);
      expect([face.away.fill, face.home.fill], what).toEqual([want.away.fill, want.home.fill]);
      const scene = teamScene(m, "away", { los: 50, firstDown: 60, endZoneYards: 10 } as never);
      const field = fieldInk(own[0], own[1]);
      expect([scene.ink?.O.fill, scene.ink?.X.fill], what).toEqual([field.away.fill, field.home.fill]);
      expect(a.hh.call<{ away: string; home: string }>("swatches", m), what).toEqual({ away: want.away.fill, home: want.home.fill });
      return { away: want.away.fill, home: want.home.fill };
    };

    // Hub: Play goes to Pregame.
    a.key("1");
    await a.settle();
    expect(a.top().id).toBe("pregame");
    const first = check("pregame");

    // Start, a few answers, then quit to the hub and reload from the stored record.
    a.key("1");
    await a.settle();
    const game = () => a.app["game"] as unknown as { request: DecisionRequest | null } | null;
    for (let n = 0; n < 6; n++) {
      const req = game()?.request ?? null;
      if (req === null) break;
      a.hh.call("sendAnswer", game(), scriptedAnswer(req, 5));
      await a.settle();
    }
    expect(check("in the game")).toEqual(first);
    (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "save" }, "probe");
    a.pump();
    let save: FranchiseState | null = null;
    const b = gameApp();
    {
      // The stored record as the storage module would hand it back.
      const fsSave = (a.app as unknown as { fr: { record: { save: FranchiseState } } }).fr.record.save;
      save = JSON.parse(JSON.stringify(fsSave)) as FranchiseState;
    }
    (b.app as unknown as { fr: Record<string, unknown> }).fr["record"] = { writtenAt: "2026-12-26T00:00:00.000Z", save };
    (b.app as unknown as { fr: Record<string, unknown> }).fr["stored"] = { seed: 2026, phase: "season", team: league(2026).find((t) => t.id === save?.settings.userTeam) };
    for (const k of ["3", "1"]) b.key(k);
    await b.settle();
    expect(b.top().id).toBe("hub");
    b.key("1");
    await b.settle();
    const resumed = b.app as unknown as typeof app;
    const m = resumed.fr.season.play?.matchup;
    if (m === null || m === undefined) throw new Error("resumed: no matchup");
    expect([m.away.index, m.home.index]).toEqual([slotFor(m.away.nickname), slotFor(m.home.nickname)]);
    expect(b.hh.call<{ away: string; home: string }>("swatches", m)).toEqual(first);
  });
});

describe("B2, B3: the main menu reads a save peek by nickname", () => {
  it("Continue swatches and the clipboard diagram, whatever the peek's indexes", () => {
    const a = gameApp();
    a.app["hasSave"] = true;
    // Herons (cobalt) at Mariners (cobalt): a clash, so the home team moves; indexes point elsewhere.
    for (const [away, home] of [["Herons", "Mariners"], ["Pilots", "Embers"], ["Grizzlies", "Lanterns"]] as const) {
      const peek = { away: { index: 9, nickname: away }, home: { index: 20, nickname: home }, human: "home" as const, score: { away: 0, home: 0 }, period: 1, clock: 900, regulation: 4, final: false, started: true };
      a.app["peek"] = peek;
      const want = matchupSlots(slotFor(away) < 0 ? 9 % 8 : slotFor(away), slotFor(home));
      const note = a.hh.call<{ swatches?: { away: string; home: string } }>("continueNote");
      expect(note.swatches).toEqual({ away: SWATCHES[want.away], home: SWATCHES[want.home] });
      const clip = clipInk(peek);
      expect([clip.O.fill, clip.X.fill]).toEqual([TEAM_MARKER[want.away], TEAM_MARKER[want.home]]);
    }
  });
});
