"""A minimal, stdlib-only '.env' loader, shared by cli.py and webapp.py
so credentials load the same way regardless of which one a process was
actually started through (`boundedbuy serve` vs. `python -m
boundedbuy.webapp` directly -- the latter has no CLI argument-parsing
step to hook a loader into otherwise, and silently running with an
unloaded .env is exactly the kind of quiet wrong behavior design goal G5
rules out).

Reads KEY=VALUE lines from `path` into os.environ so credentials
(ANTHROPIC_API_KEY, RAZORPAY_KEY_ID, ...) can live in a local, gitignored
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

import os


def load_dotenv(path: str = ".env") -> None:
    if not os.path.exists(path):
        return
    with open(path, "r", encoding="utf-8") as f:
        for raw_line in f:
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key = key.strip()
            value = value.strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            if key:
                os.environ.setdefault(key, value)
