import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { isMissingTableOrColumnError, logAdminAudit } from "@/lib/auditLog";
import { isValidAdminRole, ROLE_PERMISSIONS } from "@/lib/rbac";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "rbac");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [staffRes, logsRes] = await Promise.all([
      sb.from("admin_staff_roles").select("*").order("created_at", { ascending: false }),
      sb.from("admin_audit_logs").select("*").order("created_at", { ascending: false }).limit(150),
    ]);

    return NextResponse.json({
      migrationMissing:
        isMissingTableOrColumnError(staffRes.error) || isMissingTableOrColumnError(logsRes.error),
      staff: staffRes.data ?? [],
      auditLogs: logsRes.data ?? [],
      rolePermissions: ROLE_PERMISSIONS,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load RBAC & audit logs" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await authorizeAdminApi(req, "rbac");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      email: string;
      full_name: string;
      role: string;
      assigned_city?: string;
    };

    const email = (body.email || "").trim().toLowerCase();
    if (!email || !body.full_name?.trim() || !isValidAdminRole(body.role)) {
      return NextResponse.json({ error: "Valid email, name and role required." }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("admin_staff_roles")
      .upsert(
        {
          email,
          full_name: body.full_name.trim(),
          role: body.role,
          assigned_city: (body.assigned_city || "All Cities").trim(),
          is_active: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "email" }
      )
      .select("*")
      .single();

    if (error) throw error;

    await logAdminAudit({
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "RBAC_STAFF_UPSERTED",
      entityType: "admin_staff_roles",
      entityId: data.id,
      details: { email, role: body.role },
      req,
    });
    return NextResponse.json({ staffMember: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save role" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req, "rbac");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      id: string;
      is_active?: boolean;
      role?: string;
    };
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.is_active === "boolean") updates.is_active = body.is_active;
    if (body.role && isValidAdminRole(body.role)) updates.role = body.role;

    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("admin_staff_roles")
      .update(updates)
      .eq("id", body.id)
      .select("*")
      .single();
    if (error) throw error;
    return NextResponse.json({ staffMember: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 500 }
    );
  }
}
