import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { isMissingTableOrColumnError, logAdminAudit } from "@/lib/auditLog";
import { dispatchAppNotification } from "@/lib/pushNotification";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "notifications");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [notifRes, readsRes, shopsRes, partnersRes, usersRes] = await Promise.all([
      sb
        .from("app_notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(80),
      sb
        .from("app_notification_reads")
        .select("notification_id, user_id")
        .limit(1000),
      sb.from("agro_shops").select("id, owner_user_id, shop_name, owner_name, phone"),
      sb.from("delivery_partners").select("id, user_id, full_name, phone, vehicle_number"),
      sb.auth.admin.listUsers({ page: 1, perPage: 200 }).catch(() => ({ data: { users: [] } })),
    ]);

    const migrationMissing = isMissingTableOrColumnError(notifRes.error);
    const readCountMap = new Map<string, number>();
    if (!readsRes.error && Array.isArray(readsRes.data)) {
      for (const r of readsRes.data) {
        const nid = String(r.notification_id || "");
        if (!nid) continue;
        readCountMap.set(nid, (readCountMap.get(nid) ?? 0) + 1);
      }
    }

    const notifRows = (notifRes.data ?? []) as Array<Record<string, unknown>>;
    const readTrackingMissing =
      !migrationMissing &&
      (isMissingTableOrColumnError(readsRes.error) ||
        (notifRows.length > 0 && !("is_read" in notifRows[0])));

    const notifications = notifRows.map((n) => ({
      ...n,
      is_read: Boolean(n.is_read ?? false),
      read_at: (n.read_at as string | null) ?? null,
      read_by: (n.read_by as string | null) ?? null,
      read_count: readCountMap.get(String(n.id)) ?? 0,
    }));

    const recipientOptions: Array<{
      userId: string;
      role: "buyer" | "seller" | "partner";
      label: string;
      sub: string;
    }> = [];
    const seen = new Set<string>();

    for (const s of shopsRes.data ?? []) {
      const uid = s.owner_user_id ? String(s.owner_user_id) : "";
      if (!uid || seen.has(`s:${uid}`)) continue;
      seen.add(`s:${uid}`);
      recipientOptions.push({
        userId: uid,
        role: "seller",
        label: `🏪 ${String(s.shop_name || s.owner_name || "Seller")}`,
        sub: String(s.phone || ""),
      });
    }
    for (const p of partnersRes.data ?? []) {
      const uid = p.user_id ? String(p.user_id) : "";
      if (!uid || seen.has(`p:${uid}`)) continue;
      seen.add(`p:${uid}`);
      recipientOptions.push({
        userId: uid,
        role: "partner",
        label: `🛵 ${String(p.full_name || "Partner")}`,
        sub: `${String(p.phone || "")} • ${String(p.vehicle_number || "")}`,
      });
    }
    for (const u of usersRes.data?.users ?? []) {
      if (seen.has(`b:${u.id}`) || seen.has(`s:${u.id}`) || seen.has(`p:${u.id}`)) continue;
      seen.add(`b:${u.id}`);
      const meta = (u.user_metadata || {}) as Record<string, unknown>;
      recipientOptions.push({
        userId: u.id,
        role: "buyer",
        label: `🌾 ${String(meta.full_name || u.email?.split("@")[0] || "Buyer")}`,
        sub: String(u.email || u.phone || u.id.slice(0, 8)),
      });
    }

    return NextResponse.json({
      migrationMissing,
      readTrackingMissing,
      notifications,
      recipientOptions,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load notifications" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await authorizeAdminApi(req, "notifications");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      targetRole: "all" | "buyer" | "seller" | "partner";
      targetUserId?: string | null;
      title: string;
      message: string;
      badge?: string;
      actionRoute?: string;
      ctaLabel?: string;
    };

    if (!body.title?.trim() || !body.message?.trim()) {
      return NextResponse.json(
        { error: "Notification title and message are required." },
        { status: 400 }
      );
    }

    const res = await dispatchAppNotification({
      targetRole: body.targetRole || "all",
      targetUserId: body.targetUserId || null,
      title: body.title,
      message: body.message,
      badge: body.badge || "PROMO",
      actionRoute: body.actionRoute || "/",
      ctaLabel: body.ctaLabel || "Open Now",
      createdBy: auth.session.email,
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: res.error || "Run migration 021 in Supabase SQL Editor first." },
        { status: 500 }
      );
    }

    if (!body.targetUserId) {
      try {
        const sb = getSupabaseAdmin();
        await sb.from("marketing_campaigns").insert({
          channel: "push",
          title: body.title.trim(),
          message: body.message.trim(),
          audience: `all_${body.targetRole || "all"}`,
          created_by: auth.session.email,
          status: "sent",
        });
      } catch {}
    }

    await logAdminAudit({
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "ZOMATO_NOTIFICATION_SENT",
      entityType: "app_notifications",
      entityId: res.notification?.id ? String(res.notification.id) : null,
      details: {
        targetRole: body.targetRole,
        targetUserId: body.targetUserId || null,
        title: body.title,
        badge: body.badge,
      },
      req,
    });

    return NextResponse.json({ ok: true, notification: res.notification }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to send notification" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req, "notifications");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      action: "mark_read" | "mark_unread" | "mark_all_read";
      id?: string;
      targetRole?: "all" | "buyer" | "seller" | "partner";
    };

    const sb = getSupabaseAdmin();
    const now = new Date().toISOString();

    if (body.action === "mark_all_read") {
      let query = sb
        .from("app_notifications")
        .update({
          is_read: true,
          read_at: now,
          read_by: auth.session.email,
        })
        .eq("is_read", false);

      if (body.targetRole && body.targetRole !== "all") {
        query = query.eq("target_role", body.targetRole);
      }

      const { data, error } = await query.select("id");
      if (error) {
        if (isMissingTableOrColumnError(error)) {
          return NextResponse.json(
            {
              error:
                "Run supabase/migrations/022_per_app_settings_rollout_and_notification_reads.sql in Supabase SQL Editor first.",
            },
            { status: 400 }
          );
        }
        throw error;
      }

      await logAdminAudit({
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "NOTIFICATIONS_ALL_MARKED_READ",
        entityType: "app_notifications",
        entityId: body.targetRole || "all",
        details: { count: data?.length ?? 0 },
        req,
      });

      return NextResponse.json({ ok: true, updatedCount: data?.length ?? 0, readAt: now });
    }

    if (!body.id) {
      return NextResponse.json({ error: "Missing notification id." }, { status: 400 });
    }

    const markAsRead = body.action !== "mark_unread";
    const { data, error } = await sb
      .from("app_notifications")
      .update({
        is_read: markAsRead,
        read_at: markAsRead ? now : null,
        read_by: markAsRead ? auth.session.email : null,
      })
      .eq("id", body.id)
      .select("*")
      .single();

    if (error) {
      if (isMissingTableOrColumnError(error)) {
        return NextResponse.json(
          {
            error:
              "Run supabase/migrations/022_per_app_settings_rollout_and_notification_reads.sql in Supabase SQL Editor first.",
          },
          { status: 400 }
        );
      }
      throw error;
    }

    await logAdminAudit({
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: markAsRead ? "NOTIFICATION_MARKED_READ" : "NOTIFICATION_MARKED_UNREAD",
      entityType: "app_notifications",
      entityId: body.id,
      details: { is_read: markAsRead },
      req,
    });

    return NextResponse.json({ ok: true, notification: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update notification read status" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await authorizeAdminApi(req, "notifications");
  if ("errorResponse" in auth) return auth.errorResponse;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const sb = getSupabaseAdmin();
  const { error } = await sb.from("app_notifications").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
