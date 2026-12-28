// A half-played franchise game from another build (docs/specs/m2-ai-coach-clock.md, C14): loading
// drops its log, so the season hub says the game starts again, through the App's own path (the title
// screen's check of the stored save, Franchise, Continue) over a real franchise worker.

import type { FranchiseState } from "@clipboard-football/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prepareFranchise } from "../src/engine/franchise";
import type { FranchiseRecord } from "../src/ui/storage";
import { type FakeEl, installFakeDom } from "./fake-dom";
import { data, drafted, prepare, Rig, worker } from "./m5-roster-spec-support";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000 });
installFakeDom();

const stored: { record: FranchiseRecord | undefined } = { record: undefined };
vi.mock("../src/ui/storage", async (orig) => ({ ...(await orig<typeof import("../src/ui/storage")>()), readFranchiseSave: () => Promise.resolve(stored.record) }));

const RESTARTED = "Your game couldn't be resumed in this version. It starts again from kickoff.";
const now = prepare();
/** The build before: the same data and rules under another code hash. */
const before = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "9".repeat(64));

/** Week 1's game started and its first request answered under `prep`. */
function halfPlayed(prep: typeof now): FranchiseState {
  const w = worker(prep, drafted(prep, 5));
  const { request } = w.want({ op: "startUserGame" }, "userGame");
  if (request === null) throw new Error("no request at the start");
  w.want({ op: "answerUserGame", answer: scriptedAnswer(request) }, "userGame");
  const { save } = w.want({ op: "save" }, "saved");
  expect(save.userGameInProgress?.log).toHaveLength(1);
  return save;
}

/** The App at the title screen, the stored save checked. */
async function atTitle(): Promise<Rig> {
  const rig = new Rig(now);
  await rig.hh.call<Promise<void>>("checkFranchise");
  await rig.settle();
  expect(rig.top.id).toBe("title");
  return rig;
}

async function toHub(rig: Rig): Promise<void> {
  await rig.key("3");
  expect(rig.top.id).toBe("franchise");
  await rig.key("1");
  expect(rig.top.id).toBe("hub");
}

const opened = (rig: Rig): string[] => rig.replies.flatMap((r) => (r.op === "opened" ? [r.userGame] : []));
const count = (text: string): number => text.split(RESTARTED).length - 1;
/** Every time the screen says it: in the frame, and in the status line, which renderStatus (a no-op here) would fill. */
const said = (rig: Rig): number => count(rig.frame().textContent ?? "") + count(rig.status);

describe("a half-played franchise game from another build", () => {
  let old: FranchiseState;
  beforeEach(() => {
    old ??= halfPlayed(before);
    stored.record = { writtenAt: "2026-12-26T12:00:00.000Z", save: old };
  });

  it("the hub says once that it starts again from kickoff, after the title screen's own load of the save", async () => {
    const rig = await atTitle();
    expect(opened(rig)).toEqual(["restarted"]);
    expect(rig.status).not.toContain(RESTARTED);
    await toHub(rig);
    expect(opened(rig)).toEqual(["restarted", "restarted"]);
    expect(rig.row("1")).toMatchObject({ label: "Resume the game", note: "Coin toss" });
    expect(said(rig)).toBe(1);
    // Over the rows: under the table it is below a phone's first screen.
    const order = (rig.frame().children as unknown as FakeEl[]).flatMap((x) => ["restart-line", "hub-cols"].filter((c) => x.classList.contains(c)));
    expect(order).toEqual(["restart-line", "hub-cols"]);
  });

  it("on the wide stage it is over your season, not under the dock's rows, which fill a 720 px window", async () => {
    const rig = await atTitle();
    Object.assign(rig.hh.app, { desk: true, wide: true });
    await toHub(rig);
    const frame = rig.frame();
    expect(frame.querySelectorAll(".sf-body .restart-line")).toHaveLength(1);
    expect(said(rig)).toBe(1);
  });

  it("keeps the words when the save made since the title screen's load no longer carries the old log", async () => {
    const rig = await atTitle();
    // What the title's load left in the worker, stored before Continue.
    rig.hh.call("storeFranchise", structuredClone(rig.state));
    await toHub(rig);
    expect(opened(rig)).toEqual(["restarted", "kept"]);
    expect(said(rig)).toBe(1);
  });

  it("says it as the game starts too (R1, franchise-game.test.ts), and never after that", async () => {
    const rig = await atTitle();
    await toHub(rig);
    await rig.key("1");
    for (let i = 0; i < 3 && rig.top.id !== "game"; i++) await rig.key("1");
    expect(rig.replies.filter((r) => r.op === "userGame")).toMatchObject([{ restarted: false }]);
    expect(count(rig.status)).toBe(1);
    // The first press in the game clears the line, as it does any status.
    await rig.key("1");
    expect(rig.status).not.toContain(RESTARTED);
    rig.hh.call("openHub");
    await rig.settle();
    expect(rig.top.id).toBe("hub");
    expect(said(rig)).toBe(0);
  });

  it("says nothing for a game this build saved", async () => {
    stored.record = { writtenAt: "2026-12-26T12:00:00.000Z", save: halfPlayed(now) };
    const rig = await atTitle();
    await toHub(rig);
    expect(opened(rig)).toEqual(["kept", "kept"]);
    expect(said(rig)).toBe(0);
  });
});
