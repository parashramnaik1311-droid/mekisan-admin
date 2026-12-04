import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { isMissingTableOrColumnError, logAdminAudit } from "@/lib/auditLog";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "support");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [ticketsRes, messagesRes, refundsRes] = await Promise.all([
      sb
        .from("support_tickets")
        .select("*, orders(order_code, total_amount)")
        .order("created_at", { ascending: false })
        .limit(120),
      sb.from("support_messages").select("*").order("created_at", { ascending: true }).limit(400),
      sb
        .from("order_refund_requests")
        .select("*, orders(order_code, total_amount, farmer_name, mobile), agro_shops(shop_name)")
        .order("created_at", { ascending: false })
        .limit(150),
    ]);

    return NextResponse.json({
      migrationMissing: isMissingTableOrColumnError(ticketsRes.error),
      tickets: ticketsRes.data ?? [],
      messages: messagesRes.data ?? [],
      refunds: refundsRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load support center" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await authorizeAdminApi(req, "support");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as
      | {
          kind: "ticket";
          reporter_type: "customer" | "vendor" | "rider";
          reporter_name: string;
          reporter_phone?: string;
          issue_type:
            | "MISSING_ITEM"
            | "LATE_DELIVERY"
            | "WRONG_ITEM"
            | "DAMAGED_ITEM"
            | "PAYMENT_ISSUE"
            | "OTHER";
          priority: "low" | "medium" | "high" | "urgent";
          subject: string;
        }
      | {
          kind: "message";
          ticket_id: string;
          message: string;
          sender_role?: "admin" | "customer" | "vendor" | "rider";
        };

    const sb = getSupabaseAdmin();

    if (body.kind === "ticket") {
      const code = `TKT-${Date.now().toString().slice(-6)}`;
      const { data, error } = await sb
        .from("support_tickets")
        .insert({
          ticket_code: code,
          reporter_type: body.reporter_type,
          reporter_name: body.reporter_name.trim(),
          reporter_phone: (body.reporter_phone || "").trim(),
          issue_type: body.issue_type,
          priority: body.priority,
          subject: body.subject.trim(),
          assigned_to: auth.session.email,
        })
        .select("*")
        .single();
      if (error) throw error;
      await logAdminAudit({
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "SUPPORT_TICKET_CREATED",
        entityType: "support_tickets",
        entityId: data.id,
        details: { ticket_code: code },
        req,
      });
      return NextResponse.json({ ticket: data });
    }

    if (!body.ticket_id || !body.message?.trim()) {
      return NextResponse.json({ error: "ticket_id and message required." }, { status: 400 });
    }
    const { data, error } = await sb
      .from("support_messages")
      .insert({
        ticket_id: body.ticket_id,
        sender_role: body.sender_role || "admin",
        sender_name: auth.session.email,
        message: body.message.trim(),
      })
      .select("*")
      .single();
    if (error) throw error;
    return NextResponse.json({ message: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Support action failed" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req, "support");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      ticketId: string;
      status: "open" | "in_progress" | "resolved" | "closed";
    };
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("support_tickets")
      .update({ status: body.status, updated_at: new Date().toISOString() })
      .eq("id", body.ticketId)
      .select("*")
      .single();
    if (error) throw error;
    return NextResponse.json({ ticket: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 500 }
    );
  }
}
