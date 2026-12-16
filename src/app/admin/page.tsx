import React, { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { AdminClient } from "@/components/admin/AdminClient";
import { getAdSenseConfig, getCurrentUserContext } from "@/lib/data/opportunities";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getSearchProvidersStatus } from "@/lib/search/providers";
import { getGovApiAdaptersStatus } from "@/lib/discovery/gov-apis";
import { getProviderUsageSummary } from "@/lib/ai/gemini-client";
import { getSystemAScheduleSnapshot } from "@/lib/discovery/scheduler";

export const metadata: Metadata = {
  title: "Admin Operations Console",
  robots: { index: false, follow: false },
};

async function AdminLoader() {
  const { user, isAdmin, adminRole } = await getCurrentUserContext();

  if (!user || !isAdmin || !adminRole) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-extrabold text-[#0b192c]">
          Admin Access Required
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          This operations console is restricted by Role-Based Access Control (`admin_users`).
          Sign in with an authorized administrator account to manage sources, discovery
          sweeps, and verification queues.
        </p>
        <Link
          href="/auth/login?next=/admin"
          className="mt-6 inline-block rounded-xl bg-[#0b192c] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Sign In as Administrator
        </Link>
      </div>
    );
  }

  const admin = createAdminSupabaseClient();
  const [
    sources,
    discovered,
    runs,
    logs,
    pendingOpps,
    adsConfig,
    usageSummary,
    schedule,
    newOppsCount,
    expiredOppsCount,
    changedOppsCount,
    failedJobsCount,
    userProfilesCount,
    matchingProcessedCount,
    matchingPendingCount,
    matchingErrorsCount,
    totalMatchesCount,
  ] = await Promise.all([
    admin
      ? admin.from("opportunity_sources").select("*").order("priority_score", { ascending: false }).limit(100)
      : { data: [] },
    admin
      ? admin.from("discovered_sources").select("*").order("created_at", { ascending: false }).limit(50)
      : { data: [] },
    admin
      ? admin.from("ingestion_runs").select("*").order("started_at", { ascending: false }).limit(15)
      : { data: [] },
    admin
      ? admin.from("ingestion_logs").select("*").order("created_at", { ascending: false }).limit(40)
      : { data: [] },
    admin
      ? admin
          .from("opportunities")
          .select("id, title, authority_name, source_url, verification_status, official_verification_status")
          .eq("verification_status", "pending")
          .limit(20)
      : { data: [] },
    getAdSenseConfig(),
    getProviderUsageSummary(),
    getSystemAScheduleSnapshot(),
    admin
      ? admin
          .from("opportunities")
          .select("id", { count: "exact", head: true })
          .eq("status", "newly_discovered")
      : { count: 0 },
    admin
      ? admin
          .from("opportunities")
          .select("id", { count: "exact", head: true })
          .eq("status", "expired")
      : { count: 0 },
    admin
      ? admin
          .from("opportunities")
          .select("id", { count: "exact", head: true })
          .eq("status", "recently_updated")
      : { count: 0 },
    admin
      ? admin
          .from("background_jobs")
          .select("id", { count: "exact", head: true })
          .in("status", ["failed", "dead_letter"])
      : { count: 0 },
    admin
      ? admin.from("user_qualifications").select("id", { count: "exact", head: true })
      : { count: 0 },
    admin
      ? admin
          .from("matching_jobs")
          .select("id", { count: "exact", head: true })
          .eq("status", "completed")
      : { count: 0 },
    admin
      ? admin
          .from("matching_jobs")
          .select("id", { count: "exact", head: true })
          .in("status", ["queued", "running"])
      : { count: 0 },
    admin
      ? admin
          .from("matching_jobs")
          .select("id", { count: "exact", head: true })
          .eq("status", "failed")
      : { count: 0 },
    admin
      ? admin.from("user_opportunity_matches").select("id", { count: "exact", head: true })
      : { count: 0 },
  ]);

  return (
    <AdminClient
      adminRole={adminRole}
      initialSources={sources.data ?? []}
      initialDiscovered={discovered.data ?? []}
      initialRuns={runs.data ?? []}
      initialLogs={logs.data ?? []}
      pendingOpportunities={pendingOpps.data ?? []}
      searchProviders={getSearchProvidersStatus()}
      govApis={getGovApiAdaptersStatus()}
      initialAdSense={adsConfig}
      systemAMetrics={{
        latestRunStatus: runs.data?.[0]?.status ?? "idle",
        lastSuccessfulDiscoveryAt: schedule.lastSuccessfulDiscoveryAt,
        nextScheduledDiscoveryAt: schedule.nextScheduledDiscoveryAt,
        newOpportunitiesCount: newOppsCount.count ?? 0,
        awaitingVerificationCount: pendingOpps.data?.length ?? 0,
        failedJobsCount: failedJobsCount.count ?? 0,
        expiredOpportunitiesCount: expiredOppsCount.count ?? 0,
        changedNotificationsCount: changedOppsCount.count ?? 0,
        todayTokens: usageSummary.todayTokens,
        monthTokens: usageSummary.monthTokens,
        dailyTokenLimit: usageSummary.budget.dailyGeminiTokenLimit,
        todayGeminiSearches: usageSummary.todayGeminiSearches,
        todayTavilySearches: usageSummary.todayTavilySearches,
      }}
      systemBMetrics={{
        registeredProfilesCount: userProfilesCount.count ?? 0,
        matchingJobsProcessed: matchingProcessedCount.count ?? 0,
        opportunitiesMatchedCount: totalMatchesCount.count ?? 0,
        pendingMatchingJobs: matchingPendingCount.count ?? 0,
        eligibilityErrorsCount: matchingErrorsCount.count ?? 0,
        todayExplainCalls: usageSummary.todayExplainCalls,
      }}
    />
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-10">
          <div className="h-64 animate-pulse rounded-3xl bg-slate-200" />
        </div>
      }
    >
      <AdminLoader />
    </Suspense>
  );
}
