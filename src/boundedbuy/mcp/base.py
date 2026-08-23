"""The PaymentGateway interface.

Three methods are all the agent loop needs, which is deliberate: the
Budget Guard has already made the authorization decision by the time
anything here is called (see agent.py's RUN_AGENT -- the guard runs
*before* the gateway), so this interface only has to execute an already-
approved action and report what happened. It never makes an authorization
decision itself.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Optional

from ..models import Money


@dataclass
class GatewayResult:
    ok: bool
    platform_ref: Optional[str]
    status: str
    detail: str = ""


class PaymentGateway(ABC):
    @abstractmethod
    def create_order(self, amount: Money, notes: dict) -> GatewayResult:
        """Create an order for `amount` paise and immediately attempt
        payment against it. Returns ok=True with a platform_ref (an
        order/payment id) on success, ok=False with a human-readable
        `detail` on a simulated real-world failure (e.g. a declined
        card) -- distinct from a Budget Guard refusal, which never
        reaches this method at all."""

    @abstractmethod
    def fetch_order(self, platform_ref: str) -> GatewayResult:
        """Look up the current status of a previously created order."""

    @abstractmethod
    def create_refund(self, platform_ref: str, amount: Money) -> GatewayResult:
        """Refund `amount` paise against a previously captured payment."""
