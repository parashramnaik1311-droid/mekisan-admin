import "server-only";
import { getSupabaseAdmin } from "./supabaseAdmin";

export async function dispatchAppNotification(params: {
  targetRole: "all" | "buyer" | "seller" | "partner";
  targetUserId?: string | null;
  title: string;
  message: string;
  badge?: string;
  actionRoute?: string;
  ctaLabel?: string;
  imageUrl?: string | null;
  metadata?: Record<string, unknown>;
  createdBy?: string;
}) {
  try {
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("app_notifications")
      .insert({
        target_role: params.targetRole,
        target_user_id: params.targetUserId || null,
        title: params.title.trim(),
        message: params.message.trim(),
        badge: params.badge || "INFO",
        action_route: params.actionRoute || "/",
        cta_label: params.ctaLabel || null,
        image_url: params.imageUrl || null,
        metadata: params.metadata || {},
        created_by: params.createdBy || "admin",
      })
      .select("*")
      .single();
    if (error) return { ok: false, error: error.message, notification: null };
    return { ok: true, error: null, notification: data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Notification insert skipped",
      notification: null,
    };
  }
}
