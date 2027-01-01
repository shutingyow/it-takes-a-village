"use client";

import { Component, useState, type ReactNode } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useLanguage } from "@/app/lib/i18n/LanguageProvider";
import type { AwayWindow } from "@/app/lib/awayRecap";
import { solidsAmountText, solidsTitle } from "@/app/lib/solids";
import { formatMinutesCompact, formatTime } from "@/app/lib/utils";
import type { ActivityEntry } from "./ActivityEntryCard";

const ROWS_SHOWN = 4;
/** Older entries logged during the gap (imports, catching up) stay out. */
const BACKDATE_LIMIT_MS = 12 * 60 * 60_000;
/** Server and phone clocks can differ by a few seconds. */
const CLOCK_SLACK_MS = 5_000;

interface AwayRecapCardProps {
  secretLink: string;
  selectedCaregiver: string;
  awayWindow: AwayWindow;
  onDismiss: () => void;
}

interface RecapRow {
  id: string;
  at: number;
  text: string;
  who: string;
}

/** The recap is extra. If it ever fails, Home carries on without it. */
class HideOnError extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function AwayRecapCard(props: AwayRecapCardProps) {
  return (
    <HideOnError key={props.awayWindow.until}>
      <AwayRecapBody {...props} />
    </HideOnError>
  );
}

function AwayRecapBody({
  secretLink,
  selectedCaregiver,
  awayWindow,
  onDismiss,
}: AwayRecapCardProps) {
  const { t, language } = useLanguage();
  const [showAll, setShowAll] = useState(false);
  const activity = useQuery(api.history.getActivity, {
    secretLink,
    actingCaregiverName: selectedCaregiver,
    limit: 200,
    type: "all",
  });

  if (!activity) return null;

  const { since, until, capped } = awayWindow;
  const loggedInGap = (entry: ActivityEntry) =>
    entry._creationTime > since &&
    entry._creationTime <= until + CLOCK_SLACK_MS;
  const recent = (at: number) => at >= since - BACKDATE_LIMIT_MS;

  const toRow = (entry: ActivityEntry): RecapRow | null => {
    const row = (at: number, ...parts: Array<string | null | undefined>) => ({
      id: entry._id,
      at,
      text: parts.filter(Boolean).join(" · "),
      who: entry.caregiverName,
    });

    if (entry.entryType === "sleep" || entry.entryType === "nap") {
      const isNap = entry.type === "nap";
      const end = entry.endTime;
      if (end === undefined) {
        if (!loggedInGap(entry) || !recent(entry.startTime)) return null;
        return row(
          entry.startTime,
          t(isNap ? "nap" : "night"),
          t("recapStillAsleep")
        );
      }
      // Waking up during the gap counts, even if the sleep began before it.
      const wokeInGap = end > since && end <= until;
      if (!(wokeInGap || loggedInGap(entry)) || !recent(end)) return null;
      const minutes =
        entry.durationMinutes ??
        Math.max(0, Math.round((end - entry.startTime) / 60_000));
      return row(
        end,
        t(isNap ? "recapWokeNap" : "recapWokeNight", {
          time: formatMinutesCompact(minutes),
        })
      );
    }

    if (!loggedInGap(entry) || !recent(entry.time)) return null;

    if (entry.entryType === "feed") {
      if (entry.type === "solids") {
        return row(
          entry.time,
          solidsTitle(entry, t, language),
          solidsAmountText(entry, t)
        );
      }
      const minutes = entry.durationMinutes ?? entry.duration;
      return row(
        entry.time,
        t(entry.type === "bottle" ? "bottle" : "breast"),
        entry.side ? t(entry.side) : null,
        entry.amount !== undefined
          ? t("amountMlShort", { amount: entry.amount })
          : null,
        minutes ? formatMinutesCompact(minutes) : null
      );
    }

    if (entry.entryType === "diaper") {
      return row(
        entry.time,
        t(
          entry.type === "wet"
            ? "wetDiaperLog"
            : entry.type === "dirty"
              ? "dirtyDiaperLog"
              : "bothDiaperLog"
        )
      );
    }

    if (entry.entryType === "pump") {
      return row(
        entry.time,
        t("pumpLog"),
        t("amountMlShort", { amount: entry.amount })
      );
    }

    return null;
  };

  const rows = activity
    .map(toRow)
    .filter((row): row is RecapRow => row !== null)
    .sort((a, b) => b.at - a.at);

  if (rows.length === 0) return null;

  const visible = showAll ? rows : rows.slice(0, ROWS_SHOWN);
  const hidden = rows.length - ROWS_SHOWN;
  const yesterday =
    new Date(since).toDateString() !== new Date(until).toDateString();

  return (
    <section
      className="px-4 py-2 min-w-0"
      aria-labelledby="away-recap-title"
      data-testid="away-recap"
    >
      <div className="rounded-xl border border-border bg-surface px-3 py-2.5 shadow-sm">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2
              id="away-recap-title"
              className="text-[10px] font-semibold uppercase tracking-wide text-muted"
            >
              {t("recapTitle")}
            </h2>
            <p className="text-sm font-semibold text-foreground mt-0.5">
              {capped
                ? t("recapLastDay")
                : t(yesterday ? "recapSinceYesterday" : "recapSince", {
                    time: formatTime(since),
                  })}
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t("close")}
            className="shrink-0 -mr-2 -mt-1.5 w-10 h-10 flex items-center justify-center text-xl leading-none text-muted touch-manipulation"
          >
            ×
          </button>
        </div>

        <ul className="mt-1 divide-y divide-border/70">
          {visible.map((row) => (
            <li key={row.id} className="flex items-baseline gap-2.5 py-1.5">
              <span className="w-[4.25rem] shrink-0 text-xs text-muted tabular-nums">
                {formatTime(row.at)}
              </span>
              <span className="min-w-0 flex-1 text-sm text-foreground break-words">
                {row.text}
              </span>
              <span className="max-w-[35%] shrink-0 truncate text-xs text-muted">
                {row.who}
              </span>
            </li>
          ))}
        </ul>

        {hidden > 0 && (
          <button
            type="button"
            onClick={() => setShowAll((value) => !value)}
            className="text-xs font-semibold text-primary py-1.5 touch-manipulation"
          >
            {showAll
              ? t("recapShowLess")
              : t("recapShowMore", { count: hidden })}
          </button>
        )}
      </div>
    </section>
  );
}
