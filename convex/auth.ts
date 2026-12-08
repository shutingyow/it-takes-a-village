import Apple from "@auth/core/providers/apple";
import Google from "@auth/core/providers/google";
import { Password } from "@convex-dev/auth/providers/Password";
import { convexAuth } from "@convex-dev/auth/server";
import { ResendOTPPasswordReset } from "./ResendOTPPasswordReset";

/**
 * Apple + Google OAuth + email/password via Convex Auth.
 *
 * Env (Convex dashboard / `npx convex env set`):
 * - AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET
 * - AUTH_APPLE_ID (Services ID), AUTH_APPLE_SECRET (JWT, max 6 months)
 * - SITE_URL (e.g. https://takesavillage.co)
 * - AUTH_RESEND_KEY, AUTH_RESEND_FROM (password reset emails via Resend)
 *
 * Callbacks:
 * - {CONVEX_SITE_URL}/api/auth/callback/google
 * - {CONVEX_SITE_URL}/api/auth/callback/apple
 *
 * Password accounts work in-app (no OAuth browser). Password reset sends an
 * 8-digit code (and a /reset-password link) by email via Resend.
 */
const NATIVE_AUTH_SCHEME = "ittakesavillage://";

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    Password({
      reset: ResendOTPPasswordReset,
      profile(params) {
        const email = String(params.email ?? "")
          .trim()
          .toLowerCase();
        if (!email || !email.includes("@")) {
          throw new Error("Invalid email");
        }
        return { email };
      },
    }),
    Google,
    Apple({
      // Preserve name on first Sign in with Apple (only sent once).
      profile: (appleProfile) => {
        const profile = appleProfile as {
          sub: string;
          email?: string | null;
          name?: { firstName?: string; lastName?: string };
        };
        const parts = [profile.name?.firstName, profile.name?.lastName].filter(
          Boolean
        ) as string[];
        return {
          id: profile.sub,
          name: parts.length > 0 ? parts.join(" ") : undefined,
          email: profile.email ?? undefined,
        };
      },
    }),
  ],
  callbacks: {
    // Allow Capacitor to return to the app via custom URL scheme after OAuth
    // instead of landing on SITE_URL in Safari.
    //
    // Important: this runs on the OAuth callback *outside* Convex Auth's
    // try/catch. Throwing here surfaces as a bare
    // `{"code":"[Request ID] Server Error"}` page on api.takesavillage.co.
    async redirect({ redirectTo }) {
      const site = (process.env.SITE_URL ?? "").replace(/\/$/, "");
      const allowedOrigins = [
        site,
        "https://it-takes-a-village.vercel.app",
      ].filter(Boolean);

      if (redirectTo.startsWith(NATIVE_AUTH_SCHEME)) {
        return redirectTo;
      }
      if (redirectTo.startsWith("/") || redirectTo.startsWith("?")) {
        if (!site) {
          throw new Error("SITE_URL is not configured");
        }
        return `${site}${redirectTo}`;
      }
      for (const origin of allowedOrigins) {
        if (
          redirectTo === origin ||
          redirectTo.startsWith(`${origin}/`) ||
          redirectTo.startsWith(`${origin}?`)
        ) {
          return redirectTo;
        }
      }
      // Fall back instead of throwing — opaque Server Error pages are worse.
      console.error(
        `Invalid redirectTo "${redirectTo}", falling back to SITE_URL`,
      );
      if (!site) {
        throw new Error("SITE_URL is not configured");
      }
      return site;
    },
  },
});
