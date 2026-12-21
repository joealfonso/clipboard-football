"""Win probability feature selection (docs/DECISIONS.md, "Win probability fit"): leave-one-season-out
validation inside the training seasons (2016-2023) only. It never loads a holdout season: the guard in
`training_rows` raises if the window reaches one. Reproduces the in-sample figures DECISIONS.md quotes.

    uv run --project pipeline python -m pipeline.game.wp_select            # every variant below
    uv run --project pipeline python -m pipeline.game.wp_select A B F      # some of them

For each variant it prints the pooled out-of-season Brier, the final-5:00 Brier, the final-2:00 log
loss, the end-of-first-half Brier, and behaviour checks on the same out-of-season predictions, beside
nflfastR's `wp` on the same rows (a reference, never a target):
- made field goals: the share where the kicker's WP at the next snap is below his WP at the kick;
- halftime: the mean absolute change in home WP from the last first-half snap to the first second-half snap;
- leader kneels in the final 2:00: the share where the kneeler's WP at his next snap is lower;
- tied, the ball, 0:20 to 0:40 left in regulation: mean WP and the actual win rate;
- the first overtime snap: the receiving team's mean WP and its actual win rate.
Then, on a full 2016-2023 fit, two grid checks: the largest rise in a leader-with-the-ball's WP from
more time (spec WP5), and the largest drop in a leader's WP from one kneel (next down, the clock run
down by a play clock, or a defense timeout spent) (spec WP16).
"""

from __future__ import annotations

import json
import math
import sys
from typing import Any

import polars as pl

from pipeline.caller.config import REPO
from pipeline.game import wp as wp_mod

BASE_CONSTS: dict[str, float] = {"seconds": 3600, "timeK": 0.01, "marginScale": 10, "yardScale": 100, "distanceCap": 20, "distanceScale": 10, "playClock": 40}
NEW_CONSTS: dict[str, float] = {**BASE_CONSTS, "kneelSeconds": 2, "kneelRamp": 40, "halfEnd": 120}

_FIRST = ["possession", "margin", "marginLate", "home", "yards", "yardsLate", "possessionLate", "down3", "down4", "distance"]
_LIVE = ["possession", "margin", "marginLate", "home", "yardsLive", "yardsLateLive", "possessionLate", "down3Live", "down4Live", "distanceLive", "kneelOut", "overtime"]
_FREE = ["possession", "margin", "marginLate", "home", "yardsFree", "yardsLateFree", "possessionLate", "down3Free", "down4Free", "distanceFree", "runOut", "overtime"]

# name: (features, constants, what it is)
VARIANTS: dict[str, tuple[list[str], dict[str, float], str]] = {
    "A": (["margin", "marginLate"], BASE_CONSTS, "margin and time only (the baseline)"),
    "B": (["possession", "margin", "marginLate", "home", "possessionLate"], BASE_CONSTS, "plus possession and home"),
    "C": (["possession", "margin", "marginLate", "home", "yards", "yardsLate", "possessionLate"], BASE_CONSTS, "plus field position"),
    "D": (_FIRST, BASE_CONSTS, "plus down and distance"),
    "E": ([*_FIRST, "kneelOut", "overtime"], BASE_CONSTS, "first shipped list (binary kneelOut, overtime)"),
    "F": (_LIVE, BASE_CONSTS, "second shipped list (field, down, distance off in a binary kneel-out)"),
    "G": (_FREE, NEW_CONSTS, "graded run-out instead of the binary kneel-out"),
    "H": ([*_FREE, "leadLate", "trailLate"], NEW_CONSTS, "G plus lead and trail indicators scaled by time"),
    "I": ([*_FREE, "leadLate", "trailLate", "receives2H", "halfEnd", "halfEndYards"], NEW_CONSTS, "H plus second-half kickoff and end of half"),
    "J": ([*_FREE, "leadLate", "trailLate", "receives2H", "halfEnd", "halfEndYards", "marginSharp"], {**NEW_CONSTS, "timeKSharp": 0.001}, "I plus margin over a sharper time scale"),
    "K": ([*_FREE, "receives2H", "halfEnd", "halfEndYards", "marginSharp"], {**NEW_CONSTS, "timeKSharp": 0.001}, "J without the lead and trail terms"),
    "L": ([*_FREE, "leadLate", "trailLate", "receives2H", "halfEnd", "halfEndYards", "marginSharp"], {**NEW_CONSTS, "timeKSharp": 0.003}, "J with timeKSharp 0.003"),
    "M": ([*_FREE, "leadLate", "trailLate", "receives2H", "halfEnd", "halfEndYards", "marginSharp"], {**NEW_CONSTS, "timeKSharp": 0.001, "kneelRamp": 20}, "J with a 20 s run-out ramp"),
    "N": ([*_FREE, "leadLate", "trailLate", "receives2H", "halfEnd", "halfEndYards", "marginSharp"], {**NEW_CONSTS, "timeKSharp": 0.001, "kneelRamp": 80}, "J with an 80 s run-out ramp"),
    "P": (["possession", "margin", "marginLate", "home", "yardsFree", "yardsLateLead", "yardsLateNoLead", "possessionLate", "down3Free", "down4Free", "distanceFree", "runOut", "overtime",
           "leadLate", "trailLate", "receives2H", "halfEnd", "halfEndYards", "marginSharp"], {**NEW_CONSTS, "timeKSharp": 0.001}, "J with field position over time split by who leads"),
    "Q": (["possession", "margin", "marginLate", "home", "yardsFree", "yardsLateLead", "yardsLateNoLead", "possessionLate", "down3Free", "down4Free", "distanceFree", "runOut", "overtime",
           "receives2H", "halfEnd", "halfEndYards", "marginSharp"], {**NEW_CONSTS, "timeKSharp": 0.001}, "P without the lead and trail terms"),
    "R": (["possession", "margin", "marginLate", "home", "yardsFree", "yardsLateLead", "yardsLateNoLead", "possessionLate", "down3Free", "down4Free", "distanceFree", "runOut", "overtime",
           "receives2H", "halfEnd", "halfEndYards", "marginSharp", "tiedLate", "tiedYardsLate"], {**NEW_CONSTS, "timeKSharp": 0.001}, "Q plus possession and field position in a tie, over time"),
    "S": (["possession", "margin", "marginLate", "home", "yardsFree", "yardsLateLead", "yardsLateNoLead", "possessionLate", "down3Free", "down4Free", "distanceFree", "runOut", "overtime",
           "receives2H", "halfEnd", "halfEndYards", "marginSharp", "tiedEnd", "tiedEndYards"], {**NEW_CONSTS, "timeKSharp": 0.001, "tiedEnd": 60}, "Q plus a ramp to the end of regulation in a tie, and its field position"),
    "T": (["possession", "margin", "marginLate", "marginSharp", "home", "yardsFree", "yardsLateLead", "yardsLateNoLead", "possessionLate", "down3Free", "down4Free", "distanceFree", "runOut", "overtime"],
          {**NEW_CONSTS, "timeKSharp": 0.001}, "Q without the first-half terms (receives2H, halfEnd, halfEndYards), which break spec WP4 and WP5"),
    "U": (["possession", "margin", "marginLate", "home", "yardsFree", "yardsLateLead", "yardsLateNoLead", "possessionLate", "down3Free", "down4Free", "distanceFree", "runOut", "overtime"],
          NEW_CONSTS, "T without marginSharp"),
    "O": ([*_FREE, "leadLate", "trailLate", "receives2H", "halfEnd", "halfEndYards", "marginSharp"], {**NEW_CONSTS, "timeKSharp": 0.001, "halfEnd": 240}, "J with a 4:00 end-of-half ramp"),
}


def _kicker(pred: float, home_has: bool) -> float:
    return pred if home_has else 1.0 - pred


def behaviour(rows: pl.DataFrame, pred: list[float]) -> dict[str, Any]:
    """The behaviour checks on predictions in row order (rows sorted by game and play)."""
    g = rows["game_id"].to_list()
    hh = rows["homeHas"].to_list()
    q = rows["qtr"].to_list()
    secs = rows["secs"].to_list()
    margin = rows["margin"].to_list()
    pt = rows["playType"].to_list()
    fg = rows["fgMade"].to_list()
    fast = rows["fastrHome"].to_list()
    y = rows["y"].to_list()
    out: dict[str, Any] = {}
    for name, p in (("model", pred), ("nflfastR", fast)):
        fg_n = fg_drop = fg_big = 0
        late_fg: list[float] = []
        kn_n = kn_drop = 0
        half: list[float] = []
        for i in range(len(g) - 1):
            same = g[i + 1] == g[i]
            if fg[i] and same and hh[i + 1] != hh[i]:
                fg_n += 1
                d = _kicker(p[i + 1], hh[i]) - _kicker(p[i], hh[i])
                fg_drop += d < 0
                fg_big += d < -0.05
                if q[i] == 4 and secs[i] <= 120:
                    late_fg.append(d)
            if pt[i] == "qb_kneel" and q[i] == 4 and secs[i] <= 120 and margin[i] > 0 and same and hh[i + 1] == hh[i]:
                kn_n += 1
                kn_drop += _kicker(p[i + 1], hh[i]) < _kicker(p[i], hh[i])
            if same and q[i] == 2 and q[i + 1] == 3:
                half.append(abs(p[i + 1] - p[i]))
        out[name] = {"fgMade": fg_n, "fgDropShare": fg_drop / max(1, fg_n), "fgDropOver5pts": fg_big, "kneels": kn_n,
                     "kneelDropShare": kn_drop / max(1, kn_n), "halftimeMeanAbsChange": math.fsum(half) / max(1, len(half)), "halftimes": len(half),
                     "halftimeOver8pts": sum(1 for h in half if h > 0.08) / max(1, len(half)),
                     "lateFg": {"n": len(late_fg), "dropShare": sum(1 for d in late_fg if d < 0) / max(1, len(late_fg)), "meanChange": math.fsum(late_fg) / max(1, len(late_fg))}}
        tied = [i for i in range(len(g)) if q[i] == 4 and margin[i] == 0 and 20 <= secs[i] <= 40]
        ydl = rows["ydl"].to_list()
        deep = [i for i in range(len(g)) if q[i] == 4 and margin[i] == 0 and secs[i] <= 60 and ydl[i] >= 50]
        out[name]["tiedFinalMinuteOwnHalf"] = {"snaps": len(deep), "meanWp": math.fsum(_kicker(p[i], hh[i]) for i in deep) / max(1, len(deep)),
                                               "actual": math.fsum(y[i] for i in deep) / max(1, len(deep))}
        out[name]["tiedLate"] = {"snaps": len(tied), "meanWp": math.fsum(_kicker(p[i], hh[i]) for i in tied) / max(1, len(tied)),
                                 "actual": math.fsum(y[i] for i in tied) / max(1, len(tied))}
        firsts = [i for i in range(len(g)) if q[i] >= 5 and (i == 0 or g[i - 1] != g[i] or q[i - 1] < 5)]
        out[name]["overtimeFirstSnap"] = {"games": len(firsts), "meanWp": math.fsum(_kicker(p[i], hh[i]) for i in firsts) / max(1, len(firsts)),
                                          "actual": math.fsum(y[i] for i in firsts) / max(1, len(firsts))}
    return out


def _probs(states: list[dict[str, float]], names: list[str], consts: dict[str, float], beta: list[float]) -> list[float]:
    df = pl.DataFrame(states, schema={k: pl.Float64 for k in states[0]})
    x = wp_mod.design(df, names, consts)
    eta = x.select(pl.sum_horizontal([pl.col(c) * beta[i] for i, c in enumerate(names)])).to_series().to_list()
    return [1.0 / (1.0 + math.exp(-e)) for e in eta]


def grid_checks(names: list[str], consts: dict[str, float], beta: list[float]) -> dict[str, float]:
    """WP5 (a leader with the ball, less time never lowers his WP) and WP16 (one kneel never lowers it)."""
    base = {"ot": 0.0, "dist": 10.0, "pto": 3.0, "home": 0.0, "r2h": 0.0}
    rows = [{**base, "margin": m, "secs": t, "ydl": y, "down": d, "dto": o}
            for m in (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 14) for y in range(1, 100, 6) for d in (1, 2, 3, 4) for o in (0, 1, 2, 3) for t in range(0, 3601, 15)]
    p = _probs(rows, names, consts, beta)
    n_secs = 3600 // 15 + 1
    worst_time = worst_second_half = 0.0
    for k in range(0, len(p), n_secs):
        for j in range(1, n_secs):
            rise = p[k + j] - p[k + j - 1]  # more time, higher WP for the leader with the ball
            worst_time = max(worst_time, rise)
            if j * 15 <= 1800:
                worst_second_half = max(worst_second_half, rise)
    # One kneel at the leader's 1st to 3rd down in a kneel-out state: the next down a yard back with 42 s
    # run off, or (the defense has a timeout) with 2 s run off and the timeout spent.
    pairs: list[tuple[dict[str, float], dict[str, float]]] = []
    for m in (1, 2, 3, 7, 8):
        for y in (60, 80, 95):
            for d in (1, 2, 3):
                for o in (0, 1, 2, 3):
                    for t in range(2, 121):
                        # Only states the leader can kneel out from: a play clock between each of his snaps
                        # left that the defense's timeouts don't stop, and 2 s a kneel.
                        if t > 40 * max(0, 4 - d - o) + 2 * (5 - d):
                            continue
                        a = {**base, "margin": m, "secs": t, "ydl": y, "down": d, "dto": o}
                        pairs.append((a, {**a, "secs": max(0, t - 42), "down": d + 1, "ydl": y + 1}))
                        if o > 0:
                            pairs.append((a, {**a, "secs": t - 2, "down": d + 1, "ydl": y + 1, "dto": o - 1}))
    pa = _probs([a for a, _ in pairs], names, consts, beta)
    pb = _probs([b for _, b in pairs], names, consts, beta)
    worst_kneel = max(0.0, *(x - z for x, z in zip(pa, pb)))
    return {"wp5LeaderMoreTimeMaxRise": worst_time, "wp5SecondHalfMaxRise": worst_second_half, "wp16KneelMaxDrop": worst_kneel}


def cross_validate(rows: pl.DataFrame, cfg: dict[str, Any], names: list[str], consts: dict[str, float], l2: float) -> dict[str, Any]:
    s = cfg["seasons"]
    seasons = list(range(s["from"], s["to"] + 1))
    train_all = wp_mod.training_rows(rows, cfg)
    weights = wp_mod.season_weights(cfg, seasons)
    preds: dict[int, list[float]] = {}
    for held in seasons:
        beta = wp_mod.fit_model(train_all.filter(pl.col("season") != held), names, consts, l2, weights, exact=False)
        part = rows.filter(pl.col("season") == held)
        preds[held] = wp_mod.predict_home(part, names, consts, beta, [1, 999]).to_list()
    ordered = pl.concat([rows.filter(pl.col("season") == h) for h in seasons])
    pred = [v for h in seasons for v in preds[h]]
    yh = ordered["yHome"].to_list()
    q = ordered["qtr"].to_list()
    sec = ordered["secs"].to_list()

    def brier(idx: list[int]) -> float:
        return math.fsum((pred[i] - yh[i]) ** 2 for i in idx) / max(1, len(idx))

    def logloss(idx: list[int]) -> float:
        return -math.fsum(yh[i] * math.log(pred[i]) + (1 - yh[i]) * math.log(1 - pred[i]) for i in idx) / max(1, len(idx))

    allr = list(range(len(pred)))
    final5 = [i for i in allr if q[i] == 4 and sec[i] <= 300]
    final2 = [i for i in allr if q[i] == 4 and sec[i] <= 120]
    half_end = [i for i in allr if q[i] == 2 and sec[i] <= 1800 + 120]
    full = wp_mod.fit_model(train_all, names, consts, l2, weights, exact=False)
    return {
        "brier": brier(allr), "final5Brier": brier(final5), "final2LogLoss": logloss(final2), "halfEndBrier": brier(half_end),
        "behaviour": behaviour(ordered, pred), "grid": grid_checks(names, consts, full), "coefficients": dict(zip(names, full)),
    }


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    from pipeline import cache
    from pipeline.sources import NflreadpySource

    cfg = json.loads((REPO / "data/game/config.json").read_text(encoding="utf-8"))
    s = cfg["seasons"]
    rows = wp_mod.load_snaps(NflreadpySource(cache.cache_dir()), list(range(s["from"], s["to"] + 1)))
    l2 = json.loads((REPO / "data/game/wp-config.json").read_text(encoding="utf-8"))["l2"]
    for name in args or list(VARIANTS):
        names, consts, what = VARIANTS[name]
        r = cross_validate(rows, cfg, names, consts, l2)
        print(f"{name}: {what}")
        print(f"  Brier {r['brier']:.5f}  final 5:00 Brier {r['final5Brier']:.5f}  final 2:00 log loss {r['final2LogLoss']:.5f}  end of first half Brier {r['halfEndBrier']:.5f}")
        for who, b in r["behaviour"].items():
            print(f"  {who}: made FG drops {b['fgDropShare']:.3f} of {b['fgMade']} ({b['fgDropOver5pts']} over 5 points), leader kneel drops {b['kneelDropShare']:.3f} of {b['kneels']}, "
                  f"halftime mean |change| {b['halftimeMeanAbsChange']:.4f} (over 8 points {b['halftimeOver8pts']:.3f}), made FG final 2:00 {b['lateFg']['n']}: drops {b['lateFg']['dropShare']:.3f}, mean change {b['lateFg']['meanChange']:+.4f}, tied 0:20-0:40 with the ball {b['tiedLate']['meanWp']:.3f} (actual {b['tiedLate']['actual']:.3f}, {b['tiedLate']['snaps']} snaps), "
                  f"overtime receiver {b['overtimeFirstSnap']['meanWp']:.3f} (actual {b['overtimeFirstSnap']['actual']:.3f}, {b['overtimeFirstSnap']['games']} games), "
                  f"tied final 1:00 in own half {b['tiedFinalMinuteOwnHalf']['meanWp']:.3f} (actual {b['tiedFinalMinuteOwnHalf']['actual']:.3f}, {b['tiedFinalMinuteOwnHalf']['snaps']} snaps)")
        print(f"  grid: WP5 leader-with-ball max rise from more time {r['grid']['wp5LeaderMoreTimeMaxRise']:.4f} (second half {r['grid']['wp5SecondHalfMaxRise']:.4f}), WP16 max kneel drop {r['grid']['wp16KneelMaxDrop']:.4f}")
        print("  " + ", ".join(f"{k} {v:.4f}" for k, v in r["coefficients"].items()), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
