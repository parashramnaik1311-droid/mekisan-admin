"use client";

import React, { useEffect, useState } from "react";
import {
  BadgeCheck,
  Clock,
  Eye,
  Landmark,
  Search,
  ShieldX,
  ShoppingBag,
  Star,
  Store,
  Tractor,
  Trash2,
} from "lucide-react";
import type { AgroShopRow, ProviderRow, ShopProductRow, ShopReviewRow } from "./AdminTypes";
import StrikeControlBar from "./StrikeControlBar";
import KycDocVerifierModal from "./KycDocVerifierModal";

interface ShopsProvidersPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

export default function ShopsProvidersPanel({ onNotify }: ShopsProvidersPanelProps) {
  const [subTab, setSubTab] = useState<"shops" | "menu" | "reviews" | "settlements" | "providers">("shops");
  const [shops, setShops] = useState<AgroShopRow[]>([]);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [shopProducts, setShopProducts] = useState<ShopProductRow[]>([]);
  const [reviews, setReviews] = useState<ShopReviewRow[]>([]);
  const [settlements, setSettlements] = useState<
    Array<{ id: string; entry_type: string; amount: number; status: string; created_at: string; agro_shops?: { shop_name?: string } | null }>
  >([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [commissionDraft, setCommissionDraft] = useState<Record<string, string>>({});
  const [priceDraft, setPriceDraft] = useState<Record<string, string>>({});
  const [verifyShopTarget, setVerifyShopTarget] = useState<AgroShopRow | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/shops");
      const json = (await res.json()) as {
        shops?: AgroShopRow[];
        providers?: ProviderRow[];
        shopProducts?: ShopProductRow[];
        shopReviews?: ShopReviewRow[];
        sellerSettlements?: Array<{
          id: string;
          entry_type: string;
          amount: number;
          status: string;
          created_at: string;
          agro_shops?: { shop_name?: string } | null;
        }>;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load");
      setShops(json.shops ?? []);
      setProviders(json.providers ?? []);
      setShopProducts(json.shopProducts ?? []);
      setReviews(json.shopReviews ?? []);
      setSettlements(json.sellerSettlements ?? []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Load failed", "err");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateShop = async (id: string, payload: Record<string, unknown>) => {
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "shop", id, ...payload }),
      });
      const json = (await res.json()) as { shop?: AgroShopRow; error?: string };
      if (!res.ok || !json.shop) throw new Error(json.error || "Update failed");
      setShops((prev) => prev.map((s) => (s.id === id ? json.shop! : s)));
      onNotify("Vendor settings updated.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Shop update failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  const updateProduct = async (id: string, payload: { price?: number; in_stock?: boolean }) => {
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "shop_product", id, ...payload }),
      });
      const json = (await res.json()) as { shopProduct?: ShopProductRow; error?: string };
      if (!res.ok || !json.shopProduct) throw new Error(json.error || "Update failed");
      setShopProducts((prev) => prev.map((sp) => (sp.id === id ? json.shopProduct! : sp)));
      onNotify("Menu item updated.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  const deleteReview = async (reviewId: string) => {
    setBusyId(reviewId);
    try {
      const res = await fetch(`/api/admin/shops?reviewId=${encodeURIComponent(reviewId)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Delete review failed");
      setReviews((prev) => prev.filter((r) => r.id !== reviewId));
      onNotify("Review removed.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  const updateProvider = async (
    id: string,
    payload: { verified?: boolean; available?: boolean }
  ) => {
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/shops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "provider", id, ...payload }),
      });
      const json = (await res.json()) as { provider?: ProviderRow; error?: string };
      if (!res.ok || !json.provider) throw new Error(json.error || "Update failed");
      setProviders((prev) => prev.map((p) => (p.id === id ? json.provider! : p)));
      onNotify("Provider updated.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Provider update failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  const q = search.trim().toLowerCase();
  const filteredShops = shops.filter(
    (s) =>
      !q ||
      s.shop_name.toLowerCase().includes(q) ||
      s.owner_name.toLowerCase().includes(q) ||
      s.village.toLowerCase().includes(q) ||
      s.district.toLowerCase().includes(q) ||
      s.phone.includes(q) ||
      s.license_no.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "shops", label: `Vendors (${shops.length})`, icon: Store },
            { id: "menu", label: `Menu & Prices (${shopProducts.length})`, icon: ShoppingBag },
            { id: "reviews", label: `Reviews (${reviews.length})`, icon: Star },
            { id: "settlements", label: `Settlements (${settlements.length})`, icon: Landmark },
            { id: "providers", label: `Machinery (${providers.length})`, icon: Tractor },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as typeof subTab)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold ${
                  subTab === t.id
                    ? "bg-[#14532D] text-white"
                    : "border border-slate-200 bg-white text-slate-700"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendor, license, item..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs font-semibold"
          />
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-500">
          Loading vendor & catalog data...
        </div>
      ) : subTab === "shops" ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filteredShops.map((shop) => {
            const isSellerViolator =
              Number(shop.seller_rejection_count || 0) >= 2 ||
              Number(shop.fraud_strike_count || 0) > 0;
            return (
              <div
                key={shop.id}
                className={`rounded-2xl border bg-white p-4 shadow-sm space-y-3 ${
                  isSellerViolator ? "border-rose-400 ring-1 ring-rose-300" : "border-slate-200"
                }`}
              >
                {isSellerViolator && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-[11px] font-black text-rose-800">
                    RULE VIOLATION ALERT: Rejections ({shop.seller_rejection_count ?? 0}) / Active Strikes ({shop.fraud_strike_count ?? 0}/3)
                  </div>
                )}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-black text-slate-900">{shop.shop_name}</h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        shop.verified
                          ? "bg-emerald-100 text-emerald-800"
                          : String(shop.kyc_status || "").toLowerCase() === "rejected"
                          ? "bg-rose-100 text-rose-800"
                          : shop.aadhaar_doc_url || shop.license_doc_url
                          ? "bg-blue-100 text-blue-900"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {shop.verified
                        ? "KYC VERIFIED"
                        : String(shop.kyc_status || "").toLowerCase() === "rejected"
                        ? "KYC REJECTED"
                        : shop.aadhaar_doc_url || shop.license_doc_url
                        ? "DOCS SUBMITTED • APPROVE"
                        : "NO KYC DOCS"}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        shop.is_open !== false
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {shop.is_open !== false ? "OPEN" : "CLOSED"}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-600">
                    {shop.owner_name} • {shop.phone}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {shop.village}, {shop.district} • Lic: {shop.license_no}
                    {shop.gst_number ? ` • GST: ${shop.gst_number}` : ""}
                    {shop.fssai_no ? ` • FSSAI: ${shop.fssai_no}` : ""}
                  </p>
                  <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                    <Clock className="h-3 w-3" />
                    Timings: {shop.open_time || "08:00"} – {shop.close_time || "21:00"} • Radius:{" "}
                    {shop.delivery_radius_km ?? 15} km
                  </p>
                </div>
                <span className="text-[11px] font-bold text-rose-600">
                  Rejects: {shop.seller_rejection_count ?? 0}
                </span>
              </div>

              {/* Uploaded Seller KYC Documents (Strictly View-Only Inspection) */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {[
                  { label: "Aadhaar / ID", url: shop.aadhaar_doc_url },
                  { label: "Krushi / Shop License", url: shop.license_doc_url },
                  { label: "GST / PAN Doc", url: shop.gst_doc_url },
                  { label: "Shop Front", url: shop.shop_front_photo_url },
                ].map((doc) =>
                  doc.url ? (
                    <button
                      key={doc.label}
                      type="button"
                      onClick={() => setVerifyShopTarget(shop)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      <Eye className="h-3 w-3" />
                      <span>{doc.label}</span>
                    </button>
                  ) : (
                    <span
                      key={doc.label}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-slate-400"
                    >
                      {doc.label}: —
                    </span>
                  )
                )}
              </div>

              {/* Commission % + Timings + Controls */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={busyId === shop.id}
                  onClick={() => setVerifyShopTarget(shop)}
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                    shop.verified
                      ? "border border-slate-300 bg-slate-50 text-slate-800"
                      : "bg-[#1B5E20] text-white"
                  }`}
                >
                  {shop.verified ? <Eye className="h-3.5 w-3.5" /> : <BadgeCheck className="h-3.5 w-3.5" />}
                  <span>{shop.verified ? "View Verified Docs" : "View & Verify KYC"}</span>
                </button>
                {shop.verified && (
                  <button
                    type="button"
                    disabled={busyId === shop.id}
                    onClick={() => {
                      const rsn = window.prompt(
                        `Revoke / Reject KYC for ${shop.shop_name}? Enter reason:`,
                        "Documents revoked by Admin"
                      );
                      if (rsn === null) return;
                      void updateShop(shop.id, {
                        verified: false,
                        kyc_rejection_reason: rsn.trim() || "Revoked by Admin",
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-extrabold text-rose-700"
                  >
                    <ShieldX className="h-3.5 w-3.5" />
                    <span>Revoke KYC</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={busyId === shop.id}
                  onClick={() =>
                    void updateShop(shop.id, { is_open: shop.is_open === false })
                  }
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-extrabold text-slate-700"
                >
                  Toggle {shop.is_open !== false ? "Close" : "Open"}
                </button>

                <button
                  type="button"
                  disabled={busyId === shop.id}
                  onClick={() =>
                    void updateShop(shop.id, {
                      allow_self_delivery: !shop.allow_self_delivery,
                    })
                  }
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-extrabold text-slate-700"
                >
                  Self-Delivery: {shop.allow_self_delivery ? "ON" : "OFF"}
                </button>

                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step="0.5"
                    placeholder="Comm%"
                    value={commissionDraft[shop.id] ?? String(shop.commission_percentage ?? 5)}
                    onChange={(e) =>
                      setCommissionDraft((p) => ({ ...p, [shop.id]: e.target.value }))
                    }
                    className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void updateShop(shop.id, {
                        commission_percentage: Number(
                          commissionDraft[shop.id] ?? shop.commission_percentage ?? 5
                        ),
                      })
                    }
                    className="rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-bold text-white"
                  >
                    Set %
                  </button>
                </div>
              </div>

              {/* 3-Strike Fraud / Suspicious Activity Progressive Block */}
              <StrikeControlBar
                targetType="seller"
                targetId={shop.id}
                userId={shop.owner_user_id}
                targetName={shop.shop_name}
                strikeCount={Number(shop.fraud_strike_count || 0)}
                blockedUntil={shop.blocked_until}
                isPermanentlyBlocked={shop.is_permanently_blocked}
                suspensionReason={shop.suspension_reason}
                strikePaused={shop.strike_paused}
                strikePausedUntil={shop.strike_paused_until}
                strikePauseReason={shop.strike_pause_reason}
                onNotify={onNotify}
                onUpdated={loadData}
              />
              </div>
            );
          })}
        </div>
      ) : subTab === "menu" ? (
        <div className="space-y-2">
          {shopProducts
            .filter(
              (sp) =>
                !q ||
                (sp.products?.name || "").toLowerCase().includes(q) ||
                (sp.agro_shops?.shop_name || "").toLowerCase().includes(q)
            )
            .map((sp) => (
              <div
                key={sp.id}
                className="rounded-2xl border border-slate-200 bg-white p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="font-black text-slate-900">
                    {sp.products?.name || "Item"} ({sp.products?.pack_size})
                  </p>
                  <p className="text-slate-500 font-semibold">
                    {sp.agro_shops?.shop_name || "Vendor"} • {sp.products?.technical_name}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={priceDraft[sp.id] ?? String(sp.price)}
                    onChange={(e) => setPriceDraft((p) => ({ ...p, [sp.id]: e.target.value }))}
                    className="w-20 rounded-lg border border-slate-200 px-2 py-1 font-bold"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void updateProduct(sp.id, {
                        price: Number(priceDraft[sp.id] ?? sp.price),
                      })
                    }
                    className="rounded-lg bg-[#14532D] px-2.5 py-1 font-bold text-white"
                  >
                    Save ₹
                  </button>
                  <button
                    type="button"
                    onClick={() => void updateProduct(sp.id, { in_stock: !sp.in_stock })}
                    className={`rounded-lg px-2.5 py-1 font-extrabold ${
                      sp.in_stock ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {sp.in_stock ? "In Stock" : "Out of Stock"}
                  </button>
                </div>
              </div>
            ))}
        </div>
      ) : subTab === "reviews" ? (
        <div className="space-y-2">
          {reviews.map((rv) => (
            <div
              key={rv.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center justify-between gap-3 text-xs"
            >
              <div>
                <p className="font-black text-slate-900">
                  {rv.agro_shops?.shop_name || "Shop"} • ⭐ {rv.rating}/5
                </p>
                <p className="text-slate-600 mt-0.5">{rv.comment || "No comment"}</p>
              </div>
              <button
                type="button"
                disabled={busyId === rv.id}
                onClick={() => void deleteReview(rv.id)}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 font-extrabold text-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove</span>
              </button>
            </div>
          ))}
        </div>
      ) : subTab === "settlements" ? (
        <div className="space-y-2">
          {settlements.map((st) => (
            <div
              key={st.id}
              className="rounded-2xl border border-slate-200 bg-white p-3.5 flex items-center justify-between text-xs"
            >
              <div>
                <p className="font-black">{st.agro_shops?.shop_name || "Vendor"}</p>
                <p className="text-slate-500">
                  {st.entry_type} • {st.status}
                </p>
              </div>
              <p className="text-sm font-black text-[#14532D]">₹{st.amount}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {providers.map((prov) => (
            <div
              key={prov.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900">{prov.name}</h3>
                  <p className="text-xs font-semibold text-slate-600">
                    {prov.owner_name} • {prov.phone} • ₹{prov.rate} ({prov.rate_unit})
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase">
                  {prov.verified ? "VERIFIED" : "PENDING"}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busyId === prov.id}
                  onClick={() => void updateProvider(prov.id, { verified: !prov.verified })}
                  className="rounded-xl bg-[#1B5E20] px-3 py-1.5 text-xs font-extrabold text-white"
                >
                  {prov.verified ? "Revoke Verify" : "Verify Provider"}
                </button>
                <button
                  type="button"
                  disabled={busyId === prov.id}
                  onClick={() => void updateProvider(prov.id, { available: !prov.available })}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-extrabold"
                >
                  {prov.available ? "Available" : "Paused"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {verifyShopTarget && (
        <KycDocVerifierModal
          open={Boolean(verifyShopTarget)}
          entityType="seller"
          entityName={verifyShopTarget.shop_name}
          subTitle={`${verifyShopTarget.owner_name} • ${verifyShopTarget.phone} • Lic: ${verifyShopTarget.license_no}`}
          consentAccepted={verifyShopTarget.kyc_consent_accepted}
          autoCheck={verifyShopTarget.kyc_auto_check}
          existingDocErrors={verifyShopTarget.kyc_doc_errors}
          busy={busyId === verifyShopTarget.id}
          docs={[
            {
              key: "aadhaar_doc_url",
              label: "Owner Aadhaar / ID Card",
              url: verifyShopTarget.aadhaar_doc_url,
              required: true,
            },
            {
              key: "license_doc_url",
              label: "Krushi / Shop License",
              url: verifyShopTarget.license_doc_url,
              required: true,
            },
            {
              key: "gst_doc_url",
              label: "GST / PAN Certificate",
              url: verifyShopTarget.gst_doc_url,
              required: false,
            },
            {
              key: "shop_front_photo_url",
              label: "Shop Front Photo",
              url: verifyShopTarget.shop_front_photo_url,
              required: false,
            },
          ]}
          onClose={() => setVerifyShopTarget(null)}
          onApprove={async ({ verifiedDocs }) => {
            await updateShop(verifyShopTarget.id, {
              verified: true,
              kyc_verified_docs: verifiedDocs,
            });
            setVerifyShopTarget(null);
            onNotify("Seller KYC verified & approved! Notification sent.");
          }}
          onReject={async ({ reason, docErrors }) => {
            await updateShop(verifyShopTarget.id, {
              verified: false,
              kyc_rejection_reason: reason,
              kyc_doc_errors: docErrors,
            });
            setVerifyShopTarget(null);
            onNotify("Seller KYC rejected with field errors & notification sent.");
          }}
        />
      )}
    </div>
  );
}
