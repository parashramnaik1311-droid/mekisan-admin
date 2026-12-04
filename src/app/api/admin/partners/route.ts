import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [partnersRes, penaltiesRes] = await Promise.all([
      sb
        .from("delivery_partners")
        .select("*")
        .order("created_at", { ascending: false }),
      sb
        .from("partner_penalties")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
    ]);
    if (partnersRes.error) throw partnersRes.error;
    return NextResponse.json({
      partners: partnersRes.data ?? [],
      penalties: penaltiesRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load delivery partners" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      partnerId: string;
      action: "approve_kyc" | "reject_kyc" | "update_cod_limit" | "reset_device" | "issue_penalty";
      codCashLimit?: number;
      penaltyAmount?: number;
      penaltyReason?: string;
    };

    if (!body.partnerId || !body.action) {
      return NextResponse.json({ error: "partnerId and action are required." }, { status: 400 });
    }

    const sb = getSupabaseAdmin();

    if (body.action === "approve_kyc") {
      const { data, error } = await sb
        .from("delivery_partners")
        .update({ kyc_status: "verified", verified: true })
        .eq("id", body.partnerId)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ partner: data });
    }

    if (body.action === "reject_kyc") {
      const { data, error } = await sb
        .from("delivery_partners")
        .update({ kyc_status: "rejected", verified: false, is_online: false })
        .eq("id", body.partnerId)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ partner: data });
    }

    if (body.action === "update_cod_limit") {
      const limit = Number(body.codCashLimit);
      if (!Number.isFinite(limit) || limit < 500 || limit > 50000) {
        return NextResponse.json(
          { error: "COD cash limit must be between ₹500 and ₹50,000." },
          { status: 400 }
        );
      }
      const { data, error } = await sb
        .from("delivery_partners")
        .update({ cod_cash_limit: limit })
        .eq("id", body.partnerId)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ partner: data });
    }

    if (body.action === "reset_device") {
      const { data, error } = await sb
        .from("delivery_partners")
        .update({ primary_device_id: null, device_fingerprint_id: null })
        .eq("id", body.partnerId)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ partner: data });
    }

    if (body.action === "issue_penalty") {
      const amount = Math.max(0, Number(body.penaltyAmount || 0));
      const reason = (body.penaltyReason || "").trim();
      if (!reason) {
        return NextResponse.json({ error: "Penalty reason is required." }, { status: 400 });
      }
      const { data: current } = await sb
        .from("delivery_partners")
        .select("penalty_warnings")
        .eq("id", body.partnerId)
        .single();

      const nextWarnings = Number(current?.penalty_warnings || 0) + 1;

      const { error: penErr } = await sb.from("partner_penalties").insert({
        partner_id: body.partnerId,
        penalty_type: "admin_policy_warning",
        warning_level: nextWarnings,
        amount,
        reason,
      });
      if (penErr) throw penErr;

      const { data, error } = await sb
        .from("delivery_partners")
        .update({ penalty_warnings: nextWarnings })
        .eq("id", body.partnerId)
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ partner: data });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Partner update failed" },
      { status: 500 }
    );
  }
}
