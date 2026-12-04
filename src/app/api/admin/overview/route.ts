import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "dashboard");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [
      ordersRes,
      bookingsRes,
      shopsRes,
      providersRes,
      partnersRes,
      refundsRes,
      alertsRes,
      sellerWdRes,
      partnerWdRes,
      rzpRes,
      configRes,
      profilesRes,
    ] = await Promise.all([
      sb
        .from("orders")
        .select(
          "id, order_code, farmer_name, farmer_user_id, total_amount, payment_collected, status, order_status, fraud_flagged, payout_hold, buyer_lat, buyer_lng, created_at, agro_shops(shop_name)"
        )
        .order("created_at", { ascending: false })
        .limit(500),
      sb
        .from("bookings")
        .select("id, estimated_amount, status, created_at")
        .order("created_at", { ascending: false })
        .limit(300),
      sb.from("agro_shops").select("id, shop_name, lat, lng, verified"),
      sb.from("providers").select("id, verified, available"),
      sb
        .from("delivery_partners")
        .select("id, full_name, lat, lng, kyc_status, is_online, pending_cod_cash"),
      sb.from("order_refund_requests").select("id, status, refund_amount"),
      sb.from("admin_fraud_alerts").select("id, status, severity"),
      sb.from("seller_withdrawals").select("id, amount, status"),
      sb.from("partner_withdrawals").select("id, amount, status"),
      sb
        .from("razorpay_transactions")
        .select("id, amount, status, app_source")
        .order("created_at", { ascending: false })
        .limit(300),
      sb.from("platform_config").select("*").eq("config_key", "default").maybeSingle(),
      sb.from("user_security_profiles").select("user_id"),
    ]);

    const orders = ordersRes.data ?? [];
    const bookings = bookingsRes.data ?? [];
    const shops = shopsRes.data ?? [];
    const providers = providersRes.data ?? [];
    const partners = partnersRes.data ?? [];
    const refunds = refundsRes.data ?? [];
    const alerts = alertsRes.data ?? [];
    const sellerWd = sellerWdRes.data ?? [];
    const partnerWd = partnerWdRes.data ?? [];
    const rzpTx = rzpRes.data ?? [];
    const profiles = profilesRes.data ?? [];

    const todayStr = new Date().toISOString().slice(0, 10);
    const todayOrders = orders.filter((o) => (o.created_at || "").slice(0, 10) === todayStr);
    const todayRevenue = todayOrders
      .filter((o) => o.status !== "cancelled" && o.status !== "rejected")
      .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

    const totalGmv = orders
      .filter((o) => o.status !== "cancelled" && o.status !== "rejected")
      .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

    const paidOnlineGmv = orders
      .filter((o) => o.payment_collected)
      .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

    const pendingCodTotal = partners.reduce(
      (sum, p) => sum + Number(p.pending_cod_cash || 0),
      0
    );

    const uniqueBuyerSet = new Set<string>();
    for (const p of profiles) {
      if (p.user_id) uniqueBuyerSet.add(p.user_id);
    }
    for (const o of orders) {
      if (o.farmer_user_id) uniqueBuyerSet.add(o.farmer_user_id);
    }

    // 24-hour peak hours distribution
    const hourBuckets = Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      label: `${String(h).padStart(2, "0")}:00`,
      orders: 0,
      revenue: 0,
    }));
    for (const o of orders) {
      if (!o.created_at) continue;
      const hr = new Date(o.created_at).getHours();
      if (hr >= 0 && hr < 24) {
        hourBuckets[hr].orders += 1;
        if (o.status !== "cancelled" && o.status !== "rejected") {
          hourBuckets[hr].revenue += Number(o.total_amount || 0);
        }
      }
    }

    const cancelledFailedOrders = orders
      .filter(
        (o) =>
          o.status === "cancelled" ||
          o.status === "rejected" ||
          Boolean(o.fraud_flagged)
      )
      .slice(0, 10);

    const liveMapPoints = [
      ...shops
        .filter((s) => typeof s.lat === "number" && typeof s.lng === "number")
        .slice(0, 30)
        .map((s) => ({
          kind: "shop" as const,
          label: s.shop_name,
          lat: s.lat as number,
          lng: s.lng as number,
          active: s.verified,
        })),
      ...partners
        .filter((p) => typeof p.lat === "number" && typeof p.lng === "number")
        .slice(0, 30)
        .map((p) => ({
          kind: "rider" as const,
          label: p.full_name,
          lat: p.lat as number,
          lng: p.lng as number,
          active: p.is_online,
        })),
      ...orders
        .filter(
          (o) =>
            !["delivered", "cancelled", "rejected"].includes(o.status) &&
            typeof o.buyer_lat === "number" &&
            typeof o.buyer_lng === "number"
        )
        .slice(0, 20)
        .map((o) => ({
          kind: "order" as const,
          label: `${o.order_code} (₹${o.total_amount})`,
          lat: o.buyer_lat as number,
          lng: o.buyer_lng as number,
          active: true,
        })),
    ];

    return NextResponse.json({
      admin: auth.session,
      kpis: {
        todayOrders: todayOrders.length,
        todayRevenue,
        activeUsers: uniqueBuyerSet.size,
        totalOrders: orders.length,
        activeOrders: orders.filter(
          (o) => !["delivered", "cancelled", "rejected"].includes(o.status)
        ).length,
        flaggedOrders: orders.filter((o) => o.fraud_flagged || o.payout_hold).length,
        totalGmv,
        paidOnlineGmv,
        totalBookings: bookings.length,
        totalShops: shops.length,
        pendingShopApprovals: shops.filter((s) => !s.verified).length,
        totalProviders: providers.length,
        pendingProviderApprovals: providers.filter((p) => !p.verified).length,
        totalPartners: partners.length,
        onlinePartners: partners.filter((p) => p.is_online).length,
        pendingKycPartners: partners.filter(
          (p) => (p.kyc_status || "").toLowerCase() !== "verified"
        ).length,
        pendingCodTotal,
        pendingRefunds: refunds.filter((r) => r.status === "pending").length,
        openFraudAlerts: alerts.filter((a) => a.status === "open").length,
        pendingSellerPayouts: sellerWd.filter(
          (w) => w.status === "pending" || w.status === "processing"
        ).length,
        pendingPartnerPayouts: partnerWd.filter(
          (w) => w.status === "pending" || w.status === "processing"
        ).length,
        razorpayCapturedCount: rzpTx.filter(
          (r) => r.status === "paid" || r.status === "verified"
        ).length,
      },
      peakHours: hourBuckets,
      liveMapPoints,
      cancelledFailedOrders,
      platformConfig: configRes.data ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load overview" },
      { status: 500 }
    );
  }
}
