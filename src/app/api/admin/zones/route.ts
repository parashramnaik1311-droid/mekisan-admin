import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { isMissingTableOrColumnError, logAdminAudit } from "@/lib/auditLog";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "zones");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [zonesRes, cfgRes, shopsRes] = await Promise.all([
      sb.from("delivery_zones").select("*").order("created_at", { ascending: false }),
      sb.from("platform_config").select("*").eq("config_key", "default").maybeSingle(),
      sb
        .from("agro_shops")
        .select("id, shop_name, village, district, lat, lng, delivery_radius_km, verified")
        .order("shop_name"),
    ]);

    return NextResponse.json({
      migrationMissing: isMissingTableOrColumnError(zonesRes.error),
      zones: zonesRes.data ?? [],
      platformConfig: cfgRes.data ?? null,
      shops: shopsRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load delivery zones" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await authorizeAdminApi(req, "zones");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      zone_name: string;
      city: string;
      district: string;
      center_lat: number;
      center_lng: number;
      radius_km: number;
      base_fee: number;
      per_km_fee: number;
      surge_multiplier: number;
      rain_charge: number;
      peak_hour_charge: number;
    };

    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("delivery_zones")
      .insert({
        zone_name: body.zone_name.trim(),
        city: body.city.trim(),
        district: (body.district || "").trim(),
        center_lat: Number(body.center_lat || 19.7515),
        center_lng: Number(body.center_lng || 75.7139),
        radius_km: Number(body.radius_km || 15),
        base_fee: Number(body.base_fee || 20),
        per_km_fee: Number(body.per_km_fee || 25),
        surge_multiplier: Number(body.surge_multiplier || 1.0),
        rain_charge: Number(body.rain_charge || 0),
        peak_hour_charge: Number(body.peak_hour_charge || 0),
      })
      .select("*")
      .single();

    if (error) throw error;
    await logAdminAudit({
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "DELIVERY_ZONE_CREATED",
      entityType: "delivery_zones",
      entityId: data.id,
      details: { zone_name: data.zone_name, city: data.city },
      req,
    });
    return NextResponse.json({ zone: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create zone" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req, "zones");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as
      | {
          target: "zone";
          id: string;
          is_active?: boolean;
          surge_multiplier?: number;
          rain_charge?: number;
          peak_hour_charge?: number;
          radius_km?: number;
          base_fee?: number;
          per_km_fee?: number;
        }
      | {
          target: "shop_radius";
          shopId: string;
          delivery_radius_km: number;
        };

    const sb = getSupabaseAdmin();

    if (body.target === "shop_radius") {
      const { data, error } = await sb
        .from("agro_shops")
        .update({ delivery_radius_km: Math.max(1, Number(body.delivery_radius_km)) })
        .eq("id", body.shopId)
        .select("id, shop_name, delivery_radius_km")
        .single();
      if (error) throw error;
      return NextResponse.json({ shop: data });
    }

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.is_active === "boolean") updates.is_active = body.is_active;
    if (body.surge_multiplier !== undefined) updates.surge_multiplier = Number(body.surge_multiplier);
    if (body.rain_charge !== undefined) updates.rain_charge = Number(body.rain_charge);
    if (body.peak_hour_charge !== undefined) updates.peak_hour_charge = Number(body.peak_hour_charge);
    if (body.radius_km !== undefined) updates.radius_km = Number(body.radius_km);
    if (body.base_fee !== undefined) updates.base_fee = Number(body.base_fee);
    if (body.per_km_fee !== undefined) updates.per_km_fee = Number(body.per_km_fee);

    const { data, error } = await sb
      .from("delivery_zones")
      .update(updates)
      .eq("id", body.id)
      .select("*")
      .single();
    if (error) throw error;
    return NextResponse.json({ zone: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await authorizeAdminApi(req, "zones");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
    const sb = getSupabaseAdmin();
    const { error } = await sb.from("delivery_zones").delete().eq("id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Delete failed" },
      { status: 500 }
    );
  }
}
