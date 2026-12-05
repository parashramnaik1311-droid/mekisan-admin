import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { formatErrorMessage, isMissingTableOrColumnError, logAdminAudit } from "@/lib/auditLog";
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

    const firstStaff = staffRes.data?.[0] as Record<string, unknown> | undefined;
    const profileColsMissing =
      Boolean(firstStaff) && !("employee_id" in (firstStaff || {}));

    return NextResponse.json({
      migrationMissing:
        isMissingTableOrColumnError(staffRes.error) || isMissingTableOrColumnError(logsRes.error),
      profileMigrationMissing: profileColsMissing,
      isSuperAdmin: auth.session.role === "super_admin",
      staff: staffRes.data ?? [],
      auditLogs: logsRes.data ?? [],
      rolePermissions: ROLE_PERMISSIONS,
    });
  } catch (err) {
    return NextResponse.json(
      { error: formatErrorMessage(err, "Failed to load RBAC & audit logs") },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await authorizeAdminApi(req, "rbac");
  if ("errorResponse" in auth) return auth.errorResponse;

  if (auth.session.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can assign or modify staff roles & Employee IDs." },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as {
      email: string;
      full_name: string;
      role: string;
      assigned_city?: string;
      employee_id?: string;
      phone?: string;
      designation?: string;
      department?: string;
      id_photo_url?: string | null;
      custom_permissions?: string[] | null;
    };

    const email = (body.email || "").trim().toLowerCase();
    if (!email || !body.full_name?.trim() || !isValidAdminRole(body.role)) {
      return NextResponse.json({ error: "Valid email, name and role required." }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    const now = new Date().toISOString();
    const autoEmpId =
      body.employee_id?.trim().toUpperCase() ||
      `MK-EMP-${Math.floor(100 + Math.random() * 900)}`;

    const basePayload = {
      email,
      full_name: body.full_name.trim(),
      role: body.role,
      assigned_city: (body.assigned_city || "All Cities").trim(),
      is_active: true,
      updated_at: now,
    };

    const extendedPayload = {
      ...basePayload,
      employee_id: autoEmpId,
      phone: (body.phone || "").trim(),
      designation: (body.designation || "Admin Staff").trim(),
      department: (body.department || "Operations").trim(),
      id_photo_url: body.id_photo_url || null,
      custom_permissions:
        Array.isArray(body.custom_permissions) && body.custom_permissions.length > 0
          ? body.custom_permissions
          : null,
      assigned_by: auth.session.email,
    };

    let res = await sb
      .from("admin_staff_roles")
      .upsert(extendedPayload, { onConflict: "email" })
      .select("*")
      .single();

    if (res.error && isMissingTableOrColumnError(res.error)) {
      res = await sb
        .from("admin_staff_roles")
        .upsert(basePayload, { onConflict: "email" })
        .select("*")
        .single();
    }

    if (res.error) throw res.error;

    await logAdminAudit({
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "RBAC_STAFF_UPSERTED",
      entityType: "admin_staff_roles",
      entityId: res.data.id,
      details: {
        email,
        role: body.role,
        employee_id: autoEmpId,
        custom_permissions: extendedPayload.custom_permissions,
      },
      req,
    });
    return NextResponse.json({ staffMember: res.data });
  } catch (err) {
    return NextResponse.json(
      { error: formatErrorMessage(err, "Failed to save role") },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req, "rbac");
  if ("errorResponse" in auth) return auth.errorResponse;

  if (auth.session.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can change staff roles, status, or permissions." },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as {
      id: string;
      is_active?: boolean;
      role?: string;
      employee_id?: string;
      custom_permissions?: string[] | null;
    };
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.is_active === "boolean") updates.is_active = body.is_active;
    if (body.role && isValidAdminRole(body.role)) updates.role = body.role;
    if (body.employee_id !== undefined) updates.employee_id = body.employee_id.trim().toUpperCase();
    if (body.custom_permissions !== undefined) updates.custom_permissions = body.custom_permissions;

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
      { error: formatErrorMessage(err, "Update failed") },
      { status: 500 }
    );
  }
}
