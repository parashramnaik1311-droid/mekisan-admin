"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, RotateCcw, Wallet, XCircle } from "lucide-react";
import type { RefundRequestRow } from "./AdminTypes";

interface RefundsPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

export default function RefundsPanel({ onNotify }: RefundsPanelProps) {
  const [refunds, setRefunds] = useState<RefundRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [amountDraft, setAmountDraft] = useState<Record<string, string>>({});

  const loadRefunds = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/refunds");
      const json = (await res.json()) as {
        refunds?: RefundRequestRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load refunds");
      setRefunds(json.refunds ?? []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Load failed", "err");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRefunds();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resolveRefund = async (
    refundId: string,
    action: "approve_and_credit" | "reject",
    refundAmount?: number
  ) => {
    setBusyId(refundId);
    try {
      const res = await fetch("/api/admin/refunds", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refundId, action, refundAmount }),
      });
      const json = (await res.json()) as { refund?: RefundRequestRow; error?: string };
      if (!res.ok || !json.refund) throw new Error(json.error || "Refund update failed");
      setRefunds((prev) =>
        prev.map((r) => (r.id === refundId ? { ...r, ...json.refund! } : r))
      );
      onNotify(
        action === "approve_and_credit"
          ? "Refund credited directly to non-withdrawable Buyer Wallet!"
          : "Refund request rejected."
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Action failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-start gap-2.5 text-xs">
        <Wallet className="h-4 w-4 text-emerald-800 shrink-0 mt-0.5" />
        <div>
          <p className="font-black text-emerald-900">
            7-Day Return & Non-Withdrawable Buyer Wallet Credit Policy
          </p>
          <p className="font-medium text-emerald-800 mt-0.5">
            Approving a refund verifies the proof photo and credits the Buyer Wallet so the farmer can spend it on their next Me-Kisan OS order (cannot be withdrawn to bank).
          </p>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-500">
          Loading 7-day refund queue...
        </div>
      ) : refunds.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-500">
          No refund requests found.
        </div>
      ) : (
        <div className="space-y-3">
          {refunds.map((rf) => {
            const defaultAmt = Number(rf.refund_amount || rf.orders?.total_amount || 0);
            return (
              <div
                key={rf.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <RotateCcw className="h-4 w-4 text-[#1B5E20]" />
                      <span className="font-mono text-xs font-black">
                        {rf.orders?.order_code || rf.order_id}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black">
                        {rf.reason_code}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                          rf.status === "credited" || rf.status === "approved"
                            ? "bg-emerald-100 text-emerald-800"
                            : rf.status === "rejected"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {rf.status}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-700 mt-1">
                      Buyer: {rf.orders?.farmer_name || "-"} ({rf.orders?.mobile || "-"}) • Shop:{" "}
                      {rf.agro_shops?.shop_name || "-"}
                    </p>
                    {rf.description && (
                      <p className="text-xs text-slate-600 mt-1">{rf.description}</p>
                    )}
                  </div>

                  {rf.proof_photo_url && (
                    <a
                      href={rf.proof_photo_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-extrabold text-emerald-800 hover:bg-emerald-50"
                    >
                      <span>View Proof Photo</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>

                {rf.status === "pending" && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <label className="text-xs font-bold text-slate-600">Credit ₹:</label>
                    <input
                      type="number"
                      min={1}
                      value={amountDraft[rf.id] ?? String(defaultAmt)}
                      onChange={(e) =>
                        setAmountDraft((prev) => ({ ...prev, [rf.id]: e.target.value }))
                      }
                      className="w-28 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-black"
                    />
                    <button
                      type="button"
                      disabled={busyId === rf.id}
                      onClick={() =>
                        void resolveRefund(
                          rf.id,
                          "approve_and_credit",
                          Number(amountDraft[rf.id] ?? defaultAmt)
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-xl bg-[#1B5E20] px-3 py-1.5 text-xs font-extrabold text-white disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Approve & Credit Wallet</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === rf.id}
                      onClick={() => void resolveRefund(rf.id, "reject")}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-extrabold text-rose-700 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
