"""Live play spike, milestone 3 (pipeline.live): the inside-run selection, the target metrics on a
small fixture, the situation set, the holdout refusal, and the committed files' consistency."""

from __future__ import annotations

import json
from typing import Any

import polars as pl
import pytest

from pipeline.caller.config import REPO
from pipeline.engine.classes import add_outcomes
from pipeline.live import build, targets
from pipeline.live.targets import HoldoutRefused


def tol() -> dict[str, Any]:
    return json.loads((REPO / "data/live/tolerances.json").read_text())


def engine_cfg() -> dict[str, Any]:
    return json.loads((REPO / "data/engine/config.json").read_text())


ROW: dict[str, Any] = {
    "season": 2020, "phase": "scrimmage", "call": "run", "leaf": "insideRun", "yardline_100": 60.0, "down": 1.0, "ydstogo": 10.0,
    "formation": "shotgun", "has_accepted_foul": False,
    "yards_gained": 4.0, "complete_pass": 0.0, "incomplete_pass": 0.0, "interception": 0.0, "sack": 0.0,
    "qb_scramble": 0.0, "fumble": 0.0, "fumble_lost": 0.0, "fumble_out_of_bounds": 0.0, "fumble_recovery_1_yards": 0.0,
    "return_yards": 0.0, "return_touchdown": 0.0, "safety": 0.0, "out_of_bounds": 0.0, "air_yards": None,
    "two_point_conv_result": None, "td_offense": False, "td_defense": False, "recovered_by_offense": False,
    "desc_sacked": False, "desc_intercepted": False, "desc_incomplete": False,
}


def mapped(*rows: dict[str, Any]) -> pl.DataFrame:
    return add_outcomes(pl.DataFrame([{**ROW, **r} for r in rows], infer_schema_length=None), engine_cfg())


# ---------------------------------------------------------------- selection


def test_selection_keeps_only_training_inside_runs_without_an_accepted_foul() -> None:
    f = mapped(
        {"yards_gained": 3.0},
        {"yards_gained": 5.0, "leaf": "outsideRun"},
        {"yards_gained": 6.0, "leaf": "qbSneak"},
        {"yards_gained": 7.0, "has_accepted_foul": True},
        {"yards_gained": 8.0, "season": 2015},
        {"yards_gained": 9.0, "season": 2024},
        {"yards_gained": 2.0, "phase": "try"},
        {"yards_gained": 11.0, "season": 2016},
        {"yards_gained": 12.0, "season": 2023},
    )
    out = build.select_inside_runs(f, engine_cfg())
    assert out["yards"].to_list() == [3, 11, 12]
    assert set(out["season"].to_list()) <= set(range(2016, 2024))


def test_a_lost_fumble_counts_at_its_real_yards_and_every_fumble_counts() -> None:
    f = mapped(
        {"yards_gained": 4.0, "fumble": 1.0, "fumble_lost": 1.0},
        {"yards_gained": -1.0, "fumble": 1.0, "fumble_lost": 0.0, "recovered_by_offense": True},
        {"yards_gained": 6.0},
    )
    out = build.select_inside_runs(f, engine_cfg())
    # The engine's pool keeps 0 yards for the lost fumble; the spike counts it at 4.
    assert f["y"].to_list()[0] == 0
    assert out["yards"].to_list() == [4, -1, 6]
    assert out["fumble"].to_list() == [True, True, False]
    assert out["lost"].to_list() == [True, False, False]


def test_touchdown_and_safety_yards_follow_the_engine() -> None:
    f = mapped(
        {"yards_gained": 3.0, "yardline_100": 3.0, "td_offense": True},
        {"yards_gained": -1.0, "yardline_100": 99.0, "safety": 1.0},
    )
    assert build.select_inside_runs(f, engine_cfg())["yards"].to_list() == [3, -1]


def test_formation_counts_split_empty_and_unknown() -> None:
    f = mapped({"formation": "shotgun"}, {"formation": "heavy"}, {"formation": "empty"}, {"formation": None}, {"formation": None})
    counts = build.formation_counts(build.select_inside_runs(f, engine_cfg()))
    assert counts == {"shotgun": 1, "underCenter": 0, "pistol": 0, "heavy": 1, "empty": 1, "unknown": 2}
    with pytest.raises(ValueError):
        build.formation_counts(pl.DataFrame({"formation": ["wishbone"]}))


# ---------------------------------------------------------------- metrics


def fixture() -> pl.DataFrame:
    y = [-2, 0, 0, 1, 3, 3, 5, 10, 20, 45]
    return pl.DataFrame(
        {
            "season": [2020] * 10,
            "yards": y,
            "fumble": [False, True, False, False, False, False, False, False, False, False],
            "lost": [False, True, False, False, False, False, False, False, False, False],
            "down": [1, 1, 3, 3, 1, 2, 2, 1, 1, 1],
            "distance": [10, 10, 1, 2, 10, 5, 5, 10, 10, 10],
            "yardLine100": [80, 75, 5, 3, 50, 40, 40, 70, 60, 90],
            "defenders_in_box": [6, 8, 8, 8, 6, 6, 7, 6, 6, None],
            "b_down": ["1", "1", "3", "3", "1", "2", "2", "1", "1", "1"],
        }
    )


def test_metrics_on_a_small_fixture() -> None:
    out = targets.compute(fixture(), tol())
    assert out["n"] == 10
    assert out["meanYards"]["value"] == pytest.approx(8.5)
    assert out["medianYards"]["value"] == 3.0
    assert out["stuffedShare"]["hits"] == 3  # -2, 0, 0
    assert out["share10Plus"]["hits"] == 3
    assert out["share20Plus"]["hits"] == 2
    assert out["fumbleRate"]["hits"] == 1
    assert out["fumbleLostShare"]["hits"] == 1 and out["fumbleLostShare"]["n"] == 1
    sd = pl.Series([-2, 0, 0, 1, 3, 3, 5, 10, 20, 45]).std()
    assert out["yardsSd"]["value"] == pytest.approx(sd, abs=1e-6)
    hits = {b["id"]: b["hits"] for b in out["bins"]}
    assert hits["le-1"] == 1 and hits["0"] == 2 and hits["1"] == 1 and hits["3"] == 2 and hits["5"] == 1
    assert hits["10"] == 1 and hits["11-19"] == 0 and hits["20-39"] == 1 and hits["40+"] == 1
    assert sum(hits.values()) == 10
    assert out["tail"]["share"]["hits"] == 1 and out["tail"]["longest"] == 45
    s = out["slices"]
    assert s["shortYardage"]["n"] == 2 and s["shortYardage"]["meanYards"]["value"] == pytest.approx(0.5)
    assert s["redZone"]["n"] == 2 and s["redZone"]["stuffedShare"]["hits"] == 1
    assert s["ownTerritory"]["n"] == 4  # 80, 75, 70, 90
    assert s["firstDown"]["n"] == 6


def test_every_interval_contains_its_value() -> None:
    out = targets.compute(fixture(), tol())
    for k in ("meanYards", "medianYards", "stuffedShare", "share10Plus", "share20Plus", "fumbleRate", "yardsSd"):
        lo, hi = out[k]["ci95"]
        assert lo <= out[k]["value"] <= hi, k


def test_tail_interval_is_wilson_widened_about_the_share() -> None:
    y = [0] * 950 + [45] * 50
    t = targets.tail(y, {"atLeast": 40, "widen": 2})
    p = 0.05
    lo, hi = t["share"]["ci95"]
    assert t["widened95"][0] == pytest.approx(p - 2 * (p - lo), abs=5e-6)  # both sides rounded to 6 decimals
    assert t["widened95"][1] == pytest.approx(p + 2 * (hi - p), abs=5e-6)


def test_bins_must_cover_every_play() -> None:
    with pytest.raises(ValueError):
        targets.bin_shares([5, 50], [{"id": "a", "min": None, "max": 10}])


def test_box_split_pools_eight_against_six_within_bins() -> None:
    out = targets.box_split(fixture(), tol(), ["b_down"])
    assert out["missing"] == 1 and out["n"] == 9
    # Only bin down 1 has both arms: box 6 yards -2, 3, 10, 20 (mean 7.75), box 8 yards 0 (mean 0).
    assert out["eightVsSix"]["mean"] == pytest.approx(-7.75)
    assert out["eightVsSix"]["weight"] == 1


# ---------------------------------------------------------------- situation set


class StubCaller:
    def defense(self, sit: dict[str, Any]) -> tuple[list[dict[str, Any]], dict[str, Any], dict[str, float]]:
        run_stuff = 1.0 if sit["down"] == 3 else 0.0
        return [{"call": "baseCover3", "p": 1.0 - run_stuff}, {"call": "runStuff", "p": run_stuff}], {}, {}


def test_situation_set_groups_rows_and_drops_empty_and_unknown() -> None:
    f = mapped(
        {"yardline_100": 75.0, "down": 1.0, "ydstogo": 10.0},
        {"yardline_100": 75.0, "down": 1.0, "ydstogo": 10.0},
        {"yardline_100": 75.0, "down": 1.0, "ydstogo": 10.0, "formation": "heavy"},
        {"yardline_100": 2.0, "down": 3.0, "ydstogo": 2.0, "formation": "underCenter"},
        {"formation": "empty"},
        {"formation": None},
    )
    runs = build.select_inside_runs(f, engine_cfg())
    counts = build.formation_counts(runs)
    s = build.situation_set(runs, StubCaller(), ["baseCover3", "runStuff"], counts, {}, [2016, 2023])  # type: ignore[arg-type]
    assert s["plays"] == 4 and s["dropped"] == {"empty": 1, "unknown": 1}
    assert s["shares"] == [[0.0, 1.0], [1.0, 0.0]]
    # formation index: shotgun 0, underCenter 1, pistol 2, heavy 3.
    assert s["rows"] == [[2, 3, 2, 1, 0, 1], [75, 1, 10, 0, 1, 2], [75, 1, 10, 3, 1, 1]]
    assert sum(sum(r[5::2]) for r in s["rows"]) == s["plays"]
    again = build.situation_set(runs, StubCaller(), ["baseCover3", "runStuff"], counts, {}, [2016, 2023])  # type: ignore[arg-type]
    assert again == s


# ---------------------------------------------------------------- holdout refusal


@pytest.mark.parametrize("seasons", [[2024], [2025], [2023, 2024], [2015], [2016, 2026]])
def test_refuses_any_season_outside_the_in_sample_range(seasons: list[int]) -> None:
    with pytest.raises(HoldoutRefused):
        targets.refuse_holdout(seasons, tol())


def test_in_sample_seasons_come_from_the_tolerances() -> None:
    assert targets.in_sample_seasons(tol()) == list(range(2016, 2024))
    targets.refuse_holdout(range(2016, 2024), tol())


class ExplodingSource:
    def __init__(self) -> None:
        self.calls: list[Any] = []

    def load_season(self, spec: Any, season: int) -> pl.DataFrame:
        self.calls.append((spec, season))
        raise AssertionError("nothing may be loaded for a refused season")


def test_load_refuses_the_holdout_before_reading_anything() -> None:
    src = ExplodingSource()
    with pytest.raises(HoldoutRefused):
        build.load(src, [2023, 2024], tol(), log=lambda m: None)  # type: ignore[arg-type]
    assert src.calls == []


def test_metrics_refuse_a_frame_holding_a_holdout_play() -> None:
    f = fixture().with_columns(season=pl.Series([2020] * 9 + [2024]))
    with pytest.raises(HoldoutRefused):
        targets.compute(f, tol())
    with pytest.raises(HoldoutRefused):
        targets.box_split(f, tol(), ["b_down"])


def test_the_command_takes_no_season_arguments() -> None:
    assert build.main(["--seasons", "2024"]) == 2


# ---------------------------------------------------------------- committed files


def test_committed_files_agree_and_hold_no_holdout_season() -> None:
    t = json.loads((REPO / build.TARGETS_PATH).read_text())
    s = json.loads((REPO / build.SITUATIONS_PATH).read_text())
    assert t["seasons"] == s["seasons"] == list(range(2016, 2024))
    assert s["plays"] == t["targets"]["n"] == sum(sum(r[5::2]) for r in s["rows"])
    f = t["formations"]
    assert s["plays"] == sum(f[k] for k in build.FORMATIONS)
    assert t["allInsideRuns"]["n"] == s["plays"] + f["empty"] + f["unknown"]
    assert s["dropped"] == {"empty": f["empty"], "unknown": f["unknown"]}
    assert all(len(v) == len(s["presets"]) for v in s["shares"])
    assert all(0 <= r[3] < len(s["formations"]) and all(0 <= i < len(s["shares"]) for i in r[4::2]) for r in s["rows"])
    assert (REPO / build.SITUATIONS_PATH).stat().st_size <= build.SIZE_BUDGET_BYTES


# ---------------------------------------------------------------- spec gaps (test-writer, milestone 3)


def test_selection_drops_both_holdout_seasons_and_keeps_the_boundary_seasons() -> None:
    f = mapped(*({"yards_gained": float(i), "season": s} for i, s in enumerate([2015, 2016, 2023, 2024, 2025, 2026])))
    out = build.select_inside_runs(f, engine_cfg())
    assert sorted(set(out["season"].to_list())) == [2016, 2023]
    assert out["yards"].to_list() == [1, 2]


def test_empty_and_unknown_formations_are_dropped_from_the_replay_and_counted_apart() -> None:
    f = mapped(
        {"formation": "shotgun"},
        {"formation": "empty"},
        {"formation": "empty"},
        {"formation": None},
        {"formation": "pistol", "season": 2024},  # holdout: never selected, so never counted
    )
    runs = build.select_inside_runs(f, engine_cfg())
    counts = build.formation_counts(runs)
    assert (counts["empty"], counts["unknown"], counts["shotgun"], counts["pistol"]) == (2, 1, 1, 0)
    s = build.situation_set(runs, StubCaller(), ["baseCover3", "runStuff"], counts, {}, [2016, 2023])  # type: ignore[arg-type]
    assert s["plays"] == 1 and s["dropped"] == {"empty": 2, "unknown": 1}
    assert s["plays"] + sum(s["dropped"].values()) == runs.height


def test_a_frame_of_only_empty_plays_gives_an_empty_situation_set() -> None:
    runs = build.select_inside_runs(mapped({"formation": "empty"}, {"formation": "empty"}), engine_cfg())
    s = build.situation_set(runs, StubCaller(), ["baseCover3", "runStuff"], build.formation_counts(runs), {}, [2016, 2023])  # type: ignore[arg-type]
    assert s["plays"] == 0 and s["rows"] == [] and s["dropped"] == {"empty": 2, "unknown": 0}


def test_the_committed_drop_counts_match_the_decisions_log() -> None:
    t = json.loads((REPO / build.TARGETS_PATH).read_text())
    decisions = (REPO / "docs/DECISIONS.md").read_text()
    f = t["formations"]
    assert f"{f['empty']} Empty and {f['unknown']} with no mapped formation" in decisions
    assert t["allInsideRuns"]["n"] == t["targets"]["n"] + f["empty"] + f["unknown"]


def test_build_reads_no_holdout_season_even_when_asked_through_the_load_helper() -> None:
    src = ExplodingSource()
    for seasons in ([2024], [2025], [2016, 2025]):
        with pytest.raises(HoldoutRefused):
            build.load(src, seasons, tol(), log=lambda m: None)  # type: ignore[arg-type]
    assert src.calls == []
