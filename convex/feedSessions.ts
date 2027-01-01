import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { verifyCaregiver } from "./lib/caregivers";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { isMilkFeed } from "./lib/feeds";
import {
  FEED_SESSION_HEARTBEAT_MS,
  FEED_SESSION_STALE_MS,
  endFeedSession,
  feedSavedFromTimer,
  isFeedSessionStale,
  liveFeedSession,
} from "./lib/feedSession";

async function scheduleFeedLiveRestore(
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

async function scheduleFeedOngoingPush(
  ctx: MutationCtx,
  trackerId: Id<"trackers">,
  startedAt: number,
  caregiverName: string
) {
  const tracker = await ctx.db.get(trackerId);
  const baby = tracker?.babyName?.trim();
  const title = baby ? `${baby} · Feed ongoing` : "Feed ongoing";
  await ctx.scheduler.runAfter(0, internal.apns.notifyLiveActivityUpdate, {
    trackerId,
    kind: "last-feed",
    event: "update",
    title,
    subtitle: `Started by ${caregiverName}`,
    dueAtMs: startedAt,
    silentWake: true,
  });
}

const sessionValidator = v.object({
  caregiverName: v.string(),
  startedAt: v.number(),
  status: v.union(v.literal("running"), v.literal("paused")),
  updatedAt: v.number(),
  accumulatedMs: v.optional(v.number()),
  segmentStartedAt: v.optional(v.number()),
});

/** Check again just after a session could go stale, in case nobody heartbeats. */
async function scheduleStaleCheck(ctx: MutationCtx, trackerId: Id<"trackers">) {
  await ctx.scheduler.runAfter(
    FEED_SESSION_STALE_MS + 60_000,
    internal.feedSessions.expireIfStale,
    { trackerId }
  );
}

/** Active live feed timer for the village, if any (orphaned timers are hidden). */
export const getActive = query({
  args: {
    secretLink: v.string(),
    actingCaregiverName: v.string(),
  },
  returns: v.union(v.null(), sessionValidator),
  handler: async (ctx, args) => {
    const { tracker } = await verifyCaregiver(
      ctx,
      args.secretLink,
      args.actingCaregiverName
    );
    return liveFeedSession(tracker.activeFeedSession, Date.now());
  },
});

/**
 * Start or refresh the shared live feed timer.
 * - "ok": session is (still) this caregiver's
 * - "busy": another caregiver has a live timer; theirs is kept
 * - "cancelled": this timer was already cancelled/saved elsewhere; the
 *   device should drop its local timer
 */
export const setActive = mutation({
  args: {
    secretLink: v.string(),
    actingCaregiverName: v.string(),
    startedAt: v.number(),
    status: v.union(v.literal("running"), v.literal("paused")),
    accumulatedMs: v.optional(v.number()),
    segmentStartedAt: v.optional(v.number()),
  },
  returns: v.union(
    v.literal("ok"),
    v.literal("busy"),
    v.literal("cancelled")
  ),
  handler: async (ctx, args) => {
    const { tracker } = await verifyCaregiver(
      ctx,
      args.secretLink,
      args.actingCaregiverName
    );
    const caregiverName = args.actingCaregiverName.trim();
    const now = Date.now();
    const existing = liveFeedSession(tracker.activeFeedSession, now);

    // Checked before "busy" so an ended timer is dropped even if someone else
    // has started a new one since.
    if (
      tracker.lastClearedFeedStartedAt === args.startedAt ||
      (await feedSavedFromTimer(ctx, tracker._id, args.startedAt))
    ) {
      return "cancelled";
    }
    // Another caregiver already timing — don't steal the session.
    if (existing && existing.caregiverName !== caregiverName) {
      return "busy";
    }

    const unchanged =
      existing &&
      existing.startedAt === args.startedAt &&
      existing.status === args.status &&
      existing.accumulatedMs === args.accumulatedMs &&
      existing.segmentStartedAt === args.segmentStartedAt;
    if (unchanged) {
      // Heartbeat so a timer that is genuinely running never looks orphaned.
      if (now - existing.updatedAt > FEED_SESSION_HEARTBEAT_MS) {
        await ctx.db.patch(tracker._id, {
          activeFeedSession: { ...existing, updatedAt: now },
        });
        await scheduleStaleCheck(ctx, tracker._id);
      }
      return "ok";
    }

    const next = {
      caregiverName,
      startedAt: args.startedAt,
      status: args.status,
      updatedAt: now,
      accumulatedMs: args.accumulatedMs,
      segmentStartedAt: args.segmentStartedAt,
    };
    await ctx.db.patch(tracker._id, { activeFeedSession: next });
    await scheduleStaleCheck(ctx, tracker._id);
    // Pause/resume of the same feed shouldn't re-push the lock screen.
    if (!existing || existing.startedAt !== args.startedAt) {
      await scheduleFeedOngoingPush(
        ctx,
        tracker._id,
        next.startedAt,
        caregiverName
      );
    }
    return "ok";
  },
});

/** Clear the caller's own live feed timer (reset / save). */
export const clearActive = mutation({
  args: {
    secretLink: v.string(),
    actingCaregiverName: v.string(),
    /** When true, skip APNs restore (caller already scheduled feed push). */
    skipPush: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { tracker } = await verifyCaregiver(
      ctx,
      args.secretLink,
      args.actingCaregiverName
    );
    const session = tracker.activeFeedSession;
    if (!session) return null;

    const caregiverName = args.actingCaregiverName.trim();
    // Only the caregiver who started it may clear it here; anyone can use
    // `cancelActive`, and orphaned sessions are open to everyone.
    const owned =
      session.caregiverName === caregiverName ||
      isFeedSessionStale(session, Date.now());
    if (!owned) return null;

    await endFeedSession(ctx, tracker);
    if (!args.skipPush) {
      await scheduleFeedLiveRestore(ctx, tracker._id);
    }
    return null;
  },
});

/**
 * Cancel the live feed timer without logging a feed. Any village caregiver
 * can do this — the person who started it may be asleep or offline.
 */
export const cancelActive = mutation({
  args: {
    secretLink: v.string(),
    actingCaregiverName: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { tracker } = await verifyCaregiver(
      ctx,
      args.secretLink,
      args.actingCaregiverName
    );
    await endFeedSession(ctx, tracker);
    // Always push, even with no server session: a lock screen may still show
    // a stale "Feed ongoing" and this resets it to "Last feed".
    await scheduleFeedLiveRestore(ctx, tracker._id);
    return null;
  },
});

/** Clear an orphaned session once it has gone stale (scheduled from setActive). */
export const expireIfStale = internalMutation({
  args: { trackerId: v.id("trackers") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tracker = await ctx.db.get(args.trackerId);
    const session = tracker?.activeFeedSession;
    if (!tracker || !session) return null;
    if (!isFeedSessionStale(session, Date.now())) return null;
    await endFeedSession(ctx, tracker);
    await scheduleFeedLiveRestore(ctx, tracker._id);
    return null;
  },
});

/**
 * Operator tool: clear live feed sessions that started before `startedBeforeMs`
 * (e.g. a timer stuck on lock screens). Run with `npx convex run`.
 */
export const clearOrphaned = internalMutation({
  args: { startedBeforeMs: v.number() },
  returns: v.number(),
  handler: async (ctx, args) => {
    const trackers = await ctx.db.query("trackers").collect();
    let cleared = 0;
    for (const tracker of trackers) {
      const session = tracker.activeFeedSession;
      if (!session || session.startedAt >= args.startedBeforeMs) continue;
      await endFeedSession(ctx, tracker);
      await scheduleFeedLiveRestore(ctx, tracker._id);
      cleared += 1;
    }
    return cleared;
  },
});
