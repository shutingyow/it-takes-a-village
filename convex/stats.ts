import { v } from "convex/values";
import { query } from "./_generated/server";
import { verifyCaregiver } from "./lib/caregivers";
import {
  formatWeekdayShortInZone,
  getCalendarWeekBoundsForDateKey,
  getDayBoundsForDateKey,
  getTodayBoundsInZone,
  resolveTrackerTimezone,
  shiftDateKey,
} from "./lib/dayBounds";

const pumpSessionValidator = v.object({
  timestamp: v.number(),
  amount: v.number(),
});

const sleepSessionValidator = v.object({
  type: v.union(v.literal("nap"), v.literal("night")),
  startTime: v.number(),
  endTime: v.optional(v.number()),
  minutes: v.number(),
});

/** Milk feeds only (breast + bottle) for weekly sequence lists. */
const feedSessionValidator = v.object({
  type: v.union(v.literal("breast"), v.literal("bottle")),
  timestamp: v.number(),
  amount: v.optional(v.number()),
  bottleMilk: v.optional(
    v.union(v.literal("formula"), v.literal("breastmilk"))
  ),
  durationMinutes: v.optional(v.number()),
});

const dayStatValidator = v.object({
  date: v.string(),
  label: v.string(),
  feedCount: v.number(),
  breastCount: v.number(),
  bottleCount: v.number(),
  solidsCount: v.number(),
  solidsGrams: v.number(),
  solidsMl: v.number(),
  solidsSpoons: v.number(),
  solidsBowls: v.number(),
  formulaMl: v.number(),
  breastmilkMl: v.number(),
  breastDurationMinutes: v.number(),
  diaperCount: v.number(),
  wetCount: v.number(),
  dirtyCount: v.number(),
  bothCount: v.number(),
  pumpCount: v.number(),
  pumpTotalMl: v.number(),
  pumpSessions: v.array(pumpSessionValidator),
  feedSessions: v.array(feedSessionValidator),
  sleepMinutes: v.number(),
  nightSleepMinutes: v.number(),
  napSleepMinutes: v.number(),
  sleepSessions: v.array(sleepSessionValidator),
});

function sleepMinutesInRange(
  startTime: number,
  endTime: number | undefined,
  dayStart: number,
  dayEnd: number,
  now: number
): number {
  const effectiveEnd = endTime ?? now;
  const overlapStart = Math.max(startTime, dayStart);
  const overlapEnd = Math.min(effectiveEnd, dayEnd);
  if (overlapEnd <= overlapStart) return 0;
  return Math.floor((overlapEnd - overlapStart) / (1000 * 60));
}

/** Prefer stored bottleMilk; fall back to notes for imported rows. */
function bottleMilkKind(feed: {
  bottleMilk?: "formula" | "breastmilk";
  notes?: string;
}): "formula" | "breastmilk" | null {
  if (feed.bottleMilk === "formula" || feed.bottleMilk === "breastmilk") {
    return feed.bottleMilk;
  }
  if (!feed.notes) return null;
  const lower = feed.notes.toLowerCase();
  if (lower.includes("breastmilk") || lower.includes("breast milk")) {
    return "breastmilk";
  }
  if (lower.includes("formula")) {
    return "formula";
  }
  return null;
}

type DayStat = {
  date: string;
  label: string;
  feedCount: number;
  breastCount: number;
  bottleCount: number;
  solidsCount: number;
  solidsGrams: number;
  solidsMl: number;
  solidsSpoons: number;
  solidsBowls: number;
  formulaMl: number;
  breastmilkMl: number;
  breastDurationMinutes: number;
  diaperCount: number;
  wetCount: number;
  dirtyCount: number;
  bothCount: number;
  pumpCount: number;
  pumpTotalMl: number;
  pumpSessions: Array<{ timestamp: number; amount: number }>;
  feedSessions: Array<{
    type: "breast" | "bottle";
    timestamp: number;
    amount?: number;
    bottleMilk?: "formula" | "breastmilk";
    durationMinutes?: number;
  }>;
  sleepMinutes: number;
  nightSleepMinutes: number;
  napSleepMinutes: number;
  sleepSessions: Array<{
    type: "nap" | "night";
    startTime: number;
    endTime?: number;
    minutes: number;
  }>;
};

/**
 * Night if logged as night, or this day is the morning half of a sleep that
 * started yesterday (often logged as “nap” by default).
 */
function effectiveSleepType(
  entry: { startTime: number; type: "nap" | "night" },
  dayStart: number
): "nap" | "night" {
  if (entry.type === "night") return "night";
  if (entry.startTime < dayStart) return "night";
  return "nap";
}

function buildDayStat(
  dateKey: string,
  dayStart: number,
  dayEnd: number,
  now: number,
  timeZone: string,
  feeds: Array<{
    timestamp: number;
    type: string;
    amount?: number;
    amountGrams?: number;
    solidsAmount?: number;
    solidsUnit?: "ml" | "spoon" | "bowl";
    bottleMilk?: "formula" | "breastmilk";
    notes?: string;
    durationMinutes?: number;
    duration?: number;
  }>,
  diapers: Array<{ timestamp: number; type: string }>,
  pumps: Array<{ timestamp: number; amount: number }>,
  sleepEntries: Array<{
    startTime: number;
    endTime?: number;
    type: "nap" | "night";
  }>
): DayStat {
  const dayFeeds = feeds.filter(
    (f) => f.timestamp >= dayStart && f.timestamp < dayEnd
  );
  const dayDiapers = diapers.filter(
    (d) => d.timestamp >= dayStart && d.timestamp < dayEnd
  );
  const dayPumps = pumps
    .filter((p) => p.timestamp >= dayStart && p.timestamp < dayEnd)
    .sort((a, b) => a.timestamp - b.timestamp);

  let formulaMl = 0;
  let breastmilkMl = 0;
  let breastCount = 0;
  let bottleCount = 0;
  let solidsCount = 0;
  let solidsGrams = 0;
  // Each unit totals on its own; spoonfuls and bowls are never turned into grams.
  const solidsByUnit = { ml: 0, spoon: 0, bowl: 0 };
  let breastDurationMinutes = 0;
  for (const feed of dayFeeds) {
    if (feed.type === "breast") {
      breastCount += 1;
      const minutes = feed.durationMinutes ?? feed.duration;
      if (minutes != null && minutes > 0 && Number.isFinite(minutes)) {
        breastDurationMinutes += minutes;
      }
    } else if (feed.type === "bottle") {
      bottleCount += 1;
    } else if (feed.type === "solids") {
      solidsCount += 1;
      if (
        feed.amountGrams != null &&
        feed.amountGrams > 0 &&
        Number.isFinite(feed.amountGrams)
      ) {
        solidsGrams += feed.amountGrams;
      }
      if (feed.solidsUnit && feed.solidsAmount != null && feed.solidsAmount > 0) {
        solidsByUnit[feed.solidsUnit] += feed.solidsAmount;
      }
    }

    // Direct breast / solids have no bottle amount — exclude from ml totals
    if (feed.type !== "bottle" || !feed.amount || feed.amount <= 0) {
      continue;
    }
    const kind = bottleMilkKind(feed);
    if (kind === "formula") formulaMl += feed.amount;
    else if (kind === "breastmilk") breastmilkMl += feed.amount;
  }

  // wet/dirty include "both" for weekly stacked charts; bothCount is exclusive.
  const wetCount = dayDiapers.filter(
    (d) => d.type === "wet" || d.type === "both"
  ).length;
  const dirtyCount = dayDiapers.filter(
    (d) => d.type === "dirty" || d.type === "both"
  ).length;
  const bothCount = dayDiapers.filter((d) => d.type === "both").length;

  const pumpSessions = dayPumps.map((p) => ({
    timestamp: p.timestamp,
    amount: p.amount,
  }));
  const pumpTotalMl = pumpSessions.reduce((sum, p) => sum + p.amount, 0);

  const feedSessions = dayFeeds
    .filter((f) => f.type === "breast" || f.type === "bottle")
    .sort((a, b) => a.timestamp - b.timestamp)
    .map((f) => {
      const durationMinutes = f.durationMinutes ?? f.duration;
      const session: DayStat["feedSessions"][number] = {
        type: f.type as "breast" | "bottle",
        timestamp: f.timestamp,
      };
      if (f.type === "bottle" && f.amount != null && f.amount > 0) {
        session.amount = f.amount;
      }
      const kind = bottleMilkKind(f);
      if (f.type === "bottle" && kind) {
        session.bottleMilk = kind;
      }
      if (durationMinutes != null && durationMinutes > 0) {
        session.durationMinutes = durationMinutes;
      }
      return session;
    });

  let nightSleepMinutes = 0;
  let napSleepMinutes = 0;
  const sleepSessions: Array<{
    type: "nap" | "night";
    startTime: number;
    endTime?: number;
    minutes: number;
  }> = [];

  for (const entry of sleepEntries) {
    const minutes = sleepMinutesInRange(
      entry.startTime,
      entry.endTime,
      dayStart,
      dayEnd,
      now
    );
    if (minutes <= 0) continue;
    const type = effectiveSleepType(entry, dayStart);
    if (type === "night") nightSleepMinutes += minutes;
    else napSleepMinutes += minutes;
    sleepSessions.push({
      type,
      startTime: entry.startTime,
      endTime: entry.endTime,
      minutes,
    });
  }

  sleepSessions.sort((a, b) => a.startTime - b.startTime);
  const sleepMinutes = nightSleepMinutes + napSleepMinutes;

  return {
    date: dateKey,
    label: formatWeekdayShortInZone(dayStart, timeZone),
    feedCount: breastCount + bottleCount,
    breastCount,
    bottleCount,
    solidsCount,
    solidsGrams,
    solidsMl: solidsByUnit.ml,
    solidsSpoons: Math.round(solidsByUnit.spoon * 10) / 10,
    solidsBowls: Math.round(solidsByUnit.bowl * 10) / 10,
    formulaMl,
    breastmilkMl,
    breastDurationMinutes,
    diaperCount: dayDiapers.length,
    wetCount,
    dirtyCount,
    bothCount,
    pumpCount: dayPumps.length,
    pumpTotalMl,
    pumpSessions,
    feedSessions,
    sleepMinutes,
    nightSleepMinutes,
    napSleepMinutes,
    sleepSessions,
  };
}

function emptyDayStat(dateKey: string, timeZone: string): DayStat {
  const { dayStart } = getDayBoundsForDateKey(dateKey, timeZone);
  return {
    date: dateKey,
    label: formatWeekdayShortInZone(dayStart, timeZone),
    feedCount: 0,
    breastCount: 0,
    bottleCount: 0,
    solidsCount: 0,
    solidsGrams: 0,
    solidsMl: 0,
    solidsSpoons: 0,
    solidsBowls: 0,
    formulaMl: 0,
    breastmilkMl: 0,
    breastDurationMinutes: 0,
    diaperCount: 0,
    wetCount: 0,
    dirtyCount: 0,
    bothCount: 0,
    pumpCount: 0,
    pumpTotalMl: 0,
    pumpSessions: [],
    feedSessions: [],
    sleepMinutes: 0,
    nightSleepMinutes: 0,
    napSleepMinutes: 0,
    sleepSessions: [],
  };
}

/**
 * Discrete Mon–Sun calendar week containing endDateKey (or today).
 * Future days in the current week are empty placeholders.
 */
export const getWeeklySummary = query({
  args: {
    secretLink: v.string(),
    actingCaregiverName: v.string(),
    now: v.number(),
    /**
     * Any day in the desired Mon–Sun week (YYYY-MM-DD).
     * Defaults to today (current calendar week).
     */
    endDateKey: v.optional(v.string()),
  },
  returns: v.object({
    days: v.array(dayStatValidator),
    weekStartKey: v.string(),
    weekEndKey: v.string(),
    /** Same as weekEndKey (Sunday); kept for callers that still pass endDateKey. */
    endDateKey: v.string(),
    avgSleepMinutesPerDay: v.number(),
    timezone: v.string(),
  }),
  handler: async (ctx, args) => {
    const { tracker } = await verifyCaregiver(
      ctx,
      args.secretLink,
      args.actingCaregiverName
    );
    const timeZone = resolveTrackerTimezone(tracker);
    const { dateKey: todayKey } = getTodayBoundsInZone(args.now, timeZone);
    const anchorKey =
      args.endDateKey && args.endDateKey <= todayKey
        ? args.endDateKey
        : todayKey;
    const { weekStartKey, weekEndKey } = getCalendarWeekBoundsForDateKey(
      anchorKey,
      timeZone
    );
    // Fetch through the later of week end or today so sleep spilling past
    // midnight on the last logged day is still attributed correctly.
    const fetchEndKey = weekEndKey < todayKey ? weekEndKey : todayKey;
    const { dayStart: rangeStart } = getDayBoundsForDateKey(
      weekStartKey,
      timeZone
    );
    const { dayEnd: rangeEnd } = getDayBoundsForDateKey(fetchEndKey, timeZone);

    const feeds = await ctx.db
      .query("feedEntries")
      .withIndex("by_tracker_and_time", (q) =>
        q
          .eq("trackerId", tracker._id)
          .gte("timestamp", rangeStart)
          .lt("timestamp", rangeEnd)
      )
      .collect();

    const diapers = await ctx.db
      .query("diaperEntries")
      .withIndex("by_tracker_and_time", (q) =>
        q
          .eq("trackerId", tracker._id)
          .gte("timestamp", rangeStart)
          .lt("timestamp", rangeEnd)
      )
      .collect();

    const pumps = await ctx.db
      .query("pumpEntries")
      .withIndex("by_tracker_and_time", (q) =>
        q
          .eq("trackerId", tracker._id)
          .gte("timestamp", rangeStart)
          .lt("timestamp", rangeEnd)
      )
      .collect();

    const sleepEntries = await ctx.db
      .query("sleepEntries")
      .withIndex("by_tracker_and_start", (q) =>
        q
          .eq("trackerId", tracker._id)
          .gte("startTime", rangeStart - 24 * 60 * 60 * 1000)
          .lt("startTime", rangeEnd)
      )
      .collect();

    const days: DayStat[] = [];

    for (let i = 0; i < 7; i++) {
      const dateKey = shiftDateKey(weekStartKey, i);
      if (dateKey > todayKey) {
        days.push(emptyDayStat(dateKey, timeZone));
        continue;
      }
      const { dayStart, dayEnd } = getDayBoundsForDateKey(dateKey, timeZone);
      days.push(
        buildDayStat(
          dateKey,
          dayStart,
          dayEnd,
          args.now,
          timeZone,
          feeds,
          diapers,
          pumps,
          sleepEntries
        )
      );
    }

    // Average over days that have started (exclude future placeholders).
    const daysForAvg = days.filter((d) => d.date <= todayKey);
    const totalSleep = daysForAvg.reduce((sum, d) => sum + d.sleepMinutes, 0);
    const avgSleepMinutesPerDay =
      daysForAvg.length > 0
        ? Math.round(totalSleep / daysForAvg.length)
        : 0;


    return {
      days,
      weekStartKey,
      weekEndKey,
      endDateKey: weekEndKey,
      avgSleepMinutesPerDay,
      timezone: timeZone,
    };
  },
});

export const getDailyStats = query({
  args: {
    secretLink: v.string(),
    actingCaregiverName: v.string(),
    dateKey: v.string(), // YYYY-MM-DD in Asia/Singapore
    now: v.number(),
  },
  returns: v.object({
    day: dayStatValidator,
    timezone: v.string(),
  }),
  handler: async (ctx, args) => {
    const { tracker } = await verifyCaregiver(
      ctx,
      args.secretLink,
      args.actingCaregiverName
    );
    const timeZone = resolveTrackerTimezone(tracker);
    const { dayStart, dayEnd } = getDayBoundsForDateKey(args.dateKey, timeZone);

    const feeds = await ctx.db
      .query("feedEntries")
      .withIndex("by_tracker_and_time", (q) =>
        q.eq("trackerId", tracker._id).gte("timestamp", dayStart)
      )
      .filter((q) => q.lt(q.field("timestamp"), dayEnd))
      .collect();

    const diapers = await ctx.db
      .query("diaperEntries")
      .withIndex("by_tracker_and_time", (q) =>
        q.eq("trackerId", tracker._id).gte("timestamp", dayStart)
      )
      .filter((q) => q.lt(q.field("timestamp"), dayEnd))
      .collect();

    const pumps = await ctx.db
      .query("pumpEntries")
      .withIndex("by_tracker_and_time", (q) =>
        q.eq("trackerId", tracker._id).gte("timestamp", dayStart)
      )
      .filter((q) => q.lt(q.field("timestamp"), dayEnd))
      .collect();

    const sleepEntries = await ctx.db
      .query("sleepEntries")
      .withIndex("by_tracker_and_start", (q) =>
        q
          .eq("trackerId", tracker._id)
          .gte("startTime", dayStart - 24 * 60 * 60 * 1000)
      )
      .collect();

    const day = buildDayStat(
      args.dateKey,
      dayStart,
      dayEnd,
      args.now,
      timeZone,
      feeds,
      diapers,
      pumps,
      sleepEntries
    );

    return { day, timezone: timeZone };
  },
});

const feedingWindowValidator = v.object({
  feedCount: v.number(),
  bottleCount: v.number(),
  breastCount: v.number(),
  totalMl: v.number(),
  formulaMl: v.number(),
  breastmilkMl: v.number(),
  untypedMl: v.number(),
  avgMl: v.union(v.number(), v.null()),
  avgIntervalMinutes: v.union(v.number(), v.null()),
  avgDurationMinutes: v.union(v.number(), v.null()),
});

const feedDirectionValidator = v.union(
  v.literal("up"),
  v.literal("down"),
  v.literal("same"),
  v.literal("na")
);

type FeedingWindow = {
  feedCount: number;
  bottleCount: number;
  breastCount: number;
  totalMl: number;
  formulaMl: number;
  breastmilkMl: number;
  untypedMl: number;
  avgMl: number | null;
  avgIntervalMinutes: number | null;
  avgDurationMinutes: number | null;
};

type FeedRow = {
  timestamp: number;
  type: string;
  amount?: number;
  bottleMilk?: "formula" | "breastmilk";
  notes?: string;
  durationMinutes?: number;
  duration?: number;
};

function summarizeFeeds(feeds: FeedRow[]): FeedingWindow {
  const sorted = [...feeds]
    .filter((feed) => feed.type === "breast" || feed.type === "bottle")
    .sort((a, b) => a.timestamp - b.timestamp);
  let formulaMl = 0;
  let breastmilkMl = 0;
  let untypedMl = 0;
  let amountFeedCount = 0;
  let bottleCount = 0;
  let breastCount = 0;
  let durationSum = 0;
  let durationCount = 0;

  for (const feed of sorted) {
    if (feed.type === "breast") breastCount += 1;
    else if (feed.type === "bottle") bottleCount += 1;

    const minutes = feed.durationMinutes ?? feed.duration;
    if (minutes != null && minutes > 0 && Number.isFinite(minutes)) {
      durationSum += minutes;
      durationCount += 1;
    }

    if (feed.type === "bottle" && feed.amount != null && feed.amount > 0) {
      amountFeedCount += 1;
      const kind = bottleMilkKind(feed);
      if (kind === "formula") formulaMl += feed.amount;
      else if (kind === "breastmilk") breastmilkMl += feed.amount;
      else untypedMl += feed.amount;
    }
  }

  const totalMl = formulaMl + breastmilkMl + untypedMl;
  let avgIntervalMinutes: number | null = null;
  if (sorted.length >= 2) {
    let gapSum = 0;
    let gaps = 0;
    for (let i = 1; i < sorted.length; i += 1) {
      const current = sorted[i];
      const previous = sorted[i - 1];
      if (!current || !previous) continue;
      const delta = current.timestamp - previous.timestamp;
      if (delta > 0) {
        gapSum += delta / 60000;
        gaps += 1;
      }
    }
    if (gaps > 0) avgIntervalMinutes = Math.round(gapSum / gaps);
  }

  return {
    feedCount: sorted.length,
    bottleCount,
    breastCount,
    totalMl,
    formulaMl,
    breastmilkMl,
    untypedMl,
    avgMl: amountFeedCount > 0 ? Math.round(totalMl / amountFeedCount) : null,
    avgIntervalMinutes,
    avgDurationMinutes:
      durationCount > 0 ? Math.round(durationSum / durationCount) : null,
  };
}

type FeedDirection = "up" | "down" | "same" | "na";

function compareNumber(
  current: number,
  previous: number,
  absoluteSlack: number
): Exclude<FeedDirection, "na"> {
  const diff = current - previous;
  const baseline = Math.max(Math.abs(previous), 1);
  if (Math.abs(diff) <= absoluteSlack || Math.abs(diff) / baseline <= 0.1) {
    return "same";
  }
  return diff > 0 ? "up" : "down";
}

/**
 * Plain-language feeding numbers for Insights.
 * Daily: the selected Singapore day vs the day before.
 * Weekly: the 7 days ending on dateKey vs the previous 7 days.
 */
export const getFeedingTrend = query({
  args: {
    secretLink: v.string(),
    actingCaregiverName: v.string(),
    mode: v.union(v.literal("daily"), v.literal("weekly")),
    dateKey: v.string(),
  },
  returns: v.object({
    mode: v.union(v.literal("daily"), v.literal("weekly")),
    dateKey: v.string(),
    current: feedingWindowValidator,
    previous: feedingWindowValidator,
    countDirection: feedDirectionValidator,
    volumeDirection: feedDirectionValidator,
    intervalDirection: feedDirectionValidator,
  }),
  handler: async (ctx, args) => {
    const { tracker } = await verifyCaregiver(
      ctx,
      args.secretLink,
      args.actingCaregiverName
    );
    const timeZone = resolveTrackerTimezone(tracker);
    const currentEndKey = args.dateKey;
    const currentStartKey =
      args.mode === "daily"
        ? currentEndKey
        : shiftDateKey(currentEndKey, -6);
    const previousEndKey = shiftDateKey(currentStartKey, -1);
    const previousStartKey =
      args.mode === "daily"
        ? previousEndKey
        : shiftDateKey(previousEndKey, -6);

    const { dayStart: fetchStart } = getDayBoundsForDateKey(
      previousStartKey,
      timeZone
    );
    const { dayEnd: fetchEnd } = getDayBoundsForDateKey(currentEndKey, timeZone);
    const { dayStart: currentStart } = getDayBoundsForDateKey(
      currentStartKey,
      timeZone
    );
    const { dayStart: previousStart } = getDayBoundsForDateKey(
      previousStartKey,
      timeZone
    );
    const { dayEnd: previousEnd } = getDayBoundsForDateKey(
      previousEndKey,
      timeZone
    );

    const feeds = await ctx.db
      .query("feedEntries")
      .withIndex("by_tracker_and_time", (q) =>
        q
          .eq("trackerId", tracker._id)
          .gte("timestamp", fetchStart)
          .lt("timestamp", fetchEnd)
      )
      .collect();

    const current = summarizeFeeds(
      feeds.filter(
        (feed) => feed.timestamp >= currentStart && feed.timestamp < fetchEnd
      )
    );
    const previous = summarizeFeeds(
      feeds.filter(
        (feed) => feed.timestamp >= previousStart && feed.timestamp < previousEnd
      )
    );

    const canCompare = current.feedCount >= 2 && previous.feedCount >= 2;
    const countDirection: FeedDirection = canCompare
      ? compareNumber(current.feedCount, previous.feedCount, 0)
      : "na";
    const volumeDirection: FeedDirection =
      canCompare && (current.totalMl > 0 || previous.totalMl > 0)
        ? compareNumber(current.totalMl, previous.totalMl, 0)
        : "na";
    const intervalDirection: FeedDirection =
      canCompare &&
      current.avgIntervalMinutes != null &&
      previous.avgIntervalMinutes != null
        ? compareNumber(
            current.avgIntervalMinutes,
            previous.avgIntervalMinutes,
            15
          )
        : "na";

    return {
      mode: args.mode,
      dateKey: args.dateKey,
      current,
      previous,
      countDirection,
      volumeDirection,
      intervalDirection,
    };
  },
});
