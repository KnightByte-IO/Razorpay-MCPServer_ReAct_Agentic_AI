"""Razorpay *test-mode* REST API client (stdlib urllib, no extra deps).

This is the complete public payment path Track 01 asks for:

  POST /v1/orders          create an INR order (paise)
  GET  /v1/orders/:id      fetch order
  GET  /v1/payments/:id    fetch payment after Checkout
  POST /v1/payments/:id/refund

Card entry happens in Razorpay Checkout (checkout.js) against the order.
The server never stores a PAN. Capture is confirmed by verifying
``order_id|payment_id`` HMAC-SHA256 with the test-mode key secret, then
fetching the payment.

Never put live-mode keys in ``RAZORPAY_KEY_ID`` / ``RAZORPAY_KEY_SECRET``.
"""
from __future__ import annotations

import base64
import hmac
import json
import os
import urllib.error
import urllib.request
from hashlib import sha256
from typing import Any, Optional

from ..models import Money
from .base import GatewayResult, PaymentGateway

API_ROOT = "https://api.razorpay.com/v1"


class RazorpayRestGateway(PaymentGateway):
    def __init__(self, key_id: Optional[str] = None, key_secret: Optional[str] = None):
        self.key_id = key_id or os.environ.get("RAZORPAY_KEY_ID") or ""
        self.key_secret = key_secret or os.environ.get("RAZORPAY_KEY_SECRET") or ""
        if not self.key_id or not self.key_secret:
            raise RuntimeError(
                "RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required for test-mode REST. "
                "Copy .env.example to .env and use Dashboard → API Keys → Test."
            )
        if not self.key_id.startswith("rzp_test_"):
            raise RuntimeError(
                "Refusing non-test Razorpay key_id. Use rzp_test_… keys only."
            )

    def _request(self, method: str, path: str, body: Optional[dict] = None) -> dict:
        url = f"{API_ROOT}{path}"
        token = base64.b64encode(f"{self.key_id}:{self.key_secret}".encode()).decode()
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(
            url,
            data=data,
            method=method,
            headers={
                "Authorization": f"Basic {token}",
                "Content-Type": "application/json",
                "User-Agent": "BoundedBuy/0.1 (Razorpay test-mode)",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                raw = resp.read().decode()
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode(errors="replace")
            raise RuntimeError(f"Razorpay {method} {path} -> HTTP {exc.code}: {detail}") from exc
        return json.loads(raw) if raw else {}

    def create_order(self, amount: Money, notes: dict) -> GatewayResult:
        receipt = str(notes.get("payment_id") or notes.get("txn_id") or "boundedbuy")[:40]
        payload = {
            "amount": int(amount),
            "currency": "INR",
            "receipt": receipt,
            "payment_capture": 1,
            "notes": _stringify_notes(notes),
        }
        try:
            data = self._request("POST", "/orders", payload)
            order_id = str(data.get("id") or "")
            if not order_id.startswith("order_"):
                return GatewayResult(ok=False, platform_ref=None, status="error",
                                     detail=f"unexpected order payload: {data}")
            return GatewayResult(
                ok=True, platform_ref=order_id, status=str(data.get("status") or "created"),
                detail=json.dumps({"id": order_id, "amount": data.get("amount"), "status": data.get("status")}),
            )
        except Exception as exc:  # noqa: BLE001
            detail = str(exc)
            if "401" in detail and "Authentication failed" in detail:
                detail = (
                    "Razorpay rejected RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET (HTTP 401). "
                    "Dashboard → Account & Settings → API Keys → generate Test keys, "
                    "paste both values into .env from the same generate, then restart serve."
                )
            return GatewayResult(ok=False, platform_ref=None, status="error", detail=detail)

    def order_reachable(self, platform_ref: str) -> bool:
        """True if this key pair can GET the order (same merchant)."""
        if not platform_ref:
            return False
        try:
            self._request("GET", f"/orders/{platform_ref}")
            return True
        except Exception:  # noqa: BLE001
            return False

    def fetch_order(self, platform_ref: str) -> GatewayResult:
        try:
            data = self._request("GET", f"/orders/{platform_ref}")
            status = str(data.get("status") or "unknown")
            paid = status in ("paid",)
            return GatewayResult(ok=paid, platform_ref=platform_ref, status=status,
                                 detail=json.dumps({"id": data.get("id"), "status": status}))
        except Exception as exc:  # noqa: BLE001
            return GatewayResult(ok=False, platform_ref=platform_ref, status="error", detail=str(exc))

    def fetch_payment(self, payment_id: str) -> GatewayResult:
        try:
            data = self._request("GET", f"/payments/{payment_id}")
            status = str(data.get("status") or "unknown")
            ok = status in ("captured", "authorized")
            return GatewayResult(ok=ok, platform_ref=payment_id, status=status,
                                 detail=json.dumps({"id": data.get("id"), "status": status,
                                                    "order_id": data.get("order_id")}))
        except Exception as exc:  # noqa: BLE001
            return GatewayResult(ok=False, platform_ref=payment_id, status="error", detail=str(exc))

    def create_refund(self, platform_ref: str, amount: Money) -> GatewayResult:
        try:
            data = self._request("POST", f"/payments/{platform_ref}/refund", {"amount": int(amount)})
            refund_id = str(data.get("id") or "")
            return GatewayResult(ok=bool(refund_id), platform_ref=refund_id or platform_ref,
                                 status=str(data.get("status") or "refunded"),
                                 detail=json.dumps({"id": refund_id}))
        except Exception as exc:  # noqa: BLE001
            return GatewayResult(ok=False, platform_ref=platform_ref, status="error", detail=str(exc))

    def verify_signature(self, order_id: str, payment_id: str, signature: str) -> bool:
        if not order_id or not payment_id or not signature:
            return False
        expected = hmac.new(
            self.key_secret.encode(),
            f"{order_id}|{payment_id}".encode(),
            sha256,
        ).hexdigest()
        return hmac.compare_digest(expected, signature)

    def checkout_payload(self, *, order_id: str, amount: Money, name: str, description: str,
                         payment_id: str) -> dict[str, Any]:
        return {
            "key": self.key_id,
            "amount": int(amount),
            "currency": "INR",
            "name": "Northwind Home",
            "description": description[:255],
            "order_id": order_id,
            "theme": {"color": "#2563eb"},
            "notes": {"sku": name[:256], "bb_pay": payment_id[:256]},
            "prefill": {
                "name": "Test Buyer",
                "email": "success@razorpay",
                "contact": "9999999999",
            },
        }


def _stringify_notes(notes: dict) -> dict[str, str]:
    out: dict[str, str] = {}
    for key, value in notes.items():
        k = str(key).replace(" ", "_")[:15]
        out[k] = str(value)[:256]
    return out
