"""M5 snap shares and injury rates (docs/specs/m5-rosters-systems.md, B, C and Data): reading the
play text, matching jerseys, counting snaps, censoring and shares. Offline, invented players."""

import json
import re
from pathlib import Path

import polars as pl
import pytest

from pipeline import roster as R
from pipeline.render import render_licenses

ROOT = Path(__file__).resolve().parents[2]
CONFIG = {"seasons": {"from": 2022, "to": 2023, "neverTrainFrom": 2024, "holdout": [2024, 2025]}}


# ---------------------------------------------------------------- seasons


def test_seasons_are_2016_to_2023_and_exclude_the_holdout():
    keep = R.seasons(ROOT)
    assert keep == list(range(2016, 2024))
    assert not {2024, 2025} & set(keep)


class Refuses:
    version = "9.9.9"

    def load_season(self, spec: object, season: int) -> pl.DataFrame:
        raise AssertionError(f"loaded {season}")


@pytest.mark.parametrize("keep", [[2023, 2024], [2025], [2026], []])
def test_a_holdout_season_is_refused_before_any_load(keep: list[int]):
    with pytest.raises(ValueError, match="holdout"):
        R.collect(Refuses(), keep, ROOT)


# ---------------------------------------------------------------- play text


def test_injury_text_with_suffixes_spaces_and_team_codes():
    desc = (
        "(9:01) 8-A.Pass short left to 13-B.Catch Jr.. CLE-13-B.Catch Jr. was injured during the play. His return is Questionable. "
        "SD-23-C.Cover III was injured during the play. HOU-15-D.Deep V was injured during the play. ATL-6-E.Van Block was injured during the play."
    )
    assert R.injured_in(desc) == [("CLE", 13, "B.Catch Jr."), ("LAC", 23, "C.Cover III"), ("HOU", 15, "D.Deep V"), ("ATL", 6, "E.Van Block")]


def test_injury_text_lists_a_repeated_player_once_and_ignores_other_wording():
    twice = "AAA-9-A.One was injured during the play. PENALTY on BBB. AAA-9-A.One was injured during the play."
    assert R.injured_in(twice) == [("AAA", 9, "A.One")]
    assert R.injured_in("Timeout #1 by AAA. Time Out due to injury.") == []
    assert R.injured_in(None) == []


@pytest.mark.parametrize(("desc", "hurt"), [
    ("FUMBLES, RECOVERED by CAR-58-A.One at LV 30. LV-4-B.Two was injured during the play.", [("LV", 4, "B.Two")]),
    ("FUMBLES, RECOVERED by CAR-8-A.One at LV 30. LV-44-B.Two Jr. was injured during the play.", [("LV", 44, "B.Two Jr.")]),
    ("9-C.Punt punts 44 yards to DET 12, downed by CHI-7-A.One. CHI-26-B.Two was injured during the play.", [("CHI", 26, "B.Two")]),
    (
        "RECOVERED by CAR-58-A.One. LV-4-B.Two was injured during the play. CAR-9-C.Three III was injured during the play.",
        [("LV", 4, "B.Two"), ("CAR", 9, "C.Three III")],
    ),
])
def test_the_tag_nearest_was_injured_is_the_hurt_man(desc: str, hurt: list[tuple]):
    assert R.injured_in(desc) == hurt


def test_shared_jersey_goes_to_the_man_on_the_field_then_in_the_game_then_by_name():
    m = R.Mention("AAA", 9, "B.Two-Name Jr.")
    names = {"x": "One", "y": "Two-Name"}
    assert R.resolve(m, {"x", "y"}, {"x"}, {"x", "y"}, names) == "x"
    assert R.resolve(m, {"x", "y"}, set(), {"y"}, names) == "y"
    assert R.resolve(m, {"x", "y"}, set(), set(), names) == "y"
    assert R.resolve(m, {"x", "z"}, set(), set(), names) is None
    assert R.resolve(m, set(), {"x"}, {"x"}, names) is None


# ---------------------------------------------------------------- positions


def roster_frame(rows: list[tuple]) -> pl.DataFrame:
    """(team, week, jersey, id, depth chart position, position, ngs position)"""
    names = ["team", "week", "jersey_number", "gsis_id", "depth_chart_position", "position", "ngs_position"]
    types = [pl.String, pl.Int32, pl.Int32, pl.String, pl.String, pl.String, pl.String]
    df = pl.DataFrame(rows, schema=dict(zip(names, types, strict=True)), orient="row")
    return df.with_columns(last_name=pl.col("gsis_id"), game_type=pl.lit("REG"))


def test_a_plain_db_takes_his_other_seasons_then_ngs_then_cb():
    ro = R.read_rosters({
        2022: roster_frame([("OAK", 1, 1, "a", "FS", "DB", None), ("OAK", 1, 4, "d", "SAF", "DB", None), ("OAK", 1, 5, "e", "LS", "LS", None)]),
        2023: roster_frame([("LV", 1, 1, "a", "DB", "DB", None), ("LV", 1, 2, "b", "DB", "DB", "SAFETY"), ("LV", 1, 3, "c", "DB", "DB", None)]),
    })
    assert [ro.positions[(2023, p)] for p in "abc"] == ["S", "S", "CB"]
    assert ro.positions[(2022, "d")] == "S"
    assert ro.positions[(2022, "e")] not in R.POSITIONS
    assert ro.jerseys[(2022, "LV", 1, 1)] == {"a"}  # the code of the time is mapped to the current one


# ---------------------------------------------------------------- games missed


def test_games_missed_counts_team_games_not_weeks_and_censors_at_season_end():
    team = [1, 2, 3, 5, 6]  # bye in week 4
    assert R.games_missed(team, 1, [1, 2]) == (0, False)
    assert R.games_missed(team, 2, [1, 2, 6]) == (2, False)
    assert R.games_missed(team, 3, [1, 3]) == (2, True)
    assert R.games_missed(team, 6, [6]) == (0, True)
    assert R.games_missed(team, 2, [2, 4]) == (1, False)  # back with another team in his old team's bye


def test_kaplan_meier_by_hand():
    # Five players: back after 0, 1 and 2 games; one censored at 1, one at 3.
    out = R.games_out_curve([(0, False), (1, False), (2, False), (1, True), (3, True)], min_at_risk=1)
    # At 0: 1 of 5. At 1: the man censored at 1 is no longer followed, so 1 of 3. At 2: 1 of 2.
    assert [(r["games"], r["atRisk"], r["cameBack"]) for r in out["exactly"]] == [(0, 5, 1), (1, 3, 1), (2, 2, 1)]
    assert [r["probability"] for r in out["exactly"]] == [0.2, round(0.8 / 3, 4), round(0.8 * 2 / 3 / 2, 4)]
    assert out["tail"]["atLeastGames"] == 3
    assert out["tail"]["probability"] == pytest.approx(0.8 * 2 / 3 / 2, abs=2e-4)


def test_a_last_game_injury_carries_no_information_and_the_tail_starts_when_few_are_left():
    assert R.games_out_curve([(0, True)] * 5, min_at_risk=1) == {"exactly": [], "tail": {"atLeastGames": 0, "probability": 1.0}}
    out = R.games_out_curve([(0, False)] * 3 + [(4, True)] * 2, min_at_risk=3)
    assert out["exactly"] == [{"games": 0, "atRisk": 5, "cameBack": 3, "probability": 0.6}]
    assert out["tail"] == {"atLeastGames": 1, "probability": 0.4}


# ---------------------------------------------------------------- one small season


ROSTER = [
    ("AAA", "q1", 1, "QB"), ("AAA", "r1", 21, "RB"), ("AAA", "r2", 22, "RB"), ("AAA", "cut", 21, "WR"), ("AAA", "k1", 3, "K"),
    ("BBB", "c1", 31, "CB"), ("BBB", "s1", 32, "S"),
]


def season_frames(plays: list[tuple]) -> tuple[pl.DataFrame, pl.DataFrame, R.Rosters]:
    """plays: (week, play_type, offense ids, defense ids, desc); AAA always has the ball at home to BBB.
    None for the offense ids means the play has no participation row."""
    pbp, part = [], []
    for n, (week, kind, off, dfn, desc) in enumerate(plays):
        gid = f"g{week}"
        # play_id runs backward: order_sequence is the true order.
        pbp.append((gid, 1000.0 - n, "REG", week, "AAA", "BBB", "AAA", "BBB", kind, desc, float(n)))
        if off is not None:
            part.append((gid, 1000 - n, off, dfn))
    names = ["game_id", "play_id", "season_type", "week", "home_team", "away_team", "posteam", "defteam", "play_type", "desc", "order_sequence"]
    weeks = sorted({p[0] for p in plays})
    rows = [(t, w, j, pid, pos, pos, None) for w in weeks for t, pid, j, pos in ROSTER]
    return (
        pl.DataFrame(pbp, schema=names, orient="row"),
        pl.DataFrame(part, schema=["nflverse_game_id", "play_id", "offense_players", "defense_players"], orient="row"),
        R.read_rosters({2022: roster_frame(rows)}),
    )


def tally(plays: list[tuple]) -> R.Tally:
    out = R.Tally()
    R.tally_season(2022, *season_frames(plays), out)
    return out


HURT_R1 = "AAA-21-r1 was injured during the play."


def test_rate_counts_only_injuries_on_counted_snaps():
    t = tally([
        (1, "run", "q1;r1", "c1", HURT_R1 + " " + HURT_R1),  # one injury, and not the released WR with the same jersey
        (1, "no_play", "q1;r2", "c1", "BBB-31-c1 was injured during the play."),  # wiped out
        (1, "kickoff", "k1", "c1", "AAA-3-k1 was injured during the play."),  # a kicker
        (1, "pass", None, None, "AAA-1-q1 was injured during the play."),  # no participation list
        (1, "pass", "r1;r2", "c1", "AAA-1-q1 was injured during the play."),  # not on this snap's list
        (1, "run", "q1;r1", "c1", HURT_R1),  # hurt again in the same game
    ])
    assert [i.position for i in t.injuries] == ["RB", "RB"]
    assert dict(t.snaps) == {"QB": 2, "RB": 4, "CB": 3}
    assert t.counts["announced injuries"] == 6
    assert t.counts["used"] == 2
    assert t.counts["not on a run or pass snap"] == 1
    assert t.counts["K, P or LS"] == 1
    assert t.counts["not on the snap's participation list"] == 2
    assert t.counts["side-snaps without a participation list"] == 2


def test_return_and_absence_follow_later_participation():
    t = tally([
        (1, "run", "q1;r1", "c1", HURT_R1),
        (1, "punt", "r1", "c1", ""),  # back, on a punt
        (2, "run", "q1;r1", "c1", HURT_R1),
        (2, "run", "q1;r2", "c1", ""),
        (3, "run", "q1;r2", "c1", ""),
        (5, "run", "q1;r1", "c1;s1", "BBB-32-s1 was injured during the play."),
    ])
    assert t.injuries == [
        R.Injury("RB", True, True, 0, False),
        R.Injury("RB", False, False, 1, False),
        R.Injury("S", False, True, 0, True),
    ]


def test_shares_are_of_the_sides_snaps_in_clean_team_games_only():
    t = tally([
        (1, "run", "q1;r1", "c1", ""), (1, "pass", "q1;r1", "c1", ""), (1, "pass", "q1;r2", "c1", ""), (1, "pass", None, None, ""),
        (1, "punt", "r2", "c1", ""),
        (2, "run", "q1;r1", "c1", ""), (2, "no_play", "q1;r1", "c1", HURT_R1),  # an RB was hurt: not clean for RB
    ])
    assert t.shares["RB"] == [[2 / 3, 1 / 3]]
    assert t.shares["QB"] == [[1.0], [1.0]]
    assert t.shares["S"] == [[], []]


def test_an_unmatched_injury_makes_every_position_of_that_team_not_clean():
    t = tally([(1, "run", "q1;r1", "c1", "AAA-77-Who was injured during the play.")])
    assert t.shares["RB"] == [] and t.shares["QB"] == []
    assert t.shares["CB"] == [[1.0]]


def test_share_rows_count_an_unfilled_rank_as_zero():
    assert R.share_rows([[0.6, 0.4], [1.0]], 3) == [
        {"rank": 1, "share": 0.8, "teamGamesUsed": 2},
        {"rank": 2, "share": 0.2, "teamGamesUsed": 1},
        {"rank": 3, "share": 0.0, "teamGamesUsed": 0},
    ]


def test_thin_positions_are_pooled_and_named():
    t = R.Tally()
    for pos in R.POSITIONS:
        n = 150 if pos in ("QB", "TE") else R.MIN_NOT_RETURNED
        t.snaps[pos] = 10_000
        t.injuries += [R.Injury(pos, False, False, 1, False)] * n + [R.Injury(pos, True, False, 0, False)] * n
    t.season_rates = {2022: 0.954, 2023: 1.136}
    out = R.injury_rates(t, [2022, 2023], "9.9.9")
    assert "from 0.95 per 1,000 snaps in 2022 to 1.14 in 2023" in out["limits"]
    assert out["pooling"]["gamesMissedPooled"] == ["QB", "TE"]
    assert out["positions"]["QB"]["gamesMissed"]["pooledFrom"] == ["QB", "TE"]
    assert out["positions"]["QB"]["gamesMissed"]["players"] == 300
    assert out["positions"]["RB"]["gamesMissed"]["pooledFrom"] == ["RB"]
    assert out["positions"]["QB"]["injuriesPer1000Snaps"] == 30.0
    assert out["positions"]["QB"]["sameGameReturnShare"] == 0.5


# ---------------------------------------------------------------- the command


class Stub:
    version = "9.9.9"

    def __init__(self) -> None:
        self.asked: list[tuple[str, int]] = []

    def load_season(self, spec: object, season: int) -> pl.DataFrame:
        self.asked.append((spec.key, season))  # type: ignore[attr-defined]
        everyone = [(t, 1, n, f"{pos}{t}", pos, pos, None) for t in ("AAA", "BBB") for n, pos in enumerate(R.POSITIONS)]
        if spec.key == "rosters_weekly":  # type: ignore[attr-defined]
            return roster_frame(everyone)
        ids = {(t, side): ";".join(f"{p}{t}" for p in side) for t in ("AAA", "BBB") for side in (R.OFFENSE, R.DEFENSE)}
        off, dfn = ids[("AAA", R.OFFENSE)], ids[("BBB", R.DEFENSE)]
        if spec.key == "participation":  # type: ignore[attr-defined]
            return pl.DataFrame({"nflverse_game_id": ["g1"] * 2 + ["g2"], "play_id": [1, 2, 3], "offense_players": [off] * 3, "defense_players": [dfn] * 3})
        hurt = " ".join(f"{'AAA' if p in R.OFFENSE else 'BBB'}-{n}-{p} was injured during the play." for n, p in enumerate(R.POSITIONS))
        g = {"season_type": "REG", "home_team": "AAA", "away_team": "BBB", "posteam": "AAA", "defteam": "BBB", "play_type": "run"}
        return pl.DataFrame([
            {"game_id": "g1", "play_id": 1.0, "week": 1, "desc": hurt, "order_sequence": 1.0, **g},
            {"game_id": "g1", "play_id": 2.0, "week": 1, "desc": "", "order_sequence": 2.0, **g},
            {"game_id": "g2", "play_id": 3.0, "week": 2, "desc": "", "order_sequence": 3.0, **g},
        ])


def test_build_reads_only_the_kept_seasons_and_is_deterministic(tmp_path: Path):
    (tmp_path / "data/game").mkdir(parents=True)
    (tmp_path / "data/franchise").mkdir(parents=True)
    (tmp_path / "data/game/config.json").write_text(json.dumps(CONFIG), encoding="utf-8")
    (tmp_path / R.ROSTER_RULES).write_text((ROOT / R.ROSTER_RULES).read_text(encoding="utf-8"), encoding="utf-8")
    texts = []
    for _ in range(2):
        source = Stub()
        shares, rates = R.build(source, tmp_path, log=lambda _: None)
        assert {s for _, s in source.asked} == {2022, 2023}
        texts.append([(tmp_path / p).read_text(encoding="utf-8") for p in (R.SHARES_OUT, R.INJURIES_OUT)])
    assert texts[0] == texts[1]
    assert [json.loads(t) for t in texts[0]] == [shares, rates]
    assert rates["overall"]["sameGameReturnShare"] == 1.0


# ---------------------------------------------------------------- the shipped files


def shipped(path: Path) -> dict:
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


@pytest.mark.parametrize("path", [R.SHARES_OUT, R.INJURIES_OUT])
def test_shipped_files_are_labeled_sorted_and_hold_no_player(path: Path):
    text = (ROOT / path).read_text(encoding="utf-8")
    out = json.loads(text)
    assert (out["schemaVersion"], out["fitted"], out["license"], out["credit"]) == (1, True, "CC-BY-SA-4.0", R.CREDIT)
    assert out["seasons"] == list(range(2016, 2024))
    assert R.dumps(out) == text
    assert set(out["positions"]) == set(R.POSITIONS)
    assert not re.search(r"\d{2}-\d{7}|[A-Z]\.[A-Z][a-z]", text)


def test_shipped_numbers_hang_together():
    for p, v in shipped(R.SHARES_OUT)["positions"].items():
        got = [r["share"] for r in v["ranks"]]
        assert got == sorted(got, reverse=True), p
        assert sum(got) == pytest.approx(v["meanOnField"], abs=0.002), p
        assert v["teamGames"] <= shipped(R.SHARES_OUT)["totalTeamGames"]
    rates = shipped(R.INJURIES_OUT)
    assert sum(v["injuries"] for v in rates["positions"].values()) == rates["overall"]["injuries"] == rates["eventCounts"]["used"]
    for v in [rates["overall"], *rates["positions"].values()]:
        assert v["injuriesPer1000Snaps"] == round(1000 * v["injuries"] / v["snaps"], 4)
        missed = v["gamesMissed"]
        assert sum(r["probability"] for r in missed["exactly"]) + missed["tail"]["probability"] == pytest.approx(1)
        assert missed["tail"]["atLeastGames"] == len(missed["exactly"])
        assert missed["players"] >= R.MIN_NOT_RETURNED


def test_license_documents_name_the_weekly_rosters_and_both_files():
    row = next(line for line in render_licenses() if line.startswith("| Weekly rosters |"))
    assert row in (ROOT / "docs/DATA.md").read_text(encoding="utf-8")
    text = (ROOT / "DATA_LICENSE.md").read_text(encoding="utf-8")
    assert str(R.SHARES_OUT) in text and str(R.INJURIES_OUT) in text
