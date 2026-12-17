import {
  parseHtmlSourcePage,
  type ExtractedOpportunityCandidate,
} from "@/lib/discovery/parsers";
import {
  extractEligibilityHintsFromText,
  extractPdfFromUrl,
  inferOpportunityType,
} from "@/lib/discovery/pdf-extractor";
import { upsertOpportunityWithHistory } from "@/lib/discovery/storage";
import { runIncrementalMatching } from "@/lib/matching/matching-orchestrator";
import {
  runConfiguredWebSearch,
  type WebSearchResult,
} from "@/lib/search/providers";
import {
  generateProfileSearchQueries,
  type GeneratedSearchQuery,
} from "@/lib/search/query-generator";
import {
  assessOpportunityQuality,
  cleanReadableSummary,
  cleanReadableTitle,
  getReadableAuthorityName,
} from "@/lib/search/quality-filter";
import { checkRobotsAllowed, enforceHostRateLimit } from "@/lib/security/robots";
import { sanitizeUntrustedText } from "@/lib/security/sanitizer";
import {
  canonicalizeUrl,
  isOfficialIndianGovDomain,
  safeFetch,
  validateOutboundUrl,
} from "@/lib/security/url-validator";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { OpportunityType, UserQualificationProfile } from "@/types/domain";

const DEFAULT_MAX_QUERIES = 3;
const DEFAULT_MAX_PAGES = 5;
const DEFAULT_MAX_PDFS = 2;
const RECENT_CHECK_WINDOW_MS = 12 * 60 * 60 * 1000;

export interface ProfileSyncResult {
  userId: string;
  queriesExecuted: string[];
  urlsDiscovered: number;
  urlsInspected: number;
  pdfsParsed: number;
  opportunitiesUpserted: number;
  upsertedIds: string[];
  matchesUpdated: number;
  notificationsCreated: number;
  skippedReasons: string[];
}

export interface ProfileSyncDependencies {
  searchFn?: typeof runConfiguredWebSearch;
  validateUrlFn?: typeof validateOutboundUrl;
  robotsFn?: typeof checkRobotsAllowed;
  rateLimitFn?: typeof enforceHostRateLimit;
  fetchFn?: typeof safeFetch;
  extractPdfFn?: typeof extractPdfFromUrl;
  upsertFn?: typeof upsertOpportunityWithHistory;
  matchFn?: typeof runIncrementalMatching;
  findRecentUrlsFn?: (urls: string[]) => Promise<Set<string>>;
}

function scoreQueryRelevance(
  q: GeneratedSearchQuery,
  profile: UserQualificationProfile
): number {
  let score = 0;
  const preferred = profile.preferredCategories ?? [];

  if (q.intent === "state_jobs" && profile.stateCode && profile.stateCode !== "IN") {
    score += 4;
  }
  if (q.intent === "central_jobs") score += 3;
  if (
    preferred.includes("scholarship") &&
    q.intent === "scholarships_fellowships"
  ) {
    score += 5;
  }
  if (preferred.includes("scheme") && q.intent === "schemes") score += 5;
  if (
    preferred.includes("apprenticeship") &&
    q.intent === "apprenticeships"
  ) {
    score += 5;
  }
  if (preferred.includes("job") && (q.intent === "central_jobs" || q.intent === "state_jobs")) {
    score += 3;
  }
  return score;
}

export function selectEconomicalProfileQueries(
  profile: UserQualificationProfile,
  maxQueries = DEFAULT_MAX_QUERIES
): GeneratedSearchQuery[] {
  const all = generateProfileSearchQueries(profile);
  const sorted = [...all].sort(
    (a, b) => scoreQueryRelevance(b, profile) - scoreQueryRelevance(a, profile)
  );
  return sorted.slice(0, Math.max(1, maxQueries));
}

async function defaultFindRecentUrls(urls: string[]): Promise<Set<string>> {
  const recent = new Set<string>();
  if (urls.length === 0) return recent;

  try {
    const admin = createAdminSupabaseClient();
    if (!admin) return recent;

    const cutoff = new Date(Date.now() - RECENT_CHECK_WINDOW_MS).toISOString();
    const { data } = await admin
      .from("opportunities")
      .select("canonical_url, last_checked_at")
      .in("canonical_url", urls)
      .gte("last_checked_at", cutoff);

    for (const row of data ?? []) {
      if (row.canonical_url) recent.add(String(row.canonical_url));
    }
  } catch {
    // Non-fatal cache check
  }

  return recent;
}

function buildAuthorityLabel(hostname: string, stateCode?: string | null): string {
  return getReadableAuthorityName(hostname, stateCode);
}

function buildCandidateFromPdfSignals(
  item: WebSearchResult,
  pdfSignals: NonNullable<Awaited<ReturnType<typeof extractPdfFromUrl>>>,
  stateCode?: string | null
): ExtractedOpportunityCandidate {
  const cleanText = sanitizeUntrustedText(pdfSignals.text, 12000);
  const oppType: OpportunityType = inferOpportunityType(item.title, cleanText);
  const cleanTitle = cleanReadableTitle(item.title, item.domain);
  const cleanSummary = cleanReadableSummary(
    item.snippet || cleanText.slice(0, 320),
    cleanTitle,
    item.domain,
    pdfSignals.eligibilityHints
  );

  return {
    title: cleanTitle,
    summary: cleanSummary,
    opportunityType: oppType,
    authorityName: buildAuthorityLabel(item.domain, stateCode),
    sourceUrl: item.url,
    canonicalUrl: item.canonicalUrl,
    officialNotificationUrl: item.url,
    officialApplicationUrl: item.url,
    pdfUrl: item.url,
    stateCode: stateCode ?? undefined,
    isNational: !stateCode || stateCode === "IN",
    language: pdfSignals.language,
    eligibilityHints: {
      ...pdfSignals.eligibilityHints,
    },
    applicationDeadline: pdfSignals.detectedDeadline,
    rawMetadata: {
      discoveredVia: "profile_scoped_background_sync",
      searchProvider: item.provider,
      extractedFromPdf: true,
    },
  };
}

function buildFallbackCandidateFromSearchItem(
  item: WebSearchResult,
  htmlText: string | undefined,
  stateCode?: string | null
): ExtractedOpportunityCandidate {
  const cleanText = sanitizeUntrustedText(
    htmlText ? `${item.snippet} ${htmlText.slice(0, 2000)}` : item.snippet,
    2500
  );
  const extracted = extractEligibilityHintsFromText(`${item.title} ${cleanText}`);
  const oppType: OpportunityType = inferOpportunityType(item.title, cleanText);
  const cleanTitle = cleanReadableTitle(item.title, item.domain);
  const cleanSummary = cleanReadableSummary(
    item.snippet || cleanText.slice(0, 320),
    cleanTitle,
    item.domain,
    extracted.hints
  );

  return {
    title: cleanTitle,
    summary: cleanSummary,
    opportunityType: oppType,
    authorityName: buildAuthorityLabel(item.domain, stateCode),
    sourceUrl: item.url,
    canonicalUrl: item.canonicalUrl,
    officialNotificationUrl: item.url,
    officialApplicationUrl: item.url,
    pdfUrl: item.url.toLowerCase().includes(".pdf") ? item.url : undefined,
    stateCode: stateCode ?? undefined,
    isNational: !stateCode || stateCode === "IN",
    language: extracted.language,
    eligibilityHints: {
      ...extracted.hints,
    },
    applicationDeadline: extracted.detectedDeadline,
    rawMetadata: {
      discoveredVia: "profile_scoped_background_sync",
      searchProvider: item.provider,
    },
  };
}

/**
 * Runs a strictly scoped, economical background discovery & enrichment pass
 * triggered right after a user creates or updates their qualification profile.
 *
 * Cost & safety guarantees:
 * - Zero Gemini AI / grounding calls (uses cached Tavily/Serper + deterministic HTML/PDF extraction).
 * - Maximum 3 profile-tailored queries, 5 official (.gov.in/.nic.in/.ac.in) URLs, and 2 PDFs per save.
 * - Enforces SSRF validation, robots.txt compliance, and polite per-host delays.
 * - Reuses `upsertOpportunityWithHistory` deduplication and updates personalized matches.
 */
export async function runProfileScopedBackgroundSync(
  userId: string,
  profile: UserQualificationProfile,
  options?: {
    maxQueries?: number;
    maxPages?: number;
    maxPdfs?: number;
  },
  deps: ProfileSyncDependencies = {}
): Promise<ProfileSyncResult> {
  const maxQueries = options?.maxQueries ?? DEFAULT_MAX_QUERIES;
  const maxPages = options?.maxPages ?? DEFAULT_MAX_PAGES;
  const maxPdfs = options?.maxPdfs ?? DEFAULT_MAX_PDFS;

  const searchFn = deps.searchFn ?? runConfiguredWebSearch;
  const validateUrlFn = deps.validateUrlFn ?? validateOutboundUrl;
  const robotsFn = deps.robotsFn ?? checkRobotsAllowed;
  const rateLimitFn = deps.rateLimitFn ?? enforceHostRateLimit;
  const fetchFn = deps.fetchFn ?? safeFetch;
  const extractPdfFn = deps.extractPdfFn ?? extractPdfFromUrl;
  const upsertFn = deps.upsertFn ?? upsertOpportunityWithHistory;
  const matchFn = deps.matchFn ?? runIncrementalMatching;
  const findRecentUrlsFn = deps.findRecentUrlsFn ?? defaultFindRecentUrls;

  const queries = selectEconomicalProfileQueries(profile, maxQueries);
  const queriesExecuted: string[] = [];
  const skippedReasons: string[] = [];
  const officialByUrl = new Map<string, WebSearchResult>();

  const searchOutputs = await Promise.allSettled(
    queries.map(async (q) => {
      queriesExecuted.push(q.query);
      return searchFn(q.query, 6);
    })
  );

  for (const outcome of searchOutputs) {
    if (outcome.status !== "fulfilled") continue;
    for (const item of outcome.value.results) {
      const domainCheck = isOfficialIndianGovDomain(item.canonicalUrl || item.url);
      if (!domainCheck.isOfficial) {
        continue;
      }
      if (!officialByUrl.has(item.canonicalUrl)) {
        officialByUrl.set(item.canonicalUrl, item);
      }
    }
  }

  const allOfficialUrls = Array.from(officialByUrl.keys());
  const recentlyChecked = await findRecentUrlsFn(allOfficialUrls);

  const candidatesToCrawl = Array.from(officialByUrl.values())
    .filter((item) => {
      const quality = assessOpportunityQuality({
        url: item.canonicalUrl,
        title: item.title,
        snippet: item.snippet,
      });
      if (!quality.keep) {
        skippedReasons.push(`Low quality (${quality.reason || "filtered"}): ${item.domain}`);
        return false;
      }
      if (recentlyChecked.has(item.canonicalUrl)) {
        skippedReasons.push(`Recently checked (<12h): ${item.domain}`);
        return false;
      }
      return true;
    })
    .slice(0, maxPages);

  let urlsInspected = 0;
  let pdfsParsed = 0;
  let opportunitiesUpserted = 0;
  const upsertedIds: string[] = [];

  for (const item of candidatesToCrawl) {
    const ssrfCheck = await validateUrlFn(item.url);
    if (!ssrfCheck.ok || !ssrfCheck.url) {
      skippedReasons.push(`Blocked URL (${ssrfCheck.reason || "invalid"}): ${item.url}`);
      continue;
    }

    const robotsCheck = await robotsFn(ssrfCheck.url.toString());
    if (!robotsCheck.allowed) {
      skippedReasons.push(`Robots disallowed: ${item.url}`);
      continue;
    }

    await rateLimitFn(ssrfCheck.url.hostname, robotsCheck.crawlDelayMs);
    urlsInspected += 1;

    const isLikelyPdf = ssrfCheck.url.pathname.toLowerCase().endsWith(".pdf");
    const extractedCandidates: ExtractedOpportunityCandidate[] = [];

    if (isLikelyPdf) {
      if (pdfsParsed >= maxPdfs) {
        skippedReasons.push(`PDF cap reached for ${item.url}`);
        continue;
      }
      pdfsParsed += 1;
      const pdfSignals = await extractPdfFn(ssrfCheck.url.toString());
      if (pdfSignals && pdfSignals.text.length > 80) {
        extractedCandidates.push(
          buildCandidateFromPdfSignals(item, pdfSignals, profile.stateCode)
        );
      } else {
        extractedCandidates.push(
          buildFallbackCandidateFromSearchItem(item, undefined, profile.stateCode)
        );
      }
    } else {
      const fetchRes = await fetchFn(ssrfCheck.url.toString(), {
        timeoutMs: 10000,
        maxBytes: 1.5 * 1024 * 1024,
      });

      if (!fetchRes.ok) {
        skippedReasons.push(
          `Fetch skipped (${fetchRes.blockedReason || fetchRes.error || "failed"}): ${item.domain}`
        );
        continue;
      }

      if (fetchRes.contentType.includes("application/pdf")) {
        if (pdfsParsed < maxPdfs) {
          pdfsParsed += 1;
          const pdfSignals = await extractPdfFn(fetchRes.finalUrl);
          if (pdfSignals && pdfSignals.text.length > 80) {
            extractedCandidates.push(
              buildCandidateFromPdfSignals(item, pdfSignals, profile.stateCode)
            );
          }
        }
      } else if (fetchRes.text) {
        const parsedPayload = parseHtmlSourcePage(
          fetchRes.text,
          fetchRes.finalUrl,
          buildAuthorityLabel(item.domain, profile.stateCode),
          profile.stateCode ?? undefined
        );

        if (parsedPayload.opportunities.length > 0) {
          // Keep at most 3 high-signal entries per fetched page to avoid DB bloat
          extractedCandidates.push(...parsedPayload.opportunities.slice(0, 3));
        } else {
          const textBody = sanitizeUntrustedText(fetchRes.text, 4000);
          extractedCandidates.push(
            buildFallbackCandidateFromSearchItem(item, textBody, profile.stateCode)
          );
        }
      }
    }

    for (const candidate of extractedCandidates) {
      const quality = assessOpportunityQuality({
        url: candidate.canonicalUrl || candidate.sourceUrl,
        title: candidate.title,
        snippet: candidate.summary,
        opportunityType: candidate.opportunityType,
      });
      if (!quality.keep) {
        skippedReasons.push(`Skipped noisy candidate (${quality.reason || "filtered"}): ${candidate.sourceUrl}`);
        continue;
      }
      try {
        canonicalizeUrl(candidate.sourceUrl);
        const saved = await upsertFn(candidate, { probeVerification: false });
        if (saved.opportunityId) {
          opportunitiesUpserted += 1;
          if (!upsertedIds.includes(saved.opportunityId)) {
            upsertedIds.push(saved.opportunityId);
          }
        }
      } catch {
        skippedReasons.push(`Failed upsert for ${candidate.sourceUrl}`);
      }
    }
  }

  let matchesUpdated = 0;
  let notificationsCreated = 0;

  if (upsertedIds.length > 0) {
    try {
      const matchSummary = await matchFn({
        triggerType: "opportunity_upsert",
        opportunityIds: upsertedIds,
        userId,
      });
      matchesUpdated = matchSummary.matchesUpdated;
      notificationsCreated = matchSummary.notificationsCreated;
    } catch {
      // Non-fatal: DB records are already searchable via /discover and /dashboard
    }
  }

  return {
    userId,
    queriesExecuted,
    urlsDiscovered: officialByUrl.size,
    urlsInspected,
    pdfsParsed,
    opportunitiesUpserted,
    upsertedIds,
    matchesUpdated,
    notificationsCreated,
    skippedReasons,
  };
}
