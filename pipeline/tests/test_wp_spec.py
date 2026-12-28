"""Win probability, M1 acceptance criteria WP1 to WP8 and WP29 (docs/specs/m3-win-probability.md).

Written from the spec, not from pipeline/game/wp.py. Where a test needs a model it reads the shipped
data/game/wp.json; the fit itself is exercised on small hand-made frames. Nothing here reads the
network or the nflverse cache.
"""

from __future__ import annotations

import copy
import hashlib
import itertools
import json
import math
import random
import re
import subprocess

import polars as pl
import pytest

from pipeline.caller.build import dumps
from pipeline.caller.config import REPO
from pipeline.game import wp as wp_mod
from pipeline.game import wp_report
from pipeline.game.decisions import HoldoutLeak

MODEL = json.loads((REPO / "data/game/wp.json").read_text())
CFG = json.loads((REPO / "data/game/config.json").read_text())
WCFG = json.loads((REPO / "data/game/wp-config.json").read_text())
TOL = json.loads((REPO / "data/game/wp-tolerances.json").read_text())
VAL = json.loads((REPO / "data/game/wp.validation.json").read_text())
SPEC_COMMIT = "a138d2f"  # the commit that holds the specs, before the build
# The build's last commit before m2/playable was merged in. WP2 is about what this build changed, so it ends here:
# against HEAD it would fail on any other feature's data edit (the live sim's data/live, 2026-12-20).
BUILD_COMMIT = "bc7946a"


def sha(path: str) -> str:
    return hashlib.sha256((REPO / path).read_bytes()).hexdigest()


def state(**kw: float) -> dict[str, float]:
    base = {"margin": 0, "secs": 1800, "ot": 0, "ydl": 60, "down": 1, "dist": 10, "pto": 3, "dto": 3, "home": 0}
    base.update(kw)
    return base


def logits(states: list[dict[str, float]]) -> list[float]:
    """The possessing team's logit for many states at once, through the module's own feature builder."""
    df = pl.DataFrame({k: [float(s[k]) for s in states] for k in ("margin", "secs", "ot", "ydl", "down", "dist", "pto", "dto", "home")})
    x = wp_mod.design(df, MODEL["features"], MODEL["constants"])
    return x.select(pl.sum_horizontal([pl.col(c) * MODEL["coefficients"][i] for i, c in enumerate(MODEL["features"])])).to_series().to_list()


def probs(states: list[dict[str, float]]) -> list[float]:
    return [1.0 / (1.0 + math.exp(-z)) for z in logits(states)]


# ---------------------------------------------------------------- WP1: the file and the fit are deterministic


def test_wp1_file_has_the_fields_the_spec_lists():
    for key in ("generated", "form", "seasons", "features", "coefficients", "constants", "clamp", "configHash", "wpConfigHash", "rows"):
        assert key in MODEL, key
    assert MODEL["generated"] is True
    assert MODEL["form"] == "logistic"
    assert len(MODEL["features"]) == len(MODEL["coefficients"])
    assert MODEL["rows"] > 100_000
    assert MODEL["clamp"] == [1, 999]


def test_wp1_hashes_name_the_config_files_as_they_are_now():
    """configHash and wpConfigHash stamp the settings the fit read; a stale file means a settings edit with no rebuild."""
    assert MODEL["configHash"] == sha("data/game/config.json")
    assert MODEL["wpConfigHash"] == sha("data/game/wp-config.json")


def synthetic_rows(n: int = 600, seed: int = 5) -> pl.DataFrame:
    rng = random.Random(seed)
    rows = []
    for i in range(n):
        margin = rng.randint(-21, 21)
        secs = rng.randint(0, 3600)
        rows.append({
            "season": rng.choice([2016, 2018, 2021, 2023]), "game_id": f"g{i // 30}", "play_id": float(i), "qtr": 1 + min(3, (3600 - secs) // 900),
            "margin": float(margin), "secs": float(secs), "ot": 0.0, "ydl": float(rng.randint(1, 99)), "down": float(rng.randint(1, 4)),
            "dist": float(rng.randint(1, 15)), "pto": float(rng.randint(0, 3)), "dto": float(rng.randint(0, 3)), "neutral": False,
            "homeHas": True, "home": float(rng.choice([-1, 0, 1])),
            "yHome": 1.0 if rng.random() < 1 / (1 + math.exp(-margin / 7)) else 0.0, "y": 0.0, "fastrHome": 0.5, "total": float(rng.randint(0, 40)),
        })
    df = pl.DataFrame(rows)
    return df.with_columns(y=pl.col("yHome"))


def test_wp1_fit_is_byte_identical_twice_and_independent_of_row_order():
    rows = synthetic_rows()
    weights = wp_mod.season_weights(CFG, [2016, 2018, 2021, 2023])
    a = wp_mod.build_model(rows, CFG, WCFG, weights)
    b = wp_mod.build_model(rows, CFG, WCFG, weights)
    shuffled = rows.sample(fraction=1.0, shuffle=True, seed=3)
    c = wp_mod.build_model(shuffled, CFG, WCFG, weights)
    assert dumps(a) == dumps(b)
    assert a["coefficients"] == c["coefficients"], "the fit must not depend on row order"


# ---------------------------------------------------------------- WP2: nothing that existed before changes


UNCHANGED = [
    "data/game/config.json", "data/game/ep.json", "data/game/tempo.json", "data/game/timeouts.json", "data/game/onside.json",
    "data/game/league.json", "test/fixtures/m2-baseline-digests.json",
]


def git(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["git", *args], cwd=REPO, capture_output=True, text=True)


def test_wp2_existing_data_files_are_byte_identical_to_before_the_build():
    if any(git("cat-file", "-e", c).returncode != 0 for c in (SPEC_COMMIT, BUILD_COMMIT)):
        pytest.skip("git history is not available")
    changed = git("diff", "--name-only", SPEC_COMMIT, BUILD_COMMIT, "--", "data", "test/fixtures").stdout.split()
    assert "data/game/wp.json" in changed, "the range must hold the build"
    # Added files are fine; a data file or fixture that existed before the build and was edited is not.
    existed = [f for f in changed if git("cat-file", "-e", f"{SPEC_COMMIT}:{f}").returncode == 0]
    assert existed == [], f"files that existed before the build changed: {existed}"
    for f in UNCHANGED:
        assert f not in changed, f


# ---------------------------------------------------------------- WP3: 2016 to 2023 only


def test_wp3_the_shipped_fit_names_exactly_the_training_seasons():
    assert MODEL["seasons"] == list(range(2016, 2024))
    assert VAL["holdoutSeasons"] == [2024, 2025]
    assert VAL["trainingSeasons"] == MODEL["seasons"]


def test_wp3_a_holdout_season_row_never_reaches_the_fit():
    rows = synthetic_rows()
    leak = rows.head(40).with_columns(season=pl.lit(2024, dtype=pl.Int64), yHome=pl.lit(1.0), y=pl.lit(1.0))
    with_leak = pl.concat([rows, leak])
    weights = wp_mod.season_weights(CFG, [2016, 2018, 2021, 2023, 2024])
    clean = wp_mod.training_rows(rows, CFG)
    dirty = wp_mod.training_rows(with_leak, CFG)
    assert dirty["season"].max() <= 2023
    assert dirty.height == clean.height
    assert wp_mod.build_model(dirty, CFG, WCFG, weights)["coefficients"] == wp_mod.build_model(clean, CFG, WCFG, weights)["coefficients"]


def test_wp3_the_holdout_guard_is_wired_into_the_fit_path():
    """If the configured training window ever reaches 2024 the build must fail, not train on it."""
    bad = copy.deepcopy(CFG)
    bad["seasons"]["to"] = 2024
    rows = synthetic_rows().with_columns(season=pl.lit(2024, dtype=pl.Int64))
    with pytest.raises(HoldoutLeak):
        wp_mod.training_rows(rows, bad)


# ---------------------------------------------------------------- WP4: symmetry


GRID = [
    state(margin=m, secs=s, ydl=y, down=d, dist=dist, pto=pto, dto=dto)
    for m, s, y, d, dist, pto, dto in itertools.product([-21, -7, -3, 0, 1, 3, 10], [3000, 1200, 300, 40], [5, 50, 95], [1, 3, 4], [2, 10], [0, 3], [1, 3])
]


def test_wp4_neutral_site_swap_returns_one_minus():
    """Home has the ball in state s; the mirror image is the away team with the ball in the same state from its own view."""
    for s, p in zip(GRID[::3], probs(GRID[::3])):
        home_view = wp_mod.home_wp_of(s, MODEL, True)
        away_view = wp_mod.home_wp_of(s, MODEL, False)
        assert abs(home_view - p) < 1e-9
        assert abs((home_view + away_view) - 1.0) < 1e-9


def test_wp4_home_term_is_antisymmetric_in_the_home_flag():
    """With a home term: flipping the home flag mirrors the home term's effect about the neutral value."""
    for s in GRID[::11]:
        up, mid, down = logits([{**s, "home": 1}, {**s, "home": 0}, {**s, "home": -1}])
        assert abs((up - mid) + (down - mid)) < 1e-9
        assert up > mid > down, "the fitted home term must favor the home team"


def test_wp4_start_point_is_even_at_a_neutral_site_and_mirrors_with_a_home_term():
    assert abs(wp_mod.start_wp(MODEL, 0.0) - 0.5) < 1e-9
    assert wp_mod.start_wp(MODEL, 1.0) > 0.5
    assert abs(wp_mod.start_wp(MODEL, 1.0) + wp_mod.start_wp(MODEL, -1.0) - 1.0) < 1e-9


# ---------------------------------------------------------------- WP5: monotonicity (time rule narrowed 2026-12-19)

MARGINS = sorted(set(range(-24, 25, 3)) | {-1, 1, 2})  # the dense grid is in the TS tests (packages/sim/test/wp)
TIMES = [3600, 2400, 1200, 600, 300, 120, 60, 20, 5]
FIELD = [(y, d, dist) for y in (5, 25, 50, 75, 95) for d, dist in ((1, 10), (3, 4), (4, 2))]


def test_wp5_a_larger_lead_never_lowers_the_leaders_wp():
    bad = []
    for s, y, d, pto, dto, home in itertools.product(TIMES, (5, 50, 95), (1, 4), (0, 3), (0, 3), (-1, 0, 1)):
        sts = [state(margin=m, secs=s, ydl=y, down=d, dist=5, pto=pto, dto=dto, home=home) for m in MARGINS]
        p = probs(sts)
        # The possessing team's WP, then the leader's: possessing team leads for margin > 0, trails for margin < 0.
        for i in range(1, len(MARGINS)):
            m0, m1 = MARGINS[i - 1], MARGINS[i]
            if m0 >= 1 and p[i] < p[i - 1] - 1e-12:  # the possessing leader leads by more
                bad.append(("lead", s, y, d, pto, dto, home, m0, m1, p[i - 1] - p[i]))
            if m1 <= -1 and p[i] < p[i - 1] - 1e-12:  # the possessing trailer trails by less; the defense (leader) must not gain
                bad.append(("trail", s, y, d, pto, dto, home, m0, m1, p[i - 1] - p[i]))
    assert not bad[:5], f"{len(bad)} violations, first: {bad[:5]}"


def test_wp5_a_larger_lead_never_lowers_the_leaders_wp_across_zero():
    """The step from level (0) to ahead (1) is in the same rule: a one-point lead is a larger lead than none."""
    bad = []
    for s, y, d, pto, dto in itertools.product(TIMES, (5, 50, 95), (1, 4), (0, 3), (0, 3)):
        a, b = probs([state(margin=0, secs=s, ydl=y, down=d, dist=5, pto=pto, dto=dto), state(margin=1, secs=s, ydl=y, down=d, dist=5, pto=pto, dto=dto)])
        if b < a - 1e-12:
            bad.append((s, y, d, pto, dto, a - b))
    assert not bad[:5], f"{len(bad)} violations, first: {bad[:5]}"


def _more_time_helps_the_leader(margin: int, leader_has_ball: bool) -> list[tuple]:
    """Pairs (less time, more time) where less time gave the leader a lower WP. The leader's WP is the
    possessing team's when it leads, 1 minus it when the trailing team has the ball."""
    out = []
    for y, d, dist, pto, dto, home in itertools.product((5, 50, 95), (1, 3, 4), (2, 10), (0, 3), (0, 3), (0, 1)):
        sts = [state(margin=margin if leader_has_ball else -margin, secs=t, ydl=y, down=d, dist=dist, pto=pto, dto=dto, home=home) for t in TIMES_FINE]
        p = probs(sts)
        lead = p if leader_has_ball else [1 - x for x in p]
        for i in range(1, len(lead)):
            if lead[i - 1] < lead[i] - 1e-12:
                out.append((margin, y, d, dist, pto, dto, home, TIMES_FINE[i - 1], TIMES_FINE[i], round(lead[i] - lead[i - 1], 5)))
    return out


TIMES_FINE = list(range(5, 3601, 100))  # least time first


def test_wp5_less_time_with_a_lead_never_lowers_it_when_the_trailing_team_needs_more_than_one_score():
    """Narrowed by the lead 2026-12-19 (DECISIONS.md, 'WP5 time rule narrowed'): the time rule holds where the
    trailing team needs more than one score. A deficit of 9 or more is two scores."""
    bad = [v for m in (9, 10, 14, 17, 21, 28) for v in _more_time_helps_the_leader(m, leader_has_ball=False)]
    assert not bad[:5], f"{len(bad)} violations, first: {bad[:5]}"


def test_wp5_less_time_with_a_lead_never_lowers_it_when_the_leader_has_the_ball_and_leads_by_two_or_more():
    bad = [v for m in (2, 3, 4, 5, 7, 8, 10, 14, 21) for v in _more_time_helps_the_leader(m, leader_has_ball=True)]
    assert not bad[:5], f"{len(bad)} violations, first: {bad[:5]}"


def test_wp5_less_time_with_a_one_point_lead_and_the_ball_never_lowers_it():
    """The narrowed rule's other half read literally: the leader has the ball. The ruling's own text says
    a 1-point leader with the ball slips (by at most 0.0115) in the fit; this test holds the rule as written."""
    bad = _more_time_helps_the_leader(1, leader_has_ball=True)
    assert not bad[:5], f"{len(bad)} violations (largest {max((v[-1] for v in bad), default=0)}), first: {bad[:5]}"


def test_wp5_first_and_ten_at_the_opponents_five_is_at_least_first_and_ten_at_your_own_five():
    bad = []
    for m, s, pto, dto, home in itertools.product(MARGINS, TIMES, (0, 3), (0, 3), (-1, 0, 1)):
        far, near = probs([state(margin=m, secs=s, ydl=95, down=1, dist=10, pto=pto, dto=dto, home=home), state(margin=m, secs=s, ydl=5, down=1, dist=10, pto=pto, dto=dto, home=home)])
        if near < far - 1e-12:
            bad.append((m, s, pto, dto, home, far - near))
    assert not bad[:5], f"{len(bad)} violations, first: {bad[:5]}"


# ---------------------------------------------------------------- WP6: the report is generated, not typed


def test_wp6_report_is_the_rendered_committed_json():
    assert (REPO / "docs/WP_REPORT.md").read_text() == wp_report.render_files(REPO)


def test_wp6_report_has_every_section_and_names_the_holdout():
    text = (REPO / "docs/WP_REPORT.md").read_text()
    for heading in ("## Holdout calibration (gated)", "## Brier and log loss", "## By game phase (holdout, not gated)", "## Overtime calibration (holdout, not gated)", "## Sim diagnostic (not gated)"):
        assert heading in text, heading
    assert "Holdout seasons: 2024, 2025" in text
    for baseline in ("Always 0.5", "Margin and time only", "nflfastR"):
        assert baseline in text, baseline
    assert "Log loss" in text
    for bin_label in ("bottom 1%", "top 1%", "0.0-0.1", "0.9-1.0"):
        assert bin_label in text, bin_label


# ---------------------------------------------------------------- WP7: the gate


def test_wp7_tolerances_file_matches_the_hash_recorded_in_decisions_and_the_validation():
    decisions = (REPO / "docs/DECISIONS.md").read_text()
    digest = sha("data/game/wp-tolerances.json")
    assert digest in decisions, "the pre-registered hash must be in DECISIONS.md and equal the file's"
    assert VAL["tolerancesSha256"] == digest, "the holdout was run against a different tolerances file"


def test_wp7_gated_metrics_pass_when_recomputed_from_the_validation_numbers():
    recomputed = wp_mod.gate(VAL["calibration"], VAL["scores"], TOL)
    failed = [g for g in recomputed if g["status"] == "fail"]
    assert failed == [], failed
    assert any(g["id"] == "brier.vsMarginTime" and g["status"] == "pass" for g in recomputed)
    assert any(g["id"] == "brier.vsTraining" and g["status"] == "pass" for g in recomputed)
    assert sum(1 for g in recomputed if g["id"].startswith("bin.") and g["status"] == "pass") >= 5


def test_wp7_tolerance_values_are_the_leads_preregistered_numbers():
    g = TOL["gate"]
    assert (g["binMinGames"], g["binMaxGap"], g["brierBetterThanMarginTime"], g["brierWithinTraining"]) == (100, 0.04, 0.002, 0.010)
    assert TOL["holdoutSeasons"] == [2024, 2025]


def test_wp7_the_model_beats_the_baselines_it_is_reported_against():
    ho = VAL["scores"]["holdout"]
    assert ho["model"]["brier"] < ho["always50"]["brier"]
    assert ho["model"]["brier"] < ho["marginTime"]["brier"] - 0.002 + 1e-12


# ---------------------------------------------------------------- WP8 and WP29: documents


def test_wp8_model_md_has_a_win_probability_section_labeled_mixed():
    text = (REPO / "docs/MODEL.md").read_text()
    i = text.index("## Win probability")
    section = text[i : text.find("\n## ", i + 5) if text.find("\n## ", i + 5) != -1 else None]
    assert "Mixed" in section or "mixed" in section
    assert "Fitted" in section and "Designed" in section


def test_wp8_data_license_names_wp_json():
    assert "data/game/wp.json" in (REPO / "DATA_LICENSE.md").read_text()


def test_wp29_decisions_roadmap_and_recommendations_carry_the_pointers():
    decisions = (REPO / "docs/DECISIONS.md").read_text()
    assert re.search(r"Post-game win probability is the one allowed use; pregame WP stays out", decisions)
    assert "m3-win-probability.md" in (REPO / "docs/ROADMAP.md").read_text()
    rec = (REPO / "docs/specs/m3-recommendations.md").read_text()
    assert "m3-win-probability.md" in rec
