/**
 * What a village logs. Set in new-village setup (card 3).
 *
 * Unset (every village made before setup existed, or setup card skipped):
 * feed, diaper and sleep show; pump follows the pump reminder toggle.
 * Set: only the picked kinds show. Pump also shows if pump reminders are on.
 */
export type LoggedKind = "feed" | "diaper" | "sleep" | "pump";

export const ALL_LOGGED_KINDS: LoggedKind[] = [
  "feed",
  "diaper",
  "sleep",
  "pump",
];

/** Pre-checked on the setup card. Pump is off unless they pump. */
export const DEFAULT_LOGGED_KINDS: LoggedKind[] = ["feed", "diaper", "sleep"];

export type KindVisibility = Record<LoggedKind, boolean>;

export function resolveKindVisibility(
  loggedKinds: LoggedKind[] | undefined,
  pumpRemindersEnabled: boolean | undefined
): KindVisibility {
  if (!loggedKinds) {
    return {
      feed: true,
      diaper: true,
      sleep: true,
      pump: !!pumpRemindersEnabled,
    };
  }
  return {
    feed: loggedKinds.includes("feed"),
    diaper: loggedKinds.includes("diaper"),
    sleep: loggedKinds.includes("sleep"),
    pump: loggedKinds.includes("pump") || !!pumpRemindersEnabled,
  };
}
