// The order of the drills on his screen (docs/specs/m5-your-guy-design.md, 3): the star rating
// closest to 90 and not there yet first, so pressing 1 every week takes him toward star plays.

import { expect, it } from "vitest";
import { createFranchise, runDraft, setAutoDraft, setProject, simFranchiseWeek, trainingView, trainProject } from "../../src/franchise";
import { loadFranchise } from "../../../../scripts/franchise/data";
import { must } from "./support";

const data = loadFranchise();

it("row 1 is the star rating closest to 90 for every man he can pick, and stays there as he trains", () => {
  const made = must(createFranchise(data, { seed: 7708, userTeam: "T00", standouts: true, training: true }));
  const start = must(runDraft(must(setAutoDraft(made, true)), data)).state;
  let moved = 0;
  for (const c of trainingView(start, data).candidates.filter((x) => x.star !== null)) {
    const p = trainingView(must(setProject(start, data, c.playerId)), data).project;
    const choices = p?.choices ?? [];
    const stars = choices.filter((x) => x.star);
    const [under, there] = [stars.filter((x) => x.from < 90), stars.filter((x) => x.from >= 90)];
    expect(stars, c.name).toEqual([...under, ...there]);
    // The row he opens on without a choice made is row 1.
    if (under.length > 0) expect(choices[0]?.rating, c.name).toBe(p?.ifNotChosen);
    for (const part of [under, there]) expect(part.map((x) => x.from)).toEqual(part.map((x) => x.from).sort((a, b) => b - a));
    // Star ratings, then the rest in the file's order.
    expect(choices.slice(0, stars.length).every((x) => x.star)).toBe(true);
    const file = data.training.choices[c.position] ?? [];
    expect(choices.map((x) => x.rating).slice(stars.length)).toEqual(file.filter((r) => !stars.some((x) => x.rating === r)));
    if (choices[0]?.rating !== file[0]) moved++;
  }
  expect(moved).toBeGreaterThan(0);

  // A star rating already at 90 gives way to the one that is not.
  const back = start.players.find((p) => p.position === "RB" && start.rosters["T00"]?.includes(p.id)) as (typeof start.players)[number];
  const fast = { ...start, players: start.players.map((p) => (p.id === back.id ? { ...p, ratings: { ...p.ratings, speed: 92 }, skills: { ...p.skills, elusiveness: 70 } } : p)) };
  expect(trainingView(must(setProject(fast, data, back.id)), data).project?.choices.map((x) => x.rating)).toEqual(["elusiveness", "speed", "ballSecurity"]);

  const runner = trainingView(start, data).candidates.find((c) => c.star !== null && c.star.value <= 88 && c.star.rating !== (data.training.choices[c.position] ?? [])[0]) as { playerId: string };
  let s = must(setProject(start, data, runner.playerId));
  const rating = trainingView(s, data).project?.choices[0]?.rating as string;
  for (let week = 0; week < 2; week++) {
    s = must(trainProject(s, data, rating));
    expect(trainingView(s, data).project?.choices[0]).toMatchObject({ rating, chosen: true });
    s = must(simFranchiseWeek(s, data, { includeUser: true })).state;
  }
}, 60_000);
