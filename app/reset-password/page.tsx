"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PasswordResetForm } from "@/app/components/PasswordResetForm";

function ResetPasswordInner() {
  const router = useRouter();
  const params = useSearchParams();
  return (
    <main className="mx-auto w-full max-w-md px-5 py-10 text-foreground">
      <div className="rounded-xl border border-border bg-surface p-4">
        <PasswordResetForm
          initialEmail={params.get("email") ?? ""}
          initialCode={params.get("code") ?? ""}
          onBack={() => router.replace("/")}
          onDone={() => router.replace("/")}
        />
      </div>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordInner />
    </Suspense>
  );
}
