// Checks on every message that crosses the worker boundary, both ways. Structural and
// hand-written, so the UI thread's bundle stays free of zod and the sim. The worker also checks
// each request and every saved answer against the shared zod schemas (session.ts).

import type { FranchiseRequest, FromWorker, ToWorker } from "./protocol";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => Number.isSafeInteger(v);
const isTeam = (v: unknown): boolean => v === "home" || v === "away";
const isStr = (v: unknown): v is string => typeof v === "string";
const isTag = (v: unknown): boolean => isObj(v) && isInt(v["seed"]) && isInt(v["events"]);
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isStrList = (v: unknown): boolean => Array.isArray(v) && v.every(isStr);
const isOffer = (v: unknown): boolean => isObj(v) && isStr(v["partner"]) && isStrList(v["give"]) && isStrList(v["get"]) && (v["cuts"] === undefined || isStrList(v["cuts"]));
const isStrOrNull = (v: unknown): boolean => v === null || isStr(v);
const isMove = (v: unknown): boolean => isObj(v) && isStrOrNull(v["sign"]) && isStrOrNull(v["cut"]);
const isOffice = (v: unknown): boolean => isObj(v) && ["moves", "opinions", "money"].every((k) => v[k] === undefined || isBool(v[k]));

const isPeekTeam = (v: unknown): boolean => isObj(v) && isInt(v["index"]) && isStr(v["nickname"]);
const isNum = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v);
/** A save peek (protocol SavePeek): both teams, the human's side, the score, period, clock, final flag and regulation periods. */
const isPeek = (v: unknown): boolean =>
  isObj(v) &&
  isPeekTeam(v["away"]) &&
  isPeekTeam(v["home"]) &&
  isTeam(v["human"]) &&
  isObj(v["score"]) &&
  isInt(v["score"]["away"]) &&
  isInt(v["score"]["home"]) &&
  isInt(v["period"]) &&
  isNum(v["clock"]) &&
  typeof v["final"] === "boolean" &&
  (v["started"] === undefined || typeof v["started"] === "boolean") &&
  isInt(v["regulation"]);

const WP_REASONS = new Set(["notStored", "unknownGame", "notPlayed", "noModel", "noSeries", "noFranchise"]);
const isWhole = (v: unknown): boolean => isInt(v) && (v as number) >= 0;
/** One series point (shared WpPoint): every field and its range, as wpPointSchema checks it in the worker. */
const isWpPoint = (v: unknown, i: number): boolean =>
  isObj(v) &&
  v["index"] === i &&
  (v["kind"] === "start" || v["kind"] === "play") &&
  isNum(v["elapsed"]) &&
  (v["elapsed"] as number) >= 0 &&
  isInt(v["period"]) &&
  (v["period"] as number) >= 1 &&
  isNum(v["clock"]) &&
  (v["clock"] as number) >= 0 &&
  isInt(v["wp"]) &&
  (v["wp"] as number) >= 0 &&
  (v["wp"] as number) <= 1000 &&
  (v["possession"] === null || isTeam(v["possession"])) &&
  isInt(v["down"]) &&
  (v["down"] as number) >= 0 &&
  (v["down"] as number) <= 4 &&
  isWhole(v["distance"]) &&
  isNum(v["spot"]) &&
  (v["spot"] as number) >= 0 &&
  (v["spot"] as number) <= 100 &&
  isBool(v["goalToGo"]) &&
  isObj(v["score"]) &&
  isWhole(v["score"]["home"]) &&
  isWhole(v["score"]["away"]) &&
  isStr(v["text"]);
/**
 * A win probability reply (shared WinProbabilityReply): `{ unavailable }` with a known reason, or a
 * series with at least two points, each point whole. The worker has already checked it against the
 * shared zod schema (session.ts checkedReply); this is the boundary's own structural check.
 */
const isWpReply = (v: unknown): boolean =>
  isObj(v) &&
  (WP_REASONS.has(v["unavailable"] as string) ||
    (v["version"] === 1 &&
      isInt(v["seed"]) &&
      isObj(v["teams"]) &&
      isStr(v["teams"]["home"]) &&
      isStr(v["teams"]["away"]) &&
      isBool(v["neutralSite"]) &&
      (v["result"] === "home" || v["result"] === "away" || v["result"] === "tie") &&
      Array.isArray(v["points"]) &&
      v["points"].length >= 2 &&
      v["points"].every(isWpPoint)));

/** An answer as the engine takes it: a positive seq and a non-empty path of ids. */
export function isAnswerShape(v: unknown): boolean {
  return isObj(v) && isInt(v["seq"]) && (v["seq"] as number) > 0 && Array.isArray(v["path"]) && v["path"].length > 0 && v["path"].every(isStr);
}

/**
 * A franchise request the worker accepts (M4 milestone H): its op and the type of every field it
 * reads. What the values mean (a known team, a legal pick, an open week) is the sim's to check,
 * which answers with a typed error and changes nothing. A save is checked in full by the worker.
 */
export function isFranchiseRequest(v: unknown): v is FranchiseRequest {
  if (!isObj(v) || !isStr(v["op"])) return false;
  switch (v["op"]) {
    case "save":
    case "draftView":
    case "autoPick":
    case "autoPickPreview":
    case "leagueSummaries":
    case "seasonView":
    case "standings":
    case "bracket":
    case "startUserGame":
    case "abandonUserGame":
    case "peekUserGame":
    case "freeAgents":
    case "leaders":
    case "trainingView":
      return true;
    case "setProject":
      return v["playerId"] === null || isStr(v["playerId"]);
    case "trainProject":
      return isStr(v["rating"]);
    case "moveUpDepth":
      return isStr(v["position"]) && isStr(v["playerId"]);
    case "automaticDepth":
      return isStr(v["position"]);
    case "slotPicks":
      // Any finite number: one that isn't a slot (0, 33, 1.5) is the sim's to refuse (badDraftSlot).
      return isNum(v["slot"]);
    case "teams":
      return isInt(v["seed"]);
    case "create":
      return isInt(v["seed"]) && isStr(v["userTeam"]) && (v["draftSlot"] === "random" || isInt(v["draftSlot"])) && isBool(v["standouts"]) && isBool(v["closeCalls"]) && (v["office"] === undefined || isOffice(v["office"]));
    case "load":
    case "checkSave":
      return "save" in v;
    case "pick":
      return isStr(v["playerId"]);
    case "setAutoDraft":
      return isBool(v["on"]);
    case "setTarget":
      return isStr(v["playerId"]) && isBool(v["on"]);
    case "runDraft":
      return (v["through"] === undefined || v["through"] === "end" || v["through"] === "nextUserPick") && (v["maxPicks"] === undefined || (isInt(v["maxPicks"]) && v["maxPicks"] >= 0));
    case "teamSummary":
    case "teamStats":
      return isStr(v["teamId"]);
    case "autoAnswerUserGame":
      return isInt(v["seq"]) && v["seq"] > 0 && (v["stretch"] === undefined || isBool(v["stretch"]));
    case "answerUserGame":
      return isAnswerShape(v["answer"]);
    case "simGame":
    case "gameWinProbability":
      return isStr(v["gameId"]);
    case "simWeek":
      return isBool(v["includeUser"]);
    case "simTo":
      return isInt(v["week"]);
    case "evaluateTrade":
    case "proposeTrade":
      return isOffer(v["offer"]);
    case "evaluateMove":
    case "makeMove":
      return isMove(v["move"]);
    default:
      return false;
  }
}

/** A message the worker accepts; anything else is dropped with a warning. */
export function isToWorker(v: unknown): v is ToWorker {
  if (!isObj(v) || !isStr(v["t"])) return false;
  switch (v["t"]) {
    case "init":
      return true;
    case "box":
      return (v["tag"] === undefined || isTag(v["tag"])) && (v["franchise"] === undefined || isBool(v["franchise"]));
    case "matchup":
    case "rematch":
      return isInt(v["leagueSeed"]) && isInt(v["seed"]);
    case "newGame":
      return isInt(v["leagueSeed"]) && isInt(v["seed"]) && isTeam(v["human"]);
    case "resume":
    case "peekSave":
      // The save itself is checked in full by the session.
      return "save" in v;
    case "answer":
      return isAnswerShape(v["answer"]);
    case "autoAnswer":
      return isInt(v["seq"]) && v["seq"] > 0 && (v["stretch"] === undefined || isBool(v["stretch"]));
    case "recommend":
      return isInt(v["seq"]) && v["seq"] > 0;
    case "ranks":
      return isStr(v["playerId"]) && isInt(v["leagueSeed"]);
    case "franchise":
      return (v["id"] === undefined || isInt(v["id"])) && isFranchiseRequest(v["req"]);
    default:
      return false;
  }
}

/** A box score drive (`endedDrive`), as the drive summary reads it. */
const isDrive = (v: unknown): boolean => isObj(v) && isTeam(v["team"]) && isInt(v["plays"]) && isInt(v["yards"]) && isInt(v["seconds"]) && isStr(v["result"]);

/** The coordinator's advice (shared Recommendation): its outline. The worker has already checked it in full against the shared zod schema (advice.ts). */
const isRecommendation = (v: unknown): boolean =>
  isObj(v) && Array.isArray(v["plays"]) && v["plays"].every(isObj) && (v["decision"] === null || (isObj(v["decision"]) && Array.isArray(v["decision"]["options"]))) && (v["clock"] === null || isObj(v["clock"])) && isBool(v["closeCall"]) && isObj(v["coach"]) && isStr(v["coach"]["name"]);

/** A message the UI thread accepts from the worker; anything else becomes a sim error. */
export function isFromWorker(v: unknown): v is FromWorker {
  if (!isObj(v) || !isStr(v["t"])) return false;
  switch (v["t"]) {
    case "progress":
      return isStr(v["file"]) && isInt(v["done"]) && isInt(v["total"]);
    case "ready":
      return isObj(v["ui"]) && isInt(v["leagueSeed"]);
    case "dataError":
      return isStr(v["file"]) && isStr(v["message"]);
    case "matchup":
      return isObj(v["matchup"]);
    case "step":
      return (
        isObj(v["matchup"]) &&
        isTeam(v["human"]) &&
        Array.isArray(v["events"]) &&
        (v["request"] === null || (isObj(v["request"]) && isStr(v["request"]["kind"]) && isInt(v["request"]["seq"]) && Array.isArray(v["request"]["screens"]))) &&
        (v["state"] === null || isObj(v["state"])) &&
        isObj(v["save"]) &&
        typeof v["resumed"] === "boolean" &&
        (v["drive"] === undefined || v["drive"] === null || (isObj(v["drive"]) && isTeam(v["drive"]["team"]) && isInt(v["drive"]["start"]) && isInt(v["drive"]["plays"]))) &&
        (v["endedDrive"] === undefined || v["endedDrive"] === null || isDrive(v["endedDrive"]))
      );
    case "answerError":
      return isStr(v["code"]) && isStr(v["message"]);
    case "saveError":
      return v["reason"] === "older" || v["reason"] === "damaged";
    case "savePeek":
      return v["peek"] === null || isPeek(v["peek"]);
    case "box":
      return isObj(v["box"]) && isObj(v["players"]) && (v["tag"] === undefined || isTag(v["tag"]));
    case "ranks":
      return isStr(v["playerId"]) && isObj(v["ranks"]);
    case "simError":
      return isObj(v["error"]) && isStr(v["error"]["message"]);
    case "franchise":
      return (v["id"] === undefined || isInt(v["id"])) && isObj(v["res"]) && isStr(v["res"]["op"]);
    case "winProbability":
      return isInt(v["seed"]) && isWpReply(v["reply"]);
    case "recommendation":
      return isInt(v["seq"]) && (v["recommendation"] === null || isRecommendation(v["recommendation"]));
    default:
      return false;
  }
}
