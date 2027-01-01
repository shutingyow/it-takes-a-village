"use client";

import { useState } from "react";
import { cn } from "@/app/lib/utils";
import { useLanguage } from "@/app/lib/i18n/LanguageProvider";
import {
  FEEDING_STYLE_OPTIONS,
  TEXTURE_OPTIONS,
  UNIT_OPTIONS,
  matchFood,
  sortedSolidFoods,
  type FoodDrawingName,
  type SolidsUnitChoice,
} from "@/app/lib/solids";
import {
  MAX_SOLIDS_FOOD_LENGTH,
  SOLIDS_AMOUNT_MAX,
  isSolidFoodId,
  type FeedingStyle,
  type SolidsTexture,
} from "@/convex/lib/solids";

const CUSTOM_COLOR = "#9a7b52";

function FoodDrawing({ name }: { name: FoodDrawingName }) {
  return (
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
      {name === "pumpkin" && (
        <>
          <path d="M11 7.5c0-2 .8-3.6 2.6-4.5l1 1.6c-1.1.6-1.6 1.6-1.6 2.9z" fill="#5f8a3c" />
          <ellipse cx="7.2" cy="14" rx="4.7" ry="6.5" fill="#e8892b" />
          <ellipse cx="16.8" cy="14" rx="4.7" ry="6.5" fill="#e8892b" />
          <ellipse cx="12" cy="14" rx="4.8" ry="7" fill="#f4a23c" />
        </>
      )}
      {name === "yoghurt" && (
        <>
          <path d="M6 11c0-3 2.6-3.6 4-3.2.4-2 2-3.3 3.6-3.8-.3 1.4.2 2.3 1.6 3.1 1.6.9 2.8 1.9 2.8 3.9z" fill="#fdfaf3" stroke="#c9bfa8" strokeWidth="0.9" />
          <path d="M3 11h18c0 5.2-3.6 9-9 9s-9-3.8-9-9z" fill="#7f9fc0" />
        </>
      )}
      {name === "tofu" && (
        <>
          <path d="M12 4l8.5 4L12 12 3.5 8z" fill="#fbf6e4" stroke="#b9ab80" strokeWidth="0.9" strokeLinejoin="round" />
          <path d="M3.5 8L12 12v8l-8.5-4z" fill="#f1e8c9" stroke="#b9ab80" strokeWidth="0.9" strokeLinejoin="round" />
          <path d="M20.5 8L12 12v8l8.5-4z" fill="#e4d8ae" stroke="#b9ab80" strokeWidth="0.9" strokeLinejoin="round" />
        </>
      )}
      {name === "salmon" && (
        <>
          <path d="M2.5 14.5C4 8.5 10 5.5 16 6.5c3.5.6 5.5 2.5 5.5 5 0 4-5 7-11 7-4.5 0-8.5-1.5-8-4z" fill="#f28a6b" stroke="#c9573f" strokeWidth="0.9" strokeLinejoin="round" />
          <path d="M7 9.5c1.8 2 2.4 5 1.6 8M12 7.3c2 2.4 2.6 6.4 1.4 10.8M16.8 7.2c1.6 2 2 5 1 8.2" fill="none" stroke="#fde0d3" strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
      {name === "cod" && (
        <>
          <path d="M2.5 9C7 5.5 15 7 21.5 13c-3 4.5-10 6.5-17 4.5-2-2-3-5.5-2-8.5z" fill="#fbfaf5" stroke="#8fa3ad" strokeWidth="0.9" strokeLinejoin="round" />
          <path d="M4.5 17.5c7 2 14 0 17-4.5-.5 5-5 8-10 7.5-3-.3-5.5-1.2-7-3z" fill="#8fa3ad" />
          <path d="M7 8.5l3 3.8-2.5 4.2M11.5 8.8l3 3.6-2.5 4.4M15.5 10.5l2 2.4-1.8 3" fill="none" stroke="#b9c6cc" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {name === "kale" && (
        <>
          <path d="M12 2.5c1.8-.3 2.9.8 3 2.2 1.9-.3 3.3 1.1 2.8 2.9 1.9.4 2.5 2.3 1.3 3.6 1.4 1.2 1 3.3-.8 3.8.4 1.9-1.3 3.3-3 2.7-.5 1.2-1.9 1.7-3.3 1-1.4.7-2.8.2-3.3-1-1.7.6-3.4-.8-3-2.7-1.8-.5-2.2-2.6-.8-3.8-1.2-1.3-.6-3.2 1.3-3.6-.5-1.8.9-3.2 2.8-2.9.1-1.4 1.2-2.5 3-2.2z" fill="#3d7a5c" />
          <path d="M12 22V6M12 11L8.5 8.5M12 13l3.8-3M12 16l-3.5-2.5M12 17l3-2" fill="none" stroke="#b7d6a8" strokeWidth="1.1" strokeLinecap="round" />
        </>
      )}
      {name === "spinach" && (
        <>
          <path d="M12 2c4.5 2.5 7 6 7 9.8 0 4-3 6.7-7 6.7s-7-2.7-7-6.7C5 8 7.5 4.5 12 2z" fill="#5c9a35" />
          <path d="M12 22V6M12 11L8.8 8.8M12 13.5l3.5-2.5" fill="none" stroke="#c9e5a5" strokeWidth="1.1" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

function FoodTile({
  label,
  color,
  selected,
  onClick,
  children,
}: {
  label: string;
  color: string;
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "relative min-w-0 min-h-[4.5rem] rounded-2xl border-2 px-1 py-2 flex flex-col items-center justify-center gap-1 touch-manipulation transition-colors",
        selected ? "font-semibold" : "border-transparent"
      )}
      style={{
        backgroundColor: `color-mix(in srgb, ${color} ${selected ? 30 : 11}%, var(--surface))`,
        borderColor: selected ? color : undefined,
      }}
    >
      {selected && (
        <span
          className="absolute top-1 right-1 size-4 rounded-full flex items-center justify-center text-[10px] leading-none text-white"
          style={{ backgroundColor: color }}
          aria-hidden
        >
          ✓
        </span>
      )}
      <span className="h-7 flex items-center justify-center text-2xl leading-none" aria-hidden>
        {children}
      </span>
      <span className="max-w-full text-[11px] leading-tight text-center text-foreground break-words">
        {label}
      </span>
    </button>
  );
}

function ChoiceButton({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "min-w-0 min-h-11 rounded-xl border px-1.5 py-2 text-sm font-medium leading-tight touch-manipulation transition-colors",
        selected ? "btn-option-selected" : "btn-option-default"
      )}
    >
      {label}
    </button>
  );
}

interface SolidsFieldsProps {
  foods: string[];
  onFoodsChange: (next: string[]) => void;
  /** Text typed under "Something else" that has not been added yet. */
  foodDraft: string;
  onFoodDraftChange: (next: string) => void;
  amount: string;
  onAmountChange: (next: string) => void;
  unit: SolidsUnitChoice;
  onUnitChange: (next: SolidsUnitChoice) => void;
  texture: SolidsTexture | undefined;
  onTextureChange: (next: SolidsTexture | undefined) => void;
  feedingStyle: FeedingStyle | undefined;
  onFeedingStyleChange: (next: FeedingStyle | undefined) => void;
}

export function SolidsFields({
  foods,
  onFoodsChange,
  foodDraft,
  onFoodDraftChange,
  amount,
  onAmountChange,
  unit,
  onUnitChange,
  texture,
  onTextureChange,
  feedingStyle,
  onFeedingStyleChange,
}: SolidsFieldsProps) {
  const { t, language } = useLanguage();
  // Own-word foods stay on the grid after being unticked, so a slip is easy to undo.
  const [ownFoods, setOwnFoods] = useState(() =>
    foods.filter((food) => !isSolidFoodId(food))
  );

  const unitOption = UNIT_OPTIONS.find((o) => o.id === unit) ?? UNIT_OPTIONS[0];

  const toggleFood = (food: string) => {
    onFoodsChange(
      foods.includes(food) ? foods.filter((f) => f !== food) : [...foods, food]
    );
  };

  const addDraft = () => {
    if (!foodDraft.trim()) return;
    const food = matchFood(foodDraft);
    const existing = [...foods, ...ownFoods].find(
      (f) => f.toLowerCase() === food.toLowerCase()
    );
    const value = existing ?? food;
    if (!isSolidFoodId(value) && !ownFoods.includes(value)) {
      setOwnFoods([...ownFoods, value]);
    }
    if (!foods.includes(value)) onFoodsChange([...foods, value]);
    onFoodDraftChange("");
  };

  const setAmountText = (raw: string) => {
    let next = raw.replace(",", ".").replace(unitOption.decimals ? /[^\d.]/g : /\D/g, "");
    const [whole, ...rest] = next.split(".");
    if (rest.length > 0) next = `${whole}.${rest.join("").slice(0, 1)}`;
    if (Number(next) > SOLIDS_AMOUNT_MAX[unit]) next = String(SOLIDS_AMOUNT_MAX[unit]);
    onAmountChange(next);
  };

  const stepAmount = (direction: 1 | -1) => {
    const current = Number(amount) || 0;
    const next = Math.round((current + direction * unitOption.step) * 10) / 10;
    onAmountChange(
      next <= 0 ? "" : String(Math.min(SOLIDS_AMOUNT_MAX[unit], next))
    );
  };

  const pickUnit = (next: SolidsUnitChoice) => {
    onUnitChange(next);
    if (!amount) return;
    const option = UNIT_OPTIONS.find((o) => o.id === next);
    let value = Math.min(SOLIDS_AMOUNT_MAX[next], Number(amount) || 0);
    if (!option?.decimals) value = Math.round(value);
    onAmountChange(value > 0 ? String(value) : "");
  };

  return (
    <>
      <div>
        <p className="label-field mb-0.5">{t("solidsFoodLabel")}</p>
        <p className="text-xs text-muted mb-2">{t("solidsFoodHint")}</p>
        <div className="grid grid-cols-4 gap-1.5">
          {sortedSolidFoods(t, language).map((food) => (
            <FoodTile
              key={food.id}
              label={t(food.labelKey)}
              color={food.color}
              selected={foods.includes(food.id)}
              onClick={() => toggleFood(food.id)}
            >
              {"emoji" in food ? food.emoji : <FoodDrawing name={food.drawing} />}
            </FoodTile>
          ))}
          {ownFoods.map((food) => (
            <FoodTile
              key={food}
              label={food}
              color={CUSTOM_COLOR}
              selected={foods.includes(food)}
              onClick={() => toggleFood(food)}
            >
              🍽️
            </FoodTile>
          ))}
        </div>

        <label htmlFor="solids-food-other" className="label-field mt-3">
          {t("solidsFoodOtherLabel")}
        </label>
        <div className="flex gap-2 min-w-0">
          <input
            id="solids-food-other"
            type="text"
            value={foodDraft}
            onChange={(e) => onFoodDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              addDraft();
            }}
            maxLength={MAX_SOLIDS_FOOD_LENGTH}
            placeholder={t("solidsFoodPlaceholder")}
            className="input-field flex-1"
            autoComplete="off"
            enterKeyHint="done"
          />
          <button
            type="button"
            onClick={addDraft}
            disabled={!foodDraft.trim()}
            className="shrink-0 px-4 rounded-xl border border-border bg-surface text-sm font-semibold text-primary disabled:opacity-50 touch-manipulation"
          >
            {t("solidsFoodAdd")}
          </button>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <label htmlFor="solids-amount" className="label-field mb-0">
            {t("solidsAmountOptional")}
          </label>
          {amount && (
            <button
              type="button"
              onClick={() => onAmountChange("")}
              className="min-h-8 px-2 text-xs font-semibold text-terracotta touch-manipulation"
            >
              {t("clearDuration")}
            </button>
          )}
        </div>
        <div className="grid grid-cols-4 gap-1.5 mb-2">
          {UNIT_OPTIONS.map((option) => (
            <ChoiceButton
              key={option.id}
              label={t(option.labelKey)}
              selected={unit === option.id}
              onClick={() => pickUnit(option.id)}
            />
          ))}
        </div>
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => stepAmount(-1)}
            aria-label="−"
            className="size-11 shrink-0 rounded-xl bg-beige-light text-foreground font-semibold touch-manipulation"
          >
            −
          </button>
          <input
            id="solids-amount"
            type="text"
            inputMode={unitOption.decimals ? "decimal" : "numeric"}
            autoComplete="off"
            placeholder="—"
            value={amount}
            onChange={(e) => setAmountText(e.target.value)}
            className="input-field flex-1 text-center text-lg font-semibold tabular-nums"
          />
          <button
            type="button"
            onClick={() => stepAmount(1)}
            aria-label="+"
            className="size-11 shrink-0 rounded-xl bg-beige-light text-foreground font-semibold touch-manipulation"
          >
            +
          </button>
        </div>
      </div>

      <div>
        <p className="label-field">{t("solidsTextureLabel")}</p>
        <div className="grid grid-cols-2 gap-1.5">
          {TEXTURE_OPTIONS.map((option) => (
            <ChoiceButton
              key={option.id}
              label={t(option.labelKey)}
              selected={texture === option.id}
              onClick={() =>
                onTextureChange(texture === option.id ? undefined : option.id)
              }
            />
          ))}
        </div>
      </div>

      <div>
        <p className="label-field">{t("solidsStyleLabel")}</p>
        <div className="grid grid-cols-3 gap-1.5">
          {FEEDING_STYLE_OPTIONS.map((option) => (
            <ChoiceButton
              key={option.id}
              label={t(option.labelKey)}
              selected={feedingStyle === option.id}
              onClick={() =>
                onFeedingStyleChange(
                  feedingStyle === option.id ? undefined : option.id
                )
              }
            />
          ))}
        </div>
      </div>
    </>
  );
}
