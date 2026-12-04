import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { isMissingTableOrColumnError, logAdminAudit } from "@/lib/auditLog";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "marketing");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [couponsRes, bannersRes, campaignsRes, settingsRes] = await Promise.all([
      sb.from("promo_coupons").select("*").order("created_at", { ascending: false }),
      sb.from("app_banners").select("*").order("sort_order", { ascending: true }),
      sb.from("marketing_campaigns").select("*").order("created_at", { ascending: false }).limit(50),
      sb
        .from("app_system_settings")
        .select(
          "referral_enabled, referral_bonus_referrer, referral_bonus_referee, loyalty_plan_name, loyalty_monthly_fee, loyalty_free_delivery_min, loyalty_extra_discount_pct, loyalty_enabled"
        )
        .eq("setting_key", "default")
        .maybeSingle(),
    ]);

    const migrationMissing =
      isMissingTableOrColumnError(couponsRes.error) ||
      isMissingTableOrColumnError(bannersRes.error) ||
      isMissingTableOrColumnError(campaignsRes.error);

    return NextResponse.json({
      migrationMissing,
      coupons: couponsRes.data ?? [],
      banners: bannersRes.data ?? [],
      campaigns: campaignsRes.data ?? [],
      programSettings: settingsRes.data ?? {
        referral_enabled: true,
        referral_bonus_referrer: 50,
        referral_bonus_referee: 25,
        loyalty_plan_name: "Me-Kisan Gold",
        loyalty_monthly_fee: 99,
        loyalty_free_delivery_min: 199,
        loyalty_extra_discount_pct: 5,
        loyalty_enabled: true,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load marketing" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await authorizeAdminApi(req, "marketing");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as
      | {
          kind: "coupon";
          code: string;
          title: string;
          discount_type: "percent" | "flat";
          discount_value: number;
          max_discount: number;
          min_order_amount: number;
          usage_limit?: number;
        }
      | {
          kind: "banner";
          title: string;
          subtitle?: string;
          section: string;
          image_url?: string;
          target_route?: string;
          sort_order?: number;
        }
      | {
          kind: "campaign";
          channel: "push" | "sms" | "whatsapp";
          title: string;
          message: string;
          audience: string;
        };

    const sb = getSupabaseAdmin();

    if (body.kind === "coupon") {
      const { data, error } = await sb
        .from("promo_coupons")
        .insert({
          code: body.code.trim().toUpperCase(),
          title: body.title.trim(),
          discount_type: body.discount_type,
          discount_value: Number(body.discount_value),
          max_discount: Number(body.max_discount || 500),
          min_order_amount: Number(body.min_order_amount || 0),
          usage_limit: Number(body.usage_limit || 1000),
        })
        .select("*")
        .single();
      if (error) throw error;
      await logAdminAudit({
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "COUPON_CREATED",
        entityType: "promo_coupons",
        entityId: data.id,
        details: { code: data.code },
        req,
      });
      return NextResponse.json({ coupon: data });
    }

    if (body.kind === "banner") {
      const { data, error } = await sb
        .from("app_banners")
        .insert({
          title: body.title.trim(),
          subtitle: body.subtitle || "",
          section: body.section || "home_hero",
          image_url: body.image_url || "",
          target_route: body.target_route || "/bookings",
          sort_order: Number(body.sort_order || 1),
        })
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ banner: data });
    }

    if (body.kind === "campaign") {
      const { data, error } = await sb
        .from("marketing_campaigns")
        .insert({
          channel: body.channel,
          title: body.title.trim(),
          message: body.message.trim(),
          audience: body.audience || "all_buyers",
          created_by: auth.session.email,
          status: "queued",
        })
        .select("*")
        .single();
      if (error) throw error;
      await logAdminAudit({
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "CAMPAIGN_CREATED",
        entityType: "marketing_campaigns",
        entityId: data.id,
        details: { channel: body.channel, title: body.title },
        req,
      });
      return NextResponse.json({ campaign: data });
    }

    return NextResponse.json({ error: "Invalid marketing payload." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req, "marketing");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as
      | { kind: "toggle_coupon"; id: string; is_active: boolean }
      | { kind: "toggle_banner"; id: string; is_active: boolean }
      | {
          kind: "programs";
          referral_enabled: boolean;
          referral_bonus_referrer: number;
          referral_bonus_referee: number;
          loyalty_plan_name: string;
          loyalty_monthly_fee: number;
          loyalty_free_delivery_min: number;
          loyalty_extra_discount_pct: number;
          loyalty_enabled: boolean;
        };

    const sb = getSupabaseAdmin();

    if (body.kind === "toggle_coupon") {
      const { data, error } = await sb
        .from("promo_coupons")
        .update({ is_active: body.is_active })
        .eq("id", body.id)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ coupon: data });
    }

    if (body.kind === "toggle_banner") {
      const { data, error } = await sb
        .from("app_banners")
        .update({ is_active: body.is_active })
        .eq("id", body.id)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ banner: data });
    }

    const { data, error } = await sb
      .from("app_system_settings")
      .upsert(
        {
          setting_key: "default",
          referral_enabled: body.referral_enabled,
          referral_bonus_referrer: Number(body.referral_bonus_referrer),
          referral_bonus_referee: Number(body.referral_bonus_referee),
          loyalty_plan_name: body.loyalty_plan_name,
          loyalty_monthly_fee: Number(body.loyalty_monthly_fee),
          loyalty_free_delivery_min: Number(body.loyalty_free_delivery_min),
          loyalty_extra_discount_pct: Number(body.loyalty_extra_discount_pct),
          loyalty_enabled: body.loyalty_enabled,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "setting_key" }
      )
      .select("*")
      .single();
    if (error) throw error;
    return NextResponse.json({ programSettings: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await authorizeAdminApi(req, "marketing");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const url = new URL(req.url);
    const kind = url.searchParams.get("kind");
    const id = url.searchParams.get("id");
    if (!id || (kind !== "coupon" && kind !== "banner")) {
      return NextResponse.json({ error: "kind and id required" }, { status: 400 });
    }
    const sb = getSupabaseAdmin();
    const table = kind === "coupon" ? "promo_coupons" : "app_banners";
    const { error } = await sb.from(table).delete().eq("id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Delete failed" },
      { status: 500 }
    );
  }
}
