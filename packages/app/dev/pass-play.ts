// Live deep pass prototype viewer (dev only): packages/app/dev/pass-play.html, a sibling of the
// inside run's page, never linked from the game. It asks its worker for ten fixed plays, draws each
// on the existing field, moves the camera with the throw and draws the ball in the air. It imports the
// sim only as types: every fact it shows comes from the record.

import motion from "../../../data/ui/motion.json";
import "../src/styles.css";
import { withScene } from "../src/ui/animator";
import { drawBall, drawField, drawFrame, TAG, teamScene, type FieldScene, type FrameOpts, type View } from "../src/ui/field";
import { SCRUB, stepT } from "../src/ui/scrub";
import { ScrubBar } from "../src/ui/scrubbar";
import type { PlayersCfg } from "../src/ui/templates";
import { at as keyAt, type Timeline } from "../src/ui/timeline";
import { FONT_UI } from "../src/ui/tokens";
import { labelsAt, placeLabels, type PlacedLabel } from "./live-labels";
import { COLORS_TEXT, downText } from "./live-viewer";
import { airHeight, passCamera, passTimeline, type PassTimeline } from "./pass-adapter";
import type { PassReady, PassReply, PassRequest } from "./pass-protocol";
import { answered, call, marksOn, outcome, parsePassAnswers, parsePassAt, PASS_AT_KEY, PASS_KEY, PASS_LIST, passResults, seeds, situation, type PassMarks, type Played } from "./pass-watch";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("live-field");
const whyOut = $("live-why");
const resultOut = $("live-result");
const bar = new ScrubBar();
// Routes always draw here, so the bar's Paths toggle would do nothing.
bar.paths.style.display = "none";
$("live-scrub").append(bar.el);
$("live-colors").textContent = COLORS_TEXT;

const COLUMN_YARDS = 55.3;
/** Yards top to bottom at most zoom: the drop and 35 yards of routes both show. */
const VISIBLE_YARDS = 52;
const MAX_STEP_MS = 100;
const WORD_PX = 14;
/** motion.json's figure poses, so the players run, backpedal and throw. */
const PLAYERS = motion.players as unknown as PlayersCfg;

let tl: PassTimeline | null = null;
let shown: Played | null = null;
let words: { readonly of: Timeline; readonly s: number; readonly placed: readonly PlacedLabel[] } | null = null;
let t = 0;
let playing = false;
let last = 0;
let raf = 0;
let watchedTo = 0;
let left = false;

function sceneOf(m: Played, line: PassTimeline): FieldScene {
  const teams = { home: { index: 0, nickname: "Offense" }, away: { index: 4, nickname: "Defense" } };
  return { ...teamScene(teams, "home", { los: line.los, firstDown: line.firstDown, endZoneYards: 10, downTag: downText(m.record.down, m.record.distance, m.record.yardLine100) }), homeName: "" };
}

function optsOf(m: Played): FrameOpts {
  return {
    numbers: Object.fromEntries(m.record.players.map((p) => [p.id, p.number])),
    ratings: {},
    labelContent: "number",
    focused: null,
    markLabels: "all",
    routeAlpha: 0.45,
    textScale: 1,
    downTag: downText(m.record.down, m.record.distance, m.record.yardLine100),
    players: PLAYERS,
  };
}

/** The ball off the ground: at its spot on the field, larger the higher it is, its shadow falling away below it. */
function drawAirBall(g: CanvasRenderingContext2D, v: View, x: number, y: number, z: number): void {
  const px = (v.cameraY - y) * v.s;
  const cx = v.ox + (x + 1) * v.s;
  const size = 1.15 + 0.13 * z;
  const off = z * v.s * 0.28;
  g.fillStyle = `rgba(0, 0, 0, ${Math.max(0.25, 0.55 - 0.03 * z).toFixed(3)})`;
  g.beginPath();
  g.ellipse(cx + off, px + off, 2.6 * size, 3 * size, 0, 0, Math.PI * 2);
  g.fill();
  drawBall(g, v, x, y, size);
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
  if (tl === null || shown === null) return;
  const s = Math.min(w / COLUMN_YARDS, h / VISIBLE_YARDS);
  const columnWidth = COLUMN_YARDS * s;
  const v: View = { s, ox: (w - columnWidth) / 2, width: w, columnWidth, height: h, cameraY: passCamera(tl, t, h / s), markPx: Math.max(14, 1.4 * s) };
  const scene = sceneOf(shown, tl);
  drawField(g, v, scene, 1);
  if (words === null || words.of !== tl || words.s !== s) {
    g.font = `600 ${WORD_PX}px ${FONT_UI}`;
    words = { of: tl, s, placed: placeLabels(tl, { s, markPx: v.markPx, h: WORD_PX + TAG.wordExtraH, width: (text) => g.measureText(text).width + 2 * TAG.wordPadX }) };
  }
  const z = airHeight(tl, t);
  drawFrame(g, v, { ...tl, labels: labelsAt(words.placed, t).map((p) => p.label) }, t, { ...withScene(optsOf(shown), scene), pixelRatio: dpr, paths: true, ...(playing && z === null ? { live: { speed: 1 } } : {}) });
  if (z !== null) {
    const b = keyAt(tl.ball, t);
    drawAirBall(g, v, b.x, b.y, z);
  }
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
  if (watchedTo >= tl.liveEnd && !seen.has(at)) {
    seen.add(at);
    renderResult();
  }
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
    renderResult();
  }
}

function pause(): void {
  playing = false;
  cancelAnimationFrame(raf);
}

function togglePlay(): void {
  if (playing) pause();
  else play(t);
  draw();
}

// ---------------------------------------------------------------- the list

const noteIn = $<HTMLTextAreaElement>("watch-note");
const textOut = $<HTMLTextAreaElement>("watch-text");
const status = $("watch-status");
const answerBtns = [...document.querySelectorAll<HTMLButtonElement>("[data-q]")];
type Question = "length" | "toldWhy" | "lookedWrong";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

let at = parsePassAt(read(PASS_AT_KEY));
let answers = parsePassAnswers(read(PASS_KEY));
const replies: (PassReply | undefined)[] = PASS_LIST.map(() => undefined);
const seen = new Set<number>();
const whyShown = new Set<number>();
const nowPlaying = (): PassRequest => PASS_LIST[at] as PassRequest;
const marksNow = (): PassMarks => marksOn(answers[nowPlaying().seed], replies[at]);

function renderResult(): void {
  const m = replies[at];
  const now = marksNow();
  const open = m?.ok === true && (seen.has(at) || answered(now));
  if (open && now.toldWhy !== undefined) whyShown.add(at);
  whyOut.textContent = !open ? "" : whyShown.has(at) ? m.why : 'The why line shows after you answer "Could you tell why".';
  if (m === undefined) resultOut.textContent = "Loading.";
  else if (!m.ok) resultOut.textContent = `Error: ${m.message}`;
  else resultOut.textContent = open ? outcome(m) : left ? "Paused while you were away. Press Replay to watch it from the snap." : "The result shows when you've watched to the whistle.";
}

const valueOf = (b: HTMLButtonElement): PassMarks[Question] => (b.dataset["q"] === "length" ? (b.dataset["v"] as PassMarks["length"]) : b.dataset["v"] === "yes");

function renderAnswers(): void {
  const now = marksNow();
  for (const b of answerBtns) b.setAttribute("aria-pressed", String(valueOf(b) === now[b.dataset["q"] as Question]));
  if (noteIn.value !== (now.note ?? "")) noteIn.value = now.note ?? "";
  $("watch-count").textContent = `${PASS_LIST.filter((r, i) => answered(marksOn(answers[r.seed], replies[i]))).length} of ${PASS_LIST.length} answered`;
}

function change(c: { readonly [K in Question | "note"]?: PassMarks[K] | undefined }): void {
  const m = replies[at];
  if (m?.ok !== true) return;
  status.textContent = "";
  const next = Object.fromEntries(Object.entries({ ...marksNow(), ...c, saw: outcome(m) }).filter(([, v]) => v !== undefined)) as PassMarks;
  // Another tab may have saved since: only this play's marks change.
  answers = { ...answers, ...parsePassAnswers(read(PASS_KEY)), [nowPlaying().seed]: next };
  try {
    localStorage.setItem(PASS_KEY, JSON.stringify({ answers }));
  } catch {
    status.textContent = "This browser isn't saving answers. Copy the results before you close the page.";
  }
  renderResult();
  renderAnswers();
}

function goTo(to: number): void {
  if (to < 0 || to >= PASS_LIST.length) return;
  at = to;
  try {
    localStorage.setItem(PASS_AT_KEY, String(at));
  } catch {
    // Not saved: a reload opens on the first play.
  }
  const r = nowPlaying();
  $("watch-title").textContent = `Play ${at + 1} of ${PASS_LIST.length}`;
  $("watch-call").textContent = `${situation(r)}. ${call(r)}.`;
  $("watch-seed").textContent = seeds(r);
  $("watch-prev").setAttribute("aria-disabled", String(at === 0));
  $("watch-next").setAttribute("aria-disabled", String(at === PASS_LIST.length - 1));
  pause();
  const m = replies[at];
  t = 0;
  left = false;
  if (m?.ok === true) {
    shown = m;
    tl = passTimeline(m.record);
    watchedTo = tl.snapAt;
    bar.setRecord(tl);
    play(0);
  } else {
    shown = null;
    tl = null;
    draw();
  }
  renderResult();
  renderAnswers();
}

const replay = (): void => {
  if (tl !== null) play(tl.snapAt);
};

async function copyResults(): Promise<void> {
  const text = passResults(replies, answers);
  try {
    await navigator.clipboard.writeText(text);
    textOut.hidden = true;
    status.textContent = "Copied.";
  } catch {
    textOut.value = text;
    textOut.hidden = false;
    textOut.focus();
    textOut.select();
    status.textContent = "The browser blocked the copy. Copy the text below.";
  }
}

// Pressing the chosen answer again takes it back.
for (const b of answerBtns) b.addEventListener("click", () => change({ [b.dataset["q"] as Question]: b.getAttribute("aria-pressed") === "true" ? undefined : valueOf(b) }));
noteIn.addEventListener("input", () => change({ note: noteIn.value }));
$("watch-prev").addEventListener("click", () => goTo(at - 1));
$("watch-next").addEventListener("click", () => goTo(at + 1));
$("watch-replay").addEventListener("click", replay);
$("watch-copy").addEventListener("click", () => void copyResults());
document.addEventListener("visibilitychange", () => {
  if (!document.hidden || !playing) return;
  pause();
  left = true;
  draw();
  renderResult();
});
window.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || (e.repeat && !e.key.startsWith("Arrow"))) return;
  if (e.target instanceof HTMLTextAreaElement) return;
  if (e.target === bar.track && tl !== null && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    e.preventDefault();
    pause();
    t = stepT(tl, t, e.key === "ArrowLeft" ? -SCRUB.stepMs : SCRUB.stepMs);
    draw();
    return;
  }
  const key = e.key.toLowerCase();
  if (key === "r") togglePlay();
  else if (key === "n") goTo(at + 1);
  else if (key === "p") goTo(at - 1);
  else if (key === "s") replay();
  else answerBtns.find((b) => b.getAttribute("aria-keyshortcuts") === key)?.click();
});

const worker = new Worker(new URL("./pass-worker.ts", import.meta.url), { type: "module" });
worker.onmessage = (e: MessageEvent<PassReady | PassReply>) => {
  const m = e.data;
  if ("ready" in m) {
    if (!m.ready) resultOut.textContent = `Data error: ${m.message}`;
    else for (const r of PASS_LIST) worker.postMessage(r);
    return;
  }
  const i = PASS_LIST.findIndex((r) => r.seed === m.request.seed);
  replies[i] = m;
  if (i === at) goTo(at);
  else renderAnswers();
};

bar.button.addEventListener("click", togglePlay);
const scrubTo = (e: PointerEvent): void => {
  pause();
  t = bar.tAt(e.clientX) ?? t;
  draw();
};
bar.track.addEventListener("pointerdown", (e) => {
  bar.track.setPointerCapture(e.pointerId);
  scrubTo(e);
});
bar.track.addEventListener("pointermove", (e) => {
  if (e.buttons !== 0) scrubTo(e);
});
window.addEventListener("resize", draw);
goTo(at);
