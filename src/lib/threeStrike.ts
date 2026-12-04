import "server-only";
import { isMissingTableOrColumnError } from "./auditLog";
import { getSupabaseAdmin } from "./supabaseAdmin";

export type StrikeTargetType = "partner" | "buyer" | "seller";

export type StrikeActionType =
  | "issue_strike"
  | "unblock"
  | "pause_strike"
  | "resume_strike";

export interface StrikeStatusSummary {
  fraud_strike_count: number;
  blocked_until: string | null;
  is_permanently_blocked: boolean;
  suspension_reason: string | null;
  strike_paused: boolean;
  strike_paused_until: string | null;
  strike_pause_reason: string | null;
}

export async function applyThreeStrikeAction(params: {
  targetType: StrikeTargetType;
  targetId: string;
  userId?: string | null;
  reason: string;
  action: StrikeActionType;
  pauseDays?: number;
  actorEmail: string;
}): Promise<{
  status: StrikeStatusSummary;
  actionTaken: string;
  label: string;
}> {
  const sb = getSupabaseAdmin();
  let resolvedUserId = params.userId || null;
  let currentCount = 0;
  let entityRow: Record<string, unknown> | null = null;
  let currentStrikePaused = false;
  let currentPauseUntil: string | null = null;
  let currentPauseReason: string | null = null;
  let currentBlockedUntil: string | null = null;
  let currentPerm = false;
  let currentSuspensionReason: string | null = null;

  // 1. Resolve linked auth user_id + current strike/hold state from entity table if present
  if (params.targetType === "partner") {
    const { data } = await sb
      .from("delivery_partners")
      .select("*")
      .eq("id", params.targetId)
      .maybeSingle();
    if (data) {
      entityRow = data as Record<string, unknown>;
      resolvedUserId = resolvedUserId || (data.user_id as string | null);
      currentCount = Math.max(
        currentCount,
        Number(entityRow.fraud_strike_count || 0)
      );
      if (entityRow.strike_paused) currentStrikePaused = true;
      if (entityRow.strike_paused_until) currentPauseUntil = String(entityRow.strike_paused_until);
      if (entityRow.strike_pause_reason) currentPauseReason = String(entityRow.strike_pause_reason);
      if (entityRow.blocked_until) currentBlockedUntil = String(entityRow.blocked_until);
      if (entityRow.is_permanently_blocked) currentPerm = true;
      if (entityRow.suspension_reason) currentSuspensionReason = String(entityRow.suspension_reason);
    }
  } else if (params.targetType === "seller") {
    let { data } = await sb
      .from("agro_shops")
      .select("*")
      .eq("id", params.targetId)
      .maybeSingle();
    if (!data) {
      const alt = await sb
        .from("agro_shops")
        .select("*")
        .eq("owner_user_id", params.targetId)
        .limit(1)
        .maybeSingle();
      data = alt.data;
    }
    if (data) {
      entityRow = data as Record<string, unknown>;
      resolvedUserId = resolvedUserId || (data.owner_user_id as string | null);
      currentCount = Math.max(
        currentCount,
        Number(entityRow.fraud_strike_count || 0)
      );
      if (entityRow.strike_paused) currentStrikePaused = true;
      if (entityRow.strike_paused_until) currentPauseUntil = String(entityRow.strike_paused_until);
      if (entityRow.strike_pause_reason) currentPauseReason = String(entityRow.strike_pause_reason);
      if (entityRow.blocked_until) currentBlockedUntil = String(entityRow.blocked_until);
      if (entityRow.is_permanently_blocked) currentPerm = true;
      if (entityRow.suspension_reason) currentSuspensionReason = String(entityRow.suspension_reason);
    }
  } else {
    resolvedUserId = resolvedUserId || params.targetId;
  }

  // Also check Supabase Auth user_metadata as authoritative backup when SQL columns aren't migrated
  let existingMeta: Record<string, unknown> = {};
  if (resolvedUserId) {
    try {
      const { data: userData } = await sb.auth.admin.getUserById(resolvedUserId);
      if (userData?.user?.user_metadata) {
        existingMeta = userData.user.user_metadata as Record<string, unknown>;
        currentCount = Math.max(currentCount, Number(existingMeta.fraud_strike_count || 0));
        if (existingMeta.strike_paused) currentStrikePaused = true;
        if (!currentPauseUntil && existingMeta.strike_paused_until) {
          currentPauseUntil = String(existingMeta.strike_paused_until);
        }
        if (!currentPauseReason && existingMeta.strike_pause_reason) {
          currentPauseReason = String(existingMeta.strike_pause_reason);
        }
        if (!currentBlockedUntil && existingMeta.blocked_until) {
          currentBlockedUntil = String(existingMeta.blocked_until);
        }
        if (existingMeta.is_permanently_blocked) currentPerm = true;
        if (!currentSuspensionReason && existingMeta.suspension_reason) {
          currentSuspensionReason = String(existingMeta.suspension_reason);
        }
      }
    } catch {
      // Ignore if auth user not present
    }
  }

  const pauseActiveNow = Boolean(
    currentStrikePaused &&
      (!currentPauseUntil || new Date(currentPauseUntil).getTime() > Date.now())
  );

  if (params.action === "issue_strike" && pauseActiveNow) {
    throw new Error(
      "Strikes are temporarily stopped (Admin Hold) on this account. Click 'Resume Strike' first before issuing a manual strike."
    );
  }

  let nextCount = currentCount;
  let blockedUntil: string | null = currentBlockedUntil;
  let isPermanent = currentPerm;
  let banDuration: string | undefined = undefined;
  let nextStrikePaused = currentStrikePaused;
  let nextPauseUntil: string | null = currentPauseUntil;
  let nextPauseReason: string | null = currentPauseReason;
  let suspensionReason: string | null = currentSuspensionReason;
  let actionTaken:
    | "warning_1_day_block"
    | "warning_7_day_block"
    | "permanent_lifetime_block"
    | "manual_unblock"
    | "strike_paused_hold"
    | "strike_resumed" = "manual_unblock";
  let label = "Account Unblocked (Strikes Cleared)";

  if (params.action === "issue_strike") {
    nextCount = Math.min(3, currentCount + 1);
    const now = Date.now();
    nextStrikePaused = false;
    nextPauseUntil = null;
    nextPauseReason = null;
    suspensionReason = params.reason.trim() || "Suspicious / Fraud Activity";
    if (nextCount === 1) {
      blockedUntil = new Date(now + 24 * 60 * 60 * 1000).toISOString();
      isPermanent = false;
      banDuration = "24h";
      actionTaken = "warning_1_day_block";
      label = "Manual Strike 1 Issued: Warning 1 + Blocked for 1 Day (24h)";
    } else if (nextCount === 2) {
      blockedUntil = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
      isPermanent = false;
      banDuration = "168h";
      actionTaken = "warning_7_day_block";
      label = "Manual Strike 2 Issued: Warning 2 + Blocked for 7 Days";
    } else {
      blockedUntil = null;
      isPermanent = true;
      banDuration = "876000h";
      actionTaken = "permanent_lifetime_block";
      label = "Manual Strike 3 Issued: Account Permanently Blocked (Lifetime Ban)";
    }
  } else if (params.action === "pause_strike") {
    const days = Math.max(0, Number(params.pauseDays ?? 7));
    nextStrikePaused = true;
    nextPauseUntil =
      days > 0 ? new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString() : null;
    nextPauseReason = params.reason.trim() || "Temporarily stopped by Admin (No Strike)";
    actionTaken = "strike_paused_hold";
    label =
      days > 0
        ? `Strike Stopped Temporarily for ${days} day(s) (No strike issued)`
        : "Strike Stopped (Manual Admin Hold active — No strike issued)";
  } else if (params.action === "resume_strike") {
    nextStrikePaused = false;
    nextPauseUntil = null;
    nextPauseReason = null;
    actionTaken = "strike_resumed";
    label = "Manual Strike Hold Removed (Strikes Resumed)";
  } else {
    // unblock & reset
    nextCount = 0;
    blockedUntil = null;
    isPermanent = false;
    banDuration = "none";
    nextStrikePaused = false;
    nextPauseUntil = null;
    nextPauseReason = null;
    suspensionReason = null;
    actionTaken = "manual_unblock";
    label = "Account Unblocked (Strikes & Holds Cleared)";
  }

  const nowIso = new Date().toISOString();

  // 2. Enforce immediately at Supabase Auth level (works with or without SQL columns)
  if (resolvedUserId) {
    try {
      await sb.auth.admin.updateUserById(resolvedUserId, {
        ...(banDuration ? { ban_duration: banDuration } : {}),
        user_metadata: {
          ...existingMeta,
          fraud_strike_count: nextCount,
          blocked_until: blockedUntil,
          is_permanently_blocked: isPermanent,
          suspension_reason: suspensionReason,
          strike_paused: nextStrikePaused,
          strike_paused_until: nextPauseUntil,
          strike_pause_reason: nextPauseReason,
          last_strike_action: actionTaken,
          last_strike_at: nowIso,
        },
      });
    } catch {
      // Non-blocking if dummy/non-auth record
    }
  }

  // 3. Persist on entity table (with clean fallback if migration columns missing)
  const resolvedEntityId = entityRow?.id ? String(entityRow.id) : params.targetId;
  if (params.targetType === "partner") {
    const extPayload: Record<string, unknown> = {
      fraud_strike_count: nextCount,
      blocked_until: blockedUntil,
      is_permanently_blocked: isPermanent,
      suspension_reason: suspensionReason,
      strike_paused: nextStrikePaused,
      strike_paused_until: nextPauseUntil,
      strike_pause_reason: nextPauseReason,
      last_strike_at: nowIso,
      ...(params.action === "issue_strike"
        ? {
            is_online: false,
            ...(isPermanent ? { verified: false, kyc_status: "rejected" } : {}),
          }
        : {}),
    };
    const { error } = await sb
      .from("delivery_partners")
      .update(extPayload)
      .eq("id", resolvedEntityId);
    if (error && isMissingTableOrColumnError(error)) {
      const {
        strike_paused: _sp,
        strike_paused_until: _spu,
        strike_pause_reason: _spr,
        ...withoutHold
      } = extPayload;
      const retry = await sb
        .from("delivery_partners")
        .update(withoutHold)
        .eq("id", resolvedEntityId);
      if (retry.error && isMissingTableOrColumnError(retry.error)) {
        await sb
          .from("delivery_partners")
          .update(
            params.action === "issue_strike"
              ? { is_online: false, ...(isPermanent ? { verified: false } : {}) }
              : params.action === "unblock"
              ? { verified: true }
              : {}
          )
          .eq("id", resolvedEntityId);
      }
    }
  } else if (params.targetType === "seller") {
    const extPayload: Record<string, unknown> = {
      fraud_strike_count: nextCount,
      blocked_until: blockedUntil,
      is_permanently_blocked: isPermanent,
      suspension_reason: suspensionReason,
      strike_paused: nextStrikePaused,
      strike_paused_until: nextPauseUntil,
      strike_pause_reason: nextPauseReason,
      last_strike_at: nowIso,
      ...(params.action === "issue_strike"
        ? { is_open: false, ...(isPermanent ? { verified: false } : {}) }
        : params.action === "unblock"
        ? { is_open: true }
        : {}),
    };
    const { error } = await sb.from("agro_shops").update(extPayload).eq("id", resolvedEntityId);
    if (error && isMissingTableOrColumnError(error)) {
      const {
        strike_paused: _sp,
        strike_paused_until: _spu,
        strike_pause_reason: _spr,
        ...withoutHold
      } = extPayload;
      const retry = await sb.from("agro_shops").update(withoutHold).eq("id", resolvedEntityId);
      if (retry.error && isMissingTableOrColumnError(retry.error) && isPermanent) {
        await sb.from("agro_shops").update({ verified: false }).eq("id", resolvedEntityId);
      }
    }
  }

  // 4. Sync buyer / user_security_profiles best-effort
  if (resolvedUserId) {
    try {
      await sb.from("user_security_profiles").upsert(
        {
          user_id: resolvedUserId,
          is_blocked: Boolean(isPermanent || (blockedUntil && new Date(blockedUntil).getTime() > Date.now())),
          blocked_reason: suspensionReason,
          blocked_at: params.action === "issue_strike" ? nowIso : params.action === "unblock" ? null : undefined,
          fraud_strike_count: nextCount,
          blocked_until: blockedUntil,
          is_permanently_blocked: isPermanent,
          suspension_reason: suspensionReason,
          strike_paused: nextStrikePaused,
          strike_paused_until: nextPauseUntil,
          strike_pause_reason: nextPauseReason,
          last_strike_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: "user_id" }
      );
    } catch {
      // Optional before migration runs
    }
  }

  // 5. Log into fraud_strikes ledger (best-effort)
  try {
    await sb.from("fraud_strikes").insert({
      target_type: params.targetType,
      target_id: resolvedEntityId,
      user_id: resolvedUserId,
      strike_number: nextCount,
      action_taken: actionTaken,
      reason:
        params.action === "pause_strike"
          ? nextPauseReason || "Strike Temporarily Stopped by Admin"
          : params.action === "resume_strike"
          ? "Manual Strike Hold Removed by Admin"
          : suspensionReason || "Cleared by Admin",
      blocked_until: params.action === "pause_strike" ? nextPauseUntil : blockedUntil,
      issued_by: params.actorEmail,
    });
  } catch {
    // Optional before migration
  }

  return {
    status: {
      fraud_strike_count: nextCount,
      blocked_until: blockedUntil,
      is_permanently_blocked: isPermanent,
      suspension_reason: suspensionReason,
      strike_paused: nextStrikePaused,
      strike_paused_until: nextPauseUntil,
      strike_pause_reason: nextPauseReason,
    },
    actionTaken,
    label,
  };
}
