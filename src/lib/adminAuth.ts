import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { canAccessSection, type AdminSectionId } from "./rbac";
import {
  ADMIN_COOKIE_NAME,
  isAllowedAdminEmail,
  parseAllowedAdminEmails,
  verifyAdminToken,
  type AdminSessionPayload,
} from "./sessionToken";

export function getAllowedAdminEmails(): string[] {
  return parseAllowedAdminEmails();
}

export function isEmailAllowedAdmin(email: string): boolean {
  return isAllowedAdminEmail(email);
}

export function verifyMasterPasscode(inputPasscode: string): boolean {
  const expected = process.env.ADMIN_PASSCODE?.trim();
  if (!expected || expected.length < 8) return false;
  const a = crypto.createHash("sha256").update(inputPasscode).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function getAdminSession(): Promise<AdminSessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  const session = await verifyAdminToken(token);
  if (!session) return null;
  // Super admins from env whitelist OR staff roles verified at sign-in
  if (session.authMode === "passcode" && !isEmailAllowedAdmin(session.email)) {
    return null;
  }
  return session;
}

export function isSameOriginRequest(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (!origin || !host) {
    return !origin;
  }
  try {
    const originHost = new URL(origin).host;
    return originHost.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export async function authorizeAdminApi(
  req?: Request,
  requiredSection?: AdminSectionId
): Promise<{ session: AdminSessionPayload } | { errorResponse: NextResponse }> {
  if (req && !isSameOriginRequest(req)) {
    return {
      errorResponse: NextResponse.json(
        { error: "CSRF check failed: Cross-origin write blocked." },
        { status: 403 }
      ),
    };
  }
  const session = await getAdminSession();
  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { error: "Unauthorized: Valid Me-Kisan OS Admin session required." },
        { status: 401 }
      ),
    };
  }
  if (requiredSection && !canAccessSection(session.role, requiredSection, session.permissions)) {
    return {
      errorResponse: NextResponse.json(
        {
          error: `Forbidden: Your role (${session.role}) does not have access to '${requiredSection}'.`,
        },
        { status: 403 }
      ),
    };
  }
  return { session };
}
