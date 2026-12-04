"use client";

import React, { useEffect, useState } from "react";
import { Banknote, CreditCard, Download, Landmark, Save, Sliders, Truck } from "lucide-react";
import type { PlatformConfigRow } from "./AdminTypes";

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

export default function PayoutsLedgerPanel({ onNotify }: PayoutsLedgerPanelProps) {
  const [tab, setTab] = useState<"razorpay" | "cod" | "seller" | "partner" | "fees">("razorpay");
  const [sellerWd, setSellerWd] = useState<WithdrawalRecord[]>([]);
  const [partnerWd, setPartnerWd] = useState<WithdrawalRecord[]>([]);
  const [codSettle, setCodSettle] = useState<CodSettlementRecord[]>([]);
  const [rzpTx, setRzpTx] = useState<RazorpayRecord[]>([]);
  const [cfg, setCfg] = useState<PlatformConfigRow>(DEFAULT_CFG);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [payRes, secRes] = await Promise.all([
        fetch("/api/admin/payouts"),
        fetch("/api/admin/security"),
      ]);
      const json = (await payRes.json()) as {
        sellerWithdrawals?: WithdrawalRecord[];
        partnerWithdrawals?: WithdrawalRecord[];
        codSettlements?: CodSettlementRecord[];
        razorpayTransactions?: RazorpayRecord[];
        error?: string;
      };
      if (!payRes.ok) throw new Error(json.error || "Failed to load ledger");
      setSellerWd(json.sellerWithdrawals ?? []);
      setPartnerWd(json.partnerWithdrawals ?? []);
      setCodSettle(json.codSettlements ?? []);
      setRzpTx(json.razorpayTransactions ?? []);

      if (secRes.ok) {
        const secJson = (await secRes.json()) as { platformConfig?: PlatformConfigRow | null };
        if (secJson.platformConfig) setCfg(secJson.platformConfig);
      }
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

  const saveFees = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId("fees");
    try {
      const res = await fetch("/api/admin/security", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: "platform_config", ...cfg }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Save failed");
      onNotify("Commission, delivery fee & platform fee saved!");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  const downloadInvoiceReport = () => {
    const lines = [
      ["Source", "Order/Ref", "Payment ID", "Amount INR", "Status", "Method", "Date"].join(","),
      ...rzpTx.map((t) =>
        [t.app_source, t.razorpay_order_id || "", t.razorpay_payment_id || "", t.amount, t.status, t.method || "", t.created_at]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mekisan-finance-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("Finance & Razorpay CSV report exported!");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "razorpay", label: `Gateway Txns (${rzpTx.length})`, icon: CreditCard },
            { id: "cod", label: `COD Tracking (${codSettle.length})`, icon: Banknote },
            { id: "seller", label: `Vendor Settlements (${sellerWd.length})`, icon: Landmark },
            { id: "partner", label: `Rider Payouts (${partnerWd.length})`, icon: Truck },
            { id: "fees", label: "Commission & Fee Settings", icon: Sliders },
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

        <button
          type="button"
          onClick={downloadInvoiceReport}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Invoice / Tax CSV</span>
        </button>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-500">
          Loading financial transactions & payout queue...
        </div>
      ) : tab === "fees" ? (
        <form onSubmit={saveFees} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 text-xs max-w-3xl">
          <h3 className="text-sm font-black text-slate-900">
            Delivery Fee, Commission %, Surge & Platform Fee Rules
          </h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {(
              [
                ["platform_fee", "Platform Fee (₹)"],
                ["default_commission_percentage", "Commission (%)"],
                ["base_delivery_fee", "Base Delivery (₹)"],
                ["per_km_delivery_fee", "Per-KM Rate (₹)"],
                ["partner_delivery_share_pct", "Rider Share (%)"],
                ["company_delivery_share_pct", "Company Share (%)"],
                ["buyer_cancellation_fee", "Buyer Cancel Fee (₹)"],
                ["seller_rejection_penalty", "Vendor Reject Penalty (₹)"],
                ["default_cod_limit", "Default COD Limit (₹)"],
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="space-y-1">
                <span className="font-bold text-slate-700">{label}</span>
                <input
                  type="number"
                  step="0.01"
                  value={cfg[field]}
                  onChange={(e) => setCfg((p) => ({ ...p, [field]: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-black"
                />
              </label>
            ))}
          </div>
          <button
            type="submit"
            disabled={busyId === "fees"}
            className="inline-flex items-center gap-2 rounded-xl bg-[#14532D] px-5 py-2.5 font-black text-white"
          >
            <Save className="h-4 w-4 text-[#FDD835]" /> Save Finance Rules
          </button>
        </form>
      ) : tab === "seller" ? (
        <div className="space-y-2.5">
          {sellerWd.map((w) => (
            <div key={w.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-black text-slate-900">₹{w.amount} • {w.bank_account_holder}</p>
                <p className="text-xs text-slate-600">{w.bank_name || "Bank"} ({w.bank_account_number_masked}) • Ref: <span className="font-mono">{w.reference_id}</span></p>
              </div>
              <select
                disabled={busyId === w.id}
                value={w.status}
                onChange={(e) => void updateLedgerStatus("seller_withdrawal", w.id, e.target.value)}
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
            <div key={w.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-black text-slate-900">₹{w.amount} • {w.delivery_partners?.full_name || w.bank_account_holder}</p>
                <p className="text-xs text-slate-600">{w.bank_name || "Bank"} • Ref: <span className="font-mono">{w.reference_id}</span></p>
              </div>
              <select
                disabled={busyId === w.id}
                value={w.status}
                onChange={(e) => void updateLedgerStatus("partner_withdrawal", w.id, e.target.value)}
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
            <div key={c.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-black text-slate-900">₹{c.amount} • {c.delivery_partners?.full_name || "Partner"} ({c.delivery_partners?.phone || "-"})</p>
                <p className="text-xs text-slate-600">{c.payment_gateway || c.payment_method} • Ref: <span className="font-mono">{c.reference_id}</span></p>
              </div>
              <select
                disabled={busyId === c.id}
                value={c.status}
                onChange={(e) => void updateLedgerStatus("cod_settlement", c.id, e.target.value)}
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
            <div key={tx.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-black text-blue-800 uppercase">{tx.app_source}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase">{tx.status}</span>
                  {tx.method && <span className="font-bold text-slate-600 uppercase">{tx.method}</span>}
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
