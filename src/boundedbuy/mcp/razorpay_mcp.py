"""A real PaymentGateway backed by Razorpay's official MCP server.

Not exercised by the test suite (it needs live network access and a real
test-mode Razorpay token), but implements the exact same interface as
FakeRazorpayMCP, so swapping it in is a one-line change in cli.py /
agent.py -- construct this instead of FakeRazorpayMCP, everything else
is unchanged.

Uses the official `mcp` Python SDK's streamable-HTTP client rather than
hand-rolled HTTP + JSON-RPC, which is what actually lets this stay this
short: connection setup, capability negotiation, and message framing are
the SDK's job, not this file's.

The MCP SDK's client session is async; this class wraps every call in
`asyncio.run(...)` to present the same synchronous interface as the fake
gateway, since nothing else in this codebase needs to be async and a
short-lived request/response tool call does not benefit from a
long-running event loop. That's a deliberate simplicity-over-throughput
trade-off, noted here rather than left implicit.
"""
from __future__ import annotations

import asyncio
import os
from typing import Any, Optional

from ..models import Money
from .base import GatewayResult, PaymentGateway

try:
    from mcp import ClientSession
    from mcp.client.streamable_http import streamablehttp_client
    _MCP_AVAILABLE = True
except ImportError:  # pragma: no cover -- optional dependency
    _MCP_AVAILABLE = False


class RazorpayMCPClient(PaymentGateway):
    def __init__(self, url: Optional[str] = None, token: Optional[str] = None):
        if not _MCP_AVAILABLE:
            raise RuntimeError(
                "The 'mcp' package is required for RazorpayMCPClient. "
                "Install with: pip install boundedbuy[mcp]"
            )
        self.url = url or os.environ.get("RAZORPAY_MCP_URL", "https://mcp.razorpay.com/mcp")
        self.token = token or os.environ.get("RAZORPAY_MCP_TOKEN")
        if not self.token:
            raise RuntimeError(
                "RAZORPAY_MCP_TOKEN is not set. Copy .env.example to .env and fill in a "
                "TEST-MODE Razorpay token -- see https://github.com/razorpay/razorpay-mcp-server"
            )

    # -------------------------------------------------------------- core --
    async def _call_tool(self, name: str, arguments: dict) -> Any:
        headers = {"Authorization": f"Bearer {self.token}"}
        async with streamablehttp_client(self.url, headers=headers) as (read, write, _):
            async with ClientSession(read, write) as session:
                await session.initialize()
                result = await session.call_tool(name, arguments)
                return result

    def _run(self, name: str, arguments: dict) -> Any:
        return asyncio.run(self._call_tool(name, arguments))

    # ------------------------------------------------------- PaymentGateway
    def create_order(self, amount: Money, notes: dict) -> GatewayResult:
        try:
            result = self._run("create_order", {
                "amount": amount, "currency": "INR", "notes": notes,
            })
            content = _first_text(result)
            order_id = _extract_id(content, prefix="order_")
            return GatewayResult(ok=True, platform_ref=order_id, status="created", detail=content)
        except Exception as exc:  # noqa: BLE001 -- surfaced to the caller as a refusal-adjacent failure
            return GatewayResult(ok=False, platform_ref=None, status="error", detail=str(exc))

    def fetch_order(self, platform_ref: str) -> GatewayResult:
        try:
            result = self._run("fetch_order", {"order_id": platform_ref})
            content = _first_text(result)
            return GatewayResult(ok=True, platform_ref=platform_ref, status="fetched", detail=content)
        except Exception as exc:  # noqa: BLE001
            return GatewayResult(ok=False, platform_ref=platform_ref, status="error", detail=str(exc))

    def create_refund(self, platform_ref: str, amount: Money) -> GatewayResult:
        try:
            result = self._run("create_refund", {"payment_id": platform_ref, "amount": amount})
            content = _first_text(result)
            refund_id = _extract_id(content, prefix="rfnd_")
            return GatewayResult(ok=True, platform_ref=refund_id, status="refunded", detail=content)
        except Exception as exc:  # noqa: BLE001
            return GatewayResult(ok=False, platform_ref=platform_ref, status="error", detail=str(exc))


def _first_text(mcp_result: Any) -> str:
    """MCP tool results carry a `content` list of blocks; extract the
    first text block, which is how the Razorpay MCP server returns its
    JSON payloads."""
    try:
        for block in mcp_result.content:
            if getattr(block, "type", None) == "text":
                return block.text
    except AttributeError:
        pass
    return str(mcp_result)


def _extract_id(text: str, prefix: str) -> Optional[str]:
    import re
    m = re.search(rf'"?id"?\s*[:=]\s*"?({re.escape(prefix)}\w+)"?', text)
    return m.group(1) if m else None
