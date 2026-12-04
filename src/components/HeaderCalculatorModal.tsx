"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Calculator,
  Check,
  Copy,
  Delete,
  History,
  IndianRupee,
  RotateCcw,
  X,
} from "lucide-react";
import type { PlatformConfigRow } from "./AdminTypes";

interface HeaderCalculatorModalProps {
  open: boolean;
  onClose: () => void;
  platformConfig?: PlatformConfigRow | null;
}

/** Safe recursive-descent math evaluator supporting +, -, *, /, %, decimals & parens (no eval). */
function evaluateMathExpression(raw: string): number | null {
  const cleaned = raw
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/\s+/g, "");
  if (!cleaned) return 0;

  let pos = 0;

  const parseExpr = (): number => {
    let val = parseTerm();
    while (pos < cleaned.length && (cleaned[pos] === "+" || cleaned[pos] === "-")) {
      const op = cleaned[pos++];
      const rhs = parseTerm();
      val = op === "+" ? val + rhs : val - rhs;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parseFactor();
    while (
      pos < cleaned.length &&
      (cleaned[pos] === "*" || cleaned[pos] === "/" || cleaned[pos] === "%")
    ) {
      const op = cleaned[pos++];
      const rhs = parseFactor();
      if (op === "*") val *= rhs;
      else if (op === "/") {
        if (rhs === 0) throw new Error("Divide by zero");
        val /= rhs;
      } else {
        val = (val * rhs) / 100;
      }
    }
    return val;
  };

  const parseFactor = (): number => {
    if (cleaned[pos] === "+") {
      pos++;
      return parseFactor();
    }
    if (cleaned[pos] === "-") {
      pos++;
      return -parseFactor();
    }
    if (cleaned[pos] === "(") {
      pos++;
      const inner = parseExpr();
      if (cleaned[pos] === ")") pos++;
      return inner;
    }
    const start = pos;
    while (pos < cleaned.length && /[\d.]/.test(cleaned[pos])) {
      pos++;
    }
    if (start === pos) throw new Error("Invalid token");
    const num = Number(cleaned.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error("Invalid number");
    return num;
  };

  try {
    const out = parseExpr();
    if (pos !== cleaned.length || !Number.isFinite(out)) return null;
    return Math.round(out * 10000) / 10000;
  } catch {
    return null;
  }
}

export default function HeaderCalculatorModal({
  open,
  onClose,
  platformConfig,
}: HeaderCalculatorModalProps) {
  const [mode, setMode] = useState<"standard" | "revenue">("standard");
  const [expr, setExpr] = useState("0");
  const [resultPreview, setResultPreview] = useState<string>("0");
  const [history, setHistory] = useState<Array<{ expr: string; ans: string }>>([]);
  const [copied, setCopied] = useState(false);

  // Dynamic Me-Kisan Revenue / Margin Calculator state
  const [itemTotal, setItemTotal] = useState("1000");
  const [distanceKm, setDistanceKm] = useState("2");
  const [commPct, setCommPct] = useState(
    String(platformConfig?.default_commission_percentage ?? 5)
  );
  const [platformFee, setPlatformFee] = useState(
    String(platformConfig?.platform_fee ?? 5)
  );
  const [perKmFee, setPerKmFee] = useState(
    String(platformConfig?.per_km_delivery_fee ?? 25)
  );
  const [gstPct, setGstPct] = useState("5");

  useEffect(() => {
    if (!platformConfig) return;
    setCommPct(String(platformConfig.default_commission_percentage ?? 5));
    setPlatformFee(String(platformConfig.platform_fee ?? 5));
    setPerKmFee(String(platformConfig.per_km_delivery_fee ?? 25));
  }, [platformConfig]);

  useEffect(() => {
    const val = evaluateMathExpression(expr);
    if (val !== null) {
      setResultPreview(val.toLocaleString("en-IN", { maximumFractionDigits: 4 }));
    }
  }, [expr]);

  const appendToken = useCallback((tok: string) => {
    setExpr((prev) => {
      if (prev === "0" && /^\d$/.test(tok)) return tok;
      if (prev === "0" && tok === ".") return "0.";
      const isOp = ["+", "-", "×", "÷", "%"].includes(tok);
      const lastChar = prev.slice(-1);
      if (isOp && ["+", "-", "×", "÷", "%"].includes(lastChar)) {
        return prev.slice(0, -1) + tok;
      }
      return prev + tok;
    });
  }, []);

  const handleEquals = useCallback(() => {
    const val = evaluateMathExpression(expr);
    if (val === null) return;
    const formatted = String(val);
    setHistory((prev) => [{ expr, ans: formatted }, ...prev].slice(0, 6));
    setExpr(formatted);
  }, [expr]);

  const handleBackspace = useCallback(() => {
    setExpr((prev) => (prev.length <= 1 ? "0" : prev.slice(0, -1)));
  }, []);

  const handleClear = useCallback(() => {
    setExpr("0");
    setResultPreview("0");
  }, []);

  useEffect(() => {
    if (!open || mode !== "standard") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (/^[0-9.]$/.test(e.key)) {
        e.preventDefault();
        appendToken(e.key);
      } else if (e.key === "+" || e.key === "-" || e.key === "%") {
        e.preventDefault();
        appendToken(e.key);
      } else if (e.key === "*") {
        e.preventDefault();
        appendToken("×");
      } else if (e.key === "/") {
        e.preventDefault();
        appendToken("÷");
      } else if (e.key === "(" || e.key === ")") {
        e.preventDefault();
        appendToken(e.key);
      } else if (e.key === "Enter" || e.key === "=") {
        e.preventDefault();
        handleEquals();
      } else if (e.key === "Backspace") {
        e.preventDefault();
        handleBackspace();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, mode, appendToken, handleEquals, handleBackspace, onClose]);

  if (!open) return null;

  // Dynamic Me-Kisan Profit / Revenue computation
  const numItem = Math.max(0, Number(itemTotal || 0));
  const numKm = Math.max(0, Number(distanceKm || 0));
  const numCommPct = Math.max(0, Number(commPct || 0));
  const numPlatFee = Math.max(0, Number(platformFee || 0));
  const numPerKm = Math.max(0, Number(perKmFee || 0));
  const numGstPct = Math.max(0, Number(gstPct || 0));

  const commissionAmt = Math.round(((numItem * numCommPct) / 100) * 100) / 100;
  const deliveryFeeTotal = numKm > 0 ? Math.max(numPerKm, Math.round(numKm * numPerKm)) : 0;
  const companyDeliveryShare = Math.round(deliveryFeeTotal * 0.25 * 100) / 100;
  const riderPayout = Math.max(0, Math.round((deliveryFeeTotal - companyDeliveryShare) * 100) / 100);
  const sellerNet = Math.max(0, Math.round((numItem - commissionAmt) * 100) / 100);
  const grossCompanyRev =
    Math.round((commissionAmt + numPlatFee + companyDeliveryShare) * 100) / 100;
  const gstAmt = Math.round(grossCompanyRev * (numGstPct / 100) * 100) / 100;
  const netCompanyRev = Math.round((grossCompanyRev - gstAmt) * 100) / 100;

  const copyCurrentValue = async () => {
    try {
      await navigator.clipboard.writeText(
        mode === "standard" ? resultPreview.replace(/,/g, "") : String(grossCompanyRev)
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const keys: Array<{
    label: string;
    val?: string;
    type: "num" | "op" | "action" | "eq";
    span?: number;
  }> = [
    { label: "AC", type: "action" },
    { label: "(", val: "(", type: "op" },
    { label: ")", val: ")", type: "op" },
    { label: "÷", val: "÷", type: "op" },
    { label: "7", val: "7", type: "num" },
    { label: "8", val: "8", type: "num" },
    { label: "9", val: "9", type: "num" },
    { label: "×", val: "×", type: "op" },
    { label: "4", val: "4", type: "num" },
    { label: "5", val: "5", type: "num" },
    { label: "6", val: "6", type: "num" },
    { label: "-", val: "-", type: "op" },
    { label: "1", val: "1", type: "num" },
    { label: "2", val: "2", type: "num" },
    { label: "3", val: "3", type: "num" },
    { label: "+", val: "+", type: "op" },
    { label: "0", val: "0", type: "num" },
    { label: ".", val: ".", type: "num" },
    { label: "%", val: "%", type: "op" },
    { label: "=", type: "eq" },
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center sm:items-start sm:justify-end bg-black/50 backdrop-blur-[2px] p-3 sm:p-6 sm:pt-16"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[370px] rounded-3xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-[#0F1E16] text-slate-900 dark:text-emerald-50 shadow-2xl overflow-hidden"
      >
        {/* Top Bar */}
        <div className="bg-gradient-to-r from-[#0F2919] via-[#174228] to-[#1B5E20] px-4 py-3 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-[#FDD835] text-[#142815] flex items-center justify-center shadow">
              <Calculator className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-black tracking-tight leading-none">
                Me-Kisan Smart Calc
              </p>
              <p className="text-[10px] text-[#8BC34A] font-bold mt-0.5">
                Standard + Company Margin
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void copyCurrentValue()}
              title="Copy result"
              className="rounded-lg bg-white/15 p-1.5 hover:bg-white/25"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#FDD835]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close calculator"
              className="rounded-lg bg-white/15 p-1.5 hover:bg-white/25"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-[#09130D] p-1.5">
          <button
            type="button"
            onClick={() => setMode("standard")}
            className={`rounded-xl py-1.5 text-[11px] font-black transition ${
              mode === "standard"
                ? "bg-white dark:bg-[#183324] text-[#14532D] dark:text-[#FDD835] shadow-sm"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            Standard Calc
          </button>
          <button
            type="button"
            onClick={() => setMode("revenue")}
            className={`rounded-xl py-1.5 text-[11px] font-black transition flex items-center justify-center gap-1 ${
              mode === "revenue"
                ? "bg-white dark:bg-[#183324] text-[#14532D] dark:text-[#FDD835] shadow-sm"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            <IndianRupee className="h-3 w-3" />
            <span>Margin & GST</span>
          </button>
        </div>

        {mode === "standard" ? (
          <div className="p-3.5 space-y-3">
            {/* Dynamic Display */}
            <div className="rounded-2xl border border-slate-200 dark:border-emerald-900 bg-slate-50 dark:bg-[#09130D] px-3.5 py-3 text-right space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={handleBackspace}
                  aria-label="Backspace"
                  className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#15281D] border border-slate-200 dark:border-emerald-800 px-2 py-0.5 font-bold text-slate-600 dark:text-slate-300"
                >
                  <Delete className="h-3 w-3" />
                  <span>Del</span>
                </button>
                <span className="font-mono text-slate-500 dark:text-slate-400 truncate">
                  {expr}
                </span>
              </div>
              <p className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-[#14532D] dark:text-[#FDD835] truncate">
                {resultPreview}
              </p>
            </div>

            {/* History Pills */}
            {history.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <History className="h-3 w-3 text-slate-400 shrink-0" />
                {history.map((h, i) => (
                  <button
                    key={`${h.expr}-${i}`}
                    type="button"
                    onClick={() => setExpr(h.ans)}
                    className="shrink-0 rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-[10px] font-bold text-emerald-900 dark:text-emerald-200"
                  >
                    {h.expr} = {h.ans}
                  </button>
                ))}
              </div>
            )}

            {/* Tactile Modern Keypad */}
            <div className="grid grid-cols-4 gap-2">
              {keys.map((k) => {
                const baseCls =
                  k.type === "eq"
                    ? "bg-gradient-to-br from-[#14532D] to-[#1B5E20] text-[#FDD835] shadow-md hover:brightness-110"
                    : k.type === "action"
                    ? "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 hover:bg-rose-200"
                    : k.type === "op"
                    ? "bg-emerald-100 dark:bg-[#173624] text-[#14532D] dark:text-[#8BC34A] hover:bg-emerald-200"
                    : "bg-slate-100 dark:bg-[#15281D] text-slate-900 dark:text-white hover:bg-slate-200";
                return (
                  <button
                    key={k.label}
                    type="button"
                    onClick={() => {
                      if (k.type === "action") handleClear();
                      else if (k.type === "eq") handleEquals();
                      else if (k.val) appendToken(k.val);
                    }}
                    className={`h-11 rounded-2xl text-sm font-black transition active:scale-95 ${baseCls}`}
                  >
                    {k.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-3.5 space-y-3 text-xs">
            {/* Interactive Margin Inputs */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                  Item Order Value (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={itemTotal}
                  onChange={(e) => setItemTotal(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-emerald-800 bg-slate-50 dark:bg-[#09130D] px-2.5 py-1.5 font-extrabold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                  Distance (km)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={distanceKm}
                  onChange={(e) => setDistanceKm(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-emerald-800 bg-slate-50 dark:bg-[#09130D] px-2.5 py-1.5 font-extrabold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                  Commission (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  value={commPct}
                  onChange={(e) => setCommPct(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-emerald-800 bg-slate-50 dark:bg-[#09130D] px-2.5 py-1.5 font-extrabold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                  Platform Fee (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={platformFee}
                  onChange={(e) => setPlatformFee(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-emerald-800 bg-slate-50 dark:bg-[#09130D] px-2.5 py-1.5 font-extrabold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                  Delivery ₹ / km
                </label>
                <input
                  type="number"
                  min={0}
                  value={perKmFee}
                  onChange={(e) => setPerKmFee(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-emerald-800 bg-slate-50 dark:bg-[#09130D] px-2.5 py-1.5 font-extrabold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                  GST on Revenue (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={28}
                  value={gstPct}
                  onChange={(e) => setGstPct(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-emerald-800 bg-slate-50 dark:bg-[#09130D] px-2.5 py-1.5 font-extrabold"
                />
              </div>
            </div>

            {/* Live Company Breakdown */}
            <div className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-[#09130D] p-3 space-y-1.5">
              <div className="flex justify-between">
                <span className="font-semibold text-slate-600 dark:text-slate-400">
                  Seller Commission ({numCommPct}%):
                </span>
                <span className="font-black">₹{commissionAmt}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-600 dark:text-slate-400">
                  Platform Fee:
                </span>
                <span className="font-black">₹{numPlatFee}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-600 dark:text-slate-400">
                  Company 25% Delivery Share:
                </span>
                <span className="font-black">₹{companyDeliveryShare}</span>
              </div>
              <div className="flex justify-between border-t border-emerald-200 dark:border-emerald-900 pt-1.5 text-sm">
                <span className="font-black text-[#14532D] dark:text-[#FDD835]">
                  Company Gross Revenue:
                </span>
                <span className="font-black text-[#14532D] dark:text-[#FDD835]">
                  ₹{grossCompanyRev}
                </span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>After {numGstPct}% GST (₹{gstAmt}):</span>
                <span className="font-bold text-emerald-700 dark:text-emerald-300">
                  Net ₹{netCompanyRev}
                </span>
              </div>
              <div className="flex justify-between border-t border-dashed border-emerald-200 dark:border-emerald-900 pt-1 text-[10px] text-slate-500">
                <span>Seller Net: ₹{sellerNet}</span>
                <span>Rider Share (75%): ₹{riderPayout}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setItemTotal("1000");
                setDistanceKm("2");
                setGstPct("5");
              }}
              className="w-full inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 dark:border-emerald-800 py-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset Quick Calculator</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
