import Resend from "@auth/core/providers/resend";

/**
 * Password reset by email code (Convex Auth OTP via Resend).
 *
 * Env (Convex dashboard / `npx convex env set`):
 * - AUTH_RESEND_KEY  Resend API key
 * - AUTH_RESEND_FROM Verified sender, e.g. "It Takes A Village <noreply@takesavillage.co>"
 * - SITE_URL         e.g. https://takesavillage.co (used for the reset link)
 */
const CODE_LENGTH = 8;
const CODE_MINUTES = 20;

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const ResendOTPPasswordReset = Resend({
  id: "resend-otp-password-reset",
  apiKey: process.env.AUTH_RESEND_KEY,
  maxAge: CODE_MINUTES * 60,
  async generateVerificationToken() {
    const bytes = new Uint32Array(CODE_LENGTH);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (n) => String(n % 10)).join("");
  },
  async sendVerificationRequest({ identifier: email, token }) {
    const apiKey = process.env.AUTH_RESEND_KEY;
    if (!apiKey) {
      throw new Error("AUTH_RESEND_KEY is not set on this Convex deployment");
    }
    const from =
      process.env.AUTH_RESEND_FROM ??
      "It Takes A Village <noreply@takesavillage.co>";
    const site = (process.env.SITE_URL ?? "https://takesavillage.co").replace(
      /\/$/,
      "",
    );
    const link = `${site}/reset-password?email=${encodeURIComponent(
      email,
    )}&code=${encodeURIComponent(token)}`;

    const text = [
      "Someone asked to reset the password for your It Takes A Village account.",
      "",
      `Your code: ${token}`,
      `It works for ${CODE_MINUTES} minutes.`,
      "",
      `Or open this link to choose a new password:`,
      link,
      "",
      "If this wasn't you, ignore this email. Your password stays the same.",
    ].join("\n");

    const html = `<div style="font-family:-apple-system,Segoe UI,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#2b2420">
<p>Someone asked to reset the password for your It Takes A Village account.</p>
<p style="font-size:28px;letter-spacing:4px;font-weight:600;margin:20px 0">${escapeHtml(token)}</p>
<p>This code works for ${CODE_MINUTES} minutes.</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#5d7a5a;color:#fff;text-decoration:none;font-weight:600">Choose a new password</a></p>
<p style="color:#7a6f68;font-size:14px">If this wasn't you, ignore this email. Your password stays the same.</p>
</div>`;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: email,
        subject: "Reset your It Takes A Village password",
        text,
        html,
      }),
    });
    if (!res.ok) {
      throw new Error(`Resend error: ${await res.text()}`);
    }
  },
});
