"use client";

import React, { useEffect, useState } from "react";
import {
  BadgeCheck,
  Building2,
  Camera,
  Clock,
  IdCard,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  Phone,
  Save,
  ShieldCheck,
  User,
  X,
} from "lucide-react";

export interface AdminProfileData {
  email: string;
  role: string;
  roleLabel: string;
  authMode: "supabase" | "passcode";
  employeeId: string;
  fullName: string;
  idPhotoUrl: string | null;
  phone: string;
  designation: string;
  department: string;
  assignedCity: string;
  allowedSections: string[];
  isActive: boolean;
  lastLoginAt: string | null;
  sessionIssuedAt: number;
  sessionExpiresAt: number;
  isSuperAdmin: boolean;
  migrationMissing?: boolean;
}

interface AdminProfileModalProps {
  open: boolean;
  onClose: () => void;
  profile: AdminProfileData | null;
  sessionCountdownText: string;
  onProfileSaved: () => Promise<void>;
  onLogout: () => Promise<void>;
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

async function compressPhotoDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file"));
      img.onload = () => {
        const maxSize = 360;
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result || ""));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export default function AdminProfileModal({
  open,
  onClose,
  profile,
  sessionCountdownText,
  onProfileSaved,
  onLogout,
  onNotify,
}: AdminProfileModalProps) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [designation, setDesignation] = useState("");
  const [department, setDepartment] = useState("");
  const [assignedCity, setAssignedCity] = useState("");
  const [idPhotoUrl, setIdPhotoUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.fullName || "");
    setPhone(profile.phone || "");
    setEmployeeId(profile.employeeId || "");
    setDesignation(profile.designation || "");
    setDepartment(profile.department || "");
    setAssignedCity(profile.assignedCity || "All Cities");
    setIdPhotoUrl(profile.idPhotoUrl || null);
  }, [profile, open]);

  if (!open || !profile) return null;

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await compressPhotoDataUrl(file);
      setIdPhotoUrl(dataUrl);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to process ID photo", "err");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          phone,
          idPhotoUrl,
          ...(profile.isSuperAdmin
            ? { employeeId, designation, department, assignedCity }
            : {}),
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        migrationMissing?: boolean;
      };
      if (!res.ok) throw new Error(json.error || "Failed to save profile");
      onNotify(
        json.migrationMissing
          ? "Saved basic profile. Run Migration 023 in Supabase for Employee ID & Photo persistence."
          : "Admin ID Card & Profile updated!"
      );
      await onProfileSaved();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Save failed", "err");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] border border-slate-200 bg-white dark:bg-[#112018] shadow-2xl"
      >
        {/* ID Card Top Banner */}
        <div className="bg-gradient-to-r from-[#0F2919] via-[#14532D] to-[#1B5E20] p-5 text-white relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Profile"
            className="absolute right-4 top-4 rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-4">
            <div className="relative h-20 w-20 shrink-0 rounded-2xl border-2 border-[#FDD835] bg-white/10 overflow-hidden flex items-center justify-center shadow-lg">
              {idPhotoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={idPhotoUrl}
                  alt={fullName || "Admin ID"}
                  className="h-full w-full object-cover"
                />
              ) : (
                <User className="h-9 w-9 text-[#FDD835]" />
              )}
              <label className="absolute bottom-0 inset-x-0 bg-black/65 py-0.5 text-center text-[9px] font-black text-[#FDD835] cursor-pointer hover:bg-black/80">
                <Camera className="inline h-2.5 w-2.5 mr-0.5" />
                Photo
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoUpload}
                />
              </label>
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-[#FDD835] px-2.5 py-0.5 text-[10px] font-black uppercase text-[#142815]">
                  {profile.employeeId}
                </span>
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-black uppercase text-emerald-100">
                  {profile.roleLabel}
                </span>
              </div>
              <h3 className="text-lg font-black truncate flex items-center gap-1.5">
                <span>{profile.fullName}</span>
                <BadgeCheck className="h-4 w-4 text-[#FDD835] shrink-0" />
              </h3>
              <p className="text-[11px] text-emerald-100/90 flex items-center gap-1.5 truncate">
                <Mail className="h-3 w-3 shrink-0" />
                <span className="truncate">{profile.email}</span>
              </p>
              <p className="text-[11px] font-bold text-[#FDD835] flex items-center gap-1.5">
                <Clock className="h-3 w-3 shrink-0" />
                <span>Auto-Logout in: {sessionCountdownText} (8h Policy)</span>
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4 text-xs">
          {profile.migrationMissing && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-900">
              Run <code>supabase/migrations/023_admin_profile_theme_and_8h_session.sql</code> in Supabase SQL Editor to store Employee ID &amp; ID Photo in DB.
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="font-bold text-slate-600 flex items-center gap-1">
                <IdCard className="h-3.5 w-3.5 text-[#1B5E20]" />
                Employee ID {!profile.isSuperAdmin && "(Assigned by Super Admin)"}
              </span>
              <input
                value={employeeId}
                readOnly={!profile.isSuperAdmin}
                onChange={(e) => setEmployeeId(e.target.value.toUpperCase())}
                className={`w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-black ${
                  !profile.isSuperAdmin ? "bg-slate-100 text-slate-500 cursor-not-allowed" : "bg-white"
                }`}
              />
            </label>

            <label className="space-y-1">
              <span className="font-bold text-slate-600 flex items-center gap-1">
                <User className="h-3.5 w-3.5 text-[#1B5E20]" />
                Full Name
              </span>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
              />
            </label>

            <label className="space-y-1">
              <span className="font-bold text-slate-600 flex items-center gap-1">
                <Phone className="h-3.5 w-3.5 text-[#1B5E20]" />
                Phone Number
              </span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 9876543210"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
              />
            </label>

            <label className="space-y-1">
              <span className="font-bold text-slate-600 flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5 text-[#1B5E20]" />
                Department {!profile.isSuperAdmin && "(Fixed)"}
              </span>
              <input
                value={department}
                readOnly={!profile.isSuperAdmin}
                onChange={(e) => setDepartment(e.target.value)}
                className={`w-full rounded-xl border border-slate-200 px-3 py-2 font-bold ${
                  !profile.isSuperAdmin ? "bg-slate-100 text-slate-500 cursor-not-allowed" : "bg-white"
                }`}
              />
            </label>

            <label className="space-y-1">
              <span className="font-bold text-slate-600 flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-[#1B5E20]" />
                Designation
              </span>
              <input
                value={designation}
                readOnly={!profile.isSuperAdmin}
                onChange={(e) => setDesignation(e.target.value)}
                className={`w-full rounded-xl border border-slate-200 px-3 py-2 font-bold ${
                  !profile.isSuperAdmin ? "bg-slate-100 text-slate-500 cursor-not-allowed" : "bg-white"
                }`}
              />
            </label>

            <label className="space-y-1">
              <span className="font-bold text-slate-600 flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-[#1B5E20]" />
                Assigned Territory / City
              </span>
              <input
                value={assignedCity}
                readOnly={!profile.isSuperAdmin}
                onChange={(e) => setAssignedCity(e.target.value)}
                className={`w-full rounded-xl border border-slate-200 px-3 py-2 font-bold ${
                  !profile.isSuperAdmin ? "bg-slate-100 text-slate-500 cursor-not-allowed" : "bg-white"
                }`}
              />
            </label>
          </div>

          {/* Role-Wise Access Summary */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
            <p className="font-black text-slate-700 text-[11px]">
              Assigned Role Permissions ({profile.roleLabel}):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {profile.allowedSections.map((sec) => (
                <span
                  key={sec}
                  className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-black uppercase text-emerald-900"
                >
                  {sec}
                </span>
              ))}
            </div>
            <p className="text-[10px] text-slate-500 pt-1">
              Session Started: {new Date(profile.sessionIssuedAt).toLocaleString("en-IN")} • Auto-Expires:{" "}
              {new Date(profile.sessionExpiresAt).toLocaleString("en-IN")}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#14532D] px-4 py-2.5 font-black text-white shadow-sm hover:bg-[#1B5E20] disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4 text-[#FDD835]" />}
              <span>{saving ? "Saving..." : "Save Profile & ID Photo"}</span>
            </button>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 font-black text-rose-700 hover:bg-rose-100"
            >
              <LogOut className="h-4 w-4" />
              <span>Logout</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
