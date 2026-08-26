"""Coverage for webapp.py -- the one module the rest of the suite never
touched, despite the CLI-equivalent /api/run, the human-vote step API
(/api/propose + /api/decide), and the real-Gemini / real-Razorpay
fallback logic all living there.

Spins up a real ThreadingHTTPServer on a free localhost port (matching
how the module actually runs) and drives it with urllib -- an
integration test, not a mock of the handler. GEMINI_API_KEY,
RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_MCP_TOKEN are forced
unset for the module's lifetime regardless of what a developer's real
.env/shell has set, specifically so these tests stay offline and
deterministic like the rest of the suite -- they prove the *fallback*
behavior (HybridGateway -> offline, GeminiPolicy -> scripted), not the
live integrations, which were verified by hand against real Docker/
Gemini accounts and aren't reproducible in CI.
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

_ENV_KEYS_TO_CLEAR = ("GEMINI_API_KEY", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_MCP_TOKEN")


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
        return budget

    def decide_ok(self, budget, proposal, votes=None, principal="alice", expect_status=200):
        return self.call("POST", "/api/decide", {
            "budget_id": budget["budget_id"],
            "spend_token": budget["spend_token"],
            "proposal_id": proposal["proposal_id"],
            "principal_id": principal,
            "votes": votes or {},
        }, expect_status)

    def propose_ok(self, budget, body=None, expect_status=200):
        payload = {"budget_id": budget["budget_id"], "spend_token": budget["spend_token"], "attempted": []}
        if body:
            payload.update(body)
        return self.call("POST", "/api/propose", payload, expect_status)


class CatalogAndBudgetTests(WebappTestCase):
    def test_catalog_lists_real_items(self):
        status, items = self.call("GET", "/api/catalog", expect_status=200)
        self.assertGreater(len(items), 0)
        self.assertIn("sku", items[0])
        self.assertIn("price_label", items[0])
        self.assertIn("merchant_id", items[0])
        self.assertIn("complements", items[0])
        self.assertEqual(items[0]["currency"], "INR")

    def test_single_budget_round_trips_through_get(self):
        budget = self.make_single_budget(amount=1500, principal="bob")
        _, got = self.call("GET", f"/api/budget/{budget['budget_id']}", expect_status=200)
        self.assertEqual(got["remaining_label"], "₹1,500.00")
        self.assertEqual(got["owner_type"], "buyer")
        self.assertNotIn("spend_token", got)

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
        budget = self.make_single_budget(amount=2000)
        _, proposal = self.propose_ok(budget, {"category": "kitchen"})
        self.assertFalse(proposal["done"])
        self.assertIn("proposal_id", proposal)
        _, decision = self.decide_ok(budget, proposal)
        self.assertTrue(decision["approved"])
        self.assertEqual(decision["reason"], "within limit")
        self.assertTrue(decision["payment_required"])
        _, paid = self.call("POST", "/api/pay/confirm", {
            "payment_id": decision["payment_id"],
            "spend_token": budget["spend_token"],
            "card_number": "4242424242424242",
        }, 200)
        self.assertTrue(paid["ok"])

    def test_forced_over_limit_action_is_refused(self):
        budget = self.make_single_budget(amount=100)
        _, proposal = self.propose_ok(budget, {"force_sku": "KIT-001"})
        act = proposal["action"]
        self.assertEqual(act["args"]["sku"], "KIT-001")
        _, decision = self.decide_ok(budget, proposal, principal="dave")
        self.assertFalse(decision["approved"])
        self.assertIn("exceeds remaining budget", decision["reason"])

    def test_propose_on_unknown_budget_is_404(self):
        self.call("POST", "/api/propose", {"budget_id": "nope", "attempted": []}, expect_status=404)

    def test_decide_on_unknown_budget_is_404(self):
        self.call("POST", "/api/decide", {
            "budget_id": "nope", "proposal_id": "prp_x", "spend_token": "nope",
        }, expect_status=404)

    def test_propose_without_spend_token_is_403(self):
        budget = self.make_single_budget(amount=2000)
        self.call("POST", "/api/propose", {
            "budget_id": budget["budget_id"], "category": "kitchen", "attempted": [],
        }, expect_status=403)

    def test_decide_ignores_client_supplied_cost(self):
        budget = self.make_single_budget(amount=2000)
        _, proposal = self.propose_ok(budget, {"category": "kitchen"})
        catalog_cost = proposal["action"]["cost"]
        _, decision = self.call("POST", "/api/decide", {
            "budget_id": budget["budget_id"],
            "spend_token": budget["spend_token"],
            "proposal_id": proposal["proposal_id"],
            "cost": 1,
            "args": {"sku": proposal["action"]["args"]["sku"]},
            "tool_name": "create_order",
            "votes": {},
        }, 200)
        self.assertTrue(decision["approved"])
        remaining = 2000 * 100 - catalog_cost
        self.assertEqual(decision["remaining"], remaining)
        self.assertTrue(decision.get("payment_required"))

    def test_goal_text_without_api_key_falls_back_to_scripted_honestly(self):
        """With GEMINI_API_KEY cleared (see setUpModule), a free-text
        goal must still work -- via the scripted fallback -- and must
        say plainly that it fell back, not silently pretend to be Gemini."""
        budget = self.make_single_budget(amount=2000)
        _, proposal = self.propose_ok(budget, {"goal_text": "stock a small kitchen"})
        self.assertEqual(proposal["policy_used"], "scripted_fallback")
        self.assertIn("GEMINI_API_KEY", proposal["policy_note"])
        self.assertFalse(proposal["done"])  # the scripted planner still produced a real proposal

    def test_gateway_falls_back_to_offline_without_razorpay_credentials(self):
        """With RAZORPAY_KEY_ID/SECRET cleared (see setUpModule),
        HybridGateway must still complete the purchase -- via
        FakeRazorpayMCP -- and must say plainly which gateway it used."""
        budget = self.make_single_budget(amount=2000)
        _, proposal = self.propose_ok(budget, {"category": "kitchen"})
        _, decision = self.decide_ok(budget, proposal)
        self.assertTrue(decision["approved"])
        self.assertTrue(decision["payment_required"])
        _, paid = self.call("POST", "/api/pay/confirm", {
            "payment_id": decision["payment_id"],
            "spend_token": budget["spend_token"],
            "card_number": "4242424242424242",
        }, 200)
        self.assertTrue(paid["ok"])
        self.assertEqual(paid["status"], "captured")

    def test_razorpay_config_is_offline_without_keys(self):
        _, cfg = self.call("GET", "/api/razorpay/config", expect_status=200)
        self.assertFalse(cfg["configured"])
        self.assertEqual(cfg["mode"], "offline")
        self.assertIsNone(cfg["key_id"])

    def test_basket_endpoint_uses_scripted_fill_without_gemini(self):
        budget = self.make_single_budget(amount=5000)
        _, body = self.call("POST", "/api/basket", {
            "budget_id": budget["budget_id"],
            "spend_token": budget["spend_token"],
            "goal": "3 kitchen and 2 electronics",
        }, 200)
        self.assertEqual(body["planner"], "scripted")
        cats = [i["category"] for i in body["items"]]
        self.assertEqual(cats.count("kitchen"), 3)
        self.assertEqual(cats.count("electronics"), 2)

    def test_basket_pay_captures_all_skus_once(self):
        budget = self.make_single_budget(amount=5000)
        _, paid = self.call("POST", "/api/basket/pay", {
            "budget_id": budget["budget_id"],
            "spend_token": budget["spend_token"],
            "principal_id": "you",
            "skus": ["KIT-001", "KIT-003"],
        }, 200)
        self.assertTrue(paid["ok"])
        self.assertEqual(paid["status"], "captured")
        self.assertEqual(len(paid["payment_ids"]), 2)
        self.assertEqual(paid["remaining"], 5000 * 100 - 1899 * 100 - 499 * 100)

    def test_chat_scripted_does_not_charge_until_confirm(self):
        budget = self.make_single_budget(amount=5000)
        _, first = self.call("POST", "/api/chat", {
            "budget_id": budget["budget_id"],
            "spend_token": budget["spend_token"],
            "messages": [{"role": "user", "text": "3 kitchen items"}],
            "current_skus": [],
        }, 200)
        self.assertFalse(first["place_order"])
        self.assertGreater(len(first["items"]), 0)
        _, second = self.call("POST", "/api/chat", {
            "budget_id": budget["budget_id"],
            "spend_token": budget["spend_token"],
            "messages": [
                {"role": "user", "text": "3 kitchen items"},
                {"role": "assistant", "text": first["reply"]},
                {"role": "user", "text": "place order"},
            ],
            "current_skus": [i["sku"] for i in first["items"]],
        }, 200)
        self.assertTrue(second["place_order"])

    def test_refused_action_reports_no_gateway_used(self):
        """A refusal never reaches the gateway at all (agent.py's Budget
        Guard ordering) -- gateway_used must be null, not "offline", so a
        caller can't mistake "never tried" for "tried and simulated"."""
        budget = self.make_single_budget(amount=100)
        _, proposal = self.propose_ok(budget, {"force_sku": "KIT-001"})
        _, decision = self.decide_ok(budget, proposal, principal="dave")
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

    def carol_vote(self, pool, approve):
        carol = next(d for d in pool["delegators"] if d["name"] == "carol")
        return {carol["delegation_id"]: {"approve": approve, "token": carol["vote_token"]}}

    def test_propose_lists_only_the_prompt_delegator(self):
        pool = self.make_pool()
        _, proposal = self.propose_ok(pool, {"category": "stationery"})
        names = [v["name"] for v in proposal["needs_votes"]]
        self.assertEqual(names, ["carol"])  # bob is "always" -- never needs asking

    def test_a_real_refusal_click_blocks_the_purchase(self):
        """The point of the whole feature: even with money available in
        the pool, a human's Refuse click must actually block it."""
        pool = self.make_pool()
        _, proposal = self.propose_ok(pool, {"category": "stationery"})
        _, decision = self.decide_ok(pool, proposal, votes=self.carol_vote(pool, False), principal="bob")
        self.assertFalse(decision["approved"])
        self.assertIn("required approvals", decision["reason"])

    def test_boolean_vote_without_token_is_ignored(self):
        pool = self.make_pool()
        _, proposal = self.propose_ok(pool, {"category": "stationery"})
        carol_id = proposal["needs_votes"][0]["delegation_id"]
        _, decision = self.decide_ok(pool, proposal, votes={carol_id: True}, principal="bob")
        self.assertFalse(decision["approved"])

    def test_a_real_approval_click_lets_it_through(self):
        pool = self.make_pool()
        _, proposal = self.propose_ok(pool, {"category": "stationery"})
        _, decision = self.decide_ok(pool, proposal, votes=self.carol_vote(pool, True), principal="bob")
        self.assertTrue(decision["approved"])
        self.assertTrue(decision["payment_required"])

    def test_basket_pay_needs_prompt_vote(self):
        pool = self.make_pool()
        sku = "STA-004"
        _, blocked = self.call("POST", "/api/basket/pay", {
            "budget_id": pool["budget_id"],
            "spend_token": pool["spend_token"],
            "principal_id": "bob",
            "skus": [sku],
            "votes": {},
        }, 400)
        self.assertIn("held", blocked["error"].lower())
        _, paid = self.call("POST", "/api/basket/pay", {
            "budget_id": pool["budget_id"],
            "spend_token": pool["spend_token"],
            "principal_id": "bob",
            "skus": [sku],
            "votes": self.carol_vote(pool, True),
        }, 200)
        self.assertTrue(paid["ok"])

    def test_checkout_decline_releases_hold(self):
        _, budget = self.call("POST", "/api/budget/single", {"principal": "alice", "amount": 2000}, 200)
        _, proposal = self.propose_ok(budget, {"category": "kitchen"})
        _, decision = self.decide_ok(budget, proposal)
        held = decision["remaining"]
        _, paid = self.call("POST", "/api/pay/confirm", {
            "payment_id": decision["payment_id"],
            "spend_token": budget["spend_token"],
            "card_number": "4000000000000002",
        }, 200)
        self.assertFalse(paid["ok"])
        self.assertGreater(paid["remaining"], held)


class RunEndpointTests(WebappTestCase):
    def test_run_completes_a_full_session_and_reports_a_gateway(self):
        budget = self.make_single_budget(amount=2000)
        _, result = self.call("POST", "/api/run", {
            "budget_id": budget["budget_id"], "spend_token": budget["spend_token"], "category": "kitchen",
        }, 200)
        self.assertIn("remaining", result)
        self.assertEqual(result["gateway_used_last"], "offline")
        self.assertGreater(len(result["steps"]), 0)


class AuditTrailTests(WebappTestCase):
    def test_audit_trail_reflects_a_real_decision(self):
        budget = self.make_single_budget(amount=2000)
        _, proposal = self.propose_ok(budget, {"category": "kitchen"})
        act = proposal["action"]
        self.decide_ok(budget, proposal)
        _, entries = self.call("GET", f"/api/audit/{budget['budget_id']}", expect_status=200)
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
