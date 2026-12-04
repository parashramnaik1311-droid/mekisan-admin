export interface RuleViolationItem {
  id: string;
  userType: "partner" | "seller" | "buyer";
  entityId: string;
  userId: string | null;
  name: string;
  phone: string;
  ruleCode: string;
  severity: "critical" | "high" | "warning";
  description: string;
  strikeCount: number;
  blockedUntil: string | null;
  isPermanentlyBlocked: boolean;
}

export function detectRuleViolations(params: {
  partners: Array<Record<string, unknown>>;
  shops: Array<Record<string, unknown>>;
  orders: Array<Record<string, unknown>>;
  fraudAlerts: Array<Record<string, unknown>>;
  authUserMap: Map<string, Record<string, unknown>>;
}): RuleViolationItem[] {
  const violations: RuleViolationItem[] = [];
  const seen = new Set<string>();

  const pushViolation = (item: RuleViolationItem) => {
    const key = `${item.userType}:${item.entityId}:${item.ruleCode}`;
    if (seen.has(key)) return;
    seen.add(key);
    violations.push(item);
  };

  // 1. Delivery Partner Rule Violations
  for (const p of params.partners) {
    const id = String(p.id || "");
    const userId = p.user_id ? String(p.user_id) : null;
    const meta = userId ? params.authUserMap.get(userId) : undefined;
    const strikeCount = Math.max(
      Number(p.fraud_strike_count || 0),
      Number(meta?.fraud_strike_count || 0)
    );
    const blockedUntil = (p.blocked_until as string | null) ?? (meta?.blocked_until as string | null) ?? null;
    const isPerm = Boolean(p.is_permanently_blocked || meta?.is_permanently_blocked);
    const name = String(p.full_name || "Rider");
    const phone = String(p.phone || "-");

    const cancelCount = Number(p.cancel_count || 0);
    const warnings = Number(p.penalty_warnings || 0);
    const declined = Number(p.declined_offers || 0);
    const codCash = Number(p.pending_cod_cash || 0);
    const codLimit = Number(p.cod_cash_limit || 2500);
    const rating = Number(p.rating_score ?? 5);

    if (cancelCount >= 2 || warnings >= 1) {
      pushViolation({
        id: `viol-p-cancel-${id}`,
        userType: "partner",
        entityId: id,
        userId,
        name,
        phone,
        ruleCode: "PARTNER_CANCELLATION_ABUSE",
        severity: cancelCount >= 3 ? "critical" : "high",
        description: `Partner has ${cancelCount} cancellations & ${warnings} policy warning(s).`,
        strikeCount,
        blockedUntil,
        isPermanentlyBlocked: isPerm,
      });
    }
    if (codCash >= codLimit && codCash > 0) {
      pushViolation({
        id: `viol-p-cod-${id}`,
        userType: "partner",
        entityId: id,
        userId,
        name,
        phone,
        ruleCode: "COD_LIMIT_BREACH",
        severity: "critical",
        description: `Holding ₹${codCash} COD cash (limit ₹${codLimit}) without settlement.`,
        strikeCount,
        blockedUntil,
        isPermanentlyBlocked: isPerm,
      });
    }
    if (declined >= 5 || rating < 3.5) {
      pushViolation({
        id: `viol-p-sla-${id}`,
        userType: "partner",
        entityId: id,
        userId,
        name,
        phone,
        ruleCode: "RIDER_SLA_VIOLATION",
        severity: "warning",
        description: `Low SLA metrics: ${declined} declined offers, rating ⭐ ${rating}.`,
        strikeCount,
        blockedUntil,
        isPermanentlyBlocked: isPerm,
      });
    }
  }

  // 2. Seller / Shop Rule Violations
  for (const s of params.shops) {
    const id = String(s.id || "");
    const userId = s.owner_user_id ? String(s.owner_user_id) : null;
    const meta = userId ? params.authUserMap.get(userId) : undefined;
    const strikeCount = Math.max(
      Number(s.fraud_strike_count || 0),
      Number(meta?.fraud_strike_count || 0)
    );
    const blockedUntil = (s.blocked_until as string | null) ?? (meta?.blocked_until as string | null) ?? null;
    const isPerm = Boolean(s.is_permanently_blocked || meta?.is_permanently_blocked);
    const name = String(s.shop_name || "Vendor");
    const phone = String(s.phone || "-");
    const rejections = Number(s.seller_rejection_count || 0);

    if (rejections >= 2) {
      pushViolation({
        id: `viol-s-rej-${id}`,
        userType: "seller",
        entityId: id,
        userId,
        name,
        phone,
        ruleCode: "SELLER_HIGH_REJECTIONS",
        severity: rejections >= 4 ? "critical" : "high",
        description: `Shop rejected ${rejections} customer orders (exceeds threshold).`,
        strikeCount,
        blockedUntil,
        isPermanentlyBlocked: isPerm,
      });
    }
  }

  // 3. Buyer Excessive Cancellations + Fraud-Flagged Orders
  const buyerCancels = new Map<string, { count: number; name: string; phone: string }>();
  for (const o of params.orders) {
    const buyerId = o.farmer_user_id ? String(o.farmer_user_id) : null;
    if (o.status === "cancelled" && buyerId) {
      const cur = buyerCancels.get(buyerId) || {
        count: 0,
        name: String(o.farmer_name || "Buyer"),
        phone: String(o.mobile || "-"),
      };
      cur.count += 1;
      buyerCancels.set(buyerId, cur);
    }

    if (o.fraud_flagged && buyerId) {
      const meta = params.authUserMap.get(buyerId);
      pushViolation({
        id: `viol-b-fraud-${String(o.id)}`,
        userType: "buyer",
        entityId: buyerId,
        userId: buyerId,
        name: String(o.farmer_name || "Buyer"),
        phone: String(o.mobile || "-"),
        ruleCode: "ORDER_COLLUSION_FLAG",
        severity: "critical",
        description: String(o.fraud_reason || `Order ${String(o.order_code || "")} flagged for collusion/GPS proximity.`),
        strikeCount: Number(meta?.fraud_strike_count || 0),
        blockedUntil: (meta?.blocked_until as string | null) ?? null,
        isPermanentlyBlocked: Boolean(meta?.is_permanently_blocked),
      });
    }
  }

  for (const [buyerId, info] of buyerCancels.entries()) {
    if (info.count >= 3) {
      const meta = params.authUserMap.get(buyerId);
      pushViolation({
        id: `viol-b-cancel-${buyerId}`,
        userType: "buyer",
        entityId: buyerId,
        userId: buyerId,
        name: info.name,
        phone: info.phone,
        ruleCode: "BUYER_FREQUENT_CANCELLATIONS",
        severity: "high",
        description: `Buyer cancelled ${info.count} orders repeatedly.`,
        strikeCount: Number(meta?.fraud_strike_count || 0),
        blockedUntil: (meta?.blocked_until as string | null) ?? null,
        isPermanentlyBlocked: Boolean(meta?.is_permanently_blocked),
      });
    }
  }

  // 4. Open Admin Fraud Alerts
  for (const al of params.fraudAlerts) {
    if (al.status === "dismissed") continue;
    const riderId = al.rider_id ? String(al.rider_id) : null;
    const sellerUserId = al.seller_user_id ? String(al.seller_user_id) : null;
    const buyerUserId = al.buyer_user_id ? String(al.buyer_user_id) : null;
    const targetType = riderId ? "partner" : sellerUserId ? "seller" : "buyer";
    const entityId = riderId || sellerUserId || buyerUserId || String(al.id);
    const userId = sellerUserId || buyerUserId || null;
    const meta = userId ? params.authUserMap.get(userId) : undefined;
    pushViolation({
      id: `viol-al-${String(al.id)}`,
      userType: targetType,
      entityId,
      userId,
      name: `${targetType.toUpperCase()} Alert`,
      phone: "-",
      ruleCode: String(al.alert_type || "SUSPICIOUS_ACTIVITY"),
      severity: (al.severity as "critical" | "high" | "warning") || "high",
      description: String(al.details || "Suspicious cross-account or proxy rule violation."),
      strikeCount: Number(meta?.fraud_strike_count || 0),
      blockedUntil: (meta?.blocked_until as string | null) ?? null,
      isPermanentlyBlocked: Boolean(meta?.is_permanently_blocked),
    });
  }

  return violations;
}
