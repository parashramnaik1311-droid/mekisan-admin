import { isValidAdminRole, type AdminRole } from "./rbac";

export const ADMIN_COOKIE_NAME = "mekisan_admin_session";
export const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours strict auto-logout

export interface AdminSessionPayload {
  email: string;
  role: AdminRole;
  authMode: "supabase" | "passcode";
  employeeId?: string;
  permissions?: string[];
  iat: number;
  exp: number;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(input: string): Uint8Array {
  const padded =
    input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getSigningSecret(): string | null {
  const secret = process.env.ADMIN_SESSION_SECRET?.trim();
  if (secret && secret.length >= 32) {
    return secret;
  }
  return null;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder().encode(secret);
  return crypto.subtle.importKey(
    "raw",
    enc,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function signAdminToken(
  payload: Omit<AdminSessionPayload, "iat" | "exp">
): Promise<string> {
  const secret = getSigningSecret();
  if (!secret) {
    throw new Error("ADMIN_SESSION_SECRET (min 32 chars) is not configured.");
  }
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: AdminSessionPayload = {
    ...payload,
    iat: now,
    exp: now + ADMIN_SESSION_TTL_SECONDS,
  };
  const bodyB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(fullPayload)));
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(bodyB64));
  const sigB64 = toBase64Url(new Uint8Array(sig));
  return `${bodyB64}.${sigB64}`;
}

export async function verifyAdminToken(
  token: string | undefined | null
): Promise<AdminSessionPayload | null> {
  if (!token || !token.includes(".")) return null;
  const secret = getSigningSecret();
  if (!secret) return null;

  const [bodyB64, sigB64] = token.split(".");
  if (!bodyB64 || !sigB64) return null;

  try {
    const key = await importHmacKey(secret);
    const expectedSig = new Uint8Array(
      await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(bodyB64))
    );
    const providedSig = fromBase64Url(sigB64);
    if (!timingSafeEqualBytes(expectedSig, providedSig)) {
      return null;
    }

    const parsed = JSON.parse(
      new TextDecoder().decode(fromBase64Url(bodyB64))
    ) as AdminSessionPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed?.email || !isValidAdminRole(parsed.role) || !parsed.exp || parsed.exp <= now) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseAllowedAdminEmails(): string[] {
  const raw = process.env.ADMIN_ALLOWED_EMAILS || "";
  return raw
    .split(/[,;\n]+/)
    .map((e) => e.replace(/^['"\s]+|['"\s]+$/g, "").toLowerCase())
    .filter(Boolean);
}

export function isAllowedAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const list = parseAllowedAdminEmails();
  return list.length > 0 && list.includes(normalized);
}
