import React, { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { DashboardClient } from "@/components/dashboard/DashboardClient";
import { getCurrentUserContext, queryOpportunities } from "@/lib/data/opportunities";
import { calculateProfileCompletion } from "@/lib/eligibility/engine";
import { calculateSystemBEligibility } from "@/lib/matching/eligibility-calculator";
import { searchLiveOpportunitiesOnDemand } from "@/lib/search/live-search";
import type { PersonalizedDashboardSections } from "@/lib/matching/profile-filter";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { OpportunityRecord } from "@/types/domain";

export const metadata: Metadata = {
  title: "User Dashboard",
  description:
    "Personalized AvsarFinder dashboard with on-demand matched opportunities, saved bookmarks, and direct official apply links.",
};

async function DashboardLoader() {
  const { user, profile, qualifications } = await getCurrentUserContext();

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <h1 className="text-2xl font-extrabold text-[#0b192c]">
          Sign in to access your personalized dashboard
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Save your qualification profile and discover matching government jobs,
          schemes, and scholarships on demand with direct official apply links.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href="/auth/login?next=/dashboard"
            className="rounded-xl bg-[#0b192c] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Sign In
          </Link>
          <Link
            href="/profile"
            className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Enter Qualification Profile
          </Link>
        </div>
      </div>
    );
  }

  const supabase = await createServerSupabaseClient();
  const [liveOut, dbResults, savedRows, notifRows, searchRows] = await Promise.all([
    searchLiveOpportunitiesOnDemand({
      profile: qualifications,
      maxResults: 24,
    }),
    queryOpportunities(
      {
        stateCode: qualifications?.stateCode ?? undefined,
        educationLevel: qualifications?.educationLevel ?? undefined,
        category: qualifications?.category ?? undefined,
      },
      qualifications,
      20
    ),
    supabase!
      .from("saved_opportunities")
      .select("opportunity_id, opportunities(*, eligibility_rules(*))")
      .eq("user_id", user.id),
    supabase!
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase!
      .from("search_queries")
      .select("id, raw_query, result_count, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  const enrichedDbResults = dbResults.map((item) => ({
    opportunity: item.opportunity,
    eligibility: calculateSystemBEligibility(item.opportunity, qualifications),
  }));

  const seenUrls = new Set<string>();
  const allMatched = [...enrichedDbResults, ...liveOut.results].filter((item) => {
    if (seenUrls.has(item.opportunity.canonicalUrl)) return false;
    seenUrls.add(item.opportunity.canonicalUrl);
    return true;
  });
  const sections: PersonalizedDashboardSections = {
    bestMatching: [...allMatched]
      .filter((m) => m.eligibility.systemBOutcome !== "NOT_ELIGIBLE")
      .sort((a, b) => b.eligibility.matchScore - a.eligibility.matchScore)
      .slice(0, 12),
    eligible: allMatched.filter((m) => m.eligibility.systemBOutcome === "ELIGIBLE"),
    potentialMatches: allMatched.filter(
      (m) => m.eligibility.systemBOutcome === "POTENTIALLY_ELIGIBLE"
    ),
    needsMoreInfo: allMatched.filter(
      (m) => m.eligibility.systemBOutcome === "NEEDS_MORE_INFORMATION"
    ),
    recentlyDiscovered: allMatched.slice(0, 12),
    closingSoon: allMatched.filter((m) => Boolean(m.opportunity.applicationDeadline)),
    newlyPublished: allMatched.slice(0, 12),
    scholarships: allMatched.filter(
      (m) => m.opportunity.opportunityType === "scholarship"
    ),
    governmentJobs: allMatched.filter(
      (m) => m.opportunity.opportunityType === "job"
    ),
    schemes: allMatched.filter((m) => m.opportunity.opportunityType === "scheme"),
    apprenticeshipsAndFellowships: allMatched.filter(
      (m) =>
        m.opportunity.opportunityType === "apprenticeship" ||
        m.opportunity.opportunityType === "fellowship"
    ),
  };

  const savedOpportunities = (savedRows.data ?? [])
    .map((r) => {
      const oppRaw = r.opportunities as unknown as Record<string, unknown> | null;
      if (!oppRaw) return null;
      const opp: OpportunityRecord = {
        id: String(oppRaw.id),
        slug: String(oppRaw.slug),
        title: String(oppRaw.title),
        summary: (oppRaw.summary as string | null) ?? null,
        description: (oppRaw.description as string | null) ?? null,
        opportunityType: (oppRaw.opportunity_type as OpportunityRecord["opportunityType"]) ?? "other",
        sourceUrl: String(oppRaw.source_url),
        canonicalUrl: String(oppRaw.canonical_url),
        officialNotificationUrl: (oppRaw.official_notification_url as string | null) ?? null,
        officialApplicationUrl: (oppRaw.official_application_url as string | null) ?? null,
        pdfUrl: (oppRaw.pdf_url as string | null) ?? null,
        authorityName: String(oppRaw.authority_name),
        stateCode: (oppRaw.state_code as string | null) ?? null,
        isNational: Boolean(oppRaw.is_national ?? true),
        status: (oppRaw.status as OpportunityRecord["status"]) ?? "newly_discovered",
        verificationStatus:
          (oppRaw.verification_status as OpportunityRecord["verificationStatus"]) ?? "pending",
        officialVerificationStatus:
          (oppRaw.official_verification_status as OpportunityRecord["officialVerificationStatus"]) ??
          "NEEDS_REVIEW",
        lastVerifiedAt: (oppRaw.last_verified_at as string | null) ?? null,
        language: String(oppRaw.language ?? "en"),
        applicationDeadline: (oppRaw.application_deadline as string | null) ?? null,
        lastCheckedAt: String(oppRaw.last_checked_at),
        lastUpdatedAt: String(oppRaw.last_updated_at),
        contentHash: String(oppRaw.content_hash),
        version: Number(oppRaw.version ?? 1),
      };
      return {
        opportunity: opp,
        eligibility: calculateSystemBEligibility(opp, qualifications),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return (
    <DashboardClient
      userEmail={user.email ?? ""}
      fullName={(profile?.full_name as string) || ""}
      profileCompletion={calculateProfileCompletion(qualifications)}
      sections={sections}
      savedOpportunities={savedOpportunities}
      notifications={notifRows.data ?? []}
      searchHistory={searchRows.data ?? []}
    />
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-10">
          <div className="h-64 animate-pulse rounded-3xl bg-slate-200" />
        </div>
      }
    >
      <DashboardLoader />
    </Suspense>
  );
}
