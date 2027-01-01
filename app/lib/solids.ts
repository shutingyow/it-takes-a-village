import {
  SOLID_FOOD_NAMES,
  isSolidFoodId,
  type FeedingStyle,
  type SolidFoodId,
  type SolidsTexture,
  type SolidsUnit,
} from "@/convex/lib/solids";
import { translations as en, type TranslationKey } from "./i18n/en";
import { zh } from "./i18n/zh";

type T = (key: TranslationKey, values?: Record<string, string | number>) => string;

export type FoodDrawingName =
  | "pumpkin"
  | "yoghurt"
  | "tofu"
  | "salmon"
  | "cod"
  | "kale"
  | "spinach";

/** A drawn symbol is used where there is no good emoji. */
type FoodIcon = { emoji: string } | { drawing: FoodDrawingName };

export const SOLID_FOODS: Array<
  { id: SolidFoodId; labelKey: TranslationKey; color: string } & FoodIcon
> = [
  { id: "carrot", labelKey: "foodCarrot", color: "#e8853a", emoji: "🥕" },
  { id: "sweet_potato", labelKey: "foodSweetPotato", color: "#c96f4a", emoji: "🍠" },
  { id: "pumpkin", labelKey: "foodPumpkin", color: "#e39a2d", drawing: "pumpkin" },
  { id: "banana", labelKey: "foodBanana", color: "#d9b32c", emoji: "🍌" },
  { id: "mango", labelKey: "foodMango", color: "#f0a030", emoji: "🥭" },
  { id: "avocado", labelKey: "foodAvocado", color: "#6f8f3f", emoji: "🥑" },
  { id: "broccoli", labelKey: "foodBroccoli", color: "#3f8a55", emoji: "🥦" },
  { id: "pear", labelKey: "foodPear", color: "#9cab3a", emoji: "🍐" },
  { id: "apple", labelKey: "foodApple", color: "#cc4b45", emoji: "🍎" },
  { id: "blueberry", labelKey: "foodBlueberry", color: "#5b6bb5", emoji: "🫐" },
  { id: "oats", labelKey: "foodOats", color: "#b8925a", emoji: "🥣" },
  { id: "rice", labelKey: "foodRice", color: "#a89c88", emoji: "🍚" },
  { id: "bread", labelKey: "foodBread", color: "#c08a48", emoji: "🍞" },
  { id: "potato", labelKey: "foodPotato", color: "#a8844f", emoji: "🥔" },
  { id: "yoghurt", labelKey: "foodYoghurt", color: "#7f9fc0", drawing: "yoghurt" },
  { id: "tofu", labelKey: "foodTofu", color: "#b5a87c", drawing: "tofu" },
  { id: "egg", labelKey: "foodEgg", color: "#d8a840", emoji: "🥚" },
  { id: "fish", labelKey: "foodFish", color: "#4f93a8", emoji: "🐟" },
  { id: "chicken", labelKey: "foodChicken", color: "#b5754a", emoji: "🍗" },
  { id: "peanut", labelKey: "foodPeanut", color: "#a8763e", emoji: "🥜" },
  { id: "beef", labelKey: "foodBeef", color: "#a8433f", emoji: "🥩" },
  { id: "lamb", labelKey: "foodLamb", color: "#96586a", emoji: "🍖" },
  { id: "salmon", labelKey: "foodSalmon", color: "#e5735a", drawing: "salmon" },
  { id: "cod", labelKey: "foodCod", color: "#6d8a99", drawing: "cod" },
  { id: "kale", labelKey: "foodKale", color: "#2f6b4f", drawing: "kale" },
  { id: "spinach", labelKey: "foodSpinach", color: "#4d7c2f", drawing: "spinach" },
  { id: "quinoa", labelKey: "foodQuinoa", color: "#b59a4a", emoji: "🌾" },
];

export const TEXTURE_OPTIONS: Array<{ id: SolidsTexture; labelKey: TranslationKey }> = [
  { id: "puree", labelKey: "texturePuree" },
  { id: "mashed", labelKey: "textureMashed" },
  { id: "lumpy", labelKey: "textureLumpy" },
  { id: "finger", labelKey: "textureFinger" },
];

export const FEEDING_STYLE_OPTIONS: Array<{ id: FeedingStyle; labelKey: TranslationKey }> = [
  { id: "self", labelKey: "feedingStyleSelf" },
  { id: "fed", labelKey: "feedingStyleFed" },
  { id: "both", labelKey: "feedingStyleBoth" },
];

export type SolidsUnitChoice = "g" | SolidsUnit;

export const UNIT_OPTIONS: Array<{
  id: SolidsUnitChoice;
  labelKey: TranslationKey;
  step: number;
  decimals: boolean;
}> = [
  { id: "g", labelKey: "solidsUnitG", step: 10, decimals: false },
  { id: "ml", labelKey: "solidsUnitMl", step: 10, decimals: false },
  { id: "spoon", labelKey: "solidsUnitSpoon", step: 1, decimals: true },
  { id: "bowl", labelKey: "solidsUnitBowl", step: 0.5, decimals: true },
];

/** Preset tiles A–Z by the label on screen. Chinese labels sort by pinyin. */
export function sortedSolidFoods(t: T, language: string) {
  const collator = new Intl.Collator(language === "zh" ? "zh-CN" : "en");
  return [...SOLID_FOODS].sort((a, b) =>
    collator.compare(t(a.labelKey), t(b.labelKey))
  );
}

/** Typed text that names a preset (English or Chinese) picks that preset. */
export function matchFood(text: string): string {
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();
  const preset = SOLID_FOODS.find(
    (food) =>
      SOLID_FOOD_NAMES[food.id].toLowerCase() === lower ||
      en[food.labelKey].toLowerCase() === lower ||
      zh[food.labelKey] === trimmed
  );
  return preset ? preset.id : trimmed;
}

export interface SolidsDetails {
  foodName?: string;
  foods?: string[];
  amountGrams?: number;
  solidsAmount?: number;
  solidsUnit?: SolidsUnit;
  texture?: SolidsTexture;
  feedingStyle?: FeedingStyle;
}

export function foodLabel(food: string, t: T): string {
  if (!isSolidFoodId(food)) return food;
  const preset = SOLID_FOODS.find((item) => item.id === food);
  return preset ? t(preset.labelKey) : food;
}

/** Food list in the caregiver's language. Older entries only have `foodName`. */
export function solidsFoodsText(
  entry: SolidsDetails,
  t: T,
  language: string
): string {
  if (entry.foods?.length) {
    return entry.foods
      .map((food) => foodLabel(food, t))
      .join(language === "zh" ? "、" : ", ");
  }
  return entry.foodName?.trim() ?? "";
}

export function solidsTitle(entry: SolidsDetails, t: T, language: string): string {
  const foods = solidsFoodsText(entry, t, language);
  return foods ? `${t("solids")} · ${foods}` : t("solids");
}

export function solidsAmountText(entry: SolidsDetails, t: T): string | null {
  if (entry.amountGrams != null && entry.amountGrams > 0) {
    return t("amountGramsCompact", { amount: entry.amountGrams });
  }
  const amount = entry.solidsAmount;
  if (amount == null || amount <= 0 || !entry.solidsUnit) return null;
  return solidsUnitAmountText(amount, entry.solidsUnit, t);
}

export function solidsUnitAmountText(
  amount: number,
  unit: SolidsUnit,
  t: T
): string {
  if (unit === "ml") return t("amountMlCompact", { amount });
  if (unit === "spoon") {
    return t(amount <= 1 ? "solidsSpoonOne" : "solidsSpoonMany", { amount });
  }
  return t(amount <= 1 ? "solidsBowlOne" : "solidsBowlMany", { amount });
}

/** Texture and who did the feeding, when logged. */
export function solidsExtraParts(entry: SolidsDetails, t: T): string[] {
  const texture = TEXTURE_OPTIONS.find((o) => o.id === entry.texture);
  const style = FEEDING_STYLE_OPTIONS.find((o) => o.id === entry.feedingStyle);
  return [texture, style].flatMap((option) =>
    option ? [t(option.labelKey)] : []
  );
}
