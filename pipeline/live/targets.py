"""The live spike's realism targets from real inside runs (spec, "Realism targets and tolerances").

Pure functions over a play frame with one row per real play: season, yards (forward progress, a
lost fumble at its real yards), fumble, lost, down, distance, yardLine100. Every play counts once
(unweighted, lead 2026-12-18). Bins, slices, the stuffed line and the tail rule come from
data/live/tolerances.json, so this file and the TypeScript scorer read one definition.

Holdout seasons never reach a metric: every entry point checks the frame's seasons first and
raises HoldoutRefused (spec, Locked decision 8; the holdout is scored once, in milestone 4).
"""

from __future__ import annotations

import math
from collections.abc import Iterable
from typing import Any

import polars as pl

from pipeline.caller.validate import wilson

Z95 = 1.959963984540054
OPS = {"le": lambda c, v: c <= v, "ge": lambda c, v: c >= v, "eq": lambda c, v: c == v}


class HoldoutRefused(Exception):
    """A season outside the in-sample range (or a holdout season) was asked for."""


def in_sample_seasons(tolerances: dict[str, Any]) -> list[int]:
    lo, hi = tolerances["inSampleSeasons"]
    return list(range(lo, hi + 1))


def refuse_holdout(seasons: Iterable[int], tolerances: dict[str, Any]) -> None:
    """Raises unless every season is in-sample. Called before anything is loaded or computed."""
    allowed = set(in_sample_seasons(tolerances))
    holdout = set(tolerances["validationSeasons"])
    bad = sorted({int(s) for s in seasons if int(s) not in allowed or int(s) in holdout})
    if bad:
        raise HoldoutRefused(
            f"pipeline.live computes in-sample targets only ({min(allowed)}-{max(allowed)}); refused seasons {bad}. "
            "The 2024-2025 holdout is scored once, in milestone 4."
        )


def _round(x: float | None, nd: int = 6) -> float | None:
    return None if x is None else round(float(x), nd)


def _share(hits: int, n: int) -> dict[str, Any]:
    ci = wilson(hits, n)
    return {"value": _round(hits / n if n else None), "hits": hits, "n": n, "ci95": None if ci is None else [_round(ci[0]), _round(ci[1])]}


def _mean(y: list[int]) -> dict[str, Any]:
    n = len(y)
    if n == 0:
        return {"value": None, "n": 0, "ci95": None}
    m = sum(y) / n
    var = sum((v - m) ** 2 for v in y) / (n - 1) if n > 1 else 0.0
    half = Z95 * math.sqrt(var / n)
    return {"value": _round(m), "n": n, "ci95": [_round(m - half), _round(m + half)]}


def _median(y: list[int]) -> dict[str, Any]:
    """Median, and its distribution-free 95% interval from order statistics (ranks n/2 -+ 1.96 sqrt(n)/2)."""
    n = len(y)
    if n == 0:
        return {"value": None, "n": 0, "ci95": None}
    s = sorted(y)
    med = s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2
    k = Z95 * math.sqrt(n) / 2
    lo = max(0, math.floor(n / 2 - k) - 1)
    hi = min(n - 1, math.ceil(n / 2 + k) - 1)
    return {"value": _round(med), "n": n, "ci95": [float(s[lo]), float(s[hi])]}


def _sd(y: list[int]) -> dict[str, Any]:
    """Sample SD (n - 1), with a large-sample 95% interval that does not assume normal yards:
    Var(s^2) ~ (m4 - s^4) / n, then the delta method for s."""
    n = len(y)
    if n < 2:
        return {"value": None, "n": n, "ci95": None}
    m = sum(y) / n
    var = sum((v - m) ** 2 for v in y) / (n - 1)
    sd = math.sqrt(var)
    m4 = sum((v - m) ** 4 for v in y) / n
    se = math.sqrt(max(0.0, m4 - var * var) / n) / (2 * sd) if sd > 0 else 0.0
    return {"value": _round(sd), "n": n, "ci95": [_round(sd - Z95 * se), _round(sd + Z95 * se)]}


def in_bin(y: int, b: dict[str, Any]) -> bool:
    return (b["min"] is None or y >= b["min"]) and (b["max"] is None or y <= b["max"])


def bin_shares(y: list[int], bins: list[dict[str, Any]]) -> list[dict[str, Any]]:
    n = len(y)
    out = []
    for b in bins:
        hits = sum(1 for v in y if in_bin(v, b))
        out.append({"id": b["id"], "min": b["min"], "max": b["max"], "hits": hits, "share": _round(hits / n if n else None)})
    if n and sum(o["hits"] for o in out) != n:
        raise ValueError("the bins do not cover every play exactly once")
    return out


def tail(y: list[int], rule: dict[str, Any]) -> dict[str, Any]:
    """The real 40+ share, its Wilson 95% interval, and that interval widened `widen` times about
    the share (each side's distance doubled for widen 2; lead 2026-12-18), plus the longest play."""
    n = len(y)
    hits = sum(1 for v in y if v >= rule["atLeast"])
    p = hits / n if n else 0.0
    ci = wilson(hits, n)
    w = rule["widen"]
    widened = None if ci is None else [_round(max(0.0, p - w * (p - ci[0]))), _round(min(1.0, p + w * (ci[1] - p)))]
    return {
        "atLeast": rule["atLeast"],
        "share": _share(hits, n),
        "widened95": widened,
        "longest": max(y) if y else None,
    }


def basic(y: list[int], fumble: list[bool], stuffed_at_most: int) -> dict[str, Any]:
    n = len(y)
    return {
        "meanYards": _mean(y),
        "medianYards": _median(y),
        "stuffedShare": _share(sum(1 for v in y if v <= stuffed_at_most), n),
        "share10Plus": _share(sum(1 for v in y if v >= 10), n),
        "share20Plus": _share(sum(1 for v in y if v >= 20), n),
        "fumbleRate": _share(sum(1 for f in fumble if f), n),
        "yardsSd": _sd(y),
    }


def compute(plays: pl.DataFrame, tolerances: dict[str, Any]) -> dict[str, Any]:
    """Every metric in the tolerance table, with n and a 95% interval where one is defined."""
    refuse_holdout(plays["season"].unique().to_list(), tolerances)
    y = [int(v) for v in plays["yards"].to_list()]
    fum = [bool(v) for v in plays["fumble"].to_list()]
    lost = [bool(v) for v in plays["lost"].to_list()]
    stuffed = int(tolerances["stuffedAtMost"])
    out: dict[str, Any] = {"n": len(y), **basic(y, fum, stuffed)}
    nf = sum(fum)
    out["fumbleLostShare"] = _share(sum(1 for f, lo in zip(fum, lost) if f and lo), nf)
    out["bins"] = bin_shares(y, tolerances["bins"])
    out["tail"] = tail(y, tolerances["tail"])
    slices = {}
    for s in tolerances["slices"]:
        f = plays.filter(OPS[s["op"]](pl.col(s["field"]), s["value"]))
        sy = [int(v) for v in f["yards"].to_list()]
        slices[s["id"]] = {
            "n": len(sy),
            "meanYards": _mean(sy),
            "stuffedShare": _share(sum(1 for v in sy if v <= stuffed), len(sy)),
        }
    out["slices"] = slices
    return out


def box_split(plays: pl.DataFrame, tolerances: dict[str, Any], bin_cols: list[str]) -> dict[str, Any]:
    """Real yards by `defenders_in_box` within situation bins, for K7 (milestone 4): per bin and box
    count, n, mean, stuffed share and 4-9 yard share. Plays without the field are counted apart.
    `eightVsSix` pools the within-bin differences (8 minus 6), each bin weighted by its smaller arm."""
    refuse_holdout(plays["season"].unique().to_list(), tolerances)
    stuffed = int(tolerances["stuffedAtMost"])
    known = plays.filter(pl.col("defenders_in_box").is_not_null())
    rows: list[dict[str, Any]] = []
    cells: dict[tuple[Any, ...], dict[int, dict[str, Any]]] = {}
    keys = known.select(bin_cols).unique().sort(bin_cols, nulls_last=True).iter_rows()
    for key in keys:
        cond = pl.lit(True)
        for c, v in zip(bin_cols, key):
            cond = cond & (pl.col(c) == v)
        f = known.filter(cond)
        for box in sorted({int(b) for b in f["defenders_in_box"].to_list()}):
            y = [int(v) for v in f.filter(pl.col("defenders_in_box") == box)["yards"].to_list()]
            n = len(y)
            cell = {
                "n": n,
                "mean": _round(sum(y) / n),
                "stuffed": _round(sum(1 for v in y if v <= stuffed) / n),
                "r4to9": _round(sum(1 for v in y if 4 <= v <= 9) / n),
            }
            rows.append({**dict(zip(bin_cols, key)), "box": box, **cell})
            cells.setdefault(tuple(key), {})[box] = cell
    diff = {"weight": 0.0, "stuffed": 0.0, "r4to9": 0.0, "mean": 0.0}
    for arms in cells.values():
        if 6 in arms and 8 in arms:
            w = float(min(arms[6]["n"], arms[8]["n"]))
            diff["weight"] += w
            for k in ("stuffed", "r4to9", "mean"):
                diff[k] += w * (arms[8][k] - arms[6][k])
    pooled = None
    if diff["weight"] > 0:
        pooled = {k: _round(diff[k] / diff["weight"]) for k in ("stuffed", "r4to9", "mean")}
        pooled["weight"] = int(diff["weight"])
    return {
        "bins": [c.removeprefix("b_") for c in bin_cols],
        "n": known.height,
        "missing": plays.height - known.height,
        "cells": rows,
        "eightVsSix": pooled,
    }
