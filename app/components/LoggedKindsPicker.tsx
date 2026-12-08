"use client";

import { useLanguage } from "@/app/lib/i18n/LanguageProvider";
import type { TranslationKey } from "@/app/lib/i18n/en";
import { ALL_LOGGED_KINDS, type LoggedKind } from "@/app/lib/loggedKinds";

const LABEL_KEY: Record<LoggedKind, TranslationKey> = {
  feed: "feed",
  diaper: "diapers",
  sleep: "sleep",
  pump: "pump",
};

interface LoggedKindsPickerProps {
  value: LoggedKind[];
  onChange: (next: LoggedKind[]) => void;
  disabled?: boolean;
}

/** Four checkboxes: what this village logs. Shared by setup and Settings. */
export function LoggedKindsPicker({
  value,
  onChange,
  disabled = false,
}: LoggedKindsPickerProps) {
  const { t } = useLanguage();

  const toggle = (kind: LoggedKind) => {
    onChange(
      value.includes(kind) ? value.filter((k) => k !== kind) : [...value, kind]
    );
  };

  return (
    <div className="space-y-2">
      {ALL_LOGGED_KINDS.map((kind) => {
        const checked = value.includes(kind);
        return (
          <label
            key={kind}
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 cursor-pointer ${
              checked
                ? "border-primary bg-primary/10"
                : "border-border bg-beige-light"
            }`}
          >
            <span className="text-sm font-semibold text-foreground">
              {t(LABEL_KEY[kind])}
            </span>
            <input
              type="checkbox"
              checked={checked}
              disabled={disabled}
              onChange={() => toggle(kind)}
              className="size-4 accent-primary shrink-0"
            />
          </label>
        );
      })}
    </div>
  );
}
