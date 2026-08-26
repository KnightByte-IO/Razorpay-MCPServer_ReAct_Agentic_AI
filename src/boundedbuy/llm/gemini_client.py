"""A real, tool-calling LLM policy backed by the Gemini API -- the same
Policy interface ScriptedPolicy implements, so swapping it in is a
one-line change in cli.py / webapp.py.

Why Gemini: Flash-tier models have a genuinely free tier (no billing
setup, just an API key from https://aistudio.google.com/apikey) --
this project's earlier attempt at a Claude-backed policy hit a $0
credit balance wall that a code fix can't get around, so this is the
one real-LLM backend actually verified end to end against a live
account.

Deliberately implemented with the standard library's `urllib.request`
against the plain REST `generateContent` endpoint, not the
`google-genai` SDK, so every module in llm/ and mcp/razorpay_mcp.py
stays a network call away from zero third-party dependencies, no SDK
pinning required. Google's docs (as of this writing) point new code at
a newer "Interactions" API instead of this one, but label this REST
shape "Legacy" rather than removed -- it's the simpler, more stable
surface for a single-tool decision loop like this one, and matches the
request/response shape this class was actually verified against.

The model reasons over two tools -- `propose_purchase(sku)` and
`finish(message)` -- declared via Gemini's `functionDeclarations`
schema (a JSON Schema object, same shape `input_schema` takes in
Anthropic's Messages API, just a different field name, for anyone
comparing this against a Claude-backed policy). Every prior step in
state.history is replayed back on each call for the same reason: this
class is stateless between calls, and state.history *is* the
conversation.
"""
from __future__ import annotations

import json
import os
import urllib.request
from typing import Any

from ..catalog import CATALOG, BY_SKU
from ..models import format_inr
from .base import Action, AgentState, FinalResponse, Policy, PolicyOutput

API_URL = "https://generativelanguage.googleapis.com/v1beta/models"
DEFAULT_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.6-flash")

TOOLS = [{
    "functionDeclarations": [
        {
            "name": "propose_purchase",
            "description": "Propose buying one specific catalog item by SKU. "
                            "This does not execute the purchase -- it is checked "
                            "against the remaining budget before anything happens.",
            "parameters": {
                "type": "object",
                "properties": {"sku": {"type": "string", "description": "Catalog SKU, e.g. KIT-002"}},
                "required": ["sku"],
            },
        },
        {
            "name": "finish",
            "description": "End the session and summarize what was purchased.",
            "parameters": {
                "type": "object",
                "properties": {"message": {"type": "string"}},
                "required": ["message"],
            },
        },
    ],
}]


class GeminiPolicy(Policy):
    def __init__(self, api_key: str | None = None, model: str = DEFAULT_MODEL):
        self.api_key = api_key or os.environ.get("GEMINI_API_KEY")
        if not self.api_key:
            raise RuntimeError("GEMINI_API_KEY is not set (see .env.example).")
        self.model = model

    def decide(self, state: AgentState) -> PolicyOutput:
        system = self._system_prompt(state)
        contents = self._replay_history(state)
        response = self._post(system, contents)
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
        # Gemini's roles are "user"/"model", and a tool call/result pair
        # is a functionCall/functionResponse part matched by name (no
        # id-keyed pairing needed).
        contents: list[dict] = [{"role": "user", "parts": [{"text": "Begin."}]}]
        for step in state.history:
            if step.action is None:
                continue
            sku = step.action.args.get("sku")
            contents.append({
                "role": "model",
                "parts": [
                    {"text": step.thought},
                    {"functionCall": {"name": "propose_purchase", "args": {"sku": sku}}},
                ],
            })
            obs = step.observation
            result = (
                {"approved_by_guard": obs.approved_by_guard, "reason": obs.guard_reason,
                 "gateway_ok": obs.gateway_ok}
                if obs else {"error": "no observation"}
            )
            contents.append({
                "role": "user",
                "parts": [{"functionResponse": {"name": "propose_purchase", "response": result}}],
            })
        return contents

    # --------------------------------------------------------------- http --
    def _post(self, system: str, contents: list[dict]) -> dict[str, Any]:
        payload = {
            "contents": contents,
            "tools": TOOLS,
            "systemInstruction": {"parts": [{"text": system}]},
            "generationConfig": {"maxOutputTokens": 1024},
        }
        req = urllib.request.Request(
            f"{API_URL}/{self.model}:generateContent",
            data=json.dumps(payload).encode("utf-8"),
            method="POST",
            headers={"content-type": "application/json", "x-goog-api-key": self.api_key},
        )
        with urllib.request.urlopen(req, timeout=60) as resp:
            return json.loads(resp.read().decode("utf-8"))

    # ------------------------------------------------------------- parse --
    def _parse_response(self, response: dict[str, Any]) -> PolicyOutput:
        candidates = response.get("candidates") or []
        if not candidates:
            # A fully blocked prompt (safety filters, etc.) carries no
            # candidates at all -- promptFeedback.blockReason says why.
            reason = (response.get("promptFeedback") or {}).get("blockReason", "no candidates returned")
            return FinalResponse(thought="", message=f"Gemini returned no response ({reason}); stopping.")

        text_parts = []
        for part in candidates[0].get("content", {}).get("parts", []):
            if "text" in part:
                text_parts.append(part["text"])
            elif "functionCall" in part:
                call = part["functionCall"]
                if call.get("name") == "propose_purchase":
                    sku = call.get("args", {}).get("sku", "")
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
                elif call.get("name") == "finish":
                    return FinalResponse(
                        thought=" ".join(text_parts),
                        message=call.get("args", {}).get("message", "Done."),
                    )
        return FinalResponse(thought=" ".join(text_parts), message="Model returned no tool call; stopping.")

    def plan_basket(self, goal: str, remaining: int, seed_sku: str | None = None) -> tuple[list[str], str]:
        """Ask the model for a list of catalog SKUs that match the buyer's words."""
        catalog_lines = "\n".join(
            f"  {i.sku}  {i.name}  ({i.category})  {format_inr(i.price)}" for i in CATALOG
        )
        seed = f" Include {seed_sku} first if it exists." if seed_sku else ""
        system = (
            "You fill a shopping basket for a home-goods store. "
            "Read the buyer's request carefully: counts, categories, and named products. "
            "Pick only SKUs from the catalog. Do not spend more than the remaining budget. "
            "Do not add extra categories they did not ask for. "
            "Prefer cheaper items if the full request would overspend. "
            "Reply with JSON only: {\"skus\": [\"KIT-007\"], \"thought\": \"one short sentence\"}."
        )
        user = (
            f"Request: {goal}\nRemaining: {format_inr(remaining)}\n"
            f"Catalog:\n{catalog_lines}\n{seed}"
        )
        payload = {
            "contents": [{"role": "user", "parts": [{"text": user}]}],
            "systemInstruction": {"parts": [{"text": system}]},
            "generationConfig": {
                "maxOutputTokens": 1024,
                "temperature": 0.2,
                "responseMimeType": "application/json",
            },
        }
        req = urllib.request.Request(
            f"{API_URL}/{self.model}:generateContent",
            data=json.dumps(payload).encode("utf-8"),
            method="POST",
            headers={"content-type": "application/json", "x-goog-api-key": self.api_key},
        )
        with urllib.request.urlopen(req, timeout=45) as resp:
            response = json.loads(resp.read().decode("utf-8"))
        text = ""
        for cand in response.get("candidates") or []:
            for part in cand.get("content", {}).get("parts", []):
                if "text" in part:
                    text += part["text"]
        data = _extract_json(text)
        skus = [str(s) for s in (data.get("skus") or []) if str(s) in BY_SKU]
        thought = str(data.get("thought") or "Basket filled from your request.")
        return skus, thought

    def shop_chat(
        self,
        messages: list[dict[str, str]],
        remaining: int,
        current_skus: list[str],
    ) -> dict[str, Any]:
        """Conversational shop helper. Never charges; may only propose SKUs."""
        catalog_lines = "\n".join(
            f"  {i.sku}  {i.name}  ({i.category})  {format_inr(i.price)}" for i in CATALOG
        )
        held = ", ".join(current_skus) if current_skus else "(empty)"
        system = (
            "You are a shop helper for Northwind Home. Short, simple sentences. "
            "Never claim money was charged. Payment is only after Approve. "
            "Use only catalog SKUs. Stay under remaining budget. "
            "When the buyer wants kitchen/stationery/electronics, or says yes / all / under budget / those, "
            "put the matching SKUs in `skus` immediately. Do not ask which ones if they already said all or yes "
            "after you listed products — fill the basket with those SKUs (as many as fit). "
            "Keep prior basket SKUs unless they ask to remove or replace. "
            "place_order true ONLY for place/pay/confirm/approve — not for a bare yes that means add items. "
            "Never reply with a generic greeting if they already stated a category. "
            "JSON: {\"reply\": \"...\", \"skus\": [\"KIT-007\"], \"place_order\": false}."
        )
        contents = []
        for msg in messages[-12:]:
            role = "user" if msg.get("role") == "user" else "model"
            contents.append({"role": role, "parts": [{"text": str(msg.get("text") or "")[:2000]}]})
        contents.append({
            "role": "user",
            "parts": [{"text": (
                f"(system note) Remaining: {format_inr(remaining)}. "
                f"Current basket SKUs: {held}. Catalog:\n{catalog_lines}"
            )}],
        })
        payload = {
            "contents": contents,
            "systemInstruction": {"parts": [{"text": system}]},
            "generationConfig": {
                "maxOutputTokens": 1024,
                    "temperature": 0.2,
                "responseMimeType": "application/json",
            },
        }
        req = urllib.request.Request(
            f"{API_URL}/{self.model}:generateContent",
            data=json.dumps(payload).encode("utf-8"),
            method="POST",
            headers={"content-type": "application/json", "x-goog-api-key": self.api_key},
        )
        with urllib.request.urlopen(req, timeout=45) as resp:
            response = json.loads(resp.read().decode("utf-8"))
        text = ""
        for cand in response.get("candidates") or []:
            for part in cand.get("content", {}).get("parts", []):
                if "text" in part:
                    text += part["text"]
        data = _extract_json(text)
        skus = [str(s) for s in (data.get("skus") or current_skus) if str(s) in BY_SKU]
        return {
            "reply": str(data.get("reply") or ""),
            "skus": skus,
            "place_order": bool(data.get("place_order")),
        }


def _extract_json(text: str) -> dict[str, Any]:
    text = (text or "").strip()
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        start, end = text.find("{"), text.rfind("}")
        if start >= 0 and end > start:
            try:
                parsed = json.loads(text[start : end + 1])
                return parsed if isinstance(parsed, dict) else {}
            except json.JSONDecodeError:
                return {}
        return {}

