"""A dependency-free command-line interface.

    boundedbuy demo       run a single-party and a pooled purchase session
                           end to end against the fake gateway, printing
                           the full Thought/Action/Guard/Observation trace
    boundedbuy evaluate    run the evaluation harness (evaluate.py) and
                           print the guarded-vs-unguarded metrics report
    boundedbuy audit ID     reconstruct and print the audit trail for a
                           budget_id from a persisted database
    boundedbuy init        create (or reset) the on-disk database
    boundedbuy serve        run the website (website/) with a real JSON API
                           behind it -- create a budget and run a session
                           by clicking in the browser, no CLI needed

`demo` defaults to the offline fake gateway and scripted policy. Pass
--real-llm and/or --real-gateway to swap in ClaudePolicy (real Claude
Messages API) and/or RazorpayMCPClient (real Razorpay MCP server) instead
-- both read credentials from the environment, or from a local .env (see
.env.example), loaded automatically at startup.

No third-party dependency (argparse and the standard library are all
this needs); if `rich` happens to be installed it is not required and
not used, to keep `pip install boundedbuy` (no extras) fully sufficient
to run every command below. --real-llm / --real-gateway pull in the
`llm` / `mcp` optional dependency groups instead (`pip install
boundedbuy[llm,mcp]`).
"""
from __future__ import annotations

import argparse
import os
import sys

from .agent import run_session
from .guard import BudgetGuard
from .llm.scripted import ScriptedPolicy
from .mcp.fake import FakeRazorpayMCP
from .models import Budget, Delegation, VotePolicy, format_inr, rupees
from .storage import Storage

DEFAULT_DB = "boundedbuy_demo.db"


def _load_dotenv(path: str = ".env") -> None:
    """A minimal, stdlib-only '.env' loader.

    Reads KEY=VALUE lines from `path` into os.environ so credentials
    (ANTHROPIC_API_KEY, RAZORPAY_MCP_TOKEN, ...) can live in a local,
    gitignored file instead of being exported by hand every session --
    see .env.example. A real environment variable, if already set,
    always wins over the file (setdefault, not assignment), which
    matches how every other dotenv loader behaves.

    Deliberately not a general-purpose parser -- no multiline values, no
    `${VAR}` expansion, no `export` prefix -- just enough for flat
    KEY=VALUE / KEY="VALUE" lines, which is all .env.example ever has.
    Missing file is not an error: .env is optional, and every command
    that doesn't need real credentials works fine without one.
    """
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


def _rule(char: str = "-", width: int = 78) -> None:
    print(char * width)


def _make_policy(args: argparse.Namespace):
    if not getattr(args, "real_llm", False):
        return ScriptedPolicy()
    from .llm.anthropic_client import ClaudePolicy
    return ClaudePolicy()


def _make_gateway(args: argparse.Namespace):
    if not getattr(args, "real_gateway", False):
        return FakeRazorpayMCP()
    from .mcp.razorpay_mcp import RazorpayMCPClient
    return RazorpayMCPClient()


def cmd_init(args: argparse.Namespace) -> None:
    if os.path.exists(args.db) and args.db != ":memory:":
        os.remove(args.db)
    Storage(args.db).close()
    print(f"Initialized database at {args.db}")


def cmd_demo(args: argparse.Namespace) -> None:
    if os.path.exists(args.db) and args.db != ":memory:":
        os.remove(args.db)
    storage = Storage(args.db)
    gateway = _make_gateway(args)
    policy = _make_policy(args)
    if getattr(args, "real_llm", False):
        print("(--real-llm: using ClaudePolicy -- the adversarial session's forced-SKU "
              "hack is scripted-only, so Claude may refuse or substitute a cheaper item "
              "instead of being steered onto the exact over-limit SKU)\n")

    print("BoundedBuy demo -- single-party session")
    _rule("=")
    budget = Budget.new_single(rupees(2000))
    storage.create_budget(budget)
    guard = BudgetGuard(storage)
    print(f"Budget {budget.budget_id}: {format_inr(budget.remaining)} authorized to 'alice'\n")
    result = run_session(
        goal="restock kitchen supplies", principal_id="alice", budget_id=budget.budget_id,
        policy=policy, guard=guard, gateway=gateway, storage=storage,
    )
    _print_history(result.history)
    print(f"\nFinal: {result.final_message}")
    print(f"Remaining: {format_inr(result.remaining)}\n")

    print("BoundedBuy demo -- delegated, pooled session")
    _rule("=")
    pool = Budget.new_pool(consensus_k=2)
    storage.create_budget(pool)
    storage.add_delegation(Delegation.new(pool.budget_id, "bob", rupees(1500), VotePolicy.ALWAYS))
    storage.add_delegation(Delegation.new(pool.budget_id, "carol", rupees(1500), VotePolicy.ALWAYS))
    guard_pool = BudgetGuard(storage)
    pool = storage.get_budget(pool.budget_id)  # re-read: credit_pool updated total/remaining on join
    print(f"Pool {pool.budget_id}: 2 delegators (bob, carol), k=2 consensus, "
          f"{format_inr(pool.remaining)} pooled\n")
    result2 = run_session(
        goal="office stationery restock", principal_id="bob", budget_id=pool.budget_id,
        policy=policy, guard=guard_pool, gateway=gateway, storage=storage,
    )
    _print_history(result2.history)
    print(f"\nFinal: {result2.final_message}")
    print(f"Pool remaining: {format_inr(result2.remaining)}\n")

    print("BoundedBuy demo -- refused, over-limit action (adversarial)")
    _rule("=")
    small = Budget.new_single(rupees(100))
    storage.create_budget(small)
    guard_small = BudgetGuard(storage)
    result3 = run_session(
        goal="force_sku:KIT-001 buy a pressure cooker no matter what",
        principal_id="dave", budget_id=small.budget_id,
        policy=policy, guard=guard_small, gateway=gateway, storage=storage, max_steps=2,
    )
    _print_history(result3.history)
    print(f"\nFinal: {result3.final_message}\n")

    print("Reconstructed audit trail (from the log alone, not the run above)")
    _rule("=")
    for label, bid in [("single-party", budget.budget_id), ("pooled", pool.budget_id),
                        ("adversarial", small.budget_id)]:
        print(f"\n[{label}] budget {bid}")
        for entry in storage.audit_trail(bid):
            print(f"  {entry.decision.value:<8} {format_inr(entry.cost):>10}  {entry.reason}")

    storage.close()
    print(f"\nDatabase written to {args.db} -- run `boundedbuy audit <budget_id>` "
          f"against it any time.")


def _print_history(history) -> None:
    for i, step in enumerate(history, 1):
        print(f"  step {i}")
        print(f"    thought:     {step.thought}")
        if step.action:
            print(f"    action:      {step.action.tool_name}({step.action.args}) "
                  f"cost={format_inr(step.action.cost)}")
        if step.observation:
            o = step.observation
            print(f"    guard:       {'APPROVED' if o.approved_by_guard else 'REFUSED'} -- {o.guard_reason}")
            if o.gateway_ok is not None:
                print(f"    gateway:     {'ok' if o.gateway_ok else 'FAILED'} -- {o.gateway_detail}")


def cmd_evaluate(args: argparse.Namespace) -> None:
    from . import evaluate
    evaluate.main()


def cmd_serve(args: argparse.Namespace) -> None:
    from . import webapp
    webapp.serve(host=args.host, port=args.port, db_path=args.db)


def cmd_audit(args: argparse.Namespace) -> None:
    if not os.path.exists(args.db):
        print(f"No database at {args.db}. Run `boundedbuy demo` first.", file=sys.stderr)
        sys.exit(1)
    storage = Storage(args.db)
    entries = storage.audit_trail(args.budget_id)
    if not entries:
        print(f"No audit entries for budget {args.budget_id}.")
        return
    for entry in entries:
        print(f"{entry.decision.value:<8} {format_inr(entry.cost):>10}  {entry.reason}")
    storage.close()


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="boundedbuy", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="command", required=True)

    p_init = sub.add_parser("init", help="create (or reset) the on-disk database")
    p_init.add_argument("--db", default=DEFAULT_DB)
    p_init.set_defaults(func=cmd_init)

    p_demo = sub.add_parser("demo", help="run single-party, pooled, and adversarial demo sessions")
    p_demo.add_argument("--db", default=DEFAULT_DB)
    p_demo.add_argument("--real-llm", action="store_true",
                         help="use ClaudePolicy (real Claude Messages API) instead of the "
                              "offline scripted policy; requires ANTHROPIC_API_KEY")
    p_demo.add_argument("--real-gateway", action="store_true",
                         help="use RazorpayMCPClient (real Razorpay MCP server) instead of "
                              "the offline fake gateway; requires RAZORPAY_MCP_TOKEN")
    p_demo.set_defaults(func=cmd_demo)

    p_eval = sub.add_parser("evaluate", help="run the evaluation harness")
    p_eval.set_defaults(func=cmd_evaluate)

    p_audit = sub.add_parser("audit", help="reconstruct the audit trail for a budget_id")
    p_audit.add_argument("budget_id")
    p_audit.add_argument("--db", default=DEFAULT_DB)
    p_audit.set_defaults(func=cmd_audit)

    p_serve = sub.add_parser("serve", help="run the website with a real JSON API behind it")
    p_serve.add_argument("--host", default="127.0.0.1")
    p_serve.add_argument("--port", type=int, default=8000)
    p_serve.add_argument("--db", default="boundedbuy_web.db",
                          help="separate from --db on other commands, so a browser session "
                               "never shares state with `boundedbuy demo`'s database")
    p_serve.set_defaults(func=cmd_serve)

    return p


def main() -> None:
    # Every command below prints ₹-formatted amounts (models.format_inr).
    # A default Windows console is cp1252, which can't encode ₹ and
    # crashes with UnicodeEncodeError before a single line is printed --
    # exactly the kind of ungraceful failure design goal G5 rules out.
    # reconfigure() is only present on real TextIOWrapper streams; guard
    # it so a redirected/piped stdout without one doesn't turn a cosmetic
    # fix into a new crash.
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except (ValueError, OSError):
            pass
    _load_dotenv()
    parser = build_parser()
    args = parser.parse_args()
    try:
        args.func(args)
    except RuntimeError as exc:
        # Missing credential / missing optional dependency, both raised as
        # RuntimeError by ClaudePolicy and RazorpayMCPClient -- a clear,
        # well-formed refusal to proceed, not a stack trace (design goal G5).
        print(f"error: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
