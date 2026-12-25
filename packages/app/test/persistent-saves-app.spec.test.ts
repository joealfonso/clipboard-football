// When the app asks the browser to keep saves: after a franchise save has been written, never from
// Pregame to Final (Firefox shows a popup), never when the write failed or storage is off.

import { beforeEach, expect, it, vi } from "vitest";
import { appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

const { write, ask } = vi.hoisted(() => ({ write: vi.fn(), ask: vi.fn() }));
vi.mock("../src/ui/storage", async (orig) => ({ ...(await orig<typeof import("../src/ui/storage")>()), writeFranchiseSave: write, askToKeepSaves: ask }));

installFakeDom();

const SAVE = { seed: 1, phase: "regularSeason", settings: { userTeam: "T00" }, teams: [] };
const settle = () => new Promise((r) => setTimeout(r, 0));

function app(storage: boolean) {
  const g = simGame(1, "away");
  const h = appHarness({ matchup: g.matchup, human: g.human });
  Object.assign(h.app, { game: null, stack: [{ id: "title" }], storage, render: () => undefined, renderStatus: () => undefined });
  const fr = (h.app as unknown as { fr: { season: unknown } }).fr;
  return { save: () => h.call("storeFranchise", SAVE), inGame: (on: boolean) => void (fr.season = { play: on ? {} : null }) };
}

beforeEach(() => {
  write.mockReset().mockResolvedValue(undefined);
  ask.mockReset().mockResolvedValue(undefined);
});

it("asks only once the franchise save is written", async () => {
  let done = (): void => undefined;
  write.mockReturnValue(new Promise<void>((r) => (done = r)));
  const a = app(true);
  expect(ask).not.toHaveBeenCalled();
  a.save();
  await settle();
  expect(write).toHaveBeenCalledTimes(1);
  expect(ask).not.toHaveBeenCalled();
  done();
  await settle();
  expect(ask).toHaveBeenCalledTimes(1);
});

it("a save during a franchise game doesn't ask; the next save after it does", async () => {
  const a = app(true);
  a.inGame(true);
  a.save();
  await settle();
  expect(write).toHaveBeenCalledTimes(1);
  expect(ask).not.toHaveBeenCalled();
  a.inGame(false);
  a.save();
  await settle();
  expect(ask).toHaveBeenCalledTimes(1);
});

it("doesn't ask when the write fails or storage is off", async () => {
  app(false).save();
  write.mockRejectedValue(new Error("QuotaExceededError"));
  app(true).save();
  await settle();
  expect(write).toHaveBeenCalledTimes(1);
  expect(ask).not.toHaveBeenCalled();
});
