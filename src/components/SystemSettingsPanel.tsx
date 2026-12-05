"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Key,
  Moon,
  Palette,
  Power,
  Rocket,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  Smartphone,
  Store,
  Sun,
  Truck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  APP_KEYS,
  type AppKey,
  type AppSpecificSettings,
  createDefaultAppSettings,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_UI_THEME_CONFIG,
  type GlobalSystemSettings,
  normalizePhoneDigits,
  normalizeUiThemeConfig,
  type RolloutMode,
  type ThemeModeStyle,
  type UiThemeConfig,
} from "@/lib/appConfig";

interface SystemSettingsPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
  onThemeUpdated?: (theme: UiThemeConfig) => void;
}

interface TestUserOption {
  userId: string;
  role: AppKey;
  label: string;
  phone: string;
  email: string;
}

const APP_TAB_META: Record<
  AppKey,
  {
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeClass: string;
  }
> = {
  buyer: {
    title: "Buyer App",
    subtitle: "शेतकरी / ग्राहक अ‍ॅप",
    icon: Smartphone,
    badgeClass: "bg-blue-100 text-blue-900 border-blue-200",
  },
  seller: {
    title: "Seller App",
    subtitle: "कृषी दुकाने अ‍ॅप",
    icon: Store,
    badgeClass: "bg-amber-100 text-amber-900 border-amber-200",
  },
  partner: {
    title: "Partner App",
    subtitle: "डिलिव्हरी रायडर अ‍ॅप",
    icon: Truck,
    badgeClass: "bg-purple-100 text-purple-900 border-purple-200",
  },
};

export default function SystemSettingsPanel({
  onNotify,
  onThemeUpdated,
}: SystemSettingsPanelProps) {
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [perAppMigrationMissing, setPerAppMigrationMissing] = useState(false);
  const [themeMigrationMissing, setThemeMigrationMissing] = useState(false);
  const [themeTab, setThemeTab] = useState<"light" | "dark">("light");
  const [saving, setSaving] = useState(false);
  const [togglingAllMaint, setTogglingAllMaint] = useState(false);

  const [activeAppTab, setActiveAppTab] = useState<AppKey>("buyer");
  const [userSearch, setUserSearch] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [emailInput, setEmailInput] = useState("");

  const [apiKeyStatus, setApiKeyStatus] = useState({
    supabase: false,
    razorpay: false,
    maps: false,
    sms: false,
  });

  const [globalSettings, setGlobalSettings] =
    useState<GlobalSystemSettings>(DEFAULT_GLOBAL_SETTINGS);

  const [appSettings, setAppSettings] = useState<Record<AppKey, AppSpecificSettings>>({
    buyer: createDefaultAppSettings("buyer", DEFAULT_GLOBAL_SETTINGS),
    seller: createDefaultAppSettings("seller", DEFAULT_GLOBAL_SETTINGS),
    partner: createDefaultAppSettings("partner", DEFAULT_GLOBAL_SETTINGS),
  });

  const [testUserOptions, setTestUserOptions] = useState<TestUserOption[]>([]);

  const loadSettings = async () => {
    try {
      const res = await fetch("/api/admin/settings");
      const json = (await res.json()) as {
        migrationMissing?: boolean;
        perAppMigrationMissing?: boolean;
        themeMigrationMissing?: boolean;
        globalSettings?: GlobalSystemSettings;
        settings?: GlobalSystemSettings;
        appSettings?: Record<AppKey, AppSpecificSettings>;
        testUserOptions?: TestUserOption[];
        apiKeyStatus?: typeof apiKeyStatus;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Load failed");
      setMigrationMissing(Boolean(json.migrationMissing));
      setPerAppMigrationMissing(Boolean(json.perAppMigrationMissing));
      setThemeMigrationMissing(Boolean(json.themeMigrationMissing));
      const g = json.globalSettings ?? json.settings;
      if (g) {
        setGlobalSettings(g);
        if (g.ui_theme_config && onThemeUpdated) {
          onThemeUpdated(normalizeUiThemeConfig(g.ui_theme_config));
        }
      }
      if (json.appSettings) setAppSettings(json.appSettings);
      if (json.testUserOptions) setTestUserOptions(json.testUserOptions);
      if (json.apiKeyStatus) setApiKeyStatus(json.apiKeyStatus);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Load failed", "err");
    }
  };

  useEffect(() => {
    void loadSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const uiTheme: UiThemeConfig = normalizeUiThemeConfig(globalSettings.ui_theme_config);
  const currentThemeModeStyle: ThemeModeStyle = uiTheme[themeTab];

  const updateThemeField = <K extends keyof ThemeModeStyle>(
    field: K,
    value: ThemeModeStyle[K]
  ) => {
    setGlobalSettings((prev) => {
      const current = normalizeUiThemeConfig(prev.ui_theme_config);
      const updated: UiThemeConfig = {
        ...current,
        [themeTab]: {
          ...current[themeTab],
          [field]: value,
        },
      };
      if (onThemeUpdated) onThemeUpdated(updated);
      return { ...prev, ui_theme_config: updated };
    });
  };

  const resetThemeModeDefaults = () => {
    setGlobalSettings((prev) => {
      const current = normalizeUiThemeConfig(prev.ui_theme_config);
      const updated: UiThemeConfig = {
        ...current,
        [themeTab]: { ...DEFAULT_UI_THEME_CONFIG[themeTab] },
      };
      if (onThemeUpdated) onThemeUpdated(updated);
      return { ...prev, ui_theme_config: updated };
    });
  };

  const currentApp = appSettings[activeAppTab];

  const updateCurrentApp = (
    updater: (prev: AppSpecificSettings) => AppSpecificSettings
  ) => {
    setAppSettings((prev) => ({
      ...prev,
      [activeAppTab]: updater(prev[activeAppTab]),
    }));
  };

  const anyMaintenanceOn =
    globalSettings.maintenance_mode ||
    APP_KEYS.some((k) => appSettings[k].maintenance_mode);
  const allMaintenanceOn =
    globalSettings.maintenance_mode &&
    APP_KEYS.every((k) => appSettings[k].maintenance_mode);

  const handleToggleAllMaintenance = async (enabled: boolean) => {
    setTogglingAllMaint(true);
    try {
      const msg =
        globalSettings.maintenance_message.trim() ||
        "Scheduled maintenance in progress across Me-Kisan OS. We will be back shortly.";
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_all_maintenance",
          enabled,
          maintenance_message: msg,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Failed to update maintenance mode");

      setGlobalSettings((g) => ({
        ...g,
        maintenance_mode: enabled,
        maintenance_message: msg,
      }));
      setAppSettings((prev) => ({
        buyer: { ...prev.buyer, maintenance_mode: enabled, maintenance_message: msg },
        seller: { ...prev.seller, maintenance_mode: enabled, maintenance_message: msg },
        partner: { ...prev.partner, maintenance_mode: enabled, maintenance_message: msg },
      }));
      onNotify(
        enabled
          ? "Maintenance Mode ENABLED for ALL apps (Buyer, Seller, Partner)!"
          : "Maintenance Mode DISABLED — All apps are LIVE!"
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Maintenance toggle failed", "err");
    } finally {
      setTogglingAllMaint(false);
    }
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          globalSettings,
          appSettings,
        }),
      });
      const json = (await res.json()) as {
        globalSettings?: GlobalSystemSettings;
        appSettings?: Record<AppKey, AppSpecificSettings>;
        themeMigrationMissing?: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Save failed");
      if (json.globalSettings) {
        setGlobalSettings(json.globalSettings);
        if (json.globalSettings.ui_theme_config && onThemeUpdated) {
          onThemeUpdated(normalizeUiThemeConfig(json.globalSettings.ui_theme_config));
        }
      }
      if (json.appSettings) setAppSettings(json.appSettings);
      setPerAppMigrationMissing(false);
      setThemeMigrationMissing(Boolean(json.themeMigrationMissing));
      onNotify(
        json.themeMigrationMissing
          ? "Settings saved! Run Migration 023 in Supabase to persist Custom Theme colors."
          : "All App, Theme & System Settings saved cleanly!"
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Save failed", "err");
    } finally {
      setSaving(false);
    }
  };

  const filteredAppUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return testUserOptions
      .filter((u) => u.role === activeAppTab)
      .filter(
        (u) =>
          !q ||
          u.label.toLowerCase().includes(q) ||
          u.phone.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.userId.toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [testUserOptions, activeAppTab, userSearch]);

  const userOptionMap = useMemo(() => {
    const map = new Map<string, TestUserOption>();
    for (const u of testUserOptions) {
      map.set(u.userId, u);
    }
    return map;
  }, [testUserOptions]);

  const addTestUser = (uid: string) => {
    updateCurrentApp((s) => {
      if (s.test_user_ids.includes(uid)) return s;
      return { ...s, test_user_ids: [...s.test_user_ids, uid] };
    });
  };

  const removeTestUser = (uid: string) => {
    updateCurrentApp((s) => ({
      ...s,
      test_user_ids: s.test_user_ids.filter((id) => id !== uid),
    }));
  };

  const handleAddPhones = () => {
    const parts = phoneInput
      .split(/[\s,;]+/)
      .map(normalizePhoneDigits)
      .filter((p) => p.length >= 6);
    if (!parts.length) return;
    updateCurrentApp((s) => ({
      ...s,
      test_phones: Array.from(new Set([...s.test_phones, ...parts])),
    }));
    setPhoneInput("");
  };

  const handleAddEmails = () => {
    const parts = emailInput
      .split(/[\s,;]+/)
      .map((v) => v.trim().toLowerCase())
      .filter((v) => v.includes("@"));
    if (!parts.length) return;
    updateCurrentApp((s) => ({
      ...s,
      test_emails: Array.from(new Set([...s.test_emails, ...parts])),
    }));
    setEmailInput("");
  };

  return (
    <form onSubmit={handleSaveAll} className="space-y-5 text-xs">
      {(migrationMissing || perAppMigrationMissing) && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 font-bold text-amber-900">
          Run{" "}
          <code>
            {migrationMissing
              ? "supabase/migrations/018_admin_control_center.sql"
              : "supabase/migrations/022_per_app_settings_rollout_and_notification_reads.sql"}
          </code>{" "}
          in Supabase SQL Editor to persist Per-App Settings, Limited Testing Rollout & Maintenance Mode.
        </div>
      )}

      {/* 1. Master Maintenance Mode Control (All Apps Together) */}
      <div
        className={`rounded-2xl border p-5 space-y-3 transition ${
          anyMaintenanceOn
            ? "border-amber-400 bg-amber-50/70"
            : "border-slate-200 bg-white"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <ShieldAlert
                className={`h-4 w-4 ${anyMaintenanceOn ? "text-amber-700" : "text-[#1B5E20]"}`}
              />
              Master Maintenance Control (All Apps Together)
            </h3>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Turn Maintenance Mode ON to immediately put all apps (Buyer, Seller, Partner) into maintenance, or configure each app separately below.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!allMaintenanceOn ? (
              <button
                type="button"
                disabled={togglingAllMaint}
                onClick={() => void handleToggleAllMaintenance(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 font-black text-white shadow-sm hover:bg-amber-700 disabled:opacity-50"
              >
                <Power className="h-3.5 w-3.5" />
                <span>
                  {togglingAllMaint ? "Applying..." : "Enable Maintenance for ALL Apps"}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={togglingAllMaint}
                onClick={() => void handleToggleAllMaintenance(false)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 font-black text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>
                  {togglingAllMaint ? "Applying..." : "Disable Maintenance (Bring ALL Live)"}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Live status pills across all 3 apps */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {APP_KEYS.map((key) => {
            const cfg = appSettings[key];
            const isMaint = globalSettings.maintenance_mode || cfg.maintenance_mode;
            const meta = APP_TAB_META[key];
            const Icon = meta.icon;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveAppTab(key)}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                  isMaint
                    ? "border-amber-300 bg-amber-100/70"
                    : "border-emerald-200 bg-emerald-50/60"
                }`}
              >
                <span className="flex items-center gap-2 font-black text-slate-900">
                  <Icon className="h-4 w-4 text-[#14532D]" />
                  <span>{meta.title}</span>
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                    isMaint
                      ? "bg-amber-700 text-white"
                      : "bg-emerald-700 text-white"
                  }`}
                >
                  {isMaint ? "MAINTENANCE" : `LIVE v${cfg.latest_android_version}`}
                </span>
              </button>
            );
          })}
        </div>

        <label className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-white/80 px-3 py-2 font-black text-amber-950 cursor-pointer">
          <input
            type="checkbox"
            checked={globalSettings.maintenance_mode}
            onChange={(e) =>
              setGlobalSettings((g) => ({ ...g, maintenance_mode: e.target.checked }))
            }
            className="h-4 w-4 accent-amber-600"
          />
          <span>
            Global Maintenance Lock (Forces ALL apps into maintenance when checked)
          </span>
        </label>

        <label className="block space-y-1">
          <span className="font-bold text-slate-700">
            Global Maintenance Message (shown when All-Apps Maintenance is ON)
          </span>
          <input
            value={globalSettings.maintenance_message}
            onChange={(e) =>
              setGlobalSettings((g) => ({ ...g, maintenance_message: e.target.value }))
            }
            placeholder="Scheduled maintenance in progress..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold"
          />
        </label>
      </div>

      {/* 2. Per-App Settings: Buyer / Seller / Partner Separate Tabs */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <Settings className="h-4 w-4 text-[#1B5E20]" />
              Per-App Version Control, Limited Testing Rollout & Maintenance
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Separate independent settings for Buyer App, Seller App, and Delivery Partner App
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-100 p-1">
            {APP_KEYS.map((key) => {
              const meta = APP_TAB_META[key];
              const Icon = meta.icon;
              const active = activeAppTab === key;
              const appCfg = appSettings[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setActiveAppTab(key);
                    setUserSearch("");
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-black transition ${
                    active
                      ? "bg-[#14532D] text-[#FDD835] shadow-sm"
                      : "text-slate-600 hover:bg-white hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{meta.title}</span>
                  {appCfg.maintenance_mode && (
                    <span className="h-2 w-2 rounded-full bg-amber-400" title="Maintenance ON" />
                  )}
                  {appCfg.force_update && (
                    <span className="h-2 w-2 rounded-full bg-rose-500" title="Force Update ON" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active App Header Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${APP_TAB_META[activeAppTab].badgeClass}`}
            >
              {APP_TAB_META[activeAppTab].title}
            </span>
            <span className="font-bold text-slate-700">
              {APP_TAB_META[activeAppTab].subtitle}
            </span>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            API: /api/public/app-config?app={activeAppTab}
          </span>
        </div>

        {/* App Maintenance Section */}
        <div
          className={`rounded-xl border p-4 space-y-3 ${
            currentApp.maintenance_mode
              ? "border-amber-300 bg-amber-50/70"
              : "border-slate-200 bg-slate-50/50"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2.5 font-black text-amber-900 cursor-pointer">
              <input
                type="checkbox"
                checked={currentApp.maintenance_mode}
                onChange={(e) =>
                  updateCurrentApp((s) => ({ ...s, maintenance_mode: e.target.checked }))
                }
                className="h-4 w-4 accent-amber-600"
              />
              <span>
                Enable Maintenance Mode for {APP_TAB_META[activeAppTab].title} Only
              </span>
            </label>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                currentApp.maintenance_mode || globalSettings.maintenance_mode
                  ? "bg-amber-600 text-white"
                  : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {currentApp.maintenance_mode || globalSettings.maintenance_mode
                ? "IN MAINTENANCE"
                : "ONLINE"}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="sm:col-span-2 space-y-1">
              <span className="font-bold text-slate-600">
                {APP_TAB_META[activeAppTab].title} Maintenance Message
              </span>
              <input
                value={currentApp.maintenance_message}
                onChange={(e) =>
                  updateCurrentApp((s) => ({ ...s, maintenance_message: e.target.value }))
                }
                placeholder="Scheduled maintenance in progress..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-600">Expected Back Online (Optional)</span>
              <input
                type="datetime-local"
                value={
                  currentApp.maintenance_ends_at
                    ? currentApp.maintenance_ends_at.slice(0, 16)
                    : ""
                }
                onChange={(e) =>
                  updateCurrentApp((s) => ({
                    ...s,
                    maintenance_ends_at: e.target.value
                      ? new Date(e.target.value).toISOString()
                      : null,
                  }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium"
              />
            </label>
          </div>
        </div>

        {/* Version Numbers & Store URLs */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Min Android Version</span>
            <input
              value={currentApp.min_android_version}
              onChange={(e) =>
                updateCurrentApp((s) => ({ ...s, min_android_version: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Latest Android Version</span>
            <input
              value={currentApp.latest_android_version}
              onChange={(e) =>
                updateCurrentApp((s) => ({ ...s, latest_android_version: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Min iOS Version</span>
            <input
              value={currentApp.min_ios_version}
              onChange={(e) =>
                updateCurrentApp((s) => ({ ...s, min_ios_version: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Latest iOS Version</span>
            <input
              value={currentApp.latest_ios_version}
              onChange={(e) =>
                updateCurrentApp((s) => ({ ...s, latest_ios_version: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Play Store / APK Update URL</span>
            <input
              value={currentApp.android_store_url}
              onChange={(e) =>
                updateCurrentApp((s) => ({ ...s, android_store_url: e.target.value }))
              }
              placeholder="https://play.google.com/store/apps/details?id=..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
            />
          </label>
          <label className="space-y-1">
            <span className="font-bold text-slate-600">App Store / TestFlight URL</span>
            <input
              value={currentApp.ios_store_url}
              onChange={(e) =>
                updateCurrentApp((s) => ({ ...s, ios_store_url: e.target.value }))
              }
              placeholder="https://apps.apple.com/app/..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Update Popup Title</span>
            <input
              value={currentApp.update_title}
              onChange={(e) =>
                updateCurrentApp((s) => ({ ...s, update_title: e.target.value }))
              }
              placeholder="New Update Available"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Release Notes / What&apos;s New</span>
            <input
              value={currentApp.update_notes}
              onChange={(e) =>
                updateCurrentApp((s) => ({ ...s, update_notes: e.target.value }))
              }
              placeholder="Bug fixes & performance improvements"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
            />
          </label>
        </div>

        {/* Update Rollout Strategy & Force Update Mandatory */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
              <Rocket className="h-4 w-4 text-[#1B5E20]" />
              Update Rollout Mode & Testing Audience ({APP_TAB_META[activeAppTab].title})
            </span>
            {currentApp.force_update ? (
              <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-black text-white">
                MANDATORY FORCE UPDATE • ALL USERS
              </span>
            ) : currentApp.update_rollout_mode === "testing" ? (
              <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-black text-white">
                LIMITED TESTING ROLLOUT
              </span>
            ) : currentApp.update_rollout_mode === "all" ? (
              <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 text-[10px] font-black text-white">
                OPTIONAL FOR ALL USERS
              </span>
            ) : (
              <span className="rounded-full bg-slate-500 px-2.5 py-0.5 text-[10px] font-black text-white">
                UPDATE PROMPT OFF
              </span>
            )}
          </div>

          {/* Mandatory Force Update Card */}
          <div
            className={`rounded-xl border p-3 transition ${
              currentApp.force_update
                ? "border-rose-400 bg-rose-50"
                : "border-slate-200 bg-white"
            }`}
          >
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={currentApp.force_update}
                onChange={(e) => {
                  const checked = e.target.checked;
                  updateCurrentApp((s) => ({
                    ...s,
                    force_update: checked,
                    update_rollout_mode: checked ? "all" : s.update_rollout_mode,
                  }));
                }}
                className="mt-0.5 h-4 w-4 accent-rose-600"
              />
              <div>
                <span className="font-black text-rose-800 block">
                  Force Update Mandatory (Apply to ALL {APP_TAB_META[activeAppTab].title} Users)
                </span>
                <span className="text-[11px] text-slate-600">
                  When ON, overrides limited testing and forces every user below latest version to update immediately.
                </span>
              </div>
            </label>
          </div>

          {/* Rollout Mode Selector (when Force Update Mandatory is OFF) */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(
              [
                {
                  mode: "none" as RolloutMode,
                  title: "Disabled (No Prompt)",
                  desc: "Hold update silently until ready",
                },
                {
                  mode: "testing" as RolloutMode,
                  title: "Limited Users (Testing)",
                  desc: "Only selected testers or % rollout",
                },
                {
                  mode: "all" as RolloutMode,
                  title: "All Users (General)",
                  desc: "Available to all users (optional)",
                },
              ] as const
            ).map((opt) => {
              const selected = !currentApp.force_update && currentApp.update_rollout_mode === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  disabled={currentApp.force_update}
                  onClick={() =>
                    updateCurrentApp((s) => ({ ...s, update_rollout_mode: opt.mode }))
                  }
                  className={`rounded-xl border p-3 text-left transition disabled:opacity-45 ${
                    selected
                      ? "border-[#1B5E20] bg-emerald-50 ring-1 ring-[#1B5E20]"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <p className="font-black text-slate-900">{opt.title}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          {currentApp.force_update && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>
                Force Update Mandatory is active — Limited Testing settings are bypassed and this update applies to 100% of {APP_TAB_META[activeAppTab].title} users.
              </span>
            </div>
          )}

          {/* Limited User Testing Configuration */}
          {!currentApp.force_update && currentApp.update_rollout_mode === "testing" && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-black text-indigo-950 flex items-center gap-1.5">
                  <FlaskConical className="h-4 w-4 text-indigo-700" />
                  Limited Testing Target Audience ({APP_TAB_META[activeAppTab].title})
                </span>
                <label className="flex items-center gap-2 font-bold text-indigo-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={currentApp.test_force_update}
                    onChange={(e) =>
                      updateCurrentApp((s) => ({
                        ...s,
                        test_force_update: e.target.checked,
                      }))
                    }
                    className="accent-indigo-700"
                  />
                  <span>Make Update Mandatory for Test Users Only</span>
                </label>
              </div>

              {/* Rollout Percentage */}
              <div className="rounded-xl border border-indigo-100 bg-white p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">
                    Canary Percentage Rollout (0% = Specific Test Users Only)
                  </span>
                  <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-black text-indigo-900">
                    {currentApp.rollout_percentage}% of users
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={currentApp.rollout_percentage}
                  onChange={(e) =>
                    updateCurrentApp((s) => ({
                      ...s,
                      rollout_percentage: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-indigo-700"
                />
                <p className="text-[11px] text-slate-500">
                  Tip: Keep at <strong>0%</strong> if you only want the specific test users, phones, or emails listed below to receive this update.
                </p>
              </div>

              {/* Specific Test Users Picker */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <div className="rounded-xl border border-indigo-100 bg-white p-3 space-y-2">
                  <span className="font-bold text-slate-700 flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-indigo-700" />
                    Pick Specific {APP_TAB_META[activeAppTab].title} Test Users ({currentApp.test_user_ids.length} selected)
                  </span>

                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder={`Search ${activeAppTab} name, phone, email...`}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 font-medium"
                    />
                  </div>

                  {/* Selected Chips */}
                  {currentApp.test_user_ids.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {currentApp.test_user_ids.map((uid) => {
                        const info = userOptionMap.get(uid);
                        return (
                          <span
                            key={uid}
                            className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-1 text-[11px] font-bold text-indigo-950"
                          >
                            <span>
                              {info ? `${info.label} (${info.phone || info.email || uid.slice(0, 6)})` : uid.slice(0, 8)}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeTestUser(uid)}
                              aria-label="Remove test user"
                              className="text-indigo-700 hover:text-rose-700"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Candidate List */}
                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-100">
                    {filteredAppUsers.length === 0 ? (
                      <p className="p-2.5 text-center text-slate-400 font-medium">
                        No matching {activeAppTab} accounts found.
                      </p>
                    ) : (
                      filteredAppUsers.map((u) => {
                        const isSelected = currentApp.test_user_ids.includes(u.userId);
                        return (
                          <button
                            key={u.userId}
                            type="button"
                            onClick={() =>
                              isSelected ? removeTestUser(u.userId) : addTestUser(u.userId)
                            }
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left hover:bg-indigo-50 ${
                              isSelected ? "bg-indigo-50/80" : ""
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 truncate">{u.label}</p>
                              <p className="text-[10px] text-slate-500 truncate">
                                {u.phone || u.email || u.userId}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black ${
                                isSelected
                                  ? "bg-indigo-700 text-white"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {isSelected ? "Added ✓" : "+ Add"}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Test Phones & Test Emails */}
                <div className="rounded-xl border border-indigo-100 bg-white p-3 space-y-3">
                  <div className="space-y-1.5">
                    <span className="font-bold text-slate-700 flex items-center gap-1.5">
                      <UserPlus className="h-3.5 w-3.5 text-indigo-700" />
                      Test Phone Numbers ({currentApp.test_phones.length})
                    </span>
                    <div className="flex gap-1.5">
                      <input
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder="9876543210, 9123456789"
                        className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium"
                      />
                      <button
                        type="button"
                        onClick={handleAddPhones}
                        className="rounded-lg bg-indigo-700 px-3 py-1.5 font-black text-white hover:bg-indigo-800"
                      >
                        Add
                      </button>
                    </div>
                    {currentApp.test_phones.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {currentApp.test_phones.map((ph) => (
                          <span
                            key={ph}
                            className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-800"
                          >
                            {ph}
                            <button
                              type="button"
                              onClick={() =>
                                updateCurrentApp((s) => ({
                                  ...s,
                                  test_phones: s.test_phones.filter((p) => p !== ph),
                                }))
                              }
                            >
                              <X className="h-3 w-3 text-slate-500 hover:text-rose-600" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <span className="font-bold text-slate-700">
                      Test Emails ({currentApp.test_emails.length})
                    </span>
                    <div className="flex gap-1.5">
                      <input
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="tester@mekisan.in"
                        className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium"
                      />
                      <button
                        type="button"
                        onClick={handleAddEmails}
                        className="rounded-lg bg-indigo-700 px-3 py-1.5 font-black text-white hover:bg-indigo-800"
                      >
                        Add
                      </button>
                    </div>
                    {currentApp.test_emails.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {currentApp.test_emails.map((em) => (
                          <span
                            key={em}
                            className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-800"
                          >
                            {em}
                            <button
                              type="button"
                              onClick={() =>
                                updateCurrentApp((s) => ({
                                  ...s,
                                  test_emails: s.test_emails.filter((e) => e !== em),
                                }))
                              }
                            >
                              <X className="h-3 w-3 text-slate-500 hover:text-rose-600" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. Global Tax, Currency, Languages */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h3 className="text-sm font-black text-slate-900">Tax (GST), Currency & Languages</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="space-y-1">
            <span className="font-bold text-slate-600">GST %</span>
            <input
              type="number"
              step="0.5"
              value={globalSettings.gst_percentage}
              onChange={(e) =>
                setGlobalSettings((s) => ({ ...s, gst_percentage: Number(e.target.value) }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Currency</span>
            <input
              value={globalSettings.currency_code}
              onChange={(e) =>
                setGlobalSettings((s) => ({ ...s, currency_code: e.target.value }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Languages (comma-separated)</span>
            <input
              value={(globalSettings.supported_languages || []).join(",")}
              onChange={(e) =>
                setGlobalSettings((s) => ({
                  ...s,
                  supported_languages: e.target.value
                    .split(",")
                    .map((v) => v.trim())
                    .filter(Boolean),
                }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
        </div>
      </div>

      {/* 4. Notification Templates & Terms/Privacy */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-black text-slate-900">Notification Templates</h3>
          <label className="block space-y-1">
            <span className="font-bold text-slate-600">Order Confirmed</span>
            <input
              value={globalSettings.notification_templates.order_confirmed}
              onChange={(e) =>
                setGlobalSettings((s) => ({
                  ...s,
                  notification_templates: {
                    ...s.notification_templates,
                    order_confirmed: e.target.value,
                  },
                }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-bold text-slate-600">Rider Assigned</span>
            <input
              value={globalSettings.notification_templates.rider_assigned}
              onChange={(e) =>
                setGlobalSettings((s) => ({
                  ...s,
                  notification_templates: {
                    ...s.notification_templates,
                    rider_assigned: e.target.value,
                  },
                }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-bold text-slate-600">Order Delivered</span>
            <input
              value={globalSettings.notification_templates.order_delivered}
              onChange={(e) =>
                setGlobalSettings((s) => ({
                  ...s,
                  notification_templates: {
                    ...s.notification_templates,
                    order_delivered: e.target.value,
                  },
                }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
            />
          </label>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-black text-slate-900">Terms, Privacy Policy & FAQs</h3>
          <textarea
            rows={2}
            placeholder="Terms & Conditions..."
            value={globalSettings.terms_text}
            onChange={(e) => setGlobalSettings((s) => ({ ...s, terms_text: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
          />
          <textarea
            rows={2}
            placeholder="Privacy Policy..."
            value={globalSettings.privacy_policy_text}
            onChange={(e) =>
              setGlobalSettings((s) => ({ ...s, privacy_policy_text: e.target.value }))
            }
            className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
          />
          <textarea
            rows={2}
            placeholder="Primary FAQ Answer..."
            value={globalSettings.faqs?.[0]?.a || ""}
            onChange={(e) =>
              setGlobalSettings((s) => ({
                ...s,
                faqs: [{ q: s.faqs?.[0]?.q || "Return policy?", a: e.target.value }],
              }))
            }
            className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
          />
        </div>
      </div>

      {/* 5. Admin Panel Light Mode & Dark Mode Theme Customizer */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <Palette className="h-4 w-4 text-[#1B5E20]" />
              Light Mode &amp; Dark Mode Appearance Customizer (Colors, Box Style &amp; Text Size)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Customize background, box/card color, borders, text color &amp; font size independently for Light Mode and Dark Mode
            </p>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setThemeTab("light")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-black transition ${
                themeTab === "light"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Sun className="h-3.5 w-3.5 text-amber-500" />
              <span>Light Mode</span>
            </button>
            <button
              type="button"
              onClick={() => setThemeTab("dark")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-black transition ${
                themeTab === "dark"
                  ? "bg-[#14532D] text-[#FDD835] shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              <span>Dark Mode</span>
            </button>
          </div>
        </div>

        {themeMigrationMissing && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-900">
            Run <code>supabase/migrations/023_admin_profile_theme_and_8h_session.sql</code> in Supabase SQL Editor to persist custom theme colors in DB.
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {(
              [
                { key: "bg_color", label: "Page Background" },
                { key: "card_bg_color", label: "Box / Card Color" },
                { key: "border_color", label: "Box Border Color" },
                { key: "heading_color", label: "Heading Text Color" },
                { key: "text_color", label: "Body Text Color" },
                { key: "muted_text_color", label: "Secondary Text Color" },
                { key: "accent_color", label: "Primary Accent Color" },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5"
              >
                <span className="block font-bold text-slate-700 text-[11px]">{item.label}</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={currentThemeModeStyle[item.key]}
                    onChange={(e) => updateThemeField(item.key, e.target.value)}
                    className="h-8 w-10 cursor-pointer rounded-lg border border-slate-200 p-0.5 bg-white shrink-0"
                  />
                  <input
                    type="text"
                    value={currentThemeModeStyle[item.key]}
                    onChange={(e) => updateThemeField(item.key, e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] font-bold"
                  />
                </div>
              </label>
            ))}

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700 text-[11px]">Base Text Size</span>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-900">
                  {currentThemeModeStyle.font_size_px}px
                </span>
              </div>
              <input
                type="range"
                min={11}
                max={20}
                value={currentThemeModeStyle.font_size_px}
                onChange={(e) => updateThemeField("font_size_px", Number(e.target.value))}
                className="w-full accent-[#14532D]"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700 text-[11px]">Box Corner Radius</span>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-900">
                  {currentThemeModeStyle.card_radius_px}px
                </span>
              </div>
              <input
                type="range"
                min={4}
                max={28}
                value={currentThemeModeStyle.card_radius_px}
                onChange={(e) => updateThemeField("card_radius_px", Number(e.target.value))}
                className="w-full accent-[#14532D]"
              />
            </div>
          </div>

          {/* Live Preview Box for Selected Mode */}
          <div
            className="rounded-2xl p-4 border flex flex-col justify-between gap-3"
            style={{
              backgroundColor: currentThemeModeStyle.bg_color,
              borderColor: currentThemeModeStyle.border_color,
              fontSize: `${currentThemeModeStyle.font_size_px}px`,
            }}
          >
            <div className="flex items-center justify-between">
              <span
                className="text-[10px] font-black uppercase tracking-wider"
                style={{ color: currentThemeModeStyle.muted_text_color }}
              >
                {themeTab === "dark" ? "🌙 Dark Mode Preview" : "☀️ Light Mode Preview"}
              </span>
              <button
                type="button"
                onClick={resetThemeModeDefaults}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-black border"
                style={{
                  backgroundColor: currentThemeModeStyle.card_bg_color,
                  borderColor: currentThemeModeStyle.border_color,
                  color: currentThemeModeStyle.text_color,
                }}
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            </div>

            <div
              className="p-3.5 border space-y-1.5 shadow-sm"
              style={{
                backgroundColor: currentThemeModeStyle.card_bg_color,
                borderColor: currentThemeModeStyle.border_color,
                borderRadius: `${currentThemeModeStyle.card_radius_px}px`,
              }}
            >
              <p
                className="font-black leading-tight"
                style={{ color: currentThemeModeStyle.heading_color }}
              >
                Me-Kisan OS Sample Box
              </p>
              <p
                className="font-medium leading-snug"
                style={{ color: currentThemeModeStyle.text_color }}
              >
                Live body text ({currentThemeModeStyle.font_size_px}px) inside your customized box.
              </p>
              <p
                className="text-[11px] font-semibold"
                style={{ color: currentThemeModeStyle.muted_text_color }}
              >
                Secondary / muted helper label preview
              </p>
              <span
                className="inline-block mt-1 rounded-lg px-3 py-1 text-[11px] font-black text-white"
                style={{ backgroundColor: currentThemeModeStyle.accent_color }}
              >
                Accent Action
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 6. API Keys Readiness */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
          <Key className="h-4 w-4 text-[#1B5E20]" />
          API Integrations & Key Health (Maps, SMS, Payment)
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { name: "Supabase DB & Auth", ok: apiKeyStatus.supabase },
            { name: "Razorpay Payment", ok: apiKeyStatus.razorpay },
            { name: "Maps (Carto / OSM)", ok: apiKeyStatus.maps },
            { name: "SMS / OTP Provider", ok: apiKeyStatus.sms },
          ].map((k) => (
            <div key={k.name} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="font-bold text-slate-700">{k.name}</p>
              <span
                className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-black ${
                  k.ok ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                }`}
              >
                {k.ok ? "CONFIGURED" : "SET IN ENV"}
              </span>
            </div>
          ))}
        </div>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="inline-flex items-center gap-2 rounded-xl bg-[#14532D] px-6 py-3 text-sm font-black text-white shadow-md hover:bg-[#1B5E20] disabled:opacity-50"
      >
        <Save className="h-4 w-4 text-[#FDD835]" />
        <span>{saving ? "Saving All App Settings..." : "Save All App & System Settings"}</span>
      </button>
    </form>
  );
}
