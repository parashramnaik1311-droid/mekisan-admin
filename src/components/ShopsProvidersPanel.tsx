"use client";

import React, { useEffect, useState } from "react";
import { BadgeCheck, Search, ShieldX, Store, Tractor } from "lucide-react";
import type { AgroShopRow, ProviderRow } from "./AdminTypes";

interface ShopsProvidersPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

export default function ShopsProvidersPanel({ onNotify }: ShopsProvidersPanelProps) {
  const [subTab, setSubTab] = useState<"shops" | "providers">("shops");
  const [shops, setShops] = useState<AgroShopRow[]>([]);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/shops");
      const json = (await res.json()) as {
        shops?: AgroShopRow[];
        providers?: ProviderRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load");
      setShops(json.shops ?? []);
      setProviders(json.providers ?? []);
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

  const updateShop = async (
    id: string,
    payload: { verified?: boolean; allow_self_delivery?: boolean }
  ) => {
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
      onNotify("Shop updated successfully.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Shop update failed", "err");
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
      onNotify("Provider updated successfully.");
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

  const filteredProviders = providers.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.owner_name.toLowerCase().includes(q) ||
      p.type.toLowerCase().includes(q) ||
      p.village.toLowerCase().includes(q) ||
      p.phone.includes(q)
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab("shops")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              subTab === "shops"
                ? "bg-[#14532D] text-white"
                : "border border-slate-200 bg-white text-slate-700"
            }`}
          >
            <Store className="h-4 w-4" />
            <span>Agro Shops ({shops.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab("providers")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              subTab === "providers"
                ? "bg-[#14532D] text-white"
                : "border border-slate-200 bg-white text-slate-700"
            }`}
          >
            <Tractor className="h-4 w-4" />
            <span>Machinery & Labor ({providers.length})</span>
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, license, village..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs font-semibold"
          />
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-500">
          Loading directory...
        </div>
      ) : subTab === "shops" ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filteredShops.map((shop) => (
            <div
              key={shop.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-black text-slate-900">{shop.shop_name}</h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        shop.verified
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {shop.verified ? "VERIFIED" : "PENDING"}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-600">
                    {shop.owner_name} • {shop.phone}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {shop.village}, {shop.district} • License: {shop.license_no}
                    {shop.gst_number ? ` • GST: ${shop.gst_number}` : ""}
                  </p>
                </div>
                <span className="text-[11px] font-bold text-rose-600">
                  Rejections: {shop.seller_rejection_count ?? 0}
                </span>
              </div>

              <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
                <button
                  type="button"
                  disabled={busyId === shop.id}
                  onClick={() => void updateShop(shop.id, { verified: !shop.verified })}
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold disabled:opacity-50 ${
                    shop.verified
                      ? "border border-rose-200 bg-rose-50 text-rose-700"
                      : "bg-[#1B5E20] text-white"
                  }`}
                >
                  {shop.verified ? (
                    <>
                      <ShieldX className="h-3.5 w-3.5" />
                      <span>Revoke Verify</span>
                    </>
                  ) : (
                    <>
                      <BadgeCheck className="h-3.5 w-3.5" />
                      <span>Verify Shop</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={busyId === shop.id}
                  onClick={() =>
                    void updateShop(shop.id, {
                      allow_self_delivery: !shop.allow_self_delivery,
                    })
                  }
                  className={`rounded-xl px-3 py-1.5 text-xs font-extrabold border disabled:opacity-50 ${
                    shop.allow_self_delivery
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-slate-50 text-slate-600"
                  }`}
                >
                  Self-Delivery: {shop.allow_self_delivery ? "ENABLED" : "OFF"}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filteredProviders.map((prov) => (
            <div
              key={prov.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-black text-slate-900">{prov.name}</h3>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase text-slate-700">
                      {prov.type}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        prov.verified
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {prov.verified ? "VERIFIED" : "PENDING"}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-600">
                    {prov.owner_name} • {prov.phone} • ₹{prov.rate} ({prov.rate_unit})
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {prov.village}, {prov.district}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
                <button
                  type="button"
                  disabled={busyId === prov.id}
                  onClick={() => void updateProvider(prov.id, { verified: !prov.verified })}
                  className={`rounded-xl px-3 py-1.5 text-xs font-extrabold disabled:opacity-50 ${
                    prov.verified
                      ? "border border-rose-200 bg-rose-50 text-rose-700"
                      : "bg-[#1B5E20] text-white"
                  }`}
                >
                  {prov.verified ? "Revoke Verify" : "Verify Provider"}
                </button>
                <button
                  type="button"
                  disabled={busyId === prov.id}
                  onClick={() => void updateProvider(prov.id, { available: !prov.available })}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-extrabold text-slate-700"
                >
                  Status: {prov.available ? "Available" : "Paused"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
