import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";
import {
  feedingStyleValidator,
  solidsTextureValidator,
  solidsUnitValidator,
} from "./lib/solids";

const medicationReminderValidator = v.object({
  name: v.string(),
  intervalHours: v.number(),
  lastLoggedAt: v.optional(v.number()),
});

const pumpScheduleValidator = v.object({
  enabled: v.boolean(),
  times: v.array(v.string()), // "HH:mm" wall-clock times (fixed mode)
  amountMl: v.optional(v.number()),
  timezone: v.optional(v.string()), // e.g. "Asia/Singapore"
  /** Fixed clock slots (default) or every N hours after last pump. */
  mode: v.optional(v.union(v.literal("fixed"), v.literal("interval"))),
  /** Hours between pumps when mode is "interval" (e.g. 4). */
  intervalHours: v.optional(v.number()),
});

const scheduleSlotValidator = v.object({
  id: v.string(),
  time: v.string(),
  /** Free-text activity; optional for legacy rows that only had kind. */
  label: v.optional(v.string()),
  /** Soft link for What's due. Unset = don't remind. */
  kind: v.optional(
    v.union(v.literal("feed"), v.literal("nap"), v.literal("pump"))
  ),
  endTime: v.optional(v.string()),
  period: v.optional(v.union(v.literal("day"), v.literal("night"))),
  note: v.optional(v.string()),
});

const reminderScheduleValidator = v.object({
  slots: v.array(scheduleSlotValidator),
});

const loggedKindValidator = v.union(
  v.literal("feed"),
  v.literal("diaper"),
  v.literal("sleep"),
  v.literal("pump")
);

const diaperColourValidator = v.union(
  v.literal("yellow"),
  v.literal("green"),
  v.literal("brown"),
  v.literal("black"),
  v.literal("red"),
  v.literal("white"),
  v.literal("other")
);

const diaperConsistencyValidator = v.union(
  v.literal("seedy"),
  v.literal("loose"),
  v.literal("firm"),
  v.literal("watery"),
  v.literal("mucous"),
  v.literal("other")
);

export default defineSchema({
  ...authTables,

  // Tracker configuration
  trackers: defineTable({
    secretLink: v.string(), // Unique secret for access
    /** Convex Auth user who created the tracker (admin owner). Optional for legacy. */
    ownerUserId: v.optional(v.id("users")),
    babyName: v.optional(v.string()), // Optional baby name for personalization
    birthDate: v.optional(v.string()), // YYYY-MM-DD for age display
    /** Optional sex for growth percentiles / export. */
    sex: v.optional(
      v.union(
        v.literal("female"),
        v.literal("male"),
        v.literal("unspecified")
      )
    ),
    photoStorageId: v.optional(v.id("_storage")),
    /**
     * IANA timezone for village “today”, night feed window, diary dateKey,
     * and schedules (e.g. "Asia/Singapore"). Defaults applied when unset.
     */
    timezone: v.optional(v.string()),
    caregivers: v.optional(
      v.array(
        v.object({
          name: v.string(),
          role: v.union(v.literal("admin"), v.literal("caregiver")),
          /** Personal invite secret for this caregiver’s link. */
          inviteToken: v.optional(v.string()),
        })
      )
    ),
    caregiverNames: v.optional(v.array(v.string())), // legacy — migrated on read
    feedIntervalHours: v.optional(v.number()),
    /**
     * Longer overnight feed gap. When enabled, feeds logged inside the night
     * window (tracker timezone) use nightFeedIntervalHours.
     * Defaults applied in feedSchedule when unset.
     */
    nightFeedIntervalEnabled: v.optional(v.boolean()),
    nightFeedIntervalHours: v.optional(v.number()),
    /** Local HH:mm inclusive start, e.g. "22:00". */
    nightFeedWindowStart: v.optional(v.string()),
    /** Local HH:mm exclusive end, e.g. "07:00". */
    nightFeedWindowEnd: v.optional(v.string()),
    /** Minutes before due time to fire device notifications (0 = at due). Default 10. */
    notifyBeforeMinutes: v.optional(v.number()),
    /** When false, skip feed due notifications. Default true when unset. */
    feedRemindersEnabled: v.optional(v.boolean()),
    /** Typical awake time after a nap ends before the next nap is due (minutes). */
    wakeWindowMinutes: v.optional(v.number()),
    /** When false, skip nap wake-window notifications. Default true when unset. */
    napRemindersEnabled: v.optional(v.boolean()),
    reminderMode: v.optional(
      v.union(v.literal("interval"), v.literal("schedule"))
    ),
    reminderSchedule: v.optional(reminderScheduleValidator),
    medicationReminders: v.optional(v.array(medicationReminderValidator)),
    pumpSchedule: v.optional(pumpScheduleValidator),
    /**
     * What this village logs (set in new-village setup). Unset = legacy
     * behaviour: feed, diaper and sleep shown; pump follows pumpSchedule.enabled.
     */
    loggedKinds: v.optional(v.array(loggedKindValidator)),
    /**
     * Live feed timer shared across caregivers (Lock Screen + due banners).
     * Cleared when the feed is saved or the timer is reset.
     */
    activeFeedSession: v.optional(
      v.object({
        caregiverName: v.string(),
        startedAt: v.number(),
        status: v.union(v.literal("running"), v.literal("paused")),
        updatedAt: v.number(),
        /** Time counted before the current run, so others see pauses. */
        accumulatedMs: v.optional(v.number()),
        /** Set only while running. */
        segmentStartedAt: v.optional(v.number()),
      })
    ),
    /**
     * startedAt of the last feed session that was cancelled / saved / expired.
     * A device still holding that old local timer must not recreate it.
     */
    lastClearedFeedStartedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_secret", ["secretLink"])
    .index("by_owner", ["ownerUserId"]),

  // Feed entries
  feedEntries: defineTable({
    trackerId: v.id("trackers"),
    caregiverName: v.string(),
    type: v.union(
      v.literal("breast"),
      v.literal("bottle"),
      v.literal("solids")
    ),
    // Nursing (at-breast) fields
    side: v.optional(v.union(v.literal("left"), v.literal("right"))),
    duration: v.optional(v.number()), // minutes (kept in sync with durationMinutes)
    // How long this feed lasted. Optional so older rows stay valid. Both breast and bottle.
    durationMinutes: v.optional(v.number()),
    // Bottle feeding fields
    amount: v.optional(v.number()), // ml
    bottleMilk: v.optional(
      v.union(v.literal("formula"), v.literal("breastmilk"))
    ),
    bottleTemperature: v.optional(
      v.union(v.literal("room"), v.literal("warm40"))
    ),
    // Solids fields (does not move milk due). All optional so older rows stay valid.
    // `foodName` is the plain-text list; older rows have only this.
    foodName: v.optional(v.string()),
    foods: v.optional(v.array(v.string())), // preset ids or free text, max 20
    amountGrams: v.optional(v.number()),
    // Amount in ml / spoonfuls / bowls. Never set together with amountGrams.
    solidsAmount: v.optional(v.number()),
    solidsUnit: v.optional(solidsUnitValidator),
    texture: v.optional(solidsTextureValidator),
    feedingStyle: v.optional(feedingStyleValidator),
    timestamp: v.number(),
    notes: v.optional(v.string()),
    photoIds: v.optional(v.array(v.id("_storage"))),
    /** startedAt of the live timer this feed came from. One feed per timer. */
    timerStartedAt: v.optional(v.number()),
  })
    .index("by_tracker", ["trackerId"])
    .index("by_tracker_and_time", ["trackerId", "timestamp"])
    .index("by_tracker_and_timer_start", ["trackerId", "timerStartedAt"]),

  // Sleep entries
  sleepEntries: defineTable({
    trackerId: v.id("trackers"),
    caregiverName: v.string(),
    startTime: v.number(),
    endTime: v.optional(v.number()), // null if sleep is ongoing
    // Typed minutes, kept in sync with endTime when the caregiver enters a duration.
    durationMinutes: v.optional(v.number()),
    type: v.union(v.literal("nap"), v.literal("night")),
    notes: v.optional(v.string()),
    photoIds: v.optional(v.array(v.id("_storage"))),
  })
    .index("by_tracker", ["trackerId"])
    .index("by_tracker_and_start", ["trackerId", "startTime"])
    .index("by_tracker_active", ["trackerId", "endTime"]), // for finding active sleep

  // Diaper entries
  diaperEntries: defineTable({
    trackerId: v.id("trackers"),
    caregiverName: v.string(),
    type: v.union(v.literal("wet"), v.literal("dirty"), v.literal("both")),
    colour: v.optional(diaperColourValidator),
    consistency: v.optional(diaperConsistencyValidator),
    timestamp: v.number(),
    notes: v.optional(v.string()),
    photoIds: v.optional(v.array(v.id("_storage"))),
  })
    .index("by_tracker", ["trackerId"])
    .index("by_tracker_and_time", ["trackerId", "timestamp"]),

  // Pump entries
  pumpEntries: defineTable({
    trackerId: v.id("trackers"),
    caregiverName: v.string(),
    amount: v.number(), // ml
    side: v.optional(v.union(v.literal("left"), v.literal("right"), v.literal("both"))),
    timestamp: v.number(),
    notes: v.optional(v.string()),
    photoIds: v.optional(v.array(v.id("_storage"))),
  })
    .index("by_tracker", ["trackerId"])
    .index("by_tracker_and_time", ["trackerId", "timestamp"]),

  // Health entries
  healthEntries: defineTable({
    trackerId: v.id("trackers"),
    caregiverName: v.string(),
    type: v.union(
      v.literal("temperature"),
      v.literal("medication"),
      v.literal("weight"),
      v.literal("vaccine"),
      v.literal("spitup")
    ),
    // Temperature
    temperature: v.optional(v.number()), // Celsius
    // Medication / vitamins
    medicationName: v.optional(v.string()),
    dosage: v.optional(v.string()),
    // Weight (legacy — prefer growthEntries)
    weight: v.optional(v.number()), // kg
    // Vaccine
    vaccineName: v.optional(v.string()),
    timestamp: v.number(),
    notes: v.optional(v.string()),
  })
    .index("by_tracker", ["trackerId"])
    .index("by_tracker_and_time", ["trackerId", "timestamp"])
    .index("by_tracker_and_type", ["trackerId", "type"]),

  // Handover notes
  notes: defineTable({
    trackerId: v.id("trackers"),
    caregiverName: v.string(),
    content: v.string(),
    photoIds: v.array(v.id("_storage")), // Convex file storage IDs
    timestamp: v.number(),
  })
    .index("by_tracker", ["trackerId"])
    .index("by_tracker_and_time", ["trackerId", "timestamp"]),

  // One diary / feelings entry per calendar day (Asia/Singapore dateKey)
  diaryEntries: defineTable({
    trackerId: v.id("trackers"),
    dateKey: v.string(), // YYYY-MM-DD in Asia/Singapore
    content: v.string(),
    mood: v.optional(
      v.union(
        v.literal("happy"),
        v.literal("calm"),
        v.literal("tired"),
        v.literal("stressed"),
        v.literal("grateful")
      )
    ),
    caregiverName: v.string(),
    updatedAt: v.number(),
  }).index("by_tracker_and_date", ["trackerId", "dateKey"]),

  // Supply alerts
  supplyAlerts: defineTable({
    trackerId: v.id("trackers"),
    caregiverName: v.string(),
    item: v.string(),
    isActive: v.boolean(), // false when marked as restocked
    timestamp: v.number(),
  })
    .index("by_tracker", ["trackerId"])
    .index("by_tracker_active", ["trackerId", "isActive"]),

  // Appointments
  appointments: defineTable({
    trackerId: v.id("trackers"),
    caregiverName: v.string(),
    title: v.string(),
    date: v.number(),
    location: v.optional(v.string()),
    notes: v.optional(v.string()),
  })
    .index("by_tracker", ["trackerId"])
    .index("by_tracker_and_date", ["trackerId", "date"]),

  // Growth measurements — weight kg; height (length) & head circumference in cm
  growthEntries: defineTable({
    trackerId: v.id("trackers"),
    caregiverName: v.string(),
    date: v.string(), // YYYY-MM-DD
    weight: v.optional(v.number()), // kg
    length: v.optional(v.number()), // height/length in cm
    headCircumference: v.optional(v.number()), // cm
    measurementSource: v.optional(
      v.union(v.literal("home"), v.literal("clinic"))
    ),
    notes: v.optional(v.string()),
    timestamp: v.number(),
  })
    .index("by_tracker", ["trackerId"])
    .index("by_tracker_and_date", ["trackerId", "date"]),

  // Freezer / fridge milk bags (bag-by-bag stash)
  milkStashBags: defineTable({
    trackerId: v.id("trackers"),
    caregiverName: v.string(),
    amountMl: v.number(),
    status: v.union(
      v.literal("available"),
      v.literal("used"),
      v.literal("discarded")
    ),
    createdAt: v.number(),
    pumpedAt: v.optional(v.number()),
    pumpEntryId: v.optional(v.id("pumpEntries")),
    /** YYYY-MM-DD date the bag was frozen / put in stash. */
    frozenOn: v.optional(v.string()),
    /** @deprecated Prefer frozenOn — kept for older bags. */
    label: v.optional(v.string()),
    usedAt: v.optional(v.number()),
    usedByCaregiverName: v.optional(v.string()),
    notes: v.optional(v.string()),
  })
    .index("by_tracker", ["trackerId"])
    .index("by_tracker_and_status", ["trackerId", "status"])
    .index("by_tracker_and_created", ["trackerId", "createdAt"]),

  // ActivityKit Live Activity push tokens (lock-screen timers)
  liveActivityRegistrations: defineTable({
    trackerId: v.id("trackers"),
    activityId: v.string(),
    pushToken: v.string(), // hex
    deviceId: v.string(),
    /** "last-feed" | "last-pump" | "last-nap" — defaults to last-feed for older rows. */
    kind: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_tracker", ["trackerId"])
    .index("by_activity", ["activityId"])
    .index("by_device", ["deviceId"]),

  // APNs device tokens for silent wakes (reschedule local notifications)
  devicePushTokens: defineTable({
    trackerId: v.id("trackers"),
    token: v.string(),
    deviceId: v.string(),
    updatedAt: v.number(),
  })
    .index("by_tracker", ["trackerId"])
    .index("by_device", ["deviceId"]),

  // Timed play / care activities (tummy, playmat, shower, massage)
  activityEntries: defineTable({
    trackerId: v.id("trackers"),
    caregiverName: v.string(),
    kind: v.union(
      v.literal("tummy"),
      v.literal("playmat"),
      v.literal("shower"),
      v.literal("massage")
    ),
    timestamp: v.number(),
    durationMinutes: v.optional(v.number()),
    notes: v.optional(v.string()),
  })
    .index("by_tracker", ["trackerId"])
    .index("by_tracker_and_time", ["trackerId", "timestamp"]),

  // Short ad-hoc moments — separate from the daily diary and handover notes
  momentEntries: defineTable({
    trackerId: v.id("trackers"),
    caregiverName: v.string(),
    preset: v.optional(
      v.union(
        v.literal("kicked"),
        v.literal("smiled"),
        v.literal("rolled"),
        v.literal("temperature"),
        v.literal("sick")
      )
    ),
    text: v.optional(v.string()),
    timestamp: v.number(),
    notes: v.optional(v.string()),
  })
    .index("by_tracker", ["trackerId"])
    .index("by_tracker_and_time", ["trackerId", "timestamp"]),

  // Development milestones
  milestones: defineTable({
    trackerId: v.id("trackers"),
    title: v.string(),
    category: v.optional(v.string()),
    predefinedKey: v.optional(v.string()),
    isCustom: v.boolean(),
    achievedAt: v.optional(v.number()),
    sortOrder: v.number(),
  }).index("by_tracker", ["trackerId"]),
});
