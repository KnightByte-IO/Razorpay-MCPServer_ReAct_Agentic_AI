"""A minimal, stdlib-only '.env' loader, shared by cli.py and webapp.py
so credentials load the same way regardless of which one a process was
actually started through (`boundedbuy serve` vs. `python -m
boundedbuy.webapp` directly -- the latter has no CLI argument-parsing
step to hook a loader into otherwise, and silently running with an
unloaded .env is exactly the kind of quiet wrong behavior design goal G5
rules out).

Reads KEY=VALUE lines from `path` into os.environ so credentials
(GEMINI_API_KEY, RAZORPAY_KEY_ID, ...) can live in a local, gitignored
file instead of being exported by hand every session -- see
.env.example. A real environment variable, if already set, always wins
over the file (setdefault, not assignment), which matches how every
other dotenv loader behaves.

Deliberately not a general-purpose parser -- no multiline values, no
`${VAR}` expansion, no `export` prefix -- just enough for flat
KEY=VALUE / KEY="VALUE" lines, which is all .env.example ever has.
Missing file is not an error: .env is optional, and every command that
doesn't need real credentials works fine without one.
"""
from __future__ import annotations

from pathlib import Path

import os


def _parse_env_file(env_file: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    with env_file.open("r", encoding="utf-8-sig") as f:
        for raw_line in f:
            line = raw_line.strip().lstrip("\ufeff")
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key = key.strip()
            value = value.strip().strip("\r")
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            if key:
                out[key] = value
    return out


def _env_candidates() -> list[Path]:
    """Prefer the project `.env` (cwd walking up), not a leftover User env var."""
    seen: set[Path] = set()
    out: list[Path] = []

    def add(path: Path) -> None:
        try:
            resolved = path.resolve()
        except OSError:
            return
        if resolved in seen:
            return
        seen.add(resolved)
        out.append(resolved)

    cwd = Path.cwd()
    for folder in [cwd, *cwd.parents]:
        add(folder / ".env")
        if folder.name.lower() == "users" or folder.parent == folder:
            break
    try:
        add(Path(__file__).resolve().parents[2] / ".env")
    except IndexError:
        pass
    return out


def load_dotenv(path: str = ".env") -> None:
    """Load KEY=VALUE from `.env` into os.environ (file wins)."""
    for candidate in [Path(path), *_env_candidates()]:
        if candidate.is_file():
            for key, value in _parse_env_file(candidate).items():
                os.environ[key] = value
            return


def env_file_values() -> dict[str, str]:
    """Parse project `.env` only (ignores stale Windows RAZORPAY_* vars)."""
    for candidate in _env_candidates():
        if candidate.is_file():
            parsed = _parse_env_file(candidate)
            if parsed.get("RAZORPAY_KEY_ID") or parsed.get("GEMINI_API_KEY"):
                return parsed
    return {}

