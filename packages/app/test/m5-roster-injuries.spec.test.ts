// RD5, RD6 and RD7 (docs/specs/m5-rosters-design.md): the injury line in played games, and games out
// on every screen between games. Injuries are made common by multiplying the rates in a copy of the
// data, so a few games hold every kind of notice. The expected words are written here from the
// design's sentences, and games out are worked out here from the save.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, InjuryNotice, PlayerView, Position, TeamSummary } from "@clipboard-football/shared";
import type { DecisionRequest, GameEvent, Team } from "../src/engine/types";
import { withoutClockSense } from "../../../scripts/franchise/data";
import { pendingPlay } from "../src/ui/pending";
import { FakeEl, installFakeDom } from "./fake-dom";
import { BANNED, ME, Rig, data, drafted, gamesLeftByHand, prepare, short, summary, withInjuryRate, worker } from "./m5-roster-spec-support";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });
beforeAll(() => {
  installFakeDom(1280, 720);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
});

// ---------------------------------------------------------------- the design's sentences

const FULL: Record<Position, string> = { QB: "Quarterback", RB: "Running back", WR: "Wide receiver", TE: "Tight end", OL: "Offensive lineman", DL: "Defensive lineman", LB: "Linebacker", CB: "Cornerback", S: "Safety", K: "Kicker", P: "Punter" };

const list = (xs: readonly string[]): string => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1) as string}`);

/** "RB 22 is hurt. RB 31 is in.", "Their CB 24 is hurt. CB 30 is in.", "RB 22 is back in.", "RB 22 and OL 71 are hurt. Details has the rest." One line per team, his first. */
function sentences(notices: readonly InjuryNotice[], human: Team): string[] {
  return ([human, human === "home" ? "away" : "home"] as const).flatMap((side) => {
    const mine = notices.filter((n) => n.side === side);
    // Back again before a screen could say he left: nothing happened that he needs to hear.
    const returned = new Set(mine.filter((n) => n.kind === "back" && mine.some((h) => h.kind === "hurt" && h.play < n.play && h.left?.playerId === n.cameIn?.playerId)).map((n) => n.cameIn?.playerId));
    const hurt = mine.filter((n) => n.kind === "hurt" && !returned.has(n.left?.playerId ?? ""));
    const back = side === human ? mine.filter((n) => n.kind === "back" && !returned.has(n.cameIn?.playerId)) : [];
    const their = side === human ? "" : "Their ";
    const parts: string[] = [];
    if (hurt.length > 1) parts.push(`${their}${list(hurt.map((n) => `${n.position} ${n.left?.number}`))} are hurt. Details has the rest.`);
    else if (hurt[0] !== undefined) {
      const n = hurt[0];
      parts.push(`${their}${n.position} ${n.left?.number} is hurt.`);
      if (n.cameIn !== null) parts.push(`${n.position} ${n.cameIn.number} is in.`);
    }
    for (const n of back) parts.push(`${n.position} ${n.cameIn?.number} is back in.`);
    return parts.length === 0 ? [] : [parts.join(" ")];
  });
}

// ---------------------------------------------------------------- in the game

interface Game {
  request: DecisionRequest | null;
  events: GameEvent[];
  human: Team;
  run?: { waiting: { timer?: ReturnType<typeof setTimeout> } | null } | null;
  franchise?: string;
  matchup: Record<Team, { pool: { players: { id: string; name: string }[] } }>;
}

const injuryLinesOf = (el: FakeEl): string[] => (el.querySelectorAll(".injury-line") as unknown as FakeEl[]).map((x) => x.textContent);

interface Tally {
  screens: number;
  withLine: number;
  notices: number;
  several: number;
  backs: number;
  theirs: number;
  afterSkip: number;
  clearedAtRuling: number;
}

/**
 * Plays the user's next game on the App, checking at every screen that waits: the lines are what has
 * happened since the screen before it (so each shows on the next screen that waits, and is gone after
 * the next snap), in the design's words.
 */
async function playAndCheck(r: Rig, tally: Tally): Promise<void> {
  await r.key("1");
  await r.key("1");
  const app = r.hh.app as unknown as Record<string, unknown>;
  const game = (): Game => app["game"] as Game;
  const g0 = game();
  expect(g0, "the game started").toBeTruthy();
  const names = [...g0.matchup.home.pool.players, ...g0.matchup.away.pool.players].map((p) => p.name.split(" ").slice(1).join(" "));
  /** Every notice the worker has sent, in order. */
  const told = (): InjuryNotice[] => r.replies.flatMap((x) => (x.op === "userGame" ? [...(x.injuries ?? [])] : []));
  /** Events at the last screen that waited. */
  let seen = 0;
  let last: string[] = [];
  let lastSeq: number | null = null;
  let autoSince = false;
  for (let guard = 0; guard < 1500; guard++) {
    const g = game();
    if (g.run != null) {
      // Defense on Auto: its wait is over now.
      autoSince = true;
      clearTimeout(g.run.waiting?.timer);
      r.hh.call("sendAuto", g);
      await r.settle();
      continue;
    }
    if (g.request === null) break;
    const fresh = g.events.slice(seen).some((e) => e.t === "play");
    const since = told().filter((n) => n.play >= seen);
    // A play waiting on a ruling (a flag, a review) has been snapped, so the last play's lines are gone (RD5).
    const ruling = !fresh && pendingPlay(g.request) !== null;
    if (ruling && last.length > 0) tally.clearedAtRuling++;
    const card = r.hh.call<FakeEl>("lastPlayBlock", g);
    // Your own quarterback has a line of his own that stays up (docs/specs/m5-qb-injury.md, m5-qb-injury.test.ts). While it is up this one leaves him out.
    const big = card.querySelectorAll(".qb-line").length > 0;
    const want = fresh ? sentences(since.filter((n) => !(big && n.side === g.human && n.position === "QB")), g.human) : ruling ? [] : last;
    expect(injuryLinesOf(card), `screen ${tally.screens}, after event ${seen}`).toEqual(want);
    expect(injuryLinesOf(r.hh.call<FakeEl>("phoneLastPlay", g)), "the phone's last play line says the same").toEqual(want);
    // RD6 and RD8: positions and numbers only.
    for (const line of want) {
      expect(line).not.toMatch(BANNED);
      expect(line).not.toContain("#");
      for (const name of names) expect(line.includes(` ${name} `) || line.startsWith(`${name} `), line).toBe(false);
    }
    // No screen of its own: the game is all there is, with one request waiting.
    expect(r.stack.map((o) => o.id)).toEqual(["game"]);
    if (lastSeq !== null && !autoSince) expect(g.request.seq, "no extra key press").toBeGreaterThan(lastSeq);
    tally.screens++;
    if (want.length > 0) tally.withLine++;
    if (fresh) {
      tally.notices += since.length;
      tally.several += since.filter((n) => n.kind === "hurt").length > 1 ? 1 : 0;
      tally.backs += want.filter((l) => l.includes("is back in.")).length;
      tally.theirs += want.filter((l) => l.startsWith("Their ")).length;
      if (autoSince && since.length > 0) tally.afterSkip++;
      // Details has the rest: every man hurt since the last screen is there by number and name.
      const hurt = since.filter((n) => n.kind === "hurt");
      if (hurt.length > 1) {
        const sheet = (r.hh.call<FakeEl[]>("detailsBody")).map((e) => e.textContent).join(" ");
        const nameOf = new Map([...g.matchup.home.pool.players, ...g.matchup.away.pool.players].map((p) => [p.id, p.name]));
        for (const n of hurt) expect(sheet).toContain(short(nameOf.get(n.left?.playerId ?? "") as string));
      }
    }
    seen = g.events.length;
    last = want;
    lastSeq = g.request.seq;
    autoSince = false;
    r.hh.call("sendAnswer", g, scriptedAnswer(g.request));
    await r.settle();
  }
  expect(game().request).toBeNull();
  // Screen readers: each man hurt on a play is said once, positions in full.
  const said = r.spoken.join(" \n ");
  for (const n of told()) {
    if (n.kind !== "hurt" || told().filter((x) => x.play === n.play && x.side === n.side).length > 1) continue;
    expect(said, `spoken: play ${n.play}`).toContain(`${n.side === game().human ? "" : "Their "}${n.side === game().human ? FULL[n.position] : FULL[n.position].toLowerCase()} ${n.left?.number} is hurt.`);
  }
  expect(r.waits.filter((w) => w !== "halftime")).toEqual([]);
}

describe("RD5: every notice shows on the next screen that waits and leaves at the snap", () => {
  // Clock sense off: seeds 51 and 52 were picked for what these games hold (a ruling right after an injury, among others).
  const prep = prepare(withoutClockSense(withInjuryRate(12)));
  const empty = (): Tally => ({ screens: 0, withLine: 0, notices: 0, several: 0, backs: 0, theirs: 0, afterSkip: 0, clearedAtRuling: 0 });

  for (const [name, settings] of [
    ["every screen waiting", { autoAdvance: "off", defense: "played" }],
    ["kickoffs and punts continued for him", { autoAdvance: "all", defense: "played" }],
    ["defense on Auto", { autoAdvance: "all", defense: "auto" }],
  ] as const) {
    it(name, async () => {
      const tally = empty();
      // Two games, then on through the seeds until the rarest case has come up: a line cleared by a ruling, or a man hurt on a play Auto took. Every game is checked in full.
      const rare = (): number => (settings.defense === "auto" ? tally.afterSkip : tally.clearedAtRuling);
      for (let seed = 51; seed <= 52 || (rare() === 0 && seed <= 60); seed++) {
        const r = new Rig(prep);
        Object.assign(r.hh.app["settings"] as object, settings);
        await r.load(drafted(prep, seed));
        await playAndCheck(r, tally);
      }
      // The games held what is being tested.
      expect(tally.notices).toBeGreaterThan(10);
      expect(tally.withLine).toBeGreaterThan(8);
      expect(tally.several).toBeGreaterThan(0);
      expect(tally.backs).toBeGreaterThan(0);
      expect(tally.theirs).toBeGreaterThan(0);
      if (settings.defense === "auto") expect(tally.afterSkip).toBeGreaterThan(0);
      else expect(tally.clearedAtRuling).toBeGreaterThan(0);
    });
  }

  it("on a phone that hides the last play, the note line carries it, after a press's status and a save warning", async () => {
    const r = new Rig(prep);
    await r.load(drafted(prep, 51));
    await r.key("1");
    await r.key("1");
    const app = r.hh.app as unknown as Record<string, unknown>;
    const game = (): Game & { hurt?: InjuryNotice[] } => app["game"] as Game;
    for (let i = 0; i < 1500 && (game().hurt ?? []).length === 0; i++) {
      r.hh.call("sendAnswer", game(), scriptedAnswer(game().request as DecisionRequest));
      await r.settle();
    }
    const want = sentences(game().hurt ?? [], game().human).join(" ");
    expect(want).toMatch(/is hurt|are hurt/);
    const parts = (): { kind: string; text: string }[] => r.hh.call("statusParts");
    // Desktop: the line is under the last play, not in the status.
    expect(parts().some((p) => p.kind === "hurt")).toBe(false);
    Object.assign(app, { layoutModeNow: "stacked", phoneGeo: {}, phoneFit: { lastPlay: "full" }, status: "" });
    expect(parts().some((p) => p.kind === "hurt")).toBe(false);
    Object.assign(app, { phoneFit: { lastPlay: "line" } });
    expect(parts().find((p) => p.kind === "hurt")?.text).toBe(want);

    /** Which part the one-line note draws. */
    const drawn = (): string[] => {
      const status = new FakeEl("p");
      status.className = "status";
      const line = new FakeEl("div");
      line.className = "note-line";
      line.append(status);
      const box = new FakeEl("div");
      box.append(line);
      r.hh.call("writeStatus", status);
      r.hh.call("renderNoteLine", box);
      return (status.querySelectorAll(".part.vis") as unknown as FakeEl[]).map((x) => x.textContent);
    };
    expect(drawn()).toEqual([want]);
    app["storageWarning"] = "A warning about saving.";
    expect(drawn()).toEqual(["A warning about saving."]);
    app["status"] = "A press's words.";
    expect(drawn()).toEqual(["A press's words."]);
  });
});

// ---------------------------------------------------------------- between games

describe("RD7: week results, the hub, Roster, the card and Trade agree on games out", () => {
  const d = withInjuryRate(6);
  const prep = prepare(d);
  const out = (n: number): string => `Out ${n} ${n === 1 ? "game" : "games"}`;

  /** The most games his team could still play: its scheduled games not yet final and every playoff round. */
  const couldPlay = (s: FranchiseState): number => {
    const mine = (g: { home: string; away: string }): boolean => g.home === ME || g.away === ME;
    return s.season.schedule.filter(mine).length - s.season.results.filter(mine).length + data.playoffs.rounds.length + 1;
  };
  const absence = (s: FranchiseState, id: string): { left: number; words: string } => {
    const left = gamesLeftByHand(s, id);
    return { left, words: left >= couldPlay(s) ? "Out for the season" : out(left) };
  };
  const players = (t: TeamSummary): PlayerView[] => (Object.keys(t.positions) as Position[]).flatMap((p) => t.positions[p].players);

  it("week after week with injuries from the games themselves", async () => {
    const r = await new Rig(prep).load(drafted(prep, 53));
    let results = 0;
    let checkedMen = 0;
    let offers = 0;
    let backs = 0;
    for (let week = 1; week <= 9; week++) {
      const before = structuredClone(r.state);
      await r.hub();
      await r.key("2");
      expect(r.top.id).toBe("weekResults");
      const s = r.state;
      const t = summary(prep, s);
      const mine = s.rosters[ME] ?? [];
      const men = new Map(players(t).map((p) => [p.id, p]));

      // Week results: what this game cost him, longest first, two by name; and who is back.
      const game = s.season.results.find((g) => g.week === week && (g.home === ME || g.away === ME));
      const lines = r.text();
      const cost = game === undefined ? [] : mine.filter((id) => (s.injuries ?? []).some((i) => i.gameId === game.gameId && i.playerId === id) && gamesLeftByHand(s, id) > 0);
      const returned = game === undefined ? [] : mine.filter((id) => gamesLeftByHand(before, id) > 0 && gamesLeftByHand(s, id) === 0);
      if (cost.length === 0) expect(lines).not.toContain("Hurt: ");
      else {
        results++;
        const longest = cost.map((id) => gamesLeftByHand(s, id)).sort((a, b) => b - a);
        const named = cost.filter((id) => {
          const m = men.get(id) as PlayerView;
          const a = absence(s, id);
          return lines.includes(`${short(m.name)}, ${m.position}, ${a.words.toLowerCase()}.`) || lines.includes(`${short(m.name)}, ${m.position}, plays hurt.`);
        });
        expect(lines).toContain("Hurt: ");
        expect(named.map((id) => gamesLeftByHand(s, id)).sort((a, b) => b - a).slice(0, 2), `week ${week}: the two longest are named`).toEqual(longest.slice(0, 2));
        const at = (id: string): number => lines.indexOf(`${short((men.get(id) as PlayerView).name)}, ${(men.get(id) as PlayerView).position}, `, lines.indexOf("Hurt: "));
        const inOrder = [...named].sort((a, b) => at(a) - at(b)).slice(0, 2);
        expect(inOrder.map((id) => gamesLeftByHand(s, id))).toEqual(longest.slice(0, 2));
        if (cost.length > 2) expect(lines).toContain(` ${cost.length - 2} more on your roster.`);
        else expect(lines).not.toContain("more on your roster");
      }
      if (returned.length === 0) expect(lines).not.toContain("Back: ");
      else {
        backs++;
        const want = returned.map((id) => `${short((men.get(id) as PlayerView).name)}, ${(men.get(id) as PlayerView).position}.`);
        const after = lines.slice(lines.indexOf("Back: "));
        for (const w of want) expect(after).toContain(w);
      }

      const hurtIds = mine.filter((id) => gamesLeftByHand(s, id) > 0);
      // The hub's note.
      await r.hub();
      const playing = hurtIds.filter((id) => {
        const p = men.get(id) as PlayerView;
        const at = t.positions[p.position];
        const healthy = at.players.filter((x) => gamesLeftByHand(s, x.id) === 0).length;
        const shortest = at.players.filter((x) => gamesLeftByHand(s, x.id) > 0).sort((a, b) => gamesLeftByHand(s, a.id) - gamesLeftByHand(s, b.id));
        return shortest.slice(0, Math.max(0, at.min - healthy)).some((x) => x.id === id);
      });
      const outIds = hurtIds.filter((id) => !playing.includes(id));
      const starters = outIds.filter((id) => (Object.keys(t.positions) as Position[]).some((pos) => t.positions[pos].players.slice(0, t.positions[pos].min).some((x) => x.id === id))).length;
      const note = r.row("3").note;
      if (hurtIds.length === 0) expect(note).toBeUndefined();
      else if (playing.length > 0) expect(note).toBe(`${playing.length} ${playing.length === 1 ? "plays" : "play"} hurt${outIds.length === 0 ? "" : `, ${outIds.length} out`}`);
      else expect(note).toBe(`${outIds.length} out${starters === 0 ? "" : `, ${starters} ${starters === 1 ? "starter" : "starters"}`}`);

      // Roster and card.
      await r.key("3");
      for (let u = 0; u < 3; u++) {
        for (const l of r.lines()) {
          if (gamesLeftByHand(s, l.id) === 0) {
            expect(l.depth).not.toMatch(/^Out |^Plays hurt/);
            continue;
          }
          checkedMen++;
          const words = playing.includes(l.id) ? "Plays hurt" : absence(s, l.id).words;
          expect(l.depth.replace(/ ?Your order$/, ""), `week ${week}: Roster, ${l.name}`).toBe(words);
          await r.to(l.id);
          await r.key("Enter");
          expect(r.rows().length).toBeLessThanOrEqual(5);
          expect(r.text(), `week ${week}: card, ${l.name}`).toContain(words);
          await r.key("Escape");
        }
        if (u < 2) await r.key("ArrowRight");
      }

      // Trade: both rosters and the offer.
      await r.hub();
      await r.key("5");
      await r.key("Enter");
      expect(r.top.id).toBe("trade");
      const trade = r.top["t"] as { offer: { partner: string; give: string[]; get: string[] }; unit: { user: number; partner: number } };
      for (const [side, teamId] of [["user", ME], ["partner", trade.offer.partner]] as const) {
        for (let u = 0; u < 3; u++) {
          trade.unit[side] = u;
          for (const l of r.hh.call<{ p: PlayerView; depth: string }[]>("tradeSideLines", trade, side)) {
            const a = absence(s, l.p.id);
            const hurt = gamesLeftByHand(s, l.p.id) > 0;
            if (!hurt) expect(l.depth).not.toMatch(/^Out |^Plays hurt/);
            else if (l.depth !== "Plays hurt") expect(l.depth, `week ${week}: Trade, ${teamId} ${l.p.name}`).toBe(teamId === ME ? a.words : l.depth);
            if (hurt && teamId !== ME) expect(l.depth).toMatch(/^Out |^Plays hurt$/);
          }
        }
      }
      for (const id of hurtIds.slice(0, 3)) {
        const p = men.get(id) as PlayerView;
        trade.offer.give = [id];
        const a = absence(s, id);
        const tail = a.words === "Out for the season" ? "Worth nothing this season." : "Worth less until he's back.";
        expect(r.text(), `week ${week}: the offer`).toContain(`${short(p.name)}, ${p.position} ${p.overall}. ${a.words}. ${tail}`);
        offers++;
      }
      trade.offer.give = [];
    }
    expect(results).toBeGreaterThan(3);
    expect(backs).toBeGreaterThan(1);
    expect(checkedMen).toBeGreaterThan(20);
    expect(offers).toBeGreaterThan(8);
  });

  it("a bye week takes nothing off his games out, on any screen", async () => {
    const base = drafted(prep, 53);
    const played = new Set(base.season.schedule.filter((g) => g.home === ME || g.away === ME).map((g) => g.week));
    const bye = [...Array(18)].map((_x, i) => i + 1).find((w) => !played.has(w)) as number;
    const w = worker(prep, base);
    w.want({ op: "simTo", week: bye }, "sim");
    const healthy = structuredClone(w.state) as FranchiseState & { injuries?: unknown };
    delete healthy.injuries;
    const first = summary(prep, healthy).positions.RB.players[0] as PlayerView;
    const last = healthy.season.results.filter((g) => g.home === ME || g.away === ME).at(-1) as { gameId: string; week: number };
    const s: FranchiseState = { ...healthy, injuries: [{ playerId: first.id, gameId: last.gameId, week: last.week, gamesOut: 2 }] };
    const r = await new Rig(prep).load(s);
    const roster = async (): Promise<string | undefined> => {
      await r.hub();
      await r.key("3");
      return r.lines().find((l) => l.id === first.id)?.depth;
    };
    expect(await roster()).toBe("Out 2 games");
    await r.hub();
    await r.key("2");
    expect(r.state.season.results.some((g) => g.week === bye)).toBe(true);
    expect(r.text()).not.toMatch(/Hurt: |Back: /);
    expect(await roster()).toBe("Out 2 games");
  });

  it("Out for the season begins exactly where his last possible game is covered, and every screen says it", async () => {
    const base = drafted(prep, 54);
    const w = worker(prep, base);
    w.want({ op: "simTo", week: 8 }, "sim");
    const healthy = structuredClone(w.state) as FranchiseState & { injuries?: unknown };
    delete healthy.injuries;
    const most = couldPlay(healthy);
    const [a, b] = summary(prep, healthy).positions.WR.players as [PlayerView, PlayerView];
    const last = healthy.season.results.filter((g) => g.home === ME || g.away === ME).at(-1) as { gameId: string; week: number };
    const s: FranchiseState = { ...healthy, injuries: [a, b].map((p, i) => ({ playerId: p.id, gameId: last.gameId, week: last.week, gamesOut: most - i })) };
    const r = await new Rig(prep).load(s);
    await r.key("3");
    const depth = new Map(r.lines().map((l) => [l.id, l.depth]));
    expect(depth.get(a.id)).toBe("Out for the season");
    expect(depth.get(b.id)).toBe(`Out ${most - 1} games`);
    await r.to(a.id);
    await r.key("Enter");
    expect(r.text()).toContain("Out for the season");
    await r.hub();
    await r.hub();
    await r.key("5");
    await r.key("Enter");
    (r.top["t"] as { offer: { give: string[] } }).offer.give = [a.id, b.id];
    const text = r.text();
    expect(text).toContain(`${short(a.name)}, WR ${a.overall}. Out for the season. Worth nothing this season.`);
    expect(text).toContain(`${short(b.name)}, WR ${b.overall}. Out ${most - 1} games. Worth less until he's back.`);
  });
});
