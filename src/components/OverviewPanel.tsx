"use client";

import React from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  IndianRupee,
  MapPin,
  Package,
  RefreshCw,
  ShieldAlert,
  Store,
  Truck,
  Users,
} from "lucide-react";
import type {
  AdminOrderRow,
  LiveMapPoint,
  OverviewKpis,
  PeakHourBucket,
  PlatformConfigRow,
} from "./AdminTypes";

interface OverviewPanelProps {
  kpis: OverviewKpis | null;
  peakHours: PeakHourBucket[];
  liveMapPoints: LiveMapPoint[];
  cancelledFailedOrders: AdminOrderRow[];
  platformConfig: PlatformConfigRow | null;
  loading: boolean;
  onNavigateTab: (tab: string) => void;
  onRefresh: () => void;
}

export default function OverviewPanel({
  kpis,
  peakHours,
  liveMapPoints,
  cancelledFailedOrders,
  platformConfig,
  loading,
  onNavigateTab,
  onRefresh,
}: OverviewPanelProps) {
  if (loading && !kpis) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm font-bold text-slate-500">
        Loading Me Kisan OS live operations telemetry...
      </div>
    );
  }

  const maxHourOrders = Math.max(1, ...peakHours.map((h) => h.orders));

  // Normalize coordinates onto a clean SVG radar box (100x100)
  const lats = liveMapPoints.map((p) => p.lat);
  const lngs = liveMapPoints.map((p) => p.lng);
  const minLat = lats.length ? Math.min(...lats) : 19;
  const maxLat = lats.length ? Math.max(...lats) : 20;
  const minLng = lngs.length ? Math.min(...lngs) : 74;
  const maxLng = lngs.length ? Math.max(...lngs) : 76;

  const projectPoint = (lat: number, lng: number) => {
    const xSpan = Math.max(0.01, maxLng - minLng);
    const ySpan = Math.max(0.01, maxLat - minLat);
    return {
      x: 10 + ((lng - minLng) / xSpan) * 80,
      y: 90 - ((lat - minLat) / ySpan) * 80,
    };
  };

  const cards = [
    {
      label: "Today's Orders (आजच्या ऑर्डर्स)",
      value: String(kpis?.todayOrders ?? 0),
      sub: `${kpis?.activeOrders ?? 0} live • ${kpis?.totalOrders ?? 0} all-time`,
      icon: Package,
      tone: "bg-emerald-50 text-emerald-900 border-emerald-200",
      tab: "orders",
    },
    {
      label: "Today's Revenue",
      value: `₹${Math.round(kpis?.todayRevenue ?? 0).toLocaleString("en-IN")}`,
      sub: `Total GMV: ₹${Math.round(kpis?.totalGmv ?? 0).toLocaleString("en-IN")}`,
      icon: IndianRupee,
      tone: "bg-emerald-50 text-emerald-900 border-emerald-200",
      tab: "finance",
    },
    {
      label: "Active Users (Buyers)",
      value: String(kpis?.activeUsers ?? 0),
      sub: `${kpis?.pendingRefunds ?? 0} pending refund requests`,
      icon: Users,
      tone: "bg-white text-slate-900 border-slate-200",
      tab: "customers",
    },
    {
      label: "Active Riders Online",
      value: `${kpis?.onlinePartners ?? 0} / ${kpis?.totalPartners ?? 0}`,
      sub: `${kpis?.pendingKycPartners ?? 0} KYC pending • ₹${Math.round(kpis?.pendingCodTotal ?? 0)} COD`,
      icon: Truck,
      tone: (kpis?.pendingKycPartners ?? 0) > 0 ? "bg-amber-50 text-amber-900 border-amber-300" : "bg-white text-slate-900 border-slate-200",
      tab: "riders",
    },
    {
      label: "Vendors / Shops",
      value: String(kpis?.totalShops ?? 0),
      sub: `${kpis?.pendingShopApprovals ?? 0} unverified • ${kpis?.totalProviders ?? 0} machinery`,
      icon: Store,
      tone: (kpis?.pendingShopApprovals ?? 0) > 0 ? "bg-amber-50 text-amber-900 border-amber-300" : "bg-white text-slate-900 border-slate-200",
      tab: "vendors",
    },
    {
      label: "Open Fraud / Failed Alerts",
      value: String((kpis?.openFraudAlerts ?? 0) + (kpis?.flaggedOrders ?? 0)),
      sub: `${kpis?.openFraudAlerts ?? 0} open alerts • ${kpis?.flaggedOrders ?? 0} payout holds`,
      icon: ShieldAlert,
      tone:
        (kpis?.openFraudAlerts ?? 0) + (kpis?.flaggedOrders ?? 0) > 0
          ? "bg-rose-50 text-rose-800 border-rose-300"
          : "bg-white text-slate-900 border-slate-200",
      tab: "orders",
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-900">Executive Dashboard</h2>
          <p className="text-xs font-medium text-slate-500">
            Real-time orders, active riders, live geo-radar, peak hours & alerts
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh Dashboard</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigateTab(card.tab)}
              className={`rounded-2xl border p-4 text-left shadow-sm transition hover:shadow-md ${card.tone}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider opacity-75">
                  {card.label}
                </span>
                <Icon className="h-4 w-4 shrink-0 opacity-80" />
              </div>
              <p className="mt-2 text-2xl font-black">{card.value}</p>
              <p className="mt-1 text-[11px] font-semibold opacity-75">{card.sub}</p>
            </button>
          );
        })}
      </div>

      {/* Live Order Map + Peak Hours Chart */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Live Geo Map Radar */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <MapPin className="h-4 w-4 text-[#1B5E20]" />
              Live Order, Vendor & Rider GPS Map ({liveMapPoints.length} pins)
            </h3>
            <div className="flex items-center gap-2 text-[10px] font-extrabold">
              <span className="text-emerald-700">● Shop</span>
              <span className="text-blue-600">● Rider</span>
              <span className="text-amber-600">● Live Order</span>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-100 bg-[#F4F9F2] p-3">
            {liveMapPoints.length === 0 ? (
              <p className="py-16 text-center text-xs font-bold text-slate-500">
                No GPS coordinates recorded yet.
              </p>
            ) : (
              <svg viewBox="0 0 100 100" className="w-full h-44 bg-white rounded-lg border border-emerald-100">
                {[20, 40, 60, 80].map((v) => (
                  <g key={v}>
                    <line x1={v} y1={0} x2={v} y2={100} stroke="#E2EFE0" strokeWidth="0.4" />
                    <line x1={0} y1={v} x2={100} y2={v} stroke="#E2EFE0" strokeWidth="0.4" />
                  </g>
                ))}
                {liveMapPoints.map((pt, idx) => {
                  const pos = projectPoint(pt.lat, pt.lng);
                  const fill =
                    pt.kind === "shop" ? "#1B5E20" : pt.kind === "rider" ? "#2563EB" : "#D97706";
                  return (
                    <circle
                      key={`${pt.kind}-${idx}`}
                      cx={pos.x}
                      cy={pos.y}
                      r={pt.kind === "order" ? 2.4 : 1.9}
                      fill={fill}
                      opacity={pt.active ? 0.95 : 0.45}
                    >
                      <title>{`${pt.kind.toUpperCase()}: ${pt.label} (${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)})`}</title>
                    </circle>
                  );
                })}
              </svg>
            )}
          </div>

          <div className="max-h-28 overflow-y-auto space-y-1 text-[11px]">
            {liveMapPoints.slice(0, 6).map((pt, idx) => (
              <div
                key={`pin-${idx}`}
                className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1"
              >
                <span className="font-bold text-slate-700 truncate">
                  [{pt.kind.toUpperCase()}] {pt.label}
                </span>
                <a
                  href={`https://maps.google.com/?q=${pt.lat},${pt.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-700 font-extrabold shrink-0"
                >
                  <span>Map</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            ))}
          </div>
        </div>

        {/* Peak Hours Chart */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#1B5E20]" />
              Peak Hours Order Distribution (24h)
            </h3>
            <span className="text-[11px] font-bold text-slate-500">Hourly order volume</span>
          </div>

          <div className="h-48 flex items-end gap-1 pt-4 border-b border-slate-200 pb-1">
            {peakHours.map((b) => {
              const heightPct = Math.max(4, Math.round((b.orders / maxHourOrders) * 100));
              return (
                <div
                  key={b.hour}
                  title={`${b.label} — ${b.orders} orders (₹${Math.round(b.revenue)})`}
                  className="flex-1 flex flex-col items-center justify-end h-full group"
                >
                  <div
                    style={{ height: `${heightPct}%` }}
                    className={`w-full rounded-t transition-all ${
                      b.orders > 0 ? "bg-[#1B5E20] group-hover:bg-[#FDD835]" : "bg-slate-200"
                    }`}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex justify-between text-[10px] font-bold text-slate-500">
            <span>00:00</span>
            <span>06:00</span>
            <span>12:00</span>
            <span>18:00</span>
            <span>23:00</span>
          </div>

          {platformConfig && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                Platform Fee ₹{platformConfig.platform_fee} • Comm{" "}
                {platformConfig.default_commission_percentage}% • Delivery ₹
                {platformConfig.base_delivery_fee} + ₹{platformConfig.per_km_delivery_fee}/km
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab("zones")}
                className="font-black text-emerald-800 underline"
              >
                Adjust
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Cancelled / Failed / Fraud Orders Alert Box */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-600" />
            Cancelled / Rejected / Fraud-Flagged Order Alerts ({cancelledFailedOrders.length})
          </h3>
          <button
            type="button"
            onClick={() => onNavigateTab("orders")}
            className="text-xs font-extrabold text-[#1B5E20] hover:underline"
          >
            Manage All Orders →
          </button>
        </div>

        {cancelledFailedOrders.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-3 text-xs font-bold text-slate-500">
            No cancelled, rejected, or fraud-flagged orders right now.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            {cancelledFailedOrders.map((ord) => (
              <div
                key={ord.id}
                className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-black text-rose-900">{ord.order_code}</span>
                  <span className="rounded-full bg-rose-200 px-2 py-0.5 text-[10px] font-black uppercase text-rose-900">
                    {ord.fraud_flagged ? "FRAUD FLAG" : ord.status}
                  </span>
                </div>
                <p className="font-bold text-slate-800">
                  {ord.farmer_name} • ₹{ord.total_amount}
                </p>
                <p className="text-[11px] text-slate-600 truncate">
                  Shop: {ord.agro_shops?.shop_name || "-"}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
