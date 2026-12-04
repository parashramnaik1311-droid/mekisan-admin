"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, KeyRound, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/";

  const [mode, setMode] = useState<"passcode" | "supabase">("passcode");
  const [email, setEmail] = useState("admin@mekisan.in");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
          secret,
          mode,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Authentication failed.");
        return;
      }
      router.replace(nextPath.startsWith("/") ? nextPath : "/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error during sign-in.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0B1F13] via-[#14532D] to-[#0E2918] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-emerald-700/40 bg-white p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#14532D] text-[#FDD835] shadow-md">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <p className="text-[11px] font-black uppercase tracking-[0.2em] text-emerald-700">
            Me-Kisan OS • Command Center
          </p>
          <h1 className="text-2xl font-black text-slate-900">Admin Security Portal</h1>
          <p className="text-xs font-medium text-slate-500">
            Protected by HMAC-SHA256 HttpOnly Session, Email Whitelist & Brute-Force Guard
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode("passcode");
              setError(null);
            }}
            className={`rounded-xl py-2 text-xs font-extrabold transition ${
              mode === "passcode"
                ? "bg-[#14532D] text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Admin Passcode
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("supabase");
              setError(null);
            }}
            className={`rounded-xl py-2 text-xs font-extrabold transition ${
              mode === "supabase"
                ? "bg-[#14532D] text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Supabase Password
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-slate-700">
              Whitelisted Admin Email
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@mekisan.in"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 pl-10 pr-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-[#1B5E20] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-slate-700">
              {mode === "passcode" ? "Master Admin Passcode" : "Supabase Account Password"}
            </label>
            <div className="relative">
              <KeyRound className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                autoComplete="current-password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder={
                  mode === "passcode" ? "Enter ADMIN_PASSCODE" : "Enter Supabase Password"
                }
                className="w-full rounded-xl border border-slate-300 bg-slate-50 pl-10 pr-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-[#1B5E20] focus:bg-white focus:outline-none"
              />
            </div>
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
            className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-[#14532D] to-[#2E7D32] py-3 text-sm font-black text-white shadow-md transition hover:opacity-95 disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4 text-[#FDD835]" />}
            <span>{busy ? "Verifying Credentials..." : "Unlock Me-Kisan OS Admin →"}</span>
          </button>
        </form>

        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-[11px] font-semibold text-emerald-900 text-center">
          Server Service-Role keys are isolated strictly on the backend and never exposed to the browser.
        </div>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0B1F13] flex items-center justify-center text-white text-sm font-bold">
          Loading Me-Kisan OS Security Portal...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
