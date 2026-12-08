"use client";

import { useAuthActions } from "@convex-dev/auth/react";
import { useState, type FormEvent } from "react";
import { useLanguage } from "@/app/lib/i18n/LanguageProvider";

interface PasswordResetFormProps {
  initialEmail?: string;
  initialCode?: string;
  onBack: () => void;
  /** Called after the new password is saved (user is signed in). */
  onDone?: () => void;
}

type Step = "request" | "verify";

/**
 * Convex Auth Password reset: "reset" emails a code, "reset-verification"
 * checks it and sets the new password.
 */
export function PasswordResetForm({
  initialEmail = "",
  initialCode = "",
  onBack,
  onDone,
}: PasswordResetFormProps) {
  const { t } = useLanguage();
  const { signIn } = useAuthActions();
  const [step, setStep] = useState<Step>(
    initialEmail && initialCode ? "verify" : "request"
  );
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState(initialCode);
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const requestCode = async (event?: FormEvent) => {
    event?.preventDefault();
    setError(null);
    setNotice(null);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setError(t("resetEmailPrompt"));
      return;
    }
    setBusy(true);
    try {
      await signIn("password", { flow: "reset", email: trimmed });
    } catch {
      // Unknown email and Google/Apple-only accounts also land here. Say the
      // same thing either way so we don't reveal who has an account.
    } finally {
      setBusy(false);
    }
    setEmail(trimmed);
    setNotice(t("resetCodeSent"));
    setStep("verify");
  };

  const submitNewPassword = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!code.trim() || !newPassword) {
      setError(t("resetEnterCodeRequired"));
      return;
    }
    if (newPassword.length < 8) {
      setError(t("passwordTooShort"));
      return;
    }
    setBusy(true);
    try {
      await signIn("password", {
        flow: "reset-verification",
        email: email.trim().toLowerCase(),
        code: code.trim(),
        newPassword,
      });
      onDone?.();
    } catch {
      setError(t("resetFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-foreground">
        {t("resetPasswordTitle")}
      </h3>

      {step === "request" ? (
        <form onSubmit={(e) => void requestCode(e)} className="space-y-3">
          <p className="text-sm text-muted">{t("resetPasswordIntro")}</p>
          <label className="block">
            <span className="label-field">{t("emailLabel")}</span>
            <input
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={busy}
              className="input-field"
              placeholder="you@example.com"
              required
            />
          </label>
          {error ? (
            <p className="text-sm text-[#9b3b3b] break-words" role="alert">
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl border border-primary/30 bg-primary/10 text-primary font-semibold py-3 px-4 disabled:opacity-50 min-h-11"
          >
            {busy ? t("resetSending") : t("resetSendCode")}
          </button>
        </form>
      ) : (
        <form onSubmit={(e) => void submitNewPassword(e)} className="space-y-3">
          {notice ? <p className="text-sm text-muted">{notice}</p> : null}
          <label className="block">
            <span className="label-field">{t("emailLabel")}</span>
            <input
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={busy}
              className="input-field"
              required
            />
          </label>
          <label className="block">
            <span className="label-field">{t("resetCodeLabel")}</span>
            <input
              type="text"
              autoComplete="one-time-code"
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              disabled={busy}
              className="input-field tracking-widest"
              placeholder={t("resetCodePlaceholder")}
              required
            />
          </label>
          <label className="block">
            <span className="label-field">{t("resetNewPasswordLabel")}</span>
            <input
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={busy}
              className="input-field"
              placeholder={t("passwordPlaceholder")}
              minLength={8}
              required
            />
          </label>
          {error ? (
            <p className="text-sm text-[#9b3b3b] break-words" role="alert">
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl border border-primary/30 bg-primary/10 text-primary font-semibold py-3 px-4 disabled:opacity-50 min-h-11"
          >
            {busy ? t("resetSaving") : t("resetSubmit")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError(null);
              setStep("request");
            }}
            className="w-full text-sm font-semibold text-primary min-h-11"
          >
            {t("resetNoCodeYet")}
          </button>
        </form>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={onBack}
        className="w-full text-sm text-muted min-h-11"
      >
        {t("resetBackToSignIn")}
      </button>
    </div>
  );
}
