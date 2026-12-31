/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as ResendOTPPasswordReset from "../ResendOTPPasswordReset.js";
import type * as accountDeletion from "../accountDeletion.js";
import type * as activityEntries from "../activityEntries.js";
import type * as apns from "../apns.js";
import type * as apnsHelpers from "../apnsHelpers.js";
import type * as appointments from "../appointments.js";
import type * as auth from "../auth.js";
import type * as dailySummary from "../dailySummary.js";
import type * as diaperEntries from "../diaperEntries.js";
import type * as diaryEntries from "../diaryEntries.js";
import type * as export_ from "../export.js";
import type * as feedEntries from "../feedEntries.js";
import type * as feedSessions from "../feedSessions.js";
import type * as growthEntries from "../growthEntries.js";
import type * as healthEntries from "../healthEntries.js";
import type * as history from "../history.js";
import type * as homeDashboard from "../homeDashboard.js";
import type * as http from "../http.js";
import type * as importBabyLog from "../importBabyLog.js";
import type * as lib_caregivers from "../lib/caregivers.js";
import type * as lib_clockSchedule from "../lib/clockSchedule.js";
import type * as lib_dayBounds from "../lib/dayBounds.js";
import type * as lib_entryValidation from "../lib/entryValidation.js";
import type * as lib_feedSchedule from "../lib/feedSchedule.js";
import type * as lib_feedSession from "../lib/feedSession.js";
import type * as lib_feeds from "../lib/feeds.js";
import type * as lib_pumpSchedule from "../lib/pumpSchedule.js";
import type * as lib_solids from "../lib/solids.js";
import type * as lib_storageCleanup from "../lib/storageCleanup.js";
import type * as milestones from "../milestones.js";
import type * as milkStash from "../milkStash.js";
import type * as momentEntries from "../momentEntries.js";
import type * as notes from "../notes.js";
import type * as passwordReset from "../passwordReset.js";
import type * as pumpEntries from "../pumpEntries.js";
import type * as pushRegistrations from "../pushRegistrations.js";
import type * as reminders from "../reminders.js";
import type * as sleepEntries from "../sleepEntries.js";
import type * as stats from "../stats.js";
import type * as supplyAlerts from "../supplyAlerts.js";
import type * as timetable from "../timetable.js";
import type * as trackers from "../trackers.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  ResendOTPPasswordReset: typeof ResendOTPPasswordReset;
  accountDeletion: typeof accountDeletion;
  activityEntries: typeof activityEntries;
  apns: typeof apns;
  apnsHelpers: typeof apnsHelpers;
  appointments: typeof appointments;
  auth: typeof auth;
  dailySummary: typeof dailySummary;
  diaperEntries: typeof diaperEntries;
  diaryEntries: typeof diaryEntries;
  export: typeof export_;
  feedEntries: typeof feedEntries;
  feedSessions: typeof feedSessions;
  growthEntries: typeof growthEntries;
  healthEntries: typeof healthEntries;
  history: typeof history;
  homeDashboard: typeof homeDashboard;
  http: typeof http;
  importBabyLog: typeof importBabyLog;
  "lib/caregivers": typeof lib_caregivers;
  "lib/clockSchedule": typeof lib_clockSchedule;
  "lib/dayBounds": typeof lib_dayBounds;
  "lib/entryValidation": typeof lib_entryValidation;
  "lib/feedSchedule": typeof lib_feedSchedule;
  "lib/feedSession": typeof lib_feedSession;
  "lib/feeds": typeof lib_feeds;
  "lib/pumpSchedule": typeof lib_pumpSchedule;
  "lib/solids": typeof lib_solids;
  "lib/storageCleanup": typeof lib_storageCleanup;
  milestones: typeof milestones;
  milkStash: typeof milkStash;
  momentEntries: typeof momentEntries;
  notes: typeof notes;
  passwordReset: typeof passwordReset;
  pumpEntries: typeof pumpEntries;
  pushRegistrations: typeof pushRegistrations;
  reminders: typeof reminders;
  sleepEntries: typeof sleepEntries;
  stats: typeof stats;
  supplyAlerts: typeof supplyAlerts;
  timetable: typeof timetable;
  trackers: typeof trackers;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
