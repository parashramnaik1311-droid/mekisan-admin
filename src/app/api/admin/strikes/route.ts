import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { formatErrorMessage, isMissingTableOrColumnError, logAdminAudit } from "@/lib/auditLog";
import {
  applyThreeStrikeAction,
  type StrikeActionType,
  type StrikeTargetType,
} from "@/lib/threeStrike";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "dashboard");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("fraud_strikes")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(120);

    return NextResponse.json({
      migrationMissing: isMissingTableOrColumnError(error),
      strikes: data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: formatErrorMessage(err, "Failed to load fraud strikes") },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await authorizeAdminApi(req, "dashboard");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      targetType: StrikeTargetType;
      targetId: string;
      userId?: string | null;
      reason?: string;
      action?: StrikeActionType;
      pauseDays?: number;
    };

    if (
      !body.targetId ||
      !["partner", "buyer", "seller"].includes(body.targetType)
    ) {
      return NextResponse.json(
        { error: "Valid targetType (partner/buyer/seller) and targetId required." },
        { status: 400 }
      );
    }

    const validActions: StrikeActionType[] = [
      "issue_strike",
      "unblock",
      "pause_strike",
      "resume_strike",
    ];
    const action: StrikeActionType = validActions.includes(body.action as StrikeActionType)
      ? (body.action as StrikeActionType)
      : "issue_strike";

    if (action === "issue_strike" && !(body.reason || "").trim()) {
      return NextResponse.json(
        { error: "Please provide a fraud / suspicious activity reason." },
        { status: 400 }
      );
    }

    const result = await applyThreeStrikeAction({
      targetType: body.targetType,
      targetId: body.targetId,
      userId: body.userId || null,
      reason: body.reason || "",
      action,
      pauseDays: body.pauseDays,
      actorEmail: auth.session.email,
    });

    await logAdminAudit({
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: result.actionTaken.toUpperCase(),
      entityType: body.targetType,
      entityId: body.targetId,
      details: { reason: body.reason, ...result.status },
      req,
    });

    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    return NextResponse.json(
      { error: formatErrorMessage(err, "Failed to apply fraud strike") },
      { status: 500 }
    );
  }
}
