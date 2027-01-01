// The front office's screens (docs/specs/m6a-screens-build.md, slice 1): the App over a real franchise
// worker with roster moves on. SA2, SA3, SA4, SA10, SA15 and SA16.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, PlayerView, TeamSummary } from "@clipboard-football/shared";
import type { DecisionRequest } from "../src/engine/types";
import { ClickPicker } from "../src/ui/click";
import { FakeEl, installFakeDom } from "./fake-dom";
import { drafted, ME, prepare, short, summary, worker, type Prep } from "./m5-roster-spec-support";
import { OfficeRig } from "./office-off.record";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });

let prep: Prep;
let on: FranchiseState;
let off: FranchiseState;
beforeAll(() => {
  installFakeDom(1280, 720);
  prep = prepare();
  off = drafted(prep, 31);
  const w = worker(prep);
  w.want({ op: "create", seed: 32, userTeam: ME, draftSlot: "random", standouts: true, closeCalls: false, office: { moves: true } }, "opened");
  w.want({ op: "setAutoDraft", on: true }, "draft");
  w.want({ op: "runDraft" }, "draft");
  on = structuredClone(w.state);
});

const rig = async (save: FranchiseState = on): Promise<OfficeRig> => (await new OfficeRig(prep).load(save)) as OfficeRig;
const spare = (s: FranchiseState): PlayerView => summary(prep, s).positions.WR.players.at(-1) as PlayerView;
/** From the hub to a man's card, on the offense. */
const toCard = async (r: OfficeRig, id: string): Promise<void> => {
  await r.key("3");
  await r.to(id);
  await r.key("Enter");
  expect(r.top.id).toBe("fCard");
};
const decisions = /^(hubPlay|hubSim|fMoveUp|fAutomatic|fCut|moveDo)$/;
const count = (r: OfficeRig, rows: number, picks: number): void => {
  // `rows` above seven fails in rows() itself.
  expect([r.rows().length, r.rows().filter((x) => decisions.test(x.action)).length], r.top.id).toEqual([rows, picks]);
};

describe("SA2 and SA4: the way in and back", () => {
  it("5 then 1 opens Trade, and Esc goes back through Front office to the hub's row 5", async () => {
    const r = await rig();
    count(r, 7, 2);
    expect(r.row("5")).toMatchObject({ label: "Front office", on: true, note: "Trades open until after week 9." });
    await r.key("5");
    expect([r.top.id, r.highlight]).toEqual(["office", 0]);
    count(r, 3, 0);
    expect(r.row("1")).toMatchObject({ label: "Trades", note: "Open until after week 9" });
    expect(r.row("2").note).toBe("53 of 53 on your roster");
    await r.key("1");
    expect(r.stack.map((o) => o.id)).toEqual(["title", "hub", "office", "trade", "tradePartner"]);
    await r.key("Enter");
    expect(r.top.id).toBe("trade");
    await r.key("Escape");
    expect([r.top.id, r.highlight]).toEqual(["office", 0]);
    await r.key("Escape");
    expect([r.top.id, r.highlight]).toEqual(["hub", 4]);
  });

  it("with trading closed Front office opens on Free agents, which can still be read", async () => {
    const w = worker(prep, on);
    const mine = w.state.season.schedule.find((g) => g.week === 1 && (g.home === ME || g.away === ME)) as { id: string };
    w.want({ op: "simGame", gameId: mine.id }, "sim");
    const r = await rig(structuredClone(w.state));
    expect(r.row("5")).toMatchObject({ on: true, note: "Finish this week's games first." });
    await r.key("5");
    expect(r.highlight).toBe(1);
    await r.key("1");
    expect(r.status).toBe("Trades: finish this week's games first.");
    await r.key("2");
    expect(r.text()).toContain("Signings are closed: finish this week's games first.");
    expect((r.top["players"] as unknown[]).length).toBeGreaterThan(0);
    await r.hub();
    await r.key("3");
    await r.key("Enter");
    count(r, 6, 3);
    expect(r.row("C")).toMatchObject({ on: false, reason: "finish this week's games first" });
  });

  it("free agents: position, sort and the list, and Enter opens his card", async () => {
    const r = await rig();
    await r.key("5");
    await r.key("2");
    expect(r.sent().map((q) => q.op)).toContain("freeAgents");
    count(r, 4, 0);
    expect(r.rows().map((x) => x.key)).toEqual(["1", "S", "Enter", "Esc"]);
    const names = (): string[] => (r.frame().querySelectorAll("tr") as unknown as FakeEl[]).slice(1).map((tr) => tr.textContent);
    const all = names().length;
    // Kickers and punters are on their own tabs, as in the draft room.
    const kicks = (r.top["players"] as PlayerView[]).filter((p) => p.position === "K" || p.position === "P").length;
    expect(kicks).toBeGreaterThan(0);
    expect(all).toBe(on.players.length - 32 * 53 - kicks);
    expect(r.text()).toContain("Kickers and punters are on the K and P tabs.");
    expect(r.text()).toContain("53 of 53 on your roster.");
    await r.key("ArrowDown");
    expect(r.top["sel"]).toBe(1);
    expect(r.html()).toMatch(/aria-activedescendant="fa-/);
    await r.key("Enter");
    expect([r.top.id, r.top["index"]]).toEqual(["faCard", 1]);
    await r.key("Escape");
    expect([r.top.id, r.top["sel"], r.top["tab"]]).toEqual(["freeAgents", 1, 0]);
    await r.key("ArrowRight");
    expect(r.row("1").note).toBe("QB");
    await r.key("ArrowLeft");
    await r.key("ArrowLeft");
    expect(r.row("1").note).toBe("P");
    await r.key("s");
    expect(r.row("S").note).toBe("Place on your team");
    expect(names()[0]).toMatch(/P\d+\d(st|nd) of 2$/);
    await r.key("Escape");
    expect([r.top.id, r.highlight]).toEqual(["office", 1]);
  });

  it("a refused list says so, and only a slow one says it is loading", async () => {
    const r = await rig();
    await r.key("5");
    r.holdBack = "freeAgents";
    await r.key("2");
    expect([r.status, r.text().includes("No free")]).toEqual(["", false]);
    Object.assign(r.hh.app, { working: true });
    expect(r.status).toBe("Loading free agents...");
    Object.assign(r.hh.app, { working: false });
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    r.hh.call("onOfficeReply", "freeAgents", { op: "error", request: "freeAgents", error: { code: "noFranchise" } }, 0);
    err.mockRestore();
    expect(r.text()).toContain("Couldn't load free agents. Go back and try again.");
  });
});

describe("SA3: Continue never shows the other hub", () => {
  it("not with the teams reply held back, and not for the franchise opened next", async () => {
    const r = new OfficeRig(prep);
    const go = async (save: FranchiseState): Promise<string[]> => {
      r.hh.call("storeFranchise", structuredClone(save));
      r.fives.length = 0;
      r.holdBack = "teams";
      await r.key(String(r.rows().find((x) => x.action === "franchise")?.key));
      await r.key(String(r.rows().find((x) => x.action === "franchiseContinue")?.key));
      expect(r.top.id).toBe("hub");
      const held = r.fives.length;
      expect(held).toBeGreaterThan(1);
      r.release();
      await r.settle();
      expect(r.fives.length).toBeGreaterThan(held);
      return [...new Set(r.fives)];
    };
    // The startup probe's facts, asked with no franchise open.
    r.hh.call("frSend", { op: "teams", seed: 1 }, "probe");
    await r.settle();
    expect(await go(on)).toEqual(["Front office"]);
    r.hh.call("leaveSeason");
    expect(await go(off)).toEqual(["Trades"]);
    r.hh.call("leaveSeason");
    expect(await go(on)).toEqual(["Front office"]);
  });
});

describe("SA10: cutting takes two different keys", () => {
  it("C then Enter, and C held, cut nobody; C then 1 cuts him", async () => {
    const r = await rig();
    const him = spare(on);
    await toCard(r, him.id);
    count(r, 6, 3);
    expect(r.rows().map((x) => x.key)).toEqual(["Left", "Right", "M", "A", "C", "Esc"]);
    await r.key("c");
    expect([r.top.id, r.highlight]).toEqual(["moveSheet", 1]);
    count(r, 2, 1);
    await r.key("Enter");
    expect([r.top.id, r.state.rosters[ME]?.length]).toEqual(["fCard", 53]);

    const held = (k: string, repeat: boolean): void => r.hh.call("onKey", { key: k, repeat, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    held("c", true);
    expect(r.top.id).toBe("fCard");
    held("c", false);
    for (let i = 0; i < 20; i++) {
      held("c", true);
      await r.settle();
    }
    expect([r.top.id, r.state.rosters[ME]?.length]).toEqual(["moveSheet", 53]);
    expect(r.asked.filter((q) => q.op === "makeMove")).toHaveLength(0);

    const { preview } = r.top as unknown as { preview: { after: { averages: { offense: number } } } };
    const said = r.text();
    expect(said).toContain(`Cut ${short(him.name)}?`);
    expect(said).toContain("You can't sign him back this season.");
    await r.key("1");
    expect(r.asked.filter((q) => q.op === "makeMove")).toEqual([{ op: "makeMove", move: { sign: null, cut: him.id } }]);
    expect(r.state.rosters[ME]).not.toContain(him.id);
    expect([r.top.id, r.status, r.spoken.at(-1)]).toEqual(["fRoster", `${short(him.name)} is cut.`, `${short(him.name)} is cut.`]);
    // The numbers it promised are the roster's now, and the save has it.
    expect(summary(prep, r.state).averages.offense).toBe(preview.after.averages.offense);
    expect((r.hh.app["fr"] as unknown as { record: { save: FranchiseState } }).record.save.rosters[ME]).toHaveLength(52);
  });

  it("the highlight goes to the next man, or the last; the sheet names who has his place", async () => {
    const r = await rig();
    const wr = summary(prep, on).positions.WR.players;
    const [him, next] = [wr[1] as PlayerView, wr[2] as PlayerView];
    await r.key("3");
    await r.to(wr[0]?.id as string);
    await r.key("Enter");
    await r.key("ArrowRight");
    await r.key("c");
    expect(r.text()).toContain(`WR ${him.overall}, 2nd at WR.${short(next.name)}, ${next.overall}, moves up to 2nd.You'd have ${wr.length - 1} wide receivers.`);
    await r.key("1");
    const at = (): string => r.lines()[r.top["sel"] as number]?.id as string;
    expect(at()).toBe(next.id);
    // The last man of the unit: clamped to the list's new end.
    await r.key("End");
    const last = r.lines().at(-1)?.id;
    await r.key("Enter");
    await r.key("c");
    await r.key("1");
    expect(r.lines().map((l) => l.id)).not.toContain(last);
    expect(at()).toBe(r.lines().at(-1)?.id);
  });

  it("a man his position needs can't be cut, and the row says why", async () => {
    const r = await rig();
    await r.key("3");
    await r.key("ArrowLeft");
    await r.key("Enter");
    expect(r.row("C")).toMatchObject({ on: false, reason: "you need 1 kicker" });
    await r.key("c");
    expect([r.top.id, r.status]).toEqual(["fCard", "Cut: you need 1 kicker."]);
  });

  it("another team's card and Pick your guy's roster have no Cut", async () => {
    const r = await rig();
    r.hh.call("openRoster", "T05");
    await r.settle();
    await r.key("Enter");
    expect(r.rows().some((x) => x.key === "C")).toBe(false);
    await r.key("c");
    expect(r.top.id).toBe("fCard");
  });

  it("a save that fails puts him back, everywhere", async () => {
    const r = await rig();
    const him = spare(on);
    await toCard(r, him.id);
    await r.key("c");
    // No IndexedDB here: with storage on, the write fails.
    Object.assign(r.hh.app, { storage: true });
    await r.key("1");
    await vi.waitUntil(() => r.status.startsWith("Couldn't"), { timeout: 5_000 });
    await r.settle();
    expect(r.status).toBe(`Couldn't save. ${short(him.name)} wasn't cut.`);
    expect(r.state.rosters[ME]).toContain(him.id);
    expect(r.lines().map((l) => l.id)).toContain(him.id);
    await r.hub();
    expect(r.row("5").note).toBe("Trades open until after week 9.");
  });

  it("1 held, or pressed twice, cuts one man and leaves the roster as it is", async () => {
    const r = await rig();
    const him = spare(on);
    const held = async (k: string): Promise<void> => {
      r.hh.call("onKey", { key: k, repeat: true, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
      await r.settle();
    };
    await toCard(r, him.id);
    await r.key("c");
    await held("1");
    expect([r.top.id, r.state.rosters[ME]?.length]).toEqual(["moveSheet", 53]);
    await r.key("1");
    const was = [r.top.id, r.top["unit"], r.top["sel"], `${short(him.name)} is cut.`];
    const now = (): unknown[] => [r.top.id, r.top["unit"], r.top["sel"], r.status];
    expect(now()).toEqual(was);
    for (const k of ["1", "Enter"]) {
      await r.key(k);
      expect(now(), k).toEqual(was);
    }
    // Held past the second press's time: still the same press. A new one is Unit again.
    Object.assign(r.hh.app, { cutAt: performance.now() - 5_000 });
    await held("1");
    expect(now()).toEqual(was);
    await r.key("1");
    expect(r.top["unit"]).toBe(1);
  });

  it("the draft recap's cards have no Cut, with the season's view in too", async () => {
    const r = await rig();
    Object.assign(r.hh.app, { stack: [{ id: "title" }, { id: "draftRecap" }] });
    r.hh.call("act", r.top, { key: "3", label: "", on: true, action: "recapLeague" });
    await r.settle();
    await r.key("Escape");
    expect(r.top.id).toBe("draftRecap");
    r.hh.call("act", r.top, { key: "2", label: "", on: true, action: "recapRoster" });
    await r.settle();
    await r.key("Enter");
    expect(r.top.id).toBe("fCard");
    expect(r.rows().map((x) => x.action)).not.toContain("fCut");
    await r.key("c");
    expect(r.top.id).toBe("fCard");
  });

  it.each(["a cut", "Move up"])("a save that fails after %s puts Pregame's teams back", async (what) => {
    const r = await rig();
    await r.key("1");
    expect(r.top.id).toBe("pregame");
    const play = (): { summaries: Map<string, TeamSummary>; matchup: unknown } => (r.hh.app["fr"] as unknown as { season: { play: { summaries: Map<string, TeamSummary>; matchup: unknown } } }).season.play;
    const teams = structuredClone(play().summaries.get(ME));
    const matchup = structuredClone(play().matchup);
    r.hh.call("openRoster", ME);
    await r.settle();
    await r.key("ArrowDown");
    Object.assign(r.hh.app, { storage: true });
    if (what === "a cut") {
      await r.key("Enter");
      await r.key("c");
      await r.key("1");
    } else await r.key("m");
    expect(play().summaries.get(ME)).not.toEqual(teams);
    await vi.waitUntil(() => r.status.startsWith("Couldn't"), { timeout: 5_000 });
    await r.settle();
    expect(play().summaries.get(ME)).toEqual(teams);
    expect(play().matchup).toEqual(matchup);
  });

  it("a refused cut says why and changes nothing", async () => {
    const r = await rig();
    const him = spare(on);
    await toCard(r, him.id);
    await r.key("c");
    // His game starts behind the sheet's back.
    r.fs.handle({ op: "startUserGame" });
    await r.key("1");
    expect(r.status).toBe("Finish or quit your game first.");
    expect(r.row("1")).toMatchObject({ on: false, reason: "finish or quit your game first" });
    expect(r.state.rosters[ME]).toHaveLength(53);
    await r.key("Escape");
    expect(r.top.id).toBe("fCard");
  });
});

describe("SA15: cutting his guy", () => {
  it("warns first; then the hub says he is gone, after a reload too, and another can be picked", async () => {
    const w = worker(prep, on);
    const view = w.want({ op: "trainingView" }, "training").view;
    const guy = view.candidates.find((c) => c.position === "WR" && c.star !== null && c.star.reachable && c.star.trainingsToGo > 1) as { playerId: string; name: string };
    const chosen = w.want({ op: "setProject", playerId: guy.playerId }, "training").view;
    w.want({ op: "trainProject", rating: chosen.project?.choices.find((c) => c.blocked === null)?.rating as string }, "training");
    const last = guy.name.split(" ").slice(1).join(" ");

    let r = await rig(structuredClone(w.state));
    await toCard(r, guy.playerId);
    await r.key("c");
    expect(r.text()).toContain(`${last} is your guy. If you cut him, you'll pick another.`);
    await r.key("1");
    await r.hub();
    expect(r.row("6").label).toBe(`${last} is gone. Pick your guy`);
    r = await rig(structuredClone(r.state));
    expect(r.row("6").label).toBe(`${last} is gone. Pick your guy`);
    expect(r.text()).not.toContain("was traded");
    await r.key("6");
    await r.key("1");
    expect(r.top.id).toBe("hub");
    expect(r.row("6").label).toMatch(/^Your guy: /);
  });
});

describe("SA16: one man short", () => {
  it("the hub says so, and he can play and sim the week", async () => {
    const r = await rig();
    expect(r.row("5").note).not.toContain("open roster");
    await toCard(r, spare(on).id);
    await r.key("c");
    await r.key("1");
    await r.hub();
    expect(r.row("5").note).toBe("1 open roster spot. Trades open until after week 9.");
    expect([r.row("1").on, r.row("2").on]).toEqual([true, true]);
    await r.key("5");
    expect(r.row("2").note).toBe("52 of 53 on your roster");
    await r.hub();

    // His game, played to its end with 52.
    const w = worker(prep, r.state);
    let g = w.want({ op: "startUserGame" }, "userGame");
    while (g.result === null) g = w.want({ op: "answerUserGame", answer: scriptedAnswer(g.request as DecisionRequest, 7) }, "userGame");
    expect(w.state.season.results).toHaveLength(1);

    await r.key("1");
    expect(r.top.id).toBe("pregame");
    await r.key("Escape");
    await r.key("2");
    await r.hub();
    expect(r.state.season.results.length).toBeGreaterThan(1);
    expect(r.state.rosters[ME]).toHaveLength(52);
    expect(r.row("5").note).toContain("1 open roster spot.");
  });
});

describe("a tap", () => {
  it("that picked its row keeps the focus the next screen placed: the browser's late mousedown takes none", async () => {
    const r = await rig();
    const row = new FakeEl("button");
    row.setAttribute("data-key", "5");
    const down = { pointerType: "touch", button: 0, target: row, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined };
    Object.assign(r.hh.app, { clicks: new ClickPicker(), rowKeyAt: () => "5", tileAt: () => null, clickScreen: () => r.top, releaseTile: () => undefined });
    const late = (): boolean => {
      const prevented = vi.fn();
      r.hh.call("onRowMouseDown", { preventDefault: prevented });
      return prevented.mock.calls.length > 0;
    };
    r.hh.call("onRowPointerDown", down);
    // A mouse's own mousedown comes here, before the release: it focuses as ever.
    expect(late()).toBe(false);
    r.hh.call("onRowPointerUp", down);
    expect(r.top.id).toBe("office");
    expect(late()).toBe(true);
  });
});
