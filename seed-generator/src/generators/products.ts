import type { CategoryRecord, ProductRecord, ProductStatus } from "../types.js";
import { YEAR_START_MS, msToIso } from "../utils/dates.js";
import { centsToMoney } from "../utils/money.js";
import type { SeededRandom } from "../utils/random.js";
import { CATEGORY_TEMPLATES } from "./categories.js";

export type PopularityTier = "high" | "medium" | "low" | "never";

export interface GeneratedProductWithMeta {
  record: ProductRecord;
  popularity: PopularityTier;
  weight: number;
}

interface ProductTemplate {
  name: string;
  description: string;
  priceCents: number;
  status: ProductStatus;
  popularity: PopularityTier;
}

const PRODUCT_CATALOG: Record<string, readonly ProductTemplate[]> = {
  ELEC: [
    {
      name: "Wireless Noise-Cancelling Headphones",
      description: "Over-ear Bluetooth headphones with active noise cancellation and 30-hour battery life.",
      priceCents: 14999,
      status: "active",
      popularity: "high",
    },
    {
      name: "USB-C GaN 65W Fast Charger",
      description: "Compact dual-port wall charger compatible with laptops, tablets, and smartphones.",
      priceCents: 3999,
      status: "active",
      popularity: "high",
    },
    {
      name: "Smart LED Desk Lamp",
      description: "Adjustable color-temperature LED lamp with touch dimming and USB charging port.",
      priceCents: 5499,
      status: "active",
      popularity: "medium",
    },
    {
      name: "Portable Bluetooth Speaker Mini",
      description: "Water-resistant compact wireless speaker engineered for clear outdoor sound.",
      priceCents: 4499,
      status: "active",
      popularity: "medium",
    },
    {
      name: "Legacy Wired Audio Dock",
      description: "Desktop speaker dock designed for older portable audio players.",
      priceCents: 7999,
      status: "discontinued",
      popularity: "never",
    },
  ],
  HOME: [
    {
      name: "Stainless Steel Pour-Over Kettle",
      description: "Gooseneck electric kettle with precision temperature control for pour-over coffee.",
      priceCents: 6999,
      status: "active",
      popularity: "high",
    },
    {
      name: "Ceramic Non-Stick Skillet 10-Inch",
      description: "Even-heating aluminum skillet with durable ceramic coating and stay-cool handle.",
      priceCents: 4999,
      status: "active",
      popularity: "medium",
    },
    {
      name: "Glass Food Storage Container Set",
      description: "Six-piece airtight borosilicate container set suitable for oven, fridge, and freezer.",
      priceCents: 3499,
      status: "active",
      popularity: "medium",
    },
    {
      name: "Bamboo Drawer Organizer Tray",
      description: "Expandable kitchen utensil organizer crafted from sustainably sourced bamboo.",
      priceCents: 2499,
      status: "active",
      popularity: "low",
    },
    {
      name: "Copper Fondue Pot Set",
      description: "Decorative table fondue kit with six forks and stainless burner holder.",
      priceCents: 8999,
      status: "inactive",
      popularity: "never",
    },
  ],
  APPR: [
    {
      name: "Everyday Merino Crew Socks (3-Pack)",
      description: "Breathable odor-resistant merino wool socks suited for daily wear and travel.",
      priceCents: 2999,
      status: "active",
      popularity: "high",
    },
    {
      name: "Weatherproof Commuter Backpack",
      description: "20L minimalist backpack with padded laptop compartment and water-resistant zippers.",
      priceCents: 8499,
      status: "active",
      popularity: "medium",
    },
    {
      name: "Organic Cotton Utility Hoodie",
      description: "Midweight brushed fleece pullover hoodie with reinforced seams.",
      priceCents: 6499,
      status: "active",
      popularity: "medium",
    },
    {
      name: "Canvas Weekend Duffel Bag",
      description: "Carry-on sized duffel bag with detachable shoulder strap and brass hardware.",
      priceCents: 7499,
      status: "active",
      popularity: "low",
    },
    {
      name: "Seasonal Wool Newsboy Cap",
      description: "Limited-run herringbone tweed cap lined with breathable cotton twill.",
      priceCents: 3899,
      status: "discontinued",
      popularity: "low",
    },
  ],
  HLTH: [
    {
      name: "Insulated Stainless Water Bottle 32oz",
      description: "Double-wall vacuum bottle keeping beverages cold for 24 hours or hot for 12.",
      priceCents: 3299,
      status: "active",
      popularity: "high",
    },
    {
      name: "Deep Tissue Foam Roller",
      description: "High-density textured foam roller for post-workout muscle recovery.",
      priceCents: 2899,
      status: "active",
      popularity: "medium",
    },
    {
      name: "Ultrasonic Aromatherapy Diffuser",
      description: "Whisper-quiet essential oil diffuser with auto shut-off and warm ambient light.",
      priceCents: 3699,
      status: "active",
      popularity: "medium",
    },
    {
      name: "Weighted Sleep Eye Mask",
      description: "Contoured blackout sleep mask with breathable bamboo fabric lining.",
      priceCents: 2199,
      status: "active",
      popularity: "low",
    },
    {
      name: "Compact UV Toothbrush Sanitizer",
      description: "Battery-powered travel sanitizer case for standard toothbrush heads.",
      priceCents: 4599,
      status: "inactive",
      popularity: "never",
    },
  ],
  SPRT: [
    {
      name: "Resistance Loop Band Set (5-Level)",
      description: "Durable latex-free exercise bands with carrying pouch and workout guide.",
      priceCents: 1999,
      status: "active",
      popularity: "high",
    },
    {
      name: "Non-Slip Cork Yoga Mat",
      description: "Eco-friendly 5mm cork mat with high-density natural rubber base.",
      priceCents: 5999,
      status: "active",
      popularity: "medium",
    },
    {
      name: "Rechargeable Trail Headlamp",
      description: "400-lumen weatherproof headlamp with red night-vision mode and adjustable strap.",
      priceCents: 3499,
      status: "active",
      popularity: "medium",
    },
    {
      name: "Ultralight Folding Trekking Poles",
      description: "Collapsible aluminum hiking poles with ergonomic EVA foam grips.",
      priceCents: 5299,
      status: "active",
      popularity: "low",
    },
    {
      name: "Vintage Wooden Tennis Press",
      description: "Collector frame press designed for classic wooden tennis rackets.",
      priceCents: 6499,
      status: "discontinued",
      popularity: "low",
    },
  ],
  BOOK: [
    {
      name: "Hardcover Dotted Grid Notebook",
      description: "200-page lay-flat notebook with thick 120gsm acid-free fountain-pen-friendly paper.",
      priceCents: 1899,
      status: "active",
      popularity: "medium",
    },
    {
      name: "Precision Brass Rollerball Pen",
      description: "Refillable weighted brass pen offering smooth everyday writing balance.",
      priceCents: 2799,
      status: "active",
      popularity: "medium",
    },
    {
      name: "Practical SQL & Data Modeling Guide",
      description: "Comprehensive reference handbook covering relational modeling and analytical queries.",
      priceCents: 4299,
      status: "active",
      popularity: "low",
    },
    {
      name: "Modular Aluminum Desk Tray",
      description: "Stackable anodized desk organizer for pens, sticky notes, and cables.",
      priceCents: 3199,
      status: "active",
      popularity: "low",
    },
    {
      name: "Annual Wall Planner 2024 Edition",
      description: "Oversized laminated yearly wall calendar from the previous calendar cycle.",
      priceCents: 1599,
      status: "inactive",
      popularity: "never",
    },
  ],
};

function popularityWeight(tier: PopularityTier): number {
  switch (tier) {
    case "high":
      return 12;
    case "medium":
      return 5;
    case "low":
      return 1;
    case "never":
      return 0;
  }
}

export function generateProducts(
  rng: SeededRandom,
  categories: readonly CategoryRecord[],
): GeneratedProductWithMeta[] {
  const products: GeneratedProductWithMeta[] = [];
  let seq = 0;

  for (let catIdx = 0; catIdx < categories.length; catIdx++) {
    const category = categories[catIdx]!;
    const templateMeta = CATEGORY_TEMPLATES[catIdx]!;
    const catalogItems = PRODUCT_CATALOG[templateMeta.code];
    if (!catalogItems || catalogItems.length !== 5) {
      throw new Error(`Expected exactly 5 product templates for category ${templateMeta.code}.`);
    }

    for (let itemIdx = 0; itemIdx < catalogItems.length; itemIdx++) {
      const item = catalogItems[itemIdx]!;
      seq++;
      const sku = `${templateMeta.code}-${String(itemIdx + 1).padStart(3, "0")}`;
      const createdAtMs = YEAR_START_MS + (seq * 15) * 60 * 1000;
      const iso = msToIso(createdAtMs);

      // Slight deterministic jitter on current catalog price (0-4%) so different seeds vary subtly.
      const priceJitterCents = rng.int(-200, 200);
      const finalPriceCents = Math.max(500, item.priceCents + (itemIdx % 2 === 0 ? 0 : priceJitterCents));

      products.push({
        record: {
          id: rng.uuid(),
          category_id: category.id,
          name: item.name,
          sku,
          description: item.description,
          price: centsToMoney(finalPriceCents),
          status: item.status,
          created_at: iso,
          updated_at: iso,
        },
        popularity: item.popularity,
        weight: popularityWeight(item.popularity),
      });
    }
  }

  return products;
}
