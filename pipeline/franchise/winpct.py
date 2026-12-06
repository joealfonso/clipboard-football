"""M4 milestone I, I5: the NFL's SD of team win percentage, for the franchise soak report to show
beside its own (docs/specs/m4-franchise-core.md). Reported, never a target: nothing is fitted or
tuned toward it.

    uv run --project pipeline python -m pipeline.franchise

Reads nflverse schedules through nflreadpy (one whole-table file) and keeps regular-season games
with a final score in data/game/config.json seasons.from..to (2016-2023). Every later row,
the holdout seasons 2024 and 2025 included, is dropped right after the load and never used.
A team's win percentage is (wins + ties / 2) / games, as standings count it. The SD is the sample
SD over every team-season, the soak's measure; the mean of each season's own SD is given beside it.
Team abbreviations never leave this module. Writes data/reference/nfl-win-pct.json (byte-identical
on rerun with the same cached data).
"""

from __future__ import annotations

import json
import statistics
import sys
from pathlib import Path
from typing import Any, Protocol

import polars as pl

from pipeline.caller.build import dumps, write_atomic
from pipeline.caller.load import spec
from pipeline.tables import TableSpec

REPO = Path(__file__).resolve().parents[2]
OUT = Path("data/reference/nfl-win-pct.json")


class WholeSource(Protocol):
    version: str

    def load_whole(self, spec: TableSpec) -> pl.DataFrame: ...


def _log(message: str) -> None:
    print(f"[franchise] {message}", file=sys.stderr, flush=True)


def seasons(root: Path = REPO) -> list[int]:
    cfg = json.loads((root / "data/game/config.json").read_text(encoding="utf-8"))["seasons"]
    first, last, never = int(cfg["from"]), int(cfg["to"]), int(cfg["neverTrainFrom"])
    if last >= never:
        raise ValueError(f"seasons.to {last} reaches the holdout (neverTrainFrom {never})")
    return list(range(first, last + 1))


def team_seasons(games: pl.DataFrame, keep: list[int]) -> pl.DataFrame:
    """One row per team and season: games, wins, losses, ties and win percentage."""
    reg = games.filter(
        pl.col("season").is_in(keep)
        & (pl.col("game_type") == "REG")
        & pl.col("home_score").is_not_null()
        & pl.col("away_score").is_not_null()
    ).select("season", "home_team", "away_team", "home_score", "away_score")
    margin = pl.col("home_score") - pl.col("away_score")
    home = reg.select(pl.col("season"), pl.col("home_team").alias("team"), margin.alias("m"))
    away = reg.select(pl.col("season"), pl.col("away_team").alias("team"), (-margin).alias("m"))
    rows = pl.concat([home, away])
    return (
        rows.group_by("season", "team")
        .agg(
            games=pl.len(),
            wins=(pl.col("m") > 0).sum(),
            losses=(pl.col("m") < 0).sum(),
            ties=(pl.col("m") == 0).sum(),
        )
        .with_columns(pct=(pl.col("wins") + pl.col("ties") / 2) / pl.col("games"))
        .sort("season", "team")
    )


def measure(games: pl.DataFrame, keep: list[int]) -> dict[str, Any]:
    ts = team_seasons(games, keep)
    pcts = ts["pct"].to_list()
    by_season = [statistics.stdev(g["pct"].to_list()) for _, g in ts.group_by("season", maintain_order=True)]
    found = sorted(set(ts["season"].to_list()))
    if found != keep:
        raise ValueError(f"schedules have seasons {found}, want {keep}")
    return {
        "teamSeasons": len(pcts),
        "games": int(ts["games"].sum()) // 2,
        "winPctSd": round(statistics.stdev(pcts), 6),
        "winPctSdWithinSeason": round(statistics.fmean(by_season), 6),
    }


def build(source: WholeSource, root: Path = REPO) -> dict[str, Any]:
    keep = seasons(root)
    games = source.load_whole(spec("schedules"))
    # Only the in-sample seasons survive this line; the holdout rows are never read again.
    games = games.filter(pl.col("season").is_in(keep))
    out = {
        "generated": True,
        "cited": True,
        "note": "Reported beside the franchise soak (M4 I5), never fitted or tuned toward. Regular-season games with a final score; a tie counts half a win. Sample SD over every team-season, and the mean of each season's own SD across its teams.",
        "source": f"nflverse schedules via nflreadpy {source.version} (load_schedules)",
        "seasons": keep,
        **measure(games, keep),
    }
    write_atomic(root / OUT, dumps(out))
    _log(f"wrote {OUT}: SD of team win percentage {out['winPctSd']} over {out['teamSeasons']} team-seasons")
    return out


def main(argv: list[str] | None = None) -> int:
    from pipeline import cache
    from pipeline.sources import NflreadpySource

    path = cache.cache_dir()
    try:
        cache.prepare(path)
    except cache.CacheNotWritable as e:
        print(str(e), file=sys.stderr)
        return 2
    build(NflreadpySource(path))
    return 0
