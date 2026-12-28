// docs/specs/m3-sim-through-and-speed.md, milestone B and "Who answers": what the spec asks that
// stretch-worker.test.ts doesn't reach. B1, B2, B4 and B6 are pinned there; B3 there and in
// auto-defense-worker.spec.test.ts ("each answer is the average coach's, from the spec's state and
// stream") and auto-defense.test.ts (the franchise refusal). B7's hashes are a diff, not a test.
//
// The table's answers are checked by handing coachAnswer a setup whose coaches are told what to say,
// while the game itself is played with the real ones: the answer must be what that coach said.

import { beforeAll, describe, expect, it, vi } from "vitest";
import { answerSession, checkPath, startSession, type GameSetup, type Session as EngineSession } from "@clipboard-football/sim";
import { autoOwns } from "../src/engine/autoOwner";
import type { FromWorker } from "../src/engine/protocol";
import { Session, coachAnswer, matchupOf, type SaveData } from "../src/engine/session";
import type { DecisionAnswer, DecisionRequest, Team } from "../src/engine/types";
import { prepared, scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 240_000 });

type Coach = GameSetup["home"]["coach"];
type Call = ReturnType<Coach["offenseCall"]>;
interface Orders {
  readonly timeout: boolean;
  readonly onside: boolean;
  readonly runoffTimeout: boolean;
}

/** The setup with each coach's yes-or-no answers fixed, and its offensive calls noted in `said`. */
function told(setup: GameSetup, o: Orders, said: Call[]): GameSetup {
  const wrap = (coach: Coach): Coach =>
    Object.assign(Object.create(coach) as Coach, {
      timeout: () => o.timeout,
      specialTimeout: () => o.timeout,
      onside: () => o.onside,
      runoffTimeout: () => o.runoffTimeout,
      offenseCall: (...a: Parameters<Coach["offenseCall"]>) => {
        const c = coach.offenseCall(...a);
        said.push(c);
        return c;
      },
    });
  return { ...setup, home: { ...setup.home, coach: wrap(setup.home.coach) }, away: { ...setup.away, coach: wrap(setup.away.coach) } };
}

const legal = (req: DecisionRequest, id: string): boolean => req.screens[0]?.options.some((o) => o.id === id && o.legal) === true;
const setupFor = (seed: number): GameSetup => matchupOf(prepared(), 2026, seed, seed % 4 === 0 ? "postseason" : "regularSeason");
const teamFor = (seed: number): Team => (seed % 2 === 0 ? "home" : "away");

function play(s: EngineSession, setup: GameSetup, answer: DecisionAnswer): EngineSession {
  const r = answerSession(s, setup, prepared().kit, answer);
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.session;
}

describe('"Who answers": each request gets the answer the table names', () => {
  /** "kind outcome" for everything checked, so no row passes by never coming up. */
  const seen = new Set<string>();
  const wanted = [
    "offenseCall timeout", "offenseCall call", "try timeout", "try call", "kickoff timeout", "kickoff kickoff", "kickoff onsideKick",
    "runoff timeout", "runoff runoff", "overtimeToss", "continue with a timeout on offer",
  ];
  const all = (): boolean => wanted.every((w) => seen.has(w));

  function check(s: EngineSession, setup: GameSetup, o: Orders): void {
    const req = s.request as DecisionRequest;
    const said: Call[] = [];
    const answer = coachAnswer(s, told(setup, o, said), prepared().kit, req.seq, true);
    const where = `seed ${setup.seed} seq ${req.seq} ${req.kind} ${JSON.stringify(o)}: ${answer.path.join(">")}`;
    expect(checkPath(req, answer.path), where).toBeNull();
    const called = (): void => {
      expect(said, where).toHaveLength(1);
      const c = said[0] as Call;
      expect(answer.path.at(-1), where).toBe(c.call === "goForTwo" ? (c.twoPointPlay ?? c.call) : c.call);
      seen.add(`${req.kind} call`);
    };
    const takes = (when: boolean): boolean => {
      if (!when || !legal(req, "timeout")) return false;
      expect(answer.path, where).toEqual(["timeout"]);
      seen.add(`${req.kind} timeout`);
      return true;
    };
    switch (req.kind) {
      case "offenseCall":
        if (req.tempo !== "normal") expect(answer.path, where).toEqual(["clock", "normal"]);
        else if (!takes(o.timeout)) called();
        break;
      case "try":
        if (!takes(o.timeout)) called();
        break;
      case "kickoff":
        if (takes(o.timeout)) break;
        expect(answer.path, where).toEqual([o.onside && legal(req, "onsideKick") ? "onsideKick" : "kickoff"]);
        seen.add(`kickoff ${answer.path[0] as string}`);
        break;
      case "runoff":
        expect(answer.path, where).toEqual([o.runoffTimeout && legal(req, "timeout") ? "timeout" : "runoff"]);
        seen.add(`runoff ${answer.path[0] as string}`);
        break;
      case "overtimeToss":
        expect(answer.path, where).toEqual(["receive"]);
        seen.add("overtimeToss");
        break;
      case "continue":
        expect(answer.path, where).toEqual(["continue"]);
        if (legal(req, "timeout")) seen.add("continue with a timeout on offer");
        break;
    }
  }

  it("a timeout first when the coach wants one and it is legal, else his call, kick, run-off answer, receive or continue", () => {
    const orders: Orders[] = [
      { timeout: true, onside: true, runoffTimeout: true },
      { timeout: false, onside: true, runoffTimeout: false },
      { timeout: false, onside: false, runoffTimeout: true },
    ];
    for (let seed = 1; seed <= 120 && !all(); seed++) {
      const setup = setupFor(seed);
      let s = startSession(setup, prepared().kit, teamFor(seed));
      s = play(s, setup, scriptedAnswer(s.request as DecisionRequest));
      while (s.request !== null) {
        for (const o of orders) check(s, setup, o);
        s = play(s, setup, coachAnswer(s, setup, prepared().kit, s.request.seq, true));
      }
    }
    expect(wanted.filter((w) => !seen.has(w))).toEqual([]);
  });

  it("a coach who wants every timeout still finishes each game, on legal paths only", () => {
    let timeouts = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const setup = setupFor(seed);
      const eager = told(setup, { timeout: true, onside: false, runoffTimeout: true }, []);
      let s = startSession(setup, prepared().kit, teamFor(seed));
      s = play(s, setup, scriptedAnswer(s.request as DecisionRequest));
      for (let i = 0; s.request !== null; i++) {
        expect(i, `seed ${seed} never ends`).toBeLessThan(3000);
        const a = coachAnswer(s, eager, prepared().kit, s.request.seq, true);
        expect(checkPath(s.request, a.path)).toBeNull();
        if (a.path[0] === "timeout") timeouts++;
        s = play(s, setup, a);
      }
      expect(s.run?.state.phase).toBe("final");
    }
    expect(timeouts).toBeGreaterThan(6);
  });
});

// ---------------------------------------------------------------- saves mid-stretch, and stale messages

type Step = Extract<FromWorker, { t: "step" }>;

function open(): { s: Session; step: () => Step; out: FromWorker[] } {
  const out: FromWorker[] = [];
  const s = new Session(prepared(), (m) => out.push(structuredClone(m)));
  return {
    s,
    out,
    step: () => {
      const m = out.filter((x) => x.t !== "winProbability").at(-1);
      if (m?.t !== "step") throw new Error(JSON.stringify(m)?.slice(0, 200));
      return m;
    },
  };
}

function stretchToEnd(x: ReturnType<typeof open>): void {
  for (let i = 0; x.step().request !== null; i++) {
    expect(i).toBeLessThan(3000);
    x.s.handle({ t: "autoAnswer", seq: (x.step().request as DecisionRequest).seq, stretch: true });
  }
}

describe("a stretch in quick play, saved and reloaded", () => {
  const HAND = 40;
  interface Ran {
    readonly end: Step;
    /** The saves to reload from, and what was pending at each. */
    readonly stops: readonly { readonly what: string; readonly save: SaveData; readonly request: DecisionRequest }[];
  }
  const runs: Ran[] = [];
  const KINDS = ["penalty", "challenge", "runoff", "overtimeToss", "try", "kickoff", "offenseCall", "continue", "defenseCall"];

  // He plays the first 40 requests (ending on a Hurry up when he is on offense), then hands the rest over.
  // Games are walked until every kind of request has a save to reload from inside a stretch.
  beforeAll(() => {
    const have = new Set<string>();
    const done = (): boolean => [...KINDS, "a hurried offenseCall"].every((k) => have.has(k));
    for (let seed = 1; seed <= 120 && !done(); seed++) {
      const x = open();
      x.s.handle({ t: "newGame", leagueSeed: 2026, seed, human: teamFor(seed) });
      let hurried = false;
      for (let i = 0; x.step().request !== null && (i < HAND || !hurried) && i < HAND + 30; i++) {
        const req = x.step().request as DecisionRequest;
        hurried = i >= HAND && req.kind === "offenseCall" && req.tempo === "normal" && legal(req, "clock");
        x.s.handle({ t: "answer", answer: hurried ? { seq: req.seq, path: ["clock", "hurryUp"] } : scriptedAnswer(req) });
      }
      const stops: Ran["stops"][number][] = [];
      let first = true;
      while (x.step().request !== null) {
        const req = x.step().request as DecisionRequest;
        const hurry = req.kind === "offenseCall" && req.tempo !== "normal";
        const what = first && hurry ? "a hurried offenseCall" : req.kind;
        if ((first && hurry) || !have.has(what)) {
          have.add(what);
          stops.push({ what, save: structuredClone(x.step().save as SaveData), request: req });
        }
        first = false;
        x.s.handle({ t: "autoAnswer", seq: req.seq, stretch: true });
      }
      if (stops.length > 0) runs.push({ end: x.step(), stops });
    }
    expect(done(), [...have].join()).toBe(true);
  }, 240_000);

  it("a reload at any kind of request resumes at it and finishes with the same log and score", () => {
    for (const run of runs)
      for (const { what, save, request } of run.stops) {
        const y = open();
        y.s.handle({ t: "resume", save });
        expect(y.step().request, what).toEqual(request);
        stretchToEnd(y);
        expect((y.step().save as SaveData).log, what).toEqual((run.end.save as SaveData).log);
        expect(y.step().state, what).toEqual(run.end.state);
      }
  });

  it("a repeated or stale message answers nothing, and nothing is left to answer at Final", () => {
    const x = open();
    x.s.handle({ t: "newGame", leagueSeed: 2026, seed: 1, human: "home" });
    x.s.handle({ t: "answer", answer: scriptedAnswer(x.step().request as DecisionRequest) });
    const refused = (seq: number): void => {
      const before = structuredClone(x.step());
      x.s.handle({ t: "autoAnswer", seq, stretch: true });
      expect(x.out.pop(), `seq ${seq}`).toMatchObject({ t: "answerError" });
      expect(x.step()).toEqual(before);
    };
    for (let i = 0; i < 12; i++) {
      const seq = (x.step().request as DecisionRequest).seq;
      x.s.handle({ t: "autoAnswer", seq, stretch: true });
      refused(seq);
      refused((x.step().request as DecisionRequest).seq + 1);
    }
    stretchToEnd(x);
    refused((x.step().save as SaveData).log.at(-1)?.seq as number);
  });

  it("`stretch: false` is Auto alone: a request that is his is refused", () => {
    const x = open();
    x.s.handle({ t: "newGame", leagueSeed: 2026, seed: 1, human: "home" });
    x.s.handle({ t: "answer", answer: scriptedAnswer(x.step().request as DecisionRequest) });
    while (autoOwns(x.step().request as DecisionRequest)) x.s.handle({ t: "autoAnswer", seq: (x.step().request as DecisionRequest).seq });
    x.s.handle({ t: "autoAnswer", seq: (x.step().request as DecisionRequest).seq, stretch: false });
    expect(x.out.at(-1)).toMatchObject({ t: "answerError", code: "autoFailed" });
  });
});
