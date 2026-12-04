import { NextResponse } from "next/server";
import {
  getAllowedAdminEmails,
  isEmailAllowedAdmin,
  isSameOriginRequest,
  verifyMasterPasscode,
} from "@/lib/adminAuth";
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
import { createSupabaseAuthClient } from "@/lib/supabaseAdmin";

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
      secret?: string;
      mode?: "passcode" | "supabase";
    };
    const email = (body.email || "").trim().toLowerCase();
    const secret = body.secret || "";
    const mode = body.mode === "supabase" ? "supabase" : "passcode";

    if (!email || !secret) {
      return NextResponse.json(
        { error: "Admin email and password/passcode are required." },
        { status: 400 }
      );
    }

    if (getAllowedAdminEmails().length === 0) {
      return NextResponse.json(
        {
          error:
            "Server configuration error: ADMIN_ALLOWED_EMAILS is missing in Vercel/Netlify environment variables. Add it and Redeploy.",
        },
        { status: 500 }
      );
    }

    if (!isEmailAllowedAdmin(email)) {
      recordFailedLogin(ip);
      return NextResponse.json(
        { error: "Access denied: This email is not in ADMIN_ALLOWED_EMAILS." },
        { status: 403 }
      );
    }

    if (mode === "passcode") {
      const configuredPasscode = process.env.ADMIN_PASSCODE?.trim();
      if (!configuredPasscode || configuredPasscode.length < 8) {
        return NextResponse.json(
          {
            error:
              "Server configuration error: ADMIN_PASSCODE (min 8 chars) is missing in environment variables.",
          },
          { status: 500 }
        );
      }
      if (!verifyMasterPasscode(secret)) {
        recordFailedLogin(ip);
        return NextResponse.json({ error: "Invalid Admin Passcode." }, { status: 401 });
      }
    } else {
      const supabase = createSupabaseAuthClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: secret,
      });
      if (error || !data.user) {
        recordFailedLogin(ip);
        return NextResponse.json(
          { error: error?.message || "Invalid Supabase email or password." },
          { status: 401 }
        );
      }
    }

    clearLoginAttempts(ip);
    const token = await signAdminToken({
      email,
      role: "super_admin",
      authMode: mode,
    });

    const res = NextResponse.json({
      ok: true,
      admin: { email, role: "super_admin", authMode: mode },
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
