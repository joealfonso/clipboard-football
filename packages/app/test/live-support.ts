// Test support for the live play spike's dev viewer: the worker's host, prepared from the data files
// on disk exactly as the worker prepares it from fetched ones.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LIVE_HOST_FILES, prepareLiveHost, type LiveHost, type LiveHostFiles } from "../dev/live-host";

export const REPO = join(import.meta.dirname, "../../..");

let cached: LiveHost | undefined;
export function liveHost(): LiveHost {
  cached ??= prepareLiveHost(Object.fromEntries(Object.entries(LIVE_HOST_FILES).map(([k, p]) => [k, JSON.parse(readFileSync(join(REPO, p), "utf8"))])) as unknown as LiveHostFiles);
  return cached;
}
