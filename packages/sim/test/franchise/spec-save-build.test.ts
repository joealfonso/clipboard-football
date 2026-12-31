// Spec-derived tests for the H re-review fixes (docs/specs/m4-franchise-core.md, State, save and
// worker API: "A save stamps the current build only when the state meets every rule-dependent check
// of that build; otherwise it keeps the earlier lastBuild (or createdWith), so a franchise loaded
// with warnings keeps showing them rather than being refused after its first save, until the
// offending part is made again under the current rules"; docs/DECISIONS.md, Franchise save and
// worker API: the walk refuses a cycle or nesting deeper than 32 levels and visits each object once).
// They add to the engineer's h-save-build.test.ts:
//
// - Every warning kind is held back through save and reload, again and again, under the new build,
//   and is never refused there. jerseyNumbers and positionLimits clear once the offending part is
//   made again (a trade renumbers or moves the player); the next save stamps the build and reloads
//   clean. schedule and playoffBracket hold for the rest of the season: in v1 nothing makes a stored
//   schedule or bracket again, so they never clear (the franchise keeps loading with the warning).
// - stampBuild changes nothing but lastBuild, and keeps an explicit earlier lastBuild, not only createdWith.
// - A long in-progress answer log is wide, not deep: a whole game's log, and a synthetic 20,000-answer
//   one, load; the real saves' depth is near ten, far under the cap; the cap's boundary is exact.

import { beforeAll, describe, expect, it } from "vitest";
import { jerseyNumberAllowed } from "../../../shared/src/engine";
import type { FranchiseBuild, FranchiseData, FranchiseLoad, FranchiseLoadCheck, FranchiseState } from "../../../shared/src/franchise";
import { parseFranchiseSave, SAVE_MAX_DEPTH } from "../../../shared/src/franchise-schema";
import { beginUserGame, evaluateTrade, proposeTrade, recordUserGameLog, restoreFranchise, simFranchiseTo, simFranchiseWeek, stampBuild } from "../../src/franchise";
import { playSession, scriptedBot } from "../../../../test/m2/support";
import { shippedData, value } from "./spec-support";
import { acceptedOffer, BUILD_A, OTHER_BUILDS, referenceRun, titleRoundOf, userWeek } from "./spec-save-support";

const data = shippedData();
const B = OTHER_BUILDS.franchiseDataHash;
const C = OTHER_BUILDS.codeHash;
let ref: FranchiseState[];
// Indexes into the reference run (spec-save-support steps()).
const BETWEEN_WEEKS = 4;
const MID_WEEK = 6;
const IN_PROGRESS = 7;
const ROUND_2 = 11;
const COMPLETE = 12;

beforeAll(() => {
  ref = referenceRun(data);
}, 600_000);

/** Through JSON and the schema, then restoreFranchise: the load result, or the error code. */
function reload(s: FranchiseState, d: FranchiseData, build: FranchiseBuild): FranchiseLoad | string {
  const parsed = parseFranchiseSave(JSON.parse(JSON.stringify(s)));
  if (!parsed.ok) return parsed.reason;
  const r = restoreFranchise(parsed.state, d, build);
  return r.ok ? r.value : r.error.code;
}
function loaded(s: FranchiseState, d: FranchiseData, build: FranchiseBuild): FranchiseLoad {
  const r = reload(s, d, build);
  if (typeof r === "string") throw new Error(`refused: ${r}`);
  return r;
}
const checks = (l: FranchiseLoad): FranchiseLoadCheck[] => [...new Set(l.warnings.map((w) => w.check))];

/** Load under the build, save (stampBuild), and load again, `times` times: every load must open with the same warnings. */
function saveLoop(s: FranchiseState, d: FranchiseData, build: FranchiseBuild, times: number): { first: FranchiseLoad; last: FranchiseState } {
  const first = loaded(s, d, build);
  let cur = first.state;
  for (let i = 0; i < times; i++) {
    const saved = stampBuild(cur, d, build);
    const again = loaded(saved, d, build);
    expect(again.warnings, `save ${i + 1}`).toEqual(first.warnings);
    cur = again.state;
  }
  return { first, last: cur };
}

/** The given player wears a number his position may not, still unique on his team. */
function illegalNumber(s: FranchiseState, playerId: string): FranchiseState {
  const team = Object.keys(s.rosters).find((t) => (s.rosters[t] as readonly string[]).includes(playerId)) as string;
  const worn = new Set((s.rosters[team] as readonly string[]).map((id) => s.numbers[id]));
  const pos = s.players.find((p) => p.id === playerId)?.position as string;
  const n = Array.from({ length: 100 }, (_, i) => i).find((i) => !worn.has(i) && !jerseyNumberAllowed(data.game.engine.rules, pos, i)) as number;
  return { ...s, numbers: { ...s.numbers, [playerId]: n } };
}

const without = (s: FranchiseState, k: "lastBuild" | "createdWith"): FranchiseState => {
  const c = { ...s } as Record<string, unknown>;
  delete c[k];
  return c as unknown as FranchiseState;
};

// ---------------------------------------------------------------- stampBuild

describe("stampBuild changes nothing but lastBuild", () => {
  it("a clean state gets the build; every other key is as it was", () => {
    for (const i of [BETWEEN_WEEKS, IN_PROGRESS, COMPLETE]) {
      const s = ref[i] as FranchiseState;
      const out = stampBuild(s, data, B);
      expect(out.lastBuild).toEqual(B);
      expect(without(out, "lastBuild")).toEqual(without(s, "lastBuild"));
    }
  });

  it("a warned state keeps an explicit earlier lastBuild, and with none keeps none (createdWith then decides)", () => {
    const bad = illegalNumber(ref[BETWEEN_WEEKS] as FranchiseState, (ref[BETWEEN_WEEKS] as FranchiseState).rosters["T05"]?.[0] as string);
    const withC = { ...bad, lastBuild: C };
    expect(stampBuild(withC, data, B)).toEqual(withC);
    expect(stampBuild(without(bad, "lastBuild"), data, B)).toEqual(without(bad, "lastBuild"));
    expect("lastBuild" in stampBuild(without(bad, "lastBuild"), data, B)).toBe(false);
    // The kept lastBuild still decides: under C it is refused, under B a warning.
    expect(reload(stampBuild(withC, data, B), data, C)).toBe("badSave");
    expect(checks(loaded(stampBuild(withC, data, B), data, B))).toEqual(["jerseyNumbers"]);
  });
});

// ---------------------------------------------------------------- each warning kind, held back and cleared

describe("jerseyNumbers: held back through saves, cleared when a trade gives the player a legal number", () => {
  it("warned, saved and reloaded three times with the warning, never refused; traded away, the next save stamps the build and reloads clean", () => {
    const start = ref[BETWEEN_WEEKS] as FranchiseState;
    const offer = acceptedOffer(start, data);
    const victim = offer.give[0] as string;
    const bad = illegalNumber(start, victim);
    expect(reload(bad, data, BUILD_A)).toBe("badSave");
    const { first, last } = saveLoop(bad, data, B, 3);
    expect(checks(first)).toEqual(["jerseyNumbers"]);
    expect(last.lastBuild).toBeUndefined();
    const traded = proposeTrade(last, data, offer);
    expect(traded.answer.code).toBe("accepted");
    expect(jerseyNumberAllowed(data.game.engine.rules, start.players.find((p) => p.id === victim)?.position as string, traded.state.numbers[victim] as number)).toBe(true);
    const stamped = stampBuild(traded.state, data, B);
    expect(stamped.lastBuild).toEqual(B);
    expect(loaded(stamped, data, B).warnings).toEqual([]);
  });

  it("before it is cleared, playing on keeps the warning held back (a week simmed, saved, reloaded)", () => {
    const bad = illegalNumber(ref[BETWEEN_WEEKS] as FranchiseState, (ref[BETWEEN_WEEKS] as FranchiseState).rosters["T09"]?.[0] as string);
    const first = loaded(bad, data, B);
    const played = value(simFranchiseWeek(first.state, data, { includeUser: true })).state;
    const saved = stampBuild(played, data, B);
    expect(saved.lastBuild).toBeUndefined();
    expect(checks(loaded(saved, data, B))).toEqual(["jerseyNumbers"]);
  });
});

describe("positionLimits: held back through saves, cleared when the rosters are made again inside the limits", () => {
  it("the user's kicker and a partner's punter on each other's rosters: warned and held back; the trade that swaps them back stamps the build", () => {
    // A save from another build whose rosters this build's limits refuse (no kicker on one team, two on the other).
    const start = ref[BETWEEN_WEEKS] as FranchiseState;
    const user = start.settings.userTeam;
    const pos = new Map(start.players.map((x) => [x.id, x.position]));
    const make = (partner: string, userPos: "K" | "P" = "K", partnerPos: "K" | "P" = "P"): { over: FranchiseState; k: string; p: string } => {
      const k = (start.rosters[user] as readonly string[]).find((id) => pos.get(id) === userPos) as string;
      const p = (start.rosters[partner] as readonly string[]).find((id) => pos.get(id) === partnerPos) as string;
      const swap = (t: string, out: string, inn: string): string[] => (start.rosters[t] as readonly string[]).map((id) => (id === out ? inn : id));
      const rosters = { ...start.rosters, [user]: swap(user, k, p), [partner]: swap(partner, p, k) };
      const numbers = { ...start.numbers };
      for (const [id, team] of [[p, user], [k, partner]] as const) {
        const worn = new Set(rosters[team]!.filter((x) => x !== id).map((x) => numbers[x]));
        if (worn.has(numbers[id] as number)) numbers[id] = Array.from({ length: 100 }, (_, n) => n).find((n) => !worn.has(n) && jerseyNumberAllowed(data.game.engine.rules, pos.get(id) as string, n)) as number;
      }
      return { over: { ...start, rosters, numbers }, k, p };
    };
    // A partner that takes the swap back (the AI's answer is its own; the fixture only needs one that says yes).
    const dirs: readonly ["K" | "P", "K" | "P"][] = [["K", "P"], ["P", "K"]];
    let picked: { partner: string; over: FranchiseState; k: string; p: string } | undefined;
    for (const [uPos, pPos] of dirs) {
      const found = start.teams.map((t) => t.id).find((t) => {
        if (t === user) return false;
        const m = make(t, uPos, pPos);
        return evaluateTrade(m.over, data, { partner: t, give: [m.p], get: [m.k] }).answer.code === "accepted";
      });
      if (found !== undefined) {
        picked = { partner: found, ...make(found, uPos, pPos) };
        break;
      }
    }
    expect(picked, "no partner accepts the swap back").toBeDefined();
    const { partner, over, k, p } = picked as NonNullable<typeof picked>;
    expect(reload(over, data, BUILD_A)).toBe("badSave");
    const { first, last } = saveLoop(over, data, B, 3);
    expect(checks(first)).toEqual(["positionLimits"]);
    expect(first.warnings.length).toBeGreaterThanOrEqual(2);
    expect(last.lastBuild).toBeUndefined();
    const back = proposeTrade(last, data, { partner: partner as string, give: [p], get: [k] });
    expect(back.answer.code).toBe("accepted");
    const stamped = stampBuild(back.state, data, B);
    expect(stamped.lastBuild).toEqual(B);
    expect(loaded(stamped, data, B).warnings).toEqual([]);
  });
});

describe("schedule: held back through saves (in v1 nothing makes a stored schedule again, so it never clears)", () => {
  // Under valid data the formula fixes 17 games in 18 weeks (schedule.json can't shorten the season), so
  // the schedule check is met by every real save; the reachable mismatch is a finished draft with no schedule.
  it("a save with no schedule after the draft: refused under its own build, held back through saves under another", () => {
    const s = { ...(ref[3] as FranchiseState), season: { ...(ref[3] as FranchiseState).season, schedule: [] } };
    expect(reload(s, data, BUILD_A)).toBe("badSave");
    const { first, last } = saveLoop(s, data, B, 3);
    expect(checks(first)).toEqual(["schedule"]);
    expect(last.lastBuild).toBeUndefined();
    // Still refused under the build it was last written with (createdWith A), after three saves under B.
    expect(reload(last, data, BUILD_A)).toBe("badSave");
  });
});

describe("playoffBracket: other first-round pairs hold the warning through every later round, and a bracket made under the new rules is clean", () => {
  const otherPairs = (): FranchiseData => {
    const [r1, ...rest] = data.playoffs.rounds;
    if (r1 === undefined || r1.pairing !== "fixed") throw new Error("round 1 is not fixed pairs");
    return { ...data, playoffs: { ...data.playoffs, rounds: [{ ...r1, pairs: [[2, 6], [3, 7], [4, 5]] }, ...rest] } };
  };

  it("a playoff save: warned, then each round played, saved and reloaded under the new build keeps the warning to the champion", () => {
    const dataB = otherPairs();
    const first = loaded(ref[ROUND_2] as FranchiseState, dataB, B);
    expect(checks(first)).toEqual(["playoffBracket"]);
    let cur = first.state;
    for (let guard = 0; guard < 5 && cur.phase === "playoffs"; guard++) {
      cur = value(simFranchiseWeek(cur, dataB, { includeUser: true })).state;
      const saved = stampBuild(cur, dataB, B);
      expect(saved.lastBuild).toBeUndefined();
      const again = loaded(saved, dataB, B);
      expect(checks(again)).toEqual(["playoffBracket"]);
      cur = again.state;
    }
    expect(cur.phase).toBe("complete");
  });

  it("a regular-season save loaded under the new rules has no bracket warning, and its playoffs, made under them, save stamped and clean", () => {
    const dataB = otherPairs();
    const first = loaded(ref[MID_WEEK] as FranchiseState, dataB, B);
    expect(first.warnings).toEqual([]);
    const inPlayoffs = value(simFranchiseTo(first.state, dataB, dataB.schedule.weeks + 1)).state;
    expect(inPlayoffs.phase).toBe("playoffs");
    const stamped = stampBuild(inPlayoffs, dataB, B);
    expect(stamped.lastBuild).toEqual(B);
    expect(loaded(stamped, dataB, B).warnings).toEqual([]);
    const done = value(simFranchiseTo(stamped, dataB, dataB.schedule.weeks + titleRoundOf(dataB) + 1)).state;
    expect(stampBuild(done, dataB, B).lastBuild).toEqual(B);
    // Stamped under B, the same state is now held to B's rules: under the shipped rules and another build it warns.
    expect(checks(loaded(stampBuild(done, dataB, B), data, C))).toEqual(["playoffBracket"]);
  });
});

// ---------------------------------------------------------------- the walk: a long log is wide, not deep

function depthOf(v: unknown): number {
  if (typeof v !== "object" || v === null) return 0;
  let d = 0;
  for (const x of Object.values(v)) d = Math.max(d, depthOf(x));
  return d + 1;
}

describe("the walk's depth cap and the in-progress log", () => {
  it("the real saves are about ten levels deep, far under the cap", () => {
    for (const i of [IN_PROGRESS, COMPLETE]) {
      const d = depthOf(JSON.parse(JSON.stringify(ref[i])));
      expect(d).toBeLessThanOrEqual(12);
      expect(d).toBeLessThan(SAVE_MAX_DEPTH);
    }
  });

  it("a whole game's answer log in progress loads, is kept, and is no deeper than a short one", () => {
    const s = ref[MID_WEEK] as FranchiseState;
    const begun = value(beginUserGame(s, data, BUILD_A));
    const played = playSession(begun.game.setup, begun.game.kit, begun.game.side, scriptedBot(21)).session;
    expect(played.inputs.length).toBeGreaterThan(100);
    // The whole log but the last answer, so the game is still in progress.
    const held = value(recordUserGameLog(begun.state, played.inputs.slice(0, -1)));
    const r = reload(held, data, BUILD_A);
    expect(typeof r).not.toBe("string");
    if (typeof r !== "string") expect(r.userGame).toBe("kept");
    expect(depthOf(JSON.parse(JSON.stringify(held)))).toBe(depthOf(JSON.parse(JSON.stringify(ref[IN_PROGRESS]))));
  });

  it("a synthetic 20,000-answer log with long paths parses, and fast", () => {
    const s = JSON.parse(JSON.stringify(ref[IN_PROGRESS])) as Record<string, unknown>;
    const u = s["userGameInProgress"] as Record<string, unknown>;
    u["log"] = Array.from({ length: 20_000 }, (_, i) => ({ seq: i + 1, path: Array.from({ length: 12 }, (_, j) => `opt${j}`) }));
    const t0 = performance.now();
    const r = parseFranchiseSave(s);
    const ms = performance.now() - t0;
    expect(r.ok, r.ok ? "" : r.message).toBe(true);
    expect(ms).toBeLessThan(3000);
  });

  it("the cap is exact: nesting to the cap is no depth refusal, one level past it is", () => {
    const base = JSON.parse(JSON.stringify(ref[BETWEEN_WEEKS])) as Record<string, unknown>;
    // The chain hangs under the root key "extra" (depth 1), so `levels` objects below reach depth levels.
    const chain = (levels: number): unknown => {
      let o: Record<string, unknown> = {};
      const top = o;
      for (let i = 1; i < levels; i++) {
        const x: Record<string, unknown> = {};
        o["k"] = x;
        o = x;
      }
      return top;
    };
    const at = parseFranchiseSave({ ...base, extra: chain(SAVE_MAX_DEPTH) });
    const past = parseFranchiseSave({ ...base, extra: chain(SAVE_MAX_DEPTH + 1) });
    expect(at.ok).toBe(false);
    expect(past.ok).toBe(false);
    // At the cap the walk passes it on and the strict schema refuses the extra key; past it the walk refuses the depth.
    if (!at.ok) expect(at.message).not.toMatch(/nested deeper/);
    if (!past.ok) expect(past.message).toMatch(/nested deeper than 32/);
  });

  it("a cycle inside the log is refused, with its path", () => {
    const s = JSON.parse(JSON.stringify(ref[IN_PROGRESS])) as Record<string, unknown>;
    const log = (s["userGameInProgress"] as { log: Record<string, unknown>[] }).log;
    (log[3] as Record<string, unknown>)["path"] = log;
    const r = parseFranchiseSave(s);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe("damaged");
      expect(r.message).toMatch(/userGameInProgress\.log\.3\.path.*refers back to itself/);
    }
  });

  it("the same answer object shared by every log entry is no cycle (structured clone keeps sharing)", () => {
    const s = JSON.parse(JSON.stringify(ref[IN_PROGRESS])) as Record<string, unknown>;
    const log = (s["userGameInProgress"] as { log: { seq: number; path: string[] }[] }).log;
    const sharedPath = log[0]?.path as string[];
    for (const a of log) a.path = sharedPath;
    const r = parseFranchiseSave(structuredClone(s));
    expect(r.ok, r.ok ? "" : r.message).toBe(true);
  });
});

// Kept to show the week used above has a user game (so the fixtures are what they claim).
describe("fixture sanity", () => {
  it("the reference states are the phases named", () => {
    expect((ref[BETWEEN_WEEKS] as FranchiseState).phase).toBe("regularSeason");
    expect((ref[IN_PROGRESS] as FranchiseState).userGameInProgress).toBeTruthy();
    expect((ref[ROUND_2] as FranchiseState).phase).toBe("playoffs");
    expect((ref[COMPLETE] as FranchiseState).phase).toBe("complete");
    expect(userWeek(ref[MID_WEEK] as FranchiseState)).toBeGreaterThan(0);
  });
});
