import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { isMissingTableOrColumnError, logAdminAudit } from "@/lib/auditLog";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

interface CustomerOrderSummary {
  id: string;
  order_code: string;
  farmer_user_id: string | null;
  farmer_name: string;
  mobile: string;
  village: string;
  total_amount: number;
  status: string;
  created_at: string;
}

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "customers");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [profilesRes, ordersRes, walletRes, authUsersRes] = await Promise.all([
      sb.from("user_security_profiles").select("*").order("updated_at", { ascending: false }),
      sb
        .from("orders")
        .select("id, order_code, farmer_user_id, farmer_name, mobile, village, total_amount, status, created_at")
        .order("created_at", { ascending: false })
        .limit(500),
      sb
        .from("buyer_wallet_transactions")
        .select("id, user_id, tx_type, amount, note, created_at")
        .order("created_at", { ascending: false })
        .limit(500),
      sb.auth.admin.listUsers({ page: 1, perPage: 200 }),
    ]);

    const profiles = profilesRes.data ?? [];
    const orders = (ordersRes.data ?? []) as CustomerOrderSummary[];
    const walletTxs = walletRes.data ?? [];
    const authUsers = authUsersRes.data?.users ?? [];

    const customerMap = new Map<
      string,
      {
        userId: string;
        name: string;
        email: string;
        phone: string;
        village: string;
        orderCount: number;
        totalSpent: number;
        walletBalance: number;
        isBlocked: boolean;
        blockedReason: string;
        fraudStrikeCount: number;
        blockedUntil: string | null;
        isPermanentlyBlocked: boolean;
        lastOrderAt: string | null;
        recentOrders: CustomerOrderSummary[];
      }
    >();

    for (const u of authUsers) {
      const meta = (u.user_metadata || {}) as Record<string, unknown>;
      const strikes = Number(meta.fraud_strike_count || 0);
      const blockedUntil = (meta.blocked_until as string | null) || null;
      const perm = Boolean(meta.is_permanently_blocked);
      customerMap.set(u.id, {
        userId: u.id,
        name: (meta.full_name as string) || u.email?.split("@")[0] || "Farmer",
        email: u.email || "",
        phone: u.phone || "",
        village: "",
        orderCount: 0,
        totalSpent: 0,
        walletBalance: 0,
        isBlocked: perm || Boolean(blockedUntil && new Date(blockedUntil).getTime() > Date.now()),
        blockedReason: (meta.suspension_reason as string) || "",
        fraudStrikeCount: strikes,
        blockedUntil,
        isPermanentlyBlocked: perm,
        lastOrderAt: null,
        recentOrders: [],
      });
    }

    for (const p of profiles) {
      const existing = customerMap.get(p.user_id) || {
        userId: p.user_id,
        name: (p.full_name as string) || p.email || p.phone_number || "User",
        email: p.email || "",
        phone: p.phone_number || "",
        village: (p.village as string) || "",
        orderCount: 0,
        totalSpent: 0,
        walletBalance: 0,
        isBlocked: false,
        blockedReason: "",
        fraudStrikeCount: 0,
        blockedUntil: null,
        isPermanentlyBlocked: false,
        lastOrderAt: null,
        recentOrders: [],
      };
      existing.phone = existing.phone || p.phone_number || "";
      existing.email = existing.email || p.email || "";
      existing.village = existing.village || (p.village as string) || "";
      existing.isBlocked = existing.isBlocked || Boolean((p as { is_blocked?: boolean }).is_blocked);
      existing.blockedReason =
        existing.blockedReason ||
        (p as { suspension_reason?: string; blocked_reason?: string }).suspension_reason ||
        (p as { blocked_reason?: string }).blocked_reason ||
        "";
      existing.fraudStrikeCount = Math.max(
        existing.fraudStrikeCount,
        Number((p as { fraud_strike_count?: number }).fraud_strike_count || 0)
      );
      existing.blockedUntil =
        existing.blockedUntil ??
        ((p as { blocked_until?: string | null }).blocked_until || null);
      existing.isPermanentlyBlocked =
        existing.isPermanentlyBlocked ||
        Boolean((p as { is_permanently_blocked?: boolean }).is_permanently_blocked);
      customerMap.set(p.user_id, existing);
    }

    for (const o of orders) {
      if (!o.farmer_user_id) continue;
      const c = customerMap.get(o.farmer_user_id) || {
        userId: o.farmer_user_id,
        name: o.farmer_name || "Farmer",
        email: "",
        phone: o.mobile || "",
        village: o.village || "",
        orderCount: 0,
        totalSpent: 0,
        walletBalance: 0,
        isBlocked: false,
        blockedReason: "",
        fraudStrikeCount: 0,
        blockedUntil: null,
        isPermanentlyBlocked: false,
        lastOrderAt: null,
        recentOrders: [],
      };
      c.name = o.farmer_name || c.name;
      c.phone = o.mobile || c.phone;
      c.village = o.village || c.village;
      c.orderCount += 1;
      if (o.status !== "cancelled" && o.status !== "rejected") {
        c.totalSpent += Number(o.total_amount || 0);
      }
      if (!c.lastOrderAt || o.created_at > c.lastOrderAt) {
        c.lastOrderAt = o.created_at;
      }
      if (c.recentOrders.length < 5) {
        c.recentOrders.push(o);
      }
      customerMap.set(o.farmer_user_id, c);
    }

    for (const tx of walletTxs) {
      const c = customerMap.get(tx.user_id);
      if (!c) continue;
      const amt = Number(tx.amount || 0);
      c.walletBalance += tx.tx_type === "refund_credit" ? amt : -amt;
    }

    const customers = Array.from(customerMap.values()).sort(
      (a, b) => b.orderCount - a.orderCount || b.totalSpent - a.totalSpent
    );

    return NextResponse.json({ customers });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load customers" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req, "customers");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as
      | {
          action: "toggle_block";
          userId: string;
          isBlocked: boolean;
          reason?: string;
        }
      | {
          action: "wallet_credit";
          userId: string;
          amount: number;
          note: string;
        };

    const sb = getSupabaseAdmin();

    if (body.action === "toggle_block") {
      const { error } = await sb.from("user_security_profiles").upsert(
        {
          user_id: body.userId,
          is_blocked: body.isBlocked,
          blocked_reason: body.isBlocked ? body.reason || "Blocked by Admin" : null,
          blocked_at: body.isBlocked ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );
      if (error && !isMissingTableOrColumnError(error)) throw error;
      if (error && isMissingTableOrColumnError(error)) {
        return NextResponse.json(
          {
            error:
              "Run migration 018_admin_control_center.sql in Supabase SQL Editor to persist customer block status.",
          },
          { status: 409 }
        );
      }
      await logAdminAudit({
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: body.isBlocked ? "CUSTOMER_BLOCKED" : "CUSTOMER_UNBLOCKED",
        entityType: "customers",
        entityId: body.userId,
        details: { reason: body.reason },
        req,
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "wallet_credit") {
      const amt = Math.max(1, Number(body.amount || 0));
      const { error } = await sb.from("buyer_wallet_transactions").insert({
        user_id: body.userId,
        tx_type: "refund_credit",
        amount: amt,
        note: `Admin Wallet Credit: ${body.note || "Goodwill credit"} (${auth.session.email})`,
      });
      if (error) throw error;
      await logAdminAudit({
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "CUSTOMER_WALLET_CREDITED",
        entityType: "buyer_wallet_transactions",
        entityId: body.userId,
        details: { amount: amt, note: body.note },
        req,
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Customer action failed" },
      { status: 500 }
    );
  }
}
