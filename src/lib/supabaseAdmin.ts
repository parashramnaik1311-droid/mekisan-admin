import "server-only";
import { createClient } from "@supabase/supabase-js";

export function cleanEnvValue(value: string | undefined): string {
  if (!value) return "";
  return value
    .replace(/\\n/g, "")
    .replace(/^['"\s]+|['"\s]+$/g, "")
    .trim();
}

export function resolveSupabaseUrl(): string {
  return cleanEnvValue(
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
  );
}

export function resolveServiceRoleKey(): string {
  return cleanEnvValue(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_KEY
  );
}

export function diagnoseSupabaseError(rawMessage: string): string {
  const url = resolveSupabaseUrl();
  const serviceKey = resolveServiceRoleKey();
  const issues: string[] = [];

  if (!url) {
    issues.push("NEXT_PUBLIC_SUPABASE_URL is missing");
  } else if (url.includes("your-project")) {
    issues.push("NEXT_PUBLIC_SUPABASE_URL still has placeholder 'your-project'");
  }

  if (!serviceKey) {
    issues.push("SUPABASE_SERVICE_ROLE_KEY is missing");
  } else if (serviceKey.includes("your-service-role-key") || serviceKey.includes("your_supabase")) {
    issues.push("SUPABASE_SERVICE_ROLE_KEY still has placeholder text");
  } else if (serviceKey.startsWith("sb_publishable_")) {
    issues.push(
      "SUPABASE_SERVICE_ROLE_KEY contains 'sb_publishable_...' (Anon key was pasted instead of Service Role / Secret key)"
    );
  } else if (!serviceKey.startsWith("sb_secret_") && !serviceKey.startsWith("eyJ")) {
    issues.push(
      `SUPABASE_SERVICE_ROLE_KEY format invalid (len=${serviceKey.length}; must start with 'sb_secret_' or 'eyJ')`
    );
  } else {
    issues.push(
      `Key present (len=${serviceKey.length}, startsWith=${
        serviceKey.startsWith("sb_secret_") ? "sb_secret_" : "eyJ"
      }), check that it belongs to the same Supabase project as ${url}`
    );
  }

  return `${rawMessage} — [${issues.join("; ")}]. Update Environment Variables in Vercel/Netlify and Redeploy.`;
}

export function getSupabaseAdmin() {
  const url = resolveSupabaseUrl();
  const serviceKey = resolveServiceRoleKey();
  if (!url || !serviceKey) {
    throw new Error(
      diagnoseSupabaseError("Missing Supabase server configuration")
    );
  }
  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function createSupabaseAuthClient() {
  const url = resolveSupabaseUrl();
  const anonKey = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in environment variables."
    );
  }
  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
