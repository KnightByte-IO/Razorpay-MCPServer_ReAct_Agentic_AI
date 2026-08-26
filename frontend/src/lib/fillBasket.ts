import type { CatalogItem } from "./types";

const WORD_NUM: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

const CAT_ALIASES: { id: string; match: RegExp }[] = [
  { id: "electronics", match: /electr/i },
  { id: "stationery", match: /stationer/i },
  { id: "kitchen", match: /kitchen|cook|utensil/i },
];

export type BasketNeed = { category: string; count: number | null };

function canonCategory(raw: string): string | null {
  const t = raw.toLowerCase();
  for (const c of CAT_ALIASES) {
    if (c.match.test(t)) return c.id;
  }
  return null;
}

function parseNum(token: string): number | null {
  if (/^\d+$/.test(token)) return Math.min(20, parseInt(token, 10));
  return WORD_NUM[token] ?? null;
}

/** Read counts like "3 kitchen and 2 electronics" (typos like "prodct" are ok). */
export function parseBasketIntent(goal: string): BasketNeed[] {
  const text = goal.toLowerCase();
  const found: BasketNeed[] = [];
  const seen = new Set<string>();

  const numbered =
    /(\d+|one|two|three|four|five|six|seven|eight|nine|ten|a|an)\s+(?:[a-z']{1,16}\s+)?(?:of\s+)?(kitchen|cook\w*|electr\w*|stationer\w*)/gi;
  let m: RegExpExecArray | null;
  while ((m = numbered.exec(text)) !== null) {
    const count = parseNum(m[1]);
    const category = canonCategory(m[2]);
    if (count && category && !seen.has(category)) {
      seen.add(category);
      found.push({ category, count });
    }
  }

  for (const c of CAT_ALIASES) {
    if (c.match.test(text) && !seen.has(c.id)) {
      seen.add(c.id);
      found.push({ category: c.id, count: found.length > 0 ? 1 : null });
    }
  }
  return found;
}

function pickFromCategory(
  catalog: CatalogItem[],
  category: string,
  want: number | null,
  left: number,
  used: Set<string>,
): CatalogItem[] {
  const pool = catalog
    .filter((i) => i.category === category && !used.has(i.sku) && i.price > 0)
    .sort((a, b) => a.price - b.price);
  const out: CatalogItem[] = [];
  const limit = want ?? pool.length;
  for (const item of pool) {
    if (out.length >= limit) break;
    if (item.price > left) continue;
    out.push(item);
    used.add(item.sku);
    left -= item.price;
  }
  return out;
}

/** Fill only what the purpose asked for. Do not pad with other categories to spend the purse. */
export function fillBasket(
  catalog: CatalogItem[],
  remainingPaise: number,
  goal: string,
  category?: string,
  seedSku?: string,
): CatalogItem[] {
  const needs = parseBasketIntent(goal);
  const used = new Set<string>();
  const basket: CatalogItem[] = [];
  let left = remainingPaise;

  const add = (item: CatalogItem | undefined) => {
    if (!item || used.has(item.sku) || item.price > left || item.price <= 0) return;
    basket.push(item);
    used.add(item.sku);
    left -= item.price;
  };

  if (seedSku) add(catalog.find((c) => c.sku === seedSku));

  const requests: BasketNeed[] =
    needs.length > 0
      ? needs
      : category
        ? [{ category, count: null }]
        : [{ category: "kitchen", count: null }];

  const exactCounts = requests.some((r) => r.count != null);

  for (const req of requests) {
    const already = basket.filter((i) => i.category === req.category).length;
    const want = req.count == null ? null : Math.max(0, req.count - already);
    if (req.count != null && want === 0) continue;
    for (const item of pickFromCategory(catalog, req.category, want, left, used)) {
      basket.push(item);
      left -= item.price;
    }
  }

  if (!exactCounts && !seedSku) {
    for (const item of basket.slice()) {
      for (const sku of item.complements ?? []) {
        const extra = catalog.find((c) => c.sku === sku);
        if (extra && extra.category === item.category) add(extra);
      }
    }
  }

  return basket;
}

export function basketTotal(items: CatalogItem[]): number {
  return items.reduce((s, i) => s + i.price, 0);
}

const SKU_RE = /\b((?:KIT|STA|ELC)-\d{3})\b/gi;
const PLACE_RE = /\b(place order|place it|pay|confirm|go ahead|do it|order it|buy it|lock it|approve)\b/i;
const ACCEPT_RE =
  /\b(yes|yeah|yep|yup|ok|okay|sure|those|them|these|all|everything|under (my |the )?budget|whatever fits|fill (it|the basket)|add (them|those|all))\b/i;

export function scriptedShopTurn(
  catalog: CatalogItem[],
  remaining: number,
  text: string,
  currentSkus: string[],
  messages: { role: string; text: string }[],
): { reply: string; items: CatalogItem[]; placeOrder: boolean } {
  const held = catalog.filter((i) => currentSkus.includes(i.sku));
  if (PLACE_RE.test(text) && held.length) {
    return {
      reply: `I am ready to place this: ${held.map((i) => i.name).join(", ")}. Press Approve and pay.`,
      items: held,
      placeOrder: true,
    };
  }
  if (ACCEPT_RE.test(text)) {
    const offered: CatalogItem[] = [];
    const seen = new Set<string>();
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") continue;
      const found = [...messages[i].text.matchAll(SKU_RE)].map((m) => m[1].toUpperCase());
      for (const sku of found) {
        const item = catalog.find((c) => c.sku === sku);
        if (item && !seen.has(item.sku) && item.price > 0) {
          seen.add(item.sku);
          offered.push(item);
        }
      }
      if (offered.length) break;
    }
    let left = remaining;
    const picked: CatalogItem[] = [];
    for (const item of offered) {
      if (item.price > left) continue;
      picked.push(item);
      left -= item.price;
    }
    if (picked.length) {
      return {
        reply: `Added what I offered, still inside the purse: ${picked.map((i) => i.name).join(", ")}. Say “place order” when you want to pay.`,
        items: picked,
        placeOrder: false,
      };
    }
    const goal =
      [...messages].reverse().find((m) => parseBasketIntent(m.text).length > 0)?.text ?? text;
    const filled = fillBasket(catalog, remaining, goal);
    if (filled.length) {
      return {
        reply: `Filled what fits your remaining money: ${filled.map((i) => i.name).join(", ")}. Say “place order” when you are sure.`,
        items: filled,
        placeOrder: false,
      };
    }
  }
  const goal =
    parseBasketIntent(text).length > 0
      ? text
      : [...messages].reverse().find((m) => parseBasketIntent(m.text).length > 0)?.text ?? text;
  const filled = fillBasket(catalog, remaining, goal);
  if (filled.length) {
    return {
      reply: `I put this in the basket: ${filled.map((i) => i.name).join(", ")}. Say “place order” when you are sure.`,
      items: filled,
      placeOrder: false,
    };
  }
  if (held.length) {
    return { reply: "Your basket is still there. Say “place order” when ready.", items: held, placeOrder: false };
  }
  return { reply: "Tell me what you need, like kitchen items under your budget.", items: [], placeOrder: false };
}
