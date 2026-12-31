"use client";

import { useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import {
  normalizeReminderSchedule,
  type ScheduleSlot,
  type ScheduleSlotKind,
} from "@/convex/lib/clockSchedule";
import {
  DEFAULT_PUMP_INTERVAL_HOURS,
  DEFAULT_PUMP_TIMES,
} from "@/convex/lib/pumpSchedule";
import { LanguageToggle } from "@/app/components/LanguageToggle";
import { LoggedKindsPicker } from "@/app/components/LoggedKindsPicker";
import { IconReminders } from "@/app/components/icons";
import {
  DEFAULT_NOTIFY_BEFORE_MINUTES,
  isNativePlatform,
  notificationProblemKey,
  requestNotificationPermission,
  type NotifPermission,
} from "@/app/lib/deviceNotifications";
import { setLiveActivityKindEnabled } from "@/app/lib/feedLiveActivity";
import { useLanguage } from "@/app/lib/i18n/LanguageProvider";
import {
  DEFAULT_LOGGED_KINDS,
  type LoggedKind,
} from "@/app/lib/loggedKinds";
import {
  setReminderDeliveryMode,
  type ReminderDeliveryMode,
} from "@/app/lib/reminderDelivery";
import {
  caregiverInviteUrl,
  saveLastVisitedTracker,
  trackerPath,
} from "@/app/lib/trackerStorage";
import { cn, detectDeviceTimezone } from "@/app/lib/utils";

type StepId = "baby" | "village" | "logging" | "timing" | "remind";
type TimingMode = "interval" | "schedule";
type Delivery = "notifications" | "timer" | "both";
type TimedKind = "feed" | "sleep" | "pump";

const TIMED_KINDS: TimedKind[] = ["feed", "sleep", "pump"];
const MEMBER_ROWS = 2;
const DEFAULT_FEED_HOURS = "2.5";
const DEFAULT_AWAKE_HOURS = "1.5";
/** Matches the server’s lower bound for birth dates. */
const MIN_BIRTH_DATE = "1990-01-01";

function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function copyToClipboard(value: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const input = document.createElement("input");
    input.value = value;
    document.body.appendChild(input);
    input.select();
    document.execCommand("copy");
    document.body.removeChild(input);
  }
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-[#e8b4b4] bg-[#fdf0f0] px-4 py-3 text-sm text-[#9b3b3b]"
    >
      {message}
    </div>
  );
}

/**
 * New-village setup for a signed-in owner. Five short cards; Skip on any
 * card moves on, and anything skipped can be finished later in Settings.
 * The village is created at the end of the Village card (that is when each
 * person's invite link exists). Later cards save through the same mutations
 * and device settings that Settings uses.
 */
export function VillageSetup() {
  const { t } = useLanguage();
  const router = useRouter();
  const { signOut } = useAuthActions();
  const createTracker = useMutation(api.trackers.create);
  const updateLoggedKinds = useMutation(api.trackers.updateLoggedKinds);
  const updateSettings = useMutation(api.trackers.updateReminderSettings);

  const [stepIndex, setStepIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [native, setNative] = useState(false);

  // Card 1
  const [babyName, setBabyName] = useState("");
  const [birthDate, setBirthDate] = useState("");

  // Card 2
  const [ownerName, setOwnerName] = useState("");
  const [memberNames, setMemberNames] = useState<string[]>(
    Array.from({ length: MEMBER_ROWS }, () => "")
  );
  const [created, setCreated] = useState<{
    secretLink: string;
    ownerName: string;
  } | null>(null);
  const [showLinks, setShowLinks] = useState(false);
  const [copiedName, setCopiedName] = useState<string | null>(null);

  // Card 3
  const [kinds, setKinds] = useState<LoggedKind[]>(DEFAULT_LOGGED_KINDS);

  // Card 4
  const [timingMode, setTimingMode] = useState<TimingMode>("interval");
  const [feedHours, setFeedHours] = useState(DEFAULT_FEED_HOURS);
  const [awakeHours, setAwakeHours] = useState(DEFAULT_AWAKE_HOURS);
  const [pumpHours, setPumpHours] = useState(
    String(DEFAULT_PUMP_INTERVAL_HOURS)
  );
  const [times, setTimes] = useState<Record<TimedKind, string[]>>({
    feed: [],
    sleep: [],
    pump: [],
  });
  const [timeDrafts, setTimeDrafts] = useState<Record<TimedKind, string>>({
    feed: "",
    sleep: "",
    pump: "",
  });

  // Card 5
  const [delivery, setDelivery] = useState<Delivery>("notifications");
  const [permission, setPermission] = useState<NotifPermission | null>(null);
  const [asking, setAsking] = useState(false);
  // Aborted on Skip, so a late answer to the permission question is ignored.
  const [reminderSkip] = useState(() => new AbortController());

  useEffect(() => {
    setNative(isNativePlatform());
  }, []);

  const timedKinds = TIMED_KINDS.filter((k) => kinds.includes(k));
  const steps: StepId[] = [
    "baby",
    "village",
    "logging",
    ...(timedKinds.length > 0 ? (["timing"] as const) : []),
    "remind",
  ];
  const step = steps[Math.min(stepIndex, steps.length - 1)]!;

  const tracker = useQuery(
    api.trackers.getBySecret,
    created ? { secretLink: created.secretLink } : "skip"
  );
  const invitees = (tracker?.caregivers ?? []).filter(
    (c) => c.role !== "admin"
  );

  const goNext = () => {
    setError(null);
    setStepIndex((i) => i + 1);
  };

  const goHome = () => {
    if (!created) return;
    router.push(trackerPath(created.secretLink));
  };

  // ── Card 1 ──────────────────────────────────────────────────────────────
  const saveBaby = () => {
    // A typed date can ignore the picker limits, and there is no way back to
    // this card if the server rejects it when the village is created.
    if (
      birthDate &&
      (birthDate < MIN_BIRTH_DATE || birthDate > todayIso())
    ) {
      setError(t("setupBirthdayInvalid"));
      return;
    }
    goNext();
  };

  const skipBaby = () => {
    setBabyName("");
    setBirthDate("");
    goNext();
  };

  // ── Card 2 ──────────────────────────────────────────────────────────────
  const createVillage = async (skip: boolean) => {
    if (created) {
      setShowLinks(true);
      return;
    }
    const owner = skip ? "" : ownerName.trim();
    const members = skip
      ? []
      : memberNames.map((n) => n.trim()).filter((n) => n.length > 0);
    const finalOwner = owner || t("setupOwnerFallback");
    const seen = new Set<string>([finalOwner.toLowerCase()]);
    for (const name of members) {
      const key = name.toLowerCase();
      if (seen.has(key)) {
        setError(t("setupDuplicateName"));
        return;
      }
      seen.add(key);
    }

    setBusy(true);
    setError(null);
    try {
      const trimmedBaby = babyName.trim();
      const result = await createTracker({
        caregivers: [
          { name: finalOwner, role: "admin" as const },
          ...members.map((name) => ({ name, role: "caregiver" as const })),
        ],
        babyName: trimmedBaby || undefined,
        birthDate: birthDate || undefined,
        timezone: detectDeviceTimezone(),
      });
      saveLastVisitedTracker(result.secretLink, trimmedBaby || undefined);
      setCreated({ secretLink: result.secretLink, ownerName: finalOwner });
      if (members.length > 0) setShowLinks(true);
      else goNext();
    } catch (err) {
      console.error("Village setup: create failed", err);
      setError(t("setupCreateFailed"));
    } finally {
      setBusy(false);
    }
  };

  const copyInvite = async (name: string, token: string) => {
    if (!created) return;
    await copyToClipboard(caregiverInviteUrl(created.secretLink, token));
    setCopiedName(name);
    window.setTimeout(() => setCopiedName(null), 2000);
  };

  // ── Card 3 ──────────────────────────────────────────────────────────────
  const saveKinds = async () => {
    if (!created) return;
    if (kinds.length === 0) {
      setError(t("setupPickOne"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updateLoggedKinds({
        secretLink: created.secretLink,
        actingCaregiverName: created.ownerName,
        loggedKinds: kinds,
      });
      // Card 4 drops out of the list when only diapers are picked.
      goNext();
    } catch (err) {
      console.error("Village setup: saving what to log failed", err);
      setError(t("setupRemindError"));
    } finally {
      setBusy(false);
    }
  };

  // ── Card 4 ──────────────────────────────────────────────────────────────
  const addTime = (kind: TimedKind) => {
    const value = timeDrafts[kind];
    if (!value || times[kind].includes(value)) return;
    setTimes((prev) => ({ ...prev, [kind]: [...prev[kind], value].sort() }));
    setTimeDrafts((prev) => ({ ...prev, [kind]: "" }));
  };

  const removeTime = (kind: TimedKind, time: string) => {
    setTimes((prev) => ({
      ...prev,
      [kind]: prev[kind].filter((x) => x !== time),
    }));
  };

  const kindLabel = (kind: TimedKind): string =>
    kind === "feed"
      ? t("reminderScheduleKindFeed")
      : kind === "sleep"
        ? t("reminderScheduleKindNap")
        : t("reminderScheduleKindPump");

  const saveTiming = async () => {
    if (!created) return;
    const hasFeed = kinds.includes("feed");
    const hasSleep = kinds.includes("sleep");
    const hasPump = kinds.includes("pump");
    const timezone = tracker?.timezone ?? detectDeviceTimezone();

    setBusy(true);
    setError(null);
    try {
      if (timingMode === "interval") {
        const feed = parseFloat(feedHours);
        const awake = parseFloat(awakeHours);
        const pump = parseFloat(pumpHours);
        const bad =
          (hasFeed && !(feed >= 0.5 && feed <= 24)) ||
          (hasSleep && !(awake >= 0.5 && awake <= 4)) ||
          (hasPump && !(pump >= 0.5 && pump <= 24));
        if (bad) {
          setError(t("setupIntervalInvalid"));
          return;
        }
        await updateSettings({
          secretLink: created.secretLink,
          actingCaregiverName: created.ownerName,
          reminderMode: "interval",
          feedRemindersEnabled: hasFeed,
          ...(hasFeed ? { feedIntervalHours: feed } : {}),
          napRemindersEnabled: hasSleep,
          ...(hasSleep ? { wakeWindowMinutes: Math.round(awake * 60) } : {}),
          ...(hasPump
            ? {
                pumpSchedule: {
                  enabled: true,
                  times: [...DEFAULT_PUMP_TIMES],
                  timezone,
                  mode: "interval" as const,
                  intervalHours: pump,
                },
              }
            : {}),
          notifyBeforeMinutes: DEFAULT_NOTIFY_BEFORE_MINUTES,
        });
      } else {
        const slotKind: Record<TimedKind, ScheduleSlotKind> = {
          feed: "feed",
          sleep: "nap",
          pump: "pump",
        };
        // Count a time still sitting in the input, even if “Add time” wasn’t tapped.
        const picked = (kind: TimedKind): string[] => {
          if (!timedKinds.includes(kind)) return [];
          const draft = timeDrafts[kind];
          const all = draft ? [...times[kind], draft] : times[kind];
          return Array.from(new Set(all)).sort();
        };
        const slots: ScheduleSlot[] = timedKinds.flatMap((kind) =>
          picked(kind).map((time) => ({
            id: `slot-${kind}-${time.replace(":", "")}`,
            time,
            label: kindLabel(kind),
            kind: slotKind[kind],
          }))
        );
        if (slots.length === 0) {
          setError(t("setupNoTimes"));
          return;
        }
        const schedule = normalizeReminderSchedule({ slots });
        const pumpTimes = picked("pump");
        await updateSettings({
          secretLink: created.secretLink,
          actingCaregiverName: created.ownerName,
          reminderMode: "schedule",
          reminderSchedule: schedule,
          feedRemindersEnabled: picked("feed").length > 0,
          napRemindersEnabled: picked("sleep").length > 0,
          ...(hasPump
            ? {
                pumpSchedule: {
                  enabled: pumpTimes.length > 0,
                  times:
                    pumpTimes.length > 0
                      ? pumpTimes
                      : [...DEFAULT_PUMP_TIMES],
                  timezone,
                  mode: "fixed" as const,
                  intervalHours: DEFAULT_PUMP_INTERVAL_HOURS,
                },
              }
            : {}),
          notifyBeforeMinutes: DEFAULT_NOTIFY_BEFORE_MINUTES,
        });
      }
      goNext();
    } catch (err) {
      console.error("Village setup: saving timing failed", err);
      setError(t("setupRemindError"));
    } finally {
      setBusy(false);
    }
  };

  // ── Card 5 ──────────────────────────────────────────────────────────────
  // Not `busy`: a browser can leave the question unanswered, and Skip has to
  // keep working while it does.
  const askForNotifications = async (): Promise<boolean> => {
    setError(null);
    setAsking(true);
    const result = await requestNotificationPermission();
    if (reminderSkip.signal.aborted) return false;
    setAsking(false);
    setPermission(result);
    if (result === "granted") return true;
    setError(t(notificationProblemKey(result)));
    return false;
  };

  const chooseDelivery = (choice: Delivery) => {
    setDelivery(choice);
    if (choice === "timer") setError(null);
    else void askForNotifications();
  };

  const finishReminders = async () => {
    const mode: ReminderDeliveryMode = native ? delivery : "notifications";
    setError(null);
    // Must stay the first await so the browser still counts this as a tap.
    if (mode !== "timer" && !(await askForNotifications())) return;
    setBusy(true);
    try {
      await setReminderDeliveryMode(mode);
      if (mode === "timer" || mode === "both") {
        setLiveActivityKindEnabled("last-feed", kinds.includes("feed"));
        setLiveActivityKindEnabled("last-pump", kinds.includes("pump"));
        setLiveActivityKindEnabled("last-nap", kinds.includes("sleep"));
      }
      goHome();
    } catch (err) {
      console.error("Village setup: reminders failed", err);
      setError(t("setupRemindError"));
    } finally {
      setBusy(false);
    }
  };

  // ── Rendering ───────────────────────────────────────────────────────────
  const nextButton = (label: string, onClick: () => void, disabled = false) => (
    <button
      type="button"
      onClick={onClick}
      disabled={busy || disabled}
      className="btn-primary"
    >
      {busy ? t("setupFinishing") : label}
    </button>
  );

  const skipButton = (onClick: () => void) => (
    <div className="text-center">
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        className="text-sm font-semibold text-muted hover:text-foreground px-3 py-2 min-h-11 disabled:opacity-50"
      >
        {t("setupSkip")}
      </button>
      <p className="text-xs text-muted">{t("setupSkipHint")}</p>
    </div>
  );

  const heading = (text: string) => (
    <h1 className="text-xl font-semibold text-foreground text-center">
      {text}
    </h1>
  );

  const optionButton = (
    selected: boolean,
    onClick: () => void,
    label: string,
    desc?: string
  ) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "w-full rounded-xl border px-4 py-3 text-left",
        selected ? "border-primary bg-primary/10" : "border-border bg-beige-light"
      )}
    >
      <p className="text-sm font-semibold text-foreground">{label}</p>
      {desc && <p className="text-xs text-muted mt-0.5 leading-snug">{desc}</p>}
    </button>
  );

  const renderBaby = () => (
    <>
      {heading(t("setupBabyTitle"))}
      <input
        type="text"
        value={babyName}
        onChange={(e) => setBabyName(e.target.value)}
        placeholder={t("setupBabyNamePlaceholder")}
        aria-label={t("setupBabyTitle")}
        autoComplete="off"
        className="input-field"
      />
      <div>
        <label htmlFor="setup-birthday" className="label-field">
          {t("setupBirthdayLabel")}
        </label>
        <input
          id="setup-birthday"
          type="date"
          value={birthDate}
          min={MIN_BIRTH_DATE}
          max={todayIso()}
          onChange={(e) => setBirthDate(e.target.value)}
          className="input-field w-full min-w-0 max-w-full box-border"
        />
      </div>
      {nextButton(t("setupNext"), saveBaby)}
      {skipButton(skipBaby)}
    </>
  );

  const renderVillage = () => {
    if (showLinks) {
      return (
        <>
          {heading(t("setupLinksTitle"))}
          <p className="text-sm text-muted text-center">
            {t("setupLinksHint")}
          </p>
          {invitees.length === 0 ? (
            <p className="text-sm text-muted text-center">
              {tracker === undefined ? "…" : t("setupLinksNone")}
            </p>
          ) : (
            <div className="space-y-3">
              {invitees.map((c) => {
                const url =
                  created && c.inviteToken
                    ? caregiverInviteUrl(created.secretLink, c.inviteToken)
                    : "";
                return (
                  <div
                    key={c.name}
                    className="rounded-2xl border border-border bg-surface p-4 space-y-2"
                  >
                    <p className="font-semibold text-foreground">{c.name}</p>
                    <p className="text-[11px] text-muted break-all font-mono">
                      {url}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        c.inviteToken && void copyInvite(c.name, c.inviteToken)
                      }
                      disabled={!c.inviteToken}
                      className="btn-primary w-full text-sm"
                    >
                      {copiedName === c.name ? t("copied") : t("copyLink")}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          {nextButton(t("setupNext"), goNext)}
        </>
      );
    }

    return (
      <>
        {heading(t("setupOwnerTitle"))}
        <div>
          <input
            type="text"
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            placeholder={t("setupOwnerPlaceholder")}
            aria-label={t("setupOwnerTitle")}
            autoComplete="off"
            className="input-field"
          />
          <p className="text-xs text-muted mt-1.5">{t("setupOwnerHint")}</p>
        </div>

        <div className="space-y-3">
          <h2 className="text-base font-semibold text-foreground">
            {t("setupMembersTitle")}
          </h2>
          <p className="text-xs text-muted -mt-1">{t("setupMembersHint")}</p>
          {memberNames.map((name, index) => (
            <input
              key={index}
              type="text"
              value={name}
              onChange={(e) =>
                setMemberNames((prev) =>
                  prev.map((n, i) => (i === index ? e.target.value : n))
                )
              }
              placeholder={t("setupMemberPlaceholder")}
              aria-label={`${t("setupMembersTitle")} ${index + 1}`}
              autoComplete="off"
              className="input-field"
            />
          ))}
          <button
            type="button"
            onClick={() => setMemberNames((prev) => [...prev, ""])}
            className="text-sm font-semibold text-primary"
          >
            {t("setupAddPerson")}
          </button>
        </div>

        {nextButton(t("setupNext"), () => void createVillage(false))}
        {skipButton(() => void createVillage(true))}
      </>
    );
  };

  const renderLogging = () => (
    <>
      {heading(t("setupLoggingTitle"))}
      <p className="text-sm text-muted text-center">{t("setupLoggingHint")}</p>
      <LoggedKindsPicker value={kinds} onChange={setKinds} disabled={busy} />
      {nextButton(t("setupNext"), () => void saveKinds(), kinds.length === 0)}
      {skipButton(() => {
        // Skipped: nothing is stored, so Home keeps showing the usual set.
        setKinds(DEFAULT_LOGGED_KINDS);
        goNext();
      })}
    </>
  );

  const renderTiming = () => (
    <>
      {heading(t("setupTimingTitle"))}
      <div className="grid grid-cols-1 gap-2">
        {optionButton(
          timingMode === "interval",
          () => setTimingMode("interval"),
          t("setupTimingInterval"),
          t("setupTimingIntervalDesc")
        )}
        {optionButton(
          timingMode === "schedule",
          () => setTimingMode("schedule"),
          t("setupTimingSchedule"),
          t("setupTimingScheduleDesc")
        )}
      </div>

      {timingMode === "interval" ? (
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-foreground">
            {t("setupIntervalTitle")}
          </h2>
          {timedKinds.includes("feed") && (
            <div>
              <label htmlFor="setup-feed-hours" className="label-field">
                {t("setupFeedEvery")}
              </label>
              <input
                id="setup-feed-hours"
                type="number"
                inputMode="decimal"
                min="0.5"
                max="24"
                step="0.5"
                value={feedHours}
                onChange={(e) => setFeedHours(e.target.value)}
                className="input-field"
              />
            </div>
          )}
          {timedKinds.includes("sleep") && (
            <div>
              <label htmlFor="setup-awake-hours" className="label-field">
                {t("setupNapEvery")}
              </label>
              <input
                id="setup-awake-hours"
                type="number"
                inputMode="decimal"
                min="0.5"
                max="4"
                step="0.5"
                value={awakeHours}
                onChange={(e) => setAwakeHours(e.target.value)}
                className="input-field"
              />
            </div>
          )}
          {timedKinds.includes("pump") && (
            <div>
              <label htmlFor="setup-pump-hours" className="label-field">
                {t("setupPumpEvery")}
              </label>
              <input
                id="setup-pump-hours"
                type="number"
                inputMode="decimal"
                min="0.5"
                max="24"
                step="0.5"
                value={pumpHours}
                onChange={(e) => setPumpHours(e.target.value)}
                className="input-field"
              />
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <h2 className="text-base font-semibold text-foreground">
            {t("setupScheduleTitle")}
          </h2>
          <p className="text-xs text-muted -mt-2">{t("setupScheduleHint")}</p>
          {timedKinds.map((kind) => (
            <div
              key={kind}
              className="rounded-2xl border border-border bg-beige-light p-3 space-y-2"
            >
              <p className="text-sm font-semibold text-foreground">
                {kindLabel(kind)}
              </p>
              {times[kind].length === 0 ? (
                <p className="text-xs text-muted">{t("setupNoTimes")}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {times[kind].map((time) => (
                    <button
                      key={time}
                      type="button"
                      onClick={() => removeTime(kind, time)}
                      title={t("remove")}
                      className="rounded-xl bg-surface border border-border px-3 py-1.5 text-sm font-medium text-foreground tabular-nums"
                    >
                      {time} ×
                    </button>
                  ))}
                </div>
              )}
              <div className="flex gap-2 min-w-0">
                <input
                  type="time"
                  value={timeDrafts[kind]}
                  onChange={(e) =>
                    setTimeDrafts((prev) => ({
                      ...prev,
                      [kind]: e.target.value,
                    }))
                  }
                  aria-label={`${kindLabel(kind)} ${t("reminderScheduleTime")}`}
                  className="input-field flex-1 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => addTime(kind)}
                  disabled={!timeDrafts[kind]}
                  className="shrink-0 px-3 py-2 rounded-xl bg-secondary text-white font-semibold text-sm disabled:opacity-50"
                >
                  {t("setupAddTime")}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {nextButton(t("setupNext"), () => void saveTiming())}
      {skipButton(goNext)}
    </>
  );

  const renderRemind = () => (
    <>
      {heading(t("setupRemindTitle"))}
      <div className="grid grid-cols-1 gap-2">
        {native ? (
          <>
            {optionButton(
              delivery === "notifications",
              () => chooseDelivery("notifications"),
              t("setupRemindNotifications"),
              t("setupRemindNotificationsDesc")
            )}
            {optionButton(
              delivery === "timer",
              () => chooseDelivery("timer"),
              t("reminderDeliveryTimer"),
              t("reminderDeliveryTimerDesc")
            )}
            {optionButton(
              delivery === "both",
              () => chooseDelivery("both"),
              t("reminderDeliveryBoth"),
              t("reminderDeliveryBothDesc")
            )}
          </>
        ) : (
          optionButton(
            true,
            () => chooseDelivery("notifications"),
            t("setupRemindNotifications"),
            t("setupRemindNotificationsDesc")
          )
        )}
      </div>
      {!native && (
        <p className="text-xs text-muted text-center leading-snug">
          {t("setupRemindWebNote")}
        </p>
      )}
      {delivery !== "timer" && permission === "granted" && (
        <p role="status" className="text-sm text-secondary text-center">
          {t("setupRemindAllowed")}
        </p>
      )}
      {!native && asking && permission !== "granted" && (
        <p role="status" className="text-sm text-muted text-center">
          {t("setupRemindAsking")}
        </p>
      )}
      {nextButton(t("setupFinish"), () => void finishReminders())}
      {skipButton(() => {
        reminderSkip.abort();
        goHome();
      })}
    </>
  );

  return (
    <div className="landing-screen min-h-dvh bg-background px-4 pb-8 relative safe-top">
      <div className="mx-auto max-w-md w-full flex items-center justify-end gap-2 pt-3 pb-3">
        {!created && (
          <button
            type="button"
            onClick={() => void signOut()}
            className="text-sm font-semibold text-muted hover:text-foreground px-2 py-2 min-h-11"
          >
            {t("signOut")}
          </button>
        )}
        <LanguageToggle />
      </div>
      <div className="mx-auto max-w-md w-full bg-surface rounded-2xl card-shadow p-8 border border-border">
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-xl bg-primary-light flex items-center justify-center mx-auto mb-3 p-2">
            <IconReminders size={40} className="rounded-lg object-contain" />
          </div>
          <p className="text-xs font-medium text-muted tabular-nums">
            {t("setupStepOf", { n: stepIndex + 1, total: steps.length })}
          </p>
        </div>
        <div className="space-y-5" data-setup-step={step}>
          {error && <ErrorBox message={error} />}
          {step === "baby" && renderBaby()}
          {step === "village" && renderVillage()}
          {step === "logging" && renderLogging()}
          {step === "timing" && renderTiming()}
          {step === "remind" && renderRemind()}
        </div>
      </div>
    </div>
  );
}
