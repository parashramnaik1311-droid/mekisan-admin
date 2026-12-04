"use client";

import React, { useEffect, useState } from "react";
import { CalendarCheck, Package, Search, ShieldAlert } from "lucide-react";
import type { AdminBookingRow, AdminOrderRow } from "./AdminTypes";

interface OrdersBookingsPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

export default function OrdersBookingsPanel({ onNotify }: OrdersBookingsPanelProps) {
  const [subTab, setSubTab] = useState<"orders" | "bookings">("orders");
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [bookings, setBookings] = useState<AdminBookingRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/orders");
      const json = (await res.json()) as {
        orders?: AdminOrderRow[];
        bookings?: AdminBookingRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load");
      setOrders(json.orders ?? []);
      setBookings(json.bookings ?? []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Load failed", "err");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateOrder = async (
    id: string,
    payload: { status?: string; order_status?: string; payout_hold?: boolean; fraud_flagged?: boolean }
  ) => {
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "order", id, ...payload }),
      });
      const json = (await res.json()) as { order?: AdminOrderRow; error?: string };
      if (!res.ok || !json.order) throw new Error(json.error || "Order update failed");
      setOrders((prev) => prev.map((o) => (o.id === id ? json.order! : o)));
      onNotify("Order updated.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Update failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  const updateBookingStatus = async (id: string, status: string) => {
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "booking", id, status }),
      });
      const json = (await res.json()) as { booking?: AdminBookingRow; error?: string };
      if (!res.ok || !json.booking) throw new Error(json.error || "Booking update failed");
      setBookings((prev) => prev.map((b) => (b.id === id ? json.booking! : b)));
      onNotify("Booking updated.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Update failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  const q = search.trim().toLowerCase();
  const filteredOrders = orders.filter(
    (o) =>
      !q ||
      o.order_code.toLowerCase().includes(q) ||
      o.farmer_name.toLowerCase().includes(q) ||
      o.mobile.includes(q) ||
      (o.agro_shops?.shop_name || "").toLowerCase().includes(q)
  );
  const filteredBookings = bookings.filter(
    (b) =>
      !q ||
      b.booking_code.toLowerCase().includes(q) ||
      b.farmer_name.toLowerCase().includes(q) ||
      b.farmer_phone.includes(q) ||
      (b.providers?.name || "").toLowerCase().includes(q)
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSubTab("orders")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              subTab === "orders"
                ? "bg-[#14532D] text-white"
                : "border border-slate-200 bg-white text-slate-700"
            }`}
          >
            <Package className="h-4 w-4" />
            <span>Orders ({orders.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab("bookings")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              subTab === "bookings"
                ? "bg-[#14532D] text-white"
                : "border border-slate-200 bg-white text-slate-700"
            }`}
          >
            <CalendarCheck className="h-4 w-4" />
            <span>Bookings ({bookings.length})</span>
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order/booking code, farmer..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs font-semibold"
          />
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-500">
          Loading transactions...
        </div>
      ) : subTab === "orders" ? (
        <div className="space-y-2.5">
          {filteredOrders.map((ord) => (
            <div
              key={ord.id}
              className={`rounded-2xl border bg-white p-4 shadow-sm space-y-2 ${
                ord.fraud_flagged || ord.payout_hold ? "border-rose-300" : "border-slate-200"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-black text-slate-900">
                      {ord.order_code}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase text-slate-700">
                      {ord.order_status || ord.status}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        ord.payment_collected
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {ord.payment_collected ? "PAID" : "UNPAID"} • {ord.payment_method || "cod"}
                      {ord.selected_bank_code ? ` (${ord.selected_bank_code})` : ""}
                    </span>
                    {ord.fraud_flagged && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-black text-rose-700">
                        <ShieldAlert className="h-3 w-3" />
                        FRAUD FLAG
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-700 mt-1">
                    {ord.farmer_name} ({ord.mobile}) • {ord.village} →{" "}
                    <strong>{ord.agro_shops?.shop_name || "Shop"}</strong>
                  </p>
                  {ord.fraud_reason && (
                    <p className="text-[11px] font-bold text-rose-700 mt-0.5">{ord.fraud_reason}</p>
                  )}
                </div>

                <p className="text-base font-black text-[#14532D]">₹{ord.total_amount}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                <select
                  disabled={busyId === ord.id}
                  value={ord.status}
                  onChange={(e) =>
                    void updateOrder(ord.id, {
                      status: e.target.value,
                      order_status: e.target.value === "pending" ? "placed" : e.target.value,
                    })
                  }
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold"
                >
                  <option value="pending">pending</option>
                  <option value="accepted">accepted</option>
                  <option value="delivered">delivered</option>
                  <option value="cancelled">cancelled</option>
                  <option value="rejected">rejected</option>
                </select>

                <button
                  type="button"
                  disabled={busyId === ord.id}
                  onClick={() => void updateOrder(ord.id, { payout_hold: !ord.payout_hold })}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold border ${
                    ord.payout_hold
                      ? "border-rose-300 bg-rose-50 text-rose-700"
                      : "border-slate-200 bg-slate-50 text-slate-700"
                  }`}
                >
                  {ord.payout_hold ? "Payout On HOLD (Release)" : "Hold Payout"}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredBookings.map((b) => (
            <div
              key={b.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-black">{b.booking_code}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase">
                    {b.status}
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-700 mt-1">
                  {b.farmer_name} ({b.farmer_phone}) • {b.acres} acres • {b.booking_date}
                </p>
                <p className="text-[11px] text-slate-500">
                  Provider: {b.providers?.name || "-"} ({b.providers?.type || "-"})
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-sm font-black text-[#14532D]">₹{b.estimated_amount}</span>
                <select
                  disabled={busyId === b.id}
                  value={b.status}
                  onChange={(e) => void updateBookingStatus(b.id, e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold"
                >
                  <option value="pending">pending</option>
                  <option value="accepted">accepted</option>
                  <option value="done">done</option>
                  <option value="cancelled">cancelled</option>
                  <option value="rejected">rejected</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
