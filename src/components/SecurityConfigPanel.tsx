"use client";

import React, { useEffect, useState } from "react";
import { Save, ShieldAlert, Sliders } from "lucide-react";
import type { FraudAlertRow, PlatformConfigRow } from "./AdminTypes";

interface SecurityConfigPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

const DEFAULT_CFG: PlatformConfigRow = {
  config_key: "default",
  platform_fee: 5,
  default_commission_percentage: 5,
  base_delivery_fee: 20,
  per_km_delivery_fee: 25,
  partner_delivery_share_pct: 75,
  company_delivery_share_pct: 25,
  buyer_cancellation_fee: 30,
  seller_rejection_penalty: 50,
  partner_cancel_penalty: 50,
  default_cod_limit: 2500,
};

export default function SecurityConfigPanel({ onNotify }: SecurityConfigPanelProps) {
  const [alerts, setAlerts] = useState<FraudAlertRow[]>([]);
  const [cfg, setCfg] = useState<PlatformConfigRow>(DEFAULT_CFG);
  const [loading, setLoading] = useState(true);
  const [savingCfg, setSavingCfg] = useState(false);

  const loadSecurity = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/security");
      const json = (await res.json()) as {
        alerts?: FraudAlertRow[];
        platformConfig?: PlatformConfigRow | null;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load security & config");
      setAlerts(json.alerts ?? []);
      if (json.platformConfig) {
        setCfg(json.platformConfig);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Load failed", "err");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSecurity();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateAlertStatus = async (
    id: string,
    status: "open" | "reviewed" | "dismissed" | "confirmed_fraud"
  ) => {
    try {
      const res = await fetch("/api/admin/security", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: "fraud_alert", id, status }),
      });
      const json = (await res.json()) as { alert?: FraudAlertRow; error?: string };
      if (!res.ok || !json.alert) throw new Error(json.error || "Update failed");
      setAlerts((prev) => prev.map((a) => (a.id === id ? json.alert! : a)));
      onNotify("Fraud alert status updated.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Update failed", "err");
    }
  };

  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCfg(true);
    try {
      const res = await fetch("/api/admin/security", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: "platform_config", ...cfg }),
      });
      const json = (await res.json()) as { platformConfig?: PlatformConfigRow; error?: string };
      if (!res.ok || !json.platformConfig) throw new Error(json.error || "Config save failed");
      setCfg(json.platformConfig);
      onNotify("Live Platform Fees & Anti-Fraud Penalties saved across all apps!");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Save failed", "err");
    } finally {
      setSavingCfg(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-500">
        Loading anti-fraud telemetry & billing config...
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* Anti-Fraud Alerts Column */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-rose-600" />
          <h3 className="text-sm font-black text-slate-900">
            Anti-Fraud & Collusion Alerts ({alerts.length})
          </h3>
        </div>

        {alerts.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-4 text-xs font-bold text-slate-500">
            No anti-fraud collusion alerts logged yet.
          </p>
        ) : (
          <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
            {alerts.map((al) => (
              <div
                key={al.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-black uppercase text-rose-700">
                      {al.severity}
                    </span>
                    <span className="font-black text-slate-900">{al.alert_type}</span>
                  </div>
                  <select
                    value={al.status}
                    onChange={(e) =>
                      void updateAlertStatus(
                        al.id,
                        e.target.value as "open" | "reviewed" | "dismissed" | "confirmed_fraud"
                      )
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold"
                  >
                    <option value="open">open</option>
                    <option value="reviewed">reviewed</option>
                    <option value="dismissed">dismissed</option>
                    <option value="confirmed_fraud">confirmed_fraud</option>
                  </select>
                </div>
                <p className="font-medium text-slate-700">{al.details}</p>
                {al.gps_distance_m !== null && al.gps_distance_m !== undefined && (
                  <p className="text-[11px] font-bold text-amber-800">
                    GPS Proximity: {Math.round(al.gps_distance_m)}m
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Platform Billing & Penalty Rules Editor */}
      <form
        onSubmit={saveConfig}
        className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <Sliders className="h-5 w-5 text-[#1B5E20]" />
          <h3 className="text-sm font-black text-slate-900">
            Platform Fees, Delivery Share & Policy Penalties
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          {(
            [
              ["platform_fee", "Platform Fee (₹)"],
              ["default_commission_percentage", "Seller Commission (%)"],
              ["base_delivery_fee", "Base Delivery Fee (₹)"],
              ["per_km_delivery_fee", "Per-KM Delivery Fee (₹)"],
              ["partner_delivery_share_pct", "Partner Delivery Share (%)"],
              ["company_delivery_share_pct", "Company Delivery Share (%)"],
              ["buyer_cancellation_fee", "Buyer Cancellation Fee (₹)"],
              ["seller_rejection_penalty", "Seller Rejection Penalty (₹)"],
              ["partner_cancel_penalty", "Partner Cancel Penalty (₹)"],
              ["default_cod_limit", "Default Partner COD Limit (₹)"],
            ] as const
          ).map(([field, label]) => (
            <label key={field} className="space-y-1">
              <span className="font-extrabold text-slate-700">{label}</span>
              <input
                type="number"
                step="0.01"
                value={cfg[field]}
                onChange={(e) =>
                  setCfg((prev) => ({ ...prev, [field]: Number(e.target.value) }))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-black"
              />
            </label>
          ))}
        </div>

        <button
          type="submit"
          disabled={savingCfg}
          className="w-full min-h-[46px] rounded-xl bg-[#14532D] py-2.5 text-sm font-black text-white shadow-sm hover:bg-[#1B5E20] disabled:opacity-60 flex items-center justify-center gap-2"
        >
          <Save className="h-4 w-4 text-[#FDD835]" />
          <span>{savingCfg ? "Saving Config..." : "Save Live Platform Rules"}</span>
        </button>
      </form>
    </div>
  );
}
