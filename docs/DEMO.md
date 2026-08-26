# 2-minute live demo (Track 01)

Have both servers running: `boundedbuy serve` on **:8000** and `npm run dev` in `frontend/` on **:5173**. `.env` needs `rzp_test_` keys (and Gemini if you want the chat model, not the scripted fallback).

**Test card (this Razorpay account):** Mastercard `5267 3181 8797 5449`, any future expiry, any CVV, OTP any 4+ digits. Visa `4111…` is often declined here.

---

### 0:00 — One sentence

> BoundedBuy is a merchant an AI buyer can pay on Razorpay **test mode**, with a purse the model cannot overspend. The LLM suggests; a Budget Guard and SQLite hold the money.

Open [http://localhost:5173/app](http://localhost:5173/app) (Personal).

### 0:20 — Purse you can edit

Point at **Purse limit**. Change it (e.g. 5000) → **Save wallet**.

> Limits are not fake labels. Saving starts a fresh purse.

### 0:35 — Conversational basket

In **Talk. I’ll fetch.** type: `I want kitchen items` → send. Then `all under my budget` or `yes`.

Ticket on the right fills with several SKUs. Say **this is one cart**, not one product.

Optional: tap a shelf item or minus on the ticket.

### 1:05 — One Razorpay payment for the whole cart

**Review and pay** → **Approve and pay**.

Checkout **Price Summary must match the ticket total**, not the first SKU.

Pay with the Mastercard above. After success: remaining drops; toast confirms **one payment for N items**.

### 1:35 — Proof, not a prompt

**History**: holds, capture, remaining. Say the invariant: remaining never goes negative; a failed checkout **releases every hold**.

If time: dismiss Checkout once — remaining should return.

### 1:50 — Shared wallet (if time)

Switch **Shared**. Show Alice / Bob / Charlie limits and **k of n**. Save. Same chat → pay.

> Household purse: k approvals, each person has their own sub-limit.

---

**Do not linger on:** Pause (only locks chat + shelf), How to use, Wallet charts.

**If Gemini greets instead of filling:** still type `yes` / `all under my budget` — the server fills from context. Or use a starter chip.
