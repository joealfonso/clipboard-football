// The live deep pass prototype's page (packages/app/dev/pass-*): its fixed list, the record as the
// field draws it, the camera, and the results text. The host is the worker's, run here on the files.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PASS_HOST_FILES, preparePassHost, type PassHostFiles } from "../dev/live-host";
import { airHeight, passCamera, passTimeline } from "../dev/pass-adapter";
import { marksOn, outcome, parsePassAnswers, PASS_AT_KEY, PASS_KEY, PASS_LIST, passResults, type Played } from "../dev/pass-watch";
import { WATCH_AT_KEY, WATCH_KEY } from "../dev/live-watch";
import { at } from "../src/ui/timeline";
import { REPO } from "./live-support";

const host = preparePassHost(Object.fromEntries(Object.entries(PASS_HOST_FILES).map(([k, p]) => [k, JSON.parse(readFileSync(join(REPO, p), "utf8"))])) as unknown as PassHostFiles);
const replies = PASS_LIST.map((r) => {
  const m = host.handle(r);
  if (!m.ok) throw new Error(m.message);
  return m as Played;
});
const VISIBLE = 52;

describe("the deep pass watch page", () => {
  it("lists ten consecutive seeds against at least eight defenses", () => {
    expect(PASS_LIST.map((r) => r.seed)).toEqual(Array.from({ length: 10 }, (_, i) => 7000000 + i));
    expect(new Set(PASS_LIST.map((r) => r.preset)).size).toBeGreaterThanOrEqual(8);
  });

  it("keeps its answers apart from the inside run's", () => {
    expect([WATCH_KEY, WATCH_AT_KEY]).not.toContain(PASS_KEY);
    expect([WATCH_KEY, WATCH_AT_KEY]).not.toContain(PASS_AT_KEY);
  });

  it("draws the record: every key finite, the ball off the ground only while nobody holds it", () => {
    for (const m of replies) {
      const tl = passTimeline(m.record);
      expect(tl.marks).toHaveLength(22);
      for (const k of [...tl.ball, ...tl.marks.flatMap((x) => x.keys)]) expect(Number.isFinite(k.x) && Number.isFinite(k.y)).toBe(true);
      m.record.ticks.forEach((t, k) => expect(airHeight(tl, tl.snapAt + k * m.record.tickMs)).toBe(t.ball.carrierId === null ? t.ball.z : null));
    }
  });

  it("keeps the ball in view from the snap to the end and the quarterback in view until the throw", () => {
    for (const m of replies) {
      const tl = passTimeline(m.record);
      const qb = tl.marks.find((x) => x.position === "QB");
      let before = passCamera(tl, 0, VISIBLE);
      for (let t = 0; t <= tl.total; t += 25) {
        const cam = passCamera(tl, t, VISIBLE);
        const inView = (y: number, room: number): boolean => y <= cam - room && y >= cam - VISIBLE + room;
        expect(inView(at(tl.ball, t).y, 2), `seed ${m.request.seed} at ${t}`).toBe(true);
        if (t <= (tl.throw?.t ?? tl.liveEnd)) expect(inView(at(qb?.keys ?? [], t).y, 2)).toBe(true);
        // No cut: at most 1.6 yards in 25 ms.
        expect(Math.abs(cam - before)).toBeLessThan(1.6 + 1e-9);
        before = cam;
      }
    }
  });

  it("counts marks only on the play as it is now, and writes every play into the results", () => {
    const m = replies[0] as Played;
    const marks = { length: "right", toldWhy: true, lookedWrong: false, saw: outcome(m) } as const;
    const answers = parsePassAnswers(JSON.stringify({ answers: { 7000000: marks, 1: marks, 7000001: "x" } }));
    expect(Object.keys(answers)).toEqual(["7000000"]);
    expect(marksOn({ ...marks, saw: "something else" }, m)).toEqual({});
    const text = passResults(replies, answers);
    expect(text).toContain("Answered in full: 1 of 10");
    for (const r of replies) expect(text).toContain(r.why);
    expect(text).not.toMatch(/[\u2010-\u2015]|undefined/);
  });

  it("has no dash but the hyphen in the page's copy", () => {
    expect(readFileSync(join(REPO, "packages/app/dev/pass-play.html"), "utf8")).not.toMatch(/[\u2010-\u2015]/);
    expect(parsePassAnswers("not json")).toEqual({});
  });
});
