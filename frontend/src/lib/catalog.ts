import type { CatalogItem } from "./types";

/**
 * Mirrors the shape and a real subset of src/boundedbuy/catalog.py's
 * fixed product list (KIT-001..KIT-007, STA-*, ELE-* prices below were
 * observed live from GET /api/catalog against a running `boundedbuy
 * serve` during development) -- so a dev pointing this UI at the real
 * backend sees continuity, not a jarring swap of item names/prices.
 */
export const MOCK_CATALOG: CatalogItem[] = [
  { sku: "KIT-001", name: "Stainless steel pressure cooker (5L)", category: "kitchen", price: 189900, price_label: "₹1,899.00" },
  { sku: "KIT-002", name: "Non-stick tawa", category: "kitchen", price: 64900, price_label: "₹649.00" },
  { sku: "KIT-003", name: "Set of 4 steel storage containers", category: "kitchen", price: 49900, price_label: "₹499.00" },
  { sku: "KIT-004", name: "Electric kettle (1.5L)", category: "kitchen", price: 89900, price_label: "₹899.00" },
  { sku: "KIT-007", name: "Kitchen towel pack (6)", category: "kitchen", price: 19900, price_label: "₹199.00" },
  { sku: "STA-001", name: "A4 copier paper (500 sheets)", category: "stationery", price: 34900, price_label: "₹349.00" },
  { sku: "STA-003", name: "Gel pen box (10 units)", category: "stationery", price: 14900, price_label: "₹149.00" },
  { sku: "STA-005", name: "Whiteboard (2x3 ft)", category: "stationery", price: 129900, price_label: "₹1,299.00" },
  { sku: "ELE-002", name: "Wireless mouse", category: "electronics", price: 79900, price_label: "₹799.00" },
  { sku: "ELE-004", name: "USB-C hub (7-in-1)", category: "electronics", price: 249900, price_label: "₹2,499.00" },
  { sku: "ELE-006", name: "Mechanical keyboard", category: "electronics", price: 349900, price_label: "₹3,499.00" },
];

export const CATEGORIES = ["kitchen", "stationery", "electronics"] as const;
export type Category = (typeof CATEGORIES)[number];
