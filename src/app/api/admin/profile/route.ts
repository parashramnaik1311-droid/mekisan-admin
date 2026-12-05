import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { formatErrorMessage, isMissingTableOrColumnError, logAdminAudit } from "@/lib/auditLog";
import { getEffectivePermissions, ROLE_LABELS } from "@/lib/rbac";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export interface AdminProfileResponse {
  email: string;
  role: string;
  roleLabel: string;
  authMode: "supabase" | "passcode";
  employeeId: string;
  fullName: string;
  idPhotoUrl: string | null;
  phone: string;
  designation: string;
  department: string;
  assignedCity: string;
  allowedSections: string[];
  isActive: boolean;
  lastLoginAt: string | null;
  sessionIssuedAt: number;
  sessionExpiresAt: number;
  isSuperAdmin: boolean;
  migrationMissing?: boolean;
}

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req);
  if ("errorResponse" in auth) return auth.errorResponse;
  const { session } = auth;

  try {
    const sb = getSupabaseAdmin();
    const { data: staff, error } = await sb
      .from("admin_staff_roles")
      .select("*")
      .eq("email", session.email)
      .maybeSingle();

    const migrationMissing = isMissingTableOrColumnError(error);
    const customPerms =
      Array.isArray(staff?.custom_permissions) && staff.custom_permissions.length > 0
        ? staff.custom_permissions.map((s: unknown) => String(s))
        : session.permissions;

    const profile: AdminProfileResponse = {
      email: session.email,
      role: session.role,
      roleLabel: ROLE_LABELS[session.role] || session.role,
      authMode: session.authMode,
      employeeId: String(
        staff?.employee_id ||
          session.employeeId ||
          (session.role === "super_admin" ? "MK-SUPER-001" : "MK-STAFF-001")
      ),
      fullName: String(
        staff?.full_name ||
          (session.role === "super_admin" ? "Super Administrator" : session.email.split("@")[0])
      ),
      idPhotoUrl: staff?.id_photo_url ? String(staff.id_photo_url) : null,
      phone: String(staff?.phone || ""),
      designation: String(
        staff?.designation ||
          (session.role === "super_admin" ? "Founder / Super Admin" : ROLE_LABELS[session.role])
      ),
      department: String(staff?.department || "Me-Kisan Operations"),
      assignedCity: String(staff?.assigned_city || "All Cities"),
      allowedSections: getEffectivePermissions(session.role, customPerms),
      isActive: staff ? Boolean(staff.is_active) : true,
      lastLoginAt: staff?.last_login_at ? String(staff.last_login_at) : null,
      sessionIssuedAt: session.iat * 1000,
      sessionExpiresAt: session.exp * 1000,
      isSuperAdmin: session.role === "super_admin",
      migrationMissing:
        migrationMissing || (Boolean(staff) && !("employee_id" in (staff as Record<string, unknown>))),
    };

    return NextResponse.json({ profile });
  } catch (err) {
    return NextResponse.json(
      { error: formatErrorMessage(err, "Failed to load admin profile") },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req);
  if ("errorResponse" in auth) return auth.errorResponse;
  const { session } = auth;

  try {
    const body = (await req.json()) as {
      fullName?: string;
      phone?: string;
      idPhotoUrl?: string | null;
      employeeId?: string;
      designation?: string;
      department?: string;
      assignedCity?: string;
    };

    const sb = getSupabaseAdmin();
    const now = new Date().toISOString();

    const { data: existing } = await sb
      .from("admin_staff_roles")
      .select("*")
      .eq("email", session.email)
      .maybeSingle();

    const basePayload: Record<string, unknown> = {
      email: session.email,
      full_name:
        body.fullName?.trim() ||
        String(existing?.full_name || (session.role === "super_admin" ? "Super Administrator" : session.email.split("@")[0])),
      role: existing?.role || session.role,
      assigned_city:
        session.role === "super_admin" && body.assignedCity !== undefined
          ? body.assignedCity.trim() || "All Cities"
          : String(existing?.assigned_city || "All Cities"),
      is_active: existing ? Boolean(existing.is_active) : true,
      updated_at: now,
    };

    const extendedPayload: Record<string, unknown> = {
      ...basePayload,
      phone: body.phone !== undefined ? body.phone.trim() : String(existing?.phone || ""),
      id_photo_url:
        body.idPhotoUrl !== undefined
          ? body.idPhotoUrl || null
          : existing?.id_photo_url || null,
      employee_id:
        session.role === "super_admin" && body.employeeId !== undefined
          ? body.employeeId.trim().toUpperCase() || null
          : existing?.employee_id ||
            (session.role === "super_admin" ? "MK-SUPER-001" : null),
      designation:
        session.role === "super_admin" && body.designation !== undefined
          ? body.designation.trim() || ROLE_LABELS[session.role]
          : String(existing?.designation || ROLE_LABELS[session.role]),
      department:
        session.role === "super_admin" && body.department !== undefined
          ? body.department.trim() || "Operations"
          : String(existing?.department || "Operations"),
    };

    let res = await sb
      .from("admin_staff_roles")
      .upsert(extendedPayload, { onConflict: "email" })
      .select("*")
      .single();

    let migrationWarning = false;
    if (res.error && isMissingTableOrColumnError(res.error)) {
      migrationWarning = true;
      res = await sb
        .from("admin_staff_roles")
        .upsert(basePayload, { onConflict: "email" })
        .select("*")
        .single();
    }

    if (res.error) {
      return NextResponse.json(
        { error: formatErrorMessage(res.error, "Failed to save admin profile") },
        { status: 500 }
      );
    }

    await logAdminAudit({
      actorEmail: session.email,
      actorRole: session.role,
      action: "ADMIN_PROFILE_UPDATED",
      entityType: "admin_staff_roles",
      entityId: String(res.data?.id || session.email),
      details: {
        employeeId: extendedPayload.employee_id,
        hasPhoto: Boolean(extendedPayload.id_photo_url),
      },
      req,
    });

    return NextResponse.json({
      ok: true,
      staff: res.data,
      migrationMissing: migrationWarning,
    });
  } catch (err) {
    return NextResponse.json(
      { error: formatErrorMessage(err, "Failed to update admin profile") },
      { status: 500 }
    );
  }
}
