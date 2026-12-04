"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, MessageSquare, Plus, RotateCcw, Send, XCircle } from "lucide-react";
import type { RefundRequestRow } from "./AdminTypes";

interface SupportDisputesPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

interface TicketRow {
  id: string;
  ticket_code: string;
  reporter_type: "customer" | "vendor" | "rider";
  reporter_name: string;
  reporter_phone: string;
  issue_type: string;
  priority: string;
  subject: string;
  status: "open" | "in_progress" | "resolved" | "closed";
  created_at: string;
}

interface TicketMessage {
  id: string;
  ticket_id: string;
  sender_role: string;
  sender_name: string;
  message: string;
  created_at: string;
}

export default function SupportDisputesPanel({ onNotify }: SupportDisputesPanelProps) {
  const [subTab, setSubTab] = useState<"tickets" | "refunds">("tickets");
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [refunds, setRefunds] = useState<RefundRequestRow[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [amountDraft, setAmountDraft] = useState<Record<string, string>>({});

  // New Ticket
  const [tType, setTType] = useState<"customer" | "vendor" | "rider">("customer");
  const [tName, setTName] = useState("");
  const [tPhone, setTPhone] = useState("");
  const [tIssue, setTIssue] = useState<"MISSING_ITEM" | "LATE_DELIVERY" | "WRONG_ITEM" | "DAMAGED_ITEM" | "PAYMENT_ISSUE" | "OTHER">("MISSING_ITEM");
  const [tSubject, setTSubject] = useState("");

  const loadData = async () => {
    try {
      const res = await fetch("/api/admin/support");
      const json = (await res.json()) as {
        migrationMissing?: boolean;
        tickets?: TicketRow[];
        messages?: TicketMessage[];
        refunds?: RefundRequestRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load");
      setMigrationMissing(Boolean(json.migrationMissing));
      setTickets(json.tickets ?? []);
      setMessages(json.messages ?? []);
      setRefunds(json.refunds ?? []);
      if (!selectedTicketId && json.tickets?.[0]?.id) {
        setSelectedTicketId(json.tickets[0].id);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Load failed", "err");
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/admin/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "ticket",
          reporter_type: tType,
          reporter_name: tName,
          reporter_phone: tPhone,
          issue_type: tIssue,
          priority: "high",
          subject: tSubject,
        }),
      });
      const json = (await res.json()) as { ticket?: TicketRow; error?: string };
      if (!res.ok) throw new Error(json.error || "Ticket failed");
      setTName("");
      setTPhone("");
      setTSubject("");
      onNotify("Support ticket created!");
      await loadData();
      if (json.ticket) setSelectedTicketId(json.ticket.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "err");
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicketId || !replyText.trim()) return;
    try {
      const res = await fetch("/api/admin/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "message",
          ticket_id: selectedTicketId,
          message: replyText,
        }),
      });
      if (!res.ok) throw new Error("Reply failed");
      setReplyText("");
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "err");
    }
  };

  const resolveRefund = async (
    refundId: string,
    action: "approve_and_credit" | "reject",
    refundAmount?: number
  ) => {
    try {
      const res = await fetch("/api/admin/refunds", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refundId, action, refundAmount }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Failed");
      onNotify(action === "approve_and_credit" ? "Refund credited to Buyer Wallet!" : "Refund rejected.");
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "err");
    }
  };

  const activeTicket = tickets.find((t) => t.id === selectedTicketId) || null;
  const activeMessages = messages.filter((m) => m.ticket_id === selectedTicketId);

  return (
    <div className="space-y-4">
      {migrationMissing && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900">
          Run <code>supabase/migrations/018_admin_control_center.sql</code> in Supabase SQL Editor to enable Tickets & Multi-Party Support Chat.
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab("tickets")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
            subTab === "tickets"
              ? "bg-[#14532D] text-white"
              : "border border-slate-200 bg-white text-slate-700"
          }`}
        >
          <MessageSquare className="h-4 w-4" />
          <span>Dispute Tickets & Chat ({tickets.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab("refunds")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
            subTab === "refunds"
              ? "bg-[#14532D] text-white"
              : "border border-slate-200 bg-white text-slate-700"
          }`}
        >
          <RotateCcw className="h-4 w-4" />
          <span>7-Day Refund Approval Workflow ({refunds.length})</span>
        </button>
      </div>

      {subTab === "tickets" ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Left: New Ticket + Ticket List */}
          <div className="space-y-3">
            <form onSubmit={createTicket} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2 text-xs">
              <p className="font-black text-slate-900">Log Dispute / Support Ticket</p>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={tType}
                  onChange={(e) => setTType(e.target.value as "customer" | "vendor" | "rider")}
                  className="rounded-xl border border-slate-200 px-2.5 py-1.5 font-bold"
                >
                  <option value="customer">Customer</option>
                  <option value="vendor">Vendor</option>
                  <option value="rider">Rider</option>
                </select>
                <select
                  value={tIssue}
                  onChange={(e) => setTIssue(e.target.value as typeof tIssue)}
                  className="rounded-xl border border-slate-200 px-2.5 py-1.5 font-bold"
                >
                  <option value="MISSING_ITEM">Missing Item</option>
                  <option value="LATE_DELIVERY">Late Delivery</option>
                  <option value="WRONG_ITEM">Wrong Item</option>
                  <option value="DAMAGED_ITEM">Damaged Item</option>
                  <option value="PAYMENT_ISSUE">Payment Issue</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="Name"
                  value={tName}
                  onChange={(e) => setTName(e.target.value)}
                  className="rounded-xl border border-slate-200 px-2.5 py-1.5 font-semibold"
                />
                <input
                  placeholder="Phone"
                  value={tPhone}
                  onChange={(e) => setTPhone(e.target.value)}
                  className="rounded-xl border border-slate-200 px-2.5 py-1.5 font-semibold"
                />
              </div>
              <input
                required
                placeholder="Issue Summary"
                value={tSubject}
                onChange={(e) => setTSubject(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-semibold"
              />
              <button type="submit" className="w-full rounded-xl bg-[#14532D] py-2 font-black text-white flex items-center justify-center gap-1">
                <Plus className="h-3.5 w-3.5" /> Create Ticket
              </button>
            </form>

            <div className="space-y-2 max-h-96 overflow-y-auto">
              {tickets.map((tk) => (
                <button
                  key={tk.id}
                  type="button"
                  onClick={() => setSelectedTicketId(tk.id)}
                  className={`w-full rounded-2xl border p-3 text-left text-xs ${
                    selectedTicketId === tk.id
                      ? "border-[#14532D] bg-emerald-50"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-black">{tk.ticket_code}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase">
                      {tk.status}
                    </span>
                  </div>
                  <p className="font-bold text-slate-900 mt-1">{tk.subject}</p>
                  <p className="text-[11px] text-slate-500">
                    {tk.reporter_type.toUpperCase()}: {tk.reporter_name} • {tk.issue_type}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Right: Active Ticket Chat Thread */}
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-between min-h-[420px]">
            {activeTicket ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <p className="text-sm font-black text-slate-900">
                      {activeTicket.ticket_code} • {activeTicket.subject}
                    </p>
                    <p className="text-xs text-slate-500">
                      {activeTicket.reporter_type.toUpperCase()}: {activeTicket.reporter_name} (
                      {activeTicket.reporter_phone || "-"}) • {activeTicket.issue_type}
                    </p>
                  </div>
                  <select
                    value={activeTicket.status}
                    onChange={async (e) => {
                      await fetch("/api/admin/support", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ ticketId: activeTicket.id, status: e.target.value }),
                      });
                      await loadData();
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold"
                  >
                    <option value="open">open</option>
                    <option value="in_progress">in_progress</option>
                    <option value="resolved">resolved</option>
                    <option value="closed">closed</option>
                  </select>
                </div>

                <div className="flex-1 py-4 space-y-2.5 overflow-y-auto max-h-72">
                  {activeMessages.length === 0 ? (
                    <p className="text-center text-xs text-slate-400 py-10">
                      No messages yet. Start conversation with {activeTicket.reporter_type}.
                    </p>
                  ) : (
                    activeMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`rounded-xl px-3.5 py-2 text-xs max-w-md ${
                          msg.sender_role === "admin"
                            ? "ml-auto bg-[#14532D] text-white"
                            : "bg-slate-100 text-slate-900"
                        }`}
                      >
                        <p className="text-[10px] opacity-75 font-bold uppercase">
                          {msg.sender_role} ({msg.sender_name})
                        </p>
                        <p className="mt-0.5 font-medium">{msg.message}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={sendMessage} className="flex gap-2 pt-3 border-t border-slate-100">
                  <input
                    required
                    placeholder={`Reply to ${activeTicket.reporter_type}...`}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-xl bg-[#14532D] px-4 py-2 text-xs font-black text-white"
                  >
                    <Send className="h-3.5 w-3.5" /> Send
                  </button>
                </form>
              </>
            ) : (
              <p className="text-center text-xs font-bold text-slate-400 my-auto">
                Select or create a ticket to view dispute chat.
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {refunds.map((rf) => {
            const defaultAmt = Number(rf.refund_amount || rf.orders?.total_amount || 0);
            return (
              <div key={rf.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="font-mono font-black">{rf.orders?.order_code || rf.order_id}</span>{" "}
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black">{rf.reason_code}</span>{" "}
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black uppercase">{rf.status}</span>
                    <p className="font-semibold text-slate-700 mt-1">
                      Buyer: {rf.orders?.farmer_name || "-"} ({rf.orders?.mobile || "-"}) • Shop: {rf.agro_shops?.shop_name || "-"}
                    </p>
                    {rf.description && <p className="text-slate-600 mt-0.5">{rf.description}</p>}
                  </div>
                  {rf.proof_photo_url && (
                    <a href={rf.proof_photo_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 font-extrabold text-emerald-800">
                      Proof Photo <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
                {rf.status === "pending" && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <input
                      type="number"
                      value={amountDraft[rf.id] ?? String(defaultAmt)}
                      onChange={(e) => setAmountDraft((p) => ({ ...p, [rf.id]: e.target.value }))}
                      className="w-24 rounded-lg border border-slate-200 px-2 py-1 font-black"
                    />
                    <button
                      type="button"
                      onClick={() => void resolveRefund(rf.id, "approve_and_credit", Number(amountDraft[rf.id] ?? defaultAmt))}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#1B5E20] px-3 py-1.5 font-extrabold text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve & Credit Wallet
                    </button>
                    <button
                      type="button"
                      onClick={() => void resolveRefund(rf.id, "reject")}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 font-extrabold text-rose-700"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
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
