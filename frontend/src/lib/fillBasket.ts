import type { CatalogItem } from "./types";

/** Greedy fill: match the written purpose, then attach complements, stay under remaining paise. */
export function fillBasket(
  catalog: CatalogItem[],
  remainingPaise: number,
  goal: string,
  category?: string,
  seedSku?: string,
): CatalogItem[] {
  const q = goal.toLowerCase();
  const scored = catalog
    .map((item) => {
      let score = 1;
      if (category && item.category === category) score += 6;
      if (q.includes(item.category)) score += 5;
      for (const w of q.split(/\s+/)) {
        if (w.length > 2 && item.name.toLowerCase().includes(w)) score += 4;
      }
      return { item, score };
    })
    .sort((a, b) => b.score - a.score || a.item.price - b.item.price);

  const basket: CatalogItem[] = [];
  let left = remainingPaise;
  const used = new Set<string>();

  const tryAdd = (item: CatalogItem) => {
    if (used.has(item.sku) || item.price > left || item.price <= 0) return false;
    basket.push(item);
    used.add(item.sku);
    left -= item.price;
    return true;
  };

  if (seedSku) {
    const seed = catalog.find((c) => c.sku === seedSku);
    if (seed) tryAdd(seed);
  }

  for (const { item } of scored) {
    if (left <= 0) break;
    if (tryAdd(item)) {
      for (const sku of item.complements ?? []) {
        const extra = catalog.find((c) => c.sku === sku);
        if (extra) tryAdd(extra);
      }
    }
  }

  return basket;
}

export function basketTotal(items: CatalogItem[]): number {
  return items.reduce((s, i) => s + i.price, 0);
}
