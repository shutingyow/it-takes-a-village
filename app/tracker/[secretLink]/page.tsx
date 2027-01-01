"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Suspense, use, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  logDeepLinkToModal,
  parseLogQueryParam,
} from "@/app/lib/liveActivityDeepLink";
import { CaregiverLockScreen } from "@/app/components/CaregiverLockScreen";
import { LockedCaregiverBadge } from "@/app/components/LockedCaregiverBadge";
import { HomeTab } from "@/app/components/tabs/HomeTab";
import { InsightsTab } from "@/app/components/tabs/InsightsTab";
import {
  ProfileTab,
  type ProfileView,
} from "@/app/components/tabs/ProfileTab";
import { SettingsTab } from "@/app/components/tabs/SettingsTab";
import { SupplyAlertsBanner } from "@/app/components/SupplyAlertsBanner";
import { LogSheet } from "@/app/components/LogSheet";
import {
  TrackerBottomNav,
  type TrackerTab,
} from "@/app/components/TrackerBottomNav";
import { FeedModal } from "@/app/components/modals/FeedModal";
import { DiaperModal } from "@/app/components/modals/DiaperModal";
import { PumpModal } from "@/app/components/modals/PumpModal";
import { ActivityModal } from "@/app/components/modals/ActivityModal";
import { SleepModal } from "@/app/components/modals/SleepModal";
import { MomentModal } from "@/app/components/modals/MomentModal";
import { IconLink } from "@/app/components/icons";
import {
  clearLastVisitedTracker,
  clearLockedCaregiver,
  getLockedCaregiver,
  getLastVisitedTracker,
  getSavedInviteToken,
  ownerLoggingCaregivers,
  setLockedCaregiver as saveLockedCaregiver,
  saveLastVisitedTracker,
  trackerPath,
  type CaregiverInfo,
} from "@/app/lib/trackerStorage";
import { useLanguage } from "@/app/lib/i18n/LanguageProvider";
import { ReminderScheduler } from "@/app/components/ReminderScheduler";
import { FeedTimerBanner } from "@/app/components/FeedTimerBanner";
import { PumpTimerBanner } from "@/app/components/PumpTimerBanner";
import { isFeedTimerRecording } from "@/app/lib/feedTimer";
import { isPumpTimerRecording } from "@/app/lib/pumpTimer";
import { useSyncActiveFeedSession } from "@/app/lib/useSyncActiveFeedSession";
import { useAppShell } from "@/app/lib/appShell";
import { resolveKindVisibility } from "@/app/lib/loggedKinds";
import { useMarkAppReady } from "@/app/lib/appReady";
import { useAwayRecap } from "@/app/lib/awayRecap";
import { BootBlank } from "@/app/components/BootBlank";

type LogType = "feed" | "diaper" | "pump" | "activity" | "nap" | "moment";

export default function TrackerPage({
  params,
}: {
  params: Promise<{ secretLink: string }>;
}) {
  return (
    <Suspense
      fallback={<BootBlank />}
    >
      <TrackerPageInner params={params} />
    </Suspense>
  );
}

function TrackerPageInner({
  params,
}: {
  params: Promise<{ secretLink: string }>;
}) {
  const { secretLink } = use(params);
  const { t } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const appShell = useAppShell();
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const [activeTab, setActiveTab] = useState<TrackerTab>("home");
  /** Bump to remount a tab and clear nested sub-views (re-tap home behavior). */
  const [tabRootKeys, setTabRootKeys] = useState({
    home: 0,
    today: 0,
    weekly: 0,
    profile: 0,
    settings: 0,
  });
  const [profileOpenView, setProfileOpenView] = useState<ProfileView | null>(
    null
  );
  const mainRef = useRef<HTMLElement>(null);
  const [showLogSheet, setShowLogSheet] = useState(false);
  const [activeLogModal, setActiveLogModal] = useState<LogType | null>(null);
  const consumedLogQuery = useRef<string | null>(null);
  const [lockedCaregiver, setLockedCaregiver] = useState<string | null>(null);
  const [needsPick, setNeedsPick] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimMessage, setClaimMessage] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  /** Extra main scroll padding so What's due clears the session timer banner. */
  const [sessionTimerBannerActive, setSessionTimerBannerActive] =
    useState(false);

  const ensureMigrated = useMutation(api.trackers.ensureMigrated);
  const claimTracker = useMutation(api.trackers.claim);
  const inviteFromUrl =
    searchParams.get("invite")?.trim() ||
    searchParams.get("cg")?.trim() ||
    null;
  const inviteToken =
    inviteFromUrl || getSavedInviteToken(secretLink) || undefined;
  // Gate getBySecret only for a fresh URL invite that isn't stored yet.
  // Owners / returning caregivers must not wait on ensureMigrated.
  const [inviteReady, setInviteReady] = useState(() => {
    if (!inviteFromUrl) return true;
    return inviteFromUrl === getSavedInviteToken(secretLink);
  });
  useEffect(() => {
    let cancelled = false;
    const needsGate =
      Boolean(inviteFromUrl) &&
      inviteFromUrl !== getSavedInviteToken(secretLink);
    if (!needsGate) setInviteReady(true);
    else setInviteReady(false);
    void ensureMigrated({ secretLink })
      .then(() => {
        if (!cancelled) setInviteReady(true);
      })
      .catch(() => {
        if (!cancelled) setInviteReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [secretLink, ensureMigrated, inviteFromUrl]);
  // Wait for ConvexAuth so viewerIsOwner is correct on first hydrate (owners
  // must never flash / stick on "personal invite required").
  const tracker = useQuery(
    api.trackers.getBySecret,
    inviteReady && !authLoading ? { secretLink, inviteToken } : "skip"
  );
  const myVillages = useQuery(
    api.trackers.listMine,
    isAuthenticated ? {} : "skip"
  );
  const lastFeed = useQuery(
    api.feedEntries.getLast,
    tracker && lockedCaregiver
      ? { secretLink, actingCaregiverName: lockedCaregiver }
      : "skip"
  );
  const lastDiaper = useQuery(
    api.diaperEntries.getLast,
    tracker && lockedCaregiver
      ? { secretLink, actingCaregiverName: lockedCaregiver }
      : "skip"
  );
  const activeAlerts = useQuery(
    api.supplyAlerts.getActive,
    tracker && lockedCaregiver
      ? { secretLink, actingCaregiverName: lockedCaregiver }
      : "skip"
  );

  useEffect(() => {
    // Don't pin a foreign village as "last visited" for signed-in parents who
    // already own a village — that recreates the Who-are-you loop after launch.
    // Caregivers (signed-in or not) with no owned villages should keep the pin
    // so home can reopen with their personal invite.
    if (!tracker) return;
    if (
      isAuthenticated &&
      !tracker.viewerIsOwner &&
      tracker.ownerUserId !== undefined &&
      myVillages !== undefined &&
      myVillages.length > 0
    ) {
      return;
    }
    // Wait until we know whether they own villages before deciding.
    if (
      isAuthenticated &&
      !tracker.viewerIsOwner &&
      tracker.ownerUserId !== undefined &&
      myVillages === undefined
    ) {
      return;
    }
    const resolvedInvite =
      inviteToken ?? getSavedInviteToken(secretLink) ?? undefined;
    // Bare village secret for a non-owner → do not pin (home ↔ invite loop).
    if (!tracker.viewerIsOwner && !resolvedInvite) {
      const last = getLastVisitedTracker();
      if (last?.secretLink === secretLink && !last.inviteToken) {
        clearLastVisitedTracker();
      }
      return;
    }
    saveLastVisitedTracker(secretLink, tracker.babyName, resolvedInvite);
  }, [secretLink, tracker, isAuthenticated, myVillages, inviteToken]);

  useEffect(() => {
    setHydrated(false);
  }, [secretLink]);

  // listMine as defense-in-depth if getBySecret ever lags ownerUserId.
  const ownsThisVillage =
    Boolean(tracker?.viewerIsOwner) ||
    Boolean(myVillages?.some((v) => v.secretLink === secretLink));

  useEffect(() => {
    // Still waiting for Convex / auth — keep loading spinner.
    if (authLoading || tracker === undefined) return;
    // Authenticated: wait for listMine before locking non-owner/invite paths so
    // owners never hydrate into needsPersonalInvite.
    if (isAuthenticated && myVillages === undefined) return;
    // Missing / invalid secret: mark hydrated so "not found" can render.
    // Depend on `tracker` itself — `tracker?._id` stays undefined for both
    // undefined and null, so the effect would never re-run on "not found".
    if (tracker === null) {
      setLockedCaregiver(null);
      setNeedsPick(false);
      setHydrated(true);
      return;
    }

    const isOwner =
      tracker.viewerIsOwner ||
      Boolean(myVillages?.some((v) => v.secretLink === secretLink));
    const invitedName = tracker.inviteCaregiverName;
    // Personal invite → lock to that caregiver only (no picker).
    if (invitedName && !isOwner) {
      setLockedCaregiver(invitedName);
      saveLockedCaregiver(secretLink, invitedName, inviteToken);
      saveLastVisitedTracker(secretLink, tracker.babyName, inviteToken);
      setNeedsPick(false);
      setHydrated(true);
      return;
    }

    const saved = getLockedCaregiver(secretLink);
    // SSO owner → admin logging identity only (not the full caregiver list).
    const selectable = isOwner
      ? ownerLoggingCaregivers(tracker.caregivers)
      : [];
    const validNames = selectable.map((c) => c.name);
    // Owner with a single admin name: skip the pick screen entirely.
    if (isOwner && selectable.length === 1 && selectable[0]) {
      const only = selectable[0].name;
      setLockedCaregiver(only);
      saveLockedCaregiver(secretLink, only);
      setNeedsPick(false);
      setHydrated(true);
      return;
    }
    if (isOwner && saved && validNames.includes(saved)) {
      setLockedCaregiver(saved);
      setNeedsPick(false);
    } else if (isOwner) {
      if (saved) clearLockedCaregiver(secretLink);
      setLockedCaregiver(null);
      setNeedsPick(true);
    } else {
      // Guest without a valid personal invite — block the old shared picker.
      if (saved) clearLockedCaregiver(secretLink);
      setLockedCaregiver(null);
      setNeedsPick(true);
      // Bare pin would send "Go to home" straight back here.
      const last = getLastVisitedTracker();
      if (last?.secretLink === secretLink && !inviteToken) {
        clearLastVisitedTracker();
      }
    }
    setHydrated(true);
  }, [
    secretLink,
    tracker,
    inviteToken,
    authLoading,
    isAuthenticated,
    myVillages,
  ]);

  useEffect(() => {
    if (activeTab !== "profile") setProfileOpenView(null);
  }, [activeTab]);

  // Live Activity / Dynamic Island tap → `?log=feed|pump|sleep` (or nap).
  // Wait until caregiver is locked so the modal can submit.
  useEffect(() => {
    if (!lockedCaregiver) return;
    const path = parseLogQueryParam(searchParams);
    if (!path) {
      consumedLogQuery.current = null;
      return;
    }
    const token = `${secretLink}:${path}`;
    if (consumedLogQuery.current === token) return;
    consumedLogQuery.current = token;
    setShowLogSheet(false);
    setActiveLogModal(logDeepLinkToModal(path));
    router.replace(trackerPath(secretLink, inviteToken), { scroll: false });
  }, [lockedCaregiver, searchParams, secretLink, router, inviteToken]);

  useEffect(() => {
    const refresh = () => {
      const feedVisible =
        isFeedTimerRecording(secretLink) && activeLogModal !== "feed";
      const pumpVisible =
        isPumpTimerRecording(secretLink) && activeLogModal !== "pump";
      setSessionTimerBannerActive(feedVisible || pumpVisible);
    };
    refresh();
    window.addEventListener("feedTimerChanged", refresh);
    window.addEventListener("pumpTimerChanged", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("feedTimerChanged", refresh);
      window.removeEventListener("pumpTimerChanged", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [secretLink, activeLogModal]);

  // Always land at the top when switching tabs (shared scroll container).
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [activeTab]);

  // Signed in on someone else's link → go to your village (or home if several).
  // Caregivers with no owned villages stay on the shared / invite link.
  useEffect(() => {
    if (authLoading || !isAuthenticated || !tracker || ownsThisVillage) return;
    if (tracker.ownerUserId === undefined) return; // claimable — stay
    if (myVillages === undefined) return; // still loading
    if (myVillages.length === 0) return;
    const mine =
      myVillages.find((v) => v.secretLink === secretLink) ?? myVillages[0]!;
    if (mine.secretLink === secretLink) return;
    router.replace(`/tracker/${mine.secretLink}`);
  }, [
    authLoading,
    isAuthenticated,
    tracker,
    ownsThisVillage,
    myVillages,
    secretLink,
    router,
  ]);

  const handleGoHome = () => {
    // Prevent home → lastVisited → personal-invite bounce for bare secrets.
    if (!ownsThisVillage && !inviteToken) {
      clearLastVisitedTracker();
    } else {
      const last = getLastVisitedTracker();
      if (last?.secretLink === secretLink && !last.inviteToken && !inviteToken) {
        clearLastVisitedTracker();
      }
    }
    router.replace("/");
  };

  const handleViewAllHistory = () => {
    setProfileOpenView("history");
    setActiveTab("profile");
  };

  const handleOpenMilestones = () => {
    setProfileOpenView("milestones");
    setActiveTab("profile");
  };

  const handleOpenSettings = () => {
    setActiveTab("settings");
  };

  const handleQuickLog = (type: LogType) => {
    setActiveLogModal(type);
  };

  const handleConfirmCaregiver = (name: string) => {
    setLockedCaregiver(name);
    saveLockedCaregiver(secretLink, name, inviteToken);
    setNeedsPick(false);
  };

  const handleClaimVillage = async () => {
    setClaiming(true);
    setClaimError(null);
    setClaimMessage(null);
    try {
      await claimTracker({ secretLink });
      setClaimMessage(t("claimVillageDone"));
    } catch (err) {
      setClaimError(
        err instanceof Error ? err.message : "Failed to add village"
      );
    } finally {
      setClaiming(false);
    }
  };

  const canClaim =
    isAuthenticated &&
    tracker != null &&
    tracker.ownerUserId === undefined &&
    !ownsThisVillage;

  const handleLogSelect = (type: LogType) => {
    setShowLogSheet(false);
    setActiveLogModal(type);
  };

  const resetTabRoot = (tab: Exclude<TrackerTab, "log">) => {
    setTabRootKeys((prev) => ({ ...prev, [tab]: prev[tab] + 1 }));
    if (tab === "profile") setProfileOpenView(null);
    mainRef.current?.scrollTo({ top: 0, behavior: "auto" });
  };

  const handleTabChange = (tab: TrackerTab) => {
    if (tab === "log") {
      setShowLogSheet(true);
      return;
    }
    // Re-tap active tab → return to that tab's root (clear nested views).
    // Switching tabs also remounts via conditional render; bump key so a
    // same-tab return always lands on root even if React reuses state.
    if (tab === activeTab) {
      resetTabRoot(tab);
      return;
    }
    resetTabRoot(tab);
    setActiveTab(tab);
  };

  const isBooting = authLoading || tracker === undefined || !hydrated;
  // Splash stays up (native) until this screen has real content to show.
  useMarkAppReady(!isBooting);

  // Tracked here, not in HomeTab, so time spent on other tabs counts as looking.
  const { awayWindow, dismiss: dismissAway } = useAwayRecap(
    secretLink,
    !isBooting && tracker && !needsPick ? lockedCaregiver : null
  );

  const kindVisibility = resolveKindVisibility(
    tracker?.loggedKinds,
    tracker?.pumpSchedule?.enabled
  );

  const lockedInfo: CaregiverInfo | undefined = tracker?.caregivers.find(
    (c) => c.name === lockedCaregiver
  );
  // Only once this village's caregiver is confirmed (it queries the session).
  useSyncActiveFeedSession(
    secretLink,
    !isBooting && lockedInfo ? lockedCaregiver : null
  );

  if (isBooting) {
    return <BootBlank />;
  }

  if (tracker === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="text-center bg-surface rounded-2xl p-8 card-shadow max-w-sm border border-border">
          <div className="w-12 h-12 rounded-xl bg-beige-light flex items-center justify-center mx-auto mb-4 text-accent-diaper">
            <IconLink size={24} />
          </div>
          <h1 className="text-xl font-bold text-foreground mb-2">
            {t("trackerNotFound")}
          </h1>
          <p className="text-muted text-sm">{t("invalidLink")}</p>
        </div>
      </div>
    );
  }

  const claimBanner =
    canClaim && !claimMessage ? (
      <div className="mx-4 mt-2 mb-1 rounded-xl border border-border bg-surface px-4 py-3 space-y-2 card-shadow shrink-0">
        <p className="text-sm text-foreground">{t("claimVillageHint")}</p>
        {claimError && (
          <p className="text-sm text-red-600" role="alert">
            {claimError}
          </p>
        )}
        <button
          type="button"
          onClick={() => void handleClaimVillage()}
          disabled={claiming}
          className="btn-primary w-full"
        >
          {claiming ? t("claimingVillage") : t("claimVillage")}
        </button>
      </div>
    ) : claimMessage ? (
      <div className="mx-4 mt-2 mb-1 rounded-xl border border-border bg-primary-light/40 px-4 py-2 shrink-0">
        <p className="text-sm text-foreground font-medium">{claimMessage}</p>
      </div>
    ) : null;

  if (needsPick || !lockedCaregiver || !lockedInfo) {
    const ownedVillagesLoading = isAuthenticated && myVillages === undefined;
    const ownedVillages =
      myVillages
        ?.filter((v) => v.secretLink !== secretLink)
        .map((v) => ({
          secretLink: v.secretLink,
          babyName: v.babyName,
        })) ?? [];

    return (
      <div className="min-h-screen flex flex-col bg-background safe-top">
        <CaregiverLockScreen
          caregivers={tracker.caregivers}
          viewerIsOwner={ownsThisVillage}
          inviteCaregiverName={tracker.inviteCaregiverName}
          needsPersonalInvite={
            !ownsThisVillage && !tracker.inviteCaregiverName
          }
          canClaim={canClaim}
          claiming={claiming}
          claimError={claimError}
          onClaim={() => void handleClaimVillage()}
          onConfirm={handleConfirmCaregiver}
          ownedVillages={ownedVillages}
          ownedVillagesLoading={ownedVillagesLoading}
          onOpenOwnedVillage={(link) => router.replace(`/tracker/${link}`)}
          onGoHome={handleGoHome}
        />
      </div>
    );
  }

  return (
    <div className="relative h-dvh max-h-dvh flex flex-col tracker-shell app-shell overflow-hidden safe-top bg-background">
      {/* Brand line only in browser tabs — native/PWA already has the app name */}
      {!appShell && (
        <header className="px-4 pt-1 pb-0.5 shrink-0">
          <p className="text-[11px] font-medium text-muted/80 tracking-tight truncate">
            {t("appName")}
          </p>
        </header>
      )}

      {claimBanner}

      {activeTab !== "home" && (
        <header className="px-4 pt-1.5 pb-2 shrink-0">
          <h1 className="text-[1.5rem] font-bold text-foreground tracking-tight truncate leading-tight">
            {activeTab === "today" && t("tabToday")}
            {activeTab === "weekly" && t("tabWeekly")}
            {activeTab === "profile" && t("tabProfile")}
            {activeTab === "settings" && t("tabSettings")}
          </h1>
        </header>
      )}

      <LockedCaregiverBadge
        caregiver={lockedInfo}
        onOpenSettings={handleOpenSettings}
      />

      {activeAlerts && activeAlerts.length > 0 && (
        <SupplyAlertsBanner
          secretLink={secretLink}
          selectedCaregiver={lockedCaregiver}
          alerts={activeAlerts}
        />
      )}

      <main
        ref={mainRef}
        className={
          // tracker-main: while the iOS keyboard is open, globals.css drops the
          // tab-bar padding (tab bar + timer chip are hidden) so forms can scroll.
          "tracker-main " +
          (sessionTimerBannerActive
            ? // Tab bar (~4.75rem) + session banner stack slot (~4.25rem)
              "flex-1 min-h-0 min-w-0 overflow-x-clip overflow-y-auto overscroll-y-contain pb-[calc(9rem+env(safe-area-inset-bottom,0px))]"
            : "flex-1 min-h-0 min-w-0 overflow-x-clip overflow-y-auto overscroll-y-contain pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))]")
        }
      >
        {activeTab === "home" && (
          <HomeTab
            key={tabRootKeys.home}
            secretLink={secretLink}
            selectedCaregiver={lockedCaregiver}
            babyName={tracker.babyName}
            birthDate={tracker.birthDate}
            photoStorageId={tracker.photoStorageId}
            timezone={tracker.timezone}
            lastFeed={lastFeed}
            lastDiaper={lastDiaper}
            kindVisibility={kindVisibility}
            awayWindow={awayWindow}
            onDismissAway={dismissAway}
            onViewAllHistory={handleViewAllHistory}
            onOpenMilestones={handleOpenMilestones}
            onOpenSettings={handleOpenSettings}
            onQuickLog={handleQuickLog}
          />
        )}
        <ReminderScheduler
          selectedCaregiver={lockedCaregiver}
          secretLink={secretLink}
          babyName={tracker.babyName}
          feedIntervalHours={tracker.feedIntervalHours}
          notifyBeforeMinutes={tracker.notifyBeforeMinutes}
          feedRemindersEnabled={tracker.feedRemindersEnabled}
          wakeWindowMinutes={tracker.wakeWindowMinutes}
          napRemindersEnabled={tracker.napRemindersEnabled}
          reminderMode={tracker.reminderMode}
          reminderSchedule={tracker.reminderSchedule}
          pumpSchedule={tracker.pumpSchedule}
          timezone={tracker.timezone}
        />
        {activeTab === "today" && (
          <InsightsTab
            key={tabRootKeys.today}
            babyName={tracker.babyName}
            birthDate={tracker.birthDate}
            secretLink={secretLink}
            selectedCaregiver={lockedCaregiver}
            timezone={tracker.timezone}
            canEditBirthDate={ownsThisVillage}
            range="daily"
          />
        )}
        {activeTab === "weekly" && (
          <InsightsTab
            key={tabRootKeys.weekly}
            babyName={tracker.babyName}
            birthDate={tracker.birthDate}
            secretLink={secretLink}
            selectedCaregiver={lockedCaregiver}
            timezone={tracker.timezone}
            canEditBirthDate={ownsThisVillage}
            range="weekly"
          />
        )}
        {activeTab === "profile" && (
          <ProfileTab
            key={tabRootKeys.profile}
            secretLink={secretLink}
            selectedCaregiver={lockedCaregiver}
            openView={profileOpenView}
            birthDate={tracker.birthDate}
            sex={tracker.sex}
            viewerIsOwner={ownsThisVillage}
          />
        )}
        {activeTab === "settings" && (
          <SettingsTab
            key={tabRootKeys.settings}
            secretLink={secretLink}
            selectedCaregiver={lockedCaregiver}
            caregivers={tracker.caregivers}
            babyName={tracker.babyName}
            timezone={tracker.timezone}
            feedIntervalHours={tracker.feedIntervalHours}
            nightFeedIntervalEnabled={tracker.nightFeedIntervalEnabled}
            nightFeedIntervalHours={tracker.nightFeedIntervalHours}
            nightFeedWindowStart={tracker.nightFeedWindowStart}
            nightFeedWindowEnd={tracker.nightFeedWindowEnd}
            notifyBeforeMinutes={tracker.notifyBeforeMinutes}
            feedRemindersEnabled={tracker.feedRemindersEnabled}
            wakeWindowMinutes={tracker.wakeWindowMinutes}
            napRemindersEnabled={tracker.napRemindersEnabled}
            reminderMode={tracker.reminderMode}
            reminderSchedule={tracker.reminderSchedule}
            pumpSchedule={tracker.pumpSchedule}
            loggedKinds={tracker.loggedKinds}
            viewerIsOwner={ownsThisVillage}
            onScrollToTop={() =>
              mainRef.current?.scrollTo({ top: 0, behavior: "auto" })
            }
          />
        )}
      </main>

      <TrackerBottomNav
        activeTab={activeTab}
        onTabChange={handleTabChange}
        onLogPress={() => setShowLogSheet(true)}
      />

      <FeedTimerBanner
        secretLink={secretLink}
        hidden={activeLogModal === "feed"}
        onOpen={() => {
          setShowLogSheet(false);
          setActiveLogModal("feed");
        }}
      />
      <PumpTimerBanner
        secretLink={secretLink}
        hidden={activeLogModal === "pump"}
        onOpen={() => {
          setShowLogSheet(false);
          setActiveLogModal("pump");
        }}
      />

      {showLogSheet && (
        <LogSheet
          onSelect={handleLogSelect}
          onClose={() => setShowLogSheet(false)}
          kindVisibility={kindVisibility}
        />
      )}

      {activeLogModal === "feed" && (
        <FeedModal
          secretLink={secretLink}
          selectedCaregiver={lockedCaregiver}
          birthDate={tracker.birthDate}
          onClose={() => setActiveLogModal(null)}
        />
      )}
      {activeLogModal === "diaper" && (
        <DiaperModal
          secretLink={secretLink}
          selectedCaregiver={lockedCaregiver}
          onClose={() => setActiveLogModal(null)}
        />
      )}
      {activeLogModal === "pump" && (
        <PumpModal
          secretLink={secretLink}
          selectedCaregiver={lockedCaregiver}
          onClose={() => setActiveLogModal(null)}
        />
      )}
      {activeLogModal === "activity" && (
        <ActivityModal
          secretLink={secretLink}
          selectedCaregiver={lockedCaregiver}
          onClose={() => setActiveLogModal(null)}
        />
      )}
      {activeLogModal === "nap" && (
        <SleepModal
          secretLink={secretLink}
          selectedCaregiver={lockedCaregiver}
          onClose={() => setActiveLogModal(null)}
        />
      )}
      {activeLogModal === "moment" && (
        <MomentModal
          secretLink={secretLink}
          selectedCaregiver={lockedCaregiver}
          onClose={() => setActiveLogModal(null)}
        />
      )}
    </div>
  );
}
