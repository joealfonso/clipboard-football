// The franchise hub's status line on the wide stage (docs/specs/m2-game-day-ui.md, GD45): with
// rosters on, the hub's seven rows fill the dock of a 720 px window, so every message is said over
// your season and the dock holds the rows alone. The restarted game's own words are in
// franchise-restarted.test.ts. Pixels were measured in a browser: the fake DOM lays nothing out.

import type { FranchiseState } from "@clipboard-football/shared";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { type FakeEl, installFakeDom } from "./fake-dom";
import { drafted, prepare, Rig, worker } from "./m5-roster-spec-support";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000 });
installFakeDom();

const now = prepare();
let week1: FranchiseState;
beforeAll(() => {
  week1 = drafted(now, 5);
});

/** Week 1's game started, its first request answered. */
function halfPlayed(): FranchiseState {
  const w = worker(now, week1);
  const { request } = w.want({ op: "startUserGame" }, "userGame");
  if (request === null) throw new Error("no request at the start");
  w.want({ op: "answerUserGame", answer: scriptedAnswer(request) }, "userGame");
  return w.want({ op: "save" }, "saved").save;
}

const wide = (rig: Rig): void => void Object.assign(rig.hh.app, { desk: true, wide: true });
const names = (el: FakeEl): string[] => (el.children as unknown as FakeEl[]).map((x) => ["rows", "status", "restart-line", "hub-result", "hub-standing", "hub-side"].find((c) => x.classList.contains(c)) ?? "");

/** The hub as drawn, its one status line written as renderStatus (a no-op on the Rig) writes it. */
function hub(rig: Rig): { readonly body: string[]; readonly said: string } {
  expect(rig.top.id).toBe("hub");
  const frame = rig.frame();
  const one = (sel: string): FakeEl => {
    const found = frame.querySelectorAll(sel) as unknown as FakeEl[];
    expect(found, sel).toHaveLength(1);
    return found[0] as FakeEl;
  };
  const status = one(".status");
  expect(names(one(".sf-dock"))).toEqual(["rows"]);
  rig.hh.call("writeStatus", status);
  return { body: names(one(".sf-body")), said: status.textContent };
}

describe("the hub's status line on the wide stage", () => {
  it("is over your season with nothing to say too, so a message moves nothing", async () => {
    const rig = await new Rig(now).load(week1);
    wide(rig);
    expect(rig.rows()).toHaveLength(7);
    expect(hub(rig)).toEqual({ body: ["status", "hub-standing", "hub-side"], said: "" });
  });

  it("keeps its room when the hub lies under the Franchise menu, so nothing behind the menu jumps", async () => {
    const rig = await new Rig(now).load(week1);
    wide(rig);
    await rig.key("Escape");
    expect(rig.top.id).toBe("franchiseMenu");
    const body = rig.frame().querySelectorAll(".sf-body")[0] as unknown as FakeEl;
    expect((body.children as unknown as FakeEl[])[0]?.classList.contains("hub-status")).toBe(true);
    // The menu's own line is the only one a message is written to.
    expect(body.querySelectorAll(".status")).toHaveLength(0);
  });

  it("says there that another version saved the franchise", async () => {
    const rig = await new Rig(now).load(week1);
    wide(rig);
    Object.assign(rig.hh.app["fr"] as object, { warnings: true });
    expect(hub(rig)).toEqual({ body: ["status", "hub-standing", "hub-side"], said: "This franchise was saved by another version. Some checks were skipped." });
  });

  it("is above a restarted game's own line, which stays while a message shows", async () => {
    const rig = await new Rig(now).load(halfPlayed());
    wide(rig);
    Object.assign(rig.hh.app["fr"] as object, { gameRestarted: true, warnings: true });
    expect(hub(rig)).toEqual({ body: ["status", "restart-line", "hub-standing", "hub-side"], said: "This franchise was saved by another version. Some checks were skipped." });
  });

  it("says there how a game your coach finished came out, under the game's own line, then why a row is off", async () => {
    const rig = await new Rig(now).load(halfPlayed());
    wide(rig);
    await rig.key("1");
    expect(rig.row("4").label).toBe("Finish it for me");
    await rig.key("4");
    // A second press too close to the first never confirms.
    await new Promise((r) => setTimeout(r, 1000));
    await rig.key("4");
    const done = hub(rig);
    expect(done.body).toEqual(["hub-result", "status", "hub-standing", "hub-side"]);
    expect(done.said).toMatch(/^Your coach finished the game: .+ \d+, .+ \d+\.$/);
    // Row 1 is off now ("your game is final"): its press says why, on the same line.
    await rig.key("1");
    expect(hub(rig)).toEqual({ body: done.body, said: "Play this game: your game is final." });
  });
});
