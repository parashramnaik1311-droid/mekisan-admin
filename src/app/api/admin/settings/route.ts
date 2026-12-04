import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { isMissingTableOrColumnError, logAdminAudit } from "@/lib/auditLog";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const DEFAULT_SETTINGS = {
  setting_key: "default",
  min_android_version: "1.0.0",
  latest_android_version: "1.2.0",
  min_ios_version: "1.0.0",
  latest_ios_version: "1.2.0",
  force_update: false,
  maintenance_mode: false,
  maintenance_message: "Scheduled maintenance in progress.",
  gst_percentage: 5,
  currency_code: "INR",
  currency_symbol: "₹",
  supported_languages: ["en", "mr", "hi"],
  notification_templates: {
    order_confirmed: "Your Me-Kisan OS order {{code}} is confirmed!",
    rider_assigned: "Partner {{rider}} is on the way.",
    order_delivered: "Order {{code}} delivered safely.",
  },
  terms_text:
    "Me-Kisan OS Platform Terms & Conditions apply across Buyer, Seller and Delivery Partners.",
  privacy_policy_text:
    "Me-Kisan OS protects farmer, merchant and delivery partner data strictly under Indian IT rules.",
  faqs: [
    {
      q: "Return policy duration?",
      a: "7 days with photo proof for damaged, wrong, or missing items.",
    },
  ],
  integration_providers: {
    maps_provider: "Carto + OpenStreetMap",
    sms_provider: "Supabase OTP / MSG91",
    payment_gateway: "Razorpay Live",
  },
};

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "settings");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("app_system_settings")
      .select("*")
      .eq("setting_key", "default")
      .maybeSingle();

    const apiKeyStatus = {
      supabase: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
      razorpay: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
      maps: Boolean(process.env.NEXT_PUBLIC_CARTO_API_KEY || data?.integration_providers?.maps_provider),
      sms: Boolean(data?.integration_providers?.sms_provider),
    };

    return NextResponse.json({
      migrationMissing: isMissingTableOrColumnError(error),
      settings: data ?? DEFAULT_SETTINGS,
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

    const { data, error } = await sb
      .from("app_system_settings")
      .upsert(
        {
          setting_key: "default",
          min_android_version: String(body.min_android_version || "1.0.0"),
          latest_android_version: String(body.latest_android_version || "1.2.0"),
          min_ios_version: String(body.min_ios_version || "1.0.0"),
          latest_ios_version: String(body.latest_ios_version || "1.2.0"),
          force_update: Boolean(body.force_update),
          maintenance_mode: Boolean(body.maintenance_mode),
          maintenance_message: String(body.maintenance_message || "Scheduled maintenance in progress."),
          gst_percentage: Math.max(0, Math.min(28, Number(body.gst_percentage ?? 5))),
          currency_code: String(body.currency_code || "INR"),
          currency_symbol: String(body.currency_symbol || "₹"),
          supported_languages: Array.isArray(body.supported_languages)
            ? body.supported_languages
            : ["en", "mr", "hi"],
          notification_templates:
            body.notification_templates || DEFAULT_SETTINGS.notification_templates,
          terms_text: String(body.terms_text || DEFAULT_SETTINGS.terms_text),
          privacy_policy_text: String(
            body.privacy_policy_text || DEFAULT_SETTINGS.privacy_policy_text
          ),
          faqs: Array.isArray(body.faqs) ? body.faqs : DEFAULT_SETTINGS.faqs,
          integration_providers:
            body.integration_providers || DEFAULT_SETTINGS.integration_providers,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "setting_key" }
      )
      .select("*")
      .single();

    if (error) throw error;

    await logAdminAudit({
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "SYSTEM_SETTINGS_UPDATED",
      entityType: "app_system_settings",
      entityId: "default",
      details: {
        force_update: body.force_update,
        gst_percentage: body.gst_percentage,
        maintenance_mode: body.maintenance_mode,
      },
      req,
    });
    return NextResponse.json({ settings: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save settings" },
      { status: 500 }
    );
  }
}
