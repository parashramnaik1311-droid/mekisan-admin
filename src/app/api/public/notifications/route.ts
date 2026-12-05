import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store, max-age=0",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

async function authenticateAppUser(req: Request) {
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!token) {
    return {
      errorResponse: NextResponse.json(
        { error: "Authorization Bearer token required." },
        { status: 401, headers: CORS_HEADERS }
      ),
    };
  }

  const sb = getSupabaseAdmin();
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data?.user) {
    return {
      errorResponse: NextResponse.json(
        { error: "Invalid or expired user session token." },
        { status: 401, headers: CORS_HEADERS }
      ),
    };
  }

  return { sb, user: data.user };
}

export async function GET(req: Request) {
  try {
    const auth = await authenticateAppUser(req);
    if ("errorResponse" in auth) return auth.errorResponse;
    const { sb, user } = auth;

    const { searchParams } = new URL(req.url);
    const roleParam = (searchParams.get("role") || "all").toLowerCase();
    const roleFilter =
      roleParam === "buyer" || roleParam === "seller" || roleParam === "partner"
        ? roleParam
        : "all";

    let notifQuery = sb
      .from("app_notifications")
      .select("*")
      .or(`target_user_id.is.null,target_user_id.eq.${user.id}`)
      .order("created_at", { ascending: false })
      .limit(80);

    if (roleFilter !== "all") {
      notifQuery = notifQuery.in("target_role", ["all", roleFilter]);
    }

    const [notifRes, readsRes] = await Promise.all([
      notifQuery,
      sb
        .from("app_notification_reads")
        .select("notification_id, read_at")
        .eq("user_id", user.id),
    ]);

    if (notifRes.error) {
      return NextResponse.json(
        { error: notifRes.error.message },
        { status: 500, headers: CORS_HEADERS }
      );
    }

    const readMap = new Map<string, string>();
    if (!readsRes.error && Array.isArray(readsRes.data)) {
      for (const r of readsRes.data) {
        if (r.notification_id) {
          readMap.set(String(r.notification_id), String(r.read_at || ""));
        }
      }
    }

    const notifications = (notifRes.data ?? []).map((n) => {
      const nid = String(n.id);
      const userReadAt = readMap.get(nid) || null;
      const directRead = Boolean(n.target_user_id === user.id && n.is_read);
      return {
        ...n,
        is_read: Boolean(userReadAt || directRead),
        read_at: userReadAt || (directRead ? n.read_at || null : null),
      };
    });

    const unreadCount = notifications.filter((n) => !n.is_read).length;

    return NextResponse.json(
      { notifications, unreadCount },
      { headers: CORS_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch notifications" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

async function handleMarkRead(req: Request) {
  try {
    const auth = await authenticateAppUser(req);
    if ("errorResponse" in auth) return auth.errorResponse;
    const { sb, user } = auth;

    const body = (await req.json()) as {
      action?: "mark_read" | "mark_all_read";
      notificationId?: string;
      role?: "all" | "buyer" | "seller" | "partner";
    };

    const now = new Date().toISOString();

    if (body.action === "mark_all_read") {
      let q = sb
        .from("app_notifications")
        .select("id, target_user_id")
        .or(`target_user_id.is.null,target_user_id.eq.${user.id}`)
        .order("created_at", { ascending: false })
        .limit(200);

      if (body.role && body.role !== "all") {
        q = q.in("target_role", ["all", body.role]);
      }

      const { data: rows, error: fetchErr } = await q;
      if (fetchErr) {
        return NextResponse.json(
          { error: fetchErr.message },
          { status: 500, headers: CORS_HEADERS }
        );
      }

      const ids = (rows ?? []).map((r) => String(r.id)).filter(Boolean);
      if (ids.length > 0) {
        await sb.from("app_notification_reads").upsert(
          ids.map((nid) => ({
            notification_id: nid,
            user_id: user.id,
            read_at: now,
          })),
          { onConflict: "notification_id,user_id" }
        );

        await sb
          .from("app_notifications")
          .update({ is_read: true, read_at: now, read_by: user.id })
          .eq("target_user_id", user.id)
          .eq("is_read", false);
      }

      return NextResponse.json(
        { ok: true, markedCount: ids.length, readAt: now },
        { headers: CORS_HEADERS }
      );
    }

    if (!body.notificationId) {
      return NextResponse.json(
        { error: "notificationId is required." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const { error: upsertErr } = await sb.from("app_notification_reads").upsert(
      {
        notification_id: body.notificationId,
        user_id: user.id,
        read_at: now,
      },
      { onConflict: "notification_id,user_id" }
    );

    if (upsertErr) {
      return NextResponse.json(
        { error: upsertErr.message },
        { status: 500, headers: CORS_HEADERS }
      );
    }

    await sb
      .from("app_notifications")
      .update({ is_read: true, read_at: now, read_by: user.id })
      .eq("id", body.notificationId)
      .eq("target_user_id", user.id);

    return NextResponse.json(
      { ok: true, notificationId: body.notificationId, readAt: now },
      { headers: CORS_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to mark notification as read" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

export async function POST(req: Request) {
  return handleMarkRead(req);
}

export async function PATCH(req: Request) {
  return handleMarkRead(req);
}
