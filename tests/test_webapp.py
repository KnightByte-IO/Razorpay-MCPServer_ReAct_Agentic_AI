"""Coverage for webapp.py -- the one module the rest of the suite never
touched, despite the CLI-equivalent /api/run, the human-vote step API
(/api/propose + /api/decide), and the real-Claude / real-Razorpay
fallback logic all living there.

Spins up a real ThreadingHTTPServer on a free localhost port (matching
how the module actually runs) and drives it with urllib -- an
integration test, not a mock of the handler. ANTHROPIC_API_KEY,
RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_MCP_TOKEN are forced
unset for the module's lifetime regardless of what a developer's real
.env/shell has set, specifically so these tests stay offline and
deterministic like the rest of the suite -- they prove the *fallback*
behavior (HybridGateway -> offline, ClaudePolicy -> scripted), not the
live integrations, which were verified by hand against real Docker/
Anthropic accounts and aren't reproducible in CI.
"""
from __future__ import annotations

import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

from boundedbuy import webapp

_ENV_KEYS_TO_CLEAR = ("ANTHROPIC_API_KEY", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_MCP_TOKEN")


def setUpModule():
    global _saved_env
    _saved_env = {k: os.environ.pop(k, None) for k in _ENV_KEYS_TO_CLEAR}
    # Handler.log_message prints one line per request to stdout by
    # design (see webapp.py) -- fine for a running server, just noise
    # under a test runner; silence it for the duration of this module.
    webapp.Handler.log_message = lambda self, fmt, *args: None


def tearDownModule():
    for k, v in _saved_env.items():
        if v is not None:
            os.environ[k] = v


class WebappTestCase(unittest.TestCase):
    """Base class: one real server per test class, one throwaway SQLite
    file per class (not per test -- matches how a single `boundedbuy
    serve` process is actually used, and exercises the same
    open-a-Storage-per-request pattern under repeated real requests)."""

    @classmethod
    def setUpClass(cls):
        cls._tmpdir = tempfile.TemporaryDirectory()
        cls.db_path = str(Path(cls._tmpdir.name) / "test_web.db")
        webapp._init_db(cls.db_path)
        webapp.Handler.db_path = cls.db_path
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), webapp.Handler)
        cls.base_url = f"http://127.0.0.1:{cls.server.server_address[1]}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)
        cls._tmpdir.cleanup()

    def call(self, method, path, body=None, expect_status=None):
        req = urllib.request.Request(
            self.base_url + path, method=method,
            data=json.dumps(body).encode() if body is not None else None,
            headers={"Content-Type": "application/json"} if body is not None else {},
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                status, payload = resp.status, json.loads(resp.read())
        except urllib.error.HTTPError as exc:
            status, payload = exc.code, json.loads(exc.read())
        if expect_status is not None:
            self.assertEqual(status, expect_status, f"{method} {path} -> {status}: {payload}")
        return status, payload

    def make_single_budget(self, amount=2000, principal="alice"):
        _, budget = self.call("POST", "/api/budget/single", {"principal": principal, "amount": amount}, 200)
        return budget["budget_id"]


class CatalogAndBudgetTests(WebappTestCase):
    def test_catalog_lists_real_items(self):
        status, items = self.call("GET", "/api/catalog", expect_status=200)
        self.assertGreater(len(items), 0)
        self.assertIn("sku", items[0])
        self.assertIn("price_label", items[0])

    def test_single_budget_round_trips_through_get(self):
        bid = self.make_single_budget(amount=1500, principal="bob")
        _, budget = self.call("GET", f"/api/budget/{bid}", expect_status=200)
        self.assertEqual(budget["remaining_label"], "₹1,500.00")
        self.assertEqual(budget["owner_type"], "buyer")

    def test_single_budget_missing_amount_is_400_not_a_crash(self):
        status, payload = self.call("POST", "/api/budget/single", {"principal": "x"}, expect_status=400)
        self.assertIn("error", payload)

    def test_single_budget_rejects_non_positive_amount(self):
        self.call("POST", "/api/budget/single", {"principal": "x", "amount": -5}, expect_status=400)
        self.call("POST", "/api/budget/single", {"principal": "x", "amount": 0}, expect_status=400)

    def test_unknown_budget_is_404_not_an_exception(self):
        self.call("GET", "/api/budget/does-not-exist", expect_status=404)

    def test_pool_consensus_k_out_of_range_is_400(self):
        self.call("POST", "/api/budget/pool", {
            "consensus_k": 5, "delegators": [{"name": "a", "limit": 100}],
        }, expect_status=400)

    def test_pool_rejects_bad_vote_policy(self):
        self.call("POST", "/api/budget/pool", {
            "consensus_k": 1, "delegators": [{"name": "a", "limit": 100, "vote_policy": "sometimes"}],
        }, expect_status=400)

    def test_malformed_json_body_is_400_not_a_crash(self):
        req = urllib.request.Request(self.base_url + "/api/budget/single", method="POST",
                                      data=b"{not valid json", headers={"Content-Type": "application/json"})
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req, timeout=10)
        self.assertEqual(ctx.exception.code, 400)

    def test_unknown_endpoint_is_404(self):
        self.call("GET", "/api/nonsense", expect_status=404)
        self.call("POST", "/api/nonsense", {}, expect_status=404)


class ProposeDecideTests(WebappTestCase):
    """The step-by-step path /api/propose + /api/decide -- what a real
    front end would drive instead of the one-shot /api/run."""

    def test_propose_then_decide_approves_within_budget(self):
        bid = self.make_single_budget(amount=2000)
        _, proposal = self.call("POST", "/api/propose",
                                 {"budget_id": bid, "category": "kitchen", "attempted": []}, 200)
        self.assertFalse(proposal["done"])
        act = proposal["action"]
        _, decision = self.call("POST", "/api/decide", {
            "budget_id": bid, "principal_id": "alice", "thought": proposal["thought"],
            "tool_name": act["tool_name"], "args": act["args"], "cost": act["cost"], "votes": {},
        }, 200)
        self.assertTrue(decision["approved"])
        self.assertEqual(decision["reason"], "within limit")

    def test_forced_over_limit_action_is_refused(self):
        bid = self.make_single_budget(amount=100)
        _, proposal = self.call("POST", "/api/propose",
                                 {"budget_id": bid, "force_sku": "KIT-001", "attempted": []}, 200)
        act = proposal["action"]
        self.assertEqual(act["args"]["sku"], "KIT-001")
        _, decision = self.call("POST", "/api/decide", {
            "budget_id": bid, "principal_id": "dave", "thought": proposal["thought"],
            "tool_name": act["tool_name"], "args": act["args"], "cost": act["cost"], "votes": {},
        }, 200)
        self.assertFalse(decision["approved"])
        self.assertIn("exceeds remaining budget", decision["reason"])

    def test_propose_on_unknown_budget_is_404(self):
        self.call("POST", "/api/propose", {"budget_id": "nope", "attempted": []}, expect_status=404)

    def test_decide_on_unknown_budget_is_404(self):
        self.call("POST", "/api/decide", {
            "budget_id": "nope", "tool_name": "create_order", "args": {"sku": "KIT-001"}, "cost": 100,
        }, expect_status=404)

    def test_goal_text_without_api_key_falls_back_to_scripted_honestly(self):
        """With ANTHROPIC_API_KEY cleared (see setUpModule), a free-text
        goal must still work -- via the scripted fallback -- and must
        say plainly that it fell back, not silently pretend to be Claude."""
        bid = self.make_single_budget(amount=2000)
        _, proposal = self.call("POST", "/api/propose",
                                 {"budget_id": bid, "goal_text": "stock a small kitchen", "attempted": []}, 200)
        self.assertEqual(proposal["policy_used"], "scripted_fallback")
        self.assertIn("ANTHROPIC_API_KEY", proposal["policy_note"])
        self.assertFalse(proposal["done"])  # the scripted planner still produced a real proposal

    def test_gateway_falls_back_to_offline_without_razorpay_credentials(self):
        """With RAZORPAY_KEY_ID/SECRET cleared (see setUpModule),
        HybridGateway must still complete the purchase -- via
        FakeRazorpayMCP -- and must say plainly which gateway it used."""
        bid = self.make_single_budget(amount=2000)
        _, proposal = self.call("POST", "/api/propose",
                                 {"budget_id": bid, "category": "kitchen", "attempted": []}, 200)
        act = proposal["action"]
        _, decision = self.call("POST", "/api/decide", {
            "budget_id": bid, "principal_id": "alice", "thought": proposal["thought"],
            "tool_name": act["tool_name"], "args": act["args"], "cost": act["cost"], "votes": {},
        }, 200)
        self.assertTrue(decision["approved"])
        self.assertEqual(decision["gateway_used"], "offline")

    def test_refused_action_reports_no_gateway_used(self):
        """A refusal never reaches the gateway at all (agent.py's Budget
        Guard ordering) -- gateway_used must be null, not "offline", so a
        caller can't mistake "never tried" for "tried and simulated"."""
        bid = self.make_single_budget(amount=100)
        _, proposal = self.call("POST", "/api/propose",
                                 {"budget_id": bid, "force_sku": "KIT-001", "attempted": []}, 200)
        act = proposal["action"]
        _, decision = self.call("POST", "/api/decide", {
            "budget_id": bid, "principal_id": "dave", "thought": proposal["thought"],
            "tool_name": act["tool_name"], "args": act["args"], "cost": act["cost"], "votes": {},
        }, 200)
        self.assertFalse(decision["approved"])
        self.assertIsNone(decision["gateway_used"])


class HumanVoteTests(WebappTestCase):
    """The web layer's actual reason to exist over the plain CLI: a real
    per-delegator vote collected between /api/propose and /api/decide,
    fed into BudgetGuard's vote_callback (guard.py)."""

    def make_pool(self, k=2):
        _, pool = self.call("POST", "/api/budget/pool", {
            "consensus_k": k,
            "delegators": [
                {"name": "bob", "limit": 1500, "vote_policy": "always"},
                {"name": "carol", "limit": 1500, "vote_policy": "prompt"},
            ],
        }, 200)
        return pool

    def test_propose_lists_only_the_prompt_delegator(self):
        pool = self.make_pool()
        _, proposal = self.call("POST", "/api/propose",
                                 {"budget_id": pool["budget_id"], "category": "stationery", "attempted": []}, 200)
        names = [v["name"] for v in proposal["needs_votes"]]
        self.assertEqual(names, ["carol"])  # bob is "always" -- never needs asking

    def test_a_real_refusal_click_blocks_the_purchase(self):
        """The point of the whole feature: even with money available in
        the pool, a human's Refuse click must actually block it."""
        pool = self.make_pool()
        _, proposal = self.call("POST", "/api/propose",
                                 {"budget_id": pool["budget_id"], "category": "stationery", "attempted": []}, 200)
        act = proposal["action"]
        carol_id = proposal["needs_votes"][0]["delegation_id"]
        _, decision = self.call("POST", "/api/decide", {
            "budget_id": pool["budget_id"], "principal_id": "bob", "thought": proposal["thought"],
            "tool_name": act["tool_name"], "args": act["args"], "cost": act["cost"],
            "votes": {carol_id: False},
        }, 200)
        self.assertFalse(decision["approved"])
        self.assertIn("required approvals", decision["reason"])

    def test_a_real_approval_click_lets_it_through(self):
        pool = self.make_pool()
        _, proposal = self.call("POST", "/api/propose",
                                 {"budget_id": pool["budget_id"], "category": "stationery", "attempted": []}, 200)
        act = proposal["action"]
        carol_id = proposal["needs_votes"][0]["delegation_id"]
        _, decision = self.call("POST", "/api/decide", {
            "budget_id": pool["budget_id"], "principal_id": "bob", "thought": proposal["thought"],
            "tool_name": act["tool_name"], "args": act["args"], "cost": act["cost"],
            "votes": {carol_id: True},
        }, 200)
        self.assertTrue(decision["approved"])


class RunEndpointTests(WebappTestCase):
    def test_run_completes_a_full_session_and_reports_a_gateway(self):
        bid = self.make_single_budget(amount=2000)
        _, result = self.call("POST", "/api/run", {"budget_id": bid, "category": "kitchen"}, 200)
        self.assertIn("remaining", result)
        self.assertEqual(result["gateway_used_last"], "offline")
        self.assertGreater(len(result["steps"]), 0)


class AuditTrailTests(WebappTestCase):
    def test_audit_trail_reflects_a_real_decision(self):
        bid = self.make_single_budget(amount=2000)
        _, proposal = self.call("POST", "/api/propose",
                                 {"budget_id": bid, "category": "kitchen", "attempted": []}, 200)
        act = proposal["action"]
        self.call("POST", "/api/decide", {
            "budget_id": bid, "principal_id": "alice", "thought": proposal["thought"],
            "tool_name": act["tool_name"], "args": act["args"], "cost": act["cost"], "votes": {},
        }, 200)
        _, entries = self.call("GET", f"/api/audit/{bid}", expect_status=200)
        self.assertEqual(len(entries), 1)
        self.assertEqual(entries[0]["decision"], "approve")
        self.assertEqual(entries[0]["cost"], act["cost"])

    def test_audit_trail_for_unknown_budget_is_empty_not_an_error(self):
        _, entries = self.call("GET", "/api/audit/nope", expect_status=200)
        self.assertEqual(entries, [])


class StaticFileTests(unittest.TestCase):
    """Isolated from WebappTestCase's shared server: patches WEB_ROOT to
    a throwaway directory so this doesn't depend on -- or care whether
    -- a real front end exists on disk."""

    @classmethod
    def setUpClass(cls):
        cls._tmpdir = tempfile.TemporaryDirectory()
        cls.web_root = Path(cls._tmpdir.name)
        (cls.web_root / "index.html").write_text("<!doctype html><title>t</title>", encoding="utf-8")
        cls._orig_web_root = webapp.WEB_ROOT
        webapp.WEB_ROOT = cls.web_root

        cls._tmpdir2 = tempfile.TemporaryDirectory()
        cls.db_path = str(Path(cls._tmpdir2.name) / "test_web.db")
        webapp._init_db(cls.db_path)
        webapp.Handler.db_path = cls.db_path
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), webapp.Handler)
        cls.base_url = f"http://127.0.0.1:{cls.server.server_address[1]}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)
        webapp.WEB_ROOT = cls._orig_web_root
        cls._tmpdir.cleanup()
        cls._tmpdir2.cleanup()

    def _get(self, path):
        try:
            with urllib.request.urlopen(self.base_url + path, timeout=10) as resp:
                return resp.status
        except urllib.error.HTTPError as exc:
            return exc.code

    def test_root_serves_index_html(self):
        self.assertEqual(self._get("/"), 200)

    def test_missing_file_is_404(self):
        self.assertEqual(self._get("/nope.html"), 404)

    def test_path_traversal_outside_web_root_is_forbidden(self):
        self.assertEqual(self._get("/../../../../etc/passwd"), 403)


if __name__ == "__main__":
    unittest.main()
