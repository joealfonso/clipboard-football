// One fixed color slot per team (docs/specs/m4-fixed-team-colors.md, milestone B): the map covers
// data/teams/names.json exactly, every surface reads it by nickname, and a nickname it doesn't have
// takes its league index mod 8.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { leagueFromSeed } from "../../sim/src/loop/league";
import { leagueTeams } from "../../sim/src/franchise/league";
import { loadFranchise } from "../../../scripts/franchise/data";
import { loadGameData } from "../../../scripts/game/data";
import type { FranchiseTeam } from "@clipboard-football/shared";
import { clipInk } from "../src/ui/clipboard";
import { teamScene } from "../src/ui/field";
import { teamSlot } from "../src/ui/franchiseMenu";
import { fieldInk, matchupSlots, slotOf, SWATCHES, TEAM_MARKER, TEAM_SLOTS } from "../src/ui/tokens";
import { installFakeDom, type FakeEl } from "./fake-dom";
import { fillOf, teamPlate } from "../src/ui/draftDom";
import { teamCell } from "../src/ui/seasonDom";
import { partnerLine } from "../src/ui/tradeDom";

installFakeDom();

const names = (JSON.parse(readFileSync(join(import.meta.dirname, "../../../data/teams/names.json"), "utf8")) as { teams: { place: string; nickname: string }[] }).teams;

/** The spec's table, typed out: slot -> teams, the slot's "Picked for" team first. */
const TABLE: readonly (readonly string[])[] = [
  ["Lanterns", "Embers", "Foxes", "Prospectors"],
  ["Comets", "Lumberjacks", "Drovers", "Wranglers"],
  ["Herons", "Mariners", "Cyclones", "Stingrays"],
  ["Otters", "Quarrymen", "Lynx", "Masons"],
  ["Smelters", "Badgerhounds", "Anchors", "Outriders"],
  ["Sentinels", "Stags", "Owls", "Rattlers"],
  ["Loons", "Cranes", "Coyotes", "Gales"],
  ["Kingfishers", "Pelicans", "Ospreys", "Pilots"],
];

describe("B1: the map", () => {
  it("has exactly the 32 nicknames of names.json, four a slot, as the spec's table", () => {
    expect(names).toHaveLength(32);
    expect(Object.keys(TEAM_SLOTS).sort()).toEqual(names.map((t) => t.nickname).sort());
    expect(TEAM_SLOTS).toEqual(Object.fromEntries(TABLE.flatMap((ts, k) => ts.map((t) => [t, k]))));
  });
});

describe("B2: a team keeps its color in any league, under any id", () => {
  it("quick play and franchise leagues hold all 32 teams, each in its slot", () => {
    const game = loadGameData();
    const data = loadFranchise({}, game);
    const ids = new Map<string, Set<string>>();
    for (const seed of [1, 2, 3, 2026]) {
      const quick = leagueFromSeed(game, seed).teams.map((t) => t.name);
      expect([...quick].sort()).toEqual(names.map((t) => `${t.place} ${t.nickname}`).sort());
      const made = leagueTeams(data, seed);
      if (!made.ok) throw new Error(JSON.stringify(made.error));
      expect(made.value).toHaveLength(32);
      for (const t of made.value) {
        expect(teamSlot(t.id, t.nickname), t.nickname).toBe(TEAM_SLOTS[t.nickname]);
        ids.set(t.nickname, (ids.get(t.nickname) ?? new Set()).add(t.id));
      }
    }
    // The ids really moved, or the check above proves nothing.
    expect([...ids.values()].filter((s) => s.size > 1).length).toBeGreaterThan(20);
  });

  it("the franchise screens' swatch, plate, table cell (a seed before the name too) and trade partner read it", () => {
    const el = (x: HTMLElement): FakeEl => x as unknown as FakeEl;
    for (const { nickname } of names) {
      const fill = SWATCHES[TEAM_SLOTS[nickname] as number] as string;
      for (const id of ["T00", "T05", "T31"]) {
        expect(fillOf(id, nickname)).toBe(fill);
        expect(el(teamPlate(id, nickname, "x")).style["--team-fill"]).toBe(fill);
        for (const cell of [teamCell(id, nickname, false), teamCell(id, nickname, false, "td", 3), partnerLine({ id, nickname, name: `Any ${nickname}`, record: "" })]) {
          expect(el(cell).querySelector(".swatch")?.style["background"]).toBe(fill);
        }
      }
    }
    expect(el(teamCell("T00", "Herons", false, "td", 3)).textContent).toBe(" 3 Herons");
    expect(el(teamCell("T00", "Herons", false)).textContent).toBe(" Herons");
  });
});

describe("B3: one matchup, one pair of slots", () => {
  const base = { los: 50, firstDown: 60, endZoneYards: 10 };
  it("the menu's diagram and the field take matchupSlots of the two teams' own slots, whatever the indexes", () => {
    let moved = 0;
    for (const a of names) {
      for (const h of names) {
        if (a === h) continue;
        const own = { away: TEAM_SLOTS[a.nickname] as number, home: TEAM_SLOTS[h.nickname] as number };
        const s = matchupSlots(own.away, own.home);
        expect(s.away).toBe(own.away);
        if (s.home !== own.home) moved++;
        const teams = { away: { index: 13, nickname: a.nickname }, home: { index: 13, nickname: h.nickname } };
        const clip = clipInk(teams);
        expect([clip.O.fill, clip.X.fill]).toEqual([TEAM_MARKER[s.away], TEAM_MARKER[s.home]]);
        const ink = fieldInk(own.away, own.home);
        const scene = teamScene(teams, "away", base);
        expect([scene.ink?.O.fill, scene.ink?.X.fill]).toEqual([ink.away.fill, ink.home.fill]);
        expect(scene.endZones).toEqual({ bottom: ink.away.endZone, top: ink.home.endZone });
      }
    }
    // The spec's figure: 416 of the 992 ordered pairs move the home team off its own color.
    expect(moved).toBe(416);
  });
});

describe("B4: a nickname with no slot", () => {
  it("takes its index mod 8 and throws nothing, names of object members included", () => {
    for (const nickname of ["Thunderbirds", "", "constructor", "toString", "__proto__"]) {
      for (const [index, k] of [[0, 0], [7, 7], [8, 0], [31, 7]] as const) expect(slotOf({ nickname, index })).toBe(k);
      expect(teamSlot("T10", nickname)).toBe(2);
      expect(teamSlot("nonsense", nickname)).toBe(0);
    }
  });

  it("an old franchise's removed team keeps an index color beside kept teams' fixed ones", () => {
    const old: Pick<FranchiseTeam, "id" | "nickname">[] = [{ id: "T09", nickname: "Grizzlies" }, { id: "T10", nickname: "Lanterns" }];
    expect(old.map((t) => teamSlot(t.id, t.nickname))).toEqual([1, 0]);
  });
});
