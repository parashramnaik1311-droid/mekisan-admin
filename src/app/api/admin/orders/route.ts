import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { logAdminAudit } from "@/lib/auditLog";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const ALLOWED_ORDER_STATUS = new Set([
  "pending",
  "accepted",
  "rejected",
  "delivered",
  "cancelled",
]);

const ALLOWED_LIVE_STATUS = new Set([
  "placed",
  "accepted",
  "packed",
  "picked_up",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "rejected",
]);

const ALLOWED_BOOKING_STATUS = new Set([
  "pending",
  "accepted",
  "rejected",
  "done",
  "cancelled",
]);

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "orders");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [ordersRes, bookingsRes, shopsRes, partnersRes] = await Promise.all([
      sb
        .from("orders")
        .select(
          "*, agro_shops(shop_name, village, district), delivery_partners(id, full_name, phone)"
        )
        .order("created_at", { ascending: false })
        .limit(250),
      sb
        .from("bookings")
        .select("*, providers(name, type, village, district)")
        .order("created_at", { ascending: false })
        .limit(150),
      sb.from("agro_shops").select("id, shop_name, village, district").order("shop_name"),
      sb
        .from("delivery_partners")
        .select("id, full_name, phone, is_online, kyc_status")
        .order("full_name"),
    ]);

    if (ordersRes.error) throw ordersRes.error;
    if (bookingsRes.error) throw bookingsRes.error;

    return NextResponse.json({
      orders: ordersRes.data ?? [],
      bookings: bookingsRes.data ?? [],
      shops: shopsRes.data ?? [],
      partners: partnersRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load orders" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await authorizeAdminApi(req, "orders");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      shop_id: string;
      farmer_name: string;
      mobile: string;
      village: string;
      item_name: string;
      quantity: number;
      unit_price: number;
      delivery_mode?: "delivery" | "pickup" | "SELLER_SELF_DELIVERY";
      payment_method?: "cod" | "upi" | "razorpay";
    };

    if (!body.shop_id || !body.farmer_name?.trim() || !body.mobile?.trim() || !body.item_name?.trim()) {
      return NextResponse.json(
        { error: "Shop, customer name, mobile and item name are required." },
        { status: 400 }
      );
    }

    const qty = Math.max(1, Number(body.quantity || 1));
    const price = Math.max(0, Number(body.unit_price || 0));
    const itemTotal = qty * price;
    const totalAmount = itemTotal;
    const code = `ORD-MAN-${Date.now().toString().slice(-6)}`;

    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("orders")
      .insert({
        order_code: code,
        shop_id: body.shop_id,
        farmer_name: body.farmer_name.trim(),
        mobile: body.mobile.replace(/\D/g, "").slice(-10),
        village: (body.village || "Manual Phone Order").trim(),
        items: [
          {
            name: body.item_name.trim(),
            technical_name: "Admin Manual Entry",
            pack_size: "1 Unit",
            quantity: qty,
            price,
          },
        ],
        item_total: itemTotal,
        total_amount: totalAmount,
        delivery_mode: body.delivery_mode || "delivery",
        payment_method: body.payment_method || "cod",
        payment_status: body.payment_method && body.payment_method !== "cod" ? "paid" : "pending",
        payment_collected: Boolean(body.payment_method && body.payment_method !== "cod"),
        status: "accepted",
        order_status: "accepted",
      })
      .select("*, agro_shops(shop_name, village, district)")
      .single();

    if (error) throw error;

    await logAdminAudit({
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "MANUAL_ORDER_CREATED",
      entityType: "orders",
      entityId: data.id,
      details: { order_code: code, totalAmount },
      req,
    });

    return NextResponse.json({ order: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Manual order creation failed" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req, "orders");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      entity: "order" | "booking";
      id: string;
      status?: string;
      order_status?: string;
      delivery_partner_id?: string | null;
      payout_hold?: boolean;
      fraud_flagged?: boolean;
      fraud_reason?: string | null;
      payment_collected?: boolean;
    };

    if (!body.id || (body.entity !== "order" && body.entity !== "booking")) {
      return NextResponse.json({ error: "Invalid entity or id." }, { status: 400 });
    }

    const sb = getSupabaseAdmin();

    if (body.entity === "order") {
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.status) {
        if (!ALLOWED_ORDER_STATUS.has(body.status)) {
          return NextResponse.json({ error: "Invalid order status." }, { status: 400 });
        }
        updates.status = body.status;
      }
      if (body.order_status) {
        if (!ALLOWED_LIVE_STATUS.has(body.order_status)) {
          return NextResponse.json({ error: "Invalid live order_status." }, { status: 400 });
        }
        updates.order_status = body.order_status;
      }
      if (body.delivery_partner_id !== undefined) {
        updates.delivery_partner_id = body.delivery_partner_id || null;
      }
      if (typeof body.payout_hold === "boolean") updates.payout_hold = body.payout_hold;
      if (typeof body.fraud_flagged === "boolean") updates.fraud_flagged = body.fraud_flagged;
      if (typeof body.payment_collected === "boolean") updates.payment_collected = body.payment_collected;
      if (body.fraud_reason !== undefined) updates.fraud_reason = body.fraud_reason;

      const { data, error } = await sb
        .from("orders")
        .update(updates)
        .eq("id", body.id)
        .select(
          "*, agro_shops(shop_name, village, district), delivery_partners(id, full_name, phone)"
        )
        .single();
      if (error) throw error;

      await logAdminAudit({
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "ORDER_UPDATED",
        entityType: "orders",
        entityId: body.id,
        details: updates,
        req,
      });

      return NextResponse.json({ order: data });
    }

    if (!body.status || !ALLOWED_BOOKING_STATUS.has(body.status)) {
      return NextResponse.json({ error: "Invalid booking status." }, { status: 400 });
    }
    const { data, error } = await sb
      .from("bookings")
      .update({ status: body.status, updated_at: new Date().toISOString() })
      .eq("id", body.id)
      .select("*, providers(name, type, village, district)")
      .single();
    if (error) throw error;

    await logAdminAudit({
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "BOOKING_UPDATED",
      entityType: "bookings",
      entityId: body.id,
      details: { status: body.status },
      req,
    });

    return NextResponse.json({ booking: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Order update failed" },
      { status: 500 }
    );
  }
}
