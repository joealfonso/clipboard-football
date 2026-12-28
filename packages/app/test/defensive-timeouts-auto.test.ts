// Defensive timeouts save clock (docs/specs/m2-defensive-timeouts.md): Auto calls timeouts about as
// often as an AI defense (DT9), and the App counts a run-off down from the clock its call screen
// showed (DT10, the part a test can see; the rest was checked in a browser).

import { beforeAll, describe, expect, it, vi } from "vitest";
import { Rng, answerSession, averageCoachFor, coachView, leagueFromSeed, offenseAnswer, playGame, sessionRecord, setupGame, startSession, toSituation, type GameKit, type GameSetup, type Session } from "@clipboard-football/sim";
import { autoOwns } from "../src/engine/autoOwner";
import { autoDefenseAnswer } from "../src/engine/session";
import type { DecisionRequest, GameEvent, GameState, Team } from "../src/engine/types";
import type { SaveData } from "../src/engine/session";
import type { Timeline } from "../src/ui/timeline";
import { askedBeforeRunoff, game, rig } from "./auto-defense-support";
import { installFakeDom } from "./fake-dom";
import { prepared } from "./support";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

type Timeout = Extract<GameEvent, { t: "timeout" }>;
/** Timeouts `team` called on defense before a scrimmage snap. */
const defensive = (events: readonly GameEvent[], team: Team): Timeout[] => events.filter((e): e is Timeout => e.t === "timeout" && e.team === team && e.side === "defense" && e.before.phase === "scrimmage");

/** Every path to a legal final option. */
function paths(r: DecisionRequest, id = r.screens[0]?.id, prefix: readonly string[] = []): string[][] {
  const at = r.screens.find((s) => s.id === id);
  return (at?.options ?? []).filter((o) => o.legal).flatMap((o) => (o.opens === undefined ? [[...prefix, o.id]] : paths(r, o.opens, [...prefix, o.id])));
}

/**
 * What the player answers off defense: the average coach's timeout and call. The comparison is between
 * two defenses, so everything else is the same coach; a random offense would trail more, and a
 * trailing defense calls more timeouts.
 */
function coachAnswer(session: Session, setup: GameSetup, kit: GameKit, r: DecisionRequest): readonly string[] {
  const all = paths(r);
  const { coach } = setup[r.team];
  if ((r.kind === "offenseCall" || r.kind === "try") && session.run !== null && r.state !== null) {
    const state: GameState = { ...session.run.state, ...r.state };
    const rules = kit.data.engine.rules;
    const rng = Rng.fromSeed(setup.seed * 10_000 + r.seq);
    if (r.kind === "offenseCall" && coach.timeout(coachView(state, rules, session.run.lastSnap), "offense", rng)) return ["timeout"];
    const call = JSON.stringify(Object.entries(coach.offenseCall(toSituation(state, rules), rng)).sort());
    const path = all.find((p) => {
      if (p.includes("sameCall")) return false;
      const a = offenseAnswer(p, null);
      return "call" in a && JSON.stringify(Object.entries(a.call).sort()) === call;
    });
    if (path !== undefined) return path;
  }
  return all.find((p) => p[0] !== "timeout") as string[];
}

/** One game: Auto on the player's defense, the average coach on the rest of his side. */
function autoGame(setup: GameSetup, kit: GameKit, human: Team): readonly GameEvent[] {
  let s = startSession(setup, kit, human);
  while (s.request !== null) {
    const r = s.request;
    const a = answerSession(s, setup, kit, autoOwns(r) ? autoDefenseAnswer(s, setup, kit, r.seq) : { seq: r.seq, path: [...coachAnswer(s, setup, kit, r)] });
    if (!a.ok) throw new Error(a.error.message);
    s = a.session;
  }
  return sessionRecord(s, setup, kit).events;
}

describe("DT9: Auto's defensive timeouts over 100 games", () => {
  it("are within 25% of an AI defense's in the same league, and at least one comes in the last 2:00", () => {
    const { data, kit } = prepared();
    const coach = averageCoachFor(data);
    const { teams } = leagueFromSeed(data, 2026);
    let auto = 0;
    let ai = 0;
    let late = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const setup = setupGame(teams, 2026, seed, () => coach);
      const human: Team = seed % 2 === 0 ? "home" : "away";
      const mine = defensive(autoGame(setup, kit, human), human);
      auto += mine.length;
      late += mine.filter((e) => e.before.period % 2 === 0 && e.before.clock <= 120).length;
      // An AI defense: the same team in the same matchup, with no player.
      ai += defensive(playGame(setup, kit, Rng.fromSeed(seed)).events, human).length;
    }
    const note = `Auto ${auto / 100} a game, AI ${ai / 100}, late ${late}`;
    if (process.env["DT9_PRINT"] !== undefined) process.stderr.write(`${note}\n`);
    expect(auto / ai, note).toBeGreaterThanOrEqual(0.75);
    expect(auto / ai, note).toBeLessThanOrEqual(1.25);
    expect(late, note).toBeGreaterThan(0);
  });
});

describe("DT10: the clock on screen", () => {
  beforeAll(() => {
    installFakeDom(1440, 900);
  });

  it("the call screen's clock is the one the snap's countdown starts from, cut short at the two-minute warning too", async () => {
    let plain = 0;
    let warned = 0;
    for (let seed = 1; seed <= 12 && (plain < 3 || warned < 2); seed++) {
      const g = game(seed);
      for (let i = 1; i < g.steps.length && (plain < 3 || warned < 2); i++) {
        const asked = g.steps[i - 1];
        const step = g.steps[i];
        const req = asked?.request;
        if (asked === undefined || step === undefined || req == null || !askedBeforeRunoff(req)) continue;
        // One snap from this call: the run-off, then the play, with no request in between.
        const [run] = step.events;
        if (run?.t !== "runoff" || step.events.filter((e) => e.t === "play").length !== 1) continue;
        const warning = step.events.some((e) => e.t === "twoMinuteWarning" && run.after.clock === 120);
        if (warning ? warned >= 2 : plain >= 3) continue;
        const r = await rig(asked.save as SaveData, { defense: "played" });
        const drawn: Timeline[] = [];
        const { animator } = r.h.app as unknown as { animator: Record<string, unknown> };
        animator["play"] = (tl: Timeline) => {
          drawn.push(tl);
          return Promise.resolve();
        };
        const shown = r.h.call<{ clock: number; clockRunning: boolean }>("hudState", r.game());
        expect(shown).toMatchObject({ clock: req.state?.clock, clockRunning: true });
        r.h.call("sendAnswer", r.game(), step.save?.log.at(-1));
        await r.reply();
        expect(drawn[0]?.runoff, `seed ${seed} seq ${req.seq}`).toEqual({ from: shown.clock, to: run.after.clock });
        if (warning) warned++;
        else plain++;
      }
    }
    expect([plain, warned]).toEqual([3, 2]);
  });
});
