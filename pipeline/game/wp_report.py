"""docs/WP_REPORT.md: the win probability fit and its 2024-2025 holdout (docs/specs/m3-win-probability.md
WP6, WP7, WP19). Rendered only from committed files, so the same bytes come back from:

    uv run --project pipeline python -m pipeline.game.wp_report

data/game/wp.json (the model), data/game/wp.validation.json (written by `python -m pipeline.game`) and,
when present, data/game/wp.sim-diagnostic.json (written by scripts/game/wp-diagnostic.ts, which then runs
this module).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from pipeline.caller.build import write_atomic
from pipeline.caller.config import REPO

MODEL = Path("data/game/wp.json")
VALIDATION = Path("data/game/wp.validation.json")
SIM = Path("data/game/wp.sim-diagnostic.json")
TOLERANCES = Path("data/game/wp-tolerances.json")
# Distinct fits scored on the holdout seasons, the committed one included. No file records it: raise it by hand
# with each new fit that is scored (docs/DECISIONS.md, "Win probability fix round", lists them).
FITS_SCORED = 5
REPORT = Path("docs/WP_REPORT.md")

SCORE_ROWS = (
    ("model", "This model"),
    ("marginTime", "Margin and time only (baseline)"),
    ("always50", "Always 0.5"),
    ("nflfastR", "nflfastR `wp` (reference, not a target)"),
)
PHASE_ROWS = (
    ("firstHalf", "First half"),
    ("thirdQuarter", "Third quarter"),
    ("fourthEarly", "Fourth quarter, more than 5:00 left"),
    ("final5", "Final 5:00"),
    ("overtime", "Overtime (not gated)"),
)


def _f(x: float | None, d: int = 4) -> str:
    return "" if x is None else f"{x:.{d}f}"


def _bins(rows: list[dict[str, Any]], gate: dict[str, str] | None) -> list[str]:
    out = ["| Bin | Mean predicted | Actual win rate | Gap | 95% interval of gap (by game) | Snaps | Games |" + (" Gate |" if gate else ""),
           "|---|---|---|---|---|---|---|" + ("---|" if gate else "")]
    for b in rows:
        label = {"bottom1": "bottom 1% (0 to 0.01)", "top1": "top 1% (0.99 to 1)"}.get(b["bin"], b["bin"])
        interval = "" if b["gapLo"] is None else f"{_f(b['gapLo'])} to {_f(b['gapHi'])}"
        line = f"| {label} | {_f(b['predicted'])} | {_f(b['actual'])} | {_f(b['gap'])} | {interval} | {b['snaps']:,} | {b['games']:,} |"
        if gate:
            line += f" {gate.get('bin.' + b['bin'], '')} |"
        out.append(line)
    return out


def _scores(block: dict[str, Any]) -> list[str]:
    out = ["| Predictor | Brier | Log loss |", "|---|---|---|"]
    for k, label in SCORE_ROWS:
        if k in block:
            out.append(f"| {label} | {_f(block[k]['brier'])} | {_f(block[k]['logLoss'])} |")
    return out


def _phases(block: dict[str, Any]) -> list[str]:
    out = ["| Phase | Snaps | Model Brier | Baseline Brier | nflfastR Brier | Model log loss |", "|---|---|---|---|---|---|"]
    for k, label in PHASE_ROWS:
        p = block["phases"].get(k, {"snaps": 0})
        if not p["snaps"]:
            out.append(f"| {label} | 0 | | | | |")
            continue
        fr = p.get("nflfastR", {}).get("brier")
        out.append(f"| {label} | {p['snaps']:,} | {_f(p['model']['brier'])} | {_f(p['marginTime']['brier'])} | {_f(fr)} | {_f(p['model']['logLoss'])} |")
    return out


def _sim(sim: dict[str, Any] | None) -> list[str]:
    lines = ["## Sim diagnostic (not gated)", ""]
    if sim is None:
        lines += ["Not run yet. Command: `node --import ./scripts/engine/register.mjs scripts/game/wp-diagnostic.ts`.", ""]
        return lines
    lines += [
        f"The model applied to {sim['games']:,} sim games ({sim['scheme']}), at every scrimmage snap's state before the snap, "
        f"against the sim's home result. {sim['snaps']:,} snaps. Command: `{sim['command']}`. "
        "The sim's own game calibration gate is not yet passed (docs/GAME_REPORT.md), so a gap here says something about the sim, not the model. "
        "Reported, not tuned toward.",
        "",
        f"Sim home win rate {_f(sim['homeWinRate'])}, ties {_f(sim['tieRate'])}. Mean predicted home WP at the start point: {_f(sim['startWp'])}. "
        f"Brier of the model on sim snaps: {_f(sim['brier'])}.",
        "",
        "| Bin | Mean predicted | Sim home win rate | Gap | Snaps | Games |",
        "|---|---|---|---|---|---|",
    ]
    for b in sim["bins"]:
        label = {"bottom1": "bottom 1% (0 to 0.01)", "top1": "top 1% (0.99 to 1)"}.get(b["bin"], b["bin"])
        lines.append(f"| {label} | {_f(b['predicted'])} | {_f(b['actual'])} | {_f(b['gap'])} | {b['snaps']:,} | {b['games']:,} |")
    lines.append("")
    if "series" in sim:
        s = sim["series"]
        lines += [
            f"Series size over the first {s['games']:,} of these games: points per game mean {s['pointsMean']:.1f}, p5 {s['pointsP5']}, p95 {s['pointsP95']}; "
            f"JSON bytes per stored series (the franchise save's packed form, text included) mean {s['bytesMean']:,.0f}, p95 {s['bytesP95']:,}. "
            f"Build time per series (median of the run, this machine): {s['msMedian']:.2f} ms.",
            "",
        ]
    return lines


def _caveat(val: dict[str, Any], tol: dict[str, Any]) -> list[str]:
    """What the holdout result can't claim: it was looked at more than once while the features changed."""
    seasons = val["holdoutSeasons"]
    span = f"{seasons[0]}-{seasons[-1]}"
    most = tol["gate"]["binMaxGap"]
    status = {g["id"]: g["status"] for g in val["gate"]}
    wide = [b for b in val["calibration"] if status.get("bin." + b["bin"]) == "pass" and abs(b["gap"]) > most]
    lines = [
        f"- **Not a one-shot test.** {FITS_SCORED} distinct fits have been scored on {span}, this one included. Features were revised after earlier "
        "runs; each list was chosen on the training seasons only (docs/DECISIONS.md, \"Win probability fix round\"). The gate was pre-registered, the model was not.",
    ]
    if wide:
        named = "; ".join(f"{b['bin']} (gap {b['gap']:.4f}, interval {b['gapLo']:.4f} to {b['gapHi']:.4f})" for b in wide)
        lines.append(f"- Bins over the {most} gap limit that pass only because their interval contains 0: {named}.")
    lines.append(f"- Treat {span} as used for any further feature choice. The next untouched test is the {seasons[-1] + 1} season.")
    return lines


def render(model: dict[str, Any], val: dict[str, Any], sim: dict[str, Any] | None, tol: dict[str, Any]) -> str:
    gate = {g["id"]: g["status"] for g in val["gate"]}
    failed = [g for g in val["gate"] if g["status"] == "fail"]
    tr = val["scores"]["training"]
    ho = val["scores"]["holdout"]
    lines = [
        "# Win probability report",
        "",
        "Generated by `uv run --project pipeline python -m pipeline.game` (fit, holdout, this file) and re-rendered from the committed JSON by "
        "`uv run --project pipeline python -m pipeline.game.wp_report`. Do not edit by hand. Spec: docs/specs/m3-win-probability.md. "
        "Model label: mixed (docs/MODEL.md, \"Win probability\").",
        "",
        f"- Training seasons: {val['trainingSeasons'][0]}-{val['trainingSeasons'][-1]} (regular season, scrimmage snaps, season-weighted). "
        f"{model['rows']:,} training snaps.",
        f"- Holdout seasons: {', '.join(str(s) for s in val['holdoutSeasons'])}, never trained on. {ho['snaps']:,} snaps in {ho['games']:,} games.",
        f"- Gate: data/game/wp-tolerances.json, sha256 `{val['tolerancesSha256']}` (pre-registered, docs/DECISIONS.md).",
        f"- Gate result: **{'pass' if not failed else 'fail'}** ({len([g for g in val['gate'] if g['status'] == 'pass'])} pass, {len(failed)} fail, "
        f"{len([g for g in val['gate'] if g['status'].startswith('not gated')])} not gated).",
        *_caveat(val, tol),
        "",
        "## Model",
        "",
        "Logistic regression from the possessing team's view, fitted by Newton steps with an L2 weight. The home team's WP is the possessing "
        "team's when home has the ball, else 1 minus it. `late` is 1 / sqrt(tau + timeK), tau the share of regulation left (in overtime, the "
        "overtime seconds left over the regulation length).",
        "",
        "| Feature | Coefficient |",
        "|---|---|",
    ]
    lines += [f"| `{n}` | {c:.6f} |" for n, c in zip(model["features"], model["coefficients"])]
    lines += [
        "",
        f"Constants: {', '.join(f'{k} {v}' for k, v in model['constants'].items())}. Clamp {model['clamp'][0]} to {model['clamp'][1]} permille. "
        f"Opening spot (fitted mean line of the first snap of a game): {model['openingSpot']} yards from the offense's own goal.",
        "",
        f"Start point (first and 10 at the opening spot, 0 to 0, full time and timeouts, the average of home ball and away ball): "
        f"{val['startWp']['home']:.4f} for the home team at a home site, {val['startWp']['neutral']:.4f} at a neutral site.",
        "",
        "## Holdout calibration (gated)",
        "",
        "Home team WP at the snap, by predicted bin, on the holdout snaps. Bins of equal width 0.1, plus the bottom and top 1%. The interval is "
        "a bootstrap over games (each game drawn with all its snaps in the bin).",
        "",
    ]
    lines += _bins(val["calibration"], gate)
    lines += [
        "",
        "## Brier and log loss",
        "",
        "Holdout (2024-2025):",
        "",
    ]
    lines += _scores(ho)
    lines += ["", "Training seasons (the fit on its own rows):", ""]
    lines += _scores(tr)
    lines += ["", "| Gate | Value | Threshold | Status |", "|---|---|---|---|"]
    for g in val["gate"]:
        if g["id"].startswith("brier."):
            what = {"brier.vsMarginTime": "Baseline Brier minus model Brier (holdout), at least", "brier.vsTraining": "Holdout minus training Brier, absolute at most"}[g["id"]]
            lines.append(f"| {what} | {_f(g['value'])} | {g['threshold']} | {g['status']} |")
    lines += ["", "## By game phase (holdout, not gated)", ""]
    lines += _phases(ho)
    lines += ["", "## Overtime calibration (holdout, not gated)", "",
              "The fit saw 2016-2023 regular-season overtime; the sim plays the 2026 rules (docs/RULES.md Overtime). Designed use of a fitted model.", ""]
    lines += _bins(val["overtimeCalibration"], None) if val["overtimeCalibration"] else ["No overtime snaps."]
    lines += [""]
    lines += _sim(sim)
    return "\n".join(lines).rstrip("\n") + "\n"


def read(root: Path, p: Path) -> Any:
    return json.loads((root / p).read_text(encoding="utf-8"))


def render_files(root: Path = REPO) -> str:
    sim = read(root, SIM) if (root / SIM).exists() else None
    return render(read(root, MODEL), read(root, VALIDATION), sim, read(root, TOLERANCES))


def main(argv: list[str] | None = None) -> int:
    del argv
    write_atomic(REPO / REPORT, render_files(REPO))
    print(f"wrote {REPORT}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
