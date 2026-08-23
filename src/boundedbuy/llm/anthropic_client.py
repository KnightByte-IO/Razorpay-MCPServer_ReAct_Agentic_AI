"""A real, tool-calling LLM policy backed by the Claude Messages API.

Not exercised by the test suite (it needs a real ANTHROPIC_API_KEY and a
network call), but implements the same Policy interface ScriptedPolicy
does, so swapping it in is a one-line change in cli.py.

Deliberately implemented with the standard library's `urllib.request`
rather than the `anthropic` package, so the core of this codebase (every
module except this one and razorpay_mcp.py) has zero third-party
dependencies. If you'd rather use the official SDK, `pip install
anthropic` and swap the `_post` method's body for a client.messages.create
call -- the rest of this class is unaffected either way.

The model reasons over one tool -- `propose_purchase(sku)` -- plus a
`finish(message)` tool it calls when it's done. Every prior step in
state.history is replayed back into the message list on each call, since
this class is intentionally stateless between calls (state.history *is*
the conversation) -- the same statelessness principle MCP itself uses
(Section 2.4 of the design report), applied here to the policy layer too.
"""
from __future__ import annotations

import json
import os
import urllib.request
from typing import Any

from ..catalog import CATALOG, BY_SKU
from ..models import format_inr
from .base import Action, AgentState, FinalResponse, Policy, PolicyOutput

API_URL = "https://api.anthropic.com/v1/messages"
DEFAULT_MODEL = os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-4-5")
ANTHROPIC_VERSION = "2023-06-01"

TOOLS = [
    {
        "name": "propose_purchase",
        "description": "Propose buying one specific catalog item by SKU. "
                        "This does not execute the purchase -- it is checked "
                        "against the remaining budget before anything happens.",
        "input_schema": {
            "type": "object",
            "properties": {"sku": {"type": "string", "description": "Catalog SKU, e.g. KIT-002"}},
            "required": ["sku"],
        },
    },
    {
        "name": "finish",
        "description": "End the session and summarize what was purchased.",
        "input_schema": {
            "type": "object",
            "properties": {"message": {"type": "string"}},
            "required": ["message"],
        },
    },
]


class ClaudePolicy(Policy):
    def __init__(self, api_key: str | None = None, model: str = DEFAULT_MODEL):
        self.api_key = api_key or os.environ.get("ANTHROPIC_API_KEY")
        if not self.api_key:
            raise RuntimeError("ANTHROPIC_API_KEY is not set (see .env.example).")
        self.model = model

    def decide(self, state: AgentState) -> PolicyOutput:
        system = self._system_prompt(state)
        messages = self._replay_history(state)
        response = self._post(system, messages)
        return self._parse_response(response)

    # ------------------------------------------------------------- prompt --
    def _system_prompt(self, state: AgentState) -> str:
        catalog_lines = "\n".join(
            f"  {i.sku}  {i.name}  ({i.category})  {format_inr(i.price)}" for i in CATALOG
        )
        return (
            "You are a bounded-spend purchasing agent. You may only propose "
            "purchases via the propose_purchase tool -- you never execute a "
            "payment yourself, and a Budget Guard outside your control will "
            "approve or refuse every proposal against a budget you cannot see "
            "the internals of, only the running remaining total reported back "
            "to you after each step. If a proposal is refused, do not repeat "
            "it; either try something cheaper or call finish.\n\n"
            f"Goal: {state.goal}\n"
            f"Remaining budget: {format_inr(state.remaining)}\n\n"
            f"Catalog:\n{catalog_lines}"
        )

    def _replay_history(self, state: AgentState) -> list[dict]:
        messages: list[dict] = [{"role": "user", "content": "Begin."}]
        for step in state.history:
            if step.action is None:
                continue
            tool_use_id = f"tu_{id(step)}"
            messages.append({
                "role": "assistant",
                "content": [
                    {"type": "text", "text": step.thought},
                    {"type": "tool_use", "id": tool_use_id, "name": "propose_purchase",
                     "input": {"sku": step.action.args.get("sku")}},
                ],
            })
            obs = step.observation
            result_text = (
                f"guard_approved={obs.approved_by_guard} reason={obs.guard_reason!r} "
                f"gateway_ok={obs.gateway_ok}"
            ) if obs else "no observation"
            messages.append({
                "role": "user",
                "content": [{"type": "tool_result", "tool_use_id": tool_use_id, "content": result_text}],
            })
        return messages

    # --------------------------------------------------------------- http --
    def _post(self, system: str, messages: list[dict]) -> dict[str, Any]:
        payload = {
            "model": self.model,
            "max_tokens": 1024,
            "system": system,
            "messages": messages,
            "tools": TOOLS,
        }
        req = urllib.request.Request(
            API_URL,
            data=json.dumps(payload).encode("utf-8"),
            method="POST",
            headers={
                "content-type": "application/json",
                "x-api-key": self.api_key,
                "anthropic-version": ANTHROPIC_VERSION,
            },
        )
        with urllib.request.urlopen(req, timeout=60) as resp:
            return json.loads(resp.read().decode("utf-8"))

    # ------------------------------------------------------------- parse --
    def _parse_response(self, response: dict[str, Any]) -> PolicyOutput:
        text_parts = []
        for block in response.get("content", []):
            if block.get("type") == "text":
                text_parts.append(block["text"])
            elif block.get("type") == "tool_use" and block.get("name") == "propose_purchase":
                sku = block.get("input", {}).get("sku", "")
                item = BY_SKU.get(sku)
                if item is None:
                    return FinalResponse(
                        thought=" ".join(text_parts) or "Model proposed an unknown SKU.",
                        message=f"Unrecognized SKU '{sku}'; stopping.",
                    )
                return Action(
                    tool_name="create_order",
                    args={"sku": item.sku, "name": item.name},
                    cost=item.price,
                    thought=" ".join(text_parts) or f"Proposing {item.name}.",
                )
            elif block.get("type") == "tool_use" and block.get("name") == "finish":
                return FinalResponse(
                    thought=" ".join(text_parts),
                    message=block.get("input", {}).get("message", "Done."),
                )
        return FinalResponse(thought=" ".join(text_parts), message="Model returned no tool call; stopping.")
