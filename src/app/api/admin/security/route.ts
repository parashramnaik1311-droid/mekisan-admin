import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "finance");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [alertsRes, profilesRes, configRes] = await Promise.all([
      sb
        .from("admin_fraud_alerts")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(120),
      sb
        .from("user_security_profiles")
        .select("user_id, phone_number, email, device_fingerprint_id, upi_id, buyer_terms_accepted, seller_terms_accepted, updated_at")
        .order("updated_at", { ascending: false })
        .limit(100),
      sb.from("platform_config").select("*").eq("config_key", "default").maybeSingle(),
    ]);

    return NextResponse.json({
      alerts: alertsRes.data ?? [],
      securityProfiles: profilesRes.data ?? [],
      platformConfig: configRes.data ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load security & config" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req, "finance");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as
      | {
          target: "fraud_alert";
          id: string;
          status: "open" | "reviewed" | "dismissed" | "confirmed_fraud";
        }
      | {
          target: "platform_config";
          platform_fee: number;
          default_commission_percentage: number;
          base_delivery_fee: number;
          per_km_delivery_fee: number;
          partner_delivery_share_pct: number;
          company_delivery_share_pct: number;
          buyer_cancellation_fee: number;
          seller_rejection_penalty: number;
          partner_cancel_penalty: number;
          default_cod_limit: number;
        };

    const sb = getSupabaseAdmin();

    if (body.target === "fraud_alert") {
      if (!["open", "reviewed", "dismissed", "confirmed_fraud"].includes(body.status)) {
        return NextResponse.json({ error: "Invalid alert status." }, { status: 400 });
      }
      const { data, error } = await sb
        .from("admin_fraud_alerts")
        .update({
          status: body.status,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", body.id)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ alert: data });
    }

    if (body.target === "platform_config") {
      const commission = Number(body.default_commission_percentage);
      const partnerShare = Number(body.partner_delivery_share_pct);
      const companyShare = Number(body.company_delivery_share_pct);

      if (commission < 0 || commission > 50) {
        return NextResponse.json(
          { error: "Commission % must be between 0 and 50." },
          { status: 400 }
        );
      }
      if (Math.abs(partnerShare + companyShare - 100) > 0.01) {
        return NextResponse.json(
          { error: "Partner share % + Company share % must equal 100%." },
          { status: 400 }
        );
      }

      const { data, error } = await sb
        .from("platform_config")
        .upsert(
          {
            config_key: "default",
            platform_fee: Math.max(0, Number(body.platform_fee)),
            default_commission_percentage: commission,
            base_delivery_fee: Math.max(0, Number(body.base_delivery_fee)),
            per_km_delivery_fee: Math.max(0, Number(body.per_km_delivery_fee)),
            partner_delivery_share_pct: partnerShare,
            company_delivery_share_pct: companyShare,
            buyer_cancellation_fee: Math.max(0, Number(body.buyer_cancellation_fee)),
            seller_rejection_penalty: Math.max(0, Number(body.seller_rejection_penalty)),
            partner_cancel_penalty: Math.max(0, Number(body.partner_cancel_penalty)),
            default_cod_limit: Math.max(500, Number(body.default_cod_limit)),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "config_key" }
        )
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ platformConfig: data });
    }

    return NextResponse.json({ error: "Invalid target." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 500 }
    );
  }
}
