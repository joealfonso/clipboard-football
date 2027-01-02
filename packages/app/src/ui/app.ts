// The app controller: screen flow, keyboard and mouse, the worker conversation, and the panel and
// top bar DOM. The sim runs in the worker; this thread only sees requests, committed events and
// box scores. The opponent's call reaches this thread only in a committed play event, after the
// snap (spec F5). Number keys during the animation are dropped, not buffered (decision 8).

import type { AutoPickPreview, AvailablePlayer, Bracket, DraftPickEntry, DraftThemeId, DraftView, FranchiseTeam, FreeAgent, InjuryNotice, LeaderRow, LeagueLeaders, MoveAnswer, MovePreview, MoveRecord, OpinionTradePreview, PlayerView, PlayResult, Position, Recommendation, SeasonResult, Standings, TeamId, TeamPool, TeamSeasonStats, TeamSummary as FranchiseTeamSummary, TradeAnswer, TradeOffer, TradePreview, TrainingProjectView, TrainingView, UserGameOnLoad } from "@clipboard-football/shared";
import { draftThemeById, normalizeDraftThemes } from "@clipboard-football/shared/draft-themes";
import type { BoxScore, Drive, TeamBox } from "@clipboard-football/sim";
import type { SaveData, SaveReplay } from "../engine/session";
import { PLAY_CLOSE_CALLS, PLAY_STANDOUTS } from "../engine/playSettings";
import { autoOwns } from "../engine/autoOwner";
import { SimClient } from "../engine/client";
import { whyHeadline } from "../engine/headline";
import type { FranchiseGamePeek, FranchiseReply, FranchiseRequest, FromWorker, LeagueFacts, Matchup, OpenDrive, RosterFacts, SavePeek, SeasonView, SimErrorInfo, TeamHealth, TeamSummary, UiData } from "../engine/protocol";
import { readDetail, type DecisionAnswer, type DecisionRequest, type GameEvent, type GameState, type PlayEvent, type PlayerLine, type RatingRank, type Team } from "../engine/types";
import { Animator, emptyTimeline, withScene, type PlayOpts } from "./animator";
import { BOARD_ROUTE_ALPHA, boardViewOf, ownLinedUpYs } from "./board";
import { pendingKey, pendingPlay, unruledPlay, type PendingPlay, stillAtHalf } from "./pending";
import { h, markRoad, swatch } from "./dom";
import { downTagReachPx, drawField, drawFrame, markPositions, teamScene, type FieldInk, type FieldScene, type FrameDrawn, type FrameOpts, type SideInk, type View } from "./field";
import { knownSpeed, nextSpeed, speedDescription, speedOrder } from "./speed";
import { FIGURES } from "./sprites";
import { CARD_ART_MIN, BOARD, boardCamera, boardLayout, callCardFit, callingCardBox, cameraAt, COLUMN_YARDS, fitWindow, followCamera, forcedFit, layoutFor, layoutMode, NO_INSETS, playStage, shortSideWidth, wideStage, type BoardLayout, type Layout, type LayoutMode, type PlayStage } from "./layout";
import { paintMenuField, type BoardBox } from "./menu-field";
import { artWindow, callingStage, displayK, heroBandHeight, playStageWide, STAGE, STAGE_CAMERA_PAD, stageCamera, stageCameraBase, stageCardWidth, stageFrameKind, windowedArt, type StageFrameKind } from "./stage";
import { callingReturn, canvasCamera, stackedBoardCamera, canvasSpan, lerp, lerpSpan, markAt, PHONE, PHONE_BAR_FIT_STEPS, phoneCardBox, reachLine, rowGuarded, shortFit, shortGeometry, shortLayout, STRIP_FIT_MORE, STRIP_FIT_STEPS, stackedFit, stackedGeometry, stackedLayout, swipePage, thisPlayFit, tileColumns, tileSpans, tossCamera, type ShortGeometry, type Span, type StackedFit, type StackedGeometry, type TileMeasure, NOTHING_GONE, type CallHold } from "./phone";
import { hoverAllowed, nextInputMode, type InputMode, type InputSignal, firstInputMode } from "./input";
import { SystemBack, type BackLevel } from "./back";
import { fitScaleParam, pageStyle, pageUnscaled, readInsets, tooSmallText, turnWouldPlay, type PageFit } from "./viewport";
import { jumpT, REPLAY_MODE, replayFrom, replayPanelEstimate, replaySpeed, SCRUB, settleT, stepT } from "./scrub";
import { ScrubBar, PHONE_GLYPH } from "./scrubbar";
import { callingPlacement, contrast, deepestUnit, FocusTrail, gameScreen, OVERLAY_IDS, overlayBackground, floatingCardPlacement, overlaysShown, placeOverlay, playCardPlacement, rgbOf, unitDepth, type GameScreen, type Guard, type OverlayId, type Placement } from "./overlay";
import { ClickPicker, ClickRun, LaterClicks, TapGuard, TapRun, clickPicks } from "./click";
import { closeButton, closeButtonOf, drawnRows, fitHeadLines, hasClose, headLine } from "./close";
import { choiceTitle, HomeAdvice, homeKey, isPickOption, pickOption, readingOrder, type HomePick } from "./home";
import { whySheet } from "./whyDom";
import { adviceUnder, fillPick, fixedRow, homeForm, homeParts, LONGEST, pickNote, sayHome, sayHomeStatus, type HomeWords } from "./homeDom";
import { canKick, emptySlots, fillPickTile, fitCoachLine, LONGEST_REASON, phoneTop, pickWords, tileCell } from "./homePhone";
import { breadcrumb, current, EARLIER_CALL, isFirstScreen, MAX_ROWS, onHome, openMenu, press, rows as menuRows, title as menuTitle, type MenuData, type MenuExtra, type MenuKey, type MenuState, type Row } from "./menu";
import { SAVE_WONT_OPEN } from "./backupText";
import { BackupFlow, fitBackupFoot, type BackupOverlay } from "./backupFlow";
import { earlierCall } from "./recent";
import { autoAnswer } from "./autoadvance";
import { simAheadOff, startStretch, STRETCH_FAILED, STRETCH_WAIT_MS, stretchEnds, stretchOver, stretchPeriod, stretchSummary, summaryLabel, type Stretch, type StretchKind, type StretchSummary } from "./stretch";
import { detailSheet, EDGES_NOTE, NO_EXPLANATION, NO_FACTORS } from "./details";
import { DRIVE_RESULT, driveSpans, driveSummaryText, inSpan, logRows, type DriveRules, type DriveSpan } from "./gamelog";
import {
  DEFENSE_TEXT,
  LABEL_LEGEND,
  SETTINGS_DESCRIPTION,
  SETTINGS_NOT_STORED,
  UNITS,
  boxScreen,
  cardScreen,
  continueNote,
  controlsScreen,
  autoDraftConfirmScreen,
  autoDraftingLine,
  autoDraftingScreen,
  compareTeamsScreen,
  draftFeedScreen,
  draftLogScreen,
  draftMenuScreen,
  draftRecapScreen,
  draftRoomScreen,
  championScreen,
  franchiseBoxScreen,
  franchiseMenuScreen,
  guyScreen,
  hubScreen,
  pickGuyScreen,
  leagueScreen,
  weekResultsScreen,
  LEAGUE_TABS,
  SEASON_STATS,
  franchiseCardScreen,
  franchiseEntryScreen,
  franchiseReplaceScreen,
  franchiseRosterScreen,
  franchiseRouteScreen,
  franchiseSaveErrorScreen,
  franchiseSeedLine,
  newFranchiseScreen,
  pickTeamScreen,
  type DraftSlotChoice,
  detailsScreen,
  lastPlaySheetScreen,
  endScreen,
  franchiseGameSeedLine,
  halftimeScreen,
  noticeScreen,
  gamePaceScreen,
  simAheadScreen,
  openingHighlight,
  pauseScreen,
  pickRow,
  pregameScreen,
  FINISH_GAME_ASK,
  FINISH_GAME_ASK_TOUCH,
  RESTARTED_LINE,
  ratingDetailScreen,
  rosterScreen,
  saveErrorScreen,
  settingsScreen,
  simErrorScreen,
  titleScreen,
  tradePartnerScreen,
  tradeScreen,
  type BoxTab,
  type HubTrades,
  type ScreenModel,
  type ScreenRow,
  type Unit,
  QUICK_PLAY_SAVE_NOTE,
  SAVE_UNREAD,
} from "./screens";
import { noteGameFinished, noteSaveStored } from "./keepStorage";
import {
  DEFAULT_SETTINGS,
  bumpLog,
  deleteSave,
  loadReplayPaths,
  loadSettings,
  loadTouchHintSeen,
  quickSaveWrittenAt,
  readFranchiseSave,
  readSave,
  saveReplayPaths,
  saveSettings,
  saveTouchHintSeen,
  setSaveAside,
  storageAvailable,
  writeFranchiseSave,
  writeSave,
  type FranchiseRecord,
  type Settings,
  DRAFT_IDLE_MS,
  type DraftLogEntry,
  type TradeLogEntry,
} from "./storage";
import {
  divisionGroups,
  fullFranchiseNote,
  ordinal,
  jumpToLetter,
  keepTeam,
  laterSave,
  readStoredFranchise,
  replaceBody,
  setupLines,
  shortFranchiseNote,
  stepSlot,
  teamLine,
  teamSlot,
  type FranchiseNoteFacts,
  type StoredFranchise,
} from "./franchiseMenu";
import {
  RATING_ABBR,
  COMPARE_SORTS,
  COMPARE_SORT_LABEL,
  DRAFT_TABS,
  autoDraftedCount,
  autoPickLine,
  backupPhaseNote,
  ALL_TAB_NAME,
  ALL_TAB_NOTE,
  boardAnnouncement,
  blockedSentence,
  boardRows,
  bugText,
  compareOrder,
  count,
  digestLine,
  draftLayout,
  draftLogRounds,
  draftedLine,
  emptyBoardText,
  onlySpecialistsLine,
  previewTabHint,
  tabCount,
  enterAction,
  extraGuard,
  needsLine,
  picksLeft,
  positionName,
  positionPlural,
  positionSkills,
  positionTitle,
  rankOf,
  dropColumns,
  ratingColumns,
  ratingLabel,
  BASE,
  recapRows,
  revealStep,
  rosterProgress,
  shortName,
  skillsText,
  sortKeys,
  strongestThinnest,
  THEME_SORT_KEY,
  themeAnnouncement,
  tickerEntries,
  turnAnnouncement,
  type CompareSort,
} from "./draftRoom";
import { boardTable, compareSide, compareTable, detailPane, draftBug, feedTable, fillOf, needsSummaryBar, ownInk, recapTable, recapUnits, rosterTable, type RosterLine, tabStrip, teamPlate, themeBar, ticker, tracker } from "./draftDom";
import {
  bracketColumns,
  bracketGames,
  bracketMove,
  bracketSelAcross,
  byeCount,
  championLine,
  conferenceGroups,
  divisionGroups as standingsDivisions,
  divisionPlaceText,
  franchiseGameTeam,
  franchiseMatchup,
  gameStatus,
  hubState,
  lastResultLine,
  myScheduleLines,
  peekNote,
  periodHeads,
  playoffPicture,
  progressText,
  resultsById,
  scheduleWeek,
  scoreLine,
  seasonOverLine,
  tableColumns,
  seedOf,
  seedTodayLine,
  standingOf,
  teamsOrder,
  titleGameName,
  userFirst,
  weekGames,
  weekResultsTitle,
  weekScheduleLines,
  weekText,
  wlt,
  TEAMS_SORTS,
  TEAMS_SORT_LABEL,
  type HubState,
  type TeamsSort,
  type WeekGame,
} from "./season";
import {
  PROPOSABLE,
  TRADE_UNIT_WORD,
  TRADE_UNITS,
  afterLine,
  afterParts,
  answerLines,
  answerOff,
  appFault,
  changePartner,
  emptyOffer,
  keepOnRoster,
  cutsLine,
  cutsNote,
  fitCuts,
  markCut,
  meterValues,
  movesText,
  THEY_DID,
  THEY_WOULD,
  YOU_DID,
  overBy,
  ownGap,
  partnerHidden,
  partnerWord,
  offerEmpty,
  offerPositions,
  playersById,
  proposeOff,
  toggleOffer,
  tradeClosedReason,
  tradeHeaderLine,
  tradeLines,
  tradeOffer,
  tradeOpenNote,
  type OfferDraft,
  type TradeLine,
  type TradeSide,
} from "./trade";
import { offerSide, ownMeter, partnerLine, tradeTable, valueMeter } from "./tradeDom";
import { boxView, bracketTable, bracketView, championBlock, drawBracketLinks, hubDivisionTable, hubSeedsTable, myScheduleTable, pictureTable, progressBar, standingsTable, teamsTable, weekResultsTable, weekScheduleTable } from "./seasonDom";
import { coversText, LEADER_VIEWS, leaderRows, rosterCovers, rosterSay, statsState, type StatsState } from "./stats";
import { leadersTable, rosterStatsTable } from "./statsDom";
import { MotionError, parseMotion, parseTemplates, type Motion, type Templates } from "./templates";
import { isSentence,
  callsLine,
  callsParts,
  catalogLabels,
  clockText,
  eventLine,
  eventLineRefs,
  requestEventLineRefs,
  continueText,
  nextText,
  other,
  penaltyChoiceText,
  penaltyTextRefs,
  periodText,
  plainText,
  playResultRefs,
  playResultText,
  playTextRefs,
  reasonText,
  resultLine,
  sideText,
  situationText,
  tempoText,
  textSegs,
  yardLineText,
  type CallPart,
  type PlayerText,
  type RefText,
  playerRef,
  type TextCtx,
} from "./text";
import { at as atKeys, timeline, type Timeline, type TimelineCtx } from "./timeline";
import { callingFrame, glide, publicLineupFrame, type PublicCall } from "./presnap";

/** The coach couldn't play the rest of his game: it stays where he left it. */
const GAME_NOT_FINISHED = "Your game couldn't be finished. It is still in progress where you stopped.";
/** The season actions that change the franchise or leave it: they wait for the save of a training, a depth change or a roster move to settle. */
const WAITS_FOR_SAVE = /^(hubPlay|hubSim|hubTrades|hubOffice|officeFree|moveSign|fCut|moveDo|franchiseExit|start|frFinishGame|fPick|fMoveUp|fAutomatic|guyPick:.*|guyDrill:.*)$/;
/** Line-ups shown before the snap with no input (calling screen pass U1). */
const PUBLIC_CALLS: ReadonlySet<string> = new Set(["punt", "fieldGoal", "extraPoint", "kneel", "spike"]);
import { cardArt, cardScreen as cardKind, cardSvg, personnelLine } from "./cards";
import { automaticText, depthText, gameHurtLines, hurtOf, hurtText, injuryDetail, injuryLines, movedText, offerHurtText, ORDER_LOADING, orderKeys, orderNote, orderTagAt, qbHurtLine, qbHurtWords, rosterNote, SNAPS_HELP, snapsCell, snapsLine, STAMINA_HELP, unseenNotices, withoutOwnQb, type Named, type OrderKeys, type QbLineFor } from "./lineup";
import { candidateText, creditText, defaultDrill, distanceText, drilledText, drillRows, firstStarPlay, guyFacts, guyHead, hubGuy, keepTradedAway, pickBlock, pickClosed, rosterPickText, seasonLineText, suggestions, surname, tradeWarning, trainingOff, weekLines } from "./training";
import {
  cutLines,
  cutOff,
  cutSheetScreen,
  FREE_LOADING,
  FREE_SORT_LABEL,
  FREE_SORTS,
  FREE_TABS,
  freeAgentsScreen,
  freeCardScreen,
  freeLines,
  hubOffice,
  leagueOnly,
  moveFault,
  moveDone,
  moveOff,
  moveSave,
  movesClosed,
  noFreeText,
  officeScreen,
  rosterCount,
  savedMovesOn,
  savedOrder,
  sentence,
  sheetOff,
  signAsks,
  signingsClosed,
  signLines,
  signRow,
  roomNeeded,
  markedText,
  tradeWhoLines,
  tradeWhoText,
  whoGoesLine,
  whoGoesScreen,
  whoLines,
  type FreeLine,
  type MoveWords,
  type MyTeam,
  type WhoLine,
} from "./office";
import { freeTable, whoTable } from "./officeDom";
import { NEW_FRANCHISE_OFFICE } from "./officeSettings";
import { fitPlayerCards, lineOrNone, playerCard, rosterSeason, seasonPart, type NoLine, type PlayerCardModel, type SeasonPart, type SeasonReply } from "./playerCard";
import { NO_PLAY_STAT, overallRating, playLines } from "./ratings";
import { lineScore, NO_MOMENT, playMoment, standoutOf, type Moment } from "./moments";
import { shortResult, type ResultCtx } from "./resulttag";
import { fitDenseTable, fitFranchiseTable, franchiseRule, tableOver } from "./denseTable";
import { fitPhoneTitles, fitTabs } from "./phoneFit";
import { faceoffBand, fitFaceoffBand, fitFaceoffNames, lineScoreTable, nameCode, PHONE_FACEOFF, type FaceoffFit, taleOfTape, COUNT_UP_MS, type FaceoffTeam, type Side } from "./faceoff";
import { matchupIntro, pauseRunning, playAll } from "./intro";
import { BUG_MOTION, DASHBOARD, MENU_ENTER, SEASON_LAYOUT, TRADE_LAYOUT, EASE, ease, COLOR, darkTier, DUR, fieldInk, isRoad, matchupInk, matchupSwatches, placeOf, setTeamColors, setTeamPlaces, slotOf, teamInk, type MatchupSwatches, type TeamInk } from "./tokens";
import { sideGlyphSvg } from "./marks";
import { fitWpChart, newWpHold, wpKeyTarget, wpSectionFor, type WpGame, type WpHold } from "./wpchart";
import { asWpQuickPush, wpFranchiseAnswer, wpReadRequest } from "./wpWire";
import { regionsHidden, uiMode } from "./mode";
import { fitBar, newFirstDown, playEnd, playStood, TOP_BAR_FIT_STEPS } from "./topbar";
import { Flights, resume } from "./flights";
import { whenCanvasFontsReady } from "./fonts";
import { boardBox, clipInk, clipSvg, CLIPBOARD, cursorArrowSvg, diagramFit, markerGlyphSvg, sheetColumns, wordmarkFitPx, type ClipDevice, type ClipForm, type DiagramFit } from "./clipboard";
import { PEEK_WAIT_MS, PEEK_TEAMS_ONLY, splashFrame, SplashLoop, wordmarkOneLine } from "./splash";
import type { SplashCall } from "./splashSim";

/**
 * Controls' touch table on a phone in touch mode (phone layout spec, Chunk 5 rulings, R20 c, word for
 * word): what to do, then the touch for it.
 */
export const TOUCH_CONTROLS: readonly (readonly [string, string])[] = [
  ["Pick a row", "Tap it"],
  ["Preview a call", "Hold its row to see it on the field. Lift to call it, slide off to cancel"],
  ["Why", "Tap Why on the calling screen for the coordinator's reasons"],
  ["Go back", "Tap Close or Back, or use your phone's back gesture or button"],
  ["Pause", "Tap Menu at the top right"],
  ["Last play, details, replay", "Tap the Last play lines, or the Last play button at the top right"],
  ["Skip a play or change its speed", "Tap Skip or Speed at the bottom while the play runs"],
  ["Take the defense back", "Tap Take over while their drive plays out"],
  ["Player card", "Tap a player on the field. Previous and Next, or a swipe on the card, page it"],
  ["Replay", "Play, step or jump with the buttons; drag or tap the bar; Paths at the top draws each player's path"],
  ["Game log", "Scroll it with a finger"],
  ["Matchup intro", "Tap anywhere to skip it"],
];

/**
 * Controls' key table, in order. The last four are the replay keys (docs/specs/m2-hide-paths-replay-toggle.md,
 * Open question 4, Joseph 2026-12-14): R, , . and < > from the play scrubber (PS11) and P from the Paths toggle,
 * so a player can find P without the legend.
 */
export const CONTROL_KEYS: readonly (readonly [string, string])[] = [
  ["1-7", "Pick the numbered row. On Home, 1-3 and 5 preview a call (Enter calls it); 4 and T act at once"],
  ["Esc, Backspace", "Close or go back one screen. On the first call screen and the franchise hub, open the menu"],
  ["T", "Timeout (first screen only)"],
  ["W", "Why: coordinator's reasons for the picks; W or Esc closes it"],
  ["D", "Last play details"],
  ["Space, Enter", "Continue; during the animation, skip to the end"],
  ["S", "Next animation speed (during the animation)"],
  ["A", "Defense: Auto or Played"],
  ["Arrows", "Move the highlight; Enter picks it. Left and right page player cards"],
  ["Arrows", "On play cards, move across and down the grid"],
  ["M", "Player card for each mark in turn; Esc or Enter closes it"],
  ["L", "Game log (drives and plays); L or Esc closes it"],
  ["Space", "Continue a dead ball"],
  ["R", "Replay the last play; R again pauses it"],
  [", .", "Step the replay back or forward"],
  ["< >", "Jump the replay to the previous or next marker"],
  ["P", "Paths: draw each player's path in the replay, on or off"],
];

/** E6 (docs/DATA.md, License and attribution): the credit the injury and snap numbers' license asks for. */
export const DATA_CREDIT = "Injury and snap numbers are based on data from NFL NextGenStats via nflverse (2016 to 2022) and FTN Data via nflverse (2023). License: CC-BY-SA 4.0.";

/** Menu-mode screens with rows only: the frame is at most 640 px wide (main menu spec). */
/** The draft bug's fit steps on a phone (fitDraftBug; styles.css .bug-1 to .bug-6). */
const DRAFT_BUG_STEPS = 6;
/** Rows screens that go side by side on a sideways phone, title left and rows right (phone layout spec, Every screen). */
const SPLIT_MENU_SCREENS: ReadonlySet<string> = new Set(["franchise", "franchiseReplace", "franchiseSaveError", "franchiseNew", "franchiseRoute", "franchiseTeam", "moveSheet"]);
/** Titles that read as sentences stay out of caps. */
function markSentences(root: HTMLElement): void {
  for (const t of root.querySelectorAll<HTMLElement>("h1, h2")) t.classList.toggle("sentence", isSentence(t.textContent ?? ""));
}

const NARROW_MENU_SCREENS: ReadonlySet<string> = new Set(["settings", "gamePace", "pickGuy", "guy", "controls", "saveError", "simError", "franchise", "franchiseReplace", "franchiseSaveError", "franchiseNew", "franchiseRoute", "office", "moveSheet"]);
/** How soon after a move a second press of its key is still the same press (leftoverCut). */
const SECOND_PRESS_MS = 500;
/** The rows that make a move or start a cut, and the trade screen's once Who goes has closed on it: the tap that opened (or closed) the screen before can have a second one behind it (movePress). */
const MOVE_ROWS: ReadonlySet<string> = new Set(["moveSign", "moveDo", "fCut", "tradePropose", "tradeCuts", "tradeToggle", "tradeSide", "tradeUnit", "tradePartner"]);
/** F3's storage line (docs/specs/m4-franchise-screens.md): shown once, Start stays on. */
const FRANCHISE_STORAGE_BLOCKED = "This franchise can't be saved in this browser window. It lasts until you close the page.";
const STORAGE_BLOCKED = "This game can't be saved in this browser window.";
/** The stacked call sheet's one-time help (phone layout spec, Layout, Stacked). */
/** The most of a phone's Why sheet its heading and tabs hold while the reasons scroll. */
const WHY_HEAD_MOST = 0.35;
/** A finger down this soon after a scroll stops the scroll, and calls nothing. */
const SCROLL_STOP_MS = 120;
const DEFENSE_PLAYED = "Defense: Played. You have it from the next dead ball.";
const TOUCH_HELP = "Hold a row to see it on the field. Lift to call it, slide off to cancel.";
/** Statuses the calling screen can show (crumbStatusTexts holds room for them in short mode). */
const AUTO_FAILED = "Auto defense couldn't make this call. Make it yourself.";
/** Defense on Auto (docs/specs/m2-auto-defense.md, Pace): the time to take over before a call or a line-up is answered, at every speed. */
const AUTO_WAIT_MS = 400;
const PICK_REFUSED = "That call isn't allowed now.";
const COPY_BLOCKED = "Couldn't copy: the browser blocked the clipboard.";
const SAVE_FAILED = "Your last game couldn't be saved. Continue resumes the last save that was written.";
/** Start a new game over a save that can't be resumed, when keeping the old one failed. */
const SAVE_NOT_KEPT = "Couldn't keep your old save, so no new game was started. It's still here.";

/** A menu row as displayed: its reason already in words. */
/** What scrolls by itself in a desktop frame: its content, the key table in the Controls dock, or the title column of Back up and Load confirm. */
const FRAME_SCROLL = ".sf-body, .sf-keys, .sf-head[tabindex]";

/** The man whose player card is drawn inside `root`, or null with none. */
const cardMan = (root: HTMLElement): string | null => root.querySelector("[data-player]")?.getAttribute("data-player") ?? null;
/** Whether a rebuild of `root` put another man's card where `was`'s stood. */
const paged = (root: HTMLElement, was: string | null): boolean => was !== null && cardMan(root) !== null && cardMan(root) !== was;

interface FrameScroll {
  readonly screen: unknown;
  readonly body: number;
  readonly dock: number;
  readonly selShown: boolean;
  readonly focused: boolean;
}

type MenuRow = Omit<Row, "reason"> & { readonly reason?: string };

type Overlay =
  | { readonly id: "title" }
  | { readonly id: "pregame" }
  | { readonly id: "roster"; readonly team: Team; unit: Unit; sel: number }
  | { readonly id: "card"; readonly ids: readonly string[]; index: number }
  | { readonly id: "ratingDetail"; readonly playerId: string }
  | { readonly id: "game" }
  | { readonly id: "pause" }
  | { readonly id: "settings" }
  | { readonly id: "gamePace" }
  | { readonly id: "simAhead" }
  | { readonly id: "controls" }
  | { readonly id: "details" }
  | { readonly id: "box"; tab: BoxTab }
  | { readonly id: "notice"; readonly title: string; readonly lines: readonly string[]; readonly done: () => void }
  | { readonly id: "halftime"; readonly done: () => void }
  | { readonly id: "end" }
  | { readonly id: "saveError"; readonly reason: "older" | "damaged" }
  | { readonly id: "simError"; readonly info: SimErrorInfo; readonly franchise?: boolean }
  // Franchise mode, slice 1 (docs/specs/m4-franchise-screens.md F2 to F4) and the route slice 2 builds on.
  | { readonly id: "franchise" }
  | { readonly id: "franchiseReplace" }
  | { readonly id: "franchiseSaveError"; readonly reason: "unknownVersion" | "damaged"; readonly message: string }
  | { readonly id: "franchiseNew"; readonly f: NewFranchise }
  | { readonly id: "franchiseTeam"; readonly f: NewFranchise; sel: number }
  | { readonly id: "franchiseRoute"; readonly phase: "draft" | "season" }
  // Back up and Load confirm (docs/specs/m4-save-backup-design.md; backupFlow.ts).
  | BackupOverlay
  // Slice 2 (F5 to F6, F9): the draft room (and its Picks in beat), the draft menu, its confirm and log,
  // Compare teams, the recap, a franchise roster and its player card. The room's state is fr.room.
  | { readonly id: "draft" }
  | { readonly id: "draftMenu" }
  | { readonly id: "draftAutoConfirm" }
  | { readonly id: "draftLog"; mine: boolean; sel: number }
  | { readonly id: "compare"; sort: number; sel: number; /** A phone's tap has picked a team: the comparison leads. */ picked?: boolean; readonly teamId: TeamId | null }
  | { readonly id: "draftRecap" }
  | { readonly id: "fRoster"; readonly teamId: TeamId; unit: number; sel: number; summary: FranchiseTeamSummary | null; facts?: RosterFacts; readonly pick?: boolean; /** V: his season stats in place of his ratings. */ stats?: boolean; /** The team's season stats, once the worker answers. */ season?: TeamSeasonStats; /** From Leaders: the man the cursor goes to when the roster is in. */ want?: string; /** From Leaders, until the season stats come in: the man, and where the screen was scrolled to show him (null before it is drawn). */ found?: { readonly id: string; scroll: number | null } }
  | { readonly id: "fCard"; players: readonly PlayerView[]; index: number; readonly teamId: TeamId }
  // Slice 3 (F7, F7m, F8, F11, F12): the hub, the Franchise menu, League, week results, the champion and
  // a franchise game's box score. The season's data is fr.season.
  | { readonly id: "hub" }
  | { readonly id: "franchiseMenu" }
  // `scroll`: where Leaders was when it opened a team, for the way back.
  | { readonly id: "league"; tab: number; readonly views: number[]; sel: number; week: number; scroll?: number }
  | { readonly id: "weekResults"; sel: number }
  | { readonly id: "champion" }
  // Your guy (docs/specs/m5-your-guy-design.md): the pick, and his screen. Both read fr.season.training.
  | { readonly id: "pickGuy" }
  | { readonly id: "guy" }
  | { readonly id: "fBox"; readonly result: SeasonResult }
  // Slice 4 (F10): the trade screen and its partner list over it.
  | { readonly id: "trade"; readonly t: TradeFront }
  | { readonly id: "tradePartner"; sel: number; readonly t: TradeFront }
  // M6 A (docs/specs/m6a-screens-build.md): Front office, the free agents (`players`: null while asked), a free agent's card, who goes for him, and the sheet of a cut, or of a cut and a signing.
  | { readonly id: "office" }
  | { readonly id: "freeAgents"; tab: number; sort: number; sel: number; players: readonly FreeAgent[] | null; failed: boolean }
  | { readonly id: "faCard"; players: readonly FreeAgent[]; index: number; preview: MovePreview | null; previewId: number }
  | { readonly id: "whoGoes"; readonly sign: FreeAgent; sel: number; readonly trade?: undefined }
  // The trade screen's Who goes: `at` when it opened, `last` the man last marked or kept, and when.
  | { readonly id: "whoGoes"; readonly trade: TradeFront; sel: number; readonly at: number; last?: { readonly id: string; readonly at: number } }
  | { readonly id: "moveSheet"; readonly cut: PlayerView; readonly sign: FreeAgent | null; preview: MovePreview | null; previewId: number };

/** The screens where Esc opens a menu (Pause, Draft menu, Franchise menu) instead of closing one. */
const ESC_OPENS: ReadonlySet<Overlay["id"]> = new Set<Overlay["id"]>(["game", "halftime", "draft", "draftRecap", "hub", "weekResults"]);

/** F10 while the trade screen is open: the offer as built, both rosters and the worker's latest replies. */
interface TradeFront {
  offer: OfferDraft;
  /** The focused roster: Enter, U and the highlight act on it. */
  side: TradeSide;
  /** Per side: the unit shown (TRADE_UNITS index), the highlighted line, the list's scroll. */
  readonly unit: Record<TradeSide, number>;
  readonly sel: Record<TradeSide, number>;
  readonly scroll: Record<TradeSide, number>;
  /**
   * The row a pointer just picked, by id, and where its top sat on screen: redraws keep it there, so a
   * second tap lands on the same player. `page` and `list` are its scrollers' places as last left: any
   * other place means the player has scrolled, which ends it.
   */
  hold?: { readonly row: string; readonly top: number; readonly page: number; readonly list: number } | undefined;
  /** Where and when that pick was made (repeatPick). */
  pick?: { readonly x: number; readonly y: number; readonly at: number; readonly row: string };
  /** The teamSummary replies: each roster as it stands. */
  user: FranchiseTeamSummary | null;
  partner: FranchiseTeamSummary | null;
  /** M5: what the replies said about each roster beyond its summary. */
  facts?: { user?: RosterFacts; partner?: RosterFacts };
  /** The evaluateTrade reply for the offer as it stands: undefined while asked, null with nothing to ask (or no answer). */
  preview: TradePreview | OpinionTradePreview | null | undefined;
  /** The request id of the evaluateTrade whose reply is current; older replies are dropped. */
  previewId: number;
  /** The answer after Propose: it replaces the after lines until the offer next changes. */
  answer: { readonly answer: TradeAnswer; readonly partner: TeamId; /** What it did beside the swap (answerLines). */ readonly extra?: readonly string[] } | null;
  /** proposeTrade is out: every key waits ("Waiting for the Comets..." after the client's slow mark). */
  waiting: boolean;
  /** FR18: the code of the no just given; what he does next is logged once. */
  afterNo: string | null;
  /** With roster moves on: the last reason the offer couldn't be made, as said, and the preview that says none. */
  saidOff?: string | null;
  quietId?: number;
}

/** The trade screen's status for a press made while an answer is out. */
const TRADE_WAITING = "Waiting for the answer...";
/** Whether a click is the second of a double click on the trade screen's last pick: the same point, within half a second. */
function repeatPick(last: TradeFront["pick"], e: MouseEvent): boolean {
  return last !== undefined && e.timeStamp - last.at <= 500 && Math.abs(e.clientX - last.x) <= 8 && Math.abs(e.clientY - last.y) <= 8;
}

/** Leaders' place in LEAGUE_TABS. */
const LEADERS_TAB = 4;
/** Roster's units in tab order, as LeagueFacts.units names them. */
const UNIT_KEYS = ["offense", "defense", "specialTeams"] as const;
/** F8's views per tab (V cycles them): Standings, Schedule; Bracket has one; Teams' V is the sort (TEAMS_SORTS); Leaders' five. */
const LEAGUE_VIEWS: readonly (readonly string[])[] = [["Division", "Conference", "Playoff picture"], ["My team", "By week"], ["Bracket"], TEAMS_SORTS.map((s) => TEAMS_SORT_LABEL[s]), LEADER_VIEWS.map((v) => v.name)];

/** F11 while it is open: the week's games as they were when the sim started, and each one's result as it lands. */
interface WeekRun {
  /** The regular-season week, or null in the playoffs. */
  readonly week: number | null;
  /** The round's name in the playoffs. */
  readonly round: string | null;
  /** Your game first, then schedule order. */
  readonly games: readonly WeekGame[];
  readonly results: Map<string, SeasonResult>;
  /** Games still to sim, in order; one simGame is out at a time (`running`). */
  queue: string[];
  running: string | null;
  readonly failed: Set<string>;
  /** The training week it settles (the playoffs' rounds have one too), for the lines about his guy. */
  readonly trainingWeek: number | null;
  /** Every game is final, or the run stopped on a failure. */
  done: boolean;
  /** The Franchise menu is open over week results: no new simGame goes out until it closes (Save and exit saves what is final). */
  held?: boolean;
}

/** The season while a franchise past its draft is open (slice 3): the worker's latest replies. */
interface SeasonFront {
  /** An offer whose trade couldn't be saved after he left the trade screen: Trades opens on it. */
  tradeKept?: TradeFront;
  view: SeasonView | null;
  standings: Standings | null;
  bracket: Bracket | null;
  summaries: readonly FranchiseTeamSummary[] | null;
  /** The league's leaders, from League's first opening on. */
  leaders?: LeagueLeaders;
  teams: FranchiseTeam[];
  /** W4's peek at the game in progress: undefined while asked, null with none. */
  peek: FranchiseGamePeek | null | undefined;
  /** F11 while a week runs or its results are on screen. */
  week: WeekRun | null;
  /** F13: Pregame and the game in a franchise, from Play this game until Final's Continue. */
  play: FranchisePlay | null;
  /** F13: Final's Continue is waiting for the season's replies to open the rest of this game's week (F11). */
  afterGame: string | null;
  /** The worker's training view (docs/specs/m5-your-guy-design.md); null until it answers. */
  training: TrainingView | null;
  /** Start the season was just picked: Pick your guy opens over the hub once the training view is in. */
  offerPick: boolean;
  /** M6 A: the user's team as last asked for (askMine), only in a franchise with roster moves. */
  mine?: MyTeam;
  /** A pick, a drill, a depth change or a roster move whose save isn't settled yet; undefined with none. */
  saveHold?: SaveHold | undefined;
}

/** What a held save's screens say while it is out and when it fails. */
const TRAINING_SAVE = { waiting: "Saving the training.", failed: "Couldn't save the training." } as const;
const ORDER_SAVE = { waiting: "Saving the order.", failed: "Couldn't save the order." } as const;

interface MovedOn {
  readonly list: Overlay;
  readonly from: string;
  readonly to: string | undefined;
}

const TRADE_SAVE = { waiting: "Still working on the trade.", failed: "Couldn't save. The trade wasn't made." } as const;

/** While a pick, a drill, a depth change or a roster move is being saved, the season screens' other actions wait, so a failed save undoes only that change. */
interface SaveHold {
  readonly words: { readonly waiting: string; readonly failed: string };
  /** The man Move up was pressed on. */
  readonly mover?: string;
  /** A roster move: the list it went back to, the man the highlight was on and the man it went to. */
  moved?: MovedOn;
  /** A roster move, or a trade in a franchise with them: his team before it. */
  team?: MyTeam;
  /** A trade: its screen as it was when he proposed. */
  trade?: { readonly t: TradeFront; readonly was: Pick<TradeFront, "offer" | "side" | "sel" | "user" | "partner"> & { readonly facts?: TradeFront["facts"] } };
  /** The stored record it was made on: what a failed save goes back to. */
  readonly before: FranchiseFront["record"];
  /** The last action pressed meanwhile, or every Move up: they run once the save is written, and are dropped if it fails. */
  next: readonly { readonly top: Overlay; readonly action: string }[];
}

/** F13 while Pregame or the user's franchise game is open. */
interface FranchisePlay {
  readonly game: WeekGame;
  readonly human: Team;
  /** A game in progress: Start resumes it (startUserGame replays its log), and Finish it for me is offered. */
  readonly resume: boolean;
  /** Both teams' teamSummary replies, by team id; the matchup is built when both are in. */
  readonly summaries: Map<TeamId, FranchiseTeamSummary>;
  matchup: Matchup | null;
  /** startUserGame is out: Start waits. */
  starting: boolean;
  /** When Finish it for me last asked (FINISH_GAME_ASK), while its question is on the status line; else null. */
  finishAskedAt: number | null;
  /** Its simGame is out: nothing on Pregame starts or leaves. */
  finishing?: boolean;
  /** The handed-in result, once the game is final. */
  result: SeasonResult | null;
  /** startUserGame's reply, held while both rosters are asked again (starting trains the week); `left` replies are out. */
  started?: { readonly res: Extract<FranchiseReply, { op: "userGame" }>; left: number } | undefined;
}

/** The draft room while it is open (F5, F5b): the worker's latest view and what the screen shows of it. */
interface DraftRoom {
  view: DraftView | null;
  /** The league's teams (the teams reply for the franchise's seed): nicknames and colors. */
  teams: FranchiseTeam[];
  /** The autoPickPreview reply for the board as it stands; undefined while asked. */
  preview: AutoPickPreview | null | undefined;
  /** DRAFT_TABS index and the sort key: both keep their values between picks. */
  tab: number;
  sort: string;
  /** User-selected draft themes guiding auto-pick, auto-draft, and board fit cues. */
  themes: DraftThemeId[];
  /** The highlighted board row. */
  sel: number;
  /** Decision 6: the extra player the first Enter warned about; the next Enter drafts him. */
  armed: string | null;
  /** The status line until the next key (a guard, an off row's sentence, the drafted line). */
  note: string | null;
  /** A draft request is out: Enter and A wait. The name of the player being drafted, or "" for other requests. */
  busy: string | null;
  /** The Picks in beat (F5b) while it runs. */
  beat: Beat | null;
  /**
   * Auto-draft the rest (revision 3): "running" from the confirm to the recap, one runDraft out and
   * every input ignored. `autoPicks`: the user's picks left at the confirm, for the working line.
   */
  auto: "off" | "running";
  autoPicks?: number;
  /** setAutoDraft { on: true } has gone out for this confirm (advance sends it once nothing else is out). */
  autoSent?: boolean;
  /** Resumed with the save's autoDraft still on: turned off, and the board opens live with its line. */
  autoResumed?: boolean;
  /** The digest line written when the board went live. */
  digest: string;
  /** The board's scroll inside the sheet, kept across rebuilds. */
  scroll: number;
  /** The recap's league summaries (leagueSummaries), once asked. */
  recap: readonly FranchiseTeamSummary[] | null;
  /** The draft's pick count at the last save written to storage, for the save-failed line. */
  savedPick: number;
  /** A setTarget is out: T waits for its reply, so a second press never reads the old view. */
  targetOut: boolean;
  /** advance() was held back while a screen was open over the room: it runs when the room is on top again. */
  deferred: boolean;
  /** The board's form on a phone (fitPhoneBoard): 0 all of it, 1 no rank, 2 no Use, 3 two lines a row. */
  phoneBoard?: { readonly key: string; readonly form: number };
  /** On a phone, whether the highlighted player's sheet is up (a tap on his row opens it, another shuts it). */
  detailUp?: boolean;
  /** On phones or narrow/short desktop frames without the left tracker, whether the full Needs & Roster sheet is open. */
  needsUp?: boolean;
  /** The board's table as last built, reused while its view, tab, sort and columns hold (only the highlight moves). */
  cache: { readonly key: string; readonly view: DraftView; readonly table: HTMLElement; readonly rows: readonly HTMLElement[] } | null;
  /**
   * The fit steps measured after layout (F5 Responsive), for one window size and text size (`key`):
   * the tracker's 11 rows don't fit, so it becomes the one-line needs summary; the skills line would
   * cost the board a row under its floor, so it is left out.
   */
  fit: { readonly key: string; shortTracker: boolean; noSkills: boolean; done: boolean } | null;
  /** fitBoardWidth: rating columns dropped (`n`) so the table fits its sheet, for one window, text size, tab and target mark (`key`). */
  trim: { readonly key: string; n: number; done: boolean } | null;
  /** FR18: position-tab changes since the user's last pick, and whether the pick sent passed the extra-player guard. */
  tabChanges?: number;
  pickExtra?: boolean;
}

interface Beat {
  readonly picks: readonly DraftPickEntry[];
  shown: number;
  readonly step: number;
  paused: boolean;
  /** Paused because the draft menu opened over it: Resume restarts it. */
  menuPaused: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
  readonly then: () => void;
}

/** F3's choices while it is open: nothing is saved until Start the draft. */
interface NewFranchise {
  seed: number;
  /** The league's teams for `seed` (the worker's teams reply), null while asked. */
  teams: FranchiseTeam[] | null;
  team: FranchiseTeam | null;
  slot: DraftSlotChoice;
  /** The slotPicks reply for `slot` (W3), null while asked or for Random. */
  picks: readonly number[] | null;
  /** create was sent and hasn't answered. */
  building: boolean;
  /** The seed was redrawn on this screen: a team that drops out is named in the status line (FR23); on opening the fallback is silent (F3 row 1). */
  reseeded: boolean;
}

/**
 * What a franchise request was sent for. Each request carries an id the worker echoes on its reply
 * (or on the sim error that replaces it), so a reply finds its own intent and no other.
 */
type FrIntent = "backup" | "roomRefresh" | "probe" | "note" | "noteDraft" | "noteSeason" | "noteStandings" | "noteBracket" | "setupTeams" | "slotPicks" | "continue" | "create" | "createSave" | "roomView" | "roomTeams" | "roomPick" | "roomTarget" | "roomPreview" | "roomRun" | "roomAutoRun" | "roomSave" | "roomAuto" | "recapSummaries" | "rosterSummary" | "exitSave" | "seasonView" | "seasonStandings" | "seasonBracket" | "seasonTeams" | "seasonSummaries" | "seasonPeek" | "weekSim" | "weekSave" | "seasonExitSave" | "pregameTeam" | "gameTeam" | "gameStart" | "gameAnswer" | "gameSave" | "gameFinish" | "tradeUserSummary" | "tradePartnerSummary" | "tradeSummaries" | "tradePreview" | "tradePropose" | "tradeSave" | "training" | "trainPick" | "trainDrill" | "depthMove" | "depthAuto" | "heldSave" | "heldRevert" | "wpRead" | "rosterStats" | "seasonLeaders" | "cardStats" | "myTeam" | "freeAgents" | "movePreview" | "moveMade";

/** What the main menu and the franchise front door know about the stored franchise. */
interface FranchiseFront {
  /** The stored record: undefined until the save check resolves (and after a failed read, `unread`), null with none. */
  record: FranchiseRecord | null | undefined;
  stored: StoredFranchise | null;
  /** The records whose write failed: while `record` is one of them, memory is ahead of storage. */
  readonly unsaved: WeakSet<FranchiseRecord>;
  /** The quick game's save time (storage.quickSaveWrittenAt), for the opening highlight. */
  quickWrittenAt: string | null;
  /** The phase the worker's `opened` gave, and the replies read for the full note (F1). */
  phase: StoredFranchise["phase"] | null;
  facts: FranchiseNoteFacts;
  /** The stored franchise didn't load (loadError): F2 shows the save error. */
  loadError: { readonly reason: "unknownVersion" | "damaged"; readonly message: string } | null;
  /** Franchise data failed to load: the main menu's row is off with this reason. */
  off: string | null;
  /** The stored record couldn't be read: there may be a franchise, so none can be started over it. */
  unread: boolean;
  /** The last `opened` carried warnings: the hub (slice 3) says so once. */
  warnings: boolean;
  /** Loading dropped the log of the game in progress (another build's, H4) and it hasn't been started since: its start says so. */
  gameRestarted: boolean;
  /** Requests sent and not yet answered, by id. */
  intents: Map<number, FrIntent>;
  /** Who waits for a "backup" reply, by request id. */
  readonly asks: Map<number, { readonly resolve: (r: FranchiseReply) => void; readonly reject: (e: Error) => void }>;
  /** The last request id used. */
  lastId: number;
  league: LeagueFacts | null;
  /** The league's team count from the last teams reply, for the draft position while a new seed's teams load. */
  teamCount: number | null;
  /** F3 while it is open. */
  setup: NewFranchise | null;
  /** The draft room (slice 2) while a franchise in its draft is open. */
  room: DraftRoom | null;
  /** The season (slice 3) while a franchise past its draft is open. */
  season: SeasonFront | null;
}

/** A run: a stretch of Auto answers (docs/specs/m2-auto-defense.md, What shows). */
interface AutoRun {
  /** What the run's one live message says of each animated play. */
  readonly said: string[];
  /** The drive the run closed, for the end of that message: the other team's, or in a stretch either's. */
  drive: Drive | null;
  /** The request on hold before its answer is sent; `due`: its time came while the game did not show. */
  waiting: { timer: ReturnType<typeof setTimeout> | undefined; due: boolean } | null;
  /** The answer is out: the next step is its reply. */
  sent: boolean;
  /** Sim ahead: every request is the coach's until it is over. Absent on Defense on Auto's own run. */
  readonly stretch?: Stretch;
}

interface GameView {
  readonly matchup: Matchup;
  /** F13: a franchise game's id; answers and box scores go to the franchise session. Absent in quick play. */
  readonly franchise?: string;
  readonly human: Team;
  /** null until the opening toss is settled. */
  state: GameState | null;
  request: DecisionRequest | null;
  menu: MenuState | null;
  events: GameEvent[];
  lastPlay: PlayEvent | null;
  /** The live region's result line (with where things stand). */
  result: string;
  /** The Last play card's result line (U2): the result without the "Your ball, ..." tail, its team references marked (text.teamChip). */
  cardResult: RefText;
  /** Q1: the auto-advanced plays just before the last play (at most 2), for "Before that:". */
  before: PlayEvent[];
  /** Q1: the auto-advanced plays since the last decision the player saw. */
  autoChain: PlayEvent[];
  /** U5: the last answer sent was Earlier call (an answer error then says the call isn't allowed). */
  earlierSent?: boolean;
  /** The request in view is the first after resuming a save (Q1 never skips it). */
  firstAfterResume?: boolean;
  calls: string;
  /** The Last play card's event lines, team references marked (text.teamChip); the live region reads them through plainText. */
  eventLines: RefText[];
  why: string | null;
  save: SaveData | null;
  /** Possession of the frame on the field, for the flip at the next dead ball. */
  framePossession: Team | null;
  /** The pending play a penalty request already showed, so the commit doesn't animate it twice. */
  shownPending: string | null;
  /** Whether that showing started your side in its huddle (lastSame then): the answer to the request resets lastSame. */
  shownSame?: boolean;
  requestAt: number;
  /** The last call was Same call: your side starts in the huddle too (Pre-snap). */
  lastSame: boolean;
  /** Run-off seconds a request snapshot already showed, so the snap doesn't count them down again. */
  runoffShown: number;
  /** The drive in progress (the worker's step), for the situation plate's tracker; null when none is open. */
  drive: OpenDrive | null;
  /** Defense on Auto: the run in progress. */
  run?: AutoRun | null;
  /** The request Auto couldn't answer: the player's, whatever the setting. */
  autoFailed?: number;
  /** The drive summary: the other team's last drive that an Auto answer closed, until he answers a request himself. */
  driveSummary?: Drive | null;
  /** What the last stretch did (Sim ahead), in the drive summary's place until he answers a request himself. */
  simmed?: StretchSummary | null;
  /** M5: every injury and return of the game so far, for Details and the game log. */
  injuries?: InjuryNotice[];
  /** The ones the calling screen says now: those since the last call he made. `hurtShown`: a screen that waits has shown them, so the next play clears them. */
  hurt?: InjuryNotice[];
  hurtShown?: boolean;
  /** Your players out at kickoff, by id, as the hub had them when this game opened: nobody of theirs comes back during it. */
  outBefore?: ReadonlySet<string>;
  /** The play being said's own, in words for screen readers. */
  hurtWords?: string;
  /** What the last logged play was drawn with beyond its event: the save's replay hint (Decision 12, PH22). */
  replayHint?: SaveReplay;
  /** moment.periodEnd: the 1st or 3rd quarter just ended; the bug says "End 1st" and the plate shows the line score until the next snap. */
  periodEnd?: number | null;
  /**
   * A play of this step has committed (or its banner's sub line is up): the bug shows g.state, not
   * the answered request's pre-snap snapshot, which is stale from then until the next request.
   */
  committed?: boolean;
}

/**
 * One step of a game for onStep: quick play's `step` message, or a franchise `userGame` reply in the
 * same shape (F13), which carries no quick-play save and names its franchise game.
 */
type StepIn = Omit<Extract<FromWorker, { t: "step" }>, "t" | "save"> & { readonly t?: "step"; readonly save: SaveData | null; readonly franchise?: string; readonly injuries?: readonly InjuryNotice[] };

/** What the score bug showed at its last build: a change from it starts the bug's motion. */
interface BugShown {
  readonly seed: number;
  readonly score: { readonly home: number; readonly away: number };
  readonly ball: Team | null;
  readonly dd: string;
  readonly spot: string;
}

/** What the drive tracker showed at its last build, in % of its width. */
interface TrackerShown {
  readonly seed: number;
  readonly possession: Team;
  readonly los: number;
  readonly fd: number | null;
  readonly band: readonly [number, number] | null;
}

/** Where a menu's travelling highlight sat at the last build (or mid-slide, read just before a rebuild). */
interface HighlightShown {
  readonly screen: unknown;
  readonly label: string;
  readonly top: number;
  readonly height: number;
}

/** A tracker spot (yards from the attacking team's goal line) as a left offset: end zones are 10 of 120 yards each. */
const trackerX = (yards: number): number => ((10 + yards) / 120) * 100;

const POSITION_UNIT: Readonly<Record<Position, Unit>> = { QB: "Offense", RB: "Offense", WR: "Offense", TE: "Offense", OL: "Offense", DL: "Defense", LB: "Defense", CB: "Defense", S: "Defense", K: "Special teams", P: "Special teams" };
const POSITION_PLURAL: Readonly<Record<string, string>> = { QB: "QBs", RB: "RBs", WR: "WRs", TE: "TEs", OL: "offensive linemen", DL: "defensive linemen", LB: "linebackers", CB: "cornerbacks", S: "safeties", K: "kickers", P: "punters" };
const RATING_NAME: Readonly<Record<string, string>> = {
  speed: "Speed", strength: "Strength", agility: "Agility", awareness: "Awareness", throwPower: "Throw power", accuracy: "Accuracy", ballSecurity: "Ball security", elusiveness: "Elusiveness",
  hands: "Hands", routeRunning: "Route running", runBlock: "Run block", passBlock: "Pass block", passRush: "Pass rush", runStop: "Run stop", tackling: "Tackling", coverage: "Coverage", ballSkills: "Ball skills", kickPower: "Kick power", kickAccuracy: "Kick accuracy",
};

const randomSeed = (): number => Math.floor(Math.random() * 0xffffffff);

/** A key hint (hud.keyHint) and its label, and a value when the key has one (S Speed 1x). */
function keyHint(key: string, label: string, value?: string): HTMLElement {
  return h("span", { class: "chip" }, h("kbd", {}, key), h("span", { class: "chip-label" }, label), value === undefined ? null : h("span", { class: "chip-value" }, value));
}

/**
 * Continue's mini bug note (booth spec Decision 10): "swatch Lanterns 7, swatch Herons 10, 2nd 14:53",
 * each group kept on one line (the note wraps between groups), the swatches aria-hidden. type.note in
 * chalk at rest and selected: it states facts.
 */
function bugNote(text: string, sw: MatchupSwatches): HTMLElement {
  const parts = text.split(", ");
  const el = h("span", { class: "note bug-note" });
  parts.forEach((p, i) => {
    if (i > 0) el.append(" ");
    el.append(h("span", { class: "bug-group" }, i === 0 ? swatch(sw.away, sw.roadInk) : i === 1 ? swatch(sw.home) : null, i < parts.length - 1 ? `${p},` : p));
  });
  return el;
}

/** A row without its note (a phone tile shows only a personnel line or an off reason under its label). */
/** The advised row's note as its tile's bottom line, with no brackets (a phone builds none). */
function pickTileNote(r: Parameters<typeof pickNote>[0]): HTMLElement {
  const n = pickNote(r);
  for (const p of n.querySelectorAll(".paren")) p.remove();
  n.classList.remove("note");
  n.classList.add("tile-sub");
  return n;
}

/** Whether the coordinator may have clock advice now: its rules are for the end of a half (sim recommend/clock.ts). */
function clockSoon(s: Pick<GameState, "period" | "clock">): boolean {
  return s.period >= CLOCK_LATE.period || (s.period === CLOCK_LATE.half && s.clock <= CLOCK_LATE.seconds);
}
const CLOCK_LATE = { period: 4, half: 2, seconds: 180 } as const;

function withoutNote<T extends { note?: string }>(r: T): T {
  if (r.note === undefined) return r;
  const out = { ...r };
  delete out.note;
  return out;
}

/**
 * The words for a draft request the worker refused because the board had moved past it (a player
 * just drafted, a pick that isn't the user's yet): the room says so and takes a fresh view. Null for
 * any other error: those are real failures and open the sim error screen.
 */
function recoverableDraftError(error: Extract<FranchiseReply, { op: "error" }>["error"]): string | null {
  switch (error.code) {
    case "alreadyDrafted":
      return "That player was just drafted. The board is up to date.";
    case "notOnClock":
      return "It isn't your pick yet.";
    case "illegalPick":
      return blockedSentence(error.rule, error.position);
    case "unknownPlayer":
      return "That player isn't in this draft.";
    case "draftComplete":
      return "The draft is over.";
    default:
      return null;
  }
}

/** Runs a one-shot CSS entrance again (the class is removed, the style flushed, the class put back). */
/**
 * The strip's fit steps (chunk 2 build rulings, R2; ui/phone.ts STRIP_FIT_STEPS), in order until it
 * fits: the side words visually hidden (still read), the side glyph hidden, the down at 22 px.
 */
function fitStrip(strip: HTMLElement, over: () => boolean = () => false): void {
  // R2's three steps, then R8's two (the side padding to 8 px, the strip to 100% text).
  const steps = [...STRIP_FIT_STEPS, ...STRIP_FIT_MORE];
  strip.classList.remove(...steps);
  for (const step of steps) {
    if (strip.scrollWidth <= strip.clientWidth && !over()) break;
    strip.classList.add(step);
  }
}

/** Replay mode's strip title, and its short form when the line is too narrow. */
const REPLAY_TITLE = { full: "Replay: last play", short: "Replay" } as const;

/**
 * Replay mode's strip line (docs/specs/m2-hide-paths-replay-toggle.md, Look, Phone strip fit): the
 * title reads "Replay" first, then the strip's own steps run. Paths and Done never hide.
 */
function fitReplayStrip(strip: HTMLElement): void {
  const title = strip.querySelector<HTMLElement>(".replay-title");
  const over = (): boolean => title !== null && title.scrollWidth > title.clientWidth;
  strip.classList.remove(...STRIP_FIT_STEPS, ...STRIP_FIT_MORE);
  if (title !== null) title.textContent = REPLAY_TITLE.full;
  if (title !== null && (over() || strip.scrollWidth > strip.clientWidth)) title.textContent = REPLAY_TITLE.short;
  fitStrip(strip, over);
}

/**
 * The main menu's wordmark (clipboard spec revisions 2 and 2.1, CL40): 44 px, on one line only where
 * "CLIPBOARD FOOTBALL" fits its column, else two. `fitted` (a sideways phone, or an upright one at fit
 * step 3): one line at the largest whole px from 44 down to 28 that fits (--wordmark-size on the
 * frame); if even 28 doesn't, 44 px on two lines. Otherwise --wordmark-size is cleared.
 */
function fitWordmark(frame: HTMLElement, fitted = false): void {
  const wm = frame.querySelector<HTMLElement>(".wordmark");
  // An empty value removes the property (CSSOM setProperty).
  frame.style.setProperty("--wordmark-size", "");
  if (wm === null) return;
  wm.classList.add("one-line");
  if (wordmarkOneLine(wm.scrollWidth, wm.clientWidth)) return;
  const px = fitted ? wordmarkFitPx(wm.scrollWidth, wm.clientWidth) : null;
  if (px === null) wm.classList.remove("one-line");
  else frame.style.setProperty("--wordmark-size", `${px}px`);
}

function restartAnimation(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

/**
 * The field's view in yards changed between two layouts: the yards it shows, or where its view starts
 * (the animator's viewYards and viewOffset). Cameras are in yards, so a new scale alone (a height-bound
 * short window growing or shrinking, still 50 yards) leaves every camera right.
 */
function viewChanged(a: Layout | undefined, b: Layout): boolean {
  if (a === undefined) return true;
  const yards = (l: Layout): number => (l.view === undefined || l.s <= 0 ? l.visibleYards : l.view.height / l.s);
  const offset = (l: Layout): number => (l.view === undefined || l.s <= 0 ? 0 : l.view.top / l.s);
  return Math.abs(yards(a) - yards(b)) > 1e-9 || Math.abs(offset(a) - offset(b)) > 1e-9;
}

/**
 * A tap target that opens a view: a press and a release on this element open it, as does a click no
 * pointer made (Enter or Space, assistive tech; the rule of click.ts clickPicks). A browser's click that follows
 * a tap on a tile lands on whatever the next screen put under the finger (the Last play line, when a
 * short side column shows it there), so a click with no press on this element opens nothing; a
 * release off the element (a slide away) opens nothing either.
 */
/** The seconds a run-off took off the clock before the next snap: the two-minute warning can cut the drawn ones short, and a new period starts full. */
function ranOff(ev: Extract<GameEvent, { t: "runoff" }>): number {
  return ev.after.period === ev.before.period ? ev.before.clock - ev.after.clock : 0;
}

/**
 * What the live path gives timeline() for the last play of a step (onStep's loop and showPending,
 * mirrored): the save's replay hint (Decision 12, PH22). Read before the loop changes `g`. Null: the
 * step holds no play, and the hint the save had stands.
 */
function drawnLastPlay(g: Pick<GameView, "state" | "runoffShown" | "shownPending" | "shownSame" | "lastSame">, events: readonly GameEvent[], playsBefore: number): SaveReplay | null {
  let prev = g.state;
  let runoff = 0;
  let shownRunoff = g.runoffShown;
  let shownPending = g.shownPending;
  let plays = playsBefore;
  let out: SaveReplay | null = null;
  for (const ev of events) {
    if (ev.t === "runoff") runoff += ranOff(ev);
    if (ev.t !== "play") continue;
    plays++;
    // Shown already while a request was pending: that showing (showPending) is the drawing kept.
    const pending = shownPending === pendingKey(ev.play);
    const kick = prev?.trySpots?.kick;
    // The showing drew from the state it had then (its clock before any run-off since).
    const clock = pending && prev !== null && prev.clock !== ev.before.clock ? { clock: prev.clock } : {};
    out = { plays, runoffSeconds: pending ? 0 : Math.max(0, runoff - shownRunoff), ...(kick === undefined ? {} : { tryKickSpot: kick }), ownStart: (pending ? (g.shownSame ?? g.lastSame) : g.lastSame) ? "huddle" : "lined", pending, ...clock };
    shownRunoff = 0;
    shownPending = null;
    runoff = 0;
    prev = { ...prev, ...ev.after } as GameState;
  }
  return out;
}

/** The save with the UI's replay hint, or without one. */
function withReplay(save: SaveData, hint: SaveReplay | undefined): SaveData {
  const { replay: _old, ...rest } = save;
  void _old;
  return hint === undefined ? rest : { ...rest, replay: hint };
}

/**
 * The play event a request's showing draws (showPending): the ruled play from the state before it,
 * nothing enforced yet. `after` is `before` itself, which is how the short result knows it's pending
 * (pending.ts isPendingShowing) and takes its score facts from the play, not the unmoved score.
 */
function pendingEvent(s: PlayEvent["before"], req: PendingPlay): PlayEvent {
  const before = { period: s.period, clock: s.clock, phase: s.phase, possession: s.possession, spot: s.spot, down: s.down, distance: s.distance, goalToGo: s.goalToGo, score: s.score, timeouts: s.timeouts, clockRunning: s.clockRunning, safetyKick: s.safetyKick };
  return { t: "play", before, offense: req.offenseCall, defense: req.defenseCall, play: req.play, penalty: null, runoffTimeout: false, after: before };
}

/** The standout plate's player when (x, y) is on the plate drawn, else null. */
function plateAt(plate: FrameDrawn["plate"] | undefined, x: number, y: number): string | null {
  return plate !== null && plate !== undefined && x >= plate.box.x0 && x <= plate.box.x1 && y >= plate.box.y0 && y <= plate.box.y1 ? plate.player : null;
}

/** Two drawings of a play agree from the set on: every mark and the ball, every 50 ms of the span. */
function sameFromSet(a: Timeline, b: Timeline): boolean {
  if (a.total - a.setAt !== b.total - b.setAt || a.marks.length !== b.marks.length) return false;
  const near = (p: { x: number; y: number }, q: { x: number; y: number }): boolean => Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6;
  for (let d = 0; a.setAt + d <= a.total; d += 50) {
    if (!near(atKeys(a.ball, a.setAt + d), atKeys(b.ball, b.setAt + d))) return false;
    for (const m of a.marks) {
      const o = b.marks.find((x) => x.playerId === m.playerId);
      if (o === undefined || !near(atKeys(m.keys, a.setAt + d), atKeys(o.keys, b.setAt + d))) return false;
    }
  }
  return true;
}

function opensOnPress(el: HTMLElement, open: () => void, spend: () => void): void {
  let pressed = false;
  el.addEventListener("pointerdown", (e: PointerEvent) => {
    pressed = e.button === 0;
    // A release anywhere ends the press, a mouse's off this element included (it gets no pointerup):
    // the window hears it after this element's own pointerup, then stops listening.
    if (!pressed || typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    const done = new AbortController();
    const clear = (): void => {
      pressed = false;
      done.abort();
    };
    window.addEventListener("pointerup", clear, { signal: done.signal });
    window.addEventListener("pointercancel", clear, { signal: done.signal });
  });
  el.addEventListener("pointercancel", () => (pressed = false));
  el.addEventListener("pointerup", (e: PointerEvent) => {
    const was = pressed;
    pressed = false;
    // A touch stays captured by the element it pressed: a release off it (a slide away) opens nothing.
    const r = el.getBoundingClientRect();
    if (was && e.button === 0 && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
      spend();
      open();
    }
  });
  el.addEventListener("click", (e: MouseEvent) => {
    // A pointer's click counts its presses (detail 1 or more); Enter, Space and assistive tech don't.
    if (!(e.detail >= 1)) open();
  });
}

/** A loop's teams as a key: the two sides' marker colors (clipInk), equal for the same pair of teams. */
function inkKey(ink: FieldInk): string {
  return JSON.stringify([ink.O.fill, ink.O.ring, ink.X.fill, ink.X.ring]);
}

/** The legend key, Esc Menu or Close button `el` is or sits in, outside an inert screen; else null. */
function legendButtonOf(el: unknown): HTMLElement | null {
  let b: HTMLElement | null = el instanceof HTMLElement ? el : null;
  while (b !== null && !(b.tagName.toLowerCase() === "button" && (b.classList.contains("legend-key") || b.classList.contains("esc-menu") || b.classList.contains("close-btn")))) b = b.parentElement;
  for (let p = b; p !== null; p = p.parentElement) if (p.getAttribute("inert") !== null) return null;
  return b;
}

export class App {
  private readonly client: SimClient;
  private readonly animator: Animator;
  private ui: UiData | null = null;
  private templates: Templates | null = null;
  private motion: Motion | null = null;
  private labels: Record<string, string> = {};
  private stack: Overlay[] = [];
  private loading: { file: string; done: number; total: number } | null = { file: "", done: 0, total: 1 };
  private fatal: { readonly title: string; readonly lines: readonly string[] } | null = null;
  private settings: Settings = { ...DEFAULT_SETTINGS };
  private storage = true;
  private hasSave = false;
  /** The quick game's save couldn't be read at startup: there may be one (hasSave is false). */
  private saveUnread = false;
  /** The save check (storage, then the save) hasn't resolved yet: Continue says "checking". */
  private checking = true;
  /** The main menu's highlight follows Continue until the player moves or picks (spec decision 4). */
  private autoHighlight = true;
  /** A key moved the highlight: the next render scrolls the selected row into view (revealHighlight). */
  private revealPending = false;
  /** The screen (clickScreen) the last reveal ran on: a new screen reveals its highlighted row once. */
  private revealedScreen: unknown = undefined;
  /**
   * A key came after the pointer's last real move. Until the pointer moves again, a mouseenter is
   * not a hover: the reveal scroll (or a rebuild) slides rows under a resting cursor, and that must
   * not take the highlight back from the keys. Load confirm sets it too, when it opens, redraws or
   * sends him back to a row: a resting pointer must not turn Enter into Replace.
   */
  private keyedSinceMove = false;
  /** Where the pointer was at its last pointermove (pointerMoved). */
  private pointerAt: { readonly x: number; readonly y: number } | null = null;
  /** The last settings write was stored; false: Settings says they last for this page. */
  private settingsStored = true;
  /** The last save write failed (storage works, the write didn't): the main menu says so once. */
  private saveFailed = false;
  /** The main menu's play diagram, kept across renders and redrawn only when its key changes. */
  private readonly menuArt: HTMLCanvasElement;
  private menuArtKey = "";
  private readonly splashLoop = new SplashLoop();
  private readonly canvas2d: boolean;
  /**
   * What the stored save holds (the worker's savePeek, booth spec Decision 11): undefined while the
   * answer is awaited, null when the save can't be read (or there is none).
   */
  private peek: SavePeek | null | undefined = undefined;
  /** The menu has waited PEEK_WAIT_MS for the peek and starts its loop neutral (Decision 12). */
  private peekWaitOver = false;
  /** The latest wait's id, so an older wait's timer can't end a newer one. */
  private peekWaitId = 0;
  /** The play on the clipboard's sheet at the last fit (fitClipboard), or null: hidden. */
  private menuDiagram: DiagramFit | null = null;
  /** The clip has shut: the main menu's rows have shown in this app load (spec Entrance; open until then). */
  private clipShut = false;
  /** The marker colors for the save peek the loop was last given (clipInk), so the key can name the loop's teams. */
  private menuInk: { readonly peek: SavePeek; readonly ink: FieldInk } | null = null;
  /** The diagram key's teams: the loop's offense and the save it shows (null: neutral, the key empty). */
  private menuKey: { readonly offense: Team; readonly peek: SavePeek; readonly ink: FieldInk } | null = null;
  /** Whether the Controls screen last drawn led with the touch table (controlsFollowInput). */
  private controlsTouch: boolean | undefined;
  private storageWarning: string | null = null;
  private leagueSeed = 2026;
  private seed = randomSeed();
  private human: Team = "home";
  private matchup: Matchup | null = null;
  /** A rematch asked the worker for a matchup: start the game as soon as it answers. */
  private startOnMatchup = false;
  private game: GameView | null = null;
  private animating = false;
  /** A franchise game's open card: its team's season lines, the request it waits for, and its reply. `over`: the worker's game had ended when it answered. */
  private cardSeason: { readonly teamId: TeamId; readonly id: number; reply: SeasonReply | "failed" | null; over: boolean } | null = null;
  /** Q1: the app answered Continue itself and the next play hasn't started: the calling screen stays hidden. */
  private autoAdvancing = false;
  /** Q1: the next play to animate was auto-advanced (the rail says "This play (auto)"). */
  private autoPlay = false;
  /** Home, the calling screen's first screen, and the coordinator's advice on it (home.ts). Absent on an App made without its constructor. */
  private readonly home?: HomeAdvice = new HomeAdvice();
  /** U1: the calling screen's field board, kept across renders; its layout when shown, else null. */
  private readonly board: HTMLCanvasElement;
  private boardShown: BoardLayout | null = null;
  private boardView: View | null = null;
  /** The standout plate the board drew last (a hover on it opens his card, as his mark does), board px; null with none. */
  private boardPlate: FrameDrawn["plate"] = null;
  /** The open player card was opened by hovering the board (mouse-off closes it), not with M (N4). */
  private markCardHovered = false;
  /** The scrub bar under the board (docs/specs/m2-play-scrubber.md), built on its first show and kept across renders. */
  private scrubBar: ScrubBar | null = null;
  /** The bar shows now (fitBoard decides, PS2). */
  private scrubOn = false;
  /** A drag on the track: its pointer, and the t waiting for the next animation frame (PS10, coalesced). */
  private scrubDrag: { readonly id: number; next: number | null; raf: number; readonly off: () => void } | null = null;
  /** The calling screen's cards row as last measured (plate bottom + 16 to the legend's top). */
  private cardsRow: { readonly top: number; readonly legendTop: number } | null = null;
  /** The call menu screen whose cards didn't fit even with small art: it shows the text rows (K5). */
  private textRowsFor: MenuState | null = null;
  /** The snap whose clock line has settled its picks as cards or text rows (clockRows). */
  private clockForm: { readonly request: DecisionRequest; readonly rows: boolean } | null = null;
  /** Whether the Home on screen has the storage warning's strip, set when it opens. */
  private homeStrip: { readonly screen: MenuState; readonly on: boolean } | null = null;
  /** The message that goes on but was on Home when the player went on: it isn't shown there again. */
  private homeHeard = "";
  /** Home as it was last drawn: a redraw of it keeps where the player scrolled, and shows the highlight only when that moved. */
  private homeShown: { readonly screen: unknown; readonly size: string; readonly menu: HTMLElement; highlight: number; scroll: readonly [menu: number, advice: number] } | null = null;
  /** Q2: the game log just opened: focus goes to its list at the next render. */
  private focusLog = false;
  private working = false;
  private status = "";
  private highlight = 0;
  /** The player whose card is open over a mark (hover or the M key), or null. */
  private markCard: string | null = null;
  /** On a first screen the preview waits for the first input (Pre-snap, state 1). */
  private previewArmed = false;
  private previewFrame: Timeline | null = null;
  private previewKey = "";
  /** Click to pick: a press and release on one row of one screen (click.ts). */
  private readonly clicks = new ClickPicker<unknown>();
  /** One tap does one thing: eats the click of a touch press that already acted (click.ts). Made by wirePresses. */
  private tapGuard: TapGuard<unknown> | undefined;
  /** The screen the last pointer press began on; undefined before the first. */
  private pressedOn: unknown = undefined;
  /** Data warnings from timeline() (States: a mark with no template), each logged once per session. */
  private readonly warned = new Set<string>();
  /** The last box score, with the number of game events it was built over (code review S2: a box from before the latest play is stale). */
  private box: { box: BoxScore; players: readonly PlayerLine[]; events?: number; seed?: number } | null = null;
  /** Q2: the game log list, built once per new event (and box), kept across renders with its scroll. */
  private logCache: { readonly key: string; readonly el: HTMLElement } | null = null;
  private ranks = new Map<string, Readonly<Record<string, RatingRank>>>();
  private clockOverride: number | null = null;
  private layoutNow: Layout;
  /** Where the panel overlay sits now (recomputed every render). */
  private placement: Placement | null = null;
  /** Focus goes back here when a screen or the player card closes (the full-screen amendment). */
  private readonly screenTrail = new FocusTrail<Overlay, number>();
  private readonly cardTrail = new FocusTrail<"markCard" | "why", Element | null>();
  /** The Why sheet over Home, in the player card's element: Home's picks as they were when it opened, and the one it is about. Read it through whyOpen. */
  private why: { readonly picks: readonly HomePick[]; readonly at: number; readonly foot: boolean; readonly el: HTMLElement } | null = null;
  private whyClosedAt = Number.NEGATIVE_INFINITY;
  /** The clicks that go on after the one on the Why sheet's Close. */
  private readonly whyRun = new ClickRun();
  /** The later clicks of a double click, on a screen the first one never saw (restOfPick). */
  private readonly laterClicks = new LaterClicks();
  /** The taps of a double tap, with Home on (tapDown). */
  private readonly taps = new TapRun();
  /** When the advice on screen came, and when something last scrolled under a finger (tooSoon). */
  private advisedAt = -Infinity;
  private scrolledAt = -Infinity;
  /** The room a pick's tile takes on phones (fitHomeTiles), measured once for a cell, a text size and a kind of request. */
  private pickRoom: { readonly key: string; readonly height: number } | null = null;
  private queue: Promise<void> = Promise.resolve();
  /**
   * The play rail's text for the play on the field (DESIGN.md Play screen): the calls, shown from
   * the snap. Text only from the committed play event.
   */
  private railPlay: { readonly calls: readonly CallPart[]; phase: "pre" | "snap"; readonly auto?: boolean; readonly possession?: Team; readonly offense?: PlayEvent["offense"]; readonly defense?: PlayEvent["defense"] } | null = null;
  /** The screen shown at the last render, so a switch fades the incoming screen in (DESIGN.md UI transitions). */
  private screenShown: GameScreen | null = null;
  private railKey = "";
  private readonly reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  /** The bug's, the tracker's and the plate's changes in flight (ui/flights.ts). */
  private readonly flights = new Flights<Readonly<Record<string, string>>>();
  private bugShown: BugShown | null = null;
  private trackerShown: TrackerShown | null = null;
  private hlShown: HighlightShown | null = null;
  private slideTimer: number | undefined;
  /** The field behind the desktop menus (ui/menu-field.ts), made on first use, and what it was last painted for. */
  private menuField: HTMLCanvasElement | null | undefined;
  private menuFieldKey = "";
  private barTimer: number | undefined;
  /** menu.enter: the main menu's entrance, on its first show after load only (start time; null once shown or skipped). */
  private heroEnter: number | null | undefined = undefined;
  /** The menu-mode screen shown last and the stack depth then, for the screen push (Back enters from the left). */
  private menuShown: { readonly top: unknown; readonly depth: number } | null = null;
  /** Focus last moved by Tab (not a pointer press): a focused legend key then takes Enter and Space. */
  private tabFocus = false;
  /** A pointer went down on a row and hasn't come up: the focus it gives that row must not scroll it away. */
  private pressing = false;
  /** The game-mode overlay shown last, so a sheet (pause, details, box score) rises in once when it opens. */
  private sheetShown: unknown = null;
  /** moment.matchupIntro while it runs: any key or click skips it. */
  private intro: { readonly el: HTMLElement; skip(): void; setHidden(hidden: boolean): void } | null = null;
  /** The bug's intro animation, paused while the tab is hidden (onVisibility). */
  private barPaused: Animation[] = [];
  /** F8: the stage bracket measured too wide for its frame (fitBracket), for one bracketKey. */
  private bracketFit: { readonly key: string; readonly table: boolean } | null = null;
  /** Face-off name sizes measured once per band, window and text size (fitFaceoffNames). */
  private faceoffFit: FaceoffFit | undefined;
  /** F8: whether the bracket was drawn as the table at its last build (null: not shown), so a switch keeps the highlight on the same game. */
  private bracketShownTable: boolean | null = null;
  /** F12: when the champion block's one wipe started (null: not yet shown). */
  private champAt: number | null = null;
  /** The halftime and final score hero: when its count-up started (Flights would forget it on a rebuild). */
  private heroAt: { readonly id: string; readonly at: number } | null = null;
  /** The menu a pick or Back just opened: its rows enter (DESIGN.md Rows, Menu change). */
  private menuEnter: { readonly menu: MenuState; readonly back: boolean; readonly at: number } | null = null;
  /** The key just pressed on this screen, so its row answers even if the panel is rebuilt. */
  private pressed: { readonly key: string; readonly screen: unknown; readonly at: number } | null = null;
  /** Phone layout spec Decision 1: the layout mode of the window less its safe-area insets. */
  private layoutModeNow: LayoutMode = "desktop";
  /** docs/specs/m2-game-day-ui.md GD1: the desktop skin, and the wide stage. Undefined (an App that never ran onResize) reads as false. */
  private desk?: boolean;
  private wide?: boolean;
  /** GD24: when the command panel last entered with the calling screen, so a rebuild during it carries on. */
  private stageEnterAt: number | null = null;
  /** Decision 6: touch, or keyboard and mouse, by the last input. Undefined reads as keys. */
  private inputMode: InputMode = "keys";
  /**
   * Phone call tiles without the key chip's slot (touch mode, art-director ruling): follows the input
   * mode, but a flip while a finger is down waits for it to lift, so tiles never reflow under a press.
   */
  private tileKeyless = false;
  /** The pointerType of the last pointerdown or pointermove; undefined before any (a mouse, for hover). */
  private lastPointer: string | undefined;
  /** The last press was a finger's or a pen's, on the player card itself. */
  private cardTapped = false;
  /** The browser's and phone's Back: Esc on every screen past the main menu (m2-close-and-back.md). */
  private systemBack: SystemBack | undefined;
  /** The element whose padding is the safe-area insets (styles.css .safe-probe). */
  private insetProbe: HTMLElement | undefined;
  /** PH41's test hook (Decision 15): the `fitScale` query parameter, read once at load; null without one. */
  private readonly forcedScale: number | null = typeof location === "undefined" ? null : fitScaleParam(location.search);
  /** The page as drawn at the last resize (Decision 15): the layout window, its scale k and its corner. */
  private fitNow: PageFit | undefined;
  /** The page root carries the scale's declarations (Decision 15); never set on a window that plays unscaled. */
  private pageStyled = false;
  /** Stacked mode's geometry (phone layout spec, Layout, Stacked); null in every other mode. */
  private phoneGeo: StackedGeometry | null = null;
  /** Short mode's geometry (phone layout spec, Layout, Short); null in every other mode. */
  private shortGeo: ShortGeometry | null = null;
  /** The stacked calling screen's fit at its last build: the board's window (or none), the Last play line's form. In short mode the board is the whole field. */
  private phoneFit: StackedFit | null = null;
  /** When the phone play screen's chrome first showed for this play (the snap's first frame, R11); null while it is hidden. */
  private phoneRailAt: number | null = null;
  /** The "This play" block's height as measured at the last snap (R4); the play's field starts under it. */
  private thisPlayH: number = PHONE.thisPlay;
  private thisPlayAt100 = false;
  private thisPlayKey = "";
  /** The stacked field's visible window now (window px); null while it is hidden. */
  private phoneWin: Span | null = null;
  /** The screen the stacked field was last placed for ("replay": phone replay mode). */
  private phoneScreen: GameScreen | "replay" | null = null;
  /**
   * The snap or the return in flight (The snap and the return, stacked): the window and camera it
   * started from, where it goes, and its eased progress, which the window and the camera share.
   */
  private phoneTween: { readonly from: { readonly win: Span; readonly camera: number }; readonly to: "board" | "play" | "replay"; readonly t0: number; f: number; raf: number } | null = null;
  /** When the routes' drop to the play's strength started (the snap); null: none running. */
  private routeFadeAt: number | null = null;
  /** When the stacked calling screen appeared (after its return motion), for the misfire guard (Decision 9). */
  private callingAt = 0;
  /** When the last stretch ended, or a press since that was still meant for it: A and Take over take a press that starts `touch.rowGuardMs` later. */
  private stretchEndedAt = -Infinity;
  /** When Sim ahead opened: a pointer press that starts within `touch.rowGuardMs` of it picks nothing there. */
  private simAheadAt: number | null = null;
  /** Ends the wait of the step in progress (`wait`; there is one at most) without its Continue, or null. */
  private dropWait: (() => void) | null = null;
  /** The tile a finger holds (stacked, touch), or null. */
  private heldKey: string | null = null;
  /** The main menu's row a finger holds (touch), or null: its highlight and arrow show while it is held (clipboard spec CL11). */
  private menuHeld: string | null = null;
  /** The call sheet's one-time help has been seen (a row was held). */
  private touchHintSeen = false;
  /**
   * The replay Paths toggle (docs/specs/m2-hide-paths-replay-toggle.md): each player's path draws on
   * the replay record while the desktop bar shows or phone replay mode is open. Kept in this browser.
   */
  private replayPaths = false;
  /** The field's 1 px hairlines, top and bottom, on the stacked field's visible window. */
  private fieldFrame: HTMLElement | undefined;
  /** A finger down on the stacked player card, for a sideways swipe. */
  private swipeFrom: { readonly x: number; readonly y: number } | null = null;
  /** The game whose coin toss stage was set on the stacked field. */
  private tossFor: unknown = null;
  /**
   * Phone replay mode (phone layout spec, Decision 8, Layout, Replay mode), or null. `mode`: the
   * layout mode it opened in (a turn to the other phone mode recomputes the resting camera on Done);
   * `note`: the replay-off reason the readout shows after a press under reduced motion, until the
   * playhead moves.
   */
  private replay: { readonly mode: LayoutMode; note: string | null } | null = null;
  /** Replay mode's chrome, built once and kept across renders (a drag's pointer capture survives them). */
  private replayChrome: { readonly strip: HTMLElement; readonly gap: HTMLElement; readonly bar: ScrubBar } | null = null;
  /** The field's window in replay mode (stacked): under the strip, over the scrub panel. */
  private replayWin: Span | null = null;
  /** A drag on the replay track: its pointer, and the coalesced move waiting for the next frame. */
  private replayDrag: { readonly id: number; next: number | null; raf: number } | null = null;
  /** A step button held: its repeat timer (400 ms, then every 100 ms). */
  private replayRepeat: number | undefined;
  /** Where the field's window and camera were just before replay mode came in or went out (its edge motion starts there). */
  private replaySwitchFrom: { readonly win: Span; readonly camera: number } | null = null;

  constructor(
    private readonly root: { topBar: HTMLElement; panel: HTMLElement; canvas: HTMLCanvasElement; live: HTMLElement; small: HTMLElement; markCard: HTMLElement; main: HTMLElement; menu: HTMLElement; rail: HTMLElement },
  ) {
    this.settings = loadSettings();
    this.inputMode = firstInputMode(window.matchMedia("(pointer: coarse)").matches);
    this.tileKeyless = this.inputMode === "touch";
    document.documentElement.classList.toggle("input-touch", this.inputMode === "touch");
    this.menuArt = document.createElement("canvas");
    this.menuArt.id = "menu-art";
    this.menuArt.className = "menu-art";
    this.menuArt.setAttribute("aria-hidden", "true");
    this.canvas2d = this.menuArt.getContext("2d") !== null;
    // U1: the calling screen's board, read only; it shows your own call and a huddle that carries no fact.
    this.board = document.createElement("canvas");
    this.board.className = "call-board";
    this.board.setAttribute("aria-hidden", "true");
    const win = this.layoutWindow();
    this.layoutNow = layoutFor(win.width, win.height);
    this.animator = new Animator(root.canvas, () => this.fieldLayout(), () => this.templates as Templates, () => this.frameOpts(), () => this.pageK());
    this.animator.onRedraw = () => {
      this.drawBoard();
      // The bar follows whatever the board now shows (restoreLast, a still, a scrub).
      this.syncScrub();
      // Phone replay mode's panel follows the playhead the same way.
      this.syncReplayBar();
    };
    // Stacked mode draws the calling board on the field itself, at the board's camera (Decision 2).
    this.animator.cameraOverride = () => this.phoneCamera();
    this.touchHintSeen = loadTouchHintSeen();
    this.replayPaths = loadReplayPaths();
    this.client = new SimClient(
      (m) => this.onWorker(m),
      (slow) => {
        this.working = slow;
        this.renderStatus();
      },
    );
    window.addEventListener("keydown", (e) => {
      this.noteInput({ type: "keydown", key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey });
      // A key an element already handled (the Last play line's Enter or Space) goes no further.
      if (e.defaultPrevented) return;
      this.onKey(e);
    });
    window.addEventListener("keyup", (e) => this.onKeyUp(e));
    // Input mode (phone layout spec, Decision 6), in the capture phase so a row's own pointer
    // handlers already see the mode this press or move sets.
    window.addEventListener("pointerdown", (e) => this.noteInput({ type: "pointerdown", pointerType: e.pointerType }), { capture: true });
    window.addEventListener("pointerdown", (e) => this.noteCardTap(e), { capture: true });
    window.addEventListener("pointermove", (e) => this.noteInput({ type: "pointermove", pointerType: e.pointerType }), { capture: true });
    for (const type of ["pointerdown", "pointerup", "click"] as const) window.addEventListener(type, (e) => this.spendCloseTap(e), { capture: true });
    // A press is over (in the bubble phase, after a row's own release): no tile is held any more,
    // even if the lift landed off the panel (on the board, say), and tiles take the input mode now.
    window.addEventListener("pointerup", () => {
      this.pressing = false;
      this.releaseTile();
      this.applyTileKeyless();
      this.controlsFollowInput();
    });
    window.addEventListener("pointercancel", () => {
      this.pressing = false;
      this.releaseTile();
      this.applyTileKeyless();
    });
    // Back is Esc past the main menu: one history entry for each screen over it (m2-close-and-back.md).
    this.systemBack = new SystemBack(window.history, () => this.systemEscape(), () => this.backLevel());
    window.addEventListener("popstate", () => this.systemBack?.pop());
    // What counts as his touch is what the browser counts: a tap or click let go, or a key that isn't Esc or
    // the browser's own (Alt and Left is Back itself).
    for (const type of ["pointerup", "click"] as const)
      window.addEventListener(type, (e) => {
        if (e.button === 0) this.systemBack?.input();
      }, { capture: true });
    window.addEventListener("keydown", (e) => {
      if (!["Escape", "Alt", "Control", "Meta", "Shift", "BrowserBack"].includes(e.key) && !e.altKey && !e.ctrlKey && !e.metaKey) this.systemBack?.input();
    }, { capture: true });
    // Decision 12: a hidden tab freezes the play; it carries on from the same frame on return.
    document.addEventListener("visibilitychange", () => this.onVisibility(document.hidden));
    this.onVisibility(document.hidden);
    this.insetProbe = h("div", { class: "safe-probe", "aria-hidden": "true" });
    // On the root, outside body: under Decision 15's scale body sets --safe-* to env() / k, and the
    // probe must read env() itself, in window px, since k is computed from it.
    document.documentElement.append(this.insetProbe);
    // FR18: hiding the page ends a stretch of active draft time.
    document.addEventListener("visibilitychange", () => {
      if (this.fr.room !== null) this.draftActivity(document.visibilityState === "hidden");
    });
    // The pointer's place, wherever it moves (over a gap between rows too): see pointerMoved.
    window.addEventListener("pointermove", (e) => {
      this.pointerAt = { x: e.clientX, y: e.clientY };
      this.whyRun.rests(e);
    });
    for (const t of ["mousedown", "click"] as const) window.addEventListener(t, (e) => this.afterWhy(e), { capture: true });
    window.addEventListener("mousedown", (e) => this.restOfPick(e), { capture: true });
    window.addEventListener("pointerdown", (e) => this.tapDown(e), { capture: true });
    window.addEventListener("pointerup", (e) => this.tapUp(e), { capture: true });
    window.addEventListener("click", (e) => this.tapClick(e), { capture: true });
    window.addEventListener("scroll", () => (this.scrolledAt = performance.now()), { capture: true, passive: true });
    this.wirePresses();
    window.addEventListener("resize", () => this.onResize());
    this.wireMarkCard();
    this.fieldFrame = h("div", { class: "field-frame", "aria-hidden": "true", hidden: true });
    root.main.append(this.fieldFrame);
    this.reducedQuery.addEventListener("change", () => this.render());
    this.applyTextSize();
    this.onResize();
    void this.checkSaves();
    this.client.send({ t: "init" });
    this.render();
    // The bundled fonts arrive after the first paint: redraw the canvas (field and splash) and
    // re-fit the score bug in the loaded faces.
    void whenCanvasFontsReady(document.fonts, () => {
      this.menuArtKey = "";
      this.animator.redraw();
      this.render();
    });
  }

  /** Startup: whether this window can store saves, and what is stored. The menu's save rows wait for it. */
  private async checkSaves(): Promise<void> {
    const ok = await storageAvailable();
    this.storage = ok;
    if (!ok) {
      this.storageWarning = STORAGE_BLOCKED;
      this.fr.record = null;
    } else {
      const save = await readSave().catch(() => {
        this.saveUnread = true;
        return undefined;
      });
      this.hasSave = save !== undefined;
      // The main menu's Continue note and field: ask the worker what the save holds.
      if (save !== undefined) this.askPeek(save);
      // The Franchise row's note (franchise screens F1): the stored record, then the worker's view of it.
      await this.checkFranchise();
    }
    this.checking = false;
    this.render();
  }

  // ------------------------------------------------------------ worker

  /** Asks the worker what a save holds (read only; booth spec Decision 11). */
  private askPeek(save: unknown): void {
    this.peek = undefined;
    this.peekWaitOver = false;
    this.peekWaitId = (this.peekWaitId ?? 0) + 1;
    if (this.ui !== null) this.armPeekWait();
    this.client.send({ t: "peekSave", save });
  }

  /** The menu waits PEEK_WAIT_MS for the peek before its loop starts neutral (Decision 12). */
  private armPeekWait(): void {
    const id = (this.peekWaitId = (this.peekWaitId ?? 0) + 1);
    this.peekWaitOver = false;
    window.setTimeout(() => {
      if (id !== this.peekWaitId) return;
      this.peekWaitOver = true;
      if (this.peek === undefined && this.game === null) this.render();
    }, PEEK_WAIT_MS);
  }

  /**
   * Back on the main menu after a game: the stored save may be another game now, so it is read and
   * peeked again. `running`: the menu's loop is already running (a first save landed after quitting),
   * so it keeps running and the teams reach it at its next boundary (Decision 12).
   */
  private peekStored(running = false): void {
    if (!this.storage) return;
    this.peek = undefined;
    this.peekWaitOver = running;
    this.peekWaitId = (this.peekWaitId ?? 0) + 1;
    void readSave()
      .then((save) => {
        if (save === undefined) this.peek = null;
        else {
          this.askPeek(save);
          if (running) {
            this.peekWaitId = (this.peekWaitId ?? 0) + 1;
            this.peekWaitOver = true;
          }
        }
      })
      .catch(() => (this.peek = null))
      .then(() => this.render());
  }

  /** Whether the main menu knows which teams its field shows: no save, a peek answered, or the wait over (Decision 12). */
  private menuSettled(): boolean {
    if (this.checking) return false;
    if (!this.hasSave) return true;
    return this.peek !== undefined || this.peekWaitOver === true;
  }

  private onWorker(m: FromWorker): void {
    // The post-game chart's series for a quick game, pushed by the worker at Final (wpWire.ts).
    const wp = asWpQuickPush(m);
    if (wp !== null) {
      this.wp.quick = { seed: wp.seed, reply: wp.reply };
      this.render();
      return;
    }
    switch (m.t) {
      case "progress":
        this.loading = { file: m.file, done: m.done, total: m.total };
        this.render();
        return;
      case "ready":
        try {
          this.templates = parseTemplates(m.ui.uiTemplates);
          this.motion = parseMotion(m.ui.uiMotion);
          this.settings.speed = knownSpeed(this.settings.speed, this.motion.playSpeeds.steps);
        } catch (e) {
          const file = e instanceof MotionError ? "data/ui/motion.json" : "data/ui/templates.json";
          this.fatal = { title: `Game data failed its check: ${file}. This build can't run.`, lines: [(e as Error).message] };
          this.render();
          return;
        }
        this.ui = m.ui;
        setTeamColors(m.ui.teamColors);
        setTeamPlaces(m.ui.teamPlaces);
        this.leagueSeed = m.leagueSeed;
        this.labels = { ...m.ui.labels, ...catalogLabels(m.ui.catalog) };
        // The calls line and Same call read "Short pass", not "Short".
        for (const s of m.ui.catalog.screens) if (s.id === "offense.pass") for (const c of s.choices) this.labels[c.id] = `${c.label} pass`;
        this.loading = null;
        this.stack = [{ id: "title" }];
        // Whether franchise data loaded (the Franchise row is off if not), and the league facts (W2).
        this.frSend({ op: "teams", seed: this.leagueSeed }, "probe");
        // A save peek asked before the data loaded is answered now; the menu waits for it at most 1 s.
        if (this.peek === undefined) this.armPeekWait();
        this.render();
        return;
      case "savePeek":
        this.peek = m.peek;
        this.render();
        return;
      case "dataError":
        this.fatal = { title: `Game data failed its check: ${m.file}. This build can't run.`, lines: [m.message] };
        this.render();
        return;
      case "matchup":
        this.matchup = m.matchup;
        this.seed = m.matchup.seed;
        if (this.startOnMatchup) {
          this.startOnMatchup = false;
          this.client.send({ t: "newGame", leagueSeed: m.matchup.leagueSeed, seed: m.matchup.seed, human: this.human });
          return;
        }
        this.render();
        return;
      case "step":
        this.queue = this.queue.then(() => this.onStep(m)).catch((e: unknown) => this.showSimError({ name: "Error", message: (e as Error).message, seed: this.seed, playCount: this.game?.state?.playCount ?? null }));
        return;
      case "answerError":
        this.onAnswerError(m.code, m.message);
        return;
      case "recommendation":
        this.onAdvice(m.seq, m.recommendation);
        return;
      case "saveError":
        this.stack = [{ id: "title" }, { id: "saveError", reason: m.reason }];
        // Not the main menu's highlight: Continue's row there is Delete save here.
        this.highlight = 0;
        this.render();
        return;
      case "box":
        // The reply carries the tag its request was sent with (R1): no queue to fall out of step. One of
        // another game, or older than the one here, never replaces it.
        if (m.tag !== undefined && ((this.game != null && this.game.matchup.seed !== m.tag.seed) || (this.box?.seed === m.tag.seed && (this.box.events ?? 0) > m.tag.events))) return;
        this.box = { box: m.box, players: Object.values(m.players.players), ...(m.tag === undefined ? {} : { events: m.tag.events, seed: m.tag.seed }) };
        this.render();
        return;
      case "ranks":
        this.ranks.set(m.playerId, m.ranks);
        this.render();
        return;
      case "simError":
        // A sim error in place of a franchise reply ends that request only.
        if (m.franchiseId !== undefined) {
          const intent = this.fr.intents.get(m.franchiseId);
          this.fr.intents.delete(m.franchiseId);
          // Nobody waits for it: it was meant for a franchise replaced since.
          if (intent === undefined) return;
          // Only the card's season row waited for it.
          if (intent === "cardStats") {
            this.onCardStats(m.franchiseId, null);
            return;
          }
          if (intent === "backup") {
            this.fr.asks.get(m.franchiseId)?.reject(new Error(m.error.message));
            this.fr.asks.delete(m.franchiseId);
            return;
          }
          if ((intent === "create" || intent === "createSave") && this.fr.setup !== null) this.fr.setup.building = false;
        }
        this.showSimError(m.error);
        return;
      case "franchise":
        this.onFranchise(m.res, m.id);
        return;
    }
  }

  /** The engine refused an answer (quick play's answerError, or a franchise game's, F13): the run is unchanged. */
  private onAnswerError(code: string, message: string): void {
    const g = this.game;
    if (g?.run?.sent === true && g.request !== null) {
      // Auto couldn't make this call: the request is his, and it isn't tried again (docs/specs/m2-auto-defense.md, States).
      const stretch = g.run.stretch !== undefined;
      console.warn(`${stretch ? "Sim ahead" : "Auto defense"} failed on request ${g.request.seq} (seed ${g.matchup.seed}): ${code} ${message}`);
      g.autoFailed = g.request.seq;
      this.status = stretch ? STRETCH_FAILED : AUTO_FAILED;
      this.handOver(g);
      return;
    }
    // The run is unchanged: put the same request's menu back.
    if (this.game !== null && this.game.request !== null) this.game.menu = openMenu(this.game.request, this.home?.on);
    // The menu is back on its first screen: Pre-snap state 1, and no auto-advance in flight (N1).
    this.autoAdvancing = false;
    this.autoPlay = false;
    this.previewArmed = false;
    // U5: an Earlier call the engine rejects (should be unreachable): the menu reopens on the first screen.
    if (this.game?.earlierSent === true) {
      console.warn(`Earlier call rejected by the engine: ${code} ${message}`);
      this.status = PICK_REFUSED;
    } else this.status = `That choice wasn't accepted (${message}).`;
    if (this.game !== null) this.game.earlierSent = false;
    this.render();
  }

  // ------------------------------------------------------------ franchise mode (slice 1: F1 to F4)

  /** The franchise front door's state, made on first use (the app's tests build an App without its constructor). */
  private get fr(): FranchiseFront {
    const self = this as unknown as { frState?: FranchiseFront };
    self.frState ??= { record: undefined, stored: null, unsaved: new WeakSet(), asks: new Map(), quickWrittenAt: null, phase: null, facts: {}, loadError: null, off: null, unread: false, warnings: false, gameRestarted: false, intents: new Map(), lastId: 0, league: null, teamCount: null, setup: null, room: null, season: null };
    return self.frState;
  }

  /** Sends one franchise request and notes what its reply is for; returns the request's id. */
  private frSend(req: FranchiseRequest, intent: FrIntent): number {
    const id = ++this.fr.lastId;
    this.fr.intents.set(id, intent);
    this.client.send({ t: "franchise", id, req });
    return id;
  }

  /** The post-game win probability chart's replies and selection (wpchart.ts), made on first use like `fr`. */
  private get wp(): WpHold {
    const self = this as unknown as { wpState?: WpHold };
    self.wpState ??= newWpHold();
    return self.wpState;
  }

  /** Asks the worker for a final franchise game's stored series (the chart's Loading state until it answers). */
  private askWp(gameId: string): void {
    const id = this.frSend(wpReadRequest(gameId), "wpRead");
    this.wp.read = { gameId, id, reply: null };
  }

  /** Reads the stored franchise and asks the worker for its full status (F1); the short form shows meanwhile. */
  private async checkFranchise(): Promise<void> {
    const fr = this.fr;
    fr.quickWrittenAt = quickSaveWrittenAt();
    // "Couldn't read" is not "none": a new franchise would replace one he was never shown.
    fr.unread = false;
    const rec = await readFranchiseSave().catch(() => {
      fr.unread = true;
      return undefined;
    });
    fr.record = fr.unread ? undefined : (rec ?? null);
    fr.stored = rec === undefined ? null : readStoredFranchise(rec.save);
    fr.phase = null;
    fr.facts = {};
    fr.loadError = null;
    if (rec !== undefined) this.frSend({ op: "load", save: rec.save }, "note");
  }

  /** The replies F1's full note reads after a franchise opens in `phase`. */
  private askNoteFacts(phase: StoredFranchise["phase"]): void {
    const fr = this.fr;
    fr.phase = phase;
    fr.facts = {};
    if (phase === "draft") this.frSend({ op: "draftView" }, "noteDraft");
    if (phase === "regularSeason" || phase === "playoffs") this.frSend({ op: "seasonView" }, "noteSeason");
    if (phase === "regularSeason") this.frSend({ op: "standings" }, "noteStandings");
    if (phase === "playoffs") this.frSend({ op: "bracket" }, "noteBracket");
  }

  /** The Franchise row's note: the full form once the worker answered, else the short form from the record. */
  private franchiseNote(): string | undefined {
    const fr = this.fr;
    if (fr.stored === null) return undefined;
    return fr.phase === null ? shortFranchiseNote(fr.stored) : fullFranchiseNote(fr.stored, fr.phase, fr.facts);
  }

  private franchiseRow(): { checking?: boolean; note?: string; off?: string } {
    const fr = this.fr;
    if (fr.off !== null) return { off: fr.off };
    if (this.checking) return { checking: true };
    if (fr.unread) return { off: SAVE_UNREAD };
    const note = this.franchiseNote();
    return note === undefined ? {} : { note };
  }

  /** Which save the main menu opens on (FR2): the one written later. */
  private laterSaveRow(): "continue" | "franchise" | null {
    const fr = this.fr;
    const rec = fr.record;
    return laterSave(this.hasSave ? (fr.quickWrittenAt ?? "") : null, rec === null || rec === undefined ? null : rec.writtenAt);
  }

  private franchiseDataOff(error: Extract<FranchiseReply, { op: "error" }>["error"]): boolean {
    if (error.code !== "noFranchiseData") return false;
    this.fr.off = "franchise data didn't load";
    console.error(`Franchise data failed to load: ${error.file}: ${error.message}`);
    return true;
  }

  private onFranchise(res: FranchiseReply, id: number | undefined): void {
    const fr = this.fr;
    // A reply with no id, or one no request is waiting for, is nobody's: it changes nothing.
    const intent = id === undefined ? undefined : fr.intents.get(id);
    if (id !== undefined) fr.intents.delete(id);
    const f = fr.setup;
    switch (intent) {
      case "backup":
        fr.asks.get(id as number)?.resolve(res);
        fr.asks.delete(id as number);
        return;
      case "probe":
        if (res.op === "teams") {
          fr.league = res.league;
          fr.teamCount = res.teams.length;
        }
        else if (res.op === "error") this.franchiseDataOff(res.error);
        break;
      case "note":
        if (res.op === "opened") {
          fr.warnings = res.warnings.length > 0;
          this.noteGameOnLoad(res.userGame);
          this.askNoteFacts(res.phase);
        } else if (res.op === "loadError") fr.loadError = { reason: res.reason, message: res.message };
        else if (res.op === "error") this.franchiseDataOff(res.error);
        break;
      case "noteDraft":
        if (res.op === "draft") fr.facts = { ...fr.facts, draft: res.view };
        break;
      case "noteSeason":
        if (res.op === "season") fr.facts = { ...fr.facts, season: res.view };
        break;
      case "noteStandings":
        if (res.op === "standings") fr.facts = { ...fr.facts, standings: res.standings };
        break;
      case "noteBracket":
        if (res.op === "bracket") fr.facts = { ...fr.facts, bracket: res.bracket };
        break;
      case "setupTeams":
        if (f === null) break;
        if (res.op === "teams" && res.seed === f.seed) {
          fr.league = res.league;
          fr.teamCount = res.teams.length;
          f.teams = [...res.teams];
          const kept = keepTeam(f.team, res.teams);
          f.team = kept.team;
          if (kept.moved !== null && f.reseeded) this.status = kept.moved;
        } else if (res.op === "error" && !this.franchiseDataOff(res.error)) {
          console.error(`Couldn't make the league for seed ${f.seed}: ${JSON.stringify(res.error)}`);
          this.status = "Couldn't build the league. Try another seed.";
        }
        break;
      case "slotPicks":
        if (f !== null && res.op === "slotPicks" && res.slot === f.slot) f.picks = res.picks;
        break;
      case "continue":
        if (res.op === "opened") return this.openedFranchise(res);
        if (res.op === "loadError") {
          fr.loadError = { reason: res.reason, message: res.message };
          this.stack = [{ id: "title" }];
          return this.openOverlay({ id: "franchiseSaveError", reason: res.reason, message: res.message });
        }
        if (res.op === "error" && !this.franchiseDataOff(res.error)) this.status = "The franchise couldn't be opened.";
        break;
      case "create":
        if (f === null) break;
        if (res.op === "opened") {
          if (fr.league !== null) fr.league = leagueOnly(fr.league);
          this.noteGameOnLoad(res.userGame);
          // Saved at once, before the draft room opens (F3): the worker hands the state over to store.
          this.frSend({ op: "save" }, "createSave");
          return;
        }
        f.building = false;
        if (res.op === "error" && !this.franchiseDataOff(res.error)) {
          console.error(`Couldn't build the league: seed ${f.seed}, ${res.error.code}`, res.error);
          this.status = "Couldn't build the league. Try another seed.";
        }
        break;
      case "createSave":
        if (res.op === "saved") {
          if (f !== null) f.building = false;
          fr.setup = null;
          this.storeFranchise(res.save);
          if (res.save.phase === "draft") fr.phase = "draft";
          else this.askNoteFacts(res.save.phase);
          this.openFranchiseRoute(res.save.phase);
          return;
        }
        if (f !== null) f.building = false;
        break;
      case "roomView":
      case "roomRefresh":
      case "roomTeams":
      case "roomPick":
      case "roomTarget":
      case "roomPreview":
      case "roomRun":
      case "roomAutoRun":
      case "roomSave":
      case "roomAuto":
      case "recapSummaries":
      case "rosterSummary":
      case "rosterStats":
      case "exitSave":
        if (this.onRoomReply(intent, res)) return;
        break;
      case "seasonView":
      case "seasonStandings":
      case "seasonBracket":
      case "seasonTeams":
      case "seasonSummaries":
      case "seasonLeaders":
      case "seasonPeek":
      case "weekSim":
      case "weekSave":
      case "seasonExitSave":
        if (this.onSeasonReply(intent, res)) return;
        break;
      case "pregameTeam":
      case "gameTeam":
      case "gameStart":
      case "gameAnswer":
      case "gameSave":
      case "gameFinish":
        if (this.onGameReply(intent, res)) return;
        break;
      case "tradeUserSummary":
      case "tradePartnerSummary":
      case "tradeSummaries":
      case "tradePreview":
      case "tradePropose":
      case "tradeSave":
        if (this.onTradeReply(intent, res, id)) return;
        break;
      case "training":
      case "trainPick":
      case "trainDrill":
        this.onTrainingReply(intent, res);
        break;
      case "depthMove":
      case "depthAuto":
        this.onDepthReply(intent, res);
        break;
      case "heldSave":
      case "heldRevert":
        this.onHeldReply(intent, res);
        break;
      case "myTeam":
      case "freeAgents":
      case "movePreview":
      case "moveMade":
        this.onOfficeReply(intent, res, id);
        break;
      case "wpRead":
        {
          const read = this.wp.read;
          if (read !== null && read.id === id) read.reply = wpFranchiseAnswer(res);
        }
        break;
      case "cardStats":
        return this.onCardStats(id as number, res);
      case undefined:
        break;
    }
    this.render();
  }

  /** The worker has the franchise open (Continue, a loaded backup): it opens where it stands. */
  private openedFranchise(res: Extract<FranchiseReply, { op: "opened" }>): void {
    if (this.fr.league !== null) this.fr.league = leagueOnly(this.fr.league);
    this.fr.warnings = res.warnings.length > 0;
    this.noteGameOnLoad(res.userGame);
    // The draft room's own view keeps the draft's note current (F1); other phases ask for theirs.
    if (res.phase === "draft") this.fr.phase = "draft";
    else this.askNoteFacts(res.phase);
    this.openFranchiseRoute(res.phase);
  }

  /** Back up and load (backupFlow.ts), made on first use like `fr`. */
  private get backup(): BackupFlow {
    const self = this as unknown as { backupState?: BackupFlow };
    const rowOf = (action: string): number => Math.max(0, this.screenModel()?.rows.findIndex((r) => r.action === action) ?? 0);
    self.backupState ??= new BackupFlow({
      top: () => this.top(),
      storage: () => this.storage,
      memory: () => ({ record: this.fr.record ?? undefined, unsaved: this.fr.record != null && this.fr.unsaved.has(this.fr.record) }),
      ask: (req) => new Promise((resolve, reject) => this.fr.asks.set(this.frSend(req, "backup"), { resolve, reject })),
      open: (o, from) => {
        this.highlight = rowOf(from);
        this.openOverlay(o);
      },
      back: () => this.back(),
      render: () => this.render(),
      message: (text) => {
        this.status = text;
        this.renderStatus();
        fitBackupFoot(this.root.menu);
        if (text !== "") this.revealStatus();
      },
      unsay: (text) => {
        if (this.status === text) this.status = "";
        this.renderStatus();
      },
      toRow: (action) => {
        const i = rowOf(action);
        this.keyedSinceMove = true;
        if (i !== this.highlight) {
          this.highlight = i;
          this.render();
        }
        this.container().querySelector<HTMLElement>(`button[data-i="${i}"]`)?.focus({ preventScroll: true });
      },
      redrawn: () => {
        this.clicks.cancel();
        this.keyedSinceMove = true;
        this.highlight = (this.screenModel()?.rows.length ?? 1) - 1;
        this.revealPending = false;
        this.root.menu.scrollTop = 0;
        // A rebuild keeps the title column where it was, and the focus Tab gave it: here both go back.
        const column = this.root.menu.querySelector<HTMLElement>(FRAME_SCROLL);
        if (column !== null) column.scrollTop = 0;
        this.tabFocus = false;
        this.render();
      },
      dropReplies: () => {
        this.fr.intents.clear();
        this.fr.asks.clear();
      },
      loaded: (record, res, message) => {
        const fr = this.fr;
        this.stopBeat();
        Object.assign(fr, { record, stored: readStoredFranchise(record.save), phase: null, facts: {}, loadError: null, unread: false, gameRestarted: false, setup: null, room: null, season: null });
        // Game ids repeat across franchises: no chart, box score, log or draft time of the old one is kept.
        Object.assign(this.wp, { read: null, sel: null, live: null });
        this.wp.warned.clear();
        Object.assign(this.draftClock(), { last: null, pending: 0 });
        this.box = null;
        this.logCache = null;
        this.matchup = null;
        this.openedFranchise(res);
        const room = this.fr.room;
        if (room === null) this.status = message;
        else room.note = message;
        this.renderStatus();
      },
      keep: (record, unsaved) => {
        const fr = this.fr;
        // Another tab's save, not the one the menu's note was read from.
        if (fr.record?.writtenAt !== record.writtenAt) Object.assign(fr, { phase: null, facts: {}, loadError: null, gameRestarted: false });
        fr.record = record;
        fr.stored = readStoredFranchise(record.save);
        if (unsaved) fr.unsaved.add(record);
        else fr.unsaved.delete(record);
      },
    });
    return self.backupState;
  }

  /**
   * What the load did with the game in progress (H4). `kept` changes nothing: a restarted game saved
   * again under this build (Save and exit) and reopened before its start still owes the player the line.
   */
  private noteGameOnLoad(userGame: UserGameOnLoad): void {
    if (userGame !== "kept") this.fr.gameRestarted = userGame === "restarted";
  }

  /**
   * Keeps the franchise the worker handed over, in IndexedDB when storage works and in memory for this
   * page either way. `failed`: the status line when the write fails (the draft room names the last saved pick).
   * `held`: a change made on a season screen, whose status line says it even while a draft room is open behind it.
   */
  private storeFranchise(save: unknown, failed?: () => string, written?: () => void, held = false): void {
    const fr = this.fr;
    const now = new Date();
    const record = { writtenAt: now.toISOString(), save };
    fr.record = record;
    fr.stored = readStoredFranchise(save);
    fr.loadError = null;
    // Kept in memory only: there is no write to wait for.
    if (!this.storage) {
      written?.();
      return;
    }
    const write = writeFranchiseSave(save, now);
    write.catch(() => fr.unsaved.add(record));
    write
      .then(() => {
        noteSaveStored();
        written?.();
      })
      .catch(() => {
        const text = failed?.() ?? "Couldn't save the franchise in this browser window.";
        const room = this.fr.room;
        if (room !== null && failed !== undefined && !held) room.note = text;
        else this.status = text;
        this.renderStatus();
      });
  }

  /**
   * Where Continue and Start the draft land (slice 1 ends here): the draft-room route for a draft,
   * the season route otherwise. Slice 2 puts the draft room behind the first, slice 3 the hub behind the second.
   */
  private openFranchiseRoute(phase: StoredFranchise["phase"]): void {
    // The draft phase lands in the draft room (F5); any other phase on the hub (F7, slice 3).
    if (phase === "draft") return this.openDraftRoom();
    this.openHub();
  }

  /** F3, with a fresh seed; the team opens on the last one coached in a franchise when the new league has it (F3). */
  private openFranchiseSetup(): void {
    const fr = this.fr;
    const f: NewFranchise = { seed: randomSeed(), teams: null, team: fr.stored?.team ?? null, slot: "random", picks: null, building: false, reseeded: false };
    fr.setup = f;
    this.openOverlay({ id: "franchiseNew", f });
    this.frSend({ op: "teams", seed: f.seed }, "setupTeams");
  }

  /** F3's keys beyond its rows: Left and Right step the draft position while its row is highlighted. F4's list keys. True when handled. */
  private franchiseKey(e: KeyboardEvent): boolean {
    const top = this.top();
    const k = e.key;
    if (top?.id === "franchiseNew" && (k === "ArrowLeft" || k === "ArrowRight")) {
      if (this.screenModel()?.rows[this.highlight]?.action !== "draftSlot") return false;
      this.stepDraftSlot(top.f, k === "ArrowRight" ? 1 : -1);
      e.preventDefault();
      return true;
    }
    if (top?.id !== "franchiseTeam") return false;
    const n = top.f.teams?.length ?? 0;
    if (n === 0) return false;
    const page = 8;
    const to = k === "ArrowDown" ? top.sel + 1 : k === "ArrowUp" ? top.sel - 1 : k === "PageDown" ? top.sel + page : k === "PageUp" ? top.sel - page : k === "Home" ? 0 : k === "End" ? n - 1 : /^[a-z]$/i.test(k) ? jumpToLetter(top.f.teams ?? [], top.sel, k) : null;
    if (to === null) return false;
    top.sel = Math.max(0, Math.min(n - 1, to));
    this.highlight = 0;
    this.revealPending = true;
    e.preventDefault();
    this.render();
    return true;
  }

  private stepDraftSlot(f: NewFranchise, d: 1 | -1): void {
    f.slot = stepSlot(f.slot, f.teams?.length ?? this.fr.teamCount ?? 0, d);
    f.picks = null;
    if (f.slot !== "random") this.frSend({ op: "slotPicks", slot: f.slot }, "slotPicks");
    this.render();
  }

  // ------------------------------------------------------------ franchise mode (slice 2: the draft room, F5 to F6, F9)

  /** F5: the draft room at the current pick (Continue in the draft, Start the draft). */
  private openDraftRoom(): void {
    const fr = this.fr;
    this.stopBeat();
    fr.room = { view: null, teams: [], preview: undefined, tab: 0, sort: "overall", themes: [], sel: 0, armed: null, note: null, busy: "", beat: null, auto: "off", digest: "", scroll: 0, recap: null, savedPick: 0, cache: null, targetOut: false, deferred: false, fit: null, trim: null };
    fr.phase = "draft";
    this.stack = [{ id: "title" }, { id: "draft" }];
    this.highlight = 0;
    this.autoHighlight = false;
    this.frSend({ op: "draftView" }, "roomView");
    this.render();
  }

  /** A team's nickname from the teams reply (its id until the reply lands). */
  private nick(id: TeamId): string {
    return this.fr.room?.teams.find((t) => t.id === id)?.nickname ?? id;
  }

  private say(text: string): void {
    if (text !== "" && this.root?.live !== undefined) {
      this.root.live.textContent = text;
      this.liveFor = this.top();
      this.liveSaidTurn = this.liveTurn ?? 0;
    }
  }

  /** The screen the live region's last announcement was made on (say), and the input or worker turn it was made in. */
  private liveFor: Overlay | undefined;
  private liveSaidTurn: number | undefined;
  /** Counts the player's choices (pick: a key or click on a row or legend key); screens the game opens itself (Final, Halftime) come in the same turn as the play announced before them. */
  private liveTurn: number | undefined;

  /** A new choice begins (clearStaleLive's turn). */
  private nextTurn(): void {
    this.liveTurn = (this.liveTurn ?? 0) + 1;
  }

  /**
   * An announcement belongs to the screen it was made on: once another screen is up in a later turn,
   * (a later choice) the live region is emptied, so "Draft complete." or a week's progress never
   * lingers on the hub, Pregame, a game or the main menu (playtest). A screen the app opens itself in
   * the same turn as the announcement (the game's last play, then Final; the half's last play, then
   * Halftime) takes the announcement with it.
   */
  private clearStaleLive(): void {
    const live = this.root?.live;
    const top = this.top();
    if (live === undefined || this.liveFor === undefined || this.liveFor === top) return;
    if (this.liveSaidTurn === (this.liveTurn ?? 0)) {
      this.liveFor = top;
      return;
    }
    this.liveFor = undefined;
    if (live.textContent !== "") live.textContent = "";
  }

  private draftThemesKey(seed: number, userTeam: TeamId): string {
    return `clipboard-football:draft-themes:${seed}:${userTeam}`;
  }

  private loadDraftThemes(seed: number, userTeam: TeamId): DraftThemeId[] {
    try {
      const raw = globalThis.localStorage?.getItem(this.draftThemesKey(seed, userTeam));
      if (raw == null || raw === "") return [];
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? normalizeDraftThemes(parsed.filter((x): x is string => typeof x === "string")) : [];
    } catch {
      return [];
    }
  }

  private saveDraftThemes(seed: number, userTeam: TeamId, themes: readonly DraftThemeId[]): void {
    try {
      const key = this.draftThemesKey(seed, userTeam);
      if (themes.length === 0) globalThis.localStorage?.removeItem(key);
      else globalThis.localStorage?.setItem(key, JSON.stringify(themes));
    } catch {
      // Storage unavailable (private mode or headless test).
    }
  }

  /** Toggles one draft theme on or off, updating board fit cues and auto-pick preview immediately. */
  private roomToggleTheme(id: DraftThemeId): void {
    const room = this.fr.room;
    if (room === null || room.auto === "running") return;
    const v = room.view;
    const next = room.themes.includes(id) ? room.themes.filter((x) => x !== id) : normalizeDraftThemes([...room.themes, id]);
    room.themes = next;
    if (next.length === 0 && room.sort === THEME_SORT_KEY) room.sort = "overall";
    room.cache = null;
    if (v !== null) this.saveDraftThemes(v.seed, v.userTeam, next);
    this.frSend({ op: "setDraftThemes", themes: next }, "roomPreview");
    this.say(themeAnnouncement(next));
    this.render();
  }

  /** Clears all active draft themes and returns sort to Overall if sorted by Theme fit. */
  private roomClearThemes(): void {
    const room = this.fr.room;
    if (room === null || room.auto === "running" || room.themes.length === 0) return;
    const v = room.view;
    room.themes = [];
    if (room.sort === THEME_SORT_KEY) room.sort = "overall";
    room.cache = null;
    if (v !== null) this.saveDraftThemes(v.seed, v.userTeam, []);
    this.frSend({ op: "setDraftThemes", themes: [] }, "roomPreview");
    this.say(themeAnnouncement([]));
    this.render();
  }

  /** Toggles sorting the draft board by active theme fit vs Overall. */
  private roomToggleThemeSort(): void {
    const room = this.fr.room;
    if (room === null || room.auto === "running" || room.themes.length === 0) return;
    room.sort = room.sort === THEME_SORT_KEY ? "overall" : THEME_SORT_KEY;
    room.sel = 0;
    room.scroll = 0;
    room.detailUp = false;
    room.cache = null;
    const b = this.roomBoard();
    this.say(boardAnnouncement(b.tab, room.sort, b.rows.length));
    this.render();
  }

  /** The board as the room shows it now: the tab, its columns, the sort, the rows. */
  private roomBoard(): { tab: string; columns: string[]; rows: AvailablePlayer[] } {
    const room = this.fr.room;
    const v = room?.view;
    if (room === null || v === null || v === undefined) return { tab: "All", columns: [], rows: [] };
    const tab = DRAFT_TABS[room.tab] ?? "All";
    const lay = this.roomLayout();
    const rows = boardRows(v, tab, room.sort, room.themes);
    const columns = ratingColumns(tab, this.templates?.overallWeights ?? {}, lay.ratingCols, room.sort);
    // A target's mark ("◆ Target", A8) widens the mark column. Its width is measured with the table
    // (fitBoardWidth): rating columns drop from the right (AWR, then AGI) before Use is cut.
    const trim = room.trim !== null && room.trim.key === this.trimKey(tab, rows) ? room.trim.n : 0;
    return { tab, columns: dropColumns(columns, trim, room.sort), rows };
  }

  private roomLayout(): ReturnType<typeof draftLayout> {
    // The layout window (Decision 15): the window itself wherever the page plays unscaled.
    const page = this.pageNow();
    return draftLayout(page.width, page.height, this.settings.textSize, DASHBOARD);
  }

  /** The worker's new view; the highlight stays on the same player when he is still on the board (else it clamps). */
  private setRoomView(view: DraftView, keepPlayer: boolean): void {
    const room = this.fr.room;
    if (room === null) return;
    const before = keepPlayer ? this.roomBoard().rows[room.sel]?.id : undefined;
    room.view = view;
    // F1's note reads the room's latest view: "Herons, draft, round 12".
    this.fr.facts = { draft: view };
    const rows = this.roomBoard().rows;
    const at = before === undefined ? -1 : rows.findIndex((p) => p.id === before);
    room.sel = at >= 0 ? at : Math.max(0, Math.min(room.sel, rows.length - 1));
    if (!keepPlayer) {
      room.sel = 0;
      room.detailUp = false;
    }
  }

  /** Saves after every pick, target and batch (F5): the worker hands the state over to store. */
  private saveRoom(): void {
    this.frSend({ op: "save" }, "roomSave");
  }

  /** The draft room's replies. True when the reply rendered itself. */
  private onRoomReply(intent: FrIntent, res: FranchiseReply): boolean {
    const fr = this.fr;
    const room = fr.room;
    if (intent === "exitSave") {
      if (res.op === "saved") this.storeFranchise(res.save);
      this.leaveRoom();
      return true;
    }
    if (intent === "rosterSummary") {
      const top = this.stack.find((o): o is Extract<Overlay, { id: "fRoster" }> => o.id === "fRoster" && res.op === "teamSummary" && o.teamId === res.summary.teamId);
      if (top !== undefined && res.op === "teamSummary") this.showRoster(top, res.summary, res.roster);
      else if (res.op === "error") this.roomError(res);
      return false;
    }
    if (intent === "rosterStats") {
      // A reply for a team no longer on screen is dropped.
      if (res.op === "teamStats") for (const o of this.stack) if (o.id === "fRoster" && o.teamId === res.teamId) this.showRosterStats(o, res);
      if (res.op === "error") this.roomError(res);
      return false;
    }
    if (room === null) return false;
    if (res.op === "error") {
      const text = (intent === "roomPick" || intent === "roomTarget" || intent === "roomPreview") ? recoverableDraftError(res.error) : null;
      if (text === null) {
        this.roomError(res);
        return true;
      }
      // A choice the board had moved past (a player just drafted, a pick that isn't yours yet): say
      // so, take a fresh view and carry on. The franchise is unchanged (the worker refused it whole).
      if (intent === "roomPick") room.busy = null;
      if (intent === "roomTarget") room.targetOut = false;
      room.note = text;
      console.warn(`Franchise ${res.request} refused: ${JSON.stringify(res.error)}`);
      this.frSend({ op: "draftView" }, "roomRefresh");
      return false;
    }
    switch (intent) {
      case "roomRefresh":
        if (res.op !== "draft") return false;
        this.setRoomView(res.view, true);
        room.cache = null;
        if (room.busy === null && room.beat === null) this.advance();
        return false;
      case "roomView":
        if (res.op !== "draft") return false;
        // FR18: the draft's log entry starts the first time its room opens.
        this.draftLog(res.view, () => undefined);
        room.busy = null;
        room.themes = this.loadDraftThemes(res.view.seed, res.view.userTeam);
        this.setRoomView(res.view, false);
        this.frSend({ op: "teams", seed: res.view.seed }, "roomTeams");
        if (room.themes.length > 0 && !res.view.done) this.frSend({ op: "setDraftThemes", themes: room.themes }, "roomPreview");
        if (res.view.autoDraft && !res.view.done) {
          // FR26: a save with auto-draft still on (an error after the confirm) never restarts it
          // without a fresh confirm: it is turned off, then the board opens at the user's pick.
          room.autoResumed = true;
          room.busy = "";
          this.frSend({ op: "setAutoDraft", on: false }, "roomAuto");
          return false;
        }
        this.advance();
        return false;
      case "roomTeams":
        if (res.op === "teams") {
          room.teams = [...res.teams];
          fr.league = res.league;
          fr.teamCount = res.teams.length;
          room.cache = null;
          if (room.view !== null && room.beat === null && room.view.userOnClock) room.digest = digestLine(room.view, (id) => this.nick(id));
        }
        return false;
      case "roomPick": {
        if (res.op !== "draft") return false;
        room.busy = null;
        this.setRoomView(res.view, false);
        this.logDraftPicks(res.view, res.picks);
        // Auto-draft confirmed while this pick was out: no save and no "You drafted" line of its own
        // (FR10: one save, after the run; the sheet's line holds). Auto-draft starts now.
        if (room.auto === "running") {
          this.advance();
          return false;
        }
        const mine = res.picks.find((e) => e.teamId === res.view.userTeam);
        if (mine !== undefined) {
          room.note = draftedLine(mine);
          this.say(`You drafted ${mine.name}, ${positionName(mine.position)}, ${mine.overall}.`);
        }
        this.saveRoom();
        this.advance();
        return false;
      }
      case "roomTarget":
        if (res.op !== "draft") return false;
        room.targetOut = false;
        this.setRoomView(res.view, true);
        room.cache = null;
        if (room.auto === "running") return false;
        this.saveRoom();
        // The preview may now name a target (Decision 5): ask again.
        if (res.view.userOnClock && room.beat === null) this.askPreview();
        return false;
      case "roomPreview":
        if (res.op !== "autoPickPreview") return false;
        room.preview = res.preview;
        if (res.preview === null && room.view !== null && room.view.userOnClock) console.warn(`Auto-pick has no preview at pick ${room.view.overallPick ?? "?"} (seed ${room.view.seed}).`);
        return false;
      case "roomRun":
        if (res.op !== "draft") return false;
        room.busy = null;
        this.setRoomView(res.view, false);
        this.logDraftPicks(res.view, res.picks);
        // Auto-draft confirmed while this run was out: no beat and no save of its own; it starts now.
        if (room.auto === "running") {
          this.advance();
          return false;
        }
        this.saveRoom();
        this.startBeat(res.picks, () => this.advance());
        return false;
      case "roomAutoRun":
        // Auto-draft's one runDraft { through: "end" }: the picks are logged, one save, then the recap.
        if (res.op !== "draft") return false;
        room.busy = null;
        this.setRoomView(res.view, false);
        this.logDraftPicks(res.view, res.picks);
        room.auto = "off";
        this.saveRoom();
        if (res.view.done) this.openRecap();
        else this.advance();
        return false;
      case "roomSave":
        if (res.op === "saved") {
          const at = res.save.draft.picks.length;
          this.storeFranchise(res.save, () => `Couldn't save this pick. The last saved point is pick ${count(room.savedPick)}.`, () => {
            room.savedPick = Math.max(room.savedPick, at);
          });
          if (!this.storage) room.savedPick = at;
        }
        return true;
      case "roomAuto":
        if (res.op !== "draft") return false;
        this.setRoomView(res.view, false);
        if (room.auto === "running" && res.view.autoDraft) {
          // FR10: one runDraft to the end, no maxPicks, at Skip pace whatever the Animation speed.
          if (res.view.done) {
            room.auto = "off";
            this.openRecap();
            return false;
          }
          room.busy = "";
          this.frSend({ op: "runDraft", through: "end" }, "roomAutoRun");
          return false;
        }
        room.busy = null;
        this.advance();
        return false;
      case "recapSummaries":
        if (res.op === "leagueSummaries") {
          room.recap = res.summaries;
          // The recap opens at the top, then shows its selected row (DESIGN.md Legend): it grew under it.
          this.revealPending = true;
        }
        return false;
      default:
        return false;
    }
  }

  /** FR18: Compare teams or a roster opened while the draft is open, with the round then. */
  private logDraftView(what: "compare" | "roster", teamId?: TeamId): void {
    const v = this.fr.room?.view;
    if (v === null || v === undefined || v.done) return;
    const round = v.round;
    const at = new Date().toISOString();
    this.draftLog(v, (d) => (d.views = [...(d.views ?? []), { what, round, ...(teamId === undefined ? {} : { teamId }), at }]));
  }

  /** FR18: a screen showing the user's team average rank opened (exposure). `rank`: the rank shown, when the app holds it. */
  private logRankView(screen: "recap" | "roster" | "compare" | "leagueTeams", rank: number | null): void {
    const known = rank ?? this.fr.season?.summaries?.find((x) => x.teamId === this.userTeamId())?.ranks.team ?? null;
    const phase = this.fr.room?.view?.done === false ? "draft" : (this.fr.season?.view?.phase ?? this.fr.phase ?? null);
    const entry = { at: new Date().toISOString(), seed: this.fr.stored?.seed ?? this.fr.room?.view?.seed ?? null, screen, phase, ...(known === null ? {} : { rank: known }) };
    bumpLog((l) => (l.rankViews ??= []).push(entry));
  }

  /**
   * FR18's active draft time. Each input while the draft room is open adds the time since the last
   * input, at most DRAFT_IDLE_MS (he stepped away); hiding the page ends the stretch (visibilitychange).
   * Kept in memory and added to the log at each of his picks, when the page hides and when the draft ends.
   */
  private draftClock(): { last: number | null; pending: number } {
    const self = this as unknown as { draftClockState?: { last: number | null; pending: number } };
    self.draftClockState ??= { last: null, pending: 0 };
    return self.draftClockState;
  }

  /** An input (key or pointer) or the page hiding (`hidden`) while the draft is open. */
  private draftActivity(hidden = false, now: number = performance.now()): void {
    const v = this.fr.room?.view;
    const c = this.draftClock();
    if (v === null || v === undefined || v.done) {
      c.last = null;
      return;
    }
    if (c.last !== null) c.pending += Math.min(Math.max(0, now - c.last), DRAFT_IDLE_MS);
    c.last = hidden ? null : now;
    if (hidden) this.flushDraftClock(v);
  }

  /** Adds the active time held in memory to this draft's log entry. */
  private flushDraftClock(view: DraftView): void {
    const c = this.draftClock();
    if (c.pending <= 0) return;
    const ms = Math.round(c.pending);
    c.pending = 0;
    this.draftLog(view, (d) => (d.activeMs = (d.activeMs ?? 0) + ms));
  }

  /** FR18's draft log: the entry for this draft (seed and team), made on first use, changed by `f`. */
  private draftLog(view: DraftView, f: (d: DraftLogEntry) => void): void {
    bumpLog((l) => {
      l.drafts ??= [];
      let d = l.drafts.find((x) => x.seed === view.seed && x.userTeam === view.userTeam);
      if (d === undefined) {
        d = { seed: view.seed, userTeam: view.userTeam, startedAt: new Date().toISOString(), picks: [] };
        l.drafts.push(d);
      }
      f(d);
    });
  }

  /**
   * FR18: the user's picks in a draft reply (by hand, by Auto-pick, or auto-drafted), each with the
   * position-tab changes since his last pick and whether it passed the extra-player guard; the round
   * of his first Auto-pick; the time the draft ended.
   */
  private logDraftPicks(view: DraftView, picks: readonly DraftPickEntry[]): void {
    const room = this.fr.room;
    const mine = picks.filter((e) => e.teamId === view.userTeam);
    if (mine.length === 0 && !view.done) return;
    const auto = room?.auto === "running";
    // FR18 (2026-12-12): each pick's position and the tab open when it was made, so the first K and P
    // pick and how each was made (by hand from the K or P tab, by Auto-pick, auto-drafted) can be read.
    const tab = room === null ? undefined : DRAFT_TABS[room.tab];
    const at = new Date().toISOString();
    if (mine.length > 0) this.draftActivity();
    this.flushDraftClock(view);
    this.draftLog(view, (d) => {
      for (const e of mine) {
        if (d.picks.some((p) => p.overallPick === e.overallPick)) continue;
        const handPicked = e.by === "user";
        d.picks.push({ overallPick: e.overallPick, round: e.round, by: e.by === "user" ? "hand" : auto ? "autoDraft" : "autoPick", position: e.position, ...(tab === undefined ? {} : { tab }), tabChanges: room?.tabChanges ?? 0, ...(handPicked && room?.pickExtra === true ? { extra: true } : {}), at });
        if (e.by !== "user" && !auto && d.firstAutoPickRound === undefined) d.firstAutoPickRound = e.round;
        if (room !== null) {
          room.tabChanges = 0;
          room.pickExtra = false;
        }
      }
      if (view.done && d.endedAt === undefined) d.endedAt = at;
    });
  }

  /** A draft request the worker refused: the sim error screen (the save holds the last committed pick). */
  private roomError(res: Extract<FranchiseReply, { op: "error" }>): void {
    const room = this.fr.room;
    this.stopBeat();
    if (room !== null) {
      room.busy = null;
      room.auto = "off";
    }
    console.error(`Franchise ${res.request} failed: ${JSON.stringify(res.error)}`);
    this.showSimError({ name: res.error.code, message: `${res.request}: ${JSON.stringify(res.error)}`, seed: room?.view?.seed ?? null, playCount: null });
  }

  /**
   * What the room does next, from the latest view: the recap when the draft is done; the next batch
   * while auto-draft runs; the board live when the user is on the clock; the rest of the league's
   * picks when his roster is full; else the picks up to his next turn. Waits while a request is out.
   */
  private advance(): void {
    const room = this.fr.room;
    const v = room?.view;
    if (room === null || v === null || v === undefined || room.busy !== null || room.beat !== null) return;
    // A screen over the room (the draft menu, its log, Settings, Compare) holds the draft: nothing new
    // goes out until the room is on top again (back() runs it then).
    if (this.roomHeld()) {
      room.deferred = true;
      return;
    }
    room.deferred = false;
    if (v.done) return this.openRecap();
    // Auto-draft, confirmed: it starts here, once nothing is out, whatever the last reply was (a pick,
    // a run, a refusal's refresh, the resume's setAutoDraft off); then roomAuto and roomAutoRun drive it.
    if (room.auto === "running") {
      if (room.autoSent !== true) this.startAutoDraft();
      return;
    }
    if (v.userOnClock) return this.goLive();
    if (v.picksUntilUser === null) {
      room.note = "Your roster is full.";
      return this.runRoom({ op: "runDraft", through: "end" });
    }
    this.runRoom({ op: "runDraft", through: "nextUserPick" });
  }

  /** Auto-draft, confirmed, with no request out: auto-draft on, then (roomAuto) its one run to the end. */
  private startAutoDraft(): void {
    const room = this.fr.room;
    if (room === null) return;
    room.busy = "";
    room.autoSent = true;
    this.frSend({ op: "setAutoDraft", on: true }, "roomAuto");
  }

  /** A screen is open over the draft room. */
  private roomHeld(): boolean {
    return this.fr.room !== null && this.top()?.id !== "draft" && this.stack.some((o) => o.id === "draft");
  }

  private runRoom(req: FranchiseRequest): void {
    const room = this.fr.room;
    if (room === null) return;
    room.busy = "";
    this.frSend(req, "roomRun");
    this.render();
  }

  private askPreview(): void {
    const room = this.fr.room;
    if (room === null) return;
    room.preview = undefined;
    this.frSend({ op: "autoPickPreview" }, "roomPreview");
  }

  /** The user is on the clock: the board is live, the digest is written, the preview asked. */
  private goLive(): void {
    const room = this.fr.room;
    const v = room?.view;
    if (room === null || v === null || v === undefined) return;
    room.digest = digestLine(v, (id) => this.nick(id));
    if (room.autoResumed === true) {
      room.autoResumed = false;
      room.note = "Auto-draft didn't finish. You're on the clock.";
    }
    this.askPreview();
    this.say(turnAnnouncement(v));
    this.render();
  }

  /** The per-pick reveal time for a beat of `n` picks (Decision 4); 0: no beat. */
  private revealMs(n: number): number {
    const m = this.motion?.draft;
    if (m === undefined) return 0;
    return revealStep(n, this.settings.speed, this.reducedMotion(), m);
  }

  /** F5b: reveals `picks` one at a time, then `then`. At Skip speed, with reduced motion or with no picks: `then` at once. */
  private startBeat(picks: readonly DraftPickEntry[], then: () => void): void {
    const room = this.fr.room;
    const step = this.revealMs(picks.length);
    if (room === null || step === 0) return then();
    // A beat that starts while a screen is over the room starts paused, and runs when the room is back on top.
    const held = this.roomHeld();
    room.beat = { picks, shown: 1, step, paused: held, menuPaused: held, timer: undefined, then };
    this.render();
    this.beatNext();
  }

  private beatNext(): void {
    const b = this.fr.room?.beat;
    if (b === null || b === undefined || b.paused) return;
    clearTimeout(b.timer);
    b.timer = setTimeout(() => {
      b.timer = undefined;
      if (this.fr.room?.beat !== b || b.paused) return;
      if (b.shown < b.picks.length) {
        b.shown++;
        this.render();
        this.beatNext();
      } else this.endBeat();
    }, b.step);
  }

  /** The beat ends (by itself, or Space): every pick shown, then the board. */
  private endBeat(): void {
    const room = this.fr.room;
    const b = room?.beat;
    if (room === null || b === null || b === undefined) return;
    clearTimeout(b.timer);
    room.beat = null;
    b.then();
    this.render();
  }

  /** Drops a running beat without its continuation (leaving the room, an error, auto-draft starting). */
  private stopBeat(): void {
    const room = this.fr.room;
    const b = room?.beat;
    if (room === null || b === null || b === undefined) return;
    clearTimeout(b.timer);
    room.beat = null;
  }

  private pauseBeat(on: boolean, menu = false): void {
    const b = this.fr.room?.beat;
    if (b === null || b === undefined) return;
    b.paused = on;
    b.menuPaused = on && menu;
    if (on) {
      clearTimeout(b.timer);
      b.timer = undefined;
    } else this.beatNext();
  }

  /** F6: the recap, once the draft is done. */
  private openRecap(): void {
    const room = this.fr.room;
    this.stopBeat();
    if (room !== null) {
      room.auto = "off";
      room.autoSent = false;
    }
    this.stack = [{ id: "title" }, { id: "draftRecap" }];
    this.highlight = 0;
    this.frSend({ op: "leagueSummaries" }, "recapSummaries");
    this.askNoteFacts("regularSeason");
    if (room !== null) {
      // The recap's own line, when it shows: "Draft complete. 41 of your picks were auto-drafted."
      const autos = room.view === null ? 0 : autoDraftedCount(room.view);
      this.say(autos > 0 ? `Draft complete. ${autos} of your picks were auto-drafted.` : "Draft complete.");
    }
    this.logRankView("recap", room?.view?.summaries.find((x) => x.teamId === room.view?.userTeam)?.ranks.team ?? null);
    this.render();
  }

  /** Save and exit (F5c): the room closes and the main menu opens. */
  private leaveRoom(): void {
    this.stopBeat();
    this.fr.room = null;
    this.stack = [{ id: "title" }];
    this.autoHighlight = true;
    this.highlight = 0;
    this.render();
  }

  /** The room's choices (keys, legend buttons): each clears the last status message and the extra-player guard first. */
  private roomAction(a: string, d: 1 | -1 = 1): void {
    const room = this.fr.room;
    const v = room?.view;
    if (room === null || room.auto === "running") return;
    const armed = room.armed;
    room.armed = null;
    room.note = null;
    this.status = "";
    if (a === "draftMenu") return this.openDraftMenu();
    if (room.beat !== null) {
      if (a === "feedSkip") this.endBeat();
      else if (a === "feedPause") this.pauseBeat(!room.beat.paused);
      return this.render();
    }
    if (v === null || v === undefined || v.done) return this.render();
    const { tab, columns, rows } = this.roomBoard();
    const p = rows[room.sel];
    switch (a) {
      case "draftPick": {
        if (!v.userOnClock) break;
        if (room.busy !== null) {
          room.note = room.busy === "" ? "Working..." : `Still drafting ${room.busy}...`;
          break;
        }
        if (p === undefined) {
          room.note = emptyBoardText(tab, v.availableCount > 0, this.touchPhone());
          break;
        }
        const act = enterAction(p, armed);
        if (act.t === "off") room.note = act.text;
        else if (act.t === "guard") {
          room.note = extraGuard(v.user.positions[p.position], this.touchPhone());
          room.armed = p.id;
        } else {
          room.busy = shortName(p.name);
          room.pickExtra = armed === p.id;
          this.frSend({ op: "pick", playerId: p.id }, "roomPick");
        }
        break;
      }
      case "draftTarget":
        // Like Enter and A, T waits while a draft request is out (the board may be about to change
        // under it), and while its own last press is unanswered (it reads the view it changes).
        if (room.busy !== null || room.targetOut) {
          room.note = room.busy === null || room.busy === "" ? "Working..." : `Still drafting ${room.busy}...`;
          break;
        }
        if (p === undefined) {
          room.note = emptyBoardText(tab, v.availableCount > 0, this.touchPhone());
          break;
        }
        room.targetOut = true;
        this.frSend({ op: "setTarget", playerId: p.id, on: !v.user.targets.includes(p.id) }, "roomTarget");
        break;
      case "draftAuto":
        if (!v.userOnClock) break;
        if (room.busy !== null) room.note = room.busy === "" ? "Working..." : `Still drafting ${room.busy}...`;
        else if (room.preview === null || room.preview === undefined) room.note = room.preview === null ? "Auto-pick isn't available." : "Working...";
        else {
          room.busy = shortName(room.preview.name);
          this.frSend({ op: "autoPick" }, "roomPick");
        }
        break;
      case "draftTab": {
        room.tab = (room.tab + d + DRAFT_TABS.length) % DRAFT_TABS.length;
        room.tabChanges = (room.tabChanges ?? 0) + 1;
        room.sel = 0;
        room.scroll = 0;
        room.detailUp = false;
        const next = this.roomBoard();
        if (!sortKeys(next.columns, room.themes).includes(room.sort)) room.sort = "overall";
        const b = this.roomBoard();
        this.say(boardAnnouncement(b.tab, room.sort, b.rows.length));
        break;
      }
      case "draftSort": {
        const keys = sortKeys(columns, room.themes);
        room.sort = keys[(keys.indexOf(room.sort) + d + keys.length) % keys.length] ?? "overall";
        room.detailUp = false;
        room.sel = 0;
        room.scroll = 0;
        this.say(boardAnnouncement(tab, room.sort, this.roomBoard().rows.length));
        break;
      }
      case "draftCompare":
        this.openCompare();
        return;
    }
    this.render();
  }

  /** Moves the board's highlight (Up, Down, Page Up, Page Down, Home, End, hover). The detail pane follows. */
  private roomMove(to: number): void {
    const room = this.fr.room;
    if (room === null) return;
    const n = this.roomBoard().rows.length;
    room.sel = Math.max(0, Math.min(n - 1, to));
    // The status line's message holds until the next key; any key disarms the extra-player guard.
    room.armed = null;
    room.note = null;
    this.revealPending = true;
    if (this.patchRoomMove()) return;
    this.render();
  }

  /**
   * The cheap path for a highlight move on the live board (playtest: ~200 ms a Down on All, where the
   * full rebuild re-attached and re-laid out ~1,800 rows): the board table stays in the page; only the
   * old and new selected lines, the table's active row, the detail pane, the skills line and the status
   * line change, and the new line scrolls into view. Nothing is re-sorted or rebuilt. False when the
   * page doesn't hold the cached board (another screen, the beat, a rebuild pending): render as before.
   */
  private patchRoomMove(): boolean {
    const room = this.fr.room;
    const v = room?.view ?? null;
    const c = room?.cache ?? null;
    if (room === null || v === null || c === null || room.beat !== null || this.top()?.id !== "draft" || c.view !== v || !c.table.isConnected) return false;
    const frame = this.root.menu.querySelector<HTMLElement>(".draft-room");
    if (frame === null || frame.getAttribute("inert") !== null || !frame.contains(c.table)) return false;
    const p = this.roomBoard().rows[room.sel];
    const tr = c.rows[room.sel];
    if (p === undefined || tr === undefined) return false;
    this.captureRoomScroll();
    const was = c.rows.find((x) => x.classList.contains("sel"));
    if (was !== tr) {
      if (was !== undefined) {
        was.classList.remove("sel");
        was.setAttribute("aria-selected", "false");
      }
      tr.classList.add("sel");
      tr.setAttribute("aria-selected", "true");
    }
    c.table.setAttribute("aria-activedescendant", `board-${p.id}`);
    const sheet = frame.querySelector<HTMLElement>(".room-detail");
    const detail = frame.querySelector<HTMLElement>(".draft-detail");
    if (sheet !== null) sheet.replaceWith(this.playerSheet(v));
    else if (detail !== null) detail.replaceWith(this.detailElement(v, null));
    const skills = frame.querySelector<HTMLElement>(".draft-skills");
    if (skills !== null) skills.textContent = this.roomSkills();
    if (this.phone()) {
      const label = this.phoneDraftLabel();
      const draft = frame.querySelector<HTMLElement>('.room-actions button[data-key="Enter"]');
      draft?.querySelector(".chip-label")?.replaceChildren(label);
      draft?.setAttribute("aria-label", label);
      const bar = frame.querySelector<HTMLElement>(".room-actions");
      if (bar !== null) this.dressTarget(bar);
    }
    this.renderStatus();
    this.placeRoomScroll();
    return true;
  }

  private openDraftMenu(): void {
    this.pauseBeat(true, true);
    this.openOverlay({ id: "draftMenu" });
  }

  private openCompare(): void {
    const room = this.fr.room;
    const v = room?.view;
    if (room === null || v === null || v === undefined) return;
    this.logDraftView("compare");
    this.logRankView("compare", v.summaries.find((x) => x.teamId === v.userTeam)?.ranks.team ?? null);
    const order = compareOrder(v.summaries, room.teams, "team");
    // With the room in one column the full tracker is here first: your row opens highlighted.
    const mine = Math.max(0, order.findIndex((s) => s.teamId === v.userTeam));
    this.openOverlay({ id: "compare", sort: 0, sel: this.roomLayout().columns === 1 ? mine : 0, teamId: null });
  }

  /** A team's roster (F9), from the recap, Compare teams or (later) the hub. */
  private openRoster(teamId: TeamId, pick = false, leader?: Pick<LeaderRow, "playerId" | "position">): void {
    this.logDraftView("roster", teamId);
    if (teamId === this.userTeamId()) this.logRankView("roster", null);
    // From Leaders: his season stats, on his unit, the cursor on him.
    const units = this.fr.league?.units;
    const unit = leader === undefined || units === undefined ? 0 : Math.max(0, UNIT_KEYS.findIndex((u) => units[u].includes(leader.position)));
    this.openOverlay({ id: "fRoster", teamId, unit, sel: 0, summary: null, ...(pick ? { pick } : {}), ...(leader === undefined ? {} : { stats: true, want: leader.playerId }) });
    this.askRoster(teamId);
  }

  private askRoster(teamId: TeamId): void {
    this.frSend({ op: "teamSummary", teamId }, "rosterSummary");
    if (this.pastDraft()) this.frSend({ op: "teamStats", teamId }, "rosterStats");
  }

  /** Season stats exist from the end of the draft on: before it no roster asks for them or shows them. */
  private pastDraft(): boolean {
    return this.fr.season !== null || this.fr.room?.recap != null;
  }

  /** What a roster's season stats have to show, or say instead. */
  private rosterStatsState(top: Extract<Overlay, { id: "fRoster" }>): StatsState {
    return statsState(top.season, top.season !== undefined && Object.keys(top.season.players).length === 0, this.fr.season?.view?.phase);
  }

  /** V on Roster: ratings or season stats, the cursor on the same man. */
  private rosterFlip(top: Extract<Overlay, { id: "fRoster" }>): void {
    top.stats = top.stats !== true;
    this.status = "";
    this.revealPending = true;
    this.say(top.stats ? rosterSay(this.rosterStatsState(top)) : "Ratings.");
    this.render();
  }

  /** F9's lines for its unit: positions from LeagueFacts.units, players in depth order. */
  private rosterLines(top: Extract<Overlay, { id: "fRoster" }>): RosterLine[] {
    const s = top.summary;
    const units = this.fr.league?.units;
    if (s === null || units === undefined) return [];
    const key = UNIT_KEYS[top.unit] ?? "offense";
    const weights = this.templates?.overallWeights ?? {};
    return (units[key] ?? []).flatMap((pos) => {
      const ps = s.positions[pos];
      if (ps === undefined) return [];
      const tag = orderTagAt(ps.players, pos, top.facts);
      return ps.players.map((p, i) => ({ p, depth: depthText(ps.players, i, ps.min, top.facts), skills: skillsText(p, weights), snaps: snapsCell(top.facts, p.id), yours: p.id === tag }));
    });
  }

  // ---------------------------------------------------------------- the depth chart (docs/specs/m5-rosters-design.md)

  /**
   * The season stats make a phone's rows taller, so the man Leaders opened the roster for is scrolled
   * to again, unless the player has scrolled or moved the highlight since.
   */
  private showRosterStats(top: Extract<Overlay, { id: "fRoster" }>, season: TeamSeasonStats): void {
    top.season = season;
    const { found } = top;
    delete top.found;
    if (found === undefined || this.top() !== top || this.root.menu.scrollTop !== found.scroll) return;
    if (this.rosterLines(top)[top.sel]?.p.id === found.id) this.revealPending = true;
  }

  /** A roster's newest reply: the highlight, and a player card open over it, stay on the same man. */
  private showRoster(top: Extract<Overlay, { id: "fRoster" }>, summary: FranchiseTeamSummary, facts: RosterFacts | undefined): void {
    const at = top.want ?? this.rosterLines(top)[top.sel]?.p.id;
    if (top.want !== undefined) {
      if (top.season === undefined) top.found = { id: top.want, scroll: null };
      delete top.want;
      this.revealPending = true;
    }
    top.summary = summary;
    if (facts === undefined) delete top.facts;
    else top.facts = facts;
    const players = this.rosterLines(top).map((l) => l.p);
    const now = players.findIndex((p) => p.id === at);
    // He was cut: the next man in the list, or the last.
    top.sel = now >= 0 ? now : Math.max(0, Math.min(top.sel, players.length - 1));
    this.backOn(top, players.map((p) => p.id));
    const card = this.top();
    if (card?.id !== "fCard" || this.stack.at(-2) !== top) return;
    const shown = players.findIndex((p) => p.id === card.players[card.index]?.id);
    if (shown < 0) return;
    card.players = players;
    card.index = shown;
  }

  /** The roster on screen, or under the player card on screen, and the man Move up and Automatic act on. */
  private orderAt(top: Overlay | undefined): { readonly roster: Extract<Overlay, { id: "fRoster" }>; readonly at: PlayerView | undefined } | null {
    if (top?.id === "fRoster") return { roster: top, at: this.rosterLines(top)[top.sel]?.p };
    const under = this.stack.at(-2);
    return top?.id === "fCard" && under?.id === "fRoster" ? { roster: under, at: top.players[top.index] } : null;
  }

  /** The roster's order keys: on the user's own roster and cards, never in Pick your guy's full roster. */
  private orderKeysOn(top: Overlay | undefined): OrderKeys | null {
    const o = this.orderAt(top);
    if (o === null || o.roster.pick === true) return null;
    if (o.roster.summary === null) return o.roster.teamId === this.userTeamId() && this.fr.season?.view?.health?.roster.order !== undefined ? ORDER_LOADING : null;
    return orderKeys(o.roster.facts, o.at === undefined ? [] : o.roster.summary.positions[o.at.position].players, o.at);
  }

  /** The order's standing status line, for the man under the cursor or on the card. */
  private orderStatus(top: Overlay | undefined): string {
    const o = this.orderAt(top);
    if (o === null || o.roster.pick === true || o.roster.summary === null || o.at === undefined) return "";
    const ps = o.roster.summary.positions[o.at.position];
    return orderNote(o.roster.facts, ps.players, o.at, ps.min, this.touchPhone());
  }

  /** Move up or Automatic, on the man the screen is on. */
  private changeOrder(top: Overlay, a: "fMoveUp" | "fAutomatic"): void {
    const at = this.orderAt(top)?.at;
    if (at === undefined) return;
    if (a === "fMoveUp") this.sendHeld({ op: "moveUpDepth", position: at.position, playerId: at.id }, "depthMove", ORDER_SAVE, at.id);
    else this.sendHeld({ op: "automaticDepth", position: at.position }, "depthAuto", ORDER_SAVE, at.id);
  }

  /** The new order: on the roster and the card at once, said, and saved. What else counts who starts is asked again. */
  private onDepthReply(intent: "depthMove" | "depthAuto", res: FranchiseReply): void {
    const mover = this.fr.season?.saveHold?.mover;
    if (res.op !== "depth" || mover === undefined) {
      // Refused: nothing changed. The keys say why once the roster is fresh.
      console.warn(`Franchise depth change refused: ${JSON.stringify(res.op === "error" ? res.error : res.op)}`);
      this.status = "The order didn't change.";
      this.askOpenRosters();
      return this.settleHold();
    }
    const { summary, roster } = res;
    const s = this.fr.season;
    if (s?.mine !== undefined) s.mine = { summary, facts: roster };
    for (const o of this.stack) if (o.id === "fRoster" && o.teamId === summary.teamId) this.showRoster(o, summary, roster);
    const ps = Object.values(summary.positions).find((x) => x.players.some((p) => p.id === mover));
    if (ps !== undefined) {
      this.status = intent === "depthMove" ? movedText(ps.players, roster, mover) : automaticText(ps.position);
      this.say(this.status);
    }
    // On the roster the highlight went with him; the card is where it was.
    if (this.top()?.id === "fRoster") this.revealPending = true;
    this.teamChanged(summary);
    this.frSend({ op: "save" }, "heldSave");
    this.frSend({ op: "seasonView" }, "seasonView");
    if (this.fr.room?.recap != null) this.frSend({ op: "leagueSummaries" }, "recapSummaries");
  }

  /** A roster opened from Pregame changed: Pregame's teams follow. */
  private teamChanged(summary: FranchiseTeamSummary): void {
    const play = this.franchisePlay();
    if (play === null || !play.summaries.has(summary.teamId)) return;
    play.summaries.set(summary.teamId, summary);
    this.buildFranchiseMatchup(play);
  }

  /** The rosters on the stack, asked again. */
  private askOpenRosters(): void {
    for (const o of this.stack) if (o.id === "fRoster") this.askRoster(o.teamId);
  }

  /**
   * Keys of the slice 2 screens with lists or their own keys (F5, F5b, F5c3, F5d, F9). True when
   * handled. A held key never drafts in the room (Decision 6); the highlight's keys repeat.
   */
  private draftKey(e: KeyboardEvent): boolean {
    const top = this.top();
    const k = e.key;
    const done = (): boolean => {
      e.preventDefault();
      return true;
    };
    const move = (sel: number, n: number, page: number): number | null =>
      k === "ArrowDown" ? sel + 1 : k === "ArrowUp" ? sel - 1 : k === "PageDown" ? sel + page : k === "PageUp" ? sel - page : k === "Home" ? 0 : k === "End" ? n - 1 : null;
    if (top?.id === "draft") {
      const room = this.fr.room;
      if (room === null) return false;
      // Auto-drafting: every key does nothing until the recap, Esc included (FR10).
      if (room.auto === "running") return done();
      // A held key never drafts, targets or opens anything (Decision 6); held arrows, Page Up and
      // Down, Home and End still move the highlight, and held Left and Right or S still step.
      if (e.repeat && !["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", "ArrowLeft", "ArrowRight", "s", "S"].includes(k)) return done();
      if (room.beat !== null) {
        if (k === " ") this.roomAction("feedSkip");
        else if (k === "p" || k === "P") this.roomAction("feedPause");
        else if (k === "Escape" || k === "Backspace") this.roomAction("draftMenu");
        else return false;
        return done();
      }
      const to = move(room.sel, this.roomBoard().rows.length, 10);
      if (to !== null) {
        this.roomMove(to);
        return done();
      }
      // Needs & Roster sheet (phones or narrow/short desktop frames): Esc closes it before opening the draft menu.
      if (room.needsUp === true && (k === "Escape" || k === "Backspace")) {
        this.showNeedsSheet(false);
        return done();
      }
      // On a phone, I opens the highlighted player's sheet and closes it, as a tap on his row does; Esc closes it too.
      if (this.phone()) {
        const shut = room.detailUp === true;
        if (k === "i" || k === "I" || (shut && (k === "Escape" || k === "Backspace"))) {
          this.showPlayerSheet(!shut);
          return done();
        }
      }
      const action = k === "Enter" ? "draftPick" : k === "t" || k === "T" ? "draftTarget" : k === "a" || k === "A" ? "draftAuto" : k === "ArrowLeft" || k === "ArrowRight" ? "draftTab" : k === "s" || k === "S" ? "draftSort" : k === "c" || k === "C" ? "draftCompare" : k === "Escape" || k === "Backspace" ? "draftMenu" : null;
      if (action === null) return false;
      this.roomAction(action, k === "ArrowLeft" || (k === "S" && e.shiftKey) ? -1 : 1);
      return done();
    }
    if (top?.id === "compare") {
      const v = this.fr.room?.view;
      const n = v?.summaries.length ?? 0;
      const to = move(top.sel, n, 10);
      if (to !== null) {
        top.sel = Math.max(0, Math.min(n - 1, to));
        this.revealPending = true;
        this.render();
        return done();
      }
      if (k === "s" || k === "S") {
        this.pick("S");
        return done();
      }
      if (k === "Enter" && !e.repeat) {
        this.pick("Enter");
        return done();
      }
      return false;
    }
    if (top?.id === "draftLog") {
      const n = this.logEntries(top).length;
      const to = move(top.sel, n, 10);
      if (to === null) return false;
      top.sel = Math.max(0, Math.min(n - 1, to));
      this.revealPending = true;
      this.render();
      return done();
    }
    if (top?.id === "fRoster") {
      const n = this.rosterLines(top).length;
      const to = move(top.sel, n, 10);
      if (to !== null) {
        top.sel = Math.max(0, Math.min(Math.max(0, n - 1), to));
        this.status = "";
        this.revealPending = true;
        this.render();
        return done();
      }
      if (k === "ArrowLeft" || k === "ArrowRight") {
        top.unit = (top.unit + (k === "ArrowRight" ? 1 : 2)) % 3;
        this.status = "";
        top.sel = 0;
        this.render();
        return done();
      }
      if (k === "Enter" && !e.repeat) {
        this.pick("Enter");
        return done();
      }
    }
    if (top?.id === "fRoster" && /^v$/i.test(k) && top.pick !== true && this.pastDraft()) {
      if (!e.repeat) this.pick("V");
      return done();
    }
    // Move up and Automatic, on the roster and on the card opened from it.
    if ((top?.id === "fRoster" || top?.id === "fCard") && /^[ma]$/i.test(k) && this.orderKeysOn(top) !== null) {
      if (!e.repeat) this.pick(k.toUpperCase());
      return done();
    }
    if (top?.id === "fCard" && /^c$/i.test(k) && this.cutKey(top) !== null) {
      if (!e.repeat) this.pick("C");
      return done();
    }
    return false;
  }

  /** The draft log's lines in display order (newest round first). */
  private logEntries(top: Extract<Overlay, { id: "draftLog" }>): DraftPickEntry[] {
    const v = this.fr.room?.view;
    if (v === null || v === undefined) return [];
    return draftLogRounds(v.picks, v.userTeam, top.mine).flatMap((r) => [...r.picks]);
  }

  /** The slice 2 screens' row actions (pickRow, legend buttons). True when handled. */
  private draftAct(top: Overlay, a: string): boolean {
    const room = this.fr.room;
    switch (a) {
      case "fMoveUp":
      case "fAutomatic":
        if (!this.holdAction(top, a)) this.changeOrder(top, a);
        return true;
      case "draftPick":
      case "draftTarget":
      case "draftAuto":
      case "draftTab":
      case "draftSort":
      case "draftCompare":
      case "draftMenu":
      case "feedSkip":
      case "feedPause":
        this.roomAction(a);
        return true;
      case "draftAutoAsk":
        this.openOverlay({ id: "draftAutoConfirm" });
        return true;
      case "draftAutoGo":
        if (room === null) return true;
        // F5c2 confirmed: back to the room, auto-draft on, then one runDraft to the end (FR10). A beat
        // the menu opened over is dropped: those picks are made, and the recap counts them.
        this.stack = [{ id: "title" }, { id: "draft" }];
        this.stopBeat();
        room.auto = "running";
        room.autoSent = false;
        room.autoPicks = room.view === null ? 0 : picksLeft(room.view);
        room.note = null;
        this.say(`Auto-drafting your ${room.autoPicks} ${room.autoPicks === 1 ? "pick" : "picks"}.`);
        // A request still out is answered first; advance() starts auto-draft once none is (FR10's one save).
        this.advance();
        if (room.view !== null && !room.view.done) {
          const round = room.view.round;
          this.draftLog(room.view, (d) => (d.handOffRounds = [...(d.handOffRounds ?? []), round]));
        }
        this.render();
        return true;
      case "draftLog":
        this.openOverlay({ id: "draftLog", mine: false, sel: 0 });
        return true;
      case "logShow":
        if (top.id === "draftLog") {
          top.mine = !top.mine;
          top.sel = 0;
        }
        this.render();
        return true;
      case "draftExit":
        this.frSend({ op: "save" }, "exitSave");
        return true;
      case "compareSort":
        if (top.id === "compare" && room !== null && room.view !== null) {
          const was = compareOrder(room.view.summaries, room.teams, COMPARE_SORTS[top.sort] as CompareSort)[top.sel]?.teamId;
          top.sort = (top.sort + 1) % COMPARE_SORTS.length;
          const order = compareOrder(room.view.summaries, room.teams, COMPARE_SORTS[top.sort] as CompareSort);
          top.sel = Math.max(0, order.findIndex((s) => s.teamId === was));
        }
        this.render();
        return true;
      case "compareRoster":
        if (top.id === "compare" && room !== null && room.view !== null) {
          const t = compareOrder(room.view.summaries, room.teams, COMPARE_SORTS[top.sort] as CompareSort)[top.sel];
          if (t !== undefined) this.openRoster(t.teamId);
        }
        return true;
      case "recapRoster": {
        const v = room?.view;
        const id = v?.userTeam ?? this.fr.stored?.team.id;
        if (id !== undefined) this.openRoster(id);
        return true;
      }
      case "fUnit":
        if (top.id === "fRoster") {
          top.unit = (top.unit + 1) % 3;
          top.sel = 0;
        }
        this.render();
        return true;
      case "fStats":
        if (top.id === "fRoster") this.rosterFlip(top);
        return true;
      case "fCard":
        if (top.id === "fRoster") {
          const lines = this.rosterLines(top);
          if (lines.length > 0) {
            this.openOverlay({ id: "fCard", players: lines.map((l) => l.p), index: Math.min(top.sel, lines.length - 1), teamId: top.teamId });
          }
        }
        return true;
      case "fPrev":
      case "fNext":
        this.status = "";
        if (top.id === "fCard") top.index = Math.max(0, Math.min(top.players.length - 1, top.index + (a === "fNext" ? 1 : -1)));
        this.render();
        return true;
      default:
        return false;
    }
  }

  // ------------------------------------------------------------ franchise mode (slice 3: the season, F7 to F12)

  /** The user's team: the stored record's, or the draft room's while it is open. */
  private userTeamId(): TeamId | null {
    return this.fr.stored?.team.id ?? this.fr.room?.view?.userTeam ?? null;
  }

  /** A team's nickname: the season's teams reply, the room's, or its id until one lands. */
  private seasonNick(id: TeamId): string {
    return this.fr.season?.teams.find((t) => t.id === id)?.nickname ?? this.fr.room?.teams.find((t) => t.id === id)?.nickname ?? (this.fr.stored?.team.id === id ? this.fr.stored.team.nickname : id);
  }

  private seasonTeam(id: TeamId): FranchiseTeam | undefined {
    return this.fr.season?.teams.find((t) => t.id === id) ?? this.fr.room?.teams.find((t) => t.id === id) ?? (this.fr.stored?.team.id === id ? this.fr.stored.team : undefined);
  }

  /** The season's state, made on first use (the room's teams carry over). */
  private ensureSeason(): SeasonFront {
    const fr = this.fr;
    fr.season ??= { view: null, standings: null, bracket: null, summaries: null, teams: [...(fr.room?.teams ?? [])], peek: undefined, week: null, play: null, afterGame: null, training: null, offerPick: false };
    return fr.season;
  }

  /** Asks the worker for the season view, standings and bracket (the teams once, the summaries when asked or held). */
  private refreshSeason(o: { readonly summaries?: boolean } = {}): void {
    const s = this.ensureSeason();
    this.frSend({ op: "seasonView" }, "seasonView");
    this.frSend({ op: "standings" }, "seasonStandings");
    this.frSend({ op: "bracket" }, "seasonBracket");
    const seed = this.fr.stored?.seed ?? this.fr.room?.view?.seed;
    if ((s.teams.length === 0 || this.fr.league === null) && seed !== undefined) this.frSend({ op: "teams", seed }, "seasonTeams");
    if (o.summaries === true || s.summaries !== null) {
      this.frSend({ op: "leagueSummaries" }, "seasonSummaries");
      this.frSend({ op: "leaders" }, "seasonLeaders");
    }
    this.askTraining();
    if (this.movesOn()) this.askMine();
  }

  // ---------------------------------------------------------------- the front office (docs/specs/m6a-screens-build.md)

  /** Whether the open franchise has roster moves: its league facts, or the stored record until they are in. The only reader of the switch. */
  private movesOn(): boolean {
    return this.fr.league?.movesOn === true || savedMovesOn(this.fr.record?.save);
  }

  private askMine(): void {
    const me = this.userTeamId();
    if (me !== null) this.frSend({ op: "teamSummary", teamId: me }, "myTeam");
  }

  /** The free agents, asked again when the list is open. */
  private askFree(): void {
    if (this.stack.some((o) => o.id === "freeAgents")) this.frSend({ op: "freeAgents" }, "freeAgents");
  }

  private moveWords(): MoveWords {
    return { nick: (id) => this.seasonNick(id), phase: this.fr.season?.view?.phase ?? null };
  }

  /** "52 of 53 on your roster", or null until the count is in. */
  private rosterCount(): string | null {
    const mine = this.fr.season?.mine;
    const rounds = this.fr.league?.rounds;
    return mine === undefined || rounds === undefined ? null : rosterCount(mine.summary.playerCount, rounds);
  }

  /** The front office screens' replies. */
  private onOfficeReply(intent: "myTeam" | "freeAgents" | "movePreview" | "moveMade", res: FranchiseReply, id: number | undefined): void {
    const s = this.fr.season;
    if (s === null) return;
    if (intent === "moveMade") return this.onMoveMade(res);
    if (intent === "myTeam") {
      if (res.op !== "teamSummary") return console.error(`Franchise teamSummary for the front office failed: ${JSON.stringify(res)}`);
      const list = this.stack.find((o): o is Extract<Overlay, { id: "freeAgents" }> => o.id === "freeAgents");
      const at = list === undefined ? undefined : this.freeLines(list)[list.sel]?.p.id;
      s.mine = { summary: res.summary, ...(res.roster === undefined ? {} : { facts: res.roster }) };
      // The order by place follows the roster: the highlight stays on its man.
      if (list !== undefined) this.freeSelect(list, at);
      const card = this.stack.find((o): o is Extract<Overlay, { id: "faCard" }> => o.id === "faCard");
      if (card !== undefined) this.askSign(card);
      return;
    }
    if (intent === "freeAgents") {
      const top = this.stack.find((o): o is Extract<Overlay, { id: "freeAgents" }> => o.id === "freeAgents");
      if (res.op !== "freeAgents") console.error(`Franchise freeAgents failed: ${JSON.stringify(res)}`);
      if (top === undefined) return;
      const at = this.freeLines(top)[top.sel]?.p.id;
      top.failed = res.op !== "freeAgents";
      top.players = res.op === "freeAgents" ? res.players : null;
      this.freeSelect(top, at);
      this.backOn(top, this.freeLines(top).map((l) => l.p.id));
      const card = this.stack.find((o): o is Extract<Overlay, { id: "faCard" }> => o.id === "faCard");
      const players = this.freeLines(top).map((l) => l.p);
      const now = players.findIndex((p) => p.id === card?.players[card.index]?.id);
      if (card !== undefined && now >= 0) {
        card.players = players;
        card.index = now;
      }
      return;
    }
    const asked = this.stack.find((o): o is Extract<Overlay, { id: "moveSheet" | "faCard" }> => (o.id === "moveSheet" || o.id === "faCard") && o.previewId === id);
    if (asked === undefined) return;
    if (res.op !== "move") {
      console.error(`Franchise evaluateMove failed: ${JSON.stringify(res)}`);
      asked.preview = { answer: { code: "badMove", reason: "badId" }, before: null, after: null, moves: [] };
      return;
    }
    asked.preview = res.preview;
    this.moveRefused(res.preview.answer, asked.id === "moveSheet");
  }

  /** The highlight on this man in the free agents, or where it was, inside the list. */
  private freeSelect(top: Extract<Overlay, { id: "freeAgents" }>, id: string | undefined): void {
    const lines = this.freeLines(top);
    const now = lines.findIndex((l) => l.p.id === id);
    top.sel = now >= 0 ? now : Math.max(0, Math.min(top.sel, lines.length - 1));
  }

  /** A failed save has put the man of the move back: the highlight goes back to him too, unless it has moved on since. */
  private backOn(top: Extract<Overlay, { id: "freeAgents" | "fRoster" }>, ids: readonly string[]): void {
    const m = this.movedBack;
    const i = m == null || m.list !== top ? -1 : ids.indexOf(m.from);
    if (m == null || i < 0) return;
    if (ids[top.sel] === m.to) top.sel = i;
    this.movedBack = null;
  }
  private movedBack: MovedOn | null = null;

  /** Asks what signing the man on the card would do, when that could turn Sign on. */
  private askSign(card: Extract<Overlay, { id: "faCard" }>): void {
    const p = card.players[card.index];
    const s = this.fr.season;
    card.preview = null;
    card.previewId = p === undefined || !signAsks(p, s?.view ?? null, this.myTeam(), this.fr.league?.rounds ?? 0) ? 0 : this.frSend({ op: "evaluateMove", move: { sign: p.id, cut: null } }, "movePreview");
  }

  /** The user's team with the order he has stored. */
  private myTeam(): MyTeam | null {
    const mine = this.fr.season?.mine;
    return mine === undefined ? null : { ...mine, stored: savedOrder(this.fr.record?.save) };
  }

  /** What a refusal calls for beyond its sentence: an app fault is logged, and lists it proves old are asked for again. `team`: his team too, which asks the card's preview again. */
  private moveRefused(a: MoveAnswer, team = true): void {
    if (moveFault(a)) console.error(`Roster move the screens should not send: ${JSON.stringify(a)}`);
    if (!moveFault(a) && a.code !== "notFree") return;
    this.askFree();
    if (!team) return;
    this.askMine();
    this.askOpenRosters();
  }

  /** The move is made: back to his list on the next man, said and saved, and all it changes asked for again. Refused: why, and nothing changed. */
  private onMoveMade(res: FranchiseReply): void {
    const s = this.fr.season;
    // Where the move was made: the sheet, else the card a signing needs no sheet for.
    const made = (id: "moveSheet" | "faCard"): Extract<Overlay, { id: "moveSheet" | "faCard" }> | undefined => this.stack.find((o): o is Extract<Overlay, { id: "moveSheet" | "faCard" }> => o.id === id);
    const sheet = made("moveSheet") ?? made("faCard");
    if (s === null) return;
    if (res.op !== "moveMade" || res.answer.code !== "accepted") {
      if (res.op === "moveMade") {
        if (sheet !== undefined) sheet.preview = { answer: res.answer, before: null, after: null, moves: [] };
        this.moveRefused(res.answer);
        this.status = sentence(moveOff(res.answer, this.moveWords()) ?? "nothing changed");
      } else {
        console.error(`Franchise makeMove failed: ${JSON.stringify(res)}`);
        this.status = "This move can't be made.";
      }
      return this.settleHold();
    }
    const of = (kind: "cut" | "sign"): string | undefined => res.moves.find((m) => m.kind === kind)?.playerId;
    const team = this.myTeam();
    const cut = playersById(team?.summary ?? null).get(of("cut") ?? "") ?? null;
    if (s.saveHold !== undefined && s.mine !== undefined) s.saveHold.team = s.mine;
    const free = this.stack.find((o): o is Extract<Overlay, { id: "freeAgents" }> => o.id === "freeAgents");
    const sign = free?.players?.find((p) => p.id === of("sign")) ?? null;
    while (["moveSheet", "whoGoes", "faCard", "fCard"].includes(this.top()?.id ?? "")) this.back();
    // The preview's team is the team now: no list waits a reply to follow.
    const after = sheet?.preview?.after ?? null;
    const list = this.top();
    const at = (): string | undefined => (list?.id === "freeAgents" ? this.freeLines(list)[list.sel]?.p.id : list?.id === "fRoster" ? this.rosterLines(list)[list.sel]?.p.id : undefined);
    const from = at();
    if (free !== undefined && sign !== null) {
      const lines = this.freeLines(free);
      const i = lines.findIndex((l) => l.p.id === sign.id);
      const next = (lines[i + 1] ?? lines[i - 1])?.p.id;
      free.players = (free.players ?? []).filter((p) => p.id !== sign.id);
      if (after !== null) s.mine = { ...s.mine, summary: after };
      this.freeSelect(free, i === free.sel ? next : lines[free.sel]?.p.id);
    }
    if (after !== null) {
      s.mine = { ...s.mine, summary: after };
      for (const o of this.stack) if (o.id === "fRoster" && o.teamId === after.teamId) this.showRoster(o, after, o.facts);
      this.teamChanged(after);
    }
    if (s.saveHold !== undefined && list !== undefined && from !== undefined) s.saveHold.moved = { list, from, to: at() };
    if (list?.id === "fRoster" || list?.id === "freeAgents") this.revealPending = true;
    this.cutAt = performance.now();
    if (cut !== null || sign !== null) {
      this.status = moveDone(cut, sign, team, after);
      this.say(this.status);
    }
    this.frSend({ op: "save" }, "heldSave");
    this.askMine();
    this.askFree();
    this.askOpenRosters();
    this.frSend({ op: "seasonView" }, "seasonView");
    this.askTraining();
    if (s.summaries !== null) this.frSend({ op: "leagueSummaries" }, "seasonSummaries");
  }

  /** When the last cut or signing closed its screen, until another key is pressed; null after that. */
  private cutAt: number | null = null;

  /**
   * The press that cut or signed a man, or marked one to go, still held or pressed a second time, does
   * nothing more: not on the screen it was made on, nor on the one it goes back to. Every key that could
   * act there counts; one that only moves about, Tab and Esc are his next press.
   */
  private leftoverCut(e: KeyboardEvent): boolean {
    if (e.repeat && e.key === "1" && this.top()?.id === "moveSheet") return true;
    if (this.cutAt == null) return false;
    if (!/^(Arrow|Page|Home|End|Tab|Escape|F\d)/.test(e.key) && (e.repeat || performance.now() - this.cutAt < SECOND_PRESS_MS)) return true;
    this.cutAt = null;
    return false;
  }

  /** The user's own man on the card, once the season is in: why he can't be cut, or null when the card has no Cut. No card reached from the draft recap has one. */
  private cutKey(top: Overlay | undefined): { readonly off: string | null } | null {
    const o = top?.id === "fCard" ? this.orderAt(top) : null;
    const v = this.fr.season?.view ?? null;
    if (o === null || o.at === undefined || o.roster.pick === true || o.roster.summary === null || v === null) return null;
    if (this.stack.some((x) => x.id === "draftRecap")) return null;
    if (o.roster.teamId !== this.userTeamId() || !this.movesOn()) return null;
    return { off: cutOff(v, o.roster.summary, o.at) };
  }

  private freeLines(top: Extract<Overlay, { id: "freeAgents" }>): FreeLine[] {
    return freeLines(top.players ?? [], this.myTeam(), FREE_TABS[top.tab] ?? "All", FREE_SORTS[top.sort] ?? "overall");
  }

  /** Another position or order: the list starts at its top. */
  private setFree(top: Extract<Overlay, { id: "freeAgents" }>, to: { readonly tab?: number; readonly sort?: number }): void {
    top.tab = to.tab ?? top.tab;
    top.sort = to.sort ?? top.sort;
    top.sel = 0;
    this.status = "";
    this.revealPending = true;
    this.say(to.sort === undefined ? `${FREE_TABS[top.tab] ?? ""}.` : `Sorted by ${FREE_SORT_LABEL[FREE_SORTS[top.sort] ?? "overall"]}.`);
    this.render();
  }

  /** Free agents' keys: the list, Left and Right the position, S the order, Enter his card. True when handled. */
  private freeKey(e: KeyboardEvent, top: Extract<Overlay, { id: "freeAgents" }>): boolean {
    const k = e.key;
    const n = this.freeLines(top).length;
    const to = k === "ArrowDown" ? top.sel + 1 : k === "ArrowUp" ? top.sel - 1 : k === "PageDown" ? top.sel + 10 : k === "PageUp" ? top.sel - 10 : k === "Home" ? 0 : k === "End" ? n - 1 : null;
    if (to !== null) {
      top.sel = Math.max(0, Math.min(Math.max(0, n - 1), to));
      this.status = "";
      this.revealPending = true;
      this.render();
    } else if (k === "ArrowLeft" || k === "ArrowRight") this.setFree(top, { tab: (top.tab + (k === "ArrowRight" ? 1 : FREE_TABS.length - 1)) % FREE_TABS.length });
    else if (/^s$/i.test(k)) {
      if (!e.repeat) this.pick("S");
    } else if (k === "Enter") {
      if (!e.repeat) this.pick("Enter");
    } else return false;
    e.preventDefault();
    return true;
  }

  /** Who goes' keys: the list and Enter. True when handled. */
  private whoKey(e: KeyboardEvent, top: Extract<Overlay, { id: "whoGoes" }>): boolean {
    const k = e.key;
    const n = this.whoLines(top).length;
    const to = k === "ArrowDown" ? top.sel + 1 : k === "ArrowUp" ? top.sel - 1 : k === "PageDown" ? top.sel + 10 : k === "PageUp" ? top.sel - 10 : k === "Home" ? 0 : k === "End" ? n - 1 : null;
    if (to !== null) {
      top.sel = Math.max(0, Math.min(Math.max(0, n - 1), to));
      this.status = "";
      this.revealPending = true;
      this.render();
    } else if (k === "Enter") {
      if (!e.repeat) this.pick("Enter");
    } else return false;
    e.preventDefault();
    return true;
  }

  private whoLines(top: Extract<Overlay, { id: "whoGoes" }>): WhoLine[] {
    const t = top.trade;
    if (t === undefined) return whoLines(this.myTeam(), top.sign, this.fr.league?.rounds ?? 0);
    const theirs = playersById(t.partner);
    const team: MyTeam | null = t.user === null ? null : { summary: t.user, ...(t.facts?.user === undefined ? {} : { facts: t.facts.user }) };
    return tradeWhoLines(team, t.offer, t.offer.get.flatMap((id) => theirs.get(id) ?? []), this.tradeOver(t));
  }

  /** How many of his men the offer needs cut, in a franchise with roster moves. */
  private tradeOver(t: TradeFront): number {
    return this.movesOn() ? overBy(t.offer, t.user, this.fr.league?.rounds ?? 0) : 0;
  }

  /** The offer changed: its marks still fit it, the answer to the old one goes, and the new one is asked about. */
  private tradeChanged(t: TradeFront, offer: OfferDraft): void {
    t.offer = this.movesOn() ? fitCuts(offer, overBy(offer, t.user, this.fr.league?.rounds ?? 0)) : offer;
    t.answer = null;
    this.requestPreview(t);
  }

  /** Marks the man under the highlight to go with the trade, or keeps him. With enough marked, back to the trade. */
  private markToGo(top: Extract<Overlay, { readonly trade: TradeFront }>, p: PlayerView): void {
    const now = performance.now();
    // The second press of one that has just done it.
    if (top.last?.id === p.id && now - top.last.at < SECOND_PRESS_MS) return;
    top.last = { id: p.id, at: now };
    const t = top.trade;
    const over = this.tradeOver(t);
    const marked = t.offer.cuts?.includes(p.id) !== true;
    this.tradeAfterNo(t, "changed");
    this.tradeChanged(t, markCut(t.offer, p.id, over));
    const left = over - (t.offer.cuts?.length ?? 0);
    const words = markedText(p, marked, left);
    if (marked && left === 0) {
      this.back();
      const under = this.top();
      // The second tap or Enter behind this one does nothing on the trade screen.
      if (under !== undefined) this.moveScreen = { top: under, at: now };
      this.cutAt = now;
      this.revealPending = true;
    }
    this.status = words;
    this.say(words);
    this.render();
  }

  /** The man before or after on the free agent card; the list under it follows. */
  private stepFree(top: Extract<Overlay, { id: "faCard" }>, d: 1 | -1): void {
    top.index = Math.max(0, Math.min(top.players.length - 1, top.index + d));
    this.status = "";
    // A Sign him kept until a save settles was for the man before.
    const hold = this.fr.season?.saveHold;
    if (hold !== undefined) hold.next = hold.next.filter((n) => n.top !== top);
    const list = this.stack.at(-2);
    if (list?.id === "freeAgents") this.freeSelect(list, top.players[top.index]?.id);
    this.askSign(top);
    this.render();
  }

  /** The sheet of a move, asked for as it will be sent. On its Esc row: Enter pressed twice makes no move. */
  private openMoveSheet(cut: PlayerView, sign: FreeAgent | null): void {
    const previewId = this.frSend({ op: "evaluateMove", move: { sign: sign?.id ?? null, cut: cut.id } }, "movePreview");
    this.openOverlay({ id: "moveSheet", cut, sign, preview: null, previewId });
    this.highlight = Math.max(0, (this.screenModel()?.rows.length ?? 1) - 1);
    this.render();
  }

  /** The highlight on the row just picked, by its key too: Esc comes back to it. */
  private markRow(action: string): void {
    this.highlight = Math.max(0, this.screenModel()?.rows.findIndex((r) => r.action === action) ?? 0);
  }

  /** The front office's row actions. True when handled. */
  private officeAct(top: Overlay, a: string): boolean {
    switch (a) {
      case "hubOffice":
        this.markRow(a);
        this.openOverlay({ id: "office" });
        this.highlight = Math.max(0, this.screenModel()?.rows.findIndex((r) => r.on) ?? 0);
        this.render();
        return true;
      case "officeFree":
        this.markRow(a);
        this.openOverlay({ id: "freeAgents", tab: 0, sort: 0, sel: 0, players: null, failed: false });
        this.askFree();
        this.askMine();
        return true;
      case "faPosition":
        if (top.id === "freeAgents") this.setFree(top, { tab: (top.tab + 1) % FREE_TABS.length });
        return true;
      case "faSort":
        if (top.id === "freeAgents") this.setFree(top, { sort: (top.sort + 1) % FREE_SORTS.length });
        return true;
      case "fCut": {
        const at = this.orderAt(top);
        if (at?.at === undefined) return true;
        // Back on the roster, the highlight is on him, or on the next man once he is cut.
        const i = this.rosterLines(at.roster).findIndex((l) => l.p.id === at.at?.id);
        if (i >= 0) at.roster.sel = i;
        this.openMoveSheet(at.at, null);
        return true;
      }
      case "moveDo":
        if (top.id === "moveSheet") this.sendHeld({ op: "makeMove", move: { sign: top.sign?.id ?? null, cut: top.cut.id } }, "moveMade", moveSave(top.cut, top.sign));
        return true;
      case "faCard":
        if (top.id === "freeAgents") {
          const players = this.freeLines(top).map((l) => l.p);
          const card: Extract<Overlay, { id: "faCard" }> = { id: "faCard", players, index: Math.min(top.sel, players.length - 1), preview: null, previewId: 0 };
          this.askSign(card);
          this.openOverlay(card);
        }
        return true;
      case "faPrev":
      case "faNext":
        if (top.id === "faCard") this.stepFree(top, a === "faNext" ? 1 : -1);
        return true;
      case "moveSign": {
        const p = top.id === "faCard" ? top.players[top.index] : undefined;
        const mine = this.fr.season?.mine;
        if (p === undefined || mine === undefined) return true;
        this.markRow(a);
        if (roomNeeded(p, mine.summary, this.fr.league?.rounds ?? 0) === null) this.sendHeld({ op: "makeMove", move: { sign: p.id, cut: null } }, "moveMade", moveSave(null, p));
        else {
          const sel = Math.max(0, whoLines(mine, p, this.fr.league?.rounds ?? 0).findIndex((l) => l.off === null));
          this.revealPending = true;
          this.openOverlay({ id: "whoGoes", sign: p, sel });
        }
        return true;
      }
      case "whoPick": {
        const l = top.id === "whoGoes" ? this.whoLines(top)[top.sel] : undefined;
        if (top.id !== "whoGoes" || l === undefined) return true;
        if (top.trade === undefined) this.openMoveSheet(l.p, top.sign);
        else this.markToGo(top, l.p);
        return true;
      }
      default:
        return false;
    }
  }

  private moveSheetModel(top: Extract<Overlay, { id: "moveSheet" }>): ScreenModel {
    const roster = this.stack.find((o): o is Extract<Overlay, { id: "fRoster" }> => o.id === "fRoster");
    const team: MyTeam | undefined = roster?.summary == null ? this.fr.season?.mine : { summary: roster.summary, ...(roster.facts === undefined ? {} : { facts: roster.facts }) };
    const guy = this.training()?.project ?? null;
    return cutSheetScreen({ cut: top.cut, sign: top.sign, off: sheetOff(top.preview, this.moveWords()), body: team === undefined ? [] : cutLines({ cut: top.cut, sign: top.sign, team, preview: top.preview, guy: guy?.playerId === top.cut.id ? guy.name : null }) });
  }

  private freeCardModel(top: Extract<Overlay, { id: "faCard" }>): ScreenModel {
    const p = top.players[top.index];
    const o = { view: this.fr.season?.view ?? null, team: this.myTeam(), rounds: this.fr.league?.rounds ?? 0, preview: top.preview };
    return freeCardScreen({ hasPrev: top.index > 0, hasNext: top.index < top.players.length - 1, sign: p === undefined ? { off: "checking" } : signRow({ p, ...o }, this.moveWords()) });
  }

  /** The free agent card's body: the player card's block with no team or number, then what signing him does. */
  private freeCardBody(top: Extract<Overlay, { id: "faCard" }>): HTMLElement[] {
    const p = top.players[top.index];
    if (p === undefined) return [];
    const rated = (k: string, value: number | undefined): PlayerCardModel["ratings"][number] => ({ label: ratingLabel(k), value: value ?? 0 });
    const model: PlayerCardModel = {
      name: p.name,
      position: p.position,
      number: null,
      overall: p.overall,
      team: null,
      facts: [],
      ratingsHead: "Ratings",
      ratings: [
        ...BASE.map((k) => rated(k, (p.ratings as Readonly<Record<string, number>>)[k])),
        ...positionSkills(p.position, this.templates?.overallWeights ?? {}).map((k) => rated(k, p.skills[k])),
      ],
    };
    const card = h("div", { class: "card franchise-card", "data-player": p.id }, ...playerCard(model, this.cardPixels()));
    return [h("div", { class: "free-card" }, card, ...signLines(p, this.myTeam(), top.preview).map((l) => h("p", { class: "sign-line" }, l)))];
  }

  /** Who goes, in the roster's frame. */
  private whoFrame(top: Extract<Overlay, { id: "whoGoes" }>): HTMLElement {
    const model = this.screenModel() as ScreenModel;
    const guy = this.training()?.project?.playerId ?? null;
    const t = top.trade;
    const onRow = (i: number, e: MouseEvent): void => {
      // For a trade a tap marks a man at once: not the second one of the tap that opened the list.
      if (!this.rowTap(top, e) || (t !== undefined && performance.now() - top.at < SECOND_PRESS_MS)) return;
      top.sel = i;
      this.render();
      this.pick("Enter");
    };
    const rounds = this.fr.league?.rounds ?? 0;
    const line = t === undefined ? whoGoesLine(this.myTeam(), rounds, top.sign) : tradeWhoText(this.tradeOver(t), t.offer.cuts?.length ?? 0, rounds);
    return h(
      "div",
      { class: "menu-frame dashboard franchise-roster-frame free-frame lineups" },
      headLine(h("div", { class: "trade-head" }, h("h1", { class: "menu-title" }, model.title), h("span", { class: "note" }, line)), this.closeFor(model.title)),
      h("section", { class: "sheet who-sheet" }, h("div", { class: "roster-scroll" }, whoTable(this.whoLines(top), guy, { sel: top.sel, label: "Your roster, lowest overall first", onRow }))),
      this.keyLegend(this.drawn(top, model), model.title, {}, true),
    );
  }

  /** Whether a click on a list's line is a press on it, not the click that follows a tap on the screen before (click.ts). */
  private rowTap(top: Overlay, e: MouseEvent): boolean {
    return clickPicks(e.detail) || this.pressedOn === undefined || this.pressedOn === top;
  }

  /** Free agents, in the roster's frame. */
  private freeFrame(top: Extract<Overlay, { id: "freeAgents" }>): HTMLElement {
    const model = this.screenModel() as ScreenModel;
    const closed = movesClosed(this.fr.season?.view ?? null);
    const count = this.rosterCount();
    const tab = FREE_TABS[top.tab] ?? "All";
    const lines = this.freeLines(top);
    const sheet = h("section", { class: "sheet" });
    if (lines.length > 0) {
      const onRow = (i: number, e: MouseEvent): void => {
        if (!this.rowTap(top, e)) return;
        top.sel = i;
        this.pick("Enter");
      };
      sheet.append(h("div", { class: "roster-scroll" }, freeTable(lines, { sel: top.sel, label: `Free agents, ${tab === "All" ? ALL_TAB_NAME.toLowerCase() : positionPlural(tab as Position)}`, onRow })));
    } else if (top.failed || top.players !== null) sheet.append(h("p", { class: "soft" }, noFreeText(tab, top.failed, (top.players?.length ?? 0) > 0)));
    return h(
      "div",
      { class: "menu-frame dashboard franchise-roster-frame free-frame lineups" },
      headLine(h("div", { class: "trade-head" }, h("h1", { class: "menu-title" }, model.title), count === null ? null : h("span", { class: "note" }, `${count}.`)), this.closeFor(model.title)),
      closed === null ? null : h("p", { class: "note" }, signingsClosed(closed)),
      tabStrip(FREE_TABS.map((t) => ({ label: t, name: t === "All" ? ALL_TAB_NAME : positionTitle(t as Position) })), top.tab, "Position", (i) => this.setFree(top, { tab: i })),
      h("p", { class: "small free-sort" }, `Sorted by ${FREE_SORT_LABEL[FREE_SORTS[top.sort] ?? "overall"]}.`, tab === "All" ? h("span", { class: "soft" }, ` ${ALL_TAB_NOTE}`) : null),
      sheet,
      this.keyLegend(this.drawn(top, model), model.title, {}, true),
    );
  }

  // ---------------------------------------------------------------- your guy (docs/specs/m5-your-guy-design.md)

  private askTraining(): void {
    this.frSend({ op: "trainingView" }, "training");
  }

  private training(): TrainingView | null {
    return this.fr.season?.training ?? null;
  }

  /** The user's team's health and snaps, from the season view; undefined in a franchise from before M5. */
  private health(): TeamHealth | undefined {
    return this.fr.season?.view?.health;
  }

  /** The training replies: the view, a pick or a drill. */
  private onTrainingReply(intent: FrIntent, res: FranchiseReply): void {
    const s = this.fr.season;
    if (s === null) return;
    if (res.op !== "training") {
      const error = res.op === "error" ? res.error : { code: res.op };
      console.warn(`Franchise training refused: ${JSON.stringify(error)}`);
      // A refused pick or drill changed nothing: say why and take a fresh view.
      if (intent !== "training") {
        this.status = `${trainingOff(error).replace(/^./, (c) => c.toUpperCase())}.`;
        this.askTraining();
        this.settleHold();
      }
      return;
    }
    // With roster moves on, only a guy who had trained is named once he is gone (ruled 2026-12-26), so a reload says the same.
    s.training = this.movesOn() ? res.view : keepTradedAway(s.training, res.view);
    const p = res.view.project;
    if (intent === "training") {
      if (s.offerPick && this.top()?.id === "hub") {
        s.offerPick = false;
        if (p === null) this.openOverlay({ id: "pickGuy" });
      }
      return;
    }
    this.frSend({ op: "save" }, "heldSave");
    // His snaps line and whether he is safe follow the pick.
    if (this.health() !== undefined) this.frSend({ op: "seasonView" }, "seasonView");
    if (p === null) return;
    if (intent === "trainPick") {
      // Back to the hub, or to the screen Change your guy was picked on.
      while (this.stack.length > 1 && !["hub", "guy"].includes(this.top()?.id ?? "")) this.stack.pop();
      this.highlight = this.top()?.id === "guy" ? defaultDrill(p) : 0;
      this.status = `${surname(p.name)} is your guy. ${distanceText(p.star, res.view.starThreshold)}`;
      this.say(this.status);
      return;
    }
    const words = drilledText(p, res.view.starThreshold);
    this.status = words.shown;
    this.say(words.spoken);
  }

  /** Sends a pick, a drill or a depth change and holds the other actions until its save is settled. */
  private sendHeld(req: FranchiseRequest, intent: FrIntent, words: SaveHold["words"], mover?: string): void {
    this.ensureSeason().saveHold = { words, ...(mover === undefined ? {} : { mover }), before: this.fr.record, next: [] };
    this.frSend(req, intent);
  }

  private sendTraining(req: FranchiseRequest, intent: FrIntent): void {
    this.sendHeld(req, intent, TRAINING_SAVE);
  }

  /** While a change is being saved, an action that must wait is kept for later. True when it was. Presses of Move up add up; any other press replaces what waits. */
  private holdAction(top: Overlay, action: string): boolean {
    const hold = this.fr.season?.saveHold;
    if (hold === undefined || !WAITS_FOR_SAVE.test(action)) return false;
    const next = { top, action };
    hold.next = action === "fMoveUp" && hold.next.every((n) => n.action === "fMoveUp") ? [...hold.next, next] : [next];
    this.status = hold.words.waiting;
    this.renderStatus();
    return true;
  }

  /** The held change's save: written, or undone when it fails. */
  private onHeldReply(intent: "heldSave" | "heldRevert", res: FranchiseReply): void {
    const s = this.fr.season;
    if (s === null) return;
    if (intent === "heldRevert") {
      const undone = s.saveHold;
      if (undone?.team !== undefined || undone?.trade !== undefined) {
        // His team is the one before the move at once: nothing may read the undone one. What was
        // pressed meanwhile was pressed on it, so it is dropped, and the line still says what failed.
        if (undone.team !== undefined) s.mine = undone.team;
        undone.next = [];
        this.status = undone.words.failed;
      }
      if (undone?.trade !== undefined) this.tradeUndone(undone.trade);
      this.settleHold();
      this.askOpenRosters();
      this.askFree();
      // Pregame's teams were drawn from the change too.
      const me = this.userTeamId();
      if (me !== null && this.franchisePlay()?.summaries.has(me) === true) this.frSend({ op: "teamSummary", teamId: me }, "pregameTeam");
      return this.refreshSeason();
    }
    const hold = s.saveHold;
    const failed = (): string => {
      const text = hold?.words.failed ?? "Couldn't save the franchise.";
      // Only while it is still held: nothing has happened since, so going back undoes that change alone.
      // A franchise loaded since (this one again, after an error) has its own season object: leave it alone.
      if (hold !== undefined && s.saveHold === hold && this.fr.season === s) {
        hold.next = [];
        this.movedBack = hold.moved ?? null;
        if (hold.before === null || hold.before === undefined) this.settleHold();
        else {
          this.fr.record = hold.before;
          this.fr.stored = readStoredFranchise(hold.before.save);
          this.frSend({ op: "load", save: hold.before.save }, "heldRevert");
        }
      }
      this.say(text);
      return text;
    };
    if (res.op !== "saved") {
      this.status = failed();
      return;
    }
    this.storeFranchise(res.save, failed, () => this.settleHold(), true);
  }

  /** The held save is written, undone or was never needed: the action pressed meanwhile runs, if its screen is still up. */
  private settleHold(): void {
    const s = this.fr.season;
    const [next, ...rest] = s?.saveHold?.next ?? [];
    if (s === null) return;
    const traded = s.saveHold?.trade !== undefined;
    s.saveHold = undefined;
    if (traded) {
      // The trade screen's rows come back on, and it no longer says it is working.
      if (/^(\w[\w ?]*: )?still working on the trade\.$/i.test(this.status)) this.status = "";
      this.render();
    }
    if (next === undefined || this.top() !== next.top) return;
    // A held press may have become impossible since (he is first now): it says why, as a press does.
    const row = this.screenModel()?.rows.find((r) => r.action === next.action);
    this.status = "";
    if (row !== undefined && !row.on) this.status = `${row.label}: ${row.reason ?? "not available"}.`;
    else {
      this.act(next.top, row ?? { key: "", label: "", on: true, action: next.action });
      const hold = (s as SeasonFront).saveHold as SaveHold | undefined;
      if (hold !== undefined) hold.next = rest;
    }
    this.renderStatus();
  }

  /** Your guy's row actions. True when handled. */
  private guyAct(a: string): boolean {
    if (a === "hubGuy") {
      const p = this.training()?.project ?? null;
      this.openOverlay({ id: p === null ? "pickGuy" : "guy" });
      // His screen opens on the drill he gets if none is chosen.
      if (p !== null) {
        this.highlight = defaultDrill(p);
        this.render();
      }
    } else if (a === "guyChange") this.openOverlay({ id: "pickGuy" });
    else if (a === "guyRoster") {
      const me = this.userTeamId();
      if (me !== null) this.openRoster(me, true);
    } else if (a === "fPick") {
      const top = this.top();
      const c = top?.id === "fRoster" ? this.rosterCandidate(top) : undefined;
      if (c !== undefined) this.sendTraining({ op: "setProject", playerId: c.playerId }, "trainPick");
    } else if (a.startsWith("guyPick:")) this.sendTraining({ op: "setProject", playerId: a.slice(8) }, "trainPick");
    else if (a.startsWith("guyDrill:")) this.sendTraining({ op: "trainProject", rating: a.slice(9) }, "trainDrill");
    else return false;
    return true;
  }

  /** The training candidate under the roster's cursor. */
  private rosterCandidate(top: Extract<Overlay, { id: "fRoster" }>): TrainingView["candidates"][number] | undefined {
    const id = this.rosterLines(top)[top.sel]?.p.id;
    return this.training()?.candidates.find((c) => c.playerId === id);
  }

  private pickGuyModel(): ScreenModel {
    const v = this.training();
    const s = v === null ? null : suggestions(v);
    return pickGuyScreen({ list: v === null || s === null ? null : s.list.map((c) => ({ playerId: c.playerId, text: candidateText(c, v.starThreshold, this.health()?.roster) })), none: s?.none === true, threshold: v?.starThreshold ?? 90, off: v === null ? "loading your roster" : pickClosed(this.fr.season?.view ?? null), back: v?.project != null });
  }

  private guyModel(): ScreenModel {
    const v = this.training();
    const p = v?.project ?? null;
    if (v === null || p === null) return guyScreen({ title: "Your guy", rows: [] });
    return guyScreen({ title: `${shortName(p.name)}, ${p.position}${p.number === null ? "" : `, #${p.number}`}`, rows: drillRows(v, p, pickClosed(this.fr.season?.view ?? null)) });
  }

  /** His screen over its rows: the countdown (the largest type), his facts, his season. */
  private guyBody(): HTMLElement[] {
    const v = this.training();
    const p = v?.project ?? null;
    if (v === null || p === null) return [h("p", { class: "soft" }, "Loading...")];
    const line = seasonLineText(p);
    const head = guyHead(v, p, this.health());
    return [h("p", { class: "guy-countdown" }, head.big), ...head.under.map((t) => h("p", { class: "note guy-under" }, t)), ...guyFacts(v, p).map((t) => h("p", { class: "note" }, t)), line === null ? null : h("p", { class: "note" }, line)].filter((x): x is HTMLElement => x !== null);
  }

  /** The project in the franchise game on screen, or null: in quick play, and with nobody picked, nothing in a game changes. */
  private gameGuy(g: GameView | null): TrainingProjectView | null {
    return g?.franchise === undefined ? null : (this.training()?.project ?? null);
  }

  /** His star play as his plate says it: his name, and whether it is the first the player sees. Anyone else's is as the engine gave it. */
  private callStar<T extends { readonly player: string }>(g: GameView, ev: PlayEvent, who: T): T {
    const p = this.gameGuy(g);
    if (p === null || who.player !== p.playerId) return who;
    return { ...who, called: surname(p.name), ...(firstStarPlay(ev, g.events, g.franchise as string, p) ? { first: true } : {}) };
  }

  /** The play's drawing with his star play called by name. */
  private callTimeline(g: GameView, ev: PlayEvent, tl: Timeline): Timeline {
    return tl.standout === undefined ? tl : { ...tl, standout: this.callStar(g, ev, tl.standout) };
  }

  /** F7: the hub ("Start the season" on the recap, Continue on F2 or F11). The draft room closes. */
  private openHub(): void {
    const fr = this.fr;
    this.stopBeat();
    const s = this.ensureSeason();
    fr.room = null;
    s.week = null;
    s.play = null;
    this.stack = [{ id: "title" }, { id: "hub" }];
    this.highlight = 0;
    this.autoHighlight = false;
    this.refreshSeason();
    this.render();
  }

  /** F1's note follows the season the screens read. */
  private noteSeason(): void {
    const s = this.fr.season;
    if (s === null || s.view === null) return;
    this.fr.phase = s.view.phase;
    this.fr.facts = { season: s.view, ...(s.standings === null ? {} : { standings: s.standings }), ...(s.bracket === null ? {} : { bracket: s.bracket }) };
  }

  /** The hub's state from the latest replies; null while the season view is out. */
  private hubNow(): HubState | null {
    const s = this.fr.season;
    const me = this.userTeamId();
    if (s === null || s.view === null || me === null) return null;
    const round = s.view.openRound;
    const byes = s.bracket?.rounds.find((r) => r.round === round)?.byes.map((b) => b.teamId) ?? [];
    return hubState(s.view, me, byes);
  }

  /** F7's model: Play (or Resume the game, with the peek's note) and Sim worded by state. */
  private hubModel(): ScreenModel {
    const st = this.hubNow();
    const moves = this.movesOn();
    const five = moves ? { office: hubOffice(this.fr.season?.view ?? null, this.fr.season?.mine?.summary.playerCount ?? null, this.fr.league?.rounds ?? 0) } : { trades: this.hubTrades() };
    if (st === null) return hubScreen({ state: "loading", playoffs: false, ...five });
    const note = this.resumeNote();
    return hubScreen({ state: st.kind, playoffs: st.playoffs, ...(note === undefined ? {} : { resumeNote: note }), restarted: this.gameRestarts(), ...five, guy: hubGuy(this.training(), this.health()?.roster, moves), hurt: rosterNote(this.health()) });
  }

  /** F7's Trades row (slice 4): open until the deadline (W1), else off with the reason for `tradeClosed` (FR21). */
  private hubTrades(): HubTrades {
    const v = this.fr.season?.view ?? null;
    if (v === null) return { open: false, reason: "loading the season" };
    const reason = tradeClosedReason(v.tradeClosed, v.phase, v.afterWeek);
    return reason === null ? { open: true, note: tradeOpenNote(v.afterWeek) } : { open: false, reason };
  }

  /** His game in progress starts again from kickoff: this version dropped its answers, and he has given none since (H4). */
  private gameRestarts(): boolean {
    return this.fr.gameRestarted && this.fr.season?.view?.inProgress != null;
  }

  /** The line that says so on the hub and Pregame, above their choices. */
  private restartLine(): HTMLElement[] {
    return this.gameRestarts() ? [h("p", { class: "restart-line" }, RESTARTED_LINE)] : [];
  }

  /** W4's note for the game in progress ("Comets 7, Herons 10, 2nd 14:53"); none while the peek is out or null. */
  private resumeNote(): string | undefined {
    const peek = this.fr.season?.peek;
    return peek === null || peek === undefined ? undefined : peekNote(peek, (id) => this.seasonNick(id));
  }

  /** The season's replies. True when the reply rendered itself. */
  private onSeasonReply(intent: FrIntent, res: FranchiseReply): boolean {
    const fr = this.fr;
    if (intent === "seasonExitSave") {
      if (res.op !== "saved") {
        this.status = "Couldn't save the franchise.";
        return false;
      }
      const last = this.franchiseNote() ?? "";
      const leave = (): void => this.leaveSeason();
      if (!this.storage) {
        this.storeFranchise(res.save);
        leave();
        return true;
      }
      this.storeFranchise(res.save, () => `Couldn't save. The last saved point is ${last === "" ? "the last one written" : last}.`, leave);
      return false;
    }
    const s = fr.season;
    if (s === null) return false;
    if (res.op === "error") {
      if (intent === "seasonPeek") {
        s.peek = null;
        return false;
      }
      if (intent === "weekSim") {
        const w = s.week;
        const id = w?.running ?? "";
        if (w !== null) w.running = null;
        this.weekFailed(id, JSON.stringify(res.error));
        return false;
      }
      if (this.franchiseDataOff(res.error)) return false;
      // Any other refused season request: the sim error screen (F7 States, Error). The save is untouched.
      console.error(`Franchise ${res.request} failed: ${JSON.stringify(res.error)}`);
      this.showSimError({ name: res.error.code, message: `${res.request}: ${JSON.stringify(res.error)}`, seed: fr.stored?.seed ?? null, playCount: null });
      return true;
    }
    switch (intent) {
      case "seasonView":
        if (res.op !== "season") return false;
        s.view = res.view;
        this.noteSeason();
        if (res.view.inProgress !== null) {
          s.peek = undefined;
          this.frSend({ op: "peekUserGame" }, "seasonPeek");
        } else s.peek = null;
        // The hub opens on its first row that is on (Play is off on a bye, after your game, and so on).
        if (this.top()?.id === "hub" && this.highlight === 0) {
          const first = this.hubModel().rows.findIndex((r) => r.on);
          if (first > 0) {
            this.highlight = first;
            this.revealPending = true;
          }
        }
        return false;
      case "seasonStandings":
        if (res.op === "standings") s.standings = res.standings;
        this.noteSeason();
        return false;
      case "seasonBracket":
        if (res.op === "bracket") s.bracket = res.bracket;
        this.noteSeason();
        // F13: the bracket is the last of the replies Final's Continue asked for; the view and standings are in.
        if (s.afterGame !== null) this.afterGame();
        return false;
      case "seasonTeams":
        if (res.op === "teams") {
          s.teams = [...res.teams];
          fr.league = res.league;
          fr.teamCount = res.teams.length;
        }
        return false;
      case "seasonSummaries":
        if (res.op === "leagueSummaries") s.summaries = res.summaries;
        return false;
      case "seasonLeaders":
        if (res.op === "leaders") this.showLeaders(s, res);
        return false;
      case "seasonPeek":
        if (res.op === "userGamePeek") s.peek = res.peek;
        return false;
      case "weekSim":
        this.onWeekSim(res);
        return false;
      case "weekSave":
        // Saved after each game (F11); a failed write is a status line and the results stay on screen.
        if (res.op === "saved") this.storeFranchise(res.save, () => "Couldn't save the latest results. They stay on screen; the last saved game is kept.");
        return true;
      default:
        return false;
    }
  }

  /** Save and exit, or the main menu by any path: the season closes. */
  private leaveSeason(): void {
    this.stopBeat();
    this.fr.room = null;
    this.fr.season = null;
    this.stack = [{ id: "title" }];
    this.autoHighlight = true;
    this.highlight = 0;
    this.render();
  }

  // ---------------------------------------------------------------- F11 week results

  /** Sim this week (F7 row 2): F11 opens and the week's games are simmed one simGame at a time, your game first (FR14), finished from where he stopped when it is in progress. */
  private startWeek(): void {
    const s = this.fr.season;
    const v = s?.view;
    const me = this.userTeamId();
    if (s === null || s === undefined || v === null || v === undefined || me === null) return;
    const games = userFirst(weekGames(v), me);
    if (games.length === 0) return;
    const done = resultsById(v);
    const results = new Map<string, SeasonResult>();
    for (const g of games) {
      const r = done.get(g.id);
      if (r !== undefined) results.set(g.id, r);
    }
    const round = v.phase === "playoffs" ? (s.bracket?.rounds.find((r) => r.round === v.openRound)?.name ?? null) : null;
    s.week = { week: v.phase === "regularSeason" ? v.openWeek : null, round, games, results, queue: games.filter((g) => !results.has(g.id)).map((g) => g.id), trainingWeek: this.training()?.week ?? null, running: null, failed: new Set(), done: false };
    this.stack = [{ id: "title" }, { id: "hub" }, { id: "weekResults", sel: 0 }];
    this.highlight = 0;
    this.simNext();
    this.render();
  }

  /** Sends the next game's simGame, or ends the week. One request is out at a time. */
  private simNext(): void {
    const w = this.fr.season?.week;
    if (w === null || w === undefined || w.running !== null || w.done) return;
    if (this.stack.some((o) => o.id === "franchiseMenu")) {
      w.held = true;
      return;
    }
    w.held = false;
    const id = w.queue.shift();
    if (id === undefined) return this.finishWeek();
    w.running = id;
    this.frSend({ op: "simGame", gameId: id }, "weekSim");
  }

  /** A `sim` reply: its game fills in, the franchise is saved, the next game goes out. */
  private onWeekSim(res: FranchiseReply): void {
    const s = this.fr.season;
    const w = s?.week;
    if (s === null || s === undefined || w === null || w === undefined || res.op !== "sim") return;
    const id = w.running;
    w.running = null;
    s.view = res.view;
    this.noteSeason();
    for (const r of res.played) w.results.set(r.gameId, r);
    if (res.played.length > 0) this.frSend({ op: "save" }, "weekSave");
    if (res.failed !== null) return this.weekFailed(res.failed.gameId, res.failed.message);
    if (res.played.length === 0 && id !== null) return this.weekFailed(id, "no game was played");
    this.simNext();
  }

  /** A game couldn't be simmed: the finished games stay final and saved; the run stops (F11 States). */
  private weekFailed(gameId: string, message: string): void {
    const w = this.fr.season?.week;
    if (w === null || w === undefined) return;
    w.failed.add(gameId);
    w.queue = [];
    console.error(`A franchise game couldn't be simmed: game ${gameId}, franchise seed ${this.fr.stored?.seed ?? "?"}: ${message}`);
    this.status = this.fr.season?.view?.inProgress === gameId ? GAME_NOT_FINISHED : "A game couldn't be simmed. The finished games are saved.";
    this.finishWeek();
  }

  /** Every game is final (or the run stopped): the hub's and the champion's data are asked again. */
  private finishWeek(): void {
    const w = this.fr.season?.week;
    if (w === null || w === undefined) return;
    w.done = true;
    this.refreshSeason();
    const final = w.games.filter((g) => w.results.has(g.id)).length;
    if (w.failed.size === 0) this.say(progressText(final, w.games.length));
  }

  /** F11 Continue: the champion after the title game, else the hub (C1: navigation, the next week is open). */
  private weekContinue(): void {
    const s = this.fr.season;
    if (s?.view?.phase === "complete" && s.bracket?.champion !== null && s.bracket?.champion !== undefined) return this.openChampion();
    this.openHub();
  }

  // ---------------------------------------------------------------- F13 Pregame and Final in a franchise

  /**
   * F7 row 1, Play this game (or Resume the game): Pregame as built over the hub, with the franchise's
   * two teams. Their rosters come from teamSummary; Start waits for both.
   */
  private openPregame(): void {
    const s = this.fr.season;
    const st = this.hubNow();
    const me = this.userTeamId();
    if (s === null || st === null || st.game === null || me === null || (st.kind !== "game" && st.kind !== "inProgress")) return;
    const game = st.game;
    s.play = { game, human: game.home === me ? "home" : "away", resume: st.kind === "inProgress", summaries: new Map(), matchup: null, starting: false, finishAskedAt: null, result: null };
    // The quick-play Pregame reads this.matchup and this.human (its band, tale of the tape and rosters).
    this.matchup = null;
    this.human = s.play.human;
    this.frSend({ op: "teamSummary", teamId: game.away }, "pregameTeam");
    this.frSend({ op: "teamSummary", teamId: game.home }, "pregameTeam");
    this.openOverlay({ id: "pregame" });
  }

  /** The franchise game's play, while Pregame or the game is open. */
  private franchisePlay(): FranchisePlay | null {
    return this.fr.season?.play ?? null;
  }

  /** Builds Pregame's matchup when both teams' rosters are in. */
  private buildFranchiseMatchup(play: FranchisePlay): void {
    const { home, away } = play.game;
    const hs = play.summaries.get(home);
    const as = play.summaries.get(away);
    if (hs === undefined || as === undefined) return;
    const inks = (id: TeamId): number => teamSlot(id);
    play.matchup = franchiseMatchup({
      seed: 0,
      franchiseSeed: this.fr.stored?.seed ?? 0,
      playoffs: this.fr.season?.view?.phase === "playoffs",
      home: franchiseGameTeam(home, this.seasonTeam(home), hs, inks(home)),
      away: franchiseGameTeam(away, this.seasonTeam(away), as, inks(away)),
    });
    this.matchup = play.matchup;
  }

  /** Sends a game answer to the session that plays this game: the franchise's (answerUserGame) or quick play's. */
  private sendAnswer(g: GameView, answer: DecisionAnswer): void {
    if (g.franchise !== undefined) this.frSend({ op: "answerUserGame", answer }, "gameAnswer");
    else this.client.send({ t: "answer", answer });
  }

  /** The franchise game's replies (F13). True when the reply rendered itself. */
  private onGameReply(intent: FrIntent, res: FranchiseReply): boolean {
    const play = this.franchisePlay();
    if (intent === "gameSave") {
      // Saved after every answer, so a reload resumes where you were (H4), and after the game ends.
      if (res.op === "saved") this.storeFranchise(res.save, () => "Couldn't save the franchise. The game goes on; the last saved play is kept.");
      return true;
    }
    if (intent === "gameFinish") {
      // The hub reads the season with his game final at once, not when it is next asked.
      if (res.op === "sim" && this.fr.season !== null) {
        this.fr.season.view = res.view;
        this.noteSeason();
      }
      const r = res.op === "sim" ? res.played[0] : undefined;
      if (r !== undefined) {
        this.frSend({ op: "save" }, "gameSave");
        this.openHub();
        this.status = `Your coach finished the game: ${scoreLine(r, (id) => this.seasonNick(id))}.`;
      } else {
        // Nothing changed in the worker: the game is still in progress at its last saved answer.
        console.error(`A franchise game couldn't be finished: ${JSON.stringify(res.op === "sim" ? res.failed : res)}`);
        if (play !== null) play.finishing = false;
        this.status = GAME_NOT_FINISHED;
        this.render();
        this.revealStatus();
      }
      this.renderStatus();
      return true;
    }
    if (intent === "pregameTeam") {
      if (play !== null && res.op === "teamSummary" && (res.summary.teamId === play.game.home || res.summary.teamId === play.game.away)) {
        play.summaries.set(res.summary.teamId, res.summary);
        this.buildFranchiseMatchup(play);
      } else if (res.op === "error") this.status = "Couldn't load the teams.";
      return false;
    }
    if (intent === "gameTeam") {
      const started = play?.started;
      if (play === null || started === undefined) return true;
      if (res.op === "teamSummary") play.summaries.set(res.summary.teamId, res.summary);
      else console.error(`Franchise teamSummary at the start of a game failed: ${JSON.stringify(res)}`);
      if (--started.left > 0) return true;
      play.started = undefined;
      this.buildFranchiseMatchup(play);
      this.stepFranchiseGame(play, started.res);
      return true;
    }
    // gameStart and gameAnswer: the game, step by step.
    if (res.op === "answerError") {
      this.onAnswerError(res.code, res.message);
      return true;
    }
    if (res.op === "error") {
      if (play !== null) play.starting = false;
      console.error(`Franchise ${res.request} failed: ${JSON.stringify(res.error)}`);
      this.showSimError({ name: res.error.code, message: `${res.request}: ${JSON.stringify(res.error)}`, seed: this.game?.matchup.seed ?? null, playCount: this.game?.state?.playCount ?? null });
      return true;
    }
    if (res.op !== "userGame" || play === null || play.matchup === null) return false;
    // An answer of his is in: from here the restarted game goes on from where he stops.
    if (intent === "gameAnswer") this.fr.gameRestarted = false;
    if (intent === "gameStart" && !play.resume) {
      // Starting trained the week, so Pregame's rosters are a training behind: ask both again before the
      // first step. A game resumed was trained when it started, before Pregame asked.
      play.started = { res, left: 2 };
      this.frSend({ op: "teamSummary", teamId: play.game.away }, "gameTeam");
      this.frSend({ op: "teamSummary", teamId: play.game.home }, "gameTeam");
      return true;
    }
    this.stepFranchiseGame(play, res);
    return true;
  }

  /** Shows one step of the franchise game and stores the state it left. */
  private stepFranchiseGame(play: FranchisePlay, res: Extract<FranchiseReply, { op: "userGame" }>): void {
    if (play.matchup === null) return;
    play.starting = false;
    // The game's own seed: a matchup just built has none.
    if (res.seed !== undefined && play.matchup.seed !== res.seed) play.matchup = { ...play.matchup, seed: res.seed };
    if (res.staffs !== undefined) {
      play.matchup = {
        ...play.matchup,
        home: { ...play.matchup.home, staff: res.staffs.home },
        away: { ...play.matchup.away, staff: res.staffs.away },
      };
    }
    if (res.result !== null) play.result = res.result;
    // Dropped by the load (another build's log) or by the start (a log this build couldn't replay).
    // It stays so until his first answer (onGameReply).
    this.fr.gameRestarted ||= res.restarted;
    if (this.fr.gameRestarted) this.status = RESTARTED_LINE;
    const step: StepIn = { matchup: play.matchup, human: res.human, events: res.events, request: res.request, state: res.state, save: null, resumed: res.resumed, drive: res.drive ?? null, endedDrive: res.endedDrive ?? null, franchise: res.gameId, ...(res.injuries === undefined ? {} : { injuries: res.injuries }) };
    this.queue = this.queue.then(() => this.onStep(step)).catch((e: unknown) => this.showSimError({ name: "Error", message: (e as Error).message, seed: play.matchup?.seed ?? null, playCount: this.game?.state?.playCount ?? null }));
    // The state now holds this answer (or the handed-in game): store it.
    this.frSend({ op: "save" }, "gameSave");
  }

  /** Pregame's Start (or Resume the game): the worker starts the game, or replays the one in progress. */
  private startFranchiseGame(): void {
    const play = this.franchisePlay();
    if (play === null || play.matchup === null || play.starting || play.finishing === true) return;
    play.starting = true;
    play.finishAskedAt = null;
    this.frSend({ op: "startUserGame" }, "gameStart");
    // Starting the game settles the week's training: his ratings and his star plays as they now stand.
    this.askTraining();
    this.render();
  }

  /**
   * Pregame's Finish it for me (a game in progress only): the first press says what it means, the second
   * has the coach play the rest from where he stopped (simGame, docs/specs/m3-sim-through-and-speed.md).
   * The score stands and a final game can't be played again, so it is no re-roll (Decision 14).
   */
  private finishFranchiseGame(): void {
    const play = this.franchisePlay();
    if (play === null || !play.resume || play.starting || play.finishing === true || this.gameRestarts()) return;
    // The second of two quick presses is no answer to a question he hasn't read: it asks again, and the guard starts over.
    const asked = play.finishAskedAt;
    if (asked === null || performance.now() - asked < (this.motion?.touch.rowGuardMs ?? 0)) {
      play.finishAskedAt = performance.now();
      this.status = this.touchPhone() ? FINISH_GAME_ASK_TOUCH : FINISH_GAME_ASK;
      this.render();
      this.revealStatus();
      return;
    }
    play.finishAskedAt = null;
    play.finishing = true;
    this.status = "";
    this.frSend({ op: "simGame", gameId: play.game.id }, "gameFinish");
    this.render();
  }

  /** The game screens close (franchise): back to menu mode with no game. */
  private closeFranchiseGame(): void {
    this.dropMarkCard();
    this.intro?.skip();
    this.animator.stop();
    this.animating = false;
    this.leaveGame();
    this.matchup = null;
  }

  /**
   * The one way out of a game, quick play's or a franchise's: its run stops, and a step of it still
   * waiting on a screen or a play (onStep) ends there and does nothing more. Steps go one at a time, so
   * a wait left open would hold up every game after it.
   */
  private leaveGame(): void {
    if (this.game != null) this.stopRun(this.game);
    this.autoAdvancing = false;
    this.autoPlay = false;
    this.game = null;
    this.dropWait?.();
  }

  /** The game was left (or a sim error took its screens) while a step of it waited. */
  private gameLeft(g: GameView): boolean {
    return this.game !== g || !this.stack.some((o) => o.id === "game");
  }

  /** The Esc menu's Quit to the hub: the game stays in progress and saved; the hub offers Resume the game (O7). */
  private leaveFranchiseGame(): void {
    this.closeFranchiseGame();
    this.openHub();
    this.say("Franchise. Your game is saved; Resume the game picks it up.");
  }

  /** Final's Continue: the week continues (F11 opens with your game final and the rest simulating) once the season's replies are in. */
  private finalContinue(): void {
    const s = this.fr.season;
    const play = s?.play ?? null;
    if (s === null || s === undefined || play === null) return;
    this.closeFranchiseGame();
    this.openHub();
    s.afterGame = play.game.id;
  }

  /**
   * After Final's Continue, with the season's replies in: F11 for this game's week or round (your
   * game final, the rest simulating); if the week or round already closed with it, the champion
   * after the title game, else the hub.
   */
  private afterGame(): void {
    const s = this.fr.season;
    const id = s?.afterGame ?? null;
    if (s === null || s === undefined || id === null || s.view === null) return;
    s.afterGame = null;
    if (weekGames(s.view).some((g) => g.id === id)) return this.startWeek();
    this.weekContinue();
  }

  private openChampion(): void {
    this.ensureSeason().week = null;
    this.stack = [{ id: "title" }, { id: "champion" }];
    this.highlight = 0;
    this.champAt = null;
    this.render();
  }

  // ---------------------------------------------------------------- F8 league

  /** F8 on a tab (0 Standings, 1 Schedule, 2 Bracket, 3 Teams). */
  private openLeague(tab: number): void {
    const s = this.ensureSeason();
    const v = s.view;
    const week = v === null ? 1 : scheduleWeek(v);
    const top: Extract<Overlay, { id: "league" }> = { id: "league", tab, views: [0, 0, 0, 0, 0], sel: 0, week };
    if (tab === 3) this.logRankView("leagueTeams", null);
    this.leagueSelOnTab(top);
    this.openOverlay(top);
    this.refreshSeason({ summaries: true });
  }

  /** League from the hub or the champion: Standings in the regular season, Bracket in the playoffs and after. */
  private leagueHomeTab(): number {
    const p = this.fr.season?.view?.phase;
    return p === "playoffs" || p === "complete" ? 2 : 0;
  }

  /** The highlight a tab opens on: the current week on My team, the user's team elsewhere when shown, else the first line. */
  private leagueSelOnTab(top: Extract<Overlay, { id: "league" }>): void {
    const s = this.fr.season;
    top.sel = 0;
    if (top.tab === 1 && top.views[1] === 0 && s?.view !== null && s?.view !== undefined) top.sel = Math.max(0, scheduleWeek(s.view) - 1);
  }

  /** Leaders' newest reply: the cursor stays on the same man in the same list, or goes to the first row when he has left it. */
  private showLeaders(s: SeasonFront, reply: LeagueLeaders): void {
    const at = (l: LeagueLeaders, view: number): string[] => leaderRows(l, view).map((x) => `${x.stat} ${x.row.playerId}`);
    for (const o of this.stack) {
      if (o.id !== "league" || o.tab !== LEADERS_TAB) continue;
      const view = o.views[LEADERS_TAB] ?? 0;
      const was = s.leaders === undefined ? undefined : at(s.leaders, view)[o.sel];
      o.sel = Math.max(0, was === undefined ? 0 : at(reply, view).indexOf(was));
    }
    s.leaders = reply;
  }

  /** What Leaders has to show, or says instead. */
  private leadersState(): StatsState {
    const s = this.fr.season;
    return statsState(s?.leaders, s?.leaders?.lists.every((l) => l.rows.length === 0) ?? true, s?.view?.phase);
  }

  private leagueTabName(top: Extract<Overlay, { id: "league" }>): (typeof LEAGUE_TABS)[number] {
    return LEAGUE_TABS[top.tab] ?? "Standings";
  }

  private teamsSort(top: Extract<Overlay, { id: "league" }>): TeamsSort {
    return TEAMS_SORTS[top.views[3] ?? 0] ?? "team";
  }

  /** The lines the highlight moves over on the tab as it shows now: what each opens (a team's roster, a game's result), or why not. */
  private leagueLines(top: Extract<Overlay, { id: "league" }>): ({ readonly roster: TeamId; readonly leader?: LeaderRow } | { readonly result: SeasonResult } | { readonly note: string })[] {
    const s = this.fr.season;
    const me = this.userTeamId();
    if (s === null || me === null) return [];
    const st = s.standings;
    const v = s.view;
    const done = v === null ? new Map<string, SeasonResult>() : resultsById(v);
    switch (top.tab) {
      case 0: {
        if (st === null) return [];
        const view = top.views[0] ?? 0;
        if (view === 2) return playoffPicture(st, this.fr.league, byeCount(s.bracket)).flatMap((p) => [...p.seeds, ...p.outside]).map((l) => ({ roster: l.teamId }));
        const groups = view === 1 ? conferenceGroups(st, this.fr.league) : standingsDivisions(st, me, this.fr.league);
        return groups.flatMap((g) => g.lines).map((l) => ({ roster: l.teamId }));
      }
      case 1: {
        if (v === null) return [];
        if ((top.views[1] ?? 0) === 0) return myScheduleLines(v, me).map((l) => (l.gameId === null ? { note: "No game this week." } : (done.get(l.gameId) ?? null) === null ? { note: "Not played yet." } : { result: done.get(l.gameId) as SeasonResult }));
        return weekScheduleLines(v, top.week).map((l) => (l.result === null ? { note: "Not played yet." } : { result: l.result }));
      }
      case 2: {
        if (s.bracket === null) return [];
        const cols = bracketColumns(s.bracket, this.fr.league);
        return bracketGames(this.bracketAsTable() ? tableColumns(cols) : cols).map((g) => {
          const r = g.game.gameId === null ? undefined : done.get(g.game.gameId);
          return r === undefined ? { note: g.decided ? "Not played yet." : "The teams aren't decided yet." } : { result: r };
        });
      }
      case LEADERS_TAB:
        return s.leaders === undefined || !this.leadersState().shown ? [] : leaderRows(s.leaders, top.views[LEADERS_TAB] ?? 0).map(({ row }) => ({ roster: row.teamId, leader: row }));
      default: {
        if (s.summaries === null) return [];
        return teamsOrder(s.summaries, st, s.teams, this.teamsSort(top)).map((t) => ({ roster: t.teamId }));
      }
    }
  }

  /** F8's model for the tab and view showing. */
  private leagueModel(top: Extract<Overlay, { id: "league" }>): ScreenModel {
    const tab = this.leagueTabName(top);
    const views = LEAGUE_VIEWS[top.tab] ?? [];
    const view = views[top.views[top.tab] ?? 0] ?? "";
    if (top.tab === LEADERS_TAB) {
      const none = this.leagueLines(top).length === 0;
      return leagueScreen({ tab, view, open: { label: "Roster", ...(none ? { reason: "no leaders yet" } : {}) }, byWeek: false, ...(this.leadersState().shown ? {} : { viewOff: "no stats yet" }) });
    }
    const open = top.tab === 0 || top.tab === 3 ? { label: "Roster" } : { label: "Box score" };
    return leagueScreen({ tab, view, open, byWeek: top.tab === 1 && (top.views[1] ?? 0) === 1, ...(views.length < 2 ? { viewOff: "the bracket has one view" } : {}) });
  }

  /** Enter on a League line: a team's roster (F9), a played game's box score, or the status line's words. */
  private leagueOpen(top: Extract<Overlay, { id: "league" }>): void {
    const l = this.leagueLines(top)[top.sel];
    if (l === undefined) {
      if (top.tab !== LEADERS_TAB) return;
      this.status = "Roster: no leaders yet.";
      return this.renderStatus();
    }
    if ("roster" in l) {
      if (l.leader !== undefined) top.scroll = this.root.menu.scrollTop;
      return this.openRoster(l.roster, false, l.leader);
    }
    if ("result" in l) return this.openOverlay({ id: "fBox", result: l.result });
    this.status = l.note;
    this.renderStatus();
  }

  /** F8's keys: 1 to 5 the tab, V the view (the sort on Teams), the list, Left and Right (the week on By week, between games on the bracket, else the tab), Enter. True when handled. */
  private leagueKey(e: KeyboardEvent, top: Extract<Overlay, { id: "league" }>): boolean {
    const k = e.key;
    const done = (): boolean => {
      e.preventDefault();
      this.status = "";
      this.revealPending = true;
      this.render();
      return true;
    };
    if (/^[1-5]$/.test(k)) {
      this.leagueSetTab(top, Number(k) - 1);
      return done();
    }
    if (k === "v" || k === "V") {
      this.status = "";
      this.leagueCycleView(top);
      e.preventDefault();
      this.revealPending = true;
      this.render();
      return true;
    }
    const n = this.leagueLines(top).length;
    const s = this.fr.season;
    const cols = top.tab === 2 && s?.bracket !== null && s?.bracket !== undefined ? bracketColumns(s.bracket, this.fr.league) : null;
    const byWeek = top.tab === 1 && (top.views[1] ?? 0) === 1;
    if (k === "ArrowLeft" || k === "ArrowRight") {
      const d = k === "ArrowRight" ? 1 : -1;
      if (byWeek) this.leagueStepWeek(top, d);
      else if (cols !== null && !this.bracketAsTable()) top.sel = bracketMove(cols, top.sel, d > 0 ? "right" : "left");
      else this.leagueSetTab(top, (top.tab + d + LEAGUE_TABS.length) % LEAGUE_TABS.length);
      return done();
    }
    if ((k === "ArrowUp" || k === "ArrowDown") && cols !== null && !this.bracketAsTable()) {
      top.sel = bracketMove(cols, top.sel, k === "ArrowDown" ? "down" : "up");
      return done();
    }
    const to = k === "ArrowDown" ? top.sel + 1 : k === "ArrowUp" ? top.sel - 1 : k === "PageDown" ? top.sel + 10 : k === "PageUp" ? top.sel - 10 : k === "Home" ? 0 : k === "End" ? n - 1 : null;
    if (to !== null) {
      top.sel = Math.max(0, Math.min(Math.max(0, n - 1), to));
      return done();
    }
    if (k === "Enter" && !e.repeat) {
      e.preventDefault();
      this.status = "";
      this.leagueOpen(top);
      return true;
    }
    return false;
  }

  private leagueSetTab(top: Extract<Overlay, { id: "league" }>, tab: number): void {
    if (tab === 3 && top.tab !== 3) this.logRankView("leagueTeams", null);
    top.tab = tab;
    this.leagueSelOnTab(top);
    const leaders = tab === LEADERS_TAB ? this.leadersState() : null;
    this.say(leaders === null ? `${this.leagueTabName(top)}.` : `Leaders. ${leaders.shown ? `${LEADER_VIEWS[top.views[LEADERS_TAB] ?? 0]?.name ?? ""}.` : leaders.words}`);
  }

  private leagueCycleView(top: Extract<Overlay, { id: "league" }>): void {
    const views = LEAGUE_VIEWS[top.tab] ?? [];
    if (top.tab === LEADERS_TAB && !this.leadersState().shown) return;
    if (views.length < 2) {
      this.status = "The bracket has one view.";
      return;
    }
    if (top.tab === 3) {
      // Teams: V is the sort; the highlight keeps its team.
      const s = this.fr.season;
      const was = s?.summaries === null || s?.summaries === undefined ? undefined : teamsOrder(s.summaries, s.standings, s.teams, this.teamsSort(top))[top.sel]?.teamId;
      top.views[3] = ((top.views[3] ?? 0) + 1) % views.length;
      if (s?.summaries !== null && s?.summaries !== undefined) top.sel = Math.max(0, teamsOrder(s.summaries, s.standings, s.teams, this.teamsSort(top)).findIndex((t) => t.teamId === was));
      this.say(`Sorted by ${TEAMS_SORT_LABEL[this.teamsSort(top)]}.`);
      return;
    }
    top.views[top.tab] = ((top.views[top.tab] ?? 0) + 1) % views.length;
    this.leagueSelOnTab(top);
    this.say(`${views[top.views[top.tab] ?? 0] ?? ""}.`);
  }

  private leagueStepWeek(top: Extract<Overlay, { id: "league" }>, d: 1 | -1): void {
    const weeks = this.fr.season?.view?.weeks ?? 1;
    top.week = Math.max(1, Math.min(weeks, top.week + d));
    top.sel = 0;
    this.say(`Week ${top.week} of ${weeks}.`);
  }

  /**
   * F8 Bracket as a dense table: under 1100 px of frame, or at 150% text and above; also when the
   * bracket drawn on the stage is measured wider than the frame (its names never truncate), as the
   * draft board measures its width (fitBracket).
   */
  private bracketAsTable(): boolean {
    const frame = Math.min(DASHBOARD.frameMax, this.pageNow().width - DASHBOARD.gutter);
    const fit = this.bracketFit;
    return frame < SEASON_LAYOUT.bracketTableUnder || this.settings.textSize >= 150 || (fit?.key === this.bracketKey() && fit.table);
  }

  /** What the bracket's width depends on: the window, the text size and how many playoff games are final. */
  private bracketKey(): string {
    return `${this.sizeKey()}:${this.fr.season?.view?.playoffResults.length ?? 0}`;
  }

  /** After layout: a stage bracket wider than its frame becomes the table, once per bracketKey. True when it changed. */
  private fitBracket(): boolean {
    const top = this.top();
    if (top?.id !== "league" || top.tab !== 2) return false;
    const grid = this.root.menu.querySelector<HTMLElement>(".bracket");
    const key = this.bracketKey();
    if (grid === null || this.bracketFit?.key === key) return false;
    const wide = grid.scrollWidth > grid.clientWidth + 1;
    this.bracketFit = { key, table: wide };
    return wide;
  }

  /** F11's keys: the list and Enter (a box score). True when handled. */
  private weekKey(e: KeyboardEvent, top: Extract<Overlay, { id: "weekResults" }>): boolean {
    const k = e.key;
    const n = this.fr.season?.week?.games.length ?? 0;
    const to = k === "ArrowDown" ? top.sel + 1 : k === "ArrowUp" ? top.sel - 1 : k === "PageDown" ? top.sel + 10 : k === "PageUp" ? top.sel - 10 : k === "Home" ? 0 : k === "End" ? n - 1 : null;
    if (to !== null) {
      top.sel = Math.max(0, Math.min(Math.max(0, n - 1), to));
      this.status = "";
      this.revealPending = true;
      e.preventDefault();
      this.render();
      return true;
    }
    if (k === "Enter" && !e.repeat) {
      e.preventDefault();
      this.pick("Enter");
      return true;
    }
    return false;
  }

  /** The slice 3 screens' keys beyond their rows (F8, F11). True when handled. */
  private seasonKey(e: KeyboardEvent): boolean {
    const top = this.top();
    if (top?.id === "league") return this.leagueKey(e, top);
    if (top?.id === "weekResults") return this.weekKey(e, top);
    if (top?.id === "trade") return this.tradeKey(e, top.t);
    if (top?.id === "tradePartner") return this.tradePartnerKey(e, top);
    if (top?.id === "freeAgents") return this.freeKey(e, top);
    if (top?.id === "whoGoes") return this.whoKey(e, top);
    if (top?.id === "moveSheet" && (e.key === "PageDown" || e.key === "PageUp")) {
      // Large text in a small desktop window: the sheet's lines scroll in their own column, which takes no focus.
      const lines = this.root.menu.querySelector<HTMLElement>(".sf-head");
      if (lines === null || lines.scrollHeight <= lines.clientHeight) return false;
      lines.scrollTop += (e.key === "PageDown" ? 0.8 : -0.8) * lines.clientHeight;
      e.preventDefault();
      return true;
    }
    if (top?.id === "faCard" && /^s$/i.test(e.key)) {
      if (!e.repeat) this.pick("S");
      e.preventDefault();
      return true;
    }
    return false;
  }

  /** The slice 3 screens' row actions (pickRow, legend buttons). True when handled. */
  private seasonAct(top: Overlay, a: string): boolean {
    if (this.holdAction(top, a)) return true;
    switch (a) {
      case "seasonHub":
        this.ensureSeason().offerPick = top.id === "draftRecap";
        this.openHub();
        return true;
      case "recapLeague":
        this.openLeague(3);
        return true;
      case "franchiseMenu":
        this.openOverlay({ id: "franchiseMenu" });
        return true;
      case "franchiseExit":
        this.frSend({ op: "save" }, "seasonExitSave");
        return true;
      case "hubPlay":
        this.openPregame();
        return true;
      case "frFinishGame":
        this.finishFranchiseGame();
        return true;
      case "frQuit":
        this.leaveFranchiseGame();
        return true;
      case "frFinalContinue":
        this.finalContinue();
        return true;
      case "hubSim":
        this.startWeek();
        return true;
      case "hubRoster": {
        const me = this.userTeamId();
        if (me !== null) this.openRoster(me);
        return true;
      }
      case "hubLeague":
        this.openLeague(this.leagueHomeTab());
        return true;
      case "leagueTab":
        if (top.id === "league") this.leagueSetTab(top, (top.tab + 1) % LEAGUE_TABS.length);
        this.render();
        return true;
      case "leagueView":
        if (top.id === "league") this.leagueCycleView(top);
        this.render();
        return true;
      case "leagueOpen":
        if (top.id === "league") this.leagueOpen(top);
        return true;
      case "leagueWeek":
        if (top.id === "league") this.leagueStepWeek(top, 1);
        this.render();
        return true;
      case "weekContinue":
        this.weekContinue();
        return true;
      case "weekBox": {
        const w = this.fr.season?.week;
        const g = top.id === "weekResults" ? w?.games[top.sel] : undefined;
        const r = g === undefined ? undefined : w?.results.get(g.id);
        if (r !== undefined) this.openOverlay({ id: "fBox", result: r });
        return true;
      }
      case "weekStandings":
        this.openLeague(0);
        return true;
      case "championContinue":
        this.openHub();
        return true;
      case "championBracket":
        this.openLeague(2);
        return true;
      case "hubTrades":
        if (top.id === "office") this.markRow(a);
        this.openTrade();
        return true;
      default:
        return this.guyAct(a) || this.officeAct(top, a) || this.tradeAct(top, a);
    }
  }

  // ---------------------------------------------------------------- slice 4: F10 trade

  /** F10 from the hub's Trades row: the screen with no partner, so the partner list opens over it first. */
  private openTrade(): void {
    const me = this.userTeamId();
    const s = this.fr.season;
    if (me === null || s === null) return;
    const kept = s.tradeKept;
    if (kept !== undefined) {
      delete s.tradeKept;
      this.tradeLog({ event: "open" });
      this.openOverlay({ id: "trade", t: kept });
      this.askTrade(kept);
      return;
    }
    const t: TradeFront = { offer: emptyOffer(null), side: "user", unit: { user: 0, partner: 0 }, sel: { user: 0, partner: 0 }, scroll: { user: 0, partner: 0 }, user: null, partner: null, preview: null, previewId: 0, answer: null, waiting: false, afterNo: null };
    this.frSend({ op: "teamSummary", teamId: me }, "tradeUserSummary");
    // The partner list's averages: the league's summaries as they stand (an accepted trade asks again).
    this.frSend({ op: "leagueSummaries" }, "tradeSummaries");
    this.tradeLog({ event: "open" });
    this.openOverlay({ id: "trade", t });
    this.openOverlay({ id: "tradePartner", sel: 0, t });
  }

  /** FR18's trade log: one entry, stamped with the franchise's seed and where the season stands. */
  private tradeLog(e: Omit<TradeLogEntry, "at" | "seed" | "phase" | "week">): void {
    const v = this.fr.season?.view ?? null;
    const entry: TradeLogEntry = { at: new Date().toISOString(), seed: this.fr.stored?.seed ?? null, phase: v?.phase ?? null, week: v?.openWeek ?? null, ...e };
    bumpLog((l) => (l.trades ??= []).push(entry));
  }

  /** FR18: after a no, the first thing he does next (changes the offer, changes partner, proposes again, leaves), once. */
  private tradeAfterNo(t: TradeFront, next: NonNullable<TradeLogEntry["next"]>): void {
    if (t.afterNo === null) return;
    this.tradeLog({ event: "afterNo", answer: t.afterNo, next });
    t.afterNo = null;
  }

  /** FR18: Trades on the hub or in Front office, or Propose on the trade screen, pressed while trading is closed. */
  private noteClosedPress(top: Overlay, key: string): void {
    const v = this.fr.season?.view ?? null;
    if (v === null) return;
    const reason = tradeClosedReason(v.tradeClosed, v.phase, v.afterWeek);
    if (reason === null) return;
    if ((top.id === "hub" && key === "5" && !this.movesOn()) || (top.id === "office" && key === "1") || (top.id === "trade" && key === "Space")) this.tradeLog({ event: "closed", reason: `${top.id === "trade" ? "Propose" : "Trades"}: ${reason}` });
  }

  /** The partner list's order: every other team, by team average (F8 Teams' default), from the league's summaries. */
  private partnerOrder(): FranchiseTeamSummary[] {
    const s = this.fr.season;
    const me = this.userTeamId();
    if (s === null || s.summaries === null) return [];
    return teamsOrder(s.summaries.filter((x) => x.teamId !== me), s.standings, s.teams, "team");
  }

  /** The lines a side shows now: its unit's players in depth order, those in the offer marked. */
  private tradeSideLines(t: TradeFront, side: TradeSide): TradeLine[] {
    return tradeLines(side === "user" ? t.user : t.partner, this.fr.league, t.unit[side], side === "user" ? t.offer.give : t.offer.get, t.facts?.[side], side === "user" ? t.offer.cuts : undefined);
  }

  /** Why Propose is off now (trade.ts proposeOff), or null. */
  private tradeProposeOff(t: TradeFront): string | null {
    const v = this.fr.season?.view ?? null;
    const me = this.userTeamId() ?? "";
    const closed = v === null ? "loading the season" : tradeClosedReason(v.tradeClosed, v.phase, v.afterWeek);
    return proposeOff({ offer: t.offer, closed, preview: t.preview, userTeam: me, nick: (id) => this.seasonNick(id), rounds: this.fr.league?.rounds ?? 0 });
  }

  private tradeModel(t: TradeFront): ScreenModel {
    const unit = TRADE_UNIT_WORD[TRADE_UNITS[t.unit[t.side]] ?? "offense"];
    const lines = this.tradeSideLines(t, t.side);
    const roster = t.side === "user" ? t.user : t.partner;
    // The trade is made but not saved: what follows waits.
    const saving = !t.waiting && this.fr.season?.saveHold?.trade !== undefined ? "still working on the trade" : null;
    const toggleOff = saving !== null ? saving : t.offer.partner === null && t.side === "partner" ? "choose a team to trade with" : roster === null ? "loading the roster" : lines.length === 0 ? "no players in this unit" : null;
    return tradeScreen({ partner: t.offer.partner === null ? null : this.seasonNick(t.offer.partner), unit, proposeOff: saving ?? this.tradeProposeOff(t), toggleOff, ...(this.movesOn() ? { cuts: saving === null ? this.tradeCutsRow(t) : { off: saving } } : {}) });
  }

  /** The trade screen's Who goes row: why it is off, or who goes so far. */
  private tradeCutsRow(t: TradeFront): { readonly off: string | null; readonly note?: string } {
    const over = this.tradeOver(t);
    if (t.user === null) return { off: "loading the roster" };
    return over === 0 ? { off: "nobody has to go" } : { off: null, note: cutsNote(this.tradeCutMen(t), over) };
  }

  private tradeCutMen(t: TradeFront): PlayerView[] {
    const users = playersById(t.user);
    return (t.offer.cuts ?? []).flatMap((id) => users.get(id) ?? []);
  }

  /** A trade whose save failed: both rosters, the offer and its marks as they were when he proposed. If he has left the screen, Trades opens on it. */
  private tradeUndone({ t, was }: NonNullable<SaveHold["trade"]>): void {
    if (was.facts === undefined) delete t.facts;
    Object.assign(t, was, { sel: { ...was.sel }, answer: null });
    if (this.stack.some((o) => o.id === "trade" && o.t === t)) this.askTrade(t);
    else this.ensureSeason().tradeKept = t;
  }

  /** Asks again about an offer put back: its rosters, the league's averages and its preview, which says nothing over the failed save's words. */
  private askTrade(t: TradeFront): void {
    this.requestPreview(t);
    t.quietId = t.previewId;
    const me = this.userTeamId();
    if (me !== null) this.frSend({ op: "teamSummary", teamId: me }, "tradeUserSummary");
    if (t.offer.partner !== null) this.frSend({ op: "teamSummary", teamId: t.offer.partner }, "tradePartnerSummary");
    this.frSend({ op: "leagueSummaries" }, "tradeSummaries");
  }

  /** Why no trade action works now: the answer is out or, in a franchise with roster moves, the trade is not saved yet. Null when they do. */
  private tradeBusy(t: TradeFront): string | null {
    return t.waiting ? "Waiting for the answer..." : (this.fr.season?.saveHold?.words.waiting ?? null);
  }

  /** Asks evaluateTrade for the offer as it stands (F10: after each change); nothing to ask with no partner or an empty offer. */
  private requestPreview(t: TradeFront): void {
    const offer = tradeOffer(t.offer);
    if (offer === null || offerEmpty(t.offer)) {
      t.preview = null;
      t.previewId = 0;
      return;
    }
    t.preview = undefined;
    t.previewId = this.frSend({ op: "evaluateTrade", offer }, "tradePreview");
  }

  /** A new partner from the list: his side of the offer clears (and the status line says so), his roster is asked for. */
  private choosePartner(t: TradeFront, teamId: TeamId): void {
    const was = t.offer.partner;
    const c = changePartner(t.offer, teamId, this.seasonNick(teamId));
    if (was !== teamId) {
      if (was !== null) this.tradeAfterNo(t, "partner");
      t.partner = null;
      t.sel.partner = 0;
      t.scroll.partner = 0;
      this.frSend({ op: "teamSummary", teamId }, "tradePartnerSummary");
      this.tradeChanged(t, c.offer);
    }
    // Back to the trade screen (the list closes).
    if (this.top()?.id === "tradePartner") this.back();
    this.status = c.note ?? "";
    this.renderStatus();
  }

  /** proposeTrade requests out, by request id: the offer as sent, the screen state it came from, the previewed gaps. */
  private tradeOut(): Map<number, { readonly offer: TradeOffer; readonly t: TradeFront; readonly userGap?: number; readonly partnerGap?: number; readonly meterWord?: string }> {
    const self = this as unknown as { tradeOutMap?: Map<number, { readonly offer: TradeOffer; readonly t: TradeFront; readonly userGap?: number; readonly partnerGap?: number; readonly meterWord?: string }> };
    self.tradeOutMap ??= new Map();
    return self.tradeOutMap;
  }

  /** A trade action pressed while the answer is out: nothing happens, the status line says why. */
  private tradeWaiting(why = TRADE_WAITING): true {
    this.status = why;
    this.renderStatus();
    return true;
  }

  /** The trade screen's row actions (pickRow, legend buttons). True when handled. */
  private tradeAct(top: Overlay, a: string): boolean {
    // While proposeTrade is out every trade action waits, keys and pointer alike (F10 States).
    if ((top.id === "trade" || top.id === "tradePartner") && a.startsWith("trade")) {
      const busy = this.tradeBusy(top.t);
      if (busy !== null) return this.tradeWaiting(busy);
    }
    if (top.id === "tradePartner") {
      if (a !== "tradePartnerPick") return false;
      const p = this.partnerOrder()[top.sel];
      if (p !== undefined) this.choosePartner(top.t, p.teamId);
      return true;
    }
    if (top.id !== "trade") return false;
    const t = top.t;
    if (a === "tradePartner" || a === "tradeSide" || a === "tradeUnit") t.hold = undefined;
    switch (a) {
      case "tradePartner": {
        const sel = Math.max(0, this.partnerOrder().findIndex((x) => x.teamId === t.offer.partner));
        this.openOverlay({ id: "tradePartner", sel, t });
        return true;
      }
      case "tradeToggle": {
        // The legend's button after a hand scroll: the old pick's hold ends here, not in this action's own redraw, which would drop its reveal.
        if (t.hold !== undefined && !this.tradeUnscrolled(t.hold)) t.hold = undefined;
        const line = this.tradeSideLines(t, t.side)[t.sel[t.side]];
        if (line === undefined) return true;
        const r = toggleOffer(t.offer, t.side, line.p.id, this.fr.league?.maxPerSide ?? 0);
        if (r.offer !== t.offer) {
          this.tradeAfterNo(t, "changed");
          this.tradeChanged(t, r.offer);
          // Enter sent a request: its reply reveals the line once more (the meter and after lines land above it).
          this.tradeAwaitReply = true;
        }
        this.status = r.note ?? "";
        this.revealPending = true;
        this.render();
        return true;
      }
      case "tradeSide":
        t.side = t.side === "user" ? "partner" : "user";
        this.revealPending = true;
        this.render();
        return true;
      case "tradeUnit":
        t.unit[t.side] = (t.unit[t.side] + 1) % TRADE_UNITS.length;
        this.revealPending = true;
        t.sel[t.side] = 0;
        t.scroll[t.side] = 0;
        this.render();
        return true;
      case "tradeCuts": {
        if (this.tradeOver(t) === 0) return true;
        const who: Extract<Overlay, { readonly trade: TradeFront }> = { id: "whoGoes", trade: t, sel: 0, at: performance.now() };
        const lines = this.whoLines(who);
        // On the first man marked, else the first who can go.
        const marked = lines.findIndex((l) => l.cut === true);
        who.sel = Math.max(0, marked >= 0 ? marked : lines.findIndex((l) => l.off === null));
        this.revealPending = true;
        this.openOverlay(who);
        return true;
      }
      case "tradePropose": {
        const offer = tradeOffer(t.offer);
        if (offer === null || this.tradeProposeOff(t) !== null) return true;
        this.tradeAfterNo(t, "proposedAgain");
        t.waiting = true;
        if (this.movesOn()) this.holdTrade(t);
        // FR18: the gaps (the partner's logged, never shown) and the word the meter showed for him.
        // With opinions on the preview has no partner's gap, so neither is logged.
        const values = t.preview?.values ?? null;
        const gaps = values === null ? {} : { userGap: values.user.gap, ...(values.partner === null ? {} : { partnerGap: values.partner.gap, meterWord: partnerWord(values.partner.gap) }) };
        const id = this.frSend({ op: "proposeTrade", offer }, "tradePropose");
        // The offer as sent: its answer is handled from this, whatever the screen shows by then.
        this.tradeOut().set(id, { offer, t, ...gaps });
        this.render();
        return true;
      }
      default:
        return false;
    }
  }

  /** F10's keys beyond the generic ones (Space and Esc): the list, Enter, Tab and Left/Right, U, P. True when handled. */
  private tradeKey(e: KeyboardEvent, t: TradeFront): boolean {
    const k = e.key;
    const done = (): boolean => {
      e.preventDefault();
      return true;
    };
    // Waiting for the answer: keys are ignored (F10 States).
    // With roster moves on the highlight still moves and Esc still goes back, until the trade is saved.
    const busy = this.tradeBusy(t);
    if (busy !== null && !(this.movesOn() && /^(ArrowUp|ArrowDown|Page|Home|End|Escape)/.test(k))) {
      if (k === "Tab") return false;
      this.tradeWaiting(busy);
      return done();
    }
    const n = this.tradeSideLines(t, t.side).length;
    const sel = t.sel[t.side];
    const to = k === "ArrowDown" ? sel + 1 : k === "ArrowUp" ? sel - 1 : k === "PageDown" ? sel + 10 : k === "PageUp" ? sel - 10 : k === "Home" ? 0 : k === "End" ? n - 1 : null;
    // A cursor key takes over from a pointer's pick: the reveal places the line again.
    if (to !== null || k === "Enter") t.hold = undefined;
    if (to !== null) {
      t.sel[t.side] = Math.max(0, Math.min(Math.max(0, n - 1), to));
      this.status = "";
      this.revealPending = true;
      this.render();
      return done();
    }
    if (k === "Tab") {
      // Tab moves between the two rosters (your roster, their roster), then on to the legend; Shift+Tab back.
      const at = document.activeElement;
      const inLists = at === null || at === document.body || (at instanceof HTMLElement && at.closest(".trade-sheet") !== null);
      if (!inLists || (e.shiftKey ? t.side === "user" : t.side === "partner")) return false;
      this.pick("Tab");
      return done();
    }
    if ((k === "c" || k === "C") && this.movesOn()) {
      if (!e.repeat) this.pick("C");
      return done();
    }
    if (e.repeat && k !== "ArrowLeft" && k !== "ArrowRight") return k === "Enter" || k === "u" || k === "U" || k === "p" || k === "P" ? done() : false;
    if (k === "Enter") this.pick("Enter");
    else if (k === "ArrowLeft" || k === "ArrowRight") this.pick("Tab");
    else if (k === "u" || k === "U") this.pick("U");
    else if (k === "p" || k === "P") this.pick("P");
    else return false;
    return done();
  }

  /** The partner list's keys: the list and Enter. True when handled. */
  private tradePartnerKey(e: KeyboardEvent, top: Extract<Overlay, { id: "tradePartner" }>): boolean {
    const k = e.key;
    const n = this.partnerOrder().length;
    const to = k === "ArrowDown" ? top.sel + 1 : k === "ArrowUp" ? top.sel - 1 : k === "PageDown" ? top.sel + 10 : k === "PageUp" ? top.sel - 10 : k === "Home" ? 0 : k === "End" ? n - 1 : null;
    if (to !== null) {
      top.sel = Math.max(0, Math.min(Math.max(0, n - 1), to));
      this.revealPending = true;
      this.render();
      e.preventDefault();
      return true;
    }
    if (k === "Enter") {
      if (!e.repeat) this.pick("Enter");
      e.preventDefault();
      return true;
    }
    return false;
  }

  /** The trade screen's replies. True when the reply rendered itself. */
  private onTradeReply(intent: FrIntent, res: FranchiseReply, id: number | undefined): boolean {
    if (this.tradeAwaitReply) {
      this.tradeAwaitReply = false;
      this.tradeReplyReveal = true;
    }
    const top = this.stack.find((o): o is Extract<Overlay, { id: "trade" }> => o.id === "trade");
    const t = top?.t ?? null;
    const s = this.fr.season;
    if (intent === "tradeSave") {
      if (res.op === "saved") this.storeFranchise(res.save, () => "The trade is made, but it couldn't be saved in this browser window.");
      else console.error(`Franchise save after a trade failed: ${JSON.stringify(res)}`);
      return false;
    }
    if (intent === "tradeSummaries") {
      if (res.op === "leagueSummaries" && s !== null) s.summaries = res.summaries;
      return false;
    }
    if (intent === "tradePropose") return this.onTradeAnswer(res, id);
    if (t === null) return false;
    const me = this.userTeamId();
    switch (intent) {
      case "tradeUserSummary":
      case "tradePartnerSummary": {
        if (res.op !== "teamSummary") {
          console.error(`Franchise teamSummary for the trade failed: ${JSON.stringify(res)}`);
          this.status = "Couldn't load the roster.";
          return false;
        }
        const which: TradeSide | null = res.summary.teamId === me ? "user" : res.summary.teamId === t.offer.partner ? "partner" : null;
        if (which === null) return false;
        t[which] = res.summary;
        t.facts = { ...t.facts };
        if (res.roster === undefined) delete t.facts[which];
        else t.facts[which] = res.roster;
        // A player in the offer who has left the roster comes out of it (F10 States).
        const kept = keepOnRoster(t.offer, t.user, t.partner);
        if (kept.gone.length > 0) {
          t.offer = kept.offer;
          this.status = `${kept.gone.length === 1 ? "A player is" : "Players are"} no longer on the roster: removed from the offer.`;
          this.requestPreview(t);
        }
        if (this.movesOn()) {
          // How many must go follows his roster; the highlight stays on a line of the list.
          const fit = fitCuts(kept.offer, overBy(kept.offer, t.user, this.fr.league?.rounds ?? 0));
          if (fit !== t.offer) this.tradeChanged(t, fit);
          t.sel[which] = Math.max(0, Math.min(t.sel[which], this.tradeSideLines(t, which).length - 1));
        }
        return false;
      }
      case "tradePreview": {
        if (id !== t.previewId) return false;
        if (res.op !== "trade") {
          console.error(`Franchise evaluateTrade failed: ${JSON.stringify(res)}`);
          t.preview = null;
          return false;
        }
        t.preview = res.preview;
        const a = res.preview.answer;
        if (appFault(a)) console.error(`Trade offer the screen should not build: ${JSON.stringify(a)}`);
        // Not legal: the sentence in the status line too (F10 States), with roster moves off.
        const off = answerOff(a, me ?? "", (x) => this.seasonNick(x), this.fr.league?.rounds ?? 0);
        if (!this.movesOn()) {
          if (off !== null) this.status = off;
          return false;
        }
        // The offer area shows it already, so it is only said, once until the reason changes.
        if (off !== null && off !== t.saidOff && id !== t.quietId) this.say(off);
        t.saidOff = off;
        return false;
      }
      default:
        return false;
    }
  }

  /**
   * The answer to Propose, always handled from the offer as sent (tradeOut), even when the trade
   * screen has closed or shows another partner since: an acceptance is saved, both rosters and the
   * league's summaries are asked for again and the log names the partner it went to. The answer
   * lines show only on the screen it came from, while that screen is open.
   */
  private onTradeAnswer(res: FranchiseReply, id: number | undefined): boolean {
    const out = id === undefined ? undefined : this.tradeOut().get(id);
    if (id !== undefined) this.tradeOut().delete(id);
    if (out === undefined) return false;
    const { offer, t } = out;
    t.waiting = false;
    if (this.status === TRADE_WAITING) this.status = "";
    const open = this.stack.some((o) => o.id === "trade" && o.t === t);
    const me = this.userTeamId();
    const partner = offer.partner;
    if (res.op !== "tradeProposed") {
      console.error(`Franchise proposeTrade failed: ${JSON.stringify(res)}`);
      if (open) this.status = "No answer came back. Nothing changed. Try again.";
      this.tradeLog({ event: "offer", partner, give: offer.give.length, get: offer.get.length, answer: "noAnswer" });
      this.tradeUnheld(t);
      return false;
    }
    const a = res.answer;
    this.tradeLog({ event: "offer", partner, give: offer.give.length, get: offer.get.length, answer: a.code, ...(out.userGap === undefined ? {} : { userGap: out.userGap }), ...(out.partnerGap === undefined ? {} : { partnerGap: out.partnerGap }), ...(out.meterWord === undefined ? {} : { meterWord: out.meterWord }) });
    if (a.code === "accepted") {
      if (me !== null) this.frSend({ op: "teamSummary", teamId: me }, "tradeUserSummary");
      this.frSend({ op: "teamSummary", teamId: partner }, "tradePartnerSummary");
      this.frSend({ op: "save" }, this.movesOn() ? "heldSave" : "tradeSave");
      this.frSend({ op: "leagueSummaries" }, "tradeSummaries");
      // Who is hurt may have changed teams.
      if (this.health() !== undefined) this.frSend({ op: "seasonView" }, "seasonView");
      this.askTraining();
      if (this.movesOn()) this.askMine();
    } else this.tradeUnheld(t);
    const extra = a.code === "accepted" && this.movesOn() ? this.tradeMoves(t, res.moves ?? [], partner) : [];
    const lines = answerLines(a, this.seasonNick(partner), extra);
    // Polite live region: both lines (Accessibility), wherever the player is.
    if (lines !== null) this.say(`${lines.result} ${lines.body}`);
    if (!open) {
      // He went back before the answer: it shows on the screen he is on.
      if (this.movesOn() && lines !== null) this.status = `${lines.result} ${lines.body}`;
      return false;
    }
    if (lines === null) {
      // Closed or not legal between the preview and the press: the sentence, nothing changed.
      this.status = answerOff(a, me ?? "", (x) => this.seasonNick(x), this.fr.league?.rounds ?? 0) ?? "Nothing changed.";
      return false;
    }
    t.answer = { answer: a, partner, ...(extra.length === 0 ? {} : { extra }) };
    this.tradeAnswerDue = this.phone();
    if (a.code === "accepted") {
      // The offer empties only if it still names this partner (it can't change while waiting).
      if (t.offer.partner === partner) t.offer = emptyOffer(partner);
      t.side = "user";
      t.preview = null;
      t.previewId = 0;
    } else if (PROPOSABLE.has(a.code)) t.afterNo = a.code;
    return false;
  }

  /** No trade was made, so there is nothing to save: what he pressed meanwhile goes on. */
  private tradeUnheld(t: TradeFront): void {
    if (this.fr.season?.saveHold?.trade?.t === t) this.settleHold();
  }

  /** What an accepted trade did beside the swap: "You cut R. Pell." "They cut J. Hale." From the rosters and the preview as they were proposed. */
  private tradeMoves(t: TradeFront, moves: readonly MoveRecord[], partner: TeamId): string[] {
    const names = new Map([...playersById(t.preview?.after?.partner ?? null), ...playersById(t.partner), ...playersById(t.user)]);
    const nameOf = (id: string): string => shortName(names.get(id)?.name ?? "a player");
    return [...movesText(moves.filter((m) => m.teamId !== partner), nameOf, YOU_DID), ...movesText(moves.filter((m) => m.teamId === partner), nameOf, THEY_DID)];
  }

  /** In a franchise with roster moves: from Propose until the answer is saved the other actions wait, as for a move, so a save that fails undoes the trade alone. */
  private holdTrade(t: TradeFront): void {
    const s = this.ensureSeason();
    const was = { offer: t.offer, side: t.side, sel: { ...t.sel }, user: t.user, partner: t.partner, ...(t.facts === undefined ? {} : { facts: t.facts }) };
    s.saveHold = { words: TRADE_SAVE, before: this.fr.record, next: [], ...(s.mine === undefined ? {} : { team: s.mine }), trade: { t, was } };
  }

  /** Before a rebuild: each roster list's scroll, and the end of a held row once the player has scrolled. */
  private captureTradeScroll(): void {
    const t = this.stack.find((o): o is Extract<Overlay, { id: "trade" }> => o.id === "trade")?.t;
    if (t === undefined) return;
    for (const side of ["user", "partner"] as const) {
      const el = this.root.menu.querySelector<HTMLElement>(`.trade-scroll[data-side="${side}"]`);
      if (el !== null) t.scroll[side] = el.scrollTop;
    }
    if (t.hold === undefined || this.tradeUnscrolled(t.hold)) return;
    // The pick's own reply must not pull the page back either.
    t.hold = undefined;
    this.tradeAwaitReply = false;
    this.tradeReplyReveal = false;
  }

  /** Whether a held row's page and list are still where the app last left them: the player hasn't scrolled. */
  private tradeUnscrolled(hold: NonNullable<TradeFront["hold"]>): boolean {
    const at = this.tradeRowAt(hold.row);
    return at !== null && Math.abs(at.page - hold.page) <= 1 && Math.abs(at.list - hold.list) <= 1;
  }

  private tradeRow(id: string): HTMLElement | undefined {
    return [...this.root.menu.querySelectorAll<HTMLElement>(".trade-table tr")].find((r) => r.getAttribute("id") === id);
  }

  /** A roster row as it is drawn: its top on screen and its two scrollers' places. Null when it isn't drawn. */
  private tradeRowAt(id: string): NonNullable<TradeFront["hold"]> | null {
    const row = this.tradeRow(id);
    if (row === undefined) return null;
    return { row: id, top: this.rectOf(row).top, page: this.container().scrollTop, list: row.closest<HTMLElement>(".trade-scroll")?.scrollTop ?? 0 };
  }

  /** Scrolls a roster list by the least amount until the row is inside it, clear of the table head. */
  private keepInList(box: HTMLElement, row: HTMLElement): void {
    const head = box.querySelector<HTMLElement>("thead")?.offsetHeight ?? 0;
    if (row.offsetTop - head < box.scrollTop) box.scrollTop = Math.max(0, row.offsetTop - head);
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
  }

  /**
   * After a rebuild: the picked row back where it was on screen, by its own list first (never past the
   * list's edge), then by the page for what is left. As close as the two scroll ranges allow.
   */
  private holdTradeRow(t: TradeFront): void {
    if (t.hold === undefined) return;
    const { row: id, top } = t.hold;
    const row = this.tradeRow(id);
    const list = row?.closest<HTMLElement>(".trade-scroll") ?? null;
    if (row === undefined || list === null) {
      t.hold = undefined;
      return;
    }
    list.scrollTop += this.rectOf(row).top - top;
    this.keepInList(list, row);
    this.container().scrollTop += this.rectOf(row).top - top;
    // The reveal then keeps it clear of the legend.
    this.tradeRevealDue = true;
  }

  /** After a rebuild: each roster's scroll back, the focused side's highlighted line in view (clear of the table head). */
  private placeTradeScroll(): void {
    const top = this.top();
    const t = top?.id === "trade" || top?.id === "tradePartner" ? top.t : undefined;
    if (t !== undefined)
      for (const side of ["user", "partner"] as const) {
        const box = this.root.menu.querySelector<HTMLElement>(`.trade-scroll[data-side="${side}"]`);
        if (box === null) continue;
        box.scrollTop = t.scroll[side];
        const row = top?.id === "trade" && side === t.side ? box.querySelector<HTMLElement>("tr.sel") : null;
        if (row === null) continue;
        this.keepInList(box, row);
        t.scroll[side] = box.scrollTop;
      }
    const list = top?.id === "tradePartner" ? this.root.menu.querySelector<HTMLElement>(".draft-overlay .compare-scroll") : null;
    const line = list?.querySelector<HTMLElement>("tr.sel") ?? null;
    if (list !== null && list !== undefined && line !== null) {
      if (line.offsetTop < list.scrollTop) list.scrollTop = line.offsetTop;
      else if (line.offsetTop + line.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = line.offsetTop + line.offsetHeight - list.clientHeight;
    }
  }

  /**
   * F10's cursor, the focused roster's selected line, after the rosters' own scroll (placeTradeScroll):
   * the page scrolls by the least amount, at once, until the line sits fully clear of the sticky legend
   * (DESIGN.md Legend). Only on a fresh screen or a cursor key (a move, Enter, Tab, U), never on a data reply.
   */
  private tradeRevealDue = false;
  /** A cursor key on F10 sent a request (Enter's preview): the first trade reply after it reveals the line again. */
  private tradeAwaitReply = false;
  private tradeReplyReveal = false;
  private revealTradeLine(): void {
    const top = this.top();
    if (top?.id !== "trade") return;
    const { t } = top;
    this.holdTradeRow(t);
    // Data replies (a preview, an answer, a roster) redraw without it, so a page the player scrolled stays put.
    if (this.tradeRevealDue) {
      this.tradeRevealDue = false;
      this.scrollTradeLineClear();
    }
    if (t.hold !== undefined) {
      const at = this.tradeRowAt(t.hold.row);
      t.hold = at === null ? undefined : { ...at, top: t.hold.top };
    }
  }

  /** Scrolls the page by the least amount, at once, until the selected line is on screen and clear of the pinned bar. */
  private scrollTradeLineClear(): void {
    const box = this.container();
    const line = box.querySelector<HTMLElement>(".trade-table .sel");
    if (line === null || line.offsetHeight === 0) return;
    // The key legend, or the status that pins alone where large text unpins the legend.
    const pinned = (e: HTMLElement): boolean => e.closest("[inert]") === null && window.getComputedStyle(e).position === "sticky";
    const foot = [...box.querySelectorAll<HTMLElement>(".key-legend"), ...box.querySelectorAll<HTMLElement>(".status")].find(pinned) ?? null;
    // Boxes in layout px (rectOf, Decision 15), to meet clientHeight and scrollTop under a page scale.
    const edge = this.rectOf(box).top + box.clientTop;
    const port = edge + this.headClear(box);
    const r = this.rectOf(line);
    // Where the pinned bar starts in the viewport (its own top), else the scroller's bottom.
    const bottom = foot !== null ? Math.min(edge + box.clientHeight - this.rectOf(foot).height, edge + box.clientHeight) : edge + box.clientHeight;
    const d = r.top < port ? r.top - port : r.bottom > bottom ? Math.min(r.bottom - bottom, r.top - port) : 0;
    if (Math.abs(d) > 0.01) box.scrollTop += d > 0 ? Math.ceil(d) : Math.floor(d);
  }

  /** A phone's Propose is pinned under the rosters: the answer, above them, scrolls into view once. */
  private revealTradeAnswer(): void {
    const top = this.top();
    if (this.tradeAnswerDue !== true || top?.id !== "trade") return;
    this.tradeAnswerDue = false;
    // The replies after a yes must not carry the page back to the picked row.
    top.t.hold = undefined;
    const box = this.container();
    const line = box.querySelector<HTMLElement>(".trade-answer");
    if (line === null) return;
    // Its top just under the header line: both lines and the offer's after it show.
    box.scrollTop = Math.max(0, box.scrollTop + Math.floor(this.rectOf(line).top - this.rectOf(box).top) - this.headClear(box) - 16);
  }
  private tradeAnswerDue = false;

  /** One roster or both at once: under TRADE_LAYOUT.oneRosterUnder px of frame, or at 150% text and up, one (F10 Responsive). */
  private tradeOneRoster(): boolean {
    const frame = Math.min(DASHBOARD.frameMax, this.pageNow().width - DASHBOARD.gutter);
    return frame < TRADE_LAYOUT.oneRosterUnder || this.settings.textSize >= 150;
  }

  /** F10. `live`: the trade screen is on top (else it is drawn inert under the partner list). */
  private tradeFrame(t: TradeFront, live: boolean): HTMLElement {
    const s = this.fr.season;
    const v = s?.view ?? null;
    const model = this.tradeModel(t);
    const one = this.tradeOneRoster();
    const frame = h("div", { class: `menu-frame dashboard trade-frame${this.movesOn() ? " uneven" : ""}${one ? " one-roster" : ""}${t.facts?.user === undefined ? "" : " lineups"}` });
    const partnerId = t.offer.partner;
    const pnick = partnerId === null ? "" : this.seasonNick(partnerId);
    const team = partnerId === null ? undefined : this.seasonTeam(partnerId);
    const st = partnerId === null ? undefined : standingOf(s?.standings ?? null, partnerId);
    frame.append(
      headLine(h("div", { class: "trade-head" }, h("h1", { class: "menu-title" }, "Trade"), v === null ? null : h("span", { class: "note trade-deadline" }, tradeHeaderLine(v))), live ? this.closeFor(model.title) : null),
      partnerLine({ id: partnerId, nickname: pnick, name: team === undefined ? pnick : `${placeOf(team.nickname, team.place)} ${team.nickname}`, record: st === undefined ? "" : wlt(st) }),
    );
    const users = playersById(t.user);
    const theirs = playersById(t.partner);
    const give = t.offer.give.map((id) => users.get(id)).filter((p): p is PlayerView => p !== undefined);
    const get = t.offer.get.map((id) => theirs.get(id)).filter((p): p is PlayerView => p !== undefined);
    const offer = h("div", { class: "trade-offer" });
    if (offerEmpty(t.offer)) offer.append(h("p", { class: "note trade-empty" }, "Add players from each roster."));
    else {
      const m = meterValues(t.preview);
      const own = ownGap(t.preview);
      const cut = this.tradeCutMen(t);
      const max = this.motion?.trade.meterMax ?? 0;
      const hurt = (side: TradeSide, players: readonly PlayerView[]): Map<string, string> =>
        new Map(players.flatMap((p) => {
          const out = hurtOf(t.facts?.[side], p.id);
          return out === undefined ? [] : [[p.id, offerHurtText(p, out)] as const];
        }));
      offer.append(offerSide("You give", give, "give", hurt("user", give), cut.length === 0 ? null : cutsLine(cut)), m !== null ? valueMeter(m, pnick, max) : own !== null ? ownMeter(own, max) : h("div", { class: "trade-meter none", "aria-hidden": "true" }), offerSide("You get", get, "get", hurt("partner", get)));
    }
    const off = this.tradeProposeOff(t);
    const notes = h("div", { class: "trade-notes" });
    // Beside Propose: the note, or why it is off (the empty offer's sentence is already where the offer goes).
    if (!offerEmpty(t.offer)) notes.append(h("p", { class: `note trade-propose${off === null ? "" : " off"}` }, off ?? "If they accept, the trade is made."));
    const warn = tradeWarning(this.training(), [...t.offer.give, ...(t.offer.cuts ?? [])]);
    if (warn !== null) notes.append(h("p", { class: "note" }, warn));
    // The answer replaces the after lines until the offer next changes (F10).
    const lines = t.answer === null ? null : answerLines(t.answer.answer, this.seasonNick(t.answer.partner), t.answer.extra);
    if (lines !== null) notes.append(h("p", { class: "trade-answer" }, lines.result), h("p", { class: "trade-answer-body" }, lines.body));
    else {
      const after = t.preview?.after ?? null;
      if (after !== null && t.user !== null && t.partner !== null) {
        const moves = t.preview?.moves ?? [];
        // With opinions on nothing of theirs shows until they answer (docs/specs/m6a-screens-build.md, section 7).
        const hidden = partnerHidden(t.preview);
        const both = new Map([...(moves.length === 0 ? [] : playersById(after.partner)), ...users, ...theirs]);
        const offered = [...t.offer.give, ...t.offer.get];
        const of = (team: TeamId | null): string[] => moves.filter((x) => x.teamId === team).map((x) => x.playerId);
        const you = afterLine("you", afterParts(t.user, after.user, offerPositions([...offered, ...(t.offer.cuts ?? [])], both, this.fr.league)));
        const them = hidden ? null : afterLine("they", afterParts(t.partner, after.partner, offerPositions([...offered, ...of(partnerId)], both, this.fr.league)));
        const { playerCount } = after.user;
        const count = this.movesOn() && playerCount < (this.fr.league?.rounds ?? 0) ? `You'd have ${playerCount} players.` : null;
        const theirMoves = hidden || partnerId === null ? "" : movesText(moves.filter((x) => x.teamId === partnerId), (id) => shortName(both.get(id)?.name ?? "a player"), THEY_WOULD).join(" ");
        for (const l of [you, count, them, theirMoves === "" ? null : theirMoves]) if (l !== null) notes.append(h("p", { class: "note trade-after" }, l));
      }
    }
    frame.append(offer, notes);
    const sheet = h("section", { class: "sheet trade-sheet" });
    const side = (which: TradeSide): HTMLElement => {
      const summary = which === "user" ? t.user : t.partner;
      const unit = TRADE_UNIT_WORD[TRADE_UNITS[t.unit[which]] ?? "offense"];
      const name = which === "user" ? "Your roster" : partnerId === null ? "Their roster" : `${pnick} roster`;
      const col = h("div", { class: `trade-side${which === t.side ? " focused" : ""}` }, h("p", { class: "section-label" }, `${name}: ${unit}`));
      const lines = this.tradeSideLines(t, which);
      if (which === "partner" && partnerId === null) col.append(h("p", { class: "soft" }, this.touchPhone() ? "Tap With to choose a team to trade with." : "Choose a team to trade with: P."));
      else if (summary === null) col.append(h("p", { class: "soft" }, "Loading the roster..."));
      else if (lines.length === 0) col.append(h("p", { class: "soft" }, "No players in this unit."));
      else
        col.append(
          h(
            "div",
            { class: "trade-scroll", "data-side": which },
            tradeTable(lines, {
              side: which,
              sel: live && which === t.side ? t.sel[which] : -1,
              label: `${name}, ${unit}`,
              phone: this.phone(),
              short: this.stacked(),
              onRow: (at, e) => {
                // The second tap of the one that closed Who goes.
                if (this.moveScreen != null && this.moveScreen.top === this.top() && performance.now() - this.moveScreen.at < SECOND_PRESS_MS) return;
                const busy = this.tradeBusy(t);
                if (busy !== null) {
                  this.tradeWaiting(busy);
                  return;
                }
                const id = (n: number): string => `tr-${which}-${lines[n]?.p.id ?? ""}`;
                // A double click means one player: where no scroll could hold his row, it still lands on him.
                // Once the player has scrolled, the click is on whoever he brought under the pointer.
                const again = t.hold !== undefined && t.hold.row === t.pick?.row && this.tradeUnscrolled(t.hold) && repeatPick(t.pick, e) ? lines.findIndex((_, n) => id(n) === t.pick?.row) : -1;
                const i = again < 0 ? at : again;
                t.side = which;
                t.sel[which] = i;
                t.pick = { x: e.clientX, y: e.clientY, at: e.timeStamp, row: id(i) };
                t.hold = this.tradeRowAt(id(i)) ?? undefined;
                this.pick("Enter");
              },
            }),
          ),
        );
      return col;
    };
    if (one) sheet.append(side(t.side));
    else sheet.append(side("user"), side("partner"));
    const legend = this.keyLegend({ ...model, rows: drawnRows("trade", model.rows).filter((r) => r.key !== "P") }, "Trade keys", { Tab: "Tab" });
    const help = h("p", { class: "small soft trade-help" }, this.movesOn() ? "How the trade model values your roster before and after. What they need to say yes is not shown." : "How the trade model values each roster before and after. You see your number. For them you see only whether they gain or lose; what they need to say yes is not shown.");
    // On a phone the bar is pinned: the help scrolls with the screen, not in the bar.
    if (!this.phone()) legend.append(help);
    // There the status sits over the keys in that bar, as the depth chart's does: after a roster as long as the
    // screen it would be out of sight. Large text unpins the bar (styles.css): the status then pins alone.
    const status = h("p", { class: live ? "status" : "trade-status", role: "status" });
    const inBar = this.phone() && !(this.settings.textSize >= 150 && frame.classList.contains("lineups"));
    if (inBar) legend.prepend(status);
    frame.append(sheet, ...(this.phone() ? [help] : []), ...(inBar ? [] : [status]), legend);
    if (!live) return inertBelow(frame);
    return frame;
  }

  /** F10's partner list: the Teams table (record, team and unit averages; no Needs, C12) over the trade screen. */
  private tradePartnerFrame(top: Extract<Overlay, { id: "tradePartner" }>): HTMLElement {
    const below = this.tradeFrame(top.t, false);
    const model = this.screenModel() as ScreenModel;
    const s = this.fr.season;
    const order = this.partnerOrder();
    const panel = h("section", { class: "draft-overlay-panel partner-panel", role: "dialog", "aria-modal": "true", "aria-label": model.title }, headLine(h("h2", { class: "menu-title" }, model.title), this.closeFor(model.title)));
    if (order.length === 0) panel.append(h("p", { class: "soft" }, "Working..."));
    else {
      panel.append(h("p", { class: "note" }, "Averages are of each team's projected starters."));
      const table = teamsTable(order, s?.standings ?? null, {
        sel: top.sel,
        userTeam: this.userTeamId() ?? "",
        nick: (id) => this.seasonNick(id),
        onRow: (i) => {
          top.sel = i;
          this.pick("Enter");
        },
      });
      panel.append(h("div", { class: "compare-scroll" }, table));
    }
    panel.append(h("p", { class: "status", role: "status" }), this.keyLegend(this.drawn(top, model), "Trade with keys"));
    return h("div", { class: "draft-stack" }, below, h("div", { class: "draft-overlay" }, panel));
  }

  private showSimError(info: SimErrorInfo): void {
    this.animator.stop();
    this.animating = false;
    this.autoAdvancing = false;
    if (this.game !== null && this.game !== undefined) this.stopRun(this.game);
    // In a franchise (its draft, season or game), Restart reloads the franchise, not the quick-play save.
    const franchise = this.fr.season !== null || this.fr.room !== null || this.game?.franchise !== undefined;
    if (this.fr.season !== null) this.fr.season.play = null;
    this.stack = [{ id: "title" }, { id: "simError", info: { ...info, seed: info.seed ?? this.game?.matchup.seed ?? null, playCount: info.playCount ?? this.game?.state?.playCount ?? null }, ...(franchise ? { franchise: true } : {}) }];
    // A game's screen that waited is gone with the rest.
    this.dropWait?.();
    this.render();
  }

  private textCtx(g: GameView): TextCtx {
    const players = new Map<string, PlayerText>();
    for (const team of ["home", "away"] as const) for (const p of g.matchup[team].pool.players) players.set(p.id, { name: p.name, number: p.number, team });
    return {
      human: g.human,
      teams: { home: g.matchup.home, away: g.matchup.away },
      players,
      labels: this.labels,
      regulationPeriods: this.ui?.rules.game.regulationPeriods ?? 4,
      endZoneYards: this.ui?.rules.field.endZoneYards ?? 10,
    };
  }

  private numbers(): Record<string, number> {
    const m = this.game?.matchup ?? this.matchup;
    if (m === null || m === undefined) return {};
    return Object.fromEntries([...m.home.pool.players, ...m.away.pool.players].map((p) => [p.id, p.number]));
  }

  /** Each player's card ratings (base ratings and his position's skills), for the field motion (decision 12 reversed: ratings drive how he moves). */
  private motionRatings(): NonNullable<TimelineCtx["ratings"]> {
    const m = this.game?.matchup ?? this.matchup;
    if (m === null || m === undefined) return {};
    return Object.fromEntries([...m.home.pool.players, ...m.away.pool.players].map((p) => [p.id, { ...p.ratings, ...p.skills }]));
  }

  private reducedMotion(): boolean {
    return this.settings.reducedMotion === "on" || (this.settings.reducedMotion === "system" && this.reducedQuery.matches);
  }

  private frameOpts(): FrameOpts {
    const guy = this.gameGuy(this.game);
    return {
      numbers: this.numbers(),
      ...(guy === null ? {} : { names: { [guy.playerId]: surname(guy.name).toUpperCase() } }),
      ratings: this.ratingLabels(),
      labelContent: this.settings.labelContent,
      focused: this.markCard,
      markLabels: this.settings.markLabels,
      routeAlpha: this.phone() ? this.phoneRouteAlpha(this.templates?.timing.routeAlpha ?? 0.4) : (this.templates?.timing.routeAlpha ?? 0.4),
      // On a phone, field labels never draw over the 125% size (Decision 4, PH4).
      textScale: this.phone() ? Math.min(this.settings.textSize / 100, PHONE.labelTextCap) : this.settings.textSize / 100,
      // Phone replay mode with Paths on (the animator draws them on the record's frames only); the desktop board sets its own (drawBoard).
      ...(this.replay != null && this.replayPaths ? { paths: true } : {}),
      // The pixel players' poses (docs/specs/m2-8bit-players.md, Data).
      ...(this.motion === null ? {} : { players: this.motion.players }),
      reducedMotion: this.reducedMotion(),
    };
  }

  /** Each player's overall (position-weighted card ratings, before home field), shown beside his number. */
  private ratingLabels(): Record<string, number> {
    const m = this.game?.matchup ?? this.matchup;
    const t = this.templates;
    if (m === null || m === undefined || t === null) return {};
    return Object.fromEntries([...m.home.pool.players, ...m.away.pool.players].map((p) => [p.id, overallRating(p, t.overallWeights)]));
  }

  /** The field's scene; `downTag` is the bug's down block text for a play's set phase (field.downTag). */
  private sceneFor(possession: Team, los: number, firstDown: number | null, downTag?: string): FieldScene {
    const m = this.game?.matchup ?? this.matchup;
    // One rule for the game's field and the main menu's (teamScene).
    return teamScene(m ?? null, possession, { los, firstDown, endZoneYards: this.ui?.rules.field.endZoneYards ?? 10, ...(downTag === undefined ? {} : { downTag }) });
  }

  /** Each team's own color slot, by nickname. */
  private slots(m: Pick<Matchup, Team>): Record<Team, number> {
    return { away: slotOf(m.away.nickname, m.away.index), home: slotOf(m.home.nickname, m.home.index) };
  }

  /** What each team wears in this matchup (matchupInk). */
  private inks(m: Matchup): { readonly away: TeamInk; readonly home: TeamInk } {
    const s = this.slots(m);
    return matchupInk(s.away, s.home);
  }

  /** The field layout the canvas draws: the play stage's centered column (DESIGN.md Play screen). */
  private fieldLayout(): Layout {
    // Stacked: the column is the width less the side insets, full bleed (Layout, Stacked).
    if (this.phone()) return this.layoutNow;
    return { ...this.layoutNow, column: this.stageNow().column };
  }

  /** The play screen's column and rail: flush left with the matchup rail on the wide stage (GD29), else playStage's. */
  private stageNow(): PlayStage {
    return this.wide === true ? playStageWide(this.layoutNow) : playStage(this.layoutNow, this.settings.textSize / 100);
  }

  // ------------------------------------------------------------ the game loop on this side

  private async onStep(m: StepIn): Promise<void> {
    const fresh = this.game === null || m.resumed || this.game.matchup.seed !== m.matchup.seed;
    if (fresh) {
      this.game = { matchup: m.matchup, ...(m.franchise === undefined ? {} : { franchise: m.franchise, outBefore: new Set(this.health()?.roster.hurt.map((h) => h.playerId)) }), human: m.human, state: m.state, request: null, menu: null, events: [], lastPlay: null, result: "", cardResult: "", before: [], autoChain: [], calls: "", eventLines: [], why: null, save: null, framePossession: null, shownPending: null, requestAt: 0, runoffShown: 0, lastSame: false, drive: null };
      this.flights.clear();
      // The scrub bar: no last play until this game's first (scrub spec, States).
      this.animator.clearRecord?.();
      // S2: no box score or log from the last game.
      this.box = null;
      this.logCache = null;
      // A new or resumed game's halftime and end screens slide and count up again.
      this.heroAt = null;
      this.bugShown = null;
      this.trackerShown = null;
      this.stack = [{ id: "game" }];
      // Game mode from the first step: the cut (main menu spec decision 10).
      this.applyMode();
      // The pixel players' atlases are baked again for this game's two teams (docs/specs/m2-8bit-players.md D11).
      FIGURES.clear();
      // A new game has no series yet; a resumed one keeps a push that came for its seed.
      if (!m.resumed || this.wp.quick?.seed !== m.matchup.seed) this.wp.quick = null;
      if (!m.resumed)
        bumpLog((l) => {
          l.gamesStarted++;
          l.games = [...(l.games ?? []), { seed: m.matchup.seed, leagueSeed: m.matchup.leagueSeed, at: new Date().toISOString() }];
        });
    }
    const g = this.game as GameView;
    const before = g.state;
    // This step answers Auto: nothing but its big plays is animated, and the run says one thing at its end.
    const run = g.run?.sent === true ? g.run : null;
    // A reload keeps the summary of the drive it interrupted.
    if (m.resumed && this.settings.defense === "auto") g.driveSummary = m.endedDrive ?? null;
    if (run !== null) {
      run.sent = false;
      if (m.endedDrive != null) run.drive = m.endedDrive;
      if (run.stretch === undefined && run.drive !== null) g.driveSummary = run.drive;
    }
    // The save carries what this step's last play is drawn with (Decision 12, PH22), worked out
    // before the loop below changes the run-off and pending bookkeeping it reads. A resumed save's
    // own hint comes back from the worker.
    if (m.resumed) {
      if (m.save !== null && m.save.replay !== undefined) g.replayHint = m.save.replay;
    } else {
      const hint = drawnLastPlay(g, m.events, g.events.filter((e) => e.t === "play").length);
      if (hint !== null) g.replayHint = hint;
    }
    g.save = m.save === null ? null : withReplay(m.save, g.replayHint);
    // A franchise game is kept in the franchise's own record (saved after every answer), not the quick-play save.
    if (g.save !== null) this.persist(g.save);
    if (m.resumed) {
      g.events = [...m.events];
      g.state = m.state;
      const last = [...m.events].reverse().find((e): e is PlayEvent => e.t === "play");
      if (m.injuries !== undefined) {
        g.injuries = [...m.injuries];
        // A decision after the snap: its play is the latest one, though it isn't in the log yet.
        const asked = pendingPlay(m.request);
        const snaps = asked === null || m.state === null ? m.events : [...m.events, pendingEvent(m.state, asked)];
        g.hurt = unseenNotices(m.injuries, snaps, { human: g.human, autoAdvance: this.settings.autoAdvance !== "off", autoDefense: this.settings.defense === "auto" });
        g.hurtWords = this.saidHurt(g, g.hurt);
      }
      if (last !== undefined) {
        this.setPlayText(g, last);
        // Decision 12 (PH22): the last play's replay record, rebuilt from the event log.
        this.rebuildRecord(g, last, m.events, g.replayHint);
      }
      // Reloaded at Halftime, or before the second half's first call: it opens again.
      if (this.ui !== null && stillAtHalf(m.events, m.request, this.ui.rules.game.periodsPerHalf)) {
        await this.wait((done) => ({ id: "halftime", done }));
        if (this.gameLeft(g)) return;
      }
    } else {
      let prev = before;
      let runoff = 0;
      let pre: RefText[] = [];
      // The drive line waits for the step's drive: the plays in between would show the old one.
      if (m.events.some((e) => e.t === "play")) {
        g.drive = null;
        this.dropReadHurt(g);
      }
      for (const ev of m.events) {
        g.events.push(ev);
        const ctx = this.textCtx(g);
        if (ev.t === "runoff") {
          runoff += ranOff(ev);
          pre.push(eventLineRefs(ev, ctx) ?? "");
          continue;
        }
        if (ev.t === "timeout") {
          // Timeouts come before the snap of their dead ball; they show with that play.
          pre.push(eventLineRefs(ev, ctx) ?? "");
          continue;
        }
        if (ev.t === "play") {
          // Q1: this play ran because the app continued its dead ball itself.
          const wasAuto = this.autoPlay;
          // Compared without a close call's verdict: a ruling that stood was shown without it (code review).
          const key = pendingKey(ev.play);
          g.eventLines = pre;
          pre = [];
          // A run-off the request's snapshot already showed before the snap isn't counted down again.
          const cut = run !== null && !this.bigPlay(g, ev);
          // A play after a stretch puts its summary out of date.
          if (run?.stretch === undefined) g.simmed = null;
          if (run?.stretch !== undefined) run.stretch.undrawn = cut ? ev : null;
          // The next play ends the last quarter's line score (not cutToPlay, which draws a stretch's last play again after its quarter has ended).
          if (cut) g.periodEnd = null;
          if (cut) this.cutToPlay(g, ev, run?.stretch !== undefined);
          else if (g.shownPending !== key) await this.animate(g, ev, runoff, prev);
          // Shown already while a request was pending: its moment fires now, from the committed result.
          else await this.replayMoment(g, ev);
          if (this.gameLeft(g)) return;
          g.runoffShown = 0;
          g.shownPending = null;
          runoff = 0;
          // The play screen stays up between a run's plays.
          if (run !== null) this.autoAdvancing = true;
          const hurt = (m.injuries ?? []).filter((n) => n.play === g.events.length - 1);
          if (hurt.length > 0) {
            (g.injuries ??= []).push(...hurt);
            (g.hurt ??= []).push(...hurt);
          }
          // On a game's last play nobody comes in because there is no next snap, not because nobody is healthy.
          const over = m.state?.phase === "final" && !m.events.slice(m.events.indexOf(ev) + 1).some((e) => e.t === "play");
          g.hurtWords = this.saidHurt(g, hurt, over);
          const words = this.setPlayText(g, ev, run !== null);
          if (run !== null && !cut) run.said.push(words);
          else if (run !== null && g.hurtWords !== "") run.said.push(g.hurtWords);
          // Q1 "Before that:": the auto-advanced plays right before this one, when it was auto-advanced too.
          g.before = wasAuto ? g.autoChain.slice(-2) : [];
          g.autoChain = wasAuto ? [...g.autoChain, ev] : [];
          this.autoPlay = false;
          // fx.firstDown in the bug: a new set of downs for the same team flashes the down segment once.
          if (newFirstDown(ev.before, ev.after, { kind: ev.play.kind, stood: playStood(ev, this.ui?.rules.penalties ?? {}), endSpot: playEnd(ev.play) })) this.flights.start("firstDown", {}, performance.now());
          prev = { ...prev, ...ev.after } as GameState;
          // The scoreboard follows each play, not the end of the batch.
          this.showCommitted(g, ev);
          this.render();
          continue;
        }
        const line = eventLineRefs(ev, ctx);
        if (line !== null) g.eventLines.push(line);
        // moment.periodEnd: the end of the 1st and 3rd quarters (the half and the game have their own screens).
        if (ev.t === "endPeriod" && this.ui !== null && ev.period < this.ui.rules.game.regulationPeriods && ev.period % this.ui.rules.game.periodsPerHalf !== 0) {
          g.periodEnd = ev.period;
          this.flights.start("lineScore", {}, performance.now());
        }
        if (ev.t === "endPeriod" && this.ui !== null && ev.period === this.ui.rules.game.periodsPerHalf && m.state?.phase !== "final" && (g.run?.stretch === undefined || this.stretchIsOver(g, m.request))) {
          this.autoAdvancing = false;
          this.endRun(g);
          this.render();
          // Before the wait, or Halftime has no stats until it closes. The worker stops at the half, so it counts nothing later.
          await this.wait((done) => ({ id: "halftime", done }));
          if (this.gameLeft(g)) return;
        }
      }
      if (pre.length > 0) g.eventLines.push(...pre);
      g.state = m.state;
    }
    g.drive = m.drive ?? null;
    g.request = m.request;
    g.committed = false;
    this.whyRun?.over();
    g.menu = m.request === null ? null : openMenu(m.request, this.home?.on);
    // A new call starts in Pre-snap state 1: the last play's frame and the full Last play card (U1).
    this.previewArmed = false;
    // What happened in this dead ball before the decision (request.events): the run-off, timeouts,
    // the two-minute warning. A human defense that can't stop the clock is asked after the run-off,
    // so it shows before the snap; one that can is asked before it, and the clock runs down after the call.
    if (m.request !== null && m.request.events.length > 0) {
      const ctx = this.textCtx(g);
      const lines = m.request.events.map((e) => requestEventLineRefs(e, ctx));
      g.eventLines = [...g.eventLines, ...lines.filter((l) => !g.eventLines.includes(l))];
      g.runoffShown = m.request.events.reduce((a, e) => a + (e.t === "runoff" ? e.seconds : 0), 0);
    }
    // moment.twoMinute: the warning event turns the clock signal and brings in the Under 2:00 tag.
    if (!m.resumed && [...m.events, ...(m.request?.events ?? [])].some((e) => e.t === "twoMinuteWarning")) this.flights.start("twoMin", {}, performance.now());
    g.requestAt = performance.now();
    this.highlight = 0;
    const pending = pendingPlay(m.request);
    if (g.run?.stretch !== undefined && this.stretchIsOver(g, m.request)) this.endRun(g);
    if (!this.autoTakes(g)) {
      this.autoAdvancing = false;
      this.endRun(g);
      if (pending !== null) await this.showPending(g, pending);
      if (this.gameLeft(g)) return;
    }
    this.idleField(g);
    this.autoAdvancing = false;
    // Defense on Auto comes before Auto-advance; he may have switched it during the plays above.
    if (this.autoCanStart(g)) {
      this.startRun(g);
      this.render();
      return;
    }
    // Q1: a dead ball with nothing to decide continues itself in the frame the calling screen would
    // have shown; the calling screen never renders (no timer, no flash). Only from the game screen.
    const auto = autoAnswer(m.request, this.settings.autoAdvance, { events: g.events, firstAfterResume: m.resumed, stepEvents: m.events });
    if (auto !== null && this.stack.length === 1 && this.top()?.id === "game") {
      this.autoPlay = true;
      this.autoAdvancing = true;
      g.menu = null;
      bumpLog((l) => (l.autoAdvanced = (l.autoAdvanced ?? 0) + 1));
      this.sendAnswer(g, auto);
      this.render();
      return;
    }
    // This screen waits for him.
    g.hurtShown = true;
    this.askAdvice(g);
    // A card or box score left open through the play gets its numbers now.
    this.askStats();
    // And a season line, once the season has this game.
    if (this.markCard !== null && g.state?.phase === "final") this.askCardSeason(this.cardTeam(this.markCard));
    if (m.request === null && g.state?.phase === "final") {
      bumpLog((l) => l.gamesFinished++);
      this.stack = [{ id: "game" }, { id: "end" }];
      noteGameFinished();
      this.askStats();
      // A franchise game's series is stored when it is final; quick play's is pushed (wpWire.ts).
      if (g.franchise !== undefined) this.askWp(g.franchise);
    }
    this.render();
    // moment.matchupIntro: once per game, as it starts (Quick play goes straight in); never on a resume.
    if (fresh && !m.resumed && !this.reducedMotion()) this.startIntro(g);
  }

  // ------------------------------------------------------------ defense on Auto (docs/specs/m2-auto-defense.md)

  /** The pending request is Auto's: the setting is on, the other team has the ball, and Auto hasn't failed on it. */
  private autoTakes(g: GameView): boolean {
    return g.request !== null && g.request.seq !== g.autoFailed && (g.run?.stretch !== undefined || (this.settings.defense === "auto" && autoOwns(g.request)));
  }

  // ------------------------------------------------------------ Sim ahead (docs/specs/m3-sim-through-and-speed.md)
  // A stretch is a run with every request in scope: startRun, sendAuto and onStep play it out as one.

  private driveRules(): DriveRules | null {
    const r = this.ui?.rules;
    return r === undefined ? null : { scoring: r.scoring, regulationPeriods: r.game.regulationPeriods, periodsPerHalf: r.game.periodsPerHalf };
  }

  private stretchIsOver(g: GameView, next: DecisionRequest | null): boolean {
    const rules = this.driveRules();
    return g.run?.stretch === undefined || rules === null || stretchOver(g.run.stretch, next, g.events, rules);
  }

  /** Why Pause's Sim ahead is off now, or null. */
  private simOff(): string | null {
    const g = this.game;
    return simAheadOff({ started: g != null && g.state !== null, final: g?.state?.phase === "final", halftime: this.stack.some((o) => o.id === "halftime") });
  }

  private simAheadModel(): ScreenModel {
    const rules = this.driveRules();
    const req = this.game?.request ?? null;
    return simAheadScreen({ ...this.settings, ends: stretchEnds(req, rules?.regulationPeriods ?? 4), halfOver: req !== null && stretchPeriod(req) > (rules?.periodsPerHalf ?? 2) });
  }

  /** A Sim ahead row: the sheets close and the coach takes the request on screen; a half-made call is dropped. */
  private simAhead(kind: StretchKind): void {
    const g = this.game;
    const rules = this.driveRules();
    if (g === null || g.request === null || rules === null || this.simOff() !== null) return;
    while (this.stack.length > 1) this.screenTrail.close(this.stack.pop() as Overlay);
    this.highlight = 0;
    this.status = "";
    g.simmed = null;
    g.driveSummary = null;
    g.run = { said: [], drive: null, waiting: null, sent: false, stretch: startStretch(kind, g.request, g.events, rules) };
    this.startRun(g);
    this.render();
  }

  /** Take over in a stretch: a request on hold is his, or Auto's own run's; with an answer out, the next one is. */
  private takeOver(g: GameView): void {
    const run = g.run;
    if (run?.stretch === undefined || run.stretch.taken) return;
    run.stretch.taken = true;
    if (run.waiting === null) return this.render();
    this.endRun(g);
    if (!this.autoTakes(g)) return this.handOver(g);
    this.startRun(g);
    this.render();
  }

  /** Auto may take the request now: it is on the calling screen, not answered yet (a sent answer clears the menu), with nothing over it. */
  private autoCanStart(g: GameView): boolean {
    return this.autoTakes(g) && g.menu !== null && !this.animating && !this.autoAdvancing && this.replay == null && this.stack.length === 1 && this.top()?.id === "game";
  }

  /** Starts a run at the pending request, or goes on with the one in progress. */
  private startRun(g: GameView): void {
    const req = g.request as DecisionRequest;
    const run: AutoRun = (g.run ??= { said: [], drive: null, waiting: null, sent: false });
    g.menu = null;
    this.autoAdvancing = true;
    this.dropMarkCard();
    // A half-made call's preview leaves the field.
    if (this.previewKey !== "" && g.state !== null) {
      this.previewKey = "";
      this.previewFrame = null;
      this.animator.restoreLast(this.sceneFor(g.state.possession, g.state.spot, null));
    }
    const wait = run.stretch !== undefined ? STRETCH_WAIT_MS : req.kind === "defenseCall" || (req.kind === "continue" && req.about.what === "theyLineUp") ? AUTO_WAIT_MS : 0;
    run.waiting = { timer: undefined, due: false };
    if (wait === 0) this.sendAuto(g);
    else run.waiting.timer = setTimeout(() => this.sendAuto(g), wait);
  }

  /** The wait is over: the worker answers the request, once the game shows (the tab, and a window it fits). */
  private sendAuto(g: GameView): void {
    const run = g.run;
    if (this.game !== g || run == null || run.waiting === null || g.request === null) return;
    if (document.hidden || this.layoutNow.tooSmall) {
      run.waiting.due = true;
      return;
    }
    run.waiting = null;
    run.sent = true;
    g.lastSame = false;
    const seq = g.request.seq;
    const stretch = run.stretch === undefined ? {} : { stretch: true };
    if (g.franchise !== undefined) this.frSend({ op: "autoAnswerUserGame", seq, ...stretch }, "gameAnswer");
    else this.client.send({ t: "autoAnswer", seq, ...stretch });
  }

  /** The game shows again: an answer whose time came while it didn't goes now (sendAuto checks again). */
  private wakeAuto(): void {
    if (this.game?.run?.waiting?.due === true) this.sendAuto(this.game);
  }

  /** Drops the run and its wait without a word. */
  private stopRun(g: GameView): void {
    clearTimeout(g.run?.waiting?.timer);
    g.run = null;
  }

  /** The run is over: one live message, its animated plays and then the drive it closed; a stretch's is its summary, which stays on the calling screen. */
  private endRun(g: GameView): void {
    const run = g.run;
    if (run == null) return;
    this.stopRun(g);
    if (run.stretch !== undefined) {
      this.stretchEndedAt = performance.now();
      if (run.stretch.undrawn !== null) this.cutToPlay(g, run.stretch.undrawn);
      const rules = this.driveRules();
      g.simmed = rules === null ? null : stretchSummary(run.stretch, g.events, run.drive, { home: g.matchup.home.nickname, away: g.matchup.away.nickname }, rules, g.human);
      // Who got hurt in it shows under the summary, so it is said with it.
      return this.say(g.simmed === null ? "" : [`${g.simmed.label}: ${g.simmed.text}`, this.saidHurt(g, g.hurt ?? [])].filter((t) => t !== "").join(" "));
    }
    this.say([...run.said, ...(run.drive === null ? [] : [`${this.driveLabel(g, run.drive)}: ${driveSummaryText(run.drive)}`])].join(" "));
  }

  /** Gives him the request Auto had (a take over, or a call Auto couldn't make), its ruled play first if it hasn't shown. */
  private handOver(g: GameView): void {
    this.endRun(g);
    // The last play's frame gives way to the next spot when the ball changed hands, as after any play.
    this.idleField(g);
    const req = g.request as DecisionRequest;
    g.menu = openMenu(req, this.home?.on);
    g.requestAt = performance.now();
    this.autoAdvancing = false;
    this.previewArmed = false;
    this.highlight = 0;
    const pending = pendingPlay(req);
    if (pending !== null && g.shownPending !== pendingKey(pending.play)) {
      this.queue = this.queue
        .then(async () => {
          if (this.gameLeft(g)) return;
          await this.showPending(g, pending);
          if (this.gameLeft(g)) return;
          g.requestAt = performance.now();
          if (this.autoCanStart(g)) this.startRun(g);
          else {
            g.hurtShown = true;
            this.askAdvice(g, true);
          }
          this.askStats();
          this.render();
        })
        .catch((e: unknown) => this.showSimError({ name: "Error", message: (e as Error).message, seed: g.matchup.seed, playCount: g.state?.playCount ?? null }));
      return;
    }
    g.hurtShown = true;
    this.askAdvice(g, true);
    this.askStats();
    this.render();
  }

  // ------------------------------------------------------------ Home (docs/specs/m3-calling-screen-playbook-and-routes.md, first slice)

  /** Asks the coordinator about the request that waits for the player, once; never while Auto has it. `again`: the player just took over. */
  private askAdvice(g: GameView, again = false): void {
    if (this.home?.on !== true || this.game !== g || g.menu === null || g.request === null || this.animating || this.autoTakes(g)) return;
    // A pointer resting where a row appears doesn't take the highlight off All calls.
    this.keyedSinceMove = true;
    const reasons = this.ui?.reasons;
    const words = reasons === undefined ? null : { labels: this.labels, presetPackage: (this.ui as UiData).presetPackage, reasons, rosters: { mine: g.matchup[g.human].pool.players, theirs: g.matchup[g.human === "home" ? "away" : "home"].pool.players } };
    this.home.ask({ game: g, request: g.request, words, send: (seq) => this.client.send({ t: "recommend", seq }), onLate: () => this.adviceChanged() }, again);
  }

  private onAdvice(seq: number, advice: Recommendation | null): void {
    // A row under the pointer or a held tile is in use, as after a key: a late reply then changes nothing.
    // The highlight is Home's only while nothing is open over it.
    const m = this.game?.menu;
    if (m != null && onHome(m) && this.top()?.id === "game" && (this.highlight !== 0 || this.heldKey != null)) this.home?.touch();
    if (this.home?.reply(seq, advice) !== true) return;
    this.advisedAt = performance.now();
    this.adviceChanged();
    this.announceAdvice();
  }

  /** FS-21: one polite live announcement when advice arrives on screen, clock line first when present. */
  private announceAdvice(): void {
    const g = this.game;
    const m = g?.menu;
    if (g === null || m == null || this.top()?.id !== "game" || this.home === undefined) return;
    const clock = this.home.clock(g, g.request);
    const parts: string[] = [];
    if (onHome(m)) {
      if (clock !== null) parts.push(clock.line);
      const picks = this.home.picks(g, g.request);
      if (picks.length > 0) {
        const heading = this.home.choice(g, g.request) ? choiceTitle(g.state?.down ?? 0) : "Coordinator's picks";
        const first = picks[0] as HomePick;
        const head = [first.key, first.title, first.sub, first.confidence].filter((x) => x !== "").join(", ");
        const prefix = `${first.title}: `;
        const reason = first.reason.startsWith(prefix) ? first.reason.slice(prefix.length) : first.reason;
        const close = this.home.close(g, g.request, first.key);
        parts.push(`${heading}. ${head}. ${close}${reason}`);
      }
    } else {
      const here = this.advisedScreen(m);
      if (here === "try") {
        const best = this.home.tries(g, g.request).best;
        if (best !== null) parts.push(best.reason);
      } else if (here === "clock" && clock !== null) parts.push(clock.line);
    }
    if (parts.length > 0) this.say(parts.join(" "));
  }

  /** The try's two rows and Continue : today's screens, where the advice comes while they show (FS3). */
  private advisedScreen(m: MenuState): "try" | "clock" | null {
    return current(m) === "offense.try" ? "try" : m.request.kind === "continue" ? "clock" : null;
  }

  /** The advice changed: drawn when it is on the screen that shows. The highlight stays on its row (menu.ts homeRows). */
  private adviceChanged(): void {
    const m = this.game?.menu;
    if (m == null || !(onHome(m) || this.advisedScreen(m) !== null)) return;
    this.keyedSinceMove = true;
    this.render();
  }

  /** The keys Home reads before the menu does. True when the key is done with. */
  private homeKeyDown(e: KeyboardEvent): boolean {
    const m = this.game?.menu;
    if (this.home?.on !== true || m == null) return false;
    // A held Esc opens the pause menu and stops there: its repeats close nothing over the calling screen either.
    if (e.repeat && (e.key === "Escape" || e.key === "Backspace")) {
      e.preventDefault();
      return true;
    }
    if (this.top()?.id !== "game") return false;
    if (this.homeDesk()) {
      this.clearHomeStatus();
      this.renderStatus();
    }
    const onAsk = (e.key === "Enter" || e.key === " ") && document.activeElement?.classList?.contains("home-ask") === true;
    if ((onHome(m) || this.whyPicks().length > 0) && (onAsk || e.key === "w" || e.key === "W")) {
      e.preventDefault();
      if (!e.repeat) this.openWhy();
      return true;
    }
    const to = homeKey(e.key, e.repeat, onHome(m), this.currentRows(), this.highlight);
    if (to === null) return false;
    e.preventDefault();
    if (to === "swallow") return true;
    this.home.touch();
    this.status = "";
    this.highlight = to;
    this.previewArmed = true;
    this.revealPending = true;
    this.render();
    return true;
  }

  /** The screen's advice on a phone: Home's, or the try's and Continue's when some can come; null on any other screen. */
  private phoneAdvice(g: GameView): "home" | "try" | "clock" | null {
    if (g.menu === null || g.request === null) return null;
    if (onHome(g.menu)) return "home";
    return this.home?.asks(g, g.request) === true ? this.advisedScreen(g.menu) : null;
  }

  /** A phone's reason line at rest: the best pick's, or by keyboard the highlighted one's. "" with no picks. */
  private restText(g: GameView): string {
    const here = this.phoneAdvice(g);
    if (here === "try") return this.home?.tries(g, g.request).best?.reason ?? "";
    if (here !== "home" || (this.home?.picks(g, g.request).length ?? 0) === 0) return "";
    const key = this.inputMode === "touch" && (this.heldKey ?? "") === "" ? "" : (this.currentRows()[this.highlight]?.key ?? "");
    const line = this.home?.line(g, g.request, key) ?? "";
    const whole = `${this.home?.close(g, g.request, key) ?? ""}${line}`;
    // The line keeps the longest reason's height, so a lead that doesn't fit with it is left out.
    return whole.length <= LONGEST_REASON.length ? whole : line;
  }

  private homeText(g: GameView): string {
    const r = this.currentRows()[this.highlight];
    return this.offReason() || (this.home?.line(g, g.request, r?.key ?? "") ?? "");
  }

  /** "W Why" by the reason line. A mouse press leaves the focus on the highlighted row, so Enter still calls it once the sheet is closed. */
  private askButton(): HTMLElement {
    const b = h("button", { class: "home-ask", type: "button", "aria-haspopup": "dialog", "aria-keyshortcuts": "W" }, h("kbd", {}, "W"), h("span", { class: "chip-label" }, "Why"));
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", () => this.openWhy());
    return b;
  }

  /** What the Why sheet can be about now: Home's picks, or the try's two options. */
  private whyPicks(g = this.game): readonly HomePick[] {
    if (g?.menu == null || this.top()?.id !== "game") return [];
    if (onHome(g.menu)) return this.home?.picks(g, g.request) ?? [];
    return this.advisedScreen(g.menu) === "try" ? (this.home?.tries(g, g.request).picks ?? []) : [];
  }

  /** The Why sheet while the screen still shows the picks it is about. A new snap, fresh picks, a play or another screen ends it. */
  private whyOpen(): App["why"] {
    if (this.why == null) return null;
    const g = this.game;
    if (!this.animating && !this.autoAdvancing && this.replay == null && this.whyPicks(g) === this.why.picks) return this.why;
    this.why = null;
    this.clicks?.cancel();
    this.cardTrail.close("why");
    return null;
  }

  /** W: the reasons behind the highlighted pick, or the best one. Nothing with no picks. */
  private openWhy(): void {
    const g = this.game;
    const picks = this.whyPicks(g);
    if (g === null || picks.length === 0 || this.animating || this.markCard !== null || this.whyOpen() !== null) return;
    // A press held as the sheet opens or closes is let go over something else than it was meant for.
    this.clicks?.cancel();
    this.cardTrail.open("why", document.activeElement);
    const key = this.currentRows()[this.highlight]?.key;
    const best = this.home?.tries(g, g.request).best;
    const at = picks.findIndex((p) => p.key === key);
    const el = this.showWhy(g, picks, at >= 0 ? at : Math.max(0, picks.findIndex((p) => p === best)));
    bumpLog((l) => (l.whyOpens = (l.whyOpens ?? 0) + 1));
    if (!this.reducedMotion()) restartAnimation(el, "sheet-in");
    el.focus({ preventScroll: true });
  }

  private buildWhy(g: GameView, picks: readonly HomePick[], at: number, foot: boolean): HTMLElement {
    return whySheet({
      picks,
      at,
      coach: this.home?.coach(g, g.request) ?? null,
      onTab: (i) => this.turnWhy(i),
      onClose: (e) => {
        this.whyRun?.closed(e);
        this.closeWhy();
      },
      foot,
    });
  }

  /** The open Why sheet, rebuilt when the layout crosses between phone and desktop so Close moves between header and foot. */
  private syncWhy(): App["why"] {
    let why = this.whyOpen();
    if (why !== null && why.foot !== this.phone() && this.game !== null) {
      const hadFocus = document.activeElement === why.el || why.el.contains(document.activeElement);
      const foot = this.phone();
      const el = this.buildWhy(this.game, why.picks, why.at, foot);
      this.why = why = { picks: why.picks, at: why.at, foot, el };
      this.root.markCard.replaceChildren(el);
      if (hadFocus) el.focus({ preventScroll: true });
    }
    return why;
  }

  private showWhy(g: GameView, picks: readonly HomePick[], at: number): HTMLElement {
    const foot = this.phone();
    const el = this.buildWhy(g, picks, at, foot);
    this.why = { picks, at, foot, el };
    this.render();
    this.root.markCard.scrollTop = 0;
    return el;
  }

  /** Another pick's reasons. Home's highlight stays where it is. */
  private turnWhy(at: number): void {
    const [g, why] = [this.game, this.whyOpen()];
    if (g === null || why === null || why.picks[at] === undefined) return;
    this.showWhy(g, why.picks, at).querySelector<HTMLElement>(".tab.sel")?.focus({ preventScroll: true });
  }

  /** Home as it was: its highlight, its scroll, and the focus on what had it. */
  private closeWhy(): void {
    if (this.whyOpen() === null) return;
    this.why = null;
    this.clicks?.cancel();
    this.whyClosedAt = performance.now();
    // The row that is now under a resting pointer doesn't take the highlight.
    this.keyedSinceMove = true;
    // The build gives the highlighted row the focus; what else had it takes it back, the Why control as built now.
    this.render();
    const back = this.cardTrail.close("why");
    if (!(back instanceof HTMLElement)) return;
    if (back.classList.contains("home-ask")) this.root.panel.querySelector<HTMLElement>(".home-ask")?.focus({ preventScroll: true });
    else if (back.isConnected && this.root.panel.contains(back)) back.focus({ preventScroll: true });
  }

  /** Just closed: a press this soon was meant for the sheet. */
  private whyJustClosed(): boolean {
    return performance.now() - this.whyClosedAt < (this.motion?.touch.rowGuardMs ?? 0);
  }

  /** The rest of a double click on Close, and a press right after closing: nothing under the pointer is pressed or takes the focus, and so the highlight. */
  private afterWhy(e: MouseEvent): void {
    if (this.whyRun.goesOn(e)) e.stopPropagation();
    else if (e.type !== "mousedown" || !this.whyJustClosed()) return;
    e.preventDefault();
    this.clicks.cancel();
  }

  /** With Home on, the rest of a double click, on whatever screen it began: a row that came under the pointer meanwhile, such as Punt or Timeout, isn't pressed. */
  private restOfPick(e: MouseEvent): void {
    if (this.home?.on !== true) return;
    this.laterClicks.shows(this.readyScreen());
    if (this.laterClicks.stray(e.detail)) this.clicks.cancel();
  }

  /**
   * With Home on, a finger's press, before anything on the page hears it: the second tap of a double tap on
   * what the first one brought up goes no further, and nor does its release or its click.
   */
  private tapDown(e: PointerEvent): boolean {
    if (this.home?.on !== true) return false;
    if (e.pointerType !== "touch") this.taps.over();
    else if (e.isPrimary && this.taps.down(e, this.tapScreen())) this.stopTap(e);
    return this.taps.stray;
  }

  private tapUp(e: PointerEvent): boolean {
    if (this.home?.on !== true || e.pointerType !== "touch" || !e.isPrimary) return false;
    if (this.taps.up(e)) this.clicks.cancel();
    if (this.taps.stray) this.stopTap(e);
    return this.taps.stray;
  }

  private tapClick(e: MouseEvent): void {
    if (this.home?.on === true && this.taps.stray && e.detail > 0) this.stopTap(e);
  }

  private stopTap(e: Event): void {
    this.clicks.cancel();
    e.preventDefault();
    e.stopPropagation();
  }

  /** All that says what a finger is on: the screen, the Why sheet over it, and Home's picks. */
  private tapScreen(): unknown[] {
    const g = this.game;
    const picks = g?.menu != null && onHome(g.menu) ? (this.home?.picks(g, g.request) ?? []) : [];
    return [this.readyScreen(), this.whyOpen() !== null, picks[0] ?? null];
  }

  /** With Home on, a press by touch that was not meant for its tile: a pick that has only just come, or a finger that stops a scroll. */
  private tooSoon(tile: HTMLElement | null): boolean {
    if (this.home?.on !== true) return false;
    const now = performance.now();
    const pick = tile !== null && isPickOption((this.currentRows()[Number(tile.dataset["i"] ?? "0")] as Row | undefined)?.option);
    return now - this.scrolledAt < SCROLL_STOP_MS || (pick && now - this.advisedAt < (this.motion?.touch.rowGuardMs ?? 0));
  }

  /** The screen whose rows can be picked now, null while a play is drawn. */
  private readyScreen(): unknown {
    return this.animating ? null : this.clickScreen();
  }

  /** Every key while the Why sheet is open: W and Esc close it, 1 to 3, Left and Right turn it, Tab goes round its buttons, and none reaches the rows under it. */
  private whyKey(e: KeyboardEvent): boolean {
    const why = this.whyOpen();
    if (why === null) return false;
    // Its scroll, its own buttons, and the keys that are the browser's (F5, F11).
    if (e.key.length > 1 && !["Escape", "Enter", "Backspace", "Tab", "ArrowLeft", "ArrowRight"].includes(e.key)) return true;
    const on = document.activeElement;
    if ((e.key === "Enter" || e.key === " ") && on !== why.el && why.el.contains(on)) return true;
    e.preventDefault();
    if (e.key === "Tab") {
      const buttons = [...why.el.querySelectorAll<HTMLElement>("button")];
      const i = buttons.findIndex((b) => b === on);
      buttons[e.shiftKey ? (i <= 0 ? buttons.length : i) - 1 : (i + 1) % buttons.length]?.focus();
      return true;
    }
    if (e.repeat && !e.key.startsWith("Arrow")) return true;
    const n = why.picks.length;
    if (["w", "W", "Escape"].includes(e.key)) this.closeWhy();
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      if (n > 1) this.turnWhy((why.at + (e.key === "ArrowRight" ? 1 : n - 1)) % n);
    } else if (/^[1-3]$/.test(e.key) && Number(e.key) - 1 !== why.at) this.turnWhy(Number(e.key) - 1);
    return true;
  }

  /** Whether Home shows in its desktop form (homePanel); phones keep their tiles. */
  private homeDesk(g = this.game): g is GameView {
    return g?.menu != null && onHome(g.menu) && !this.phone() && this.top()?.id === "game";
  }

  /** The reason line's words: an off row's own reason, else the highlighted pick's or the first one's. */
  private homeWords(g: GameView): HomeWords {
    const row = this.currentRows()[this.highlight] as Row | undefined;
    const picks = this.home?.picks(g, g.request) ?? [];
    const off = this.offReason() !== "" && row !== undefined ? row : null;
    const key = row?.key ?? "";
    return {
      line: this.homeText(g),
      call: off !== null ? fixedRow(off).label : ((picks.find((p) => p.key === key) ?? picks[0])?.title ?? ""),
      close: off !== null ? "" : (this.home?.close(g, g.request, key) ?? ""),
      none: picks.length > 0 ? "" : (this.home?.line(g, g.request, "") ?? ""),
    };
  }

  /**
   * Desktop Home's status: a message covers the reason line until the next key or the highlight moves,
   * even one whose cause goes on ("Working..."). The storage warning has a strip of its own under the
   * rows, but only from the next Home on: one that comes while Home shows is a message there, so no row moves.
   */
  private homeStatus(): { readonly message: string; readonly standing: string; readonly warning: string } {
    const strip = this.homeStrip?.on === true;
    const [standing, press] = [true, false].map((goesOn) => this.statusParts().filter((p) => (p.kind === "press") !== goesOn && !(strip && p.kind === "warning")).map((p) => p.text).join(" ")) as [string, string];
    if (standing === "") this.homeHeard = "";
    return { message: [standing === this.homeHeard ? "" : standing, press].filter((t) => t !== "").join(" "), standing, warning: strip ? (this.storageWarning ?? "") : "" };
  }

  /** The player went on: Home's message gives the reason line back. */
  private clearHomeStatus(): void {
    this.homeHeard = this.homeStatus().standing;
    this.status = "";
  }

  /** Home on a desktop window: the picks as cards when every one has a diagram and there is room, else as text rows, over the fixed rows. */
  private homePanel(g: GameView, m: MenuState): HTMLElement[] {
    const picks = this.home?.picks(g, g.request) ?? [];
    const list = this.currentRows() as readonly Row[];
    const words = list.map((r): MenuRow => (r.on ? r : { ...r, reason: r.reasonText ?? reasonText(r.reason) }));
    const buttons = new Map(words.map((r, i) => [r.option ?? r.key, this.rowButton(fixedRow(r), i, () => (this.animating ? undefined : this.pick(r.key)))]));
    // A choice to go or to kick is text rows: a card beside a punt with no art would look like the advised one (FS4).
    const choice = this.home?.choice(g, g.request) === true;
    const art = this.compact() || choice ? null : this.homeArt(picks);
    if (this.homeStrip?.screen !== m) this.homeStrip = { screen: m, on: this.storageWarning != null };
    return homeParts({
      title: choice ? choiceTitle(g.state?.down ?? 0) : menuTitle(m),
      coach: this.home?.coach(g, g.request) ?? null,
      clock: this.home?.clock(g, g.request) ?? null,
      picks: picks.map((p, i) => fillPick(buttons.get(pickOption(p.key)) as HTMLElement, p, art?.[i] ?? null)),
      cards: art !== null,
      choice,
      words: this.homeWords(g),
      lines: [...picks.map((p) => ({ line: p.reason, call: p.title, close: this.home?.close(g, g.request, p.key) ?? "" })), ...words.filter((r) => !r.on).map((r) => ({ line: `${r.label}: ${r.reason ?? ""}.`, call: fixedRow(r).label, close: "" }))],
      ask: picks.length === 0 ? null : this.askButton(),
      strip: this.homeStrip.on,
      fixed: list.filter((r) => !isPickOption(r.option)).map((r) => buttons.get(r.option ?? r.key) as HTMLElement),
    });
  }

  /** The picks' diagrams at one scale; null when one of them has none (a kick). */
  private homeArt(picks: readonly HomePick[]): string[] | null {
    const t = this.templates;
    const drawn = picks.map((p) => {
      const c = this.pickCounts(p);
      return c === null || t === null ? null : { side: c.side, art: cardArt(c.side === "offense" ? "play" : "coverage", c.unit, c.call, c.counts, t) };
    });
    const known = drawn.filter((d) => d !== null);
    const first = known[0];
    if (first === undefined || known.length < drawn.length) return drawn.length === 0 ? [] : null;
    const win = artWindow(known.map((d) => d.art), first.side);
    return known.map((d) => windowedArt(cardSvg(d.art, d.side), win));
  }

  /**
   * Home's fit. The fixed rows sit at the panel's foot and the advice over them takes the rest, so
   * nothing here but the pick area may depend on the picks. The spacing, and cards or text rows, are
   * decided from the window and the text size (homeForm), so one size always gives one form. Text rows
   * that still run past scroll in the advice's own box.
   */
  private fitHome(menu: HTMLElement, foot: HTMLElement, m: MenuState): boolean {
    const [head, fixed, advice, area, why] = [".home-head", ".home-fixed", ".home-advice", ".home-picks", ".home-why"].map((x) => menu.querySelector<HTMLElement>(x));
    if (head == null || fixed == null || advice == null || area == null || why == null) return false;
    const panel = this.root.panel;
    const text = this.settings.textSize / 100;
    const cut = (el: HTMLElement): boolean => el.scrollWidth > el.clientWidth + 1;
    const wraps = (el: HTMLElement): boolean => el.offsetHeight > 1.5 * parseFloat(getComputedStyle(el).lineHeight);
    if (this.wide !== true) {
      // Measured with the card empty: a page that overflows squeezes the header over it.
      menu.style.height = "0";
      const room = this.rectOf(panel).bottom - this.rectOf(foot).height - BOARD.rowGap - this.rectOf(menu).top - panel.scrollTop;
      menu.style.height = `${Math.floor(Math.max(room, HOME_FIT.least * text))}px`;
    }
    // The coordinator's line stays beside the heading, so its arrival adds no line: it drops the rating, then isn't drawn. A screen reader gets all of it.
    const who = head.querySelector<HTMLElement>(".home-coach");
    for (const c of ["short", "bare"]) if (who !== null && this.rectOf(who).top >= this.rectOf(head.firstElementChild as HTMLElement).bottom) head.classList.add(c);
    if ([...fixed.querySelectorAll<HTMLElement>(".label")].some(cut)) fixed.classList.add("one");
    // Where Timeout's cell is too narrow for both, "3 left" gives way to the coordinator's note: the scoreboard has the count.
    // All calls keeps "Clock", which nothing else says.
    for (const room of fixed.querySelectorAll<HTMLElement>(".pick-room")) if (wraps(room)) room.parentElement?.classList.add("short");
    const form = homeForm({
      height: menu.clientHeight - this.rectOf(head).height - (this.homeStrip?.on === true ? this.rectOf(menu.querySelector<HTMLElement>(".home-strip") as HTMLElement).height : 0),
      lines: fixed.classList.contains("one") ? 4 : 2,
      text: text * (this.wide === true ? displayK(this.pageNow().height) : 1),
      leastArt: this.wide === true ? STAGE.cardArtMin : CARD_ART_MIN,
      stage: this.wide === true ? "wide" : "desk",
    });
    if (form.tight) menu.classList.add("tight");
    if (form.stacked) {
      menu.classList.add("stacked");
      // The art lines up with the card's right edge.
      for (const svg of area.querySelectorAll(".play-card-art svg")) svg.setAttribute("preserveAspectRatio", "xMaxYMid meet");
    }
    if (area.classList.contains("cards-row")) {
      const cards = [...area.querySelectorAll<HTMLElement>(".play-card")];
      // Three titles of one size, on one line when they can be.
      if ([...area.querySelectorAll<HTMLElement>(".play-card-label")].some(wraps)) area.classList.add("small");
      // Longer words than the form reserves for, and the clock's line, take their room from the art, not the form from the player.
      if (form.cards && !this.clockRows(menu) && !cards.some((c) => c.scrollHeight > c.clientHeight + 1 || cut(c)) && advice.scrollHeight <= advice.clientHeight + 1) return false;
      this.textRowsFor = m;
      this.render();
      return true;
    }
    const over = (): boolean => advice.scrollHeight > advice.clientHeight + 1;
    const titles = [...area.querySelectorAll<HTMLElement>(".label")];
    // Confidence stands at the right end, or beside the formation where that would break a title.
    const under = titles.some(wraps);
    if (over()) area.classList.add("line");
    if (titles.some(cut)) area.classList.remove("line");
    if (under && !area.classList.contains("line")) area.classList.add("under");
    // Under a clock's line on a short desk the last row comes whole before the reason, which leaves its call's name: the Why sheet has the rest.
    if (this.wide !== true && text === 1 && menu.querySelector(".home-clock") !== null && titles.length > 0 && over()) advice.classList.add("brief");
    // The reason stays in sight under rows that scroll, where a row and the reason both fit, with the clock's line over them.
    const row = area.querySelector<HTMLElement>(".row");
    const clock = menu.querySelector<HTMLElement>(".home-clock");
    if (row !== null && over() && (clock === null ? 0 : this.rectOf(clock).height) + this.rectOf(row).height + this.rectOf(why).height <= advice.clientHeight) advice.classList.add("pin");
    return false;
  }

  /**
   * Whether this snap's picks are text rows because the clock's line leaves them art too small to read (ruling, 2026-12-27).
   * Settled the first time the line is drawn, for the whole snap: only a new window or text size asks again.
   */
  private clockRows(menu: HTMLElement): boolean {
    const request = this.game?.request;
    if (request == null || menu.querySelector(".home-clock") === null) return false;
    if (this.clockForm?.request !== request) this.clockForm = { request, rows: this.artHeight(menu) < HOME_FIT.clockArt };
    return this.clockForm.rows;
  }

  /** A new window or text size may have room for the cards that Home drew as text rows. The older call cards keep their rows until the next screen. */
  private retryHomeCards(): void {
    this.clockForm = null;
    if (this.textRowsFor != null && onHome(this.textRowsFor)) this.textRowsFor = null;
  }

  /** Just before a rebuild: where Home is scrolled. A build that Home's fit threw away was never on screen, so it says nothing. */
  private noteHomeScroll(): void {
    const shown = this.homeShown;
    if (shown?.menu.isConnected === true) shown.scroll = [shown.menu.scrollTop, shown.menu.querySelector<HTMLElement>(".home-advice")?.scrollTop ?? 0];
  }

  /**
   * Home's scroll after a build. The same Home in the same window stays where the player scrolled it, so
   * picks that arrive slide nothing under the pointer. Otherwise, and when a key moved the highlight,
   * its row comes into view, a pick with its reason when both fit: first in the advice's box, then in the card.
   */
  private revealPick(): void {
    const menu = this.homeDesk() ? this.root.panel.querySelector<HTMLElement>(".ov-menu.home") : null;
    const was = this.homeShown;
    this.homeShown = null;
    const box = menu?.querySelector<HTMLElement>(".home-advice") ?? null;
    if (menu === null || box === null) return;
    const [screen, size] = [this.clickScreen(), this.sizeKey()];
    const same = was != null && was.screen === screen && was.size === size;
    if (same) [menu.scrollTop, box.scrollTop] = was.scroll;
    if (!same || was.highlight !== this.highlight) this.showPick(menu);
    this.homeShown = { screen, size, menu, highlight: this.highlight, scroll: [menu.scrollTop, box.scrollTop] };
  }

  private showPick(menu: HTMLElement): void {
    const row = menu.querySelector<HTMLElement>(`button[data-i="${this.highlight}"]`);
    const why = menu.querySelector<HTMLElement>(".home-why");
    if (row === null || why === null) return;
    const advice = row.closest<HTMLElement>(".home-advice");
    for (const box of advice === null ? [menu] : [advice, menu]) {
      if (box.scrollHeight <= box.clientHeight + 1) continue;
      // How far the row, or the row with its reason, is under the box's foot; it never pushes the row's top out.
      const under = (): number => {
        const [port, r, w] = [this.rectOf(box), this.rectOf(row), this.rectOf(why)];
        const room = port.height - (box === advice && advice.classList.contains("pin") ? w.height : 0);
        const bottom = advice !== null && w.bottom - r.top <= room ? w.bottom : r.bottom;
        return Math.min(bottom - (port.top + room), r.top - port.top);
      };
      if (this.rectOf(row).top >= this.rectOf(box).top && under() <= 0) continue;
      box.scrollTop = 0;
      const down = under();
      if (down > 0) box.scrollTop = Math.ceil(down);
    }
  }

  private homePick(g: GameView, option: string | undefined): HomePick | undefined {
    const picks = this.why?.picks ?? (g.menu !== null && onHome(g.menu) ? (this.home?.picks(g, g.request) ?? []) : []);
    return option === undefined ? undefined : picks.find((p) => option === pickOption(p.key));
  }

  /** A pick's own lineup and call, for the board; null for a kick. */
  private pickCounts({ call }: HomePick): ReturnType<App["countsFor"]> {
    const ui = this.ui as UiData;
    if (call.side === "defense") {
      const unit = ui.presetPackage[call.call] ?? "base";
      return { counts: ui.personnel.packages[unit] ?? {}, side: "defense", unit, call: call.call };
    }
    return call.formation === undefined ? null : { counts: ui.personnel.offense[call.formation] ?? {}, side: "offense", unit: call.formation, call: call.twoPointPlay ?? call.call };
  }

  /** Changes who calls the defense, and keeps it. A run on the field is `switchDefense`'s. */
  private flipDefense(): void {
    this.settings.defense = this.settings.defense === "auto" ? "played" : "auto";
    this.settingsStored = saveSettings(this.settings);
  }

  /** A, and the play bar's Take over: a request on hold goes back to him; one on screen that is Auto's now starts a run. */
  private switchDefense(pressedAt = performance.now()): void {
    if (this.game?.run?.stretch !== undefined) return this.takeOver(this.game);
    // The second of two quick presses was meant for the stretch that just ended: Defense stays. Each one ignored starts the guard again.
    if (pressedAt - this.stretchEndedAt < (this.motion?.touch.rowGuardMs ?? 0)) {
      this.stretchEndedAt = pressedAt;
      return;
    }
    this.flipDefense();
    const auto = this.settings.defense === "auto";
    this.status = auto ? "Defense: Auto." : DEFENSE_PLAYED;
    const g = this.game;
    if (g === null) return;
    if (!auto && g.run?.waiting != null) return this.handOver(g);
    if (this.autoCanStart(g)) this.startRun(g);
    else this.askAdvice(g);
    this.render();
  }

  /** The plays a run animates: a banner's, any that changes the score, and the project's first star play. */
  private bigPlay(g: GameView, ev: PlayEvent): boolean {
    const m = this.momentOf(g, ev).moment;
    return m.banner !== null || m.standout?.first === true || ev.after.score.home !== ev.before.score.home || ev.after.score.away !== ev.before.score.away;
  }

  /**
   * A run's other plays: the field cuts to the whistle frame, which is also the play Replay replays; with
   * no drawing, to the ball's new spot. A stretch goes straight to the spot: a frame costs the whole play's
   * drawing, most of the page's time a play (docs/PERF.md, Sim ahead), so only its last play gets one (endRun).
   */
  private cutToPlay(g: GameView, ev: PlayEvent, spotOnly = false): void {
    this.previewKey = "";
    this.previewFrame = null;
    g.framePossession = ev.before.possession;
    if (!spotOnly && this.rebuildRecord(g, ev, g.events, g.replayHint, true)) return;
    this.animator.clearRecord();
    this.animator.idle(this.sceneFor(ev.after.possession, ev.after.spot, null), false, false);
    g.framePossession = ev.after.possession;
  }

  /** "Otters drive": the drive summary's label. */
  private driveLabel(g: GameView, d: Drive): string {
    return `${g.matchup[d.team].nickname} drive`;
  }

  /** A run's two lines, beside the field or in the phone's "This play" block: who has the defense, and the last play's short result. */
  private runLines(g: GameView): string[] {
    const short = g.lastPlay === null ? null : this.shortOf(g, g.lastPlay);
    return [g.run?.stretch?.line ?? `Defense: ${DEFENSE_TEXT[this.settings.defense]}`, ...(short === null ? [] : [short])];
  }

  /** The keys that work in a run. Once taken over, only Speed is left: he has the next request already. */
  private runKeys(): HTMLElement[] {
    const stretch = this.game?.run?.stretch;
    return [...(this.canTakeOver() ? [keyHint("A", "Take over")] : []), keyHint("S", "Speed", this.settings.speed), ...(stretch === undefined ? [] : [keyHint("Space", "Skip")])];
  }

  /** Take over still has something to do in the run on the field. */
  private canTakeOver(): boolean {
    const stretch = this.game?.run?.stretch;
    return stretch === undefined ? this.settings.defense === "auto" : !stretch.taken;
  }

  /** What the run's lines are, for a screen reader. */
  private runName(): string {
    return this.game?.run?.stretch === undefined ? "Their drive" : "Sim ahead";
  }

  /** The summary over the last play: the last stretch's, else the drive Auto played. */
  private summaryOf(g: GameView): StretchSummary | null {
    const d = g.driveSummary ?? null;
    return g.simmed ?? (d === null ? null : { label: this.driveLabel(g, d), text: driveSummaryText(d) });
  }

  /**
   * moment.matchupIntro (DESIGN.md Moments): the face-off band over the stage, the halves shrinking
   * into the bug's name plates while the bug fades in, then the coin toss rows enter. Any key or
   * click skips it at once.
   */
  private startIntro(g: GameView): void {
    this.intro?.skip();
    const bar = this.root.topBar;
    const intro = matchupIntro(
      this.faceoffTeams(g.matchup),
      g.human,
      () => {
        const p = bar.querySelectorAll<HTMLElement>(".bug .plate");
        return { away: p[0]?.getBoundingClientRect() ?? null, home: p[1]?.getBoundingClientRect() ?? null };
      },
      () => {
        this.intro = null;
        bar.classList.remove("intro-wait", "intro-frozen");
        // 2300 ms on: the coin toss rows enter as in Rows, Menu change.
        if (g.menu !== null && !this.reducedMotion()) this.menuEnter = { menu: g.menu, back: false, at: performance.now() };
        this.render();
      },
      () => this.pageK(),
    );
    this.intro = intro;
    restartAnimation(bar, "intro-wait");
    // A game started in a hidden tab (the step arrived while away) waits for the tab to show.
    if (document.hidden) this.onVisibility(true);
    intro.el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      intro.skip();
      this.tapGuard?.spend();
    });
    document.body.append(intro.el);
    if (this.wide === true) intro.el.classList.add("on-toss");
    this.placeIntro(intro.el);
    if (this.wide === true) {
      // Measured where the halves come to rest: their wipe starts them off the window, where any name seems to fit.
      intro.el.classList.add("measuring");
      this.fitDesktopFaceoffs(intro.el);
      intro.el.classList.remove("measuring");
    }
    requestAnimationFrame(() => intro.land());
  }

  /**
   * On a phone (Every screen, Matchup intro): under the bug's band, the band 200 px across the full
   * width, its words fitted as every phone face-off's are. Again on a layout change while it runs (a turn).
   */
  private placeIntro(el: HTMLElement): void {
    const chrome = this.phoneChrome();
    const band = el.querySelector<HTMLElement>(".intro-band");
    if (chrome === null) {
      el.style.removeProperty("--intro-top");
      band?.style.removeProperty("--fo-h");
      return;
    }
    el.style.setProperty("--intro-top", `${chrome.bandBottom}px`);
    if (band !== null) fitFaceoffBand(band, PHONE_FACEOFF.intro, Math.min(this.settings.textSize / 100, PHONE.labelTextCap));
  }

  /** Both teams as the face-off shows them: the matchup's resolved slots (fill, outline) and their words. */
  private faceoffTeams(m: Matchup): Record<Side, FaceoffTeam> {
    const inks = this.inks(m);
    // On a phone each half carries its team code, for when a nickname doesn't fit (R18, fitFaceoffBand).
    const code = (side: Side): { code?: string } => {
      const c = this.phone() ? m[side].code : undefined;
      return c === undefined ? {} : { code: c };
    };
    const t = (side: Side): FaceoffTeam => ({ fill: inks[side].fill, ring: inks[side].ring, place: placeOf(m[side].nickname, m[side].place), nickname: m[side].nickname, ...code(side) });
    return { away: t("away"), home: t("home") };
  }

  /**
   * menu.scoreHero (DESIGN.md Halftime and end of game): the face-off band with each score beside
   * its nickname, then the line score. The halves slide in 40 px from their outer edges over
   * dur.screen and the scores count up from 0 over 600 ms; reduced motion: static.
   */
  private scoreHero(g: GameView, id: string): HTMLElement[] {
    const s = g.state;
    if (s === null) return [];
    const reg = this.ui?.rules.game.regulationPeriods ?? 4;
    const periods = Math.max(reg, s.period);
    const box = lineScore(g.events, periods);
    const teams = this.faceoffTeams(g.matchup);
    const band = faceoffBand(teams, { you: g.human, scores: s.score });
    const vs = id === "end" && this.phone() ? band.querySelector<HTMLElement>(".fo-vs") : null;
    if (vs !== null) {
      vs.textContent = periods > reg ? "FINAL OT" : "FINAL";
      vs.classList.add("final");
    }
    const now = performance.now();
    if (this.heroAt?.id !== id) this.heroAt = { id, at: now };
    const elapsed = now - this.heroAt.at;
    if (!this.reducedMotion()) {
      if (elapsed < DUR.screen) resume(band, "hero-in", elapsed);
      if (elapsed < COUNT_UP_MS) {
        for (const el of band.querySelectorAll<HTMLElement>(".fo-score")) el.textContent = String(Math.round(Number(el.dataset["to"] ?? 0) * ease(EASE.out, elapsed / COUNT_UP_MS)));
        requestAnimationFrame(() => this.countUp());
      }
    }
    // On a phone the line score carries each team's code for when the nickname doesn't fit (fitPhoneTables).
    const code = (side: Side): { code?: string } => {
      const c = this.phone() ? g.matchup[side].code : undefined;
      return c === undefined ? {} : { code: c };
    };
    const row = (side: Side) => ({ fill: teams[side].fill, ring: teams[side].ring, nickname: teams[side].nickname, ...code(side), byPeriod: box[side], total: s.score[side] });
    return [band, lineScoreTable({ heads: Array.from({ length: periods }, (_, i) => periodText(i + 1, reg)), rows: { away: row("away"), home: row("home") } })];
  }

  /** One frame of the score hero's count-up, on the panel as built (ends at 600 ms, the final value). */
  private countUp(): void {
    const at = this.heroAt;
    if (at === null || this.top()?.id !== at.id) return;
    const f = (performance.now() - at.at) / COUNT_UP_MS;
    const els = this.root.panel.querySelectorAll<HTMLElement>(".faceoff .fo-score");
    for (const el of els) el.textContent = String(Math.round(Number(el.dataset["to"] ?? 0) * ease(EASE.out, Math.min(1, f))));
    if (f < 1 && els.length > 0) requestAnimationFrame(() => this.countUp());
  }

  /** Pushes an overlay and resolves when its Continue is picked, or the game is left with it open (then gameLeft is true). */
  private wait(make: (done: () => void) => Overlay): Promise<void> {
    return new Promise((resolve) => {
      const o = make(() => {
        this.dropWait = null;
        this.stack = this.stack.filter((x) => x !== o);
        this.render();
        resolve();
      });
      this.dropWait = () => {
        this.dropWait = null;
        resolve();
      };
      this.stack.push(o);
      this.askStats();
      this.highlight = 0;
      this.render();
    });
  }

  /** The last play's words, said to the live region unless `quiet` (a run says them once, at its end); returns them. */
  private setPlayText(g: GameView, ev: PlayEvent, quiet = false): string {
    const ctx = this.textCtx(g);
    g.lastPlay = ev;
    // C5 (Joseph 2026-12-13): the live region starts with the short result, then where things stand;
    // the full sentence only when no row covers the play (resultTag null).
    const short = this.shortOf(g, ev);
    g.result = short === null ? resultLine(ev, ctx) : `${short} ${nextText(ev.after, ctx)}`;
    g.cardResult = playResultRefs(ev, ctx);
    g.calls = callsLine(ev, ctx);
    g.why = whyHeadline(ev.play, ev.standout);
    if (g.why === null) console.warn(`No explanation for play ${ev.after.period}:${ev.before.clock} (seed ${g.matchup.seed}, event ${g.events.length - 1}).`);
    const moment = this.momentWords(g, ev);
    return quiet ? this.playWords(g, moment) : this.announce(g, moment);
  }

  /** The snap: the injuries he has read leave with it. Any from plays whose screen was skipped stay. */
  private dropReadHurt(g: GameView): void {
    if (g.hurtShown === true) g.hurt = [];
    g.hurtShown = false;
  }

  /** Who goes by his name in the injury lines. */
  private hurtNamed(g: GameView): Named {
    const p = this.gameGuy(g);
    return p === null ? null : { playerId: p.playerId, surname: surname(p.name) };
  }

  /** The injury line's words, one line per team, your quarterback's left out while he has the big line; none in quick play and with injuries off. */
  private hurtLines(g: GameView): string[] {
    const notices = g.hurt ?? [];
    return injuryLines(this.qbLine(g) === null ? notices : withoutOwnQb(notices, g.human), g.human, this.hurtNamed(g));
  }

  private qbLineFor(g: GameView): QbLineFor {
    return { human: g.human, guy: this.hurtNamed(g), outBefore: g.outBefore ?? new Set() };
  }

  /** The big line while your quarterback is out (docs/specs/m5-qb-injury.md), from the whole game's notices: up on every calling screen until he is back. */
  private qbLine(g: GameView): string | null {
    if (g.request === null && g.state?.phase === "final") return null;
    return qbHurtLine(g.injuries ?? [], g.events, { ...this.qbLineFor(g), unseen: g.hurt ?? [] });
  }

  /** What the live message says of these notices. `over`: they are of the game's last play. */
  private saidHurt(g: GameView, notices: readonly InjuryNotice[], over = false): string {
    if (over || this.qbLine(g) === null) return injuryLines(notices, g.human, this.hurtNamed(g), true).join(" ");
    return qbHurtWords(notices, g.injuries ?? [], this.qbLineFor(g));
  }

  /** The injury lines as drawn under the last result: your quarterback's in the result's own type, then the rest. */
  private hurtBlock(g: GameView): HTMLElement[] {
    const qb = this.qbLine(g);
    return [...(qb === null ? [] : [h("p", { class: "result-short qb-line" }, qb)]), ...this.hurtLines(g).map((l) => h("p", { class: "note injury-line" }, l))];
  }

  /** The injury lines as one text, your quarterback's first. */
  private hurtText(g: GameView): string {
    return [this.qbLine(g) ?? "", ...this.hurtLines(g)].filter((l) => l !== "").join(" ");
  }

  /**
   * A note line text with your quarterback's line in its weight. Hidden from screen readers: the note
   * line is a live element written again at every key, and would say it all game. The call sheet has
   * the copy they read (.qb-copy).
   */
  private noteNodes(g: GameView | null, text: string): (string | HTMLElement)[] {
    const qb = g === null ? null : this.qbLine(g);
    return qb === null || !text.startsWith(qb) ? [text] : [h("span", { class: "qb-line", "aria-hidden": "true" }, qb), text.slice(qb.length)];
  }

  /** Notices with names, for Details and the game log. */
  private hurtDetail(g: GameView, notices: readonly InjuryNotice[]): string[] {
    const ctx = this.textCtx(g);
    return injuryDetail(notices, (id) => playerRef(id, ctx));
  }

  /** The context the short result reads (resulttag.ts): the moments' and the result line's. Null before the data loads. */
  private resultCtx(g: GameView): ResultCtx | null {
    if (this.motion === null || this.ui === null) return null;
    return { teams: g.matchup, human: g.human, endZoneYards: this.ui.rules.field.endZoneYards, penalties: this.ui.rules.penalties ?? {}, moments: this.motion.moments, regulationPeriods: this.ui.rules.game.regulationPeriods, labels: this.labels };
  }

  /** A play's short result (C5), sentence case; null when no row covers it or the data isn't loaded. */
  private shortOf(g: GameView, ev: PlayEvent): string | null {
    const ctx = this.resultCtx(g);
    const short = ctx === null ? null : shortResult(ev, ctx);
    const p = this.gameGuy(g);
    const his = short === null || p === null || ctx === null ? null : creditText(ev, p, ctx.penalties);
    return his === null ? short : `${short} ${his}`;
  }

  /** `moment`: what the play's moment says beyond the result (a stop, a score's stakes), once, after the result. */
  private announce(g: GameView, moment = ""): string {
    const words = this.playWords(g, moment);
    this.say(words);
    return words;
  }

  private playWords(g: GameView, moment = ""): string {
    return [g.result, g.hurtWords ?? "", moment, g.calls, ...g.eventLines.map(plainText), g.why ?? "No explanation for this play."].filter((x) => x !== "").join(" ");
  }

  /**
   * The live region's words for a committed play's moment (docs/specs/m2-in-game-fun.md, Live region):
   * "Third down stop." on a stop, the stakes sentence on a score banner, nothing on any other play. The
   * standout is already in the why headline, which names him.
   */
  private momentWords(g: GameView, ev: PlayEvent): string {
    const m = this.momentOf(g, ev).moment;
    const words = m.stop ? "Third down stop." : (m.banner?.subLines?.[1] ?? "");
    return m.standout?.first === true ? `First star play. ${words}`.trim() : words;
  }

  /** The bug shows this committed play's state from now on (the banner's sub line, or the play's commit). */
  private showCommitted(g: GameView, ev: PlayEvent): void {
    if (g.state === null) return;
    g.state = { ...g.state, ...ev.after };
    g.committed = true;
    this.renderTopBar();
  }

  /** The moment a committed play fires, with its banner team's colors (DESIGN.md Moments). */
  private momentOf(g: GameView, ev: PlayEvent): { readonly moment: Moment; readonly ink: SideInk | null } {
    if (this.motion === null || this.ui === null) return { moment: NO_MOMENT, ink: null };
    const made = playMoment(ev, { teams: g.matchup, human: g.human, endZoneYards: this.ui.rules.field.endZoneYards, penalties: this.ui.rules.penalties ?? {}, moments: this.motion.moments, regulationPeriods: this.ui.rules.game.regulationPeriods });
    const standout = made.standout === null ? null : this.callStar(g, ev, made.standout);
    // His first star play holds like a touchdown.
    const moment = { ...made, standout, minHoldMs: standout?.first === true ? Math.max(made.minHoldMs, this.motion.moments.touchdown.minHoldMs) : made.minHoldMs };
    // The banner's team colors; a 3rd-down stop takes the defense's (C2 Ink).
    const team = moment.banner !== null ? moment.banner.team : moment.stop ? (ev.before.possession === "home" ? "away" : "home") : null;
    const ink = team === null ? null : this.inks(g.matchup)[team];
    return { moment, ink: ink === null ? null : { fill: ink.fill, ring: ink.ring } };
  }

  /**
   * The committed result of a play already shown during a pending request: its moment on the last
   * play's whistle frame (the play screen again, for the moment's hold), the bug changing with it.
   */
  private async replayMoment(g: GameView, ev: PlayEvent): Promise<void> {
    const mo = this.momentOf(g, ev);
    const m = mo.moment;
    if (m.banner === null && !m.firstDown && !m.stop && m.bigPlay === null && m.standout === null) return;
    this.animating = true;
    this.render();
    await this.animator.replayMoment(mo, { ...this.pace(), onMoment: () => this.showCommitted(g, ev) });
    this.animating = false;
  }

  /** `withMoment` false: a pending request's showing, whose result is not committed yet, fires no moment. */
  private async animate(g: GameView, ev: PlayEvent, runoff: number, prev: GameState | null, withMoment = true): Promise<void> {
    if (this.templates === null || this.ui === null) return;
    // The rail's calls, from this committed event only; they show from the snap.
    this.railPlay = { calls: callsParts(ev, this.textCtx(g)), phase: "pre", auto: this.autoPlay, possession: ev.before.possession, offense: ev.offense, defense: ev.defense };
    const tl = this.callTimeline(g, ev, timeline(
      {
        event: ev,
        runoffSeconds: Math.max(0, runoff - g.runoffShown),
        ...(prev === null || prev.trySpots === null ? {} : { tryKickSpot: prev.trySpots.kick }),
        // Their side breaks its huddle; yours starts lined up after the Calling state, or in the huddle after Same call.
        human: ev.before.possession === g.human ? "offense" : "defense",
        ownStart: g.lastSame ? "huddle" : "lined",
      },
      this.templates,
      this.timelineCtx(),
    ));
    for (const w of tl.warnings ?? []) {
      if (this.warned.has(w)) continue;
      this.warned.add(w);
      console.warn(w);
    }
    const flip = g.framePossession !== null && g.framePossession !== ev.before.possession;
    if (flip) this.animator.idle(this.sceneFor(ev.before.possession, ev.before.spot, null), false, !this.reducedMotion());
    g.framePossession = ev.before.possession;
    // The next snap ends moment.periodEnd's line score and "End 1st".
    g.periodEnd = null;
    this.animating = true;
    this.autoAdvancing = false;
    this.render();
    // Moments (DESIGN.md Motion, Moments): what the committed play fired; the animation holds and draws it, never decides it.
    const mo = withMoment ? this.momentOf(g, ev) : { moment: NO_MOMENT, ink: null };
    const moment = mo.moment;
    // field.downTag: the same text as the bug's down block, for the situation before this snap.
    const sit = situationText(ev.before, g.human);
    const at = sit.indexOf(" at ");
    await this.animator.play(tl, this.sceneFor(ev.before.possession, tl.los, tl.firstDown, at < 0 ? sit : sit.slice(0, at)), {
      ...this.pace(),
      onClock: (s) => {
        this.clockOverride = s;
        this.renderTopBar();
      },
      onSnap: () => {
        if (this.railPlay === null || this.railPlay.phase === "snap") return;
        this.railPlay.phase = "snap";
        this.renderRail();
      },
      moment: mo,
      // The bug's score and possession change on the frame the banner's sub line appears.
      onMoment: () => {
        if (moment.banner !== null) this.showCommitted(g, ev);
      },
    });
    this.clockOverride = null;
    this.animating = false;
    this.railPlay = null;
  }

  /**
   * A penalty choice, a ten-second run-off, a challenge or a review comes after the snap: show the
   * ruled play first, then ask.
   */
  private async showPending(g: GameView, req: PendingPlay): Promise<void> {
    if (this.gameLeft(g)) return;
    const key = pendingKey(req.play);
    if (g.shownPending === key || g.state === null) return;
    const ev = pendingEvent(g.state, req);
    // The drawing's start (animate reads lastSame), kept for the save's hint: answering the request resets lastSame.
    g.shownSame = g.lastSame;
    g.eventLines = [];
    this.dropReadHurt(g);
    g.hurtWords = "";
    const ctx = this.textCtx(g);
    const flag = penaltyTextRefs(ev, ctx);
    // Marked for the card's chips. A leading mark has no case and a player reference starts with "#", so the words are unchanged.
    const marked = `${playTextRefs(ev, ctx).replace(/^./, (c) => c.toUpperCase())}.${flag === "" ? "" : ` ${flag}`}`;
    const result = plainText(marked);
    const why = whyHeadline(ev.play);
    await this.animate(g, ev, 0, g.state, false);
    if (this.gameLeft(g)) return;
    g.shownPending = key;
    g.lastPlay = ev;
    // C5: the ruled play's short result, with its flag as the note ("12 yard gain. Flag: holding.").
    g.result = this.shortOf(g, ev) ?? result;
    g.cardResult = marked;
    g.before = [];
    g.calls = callsLine(ev, ctx);
    g.why = why;
    this.announce(g);
  }

  private idleField(g: GameView): void {
    const s = g.state;
    if (s === null || s.phase === "final" || s.phase === "overtimeToss") return;
    const flip = g.framePossession !== null && g.framePossession !== s.possession;
    if (g.framePossession === null || flip) {
      this.animator.idle(this.sceneFor(s.possession, s.spot, s.phase === "scrimmage" && !s.goalToGo ? s.spot + s.distance : null), false, flip && !this.reducedMotion());
      g.framePossession = s.possession;
    }
  }

  private persist(save: SaveData): void {
    if (!this.storage) return;
    const at = new Date();
    writeSave(save, at)
      .then(() => {
        noteSaveStored();
        const first = !this.hasSave;
        this.hasSave = true;
        this.saveUnread = false;
        // FR2 within a session: the main menu's later-save rule reads this write, not the startup time.
        this.fr.quickWrittenAt = at.toISOString();
        this.saveFailed = false;
        if (this.storageWarning !== null) {
          this.storageWarning = null;
          this.renderStatus();
        }
        // Back on the main menu before this write landed: Continue turns on (and takes the highlight),
        // and the menu peeks the save it now has, for the note and the field's teams.
        if (first && this.game === null && this.top()?.id === "title") this.peekStored(true);
      })
      .catch(() => {
        // Quota or a denied write: say so, retry at the next dead ball, never block play.
        this.storageWarning = STORAGE_BLOCKED;
        this.saveFailed = true;
        this.renderStatus();
      });
  }

  // ------------------------------------------------------------ input

  private top(): Overlay | undefined {
    return this.stack[this.stack.length - 1];
  }

  /**
   * The layout window (phone layout spec, Decision 15): the one place the App reads the window's size.
   * The window and its safe-area insets (the probe, window px) are fitted: wherever Decision 1 plays,
   * or shows the too-small screen, k is 1 and the layout window is the window itself; under a floor,
   * down to FIT_SCALE_MIN, it is the floor's layout window, drawn at k. The `fitScale` test hook (PH41)
   * forces k and centers the page.
   */
  private layoutWindow(): PageFit {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const insets = this.insetProbe === undefined ? NO_INSETS : readInsets(getComputedStyle(this.insetProbe));
    const forced = this.forcedScale ?? null;
    const fit = forced === null ? fitWindow(width, height, insets) : forcedFit(width, height, insets, forced);
    const at = forced === null ? { x: 0, y: 0 } : { x: (width - fit.width * fit.k) / 2, y: (height - fit.height * fit.k) / 2 };
    return { ...fit, window: { width, height }, at };
  }

  /**
   * The page as fitted at the last resize (Decision 15), for every read outside onResize, so they all
   * agree with the scale the page root carries; the window read live only before the first resize.
   */
  private pageNow(): PageFit {
    return this.fitNow ?? this.layoutWindow();
  }

  /**
   * A measured fit's cache key: the window's size as it is now, the page's scale and the text size.
   * Read live (layoutWindow, the one reader), so a size change re-measures even before its resize runs.
   */
  private sizeKey(): string {
    const w = this.layoutWindow();
    return `${w.window.width}x${w.window.height}x${w.k}@${this.settings.textSize}`;
  }

  /** The page's scale k at the last resize (Decision 15); 1 on every window that plays unscaled. */
  private pageK(): number {
    return this.fitNow?.k ?? 1;
  }

  /**
   * An element's box in layout px (Decision 15): getBoundingClientRect is in window px, so it is
   * taken from the page's corner and divided by k before it meets a layout figure. The rect itself
   * wherever the page is drawn unscaled.
   */
  private rectOf(el: Element): { readonly left: number; readonly top: number; readonly width: number; readonly height: number; readonly right: number; readonly bottom: number } {
    const r = el.getBoundingClientRect();
    const f = this.fitNow;
    if (f === undefined || pageUnscaled(f)) return r;
    const left = (r.left - f.at.x) / f.k;
    const top = (r.top - f.at.y) / f.k;
    const width = r.width / f.k;
    const height = r.height / f.k;
    return { left, top, width, height, right: left + width, bottom: top + height };
  }

  /** A pointer's window point in layout px (Decision 15): a touch at (x, y) picks what one at (x / k, y / k) picks. */
  private pointOf(e: { readonly clientX: number; readonly clientY: number }): { readonly x: number; readonly y: number } {
    const f = this.fitNow;
    if (f === undefined || pageUnscaled(f)) return { x: e.clientX, y: e.clientY };
    return { x: (e.clientX - f.at.x) / f.k, y: (e.clientY - f.at.y) / f.k };
  }

  /** The call card art's drawn height in layout px; 0 with none. */
  private artHeight(menu: HTMLElement): number {
    const art = menu.querySelector<HTMLElement>(".play-card-art svg");
    return art === null ? 0 : this.rectOf(art).height;
  }

  /**
   * Decision 15, "One scale, applied once": under a floor the page root (body) is drawn at k from its
   * top left and sized to the layout window, with --safe-* at env() / k and the layout window's size
   * for styles.css's vw and vh sizes. A window that plays unscaled gets none of it (PH37), and a
   * window that stops being scaled has every declaration taken off again.
   */
  private applyPageScale(fit: PageFit): void {
    const body = (document as Partial<Document>).body;
    if (body == null) return;
    const scaled = !pageUnscaled(fit);
    if (!scaled && this.pageStyled !== true) return;
    this.pageStyled = scaled;
    for (const [name, value] of Object.entries(pageStyle(fit))) body.style.setProperty(name, scaled ? value : "");
    if (!scaled && body.getAttribute("style") === "") body.removeAttribute("style");
  }

  private onResize(): void {
    const win = this.layoutWindow();
    this.fitNow = win;
    this.applyPageScale(win);
    const insets = win.insets;
    const was = this.layoutModeNow;
    const viewWas = this.layoutNow as Layout | undefined;
    // Everything from here runs on the layout window (Decision 15): the window itself unless it is drawn at a scale.
    this.layoutModeNow = layoutMode(win.width, win.height, insets);
    const l = layoutFor(win.width, win.height, this.templates?.field);
    // Stacked and short have their screens (phone layout spec, chunks 2 and 3). Stacked: one canvas
    // from the strip to the play bar at s = (width - side insets) / 55.3. Short: the field column on
    // the left at its full height, the side column on the right. Every window under the floors shows
    // the too-small screen.
    this.phoneGeo = this.layoutModeNow === "stacked" ? stackedGeometry(win.width, win.height, insets, this.thisPlayH ?? PHONE.thisPlay) : null;
    this.shortGeo = this.layoutModeNow === "short" ? shortGeometry(win.width, win.height, insets) : null;
    const style = this.templates?.field ?? { markYards: 1.4, markMinPx: 14 };
    this.layoutNow = this.phoneGeo !== null ? stackedLayout(this.phoneGeo, style) : this.shortGeo !== null ? shortLayout(this.shortGeo, style) : this.layoutModeNow === "desktop" ? l : { ...l, tooSmall: true };
    // html.layout-stacked carries the phone screens' shared parts (strip, tiles, sheets, the bug's
    // phone steps) in both phone modes; html.layout-short adds what differs in the side column.
    const html = (document as Partial<Document>).documentElement;
    html?.classList.toggle("layout-stacked", this.phoneGeo !== null || this.shortGeo !== null);
    html?.classList.toggle("layout-short", this.shortGeo !== null);
    this.applyStage();
    this.placeTopBar();
    this.root.small.hidden = !this.layoutNow.tooSmall;
    const words = this.root.small.querySelector("p");
    // Decision 15: the turn copy only when the window turned would play.
    if (words !== null) words.textContent = tooSmallText(this.layoutModeNow, turnWouldPlay(win.window.width, win.window.height));
    // A matchup intro running through a turn or resize is placed and fitted again for the new layout.
    if (this.intro != null) this.placeIntro(this.intro.el);
    // Turned between stacked and short (Decision 12, PH20): a held finger picks nothing, a snap or
    // return in flight cuts, "This play" is measured again for the new column, and a play keeps its
    // t with the camera at followCamera for the new view.
    // Phone replay mode draws the record's frames on the field itself (desktop's board draws them there).
    if (this.animator !== undefined) this.animator.scrubPaints = this.phone();
    // Out of the phone modes, replay mode ends at once (a cut: the mode changed), back to the resting frame.
    if (this.replay != null && !this.phone()) this.closeReplay(true);
    if (was !== this.layoutModeNow && (was === "stacked" || was === "short" || this.phone())) {
      this.clicks?.cancel();
      this.releaseTile();
      this.stopPhoneTween();
      this.phoneScreen = null;
      this.thisPlayKey = "";
      this.animator.relayout?.();
    } else if (this.phone() && viewChanged(viewWas, this.layoutNow)) {
      // The same phone mode with a new view (a window drag, the browser's toolbar coming or going):
      // the play's camera and the saved whistle frame's are recomputed for it, so the ball stays on
      // the field (PH20; R12's whistle frame uses the animator's camera).
      this.animator.relayout?.();
    }
    this.wakeAuto();
    this.animator.redraw();
    this.retryHomeCards();
    this.render();
  }

  /**
   * docs/specs/m2-game-day-ui.md GD1, GD4: data-stage on html, "desk" (the desktop skin) or "wide" (the skin
   * and the docked layout), absent on phones, and the display sizes' factor. Run by onResize and by the text size setting.
   */
  private applyStage(): void {
    const win = this.pageNow();
    this.desk = this.layoutModeNow === "desktop";
    this.wide = this.desk && wideStage(win.width, win.height, this.settings.textSize / 100);
    const html = (document as Partial<Document>).documentElement;
    if (this.desk) html?.setAttribute?.("data-stage", this.wide ? "wide" : "desk");
    else html?.removeAttribute?.("data-stage");
    html?.style?.setProperty("--display-k", this.wide ? String(displayK(win.height)) : "1");
  }

  /**
   * The last input sets the input mode (Decision 6). Touch mode hides the key hints, the legend's
   * keys and the resting highlight (styles.css `.input-touch`); the layout mode never changes.
   */
  private noteInput(e: InputSignal): void {
    if (e.type !== "keydown") this.lastPointer = e.pointerType;
    const next = nextInputMode(this.inputMode ?? "keys", e);
    if (next === (this.inputMode ?? "keys")) return;
    this.inputMode = next;
    document.documentElement.classList.toggle("input-touch", next === "touch");
    if (e.type !== "pointerdown") this.controlsFollowInput();
    // The flip that comes with a press waits for its release (the window's pointerup), as does one
    // while a tile is held.
    if (e.type !== "pointerdown") this.applyTileKeyless();
    // With a keyboard Close shows its key and is wider: a phone's title beside it fits what is left.
    if (next === "keys" && this.phone())
      for (const root of [this.root.menu, this.root.panel]) {
        for (const line of root.querySelectorAll<HTMLElement>(".head-line")) fitPhoneTitles(line);
        this.fitHeads(root);
      }
  }

  /**
   * Controls on a phone leads with the touch table in touch mode (Every screen, Controls): an open
   * Controls screen follows a flip, after the press that made it (a press keeps its rows).
   */
  private controlsFollowInput(): void {
    if (this.top()?.id !== "controls" || this.controlsTouch === undefined) return;
    if (this.controlsTouch !== (this.phone() && this.inputMode === "touch")) this.render();
  }

  /** Tiles take the input mode's key slot (with or without the chip) when no tile is held, refit at once. */
  private applyTileKeyless(): void {
    const want = this.inputMode === "touch";
    if (want === (this.tileKeyless === true) || this.heldKey != null) return;
    this.tileKeyless = want;
    if (this.phone() && uiMode(this.game) === "game" && this.root.panel.querySelector(".tiles") !== null) this.render();
  }

  /**
   * The tab was hidden or shown (Decision 12): the play, its moments and holds (the animator) and
   * the matchup intro freeze where they are, and carry on from there on return.
   */
  private onVisibility(hidden: boolean): void {
    this.animator.setHidden(hidden);
    this.intro?.setHidden(hidden);
    // The main menu's loop pauses too and carries on from the same moment (phone layout spec, Main menu).
    this.splashLoop?.setHidden(hidden);
    if (!hidden) this.wakeAuto();
    const bar = this.root.topBar;
    bar.classList.toggle("intro-frozen", hidden && this.intro != null);
    // The bug's own intro animation (intro-bug on .top-bar.intro-wait), paused through the Web
    // Animations API: the class above can't take effect in a hidden tab (intro.ts pauseRunning).
    if (hidden && this.intro != null) this.barPaused = [...(this.barPaused ?? []), ...pauseRunning(bar, false, (a) => (a as CSSAnimation).animationName === "intro-bug")];
    else if (!hidden) {
      playAll(this.barPaused ?? []);
      this.barPaused = [];
    }
  }

  /** What a press must start and end on to close: the screen, or a sheet (player or needs) over the draft board. */
  private closeTarget(): unknown {
    return this.top()?.id === "draft" && (this.fr.room?.detailUp === true || this.fr.room?.needsUp === true) ? "sheet" : this.top();
  }

  /**
   * This screen's Close (docs/specs/m2-close-and-back.md). It acts on the click, and only for a press that
   * started on it on this same screen (closePress), so the tap that opened a screen never closes it.
   * Enter, Space and assistive tech click with no press (detail 0) and always count.
   */
  private closeFor(title: string): HTMLElement {
    const b = closeButton(title);
    // Nor does a press at once after another screen closed: a quick double tap closes one screen.
    b.addEventListener("pointerdown", (e) => (this.closePress = e.button === 0 && performance.now() - (this.closedAt ?? -Infinity) >= (this.motion?.touch.rowGuardMs ?? 0) ? this.closeTarget() : null));
    b.addEventListener("click", (e) => this.onCloseClick(e, b));
    return b;
  }
  /** The screen whose Close the pointer went down on; null when it went down anywhere else. */
  private closePress: unknown = null;
  /** When a screen last closed (back). */
  private closedAt: number | null = null;

  private onCloseClick(e: MouseEvent, b: HTMLElement): void {
    const pressed = this.closePress ?? null;
    this.closePress = null;
    if (e.detail > 0) {
      if (pressed === null || pressed !== this.closeTarget()) return;
      this.closeTap = { at: performance.now(), box: b.getBoundingClientRect() };
    }
    this.systemEscape();
  }

  /** This screen has a Close: its own, or the player's sheet's. */
  private closes(): boolean {
    return this.stack?.length > 0 && (hasClose(this.top()?.id ?? "title") || this.closeTarget() === "sheet");
  }

  private closeShown(): HTMLElement | null {
    return (this.game === null ? this.root.menu : this.root.panel).querySelector<HTMLElement>(".close-btn");
  }

  /** The title with this screen's Close beside it, on one header line; the title alone where the screen has no Close. */
  private heading(top: Overlay, title: HTMLElement): HTMLElement {
    return hasClose(top.id) ? headLine(title, this.closeFor(title.textContent ?? "")) : title;
  }

  /** The model with the rows this screen draws. */
  private drawn(top: Overlay, model: ScreenModel): ScreenModel {
    return { ...model, rows: drawnRows(top.id, model.rows) };
  }

  /** Where and when the last tap on Close closed a screen: a second tap at once, on the same spot, was meant for it too. */
  private closeTap: { readonly at: number; readonly box: DOMRect } | null = null;
  private tapSpent = false;

  /** The second tap of a double tap on Close does nothing on the screen it uncovered: not on its Close, a row or the field. */
  private spendCloseTap(e: PointerEvent | MouseEvent): void {
    if (e.type === "pointerdown") {
      const t = this.closeTap;
      this.tapSpent = t !== null && performance.now() - t.at < (this.motion?.touch.rowGuardMs ?? 0) && e.clientX >= t.box.left && e.clientX <= t.box.right && e.clientY >= t.box.top && e.clientY <= t.box.bottom;
    }
    if (!this.tapSpent || (e.type === "click" && e.detail === 0)) return;
    e.stopPropagation();
    e.preventDefault();
  }

  /**
   * How many screens Back closes to reach the main menu (m2-close-and-back.md, Browser and phone Back): each
   * one over it, and the later call screens, the player card, replay mode and the draft room's player sheet.
   * `spare`: Esc opens a menu here. A play keeps the calling screen's; calling one from a later
   * call screen takes those screens' entries off at the snap (history.go), which nothing shows.
   */
  private backLevel(): BackLevel {
    const top = this.top();
    if (this.fatal !== null || top === undefined) return { level: 0, spare: false };
    const later = this.stack[0]?.id === "game" ? (this.game?.menu?.screens.length ?? 1) - 1 + (this.game?.menu?.home === false ? 1 : 0) : 0;
    const sheet = (this.fr.room?.detailUp === true || this.fr.room?.needsUp === true) && this.stack.some((o) => o.id === "draft") ? 1 : 0;
    const over = later + sheet + (this.markCard === null ? 0 : 1) + (this.replay == null ? 0 : 1) + (this.whyOpen() === null ? 0 : 1);
    return { level: this.stack.length - (this.stack[0]?.id === "title" ? 1 : 0) + over, spare: ESC_OPENS.has(top.id) && over === 0 };
  }

  /** Close, and the browser's or phone's Back: exactly what Esc does on this screen. */
  private systemEscape(): void {
    // The file picker's guard is for the Esc key that closed it; this is no key.
    this.backup.noKey();
    this.onKey({ key: "Escape", repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined } as unknown as KeyboardEvent);
  }

  /** Space does nothing on Home (FS2): some browsers click a focused button as the key comes up. The Why sheet's own buttons keep it. */
  private onKeyUp(e: KeyboardEvent): void {
    const m = this.game?.menu;
    if (e.key === " " && m != null && this.top()?.id === "game" && onHome(m) && this.whyOpen() === null) e.preventDefault();
  }

  private onKey(e: KeyboardEvent): void {
    this.keyedSinceMove = true;
    if (this.fr.room !== null) this.draftActivity();
    // Tab moves focus by keyboard: only then may Enter or Space press a focused legend key.
    if (e.key === "Tab") this.tabFocus = true;
    this.pressing = false;
    // moment.matchupIntro: any key skips to the coin toss with the bug in place, at once.
    // Modifier shortcuts and Tab still skip it but keep their browser meaning (no preventDefault).
    if (this.intro != null) {
      const shortcut = e.ctrlKey || e.metaKey || e.altKey || e.key === "Tab";
      if (!shortcut) e.preventDefault();
      this.intro.skip();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.layoutNow.tooSmall || this.fatal !== null || this.loading !== null) return;
    const k = e.key;
    // Enter or Space on Close closes, as its click does.
    // So does Enter where Close is the only thing to press, even when the tap that opened the screen left the focus on the page.
    const alone = k === "Enter" && this.closes() && this.currentRows().length === 0 && document.activeElement?.tagName.toLowerCase() !== "button";
    const close = (k === "Enter" || k === " ") && this.closes() ? (closeButtonOf(document.activeElement) ?? (alone ? this.closeShown() : null)) : null;
    if (close !== null) {
      e.preventDefault();
      if (!e.repeat) close.click();
      return;
    }
    // The arrows leave a Close that Tab reached for the rows.
    if (k.startsWith("Arrow") && closeButtonOf(document.activeElement) !== null) this.tabFocus = false;
    if (this.game === null && this.backup.key(e, (key) => (key === "Enter" || key === " " ? this.screenModel()?.rows[this.highlight] : this.screenModel()?.rows.find((r) => r.key === key))?.action)) {
      e.preventDefault();
      return;
    }
    // A held Space or Enter (a key repeat) never skips, continues or clicks the focused row: the
    // repeat of the Continue press reached the play and the next menu (debugger, U8).
    // A held number key neither: held, 4 asked and confirmed Finish it for me, or opened Sim ahead and started a stretch.
    // Nor held Esc or Backspace: one press closes one screen.
    if (e.repeat && (k === " " || k === "Enter" || k === "Escape" || k === "Backspace" || /^[0-9]$/.test(k))) {
      e.preventDefault();
      return;
    }
    if (this.leftoverCut(e)) {
      e.preventDefault();
      return;
    }
    // Enter or Space on a legend key the keyboard reached (Tab) presses that key, as a click does (A1).
    if ((k === "Enter" || k === " ") && this.game === null && this.tabFocus) {
      const f = legendButtonOf(document.activeElement);
      if (f !== null && this.root.menu.contains(f)) {
        e.preventDefault();
        const key = f.dataset["key"];
        if (key !== undefined) {
          this.pick(key);
          // The press that opened a trade's Who goes, pressed again, marks nobody.
          const opened = this.top();
          if (opened?.id === "whoGoes" && opened.trade !== undefined && key === "C") this.cutAt = performance.now();
        }
        // A control with no key of its own (the phone draft room's Previous, Next, Sort and Close) hears its click.
        else f.click();
        return;
      }
    }
    // Franchise setup and team list keys (F3, F4), before the game's letter keys (M, L, D, T).
    if (this.game === null && this.franchiseKey(e)) return;
    // The draft room, its overlays and the franchise roster (slice 2): their lists and letter keys.
    if (this.game === null && this.draftKey(e)) return;
    // League and week results (slice 3): their lists, tabs, V and Enter.
    if (this.game === null && this.seasonKey(e)) return;
    // Q2: the focused game log scrolls natively (a line, a screen, Home newest, End oldest).
    if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(k) && this.top()?.id === "box" && this.root.panel.querySelector(".game-log") === document.activeElement) return;
    // A desktop frame's content (GD38, GD43): focused, it scrolls natively; without focus Page Up and Down still move it.
    if (this.frameKey(e)) return;
    if (this.whyKey(e)) return;
    // Defense on Auto: A switches it on the calling screen, during a play and in a run; M does nothing in a run.
    if ((k === "a" || k === "A") && this.game !== null && this.stack.length === 1 && this.top()?.id === "game" && this.replay == null && this.markCard === null) {
      e.preventDefault();
      if (!e.repeat) this.switchDefense();
      return;
    }
    if ((k === "m" || k === "M") && this.game?.run != null) {
      e.preventDefault();
      return;
    }
    if (k === "m" || k === "M") {
      // Cycle the player cards over the marks on the field (Joseph's amendment: hover or focus).
      if (uiMode(this.game) === "game") this.cycleMarkCard();
      e.preventDefault();
      return;
    }
    if (this.markCard !== null && (k === "Escape" || k === "Enter")) {
      this.closeMarkCard();
      e.preventDefault();
      return;
    }
    // Q3: the player card over the calling screen's call column makes the covered rows inert: no
    // number key, T, arrow or Enter-on-a-row reaches the menu while it is open (M and Esc above).
    if (this.markCard !== null && !this.animating && this.stack[0]?.id === "game" && this.top()?.id === "game") {
      e.preventDefault();
      return;
    }
    // Phone replay mode: its own keys; the call sheet is not reachable (Layout, Replay mode).
    if (this.replay != null) {
      this.replayKey(e);
      return;
    }
    // Q2: L opens the game log from the calling screen or the pause menu, and closes it (never during a play).
    if ((k === "l" || k === "L") && !this.animating && !this.autoAdvancing && this.game !== null) {
      const top = this.top();
      if (top?.id === "box" && top.tab === "Game log") this.back();
      else if (top?.id === "game" || top?.id === "pause") this.openOverlay({ id: "box", tab: "Game log" });
      e.preventDefault();
      return;
    }
    if (this.animating || this.autoAdvancing) {
      // Only skip and speed work during the animation; nothing else is buffered.
      if (k === " " || k === "Enter") this.animator.skip();
      else if (k === "s" || k === "S") {
        this.cycleSpeedSetting();
      }
      e.preventDefault();
      return;
    }
    // The scrub bar's keys (PS11, PS12): none of them moves the highlight or arms a preview.
    if (this.scrubKey(e)) return;
    // Phones: R opens replay mode from the calling screen (nothing with no record, as on desktop), and
    // picks the Last play sheet's Replay row while it is open (Open question 9).
    if ((k === "r" || k === "R") && this.phone() && uiMode(this.game) === "game") {
      const top = this.top()?.id;
      if (top === "game" || top === "details") {
        e.preventDefault();
        if (e.repeat) return;
        if (top === "details") this.pick("R");
        else this.openReplay();
        return;
      }
    }
    if (this.wpKey(e)) return;
    if (this.homeKeyDown(e)) return;
    const list = this.currentRows();
    let key: string | null = null;
    if (/^[1-7]$/.test(k)) key = k;
    else if (k === "t" || k === "T") key = "T";
    else if (k === "Escape" || k === "Backspace") key = "Esc";
    else if (k === " ") key = list.some((r) => r.key === "Space") ? "Space" : null;
    else if ((k === "ArrowLeft" || k === "ArrowRight") && this.top()?.id === "game") {
      // On a card grid, left and right move across the grid in reading order (wrapping).
      if (list.length > 0) this.highlight = (this.highlight + (k === "ArrowRight" ? 1 : list.length - 1)) % list.length;
      this.revealPending = true;
      this.previewArmed = true;
      this.render();
      e.preventDefault();
      return;
    } else if (k === "ArrowLeft") key = "Left";
    else if (k === "ArrowRight") key = "Right";
    else if (k === "d" || k === "D") {
      if (this.top()?.id === "game" && this.game?.lastPlay !== null && this.game !== null) this.openOverlay({ id: "details" });
      e.preventDefault();
      return;
    } else if (k === "ArrowDown" || k === "ArrowUp") {
      // Once the player moves the highlight on the main menu, it is his (main menu spec decision 4).
      if (this.top()?.id === "title") this.autoHighlight = false;
      if (this.top()?.id === "roster") {
        this.moveRosterSelection(k === "ArrowDown" ? 1 : -1);
        this.revealPending = true;
      } else if (list.length > 0) {
        // Up and down move within a column of the card grid (as many columns as fit); elsewhere one row.
        const step = this.onCardScreen() ? this.gridColumns() : 1;
        const n = list.length;
        this.highlight = Math.max(0, Math.min(n - 1, this.highlight + (k === "ArrowDown" ? step : -step)));
        this.revealPending = true;
      }
      this.previewArmed = true;
      this.render();
      e.preventDefault();
      return;
    } else if (k === "Enter") key = this.top()?.id === "roster" || this.top()?.id === "franchiseTeam" ? "Enter" : (list[this.highlight]?.key ?? null);
    if (key === null) return;
    e.preventDefault();
    // A key that picks can move the highlight on the same screen (a number with no row sends it to
    // the first row): that row comes into view too.
    this.revealPending = true;
    this.notePress(key);
    this.pick(key);
  }

  /**
   * The row of the key just pressed answers (DESIGN.md Rows, Pressed): the press is noted with the
   * screen it was made on, so a rebuild of the same screen keeps it, and the row in the page now
   * starts it at once. A pick that changes the screen shows the menu change instead.
   */
  private notePress(key: string): void {
    if (this.reducedMotion()) {
      this.pressed = null;
      return;
    }
    this.pressed = { key, screen: this.clickScreen(), at: performance.now() };
    const b = this.container().querySelector<HTMLElement>(`button.row[data-key="${key}"]:not(.off)`);
    if (b === null) return;
    b.style.setProperty("--since", "0ms");
    restartAnimation(b, "pressed");
  }

  /** The rows the current screen shows, as key and label (for Enter and the highlight). */
  private currentRows(): readonly { key: string }[] {
    const top = this.top();
    if (top?.id === "game") {
      const g = this.game;
      if (g?.menu === null || g?.menu === undefined || this.ui === null) return [];
      return menuRows(g.menu, this.menuData(), this.menuExtra(g));
    }
    return top === undefined ? [] : drawnRows(top.id, this.screenModel()?.rows ?? []);
  }

  private menuData(): MenuData {
    return { catalog: (this.ui as UiData).catalog, labels: this.labels };
  }

  /** Which rows have the coordinator's note: the try's by its choice, the others by the clock advice (FS5). */
  private menuAdvice(g: GameView): Pick<MenuExtra, "advice"> {
    const m = g.menu;
    if (m === null || this.home?.asks(g, g.request) !== true) return {};
    const here = this.advisedScreen(m);
    if (here === "try") return { advice: { path: this.home.tries(g, g.request).best?.path.slice(0, 1) ?? [], wait: true } };
    const wait = here === "clock" || onHome(m);
    return { advice: { path: this.home.clock(g, g.request, !wait)?.path ?? [], wait } };
  }

  private menuExtra(g: GameView): MenuExtra {
    const req = g.request;
    const left = g.state === null ? undefined : g.state.timeouts[g.human];
    const base: MenuExtra = { ...(left === undefined ? {} : { timeoutsLeft: left }), ...(g.menu !== null && onHome(g.menu) ? { homePicks: this.home?.picks(g, req) ?? [] } : {}), ...this.menuAdvice(g) };
    // U5: the offense's Earlier call, from your own committed play events.
    if (req?.kind === "offenseCall") return { ...base, earlierCall: earlierCall(g.events, g.human, req) };
    if (req?.kind !== "penalty") return base;
    const ctx = this.textCtx(g);
    return { ...base, penaltyLabels: Object.fromEntries(req.outcomes.map((o) => [o.option, penaltyChoiceText(o.option, o.after, ctx, req.play.fouls)])) };
  }

  private pick(key: string): void {
    if (this.game === null && this.backup.blocks(key)) return;
    this.nextTurn();
    const top = this.top();
    if (top === undefined) return;
    if (top.id === "game") {
      this.status = "";
      return this.pickInGame(key);
    }
    const picked = pickRow(this.screenModel(), key);
    // The pause menu's seven rows leave no room for Esc; Esc there resumes.
    if (picked.t === "none" && key === "Esc" && (top.id === "pause" || top.id === "draftMenu")) {
      this.status = "";
      return this.back();
    }
    // A key with no row (Esc on the main menu) changes nothing, the status line included.
    if (picked.t === "none") return;
    // Finish it for me stays asked only while its question is still what the screen says.
    const play = this.franchisePlay();
    if (play !== null && (top.id !== "pregame" || (this.status !== FINISH_GAME_ASK && this.status !== FINISH_GAME_ASK_TOUCH))) play.finishAskedAt = null;
    this.status = "";
    if (picked.t === "reason") {
      this.noteClosedPress(top, key);
      // On a phone's main menu an off row's reason is on the row, never in the one-line status
      // (clipboard spec revision 2.1, CL51); elsewhere the press says why.
      this.status = this.phone() && top.id === "title" ? "" : picked.text;
      this.renderStatus();
      return;
    }
    this.act(top, picked.row);
  }

  private pickInGame(key: string): void {
    const g = this.game;
    if (g === null || g.menu === null || this.ui === null || this.whyOpen() !== null) return;
    const wasFirst = isFirstScreen(g.menu);
    const was = g.menu;
    const extra = this.menuExtra(g);
    const { menu, effect } = press(g.menu, key as MenuKey, this.menuData(), extra);
    if (key === "Esc" && !wasFirst) bumpLog((l) => l.escBackOuts++);
    g.menu = menu;
    // Leaving Home, so a late reply finds it as the player left it; and coming to it under a resting pointer.
    if (menu !== was && onHome(was)) {
      this.home?.leave();
      if (key === "4") bumpLog((l) => (l.homeAllCalls = (l.homeAllCalls ?? 0) + 1));
    }
    if (onHome(menu)) this.keyedSinceMove = true;
    // Esc back to a first screen returns to state 1 (calling spec, Pre-snap; U1: the full card again).
    if (key === "Esc" && !wasFirst && isFirstScreen(menu)) this.previewArmed = false;
    // A pick that opens the next menu, or Back: its rows enter (DESIGN.md Rows, Menu change).
    if (menu !== was && !this.reducedMotion()) this.menuEnter = { menu, back: menu.screens.length < was.screens.length, at: performance.now() };
    this.highlight = 0;
    // An off row called on Home has the highlight, so another Enter says why again and doesn't open All calls.
    if (effect.t === "reason" && onHome(menu)) {
      this.home?.touch();
      this.highlight = Math.max(0, menuRows(menu, this.menuData(), extra).findIndex((r) => r.key === key));
    }
    switch (effect.t) {
      case "reason":
        this.status = reasonText(effect.reason);
        break;
      case "note":
        this.status = effect.text;
        break;
      case "pause":
        this.openOverlay({ id: "pause" });
        return;
      case "submit": {
        const path = effect.answer.path;
        const row = menuRows(g.menu, this.menuData(), extra).find((r) => r.key === key);
        if (onHome(was)) {
          if (row?.option === "pick1") bumpLog((l) => (l.homePick1 = (l.homePick1 ?? 0) + 1));
          else if (row?.option === "pick2") bumpLog((l) => (l.homePick2 = (l.homePick2 ?? 0) + 1));
          else if (row?.option === "pick3") bumpLog((l) => (l.homePick3 = (l.homePick3 ?? 0) + 1));
          else if (row?.option === "sameCall") bumpLog((l) => (l.homeSameCall = (l.homeSameCall ?? 0) + 1));
        }
        if (row?.option === "sameCall") bumpLog((l) => l.sameCalls++);
        if (row?.option === EARLIER_CALL) bumpLog((l) => (l.earlierCalls = (l.earlierCalls ?? 0) + 1));
        // Earlier call starts both sides in the huddle, like Same call (U5).
        g.lastSame = row?.option === "sameCall" || row?.option === EARLIER_CALL;
        g.earlierSent = row?.option === EARLIER_CALL;
        const tempo = path[0] === "clock" && ["hurryUp", "normal", "runClock"].includes(path[1] ?? "");
        if (!tempo) {
          const secs = (performance.now() - g.requestAt) / 1000;
          bumpLog((l) => l.deadBallSeconds.push(Math.round(secs * 10) / 10));
        }
        g.menu = null;
        g.driveSummary = null;
        g.simmed = null;
        this.sendAnswer(g, effect.answer);
        break;
      }
      case "none":
        break;
    }
    this.render();
  }

  private openOverlay(o: Overlay): void {
    // Nothing opens over replay mode but the player card; anything that must (an error) ends it first.
    if (this.replay != null) this.closeReplay(true);
    if (o.id === "box" && o.tab === "Game log") this.focusLog = true;
    if (o.id === "details") bumpLog((l) => l.detailsOpens++);
    if (o.id === "fBox") this.askWp(o.result.gameId);
    this.screenTrail.open(o, this.highlight);
    this.stack.push(o);
    this.moveScreen = o.id === "faCard" || o.id === "moveSheet" || o.id === "fCard" ? { top: o, at: performance.now() } : null;
    if (o.id === "box" || o.id === "card") this.requestBox();
    // The saved franchise error opens on Back up, Load confirm on Back.
    if (o.id === "loadConfirm") this.keyedSinceMove = true;
    this.highlight = o.id === "franchiseSaveError" ? 1 : o.id === "loadConfirm" ? (this.screenModel()?.rows.length ?? 1) - 1 : 0;
    this.render();
    if (o.id === "franchise" || o.id === "franchiseNew" || o.id === "franchiseSaveError") this.backup.opened(o);
  }

  private back(): void {
    const closed = this.stack.length > 1 ? this.stack.pop() : undefined;
    if (closed !== undefined) this.closedAt = performance.now();
    this.highlight = closed === undefined ? 0 : (this.screenTrail.close(closed) ?? 0);
    const now = this.top();
    if (closed?.id === "fCard" && now?.id === "fRoster" && now.facts !== undefined) this.revealPending = true;
    if (closed?.id === "faCard") this.revealPending = true;
    // Back on week results from the Franchise menu: the held sim runs on (F11).
    if (this.top()?.id === "weekResults" && this.fr.season?.week?.held === true) this.simNext();
    // Back in the draft room from its menu: a beat the menu paused runs on (F5b).
    if (this.top()?.id === "draft" && this.fr.room?.beat?.menuPaused === true) this.pauseBeat(false);
    else if (this.top()?.id === "draft" && this.fr.room?.deferred === true) this.advance();
    // Back on the main menu by any path: the highlight follows Continue again (decision 4).
    if (this.top()?.id === "title") this.autoHighlight = true;
    // Defense switched to Auto under an overlay (Pause, Game pace): the run starts now that the game is back.
    if (this.game != null && this.autoCanStart(this.game)) this.startRun(this.game);
    else if (this.game != null) this.askAdvice(this.game);
    this.render();
    if (now?.id === "league" && now.scroll !== undefined) {
      this.root.menu.scrollTop = now.scroll;
      delete now.scroll;
    }
  }

  /** Leaving the game: a player card open over the field closes and its pause on the animator ends. */
  private dropMarkCard(): void {
    if (this.markCard === null) return;
    this.markCard = null;
    this.animator.resume();
    this.cardTrail.close("markCard");
  }

  /** Quick play: a fresh random matchup with you as the home side, started at once. */
  private quickPlay(): void {
    // Leaving a franchise for quick play: no franchise Pregame or game may answer quick play's Start.
    if (this.fr.season !== null) this.fr.season.play = null;
    this.seed = randomSeed();
    this.human = "home";
    this.matchup = null;
    this.startOnMatchup = false;
    this.client.send({ t: "newGame", leagueSeed: this.leagueSeed, seed: this.seed, human: this.human });
  }

  private act(top: Overlay, row: ScreenRow): void {
    const a = row.action;
    if (this.draftAct(top, a)) return;
    if (this.seasonAct(top, a)) return;
    if (this.backup.act(a)) return;
    // A pick on the main menu ends the highlight following Continue; coming back restores his row.
    if (top.id === "title") this.autoHighlight = false;
    switch (a) {
      case "back":
        if (top.id === "saveError") this.stack = [{ id: "title" }];
        // F10: nothing leaves the trade screen while its answer is out (the pointer included).
        if ((top.id === "trade" || top.id === "tradePartner") && top.t.waiting && !this.movesOn()) {
          this.tradeWaiting();
          return;
        }
        // F10: the partner list closed with no partner chosen leaves the trade screen too; leaving after a no is logged (FR18).
        if (top.id === "tradePartner" && top.t.offer.partner === null) this.stack.pop();
        if (top.id === "trade" || (top.id === "tradePartner" && top.t.offer.partner === null)) this.tradeAfterNo(top.t, "left");
        // The coach is finishing his game: the reply opens the hub.
        if (top.id === "pregame" && this.fr.season?.play?.finishing === true) return;
        // F13: Esc from a franchise Pregame returns to the hub; nothing was started.
        if (top.id === "pregame" && this.fr.season !== null && this.fr.season.play !== null) {
          this.fr.season.play = null;
          this.matchup = null;
        }
        this.back();
        return;
      case "newGame":
        // Quick play: a random matchup, you coach the home side, straight into the game (no pregame).
        this.quickPlay();
        return;
      case "continue":
        if (top.id === "title") {
          void readSave()
            .then((save) => this.client.send({ t: "resume", save }))
            .catch(() => {
              this.status = "The save couldn't be read.";
              this.renderStatus();
            });
          return;
        }
        if (top.id === "notice" || top.id === "halftime") top.done();
        return;
      case "settings":
        this.openOverlay({ id: "settings" });
        return;
      case "franchise": {
        // F1: with no franchise the row opens the setup directly; with one, the entry screen (F2),
        // or the save error when the stored franchise didn't load. Never a new franchise in one key (FR3).
        const fr = this.fr;
        if (this.checking) {
          this.status = "Still checking for a saved franchise.";
          this.renderStatus();
          return;
        }
        if (fr.record === null || fr.record === undefined) return this.openFranchiseSetup();
        if (fr.loadError !== null) return this.openOverlay({ id: "franchiseSaveError", reason: fr.loadError.reason, message: fr.loadError.message });
        this.openOverlay({ id: "franchise" });
        return;
      }
      case "franchiseContinue": {
        const rec = this.fr.record;
        if (rec === null || rec === undefined) return;
        this.frSend({ op: "load", save: rec.save }, "continue");
        return;
      }
      case "franchiseReplace":
        this.openOverlay({ id: "franchiseReplace" });
        // F2c opens on Esc Back (FR3).
        this.highlight = Math.max(0, (this.screenModel()?.rows.length ?? 1) - 1);
        this.render();
        return;
      case "franchiseNew":
        // From F2c or the save error: the confirm leaves the stack, Esc on the setup goes back past it.
        if (top.id === "franchiseReplace" || top.id === "franchiseSaveError") this.stack.pop();
        this.openFranchiseSetup();
        return;
      case "franchiseTeam":
        if (top.id === "franchiseNew" && top.f.teams !== null) this.openOverlay({ id: "franchiseTeam", f: top.f, sel: Math.max(0, top.f.teams.findIndex((t) => t.id === top.f.team?.id)) });
        return;
      case "draftSlot":
        if (top.id === "franchiseNew") this.stepDraftSlot(top.f, 1);
        return;
      case "franchiseSeed":
        if (top.id === "franchiseNew") {
          top.f.seed = randomSeed();
          top.f.teams = null;
          top.f.reseeded = true;
          this.frSend({ op: "teams", seed: top.f.seed }, "setupTeams");
          this.render();
        }
        return;
      case "startDraft":
        if (top.id === "franchiseNew" && top.f.team !== null && !top.f.building) {
          const f = top.f;
          const team = top.f.team;
          f.building = true;
          // The app's quick-play settings, as session.ts plays them (F3).
          this.frSend({ op: "create", seed: f.seed, userTeam: team.id, draftSlot: f.slot, standouts: PLAY_STANDOUTS, closeCalls: PLAY_CLOSE_CALLS, ...(NEW_FRANCHISE_OFFICE === null ? {} : { office: NEW_FRANCHISE_OFFICE }) }, "create");
          this.render();
        }
        return;
      case "chooseTeam":
        if (top.id === "franchiseTeam") {
          const t = top.f.teams?.[top.sel];
          if (t !== undefined) top.f.team = t;
          this.back();
        }
        return;
      case "start":
        if (this.franchisePlay() !== null) return this.startFranchiseGame();
        this.client.send({ t: "newGame", leagueSeed: this.leagueSeed, seed: this.seed, human: this.human });
        return;
      case "swap":
        this.human = other(this.human);
        this.render();
        return;
      case "newMatchup":
        this.dropMarkCard();
        this.leaveGame();
        this.quickPlay();
        return;
      case "rematch":
        this.dropMarkCard();
        if (this.game !== null) {
          this.human = this.game.human;
          this.matchup = null;
          // The worker answers with the same two teams under a new seed; the game starts on that answer.
          this.startOnMatchup = true;
          this.client.send({ t: "rematch", leagueSeed: this.game.matchup.leagueSeed, seed: this.game.matchup.seed });
          this.leaveGame();
        }
        this.render();
        return;
      case "yourRoster":
      case "theirRoster": {
        const team = a === "yourRoster" ? this.human : other(this.human);
        // F13: Pregame in a franchise opens the franchise roster (F9, reached from Pregame), whose cards show no ranks (Decision 13).
        const play = this.franchisePlay();
        if (play !== null) return this.openRoster(play.game[team]);
        this.openOverlay({ id: "roster", team, unit: "Offense", sel: 0 });
        return;
      }
      case "unit":
        if (top.id === "roster") {
          top.unit = UNITS[(UNITS.indexOf(top.unit) + 1) % UNITS.length] as Unit;
          top.sel = 0;
        }
        this.render();
        return;
      case "open":
        if (top.id === "roster") {
          const ids = this.rosterIds(top.team, top.unit);
          this.openCard(ids, top.sel);
        }
        return;
      case "prev":
      case "next":
        if (top.id === "card") {
          top.index = Math.max(0, Math.min(top.ids.length - 1, top.index + (a === "next" ? 1 : -1)));
          this.requestRanks(top.ids[top.index] as string);
        }
        this.render();
        return;
      case "ratingDetail":
        if (top.id === "card") this.openOverlay({ id: "ratingDetail", playerId: top.ids[top.index] as string });
        return;
      case "resume":
        this.back();
        return;
      case "details":
        this.openOverlay({ id: "details" });
        return;
      case "replay":
        // The Last play sheet's Replay row (Open question 9): the sheet leaves in one frame, replay mode comes in.
        this.openReplay();
        return;
      case "log":
        // The Last play sheet's row 2 (L's touch path).
        this.openOverlay({ id: "box", tab: "Game log" });
        return;
      case "box":
        this.openOverlay({ id: "box", tab: "Team" });
        return;
      case "speed":
        this.settings.speed = nextSpeed(this.settings.speed, this.speedSteps());
        this.settingsStored = saveSettings(this.settings);
        this.render();
        return;
      case "gamePace":
        this.openOverlay({ id: "gamePace" });
        return;
      case "defense":
        this.flipDefense();
        this.render();
        return;
      case "simAhead":
        this.openOverlay({ id: "simAhead" });
        this.simAheadAt = performance.now();
        return;
      case "sim:drive":
      case "sim:quarter":
      case "sim:half":
      case "sim:game":
        this.simAhead(a.slice(4) as StretchKind);
        return;
      case "controls":
        this.openOverlay({ id: "controls" });
        return;
      case "quit":
      case "title":
        this.dropMarkCard();
        // Leaving a franchise screen for the main menu closes the draft room (its beat stops).
        this.stopBeat();
        this.fr.room = null;
        this.fr.season = null;
        this.animator.stop();
        this.animating = false;
        this.leaveGame();
        this.stack = [{ id: "title" }];
        this.autoHighlight = true;
        this.say(this.hasSave && !this.saveFailed && this.storageWarning === null ? "Main menu. Your game is saved." : "Main menu.");
        this.peekStored();
        this.render();
        return;
      case "pause":
        this.openOverlay({ id: "pause" });
        return;
      case "textSize":
        this.settings.textSize = this.settings.textSize === 100 ? 125 : this.settings.textSize === 125 ? 150 : this.settings.textSize === 150 ? 200 : 100;
        this.applyTextSize();
        this.applyStage();
        this.retryHomeCards();
        break;
      case "reducedMotion":
        this.settings.reducedMotion = this.settings.reducedMotion === "system" ? "on" : this.settings.reducedMotion === "on" ? "off" : "system";
        break;
      case "markLabels":
        this.settings.markLabels = this.settings.markLabels === "involved" ? "all" : this.settings.markLabels === "all" ? "none" : "involved";
        break;
      case "labelContent":
        this.settings.labelContent = this.settings.labelContent === "rating" ? "number" : "rating";
        break;
      case "autoAdvance":
        this.settings.autoAdvance = this.settings.autoAdvance === "off" ? "noDecision" : this.settings.autoAdvance === "noDecision" ? "all" : "off";
        break;
      case "copy":
        this.copyDetails(top);
        return;
      case "newGameAside":
        // Keep the save that can't be resumed (for a bug report), then start fresh.
        void setSaveAside().then(
          (key) => {
            this.hasSave = false;
            // Words only on screen (DESIGN.md Pregame); the storage key goes to the log.
            if (key !== null) console.info(`Old save kept aside as ${key}.`);
            this.status = key === null ? "" : "Your old save is kept.";
            this.act({ id: "title" }, { key: "1", label: "Quick play", on: true, action: "newGame" });
          },
          () => {
            // The copy failed (a full disk): a new game would replace the only one, so none starts.
            this.status = SAVE_NOT_KEPT;
            this.renderStatus();
          },
        );
        return;
      case "deleteSave":
        void deleteSave().finally(() => {
          this.hasSave = false;
          this.stack = [{ id: "title" }];
          this.autoHighlight = true;
          this.render();
        });
        return;
      case "restart":
        if (top.id === "simError" && top.franchise === true) return this.restartFranchise();
        void readSave()
          .then((save) => (save === undefined ? Promise.reject(new Error("no save")) : this.client.send({ t: "resume", save })))
          .catch(() => {
            this.status = "There is no save to restart from.";
            this.renderStatus();
          });
        return;
      default:
        if (a.startsWith("tab:") && top.id === "box") top.tab = a.slice(4) as BoxTab;
        if (top.id === "box" && top.tab === "Game log") this.focusLog = true;
        this.render();
        return;
    }
    this.settingsStored = saveSettings(this.settings);
    this.animator.redraw();
    this.render();
  }

  /** Restart from last save after a sim error in a franchise: the stored franchise loads and lands by its phase (the hub offers Resume the game). */
  private restartFranchise(): void {
    const rec = this.fr.record;
    this.closeFranchiseGame();
    this.stopBeat();
    this.fr.room = null;
    this.fr.season = null;
    if (rec === null || rec === undefined) {
      this.status = "There is no saved franchise to restart from.";
      this.renderStatus();
      return;
    }
    this.frSend({ op: "load", save: rec.save }, "continue");
  }

  private applyTextSize(): void {
    document.documentElement.style.setProperty("--text-scale", String(this.settings.textSize / 100));
  }

  private copyDetails(top: Overlay): void {
    let text = "";
    if (top.id === "simError") text = JSON.stringify({ error: top.info, save: this.game?.save ?? null });
    else if (this.game?.lastPlay !== null && this.game !== null) {
      const g = this.game;
      text = JSON.stringify({ seed: g.matchup.seed, leagueSeed: g.matchup.leagueSeed, playNumber: g.state?.playCount ?? null, event: g.lastPlay });
    }
    // navigator.clipboard exists only in secure contexts: a phone on the LAN over http has none.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    (typeof clipboard?.writeText === "function" ? clipboard.writeText(text) : Promise.reject(new Error("no clipboard")))
      .then(() => (this.status = "Copied."))
      .catch(() => (this.status = COPY_BLOCKED))
      .finally(() => this.renderStatus());
  }

  private rosterIds(team: Team, unit: Unit): string[] {
    const m = this.game?.matchup ?? this.matchup;
    if (m === null || m === undefined) return [];
    return m[team].pool.players.filter((p) => POSITION_UNIT[p.position] === unit).map((p) => p.id);
  }

  private moveRosterSelection(d: number): void {
    const top = this.top();
    if (top?.id !== "roster") return;
    const n = this.rosterIds(top.team, top.unit).length;
    if (n > 0) top.sel = (top.sel + d + n) % n;
  }

  private openCard(ids: readonly string[], index: number): void {
    if (ids.length === 0) return;
    this.requestRanks(ids[index] as string);
    this.openOverlay({ id: "card", ids, index });
  }

  private requestRanks(id: string): void {
    // A franchise shows no ranks (Decision 13).
    if (this.game?.franchise !== undefined) return;
    if (!this.ranks.has(id)) this.client.send({ t: "ranks", playerId: id, leagueSeed: this.game?.matchup.leagueSeed ?? this.leagueSeed });
  }

  // ------------------------------------------------------------ cards and the Calling preview

  private onCardScreen(): boolean {
    const m = this.game?.menu;
    return this.top()?.id === "game" && m !== null && m !== undefined && cardKind(current(m)) !== null;
  }

  /** Compact fallback: an overlay too short for art, or large text, drops the art (spec, Layout of cards). */
  private compact(): boolean {
    return (this.placement?.compact ?? false) || this.settings.textSize >= 150 || (this.textRowsFor !== null && this.textRowsFor === this.game?.menu);
  }

  /** Cards in the grid's first row: the columns that fit the overlay now. */
  private gridColumns(): number {
    const cards = [...this.root.panel.querySelectorAll<HTMLElement>(".cards .play-card")];
    const top = cards[0]?.offsetTop;
    return Math.max(1, cards.filter((c) => c.offsetTop === top).length);
  }

  /**
   * What the overlay must leave visible (full-screen amendment): the line of scrimmage, the line to
   * gain and your lineup at the set. Your lineup's depth covers every unit the current call screen
   * can put on the field, so the overlay doesn't move as the focus moves. Null off the field.
   */
  private guard(): Guard | null {
    const g = this.game;
    const t = this.templates;
    if (g === null || t === null || this.stack[0]?.id !== "game") return null;
    const s = this.hudState(g);
    if (s === null || s.phase === "final") return null;
    const side = s.possession === g.human ? "offense" : "defense";
    const req = g.request;
    let depth = 0;
    if (g.menu !== null && req !== null && (req.kind === "offenseCall" || req.kind === "try" || req.kind === "defenseCall")) {
      const m = g.menu;
      const units = menuRows(m, this.menuData()).flatMap((r) => {
        const c = r.option === undefined ? null : this.countsFor(m, r.option);
        return c === null ? [] : [unitDepth(t, c.side, c.unit, c.call)];
      });
      const f = m.picks.includes("formation") ? m.picks[m.picks.indexOf("formation") + 1] : undefined;
      if (f !== undefined) units.push(unitDepth(t, "offense", f, null));
      depth = units.length > 0 ? Math.max(...units) : deepestUnit(t, side);
    }
    const preview = this.previewFrame;
    // Only a call's lineup moves the guard: a kickoff lineup (U8) is 60 yards deep and public.
    const calling = req !== null && (req.kind === "offenseCall" || req.kind === "try" || req.kind === "defenseCall");
    if (preview !== null && calling) {
      // The lineup actually shown, in case it sits deeper than its template (never shallower).
      const own = preview.marks.filter((x) => !x.huddle && x.side === (side === "offense" ? "O" : "X"));
      for (const x of own) depth = Math.max(depth, Math.abs((x.keys[0]?.y ?? s.spot) - s.spot));
    }
    return { los: s.spot, lineToGain: s.phase === "scrimmage" && !s.goalToGo ? s.spot + s.distance : null, side, depth };
  }

  /** Places the panel and the player card over the field, and hides the panel during the live play. */
  private placeOverlays(): void {
    const l = this.layoutNow;
    const markYards = l.markPx / Math.max(1e-9, l.s);
    // Q1: while the app continues a dead ball itself, the calling screen stays hidden (the field shows).
    // Phone replay mode: the call sheet is not reachable (Layout, Replay mode), so the panel hides as during a play.
    const shown = overlaysShown({ animating: this.animating || this.autoAdvancing || this.replay != null, markCard: this.markCard !== null || this.whyOpen() !== null });
    // In a game the screens switch (docs/specs/m2-screen-switch.md): calling fills the window, the
    // play is the field alone. Out of a game, placeOverlay as before.
    const screen = gameScreen({ inGame: this.game !== null && this.stack[0]?.id === "game", animating: this.animating || this.autoAdvancing });
    const geo = this.phoneChrome();
    // Stacked (Layout, Stacked; Decision 10): the calling screen and every overlay over a game run from
    // the bug's band to the window's bottom, full width; the calling screen is on the stage, and every
    // other screen over a game is a sheet from the bottom (an overlay panel, not .screen). Short: the
    // same, in the side column (Every screen: sheets over the side column).
    // Short's Last play sheet spans the usable width (R9); every other phone screen, the chrome's.
    const sg = this.shortSplit() ? this.shortGeo : null;
    const across = sg != null ? { left: sg.insets.left, width: Math.max(0, sg.width - sg.insets.left - sg.insets.right) } : geo;
    const p: Placement =
      geo !== null && across !== null
        ? { left: across.left, width: across.width, top: geo.bandBottom, maxHeight: Math.max(0, geo.height - geo.bandBottom), anchor: "top", where: this.top()?.id === "game" ? "screen" : "sheet", compact: true, fill: true }
        : screen === "calling"
          ? callingPlacement(l)
          : placeOverlay(l, this.animator.cameraY(), this.loading !== null || this.fatal !== null ? null : this.guard(), markYards, this.animator.ballX());
    // Stacked: placePhoneField shows or hides the one field.
    if (geo === null) this.root.canvas.style.visibility = screen === "calling" ? "hidden" : "";
    // A switch fades the incoming screen in (DESIGN.md UI transitions); the timeline never waits on it.
    // Stacked: the field never fades (it stays from call to whistle); its chrome has its own motion.
    if (geo !== null) this.screenShown = screen;
    else if (screen !== this.screenShown) {
      this.stageEnterAt = screen === "calling" ? performance.now() : null;
      if (screen === "play") for (const el of [this.root.canvas, this.root.rail]) restartAnimation(el, "screen-in");
      else if (screen === "calling" && this.screenShown === "play") restartAnimation(this.root.panel, "screen-in");
      this.screenShown = screen;
    }
    this.placement = p;
    const panel = this.root.panel;
    const hadFocus = panel.contains(document.activeElement);
    // Every overlay element, shown or hidden by the one rule. Inline display too, so no class rule
    // (.panel.wide is a grid) can show a hidden overlay.
    const els: Record<OverlayId, HTMLElement> = { panel, "mark-card": this.root.markCard };
    for (const id of OVERLAY_IDS) {
      els[id].hidden = !shown[id];
      els[id].style.display = shown[id] ? "" : "none";
    }
    if (!shown.panel && hadFocus) this.root.main.focus({ preventScroll: true });
    this.position(panel, p.left, p.width, p.top, p.maxHeight, p.anchor);
    // The calling screen has no panel background: the stage shows through and the call sheet is the
    // one sheet (DESIGN.md Calling screen). Panels placed by placeOverlay are overlays: opaque color.overlay.
    const sheet = geo !== null && this.top()?.id !== "game";
    panel.style.background = sheet ? overlayBackground() : p.where === "screen" ? "transparent" : overlayBackground();
    panel.classList.toggle("phone-screen", geo !== null && !sheet);
    panel.classList.toggle("phone-sheet", sheet);
    panel.classList.toggle("short-split", sg != null);
    panel.style.setProperty("--split-left", sg == null ? "" : `${sg.column.left - sg.insets.left}px`);
    panel.style.setProperty("--split-content-w", sg == null ? "" : `${sg.column.width}px`);
    panel.style.setProperty("--split-rows-w", sg == null ? "" : `${sg.side.width}px`);
    // In the side column the panel fills it, top bar to window bottom, so the footer sits at the bottom.
    panel.style.height = p.fill ? `${p.maxHeight}px` : "";
    panel.classList.toggle("side", p.where === "side");
    panel.classList.toggle("screen", p.where === "screen");
    // Two cards side by side at 760 px of content width and up (the content is at most 1160 px, 24 px padding each side).
    const content = p.where === "screen" ? Math.min(1160, p.width - 48) : p.width;
    panel.classList.toggle("wide", geo === null && this.top()?.id === "game" && p.where !== "sheet" && p.where !== "side" && content >= 760);
    panel.classList.toggle("compact", p.compact);
    const card = this.root.markCard;
    card.classList.toggle("phone-card", geo !== null);
    // The Why sheet keeps its box until placeCallingCard: another height on the way would lose its scroll.
    const why = this.whyOpen() !== null;
    if (!why) card.style.height = "";
    if (why) {
      // Placed with the calling card.
    } else if (shown["mark-card"] && geo !== null && this.short()) {
      // Short: over the side column, under the bug (Every screen, Player card), so never over the field.
      this.position(card, geo.left, geo.width, geo.bandBottom, geo.height - geo.bandBottom, "top");
      card.style.height = `${geo.height - geo.bandBottom}px`;
    } else if (shown["mark-card"] && geo !== null) {
      // Decision 10: from the bottom up to 16 px under the mark, else from under the strip down to 16 px above it.
      const hit = this.animator.marks().find((x) => x.id === this.markCard);
      const my = hit === undefined ? geo.height / 2 : l.field.top + hit.y;
      const r = l.markPx / 2;
      const box = phoneCardBox({ top: my - r, bottom: my + r }, { windowHeight: geo.height, stripBottom: geo.stripBottom, bandBottom: geo.bandBottom, textScale: this.settings.textSize / 100 });
      this.position(card, 0, geo.width, box.top, box.bottom - box.top, "top");
      card.style.height = `${box.bottom - box.top}px`;
    } else if (shown["mark-card"]) {
      // The play screen places the card from the drawn stage (the centered column and rail), never
      // from layoutFor's flush-left side margin, so it never lands on the column.
      const onCard = screen === "play" ? playCardPlacement(this.stageNow()) : null;
      if (onCard !== null) {
        this.position(card, onCard.left, this.wide === true ? stageCardWidth(onCard.width) : onCard.width, onCard.top, onCard.maxHeight, "top");
      } else if (screen !== "play" && (p.where === "side" || p.where === "screen")) {
        // Over the calling screen's panel (the field isn't shown), or menu mode's side column.
        this.position(card, p.left, Math.min(360, p.width), p.top, p.maxHeight, "top");
      } else {
        // Beside the panel's stretch, on the side away from the player; full height while the play is paused.
        const hit = this.animator.marks().find((x) => x.id === this.markCard);
        const f = floatingCardPlacement(l, hit?.x ?? null);
        if (shown.panel) this.position(card, f.left, f.width, p.top, p.maxHeight, p.anchor);
        else this.position(card, f.left, f.width, f.top, f.maxHeight, "top");
      }
    }
  }

  private position(el: HTMLElement, left: number, width: number, top: number, maxHeight: number, anchor: "top" | "bottom"): void {
    el.style.left = `${left}px`;
    el.style.width = `${width}px`;
    el.style.maxHeight = `${maxHeight}px`;
    if (anchor === "top") {
      el.style.top = `${top}px`;
      el.style.bottom = "auto";
    } else {
      el.style.top = "auto";
      el.style.bottom = `${this.pageNow().height - (top + maxHeight)}px`;
    }
  }

  private countsFor(m: MenuState, optionId: string): { counts: Readonly<Partial<Record<string, number>>>; side: "offense" | "defense"; unit: string; call: string | null } | null {
    const ui = this.ui;
    if (ui === null) return null;
    const kind = cardKind(current(m));
    const formation = m.picks[m.picks.indexOf("formation") + 1];
    switch (kind) {
      case "formation":
        return { counts: ui.personnel.offense[optionId] ?? {}, side: "offense", unit: optionId, call: null };
      case "play":
        return formation === undefined ? null : { counts: ui.personnel.offense[formation] ?? {}, side: "offense", unit: formation, call: optionId };
      case "package": {
        const pkg = optionId === "specials" ? "goalLine" : optionId;
        return { counts: ui.personnel.packages[pkg] ?? {}, side: "defense", unit: pkg, call: null };
      }
      case "coverage": {
        const pkg = ui.presetPackage[optionId] ?? "base";
        return { counts: ui.personnel.packages[pkg] ?? {}, side: "defense", unit: pkg, call: optionId };
      }
      default:
        return null;
    }
  }

  /**
   * U1: focusing Same call or Earlier call previews that call on its own lineup, formation (or
   * package) plus play art, drawn from the call only (calling spec decision 9, P3). Null for a call
   * with no lineup (a kick, a kneel) or no call yet: the committed state stays.
   */
  private recentCallCounts(g: GameView, option: string): ReturnType<App["countsFor"]> {
    const req = g.request;
    if (this.ui === null || req === null) return null;
    if (req.kind === "defenseCall") {
      if (option !== "sameCall" || req.sameCall === null) return null;
      return this.defenseCounts(req.sameCall);
    }
    if (req.kind !== "offenseCall" && req.kind !== "try") return null;
    const e = option === EARLIER_CALL && req.kind === "offenseCall" ? earlierCall(g.events, g.human, req) : null;
    const call = option === EARLIER_CALL ? (e?.on === true ? e.call : null) : req.sameCall;
    return call === null ? null : this.offenseCounts(call);
  }

  /** What draws an offense call (cardArt); null with no formation (a kneel, a spike, a kick). */
  private offenseCounts(call: PlayEvent["offense"]): ReturnType<App["countsFor"]> {
    if (this.ui === null || call.formation === undefined) return null;
    const leaf = call.call === "goForTwo" ? (call.twoPointPlay ?? null) : call.call;
    return { counts: this.ui.personnel.offense[call.formation] ?? {}, side: "offense", unit: call.formation, call: leaf };
  }

  /** What draws a defense call (cardArt): its package and preset. */
  private defenseCounts(preset: string): ReturnType<App["countsFor"]> {
    if (this.ui === null) return null;
    const pkg = this.ui.presetPackage[preset] ?? "base";
    return { counts: this.ui.personnel.packages[pkg] ?? {}, side: "defense", unit: pkg, call: preset };
  }

  /** Text rows with the personnel line as the note (the compact fallback). */
  private withPersonnel(m: MenuState, list: readonly MenuRow[]): MenuRow[] {
    return list.map((r) => {
      const c = r.option === undefined ? null : this.countsFor(m, r.option);
      // Timeout, Same call and Earlier call put no one on the field: no personnel line, their own note if any.
      return c === null || Object.keys(c.counts).length === 0 || (cardKind(current(m)) !== "formation" && cardKind(current(m)) !== "package") ? r : { ...r, note: personnelLine(c.counts, c.side) };
    });
  }

  /** The card grid: each row as a card with its play art; Esc, Same call and T stay text rows under it. */
  private cardGrid(m: MenuState, list: readonly MenuRow[]): HTMLElement {
    const t = this.templates;
    const kind = cardKind(current(m));
    const grid = h("div", { class: "cards", role: "group", "aria-label": menuTitle(m) });
    const rest: HTMLElement[] = [];
    const restLabels: string[] = [];
    // The wide stage shows only the part of the art that holds something, at one scale across the screen's cards (stage.ts artWindow).
    const drawn: { readonly el: HTMLElement; readonly art: ReturnType<typeof cardArt>; readonly side: "offense" | "defense" }[] = [];
    list.forEach((r, i) => {
      const c = r.option === undefined || r.option === "sameCall" || r.option === "timeout" ? null : this.countsFor(m, r.option);
      if (c === null || t === null || kind === null) {
        rest.push(this.rowButton(r, i, () => (this.animating ? undefined : this.pick(r.key))));
        restLabels.push(r.label);
        return;
      }
      const personnel = kind === "formation" || kind === "package" ? personnelLine(c.counts, c.side) : null;
      const desc = this.ui?.catalog.screens.flatMap((s) => s.choices).find((x) => x.id === r.option)?.description ?? "";
      const name = [r.key, r.label, personnel].filter((x) => x !== null).join(", ");
      const b = h(
        "button",
        { class: `play-card${r.on ? "" : " off"}${i === this.highlight ? " hl" : ""}`, type: "button", "data-i": String(i), "data-key": r.key, "aria-label": name, "aria-description": desc, "aria-disabled": r.on ? undefined : "true" },
        h("span", { class: "play-card-label" }, h("span", { class: "key" }, r.key), " ", r.label, r.on ? "" : h("span", { class: "play-card-why" }, ` (${r.reason ?? "not now"})`)),
      );
      const art = h("span", { class: "play-card-art", "aria-hidden": "true" });
      const plan = cardArt(kind, c.unit, c.call, c.counts, t);
      art.innerHTML = cardSvg(plan, c.side);
      drawn.push({ el: art, art: plan, side: c.side });
      b.append(art);
      if (personnel !== null) b.append(h("span", { class: "play-card-personnel" }, personnel));
      b.addEventListener("click", (e) => {
        if (clickPicks(e.detail) && !this.animating) this.pick(r.key);
      });
      // Hover moves the highlight and the field preview in place: rebuilding the panel here swapped
      // the card out between press and release, and the click never picked (click.ts).
      const take = (): void => {
        if (this.highlight === i && this.previewArmed && this.status === desc) return;
        this.highlight = i;
        this.previewArmed = true;
        this.status = desc;
        this.markHighlight();
        if (this.markCard === null && document.activeElement !== b) b.focus({ preventScroll: true });
        this.updatePreview();
        this.renderStatus();
      };
      // After a key, only a pointer that really moves takes the highlight (keyedSinceMove). Hover is
      // a mouse's only (phone layout spec, Decision 6): a tap's mouseenter takes nothing.
      b.addEventListener("mouseenter", () => {
        if (!this.keyedSinceMove && hoverAllowed(this.inputMode, this.lastPointer)) take();
      });
      b.addEventListener("pointermove", (e) => {
        if (!hoverAllowed(this.inputMode, e.pointerType)) return;
        if (!this.pointerMoved(e)) return;
        this.keyedSinceMove = false;
        take();
      });
      grid.append(b);
    });
    const first = drawn[0];
    if (this.wide === true && first !== undefined) {
      const win = artWindow(drawn.map((d) => d.art), first.side);
      for (const d of drawn) d.el.innerHTML = windowedArt(cardSvg(d.art, d.side), win);
    }
    return h("div", { class: "card-block" }, grid, h("div", { class: `rows${restLabels.some(isSentence) ? " sentence" : ""}` }, ...rest));
  }

  /**
   * The field while calling (Pre-snap state 2): your lineup for the focused or picked formation or
   * package, the focused play's art faint, their huddle. State 1 (the last play's frame) until the
   * first input on a first screen, and again on Esc back to it.
   */
  private updatePreview(): void {
    const g = this.game;
    // A state 2 input that didn't rebuild the panel (hovering a card): the scrub bar goes, back to the resting frame (PS6).
    if (this.scrubOn === true && g !== null && this.callingState2(g)) this.hideScrub();
    // Replay mode holds the record's frame; the calling screen's preview waits for Done.
    if (this.replay != null) return;
    if (g === null || g.menu === null || g.request === null || this.animating || this.templates === null || this.motion === null || g.state === null) return;
    const req = g.request;
    // Before a kickoff, theirs or yours: both units lined up from the moment the dead ball shows (U8).
    if (req.kind === "kickoff" || (req.kind === "continue" && req.about.what === "theyKickOff")) return this.showPublic(g, req.seq, "kickoff");
    // U1: their visible line-up (punt, field goal, extra point, kneel, spike): both units, no input needed.
    if (req.kind === "continue" && req.about.what === "theyLineUp" && PUBLIC_CALLS.has(req.about.call)) return this.showPublic(g, req.seq, req.about.call as PublicCall);
    if (req.kind !== "offenseCall" && req.kind !== "try" && req.kind !== "defenseCall") return;
    const m = g.menu;
    const s = g.state;
    // The Why sheet: the field shows the pick it is about, as if the highlight were on it, and goes back when it closes.
    const why = this.whyOpen();
    const armed = this.previewArmed || why !== null;
    const about = why?.picks[why.at];
    const focused = about !== undefined ? pickOption(about.key) : menuRows(m, this.menuData(), this.menuExtra(g))[this.highlight]?.option;
    // U1: your Kick rows on focus line up your kick unit and their return unit (public before every kick).
    if (current(m) === "offense.kick" && (focused === "punt" || focused === "fieldGoal") && this.previewArmed) return this.showPublic(g, req.seq, focused);
    const pick = this.homePick(g, focused);
    if (armed && (pick?.call.call === "punt" || pick?.call.call === "fieldGoal" || pick?.call.call === "extraPoint")) return this.showPublic(g, req.seq, pick.call.call);
    let c = focused === undefined ? null : pick !== undefined ? this.pickCounts(pick) : focused === "sameCall" || focused === EARLIER_CALL ? this.recentCallCounts(g, focused) : this.countsFor(m, focused);
    // Off a card (the Back row) on a deeper screen: the picked formation, no art.
    if (c === null && m.picks.includes("formation")) {
      const f = m.picks[m.picks.indexOf("formation") + 1];
      if (f !== undefined && this.ui !== null) c = { counts: this.ui.personnel.offense[f] ?? {}, side: "offense", unit: f, call: null };
    }
    const first = isFirstScreen(m);
    if (c === null || (first && !armed)) {
      if (this.previewKey !== "") {
        this.previewKey = "";
        this.previewFrame = null;
        this.animator.restoreLast(this.sceneFor(s.possession, s.spot, null));
      }
      return;
    }
    const scale = this.previewScale();
    const key = JSON.stringify([req.seq, c.unit, c.call, scale.s]);
    if (key === this.previewKey) return;
    this.previewKey = key;
    const frame = callingFrame({
      side: c.side,
      los: s.spot,
      firstDown: s.phase === "scrimmage" && !s.goalToGo ? s.spot + s.distance : null,
      unit: c.unit,
      call: c.call,
      lineups: req.lineups,
      counts: c.counts,
      opponentCount: 11,
      templates: this.templates,
      motion: this.motion,
      pxPerYard: scale.s,
      markPx: scale.markPx,
      endZoneYards: this.ui?.rules.field.endZoneYards ?? 10,
    });
    const ms = this.reducedMotion() ? 0 : this.motion.preSnap.glideMs;
    const shown = glide(this.previewFrame, frame, ms);
    this.previewFrame = frame;
    this.animator.still(shown, this.sceneFor(s.possession, s.spot, frame.firstDown), this.previewFrame === null ? 0 : ms);
  }

  // ------------------------------------------------------------ stacked mode (phone layout spec, chunk 2)

  /** Stacked mode: an upright phone (Decision 1). */
  private stacked(): boolean {
    return this.layoutModeNow === "stacked" && this.phoneGeo !== null;
  }

  /** Short mode: a sideways phone (Decision 1). `!= null`: an App made without its constructor has no field. */
  private short(): boolean {
    return this.layoutModeNow === "short" && this.shortGeo != null;
  }

  /** Either phone mode: the phone parts (strip, tiles, Last play line, play bar, sheets) are the same in both. */
  private phone(): boolean {
    return this.stacked() || this.short();
  }

  /** A phone in touch mode: words that name a key name the button instead. */
  private touchPhone(): boolean {
    return this.phone() && this.inputMode === "touch";
  }

  /**
   * Where the phone screens' parts sit across: the window in stacked mode, the side column in short
   * mode (Layout, Short). Down: the bug's band, the strip, then everything to the window's bottom.
   */
  private phoneChrome(): { readonly left: number; readonly width: number; readonly bandBottom: number; readonly stripBottom: number; readonly height: number } | null {
    const st = this.stacked() ? this.phoneGeo : null;
    if (st !== null) return { left: 0, width: st.width, bandBottom: st.bandBottom, stripBottom: st.stripBottom, height: st.height };
    const sh = this.short() ? this.shortGeo : null;
    if (sh !== null && sh !== undefined) return { left: sh.side.left, width: sh.side.width, bandBottom: sh.bandBottom, stripBottom: sh.stripBottom, height: sh.height };
    return null;
  }

  /** Short mode's Last play sheet: the two-part form over the full usable width (Chunk 3 rulings, R9). */
  private shortSplit(): boolean {
    const id = this.top()?.id;
    // Chunk 5 (R20 a): the box score and game log, halftime, final and Controls take the same form:
    // content to read and a few rows, which don't both fit the side column. Settings and Pause, rows
    // only, stay over the side column; in menu mode Controls stays a centered sheet.
    return this.short() && (id === "details" || id === "box" || id === "halftime" || id === "end" || (id === "controls" && uiMode(this.game) === "game"));
  }

  /** The phone canvas's span on the window: stacked, the strip to the play bar; short, the field column. */
  private phoneCanvas(): Span | null {
    if (this.stacked() && this.phoneGeo !== null) return canvasSpan(this.phoneGeo);
    if (this.short() && this.shortGeo != null) return this.shortGeo.field;
    return null;
  }

  /** The bug's band: at the top of the side column in short mode (Layout, Short); else where styles.css puts it. */
  private placeTopBar(): void {
    const bar = this.root.topBar;
    const geo = this.short() ? this.shortGeo : null;
    bar.style.left = geo == null ? "" : `${geo.side.left}px`;
    bar.style.width = geo == null ? "" : `${geo.side.width}px`;
    bar.style.setProperty("--bug-pad", geo == null ? "" : `${geo.bugPad}px`);
  }

  /** A call tile under the pointer (stacked call sheet), or null. */
  private tileAt(e: PointerEvent): HTMLElement | null {
    if (!this.phone()) return null;
    const at = document.elementFromPoint(e.clientX, e.clientY);
    const b = at !== null && this.root.panel.contains(at) ? at.closest<HTMLElement>(".tiles > button[data-key]") : null;
    return b;
  }

  /**
   * A press on a row. Stacked, by touch: a call tile pressed within `touch.rowGuardMs` of the calling
   * screen appearing picks nothing (Decision 9; keys are never guarded), and a tile held shows its
   * preview and note through the desktop hover's path (PH12) until the finger lifts or slides off.
   */
  private rowDown(e: PointerEvent): void {
    this.tabFocus = false;
    this.pressing = true;
    this.rowPicked = false;
    if (this.fr.room !== null) this.draftActivity();
    // A press on a legend key, Esc Menu or Close takes no focus (as PS10 for the scrub bar): Enter and Space
    // afterwards stay the screen's keys, never a repeat of the clicked key.
    if (legendButtonOf(e.target) !== null) e.preventDefault();
    let key = e.ctrlKey || e.metaKey || e.altKey ? null : this.rowKeyAt(e);
    if (closeButtonOf(e.target) === null) this.closePress = null;
    const tile = key === null ? null : this.tileAt(e);
    // The second half of a double click on the Why sheet's Close is not a press on the row under it (a slower one: afterWhy).
    if (this.whyJustClosed()) key = null;
    if (tile !== null && rowGuarded({ now: performance.now(), appearedAt: this.callingAt, guardMs: this.motion?.touch.rowGuardMs ?? 0, touch: e.pointerType === "touch" })) key = null;
    if (e.pointerType === "touch" && this.tooSoon(tile)) key = null;
    // The second tap of a double tap is no pick on what the first one brought up: Sim ahead's rows, Finish it for me's question.
    const late = (at: number | null | undefined, id: string): boolean => at != null && performance.now() - at < (this.motion?.touch.rowGuardMs ?? 0) && this.top()?.id === id;
    if (late(this.simAheadAt, "simAhead")) key = null;
    const play = this.franchisePlay();
    if (play !== null && late(play.finishAskedAt, "pregame")) {
      key = null;
      // As for keys: a press too soon starts the guard over, so hammering the row never finishes the game.
      play.finishAskedAt = performance.now();
    }
    const move = key === null ? null : this.movePress(key);
    if (move === "early") key = null;
    this.pressedOff = move === "off";
    this.pressedOn = this.clickScreen();
    this.clicks.down(key, this.clickScreen(), e.button);
    if (key !== null && tile === null && e.pointerType === "touch" && this.splashScreen() && !this.animating) this.holdMenuRow(key);
    if (key !== null && tile !== null && e.pointerType === "touch" && !this.animating) {
      this.heldKey = "";
      this.holdTile(tile);
    }
  }

  /** The listeners that turn presses into picks, and keep a tap to one action (click.ts). */
  private wirePresses(): void {
    // On the window in the capture phase: a press is fresh before any handler acts on it, and an
    // eaten click reaches no handler, on whatever screen it lands.
    const taps = new TapGuard<unknown>();
    this.tapGuard = taps;
    const eat = (e: Event): void => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("pointerdown", (e) => taps.down(e.pointerType, this.clickScreen()), { capture: true });
    window.addEventListener("click", (e) => (taps.eatsClick(e.detail, this.clickScreen()) ? eat(e) : undefined), { capture: true });
    window.addEventListener("dblclick", (e) => (taps.eatsDoubleClick(e.detail, this.clickScreen()) ? eat(e) : undefined), { capture: true });
    // Click to pick (Joseph): pointer up over the row pressed picks it, even if the panel was rebuilt
    // in between (click.ts).
    // A modifier held (Ctrl-click opens the context menu on a Mac) picks nothing.
    // The same rule on the main menu (main menu spec MM21).
    for (const el of [this.root.panel, this.root.menu]) {
      el.addEventListener("pointerdown", (e) => this.onRowPointerDown(e));
      el.addEventListener("pointermove", (e) => this.tileMove(e));
      el.addEventListener("pointerup", (e) => this.onRowPointerUp(e));
      el.addEventListener("mousedown", (e) => this.onRowMouseDown(e), { capture: true });
      el.addEventListener("click", (e) => this.onRowClick(e), { capture: true });
      el.addEventListener("pointercancel", () => {
        this.clicks.cancel();
        this.releaseTile();
      });
    }
  }

  /** The player card's pointers: hover on the field and the board, a tap on a mark, a swipe on the card. */
  private wireMarkCard(): void {
    // A tap's compatibility mouseleave is not a hover's end (Decision 6): it closes nothing.
    const hover = (): boolean => hoverAllowed(this.inputMode, this.lastPointer);
    // Hover a mark for his player card; leaving the field closes it.
    this.root.canvas.addEventListener("mousemove", (e) => this.onFieldHover(e));
    this.root.canvas.addEventListener("mouseleave", (e) => {
      // Moving onto the card itself (it sits over the field) keeps it open.
      if (hover() && !(e.relatedTarget instanceof Node && this.root.markCard.contains(e.relatedTarget))) this.leaveMarkCard();
    });
    this.root.markCard.addEventListener("mouseleave", (e) => {
      if (hover() && e.relatedTarget !== this.root.canvas && e.relatedTarget !== this.board) this.leaveMarkCard();
    });
    this.board.addEventListener("mousemove", (e) => this.onBoardHover(e));
    this.board.addEventListener("mouseleave", (e) => {
      if (hover() && this.markCardHovered && !(e.relatedTarget instanceof Node && this.root.markCard.contains(e.relatedTarget))) this.leaveMarkCard();
    });
    // Stacked: tap a mark for his player card (Decision 10); a sideways swipe on the card pages it.
    this.root.canvas.addEventListener("pointerup", (e) => this.onFieldTap(e));
    this.root.markCard.addEventListener("pointerdown", (e) => (this.swipeFrom = this.pointOf(e)));
    this.root.markCard.addEventListener("pointerup", (e) => this.onCardSwipe(e));
    this.root.markCard.addEventListener("pointercancel", () => (this.swipeFrom = null));
    // A touch or pen tap outside the open card, the field and the board closes it, and what was tapped
    // still acts. Where it began is noted on the press (a swipe redraws the card before the release
    // gets here). The close waits for the bubble phase: its redraw replaces the button under the finger.
    let outside = false;
    const { canvas, markCard } = this.root;
    window.addEventListener(
      "pointerdown",
      (e) => {
        const at = e.target as Node | null;
        outside = e.pointerType !== "mouse" && this.markCard !== null && ![markCard, canvas, this.board].some((el) => el.contains(at));
      },
      { capture: true },
    );
    const close = (): void => {
      if (outside) this.closeMarkCard();
      outside = false;
    };
    window.addEventListener("pointerup", (e) => {
      // A pen may press as a mouse does: its click is lost if its button is replaced before it. So
      // the close waits for that click, unless the press already acted.
      if (e.pointerType !== "pen" || this.tapGuard?.acted() === true) close();
    });
    window.addEventListener("click", close);
    window.addEventListener("pointercancel", () => (outside = false));
  }

  /** opensOnPress, its press used up when it opens. */
  private opensOnPress(el: HTMLElement, open: () => void): void {
    opensOnPress(el, open, () => this.tapGuard?.spend());
  }

  /** The panel's and menu's pointer handlers (franchise screens' names): the same press and release as rowDown and rowUp. */
  private onRowPointerDown(e: PointerEvent): void {
    this.rowDown(e);
  }

  private onRowPointerUp(e: PointerEvent): void {
    this.rowUp(e);
  }

  /** The screen just opened when it is one with a move on it, and when. */
  private moveScreen: { readonly top: Overlay; readonly at: number } | null = null;
  /** Whether the press under way began on a move's row that was off. */
  private pressedOff = false;

  /**
   * A pointer on a row that makes a move: "early" too soon after its screen opened, when it is the
   * second tap of the one that opened it, else whether the row is on. Null for any other row.
   */
  private movePress(key: string): "early" | "on" | "off" | null {
    const m = this.moveScreen;
    if (m == null || this.top() !== m.top) return null;
    const row = this.screenModel()?.rows.find((r) => r.key === key);
    if (row === undefined || !MOVE_ROWS.has(row.action)) return null;
    return performance.now() - m.at < SECOND_PRESS_MS ? "early" : row.on ? "on" : "off";
  }

  /** Pointer up: the row pressed picks if the pointer is still on it (click.ts); a held tile lets go. */
  private rowUp(e: PointerEvent): void {
    const key = this.clicks.up(this.rowKeyAt(e), this.clickScreen(), e.button);
    this.releaseTile();
    // The row was off when the press began and has come on since: he pressed what it said then.
    if (key !== null && this.pressedOff === true && this.movePress(key) === "on") return;
    if (key === null || this.animating) return;
    this.rowPicked = true;
    this.tapGuard?.spend();
    this.pick(key);
  }

  /**
   * The click a browser sends after a press that has picked its row already: by touch it lands on
   * whatever the pick drew under the finger (a team in F4's list, picked unseen), so it goes no
   * further. Enter, Space and assistive tech click with no presses (detail 0) and always pass.
   */
  private onRowClick(e: MouseEvent): void {
    if (this.rowPicked && e.detail >= 1) e.stopPropagation();
  }

  /**
   * The mousedown a browser makes up after a tap that has picked its row (a mouse's own comes before
   * its release): it lands on the next screen and would take the focus that screen has just placed.
   */
  private onRowMouseDown(e: MouseEvent): void {
    if (this.rowPicked) e.preventDefault();
  }
  /** Whether the press since the last pointer down picked a row (onRowClick, onRowMouseDown). */
  private rowPicked = false;

  /** A finger moving over the sheet: the hold follows it from tile to tile; off the tiles it lets go (release there picks nothing). */
  private tileMove(e: PointerEvent): void {
    // The main menu: a finger that slides off the row it holds lets go of it (release there picks nothing).
    if (this.menuHeld != null && e.pointerType === "touch" && this.rowKeyAt(e) !== this.menuHeld) this.releaseMenuRow();
    if (this.heldKey === null || e.pointerType !== "touch") return;
    const b = this.tileAt(e);
    if (b === null) {
      if (this.heldKey === "") return;
      this.heldKey = "";
      for (const x of this.root.panel.querySelectorAll<HTMLElement>(".tiles .held")) x.classList.remove("held");
      this.renderStatus();
      return;
    }
    this.holdTile(b);
  }

  private holdTile(b: HTMLElement): void {
    const key = b.dataset["key"] ?? "";
    if (key === this.heldKey) return;
    for (const x of this.root.panel.querySelectorAll<HTMLElement>(".tiles .held")) x.classList.remove("held");
    this.heldKey = key;
    b.classList.add("held");
    if (!this.touchHintSeen) {
      this.touchHintSeen = true;
      saveTouchHintSeen();
    }
    // The desktop hover's path (cardGrid's take): the highlight, the armed preview, the status.
    this.highlight = Number(b.dataset["i"] ?? "0");
    this.previewArmed = true;
    // A stale status (the Speed button's "Animation speed: 2x", say) would mask the held tile's note.
    this.status = "";
    this.markHighlight();
    this.updatePreview();
    this.renderStatus();
  }

  /**
   * A finger down on a main menu row (touch mode, clipboard spec CL11): the highlight and its marker
   * arrow, hidden at rest in touch mode, show on that row (.holding on its rows group) until the
   * finger lifts or slides off. The highlight jumps there (no slide under a finger). Other menus keep
   * no resting or held highlight in touch mode.
   */
  private holdMenuRow(key: string): void {
    const b = this.root.menu.querySelector<HTMLElement>(`.clip-sheet button[data-key="${key}"]`);
    if (b === null || !b.classList.contains("row")) return;
    this.menuHeld = key;
    this.highlight = Number(b.dataset["i"] ?? "0");
    b.parentElement?.classList.add("holding");
    this.markHighlight();
    // The status follows the highlight (an off row's reason), as a hover's does.
    this.renderStatus();
  }

  /** The finger lifted, slid off or was taken away: the main menu's row is no longer held. */
  private releaseMenuRow(): void {
    if (this.menuHeld == null) return;
    this.menuHeld = null;
    for (const x of this.root.menu.querySelectorAll<HTMLElement>(".rows.holding")) x.classList.remove("holding");
  }

  /** The finger lifted or was taken away: no tile is held, and no main menu row (releaseMenuRow). */
  private releaseTile(): void {
    this.releaseMenuRow();
    if (this.heldKey == null) return;
    this.heldKey = null;
    for (const x of this.root.panel.querySelectorAll<HTMLElement>(".tiles .held")) x.classList.remove("held");
    this.renderStatus();
  }

  /** The marks inside the stacked field's visible window, in canvas px. */
  private phoneMarks(): { id: string; x: number; y: number }[] {
    const win = this.phoneWin;
    if (win === null) return [];
    const top = this.layoutNow.field.top;
    return this.animator.marks().filter((m) => top + m.y >= win.top && top + m.y <= win.bottom);
  }

  /** Stacked: a tap on a mark opens his player card (the M key's touch path); a tap on empty field does nothing. */
  private onFieldTap(e: PointerEvent): void {
    if (!this.phone() || uiMode(this.game) !== "game" || e.button !== 0 || this.whyOpen() !== null) return;
    // A tap that skipped the intro lifts over the field: it opens nothing.
    if (this.tapGuard?.acted() === true) return;
    const rect = this.rectOf(this.root.canvas);
    const p = this.pointOf(e);
    const hit = markAt(this.phoneMarks(), p.x - rect.left, p.y - rect.top, this.layoutNow.markPx);
    // The standout plate opens his card, as a tap on his mark does (C1).
    const id = hit?.id ?? plateAt(this.animator.plate?.() ?? null, p.x - rect.left, p.y - rect.top);
    if (id === null) return;
    this.tapGuard?.spend();
    this.openMarkCard(id);
    this.markCardHovered = false;
  }

  /** The player card's Previous and Next (Left and Right): the marks on the field in turn. */
  private stepMarkCard(d: number): void {
    const marks = (this.phone() ? this.phoneMarks() : this.animator.marks()).map((m) => m.id);
    if (marks.length === 0) return;
    const i = marks.indexOf(this.markCard ?? "");
    this.openMarkCard(marks[(((i < 0 ? 0 : i + d) % marks.length) + marks.length) % marks.length] as string);
    this.markCardHovered = false;
  }

  private onCardSwipe(e: PointerEvent): void {
    const from = this.swipeFrom;
    this.swipeFrom = null;
    if (from === null || !this.phone() || this.markCard === null) return;
    // The system's back-gesture zone is window px (32), so in layout px it is 32 / k.
    const d = swipePage(from, this.pointOf(e), this.pageNow().width, PHONE.edgeSwipe / this.pageK());
    if (d === 0) return;
    this.tapGuard?.spend();
    this.stepMarkCard(d);
  }

  /**
   * The camera the stacked field draws at: the board's while the calling screen shows it, and
   * through the snap and the return the eased blend of the two (Decision 2). Null: the play's own.
   */
  private phoneCamera(): number | null {
    if (!this.phone()) return null;
    const tw = this.phoneTween;
    if (tw !== null) {
      // To the play or to replay mode: the animator's own camera (the play's, or followCamera at the playhead).
      const to = tw.to === "board" ? this.boardCanvasCamera() : this.animator.rawCamera();
      return to === null ? null : lerp(tw.from.camera, to, tw.f);
    }
    return this.phoneScreen === "calling" ? this.boardCanvasCamera() : null;
  }

  /**
   * Short (Chunk 3 rulings, R12): the board is the play's field, so its camera is the play's. The last
   * play's frame (the whistle frame) keeps the animator's own camera, the one the play ended on
   * (followCamera); previews and lineups take the play's camera at the set, the line of scrimmage
   * losFromTop down the whole column with no deepest-mark move; the coin toss keeps tossCamera. So the
   * camera doesn't change at the snap or the return. Null: the animator's own.
   */
  private shortBoardCamera(): number | null {
    const f = this.animator.shown();
    const t = this.templates;
    const g = this.game;
    const s = this.layoutNow.s;
    if (f === null || t === null || g === null || !(s > 0)) return null;
    const yards = this.layoutNow.field.height / s;
    if (g.state === null) return tossCamera(yards);
    const rec = this.animator.replayRecord?.() ?? null;
    if (rec !== null && f.tl === rec.tl) return null;
    return cameraAt(f.tl.los, yards, t.field.losFromTop);
  }

  /**
   * The board's camera on the stacked canvas: boardCamera for the frame shown, in the board's window
   * (the coin toss: the 50 at 40% of it), moved to the canvas's top.
   */
  private boardCanvasCamera(): number | null {
    if (this.short()) return this.shortBoardCamera();
    const canvas = this.phoneCanvas();
    const s = this.layoutNow.s;
    const board = this.boardWindow();
    const f = this.animator.shown();
    const t = this.templates;
    const g = this.game;
    if (canvas === null || board === null || f === null || t === null || g === null || s <= 0) return null;
    const yards = (board.bottom - board.top) / s;
    const own = g.framePossession === null || g.framePossession === g.human ? "O" : "X";
    // The last play's frame (the whistle frame) follows the ball as the live play did, at the board's
    // own visible yards (Layout, Stacked: "followCamera for the whistle frame"; scrub spec decision 4);
    // previews and lineups keep boardCamera, the toss tossCamera.
    const rec = this.animator.replayRecord?.() ?? null;
    // R16: the whistle frame follows a respotted ball; the board's own camera (lineups, previews)
    // keeps the line of scrimmage a yard inside the board with its down tag on it.
    // The tag is drawn at the phone's capped label size (frameOpts, PH4), so its reach is too.
    const cam =
      g.state === null
        ? tossCamera(yards)
        : rec !== null && f.tl === rec.tl
          ? followCamera(f.tl, f.t, yards, t.field.losFromTop, t.field.panEdgeYards, { ms: DUR.snap, reduced: this.reducedMotion() })
          : stackedBoardCamera(boardCamera(f.tl.los, yards, ownLinedUpYs(f.tl, f.t, own), own, t.field.losFromTop), f.tl.los, yards, s, downTagReachPx(Math.min(this.settings.textSize / 100, PHONE.labelTextCap)));
    return canvasCamera(cam, board.top, canvas.top, s);
  }

  /** The stacked board's window: under the Why sheet it is as low as the board may be, and the sheet has the rest. */
  private boardWindow(): Span | null {
    const board = this.phoneFit?.board ?? null;
    return board === null || this.phoneGeo === null || this.whyOpen() === null ? board : { top: board.top, bottom: Math.min(board.bottom, Math.ceil(board.top + PHONE.boardMinYards * this.phoneGeo.s)) };
  }

  /** Where the phone field's visible window goes on the current screen; null: the field is hidden. Short: the whole field column on both screens. */
  private phoneTarget(): Span | null {
    const canvas = this.phoneCanvas();
    if (canvas === null) return null;
    if (this.phoneScreen === "play") return this.stacked() && this.phoneGeo !== null ? this.phoneGeo.play : canvas;
    // Replay mode: the field under the strip, over the scrub panel (stacked); short, the whole column.
    if (this.phoneScreen === "replay") return this.stacked() ? (this.replayWin ?? this.phoneGeo?.play ?? canvas) : canvas;
    // Short: the whole column on the calling screen too, whether or not fitPhone has run yet, so the field never hides.
    if (this.phoneScreen === "calling") return this.short() ? canvas : this.boardWindow();
    return null;
  }

  /**
   * Places the stacked field for the screen now: the board's window on the calling screen, the play's
   * under the "This play" lines. A switch between the two moves the window's edges and the camera
   * together over dur.snap on ease.standard (the snap and the return); reduced motion cuts. With no
   * board the field is hidden on the calling screen and fades in at the snap (Without the board).
   * Short: the window is the whole field column on both screens and the board's camera is the play's
   * (R12), so nothing on the field moves at the snap or the return; the side column swaps in one frame
   * and fades in (Layout, Short).
   */
  private placePhoneField(): void {
    const c = this.root.canvas;
    const frame = this.fieldFrame;
    const canvas = this.phoneCanvas();
    if (canvas === null || !this.phone()) {
      this.stopPhoneTween();
      this.phoneScreen = null;
      this.phoneWin = null;
      c.style.top = "";
      c.style.clipPath = "";
      if (frame !== undefined) frame.hidden = true;
      return;
    }
    const inGame = uiMode(this.game) === "game" && this.stack[0]?.id === "game";
    const played = gameScreen({ inGame, animating: this.animating || this.autoAdvancing });
    const screen = played === "calling" && this.replay != null ? "replay" : played;
    const before = this.phoneScreen;
    // Into or out of replay mode: the window and camera on screen just before the switch (the
    // animator's camera has already moved to the replay, or back to the resting frame).
    const switchFrom = this.replaySwitchFrom;
    this.replaySwitchFrom = null;
    const camBefore = switchFrom?.camera ?? this.animator.cameraY();
    this.phoneScreen = screen;
    c.style.top = `${canvas.top}px`;
    const now = performance.now();
    const still = this.reducedMotion();
    // The return's rise and the misfire guard come from one answer, made from the fit fitPhone just
    // made for this calling screen: the guard runs from the switch until rowGuardMs after the sheet
    // starts to fade in (gap ruling 5), and the sheet rises then.
    if (screen === "calling" && before !== "calling") {
      // Short: the field doesn't shrink back, so the side column fades in at once (the "rise-now" form).
      // Done in replay mode returns as the play does: the field's edges move back, then the rest rises in.
      const ret = callingReturn(now, { fromPlay: before === "play" || before === "replay", still, withBoard: this.stacked() && this.phoneFit?.board != null, snapMs: DUR.snap });
      this.callingAt = ret.appearsAt;
      if (ret.rise !== null) {
        this.root.panel.querySelector<HTMLElement>(".phone-last")?.classList.add(ret.rise);
        this.root.panel.querySelector<HTMLElement>(".phone-call")?.classList.add(ret.rise, "rise-2");
      }
    }
    if (screen === "play" && before === "calling") this.routeFadeAt = still ? null : now;
    const target = this.phoneTarget();
    if (target === null) {
      this.stopPhoneTween();
      this.phoneWin = null;
      c.style.visibility = "hidden";
      if (frame !== undefined) frame.hidden = true;
      return;
    }
    const wasHidden = c.style.visibility === "hidden";
    c.style.visibility = "";
    // The 1 px hairlines are the stacked field's top and bottom edges; the short field is a full-height column.
    if (frame !== undefined) frame.hidden = !this.stacked();
    // Without the board (fit step 5): the field fades in at the snap, and into replay mode the same way.
    if (wasHidden && (screen === "play" || screen === "replay") && !still) restartAnimation(c, "screen-in");
    const from = switchFrom?.win ?? this.phoneWin;
    // Short has no tween: the window is the whole column on both screens and the camera is the same
    // on either side of the snap and the return (Chunk 3 rulings, R12).
    if (this.stacked() && before !== null && before !== screen && from !== null && !still && screen !== null) {
      this.stopPhoneTween();
      this.phoneTween = { from: { win: from, camera: camBefore }, to: screen === "calling" ? "board" : screen, t0: now, f: 0, raf: 0 };
      this.stepPhoneTween();
      return;
    }
    if (this.phoneTween === null) {
      this.applyPhoneWin(target);
      this.animator.redraw();
    }
  }

  private stepPhoneTween(): void {
    const tw = this.phoneTween;
    const target = this.phoneTarget();
    if (tw === null) return;
    if (target === null) {
      this.stopPhoneTween();
      return;
    }
    const lin = Math.min(1, (performance.now() - tw.t0) / DUR.snap);
    tw.f = ease(EASE.standard, lin);
    this.applyPhoneWin(lerpSpan(tw.from.win, target, tw.f));
    if (lin >= 1) {
      this.phoneTween = null;
      this.applyPhoneWin(target);
    } else tw.raf = requestAnimationFrame(() => this.stepPhoneTween());
    this.animator.redraw();
  }

  private stopPhoneTween(): void {
    // `!= null`: an App made without its constructor (the test harness) has no tween field at all.
    if (this.phoneTween != null) cancelAnimationFrame(this.phoneTween.raf);
    this.phoneTween = null;
  }

  /** The field's visible window: the canvas clipped to it, the hairlines on its edges. */
  private applyPhoneWin(win: Span): void {
    const c = this.phoneCanvas();
    if (c === null) return;
    this.phoneWin = win;
    this.root.canvas.style.clipPath = `inset(${Math.max(0, win.top - c.top)}px 0 ${Math.max(0, c.bottom - win.bottom)}px 0)`;
    const frame = this.fieldFrame;
    if (frame !== undefined) {
      frame.style.top = `${win.top}px`;
      frame.style.height = `${Math.max(0, win.bottom - win.top)}px`;
    }
  }

  /** The routes on the stacked field: full strength on the board, dropping to the play's over dur.fast at the snap. */
  private phoneRouteAlpha(base: number): number {
    if (this.phoneScreen === "calling" || this.phoneTween?.to === "board") return BOARD_ROUTE_ALPHA;
    const at = this.routeFadeAt;
    if (at === null) return base;
    const f = Math.min(1, (performance.now() - at) / DUR.fast);
    if (f >= 1) this.routeFadeAt = null;
    return lerp(BOARD_ROUTE_ALPHA, base, f);
  }

  /**
   * The stacked calling screen's fit (Layout, Stacked), on the built panel: the tiles paired by width
   * (PH10), then the fit steps in order on the measured Last play line until the board is 19 yards
   * tall, or no board (PH8). The coin toss's stage goes on the field the first time it shows. Short
   * mode pairs the tiles the same way, then runs its own fit steps in the side column (fitShort).
   */
  private fitPhone(): void {
    const geo = this.phoneGeo;
    const panel = this.root.panel;
    const g = this.game;
    if (!this.phone()) return;
    const sheet = panel.querySelector<HTMLElement>(".phone-call");
    // Replay mode keeps the calling screen's last fit (the board's window it returns to); Done fits again.
    if (g === null || sheet === null || panel.hidden || this.top()?.id !== "game" || this.animating || this.autoAdvancing || this.replay != null) return;
    const ts = this.settings.textSize / 100;
    const tiles = sheet.querySelector<HTMLElement>(".tiles");
    const last = panel.querySelector<HTMLElement>(".phone-last");
    const tracker = panel.querySelector<HTMLElement>(".phone-tracker");
    // The note line's height is set here, with this screen's status in its cell, and holds until the
    // next fit: a status that changes later (a hold clears it, "Working...") never moves the tiles
    // under a finger.
    const note = sheet.querySelector<HTMLElement>(".note-line");
    const noteStatus = note?.querySelector<HTMLElement>(".status") ?? null;
    const holdNote = (): void => {
      if (note === null || noteStatus === null) return;
      this.writeStatus(noteStatus);
      note.style.height = "";
      const nh = note.offsetHeight;
      if (typeof nh === "number" && nh > 0) note.style.height = `${nh}px`;
    };
    holdNote();
    // The sheet's own top, without the return's 8 px rise: the panel runs to the window's bottom and
    // the sheet is docked at its bottom.
    const sheetTop = (): number => {
      const hgt = sheet.offsetHeight;
      return typeof hgt === "number" ? this.rectOf(panel).bottom - hgt : this.rectOf(sheet).top;
    };
    const home = tiles?.classList.contains("home-tiles") === true;
    if (tiles !== null && home) {
      this.fitHomeTiles(g, sheet, tiles, ts, last);
      // A tight sheet has a tighter note line.
      holdNote();
    } else if (tiles !== null) {
      const list = [...tiles.querySelectorAll<HTMLElement>(":scope > button[data-key]")];
      // Decision 5: three tiles per line from 600 px of the sheet's own inner width (the tiles' box,
      // inside the sheet's insets and padding), set before the pairing is measured.
      const inner = tiles.clientWidth;
      tiles.classList.toggle("three", typeof inner === "number" && tileColumns(inner) === 3);
      tiles.classList.toggle("scrolls", ts > PHONE.maxBoardText);
      tiles.classList.remove("reach");
      sheet.classList.remove("note-off");
      // PH10 as amended (R3): each tile measured in a shared cell, label and personnel line on one line each.
      for (const b of list) b.classList.remove("wide");
      tiles.classList.add("measuring");
      const measures: TileMeasure[] = list.map((b) => {
        const label = b.querySelector<HTMLElement>(".label");
        const personnel = b.querySelector<HTMLElement>(".tile-sub.personnel");
        const reason = b.querySelector<HTMLElement>(".tile-sub.reason");
        const lineH = reason === null ? 0 : parseFloat(getComputedStyle(reason).lineHeight);
        return {
          label: label?.scrollWidth ?? 0,
          room: label?.clientWidth ?? 0,
          ...(personnel === null ? {} : { personnel: personnel.scrollWidth }),
          ...(reason === null || !(lineH > 0) ? {} : { reasonLines: Math.round(this.rectOf(reason).height / lineH) }),
        };
      });
      tiles.classList.remove("measuring");
      const spans = tileSpans(measures, ts);
      list.forEach((b, i) => b.classList.toggle("wide", spans[i] === true));
      // Reach (R3; PH11 restated): a tile's top above the reach line drops the tiles to 44 px.
      if (geo !== null && ts <= PHONE.maxBoardText && list.length > 0) {
        if (last !== null) last.dataset["form"] = "hidden";
        const sheetBox = this.rectOf(sheet);
        const top = sheetTop() + Math.min(...list.map((b) => this.rectOf(b).top - sheetBox.top));
        tiles.classList.toggle("reach", top < reachLine(geo.height));
      }
    }
    const height = (form: string): number => {
      if (last === null) return 0;
      last.dataset["form"] = form;
      return this.rectOf(last).height;
    };
    if (geo === null) this.fitShort(g, panel, sheet, home ? null : tiles, last, height);
    else this.fitStacked(g, geo, panel, last, tracker, ts, sheetTop, height);
    // A sheet that scrolls takes the finger's drag on Home's tiles too.
    if (home) {
      tiles?.classList.toggle("drags", sheet.scrollHeight > sheet.clientHeight + 1);
      this.fitCoach(sheet);
    }
    const strip = panel.querySelector<HTMLElement>(".phone-strip");
    if (strip !== null) fitStrip(strip);
    // The coin toss stage: the field from the first frame, no lines on it (Every screen, Coin toss stage).
    if (g.state === null && this.tossFor !== g) {
      this.tossFor = g;
      this.animator.idle({ ...this.sceneFor("home", 50, null), lines: false }, false, false);
    }
  }

  /**
   * The tiles of Home, the try and Continue: never under 48 px, so no reach step (FS-19), and the picks' places
   * as tall as the tallest pick from the start. `.tight`: where the board would go, or in the side column, the
   * clock's line takes the breadcrumb's place and the coordinator goes (the Why sheet has both).
   */
  private fitHomeTiles(g: GameView, sheet: HTMLElement, tiles: HTMLElement, ts: number, last: HTMLElement | null): void {
    const big = ts > PHONE.maxBoardText;
    const inner = tiles.clientWidth;
    const columns = big ? 1 : typeof inner === "number" ? tileColumns(inner) : 2;
    tiles.classList.toggle("three", columns === 3);
    tiles.classList.toggle("scrolls", big);
    for (const b of tiles.querySelectorAll<HTMLElement>(":scope > *")) b.classList.toggle("wide", big);
    sheet.classList.remove("note-off", "tight", "big");
    fitCoachLine(sheet.querySelector<HTMLElement>(".home-who"));
    if (typeof inner === "number" && g.request !== null && this.ui !== null) {
      const cell = tileCell(inner, columns, ts);
      tiles.style.setProperty("--tile-pad", `${cell.pad}px`);
      tiles.style.setProperty("--cols", String(columns));
      if (this.phoneAdvice(g) === "home") tiles.style.setProperty("--pick-h", `${this.pickHeight(g.request, tiles, cell.width, ts)}px`);
    }
    for (const n of tiles.querySelectorAll<HTMLElement>(".pick-note:not(.place)")) {
      n.classList.remove("short");
      const full = n.querySelector<HTMLElement>(".pick-room");
      n.classList.add("measuring");
      const over = full !== null && full.scrollWidth > n.clientWidth;
      n.classList.remove("measuring");
      n.classList.toggle("short", over);
    }
    // Where the advised row's words would make its line of tiles taller, they keep that room from the start.
    tiles.classList.remove("roomy");
    const plain = tiles.offsetHeight;
    tiles.classList.add("roomy");
    const roomy = tiles.offsetHeight > plain;
    tiles.classList.toggle("roomy", roomy);
    // A held tile's heavier label may take a line more: its room is there before the finger is.
    for (const b of tiles.querySelectorAll<HTMLElement>("button")) {
      b.style.minHeight = "";
      const was = b.classList.contains("held");
      b.classList.remove("held");
      const { height } = this.rectOf(b);
      b.classList.add("held");
      tiles.classList.add("roomy");
      const held = this.rectOf(b).height;
      b.classList.toggle("held", was);
      tiles.classList.toggle("roomy", roomy);
      if (held > height) b.style.minHeight = `${held}px`;
    }
    const geo = this.phoneGeo;
    if (last !== null) last.dataset["form"] = "hidden";
    // Measured with all that may come in the breadcrumb's line, so the advice changes nothing here.
    const room = this.stacked() && geo !== null ? geo.height - geo.stripBottom - PHONE.boardMinYards * geo.s : 0;
    sheet.classList.add("sizing");
    const tight = big || sheet.scrollHeight > room;
    sheet.classList.remove("sizing");
    sheet.classList.toggle("tight", tight);
    sheet.classList.toggle("big", big);
  }

  /** The coordinator's line shows in a tight sheet only where it takes no more height (the Why sheet has it too). */
  private fitCoach(sheet: HTMLElement): void {
    const coach = sheet.querySelector<HTMLElement>(".home-coach");
    const top = sheet.querySelector<HTMLElement>(".home-top");
    const crumbs = sheet.querySelector<HTMLElement>(".crumbs");
    if (coach === null || top === null || crumbs === null || !sheet.classList.contains("tight")) return;
    coach.hidden = true;
    const without = top.offsetHeight;
    coach.hidden = false;
    coach.hidden = top.offsetHeight > without || this.rectOf(coach).top < this.rectOf(crumbs).bottom - 1;
  }

  /** The height of the tallest pick this request can have, in a cell this wide. */
  private pickHeight(request: DecisionRequest, tiles: HTMLElement, width: number, ts: number): number {
    const words = pickWords(request, this.menuData(), this.ui?.presetPackage ?? {});
    const key = JSON.stringify([width, ts, this.tileKeyless, document.fonts?.status, words]);
    if (this.pickRoom?.key === key) return this.pickRoom.height;
    const tries = words.map(({ title, sub }) => h("div", { class: "row two-part held home-sizer", "aria-hidden": "true" }, h("span", { class: "key" }, "1"), h("span", { class: "label" }, title), h("span", { class: "tile-sub" }, sub)));
    for (const t of tries) t.style.width = `${width}px`;
    tiles.append(...tries);
    const height = Math.ceil(Math.max(0, ...tries.map((t) => this.rectOf(t).height)));
    for (const t of tries) t.remove();
    this.pickRoom = { key, height };
    return height;
  }

  /** The stacked fit steps on the measured Last play line and tracker (Layout, Stacked; PH8). */
  private fitStacked(g: GameView, geo: StackedGeometry, panel: HTMLElement, last: HTMLElement | null, tracker: HTMLElement | null, ts: number, sheetTop: () => number, height: (form: string) => number): void {
    const heights = { full: height("full"), ...(this.summaryOf(g) === null ? {} : { line: height("line") }) };
    height("hidden");
    const gone = this.callHold(g, `${geo.width}|${geo.height}|${ts}`);
    const fitted = (): StackedFit => {
      const trackerHeight = tracker === null ? undefined : this.rectOf(tracker).height;
      return stackedFit({ stripBottom: geo.stripBottom, sheetTop: sheetTop(), s: geo.s, textScale: ts, heights, hasTracker: tracker !== null, ...(trackerHeight !== undefined && trackerHeight > 0 ? { trackerHeight } : {}), gone });
    };
    if (tracker !== null) {
      tracker.hidden = false;
      tracker.classList.toggle("no-line", gone.driveLine);
    }
    let fit = fitted();
    // The track and its drive line don't both fit: the drive line goes first, then the track (step 1).
    const line = tracker?.querySelector(".drive-line") ?? null;
    if (tracker !== null && !fit.tracker && line !== null && !gone.driveLine) {
      tracker.classList.add("no-line");
      fit = fitted();
    }
    if (last !== null) last.dataset["form"] = fit.lastPlay;
    if (tracker !== null) tracker.hidden = !fit.tracker;
    panel.classList.toggle("phone-last-hidden", fit.lastPlay === "hidden");
    this.phoneFit = fit;
    this.noteGone({ driveLine: line !== null && tracker?.classList.contains("no-line") === true, tracker: tracker !== null && !fit.tracker, last: fit.lastPlay !== "full", board: fit.board === null });
  }

  /** What this call's fits have taken away so far (phone.ts CallHold); nothing for a new call, a new window or a new text size. */
  private callHold(g: GameView, window: string): CallHold {
    const held = this.callGone;
    if (held?.request !== g.request || held.window !== window) this.callGone = { request: g.request, window, gone: NOTHING_GONE };
    return this.callGone?.gone ?? NOTHING_GONE;
  }

  private noteGone(now: CallHold): void {
    if (this.callGone == null) return;
    const was = this.callGone.gone;
    this.callGone = { ...this.callGone, gone: { driveLine: was.driveLine || now.driveLine, tracker: was.tracker || now.tracker, last: was.last || now.last, board: was.board || now.board } };
  }
  private callGone: { readonly request: unknown; readonly window: string; readonly gone: CallHold } | null = null;

  /**
   * The short fit steps (Layout, Short; Chunk 3 rulings, R10), measured in the side column: the Last
   * play line (one form since C5), then, while the column's content runs past its bottom, in order: the
   * line becomes the strip's Last play button, the note line hides, the tiles drop to 44 px with 4 px gaps, the sheet scrolls inside
   * itself. The board is the whole field column; there is no tracker line.
   */
  private fitShort(g: GameView, panel: HTMLElement, sheet: HTMLElement, tiles: HTMLElement | null, last: HTMLElement | null, height: (form: string) => number): void {
    const geo = this.shortGeo;
    if (geo == null) return;
    // The breadcrumb's cell holds the status once the note line hides (step 2): measured with every
    // status it can show on this menu (.crumb-cand), then held at that height (PH10).
    const cell = sheet.querySelector<HTMLElement>(".crumb-cell");
    if (cell !== null) cell.style.height = "";
    // The line has one form since C5: the label and the short result.
    const lastH = height("full");
    const line = this.summaryOf(g) === null ? {} : { line: height("line") };
    height("hidden");
    // The sheet's own height (it fills the column's bottom when it is shorter), so measured unstretched.
    const sheetH = (note: boolean, compact: boolean): number => {
      sheet.classList.toggle("note-off", !note);
      tiles?.classList.toggle("reach", compact);
      panel.classList.add("short-measuring");
      const hgt = this.rectOf(sheet).height;
      panel.classList.remove("short-measuring");
      return hgt;
    };
    const fit = shortFit({ room: geo.height - geo.stripBottom, last: lastH, ...line, sheet: sheetH, lastGone: this.callHold(g, `${geo.width}|${geo.height}|${this.settings.textSize}`).last });
    sheet.classList.toggle("note-off", !fit.note);
    tiles?.classList.toggle("reach", fit.compact);
    if (cell !== null && !fit.note) {
      const ch = cell.offsetHeight;
      if (typeof ch === "number" && ch > 0) cell.style.height = `${ch}px`;
    }
    if (last !== null) last.dataset["form"] = fit.lastPlay;
    panel.classList.toggle("phone-last-hidden", fit.lastPlay === "hidden");
    this.phoneFit = { step: fit.step, tracker: false, lastPlay: fit.lastPlay, board: geo.field };
    this.noteGone({ ...NOTHING_GONE, last: fit.lastPlay !== "full" });
  }

  /**
   * The stacked calling screen (Layout, Stacked): the strip, the tracker line, the Last play line, the
   * board's gap, the docked call sheet. Short (Layout, Short), in the side column: the strip, the Last
   * play line and the call sheet filling the rest; no tracker line (it is in the Last play sheet). The
   * matchup strip goes between the Last play line and the sheet once it is built (Chunk 3 rulings, R6:
   * not built on any branch, so hidden, with no space held and no fit step).
   */
  private phoneGamePanel(g: GameView, s: GameState | null): HTMLElement[] {
    const now = performance.now();
    const still = this.reducedMotion();
    const short = this.short();
    const onField = s !== null && (s.phase === "scrimmage" || s.phase === "kickoff" || s.phase === "try");
    // The tracker's line; from a quarter's end to the next snap the line score takes it (gap ruling 3).
    const tracker = !onField || s === null || short ? null : g.periodEnd != null ? h("div", { class: "phone-tracker phone-ls-line" }, this.phoneLineScore(g, now, still)) : h("div", { class: "phone-tracker" }, this.driveTracker(g, s, now, still));
    const out: HTMLElement[] = [];
    if (g.menu !== null && g.request !== null && !this.animating) {
      const m = g.menu;
      const crumbs = breadcrumb(m, this.menuData());
      const req = g.request;
      const here = this.phoneAdvice(g);
      const heading = here === "home" && this.home?.choice(g, req) === true ? choiceTitle(s?.down ?? 0) : menuTitle(m);
      const crumbLine = h("h2", { class: "section-label crumbs" }, crumbs === "" ? heading : `${heading}, ${crumbs}`);
      // Short, once the note line hides (fit step 2): the status takes the breadcrumb's place while it
      // shows, in one cell, so the tiles under it don't move (renderNoteLine).
      // Every status the cell can show on this menu sits in it too, unseen, so it is as tall as the
      // tallest from the fit on and no tile moves when one shows (PH10).
      const cands = short ? this.crumbStatusTexts(g, m).map((t) => h("p", { class: "crumb-cand", "aria-hidden": "true" }, ...this.noteNodes(g, t))) : [];
      const crumbCell = short ? h("div", { class: "crumb-cell" }, crumbLine, h("p", { class: "crumb-status", "aria-hidden": "true" }), ...cands) : crumbLine;
      out.push(here === null ? crumbCell : this.phoneAdviceTop(g, here, crumbCell));
      if (req.kind === "continue") out.push(h("p", { class: "lineup" }, continueText(req.about, this.textCtx(g))));
      if (req.kind === "challenge") out.push(h("p", { class: "lineup" }, `Close call: ${req.closeCall.question} ${req.challengesLeft} challenge${req.challengesLeft === 1 ? "" : "s"} left; ${req.failedCostsTimeout ? `a failed challenge costs a timeout (${req.timeoutsLeft} left)` : "a failed challenge costs nothing"}.`));
      const list = menuRows(m, this.menuData(), this.menuExtra(g)).map((r: Row) => (r.on ? r : { ...r, reason: r.reasonText ?? reasonText(r.reason) }));
      // A tile's bottom line is the personnel line (formation and package tiles) or the off reason (R3);
      // any other row note moves to the note line (DESIGN.md Call tiles).
      const kind = cardKind(current(m));
      const tileRows = kind === "formation" || kind === "package" ? this.withPersonnel(m, list) : here === "home" ? list.map((r) => fixedRow(r)) : list.map((r) => (r.pick === undefined ? withoutNote(r) : r));
      const tiles = this.rowsGroup(heading, tileRows, m, true);
      tiles.classList.add("tiles");
      if (here !== null) tiles.classList.add("home-tiles");
      if (here === "home") {
        const picks = this.home?.picks(g, req) ?? [];
        const tileOf = (key: string): HTMLElement | null => tiles.querySelector<HTMLElement>(`button[data-key="${key}"]`);
        for (const p of picks) {
          const b = tileOf(p.key);
          if (b !== null) fillPickTile(b, p);
        }
        const kids = [...tiles.children];
        kids.splice(kids.findIndex((e) => e === tileOf("4")), 0, ...emptySlots(picks.length, this.home?.line(g, req, "") ?? ""));
        tiles.replaceChildren(...kids);
      }
      // A first screen's Esc row ("Menu") is the strip's Menu button on a phone; Back rows stay tiles. The
      // others keep their places in the whole list, which the highlight, the board and the notes go by.
      if (isFirstScreen(m)) tiles.querySelector('button[data-key="Esc"]')?.remove();
      if (this.tileKeyless === true) tiles.classList.add("keyless");
      out.push(tiles);
      if (current(m) === "offense.clock" && req.kind === "offenseCall") out.push(h("p", { class: "soft" }, `Clock ${req.clockRunning ? "running" : "stopped"}. Tempo: ${tempoText(req.tempo)} (resets each drive).`));
    }
    // Read where the Last play line, whose name says it, is hidden (styles.css); the drawn one is the note line's.
    const qb = this.qbLine(g);
    if (qb !== null) out.push(h("p", { class: "visually-hidden qb-copy" }, qb));
    out.push(this.noteLine(g));
    const last = this.phoneLastPlay(g);
    // The return's rise (the Last play line and the sheet, 40 ms apart) is set in placePhoneField,
    // after fitPhone, from the same fit as the misfire guard.
    const sheet = h("section", { class: "ov-menu sheet phone-call", "aria-label": "Your call" }, ...out);
    return [this.phoneStrip(g, s, true), tracker, last, short ? null : h("div", { class: "board-gap", "aria-hidden": "true" }), sheet].filter((x): x is HTMLElement => x !== null);
  }

  /** The breadcrumb's line where there is advice: the coordinator, the Why button (not for the clock) and the clock's line. */
  private phoneAdviceTop(g: GameView, here: "home" | "try" | "clock", crumbs: HTMLElement): HTMLElement {
    const s = g.state;
    return phoneTop({
      crumbs,
      coach: here === "home" ? (this.home?.coach(g, g.request) ?? null) : null,
      clock: here === "try" ? null : (this.home?.clock(g, g.request) ?? null),
      clockSoon: here !== "try" && s !== null && clockSoon(s),
      choice: here === "home" && g.request !== null && canKick(g.request) ? choiceTitle(s?.down ?? 0) : null,
      ask: this.whyPicks(g).length === 0 ? null : this.askButton(),
      askRoom: here !== "clock",
    });
  }

  /**
   * The situation strip (Layout, Stacked): your side glyph, the down, the spot, the side words; on the
   * calling screen, the Menu button on first screens and (fit step 4) the Last play button. The same
   * down line on the play screen, where "This play (auto)" replaces the side words under auto-advance.
   */
  private phoneStrip(g: GameView, s: GameState | null, calling: boolean): HTMLElement {
    const strip = h("section", { class: "phone-strip", "aria-label": "Situation" });
    if (s === null) strip.append(h("div", { class: "sit-down" }, h("span", { class: "sit-dd" }, "Coin toss")));
    else {
      const now = performance.now();
      const ownMark = (g.framePossession ?? s.possession) === g.human ? "O" : "X";
      const sit = situationText(s, g.human);
      const at = sit.indexOf(" at ");
      const dd = at < 0 ? sit : sit.slice(0, at);
      const down = h("div", { class: "sit-down" }, h("span", { class: "sit-dd" }, dd));
      // The bug's down-change motion: the old down up and out, the new one up into place.
      const swap = this.reducedMotion() ? null : this.flights.get("down", DUR.base, now);
      if (swap !== null && swap.data["dd"] !== undefined && swap.data["dd"] !== dd) {
        down.append(h("span", { class: "sit-dd-old", "aria-hidden": "true" }, swap.data["dd"]));
        resume(down, "swap", swap.elapsed);
      }
      strip.append(sideGlyph(ownMark, this.inks(g.matchup)[g.human], SIDE_GLYPH.situation), down);
      const onField = s.phase === "scrimmage" || s.phase === "kickoff" || s.phase === "try";
      if (onField) strip.append(h("span", { class: "sit-yard" }, yardLineText(s.spot, s.possession, g.human)));
      const auto = !calling && this.railPlay?.auto === true;
      const side = auto ? "This play (auto)" : onField ? sideText(s, g.human) : "";
      if (side !== "") strip.append(h("span", { class: "sit-side" }, side));
    }
    if (!calling) return strip;
    // Menu pinned at the right end, the Last play button 6 px before it, the free space before the pair (R2).
    const lastBtn = h("button", { class: "strip-btn strip-last", type: "button" }, "Last play");
    this.opensOnPress(lastBtn, () => this.openLastPlaySheet());
    const btns = h("span", { class: "strip-btns" }, lastBtn);
    const m = g.menu;
    if (m !== null && isFirstScreen(m) && this.top()?.id === "game") {
      // Esc on a first screen: the pause menu, through the same pick as the key (data-key, click.ts).
      const menuBtn = h("button", { class: "strip-btn", type: "button", "data-key": "Esc" }, "Menu");
      menuBtn.addEventListener("click", (e) => {
        if (clickPicks(e.detail) && !this.animating) this.pick("Esc");
      });
      btns.append(menuBtn);
    }
    strip.append(btns);
    return strip;
  }

  /** D's touch path (Touch for every key): the Last play sheet. */
  private openLastPlaySheet(): void {
    if (this.top()?.id === "game" && this.game !== null && !this.animating) this.openOverlay({ id: "details" });
  }

  /**
   * The Last play line (Decision 7; C5, Joseph 2026-12-13): "Last play" and the short result, in one
   * form, with no why, no names and no chips. The whole block opens the Last play sheet, which keeps
   * the full card. Its accessible name carries the result ("Last play: 9 yard gain. Open details.").
   */
  private phoneLastPlay(g: GameView): HTMLElement {
    // After a run, the drive summary takes the line; the sheet it opens starts with it.
    const d = this.summaryOf(g);
    const hurt = this.hurtBlock(g);
    const said = hurt.map((l) => `${l.textContent} `).join("");
    if (d !== null) return this.phoneLastLine(`${d.label}: ${d.text} ${said}Open details.`, summaryLabel(d), h("p", { class: "result-short" }, d.text), hurt, `${d.label.replace(/ drive$/, "")}: ${d.text}`);
    const ev = g.lastPlay;
    const short = ev === null || g.cardResult === "" ? null : this.shortOf(g, ev);
    const name = ev === null || g.cardResult === "" ? "Last play: none yet. Open details." : short === null ? `Last play. ${said}Open details.` : `Last play: ${short} ${said}Open details.`;
    const text = ev === null || g.cardResult === "" ? h("p", { class: "result-none" }, "No plays yet.") : short === null ? h("p", { class: "result-none" }, "Tap for this play's result.") : h("p", { class: "result-short" }, short);
    return this.phoneLastLine(name, "Last play", text, hurt);
  }

  /** The line's block: a label and one text, the whole of it the button that opens the Last play sheet. `hurt`: the injury lines under the text. `line`: its one-line form, for a block the fit steps may not hide. */
  private phoneLastLine(name: string, label: string, text: HTMLElement, hurt: readonly HTMLElement[], line?: string): HTMLElement {
    const sec = h("section", { class: "ov-report phone-last", "aria-label": name, role: "button", tabindex: "0", "data-form": "full" }, h("p", { class: "section-label" }, label), text, ...hurt, line === undefined ? null : h("p", { class: "result-line" }, line));
    this.opensOnPress(sec, () => this.openLastPlaySheet());
    // A role=button: Enter or Space opens it too (a held key's repeat goes on to onKey's repeat guard).
    sec.addEventListener("keydown", (e: KeyboardEvent) => {
      if ((e.key !== "Enter" && e.key !== " ") || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      this.openLastPlaySheet();
    });
    return sec;
  }

  /** A tile's note while held: the choice's description (the desktop status line's text on hover). */
  private tileNote(r: Row): string {
    const text = r.option === undefined ? "" : (this.ui?.catalog.screens.flatMap((x) => x.choices).find((x) => x.id === r.option)?.description ?? "");
    // An off Kick tile states its rule itself ("4th down or last 2:00 only"): the note doesn't say it again.
    return !r.on && r.reason === "kickNotNow" ? text.replace(/ Only on 4th down[^.]*\./, "") : text;
  }

  /**
   * The note line (Layout, Stacked): the status, else the held tile's note, else the one-time help.
   * Every text it can show on this menu is in it, stacked in one cell, so its height is the tallest
   * from the start and no tile moves while a finger is down (PH10).
   */
  private noteLine(g: GameView): HTMLElement {
    const line = h("div", { class: "note-line" }, h("p", { class: "status", role: "status" }));
    const m = g.menu;
    const here = this.phoneAdvice(g);
    const reasons = here === "home" ? (this.home?.picks(g, g.request) ?? []) : here === "try" ? (this.home?.tries(g, g.request).picks ?? []) : [];
    if (m !== null)
      menuRows(m, this.menuData(), this.menuExtra(g)).forEach((r, i) => {
        const pick = reasons.find((p) => p.key === r.key);
        if (pick !== undefined) return line.append(h("p", { class: "note-cand", "data-note": String(i), "aria-hidden": "true" }, pick.reason));
        // An off tile's reason is on the tile itself (R3), so the line holds only descriptions, and a
        // row note that has no place on its tile (a timeout's "3 left").
        const kind = cardKind(current(m));
        const extra = r.note !== undefined && r.pick === undefined && here !== "home" && kind !== "formation" && kind !== "package" ? `${r.label}: ${r.note}.` : "";
        const n = [this.tileNote(r), extra].filter((x) => x !== "").join(" ");
        if (n !== "") line.append(h("p", { class: "note-cand", "data-note": String(i), "aria-hidden": "true" }, n));
      });
    if (!this.touchHintSeen) line.append(h("p", { class: "note-cand", "data-note": "help", "aria-hidden": "true" }, TOUCH_HELP));
    // What it says at rest, and the longest reason's room from the start.
    if (reasons.length > 0) line.append(h("p", { class: "note-cand home-line", "data-note": "rest" }, this.restText(g)));
    const longest = here === "try" ? LONGEST.try.line : here === "clock" ? DEFENSE_PLAYED : LONGEST_REASON;
    if (here !== null && this.home?.asks(g, g.request) === true) line.append(h("p", { class: "note-sizer", "aria-hidden": "true" }, longest));
    // R14: each status part it can show, one at a time, never seen here: they hold the line at the
    // tallest single text (the storage warning always among them).
    for (const t of this.crumbStatusTexts(g, m)) line.append(h("p", { class: "note-sizer", "aria-hidden": "true" }, ...this.noteNodes(g, t)));
    return line;
  }

  /**
   * The parts the short breadcrumb cell can show on this menu once the note line hides, one at a time
   * (Chunk 3 rulings, R13): "Working..."; the status a press sets on the calling screen (the one in
   * force, a refused call, the copy results, S's speeds, R's replay-off line under reduced motion) or,
   * by keyboard, each off row's reason; and the storage warning, which always counts (a failed save can
   * arrive while the menu is up). The cell is held at the tallest. Anything else that arrives is shown
   * only if it fits (renderNoteLine).
   */
  private crumbStatusTexts(g: GameView, m: MenuState | null): string[] {
    const reasons = this.inputMode === "touch" || m === null ? [] : menuRows(m, this.menuData(), this.menuExtra(g)).filter((r) => !r.on).map((r) => `${r.label}: ${r.reasonText ?? reasonText(r.reason)}.`);
    const speeds = speedOrder(this.speedSteps()).map((v) => `Animation speed: ${v}`);
    const presses = [this.status, PICK_REFUSED, "Copied.", COPY_BLOCKED, ...speeds, ...(this.reducedMotion() ? [REPLAY_OFF] : [])];
    return [...new Set(["Working...", ...presses, ...reasons, this.storageWarning ?? "", STORAGE_BLOCKED, this.hurtText(g)].filter((t) => t !== ""))];
  }

  /**
   * The one part of the status the short breadcrumb cell shows (R13), the first set: "Working..." while
   * the sim's reply is late; the status the player's last press set, else by keyboard the highlighted
   * off row's reason; else the storage warning, the resting status. The note line's role=status keeps
   * the whole joined text (statusText).
   */
  private crumbStatusPart(): string {
    return this.statusParts()[0]?.text ?? "";
  }

  /**
   * Which one text the note line shows (Chunk 3 rulings, R14), the first that applies: "Working...";
   * the last press's status (else, by keyboard, the highlighted off row's reason); while a finger holds
   * a tile, its note or a blank line; the storage warning at rest; the one-time help. The role=status
   * element keeps every status part for screen readers; only the chosen one is drawn.
   */
  private renderNoteLine(box: HTMLElement): void {
    const line = box.querySelector<HTMLElement>(".note-line");
    const status = line?.querySelector<HTMLElement>(".status") ?? null;
    if (line === null || status === null) return;
    const statusOn = status.textContent !== "";
    const spans = [...status.querySelectorAll<HTMLElement>(".part")];
    // A line written as plain text (no parts) is one press's status.
    const parts = spans.length > 0 ? spans.map((el) => ({ kind: el.dataset["part"] ?? "press", el })) : statusOn ? [{ kind: "press", el: null }] : [];
    const held = this.heldKey !== null && this.heldKey !== "" ? String(this.highlight) : null;
    const cands = [...line.querySelectorAll<HTMLElement>(".note-cand")];
    const first = parts.find((p) => p.kind === "working") ?? parts.find((p) => p.kind === "press") ?? (held === null ? (parts.find((p) => p.kind === "warning") ?? parts.find((p) => p.kind === "hurt") ?? parts.find((p) => p.kind === "note")) : undefined);
    // A held tile with no description leaves the line blank at its height; the help never comes back (gap ruling 7).
    const rest = cands.find((c) => c.dataset["note"] === "rest") ?? null;
    if (rest !== null && this.game !== null) rest.textContent = this.restText(this.game);
    const quiet = rest !== null ? "rest" : null;
    const on = first !== undefined ? null : held !== null ? (cands.some((c) => c.dataset["note"] === held) ? held : quiet) : (quiet ?? (this.touchHintSeen ? null : "help"));
    status.classList.toggle("on", first !== undefined);
    for (const p of spans) p.classList.toggle("vis", first?.el === p);
    for (const c of cands) c.classList.toggle("on", on !== null && c.dataset["note"] === on);
    // Short fit step 2: the note line is hidden, so the status shows in the breadcrumb's place.
    const cell = box.querySelector<HTMLElement>(".crumb-cell");
    const crumbStatus = cell?.querySelector<HTMLElement>(".crumb-status") ?? null;
    if (cell !== null && crumbStatus !== null) {
      // One part at a time (R13); the note line's role=status above keeps the whole joined text.
      const part = statusOn && box.querySelector(".phone-call.note-off") !== null ? this.crumbStatusPart() : "";
      const over = part !== "";
      crumbStatus.replaceChildren(...this.noteNodes(this.game, part));
      crumbStatus.classList.toggle("hurt", over && this.statusParts()[0]?.kind === "hurt");
      // A status that doesn't fit the cell's held height (one no candidate covered) never paints over
      // the tiles or moves them: the breadcrumb stays, and the note line's role=status still reads it.
      const fits = !over || this.rectOf(crumbStatus).height <= this.rectOf(cell).height + 0.5;
      if (!fits) crumbStatus.textContent = "";
      cell.classList.toggle("status-on", over && fits);
    }
  }

  /**
   * The stacked play screen's chrome, in the rail's element (Layout, Stacked play screen): the strip's
   * same down line, the "This play" lines from the snap, and the play bar (Speed, Skip) at the bottom.
   */
  private renderPhoneRail(): void {
    const el = this.root.rail;
    // Stacked: the window under the bug; short: the side column under the bug (Layout, Short).
    const geo = this.phoneChrome();
    const g = this.game;
    if (this.replay != null && geo !== null && g !== null && uiMode(g) === "game") {
      this.renderReplayChrome(el, geo);
      return;
    }
    const show = geo !== null && g !== null && (this.animating || this.autoAdvancing) && uiMode(this.game) === "game" && this.stack[0]?.id === "game";
    el.hidden = !show;
    if (!show || geo === null || g === null) {
      this.railKey = "";
      this.phoneRailAt = null;
      return;
    }
    // R11: the snap's first frame on the play screen; the lines and the play bar fade in from it.
    const now = performance.now();
    if (this.phoneRailAt == null) this.phoneRailAt = now;
    const sinceSnap = now - this.phoneRailAt;
    const snapFade = sinceSnap < DUR.screen && !this.reducedMotion();
    el.style.left = `${geo.left}px`;
    el.style.top = `${geo.bandBottom}px`;
    el.style.width = `${geo.width}px`;
    el.style.height = `${Math.max(0, geo.height - geo.bandBottom)}px`;
    const r = this.railPlay;
    const inks = this.inks(g.matchup);
    const calls = r !== null && r.phase !== "pre" ? r.calls : [];
    // Defense on Auto: the run's two lines take the calls' place.
    const run = g.run == null ? null : this.runLines(g);
    const texts = run ?? calls.map((c) => c.text);
    const lines = run !== null ? h("section", { class: "phone-this-play", "aria-label": this.runName() }, ...run.map((l) => h("p", { class: "rail-calls run-line" }, l))) : h("section", { class: "phone-this-play", "aria-label": "This play" }, ...calls.map((c) => h("p", { class: "rail-calls" }, sideGlyph(c.mark, inks[c.team], SIDE_GLYPH.calls), c.text)));
    const key = JSON.stringify([r?.calls ?? null, r?.phase ?? null]);
    // R11: the This play lines and the play bar fade in together over dur.screen from the snap's
    // first frame, no rise (a rebuild during it resumes it). The calls, which come at the ball's snap
    // after the set, fade in once when they arrive after that.
    const fade = run === null && key !== this.railKey && calls.length > 0 && !this.reducedMotion();
    if (snapFade) resume(lines, "screen-fade", sinceSnap);
    else if (fade) lines.classList.add("fade-once");
    this.railKey = key;
    // R4: measured once, when this play's calls arrive at the snap.
    const callsKey = JSON.stringify(texts);
    const arrived = texts.length > 0 && callsKey !== this.thisPlayKey;
    this.thisPlayKey = texts.length > 0 ? callsKey : "";
    lines.classList.toggle("at-100", this.thisPlayAt100 === true);
    lines.style.height = `${this.thisPlayH ?? PHONE.thisPlay}px`;
    const parts: HTMLElement[] = [this.phoneStrip(g, this.hudState(g), false), lines, h("div", { class: "board-gap", "aria-hidden": "true" })];
    // The keys work during an auto-advance too (Space skips, S cycles), so the bar shows then as well.
    if (this.animating || this.autoAdvancing) {
      const speed = h("button", { class: "bar-btn", type: "button", "aria-label": `Speed ${this.settings.speed}` }, `Speed ${this.settings.speed}`);
      speed.addEventListener("click", () => this.cycleSpeedSetting());
      const skip = h("button", { class: "bar-btn", type: "button" }, "Skip");
      skip.addEventListener("click", () => this.animator.skip());
      // R11: with the lines, in both phone modes; Skip and Speed take presses from the first frame.
      const playBar = h("div", { class: "play-bar" }, speed, skip);
      if (run !== null) {
        const take = h("button", { class: "bar-btn", type: "button" }, "Take over");
        // Pressed once, he has the next request; a second tap must not hand it back.
        if (this.canTakeOver()) {
          let down: number | undefined;
          take.addEventListener("pointerdown", () => (down = performance.now()));
          take.addEventListener("click", () => this.switchDefense(down));
        }
        else take.setAttribute("aria-disabled", "true");
        playBar.append(take);
      }
      if (snapFade) resume(playBar, "screen-fade", sinceSnap);
      parts.push(playBar);
    }
    // The bar is built again on every play of a run: the button that had focus keeps it.
    const held = [...el.querySelectorAll<HTMLElement>(".bar-btn")].indexOf(document.activeElement as HTMLElement);
    el.replaceChildren(...parts);
    if (held >= 0) el.querySelectorAll<HTMLElement>(".bar-btn")[held]?.focus({ preventScroll: true });
    fitStrip(parts[0] as HTMLElement);
    if (arrived) this.measureThisPlay(lines);
  }

  /**
   * R4: at the snap, the "This play" block takes the height its two calls need (each wraps, never
   * clips), at min(textScale, 1.25), or at 100% if that would leave the field under 40 yards. The
   * height then holds through the play, and the play's field starts at its bottom.
   */
  private measureThisPlay(lines: HTMLElement): void {
    const geo = this.stacked() ? this.phoneGeo : null;
    if (geo === null) {
      // Short: the field is its own column, so the block only takes its height at the capped scale.
      if (!this.short()) return;
      lines.style.height = "auto";
      lines.classList.remove("at-100");
      this.thisPlayAt100 = false;
      this.thisPlayH = Math.max(PHONE.thisPlay, Math.ceil(this.rectOf(lines).height));
      lines.style.height = `${this.thisPlayH}px`;
      return;
    }
    lines.style.height = "auto";
    const fit = thisPlayFit(geo, this.settings.textSize / 100, (capped) => {
      lines.classList.toggle("at-100", !capped);
      return this.rectOf(lines).height;
    });
    const h = Math.max(PHONE.thisPlay, Math.ceil(fit.height));
    lines.classList.toggle("at-100", fit.at100);
    lines.style.height = `${h}px`;
    this.thisPlayAt100 = fit.at100;
    if (!(h > 0) || h === this.thisPlayH) return;
    this.thisPlayH = h;
    this.phoneGeo = stackedGeometry(geo.width, geo.height, geo.insets, h);
    this.layoutNow = stackedLayout(this.phoneGeo, this.templates?.field ?? { markYards: 1.4, markMinPx: 14 });
    if (this.phoneTween === null && this.phoneScreen === "play") this.applyPhoneWin(this.phoneGeo.play);
    this.animator.redraw();
  }

  /** The speed steps from the data; 1x alone before it loads. */
  private speedSteps(): readonly number[] {
    return this.motion?.playSpeeds.steps ?? [1];
  }

  /** What every play and moment hold runs at. */
  private pace(): Pick<PlayOpts, "speed" | "holdCap" | "reducedMotion"> {
    return { speed: this.settings.speed, ...(this.motion === null ? {} : { holdCap: this.motion.playSpeeds.holdCap }), reducedMotion: this.reducedMotion() };
  }

  /** S, and the play bar's Speed button: the next step, then skip. */
  private cycleSpeedSetting(): void {
    this.settings.speed = this.animator.cycleSpeed(this.settings.speed, this.speedSteps());
    this.settingsStored = saveSettings(this.settings);
    this.status = `Animation speed: ${this.settings.speed}`;
    this.renderStatus();
    this.renderTopBar();
    this.renderRail();
  }

  /** The Last play sheet's body (Decision 7): the full Last play card, the drive tracker, then the details groups. */
  private lastPlaySheetBody(): HTMLElement[] {
    const g = this.game;
    if (g === null) return [];
    const s = this.hudState(g);
    const onField = s !== null && (s.phase === "scrimmage" || s.phase === "kickoff" || s.phase === "try");
    const out: HTMLElement[] = [];
    const sum = this.summaryOf(g);
    if (sum !== null) out.push(this.driveSummaryBlock(sum));
    // The quarter-end line score heads the sheet when it yielded its line on the calling screen (gap ruling 3).
    if (g.periodEnd != null && onField && this.phoneFit?.tracker !== true) out.push(h("div", { class: "phone-tracker phone-ls-line" }, this.phoneLineScore(g, performance.now(), true)));
    if (g.lastPlay !== null) out.push(h("section", { class: "ov-report", "aria-label": "Last play" }, this.fullLastPlayCard(g)));
    if (onField && s !== null) out.push(h("div", { class: "phone-tracker" }, this.driveTracker(g, s, performance.now(), this.reducedMotion())));
    return [...out, ...this.detailsBody()];
  }

  /** What timeline() reads besides the event: the data, the jerseys and ratings, and the field's scale now. */
  private timelineCtx(): TimelineCtx {
    const ui = this.ui as UiData;
    return { presetPackage: ui.presetPackage, endZoneYards: ui.rules.field.endZoneYards, numbers: this.numbers(), ratings: this.motionRatings(), pxPerYard: this.layoutNow.s, markPx: this.layoutNow.markPx, motion: this.motion as Motion, penalties: ui.rules.penalties ?? {} };
  }

  /**
   * A resumed game's replay record (phone layout spec, Decision 12, PH22): the last play's timeline,
   * rebuilt from its committed event, since timeline() is pure, with what the save's replay hint
   * says the live drawing was given beyond the event (the run-off, a kick try's spot, the start, and
   * whether the request's showing of the ruled play drew it, and that showing's clock). An older
   * save has no hint: the play is rebuilt only when every way it could have been drawn gives the
   * same frames from the set on (the run-off logged since the play before, or none; the request's
   * showing, at either clock, when the play had a penalty or a close call); a kick try, whose spot
   * the event doesn't carry, gets none. No record:
   * the Replay row is off ("no replay for this play"). Any failure gives no record, never an error.
   */
  private rebuildRecord(g: GameView, ev: PlayEvent, events: readonly GameEvent[], hint?: SaveReplay, show = false): boolean {
    if (this.templates === null || this.ui === null || this.motion === null) return false;
    try {
      const templates = this.templates;
      const ctx = this.timelineCtx();
      const human = ev.before.possession === g.human ? "offense" : "defense";
      const shown = (clock = ev.before.clock): PlayEvent => pendingEvent({ ...ev.before, clock }, { play: unruledPlay(ev.play), offenseCall: ev.offense, defenseCall: ev.defense });
      const plays = events.filter((e) => e.t === "play");
      let tl: Timeline;
      if (hint !== undefined && hint.plays === plays.length && plays[plays.length - 1] === ev) {
        tl = timeline({ event: hint.pending ? shown(hint.clock) : ev, runoffSeconds: hint.runoffSeconds, ...(hint.tryKickSpot === undefined ? {} : { tryKickSpot: hint.tryKickSpot }), human, ownStart: hint.ownStart }, templates, ctx);
        // A pending play was drawn before its standout was decided: the committed one joins the
        // drawing, as Animator.replayMoment adds it at the commit, so the resting board keeps the plate
        // (docs/specs/m2-in-game-fun.md C1). Display only: no key of the drawing changes.
        const star = hint.pending ? standoutOf(ev) : null;
        if (star !== null && tl.standout === undefined && tl.marks.some((mk) => mk.playerId === star.player)) tl = { ...tl, standout: star };
      } else {
        if (ev.play.kind === "extraPoint" || (ev.play.kind === "noPlay" && ev.offense.call === "extraPoint")) return false;
        let runoff = 0;
        for (let j = events.lastIndexOf(ev) - 1; j >= 0; j--) {
          const e = events[j] as GameEvent;
          if (e.t === "play") break;
          if (e.t === "runoff") runoff += ranOff(e);
        }
        tl = timeline({ event: ev, runoffSeconds: runoff, human, ownStart: "lined" }, templates, ctx);
        const others: Timeline[] = [];
        if (runoff > 0) others.push(timeline({ event: ev, runoffSeconds: 0, human, ownStart: "lined" }, templates, ctx));
        // A request's showing drew from its own state: the clock before the run-off logged since.
        if (ev.penalty !== null || readDetail(ev.play).closeCall !== undefined) for (const c of new Set([ev.before.clock, ev.before.clock + runoff])) others.push(timeline({ event: shown(c), runoffSeconds: 0, human, ownStart: "lined" }, templates, ctx));
        if (others.some((o) => !sameFromSet(tl, o))) return false;
      }
      const sit = situationText(ev.before, g.human);
      const at = sit.indexOf(" at ");
      const scene = this.sceneFor(ev.before.possession, tl.los, tl.firstDown, at < 0 ? sit : sit.slice(0, at));
      const drawn = this.callTimeline(g, ev, tl);
      if (show) this.animator.cutTo(drawn, scene);
      else this.animator.setRecord?.(drawn, scene);
      return true;
    } catch {
      // An event the drawing can't take (an older save's): no record, as before the rebuild.
      return false;
    }
  }

  // ------------------------------------------------------------ phone replay mode (phone layout spec, Decision 8, Layout, Replay mode)
  // Look only, as the desktop bar (PS9): it shows the record at a t and never touches the sim, the
  // worker, the save, the clock, the bug or onMoment, and never sets animating. The call sheet is
  // not reachable while it is up; Done and system back return to the calling screen.

  /** The record replay mode plays, when it has a span to play (total past the set); else null. */
  private replayTl(): Timeline | null {
    const rec = this.animator?.replayRecord?.() ?? null;
    return rec !== null && rec.tl.total > rec.tl.setAt ? rec.tl : null;
  }

  /**
   * Opens replay mode: from the Last play sheet's Replay row (the sheet leaves in one frame) or R on
   * the calling screen. The field's edges move to the replay window by the snap's motion (a cut under
   * reduced motion, and in short mode the field doesn't move); the replay plays from the set at the
   * speed setting, or, under reduced motion, the set shows as a still.
   */
  private openReplay(): void {
    const g = this.game;
    const rec = this.replayTl();
    if (!this.phone() || g === null || rec === null || this.replay != null || this.animating || this.autoAdvancing || g.menu === null || this.stack[0]?.id !== "game") return;
    while (this.stack.length > 1) {
      const closed = this.stack.pop() as Overlay;
      this.highlight = this.screenTrail.close(closed) ?? this.highlight;
    }
    this.clicks.cancel();
    this.releaseTile();
    const from = this.phoneWin === null ? null : { win: this.phoneWin, camera: this.animator.cameraY() };
    this.replay = { mode: this.layoutModeNow, note: null };
    this.animator.scrubPaints = true;
    // The chrome first: its panel's height sets the field's window, and the replay's camera is computed in it.
    this.renderPhoneRail();
    this.replaySwitchFrom = from;
    if (this.reducedMotion()) this.animator.scrubTo(rec.setAt);
    else this.animator.replay(rec.setAt, replaySpeed(this.settings.speed), () => this.syncReplayBar());
    this.render();
    this.syncReplayBar();
    this.replayChrome?.bar.button.focus({ preventScroll: true });
  }

  /**
   * Done (and system back): back to the calling screen, not the sheet, with the exact resting frame
   * and the board camera, by the snap's return motion. `cut`: no motion and no render of its own (the
   * layout mode changed, or an error screen takes over).
   */
  private closeReplay(cut = false): void {
    const r = this.replay;
    if (r == null) return;
    this.stopReplayRepeat();
    this.endReplayDrag();
    const from = this.phoneWin === null ? null : { win: this.phoneWin, camera: this.animator.cameraY() };
    this.replay = null;
    this.replayWin = null;
    const style = this.templates?.field ?? { markYards: 1.4, markMinPx: 14 };
    if (this.phoneGeo !== null) this.layoutNow = stackedLayout(this.phoneGeo, style);
    else if (this.shortGeo != null) this.layoutNow = shortLayout(this.shortGeo, style);
    this.animator.endScrub();
    // The resting frame's own camera for the view it returns to: the other phone mode after a turn,
    // or the same mode after a resize in replay (short mode's camera is the field column's).
    this.animator.relayout?.();
    if (cut) {
      this.phoneScreen = null;
      return;
    }
    this.replaySwitchFrom = from;
    this.render();
    // Focus: the Last play line, or the strip's Last play button when the line is hidden.
    const panel = this.root.panel;
    const line = panel.querySelector<HTMLElement>(".phone-last");
    const target = line !== null && line.dataset["form"] !== "hidden" ? line : panel.querySelector<HTMLElement>(".strip-last");
    target?.focus({ preventScroll: true });
  }

  /** Replay mode's strip line and scrub panel, built once (Layout, Replay mode). */
  private replayDom(): { readonly strip: HTMLElement; readonly gap: HTMLElement; readonly bar: ScrubBar } {
    if (this.replayChrome != null) return this.replayChrome;
    const done = h("button", { class: "strip-btn strip-done", type: "button" }, "Done");
    // Press-based, as every phone control here: the browser's click after the tap that opened replay
    // mode (the Last play sheet's Replay row) lands on whatever now sits under the finger.
    this.opensOnPress(done, () => this.closeReplay());
    const gap = h("div", { class: "board-gap", "aria-hidden": "true" });
    const bar = new ScrubBar(true);
    // The Paths toggle sits in the strip line before Done (docs/specs/m2-hide-paths-replay-toggle.md, decision 4).
    bar.setPaths(this.replayPaths);
    this.opensOnPress(bar.paths, () => this.togglePaths(false));
    const strip = h("section", { class: "phone-strip replay-strip", "aria-label": "Replay" }, h("span", { class: "replay-title" }, REPLAY_TITLE.full), h("span", { class: "strip-btns" }, bar.paths, done));
    const b = bar.buttons as NonNullable<ScrubBar["buttons"]>;
    this.opensOnPress(b.play, () => this.replayToggle());
    const jump = (dir: 1 | -1) => (): void => this.replayMove((tl, t) => jumpT(tl, bar.markers, t, dir));
    this.opensOnPress(b.prevMarker, jump(-1));
    this.opensOnPress(b.nextMarker, jump(1));
    // The steps: one on the press, then, held, every 100 ms after 400 ms (designed). A keyboard's click (detail 0) steps once.
    for (const [btn, dir] of [[b.stepBack, -1], [b.stepForward, 1]] as const) {
      const step = (): void => this.replayMove((tl, t) => stepT(tl, t, dir * SCRUB.stepMs));
      btn.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        this.stopReplayRepeat();
        this.tapGuard?.spend();
        step();
        const again = (ms: number): void => {
          this.replayRepeat = window.setTimeout(() => {
            step();
            again(REPLAY_MODE.repeatMs);
          }, ms);
        };
        again(REPLAY_MODE.repeatDelayMs);
      });
      for (const type of ["pointerup", "pointercancel", "pointerleave", "lostpointercapture"]) btn.addEventListener(type, () => this.stopReplayRepeat());
      btn.addEventListener("click", (e) => {
        if (e.detail === 0) step();
      });
    }
    const tr = bar.track;
    tr.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || this.replay == null) return;
      e.preventDefault();
      this.endReplayDrag();
      const t = bar.tAt(e.clientX);
      if (t === null) return;
      tr.setPointerCapture?.(e.pointerId);
      this.replayDrag = { id: e.pointerId, next: null, raf: 0 };
      bar.el.classList.add("dragging");
      // A press during a replay pauses it at the pressed t.
      this.tapGuard?.spend();
      this.replayAt(t);
    });
    tr.addEventListener("pointermove", (e) => {
      const d = this.replayDrag;
      if (d === null || d.id !== e.pointerId) return;
      d.next = bar.tAt(e.clientX);
      if (d.raf !== 0) return;
      d.raf = requestAnimationFrame(() => {
        d.raf = 0;
        const t = d.next;
        d.next = null;
        if (this.replayDrag === d && t !== null) this.replayAt(t);
      });
    });
    tr.addEventListener("pointerup", (e) => {
      const d = this.replayDrag;
      if (d === null || d.id !== e.pointerId) return;
      const t = bar.tAt(e.clientX);
      const rec = this.replayTl();
      this.endReplayDrag();
      // Phone only: a release within 8 px of a tick settles on its marker (a fingertip can't hit 2 px).
      if (t !== null && rec !== null) this.replayAt(settleT(rec, bar.markers, t, bar.trackWidth() / this.pageK()));
    });
    tr.addEventListener("pointercancel", (e) => {
      if (this.replayDrag?.id === e.pointerId) this.endReplayDrag();
    });
    tr.addEventListener("lostpointercapture", (e) => {
      if (this.replayDrag?.id === e.pointerId) this.endReplayDrag();
    });
    this.replayChrome = { strip, gap, bar };
    return this.replayChrome;
  }

  /**
   * Replay mode's chrome in the rail's element, under the bug: the strip line ("Replay: last play",
   * Done), the field's gap, the scrub panel at the bottom. Its height sets the field's window
   * (stacked): from the strip's bottom to the panel's top, the play screen's form.
   */
  private renderReplayChrome(el: HTMLElement, geo: { readonly left: number; readonly width: number; readonly bandBottom: number; readonly stripBottom: number; readonly height: number }): void {
    const c = this.replayDom();
    el.hidden = false;
    el.style.left = `${geo.left}px`;
    el.style.top = `${geo.bandBottom}px`;
    el.style.width = `${geo.width}px`;
    el.style.height = `${Math.max(0, geo.height - geo.bandBottom)}px`;
    this.railKey = "";
    if (c.strip.parentElement !== el || c.bar.el.parentElement !== el) el.replaceChildren(c.strip, c.gap, c.bar.el);
    fitReplayStrip(c.strip);
    this.syncReplayBar();
    const sg = this.phoneGeo;
    const canvas = this.phoneCanvas();
    if (!this.stacked() || sg === null || canvas === null) return;
    const measured = this.rectOf(c.bar.el).height;
    const panelH = measured > 0 ? measured : replayPanelEstimate(this.settings.textSize / 100, sg.insets.bottom);
    const win = { top: sg.stripBottom, bottom: Math.max(sg.stripBottom, sg.height - panelH) };
    this.replayWin = win;
    const was = this.layoutNow;
    const base = stackedLayout(sg, this.templates?.field ?? { markYards: 1.4, markMinPx: 14 });
    const view = { top: win.top - canvas.top, height: win.bottom - win.top };
    this.layoutNow = { ...base, view, visibleYards: sg.s > 0 ? view.height / sg.s : 0 };
    // A new window under a scrub (a turn, the browser's bars): the playhead's camera for it, same t.
    if (viewChanged(was, this.layoutNow) && (this.animator.scrubState?.() ?? null) !== null) this.animator.relayout?.();
    if (this.phoneScreen === "replay" && this.phoneTween === null && (this.phoneWin === null || this.phoneWin.top !== win.top || this.phoneWin.bottom !== win.bottom)) {
      this.applyPhoneWin(win);
      this.animator.redraw();
    }
  }

  /** Replay mode's panel shows what the animator holds: the playhead, the glyph, the readout (or the replay-off reason). */
  private syncReplayBar(): void {
    const r = this.replay;
    const c = this.replayChrome;
    const rec = this.replayTl();
    if (r == null || c == null || rec === null) return;
    const reduced = this.reducedMotion();
    const off = this.inputMode === "touch" ? REPLAY_OFF_TOUCH : REPLAY_OFF;
    c.bar.setRecord(rec, reduced ? [off] : []);
    const st = this.animator.scrubState();
    c.bar.update({ mode: st !== null ? "scrubbed" : this.animator.shown()?.tl === rec ? "rest" : "away", t: st?.t ?? rec.total, replaying: st?.replaying ?? false, reduced, note: reduced ? r.note : null });
  }

  /** The record's frame at t, still (a replay running pauses there); the readout's note clears. */
  private replayAt(t: number): void {
    if (this.replay == null) return;
    this.replay.note = null;
    this.animator.scrubTo(t);
    this.syncReplayBar();
  }

  /** A step or a jump from the playhead. */
  private replayMove(to: (tl: Timeline, t: number) => number): void {
    const rec = this.replayTl();
    if (rec === null || this.replay == null) return;
    this.replayAt(to(rec, this.animator.scrubState()?.t ?? rec.total));
  }

  /** R and the play button: replay from the playhead (the set from the end), or pause; under reduced motion, the reason in the readout (PS17). */
  private replayToggle(): void {
    const rec = this.replayTl();
    const r = this.replay;
    if (rec === null || r == null) return;
    if (this.reducedMotion()) {
      r.note = this.inputMode === "touch" ? REPLAY_OFF_TOUCH : REPLAY_OFF;
      this.syncReplayBar();
      return;
    }
    if (this.animator.scrubState()?.replaying === true) {
      this.animator.pauseReplay();
      this.syncReplayBar();
      return;
    }
    r.note = null;
    this.animator.replay(replayFrom(rec, this.animator.scrubState()?.t ?? rec.total), replaySpeed(this.settings.speed), () => this.syncReplayBar());
  }

  /** Replay mode's keys (Touch for every key; PS11, PS12): R , . < >, the focused track's, and Esc or Backspace for Done. Nothing reaches the call sheet. */
  private replayKey(e: KeyboardEvent): void {
    const k = e.key;
    const bar = this.replayChrome?.bar ?? null;
    const focused = bar !== null && document.activeElement === bar.track;
    const step = (ms: number): void => this.replayMove((tl, t) => stepT(tl, t, ms));
    if (k === "Tab") return;
    // Space and Enter on a focused button are its own click (Done, a step, a jump, play).
    if ((k === " " || k === "Enter") && !focused && document.activeElement instanceof HTMLElement && document.activeElement.tagName === "BUTTON" && bar !== null && (bar.el.contains(document.activeElement) || this.replayChrome?.strip.contains(document.activeElement) === true)) return;
    e.preventDefault();
    if (k === "Escape" || k === "Backspace") {
      // Esc during a drag ends the drag only.
      if (this.replayDrag !== null) this.endReplayDrag();
      else this.closeReplay();
    } else if (k === "," || k === ".") step(k === "," ? -SCRUB.stepMs : SCRUB.stepMs);
    else if (k === "<" || k === ">") this.replayMove((tl, t) => jumpT(tl, bar?.markers ?? [], t, k === ">" ? 1 : -1));
    else if (k === "r" || k === "R") {
      if (!e.repeat) this.replayToggle();
    } else if (k === "p" || k === "P") {
      if (!e.repeat) this.togglePaths(false);
    } else if (!focused) return;
    else if (k === "ArrowLeft" || k === "ArrowDown") step(-SCRUB.stepMs);
    else if (k === "ArrowRight" || k === "ArrowUp") step(SCRUB.stepMs);
    else if (k === "PageDown" || k === "PageUp") step(k === "PageDown" ? -SCRUB.pageMs : SCRUB.pageMs);
    else if (k === "Home" || k === "End") this.replayMove((tl) => (k === "Home" ? tl.setAt : tl.total));
    else if ((k === " " || k === "Enter") && !e.repeat) this.replayToggle();
  }

  private endReplayDrag(): void {
    const d = this.replayDrag;
    if (d == null) return;
    this.replayDrag = null;
    cancelAnimationFrame(d.raf);
    const bar = this.replayChrome?.bar;
    bar?.el.classList.remove("dragging");
    if (bar?.track.hasPointerCapture?.(d.id) === true) bar.track.releasePointerCapture(d.id);
  }

  private stopReplayRepeat(): void {
    if (this.replayRepeat === undefined) return;
    window.clearTimeout(this.replayRepeat);
    this.replayRepeat = undefined;
  }

  // ------------------------------------------------------------ the player card over a mark

  private onFieldHover(e: MouseEvent): void {
    // A tap's compatibility mousemove is not a hover (Decision 6).
    if (!hoverAllowed(this.inputMode, this.lastPointer)) return;
    const rect = this.rectOf(this.root.canvas);
    const p = this.pointOf(e);
    const x = p.x - rect.left;
    const y = p.y - rect.top;
    const r = this.layoutNow.markPx / 2 + 4;
    // His mark, or the standout plate, which opens his card as his mark does (C1).
    const id = this.animator.marks().find((m) => Math.hypot(m.x - x, m.y - y) <= r)?.id ?? plateAt(this.animator.plate?.() ?? null, x, y);
    if (id === null) {
      if (this.markCard !== null) this.closeMarkCard();
      return;
    }
    if (id !== this.markCard) this.openMarkCard(id);
  }

  private noteCardTap(e: Pick<PointerEvent, "pointerType" | "target">): void {
    this.cardTapped = e.pointerType !== "mouse" && e.target instanceof Node && this.root.markCard.contains(e.target);
  }

  /** The pointer left the field and the card. A tapped Next is rebuilt away from under the finger, which reads as leaving: that must not close the card. A tap anywhere else, or a mouse, does. */
  private leaveMarkCard(): void {
    if (this.cardTapped && this.lastPointer !== "mouse") return;
    this.closeMarkCard();
  }

  private openMarkCard(id: string): void {
    // A run doesn't stop for a card: neither M, a hover nor a tap opens one.
    if (this.game?.run != null || this.whyOpen() !== null) return;
    if (this.markCard === null) this.cardTrail.open("markCard", document.activeElement);
    const paged = this.markCard !== null && this.cardTeam(this.markCard) === this.cardTeam(id);
    this.markCard = id;
    this.animator.pause();
    this.requestRanks(id);
    this.askStats();
    if (!paged) this.askCardSeason(this.cardTeam(id));
    this.render();
    this.animator.redraw();
    this.root.markCard.querySelector<HTMLElement>(".mark-card")?.focus({ preventScroll: true });
  }

  /** A player's line for the game so far, or why it isn't here: never an older one, and none while a play runs. */
  private gameLine(id: string): PlayerLine | NoLine {
    const now = this.boxNow();
    if (now === null && (this.animating || this.game?.events.some((e) => e.t === "play") === true)) return this.animating ? "after" : "loading";
    return lineOrNone(now?.players.find((l) => l.id === id));
  }

  /** The franchise team of a man in the game on screen, or null in quick play. */
  private cardTeam(id: string): TeamId | null {
    const g = this.game;
    const play = this.franchisePlay();
    const team = this.playerById(id)?.team;
    return g?.franchise === undefined || play === null || team === undefined ? null : play.game[g.matchup.home === team ? "home" : "away"];
  }

  /** Asks for a team's season lines, for the card opening on it: never an earlier opening's, as the week may have moved on. Null: quick play has none. */
  private askCardSeason(teamId: TeamId | null): void {
    this.cardSeason = teamId === null ? null : { teamId, id: this.frSend({ op: "teamStats", teamId }, "cardStats"), reply: null, over: false };
  }

  /** The season lines' reply, or null for a request that failed. One the open card no longer waits for changes nothing. */
  private onCardStats(id: number, res: FranchiseReply | null): void {
    const c = this.cardSeason;
    if (c == null || c.id !== id) return;
    c.reply = res?.op === "teamStats" && res.teamId === c.teamId ? res : "failed";
    c.over = this.franchisePlay()?.result != null;
    this.render();
  }

  /** The season row of a man in a franchise game. */
  private gameSeason(g: GameView, id: string): SeasonPart {
    const c = this.cardSeason ?? null;
    const before = g.matchup.gameType === "regularSeason" && g.state?.phase !== "final";
    // Asked for during the game's last play: the worker has already added this game. It reads as a reply on its way, so its words don't tell that the game is ending.
    return seasonPart(id, before && c?.over === true && c.reply !== "failed" ? null : (c?.reply ?? null), before);
  }

  private closeMarkCard(): void {
    if (this.markCard === null) return;
    this.markCard = null;
    this.animator.resume();
    this.render();
    this.animator.redraw();
    const back = this.cardTrail.close("markCard");
    if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    else if (this.root.panel.hidden) this.root.main.focus({ preventScroll: true });
  }

  /** Before a render rebuilds the card: the footer button in focus, -1 for the rest of the card, null when focus is elsewhere; and the scroll, kept only for the man already drawn (a reply arriving, a resize): a new man starts at the top. */
  private markCardHeld(): { readonly focus: number | null; readonly at: number } {
    const box = this.root.markCard;
    const active = document.activeElement;
    const focus = this.markCard === null || active === null || !box.contains(active) ? null : [...box.querySelectorAll<HTMLElement>(".bar-btn")].indexOf(active as HTMLElement);
    return { focus, at: cardMan(box) === this.markCard ? box.scrollTop : 0 };
  }

  /** Puts back what the rebuild dropped. Focus only when the card had it: a reply never pulls it in. */
  private keepMarkCard(was: { readonly focus: number | null; readonly at: number }): void {
    const box = this.root.markCard;
    if (was.focus !== null) (box.querySelectorAll<HTMLElement>(".bar-btn")[was.focus] ?? box.querySelector<HTMLElement>(".mark-card"))?.focus({ preventScroll: true });
    // Fitted first, so the card is as tall as it was.
    fitPlayerCards(box, this.settings.textSize >= 150);
    box.scrollTop = was.at;
  }

  /** M cycles the player cards over the marks on the field, offense and defense alike. */
  private cycleMarkCard(): void {
    // U1: when the board shows, M cycles the marks on the board; else the field's.
    const marks = this.phone() ? this.phoneMarks().map((m) => m.id) : (this.boardMarks() ?? this.animator.marks().map((m) => m.id));
    if (marks.length === 0) return;
    const i = marks.indexOf(this.markCard ?? "");
    this.openMarkCard(marks[(i + 1) % marks.length] as string);
    this.markCardHovered = false;
  }

  /** The card over a mark (docs/specs/m2-player-cards.md): who he is, his stats, his last play, his ratings. */
  private markCardContent(): HTMLElement[] {
    const id = this.markCard;
    if (id === null) return [];
    const found = this.playerById(id);
    if (found === null) return [];
    const { p } = found;
    const play = playLines(id, this.game?.lastPlay ?? null);
    return [
      h(
        "section",
        { class: "mark-card", role: "dialog", tabindex: "-1", "data-player": id, "aria-label": `${p.name}, #${p.number}, ${p.position}`, "aria-live": "polite" },
        ...playerCard({ ...this.gameCardModel(found), lastPlay: play.length === 0 ? NO_PLAY_STAT : play.join("; ") }, this.cardPixels()),
        // Stacked: the footer's buttons are the card's controls (Decision 10).
        this.phone() ? this.cardFooter() : h("p", { class: "hint" }, "M: next player. Esc or Enter: close."),
      ),
    ];
  }

  /** The card of a man in the matchup on screen, over his mark or on the quick-play roster. */
  private gameCardModel({ p, team }: { readonly p: TeamPool["players"][number]; readonly team: TeamSummary }): PlayerCardModel {
    const g = this.game;
    const m = (g?.matchup ?? this.matchup) as Matchup;
    const side: Team = m.home === team ? "home" : "away";
    const slots = this.slots(m);
    const ranks = g?.franchise === undefined ? this.ranks.get(p.id) : undefined;
    const of = Object.values(ranks ?? {})[0]?.of;
    return {
      name: p.name,
      position: p.position,
      number: p.number,
      overall: this.templates === null ? null : overallRating(p, this.templates.overallWeights),
      team: { nickname: team.nickname, block: this.inks(m)[side], figure: fieldInk(slots.away, slots.home)[side] },
      facts: [],
      game: this.gameLine(p.id),
      ...(g?.franchise === undefined ? {} : { season: this.gameSeason(g, p.id) }),
      ratingsHead: of === undefined ? "Ratings" : `Ratings, rank of ${of} ${POSITION_PLURAL[p.position] ?? `${p.position}s`}`,
      ratings: [...Object.entries(p.ratings), ...Object.entries(p.skills)].map(([k, value]) => {
        const r = ranks?.[k];
        return { label: RATING_NAME[k] ?? k, value, ...(r === undefined ? {} : { rank: ordinalRank(r.rank) }) };
      }),
    };
  }

  /** Device pixels per CSS px, for the card's portrait. */
  private cardPixels(): number {
    return (window.devicePixelRatio || 1) * this.pageK();
  }

  /** The stacked player card's footer (Decision 10): Previous, Next and Close, under the thumb. */
  private cardFooter(): HTMLElement {
    const btn = (label: string, run: () => void): HTMLElement => {
      const b = h("button", { class: "bar-btn", type: "button" }, label);
      b.addEventListener("click", run);
      return b;
    };
    return h("div", { class: "card-foot" }, btn("Previous", () => this.stepMarkCard(-1)), btn("Next", () => this.stepMarkCard(1)), btn("Close", () => this.closeMarkCard()));
  }

  // ------------------------------------------------------------ rendering

  private screenModel(): ScreenModel | null {
    const top = this.top();
    if (top === undefined) return null;
    switch (top.id) {
      case "title":
        return titleScreen({ hasSave: this.hasSave, unread: this.saveUnread, storage: this.storage, checking: this.checking, ...this.continueNote(), franchise: this.franchiseRow() });
      case "pregame": {
        const play = this.franchisePlay();
        if (play === null) return pregameScreen();
        const note = play.resume ? this.resumeNote() : undefined;
        return pregameScreen({ resume: play.resume, ready: play.matchup !== null, starting: play.starting, finishing: play.finishing === true, restarted: this.gameRestarts(), ...(note === undefined ? {} : { resumeNote: note }) });
      }
      case "roster": {
        const tm = this.teamOf(top.team);
        return rosterScreen({ team: tm === undefined ? "" : `${placeOf(tm.nickname, tm.place)} ${tm.nickname}`, unit: top.unit, empty: this.rosterIds(top.team, top.unit).length === 0 });
      }
      case "card":
        return cardScreen({ hasPrev: top.index > 0, hasNext: top.index < top.ids.length - 1 });
      case "ratingDetail":
        return ratingDetailScreen();
      case "pause":
        return pauseScreen({ hasPlay: this.game?.lastPlay !== null && this.game !== null, simOff: this.simOff(), defense: this.settings.defense, ...(this.inputMode === "touch" ? { touch: true } : {}), ...(this.game === null ? {} : { seed: this.game.matchup.seed, leagueSeed: this.game.matchup.leagueSeed }), ...(this.game?.franchise === undefined ? {} : { franchise: true }) });
      case "settings":
        return settingsScreen({ ...this.settings, systemReduced: this.reducedQuery.matches });
      case "gamePace":
        return gamePaceScreen(this.settings);
      case "simAhead":
        return this.simAheadModel();
      case "controls":
        return controlsScreen();
      case "details":
        // Stacked: D's sheet and the Last play card are one sheet (Decision 7).
        return this.phone() ? lastPlaySheetScreen({ hasPlay: this.game?.lastPlay != null, hasReplay: this.replayTl() !== null }) : detailsScreen();
      case "box":
        return boxScreen(top.tab);
      case "notice":
        return noticeScreen("notice", top.title);
      case "halftime":
        return halftimeScreen();
      case "end":
        return endScreen(this.game?.franchise === undefined ? {} : { franchise: true });
      case "saveError":
        return saveErrorScreen(top.reason);
      case "simError":
        return simErrorScreen();
      case "franchise": {
        const st = this.fr.stored;
        return franchiseEntryScreen({ ...(this.franchiseNote() === undefined ? {} : { note: this.franchiseNote() as string }), nickname: st?.team.nickname ?? "current", seed: st?.seed ?? 0, loadOff: this.backup.loadOff() });
      }
      case "franchiseReplace": {
        const st = this.fr.stored;
        const nick = st?.team.nickname ?? "current";
        return franchiseReplaceScreen({ nickname: nick, body: replaceBody(this.franchiseNote() ?? "", nick) });
      }
      case "franchiseSaveError":
        return franchiseSaveErrorScreen(top.reason, this.backup.loadOff());
      case "backup":
      case "loadConfirm":
        return this.backup.model(top);
      case "franchiseNew": {
        const t = top.f.team;
        return newFranchiseScreen({ touch: this.touchPhone(),
          team: t === null ? null : teamLine(t, this.fr.league),
          ...(t === null ? {} : { swatch: fillOf(t.id, t.nickname) }),
          slot: top.f.slot,
          seed: top.f.seed,
          ready: top.f.teams !== null && t !== null,
          building: top.f.building,
          loadOff: this.backup.loadOff(),
        });
      }
      case "franchiseTeam":
        return pickTeamScreen({ empty: (top.f.teams?.length ?? 0) === 0 });
      case "franchiseRoute":
        return franchiseRouteScreen({ phase: top.phase });
      case "draft": {
        const room = this.fr.room;
        if (room?.auto === "running") return autoDraftingScreen(room.autoPicks ?? 0);
        if (room?.beat !== null && room?.beat !== undefined) return draftFeedScreen({ paused: room.beat.paused });
        const b = this.roomBoard();
        const v = room?.view;
        const live = v !== null && v !== undefined && v.userOnClock;
        return draftRoomScreen({ empty: b.rows.length === 0, emptyReason: b.tab === "All" && (v?.availableCount ?? 0) > 0 ? "only kickers and punters are left" : emptyBoardText(b.tab).replace(/\.$/, "").toLowerCase(), preview: live && room?.preview !== null, busy: !live || room?.busy !== null });
      }
      case "draftMenu": {
        const v = this.fr.room?.view;
        const left = v === null || v === undefined ? 0 : picksLeft(v);
        return draftMenuScreen({ picksLeft: left, seed: v?.seed ?? this.fr.stored?.seed ?? 0, canAuto: left > 0 && v?.done === false, ...(v === null || v === undefined ? {} : { startersOpen: v.user.requiredLeft }) });
      }
      case "draftAutoConfirm": {
        const v = this.fr.room?.view;
        const themes = (this.fr.room?.themes ?? []).map((id) => draftThemeById(id).label);
        return autoDraftConfirmScreen({ picksLeft: v === null || v === undefined ? 0 : picksLeft(v), ...(themes.length === 0 ? {} : { themes }) });
      }
      case "draftLog":
        return draftLogScreen({ mine: top.mine });
      case "compare":
        return compareTeamsScreen({ sort: COMPARE_SORT_LABEL[COMPARE_SORTS[top.sort] as CompareSort] });
      case "draftRecap":
        return draftRecapScreen();
      case "pickGuy":
        return this.pickGuyModel();
      case "guy":
        return this.guyModel();
      case "fRoster": {
        const c = top.pick === true ? this.rosterCandidate(top) : undefined;
        const off = c === undefined ? "loading the roster" : c.playerId === this.training()?.project?.playerId ? "he is your guy" : pickBlock(c);
        return franchiseRosterScreen({ team: this.seasonNick(top.teamId), unit: UNITS[top.unit] ?? "Offense", empty: this.rosterLines(top).length === 0, order: this.orderKeysOn(top), stats: this.pastDraft() ? top.stats === true : null, ...(top.pick === true ? { pick: { off } } : {}) });
      }
      case "fCard":
        return franchiseCardScreen({ hasPrev: top.index > 0, hasNext: top.index < top.players.length - 1, order: this.orderKeysOn(top), cut: this.cutKey(top) });
      case "office":
        return officeScreen({ trades: this.hubTrades(), count: this.rosterCount() });
      case "freeAgents":
        return freeAgentsScreen({ tab: FREE_TABS[top.tab] ?? "All", sort: FREE_SORTS[top.sort] ?? "overall", state: top.failed ? "failed" : top.players === null ? "waiting" : "ready", empty: this.freeLines(top).length === 0 });
      case "faCard":
        return this.freeCardModel(top);
      case "whoGoes":
        return whoGoesScreen({ off: this.whoLines(top)[top.sel]?.off ?? null, marked: this.whoLines(top)[top.sel]?.cut === true });
      case "moveSheet":
        return this.moveSheetModel(top);
      case "hub":
        return this.hubModel();
      case "franchiseMenu":
        return franchiseMenuScreen({ seed: this.fr.stored?.seed ?? this.fr.room?.view?.seed ?? 0 });
      case "league":
        return this.leagueModel(top);
      case "weekResults":
        return this.weekModel(top);
      case "champion":
        return championScreen();
      case "fBox":
        return franchiseBoxScreen();
      case "trade":
        return this.tradeModel(top.t);
      case "tradePartner":
        return tradePartnerScreen({ empty: this.partnerOrder().length === 0 });
      case "game":
        return null;
    }
  }

  /** Continue's mini bug (booth spec Decision 10) from the save peek; nothing without one. */
  private continueNote(): { continueNote?: string; swatches?: MatchupSwatches } {
    const p = this.peek;
    if (!this.hasSave || p === undefined || p === null) return {};
    return { continueNote: continueNote(p, PEEK_TEAMS_ONLY), swatches: matchupSwatches(slotOf(p.away.nickname, p.away.index), slotOf(p.home.nickname, p.home.index)) };
  }

  private teamOf(t: Team): TeamSummary | undefined {
    return (this.game?.matchup ?? this.matchup ?? undefined)?.[t];
  }

  /** Shows the regions of the current mode and hides the others, together (main menu spec decision 1). */
  private applyMode(): void {
    const mode = uiMode(this.game);
    const hidden = regionsHidden(mode);
    this.root.menu.hidden = hidden.mainMenu;
    if (hidden.mainMenu) this.hideMenuField();
    this.root.topBar.hidden = hidden.topBar;
    this.root.main.hidden = hidden.layout;
    // Decision 11: no pull to refresh or bounce in a game (styles.css html.in-game).
    document.documentElement.classList.toggle("in-game", mode === "game");
    this.systemBack?.sync();
  }

  /** Where the current screen's rows are: #main-menu in menu mode, the game panel in game mode. */
  /** Scrolls the status line into view: under a long phone screen it says nothing. */
  private revealStatus(): void {
    this.container().querySelector<HTMLElement>(".status")?.scrollIntoView({ block: "nearest" });
  }

  private container(): HTMLElement {
    return uiMode(this.game) === "menu" ? this.root.menu : this.root.panel;
  }

  private render(): void {
    this.laterClicks?.shows(this.readyScreen());
    this.clearStaleLive();
    // The in-game reduced-motion setting turns UI transitions off like the system setting does.
    document.documentElement.classList.toggle("reduce-motion", this.reducedMotion());
    // A respot's camera pan cuts under reduced motion (R16), the setting as it is now.
    if (this.animator !== undefined) this.animator.reduceCamera = this.reducedMotion();
    this.applyMode();
    if (uiMode(this.game) === "menu") {
      // The play screen is left for the menu: the next phone play's chrome fades in again (R11).
      this.phoneRailAt = null;
      return this.renderMenu();
    }
    this.renderTopBar();
    const p = this.root.panel;
    this.captureHighlight();
    this.noteHomeScroll();
    // S1: the game log keeps its focus and scroll through a rebuild (the box score's reply re-renders).
    const oldLog = p.querySelector<HTMLElement>(".game-log");
    const logFocused = oldLog !== null && document.activeElement === oldLog;
    const logScroll = oldLog?.scrollTop ?? 0;
    // The scrub bar keeps focus through a rebuild (PS12): it leaves the page with the old panel for a moment.
    const scrubFocus = this.scrubFocus();
    const wpFocused = this.wpFocused();
    // Close too, when Tab reached it.
    const onClose = this.tabFocus && this.revealedScreen === this.clickScreen() && closeButtonOf(document.activeElement) !== null && p.contains(document.activeElement);
    const scrolled = this.frameScroll(p);
    const manWas = cardMan(p);
    p.replaceChildren(...this.panelContent());
    fitWpChart(p);
    const newLog = p.querySelector<HTMLElement>(".game-log");
    if (newLog !== null && newLog === oldLog) newLog.scrollTop = logScroll;
    this.sheetMotion(p);
    // The Why sheet's own element stays in place, so a redraw under it moves neither its scroll nor its focus.
    const why = this.syncWhy();
    const cardWas = why === null ? this.markCardHeld() : null;
    if (why === null || !this.root.markCard.contains(why.el)) this.root.markCard.replaceChildren(...(why === null ? this.markCardContent() : [why.el]));
    this.placeOverlays();
    if (cardWas !== null) this.keepMarkCard(cardWas);
    // The chart's period labels are placed in px: again once the panel has its width (a resize).
    if (this.desk === true) fitWpChart(p);
    this.stageEnter(p);
    markSentences(p);
    this.fitPhoneTables(p);
    this.fitHeads(p);
    // Halftime and Final draw their band here, not in the menu.
    this.fitDesktopFaceoffs(p);
    this.fitSplitRows();
    this.fitSheetRows(p);
    // The board first: the calling previews line up at its scale when it shows (U1).
    this.fitBoard();
    this.fitCommands(p);
    if (scrubFocus !== null && scrubFocus.isConnected && document.activeElement !== scrubFocus) scrubFocus.focus({ preventScroll: true });
    if (this.fitCallCard()) return;
    // Stacked: the fit steps, then the one field's window for this screen (the snap and the return).
    this.fitPhone();
    this.placePhoneField();
    this.updatePreview();
    // fitBoard drew the bar before updatePreview set the frame (Esc back from state 2 restores the whistle frame here).
    this.syncScrub();
    this.placeCallingCard();
    fitPlayerCards(this.root.markCard, this.settings.textSize >= 150);
    if (cardWas !== null) this.root.markCard.scrollTop = cardWas.at;
    fitPlayerCards(p, this.settings.textSize >= 150);
    this.fitTracker();
    this.placeHighlights();
    this.keepFrameScroll(p, scrolled);
    if (paged(p, manWas)) this.toTop(p);
    this.revealPick();
    this.revealHighlight();
    const onContent = this.keepFrameFocus(p, scrolled);
    this.renderRail();
    this.renderStatus();
    // Keep keyboard focus on the highlighted row or card, so screen readers follow the menu; the
    // player card keeps focus while it is open.
    // Where Close is the only thing to press, it takes the focus.
    const btn = (onClose ? null : p.querySelector<HTMLButtonElement>(`button[data-i="${this.highlight}"]`)) ?? p.querySelector<HTMLButtonElement>(".close-btn");
    if (btn !== null && !onContent && !p.hidden && this.markCard === null && why === null && document.activeElement !== btn && !this.focusLog && !logFocused && !wpFocused && this.scrubFocus() === null) btn.focus({ preventScroll: true });
    // The chart's slider keeps focus through a rebuild (a reply arriving), as the scrub bar does.
    if (wpFocused) this.wp.live?.plot.focus({ preventScroll: true });
    // Q2: on opening the game log, focus goes to the list (it scrolls with the arrows, Page Up and Down, Home and End).
    const log = p.querySelector<HTMLElement>(".game-log");
    if (log !== null && (this.focusLog || logFocused)) log.focus({ preventScroll: true });
    this.focusLog = false;
  }

  /**
   * A phone sheet's pinned rows (Decision 10) follow the content instead when they would take more
   * than half the sheet (large text, the box score's tabs): "rows at the bottom" when the content is
   * short, "otherwise they follow the content and the screen scrolls" (Every screen), so no content
   * sits unreachable behind them. Short's split form has its own rule (fitSplitRows). Chunk 5's
   * sheets (box score and log, halftime, final, settings, controls) and Pause (R20 e: measured at
   * 320x480, its seed line sits under its pinned rows at 100% and 200% text); the others keep Decision 10.
   * The choice is made when the sheet opens and again on a resize or a text size change, never on a
   * box score tab change (R20 e), so the rows don't jump between tabs.
   */
  /** fitSheetRows' choice for the open sheet (the overlay itself, the window and text size it was made at). */
  private sheetRowsChoice: { readonly top: Overlay; readonly key: string; readonly follow: boolean } | null = null;

  private fitSheetRows(p: HTMLElement): void {
    const top = this.top();
    const id = top?.id;
    const mine = id === "box" || id === "halftime" || id === "end" || id === "settings" || id === "gamePace" || id === "controls" || id === "pause" || id === "simAhead";
    const rows = mine && this.phone() && !this.shortSplit() && p.classList.contains("phone-sheet") ? p.querySelector<HTMLElement>(":scope > section > .rows") : null;
    if (rows === null || top === undefined) return;
    const key = this.sizeKey();
    const kept = this.sheetRowsChoice;
    if (kept != null && kept.top === top && kept.key === key) {
      rows.classList.toggle("follow", kept.follow);
      return;
    }
    rows.classList.remove("follow");
    const follow = rows.offsetHeight > p.clientHeight / 2;
    rows.classList.toggle("follow", follow);
    this.sheetRowsChoice = { top, key, follow };
  }

  /** A team's nickname in a table header: on a phone with its code too, for fitPhoneTables. */
  private teamWord(t: { readonly nickname: string; readonly code?: string }): (HTMLElement | string)[] {
    return this.phone() && t.code !== undefined ? nameCode(t.nickname, t.code) : [t.nickname];
  }

  /**
   * The phone's face-off bands and tables (phone layout spec, Every screen; chunk 5), measured on the
   * live DOM after placement: each band at its phone height (pregame 140, halftime and final 160)
   * with its nicknames fitted (faceoff.ts fitFaceoffBand); then every table that carries codes shows
   * them where a nickname doesn't fit; then the dense tables (Dense tables on a phone). Desktop: the season stats tables only.
   */
  private fitPhoneTables(root: HTMLElement): void {
    // The season stats take one line a row or two on desktop as well.
    if (!this.phone()) {
      for (const table of root.querySelectorAll<HTMLElement>(".stat-table")) {
        const rule = franchiseRule(table);
        if (rule !== null) fitFranchiseTable(table, rule, false);
      }
      return;
    }
    // The band's words cap at 125% text (styles.css --fo-ts).
    const ts = Math.min(this.settings.textSize / 100, PHONE.labelTextCap);
    for (const band of root.querySelectorAll<HTMLElement>(".faceoff")) if (!band.classList.contains("intro-band")) fitFaceoffBand(band, band.classList.contains("week-hero") ? PHONE_FACEOFF.week : band.classList.contains("scored") ? PHONE_FACEOFF.hero : PHONE_FACEOFF.pregame, ts);
    for (const table of root.querySelectorAll<HTMLElement>("table")) {
      // A table of games has its own steps before the codes (fitFranchiseTable).
      if (table.querySelector(".nick") !== null && franchiseRule(table)?.form !== "game") {
        table.classList.remove("codes");
        if (tableOver(table)) table.classList.add("codes");
      }
      if (table.classList.contains("box")) fitDenseTable(table, this.settings.textSize >= 200);
      // Controls' two-column tables: when wider than the column, each row becomes two lines, the key or
      // action, then what it does (the dense-table rule's two-line form; no sideways scroll).
      if (table.classList.contains("keys")) {
        table.classList.remove("lines");
        if (tableOver(table)) table.classList.add("lines");
      }
      // The franchise's tables (chunk 6): the recap is always lines upright (the screen table), and so are a roster's season stats.
      const rule = franchiseRule(table);
      if (rule !== null) fitFranchiseTable(table, rule, this.settings.textSize >= 200 || (this.stacked() && (table.classList.contains("recap-table") || table.classList.contains("roster-stats"))));
    }
    fitPhoneTitles(root);
    for (const strip of root.querySelectorAll<HTMLElement>(".tabs")) fitTabs(strip);
    this.fitDraftBug(root);
    this.fitPhoneBoard(root);
    this.fitPhoneBars(root);
  }

  /**
   * The draft bug on a phone (screen table, Draft room: "A6 fit steps, then abbreviations"), measured:
   * "of 1,696" goes, "50 picks away" goes, the team at 16 px, then the next pick, which moves to its
   * own line under the digest, then the team's code, then the bug's words at 100% size (large text only). Where that still doesn't leave room for Compare and Menu beside it, they
   * take their own line and the steps start again.
   */
  private fitDraftBug(root: HTMLElement): void {
    for (const band of root.querySelectorAll<HTMLElement>(".phone-room > .draft-band")) {
      const bug = band.querySelector<HTMLElement>(".draft-bug");
      const room = band.parentElement;
      if (bug === null || room === null) continue;
      const steps = Array.from({ length: DRAFT_BUG_STEPS }, (_, i) => `bug-${i + 1}`);
      const over = (): boolean => bug.scrollWidth > bug.clientWidth + 0.5;
      for (const own of [false, true]) {
        room.classList.remove(...steps);
        band.classList.toggle("own-line", own);
        for (const step of steps) {
          if (!over()) break;
          room.classList.add(step);
        }
        if (!over()) break;
      }
    }
  }

  /**
   * The board on a phone (PH30): at the first of its forms that fits its sheet across, all of it, no
   * rank, no Use (his sheet has it), else two lines a row; 200% text always takes the last. Classes on
   * the one cached table, so 1,700 rows are never touched; measured once per width key and sort.
   */
  private fitPhoneBoard(root: HTMLElement): void {
    const room = this.fr.room;
    const table = root.querySelector<HTMLElement>(".phone-room .board-table");
    if (room === null || table === null) return;
    const forms = ["no-rank", "no-use", "lines"];
    const b = this.roomBoard();
    const key = `${this.trimKey(b.tab, b.rows)}|${room.sort}`;
    const wear = (n: number): void => forms.forEach((c, i) => table.classList.toggle(c, c === "lines" ? n === 3 : n > i && n < 3));
    let n = this.settings.textSize >= 200 ? 3 : room.phoneBoard?.key === key ? room.phoneBoard.form : -1;
    if (n < 0) {
      for (n = 0; n < 3; n++) {
        wear(n);
        if (!tableOver(table)) break;
      }
      room.phoneBoard = { key, form: n };
    }
    wear(n);
  }

  /**
   * The franchise screens' rows on a phone: notes under their labels, as Settings has them, so no row
   * runs wide; then the bars pinned at a screen's or sheet's bottom, where one over half of it tall
   * follows the content instead (R20 e).
   */
  private fitPhoneBars(root: HTMLElement): void {
    for (const rows of root.querySelectorAll<HTMLElement>(".rows-split .rows, .card-split .rows, .dashboard .rows, .draft-overlay-panel .rows")) rows.classList.add("notes-under");
    for (const bar of root.querySelectorAll<HTMLElement>(".key-legend, .draft-overlay-panel > .rows")) {
      bar.classList.remove("follow");
      const box = bar.closest<HTMLElement>(".draft-overlay-panel") ?? this.root.menu;
      if (box.clientHeight > 0 && bar.offsetHeight > box.clientHeight / 2) bar.classList.add("follow");
    }
  }

  /**
   * Every face-off band on `root` with its nicknames fitted to their halves (faceoff.ts
   * fitFaceoffNames). On a phone fitPhoneTables has already fitted them (fitFaceoffBand), so it is
   * desktop only. The key says whether the box score has arrived: Halftime grows when it does, and a
   * scrollbar that appears then narrows the band.
   */
  private fitDesktopFaceoffs(root: HTMLElement): void {
    // Most screens have no band: nothing to key or measure.
    if (this.phone() || root.querySelector(".faceoff") === null) return;
    fitFaceoffNames(root, (this.faceoffFit ??= new Map()), `${this.fitKey()}|${this.top()?.id ?? ""}|${document.fonts?.status ?? ""}|${this.boxNow() === null ? "" : "box"}`);
    // The wide stage's face-off sets both names at one size, the longer one's: neither team outranks the other.
    if (this.wide !== true) return;
    for (const band of root.querySelectorAll<HTMLElement>(".sf-hero > .faceoff:not(.scored), .toss > .faceoff, .intro-band")) {
      const names = [...band.querySelectorAll<HTMLElement>(".fo-name")];
      const least = Math.min(...names.map((n) => parseFloat(getComputedStyle(n).fontSize) || Infinity));
      if (Number.isFinite(least)) for (const n of names) n.style.fontSize = `${least}px`;
    }
  }

  /**
   * Short's Last play sheet (Chunk 3 rulings, R9; Open question 9): when its four rows don't fit the
   * pinned rows column, they drop to 44 px with 4 px gaps (short mode's tile step, still the target
   * minimum). If even that runs past the column's top, the column scrolls, held at its bottom, so Back
   * is never scrolled out of reach and the rows above it are a scroll away.
   */
  private fitSplitRows(): void {
    const col = this.shortSplit() ? this.root.panel.querySelector<HTMLElement>(".split-rows") : null;
    if (col === null) return;
    const rows = col.querySelector<HTMLElement>(".rows");
    col.classList.remove("rows-44", "rows-over");
    if (rows === null) return;
    const pad = parseFloat(getComputedStyle(col).paddingTop) || 0;
    const over = (): boolean => this.rectOf(rows).top < this.rectOf(col).top + pad - 0.5;
    if (!over()) return;
    col.classList.add("rows-44");
    if (!over()) return;
    col.classList.add("rows-over");
    col.scrollTop = col.scrollHeight;
  }

  /** GD24: on the wide stage only the command panel enters with the calling screen (the board stays put); a rebuild carries on from where it was. */
  private stageEnter(p: HTMLElement): void {
    const at = this.stageEnterAt ?? null;
    if (this.wide !== true || at === null) return;
    const elapsed = performance.now() - at;
    const menu = p.querySelector<HTMLElement>(".ov-menu");
    if (elapsed >= DUR.screen || this.reducedMotion()) this.stageEnterAt = null;
    else if (menu !== null) resume(menu, "stage-in", elapsed);
  }

  /**
   * GD9: a command is one line and never cut. One whose label and note don't fit side by side steps
   * its label down (.step), then lets its words wrap (.wrap), and past that puts its note under its label (.stack).
   */
  private fitCommands(root: HTMLElement): void {
    if (this.desk !== true) return;
    // Past the row's side padding counts too: scrollWidth alone would let the note run to the edge.
    const over = (row: HTMLElement): boolean => row.lastElementChild !== null && this.rectOf(row.lastElementChild).right > this.rectOf(row).right - ROW_PAD + 0.5;
    for (const list of root.querySelectorAll<HTMLElement>(".ov-menu > .rows, .sf-dock > .rows")) {
      const rows = [...list.querySelectorAll<HTMLElement>(".row")];
      list.classList.toggle("few", rows.length <= 4);
      if (rows.some(over)) list.classList.remove("few");
    }
    // A framed screen's commands are one list read down, so they step together: never two sizes in it.
    for (const list of root.querySelectorAll<HTMLElement>(".sf-dock > .rows")) {
      const rows = [...list.querySelectorAll<HTMLElement>(".row")];
      if (rows.some(over)) for (const row of rows) row.classList.add("step");
    }
    for (const row of root.querySelectorAll<HTMLElement>(".rows > .row")) {
      if (row.closest(".clip-sheet") !== null) continue;
      // The coordinator's note comes before the count of timeouts, which the scoreboard has.
      if (over(row)) row.querySelector(".pick-note")?.classList.add("short");
      for (const step of ["step", "wrap"]) {
        if (!over(row)) break;
        row.classList.add(step);
      }
    }
    // Still over, or a word wider than what is left for it: every note of that list goes under its label, so the list reads one way.
    const cut = (row: HTMLElement): boolean => over(row) || (row.classList.contains("wrap") && [...row.querySelectorAll<HTMLElement>(".label, .note, .reason")].some((el) => el.scrollWidth > el.clientWidth + 1));
    for (const list of root.querySelectorAll<HTMLElement>(".rows")) {
      if (list.closest(".clip-sheet") !== null) continue;
      const rows = [...list.querySelectorAll<HTMLElement>(".row")];
      if (rows.some(cut)) for (const row of rows) row.classList.add("wrap", "stack");
    }
  }

  /** Sheets (pause, details, box score) rise 12 px and fade in over dur.slow when they open; hide in one frame. */
  private sheetMotion(p: HTMLElement): void {
    const top = this.top();
    const was = this.sheetShown;
    this.sheetShown = top;
    if (top === was || this.reducedMotion()) return;
    if (top?.id === "pause" || top?.id === "details" || top?.id === "box") restartAnimation(p, "sheet-in");
  }

  /** Menu mode (no game): the screen fills #main-menu; no top bar, no field, no frame loop. */
  private renderMenu(kept: string | null = null): void {
    const top = this.top();
    // A finger holding a row keeps the highlight on it through a rebuild (the peek answering, its wait, the franchise probe).
    if (top?.id === "title" && this.autoHighlight && this.menuHeld == null) this.highlight = openingHighlight(this.screenModel() as ScreenModel, this.laterSaveRow());
    const menu = this.root.menu;
    this.captureHighlight();
    this.captureRoomScroll();
    this.captureTradeScroll();
    // A phone's sheet is one scroller, rebuilt with its screen: the same screen keeps its place.
    const byKey = this.revealPending;
    const sheetWas = this.phone() && this.menuShown?.top === top ? (menu.querySelector<HTMLElement>(".draft-overlay-panel")?.scrollTop ?? 0) : 0;
    // A legend key the keyboard reached keeps focus through the rebuild on the same screen.
    const was = document.activeElement;
    const same = this.menuShown !== null && this.menuShown.top === top;
    const held = legendButtonOf(was);
    const keep = kept ?? (same && this.tabFocus && held !== null && menu.contains(held) ? (held.dataset["key"] ?? held.dataset["act"] ?? null) : null);
    const wpFocused = this.wpFocused();
    const scrolled = this.frameScroll(menu);
    // The same player card drawn again (Move up, Automatic, its save) stays where it was scrolled to.
    const cardAt = same && (top?.id === "fCard" || top?.id === "faCard") && !this.revealPending ? menu.scrollTop : null;
    const manWas = cardMan(menu);
    const frame = this.menuFrame();
    markSentences(frame);
    menu.replaceChildren(frame);
    fitWpChart(frame);
    fitBackupFoot(menu);
    this.fitClipboard(frame);
    this.fitPhoneTables(frame);
    this.fitHeads(frame);
    fitPlayerCards(frame, this.settings.textSize >= 150);
    this.menuMotion(frame, top);
    this.fitCommands(frame);
    this.drawMenuField(frame);
    this.placeHighlights();
    this.keepFrameScroll(menu, scrolled);
    this.revealHighlight();
    this.root.markCard.replaceChildren();
    this.renderStatus();
    // After the status: its words make the page tall enough to hold the place.
    if (paged(menu, manWas)) this.toTop(menu);
    else if (cardAt !== null) menu.scrollTop = cardAt;
    if (top?.id === "fRoster" && top.found?.scroll === null) top.found.scroll = menu.scrollTop;
    this.drawMenuArt();
    this.placeRoomScroll(this.phone() ? byKey : this.revealPending);
    this.placeTradeScroll();
    this.revealTradeLine();
    this.revealTradeAnswer();
    if (this.phone()) this.placePhoneSheet(sheetWas, byKey);
    if (this.fitRoom() || this.fitBoardWidth() || this.fitBracket()) return this.renderMenu(keep);
    // F8: the bracket's connectors need the games' measured places; face-off names fit their halves.
    drawBracketLinks(menu, this.pageK());
    this.fitDesktopFaceoffs(menu);
    this.focusMenuScreen(keep);
    this.keepFrameFocus(menu, scrolled);
    if (wpFocused) this.wp.live?.plot.focus({ preventScroll: true });
  }

  /** A header line that would take over a quarter of the window keeps only Close; its title, in the content now, is fitted again. */
  private fitHeads(root: HTMLElement): void {
    if (fitHeadLines(root, () => this.pageNow().height) && this.phone()) fitPhoneTitles(root);
  }

  /** The height a pinned header line covers at the top of `box`. */
  private headClear(box: HTMLElement): number {
    const head = [...box.querySelectorAll<HTMLElement>(".head-line")].find((k) => k.closest("[inert]") === null && k.closest(".draft-overlay-panel") === null && k.closest(".room-detail") === null);
    return head === undefined ? 0 : this.rectOf(head).height;
  }

  /** A phone sheet's scroll after a rebuild: back where it was, then a cursor key's line clear of the pinned bar. */
  private placePhoneSheet(at: number, byKey: boolean): void {
    const panel = this.root.menu.querySelector<HTMLElement>(".draft-overlay-panel");
    if (panel === null) return;
    panel.scrollTop = this.sheetToTop ? 0 : at;
    this.sheetToTop = false;
    if (!byKey) return;
    const line = panel.querySelector<HTMLElement>("tr.sel");
    if (line === null) return;
    const bar = panel.querySelector<HTMLElement>(".key-legend:not(.follow)");
    const box = this.rectOf(panel);
    const row = this.rectOf(line);
    const bottom = box.bottom - (bar?.offsetHeight ?? 0);
    const top = box.top + (panel.querySelector<HTMLElement>(".head-line")?.offsetHeight ?? 0);
    if (row.top < top) panel.scrollTop += row.top - top;
    else if (row.bottom > bottom) panel.scrollTop += row.bottom - bottom;
  }
  /** placePhoneSheet: the next build shows its top (Compare teams upright: a tap's answer is there). */
  private sheetToTop = false;

  /**
   * Keyboard focus on a menu-mode screen: the highlighted row; on a table screen (F4, F5c3, F5d,
   * F9) the selected line, so screen readers land on it (the unit tab when the table is empty).
   * `keep`: the data-key (or data-act) of a legend key that had focus before the rebuild. The draft room keeps
   * its board focus (placeRoomScroll).
   */
  private focusMenuScreen(keep: string | null): void {
    const menu = this.root.menu;
    const scope = menu.querySelector<HTMLElement>(".draft-overlay") ?? menu;
    const kept = keep === null ? undefined : (scope.querySelectorAll<HTMLElement>(`button[data-key="${keep}"]`)[0] ?? scope.querySelectorAll<HTMLElement>(`button[data-act="${keep}"]`)[0]);
    const focus = (el: HTMLElement | null | undefined): void => {
      if (el !== null && el !== undefined && document.activeElement !== el) el.focus({ preventScroll: true });
    };
    if (kept !== undefined && legendButtonOf(kept) === kept) return focus(kept);
    if (this.top()?.id === "draft") return;
    const btn = scope.querySelector<HTMLButtonElement>(`button[data-i="${this.highlight}"]`);
    if (btn !== null) return focus(btn);
    const grid = this.top()?.id === "freeAgents" || this.top()?.id === "whoGoes" ? scope.querySelector<HTMLElement>(".free-agents") : null;
    if (grid !== null) return focus(grid);
    const line = [...scope.querySelectorAll<HTMLElement>("tr"), ...scope.querySelectorAll<HTMLElement>(".br-game")].find((tr) => tr.classList.contains("sel"));
    if (line !== undefined) {
      line.setAttribute("tabindex", "-1");
      return focus(line);
    }
    focus([...scope.querySelectorAll<HTMLElement>("button")].find((b) => b.classList.contains("tab") && b.classList.contains("sel")) ?? scope.querySelector<HTMLElement>(".legend-key") ?? scope.querySelector<HTMLElement>(".close-btn"));
  }

  /**
   * Menu-mode motion (DESIGN.md Main menu, menu.enter; Screen transitions, menu mode). The main
   * menu's entrance runs on its first show after load only; a new screen enters from 24 px right,
   * Back from 24 px left. Rebuilds of the same screen start nothing. Reduced motion: none of it.
   */
  private menuMotion(frame: HTMLElement, top: Overlay | undefined): void {
    const now = performance.now();
    const still = this.reducedMotion();
    const depth = this.stack.length;
    const last = this.menuShown;
    this.menuShown = { top, depth };
    if (this.splashScreen() && this.loading === null && top?.id === "title") {
      if (this.heroEnter === undefined) this.heroEnter = still ? null : now;
      // menu.clip (spec Entrance, CL21): open while loading, it shuts when the rows first show, in the
      // frame that takes the entrance (its snap runs from 280 ms); under reduced motion in one frame.
      if (this.clipShut !== true) {
        this.clipShut = true;
        frame.querySelector<HTMLElement>(".clip")?.classList.remove("open");
      }
      const at = this.heroEnter;
      if (at !== null && now - at < MENU_ENTER.wordmarkMs + MENU_ENTER.rowsAt) {
        resume(frame, "enter", now - at);
        const rows = frame.querySelector<HTMLElement>(".rows");
        // The rows enter as in Rows, Menu change, starting at 240 ms.
        if (rows !== null) resume(rows, "enter", now - at - MENU_ENTER.rowsAt);
        return;
      }
      this.heroEnter = null;
    }
    if (still || last === null || last.top === top) return;
    restartAnimation(frame, depth < last.depth ? "push-back" : "push-in");
  }

  /** The splash from first paint until a screen other than the main menu is up (no bare frame while loading). */
  private splashScreen(): boolean {
    return this.fatal === null && (this.loading !== null || this.stack.length === 0 || this.top()?.id === "title");
  }

  /**
   * The main menu's layout on a phone (phone layout spec, Every screen, Main menu; clipboard spec
   * revision 2): upright, one column; sideways, the turned board with the rows in the side column's
   * width (--menu-side), two columns when the turned sheet holds the side column, 16 px and 200 px of
   * brand (sheetColumns, at any text size). Null on desktop.
   */
  private phoneMenuLayout(): { readonly mode: "stacked" | "short"; readonly band: "one" | "two"; readonly side: number } | null {
    if (this.stacked()) return { mode: "stacked", band: "one", side: 0 };
    const geo = this.short() ? this.shortGeo : null;
    if (geo == null) return null;
    const side = shortSideWidth(geo.width - geo.insets.left - geo.insets.right);
    const b = boardBox({ windowWidth: geo.width, windowHeight: geo.height, insets: geo.insets, device: "sideways", form: "turned" });
    return { mode: "short", band: sheetColumns({ innerW: b.inner.w, rowsWidth: side, gap: CLIPBOARD.shortGap }).band, side };
  }

  private menuFrame(): HTMLElement {
    if (this.splashScreen()) {
      // The clipboard: the board, the clip (open until the rows first show), the sheet. fitClipboard,
      // once the sheet is in the page, sets the form, the board's size, the columns, the fit steps and
      // whether the play shows.
      const ph = this.phoneMenuLayout();
      const frame = h(
        "div",
        { class: "menu-frame splash" },
        h(
          "div",
          { class: "clip-board" },
          clipSvg(this.clipShut !== true),
          h(
            "div",
            { class: "clip-sheet" },
            h(
              "div",
              { class: "menu-band" },
              h("div", { class: "menu-brand" }, ...this.splashBrand()),
              h("div", { class: "menu-rows-col" }, ...this.splashRows()),
            ),
          ),
        ),
      );
      if (ph?.mode === "short") frame.style.setProperty("--menu-side", `${ph.side}px`);
      return frame;
    }
    const top = this.top();
    if (this.fatal !== null || top === undefined) {
      const f = this.fatal;
      return h("div", { class: "menu-frame narrow" }, h("h1", { class: "menu-title" }, f?.title ?? "Clipboard Football"), ...(f?.lines ?? []).map((l) => h("p", { class: "soft" }, l)));
    }
    const draft = this.draftFrame(top);
    if (draft !== null) return draft;
    const model = this.screenModel() as ScreenModel;
    const kind = this.frameKind(top);
    if (kind !== null) return this.stageFrame(kind, top, model, h("h1", {}, model.title));
    if (top.id === "backup" || top.id === "loadConfirm") {
      return h("div", { class: "menu-frame narrow" }, this.heading(top, h("h1", { class: `menu-title${top.id === "loadConfirm" ? " load-title" : ""}` }, model.title)), h("section", { class: "sheet backup-sheet" }, ...this.backup.body(top), h("div", { class: "backup-foot" }, this.screenRows(top, model), h("p", { class: "status", role: "status" }))), this.footer(false));
    }
    return h(
      "div",
      { class: `menu-frame${NARROW_MENU_SCREENS.has(top.id) ? " narrow" : ""}${top.id === "faCard" || (top.id === "fCard" && this.orderAt(top)?.roster.facts !== undefined) ? " lineups card-frame" : ""}${this.phone() && SPLIT_MENU_SCREENS.has(top.id) ? " rows-split" : ""}${this.phone() && (top.id === "fCard" || top.id === "faCard") ? " card-split" : ""}${top.id === "moveSheet" ? " move-sheet" : ""}` },
      // Pregame: the face-off is the title; the screen title shrinks to a type.label line.
      this.heading(top, top.id === "pregame" ? h("h1", { class: "pregame-label" }, model.title) : h("h1", { class: `menu-title${top.id === "guy" ? " guy-title" : ""}` }, model.title)),
      // Pregame's sheet is marked so the sideways form can put the tape and the rows side by side (styles.css).
      h("section", { class: top.id === "pregame" ? "sheet pregame-sheet" : "sheet" }, ...(model.lines ?? []).map((l) => h("p", { class: "soft mono seeds" }, l)), ...this.screenBody(top), top.id === "franchiseTeam" ? this.keyLegend(this.drawn(top, model), model.title) : this.screenRows(top, model), ...this.afterRows(top), h("p", { class: "status", role: "status" })),
      this.footer(false),
    );
  }

  // ------------------------------------------------------------ slice 2 rendering (the dashboard frame, A1)

  /** The slice 2 screens' frames; null for any other screen (the generic menu frame draws it). */
  private draftFrame(top: Overlay): HTMLElement | null {
    switch (top.id) {
      case "draft":
        return this.roomFrame(true);
      case "draftMenu":
      case "draftAutoConfirm":
      case "draftLog":
      case "compare": {
        const frame = this.roomFrame(false);
        const model = this.screenModel() as ScreenModel;
        const wide = top.id === "compare" || top.id === "draftLog";
        const panel = h(
          "section",
          { class: `draft-overlay-panel${wide ? " wide" : ""}`, role: "dialog", "aria-modal": "true", "aria-label": model.title },
          this.heading(top, h("h2", { class: "menu-title" }, model.title)),
          ...(model.lines ?? []).map((l) => h("p", { class: "soft mono seeds" }, l)),
          ...(model.body ?? []).map((l) => h("p", {}, l)),
          ...(top.id === "compare" ? this.compareBody(top) : top.id === "draftLog" ? this.logBody(top) : []),
          // A table overlay's legend is last, pinned to the overlay's bottom edge (CSS): the status line sits above it.
          ...(wide ? [h("p", { class: "status", role: "status" }), this.keyLegend(this.drawn(top, model), model.title)] : [this.rowsGroup(model.title, drawnRows(top.id, model.rows)), h("p", { class: "status", role: "status" })]),
        );
        return h("div", { class: "draft-stack" }, frame, h("div", { class: "draft-overlay" }, panel));
      }
      case "draftRecap":
        return this.recapFrame();
      case "fRoster":
        return this.rosterFrame(top);
      default:
        return this.seasonFrame(top);
    }
  }

  // ------------------------------------------------------------ slice 3 rendering (the season, F7 to F12)

  /** The slice 3 screens' frames; null for any other screen. */
  private seasonFrame(top: Overlay): HTMLElement | null {
    switch (top.id) {
      case "hub":
        return this.hubFrame();
      case "league":
        return this.leagueFrame(top);
      case "weekResults":
        return this.weekFrame(top);
      case "champion":
        return this.championFrame();
      case "fBox":
        return this.boxFrame(top);
      case "trade":
        return this.tradeFrame(top.t, true);
      case "tradePartner":
        return this.tradePartnerFrame(top);
      case "freeAgents":
        return this.freeFrame(top);
      case "whoGoes":
        return this.whoFrame(top);
      case "franchiseMenu": {
        // An overlay, like the pause menu, over the screen it was opened from (the hub, the recap or week results).
        const under = this.stack.at(-2);
        const below = under === undefined ? null : under.id === "draftRecap" ? this.recapFrame() : this.seasonFrame(under);
        const model = this.screenModel() as ScreenModel;
        // Not in a season from before M5, which uses none of that data.
        const credit = this.fr.season?.view == null || this.health() !== undefined;
        const panel = h(
          "section",
          { class: "draft-overlay-panel", role: "dialog", "aria-modal": "true", "aria-label": model.title },
          this.heading(top, h("h2", { class: "menu-title" }, model.title)),
          ...(model.lines ?? []).map((l) => h("p", { class: "soft mono seeds" }, l)),
          this.screenRows(top, model),
          h("p", { class: `status${credit ? " slim" : ""}`, role: "status" }),
          !credit ? null : h("p", { class: "small soft data-credit" }, DATA_CREDIT),
        );
        return h("div", { class: "draft-stack" }, below === null ? null : inertBelow(below), h("div", { class: "draft-overlay" }, panel));
      }
      default:
        return null;
    }
  }

  /** On a phone, the team code that stands in for a nickname that doesn't fit. */
  private readonly phoneCode = (nickname: string): string | undefined => (this.phone() ? this.ui?.teamCodes?.[nickname] : undefined);

  /** What each team wears in a franchise game (matchupInk). */
  private seasonInks(g: Readonly<Record<Side, TeamId>>): Record<Side, TeamInk> {
    const slot = (id: TeamId): number => slotOf(this.seasonNick(id), teamSlot(id));
    return matchupInk(slot(g.away), slot(g.home));
  }

  /** A franchise team as the face-off draws it: its matchup colors, the city with the record (or the seed and record in the playoffs). */
  private seasonFaceoff(game: WeekGame, playoffs: boolean): Record<Side, FaceoffTeam> {
    const s = this.fr.season;
    const inks = this.seasonInks(game);
    const t = (side: Side): FaceoffTeam => {
      const id = game[side];
      const team = this.seasonTeam(id);
      const st = standingOf(s?.standings ?? null, id);
      const seed = playoffs ? seedOf(s?.standings ?? null, id) : null;
      const record = st === undefined ? "" : wlt(st);
      const place = [seed === null ? "" : `Seed ${seed},`, team === undefined ? "" : placeOf(team.nickname, team.place), record].filter((x) => x !== "").join(" ");
      const nickname = team?.nickname ?? id;
      // On a phone the record never breaks at its hyphens, and the code stands in for a nickname that doesn't fit (R18).
      const code = this.ui?.teamCodes?.[nickname];
      return { fill: inks[side].fill, ring: inks[side].ring, place, nickname, ...(this.phone() ? { ...(record === "" ? {} : { record }), ...(code === undefined ? {} : { code }) } : {}) };
    };
    return { away: t("away"), home: t("home") };
  }

  /** F7: the hub. */
  private hubFrame(): HTMLElement {
    const s = this.fr.season;
    const v = s?.view ?? null;
    const me = this.userTeamId();
    const model = this.hubModel();
    const st = this.hubNow();
    const nick = me === null ? "" : this.seasonNick(me);
    const mine = me === null ? undefined : standingOf(s?.standings ?? null, me);
    const place = me === null || s?.standings === null || s?.standings === undefined ? "" : divisionPlaceText(s.standings, me, this.fr.league);
    const title = h("h1", { class: "menu-title hub-title" }, nick, mine === undefined ? null : h("span", { class: "hub-record" }, ` ${wlt(mine)}`));
    const week = v === null ? null : weekText(v, s?.bracket ?? null);
    const state = st !== null && v !== null && me !== null ? this.hubBand(st, me) : [];
    const side = h("div", { class: "hub-side" });
    const standings = s?.standings ?? null;
    if (standings !== null && me !== null && v !== null) {
      if (v.phase === "playoffs") {
        const conf = standings.conferences.find((c) => c.order.some((p) => p.teamId === me))?.conference;
        const part = playoffPicture(standings, this.fr.league, byeCount(s?.bracket ?? null)).find((p) => p.heading === (conf === undefined ? "" : conferenceNameOf(this.fr.league, conf)));
        if (part !== undefined) side.append(h("p", { class: "section-label" }, `${part.heading} seeds`), h("section", { class: "sheet hub-sheet" }, hubSeedsTable(part, me, (id) => this.seasonNick(id))));
      } else {
        const g = standingsDivisions(standings, me, this.fr.league)[0];
        if (g !== undefined) side.append(h("p", { class: "section-label" }, g.heading), h("section", { class: "sheet hub-sheet" }, hubDivisionTable(g, me, (id) => this.seasonNick(id))));
      }
      const last = lastResultLine(v, me, (id) => this.seasonNick(id));
      if (last !== null) side.append(h("p", { class: "note hub-line" }, last));
      const guy = this.training()?.project ?? null;
      const his = guy === null ? null : seasonLineText(guy);
      if (his !== null) side.append(h("p", { class: "note hub-line" }, his));
      if (v.phase === "regularSeason") side.append(h("p", { class: "note hub-line" }, seedTodayLine(standings, me)));
    } else side.append(h("p", { class: "soft" }, "Loading the season..."));
    const group = this.rowsGroup(model.title, model.rows);
    // Large text on a phone: a note beside its label leaves neither enough width, so it goes under.
    if (this.phone() && this.settings.textSize > 100) group.classList.add("notes-under");
    const status = h("p", { class: "status", role: "status" });
    if (this.desk === true && stageFrameKind("hub", this.wide === true) === "hero") return this.hubStage({ me, title, week, place, state, side, rows: group, status });
    const rows = h("div", { class: "hub-rows" }, group);
    return h(
      "div",
      { class: `menu-frame dashboard hub-frame${this.health() === undefined ? "" : " lineups"}` },
      h("div", { class: "hub-head" }, title, place === "" ? null : h("span", { class: "note" }, place), week === null ? null : h("span", { class: "hub-week" }, week)),
      ...state,
      ...this.restartLine(),
      // The choices come right after the band; a sideways phone has them at the right, beside the table.
      h("div", { class: "hub-cols" }, ...(this.short() ? [side, rows] : [rows, side])),
      status,
    );
  }

  /**
   * GD45: the hub on the wide stage, a hero screen like Pregame: this week's face-off across the
   * window, or with no game to show one slab in your team's color; your season on the left under it,
   * the commands docked right.
   */
  private hubStage(o: { readonly me: TeamId | null; readonly title: HTMLElement; readonly week: string | null; readonly place: string; readonly state: readonly HTMLElement[]; readonly side: HTMLElement; readonly rows: HTMLElement; readonly status: HTMLElement }): HTMLElement {
    const matchup = o.state.map((el) => el.querySelector<HTMLElement>(".faceoff")).find((el) => el != null) ?? null;
    const meTeam = o.me === null ? undefined : this.seasonTeam(o.me);
    const slab = matchup === null ? h("div", { class: "hub-slab" }, h("p", { class: "fo-city" }, meTeam === undefined ? "" : placeOf(meTeam.nickname, meTeam.place)), o.title) : null;
    if (slab !== null && o.me !== null) this.slabInk(slab, ownInk(o.me, this.seasonNick(o.me)));
    const band = matchup ?? slab;
    const hero = h("div", { class: "sf-hero" }, o.week === null || o.week === "" ? null : h("p", { class: "sf-title" }, o.week), band);
    for (const el of [hero, band]) el?.style.setProperty("--fo-h", `${heroBandHeight(this.pageNow().height, "hub")}px`);
    // "Your season is over. 11-6, 1st in the ..." already says the place.
    const said = matchup === null && o.state.some((el) => (el.textContent ?? "").includes(o.place));
    const place = said ? null : h("p", { class: "hub-place" }, o.place);
    // Seven rows fill the dock at 720 px tall, with no room for a line under them: the status is over your season.
    // Its own class keeps its room when the hub lies behind the Franchise menu (inertBelow takes .status off).
    o.status.classList.add("hub-status");
    const body = h("div", { class: "sf-body", tabindex: "0", role: "region", "aria-label": "Your season" }, ...(matchup === null ? o.state : []), o.status, ...this.restartLine(), h("div", { class: "hub-standing" }, matchup === null ? null : o.title, place), o.side);
    return h("div", { class: `menu-frame stage-frame hero${this.health() === undefined ? "" : " lineups"}`, "data-screen": "hub" }, hero, this.growText(body), h("section", { class: "sf-dock", "aria-label": "Franchise" }, o.rows), this.footer(false));
  }

  /** F7's band or its stage line, by state (F7 States). */
  private hubBand(st: HubState, me: TeamId): HTMLElement[] {
    const s = this.fr.season;
    const v = s?.view;
    if (s === null || s === undefined || v === null || v === undefined) return [];
    const nick = (id: TeamId): string => this.seasonNick(id);
    switch (st.kind) {
      case "game":
      case "inProgress": {
        if (st.game === null) return [];
        const side: Side = st.game.home === me ? "home" : "away";
        return [h("div", { class: "hub-band" }, faceoffBand(this.seasonFaceoff(st.game, st.playoffs), { you: side }))];
      }
      case "bye":
        return [h("p", { class: "hub-result" }, "Bye week.")];
      case "firstRoundBye":
        return [h("p", { class: "hub-result" }, "First-round bye.")];
      case "ownFinal":
        return [h("p", { class: "hub-result" }, st.result === null ? "Your game is final." : `Your game: ${scoreLine(st.result, nick)}.`)];
      case "out":
        return [h("p", { class: "hub-result" }, s.standings === null ? "Your season is over." : seasonOverLine(s.standings, me, this.fr.league))];
      case "complete": {
        const champ = s.bracket?.champion ?? null;
        const title = titleGameName(s.bracket);
        return [
          champ === null ? null : h("div", { class: "hub-band hub-champion" }, championBlock(this.seasonTeam(champ), champ, champ === me), title === null ? null : h("p", { class: "hub-result" }, `${title} champions`)),
          h("p", { class: "note" }, "More seasons come with a later update."),
        ].filter((x): x is HTMLElement => x !== null);
      }
    }
  }

  /** F8: League, four tabs in one frame; the page may scroll, the legend is sticky (A1). */
  private leagueFrame(top: Extract<Overlay, { id: "league" }>): HTMLElement {
    const s = this.fr.season;
    const me = this.userTeamId();
    const model = this.leagueModel(top);
    if (top.tab !== 2) this.bracketShownTable = null;
    const frame = h("div", { class: `menu-frame dashboard league-frame${top.tab === LEADERS_TAB ? " on-leaders" : ""}` }, this.heading(top, h("h1", { class: "menu-title" }, "League")));
    frame.append(
      tabStrip(
        LEAGUE_TABS.map((t, i) => ({ label: t, name: `${i + 1} ${t}` })),
        top.tab,
        "League tabs",
        (i) => {
          this.leagueSetTab(top, i);
          this.render();
        },
      ),
    );
    const nick = (id: TeamId): string => this.seasonNick(id);
    const views = LEAGUE_VIEWS[top.tab] ?? [];
    const viewName = views[top.views[top.tab] ?? 0] ?? "";
    const onRow = (i: number): void => {
      if (top.sel === i) return this.leagueOpen(top);
      top.sel = i;
      this.render();
    };
    const pick = { sel: top.sel, userTeam: me ?? "", nick, onRow, code: this.phoneCode };
    const head = (left: string, right = ""): HTMLElement => h("div", { class: "board-head" }, h("span", { class: "small" }, left), right === "" ? null : h("span", { class: "small" }, right));
    const body: (HTMLElement | null)[] = [];
    const v = s?.view ?? null;
    const st = s?.standings ?? null;
    if (s === null || me === null) body.push(h("p", { class: "soft" }, "Working..."));
    else if (top.tab === 0) {
      if (st === null) body.push(h("p", { class: "soft" }, "Working..."));
      else {
        const view = top.views[0] ?? 0;
        const t = view === 2 ? pictureTable(playoffPicture(st, this.fr.league, byeCount(s.bracket)), pick) : standingsTable(view === 1 ? conferenceGroups(st, this.fr.league) : standingsDivisions(st, me, this.fr.league), pick);
        body.push(head(`View: ${viewName}`), h("section", { class: "sheet league-sheet" }, t.table));
      }
    } else if (top.tab === 1) {
      if (v === null) body.push(h("p", { class: "soft" }, "Working..."));
      else if ((top.views[1] ?? 0) === 0) body.push(head(`View: ${viewName}`), h("section", { class: "sheet league-sheet" }, myScheduleTable(myScheduleLines(v, me), st, pick)));
      else {
        const lines = weekScheduleLines(v, top.week);
        body.push(head(`View: ${viewName}`, `Week ${top.week} of ${v.weeks}`), h("section", { class: "sheet league-sheet" }, lines.length === 0 ? h("p", { class: "soft" }, "No games this week.") : weekScheduleTable(lines, pick)));
      }
    } else if (top.tab === 2) {
      const b = s.bracket;
      if (b === null) body.push(h("p", { class: "soft" }, "Working..."));
      else {
        const cols = bracketColumns(b, this.fr.league);
        const asTable = this.bracketAsTable();
        // A switch between the stage and the table (a resize, the text size, the fit step) keeps the highlight on the same game.
        if (this.bracketShownTable !== null && this.bracketShownTable !== asTable) top.sel = bracketSelAcross(cols, top.sel, this.bracketShownTable, asTable);
        this.bracketShownTable = asTable;
        const champion = b.champion === null ? null : { id: b.champion, team: this.seasonTeam(b.champion) };
        const title = titleGameName(b);
        const heading = b.provisional ? "If the season ended today" : title === null ? "Playoffs" : `Playoffs: ${title}`;
        body.push(
          h("p", { class: "section-label bracket-head" }, heading),
          asTable ? h("section", { class: "sheet league-sheet" }, bracketTable(tableColumns(cols), { ...pick, sel: top.sel, conferenceName: (id) => conferenceNameOf(this.fr.league, id), champion })) : bracketView(cols, { ...pick, sel: top.sel, provisional: b.provisional, conferenceName: (id) => conferenceNameOf(this.fr.league, id), champion }),
        );
      }
    } else if (top.tab === LEADERS_TAB) {
      const state = this.leadersState();
      if (!state.shown || s.leaders === undefined) body.push(h("section", { class: "sheet league-sheet" }, h("p", { class: "soft" }, state.shown ? "Working..." : state.words)));
      else body.push(head(`View: ${viewName}`, coversText(state)), h("section", { class: "sheet league-sheet" }, leadersTable(s.leaders, top.views[LEADERS_TAB] ?? 0, viewName, pick)));
    } else {
      if (s.summaries === null) body.push(h("p", { class: "soft" }, "Working..."));
      else {
        const sort = this.teamsSort(top);
        const order = teamsOrder(s.summaries, st, s.teams, sort);
        body.push(head(`Sort: ${TEAMS_SORT_LABEL[sort]}`, "Averages are of each team's projected starters."), h("section", { class: "sheet league-sheet" }, this.markSorted(teamsTable(order, st, { ...pick, ...(!this.phone() && this.settings.textSize >= 150 ? { keep: sort === "offense" || sort === "defense" || sort === "specialTeams" ? [sort] : [] } : {}) }), sort)));
      }
    }
    // The status line sits under the view line, above the sheet, so it shows without scrolling the page.
    const parts = body.filter((x): x is HTMLElement => x !== null);
    const at = parts.findIndex((x) => x.classList.contains("sheet") || x.classList.contains("bracket-wrap"));
    parts.splice(at < 0 ? parts.length : at, 0, h("p", { class: "status league-status", role: "status" }));
    frame.append(...parts, this.keyLegend(this.drawn(top, model), "League keys", { "1": "1 to 5" }));
    return frame;
  }

  /** On a phone a Teams or Compare table says which column it is sorted by, so the fit never drops it (PH30). */
  private markSorted(table: HTMLElement, sort: string): HTMLElement {
    const at = { team: 3, offense: 4, defense: 5, specialTeams: 6 }[sort];
    if (this.phone() && at !== undefined) table.dataset["sorted"] = String(at);
    return table;
  }

  /** F11: week results. */
  private weekFrame(top: Extract<Overlay, { id: "weekResults" }>): HTMLElement {
    const s = this.fr.season;
    const w = s?.week ?? null;
    const me = this.userTeamId();
    const model = this.weekModel(top);
    const frame = h("div", { class: `menu-frame dashboard week-frame${this.health() === undefined ? "" : " week-health"}` });
    if (s === null || w === null || me === null) {
      frame.append(h("h1", { class: "menu-title" }, "Week results"), h("p", { class: "soft" }, "Working..."), h("p", { class: "status", role: "status" }), this.keyLegend(model, "Week results keys"));
      return frame;
    }
    const final = w.games.filter((g) => w.results.has(g.id)).length;
    const words = progressText(final, w.games.length);
    frame.append(h("div", { class: "week-head" }, h("h1", { class: "menu-title" }, weekResultsTitle({ week: w.week, round: w.round })), progressBar(final, w.games.length, words)));
    const mine = w.games.find((g) => g.home === me || g.away === me);
    if (mine === undefined) frame.append(h("p", { class: "hub-result" }, w.round === null ? "Bye week." : "No game of yours this round."));
    else {
      const r = w.results.get(mine.id);
      const band = faceoffBand(this.seasonFaceoff(mine, w.round !== null), { you: mine.home === me ? "home" : "away", ...(r === undefined ? {} : { scores: r.score }) });
      const vs = band.querySelector<HTMLElement>(".fo-vs");
      if (vs !== null && r !== undefined) {
        vs.textContent = r.overtime ? "FINAL OT" : "FINAL";
        vs.classList.add("final");
      }
      band.classList.add("week-hero");
      // The band is read only; a click is a pointer shortcut to your game's box score (the table's first line has it too).
      if (r !== undefined) band.addEventListener("click", () => this.openOverlay({ id: "fBox", result: r }));
      frame.append(band);
    }
    // Once the week is done (its replies are in): his training, his game and, simmed, his first star play.
    if (w.done) for (const l of [...weekLines(this.training(), w.trainingWeek, w.results), ...(mine !== undefined && this.health()?.game?.gameId === mine.id ? gameHurtLines(this.health()?.game) : [])]) frame.append(h("p", { class: "note week-guy" }, l));
    const nick = (id: TeamId): string => this.seasonNick(id);
    const table = weekResultsTable(w.games, {
      sel: top.sel,
      userTeam: me,
      nick,
      code: this.phoneCode,
      results: w.results,
      status: (g) => gameStatus(w.results.get(g.id), { running: w.running === g.id || (!w.done && w.queue.includes(g.id)), failed: w.failed.has(g.id) }),
      onRow: (i) => {
        if (top.sel === i) return this.pick("Enter");
        top.sel = i;
        this.render();
      },
    });
    frame.append(h("section", { class: "sheet week-sheet" }, table), h("p", { class: "status", role: "status" }), this.keyLegend(model, "Week results keys"));
    return frame;
  }

  /** F11's model: Continue is off while games run; Box score is off on a game not final. */
  private weekModel(top: Extract<Overlay, { id: "weekResults" }>): ScreenModel {
    const w = this.fr.season?.week;
    const g = w?.games[top.sel];
    const r = g === undefined ? undefined : w?.results.get(g.id);
    return weekResultsScreen({ running: w === null || w === undefined || !w.done, canOpen: r !== undefined, openReason: g === undefined ? "no games" : w?.failed.has(g.id) === true ? "this game couldn't be simmed" : "not played yet" });
  }

  /** F12: the champion's block full width, the title game's name above it, the final score under it; rows Continue and Bracket. */
  private championFrame(): HTMLElement {
    const s = this.fr.season;
    const b = s?.bracket ?? null;
    const model = this.screenModel() as ScreenModel;
    const frame = h("div", { class: "menu-frame dashboard champion-frame" });
    const champ = b?.champion ?? null;
    if (b === null || champ === null) {
      frame.append(h("h1", { class: "menu-title" }, "Champions"), h("p", { class: "soft" }, "Working..."), this.rowsGroup(model.title, model.rows), h("p", { class: "status", role: "status" }));
      return frame;
    }
    const title = titleGameName(b) ?? "";
    const block = championBlock(this.seasonTeam(champ), champ, champ === this.userTeamId());
    block.setAttribute("role", "img");
    const champTeam = this.seasonTeam(champ);
    block.setAttribute("aria-label", `${champTeam === undefined ? "" : placeOf(champTeam.nickname, champTeam.place)} ${this.seasonNick(champ)}, ${title} champions`);
    // The block wipes in once (dur.wipe, ease.out), as a moment banner does; static with reduced motion.
    const now = performance.now();
    this.champAt ??= now;
    if (!this.reducedMotion() && now - this.champAt < DUR.wipe) resume(block, "champ-wipe", now - this.champAt);
    const line = championLine(b, (id) => this.seasonNick(id));
    frame.append(h("h1", { class: "menu-title champion-title" }, `${title} champions`), block, line === null ? "" : h("p", { class: "champion-score" }, line), this.rowsGroup(model.title, model.rows), h("p", { class: "status", role: "status" }));
    return frame;
  }

  /** A franchise game's box score: the line score and the Team tab's lines (core FC1: no player lines, no drives). */
  private boxFrame(top: Extract<Overlay, { id: "fBox" }>): HTMLElement {
    const r = top.result;
    const reg = this.ui?.rules.game.regulationPeriods ?? 4;
    const periods = Math.max(r.box.home.byPeriod.length, r.box.away.byPeriod.length);
    const nick = (id: TeamId): string => this.seasonNick(id);
    const playoff = r.gameId.startsWith("post");
    const where = playoff ? (this.fr.season?.bracket?.rounds.find((x) => x.week === r.week)?.name ?? "Playoffs") : `Week ${r.week}`;
    return h(
      "div",
      { class: "menu-frame dashboard box-frame" },
      this.heading(top, h("h1", { class: "menu-title" }, "Box score")),
      h("p", { class: "note" }, `${nick(r.away)} at ${nick(r.home)}, ${where}. ${r.overtime ? "Final, OT." : "Final."}`),
      h("section", { class: "sheet box-sheet" }, ...this.withWp(boxView(r, periodHeads(periods, reg), nick), r)),
      h("p", { class: "status", role: "status" }),
    );
  }

  /** The room's legend (hud.legend): one button per choice, the key and its label; off ones say why in their name. */
  private roomLegend(model: ScreenModel): HTMLElement {
    // Esc Menu is already at the right of the top band: the legend leaves it out (spec F5 Legend).
    return this.keyLegend({ ...model, rows: model.rows.filter((r) => r.key !== "Esc") }, "Draft room keys");
  }

  /**
   * A1: the choices beside a table's cursor as key hints, each also a pointer button (32 px tall at
   * least), never menu rows under the table: the table line is the one gold cursor. `status`: the status
   * line goes over the keys (Roster with a depth chart), so what Move up did shows without scrolling.
   */
  private keyLegend(model: ScreenModel, label: string, keys: Readonly<Record<string, string>> = {}, status = false): HTMLElement {
    const keyText: Readonly<Record<string, string>> = { Left: "Left Right", Space: "Space", ...keys };
    return h(
      "div",
      { class: "draft-legend key-legend", role: "group", "aria-label": label },
      status ? h("p", { class: "status", role: "status" }) : null,
      ...model.rows.map((r) => h("button", { class: `legend-key${r.on ? "" : " off"}`, type: "button", "data-key": r.key, "aria-disabled": r.on ? "false" : "true", "aria-label": `${r.label}${r.on ? "" : `, off: ${r.reason ?? ""}`}` }, h("kbd", {}, keyText[r.key] ?? r.key), h("span", { class: "chip-label", ...(r.action === "fStats" ? { "data-widest": SEASON_STATS } : {}) }, r.label))),
    );
  }

  /** F5 and F5b in the dashboard frame: the bug, digest and ticker, then tracker, board (or the feed) and detail. `live`: the room is the top screen. */
  private roomFrame(live: boolean): HTMLElement {
    const room = this.fr.room;
    const v = room?.view ?? null;
    const lay = this.roomLayout();
    const frame = h("div", { class: `menu-frame dashboard draft-room cols-${lay.columns}`, ...(live ? {} : { inert: true, "aria-hidden": "true" }) });
    const statusClass = live ? "status draft-status" : "draft-status";
    if (room === null || v === null) {
      frame.append(h("div", { class: "draft-band" }, h("div", { class: "draft-bug empty", "aria-hidden": "true" })), h("section", { class: "sheet draft-board" }, h("p", { class: "soft" }, "Opening the draft..."), h("p", { class: statusClass, role: "status" })));
      return frame;
    }
    const model = (live ? this.screenModel() : this.roomModel()) as ScreenModel;
    const beat = room.beat;
    const at = beat === null ? null : (beat.picks[beat.shown] ?? null);
    const nick = (id: TeamId): string => this.nick(id);
    if (this.phone()) return this.phoneRoomFrame(frame, model, v, live);
    // Esc Menu at the right of the band is a pointer button too, last in the tab order (spec F5
    // Accessibility, focus order): the band comes last in the frame and CSS draws it first.
    const esc = model.rows.find((r) => r.key === "Esc");
    const band = h("div", { class: "draft-band" }, draftBug(bugText(v, at), nick), esc === undefined ? null : h("button", { class: "esc-menu", type: "button", "data-key": "Esc", "aria-label": `Draft ${esc.label.toLowerCase()}`, "aria-keyshortcuts": "Escape" }, h("kbd", {}, "Esc"), h("span", { class: "chip-label" }, esc.label)));
    const mine = v.summaries.find((s) => s.teamId === v.userTeam);
    const teams = v.summaries.length;
    const tab = DRAFT_TABS[room.tab] ?? "All";
    const fit = this.roomFit();
    // The short-window step (measured, fitRoom): the tracker's 11 rows don't fit, so it becomes step 3's needs line.
    const shortTracker = lay.columns > 1 && fit?.shortTracker === true;
    if (shortTracker) frame.classList.add("no-tracker");
    const digest = h("p", { class: "note draft-digest" }, beat === null ? room.digest : `${beat.shown} of ${beat.picks.length} picks revealed.`);
    frame.append(digest);
    const phaseNote = beat === null && mine !== undefined ? backupPhaseNote(rosterProgress(mine), picksLeft(v)) : null;
    if (phaseNote !== null) frame.append(h("p", { class: "note draft-phase-note" }, phaseNote));
    if (lay.columns === 1 && mine !== undefined) {
      frame.append(
        h("p", { class: "note draft-needs" }, needsLine(mine, v.user)),
        needsSummaryBar({ summary: mine, teams, open: room.needsUp === true, onToggle: () => this.showNeedsSheet(room.needsUp !== true) }),
      );
    }
    if (lay.columns > 1 && lay.ticker) frame.append(ticker(tickerEntries(beat === null ? v.picks : v.picks.slice(0, v.picks.length - beat.picks.length + beat.shown), 12), v.userTeam, nick));
    if (shortTracker && mine !== undefined) {
      frame.append(
        h("p", { class: "note draft-needs" }, needsLine(mine, v.user)),
        needsSummaryBar({ summary: mine, teams, open: room.needsUp === true, onToggle: () => this.showNeedsSheet(room.needsUp !== true) }),
      );
    }
    const cols = h("div", { class: "draft-cols" });
    if (lay.columns > 1 && !shortTracker && mine !== undefined) cols.append(tracker({ summary: mine, view: v, nickname: this.nick(v.userTeam), teams, tab, compact: lay.compactTracker, onPosition: (p) => this.roomSetTab(p) }));
    const sheet = h("section", { class: "sheet draft-board", "aria-label": beat === null ? "Draft board" : "Picks in" });
    if (room.auto === "running") {
      // Auto-drafting (revision 3, DESIGN.md Motion): one line in type.note in the sheet's place; nothing
      // else moves (no bar, no count, no feed) until the recap.
      sheet.append(h("p", { class: "note draft-auto-running" }, autoDraftingLine(room.autoPicks ?? 0)), h("p", { class: statusClass, role: "status" }));
    } else if (beat !== null) {
      sheet.append(
        h("div", { class: "board-head" }, h("span", { class: "section-label" }, "Picks since yours"), h("span", { class: "note" }, beat.paused ? "Paused" : "", " ", `${beat.shown} of ${beat.picks.length}`)),
        h("div", { class: "board-scroll feed" }, feedTable(beat.picks.slice(0, beat.shown), { userTeam: v.userTeam, targets: new Set(v.user.targets), nickname: nick })),
        h("p", { class: statusClass, role: "status" }),
      );
    } else {
      const b = this.roomBoard();
      const themes = themeBar({ active: room.themes, sortByTheme: room.sort === THEME_SORT_KEY, onToggle: (id) => this.roomToggleTheme(id), onSortFit: () => this.roomToggleThemeSort(), onClear: () => this.roomClearThemes() });
      const tabs = DRAFT_TABS.map((t) => ({ label: t === "Targets" ? `Targets ${v.user.targetsAvailable.length}` : t, name: t === "All" ? ALL_TAB_NAME : t === "Targets" ? `Targets, ${v.user.targetsAvailable.length}` : positionTitle(t as Position) }));
      const strip = tabStrip(tabs, room.tab, "Position", (i) => this.roomSetTab(DRAFT_TABS[i] as string));
      // A3: one line; on a narrow board the gap between tabs goes to 0 first.
      if (lay.board < DASHBOARD.tabsTightUnder * (this.settings.textSize / 100)) strip.classList.add("tight");
      // The sort line (2026-12-12): on All it says where kickers and punters are; the count is this tab's rows.
      // "Sorted by Overall." ends as a sentence on every tab, so the note on All reads as its own (A-D gate).
      const sorted = h("span", { class: "small" }, `Sorted by ${ratingLabel(room.sort)}.`, b.tab === "All" ? h("span", { class: "soft" }, ` ${ALL_TAB_NOTE}`) : null);
      const head = h("div", { class: "board-head" }, sorted, h("span", { class: "small" }, `${count(tabCount(v, b.tab))} available`));
      // One column: the sort line shares the tab strip's line, so the board keeps a row.
      if (lay.columns === 1) sheet.append(themes, h("div", { class: "board-head one-line" }, strip, head));
      else sheet.append(themes, strip, head);
      const only = onlySpecialistsLine(v, b.tab, b.rows);
      if (only !== null) sheet.append(h("p", { class: "note board-only" }, only));
      if (b.rows.length === 0) sheet.append(h("p", { class: "soft board-empty" }, emptyBoardText(b.tab, v.availableCount > 0)));
      else {
        const table = this.boardElement(b.tab, b.columns, b.rows);
        const scroll = h("div", { class: "board-scroll", tabindex: live ? "0" : "-1", role: "presentation" }, table);
        const sel = b.rows[room.sel];
        if (sel !== undefined) table.setAttribute("aria-activedescendant", `board-${sel.id}`);
        sheet.append(scroll);
      }
      // The status line keeps the Auto-pick preview at every size. With no detail pane (fit step 1) the
      // highlighted player's skills are a second line while the board keeps its row floor (fitRoom).
      sheet.append(h("p", { class: statusClass, role: "status" }));
      const skills = lay.columns < 3 && fit?.noSkills !== true && DASHBOARD.boardRowFloor[this.settings.textSize as keyof typeof DASHBOARD.boardRowFloor] !== undefined ? this.roomSkills() : "";
      if (skills !== "") sheet.append(h("p", { class: "note draft-skills" }, skills));
    }
    cols.append(sheet);
    if (lay.columns === 3) cols.append(this.detailElement(v, beat));
    const needsDrawer = (lay.columns === 1 || shortTracker) && room.needsUp === true && mine !== undefined ? this.needsSheet(v, mine, tab, live) : null;
    frame.append(cols, ...(needsDrawer === null ? [] : [needsDrawer]), this.roomLegend(model), band);
    return frame;
  }

  /**
   * The draft room on a phone (phone layout spec, Every screen, Draft room): the bug with Compare
   * teams and Menu, the digest and the needs line, Position as one control, the sort line, the board
   * (its rating columns are in the player's sheet, but for the one it is sorted by), his sheet when
   * his row is tapped, and the action bar, whose Draft names him. The same choices and handlers as the
   * desktop room. Sideways, the board and the bar are at the right (styles.css).
   */
  private phoneRoomFrame(frame: HTMLElement, model: ScreenModel, v: DraftView, live: boolean): HTMLElement {
    const room = this.fr.room as DraftRoom;
    const beat = room.beat;
    const at = beat === null ? null : (beat.picks[beat.shown] ?? null);
    const nick = (id: TeamId): string => this.nick(id);
    frame.classList.add("phone-room");
    const button = (key: string): HTMLElement | null => {
      const r = model.rows.find((x) => x.key === key);
      return r === undefined ? null : h("button", { class: "legend-key", type: "button", "data-key": key, "aria-disabled": r.on ? "false" : "true", "aria-label": key === "Esc" ? "Draft menu" : r.label }, h("span", { class: "chip-label" }, key === "C" ? "Compare" : r.label));
    };
    const words = bugText(v, at);
    const team = words.team === null ? undefined : nick(words.team);
    const bug = draftBug(words, nick);
    const code = team === undefined ? undefined : this.ui?.teamCodes?.[team];
    if (team !== undefined && code !== undefined) bug.querySelector(".dbug-name")?.replaceChildren(...nameCode(team, code));
    const band = h("div", { class: "draft-band" }, bug, h("div", { class: "room-btns" }, button("C"), button("Esc")));
    const mine = v.summaries.find((s) => s.teamId === v.userTeam);
    const info = h("div", { class: "room-info" });
    const running = room.auto === "running";
    const board = beat === null && !running ? this.roomBoard() : null;
    if (board !== null) info.append(this.phoneBoardControls(v, board.tab), themeBar({ active: room.themes, sortByTheme: room.sort === THEME_SORT_KEY, onToggle: (id) => this.roomToggleTheme(id), onSortFit: () => this.roomToggleThemeSort(), onClear: () => this.roomClearThemes() }));
    // Upright at 150% text and up the lines are tall: the board comes right after its controls, the lines under it.
    const under = board !== null && this.stacked() && this.settings.textSize >= 150;
    const lines = under ? h("div", { class: "room-info room-lines" }) : info;
    lines.append(
      h("p", { class: "note draft-digest" }, beat === null ? room.digest : `${beat.shown} of ${beat.picks.length} picks revealed.`),
      // The next pick, when the bug has no room for it.
      h("p", { class: "note draft-next" }, `${words.next.replace(/^NEXT: PICK/, "Next: pick").replace(/, RD /, ", round ").replace(/^YOUR PICK/, "Your pick")}.`),
    );
    if (mine !== undefined) {
      lines.append(
        needsSummaryBar({ summary: mine, teams: v.summaries.length, open: room.needsUp === true, onToggle: () => this.showNeedsSheet(room.needsUp !== true) }),
        h("p", { class: "note draft-needs" }, needsLine(mine, v.user)),
      );
      const phaseNote = beat === null ? backupPhaseNote(rosterProgress(mine), picksLeft(v)) : null;
      if (phaseNote !== null) lines.append(h("p", { class: "note draft-phase-note" }, phaseNote));
    }
    const sheet = h("section", { class: "sheet draft-board", "aria-label": beat === null ? "Draft board" : "Picks in" });
    let detail: HTMLElement | null = null;
    if (running) sheet.append(h("p", { class: "note draft-auto-running" }, autoDraftingLine(room.autoPicks ?? 0)));
    else if (beat !== null)
      sheet.append(
        h("div", { class: "board-head" }, h("span", { class: "section-label" }, "Picks since yours"), h("span", { class: "note" }, beat.paused ? "Paused" : "", " ", `${beat.shown} of ${beat.picks.length}`)),
        h("div", { class: "board-scroll feed" }, feedTable(beat.picks.slice(0, beat.shown), { userTeam: v.userTeam, targets: new Set(v.user.targets), nickname: nick })),
      );
    else if (board !== null) {
      const only = onlySpecialistsLine(v, board.tab, board.rows);
      if (only !== null) sheet.append(h("p", { class: "note board-only" }, only));
      if (board.rows.length === 0) sheet.append(h("p", { class: "soft board-empty" }, emptyBoardText(board.tab, v.availableCount > 0, this.touchPhone())));
      else {
        const table = this.boardElement(
          board.tab,
          board.columns.filter((c) => c === room.sort),
          board.rows,
        );
        table.style.setProperty("--sort-label", JSON.stringify(`${RATING_ABBR[room.sort] ?? ""} `));
        const sel = board.rows[room.sel];
        if (sel !== undefined) table.setAttribute("aria-activedescendant", `board-${sel.id}`);
        sheet.append(h("div", { class: "board-scroll", tabindex: live ? "0" : "-1", role: "presentation" }, table));
        if (room.needsUp === true && mine !== undefined) {
          detail = this.needsSheet(v, mine, board.tab, live);
        } else if (room.detailUp === true) {
          detail = this.playerSheet(v, live);
        }
      }
    }
    // Position, Sort, Compare and Menu have their own controls above: the bar is what acts on the player.
    const bar = this.keyLegend({ ...model, rows: model.rows.filter((r) => !["Left", "S", "C", "Esc"].includes(r.key)).map((r) => (r.action === "draftPick" ? { ...r, label: this.phoneDraftLabel() } : r)) }, "Draft room keys");
    bar.classList.add("room-actions");
    this.dressTarget(bar);
    frame.append(info, sheet, ...(under ? [lines] : []), ...(detail === null ? [] : [detail]), h("p", { class: live ? "status draft-status" : "draft-status", role: "status" }), ...(running ? [] : [bar]), band);
    return frame;
  }

  /**
   * The phone's Target button for the highlighted player: pressed, with the diamond, when he is a
   * target. The word and the diamond's room never change, so no button moves under a second tap (M4).
   */
  private dressTarget(root: HTMLElement): void {
    const b = [...root.querySelectorAll<HTMLElement>("button")].find((x) => x.dataset["key"] === "T");
    const room = this.fr.room;
    if (b === undefined || room === null) return;
    const p = this.roomBoard().rows[room.sel];
    const on = p !== undefined && room.view?.user.targets.includes(p.id) === true;
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.querySelector(".chip-label")?.replaceChildren(h("span", { class: on ? "diamond" : "diamond none", "aria-hidden": "true" }), "Target");
  }

  /** The phone's Draft button names the highlighted player (the screen table). */
  private phoneDraftLabel(): string {
    const p = this.roomBoard().rows[this.fr.room?.sel ?? 0];
    return p === undefined ? "Draft" : `Draft ${shortName(p.name)}`;
  }

  /** "Position: WR" between Previous and Next (Left and Right), and the tappable sort line (S) with the tab's count. */
  private phoneBoardControls(v: DraftView, tab: string): HTMLElement {
    const room = this.fr.room as DraftRoom;
    const act = (el: HTMLElement, go: () => void): HTMLElement => {
      el.addEventListener("click", go);
      return el;
    };
    const step = (d: 1 | -1, name: string): HTMLElement => {
      const b = h("button", { class: "legend-key room-step", type: "button", "data-act": d < 0 ? "previous" : "next", "aria-label": `${name} position` });
      b.innerHTML = d < 0 ? PHONE_GLYPH.stepBack : PHONE_GLYPH.stepForward;
      return act(b, () => this.roomAction("draftTab", d));
    };
    const shown = tab === "Targets" ? `Targets ${v.user.targetsAvailable.length}` : tab;
    const full = tab === "All" ? ALL_TAB_NAME : tab === "Targets" ? shown : positionTitle(tab as Position);
    return h(
      "div",
      { class: "room-controls" },
      h("div", { class: "room-position", role: "group", "aria-label": `Position: ${full}` }, step(-1, "Previous"), h("span", { class: "room-position-name" }, `Position: ${shown}`), step(1, "Next")),
      act(h("button", { class: "legend-key room-sort", type: "button", "data-act": "sort", "aria-label": `Sorted by ${ratingLabel(room.sort)}, ${count(tabCount(v, tab))} available. Change the sort` }, h("span", { class: "chip-label" }, `Sort: ${ratingLabel(room.sort)}`)), () => this.roomAction("draftSort")),
    );
  }

  /** What the board's width fit depends on: the window, the text size, the tab and whether a target's mark shows. */
  private trimKey(tab: string, rows: readonly AvailablePlayer[]): string {
    const targets = this.fr.room?.view?.user.targets ?? [];
    return `${this.fitKey()}|${tab}|${rows.some((p) => targets.includes(p.id)) ? "marked" : ""}`;
  }

  /**
   * The board's width, measured (A8 with A2): when the table is wider than its sheet (the target's
   * "◆ Target" widens the mark column), one more rating column drops from the right and the room is
   * drawn again; never below two. Once the table fits, nothing is read until the window, text size,
   * tab or target mark changes. True when the room must be drawn again.
   */
  private fitBoardWidth(): boolean {
    const room = this.fr.room;
    // On a phone the board has its own forms (fitPhoneBoard).
    if (this.phone() || room === null || room.view === null || room.beat !== null) return false;
    const b = this.roomBoard();
    const key = this.trimKey(b.tab, b.rows);
    if (room.trim === null || room.trim.key !== key) room.trim = { key, n: 0, done: false };
    if (room.trim.done) return false;
    const scroll = [...this.root.menu.querySelectorAll<HTMLElement>(".draft-room .board-scroll")].find((el) => !el.classList.contains("feed") && el.closest("[inert]") === null);
    const table = scroll?.querySelector<HTMLElement>(".board-table");
    if (scroll === undefined || table === null || table === undefined || !(scroll.clientWidth > 0)) return false;
    if (table.scrollWidth <= scroll.clientWidth + 0.5 || b.columns.length <= 2) {
      room.trim.done = true;
      return false;
    }
    room.trim.n++;
    return true;
  }

  /** The room's measured fit for this window and text size, or null when not measured yet. */
  private roomFit(): DraftRoom["fit"] {
    const fit = this.fr.room?.fit ?? null;
    return fit !== null && fit.key === this.fitKey() ? fit : null;
  }

  private fitKey(): string {
    return this.sizeKey();
  }

  /**
   * F5 Responsive, measured after layout (the short-window step and the skills line): when the
   * tracker's rows overflow its column, it becomes the needs line; when the skills line leaves the
   * board fewer whole rows than its floor at this text size, it goes. True when the room must be
   * drawn again (each flag only turns on, so at most twice per window size). Measured once per window
   * size and text size: after a full measure (the board live) later renders read nothing.
   */
  private fitRoom(): boolean {
    const room = this.fr.room;
    const frame = this.root.menu.querySelector<HTMLElement>(".draft-room");
    if (this.phone() || room === null || room.view === null || frame === null) return false;
    let fit = this.roomFit();
    if (fit?.done === true) return false;
    if (fit === null) {
      fit = { key: this.fitKey(), shortTracker: false, noSkills: false, done: false };
      room.fit = fit;
    }
    const t = frame.querySelector<HTMLElement>(".draft-tracker");
    if (t !== null && !fit.shortTracker && t.scrollHeight > t.clientHeight + 1) {
      fit.shortTracker = true;
      return true;
    }
    const floor = DASHBOARD.boardRowFloor[this.settings.textSize as keyof typeof DASHBOARD.boardRowFloor];
    const scroll = [...frame.querySelectorAll<HTMLElement>(".board-scroll")].find((el) => !el.classList.contains("feed"));
    const row = scroll === undefined ? undefined : [...scroll.querySelectorAll<HTMLElement>("tr")].find((tr) => tr.parentElement?.tagName.toLowerCase() === "tbody");
    // Done once the room is settled and everything was there to measure: the board live (not Picks in),
    // the digest written, no request out, and the skills line drawn wherever it applies.
    const skillsApply = this.roomLayout().columns < 3 && floor !== undefined;
    const settled = room.beat === null && room.busy === null && room.digest !== "" && room.teams.length > 0;
    fit.done = settled && scroll !== undefined && row !== undefined && row.offsetHeight > 0 && (!skillsApply || fit.noSkills || frame.querySelector(".draft-skills") !== null);
    if (fit.noSkills || frame.querySelector(".draft-skills") === null || scroll === undefined || row === undefined || row.offsetHeight <= 0 || floor === undefined) return false;
    const head = scroll.querySelector<HTMLElement>("thead")?.offsetHeight ?? 0;
    if (Math.floor((scroll.clientHeight - head) / row.offsetHeight) >= floor) return false;
    fit.noSkills = true;
    fit.done = false;
    return true;
  }

  /** The room's model regardless of what is on top (for the legend under an overlay). */
  private roomModel(): ScreenModel {
    const stack = this.stack;
    this.stack = [{ id: "title" }, { id: "draft" }];
    try {
      return this.screenModel() as ScreenModel;
    } finally {
      this.stack = stack;
    }
  }

  /** The detail pane: the highlighted player; during the beat, the last revealed pick's line. */
  private detailElement(v: DraftView, beat: Beat | null): HTMLElement {
    const room = this.fr.room as DraftRoom;
    if (beat !== null) {
      const e = beat.picks[beat.shown - 1];
      if (e === undefined) return h("section", { class: "draft-detail" });
      return h("section", { class: "draft-detail", "aria-label": "Last pick" }, h("p", { class: "section-label" }, positionTitle(e.position)), h("h2", { class: "detail-name" }, e.name), h("p", { class: "detail-ovr" }, h("span", { class: "big-num" }, String(e.overall)), " ", h("span", { class: "note" }, "Overall")), h("p", { class: "note" }, `Pick ${count(e.overallPick)}, round ${e.round}: ${this.nick(e.teamId)}.`));
    }
    const p = this.roomBoard().rows[room.sel];
    if (p === undefined) return h("section", { class: "draft-detail" });
    const posSummary = v.summaries.find((s) => s.teamId === v.userTeam)?.positions[p.position];
    return detailPane({ p, view: v, target: v.user.targets.includes(p.id), skills: positionSkills(p.position, this.templates?.overallWeights ?? {}), personnel: this.ui?.personnel ?? null, posSummary, themes: room.themes });
  }

  /** The board's table, rebuilt only when its view, tab, sort or columns change; a move only moves the highlight. */
  private boardElement(tab: string, columns: readonly string[], rows: readonly AvailablePlayer[]): HTMLElement {
    const room = this.fr.room as DraftRoom;
    const v = room.view as DraftView;
    const key = JSON.stringify([tab, room.sort, columns, v.user.targets, room.teams.length, room.themes]);
    let c = room.cache;
    if (c === null || c.key !== key || c.view !== v) {
      const built = boardTable({ rows, columns, showPos: tab === "All" || tab === "Targets", sortBy: room.sort, targets: new Set(v.user.targets), themes: room.themes, onRow: (i) => this.roomHover(i), onMove: (i, e) => this.roomPoint(i, e), onDraft: (i) => this.roomDoubleClick(i), onSort: (k) => this.roomSortBy(k) });
      c = { key, view: v, table: built.table, rows: built.rows };
      room.cache = c;
    }
    c.rows.forEach((tr, i) => {
      const on = i === room.sel;
      if (tr.classList.contains("sel") !== on) tr.classList.toggle("sel", on);
      tr.setAttribute("aria-selected", on ? "true" : "false");
    });
    return c.table;
  }

  /** Pointer: hover moves the highlight (as Rows), double-click drafts, a heading sorts, a tab or tracker row sets the position. */
  private roomHover(i: number): void {
    const room = this.fr.room;
    // A tap's compatibility mouseenter is not a hover (Decision 6).
    if (room === null || room.sel === i || this.keyedSinceMove || !hoverAllowed(this.inputMode, this.lastPointer)) return;
    room.sel = i;
    if (this.patchRoomMove()) return;
    this.render();
  }

  /** A mouse's real move (or a click, by any pointer) over a board row takes the highlight; a finger's move is a scroll. */
  private roomPoint(i: number, e: PointerEvent | null): void {
    if (e !== null && (!hoverAllowed(this.inputMode, e.pointerType) || !this.pointerMoved(e))) return;
    this.keyedSinceMove = false;
    const room = this.fr.room;
    if (room === null) return;
    // On a phone a tap on a row selects him and brings up his sheet; a tap on the same row puts it away.
    if (e === null && this.phone()) {
      const id = this.roomBoard().rows[i]?.id ?? null;
      room.detailUp = room.detailUp !== true || this.detailFor !== id;
      this.detailFor = id;
      room.sel = i;
      this.revealPending = true;
      this.render();
      return;
    }
    if (room.sel === i) return;
    room.sel = i;
    this.render();
  }

  /** The highlighted player's sheet over a phone's board: his position and name share the header line with Close. */
  private playerSheet(v: DraftView, live = true): HTMLElement {
    const pane = this.detailElement(v, null);
    const name = pane.querySelector<HTMLElement>(".detail-name");
    const who = h("div", { class: "detail-title" }, pane.querySelector<HTMLElement>(".section-label"), name);
    return h("div", { class: "room-detail" }, headLine(who, live ? this.closeFor(name?.textContent ?? "player") : null), pane);
  }

  /** Opens or closes the highlighted player's sheet over a phone's board. */
  private showPlayerSheet(open: boolean): void {
    const room = this.fr.room;
    const p = this.roomBoard().rows[room?.sel ?? 0];
    if (room === null || (open && p === undefined)) return;
    room.detailUp = open;
    if (open) room.needsUp = false;
    this.detailFor = p?.id ?? null;
    this.revealPending = true;
    this.render();
  }

  /** Full Needs & Roster Tracker sheet for phones and narrow/short desktop frames. */
  private needsSheet(v: DraftView, mine: FranchiseTeamSummary, tab: string, live = true): HTMLElement {
    const title = h("h2", { class: "detail-name" }, `${this.nick(v.userTeam)} Needs`);
    const body = tracker({
      summary: mine,
      view: v,
      nickname: this.nick(v.userTeam),
      teams: v.summaries.length,
      tab,
      compact: true,
      onPosition: (p) => {
        if (this.fr.room !== null) this.fr.room.needsUp = false;
        this.roomSetTab(p);
      },
    });
    return h("div", { class: "room-detail room-needs-sheet" }, headLine(title, live ? this.closeFor("team needs") : null), body);
  }

  /** Opens or closes the Team Needs & Roster sheet over narrow/short/phone draft boards. */
  private showNeedsSheet(open: boolean): void {
    const room = this.fr.room;
    if (room === null) return;
    room.needsUp = open;
    if (open) room.detailUp = false;
    this.revealPending = true;
    this.render();
  }

  /** The player whose row was last tapped on a phone (roomPoint). */
  private detailFor: string | null = null;

  /** A mouse's double-click drafts; a fast double tap never does (it opens his sheet and puts it away). */
  private roomDoubleClick(i: number): void {
    if (hoverAllowed(this.inputMode, this.lastPointer)) this.roomDraftAt(i);
  }

  private roomDraftAt(i: number): void {
    const room = this.fr.room;
    if (room === null) return;
    room.sel = i;
    this.roomAction("draftPick");
  }

  private roomSortBy(key: string): void {
    const room = this.fr.room;
    if (room === null || room.beat !== null || room.auto === "running") return;
    room.sort = key;
    room.sel = 0;
    room.scroll = 0;
    this.say(boardAnnouncement(DRAFT_TABS[room.tab] ?? "All", key, this.roomBoard().rows.length));
    this.render();
  }

  private roomSetTab(tab: string): void {
    const room = this.fr.room;
    if (room === null || room.beat !== null || room.auto === "running") return;
    const i = DRAFT_TABS.indexOf(tab);
    if (i < 0) return;
    if (i !== room.tab) room.tabChanges = (room.tabChanges ?? 0) + 1;
    room.tab = i;
    room.sel = 0;
    room.scroll = 0;
    if (!sortKeys(this.roomBoard().columns).includes(room.sort)) room.sort = "overall";
    this.say(boardAnnouncement(tab, room.sort, this.roomBoard().rows.length));
    this.render();
  }

  /** Before a rebuild: the board's scroll inside its sheet. */
  private captureRoomScroll(): void {
    const room = this.fr.room;
    const el = this.root.menu.querySelector<HTMLElement>(".draft-room:not([inert]) .board-scroll");
    if (room !== null && el !== null && room.beat === null) room.scroll = el.scrollTop;
  }

  /** After a rebuild (`reveal`: a key or a tap moved the highlight): the board's scroll back, the highlighted row in view, focus on the board. */
  private placeRoomScroll(reveal = this.revealPending): void {
    const room = this.fr.room;
    const top = this.top();
    if (room === null) return;
    const scroller = this.root.menu.querySelector<HTMLElement>(".draft-room:not([inert]) .board-scroll:not(.feed)");
    if (scroller !== null && top?.id === "draft") {
      scroller.scrollTop = room.scroll;
      const row = scroller.querySelector<HTMLElement>("tr.sel");
      const head = scroller.querySelector<HTMLElement>("thead");
      if (row !== null && reveal) {
        const headH = head?.offsetHeight ?? 0;
        // Upright, the player's sheet lies over the board's lower part: his row stays above it.
        const sheet = this.stacked() ? this.root.menu.querySelector<HTMLElement>(".room-detail") : null;
        const covered = sheet === null ? 0 : Math.max(0, this.rectOf(scroller).bottom - this.rectOf(sheet).top);
        const seen = Math.max(headH + row.offsetHeight, scroller.clientHeight - covered);
        if (row.offsetTop - headH < scroller.scrollTop) scroller.scrollTop = Math.max(0, row.offsetTop - headH);
        else if (row.offsetTop + row.offsetHeight > scroller.scrollTop + seen) scroller.scrollTop = row.offsetTop + row.offsetHeight - seen;
        room.scroll = scroller.scrollTop;
        // Where the sheet covers the whole board (a small phone, large text), the room scrolls up under it.
        const under = sheet === null ? 0 : this.rectOf(row).bottom - this.rectOf(sheet).top;
        if (under > 0) this.root.menu.scrollTop += Math.ceil(under);
      }
      if (document.activeElement !== scroller) scroller.focus({ preventScroll: true });
    }
    // The other lists (compare, log, roster) keep their highlighted line in view.
    for (const sel of [".draft-overlay .compare-scroll", ".draft-overlay .log-scroll", ".roster-scroll"]) {
      const box = this.root.menu.querySelector<HTMLElement>(sel);
      const row = box?.querySelector<HTMLElement>("tr.sel") ?? null;
      if (box === null || row === null) continue;
      if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
      else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
    }
  }

  /**
   * The roster's list, rebuilt with the screen, back on its highlighted line, clear of the fixed heading:
   * Move up is pressed on a man who must be in sight. In a franchise from before M5 the list is as it was.
   */
  private placeRosterScroll(): void {
    const box = this.root.menu.querySelector<HTMLElement>(".lineups .roster-scroll");
    const row = box?.querySelector<HTMLElement>("tr.sel") ?? null;
    if (box === null || row === null) return;
    const head = box.querySelector<HTMLElement>("thead")?.offsetHeight ?? 0;
    if (row.offsetTop - head < box.scrollTop) box.scrollTop = Math.max(0, row.offsetTop - head);
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
  }

  /** F5d's body: the note, the 32 teams (left), your team against the highlighted one (right). */
  private compareBody(top: Extract<Overlay, { id: "compare" }>): HTMLElement[] {
    const room = this.fr.room;
    const v = room?.view;
    if (room === null || v === null || v === undefined) return [h("p", { class: "soft" }, "Loading...")];
    const sort = COMPARE_SORTS[top.sort] as CompareSort;
    const order = compareOrder(v.summaries, room.teams, sort);
    const sel = order[top.sel];
    const mine = v.summaries.find((s) => s.teamId === v.userTeam);
    const nick = (id: TeamId): string => this.nick(id);
    const { table } = compareTable(order, {
      sel: top.sel,
      userTeam: v.userTeam,
      nickname: nick,
      ...(!this.phone() && this.settings.textSize >= 150 ? { keep: sort === "offense" || sort === "defense" || sort === "specialTeams" ? [sort] : [] } : {}),
      onRow: (i) => {
        top.sel = i;
        top.picked = true;
        // Upright, the comparison is above the list from here on: the tap's answer comes into view.
        this.sheetToTop = this.stacked();
        this.render();
      },
    });
    const other = sel === undefined || sel.teamId === v.userTeam ? null : sel;
    const list = h("div", { class: "compare-scroll" }, this.markSorted(table, sort));
    const side = mine === undefined ? null : compareSide(mine, other, { mine: nick(v.userTeam), other: other === null ? "" : nick(other.teamId) }, v.summaries.length);
    if (side !== null && this.phone()) side.dataset["labels"] = JSON.stringify(["", "You, count", "You, average", ...(other === null ? [] : [`${nick(other.teamId)}, count`, `${nick(other.teamId)}, average`])]);
    return [
      h("div", { class: "board-head" }, h("span", { class: "small" }, `Sorted by ${COMPARE_SORT_LABEL[sort]}`), h("span", { class: "small" }, "Averages are of the players drafted so far.")),
      h("div", { class: "compare-grid" }, ...(this.stacked() && top.picked === true ? [side === null ? null : h("div", { class: "compare-mine" }, side), list] : [list, side])),
    ];
  }

  /** F5c3's body: every pick so far by round, newest round first. */
  private logBody(top: Extract<Overlay, { id: "draftLog" }>): HTMLElement[] {
    const v = this.fr.room?.view;
    if (v === null || v === undefined) return [];
    const body = h("tbody", {});
    let i = 0;
    for (const r of draftLogRounds(v.picks, v.userTeam, top.mine)) {
      body.append(h("tr", { class: "group" }, h("th", { colspan: "5", scope: "colgroup" }, `Round ${r.round}`)));
      for (const e of r.picks) {
        const at = i++;
        body.append(h("tr", { class: at === top.sel ? "sel" : "" }, h("td", { class: "num" }, String(e.overallPick)), h("td", { class: "team" }, swatch(fillOf(e.teamId, this.nick(e.teamId))), ` ${this.nick(e.teamId)}`, e.teamId === v.userTeam ? h("span", { class: "you" }, "You") : null), h("td", {}, e.position), h("td", { class: "name" }, e.name), h("td", { class: "num" }, String(e.overall))));
      }
    }
    if (i === 0) return [h("p", { class: "soft" }, top.mine ? "You haven't picked yet." : "No picks yet.")];
    const head = h("tr", {}, ...["Pick", "Team", "Pos", "Player", "OVR"].map((c) => h("th", { scope: "col" }, c)));
    return [h("div", { class: "log-scroll" }, h("table", { class: "draft-log dense roster", "aria-label": "Draft log" }, h("thead", {}, head), body))];
  }

  /** F6: the recap in the dashboard frame. */
  private recapFrame(): HTMLElement {
    const room = this.fr.room;
    const v = room?.view;
    // Its own model: the recap is also drawn under the Franchise menu (F7m).
    const model = draftRecapScreen();
    const summaries = room?.recap ?? null;
    const frame = h("div", { class: "menu-frame dashboard draft-recap" }, h("h1", { class: "menu-title" }, model.title));
    if (room === null || v === null || v === undefined || summaries === null) {
      frame.append(h("p", { class: "soft" }, "Loading the league..."), this.rowsGroup(model.title, model.rows), h("p", { class: "status", role: "status" }));
      return frame;
    }
    const mine = summaries.find((s) => s.teamId === v.userTeam);
    const teams = summaries.length;
    if (mine === undefined) return frame;
    const t = room.teams.find((x) => x.id === v.userTeam);
    const rows = recapRows(v.userTeam, summaries);
    const autos = autoDraftedCount(v);
    const block = teamPlate(v.userTeam, t?.nickname ?? this.nick(v.userTeam), "team-block recap-block", h("span", { class: "fo-city" }, t === undefined ? "" : placeOf(t.nickname, t.place)), h("span", { class: "fo-name" }, t?.nickname ?? this.nick(v.userTeam)));
    block.setAttribute("aria-hidden", "true");
    frame.append(
      h("div", { class: "recap-head" }, block, h("p", { class: "recap-avg" }, h("span", { class: "big-num" }, mine.averages.team === null ? "none" : mine.averages.team.toFixed(1)), " ", h("span", { class: "note" }, `Team average${mine.ranks.team === null ? "" : `, ${rankOf(mine.ranks.team, teams)}`}`))),
      recapUnits(mine, teams),
      h("section", { class: "sheet" }, recapTable(rows, teams)),
      h("p", { class: "note" }, strongestThinnest(rows, teams)),
      autos > 0 ? h("p", { class: "note" }, `${autos} of your picks were auto-drafted.`) : "",
      this.rowsGroup(model.title, model.rows),
      h("p", { class: "status", role: "status" }),
    );
    return frame;
  }

  /** F9: a franchise roster in the dashboard frame. */
  private rosterFrame(top: Extract<Overlay, { id: "fRoster" }>): HTMLElement {
    const model = this.screenModel() as ScreenModel;
    const s = top.summary;
    const team = this.seasonTeam(top.teamId);
    const frame = h("div", { class: `menu-frame dashboard franchise-roster-frame${top.facts === undefined ? "" : " lineups"}` });
    if (s === null) {
      frame.append(this.heading(top, h("h1", { class: "menu-title" }, model.title)), h("p", { class: "soft" }, "Loading the roster..."), this.keyLegend(this.drawn(top, model), model.title), h("p", { class: "status", role: "status" }));
      return frame;
    }
    const teams = this.fr.room?.view?.summaries.length ?? this.fr.teamCount ?? 0;
    const rounds = this.fr.league?.rounds ?? this.fr.room?.view?.rounds ?? 0;
    const block = teamPlate(top.teamId, team?.nickname ?? this.nick(top.teamId), "team-block roster-block", h("span", { class: "fo-city" }, team === undefined ? "" : placeOf(team.nickname, team.place)), h("span", { class: "fo-name" }, team?.nickname ?? model.title));
    block.setAttribute("aria-hidden", "true");
    const unitTabs = (["offense", "defense", "specialTeams"] as const).map((u, i) => ({ label: `${UNITS[i]} ${s.averages[u] === null ? "none" : (s.averages[u] as number).toFixed(1)}${s.ranks[u] === null ? "" : `, ${ordinal(s.ranks[u] as number)}`}`, name: `${UNITS[i]}${s.averages[u] === null ? ", none yet" : `, ${(s.averages[u] as number).toFixed(1)}, ${rankOf(s.ranks[u], teams)}`}` }));
    const lines = this.rosterLines(top);
    const guy = top.teamId === this.userTeamId() ? (this.training()?.project ?? null) : null;
    const his = guy === null || top.pick === true ? null : seasonLineText(guy);
    const under = top.pick === true ? this.rosterCandidate(top) : undefined;
    const words = under === undefined ? his : rosterPickText(under, this.training()?.starThreshold ?? 90, top.facts);
    const head = h(
      "div",
      { class: "recap-head" },
      block,
      h("p", { class: "recap-avg" }, h("span", { class: "big-num" }, s.averages.team === null ? "none" : s.averages.team.toFixed(1)), " ", h("span", { class: "note" }, `Team average${s.ranks.team === null ? "" : `, ${rankOf(s.ranks.team, teams)}`}`)),
      s.playerCount < rounds ? h("p", { class: "note" }, `Roster: ${s.playerCount} of ${rounds}`) : null,
    );
    const stats = top.stats === true ? this.rosterStatsState(top) : null;
    const sheet = h("section", { class: "sheet" });
    if (lines.length === 0) sheet.append(h("p", { class: "soft" }, "No players in this unit yet."));
    else {
      const opts = {
        sel: top.sel,
        label: `${team?.nickname ?? ""} ${UNITS[top.unit] ?? ""}`,
        ...(guy === null ? {} : { guy: guy.playerId }),
        onRow: (i: number, e?: MouseEvent): void => {
          // The click that follows a tap on the card's Back lands on the line drawn under the finger (click.ts): not a press on it.
          if (e !== undefined && !clickPicks(e.detail) && this.pressedOn !== undefined && this.pressedOn !== top) return;
          // Picking your guy, the first press shows who he is and the second picks him.
          if (top.pick === true && top.sel !== i) {
            top.sel = i;
            this.render();
            return;
          }
          top.sel = i;
          this.pick("Enter");
        },
      };
      const table = stats === null ? rosterTable(lines, { ...opts, snaps: top.facts?.snaps !== undefined }).table : rosterStatsTable(lines, { ...opts, players: stats.shown ? (top.season?.players ?? null) : null });
      sheet.append(h("div", { class: "roster-scroll" }, table));
    }
    frame.append(
      this.heading(top, h("h1", { class: "pregame-label" }, model.title)),
      head,
      tabStrip(unitTabs, top.unit, "Unit", (i) => {
        top.unit = i;
        top.sel = 0;
        this.render();
      }),
      words === null ? "" : h("p", { class: "note roster-guy" }, words),
      stats !== null ? h("p", { class: "small soft roster-help" }, rosterCovers(stats)) : top.facts?.snaps === undefined ? "" : h("p", { class: "small soft roster-help" }, SNAPS_HELP),
      sheet,
      ...(top.facts === undefined ? [this.keyLegend(this.drawn(top, model), model.title), h("p", { class: "status", role: "status" })] : [this.keyLegend(this.drawn(top, model), model.title, {}, true)]),
    );
    return frame;
  }

  /** The franchise player card's body (Decision 13: no rating-rank line, no ranks request). */
  private franchiseCardBody(top: Extract<Overlay, { id: "fCard" }>): HTMLElement[] {
    const p = top.players[top.index];
    if (p === undefined) return [];
    const team = this.seasonTeam(top.teamId);
    const roster = this.orderAt(top)?.roster;
    const facts = roster?.facts;
    const hurt = hurtOf(facts, p.id);
    // Kickers and punters play no run or pass snap: nothing about them follows from stamina. A quarterback plays every one.
    const stamina = p.position === "K" || p.position === "P" ? undefined : facts?.stamina?.[p.id];
    const own = team === undefined ? null : ownInk(team.id, team.nickname);
    const rated = (k: string, value: number | undefined): PlayerCardModel["ratings"][number] => ({ label: ratingLabel(k), value: value ?? 0 });
    const model: PlayerCardModel = {
      name: p.name,
      position: p.position,
      number: p.number,
      overall: p.overall,
      team: team === undefined || own === null ? null : { nickname: team.nickname, block: own, figure: own },
      facts: [hurt === undefined ? null : hurtText(hurt), snapsLine(facts, p.id)].filter((x): x is string => x != null),
      ...(roster === undefined || !this.pastDraft() ? {} : { season: rosterSeason(this.rosterStatsState(roster), roster.season?.players[p.id]) }),
      ratingsHead: "Ratings",
      ratings: [
        ...BASE.map((k) => rated(k, (p.ratings as Readonly<Record<string, number>>)[k])),
        ...positionSkills(p.position, this.templates?.overallWeights ?? {}).map((k) => rated(k, p.skills[k])),
        ...(stamina === undefined ? [] : [rated("Stamina", stamina)]),
      ],
      ...(stamina === undefined || p.position === "QB" ? {} : { help: STAMINA_HELP }),
    };
    return [h("div", { class: "card franchise-card", "data-player": p.id }, ...playerCard(model, this.cardPixels()))];
  }

  /**
   * The main menu's brand column: the wordmark (the sheet's printed title, 44 px on every form), the
   * accent bar, the tagline, the storage line when there is one; then, with Canvas 2D, the play on
   * the sheet (menu.splashArt) and its key (fitClipboard drops both when the play can't fit).
   */
  private splashBrand(): HTMLElement[] {
    // One storage line at most, once the rows show: blocked storage, else a failed last write (Continue resumes an older save).
    const storageLine = this.loading !== null || this.stack.length === 0 ? null : !this.storage ? STORAGE_BLOCKED : this.saveFailed ? SAVE_FAILED : null;
    return [
      // menu.wordmark: one line where "CLIPBOARD FOOTBALL" fits its column, else two (fitWordmark).
      h("h1", { class: "wordmark" }, h("span", { class: "wm-line" }, "Clipboard"), " ", h("span", { class: "wm-line" }, "Football")),
      h("div", { class: "menu-rule", "aria-hidden": "true" }),
      h("p", { class: "tagline" }, "Call the plays. The X's and O's run them."),
      storageLine === null ? null : h("p", { class: "soft storage-line" }, storageLine),
      this.canvas2d ? h("div", { class: "menu-art-col" }, this.menuArt, this.diagramKey()) : null,
    ].filter((x): x is HTMLElement => x !== null);
  }

  /**
   * menu.diagramKey (spec CL18; revision 2.1, R21-4 and CL49): one aria-hidden line under the play, the
   * offense's disc and nickname, then the defense's X and nickname, in their markers. Its line is held
   * whenever the play shows, empty without a save, so the play never resizes when a save arrives; it is
   * filled as each loop starts (setDiagramKey).
   */
  private diagramKey(): HTMLElement {
    return h("p", { class: "diagram-key", "aria-hidden": "true" }, ...this.diagramKeyParts());
  }

  private diagramKeyParts(): HTMLElement[] {
    const k = this.menuKey;
    if (k == null) return [];
    const defense: Team = k.offense === "home" ? "away" : "home";
    // The ink is in the away team's frame (clipInk): O away, X home.
    const part = (side: "O" | "X", team: Team): HTMLElement => {
      const glyph = h("span", { class: "side-glyph" });
      glyph.innerHTML = markerGlyphSvg(side, team === "away" ? k.ink.O.fill : k.ink.X.fill, 14);
      return h("span", { class: "key-team" }, glyph, k.peek[team].nickname);
    };
    return [part("O", k.offense), part("X", defense)];
  }

  /**
   * A loop of the play started (SplashLoop's onLoop): the key names its offense and defense, or
   * empties when the loop is neutral. The loop's teams are matched to the save's by their marker
   * colors (inkKey), not by object, so an equal ink built elsewhere still names them.
   */
  private setDiagramKey(offense: Team, ink: FieldInk): void {
    const shown = this.menuInk;
    this.menuKey = shown != null && inkKey(shown.ink) === inkKey(ink) ? { offense, peek: shown.peek, ink: shown.ink } : null;
    const el = this.root.menu.querySelector<HTMLElement>(".diagram-key");
    el?.replaceChildren(...this.diagramKeyParts());
    this.placeDiagramKey();
  }

  /** The play shows no marks (the league data or the save check not in yet): the key names no one. */
  private clearDiagramKey(): void {
    this.menuKey = null;
    this.root.menu.querySelector<HTMLElement>(".diagram-key")?.replaceChildren();
    this.placeDiagramKey();
  }

  /** The save's marker colors (clipInk), the same object for the same peek so the key can tell which teams a loop shows. */
  private inkOf(peek: SavePeek | null): FieldInk | null {
    if (peek === null) return null;
    if (this.menuInk?.peek !== peek) this.menuInk = { peek, ink: clipInk(peek) };
    return this.menuInk.ink;
  }

  /** The main menu's rows column: the loading meter, or the rows, the status line and the footer keys. */
  private splashRows(): HTMLElement[] {
    // Before the worker's first progress message: the first paint's "Loading...", unchanged.
    if (this.loading === null ? this.stack.length === 0 : this.loading.file === "" && this.loading.done === 0) return [h("p", { class: "menu-lead" }, "Loading...")];
    if (this.loading !== null) {
      const pct = Math.round((this.loading.done / Math.max(1, this.loading.total)) * 100);
      const meter = h("div", { class: "progress", role: "progressbar", "aria-label": "Loading league data", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct) });
      const fill = h("div", { class: "progress-fill" });
      fill.style.width = `${pct}%`;
      meter.append(fill);
      return [h("p", { class: "menu-lead" }, "Loading league data"), h("div", { class: "progress-row" }, meter, h("span", { class: "soft mono" }, `${pct}%`)), h("p", { class: "soft mono" }, `${this.loading.done} of ${this.loading.total} files`)];
    }
    const model = this.screenModel() as ScreenModel;
    const rows = this.rowsGroup("Main menu", model.rows);
    // menu.cursor: the marker arrow rides in the sliding highlight, in the rows' 34 px left gutter.
    rows.querySelector<HTMLElement>(".row-hl")?.append(cursorArrowSvg());
    // A rebuild under a held finger keeps the hold's highlight showing.
    if (this.menuHeld != null) rows.classList.add("holding");
    // On a phone the notes sit under the labels, so Continue's mini bug wraps under its row's label.
    if (this.phone()) rows.classList.add("notes-under");
    // Continue always holds its two-line note's room, with a save, without one and while the save is
    // checked, and on a phone Quick play holds one note line: the sheet's heights never follow the save
    // (clipboard spec revision 2.1, R21-0, CL50; booth spec Decisions 12 and 15). Without its note,
    // Quick play carries an invisible copy of it on every form, so its height (wrapped or not, at any
    // width and text size) is the height it has with a save (revision 2.1, lead's ruling on CL48).
    const quick = rows.querySelector<HTMLElement>('button[data-key="1"]');
    if (quick !== null && quick.querySelector(".note") === null) quick.append(h("span", { class: "note note-ghost", "aria-hidden": "true" }, `(${QUICK_PLAY_SAVE_NOTE})`));
    rows.querySelector<HTMLElement>('button[data-key="2"]')?.classList.add("bug-slot");
    // Franchise's note comes and goes with the save check ("checking for a saved franchise", then the
    // stored franchise's short form, then its full form, or nothing) and its reason with the data: it is
    // one line, cut with an ellipsis (the whole text stays in the button's name), and on a phone the
    // row holds that line, so the check settling never changes the row's height (lead's FLAG, R21-0).
    const franchise = rows.querySelector<HTMLElement>('button[data-key="3"]');
    franchise?.classList.add("note-hold");
    if (this.phone()) {
      quick?.classList.add("note-slot");
      franchise?.classList.add("note-slot");
    }
    return [rows, h("p", { class: "status", role: "status" }), this.footer(false)];
  }

  /**
   * The clipboard's fit (spec revision 2.1, The ladder; DESIGN.md Main menu, Fit): one measured ladder
   * on every form. The board's size comes from boardBox (pure); the room inside it is measured. The
   * forms: a phone its own; desktop upright, and under 760 px tall turned after it. The fit steps, in
   * order: the rows at 44 px, the tagline hidden, then (desktop) the footer keys' line removed or (an
   * upright phone) the fitted one-line wordmark; a sideways phone stops at two. First pass, with the
   * play: across the forms, the first step count at which the board doesn't outgrow its size and the
   * play fits its room is kept. Second pass, without it: the first that stops the overflow. When nothing
   * fits, every step on, no play, the board upright (turned on a sideways phone); the menu scrolls.
   * Runs after every build (a resize, a text-size change, the fonts arriving). Its inputs are the
   * window, the text size, the fonts and a DOM whose heights don't follow the input mode, the save, the
   * pointer, the highlight or a held finger (R21-0), and it reads none of those.
   */
  private fitClipboard(frame: HTMLElement): void {
    this.menuDiagram = null;
    const board = frame.querySelector<HTMLElement>(".clip-board");
    if (!this.splashScreen() || board === null) return;
    const win = this.pageNow();
    const device: ClipDevice = this.stacked() ? "upright" : this.short() ? "sideways" : "desktop";
    const col = frame.querySelector<HTMLElement>(".menu-art-col");
    const key = col?.querySelector<HTMLElement>(".diagram-key") ?? null;
    const rowsWidth = device === "sideways" ? (this.phoneMenuLayout()?.side ?? 320) : CLIPBOARD.rowsCol * (this.settings.textSize / 100);
    const gap = device === "sideways" ? CLIPBOARD.shortGap : CLIPBOARD.gap;
    let boardH = 0;
    const apply = (f: ClipForm): void => {
      const b = boardBox({ windowWidth: win.width, windowHeight: win.height, insets: win.insets, device, form: f });
      boardH = b.board.h;
      frame.classList.toggle("turned", b.form === "turned");
      frame.style.setProperty("--board-w", `${b.board.w}px`);
      frame.style.setProperty("--board-h", `${b.board.h}px`);
      const two = b.form === "turned" && sheetColumns({ innerW: b.inner.w, rowsWidth, gap }).band === "two";
      frame.classList.toggle("band-one", !two);
    };
    const K = device === "sideways" ? 2 : 3;
    const steps = (k: number): void => {
      frame.classList.toggle("fit-rows44", k >= 1);
      frame.classList.toggle("fit-tagline", k >= 2);
      frame.classList.toggle("fit-footer", k >= 3 && device === "desktop");
      frame.classList.toggle("fit-wordmark", k >= 3 && device === "upright");
      // The wordmark's size and lines follow the steps (and the form's column).
      fitWordmark(frame, device === "sideways" || frame.classList.contains("fit-wordmark"));
    };
    const showPlay = (on: boolean): void => {
      frame.classList.toggle("no-art", !on || col === null);
    };
    const overflow = (): boolean => this.rectOf(board).height > boardH + 0.5;
    // The key's line is always there with the play (R21-4), so it is always counted.
    const keyRoom = (): number => (key === null ? 0 : CLIPBOARD.diagram.keyGap + this.rectOf(key).height);
    const measurePlay = (): DiagramFit | null => {
      if (col === null) return null;
      const r = this.rectOf(col);
      return diagramFit(r.width, r.height - keyRoom());
    };
    const forms: ClipForm[] = device === "upright" ? ["upright"] : device === "sideways" ? ["turned"] : win.height >= CLIPBOARD.turnBelowHeight ? ["upright"] : ["upright", "turned"];
    for (const f of forms) {
      apply(f);
      for (let k = 0; k <= K; k++) {
        steps(k);
        showPlay(true);
        if (overflow()) continue;
        const fit = measurePlay();
        if (fit !== null) return this.placeDiagram(col, fit, keyRoom());
      }
    }
    for (const f of forms) {
      apply(f);
      for (let k = 0; k <= K; k++) {
        steps(k);
        showPlay(false);
        if (!overflow()) return this.placeDiagram(col, null, 0);
      }
    }
    // Nothing fits (large text, the smallest phones): every step, no play; the board grows and the menu scrolls.
    apply(device === "sideways" ? "turned" : "upright");
    steps(K);
    showPlay(false);
    this.placeDiagram(col, null, 0);
  }

  /**
   * The play's fit for drawMenuArt; no fit, the art column (canvas and key) leaves the sheet. The play
   * and its key's line, one block, are centered in the column's height on a whole pixel (--diagram-y),
   * and across it upright (--diagram-x; the turned form's CSS keeps it left).
   */
  private placeDiagram(col: HTMLElement | null, fit: DiagramFit | null, keyRoom: number): void {
    this.menuDiagram = fit;
    if (fit === null) {
      col?.remove();
      return;
    }
    if (col === null) return;
    const r = this.rectOf(col);
    col.style.setProperty("--diagram-h", `${fit.height}px`);
    col.style.setProperty("--diagram-y", `${Math.max(0, Math.floor((r.height - (fit.height + keyRoom)) / 2))}px`);
    // Centered across the column on a whole pixel (a half pixel blurs the 1 px rules).
    col.style.setProperty("--diagram-x", `${Math.max(0, Math.floor((r.width - fit.width) / 2))}px`);
    this.placeDiagramKey();
  }

  /** The key's line centered under the play on a whole pixel (upright; turned, CSS keeps it left), after each change of its words. */
  private placeDiagramKey(): void {
    const key = this.root.menu.querySelector<HTMLElement>(".diagram-key");
    const col = key?.parentElement ?? null;
    if (key == null || col === null) return;
    key.style.setProperty("--key-x", `${Math.max(0, Math.floor((this.rectOf(col).width - this.rectOf(key).width) / 2))}px`);
  }

  /**
   * The play on the clipboard's sheet (spec splash.ts; booth spec Decisions 7, 12 and 15): ruled and
   * neutral from the first render; once the league data is in and the save check settles, the loop
   * starts in the saved game's markers or color.ink. Teams that arrive later reach a running loop at
   * its next boundary. Restarts when the fit (s and yards), the motion setting, the device pixel ratio
   * or the page's scale changes, or when the loop stopped because the canvas left the page.
   */
  private drawMenuArt(): void {
    const c = this.menuArt;
    const fit = this.menuDiagram;
    if (!c.isConnected || fit == null) return;
    const t = this.templates;
    const ui = this.ui;
    const still = this.reducedMotion();
    const settled = t !== null && ui !== null && this.menuSettled();
    const peek = settled && this.hasSave ? (this.peek ?? null) : null;
    const teams = this.inkOf(peek);
    const human: Team = peek?.human ?? "away";
    const key = JSON.stringify([fit.s, fit.yards, this.settings.textSize, settled, window.devicePixelRatio, this.pageK(), still, still || !settled ? [teams, human] : null]);
    if (key === this.menuArtKey && (this.splashLoop.running || still || !settled)) {
      // A running loop takes the teams at its next boundary, never mid-play (Decision 12).
      if (this.splashLoop.running) this.splashLoop.setScene(teams, human);
      return;
    }
    this.menuArtKey = key;
    const art = settled ? (call: SplashCall, s: number) => splashFrame(t, { offense: ui.personnel.offense[call.formation] ?? {}, defense: ui.personnel.packages[call.pkg] ?? {} }, s, call) : null;
    // No marks (after a game the save is read again): no loop starts, so nothing else clears the key.
    if (art === null) this.clearDiagramKey();
    this.splashLoop.run(c, fit, t?.field ?? { markYards: 1.4, markMinPx: 14 }, art, still, teams, human, this.pageK(), (offense, ink) => this.setDiagramKey(offense, ink));
  }

  /** The status line's text: working, the status (else the highlighted off row's reason), the storage warning. */
  private statusText(): string {
    return this.statusParts()
      .map((p) => p.text)
      .join(" ");
  }

  /**
   * The status line's parts, in priority order (Chunk 3 rulings, R13 and R14): "Working..." while the
   * sim's reply is late; the status the last press set, else the highlighted off row's reason; the
   * storage warning; with no status, the franchise season's note. Desktop and the role=status line
   * show them joined; a phone draws one at a time. The franchise screens name their own wait
   * ("Building the player pool...", "Waiting for the ..."), and the draft room's line is the room's
   * own status alone.
   */
  private statusParts(): { readonly kind: "working" | "press" | "warning" | "hurt" | "note"; readonly text: string }[] {
    // In menu mode the storage line shows once, in the main menu's body (main menu spec decision 11).
    const warning = uiMode(this.game) === "menu" ? "" : (this.storageWarning ?? "");
    // Stacked, an off tile's reason is on the tile (R3): by touch the status never repeats it (no
    // finger down there is no highlighted row; a held tile's note is its description), and nor does
    // any held tile.
    const held = (this.heldKey ?? "") !== "";
    // On a phone's main menu the off row's reason is on the row in both modes, never in the one-line
    // status (clipboard spec revision 2.1, R21-3, CL51).
    // Desktop Home's reason line says it, so the status line doesn't say it again.
    const home = this.homeDesk();
    const reason = (this.phone() && (this.inputMode === "touch" || held || this.splashScreen())) || home ? "" : this.offReason();
    const status = home && this.status !== "" && this.offReason().endsWith(`: ${this.status}.`) ? "" : this.status;
    const top = this.top();
    const busy = top?.id === "franchiseNew" && top.f.building ? "Building the player pool..." : top?.id === "trade" && top.t.waiting && top.t.offer.partner !== null ? `Waiting for the ${this.seasonNick(top.t.offer.partner)}...` : top?.id === "freeAgents" && top.players === null ? FREE_LOADING : "Working...";
    const waiting = this.backup.waiting();
    const working = { kind: "working" as const, text: waiting ?? (this.working ? busy : "") };
    if (top?.id === "draft") return [working, { kind: "press" as const, text: this.roomStatus() }].filter((p) => p.text !== "");
    const parts = [
      working,
      { kind: "press" as const, text: status !== "" ? status : waiting === null ? reason : "" },
      { kind: "warning" as const, text: warning },
      { kind: "hurt" as const, text: this.hurtInNoteLine() },
      { kind: "note" as const, text: this.status === "" ? this.seasonNote() : "" },
    ];
    return parts.filter((p) => p.text !== "");
  }

  /** The injury line, where a phone's calling screen has no room for the last play it sits under. */
  private hurtInNoteLine(): string {
    const g = this.game;
    if (g === null || this.top()?.id !== "game" || !this.phone() || (this.phoneFit?.lastPlay ?? "full") === "full") return "";
    return this.hurtText(g);
  }

  /**
   * Writes the status into its line. On a phone each part is its own span, so the role=status line
   * keeps the whole joined text for screen readers while renderNoteLine draws one part (R14).
   */
  private writeStatus(el: HTMLElement): void {
    if (!this.phone()) {
      el.textContent = this.statusText();
      if (el.classList.contains("no-room")) this.quietReason(el);
      return;
    }
    const nodes: Node[] = [];
    for (const p of this.statusParts()) {
      if (nodes.length > 0) nodes.push(document.createTextNode(" "));
      nodes.push(h("span", { class: "part", "data-part": p.kind }, ...(p.kind === "hurt" ? this.noteNodes(this.game, p.text) : [p.text])));
    }
    el.replaceChildren(...nodes);
  }

  /** Over a card's foot, an off row's reason is for screen readers only: the row shows it itself. Any other message shows. */
  private quietReason(el: HTMLElement): void {
    const parts = this.statusParts();
    const offRow = ({ kind, text }: { readonly kind: string; readonly text: string }): boolean => kind === "press" && [...this.currentRows().keys()].some((i) => this.offReason(i) === text || this.offReason(i).endsWith(`: ${text}.`));
    el.classList.toggle("quiet", parts.every(offRow));
    if (parts.length > 1) el.replaceChildren(...parts.map((p) => h("span", offRow(p) ? { class: "quiet" } : {}, `${p.text} `)));
  }

  /** The pointer came to a row that a message lies over: the message goes. */
  private uncover(row: HTMLElement): void {
    const el = row.closest<HTMLElement>(".ov-menu")?.querySelector<HTMLElement>(this.homeDesk() ? ".brief .status" : ".no-room") ?? null;
    if (el === null || el.textContent === "" || el.classList.contains("quiet")) return;
    const [over, under] = [this.rectOf(el), this.rectOf(row)];
    if (under.bottom <= over.top || under.top >= over.bottom) return;
    if (this.homeDesk()) this.clearHomeStatus();
    else this.status = "";
    this.renderStatus();
  }

  private renderStatus(): void {
    const box = this.container();
    if (this.homeDesk()) {
      const { message, warning } = this.homeStatus();
      return sayHomeStatus(this.root.panel, message, warning);
    }
    const el = box.querySelector<HTMLElement>(".status");
    if (el !== null) this.writeStatus(el);
    if (this.phone()) this.renderNoteLine(box);
    // Settings: what the highlighted row changes (decision 7).
    const desc = box.querySelector<HTMLElement>(".setting-desc");
    const action = this.screenModel()?.rows[this.highlight]?.action ?? "";
    if (desc !== null) desc.textContent = action === "speed" ? speedDescription(this.speedSteps()) : (SETTINGS_DESCRIPTION[action] ?? "");
  }

  /** The season screens' standing status words: the load warnings on the hub (F2, F7), "No games played yet." on Standings before week 1 (F8). */
  private seasonNote(): string {
    const top = this.top();
    if (top?.id === "hub" && this.fr.warnings) return "This franchise was saved by another version. Some checks were skipped.";
    if (top?.id === "league" && top.tab === 0 && this.fr.season?.standings?.gamesCounted === 0) return "No games played yet.";
    return this.orderStatus(top);
  }

  /**
   * The board's status line (F5): an off choice's reason, else the message until the next key (a
   * guard, an off row's sentence, the drafted line), else the Auto-pick preview while on the clock.
   */
  private roomStatus(): string {
    const room = this.fr.room;
    if (room === null) return "";
    if (this.status !== "") return this.status;
    if (room.note !== null) return room.note;
    const v = room.view;
    if (room.beat !== null || v === null || !v.userOnClock || room.busy !== null) return "";
    // The preview keeps the status line at every size (spec Model output: shown before you commit).
    // A kicker or punter the tab doesn't list: where to find him (2026-12-12, FR25).
    if (room.preview === undefined) return "";
    // From the tab and the targets alone: no board re-sort on each arrow (the fast path, b809ef6).
    const hint = previewTabHint(room.preview, DRAFT_TABS[room.tab] ?? "All", v.user.targetsAvailable);
    return hint === "" ? autoPickLine(room.preview) : `${autoPickLine(room.preview)} ${hint}`;
  }

  /** Fit step 1's second line: the highlighted player's position skills, or "" (no board, no player). */
  private roomSkills(): string {
    const room = this.fr.room;
    if (room === null || room.beat !== null || room.view === null) return "";
    const p = this.roomBoard().rows[room.sel];
    if (p === undefined) return "";
    return positionSkills(p.position, this.templates?.overallWeights ?? {}).map((k) => `${ratingLabel(k)} ${p.skills[k] ?? ""}`).join(", ");
  }

  /** Lines under a screen's rows: on Settings, the highlighted row's description and the not-stored line. */
  private afterRows(top: Overlay): HTMLElement[] {
    if (top.id === "franchise") return [h("p", { class: "soft mono seeds" }, franchiseSeedLine(this.fr.stored?.seed ?? 0))];
    if (top.id === "franchiseNew") {
      const f = top.f;
      const league = this.fr.league;
      if (league === null || f.teams === null) return [];
      return setupLines({ teams: f.teams.length, league, slot: f.slot, picks: f.picks }).map((l) => h("p", { class: "soft" }, l));
    }
    if (top.id !== "settings" && top.id !== "gamePace") return [];
    return [h("p", { class: "setting-desc soft" }), this.settingsStored ? null : h("p", { class: "soft" }, SETTINGS_NOT_STORED)].filter((x): x is HTMLElement => x !== null);
  }

  /** An off row under the highlight says why it is off in the status line too (usability pass U2). */
  private offReason(at = this.highlight): string {
    const top = this.top();
    if (top === undefined) return "";
    if (top.id === "game") {
      const g = this.game;
      if (g === null || g.menu === null || this.ui === null || this.animating) return "";
      const r = menuRows(g.menu, this.menuData(), this.menuExtra(g))[at];
      return r === undefined || r.on ? "" : `${r.label}: ${r.reasonText ?? reasonText(r.reason)}.`;
    }
    const r = this.screenModel()?.rows[at];
    return r === undefined || r.on ? "" : `${r.label}: ${r.reason ?? "not available"}.`;
  }

  /** The state the HUD shows: the open request's state (the moment it is decided in) over the committed state. */
  private hudState(g: GameView): GameState | null {
    const s = g.state;
    const r = g.request?.state ?? null;
    if (s === null || r === null || g.committed === true) return s;
    return { ...s, ...r };
  }

  /** The two team swatches of the matchup on screen, as its kits (matchupInk). */
  private swatches(m: Matchup): MatchupSwatches {
    const s = this.slots(m);
    return matchupSwatches(s.away, s.home);
  }

  /**
   * The score bug (DESIGN.md Prime Time, HUD Score bug; usability pass U5): one fused unit, away then
   * home, each a name plate in its team's fill (name over timeout bars, the You tag) and a dark score
   * box (possession glyph, score), then the game segment (period and clock over the clock state) and
   * the down segment. Outside it: the Under 2:00 tag, the tempo tag, then the key hints that work now.
   * A change from the last build starts its motion (noteBug); the clock itself never animates.
   */
  private renderTopBar(): void {
    const bar = this.root.topBar;
    const g = this.game;
    if (g === null) {
      bar.replaceChildren(h("span", { class: "brand" }, "Clipboard Football"));
      return;
    }
    const inks = this.inks(g.matchup);
    const s = this.hudState(g);
    const now = performance.now();
    const still = this.reducedMotion();
    // During the play the rail holds Space, S and M when it fits; otherwise they show here.
    const railShown = this.stageNow().rail !== null;
    // Stacked: no key hints in the band; the strip's Menu button and the play bar do their work.
    const keys = this.phone()
      ? h("span", { class: "bar-keys" })
      : g.run != null
      ? h("span", { class: "bar-keys" }, ...(railShown ? [] : this.runKeys()))
      : this.animating
      ? h("span", { class: "bar-keys" }, ...(railShown ? [] : this.playKeys()))
      : this.top()?.id === "game"
        ? h("span", { class: this.whyOpen() === null ? "bar-keys" : "bar-keys why-over" }, keyHint("Esc", "Menu"))
        : h("span", { class: "bar-keys" });
    const perHalf = this.ui?.rules.timeouts.perHalf ?? 3;
    // "1st & 10 at OPP 39": the down and distance in display caps, the spot under it.
    const sit = s === null ? "" : situationText(s, g.human);
    const at = sit.indexOf(" at ");
    const dd = at < 0 ? sit : sit.slice(0, at);
    const spot = at < 0 ? "" : sit.slice(at + 4);
    const ball = s !== null && s.phase !== "final" ? s.possession : null;
    this.noteBug({ seed: g.matchup.seed, score: { home: s?.score.home ?? 0, away: s?.score.away ?? 0 }, ball, dd, spot }, now, still);
    const plate = (t: Team): HTMLElement => {
      const ink = inks[t];
      const el = h("div", { class: darkTier(ink.fill) ? "cell plate dark" : "cell plate" });
      if (this.desk === true && needsEdge(ink)) el.classList.add("edge");
      el.style.background = ink.fill;
      el.style.color = ink.ring;
      markRoad(el, ink.fill, ink.ring);
      const left = s === null ? perHalf : s.timeouts[t];
      const pips = h("span", { class: "pips", "aria-label": `${left} timeouts left` });
      for (let i = 0; i < perHalf; i++) pips.append(h("span", { class: i < left ? "pip on" : "pip", "aria-hidden": "true" }));
      el.append(h("span", { class: "name" }, g.matchup[t].nickname), h("span", { class: "plate-sub" }, pips, t === g.human ? h("span", { class: "you" }, "You") : null));
      // On a phone the name also holds the team's code: fit step 11 shows it in the nickname's place,
      // and the nickname stays for screen readers (Decision 14).
      const code = this.phone() ? g.matchup[t].code : undefined;
      if (code !== undefined) el.querySelector(".name")?.replaceChildren(h("span", { class: "nick" }, g.matchup[t].nickname), h("span", { class: "code", "aria-hidden": "true" }, code));
      return el;
    };
    const scoreBox = (t: Team): HTMLElement => {
      const box = h("div", { class: "cell score-box" });
      const digits = h("span", { class: "score" }, h("span", { class: "score-now" }, String(s === null ? 0 : s.score[t])));
      // Odometer: the old number rolls up and out, the new one up into place, while the box takes
      // the scoring team's fill at 0.35 and lets it go.
      const f = still ? null : this.flights.get(`score-${t}`, DUR.fast * 5, now);
      if (f !== null) {
        digits.classList.add("odo");
        digits.append(h("span", { class: "score-old", "aria-hidden": "true" }, f.data["from"] ?? ""));
        const [r, gg, b] = rgbOf(inks[t].fill);
        box.style.setProperty("--flash", `rgba(${r}, ${gg}, ${b}, 0.35)`);
        resume(box, "flash", f.elapsed);
      }
      box.append(h("span", { class: "poss" }, ball === t ? h("span", { class: "dot", "aria-hidden": "true" }) : null), digits);
      if (ball === t) box.append(h("span", { class: "visually-hidden" }, "ball"));
      return box;
    };
    if (s === null) {
      // Before the opening toss is settled.
      bar.replaceChildren(h("div", { class: "bug" }, plate("away"), scoreBox("away"), plate("home"), scoreBox("home"), h("div", { class: "cell seg game" }, h("span", { class: "period" }, "Coin toss"))), keys);
      this.fitTopBar();
      return;
    }
    const clock = this.clockOverride ?? s.clock;
    const regulation = this.ui?.rules.game.regulationPeriods ?? 4;
    const lateHalf = s.phase !== "final" && clock <= 120 && (s.period % 2 === 0 || s.period > regulation);
    const game = h(
      "div",
      { class: "cell seg game" },
      h("span", { class: "game-line" }, h("span", { class: "period" }, s.phase === "final" ? "Final" : g.periodEnd != null ? `End ${periodText(g.periodEnd, regulation)}` : periodText(s.period, regulation)), h("span", { class: lateHalf ? "clock late" : "clock" }, clockText(clock))),
      s.phase === "final" ? null : h("span", { class: "clock-state" }, s.clockRunning ? "Running" : "Stopped"),
    );
    // Hidden at Final: the bug ends at the game segment.
    const down = s.phase === "final" ? null : this.downSegment(dd, spot, now, still);
    const late = lateHalf ? h("span", { class: "tag late-tag" }, "Under 2:00") : null;
    // moment.twoMinute: the clock turns signal over dur.base and the tag comes in from 8 px left.
    const tm = still || !lateHalf ? null : this.flights.get("twoMin", DUR.base, now);
    if (tm !== null) {
      const c = game.querySelector<HTMLElement>(".clock");
      if (c !== null) resume(c, "two-min", tm.elapsed);
      if (late !== null) resume(late, "two-min", tm.elapsed);
    }
    const tempo = g.request?.kind === "offenseCall" && g.request.tempo !== "normal" ? h("span", { class: "tag tempo" }, tempoText(g.request.tempo)) : null;
    bar.replaceChildren(...[h("div", { class: "bug" }, plate("away"), scoreBox("away"), plate("home"), scoreBox("home"), game, down), late, tempo, keys].filter((x): x is HTMLElement => x !== null));
    this.fitTopBar();
    // Possession change: the glyph slides from the other score box along the bug (measured once laid out).
    const pf = still || ball === null ? null : this.flights.get("poss", DUR.tick, now);
    if (pf !== null) {
      const slots = bar.querySelectorAll<HTMLElement>(".score-box .poss");
      const slot = (t: string | null | undefined): HTMLElement | undefined => slots[t === "away" ? 0 : 1];
      const to = slot(ball);
      const from = slot(pf.data["from"]);
      const dot = to?.querySelector<HTMLElement>(".dot") ?? null;
      if (dot !== null && to !== undefined && from !== undefined) {
        dot.style.setProperty("--poss-dx", `${Math.round(this.rectOf(from).left - this.rectOf(to).left)}px`);
        resume(dot, "slide", pf.elapsed);
      }
    }
  }

  /**
   * The bug's motion marks a change the engine made (DESIGN.md "How the bug moves"): a score, the
   * team with the ball, the down and distance or the spot. Compared with the last build of the same
   * game; reduced motion starts nothing (the new value shows at once).
   */
  private noteBug(v: BugShown, now: number, still: boolean): void {
    const last = this.bugShown;
    this.bugShown = v;
    if (last === null || last.seed !== v.seed || still) return;
    for (const t of ["away", "home"] as const) if (v.score[t] !== last.score[t]) this.flights.start(`score-${t}`, { from: String(last.score[t]) }, now);
    if (v.ball !== null && last.ball !== null && v.ball !== last.ball) this.flights.start("poss", { from: last.ball }, now);
    if (v.dd !== last.dd || v.spot !== last.spot) this.flights.start("down", { dd: last.dd, spot: last.spot }, now);
  }

  /**
   * hud.downDistance: "3RD & 4" over the spot. A change swaps it (the old text up and out over
   * dur.fast, the new up from 8 px below over dur.base); a new first down then fills it signal once.
   */
  private downSegment(dd: string, spot: string, now: number, still: boolean): HTMLElement {
    const seg = h("div", { class: "cell seg down" }, h("span", { class: "dd-now" }, h("span", { class: "bar-dd" }, dd), spot === "" ? null : h("span", { class: "bar-spot" }, spot)));
    const f = still ? null : this.flights.get("down", DUR.base, now);
    if (f !== null) {
      const oldSpot = f.data["spot"] ?? "";
      seg.append(h("span", { class: "dd-old", "aria-hidden": "true" }, h("span", { class: "bar-dd" }, f.data["dd"] ?? ""), oldSpot === "" ? null : h("span", { class: "bar-spot" }, oldSpot)));
      resume(seg, "swap", f.elapsed);
    }
    // One flash, never repeated. Reduced motion: the fill shows as a state for the same time.
    // 900 ms in all, from data/ui/motion.json moments.firstDown (the CSS animation reads it from the element).
    const flash = this.motion?.moments.firstDown.flashMs ?? BUG_MOTION.firstDownFlash;
    seg.style.setProperty("--first-down-flash", `${flash}ms`);
    const fd = this.flights.get("firstDown", still ? flash : DUR.base + flash, now);
    if (fd !== null) {
      if (!still) resume(seg, "first-down", fd.elapsed, "--fd-since");
      else {
        seg.classList.add("first-down-still");
        window.clearTimeout(this.barTimer);
        this.barTimer = window.setTimeout(() => this.renderTopBar(), Math.max(0, flash - fd.elapsed));
      }
    }
    return seg;
  }

  /** Space, S and M: the keys that work during the play (top bar or rail). */
  private playKeys(): HTMLElement[] {
    return [keyHint("Space", "Skip"), keyHint("S", "Speed", this.settings.speed), keyHint("M", "Player card")];
  }

  /**
   * The bar never clips a score, the clock or down and distance (U5): when it is wider than the
   * window it applies TOP_BAR_FIT_STEPS in order (ui/topbar.ts).
   */
  private fitTopBar(): void {
    const bar = this.root.topBar;
    bar.classList.remove(...TOP_BAR_FIT_STEPS, ...PHONE_BAR_FIT_STEPS);
    fitBar(
      () => bar.scrollWidth > bar.clientWidth,
      (c) => bar.classList.add(c),
      this.phone() ? PHONE_BAR_FIT_STEPS : [],
    );
    // The phone line score names the teams as the bug does (gap ruling 3).
    (document as Partial<Document>).documentElement?.classList.toggle("bug-codes", this.phone() && bar.classList.contains("fit-11"));
  }

  /**
   * The play rail (DESIGN.md Play screen, hud.playRail): read only, beside the field when it fits.
   * This play from the snap and the keys that work now, pinned to the bottom (no result card:
   * DESIGN.md Broadcast build review 5). Rebuilt only when its text or phase changes.
   */
  private renderRail(): void {
    if (this.phone()) return this.renderPhoneRail();
    // Off the phone play screen: the next phone play's chrome fades in from its own first frame (R11).
    this.phoneRailAt = null;
    const el = this.root.rail;
    const stage = this.stageNow().rail;
    const r = this.railPlay;
    const run = this.game?.run == null ? null : this.runLines(this.game);
    const show = ((this.animating && r !== null) || run !== null) && stage !== null && uiMode(this.game) === "game" && !this.layoutNow.tooSmall;
    el.hidden = !show;
    if (!show || stage === null) {
      this.railKey = "";
      return;
    }
    el.style.left = `${stage.left}px`;
    el.style.top = `${stage.top}px`;
    el.style.width = `${stage.width}px`;
    el.style.height = `${stage.height}px`;
    if (this.wide === true) return this.renderMatchup(el, r, run, stage);
    const key = JSON.stringify(run ?? [r?.calls, r?.phase]);
    // hud.playRail (DESIGN.md Play screen): words on the stage beside the field, no cards.
    const keys = h("div", { class: "rail-keys" }, ...(run === null ? this.playKeys() : this.runKeys()));
    if (key === this.railKey) {
      el.querySelector(".rail-keys")?.replaceWith(keys);
      return;
    }
    this.railKey = key;
    const parts: HTMLElement[] = [];
    const inks = this.game === null ? null : this.inks(this.game.matchup);
    // Each team's call on its own line in type.row, led by that team's side glyph at 14 px.
    if (run !== null) parts.push(h("section", { class: "rail-play", "aria-label": this.runName() }, ...run.map((l, i) => h("p", { class: i === 0 ? "section-label" : "result-short" }, l))));
    else if (r !== null && r.phase !== "pre") parts.push(h("section", { class: "rail-play", "aria-label": "This play" }, h("p", { class: "section-label" }, r.auto === true ? "This play (auto)" : "This play"), ...r.calls.map((c) => h("p", { class: "rail-calls" }, inks === null ? null : sideGlyph(c.mark, inks[c.team], SIDE_GLYPH.calls), c.text))));
    el.replaceChildren(...parts, keys);
  }

  /** GD30: the wide stage's rail, the matchup over the key strip. Rebuilt only when what it says or its size changes. */
  private renderMatchup(el: HTMLElement, r: App["railPlay"], run: readonly string[] | null, stage: { readonly width: number; readonly height: number }): void {
    const g = this.game;
    if (g === null) return;
    const keys = h("div", { class: "rail-keys" }, ...(run === null ? this.playKeys() : this.runKeys()));
    const key = JSON.stringify(["wide", run ?? [r?.calls, r?.phase, r?.auto], stage.width, stage.height, this.settings.textSize]);
    if (key === this.railKey) {
      el.querySelector(".rail-keys")?.replaceWith(keys);
      return;
    }
    // GD31: the calls wipe in on the build that first shows them, never on one that follows a resize.
    const wasPre = this.railKey.includes('"pre"');
    this.railKey = key;
    el.replaceChildren(this.matchupRail(g, r, run), keys);
    for (const art of el.querySelectorAll<HTMLElement>(".matchup-art")) if (art.clientHeight < STAGE.matchupArtMin) art.remove();
    this.fitSlabNames(el);
    if (wasPre && run === null && r?.phase === "snap" && !this.reducedMotion()) for (const c of el.querySelectorAll<HTMLElement>(".matchup-call:not(.matchup-name), .matchup-art")) c.classList.add("wipe-in");
  }

  /**
   * GD30 to GD33: the two calls head to head, each side's slab in its team's color, the defense on top
   * and the offense under it, as they line up on the grass (CSS order; the DOM has yours first).
   * Before the snap a slab holds its team's nickname and nothing about the call. A side with no call of
   * its own (a kick, a try) keeps its nickname. During an auto defense run theirs carries the run's lines.
   */
  private matchupRail(g: GameView, r: App["railPlay"], run: readonly string[] | null): HTMLElement {
    const inks = this.inks(g.matchup);
    const offense = r?.possession ?? g.framePossession ?? g.state?.possession ?? g.human;
    const slab = (t: Team): HTMLElement => {
      const mine = t === g.human;
      const el = h("section", { class: `slab matchup-side ${t === offense ? "offense" : "defense"}` });
      this.slabInk(el, inks[t]);
      const nick = g.matchup[t].nickname;
      const [head, result] = run ?? [];
      if (run !== null && !mine && head !== undefined) {
        el.classList.add("plain");
        el.append(h("p", { class: "matchup-who" }, head), h("p", { class: `matchup-call${isSentence(result ?? nick) ? " sentence" : ""}` }, result ?? nick));
        return el;
      }
      const part = run !== null || r === null || r.phase === "pre" ? undefined : r.calls.find((c) => c.team === t);
      if (part === undefined) {
        el.classList.add("plain");
        el.append(h("p", { class: "matchup-call matchup-name" }, nick));
        return el;
      }
      const who = mine ? "You" : "They";
      const words = part.text.replace(/^(You|They): /, "").replace(/\.$/, "");
      el.append(h("p", { class: "matchup-who" }, sideGlyph(part.mark, inks[t], STAGE.matchupGlyph), mine && r?.auto === true ? `${who} (auto)` : who), h("p", { class: `matchup-call${isSentence(words) ? " sentence" : ""}` }, words));
      const c = part.mark === "O" ? (r?.offense === undefined ? null : this.offenseCounts(r.offense)) : r?.defense == null ? null : this.defenseCounts(r.defense);
      if (c !== null && this.templates !== null) {
        const plan = cardArt(c.side === "offense" ? "play" : "coverage", c.unit, c.call, c.counts, this.templates);
        const art = h("div", { class: "matchup-art", "aria-hidden": "true" });
        art.innerHTML = windowedArt(cardSvg(plan, c.side), artWindow([plan], c.side));
        el.append(art);
      } else el.classList.add("plain");
      return el;
    };
    return h("div", { class: "matchup", role: "group", "aria-label": run !== null ? "Their drive" : "This play" }, slab(g.human), slab(other(g.human)));
  }

  /** Before the snap a nickname is as large as its slab is wide: the style's size, or what a longer one fits at. */
  private fitSlabNames(root: HTMLElement): void {
    for (const name of root.querySelectorAll<HTMLElement>(".matchup-name")) {
      name.style.fontSize = "";
      const [wide, room] = [name.scrollWidth, name.clientWidth];
      if (room > 0 && wide > room) name.style.fontSize = `${Math.floor((parseFloat(getComputedStyle(name).fontSize) * room) / wide)}px`;
    }
  }

  /** GD7: a team slab's colors, set inline; a fill that sits near the stage's own dark takes its tier's inset ring for an edge. */
  private slabInk(el: HTMLElement, ink: TeamInk): void {
    el.classList.add("slab");
    el.style.setProperty("--team-fill", ink.fill);
    el.style.setProperty("--team-ink", ink.ring);
    if (needsEdge(ink)) el.classList.add("edge");
    if (isRoad(ink.fill)) el.classList.add("road");
  }

  /**
   * `tile`: a phone call tile (chunk 2 build rulings, R3), the play card tile's two parts: the label,
   * then a bottom line with the personnel line or the off reason, in words without brackets.
   */
  private rowButton(r: { key: string; label: string; on: boolean; reason?: string; note?: string; pick?: boolean; option?: string; swatches?: ScreenRow["swatches"]; swatch?: string }, i: number, onClick: () => void, tile = false): HTMLElement {
    const keyText = r.key === "Esc" ? "Esc" : r.key === "Space" ? "Space" : r.key === "Left" ? "←" : r.key === "Right" ? "→" : r.key;
    const bug = r.note !== undefined && r.swatches !== undefined;
    const sub = !tile ? null : r.on && r.pick !== undefined ? pickTileNote(r) : !r.on ? h("span", { class: "tile-sub reason" }, r.reason ?? "not now") : r.note !== undefined && !bug ? h("span", { class: "tile-sub personnel" }, r.note) : null;
    const b = h(
      "button",
      // U5: Earlier call's accessible name carries its key ("5, Earlier call: Under center, Inside run").
      // A mini bug note is in the name, the swatches aren't ("Continue, Lanterns 7, Herons 10, 2nd 14:53").
      { class: `row${r.on ? "" : " off"}${i === this.highlight ? " hl" : ""}`, type: "button", "data-i": String(i), "data-key": r.key, "aria-disabled": r.on ? undefined : "true", "aria-label": r.option === EARLIER_CALL ? `${r.key}, ${r.label}${r.on ? "" : ` (${r.reason ?? "not now"})`}` : bug ? `${r.label}, ${r.note ?? ""}` : undefined },
      h("span", { class: "key" }, keyText),
      h("span", { class: "label" }, r.label),
      ...(sub !== null
        ? [sub]
        : [r.pick !== undefined && this.desk === true ? pickNote(r) : r.note === undefined ? null : r.swatches !== undefined ? bugNote(r.note, r.swatches) : r.swatch !== undefined ? h("span", { class: "note team-note" }, swatch(r.swatch), r.note) : bracketed("note", r.note, this.desk === true), r.on ? null : bracketed("reason", r.reason ?? "not now", this.desk === true)]),
    );
    if (sub !== null) b.classList.add("two-part");
    // A tile drawn again under a finger that holds it stays held.
    if (tile && this.home?.on === true && this.heldKey === r.key) b.classList.add("held");
    const pr = this.pressed;
    if (pr !== null && r.on && pr.key === r.key && pr.screen === this.clickScreen()) {
      const elapsed = performance.now() - pr.at;
      if (elapsed < DUR.fast) resume(b, "pressed", elapsed);
      else this.pressed = null;
    }
    b.addEventListener("click", (e) => {
      if (clickPicks(e.detail) && this.movePress(r.key) !== "early") onClick();
    });
    const hover = (): void => {
      // On Home a row or a card shows its call on the board as it takes the highlight, as a play card does.
      const shows = this.homeDesk() && this.highlight !== i;
      this.highlight = i;
      if (shows) {
        this.clearHomeStatus();
        this.previewArmed = true;
        this.updatePreview();
      }
      this.markHighlight();
      // Focus follows the highlight, as the play cards' does: a row the keyboard (or the menu's
      // opening focus) left focused would otherwise keep its focus ring as a second selected mark.
      // Only from a sibling row, so a legend key or a scroller the keyboard holds keeps its focus.
      const was = document.activeElement as HTMLElement | null;
      if (was != null && was !== b && ((was.parentElement === b.parentElement && was.classList?.contains("row") === true) || (this.homeDesk() && was.dataset["i"] !== undefined))) b.focus({ preventScroll: true });
      this.renderStatus();
    };
    // On the main menu only a moving pointer takes the highlight: a row rebuilt under a resting
    // cursor gets mouseenter too, and that must not pull the highlight off Continue (decision 4).
    // Elsewhere mouseenter hovers, except after a key until the pointer really moves
    // (keyedSinceMove): the reveal scroll slides rows under a resting cursor.
    // Home is as the main menu: a pick that arrives under a resting cursor must not take the highlight from All calls.
    // Hover is a mouse's only (phone layout spec, Decision 6): a tap's mouseenter moves nothing.
    b.addEventListener("mouseenter", () => {
      if (this.top()?.id !== "title" && !this.homeDesk() && !this.keyedSinceMove && hoverAllowed(this.inputMode, this.lastPointer)) hover();
    });
    b.addEventListener("pointermove", (e) => {
      if (!hoverAllowed(this.inputMode, e.pointerType)) return;
      if (!this.pointerMoved(e) || this.whyRun?.rests(e) === true) return;
      this.keyedSinceMove = false;
      if (this.top()?.id !== "title") {
        if (this.highlight !== i) hover();
        this.uncover(b);
        return;
      }
      if (!this.autoHighlight && this.highlight === i) return;
      this.autoHighlight = false;
      hover();
    });
    // On Home, Tab or a screen reader takes the highlight along, so Enter calls the card that is read.
    b.addEventListener("focus", () => {
      if (!this.homeDesk() || this.highlight === i) return;
      hover();
      // The browser counts a row under the pinned reason line as in view, so Home brings it out, as its number does.
      const menu = b.closest<HTMLElement>(".ov-menu.home");
      if (this.pressing !== true && menu !== null) this.showPick(menu);
    });
    return b;
  }

  /**
   * A pointermove that really moved the pointer: by its movement, or (where a browser or device
   * reports 0 movement for real moves) to a place other than its last pointermove's. A row sliding
   * under a resting pointer is neither: the pointer is where it was, at the last key and since.
   * Records the place either way (the window's listener runs after the row's and records it too).
   */
  private pointerMoved(e: PointerEvent): boolean {
    const at = this.pointerAt;
    this.pointerAt = { x: e.clientX, y: e.clientY };
    return e.movementX !== 0 || e.movementY !== 0 || (at !== null && (e.clientX !== at.x || e.clientY !== at.y));
  }

  /** The .hl class on the highlighted row or card only (rows and cards share data-i); the highlight follows. */
  private markHighlight(): void {
    // Only hover gets here: a key that picked nothing (and so built nothing) left a reveal waiting,
    // and the next build must not scroll the hovered row.
    this.revealPending = false;
    for (const x of this.container().querySelectorAll<HTMLElement>("button[data-i]")) x.classList.toggle("hl", x.dataset.i === String(this.highlight));
    const g = this.game;
    const line = g?.menu != null && onHome(g.menu) ? this.root.panel.querySelector<HTMLElement>(".home-line") : null;
    if (this.homeDesk(g)) sayHome(this.root.panel, this.homeWords(g));
    else if (g !== null && line !== null) line.textContent = this.restText(g);
    if (this.homeShown != null) this.homeShown.highlight = this.highlight;
    this.placeHighlights();
  }

  /**
   * The selected row in sight (DESIGN.md hud.legend): after a key moves the selection, the
   * highlighted row or card (on the roster, the selected player's line) scrolls inside its scroller
   * (the panel in a game, the main menu itself in menu mode) until it is fully clear of a sticky
   * legend. A screen that opens starts at the top, then does the same, and a move to the first row
   * or line scrolls to the top. The smallest scroll that does it, vertical only, at once (no smooth
   * scroll, so reduced motion needs nothing). Hover never gets here: it moves the highlight with
   * markHighlight, not render.
   */
  private revealHighlight(): void {
    const page = this.container();
    if (page.hidden) return;
    // A phone's call sheet scrolls inside itself: the strip and the drive summary over it stay where they are.
    const call = this.phone() && this.top()?.id === "game" ? page.querySelector<HTMLElement>(".phone-call") : null;
    if (call !== null) page.scrollTop = 0;
    // GD22: on the wide stage the command panel scrolls, never the page under it; so does a desk's card with no room for its advice.
    const docked = this.top()?.id === "game" ? page.querySelector<HTMLElement>(this.wide === true ? ".ov-menu" : ".ov-menu.held") : null;
    // A desktop frame (GD38, GD42): the selection is in the dock, or on a list screen in its table; the page itself never scrolls.
    const sel = page.querySelector<HTMLElement>(".stage-frame .roster .sel");
    const framed = this.desk === true ? (sel?.closest<HTMLElement>(".sf-body, .sf-dock") ?? page.querySelector<HTMLElement>(".sf-dock")) : null;
    const box = call ?? docked ?? framed ?? page;
    // The sticky legend's height, measured each build (it changes with wrapped lines and the text
    // size). It also goes to scroll-padding-bottom (styles.css), so the browser's own focus scroll
    // (Tab) clears the legend too.
    // In menu mode a table screen's sticky key legend (A1) is the legend to clear.
    const foot = box.querySelector<HTMLElement>(".panel-foot") ?? [...box.querySelectorAll<HTMLElement>(".key-legend")].find((k) => k.closest("[inert]") === null && k.closest(".draft-overlay-panel") === null) ?? null;
    // The player card's sticky line is its status (styles.css .card-frame).
    const pinned = box.querySelector<HTMLElement>(".card-frame > .sheet > .status") ?? foot;
    const clear = pinned !== null && window.getComputedStyle(pinned).position === "sticky" ? this.rectOf(pinned).height : 0;
    box.style.setProperty("--legend-clear", `${clear}px`);
    // The same at the top, for the pinned header line.
    const head = this.headClear(box);
    box.style.setProperty("--head-clear", `${head}px`);
    if (this.top()?.id === "fRoster" || this.top()?.id === "freeAgents" || this.top()?.id === "whoGoes") this.placeRosterScroll();
    const screen = this.clickScreen();
    const fresh = screen !== this.revealedScreen;
    // F10 is placed after its rosters' own scroll (revealTradeLine), on a fresh screen or a cursor key only.
    if (this.top()?.id === "trade") {
      if (fresh) {
        box.scrollTop = 0;
        (this.top() as Extract<Overlay, { id: "trade" }>).t.hold = undefined;
      }
      // A cursor key reveals now and once more on the first reply after it (the preview adds the meter
      // and the after lines above the rosters, pushing the line down); other replies leave the page alone.
      this.tradeRevealDue = fresh || this.revealPending || this.tradeReplyReveal;
      this.tradeReplyReveal = false;
      this.revealPending = false;
      this.revealedScreen = screen;
      return;
    }
    // Off F10, no reveal waits on a trade reply.
    this.tradeAwaitReply = false;
    this.tradeReplyReveal = false;
    // Desktop Home scrolls by its own rule (revealPick), which has run.
    if (this.homeDesk()) {
      this.revealPending = false;
      this.revealedScreen = screen;
      return;
    }
    if (!this.revealPending && !fresh) return;
    const asked = this.revealPending;
    this.revealPending = false;
    this.revealedScreen = screen;
    const shown = this.top();
    const roster = shown?.id === "roster" || shown?.id === "franchiseTeam" || shown?.id === "fRoster" || shown?.id === "freeAgents" || shown?.id === "whoGoes" || shown?.id === "league" || shown?.id === "weekResults" ? shown : null;
    // The panel is shared by every screen: a new one must not open at the last one's scroll. The
    // first row or line goes back to the top too, so the heading, breadcrumb or table header above
    // it shows. A table's selected line is its cursor (A1): it is what comes into view.
    if (fresh || (roster === null ? this.highlight === 0 : roster.sel === 0)) box.scrollTop = 0;
    // Final opens at its top, whatever row is highlighted: the result and the win probability chart
    // sit above its rows and run taller than the window. A key that moves the highlight still reveals it.
    // Load confirm too: its verdict comes before its rows. Halftime is the same on a desktop window.
    if (fresh && (shown?.id === "end" || shown?.id === "loadConfirm" || (shown?.id === "halftime" && this.desk === true))) return;
    // A phone menu screen in touch mode opens at its top: touch mode shows no resting highlight to
    // scroll to, and the content (Controls' touch table, say) comes first. Not on the way back from a player's card (back):
    // the man he just moved comes into view.
    if (!(asked && shown?.id === "fRoster") && this.phone() && this.inputMode === "touch" && uiMode(this.game) === "menu") return;
    const el = roster !== null ? (box.querySelector<HTMLElement>(".roster .sel") ?? box.querySelector<HTMLElement>(".bracket .sel")) : box.querySelector<HTMLElement>(`button[data-i="${this.highlight}"]`);
    if (el === null || el.offsetHeight === 0) return;
    const port = this.rectOf(box);
    const top = port.top + box.clientTop + head;
    const bottom = top - head + box.clientHeight - clear;
    const r = this.rectOf(el);
    // Like block "nearest": up to its top when above, down to its bottom when below. One difference:
    // a row taller than the visible area lines up its top (native nearest would leave it alone).
    // Rounded outward, so a fractional box still ends fully clear; float noise moves nothing.
    const d = r.top < top ? r.top - top : r.bottom > bottom ? Math.min(r.bottom - bottom, r.top - top) : 0;
    if (Math.abs(d) > 0.01) box.scrollTop += d > 0 ? Math.ceil(d) : Math.floor(d);
  }

  /** Just before a rebuild: where the travelling highlight is drawn now, mid-slide included. */
  private captureHighlight(): void {
    const hl = this.container().querySelector<HTMLElement>(".rows.travel > .row-hl:not([hidden])");
    const group = hl?.parentElement ?? null;
    if (hl === null || group === null || this.hlShown === null) return;
    const a = this.rectOf(hl);
    const b = this.rectOf(group);
    if (a.height > 0) this.hlShown = { ...this.hlShown, top: a.top - b.top, height: a.height };
  }

  /**
   * Selection travel (DESIGN.md Rows): each menu's one highlight slides to the selected row over
   * dur.base. A rebuilt menu of the same screen slides on from where the last build left it; a new
   * screen starts on its row with no slide; reduced motion jumps. The selected row's weight and
   * gold key wait for the end of the slide (.sliding). Off rows show their own dashed outline.
   */
  private placeHighlights(): void {
    const screen = this.clickScreen();
    const still = this.reducedMotion();
    for (const group of this.container().querySelectorAll<HTMLElement>(".rows")) {
      const hl = group.querySelector<HTMLElement>(":scope > .row-hl");
      if (hl === null) continue;
      // The box score's tab strip (phone) wraps across: its rows paint their own selection, no travel.
      if (group.classList.contains("tab-strip")) {
        group.classList.remove("travel");
        continue;
      }
      const row = group.querySelector<HTMLElement>(":scope > .row.hl");
      if (row === null || row.offsetHeight === 0) {
        group.classList.remove("travel");
        continue;
      }
      const label = group.getAttribute("aria-label") ?? "";
      const to = { top: row.offsetTop, height: row.offsetHeight };
      const placed = hl.dataset["top"] !== undefined;
      const last = this.hlShown;
      const from = placed ? { top: Number(hl.dataset["top"]), height: Number(hl.dataset["height"]) } : last !== null && last.screen === screen && last.label === label ? last : null;
      const moves = !still && from !== null && (Math.abs(from.top - to.top) > 0.5 || Math.abs(from.height - to.height) > 0.5);
      const put = (b: { top: number; height: number }): void => {
        hl.style.transform = `translateY(${b.top}px)`;
        hl.style.height = `${b.height}px`;
      };
      if (!placed) {
        hl.classList.add("no-anim");
        group.classList.add("travel");
        put(moves && from !== null ? from : to);
        void hl.offsetWidth;
        hl.classList.remove("no-anim");
      }
      put(to);
      hl.dataset["top"] = String(to.top);
      hl.dataset["height"] = String(to.height);
      hl.hidden = row.classList.contains("off");
      if (moves) {
        group.classList.add("sliding");
        window.clearTimeout(this.slideTimer);
        this.slideTimer = window.setTimeout(() => group.classList.remove("sliding"), DUR.base);
      }
      this.hlShown = { screen, label, ...to };
    }
  }

  /**
   * The row key under the pointer, or null off any row. Read at the point, not from the event
   * target: a touch keeps its pressed button as the target, so lifting over another row would pick
   * the first.
   */
  private rowKeyAt(e: PointerEvent): string | null {
    const at = document.elementFromPoint(e.clientX, e.clientY);
    const b = at !== null && this.container().contains(at) ? at.closest<HTMLElement>("button[data-key]") : null;
    return b?.dataset.key ?? null;
  }

  /** What a click must start and end on: the game menu screen (a new object per screen), else the top overlay. */
  private clickScreen(): unknown {
    const top = this.top();
    return top?.id === "game" ? (this.game?.menu ?? null) : top;
  }

  /**
   * A menu's rows, with its travelling highlight (placeHighlights). `menu`: the game menu these rows
   * show, so a pick or Back that just opened it plays the menu change entrance.
   */
  private rowsGroup(label: string, list: readonly { key: string; label: string; on: boolean; reason?: string; note?: string; swatches?: ScreenRow["swatches"]; swatch?: string }[], menu: MenuState | null = null, tiles = false): HTMLElement {
    // A penalty choice says what happens ("Accept holding: 1st & 10 at OPP 33"), so that screen is never in caps.
    const sentence = (menu !== null && current(menu) === "penalty") || list.some((r) => isSentence(r.label));
    const group = h("div", { class: `rows${sentence ? " sentence" : ""}`, role: "group", "aria-label": label }, h("span", { class: "row-hl", "aria-hidden": "true" }));
    for (const i of readingOrder(list)) {
      const r = list[i] as (typeof list)[number];
      const b = this.rowButton(r, i, () => (this.animating ? undefined : this.pick(r.key)), tiles);
      b.style.setProperty("--row-i", String(i));
      group.append(b);
    }
    const e = this.menuEnter;
    if (menu !== null && e !== null && e.menu === menu) {
      const elapsed = performance.now() - e.at;
      if (elapsed < DUR.base + BUG_MOTION.rowStagger * (MAX_ROWS - 1)) resume(group, e.back ? "enter-back" : "enter", elapsed);
      else this.menuEnter = null;
    }
    return group;
  }

  /** A screen's rows; Settings on a phone has its notes under the labels (Every screen, Settings). */
  private screenRows(top: Overlay, model: ScreenModel): HTMLElement | null {
    const list = drawnRows(top.id, model.rows);
    if (list.length === 0) return null;
    if (top.id === "backup" || top.id === "loadConfirm") {
      const rows = this.rowsGroup(this.backup.groupLabel(top, model.title), list);
      if (top.id === "loadConfirm") rows.querySelector(`button[data-key="Esc"]`)?.setAttribute("aria-describedby", "load-here load-file");
      return rows;
    }
    const rows = this.rowsGroup(model.title, list);
    if (this.phone() && (top.id === "settings" || top.id === "gamePace" || top.id === "guy" || top.id === "office" || top.id === "franchise" || top.id === "franchiseNew" || top.id === "franchiseSaveError" || top.id === "franchiseMenu")) rows.classList.add("notes-under");
    // The box score's tabs on a phone: a strip that wraps rather than a column of rows (Every screen, Box score).
    if (this.phone() && top.id === "box") {
      rows.classList.add("tab-strip");
      const buttons = rows.querySelectorAll<HTMLElement>(".row");
      list.forEach((r, i) => {
        if (r.note === "shown") buttons[i]?.classList.add("shown-tab");
      });
    }
    return rows;
  }

  private panelContent(): HTMLElement[] {
    if (this.fatal !== null) return [h("h1", {}, this.fatal.title), ...this.fatal.lines.map((l) => h("p", { class: "soft" }, l))];
    if (this.loading !== null) {
      const pct = Math.round((this.loading.done / Math.max(1, this.loading.total)) * 100);
      const meter = h("div", { class: "progress", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct) });
      const fill = h("div", { class: "progress-fill" });
      fill.style.width = `${pct}%`;
      meter.append(fill);
      return [h("h1", {}, "Loading league data"), meter, h("p", { class: "soft mono" }, `${this.loading.done} of ${this.loading.total} files${this.loading.file === "" ? "" : `: ${this.loading.file}`}`)];
    }
    const top = this.top();
    if (top === undefined) return [];
    if (top.id === "game") return this.gamePanel();
    const model = this.screenModel() as ScreenModel;
    // "FINAL, OT" when overtime was played (DESIGN.md Halftime and end of game).
    const ot = top.id === "end" && this.game?.state != null && this.game.state.period > (this.ui?.rules.game.regulationPeriods ?? 4);
    // The title, then the screen's content in one sheet (DESIGN.md Main menu, other screens). Over a
    // game these screens (pause, settings, halftime, end, box score, log) take the calling screen's
    // placement (.panel.screen, transparent), so the section is the sheet, with its padding. Only a
    // panel placed as an overlay is itself the surface (.panel:not(.screen) > .sheet adds none).
    const title = h("h1", {}, ot ? `${model.title}, OT` : model.title);
    const kind = this.frameKind(top);
    if (kind !== null) return [this.stageFrame(kind, top, model, title)];
    const head = this.heading(top, title);
    const rows = this.screenRows(top, model);
    const lines = (model.lines ?? []).map((l) => h("p", { class: "soft mono seeds" }, l));
    // Short, the Last play sheet (Chunk 3 rulings, R9): the content scrolls on the left, the rows sit
    // on the right in the side column's place, pinned at the bottom; one sheet (placeOverlays).
    if (this.shortSplit())
      return [
        ...(head === title ? [] : [head]),
        h("div", { class: `split-content${rows === null ? " whole" : ""}` }, ...(head === title ? [title] : []), h("section", { class: "sheet" }, ...lines, ...this.screenBody(top), ...this.afterRows(top), h("p", { class: "status", role: "status" }))),
        ...(rows === null ? [] : [h("div", { class: "split-rows" }, rows)]),
        this.footer(false),
      ];
    return [head, h("section", { class: "sheet" }, ...lines, ...this.screenBody(top), rows, ...this.afterRows(top), h("p", { class: "status", role: "status" })), this.footer(false)];
  }

  /** The desktop frame this screen takes (ui/stage.ts stageFrameKind), or null for its older one. Phones: always null. */
  private frameKind(top: Overlay): StageFrameKind | null {
    return this.desk === true ? stageFrameKind(top.id, this.wide === true) : null;
  }

  /**
   * GD35 to GD44: a desktop screen as docked parts: what it is on the left (or across the top), its
   * commands in a panel on the right, the legend strip under both. One element, the menu frame in menu
   * mode and the panel's only child in a game. The DOM keeps one order: title, content, commands,
   * status, legend.
   */
  private stageFrame(kind: StageFrameKind, top: Overlay, model: ScreenModel, heading: HTMLElement): HTMLElement {
    const title = heading.textContent ?? "";
    const g = uiMode(this.game) === "game" ? this.game : null;
    heading.classList.add("sf-title");
    const lines = (model.lines ?? []).map((l) => h("p", { class: "soft mono seeds" }, l));
    const status = h("p", { class: "status", role: "status" });
    // The content scrolls by itself, so it takes focus: the arrows and Page Up and Down then move it.
    const scrolls = { tabindex: "0", role: "region", "aria-label": `${title}, details` };
    const rows = this.screenRows(top, model);
    const dock = (...parts: (HTMLElement | null)[]): HTMLElement => h("section", { class: "sf-dock", "aria-label": title }, ...parts);
    const scroller = (...parts: HTMLElement[]): HTMLElement => h("div", { class: "sf-body", ...scrolls }, ...parts);
    const grow = (el: HTMLElement): HTMLElement => this.growText(el);
    const parts = ((): HTMLElement[] => {
      if (kind === "pick" && top.id === "franchiseTeam") return this.pickTeamFrame(top, model, heading, status, grow);
      // GD61, GD64: Back up and Load confirm have all their text in the title column, which scrolls.
      const reads = top.id === "backup" || top.id === "loadConfirm";
      const body = reads ? this.backup.body(top) : this.screenBody(top);
      if (kind === "split") {
        // GD42: the key table belongs with the commands; Back stays under it.
        const inDock = top.id === "controls" ? [grow(h("div", { class: "sf-keys", tabindex: "0", role: "region", "aria-label": `${title}, keys` }, ...body))] : [];
        const head = h("section", { class: "sf-head", ...(reads ? scrolls : {}) }, h("div", { class: "sf-block" }, heading, ...lines, ...(inDock.length > 0 ? [] : body), ...this.afterRows(top)));
        if (g !== null) this.slabInk(head, this.inks(g.matchup)[g.human]);
        return [head, dock(...inDock, rows, status), this.footer(false)];
      }
      const band = kind === "hero" ? body.find((el) => el.classList.contains("faceoff")) : undefined;
      const hero = band === undefined ? null : h("div", { class: "sf-hero" }, heading, band);
      for (const el of [hero, band]) el?.style.setProperty("--fo-h", `${heroBandHeight(this.pageNow().height, top.id)}px`);
      const rest = grow(scroller(...lines, ...body.filter((el) => el !== band), ...this.afterRows(top)));
      return [hero ?? heading, rest, dock(rows, status), this.footer(false)];
    })();
    // Close right after the title, whatever scrolls between it and the dock: CSS puts it over the dock, or in the window's corner on a hero screen.
    if (hasClose(top.id)) parts.splice(1, 0, h("div", { class: kind === "hero" ? "close-corner" : "dock-band" }, this.closeFor(title)));
    return h("div", { class: `${g === null ? "menu-frame " : ""}stage-frame ${kind}`, "data-screen": top.id }, ...parts);
  }

  /** Read from as far off as the tallest windows are, every size in a frame's content grows as the display type does. */
  private growText(el: HTMLElement): HTMLElement {
    if (this.wide === true) el.style.setProperty("--text-scale", String((this.settings.textSize / 100) * displayK(this.pageNow().height)));
    return el;
  }

  /** GD44: the highlighted team as one slab of its color, the list docked beside it. */
  private pickTeamFrame(top: Extract<Overlay, { id: "franchiseTeam" }>, model: ScreenModel, heading: HTMLElement, status: HTMLElement, grow: (el: HTMLElement) => HTMLElement): HTMLElement[] {
    const wrap = this.pickTeamBody(top)[0] as HTMLElement;
    const table = wrap.querySelector<HTMLElement>(".team-list") ?? wrap;
    const aside = wrap.querySelector<HTMLElement>(".team-side") ?? h("div", { class: "team-side" });
    const t = (top.f.teams ?? [])[top.sel];
    aside.prepend(heading);
    if (t !== undefined) {
      this.slabInk(aside, ownInk(t.id, t.nickname));
      const where = divisionGroups([t], this.fr.league)[0]?.heading ?? "";
      aside.querySelector(".team-block")?.after(h("p", { class: "team-where" }, where));
    }
    return [aside, h("section", { class: "sf-dock", "aria-label": model.title }, grow(table), status), this.keyLegend(this.drawn(top, model), model.title)];
  }

  /** Where a frame's scrolling parts are before a rebuild, whether its selected line shows, and whether Tab brought focus to its content. */
  private frameScroll(root: HTMLElement): FrameScroll | null {
    if (this.desk !== true) return null;
    const body = root.querySelector<HTMLElement>(FRAME_SCROLL);
    const dock = root.querySelector<HTMLElement>(".sf-dock");
    if (body === null && dock === null) return null;
    return { screen: this.revealedScreen, body: body?.scrollTop ?? 0, dock: dock?.scrollTop ?? 0, selShown: this.frameSelShown(root), focused: this.onFrameScroll(body) };
  }

  /** Whether the selected line of a frame's list is inside the part that scrolls it. */
  private frameSelShown(root: HTMLElement): boolean {
    const sel = root.querySelector<HTMLElement>(".stage-frame .roster .sel");
    const box = sel?.closest<HTMLElement>(".sf-body, .sf-dock") ?? null;
    if (sel === null || box === null) return false;
    const [r, b] = [this.rectOf(sel), this.rectOf(box)];
    return r.top >= b.top - 1 && r.bottom <= b.bottom + 1;
  }

  /** A screen and the frame part that scrolls inside it, back at their top. */
  private toTop(root: HTMLElement): void {
    root.scrollTop = 0;
    const body = root.querySelector<HTMLElement>(FRAME_SCROLL);
    if (body !== null) body.scrollTop = 0;
  }

  /** After a rebuild of the same screen its parts stay where they were scrolled. Before revealHighlight, which moves them only as far as a new selection, or a new window, needs. */
  private keepFrameScroll(root: HTMLElement, was: FrameScroll | null): void {
    if (was === null || was.screen !== this.clickScreen()) return;
    const body = root.querySelector<HTMLElement>(FRAME_SCROLL);
    const dock = root.querySelector<HTMLElement>(".sf-dock");
    if (body !== null) body.scrollTop = was.body;
    if (dock !== null) dock.scrollTop = was.dock;
    if (was.selShown && !this.frameSelShown(root)) this.revealPending = true;
  }

  /** The content keeps the focus Tab gave it through a rebuild of the same screen. True when it has it. */
  private keepFrameFocus(root: HTMLElement, was: FrameScroll | null): boolean {
    const body = was?.focused === true && was.screen === this.clickScreen() ? root.querySelector<HTMLElement>(FRAME_SCROLL) : null;
    body?.focus({ preventScroll: true });
    return body !== null;
  }

  /** GD47 to GD50: the field under the clipboard and the split frames on a desktop window; hidden on every other screen. */
  private drawMenuField(frame: HTMLElement): void {
    const menu = this.root.menu;
    const board = this.splashScreen() ? frame.querySelector<HTMLElement>(".clip-board") : null;
    if (this.desk !== true || (board === null && !frame.classList.contains("split"))) return this.hideMenuField();
    if (this.menuField === undefined) {
      const c = document.createElement("canvas");
      c.className = "menu-field";
      c.ariaHidden = "true";
      menu.parentElement?.insertBefore(c, menu);
      this.menuField = c;
    }
    const canvas = this.menuField;
    if (canvas == null) return;
    canvas.hidden = false;
    menu.classList.add("on-field");
    const win = this.pageNow();
    const dpr = window.devicePixelRatio || 1;
    // The field stays put when the menu scrolls (large text in a small window), so the board then casts no shadow on it.
    const box = board === null || menu.scrollHeight > menu.clientHeight + 1 ? null : this.layoutBox(board, menu);
    const key = JSON.stringify([win.width, win.height, dpr, box, document.fonts?.status ?? ""]);
    if (key === this.menuFieldKey) return;
    this.menuFieldKey = key;
    if (this.canvas2d) paintMenuField(canvas, win.width, win.height, dpr, box);
  }

  private hideMenuField(): void {
    this.root.menu.classList.remove("on-field");
    if (this.menuField != null) this.menuField.hidden = true;
  }

  /** The clipboard's laid-out box in `within`, whatever its entrance is doing to it on screen. */
  private layoutBox(el: HTMLElement, within: HTMLElement): BoardBox {
    let [left, top] = [0, 0];
    for (let e: HTMLElement | null = el; e != null && e !== within; e = e.offsetParent as HTMLElement | null) {
      left += e.offsetLeft;
      top += e.offsetTop;
    }
    return { left, top, width: el.offsetWidth, height: el.offsetHeight, radius: CLIPBOARD.chrome.regular.radius };
  }

  private gamePanel(): HTMLElement[] {
    const g = this.game;
    if (g === null || this.ui === null) return [];
    const s = this.hudState(g);
    if (this.phone()) return this.phoneGamePanel(g, s);
    // C5: one form of the Last play block in every state, so the board never changes height at the first key.
    const playText = this.lastPlayBlock(g);
    // The situation plate, then the report, then the call (DESIGN.md Prime Time, Calling screen):
    // the down and distance and "You're on..." left the call card for the plate.
    const out: HTMLElement[] = [];
    const home = g.menu !== null && g.request !== null && !this.animating && onHome(g.menu) ? g.menu : null;
    if (home !== null) out.push(...this.homePanel(g, home));
    else if (g.menu !== null && g.request !== null && !this.animating) {
      const m = g.menu;
      const crumbs = breadcrumb(m, this.menuData());
      const req = g.request;
      // The card opens with the breadcrumb in type.label: the step name, then the earlier pick that
      // changes what the rows mean (U3), on one line.
      out.push(h("h2", { class: "section-label crumbs" }, crumbs === "" ? menuTitle(m) : `${menuTitle(m)}, ${crumbs}`));
      if (req.kind === "continue") out.push(h("p", { class: "lineup" }, continueText(req.about, this.textCtx(g))));
      // M2 G: what is in doubt, then what a challenge risks, from the rule set (design "Challenge prompt").
      if (req.kind === "challenge") out.push(h("p", { class: "lineup" }, `Close call: ${req.closeCall.question} ${req.challengesLeft} challenge${req.challengesLeft === 1 ? "" : "s"} left; ${req.failedCostsTimeout ? `a failed challenge costs a timeout (${req.timeoutsLeft} left)` : "a failed challenge costs nothing"}.`));
      const list = menuRows(m, this.menuData(), this.menuExtra(g)).map((r: Row) => (r.on ? r : { ...r, reason: r.reasonText ?? reasonText(r.reason) }));
      out.push(this.onCardScreen() && !this.compact() ? this.cardGrid(m, list) : this.rowsGroup(menuTitle(m), this.compact() ? this.withPersonnel(m, list) : list, m));
      const here = this.home?.asks(g, req) === true ? this.advisedScreen(m) : null;
      if (here !== null) out.push(this.adviceUnderRows(g, here));
      if (current(m) === "offense.clock" && req.kind === "offenseCall") out.push(h("p", { class: "soft" }, `Clock ${req.clockRunning ? "running" : "stopped"}. Tempo: ${tempoText(req.tempo)} (resets each drive).`));
    }
    if (home === null) out.push(h("p", { class: "status", role: "status" }));
    // The left column: the Last play card, then the board when it fits (U1, placed by fitBoard).
    // The last play sits on the stage as words, with no surface; the call sheet is the one sheet on the screen (DESIGN.md Calling screen).
    const sum = this.summaryOf(g);
    const drive = sum === null ? null : this.driveSummaryBlock(sum);
    const left = h("div", { class: "call-left" }, drive, h("section", { class: "ov-report", "aria-label": "Last play" }, playText));
    const call = h("section", { class: "ov-menu sheet", "aria-label": "Your call" }, ...out);
    if (home !== null) call.classList.add("home");
    // GD39: before there is a game state the wide stage is the matchup itself, the coin toss in a block on it.
    if (this.wide === true && s === null)
      return [h("div", { class: "toss" }, faceoffBand(this.faceoffTeams(g.matchup), { you: g.human }), h("div", { class: "toss-block" }, this.situationPlate(g, s), call)), this.footer(true)];
    return [this.situationPlate(g, s), left, call, this.footer(true)];
  }

  /** Under the rows of the try and Continue: why the noted row, or the clock's line. */
  private adviceUnderRows(g: GameView, here: "try" | "clock"): HTMLElement {
    if (here === "clock") return adviceUnder(here, this.home?.clock(g, g.request) ?? null, null);
    const { best, picks } = this.home?.tries(g, g.request) ?? { best: null, picks: [] };
    const el = adviceUnder(here, best === null ? null : { line: best.reason, call: best.title }, picks.length === 0 ? null : this.askButton());
    // Read at a distance on a tall window, as Home's reason is.
    if (this.wide === true && this.pageNow().height >= STAGE.trackerFrom) el.classList.add("tall");
    return el;
  }

  /** The drive summary (docs/specs/m2-auto-defense.md): the label and the text in the Last play block's own type, above it. */
  private driveSummaryBlock(s: StretchSummary): HTMLElement {
    return h("section", { class: "drive-summary", "aria-label": s.label }, h("p", { class: "section-label" }, summaryLabel(s)), h("p", { class: "result-short" }, s.text));
  }

  /**
   * The calling screen's Last play block (C5, Joseph 2026-12-13: "we only need a small result. not
   * player names or anything yet"): the label with "D Details" on its line, then the short result in
   * type.resultShort. One form in every state. Before the first play, "No plays yet." in type.note; a
   * play no row covers (resultTag null, unreachable by design) points to D rather than guessing.
   */
  private lastPlayBlock(g: GameView): HTMLElement {
    const ev = g.lastPlay;
    const head = h("div", { class: "result-head" }, h("p", { class: "section-label" }, "Last play"), h("p", { class: "key-hints" }, keyHint("D", "Details")));
    if (ev === null || g.cardResult === "") return h("div", { class: "report" }, head, h("p", { class: "result-none" }, "No plays yet."));
    const short = this.shortOf(g, ev);
    return h("div", { class: "report" }, head, short === null ? h("p", { class: "result-none" }, "Press D for this play's result.") : h("p", { class: "result-short" }, short), ...this.hurtBlock(g));
  }

  /**
   * The full Last play card, unchanged, now only in D's sheet and the phone Last play sheet (C5
   * Decision 4: the deeper views keep names): the result line with names and the D Details hint, the
   * event lines, then "Before that:" with the auto-advanced plays (Q1). No calls line and no why
   * headline: Joseph removed both again on 2026-11-28 (docs/DECISIONS.md). The why stays in Details
   * and the game log. In desktop D's own sheet the D Details hint would point at itself, so it drops
   * (`hint` false); the phone sheet's card keeps it, unchanged.
   */
  private fullLastPlayCard(g: GameView, hint = true): HTMLElement {
    const ev = g.lastPlay;
    const label = h("p", { class: "section-label" }, "Last play");
    if (ev === null || g.cardResult === "") return h("div", { class: "report" }, label, h("p", { class: "result soft" }, "No plays yet."));
    const ctx = this.textCtx(g);
    // text.teamChip: each player and nickname the text builders marked sits on its team's chip.
    const inks = this.inks(g.matchup);
    const hints = hint ? [h("p", { class: "key-hints" }, keyHint("D", "Details"))] : [];
    const before = g.before.length === 0 ? [] : [h("p", { class: "before-label" }, "Before that:"), ...g.before.map((b) => h("p", { class: "event before" }, ...teamChips(playResultRefs(b, ctx), inks))), h("p", { class: "key-hints" }, keyHint("L", "Game log"))];
    return h(
      "div",
      { class: "report" },
      label,
      h("p", { class: "result" }, ...teamChips(g.cardResult, inks)),
      ...hints,
      ...g.eventLines.map((l) => h("p", { class: "event" }, ...teamChips(l, inks))),
      ...before,
    );
  }

  /** U1 state 2: after the first input on a first screen, or on any screen past it (a call's screens only). */
  private callingState2(g: GameView): boolean {
    const req = g.request;
    if (g.menu === null || req === null || (req.kind !== "offenseCall" && req.kind !== "try" && req.kind !== "defenseCall")) return false;
    return !isFirstScreen(g.menu) || this.previewArmed || this.whyOpen() !== null;
  }

  /**
   * U1: shows the board under the Last play card when all four conditions hold, measured on the
   * built panel (the cards row from the plate to the legend, the card's own height). It never adds
   * height: the board takes only what the cards row leaves. Otherwise the left column is the card alone.
   */
  private fitBoard(): void {
    const panel = this.root.panel;
    const left = panel.querySelector<HTMLElement>(".call-left");
    const g = this.game;
    panel.style.gridTemplateColumns = "";
    this.boardShown = null;
    this.boardView = null;
    const win = this.pageNow();
    const ts = this.settings.textSize / 100;
    if (this.wide === true) return this.fitStageBoard(panel, left, g);
    const possible = boardLayout(win, ts, 0, { top: 0, legendTop: Number.MAX_SAFE_INTEGER });
    if (left === null || g === null || g.state === null || this.animating || this.autoAdvancing || panel.hidden || !panel.classList.contains("wide") || !this.canvas2d || possible === null || this.templates === null) {
      this.board.remove();
      this.hideScrub();
      return;
    }
    panel.style.gridTemplateColumns = `${possible.boardW}px minmax(0, 1fr)`;
    const plate = panel.querySelector<HTMLElement>(".situation-plate");
    const report = left.querySelector<HTMLElement>(".ov-report");
    const foot = panel.querySelector<HTMLElement>(".panel-foot");
    if (plate === null || report === null || foot === null) {
      panel.style.gridTemplateColumns = "";
      this.board.remove();
      this.hideScrub();
      return;
    }
    const pr = this.rectOf(panel);
    // The left column's words over the board: the Last play block, and the drive summary above it when it shows.
    const summary = left.querySelector<HTMLElement>(".drive-summary");
    const words = this.rectOf(report).height + (summary === null ? 0 : this.rectOf(summary).height + BOARD.rowGap);
    let row = { top: this.rectOf(plate).bottom + BOARD.rowGap, legendTop: pr.bottom - this.rectOf(foot).height };
    this.cardsRow = row;
    let lay = boardLayout(win, ts, words, row);
    if (lay === null) {
      panel.style.gridTemplateColumns = "";
      this.board.remove();
      this.hideScrub();
      return;
    }
    // The scrub bar (PS2, PS3): 8 px under the board in a 32 px row, both taken from the board's
    // height, and only when the board keeps at least 180 px. The legend's two keys came with the
    // footer; without the bar they go and the legend is measured again.
    const rec = this.scrubRecord(g);
    const cut = SCRUB.gap + SCRUB.rowH;
    const bar = rec !== null && lay.boardH - cut >= SCRUB.minBoardH ? this.scrubDom() : null;
    if (bar === null) {
      this.hideScrub();
      if (rec !== null) {
        row = { top: row.top, legendTop: this.rectOf(panel).bottom - this.rectOf(foot).height };
        this.cardsRow = row;
        lay = boardLayout(win, ts, words, row) ?? lay;
      }
    } else lay = { ...lay, boardH: lay.boardH - cut };
    const dpr = (window.devicePixelRatio || 1) * this.pageK();
    if (this.board.width !== Math.round(lay.boardW * dpr) || this.board.height !== Math.round(lay.boardH * dpr)) {
      this.board.width = Math.round(lay.boardW * dpr);
      this.board.height = Math.round(lay.boardH * dpr);
    }
    this.board.style.width = `${lay.boardW}px`;
    this.board.style.height = `${lay.boardH}px`;
    if (this.board.parentElement !== left) left.append(this.board);
    if (bar !== null && rec !== null) {
      bar.setRecord(rec);
      bar.el.style.width = `${lay.boardW}px`;
      if (bar.el.parentElement !== left) left.append(bar.el);
      this.scrubOn = true;
      this.recapture(bar);
    }
    lay = { ...lay };
    this.boardShown = lay;
    this.drawBoard();
    this.syncScrub();
  }

  /**
   * GD16 to GD18, GD23: the wide stage's board, docked to the window's left edge. Its strips are
   * measured (a wrapped result, a drive summary and the scrub strip take their height from it).
   */
  private fitStageBoard(panel: HTMLElement, left: HTMLElement | null, g: GameView | null): void {
    const foot = panel.querySelector<HTMLElement>(".panel-foot");
    const report = left?.querySelector<HTMLElement>(".ov-report") ?? null;
    if (left === null || g === null || report === null || foot === null || panel.hidden || !panel.classList.contains("wide") || this.animating || this.autoAdvancing) {
      this.board.remove();
      this.hideScrub();
      return;
    }
    const rec = this.canvas2d && this.templates !== null && g.state !== null ? this.scrubRecord(g) : null;
    const st = callingStage(this.layoutNow, rec !== null);
    panel.style.gridTemplateColumns = `${st.boardW}px minmax(0, 1fr)`;
    if (!this.canvas2d || this.templates === null) {
      this.board.remove();
      this.hideScrub();
      return;
    }
    const bar = rec === null ? null : this.scrubDom();
    if (bar === null) this.hideScrub();
    else if (rec !== null) {
      bar.setRecord(rec);
      bar.el.style.width = "";
      if (bar.el.parentElement !== left) left.append(bar.el);
      this.scrubOn = true;
      this.recapture(bar);
    }
    // What the strips take over their one-line heights comes off the board.
    const summary = left.querySelector<HTMLElement>(".drive-summary");
    const over = Math.max(0, this.rectOf(report).height - STAGE.report) + (summary === null ? 0 : this.rectOf(summary).height) + Math.max(0, this.rectOf(foot).height - STAGE.legend);
    const boardH = Math.max(0, Math.floor(st.boardH - over));
    const dpr = (window.devicePixelRatio || 1) * this.pageK();
    if (this.board.width !== Math.round(st.boardW * dpr) || this.board.height !== Math.round(boardH * dpr)) {
      this.board.width = Math.round(st.boardW * dpr);
      this.board.height = Math.round(boardH * dpr);
    }
    this.board.style.width = `${st.boardW}px`;
    this.board.style.height = `${boardH}px`;
    if (this.board.parentElement !== left) left.append(this.board);
    const pr = this.rectOf(panel);
    this.cardsRow = { top: pr.top, legendTop: pr.bottom - this.rectOf(foot).height };
    this.boardShown = { boardW: st.boardW, sB: st.sB, boardH, callW: st.panelW, content: this.layoutNow.field.width, top: pr.top };
    this.drawBoard();
    this.syncScrub();
  }

  /**
   * Calling spec K5: no call screen scrolls. When the call card runs past the legend's top, its card
   * art shrinks so it fits (`--card-art-max`); when even the smallest art doesn't, this screen shows
   * the text rows instead and the panel is built again (returns true: that render has done the rest).
   */
  private fitCallCard(): boolean {
    // Stacked: the docked sheet has its own fit (fitPhone); text over 125% scrolls the sheet.
    if (this.phone()) return false;
    const panel = this.root.panel;
    const menu = panel.querySelector<HTMLElement>(".ov-menu");
    const foot = panel.querySelector<HTMLElement>(".panel-foot");
    const g = this.game;
    if (menu === null || foot === null || g === null || g.menu === null || panel.hidden || this.top()?.id !== "game") return false;
    if (menu.classList.contains("home")) return this.fitHome(menu, foot, g.menu);
    const status = this.reserveStatus(menu);
    if (this.wide === true) return this.fitCommandPanel(menu, g.menu);
    const limit = (): number => this.rectOf(panel).bottom - this.rectOf(foot).height - BOARD.rowGap;
    const over = (): number => this.rectOf(menu).bottom - limit();
    const cards = [...menu.querySelectorAll<HTMLElement>(".play-card")];
    // Text rows that still run past: the tight spacing (smaller padding, gaps and row height).
    if (cards.length === 0) {
      if (over() > 0.5) {
        menu.classList.add("tight");
        // No room to keep: where a reason would push the rows up, the line goes over the card's foot and takes none: only a message shows there (quietReason). The storage warning stands, so it keeps its place.
        if (status !== null && status.longest !== "" && this.storageWarning == null) {
          const { el, longest } = status;
          const now = el.textContent;
          const top = (words: string): number => {
            el.textContent = words;
            return this.rectOf(menu).top;
          };
          const pushes = Math.abs(top("") - top(longest)) > 0.5;
          el.textContent = now;
          if (pushes) {
            el.classList.add("no-room");
            el.style.minHeight = "";
            this.writeStatus(el);
          }
        }
      }
      // The place for the advice under the rows never makes the page taller, which would squeeze the header: past the window's foot the card scrolls to it.
      const under = menu.querySelector<HTMLElement>(".advice-under");
      if (under !== null && over() > 0.5) {
        menu.classList.add("held");
        const hold = (): void => {
          menu.style.maxHeight = "0";
          const top = this.rectOf(menu).top;
          menu.style.maxHeight = `${Math.floor(limit() - top - panel.scrollTop)}px`;
        };
        hold();
        // The card has its own width back, so its rows fit their words again.
        this.fitCommands(panel);
        hold();
      }
      return false;
    }
    // Rows by layout position (offsetTop), one per distinct card top.
    const rows = new Set(cards.map((c) => c.offsetTop)).size;
    const art = this.artHeight(menu);
    const fit = callCardFit(over(), rows, art);
    if (fit === null) return false;
    if (fit !== "rows") {
      menu.style.setProperty("--card-art-max", `${fit}px`);
      if (callCardFit(over(), rows, this.artHeight(menu)) === null) return false;
    }
    if (this.textRowsFor === g.menu) return false;
    this.textRowsFor = g.menu;
    this.render();
    return true;
  }

  /** The status line under a call screen's rows is as tall from the start as the longest reason an off row there can write, so no row moves under a still pointer when one is. */
  private reserveStatus(menu: HTMLElement): { readonly el: HTMLElement; readonly longest: string } | null {
    const el = menu.querySelector<HTMLElement>(".status");
    if (el === null) return null;
    const now = el.textContent;
    let [most, longest] = [0, ""];
    for (const i of this.currentRows().keys()) {
      const reason = this.offReason(i);
      if (reason === "") continue;
      el.textContent = [reason, this.storageWarning ?? ""].filter((t) => t !== "").join(" ");
      const { height } = this.rectOf(el);
      if (height > most) [most, longest] = [height, el.textContent];
    }
    el.textContent = now;
    if (most > 0) el.style.minHeight = `${Math.ceil(most)}px`;
    return { el, longest };
  }

  /** GD15, GD22: the wide command panel's fit. Cards whose art falls under its least height, or that run past the panel, give way to the text rows; rows that still run past scroll inside the panel. */
  private fitCommandPanel(menu: HTMLElement, m: MenuState): boolean {
    const over = menu.scrollHeight > menu.clientHeight + 1;
    if (menu.querySelector(".play-card") === null || this.textRowsFor === m) {
      menu.classList.toggle("over", over);
      return false;
    }
    if (!over && this.artHeight(menu) >= STAGE.cardArtMin) return false;
    this.textRowsFor = m;
    this.render();
    return true;
  }

  /** Draws the frame the field shows now on the board, at the board's scale and camera (U1). */
  private drawBoard(): void {
    const lay = this.boardShown;
    const g = this.game;
    const t = this.templates;
    if (lay === null || g === null || t === null || !this.board.isConnected) return;
    // The wide board always stands: before the toss, with nothing on the field yet, it is the empty field at the 50.
    const f = this.animator.shown() ?? (this.wide === true ? { tl: emptyTimeline(50), scene: { ...this.sceneFor(g.human, 50, null), lines: false }, t: 0 } : null);
    const c = f === null ? null : this.board.getContext("2d");
    if (f === null || c === null) return;
    const dpr = (window.devicePixelRatio || 1) * this.pageK();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, lay.boardW, lay.boardH);
    // The last play's frame (at rest on the whistle or scrubbed) follows the ball as the live play did,
    // at the board's own visible length (scrub spec decision 4, PS7); previews and lineups keep boardCamera.
    const rec = this.animator.replayRecord?.() ?? null;
    const own = g.framePossession === null || g.framePossession === g.human ? "O" : "X";
    const onRecord = rec !== null && f.tl === rec.tl;
    const pan = { ms: DUR.snap, reduced: this.reducedMotion() };
    const view = this.wide === true ? this.stageView(lay, f, own, t, onRecord, pan) : boardViewOf(lay, f, own, t, onRecord ? followCamera(f.tl, f.t, lay.boardH / lay.sB, t.field.losFromTop, t.field.panEdgeYards, pan) : undefined);
    this.boardView = view;
    drawField(c, view, f.scene, this.settings.textSize / 100);
    // The carrier trail only while a replay runs, as it did live; never on a still (PS8).
    const live = this.animator.replaySpeed?.() ?? null;
    // Paths only with the toggle on, the bar showing and the board on the record (at rest, scrubbed,
    // paused or replaying); never on a preview, a lineup or rest-away (docs/specs/m2-hide-paths-replay-toggle.md, AC 9).
    const paths = this.replayPaths && this.scrubOn === true && rec !== null && f.tl === rec.tl;
    // Your call's art at full strength on the board (DESIGN.md Field, Preview strength).
    const drawn = drawFrame(c, view, f.tl, f.t, { ...withScene(this.frameOpts(), f.scene), routeAlpha: BOARD_ROUTE_ALPHA, pixelRatio: dpr, paths, ...(live === null ? {} : { live: { speed: live } }) }) as FrameDrawn | undefined;
    this.boardPlate = drawn?.plate ?? null;
  }

  /**
   * GD16, GD18: the wide board's view: 55.3 yards across and the play screen's own camera, so neither
   * the snap nor the whistle moves the grass. The board shows less of the field's length than the play
   * screen does, so the camera moves up or down only when your lineup, or the ball, would leave it.
   */
  private stageView(lay: BoardLayout, f: { readonly tl: Timeline; readonly t: number }, own: "O" | "X", t: Templates, onRecord: boolean, pan: { readonly ms: number; readonly reduced: boolean }): View {
    const yards = this.layoutNow.field.height / lay.sB;
    const base = onRecord ? followCamera(f.tl, f.t, yards, t.field.losFromTop, t.field.panEdgeYards, pan) : stageCameraBase(this.layoutNow, lay.sB, f.tl.los, t.field.losFromTop);
    const keep = onRecord ? [atKeys(f.tl.ball, f.t).y] : ownLinedUpYs(f.tl, f.t, own);
    return boardViewOf(lay, f, own, t, stageCamera(base, lay.boardH / lay.sB, keep, onRecord ? STAGE_CAMERA_PAD.ball : STAGE_CAMERA_PAD.lineup), COLUMN_YARDS);
  }

  // ------------------------------------------------------------ the scrub bar (docs/specs/m2-play-scrubber.md)
  // Look only: it shows the record at a t you pick and never touches the sim, the worker, the save,
  // the clock, the bug or onMoment, and never sets animating (PS9).

  /** The record the bar scrubs when every PS2 condition but the board's height holds (the calling screen's first screen); else null. */
  private scrubRecord(g: GameView | null): Timeline | null {
    // Desktop only: on phones (stacked, short) replay is its own mode (phone layout spec, Replay mode, chunk 4).
    if (this.layoutModeNow === "stacked" || this.layoutModeNow === "short") return null;
    if (g === null ||g.menu === null || g.request === null || this.animating || this.autoAdvancing || this.top()?.id !== "game" || this.callingState2(g)) return null;
    const rec = this.animator?.replayRecord?.() ?? null;
    return rec !== null && rec.tl.total > rec.tl.setAt ? rec.tl : null;
  }

  /** The legend's "R Replay", ", . Step" and "P Paths" while the bar can show (PS18); fitBoard drops them when it doesn't. */
  private scrubKeys(): HTMLElement[] {
    if (this.scrubRecord(this.game) === null) return [];
    return [keyHint("R", "Replay"), keyHint(", .", "Step"), keyHint("P", "Paths")].map((c) => {
      c.classList.add("scrub-key");
      return c;
    });
  }

  /** The bar's elements, built once with their pointer input (PS10). */
  private scrubDom(): ScrubBar {
    if (this.scrubBar != null) return this.scrubBar;
    const bar = new ScrubBar();
    const tr = bar.track;
    const release = (e: PointerEvent, at: boolean): void => {
      const d = this.scrubDrag;
      if (d === null || d.id !== e.pointerId) return;
      const t = at ? bar.tAt(e.clientX) : null;
      if (t !== null) this.scrubAt(t);
      this.endDrag();
      this.focusSelectedRow();
    };
    tr.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || this.scrubOn !== true) return;
      // No focus or text selection from the press: focus stays on the selected row (PS10).
      e.preventDefault();
      this.closeHoverCard();
      this.endDrag();
      const t = bar.tAt(e.clientX);
      if (t === null) return;
      tr.setPointerCapture(e.pointerId);
      // A rebuild takes the track out of the page for a moment and the browser drops the capture: a
      // release anywhere still ends the drag (fitBoard takes the capture back while the button is
      // down). Bubble phase, so the track's own pointerup, with its final t, runs first.
      const up = (ev: PointerEvent): void => release(ev, false);
      window.addEventListener?.("pointerup", up);
      window.addEventListener?.("pointercancel", up);
      const off = (): void => {
        window.removeEventListener?.("pointerup", up);
        window.removeEventListener?.("pointercancel", up);
      };
      this.scrubDrag = { id: e.pointerId, next: null, raf: 0, off };
      bar.el.classList.add("dragging");
      // A press during a replay pauses it; from rest-away it cuts to the record at the pressed t (PS6).
      this.tapGuard?.spend();
      this.scrubAt(t);
    });
    tr.addEventListener("pointermove", (e) => {
      const d = this.scrubDrag;
      if (d === null || d.id !== e.pointerId) return;
      // The button came up where the track never heard it: plain hover never scrubs.
      if (e.buttons === 0) {
        this.endDrag();
        return;
      }
      d.next = bar.tAt(e.clientX);
      if (d.raf !== 0) return;
      d.raf = requestAnimationFrame(() => {
        d.raf = 0;
        const t = d.next;
        d.next = null;
        if (this.scrubDrag === d && t !== null) this.scrubAt(t);
      });
    });
    tr.addEventListener("pointerup", (e) => release(e, true));
    tr.addEventListener("pointercancel", (e) => release(e, false));
    tr.addEventListener("lostpointercapture", (e) => {
      if (this.scrubDrag?.id === e.pointerId) this.endDrag();
    });
    bar.button.addEventListener("pointerdown", (e) => {
      if (e.button === 0) this.closeHoverCard();
    });
    bar.button.addEventListener("click", (e) => {
      // A keyboard click (detail 0) was the key's already (scrubKey).
      if (e.detail === 0 || this.scrubOn !== true) return;
      this.scrubToggle();
      this.focusSelectedRow();
    });
    bar.paths.addEventListener("pointerdown", (e) => {
      if (e.button === 0) this.closeHoverCard();
    });
    bar.paths.addEventListener("click", (e) => {
      // A keyboard click (detail 0) was the key's already (scrubKey). After a pointer press focus goes back to the row (PS10).
      if (e.detail === 0 || this.scrubOn !== true) return;
      this.togglePaths(false);
      this.focusSelectedRow();
    });
    bar.setPaths(this.replayPaths);
    this.scrubBar = bar;
    return bar;
  }

  /** Takes the bar off the screen. Under an overlay the replay stops and the position stays; anything else ends scrubbing (back to the resting frame). */
  private hideScrub(): void {
    this.scrubBar?.el.remove();
    for (const k of this.root.panel.querySelectorAll<HTMLElement>(".scrub-key")) k.remove();
    this.scrubOn = false;
    this.endDrag();
    // Phone replay mode owns the scrub (this bar is desktop's): only its own Done ends it.
    if (this.replay != null) return;
    if ((this.animator?.scrubState?.() ?? null) === null) return;
    if (this.top()?.id !== "game") this.animator.pauseReplay();
    else this.animator.endScrub();
  }

  /** The bar shows what the animator holds: the record at rest, another frame (rest-away), or the record at the playhead. */
  private syncScrub(): void {
    const bar = this.scrubBar;
    if (bar == null || this.scrubOn !== true) return;
    const rec = this.animator.replayRecord();
    if (rec === null) return;
    const st = this.animator.scrubState();
    const mode = st !== null ? "scrubbed" : this.animator.shown()?.tl === rec.tl ? "rest" : "away";
    bar.update({ mode, t: st?.t ?? rec.tl.total, replaying: st?.replaying ?? false, reduced: this.reducedMotion() });
  }

  /** The playhead's t: scrubbed, or the end at rest; null when rest-away (the board shows another frame). */
  private scrubT(): number | null {
    const rec = this.animator.replayRecord();
    if (rec === null) return null;
    const st = this.animator.scrubState();
    if (st !== null) return st.t;
    return this.animator.shown()?.tl === rec.tl ? rec.tl.total : null;
  }

  /** The record's frame at t, still. */
  private scrubAt(t: number): void {
    this.animator.scrubTo(t);
    this.syncScrub();
  }

  /** A key's move from the playhead; the first key from rest-away goes to the end (PS6). */
  private scrubMove(to: (tl: Timeline, t: number) => number): void {
    const rec = this.animator.replayRecord();
    if (rec === null) return;
    const now = this.scrubT();
    this.scrubAt(now === null ? rec.tl.total : to(rec.tl, now));
  }

  /** R, Space or Enter on the bar, or the button: replay from the playhead (the set from the end or rest-away), or pause (PS13, PS17). */
  private scrubToggle(): void {
    const rec = this.animator.replayRecord();
    if (rec === null) return;
    if (this.reducedMotion()) {
      this.status = REPLAY_OFF;
      this.renderStatus();
      return;
    }
    if (this.animator.scrubState()?.replaying === true) {
      this.animator.pauseReplay();
      this.syncScrub();
      return;
    }
    const now = this.scrubT();
    this.animator.replay(now === null ? rec.tl.setAt : replayFrom(rec.tl, now), replaySpeed(this.settings.speed), () => this.syncScrub());
  }

  /**
   * The Paths toggle (docs/specs/m2-hide-paths-replay-toggle.md): the desktop bar's button or P, phone
   * replay mode's button or P. From rest-away the first press cuts the board to the record at its end
   * (PS6). The choice is kept in this browser; P on desktop says it in the status line (`spoken`).
   */
  private togglePaths(spoken: boolean): void {
    if (this.replay == null) {
      const rec = this.animator.replayRecord();
      if (this.scrubOn !== true || rec === null) return;
      if (this.scrubT() === null) this.scrubAt(rec.tl.total);
    }
    this.replayPaths = !this.replayPaths;
    saveReplayPaths(this.replayPaths);
    this.scrubBar?.setPaths(this.replayPaths);
    this.replayChrome?.bar.setPaths(this.replayPaths);
    this.animator.redraw();
    if (spoken && this.replay == null) {
      this.status = `Replay paths: ${this.replayPaths ? "on" : "off"}`;
      this.renderStatus();
    }
  }

  /** The scrub bar's keys (PS11, PS12), true when the key was the bar's. A player card or an overlay leaves them to the rest of onKey. */
  private scrubKey(e: KeyboardEvent): boolean {
    const bar = this.scrubBar;
    if (bar == null || this.scrubOn !== true || this.markCard !== null || this.top()?.id !== "game") return false;
    const k = e.key;
    let done = true;
    const focused = bar.el.contains(document.activeElement);
    const step = (ms: number): void => this.scrubMove((tl, t) => stepT(tl, t, ms));
    // Esc during a drag ends the drag only.
    if (k === "Escape" && this.scrubDrag != null) this.endDrag();
    else if (k === "," || k === ".") step(k === "," ? -SCRUB.stepMs : SCRUB.stepMs);
    else if (k === "<" || k === ">") this.scrubMove((tl, t) => jumpT(tl, bar.markers, t, k === ">" ? 1 : -1));
    else if (k === "r" || k === "R") {
      if (!e.repeat) this.scrubToggle();
    } else if (k === "p" || k === "P") {
      if (!e.repeat) this.togglePaths(true);
    } else if (!focused) done = false;
    // Space and Enter on the focused Paths toggle press it.
    else if ((k === " " || k === "Enter") && document.activeElement === bar.paths) this.togglePaths(false);
    // Focused (the ARIA slider): the arrows, pages, Home, End, Space and Enter drive the bar, never the menu.
    else if (k === "ArrowLeft" || k === "ArrowDown") step(-SCRUB.stepMs);
    else if (k === "ArrowRight" || k === "ArrowUp") step(SCRUB.stepMs);
    else if (k === "PageDown" || k === "PageUp") step(k === "PageDown" ? -SCRUB.pageMs : SCRUB.pageMs);
    else if (k === "Home" || k === "End") this.scrubMove((tl) => (k === "Home" ? tl.setAt : tl.total));
    else if (k === " " || k === "Enter") this.scrubToggle();
    else if (k === "Escape" || k === "Backspace") {
      // Ends scrubbing: the resting frame and playhead, focus back on the menu; no pause menu, no Back.
      this.animator.endScrub();
      this.syncScrub();
      this.focusSelectedRow();
    } else done = false;
    if (done) e.preventDefault();
    return done;
  }

  /** A drag through a rebuild: the track left the page and lost its capture; take it back while the button is still down. */
  private recapture(bar: ScrubBar): void {
    const d = this.scrubDrag;
    if (d == null || typeof bar.track.setPointerCapture !== "function" || bar.track.hasPointerCapture(d.id)) return;
    try {
      bar.track.setPointerCapture(d.id);
    } catch {
      // The pointer is no longer down.
      this.endDrag();
    }
  }

  private endDrag(): void {
    const d = this.scrubDrag;
    if (d == null) return;
    this.scrubDrag = null;
    d.off();
    cancelAnimationFrame(d.raf);
    this.scrubBar?.el.classList.remove("dragging");
    const tr = this.scrubBar?.track;
    if (tr?.hasPointerCapture?.(d.id) === true) tr.releasePointerCapture(d.id);
  }

  /** The element in the scrub bar that has focus, or null. */
  private scrubFocus(): HTMLElement | null {
    const a = document.activeElement;
    const bar = this.scrubBar;
    return bar != null && a instanceof HTMLElement && bar.el.contains(a) ? a : null;
  }

  private focusSelectedRow(): void {
    this.root.panel.querySelector<HTMLElement>(`button[data-i="${this.highlight}"]`)?.focus({ preventScroll: true });
  }

  /** Pressing on the bar closes a player card that hovering the board opened (PS16). */
  private closeHoverCard(): void {
    if (this.markCard !== null && this.markCardHovered) this.closeMarkCard();
  }

  /**
   * The scale the calling previews are lined up at: the board's when it shows (U1: the board draws
   * them, and the line's spacing and the huddle are in pixels), else the field's.
   */
  private previewScale(): { readonly s: number; readonly markPx: number } {
    const b = this.boardShown;
    const f = this.templates?.field;
    if (b === null || f === undefined) return { s: this.layoutNow.s, markPx: this.layoutNow.markPx };
    return { s: b.sB, markPx: Math.max(f.markMinPx, f.markYards * b.sB) };
  }

  /** Both units lined up for a public call (U8, U1), still, on the field and the board. */
  private showPublic(g: GameView, seq: number, call: PublicCall): void {
    const t = this.templates;
    const ui = this.ui;
    const s = this.hudState(g) ?? g.state;
    if (t === null || s === null) return;
    const scale = this.previewScale();
    const key = JSON.stringify([seq, "public", call, scale.s]);
    if (key === this.previewKey) return;
    this.previewKey = key;
    const counts = ui === null ? undefined : { offense: ui.personnel.offense["underCenter"] ?? {}, defense: ui.personnel.packages["base"] ?? {} };
    // An extra point lines up at the try's kick spot, as its timeline does (R2); the state's spot is the two-point spot.
    const los = call === "extraPoint" ? (g.state?.trySpots?.kick ?? s.spot) : s.spot;
    const frame = publicLineupFrame({ los, humanKicks: s.possession === g.human, templates: t, pxPerYard: scale.s, call, ...(counts === undefined ? {} : { counts }) });
    this.previewFrame = frame;
    this.animator.still(frame, this.sceneFor(s.possession, los, null), 0);
  }

  /** Hovering a mark on the board opens his player card, as on the field; huddle marks are skipped. */
  private onBoardHover(e: MouseEvent): void {
    // A tap's compatibility mousemove is not a hover (Decision 6).
    if (!hoverAllowed(this.inputMode, this.lastPointer)) return;
    const v = this.boardView;
    const f = this.animator.shown();
    if (v === null || f === null) return;
    const rect = this.rectOf(this.board);
    const p = this.pointOf(e);
    const x = p.x - rect.left;
    const y = p.y - rect.top;
    const id = markPositions(v, f.tl, f.t).find((m) => Math.hypot(m.x - x, m.y - y) <= v.markPx / 2 + 4)?.id ?? plateAt(this.boardPlate, x, y);
    if (id === null) {
      // Only a card hovering opened closes when the mouse leaves the marks; one opened with M stays (N4).
      if (this.markCard !== null && this.markCardHovered) this.closeMarkCard();
      return;
    }
    if (id !== this.markCard) {
      this.openMarkCard(id);
      this.markCardHovered = true;
    }
  }

  /** The marks inside the board's edges (M cycles these when the board shows). */
  private boardMarks(): string[] | null {
    const v = this.boardView;
    const f = this.animator.shown();
    if (this.boardShown === null || v === null || f === null) return null;
    return markPositions(v, f.tl, f.t)
      .filter((m) => m.x >= 0 && m.x <= v.width && m.y >= 0 && m.y <= v.height)
      .map((m) => m.id);
  }

  /** Q3: on the calling screen the player card opens over the call column, under the plate, down to the legend; the covered rows are inert. */
  private placeCallingCard(): void {
    const menu = this.root.panel.querySelector<HTMLElement>(".ov-menu");
    const open = (this.markCard !== null || this.whyOpen() !== null) && !this.animating && this.stack[0]?.id === "game" && this.top()?.id === "game";
    if (menu !== null) menu.inert = open;
    if (this.phone() && this.home?.on === true) this.placePhoneWhy(open);
    // Stacked: placeOverlays places the card by its mark (Decision 10).
    if (!open || menu === null || this.root.panel.hidden || this.phone()) return;
    const foot = this.root.panel.querySelector<HTMLElement>(".panel-foot");
    const pr = this.rectOf(this.root.panel);
    const legendTop = foot === null ? pr.bottom : pr.bottom - this.rectOf(foot).height;
    const r = this.rectOf(menu);
    const box = callingCardBox({ left: r.left, top: r.top, width: r.width }, legendTop, this.pageNow().height);
    const why = this.whyOpen();
    if (why === null) this.position(this.root.markCard, box.left, this.wide === true ? stageCardWidth(r.width) : box.width, box.top, box.maxHeight, "top");
    // The Why sheet covers the panel or the call card to its last edge, when that is in the window.
    else this.placeWhy(why.el, { left: r.left, width: r.width, top: box.top, height: box.top === r.top && r.bottom <= legendTop + 1 ? r.height : box.maxHeight });
  }

  /** The Why sheet on a phone: from under the board, or with none from under the bug, to the window's bottom; short, over the side column. The strip and the last play it leaves in sight can't be pressed. */
  private placePhoneWhy(open: boolean): void {
    const why = this.whyOpen();
    for (const el of this.root.panel.querySelectorAll<HTMLElement>(".phone-strip, .phone-last")) el.inert = open && why !== null;
    const geo = this.phoneChrome();
    if (!open || why === null || geo === null) return;
    const top = (this.stacked() ? this.boardWindow()?.bottom : undefined) ?? geo.bandBottom;
    this.root.markCard.onscroll = null;
    this.position(this.root.markCard, geo.left, geo.width, top, geo.height - top, "top");
    this.root.markCard.style.height = `${geo.height - top}px`;
    // A heading and tabs that would leave the reasons too little room scroll with them.
    const head = why.el.querySelector<HTMLElement>(".why-top");
    why.el.classList.toggle("loose", head !== null && head.offsetHeight > (geo.height - top) * WHY_HEAD_MOST);
  }

  /** The Why sheet in its box: its rows apart when that leaves nothing to scroll, its heading and tabs held in sight when they leave half of it, and the legend's scroll keys only when they do something. */
  private placeWhy(el: HTMLElement, { left, width, top, height }: { readonly left: number; readonly width: number; readonly top: number; readonly height: number }): void {
    const card = this.root.markCard;
    this.position(card, left, width, top, height, "top");
    card.style.height = `${height}px`;
    const over = (): boolean => card.scrollHeight > card.clientHeight + 1;
    el.classList.add("roomy");
    if (over()) el.classList.remove("roomy");
    const scrolled = (): void => void el.classList.toggle("scrolled", card.scrollTop > 0);
    card.onscroll = scrolled;
    scrolled();
    el.classList.toggle("pinned", (el.querySelector<HTMLElement>(".why-top")?.offsetHeight ?? 0) <= height / 2);
    if (!over()) this.root.panel.querySelector(".why-scrolls")?.remove();
  }

  /**
   * The situation line (DESIGN.md hud.situation): on the stage, no surface. Your side glyph, the down,
   * the spot with "You're on...", and the drive tracker. Read only: nothing in it is a choice.
   */
  private situationPlate(g: GameView, s: GameState | null): HTMLElement {
    const plate = h("section", { class: "situation-plate", "aria-label": "Situation" });
    if (s === null) {
      plate.append(h("div", { class: "sit-down" }, h("span", { class: "sit-dd" }, "Coin toss")));
      return plate;
    }
    const now = performance.now();
    const still = this.reducedMotion();
    // Your mark for this play, in your team's colors: a disc when your unit is drawn as discs on the
    // board (your team has the ball, as the board's frame does), an X when it is drawn as X's.
    const ownMark = (g.framePossession ?? s.possession) === g.human ? "O" : "X";
    const glyph = sideGlyph(ownMark, this.inks(g.matchup)[g.human], this.wide === true ? STAGE.slabGlyph : SIDE_GLYPH.situation);
    // The same string the bug's down segment shows.
    const sit = situationText(s, g.human);
    const at = sit.indexOf(" at ");
    const dd = at < 0 ? sit : sit.slice(0, at);
    const down = h("div", { class: "sit-down" }, h("span", { class: "sit-dd" }, dd));
    const swap = still ? null : this.flights.get("down", DUR.base, now);
    if (swap !== null && swap.data["dd"] !== undefined && swap.data["dd"] !== dd) {
      down.append(h("span", { class: "sit-dd-old", "aria-hidden": "true" }, swap.data["dd"]));
      resume(down, "swap", swap.elapsed);
    }
    const onField = s.phase === "scrimmage" || s.phase === "kickoff" || s.phase === "try";
    const side = sideText(s, g.human);
    plate.append(glyph, down);
    if (onField)
      plate.append(
        h("div", { class: "sit-spot" }, h("span", { class: "sit-yard" }, yardLineText(s.spot, s.possession, g.human)), side === "" ? null : h("span", { class: "sit-side" }, side)),
        g.periodEnd != null ? this.lineScorePlate(g, now, still) : this.driveTracker(g, s, now, still),
      );
    if (this.wide === true) {
      this.slabInk(plate, this.inks(g.matchup)[g.human]);
      // GD19: a long situation ("Safety kick") at a smaller size, and it may wrap.
      if (dd.length > 10) plate.classList.add("long");
      if (/goal$/i.test(dd)) plate.classList.add("goal");
      // GD20: the tracker gives its strip up on a short window's card screens, and to large text.
      const tracker = plate.querySelector<HTMLElement>(".tracker-wrap");
      if (tracker !== null && (this.settings.textSize > 100 || (this.pageNow().height < STAGE.trackerFrom && this.onCardScreen()))) tracker.hidden = true;
    }
    return plate;
  }

  /**
   * The drive tracker (DESIGN.md hud.driveTracker): a track, not a field (nothing in it is green),
   * in the field's frame on its side, so the team with the ball attacks right. Back to front: the
   * color.track bar, the end caps in each team's own end zone color, ticks every 10 yards, the drive band in the
   * solid team fill (the road ink for a team in road white), the first-down marker, the ball. The ball, the marker and the band slide from
   * their last spots after a play; a change of possession redraws it with a fade. The drive line
   * comes from the worker's drive count (the box score's), and is hidden when there is none or no play yet.
   */
  private driveTracker(g: GameView, s: GameState, now: number, still: boolean): HTMLElement {
    const inks = this.inks(g.matchup);
    const own = inks[s.possession];
    const slots = this.slots(g.matchup);
    const los = s.spot;
    const fd = s.phase === "scrimmage" && !s.goalToGo ? Math.min(100, s.spot + s.distance) : null;
    const drive = s.phase === "scrimmage" && g.drive !== null && g.drive.team === s.possession ? g.drive : null;
    const band: readonly [number, number] | null = drive === null ? null : [Math.min(drive.start, los), Math.abs(los - drive.start)];
    const last = this.trackerShown;
    const ms = Math.max(DUR.tick, DUR.base);
    if (last !== null && last.seed === g.matchup.seed && !still) {
      // One play is one slide from its pre-play spots: a step builds the plate more than once (the
      // play's render, then the step's with its drive), so a change inside a slide already running
      // keeps that slide's start and its "from" (the end is always the spot drawn now).
      const running = this.flights.get("tracker", ms, now);
      if (last.possession !== s.possession) this.flights.start("tracker", { mode: "fade" }, now);
      else if (running === null && (last.los !== los || last.fd !== fd || last.band?.[0] !== band?.[0] || last.band?.[1] !== band?.[1]))
        this.flights.start("tracker", { mode: "slide", los: String(last.los), fd: last.fd === null ? "" : String(last.fd), bandLeft: last.band === null ? "" : String(last.band[0]), bandWidth: last.band === null ? "" : String(last.band[1]) }, now);
    }
    this.trackerShown = { seed: g.matchup.seed, possession: s.possession, los, fd, band };
    const f = still ? null : this.flights.get("tracker", ms, now);
    const pct = (n: number): string => `${n}%`;
    const tk = h("div", { class: "tracker", "aria-hidden": "true" });
    const at = (cls: string, yards: number, fromYards?: string): HTMLElement => {
      const el = h("span", { class: cls });
      el.style.left = pct(trackerX(yards));
      if (f?.data["mode"] === "slide" && fromYards !== undefined && fromYards !== "" && Number(fromYards) !== yards) {
        el.classList.add("from");
        el.style.setProperty("--from-left", pct(trackerX(Number(fromYards))));
      }
      return el;
    };
    // End caps with the tier's inset ring (an end zone color takes its own slot's tier, whatever the team wears).
    const cap = (side: "left" | "right", ink: TeamInk): HTMLElement => {
      const el = h("span", { class: `tk-ez ${side}${darkTier(ink.fill) ? " dark" : ""}` });
      el.style.background = ink.endZone;
      return el;
    };
    const ezLeft = cap("left", teamInk(slots[s.possession]));
    ezLeft.style.left = "0";
    tk.append(h("span", { class: "tk-track" }), ezLeft, cap("right", teamInk(slots[other(s.possession)])));
    for (let y = 0; y <= 100; y += 10) tk.append(at(y === 50 ? "tk-yl mid" : "tk-yl", y));
    if (band !== null) {
      const el = at("tk-band", band[0]);
      el.style.width = pct((band[1] / 120) * 100);
      // color.driveBand: the fill of the team with the ball, solid, with the tier's inset ring; the road
      // ink for a road white team, so the ball's white outline shows on it.
      const road = isRoad(own.fill);
      el.style.background = road ? own.ring : own.fill;
      if (road || darkTier(own.fill)) el.classList.add("dark");
      const fromW = f?.data["bandWidth"];
      if (f?.data["mode"] === "slide" && fromW !== undefined && fromW !== "") {
        el.classList.add("from");
        el.style.setProperty("--from-left", pct(trackerX(Number(f.data["bandLeft"]))));
        el.style.setProperty("--from-width", pct((Number(fromW) / 120) * 100));
      }
      tk.append(el);
    }
    if (fd !== null) tk.append(at("tk-fd", fd, f?.data["fd"]));
    tk.append(at("tk-ball", los, f?.data["los"]));
    if (f !== null) resume(tk, f.data["mode"] === "fade" ? "fade" : "slide", f.elapsed);
    const plays = drive?.plays ?? 0;
    const yards = drive === null ? 0 : los - drive.start;
    const line = drive === null || plays === 0 ? null : h("p", { class: "drive-line" }, `Drive: ${plays} play${plays === 1 ? "" : "s"}, ${yards} yd${Math.abs(yards) === 1 ? "" : "s"}`);
    return h("div", { class: "tracker-wrap" }, tk, line);
  }

  /**
   * hud.lineScore in the plate (moment.periodEnd): after the 1st and 3rd quarters, in place of the
   * drive tracker until the next snap, wiping in over dur.wipe. Points by quarter from the
   * committed play events, then the total; display 700 tabular, quarters chalkSoft, totals chalk.
   */
  private lineScorePlate(g: GameView, now: number, still: boolean): HTMLElement {
    const regulation = this.ui?.rules.game.regulationPeriods ?? 4;
    const box = lineScore(g.events, regulation);
    const sw = this.swatches(g.matchup);
    const row = (t: Team): HTMLElement =>
      h(
        "tr",
        {},
        h("th", { scope: "row" }, swatch(sw[t], sw.roadInk), ` ${g.matchup[t].nickname}`),
        ...box[t].map((n, i) => h("td", { class: "ls-q" }, i < (g.periodEnd ?? 0) ? String(n) : "")),
        h("td", { class: "ls-total" }, String(g.state?.score[t] ?? 0)),
      );
    const head = h("tr", {}, h("th", {}, ""), ...box.home.map((_, i) => h("th", { scope: "col" }, periodText(i + 1, regulation))), h("th", { scope: "col" }, "T"));
    const table = h("table", { class: "line-score", "aria-label": "Score by quarter" }, head, row("away"), row("home"));
    const wrap = h("div", { class: "line-score-wrap" }, table);
    const f = still ? null : this.flights.get("lineScore", DUR.wipe, now);
    if (f !== null) resume(wrap, "wipe-in", f.elapsed);
    return wrap;
  }

  /**
   * hud.lineScore, phone form (gap ruling 3): one row per team, no heading row: the 12 px swatch, the
   * name as the bug shows it (the nickname, or the code from fit step 11), the quarters, the total.
   */
  private phoneLineScore(g: GameView, now: number, still: boolean): HTMLElement {
    const regulation = this.ui?.rules.game.regulationPeriods ?? 4;
    const box = lineScore(g.events, regulation);
    const sw = this.swatches(g.matchup);
    const row = (t: Team): HTMLElement => {
      const code = g.matchup[t].code;
      const name = code === undefined ? h("span", {}, g.matchup[t].nickname) : h("span", {}, h("span", { class: "nick" }, g.matchup[t].nickname), h("span", { class: "code", "aria-hidden": "true" }, code));
      return h(
        "tr",
        {},
        h("th", { scope: "row" }, swatch(sw[t], sw.roadInk), " ", name),
        ...box[t].map((n, i) => h("td", { class: "ls-q" }, i < (g.periodEnd ?? 0) ? String(n) : "")),
        h("td", { class: "ls-total" }, String(g.state?.score[t] ?? 0)),
      );
    };
    const wrap = h("div", { class: "line-score-wrap" }, h("table", { class: "line-score phone-ls", "aria-label": "Score by quarter" }, row("away"), row("home")));
    const f = still ? null : this.flights.get("lineScore", DUR.wipe, now);
    if (f !== null) resume(wrap, "wipe-in", f.elapsed);
    return wrap;
  }

  /** The tracker takes the rest of the plate's width, at least 280 px; under that it hides and the plate keeps down and spot. */
  private fitTracker(): void {
    const w = this.root.panel.querySelector<HTMLElement>(".tracker-wrap");
    if (w !== null && w.clientWidth < 280) w.hidden = true;
  }

  /**
   * The panel footer (usability pass U9): the keys you can use, and on game screens what the mark
   * labels are (U7). Visible text, not choices: no buttons, so the seven-choice count is unchanged.
   */
  private footer(game: boolean): HTMLElement {
    const chip = (key: string, label: string): HTMLElement => keyHint(key, label);
    const why = game ? this.whyOpen() : null;
    // The Why sheet has the keys while it is open. "Up Down" goes when there is nothing to scroll (placeWhy).
    const scrolls = keyHint("Up Down", "Scroll");
    scrolls.classList.add("why-scrolls");
    const hasWhy = game && this.whyPicks(this.game).length > 0;
    const keys = why !== null
      ? [...(why.picks.length > 1 ? [keyHint(why.picks.map((p) => p.key).join(" "), "Switch pick")] : []), scrolls, chip("Esc", "Close")]
      : game
      ? [chip("Arrows", "Move"), chip("Enter", "Pick"), ...(hasWhy ? [chip("W", "Why")] : []), chip("D", "Details"), chip("L", "Log"), chip("M", "Player cards"), chip("A", "Defense"), ...this.scrubKeys()]
      : this.top()?.id === "title" || this.top()?.id === "hub" || this.top()?.id === "franchiseMenu" || (this.top()?.id === "end" && this.game?.franchise !== undefined)
        ? // The main menu, the franchise hub (Esc is a row there, not Back; also under its menu), and a franchise's Final, which takes no Esc (F13): key hints only for what works now.
          [chip("Arrows", "Move"), chip("Enter", "Pick")]
        : [...(hasClose(this.top()?.id ?? "") ? [] : [chip("Esc", "Back")]), chip("Enter", "Pick")];
    const legend = game || this.top()?.id === "settings" ? h("p", { class: "legend" }, LABEL_LEGEND[this.settings.labelContent]) : null;
    return h("footer", { class: "panel-foot" }, h("p", { class: "keys-line" }, ...keys), legend);
  }

  private screenBody(top: Overlay): HTMLElement[] {
    switch (top.id) {
      case "pregame":
        return this.pregameBody();
      case "roster":
        return this.rosterBody(top);
      case "card":
        return this.cardBody(top.ids[top.index] as string);
      case "ratingDetail":
        return this.ratingDetailBody(top.playerId);
      case "notice":
        return top.lines.map((l) => h("p", {}, l));
      case "halftime":
        return this.halftimeBody();
      case "end":
        return this.endBody();
      case "box":
        return this.boxBody(top.tab);
      case "details":
        // C5 Decision 3: desktop D's sheet opens with the full Last play card, which left the calling screen.
        if (this.phone()) return this.lastPlaySheetBody();
        return [...(this.game?.lastPlay == null ? [] : [h("section", { class: "ov-report", "aria-label": "Last play" }, this.fullLastPlayCard(this.game, false))]), ...this.detailsBody()];
      case "controls": {
        // In touch mode on a phone the touch table comes first, then the keys (Every screen, Controls).
        const touch = this.phone() && this.inputMode === "touch";
        this.controlsTouch = touch;
        return [
          ...(touch ? [h("h3", {}, "Touch"), h("table", { class: "keys touch-keys" }, ...TOUCH_CONTROLS.map(([k, v]) => h("tr", {}, h("th", {}, k), h("td", {}, v)))), h("h3", {}, "Keys")] : []),
          h(
            "table",
            { class: "keys" },
            ...CONTROL_KEYS.map(([k, v]) => h("tr", {}, h("th", { class: "mono" }, k), h("td", {}, v))),
          ),
        ];
      }
      case "saveError":
        return [h("p", {}, top.reason === "older" ? "This save is from an older version and can't be resumed." : "This save is damaged and can't be resumed.")];
      case "franchiseSaveError":
        return [h("p", {}, SAVE_WONT_OPEN)];
      case "franchiseNew":
        return this.storage ? [] : [h("p", {}, FRANCHISE_STORAGE_BLOCKED)];
      case "franchiseTeam":
        return this.pickTeamBody(top);
      case "fCard":
        return this.franchiseCardBody(top);
      case "faCard":
        return this.freeCardBody(top);
      case "guy":
        return this.guyBody();
      case "moveSheet":
        return (this.screenModel()?.body ?? []).map((l) => h("p", { class: "sheet-line" }, l));
      case "pickGuy":
      case "franchiseReplace":
      case "franchiseRoute":
        return (this.screenModel()?.body ?? []).map((l) => h("p", {}, l));
      case "simError":
        return [h("p", {}, `Seed ${top.info.seed ?? "unknown"}, play ${top.info.playCount ?? "unknown"}.`), h("p", { class: "soft mono" }, `${top.info.name}: ${top.info.message}`)];
      default:
        return [];
    }
  }

  private unitAverage(pool: TeamPool, unit: Unit): number {
    const vals = pool.players.filter((p) => POSITION_UNIT[p.position] === unit).flatMap((p) => [...Object.values(p.ratings), ...Object.values(p.skills)]);
    return vals.length === 0 ? 0 : Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }

  /** pregame.faceoff (DESIGN.md Prime Time): the face-off band, then the tale of the tape by unit. */
  private pregameBody(): HTMLElement[] {
    const m = this.matchup;
    if (m === null) return [h("p", { class: "soft" }, this.franchisePlay() === null ? "Drawing a matchup..." : "Loading the teams...")];
    const teams = this.faceoffTeams(m);
    // With a depth chart or injuries in the franchise, the averages Roster shows: the men who start this week.
    const play = this.franchisePlay();
    const value = (side: "away" | "home", u: Unit, i: number): number => {
      const s = play === null || this.health() === undefined ? undefined : play.summaries.get(play.game[side]);
      return s === undefined ? this.unitAverage(m[side].pool, u) : Math.round(s.averages[TRADE_UNITS[i] ?? "offense"] ?? 0);
    };
    const rows = UNITS.map((u, i) => ({ label: u, away: value("away", u, i), home: value("home", u, i) }));
    return [faceoffBand(teams, { you: this.human }), ...(play === null ? [] : this.restartLine()), taleOfTape(rows, { away: teams.away.fill, home: teams.home.fill }, teams.away.ring)];
  }

  /**
   * F4: the 32 teams in one table, grouped under their division headings in league order (swatch,
   * place and nickname, never truncated), and on the stage the highlighted team as a flat team block
   * with its three division rivals by name. The block hides at 150% text and above.
   */
  private pickTeamBody(top: Extract<Overlay, { id: "franchiseTeam" }>): HTMLElement[] {
    const teams = top.f.teams ?? [];
    if (teams.length === 0) return [h("p", { class: "soft" }, "Loading the league...")];
    const league = this.fr.league;
    const table = h("table", { class: "roster team-list", "aria-label": "Teams by division" });
    let i = 0;
    for (const g of divisionGroups(teams, league)) {
      table.append(h("tr", { class: "group" }, h("th", { colspan: "2", scope: "colgroup" }, g.heading)));
      for (const t of g.teams) {
        const idx = i++;
        const fill = fillOf(t.id, t.nickname);
        const tr = h("tr", { class: idx === top.sel ? "sel" : "", "aria-selected": idx === top.sel ? "true" : "false" }, h("td", {}, swatch(fill)), h("td", { class: "team-name" }, `${placeOf(t.nickname, t.place)} ${t.nickname}`));
        tr.addEventListener("click", () => {
          top.sel = idx;
          this.pick("Enter");
        });
        table.append(tr);
      }
    }
    const t = teams[top.sel];
    if (t === undefined || this.settings.textSize >= 150 || this.phone()) return [h("div", { class: "team-pick" }, table)];
    const ink = ownInk(t.id, t.nickname);
    const block = h("div", { class: `team-block${darkTier(ink.fill) ? " dark" : ""}`, "aria-hidden": "true" }, h("span", { class: "fo-city" }, placeOf(t.nickname, t.place)), h("span", { class: "fo-name" }, t.nickname));
    block.style.setProperty("--team-fill", ink.fill);
    block.style.color = ink.ring;
    const rivals = teams.filter((x) => x.id !== t.id && x.conference === t.conference && x.division === t.division);
    const aside = h("div", { class: "team-side" }, block, h("p", { class: "section-label" }, "Division rivals"), ...rivals.map((r) => h("p", {}, `${placeOf(r.nickname, r.place)} ${r.nickname}`)));
    return [h("div", { class: "team-pick" }, table, aside)];
  }

  private rosterBody(top: Extract<Overlay, { id: "roster" }>): HTMLElement[] {
    const t = this.teamOf(top.team);
    if (t === undefined) return [];
    const players = t.pool.players.filter((p) => POSITION_UNIT[p.position] === top.unit);
    const table = h("table", { class: "roster", "aria-label": `${placeOf(t.nickname, t.place)} ${t.nickname} ${top.unit}` }, h("tr", {}, ...["#", "Name", "Pos", "Spd", "Str", "Agi", "Awr"].map((c) => h("th", {}, c))));
    players.forEach((p, i) => {
      const tr = h("tr", { class: i === top.sel ? "sel" : "", "aria-selected": i === top.sel ? "true" : "false" }, h("td", { class: "mono" }, String(p.number)), h("td", {}, p.name), h("td", {}, p.position), ...["speed", "strength", "agility", "awareness"].map((r) => h("td", { class: "mono" }, String((p.ratings as Record<string, number>)[r]))));
      tr.addEventListener("click", () => {
        top.sel = i;
        this.openCard(players.map((x) => x.id), i);
      });
      table.append(tr);
    });
    return [h("p", { class: "soft" }, `Unit: ${top.unit}. Up and down choose a player.`), table];
  }

  private playerById(id: string): { p: TeamPool["players"][number]; team: TeamSummary } | null {
    const m = this.game?.matchup ?? this.matchup;
    if (m === null || m === undefined) return null;
    for (const team of [m.home, m.away]) {
      const p = team.pool.players.find((x) => x.id === id);
      if (p !== undefined) return { p, team };
    }
    return null;
  }

  private cardBody(id: string): HTMLElement[] {
    const found = this.playerById(id);
    return found === null ? [] : [h("div", { class: "card", "data-player": id }, ...playerCard(this.gameCardModel(found), this.cardPixels()))];
  }

  private ratingDetailBody(id: string): HTMLElement[] {
    const found = this.playerById(id);
    const ranks = this.ranks.get(id);
    if (found === null || ranks === undefined) return [h("p", { class: "soft" }, "Loading ranks...")];
    const plural = POSITION_PLURAL[found.p.position] ?? `${found.p.position}s`;
    return [h("p", {}, `#${found.p.number} ${found.p.name}, ${found.p.position}`), ...Object.entries(ranks).map(([rating, r]) => h("p", { class: "mono" }, `${RATING_NAME[rating] ?? rating} ${r.value}: ${ordinalRank(r.rank)} of ${r.of} ${plural}`)), h("p", { class: "soft" }, "Ranks are across the whole generated league. Ties share the higher rank.")];
  }

  /**
   * The one rule for the game's stats on any screen (Halftime, Final, the box score, a player's card): the
   * box score of this game at the last play that is over, or null. During a play there is none to show:
   * the worker has already counted it, and the game's own events include it.
   */
  private boxNow(): NonNullable<App["box"]> | null {
    const g = this.game;
    const b = this.box;
    if (g === null || b == null || this.animating) return null;
    return (b.seed === undefined || b.seed === g.matchup.seed) && (b.events === undefined || b.events === g.events.length) ? b : null;
  }

  /** Asks the worker for the box score, tagged with the game and its event count now (S2, R1). Never during a play (boxNow). */
  private requestBox(): void {
    if (this.animating) return;
    const g = this.game;
    this.client.send(g === null ? { t: "box" } : { t: "box", tag: { seed: g.matchup.seed, events: g.events.length }, ...(g.franchise === undefined ? {} : { franchise: true }) });
  }

  /** Asks again for a screen that is open with its stats still to come: as a card opens, and as each step ends. */
  private askStats(): void {
    const id = this.top()?.id;
    const open = this.markCard !== null || id === "box" || id === "card" || id === "halftime" || id === "end";
    if (open && this.game !== null && this.boxNow() === null) this.requestBox();
  }

  /** What stands in for the stats while boxNow has none. */
  private statsWait(): string {
    return this.animating ? "Shown after the play" : "Loading...";
  }

  private halftimeBody(): HTMLElement[] {
    const g = this.game;
    if (g === null || g.state === null) return [];
    const s = g.state;
    const t = g.matchup;
    const receiver = s.toss.secondHalfReceiver;
    const out: HTMLElement[] = this.scoreHero(g, "halftime");
    const now = this.boxNow();
    if (now !== null) {
      const b = now.box;
      const stat = (name: string, f: (x: TeamBox) => string): HTMLElement => h("tr", {}, h("th", {}, name), h("td", { class: "mono" }, f(b.away)), h("td", { class: "mono" }, f(b.home)));
      out.push(h("table", { class: "box" }, h("tr", {}, h("th", {}, ""), h("th", {}, ...this.teamWord(t.away)), h("th", {}, ...this.teamWord(t.home))), stat("Total yards", (x) => String(x.rushYards + x.passYards - x.sackYards)), stat("Turnovers", (x) => String(x.interceptions + x.fumblesLost)), stat("3rd down", (x) => `${x.thirdDownConversions}-${x.thirdDownAttempts}`)));
    }
    out.push(this.topPlayers(3));
    out.push(h("p", {}, receiver === g.human ? "You receive the second-half kickoff." : `The ${t[receiver].nickname} receive the second-half kickoff.`));
    return out;
  }

  private topPlayers(n: number): HTMLElement {
    const now = this.boxNow();
    if (now === null) return h("p", { class: "soft" }, "Loading the box score...");
    const scored = now.players
      .map((l) => ({ l, y: (l.passing?.yards ?? 0) + (l.rushing?.yards ?? 0) + (l.receiving?.yards ?? 0) + 20 * ((l.defense?.sacks ?? 0) + (l.defense?.interceptions ?? 0)) }))
      .sort((a, b) => b.y - a.y)
      .slice(0, n);
    if (scored.length === 0) return h("p", { class: "soft" }, "No player stats yet.");
    return h("div", {}, h("h3", {}, "Top players"), ...scored.map(({ l }) => h("p", {}, `${this.nameOf(l.id)}: ${statLine(l)}`)));
  }

  private nameOf(id: string): string {
    const f = this.playerById(id);
    return f === null ? id : `#${f.p.number} ${f.p.name}`;
  }

  // ------------------------------------------------------------ the post-game win probability chart (wpchart.ts)

  /** The chart on the Final screen: quick play's pushed series, or a franchise game's stored one. */
  private wpEnd(g: GameView): HTMLElement {
    const inks = this.inks(g.matchup);
    const side = (t: Team) => ({ nickname: g.matchup[t].nickname, fill: inks[t].fill, ring: inks[t].ring, you: t === g.human });
    const game: WpGame = { away: side("away"), home: side("home"), regulation: this.ui?.rules.game.regulationPeriods ?? 4, score: g.state?.score ?? { home: 0, away: 0 }, seed: g.matchup.seed };
    const fr = g.franchise;
    const wp = this.wp;
    if (fr !== undefined) return wpSectionFor(wp, `fr:${fr}`, wp.read?.gameId === fr ? wp.read.reply : null, game);
    return wpSectionFor(wp, `q:${g.matchup.seed}`, wp.quick?.seed === g.matchup.seed ? wp.quick.reply : null, game);
  }

  /** The franchise box score's sheet: the line score, the chart, then the team stats (chart spec decision 3). */
  private withWp(parts: readonly HTMLElement[], r: SeasonResult): HTMLElement[] {
    const inks = this.seasonInks(r);
    const me = this.userTeamId();
    const side = (t: Team) => ({ nickname: this.seasonNick(r[t]), fill: inks[t].fill, ring: inks[t].ring, you: r[t] === me });
    const game: WpGame = { away: side("away"), home: side("home"), regulation: this.ui?.rules.game.regulationPeriods ?? 4, score: r.score, seed: r.seed };
    const wp = this.wp;
    const chart = wpSectionFor(wp, `fr:${r.gameId}`, wp.read?.gameId === r.gameId ? wp.read.reply : null, game);
    return [...parts.slice(0, 1), chart, ...parts.slice(1)];
  }

  /** Whether the chart's slider has keyboard focus. */
  private wpFocused(): boolean {
    const live = this.wp.live;
    return live !== null && document.activeElement === live.plot;
  }

  /**
   * The chart's keys, screen-wide on the Final screen and the franchise box score (chart spec,
   * Accessibility): Left, Right, Home, End, Page Up and Page Down; Up and Down only with its focus.
   * Neither screen binds these keys to anything else. True when the chart took the key.
   */
  private wpKey(e: KeyboardEvent): boolean {
    const id = this.top()?.id;
    const live = this.wp.live;
    if ((id !== "end" && id !== "fBox") || live === null || !live.plot.isConnected) return false;
    const to = wpKeyTarget(e.key, live.sel, live.points, this.wpFocused());
    if (to === null) return false;
    e.preventDefault();
    live.select(to);
    return true;
  }

  /** True when the browser is to scroll a frame's focused content itself, or this scrolled it a page. */
  private frameKey(e: KeyboardEvent): boolean {
    const k = e.key;
    const body = this.desk === true ? this.container().querySelector<HTMLElement>(FRAME_SCROLL) : null;
    if (body === null) return false;
    const scrolls = body.scrollHeight > body.clientHeight + 1;
    if (this.onFrameScroll(body) && ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(k)) {
      if (scrolls) return true;
      // Nothing to scroll: the key moves the menu's highlight, and focus goes back with it.
      this.tabFocus = false;
    }
    // The Final's chart owns these two keys (chart spec, Accessibility).
    if (!scrolls || (k !== "PageUp" && k !== "PageDown") || this.wp.live?.plot.isConnected === true) return false;
    e.preventDefault();
    body.scrollTop += (k === "PageDown" ? 0.9 : -0.9) * body.clientHeight;
    return true;
  }

  /** Whether Tab brought focus to the frame's scrolling content. A click there takes no keys from the menu. */
  private onFrameScroll(el: HTMLElement | null): boolean {
    return el !== null && this.tabFocus && document.activeElement === el;
  }

  private endBody(): HTMLElement[] {
    const g = this.game;
    if (g === null || g.state === null) return [];
    const s = g.state;
    const t = g.matchup;
    const winner = s.result?.winner ?? null;
    const verdict = winner === null ? "Tie." : winner === g.human ? "You win." : "You lose.";
    const standouts = g.events.filter((e): e is PlayEvent => e.t === "play" && (e.standout ?? readDetail(e.play).standout) !== undefined);
    return [
      ...this.scoreHero(g, "end"),
      h("p", { class: "verdict" }, verdict),
      this.wpEnd(g),
      this.topPlayers(3),
      h("h3", {}, "Standout plays"),
      standouts.length === 0 ? h("p", { class: "soft" }, "None this game.") : h("div", {}, ...standouts.map((e) => h("p", {}, resultLine(e, this.textCtx(g))))),
      h("p", { class: "soft mono" }, g.franchise === undefined ? `Seed ${t.seed}, league seed ${t.leagueSeed}.` : franchiseGameSeedLine(t.seed, t.leagueSeed)),
    ];
  }

  private boxBody(tab: BoxTab): HTMLElement[] {
    const g = this.game;
    if (g === null) return [h("p", { class: "soft" }, "No game.")];
    const t = g.matchup;
    const sw = this.swatches(t);
    const teams = h("p", {}, swatch(sw.away, sw.roadInk), ` ${placeOf(t.away.nickname, t.away.place)} ${t.away.nickname} at `, swatch(sw.home), ` ${placeOf(t.home.nickname, t.home.place)} ${t.home.nickname}`);
    const shown = this.boxNow();
    if (shown === null) return [teams, h("p", { class: "soft" }, this.statsWait())];
    const { box, players } = shown;
    const reg = this.ui?.rules.game.regulationPeriods ?? 4;
    const byQ = h(
      "table",
      { class: "box" },
      h("tr", {}, h("th", {}, ""), ...Array.from({ length: box.periods }, (_, i) => h("th", {}, periodText(i + 1, reg))), h("th", {}, "Final")),
      ...(["away", "home"] as const).map((side) => h("tr", {}, h("th", {}, swatch(sw[side], sw.roadInk), " ", ...this.teamWord(t[side])), ...box[side].byPeriod.map((x) => h("td", { class: "mono" }, String(x))), h("td", { class: "mono" }, String(g.state?.score[side] ?? 0)))),
    );
    const out: HTMLElement[] = [teams, byQ];
    if (!g.events.some((e) => e.t === "play")) return [...out, h("p", { class: "soft" }, "No plays yet.")];
    const dash = (v: number | undefined): string => (v === undefined ? "-" : String(v));
    // `drop`: the columns a phone drops first when the table is too wide, in order (denseTable.ts).
    const table = (head: readonly (string | readonly (HTMLElement | string)[])[], rows: readonly (readonly string[])[], drop = ""): HTMLElement =>
      rows.length === 0 ? h("p", { class: "soft" }, "No player stats yet.") : h("table", { class: "box", ...(drop === "" ? {} : { "data-drop": drop }) }, h("tr", {}, ...head.map((c) => h("th", {}, ...(typeof c === "string" ? [c] : c)))), ...rows.map((r) => h("tr", {}, ...r.map((c, i) => h(i === 0 ? "th" : "td", { class: i === 0 ? "" : "mono" }, c)))));
    const who = (l: PlayerLine): string => `${this.nameOf(l.id)} (${t[l.team].nickname})`;
    switch (tab) {
      case "Team": {
        const stat = (name: string, f: (x: TeamBox) => string): readonly string[] => [name, f(box.away), f(box.home)];
        out.push(
          table(
            ["", this.teamWord(t.away), this.teamWord(t.home)],
            [
              stat("First downs", (x) => String(x.firstDowns)),
              stat("Total yards", (x) => String(x.rushYards + x.passYards - x.sackYards)),
              stat("Rushing (att-yds)", (x) => `${x.rushAttempts}-${x.rushYards}`),
              stat("Passing (comp-att, yds)", (x) => `${x.completions}-${x.passAttempts}, ${x.passYards}`),
              stat("Sacks-yards lost", (x) => `${x.sacks}-${x.sackYards}`),
              stat("Turnovers", (x) => String(x.interceptions + x.fumblesLost)),
              stat("Penalties-yards", (x) => `${x.penalties}-${x.penaltyYards}`),
              stat("3rd down", (x) => `${x.thirdDownConversions}-${x.thirdDownAttempts}`),
              stat("4th down", (x) => `${x.fourthDownConversions}-${x.fourthDownAttempts}`),
              stat("Time of possession", (x) => clockText(x.possessionSeconds)),
              stat("Punts", (x) => String(x.punts)),
              stat("Field goals", (x) => `${x.fieldGoalsMade}-${x.fieldGoalAttempts}`),
            ],
          ),
        );
        break;
      }
      case "Offense players":
        out.push(h("h3", {}, "Passing"), table(["Player", "C/A", "Yds", "TD", "INT", "Sk"], players.filter((l) => l.passing !== undefined).map((l) => [who(l), `${l.passing?.completions}/${l.passing?.attempts}`, dash(l.passing?.yards), dash(l.passing?.touchdowns), dash(l.passing?.interceptions), dash(l.passing?.sacked)]), "5"));
        out.push(h("h3", {}, "Rushing"), table(["Player", "Att", "Yds", "TD", "Long"], players.filter((l) => l.rushing !== undefined).map((l) => [who(l), dash(l.rushing?.attempts), dash(l.rushing?.yards), dash(l.rushing?.touchdowns), dash(l.rushing?.long)]), "4"));
        out.push(h("h3", {}, "Receiving"), table(["Player", "Tgt", "Rec", "Yds", "TD", "Long"], players.filter((l) => l.receiving !== undefined).map((l) => [who(l), dash(l.receiving?.targets), dash(l.receiving?.catches), dash(l.receiving?.yards), dash(l.receiving?.touchdowns), dash(l.receiving?.long)]), "5,1"));
        break;
      case "Defense players":
        out.push(table(["Player", "Tkl", "Sk", "INT", "FF", "FR"], players.filter((l) => l.defense !== undefined).map((l) => [who(l), dash(l.defense?.tackles), dash(l.defense?.sacks), dash(l.defense?.interceptions), dash(l.defense?.forcedFumbles), dash(l.defense?.recoveries)]), "5,4"));
        break;
      case "Kicking":
        out.push(h("h3", {}, "Kicking"), table(["Player", "FG", "Long", "XP"], players.filter((l) => l.kicking !== undefined).map((l) => [who(l), `${l.kicking?.fieldGoalsMade}/${l.kicking?.fieldGoalAttempts}`, dash(l.kicking?.long), `${l.kicking?.extraPointsMade}/${l.kicking?.extraPointAttempts}`]), "2"));
        out.push(h("h3", {}, "Punting"), table(["Player", "Punts", "Yds", "Avg"], players.filter((l) => l.punting !== undefined).map((l) => [who(l), dash(l.punting?.punts), dash(l.punting?.yards), l.punting === undefined ? "-" : l.punting.average.toFixed(1)]), "2"));
        break;
      case "Game log":
        out.push(...this.gameLogBody(g));
        break;
    }
    return out;
  }

  /**
   * Last play details in plain words (U3): the why headline once, the trace in four groups (each an
   * h3 and a list; an empty group is left out), the note on edges, the seed. detail.why, the cell key
   * and the raw multipliers stay in Copy details only.
   */
  private detailsBody(): HTMLElement[] {
    const g = this.game;
    const ev = g?.lastPlay ?? null;
    if (g === null || ev === null) return [h("p", { class: "soft" }, "No plays yet.")];
    const sheet = detailSheet(ev, this.textCtx(g));
    const out: HTMLElement[] = [h("p", { class: "why" }, sheet.headline)];
    const hurt = this.hurtDetail(g, g.hurt ?? []);
    if (hurt.length > 0) out.push(h("section", { class: "detail-group", "aria-label": "Injuries" }, h("h3", {}, "Injuries"), h("ul", { class: "trace" }, ...hurt.map((l) => h("li", {}, l)))));
    if ((readDetail(ev.play).trace ?? []).length === 0) out.push(h("p", { class: "soft" }, NO_FACTORS));
    for (const grp of sheet.groups) out.push(h("section", { class: "detail-group", "aria-label": grp.title }, h("h3", {}, grp.title), h("ul", { class: "trace" }, ...grp.lines.map((l) => h("li", {}, l)))));
    out.push(h("p", { class: "note soft" }, EDGES_NOTE));
    out.push(h("p", { class: "soft mono" }, `Seed ${g.matchup.seed}, play ${g.state?.playCount ?? 0}.`));
    return out;
  }

  /**
   * Q2: the game log tab: every play and loop event, newest first, under a header where each of the
   * box score's drives starts. Headers come from driveSpans, pinned to boxScore; when its count
   * disagrees with the box score's drives the log shows no headers (one warning), never a wrong one.
   */
  private gameLogBody(g: GameView): HTMLElement[] {
    const ui = this.ui;
    if (ui === null) return [];
    const ctx = this.textCtx(g);
    const reg = ui.rules.game.regulationPeriods;
    if (!g.events.some((e) => e.t === "play")) return [h("p", { class: "soft" }, "No plays yet.")];
    // S2: a box built over fewer events (or another game) is stale: the drive totals load again.
    // (Opening the box score asks for a fresh one; until it arrives the headers say their totals are loading.)
    const box = this.boxNow()?.box ?? null;
    // Built once per new event or box (S1): a render in between keeps the same list, its focus and scroll.
    const key = JSON.stringify([g.matchup.seed, g.events.length, box === null ? -1 : box.drives.length, g.drive?.plays ?? null, g.state?.phase ?? null]);
    if (this.logCache?.key === key) return [this.logCache.el];
    let spans: DriveSpan[] | null = driveSpans(g.events, { scoring: ui.rules.scoring, regulationPeriods: reg, periodsPerHalf: ui.rules.game.periodsPerHalf });
    if (box !== null && spans.length !== box.drives.length) {
      if (!this.warned.has(`log:${g.matchup.seed}:${g.events.length}`)) {
        this.warned.add(`log:${g.matchup.seed}:${g.events.length}`);
        console.warn(`Game log: ${spans.length} drives in the log, ${box.drives.length} in the box score (seed ${g.matchup.seed}). Drive headers left out.`);
      }
      spans = null;
    }
    const rows = logRows(g.events, spans, (e) => e.t !== "play" && e.t !== "runoff" && eventLine(e, ctx) !== null);
    const sw = this.swatches(g.matchup);
    const list = h("div", { class: "game-log", tabindex: "0", role: "region", "aria-label": "Game log, newest first" });
    let group: HTMLElement = list;
    for (const r of rows) {
      if (r.t === "drive") {
        const span = (spans as DriveSpan[])[r.drive] as DriveSpan;
        const start = g.events[span.start] as PlayEvent;
        const where = yardLineText(start.before.spot, span.team, g.human);
        const d = box?.drives[r.drive];
        const inProgress = span.open && g.state?.phase !== "final";
        const plays = g.drive !== null && inProgress ? g.drive.plays : d?.plays;
        const line =
          d === undefined && !inProgress
            ? `drive, started ${where}. Loading drive totals...`
            : inProgress
              ? `drive in progress, started ${where}: ${plays ?? 0} play${plays === 1 ? "" : "s"}, ${(g.state?.possession === span.team ? (g.state?.spot ?? start.before.spot) : start.before.spot) - start.before.spot} yds.`
              : `drive, started ${where}: ${d?.plays ?? 0} play${d?.plays === 1 ? "" : "s"}, ${d?.yards ?? 0} yds, ${clockText(d?.seconds ?? 0)}. ${DRIVE_RESULT[d?.result ?? ""] ?? d?.result ?? ""}.`;
        group = h("section", { class: "log-drive", role: "group", "aria-label": `${g.matchup[span.team].nickname} ${line}` }, h("p", { class: "log-head" }, swatch(sw[span.team], sw.roadInk), ` ${g.matchup[span.team].nickname} ${line}`));
        list.append(group);
        continue;
      }
      const e = g.events[r.index] as GameEvent;
      // A row outside every drive (a kickoff, a try, an event between drives) sits outside the drive groups.
      if (!this.inDrive(spans, r.index)) group = list;
      if (r.t === "event") {
        group.append(h("p", { class: "log-event" }, eventLine(e, ctx) ?? ""));
        continue;
      }
      const ev = e as PlayEvent;
      const sit = `${situationText(ev.before, g.human)}, ${periodText(ev.before.period, reg)} ${clockText(ev.before.clock)}`;
      group.append(h("div", { class: "log-play" }, h("p", { class: "section-label" }, sit), h("p", { class: "result" }, playResultText(ev, ctx)), ...this.hurtDetail(g, (g.injuries ?? []).filter((n) => n.play === r.index)).map((l) => h("p", { class: "note" }, l)), h("p", { class: "calls" }, ...callParts(callsParts(ev, ctx), this.inks(g.matchup))), h("p", { class: "note" }, whyHeadline(ev.play, ev.standout) ?? NO_EXPLANATION)));
    }
    this.logCache = { key, el: list };
    return [list];
  }

  private inDrive(spans: readonly DriveSpan[] | null, i: number): boolean {
    return spans !== null && spans.some((s) => inSpan(s, i));
  }
}

/** PS17: the status line when Replay is pressed under reduced motion. */
const REPLAY_OFF = "Replay is off with reduced motion. Step with , and .";
/** PS17 in phone replay mode by touch: the reason alone (the keys mean nothing without a keyboard; the step buttons are on screen). */
const REPLAY_OFF_TOUCH = "Replay is off with reduced motion.";

/** Side glyph sizes (DESIGN.md Marks, hud.sideGlyph): 24 px in the situation line, 14 px in the calls line and the rail. */
const SIDE_GLYPH = { situation: 24, calls: 14 } as const;

/** GD7: a slab whose fill is under this contrast with the stage takes the tier's inset ring (the black slot; every other fill is its own edge). */
const SLAB_EDGE_RATIO = 1.6;
function needsEdge(ink: TeamInk): boolean {
  return contrast(rgbOf(ink.fill), rgbOf(COLOR.bg)) < SLAB_EDGE_RATIO;
}

/** Home: one row at 100% text, the shortest a desk card gets; and the least card art under a clock's line, px. */
const HOME_FIT = { least: 48, clockArt: 48 } as const;

/** GD10: a desktop command's side padding, px (game-day.css). */
const ROW_PAD = 20;

/** GD12: a row's note or reason, "(3 left)": the brackets in their own spans, so the desktop rows can hide them and keep the text and the accessible name. */
function bracketed(cls: "note" | "reason", text: string, desk: boolean): HTMLElement {
  if (!desk) return h("span", { class: cls }, `(${text})`);
  return h("span", { class: cls }, h("span", { class: "paren" }, "("), text, h("span", { class: "paren" }, ")"));
}

/** hud.sideGlyph: a mark off the field, exactly as on it, in a team's colors (marks.ts sideGlyphSvg). */
function sideGlyph(mark: "O" | "X", ink: TeamInk, px: number): HTMLElement {
  const el = h("span", { class: `side-glyph ${mark === "O" ? "disc" : "x"}`, "aria-hidden": "true" });
  el.innerHTML = sideGlyphSvg(mark, ink.fill, ink.ring, px);
  return el;
}

/** The calls line's parts (hud.callsLine): each team's call led by that team's side glyph at 14 px. */
function callParts(parts: readonly CallPart[], inks: { readonly away: TeamInk; readonly home: TeamInk }): Node[] {
  return parts.flatMap((p, i) => [...(i > 0 ? [document.createTextNode(" ")] : []), h("span", { class: "call" }, sideGlyph(p.mark, inks[p.team], SIDE_GLYPH.calls), p.text)]);
}

/**
 * A Last play line with its references on chips (DESIGN.md Report text, text.teamChip): each
 * reference's words on its team's flat slot fill, in the slot's outline color, with the tier's
 * inset ring. The words are unchanged, so the line reads the same; the chip adds no role or label.
 */
function teamChips(t: RefText, inks: { readonly away: TeamInk; readonly home: TeamInk }): (HTMLElement | string)[] {
  return textSegs(t).map((s) => {
    if (s.team === undefined) return s.text;
    const ink = inks[s.team];
    const el = h("span", { class: darkTier(ink.fill) ? "team-chip dark" : "team-chip" }, s.text);
    el.style.background = ink.fill;
    el.style.color = ink.ring;
    markRoad(el, ink.fill, ink.ring);
    return el;
  });
}

/**
 * A screen drawn under an overlay (F7m over the hub, the recap or week results): inert and hidden from
 * screen readers, with no cursor of its own (A1: the overlay's row is the one gold) and no row the
 * overlay's keys or focus could find.
 */
function inertBelow(frame: HTMLElement): HTMLElement {
  frame.setAttribute("inert", "");
  frame.setAttribute("aria-hidden", "true");
  for (const el of frame.querySelectorAll<HTMLElement>(".row-hl")) el.remove();
  for (const el of frame.querySelectorAll<HTMLElement>(".row.hl")) el.classList.remove("hl");
  for (const el of frame.querySelectorAll<HTMLElement>("[data-i]")) el.removeAttribute("data-i");
  for (const el of frame.querySelectorAll<HTMLElement>(".status")) el.classList.remove("status");
  return frame;
}

/** A conference's display name (W2), or its id. */
function conferenceNameOf(league: LeagueFacts | null, id: string): string {
  return league?.conferences.find((c) => c.id === id)?.name ?? id;
}

function ordinalRank(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

/** One line of a player's stats today. */
export function statLine(l: PlayerLine): string {
  const parts: string[] = [];
  if (l.passing !== undefined) parts.push(`${l.passing.completions}/${l.passing.attempts}, ${l.passing.yards} yds, ${l.passing.touchdowns} TD, ${l.passing.interceptions} INT`);
  if (l.rushing !== undefined) parts.push(`${l.rushing.attempts} carries, ${l.rushing.yards} yds`);
  if (l.receiving !== undefined) parts.push(`${l.receiving.catches} catches, ${l.receiving.yards} yds`);
  if (l.defense !== undefined) parts.push(`${l.defense.tackles} tackle${l.defense.tackles === 1 ? "" : "s"}, ${l.defense.sacks} sacks, ${l.defense.interceptions} INT`);
  if (l.kicking !== undefined) parts.push(`FG ${l.kicking.fieldGoalsMade}/${l.kicking.fieldGoalAttempts}, XP ${l.kicking.extraPointsMade}/${l.kicking.extraPointAttempts}`);
  if (l.punting !== undefined) parts.push(`${l.punting.punts} punts, ${l.punting.average.toFixed(1)} avg`);
  return parts.length === 0 ? "no stats" : parts.join("; ");
}

export { COLOR, type PlayResult };
