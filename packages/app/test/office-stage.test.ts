// The front office screens in the desktop frames (docs/specs/m6a-screens-build.md, section 9;
// docs/specs/m2-game-day-ui.md GD40 to GD45a): which frame each takes at each window, what is in it,
// that nothing is lost against the older frame, and that a phone and an older window keep theirs.

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, FreeAgent } from "@clipboard-football/shared";
import { ClickPicker } from "../src/ui/click";
import { drawnRows } from "../src/ui/close";
import { stageFrameKind } from "../src/ui/stage";
import { FakeEl, installFakeDom } from "./fake-dom";
import { ME, prepare, worker, type Prep } from "./m5-roster-spec-support";
import { OfficeRig } from "./office-off.record";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

let prep: Prep;
let full: FranchiseState;
beforeAll(() => {
  installFakeDom(1280, 720);
  prep = prepare();
  const w = worker(prep);
  w.want({ op: "create", seed: 32, userTeam: ME, draftSlot: "random", standouts: true, closeCalls: false, office: { moves: true } }, "opened");
  w.want({ op: "setAutoDraft", on: true }, "draft");
  w.want({ op: "runDraft" }, "draft");
  full = structuredClone(w.state);
});

type Window = "wide" | "desk" | "phone";
const at = (r: OfficeRig, w: Window): FakeEl => {
  Object.assign(r.hh.app, { desk: w !== "phone", wide: w === "wide", pageNow: () => ({ width: 1280, height: 720 }), growText: (el: unknown) => el });
  return r.frame();
};
const rig = async (): Promise<OfficeRig> => (await new OfficeRig(prep).load(structuredClone(full))) as OfficeRig;
const rowKeys = (f: FakeEl | null): (string | null)[] => (f?.querySelectorAll("button") ?? []).filter((b) => b.has("row")).map((b) => b.getAttribute("data-key"));

/** Each screen's opening keys from the hub, its frame on the wide stage and on a smaller desktop window, and something it must say. */
const SCREENS: readonly (readonly [id: string, keys: readonly string[], wide: string, desk: string | null])[] = [
  ["office", ["5"], "split", "split"],
  ["faCard", ["5", "2", "Enter"], "read", null],
  ["moveSheet", ["5", "2", "Enter", "s", "Enter"], "split", "split"],
];

describe("the frame each screen takes", () => {
  it.each(SCREENS)("%s", async (id, keys, wide, desk) => {
    expect([stageFrameKind(id, true), stageFrameKind(id, false)]).toEqual([wide, desk]);
    const r = await rig();
    for (const k of keys) await r.key(k);
    expect(r.top.id).toBe(id);
    const { rows } = r.hh.call<{ rows: { key: string }[] }>("screenModel");
    const older = at(r, "phone");
    expect(older.has("stage-frame")).toBe(false);
    for (const [w, kind] of [["wide", wide], ["desk", desk]] as const) {
      const f = at(r, w);
      expect([f.has("menu-frame"), f.has("stage-frame"), kind !== null && f.has(kind)], `${id}, ${w}`).toEqual([true, kind !== null, kind !== null]);
      if (kind === null) continue;
      expect(f.getAttribute("data-screen")).toBe(id);
      // One title, one status line, every command once, and all of them in the dock.
      expect(f.querySelectorAll("h1")).toHaveLength(1);
      expect(f.querySelectorAll(".status")).toHaveLength(1);
      const dock = f.querySelector(".sf-dock");
      const drawn = drawnRows(id, rows).map((x) => x.key);
      expect(rowKeys(dock)).toEqual(drawn);
      expect(rowKeys(f)).toEqual(drawn);
      expect(dock?.querySelector(".status")).not.toBeNull();
      // Every sentence of the older frame is in this one.
      for (const p of older.querySelectorAll("p").filter((x) => !x.has("status"))) expect(f.textContent, id).toContain(p.textContent);
      expect(f.classes.filter((c) => ["narrow", "card-frame", "move-sheet", "rows-split", "card-split"].includes(c))).toEqual([]);
    }
  });

  it("the free agents and Who goes keep the table screens' frame, as Roster does", async () => {
    const r = await rig();
    await r.key("3");
    const table = (w: Window): string => at(r, w).getAttribute("class") as string;
    const roster = table("wide");
    await r.hub();
    await r.key("5");
    await r.key("2");
    for (const id of ["freeAgents", "whoGoes"]) {
      expect(r.top.id).toBe(id);
      expect([stageFrameKind(id, true), stageFrameKind(id, false)]).toEqual([null, null]);
      for (const w of ["wide", "desk", "phone"] as const) for (const c of roster.split(" ")) expect(table(w).split(" "), `${id}, ${w}`).toContain(c);
      if (id === "freeAgents") for (const k of ["Enter", "s"]) await r.key(k);
    }
  });

  it("the hub's Front office row and the player card's Cut are in their frames", async () => {
    const r = await rig();
    const hub = at(r, "wide");
    expect(hub.has("hero")).toBe(true);
    expect(rowKeys(hub.querySelector(".sf-dock"))).toEqual(["1", "2", "3", "4", "5", "6", "Esc"]);
    expect(hub.textContent).toContain("Trades open until after week 9.");
    await r.key("3");
    await r.key("Enter");
    const card = at(r, "wide");
    expect(card.has("read")).toBe(true);
    expect(rowKeys(card.querySelector(".sf-dock"))).toEqual(["Left", "Right", "M", "A", "C"]);
  });
});

describe("a tap on a move's row in a desktop frame", () => {
  it("still waits out the second press after the screen opens, and Back doesn't", async () => {
    const r = await rig();
    let now = performance.now();
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    try {
      let frame = new FakeEl("div");
      let button: FakeEl | undefined;
      Object.assign(r.hh.app, { clicks: new ClickPicker(), tileAt: () => null, releaseTile: () => undefined, rowKeyAt: () => button?.getAttribute("data-key") ?? null });
      const tap = async (key: string): Promise<void> => {
        frame = at(r, "wide");
        button = frame.querySelector(".sf-dock")?.querySelectorAll("button").find((b) => b.getAttribute("data-key") === key);
        const e = { pointerType: "mouse", button: 0, target: button, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined };
        r.hh.call("onRowPointerDown", e);
        r.hh.call("onRowPointerUp", e);
        button?.fire("click", { detail: 1 });
        await r.settle();
      };
      for (const k of ["5", "2", "Enter", "s", "Enter"]) await r.key(k);
      const sent = (): number => r.asked.filter((q) => q.op === "makeMove").length;
      now += 200;
      await tap("1");
      expect([r.top.id, sent()]).toEqual(["moveSheet", 0]);
      await tap("Esc");
      expect(r.top.id).toBe("whoGoes");
      await r.key("Enter");
      const { sign } = r.top as unknown as { sign: FreeAgent };
      now += 600;
      await tap("1");
      expect([r.top.id, sent()]).toEqual(["freeAgents", 1]);
      expect(r.state.rosters[ME]).toContain(sign.id);
    } finally {
      clock.mockRestore();
    }
  });
});

describe("the desktop skin's rules for them", () => {
  const css = readFileSync(new URL("../src/game-day.css", import.meta.url), "utf8");
  it("the lists fill their sheet and the sheet's title fits two names, on desktop windows only", () => {
    expect(css).toMatch(/html\[data-stage\] \.main-menu table\.free-agents \{\s*width: 100%;/);
    expect(css).toMatch(/\.split\[data-screen="moveSheet"\] \.sf-title \{\s*font-size: min\(calc\(72px [^;]*11cqw\);/);
    const ours = [...css.matchAll(/^[^\n{}]*(free-agents|sheet-line|sign-line|moveSheet)[^\n{}]*\{/gm)].map((m) => m[0]);
    expect(ours.length).toBeGreaterThan(5);
    for (const sel of ours) expect(sel).toMatch(/^html\[data-stage/);
  });
});
