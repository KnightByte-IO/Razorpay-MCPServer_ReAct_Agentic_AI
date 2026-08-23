"""Payment-gateway abstraction.

`base.PaymentGateway` is the interface the agent loop (agent.py) actually
depends on. Two implementations exist:

- `fake.FakeRazorpayMCP`   -- deterministic, in-process, zero external
                              dependencies. This is what `demo` and
                              `evaluate` use by default, and the only
                              gateway the test suite touches.
- `razorpay_mcp.RazorpayMCPClient` -- a real client against Razorpay's
                              hosted MCP server, using the official `mcp`
                              SDK. Requires RAZORPAY_MCP_URL and
                              RAZORPAY_MCP_TOKEN (see .env.example).

Both implement the same three methods, so agent.py never needs to know
which one it's holding.
"""
from .base import PaymentGateway, GatewayResult
from .fake import FakeRazorpayMCP

__all__ = ["PaymentGateway", "GatewayResult", "FakeRazorpayMCP"]
