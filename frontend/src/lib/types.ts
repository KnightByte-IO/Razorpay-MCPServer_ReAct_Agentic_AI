/**
 * Every shape here is copied 1:1 from what webapp.py's Handler actually
 * serializes (see src/boundedbuy/webapp.py -- _budget_json, do_GET,
 * _create_single/_create_pool, _propose, _decide, _get_audit), not
 * guessed. Money is always integer paise on the wire, same invariant
 * models.py enforces server-side; *_label fields are the pre-formatted
 * "₹1,234.00" strings the server already computed with format_inr, so
 * the frontend never re-implements paise-to-rupee rounding.
 */

export type Paise = number;

export interface CatalogItem {
  sku: string;
  name: string;
  category: string;
  price: Paise;
  price_label: string;
  currency?: string;
  merchant_id?: string;
  merchant_name?: string;
  complements?: string[];
  agent_blurb?: string;
}

export type VotePolicy = "always" | "prompt";

export interface Delegator {
  delegation_id: string;
  name: string;
  sub_limit: Paise;
  sub_spent: Paise;
  headroom: Paise;
  headroom_label: string;
  sub_limit_label: string;
  vote_policy: VotePolicy;
  vote_token?: string;
}

export interface Budget {
  budget_id: string;
  owner_type: "buyer" | "pool";
  total_limit: Paise;
  remaining: Paise;
  total_limit_label: string;
  remaining_label: string;
  consensus_k: number | null;
  principal?: string;
  spend_token?: string;
  delegators?: Delegator[];
}

export interface ProposedActionShape {
  tool_name: string;
  args: { sku?: string; name?: string; [key: string]: unknown };
  cost: Paise;
  cost_label: string;
}

export interface NeedsVote {
  delegation_id: string;
  name: string;
}

export interface ProposeResponse {
  done: boolean;
  message?: string; // present when done === true
  proposal_id?: string;
  thought?: string;
  action?: ProposedActionShape;
  needs_votes?: NeedsVote[];
  policy_used: "scripted" | "gemini" | "scripted_fallback";
  policy_note: string | null;
}

export interface DecideRequest {
  budget_id: string;
  spend_token?: string;
  proposal_id: string;
  principal_id: string;
  votes: Record<string, { approve: boolean; token: string } | boolean>;
}

export interface DecideResponse {
  approved: boolean;
  reason: string;
  gateway_ok: boolean | null;
  gateway_used: "razorpay_live_test" | "razorpay_test" | "offline" | null;
  gateway_note: string | null;
  remaining: Paise;
  remaining_label: string;
  payment_id?: string | null;
  payment_required?: boolean;
  item?: { sku: string; name: string; cost: Paise; cost_label: string };
}

export interface RazorpayCheckoutPayload {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  theme?: { color: string };
  notes?: Record<string, string>;
  prefill?: { name?: string; email?: string; contact?: string };
  method?: Record<string, boolean>;
  config?: Record<string, unknown>;
}

export interface PaymentIntent {
  payment_id: string;
  status: string;
  sku: string;
  name: string;
  cost: Paise;
  cost_label: string;
  budget_id: string;
  razorpay_order_id?: string | null;
  razorpay?: RazorpayCheckoutPayload;
}

export interface PayConfirmResponse {
  payment_id: string;
  ok: boolean;
  status: string;
  detail: string;
  remaining: Paise;
  remaining_label: string;
  platform_ref?: string;
  gateway_used?: "razorpay_test" | "offline";
  checkout?: RazorpayCheckoutPayload;
  checkout_id?: string;
  payment_ids?: string[];
}

export type AuditDecision = "approve" | "refuse";

export interface AuditEntry {
  decision: AuditDecision;
  action?: string;
  actor?: string;
  cost: Paise;
  cost_label: string;
  reason: string;
  timestamp: number; // unix seconds, as storage.py writes it
  remaining_after?: Paise | null;
  remaining_label?: string | null;
}

/** A step the frontend assembles locally from a propose/decide round
 * trip -- not a server type, but shaped to slot straight into the
 * `attempted` array /api/propose reads back on every subsequent call
 * (see webapp.py's _history_from_attempted). */
export interface AttemptedStep {
  sku: string;
  name: string;
  cost: Paise;
  approved: boolean;
  thought?: string;
  reason?: string;
  gateway_ok?: boolean | null;
}
