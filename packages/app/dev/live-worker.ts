// Live play spike viewer (dev only): the Web Worker. Fetches the data files, prepares the host, then
// answers each request with one play's record. Runs the sim off the page's thread, as the game does.

import insideRunUrl from "../../../data/live/inside-run.json?url";
import alignmentsUrl from "../../../data/live/alignments.json?url";
import frontsUrl from "../../../data/live/fronts.json?url";
import whyUrl from "../../../data/live/why.json?url";
import personnelUrl from "../../../data/engine/personnel.json?url";
import ratingsUrl from "../../../data/players/ratings.json?url";
import distributionsUrl from "../../../data/players/distributions.json?url";
import namesUrl from "../../../data/players/names.json?url";
import rulesUrl from "../../../data/rules/nfl-2026.json?url";
import { prepareLiveHost, type LiveHost, type LiveHostFiles } from "./live-host";
import type { LiveReady, LiveReply, LiveRequest } from "./live-protocol";

const scope = self as unknown as { postMessage(m: LiveReady | LiveReply): void; onmessage: ((e: MessageEvent<LiveRequest>) => void) | null };
const URLS: Readonly<Record<keyof LiveHostFiles, string>> = { insideRun: insideRunUrl, alignments: alignmentsUrl, fronts: frontsUrl, why: whyUrl, personnel: personnelUrl, ratings: ratingsUrl, distributions: distributionsUrl, names: namesUrl, rules: rulesUrl };

let host: LiveHost | null = null;
const queue: LiveRequest[] = [];
scope.onmessage = (e) => {
  if (host === null) queue.push(e.data);
  else scope.postMessage(host.handle(e.data));
};

async function init(): Promise<void> {
  try {
    const entries = await Promise.all(Object.entries(URLS).map(async ([k, url]) => [k, await (await fetch(url)).json()] as const));
    host = prepareLiveHost(Object.fromEntries(entries) as unknown as LiveHostFiles);
    scope.postMessage(host.ready);
    for (const r of queue.splice(0)) scope.postMessage(host.handle(r));
  } catch (e) {
    scope.postMessage({ ready: false, message: (e as Error).message });
  }
}
void init();
