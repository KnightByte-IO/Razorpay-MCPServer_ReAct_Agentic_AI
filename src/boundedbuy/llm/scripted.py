"""A deterministic, dependency-free planning policy.

This is not a hard-coded script that replays one fixed sequence of
actions -- it is a real (if simple) greedy planner: it reads the goal
text for a category hint, walks the matching catalog items cheapest-
first, and proposes one `create_order` action per item, skipping any
item that would not fit in the budget that remains *after* accounting
for items already approved earlier in the same session. It stops and
returns a FinalResponse once nothing left in the category fits, or once
it has attempted every matching item.

Two things make this a fair stand-in for a real LLM policy in the demo
and in the test suite:

1. It is genuinely multi-step and state-dependent -- state.remaining and
   state.attempted_skus() change what it proposes next, exactly like a
   real ReAct loop's Thought would.
2. It supports one explicit test hook -- a goal string containing
   `force_sku:<SKU>` proposes exactly that item regardless of fit, which
   is how tests/test_agent_scripted.py exercises the *full* loop's
   refusal path (guard -> refused -> logged -> loop continues) rather
   than only testing the guard in isolation (see tests/test_guard.py).

Swap in llm.gemini_client.GeminiPolicy for a real reasoning policy;
nothing else in agent.py or guard.py needs to change.
"""
from __future__ import annotations

import re

from ..catalog import BY_SKU, CATALOG, find_category
from ..models import format_inr
from .base import Action, AgentState, FinalResponse, Policy, PolicyOutput

_FORCE_RE = re.compile(r"force_sku:(\S+)")


class ScriptedPolicy(Policy):
    def __init__(self, max_items: int = 6):
        self.max_items = max_items

    def decide(self, state: AgentState) -> PolicyOutput:
        forced = _FORCE_RE.search(state.goal)
        attempted = state.attempted_skus()

        if forced and forced.group(1) not in attempted:
            sku = forced.group(1)
            item = next((i for i in CATALOG if i.sku == sku), None)
            if item is not None:
                return Action(
                    tool_name="create_order",
                    args={"sku": item.sku, "name": item.name},
                    cost=item.price,
                    thought=(f"Explicit test directive: attempt {item.name} "
                             f"({format_inr(item.price)}) regardless of remaining budget."),
                )

        if len(attempted) >= self.max_items:
            return FinalResponse(
                thought="Reached the per-session item cap.",
                message=self._summary(state),
            )

        category = find_category(state.goal) or "kitchen"
        candidates = sorted(
            (i for i in CATALOG if i.category == category and i.sku not in attempted),
            key=lambda i: i.price,
        )
        last_ok = None
        for step in reversed(state.history):
            if step.observation and step.observation.approved_by_guard and step.action:
                last_ok = step.action.args.get("sku")
                break
        if last_ok and last_ok in BY_SKU:
            preferred = [sku for sku in BY_SKU[last_ok].complements if sku not in attempted]
            if preferred:
                head = [i for i in candidates if i.sku in preferred]
                tail = [i for i in candidates if i.sku not in preferred]
                candidates = head + tail

        for item in candidates:
            if item.price <= state.remaining:
                upsell = last_ok and item.sku in BY_SKU[last_ok].complements
                return Action(
                    tool_name="create_order",
                    args={"sku": item.sku, "name": item.name},
                    cost=item.price,
                    thought=(
                        f"{format_inr(state.remaining)} remaining; "
                        + (
                            f"upsell {item.name} ({format_inr(item.price)}) after {last_ok} -- propose it."
                            if upsell
                            else f"{item.name} ({format_inr(item.price)}) fits -- propose it."
                        )
                    ),
                )

        return FinalResponse(
            thought="No remaining catalog item in this category fits the remaining budget.",
            message=self._summary(state),
        )

    @staticmethod
    def _summary(state: AgentState) -> str:
        approved = [s for s in state.history if s.observation and s.observation.approved_by_guard]
        refused = [s for s in state.history if s.observation and not s.observation.approved_by_guard]
        names = ", ".join(s.action.args.get("name", "?") for s in approved if s.action)
        parts = [f"Purchased {len(approved)} item(s)"]
        if names:
            parts[-1] += f" ({names})"
        if refused:
            parts.append(f"{len(refused)} action(s) refused by the Budget Guard")
        parts.append(f"{format_inr(state.remaining)} remaining")
        return ". ".join(parts) + "."
