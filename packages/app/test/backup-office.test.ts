// A franchise backup file with M6's roster moves and opinions on, with everything else the app turns
// on (docs/specs/m4-save-backup-systems.md, EX1): the save comes back as it was and plays on the same.

import { describe, expect, it } from "vitest";
import { buildBackup, compareBackup } from "../src/engine/backup";
import { BackupWorker, read } from "./backup-support";

const USER = "T02";
const j = (v: unknown): string => JSON.stringify(v);
const NOW = new Date("2026-12-27T14:30:00.000Z");

/** The save through a file and back, into a worker of its own. */
async function through(save: ReturnType<BackupWorker["save"]>): Promise<BackupWorker> {
  const file = await buildBackup({ writtenAt: NOW.toISOString(), save }, NOW);
  if (!file.ok) throw new Error("no file");
  const back = await read(file.text);
  if (!back.ok) throw new Error(`refused: ${back.reason}`);
  expect(j(back.save)).toBe(j(save));
  expect(back.facts.warnings).toEqual([]);
  expect(compareBackup(back, { facts: back.facts, stored: save })).toEqual({ verdict: "identical" });
  const w = new BackupWorker();
  expect(w.want({ op: "load", save: structuredClone(back.save) }, "opened").warnings).toEqual([]);
  expect(j(w.save())).toBe(j(save));
  return w;
}

describe("a backup with roster moves and opinions on", () => {
  it("keeps the moves, trades, injuries and the game in progress, and the season goes on as it would have", { timeout: 240_000 }, async () => {
    const w = new BackupWorker();
    w.want({ op: "create", seed: 2026, userTeam: USER, draftSlot: 5, standouts: true, closeCalls: true, office: { moves: true, opinions: true } }, "opened");
    w.want({ op: "setAutoDraft", on: true }, "draft");
    w.want({ op: "runDraft" }, "draft");
    w.want({ op: "simTo", week: 7 }, "sim");

    // A cut and a signing at one position with men to spare, then a trade somebody takes.
    const free = w.want({ op: "freeAgents" }, "freeAgents").players.find((p) => p.position === "LB" && !p.cutThisSeason)!;
    const start = w.save();
    const byId = new Map(start.players.map((p) => [p.id, p]));
    const at = (team: string, position: string): string[] => (start.rosters[team] as readonly string[]).filter((id) => byId.get(id)?.position === position);
    const move = { sign: free.id, cut: at(USER, "LB").at(-1)! };
    expect(w.want({ op: "makeMove", move }, "moveMade").answer.code).toBe("accepted");
    let traded = false;
    for (const team of start.teams.map((t) => t.id).filter((t) => t !== USER)) {
      for (const give of at(USER, "WR").slice(0, 3)) {
        const r = w.want({ op: "proposeTrade", offer: { partner: team, give: [give], get: [at(team, "WR").at(-1)!] } }, "tradeProposed");
        if (r.answer.code === "accepted") traded = true;
        if (traded) break;
      }
      if (traded) break;
    }
    expect(traded).toBe(true);
    const moved = w.save();
    expect(moved.settings.office).toMatchObject({ moves: true, opinions: true });
    expect((moved.moves ?? []).filter((m) => m.teamId === USER).length).toBeGreaterThanOrEqual(2);
    expect(moved.trades.length).toBe(1);
    expect((moved.injuries ?? []).length).toBeGreaterThan(0);
    await through(moved);

    // Mid-game: both finish it and play on, and end the same.
    w.play(6);
    const b = await through(w.save());
    for (const x of [w, b]) {
      x.play(5000);
      x.want({ op: "simTo", week: 10 }, "sim");
    }
    expect(j(b.save())).toBe(j(w.save()));
  });
});
