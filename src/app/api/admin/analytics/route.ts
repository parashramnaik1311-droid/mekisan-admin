import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "analytics");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [ordersRes, shopsRes, partnersRes, cfgRes] = await Promise.all([
      sb
        .from("orders")
        .select(
          "id, order_code, shop_id, farmer_user_id, farmer_name, items, total_amount, commission_amount, delivery_fee, platform_fee, status, created_at, updated_at, agro_shops(shop_name, district)"
        )
        .order("created_at", { ascending: false })
        .limit(1000),
      sb.from("agro_shops").select("id, shop_name, village, district, verified"),
      sb
        .from("delivery_partners")
        .select("id, full_name, phone, completed_deliveries, declined_offers, rating_score, pending_cod_cash"),
      sb.from("app_system_settings").select("gst_percentage").eq("setting_key", "default").maybeSingle(),
    ]);

    const orders = ordersRes.data ?? [];
    const shops = shopsRes.data ?? [];
    const partners = partnersRes.data ?? [];
    const gstPct = Number(cfgRes.data?.gst_percentage ?? 5);

    const validOrders = orders.filter((o) => o.status !== "cancelled" && o.status !== "rejected");
    const totalSales = validOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
    const totalCommission = validOrders.reduce((s, o) => s + Number(o.commission_amount || 0), 0);
    const totalPlatformFees = validOrders.reduce((s, o) => s + Number(o.platform_fee || 0), 0);
    const estimatedGst = Math.round((totalCommission + totalPlatformFees) * (gstPct / 100) * 100) / 100;

    // Top Shops / Vendors
    const shopAgg = new Map<string, { id: string; name: string; district: string; orders: number; revenue: number }>();
    for (const s of shops) {
      shopAgg.set(s.id, { id: s.id, name: s.shop_name, district: s.district, orders: 0, revenue: 0 });
    }
    for (const o of validOrders) {
      const existing = shopAgg.get(o.shop_id) || {
        id: o.shop_id,
        name: (o.agro_shops as { shop_name?: string } | null)?.shop_name || "Shop",
        district: (o.agro_shops as { district?: string } | null)?.district || "",
        orders: 0,
        revenue: 0,
      };
      existing.orders += 1;
      existing.revenue += Number(o.total_amount || 0);
      shopAgg.set(o.shop_id, existing);
    }
    const topVendors = Array.from(shopAgg.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    // Top Ordered Items
    const itemAgg = new Map<string, { name: string; quantity: number; revenue: number }>();
    for (const o of validOrders) {
      const list = Array.isArray(o.items) ? (o.items as Array<{ name?: string; quantity?: number; price?: number }>) : [];
      for (const it of list) {
        const name = (it.name || "Agri Item").trim();
        const qty = Number(it.quantity || 1);
        const rev = qty * Number(it.price || 0);
        const cur = itemAgg.get(name) || { name, quantity: 0, revenue: 0 };
        cur.quantity += qty;
        cur.revenue += rev;
        itemAgg.set(name, cur);
      }
    }
    const topItems = Array.from(itemAgg.values())
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 10);

    // Customer Retention & Cohort
    const buyerOrderCounts = new Map<string, number>();
    for (const o of validOrders) {
      const key = o.farmer_user_id || o.farmer_name;
      if (!key) continue;
      buyerOrderCounts.set(key, (buyerOrderCounts.get(key) || 0) + 1);
    }
    let oneTimeBuyers = 0;
    let repeatBuyers = 0;
    let loyalBuyers = 0;
    for (const count of buyerOrderCounts.values()) {
      if (count === 1) oneTimeBuyers += 1;
      else if (count <= 3) repeatBuyers += 1;
      else loyalBuyers += 1;
    }
    const totalUniqueBuyers = oneTimeBuyers + repeatBuyers + loyalBuyers;
    const retentionPct =
      totalUniqueBuyers > 0
        ? Math.round(((repeatBuyers + loyalBuyers) / totalUniqueBuyers) * 100)
        : 0;

    // Average delivery time (minutes) on delivered orders
    const deliveredDurations: number[] = [];
    for (const o of orders) {
      if (o.status === "delivered" && o.created_at && o.updated_at) {
        const mins =
          (new Date(o.updated_at).getTime() - new Date(o.created_at).getTime()) / 60000;
        if (mins > 1 && mins < 600) deliveredDurations.push(mins);
      }
    }
    const avgDeliveryMinutes =
      deliveredDurations.length > 0
        ? Math.round(deliveredDurations.reduce((a, b) => a + b, 0) / deliveredDurations.length)
        : 32;

    const riderEfficiency = partners
      .map((p) => {
        const completed = Number(p.completed_deliveries || 0);
        const declined = Number(p.declined_offers || 0);
        const total = completed + declined;
        return {
          id: p.id,
          name: p.full_name,
          phone: p.phone,
          completed,
          declined,
          acceptancePct: total > 0 ? Math.round((completed / total) * 100) : 100,
          rating: Number(p.rating_score || 5),
        };
      })
      .sort((a, b) => b.completed - a.completed)
      .slice(0, 15);

    return NextResponse.json({
      summary: {
        totalOrders: orders.length,
        validOrders: validOrders.length,
        totalSales,
        totalCommission,
        totalPlatformFees,
        estimatedGst,
        gstPct,
        avgDeliveryMinutes,
      },
      cohorts: {
        totalUniqueBuyers,
        oneTimeBuyers,
        repeatBuyers,
        loyalBuyers,
        retentionPct,
      },
      topVendors,
      topItems,
      riderEfficiency,
      exportOrders: orders.slice(0, 500),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to compute analytics" },
      { status: 500 }
    );
  }
}
