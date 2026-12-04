import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import {
  formatErrorMessage,
  isMissingTableOrColumnError,
  logAdminAudit,
} from "@/lib/auditLog";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { dispatchAppNotification } from "@/lib/pushNotification";

export async function GET(req: Request) {
  const auth = await authorizeAdminApi(req, "vendors");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const sb = getSupabaseAdmin();
    const [shopsRes, providersRes, menuRes, reviewsRes, settlementsRes, authUsersRes, photoMapRes] =
      await Promise.all([
        sb.from("agro_shops").select("*").order("created_at", { ascending: false }),
        sb.from("providers").select("*").order("created_at", { ascending: false }),
        sb
          .from("shop_products")
          .select("*, agro_shops(shop_name), products(name, technical_name, pack_size, type)")
          .order("updated_at", { ascending: false })
          .limit(200)
          .then((r) => (r.error ? { data: [] } : r)),
        sb
          .from("shop_reviews")
          .select("*, agro_shops(shop_name)")
          .order("created_at", { ascending: false })
          .limit(100)
          .then((r) => (r.error ? { data: [] } : r)),
        sb
          .from("seller_settlements")
          .select("*, agro_shops(shop_name)")
          .order("created_at", { ascending: false })
          .limit(120)
          .then((r) => (r.error ? { data: [] } : r)),
        sb.auth.admin
          .listUsers({ page: 1, perPage: 200 })
          .catch(() => ({ data: { users: [] } })),
        sb.storage
          .from("kisan-photos")
          .download("meta/listing-photos.json")
          .then(async (r) => {
            if (r.error || !r.data) return {};
            const txt = await r.data.text();
            const parsed = JSON.parse(txt);
            return parsed && typeof parsed === "object" ? (parsed as Record<string, string[]>) : {};
          })
          .catch(() => ({} as Record<string, string[]>)),
      ]);

    if (shopsRes.error) throw new Error(shopsRes.error.message);
    if (providersRes.error) throw new Error(providersRes.error.message);

    const authUserMap = new Map<string, Record<string, unknown>>();
    for (const u of authUsersRes.data?.users ?? []) {
      authUserMap.set(u.id, (u.user_metadata || {}) as Record<string, unknown>);
    }

    const photoMap = photoMapRes as Record<string, string[]>;

    const shops = (shopsRes.data ?? []).map((s) => {
      const meta = s.owner_user_id ? authUserMap.get(String(s.owner_user_id)) : undefined;
      const kycFallback = Array.isArray(photoMap[`shop-kyc-docs:${s.id}`])
        ? photoMap[`shop-kyc-docs:${s.id}`]
        : [];
      const aadhaarDoc = s.aadhaar_doc_url || kycFallback[0] || null;
      const licenseDoc = s.license_doc_url || kycFallback[1] || null;
      const gstDoc = s.gst_doc_url || kycFallback[2] || null;
      const shopFrontPhoto = s.shop_front_photo_url || kycFallback[3] || null;
      const hasDocs = Boolean(aadhaarDoc || licenseDoc || gstDoc || shopFrontPhoto);
      return {
        ...s,
        aadhaar_doc_url: aadhaarDoc,
        license_doc_url: licenseDoc,
        gst_doc_url: gstDoc,
        shop_front_photo_url: shopFrontPhoto,
        kyc_status: s.verified
          ? "verified"
          : s.kyc_status && String(s.kyc_status).toLowerCase() !== "pending"
          ? String(s.kyc_status).toLowerCase()
          : hasDocs
          ? "submitted"
          : "pending",
        fraud_strike_count: Math.max(
          Number(s.fraud_strike_count || 0),
          Number(meta?.fraud_strike_count || 0)
        ),
        blocked_until: s.blocked_until ?? (meta?.blocked_until as string | null) ?? null,
        is_permanently_blocked: Boolean(
          s.is_permanently_blocked || meta?.is_permanently_blocked
        ),
        suspension_reason:
          s.suspension_reason ?? (meta?.suspension_reason as string | null) ?? null,
        strike_paused: Boolean(s.strike_paused || meta?.strike_paused),
        strike_paused_until:
          s.strike_paused_until ?? (meta?.strike_paused_until as string | null) ?? null,
        strike_pause_reason:
          s.strike_pause_reason ?? (meta?.strike_pause_reason as string | null) ?? null,
      };
    });

    return NextResponse.json({
      shops,
      providers: providersRes.data ?? [],
      shopProducts: menuRes.data ?? [],
      shopReviews: reviewsRes.data ?? [],
      sellerSettlements: settlementsRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: formatErrorMessage(err, "Failed to load vendors") },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await authorizeAdminApi(req, "vendors");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      entity: "shop" | "provider" | "shop_product";
      id: string;
      verified?: boolean;
      kyc_rejection_reason?: string;
      kyc_doc_errors?: Record<string, string>;
      kyc_verified_docs?: string[];
      allow_self_delivery?: boolean;
      is_open?: boolean;
      open_time?: string;
      close_time?: string;
      commission_percentage?: number | null;
      delivery_radius_km?: number;
      fssai_no?: string;
      available?: boolean;
      price?: number;
      in_stock?: boolean;
    };

    if (!body.id) {
      return NextResponse.json({ error: "Missing id." }, { status: 400 });
    }

    const sb = getSupabaseAdmin();

    if (body.entity === "shop_product") {
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.price !== undefined) updates.price = Math.max(1, Number(body.price));
      if (typeof body.in_stock === "boolean") updates.in_stock = body.in_stock;
      const { data, error } = await sb
        .from("shop_products")
        .update(updates)
        .eq("id", body.id)
        .select("*, agro_shops(shop_name), products(name, technical_name, pack_size, type)")
        .single();
      if (error) throw error;

      if (typeof body.verified === "boolean" && data?.owner_user_id) {
        await dispatchAppNotification({
          targetRole: "seller",
          targetUserId: String(data.owner_user_id),
          title: body.verified
            ? "Seller KYC Approved 🎉 Shop Unlocked!"
            : "Seller KYC Rejected — Action Needed ❌",
          message: body.verified
            ? `${String(data.shop_name || "Your Shop")} verified by Admin! All Seller Hub tools, orders & payouts are now active.`
            : `${String(data.shop_name || "Your Shop")}: ${String(
                body.kyc_rejection_reason ||
                  "Uploaded documents need correction. Check highlighted fields in Seller Hub."
              )}`,
          badge: body.verified ? "KYC_APPROVED" : "KYC_REJECTED",
          actionRoute: "/seller",
          ctaLabel: body.verified ? "Open Seller Hub" : "Fix Documents",
          metadata: {
            shopId: body.id,
            docErrors: body.kyc_doc_errors || {},
          },
          createdBy: auth.session.email,
        });
      }

      await logAdminAudit({
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "VENDOR_PRODUCT_UPDATED",
        entityType: "shop_products",
        entityId: body.id,
        details: updates,
        req,
      });
      return NextResponse.json({ shopProduct: data });
    }

    if (body.entity === "shop") {
      const baseUpdates: Record<string, unknown> = {};
      if (typeof body.verified === "boolean") baseUpdates.verified = body.verified;
      if (typeof body.allow_self_delivery === "boolean") {
        baseUpdates.allow_self_delivery = body.allow_self_delivery;
      }

      const extendedUpdates: Record<string, unknown> = { ...baseUpdates };
      if (typeof body.verified === "boolean") {
        if (body.verified) {
          extendedUpdates.kyc_status = "verified";
          extendedUpdates.kyc_verified_at = new Date().toISOString();
          extendedUpdates.kyc_rejection_reason = null;
          extendedUpdates.kyc_doc_errors = {};
          if (Array.isArray(body.kyc_verified_docs)) {
            extendedUpdates.kyc_verified_docs = body.kyc_verified_docs;
          }
          extendedUpdates.is_open = true;
        } else {
          extendedUpdates.kyc_status = "rejected";
          extendedUpdates.kyc_rejection_reason =
            body.kyc_rejection_reason || "Documents rejected / revoked by Admin";
          extendedUpdates.kyc_doc_errors =
            body.kyc_doc_errors && typeof body.kyc_doc_errors === "object"
              ? body.kyc_doc_errors
              : {};
          extendedUpdates.kyc_verified_docs = [];
          extendedUpdates.is_open = false;
        }
      }
      if (typeof body.is_open === "boolean") extendedUpdates.is_open = body.is_open;
      if (body.open_time !== undefined) extendedUpdates.open_time = body.open_time;
      if (body.close_time !== undefined) extendedUpdates.close_time = body.close_time;
      if (body.commission_percentage !== undefined) {
        extendedUpdates.commission_percentage = body.commission_percentage;
      }
      if (body.delivery_radius_km !== undefined) {
        extendedUpdates.delivery_radius_km = Number(body.delivery_radius_km);
      }
      if (body.fssai_no !== undefined) extendedUpdates.fssai_no = body.fssai_no;

      let { data, error } = await sb
        .from("agro_shops")
        .update(extendedUpdates)
        .eq("id", body.id)
        .select("*")
        .single();

      // Fallback cleanly to base columns if 018 migration not yet applied
      if (error && isMissingTableOrColumnError(error) && Object.keys(baseUpdates).length > 0) {
        const retry = await sb
          .from("agro_shops")
          .update(baseUpdates)
          .eq("id", body.id)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;

      if (typeof body.verified === "boolean" && data?.owner_user_id) {
        await dispatchAppNotification({
          targetRole: "seller",
          targetUserId: String(data.owner_user_id),
          title: body.verified
            ? "Seller KYC Approved 🎉 Shop Unlocked!"
            : "Seller KYC Rejected — Action Needed ❌",
          message: body.verified
            ? `${String(data.shop_name || "Your Shop")} verified by Admin! All Seller Hub tools, orders & payouts are now active.`
            : `${String(data.shop_name || "Your Shop")}: ${String(
                body.kyc_rejection_reason ||
                  "Uploaded documents need correction. Check highlighted fields in Seller Hub."
              )}`,
          badge: body.verified ? "KYC_APPROVED" : "KYC_REJECTED",
          actionRoute: "/seller",
          ctaLabel: body.verified ? "Open Seller Hub" : "Fix Documents",
          metadata: {
            shopId: body.id,
            docErrors: body.kyc_doc_errors || {},
          },
          createdBy: auth.session.email,
        });
      }

      await logAdminAudit({
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "VENDOR_UPDATED",
        entityType: "agro_shops",
        entityId: body.id,
        details: extendedUpdates,
        req,
      });
      return NextResponse.json({ shop: data });
    }

    const updates: Record<string, boolean> = {};
    if (typeof body.verified === "boolean") updates.verified = body.verified;
    if (typeof body.available === "boolean") updates.available = body.available;
    const { data, error } = await sb
      .from("providers")
      .update(updates)
      .eq("id", body.id)
      .select("*")
      .single();
    if (error) throw error;
    return NextResponse.json({ provider: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await authorizeAdminApi(req, "vendors");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const url = new URL(req.url);
    const reviewId = url.searchParams.get("reviewId");
    if (!reviewId) {
      return NextResponse.json({ error: "reviewId required" }, { status: 400 });
    }
    const sb = getSupabaseAdmin();
    const { error } = await sb.from("shop_reviews").delete().eq("id", reviewId);
    if (error) throw error;
    await logAdminAudit({
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "REVIEW_DELETED",
      entityType: "shop_reviews",
      entityId: reviewId,
      req,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Delete failed" },
      { status: 500 }
    );
  }
}
