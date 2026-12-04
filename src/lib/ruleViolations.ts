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
  strikePaused: boolean;
  strikePausedUntil: string | null;
  strikePauseReason: string | null;
}

function haversineKmAdmin(
  lat1?: number | null,
  lng1?: number | null,
  lat2?: number | null,
  lng2?: number | null
): number | null {
  if (
    typeof lat1 !== "number" ||
    typeof lng1 !== "number" ||
    typeof lat2 !== "number" ||
    typeof lng2 !== "number" ||
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2) ||
    (lat1 === 0 && lng1 === 0) ||
    (lat2 === 0 && lng2 === 0)
  ) {
    return null;
  }
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 100) / 100;
}

function resolveHoldState(
  entity: Record<string, unknown> | null | undefined,
  meta: Record<string, unknown> | undefined
) {
  const rawPaused = Boolean(entity?.strike_paused || meta?.strike_paused);
  const pausedUntil =
    (entity?.strike_paused_until as string | null) ??
    (meta?.strike_paused_until as string | null) ??
    null;
  const activeHold = Boolean(
    rawPaused && (!pausedUntil || new Date(pausedUntil).getTime() > Date.now())
  );
  const pauseReason = activeHold
    ? (entity?.strike_pause_reason as string | null) ??
      (meta?.strike_pause_reason as string | null) ??
      "Temporarily stopped by Admin"
    : null;
  return {
    strikePaused: activeHold,
    strikePausedUntil: activeHold ? pausedUntil : null,
    strikePauseReason: pauseReason,
  };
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
    const hold = resolveHoldState(p, meta);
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
        ...hold,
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
        ...hold,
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
        ...hold,
      });
    }
  }

  // 2. Seller / Shop Rule Violations & Shop Lookup
  const shopsByOwnerId = new Map<string, Array<Record<string, unknown>>>();
  for (const s of params.shops) {
    const id = String(s.id || "");
    const userId = s.owner_user_id ? String(s.owner_user_id) : null;
    if (userId) {
      const list = shopsByOwnerId.get(userId) ?? [];
      list.push(s);
      shopsByOwnerId.set(userId, list);
    }
    const meta = userId ? params.authUserMap.get(userId) : undefined;
    const strikeCount = Math.max(
      Number(s.fraud_strike_count || 0),
      Number(meta?.fraud_strike_count || 0)
    );
    const blockedUntil = (s.blocked_until as string | null) ?? (meta?.blocked_until as string | null) ?? null;
    const isPerm = Boolean(s.is_permanently_blocked || meta?.is_permanently_blocked);
    const hold = resolveHoldState(s, meta);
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
        ...hold,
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
      const hold = resolveHoldState(null, meta);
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
        ...hold,
      });
    }

    // Seller-as-Buyer 1 km Violated Radius & Self-Order Audit across placed orders
    if (buyerId && shopsByOwnerId.has(buyerId)) {
      const sellerShops = shopsByOwnerId.get(buyerId) ?? [];
      const orderShopId = o.shop_id ? String(o.shop_id) : "";
      for (const ownShop of sellerShops) {
        const ownId = String(ownShop.id || "");
        const sMeta = params.authUserMap.get(buyerId);
        const hold = resolveHoldState(ownShop, sMeta);
        const strikeCount = Math.max(
          Number(ownShop.fraud_strike_count || 0),
          Number(sMeta?.fraud_strike_count || 0)
        );
        const blockedUntil =
          (ownShop.blocked_until as string | null) ?? (sMeta?.blocked_until as string | null) ?? null;
        const isPerm = Boolean(ownShop.is_permanently_blocked || sMeta?.is_permanently_blocked);

        if (orderShopId && orderShopId === ownId) {
          pushViolation({
            id: `viol-s-self-${ownId}-${String(o.id)}`,
            userType: "seller",
            entityId: ownId,
            userId: buyerId,
            name: String(ownShop.shop_name || "Vendor"),
            phone: String(ownShop.phone || o.mobile || "-"),
            ruleCode: "SELF_ORDER_VIOLATION",
            severity: "critical",
            description: `Seller ordered from own shop (${String(ownShop.shop_name || ownId)}) in Order ${String(o.order_code || "")}.`,
            strikeCount,
            blockedUntil,
            isPermanentlyBlocked: isPerm,
            ...hold,
          });
        } else {
          const kmFromOwn = haversineKmAdmin(
            typeof o.buyer_lat === "number" ? o.buyer_lat : Number(o.buyer_lat),
            typeof o.buyer_lng === "number" ? o.buyer_lng : Number(o.buyer_lng),
            typeof ownShop.lat === "number" ? ownShop.lat : Number(ownShop.lat),
            typeof ownShop.lng === "number" ? ownShop.lng : Number(ownShop.lng)
          );
          if (kmFromOwn !== null && kmFromOwn <= 1.0) {
            pushViolation({
              id: `viol-s-1km-${ownId}-${String(o.id)}`,
              userType: "seller",
              entityId: ownId,
              userId: buyerId,
              name: String(ownShop.shop_name || "Vendor"),
              phone: String(ownShop.phone || o.mobile || "-"),
              ruleCode: "SELLER_1KM_RADIUS_VIOLATION",
              severity: "high",
              description: `Seller placed Buyer order #${String(o.order_code || "")} within ${kmFromOwn.toFixed(2)} km (<= 1 km violated zone) of own shop.`,
              strikeCount,
              blockedUntil,
              isPermanentlyBlocked: isPerm,
              ...hold,
            });
          }
        }
      }
    }
  }

  for (const [buyerId, info] of buyerCancels.entries()) {
    if (info.count >= 3) {
      const meta = params.authUserMap.get(buyerId);
      const hold = resolveHoldState(null, meta);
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
        ...hold,
      });
    }
  }

  // 4. Open Admin Fraud Alerts (enrich with real shop / partner / buyer profile info)
  const partnerById = new Map(params.partners.map((p) => [String(p.id || ""), p]));
  for (const al of params.fraudAlerts) {
    if (al.status === "dismissed") continue;
    const riderId = al.rider_id ? String(al.rider_id) : null;
    const sellerUserId = al.seller_user_id ? String(al.seller_user_id) : null;
    const buyerUserId = al.buyer_user_id ? String(al.buyer_user_id) : null;
    const sellerShop = sellerUserId ? (shopsByOwnerId.get(sellerUserId)?.[0] ?? null) : null;
    const partnerRow = riderId ? (partnerById.get(riderId) ?? null) : null;

    const targetType = riderId ? "partner" : sellerShop || sellerUserId ? "seller" : "buyer";
    const entityId =
      riderId ||
      (sellerShop ? String(sellerShop.id) : sellerUserId) ||
      buyerUserId ||
      String(al.id);
    const userId = sellerUserId || buyerUserId || null;
    const meta = userId ? params.authUserMap.get(userId) : undefined;
    const hold = resolveHoldState(sellerShop || partnerRow, meta);
    const resolvedName = sellerShop
      ? String(sellerShop.shop_name || "Vendor")
      : partnerRow
      ? String(partnerRow.full_name || "Rider")
      : String(meta?.full_name || `${targetType.toUpperCase()} Alert`);
    const resolvedPhone = String(
      sellerShop?.phone || partnerRow?.phone || meta?.phone || "-"
    );

    pushViolation({
      id: `viol-al-${String(al.id)}`,
      userType: targetType,
      entityId,
      userId,
      name: resolvedName,
      phone: resolvedPhone,
      ruleCode: String(al.alert_type || "SUSPICIOUS_ACTIVITY"),
      severity: (al.severity as "critical" | "high" | "warning") || "high",
      description: String(al.details || "Suspicious cross-account or proxy rule violation."),
      strikeCount: Math.max(
        Number(sellerShop?.fraud_strike_count || 0),
        Number(partnerRow?.fraud_strike_count || 0),
        Number(meta?.fraud_strike_count || 0)
      ),
      blockedUntil:
        (sellerShop?.blocked_until as string | null) ??
        (partnerRow?.blocked_until as string | null) ??
        (meta?.blocked_until as string | null) ??
        null,
      isPermanentlyBlocked: Boolean(
        sellerShop?.is_permanently_blocked ||
          partnerRow?.is_permanently_blocked ||
          meta?.is_permanently_blocked
      ),
      ...hold,
    });
  }

  return violations;
}
