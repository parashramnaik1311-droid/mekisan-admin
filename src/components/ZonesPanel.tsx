"use client";

import React, { useEffect, useState } from "react";
import { CloudRain, MapPin, Plus, Trash2, Zap } from "lucide-react";

interface ZonesPanelProps {
  onNotify: (msg: string, type?: "ok" | "err") => void;
}

interface DeliveryZoneRow {
  id: string;
  zone_name: string;
  city: string;
  district: string;
  center_lat: number;
  center_lng: number;
  radius_km: number;
  base_fee: number;
  per_km_fee: number;
  surge_multiplier: number;
  rain_charge: number;
  peak_hour_charge: number;
  is_active: boolean;
}

interface ShopRadiusRow {
  id: string;
  shop_name: string;
  village: string;
  district: string;
  delivery_radius_km?: number;
}

export default function ZonesPanel({ onNotify }: ZonesPanelProps) {
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [zones, setZones] = useState<DeliveryZoneRow[]>([]);
  const [shops, setShops] = useState<ShopRadiusRow[]>([]);
  const [radiusDraft, setRadiusDraft] = useState<Record<string, string>>({});

  const [zName, setZName] = useState("");
  const [zCity, setZCity] = useState("");
  const [zDistrict, setZDistrict] = useState("");
  const [zRadius, setZRadius] = useState("15");
  const [zBase, setZBase] = useState("20");
  const [zPerKm, setZPerKm] = useState("25");
  const [zSurge, setZSurge] = useState("1.0");
  const [zRain, setZRain] = useState("0");
  const [zPeak, setZPeak] = useState("0");

  const loadZones = async () => {
    try {
      const res = await fetch("/api/admin/zones");
      const json = (await res.json()) as {
        migrationMissing?: boolean;
        zones?: DeliveryZoneRow[];
        shops?: ShopRadiusRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load");
      setMigrationMissing(Boolean(json.migrationMissing));
      setZones(json.zones ?? []);
      setShops(json.shops ?? []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Load failed", "err");
    }
  };

  useEffect(() => {
    void loadZones();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createZone = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/admin/zones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          zone_name: zName,
          city: zCity,
          district: zDistrict,
          center_lat: 19.7515,
          center_lng: 75.7139,
          radius_km: Number(zRadius),
          base_fee: Number(zBase),
          per_km_fee: Number(zPerKm),
          surge_multiplier: Number(zSurge),
          rain_charge: Number(zRain),
          peak_hour_charge: Number(zPeak),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Failed");
      setZName("");
      setZCity("");
      onNotify("Delivery Zone added!");
      await loadZones();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Create failed", "err");
    }
  };

  return (
    <div className="space-y-5">
      {migrationMissing && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900">
          Run <code>supabase/migrations/018_admin_control_center.sql</code> in Supabase SQL Editor to persist City/Zone maps & surge rules.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form onSubmit={createZone} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <MapPin className="h-4 w-4 text-[#1B5E20]" />
            Add Service Area / City / Zone & Surge Pricing
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              placeholder="Zone Name (e.g. Nashik Central)"
              value={zName}
              onChange={(e) => setZName(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 font-semibold"
            />
            <input
              required
              placeholder="City / Taluka"
              value={zCity}
              onChange={(e) => setZCity(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 font-semibold"
            />
            <input
              placeholder="District"
              value={zDistrict}
              onChange={(e) => setZDistrict(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 font-semibold"
            />
            <input
              type="number"
              placeholder="Radius (km)"
              value={zRadius}
              onChange={(e) => setZRadius(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
            <input
              type="number"
              placeholder="Base Fee ₹"
              value={zBase}
              onChange={(e) => setZBase(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
            <input
              type="number"
              placeholder="Per-KM Fee ₹"
              value={zPerKm}
              onChange={(e) => setZPerKm(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
            <input
              type="number"
              step="0.1"
              placeholder="Surge Multiplier (e.g. 1.2)"
              value={zSurge}
              onChange={(e) => setZSurge(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
            <input
              type="number"
              placeholder="Rain Charge ₹"
              value={zRain}
              onChange={(e) => setZRain(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </div>
          <input
            type="number"
            placeholder="Peak Hour Extra Charge ₹"
            value={zPeak}
            onChange={(e) => setZPeak(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
          />
          <button type="submit" className="w-full rounded-xl bg-[#14532D] py-2.5 font-black text-white flex items-center justify-center gap-1">
            <Plus className="h-4 w-4" /> Add Service Zone
          </button>
        </form>

        <div className="space-y-2.5">
          {zones.map((z) => (
            <div key={z.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-black text-slate-900">
                    {z.zone_name} ({z.city})
                  </p>
                  <p className="text-slate-500">
                    Radius: {z.radius_km} km • Base ₹{z.base_fee} + ₹{z.per_km_fee}/km
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch("/api/admin/zones", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ target: "zone", id: z.id, is_active: !z.is_active }),
                      });
                      await loadZones();
                    }}
                    className={`rounded-lg px-2.5 py-1 font-extrabold ${
                      z.is_active ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {z.is_active ? "ACTIVE" : "OFF"}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(`/api/admin/zones?id=${z.id}`, { method: "DELETE" });
                      await loadZones();
                    }}
                    className="text-rose-600 p-1"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 text-amber-900">
                  <Zap className="h-3 w-3" /> Surge {z.surge_multiplier}x
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-0.5 text-blue-800">
                  <CloudRain className="h-3 w-3" /> Rain +₹{z.rain_charge}
                </span>
                <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-slate-700">
                  Peak +₹{z.peak_hour_charge}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Delivery Radius per Vendor */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-black text-slate-900">
          Delivery Radius per Vendor / Krushi Shop (km)
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {shops.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-2.5">
              <div className="min-w-0">
                <p className="font-bold text-slate-900 truncate">{s.shop_name}</p>
                <p className="text-[11px] text-slate-500">{s.district}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={radiusDraft[s.id] ?? String(s.delivery_radius_km ?? 15)}
                  onChange={(e) => setRadiusDraft((p) => ({ ...p, [s.id]: e.target.value }))}
                  className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 font-bold"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const res = await fetch("/api/admin/zones", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        target: "shop_radius",
                        shopId: s.id,
                        delivery_radius_km: Number(radiusDraft[s.id] ?? s.delivery_radius_km ?? 15),
                      }),
                    });
                    if (res.ok) onNotify(`Updated ${s.shop_name} radius!`);
                    else onNotify("Run migration 018 first.", "err");
                  }}
                  className="rounded-lg bg-[#14532D] px-2 py-1 text-[11px] font-bold text-white"
                >
                  km
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
