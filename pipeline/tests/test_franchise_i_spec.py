"""M4 milestone I, I5 (docs/specs/m4-franchise-core.md), written from the spec by test-writer:
"The NFL figure for SD of team win percentage is ... computed by the pipeline from nflverse
schedules, 2016-2023 only." Checks that the pipeline reads only the schedules table (no player
data), that nothing from the holdout seasons or from the schedules' player and coach columns can
reach the output, that a rerun is byte-identical, and that the committed reference file covers
exactly 2016-2023. Offline: a recording stub source, no nflverse."""

import json
from pathlib import Path

import polars as pl
import pytest

from pipeline.franchise import winpct

ROOT = Path(__file__).resolve().parents[2]

# Columns the real nflverse schedules table carries that name people. None may reach the output.
PEOPLE = {
    "home_qb_name": "Patrick Quarterback",
    "away_qb_name": "Joe Passer",
    "home_qb_id": "00-0099999",
    "away_qb_id": "00-0088888",
    "home_coach": "Andy Coachman",
    "away_coach": "Sean Headset",
    "referee": "Bill Whistle",
}


def schedule(rows: list[tuple[int, str, str, str, int | None, int | None]]) -> pl.DataFrame:
    n = len(rows)
    cols: dict[str, list] = {
        "season": [r[0] for r in rows],
        "game_type": [r[1] for r in rows],
        "home_team": [r[2] for r in rows],
        "away_team": [r[3] for r in rows],
        "home_score": [r[4] for r in rows],
        "away_score": [r[5] for r in rows],
    }
    for k, v in PEOPLE.items():
        cols[k] = [v] * n
    return pl.DataFrame(cols, schema_overrides={"home_score": pl.Int64, "away_score": pl.Int64})


class Recording:
    """A source that records every table asked for, and refuses anything but whole loads."""

    version = "0.0.0-test"

    def __init__(self, df: pl.DataFrame) -> None:
        self.df = df
        self.asked: list[str] = []

    def load_whole(self, spec) -> pl.DataFrame:
        self.asked.append(spec.key)
        return self.df

    def __getattr__(self, name: str):  # any other loader (per season, players, rosters) is a failure
        raise AssertionError(f"winpct asked the source for {name}")


def config(root: Path, first: int, last: int, never: int) -> None:
    (root / "data/game").mkdir(parents=True)
    (root / "data/game/config.json").write_text(json.dumps({"seasons": {"from": first, "to": last, "neverTrainFrom": never}}), encoding="utf-8")


def in_sample_rows() -> list[tuple[int, str, str, str, int | None, int | None]]:
    rows = []
    for s in (2022, 2023):
        rows += [
            (s, "REG", "AAA", "BBB", 24, 17),
            (s, "REG", "BBB", "CCC", 20, 20),
            (s, "REG", "CCC", "AAA", 3, 31),
            (s, "REG", "AAA", "CCC", 10, 13),
        ]
    return rows


def test_i5_reads_only_the_schedules_table(tmp_path: Path):
    config(tmp_path, 2022, 2023, 2024)
    src = Recording(schedule(in_sample_rows()))
    winpct.build(src, tmp_path)
    assert src.asked == ["schedules"]


def test_i5_no_player_coach_or_team_names_reach_the_output(tmp_path: Path):
    config(tmp_path, 2022, 2023, 2024)
    winpct.build(Recording(schedule(in_sample_rows())), tmp_path)
    text = (tmp_path / winpct.OUT).read_text(encoding="utf-8")
    for v in [*PEOPLE.values(), "AAA", "BBB", "CCC"]:
        assert v not in text, v


def test_i5_holdout_rows_cannot_change_the_figure(tmp_path: Path):
    base = tmp_path / "base"
    with_holdout = tmp_path / "with"
    config(base, 2022, 2023, 2024)
    config(with_holdout, 2022, 2023, 2024)
    extreme = [(s, "REG", "AAA", t, 70, 0) for s in (2024, 2025) for t in ("BBB", "CCC", "DDD")]
    extreme += [(s, "REG", "EEE", "AAA", 0, 70) for s in (2024, 2025)]
    a = winpct.build(Recording(schedule(in_sample_rows())), base)
    b = winpct.build(Recording(schedule(in_sample_rows() + extreme)), with_holdout)
    assert a == b
    assert a["seasons"] == [2022, 2023]
    assert (base / winpct.OUT).read_bytes() == (with_holdout / winpct.OUT).read_bytes()


def test_i5_rows_before_the_first_season_are_dropped_too(tmp_path: Path):
    a_root = tmp_path / "a"
    b_root = tmp_path / "b"
    config(a_root, 2022, 2023, 2024)
    config(b_root, 2022, 2023, 2024)
    early = [(2015, "REG", "AAA", "BBB", 50, 0), (2021, "REG", "BBB", "AAA", 50, 0)]
    a = winpct.build(Recording(schedule(in_sample_rows())), a_root)
    b = winpct.build(Recording(schedule(early + in_sample_rows())), b_root)
    assert a == b


def test_i5_a_missing_in_sample_season_is_refused(tmp_path: Path):
    config(tmp_path, 2022, 2023, 2024)
    only_2022 = [r for r in in_sample_rows() if r[0] == 2022]
    with pytest.raises(ValueError):
        winpct.build(Recording(schedule(only_2022)), tmp_path)


def test_i5_rerun_is_byte_identical(tmp_path: Path):
    config(tmp_path, 2022, 2023, 2024)
    winpct.build(Recording(schedule(in_sample_rows())), tmp_path)
    first = (tmp_path / winpct.OUT).read_bytes()
    winpct.build(Recording(schedule(list(reversed(in_sample_rows())))), tmp_path)
    assert (tmp_path / winpct.OUT).read_bytes() == first


def test_i5_committed_reference_covers_2016_to_2023_only():
    ref = json.loads((ROOT / "data/reference/nfl-win-pct.json").read_text(encoding="utf-8"))
    assert ref["seasons"] == list(range(2016, 2024))
    # 32 teams in each of 8 seasons; 256 games a season through 2020, 272 from 2021, less at most a
    # few that were never finished (the 2022 BUF-CIN game).
    assert ref["teamSeasons"] == 32 * 8
    full = 5 * 256 + 3 * 272
    assert full - 4 <= ref["games"] <= full
    assert 0.10 < ref["winPctSd"] < 0.30
    assert "schedules" in ref["source"] and "nflverse" in ref["source"]
    # Only figures: no field holds a team, player or coach.
    assert set(ref) == {"generated", "cited", "note", "source", "seasons", "teamSeasons", "games", "winPctSd", "winPctSdWithinSeason"}
