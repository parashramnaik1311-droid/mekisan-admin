"use client";

import React, { useEffect, useState } from "react";
import { CalendarCheck, Package, Plus, Search, ShieldAlert, X } from "lucide-react";
import type { AdminBookingRow, AdminOrderRow } from "./AdminTypes";

interface OrdersBookingsPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

const LIVE_STEPS = ["placed", "accepted", "packed", "picked_up", "delivered"] as const;

export default function OrdersBookingsPanel({ onNotify }: OrdersBookingsPanelProps) {
  const [subTab, setSubTab] = useState<"orders" | "bookings">("orders");
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [bookings, setBookings] = useState<AdminBookingRow[]>([]);
  const [shops, setShops] = useState<Array<{ id: string; shop_name: string; district: string }>>([]);
  const [partners, setPartners] = useState<Array<{ id: string; full_name: string; phone: string; is_online: boolean }>>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);

  const [mShopId, setMShopId] = useState("");
  const [mName, setMName] = useState("");
  const [mMobile, setMMobile] = useState("");
  const [mVillage, setMVillage] = useState("");
  const [mItem, setMItem] = useState("");
  const [mQty, setMQty] = useState("1");
  const [mPrice, setMPrice] = useState("500");
  const [mPayment, setMPayment] = useState<"cod" | "upi" | "razorpay">("cod");

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/orders");
      const json = (await res.json()) as {
        orders?: AdminOrderRow[];
        bookings?: AdminBookingRow[];
        shops?: Array<{ id: string; shop_name: string; district: string }>;
        partners?: Array<{ id: string; full_name: string; phone: string; is_online: boolean }>;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load");
      setOrders(json.orders ?? []);
      setBookings(json.bookings ?? []);
      setShops(json.shops ?? []);
      setPartners(json.partners ?? []);
      if (json.shops?.[0]?.id && !mShopId) {
        setMShopId(json.shops[0].id);
      }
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
    payload: {
      status?: string;
      order_status?: string;
      delivery_partner_id?: string | null;
      payout_hold?: boolean;
      fraud_flagged?: boolean;
    }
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
      onNotify("Order updated cleanly.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Update failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  const handleManualCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId("manual");
    try {
      const res = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shop_id: mShopId,
          farmer_name: mName,
          mobile: mMobile,
          village: mVillage,
          item_name: mItem,
          quantity: Number(mQty || 1),
          unit_price: Number(mPrice || 0),
          payment_method: mPayment,
        }),
      });
      const json = (await res.json()) as { order?: AdminOrderRow; error?: string };
      if (!res.ok || !json.order) throw new Error(json.error || "Manual order failed");
      setOrders((prev) => [json.order!, ...prev]);
      setManualOpen(false);
      setMName("");
      setMMobile("");
      setMVillage("");
      setMItem("");
      onNotify(`Manual phone order ${json.order.order_code} created!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Create failed", "err");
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
  const cq = cityFilter.trim().toLowerCase();
  const filteredOrders = orders.filter((o) => {
    if (statusFilter !== "all" && o.status !== statusFilter && o.order_status !== statusFilter) {
      return false;
    }
    if (dateFrom && (o.created_at || "").slice(0, 10) < dateFrom) return false;
    if (dateTo && (o.created_at || "").slice(0, 10) > dateTo) return false;
    if (
      cq &&
      !(
        o.village.toLowerCase().includes(cq) ||
        (o.agro_shops?.district || "").toLowerCase().includes(cq)
      )
    ) {
      return false;
    }
    if (!q) return true;
    return (
      o.order_code.toLowerCase().includes(q) ||
      o.farmer_name.toLowerCase().includes(q) ||
      o.mobile.includes(q) ||
      (o.agro_shops?.shop_name || "").toLowerCase().includes(q)
    );
  });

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
        <div className="flex flex-wrap gap-2">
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
            <span>Orders ({filteredOrders.length})</span>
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
            <span>Bookings ({filteredBookings.length})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setManualOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B5E20] px-3.5 py-2 text-xs font-black text-white shadow-sm hover:bg-[#14532D]"
        >
          <Plus className="h-4 w-4 text-[#FDD835]" />
          <span>Manual Order Create (Phone)</span>
        </button>
      </div>

      {/* Multi-Filter Bar */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Code, farmer, shop..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-2.5 py-1.5 text-xs font-semibold"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold"
        >
          <option value="all">All Statuses</option>
          <option value="pending">New / Pending</option>
          <option value="accepted">Accepted</option>
          <option value="packed">Preparing / Packed</option>
          <option value="picked_up">Picked Up</option>
          <option value="delivered">Delivered</option>
          <option value="cancelled">Cancelled</option>
          <option value="rejected">Rejected</option>
        </select>
        <input
          type="text"
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          placeholder="Filter Village / City..."
          className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
        />
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
        />
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-500">
          Loading live orders & bookings...
        </div>
      ) : subTab === "orders" ? (
        <div className="space-y-3">
          {filteredOrders.map((ord) => {
            const liveStage = ord.order_status || (ord.status === "pending" ? "placed" : ord.status);
            return (
              <div
                key={ord.id}
                className={`rounded-2xl border bg-white p-4 shadow-sm space-y-3 ${
                  ord.fraud_flagged || ord.payout_hold ? "border-rose-300" : "border-slate-200"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-black text-slate-900">
                        {ord.order_code}
                      </span>
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-black uppercase text-emerald-800">
                        {liveStage}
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
                    <p className="text-[11px] text-slate-500">
                      Rider: {ord.delivery_partners?.full_name || "Unassigned"} • Mode:{" "}
                      {ord.delivery_mode}
                    </p>
                  </div>

                  <p className="text-base font-black text-[#14532D]">₹{ord.total_amount}</p>
                </div>

                {/* Live Pipeline Pills */}
                <div className="flex flex-wrap gap-1">
                  {LIVE_STEPS.map((step) => (
                    <button
                      key={step}
                      type="button"
                      disabled={busyId === ord.id}
                      onClick={() =>
                        void updateOrder(ord.id, {
                          order_status: step,
                          status:
                            step === "placed"
                              ? "pending"
                              : step === "delivered"
                              ? "delivered"
                              : "accepted",
                        })
                      }
                      className={`rounded-lg px-2 py-1 text-[10px] font-black uppercase border ${
                        liveStage === step
                          ? "bg-[#14532D] border-[#14532D] text-[#FDD835]"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-emerald-50"
                      }`}
                    >
                      {step === "placed"
                        ? "New"
                        : step === "packed"
                        ? "Preparing"
                        : step.replace("_", " ")}
                    </button>
                  ))}
                </div>

                {/* Reassign Rider + Cancel / Payout Hold */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
                  <select
                    disabled={busyId === ord.id}
                    value={ord.delivery_partner_id || ""}
                    onChange={(e) =>
                      void updateOrder(ord.id, {
                        delivery_partner_id: e.target.value || null,
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold"
                  >
                    <option value="">Assign / Reassign Rider...</option>
                    {partners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name} ({p.is_online ? "Online" : "Offline"})
                      </option>
                    ))}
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

                  {ord.status !== "cancelled" && (
                    <button
                      type="button"
                      disabled={busyId === ord.id}
                      onClick={() =>
                        void updateOrder(ord.id, {
                          status: "cancelled",
                          order_status: "cancelled",
                        })
                      }
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-extrabold text-rose-700"
                    >
                      Cancel Order
                    </button>
                  )}
                </div>
              </div>
            );
          })}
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

      {/* Manual Phone Order Modal */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleManualCreate}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-sm font-black text-[#14532D]">
                Create Manual Phone Order
              </h3>
              <button type="button" onClick={() => setManualOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <select
              required
              value={mShopId}
              onChange={(e) => setMShopId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
            >
              {shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shop_name} ({s.district})
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Customer Name"
                value={mName}
                onChange={(e) => setMName(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
              <input
                required
                placeholder="Mobile (10 digits)"
                value={mMobile}
                onChange={(e) => setMMobile(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
            <input
              required
              placeholder="Village / Delivery Address"
              value={mVillage}
              onChange={(e) => setMVillage(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
            <input
              required
              placeholder="Product / Item Name"
              value={mItem}
              onChange={(e) => setMItem(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="number"
                min={1}
                placeholder="Qty"
                value={mQty}
                onChange={(e) => setMQty(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
              <input
                type="number"
                min={1}
                placeholder="Price ₹"
                value={mPrice}
                onChange={(e) => setMPrice(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
              <select
                value={mPayment}
                onChange={(e) => setMPayment(e.target.value as "cod" | "upi" | "razorpay")}
                className="rounded-xl border border-slate-200 px-2 py-2 text-xs font-bold"
              >
                <option value="cod">COD</option>
                <option value="upi">UPI Paid</option>
                <option value="razorpay">Online Paid</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busyId === "manual"}
              className="w-full rounded-xl bg-[#14532D] py-2.5 text-xs font-black text-white"
            >
              {busyId === "manual" ? "Creating Order..." : "Create Order Now"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
