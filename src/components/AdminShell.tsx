"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart2,
  Landmark,
  LayoutDashboard,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  MessageSquare,
  Package,
  Settings,
  ShieldCheck,
  Store,
  Truck,
  Users,
  X,
} from "lucide-react";
import { canAccessSection, ROLE_LABELS, type AdminRole, type AdminSectionId } from "@/lib/rbac";
import type {
  AdminOrderRow,
  LiveMapPoint,
  OverviewKpis,
  PeakHourBucket,
  PlatformConfigRow,
} from "./AdminTypes";
import OverviewPanel from "./OverviewPanel";
import OrdersBookingsPanel from "./OrdersBookingsPanel";
import ShopsProvidersPanel from "./ShopsProvidersPanel";
import PartnersKycPanel from "./PartnersKycPanel";
import CustomersPanel from "./CustomersPanel";
import MarketingPanel from "./MarketingPanel";
import PayoutsLedgerPanel from "./PayoutsLedgerPanel";
import ZonesPanel from "./ZonesPanel";
import SupportDisputesPanel from "./SupportDisputesPanel";
import AnalyticsPanel from "./AnalyticsPanel";
import RbacAuditPanel from "./RbacAuditPanel";
import SystemSettingsPanel from "./SystemSettingsPanel";

interface AdminShellProps {
  adminEmail: string;
  adminRole: AdminRole;
  authMode: "supabase" | "passcode";
}

const NAV_ITEMS: ReadonlyArray<{
  id: AdminSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "orders", label: "Order Management", icon: Package },
  { id: "vendors", label: "Vendor Management", icon: Store },
  { id: "riders", label: "Rider Management", icon: Truck },
  { id: "customers", label: "Customer Management", icon: Users },
  { id: "marketing", label: "Offers & Marketing", icon: Megaphone },
  { id: "finance", label: "Payments & Finance", icon: Landmark },
  { id: "zones", label: "Delivery & Zones", icon: MapPin },
  { id: "support", label: "Support / Disputes", icon: MessageSquare },
  { id: "analytics", label: "Reports & Analytics", icon: BarChart2 },
  { id: "rbac", label: "Roles & Audit Logs", icon: ShieldCheck },
  { id: "settings", label: "App & System Settings", icon: Settings },
];

export default function AdminShell({ adminEmail, adminRole, authMode }: AdminShellProps) {
  const router = useRouter();
  const visibleNav = NAV_ITEMS.filter((item) => canAccessSection(adminRole, item.id));
  const [activeTab, setActiveTab] = useState<AdminSectionId>(visibleNav[0]?.id ?? "dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [kpis, setKpis] = useState<OverviewKpis | null>(null);
  const [peakHours, setPeakHours] = useState<PeakHourBucket[]>([]);
  const [liveMapPoints, setLiveMapPoints] = useState<LiveMapPoint[]>([]);
  const [cancelledFailedOrders, setCancelledFailedOrders] = useState<AdminOrderRow[]>([]);
  const [platformConfig, setPlatformConfig] = useState<PlatformConfigRow | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [toast, setToast] = useState<{ msg: string; type: "ok" | "err" } | null>(null);

  const notify = (msg: string, type: "ok" | "err" = "ok") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4500);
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
        peakHours?: PeakHourBucket[];
        liveMapPoints?: LiveMapPoint[];
        cancelledFailedOrders?: AdminOrderRow[];
        platformConfig?: PlatformConfigRow | null;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load overview");
      setKpis(json.kpis ?? null);
      setPeakHours(json.peakHours ?? []);
      setLiveMapPoints(json.liveMapPoints ?? []);
      setCancelledFailedOrders(json.cancelledFailedOrders ?? []);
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

  const navigateTab = (tab: string) => {
    const target = tab as AdminSectionId;
    if (canAccessSection(adminRole, target)) {
      setActiveTab(target);
    } else {
      notify(`Role '${ROLE_LABELS[adminRole]}' does not have access to ${tab}.`, "err");
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F4F7F3]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-[#0F2919] text-white p-4 justify-between shrink-0">
        <div className="space-y-5">
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <div className="h-10 w-10 rounded-xl bg-white p-1 flex items-center justify-center shadow overflow-hidden shrink-0">
              <img src="/logo.jpg" alt="Me Kisan OS" className="h-full w-full object-contain rounded-lg" />
            </div>
            <div>
              <p className="text-sm font-black tracking-tight">Me Kisan OS</p>
              <p className="text-[10px] font-bold uppercase tracking-widest text-[#8BC34A]">
                Admin Panel
              </p>
            </div>
          </div>

          <nav className="space-y-0.5 max-h-[calc(100vh-210px)] overflow-y-auto pr-1">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                    active
                      ? "bg-[#1B5E20] text-[#FDD835] shadow-sm"
                      : "text-emerald-100/80 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-white/10 pt-3 text-xs">
          <div className="rounded-xl bg-white/5 px-3 py-2">
            <p className="text-[10px] uppercase tracking-wider text-[#8BC34A] font-black">
              {ROLE_LABELS[adminRole]} • {authMode}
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
          <div className="h-8 w-8 rounded-lg bg-white p-0.5 overflow-hidden">
            <img src="/logo.jpg" alt="Me Kisan OS" className="h-full w-full object-contain" />
          </div>
          <div>
            <span className="text-sm font-black block leading-tight">Me Kisan OS</span>
            <span className="text-[10px] text-[#8BC34A] font-bold">Admin Panel</span>
          </div>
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
        <div className="lg:hidden bg-[#143722] text-white px-4 py-3 space-y-1 max-h-96 overflow-y-auto">
          {visibleNav.map((item) => {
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

        {activeTab === "dashboard" && (
          <OverviewPanel
            kpis={kpis}
            peakHours={peakHours}
            liveMapPoints={liveMapPoints}
            cancelledFailedOrders={cancelledFailedOrders}
            platformConfig={platformConfig}
            loading={loadingOverview}
            onNavigateTab={navigateTab}
            onRefresh={() => void loadOverview()}
          />
        )}
        {activeTab === "orders" && <OrdersBookingsPanel onNotify={notify} />}
        {activeTab === "vendors" && <ShopsProvidersPanel onNotify={notify} />}
        {activeTab === "riders" && <PartnersKycPanel onNotify={notify} />}
        {activeTab === "customers" && <CustomersPanel onNotify={notify} />}
        {activeTab === "marketing" && <MarketingPanel onNotify={notify} />}
        {activeTab === "finance" && <PayoutsLedgerPanel onNotify={notify} />}
        {activeTab === "zones" && <ZonesPanel onNotify={notify} />}
        {activeTab === "support" && <SupportDisputesPanel onNotify={notify} />}
        {activeTab === "analytics" && <AnalyticsPanel onNotify={notify} />}
        {activeTab === "rbac" && <RbacAuditPanel onNotify={notify} />}
        {activeTab === "settings" && <SystemSettingsPanel onNotify={notify} />}
      </main>
    </div>
  );
}
