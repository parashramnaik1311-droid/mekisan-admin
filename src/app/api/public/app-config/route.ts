import { NextResponse } from "next/server";
import {
  APP_KEYS,
  type AppKey,
  evaluateAppConfigForClient,
  normalizeAppSettings,
  normalizeGlobalSettings,
} from "@/lib/appConfig";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store, max-age=0",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const appParam = (searchParams.get("app") || "buyer").toLowerCase();
    const platform = searchParams.get("platform")?.toLowerCase() === "ios" ? "ios" : "android";
    const version = searchParams.get("version");
    const userId = searchParams.get("userId");
    const phone = searchParams.get("phone");
    const email = searchParams.get("email");

    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("app_system_settings")
      .select("*")
      .in("setting_key", ["default", ...APP_KEYS]);

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 500, headers: CORS_HEADERS }
      );
    }

    const byKey = new Map<string, Record<string, unknown>>();
    for (const row of data ?? []) {
      if (row.setting_key) byKey.set(String(row.setting_key), row as Record<string, unknown>);
    }

    const globalSettings = normalizeGlobalSettings(byKey.get("default"));

    if (appParam === "all") {
      const apps = Object.fromEntries(
        APP_KEYS.map((key) => {
          const appCfg = normalizeAppSettings(key, byKey.get(key), globalSettings);
          return [
            key,
            evaluateAppConfigForClient({
              appSettings: appCfg,
              globalSettings,
              platform,
              currentVersion: version,
              userId,
              phone,
              email,
            }),
          ];
        })
      );
      return NextResponse.json(
        {
          apps,
          global: {
            maintenance_mode: globalSettings.maintenance_mode,
            maintenance_message: globalSettings.maintenance_message,
            gst_percentage: globalSettings.gst_percentage,
            currency_code: globalSettings.currency_code,
            currency_symbol: globalSettings.currency_symbol,
            supported_languages: globalSettings.supported_languages,
          },
        },
        { headers: CORS_HEADERS }
      );
    }

    const appKey: AppKey =
      appParam === "seller" || appParam === "partner" || appParam === "buyer"
        ? appParam
        : "buyer";

    const appSettings = normalizeAppSettings(appKey, byKey.get(appKey), globalSettings);
    const evaluated = evaluateAppConfigForClient({
      appSettings,
      globalSettings,
      platform,
      currentVersion: version,
      userId,
      phone,
      email,
    });

    return NextResponse.json(
      {
        ...evaluated,
        global: {
          gst_percentage: globalSettings.gst_percentage,
          currency_code: globalSettings.currency_code,
          currency_symbol: globalSettings.currency_symbol,
          supported_languages: globalSettings.supported_languages,
          terms_text: globalSettings.terms_text,
          privacy_policy_text: globalSettings.privacy_policy_text,
          faqs: globalSettings.faqs,
        },
      },
      { headers: CORS_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to evaluate app config" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
