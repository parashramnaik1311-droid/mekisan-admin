import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { formatErrorMessage, isMissingTableOrColumnError, logAdminAudit } from "@/lib/auditLog";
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
  fraud_flagged?: boolean;
  created_at: string;
}

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "customers");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [profilesRes, ordersRes, walletRes, shopsRes, partnersRes, authUsersRes] =
      await Promise.all([
        sb
          .from("user_security_profiles")
          .select("*")
          .order("updated_at", { ascending: false })
          .then((r) => (r.error ? { data: [] } : r)),
        sb
          .from("orders")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(500)
          .then((r) => (r.error ? { data: [] } : r)),
        sb
          .from("buyer_wallet_transactions")
          .select("id, user_id, tx_type, amount, note, created_at")
          .order("created_at", { ascending: false })
          .limit(500)
          .then((r) => (r.error ? { data: [] } : r)),
        sb
          .from("agro_shops")
          .select("id, owner_user_id, shop_name, owner_name, phone, village, district, seller_rejection_count")
          .then((r) => (r.error ? { data: [] } : r)),
        sb
          .from("delivery_partners")
          .select("id, user_id, full_name, phone, village, district, verified")
          .then((r) => (r.error ? { data: [] } : r)),
        sb.auth.admin
          .listUsers({ page: 1, perPage: 300 })
          .catch(() => ({ data: { users: [] } })),
      ]);

    const profiles = (profilesRes.data ?? []) as Array<Record<string, unknown>>;
    const orders = (ordersRes.data ?? []) as CustomerOrderSummary[];
    const walletTxs = (walletRes.data ?? []) as Array<Record<string, unknown>>;
    const shops = (shopsRes.data ?? []) as Array<Record<string, unknown>>;
    const partners = (partnersRes.data ?? []) as Array<Record<string, unknown>>;
    const authUsers = authUsersRes.data?.users ?? [];

    const sellerByUserId = new Map<string, string>();
    for (const s of shops) {
      if (s.owner_user_id) sellerByUserId.set(String(s.owner_user_id), String(s.shop_name || "Shop"));
    }

    const partnerByUserId = new Map<string, string>();
    for (const p of partners) {
      if (p.user_id) partnerByUserId.set(String(p.user_id), String(p.full_name || "Partner"));
    }

    const customerMap = new Map<
      string,
      {
        userId: string;
        targetType: "buyer" | "seller" | "partner";
        targetId: string;
        roles: Array<"buyer" | "seller" | "partner">;
        name: string;
        email: string;
        phone: string;
        village: string;
        shopName?: string;
        orderCount: number;
        cancelledCount: number;
        totalSpent: number;
        walletBalance: number;
        isBlocked: boolean;
        blockedReason: string;
        fraudStrikeCount: number;
        blockedUntil: string | null;
        isPermanentlyBlocked: boolean;
        strikePaused: boolean;
        strikePausedUntil: string | null;
        strikePauseReason: string | null;
        ruleViolationNote: string | null;
        lastOrderAt: string | null;
        recentOrders: CustomerOrderSummary[];
      }
    >();

    for (const u of authUsers) {
      const meta = (u.user_metadata || {}) as Record<string, unknown>;
      const strikes = Number(meta.fraud_strike_count || 0);
      const blockedUntil = (meta.blocked_until as string | null) || null;
      const perm = Boolean(meta.is_permanently_blocked);
      const roles: Array<"buyer" | "seller" | "partner"> = [];
      if (sellerByUserId.has(u.id)) roles.push("seller");
      if (partnerByUserId.has(u.id)) roles.push("partner");
      if (roles.length === 0) roles.push("buyer");

      const primaryType: "buyer" | "seller" | "partner" = partnerByUserId.has(u.id)
        ? "partner"
        : sellerByUserId.has(u.id)
        ? "seller"
        : "buyer";

      customerMap.set(u.id, {
        userId: u.id,
        targetType: primaryType,
        targetId: u.id,
        roles,
        name:
          (meta.full_name as string) ||
          partnerByUserId.get(u.id) ||
          sellerByUserId.get(u.id) ||
          u.email?.split("@")[0] ||
          "User",
        email: u.email || "",
        phone: u.phone || "",
        village: "",
        shopName: sellerByUserId.get(u.id),
        orderCount: 0,
        cancelledCount: 0,
        totalSpent: 0,
        walletBalance: 0,
        isBlocked: perm || Boolean(blockedUntil && new Date(blockedUntil).getTime() > Date.now()),
        blockedReason: (meta.suspension_reason as string) || "",
        fraudStrikeCount: strikes,
        blockedUntil,
        isPermanentlyBlocked: perm,
        strikePaused: Boolean(meta.strike_paused),
        strikePausedUntil: (meta.strike_paused_until as string | null) || null,
        strikePauseReason: (meta.strike_pause_reason as string | null) || null,
        ruleViolationNote: null,
        lastOrderAt: null,
        recentOrders: [],
      });
    }

    for (const p of profiles) {
      const uid = String(p.user_id || "");
      if (!uid) continue;
      const existing = customerMap.get(uid) || {
        userId: uid,
        targetType: "buyer" as const,
        targetId: uid,
        roles: ["buyer"] as Array<"buyer" | "seller" | "partner">,
        name: (p.full_name as string) || (p.email as string) || (p.phone_number as string) || "User",
        email: (p.email as string) || "",
        phone: (p.phone_number as string) || "",
        village: (p.village as string) || "",
        orderCount: 0,
        cancelledCount: 0,
        totalSpent: 0,
        walletBalance: 0,
        isBlocked: false,
        blockedReason: "",
        fraudStrikeCount: 0,
        blockedUntil: null,
        isPermanentlyBlocked: false,
        strikePaused: false,
        strikePausedUntil: null,
        strikePauseReason: null,
        ruleViolationNote: null,
        lastOrderAt: null,
        recentOrders: [],
      };
      existing.phone = existing.phone || String(p.phone_number || "");
      existing.email = existing.email || String(p.email || "");
      existing.village = existing.village || String(p.village || "");
      existing.isBlocked = existing.isBlocked || Boolean(p.is_blocked);
      existing.blockedReason =
        existing.blockedReason || String(p.suspension_reason || p.blocked_reason || "");
      existing.fraudStrikeCount = Math.max(
        existing.fraudStrikeCount,
        Number(p.fraud_strike_count || 0)
      );
      if (p.strike_paused) existing.strikePaused = true;
      if (!existing.strikePausedUntil && p.strike_paused_until) {
        existing.strikePausedUntil = String(p.strike_paused_until);
      }
      if (!existing.strikePauseReason && p.strike_pause_reason) {
        existing.strikePauseReason = String(p.strike_pause_reason);
      }
      customerMap.set(uid, existing);
    }

    for (const o of orders) {
      if (!o.farmer_user_id) continue;
      const c = customerMap.get(o.farmer_user_id) || {
        userId: o.farmer_user_id,
        targetType: "buyer" as const,
        targetId: o.farmer_user_id,
        roles: ["buyer"] as Array<"buyer" | "seller" | "partner">,
        name: o.farmer_name || "Farmer",
        email: "",
        phone: o.mobile || "",
        village: o.village || "",
        orderCount: 0,
        cancelledCount: 0,
        totalSpent: 0,
        walletBalance: 0,
        isBlocked: false,
        blockedReason: "",
        fraudStrikeCount: 0,
        blockedUntil: null,
        isPermanentlyBlocked: false,
        strikePaused: false,
        strikePausedUntil: null,
        strikePauseReason: null,
        ruleViolationNote: null,
        lastOrderAt: null,
        recentOrders: [],
      };
      if (!c.roles.includes("buyer")) c.roles.push("buyer");
      c.name = o.farmer_name || c.name;
      c.phone = o.mobile || c.phone;
      c.village = o.village || c.village;
      c.orderCount += 1;
      if (o.status === "cancelled") c.cancelledCount += 1;
      if (o.fraud_flagged) {
        c.ruleViolationNote = "Fraud-flagged order detected (collusion/device/GPS rule).";
      }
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
      const c = customerMap.get(String(tx.user_id || ""));
      if (!c) continue;
      const amt = Number(tx.amount || 0);
      c.walletBalance += tx.tx_type === "refund_credit" ? amt : -amt;
    }

    for (const c of customerMap.values()) {
      if (c.cancelledCount >= 3 && !c.ruleViolationNote) {
        c.ruleViolationNote = `High cancellations (${c.cancelledCount} cancelled orders).`;
      }
    }

    const customers = Array.from(customerMap.values()).sort(
      (a, b) => b.orderCount - a.orderCount || b.totalSpent - a.totalSpent
    );

    return NextResponse.json({
      customers,
      counts: {
        total: customers.length,
        buyers: customers.filter((c) => c.roles.includes("buyer")).length,
        sellers: Math.max(
          customers.filter((c) => c.roles.includes("seller")).length,
          shops.length
        ),
        partners: Math.max(
          customers.filter((c) => c.roles.includes("partner")).length,
          partners.length
        ),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: formatErrorMessage(err, "Failed to load customers") },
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
      if (error && !isMissingTableOrColumnError(error)) throw new Error(error.message);
      await sb.auth.admin
        .updateUserById(body.userId, { ban_duration: body.isBlocked ? "876000h" : "none" })
        .catch(() => null);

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
      if (error) throw new Error(error.message);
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
      { error: formatErrorMessage(err, "Customer action failed") },
      { status: 500 }
    );
  }
}
