import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import {
  formatErrorMessage,
  isMissingTableOrColumnError,
  logAdminAudit,
} from "@/lib/auditLog";
import { diagnoseSupabaseError, getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { dispatchAppNotification } from "@/lib/pushNotification";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "riders");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();

    // Primary delivery_partners query with safe fallback if created_at ordering fails
    let partnersRes = await sb
      .from("delivery_partners")
      .select("*")
      .order("created_at", { ascending: false });

    if (partnersRes.error && isMissingTableOrColumnError(partnersRes.error)) {
      partnersRes = await sb.from("delivery_partners").select("*");
    }
    if (partnersRes.error) {
      throw new Error(
        diagnoseSupabaseError(
          partnersRes.error.message || "Query on delivery_partners failed"
        )
      );
    }

    const [penaltiesRes, unassignedRes, authUsersRes] = await Promise.all([
      sb
        .from("partner_penalties")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100)
        .then((r) => (r.error ? { data: [] } : r)),
      sb
        .from("orders")
        .select("id, order_code, farmer_name, village, total_amount, status, agro_shops(shop_name)")
        .eq("delivery_mode", "delivery")
        .is("delivery_partner_id", null)
        .in("status", ["pending", "accepted"])
        .order("created_at", { ascending: false })
        .limit(50)
        .then((r) => (r.error ? { data: [] } : r)),
      sb.auth.admin
        .listUsers({ page: 1, perPage: 200 })
        .catch(() => ({ data: { users: [] } })),
    ]);

    const authUserMap = new Map<string, Record<string, unknown>>();
    for (const u of authUsersRes.data?.users ?? []) {
      authUserMap.set(u.id, (u.user_metadata || {}) as Record<string, unknown>);
    }

    const partners = (partnersRes.data ?? []).map((p) => {
      const meta = p.user_id ? authUserMap.get(String(p.user_id)) : undefined;
      return {
        ...p,
        kyc_status: p.kyc_status ?? (p.verified ? "verified" : "submitted"),
        fraud_strike_count: Math.max(
          Number(p.fraud_strike_count || 0),
          Number(meta?.fraud_strike_count || 0)
        ),
        blocked_until: p.blocked_until ?? (meta?.blocked_until as string | null) ?? null,
        is_permanently_blocked: Boolean(
          p.is_permanently_blocked || meta?.is_permanently_blocked
        ),
        suspension_reason:
          p.suspension_reason ?? (meta?.suspension_reason as string | null) ?? null,
        strike_paused: Boolean(p.strike_paused || meta?.strike_paused),
        strike_paused_until:
          p.strike_paused_until ?? (meta?.strike_paused_until as string | null) ?? null,
        strike_pause_reason:
          p.strike_pause_reason ?? (meta?.strike_pause_reason as string | null) ?? null,
      };
    });

    return NextResponse.json({
      partners,
      penalties: penaltiesRes.data ?? [],
      unassignedOrders: unassignedRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: formatErrorMessage(err, "Failed to load delivery partners") },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req, "riders");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      partnerId: string;
      action:
        | "approve_kyc"
        | "reject_kyc"
        | "toggle_online"
        | "update_cod_limit"
        | "reset_device"
        | "issue_penalty"
        | "assign_order"
        | "issue_incentive";
      isOnline?: boolean;
      codCashLimit?: number;
      penaltyAmount?: number;
      penaltyReason?: string;
      orderId?: string;
      incentiveAmount?: number;
      incentiveNote?: string;
      kycRejectionReason?: string;
      kycDocErrors?: Record<string, string>;
      kycVerifiedDocs?: string[];
    };

    if (!body.partnerId || !body.action) {
      return NextResponse.json({ error: "partnerId and action are required." }, { status: 400 });
    }

    const sb = getSupabaseAdmin();

    if (body.action === "approve_kyc") {
      const approvePayload: Record<string, unknown> = {
        kyc_status: "verified",
        verified: true,
        kyc_verified_at: new Date().toISOString(),
        kyc_rejection_reason: null,
        kyc_doc_errors: {},
        ...(Array.isArray(body.kycVerifiedDocs) ? { kyc_verified_docs: body.kycVerifiedDocs } : {}),
      };
      let { data, error } = await sb
        .from("delivery_partners")
        .update(approvePayload)
        .eq("id", body.partnerId)
        .select("*")
        .single();
      if (error && isMissingTableOrColumnError(error)) {
        const retry = await sb
          .from("delivery_partners")
          .update({ kyc_status: "verified", verified: true })
          .eq("id", body.partnerId)
          .select("*")
          .single();
        if (retry.error && isMissingTableOrColumnError(retry.error)) {
          const retry2 = await sb
            .from("delivery_partners")
            .update({ verified: true })
            .eq("id", body.partnerId)
            .select("*")
            .single();
          data = retry2.data;
          error = retry2.error;
        } else {
          data = retry.data;
          error = retry.error;
        }
      }
      if (error) throw new Error(error.message);

      if (data?.user_id) {
        await dispatchAppNotification({
          targetRole: "partner",
          targetUserId: String(data.user_id),
          title: "Rider KYC Approved 🎉 Go Online Now!",
          message: `Welcome ${String(data.full_name || "Partner")}! Admin verified your KYC documents. You can now Go Online & accept deliveries.`,
          badge: "KYC_APPROVED",
          actionRoute: "/",
          ctaLabel: "Go Online",
          createdBy: auth.session.email,
        });
      }

      await logAdminAudit({
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "RIDER_KYC_APPROVED",
        entityType: "delivery_partners",
        entityId: body.partnerId,
        details: { verifiedDocs: body.kycVerifiedDocs || [] },
        req,
      });
      return NextResponse.json({ partner: data });
    }

    if (body.action === "reject_kyc") {
      const reasonText =
        body.kycRejectionReason || "Uploaded KYC documents failed verification. Check highlighted slots.";
      const docErrObj =
        body.kycDocErrors && typeof body.kycDocErrors === "object" ? body.kycDocErrors : {};
      const rejectPayload: Record<string, unknown> = {
        kyc_status: "rejected",
        verified: false,
        is_online: false,
        kyc_rejection_reason: reasonText,
        kyc_doc_errors: docErrObj,
        kyc_verified_docs: [],
      };
      let { data, error } = await sb
        .from("delivery_partners")
        .update(rejectPayload)
        .eq("id", body.partnerId)
        .select("*")
        .single();
      if (error && isMissingTableOrColumnError(error)) {
        const retry = await sb
          .from("delivery_partners")
          .update({ kyc_status: "rejected", verified: false, is_online: false })
          .eq("id", body.partnerId)
          .select("*")
          .single();
        if (retry.error && isMissingTableOrColumnError(retry.error)) {
          const retry2 = await sb
            .from("delivery_partners")
            .update({ verified: false, is_online: false })
            .eq("id", body.partnerId)
            .select("*")
            .single();
          data = retry2.data;
          error = retry2.error;
        } else {
          data = retry.data;
          error = retry.error;
        }
      }
      if (error) throw new Error(error.message);

      if (data?.user_id) {
        await dispatchAppNotification({
          targetRole: "partner",
          targetUserId: String(data.user_id),
          title: "Rider KYC Rejected — Fix Documents ❌",
          message: reasonText,
          badge: "KYC_REJECTED",
          actionRoute: "/profile?panel=edit",
          ctaLabel: "Re-Upload Docs",
          metadata: { docErrors: docErrObj },
          createdBy: auth.session.email,
        });
      }

      await logAdminAudit({
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "RIDER_KYC_REJECTED",
        entityType: "delivery_partners",
        entityId: body.partnerId,
        details: { reason: reasonText, docErrors: docErrObj },
        req,
      });
      return NextResponse.json({ partner: data });
    }

    if (body.action === "toggle_online") {
      const { data, error } = await sb
        .from("delivery_partners")
        .update({ is_online: Boolean(body.isOnline) })
        .eq("id", body.partnerId)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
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
      if (error) throw new Error(error.message);
      return NextResponse.json({ partner: data });
    }

    if (body.action === "reset_device") {
      const { data, error } = await sb
        .from("delivery_partners")
        .update({ primary_device_id: null, device_fingerprint_id: null })
        .eq("id", body.partnerId)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return NextResponse.json({ partner: data });
    }

    if (body.action === "assign_order") {
      if (!body.orderId) {
        return NextResponse.json({ error: "orderId is required." }, { status: 400 });
      }
      const { error: ordErr } = await sb
        .from("orders")
        .update({
          delivery_partner_id: body.partnerId,
          order_status: "accepted",
          status: "accepted",
          updated_at: new Date().toISOString(),
        })
        .eq("id", body.orderId);
      if (ordErr) throw new Error(ordErr.message);
      await logAdminAudit({
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "RIDER_ASSIGNED_TO_ORDER",
        entityType: "orders",
        entityId: body.orderId,
        details: { partnerId: body.partnerId },
        req,
      });
      return NextResponse.json({ assignedOrderId: body.orderId });
    }

    if (body.action === "issue_incentive") {
      const amount = Math.max(10, Number(body.incentiveAmount || 0));
      const { data: partner } = await sb
        .from("delivery_partners")
        .select("*")
        .eq("id", body.partnerId)
        .single();
      if (!partner) {
        return NextResponse.json({ error: "Partner not found." }, { status: 404 });
      }
      const { error: wdErr } = await sb.from("partner_withdrawals").insert({
        partner_id: body.partnerId,
        amount,
        bank_account_holder: partner.bank_account_holder || partner.full_name,
        bank_account_number: partner.bank_account_number || "INCENTIVE-WALLET",
        bank_ifsc: partner.bank_ifsc || "ADMINBONUS",
        bank_name: partner.bank_name || "Me-Kisan OS Incentive",
        upi_id: partner.upi_id || null,
        status: "transferred",
        reference_id: `INC-${Date.now().toString().slice(-8)}`,
        payout_mode: body.incentiveNote || "Admin Incentive Bonus",
      });
      if (wdErr) throw new Error(wdErr.message);
      await logAdminAudit({
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "RIDER_INCENTIVE_ISSUED",
        entityType: "delivery_partners",
        entityId: body.partnerId,
        details: { amount, note: body.incentiveNote },
        req,
      });
      return NextResponse.json({ incentiveIssued: amount });
    }

    if (body.action === "issue_penalty") {
      const amount = Math.max(0, Number(body.penaltyAmount || 0));
      const reason = (body.penaltyReason || "").trim();
      if (!reason) {
        return NextResponse.json({ error: "Penalty reason is required." }, { status: 400 });
      }
      const { data: current } = await sb
        .from("delivery_partners")
        .select("*")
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
      if (penErr) throw new Error(penErr.message);

      const { data, error } = await sb
        .from("delivery_partners")
        .update({ penalty_warnings: nextWarnings })
        .eq("id", body.partnerId)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return NextResponse.json({ partner: data });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: formatErrorMessage(err, "Partner update failed") },
      { status: 500 }
    );
  }
}
