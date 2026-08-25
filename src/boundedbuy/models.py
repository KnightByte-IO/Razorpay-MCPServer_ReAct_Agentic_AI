"""Core domain types.

Money is represented as an integer number of paise (1/100 INR) everywhere
in this codebase -- never as a float, and never as a string-formatted
Decimal that has to be parsed back out of SQLite. Integer minor units is
the standard, boring, correct way to handle money in software: it makes
`remaining -= cost` exact, makes SQL comparisons exact, and makes the
B_t >= 0 invariant (see guard.py) a plain integer comparison with no
floating-point edge cases to reason about.

These dataclasses are intentionally thin. The invariants that actually
matter -- the budget can't go negative, a delegator can't spend past
their own sub-limit, a pooled action needs consensus -- are enforced in
storage.py (atomically, at the database layer) and guard.py, not smuggled
into constructors or setters here. A dataclass that "validates itself" is
easy to bypass by constructing it a different way; a database constraint
and an atomic UPDATE are not.
"""
from __future__ import annotations

import enum
import secrets
import time
import uuid
from decimal import Decimal, ROUND_HALF_UP
from dataclasses import dataclass, field
from typing import Optional

Money = int  # integer paise


def rupees(amount: float) -> Money:
    """Convert a rupee amount (e.g. 199.50) to integer paise (19950)."""
    return int((Decimal(str(amount)) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def format_inr(paise: Money) -> str:
    rupees_part, paise_part = divmod(abs(paise), 100)
    sign = "-" if paise < 0 else ""
    return f"{sign}₹{rupees_part:,}.{paise_part:02d}"


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:16]}"


def new_secret(prefix: str = "tok") -> str:
    return f"{prefix}_{secrets.token_hex(16)}"


def now() -> float:
    return time.time()


class OwnerType(str, enum.Enum):
    BUYER = "buyer"
    POOL = "pool"


class VotePolicy(str, enum.Enum):
    """A delegator's standing instruction for how their vote is cast on a
    pooled action, evaluated by guard.authorize_pool (Section 4.4 / 6.3 of
    the design report)."""

    ALWAYS = "always"   # standing approval for any within-sub-limit action
    PROMPT = "prompt"    # ask interactively (see cli.py); auto-denied if
                         # no callback is supplied (fail closed, Section 10.2)
    NEVER = "never"      # standing refusal; never counted toward consensus


class TxnStatus(str, enum.Enum):
    PROPOSED = "proposed"
    APPROVED = "approved"
    EXECUTED = "executed"
    REFUSED = "refused"
    FAILED = "failed"


class Decision(str, enum.Enum):
    APPROVE = "approve"
    REFUSE = "refuse"


@dataclass
class Budget:
    budget_id: str
    owner_type: OwnerType
    total_limit: Money
    remaining: Money
    risk_threshold: float = 1.0
    consensus_k: Optional[int] = None
    created_at: float = field(default_factory=now)
    expires_at: Optional[float] = None
    spend_token: str = field(default_factory=lambda: new_secret("spk"))

    @classmethod
    def new_single(cls, limit: Money, *, risk_threshold: float = 1.0,
                   ttl_seconds: Optional[float] = None) -> "Budget":
        return cls(
            budget_id=new_id("bud"),
            owner_type=OwnerType.BUYER,
            total_limit=limit,
            remaining=limit,
            risk_threshold=risk_threshold,
            consensus_k=None,
            expires_at=(now() + ttl_seconds) if ttl_seconds else None,
        )

    @classmethod
    def new_pool(cls, *, consensus_k: int, risk_threshold: float = 1.0,
                 ttl_seconds: Optional[float] = None) -> "Budget":
        return cls(
            budget_id=new_id("pool"),
            owner_type=OwnerType.POOL,
            total_limit=0,
            remaining=0,
            risk_threshold=risk_threshold,
            consensus_k=consensus_k,
            expires_at=(now() + ttl_seconds) if ttl_seconds else None,
        )


@dataclass
class Delegation:
    delegation_id: str
    budget_id: str
    principal_id: str
    sub_limit: Money
    sub_spent: Money
    vote_policy: VotePolicy = VotePolicy.ALWAYS
    vote_token: str = field(default_factory=lambda: new_secret("vtk"))

    @classmethod
    def new(cls, budget_id: str, principal_id: str, sub_limit: Money,
            vote_policy: VotePolicy = VotePolicy.ALWAYS) -> "Delegation":
        return cls(
            delegation_id=new_id("del"),
            budget_id=budget_id,
            principal_id=principal_id,
            sub_limit=sub_limit,
            sub_spent=0,
            vote_policy=vote_policy,
        )

    @property
    def headroom(self) -> Money:
        return self.sub_limit - self.sub_spent


@dataclass
class Transaction:
    txn_id: str
    budget_id: str
    principal_id: str
    tool_name: str
    args: dict
    proposed_cost: Money
    platform_ref: Optional[str]
    status: TxnStatus
    created_at: float = field(default_factory=now)


@dataclass
class AuditEntry:
    entry_id: str
    txn_id: Optional[str]
    actor: str
    action: str
    cost: Money
    remaining_after: Optional[Money]
    decision: Decision
    reason: str
    timestamp: float = field(default_factory=now)
    extra: Optional[dict] = None
    budget_id: Optional[str] = None


@dataclass
class GuardDecision:
    """Return type of BudgetGuard.authorize_single / authorize_pool --
    mirrors the Decision object referenced throughout Section 6 of the
    design report (Listings 1-4)."""

    approved: bool
    reason: str
    remaining_after: Optional[Money] = None
    payer_delegation_id: Optional[str] = None
    approvals: Optional[int] = None
    required: Optional[int] = None

    @property
    def decision(self) -> Decision:
        return Decision.APPROVE if self.approved else Decision.REFUSE
