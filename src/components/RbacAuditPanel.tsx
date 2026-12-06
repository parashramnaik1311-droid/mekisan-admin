"use client";

import React, { useEffect, useState } from "react";
import { Camera, History, IdCard, Loader2, Plus, ShieldAlert, ShieldCheck, User } from "lucide-react";
import { uploadOptimizedImage } from "@/lib/imageOptimizer";
import { ROLE_LABELS, ROLE_PERMISSIONS, type AdminRole, type AdminSectionId } from "@/lib/rbac";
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
  employee_id?: string | null;
  phone?: string | null;
  designation?: string | null;
  department?: string | null;
  id_photo_url?: string | null;
  custom_permissions?: string[] | null;
  last_login_at?: string | null;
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
  const [sEmpId, setSEmpId] = useState("");
  const [sPhone, setSPhone] = useState("");
  const [sDesignation, setSDesignation] = useState("Operations Manager");
  const [sDepartment, setSDepartment] = useState("Operations");
  const [sPhotoUrl, setSPhotoUrl] = useState<string | null>(null);
  const [sCustomPerms, setSCustomPerms] = useState<AdminSectionId[]>(ROLE_PERMISSIONS.city_manager);
  const [useCustomPerms, setUseCustomPerms] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(true);
  const [profileMigMissing, setProfileMigMissing] = useState(false);

  const loadAll = async () => {
    try {
      const [rbacRes, secRes, strikesRes] = await Promise.all([
        fetch("/api/admin/rbac"),
        fetch("/api/admin/security"),
        fetch("/api/admin/strikes"),
      ]);
      const rbacJson = (await rbacRes.json()) as {
        migrationMissing?: boolean;
        profileMigrationMissing?: boolean;
        isSuperAdmin?: boolean;
        staff?: StaffRow[];
        auditLogs?: AuditLogRow[];
        error?: string;
      };
      if (rbacRes.ok) {
        setMigrationMissing(Boolean(rbacJson.migrationMissing));
        setProfileMigMissing(Boolean(rbacJson.profileMigrationMissing));
        if (typeof rbacJson.isSuperAdmin === "boolean") setIsSuperAdmin(rbacJson.isSuperAdmin);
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

  const [uploadingStaffPhoto, setUploadingStaffPhoto] = useState(false);

  const handleStaffPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingStaffPhoto(true);
    try {
      const res = await uploadOptimizedImage({
        file,
        bucketName: "avatars",
        folderPath: "admin-avatars/staff",
        category: "avatar",
        oldImageUrl: sPhotoUrl,
      });
      setSPhotoUrl(res.publicUrl);
      onNotify(`Staff ID photo optimized (${Math.max(1, Math.round(res.sizeBytes / 1024))} KB) & uploaded!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to upload staff photo. Please retry.", "err");
    } finally {
      setUploadingStaffPhoto(false);
    }
  };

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
          employee_id: sEmpId.trim() || undefined,
          phone: sPhone.trim(),
          designation: sDesignation.trim(),
          department: sDepartment.trim(),
          id_photo_url: sPhotoUrl,
          custom_permissions: useCustomPerms ? sCustomPerms : null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Save failed");
      setSEmail("");
      setSName("");
      setSEmpId("");
      setSPhone("");
      setSPhotoUrl(null);
      onNotify("Staff Employee Profile & Role saved!");
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "err");
    }
  };

  return (
    <div className="space-y-4">
      {(migrationMissing || profileMigMissing) && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900">
          Run{" "}
          <code>
            {migrationMissing
              ? "supabase/migrations/018_admin_control_center.sql"
              : "supabase/migrations/023_admin_profile_theme_and_8h_session.sql"}
          </code>{" "}
          in Supabase SQL Editor to persist Staff Employee IDs, ID Photos &amp; Custom Role Access.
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
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                <IdCard className="h-4 w-4 text-[#1B5E20]" />
                Assign Admin Staff Profile &amp; Role (Super Admin)
              </h3>
              {!isSuperAdmin && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-900">
                  Super Admin Only
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              <div className="relative h-14 w-14 shrink-0 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center">
                {sPhotoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={sPhotoUrl} alt="Staff ID" className="h-full w-full object-cover" />
                ) : (
                  <User className="h-6 w-6 text-slate-400" />
                )}
              </div>
              <div className="flex-1 space-y-1">
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-extrabold text-[#14532D] cursor-pointer hover:bg-emerald-100">
                  {uploadingStaffPhoto ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {uploadingStaffPhoto
                      ? "Optimizing & Uploading..."
                      : sPhotoUrl
                      ? "Change ID Photo"
                      : "Upload Staff ID Photo"}
                  </span>
                  <input type="file" accept="image/*" disabled={uploadingStaffPhoto} className="hidden" onChange={handleStaffPhoto} />
                </label>
                <p className="text-[10px] text-slate-400">
                  Displayed on Staff Admin ID Card &amp; Header Profile (auto-logout every 8 hours).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                required
                type="email"
                placeholder="Staff Email *"
                value={sEmail}
                onChange={(e) => setSEmail(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 font-semibold"
              />
              <input
                placeholder="Employee ID (e.g. MK-EMP-101)"
                value={sEmpId}
                onChange={(e) => setSEmpId(e.target.value.toUpperCase())}
                className="rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Full Name *"
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 font-semibold"
              />
              <select
                value={sRole}
                onChange={(e) => {
                  const nextRole = e.target.value as AdminRole;
                  setSRole(nextRole);
                  if (!useCustomPerms) {
                    setSCustomPerms(ROLE_PERMISSIONS[nextRole] || ["dashboard"]);
                  }
                }}
                className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
              >
                <option value="super_admin">Super Admin</option>
                <option value="city_manager">City Manager</option>
                <option value="support_agent">Support Agent</option>
                <option value="finance">Finance</option>
                <option value="marketing">Marketing</option>
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <input
                placeholder="Phone"
                value={sPhone}
                onChange={(e) => setSPhone(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 font-semibold"
              />
              <input
                placeholder="Designation"
                value={sDesignation}
                onChange={(e) => setSDesignation(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 font-semibold"
              />
              <input
                placeholder="Assigned City"
                value={sCity}
                onChange={(e) => setSCity(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 font-semibold"
              />
            </div>

            {/* Role-wise Custom Module Checkboxes */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <label className="flex items-center gap-2 font-extrabold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useCustomPerms}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseCustomPerms(checked);
                    if (checked) {
                      setSCustomPerms(ROLE_PERMISSIONS[sRole] || ["dashboard"]);
                    }
                  }}
                  className="accent-[#14532D]"
                />
                <span>Customize Role-Wise Module Access for This Employee</span>
              </label>

              {useCustomPerms && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {ROLE_PERMISSIONS.super_admin.map((sec) => {
                    const checked = sCustomPerms.includes(sec);
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          setSCustomPerms((prev) =>
                            prev.includes(sec) ? prev.filter((p) => p !== sec) : [...prev, sec]
                          );
                        }}
                        className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase border ${
                          checked
                            ? "border-[#14532D] bg-[#14532D] text-[#FDD835]"
                            : "border-slate-200 bg-white text-slate-600"
                        }`}
                      >
                        {sec}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={!isSuperAdmin}
              className="w-full rounded-xl bg-[#14532D] py-2.5 font-black text-white flex items-center justify-center gap-1 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Assign Staff Profile &amp; Role Access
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

          <div className="space-y-2.5">
            {staff.map((st) => (
              <div key={st.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 flex items-start justify-between gap-3 text-xs">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center">
                    {st.id_photo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={st.id_photo_url} alt={st.full_name} className="h-full w-full object-cover" />
                    ) : (
                      <User className="h-5 w-5 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {st.employee_id && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-black text-emerald-900">
                          {st.employee_id}
                        </span>
                      )}
                      <p className="font-black text-slate-900">
                        {st.full_name} ({ROLE_LABELS[st.role] || st.role})
                      </p>
                    </div>
                    <p className="text-slate-500 truncate">
                      {st.email} {st.phone ? `• ${st.phone}` : ""} • {st.assigned_city}
                    </p>
                    {Array.isArray(st.custom_permissions) && st.custom_permissions.length > 0 && (
                      <p className="text-[10px] font-bold text-indigo-700">
                        Custom Access: {st.custom_permissions.join(", ")}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={!isSuperAdmin}
                    onClick={async () => {
                      const res = await fetch("/api/admin/rbac", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ id: st.id, is_active: !st.is_active }),
                      });
                      if (!res.ok) {
                        const j = (await res.json()) as { error?: string };
                        onNotify(j.error || "Update failed", "err");
                      }
                      await loadAll();
                    }}
                    className={`rounded-lg px-2.5 py-1 font-extrabold disabled:opacity-50 ${
                      st.is_active ? "bg-emerald-600 text-white" : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {st.is_active ? "ACTIVE" : "DISABLED"}
                  </button>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setSEmail(st.email);
                        setSName(st.full_name);
                        setSRole(st.role);
                        setSCity(st.assigned_city || "All Cities");
                        setSEmpId(st.employee_id || "");
                        setSPhone(st.phone || "");
                        setSDesignation(st.designation || "Admin Staff");
                        setSDepartment(st.department || "Operations");
                        setSPhotoUrl(st.id_photo_url || null);
                        if (Array.isArray(st.custom_permissions) && st.custom_permissions.length > 0) {
                          setUseCustomPerms(true);
                          setSCustomPerms(st.custom_permissions as AdminSectionId[]);
                        } else {
                          setUseCustomPerms(false);
                          setSCustomPerms(ROLE_PERMISSIONS[st.role] || ["dashboard"]);
                        }
                      }}
                      className="rounded-lg border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                    >
                      Edit
                    </button>
                  )}
                </div>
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
