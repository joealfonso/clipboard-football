// M4 milestone I, I1 (docs/specs/m4-franchise-core.md), written from the spec by test-writer:
// "`pnpm sim:season -- --seed <n>` prints the seed, the draft's first round and each team's
// summary, final standings by division, seeds, the bracket with scores and the champion. Same seed
// twice is byte-identical." This file adds what i-season.test.ts leaves open: the sections in that
// order and complete (32 first-round picks, 32 summaries, 8 divisions of 4, 7 seeds a conference,
// 13 scored playoff games), the text agreeing with the franchise's own standings and bracket, the
// real command run in fresh processes giving the same bytes as in-process, and a different seed
// giving a different season. One in-process season (seed 1) and two child processes run in parallel.

import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { beforeAll, describe, expect, it } from "vitest";
import type { Bracket, FranchiseState, Standings } from "../../packages/shared/src/franchise";
import { bracket, standings } from "../../packages/sim/src/franchise/index";
import { loadFranchise } from "../../scripts/franchise/data";
import { playSeason, renderSeason } from "../../scripts/franchise/season";
import { REPO } from "../../scripts/game/data";

const run = promisify(execFile);
const LONG = 600_000;
const data = loadFranchise();
const script = (JSON.parse(readFileSync(join(REPO, "package.json"), "utf8")) as { scripts: Record<string, string> }).scripts["sim:season"];

/** The package.json script as `pnpm sim:season -- --seed <n>` runs it, in a fresh process. */
const cli = (seed: number) => run("sh", ["-c", `${script} -- --seed ${seed}`], { cwd: REPO, maxBuffer: 16 * 1024 * 1024, timeout: LONG });

let text = "";
let lines: string[] = [];
let final: FranchiseState;
let st: Standings;
let br: Bracket;
let cliSeed1: Promise<{ stdout: string }>;
let cliSeed2: Promise<{ stdout: string }>;

beforeAll(() => {
  // Start both fresh processes first, so they run while this one plays seed 1.
  cliSeed1 = cli(1);
  cliSeed2 = cli(2);
  cliSeed1.catch(() => undefined);
  cliSeed2.catch(() => undefined);
  const played = playSeason(data, 1);
  final = played.final;
  text = renderSeason(played, data);
  lines = text.split("\n");
  const s = standings(final, data);
  const b = bracket(final, data);
  if (!s.ok || !b.ok) throw new Error("standings or bracket refused the final state");
  st = s.value;
  br = b.value;
}, LONG);

const teamLabel = (id: string): string => {
  const t = final.teams.find((x) => x.id === id);
  if (t === undefined) throw new Error(`no team ${id}`);
  return `${t.place} ${t.nickname}`;
};

/** The lines of a section: from its heading to the next blank line. */
function section(startsWith: string): string[] {
  const i = lines.findIndex((l) => l.startsWith(startsWith));
  expect(i, `section ${startsWith}`).toBeGreaterThan(0);
  const end = lines.indexOf("", i);
  return lines.slice(i + 1, end < 0 ? lines.length : end);
}

describe("I1: what the season prints, in order", () => {
  it("prints the seed first, then the first round, team summaries, standings, seeds, bracket and champion in that order", () => {
    expect(lines[0]).toBe("seed 1");
    const at = ["Draft, round 1", "Teams after the draft", "Final standings", "Playoff seeds", "Playoffs", "Champion: "].map((h) => lines.findIndex((l) => l.startsWith(h)));
    for (const i of at) expect(i).toBeGreaterThan(0);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(lines.filter((l) => l.startsWith("Champion: "))).toHaveLength(1);
  });

  it("the draft's first round is picks 1 to 32 in order, every team once", () => {
    const picks = section("Draft, round 1");
    expect(picks).toHaveLength(32);
    const nums = picks.map((l) => Number(/^\s*(\d+)\s/.exec(l)?.[1]));
    expect(nums).toEqual(Array.from({ length: 32 }, (_, i) => i + 1));
    const ids = picks.map((l) => /^\s*\d+\s+(T\d\d)\s/.exec(l)?.[1]);
    expect(new Set(ids).size).toBe(32);
    expect([...ids].sort()).toEqual(final.teams.map((t) => t.id).sort());
  });

  it("each team's summary appears once", () => {
    const rows = section("Teams after the draft").filter((l) => /^\s+T\d\d /.test(l));
    expect(rows).toHaveLength(32);
    expect(new Set(rows.map((l) => /T\d\d/.exec(l)?.[0])).size).toBe(32);
  });

  it("standings by division: each conference's four divisions, four teams each in places 1 to 4, matching the franchise's standings", () => {
    const body = section("Final standings");
    for (const c of data.league.conferences) expect(body.filter((l) => l.trim() === c.name)).toHaveLength(1);
    const divHeads = body.filter((l) => data.league.divisions.includes(l.trim()));
    expect(divHeads).toHaveLength(data.league.conferences.length * data.league.divisions.length);
    const teamRows = body.filter((l) => /^\s+[1-4]\s{2}/.test(l));
    expect(teamRows).toHaveLength(32);
    // The text's order is the standings' order, division by division.
    const want = st.divisions.flatMap((d) => d.order.map((p) => `${p.place}  ${teamLabel(p.teamId)}`));
    expect(want).toHaveLength(32);
    teamRows.forEach((l, i) => expect(l.trim().startsWith(want[i] ?? "?"), `${l} vs ${want[i]}`).toBe(true));
  });

  it("each record is 17 games and its percentage counts a tie as half a win", () => {
    for (const l of section("Final standings").filter((x) => /^\s+[1-4]\s{2}/.test(x))) {
      const m = /\s(\d+)-(\d+)-(\d+)\s+(1\.000|\.\d{3})\s/.exec(l);
      expect(m, l).not.toBeNull();
      const [w, lo, t] = [Number(m?.[1]), Number(m?.[2]), Number(m?.[3])];
      expect(w + lo + t).toBe(17);
      expect(Number(m?.[4])).toBeCloseTo((w + t / 2) / 17, 3);
    }
  });

  it("seeds: 7 a conference, 1 to 4 division winners and 5 to 7 wild cards, as the bracket gives them", () => {
    const body = section("Playoff seeds");
    const seeded = body.filter((l) => /^\s+[1-7]\s{2}/.test(l));
    expect(seeded).toHaveLength(14);
    const want = br.seeds.flatMap((c) => c.seeds.map((s) => ({ seed: s.seed, label: teamLabel(s.teamId) })));
    expect(want).toHaveLength(14);
    seeded.forEach((l, i) => {
      const w = want[i] ?? { seed: 0, label: "?" };
      expect(l.trim().startsWith(`${w.seed}  ${w.label}`), l).toBe(true);
      expect(l).toContain(w.seed <= 4 ? "division winner" : "wild card");
    });
  });

  it("the bracket shows 13 games with scores, none tied or unplayed, and the two byes", () => {
    const body = section("Playoffs");
    expect(body.filter((l) => l.includes("not played"))).toEqual([]);
    expect(body.filter((l) => l.includes("has a bye"))).toHaveLength(2);
    const games = body.map((l) => /\((\d)\) (.+?) (\d+) at \((\d)\) (.+?) (\d+)( \(OT\))?$/.exec(l)).filter((m) => m !== null);
    expect(games).toHaveLength(13);
    for (const g of games) expect(g?.[3]).not.toBe(g?.[6]);
    expect(body.some((l) => l.includes(data.league.titleGame))).toBe(true);
  });

  it("the champion line names the title game's winner, the last game in the bracket", () => {
    expect(br.champion).not.toBeNull();
    const champ = lines.find((l) => l.startsWith("Champion: ")) ?? "";
    expect(champ.startsWith(`Champion: ${teamLabel(br.champion as string)} (`)).toBe(true);
    const games = section("Playoffs").map((l) => /\((\d)\) (.+?) (\d+) at \((\d)\) (.+?) (\d+)( \(OT\))?$/.exec(l)).filter((m) => m !== null);
    const last = games[games.length - 1] as RegExpExecArray;
    const winner = Number(last[3]) > Number(last[6]) ? last[2] : last[5];
    expect(winner).toBe(teamLabel(br.champion as string));
  });
});

describe("I1: the command itself, in fresh processes", () => {
  it("`pnpm sim:season -- --seed 1` in a new process prints the same bytes as this one", async () => {
    const { stdout } = await cliSeed1;
    expect(stdout).toBe(text);
  }, LONG);

  it("a different seed prints its own seed and a different season", async () => {
    const { stdout } = await cliSeed2;
    expect(stdout.split("\n")[0]).toBe("seed 2");
    const body = (s: string): string => s.split("\n").slice(1).join("\n");
    expect(body(stdout)).not.toBe(body(text));
    // Not only the header: the draft's first round differs.
    const round = (s: string): string => { const l = s.split("\n"); const i = l.findIndex((x) => x.startsWith("Draft, round 1")); return l.slice(i, i + 33).join("\n"); };
    expect(round(stdout)).not.toBe(round(text));
  }, LONG);
});
