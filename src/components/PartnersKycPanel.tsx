"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  ExternalLink,
  Search,
  ShieldX,
  Smartphone,
  Truck,
} from "lucide-react";
import type { DeliveryPartnerRow } from "./AdminTypes";

interface PartnersKycPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

export default function PartnersKycPanel({ onNotify }: PartnersKycPanelProps) {
  const [partners, setPartners] = useState<DeliveryPartnerRow[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "pending" | "verified" | "rejected">("all");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [limitDraft, setLimitDraft] = useState<Record<string, string>>({});

  const loadPartners = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/partners");
      const json = (await res.json()) as {
        partners?: DeliveryPartnerRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load partners");
      setPartners(json.partners ?? []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Load failed", "err");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPartners();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const act = async (
    partnerId: string,
    action: "approve_kyc" | "reject_kyc" | "update_cod_limit" | "reset_device" | "issue_penalty",
    extra?: { codCashLimit?: number; penaltyAmount?: number; penaltyReason?: string }
  ) => {
    setBusyId(partnerId);
    try {
      const res = await fetch("/api/admin/partners", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partnerId, action, ...extra }),
      });
      const json = (await res.json()) as { partner?: DeliveryPartnerRow; error?: string };
      if (!res.ok || !json.partner) throw new Error(json.error || "Action failed");
      setPartners((prev) => prev.map((p) => (p.id === partnerId ? json.partner! : p)));
      onNotify(`Partner action '${action}' completed.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Action failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  const q = search.trim().toLowerCase();
  const filtered = partners.filter((p) => {
    const kyc = (p.kyc_status || "pending").toLowerCase();
    if (filter === "pending" && !["pending", "submitted"].includes(kyc)) return false;
    if (filter === "verified" && kyc !== "verified") return false;
    if (filter === "rejected" && kyc !== "rejected") return false;
    if (!q) return true;
    return (
      p.full_name.toLowerCase().includes(q) ||
      p.phone.includes(q) ||
      p.vehicle_number.toLowerCase().includes(q) ||
      p.village.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(["all", "pending", "verified", "rejected"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-xl px-3.5 py-2 text-xs font-extrabold capitalize ${
                filter === f
                  ? "bg-[#14532D] text-white"
                  : "border border-slate-200 bg-white text-slate-700"
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search rider, phone, vehicle..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs font-semibold"
          />
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-500">
          Loading delivery partners...
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((p) => {
            const kyc = (p.kyc_status || "pending").toLowerCase();
            const docLinks = [
              { label: "Aadhaar Front", url: p.aadhaar_front_url },
              { label: "Aadhaar Back", url: p.aadhaar_back_url },
              { label: "Live Selfie", url: p.selfie_url },
              { label: "PAN", url: p.pan_url },
              { label: "Driving License", url: p.dl_url },
            ].filter((d) => Boolean(d.url));

            return (
              <div
                key={p.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Truck className="h-4 w-4 text-[#1B5E20]" />
                      <h3 className="text-sm font-black text-slate-900">{p.full_name}</h3>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                          kyc === "verified"
                            ? "bg-emerald-100 text-emerald-800"
                            : kyc === "rejected"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        KYC: {kyc}
                      </span>
                      {p.is_online && (
                        <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-black text-white">
                          ONLINE
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-slate-600 mt-0.5">
                      {p.phone} • {p.vehicle_type.toUpperCase()} ({p.vehicle_number}) • {p.village},{" "}
                      {p.district}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Deliveries: {p.completed_deliveries ?? 0} • Cancels: {p.cancel_count ?? 0} •
                      Warnings: {p.penalty_warnings ?? 0} • COD Cash Held:{" "}
                      <strong className="text-slate-900">
                        ₹{p.pending_cod_cash ?? 0} / ₹{p.cod_cash_limit ?? 2500}
                      </strong>
                    </p>
                    {(p.bank_name || p.upi_id) && (
                      <p className="text-[11px] text-slate-500">
                        Payout: {p.bank_account_holder || "-"} • {p.bank_name || "-"} (
                        {p.bank_ifsc || "-"}) • UPI: {p.upi_id || "-"}
                      </p>
                    )}
                  </div>

                  {/* KYC Actions */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => void act(p.id, "approve_kyc")}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#1B5E20] px-3 py-1.5 text-xs font-extrabold text-white disabled:opacity-50"
                    >
                      <BadgeCheck className="h-3.5 w-3.5" />
                      <span>Approve KYC</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => void act(p.id, "reject_kyc")}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-extrabold text-rose-700 disabled:opacity-50"
                    >
                      <ShieldX className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>

                {/* KYC Documents Row */}
                {docLinks.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {docLinks.map((d) => (
                      <a
                        key={d.label}
                        href={d.url!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-50"
                      >
                        <span>{d.label}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ))}
                  </div>
                )}

                {/* COD Limit & Device Lock Tools */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={500}
                      max={50000}
                      value={limitDraft[p.id] ?? String(p.cod_cash_limit ?? 2500)}
                      onChange={(e) =>
                        setLimitDraft((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                      className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold"
                    />
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() =>
                        void act(p.id, "update_cod_limit", {
                          codCashLimit: Number(limitDraft[p.id] ?? p.cod_cash_limit ?? 2500),
                        })
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-extrabold text-slate-700 hover:bg-slate-100"
                    >
                      Set COD Limit
                    </button>
                  </div>

                  {p.primary_device_id && (
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => void act(p.id, "reset_device")}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-900"
                    >
                      <Smartphone className="h-3 w-3" />
                      <span>Reset Device Lock</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => {
                      const reason = window.prompt("Enter policy warning / penalty reason:");
                      if (!reason) return;
                      void act(p.id, "issue_penalty", { penaltyAmount: 50, penaltyReason: reason });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-extrabold text-rose-700"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    <span>Issue Warning</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
