import type { CategoryRecord } from "../types.js";
import { YEAR_START_MS, msToIso } from "../utils/dates.js";
import type { SeededRandom } from "../utils/random.js";

export interface CategoryTemplate {
  code: string;
  name: string;
  description: string;
}

export const CATEGORY_TEMPLATES: readonly CategoryTemplate[] = [
  {
    code: "ELEC",
    name: "Electronics",
    description: "Consumer electronics, audio gear, charging accessories, and smart home devices.",
  },
  {
    code: "HOME",
    name: "Home & Kitchen",
    description: "Everyday cookware, small kitchen appliances, home organization, and decor essentials.",
  },
  {
    code: "APPR",
    name: "Apparel & Accessories",
    description: "Casual clothing, travel bags, footwear accessories, and seasonal outerwear.",
  },
  {
    code: "HLTH",
    name: "Health & Wellness",
    description: "Personal care essentials, hydration gear, recovery tools, and mindfulness products.",
  },
  {
    code: "SPRT",
    name: "Sports & Outdoors",
    description: "Fitness equipment, hiking essentials, camping gear, and outdoor performance accessories.",
  },
  {
    code: "BOOK",
    name: "Books & Stationery",
    description: "Hardcover notebooks, desk organizers, writing instruments, and curated reference books.",
  },
] as const;

export function generateCategories(rng: SeededRandom): CategoryRecord[] {
  return CATEGORY_TEMPLATES.map((template, index) => {
    const createdAtMs = YEAR_START_MS + index * 60 * 1000;
    const iso = msToIso(createdAtMs);
    return {
      id: rng.uuid(),
      name: template.name,
      description: template.description,
      created_at: iso,
      updated_at: iso,
    };
  });
}
