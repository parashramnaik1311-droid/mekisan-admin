"use client";

import React, { useEffect, useState } from "react";
import { History, Plus, ShieldAlert, ShieldCheck } from "lucide-react";
import { ROLE_LABELS, ROLE_PERMISSIONS, type AdminRole } from "@/lib/rbac";
import type { FraudAlertRow } from "./AdminTypes";

interface RbacAuditPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

interface StaffRow {
  id: string;
  email: string;
  full_name: string;
  role: AdminRole;
  assigned_city: string;
  is_active: boolean;
}

interface AuditLogRow {
  id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  ip_address?: string | null;
  created_at: string;
}

interface StrikeHistoryRow {
  id: string;
  target_type: string;
  target_id: string;
  strike_number: number;
  action_taken: string;
  reason: string;
  blocked_until?: string | null;
  issued_by?: string | null;
  created_at: string;
}

export default function RbacAuditPanel({ onNotify }: RbacAuditPanelProps) {
  const [subTab, setSubTab] = useState<"roles" | "audit" | "fraud">("roles");
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [alerts, setAlerts] = useState<FraudAlertRow[]>([]);
  const [strikes, setStrikes] = useState<StrikeHistoryRow[]>([]);

  const [sEmail, setSEmail] = useState("");
  const [sName, setSName] = useState("");
  const [sRole, setSRole] = useState<AdminRole>("city_manager");
  const [sCity, setSCity] = useState("All Cities");

  const loadAll = async () => {
    try {
      const [rbacRes, secRes, strikesRes] = await Promise.all([
        fetch("/api/admin/rbac"),
        fetch("/api/admin/security"),
        fetch("/api/admin/strikes"),
      ]);
      const rbacJson = (await rbacRes.json()) as {
        migrationMissing?: boolean;
        staff?: StaffRow[];
        auditLogs?: AuditLogRow[];
        error?: string;
      };
      if (rbacRes.ok) {
        setMigrationMissing(Boolean(rbacJson.migrationMissing));
        setStaff(rbacJson.staff ?? []);
        setLogs(rbacJson.auditLogs ?? []);
      }
      if (secRes.ok) {
        const secJson = (await secRes.json()) as { alerts?: FraudAlertRow[] };
        setAlerts(secJson.alerts ?? []);
      }
      if (strikesRes.ok) {
        const stJson = (await strikesRes.json()) as { strikes?: StrikeHistoryRow[] };
        setStrikes(stJson.strikes ?? []);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Load failed", "err");
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/admin/rbac", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: sEmail,
          full_name: sName,
          role: sRole,
          assigned_city: sCity,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Save failed");
      setSEmail("");
      setSName("");
      onNotify("Staff role saved!");
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "err");
    }
  };

  return (
    <div className="space-y-4">
      {migrationMissing && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900">
          Run <code>supabase/migrations/018_admin_control_center.sql</code> in Supabase SQL Editor to persist Staff Roles & Audit Logs.
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab("roles")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
            subTab === "roles"
              ? "bg-[#14532D] text-white"
              : "border border-slate-200 bg-white text-slate-700"
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Roles & Permissions (RBAC)</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("audit")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
            subTab === "audit"
              ? "bg-[#14532D] text-white"
              : "border border-slate-200 bg-white text-slate-700"
          }`}
        >
          <History className="h-4 w-4" />
          <span>Activity / Audit Logs ({logs.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("fraud")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
            subTab === "fraud"
              ? "bg-[#14532D] text-white"
              : "border border-slate-200 bg-white text-slate-700"
          }`}
        >
          <ShieldAlert className="h-4 w-4" />
          <span>Anti-Fraud Alerts ({alerts.length})</span>
        </button>
      </div>

      {subTab === "roles" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <form onSubmit={addStaff} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
            <h3 className="text-sm font-black text-slate-900">Assign Staff Admin Role</h3>
            <input
              required
              type="email"
              placeholder="Staff Supabase Email"
              value={sEmail}
              onChange={(e) => setSEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Full Name"
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 font-semibold"
              />
              <select
                value={sRole}
                onChange={(e) => setSRole(e.target.value as AdminRole)}
                className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
              >
                <option value="super_admin">Super Admin</option>
                <option value="city_manager">City Manager</option>
                <option value="support_agent">Support Agent</option>
                <option value="finance">Finance</option>
                <option value="marketing">Marketing</option>
              </select>
            </div>
            <input
              placeholder="Assigned City / District"
              value={sCity}
              onChange={(e) => setSCity(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
            />
            <button type="submit" className="w-full rounded-xl bg-[#14532D] py-2.5 font-black text-white flex items-center justify-center gap-1">
              <Plus className="h-4 w-4" /> Save Staff Member
            </button>

            <div className="pt-2 border-t border-slate-100 space-y-1">
              <p className="font-black text-slate-700">Role Permissions Matrix:</p>
              {(Object.keys(ROLE_PERMISSIONS) as AdminRole[]).map((r) => (
                <p key={r} className="text-[11px] text-slate-600">
                  <strong>{ROLE_LABELS[r]}:</strong> {ROLE_PERMISSIONS[r].join(", ")}
                </p>
              ))}
            </div>
          </form>

          <div className="space-y-2">
            {staff.map((st) => (
              <div key={st.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-black text-slate-900">
                    {st.full_name} ({ROLE_LABELS[st.role] || st.role})
                  </p>
                  <p className="text-slate-500">
                    {st.email} • {st.assigned_city}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch("/api/admin/rbac", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ id: st.id, is_active: !st.is_active }),
                    });
                    await loadAll();
                  }}
                  className={`rounded-lg px-2.5 py-1 font-extrabold ${
                    st.is_active ? "bg-emerald-600 text-white" : "bg-rose-100 text-rose-700"
                  }`}
                >
                  {st.is_active ? "ACTIVE" : "DISABLED"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "audit" && (
        <div className="space-y-2">
          {logs.map((lg) => (
            <div key={lg.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-black text-slate-800">
                  {lg.action}
                </span>{" "}
                <span className="font-bold text-slate-900">
                  {lg.actor_email} ({lg.actor_role})
                </span>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Entity: {lg.entity_type} {lg.entity_id ? `• ${lg.entity_id}` : ""} • IP: {lg.ip_address || "-"}
                </p>
              </div>
              <span className="text-[11px] text-slate-400 font-mono">
                {new Date(lg.created_at).toLocaleString("en-IN")}
              </span>
            </div>
          ))}
        </div>
      )}

      {subTab === "fraud" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-bold text-amber-950">
            3-Strike Progressive Enforcement Policy: Strike 1 = Warning + 1 Day Block • Strike 2 = Warning + 7 Days Block • Strike 3 = Lifetime Block (across Partners, Vendors & Buyers).
          </div>

          {strikes.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-black text-slate-800">
                Issued 3-Strike Suspensions ({strikes.length})
              </p>
              {strikes.map((st) => (
                <div
                  key={st.id}
                  className="rounded-2xl border border-rose-200 bg-rose-50/50 p-3.5 text-xs flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <span className="rounded-full bg-rose-700 px-2 py-0.5 text-[10px] font-black uppercase text-white">
                      {st.target_type} • Strike {st.strike_number}/3
                    </span>{" "}
                    <span className="font-black text-slate-900">{st.action_taken}</span>
                    <p className="text-slate-700 mt-0.5">{st.reason}</p>
                    <p className="text-[11px] text-slate-500">
                      ID: {st.target_id} • By: {st.issued_by || "Admin"}
                      {st.blocked_until
                        ? ` • Until: ${new Date(st.blocked_until).toLocaleString("en-IN")}`
                        : ""}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono text-slate-500">
                    {new Date(st.created_at).toLocaleString("en-IN")}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2.5">
            {alerts.map((al) => (
              <div key={al.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-black text-rose-700 uppercase">
                    [{al.severity}] {al.alert_type}
                  </span>
                  <select
                    value={al.status}
                    onChange={async (e) => {
                      await fetch("/api/admin/security", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ target: "fraud_alert", id: al.id, status: e.target.value }),
                      });
                      await loadAll();
                    }}
                    className="rounded-lg border border-slate-200 px-2 py-1 font-bold"
                  >
                    <option value="open">open</option>
                    <option value="reviewed">reviewed</option>
                    <option value="dismissed">dismissed</option>
                    <option value="confirmed_fraud">confirmed_fraud</option>
                  </select>
                </div>
                <p className="text-slate-700 font-medium">{al.details}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
