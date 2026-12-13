"""The phone score bug's team codes (docs/specs/m2-phone-layout.md, Decision 14): three designed
letters per team in data/teams/codes.json, keyed by the nickname in data/teams/names.json and made
from it, never the place. A code must not be a real NFL team abbreviation, current or historical,
because three-letter team codes are a real league's marks. The real
abbreviations are a hand-kept list in the local-only pipeline/game/real_names.py (`ABBREVIATIONS`,
gitignored, never shipped, as its nicknames and cities are); this module holds only the rule, so no
real mark is written in the repo."""

from __future__ import annotations

import json
import re
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import Any

CODE = re.compile(r"^[A-Z]{3}$")


def form_problems(codes: Mapping[str, Any], nicknames: Iterable[str]) -> list[str]:
    """Every team has a code of three capital letters, no two teams share one, and every code is
    for a team in data/teams/names.json."""
    out: list[str] = []
    teams = list(nicknames)
    out += [f"{n!r} has no code" for n in teams if n not in codes]
    known = set(teams)
    out += [f"code for {n!r}, which is not a team in data/teams/names.json" for n in codes if n not in known]
    seen: dict[str, str] = {}
    for nickname, code in codes.items():
        if not isinstance(code, str) or not CODE.match(code):
            out.append(f"code {code!r} of {nickname!r} is not three capital letters")
            continue
        if code in seen:
            out.append(f"code {code!r} is used by both {seen[code]!r} and {nickname!r}")
        seen[code] = nickname
    return out


def real_collisions(codes: Mapping[str, Any], abbreviations: Iterable[str]) -> list[str]:
    """Codes that equal a real abbreviation (case-insensitive)."""
    real = {a.strip().upper() for a in abbreviations}
    return [f"code {c!r} of {n!r}" for n, c in codes.items() if isinstance(c, str) and c.upper() in real]


def check_file(codes_path: Path, names_path: Path, abbreviations: Iterable[str] | None) -> list[str]:
    """Form problems, plus real-abbreviation collisions when the local list is given."""
    codes = json.loads(codes_path.read_text(encoding="utf-8"))["codes"]
    nicknames = [t["nickname"] for t in json.loads(names_path.read_text(encoding="utf-8"))["teams"]]
    return form_problems(codes, nicknames) + ([] if abbreviations is None else real_collisions(codes, abbreviations))
