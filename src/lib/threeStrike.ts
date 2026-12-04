import "server-only";
import { isMissingTableOrColumnError } from "./auditLog";
import { getSupabaseAdmin } from "./supabaseAdmin";

export type StrikeTargetType = "partner" | "buyer" | "seller";

export interface StrikeStatusSummary {
  fraud_strike_count: number;
  blocked_until: string | null;
  is_permanently_blocked: boolean;
  suspension_reason: string | null;
}

export async function applyThreeStrikeAction(params: {
  targetType: StrikeTargetType;
  targetId: string;
  userId?: string | null;
  reason: string;
  action: "issue_strike" | "unblock";
  actorEmail: string;
}): Promise<{
  status: StrikeStatusSummary;
  actionTaken: string;
  label: string;
}> {
  const sb = getSupabaseAdmin();
  let resolvedUserId = params.userId || null;
  let currentCount = 0;

  // 1. Resolve linked auth user_id + current strike count from entity table if present
  if (params.targetType === "partner") {
    const { data } = await sb
      .from("delivery_partners")
      .select("*")
      .eq("id", params.targetId)
      .maybeSingle();
    if (data) {
      resolvedUserId = resolvedUserId || (data.user_id as string | null);
      currentCount = Math.max(
        currentCount,
        Number((data as { fraud_strike_count?: number }).fraud_strike_count || 0)
      );
    }
  } else if (params.targetType === "seller") {
    const { data } = await sb
      .from("agro_shops")
      .select("*")
      .eq("id", params.targetId)
      .maybeSingle();
    if (data) {
      resolvedUserId = resolvedUserId || (data.owner_user_id as string | null);
      currentCount = Math.max(
        currentCount,
        Number((data as { fraud_strike_count?: number }).fraud_strike_count || 0)
      );
    }
  } else {
    resolvedUserId = resolvedUserId || params.targetId;
  }

  // Also check Supabase Auth user_metadata as authoritative backup when 019 hasn't been run
  let existingMeta: Record<string, unknown> = {};
  if (resolvedUserId) {
    try {
      const { data: userData } = await sb.auth.admin.getUserById(resolvedUserId);
      if (userData?.user?.user_metadata) {
        existingMeta = userData.user.user_metadata as Record<string, unknown>;
        currentCount = Math.max(currentCount, Number(existingMeta.fraud_strike_count || 0));
      }
    } catch {
      // Ignore if auth user not present
    }
  }

  let nextCount = 0;
  let blockedUntil: string | null = null;
  let isPermanent = false;
  let banDuration = "none";
  let actionTaken:
    | "warning_1_day_block"
    | "warning_7_day_block"
    | "permanent_lifetime_block"
    | "manual_unblock" = "manual_unblock";
  let label = "Account Unblocked (Strikes Cleared)";

  if (params.action === "issue_strike") {
    nextCount = Math.min(3, currentCount + 1);
    const now = Date.now();
    if (nextCount === 1) {
      blockedUntil = new Date(now + 24 * 60 * 60 * 1000).toISOString();
      isPermanent = false;
      banDuration = "24h";
      actionTaken = "warning_1_day_block";
      label = "Strike 1 Issued: Warning 1 + Blocked for 1 Day (24h)";
    } else if (nextCount === 2) {
      blockedUntil = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
      isPermanent = false;
      banDuration = "168h";
      actionTaken = "warning_7_day_block";
      label = "Strike 2 Issued: Warning 2 + Blocked for 7 Days";
    } else {
      blockedUntil = null;
      isPermanent = true;
      banDuration = "876000h";
      actionTaken = "permanent_lifetime_block";
      label = "Strike 3 Issued: Account Permanently Blocked (Lifetime Ban)";
    }
  }

  const suspensionReason =
    params.action === "unblock" ? null : params.reason.trim() || "Suspicious / Fraud Activity";
  const nowIso = new Date().toISOString();

  // 2. Enforce immediately at Supabase Auth level (works even before SQL 019 migration!)
  if (resolvedUserId) {
    try {
      await sb.auth.admin.updateUserById(resolvedUserId, {
        ban_duration: banDuration,
        user_metadata: {
          ...existingMeta,
          fraud_strike_count: nextCount,
          blocked_until: blockedUntil,
          is_permanently_blocked: isPermanent,
          suspension_reason: suspensionReason,
          last_strike_action: actionTaken,
          last_strike_at: nowIso,
        },
      });
    } catch {
      // Non-blocking if dummy/non-auth record
    }
  }

  // 3. Persist on entity table (with clean fallback if 019 columns missing)
  if (params.targetType === "partner") {
    const extPayload: Record<string, unknown> = {
      fraud_strike_count: nextCount,
      blocked_until: blockedUntil,
      is_permanently_blocked: isPermanent,
      suspension_reason: suspensionReason,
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
      .eq("id", params.targetId);
    if (error && isMissingTableOrColumnError(error)) {
      await sb
        .from("delivery_partners")
        .update(
          params.action === "issue_strike"
            ? { is_online: false, ...(isPermanent ? { verified: false } : {}) }
            : { verified: true }
        )
        .eq("id", params.targetId);
    }
  } else if (params.targetType === "seller") {
    const extPayload: Record<string, unknown> = {
      fraud_strike_count: nextCount,
      blocked_until: blockedUntil,
      is_permanently_blocked: isPermanent,
      suspension_reason: suspensionReason,
      last_strike_at: nowIso,
      ...(params.action === "issue_strike"
        ? { is_open: false, ...(isPermanent ? { verified: false } : {}) }
        : { is_open: true }),
    };
    const { error } = await sb.from("agro_shops").update(extPayload).eq("id", params.targetId);
    if (error && isMissingTableOrColumnError(error)) {
      await sb
        .from("agro_shops")
        .update(isPermanent ? { verified: false } : {})
        .eq("id", params.targetId);
    }
  }

  // 4. Sync buyer / user_security_profiles best-effort
  if (resolvedUserId) {
    try {
      await sb.from("user_security_profiles").upsert(
        {
          user_id: resolvedUserId,
          is_blocked: params.action === "issue_strike",
          blocked_reason: suspensionReason,
          blocked_at: params.action === "issue_strike" ? nowIso : null,
          fraud_strike_count: nextCount,
          blocked_until: blockedUntil,
          is_permanently_blocked: isPermanent,
          suspension_reason: suspensionReason,
          last_strike_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: "user_id" }
      );
    } catch {
      // Optional before 014/019 migration
    }
  }

  // 5. Log into fraud_strikes ledger (best-effort)
  try {
    await sb.from("fraud_strikes").insert({
      target_type: params.targetType,
      target_id: params.targetId,
      user_id: resolvedUserId,
      strike_number: nextCount,
      action_taken: actionTaken,
      reason: suspensionReason || "Cleared by Admin",
      blocked_until: blockedUntil,
      issued_by: params.actorEmail,
    });
  } catch {
    // Optional before 019 migration
  }

  return {
    status: {
      fraud_strike_count: nextCount,
      blocked_until: blockedUntil,
      is_permanently_blocked: isPermanent,
      suspension_reason: suspensionReason,
    },
    actionTaken,
    label,
  };
}
