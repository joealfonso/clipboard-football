// Live deep pass prototype viewer (dev only): the Web Worker. Fetches the data, then answers each
// request with one play's record.

import insideRunUrl from "../../../data/live/inside-run.json?url";
import alignmentsUrl from "../../../data/live/alignments.json?url";
import frontsUrl from "../../../data/live/fronts.json?url";
import whyUrl from "../../../data/live/why.json?url";
import deepPassUrl from "../../../data/live/deep-pass.json?url";
import personnelUrl from "../../../data/engine/personnel.json?url";
import ratingsUrl from "../../../data/players/ratings.json?url";
import distributionsUrl from "../../../data/players/distributions.json?url";
import namesUrl from "../../../data/players/names.json?url";
import rulesUrl from "../../../data/rules/nfl-2026.json?url";
import { preparePassHost, type PassHost, type PassHostFiles } from "./live-host";
import type { PassReady, PassReply, PassRequest } from "./pass-protocol";

const scope = self as unknown as { postMessage(m: PassReady | PassReply): void; onmessage: ((e: MessageEvent<PassRequest>) => void) | null };
const URLS: Readonly<Record<keyof PassHostFiles, string>> = { insideRun: insideRunUrl, alignments: alignmentsUrl, fronts: frontsUrl, why: whyUrl, deepPass: deepPassUrl, personnel: personnelUrl, ratings: ratingsUrl, distributions: distributionsUrl, names: namesUrl, rules: rulesUrl };

let host: PassHost | null = null;
const queue: PassRequest[] = [];
scope.onmessage = (e) => {
  if (host === null) queue.push(e.data);
  else scope.postMessage(host.handle(e.data));
};

async function init(): Promise<void> {
  try {
    const entries = await Promise.all(Object.entries(URLS).map(async ([k, url]) => [k, await (await fetch(url)).json()] as const));
    host = preparePassHost(Object.fromEntries(entries) as unknown as PassHostFiles);
    scope.postMessage(host.ready);
    for (const r of queue.splice(0)) scope.postMessage(host.handle(r));
  } catch (e) {
    scope.postMessage({ ready: false, message: (e as Error).message });
  }
}
void init();
