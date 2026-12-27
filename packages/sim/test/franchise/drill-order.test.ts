// The order of the drills on his screen (docs/specs/m5-your-guy-design.md, 3): his highest star
// rating first, so pressing 1 every week takes him toward star plays.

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
    expect(choices[0]?.rating, c.name).toBe(p?.star.rating);
    expect(stars.map((x) => x.from)).toEqual(stars.map((x) => x.from).sort((a, b) => b - a));
    // Star ratings, then the rest in the file's order.
    expect(choices.slice(0, stars.length).every((x) => x.star)).toBe(true);
    const file = data.training.choices[c.position] ?? [];
    expect(choices.map((x) => x.rating).slice(stars.length)).toEqual(file.filter((r) => !stars.some((x) => x.rating === r)));
    if (choices[0]?.rating !== file[0]) moved++;
  }
  expect(moved).toBeGreaterThan(0);

  const runner = trainingView(start, data).candidates.find((c) => c.star !== null && c.star.rating !== (data.training.choices[c.position] ?? [])[0]) as { playerId: string };
  let s = must(setProject(start, data, runner.playerId));
  const rating = trainingView(s, data).project?.choices[0]?.rating as string;
  for (let week = 0; week < 2; week++) {
    s = must(trainProject(s, data, rating));
    expect(trainingView(s, data).project?.choices[0]).toMatchObject({ rating, chosen: true });
    s = must(simFranchiseWeek(s, data, { includeUser: true })).state;
  }
});
