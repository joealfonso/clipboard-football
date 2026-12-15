// Live play spike viewer (dev only; docs/specs/spike-live-play-sim.md, Display). A separate Vite
// page, packages/app/dev/live-play.html, never linked from the game and outside the production
// build's input. It asks its worker for a play, turns the record into a Timeline (live-adapter.ts)
// and draws it on the existing field with the existing scrub bar, the seed and the why line. It
// imports the sim only as types: every fact it shows comes from the record.

import "../src/styles.css";
import { drawField, drawFrame, type View } from "../src/ui/field";
import { followCamera } from "../src/ui/layout";
import { ScrubBar } from "../src/ui/scrubbar";
import type { Timeline } from "../src/ui/timeline";
import { recordToTimeline } from "./live-adapter";
import type { LiveReady, LiveReply, LiveRequest } from "./live-protocol";
import { DEFAULT_REQUEST, frameOptsOf, resultLine, sameCallNewSeed, sceneOf } from "./live-viewer";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("live-field");
const seedIn = $<HTMLInputElement>("live-seed");
const formationIn = $<HTMLSelectElement>("live-formation");
const presetIn = $<HTMLSelectElement>("live-preset");
const yardIn = $<HTMLInputElement>("live-yardline");
const downIn = $<HTMLSelectElement>("live-down");
const distIn = $<HTMLInputElement>("live-distance");
const whyOut = $("live-why");
const resultOut = $("live-result");
const bar = new ScrubBar();
// The viewer always draws each player's path (it is for judging how players move), so the bar's
// Paths toggle would be a dead control here (docs/specs/m2-hide-paths-replay-toggle.md). Inline
// display, because .scrub-paths's own display would beat the hidden attribute.
bar.paths.style.display = "none";
$("live-scrub").append(bar.el);

/** Field column: 53.3 yards plus a yard each side; the view shows about 50 yards top to bottom. */
const COLUMN_YARDS = 55.3;
const VISIBLE_YARDS = 50;

let reply: (LiveReply & { ok: true }) | null = null;
let tl: Timeline | null = null;
let t = 0;
let playing = false;
let last = 0;
let raf = 0;

function setForm(req: LiveRequest): void {
  seedIn.value = String(req.seed);
  formationIn.value = req.formation;
  presetIn.value = req.preset;
  yardIn.value = String(req.yardLine100);
  downIn.value = String(req.down);
  distIn.value = String(req.distance);
}

function readForm(): LiveRequest {
  const int = (s: string, d: number): number => (Number.isInteger(Number(s)) && s !== "" ? Number(s) : d);
  return { seed: Math.max(0, int(seedIn.value, DEFAULT_REQUEST.seed)), formation: formationIn.value as LiveRequest["formation"], preset: presetIn.value, yardLine100: Math.min(99, Math.max(1, int(yardIn.value, 65))), down: int(downIn.value, 1), distance: Math.max(1, int(distIn.value, 10)) };
}

function draw(): void {
  const g = canvas.getContext("2d");
  if (g === null) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  if (tl === null || reply === null) return;
  const s = Math.min(w / COLUMN_YARDS, h / VISIBLE_YARDS);
  const columnWidth = COLUMN_YARDS * s;
  const cameraY = followCamera(tl, t, h / s, 0.7, 5);
  const v: View = { s, ox: (w - columnWidth) / 2, width: w, columnWidth, height: h, cameraY, markPx: Math.max(14, 1.4 * s) };
  const scene = sceneOf(reply.record, tl.los, tl.firstDown);
  drawField(g, v, scene, 1);
  drawFrame(g, v, tl, t, { ...frameOptsOf(reply.record), paths: true, ...(playing ? { live: { speed: 1 } } : {}) });
  bar.update({ mode: "scrubbed", t, replaying: playing, reduced: false });
}

function frame(now: number): void {
  if (!playing || tl === null) return;
  t = Math.min(tl.total, t + (now - last));
  last = now;
  if (t >= tl.total) playing = false;
  draw();
  if (playing) raf = requestAnimationFrame(frame);
}

function play(from: number): void {
  if (tl === null) return;
  cancelAnimationFrame(raf);
  t = from >= tl.total ? 0 : from;
  playing = true;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}

const worker = new Worker(new URL("./live-worker.ts", import.meta.url), { type: "module" });
worker.onmessage = (e: MessageEvent<LiveReady | LiveReply>) => {
  const m = e.data;
  if ("ready" in m) {
    if (!m.ready) {
      resultOut.textContent = `Data error: ${m.message}`;
      return;
    }
    formationIn.replaceChildren(...m.formations.map((f) => new Option(f, f)));
    presetIn.replaceChildren(...m.presets.map((p) => new Option(p, p)));
    setForm(DEFAULT_REQUEST);
    worker.postMessage(readForm());
    return;
  }
  resultOut.textContent = resultLine(m);
  if (!m.ok) {
    whyOut.textContent = "";
    return;
  }
  reply = m;
  tl = recordToTimeline(m.record);
  bar.setRecord(tl);
  whyOut.textContent = m.why;
  play(0);
};

$("live-run").addEventListener("click", () => worker.postMessage(readForm()));
$("live-new-seed").addEventListener("click", () => {
  const next = sameCallNewSeed(readForm());
  setForm(next);
  worker.postMessage(next);
});
bar.button.addEventListener("click", () => {
  if (playing) playing = false;
  else play(t);
  draw();
});
bar.track.addEventListener("pointerdown", (e) => {
  playing = false;
  bar.track.setPointerCapture(e.pointerId);
  t = bar.tAt(e.clientX) ?? t;
  draw();
});
bar.track.addEventListener("pointermove", (e) => {
  if (e.buttons === 0) return;
  t = bar.tAt(e.clientX) ?? t;
  draw();
});
window.addEventListener("resize", draw);
