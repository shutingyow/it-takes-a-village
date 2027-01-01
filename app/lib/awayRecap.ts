"use client";

import { useCallback, useEffect, useState } from "react";

/** Shorter gaps than this don't get a recap. */
export const MIN_AWAY_MS = 30 * 60_000;
/** After a long break, only look back this far. */
export const MAX_AWAY_MS = 24 * 60 * 60_000;
const HEARTBEAT_MS = 30_000;

export interface AwayWindow {
  since: number;
  until: number;
  /** True when the real gap was longer than MAX_AWAY_MS. */
  capped: boolean;
}

/** Per device + village + caregiver. */
function lastLookedKey(secretLink: string, caregiver: string): string {
  return `lastLooked:${secretLink}:${caregiver}`;
}

function readLastLooked(key: string): number | null {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeLastLooked(key: string, at: number): void {
  try {
    localStorage.setItem(key, String(at));
  } catch {
    // Storage full or blocked — no recap, nothing else breaks.
  }
}

/**
 * A recap that hasn't been dismissed is kept for a short while, so a reload
 * (pull to refresh, the phone restarting the page) doesn't lose it.
 */
function pendingKey(key: string): string {
  return `${key}:recap`;
}

function readPending(key: string, now: number): AwayWindow | null {
  try {
    const raw = localStorage.getItem(pendingKey(key));
    if (!raw) return null;
    const saved = JSON.parse(raw) as AwayWindow;
    return now - saved.until < MIN_AWAY_MS ? saved : null;
  } catch {
    return null;
  }
}

function writePending(key: string, value: AwayWindow | null): void {
  try {
    if (value) {
      localStorage.setItem(pendingKey(key), JSON.stringify(value));
    } else {
      localStorage.removeItem(pendingKey(key));
    }
  } catch {
    // Same as above: the recap just won't survive a reload.
  }
}

/**
 * Tracks when this caregiver last had the village open on this device, and
 * returns the gap to recap when they come back after MIN_AWAY_MS or more.
 * First open (no saved time) only saves the time.
 * Pass `null` for `caregiver` until the village screen is actually showing.
 */
export function useAwayRecap(secretLink: string, caregiver: string | null) {
  const [found, setFound] = useState<(AwayWindow & { key: string }) | null>(
    null
  );
  const key = caregiver ? lastLookedKey(secretLink, caregiver) : null;

  useEffect(() => {
    if (!key) return;

    const look = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      const last = readLastLooked(key);
      let gap: AwayWindow | null = null;
      if (last !== null && now - last >= MIN_AWAY_MS) {
        gap = {
          since: Math.max(last, now - MAX_AWAY_MS),
          until: now,
          capped: now - last > MAX_AWAY_MS,
        };
        writePending(key, gap);
      } else {
        gap = readPending(key, now);
      }
      writeLastLooked(key, now);
      if (!gap) return;
      const next = { key, ...gap };
      setFound((prev) =>
        prev?.key === key && prev.until === next.until ? prev : next
      );
    };

    const leave = () => {
      const now = Date.now();
      const last = readLastLooked(key);
      // A device that slept with the page open can fire this hours later;
      // keep the old time then, so the next look still sees the gap.
      if (last === null || now - last < MIN_AWAY_MS) writeLastLooked(key, now);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") look();
      else leave();
    };

    look();
    // The heartbeat also catches a sleeping laptop that never went "hidden".
    const interval = setInterval(look, HEARTBEAT_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", look);
    window.addEventListener("pagehide", leave);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", look);
      window.removeEventListener("pagehide", leave);
    };
  }, [key]);

  const dismiss = useCallback(() => {
    if (key) writePending(key, null);
    setFound(null);
  }, [key]);

  return {
    awayWindow: found && found.key === key ? found : null,
    dismiss,
  };
}
