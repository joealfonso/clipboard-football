// SA1 (docs/specs/m6a-screens-build.md): a franchise without roster moves shows and asks exactly what
// it did before the roster move screens were built (office-off.before.json, from the unchanged code).

import { readFileSync } from "node:fs";
import { beforeAll, expect, it, vi } from "vitest";
import { NEW_FRANCHISE_OFFICE } from "../src/ui/officeSettings";
import { installFakeDom } from "./fake-dom";
import { drafted, prepare } from "./m5-roster-spec-support";
import { recordOff, type Step } from "./office-off.record";

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });
beforeAll(() => installFakeDom(1280, 720));

it("SA1: with the switch off every page, model, status line and request is as it was", async () => {
  const before = (JSON.parse(readFileSync(new URL("office-off.before.json", import.meta.url), "utf8")) as { steps: Step[] }).steps;
  const prep = prepare();
  const pages = new Map<string, string>();
  const now = await recordOff(prep, drafted(prep, 31), (step, page) => void pages.set(step, page));
  expect(now.map((s) => s.step)).toEqual(before.map((s) => s.step));
  now.forEach((s, i) => expect(JSON.parse(JSON.stringify(s)), s.step).toEqual(before[i]));
  // All eight states of the hub are in it.
  expect(now.filter((s) => /^hub, (loading|game|inProgress|ownFinal|bye|firstRoundBye|out|complete)$/.test(s.step))).toHaveLength(8);
  for (const [step, page] of pages) expect(page, step).not.toMatch(/front office|free agents|who goes|cut him|data-key="C"[^>]*aria-label="Cut|You cut/i);
  const ops = now.flatMap((s) => s.sent as { op: string; cuts?: unknown }[]);
  for (const q of ops) expect(["freeAgents", "evaluateMove", "makeMove"]).not.toContain(q.op);
  expect(JSON.stringify(ops)).not.toMatch(/"cuts"|"office"/);
});

it("new franchises are still made without the switch", () => {
  expect(NEW_FRANCHISE_OFFICE).toBeNull();
});
