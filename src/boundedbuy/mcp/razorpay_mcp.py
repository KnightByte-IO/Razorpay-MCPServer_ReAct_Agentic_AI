"""Two real PaymentGateway implementations backed by Razorpay's official
MCP server -- not exercised by the test suite (both need live network
access and real test-mode credentials), but each implements the exact
same interface as FakeRazorpayMCP, so swapping either in is a one-line
change in cli.py / webapp.py -- everything else is unchanged.

Razorpay actually offers two different deployments, over two different
transports, and this file has one class per:

- RazorpayMCPClient       -- the *hosted* server at mcp.razorpay.com,
  over streamable-HTTP. Requires a real OAuth access token (see
  Razorpay's dashboard) -- a base64(key_id:key_secret) pair, despite
  what an earlier version of this file's .env.example suggested, is
  rejected with OAUTH_BAD_TOKEN. Simplest if you already have an OAuth
  token; otherwise use the class below.
- RazorpayDockerMCPClient -- the *local* server (the open-source
  razorpay/mcp Docker image), over stdio -- the only transport it
  speaks. This is the one that actually accepts a plain TEST-MODE
  RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET pair directly, no OAuth
  involved, because it's calling the Razorpay REST API as you rather
  than proxying through Razorpay's own hosted MCP auth layer.

Both use the official `mcp` Python SDK rather than hand-rolled HTTP or
subprocess/JSON-RPC handling, which is what actually lets each stay this
short: connection setup, capability negotiation, and message framing are
the SDK's job, not this file's.

The MCP SDK's client session is async; both classes wrap every call in
`asyncio.run(...)` to present the same synchronous interface as the fake
gateway, since nothing else in this codebase needs to be async and a
short-lived request/response tool call does not benefit from a
long-running event loop. That's a deliberate simplicity-over-throughput
trade-off, noted here rather than left implicit -- RazorpayDockerMCPClient
in particular pays a container-startup cost (roughly 1-2s) on every call
as a result, since each call spawns and tears down its own container.
"""
from __future__ import annotations

import asyncio
import os
from typing import Any, Optional

from ..models import Money
from .base import GatewayResult, PaymentGateway

try:
    from mcp import ClientSession
    # The installed `mcp` SDK (2.0.0 as of this writing) renamed this to
    # streamable_http_client and dropped the `headers=` kwarg in favor of
    # an httpx client you configure yourself -- see _call_tool below.
    from mcp.client.streamable_http import streamable_http_client
    from mcp.client.stdio import StdioServerParameters, stdio_client
    try:
        import httpx
    except ImportError:  # this SDK build vendors it under a different name
        import httpx2 as httpx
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
        async with httpx.AsyncClient(headers=headers, timeout=30) as http_client:
            async with streamable_http_client(self.url, http_client=http_client) as (read, write):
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


class RazorpayDockerMCPClient(PaymentGateway):
    """Self-hosted alternative to RazorpayMCPClient: spawns the official
    `razorpay/mcp` Docker image over stdio for every call instead of
    talking to the hosted mcp.razorpay.com endpoint over HTTP. This is
    the class that actually accepts the RAZORPAY_KEY_ID /
    RAZORPAY_KEY_SECRET test-mode pair this project's .env.example asks
    for -- verified end to end against a real test-mode order (see
    webapp.py's gateway selection for how it's chosen and how a caller
    is told, honestly, whether a given purchase actually reached this
    path or fell back to the offline simulator).
    """

    def __init__(self, key_id: Optional[str] = None, key_secret: Optional[str] = None,
                 image: str = "razorpay/mcp"):
        if not _MCP_AVAILABLE:
            raise RuntimeError(
                "The 'mcp' package is required for RazorpayDockerMCPClient. "
                "Install with: pip install boundedbuy[mcp]"
            )
        self.key_id = key_id or os.environ.get("RAZORPAY_KEY_ID")
        self.key_secret = key_secret or os.environ.get("RAZORPAY_KEY_SECRET")
        if not self.key_id or not self.key_secret:
            raise RuntimeError(
                "RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are not both set. Copy "
                ".env.example to .env and fill in your TEST-MODE key pair (not "
                "RAZORPAY_MCP_TOKEN -- that one is for the hosted-OAuth path)."
            )
        self.image = image

    # -------------------------------------------------------------- core --
    async def _call_tool(self, name: str, arguments: dict) -> Any:
        params = StdioServerParameters(
            command="docker",
            args=["run", "--rm", "-i",
                  "-e", f"RAZORPAY_KEY_ID={self.key_id}",
                  "-e", f"RAZORPAY_KEY_SECRET={self.key_secret}",
                  self.image],
        )
        async with stdio_client(params) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()
                result = await session.call_tool(name, arguments)
                return result

    def _run(self, name: str, arguments: dict) -> Any:
        return asyncio.run(self._call_tool(name, arguments))

    # ------------------------------------------------------- PaymentGateway
    def create_order(self, amount: Money, notes: dict) -> GatewayResult:
        try:
            result = self._run("create_order", {"amount": amount, "currency": "INR", "notes": notes})
            content = _first_text(result)
            order_id = _extract_id(content, prefix="order_")
            return GatewayResult(ok=True, platform_ref=order_id, status="created", detail=content)
        except Exception as exc:  # noqa: BLE001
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
