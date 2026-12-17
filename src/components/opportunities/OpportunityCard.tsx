"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  GraduationCap,
  HelpCircle,
  MapPin,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { findRegionByCodeOrSlug, OPPORTUNITY_TYPE_LABELS } from "@/lib/constants/india";
import { stripMarkdownAndBoilerplate } from "@/lib/search/quality-filter";
import type {
  AiEligibilityExplanation,
  EligibilityEvaluationResult,
  EligibilityMatchStatus,
  OfficialVerificationStatus,
  OpportunityRecord,
  OpportunityType,
} from "@/types/domain";

interface OpportunityCardProps {
  opportunity: OpportunityRecord;
  eligibility: EligibilityEvaluationResult;
  initialAiExplanation?: AiEligibilityExplanation | null;
  initialSaved?: boolean;
  onToggleSave?: (opportunityId: string, saved: boolean) => Promise<void> | void;
}

const ELIGIBILITY_STYLES: Record<
  EligibilityMatchStatus,
  { label: string; badgeClass: string; icon: React.ComponentType<{ className?: string }> }
> = {
  eligible: {
    label: "Eligible",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
    icon: CheckCircle2,
  },
  potentially_eligible: {
    label: "Good Match",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200/80",
    icon: AlertCircle,
  },
  requires_more_info: {
    label: "Check Details",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200/80",
    icon: HelpCircle,
  },
  not_eligible: {
    label: "Not Eligible",
    badgeClass: "bg-slate-100 text-slate-600 border-slate-200",
    icon: XCircle,
  },
};

const TYPE_PILL_STYLE: Record<OpportunityType, string> = {
  job: "bg-[#0b192c] text-white",
  scheme: "bg-indigo-700 text-white",
  scholarship: "bg-emerald-700 text-white",
  fellowship: "bg-violet-700 text-white",
  apprenticeship: "bg-amber-700 text-white",
  admission: "bg-sky-700 text-white",
  training: "bg-cyan-700 text-white",
  grant: "bg-teal-700 text-white",
  other: "bg-slate-700 text-white",
};

const OFFICIAL_VER_BADGE: Record<OfficialVerificationStatus, { label: string; className: string }> = {
  VERIFIED_OFFICIAL: {
    label: "Verified Official",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  OFFICIAL_SOURCE_FOUND: {
    label: "Official Portal",
    className: "bg-teal-50 text-teal-700 border-teal-200",
  },
  SECONDARY_SOURCE_ONLY: {
    label: "Verify Official Notice",
    className: "bg-amber-50 text-amber-700 border-amber-200",
  },
  NEEDS_REVIEW: {
    label: "Public Source",
    className: "bg-slate-100 text-slate-700 border-slate-200",
  },
  SOURCE_UNAVAILABLE: {
    label: "Source Unavailable",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
  EXPIRED: {
    label: "Expired",
    className: "bg-rose-100 text-rose-800 border-rose-300",
  },
  WITHDRAWN: {
    label: "Withdrawn",
    className: "bg-rose-100 text-rose-800 border-rose-300",
  },
  UNKNOWN: {
    label: "Public Listing",
    className: "bg-slate-100 text-slate-600 border-slate-200",
  },
};

function formatDate(iso?: string | null): string {
  if (!iso) return "See official notice";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "See official notice";
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getSafeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

export function OpportunityCard({
  opportunity,
  eligibility,
  initialAiExplanation = null,
  initialSaved = false,
  onToggleSave,
}: OpportunityCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [saved, setSaved] = useState(initialSaved);
  const [saving, setSaving] = useState(false);
  const [aiExplanation, setAiExplanation] = useState<AiEligibilityExplanation | null>(
    initialAiExplanation
  );
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);

  const eligMeta = ELIGIBILITY_STYLES[eligibility.overallStatus];
  const EligIcon = eligMeta.icon;
  const offVerMeta =
    OFFICIAL_VER_BADGE[opportunity.officialVerificationStatus ?? "NEEDS_REVIEW"];
  const typeMeta = OPPORTUNITY_TYPE_LABELS[opportunity.opportunityType] ?? OPPORTUNITY_TYPE_LABELS.other;
  const typePillClass = TYPE_PILL_STYLE[opportunity.opportunityType] ?? TYPE_PILL_STYLE.other;
  const regionName = opportunity.isNational
    ? "All India (Central)"
    : opportunity.locationText ||
      findRegionByCodeOrSlug(opportunity.stateCode)?.name ||
      opportunity.stateCode ||
      "State Level";

  const qualificationSummary =
    opportunity.aiExtractedData?.qualification ||
    opportunity.eligibilityRules?.acceptedEducationLevels?.join(", ") ||
    opportunity.eligibilityRules?.minEducationLevel ||
    "Any / Official Notice";

  const officialApplyUrl =
    getSafeExternalUrl(opportunity.officialApplicationUrl) ||
    getSafeExternalUrl(opportunity.officialNotificationUrl) ||
    getSafeExternalUrl(opportunity.sourceUrl);
  const officialHost = officialApplyUrl
    ? new URL(officialApplyUrl).hostname.replace(/^www\./, "")
    : null;
  const safePdfUrl = getSafeExternalUrl(opportunity.pdfUrl);

  async function handleSaveClick() {
    if (!onToggleSave || saving) return;
    setSaving(true);
    try {
      const next = !saved;
      await onToggleSave(opportunity.id, next);
      setSaved(next);
    } finally {
      setSaving(false);
    }
  }

  async function requestAiExplanation() {
    if (loadingAi || aiExplanation) return;
    setLoadingAi(true);
    setAiNote(null);
    try {
      const res = await fetch("/api/matching/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ opportunityId: opportunity.id }),
      });
      const json = (await res.json()) as {
        explanation?: AiEligibilityExplanation | null;
        skippedReason?: string;
        error?: string;
      };
      if (res.ok && json.explanation) {
        setAiExplanation(json.explanation);
      } else {
        setAiNote(json.skippedReason || json.error || "AI explanation unavailable.");
      }
    } finally {
      setLoadingAi(false);
    }
  }

  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      className="group relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_3px_rgba(11,25,44,0.04)] transition-all duration-200 hover:border-blue-300 hover:shadow-[0_14px_30px_-12px_rgba(37,99,235,0.16)] sm:p-6"
    >
      {/* Top Badge Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full px-3 py-0.5 text-[11px] font-bold tracking-wide uppercase ${typePillClass}`}
          >
            {typeMeta.label}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${offVerMeta.className}`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {offVerMeta.label}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${eligMeta.badgeClass}`}
          >
            <EligIcon className="h-3.5 w-3.5" />
            {eligMeta.label}
          </span>
        </div>

        {onToggleSave && (
          <button
            type="button"
            onClick={handleSaveClick}
            disabled={saving}
            aria-label={saved ? "Remove from saved opportunities" : "Save opportunity"}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              saved
                ? "border-blue-200 bg-blue-50 text-blue-700"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {saved ? (
              <>
                <BookmarkCheck className="h-3.5 w-3.5" /> Saved
              </>
            ) : (
              <>
                <Bookmark className="h-3.5 w-3.5" /> Save
              </>
            )}
          </button>
        )}
      </div>

      {/* Title & Department */}
      <h3 className="font-display mt-3.5 text-lg font-bold leading-snug text-[#0b192c] transition-colors group-hover:text-blue-700 sm:text-xl">
        {officialApplyUrl ? (
          <a
            href={officialApplyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="line-clamp-2"
          >
            {opportunity.title}
          </a>
        ) : (
          <Link href={`/opportunities/${opportunity.slug}`} className="line-clamp-2">
            {opportunity.title}
          </Link>
        )}
      </h3>

      <p className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-slate-600">
        <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
        <span className="min-w-0 break-words">{opportunity.authorityName}</span>
      </p>

      {opportunity.summary && (
        <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-slate-600">
          {stripMarkdownAndBoilerplate(opportunity.summary)}
        </p>
      )}

      {/* Key Highlight Strip */}
      <div className="mt-4 grid gap-2.5 rounded-xl border border-slate-200/75 bg-slate-50/80 px-3.5 py-2.5 text-xs sm:grid-cols-3">
        <div className="flex items-center gap-2 text-slate-700">
          <MapPin className="h-4 w-4 shrink-0 text-blue-600" />
          <div className="min-w-0">
            <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">
              Location
            </span>
            <span className="block truncate font-semibold text-[#0b192c]">{regionName}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 text-slate-700">
          <GraduationCap className="h-4 w-4 shrink-0 text-blue-600" />
          <div className="min-w-0">
            <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">
              Qualification
            </span>
            <span className="block truncate font-semibold capitalize text-[#0b192c]">
              {qualificationSummary}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 text-slate-700">
          <Calendar className="h-4 w-4 shrink-0 text-blue-600" />
          <div className="min-w-0">
            <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">
              Deadline
            </span>
            <span
              className={`block truncate font-semibold ${
                opportunity.applicationDeadline ? "text-rose-700" : "text-[#0b192c]"
              }`}
            >
              {formatDate(opportunity.applicationDeadline)}
            </span>
          </div>
        </div>
      </div>

      {/* Match Insight */}
      <div className="mt-3.5 rounded-xl border border-blue-100/80 bg-blue-50/40 px-3.5 py-2.5">
        <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 break-words text-xs font-medium text-slate-700">
            {eligibility.summaryReason}
          </p>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
          >
            {expanded ? "Hide" : "Why you match"}
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>

        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="mt-3 space-y-2 border-t border-blue-100 pt-3">
                {eligibility.criteria.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Inspect the official portal notice for full qualification and age criteria.
                  </p>
                ) : (
                  eligibility.criteria.map((c) => (
                    <div
                      key={c.criterion}
                      className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200/70 bg-white px-3 py-2 text-xs sm:flex-nowrap sm:gap-3"
                    >
                      <div className="min-w-0 break-words">
                        <span className="font-semibold text-[#0b192c]">{c.label}: </span>
                        <span className="text-slate-600">{c.reason}</span>
                      </div>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          c.status === "pass"
                            ? "bg-emerald-100 text-emerald-700"
                            : c.status === "fail"
                              ? "bg-rose-100 text-rose-700"
                              : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                  ))
                )}

                {aiExplanation ? (
                  <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-indigo-900">
                      <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                      AI Eligibility Breakdown
                    </div>
                    <p className="mt-1.5 text-slate-700">{aiExplanation.whyMatches}</p>
                    {aiExplanation.supportingClause && (
                      <p className="mt-1.5 rounded bg-white/80 px-2 py-1 text-[11px] text-slate-600">
                        <strong>Clause Reference:</strong> {aiExplanation.supportingClause}
                      </p>
                    )}
                    <p className="mt-2 text-[10px] italic text-indigo-800">
                      {aiExplanation.disclaimer}
                    </p>
                  </div>
                ) : (
                  eligibility.requiresAiInterpretation && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={requestAiExplanation}
                        disabled={loadingAi}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {loadingAi
                          ? "Analyzing with Gemini AI..."
                          : "Explain Eligibility Rules with Gemini AI"}
                      </button>
                      {aiNote && <p className="mt-1 text-[11px] text-slate-500">{aiNote}</p>}
                    </div>
                  )
                )}

                <p className="text-[11px] italic text-slate-500">{eligibility.disclaimer}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Primary Action Footer */}
      <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {officialApplyUrl && (
            <a
              href={officialApplyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0b192c] to-blue-800 px-4 py-2.5 font-semibold text-white shadow-sm transition-all hover:from-blue-700 hover:to-blue-600 hover:shadow sm:w-auto"
            >
              Apply on Official Site <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          {officialHost && (
            <span className="max-w-full truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-600">
              {officialHost}
            </span>
          )}
          {safePdfUrl && safePdfUrl !== officialApplyUrl && (
            <a
              href={safePdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium text-slate-600 transition hover:bg-slate-100 hover:text-[#0b192c]"
            >
              <FileText className="h-3.5 w-3.5" /> Official PDF
            </a>
          )}
        </div>
        {!opportunity.isEphemeralLiveResult && (
          <Link
            href={`/opportunities/${opportunity.slug}`}
            className="inline-flex items-center rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#0b192c] transition hover:bg-blue-600 hover:text-white"
          >
            View Eligibility Details
          </Link>
        )}
      </div>
    </motion.article>
  );
}
