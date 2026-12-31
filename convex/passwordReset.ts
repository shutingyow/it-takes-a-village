import { query } from "./_generated/server";
import { v } from "convex/values";

/**
 * Whether reset emails can be sent from this deployment. The sign-in form
 * hides “Forgot password?” until they can, so it never promises an email
 * that will not arrive.
 */
export const isAvailable = query({
  args: {},
  returns: v.boolean(),
  handler: async () => Boolean(process.env.AUTH_RESEND_KEY),
});
