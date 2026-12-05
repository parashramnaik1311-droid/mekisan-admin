import { NextResponse } from "next/server";
import {
  getAllowedAdminEmails,
  isEmailAllowedAdmin,
  isSameOriginRequest,
  verifyMasterPasscode,
} from "@/lib/adminAuth";
import { logAdminAudit } from "@/lib/auditLog";
import { isValidAdminRole, type AdminRole } from "@/lib/rbac";
import {
  clearLoginAttempts,
  checkLoginRateLimit,
  recordFailedLogin,
} from "@/lib/rateLimit";
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_TTL_SECONDS,
  signAdminToken,
} from "@/lib/sessionToken";
import { createSupabaseAuthClient, getSupabaseAdmin } from "@/lib/supabaseAdmin";

function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    return fwd.split(",")[0].trim();
  }
  return req.headers.get("x-real-ip") || "unknown";
}

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Cross-origin login blocked." }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rate = checkLoginRateLimit(ip);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Too many failed login attempts. Try again in ${Math.ceil(
          rate.retryAfterSec / 60
        )} minute(s).`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      }
    );
  }

  try {
    const body = (await req.json()) as {
      email?: string;
      password?: string;
      secret?: string;
    };
    const email = (body.email || "").trim().toLowerCase();
    const secret = body.password ?? body.secret ?? "";

    if (!email || !secret) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const envAllowed = getAllowedAdminEmails();
    const isEnvWhitelisted = isEmailAllowedAdmin(email);

    // Look up staff RBAC role, Employee ID & custom section permissions in admin_staff_roles
    let staffRole: AdminRole | null = null;
    let staffDisabled = false;
    let staffEmployeeId: string | undefined;
    let staffPermissions: string[] | undefined;
    try {
      const sbAdmin = getSupabaseAdmin();
      const { data: staff } = await sbAdmin
        .from("admin_staff_roles")
        .select("*")
        .eq("email", email)
        .maybeSingle();
      if (staff) {
        if (staff.is_active === false) {
          staffDisabled = true;
        } else if (isValidAdminRole(staff.role)) {
          staffRole = staff.role;
        }
        if (staff.employee_id) {
          staffEmployeeId = String(staff.employee_id);
        }
        if (Array.isArray(staff.custom_permissions) && staff.custom_permissions.length > 0) {
          staffPermissions = staff.custom_permissions.map((s: unknown) => String(s));
        }
      }
    } catch {
      // Migration 018/023 optional before SQL push
    }

    if (staffDisabled && !isEnvWhitelisted) {
      return NextResponse.json(
        { error: "Access disabled by Super Admin. Contact your administrator." },
        { status: 403 }
      );
    }

    if (envAllowed.length === 0 && !staffRole) {
      return NextResponse.json(
        {
          error:
            "Server configuration error: ADMIN_ALLOWED_EMAILS is missing in deployment environment variables. Add it and Redeploy.",
        },
        { status: 500 }
      );
    }

    if (!isEnvWhitelisted && !staffRole) {
      recordFailedLogin(ip);
      return NextResponse.json(
        { error: "Access denied: This email is not in ADMIN_ALLOWED_EMAILS." },
        { status: 403 }
      );
    }

    const resolvedRole: AdminRole = staffRole ?? "super_admin";
    let authMode: "passcode" | "supabase" = "passcode";

    // Unified password check: accepts Master ADMIN_PASSCODE for env-whitelisted admins OR Supabase password
    if (isEnvWhitelisted && verifyMasterPasscode(secret)) {
      authMode = "passcode";
    } else {
      const supabase = createSupabaseAuthClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: secret,
      });
      if (error || !data.user) {
        recordFailedLogin(ip);
        return NextResponse.json(
          { error: "Invalid email or password / admin passcode." },
          { status: 401 }
        );
      }
      authMode = "supabase";
    }

    clearLoginAttempts(ip);
    const token = await signAdminToken({
      email,
      role: resolvedRole,
      authMode,
      ...(staffEmployeeId ? { employeeId: staffEmployeeId } : {}),
      ...(staffPermissions ? { permissions: staffPermissions } : {}),
    });

    try {
      const sbAdmin = getSupabaseAdmin();
      await sbAdmin
        .from("admin_staff_roles")
        .update({ last_login_at: new Date().toISOString() })
        .eq("email", email);
    } catch {
      // Ignore if migration 023 not yet run
    }

    await logAdminAudit({
      actorEmail: email,
      actorRole: resolvedRole,
      action: "ADMIN_LOGIN",
      entityType: "auth",
      details: { authMode },
      req,
    });

    const res = NextResponse.json({
      ok: true,
      admin: { email, role: resolvedRole, authMode },
    });
    res.cookies.set(ADMIN_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: ADMIN_SESSION_TTL_SECONDS,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Authentication error." },
      { status: 500 }
    );
  }
}
