import "server-only";
import { getSupabaseAdmin } from "./supabaseAdmin";

export function formatErrorMessage(err: unknown, fallback = "Unexpected server error"): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === "object" && "message" in err) {
    const msg = String((err as { message?: unknown }).message || "").trim();
    if (msg) return msg;
  }
  return fallback;
}

export function isMissingTableOrColumnError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: string; message?: string };
  const msg = (record.message || "").toLowerCase();
  return (
    record.code === "42P01" ||
    record.code === "42703" ||
    record.code === "PGRST205" ||
    record.code === "PGRST204" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

export async function logAdminAudit(params: {
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  req?: Request;
}): Promise<void> {
  try {
    const sb = getSupabaseAdmin();
    const ip =
      params.req?.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
      params.req?.headers.get("x-real-ip") ||
      "unknown";
    await sb.from("admin_audit_logs").insert({
      actor_email: params.actorEmail,
      actor_role: params.actorRole,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId || null,
      details: params.details || {},
      ip_address: ip,
    });
  } catch {
    // Non-blocking audit logging
  }
}
