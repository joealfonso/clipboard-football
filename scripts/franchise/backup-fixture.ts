// Writes a franchise backup file for the fixture promise (docs/specs/m4-save-backup-systems.md: a
// committed fixture keeps loading). Existing fixtures are never regenerated; run this only to add one.
//
//   node --experimental-transform-types --import ./scripts/engine/register.mjs scripts/franchise/backup-fixture.ts --out test/fixtures/franchise-backup/<name>.json.gz [--repo <checkout>] [--seed 2026]
//
// It plays a real franchise through the worker's own FranchiseSession, with the checkout's real code
// and data hashes: drafted, week 1 played, a project trained, week 2 played, and the user's week 3
// game in progress with its answer log. --repo names another installed checkout (a git worktree of an older
// commit); the file itself is always built by this checkout's buildBackup.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";

const { values } = parseArgs({ options: { out: { type: "string" }, repo: { type: "string" }, seed: { type: "string", default: "2026" } } });
const here = resolve(import.meta.dirname, "../..");
const repo = resolve(values.repo ?? here);
if (values.out === undefined) throw new Error("--out is required");
if (existsSync(values.out)) throw new Error(`${values.out} exists; fixtures are never regenerated`);

// Vite's `?url` imports, and fetch for them, so the app's own loader runs and gives the hashes a build has.
registerHooks({
  resolve: (specifier, context, next) => (specifier.endsWith("?url") ? { url: new URL(specifier, context.parentURL).href, format: "module", shortCircuit: true } : next(specifier, context)),
  load: (url, context, next) => (url.endsWith("?url") ? { format: "module", source: `export default ${JSON.stringify(url)};`, shortCircuit: true } : next(url, context)),
});
globalThis.fetch = (async (url: string) => new Response(readFileSync(fileURLToPath(url.replace("?url", ""))))) as unknown as typeof fetch;

// The checkout's modules, by path: their types can differ from this one's, so only what is used is described.
type Reply = { readonly op: string } & Record<string, unknown>;
interface AppModules {
  loadData(progress: () => void): Promise<{ franchise: unknown; dataHash: string; wp: unknown }>;
  simCodeHash(): string;
  prepareFranchise(franchise: unknown, dataHash: string, codeHash: string, wp: unknown): unknown;
  FranchiseSession: new (prepared: unknown, send: (m: { t: string; res: Reply }) => void) => { handle(req: unknown): void };
  scriptedAnswer(request: unknown, salt: number): unknown;
}
const from = (path: string, root = repo): Promise<unknown> => import(pathToFileURL(join(root, path)).href) as Promise<unknown>;
const app = Object.assign({}, ...(await Promise.all(["packages/app/src/engine/data.ts", "packages/app/src/engine/franchise.ts", "packages/app/vite.config.ts", "packages/app/test/support.ts"].map((p) => from(p))))) as AppModules;
const { buildBackup } = (await from("packages/app/src/engine/backup.ts", here)) as { buildBackup(record: { writtenAt: string; save: unknown }, now: Date): Promise<{ ok: true; text: string; name: string } | { ok: false }> };

const loaded = await app.loadData(() => {});
let last: { t: string; res: Reply } | null = null;
const session = new app.FranchiseSession(app.prepareFranchise(loaded.franchise, loaded.dataHash, app.simCodeHash(), loaded.wp), (m) => (last = structuredClone(m)));
function ask(req: { readonly op: string } & Record<string, unknown>, want: string): Reply {
  session.handle(req);
  const m = last as { t: string; res: Reply } | null;
  if (m?.t !== "franchise" || m.res.op !== want) throw new Error(`${req.op}: ${JSON.stringify(m).slice(0, 400)}`);
  return m.res;
}

ask({ op: "create", seed: Number(values.seed), userTeam: "T00", draftSlot: "random", standouts: true, closeCalls: true }, "opened");
ask({ op: "setAutoDraft", on: true }, "draft");
ask({ op: "runDraft" }, "draft");

// His second receiver first, where this checkout has a depth chart.
const { summary, roster } = ask({ op: "teamSummary", teamId: "T00" }, "teamSummary") as unknown as { summary: { positions: Record<string, { players: { id: string }[] }> }; roster?: { depth: boolean } };
const receivers = summary.positions["WR"]?.players ?? [];
if (roster?.depth === true) ask({ op: "moveUpDepth", position: "WR", playerId: receivers[1]?.id }, "depth");

// A project drilled each week, before the week's first game.
const drill = (): void => {
  const { view } = ask({ op: "trainingView" }, "training") as unknown as { view: { project: { choices: readonly { rating: string }[] } | null } };
  const rating = view.project?.choices[0]?.rating;
  if (rating !== undefined) ask({ op: "trainProject", rating }, "training");
};
ask({ op: "setProject", playerId: receivers[2]?.id }, "training");
drill();
ask({ op: "simWeek", includeUser: true }, "sim");
drill();
ask({ op: "simWeek", includeUser: true }, "sim");

let step = ask({ op: "startUserGame" }, "userGame");
for (let i = 0; i < 40; i++) step = ask({ op: "answerUserGame", answer: app.scriptedAnswer(step["request"], 1) }, "userGame");

const built = await buildBackup({ writtenAt: new Date().toISOString(), save: ask({ op: "save" }, "saved")["save"] }, new Date());
if (!built.ok) throw new Error("the save can't be turned into JSON");
mkdirSync(dirname(values.out), { recursive: true });
const gz = gzipSync(built.text, { level: 9 });
writeFileSync(values.out, gz);
const save = (JSON.parse(built.text) as { save: Record<string, unknown> }).save;
console.log(`${values.out}: ${gz.length} bytes, ${built.text.length} unpacked; ${built.name}; save keys ${Object.keys(save).join(", ")}; build ${JSON.stringify(save["lastBuild"])}`);
