import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  isOfficialIndianGovDomain,
  safeFetch,
  validateOutboundUrl,
} from "@/lib/security/url-validator";
import { sanitizeUntrustedText } from "@/lib/security/sanitizer";
import type { OfficialVerificationStatus } from "@/types/domain";

export interface VerificationResult {
  status: OfficialVerificationStatus;
  legacyVerificationStatus: "verified" | "pending" | "rejected";
  evidenceUrls: string[];
  checkedUrl: string;
  httpStatus?: number;
  notes: string;
  isExpired: boolean;
  isWithdrawn: boolean;
}

const WITHDRAWN_PATTERN =
  /\b(notification\s+withdrawn|recruitment\s+cancelled|advertisement\s+cancelled|stands\s+withdrawn|cancelled\s+due\s+to)\b/i;

/**
 * System A3: Deterministic Official Verification & Quality Control Engine.
 * Gemini never declares a record VERIFIED_OFFICIAL on its own.
 * Verification requires domain check + reachability/evidence check + status check.
 */
export async function verifyOpportunityRecord(params: {
  opportunityId?: string;
  previousStatus?: string | null;
  sourceUrl: string;
  officialNotificationUrl?: string | null;
  officialApplicationUrl?: string | null;
  applicationDeadline?: string | null;
  title?: string;
  summary?: string | null;
  probeRemote?: boolean;
}): Promise<VerificationResult> {
  const evidenceUrls: string[] = [];
  const targetUrl = params.officialNotificationUrl || params.sourceUrl;
  const domainInfo = isOfficialIndianGovDomain(targetUrl);
  const appDomainInfo = params.officialApplicationUrl
    ? isOfficialIndianGovDomain(params.officialApplicationUrl)
    : null;

  const combinedText = sanitizeUntrustedText(
    `${params.title ?? ""} ${params.summary ?? ""}`,
    4000
  );
  const isWithdrawn = WITHDRAWN_PATTERN.test(combinedText);
  const isExpired = Boolean(
    params.applicationDeadline &&
      !Number.isNaN(Date.parse(params.applicationDeadline)) &&
      new Date(params.applicationDeadline).getTime() < Date.now()
  );

  if (domainInfo.isStrictGov) evidenceUrls.push(targetUrl);
  if (appDomainInfo?.isStrictGov && params.officialApplicationUrl) {
    evidenceUrls.push(params.officialApplicationUrl);
  }

  let httpStatus: number | undefined;
  let remoteReachable = false;
  let remoteWithdrawn = false;

  if (params.probeRemote) {
    const check = await validateOutboundUrl(targetUrl);
    if (check.ok) {
      const fetched = await safeFetch(targetUrl, { timeoutMs: 10000, maxBytes: 512 * 1024 });
      httpStatus = fetched.status || undefined;
      remoteReachable = fetched.ok;
      if (fetched.text && WITHDRAWN_PATTERN.test(fetched.text.slice(0, 8000))) {
        remoteWithdrawn = true;
      }
    }
  }

  let status: OfficialVerificationStatus = "UNKNOWN";
  let legacyVerificationStatus: "verified" | "pending" | "rejected" = "pending";
  let notes = "";

  if (isWithdrawn || remoteWithdrawn) {
    status = "WITHDRAWN";
    legacyVerificationStatus = "rejected";
    notes = "Withdrawn or cancelled notice markers detected.";
  } else if (isExpired) {
    status = "EXPIRED";
    legacyVerificationStatus = domainInfo.isStrictGov ? "verified" : "pending";
    notes = "Application deadline has passed.";
  } else if (params.probeRemote && !remoteReachable && httpStatus && httpStatus >= 400) {
    status = "SOURCE_UNAVAILABLE";
    legacyVerificationStatus = "pending";
    notes = `Official URL returned HTTP ${httpStatus}.`;
  } else if (domainInfo.isStrictGov && (!params.probeRemote || remoteReachable)) {
    status = params.probeRemote ? "VERIFIED_OFFICIAL" : "OFFICIAL_SOURCE_FOUND";
    legacyVerificationStatus = "verified";
    notes = params.probeRemote
      ? `Verified official domain (${domainInfo.domain}) and reachable source (HTTP ${httpStatus ?? 200}).`
      : `Official government domain (${domainInfo.domain}) confirmed; pending live probe.`;
  } else if (appDomainInfo?.isStrictGov) {
    status = "OFFICIAL_SOURCE_FOUND";
    legacyVerificationStatus = "verified";
    notes = `Official application portal (${appDomainInfo.domain}) found.`;
  } else if (domainInfo.isOfficial) {
    status = "NEEDS_REVIEW";
    legacyVerificationStatus = "pending";
    notes = `Indian institutional/org domain (${domainInfo.domain}); queued for moderator review.`;
  } else {
    status = "SECONDARY_SOURCE_ONLY";
    legacyVerificationStatus = "pending";
    notes = "Discovered via secondary source; official .gov.in/.nic.in/.ac.in link not yet confirmed.";
  }

  if (params.opportunityId) {
    const admin = createAdminSupabaseClient();
    if (admin) {
      await admin.from("verification_logs").insert({
        opportunity_id: params.opportunityId,
        previous_status: params.previousStatus ?? null,
        new_status: status,
        evidence_urls: evidenceUrls,
        checked_url: targetUrl,
        http_status: httpStatus ?? null,
        notes,
        checked_by: "system_a_verifier",
      });
    }
  }

  return {
    status,
    legacyVerificationStatus,
    evidenceUrls,
    checkedUrl: targetUrl,
    httpStatus,
    notes,
    isExpired,
    isWithdrawn: isWithdrawn || remoteWithdrawn,
  };
}
