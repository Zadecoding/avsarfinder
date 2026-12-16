import crypto from "node:crypto";
import { sanitizeSlug } from "@/lib/security/sanitizer";
import type { ExtractedOpportunityCandidate } from "./parsers";

export function computeOpportunityHash(candidate: ExtractedOpportunityCandidate): string {
  const payload = JSON.stringify({
    title: candidate.title.trim().toLowerCase(),
    summary: candidate.summary.trim().toLowerCase(),
    authority: candidate.authorityName.trim().toLowerCase(),
    deadline: candidate.applicationDeadline ?? "",
    pdfUrl: candidate.pdfUrl ?? "",
    hints: candidate.eligibilityHints ?? {},
  });
  return crypto.createHash("sha256").update(payload).digest("hex");
}

export function generateOpportunitySlug(title: string, canonicalUrl: string): string {
  const base = sanitizeSlug(title) || "government-opportunity";
  const shortHash = crypto
    .createHash("sha256")
    .update(canonicalUrl)
    .digest("hex")
    .slice(0, 8);
  return `${base}-${shortHash}`;
}

export function detectChangedFields(
  existing: {
    title?: string | null;
    summary?: string | null;
    application_deadline?: string | null;
    pdf_url?: string | null;
    official_notification_url?: string | null;
  },
  candidate: ExtractedOpportunityCandidate
): string[] {
  const changed: string[] = [];
  if ((existing.title ?? "") !== candidate.title) changed.push("title");
  if ((existing.summary ?? "") !== candidate.summary) changed.push("summary");
  if ((existing.application_deadline ?? null) !== (candidate.applicationDeadline ?? null)) {
    changed.push("application_deadline");
  }
  if ((existing.pdf_url ?? null) !== (candidate.pdfUrl ?? null)) changed.push("pdf_url");
  if ((existing.official_notification_url ?? null) !== (candidate.officialNotificationUrl ?? null)) {
    changed.push("official_notification_url");
  }
  return changed;
}

/**
 * Intelligent crawl scheduling based on reliability, failure history,
 * upcoming deadlines, and discovery yield.
 */
export function computeAdaptiveCrawlMinutes(params: {
  baseFrequencyMinutes: number;
  consecutiveFailures: number;
  opportunitiesFound: number;
  hasImminentDeadline: boolean;
}): number {
  const {
    baseFrequencyMinutes,
    consecutiveFailures,
    opportunitiesFound,
    hasImminentDeadline,
  } = params;

  if (consecutiveFailures > 0) {
    // Exponential backoff capped at 7 days (10080 mins)
    const backoff = baseFrequencyMinutes * Math.pow(2, Math.min(consecutiveFailures, 5));
    return Math.min(Math.round(backoff), 10080);
  }

  let next = baseFrequencyMinutes;
  if (hasImminentDeadline) {
    next = Math.min(next, 120); // Check every 2 hours when deadlines are close
  } else if (opportunitiesFound > 0) {
    next = Math.max(60, Math.round(baseFrequencyMinutes * 0.75));
  }

  return Math.max(15, Math.min(next, 10080));
}
