"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Store,
  Truck,
  X,
} from "lucide-react";
import type { OverviewKpis, PlatformConfigRow } from "./AdminTypes";
import OverviewPanel from "./OverviewPanel";
import ShopsProvidersPanel from "./ShopsProvidersPanel";
import PartnersKycPanel from "./PartnersKycPanel";
import OrdersBookingsPanel from "./OrdersBookingsPanel";
import RefundsPanel from "./RefundsPanel";
import PayoutsLedgerPanel from "./PayoutsLedgerPanel";
import SecurityConfigPanel from "./SecurityConfigPanel";

interface AdminShellProps {
  adminEmail: string;
  authMode: "supabase" | "passcode";
}

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "shops", label: "Shops & Providers", icon: Store },
  { id: "partners", label: "Partners & KYC", icon: Truck },
  { id: "orders", label: "Orders & Bookings", icon: Package },
  { id: "refunds", label: "7-Day Refunds", icon: RotateCcw },
  { id: "payouts", label: "Payouts & Razorpay", icon: Landmark },
  { id: "security", label: "Security & Config", icon: Sliders },
] as const;

type TabId = (typeof NAV_ITEMS)[number]["id"];

export default function AdminShell({ adminEmail, authMode }: AdminShellProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [kpis, setKpis] = useState<OverviewKpis | null>(null);
  const [platformConfig, setPlatformConfig] = useState<PlatformConfigRow | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [toast, setToast] = useState<{ msg: string; type: "ok" | "err" } | null>(null);

  const notify = (msg: string, type: "ok" | "err" = "ok") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadOverview = async () => {
    setLoadingOverview(true);
    try {
      const res = await fetch("/api/admin/overview");
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const json = (await res.json()) as {
        kpis?: OverviewKpis;
        platformConfig?: PlatformConfigRow | null;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load overview");
      setKpis(json.kpis ?? null);
      setPlatformConfig(json.platformConfig ?? null);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to load overview", "err");
    } finally {
      setLoadingOverview(false);
    }
  };

  useEffect(() => {
    void loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F4F7F3]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-[#0F2919] text-white p-4 justify-between shrink-0">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <div className="h-9 w-9 rounded-xl bg-[#1B5E20] text-[#FDD835] flex items-center justify-center shadow">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-black tracking-tight">Me-Kisan OS</p>
              <p className="text-[10px] font-bold uppercase tracking-widest text-[#8BC34A]">
                Admin Control
              </p>
            </div>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-extrabold transition ${
                    active
                      ? "bg-[#1B5E20] text-[#FDD835] shadow-sm"
                      : "text-emerald-100/80 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-white/10 pt-4 text-xs">
          <div className="rounded-xl bg-white/5 px-3 py-2">
            <p className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">
              Signed In ({authMode})
            </p>
            <p className="font-bold text-white truncate mt-0.5">{adminEmail}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center justify-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 py-2 text-xs font-extrabold text-rose-200 hover:bg-rose-500/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden bg-[#0F2919] text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#FDD835]" />
          <span className="text-sm font-black">Me-Kisan OS • Admin</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="rounded-lg p-1.5 bg-white/10"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#143722] text-white px-4 py-3 space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-extrabold ${
                  activeTab === item.id ? "bg-[#1B5E20] text-[#FDD835]" : "text-emerald-100"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center gap-2 rounded-xl bg-rose-600/30 px-3 py-2 text-xs font-extrabold text-rose-100"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out ({adminEmail})</span>
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-4">
        {toast && (
          <div
            className={`rounded-xl px-4 py-2.5 text-xs font-black shadow-sm border ${
              toast.type === "err"
                ? "border-rose-300 bg-rose-50 text-rose-800"
                : "border-emerald-300 bg-emerald-50 text-emerald-900"
            }`}
          >
            {toast.msg}
          </div>
        )}

        {activeTab === "overview" && (
          <OverviewPanel
            kpis={kpis}
            platformConfig={platformConfig}
            loading={loadingOverview}
            onNavigateTab={(t) => setActiveTab(t as TabId)}
            onRefresh={() => void loadOverview()}
          />
        )}
        {activeTab === "shops" && <ShopsProvidersPanel onNotify={notify} />}
        {activeTab === "partners" && <PartnersKycPanel onNotify={notify} />}
        {activeTab === "orders" && <OrdersBookingsPanel onNotify={notify} />}
        {activeTab === "refunds" && <RefundsPanel onNotify={notify} />}
        {activeTab === "payouts" && <PayoutsLedgerPanel onNotify={notify} />}
        {activeTab === "security" && <SecurityConfigPanel onNotify={notify} />}
      </main>
    </div>
  );
}
