"""Live play spike, milestone 3: the in-sample (2016-2023) inside-run targets and the situation set
the K = 4 replay runs on, from the pipeline cache.

    uv run --project pipeline python -m pipeline.live

Writes data/live/targets.insample.json and data/live/situations.insample.json. Exits 2 when the
cache is not usable, 3 on an unmapped value. There is no flag for other seasons: the seasons come
from data/live/tolerances.json inSampleSeasons and are checked before anything is loaded, so the
2024-2025 holdout is never read here (spec, Locked decision 8).

Selection is the engine's own: the step 2 mapping (run_type(), offenseMapping.insideRun in
data/caller/config.json) through pipeline.engine's loader and training_scrimmage, so it is the
insideRun leaf pool of data/engine/baseline.scrimmage.json (regular season, no overtime, no
accepted foul). Each play's defense preset shares come from the step 2 defense caller
(pipeline.caller.shares.Caller.defense, which mirrors packages/sim/src/caller/defense.ts).
"""

from __future__ import annotations

import sys
from collections import Counter
from collections.abc import Callable
from pathlib import Path
from typing import Any

import polars as pl

from pipeline.caller.build import dumps, prepare_plays, write_atomic
from pipeline.caller.config import REPO
from pipeline.caller.fit import label_col
from pipeline.caller.frames import situation_columns, situation_of
from pipeline.caller.mapping import UnmappedValues, check_unmapped
from pipeline.caller.shares import Caller
from pipeline.engine.build import training_scrimmage
from pipeline.engine.classes import FUM_LOST, add_outcomes
from pipeline.engine.config import file_sha, load_inputs, read_json
from pipeline.engine.load import EngineSeason, Source, load_season
from pipeline.live import targets as targets_mod
from pipeline.live.targets import refuse_holdout

TOLERANCES_PATH = Path("data/live/tolerances.json")
TARGETS_PATH = Path("data/live/targets.insample.json")
SITUATIONS_PATH = Path("data/live/situations.insample.json")
FORMATIONS = ("shotgun", "underCenter", "pistol", "heavy")
BOX_BINS = ("down", "dist3", "zone3")
SHARE_DIGITS = 6
SIZE_BUDGET_BYTES = 400_000
PINNED = (
    TOLERANCES_PATH,
    Path("data/caller/config.json"),
    Path("data/caller/defense.table.json"),
    Path("data/calls/catalog.json"),
    Path("data/engine/config.json"),
)


def _log(message: str) -> None:
    print(f"[live] {message}", file=sys.stderr, flush=True)


def load(source: Source, seasons: list[int], tolerances: dict[str, Any], log: Callable[[str], None] = _log) -> list[EngineSeason]:
    """The engine's per-season load, after the holdout check (nothing is read for a refused season)."""
    refuse_holdout(seasons, tolerances)
    out = []
    for s in seasons:
        log(f"loading {s}")
        out.append(load_season(source, s, with_kickoffs=False))
    return out


def select_inside_runs(plays: pl.DataFrame, engine_cfg: dict[str, Any]) -> pl.DataFrame:
    """The engine's training inside runs, with the spike's yards: forward progress as the engine
    keeps it (touchdown and safety fixes), except a lost fumble counts at its real yards (`ty`;
    the engine's pool stores 0 there). fumble is any fumble on the play, as the engine's class."""
    runs = training_scrimmage(plays, engine_cfg).filter(pl.col("leaf") == "insideRun")
    lost = (pl.col("flags") & FUM_LOST) != 0
    return runs.with_columns(
        yards=pl.when(lost).then(pl.col("ty")).otherwise(pl.col("y")).cast(pl.Int64),
        fumble=pl.col("cls") == "fumble",
        lost=lost,
        down=pl.col("down").cast(pl.Int64),
        distance=pl.col("ydstogo").cast(pl.Int64),
        yardLine100=pl.col("yardline_100").cast(pl.Int64),
    )


def formation_counts(runs: pl.DataFrame) -> dict[str, int]:
    """Plays per mapped formation; `empty` and `unknown` (no mapped formation) are the drops."""
    c = Counter("unknown" if f is None else f for f in runs["formation"].to_list())
    out = {f: c.get(f, 0) for f in FORMATIONS}
    out["empty"] = c.get("empty", 0)
    out["unknown"] = c.get("unknown", 0)
    other = sorted(set(c) - set(out))
    if other:
        raise ValueError(f"formation values the spike does not know: {other}")
    return out


def defense_shares(runs: pl.DataFrame, caller: Caller) -> list[tuple[float, ...]]:
    """The step 2 defense caller's preset shares for each play's situation, in its preset order."""
    cols = situation_columns(runs.columns)
    cache: dict[tuple[Any, ...], tuple[float, ...]] = {}
    out = []
    for row in runs.select(cols).iter_rows(named=True):
        key = tuple(row[c] for c in cols)
        got = cache.get(key)
        if got is None:
            leaves, _, _ = caller.defense(situation_of(row))
            got = tuple(round(x["p"], SHARE_DIGITS) for x in leaves)
            cache[key] = got
        out.append(got)
    return out


def situation_set(runs: pl.DataFrame, caller: Caller, presets: list[str], counts: dict[str, int], hashes: dict[str, str], seasons: list[int]) -> dict[str, Any]:
    """One row per distinct (yard line, down, distance, formation): the four values, then a
    (shares index, play count) pair for each distinct preset share vector its plays have. Grouping
    the pairs under one situation keeps the file near 325 KB instead of 580 KB as one row per pair.
    Share vectors are stored once and referenced by index; everything is sorted, so the file is
    deterministic."""
    kept = runs.filter(pl.col("formation").is_in(list(FORMATIONS)))
    shares = defense_shares(kept, caller)
    vectors = sorted(set(shares))
    index = {v: i for i, v in enumerate(vectors)}
    fidx = {f: i for i, f in enumerate(FORMATIONS)}
    pairs: Counter[tuple[int, int, int, int, int]] = Counter()
    for (yl, d, dist, f), s in zip(kept.select("yardLine100", "down", "distance", "formation").iter_rows(), shares):
        pairs[(int(yl), int(d), int(dist), fidx[f], index[s])] += 1
    rows: dict[tuple[int, int, int, int], list[int]] = {}
    for (*sit, i), n in sorted(pairs.items()):
        rows.setdefault(tuple(sit), []).extend([i, n])  # type: ignore[arg-type]
    return {
        "version": 0,
        "spikeOnly": True,
        "generated": True,
        "label": "fitted",
        "note": (
            "Live play spike, milestone 3: the in-sample situation set for the K = 4 replay (spec, Realism targets). "
            "One row per distinct situation over the real inside runs in `seasons` whose formation maps to one of "
            "`formations`: [yardLine100, down, distance, formation index, then one (shares index, count) pair per "
            "distinct defense share vector], count being the number of real plays. "
            "shares[i] are the step 2 defense caller's preset shares for the play's situation, in `presets` order, "
            f"rounded to {SHARE_DIGITS} decimals (normalize by their sum before drawing). Empty and unknown formations "
            "are dropped and counted in `dropped`. Built by `python -m pipeline.live`; never holds a holdout season."
        ),
        "seasons": seasons,
        "plays": kept.height,
        "dropped": {"empty": counts["empty"], "unknown": counts["unknown"]},
        "formations": list(FORMATIONS),
        "presets": presets,
        "columns": ["yardLine100", "down", "distance", "formation", "shares", "count", "shares", "count", "..."],
        "hashes": hashes,
        "shares": [list(v) for v in vectors],
        "rows": [[*k, *v] for k, v in sorted(rows.items())],
    }


def targets_file(runs: pl.DataFrame, tolerances: dict[str, Any], counts: dict[str, int], hashes: dict[str, str], seasons: list[int]) -> dict[str, Any]:
    kept = runs.filter(pl.col("formation").is_in(list(FORMATIONS)))
    every = targets_mod.compute(runs, tolerances)
    box_cols = [label_col(d) for d in BOX_BINS]
    return {
        "version": 0,
        "spikeOnly": True,
        "generated": True,
        "label": "fitted",
        "note": (
            "Live play spike, milestone 3: the realism targets (spec, Realism targets and tolerances) from real inside "
            "runs in `seasons`, unweighted, one count per real play (lead 2026-12-18; the engine's step 4 in-sample "
            "numbers are season-weighted). `targets` covers the plays the replay runs (the situation set: shotgun, "
            "underCenter, pistol and heavy); `allInsideRuns` adds the dropped Empty and unknown-formation plays, for "
            "comparison with the engine's insideRun pool. Yards are forward progress, a lost fumble at its real yards. "
            "Shares are fractions (0 to 1); ci95 is a Wilson interval for shares, normal for means, order statistics for "
            "the median, and a large-sample interval for the SD. defendersInBox splits real yards by box count within "
            "the caller's down x dist3 x zone3 bins for K7 (milestone 4). Built by `python -m pipeline.live`."
        ),
        "seasons": seasons,
        "formations": counts,
        "hashes": hashes,
        "targets": targets_mod.compute(kept, tolerances),
        "allInsideRuns": {k: every[k] for k in ("n", "meanYards", "stuffedShare", "fumbleRate")},
        "defendersInBox": targets_mod.box_split(kept, tolerances, box_cols),
    }


def build(source: Source, root: Path = REPO, log: Callable[[str], None] = _log) -> int:
    tolerances = read_json(root, TOLERANCES_PATH)
    seasons = targets_mod.in_sample_seasons(tolerances)
    inputs = load_inputs(root)
    tables = {side: read_json(root, Path(f"data/caller/{side}.table.json")) for side in ("offense", "defense")}
    caller = Caller(inputs.catalog, inputs.caller_config, tables["offense"], tables["defense"])
    presets: list[str] = tables["defense"]["factors"]["dTry"]["targets"]

    seasons_data = load(source, seasons, tolerances, log)
    observed: dict[str, Counter[str]] = {k: Counter() for k in ("offense_formation", "defense_coverage_type", "defense_man_zone_type", "personnel token")}
    for sd in seasons_data:
        observed["offense_formation"].update(sd.caller.formation_values)
        observed["defense_coverage_type"].update(sd.caller.coverage_values)
        observed["defense_man_zone_type"].update(sd.caller.man_zone_values)
        observed["personnel token"].update(sd.caller.personnel_tokens)
    try:
        check_unmapped(observed, inputs.caller_config)
    except UnmappedValues as e:
        print(str(e), file=sys.stderr)
        return 3

    log("mapping and selecting inside runs")
    plays = add_outcomes(prepare_plays([sd.caller for sd in seasons_data], inputs.caller_config), inputs.config)
    runs = select_inside_runs(plays, inputs.config)
    refuse_holdout(runs["season"].unique().to_list(), tolerances)
    counts = formation_counts(runs)
    log(f"{runs.height:,} inside runs; formations {counts}")
    hashes = {p.as_posix(): file_sha((root / p).read_bytes()) for p in PINNED}

    log("targets")
    tf = targets_file(runs, tolerances, counts, hashes, seasons)
    log("situation set (defense caller shares)")
    sf = situation_set(runs, caller, presets, counts, hashes, seasons)
    for path, obj in ((TARGETS_PATH, tf), (SITUATIONS_PATH, sf)):
        text = dumps(obj)
        if path == SITUATIONS_PATH and len(text.encode()) > SIZE_BUDGET_BYTES:
            print(f"{path} is {len(text.encode()):,} bytes, over the {SIZE_BUDGET_BYTES:,} budget", file=sys.stderr)
            return 1
        write_atomic(root / path, text)
        log(f"wrote {path} ({(root / path).stat().st_size:,} bytes)")
    return 0


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if args:
        print(f"pipeline.live takes no arguments (got {args}); its seasons come from {TOLERANCES_PATH}", file=sys.stderr)
        return 2
    from pipeline import cache

    path = cache.cache_dir()
    try:
        cache.prepare(path)
    except cache.CacheNotWritable as e:
        print(str(e), file=sys.stderr)
        return 2
    from pipeline.sources import NflreadpySource

    return build(NflreadpySource(path))
