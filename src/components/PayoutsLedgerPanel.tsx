"use client";

import React, { useEffect, useState } from "react";
import { Banknote, CreditCard, Landmark, Truck } from "lucide-react";

interface PayoutsLedgerPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

interface WithdrawalRecord {
  id: string;
  amount: number;
  bank_account_holder?: string;
  bank_account_number_masked?: string;
  bank_account_number?: string;
  bank_name?: string | null;
  reference_id: string;
  status: string;
  created_at: string;
  delivery_partners?: { full_name?: string; phone?: string } | null;
}

interface CodSettlementRecord {
  id: string;
  amount: number;
  payment_method: string;
  payment_gateway?: string | null;
  reference_id: string;
  status: string;
  created_at: string;
  delivery_partners?: { full_name?: string; phone?: string } | null;
}

interface RazorpayRecord {
  id: string;
  app_source: string;
  razorpay_order_id?: string | null;
  razorpay_payment_id?: string | null;
  amount: number;
  status: string;
  method?: string | null;
  created_at: string;
}

export default function PayoutsLedgerPanel({ onNotify }: PayoutsLedgerPanelProps) {
  const [tab, setTab] = useState<"seller" | "partner" | "cod" | "razorpay">("seller");
  const [sellerWd, setSellerWd] = useState<WithdrawalRecord[]>([]);
  const [partnerWd, setPartnerWd] = useState<WithdrawalRecord[]>([]);
  const [codSettle, setCodSettle] = useState<CodSettlementRecord[]>([]);
  const [rzpTx, setRzpTx] = useState<RazorpayRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/payouts");
      const json = (await res.json()) as {
        sellerWithdrawals?: WithdrawalRecord[];
        partnerWithdrawals?: WithdrawalRecord[];
        codSettlements?: CodSettlementRecord[];
        razorpayTransactions?: RazorpayRecord[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load ledger");
      setSellerWd(json.sellerWithdrawals ?? []);
      setPartnerWd(json.partnerWithdrawals ?? []);
      setCodSettle(json.codSettlements ?? []);
      setRzpTx(json.razorpayTransactions ?? []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Load failed", "err");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateLedgerStatus = async (
    ledger: "seller_withdrawal" | "partner_withdrawal" | "cod_settlement",
    id: string,
    status: string
  ) => {
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/payouts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ledger, id, status }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Update failed");
      onNotify("Ledger status updated.");
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Update failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {[
          { id: "seller", label: `Seller Payouts (${sellerWd.length})`, icon: Landmark },
          { id: "partner", label: `Partner Withdrawals (${partnerWd.length})`, icon: Truck },
          { id: "cod", label: `COD Settlements (${codSettle.length})`, icon: Banknote },
          { id: "razorpay", label: `Razorpay Audit (${rzpTx.length})`, icon: CreditCard },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold ${
                tab === item.id
                  ? "bg-[#14532D] text-white"
                  : "border border-slate-200 bg-white text-slate-700"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-500">
          Loading payout & Razorpay audit ledger...
        </div>
      ) : tab === "seller" ? (
        <div className="space-y-2.5">
          {sellerWd.map((w) => (
            <div
              key={w.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-black text-slate-900">
                  ₹{w.amount} • {w.bank_account_holder}
                </p>
                <p className="text-xs text-slate-600">
                  {w.bank_name || "Bank"} ({w.bank_account_number_masked}) • Ref:{" "}
                  <span className="font-mono">{w.reference_id}</span>
                </p>
              </div>
              <select
                disabled={busyId === w.id}
                value={w.status}
                onChange={(e) =>
                  void updateLedgerStatus("seller_withdrawal", w.id, e.target.value)
                }
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold"
              >
                <option value="pending">pending</option>
                <option value="processing">processing</option>
                <option value="completed">completed</option>
                <option value="failed">failed</option>
              </select>
            </div>
          ))}
        </div>
      ) : tab === "partner" ? (
        <div className="space-y-2.5">
          {partnerWd.map((w) => (
            <div
              key={w.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-black text-slate-900">
                  ₹{w.amount} • {w.delivery_partners?.full_name || w.bank_account_holder}
                </p>
                <p className="text-xs text-slate-600">
                  {w.bank_name || "Bank"} • Ref: <span className="font-mono">{w.reference_id}</span>
                </p>
              </div>
              <select
                disabled={busyId === w.id}
                value={w.status}
                onChange={(e) =>
                  void updateLedgerStatus("partner_withdrawal", w.id, e.target.value)
                }
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold"
              >
                <option value="pending">pending</option>
                <option value="processing">processing</option>
                <option value="transferred">transferred</option>
                <option value="failed">failed</option>
              </select>
            </div>
          ))}
        </div>
      ) : tab === "cod" ? (
        <div className="space-y-2.5">
          {codSettle.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-black text-slate-900">
                  ₹{c.amount} • {c.delivery_partners?.full_name || "Partner"} (
                  {c.delivery_partners?.phone || "-"})
                </p>
                <p className="text-xs text-slate-600">
                  {c.payment_gateway || c.payment_method} • Ref:{" "}
                  <span className="font-mono">{c.reference_id}</span>
                </p>
              </div>
              <select
                disabled={busyId === c.id}
                value={c.status}
                onChange={(e) =>
                  void updateLedgerStatus("cod_settlement", c.id, e.target.value)
                }
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold"
              >
                <option value="pending">pending</option>
                <option value="settled">settled</option>
                <option value="failed">failed</option>
              </select>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {rzpTx.map((tx) => (
            <div
              key={tx.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-black text-blue-800 uppercase">
                    {tx.app_source}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase">
                    {tx.status}
                  </span>
                  {tx.method && (
                    <span className="font-bold text-slate-600 uppercase">{tx.method}</span>
                  )}
                </div>
                <p className="font-mono text-[11px] text-slate-500 mt-1">
                  Order: {tx.razorpay_order_id || "-"} • Pay: {tx.razorpay_payment_id || "-"}
                </p>
              </div>
              <p className="text-sm font-black text-[#14532D]">₹{tx.amount}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
