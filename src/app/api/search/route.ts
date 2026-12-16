import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { parseNaturalLanguageSearch } from "@/lib/search/nl-parser";
import { generateProfileSearchQueries } from "@/lib/search/query-generator";
import { getSearchProvidersStatus } from "@/lib/search/providers";
import { searchLiveOpportunitiesOnDemand } from "@/lib/search/live-search";
import { getCurrentUserContext, queryOpportunities } from "@/lib/data/opportunities";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { EducationLevel, OpportunityType, SocialCategory } from "@/types/domain";

export async function GET(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for") || "local";
  const rl = checkRateLimit(`search:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const sp = request.nextUrl.searchParams;
  const rawQuery = sp.get("q") || "";
  const stateParam = sp.get("state") || undefined;
  const typeParam = (sp.get("type") || undefined) as OpportunityType | undefined;
  const eduParam = (sp.get("edu") || undefined) as EducationLevel | undefined;
  const catParam = (sp.get("cat") || undefined) as SocialCategory | undefined;
  const includeExpired = sp.get("expired") === "true";

  const parsed = rawQuery
    ? parseNaturalLanguageSearch(rawQuery)
    : { query: "", detectedHighlights: [], anyDegreeAccepted: false };

  const { user, qualifications } = await getCurrentUserContext();

  const effectiveProfile = {
    ...qualifications,
    ...(eduParam ? { educationLevel: eduParam } : {}),
    ...(stateParam ? { stateCode: stateParam } : {}),
    ...(catParam ? { category: catParam } : {}),
  };

  const effectiveFilters = {
    query: parsed.query,
    stateCode: stateParam || parsed.stateCode || qualifications?.stateCode || undefined,
    opportunityTypes: typeParam ? [typeParam] : parsed.opportunityTypes,
    educationLevel: eduParam || parsed.educationLevel || qualifications?.educationLevel || undefined,
    category: catParam || parsed.category || qualifications?.category || undefined,
    age: parsed.age,
    includeExpired,
  };

  const [liveOut, dbResults] = await Promise.all([
    searchLiveOpportunitiesOnDemand({
      rawQuery: parsed.query || rawQuery,
      filters: effectiveFilters,
      profile: effectiveProfile,
      maxResults: 24,
    }),
    queryOpportunities(effectiveFilters, effectiveProfile, 15),
  ]);

  // Combine any existing DB results with live on-demand results, deduplicated by canonicalUrl
  const seenUrls = new Set<string>();
  const combined = [...dbResults, ...liveOut.results].filter((item) => {
    if (seenUrls.has(item.opportunity.canonicalUrl)) return false;
    seenUrls.add(item.opportunity.canonicalUrl);
    return true;
  });

  const generatedQueries = effectiveProfile.educationLevel || effectiveProfile.stateCode
    ? generateProfileSearchQueries(effectiveProfile)
    : [];

  if (user && rawQuery.trim().length > 0) {
    try {
      const supabase = await createServerSupabaseClient();
      await supabase?.from("search_queries").insert({
        user_id: user.id,
        raw_query: rawQuery.slice(0, 500),
        parsed_filters: effectiveFilters,
        generated_web_queries: liveOut.queriesUsed,
        result_count: combined.length,
      });
    } catch {
      // non-critical logging
    }
  }

  return NextResponse.json({
    results: combined,
    parsedFilters: effectiveFilters,
    detectedHighlights: parsed.detectedHighlights,
    generatedQueries,
    queriesUsed: liveOut.queriesUsed,
    providersUsed: liveOut.providersUsed,
    searchProviders: getSearchProvidersStatus(),
  });
}
