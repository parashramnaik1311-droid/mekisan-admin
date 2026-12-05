import { NextResponse } from "next/server";
import { normalizeUiThemeConfig } from "@/lib/appConfig";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { formatErrorMessage } from "@/lib/auditLog";
import { detectRuleViolations } from "@/lib/ruleViolations";
import { diagnoseSupabaseError, getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "dashboard");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();

    // Core base tables (001-009)
    const [ordersRes, bookingsRes, shopsRes, providersRes, partnersRes, configRes] =
      await Promise.all([
        sb
          .from("orders")
          .select("*, agro_shops(shop_name)")
          .order("created_at", { ascending: false })
          .limit(500),
        sb
          .from("bookings")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(300),
        sb.from("agro_shops").select("*"),
        sb.from("providers").select("*"),
        sb.from("delivery_partners").select("*"),
        sb.from("platform_config").select("*").eq("config_key", "default").maybeSingle(),
      ]);

    if (partnersRes.error) {
      return NextResponse.json(
        {
          error: diagnoseSupabaseError(
            `Delivery partners query failed: ${partnersRes.error.message}`
          ),
        },
        { status: 500 }
      );
    }

    // Optional / migration 013-019 tables (graceful fallback if not yet created in SQL Editor)
    const [refundsRes, alertsRes, sellerWdRes, partnerWdRes, rzpRes, profilesRes, authUsersRes, sysSettingsRes] =
      await Promise.all([
        sb
          .from("order_refund_requests")
          .select("id, status, refund_amount")
          .then((r) => (r.error ? { data: [] } : r)),
        sb
          .from("admin_fraud_alerts")
          .select("*")
          .then((r) => (r.error ? { data: [] } : r)),
        sb
          .from("seller_withdrawals")
          .select("id, amount, status")
          .then((r) => (r.error ? { data: [] } : r)),
        sb
          .from("partner_withdrawals")
          .select("id, amount, status")
          .then((r) => (r.error ? { data: [] } : r)),
        sb
          .from("razorpay_transactions")
          .select("id, amount, status, app_source")
          .order("created_at", { ascending: false })
          .limit(300)
          .then((r) => (r.error ? { data: [] } : r)),
        sb
          .from("user_security_profiles")
          .select("user_id")
          .then((r) => (r.error ? { data: [] } : r)),
        sb.auth.admin
          .listUsers({ page: 1, perPage: 300 })
          .catch(() => ({ data: { users: [] } })),
        sb
          .from("app_system_settings")
          .select("ui_theme_config")
          .eq("setting_key", "default")
          .maybeSingle()
          .then((r) => (r.error ? { data: null } : r)),
      ]);

    const orders = (ordersRes.data ?? []) as Array<Record<string, unknown>>;
    const bookings = (bookingsRes.data ?? []) as Array<Record<string, unknown>>;
    const shops = (shopsRes.data ?? []) as Array<Record<string, unknown>>;
    const providers = (providersRes.data ?? []) as Array<Record<string, unknown>>;
    const partners = (partnersRes.data ?? []) as Array<Record<string, unknown>>;
    const refunds = (refundsRes.data ?? []) as Array<Record<string, unknown>>;
    const alerts = (alertsRes.data ?? []) as Array<Record<string, unknown>>;
    const sellerWd = (sellerWdRes.data ?? []) as Array<Record<string, unknown>>;
    const partnerWd = (partnerWdRes.data ?? []) as Array<Record<string, unknown>>;
    const rzpTx = (rzpRes.data ?? []) as Array<Record<string, unknown>>;
    const profiles = (profilesRes.data ?? []) as Array<Record<string, unknown>>;
    const authUsers = authUsersRes.data?.users ?? [];

    const authUserMap = new Map<string, Record<string, unknown>>();
    for (const u of authUsers) {
      authUserMap.set(u.id, (u.user_metadata || {}) as Record<string, unknown>);
    }

    // Separate User Segmentation: Buyers vs Sellers vs Delivery Partners
    const sellerUserIds = new Set<string>();
    for (const s of shops) {
      if (s.owner_user_id) sellerUserIds.add(String(s.owner_user_id));
    }
    for (const pr of providers) {
      if (pr.user_id) sellerUserIds.add(String(pr.user_id));
    }

    const partnerUserIds = new Set<string>();
    for (const p of partners) {
      partnerUserIds.add(String(p.user_id || p.id));
    }

    const buyerUserIds = new Set<string>();
    for (const o of orders) {
      if (o.farmer_user_id) buyerUserIds.add(String(o.farmer_user_id));
      else if (o.mobile) buyerUserIds.add(`phone:${String(o.mobile)}`);
    }
    for (const p of profiles) {
      if (p.user_id) buyerUserIds.add(String(p.user_id));
    }
    for (const u of authUsers) {
      if (!sellerUserIds.has(u.id) && !partnerUserIds.has(u.id)) {
        buyerUserIds.add(u.id);
      }
    }

    const totalAppUserSet = new Set<string>([
      ...authUsers.map((u) => u.id),
      ...buyerUserIds,
      ...sellerUserIds,
      ...partnerUserIds,
    ]);

    const todayStr = new Date().toISOString().slice(0, 10);
    const todayOrders = orders.filter(
      (o) => String(o.created_at || "").slice(0, 10) === todayStr
    );
    const todayRevenue = todayOrders
      .filter((o) => o.status !== "cancelled" && o.status !== "rejected")
      .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

    const totalGmv = orders
      .filter((o) => o.status !== "cancelled" && o.status !== "rejected")
      .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

    const paidOnlineGmv = orders
      .filter((o) => Boolean(o.payment_collected))
      .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

    const pendingCodTotal = partners.reduce(
      (sum, p) => sum + Number(p.pending_cod_cash || 0),
      0
    );

    const hourBuckets = Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      label: `${String(h).padStart(2, "0")}:00`,
      orders: 0,
      revenue: 0,
    }));
    for (const o of orders) {
      if (!o.created_at) continue;
      const hr = new Date(String(o.created_at)).getHours();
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
          label: String(s.shop_name || "Shop"),
          lat: s.lat as number,
          lng: s.lng as number,
          active: Boolean(s.verified),
        })),
      ...partners
        .filter((p) => typeof p.lat === "number" && typeof p.lng === "number")
        .slice(0, 30)
        .map((p) => ({
          kind: "rider" as const,
          label: String(p.full_name || "Rider"),
          lat: p.lat as number,
          lng: p.lng as number,
          active: Boolean(p.is_online),
        })),
      ...orders
        .filter(
          (o) =>
            !["delivered", "cancelled", "rejected"].includes(String(o.status || "")) &&
            typeof o.buyer_lat === "number" &&
            typeof o.buyer_lng === "number"
        )
        .slice(0, 20)
        .map((o) => ({
          kind: "order" as const,
          label: `${String(o.order_code || "")} (₹${Number(o.total_amount || 0)})`,
          lat: o.buyer_lat as number,
          lng: o.buyer_lng as number,
          active: true,
        })),
    ];

    const ruleViolations = detectRuleViolations({
      partners,
      shops,
      orders,
      fraudAlerts: alerts,
      authUserMap,
    });

    const quickSearchIndex = [
      ...orders.slice(0, 40).map((o) => ({
        tab: "orders" as const,
        type: "Order",
        title: `${String(o.order_code || "")} • ${String(o.farmer_name || "")}`,
        sub: `₹${Number(o.total_amount || 0)} • ${String(o.status || "")}`,
        query: String(o.order_code || ""),
      })),
      ...shops.slice(0, 40).map((s) => ({
        tab: "vendors" as const,
        type: "Seller",
        title: String(s.shop_name || ""),
        sub: `${String(s.owner_name || "")} • ${String(s.village || "")}`,
        query: String(s.shop_name || ""),
      })),
      ...partners.slice(0, 40).map((p) => ({
        tab: "riders" as const,
        type: "Partner",
        title: String(p.full_name || ""),
        sub: `${String(p.phone || "")} • ${String(p.vehicle_number || "")}`,
        query: String(p.full_name || p.phone || ""),
      })),
    ];

    return NextResponse.json({
      admin: auth.session,
      kpis: {
        todayOrders: todayOrders.length,
        todayRevenue,
        activeUsers: totalAppUserSet.size,
        totalAppUsers: totalAppUserSet.size,
        buyerUsersCount: buyerUserIds.size,
        sellerUsersCount: Math.max(sellerUserIds.size, shops.length),
        partnerUsersCount: partners.length,
        totalOrders: orders.length,
        activeOrders: orders.filter(
          (o) => !["delivered", "cancelled", "rejected"].includes(String(o.status || ""))
        ).length,
        flaggedOrders: orders.filter((o) => Boolean(o.fraud_flagged || o.payout_hold)).length,
        totalGmv,
        paidOnlineGmv,
        totalBookings: bookings.length,
        totalShops: shops.length,
        pendingShopApprovals: shops.filter((s) => !s.verified).length,
        totalProviders: providers.length,
        pendingProviderApprovals: providers.filter((p) => !p.verified).length,
        totalPartners: partners.length,
        onlinePartners: partners.filter((p) => Boolean(p.is_online)).length,
        pendingKycPartners: partners.filter(
          (p) =>
            String(p.kyc_status ?? (p.verified ? "verified" : "pending")).toLowerCase() !==
            "verified"
        ).length,
        pendingCodTotal,
        pendingRefunds: refunds.filter((r) => r.status === "pending").length,
        openFraudAlerts: alerts.filter((a) => a.status === "open").length,
        ruleViolationsCount: ruleViolations.length,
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
      ruleViolations,
      quickSearchIndex,
      platformConfig: configRes.data ?? null,
      uiThemeConfig: normalizeUiThemeConfig(sysSettingsRes.data?.ui_theme_config),
    });
  } catch (err) {
    return NextResponse.json(
      { error: formatErrorMessage(err, "Failed to load overview") },
      { status: 500 }
    );
  }
}
