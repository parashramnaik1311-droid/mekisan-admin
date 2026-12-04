"use client";

import React, { useEffect, useState } from "react";
import { Key, Save, Settings } from "lucide-react";

interface SystemSettingsPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

export default function SystemSettingsPanel({ onNotify }: SystemSettingsPanelProps) {
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [apiKeyStatus, setApiKeyStatus] = useState({
    supabase: false,
    razorpay: false,
    maps: false,
    sms: false,
  });

  const [settings, setSettings] = useState({
    min_android_version: "1.0.0",
    latest_android_version: "1.2.0",
    min_ios_version: "1.0.0",
    latest_ios_version: "1.2.0",
    force_update: false,
    maintenance_mode: false,
    maintenance_message: "Scheduled maintenance in progress.",
    gst_percentage: 5,
    currency_code: "INR",
    currency_symbol: "₹",
    supported_languages: ["en", "mr", "hi"],
    notification_templates: {
      order_confirmed: "Your Me-Kisan OS order {{code}} is confirmed!",
      rider_assigned: "Partner {{rider}} is on the way.",
      order_delivered: "Order {{code}} delivered safely.",
    },
    terms_text: "",
    privacy_policy_text: "",
    faqs: [{ q: "Return policy duration?", a: "7 days with photo proof." }],
    integration_providers: {
      maps_provider: "Carto + OpenStreetMap",
      sms_provider: "Supabase OTP / MSG91",
      payment_gateway: "Razorpay Live",
    },
  });

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/admin/settings");
        const json = (await res.json()) as {
          migrationMissing?: boolean;
          settings?: typeof settings;
          apiKeyStatus?: typeof apiKeyStatus;
          error?: string;
        };
        if (!res.ok) throw new Error(json.error || "Load failed");
        setMigrationMissing(Boolean(json.migrationMissing));
        if (json.settings) setSettings(json.settings);
        if (json.apiKeyStatus) setApiKeyStatus(json.apiKeyStatus);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : "Load failed", "err");
      }
    };
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Save failed");
      onNotify("App & System Settings saved cleanly!");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Save failed", "err");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-5 text-xs">
      {migrationMissing && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 font-bold text-amber-900">
          Run <code>supabase/migrations/018_admin_control_center.sql</code> in Supabase SQL Editor to persist App Version, Templates & Legal Policies.
        </div>
      )}

      {/* App Version Control & Force Update */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
          <Settings className="h-4 w-4 text-[#1B5E20]" />
          App Version Control, Force Update & Maintenance
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Min Android Version</span>
            <input
              value={settings.min_android_version}
              onChange={(e) => setSettings((s) => ({ ...s, min_android_version: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Latest Android</span>
            <input
              value={settings.latest_android_version}
              onChange={(e) => setSettings((s) => ({ ...s, latest_android_version: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Min iOS Version</span>
            <input
              value={settings.min_ios_version}
              onChange={(e) => setSettings((s) => ({ ...s, min_ios_version: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Latest iOS</span>
            <input
              value={settings.latest_ios_version}
              onChange={(e) => setSettings((s) => ({ ...s, latest_ios_version: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-5 pt-1">
          <label className="flex items-center gap-2 font-black text-rose-700">
            <input
              type="checkbox"
              checked={settings.force_update}
              onChange={(e) => setSettings((s) => ({ ...s, force_update: e.target.checked }))}
            />
            <span>Force Update Mandatory</span>
          </label>
          <label className="flex items-center gap-2 font-black text-amber-800">
            <input
              type="checkbox"
              checked={settings.maintenance_mode}
              onChange={(e) => setSettings((s) => ({ ...s, maintenance_mode: e.target.checked }))}
            />
            <span>Enable Maintenance Mode</span>
          </label>
        </div>
      </div>

      {/* Tax, Currency, Languages */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h3 className="text-sm font-black text-slate-900">Tax (GST), Currency & Languages</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="space-y-1">
            <span className="font-bold text-slate-600">GST %</span>
            <input
              type="number"
              step="0.5"
              value={settings.gst_percentage}
              onChange={(e) => setSettings((s) => ({ ...s, gst_percentage: Number(e.target.value) }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Currency</span>
            <input
              value={settings.currency_code}
              onChange={(e) => setSettings((s) => ({ ...s, currency_code: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="font-bold text-slate-600">Languages (comma-separated)</span>
            <input
              value={(settings.supported_languages || []).join(",")}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  supported_languages: e.target.value.split(",").map((v) => v.trim()).filter(Boolean),
                }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </label>
        </div>
      </div>

      {/* Notification Templates & Terms/Privacy */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-black text-slate-900">Notification Templates</h3>
          <label className="block space-y-1">
            <span className="font-bold text-slate-600">Order Confirmed</span>
            <input
              value={settings.notification_templates.order_confirmed}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  notification_templates: { ...s.notification_templates, order_confirmed: e.target.value },
                }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-bold text-slate-600">Rider Assigned</span>
            <input
              value={settings.notification_templates.rider_assigned}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  notification_templates: { ...s.notification_templates, rider_assigned: e.target.value },
                }))
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-bold text-slate-600">Order Delivered</span>
            <input
              value={settings.notification_templates.order_delivered}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  notification_templates: { ...s.notification_templates, order_delivered: e.target.value },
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
            value={settings.terms_text}
            onChange={(e) => setSettings((s) => ({ ...s, terms_text: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
          />
          <textarea
            rows={2}
            placeholder="Privacy Policy..."
            value={settings.privacy_policy_text}
            onChange={(e) => setSettings((s) => ({ ...s, privacy_policy_text: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
          />
          <textarea
            rows={2}
            placeholder="Primary FAQ Answer..."
            value={settings.faqs?.[0]?.a || ""}
            onChange={(e) =>
              setSettings((s) => ({
                ...s,
                faqs: [{ q: s.faqs?.[0]?.q || "Return policy?", a: e.target.value }],
              }))
            }
            className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
          />
        </div>
      </div>

      {/* API Keys Readiness (Maps, SMS, Payment) */}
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
        className="inline-flex items-center gap-2 rounded-xl bg-[#14532D] px-6 py-3 text-sm font-black text-white shadow-md"
      >
        <Save className="h-4 w-4 text-[#FDD835]" />
        <span>{saving ? "Saving Settings..." : "Save App & System Settings"}</span>
      </button>
    </form>
  );
}
