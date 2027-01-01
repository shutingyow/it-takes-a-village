import { v } from "convex/values";

/**
 * Preset food ids → English names. `feedEntries.foods` holds these ids, or the
 * caregiver's own words for anything not listed.
 */
export const SOLID_FOOD_NAMES = {
  carrot: "Carrot",
  sweet_potato: "Sweet potato",
  pumpkin: "Pumpkin",
  banana: "Banana",
  mango: "Mango",
  avocado: "Avocado",
  broccoli: "Broccoli",
  pear: "Pear",
  apple: "Apple",
  blueberry: "Blueberry",
  oats: "Oats",
  rice: "Rice",
  bread: "Bread",
  potato: "Potato",
  yoghurt: "Yoghurt",
  tofu: "Tofu",
  egg: "Egg",
  fish: "Fish",
  chicken: "Chicken",
  peanut: "Peanut butter",
  beef: "Beef",
  lamb: "Lamb",
  salmon: "Salmon",
  cod: "Cod",
  kale: "Kale",
  spinach: "Spinach",
  quinoa: "Quinoa",
} as const;

export type SolidFoodId = keyof typeof SOLID_FOOD_NAMES;

export function isSolidFoodId(value: string): value is SolidFoodId {
  return Object.prototype.hasOwnProperty.call(SOLID_FOOD_NAMES, value);
}

export const solidsTextureValidator = v.union(
  v.literal("puree"),
  v.literal("mashed"),
  v.literal("lumpy"),
  v.literal("finger")
);

export const feedingStyleValidator = v.union(
  v.literal("self"),
  v.literal("fed"),
  v.literal("both")
);

/** Non-gram units. Grams stay in `amountGrams`; nothing is converted. */
export const solidsUnitValidator = v.union(
  v.literal("ml"),
  v.literal("spoon"),
  v.literal("bowl")
);

export type SolidsTexture = "puree" | "mashed" | "lumpy" | "finger";
export type FeedingStyle = "self" | "fed" | "both";
export type SolidsUnit = "ml" | "spoon" | "bowl";

export const MAX_SOLIDS_FOODS = 20;
export const MAX_SOLIDS_FOOD_LENGTH = 80;

export const SOLIDS_AMOUNT_MAX = {
  g: 2000,
  ml: 2000,
  spoon: 100,
  bowl: 20,
} as const;

/** Trim, drop blanks and repeats. */
export function normalizeFoods(foods: string[] | undefined): string[] | undefined {
  if (!foods) return undefined;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of foods) {
    const food = raw.trim().slice(0, MAX_SOLIDS_FOOD_LENGTH);
    const key = food.toLowerCase();
    if (!food || seen.has(key)) continue;
    seen.add(key);
    result.push(food);
    if (result.length >= MAX_SOLIDS_FOODS) break;
  }
  return result.length > 0 ? result : undefined;
}

export function englishFoodList(foods: string[]): string {
  return foods
    .map((food) => (isSolidFoodId(food) ? SOLID_FOOD_NAMES[food] : food))
    .join(", ");
}
