"use client";

import React, { useEffect, useState } from "react";
import { BellRing, Send, Sparkles, Smartphone, Trash2, Users } from "lucide-react";

interface NotificationsCenterPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

interface NotificationRow {
  id: string;
  target_role: "all" | "buyer" | "seller" | "partner";
  target_user_id?: string | null;
  title: string;
  message: string;
  badge: string;
  action_route?: string | null;
  cta_label?: string | null;
  created_by?: string | null;
  created_at: string;
}

interface RecipientOption {
  userId: string;
  role: "buyer" | "seller" | "partner";
  label: string;
  sub: string;
}

const ZOMATO_TEMPLATES = [
  {
    name: "🌧️ Peak Rain Surge",
    badge: "URGENT",
    role: "all" as const,
    route: "/bookings",
    cta: "Order Now",
    title: "🌧️ पाऊस व पीक अवर्स सुरू! Fast Delivery Active",
    message:
      "Me-Kisan OS वर तुमची बियाणे, खते व फवारणी औषधे जवळच्या कृषी केंद्रातून घरपोच मिळवा — रायडर्स Live आहेत!",
  },
  {
    name: "🌱 Seeds Flash Offer",
    badge: "PROMO",
    role: "buyer" as const,
    route: "/bookings",
    cta: "Claim Offer",
    title: "🎉 शेतकरी विशेष ऑफर! प्रमाणित बियाण्यांवर खास सूट",
    message:
      "आजच तुमच्या गावातील Verified कृषी सेवा केंद्रातून ऑर्डर करा आणि सुरक्षित जलद डिलिव्हरी मिळवा.",
  },
  {
    name: "📄 Seller KYC Reminder",
    badge: "KYC_UPDATE",
    role: "seller" as const,
    route: "/seller",
    cta: "Upload Docs",
    title: "📄 विक्रेते सूचना: KYC दस्तऐवज त्वरित तपासा",
    message:
      "कृपया तुमचे आधार आणि कृषी परवाना फोटो अपलोड करा. Admin कडून View-Only पडताळणी झाल्यावर Seller Hub त्वरित सुरु होईल.",
  },
  {
    name: "🛵 Rider High Bonus",
    badge: "INCENTIVE",
    role: "partner" as const,
    route: "/",
    cta: "Go Online",
    title: "🔥 रायडर्ससाठी आजचा खास बोनस! Online या",
    message:
      "आज जास्त डिलिव्हरी ऑर्डर्स आहेत! Me-Kisan Delivery अ‍ॅपवर Online या आणि त्वरित इन्सेन्टिव्ह कमवा.",
  },
];

export default function NotificationsCenterPanel({ onNotify }: NotificationsCenterPanelProps) {
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [recipients, setRecipients] = useState<RecipientOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const [targetRole, setTargetRole] = useState<"all" | "buyer" | "seller" | "partner">("all");
  const [targetUserId, setTargetUserId] = useState("");
  const [badge, setBadge] = useState("PROMO");
  const [title, setTitle] = useState("🌾 Me-Kisan OS Live Alert!");
  const [message, setMessage] = useState(
    "शेतकरी बांधवांसाठी ताजी कृषी औषधे, बियाणे व खते आता थेट गावात उपलब्ध!"
  );
  const [actionRoute, setActionRoute] = useState("/bookings");
  const [ctaLabel, setCtaLabel] = useState("Open App");

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/notifications");
      const json = (await res.json()) as {
        migrationMissing?: boolean;
        notifications?: NotificationRow[];
        recipientOptions?: RecipientOption[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load notifications");
      setMigrationMissing(Boolean(json.migrationMissing));
      setNotifications(json.notifications ?? []);
      setRecipients(json.recipientOptions ?? []);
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

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetRole,
          targetUserId: targetUserId || null,
          title,
          message,
          badge,
          actionRoute,
          ctaLabel,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Send failed");
      onNotify("Zomato-style Live Notification sent across Me-Kisan OS!");
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Send failed", "err");
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/notifications?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Delete failed");
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      onNotify("Notification deleted.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "err");
    }
  };

  const filteredRecipients = recipients.filter(
    (r) => targetRole === "all" || r.role === targetRole
  );

  return (
    <div className="space-y-5">
      {migrationMissing && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900">
          Run <code>supabase/migrations/021_kyc_auto_verify_and_zomato_notifications.sql</code> in Supabase SQL Editor to enable live Zomato-style push notifications.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <BellRing className="h-5 w-5 text-[#1B5E20]" />
            Zomato-Style Notification Broadcast Studio
          </h2>
          <p className="text-xs text-slate-500">
            Send instant live push popups & inbox alerts to Buyers, Sellers, Delivery Partners, or a specific user
          </p>
        </div>
      </div>

      {/* Quick 1-Click Zomato Templates */}
      <div className="flex flex-wrap gap-2">
        {ZOMATO_TEMPLATES.map((tpl) => (
          <button
            key={tpl.name}
            type="button"
            onClick={() => {
              setTargetRole(tpl.role);
              setTargetUserId("");
              setBadge(tpl.badge);
              setTitle(tpl.title);
              setMessage(tpl.message);
              setActionRoute(tpl.route);
              setCtaLabel(tpl.cta);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-600" />
            <span>{tpl.name}</span>
          </button>
        ))}
      </div>

      {/* Composer + Live Mobile Preview */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <form
          onSubmit={handleSend}
          className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs"
        >
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
            <Users className="h-4 w-4 text-[#1B5E20]" />
            Compose Live Notification
          </h3>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Target App / Audience
              </label>
              <select
                value={targetRole}
                onChange={(e) => {
                  setTargetRole(e.target.value as typeof targetRole);
                  setTargetUserId("");
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold"
              >
                <option value="all">All Users (Buyers + Sellers + Riders)</option>
                <option value="buyer">Buyers App Only (शेतकरी)</option>
                <option value="seller">Sellers Only (कृषी दुकाने)</option>
                <option value="partner">Delivery Partners Only (रायडर्स)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Specific Individual (Optional)
              </label>
              <select
                value={targetUserId}
                onChange={(e) => setTargetUserId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
              >
                <option value="">Broadcast to Entire Audience Above</option>
                {filteredRecipients.map((r) => (
                  <option key={`${r.role}:${r.userId}`} value={r.userId}>
                    {r.label} ({r.sub})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Badge Style</label>
              <select
                value={badge}
                onChange={(e) => setBadge(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold"
              >
                <option value="PROMO">PROMO (Offer)</option>
                <option value="URGENT">URGENT (Surge / Alert)</option>
                <option value="INCENTIVE">INCENTIVE (Rider Bonus)</option>
                <option value="KYC_UPDATE">KYC UPDATE</option>
                <option value="ORDER_ALERT">ORDER ALERT</option>
                <option value="INFO">INFO</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Deep Link Route</label>
              <input
                value={actionRoute}
                onChange={(e) => setActionRoute(e.target.value)}
                placeholder="/bookings or /seller"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-semibold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Button Label</label>
              <input
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                placeholder="Order Now"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Catchy Notification Title (Zomato Style) *
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. 🌧️ पाऊस आला! घरपोच बियाणे ऑर्डर करा"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-extrabold"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Notification Message *
            </label>
            <textarea
              required
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write notification body..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-medium"
            />
          </div>

          <button
            type="submit"
            disabled={sending}
            className="w-full rounded-xl bg-gradient-to-r from-[#14532D] via-[#226E2F] to-[#4F9A36] py-3 font-black text-white shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Send className="h-4 w-4 text-[#FDD835]" />
            <span>{sending ? "Sending Live Notification..." : "Send Zomato-Style Notification Now"}</span>
          </button>
        </form>

        {/* Live Zomato Mobile Lockscreen / Banner Preview */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-gradient-to-br from-[#0F2919] to-[#1B432A] p-4 text-white space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-black text-[#FDD835]">
              <Smartphone className="h-4 w-4" />
              Live Mobile Push Preview
            </span>
            <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase">
              {targetUserId ? "Direct User" : `All ${targetRole}`}
            </span>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white text-slate-900 p-3.5 shadow-xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-7 w-7 rounded-lg bg-[#E8F5E9] p-0.5 flex items-center justify-center overflow-hidden shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logo.jpg" alt="Me-Kisan OS" className="h-full w-full object-contain" />
                </div>
                <span className="text-[11px] font-black text-[#14532D] truncate">
                  ME-KISAN OS • NOW
                </span>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${
                  badge === "URGENT" || badge === "KYC_REJECTED"
                    ? "bg-rose-600 text-white"
                    : badge === "PROMO" || badge === "INCENTIVE"
                    ? "bg-[#FDD835] text-[#142815]"
                    : "bg-emerald-100 text-emerald-900"
                }`}
              >
                {badge}
              </span>
            </div>
            <p className="text-sm font-black text-slate-900 leading-snug">
              {title || "Notification Title"}
            </p>
            <p className="text-xs font-medium text-slate-600 leading-relaxed">
              {message || "Your notification message will appear right here."}
            </p>
            {ctaLabel && (
              <div className="pt-1 flex items-center justify-between">
                <span className="text-[10px] font-mono text-slate-400">
                  {actionRoute || "/"}
                </span>
                <span className="rounded-lg bg-[#1B5E20] px-3 py-1 text-[11px] font-black text-white">
                  {ctaLabel} →
                </span>
              </div>
            )}
          </div>
          <p className="text-[11px] text-emerald-100/80 leading-relaxed">
            Triggers live popup banner + alert chime + Notification Inbox entry across Customer, Seller, and Delivery Partner apps via Supabase Realtime.
          </p>
        </div>
      </div>

      {/* Sent Notifications Feed */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 text-xs">
        <h3 className="text-sm font-black text-slate-900">
          Recent Sent Notifications ({notifications.length})
        </h3>
        {loading ? (
          <p className="text-slate-500 font-bold py-4 text-center">Loading sent history...</p>
        ) : notifications.length === 0 ? (
          <p className="text-slate-500 font-semibold py-4 text-center">
            No notifications sent yet. Send your first Zomato-style broadcast above!
          </p>
        ) : (
          <div className="space-y-2">
            {notifications.map((n) => (
              <div
                key={n.id}
                className="rounded-xl border border-slate-100 bg-slate-50 p-3 flex flex-wrap items-start justify-between gap-2"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-[#14532D] px-2 py-0.5 text-[10px] font-black uppercase text-white">
                      {n.target_user_id ? `${n.target_role} (Direct)` : `All ${n.target_role}`}
                    </span>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-900">
                      {n.badge}
                    </span>
                    <span className="font-black text-slate-900">{n.title}</span>
                  </div>
                  <p className="text-slate-700">{n.message}</p>
                  <p className="text-[10px] text-slate-400">
                    By: {n.created_by || "Admin"} • {new Date(n.created_at).toLocaleString("en-IN")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(n.id)}
                  aria-label="Delete notification"
                  className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
