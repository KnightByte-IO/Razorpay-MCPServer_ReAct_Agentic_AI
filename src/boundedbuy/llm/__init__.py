"""Agent policy abstraction.

`base.Policy` is the interface agent.py depends on: given the current
AgentState, decide either a final response or the next tool Action.

- `scripted.ScriptedPolicy`  -- a deterministic, dependency-free planner.
                                 Used by `demo` by default and by the
                                 whole test suite. It is a real multi-step
                                 planner (greedy knapsack over the
                                 catalog under a budget), not a canned
                                 script -- see the module docstring for
                                 why that distinction matters here.
- `gemini_client.GeminiPolicy`   -- a real Gemini tool-calling policy
                                 over the generateContent REST API.
                                 Requires GEMINI_API_KEY.
"""
from .base import Action, AgentState, FinalResponse, Policy
from .scripted import ScriptedPolicy

__all__ = ["Action", "AgentState", "FinalResponse", "Policy", "ScriptedPolicy"]
