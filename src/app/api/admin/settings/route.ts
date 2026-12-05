import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import {
  APP_KEYS,
  APP_LABELS,
  type AppKey,
  type AppSpecificSettings,
  normalizeAppSettings,
  normalizeGlobalSettings,
  normalizeUiThemeConfig,
} from "@/lib/appConfig";
import { formatErrorMessage, isMissingTableOrColumnError, logAdminAudit } from "@/lib/auditLog";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

async function upsertSettingsRowsIndividually(
  sb: SupabaseClient,
  rows: Array<Record<string, unknown>>
): Promise<{ rows: Array<Record<string, unknown>>; error: unknown }> {
  const results = await Promise.all(
    rows.map((row) =>
      sb
        .from("app_system_settings")
        .upsert(row, { onConflict: "setting_key" })
        .select("*")
        .maybeSingle()
    )
  );
  for (const res of results) {
    if (res.error) return { rows: [], error: res.error };
  }
  return {
    rows: results
      .map((r) => r.data as Record<string, unknown> | null)
      .filter((r): r is Record<string, unknown> => Boolean(r)),
    error: null,
  };
}

export interface TestUserOption {
  userId: string;
  role: AppKey;
  label: string;
  phone: string;
  email: string;
}

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "settings");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [settingsRes, shopsRes, partnersRes, usersRes] = await Promise.all([
      sb
        .from("app_system_settings")
        .select("*")
        .in("setting_key", ["default", ...APP_KEYS]),
      sb
        .from("agro_shops")
        .select("owner_user_id, shop_name, owner_name, phone")
        .limit(200)
        .then((r) => (r.error ? { data: [] } : r)),
      sb
        .from("delivery_partners")
        .select("user_id, full_name, phone, email")
        .limit(200)
        .then((r) => (r.error ? { data: [] } : r)),
      sb.auth.admin
        .listUsers({ page: 1, perPage: 250 })
        .catch(() => ({ data: { users: [] } })),
    ]);

    const rows = (settingsRes.data ?? []) as Array<Record<string, unknown>>;
    const byKey = new Map<string, Record<string, unknown>>();
    for (const row of rows) {
      if (row.setting_key) byKey.set(String(row.setting_key), row);
    }

    const defaultRow = byKey.get("default");
    const globalSettings = normalizeGlobalSettings(defaultRow);

    const appSettings: Record<AppKey, AppSpecificSettings> = {
      buyer: normalizeAppSettings("buyer", byKey.get("buyer"), globalSettings),
      seller: normalizeAppSettings("seller", byKey.get("seller"), globalSettings),
      partner: normalizeAppSettings("partner", byKey.get("partner"), globalSettings),
    };

    const migrationMissing = isMissingTableOrColumnError(settingsRes.error);
    const hasRolloutCols =
      Boolean(defaultRow && "update_rollout_mode" in defaultRow) ||
      APP_KEYS.some((k) => {
        const r = byKey.get(k);
        return Boolean(r && "update_rollout_mode" in r);
      });
    const perAppMigrationMissing = !migrationMissing && !hasRolloutCols;
    const themeMigrationMissing = !migrationMissing && Boolean(defaultRow && !("ui_theme_config" in defaultRow));

    const testUserOptions: TestUserOption[] = [];
    const seen = new Set<string>();

    const authUserMap = new Map<string, { email: string; phone: string; name: string }>();
    for (const u of usersRes.data?.users ?? []) {
      const meta = (u.user_metadata || {}) as Record<string, unknown>;
      authUserMap.set(u.id, {
        email: String(u.email || ""),
        phone: String(u.phone || meta.phone || ""),
        name: String(meta.full_name || u.email?.split("@")[0] || "User"),
      });
    }

    for (const s of shopsRes.data ?? []) {
      const uid = s.owner_user_id ? String(s.owner_user_id) : "";
      if (!uid || seen.has(`seller:${uid}`)) continue;
      seen.add(`seller:${uid}`);
      const authInfo = authUserMap.get(uid);
      testUserOptions.push({
        userId: uid,
        role: "seller",
        label: String(s.shop_name || s.owner_name || authInfo?.name || "Seller"),
        phone: String(s.phone || authInfo?.phone || ""),
        email: authInfo?.email || "",
      });
    }

    for (const p of partnersRes.data ?? []) {
      const uid = p.user_id ? String(p.user_id) : "";
      if (!uid || seen.has(`partner:${uid}`)) continue;
      seen.add(`partner:${uid}`);
      const authInfo = authUserMap.get(uid);
      testUserOptions.push({
        userId: uid,
        role: "partner",
        label: String(p.full_name || authInfo?.name || "Partner"),
        phone: String(p.phone || authInfo?.phone || ""),
        email: String(p.email || authInfo?.email || ""),
      });
    }

    for (const u of usersRes.data?.users ?? []) {
      if (seen.has(`seller:${u.id}`) || seen.has(`partner:${u.id}`) || seen.has(`buyer:${u.id}`)) {
        continue;
      }
      seen.add(`buyer:${u.id}`);
      const authInfo = authUserMap.get(u.id);
      testUserOptions.push({
        userId: u.id,
        role: "buyer",
        label: authInfo?.name || "Buyer",
        phone: authInfo?.phone || "",
        email: authInfo?.email || "",
      });
    }

    const apiKeyStatus = {
      supabase: Boolean(
        process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
      ),
      razorpay: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
      maps: Boolean(
        process.env.NEXT_PUBLIC_CARTO_API_KEY || globalSettings.integration_providers?.maps_provider
      ),
      sms: Boolean(globalSettings.integration_providers?.sms_provider),
    };

    return NextResponse.json({
      migrationMissing,
      perAppMigrationMissing,
      themeMigrationMissing,
      settings: globalSettings,
      globalSettings,
      appSettings,
      testUserOptions,
      apiKeyStatus,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load system settings" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req, "settings");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const sb = getSupabaseAdmin();
    const now = new Date().toISOString();

    // Quick Master Switch: Turn Maintenance Mode ON or OFF across all apps at once
    if (body.action === "toggle_all_maintenance") {
      const enabled = Boolean(body.enabled);
      const message = String(
        body.maintenance_message ||
          "Scheduled maintenance in progress across Me-Kisan OS. We will be back shortly."
      ).trim();
      const endsAt = body.maintenance_ends_at ? String(body.maintenance_ends_at) : null;

      const { data: existingRows } = await sb
        .from("app_system_settings")
        .select("*")
        .in("setting_key", ["default", ...APP_KEYS]);

      const existingMap = new Map<string, Record<string, unknown>>();
      for (const r of existingRows ?? []) {
        if (r.setting_key) existingMap.set(String(r.setting_key), r as Record<string, unknown>);
      }

      const globalBase = normalizeGlobalSettings(existingMap.get("default"));
      const rowsToUpsert = [
        {
          setting_key: "default",
          app_label: "Me-Kisan OS (Global)",
          min_android_version: globalBase.min_android_version,
          latest_android_version: globalBase.latest_android_version,
          min_ios_version: globalBase.min_ios_version,
          latest_ios_version: globalBase.latest_ios_version,
          force_update: globalBase.force_update,
          maintenance_mode: enabled,
          maintenance_message: message,
          maintenance_ends_at: enabled ? endsAt : null,
          gst_percentage: globalBase.gst_percentage,
          currency_code: globalBase.currency_code,
          currency_symbol: globalBase.currency_symbol,
          supported_languages: globalBase.supported_languages,
          notification_templates: globalBase.notification_templates,
          terms_text: globalBase.terms_text,
          privacy_policy_text: globalBase.privacy_policy_text,
          faqs: globalBase.faqs,
          integration_providers: globalBase.integration_providers,
          updated_at: now,
        },
        ...APP_KEYS.map((key) => {
          const app = normalizeAppSettings(key, existingMap.get(key), globalBase);
          return {
            ...app,
            setting_key: key,
            app_label: APP_LABELS[key],
            maintenance_mode: enabled,
            maintenance_message: message,
            maintenance_ends_at: enabled ? endsAt : null,
            updated_at: now,
          };
        }),
      ];

      const { error } = await upsertSettingsRowsIndividually(sb, rowsToUpsert);

      if (error) {
        if (isMissingTableOrColumnError(error)) {
          return NextResponse.json(
            {
              error:
                "Run supabase/migrations/022_per_app_settings_rollout_and_notification_reads.sql in Supabase SQL Editor first.",
            },
            { status: 400 }
          );
        }
        return NextResponse.json(
          { error: formatErrorMessage(error, "Failed to update maintenance mode") },
          { status: 500 }
        );
      }

      await logAdminAudit({
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: enabled ? "GLOBAL_MAINTENANCE_ENABLED" : "GLOBAL_MAINTENANCE_DISABLED",
        entityType: "app_system_settings",
        entityId: "all_apps",
        details: { enabled, message, endsAt },
        req,
      });

      return NextResponse.json({ ok: true, enabled, maintenance_message: message });
    }

    // Standard full or per-app save
    const globalInput = (body.globalSettings as Record<string, unknown> | undefined) ?? body;
    const normalizedGlobal = normalizeGlobalSettings(globalInput);

    const appInputs = body.appSettings as
      | Partial<Record<AppKey, Record<string, unknown>>>
      | undefined;

    const normalizedUiTheme = normalizeUiThemeConfig(globalInput.ui_theme_config);
    const upsertRows: Array<Record<string, unknown>> = [
      {
        setting_key: "default",
        app_label: "Me-Kisan OS (Global)",
        min_android_version: normalizedGlobal.min_android_version,
        latest_android_version: normalizedGlobal.latest_android_version,
        min_ios_version: normalizedGlobal.min_ios_version,
        latest_ios_version: normalizedGlobal.latest_ios_version,
        force_update: normalizedGlobal.force_update,
        maintenance_mode: normalizedGlobal.maintenance_mode,
        maintenance_message: normalizedGlobal.maintenance_message,
        maintenance_ends_at: normalizedGlobal.maintenance_ends_at,
        gst_percentage: normalizedGlobal.gst_percentage,
        currency_code: normalizedGlobal.currency_code,
        currency_symbol: normalizedGlobal.currency_symbol,
        supported_languages: normalizedGlobal.supported_languages,
        notification_templates: normalizedGlobal.notification_templates,
        terms_text: normalizedGlobal.terms_text,
        privacy_policy_text: normalizedGlobal.privacy_policy_text,
        faqs: normalizedGlobal.faqs,
        integration_providers: normalizedGlobal.integration_providers,
        ui_theme_config: normalizedUiTheme,
        updated_at: now,
      },
    ];

    const savedAppSummaries: Record<string, unknown> = {};
    if (appInputs) {
      for (const appKey of APP_KEYS) {
        const rawApp = appInputs[appKey];
        if (!rawApp) continue;
        const normalizedApp = normalizeAppSettings(appKey, rawApp, normalizedGlobal);
        upsertRows.push({
          setting_key: appKey,
          app_label: APP_LABELS[appKey],
          min_android_version: normalizedApp.min_android_version,
          latest_android_version: normalizedApp.latest_android_version,
          min_ios_version: normalizedApp.min_ios_version,
          latest_ios_version: normalizedApp.latest_ios_version,
          android_store_url: normalizedApp.android_store_url,
          ios_store_url: normalizedApp.ios_store_url,
          update_title: normalizedApp.update_title,
          update_notes: normalizedApp.update_notes,
          update_rollout_mode: normalizedApp.force_update
            ? "all"
            : normalizedApp.update_rollout_mode,
          rollout_percentage: normalizedApp.rollout_percentage,
          test_user_ids: normalizedApp.test_user_ids,
          test_phones: normalizedApp.test_phones,
          test_emails: normalizedApp.test_emails,
          test_force_update: normalizedApp.test_force_update,
          force_update: normalizedApp.force_update,
          maintenance_mode: normalizedApp.maintenance_mode,
          maintenance_message: normalizedApp.maintenance_message,
          maintenance_ends_at: normalizedApp.maintenance_ends_at,
          gst_percentage: normalizedGlobal.gst_percentage,
          currency_code: normalizedGlobal.currency_code,
          currency_symbol: normalizedGlobal.currency_symbol,
          supported_languages: normalizedGlobal.supported_languages,
          updated_at: now,
        });
        savedAppSummaries[appKey] = {
          maintenance_mode: normalizedApp.maintenance_mode,
          force_update: normalizedApp.force_update,
          update_rollout_mode: normalizedApp.update_rollout_mode,
          rollout_percentage: normalizedApp.rollout_percentage,
          test_users_count:
            normalizedApp.test_user_ids.length +
            normalizedApp.test_phones.length +
            normalizedApp.test_emails.length,
          latest_android_version: normalizedApp.latest_android_version,
        };
      }
    }

    let themeMigrationWarning = false;
    let { rows: data, error } = await upsertSettingsRowsIndividually(sb, upsertRows);

    // Graceful retry if Migration 023 (ui_theme_config column) has not been applied yet
    if (error && isMissingTableOrColumnError(error) && /ui_theme_config/i.test(formatErrorMessage(error))) {
      themeMigrationWarning = true;
      const fallbackRows = upsertRows.map((r) => {
        const copy = { ...r };
        delete copy.ui_theme_config;
        return copy;
      });
      const retryRes = await upsertSettingsRowsIndividually(sb, fallbackRows);
      data = retryRes.rows;
      error = retryRes.error;
    }

    if (error) {
      if (isMissingTableOrColumnError(error)) {
        return NextResponse.json(
          {
            error:
              "Database columns missing. Run supabase/migrations/022_per_app_settings_rollout_and_notification_reads.sql in Supabase SQL Editor first.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json(
        { error: formatErrorMessage(error, "Failed to save settings") },
        { status: 500 }
      );
    }

    await logAdminAudit({
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "SYSTEM_SETTINGS_UPDATED",
      entityType: "app_system_settings",
      entityId: "default+apps",
      details: {
        global_maintenance: normalizedGlobal.maintenance_mode,
        gst_percentage: normalizedGlobal.gst_percentage,
        apps: savedAppSummaries,
      },
      req,
    });

    const returnedRows = (data ?? []) as Array<Record<string, unknown>>;
    const byKey = new Map<string, Record<string, unknown>>();
    for (const r of returnedRows) {
      if (r.setting_key) byKey.set(String(r.setting_key), r);
    }

    const updatedGlobal = normalizeGlobalSettings(byKey.get("default") ?? globalInput);
    const updatedApps: Record<AppKey, AppSpecificSettings> = {
      buyer: normalizeAppSettings("buyer", byKey.get("buyer") ?? appInputs?.buyer, updatedGlobal),
      seller: normalizeAppSettings(
        "seller",
        byKey.get("seller") ?? appInputs?.seller,
        updatedGlobal
      ),
      partner: normalizeAppSettings(
        "partner",
        byKey.get("partner") ?? appInputs?.partner,
        updatedGlobal
      ),
    };

    return NextResponse.json({
      settings: updatedGlobal,
      globalSettings: updatedGlobal,
      appSettings: updatedApps,
      themeMigrationMissing: themeMigrationWarning,
    });
  } catch (err) {
    return NextResponse.json(
      { error: formatErrorMessage(err, "Failed to save settings") },
      { status: 500 }
    );
  }
}
