import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "support");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [refundsRes, walletTxRes] = await Promise.all([
      sb
        .from("order_refund_requests")
        .select("*, orders(order_code, total_amount, farmer_name, mobile), agro_shops(shop_name)")
        .order("created_at", { ascending: false })
        .limit(150),
      sb
        .from("buyer_wallet_transactions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

    if (refundsRes.error) throw refundsRes.error;
    return NextResponse.json({
      refunds: refundsRes.data ?? [],
      walletTransactions: walletTxRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load refunds" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req, "support");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      refundId: string;
      action: "approve_and_credit" | "reject";
      refundAmount?: number;
    };

    if (!body.refundId || (body.action !== "approve_and_credit" && body.action !== "reject")) {
      return NextResponse.json({ error: "Invalid refundId or action." }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    const { data: refundRow, error: fetchErr } = await sb
      .from("order_refund_requests")
      .select("*, orders(order_code, total_amount)")
      .eq("id", body.refundId)
      .single();

    if (fetchErr || !refundRow) {
      return NextResponse.json({ error: "Refund request not found." }, { status: 404 });
    }

    if (refundRow.status !== "pending") {
      return NextResponse.json(
        { error: `Refund already resolved as '${refundRow.status}'.` },
        { status: 409 }
      );
    }

    if (body.action === "reject") {
      const { data, error } = await sb
        .from("order_refund_requests")
        .update({
          status: "rejected",
          resolved_at: new Date().toISOString(),
        })
        .eq("id", body.refundId)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ refund: data });
    }

    const maxAllowed = Number(refundRow.orders?.total_amount || refundRow.refund_amount || 0);
    const creditAmount = Number(
      body.refundAmount !== undefined ? body.refundAmount : refundRow.refund_amount || maxAllowed
    );

    if (!Number.isFinite(creditAmount) || creditAmount <= 0 || (maxAllowed > 0 && creditAmount > maxAllowed)) {
      return NextResponse.json(
        { error: `Refund amount must be between ₹1 and ₹${maxAllowed || "order total"}.` },
        { status: 400 }
      );
    }

    // Credit non-withdrawable Buyer Wallet idempotently (unique index on order_id + tx_type)
    const { error: txErr } = await sb.from("buyer_wallet_transactions").insert({
      user_id: refundRow.buyer_user_id,
      order_id: refundRow.order_id,
      tx_type: "refund_credit",
      amount: creditAmount,
      note: `Admin approved 7-day refund (${refundRow.orders?.order_code || refundRow.order_id}) by ${auth.session.email}`,
    });
    if (txErr && txErr.code !== "23505") {
      throw txErr;
    }

    const { data, error } = await sb
      .from("order_refund_requests")
      .update({
        refund_amount: creditAmount,
        status: "credited",
        resolved_at: new Date().toISOString(),
      })
      .eq("id", body.refundId)
      .select("*")
      .single();
    if (error) throw error;

    return NextResponse.json({ refund: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Refund action failed" },
      { status: 500 }
    );
  }
}
