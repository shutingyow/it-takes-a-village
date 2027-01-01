"use client";

import { useState } from "react";
import { TodayHeader } from "../TodayHeader";
import {
  HomeCategoryGrid,
  type HomeCategory,
  type HomeTileCategory,
} from "../HomeCategoryGrid";
import { HomeCategoryDetail } from "../HomeCategoryDetail";
import { DueSoonCard } from "../DueSoonCard";
import { GetAppBanner } from "../GetAppBanner";
import { AwayRecapCard } from "../AwayRecapCard";
import type { AwayWindow } from "@/app/lib/awayRecap";
import { Doc, Id } from "@/convex/_generated/dataModel";
import { useLanguage } from "@/app/lib/i18n/LanguageProvider";
import type { KindVisibility } from "@/app/lib/loggedKinds";

interface HomeTabProps {
  secretLink: string;
  selectedCaregiver: string;
  babyName?: string;
  birthDate?: string;
  photoStorageId?: Id<"_storage">;
  timezone?: string;
  lastFeed?: Doc<"feedEntries"> | null;
  lastDiaper?: Doc<"diaperEntries"> | null;
  kindVisibility: KindVisibility;
  /** Gap to recap after being away; null once dismissed or when not away. */
  awayWindow?: AwayWindow | null;
  onDismissAway: () => void;
  onViewAllHistory?: () => void;
  onOpenMilestones?: () => void;
  onOpenSettings?: () => void;
  onQuickLog?: (type: HomeCategory) => void;
}

export function HomeTab({
  secretLink,
  selectedCaregiver,
  babyName,
  birthDate,
  photoStorageId,
  timezone,
  kindVisibility,
  awayWindow,
  onDismissAway,
  onQuickLog,
}: HomeTabProps) {
  const { t } = useLanguage();
  const [category, setCategory] = useState<HomeCategory | null>(null);
  const [showDueDetail, setShowDueDetail] = useState(false);

  const villageFallback =
    !birthDate && babyName ? t("babyVillage", { name: babyName }) : undefined;

  if (showDueDetail) {
    return (
      <DueSoonCard
        secretLink={secretLink}
        selectedCaregiver={selectedCaregiver}
        babyName={babyName}
        kindVisibility={kindVisibility}
        detail
        onBack={() => setShowDueDetail(false)}
        onOpenKind={(kind, mode) => {
          setShowDueDetail(false);
          const categoryId: HomeCategory =
            kind === "sleep" ? "nap" : kind;
          if (mode === "log" && onQuickLog) {
            onQuickLog(categoryId);
            return;
          }
          setCategory(categoryId);
        }}
      />
    );
  }

  if (category) {
    return (
      <HomeCategoryDetail
        category={category}
        secretLink={secretLink}
        selectedCaregiver={selectedCaregiver}
        onBack={() => setCategory(null)}
        onLog={(type) => onQuickLog?.(type)}
      />
    );
  }

  return (
    <div className="flex flex-col min-h-full min-w-0">
      <TodayHeader
        secretLink={secretLink}
        selectedCaregiver={selectedCaregiver}
        babyName={babyName}
        birthDate={birthDate}
        photoStorageId={photoStorageId}
        villageFallback={villageFallback}
      />

      <div className="px-4 pt-2">
        <GetAppBanner compact />
      </div>

      {awayWindow && (
        <AwayRecapCard
          secretLink={secretLink}
          selectedCaregiver={selectedCaregiver}
          awayWindow={awayWindow}
          onDismiss={onDismissAway}
        />
      )}

      <div className="flex-1 flex flex-col min-h-0">
        <HomeCategoryGrid
          secretLink={secretLink}
          selectedCaregiver={selectedCaregiver}
          timezone={timezone}
          kindVisibility={kindVisibility}
          fillHeight
          onSelect={(cat: HomeTileCategory) => setCategory(cat)}
          onQuickLog={
            onQuickLog
              ? (cat: HomeTileCategory) => onQuickLog(cat)
              : undefined
          }
        />
      </div>

      <DueSoonCard
        secretLink={secretLink}
        selectedCaregiver={selectedCaregiver}
        babyName={babyName}
        kindVisibility={kindVisibility}
        onOpenDetail={() => setShowDueDetail(true)}
      />
    </div>
  );
}
