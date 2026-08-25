import type { CatalogItem } from "./types";

function item(
  sku: string,
  name: string,
  category: string,
  rupees: number,
  extra: Partial<CatalogItem> = {},
): CatalogItem {
  const price = Math.round(rupees * 100);
  return {
    sku,
    name,
    category,
    price,
    price_label: `₹${rupees.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    merchant_id: "merch_northwind",
    merchant_name: "Northwind Home",
    ...extra,
  };
}

/** Mirrors src/boundedbuy/catalog.py so mock and live catalogs stay in sync. */
export const MOCK_CATALOG: CatalogItem[] = [
  item("KIT-001", "Stainless steel pressure cooker (5L)", "kitchen", 1899),
  item("KIT-002", "Non-stick tawa", "kitchen", 649, { complements: ["KIT-007"] }),
  item("KIT-003", "Set of 4 steel storage containers", "kitchen", 499),
  item("KIT-004", "Electric kettle (1.5L)", "kitchen", 899),
  item("KIT-005", "Chopping board + knife set", "kitchen", 399),
  item("KIT-006", "Dish soap refill (2L)", "kitchen", 249),
  item("KIT-007", "Kitchen towel pack (6)", "kitchen", 199, { complements: ["KIT-002"], agent_blurb: "Consumable. AI attach: cookware." }),
  item("KIT-008", "Spice rack organizer", "kitchen", 349),
  item("KIT-009", "Hand blender", "kitchen", 1299, { complements: ["KIT-004"] }),
  item("KIT-010", "Insulated lunch box", "kitchen", 449),
  item("KIT-011", "Masala dabba (7-piece)", "kitchen", 599),
  item("KIT-012", "Silicone spatula set", "kitchen", 249),
  item("STA-001", "A4 notebook pack (5)", "stationery", 299),
  item("STA-002", "Gel pen set (10)", "stationery", 149),
  item("STA-003", "Desk organizer tray", "stationery", 449),
  item("STA-004", "Sticky notes bundle", "stationery", 99),
  item("STA-005", "Whiteboard (2x3 ft)", "stationery", 1299),
  item("STA-006", "Highlighter set (6)", "stationery", 179),
  item("STA-007", "Stapler + pin box", "stationery", 199),
  item("STA-008", "A4 file box (pack of 5)", "stationery", 279),
  item("STA-009", "Desk lamp (LED)", "stationery", 899, { complements: ["STA-003"] }),
  item("STA-010", "Sticky flags assortment", "stationery", 129),
  item("ELC-001", "USB-C cable (1m, 2-pack)", "electronics", 399),
  item("ELC-002", "Wireless mouse", "electronics", 799),
  item("ELC-003", "Laptop stand", "electronics", 1199),
  item("ELC-004", "20000mAh power bank", "electronics", 1799),
  item("ELC-005", "Webcam cover (3-pack)", "electronics", 99),
  item("ELC-006", "Wireless earbuds", "electronics", 1499, { complements: ["ELC-001"] }),
  item("ELC-007", "HDMI cable (2m)", "electronics", 349),
  item("ELC-008", "Laptop sleeve (15 inch)", "electronics", 699),
  item("ELC-009", "USB-C hub (7-in-1)", "electronics", 2499),
  item("ELC-010", "Mechanical keyboard", "electronics", 3499),
];

export const CATEGORIES = ["kitchen", "stationery", "electronics"] as const;
export type Category = (typeof CATEGORIES)[number];
