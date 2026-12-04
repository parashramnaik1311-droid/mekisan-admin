"use client";

import React, { useState } from "react";
import { Ban, CheckCircle2, PauseCircle, PlayCircle, ShieldAlert } from "lucide-react";

interface StrikeControlBarProps {
  targetType: "partner" | "buyer" | "seller";
  targetId: string;
  userId?: string | null;
  targetName: string;
  strikeCount: number;
  blockedUntil?: string | null;
  isPermanentlyBlocked?: boolean;
  suspensionReason?: string | null;
  strikePaused?: boolean;
  strikePausedUntil?: string | null;
  strikePauseReason?: string | null;
  onNotify: (msg: string, type?: "ok" | "err") => void;
  onUpdated: () => Promise<void> | void;
}

export default function StrikeControlBar({
  targetType,
  targetId,
  userId,
  targetName,
  strikeCount,
  blockedUntil,
  isPermanentlyBlocked,
  suspensionReason,
  strikePaused,
  strikePausedUntil,
  strikePauseReason,
  onNotify,
  onUpdated,
}: StrikeControlBarProps) {
  const [busy, setBusy] = useState(false);

  const nowMs = Date.now();
  const activeTempBlock = Boolean(
    blockedUntil && new Date(blockedUntil).getTime() > nowMs
  );
  const isBlockedNow = Boolean(isPermanentlyBlocked || activeTempBlock);
  const activeHold = Boolean(
    strikePaused && (!strikePausedUntil || new Date(strikePausedUntil).getTime() > nowMs)
  );

  const nextWarningText =
    strikeCount === 0
      ? "Strike 1 (1 Day Block)"
      : strikeCount === 1
      ? "Strike 2 (7 Days Block)"
      : "Strike 3 (LIFETIME BLOCK)";

  const handleIssueStrike = async () => {
    if (activeHold) {
      onNotify("Strikes are temporarily stopped (Admin Hold). Click 'Resume Strike' first.", "err");
      return;
    }
    const reason = window.prompt(
      `MANUAL STRIKE ONLY: Issue ${nextWarningText} to ${targetName} (${targetType.toUpperCase()}).\nEnter fraud / suspicious activity reason:`,
      "Suspicious / Fraudulent Activity Detected"
    );
    if (!reason || !reason.trim()) return;

    setBusy(true);
    try {
      const res = await fetch("/api/admin/strikes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          targetId,
          userId: userId || null,
          reason: reason.trim(),
          action: "issue_strike",
        }),
      });
      const json = (await res.json()) as { label?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Strike failed");
      onNotify(json.label || "Manual fraud strike issued!");
      await onUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Strike failed", "err");
    } finally {
      setBusy(false);
    }
  };

  const handlePauseStrike = async () => {
    const reason = window.prompt(
      `Temporarily STOP strikes for ${targetName} (${targetType.toUpperCase()})?\nUse this if you do NOT want to issue a strike right now. Enter note:`,
      "Reviewed by Admin — Strike temporarily stopped"
    );
    if (reason === null) return;
    const daysStr = window.prompt("Pause strikes for how many days? (Enter 0 for manual hold until resumed)", "7");
    if (daysStr === null) return;
    const pauseDays = Math.max(0, Number(daysStr) || 0);

    setBusy(true);
    try {
      const res = await fetch("/api/admin/strikes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          targetId,
          userId: userId || null,
          reason: reason.trim() || "Strike temporarily stopped by Admin",
          pauseDays,
          action: "pause_strike",
        }),
      });
      const json = (await res.json()) as { label?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Pause strike failed");
      onNotify(json.label || "Strike temporarily stopped!");
      await onUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Pause strike failed", "err");
    } finally {
      setBusy(false);
    }
  };

  const handleResumeStrike = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/strikes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          targetId,
          userId: userId || null,
          reason: "Resumed by Admin",
          action: "resume_strike",
        }),
      });
      const json = (await res.json()) as { label?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Resume failed");
      onNotify(json.label || "Manual strikes re-enabled!");
      await onUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Resume failed", "err");
    } finally {
      setBusy(false);
    }
  };

  const handleUnblock = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/strikes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          targetId,
          userId: userId || null,
          reason: "Cleared by Admin",
          action: "unblock",
        }),
      });
      const json = (await res.json()) as { label?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Unblock failed");
      onNotify(json.label || "Account unblocked!");
      await onUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Unblock failed", "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
      <div className="flex flex-wrap items-center gap-1.5">
        {isPermanentlyBlocked ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-700 px-2 py-0.5 font-black text-white">
            <Ban className="h-3 w-3" /> STRIKE 3 • LIFETIME BLOCKED
          </span>
        ) : activeTempBlock && blockedUntil ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-2 py-0.5 font-black text-white">
            <ShieldAlert className="h-3 w-3" /> STRIKE {strikeCount} • BLOCKED UNTIL{" "}
            {new Date(blockedUntil).toLocaleDateString("en-IN", {
              day: "2-digit",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        ) : strikeCount > 0 ? (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 font-black text-amber-900">
            Warnings: {strikeCount}/3
          </span>
        ) : (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">
            Strikes: 0/3 (Manual Only)
          </span>
        )}
        {activeHold && (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 font-black text-amber-300">
            <PauseCircle className="h-3 w-3" />
            STRIKE STOPPED
            {strikePausedUntil
              ? ` UNTIL ${new Date(strikePausedUntil).toLocaleDateString("en-IN", {
                  day: "2-digit",
                  month: "short",
                })}`
              : " (HOLD)"}
          </span>
        )}
        {activeHold && strikePauseReason && (
          <span className="font-semibold text-slate-700 truncate max-w-xs">
            • {strikePauseReason}
          </span>
        )}
        {suspensionReason && (
          <span className="font-semibold text-rose-700 truncate max-w-xs">
            • {suspensionReason}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {!isPermanentlyBlocked && (
          <>
            <button
              type="button"
              disabled={busy || activeHold}
              onClick={() => void handleIssueStrike()}
              title={
                activeHold
                  ? "Strikes are paused on Admin Hold — click Resume Strike first"
                  : "Manual Admin Strike Only"
              }
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 font-extrabold text-white hover:bg-rose-700 disabled:opacity-45"
            >
              <ShieldAlert className="h-3 w-3" />
              <span>{busy ? "Applying..." : activeHold ? "Strike Stopped" : nextWarningText}</span>
            </button>

            {activeHold ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResumeStrike()}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1 font-extrabold text-blue-800 hover:bg-blue-100 disabled:opacity-50"
              >
                <PlayCircle className="h-3 w-3" />
                <span>Resume Strike</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePauseStrike()}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-extrabold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
              >
                <PauseCircle className="h-3 w-3" />
                <span>Stop Strike (Hold)</span>
              </button>
            )}
          </>
        )}
        {(isBlockedNow || strikeCount > 0) && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleUnblock()}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 font-extrabold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
          >
            <CheckCircle2 className="h-3 w-3" />
            <span>Unblock & Reset</span>
          </button>
        )}
      </div>
    </div>
  );
}
