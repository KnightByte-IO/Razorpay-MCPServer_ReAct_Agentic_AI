"""Proves the B_t >= 0 invariant holds under real concurrency, not just
in sequential test cases. This is the test that actually justifies the
atomic-UPDATE design in storage.py over a naive read-then-write."""
import os
import tempfile
import threading
import unittest

from boundedbuy.models import Budget, Delegation, VotePolicy, rupees
from boundedbuy.storage import Storage


class AtomicBudgetDecrementTests(unittest.TestCase):
    def setUp(self):
        # A real file (not :memory:) so multiple threads can open their
        # own connections against the same database, the way two
        # concurrent request handlers in a real deployment would.
        fd, self.path = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        os.remove(self.path)
        Storage(self.path).close()  # create schema
        self.budget = Budget.new_single(rupees(1000))
        s = Storage(self.path)
        s.create_budget(self.budget)
        s.close()

    def tearDown(self):
        if os.path.exists(self.path):
            os.remove(self.path)

    def test_concurrent_decrements_never_push_remaining_negative(self):
        n_threads = 20
        cost = rupees(1000) // n_threads  # exactly exhausts the budget if serialized correctly
        results = []
        lock = threading.Lock()

        def worker():
            s = Storage(self.path)
            ok = s.atomic_decrement_budget(self.budget.budget_id, cost)
            with lock:
                results.append(ok)
            s.close()

        threads = [threading.Thread(target=worker) for _ in range(n_threads)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        final = Storage(self.path)
        remaining = final.get_budget(self.budget.budget_id).remaining
        final.close()

        self.assertGreaterEqual(remaining, 0, "budget went negative under concurrency")
        self.assertEqual(sum(results), n_threads)  # all 20 fit exactly, budget hits 0
        self.assertEqual(remaining, 0)

    def test_concurrent_overcommit_is_rejected_not_double_spent(self):
        """40 threads each try to take a chunk that only 10 can actually
        fit -- exactly the scenario a naive read-then-write race would
        get wrong."""
        n_threads = 40
        cost = rupees(1000) // 10  # only 10 of these can be approved
        results = []
        lock = threading.Lock()

        def worker():
            s = Storage(self.path)
            ok = s.atomic_decrement_budget(self.budget.budget_id, cost)
            with lock:
                results.append(ok)
            s.close()

        threads = [threading.Thread(target=worker) for _ in range(n_threads)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        final = Storage(self.path)
        remaining = final.get_budget(self.budget.budget_id).remaining
        final.close()

        self.assertGreaterEqual(remaining, 0)
        self.assertEqual(sum(results), 10, "exactly 10 of 40 concurrent requests should fit")


class PooledAtomicDebitTests(unittest.TestCase):
    def setUp(self):
        fd, self.path = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        os.remove(self.path)
        s = Storage(self.path)
        self.pool = Budget.new_pool(consensus_k=1)
        s.create_budget(self.pool)
        self.deleg = Delegation.new(self.pool.budget_id, "bob", rupees(1000), VotePolicy.ALWAYS)
        s.add_delegation(self.deleg)
        s.close()

    def tearDown(self):
        if os.path.exists(self.path):
            os.remove(self.path)

    def test_pool_and_delegation_move_together_or_not_at_all(self):
        s = Storage(self.path)
        pool_before = s.get_budget(self.pool.budget_id)
        ok = s.try_pooled_debit_safe(self.pool.budget_id, self.deleg.delegation_id, rupees(2000))
        self.assertFalse(ok, "cost exceeds both pool and delegate limit -- must refuse cleanly")
        pool_after = s.get_budget(self.pool.budget_id)
        deleg_after = s.delegations_for_pool(self.pool.budget_id)[0]
        # Neither side moved -- no partial debit left behind by the failed attempt.
        self.assertEqual(pool_after.remaining, pool_before.remaining)
        self.assertEqual(deleg_after.sub_spent, 0)
        s.close()

    def test_concurrent_pooled_debits_respect_delegate_sub_limit(self):
        n_threads = 20
        cost = rupees(1000) // n_threads
        results = []
        lock = threading.Lock()

        def worker():
            s = Storage(self.path)
            ok = s.try_pooled_debit_safe(self.pool.budget_id, self.deleg.delegation_id, cost)
            with lock:
                results.append(ok)
            s.close()

        threads = [threading.Thread(target=worker) for _ in range(n_threads)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        final = Storage(self.path)
        deleg_after = final.delegations_for_pool(self.pool.budget_id)[0]
        final.close()

        self.assertLessEqual(deleg_after.sub_spent, deleg_after.sub_limit)
        self.assertEqual(sum(results), n_threads)
        self.assertEqual(deleg_after.sub_spent, rupees(1000))


if __name__ == "__main__":
    unittest.main()
