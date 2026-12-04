import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "finance");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [sellerWdRes, partnerWdRes, codSettleRes, rzpTxRes] = await Promise.all([
      sb
        .from("seller_withdrawals")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(120),
      sb
        .from("partner_withdrawals")
        .select("*, delivery_partners(full_name, phone)")
        .order("created_at", { ascending: false })
        .limit(120),
      sb
        .from("partner_cod_settlements")
        .select("*, delivery_partners(full_name, phone)")
        .order("created_at", { ascending: false })
        .limit(120),
      sb
        .from("razorpay_transactions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(150),
    ]);

    return NextResponse.json({
      sellerWithdrawals: sellerWdRes.data ?? [],
      partnerWithdrawals: partnerWdRes.data ?? [],
      codSettlements: codSettleRes.data ?? [],
      razorpayTransactions: rzpTxRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load financial ledger" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req, "finance");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      ledger: "seller_withdrawal" | "partner_withdrawal" | "cod_settlement";
      id: string;
      status: string;
    };

    if (!body.id || !body.status) {
      return NextResponse.json({ error: "id and status are required." }, { status: 400 });
    }

    const sb = getSupabaseAdmin();

    if (body.ledger === "seller_withdrawal") {
      if (!["pending", "processing", "completed", "failed"].includes(body.status)) {
        return NextResponse.json({ error: "Invalid seller withdrawal status." }, { status: 400 });
      }
      const { data, error } = await sb
        .from("seller_withdrawals")
        .update({
          status: body.status,
          ...(body.status === "completed" ? { transferred_at: new Date().toISOString() } : {}),
        })
        .eq("id", body.id)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ record: data });
    }

    if (body.ledger === "partner_withdrawal") {
      if (!["pending", "processing", "transferred", "failed"].includes(body.status)) {
        return NextResponse.json({ error: "Invalid partner withdrawal status." }, { status: 400 });
      }
      const { data, error } = await sb
        .from("partner_withdrawals")
        .update({
          status: body.status,
          ...(body.status === "transferred" ? { transferred_at: new Date().toISOString() } : {}),
        })
        .eq("id", body.id)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ record: data });
    }

    if (body.ledger === "cod_settlement") {
      if (!["pending", "settled", "failed"].includes(body.status)) {
        return NextResponse.json({ error: "Invalid COD settlement status." }, { status: 400 });
      }
      const { data, error } = await sb
        .from("partner_cod_settlements")
        .update({
          status: body.status,
          ...(body.status === "settled" ? { settled_at: new Date().toISOString() } : {}),
        })
        .eq("id", body.id)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ record: data });
    }

    return NextResponse.json({ error: "Unsupported ledger type." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Ledger update failed" },
      { status: 500 }
    );
  }
}
