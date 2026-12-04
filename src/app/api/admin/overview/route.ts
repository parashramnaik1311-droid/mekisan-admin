import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET() {
  const auth = await authorizeAdminApi();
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
    ] = await Promise.all([
      sb
        .from("orders")
        .select("id, total_amount, payment_collected, status, order_status, fraud_flagged, payout_hold, created_at")
        .order("created_at", { ascending: false })
        .limit(500),
      sb
        .from("bookings")
        .select("id, estimated_amount, status, created_at")
        .order("created_at", { ascending: false })
        .limit(300),
      sb.from("agro_shops").select("id, verified"),
      sb.from("providers").select("id, verified, available"),
      sb
        .from("delivery_partners")
        .select("id, kyc_status, is_online, pending_cod_cash"),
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

    return NextResponse.json({
      admin: auth.session,
      kpis: {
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
        pendingSellerPayouts: sellerWd.filter((w) => w.status === "pending" || w.status === "processing").length,
        pendingPartnerPayouts: partnerWd.filter((w) => w.status === "pending" || w.status === "processing").length,
        razorpayCapturedCount: rzpTx.filter(
          (r) => r.status === "paid" || r.status === "verified"
        ).length,
      },
      platformConfig: configRes.data ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load overview" },
      { status: 500 }
    );
  }
}
