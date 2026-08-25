"""The Policy interface and the state/action types every policy shares.

This is deliberately the *only* seam between "how the agent reasons" and
"everything else" (the Budget Guard, the gateway, the audit log). A
policy never touches storage, never sees a database connection, and
never makes an authorization decision -- it only ever proposes. That
separation is what makes ScriptedPolicy and GeminiPolicy fully
interchangeable, and what makes it possible to unit-test the guard and
the audit trail (tests/test_guard.py, test_storage_atomicity.py) without
any policy, real or scripted, in the loop at all.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Optional, Union

from ..models import Money


@dataclass
class Observation:
    """What the policy is told happened after a proposed Action -- the
    o_t in Section 4.1 of the design report. Covers both possible
    outcomes: the Budget Guard refusing it outright, or the guard
    approving it but the (fake or real) payment gateway itself failing."""

    approved_by_guard: bool
    guard_reason: str
    gateway_ok: Optional[bool] = None
    gateway_detail: str = ""
    payment_id: Optional[str] = None


@dataclass
class HistoryStep:
    thought: str
    action: Optional["Action"]
    observation: Optional[Observation]


@dataclass
class AgentState:
    goal: str
    principal_id: str
    budget_id: str
    remaining: Money  # kept in sync by agent.py after every guard decision
    history: list[HistoryStep] = field(default_factory=list)

    def attempted_skus(self) -> set[str]:
        skus = set()
        for step in self.history:
            if step.action is not None:
                sku = step.action.args.get("sku")
                if sku:
                    skus.add(sku)
        return skus


@dataclass
class Action:
    tool_name: str
    args: dict
    cost: Money
    thought: str


@dataclass
class FinalResponse:
    thought: str
    message: str


PolicyOutput = Union[Action, FinalResponse]


class Policy(ABC):
    @abstractmethod
    def decide(self, state: AgentState) -> PolicyOutput:
        """Given the current state, return either the next Action to
        propose or a FinalResponse that ends the session (design report
        Section 4.1's terminal transition)."""
