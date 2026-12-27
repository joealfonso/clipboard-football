// Spec checks for M4 franchise screens, slice 2 (docs/specs/m4-franchise-screens.md revision 2): F5
// draft room, F5b picks in, F5c draft menu with F5c2 and F5c3, F5d compare teams, F9 roster, F6 recap
// (Roster and Esc only in slice 2), and the FR criteria that apply. Written from the spec, filling the
// gaps beside draft-room.test.ts: pace from data, no undo, no grades, the four legality sentences,
// the Seed copy, no pick without the confirm, save per pick, determinism against the sim.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { AvailablePlayer, DraftView, FranchiseState, Position } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import * as D from "../src/ui/draftRoom";
import * as S from "../src/ui/screens";
import { FakeEl, MOTION, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 600_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

installFakeDom();

type Top = { id: string } & Record<string, unknown>;
type Room = Record<string, unknown> & { view: DraftView; preview: unknown };

/** The App with a real FranchiseSession behind its client; `pump` answers queued requests in order, as the worker does. */
function roomApp(o: { reduced?: boolean; speed?: "1x" | "2x" | "skip" } = {}) {
  const g = simGame(1, "away");
  const reduced = o.reduced !== false;
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: { ...(reduced ? {} : { reducedMotion: "off" }), ...(o.speed === undefined ? {} : { speed: o.speed }) } });
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  const sent: ToWorker[] = [];
  const fs = new FranchiseSession(prepared, (m) => hh.call("onWorker", structuredClone(m)));
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    client: {
      send: (m: ToWorker) => {
        sent.push(m);
        if (m.t === "franchise") queue.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req });
      },
    },
    storage: false,
    hasSave: false,
    checking: false,
    render: () => undefined,
    renderStatus: () => undefined,
    screenTrail: { open: () => undefined, close: () => 0 },
    reducedQuery: { matches: reduced },
    animator: { stop: () => undefined, resume: () => undefined },
  });
  const pump = (): void => {
    for (let n = 0; queue.length > 0 && n < 10_000; n++) {
      const q = queue.shift() as { id?: number; req: FranchiseRequest };
      fs.handle(structuredClone(q.req), q.id);
    }
  };
  const fr = (): Record<string, unknown> & { room: Room; record: { save: FranchiseState } } => (hh.app as unknown as { fr: Record<string, unknown> & { room: Room; record: { save: FranchiseState } } }).fr;
  const room = (): Room => fr().room;
  const top = (): Top => (hh.app["stack"] as Top[]).at(-1) as Top;
  const ev = (k: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined, ...extra });
  const key = (k: string, extra: Record<string, unknown> = {}): void => {
    hh.call("onKey", ev(k, extra));
    pump();
  };
  /** A key with the worker not yet answering. */
  const keyNoReply = (k: string): void => hh.call("onKey", ev(k));
  /** Answers only the oldest queued request. */
  const pumpOne = (): void => {
    const q = queue.shift();
    if (q !== undefined) fs.handle(structuredClone(q.req), q.id);
  };
  const franchiseReqs = (): FranchiseRequest[] => sent.filter((m): m is Extract<ToWorker, { t: "franchise" }> => m.t === "franchise").map((m) => m.req);
  const reqs = (op: string): FranchiseRequest[] => franchiseReqs().filter((r) => r.op === op);
  const model = (): S.ScreenModel => hh.call<S.ScreenModel>("screenModel");
  const status = (): string => hh.call<string>("roomStatus");
  const frameText = (): string => hh.call<FakeEl>("menuFrame").textContent;
  return { hh, app: hh.app, pump, pumpOne, fr, room, top, key, keyNoReply, sent, reqs, franchiseReqs, model, status, frameText, fs };
}
type RoomApp = ReturnType<typeof roomApp>;

/** Start the draft from F3 with `seed` and `slot`: the room opens with the user on the clock. */
function startDraft(a: RoomApp, seed = 2026, slot = 6): void {
  (a.fr() as Record<string, unknown>)["record"] = null;
  a.key("3");
  const f = a.top()["f"] as { seed: number; team: unknown; slot: number | "random" };
  f.seed = seed;
  f.team = null; // F3 opened on a random seed and keeps its team by name: take this league's first, the same every run.
  (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed }, "setupTeams");
  a.pump();
  f.slot = slot;
  a.key("4");
  expect(a.top().id).toBe("draft");
}

/** Auto-drafts the rest through the menu and its confirm, at once (reduced motion). */
function autoDraftRest(a: RoomApp): void {
  a.key("Escape");
  a.key("2");
  a.key("1");
}

const userPicks = (v: DraftView) => v.picks.filter((e) => e.teamId === v.userTeam);

afterEach(() => vi.useRealTimers());

// ---------------------------------------------------------------- Decision 4 and FR9: the reveal pace

describe("Decision 4: the reveal is revealMs a pick, shrinking to fit revealMaxMs, from data/ui/motion.json", () => {
  it("motion.json holds the designed values", () => {
    expect(MOTION.draft).toMatchObject({ revealMs: 200, revealMaxMs: 6000 });
  });

  it("the per-pick time shrinks to fit the cap, and at 2x both halve", () => {
    const m = { revealMs: 200, revealMaxMs: 6000 };
    for (const n of [1, 12, 30, 31, 50, 60, 120, 640]) {
      const step = D.revealStep(n, "1x", false, m);
      expect(step, `1x ${n}`).toBeGreaterThan(0);
      expect(step, `1x ${n}`).toBeLessThanOrEqual(200);
      expect(step * n, `1x ${n}`).toBeLessThanOrEqual(6000);
      // Shrinks only as much as the cap needs (within a millisecond of min(200, 6000 / n)).
      expect(step, `1x ${n}`).toBeGreaterThanOrEqual(Math.min(200, 6000 / n) - 1);
      const half = D.revealStep(n, "2x", false, m);
      expect(half * n, `2x ${n}`).toBeLessThanOrEqual(3000);
      expect(half, `2x ${n}`).toBeGreaterThanOrEqual(Math.min(100, 3000 / n) - 1);
    }
  });

  it("the app's beat reads the values from its motion data, not a literal", () => {
    vi.useFakeTimers();
    const a = roomApp({ reduced: false, speed: "1x" });
    a.app["motion"] = { ...MOTION, draft: { revealMs: 40, revealMaxMs: 400 } };
    startDraft(a);
    vi.advanceTimersByTime(400);
    a.pump();
    a.key("Enter");
    const beat = a.room()["beat"] as { picks: unknown[]; step: number } | null;
    expect(beat).not.toBeNull();
    if (beat === null) return;
    expect(beat.step).toBeLessThanOrEqual(40);
    expect(beat.step * beat.picks.length).toBeLessThanOrEqual(400);
  });

  it("FR9: at 1x the beat ends by itself within revealMaxMs and the board goes live; at 2x within half of it", () => {
    for (const speed of ["1x", "2x"] as const) {
      vi.useFakeTimers();
      const a = roomApp({ reduced: false, speed });
      startDraft(a);
      vi.advanceTimersByTime(MOTION.draft.revealMaxMs);
      a.pump();
      a.key("Enter");
      const r = a.room();
      expect(r["beat"], speed).not.toBeNull();
      // While it runs the screen is the feed, never the pool.
      expect(a.model().id).toBe("draftFeed");
      vi.advanceTimersByTime((speed === "1x" ? MOTION.draft.revealMaxMs : MOTION.draft.revealMaxMs / 2) + 50);
      a.pump();
      expect(r["beat"], speed).toBeNull();
      expect(r.view.userOnClock).toBe(true);
      expect(a.model().id).toBe("draftRoom");
      vi.useRealTimers();
    }
  });

  it("no beat at Skip speed or with reduced motion: you land on your next pick", () => {
    for (const o of [{ reduced: true }, { reduced: false, speed: "skip" as const }]) {
      const a = roomApp(o);
      startDraft(a);
      a.key("Enter");
      expect(a.room()["beat"]).toBeNull();
      expect(a.room().view.userOnClock).toBe(true);
      expect(a.model().id).toBe("draftRoom");
    }
  });

  it("no draft-speed control on the draft screens (the existing Animation speed setting only)", () => {
    const models = [S.draftRoomScreen({ empty: false, preview: true }), S.draftFeedScreen({ paused: false, auto: false }), S.draftFeedScreen({ paused: false, auto: true }), S.draftMenuScreen({ picksLeft: 40, seed: 1, canAuto: true })];
    for (const m of models) for (const r of m.rows) expect(`${r.label} ${r.note ?? ""}`, m.id).not.toMatch(/speed|pace|faster|slower/i);
  });
});

// ---------------------------------------------------------------- Decision 6: legality, guard, held keys, no undo

describe("Decision 6 and C8: Enter, the four legality sentences, held keys, no undo", () => {
  it("each blockedBy rule has its Use word and its sentence", () => {
    expect(D.blockedSentence("positionMax", "WR")).toBe("You have the most wide receivers a roster can carry.");
    expect(D.blockedSentence("minimumsReachable", "QB")).toBe("Every pick you have left must fill an open starting spot.");
    expect(D.blockedSentence("poolCoversMinimums", "OL")).toBe("The league needs the offensive linemen left to fill its starting spots.");
    expect(D.blockedSentence("completionExists", "CB")).toBe("Taking him would leave a team unable to finish its roster.");
  });

  it("in the room, Enter on an off row of each rule shows its sentence and sends no pick", () => {
    const a = roomApp();
    startDraft(a);
    const r = a.room();
    const rules = [
      ["positionMax", "Full"],
      ["minimumsReachable", "Need elsewhere"],
      ["poolCoversMinimums", "Held back"],
      ["completionExists", "Held back"],
    ] as const;
    for (const [rule, word] of rules) {
      const first = D.boardRows(r.view, "All", "overall")[0] as AvailablePlayer;
      // The worker's view with the top player off for this rule.
      const available = r.view.available.map((p) => (p.id === first.id ? { ...p, legal: false, blockedBy: rule } : p));
      r.view = { ...r.view, available } as DraftView;
      r["cache"] = null;
      const p = a.hh.call<{ rows: AvailablePlayer[] }>("roomBoard").rows[0] as AvailablePlayer;
      expect(p.id).toBe(first.id);
      expect(D.useText(p)).toBe(word);
      const before = a.reqs("pick").length;
      a.key("Enter");
      a.key("Enter");
      expect(a.reqs("pick"), rule).toHaveLength(before);
      expect(a.status(), rule).toBe(D.blockedSentence(rule, p.position));
    }
  });

  it("a held A never auto-picks", () => {
    const a = roomApp();
    startDraft(a);
    a.key("a", { repeat: true });
    a.key("A", { repeat: true });
    expect(a.reqs("autoPick")).toHaveLength(0);
    expect(userPicks(a.room().view)).toHaveLength(0);
  });

  it("Enter while the worker hasn't answered sends no second pick and says 'Still drafting ...'", () => {
    const a = roomApp();
    startDraft(a);
    const p = D.boardRows(a.room().view, "All", "overall")[0] as AvailablePlayer;
    a.keyNoReply("Enter");
    a.keyNoReply("Enter");
    a.keyNoReply("a");
    expect(a.reqs("pick")).toHaveLength(1);
    expect(a.reqs("autoPick")).toHaveLength(0);
    expect(a.status()).toBe(`Still drafting ${D.shortName(p.name)}...`);
    a.pump();
    expect(userPicks(a.room().view).map((e) => e.playerId)).toEqual([p.id]);
  });

  it("no undo: no screen offers one, and undo-like keys change nothing and send nothing", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Enter");
    const r = a.room();
    const picks = r.view.picks.length;
    const sent = a.franchiseReqs().length;
    for (const k of ["z", "Z", "u", "U", "Delete"]) a.key(k);
    a.key("z", { ctrlKey: true });
    a.key("z", { metaKey: true });
    expect(a.franchiseReqs()).toHaveLength(sent);
    expect(r.view.picks).toHaveLength(picks);
    const models = [a.model(), S.draftMenuScreen({ picksLeft: 1, seed: 1, canAuto: true }), S.draftLogScreen({ mine: false }), S.draftRecapScreen()];
    for (const m of models) for (const row of m.rows) expect(row.label, m.id).not.toMatch(/undo|take back|unpick/i);
    expect(a.frameText()).not.toMatch(/undo/i);
  });

  it("Auto-pick with no preview: A is off with its reason and the status line says 'Auto-pick isn't available.'", () => {
    const a = roomApp();
    startDraft(a);
    a.room().preview = null;
    const row = a.model().rows.find((x) => x.key === "A");
    expect(row?.on).toBe(false);
    expect(row?.reason).toBeTruthy();
    a.key("a");
    expect(a.reqs("autoPick")).toHaveLength(0);
    expect(a.status()).toBe("Auto-pick isn't available.");
  });
});

// ---------------------------------------------------------------- saving, auto-draft and determinism

describe("F5: saved after every pick; auto-draft only through its confirm", () => {
  it("after each Enter, A and T the app sends save and the stored record holds that pick", () => {
    const a = roomApp();
    startDraft(a);
    for (const k of ["Enter", "a", "t", "Enter", "a"]) {
      if (k === "t") a.key("ArrowDown");
      const saves = a.reqs("save").length;
      a.key(k);
      expect(a.reqs("save").length, k).toBeGreaterThan(saves);
      const v = a.room().view;
      const stored = a.fr().record.save;
      expect(stored.draft.picks.length, k).toBe(v.picks.length);
      expect(stored.draft.targets, k).toEqual(v.user.targets);
      const mine = userPicks(v).at(-1);
      if (k !== "t") expect(stored.draft.picks.some((e) => e.playerId === mine?.playerId), k).toBe(true);
    }
    // "the app sends save after the draft reply": the request after each pick, auto-pick and target is save.
    const all = a.franchiseReqs();
    const commits = all.map((r, i) => [r.op, i] as const).filter(([op]) => op === "pick" || op === "autoPick" || op === "setTarget");
    expect(commits).toHaveLength(5);
    for (const [op, i] of commits) expect(all[i + 1]?.op, `${op} at ${i}`).toBe("save");
  });

  it("Esc on the auto-draft confirm goes back with nothing sent and no pick made for you", () => {
    const a = roomApp();
    startDraft(a);
    const made = userPicks(a.room().view).length;
    a.key("Escape");
    a.key("2");
    expect(a.top().id).toBe("draftAutoConfirm");
    a.key("Escape");
    expect(a.reqs("setAutoDraft")).toHaveLength(0);
    expect(a.reqs("autoPick")).toHaveLength(0);
    expect(userPicks(a.room().view)).toHaveLength(made);
    // Resume returns to the live board, still on the clock, nothing drafted.
    a.key("Escape");
    expect(a.top().id).toBe("draft");
    expect(a.room().view.userOnClock).toBe(true);
    expect(userPicks(a.room().view)).toHaveLength(made);
  });

  it("between your picks the league's picks never include one for you: every pick of yours answers your Enter or A", () => {
    const a = roomApp();
    startDraft(a);
    for (const k of ["Enter", "a", "Enter", "Enter", "a", "a"]) a.key(k);
    const v = a.room().view;
    expect(userPicks(v)).toHaveLength(a.reqs("pick").length + a.reqs("autoPick").length);
    expect(a.reqs("setAutoDraft")).toHaveLength(0);
    for (const r of a.reqs("runDraft")) expect((r as { through?: string }).through).toBe("nextUserPick");
  });

  it("F5c2 copy (revision 3): what it does and that it can't be stopped, the same at every Animation speed, never 'weaker' or 'rough'", () => {
    // Spec revision 3, F5c2: 'a body line "Targets are taken first when the roster can use them. The
    // draft will finish at once and can't be stopped." ... The body line is the same at every Animation
    // speed (amended 2026-12-12; revision 2 promised "Space stops it at your next pick" below Skip).'
    // FR10: "Auto-draft the rest passes F5c2, whose body line is the same at 1x, 2x and Skip and says it
    // can't be stopped." Fails on "the old 'Space stops it' line".
    const body = ["Targets are taken first when the roster can use them. The draft will finish at once and can't be stopped."];
    const confirm = S.autoDraftConfirmScreen as (o: { picksLeft: number; instant?: boolean }) => S.ScreenModel;
    for (const m of [confirm({ picksLeft: 41 }), confirm({ picksLeft: 41, instant: false }), confirm({ picksLeft: 41, instant: true })]) {
      expect(m.body).toEqual(body);
      expect(JSON.stringify(m)).not.toMatch(/weak|rough|worse|best pick/i);
      expect(JSON.stringify(m)).not.toMatch(/Space stops|stops it/i);
    }
    // The app shows that line at every speed, with and without reduced motion.
    for (const o of [{}, { reduced: false, speed: "1x" as const }, { reduced: false, speed: "2x" as const }, { reduced: false, speed: "skip" as const }]) {
      vi.useFakeTimers();
      const a = roomApp(o);
      startDraft(a);
      a.key("Escape");
      a.key("2");
      expect(a.top().id).toBe("draftAutoConfirm");
      expect(a.model().body, JSON.stringify(o)).toEqual(body);
      vi.useRealTimers();
    }
  });
});

describe("Determinism: the draft the app makes is the sim's for the same seed and picks", () => {
  /** The state-changing franchise requests the app sent, in order. */
  const commands = (a: RoomApp): FranchiseRequest[] => a.franchiseReqs().filter((r) => ["create", "pick", "autoPick", "setTarget", "setAutoDraft", "runDraft"].includes(r.op));

  function replay(reqs: readonly FranchiseRequest[]): FranchiseState {
    let last: FromWorker | null = null;
    const fs = new FranchiseSession(prepared, (m) => (last = structuredClone(m)));
    const ask = (req: FranchiseRequest): FranchiseReply => {
      fs.handle(structuredClone(req));
      const m = last as FromWorker | null;
      if (m === null || m.t !== "franchise") throw new Error(req.op);
      return m.res;
    };
    for (const r of reqs) {
      const res = ask(r);
      expect(res.op, r.op).not.toBe("error");
    }
    const s = ask({ op: "save" });
    if (s.op !== "saved") throw new Error("save");
    return s.save;
  }

  it("hand picks, a target, auto-picks, then auto-draft: the stored franchise equals a bare sim session given the same commands, and a second app run", () => {
    const run = (): { a: RoomApp; save: FranchiseState } => {
      const a = roomApp();
      startDraft(a, 4242, 11);
      a.key("ArrowDown");
      a.key("ArrowDown");
      a.key("Enter");
      a.key("ArrowDown");
      a.key("t");
      a.key("a");
      a.key("ArrowRight");
      a.key("ArrowRight");
      a.key("ArrowRight");
      a.key("Enter");
      autoDraftRest(a);
      expect(a.top().id).toBe("draftRecap");
      return { a, save: a.fr().record.save };
    };
    const one = run();
    const two = run();
    const strip = (s: FranchiseState): unknown => ({ ...s, build: undefined });
    expect(strip(two.save)).toEqual(strip(one.save));
    const sim = replay(commands(one.a));
    expect(sim.draft.picks).toEqual(one.save.draft.picks);
    expect(strip(sim)).toEqual(strip(one.save));
    expect(one.save.draft.picks).toHaveLength(32 * 53);
  });
});

// ---------------------------------------------------------------- the room's words and numbers

describe("F5 words: bug, tracker, board rows, live region", () => {
  it("the bug's last segment: back to back reads 'you pick again'; no next pick reads 'Your last pick'", () => {
    const a = roomApp();
    startDraft(a);
    const v = a.room().view;
    const n = v.userNextPick;
    if (n === null) throw new Error("no next pick");
    expect(D.bugText({ ...v, userNextPick: { ...n, overallPick: (v.overallPick ?? 0) + 1, backToBack: true } } as DraftView).next).toBe(`NEXT: PICK ${(v.overallPick ?? 0) + 1}, you pick again`);
    expect(D.bugText({ ...v, userNextPick: null } as DraftView).next).toBe("Your last pick");
  });

  it("Starters open: a count, then words once five or fewer positions have one", () => {
    expect(D.startersOpenText({ requiredLeft: 22, mustFill: Array.from({ length: 8 }, (_, i) => ({ position: D.DRAFT_POSITIONS[i] as Position, count: 1 })) })).toBe("Starters open: 22");
    expect(D.startersOpenText({ requiredLeft: 4, mustFill: [{ position: "OL", count: 2 }, { position: "CB", count: 1 }, { position: "K", count: 1 }] })).toBe("Starters open: OL 2, CB, K");
  });

  it("a board row's accessible name carries the row, positions in full", () => {
    const p = { id: "P1", name: "Jalen Smith", position: "WR", overall: 84, ratings: { speed: 91, strength: 62, agility: 88, awareness: 79 }, skills: {}, positionRank: 4, legal: true, blockedBy: null, use: "starter", depthRank: 1 } as unknown as AvailablePlayer;
    expect(D.rowName(p, true)).toBe("Jalen Smith, wide receiver, overall 84, speed 91, strength 62, agility 88, awareness 79. Starter. Target.");
    expect(D.rowName(p, false)).toBe("Jalen Smith, wide receiver, overall 84, speed 91, strength 62, agility 88, awareness 79. Starter.");
  });

  it("the empty board words", () => {
    expect(D.emptyBoardText("QB")).toBe("No quarterbacks left.");
    expect(D.emptyBoardText("Targets")).toBe("No targets yet. Press T on a player to mark him.");
  });

  it("the live region: your turn, then 'You drafted <full name>, <position>, <overall>.'", () => {
    const a = roomApp();
    startDraft(a);
    const live = (a.app["root"] as unknown as { live: FakeEl }).live;
    expect(live.textContent).toMatch(new RegExp(`^Pick ${a.room().view.overallPick}\\. You're on the clock\\.`));
    const calls: string[] = [];
    const real = Object.getPrototypeOf(a.app).say as (t: string) => void;
    a.app["say"] = (t: string) => {
      calls.push(t);
      real.call(a.app, t);
    };
    const q = D.boardRows(a.room().view, "All", "overall")[0] as AvailablePlayer;
    a.key("Enter");
    expect(calls).toContain(`You drafted ${q.name}, ${D.positionName(q.position)}, ${q.overall}.`);
    expect(D.positionName(q.position)).toBe(D.positionName(q.position).toLowerCase());
  });

  it("FR5 (tracker): picks made, starters open, team average to one decimal and its rank are the worker's fields", () => {
    const a = roomApp();
    startDraft(a);
    for (const k of ["Enter", "a", "Enter"]) a.key(k);
    const v = a.room().view;
    const mine = v.summaries.find((s) => s.teamId === v.userTeam);
    if (mine === undefined || mine.averages.team === null || mine.ranks.team === null) throw new Error("no summary");
    const frame = a.hh.call<FakeEl>("menuFrame");
    const tracker = frame.querySelector(".draft-tracker")?.textContent ?? "";
    expect(tracker).toContain(`${v.userPicksMade} of ${v.userPicksTotal} picks`);
    expect(tracker).toContain(D.startersOpenText(v.user));
    expect(tracker).toContain(mine.averages.team.toFixed(1));
    expect(tracker).toContain(D.rankOf(mine.ranks.team, v.summaries.length));
  });
});

// ---------------------------------------------------------------- F5c, F5c3, F5d

describe("F5c draft menu, F5c3 draft log, F5d compare", () => {
  it("F5c: the seed line reads 'Seed 2026', never 'League seed'; Esc is Resume", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Escape");
    expect(a.top().id).toBe("draftMenu");
    const t = a.frameText();
    expect(t).toContain("Seed 2026");
    expect(t).not.toMatch(/league seed/i);
    a.key("Escape");
    expect(a.top().id).toBe("draft");
  });

  it("F5c3: every pick so far, newest round first; Show toggles to my picks only", () => {
    const a = roomApp();
    startDraft(a);
    for (let i = 0; i < 3; i++) a.key("Enter");
    const v = a.room().view;
    const rounds = D.draftLogRounds(v.picks, v.userTeam, false);
    expect(rounds.flatMap((r) => r.picks)).toHaveLength(v.picks.length);
    for (let i = 1; i < rounds.length; i++) expect((rounds[i - 1] as { round: number }).round).toBeGreaterThan((rounds[i] as { round: number }).round);
    const mine = D.draftLogRounds(v.picks, v.userTeam, true).flatMap((r) => r.picks);
    expect(mine.map((e) => e.playerId).sort()).toEqual(userPicks(v).map((e) => e.playerId).sort());
    a.key("Escape");
    a.key("3");
    expect(a.top().id).toBe("draftLog");
    expect(a.model().rows[0]?.note).toBe("All picks");
    a.key("1");
    expect(a.model().rows[0]?.note).toBe("My picks");
  });

  it("F5d: the header note, the You tag, no difference column; the right side names 'higher' or 'level' for screen readers", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Enter");
    a.key("c");
    expect(a.top().id).toBe("compare");
    const frame = a.hh.call<FakeEl>("menuFrame");
    const t = frame.textContent;
    expect(t).toContain("Averages are of the players drafted so far.");
    expect(t).toContain("You");
    // No signed difference (+3) on Compare's two tables.
    const tables = [...frame.querySelectorAll(".compare-table"), ...frame.querySelectorAll(".compare-side")];
    expect(tables.length).toBe(2);
    for (const tb of tables) expect(tb.textContent).not.toMatch(/[+−]\d/);
    // Compare a team with players against yours (which has one): each line with two averages says higher or level.
    a.key("ArrowDown");
    const side = a.hh.call<FakeEl>("menuFrame").querySelector(".compare-side");
    const words = side?.querySelectorAll(".sr-only").map((x) => x.textContent.trim()) ?? [];
    expect(words.length).toBeGreaterThan(0);
    for (const w of words) expect(["higher", "level"]).toContain(w);
    expect(a.model().rows.map((r) => r.label)).toEqual(["Sort", "Roster", "Close"]);
  });
});

// ---------------------------------------------------------------- F6 recap and F9 roster

describe("F6 recap (slice 2) and F9 roster", () => {
  it("F6: ranks as 'Nth of 32', the auto-drafted line, no grade; slice 3's rows with no Trades link; Esc to the Franchise menu", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Enter");
    autoDraftRest(a);
    expect(a.top().id).toBe("draftRecap");
    const v = a.room().view;
    const t = a.frameText();
    expect(t).toMatch(/\b\d+(st|nd|rd|th) of 32\b/);
    expect(t).toContain(`${D.autoDraftedCount(v)} of your picks were auto-drafted.`);
    expect(D.autoDraftedCount(v)).toBe(v.userPicksTotal - 1);
    expect(t).not.toMatch(/\bgrade\b|\bprojected\b|win probability|favou?rite/i);
    // No letter grade: no lone A to F (with + or -) as a cell.
    const cells = a.hh.call<FakeEl>("menuFrame").querySelectorAll("td").map((c) => c.textContent.trim());
    for (const c of cells) expect(c).not.toMatch(/^[A-F][+-]?$/);
    // Spec F6 (revision 2): "[1] Start the season   [2] Roster   [3] League   [Esc] Franchise menu".
    // Build order: "F6 in slice 2 shows only Roster and Esc (to the main menu). Start the season and
    // League need the hub and League, which come in slice 3." Slice 3: "F6 gains Start the season and
    // League". Trades arrive in slice 4 ("F10 trade, the hub's Trades row"), so no Trades link yet.
    expect(a.model().rows.map((r) => `${r.key} ${r.label}`)).toEqual(["1 Start the season", "2 Roster", "3 League", "Esc Franchise menu"]);
    expect(t).not.toMatch(/Trades?\b|\bHub\b/);
    a.key("Escape");
    expect(a.top().id).toBe("franchiseMenu");
  });

  it("F6: the position table's starters and depth follow the user's summary; strongest and thinnest are stated as ranks", () => {
    const a = roomApp();
    startDraft(a);
    autoDraftRest(a);
    const t = a.frameText();
    expect(t).toMatch(/Strongest: [A-Z]{1,2}, \d+(st|nd|rd|th) of 32\./);
    expect(t).toMatch(/Thinnest: [A-Z]{1,2}, \d+(st|nd|rd|th) of 32\./);
  });

  it("F9 mid-draft from Compare: 'Roster: n of 53' in the header, # blank before the draft ends; Left and Right change the unit", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Enter");
    a.key("c");
    a.key("Enter");
    expect(a.top().id).toBe("fRoster");
    const summary = (a.top() as unknown as { summary: { playerCount: number } | null }).summary;
    expect(summary).not.toBeNull();
    const frame = a.hh.call<FakeEl>("menuFrame");
    expect(frame.textContent).toContain(`Roster: ${summary?.playerCount} of 53`);
    const table = frame.querySelector(".franchise-roster");
    const head = table?.querySelectorAll("th").map((x) => x.textContent) ?? [];
    const numCol = head.indexOf("#");
    if (numCol >= 0) for (const tr of table?.querySelectorAll("tbody tr") ?? []) expect(tr.elements[numCol]?.textContent.trim() ?? "").toBe("");
    const unit = a.top()["unit"];
    a.key("ArrowRight");
    expect(a.top()["unit"]).not.toBe(unit);
    expect(a.sent.some((m) => m.t === "ranks")).toBe(false);
  });

  it("F9: an empty unit says 'No players in this unit yet.' and Enter is off ('no players')", () => {
    const a = roomApp();
    startDraft(a);
    a.key("c");
    // The user's team before its first pick has no players in any unit.
    const v = a.room().view;
    const order = D.compareOrder(v.summaries, a.room()["teams"] as never, "team");
    const mine = order.findIndex((s) => s.teamId === v.userTeam);
    a.top()["sel"] = mine;
    a.key("Enter");
    expect(a.top().id).toBe("fRoster");
    expect(a.frameText()).toContain("No players in this unit yet.");
    expect(a.model().rows.find((r) => r.key === "Enter")).toMatchObject({ on: false, reason: "no players" });
  });
});

// ---------------------------------------------------------------- re-check after the review fixes (61e6fec)

describe("re-check: busy T, refused requests, held keys, the menu holds the draft", () => {
  it("T while the post-pick batch is out sends nothing and shows the busy line", () => {
    const a = roomApp();
    startDraft(a);
    a.keyNoReply("Enter");
    // The pick's reply is in; its save and the league's runDraft are still out.
    a.pumpOne();
    expect(a.franchiseReqs().slice(-2).map((r) => r.op).sort()).toEqual(["runDraft", "save"]);
    a.keyNoReply("ArrowDown");
    a.keyNoReply("t");
    a.keyNoReply("T");
    expect(a.reqs("setTarget")).toHaveLength(0);
    expect(a.status()).toMatch(/^(Working\.\.\.|Still drafting .+\.\.\.)$/);
    a.pump();
    expect(a.room().view.userOnClock).toBe(true);
    expect(a.room().view.user.targets).toEqual([]);
  });

  it("a refused pick keeps the room and the stored franchise; the next Enter drafts", () => {
    const a = roomApp();
    startDraft(a);
    const stored = structuredClone(a.fr().record.save);
    const gone = a.room().view.picks[0];
    if (gone === undefined) throw new Error("no pick");
    a.room()["busy"] = "X";
    (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "pick", playerId: gone.playerId }, "roomPick");
    a.pump();
    expect(a.top().id).toBe("draft");
    expect(a.status()).not.toBe("");
    expect(a.fr().record.save).toEqual(stored);
    const p = D.boardRows(a.room().view, "All", "overall")[0] as AvailablePlayer;
    a.key("Enter");
    expect(userPicks(a.room().view).map((e) => e.playerId)).toEqual([p.id]);
  });

  it("any other refused draft request is a real failure: the sim error screen (spec F5 States, worker or draft error)", () => {
    const a = roomApp();
    startDraft(a);
    Object.assign(a.app, { showSimError: Object.getPrototypeOf(a.app).showSimError });
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    a.room()["busy"] = "";
    (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "runDraft", through: "end", maxPicks: -3 }, "roomRun");
    a.pump();
    err.mockRestore();
    expect(a.top().id).toBe("simError");
  });

  it("Decision 6: with the extra guard armed, a held Enter still never drafts", () => {
    const a = roomApp();
    startDraft(a);
    const r = a.room();
    a.key("ArrowLeft");
    a.key("ArrowLeft");
    expect(D.DRAFT_TABS[r["tab"] as number]).toBe("K");
    for (let i = 0; i < r.view.user.positions.K.target; i++) a.key("Enter");
    const sent = a.reqs("pick").length;
    a.key("Enter");
    expect(a.status()).toBe(D.extraGuard(r.view.user.positions.K));
    a.key("Enter", { repeat: true });
    a.key("Enter", { repeat: true });
    expect(a.reqs("pick")).toHaveLength(sent);
    // Held Page Up and Up still move the highlight.
    a.key("End");
    const end = r["sel"] as number;
    a.key("ArrowUp", { repeat: true });
    expect(r["sel"]).toBe(Math.max(0, end - 1));
    a.key("PageUp", { repeat: true });
    expect(r["sel"]).toBe(Math.max(0, end - 11));
  });

  it("the draft log opened from the menu mid-batch also holds the draft: no runDraft until the room is back on top", () => {
    const a = roomApp();
    startDraft(a);
    const runs = a.reqs("runDraft").length;
    a.keyNoReply("Enter");
    a.keyNoReply("Escape");
    a.key("3");
    expect(a.top().id).toBe("draftLog");
    a.pump();
    expect(a.reqs("runDraft")).toHaveLength(runs);
    expect(a.room().view.userOnClock).toBe(false);
    a.key("Escape");
    expect(a.top().id).toBe("draftMenu");
    expect(a.reqs("runDraft")).toHaveLength(runs);
    a.key("Escape");
    expect(a.top().id).toBe("draft");
    expect(a.reqs("runDraft")).toHaveLength(runs + 1);
    expect(a.room().view.userOnClock).toBe(true);
  });
});
