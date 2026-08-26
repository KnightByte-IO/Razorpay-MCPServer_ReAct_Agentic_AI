# BoundedBuy -- Agent Control Deck

A single-page frontend for BoundedBuy: an executive-style dashboard for
watching the agent reason, get intercepted by the Budget Guard, and
settle -- with a real k-of-n consensus flow and an immutable audit
trail, not a static mockup.

## Quickstart

```bash
cd frontend
npm install
npm run dev          # http://localhost:5173 — live `/api` by default (needs `boundedbuy serve`)
```

Runs immediately with **zero backend** -- `src/lib/mockEngine.ts`
reimplements the same rules `guard.py`/`storage.py` enforce server-side
(single-party `cost <= remaining`, pooled k-of-n consensus, per-delegate
headroom selection) so every approval/refusal you see is a real
decision against those rules, just computed in the browser instead of
over HTTP.

## Wiring up the real backend

1. Start the Python backend: `boundedbuy serve` (see the repo root
   README) -- defaults to `http://127.0.0.1:8000`.
2. Run the frontend against it:
   ```bash
   VITE_USE_MOCK=false npm run dev
   ```
   `vite.config.ts` proxies `/api/*` to `127.0.0.1:8000` in dev, so no
   CORS config is needed. Every call in `src/lib/api.ts` is already
   shaped 1:1 against `webapp.py`'s real routes (`/api/catalog`,
   `/api/budget/single`, `/api/budget/pool`, `/api/budget/:id`,
   `/api/propose`, `/api/decide`, `/api/audit/:id`) -- flipping the
   flag is the only change needed.

For a production build served *by* `webapp.py` itself (same-origin, no
proxy needed): `npm run build`, then point `webapp.py`'s static-file
root at `frontend/dist/` (see `StaticFileTests` in
`tests/test_webapp.py` -- it already serves whatever `index.html` sits
in the configured web root).

## Structure

```
src/
  lib/
    types.ts        Every wire shape, copied from what webapp.py actually serializes
    api.ts           Single client: mock engine or real fetch, switched by VITE_USE_MOCK
    mockEngine.ts    Client-side guard.py/storage.py rule simulation
    catalog.ts       Mock catalog (real SKUs/prices observed from a live GET /api/catalog)
  hooks/
    useAgentSession.ts   Orchestrates propose -> (consensus wait) -> decide, phase by phase
  components/
    VaultHeader.tsx      Budget meter, consensus tracker, kill switch
    AgentStream.tsx      ReAct thought/action stream + Budget Guard interception visualizer
    CatalogPanel.tsx     Storefront grid + free-text intent bar
    AuditDrawer.tsx      Slide-out immutable audit timeline
    ui/                  Badge, Button, Card, ProgressRing primitives
```

## Notes

- The "Freeze agent spending" kill switch is **client-side only** -- it
  disables new proposals in this tab, but does not (and architecturally
  should not) replace the server-side Budget Guard, which is the actual
  non-negotiable enforcement point. A real kill switch would need a
  corresponding `boundedbuy` endpoint (e.g. revoking/zeroing the budget
  server-side) -- not built here, flagged rather than faked.
- `policy_used: "gemini"` only appears when a free-text goal is typed
  into the intent bar; category buttons and direct SKU clicks always go
  through the scripted path, matching `webapp.py`'s real `/api/propose`
  behavior (`goal_text` is what reaches `GeminiPolicy`).
