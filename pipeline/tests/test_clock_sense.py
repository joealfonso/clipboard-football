"""AI coach clock sense, milestone 0: the real side's measures (pipeline/game/clock_sense.py) on
hand-made pbp rows, one positive and one negative case each, and the season guard. The sim side's
twin is test/game/clock-sense.test.ts."""

from __future__ import annotations

import json
from typing import Any

import polars as pl
import pytest

from pipeline.caller.config import REPO
from pipeline.game import clock_sense as cs
from pipeline.game.decisions import HoldoutLeak
from pipeline.game.load import COLS as RAW_COLS
from pipeline.tests.test_step5d_spec import STR, Game


def pbp(*games: Game) -> pl.DataFrame:
    cols = [*RAW_COLS, "yards_gained", "order_sequence"]
    rows = [{**dict.fromkeys(cols), **r} for g in games for r in g.rows]
    return pl.DataFrame(rows, schema={c: (pl.String if c in STR else pl.Float64) for c in cols})


def counts(g: Game) -> dict[str, int]:
    return cs.measure(cs.rows_of(pbp(g)))


def total(c: dict[str, int], prefix: str) -> int:
    return sum(v for k, v in c.items() if k.startswith(prefix))


def one(**kw: Any) -> dict[str, int]:
    """The counts of a game with one snap."""
    g = Game()
    g.snap("A", kw.pop("qtr", 4), kw.pop("clock"), **kw)
    return counts(g)


def kneel(g: Game, team: str, qtr: int, clock: float, **kw: Any) -> None:
    g.snap(team, qtr, clock, play_type="qb_kneel", qb_kneel=1, **{"yards_gained": -1, **kw})


# ---------------------------------------------------------------- rows 1 and 1b


def test_row_1_counts_the_call_by_time_range_score_and_period():
    assert one(clock=4, yardline_100=40, play_type="field_goal")["kick.q4.le4.y40.tied.fieldGoal"] == 1
    assert one(clock=3, yardline_100=20, score_differential=-3)["kick.q4.le4.y40.trail1to3.runPass"] == 1
    assert one(clock=5, yardline_100=40, play_type="qb_spike")["kick.q4.5to8.y40.tied.spike"] == 1
    assert one(clock=4, yardline_100=42)["kick.q4.le4.y41to42.tied.runPass"] == 1
    assert one(clock=4, yardline_100=51)["kick.q4.le4.y43to51.tied.runPass"] == 1
    assert one(qtr=5, clock=4, yardline_100=30, play_type="field_goal")["kick.ot.le4.y40.tied.fieldGoal"] == 1


@pytest.mark.parametrize("kw", [{"clock": 9}, {"yardline_100": 52}, {"score_differential": -4}, {"score_differential": 1}, {"qtr": 2}, {"down": None}])
def test_row_1_leaves_out_other_states(kw: dict[str, Any]):
    assert total(one(**{"clock": 4, "yardline_100": 40, **kw}), "kick.") == 0


def test_a_play_wiped_out_by_a_penalty_is_counted_apart_and_a_pre_snap_foul_not_at_all():
    kick = "(:04) 4-M.Kicker 39 yard field goal is No Good. PENALTY on BBB, Defensive Offside, 5 yards - No Play."
    c = one(clock=4, yardline_100=21, play_type="no_play", penalty=1, desc=kick)
    assert c["wiped.kick.q4.le4.y40.tied.fieldGoal"] == 1 and total(c, "kick.") == 0
    foul = "(:04) (Shotgun) PENALTY on AAA-7-T.Tackle, False Start, 5 yards, enforced at BBB 21 - No Play."
    assert one(clock=4, yardline_100=21, play_type="no_play", penalty=1, desc=foul) == {"games": 1}


@pytest.mark.parametrize("desc,call", [
    ("(:10) 1-A.Back left tackle to BBB 20 for 4 yards.", "runPass"), ("(:10) 1-A.Arm sacked at BBB 40 for -7 yards.", "runPass"),
    ("(:10) 1-A.Arm kneels to BBB 20 for -1 yards.", "kneel"), ("(:10) 1-A.Arm spiked the ball to stop the clock.", "spike"),
    ("(:10) 2-A.Leg punts 40 yards to BBB 5.", "punt"),
])
def test_the_call_of_a_wiped_out_play_is_read_from_its_description(desc: str, call: str):
    assert cs.wiped_call(desc + " PENALTY on AAA, Offensive Holding, 10 yards - No Play.") == call


# ---------------------------------------------------------------- rows 2 and 2b


def last_play(clock: float, **kw: Any) -> dict[str, int]:
    g = Game()
    g.snap("A", 4, clock, **{"yardline_100": 45, "yards_gained": 5, "posteam_timeouts_remaining": 0, **kw})
    g.kickoff("A", 5, 600)
    return counts(g)


def test_row_2_the_quarter_ends_in_range_without_a_kick():
    assert last_play(12)["noKick.tied.TO0.runoff.runPass"] == 1
    assert last_play(5, score_differential=-2, posteam_timeouts_remaining=1)["noKick.trail1to3.TO1.play.runPass"] == 1


@pytest.mark.parametrize("kw", [{"yards_gained": 2}, {"play_type": "field_goal"}, {"interception": 1}, {"fumble_lost": 1}, {"touchdown": 1},
                                {"score_differential": -4}, {"score_differential": 3}])
def test_row_2_leaves_out_kicks_turnovers_scores_and_other_states(kw: dict[str, Any]):
    assert total(last_play(12, **kw), "noKick.") == 0


def test_row_2_looks_at_the_last_snap_only():
    g = Game()
    g.snap("A", 4, 30, yardline_100=30, yards_gained=1)
    g.snap("A", 4, 3, yardline_100=29, play_type="field_goal")
    assert total(counts(g), "noKick.") == 0


# ---------------------------------------------------------------- R2's state


def tied_dead_ball(*then: str, **kw: Any) -> dict[str, int]:
    g = Game()
    g.snap("A", kw.pop("qtr", 4), 30, **{"yardline_100": 35, "yards_gained": 2, "posteam_timeouts_remaining": 1, **kw})
    for x in then:
        if x == "snap":
            g.snap("A", 4, 4, yardline_100=33, play_type="field_goal")
        else:
            g.timeout(x, 4, 5)
    return counts(g)


def test_r2_state_counts_how_a_tied_teams_last_dead_ball_ended():
    assert tied_dead_ball()["tiedDeadBall.q4.expired"] == 1
    assert tied_dead_ball()["noKick.tied.TO1.runoff.runPass"] == 1  # row 2b
    assert tied_dead_ball("A", "snap")["tiedDeadBall.q4.ownTimeout"] == 1
    assert tied_dead_ball("B", "snap")["tiedDeadBall.q4.otherTimeout"] == 1
    assert tied_dead_ball("snap")["tiedDeadBall.q4.snap"] == 1
    assert tied_dead_ball(qtr=5)["tiedDeadBall.ot.expired"] == 1


@pytest.mark.parametrize("kw", [{"posteam_timeouts_remaining": 0}, {"score_differential": -1}, {"yardline_100": 45}, {"incomplete_pass": 1},
                                {"out_of_bounds": 1}, {"down": 4, "ydstogo": 5}, {"qtr": 2}])
def test_r2_state_needs_a_tie_a_timeout_range_and_a_running_clock(kw: dict[str, Any]):
    assert total(tied_dead_ball(**kw), "tiedDeadBall.") == 0


# ---------------------------------------------------------------- rows 3, 4 and 7


def after_kneel(qtr: int, *then: str, **kw: Any) -> dict[str, int]:
    g = Game()
    kneel(g, "A", qtr, 50, **kw)
    for x in then:
        g.snap("A", qtr, 40, down=2) if x == "snap" else g.timeout(x, qtr, 41)
    return counts(g)


def test_row_3_an_own_timeout_after_an_own_kneel_in_the_2nd_quarter():
    c = after_kneel(2, "A", "snap")
    assert (c["q2Kneel.kneels"], c["q2Kneel.again"], c["q2Kneel.ownTimeout"]) == (1, 1, 1)


@pytest.mark.parametrize("qtr,who", [(2, "B"), (4, "A")])
def test_row_3_leaves_out_the_other_teams_timeout_and_other_quarters(qtr: int, who: str):
    assert "q2Kneel.ownTimeout" not in after_kneel(qtr, who, "snap")


def test_row_3_leaves_out_a_timeout_after_the_next_snap():
    g = Game()
    kneel(g, "A", 2, 50)
    g.snap("A", 2, 40, down=2)
    g.timeout("A", 2, 30)
    g.snap("A", 2, 30, down=3)
    assert "q2Kneel.ownTimeout" not in counts(g)


@pytest.mark.parametrize("desc,hit", [("1-A.Arm pass incomplete. ", 0), ("", 1)])
def test_row_3_a_wiped_out_play_ends_the_dead_ball_and_a_pre_snap_foul_does_not(desc: str, hit: int):
    g = Game()
    kneel(g, "A", 2, 50)
    g.snap("A", 2, 40, down=2, play_type="no_play", penalty=1, desc=f"(:40) {desc}PENALTY on AAA, Foul, 5 yards - No Play.")
    g.timeout("A", 2, 34)
    g.snap("A", 2, 34, down=2)
    assert counts(g).get("q2Kneel.ownTimeout", 0) == hit


def test_a_timeout_listed_after_the_kneel_it_came_before_is_read_in_clock_order():
    g = Game()
    kneel(g, "A", 2, 50)
    g.timeout("A", 2, 50)
    g.snap("A", 2, 12, down=2)
    assert "q2Kneel.ownTimeout" not in counts(g)


def test_a_row_added_late_is_read_in_order_sequence():
    # nflverse gave the timeout before the kneel a later play_id, past the end of the quarter.
    g = Game()
    kneel(g, "A", 2, 10)
    g.timeout("A", 2, 22)
    assert counts(g)["q2Kneel.ownTimeout"] == 1
    g.rows[0]["order_sequence"], g.rows[1]["order_sequence"] = 9.0, 5.0
    assert "q2Kneel.ownTimeout" not in counts(g)


def test_a_lost_challenge_is_not_a_timeout_call():
    g = Game()
    kneel(g, "A", 2, 50)
    g.timeout("A", 2, 41)
    g.rows[-1]["desc"] = "AAA challenged the ruling, and the play was Upheld. Timeout #1 by AAA at 00:41."
    assert "q2Kneel.ownTimeout" not in counts(g)


def test_row_4_second_quarter_kneels_in_range():
    g = Game()
    kneel(g, "A", 2, 50, yardline_100=42)
    c = counts(g)
    assert (c["q2Range.kneels"], c["q2Range.snaps"], c["q2Range.final60.snaps"]) == (1, 1, 1)
    c = one(qtr=2, clock=61, yardline_100=42)
    assert c["q2Range.snaps"] == 1 and "q2Range.kneels" not in c and "q2Range.final60.snaps" not in c


def test_the_last_4_seconds_of_the_half_are_counted_by_range_score_and_call():
    assert one(qtr=2, clock=4, yardline_100=42, play_type="field_goal")["q2End.y11to42.tied.fieldGoal"] == 1
    assert one(qtr=2, clock=0, yardline_100=11, score_differential=-20)["q2End.y11to42.behind.runPass"] == 1
    assert one(qtr=2, clock=1, yardline_100=10, score_differential=7, play_type="qb_kneel")["q2End.y3to10.ahead.kneel"] == 1
    assert one(qtr=2, clock=4, yardline_100=3)["q2End.y3to10.tied.runPass"] == one(qtr=2, clock=4, yardline_100=2)["q2End.y1to2.tied.runPass"] == 1


@pytest.mark.parametrize("kw", [{"clock": 5}, {"yardline_100": 43}, {"qtr": 4}, {"qtr": 1}])
def test_the_last_4_seconds_of_the_half_leave_out_other_states(kw: dict[str, Any]):
    assert total(one(**{"qtr": 2, "clock": 4, "yardline_100": 42, "play_type": "field_goal", **kw}), "q2End.") == 0


def test_row_4_leaves_out_kneels_outside_range_and_in_other_quarters():
    g = Game()
    kneel(g, "A", 2, 50, yardline_100=43)
    kneel(g, "A", 2, 20, yardline_100=44)
    c = counts(g)
    assert total(c, "q2Range.") == 0 and c["q2Far.kneelsOver20"] == 1
    assert total(one(qtr=1, clock=50, yardline_100=30), "q2Range.") == 0


def test_row_7_a_leaders_own_timeout_after_its_kneel_in_the_4th_quarter():
    c = after_kneel(4, "A", "snap", score_differential=3)
    assert c["leadKneel.kneels"] == 1 and c["leadKneel.ownTimeout.down1.runPass"] == 1


@pytest.mark.parametrize("qtr,who,d", [(4, "B", 3), (4, "A", 0), (3, "A", 3)])
def test_row_7_leaves_out_the_other_team_ties_and_other_quarters(qtr: int, who: str, d: int):
    assert total(after_kneel(qtr, who, "snap", score_differential=d), "leadKneel.ownTimeout") == 0


# ---------------------------------------------------------------- rows 5 and 6


def fourth(clock: float = 11, qtr: int = 4, **kw: Any) -> dict[str, int]:
    g = Game()
    kneel(g, "A", qtr, clock, **{"down": 4, "score_differential": 8, **kw})
    return counts(g)


def test_row_5_a_leaders_4th_down_kneel():
    assert fourth()["lead4th.q4.kneels"] == 1
    assert fourth(qtr=5, score_differential=1)["lead4th.ot.kneels"] == 1
    c = one(clock=11, down=4, score_differential=1, play_type="punt")
    assert c["lead4th.q4.snaps"] == 1 and "lead4th.q4.kneels" not in c


@pytest.mark.parametrize("kw", [{"clock": 10}, {"score_differential": 9}, {"score_differential": 0}, {"down": 3}, {"qtr": 3}])
def test_row_5_leaves_out_other_states(kw: dict[str, Any]):
    assert total(fourth(**kw), "lead4th.") == 0


def trailing_kneel(then: str | None, **kw: Any) -> dict[str, int]:
    g = Game()
    kneel(g, "A", kw.pop("qtr", 4), 40, **{"yardline_100": 20, "score_differential": -2, "posteam_timeouts_remaining": 0, **kw})
    if then is not None:
        g.snap("A", 4, 3, play_type=then, down=2, yardline_100=21, score_differential=-2, posteam_timeouts_remaining=0)
    return counts(g)


def test_row_6_a_trailing_kneel_in_range_by_what_followed():
    assert trailing_kneel("run")["trailRange.q4.d2.TO0.kneel.thenOther"] == 1
    assert trailing_kneel(None)["trailRange.q4.d2.TO0.kneel.noMoreSnap"] == 1
    assert trailing_kneel("field_goal")["trailRange.q4.d2.TO0.kneel.thenFieldGoal"] == 1
    assert trailing_kneel("qb_kneel")["trailRange.q4.d2.TO0.kneel.thenKneel"] == 1
    c = trailing_kneel(None, posteam_timeouts_remaining=1, score_differential=-1)
    assert c["trailRange.q4.d1.TO1.snaps"] == c["trailRange.q4.d1.TO1.kneel.noMoreSnap"] == 1
    assert trailing_kneel(None, score_differential=0)["tiedRange.q4.kneel.noMoreSnap"] == 1


@pytest.mark.parametrize("kw", [{"yardline_100": 43}, {"score_differential": -4}, {"score_differential": 1}, {"qtr": 3}])
def test_row_6_leaves_out_other_states(kw: dict[str, Any]):
    c = trailing_kneel(None, **kw)
    assert total(c, "trailRange.") == total(c, "tiedRange.") == 0


def test_row_6_splits_by_the_timeouts_left_at_each_snap():
    g = Game()
    g.snap("A", 4, 60, yardline_100=30, score_differential=-2, posteam_timeouts_remaining=1)
    kneel(g, "A", 4, 20, yardline_100=20, score_differential=-2, posteam_timeouts_remaining=0)
    c = counts(g)
    assert c["trailRange.q4.d2.TO1.snaps"] == 1 and c["trailRange.q4.d2.TO0.snaps"] == 1


# ---------------------------------------------------------------- seasons and the committed file


def test_a_2024_row_raises():
    g = Game("2024_01_A_B", 2024)
    g.snap("A", 4, 4)
    with pytest.raises(HoldoutLeak):
        counts(g)


def test_the_build_loads_2016_to_2023_only_and_twice_gives_the_same():
    class Fake:
        def __init__(self) -> None:
            self.asked: list[int] = []

        def load_season(self, spec: Any, season: int) -> pl.DataFrame:
            assert spec.key == "pbp"
            self.asked.append(season)
            g = Game(f"{season}_01_A_B", season)
            g.snap("A", 4, 4, yardline_100=30)
            return pbp(g)

    a, b = Fake(), Fake()
    out = cs.build(a)
    assert a.asked == list(range(2016, 2024))
    assert out["counts"] == {"games": 8, "kick.q4.le4.y40.tied.runPass": 8, "noKick.tied.TO1.play.runPass": 8}
    assert json.dumps(out) == json.dumps(cs.build(b))


def test_postseason_rows_are_left_out():
    g = Game()
    g.snap("A", 4, 4, yardline_100=30)
    g.rows[0]["season_type"] = "POST"
    assert counts(g) == {}


def test_the_committed_file_covers_2016_to_2023():
    real = json.loads((REPO / cs.OUT).read_text(encoding="utf-8"))
    assert real["seasons"] == list(range(2016, 2024)) and real["counts"]["games"] == 2095
