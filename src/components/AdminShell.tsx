"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart2,
  Bell,
  Calculator,
  Check,
  CheckCheck,
  Clock,
  Landmark,
  LayoutDashboard,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  MessageSquare,
  Moon,
  Package,
  Search,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Store,
  Sun,
  Truck,
  User,
  Users,
  X,
} from "lucide-react";
import { canAccessSection, ROLE_LABELS, type AdminRole, type AdminSectionId } from "@/lib/rbac";
import { DEFAULT_UI_THEME_CONFIG, normalizeUiThemeConfig, type UiThemeConfig } from "@/lib/appConfig";
import type { RuleViolationItem } from "@/lib/ruleViolations";
import type {
  AdminOrderRow,
  LiveMapPoint,
  OverviewKpis,
  PeakHourBucket,
  PlatformConfigRow,
  QuickSearchEntry,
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
import NotificationsCenterPanel from "./NotificationsCenterPanel";
import HeaderCalculatorModal from "./HeaderCalculatorModal";
import AdminProfileModal, { type AdminProfileData } from "./AdminProfileModal";

interface AdminShellProps {
  adminEmail: string;
  adminRole: AdminRole;
  authMode: "supabase" | "passcode";
  sessionExpiresAt?: number;
  customPermissions?: string[];
  initialEmployeeId?: string;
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
  { id: "customers", label: "App Users (Buyer/Seller/Rider)", icon: Users },
  { id: "notifications", label: "Zomato Push Alerts", icon: Send },
  { id: "marketing", label: "Offers & Marketing", icon: Megaphone },
  { id: "finance", label: "Payments & Finance", icon: Landmark },
  { id: "zones", label: "Delivery & Zones", icon: MapPin },
  { id: "support", label: "Support / Disputes", icon: MessageSquare },
  { id: "analytics", label: "Reports & Analytics", icon: BarChart2 },
  { id: "rbac", label: "Roles, Violations & Audit", icon: ShieldCheck },
  { id: "settings", label: "App & System Settings", icon: Settings },
];

export default function AdminShell({
  adminEmail,
  adminRole,
  authMode,
  sessionExpiresAt,
  customPermissions,
  initialEmployeeId,
}: AdminShellProps) {
  const router = useRouter();
  const visibleNav = NAV_ITEMS.filter((item) =>
    canAccessSection(adminRole, item.id, customPermissions)
  );
  const [activeTab, setActiveTab] = useState<AdminSectionId>(visibleNav[0]?.id ?? "dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [darkMode, setDarkMode] = useState(false);
  const [globalQuery, setGlobalQuery] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [adminProfile, setAdminProfile] = useState<AdminProfileData | null>(null);
  const [uiThemeConfig, setUiThemeConfig] = useState<UiThemeConfig>(DEFAULT_UI_THEME_CONFIG);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [kpis, setKpis] = useState<OverviewKpis | null>(null);
  const [peakHours, setPeakHours] = useState<PeakHourBucket[]>([]);
  const [liveMapPoints, setLiveMapPoints] = useState<LiveMapPoint[]>([]);
  const [cancelledFailedOrders, setCancelledFailedOrders] = useState<AdminOrderRow[]>([]);
  const [ruleViolations, setRuleViolations] = useState<RuleViolationItem[]>([]);
  const [quickSearchIndex, setQuickSearchIndex] = useState<QuickSearchEntry[]>([]);
  const [platformConfig, setPlatformConfig] = useState<PlatformConfigRow | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [toast, setToast] = useState<{ msg: string; type: "ok" | "err" } | null>(null);
  const [readAlertIds, setReadAlertIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("mekisan_admin_theme");
      if (saved === "dark") {
        setDarkMode(true);
        document.documentElement.classList.add("dark");
      }
      const savedRead = localStorage.getItem("mekisan_read_rule_alerts");
      if (savedRead) {
        const parsed = JSON.parse(savedRead);
        if (Array.isArray(parsed)) {
          setReadAlertIds(parsed.map((x) => String(x)));
        }
      }
    } catch {
      // Ignore
    }
  }, []);

  const persistReadAlerts = (ids: string[]) => {
    setReadAlertIds(ids);
    try {
      localStorage.setItem("mekisan_read_rule_alerts", JSON.stringify(ids));
    } catch {
      // Ignore
    }
  };

  const markAlertRead = (id: string) => {
    if (readAlertIds.includes(id)) return;
    persistReadAlerts([...readAlertIds, id]);
  };

  const markAllAlertsRead = () => {
    const allIds = Array.from(new Set([...readAlertIds, ...ruleViolations.map((v) => v.id)]));
    persistReadAlerts(allIds);
    notify("All alerts marked as read.");
  };

  const unreadAlertsCount = ruleViolations.filter((v) => !readAlertIds.includes(v.id)).length;

  const toggleDarkMode = () => {
    setDarkMode((prev) => {
      const next = !prev;
      try {
        document.documentElement.classList.toggle("dark", next);
        localStorage.setItem("mekisan_admin_theme", next ? "dark" : "light");
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const notify = (msg: string, type: "ok" | "err" = "ok") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 5000);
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
        ruleViolations?: RuleViolationItem[];
        quickSearchIndex?: QuickSearchEntry[];
        platformConfig?: PlatformConfigRow | null;
        uiThemeConfig?: UiThemeConfig;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load overview");
      setKpis(json.kpis ?? null);
      setPeakHours(json.peakHours ?? []);
      setLiveMapPoints(json.liveMapPoints ?? []);
      setCancelledFailedOrders(json.cancelledFailedOrders ?? []);
      setRuleViolations(json.ruleViolations ?? []);
      setQuickSearchIndex(json.quickSearchIndex ?? []);
      setPlatformConfig(json.platformConfig ?? null);
      if (json.uiThemeConfig) {
        setUiThemeConfig(normalizeUiThemeConfig(json.uiThemeConfig));
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to load overview", "err");
    } finally {
      setLoadingOverview(false);
    }
  };

  const loadAdminProfile = async () => {
    try {
      const res = await fetch("/api/admin/profile");
      if (res.status === 401) {
        router.replace("/login?reason=session_expired");
        return;
      }
      const json = (await res.json()) as { profile?: AdminProfileData };
      if (res.ok && json.profile) {
        setAdminProfile(json.profile);
      }
    } catch {
      // Ignore transient error
    }
  };

  useEffect(() => {
    void loadOverview();
    void loadAdminProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const effectiveExpiresAt = adminProfile?.sessionExpiresAt ?? sessionExpiresAt ?? Date.now() + 8 * 3600 * 1000;
  const remainingMs = Math.max(0, effectiveExpiresAt - nowMs);
  const remHours = Math.floor(remainingMs / 3600000);
  const remMins = Math.floor((remainingMs % 3600000) / 60000);
  const sessionCountdownText = `${remHours}h ${String(remMins).padStart(2, "0")}m`;

  // Strict 8-hour auto-logout enforcement timer
  useEffect(() => {
    const tick = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= effectiveExpiresAt) {
        window.clearInterval(tick);
        void fetch("/api/auth/logout", { method: "POST" }).finally(() => {
          router.replace("/login?reason=session_expired");
          router.refresh();
        });
      }
    }, 30000);
    return () => window.clearInterval(tick);
  }, [effectiveExpiresAt, router]);

  const handleIssueViolationStrike = async (v: RuleViolationItem) => {
    if (v.strikePaused) {
      notify("Strikes are temporarily stopped (Admin Hold). Click 'Resume Strike' first.", "err");
      return;
    }
    const nextStrike = Math.min(3, v.strikeCount + 1);
    const reason = window.prompt(
      `MANUAL STRIKE ONLY: Issue Strike ${nextStrike}/3 to ${v.name} (${v.userType.toUpperCase()}):\nRule: ${v.ruleCode}`,
      v.description
    );
    if (!reason) return;
    try {
      const res = await fetch("/api/admin/strikes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: v.userType,
          targetId: v.entityId,
          userId: v.userId,
          reason,
          action: "issue_strike",
        }),
      });
      const json = (await res.json()) as { label?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Strike failed");
      notify(json.label || "Manual fraud strike applied!");
      await loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Strike failed", "err");
    }
  };

  const handleToggleViolationStrikeHold = async (v: RuleViolationItem) => {
    const resuming = v.strikePaused;
    let reason = "Resumed by Admin";
    let pauseDays = 7;
    if (!resuming) {
      const entered = window.prompt(
        `Temporarily STOP strikes for ${v.name} (${v.userType.toUpperCase()})?\nEnter hold note:`,
        `Admin Hold on ${v.ruleCode} — Do not strike`
      );
      if (entered === null) return;
      reason = entered.trim() || "Strike temporarily stopped by Admin";
      const daysInput = window.prompt("Stop strikes for how many days? (0 = Hold until manual resume)", "7");
      if (daysInput === null) return;
      pauseDays = Math.max(0, Number(daysInput) || 0);
    }
    try {
      const res = await fetch("/api/admin/strikes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: v.userType,
          targetId: v.entityId,
          userId: v.userId,
          reason,
          pauseDays,
          action: resuming ? "resume_strike" : "pause_strike",
        }),
      });
      const json = (await res.json()) as { label?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Action failed");
      notify(json.label || (resuming ? "Strikes resumed!" : "Strike temporarily stopped!"));
      await loadOverview();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Action failed", "err");
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncTabFromUrl = () => {
      const sp = new URLSearchParams(window.location.search);
      const tabParam = sp.get("tab") as AdminSectionId | null;
      if (tabParam && canAccessSection(adminRole, tabParam, customPermissions)) {
        setActiveTab(tabParam);
      } else {
        setActiveTab(visibleNav[0]?.id ?? "dashboard");
      }
      setNotifOpen(false);
      setMobileMenuOpen(false);
    };

    syncTabFromUrl();
    window.addEventListener("popstate", syncTabFromUrl);
    return () => window.removeEventListener("popstate", syncTabFromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminRole]);

  const navigateTab = (tab: string) => {
    const target = tab as AdminSectionId;
    if (canAccessSection(adminRole, target, customPermissions)) {
      setActiveTab(target);
      setNotifOpen(false);
      setMobileMenuOpen(false);
      if (typeof window !== "undefined") {
        const current = new URLSearchParams(window.location.search).get("tab");
        if (current !== target) {
          const url = target === "dashboard" ? "/" : `/?tab=${target}`;
          window.history.pushState({ adminTab: target }, "", url);
        }
      }
    } else {
      notify(`Role '${ROLE_LABELS[adminRole]}' does not have access to ${tab}.`, "err");
    }
  };

  const trimmedQuery = globalQuery.trim().toLowerCase();
  const searchMatches = trimmedQuery
    ? [
        ...visibleNav
          .filter((n) => n.label.toLowerCase().includes(trimmedQuery))
          .map((n) => ({
            tab: n.id as QuickSearchEntry["tab"],
            type: "Section",
            title: n.label,
            sub: "Navigate to Admin Module",
            query: n.label,
          })),
        ...quickSearchIndex.filter(
          (item) =>
            item.title.toLowerCase().includes(trimmedQuery) ||
            item.sub.toLowerCase().includes(trimmedQuery)
        ),
      ].slice(0, 8)
    : [];

  const dynamicThemeCss = `:root{--mk-bg:${uiThemeConfig.light.bg_color};--mk-card:${uiThemeConfig.light.card_bg_color};--mk-border:${uiThemeConfig.light.border_color};--mk-heading:${uiThemeConfig.light.heading_color};--mk-text:${uiThemeConfig.light.text_color};--mk-muted:${uiThemeConfig.light.muted_text_color};--mk-accent:${uiThemeConfig.light.accent_color};--mk-font-size:${uiThemeConfig.light.font_size_px}px;--mk-radius:${uiThemeConfig.light.card_radius_px}px;}html.dark{--mk-bg:${uiThemeConfig.dark.bg_color};--mk-card:${uiThemeConfig.dark.card_bg_color};--mk-border:${uiThemeConfig.dark.border_color};--mk-heading:${uiThemeConfig.dark.heading_color};--mk-text:${uiThemeConfig.dark.text_color};--mk-muted:${uiThemeConfig.dark.muted_text_color};--mk-accent:${uiThemeConfig.dark.accent_color};--mk-font-size:${uiThemeConfig.dark.font_size_px}px;--mk-radius:${uiThemeConfig.dark.card_radius_px}px;}`;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F4F7F3] dark:bg-[#09130D] overflow-x-hidden">
      <style dangerouslySetInnerHTML={{ __html: dynamicThemeCss }} />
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
                  onClick={() => navigateTab(item.id)}
                  className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                    active
                      ? "bg-[#1B5E20] text-[#FDD835] shadow-sm"
                      : "text-emerald-100/80 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === "rbac" && ruleViolations.length > 0 && (
                    <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">
                      {ruleViolations.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-white/10 pt-3 text-xs">
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="w-full rounded-xl bg-white/5 hover:bg-white/10 px-3 py-2.5 text-left flex items-center gap-2.5 transition"
          >
            <div className="h-9 w-9 shrink-0 rounded-xl border border-[#FDD835]/60 bg-white/10 overflow-hidden flex items-center justify-center">
              {adminProfile?.idPhotoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={adminProfile.idPhotoUrl}
                  alt={adminProfile.fullName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <User className="h-4 w-4 text-[#FDD835]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] uppercase tracking-wider text-[#8BC34A] font-black truncate">
                  {ROLE_LABELS[adminRole]}
                </span>
                <span className="rounded bg-[#FDD835] px-1 py-0.5 font-mono text-[9px] font-black text-[#142815]">
                  {adminProfile?.employeeId || initialEmployeeId || "ID"}
                </span>
              </div>
              <p className="font-bold text-white truncate mt-0.5">
                {adminProfile?.fullName || adminEmail}
              </p>
              <p className="text-[10px] text-emerald-200/80 flex items-center gap-1">
                <Clock className="h-2.5 w-2.5 text-[#FDD835]" />
                <span>8h Lock: {sessionCountdownText}</span>
              </p>
            </div>
          </button>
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

      {/* Mobile Top Header (Sticky + Responsive) */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#0F2919] text-white px-3.5 py-2.5 flex items-center justify-between shadow-md">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-lg bg-white p-0.5 overflow-hidden">
            <img src="/logo.jpg" alt="Me Kisan OS" className="h-full w-full object-contain" />
          </div>
          <div>
            <span className="text-sm font-black block leading-tight">Me Kisan OS</span>
            <span className="text-[10px] text-[#8BC34A] font-bold">Admin Panel</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            aria-label="Open Admin Profile"
            className="rounded-lg p-1.5 bg-white/10"
          >
            <User className="h-4 w-4 text-[#FDD835]" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCalcOpen((v) => !v);
              setNotifOpen(false);
            }}
            aria-label="Open Calculator"
            className="rounded-lg p-1.5 bg-white/10"
          >
            <Calculator className="h-4 w-4 text-[#FDD835]" />
          </button>
          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label="Toggle Dark Mode"
            className="rounded-lg p-1.5 bg-white/10"
          >
            {darkMode ? <Sun className="h-4 w-4 text-[#FDD835]" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            className="relative rounded-lg p-1.5 bg-white/10"
          >
            <Bell className="h-4 w-4" />
            {unreadAlertsCount > 0 && (
              <span className="absolute -top-1 -right-1 rounded-full bg-rose-600 px-1 text-[9px] font-black">
                {unreadAlertsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="rounded-lg p-1.5 bg-white/10"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#143722] text-white px-4 py-4 space-y-1 max-h-[82vh] overflow-y-auto shadow-2xl border-b border-emerald-800"
          >
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10">
              <span className="text-xs font-black uppercase tracking-wider text-[#8BC34A]">
                {ROLE_LABELS[adminRole]} • Navigation
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg bg-white/10 p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {visibleNav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    navigateTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs font-extrabold ${
                    activeTab === item.id ? "bg-[#1B5E20] text-[#FDD835]" : "text-emerald-100"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === "rbac" && ruleViolations.length > 0 && (
                    <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">
                      {ruleViolations.length}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full flex items-center gap-2 rounded-xl bg-rose-600/30 px-3 py-2.5 text-xs font-extrabold text-rose-100 mt-2"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out ({adminEmail})</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-3 sm:p-5 lg:p-7 max-w-7xl w-full mx-auto space-y-4">
        {/* Global Top Bar: Search Bar + Notification Bell + Dark Mode Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm">
          <div className="relative flex-1 min-w-0 sm:max-w-xl">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={globalQuery}
              onChange={(e) => setGlobalQuery(e.target.value)}
              placeholder="Global Search: Orders (ORD-...), Sellers, Riders, Buyers or Sections..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-8 py-2 text-xs font-semibold focus:border-[#1B5E20] focus:outline-none"
            />
            {globalQuery && (
              <button
                type="button"
                onClick={() => setGlobalQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {searchMatches.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-2xl border border-slate-200 bg-white shadow-xl p-2 space-y-1 max-h-72 overflow-y-auto">
                {searchMatches.map((m, idx) => (
                  <button
                    key={`${m.type}-${idx}`}
                    type="button"
                    onClick={() => {
                      navigateTab(m.tab);
                      setGlobalQuery("");
                    }}
                    className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-left text-xs hover:bg-emerald-50"
                  >
                    <div className="min-w-0">
                      <span className="font-black text-slate-900 block truncate">{m.title}</span>
                      <span className="text-[11px] text-slate-500 block truncate">{m.sub}</span>
                    </div>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-900 shrink-0 ml-2">
                      {m.type}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 relative">
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              aria-label="Open Admin Profile"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-extrabold text-slate-800 hover:bg-slate-100"
            >
              <span className="h-6 w-6 rounded-lg bg-[#14532D] text-[#FDD835] overflow-hidden flex items-center justify-center shrink-0">
                {adminProfile?.idPhotoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={adminProfile.idPhotoUrl}
                    alt={adminProfile.fullName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <User className="h-3.5 w-3.5" />
                )}
              </span>
              <span className="hidden md:inline max-w-[120px] truncate">
                {adminProfile?.employeeId || ROLE_LABELS[adminRole]}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCalcOpen((v) => !v);
                setNotifOpen(false);
              }}
              aria-label="Open Calculator"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-extrabold text-[#14532D] hover:bg-emerald-100"
            >
              <Calculator className="h-4 w-4 text-[#1B5E20]" />
              <span className="hidden sm:inline">Calculator</span>
            </button>

            <button
              type="button"
              onClick={toggleDarkMode}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-extrabold text-slate-700 hover:bg-slate-100"
            >
              {darkMode ? (
                <>
                  <Sun className="h-4 w-4 text-amber-500" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-slate-700" />
                  <span className="hidden sm:inline">Dark Mode</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-black ${
                unreadAlertsCount > 0
                  ? "border-rose-300 bg-rose-50 text-rose-800"
                  : "border-slate-200 bg-slate-50 text-slate-700"
              }`}
            >
              <Bell className="h-4 w-4" />
              <span>Alerts ({unreadAlertsCount})</span>
            </button>

            {notifOpen && (
              <div className="fixed left-4 right-4 top-16 sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:absolute z-50 sm:w-96 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xl space-y-2.5 max-h-[75vh] overflow-y-auto">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                  <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4 text-rose-600" />
                    Alerts ({unreadAlertsCount} unread)
                  </span>
                  <div className="flex items-center gap-2">
                    {unreadAlertsCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllAlertsRead}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[10px] font-black text-emerald-800 hover:bg-emerald-100"
                      >
                        <CheckCheck className="h-3 w-3" />
                        <span>Mark all read</span>
                      </button>
                    )}
                    <button type="button" onClick={() => setNotifOpen(false)}>
                      <X className="h-4 w-4 text-slate-400" />
                    </button>
                  </div>
                </div>
                {ruleViolations.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center font-semibold">
                    No active rule violations detected.
                  </p>
                ) : (
                  ruleViolations.map((v) => {
                    const isRead = readAlertIds.includes(v.id);
                    return (
                    <div
                      key={v.id}
                      className={`rounded-xl border p-2.5 text-xs space-y-1 ${
                        isRead
                          ? "border-slate-200 bg-slate-50 opacity-75"
                          : "border-rose-200 bg-rose-50/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-black ${isRead ? "text-slate-700" : "text-rose-900"}`}>
                          [{v.userType.toUpperCase()}] {v.name}
                        </span>
                        <span className="rounded bg-rose-200 px-1.5 py-0.5 text-[9px] font-black text-rose-900">
                          {v.ruleCode}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-700">{v.description}</p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {!isRead && (
                          <button
                            type="button"
                            onClick={() => markAlertRead(v.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10px] font-black text-emerald-800 hover:bg-emerald-100"
                          >
                            <Check className="h-3 w-3" />
                            <span>Mark Read</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={v.isPermanentlyBlocked || v.strikePaused}
                          onClick={() => void handleIssueViolationStrike(v)}
                          className="rounded-lg bg-rose-600 px-2.5 py-1 text-[10px] font-black text-white disabled:opacity-45"
                        >
                          {v.strikePaused
                            ? "Strike Stopped"
                            : `Issue Strike (${Math.min(3, v.strikeCount + 1)}/3)`}
                        </button>
                        {!v.isPermanentlyBlocked && (
                          <button
                            type="button"
                            onClick={() => void handleToggleViolationStrikeHold(v)}
                            className={`rounded-lg border px-2.5 py-1 text-[10px] font-black ${
                              v.strikePaused
                                ? "border-blue-300 bg-blue-50 text-blue-800"
                                : "border-amber-300 bg-amber-50 text-amber-900"
                            }`}
                          >
                            {v.strikePaused ? "Resume Strike" : "Stop Strike"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            navigateTab(
                              v.userType === "partner"
                                ? "riders"
                                : v.userType === "seller"
                                ? "vendors"
                                : "customers"
                            )
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-700"
                        >
                          Inspect Profile
                        </button>
                      </div>
                    </div>
                  );
                  })
                )}
              </div>
            )}
          </div>
        </div>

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
            ruleViolations={ruleViolations}
            platformConfig={platformConfig}
            loading={loadingOverview}
            onNavigateTab={navigateTab}
            onIssueViolationStrike={handleIssueViolationStrike}
            onToggleViolationStrikeHold={handleToggleViolationStrikeHold}
            onRefresh={() => void loadOverview()}
          />
        )}
        {activeTab === "orders" && <OrdersBookingsPanel onNotify={notify} />}
        {activeTab === "vendors" && <ShopsProvidersPanel onNotify={notify} />}
        {activeTab === "riders" && <PartnersKycPanel onNotify={notify} />}
        {activeTab === "customers" && <CustomersPanel onNotify={notify} />}
        {activeTab === "notifications" && <NotificationsCenterPanel onNotify={notify} />}
        {activeTab === "marketing" && <MarketingPanel onNotify={notify} />}
        {activeTab === "finance" && <PayoutsLedgerPanel onNotify={notify} />}
        {activeTab === "zones" && <ZonesPanel onNotify={notify} />}
        {activeTab === "support" && <SupportDisputesPanel onNotify={notify} />}
        {activeTab === "analytics" && <AnalyticsPanel onNotify={notify} />}
        {activeTab === "rbac" && <RbacAuditPanel onNotify={notify} />}
        {activeTab === "settings" && (
          <SystemSettingsPanel onNotify={notify} onThemeUpdated={setUiThemeConfig} />
        )}

        <HeaderCalculatorModal
          open={calcOpen}
          onClose={() => setCalcOpen(false)}
          platformConfig={platformConfig}
        />
        <AdminProfileModal
          open={profileOpen}
          onClose={() => setProfileOpen(false)}
          profile={adminProfile}
          sessionCountdownText={sessionCountdownText}
          onProfileSaved={loadAdminProfile}
          onLogout={handleLogout}
          onNotify={notify}
        />
      </main>
    </div>
  );
}
