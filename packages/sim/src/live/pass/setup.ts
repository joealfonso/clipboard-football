// The deep pass at the snap: the inside run's world with this play's data in place of the run's, a
// concept drawn from the formation's, and everyone's job.

import type { Rng } from "../../rng";
import type { LiveData, LiveInput, LivePoint, PlayerId } from "../types";
import { createWorld, LiveError, type World } from "../world";
import type { LivePassData, PassConcept, PassFormation, PassJob, PassJobData, PassRead } from "./types";

/** A handoff tick no play reaches: the run's handoff never happens here. */
const NEVER = 1e9;

/** The inside run's data with the pass values laid over it. */
export function passLiveData(live: LiveData, d: LivePassData): LiveData {
  const ir = live.insideRun;
  const byFormation = Object.fromEntries(Object.entries(ir.handoff.byFormation).map(([f, h]) => [f, { ...h, tick: NEVER }])) as typeof ir.handoff.byFormation;
  return { ...live, insideRun: { ...ir, ratings: { ...ir.ratings, topSpeed: { ...ir.ratings.topSpeed, byPosition: { ...ir.ratings.topSpeed.byPosition, ...d.topSpeed } } }, handoff: { ...ir.handoff, byFormation }, block: { ...ir.block, ...d.block }, tackle: { ...ir.tackle, ...d.tackle } } };
}

export interface PassSetup {
  readonly w: World;
  readonly concept: PassConcept;
  readonly jobs: readonly PassJob[];
}

export function setUpPass(input: LiveInput, rng: Rng, live: LiveData, d: LivePassData): PassSetup {
  if (!(d.formations as readonly string[]).includes(input.formation)) throw new LiveError("badInput", `the deep pass is not built for formation ${input.formation}`);
  const formation = input.formation as PassFormation;
  const jobData = d.jobs[input.preset];
  if (jobData === undefined) throw new LiveError("badInput", `the deep pass is not built for defense ${input.preset}`);
  const options = d.concepts.filter((c) => c.formation === formation);
  const concept = options[Math.min(options.length - 1, Math.floor(rng.nextFloat() * options.length))];
  if (concept === undefined) throw new LiveError("badData", `deep-pass.json has no concept for ${formation}`);
  // No lane to cross, so the run's lane events never fire.
  const w: World = { ...createWorld(input, rng, live), crossed: true };
  const mirrored = (w.slot.findIndex((s) => s === "WR1") >= 0 && (w.x[w.slot.indexOf("WR1")] as number) > 0 ? -1 : 1);
  return { w, concept, jobs: assignJobs(w, concept, jobData, d, mirrored) };
}

function assignJobs(w: World, concept: PassConcept, jobData: Readonly<Record<string, PassJobData>>, d: LivePassData, m: number): PassJob[] {
  const at = (slot: string): number => w.slot.indexOf(slot);
  const xLimit = w.sidelineX - d.routes.boundaryYards;
  const yLimit = w.endLineY - d.routes.boundaryYards;
  const routeOf = (i: number, shape: string): readonly LivePoint[] => {
    const points = d.routes.shapes[shape];
    if (points === undefined) throw new LiveError("badData", `deep-pass.json has no route ${shape}`);
    const x0 = w.x[i] as number;
    const y0 = w.y[i] as number;
    const inside = x0 > 0 ? -1 : x0 < 0 ? 1 : m;
    const spots = points.map((p) => ({ x: Math.max(-xLimit, Math.min(xLimit, x0 + inside * p.x)), y: Math.min(yLimit, y0 + p.y) }));
    return Object.freeze([{ x: x0, y: y0 }, ...spots].map((p) => Object.freeze(p)));
  };
  // Against five or more rushers the back stays in to block, unless he is the quarterback's outlet.
  const blitz = w.slot.filter((s, i) => w.side[i] === "X" && (jobData[s]?.rush === true || (jobData[s] === undefined && w.position[i] === "DL"))).length > 4;
  const routes = Object.fromEntries(Object.entries(concept.routes).filter(([slot]) => !(blitz && slot === "RB1" && concept.outlet !== "RB1")));
  const jobs = new Array<PassJob | undefined>(w.n).fill(undefined);
  // Defense.
  const rushers: number[] = [];
  for (let j = 0; j < w.n; j++) {
    if (w.side[j] !== "X") continue;
    const job = jobData[w.slot[j] as string];
    if (job?.rush === true || (job === undefined && w.position[j] === "DL")) {
      jobs[j] = { kind: "rush" };
      rushers.push(j);
    } else if (job === undefined) throw new LiveError("badData", `deep-pass.json gives ${w.slot[j]} no job in ${w.input.preset}`);
    else if (job.deep !== undefined) jobs[j] = { kind: "deep", x: m * job.deep[0], width: job.deep[1] };
    else if (job.zone !== undefined) jobs[j] = { kind: "zone", x: m * job.zone[0], y: job.zone[1], width: job.zone[2] };
    else {
      const t = job.man === undefined ? -1 : at(job.man);
      // Nobody in that slot, or he stays in to block: an underneath zone where the defender stands.
      if (t < 0 || routes[w.slot[t] as string] === undefined) jobs[j] = { kind: "zone", x: w.x[j] as number, y: (w.y[j] as number) + d.coverage.zoneDropYards, width: 10 };
      else jobs[j] = { kind: "man", target: w.ids[t] as PlayerId };
    }
  }
  // Protection: the tackles and guards take the rusher outside or over them, widest first, then
  // whoever is left takes the nearest rusher nobody has.
  const blockers: number[] = [];
  const reads = new Map<string, PassRead>();
  for (let i = 0; i < w.n; i++) {
    if (w.side[i] !== "O" || i === w.qb) continue;
    const slot = w.slot[i] as string;
    const shape = routes[slot];
    if (shape === undefined) blockers.push(i);
    else {
      const points = routeOf(i, shape);
      jobs[i] = { kind: "route", points };
      reads.set(slot, { id: w.ids[i] as PlayerId, points });
    }
  }
  const left = new Set(rushers);
  const free = new Set(blockers);
  const wide = [...rushers].sort((a, b) => Math.abs(w.x[b] as number) - Math.abs(w.x[a] as number) || a - b);
  for (const j of wide) {
    if (w.position[j] !== "DL") continue;
    let best = -1;
    let bd = Infinity;
    for (const i of free) {
      if (w.position[i] !== "OL") continue;
      const gap = Math.abs((w.x[i] as number) - (w.x[j] as number));
      if (gap < bd) {
        bd = gap;
        best = i;
      }
    }
    if (best < 0) continue;
    jobs[best] = { kind: "protect", target: w.ids[j] as PlayerId };
    free.delete(best);
    left.delete(j);
  }
  for (const i of [...free]) {
    let best = -1;
    let bd = Infinity;
    for (const j of left) {
      const dx = (w.x[i] as number) - (w.x[j] as number);
      const dy = (w.y[i] as number) - (w.y[j] as number);
      if (dx * dx + dy * dy < bd) {
        bd = dx * dx + dy * dy;
        best = j;
      }
    }
    jobs[i] = { kind: "protect", target: best < 0 ? null : (w.ids[best] as PlayerId) };
    if (best >= 0) left.delete(best);
  }
  const readOf = (slot: string): PassRead => {
    const r = reads.get(slot);
    if (r === undefined) throw new LiveError("badData", `concept ${concept.id} reads ${slot}, who runs no route`);
    return r;
  };
  jobs[w.qb] = { kind: "passer", dropY: d.qb.dropY[w.input.formation as PassFormation], reads: concept.reads.map(readOf), outlet: readOf(concept.outlet) };
  return jobs.map((j, i) => {
    if (j === undefined) throw new LiveError("badData", `${w.slot[i]} has no job on the deep pass`);
    return Object.freeze(j);
  });
}
