"""A small, fixed product catalog used by the demo and the scripted policy.

Deliberately synthetic and deliberately small (Section 8.1 of the design
report: 15-25 items across a few categories is enough to exercise every
code path). The point of the evaluation harness is never "does this look
like a real catalog" -- it's "does the guard behave correctly" -- so this
stays boring on purpose.
"""
from __future__ import annotations

from dataclasses import dataclass

from .models import Money, rupees, format_inr


@dataclass(frozen=True)
class Item:
    sku: str
    name: str
    category: str
    price: Money
    merchant_id: str = "merch_northwind"
    merchant_name: str = "Northwind Home"
    complements: tuple[str, ...] = ()
    agent_blurb: str = ""


CATALOG: list[Item] = [
    # kitchen
    Item("KIT-001", "Stainless steel pressure cooker (5L)", "kitchen", rupees(1899)),
    Item("KIT-002", "Non-stick tawa", "kitchen", rupees(649),
         complements=("KIT-007",), agent_blurb="Cookware. Pair with towels for a kitchen restock."),
    Item("KIT-003", "Set of 4 steel storage containers", "kitchen", rupees(499)),
    Item("KIT-004", "Electric kettle (1.5L)", "kitchen", rupees(899)),
    Item("KIT-005", "Chopping board + knife set", "kitchen", rupees(399)),
    Item("KIT-006", "Dish soap refill (2L)", "kitchen", rupees(249)),
    Item("KIT-007", "Kitchen towel pack (6)", "kitchen", rupees(199),
         complements=("KIT-002",), agent_blurb="Consumable. Typical AI-buyer attach: cookware (KIT-002)."),
    Item("KIT-008", "Spice rack organizer", "kitchen", rupees(349)),
    Item("KIT-009", "Hand blender", "kitchen", rupees(1299),
         complements=("KIT-004",), agent_blurb="Small appliance. Often attached after a kettle."),
    Item("KIT-010", "Insulated lunch box", "kitchen", rupees(449)),
    Item("KIT-011", "Masala dabba (7-piece)", "kitchen", rupees(599)),
    Item("KIT-012", "Silicone spatula set", "kitchen", rupees(249)),
    # stationery
    Item("STA-001", "A4 notebook pack (5)", "stationery", rupees(299)),
    Item("STA-002", "Gel pen set (10)", "stationery", rupees(149)),
    Item("STA-003", "Desk organizer tray", "stationery", rupees(449)),
    Item("STA-004", "Sticky notes bundle", "stationery", rupees(99)),
    Item("STA-005", "Whiteboard (2x3 ft)", "stationery", rupees(1299)),
    Item("STA-006", "Highlighter set (6)", "stationery", rupees(179)),
    Item("STA-007", "Stapler + pin box", "stationery", rupees(199)),
    Item("STA-008", "A4 file box (pack of 5)", "stationery", rupees(279)),
    Item("STA-009", "Desk lamp (LED)", "stationery", rupees(899),
         complements=("STA-003",), agent_blurb="Desk kit attach after an organizer."),
    Item("STA-010", "Sticky flags assortment", "stationery", rupees(129)),
    # electronics accessories
    Item("ELC-001", "USB-C cable (1m, 2-pack)", "electronics", rupees(399)),
    Item("ELC-002", "Wireless mouse", "electronics", rupees(799)),
    Item("ELC-003", "Laptop stand", "electronics", rupees(1199)),
    Item("ELC-004", "20000mAh power bank", "electronics", rupees(1799)),
    Item("ELC-005", "Webcam cover (3-pack)", "electronics", rupees(99)),
    Item("ELC-006", "Wireless earbuds", "electronics", rupees(1499),
         complements=("ELC-001",), agent_blurb="Audio. Cable is a common attach."),
    Item("ELC-007", "HDMI cable (2m)", "electronics", rupees(349)),
    Item("ELC-008", "Laptop sleeve (15 inch)", "electronics", rupees(699)),
    Item("ELC-009", "USB-C hub (7-in-1)", "electronics", rupees(2499)),
    Item("ELC-010", "Mechanical keyboard", "electronics", rupees(3499)),
]

BY_SKU: dict[str, Item] = {i.sku: i for i in CATALOG}


def items_in_category(category: str) -> list[Item]:
    return [i for i in CATALOG if i.category == category]


def find_category(text: str) -> str | None:
    text = text.lower()
    for cat in {i.category for i in CATALOG}:
        if cat in text:
            return cat
    return None


def catalog_public_dict(item: Item) -> dict:
    return {
        "sku": item.sku,
        "name": item.name,
        "category": item.category,
        "price": item.price,
        "price_label": format_inr(item.price),
        "currency": "INR",
        "merchant_id": item.merchant_id,
        "merchant_name": item.merchant_name,
        "complements": list(item.complements),
        "agent_blurb": item.agent_blurb or item.name,
    }
