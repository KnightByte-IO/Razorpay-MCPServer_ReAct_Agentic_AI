from __future__ import annotations

import unittest

from boundedbuy.fill_basket import fill_basket_rules, parse_intent, scripted_shop_turn


class FillBasketTests(unittest.TestCase):
    def test_typo_prodct_still_asks_electronics(self):
        needs = parse_intent("4 product of kitchen, 1 prodct of electronics and 1 stationery")
        cats = {c: n for c, n in needs}
        self.assertEqual(cats.get("kitchen"), 4)
        self.assertEqual(cats.get("electronics"), 1)
        self.assertEqual(cats.get("stationery"), 1)

    def test_counts_are_respected_under_budget(self):
        items = fill_basket_rules(5000_00, "3 kitchen and 2 electronics")
        kitchen = [i for i in items if i.category == "kitchen"]
        electronics = [i for i in items if i.category == "electronics"]
        other = [i for i in items if i.category not in ("kitchen", "electronics")]
        self.assertEqual(len(kitchen), 3)
        self.assertEqual(len(electronics), 2)
        self.assertEqual(other, [])

    def test_scripted_chat_needs_confirm_to_place(self):
        _reply, items, place = scripted_shop_turn("3 kitchen and 1 electronics", 5000_00, [])
        self.assertFalse(place)
        self.assertGreater(len(items), 0)
        skus = [i.sku for i in items]
        _reply2, items2, place2 = scripted_shop_turn("place order", 5000_00, skus)
        self.assertTrue(place2)
        self.assertEqual(len(items2), len(items))

    def test_yes_adds_skus_listed_by_assistant(self):
        msgs = [
            {"role": "user", "text": "i want to purchase kitchen items"},
            {"role": "assistant", "text": "Cooker KIT-001 ₹1,899 or kettle KIT-004 ₹899."},
            {"role": "user", "text": "yes"},
        ]
        reply, items, place = scripted_shop_turn("yes", 5000_00, [], msgs)
        self.assertFalse(place)
        self.assertEqual([i.sku for i in items], ["KIT-001", "KIT-004"])
        self.assertNotIn("How can I help you shop today", reply)

    def test_all_under_budget_uses_kitchen_from_history(self):
        msgs = [
            {"role": "user", "text": "i want to purchase kitchen items"},
            {"role": "assistant", "text": "What would you like to add?"},
            {"role": "user", "text": "all under my budget"},
        ]
        _reply, items, place = scripted_shop_turn("all under my budget", 5000_00, [], msgs)
        self.assertFalse(place)
        self.assertGreater(len(items), 1)
        self.assertTrue(all(i.category == "kitchen" for i in items))
