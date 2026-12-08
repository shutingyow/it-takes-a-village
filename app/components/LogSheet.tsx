"use client";

import { useLanguage } from "@/app/lib/i18n/LanguageProvider";
import { BottomSheet } from "./ui/BottomSheet";
import type { KindVisibility } from "@/app/lib/loggedKinds";
import { ActivityIcon, type ActivityType } from "./icons";

type LogType = "feed" | "diaper" | "pump" | "nap";

interface LogSheetProps {
  onSelect: (type: LogType) => void;
  onClose: () => void;
  /** Kinds the village does not log are hidden. */
  kindVisibility: KindVisibility;
}

export function LogSheet({
  onSelect,
  onClose,
  kindVisibility,
}: LogSheetProps) {
  const { t } = useLanguage();

  const actions: {
    type: LogType;
    label: string;
    bg: string;
    text: string;
    icon: ActivityType;
  }[] = [
    ...(kindVisibility.feed
      ? [
          {
            type: "feed" as const,
            label: t("feed"),
            bg: "bg-[#fde8e8]",
            text: "text-[#b42318]",
            icon: "feed" as ActivityType,
          },
        ]
      : []),
    ...(kindVisibility.diaper
      ? [
          {
            type: "diaper" as const,
            label: t("diaper"),
            bg: "bg-[#fff6d6]",
            text: "text-[#8a6a00]",
            icon: "diaper" as ActivityType,
          },
        ]
      : []),
    ...(kindVisibility.pump
      ? [
          {
            type: "pump" as const,
            label: t("pump"),
            bg: "bg-[#e3f2fc]",
            text: "text-[#1769a8]",
            icon: "pump" as ActivityType,
          },
        ]
      : []),
    ...(kindVisibility.sleep
      ? [
          {
            type: "nap" as const,
            label: t("sleep"),
            bg: "bg-[#e6f6ec]",
            text: "text-[#1f7a45]",
            icon: "nap" as ActivityType,
          },
        ]
      : []),
  ];

  return (
    <BottomSheet title={t("logActivity")} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3 pt-2 min-w-0">
        {actions.map((action) => (
          <button
            key={action.type}
            type="button"
            onClick={() => onSelect(action.type)}
            className={`${action.bg} ${action.text} rounded-2xl p-4 flex flex-col items-center gap-2.5 active:scale-[0.98] transition-transform min-w-0`}
          >
            <div className="w-11 h-11 rounded-full bg-white flex items-center justify-center shadow-sm">
              <ActivityIcon
                type={action.icon}
                size={22}
                strokeWidth={2.25}
                className={action.text}
              />
            </div>
            <span className="text-sm font-semibold text-center leading-tight">
              {action.label}
            </span>
          </button>
        ))}
      </div>
    </BottomSheet>
  );
}
