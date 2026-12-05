"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Eye, EyeOff, Loader2, Lock, Mail, X } from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/";
  const expiredReason = searchParams.get("reason") === "session_expired";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [termsOpen, setTermsOpen] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Invalid credentials.");
        return;
      }
      router.replace(nextPath.startsWith("/") ? nextPath : "/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error during login.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#F4F8F2] via-[#EBF3E7] to-[#E2EFE0] flex items-center justify-center p-4">
      <div className="w-full max-w-[400px] rounded-3xl border border-[#D4E6CE] bg-white px-7 py-8 shadow-[0_20px_60px_-15px_rgba(20,83,45,0.18)]">
        {/* 1. Centered Logo + 2. Me Kisan OS + 3. Admin Panel */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="h-20 w-20 rounded-2xl border border-[#DCEAD7] bg-[#F7FAF6] p-1.5 shadow-sm overflow-hidden flex items-center justify-center">
            <img
              src="/logo.jpg"
              alt="Me Kisan OS"
              className="h-full w-full object-contain rounded-xl"
            />
          </div>
          <h1 className="mt-3 text-2xl font-black tracking-tight text-[#14532D]">
            Me Kisan OS
          </h1>
          <p className="mt-0.5 text-sm font-bold text-slate-600">Admin Panel</p>
        </div>

        {/* 4. Email box + 5. Password box + 6. Login button */}
        {expiredReason && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              Your 8-hour Admin session automatically logged out for security. Please sign in again.
            </span>
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="relative">
            <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter admin email (e.g. admin@mekisan.in)"
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-10 pr-3.5 py-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#1B5E20] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B5E20]/15"
            />
          </div>

          <div className="relative">
            <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-10 pr-10 py-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#1B5E20] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B5E20]/15"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-700">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#14532D] to-[#2E7D32] py-3 text-sm font-black text-white shadow-md transition hover:opacity-95 active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{busy ? "Signing in..." : "Login"}</span>
          </button>
        </form>

        {/* 7. Terms and Conditions */}
        <p className="mt-5 text-center text-[11px] font-medium text-slate-500">
          By signing in, you agree to the{" "}
          <button
            type="button"
            onClick={() => setTermsOpen(true)}
            className="font-bold text-[#1B5E20] underline underline-offset-2 hover:text-[#14532D]"
          >
            Terms and Conditions
          </button>
          .
        </p>
      </div>

      {termsOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h2 className="text-sm font-black text-[#14532D]">
                Me Kisan OS • Admin Terms & Conditions
              </h2>
              <button
                type="button"
                onClick={() => setTermsOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs text-slate-600 leading-relaxed max-h-72 overflow-y-auto">
              <p>
                1. Authorized Access Only: Access to the Me Kisan OS Admin Panel is strictly limited
                to authorized staff roles and whitelisted administrator accounts.
              </p>
              <p>
                2. Audit Accountability: All KYC approvals, order cancellations, wallet credits,
                payout releases, and fee configurations are logged with actor email, role, timestamp,
                and IP address.
              </p>
              <p>
                3. Data Confidentiality: Farmer, vendor, bank, Aadhaar/PAN, and payment gateway
                records must remain strictly confidential and must never be exported or shared with
                unauthorized third parties.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTermsOpen(false)}
              className="w-full rounded-xl bg-[#14532D] py-2.5 text-xs font-extrabold text-white"
            >
              I Understand
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F4F8F2] flex items-center justify-center text-[#14532D] text-sm font-bold">
          Loading Me Kisan OS Admin Panel...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
