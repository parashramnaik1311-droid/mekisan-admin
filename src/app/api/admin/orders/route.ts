import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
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
  const auth = await authorizeAdminApi(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [ordersRes, bookingsRes] = await Promise.all([
      sb
        .from("orders")
        .select("*, agro_shops(shop_name, village, district)")
        .order("created_at", { ascending: false })
        .limit(200),
      sb
        .from("bookings")
        .select("*, providers(name, type, village, district)")
        .order("created_at", { ascending: false })
        .limit(150),
    ]);

    if (ordersRes.error) throw ordersRes.error;
    if (bookingsRes.error) throw bookingsRes.error;

    return NextResponse.json({
      orders: ordersRes.data ?? [],
      bookings: bookingsRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load orders" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      entity: "order" | "booking";
      id: string;
      status?: string;
      order_status?: string;
      payout_hold?: boolean;
      fraud_flagged?: boolean;
      fraud_reason?: string | null;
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
      if (typeof body.payout_hold === "boolean") updates.payout_hold = body.payout_hold;
      if (typeof body.fraud_flagged === "boolean") updates.fraud_flagged = body.fraud_flagged;
      if (body.fraud_reason !== undefined) updates.fraud_reason = body.fraud_reason;

      const { data, error } = await sb
        .from("orders")
        .update(updates)
        .eq("id", body.id)
        .select("*, agro_shops(shop_name, village, district)")
        .single();
      if (error) throw error;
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
    return NextResponse.json({ booking: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Order update failed" },
      { status: 500 }
    );
  }
}
