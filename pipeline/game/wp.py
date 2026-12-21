"""Win probability (M3, docs/specs/m3-win-probability.md): a logistic regression fitted by Newton (IRLS)
steps with a small L2 term to 2016-2023 regular-season scrimmage snaps, from the possessing team's view,
target the possessing team's final result (win 1, tie 0.5, loss 0). The fit is mixed (docs/MODEL.md
"Win probability"): the coefficients are fitted, the feature list, the clamp and how a game maps to
points are designed.

Polars holds the rows and builds the feature columns; the standard library does the linear solve.
The feature formulas below are mirrored in packages/sim/src/wp/model.ts; data/game/wp.json carries a
golden list of states and values the TS tests check against.
"""

from __future__ import annotations

import hashlib
import json
import math
import random
from collections.abc import Callable
from pathlib import Path
from typing import Any

import polars as pl

from pipeline.caller.load import Source, spec
from pipeline.game.decisions import check_holdout

SNAPS = ("run", "pass", "qb_kneel", "qb_spike", "punt", "field_goal")
LOAD_COLS = [
    "game_id", "play_id", "season", "season_type", "qtr", "down", "ydstogo", "yardline_100", "game_seconds_remaining",
    "posteam", "defteam", "home_team", "location", "play_type", "score_differential", "posteam_score", "defteam_score",
    "posteam_timeouts_remaining", "defteam_timeouts_remaining", "result", "wp", "two_point_attempt", "extra_point_attempt",
    "field_goal_result",
]


# ---------------------------------------------------------------- rows


def season_snaps(pbp: pl.DataFrame) -> pl.DataFrame:
    """One row per regular-season scrimmage snap (no tries, no kickoffs), in play order, in the
    possessing team's view, with the home result and nflfastR's `wp` turned to the home view."""
    df = pbp.select([pl.col(c) if c in pbp.columns else pl.lit(None).alias(c) for c in LOAD_COLS])
    # Who receives the second-half kickoff: the receiving team of the game's first third-quarter kickoff
    # (`posteam` names the receiving team on a kickoff row, docs/DATA.md).
    second_half = (df.filter((pl.col("season_type") == "REG") & (pl.col("qtr") == 3) & (pl.col("play_type") == "kickoff") & pl.col("posteam").is_not_null())
                   .sort(["game_id", "play_id"]).group_by("game_id", maintain_order=True).agg(pl.col("posteam").first().alias("receives2HTeam")))
    is_try = (pl.col("two_point_attempt").cast(pl.Float64).fill_null(0) == 1) | (pl.col("extra_point_attempt").cast(pl.Float64).fill_null(0) == 1)
    df = df.filter((pl.col("season_type") == "REG") & pl.col("play_type").is_in(list(SNAPS)) & pl.col("down").is_not_null() & ~is_try
                   & (pl.col("ydstogo") >= 1) & pl.col("posteam").is_not_null()).sort(["game_id", "play_id"])
    df = df.join(second_half, on="game_id", how="left")
    home_has = pl.col("posteam") == pl.col("home_team")
    neutral = pl.col("location") == "Neutral"
    result = pl.col("result").cast(pl.Float64)
    y_home = pl.when(result > 0).then(1.0).when(result < 0).then(0.0).otherwise(0.5)
    return df.select(
        pl.col("season").cast(pl.Int64),
        pl.col("game_id").cast(pl.String),
        pl.col("play_id").cast(pl.Float64),
        pl.col("qtr").cast(pl.Int64).alias("qtr"),
        pl.col("score_differential").cast(pl.Float64).alias("margin"),
        pl.col("game_seconds_remaining").cast(pl.Float64).alias("secs"),
        (pl.col("qtr").cast(pl.Int64) >= 5).cast(pl.Float64).alias("ot"),
        pl.col("yardline_100").cast(pl.Float64).alias("ydl"),
        pl.col("down").cast(pl.Float64).alias("down"),
        pl.col("ydstogo").cast(pl.Float64).alias("dist"),
        pl.col("posteam_timeouts_remaining").cast(pl.Float64).clip(0, None).alias("pto"),
        pl.col("defteam_timeouts_remaining").cast(pl.Float64).clip(0, None).alias("dto"),
        neutral.alias("neutral"),
        home_has.alias("homeHas"),
        # Home is +1 when the possessing team is at home, -1 when it is away, 0 at a neutral site.
        pl.when(neutral).then(0.0).when(home_has).then(1.0).otherwise(-1.0).alias("home"),
        y_home.alias("yHome"),
        pl.when(home_has).then(y_home).otherwise(1.0 - y_home).alias("y"),
        pl.when(home_has).then(pl.col("wp").cast(pl.Float64)).otherwise(1.0 - pl.col("wp").cast(pl.Float64)).alias("fastrHome"),
        (pl.col("posteam_score").cast(pl.Float64).fill_null(0) + pl.col("defteam_score").cast(pl.Float64).fill_null(0)).alias("total"),
        # +1 when the possessing team receives the second-half kickoff, -1 when the other team does, 0 in
        # the second half, overtime, or a game with no third-quarter kickoff row.
        pl.when((pl.col("qtr") <= 2) & pl.col("receives2HTeam").is_not_null())
        .then(pl.when(pl.col("posteam") == pl.col("receives2HTeam")).then(1.0).otherwise(-1.0)).otherwise(0.0).alias("r2h"),
        pl.col("play_type").cast(pl.String).alias("playType"),
        ((pl.col("play_type") == "field_goal") & (pl.col("field_goal_result") == "made")).fill_null(False).alias("fgMade"),
    )


def load_snaps(source: Source, seasons: list[int], log: Callable[[str], None] | None = None) -> pl.DataFrame:
    frames = []
    for s in seasons:
        if log:
            log(f"win probability: loading {s}")
        frames.append(season_snaps(source.load_season(spec("pbp"), s)))
    return pl.concat(frames, how="vertical_relaxed")


# ---------------------------------------------------------------- features (mirrored in TS)


def _features(c: dict[str, float]) -> dict[str, Callable[[], pl.Expr]]:
    """Each feature from the possessing team's view. tau is the share of regulation left (in overtime,
    the overtime seconds left over the regulation length); late = 1 / sqrt(tau + timeK) grows as the
    game runs out."""
    tau = pl.col("secs") / c["seconds"]
    kneel = ((pl.col("margin") > 0) & (pl.col("ot") == 0) & (pl.col("secs") <= c["playClock"] * (5.0 - pl.col("down") - pl.col("dto")).clip(0, None))).cast(pl.Float64)
    late = 1.0 / (tau + c["timeK"]).sqrt()
    margin = pl.col("margin") / c["marginScale"]
    yards = pl.col("ydl") / c["yardScale"]
    regulation = pl.col("ot") == 0

    def run_out() -> pl.Expr:
        # Graded: the leader has the ball in regulation; `burn` is the clock he can run before the defense
        # gets it back: a play clock between each of his snaps left in the series (5 - down snaps, so
        # 4 - down gaps) that the defense's timeouts don't stop, plus a few seconds per snap. 1 when the
        # time left is within burn, falling to 0 over kneelRamp more seconds.
        snaps = 5.0 - pl.col("down")
        burn = c["playClock"] * (snaps - 1.0 - pl.col("dto")).clip(0, None) + c["kneelSeconds"] * snaps
        graded = (1.0 - (pl.col("secs") - burn) / c["kneelRamp"]).clip(0.0, 1.0)
        return pl.when((pl.col("margin") > 0) & regulation).then(graded).otherwise(0.0)

    def half_end() -> pl.Expr:
        # 1 at the end of the first half, falling to 0 halfEnd seconds before it.
        half = c["seconds"] / 2.0
        return pl.when(regulation & (pl.col("secs") > half)).then((1.0 - (pl.col("secs") - half) / c["halfEnd"]).clip(0.0, 1.0)).otherwise(0.0)

    def tied_end() -> pl.Expr:
        # A tie in regulation: 1 at the end of regulation, falling to 0 tiedEnd seconds before it.
        return pl.when(regulation & (pl.col("margin") == 0)).then((1.0 - pl.col("secs") / c.get("tiedEnd", 60.0)).clip(0.0, 1.0)).otherwise(0.0)

    sharp = 1.0 / (tau + c.get("timeKSharp", 1.0)).sqrt()
    return {
        "possession": lambda: pl.lit(1.0),
        "margin": lambda: margin,
        "marginLate": lambda: margin * late,
        "possessionLate": lambda: late,
        # Designed: the team with the ball leads in regulation and can snap until the clock runs out,
        # one play clock per snap, before the defense's timeouts stop it (snaps left = 5 - down).
        "kneelOut": lambda: kneel,
        # Field position, down and distance count only when the leader can't kneel out: once he can, they
        # don't matter (and a kneel-out's next snap must not lower his WP, spec WP16).
        "down3Live": lambda: (pl.col("down") == 3).cast(pl.Float64) * (1.0 - kneel),
        "down4Live": lambda: (pl.col("down") == 4).cast(pl.Float64) * (1.0 - kneel),
        "yardsLive": lambda: yards * (1.0 - kneel),
        "yardsLateLive": lambda: yards * late * (1.0 - kneel),
        "distanceLive": lambda: pl.col("dist").clip(None, c["distanceCap"]) / c["distanceScale"] * (1.0 - kneel),
        "home": lambda: pl.col("home"),
        "overtime": lambda: pl.col("ot"),
        # The graded run-out and the terms it switches off (M3 fix round, 2026-12-20).
        "runOut": run_out,
        "yardsFree": lambda: yards * (1.0 - run_out()),
        "yardsLateFree": lambda: yards * late * (1.0 - run_out()),
        "yardsLateLead": lambda: yards * late * (1.0 - run_out()) * (pl.col("margin") > 0).cast(pl.Float64),
        "yardsLateNoLead": lambda: yards * late * (pl.col("margin") <= 0).cast(pl.Float64),
        "down3Free": lambda: (pl.col("down") == 3).cast(pl.Float64) * (1.0 - run_out()),
        "down4Free": lambda: (pl.col("down") == 4).cast(pl.Float64) * (1.0 - run_out()),
        "distanceFree": lambda: pl.col("dist").clip(None, c["distanceCap"]) / c["distanceScale"] * (1.0 - run_out()),
        "leadLate": lambda: (pl.col("margin") > 0).cast(pl.Float64) * late,
        "trailLate": lambda: (pl.col("margin") < 0).cast(pl.Float64) * late,
        "marginSharp": lambda: margin * sharp,
        "receives2H": lambda: pl.col("r2h"),
        "tiedEnd": tied_end,
        "tiedEndYards": lambda: tied_end() * yards,
        "tiedLate": lambda: ((pl.col("margin") == 0) & regulation).cast(pl.Float64) * late,
        "tiedYardsLate": lambda: ((pl.col("margin") == 0) & regulation).cast(pl.Float64) * yards * late,
        "halfEnd": half_end,
        "halfEndYards": lambda: half_end() * yards,
        "yards": lambda: yards,
        "yardsLate": lambda: yards * late,
        "down3": lambda: (pl.col("down") == 3).cast(pl.Float64),
        "down4": lambda: (pl.col("down") == 4).cast(pl.Float64),
        "distance": lambda: pl.col("dist").clip(None, c["distanceCap"]) / c["distanceScale"],
    }


FEATURE_NAMES = tuple(_features({"seconds": 1, "timeK": 1, "marginScale": 1, "yardScale": 1, "distanceCap": 1, "distanceScale": 1, "playClock": 1}))


def design(rows: pl.DataFrame, names: list[str], consts: dict[str, float]) -> pl.DataFrame:
    f = _features(consts)
    unknown = [n for n in names if n not in f]
    if unknown:
        raise ValueError(f"unknown win probability features {unknown}")
    return rows.select([f[n]().cast(pl.Float64).alias(n) for n in names])


# ---------------------------------------------------------------- fit


def _solve(a: list[list[float]], b: list[float]) -> list[float]:
    """Gaussian elimination with partial pivoting. a is small (one row per feature)."""
    n = len(b)
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for col in range(n):
        piv = max(range(col, n), key=lambda r: abs(m[r][col]))
        if abs(m[piv][col]) < 1e-300:
            raise ValueError("singular win probability design")
        m[col], m[piv] = m[piv], m[col]
        for r in range(col + 1, n):
            k = m[r][col] / m[col][col]
            if k:
                for j in range(col, n + 1):
                    m[r][j] -= k * m[col][j]
    x = [0.0] * n
    for r in range(n - 1, -1, -1):
        x[r] = (m[r][n] - math.fsum(m[r][j] * x[j] for j in range(r + 1, n))) / m[r][r]
    return x


def _sum(s: pl.Series) -> float:
    # math.fsum is exact, so the fit does not depend on the summation order (byte-identical rebuilds).
    return math.fsum(s.to_list())


def fit_logistic(x: pl.DataFrame, y: pl.Series, w: pl.Series, l2: float, *, max_iter: int = 50, tol: float = 1e-10, exact: bool = True) -> list[float]:
    """Weighted logistic regression with a fractional target, by Newton steps; penalty l2 x |beta|^2 / 2.
    `exact`: sums by math.fsum, so the shipped fit is byte-identical on every rebuild; False sums in
    polars, faster and good to about 1e-12, for the feature selection's many fits (wp_select.py)."""
    names = x.columns
    total = _sum if exact else (lambda s: float(s.sum()))
    n = len(names)
    beta = [0.0] * n
    frame = x.with_columns(_y=y, _w=w)
    for _ in range(max_iter):
        eta = pl.sum_horizontal([pl.col(c) * beta[i] for i, c in enumerate(names)])
        step = frame.with_columns(_p=1.0 / (1.0 + (-eta).exp()))
        step = step.with_columns(_r=pl.col("_w") * (pl.col("_y") - pl.col("_p")), _h=pl.col("_w") * pl.col("_p") * (1.0 - pl.col("_p")))
        g = [total(step.select(pl.col("_r") * pl.col(c)).to_series()) - l2 * beta[i] for i, c in enumerate(names)]
        h = [[0.0] * n for _ in range(n)]
        for i in range(n):
            for j in range(i, n):
                v = total(step.select(pl.col("_h") * pl.col(names[i]) * pl.col(names[j])).to_series())
                h[i][j] = h[j][i] = v + (l2 if i == j else 0.0)
        delta = _solve(h, g)
        beta = [b + d for b, d in zip(beta, delta)]
        if max(abs(d) for d in delta) < tol:
            break
    return beta


def season_weights(cfg: dict[str, Any], seasons: list[int]) -> dict[int, float]:
    s = cfg["seasons"]
    return {x: 0.5 ** ((s["weightAnchor"] - x) / s["halfLifeSeasons"]) for x in seasons}


def training_rows(rows: pl.DataFrame, cfg: dict[str, Any]) -> pl.DataFrame:
    s = cfg["seasons"]
    train = rows.filter(pl.col("season").is_between(s["from"], s["to"]))
    check_holdout(set(train["season"].unique().to_list()), s["neverTrainFrom"])
    # The home term is not fitted from 2020 (no crowds; config homeFieldExclude) or neutral sites: their
    # home feature is 0, so they inform every other coefficient and not the home one.
    return train.with_columns(home=pl.when(pl.col("season").is_in(list(s["homeFieldExclude"]))).then(0.0).otherwise(pl.col("home")))


def fit_model(train: pl.DataFrame, names: list[str], consts: dict[str, float], l2: float, weights: dict[int, float], *, exact: bool = True) -> list[float]:
    x = design(train, names, consts)
    w = train.select(pl.col("season").replace_strict(weights, return_dtype=pl.Float64)).to_series()
    return fit_logistic(x, train["y"], w, l2, exact=exact)


def opening_spot(train: pl.DataFrame, weights: dict[int, float]) -> float:
    """The season-weighted mean line of scrimmage (yards from the offense's own goal) of each game's
    first snap at 0 to 0 in the first quarter: where the opening drive starts."""
    first = train.filter((pl.col("qtr") == 1) & (pl.col("total") == 0)).group_by("game_id").agg(pl.col("season").first(), pl.col("ydl").sort_by("play_id").first())
    first = first.sort("game_id")
    num = math.fsum(weights[s] * (100.0 - y) for s, y in first.select("season", "ydl").iter_rows())
    den = math.fsum(weights[s] for s in first["season"].to_list())
    return num / den


# ---------------------------------------------------------------- the model as shipped


def _r(x: float) -> float:
    return float(f"{x:.12g}")


def build_model(train: pl.DataFrame, cfg: dict[str, Any], wcfg: dict[str, Any], weights: dict[int, float]) -> dict[str, Any]:
    s = cfg["seasons"]
    names = list(wcfg["features"])
    beta = fit_model(train, names, wcfg["constants"], wcfg["l2"], weights)
    return {
        "generated": True,
        "form": "logistic",
        "seasons": list(range(s["from"], s["to"] + 1)),
        "features": names,
        "coefficients": [_r(b) for b in beta],
        "constants": wcfg["constants"],
        "clamp": wcfg["clamp"],
        "openingSpot": round(opening_spot(train, weights), 1),
        "rows": train.height,
        "homeTermExcludes": {"seasons": list(s["homeFieldExclude"]), "neutralSite": True},
    }


STATE_KEYS = ("margin", "secs", "ot", "ydl", "down", "dist", "pto", "dto", "home")


def logit_of(state: dict[str, float], model: dict[str, Any]) -> float:
    """state: margin, secs, ot, ydl, down, dist, pto, dto, home, from the possessing team's view."""
    row = pl.DataFrame({k: [float(state[k])] for k in STATE_KEYS})
    x = design(row, model["features"], model["constants"]).row(0)
    return math.fsum(b * v for b, v in zip(model["coefficients"], x))


def wp_of(state: dict[str, float], model: dict[str, Any]) -> float:
    """The possessing team's win probability, unclamped."""
    return 1.0 / (1.0 + math.exp(-logit_of(state, model)))


def home_wp_of(state: dict[str, float], model: dict[str, Any], home_has: bool) -> float:
    p = wp_of(state, model)
    return p if home_has else 1.0 - p


def start_wp(model: dict[str, Any], home: float) -> float:
    """The start point (spec, Data contract): first and 10 at the opening spot, 0 to 0, full time and
    timeouts; the average of the home team's WP with the ball to home and with the ball to away."""
    st = {"margin": 0, "secs": model["constants"]["seconds"], "ot": 0, "ydl": 100 - model["openingSpot"], "down": 1, "dist": 10, "pto": 3, "dto": 3}
    return (wp_of({**st, "home": home}, model) + 1.0 - wp_of({**st, "home": -home}, model)) / 2.0


def golden_states(model: dict[str, Any]) -> list[dict[str, Any]]:
    """A fixed grid the TS evaluator must reproduce (model.ts, within 1e-9)."""
    out = []
    for margin, secs, ot, ydl, down, dist, pto, dto, home in [
        (0, 3600, 0, 75, 1, 10, 3, 3, 1), (0, 3600, 0, 75, 1, 10, 3, 3, 0), (0, 3600, 0, 75, 1, 10, 3, 3, -1),
        (7, 1800, 0, 40, 2, 6, 2, 3, 1), (-3, 300, 0, 25, 3, 4, 1, 2, -1), (-7, 120, 0, 60, 4, 12, 0, 1, 1),
        (3, 30, 0, 95, 1, 10, 0, 0, 0), (-1, 5, 0, 5, 1, 5, 1, 0, 1), (14, 900, 0, 50, 3, 25, 3, 1, -1),
        (0, 600, 1, 70, 1, 10, 2, 2, 1), (-3, 240, 1, 35, 2, 7, 1, 2, -1), (21, 60, 0, 80, 1, 10, 3, 0, 0),
        (-28, 2000, 0, 10, 4, 1, 3, 3, 1), (0, 0, 0, 50, 1, 10, 0, 0, 0), (-2, 1, 0, 99, 1, 10, 0, 3, -1),
        (3, 80, 0, 70, 1, 10, 3, 1, 1), (3, 81, 0, 70, 1, 10, 3, 1, 1), (1, 40, 0, 60, 4, 2, 0, 0, -1),
        (1, 70, 0, 71, 3, 12, 2, 0, 1), (1, 70, 0, 71, 3, 12, 2, 1, 1), (2, 3, 0, 30, 4, 25, 0, 0, 0),
        # Run-out ramp (designed: 40*(4 - down - dto) + 2*(5 - down) seconds, then 40 more): inside, midway, past it.
        (2, 84, 0, 80, 2, 10, 3, 0, 1), (2, 104, 0, 80, 2, 10, 3, 0, 1), (2, 130, 0, 80, 2, 10, 3, 0, 1),
        # The end of the first half: 1:00 and 3:00 before it.
        (0, 1860, 0, 30, 1, 10, 2, 2, 1), (-4, 1980, 0, 70, 2, 8, 1, 3, -1),
    ]:
        st = {"margin": margin, "secs": secs, "ot": ot, "ydl": ydl, "down": down, "dist": dist, "pto": pto, "dto": dto, "home": home}
        out.append({"state": st, "logit": _r(logit_of(st, model))})
    return out


# ---------------------------------------------------------------- evaluation


def predict_home(rows: pl.DataFrame, names: list[str], consts: dict[str, float], beta: list[float], clamp: list[int]) -> pl.Series:
    x = design(rows, names, consts)
    eta = x.select(pl.sum_horizontal([pl.col(c) * beta[i] for i, c in enumerate(names)])).to_series()
    p = 1.0 / (1.0 + (-eta).exp())
    lo, hi = clamp[0] / 1000.0, clamp[1] / 1000.0
    home = pl.Series(rows["homeHas"].to_list())
    out = pl.select(pl.when(home).then(p).otherwise(1.0 - p)).to_series().clip(lo, hi)
    return out.alias("pred")


def _brier_logloss(pred: list[float], y: list[float], clamp: list[int]) -> tuple[float, float]:
    lo, hi = clamp[0] / 1000.0, clamp[1] / 1000.0
    n = len(y)
    br = math.fsum((p - t) ** 2 for p, t in zip(pred, y)) / n
    ll = -math.fsum(t * math.log(min(max(p, lo), hi)) + (1 - t) * math.log(1 - min(max(p, lo), hi)) for p, t in zip(pred, y)) / n
    return br, ll


PHASES = (
    ("firstHalf", "First half", lambda q, s: q <= 2),
    ("thirdQuarter", "Third quarter", lambda q, s: q == 3),
    ("fourthEarly", "Fourth quarter, more than 5:00 left", lambda q, s: q == 4 and s > 300),
    ("final5", "Final 5:00", lambda q, s: q == 4 and s <= 300),
    ("overtime", "Overtime", lambda q, s: q >= 5),
)


def bins_of(tol: dict[str, Any]) -> list[tuple[str, float, float]]:
    out = [("bottom1", 0.0, 0.01)]
    width = 1.0 / tol["calibration"]["bins"]
    for i in range(tol["calibration"]["bins"]):
        lo, hi = round(i * width, 10), round((i + 1) * width, 10)
        out.append((f"{lo:.1f}-{hi:.1f}", lo, hi))
    out.append(("top1", 0.99, 1.0))
    return out


def _in_bin(p: float, lo: float, hi: float) -> bool:
    return lo <= p < hi or (hi == 1.0 and p == 1.0)


def calibration(pred: list[float], y: list[float], games: list[str], tol: dict[str, Any]) -> list[dict[str, Any]]:
    c = tol["calibration"]
    rng = random.Random(c["bootstrapSeed"])
    order = sorted(set(games))
    gi = {g: i for i, g in enumerate(order)}
    out = []
    for key, lo, hi in bins_of(tol):
        per: dict[int, list[float]] = {}
        for p, t, g in zip(pred, y, games):
            if _in_bin(p, lo, hi):
                a = per.setdefault(gi[g], [0.0, 0.0, 0.0])
                a[0] += p
                a[1] += t
                a[2] += 1
        snaps = sum(int(a[2]) for a in per.values())
        row: dict[str, Any] = {"bin": key, "lo": lo, "hi": hi, "snaps": snaps, "games": len(per)}
        if snaps == 0:
            row.update(predicted=None, actual=None, gap=None, gapLo=None, gapHi=None)
            out.append(row)
            continue
        pm = math.fsum(a[0] for a in per.values()) / snaps
        am = math.fsum(a[1] for a in per.values()) / snaps
        # Bootstrap by game: every holdout game is one draw, with all its snaps in this bin.
        gaps = []
        for _ in range(c["bootstrapReps"]):
            sp = st = sn = 0.0
            for _k in range(len(order)):
                a = per.get(rng.randrange(len(order)))
                if a is not None:
                    sp += a[0]
                    st += a[1]
                    sn += a[2]
            if sn:
                gaps.append((sp - st) / sn)
        gaps.sort()
        lo_q = gaps[int(math.floor((1 - c["interval"]) / 2 * (len(gaps) - 1)))]
        hi_q = gaps[int(math.ceil((1 + c["interval"]) / 2 * (len(gaps) - 1)))]
        row.update(predicted=pm, actual=am, gap=pm - am, gapLo=lo_q, gapHi=hi_q)
        out.append(row)
    return out


def gate(cal: list[dict[str, Any]], scores: dict[str, Any], tol: dict[str, Any]) -> list[dict[str, Any]]:
    g = tol["gate"]
    out = []
    for b in cal:
        if b["games"] < g["binMinGames"] or b["gap"] is None:
            out.append({"id": f"bin.{b['bin']}", "status": "not gated (games below binMinGames)", "value": b["gap"]})
            continue
        covered = b["gapLo"] <= 0.0 <= b["gapHi"]
        ok = covered or abs(b["gap"]) <= g["binMaxGap"] + 1e-12
        out.append({"id": f"bin.{b['bin']}", "status": "pass" if ok else "fail", "value": b["gap"], "intervalContainsDiagonal": covered})
    ho = scores["holdout"]["model"]["brier"]
    base = scores["holdout"]["marginTime"]["brier"]
    tr = scores["training"]["model"]["brier"]
    out.append({"id": "brier.vsMarginTime", "value": base - ho, "threshold": g["brierBetterThanMarginTime"],
                "status": "pass" if base - ho >= g["brierBetterThanMarginTime"] - 1e-12 else "fail"})
    out.append({"id": "brier.vsTraining", "value": ho - tr, "threshold": g["brierWithinTraining"],
                "status": "pass" if abs(ho - tr) <= g["brierWithinTraining"] + 1e-12 else "fail"})
    return out


def score_set(rows: pl.DataFrame, models: dict[str, tuple[list[str], list[float]]], consts: dict[str, float],
              clamp: list[int]) -> tuple[dict[str, Any], dict[str, list[float]]]:
    y = rows["yHome"].to_list()
    out: dict[str, Any] = {"snaps": rows.height, "games": rows["game_id"].n_unique()}
    preds: dict[str, list[float]] = {"always50": [0.5] * rows.height}
    for k, (names, beta) in models.items():
        preds[k] = predict_home(rows, names, consts, beta, clamp).to_list()
    if "fastrHome" in rows.columns and rows["fastrHome"].null_count() == 0:
        preds["nflfastR"] = rows["fastrHome"].to_list()
    for k, p in preds.items():
        br, ll = _brier_logloss(p, y, clamp)
        out[k] = {"brier": br, "logLoss": ll}
    q = rows["qtr"].to_list()
    s = rows["secs"].to_list()
    phases = {}
    for pid, _label, f in PHASES:
        idx = [i for i in range(rows.height) if f(q[i], s[i])]
        ph: dict[str, Any] = {"snaps": len(idx)}
        if idx:
            for k, p in preds.items():
                br, ll = _brier_logloss([p[i] for i in idx], [y[i] for i in idx], clamp)
                ph[k] = {"brier": br, "logLoss": ll}
        phases[pid] = ph
    out["phases"] = phases
    return out, preds


def file_sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(rows: pl.DataFrame, root: Path, cfg: dict[str, Any], *, in_sample_only: bool, log: Callable[[str], None]) -> tuple[dict[str, Any], dict[str, Any] | None]:
    """Fit on 2016-2023, write data/game/wp.json; unless in-sample only, evaluate 2024-2025 and return
    the validation summary (written by the caller with the report)."""
    wcfg = json.loads((root / "data/game/wp-config.json").read_text(encoding="utf-8"))
    s = cfg["seasons"]
    train = training_rows(rows, cfg)
    weights = season_weights(cfg, list(range(s["from"], s["to"] + 1)))
    log("win probability: fitting")
    model = build_model(train, cfg, wcfg, weights)
    model["configHash"] = file_sha(root / "data/game/config.json")
    model["wpConfigHash"] = file_sha(root / "data/game/wp-config.json")
    model["golden"] = golden_states(model)
    if in_sample_only:
        return model, None
    tol = json.loads((root / "data/game/wp-tolerances.json").read_text(encoding="utf-8"))
    base_names = list(wcfg["baseline"]["marginTime"])
    log("win probability: margin-and-time baseline")
    base_beta = fit_model(train, base_names, wcfg["constants"], wcfg["l2"], weights)
    holdout = rows.filter(pl.col("season").is_in(list(s["holdout"])))
    models = {"model": (model["features"], model["coefficients"]), "marginTime": (base_names, base_beta)}
    log("win probability: scoring 2016-2023 and 2024-2025")
    # Scored with every row's own home flag: the 2020 and neutral-site exclusion applies to the fit only.
    tr_scores, _ = score_set(rows.filter(pl.col("season").is_between(s["from"], s["to"])), models, wcfg["constants"], wcfg["clamp"])
    ho_scores, ho_preds = score_set(holdout, models, wcfg["constants"], wcfg["clamp"])
    log("win probability: calibration bins (bootstrap by game)")
    cal = calibration(ho_preds["model"], holdout["yHome"].to_list(), holdout["game_id"].to_list(), tol)
    q = holdout["qtr"].to_list()
    yh = holdout["yHome"].to_list()
    gid = holdout["game_id"].to_list()
    ot_idx = [i for i in range(holdout.height) if q[i] >= 5]
    ot_cal = calibration([ho_preds["model"][i] for i in ot_idx], [yh[i] for i in ot_idx], [gid[i] for i in ot_idx], tol) if ot_idx else []
    scores = {"training": tr_scores, "holdout": ho_scores}
    summary = {
        "generated": True,
        "trainingSeasons": model["seasons"],
        "startWp": {"home": _r(start_wp(model, 1.0)), "neutral": _r(start_wp(model, 0.0))},
        "holdoutSeasons": list(s["holdout"]),
        "tolerancesSha256": file_sha(root / "data/game/wp-tolerances.json"),
        "features": model["features"],
        "coefficients": model["coefficients"],
        "baseline": {"features": base_names, "coefficients": [_r(b) for b in base_beta]},
        "scores": _rounded(scores),
        "calibration": _rounded(cal),
        "overtimeCalibration": _rounded(ot_cal),
        "gate": _rounded(gate(cal, scores, tol)),
    }
    return model, summary


def _rounded(x: Any) -> Any:
    if isinstance(x, float):
        return float(f"{x:.6g}")
    if isinstance(x, dict):
        return {k: _rounded(v) for k, v in x.items()}
    if isinstance(x, list):
        return [_rounded(v) for v in x]
    return x
