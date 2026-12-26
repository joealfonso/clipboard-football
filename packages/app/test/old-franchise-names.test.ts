// A franchise saved before the name list was cut to 32 (docs/specs/m4-fixed-team-colors.md, "Existing
// saves"): it keeps the names in its save on every screen, though the league its seed gives today has
// other teams under the same ids. Kept teams wear their fixed color, a removed one its index mod 8.
// The App is driven against a real FranchiseSession on today's data, from a save made on the old names.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, FranchiseTeam } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { GAME_FILES, loadGameData } from "../../../scripts/game/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, Matchup, ToWorker } from "../src/engine/protocol";
import { readStoredFranchise, storedTeams } from "../src/ui/franchiseMenu";
import { clipInk } from "../src/ui/clipboard";
import { matchupSlots, SWATCHES, TEAM_MARKER, TEAM_SLOTS } from "../src/ui/tokens";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { SAMPLE_TEAM_NAMES } from "./sample-team-names";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

const SEED = 2026;
const REMOVED = ["Thunderbirds", "Mustangs", "Grizzlies", "Avalanche"];
const prep = (data: ReturnType<typeof loadFranchise>, digit: string): ReturnType<typeof prepareFranchise> => prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, digit.repeat(64), "2".repeat(64));
const today = prep(loadFranchise(), "1");
const before = prep(loadFranchise({}, loadGameData({ override: { [GAME_FILES.teamNames]: SAMPLE_TEAM_NAMES } })), "4");

function session(p: typeof today): (req: FranchiseRequest) => FranchiseReply {
  const out: FranchiseReply[] = [];
  const fs = new FranchiseSession(p, (m) => {
    if (m.t !== "franchise") throw new Error(`${m.t} instead of a franchise reply`);
    out.push(structuredClone(m.res));
  });
  return (req) => {
    fs.handle(structuredClone(req));
    return out.at(-1) as FranchiseReply;
  };
}
function get<O extends FranchiseReply["op"]>(r: FranchiseReply, op: O): Extract<FranchiseReply, { op: O }> {
  if (r.op !== op) throw new Error(`expected ${op}, got ${JSON.stringify(r).slice(0, 200)}`);
  return r as Extract<FranchiseReply, { op: O }>;
}

let drafting: FranchiseState;
let season: FranchiseState;
let user: FranchiseTeam;
let now: readonly FranchiseTeam[];

beforeAll(() => {
  installFakeDom(1280, 720);
  const ask = session(before);
  const old = get(ask({ op: "teams", seed: SEED }), "teams").teams;
  user = old.find((t) => t.nickname === "Grizzlies") as FranchiseTeam;
  expect(user, "the old league of this seed has the Grizzlies").toBeDefined();
  get(ask({ op: "create", seed: SEED, userTeam: user.id, draftSlot: 6, standouts: false, closeCalls: false }), "opened");
  get(ask({ op: "runDraft", through: "nextUserPick" }), "draft");
  drafting = get(ask({ op: "save" }), "saved").save;
  get(ask({ op: "setAutoDraft", on: true }), "draft");
  get(ask({ op: "runDraft", through: "end" }), "draft");
  season = get(ask({ op: "save" }), "saved").save;
  now = get(session(today)({ op: "teams", seed: SEED }), "teams").teams;
});

type Top = { id: string } & Record<string, unknown>;

/** The App on today's data with `save` as its stored franchise, opened with Continue. */
function opened(save: FranchiseState) {
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: {} });
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  const fs = new FranchiseSession(today, (m) => hh.call("onWorker", structuredClone(m)));
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    client: { send: (m: ToWorker) => void (m.t === "franchise" && queue.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req })) },
    storage: false,
    hasSave: false,
    checking: false,
    render: () => undefined,
    renderStatus: () => undefined,
    screenTrail: { open: () => undefined, close: () => 0 },
    reducedQuery: { matches: true },
    animator: { stop: () => undefined, resume: () => undefined },
  });
  const pump = (): void => {
    for (let n = 0; queue.length > 0 && n < 10_000; n++) {
      const q = queue.shift() as { id?: number; req: FranchiseRequest };
      fs.handle(structuredClone(q.req), q.id);
    }
  };
  const fr = (hh.app as unknown as { fr: Record<string, unknown> }).fr;
  const stored = JSON.parse(JSON.stringify(save)) as unknown;
  fr["record"] = { writtenAt: "", save: stored };
  fr["stored"] = readStoredFranchise(stored);
  const top = (): Top => (hh.app["stack"] as Top[]).at(-1) as Top;
  const send = (req: FranchiseRequest, intent: string): void => {
    (hh.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend(req, intent);
    pump();
  };
  const key = (k: string): void => {
    hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    pump();
  };
  hh.call("restartFranchise");
  pump();
  return { hh, fr, top, key, send, frame: (): FakeEl => hh.call<FakeEl>("menuFrame") };
}

/** The slot of a stored team: its fixed slot, or a removed team's index mod 8. */
const ownSlot = (t: FranchiseTeam): number => TEAM_SLOTS[t.nickname] ?? Number(t.id.slice(1)) % 8;
const colorOf = (t: FranchiseTeam): string => SWATCHES[ownSlot(t)] as string;

/** Every team cell with a swatch in the frame as [nickname, swatch color]. */
const teamCells = (frame: FakeEl): (readonly [string, string])[] =>
  frame.querySelectorAll(".team").flatMap((c) => {
    const sw = c.querySelector(".swatch");
    return sw === null ? [] : [[c.textContent.replace(/ ?You$/, "").trim(), String(sw.style["background"])] as const];
  });

const byName = (rows: readonly (readonly [string, string])[]): (readonly [string, string])[] => [...rows].sort((a, b) => (a[0] < b[0] ? -1 : 1));

describe("a franchise saved on the old 36 names, opened on today's 32", () => {
  it("the save and today's league of its seed really disagree, and the save has removed teams", () => {
    expect(season.teams.filter((t, i) => t.nickname !== now[i]?.nickname).length).toBeGreaterThan(20);
    expect(season.teams.filter((t) => REMOVED.includes(t.nickname)).map((t) => t.nickname)).toContain("Grizzlies");
  });

  it("the worker: the save loads with its own teams, its game reply names them, and team select still gets today's league with it open", () => {
    const ask = session(today);
    const open = get(ask({ op: "load", save: JSON.parse(JSON.stringify(season)) as unknown }), "opened");
    expect(open.userTeam).toBe(user.id);
    expect(get(ask({ op: "teams", seed: SEED }), "teams").teams).toEqual(now);
    expect(get(ask({ op: "save" }), "saved").save.teams).toEqual(season.teams);
    const game = get(ask({ op: "startUserGame" }), "userGame");
    expect([game.home, game.away]).toContain(`${user.place} ${user.nickname}`);
  });

  it("the draft room: every pick's team and the You plate are the save's", () => {
    const a = opened(drafting);
    expect(a.top().id).toBe("draft");
    expect((a.fr["room"] as { teams: unknown }).teams).toEqual(drafting.teams);
    expect(a.frame().textContent).toContain("Grizzlies");
    a.key("c");
    expect(a.top().id).toBe("compare");
    const cells = teamCells(a.frame());
    expect(byName(cells)).toEqual(byName(drafting.teams.map((t) => [t.nickname, colorOf(t)] as const)));
  });

  it("the season: the League tables and the game's two teams are the save's, in name and color", () => {
    const a = opened(season);
    expect(a.top().id).toBe("hub");
    expect((a.fr["season"] as { teams: unknown }).teams).toEqual(season.teams);
    const pick = (label: RegExp): void => {
      const row = a.hh.call<{ rows: { key: string; label: string }[] }>("screenModel").rows.find((r) => label.test(r.label));
      if (row === undefined) throw new Error(`no row ${String(label)}`);
      a.key(row.key);
    };
    pick(/^League$/);
    expect(a.top().id).toBe("league");
    const names = new Map(season.teams.map((t) => [t.nickname, colorOf(t)]));
    const cells = teamCells(a.frame());
    expect(cells.length).toBeGreaterThan(0);
    for (const [n, c] of cells) expect(c, n).toBe(names.get(n));
    expect(cells.map(([n]) => n)).toContain("Grizzlies");
    a.key("Escape");
    pick(/^Play this game$/);
    const play = (a.fr["season"] as { play: { matchup: Matchup; game: { home: string; away: string } } }).play;
    const of = (id: string): FranchiseTeam => season.teams.find((t) => t.id === id) as FranchiseTeam;
    const { home, away } = play.matchup;
    expect([home.nickname, away.nickname]).toEqual([of(play.game.home).nickname, of(play.game.away).nickname]);
    const s = matchupSlots(ownSlot(of(play.game.away)), ownSlot(of(play.game.home)));
    const ink = clipInk(play.matchup);
    expect([ink.O.fill, ink.X.fill]).toEqual([TEAM_MARKER[s.away], TEAM_MARKER[s.home]]);
  });

  it("New franchise with the old one still stored: team select lists today's league, even on the same seed", () => {
    const a = opened(season);
    a.hh.call("openFranchiseSetup");
    const f = a.top()["f"] as { seed: number; teams: FranchiseTeam[] | null };
    f.seed = SEED;
    a.send({ op: "teams", seed: SEED }, "setupTeams");
    expect(f.teams).toEqual(now);
  });
});

describe("storedTeams", () => {
  it("reads a save's teams, and gives null for anything that doesn't carry them whole", () => {
    expect(storedTeams(season)).toEqual(season.teams);
    for (const bad of [undefined, null, 3, {}, { teams: null }, { teams: [] }, { teams: [null] }, { teams: [{ id: "T00", place: "Elm" }] }]) expect(storedTeams(bad)).toBeNull();
  });
});
