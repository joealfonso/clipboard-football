// SA5 (docs/specs/m6a-screens-build.md): movesClosed says what the worker's evaluateMove says about
// the window, at every step of a season through a real FranchiseSession.

import { expect, it, vi } from "vitest";
import { moveOff, movesClosed } from "../src/ui/office";
import { ME, prepare, worker } from "./m5-roster-spec-support";

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });

it("SA5: movesClosed agrees with evaluateMove's window answer from the draft to the champion", () => {
  const w = worker(prepare());
  const seen = new Map<string, number>();
  const check = (where: string): void => {
    const { view } = w.want({ op: "seasonView" }, "season");
    // A request that names nobody is judged on the window first: badMove means it is open.
    const { answer } = w.want({ op: "evaluateMove", move: { sign: null, cut: null } }, "move").preview;
    const words = answer.code === "badMove" ? null : moveOff(answer, { nick: (id) => id, phase: view.phase });
    expect(movesClosed(view), where).toBe(words);
    const k = `${view.tradeClosed?.code === "windowClosed" && view.tradeClosed.reason === "deadlinePassed" ? "late, " : ""}${words ?? "open"}`;
    seen.set(k, (seen.get(k) ?? 0) + 1);
  };
  w.want({ op: "create", seed: 47, userTeam: ME, draftSlot: "random", standouts: true, closeCalls: false, office: { moves: true } }, "opened");
  check("the draft");
  w.want({ op: "setAutoDraft", on: true }, "draft");
  w.want({ op: "runDraft" }, "draft");
  for (;;) {
    const { view } = w.want({ op: "seasonView" }, "season");
    check(`${view.phase} ${view.openWeek ?? view.openRound}`);
    if (view.phase === "complete") break;
    if (view.userGame !== null) {
      w.want({ op: "startUserGame" }, "userGame");
      check(`in his game, week ${view.openWeek}`);
      w.want({ op: "abandonUserGame" }, "season");
      check(`out of his game, week ${view.openWeek}`);
    }
    const games = view.phase === "playoffs" ? view.playoffGames.filter((g) => g.round === view.openRound) : view.schedule.filter((g) => g.week === view.openWeek);
    for (const g of games) {
      w.want({ op: "simGame", gameId: g.id }, "sim");
      check(`after ${g.id}`);
    }
  }
  // The states the hub's tradeClosed can't tell apart after the deadline are all in it.
  for (const k of ["the draft isn't over", "open", "finish or quit your game first", "finish this week's games first", "late, open", "late, finish or quit your game first", "late, finish this week's games first", "closed for the playoffs", "the season is complete"]) expect(seen.get(k) ?? 0, k).toBeGreaterThan(0);
});
