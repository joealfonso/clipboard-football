"""Independent spec checks for milestone 0 of docs/specs/m2-ai-coach-clock.md (criteria 0.1-0.4),
real side. Hand-made play-by-play only: nothing is downloaded. The sim side and the committed files
are checked in test/game/clock-sense.spec-check.test.ts."""

from __future__ import annotations

import json
from typing import Any

import polars as pl
import pytest

from pipeline.caller.config import REPO
from pipeline.game import clock_sense as cs
from pipeline.game.decisions import HoldoutLeak
from pipeline.game.load import COLS

TEXT = {"game_id", "season_type", "posteam", "defteam", "home_team", "away_team", "location", "play_type", "desc",
        "timeout_team", "time_of_day", "end_clock_time", "fixed_drive_result", "drive_time_of_possession"}
US, THEM = "AAA", "BBB"


class Pbp:
    """One game's raw rows in play order."""

    def __init__(self, season: int = 2023, game_id: str = "2023_01_BBB_AAA", season_type: str = "REG") -> None:
        self.season, self.game_id, self.season_type, self.rows = season, game_id, season_type, []

    def row(self, q: int, clock: int, **kw: Any) -> "Pbp":
        half = clock + 900 if q in (1, 3) else clock
        game = clock if q >= 5 else clock + (4 - q) * 900
        base: dict[str, Any] = dict.fromkeys([*COLS, "yards_gained", "order_sequence"])
        base.update(game_id=self.game_id, play_id=float(len(self.rows) + 1), season=self.season, season_type=self.season_type,
                    home_team=US, away_team=THEM, qtr=q, quarter_seconds_remaining=clock, half_seconds_remaining=half,
                    game_seconds_remaining=game, desc="", timeout=0, incomplete_pass=0, out_of_bounds=0, penalty=0, touchdown=0,
                    interception=0, fumble_lost=0, qb_kneel=0, qb_spike=0, extra_point_attempt=0, two_point_attempt=0)
        base.update(kw)
        self.rows.append(base)
        return self

    def snap(self, q: int, clock: int, play: str = "run", *, team: str = US, d: int = 0, yl: int = 30, down: int = 1,
             to: int = 1, gain: int = 0, togo: int = 10, **kw: Any) -> "Pbp":
        return self.row(q, clock, play_type=play, posteam=team, defteam=THEM if team == US else US, score_differential=d,
                        yardline_100=yl, down=down, ydstogo=togo, yards_gained=gain, posteam_timeouts_remaining=to,
                        defteam_timeouts_remaining=3, qb_kneel=int(play == "qb_kneel"), qb_spike=int(play == "qb_spike"), **kw)

    def timeout(self, q: int, clock: int, team: str = US, **kw: Any) -> "Pbp":
        m, s = divmod(clock, 60)
        kw.setdefault("desc", f"Timeout #1 by {team} at {m:02d}:{s:02d}.")
        return self.row(q, clock, play_type="no_play", timeout=1, timeout_team=team, **kw)

    def frame(self) -> pl.DataFrame:
        cols = [*COLS, "yards_gained", "order_sequence"]
        return pl.DataFrame(self.rows, schema={c: (pl.String if c in TEXT else pl.Float64) for c in cols})


def counts(game: Pbp) -> dict[str, int]:
    out = cs.measure(cs.rows_of(game.frame()))
    out.pop("games", None)
    return out


def under(c: dict[str, int], prefix: str) -> dict[str, int]:
    return {k: v for k, v in c.items() if k.startswith(prefix)}


# ------------------------------------------------------------- R1 state, rows 1 and 1b


@pytest.mark.parametrize(("clock", "band"), [(1, "le4"), (4, "le4"), (5, "5to8"), (8, "5to8")])
def test_kick_state_time_bands(clock: int, band: str) -> None:
    c = counts(Pbp().snap(4, clock, "field_goal"))
    assert under(c, "kick.") == {f"kick.q4.{band}.y40.tied.fieldGoal": 1}


def test_kick_state_ignores_nine_seconds() -> None:
    assert under(counts(Pbp().snap(4, 9, "field_goal")), "kick.") == {}


@pytest.mark.parametrize(("yl", "reach"), [(40, "y40"), (41, "y41to42"), (42, "y41to42"), (43, "y43to51"), (51, "y43to51")])
def test_kick_state_range_bands(yl: int, reach: str) -> None:
    assert under(counts(Pbp().snap(4, 4, yl=yl)), "kick.") == {f"kick.q4.le4.{reach}.tied.runPass": 1}


def test_kick_state_ignores_range_52() -> None:
    assert under(counts(Pbp().snap(4, 4, yl=52)), "kick.") == {}


@pytest.mark.parametrize(("d", "score"), [(0, "tied"), (-1, "trail1to3"), (-3, "trail1to3")])
def test_kick_state_scores(d: int, score: str) -> None:
    assert under(counts(Pbp().snap(4, 3, d=d)), "kick.") == {f"kick.q4.le4.y40.{score}.runPass": 1}


@pytest.mark.parametrize("kw", [{"d": -4}, {"d": 1}])
def test_kick_state_ignores_down_4_and_leading(kw: dict[str, int]) -> None:
    assert under(counts(Pbp().snap(4, 3, **kw)), "kick.") == {}


def test_kick_state_quarter_two_is_not_it_and_overtime_is_counted_apart() -> None:
    assert under(counts(Pbp().snap(2, 3)), "kick.") == {}
    assert under(counts(Pbp().snap(5, 3)), "kick.") == {"kick.ot.le4.y40.tied.runPass": 1}


@pytest.mark.parametrize(("play", "call"), [("run", "runPass"), ("pass", "runPass"), ("field_goal", "fieldGoal"),
                                            ("qb_spike", "spike"), ("qb_kneel", "kneel"), ("punt", "punt")])
def test_kick_state_by_call_type(play: str, call: str) -> None:
    assert under(counts(Pbp().snap(4, 3, play)), "kick.") == {f"kick.q4.le4.y40.tied.{call}": 1}


@pytest.mark.parametrize(("head", "call"), [
    ("(0:03) J.Doe 30 yard field goal is GOOD.", "fieldGoal"),
    ("(0:03) (Shotgun) J.Doe pass incomplete short right to A.Roe.", "runPass"),
    ("(0:03) J.Doe spiked the ball to stop the clock.", "spike"),
    ("(0:03) J.Doe kneels to AAA 30 for -1 yards.", "kneel"),
])
def test_wiped_play_is_counted_apart(head: str, call: str) -> None:
    c = counts(Pbp().snap(4, 3, "no_play", desc=f"{head} PENALTY on BBB, Defensive Holding, 5 yards - No Play.", penalty=1))
    assert under(c, "kick.") == {}
    assert under(c, "wiped.kick.") == {f"wiped.kick.q4.le4.y40.tied.{call}": 1}


@pytest.mark.parametrize("head", ["(0:03)", "(0:03) (Shotgun)", "(0:03) (Field Goal formation)", "(0:03) (Punt formation)"])
def test_pre_snap_foul_is_no_call(head: str) -> None:
    c = counts(Pbp().snap(4, 3, "no_play", desc=f"{head} PENALTY on AAA, False Start, 5 yards - No Play.", penalty=1))
    assert c == {}


# ------------------------------------------------------------- rows 2 and 2b: no kick


def test_no_kick_when_the_play_ran_out_the_clock_at_10_seconds() -> None:
    assert under(counts(Pbp().snap(4, 10, d=-2)), "noKick.") == {"noKick.trail1to3.TO1.play.runPass": 1}


def test_no_kick_from_11_seconds_is_the_run_off_and_splits_on_timeouts() -> None:
    assert under(counts(Pbp().snap(4, 11, to=1)), "noKick.") == {"noKick.tied.TO1.runoff.runPass": 1}
    assert under(counts(Pbp().snap(4, 11, to=0)), "noKick.") == {"noKick.tied.TO0.runoff.runPass": 1}


@pytest.mark.parametrize("game", [
    Pbp().snap(4, 6, "field_goal"),  # kicked
    Pbp().snap(4, 6, d=-4),
    Pbp().snap(4, 6, d=1),
    Pbp().snap(4, 6, yl=43),  # ends out of range
    Pbp().snap(2, 6),
    Pbp().snap(5, 6),  # not the end of regulation
    Pbp().snap(4, 6, interception=1),
    Pbp().snap(4, 6).snap(4, 2, "field_goal"),  # a kick followed
    Pbp().snap(4, 6).snap(4, 2, team=THEM, d=0, yl=70),  # the other team got the ball
], ids=["kick", "down4", "leading", "range43", "q2", "ot", "turnover", "later-kick", "lost-ball"])
def test_no_kick_negatives(game: Pbp) -> None:
    c = counts(game)
    # the last case's opponent snap is itself tied and out of range, so nothing may count
    assert under(c, "noKick.") == {}


def test_no_kick_reads_where_the_play_ended() -> None:
    assert under(counts(Pbp().snap(4, 6, yl=50, gain=8)), "noKick.") == {"noKick.tied.TO1.play.runPass": 1}
    assert under(counts(Pbp().snap(4, 6, yl=50, gain=7)), "noKick.") == {}


def test_no_kick_reaches_into_overtime_boundary() -> None:
    g = Pbp().snap(4, 6).snap(5, 600, team=THEM, yl=75)
    assert under(counts(g), "noKick.") == {"noKick.tied.TO1.play.runPass": 1}


# ------------------------------------------------------------- R2 state


def dead(first: Pbp) -> dict[str, int]:
    return under(counts(first), "tiedDeadBall.")


def test_tied_dead_ball_outcomes() -> None:
    assert dead(Pbp().snap(4, 30).timeout(4, 3).snap(4, 3, "field_goal")) == {"tiedDeadBall.q4.ownTimeout": 1}
    assert dead(Pbp().snap(4, 30).timeout(4, 3, THEM).snap(4, 3, "field_goal")) == {"tiedDeadBall.q4.otherTimeout": 1}
    assert dead(Pbp().snap(4, 30).snap(4, 2, "field_goal")) == {"tiedDeadBall.q4.snap": 1}
    assert dead(Pbp().snap(4, 30)) == {"tiedDeadBall.q4.expired": 1}
    assert dead(Pbp().snap(5, 30)) == {"tiedDeadBall.ot.expired": 1}


def test_tied_dead_ball_play_clock_boundary() -> None:
    assert dead(Pbp().snap(4, 40)) == {"tiedDeadBall.q4.expired": 1}
    assert dead(Pbp().snap(4, 41)) == {}


@pytest.mark.parametrize("game", [
    Pbp().snap(4, 30, to=0),
    Pbp().snap(4, 30, d=-1),
    Pbp().snap(4, 30, d=1),
    Pbp().snap(4, 30, yl=43),
    Pbp().snap(4, 30, "pass", incomplete_pass=1),  # clock stopped
    Pbp().snap(4, 30, out_of_bounds=1),  # stopped inside the last 5:00
    Pbp().snap(2, 30),
], ids=["no-timeout", "trailing", "leading", "range43", "incomplete", "out-of-bounds", "q2"])
def test_tied_dead_ball_negatives(game: Pbp) -> None:
    assert dead(game) == {}


# ------------------------------------------------------------- R3 and row 3


def kneel_then(q: int = 2) -> Pbp:
    return Pbp().snap(q, 50, "qb_kneel", yl=70)


def test_q2_own_timeout_after_own_kneel() -> None:
    c = counts(kneel_then().timeout(2, 20).snap(2, 20, yl=71))
    assert under(c, "q2Kneel.") == {"q2Kneel.kneels": 1, "q2Kneel.again": 1, "q2Kneel.ownTimeout": 1}


def test_q2_timeout_on_the_last_kneel_of_the_half_counts() -> None:
    c = counts(kneel_then().timeout(2, 2))
    assert under(c, "q2Kneel.") == {"q2Kneel.kneels": 1, "q2Kneel.ownTimeout": 1}


def test_q2_timeout_negatives() -> None:
    assert under(counts(kneel_then().timeout(2, 20, THEM).snap(2, 20)), "q2Kneel.ownTimeout") == {}
    assert under(counts(kneel_then().snap(2, 20).timeout(2, 10).snap(2, 10)), "q2Kneel.ownTimeout") == {}
    assert under(counts(kneel_then(4).timeout(4, 20)), "q2Kneel.") == {}


def test_lost_challenge_timeout_is_not_a_timeout_call() -> None:
    g = kneel_then().timeout(2, 20, desc=f"{US} challenged the ruling, and the play was Upheld. (Timeout #1 by {US} at 00:20.)")
    assert under(counts(g), "q2Kneel.ownTimeout") == {}


def test_pre_snap_foul_between_kneel_and_timeout_keeps_the_timeout() -> None:
    g = (kneel_then().snap(2, 20, "no_play", desc="(0:20) PENALTY on AAA, False Start, 5 yards - No Play.", penalty=1)
         .timeout(2, 20).snap(2, 20, yl=75))
    assert under(counts(g), "q2Kneel.ownTimeout") == {"q2Kneel.ownTimeout": 1}


def test_timeout_after_a_wiped_play_belongs_to_that_play() -> None:
    g = (kneel_then().snap(2, 20, "no_play", desc="(0:20) J.Doe up the middle for 3 yards. PENALTY on AAA, Offensive Holding - No Play.", penalty=1)
         .timeout(2, 12).snap(2, 12, yl=80))
    c = counts(g)
    assert under(c, "q2Kneel.ownTimeout") == {}
    assert c["q2Kneel.again"] == 1


def test_far_kneels_over_20_seconds() -> None:
    assert counts(Pbp().snap(2, 21, "qb_kneel", yl=43))["q2Far.kneelsOver20"] == 1
    assert "q2Far.kneelsOver20" not in counts(Pbp().snap(2, 20, "qb_kneel", yl=43))
    assert "q2Far.kneelsOver20" not in counts(Pbp().snap(2, 21, "qb_kneel", yl=42))


# ------------------------------------------------------------- R4 and row 4


def test_q2_kneel_in_range_boundaries() -> None:
    assert under(counts(Pbp().snap(2, 60, "qb_kneel", yl=42)), "q2Range.") == {
        "q2Range.snaps": 1, "q2Range.final60.snaps": 1, "q2Range.kneels": 1}
    assert under(counts(Pbp().snap(2, 61, yl=42)), "q2Range.") == {"q2Range.snaps": 1}
    assert under(counts(Pbp().snap(2, 30, "qb_kneel", yl=43)), "q2Range.") == {}
    assert under(counts(Pbp().snap(4, 30, "qb_kneel", yl=30)), "q2Range.") == {}


# ------------------------------------------------------------- R5 and row 5


def lead(q: int = 4, clock: int = 11, d: int = 8, down: int = 4, play: str = "qb_kneel") -> dict[str, int]:
    return under(counts(Pbp().snap(q, clock, play, d=d, down=down, yl=60)), "lead4th.")


def test_r5_state_positive_and_boundaries() -> None:
    assert lead() == {"lead4th.q4.snaps": 1, "lead4th.q4.kneels": 1}
    assert lead(d=1) == {"lead4th.q4.snaps": 1, "lead4th.q4.kneels": 1}
    assert lead(play="punt") == {"lead4th.q4.snaps": 1}
    assert lead(q=5) == {"lead4th.ot.snaps": 1, "lead4th.ot.kneels": 1}


@pytest.mark.parametrize("kw", [{"clock": 10}, {"d": 9}, {"d": 0}, {"down": 3}, {"q": 2}])
def test_r5_state_negatives(kw: dict[str, int]) -> None:
    assert lead(**kw) == {}


# ------------------------------------------------------------- R6 and row 6


def test_r6_state_splits_on_zero_or_one_timeout_and_on_score() -> None:
    assert under(counts(Pbp().snap(4, 5, "qb_kneel", d=-2, to=0, yl=42)), "trailRange.") == {
        "trailRange.q4.d2.TO0.snaps": 1, "trailRange.q4.d2.TO0.kneel.noMoreSnap": 1}
    assert under(counts(Pbp().snap(4, 50, "qb_kneel", d=-1, to=1).snap(4, 3, "field_goal", d=-1)), "trailRange.q4.d1.TO1.kneel.") == {
        "trailRange.q4.d1.TO1.kneel.thenFieldGoal": 1}
    assert under(counts(Pbp().snap(4, 50, "qb_kneel", d=-3, to=0).snap(4, 8, d=-3, to=0)), "trailRange.q4.d3.TO0.kneel.") == {
        "trailRange.q4.d3.TO0.kneel.thenOther": 1}


def test_r6_timeout_called_before_the_snap_leaves_zero() -> None:
    g = Pbp().snap(4, 60, d=-2, to=1).timeout(4, 20).snap(4, 20, d=-2, to=0)
    c = under(counts(g), "trailRange.")
    assert c == {"trailRange.q4.d2.TO1.snaps": 1, "trailRange.q4.d2.TO0.snaps": 1}


@pytest.mark.parametrize("kw", [{"d": -4}, {"d": -2, "yl": 43}, {"d": 2}])
def test_r6_state_negatives(kw: dict[str, int]) -> None:
    assert under(counts(Pbp().snap(4, 5, "qb_kneel", to=0, **kw)), "trailRange.") == {}


def test_tied_kneel_is_reported_apart() -> None:
    c = counts(Pbp().snap(4, 50, "qb_kneel").snap(4, 3, "field_goal"))
    assert under(c, "tiedRange.") == {"tiedRange.q4.kneel.thenFieldGoal": 1}
    assert under(counts(Pbp().snap(4, 50, "qb_kneel", yl=43)), "tiedRange.") == {}


# ------------------------------------------------------------- row 7


def test_leader_timeout_after_own_kneel() -> None:
    g = Pbp().snap(4, 90, "qb_kneel", d=3, down=3, yl=60).timeout(4, 50).snap(4, 50, "punt", d=3, down=4, yl=61)
    assert under(counts(g), "leadKneel.") == {"leadKneel.kneels": 1, "leadKneel.ownTimeout.down3.punt": 1}


@pytest.mark.parametrize("game", [
    Pbp().snap(4, 90, "qb_kneel", d=3).timeout(4, 50, THEM).snap(4, 50, "punt", d=3),
    Pbp().snap(4, 90, "qb_kneel", d=3).snap(4, 50, "punt", d=3),
    Pbp().snap(4, 90, d=3).timeout(4, 50).snap(4, 50, "punt", d=3),
    Pbp().snap(4, 90, "qb_kneel", d=0).timeout(4, 50),
    Pbp().snap(2, 90, "qb_kneel", d=3).timeout(2, 50),
], ids=["opponent", "no-timeout", "no-kneel", "tied", "q2"])
def test_leader_timeout_negatives(game: Pbp) -> None:
    assert under(counts(game), "leadKneel.ownTimeout") == {}


# ------------------------------------------------------------- 0.4: seasons, reruns


@pytest.mark.parametrize("season", [2015, 2024, 2025])
def test_season_guard_rejects(season: int) -> None:
    """0.4: the real side reads 2016-2023 only."""
    with pytest.raises(HoldoutLeak):
        counts(Pbp(season=season, game_id=f"{season}_01_BBB_AAA").snap(4, 3))


@pytest.mark.parametrize("season", [2016, 2023])
def test_season_guard_accepts_the_edges(season: int) -> None:
    assert counts(Pbp(season=season, game_id=f"{season}_01_BBB_AAA").snap(4, 3))


def test_playoff_rows_are_not_read() -> None:
    assert counts(Pbp(season_type="POST").snap(4, 3)) == {}


class FakeSource:
    """Hand-made rows per season; records what was asked for."""

    def __init__(self, reverse: bool = False, leak: int | None = None) -> None:
        self.asked: list[int] = []
        self.reverse, self.leak = reverse, leak

    def load_season(self, table: Any, season: int) -> pl.DataFrame:
        self.asked.append(season)
        year = self.leak if self.leak is not None and season == 2023 else season
        game = (Pbp(season=year, game_id=f"{year}_01_BBB_AAA")
                .snap(2, 50, "qb_kneel", yl=30).timeout(2, 20).snap(2, 20, "field_goal")
                .snap(4, 30).timeout(4, 3).snap(4, 3, "field_goal"))
        frame = game.frame()
        return frame.reverse() if self.reverse else frame


def test_build_asks_for_2016_to_2023_only() -> None:
    source = FakeSource()
    out = cs.build(source)
    assert source.asked == list(range(2016, 2024))
    assert out["seasons"] == list(range(2016, 2024))
    assert out["counts"]["games"] == 8


def test_build_refuses_a_holdout_row() -> None:
    with pytest.raises(HoldoutLeak):
        cs.build(FakeSource(leak=2024))


def test_build_is_byte_identical_on_rerun_and_on_shuffled_input() -> None:
    dump = lambda source: json.dumps(cs.build(source), indent=1, sort_keys=True)  # noqa: E731
    first = dump(FakeSource())
    assert dump(FakeSource()) == first
    assert dump(FakeSource(reverse=True)) == first


def test_committed_real_file_is_in_canonical_form_and_names_only_2016_to_2023() -> None:
    text = (REPO / cs.OUT).read_text(encoding="utf-8")
    data = json.loads(text)
    assert text == json.dumps(data, indent=1, sort_keys=True) + "\n"
    assert data["seasons"] == list(range(2016, 2024))
    assert data["counts"]["games"] == 2095
    assert all(isinstance(v, int) and v > 0 for v in data["counts"].values())
