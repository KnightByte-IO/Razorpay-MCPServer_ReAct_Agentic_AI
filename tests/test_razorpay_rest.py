"""Offline tests for Razorpay test-mode REST helpers (no network)."""
from __future__ import annotations

import hmac
import unittest
from hashlib import sha256

from boundedbuy.mcp.razorpay_rest import RazorpayRestGateway, _stringify_notes


class RazorpayRestOfflineTests(unittest.TestCase):
    def test_refuses_live_key_id(self):
        with self.assertRaises(RuntimeError):
            RazorpayRestGateway(key_id="rzp_live_abc", key_secret="secret")

    def test_refuses_missing_keys(self):
        with self.assertRaises(RuntimeError):
            RazorpayRestGateway(key_id="", key_secret="")

    def test_signature_round_trip(self):
        gw = RazorpayRestGateway(key_id="rzp_test_abc", key_secret="supersecret")
        order_id, payment_id = "order_1", "pay_1"
        sig = hmac.new(b"supersecret", f"{order_id}|{payment_id}".encode(), sha256).hexdigest()
        self.assertTrue(gw.verify_signature(order_id, payment_id, sig))
        self.assertFalse(gw.verify_signature(order_id, payment_id, "nope"))
        self.assertFalse(gw.verify_signature("", payment_id, sig))

    def test_notes_are_string_and_short(self):
        notes = _stringify_notes({"txn_id": 12, "a_very_long_key_name": "x" * 400})
        self.assertEqual(notes["txn_id"], "12")
        self.assertTrue(all(len(k) <= 15 for k in notes))
        self.assertTrue(all(len(v) <= 256 for v in notes.values()))
