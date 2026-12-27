"""AI coach clock sense, milestone 0 (docs/specs/m2-ai-coach-clock.md): the real 2016-2023 side of
the counts behind the clock rules. scripts/game/clock-sense.ts computes the same counts on the
average coach's games; scripts/game/clock-sense-rows.ts forms the rows of both sides.

    uv run --project pipeline python -m pipeline.game.clock_sense [--cases]

Writes data/game/clock-sense.real.json: counts only, regular season 2016-2023 (a 2024+ row
raises). `--cases` also prints the real plays behind every contrary count (game id, play id,
description); they are printed, never written, because they name teams and players.

Each game becomes a list of items (`items_of`) and `measure_items` counts over them. The TypeScript
side builds the same items from its events and mirrors `measure_items` line by line:

- snap: a row of play type run, pass, punt, field_goal, qb_kneel or qb_spike with a down that is not
  a try (sim: a scrimmage play that stands). Rows are in nflverse's order_sequence, then in
  clock order (decisions.clock_order). `d` is
  the offense's lead, `yl` yards to the opponent's goal, `clock` seconds left in the period, all at
  the snap. `own` is the offense's timeouts at the snap, the game pipeline's dead-ball reading.
- wiped: a snap a penalty wiped out (play type no_play; sim: a play that does not stand). It says
  what the coach called but isn't a snap of its own, so it is counted apart (`wiped.*`) and skipped
  when looking for the next snap, but it does end the dead ball before it. The call is read from the
  description. Pre-snap fouls carry no call and are left out on both sides.
- timeout: a team timeout. A lost challenge's timeout is not one.
- break: a kickoff or a try.

"Range" is `yl`. "q4" is the 4th quarter, "ot" overtime. Keys:

- kick.<period>.<le4|5to8>.<y40|y41to42|y43to51>.<tied|trail1to3>.<call>: snaps by an offense tied
  or down 1-3 (R1's state is q4, le4, y40; rows 1 and 1b).
- noKick.<score>.<TO0|TO1>.<play|runoff|other>.<call>: the 4th quarter's last snap is by an offense
  tied or down 1-3, isn't a punt or field goal, keeps the ball and ends at 42 or closer (rows 2 and
  2b). The third part is what used up the clock: the play, the run-off after it, or (`other`, sim only)
  a later play a penalty wiped out or a ten-second run-off. pbp doesn't
  say which, so the real side calls a snap with 10 s or less left "play" (designed; the cases are few
  enough to read, see docs/CLOCK_REPORT.md).
- tiedDeadBall.<period>.<ownTimeout|otherTimeout|snap|expired>: R2's state. The clock runs after a
  snap taken with 40 s or less left (one play clock), the offense is tied, keeps the ball at 42 or
  closer and has a timeout: what ended the dead ball.
- q2Kneel.*: 2nd-quarter kneels, those with a next snap by the same team in the quarter
  (`again`), and own timeouts before that next snap (row 3).
- q2Range.*: 2nd-quarter snaps at 42 or closer and the kneels among them (row 4).
  q2Far.kneelsOver20: kneels farther out with more than 20 s left.
- q2End.<y1to2|y3to10|y11to42>.<tied|ahead|behind>.<call>: 2nd-quarter snaps at 42 or closer with
  4 s or less left (R4's end-of-half kick, which starts at the 3).
- lead4th.<period>.<snaps|kneels>: 4th-down snaps leading by 1-8 with more than 10 s left (row 5).
- trailRange.<period>.<d1|d2|d3>.<TO0|TO1>.<snaps|kneel.<then>>: snaps at 42 or closer when down 1-3,
  and kneels by what the same offense snaps next in the period (row 6; R6's state is q4, TO0).
  tiedRange.<period>.kneel.<then>: the same for a tied offense.
- leadKneel.*: 4th-quarter kneels by a leading offense and own timeouts before its next snap
  (row 7), by the kneel's down and the next snap's call.
"""

from __future__ import annotations

import json
import re
import sys
from collections import defaultdict
from dataclasses import dataclass
from typing import Any

import polars as pl

from pipeline.caller.config import REPO
from pipeline.caller.load import Source, spec
from pipeline.game import decisions as dec
from pipeline.game.load import season_rows

SEASONS = list(range(2016, 2024))
NEVER_FROM = 2024
OUT = "data/game/clock-sense.real.json"
CALLS = {"run": "runPass", "pass": "runPass", "punt": "punt", "field_goal": "fieldGoal", "qb_kneel": "kneel", "qb_spike": "spike"}
RANGE = 42
PLAY_CLOCK = 40
PLAY_ENDS_IT = 10
EXTRA = ["yards_gained", "desc", "order_sequence"]

# The call behind a wiped-out play, from its description, first match wins.
WIPED = [("fieldGoal", r"field goal"), ("punt", r"\bpunts\b"), ("kneel", r"\bkneels\b"), ("spike", r"\bspiked\b"),
         ("runPass", r"\bpass\b|\bsacked\b|\bscrambles\b|\b(?:left|right) (?:end|tackle|guard)\b|\bup the middle\b|\brushed\b|\bto [A-Z]{2,3} \d+ for\b")]


@dataclass(frozen=True)
class Item:
    t: str  # snap, timeout or break
    q: int
    team: str | None = None  # the offense, or the team that called the timeout
    clock: int = 0
    d: int = 0
    yl: int = 0
    down: int = 0
    call: str = ""
    own: int = 0
    wiped: bool = False
    end_yl: int = 0  # yards to go after the play (used when no later snap tells)
    lost: bool = False  # a turnover or a score
    running: bool = False  # the clock runs after the play and the offense keeps the ball
    ended_by: str = "other"  # what used up the clock if nothing follows: play, runoff or other
    ref: Any = None


Cases = dict[str, list[Any]]


def wiped_call(desc: str) -> str | None:
    """The call of a no_play row, or None for a pre-snap foul (no play was run)."""
    head = desc.split("PENALTY")[0]
    return next((c for c, rx in WIPED if re.search(rx, head)), None)


def rows_of(pbp: pl.DataFrame) -> pl.DataFrame:
    """The game pipeline's rows plus yards gained and the description, in `order_sequence` order. The
    game pipeline's own order is play_id, which puts rows nflverse added late (a kneel, a timeout)
    after the end of the quarter they belong to."""
    extra = pbp.select("game_id", "play_id", *[pl.col(c) if c in pbp.columns else pl.lit(None).alias(c) for c in EXTRA])
    rows = season_rows(pbp).join(extra, on=["game_id", "play_id"], how="left")
    return rows.sort("game_id", pl.coalesce("order_sequence", "play_id"), "play_id")


def _on(r: dict[str, Any], *cols: str) -> bool:
    return any((r[c] or 0) == 1 for c in cols)


def items_of(rows: pl.DataFrame) -> dict[str, list[Item]]:
    seasons = set(rows["season"].unique().to_list())
    dec.check_holdout(seasons, NEVER_FROM)
    if not seasons <= set(SEASONS):
        raise dec.HoldoutLeak(f"seasons {sorted(seasons - set(SEASONS))} are outside the clock counts' range")
    own = {(x["gameId"], x["playId"]): x["offenseTimeouts"] - x["offenseTimeout"] for x in dec.dead_balls(rows, PLAY_CLOCK).snaps}
    games: dict[str, list[Item]] = defaultdict(list)
    for r in dec.clock_order(list(rows.iter_rows(named=True))):
        out = games[r["game_id"]]
        q = int(r["qtr"] or 0)
        pt = r["play_type"]
        if dec.timeout_row(r):
            if not r["challenge"]:
                out.append(Item("timeout", q, r["timeout_team"], ref=r))
            continue
        if pt == "kickoff" or r["is_try"]:
            out.append(Item("break", q))
            continue
        call = wiped_call(r["desc"] or "") if pt == "no_play" else CALLS.get(pt)
        if call is None or r["down"] is None or r["posteam"] is None:
            continue
        clock, yl, gain = int(r["quarter_seconds_remaining"]), int(r["yardline_100"]), int(r["yards_gained"] or 0)
        lost = _on(r, "interception", "fumble_lost", "touchdown", "safety")
        failed = int(r["down"]) == 4 and gain < int(r["ydstogo"] or 0)
        out.append(Item(
            "snap", q, r["posteam"], clock, int(r["score_differential"] or 0), yl, int(r["down"]), call,
            own=own[(r["game_id"], r["play_id"])], wiped=pt == "no_play", end_yl=yl - gain, lost=lost,
            running=not lost and not failed and call in ("runPass", "kneel") and dec.clock_running(r, r, False) == 1,
            ended_by="play" if clock <= PLAY_ENDS_IT else "runoff", ref=r,
        ))
    return dict(games)


def _period(q: int) -> str | None:
    return "q4" if q == 4 else "ot" if q > 4 else None


def _close(d: int) -> str | None:
    return "tied" if d == 0 else "trail1to3" if -3 <= d < 0 else None


def _then(n: Item | None) -> str:
    return "noMoreSnap" if n is None else {"fieldGoal": "thenFieldGoal", "kneel": "thenKneel"}.get(n.call, "thenOther")


def measure_items(items: list[Item], c: dict[str, int], cases: Cases | None = None) -> None:
    """Adds one game's counts. Mirrored by measureItems in scripts/game/clock-sense.ts."""

    def add(key: str, s: Item) -> None:
        c[key] += 1
        if cases is not None:
            cases.setdefault(key, []).append(s.ref)

    c["games"] += 1
    for i, s in enumerate(items):
        if s.t != "snap":
            continue
        # What follows: the timeouts in the dead ball after the snap, and this offense's next snap.
        nxt: Item | None = None  # the same offense's next snap
        spot: int | None = None  # where the ball next lay for it, wiped-out plays included
        ended = False  # something else came next (other offense, kick, new period)
        first: str | None = None  # the first timeout called: own or other
        own_timeout = False
        for x in items[i + 1:]:
            if x.q != s.q or x.t == "break":
                ended = x.q == s.q
                break
            if x.t == "timeout":
                if spot is None:  # after a wiped-out play it belongs to a later dead ball
                    own_timeout = own_timeout or x.team == s.team
                    first = first or ("own" if x.team == s.team else "other")
                continue
            if x.team != s.team:
                ended = True
                break
            spot = x.yl if spot is None else spot
            if x.wiped:
                continue
            nxt = x
            break
        p, close, call = _period(s.q), _close(s.d), s.call
        pre = "wiped." if s.wiped else ""
        if p is not None and close is not None and s.clock <= 8 and s.yl <= 51:
            band = "le4" if s.clock <= 4 else "5to8"
            reach = "y40" if s.yl <= 40 else "y41to42" if s.yl <= RANGE else "y43to51"
            add(f"{pre}kick.{p}.{band}.{reach}.{close}.{call}", s)
        if s.q == 2 and s.yl <= RANGE:
            add(f"{pre}q2Range.snaps", s)
            if s.clock <= 60:
                add(f"{pre}q2Range.final60.snaps", s)
            if call == "kneel":
                add(f"{pre}q2Range.kneels", s)
            if s.clock <= 4:
                score = "tied" if s.d == 0 else "ahead" if s.d > 0 else "behind"
                add(f"{pre}q2End.{'y1to2' if s.yl <= 2 else 'y3to10' if s.yl <= 10 else 'y11to42'}.{score}.{call}", s)
        if p is not None and s.down == 4 and 1 <= s.d <= 8 and s.clock > 10:
            add(f"{pre}lead4th.{p}.snaps", s)
            if call == "kneel":
                add(f"{pre}lead4th.{p}.kneels", s)
        to = "TO0" if s.own == 0 else "TO1"
        if p is not None and close is not None and s.yl <= RANGE:
            state = f"trailRange.{p}.d{-s.d}.{to}" if s.d < 0 else f"tiedRange.{p}"
            if s.d < 0:
                add(f"{pre}{state}.snaps", s)
            if call == "kneel":
                add(f"{pre}{state}.kneel.{_then(nxt)}", s)
        if s.wiped:
            continue
        if s.q == 2 and call == "kneel":
            add("q2Kneel.kneels", s)
            if nxt is not None:
                add("q2Kneel.again", s)
            if own_timeout:
                add("q2Kneel.ownTimeout", s)
            if s.yl > RANGE and s.clock > 20:
                add("q2Far.kneelsOver20", s)
        if s.q == 4 and s.d > 0 and call == "kneel":
            add("leadKneel.kneels", s)
            if own_timeout:
                add(f"leadKneel.ownTimeout.down{s.down}.{nxt.call if nxt is not None else 'noMoreSnap'}", s)
        if p is None or close is None or call in ("punt", "fieldGoal"):
            continue
        end = spot if spot is not None else s.end_yl
        if s.lost or not 0 < end <= RANGE:
            continue
        expired = nxt is None and not ended
        if p == "q4" and expired and not any(x.q == s.q and x.wiped and x.call == "fieldGoal" for x in items[i + 1:]):
            add(f"noKick.{close}.{to}.{s.ended_by}.{call}", s)
        if s.d == 0 and s.own > 0 and s.clock <= PLAY_CLOCK and s.running and not ended:
            if first is not None:
                add(f"tiedDeadBall.{p}.{first}Timeout", s)
            elif spot is not None:
                add(f"tiedDeadBall.{p}.snap", s)
            elif s.ended_by == "runoff":
                add(f"tiedDeadBall.{p}.expired", s)


def measure(rows: pl.DataFrame, cases: Cases | None = None) -> dict[str, int]:
    c: dict[str, int] = defaultdict(int)
    games = items_of(rows)
    for gid in sorted(games):
        measure_items(games[gid], c, cases)
    return dict(sorted(c.items()))


def build(source: Source, cases: Cases | None = None) -> dict[str, Any]:
    rows = pl.concat([rows_of(source.load_season(spec("pbp"), s)) for s in SEASONS], how="vertical_relaxed")
    return {"generated": True, "seasons": SEASONS, "counts": measure(rows, cases)}


# The counts `--cases` prints: every decision a rule would change, R1 and R2 beyond the 4th quarter
# or the 40, and the short lists behind rows 2, 6 and 7.
CASES = re.compile(
    r"^(wiped\.)?kick\.(q4\.le4\.y40|q4\.le4\.y41to42|ot\.le4\.y40)\..*\.(runPass|kneel|punt|spike)$"
    r"|^(wiped\.)?q2End\..*\.(runPass|kneel|punt|spike)$|^noKick\.|^tiedDeadBall\.|^q2Kneel\.ownTimeout|^(wiped\.)?q2Range\.kneels|^(wiped\.)?lead4th\..*kneels"
    r"|^(wiped\.)?trailRange\..*\.kneel\.|^leadKneel\.ownTimeout|^wiped\.kick\.|^tiedRange\..*thenOther"
)


def show(cases: Cases) -> str:
    out = []
    for key in sorted(k for k in cases if CASES.search(k)):
        out.append(f"{key}: {len(cases[key])}")
        out += [f"  {r['game_id']} {int(r['play_id'])} [{r['posteam_timeouts_remaining']:.0f} TO] {r['desc']}" for r in cases[key]]
    return "\n".join(out)


def main() -> int:
    from pipeline import cache
    from pipeline.sources import NflreadpySource

    path = cache.cache_dir()
    try:
        cache.prepare(path)
    except cache.CacheNotWritable as e:
        print(str(e), file=sys.stderr)
        return 2
    cases: Cases = {}
    out = build(NflreadpySource(path), cases)
    (REPO / OUT).write_text(json.dumps(out, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"wrote {OUT} ({out['counts']['games']} games)")
    if "--cases" in sys.argv[1:]:
        print(show(cases))
    return 0


if __name__ == "__main__":
    sys.exit(main())
