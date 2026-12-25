// Live play spike viewer (dev only; docs/specs/spike-live-play-sim.md, Display). A separate Vite
// page, packages/app/dev/live-play.html, never linked from the game and outside the production
// build's input. It asks its worker for a play, turns the record into a Timeline (live-adapter.ts)
// and draws it on the existing field with the existing scrub bar, the seed and the why line. It
// imports the sim only as types: every fact it shows comes from the record.
//
// Two modes: Watch list, 20 fixed plays to step through and mark (live-watch.ts), and Any play, one
// play of a chosen seed, situation and call.

import "../src/styles.css";
import { withScene } from "../src/ui/animator";
import { drawField, drawFrame, TAG, type View } from "../src/ui/field";
import { followCamera } from "../src/ui/layout";
import { SCRUB, stepT } from "../src/ui/scrub";
import { ScrubBar } from "../src/ui/scrubbar";
import type { Timeline } from "../src/ui/timeline";
import { FONT_UI } from "../src/ui/tokens";
import { recordToTimeline } from "./live-adapter";
import { labelsAt, placeLabels, type PlacedLabel } from "./live-labels";
import type { LiveReady, LiveReply, LiveRequest } from "./live-protocol";
import { COLORS_TEXT, DEFAULT_REQUEST, frameOptsOf, resultLine, sameCallNewSeed, sceneOf } from "./live-viewer";
import { callText, changedText, isAnswered, mark, outcomeText, parseAnswers, parseAt, resultsText, seedText, situationText, splitAnswer, WATCH_AT_KEY, WATCH_KEY, WATCH_LIST, type Answers, type Change, type Marks, type WatchRequest } from "./live-watch";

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
$("live-colors").textContent = COLORS_TEXT;

/** Field column: 53.3 yards plus a yard each side; the view shows about 50 yards top to bottom. */
const COLUMN_YARDS = 55.3;
const VISIBLE_YARDS = 50;

let reply: (LiveReply & { ok: true }) | null = null;
let tl: Timeline | null = null;
/** The play's words placed at one field scale, and a timeline for each set of them that shows together. */
let words: { readonly of: Timeline; readonly s: number; readonly placed: readonly PlacedLabel[]; readonly byShown: Map<string, Timeline> } | null = null;
let t = 0;
let playing = false;
let last = 0;
let raf = 0;
/** How far he has watched this play without a gap, from the snap: a scrub past here doesn't move it. */
let watchedTo = 0;
/** Playing stopped because the page was hidden. */
let left = false;
/** The most one frame may move the play, ms: after a stall it goes on from where he was, never past what he saw. */
const MAX_STEP_MS = 100;
/** Which half of the page is up. */
let watching = true;
/** The worker has its data and the pickers are filled. */
let ready = false;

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

/** The field words' size, px (field.ts: 14 px at text scale 1). */
const WORD_PX = 14;

/** The timeline as drawn at t: every fact the same, only the words that have room (live-labels.ts). */
function drawnTimeline(g: CanvasRenderingContext2D, full: Timeline, v: View): Timeline {
  if (words === null || words.of !== full || words.s !== v.s) {
    g.font = `600 ${WORD_PX}px ${FONT_UI}`;
    const width = (text: string): number => g.measureText(text).width + 2 * TAG.wordPadX;
    words = { of: full, s: v.s, placed: placeLabels(full, { s: v.s, markPx: v.markPx, h: WORD_PX + TAG.wordExtraH, width }), byShown: new Map() };
  }
  const shown = labelsAt(words.placed, t);
  const key = shown.map((p) => words?.placed.indexOf(p)).join();
  const made = words.byShown.get(key) ?? { ...full, labels: shown.map((p) => p.label) };
  words.byShown.set(key, made);
  return made;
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
  drawFrame(g, v, drawnTimeline(g, tl, v), t, { ...withScene(frameOptsOf(reply.record), scene), pixelRatio: dpr, paths: true, ...(playing ? { live: { speed: 1 } } : {}) });
  bar.update({ mode: "scrubbed", t, replaying: playing, reduced: false });
}

function frame(now: number): void {
  if (!playing || tl === null) return;
  const from = t;
  t = Math.min(tl.total, t + Math.min(MAX_STEP_MS, Math.max(0, now - last)));
  last = now;
  if (from <= watchedTo) watchedTo = Math.max(watchedTo, t);
  if (t >= tl.total) playing = false;
  draw();
  if (watching && watchedTo >= tl.liveEnd) reveal();
  if (playing) raf = requestAnimationFrame(frame);
}

function play(from: number): void {
  if (tl === null) return;
  cancelAnimationFrame(raf);
  t = from >= tl.total ? 0 : from;
  playing = true;
  last = performance.now();
  raf = requestAnimationFrame(frame);
  if (left) {
    left = false;
    if (watching) renderResult();
  }
}

function togglePlay(): void {
  if (playing) playing = false;
  else play(t);
  draw();
}

function pause(): void {
  playing = false;
  cancelAnimationFrame(raf);
}

/** Puts a play on the field, stopped at the set. */
function show(m: LiveReply & { ok: true }): void {
  pause();
  reply = m;
  tl = recordToTimeline(m.record);
  t = 0;
  watchedTo = tl.snapAt;
  left = false;
  bar.setRecord(tl);
}

function clearField(): void {
  pause();
  reply = null;
  tl = null;
  draw();
}

// ---------------------------------------------------------------- the watch list

const watchTitle = $("watch-title");
const watchCall = $("watch-call");
const watchSeed = $("watch-seed");
const watchCount = $("watch-count");
const watchChanged = $("watch-changed");
const watchStatus = $("watch-status");
const noteIn = $<HTMLTextAreaElement>("watch-note");
const textOut = $<HTMLTextAreaElement>("watch-text");
const prevBtn = $("watch-prev");
const nextBtn = $("watch-next");
const answerBtns = [...document.querySelectorAll<HTMLButtonElement>("[data-q]")];

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

let at = parseAt(read(WATCH_AT_KEY));
let answers = parseAnswers(read(WATCH_KEY));
/** Marks this browser wouldn't save, by seed, so a later read of storage doesn't lose them. */
let unsaved: Answers = {};
/** Every play's reply, by its place on the list. */
const replies: (LiveReply | undefined)[] = WATCH_LIST.map(() => undefined);
/** The plays watched through to their whistle since the page loaded, and those whose why line has shown. */
const seen = new Set<number>();
const whyShown = new Set<number>();

const nowPlaying = (): WatchRequest => WATCH_LIST[at] as WatchRequest;
const marksNow = (): ReturnType<typeof splitAnswer> => splitAnswer(answers[nowPlaying().seed], replies[at]);

/** The marks as storage has them now, which another tab may have changed, plus any that wouldn't save. */
const stored = (): Answers => ({ ...parseAnswers(read(WATCH_KEY)), ...unsaved });

/** Changes one play's marks and leaves every other play's as storage has them. */
function saveMark(seed: number, c: Change, m: LiveReply & { ok: true }): void {
  const base = stored();
  const next = mark(base[seed], c, m);
  answers = { ...base, [seed]: next };
  try {
    localStorage.setItem(WATCH_KEY, JSON.stringify({ answers }));
    unsaved = {};
  } catch {
    unsaved = { ...unsaved, [seed]: next };
    watchStatus.textContent = "This browser isn't saving answers. Copy the results before you close the page.";
  }
}

/** He has watched the play to its whistle. */
function reveal(): void {
  if (seen.has(at)) return;
  seen.add(at);
  renderResult();
}

/**
 * The result and whistle time show once he has watched the play through (or has answered it), and the
 * why line only after he says whether he could tell why, so neither can answer that for him. A why
 * line he has seen stays up if he takes the answer back.
 */
function renderResult(): void {
  const m = replies[at];
  const { now } = marksNow();
  const open = m?.ok === true && (seen.has(at) || isAnswered(now));
  if (open && now.toldWhy !== undefined) whyShown.add(at);
  if (open && whyShown.has(at)) whyOut.textContent = m.why;
  else whyOut.textContent = open ? "The why line shows after you answer \"Could you tell why\"." : "";
  if (m === undefined) resultOut.textContent = "Loading.";
  else if (!m.ok) resultOut.textContent = `Error: ${m.message}`;
  else if (open) resultOut.textContent = outcomeText(m);
  else resultOut.textContent = left ? "Paused while you were away. Press Replay to watch it from the snap." : "The result shows when you've watched to the whistle.";
}

function renderAnswers(): void {
  const { now, earlier } = marksNow();
  for (const b of answerBtns) b.setAttribute("aria-pressed", String(valueOf(b) === now[b.dataset["q"] as Question]));
  if (noteIn.value !== (now.note ?? "")) noteIn.value = now.note ?? "";
  watchChanged.textContent = changedText(earlier);
  watchChanged.hidden = earlier.length === 0;
  watchCount.textContent = `${WATCH_LIST.filter((r, i) => isAnswered(splitAnswer(answers[r.seed], replies[i]).now)).length} of ${WATCH_LIST.length} answered`;
}

type Question = "length" | "toldWhy" | "lookedWrong";
function valueOf(b: HTMLButtonElement): Marks[Question] {
  const v = b.dataset["v"];
  return b.dataset["q"] === "length" ? (v as Marks["length"]) : v === "yes";
}

function change(c: Change): void {
  const m = replies[at];
  if (m?.ok !== true) return;
  watchStatus.textContent = "";
  saveMark(nowPlaying().seed, c, m);
  renderResult();
  renderAnswers();
}

/** Puts play `to` on the page and runs it from the set. Saves the place, never a mark. */
function goTo(to: number): void {
  if (to < 0 || to >= WATCH_LIST.length) return;
  at = to;
  try {
    localStorage.setItem(WATCH_AT_KEY, String(at));
  } catch {
    // Not saved: a reload opens on the first play. A mark that won't save says so (saveMark).
  }
  const r = nowPlaying();
  watchTitle.textContent = `Play ${at + 1} of ${WATCH_LIST.length}`;
  watchCall.textContent = `${situationText(r)}. ${callText(r)}.`;
  watchSeed.textContent = seedText(r);
  prevBtn.setAttribute("aria-disabled", String(at === 0));
  nextBtn.setAttribute("aria-disabled", String(at === WATCH_LIST.length - 1));
  const m = replies[at];
  if (m?.ok === true) {
    show(m);
    play(0);
  } else clearField();
  renderResult();
  renderAnswers();
}

function replayFromSnap(): void {
  if (tl !== null) play(tl.snapAt);
}

function press(b: HTMLButtonElement): void {
  const q = b.dataset["q"] as Question;
  // Pressing the chosen answer again takes it back.
  change({ [q]: b.getAttribute("aria-pressed") === "true" ? undefined : valueOf(b) });
}

async function copyResults(): Promise<void> {
  const text = resultsText(replies, answers);
  try {
    await navigator.clipboard.writeText(text);
    textOut.hidden = true;
    watchStatus.textContent = "Copied.";
  } catch {
    textOut.value = text;
    textOut.hidden = false;
    textOut.focus();
    textOut.select();
    watchStatus.textContent = "The browser blocked the copy. Copy the text below.";
  }
}

for (const b of answerBtns) b.addEventListener("click", () => press(b));
noteIn.addEventListener("input", () => change({ note: noteIn.value }));
prevBtn.addEventListener("click", () => goTo(at - 1));
nextBtn.addEventListener("click", () => goTo(at + 1));
$("watch-replay").addEventListener("click", replayFromSnap);
$("watch-copy").addEventListener("click", () => void copyResults());

// Another tab saved a mark: show it here too.
window.addEventListener("storage", (e) => {
  if (e.key !== WATCH_KEY && e.key !== null) return;
  answers = stored();
  if (!watching) return;
  renderResult();
  renderAnswers();
});

// Leaving the page stops the play. It waits for him when he's back.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden || !playing) return;
  pause();
  left = true;
  draw();
  if (watching) renderResult();
});

// ---------------------------------------------------------------- modes and keys

function setMode(watch: boolean): void {
  if (watch === watching) return;
  watching = watch;
  $("live-mode-watch").setAttribute("aria-pressed", String(watch));
  $("live-mode-any").setAttribute("aria-pressed", String(!watch));
  for (const id of ["watch-panel", "watch-head", "watch-nav"]) $(id).hidden = !watch;
  $("any-panel").hidden = watch;
  if (watch) goTo(at);
  else {
    clearField();
    whyOut.textContent = "";
    resultOut.textContent = "";
    if (ready) worker.postMessage(readForm());
  }
}
$("live-mode-watch").addEventListener("click", () => setMode(true));
$("live-mode-any").addEventListener("click", () => setMode(false));

window.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || (e.repeat && !e.key.startsWith("Arrow"))) return;
  const on = e.target;
  if (on instanceof HTMLInputElement || on instanceof HTMLTextAreaElement || on instanceof HTMLSelectElement) return;
  if (on === bar.track && tl !== null && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    e.preventDefault();
    pause();
    t = stepT(tl, t, e.key === "ArrowLeft" ? -SCRUB.stepMs : SCRUB.stepMs);
    draw();
    return;
  }
  const key = e.key.toLowerCase();
  if (key === "r") togglePlay();
  else if (!watching) return;
  else if (key === "n") goTo(at + 1);
  else if (key === "p") goTo(at - 1);
  else if (key === "s") replayFromSnap();
  else answerBtns.find((b) => b.getAttribute("aria-keyshortcuts") === key)?.click();
});

// ---------------------------------------------------------------- the worker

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
    ready = true;
    if (!watching) worker.postMessage(readForm());
    for (const r of WATCH_LIST) worker.postMessage(r);
    return;
  }
  // Only the watch list's requests name their teams.
  if (m.request?.teams !== undefined) {
    const { seed } = m.request;
    const i = WATCH_LIST.findIndex((r) => r.seed === seed);
    replies[i] = m;
    if (!watching) return;
    if (i === at) goTo(at);
    else renderAnswers();
    return;
  }
  if (watching) return;
  resultOut.textContent = resultLine(m);
  if (!m.ok) {
    whyOut.textContent = "";
    return;
  }
  show(m);
  whyOut.textContent = m.why;
  play(0);
};

$("live-run").addEventListener("click", () => worker.postMessage(readForm()));
$("live-new-seed").addEventListener("click", () => {
  const next = sameCallNewSeed(readForm());
  setForm(next);
  worker.postMessage(next);
});
bar.button.addEventListener("click", togglePlay);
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
goTo(at);
