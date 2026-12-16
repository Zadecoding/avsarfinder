import React, { Suspense } from "react";
import type { Metadata } from "next";
import { DiscoverClient } from "@/components/discover/DiscoverClient";
import { parseNaturalLanguageSearch } from "@/lib/search/nl-parser";
import { searchLiveOpportunitiesOnDemand } from "@/lib/search/live-search";
import {
  getAdSenseConfig,
  getCurrentUserContext,
  queryOpportunities,
} from "@/lib/data/opportunities";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { EducationLevel, OpportunityType, SocialCategory } from "@/types/domain";

export const metadata: Metadata = {
  title: "Discover Government Opportunities",
  description:
    "Search Central, State & UT government jobs, welfare schemes, scholarships, apprenticeships, and fellowships and redirect directly to official application portals.",
  alternates: {
    canonical: "/discover",
  },
  openGraph: {
    type: "website",
    title: "Discover Government Opportunities | AvsarFinder",
    description:
      "Search Central, State & UT government jobs, welfare schemes, scholarships, apprenticeships, and fellowships.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Discover Government Opportunities | AvsarFinder",
    description:
      "Search Central, State & UT government jobs, welfare schemes, scholarships, and apprenticeships.",
  },
};

async function DiscoverLoader({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParamsPromise;
  const rawQuery = typeof sp.q === "string" ? sp.q : "";
  const stateParam = typeof sp.state === "string" ? sp.state : undefined;
  const typeParam = typeof sp.type === "string" ? (sp.type as OpportunityType) : undefined;
  const eduParam = typeof sp.edu === "string" ? (sp.edu as EducationLevel) : undefined;
  const catParam = typeof sp.cat === "string" ? (sp.cat as SocialCategory) : undefined;
  const isProfileMode = sp.profile === "1";
  const includeExpired = sp.expired === "true";

  const parsed = rawQuery
    ? parseNaturalLanguageSearch(rawQuery)
    : { query: "", detectedHighlights: [], anyDegreeAccepted: false };

  const [{ user, qualifications, isAdmin }, adsConfig] = await Promise.all([
    getCurrentUserContext(),
    getAdSenseConfig(),
  ]);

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

  const [liveOut, dbResults, savedIds] = await Promise.all([
    searchLiveOpportunitiesOnDemand({
      rawQuery: parsed.query || rawQuery,
      filters: effectiveFilters,
      profile: effectiveProfile,
      maxResults: 24,
      cacheOnly: true,
    }),
    queryOpportunities(effectiveFilters, effectiveProfile, 15),
    (async () => {
      if (!user) return [] as string[];
      const sb = await createServerSupabaseClient();
      const { data } = await sb!
        .from("saved_opportunities")
        .select("opportunity_id")
        .eq("user_id", user.id);
      return (data ?? []).map((d) => String(d.opportunity_id));
    })(),
  ]);

  const seenUrls = new Set<string>();
  const combinedResults = [...dbResults, ...liveOut.results].filter((item) => {
    if (seenUrls.has(item.opportunity.canonicalUrl)) return false;
    seenUrls.add(item.opportunity.canonicalUrl);
    return true;
  });

  return (
    <DiscoverClient
      initialQuery={rawQuery}
      initialResults={combinedResults}
      parsedFilters={effectiveFilters}
      detectedHighlights={parsed.detectedHighlights}
      adsConfig={adsConfig}
      isAuthenticated={Boolean(user)}
      isAdmin={isAdmin}
      savedIds={savedIds}
      hasProfile={Boolean(qualifications || eduParam || stateParam || isProfileMode)}
      isProfileMode={isProfileMode}
      needsLiveHydration={!liveOut.cacheHit}
    />
  );
}

export default function DiscoverPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="h-40 animate-pulse rounded-2xl bg-slate-200" />
        </div>
      }
    >
      <DiscoverLoader searchParamsPromise={props.searchParams} />
    </Suspense>
  );
}
