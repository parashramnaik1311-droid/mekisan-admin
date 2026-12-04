"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  Eye,
  Lock,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  X,
} from "lucide-react";

export interface KycDocSlotItem {
  key: string;
  label: string;
  url?: string | null;
  required?: boolean;
}

interface KycDocVerifierModalProps {
  open: boolean;
  entityType: "seller" | "partner";
  entityName: string;
  subTitle: string;
  docs: KycDocSlotItem[];
  consentAccepted?: boolean;
  autoCheck?: {
    passed?: boolean;
    score?: number;
    summary?: string;
    checks?: Array<{ key: string; label: string; ok: boolean; message: string }>;
  } | null;
  existingDocErrors?: Record<string, string> | null;
  busy?: boolean;
  onClose: () => void;
  onApprove: (payload: { verifiedDocs: string[] }) => Promise<void> | void;
  onReject: (payload: { reason: string; docErrors: Record<string, string> }) => Promise<void> | void;
}

export default function KycDocVerifierModal({
  open,
  entityType,
  entityName,
  subTitle,
  docs,
  consentAccepted,
  autoCheck,
  existingDocErrors,
  busy = false,
  onClose,
  onApprove,
  onReject,
}: KycDocVerifierModalProps) {
  const uploadedDocs = useMemo(
    () => docs.filter((d) => Boolean(d.url)),
    [docs]
  );

  const [verifiedMap, setVerifiedMap] = useState<Record<string, boolean>>({});
  const [flaggedErrors, setFlaggedErrors] = useState<Record<string, string>>(
    () => existingDocErrors || {}
  );
  const [overallReason, setOverallReason] = useState("");
  const [zoomDoc, setZoomDoc] = useState<KycDocSlotItem | null>(null);

  if (!open) return null;

  const missingRequired = docs.filter((d) => d.required && !d.url);
  const activeErrorEntries = Object.entries(flaggedErrors).filter(([, msg]) =>
    Boolean(msg && msg.trim())
  );
  const allUploadedVerified =
    uploadedDocs.length > 0 &&
    uploadedDocs.every((d) => Boolean(verifiedMap[d.key]) && !flaggedErrors[d.key]?.trim());
  const canApprove = missingRequired.length === 0 && activeErrorEntries.length === 0 && allUploadedVerified;

  const toggleVerifyDoc = (key: string) => {
    setVerifiedMap((prev) => {
      const nextVal = !prev[key];
      if (nextVal) {
        setFlaggedErrors((errs) => {
          const copy = { ...errs };
          delete copy[key];
          return copy;
        });
      }
      return { ...prev, [key]: nextVal };
    });
  };

  const setDocErrorMsg = (key: string, msg: string) => {
    setFlaggedErrors((prev) => ({ ...prev, [key]: msg }));
    if (msg.trim()) {
      setVerifiedMap((prev) => ({ ...prev, [key]: false }));
    }
  };

  const verifyAllUploaded = () => {
    const next: Record<string, boolean> = {};
    for (const d of uploadedDocs) {
      next[d.key] = true;
    }
    setVerifiedMap(next);
    setFlaggedErrors({});
  };

  const handleRejectClick = async () => {
    const errObj: Record<string, string> = {};
    for (const [k, v] of activeErrorEntries) {
      errObj[k] = v.trim();
    }
    for (const mr of missingRequired) {
      if (!errObj[mr.key]) {
        errObj[mr.key] = `${mr.label} is missing — please upload a clear document photo.`;
      }
    }
    const firstErrMsg = Object.values(errObj)[0] || "";
    const reasonText =
      overallReason.trim() ||
      (Object.keys(errObj).length > 0
        ? `Document verification issue: ${firstErrMsg}`
        : "Uploaded KYC documents failed verification. Please upload clear valid photos.");

    await onReject({
      reason: reasonText,
      docErrors: errObj,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5 select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-[#102016] shadow-2xl">
        {/* Sticky Header */}
        <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-emerald-900 bg-[#0F2919] px-4 py-3 sm:px-6 text-white">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FDD835] px-2.5 py-0.5 text-[10px] font-black uppercase text-[#142815]">
                <Eye className="h-3 w-3" /> VIEW-ONLY VERIFIER
              </span>
              <span className="text-xs font-bold text-[#8BC34A] uppercase">
                {entityType === "seller" ? "Vendor / Shop KYC" : "Delivery Partner KYC"}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-black truncate mt-0.5">{entityName}</h3>
            <p className="text-[11px] text-emerald-100/80 truncate">{subTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close verifier"
            className="rounded-xl bg-white/10 p-2 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4 text-xs">
          {/* Security Notice & Auto-Check Banner */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-amber-950 space-y-1">
              <p className="font-black flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-amber-700" />
                Protected View-Only Verification Mode
              </p>
              <p className="text-[11px] font-semibold">
                Documents are view-only for verification (download & right-click disabled). Consent Accepted:{" "}
                <strong>{consentAccepted ? "YES ✓" : "Legacy / Pending"}</strong>
              </p>
            </div>

            <div
              className={`rounded-2xl border p-3 space-y-1 ${
                autoCheck?.passed === false
                  ? "border-rose-300 bg-rose-50 text-rose-900"
                  : "border-emerald-300 bg-emerald-50 text-emerald-950"
              }`}
            >
              <p className="font-black flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" />
                Automated Pre-Check:{" "}
                {autoCheck?.summary
                  ? autoCheck.passed === false
                    ? "FLAGGED ISSUES"
                    : `PASSED (${autoCheck.score ?? 100}%)`
                  : missingRequired.length > 0
                  ? `${missingRequired.length} Required Doc(s) Missing`
                  : "All Required Slots Present"}
              </p>
              <p className="text-[11px] font-semibold">
                {autoCheck?.summary ||
                  "Inspect each document below and mark Verified ✓ or Flag Error before approving."}
              </p>
            </div>
          </div>

          {missingRequired.length > 0 && (
            <div className="rounded-2xl border border-rose-300 bg-rose-50 p-3 text-rose-900 font-bold flex items-start gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
              <div>
                <p>Cannot Approve — Required Documents Missing:</p>
                <p className="text-[11px] mt-0.5">
                  {missingRequired.map((m) => m.label).join(", ")}
                </p>
              </div>
            </div>
          )}

          {/* Verify All Quick Action */}
          {uploadedDocs.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <span className="font-bold text-slate-700">
                Inspect each photo ({Object.values(verifiedMap).filter(Boolean).length}/{uploadedDocs.length} verified):
              </span>
              <button
                type="button"
                onClick={verifyAllUploaded}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 text-[11px] font-black text-white hover:bg-emerald-800"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Mark All Uploaded Docs Verified</span>
              </button>
            </div>
          )}

          {/* Document Cards Grid (View-Only with Watermark) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {docs.map((doc) => {
              const isVerified = Boolean(verifiedMap[doc.key]);
              const errVal = flaggedErrors[doc.key] || "";
              return (
                <div
                  key={doc.key}
                  className={`rounded-2xl border p-3 space-y-2.5 ${
                    errVal.trim()
                      ? "border-rose-400 bg-rose-50/40"
                      : isVerified
                      ? "border-emerald-400 bg-emerald-50/30"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-slate-900">
                      {doc.label} {doc.required ? "*" : "(Optional)"}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        !doc.url
                          ? "bg-slate-200 text-slate-600"
                          : errVal.trim()
                          ? "bg-rose-600 text-white"
                          : isVerified
                          ? "bg-emerald-600 text-white"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {!doc.url
                        ? "NOT UPLOADED"
                        : errVal.trim()
                        ? "PROBLEM FLAGGED"
                        : isVerified
                        ? "VERIFIED ✓"
                        : "NEEDS REVIEW"}
                    </span>
                  </div>

                  {doc.url ? (
                    <div
                      onClick={() => setZoomDoc(doc)}
                      onContextMenu={(e) => e.preventDefault()}
                      className="relative h-44 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-900 cursor-zoom-in group"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={doc.url}
                        alt={doc.label}
                        draggable={false}
                        onContextMenu={(e) => e.preventDefault()}
                        className="h-full w-full object-contain pointer-events-none select-none"
                      />
                      {/* Diagonal View-Only Watermark */}
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/10">
                        <span className="-rotate-12 rounded-lg bg-black/45 px-2.5 py-1 text-[10px] font-black tracking-widest text-white/80 uppercase">
                          VIEW ONLY • ME-KISAN KYC
                        </span>
                      </div>
                      <span className="pointer-events-none absolute bottom-2 right-2 rounded-lg bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white">
                        Tap to Zoom
                      </span>
                    </div>
                  ) : (
                    <div className="flex h-32 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-[11px] font-bold text-slate-400">
                      No document uploaded in this slot
                    </div>
                  )}

                  {/* Per-Document Admin Controls */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {doc.url && (
                      <button
                        type="button"
                        onClick={() => toggleVerifyDoc(doc.key)}
                        className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-black ${
                          isVerified
                            ? "bg-emerald-600 text-white"
                            : "border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{isVerified ? "Verified ✓" : "Verify Doc"}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setDocErrorMsg(
                          doc.key,
                          errVal
                            ? ""
                            : `${doc.label} is blurry, cropped, or unreadable — please upload a clear full photo.`
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-black ${
                        errVal
                          ? "bg-rose-600 text-white"
                          : "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                      }`}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>{errVal ? "Clear Flag" : "Flag Problem Here"}</span>
                    </button>
                  </div>

                  {errVal !== "" && (
                    <input
                      type="text"
                      value={errVal}
                      onChange={(e) => setDocErrorMsg(doc.key, e.target.value)}
                      placeholder={`Describe exact error for ${doc.label}...`}
                      className="w-full rounded-xl border border-rose-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-rose-800"
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Rejection Summary Note + Final Approve / Reject Actions */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
            <div>
              <label className="block text-[11px] font-black text-slate-700 mb-1">
                Overall Rejection Reason / Notification Message (if rejecting):
              </label>
              <input
                type="text"
                value={overallReason}
                onChange={(e) => setOverallReason(e.target.value)}
                placeholder="Optional summary shown in Partner/Seller Notification..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRejectClick()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"
              >
                <ShieldX className="h-4 w-4" />
                <span>Reject & Notify User (With Field Errors)</span>
              </button>

              <button
                type="button"
                disabled={busy || !canApprove}
                onClick={() =>
                  void onApprove({
                    verifiedDocs: uploadedDocs.map((d) => d.key),
                  })
                }
                title={
                  canApprove
                    ? "Approve KYC"
                    : "Verify all uploaded required documents above before approving KYC"
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B5E20] px-5 py-2.5 text-xs font-black text-white shadow-md hover:bg-[#14532D] disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <BadgeCheck className="h-4 w-4 text-[#FDD835]" />
                <span>
                  {busy
                    ? "Processing..."
                    : canApprove
                    ? "Confirm Verification & Approve KYC"
                    : "Verify All Docs Above to Approve"}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* View-Only Protected Zoom Lightbox */}
      {zoomDoc?.url && (
        <div
          onClick={() => setZoomDoc(null)}
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4 select-none"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl max-h-[88vh] w-full rounded-2xl border border-white/20 bg-slate-950 p-3 flex flex-col items-center gap-2"
          >
            <div className="w-full flex items-center justify-between text-white text-xs px-1">
              <span className="font-black">
                🔒 {zoomDoc.label} — View-Only KYC Inspection
              </span>
              <button
                type="button"
                onClick={() => setZoomDoc(null)}
                className="rounded-lg bg-white/15 p-1.5 hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="relative w-full max-h-[76vh] overflow-hidden rounded-xl flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={zoomDoc.url}
                alt={zoomDoc.label}
                draggable={false}
                onContextMenu={(e) => e.preventDefault()}
                className="max-h-[74vh] w-auto object-contain pointer-events-none select-none"
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="-rotate-12 rounded-xl bg-black/45 px-4 py-1.5 text-xs font-black tracking-widest text-white/75 uppercase">
                  VIEW ONLY • VERIFICATION USE ONLY • ME-KISAN OS
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
