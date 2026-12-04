"use client";

import React from "react";
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  CreditCard,
  IndianRupee,
  Package,
  RefreshCw,
  ShieldAlert,
  Store,
  Truck,
} from "lucide-react";
import type { OverviewKpis, PlatformConfigRow } from "./AdminTypes";

interface OverviewPanelProps {
  kpis: OverviewKpis | null;
  platformConfig: PlatformConfigRow | null;
  loading: boolean;
  onNavigateTab: (tab: string) => void;
  onRefresh: () => void;
}

export default function OverviewPanel({
  kpis,
  platformConfig,
  loading,
  onNavigateTab,
  onRefresh,
}: OverviewPanelProps) {
  if (loading && !kpis) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm font-bold text-slate-500">
        Loading Me-Kisan OS real-time telemetry...
      </div>
    );
  }

  const cards = [
    {
      label: "Total Orders GMV",
      value: `₹${Math.round(kpis?.totalGmv ?? 0).toLocaleString("en-IN")}`,
      sub: `${kpis?.totalOrders ?? 0} total • ${kpis?.activeOrders ?? 0} active`,
      icon: IndianRupee,
      tone: "bg-emerald-50 text-emerald-800 border-emerald-200",
      tab: "orders",
    },
    {
      label: "Online / Razorpay GMV",
      value: `₹${Math.round(kpis?.paidOnlineGmv ?? 0).toLocaleString("en-IN")}`,
      sub: `${kpis?.razorpayCapturedCount ?? 0} verified gateway txns`,
      icon: CreditCard,
      tone: "bg-blue-50 text-blue-800 border-blue-200",
      tab: "payouts",
    },
    {
      label: "Pending Shop Approvals",
      value: String(kpis?.pendingShopApprovals ?? 0),
      sub: `${kpis?.totalShops ?? 0} agro shops • ${kpis?.pendingProviderApprovals ?? 0} pending providers`,
      icon: Store,
      tone: (kpis?.pendingShopApprovals ?? 0) > 0 ? "bg-amber-50 text-amber-900 border-amber-300" : "bg-white text-slate-800 border-slate-200",
      tab: "shops",
    },
    {
      label: "Partner KYC Queue",
      value: String(kpis?.pendingKycPartners ?? 0),
      sub: `${kpis?.onlinePartners ?? 0}/${kpis?.totalPartners ?? 0} riders online`,
      icon: Truck,
      tone: (kpis?.pendingKycPartners ?? 0) > 0 ? "bg-amber-50 text-amber-900 border-amber-300" : "bg-white text-slate-800 border-slate-200",
      tab: "partners",
    },
    {
      label: "7-Day Refunds Pending",
      value: String(kpis?.pendingRefunds ?? 0),
      sub: "Photo-proof buyer wallet credits",
      icon: RefreshCw,
      tone: (kpis?.pendingRefunds ?? 0) > 0 ? "bg-rose-50 text-rose-800 border-rose-300" : "bg-white text-slate-800 border-slate-200",
      tab: "refunds",
    },
    {
      label: "Open Fraud Alerts",
      value: String(kpis?.openFraudAlerts ?? 0),
      sub: `${kpis?.flaggedOrders ?? 0} orders on payout hold`,
      icon: ShieldAlert,
      tone: (kpis?.openFraudAlerts ?? 0) > 0 ? "bg-rose-50 text-rose-800 border-rose-300" : "bg-white text-slate-800 border-slate-200",
      tab: "security",
    },
    {
      label: "Partner COD Held",
      value: `₹${Math.round(kpis?.pendingCodTotal ?? 0).toLocaleString("en-IN")}`,
      sub: `${kpis?.pendingPartnerPayouts ?? 0} partner payouts pending`,
      icon: Package,
      tone: "bg-white text-slate-800 border-slate-200",
      tab: "payouts",
    },
    {
      label: "Machinery Bookings",
      value: String(kpis?.totalBookings ?? 0),
      sub: `${kpis?.totalProviders ?? 0} total machinery/labor providers`,
      icon: BadgeCheck,
      tone: "bg-white text-slate-800 border-slate-200",
      tab: "orders",
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-900">Operations Overview</h2>
          <p className="text-xs font-medium text-slate-500">
            Live Buyer, Seller & Delivery Partner status from shared Supabase production DB
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh Live KPIs</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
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

      {/* Action Queues & Live Platform Fee Summary */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Priority Action Queues
          </h3>
          <div className="space-y-2 text-xs">
            {[
              {
                label: "Approve New Delivery Partner KYC",
                count: kpis?.pendingKycPartners ?? 0,
                tab: "partners",
              },
              {
                label: "Verify Agro Shops & License Numbers",
                count: kpis?.pendingShopApprovals ?? 0,
                tab: "shops",
              },
              {
                label: "Review 7-Day Photo-Proof Refund Requests",
                count: kpis?.pendingRefunds ?? 0,
                tab: "refunds",
              },
              {
                label: "Investigate Anti-Fraud Collusion Alerts",
                count: kpis?.openFraudAlerts ?? 0,
                tab: "security",
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5"
              >
                <span className="font-bold text-slate-700">{item.label}</span>
                <button
                  type="button"
                  onClick={() => onNavigateTab(item.tab)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-black ${
                    item.count > 0
                      ? "bg-[#14532D] text-[#FDD835]"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {item.count > 0 ? `${item.count} Pending →` : "All Clear"}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              Active Platform Billing Rules
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab("security")}
              className="text-xs font-extrabold text-emerald-700 hover:underline"
            >
              Edit Rules →
            </button>
          </div>
          {platformConfig ? (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-slate-50 p-2.5">
                <p className="text-slate-500 font-semibold">Platform Fee</p>
                <p className="text-sm font-black">₹{platformConfig.platform_fee}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5">
                <p className="text-slate-500 font-semibold">Seller Commission</p>
                <p className="text-sm font-black">{platformConfig.default_commission_percentage}%</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5">
                <p className="text-slate-500 font-semibold">Delivery Base / Per-KM</p>
                <p className="text-sm font-black">
                  ₹{platformConfig.base_delivery_fee} / ₹{platformConfig.per_km_delivery_fee}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5">
                <p className="text-slate-500 font-semibold">Default COD Cash Limit</p>
                <p className="text-sm font-black">₹{platformConfig.default_cod_limit}</p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Default platform configuration not found.</p>
          )}
        </div>
      </div>
    </div>
  );
}
