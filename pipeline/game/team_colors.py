"""The team colors (docs/specs/m2-team-colors.md, section 1): one designed color slot per team in
data/teams/colors.json, 0 to 7, keyed by the nickname in data/teams/names.json."""

from __future__ import annotations

import json
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import Any

SLOTS = range(8)


def form_problems(colors: Mapping[str, Any], nicknames: Iterable[str]) -> list[str]:
    """Every team has a whole-number slot from 0 to 7, and every slot is for a team in
    data/teams/names.json."""
    teams = list(nicknames)
    known = set(teams)
    out = [f"{n!r} has no color" for n in teams if n not in colors]
    out += [f"color for {n!r}, which is not a team in data/teams/names.json" for n in colors if n not in known]
    # type(), not isinstance(): true is an int in Python.
    out += [f"color {c!r} of {n!r} is not a slot from 0 to 7" for n, c in colors.items() if type(c) is not int or c not in SLOTS]
    return out


def check_file(colors_path: Path, names_path: Path) -> list[str]:
    colors = json.loads(colors_path.read_text(encoding="utf-8"))["colors"]
    nicknames = [t["nickname"] for t in json.loads(names_path.read_text(encoding="utf-8"))["teams"]]
    return form_problems(colors, nicknames)
