// Tests for data/teams/places.json (real US cities and states/regions by nickname, display-only, in no hash).

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { parseTeamPlaces } from "@clipboard-football/shared/team-places";
import type { FranchiseTeam, Position, PositionSummary, TeamSummary as RosterSummary } from "@clipboard-football/shared";
import { loadData } from "../src/engine/data";
import type { FromWorker, LeagueFacts } from "../src/engine/protocol";
import { prepare, Session, uiDataOf } from "../src/engine/session";
import { jumpToLetter, teamLine } from "../src/ui/franchiseMenu";
import { franchiseGameTeam } from "../src/ui/season";
import { championBlock } from "../src/ui/seasonDom";
import { placeOf, setTeamPlaces } from "../src/ui/tokens";
import { simCodeHash } from "../vite.config";
import { FakeEl, installFakeDom, MOTION, TEMPLATES } from "./fake-dom";
import { scriptedAnswer } from "./support";
import { repoFetch } from "./worker-harness";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const REPO = join(import.meta.dirname, "../../..");
const PLACES_FILE = "data/teams/places.json";
type StepMsg = Extract<FromWorker, { t: "step" }>;

afterAll(() => setTeamPlaces(undefined));

async function load(patch: Readonly<Record<string, string>> = {}): Promise<Awaited<ReturnType<typeof loadData>>> {
  vi.stubGlobal("fetch", repoFetch(patch));
  try {
    return await loadData(() => undefined);
  } finally {
    vi.unstubAllGlobals();
    installFakeDom();
  }
}

const rawPlaces = (): { places: Record<string, unknown>; schemaVersion: unknown; designed: unknown; note?: unknown } =>
  JSON.parse(readFileSync(join(REPO, PLACES_FILE), "utf8")) as never;

const withPlaces = (edit: (p: Record<string, unknown>) => void): string => {
  const f = rawPlaces();
  edit(f.places);
  return JSON.stringify(f);
};

describe("data/teams/places.json validation", () => {
  const names = (JSON.parse(readFileSync(join(REPO, "data/teams/names.json"), "utf8")) as { teams: { nickname: string }[] }).teams.map((t) => t.nickname);

  it("maps every nickname in names.json to a unique, non-empty real US city or state/region", () => {
    const f = rawPlaces();
    expect(names).toHaveLength(36);
    expect(Object.keys(f.places).sort()).toEqual([...names].sort());
    expect([f.schemaVersion, f.designed]).toEqual([1, true]);
    const parsed = parseTeamPlaces(f, names);
    expect(Object.keys(parsed)).toHaveLength(36);
    expect(new Set(Object.values(parsed).map((p) => p.toLowerCase())).size).toBe(36);
    expect(parsed["Lanterns"]).toBe("New England");
    expect(parsed["Otters"]).toBe("Minnesota");
    expect(parsed["Gales"]).toBe("Chicago");
    expect(parsed["Outriders"]).toBe("Arizona");
  });

  const BAD: readonly (readonly [string, (p: Record<string, unknown>) => void])[] = [
    ["a missing team", (p) => void delete p["Herons"]],
    ["an unknown team", (p) => void (p["Nobodies"] = "Omaha")],
    ["an empty place", (p) => void (p["Herons"] = "   ")],
    ["a duplicate place (case-insensitive)", (p) => void (p["Herons"] = "new england")],
  ];

  it.each(BAD)("parseTeamPlaces rejects %s", (_, edit) => {
    expect(() => parseTeamPlaces(JSON.parse(withPlaces(edit)), names)).toThrow();
  });

  it("loadData rejects malformed places.json and names the file", async () => {
    for (const [what, text] of [
      ["missing", withPlaces(BAD[0]![1])],
      ["unknown", withPlaces(BAD[1]![1])],
      ["empty", withPlaces(BAD[2]![1])],
      ["duplicate", withPlaces(BAD[3]![1])],
      ["JSON", "{"],
    ] as const) {
      await expect(load({ [PLACES_FILE]: text }), what).rejects.toMatchObject({ file: PLACES_FILE });
    }
  });
});

describe("places.json is display-only and in no hash", () => {
  const edited = withPlaces((p) => Object.assign(p, { Lanterns: "Providence", Herons: "Baton Rouge" }));

  it("editing places.json changes loaded places without changing dataHash, franchiseDataHash, or breaking saves", async () => {
    const before = await load();
    const after = await load({ [PLACES_FILE]: edited });
    expect(before.teamPlaces["Lanterns"]).toBe("New England");
    expect([after.teamPlaces["Lanterns"], after.teamPlaces["Herons"]]).toEqual(["Providence", "Baton Rouge"]);
    expect(after.dataHash).toBe(before.dataHash);
    if (!before.franchise.ok || !after.franchise.ok) throw new Error("franchise data failed to load");
    expect(after.franchise.franchiseDataHash).toBe(before.franchise.franchiseDataHash);

    const sent: FromWorker[] = [];
    const s = new Session(
      prepare(before.data, before.clockSense, before.dataHash, "code", before.teamCodes, null, null, null, before.teamPlaces),
      (m) => sent.push(structuredClone(m)),
    );
    s.handle({ t: "newGame", leagueSeed: 2026, seed: 5, human: "home" });
    const first = sent[0] as StepMsg;
    expect(first.matchup.home.place).toBe(before.teamPlaces[first.matchup.home.nickname]);
    expect(first.matchup.away.place).toBe(before.teamPlaces[first.matchup.away.nickname]);
    // Canonical sim team name and player pool keep names.json identifiers so staffFor and animation hashes never shift.
    const rawHome = before.data.teamNames.teams.find((t) => t.nickname === first.matchup.home.nickname);
    expect(first.matchup.home.name).toBe(`${rawHome?.place} ${rawHome?.nickname}`);
    expect(first.matchup.home.pool.name).toBe(`${rawHome?.place} ${rawHome?.nickname}`);

    for (let i = 0; i < 6; i++) s.handle({ t: "answer", answer: scriptedAnswer((sent.at(-1) as StepMsg).request as never) });
    const last = sent.at(-1) as StepMsg;
    expect(JSON.stringify(last.save)).not.toMatch(/teamPlaces|places\.json/);
    const got: FromWorker[] = [];
    new Session(
      prepare(after.data, after.clockSense, after.dataHash, "code", after.teamCodes, null, null, null, after.teamPlaces),
      (m) => got.push(structuredClone(m)),
    ).handle({ t: "resume", save: structuredClone(last.save) });
    expect(got[0]).toMatchObject({ t: "step", resumed: true, request: last.request, state: last.state });
  });

  it("simCodeHash covers neither places.json nor packages/shared/display/team-places.ts", () => {
    const tmp = mkdtempSync(join(tmpdir(), "team-places-"));
    try {
      for (const d of ["packages/sim/src", "packages/shared/src", "packages/shared/display", "data/teams"]) {
        cpSync(join(REPO, d), join(tmp, d), { recursive: true });
      }
      const h = simCodeHash(tmp);
      expect(h).toBe(simCodeHash(REPO));
      writeFileSync(join(tmp, PLACES_FILE), edited);
      writeFileSync(join(tmp, "packages/shared/display/team-places.ts"), "export {};\n");
      expect(simCodeHash(tmp)).toBe(h);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("UI placeOf wiring", () => {
  it("resolves real cities when teamPlaces is set and falls back cleanly when unset", async () => {
    installFakeDom();
    const loaded = await load();
    const p = prepare(loaded.data, loaded.clockSense, loaded.dataHash, "code", loaded.teamCodes, null, null, null, loaded.teamPlaces);
    expect(uiDataOf(p, TEMPLATES, MOTION, loaded.teamColors, loaded.teamPlaces).teamPlaces).toEqual(loaded.teamPlaces);
    expect("teamPlaces" in uiDataOf(p, TEMPLATES, MOTION, loaded.teamColors)).toBe(false);

    const teams: FranchiseTeam[] = [
      { id: "T00", place: "Harborview", nickname: "Lanterns", conference: "founders", division: "North" },
      { id: "T01", place: "Westerly", nickname: "Gales", conference: "founders", division: "North" },
    ];
    const league: LeagueFacts = {
      rounds: 10,
      conferences: [{ id: "founders", name: "Founders Conference" }],
      units: { offense: ["QB"], defense: ["DL"], specialTeams: ["K"] },
      maxPerSide: 3,
    };

    setTeamPlaces(undefined);
    expect(placeOf("Lanterns", "Harborview")).toBe("Harborview");
    expect(teamLine(teams[0]!, league)).toBe("Harborview Lanterns, Founders Conference, North");
    expect(jumpToLetter(teams, 0, "w")).toBe(1);

    setTeamPlaces(loaded.teamPlaces);
    expect(placeOf("Lanterns", "Harborview")).toBe("New England");
    expect(teamLine(teams[0]!, league)).toBe("New England Lanterns, Founders Conference, North");
    expect(jumpToLetter(teams, 0, "c")).toBe(1);
    expect(jumpToLetter(teams, 1, "n")).toBe(0);

    const emptyPos = (position: Position): PositionSummary => ({
      position,
      players: [],
      count: 0,
      min: 0,
      target: 0,
      max: 0,
      neededToStart: 0,
      neededToTarget: 0,
      startersAverage: null,
    });
    const emptySummary: RosterSummary = {
      teamId: "T00",
      playerCount: 0,
      averages: { offense: null, defense: null, specialTeams: null, team: null, roster: null },
      ranks: { offense: null, defense: null, specialTeams: null, team: null, roster: null },
      positions: {
        QB: emptyPos("QB"), RB: emptyPos("RB"), WR: emptyPos("WR"), TE: emptyPos("TE"), OL: emptyPos("OL"),
        DL: emptyPos("DL"), LB: emptyPos("LB"), CB: emptyPos("CB"), S: emptyPos("S"), K: emptyPos("K"), P: emptyPos("P"),
      },
    };
    const gameTeam = franchiseGameTeam("T00", teams[0], emptySummary, 0);
    expect(gameTeam.place).toBe("New England");
    expect(gameTeam.name).toBe("New England Lanterns");

    const champ = championBlock(teams[0], "T00", true) as unknown as FakeEl;
    expect(champ.textContent).toContain("New England");
    expect(champ.textContent).not.toContain("Harborview");
    setTeamPlaces(undefined);
  });
});
