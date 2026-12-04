"use client";

import React, { useEffect, useState } from "react";
import { Award, Image as ImageIcon, Megaphone, Plus, Save, Tag, Trash2 } from "lucide-react";

interface MarketingPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

interface CouponRow {
  id: string;
  code: string;
  title: string;
  discount_type: "percent" | "flat";
  discount_value: number;
  max_discount: number;
  min_order_amount: number;
  is_active: boolean;
}

interface BannerRow {
  id: string;
  title: string;
  subtitle: string;
  section: string;
  image_url: string;
  target_route: string;
  is_active: boolean;
}

interface CampaignRow {
  id: string;
  channel: string;
  title: string;
  message: string;
  audience: string;
  status: string;
  created_at: string;
}

export default function MarketingPanel({ onNotify }: MarketingPanelProps) {
  const [subTab, setSubTab] = useState<"coupons" | "banners" | "campaigns" | "loyalty">("coupons");
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [banners, setBanners] = useState<BannerRow[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [programs, setPrograms] = useState({
    referral_enabled: true,
    referral_bonus_referrer: 50,
    referral_bonus_referee: 25,
    loyalty_plan_name: "Me-Kisan Gold",
    loyalty_monthly_fee: 99,
    loyalty_free_delivery_min: 199,
    loyalty_extra_discount_pct: 5,
    loyalty_enabled: true,
  });

  // Draft forms
  const [cCode, setCCode] = useState("");
  const [cTitle, setCTitle] = useState("");
  const [cVal, setCVal] = useState("10");
  const [cType, setCType] = useState<"percent" | "flat">("percent");
  const [cMin, setCMin] = useState("299");

  const [bTitle, setBTitle] = useState("");
  const [bSub, setBSub] = useState("");
  const [bRoute, setBRoute] = useState("/bookings");

  const [mChannel, setMChannel] = useState<"push" | "sms" | "whatsapp">("whatsapp");
  const [mTitle, setMTitle] = useState("");
  const [mMsg, setMMsg] = useState("");
  const [mAudience, setMAudience] = useState("all_buyers");

  const loadData = async () => {
    try {
      const res = await fetch("/api/admin/marketing");
      const json = (await res.json()) as {
        migrationMissing?: boolean;
        coupons?: CouponRow[];
        banners?: BannerRow[];
        campaigns?: CampaignRow[];
        programSettings?: typeof programs;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load");
      setMigrationMissing(Boolean(json.migrationMissing));
      setCoupons(json.coupons ?? []);
      setBanners(json.banners ?? []);
      setCampaigns(json.campaigns ?? []);
      if (json.programSettings) setPrograms(json.programSettings);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Load failed", "err");
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/admin/marketing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "coupon",
          code: cCode,
          title: cTitle,
          discount_type: cType,
          discount_value: Number(cVal),
          max_discount: 500,
          min_order_amount: Number(cMin),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Failed");
      setCCode("");
      setCTitle("");
      onNotify("Coupon created!");
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "err");
    }
  };

  const createBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/admin/marketing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "banner",
          title: bTitle,
          subtitle: bSub,
          section: "home_hero",
          target_route: bRoute,
        }),
      });
      if (!res.ok) throw new Error("Banner creation failed");
      setBTitle("");
      setBSub("");
      onNotify("Banner added!");
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "err");
    }
  };

  const sendCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/admin/marketing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "campaign",
          channel: mChannel,
          title: mTitle,
          message: mMsg,
          audience: mAudience,
        }),
      });
      if (!res.ok) throw new Error("Campaign failed");
      setMTitle("");
      setMMsg("");
      onNotify("Campaign logged & queued!");
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "err");
    }
  };

  const savePrograms = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/admin/marketing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "programs", ...programs }),
      });
      if (!res.ok) throw new Error("Save failed");
      onNotify("Referral & Loyalty Subscription settings saved!");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "err");
    }
  };

  return (
    <div className="space-y-4">
      {migrationMissing && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900">
          Run <code>supabase/migrations/018_admin_control_center.sql</code> in Supabase SQL Editor to persist Coupons, Banners, Campaigns & Loyalty settings.
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {[
          { id: "coupons", label: `Coupons (${coupons.length})`, icon: Tag },
          { id: "banners", label: `Banners (${banners.length})`, icon: ImageIcon },
          { id: "campaigns", label: `Push / SMS / WhatsApp (${campaigns.length})`, icon: Megaphone },
          { id: "loyalty", label: "Referral & Me-Kisan Gold", icon: Award },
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

      {subTab === "coupons" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <form onSubmit={createCoupon} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
            <h3 className="text-sm font-black text-slate-900">Create Discount Coupon</h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Code (e.g. KISAN20)"
                value={cCode}
                onChange={(e) => setCCode(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 font-bold uppercase"
              />
              <input
                required
                placeholder="Offer Title"
                value={cTitle}
                onChange={(e) => setCTitle(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 font-semibold"
              />
              <select
                value={cType}
                onChange={(e) => setCType(e.target.value as "percent" | "flat")}
                className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
              >
                <option value="percent">Percentage (%)</option>
                <option value="flat">Flat Discount (₹)</option>
              </select>
              <input
                type="number"
                min={1}
                placeholder="Value"
                value={cVal}
                onChange={(e) => setCVal(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
              />
            </div>
            <input
              type="number"
              min={0}
              placeholder="Min Order ₹"
              value={cMin}
              onChange={(e) => setCMin(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
            <button type="submit" className="w-full rounded-xl bg-[#14532D] py-2.5 font-black text-white flex items-center justify-center gap-1">
              <Plus className="h-4 w-4" /> Create Coupon
            </button>
          </form>

          <div className="space-y-2">
            {coupons.map((cp) => (
              <div key={cp.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 flex items-center justify-between text-xs">
                <div>
                  <span className="rounded-lg bg-emerald-100 px-2 py-0.5 font-mono font-black text-emerald-900">
                    {cp.code}
                  </span>
                  <p className="font-bold text-slate-800 mt-1">{cp.title}</p>
                  <p className="text-[11px] text-slate-500">
                    {cp.discount_type === "percent" ? `${cp.discount_value}% OFF` : `₹${cp.discount_value} OFF`} • Min ₹{cp.min_order_amount}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch("/api/admin/marketing", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ kind: "toggle_coupon", id: cp.id, is_active: !cp.is_active }),
                      });
                      await loadData();
                    }}
                    className={`rounded-lg px-2.5 py-1 font-extrabold ${
                      cp.is_active ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {cp.is_active ? "ACTIVE" : "PAUSED"}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(`/api/admin/marketing?kind=coupon&id=${cp.id}`, { method: "DELETE" });
                      await loadData();
                    }}
                    className="text-rose-600 p-1"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "banners" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <form onSubmit={createBanner} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
            <h3 className="text-sm font-black text-slate-900">Add Home Page Banner / Section</h3>
            <input
              required
              placeholder="Banner Title"
              value={bTitle}
              onChange={(e) => setBTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
            />
            <input
              placeholder="Subtitle / Offer text"
              value={bSub}
              onChange={(e) => setBSub(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
            />
            <input
              placeholder="Target Route (e.g. /bookings)"
              value={bRoute}
              onChange={(e) => setBRoute(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
            />
            <button type="submit" className="w-full rounded-xl bg-[#14532D] py-2.5 font-black text-white">
              Add App Banner
            </button>
          </form>
          <div className="space-y-2">
            {banners.map((b) => (
              <div key={b.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-black text-slate-900">{b.title}</p>
                  <p className="text-slate-500">{b.subtitle} • {b.target_route}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch(`/api/admin/marketing?kind=banner&id=${b.id}`, { method: "DELETE" });
                    await loadData();
                  }}
                  className="text-rose-600 p-1"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "campaigns" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <form onSubmit={sendCampaign} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
            <h3 className="text-sm font-black text-slate-900">Push / SMS / WhatsApp Broadcast</h3>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={mChannel}
                onChange={(e) => setMChannel(e.target.value as "push" | "sms" | "whatsapp")}
                className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="push">Push Notification</option>
                <option value="sms">SMS Alert</option>
              </select>
              <select
                value={mAudience}
                onChange={(e) => setMAudience(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
              >
                <option value="all_buyers">All Farmers (Buyers)</option>
                <option value="all_vendors">All Krushi Shops</option>
                <option value="all_riders">All Delivery Partners</option>
              </select>
            </div>
            <input
              required
              placeholder="Campaign Headline"
              value={mTitle}
              onChange={(e) => setMTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
            />
            <textarea
              required
              rows={3}
              placeholder="Message content (English / Marathi)..."
              value={mMsg}
              onChange={(e) => setMMsg(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
            />
            <button type="submit" className="w-full rounded-xl bg-[#14532D] py-2.5 font-black text-white">
              Queue Campaign Broadcast
            </button>
          </form>
          <div className="space-y-2">
            {campaigns.map((c) => (
              <div key={c.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black uppercase text-emerald-900">
                    {c.channel} • {c.audience}
                  </span>
                  <span className="text-[10px] font-bold text-slate-500 uppercase">{c.status}</span>
                </div>
                <p className="font-black text-slate-900">{c.title}</p>
                <p className="text-slate-600">{c.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "loyalty" && (
        <form onSubmit={savePrograms} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 text-xs max-w-2xl">
          <h3 className="text-sm font-black text-slate-900">
            Referral Program & Loyalty Subscription ({programs.loyalty_plan_name})
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="font-bold text-slate-700">Referrer Bonus (₹)</span>
              <input
                type="number"
                value={programs.referral_bonus_referrer}
                onChange={(e) =>
                  setPrograms((p) => ({ ...p, referral_bonus_referrer: Number(e.target.value) }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">New Buyer Bonus (₹)</span>
              <input
                type="number"
                value={programs.referral_bonus_referee}
                onChange={(e) =>
                  setPrograms((p) => ({ ...p, referral_bonus_referee: Number(e.target.value) }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">Loyalty Plan Name (Gold-like)</span>
              <input
                type="text"
                value={programs.loyalty_plan_name}
                onChange={(e) => setPrograms((p) => ({ ...p, loyalty_plan_name: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">Monthly Subscription Fee (₹)</span>
              <input
                type="number"
                value={programs.loyalty_monthly_fee}
                onChange={(e) =>
                  setPrograms((p) => ({ ...p, loyalty_monthly_fee: Number(e.target.value) }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">Free Delivery Above Order (₹)</span>
              <input
                type="number"
                value={programs.loyalty_free_delivery_min}
                onChange={(e) =>
                  setPrograms((p) => ({ ...p, loyalty_free_delivery_min: Number(e.target.value) }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">Extra Member Discount (%)</span>
              <input
                type="number"
                value={programs.loyalty_extra_discount_pct}
                onChange={(e) =>
                  setPrograms((p) => ({ ...p, loyalty_extra_discount_pct: Number(e.target.value) }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 font-bold">
              <input
                type="checkbox"
                checked={programs.referral_enabled}
                onChange={(e) => setPrograms((p) => ({ ...p, referral_enabled: e.target.checked }))}
              />
              <span>Referral Program Enabled</span>
            </label>
            <label className="flex items-center gap-2 font-bold">
              <input
                type="checkbox"
                checked={programs.loyalty_enabled}
                onChange={(e) => setPrograms((p) => ({ ...p, loyalty_enabled: e.target.checked }))}
              />
              <span>Me-Kisan Gold Subscription Enabled</span>
            </label>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-[#14532D] px-5 py-2.5 font-black text-white"
          >
            <Save className="h-4 w-4 text-[#FDD835]" /> Save Program Rules
          </button>
        </form>
      )}
    </div>
  );
}
