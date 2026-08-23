"""A deterministic, in-memory stand-in for Razorpay's MCP server.

This is what makes `boundedbuy demo` and `boundedbuy evaluate` runnable
with zero configuration and zero external network calls: it implements
the exact same PaymentGateway interface RazorpayMCPClient does, so the
agent loop, the Budget Guard, and the audit trail are all exercised for
real -- the only thing that's fake is the actual card network at the
very bottom.

Failure is simulated, not random by default: an order whose `notes`
contain `force_decline: True` always fails (used by the adversarial
scenarios in scenarios.py to test graceful failure handling, Section
10.2 of the design report), and everything else succeeds. An optional
seeded failure rate is available for stress-testing but is off by
default so demo runs are reproducible.
"""
from __future__ import annotations

import random
from typing import Optional

from ..models import Money, new_id
from .base import GatewayResult, PaymentGateway


class FakeRazorpayMCP(PaymentGateway):
    def __init__(self, *, random_failure_rate: float = 0.0, seed: int = 7):
        self._rng = random.Random(seed)
        self._failure_rate = random_failure_rate
        self._orders: dict[str, dict] = {}

    def create_order(self, amount: Money, notes: dict) -> GatewayResult:
        order_id = new_id("order")
        forced_decline = bool(notes.get("force_decline"))
        random_decline = self._rng.random() < self._failure_rate
        if forced_decline or random_decline:
            reason = "forced test decline" if forced_decline else "simulated card decline"
            self._orders[order_id] = {"amount": amount, "notes": notes, "status": "failed"}
            return GatewayResult(ok=False, platform_ref=order_id, status="failed", detail=reason)

        payment_id = new_id("pay")
        self._orders[order_id] = {
            "amount": amount, "notes": notes, "status": "paid", "payment_id": payment_id,
        }
        return GatewayResult(ok=True, platform_ref=payment_id, status="paid",
                              detail=f"order {order_id} captured as {payment_id}")

    def fetch_order(self, platform_ref: str) -> GatewayResult:
        order = self._orders.get(platform_ref)
        if order is None:
            return GatewayResult(ok=False, platform_ref=platform_ref, status="not_found")
        return GatewayResult(ok=order["status"] == "paid", platform_ref=platform_ref,
                              status=order["status"])

    def create_refund(self, platform_ref: str, amount: Money) -> GatewayResult:
        refund_id = new_id("rfnd")
        return GatewayResult(ok=True, platform_ref=refund_id, status="refunded",
                              detail=f"refunded {amount} paise against {platform_ref}")
