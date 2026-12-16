import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { parseNaturalLanguageSearch } from "@/lib/search/nl-parser";
import { generateProfileSearchQueries } from "@/lib/search/query-generator";
import { getSearchProvidersStatus } from "@/lib/search/providers";
import { searchLiveOpportunitiesOnDemand } from "@/lib/search/live-search";
import { getCurrentUserContext, queryOpportunities } from "@/lib/data/opportunities";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { EducationLevel, OpportunityType, SocialCategory } from "@/types/domain";

const searchParamsSchema = z.object({
  q: z.string().max(200).optional().default(""),
  state: z
    .string()
    .regex(/^[A-Za-z]{2}(-[A-Za-z]{2})?$/)
    .optional(),
  type: z
    .enum([
      "job",
      "scheme",
      "scholarship",
      "fellowship",
      "apprenticeship",
      "admission",
      "grant",
      "training",
      "other",
    ])
    .optional(),
  edu: z
    .enum([
      "below_10th",
      "10th",
      "12th",
      "iti",
      "diploma",
      "graduate",
      "postgraduate",
      "doctorate",
      "postdoctoral",
    ])
    .optional(),
  cat: z
    .enum(["General", "OBC", "SC", "ST", "EWS", "PwBD", "Ex-Serviceman"])
    .optional(),
  expired: z.enum(["true", "false"]).optional(),
});

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`search:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const sp = request.nextUrl.searchParams;
  const validated = searchParamsSchema.safeParse({
    q: sp.get("q") ?? "",
    state: sp.get("state") || undefined,
    type: sp.get("type") || undefined,
    edu: sp.get("edu") || undefined,
    cat: sp.get("cat") || undefined,
    expired: sp.get("expired") || undefined,
  });

  if (!validated.success) {
    return NextResponse.json({ error: "Invalid search parameters" }, { status: 400 });
  }

  const rawQuery = validated.data.q;
  const stateParam = validated.data.state?.toUpperCase();
  const typeParam = validated.data.type as OpportunityType | undefined;
  const eduParam = validated.data.edu as EducationLevel | undefined;
  const catParam = validated.data.cat as SocialCategory | undefined;
  const includeExpired = validated.data.expired === "true";

  const parsed = rawQuery
    ? parseNaturalLanguageSearch(rawQuery)
    : { query: "", detectedHighlights: [], anyDegreeAccepted: false };

  const { user, qualifications, isAdmin } = await getCurrentUserContext();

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

  const seenUrls = new Set<string>();
  const combined = [...dbResults, ...liveOut.results].filter((item) => {
    if (seenUrls.has(item.opportunity.canonicalUrl)) return false;
    seenUrls.add(item.opportunity.canonicalUrl);
    return true;
  });

  const generatedQueries =
    effectiveProfile.educationLevel || effectiveProfile.stateCode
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
    ...(isAdmin ? { searchProviders: getSearchProvidersStatus() } : {}),
  });
}
