"""M5 milestones B and C: fitted snap shares by depth and fitted injury rates
(docs/specs/m5-rosters-systems.md, sections B, C and Data).

    uv run --project pipeline python -m pipeline.roster

Writes data/franchise/snap-shares.json and data/franchise/injury-rates.json, byte-identical on
rerun with the same cached data. Reads play-by-play, participation and weekly rosters for the
regular seasons in data/game/config.json seasons.from..to (2016-2023). A holdout season (2024,
2025) is refused before anything is loaded. Player ids and names are used only to follow a player
within a season and never leave this module: the files hold aggregates only.

How a play is read:

- A snap is a run or pass play (sacks, scrambles and two-point tries included; kneels, spikes,
  kicks and plays wiped out by a penalty are not) with a participation list for the player's side.
- An injury is the play text's "TEAM-NN-Name was injured during the play". Team, week and jersey
  give the weekly-roster candidates. Two players can share a jersey in one week (practice squad,
  released players), so the one on the field for the play is taken, then the one who played in the
  game, then the one whose name matches.
- A player listed twice on one play is one injury. Hurt on two plays is two injuries.
- The rate's numerator is the denominator's subset: an injury counts only if it happened on a
  snap, to a player on that snap's participation list. Return and games missed use the same ones.
- Same-game return: he is on the field for any later play of the game, special teams included.
- Games missed: his team's later regular-season games before he is next on the field for any team.
  If he is not seen again that season, the count is censored: "at least" the games left.
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, NamedTuple

import polars as pl

from pipeline.caller.build import write_atomic
from pipeline.caller.load import Source, spec
from pipeline.engine.config import read_json
from pipeline.franchise.winpct import REPO, seasons
from pipeline.tables import TableSpec

SHARES_OUT = Path("data/franchise/snap-shares.json")
INJURIES_OUT = Path("data/franchise/injury-rates.json")
ROSTER_RULES = Path("data/franchise/roster.json")

# Not in pipeline.tables.TABLES, which is the inventory's own list (docs/DATA.md).
WEEKLY_ROSTERS = TableSpec("rosters_weekly", "Weekly rosters", "per_season", "load_rosters_weekly", 2002, "roster")

OFFENSE = ("QB", "RB", "WR", "TE", "OL")
DEFENSE = ("DL", "LB", "CB", "S")
POSITIONS = OFFENSE + DEFENSE
GROUP = {
    "QB": "QB", "RB": "RB", "FB": "RB", "HB": "RB", "WR": "WR", "TE": "TE",
    "OL": "OL", "T": "OL", "G": "OL", "C": "OL", "OT": "OL", "OG": "OL",
    "DL": "DL", "DE": "DL", "DT": "DL", "NT": "DL",
    "LB": "LB", "OLB": "LB", "ILB": "LB", "MLB": "LB",
    "CB": "CB", "S": "S", "SS": "S", "FS": "S", "SAF": "S", "DB": "DB",
}
NGS_GROUP = {"CB": "CB", "SLOT_CB": "CB", "SAFETY": "S"}
# Play-by-play uses a franchise's current code for every season; weekly rosters use the code of the time.
TEAM_ALIAS = {"OAK": "LV", "SD": "LAC", "STL": "LA", "LAR": "LA", "JAC": "JAX", "ARZ": "ARI", "BLT": "BAL", "CLV": "CLE", "HST": "HOU"}

SNAP_TYPES = ("run", "pass")
# The name may not run over another TEAM-NN- tag ("RECOVERED by AAA-58-X. BBB-4-Y was injured"): the nearest tag is the hurt man.
INJURED = re.compile(r"\b([A-Z]{2,3})-(\d{1,2})-((?:(?! was injured|\b[A-Z]{2,3}-\d{1,2}-).){1,40}?) was injured during the play")

# Designed fitting choices, written into the file.
MIN_NOT_RETURNED = 200  # fewer injuries without a same-game return than this: its games missed is pooled
MIN_AT_RISK = 20  # the games-missed curve stops when fewer players than this are still followed
DIGITS = 4

LICENSE = "CC-BY-SA-4.0"
CREDIT = ["NFL NextGenStats via nflverse (participation 2016-2022)", "FTN Data via nflverse (participation 2023)", "nflverse (play-by-play, weekly rosters)"]


def _log(message: str) -> None:
    print(f"[roster] {message}", file=sys.stderr, flush=True)


def team_code(team: str) -> str:
    return TEAM_ALIAS.get(team, team)


# ---------------------------------------------------------------- reading


class Mention(NamedTuple):
    team: str
    jersey: int
    name: str


def injured_in(desc: str | None) -> list[Mention]:
    """Every player the play text says was injured, each once, in text order."""
    found = [Mention(team_code(t), int(j), n) for t, j, n in INJURED.findall(desc or "")]
    return list(dict.fromkeys(found))


def _letters(name: str | None) -> str:
    return re.sub(r"[^a-z]", "", (name or "").lower())


def resolve(mention: Mention, candidates: set[str], on_field: set[str], in_game: set[str], last_names: dict[str, str]) -> str | None:
    """The one candidate on the field for the play, else in the game, else by last name; None if unclear."""
    for pool in (candidates & on_field, candidates & in_game, candidates):
        if len(pool) > 1:
            pool = {c for c in pool if _letters(last_names.get(c)) and _letters(last_names.get(c)) in _letters(mention.name)}
        if len(pool) == 1:
            return next(iter(pool))
    return None


def _most_common(counts: Counter[str]) -> str:
    return min(counts, key=lambda k: (-counts[k], k))


@dataclass
class Rosters:
    """Weekly rosters of every season: jersey lookups and one position per player and season."""

    jerseys: dict[tuple[int, str, int, int], set[str]] = field(default_factory=lambda: defaultdict(set))
    last_names: dict[str, str] = field(default_factory=dict)
    positions: dict[tuple[int, str], str] = field(default_factory=dict)


def read_rosters(frames: dict[int, pl.DataFrame]) -> Rosters:
    """A player's position is his most common one that season, depth chart position first. A plain
    "DB" says neither CB nor S: such a player takes his listed CB or S from the other seasons, then
    his Next Gen Stats position, then CB."""
    out = Rosters()
    by_season: dict[tuple[int, str], Counter[str]] = defaultdict(Counter)
    overall: dict[str, Counter[str]] = defaultdict(Counter)
    ngs: dict[str, Counter[str]] = defaultdict(Counter)
    cols = ("team", "week", "jersey_number", "gsis_id", "last_name", "depth_chart_position", "position", "ngs_position")
    for season, df in frames.items():
        for team, week, jersey, pid, last, chart, listed, ngs_pos in df.filter(pl.col("game_type") == "REG").select(cols).iter_rows():
            if not pid:
                continue
            if last:
                out.last_names[pid] = last
            if jersey is not None:
                out.jerseys[(season, team_code(team), int(week), int(jersey))].add(pid)
            group = GROUP.get(chart) or GROUP.get(listed) or chart or listed
            if group:
                by_season[(season, pid)][group] += 1
                if group in ("CB", "S"):
                    overall[pid][group] += 1
            if ngs_pos in NGS_GROUP:
                ngs[pid][NGS_GROUP[ngs_pos]] += 1
    for (season, pid), counts in by_season.items():
        specific = Counter({g: n for g, n in counts.items() if g != "DB"})
        counts = specific or overall.get(pid) or ngs.get(pid) or Counter({"CB": 1})
        out.positions[(season, pid)] = _most_common(counts)
    return out


# ---------------------------------------------------------------- one season


class Injury(NamedTuple):
    position: str
    returned: bool
    # No later snap for his side of the ball in the game, so he had little or no chance to return.
    no_later_snap: bool
    # Later team games missed, and whether the season ended first. (0, False) if he returned.
    missed: int
    censored: bool


@dataclass
class Tally:
    snaps: Counter[str] = field(default_factory=Counter)
    injuries: list[Injury] = field(default_factory=list)
    # Per position, one list per clean team-game: each player's share of the side's snaps, highest first.
    shares: dict[str, list[list[float]]] = field(default_factory=lambda: defaultdict(list))
    side_snaps: Counter[str] = field(default_factory=Counter)
    counts: Counter[str] = field(default_factory=Counter)
    season_rates: dict[int, float] = field(default_factory=dict)  # injuries per 1,000 player-snaps


def games_missed(team_weeks: Iterable[int], week: int, seen_weeks: Iterable[int]) -> tuple[int, bool]:
    """Later team games before he is next on the field, and True if the season ended first."""
    later = [w for w in team_weeks if w > week]
    back = min((w for w in seen_weeks if w > week), default=None)
    if back is None:
        return len(later), True
    return sum(w < back for w in later), False


def _ids(text: str | None) -> set[str]:
    return {x for x in (text or "").split(";") if x}


def tally_season(season: int, pbp: pl.DataFrame, part: pl.DataFrame, rosters: Rosters, out: Tally) -> None:
    lists = part.select(
        pl.col("nflverse_game_id").alias("game_id"), pl.col("play_id").cast(pl.Int64), "offense_players", "defense_players"
    ).unique(["game_id", "play_id"], keep="first", maintain_order=True)
    plays = (
        pbp.filter(pl.col("season_type") == "REG")
        .select("game_id", pl.col("play_id").cast(pl.Int64), "week", "home_team", "away_team", "posteam", "defteam", "play_type", "desc", "order_sequence")
        .join(lists, on=["game_id", "play_id"], how="left")
        .sort("game_id", "order_sequence", "play_id")
    )
    games = plays.partition_by("game_id", maintain_order=True)
    team_weeks: dict[str, set[int]] = defaultdict(set)
    seen: dict[str, set[int]] = defaultdict(set)
    snaps_before = out.snaps.total()
    pending: list[tuple[str, str, int, bool, bool]] = []  # id, team, week, returned, no later snap

    for game in games:
        rows = list(game.iter_rows(named=True))
        week = int(rows[0]["week"])
        teams = [team_code(rows[0]["home_team"]), team_code(rows[0]["away_team"])]
        for t in teams:
            team_weeks[t].add(week)
        fields = [(_ids(r["offense_players"]), _ids(r["defense_players"])) for r in rows]
        in_game = set().union(*(o | d for o, d in fields))
        for pid in in_game:
            seen[pid].add(week)

        player_snaps: dict[tuple[str, str], Counter[str]] = defaultdict(Counter)
        side_snaps: Counter[tuple[str, str]] = Counter()
        last_seen: dict[str, int] = {}
        last_snap: dict[tuple[str, str], int] = {}
        for i, (r, (off, dfn)) in enumerate(zip(rows, fields, strict=True)):
            last_seen.update(dict.fromkeys(off | dfn, i))
            if r["play_type"] not in SNAP_TYPES:
                continue
            for side, team, ids in (("offense", r["posteam"], off), ("defense", r["defteam"], dfn)):
                if not ids:
                    out.counts["side-snaps without a participation list"] += 1
                    continue
                team = team_code(team)
                side_snaps[(team, side)] += 1
                last_snap[(team, side)] = i
                for pid in ids:
                    pos = rosters.positions.get((season, pid))
                    if pos is None:
                        out.counts["player-snaps without a roster position"] += 1
                    elif pos in POSITIONS:
                        out.snaps[pos] += 1
                        player_snaps[(team, pos)][pid] += 1

        hurt: set[tuple[str, str]] = set()
        for i, (r, (off, dfn)) in enumerate(zip(rows, fields, strict=True)):
            done: set[str] = set()
            for m in injured_in(r["desc"]):
                out.counts["announced injuries"] += 1
                candidates = rosters.jerseys.get((season, m.team, week, m.jersey), set())
                pid = resolve(m, candidates, off | dfn, in_game, rosters.last_names)
                pos = rosters.positions.get((season, pid)) if pid else None
                if pid is None or pos is None:
                    # Position unknown, so no position on that team is known to be injury-free.
                    out.counts["not matched to one rostered player"] += 1
                    hurt.update((m.team, p) for p in POSITIONS)
                    continue
                if pid in done:
                    continue
                done.add(pid)
                hurt.add((m.team, pos))
                if pos not in POSITIONS:
                    out.counts["K, P or LS"] += 1
                elif r["play_type"] not in SNAP_TYPES:
                    out.counts["not on a run or pass snap"] += 1
                elif pid not in off | dfn:
                    out.counts["not on the snap's participation list"] += 1
                else:
                    out.counts["used"] += 1
                    side = "offense" if pid in off else "defense"
                    pending.append((pid, m.team, week, last_seen[pid] > i, last_snap[(m.team, side)] <= i))

        for t in teams:
            for pos in POSITIONS:
                total = side_snaps[(t, "offense" if pos in OFFENSE else "defense")]
                if not total or (t, pos) in hurt:
                    continue
                counts = sorted(player_snaps[(t, pos)].values(), reverse=True)
                out.shares[pos].append([n / total for n in counts])
                out.side_snaps[pos] += total
        out.counts["team-games"] += 2

    snaps = out.snaps.total() - snaps_before
    if snaps:
        out.season_rates[season] = 1000 * len(pending) / snaps
    for pid, team, week, returned, no_later in pending:
        missed, censored = (0, False) if returned else games_missed(team_weeks[team], week, seen[pid])
        out.injuries.append(Injury(rosters.positions[(season, pid)], returned, no_later, missed, censored))


# ---------------------------------------------------------------- estimates


def games_out_curve(durations: Iterable[tuple[int, bool]], min_at_risk: int = MIN_AT_RISK) -> dict[str, Any]:
    """Kaplan-Meier over whole games. Each duration is (later games missed, season ended first).

    A player censored at n missed n games and then the season ended, so whether he would have played
    the next one is unknown: he counts as at risk below n only. probability[n] is the chance of
    missing exactly n games. The curve stops at the first n with fewer than min_at_risk players still
    followed; what is left is the tail, "at least n games".
    """
    rows = list(durations)
    left = 1.0
    curve: list[dict[str, Any]] = []
    n = 0
    while True:
        at_risk = sum(d > n if c else d >= n for d, c in rows)
        if at_risk < max(1, min_at_risk):
            break
        back = sum(d == n and not c for d, c in rows)
        curve.append({"games": n, "atRisk": at_risk, "cameBack": back, "probability": round(left * back / at_risk, DIGITS)})
        left *= 1 - back / at_risk
        n += 1
    tail = round(1 - sum(r["probability"] for r in curve), DIGITS)
    return {"exactly": curve, "tail": {"atLeastGames": n, "probability": max(0.0, tail)}}


def share_rows(team_games: list[list[float]], ranks: int) -> list[dict[str, Any]]:
    """Mean share per usage rank over every team-game; a rank nobody filled counts as 0."""
    n = len(team_games)
    return [
        {"rank": r + 1, "share": round(sum(g[r] for g in team_games if len(g) > r) / n, DIGITS), "teamGamesUsed": sum(len(g) > r for g in team_games)}
        for r in range(ranks)
    ]


def _head(keep: list[int], version: str) -> dict[str, Any]:
    return {
        "schemaVersion": 1,
        "fitted": True,
        "seasons": keep,
        "seasonType": "regular season",
        "license": LICENSE,
        "credit": CREDIT,
        "sources": [f"nflverse {t} via nflreadpy {version} ({f})" for t, f in (
            ("play-by-play", "load_pbp"), ("participation", "load_participation"), ("weekly rosters", "load_rosters_weekly"))],
    }


def snap_shares(tally: Tally, keep: list[int], version: str, ranks: dict[str, int]) -> dict[str, Any]:
    positions = {}
    for pos in POSITIONS:
        games = tally.shares[pos]
        if not games:
            raise ValueError(f"no team-game without an announced {pos} injury")
        positions[pos] = {
            "teamGames": len(games),
            "teamSnaps": tally.side_snaps[pos],
            "meanOnField": round(sum(map(sum, games)) / len(games), DIGITS),
            "ranks": share_rows(games, ranks[pos]),
        }
    return {
        **_head(keep, version),
        "generatedBy": "uv run --project pipeline python -m pipeline.roster",
        "note": "Per position, the mean share of the team's run and pass snaps (offense or defense, his side) by usage rank within each team-game: rank 1 is the player at the position with the most snaps that day, not the listed starter. Only team-games with no announced in-game injury at that position, on any play. A rank nobody filled counts as 0; teamGamesUsed is how many team-games filled it. teamSnaps is the snaps those team-games had. meanOnField is the mean number of the position's players on the field, over every rank, listed or not. Ranks run to the position's max in data/franchise/roster.json.",
        "limits": "Players out before kickoff are not flagged, so the shares are of the men who were available that day. Positions follow the weekly roster's depth chart position, not where a player lined up.",
        "totalTeamGames": tally.counts["team-games"],
        "positions": positions,
    }


def injury_rates(tally: Tally, keep: list[int], version: str) -> dict[str, Any]:
    by_pos = {p: [i for i in tally.injuries if i.position == p] for p in POSITIONS}
    out_durations = {p: [(i.missed, i.censored) for i in rows if not i.returned] for p, rows in by_pos.items()}
    thin = [p for p in POSITIONS if len(out_durations[p]) < MIN_NOT_RETURNED]
    # Thin positions share one curve; if even that is thin, it is fitted on every position.
    thin_pool = thin if sum(len(out_durations[p]) for p in thin) >= MIN_NOT_RETURNED else list(POSITIONS)

    def rates(rows: list[Injury], snaps: int) -> dict[str, Any]:
        if not rows or not snaps:
            raise ValueError("a position has no injuries or no snaps")
        returned = sum(i.returned for i in rows)
        return {
            "snaps": snaps,
            "injuries": len(rows),
            "injuriesPer1000Snaps": round(1000 * len(rows) / snaps, DIGITS),
            "returnedSameGame": returned,
            "sameGameReturnShare": round(returned / len(rows), DIGITS),
            "notReturnedNoLaterSnap": sum(i.no_later_snap and not i.returned for i in rows),
        }

    def missed(pool: list[str]) -> dict[str, Any]:
        durations = [d for p in pool for d in out_durations[p]]
        return {"pooledFrom": sorted(pool), "players": len(durations), "seasonEndedFirst": sum(c for _, c in durations), **games_out_curve(durations)}

    return {
        **_head(keep, version),
        "generatedBy": "uv run --project pipeline python -m pipeline.roster",
        "note": "Per position, on run and pass snaps: announced injuries per 1,000 player-snaps, the share who were on the field again later in the same game, and for the rest how many of the team's later games they missed. K, P and LS are left out. Numerator and denominator are the same snaps: the injured player must be on that snap's participation list. gamesMissed.exactly gives the chance of missing exactly that many games (0 is done for the day but back the next game); gamesMissed.tail is the chance of missing at least atLeastGames. The probabilities and the tail sum to 1.",
        "censoring": "Regular-season end counts as 'at least n': a Kaplan-Meier estimate over whole games. A player still out when the season ends after n missed games is at risk only below n. cameBack / atRisk is the chance of playing again after exactly that many games.",
        "tailRule": f"The curve stops at the first game count with fewer than {MIN_AT_RISK} players still followed. The chance left there is the tail: treat it as out for the rest of the season.",
        "pooling": {
            "rule": f"Rates and same-game return are each position's own. Games missed is a position's own when at least {MIN_NOT_RETURNED} of its injuries had no same-game return; positions with fewer are pooled with each other, or with all nine if they are still under that together (pooledFrom lists them).",
            "gamesMissedPooled": thin,
        },
        "limits": "Announced in-game injuries only. Practice, illness and post-game injuries, and ones announced late, are missing, so real absence is higher. A game missed means no participation on any play, so a dressed backup who did not play, or a player who was cut, counts as still out: a reviewer's estimate against regular players, 2016-2023, is that this makes games missed about 4 to 6% too long overall and about 7% for QB, RB and TE. notReturnedNoLaterSnap counts players hurt so late that their side had no later run or pass snap, so the return share is lower than the chance of returning when time is left. Injuries on plays wiped out by a penalty and on kicks are not counted. "
        f"The announced rate goes from {tally.season_rates[keep[0]]:.2f} per 1,000 snaps in {keep[0]} to {tally.season_rates[keep[-1]]:.2f} in {keep[-1]}; seasons are pooled without weights.",
        "eventCounts": {k: tally.counts[k] for k in ("announced injuries", "used", "K, P or LS", "not on a run or pass snap", "not on the snap's participation list", "not matched to one rostered player")},
        "overall": rates(tally.injuries, sum(tally.snaps[p] for p in POSITIONS)) | {"gamesMissed": missed(list(POSITIONS))},
        "positions": {p: rates(by_pos[p], tally.snaps[p]) | {"gamesMissed": missed(thin_pool if p in thin else [p])} for p in POSITIONS},
    }


def dumps(obj: Any) -> str:
    """Sorted keys. Not the caller's dumps, which drops the space after a comma in listed text."""
    return json.dumps(obj, indent=2, ensure_ascii=False, sort_keys=True) + "\n"


# ---------------------------------------------------------------- command


def refuse_holdout(keep: list[int], root: Path) -> None:
    cfg = read_json(root, Path("data/game/config.json"))["seasons"]
    bad = [s for s in keep if s >= int(cfg["neverTrainFrom"]) or s in cfg["holdout"]]
    if bad or not keep:
        raise ValueError(f"refusing seasons {bad or keep}: the holdout is never read here")


def collect(source: Source, keep: list[int], root: Path = REPO, log: Callable[[str], None] = _log) -> Tally:
    refuse_holdout(keep, root)
    rosters = read_rosters({s: source.load_season(WEEKLY_ROSTERS, s) for s in keep})
    tally = Tally()
    for s in keep:
        log(f"reading {s}")
        tally_season(s, source.load_season(spec("pbp"), s), source.load_season(spec("participation"), s), rosters, tally)
    return tally


def build(source: Any, root: Path = REPO, log: Callable[[str], None] = _log) -> tuple[dict[str, Any], dict[str, Any]]:
    keep = seasons(root)
    tally = collect(source, keep, root, log)
    ranks = {p: int(v["max"]) for p, v in read_json(root, ROSTER_RULES)["positions"].items()}
    shares = snap_shares(tally, keep, source.version, ranks)
    rates = injury_rates(tally, keep, source.version)
    for path, obj in ((SHARES_OUT, shares), (INJURIES_OUT, rates)):
        write_atomic(root / path, dumps(obj))
        log(f"wrote {path}")
    log(f"counts: {dict(sorted(tally.counts.items()))}")
    return shares, rates


def main() -> int:
    from pipeline import cache
    from pipeline.sources import NflreadpySource

    path = cache.cache_dir()
    try:
        cache.prepare(path)
    except cache.CacheNotWritable as e:
        print(str(e), file=sys.stderr)
        return 2
    build(NflreadpySource(path))
    return 0


if __name__ == "__main__":
    sys.exit(main())
