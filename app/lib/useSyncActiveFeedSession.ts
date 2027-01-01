"use client";

import { useEffect, useRef } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import {
  clearFeedTimer,
  feedTimerStorageKey,
  getActiveFeedTimer,
  isFeedTimerRecording,
} from "@/app/lib/feedTimer";

/** Keep the server session fresh so a live timer never looks orphaned. */
const HEARTBEAT_MS = 5 * 60_000;

/**
 * Keeps Convex `activeFeedSession` in sync with this device's feed timer so
 * other caregivers' lock-screen timers / banners show "Feed ongoing".
 *
 * If the server says this timer was already cancelled or saved elsewhere, the
 * local timer is dropped instead of re-creating the session. Watching the
 * shared session makes that happen as soon as someone else ends it.
 */
export function useSyncActiveFeedSession(
  secretLink: string,
  actingCaregiverName: string | null | undefined
) {
  const setActive = useMutation(api.feedSessions.setActive);
  const clearActive = useMutation(api.feedSessions.clearActive);
  const wasRecording = useRef(false);
  const serverStartedAt = useQuery(
    api.feedSessions.getActive,
    actingCaregiverName ? { secretLink, actingCaregiverName } : "skip"
  )?.startedAt;

  useEffect(() => {
    if (!actingCaregiverName) return;

    const sync = () => {
      const recording = isFeedTimerRecording(secretLink);
      const timer = getActiveFeedTimer(secretLink);
      if (recording && timer?.feedStartedAt != null) {
        wasRecording.current = true;
        const startedAt = timer.feedStartedAt;
        void setActive({
          secretLink,
          actingCaregiverName,
          startedAt,
          status: timer.status === "paused" ? "paused" : "running",
          accumulatedMs: timer.accumulatedMs,
          segmentStartedAt:
            timer.status === "running"
              ? (timer.segmentStartedAt ?? undefined)
              : undefined,
        })
          .then((result) => {
            if (result !== "cancelled") return;
            // Only drop the timer we just reported (not a newer one).
            const current = getActiveFeedTimer(secretLink);
            if (current?.feedStartedAt === startedAt) {
              wasRecording.current = false;
              clearFeedTimer(feedTimerStorageKey(secretLink));
            }
          })
          .catch(() => {
            // Offline — next focus / heartbeat retries.
          });
        return;
      }
      if (wasRecording.current) {
        wasRecording.current = false;
        void clearActive({ secretLink, actingCaregiverName }).catch(() => {});
      }
    };

    sync();
    const heartbeat = window.setInterval(sync, HEARTBEAT_MS);
    window.addEventListener("feedTimerChanged", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener("feedTimerChanged", sync);
      window.removeEventListener("focus", sync);
    };
  }, [
    secretLink,
    actingCaregiverName,
    serverStartedAt,
    setActive,
    clearActive,
  ]);
}
