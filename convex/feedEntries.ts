import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  getTrackerBySecret,
  requireOwnedEntry,
  verifyCaregiver,
} from "./lib/caregivers";
import { isMilkFeed } from "./lib/feeds";
import { endFeedSession, feedSavedFromTimer } from "./lib/feedSession";
import {
  assertNonNegative,
  assertNotFarFuture,
  assertPositive,
} from "./lib/entryValidation";
import { deleteStorageIds } from "./lib/storageCleanup";
import {
  SOLIDS_AMOUNT_MAX,
  englishFoodList,
  feedingStyleValidator,
  normalizeFoods,
  solidsTextureValidator,
  solidsUnitValidator,
  type FeedingStyle,
  type SolidsTexture,
  type SolidsUnit,
} from "./lib/solids";
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";

async function scheduleFeedPush(
  ctx: MutationCtx,
  trackerId: Id<"trackers">
) {
  const tracker = await ctx.db.get(trackerId);
  const recent = await ctx.db
    .query("feedEntries")
    .withIndex("by_tracker_and_time", (q) => q.eq("trackerId", trackerId))
    .order("desc")
    .take(40);
  const lastMilk = recent.find((f) => isMilkFeed(f.type));
  await ctx.scheduler.runAfter(0, internal.apns.notifyFeedChanged, {
    trackerId,
    lastFeedAt: lastMilk?.timestamp ?? null,
    babyName: tracker?.babyName,
  });
}

const feedTypeValidator = v.union(
  v.literal("breast"),
  v.literal("bottle"),
  v.literal("solids")
);

const bottleTemperatureValidator = v.union(
  v.literal("room"),
  v.literal("warm40")
);

const bottleMilkValidator = v.union(
  v.literal("formula"),
  v.literal("breastmilk")
);

/** Optional minutes. Non-positive or non-finite values are treated as unset. */
function storedDurationMinutes(
  durationMinutes: number | undefined,
  duration: number | undefined
): number | undefined {
  const raw = durationMinutes ?? duration;
  if (raw === undefined || !Number.isFinite(raw) || raw <= 0) return undefined;
  return Math.min(24 * 60, Math.round(raw));
}

function inferBottleMilkFromNotes(
  notes: string | undefined
): "formula" | "breastmilk" | null {
  if (!notes) return null;
  const lower = notes.toLowerCase();
  if (lower.includes("breastmilk") || lower.includes("breast milk")) {
    return "breastmilk";
  }
  if (lower.includes("formula")) {
    return "formula";
  }
  return null;
}

function normalizeFoodName(foodName: string | undefined): string | undefined {
  const trimmed = foodName?.trim();
  return trimmed ? trimmed : undefined;
}

function storedAmountGrams(amountGrams: number | undefined): number | undefined {
  if (amountGrams === undefined || !Number.isFinite(amountGrams) || amountGrams <= 0) {
    return undefined;
  }
  return Math.min(SOLIDS_AMOUNT_MAX.g, Math.round(amountGrams));
}

type SolidsArgs = {
  foodName?: string;
  foods?: string[];
  amountGrams?: number;
  solidsAmount?: number;
  solidsUnit?: SolidsUnit;
  texture?: SolidsTexture;
  feedingStyle?: FeedingStyle;
};

/** Stored solids fields. An amount is either grams or ml/spoonfuls/bowls. */
function storedSolids(args: SolidsArgs): SolidsArgs {
  const foods = normalizeFoods(args.foods);
  let amount: number | undefined;
  if (args.solidsUnit && args.solidsAmount !== undefined) {
    const rounded = Math.round(args.solidsAmount * 10) / 10;
    if (Number.isFinite(rounded) && rounded > 0) {
      amount = Math.min(SOLIDS_AMOUNT_MAX[args.solidsUnit], rounded);
    }
  }
  return {
    foods,
    foodName: foods ? englishFoodList(foods) : normalizeFoodName(args.foodName),
    amountGrams:
      amount === undefined ? storedAmountGrams(args.amountGrams) : undefined,
    solidsAmount: amount,
    solidsUnit: amount === undefined ? undefined : args.solidsUnit,
    texture: args.texture,
    feedingStyle: args.feedingStyle,
  };
}

/**
 * A tab opened before the newer solids fields existed sends no `foods`. Keep
 * what it can't see instead of wiping it on edit.
 */
function keepUnsentSolids(
  args: SolidsArgs,
  existing: Doc<"feedEntries">
): SolidsArgs {
  if (args.foods !== undefined || existing.type !== "solids") return args;
  const sameFood =
    normalizeFoodName(args.foodName) === normalizeFoodName(existing.foodName);
  const keepAmount = args.amountGrams === undefined;
  return {
    ...args,
    foods: sameFood ? existing.foods : undefined,
    solidsAmount: keepAmount ? existing.solidsAmount : undefined,
    solidsUnit: keepAmount ? existing.solidsUnit : undefined,
    texture: existing.texture,
    feedingStyle: existing.feedingStyle,
  };
}

// Create a feed entry
export const create = mutation({
  args: {
    secretLink: v.string(),
    actingCaregiverName: v.string(),
    type: feedTypeValidator,
    side: v.optional(v.union(v.literal("left"), v.literal("right"))),
    duration: v.optional(v.number()),
    durationMinutes: v.optional(v.number()),
    amount: v.optional(v.number()),
    bottleMilk: v.optional(bottleMilkValidator),
    bottleTemperature: v.optional(bottleTemperatureValidator),
    foodName: v.optional(v.string()),
    foods: v.optional(v.array(v.string())),
    amountGrams: v.optional(v.number()),
    solidsAmount: v.optional(v.number()),
    solidsUnit: v.optional(solidsUnitValidator),
    texture: v.optional(solidsTextureValidator),
    feedingStyle: v.optional(feedingStyleValidator),
    timestamp: v.number(),
    notes: v.optional(v.string()),
    photoIds: v.optional(v.array(v.id("_storage"))),
    /** startedAt of the live timer this feed came from. */
    timerStartedAt: v.optional(v.number()),
    /** Ending a timer this device is not running; it must still be live. */
    joinedTimer: v.optional(v.boolean()),
  },
  returns: v.id("feedEntries"),
  handler: async (ctx, args) => {
    const { tracker } = await verifyCaregiver(
      ctx,
      args.secretLink,
      args.actingCaregiverName
    );
    assertNotFarFuture(args.timestamp);
    assertNonNegative(args.durationMinutes ?? args.duration, "Duration");
    if (args.type === "bottle") {
      assertPositive(args.amount, "Bottle amount");
      if (!args.bottleMilk) {
        throw new Error("Choose breast milk or formula");
      }
    }
    if (args.type === "solids") {
      assertNonNegative(args.amountGrams, "Solids amount");
      assertNonNegative(args.solidsAmount, "Solids amount");
    }

    // Mutations are serialized, so the first save of a timer wins.
    const session = tracker.activeFeedSession;
    if (args.timerStartedAt !== undefined) {
      const saved = await feedSavedFromTimer(
        ctx,
        tracker._id,
        args.timerStartedAt
      );
      if (saved) {
        throw new ConvexError({
          code: "feed_timer_saved",
          caregiverName: saved.caregiverName,
        });
      }
      if (args.joinedTimer && session?.startedAt !== args.timerStartedAt) {
        throw new ConvexError({ code: "feed_timer_ended" });
      }
    }

    const minutes =
      args.type === "solids"
        ? undefined
        : storedDurationMinutes(args.durationMinutes, args.duration);
    const id = await ctx.db.insert("feedEntries", {
      trackerId: tracker._id,
      caregiverName: args.actingCaregiverName.trim(),
      type: args.type,
      side: args.type === "breast" ? args.side : undefined,
      duration: minutes,
      durationMinutes: minutes,
      amount: args.type === "bottle" ? args.amount : undefined,
      bottleMilk: args.type === "bottle" ? args.bottleMilk : undefined,
      bottleTemperature:
        args.type === "bottle" ? args.bottleTemperature : undefined,
      ...(args.type === "solids" ? storedSolids(args) : {}),
      timestamp: args.timestamp,
      notes: args.notes,
      photoIds: args.photoIds,
      timerStartedAt: args.timerStartedAt,
    });
    // A manually logged feed ends the shared live timer; a timed feed only ends
    // its own. Push even for solids so the "Feed ongoing" Live Activity flips
    // back to "Last feed" on every device.
    const endsSession =
      args.timerStartedAt === undefined ||
      session?.startedAt === args.timerStartedAt;
    const hadLiveSession = endsSession
      ? await endFeedSession(ctx, tracker)
      : false;
    if (isMilkFeed(args.type) || hadLiveSession) {
      await scheduleFeedPush(ctx, tracker._id);
    }
    return id;
  },
});

// Get recent feed entries for a tracker
export const getRecent = query({
  args: {
    secretLink: v.string(),
    actingCaregiverName: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { tracker } = await verifyCaregiver(
      ctx,
      args.secretLink,
      args.actingCaregiverName
    );
    const limit = args.limit ?? 50;

    return await ctx.db
      .query("feedEntries")
      .withIndex("by_tracker_and_time", (q) => q.eq("trackerId", tracker._id))
      .order("desc")
      .take(limit);
  },
});

/** Recent milk feeds only (nursing / bottle). Solids never move the milk clock. */
export const getRecentMilk = query({
  args: {
    secretLink: v.string(),
    actingCaregiverName: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { tracker } = await verifyCaregiver(
      ctx,
      args.secretLink,
      args.actingCaregiverName
    );
    const limit = args.limit ?? 50;
    const recent = await ctx.db
      .query("feedEntries")
      .withIndex("by_tracker_and_time", (q) => q.eq("trackerId", tracker._id))
      .order("desc")
      .take(Math.max(limit * 4, 40));
    return recent.filter((feed) => isMilkFeed(feed.type)).slice(0, limit);
  },
});

/** Last milk feed (nursing / bottle). Skips solids. */
export const getLast = query({
  args: {
    secretLink: v.string(),
    actingCaregiverName: v.string(),
  },
  handler: async (ctx, args) => {
    const { tracker } = await verifyCaregiver(
      ctx,
      args.secretLink,
      args.actingCaregiverName
    );
    const recent = await ctx.db
      .query("feedEntries")
      .withIndex("by_tracker_and_time", (q) => q.eq("trackerId", tracker._id))
      .order("desc")
      .take(40);
    return recent.find((feed) => isMilkFeed(feed.type)) ?? null;
  },
});

// Update a feed entry (full replace of editable fields)
export const update = mutation({
  args: {
    secretLink: v.string(),
    actingCaregiverName: v.string(),
    entryId: v.id("feedEntries"),
    type: feedTypeValidator,
    side: v.optional(v.union(v.literal("left"), v.literal("right"))),
    duration: v.optional(v.number()),
    durationMinutes: v.optional(v.number()),
    amount: v.optional(v.number()),
    bottleMilk: v.optional(bottleMilkValidator),
    bottleTemperature: v.optional(bottleTemperatureValidator),
    foodName: v.optional(v.string()),
    foods: v.optional(v.array(v.string())),
    amountGrams: v.optional(v.number()),
    solidsAmount: v.optional(v.number()),
    solidsUnit: v.optional(solidsUnitValidator),
    texture: v.optional(solidsTextureValidator),
    feedingStyle: v.optional(feedingStyleValidator),
    timestamp: v.number(),
    notes: v.optional(v.string()),
    photoIds: v.optional(v.array(v.id("_storage"))),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { entry: existing } = await requireOwnedEntry(
      ctx,
      args.secretLink,
      args.actingCaregiverName,
      args.entryId,
      "Feed entry not found"
    );

    assertNotFarFuture(args.timestamp);
    assertNonNegative(args.durationMinutes ?? args.duration, "Duration");
    if (args.type === "bottle") {
      assertPositive(args.amount, "Bottle amount");
      if (!args.bottleMilk) {
        throw new Error("Choose breast milk or formula");
      }
    }
    if (args.type === "solids") {
      assertNonNegative(args.amountGrams, "Solids amount");
      assertNonNegative(args.solidsAmount, "Solids amount");
    }

    const minutes =
      args.type === "solids"
        ? undefined
        : storedDurationMinutes(args.durationMinutes, args.duration);

    await ctx.db.replace(args.entryId, {
      trackerId: existing.trackerId,
      caregiverName: existing.caregiverName,
      type: args.type,
      side: args.type === "breast" ? args.side : undefined,
      duration: minutes,
      durationMinutes: minutes,
      amount: args.type === "bottle" ? args.amount : undefined,
      bottleMilk: args.type === "bottle" ? args.bottleMilk : undefined,
      bottleTemperature:
        args.type === "bottle" ? args.bottleTemperature : undefined,
      ...(args.type === "solids"
        ? storedSolids(keepUnsentSolids(args, existing))
        : {}),
      timestamp: args.timestamp,
      notes: args.notes,
      photoIds: args.photoIds,
      timerStartedAt: existing.timerStartedAt,
    });
    if (isMilkFeed(args.type) || isMilkFeed(existing.type)) {
      await scheduleFeedPush(ctx, existing.trackerId);
    }
    return null;
  },
});

// Delete a feed entry
export const remove = mutation({
  args: {
    secretLink: v.string(),
    actingCaregiverName: v.string(),
    entryId: v.id("feedEntries"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { entry: existing } = await requireOwnedEntry(
      ctx,
      args.secretLink,
      args.actingCaregiverName,
      args.entryId,
      "Feed entry not found"
    );
    await deleteStorageIds(ctx, existing.photoIds);
    await ctx.db.delete(args.entryId);
    if (isMilkFeed(existing.type)) {
      await scheduleFeedPush(ctx, existing.trackerId);
    }
    return null;
  },
});

/**
 * One-off: set bottleMilk from notes for bottle feeds missing the field.
 * Pass secretLink to limit to one tracker; omit to backfill all trackers.
 */
export const backfillBottleMilk = internalMutation({
  args: {
    secretLink: v.optional(v.string()),
  },
  returns: v.object({
    scanned: v.number(),
    bottleMissing: v.number(),
    updated: v.number(),
    formula: v.number(),
    breastmilk: v.number(),
    unmatched: v.number(),
  }),
  handler: async (ctx, args) => {
    let feeds;
    if (args.secretLink) {
      const tracker = await getTrackerBySecret(ctx, args.secretLink);
      if (!tracker) {
        throw new Error("Tracker not found");
      }
      feeds = await ctx.db
        .query("feedEntries")
        .withIndex("by_tracker", (q) => q.eq("trackerId", tracker._id))
        .collect();
    } else {
      feeds = await ctx.db.query("feedEntries").collect();
    }

    let bottleMissing = 0;
    let updated = 0;
    let formula = 0;
    let breastmilk = 0;
    let unmatched = 0;

    for (const feed of feeds) {
      if (feed.type !== "bottle") continue;
      if (feed.bottleMilk === "formula" || feed.bottleMilk === "breastmilk") {
        continue;
      }
      bottleMissing += 1;
      const inferred = inferBottleMilkFromNotes(feed.notes);
      if (!inferred) {
        unmatched += 1;
        continue;
      }
      await ctx.db.patch(feed._id, { bottleMilk: inferred });
      updated += 1;
      if (inferred === "formula") formula += 1;
      else breastmilk += 1;
    }

    return {
      scanned: feeds.length,
      bottleMissing,
      updated,
      formula,
      breastmilk,
      unmatched,
    };
  },
});

/** Count bottle milk kinds for a tracker (post-backfill verification). */
export const bottleMilkStats = query({
  args: {
    secretLink: v.string(),
    actingCaregiverName: v.string(),
  },
  returns: v.object({
    bottleTotal: v.number(),
    formula: v.number(),
    breastmilk: v.number(),
    missing: v.number(),
  }),
  handler: async (ctx, args) => {
    const { tracker } = await verifyCaregiver(
      ctx,
      args.secretLink,
      args.actingCaregiverName
    );
    const feeds = await ctx.db
      .query("feedEntries")
      .withIndex("by_tracker", (q) => q.eq("trackerId", tracker._id))
      .collect();

    let bottleTotal = 0;
    let formula = 0;
    let breastmilk = 0;
    let missing = 0;
    for (const feed of feeds) {
      if (feed.type !== "bottle") continue;
      bottleTotal += 1;
      if (feed.bottleMilk === "formula") formula += 1;
      else if (feed.bottleMilk === "breastmilk") breastmilk += 1;
      else missing += 1;
    }
    return { bottleTotal, formula, breastmilk, missing };
  },
});
