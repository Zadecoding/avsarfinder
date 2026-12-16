import crypto from "node:crypto";
import {
  geminiStructuredJson,
  getCachedSearch,
  isGeminiConfigured,
  setCachedSearch,
  Type,
  type Schema,
} from "@/lib/ai/gemini-client";
import {
  EDUCATION_LEVELS,
  findRegionByCodeOrSlug,
  OPPORTUNITY_TYPE_LABELS,
} from "@/lib/constants/india";
import { generateOpportunitySlug } from "@/lib/discovery/deduplicator";
import {
  extractEligibilityHintsFromText,
  inferOpportunityType,
} from "@/lib/discovery/pdf-extractor";
import { calculateSystemBEligibility } from "@/lib/matching/eligibility-calculator";
import { isOfficialIndianGovDomain } from "@/lib/security/url-validator";
import { runConfiguredWebSearch, type WebSearchResult } from "./providers";
import { generateProfileSearchQueries } from "./query-generator";
import type {
  EducationLevel,
  EligibilityEvaluationResult,
  OpportunityRecord,
  OpportunityType,
  SearchFilterState,
  SystemBEligibilityOutcome,
  UserQualificationProfile,
} from "@/types/domain";

export interface LiveMatchedOpportunity {
  opportunity: OpportunityRecord;
  eligibility: EligibilityEvaluationResult & {
    systemBOutcome: SystemBEligibilityOutcome;
    requiresAiInterpretation: boolean;
  };
}

export interface LiveSearchOutput {
  results: LiveMatchedOpportunity[];
  queriesUsed: string[];
  providersUsed: string[];
  errors: { provider: string; error: string }[];
  cacheHit?: boolean;
}

interface GeminiFilteredItem {
  idx: number;
  keep: boolean;
  cleanTitle: string;
  cleanSummary: string;
  opportunityType: string;
  minEducationLevel?: string | null;
  stateCode?: string | null;
  deadline?: string | null;
  relevanceScore: number;
  matchReason?: string | null;
}

interface GeminiFilterPayload {
  items: GeminiFilteredItem[];
}

const GEMINI_FILTER_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          idx: { type: Type.INTEGER },
          keep: { type: Type.BOOLEAN },
          cleanTitle: { type: Type.STRING },
          cleanSummary: { type: Type.STRING },
          opportunityType: { type: Type.STRING },
          minEducationLevel: { type: Type.STRING, nullable: true },
          stateCode: { type: Type.STRING, nullable: true },
          deadline: { type: Type.STRING, nullable: true },
          relevanceScore: { type: Type.INTEGER },
          matchReason: { type: Type.STRING, nullable: true },
        },
        required: [
          "idx",
          "keep",
          "cleanTitle",
          "cleanSummary",
          "opportunityType",
          "relevanceScore",
        ],
      },
    },
  },
  required: ["items"],
};

const VALID_OPP_TYPES = new Set<OpportunityType>([
  "job",
  "scheme",
  "scholarship",
  "fellowship",
  "apprenticeship",
  "admission",
  "training",
  "grant",
  "other",
]);

const VALID_EDU_LEVELS = new Set<EducationLevel>([
  "below_10th",
  "10th",
  "12th",
  "diploma",
  "iti",
  "graduate",
  "postgraduate",
  "doctorate",
]);

const liveResponseCache = new Map<string, { expiresAt: number; output: LiveSearchOutput }>();
const LIVE_CACHE_TTL_MS = 10 * 60 * 1000;

function cleanDisplayTitle(rawTitle: string, domain: string): string {
  let t = (rawTitle || "")
    .replace(/\s+/g, " ")
    .replace(/\s*[|\-–—:]+\s*(National Portal of India|India\.gov\.in|Home|Official Website|Official Portal|Welcome to.*|Government of India)\s*$/i, "")
    .replace(/\.pdf\b/gi, " Notice")
    .trim();

  if (t.length > 105) {
    t = `${t.slice(0, 102).trim()}...`;
  }
  return t || `Official Notification — ${domain}`;
}

function cleanDisplaySummary(rawSnippet: string, cleanTitle: string, domain: string): string {
  let s = (rawSnippet || "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\b(Skip to main content|Screen Reader Access|A\+ A- A|Toggle navigation|Search here)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  if (s.toLowerCase().startsWith(cleanTitle.toLowerCase())) {
    s = s.slice(cleanTitle.length).replace(/^[\s\-:|.,]+/, "").trim();
  }

  if (s.length > 220) {
    const cut = s.slice(0, 217);
    const lastSpace = cut.lastIndexOf(" ");
    s = `${(lastSpace > 140 ? cut.slice(0, lastSpace) : cut).trim()}...`;
  }
  return s || `Active listing on official portal ${domain}. Check official notice for complete details.`;
}

function buildOnDemandSearchQueries(params: {
  rawQuery?: string;
  filters?: SearchFilterState;
  profile?: UserQualificationProfile | null;
}): string[] {
  const { rawQuery, filters, profile } = params;
  const cleanRaw = rawQuery?.trim() ?? "";

  const effectiveEdu = filters?.educationLevel ?? profile?.educationLevel ?? undefined;
  const effectiveState = filters?.stateCode ?? profile?.stateCode ?? undefined;
  const effectiveCat = filters?.category ?? profile?.category ?? undefined;
  const effectiveType = filters?.opportunityTypes?.[0];

  const eduLabel = effectiveEdu
    ? EDUCATION_LEVELS.find((e) => e.value === effectiveEdu)?.label.split("(")[0].trim()
    : undefined;
  const region = findRegionByCodeOrSlug(effectiveState);
  const stateName = region && region.code !== "IN" ? region.name : undefined;
  const typeLabel = effectiveType ? OPPORTUNITY_TYPE_LABELS[effectiveType]?.plural : undefined;

  if (cleanRaw.length > 0) {
    const parts = [cleanRaw];
    if (eduLabel && !cleanRaw.toLowerCase().includes(eduLabel.toLowerCase())) {
      parts.push(eduLabel);
    }
    if (stateName && !cleanRaw.toLowerCase().includes(stateName.toLowerCase())) {
      parts.push(stateName);
    }
    if (typeLabel && !cleanRaw.toLowerCase().includes(effectiveType!)) {
      parts.push(typeLabel);
    }
    if (effectiveCat && !cleanRaw.toLowerCase().includes(effectiveCat.toLowerCase())) {
      parts.push(effectiveCat);
    }
    parts.push("India official apply online 2026 site:gov.in OR site:nic.in OR site:ac.in");
    return [parts.join(" ").replace(/\s+/g, " ").trim()];
  }

  if (effectiveType || eduLabel || stateName) {
    const profileQueries = generateProfileSearchQueries({
      educationLevel: effectiveEdu ?? null,
      stateCode: effectiveState ?? null,
      category: effectiveCat ?? null,
      degree: profile?.degree ?? null,
      stream: profile?.stream ?? null,
      gender: profile?.gender ?? null,
    });

    if (effectiveType) {
      const targetIntentMap: Record<string, string[]> = {
        job: ["central_jobs", "state_jobs", "psu_institutional"],
        scheme: ["schemes"],
        scholarship: ["scholarships_fellowships"],
        fellowship: ["scholarships_fellowships"],
        apprenticeship: ["apprenticeships"],
      };
      const preferredIntents = targetIntentMap[effectiveType];
      const matched = preferredIntents
        ? profileQueries.filter((q) => preferredIntents.includes(q.intent))
        : [];
      if (matched.length > 0) {
        return matched.slice(0, 2).map((q) => q.query);
      }
      return [
        `${typeLabel ?? effectiveType} ${eduLabel ?? ""} ${stateName ?? ""} India official apply online 2026 site:gov.in OR site:nic.in`
          .replace(/\s+/g, " ")
          .trim(),
      ];
    }

    const prioritized = [
      profileQueries.find((q) => q.intent === "state_jobs") ??
        profileQueries.find((q) => q.intent === "central_jobs"),
      profileQueries.find((q) => q.intent === "schemes"),
      profileQueries.find((q) => q.intent === "scholarships_fellowships") ??
        profileQueries.find((q) => q.intent === "apprenticeships"),
    ].filter((q): q is NonNullable<typeof q> => Boolean(q));

    return prioritized.map((q) => q.query);
  }

  return [
    "latest government jobs scholarships welfare schemes India apply online 2026 site:gov.in OR site:nic.in",
  ];
}

function webResultToOpportunity(
  item: WebSearchResult,
  filters?: SearchFilterState,
  aiItem?: GeminiFilteredItem
): OpportunityRecord {
  const domainInfo = isOfficialIndianGovDomain(item.canonicalUrl);
  const combined = `${item.title} ${item.snippet}`;
  const hints = extractEligibilityHintsFromText(combined);

  const aiType = aiItem?.opportunityType?.toLowerCase() as OpportunityType | undefined;
  const inferredType: OpportunityType =
    aiType && VALID_OPP_TYPES.has(aiType)
      ? aiType
      : filters?.opportunityTypes?.length === 1
        ? filters.opportunityTypes[0]
        : inferOpportunityType(item.title, item.snippet);

  const aiEdu = aiItem?.minEducationLevel?.toLowerCase() as EducationLevel | undefined;
  const mergedHints = {
    ...hints.hints,
    ...(aiEdu && VALID_EDU_LEVELS.has(aiEdu) ? { minEducationLevel: aiEdu } : {}),
  };

  const id = crypto
    .createHash("sha256")
    .update(item.canonicalUrl)
    .digest("hex")
    .slice(0, 32);

  const nowIso = new Date().toISOString();
  const isPdf = item.canonicalUrl.toLowerCase().endsWith(".pdf");
  const title = aiItem?.cleanTitle
    ? cleanDisplayTitle(aiItem.cleanTitle, item.domain)
    : cleanDisplayTitle(item.title, item.domain);
  const summary = aiItem?.cleanSummary
    ? cleanDisplaySummary(aiItem.cleanSummary, title, item.domain)
    : cleanDisplaySummary(item.snippet, title, item.domain);

  let parsedDeadline: string | null = null;
  const rawDeadline = aiItem?.deadline || hints.detectedDeadline;
  if (rawDeadline) {
    const d = new Date(rawDeadline);
    if (!Number.isNaN(d.getTime())) {
      parsedDeadline = d.toISOString();
    }
  }

  const effectiveStateCode =
    aiItem?.stateCode ||
    (filters?.stateCode && filters.stateCode !== "IN" ? filters.stateCode : "IN");

  return {
    id,
    slug: generateOpportunitySlug(title, item.canonicalUrl),
    title,
    summary,
    description: summary,
    opportunityType: inferredType,
    sourceUrl: item.url,
    canonicalUrl: item.canonicalUrl,
    officialNotificationUrl: item.url,
    officialApplicationUrl: item.url,
    pdfUrl: isPdf ? item.url : null,
    authorityName: item.domain.replace(/^www\./i, ""),
    stateCode: effectiveStateCode,
    isNational: !effectiveStateCode || effectiveStateCode === "IN",
    status: "newly_discovered",
    verificationStatus: domainInfo.isStrictGov ? "verified" : "pending",
    officialVerificationStatus: domainInfo.isStrictGov
      ? "OFFICIAL_SOURCE_FOUND"
      : "SECONDARY_SOURCE_ONLY",
    language: hints.language,
    publishedAt: nowIso,
    applicationDeadline: parsedDeadline,
    lastCheckedAt: nowIso,
    lastUpdatedAt: nowIso,
    lastVerifiedAt: nowIso,
    contentHash: id,
    version: 1,
    isEphemeralLiveResult: true,
    eligibilityRules: Object.keys(mergedHints).length > 0 ? mergedHints : null,
    rawMetadata: {
      provider: item.provider,
      ...(aiItem?.relevanceScore !== undefined ? { aiRelevanceScore: aiItem.relevanceScore } : {}),
    },
  };
}

/**
 * Fast, cached Gemini filter & cleaner for live search results.
 * Filters irrelevant generic pages, cleans messy portal titles & summaries,
 * and ranks matching jobs/schemes accurately within a strict 4s timeout.
 */
async function filterAndEnrichWithGemini(
  candidates: WebSearchResult[],
  params: {
    rawQuery?: string;
    filters?: SearchFilterState;
    profile?: UserQualificationProfile | null;
  }
): Promise<Map<number, { item: GeminiFilteredItem }>> {
  const enrichedMap = new Map<number, { item: GeminiFilteredItem }>();
  if (candidates.length === 0 || !isGeminiConfigured()) {
    return enrichedMap;
  }

  const slice = candidates.slice(0, 12);
  const compactKey = JSON.stringify({
    q: params.rawQuery?.trim() || "",
    edu: params.filters?.educationLevel || params.profile?.educationLevel || "",
    state: params.filters?.stateCode || params.profile?.stateCode || "",
    type: params.filters?.opportunityTypes?.[0] || "",
    cat: params.filters?.category || params.profile?.category || "",
    urls: slice.map((c) => c.canonicalUrl),
  });

  const cached = await getCachedSearch<GeminiFilteredItem[]>(
    "gemini_search_filter",
    compactKey
  );
  if (cached?.results && Array.isArray(cached.results)) {
    for (const row of cached.results) {
      enrichedMap.set(row.idx, { item: row });
    }
    return enrichedMap;
  }

  const safeProfileContext = {
    query: params.rawQuery?.trim() || null,
    educationLevel:
      params.filters?.educationLevel ?? params.profile?.educationLevel ?? null,
    stateCode: params.filters?.stateCode ?? params.profile?.stateCode ?? null,
    category: params.filters?.category ?? params.profile?.category ?? null,
    opportunityType: params.filters?.opportunityTypes?.[0] ?? null,
  };

  const candidateList = slice.map((c, idx) => ({
    idx,
    domain: c.domain,
    title: c.title.slice(0, 140),
    snippet: c.snippet.slice(0, 280),
  }));

  const aiResult = await geminiStructuredJson<GeminiFilterPayload>({
    providerKey: "gemini_extract",
    operation: "filter_and_polish_live_search",
    timeoutMs: 2800,
    systemInstruction:
      "You are AvsarFinder's fast Indian Government Opportunity Filter & Formatter. " +
      "Given search snippets from official portals and a user's qualification/query context: " +
      "1) Set keep=true ONLY for real government jobs, recruitment notices, exams, schemes, scholarships, fellowships, apprenticeships, or admissions. Set keep=false for generic homepages, login portals, contact pages, about pages, or irrelevant links. " +
      "2) Rewrite cleanTitle clearly and concisely (max 90 chars, remove site-name clutter like '| India.gov.in', '- Home'). " +
      "3) Write cleanSummary as 1-2 crisp, attractive, accurate sentences summarizing the opportunity & key eligibility strictly from the provided text. " +
      "4) Set opportunityType accurately: job, scheme, scholarship, fellowship, apprenticeship, admission, or other. " +
      "5) Extract minEducationLevel (below_10th, 10th, 12th, diploma, iti, graduate, postgraduate, doctorate, any) and deadline (YYYY-MM-DD) ONLY if explicitly supported, else null. " +
      "6) Set stateCode (e.g. IN-BR, IN-UP, or IN for central) and relevanceScore (0-100) plus a helpful 1-line matchReason for the user. Never fabricate dates, salaries, or eligibility rules.",
    prompt: JSON.stringify({
      userNeed: safeProfileContext,
      results: candidateList,
    }),
    schema: GEMINI_FILTER_SCHEMA,
  });

  if (aiResult.data?.items && Array.isArray(aiResult.data.items)) {
    for (const row of aiResult.data.items) {
      enrichedMap.set(row.idx, { item: row });
    }
    void setCachedSearch(
      "gemini_search_filter",
      compactKey,
      aiResult.data.items,
      { model: aiResult.model },
      6
    ).catch(() => {});
  }

  return enrichedMap;
}

/**
 * Fast, cached on-demand opportunity search with optional Gemini filtering & title/summary polishing.
 */
export async function searchLiveOpportunitiesOnDemand(params: {
  rawQuery?: string;
  filters?: SearchFilterState;
  profile?: UserQualificationProfile | null;
  maxResults?: number;
  cacheOnly?: boolean;
}): Promise<LiveSearchOutput> {
  const responseCacheKey = JSON.stringify({
    q: params.rawQuery?.trim().toLowerCase() || "",
    f: params.filters || {},
    edu: params.profile?.educationLevel || "",
    st: params.profile?.stateCode || "",
    cat: params.profile?.category || "",
    max: params.maxResults ?? 24,
  });

  const cachedResp = liveResponseCache.get(responseCacheKey);
  if (cachedResp && cachedResp.expiresAt > Date.now()) {
    return { ...cachedResp.output, cacheHit: true };
  }

  if (params.cacheOnly) {
    return {
      results: [],
      queriesUsed: [],
      providersUsed: [],
      errors: [],
      cacheHit: false,
    };
  }

  const queriesUsed = buildOnDemandSearchQueries(params);
  const effectiveProfile: UserQualificationProfile = {
    ...params.profile,
    ...(params.filters?.educationLevel && !params.profile?.educationLevel
      ? { educationLevel: params.filters.educationLevel }
      : {}),
    ...(params.filters?.stateCode && !params.profile?.stateCode
      ? { stateCode: params.filters.stateCode }
      : {}),
    ...(params.filters?.category && !params.profile?.category
      ? { category: params.filters.category }
      : {}),
  };

  const providersUsedSet = new Set<string>();
  const errors: { provider: string; error: string }[] = [];
  const seenUrls = new Set<string>();
  const collected: WebSearchResult[] = [];

  const searchRuns = await Promise.allSettled(
    queriesUsed.map((q) => runConfiguredWebSearch(q, 8))
  );

  for (const run of searchRuns) {
    if (run.status === "fulfilled") {
      run.value.providersUsed.forEach((p) => providersUsedSet.add(p));
      errors.push(...run.value.errors);
      for (const item of run.value.results) {
        if (!seenUrls.has(item.canonicalUrl)) {
          seenUrls.add(item.canonicalUrl);
          collected.push(item);
        }
      }
    } else {
      errors.push({
        provider: "search_orchestrator",
        error: run.reason instanceof Error ? run.reason.message : "Search failed",
      });
    }
  }

  // Prefer official Indian .gov.in / .nic.in / .ac.in sources exclusively when available
  const officialOnly = collected.filter((item) => item.isOfficialGovDomain);
  const prioritized = (officialOnly.length > 0 ? officialOnly : collected).slice(
    0,
    params.maxResults ?? 24
  );

  // Fast, 4s-capped Gemini filter & cleaner (falls back transparently if unavailable/timed out)
  const aiMap = await filterAndEnrichWithGemini(prioritized, params);

  const scoredResults: { matched: LiveMatchedOpportunity; rankScore: number }[] = [];
  prioritized.forEach((item, idx) => {
    const aiEntry = aiMap.get(idx)?.item;
    if (aiEntry && aiEntry.keep === false) {
      return;
    }

    const opportunity = webResultToOpportunity(item, params.filters, aiEntry);
    const eligibility = calculateSystemBEligibility(opportunity, effectiveProfile);

    if (aiEntry?.matchReason) {
      eligibility.summaryReason = aiEntry.matchReason;
    }

    const rankScore =
      (aiEntry?.relevanceScore ?? 50) +
      (eligibility.systemBOutcome === "ELIGIBLE"
        ? 40
        : eligibility.systemBOutcome === "POTENTIALLY_ELIGIBLE"
          ? 20
          : 0);

    scoredResults.push({ matched: { opportunity, eligibility }, rankScore });
  });

  // If Gemini filtered out every single item, keep cleaned deterministic fallback
  const finalResults =
    scoredResults.length > 0
      ? scoredResults.sort((a, b) => b.rankScore - a.rankScore).map((r) => r.matched)
      : prioritized.map((item) => {
          const opportunity = webResultToOpportunity(item, params.filters);
          const eligibility = calculateSystemBEligibility(opportunity, effectiveProfile);
          return { opportunity, eligibility };
        });

  const output: LiveSearchOutput = {
    results: finalResults,
    queriesUsed,
    providersUsed: Array.from(providersUsedSet),
    errors,
  };

  if (finalResults.length > 0) {
    if (liveResponseCache.size > 100) {
      const oldestKey = liveResponseCache.keys().next().value;
      if (oldestKey) liveResponseCache.delete(oldestKey);
    }
    liveResponseCache.set(responseCacheKey, {
      expiresAt: Date.now() + LIVE_CACHE_TTL_MS,
      output,
    });
  }

  return output;
}
