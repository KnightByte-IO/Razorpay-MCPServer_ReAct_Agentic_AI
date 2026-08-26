"""Deterministic basket fill used when Gemini is off or fails."""
from __future__ import annotations

import re

from .catalog import CATALOG, BY_SKU, Item

_WORD = {
    "a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
}
_CATS = (
    ("electronics", re.compile(r"electr", re.I)),
    ("stationery", re.compile(r"stationer", re.I)),
    ("kitchen", re.compile(r"kitchen|cook|utensil", re.I)),
)
_NUMBERED = re.compile(
    r"(\d+|one|two|three|four|five|six|seven|eight|nine|ten|a|an)\s+"
    r"(?:[a-z']{1,16}\s+)?(?:of\s+)?"
    r"(kitchen|cook\w*|electr\w*|stationer\w*)",
    re.I,
)


def _canon(raw: str) -> str | None:
    for cid, rx in _CATS:
        if rx.search(raw):
            return cid
    return None


def _num(token: str) -> int | None:
    if token.isdigit():
        return min(20, int(token))
    return _WORD.get(token.lower())


def parse_intent(goal: str) -> list[tuple[str, int | None]]:
    found: list[tuple[str, int | None]] = []
    seen: set[str] = set()
    for m in _NUMBERED.finditer(goal):
        n, cat = _num(m.group(1)), _canon(m.group(2))
        if n and cat and cat not in seen:
            seen.add(cat)
            found.append((cat, n))
    for cid, rx in _CATS:
        if rx.search(goal) and cid not in seen:
            seen.add(cid)
            found.append((cid, 1 if found else None))
    return found


def fill_basket_rules(remaining: int, goal: str, category: str | None = None,
                      seed_sku: str | None = None) -> list[Item]:
    used: set[str] = set()
    basket: list[Item] = []
    left = remaining

    def add(item: Item | None) -> None:
        nonlocal left
        if item is None or item.sku in used or item.price > left or item.price <= 0:
            return
        basket.append(item)
        used.add(item.sku)
        left -= item.price

    if seed_sku:
        add(BY_SKU.get(seed_sku))

    needs = parse_intent(goal)
    requests = needs or ([(category, None)] if category else [("kitchen", None)])
    exact = any(n is not None for _, n in requests)

    for cat, count in requests:
        already = sum(1 for i in basket if i.category == cat)
        want = None if count is None else max(0, count - already)
        if count is not None and want == 0:
            continue
        pool = sorted(
            (i for i in CATALOG if i.category == cat and i.sku not in used and i.price > 0),
            key=lambda i: i.price,
        )
        limit = len(pool) if want is None else want
        added = 0
        for item in pool:
            if added >= limit:
                break
            if item.price > left:
                continue
            add(item)
            added += 1

    if not exact and not seed_sku:
        for item in list(basket):
            for sku in item.complements:
                extra = BY_SKU.get(sku)
                if extra and extra.category == item.category:
                    add(extra)
    return basket


def clamp_skus(skus: list[str], remaining: int, seed_sku: str | None = None) -> list[Item]:
    out: list[Item] = []
    left = remaining
    seen: set[str] = set()
    ordered = ([seed_sku] if seed_sku else []) + list(skus)
    for sku in ordered:
        item = BY_SKU.get(str(sku))
        if item is None or item.sku in seen or item.price > left or item.price <= 0:
            continue
        out.append(item)
        seen.add(item.sku)
        left -= item.price
    return out


_SKU = re.compile(r"\b((?:KIT|STA|ELC)-\d{3})\b", re.I)
_PLACE = re.compile(
    r"\b(place order|place it|pay|confirm|go ahead|do it|order it|buy it|lock it|approve)\b",
    re.I,
)
_ACCEPT = re.compile(
    r"\b(yes|yeah|yep|yup|ok|okay|sure|those|them|these|all|everything|"
    r"under (my |the )?budget|whatever fits|fill (it|the basket)|add (them|those|all))\b",
    re.I,
)
_GENERIC_REPLY = re.compile(
    r"how can i help you shop today|what would you like to (add|buy)|which ones would you like",
    re.I,
)


def extract_skus(text: str) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for m in _SKU.finditer(text or ""):
        sku = m.group(1).upper()
        if sku in BY_SKU and sku not in seen:
            seen.add(sku)
            out.append(sku)
    return out


def _history_goal(text: str, messages: list[dict[str, str]] | None) -> str:
    if parse_intent(text):
        return text
    for msg in reversed(messages or []):
        blob = str(msg.get("text") or "")
        if parse_intent(blob):
            return blob
    joined = " ".join(str(m.get("text") or "") for m in (messages or []))
    return joined if parse_intent(joined) else text


def _offered_skus(messages: list[dict[str, str]] | None) -> list[str]:
    for msg in reversed(messages or []):
        if str(msg.get("role") or "") == "user":
            continue
        found = extract_skus(str(msg.get("text") or ""))
        if found:
            return found
    return []


def scripted_shop_turn(
    text: str,
    remaining: int,
    current_skus: list[str],
    messages: list[dict[str, str]] | None = None,
) -> tuple[str, list[Item], bool]:
    """Talk-ish shop turn. Uses earlier messages so “yes” / “all under budget” still fill."""
    held = clamp_skus(current_skus, remaining)
    msgs = list(messages or [])
    if _PLACE.search(text) and held:
        names = ", ".join(i.name for i in held)
        return (
            f"I am ready to place this: {names}. "
            "Press Approve and pay. I still cannot spend more than the purse.",
            held,
            True,
        )

    if _ACCEPT.search(text):
        offered = clamp_skus(_offered_skus(msgs), remaining)
        if offered:
            names = ", ".join(i.name for i in offered)
            return (
                f"Added what I offered, still inside the purse: {names}. "
                "Say “place order” when you want to pay.",
                offered,
                False,
            )
        goal = _history_goal(text, msgs)
        picked = fill_basket_rules(remaining, goal)
        if picked:
            names = ", ".join(i.name for i in picked)
            return (
                f"Filled what fits your remaining money: {names}. "
                "Say “place order” when you are sure.",
                picked,
                False,
            )

    picked = fill_basket_rules(remaining, _history_goal(text, msgs))
    if picked:
        names = ", ".join(i.name for i in picked)
        return (
            f"I put this in the basket: {names}. "
            "Want a swap? Or say “place order” when you are sure.",
            picked,
            False,
        )
    if held:
        return (
            "Your basket is still there. Tell me what to add or change, or say “place order”.",
            held,
            False,
        )
    return (
        "Tell me what you need, like “kitchen items under my budget”, or ask about a product.",
        [],
        False,
    )


def gemini_chat_is_weak(text: str, reply: str, items: list[Item], current_skus: list[str]) -> bool:
    """True when the model greeted instead of acting on a clear shop turn."""
    if not (reply or "").strip():
        return True
    if items:
        return False
    if _GENERIC_REPLY.search(reply):
        return True
    if _ACCEPT.search(text) or _PLACE.search(text) or parse_intent(text):
        return True
    if not current_skus and parse_intent(text):
        return True
    return False
