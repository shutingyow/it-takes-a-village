import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/**
 * A live feed timer that has not been refreshed for this long is treated as
 * orphaned (device lost, app killed, timer never saved) and ignored/cleared.
 */
export const FEED_SESSION_STALE_MS = 3 * 60 * 60_000;

/** Devices that still hold the timer refresh `updatedAt` at this cadence. */
export const FEED_SESSION_HEARTBEAT_MS = 10 * 60_000;

export type ActiveFeedSession = NonNullable<Doc<"trackers">["activeFeedSession"]>;

export function isFeedSessionStale(
  session: ActiveFeedSession,
  now: number
): boolean {
  return now - session.updatedAt > FEED_SESSION_STALE_MS;
}

/** The session if it is still live; null when missing or orphaned. */
export function liveFeedSession(
  session: ActiveFeedSession | undefined,
  now: number
): ActiveFeedSession | null {
  if (!session) return null;
  return isFeedSessionStale(session, now) ? null : session;
}

/**
 * Remove the live session and remember its startedAt so a device that still
 * holds the old local timer cannot re-create it. Returns true if one existed.
 */
export async function endFeedSession(
  ctx: MutationCtx,
  tracker: Doc<"trackers">
): Promise<boolean> {
  const session = tracker.activeFeedSession;
  if (!session) return false;
  await ctx.db.patch(tracker._id, {
    activeFeedSession: undefined,
    lastClearedFeedStartedAt: session.startedAt,
  });
  return true;
}

/** The feed already saved from the timer that started at `startedAt`, if any. */
export async function feedSavedFromTimer(
  ctx: MutationCtx,
  trackerId: Id<"trackers">,
  startedAt: number
) {
  return await ctx.db
    .query("feedEntries")
    .withIndex("by_tracker_and_timer_start", (q) =>
      q.eq("trackerId", trackerId).eq("timerStartedAt", startedAt)
    )
    .first();
}
