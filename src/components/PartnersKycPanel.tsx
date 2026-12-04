"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  ExternalLink,
  Eye,
  Gift,
  MapPin,
  Search,
  ShieldX,
  Smartphone,
  Truck,
} from "lucide-react";
import type { DeliveryPartnerRow } from "./AdminTypes";
import StrikeControlBar from "./StrikeControlBar";
import KycDocVerifierModal from "./KycDocVerifierModal";

interface PartnersKycPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

export default function PartnersKycPanel({ onNotify }: PartnersKycPanelProps) {
  const [partners, setPartners] = useState<DeliveryPartnerRow[]>([]);
  const [unassignedOrders, setUnassignedOrders] = useState<
    Array<{ id: string; order_code: string; farmer_name: string; village: string; total_amount: number }>
  >([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "pending" | "verified" | "rejected">("all");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [limitDraft, setLimitDraft] = useState<Record<string, string>>({});
  const [assignDraft, setAssignDraft] = useState<Record<string, string>>({});
  const [verifyPartnerTarget, setVerifyPartnerTarget] = useState<DeliveryPartnerRow | null>(null);

  const loadPartners = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/partners");
      const json = (await res.json()) as {
        partners?: DeliveryPartnerRow[];
        unassignedOrders?: Array<{
          id: string;
          order_code: string;
          farmer_name: string;
          village: string;
          total_amount: number;
        }>;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load partners");
      setPartners(json.partners ?? []);
      setUnassignedOrders(json.unassignedOrders ?? []);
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
    action:
      | "approve_kyc"
      | "reject_kyc"
      | "toggle_online"
      | "update_cod_limit"
      | "reset_device"
      | "issue_penalty"
      | "assign_order"
      | "issue_incentive",
    extra?: Record<string, unknown>
  ) => {
    setBusyId(partnerId);
    try {
      const res = await fetch("/api/admin/partners", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partnerId, action, ...extra }),
      });
      const json = (await res.json()) as { partner?: DeliveryPartnerRow; error?: string };
      if (!res.ok) throw new Error(json.error || "Action failed");
      if (json.partner) {
        setPartners((prev) => prev.map((p) => (p.id === partnerId ? json.partner! : p)));
      }
      if (action === "assign_order") {
        await loadPartners();
      }
      onNotify(`Rider action '${action}' completed.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Action failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  const q = search.trim().toLowerCase();
  const filtered = partners.filter((p) => {
    const kyc = (p.kyc_status || (p.verified ? "verified" : "pending")).toLowerCase();
    if (filter === "pending" && !["pending", "submitted"].includes(kyc)) return false;
    if (filter === "verified" && kyc !== "verified") return false;
    if (filter === "rejected" && kyc !== "rejected") return false;
    if (!q) return true;
    return (
      (p.full_name || "").toLowerCase().includes(q) ||
      (p.phone || "").includes(q) ||
      (p.vehicle_number || "").toLowerCase().includes(q) ||
      (p.village || "").toLowerCase().includes(q)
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
          Loading riders, live GPS & KYC queue...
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

            const isRuleViolator =
              Number(p.cancel_count || 0) >= 2 ||
              Number(p.penalty_warnings || 0) >= 1 ||
              Number(p.fraud_strike_count || 0) > 0 ||
              (Number(p.pending_cod_cash || 0) > 0 &&
                Number(p.pending_cod_cash || 0) >= Number(p.cod_cash_limit || 2500)) ||
              Number(p.rating_score ?? 5) < 3.5;

            return (
              <div
                key={p.id}
                className={`rounded-2xl border bg-white p-4 shadow-sm space-y-3 ${
                  isRuleViolator ? "border-rose-400 ring-1 ring-rose-300" : "border-slate-200"
                }`}
              >
                {isRuleViolator && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-[11px] font-black text-rose-800 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      RULE VIOLATION ALERT: Cancels ({p.cancel_count ?? 0}), Warnings (
                      {p.penalty_warnings ?? 0}), Strikes ({p.fraud_strike_count ?? 0}/3) or COD Limit Reached
                    </span>
                  </div>
                )}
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
                      <button
                        type="button"
                        onClick={() =>
                          void act(p.id, "toggle_online", { isOnline: !p.is_online })
                        }
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                          p.is_online
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {p.is_online ? "ONLINE" : "OFFLINE"}
                      </button>
                    </div>
                    <p className="text-xs font-semibold text-slate-600 mt-0.5">
                      {p.phone || "-"} • {(p.vehicle_type || "bike").toUpperCase()} (
                      {p.vehicle_number || "-"}) • {p.village || "-"}, {p.district || "-"}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Rating: ⭐ {p.rating_score ?? 5.0} • Completed: {p.completed_deliveries ?? 0} •
                      Declined: {p.declined_offers ?? 0} • Cancels: {p.cancel_count ?? 0} • COD Held:{" "}
                      <strong className="text-slate-900">
                        ₹{p.pending_cod_cash ?? 0} / ₹{p.cod_cash_limit ?? 2500}
                      </strong>
                    </p>
                    {typeof p.lat === "number" && typeof p.lng === "number" && (
                      <a
                        href={`https://maps.google.com/?q=${p.lat},${p.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 mt-0.5 hover:underline"
                      >
                        <MapPin className="h-3 w-3" />
                        <span>
                          Live GPS ({p.lat.toFixed(4)}, {p.lng.toFixed(4)})
                        </span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  {/* KYC Actions (Requires View-Only Doc Verification first) */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => setVerifyPartnerTarget(p)}
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold disabled:opacity-50 ${
                        kyc === "verified"
                          ? "border border-slate-300 bg-slate-50 text-slate-800"
                          : "bg-[#1B5E20] text-white"
                      }`}
                    >
                      {kyc === "verified" ? (
                        <Eye className="h-3.5 w-3.5" />
                      ) : (
                        <BadgeCheck className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {kyc === "verified" ? "View Verified Docs" : "View & Verify KYC"}
                      </span>
                    </button>
                    {kyc === "verified" && (
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => setVerifyPartnerTarget(p)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-extrabold text-rose-700 disabled:opacity-50"
                      >
                        <ShieldX className="h-3.5 w-3.5" />
                        <span>Reject / Revoke</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Documents Row (Strictly View-Only Modal Triggers) */}
                {docLinks.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {docLinks.map((d) => (
                      <button
                        key={d.label}
                        type="button"
                        onClick={() => setVerifyPartnerTarget(p)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-50"
                      >
                        <Eye className="h-3 w-3" />
                        <span>{d.label}</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Manual Assign Order + COD Limit + Incentive Bonus + Penalty */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
                  {unassignedOrders.length > 0 && (
                    <div className="flex items-center gap-1">
                      <select
                        value={assignDraft[p.id] || ""}
                        onChange={(e) =>
                          setAssignDraft((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold"
                      >
                        <option value="">Assign Ready Order...</option>
                        {unassignedOrders.map((uo) => (
                          <option key={uo.id} value={uo.id}>
                            {uo.order_code} ({uo.village} • ₹{uo.total_amount})
                          </option>
                        ))}
                      </select>
                      {assignDraft[p.id] && (
                        <button
                          type="button"
                          onClick={() =>
                            void act(p.id, "assign_order", { orderId: assignDraft[p.id] })
                          }
                          className="rounded-lg bg-[#14532D] px-2.5 py-1 text-[11px] font-black text-white"
                        >
                          Assign
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={500}
                      max={50000}
                      value={limitDraft[p.id] ?? String(p.cod_cash_limit ?? 2500)}
                      onChange={(e) =>
                        setLimitDraft((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                      className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void act(p.id, "update_cod_limit", {
                          codCashLimit: Number(limitDraft[p.id] ?? p.cod_cash_limit ?? 2500),
                        })
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-extrabold text-slate-700"
                    >
                      COD Limit
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const amt = window.prompt("Incentive Bonus amount (₹):", "100");
                      if (!amt) return;
                      void act(p.id, "issue_incentive", {
                        incentiveAmount: Number(amt),
                        incentiveNote: "Admin Peak Bonus",
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800"
                  >
                    <Gift className="h-3 w-3" />
                    <span>Send Incentive</span>
                  </button>

                  {p.primary_device_id && (
                    <button
                      type="button"
                      onClick={() => void act(p.id, "reset_device")}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-900"
                    >
                      <Smartphone className="h-3 w-3" />
                      <span>Reset Device</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const reason = window.prompt("Enter policy warning / penalty reason:");
                      if (!reason) return;
                      void act(p.id, "issue_penalty", {
                        penaltyAmount: 50,
                        penaltyReason: reason,
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-extrabold text-rose-700"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    <span>Warning</span>
                  </button>
                </div>

                {/* 3-Strike Fraud / Suspicious Activity Progressive Block */}
                <StrikeControlBar
                  targetType="partner"
                  targetId={p.id}
                  userId={p.user_id}
                  targetName={p.full_name || "Partner"}
                  strikeCount={Number(p.fraud_strike_count || 0)}
                  blockedUntil={p.blocked_until}
                  isPermanentlyBlocked={p.is_permanently_blocked}
                  suspensionReason={p.suspension_reason}
                  strikePaused={p.strike_paused}
                  strikePausedUntil={p.strike_paused_until}
                  strikePauseReason={p.strike_pause_reason}
                  onNotify={onNotify}
                  onUpdated={loadPartners}
                />
              </div>
            );
          })}
        </div>
      )}

      {verifyPartnerTarget && (
        <KycDocVerifierModal
          open={Boolean(verifyPartnerTarget)}
          entityType="partner"
          entityName={verifyPartnerTarget.full_name}
          subTitle={`${verifyPartnerTarget.phone} • ${(verifyPartnerTarget.vehicle_type || "bike").toUpperCase()} (${verifyPartnerTarget.vehicle_number}) • ${verifyPartnerTarget.village}`}
          consentAccepted={verifyPartnerTarget.kyc_consent_accepted}
          autoCheck={verifyPartnerTarget.kyc_auto_check}
          existingDocErrors={verifyPartnerTarget.kyc_doc_errors}
          busy={busyId === verifyPartnerTarget.id}
          docs={[
            {
              key: "aadhaar_front_url",
              label: "Aadhaar Front",
              url: verifyPartnerTarget.aadhaar_front_url,
              required: true,
            },
            {
              key: "aadhaar_back_url",
              label: "Aadhaar Back",
              url: verifyPartnerTarget.aadhaar_back_url,
              required: true,
            },
            {
              key: "pan_url",
              label: "PAN Card",
              url: verifyPartnerTarget.pan_url,
              required: true,
            },
            {
              key: "dl_url",
              label: "Driving License (DL)",
              url: verifyPartnerTarget.dl_url,
              required: true,
            },
            {
              key: "selfie_url",
              label: "Live Selfie",
              url: verifyPartnerTarget.selfie_url,
              required: true,
            },
          ]}
          onClose={() => setVerifyPartnerTarget(null)}
          onApprove={async ({ verifiedDocs }) => {
            await act(verifyPartnerTarget.id, "approve_kyc", {
              kycVerifiedDocs: verifiedDocs,
            });
            setVerifyPartnerTarget(null);
            onNotify("Partner KYC verified & approved! Rider notified.");
          }}
          onReject={async ({ reason, docErrors }) => {
            await act(verifyPartnerTarget.id, "reject_kyc", {
              kycRejectionReason: reason,
              kycDocErrors: docErrors,
            });
            setVerifyPartnerTarget(null);
            onNotify("Partner KYC rejected with field errors & notification sent.");
          }}
        />
      )}
    </div>
  );
}
