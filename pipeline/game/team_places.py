"""The team display locations (real US cities and states/regions): one designed location per team in
data/teams/places.json, keyed by the nickname in data/teams/names.json. Real cities and states are
allowed when paired with fictional nicknames; real NFL nicknames are rejected against the
local-only pipeline/game/real_names.py (`NICKNAMES`, gitignored, never shipped)."""

from __future__ import annotations

import json
import re
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import Any


def _words(s: str) -> str:
    return re.sub(r"\s+", " ", s.strip().lower())


def form_problems(places: Mapping[str, Any], nicknames: Iterable[str]) -> list[str]:
    """Every team has a non-empty string place, no two teams share one (case-insensitive), and
    every entry is for a team in data/teams/names.json."""
    out: list[str] = []
    teams = list(nicknames)
    known = set(teams)
    out += [f"{n!r} has no place" for n in teams if n not in places]
    out += [f"place for {n!r}, which is not a team in data/teams/names.json" for n in places if n not in known]
    seen: dict[str, str] = {}
    for nickname, place in places.items():
        if not isinstance(place, str) or place.strip() == "":
            out.append(f"place {place!r} of {nickname!r} is not a non-empty string")
            continue
        key = _words(place)
        if key in seen:
            out.append(f"place {place!r} is used by both {seen[key]!r} and {nickname!r}")
        seen[key] = nickname
    return out


def real_collisions(places: Mapping[str, Any], real_nicknames: Iterable[str]) -> list[str]:
    """Places that match a real NFL nickname (singular or plural, case-insensitive)."""
    real = {_words(n) for n in real_nicknames}
    stems = {n.rstrip("s") for n in real}
    out: list[str] = []
    for nickname, place in places.items():
        if not isinstance(place, str):
            continue
        w = _words(place)
        if w in real or w.rstrip("s") in stems:
            out.append(f"place {place!r} of {nickname!r}")
    return out


def check_file(places_path: Path, names_path: Path, real_nicknames: Iterable[str] | None) -> list[str]:
    """Form problems, plus real-nickname collisions when the local list is given."""
    places = json.loads(places_path.read_text(encoding="utf-8"))["places"]
    nicknames = [t["nickname"] for t in json.loads(names_path.read_text(encoding="utf-8"))["teams"]]
    return form_problems(places, nicknames) + ([] if real_nicknames is None else real_collisions(places, real_nicknames))
