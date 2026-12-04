"use client";

import React, { useEffect, useState } from "react";
import { Ban, CheckCircle2, Search, Users, Wallet } from "lucide-react";
import StrikeControlBar from "./StrikeControlBar";

interface CustomerRow {
  userId: string;
  name: string;
  email: string;
  phone: string;
  village: string;
  orderCount: number;
  totalSpent: number;
  walletBalance: number;
  isBlocked: boolean;
  blockedReason: string;
  fraudStrikeCount?: number;
  blockedUntil?: string | null;
  isPermanentlyBlocked?: boolean;
  lastOrderAt: string | null;
  recentOrders: Array<{ id: string; order_code: string; total_amount: number; status: string }>;
}

interface CustomersPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

export default function CustomersPanel({ onNotify }: CustomersPanelProps) {
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadCustomers = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/customers");
      const json = (await res.json()) as { customers?: CustomerRow[]; error?: string };
      if (!res.ok) throw new Error(json.error || "Failed to load customers");
      setCustomers(json.customers ?? []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Load failed", "err");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCustomers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleBlock = async (c: CustomerRow) => {
    const reason = !c.isBlocked ? window.prompt("Reason to block user:", "Policy violation") : undefined;
    if (!c.isBlocked && reason === null) return;
    setBusyId(c.userId);
    try {
      const res = await fetch("/api/admin/customers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_block",
          userId: c.userId,
          isBlocked: !c.isBlocked,
          reason: reason || "",
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Update failed");
      onNotify(!c.isBlocked ? "Customer blocked." : "Customer unblocked.");
      await loadCustomers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Action failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  const creditWallet = async (c: CustomerRow) => {
    const amt = window.prompt(`Credit ₹ to ${c.name}'s Me-Kisan Wallet:`, "50");
    if (!amt || Number(amt) <= 0) return;
    setBusyId(c.userId);
    try {
      const res = await fetch("/api/admin/customers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "wallet_credit",
          userId: c.userId,
          amount: Number(amt),
          note: "Admin Support Credit",
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Credit failed");
      onNotify(`₹${amt} credited to wallet.`);
      await loadCustomers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Credit failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  const q = search.trim().toLowerCase();
  const filtered = customers.filter(
    (c) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      c.phone.includes(q) ||
      c.village.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <Users className="h-5 w-5 text-[#1B5E20]" />
            Customer Directory ({filtered.length})
          </h2>
          <p className="text-xs text-slate-500">
            Users, order history, non-withdrawable wallet credits, address & block controls
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, village..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs font-semibold"
          />
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-500">
          Loading buyers & wallet ledger...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filtered.map((c) => (
            <div
              key={c.userId}
              className={`rounded-2xl border bg-white p-4 shadow-sm space-y-2.5 text-xs ${
                c.isBlocked ? "border-rose-300 bg-rose-50/30" : "border-slate-200"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-black text-slate-900">{c.name}</h3>
                    {c.isBlocked && (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-black text-rose-700">
                        BLOCKED
                      </span>
                    )}
                  </div>
                  <p className="font-semibold text-slate-600">
                    {c.phone || "-"} • {c.email || "-"}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Location: {c.village || "Not captured"} • Orders: <strong>{c.orderCount}</strong>{" "}
                    • Spent: <strong>₹{Math.round(c.totalSpent)}</strong>
                  </p>
                </div>

                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-right">
                  <p className="text-[10px] font-bold text-emerald-700">Wallet</p>
                  <p className="text-sm font-black text-[#14532D]">₹{Math.round(c.walletBalance)}</p>
                </div>
              </div>

              {c.recentOrders.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {c.recentOrders.map((ro) => (
                    <span
                      key={ro.id}
                      className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700"
                    >
                      {ro.order_code} (₹{ro.total_amount} • {ro.status})
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={busyId === c.userId}
                  onClick={() => void creditWallet(c)}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#1B5E20] px-3 py-1.5 font-extrabold text-white"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  <span>Credit Wallet ₹</span>
                </button>
                <button
                  type="button"
                  disabled={busyId === c.userId}
                  onClick={() => void toggleBlock(c)}
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-extrabold border ${
                    c.isBlocked
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                  }`}
                >
                  {c.isBlocked ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                  <span>{c.isBlocked ? "Unblock User" : "Quick Block"}</span>
                </button>
              </div>

              {/* 3-Strike Fraud / Suspicious Activity Progressive Block */}
              <StrikeControlBar
                targetType="buyer"
                targetId={c.userId}
                userId={c.userId}
                targetName={c.name}
                strikeCount={Number(c.fraudStrikeCount || 0)}
                blockedUntil={c.blockedUntil}
                isPermanentlyBlocked={c.isPermanentlyBlocked}
                suspensionReason={c.blockedReason || null}
                onNotify={onNotify}
                onUpdated={loadCustomers}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
