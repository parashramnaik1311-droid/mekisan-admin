"use client";

import React, { useEffect, useState } from "react";
import { BarChart2, Clock, Download, TrendingUp, Users } from "lucide-react";

interface AnalyticsPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

interface AnalyticsPayload {
  summary: {
    totalOrders: number;
    validOrders: number;
    totalCompanyRevenue: number;
    totalCommission: number;
    totalPlatformFees: number;
    totalCompanyDeliveryShare: number;
    estimatedGst: number;
    gstPct: number;
    avgDeliveryMinutes: number;
  };
  cohorts: {
    totalUniqueBuyers: number;
    oneTimeBuyers: number;
    repeatBuyers: number;
    loyalBuyers: number;
    retentionPct: number;
  };
  topVendors: Array<{ id: string; name: string; district: string; orders: number; companyRevenue: number }>;
  topItems: Array<{ name: string; quantity: number; orders: number }>;
  riderEfficiency: Array<{
    id: string;
    name: string;
    phone: string;
    completed: number;
    declined: number;
    acceptancePct: number;
    rating: number;
  }>;
  exportOrders: Array<{
    order_code: string;
    shop_name: string;
    commission_amount: number;
    platform_fee: number;
    company_delivery_share: number;
    company_revenue: number;
    status: string;
    created_at: string;
  }>;
}

export default function AnalyticsPanel({ onNotify }: AnalyticsPanelProps) {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await fetch("/api/admin/analytics");
        const json = (await res.json()) as AnalyticsPayload & { error?: string };
        if (!res.ok) throw new Error(json.error || "Failed to load analytics");
        setData(json);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : "Load failed", "err");
      } finally {
        setLoading(false);
      }
    };
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exportCsv = () => {
    if (!data?.exportOrders?.length) {
      onNotify("No company revenue records to export.", "err");
      return;
    }
    const headers = [
      "order_code",
      "shop_name",
      "commission_amount",
      "platform_fee",
      "company_delivery_share",
      "company_revenue",
      "status",
      "created_at",
    ];
    const rows = data.exportOrders.map((o) =>
      [
        o.order_code,
        o.shop_name,
        o.commission_amount,
        o.platform_fee,
        o.company_delivery_share,
        o.company_revenue,
        o.status,
        o.created_at,
      ]
        .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`)
        .join(",")
    );
    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mekisan-os-company-revenue-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("Company Revenue CSV / Excel report downloaded!");
  };

  if (loading || !data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-500">
        Computing company revenue, cohorts & rider analytics...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <BarChart2 className="h-5 w-5 text-[#1B5E20]" />
            Reports & Company Revenue Analytics
          </h2>
          <p className="text-xs text-slate-500">
            Strictly Company Revenue only (Seller Commission + Platform Fees + 25% Delivery Share) — excludes user/seller GMV
          </p>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#14532D] px-4 py-2 text-xs font-black text-white shadow-sm"
        >
          <Download className="h-4 w-4 text-[#FDD835]" />
          <span>Export Company Revenue CSV</span>
        </button>
      </div>

      {/* Top Metrics: Strictly Company Revenue Only */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4">
          <p className="text-[11px] font-bold text-emerald-900">
            Total Company Revenue ({data.summary.validOrders} orders)
          </p>
          <p className="mt-1 text-xl font-black text-[#14532D]">
            ₹{Math.round(data.summary.totalCompanyRevenue).toLocaleString("en-IN")}
          </p>
          <p className="text-[10px] font-semibold text-emerald-800">
            Est. GST ({data.summary.gstPct}%): ₹{data.summary.estimatedGst}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-bold text-slate-500">Company Commission Revenue</p>
          <p className="mt-1 text-xl font-black text-emerald-800">
            ₹{Math.round(data.summary.totalCommission).toLocaleString("en-IN")}
          </p>
          <p className="text-[10px] font-semibold text-slate-500">
            Platform Fee: ₹{Math.round(data.summary.totalPlatformFees).toLocaleString("en-IN")}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-bold text-slate-500">25% Delivery Fee Share</p>
          <p className="mt-1 text-xl font-black text-indigo-800">
            ₹{Math.round(data.summary.totalCompanyDeliveryShare).toLocaleString("en-IN")}
          </p>
          <p className="text-[10px] font-semibold text-slate-500 flex items-center gap-1">
            <Users className="h-3 w-3" /> Retention: {data.cohorts.retentionPct}%
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" /> Avg Delivery SLA
          </p>
          <p className="mt-1 text-xl font-black text-amber-700">{data.summary.avgDeliveryMinutes} mins</p>
          <p className="text-[10px] font-semibold text-slate-500">
            {data.cohorts.repeatBuyers + data.cohorts.loyalBuyers}/{data.cohorts.totalUniqueBuyers} repeat buyers
          </p>
        </div>
      </div>

      {/* Cohorts + Top Vendors (Company Revenue) + Top Items (Units Only) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 text-xs">
          <h3 className="font-black text-slate-900 flex items-center gap-1.5">
            <TrendingUp className="h-4 w-4 text-[#1B5E20]" /> Top Vendors (Company Revenue Share)
          </h3>
          {data.topVendors.map((v, i) => (
            <div key={v.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
              <span className="font-bold truncate">
                {i + 1}. {v.name}
              </span>
              <span className="font-black text-[#14532D] shrink-0">
                ₹{Math.round(v.companyRevenue)} ({v.orders})
              </span>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 text-xs">
          <h3 className="font-black text-slate-900">Top Ordered Items (Volume)</h3>
          {data.topItems.map((it, i) => (
            <div key={it.name} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
              <span className="font-bold truncate">
                {i + 1}. {it.name}
              </span>
              <span className="font-black text-emerald-800 shrink-0">
                {it.quantity} units ({it.orders} orders)
              </span>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 text-xs">
          <h3 className="font-black text-slate-900">Customer Retention Cohort</h3>
          <div className="space-y-2">
            <div className="rounded-xl bg-slate-50 p-3 flex justify-between font-bold">
              <span>1st Time Buyers (1 order)</span>
              <span>{data.cohorts.oneTimeBuyers}</span>
            </div>
            <div className="rounded-xl bg-emerald-50 p-3 flex justify-between font-bold text-emerald-900">
              <span>Repeat Buyers (2–3 orders)</span>
              <span>{data.cohorts.repeatBuyers}</span>
            </div>
            <div className="rounded-xl bg-emerald-100 p-3 flex justify-between font-black text-emerald-950">
              <span>Loyal Farmers (4+ orders)</span>
              <span>{data.cohorts.loyalBuyers}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Rider Efficiency */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
        <h3 className="text-sm font-black text-slate-900">Rider Efficiency & SLA Scoreboard</h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {data.riderEfficiency.map((r) => (
            <div key={r.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 flex justify-between items-center">
              <div>
                <p className="font-black text-slate-900">{r.name}</p>
                <p className="text-[11px] text-slate-500">
                  {r.completed} delivered • {r.declined} declined • ⭐ {r.rating}
                </p>
              </div>
              <span className="rounded-lg bg-emerald-100 px-2 py-1 font-black text-emerald-900">
                {r.acceptancePct}% SLA
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
