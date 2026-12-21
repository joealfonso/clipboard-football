// M3 win probability: each point's play line, as the game log writes it. The game log's line for a
// play is `playResultText` (ui/text.ts, read by app.ts's log), so the worker hands that to the sim's
// series builder (packages/sim/src/wp), which imports no UI text. Pure: no DOM.

import type { GameData, WpModel } from "@clipboard-football/shared";
import type { Describe, WinProbabilityKit, WpGame } from "@clipboard-football/sim";
import { catalogLabels, playResultText, type PlayerText, type TextCtx } from "../ui/text";

/** The labels the app's text reads (app.ts on `ready`): why.json labels, catalog labels, "Short pass" for pass calls. */
export function textLabels(data: GameData): Record<string, string> {
  const labels: Record<string, string> = { ...data.engine.why.labels, ...catalogLabels(data.engine.caller.catalog) };
  for (const s of data.engine.caller.catalog.screens) if (s.id === "offense.pass") for (const c of s.choices) labels[c.id] = `${c.label} pass`;
  return labels;
}

/**
 * The play-text maker for one game. Yard lines read from the user's side ("OWN 30", as his game log
 * does); a game with no human team names the team whose half it is ("the Otters 30").
 */
export function describerFor(data: GameData): (game: WpGame) => Describe {
  const labels = textLabels(data);
  const rules = data.engine.rules;
  return (game) => {
    const players = new Map<string, PlayerText>();
    for (const team of ["home", "away"] as const) for (const p of game.setup[team].pool.players) players.set(p.id, { name: p.name, number: p.number, team });
    const ctx: TextCtx = {
      human: game.userSide ?? "home",
      teams: { home: game.teams.home, away: game.teams.away },
      players,
      labels,
      regulationPeriods: rules.game.regulationPeriods,
      endZoneYards: rules.field.endZoneYards,
      yardLinesByTeam: game.userSide === null,
    };
    return (ev) => playResultText(ev, ctx);
  };
}

/** The franchise's win probability kit, or null when wp.json did not load. */
export function wpKit(data: GameData, model: WpModel | null): WinProbabilityKit | null {
  return model === null ? null : { model, describer: describerFor(data) };
}

