import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  verifyAdminToken,
  type AdminSessionPayload,
} from "./sessionToken";

export function getAllowedAdminEmails(): string[] {
  const raw = process.env.ADMIN_ALLOWED_EMAILS || "";
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isEmailAllowedAdmin(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const allowed = getAllowedAdminEmails();
  if (allowed.length === 0) return false;
  return allowed.includes(normalized);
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
  if (!isEmailAllowedAdmin(session.email)) return null;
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
    // Allow non-browser server-to-server only when origin header absent and same host context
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
  req?: Request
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
  return { session };
}
