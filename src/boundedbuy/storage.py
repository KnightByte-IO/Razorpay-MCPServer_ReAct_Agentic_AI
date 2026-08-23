"""SQLite-backed persistence, with atomic, race-free budget updates.

This module is the single place the B_t >= 0 invariant from the design
report is actually enforced. It is enforced as a conditional SQL UPDATE
(`UPDATE budgets SET remaining = remaining - ? WHERE remaining >= ?`),
not as a Python-level "read the balance, check it, then write" sequence.
That distinction is the whole point: a read-then-check-then-write in
application code has a race window between two concurrent requests; a
single conditional UPDATE does not; wrap the multi-row version, used for
pooled delegated spend, in an explicit `BEGIN IMMEDIATE` transaction so
SQLite serializes the two writes it needs to happen together, so it does
not either.

This same "atomic conditional decrement" pattern is the correct one
regardless of which database engine ends up backing a production version
of this system -- SQLite here, or an UPDATE ... WHERE guard against
Postgres, or a MongoDB `findOneAndUpdate` with a `{remaining: {$gte:
cost}}` filter. SQLite is used here because the whole system fits in one
file with no server process to run, which matters for a small project;
the invariant-enforcement *pattern* is what actually matters and it
carries over unchanged to any of those alternatives.
"""
from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from typing import Iterator, Optional

from .models import (
    AuditEntry, Budget, Decision, Delegation, Money, OwnerType, Transaction,
    TxnStatus, VotePolicy, now,
)

SCHEMA = """
CREATE TABLE IF NOT EXISTS budgets (
    budget_id      TEXT PRIMARY KEY,
    owner_type     TEXT NOT NULL,
    total_limit    INTEGER NOT NULL,
    remaining      INTEGER NOT NULL,
    risk_threshold REAL NOT NULL DEFAULT 1.0,
    consensus_k    INTEGER,
    created_at     REAL NOT NULL,
    expires_at     REAL,
    CHECK (remaining >= 0)
);

CREATE TABLE IF NOT EXISTS delegations (
    delegation_id  TEXT PRIMARY KEY,
    budget_id      TEXT NOT NULL REFERENCES budgets(budget_id),
    principal_id   TEXT NOT NULL,
    sub_limit      INTEGER NOT NULL,
    sub_spent      INTEGER NOT NULL DEFAULT 0,
    vote_policy    TEXT NOT NULL DEFAULT 'always',
    CHECK (sub_spent >= 0 AND sub_spent <= sub_limit)
);

CREATE TABLE IF NOT EXISTS transactions (
    txn_id         TEXT PRIMARY KEY,
    budget_id      TEXT NOT NULL REFERENCES budgets(budget_id),
    principal_id   TEXT NOT NULL,
    tool_name      TEXT NOT NULL,
    args_json      TEXT NOT NULL,
    proposed_cost  INTEGER NOT NULL,
    platform_ref   TEXT,
    status         TEXT NOT NULL,
    created_at     REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
    entry_id        TEXT PRIMARY KEY,
    txn_id          TEXT,
    actor           TEXT NOT NULL,
    action          TEXT NOT NULL,
    cost            INTEGER NOT NULL,
    remaining_after INTEGER,
    decision        TEXT NOT NULL,
    reason          TEXT NOT NULL,
    timestamp       REAL NOT NULL,
    extra_json      TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_txn ON audit_log(txn_id);
CREATE INDEX IF NOT EXISTS idx_delegations_budget ON delegations(budget_id);
CREATE INDEX IF NOT EXISTS idx_txn_budget ON transactions(budget_id);
"""


class Storage:
    """A thin, explicit wrapper around one SQLite connection.

    Deliberately not an ORM: every query the system needs is short enough
    to read in full at the call site, and the atomicity guarantees this
    module exists to provide are much easier to reason about without a
    layer of query-building abstraction sitting on top of them.
    """

    def __init__(self, path: str = ":memory:"):
        self.conn = sqlite3.connect(path, check_same_thread=False)
        self.conn.execute("PRAGMA journal_mode=WAL;") if path != ":memory:" else None
        self.conn.execute("PRAGMA foreign_keys=ON;")
        self.conn.executescript(SCHEMA)
        self.conn.commit()

    def close(self) -> None:
        self.conn.close()

    @contextmanager
    def _immediate_txn(self) -> Iterator[sqlite3.Connection]:
        """A transaction that takes SQLite's write lock immediately, so
        the pooled-authorization read-check-write sequence in
        guard.authorize_pool cannot interleave with a concurrent one."""
        self.conn.execute("BEGIN IMMEDIATE;")
        try:
            yield self.conn
            self.conn.commit()
        except Exception:
            self.conn.rollback()
            raise

    # ---------------------------------------------------------- budgets --
    def create_budget(self, budget: Budget) -> None:
        self.conn.execute(
            "INSERT INTO budgets (budget_id, owner_type, total_limit, remaining, "
            "risk_threshold, consensus_k, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?)",
            (budget.budget_id, budget.owner_type.value, budget.total_limit,
             budget.remaining, budget.risk_threshold, budget.consensus_k,
             budget.created_at, budget.expires_at),
        )
        self.conn.commit()

    def get_budget(self, budget_id: str) -> Optional[Budget]:
        row = self.conn.execute(
            "SELECT budget_id, owner_type, total_limit, remaining, risk_threshold, "
            "consensus_k, created_at, expires_at FROM budgets WHERE budget_id = ?",
            (budget_id,),
        ).fetchone()
        if row is None:
            return None
        return Budget(
            budget_id=row[0], owner_type=OwnerType(row[1]), total_limit=row[2],
            remaining=row[3], risk_threshold=row[4], consensus_k=row[5],
            created_at=row[6], expires_at=row[7],
        )

    def atomic_decrement_budget(self, budget_id: str, cost: Money) -> bool:
        """The B_t >= 0 invariant, enforced as one conditional UPDATE.
        Returns True iff the decrement happened (cost <= remaining)."""
        cur = self.conn.execute(
            "UPDATE budgets SET remaining = remaining - ? "
            "WHERE budget_id = ? AND remaining >= ?",
            (cost, budget_id, cost),
        )
        self.conn.commit()
        return cur.rowcount == 1

    def credit_pool(self, budget_id: str, amount: Money) -> None:
        """Raise a pool's total/remaining limit -- used when a delegator
        joins a pool and contributes their sub-limit L_i (Section 4.4:
        L = sum_i L_i)."""
        self.conn.execute(
            "UPDATE budgets SET total_limit = total_limit + ?, remaining = remaining + ? "
            "WHERE budget_id = ?",
            (amount, amount, budget_id),
        )
        self.conn.commit()

    # ------------------------------------------------------- delegations --
    def add_delegation(self, delegation: Delegation) -> None:
        self.conn.execute(
            "INSERT INTO delegations (delegation_id, budget_id, principal_id, "
            "sub_limit, sub_spent, vote_policy) VALUES (?,?,?,?,?,?)",
            (delegation.delegation_id, delegation.budget_id, delegation.principal_id,
             delegation.sub_limit, delegation.sub_spent, delegation.vote_policy.value),
        )
        self.conn.commit()
        self.credit_pool(delegation.budget_id, delegation.sub_limit)

    def delegations_for_pool(self, budget_id: str) -> list[Delegation]:
        rows = self.conn.execute(
            "SELECT delegation_id, budget_id, principal_id, sub_limit, sub_spent, "
            "vote_policy FROM delegations WHERE budget_id = ?",
            (budget_id,),
        ).fetchall()
        return [
            Delegation(delegation_id=r[0], budget_id=r[1], principal_id=r[2],
                       sub_limit=r[3], sub_spent=r[4], vote_policy=VotePolicy(r[5]))
            for r in rows
        ]

    def revoke_delegation(self, delegation_id: str) -> None:
        """Human override (design report Section 10.4): a delegator can
        withdraw at any time. Effective on the next proposed action only
        -- transactions already executed are untouched."""
        row = self.conn.execute(
            "SELECT budget_id, sub_limit, sub_spent FROM delegations WHERE delegation_id = ?",
            (delegation_id,),
        ).fetchone()
        if row is None:
            return
        budget_id, sub_limit, sub_spent = row
        remaining_contribution = sub_limit - sub_spent
        self.conn.execute("DELETE FROM delegations WHERE delegation_id = ?", (delegation_id,))
        self.conn.execute(
            "UPDATE budgets SET total_limit = total_limit - ?, remaining = remaining - ? "
            "WHERE budget_id = ?",
            (sub_limit, remaining_contribution, budget_id),
        )
        self.conn.commit()

    # -------------------------------------------------- pooled authorize --
    def try_pooled_debit(self, budget_id: str, delegation_id: str, cost: Money) -> bool:
        """Atomically decrement both the pool's remaining and the paying
        delegation's headroom, or neither. This is what makes Listing 3's
        two invariants (L - sum s_i(t) and s_i(t) <= L_i) hold together
        rather than being two separate, race-able writes."""
        with self._immediate_txn() as conn:
            pool_ok = conn.execute(
                "UPDATE budgets SET remaining = remaining - ? "
                "WHERE budget_id = ? AND remaining >= ?",
                (cost, budget_id, cost),
            ).rowcount == 1
            if not pool_ok:
                raise _Rollback("pool limit exceeded")
            deleg_ok = conn.execute(
                "UPDATE delegations SET sub_spent = sub_spent + ? "
                "WHERE delegation_id = ? AND sub_spent + ? <= sub_limit",
                (cost, delegation_id, cost),
            ).rowcount == 1
            if not deleg_ok:
                raise _Rollback("delegate sub-limit exceeded")
        return True

    def try_pooled_debit_safe(self, budget_id: str, delegation_id: str, cost: Money) -> bool:
        try:
            return self.try_pooled_debit(budget_id, delegation_id, cost)
        except _Rollback:
            return False

    # ------------------------------------------------------ transactions --
    def create_transaction(self, txn: Transaction) -> None:
        import json
        self.conn.execute(
            "INSERT INTO transactions (txn_id, budget_id, principal_id, tool_name, "
            "args_json, proposed_cost, platform_ref, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
            (txn.txn_id, txn.budget_id, txn.principal_id, txn.tool_name,
             json.dumps(txn.args), txn.proposed_cost, txn.platform_ref,
             txn.status.value, txn.created_at),
        )
        self.conn.commit()

    def update_transaction_status(self, txn_id: str, status: TxnStatus,
                                   platform_ref: Optional[str] = None) -> None:
        if platform_ref is not None:
            self.conn.execute(
                "UPDATE transactions SET status = ?, platform_ref = ? WHERE txn_id = ?",
                (status.value, platform_ref, txn_id),
            )
        else:
            self.conn.execute(
                "UPDATE transactions SET status = ? WHERE txn_id = ?",
                (status.value, txn_id),
            )
        self.conn.commit()

    # -------------------------------------------------------- audit log --
    def append_audit(self, entry: AuditEntry) -> None:
        import json
        self.conn.execute(
            "INSERT INTO audit_log (entry_id, txn_id, actor, action, cost, "
            "remaining_after, decision, reason, timestamp, extra_json) VALUES (?,?,?,?,?,?,?,?,?,?)",
            (entry.entry_id, entry.txn_id, entry.actor, entry.action, entry.cost,
             entry.remaining_after, entry.decision.value, entry.reason,
             entry.timestamp, json.dumps(entry.extra) if entry.extra else None),
        )
        self.conn.commit()

    def audit_trail(self, budget_id: str) -> list[AuditEntry]:
        """Reconstruct the full decision history for a budget, in order,
        from the audit log alone -- the concrete check for design goal G3
        ('sufficient to answer why, without re-running the agent')."""
        rows = self.conn.execute(
            "SELECT a.entry_id, a.txn_id, a.actor, a.action, a.cost, a.remaining_after, "
            "a.decision, a.reason, a.timestamp, a.extra_json "
            "FROM audit_log a "
            "LEFT JOIN transactions t ON a.txn_id = t.txn_id "
            "WHERE t.budget_id = ? OR a.extra_json LIKE ? "
            "ORDER BY a.timestamp ASC",
            (budget_id, f'%"budget_id": "{budget_id}"%'),
        ).fetchall()
        import json
        return [
            AuditEntry(
                entry_id=r[0], txn_id=r[1], actor=r[2], action=r[3], cost=r[4],
                remaining_after=r[5], decision=Decision(r[6]), reason=r[7],
                timestamp=r[8], extra=json.loads(r[9]) if r[9] else None,
            )
            for r in rows
        ]


class _Rollback(Exception):
    """Internal control-flow signal for try_pooled_debit; never escapes
    Storage's public methods."""
