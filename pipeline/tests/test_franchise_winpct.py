"""M4 milestone I, I5: the NFL win-percentage SD reads only 2016-2023 regular seasons, counts a
tie as half a win, and is the sample SD over team-seasons. Offline: a stub source, no nflverse."""

import json
import statistics
from pathlib import Path

import polars as pl
import pytest

from pipeline.franchise import winpct

ROOT = Path(__file__).resolve().parents[2]


def games(rows: list[tuple[int, str, str, str, int | None, int | None]]) -> pl.DataFrame:
    return pl.DataFrame(
        {
            "season": [r[0] for r in rows],
            "game_type": [r[1] for r in rows],
            "home_team": [r[2] for r in rows],
            "away_team": [r[3] for r in rows],
            "home_score": [r[4] for r in rows],
            "away_score": [r[5] for r in rows],
        },
        schema={"season": pl.Int64, "game_type": pl.String, "home_team": pl.String, "away_team": pl.String, "home_score": pl.Int64, "away_score": pl.Int64},
    )


class Stub:
    version = "9.9.9"

    def __init__(self, df: pl.DataFrame) -> None:
        self.df = df

    def load_whole(self, spec: object) -> pl.DataFrame:
        return self.df


def test_seasons_are_the_in_sample_ones():
    assert winpct.seasons(ROOT) == list(range(2016, 2024))


def test_win_percentage_counts_a_tie_as_half_and_drops_other_rows():
    df = games([
        (2016, "REG", "A", "B", 20, 10),
        (2016, "REG", "B", "C", 14, 14),
        (2016, "REG", "C", "A", 3, 7),
        (2016, "WC", "A", "C", 0, 50),  # postseason: dropped
        (2016, "REG", "A", "C", None, None),  # not played: dropped
        (2024, "REG", "C", "A", 99, 0),  # holdout: dropped
    ])
    ts = winpct.team_seasons(df, [2016])
    got = {r["team"]: (r["games"], r["wins"], r["losses"], r["ties"], r["pct"]) for r in ts.iter_rows(named=True)}
    assert got == {"A": (2, 2, 0, 0, 1.0), "B": (2, 0, 1, 1, 0.25), "C": (2, 0, 1, 1, 0.25)}
    m = winpct.measure(df, [2016])
    assert m["teamSeasons"] == 3
    assert m["games"] == 3
    assert m["winPctSd"] == round(statistics.stdev([1.0, 0.25, 0.25]), 6)


def test_build_never_keeps_holdout_rows(tmp_path: Path):
    (tmp_path / "data/game").mkdir(parents=True)
    (tmp_path / "data/game/config.json").write_text(json.dumps({"seasons": {"from": 2022, "to": 2023, "neverTrainFrom": 2024}}), encoding="utf-8")
    rows = []
    for s in (2022, 2023, 2024, 2025):
        rows += [(s, "REG", "A", "B", 10, 0), (s, "REG", "B", "A", 10, 0), (s, "REG", "A", "B", 10 if s < 2024 else 0, 0 if s < 2024 else 10)]
    out = winpct.build(Stub(games(rows)), tmp_path)
    assert out["seasons"] == [2022, 2023]
    assert out["teamSeasons"] == 4
    written = json.loads((tmp_path / winpct.OUT).read_text(encoding="utf-8"))
    assert written == out
    assert set(written) == {"generated", "cited", "note", "source", "seasons", "teamSeasons", "games", "winPctSd", "winPctSdWithinSeason"}


def test_seasons_reaching_the_holdout_are_refused(tmp_path: Path):
    (tmp_path / "data/game").mkdir(parents=True)
    (tmp_path / "data/game/config.json").write_text(json.dumps({"seasons": {"from": 2016, "to": 2024, "neverTrainFrom": 2024}}), encoding="utf-8")
    with pytest.raises(ValueError):
        winpct.seasons(tmp_path)
