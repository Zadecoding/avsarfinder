"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Filter,
  Info,
  Search,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { OpportunityCard } from "@/components/opportunities/OpportunityCard";
import { AdSlot } from "@/components/ads/AdSlot";
import {
  EDUCATION_LEVELS,
  INDIAN_STATES_AND_UTS,
  OPPORTUNITY_TYPE_LABELS,
} from "@/lib/constants/india";
import type { EnrichedOpportunity } from "@/lib/data/opportunities";
import type {
  AdSenseConfig,
  EligibilityMatchStatus,
  OpportunityType,
  SearchFilterState,
} from "@/types/domain";

interface DiscoverClientProps {
  initialQuery: string;
  initialResults: EnrichedOpportunity[];
  parsedFilters: SearchFilterState;
  detectedHighlights: string[];
  adsConfig: AdSenseConfig;
  isAuthenticated: boolean;
  isAdmin?: boolean;
  savedIds: string[];
  hasProfile: boolean;
  isProfileMode?: boolean;
  needsLiveHydration?: boolean;
}

const MATCH_TABS: { key: "all" | EligibilityMatchStatus; label: string }[] = [
  { key: "all", label: "All Results" },
  { key: "eligible", label: "Eligible" },
  { key: "potentially_eligible", label: "Potentially Eligible" },
  { key: "requires_more_info", label: "Requires More Info" },
  { key: "not_eligible", label: "Not Eligible" },
];

export function DiscoverClient({
  initialQuery,
  initialResults,
  parsedFilters,
  detectedHighlights,
  adsConfig,
  isAuthenticated,
  isAdmin = false,
  savedIds,
  hasProfile,
  isProfileMode = false,
  needsLiveHydration = false,
}: DiscoverClientProps) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [stateFilter, setStateFilter] = useState(parsedFilters.stateCode || "");
  const [typeFilter, setTypeFilter] = useState<string>(
    parsedFilters.opportunityTypes?.[0] || ""
  );
  const [eduFilter, setEduFilter] = useState<string>(
    parsedFilters.educationLevel || ""
  );
  const [includeExpired, setIncludeExpired] = useState(
    Boolean(parsedFilters.includeExpired)
  );
  const [activeTab, setActiveTab] = useState<"all" | EligibilityMatchStatus>("all");
  const [results, setResults] = useState<EnrichedOpportunity[]>(initialResults);
  const [loading, setLoading] = useState(needsLiveHydration && initialResults.length === 0);
  const [hydratingLive, setHydratingLive] = useState(needsLiveHydration);
  const [highlights, setHighlights] = useState<string[]>(detectedHighlights);

  // Hydrate live web results asynchronously (never blocks SSR navigation) and support guest localStorage profile
  useEffect(() => {
    let guestEdu = "";
    let guestState = "";
    let guestCat = "";
    let hasGuestFallback = false;

    if (!isAuthenticated && !isProfileMode && !initialQuery && !parsedFilters.educationLevel && !parsedFilters.stateCode) {
      try {
        const raw = localStorage.getItem("avsarfinder_guest_profile");
        if (raw) {
          const guest = JSON.parse(raw) as {
            educationLevel?: string;
            stateCode?: string;
            category?: string;
          };
          if (guest.educationLevel || guest.stateCode) {
            hasGuestFallback = true;
            guestEdu = guest.educationLevel || "";
            guestState = guest.stateCode || "";
            guestCat = guest.category || "";
          }
        }
      } catch {
        // ignore storage errors
      }
    }

    if (!needsLiveHydration && !hasGuestFallback) {
      return;
    }

    const params = new URLSearchParams();
    if (initialQuery.trim()) params.set("q", initialQuery.trim());
    const effState = hasGuestFallback ? guestState : parsedFilters.stateCode || "";
    const effEdu = hasGuestFallback ? guestEdu : parsedFilters.educationLevel || "";
    const effType = parsedFilters.opportunityTypes?.[0] || "";
    const effCat = hasGuestFallback ? guestCat : parsedFilters.category || "";

    if (effState) params.set("state", effState);
    if (effType) params.set("type", effType);
    if (effEdu) params.set("edu", effEdu);
    if (effCat) params.set("cat", effCat);
    if (parsedFilters.includeExpired) params.set("expired", "true");

    const controller = new AbortController();
    fetch(`/api/search?${params.toString()}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { results?: EnrichedOpportunity[]; detectedHighlights?: string[] } | null) => {
        if (hasGuestFallback) {
          if (guestEdu) setEduFilter(guestEdu);
          if (guestState) setStateFilter(guestState);
        }
        if (json?.results) {
          setResults((prev) => {
            if (hasGuestFallback || prev.length === 0) return json.results!;
            const seen = new Set(prev.map((p) => p.opportunity.canonicalUrl));
            const extras = json.results!.filter((r) => !seen.has(r.opportunity.canonicalUrl));
            return [...prev, ...extras];
          });
        }
        if (json?.detectedHighlights?.length) {
          setHighlights(json.detectedHighlights);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          setHydratingLive(false);
        }
      });

    return () => controller.abort();
  }, [
    needsLiveHydration,
    isAuthenticated,
    isProfileMode,
    initialQuery,
    parsedFilters.educationLevel,
    parsedFilters.stateCode,
    parsedFilters.category,
    parsedFilters.includeExpired,
    parsedFilters.opportunityTypes,
  ]);

  const tabCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: results.length,
      eligible: 0,
      potentially_eligible: 0,
      requires_more_info: 0,
      not_eligible: 0,
    };
    for (const r of results) {
      counts[r.eligibility.overallStatus] =
        (counts[r.eligibility.overallStatus] ?? 0) + 1;
    }
    return counts;
  }, [results]);

  const filteredResults = useMemo(() => {
    if (activeTab === "all") return results;
    return results.filter((r) => r.eligibility.overallStatus === activeTab);
  }, [results, activeTab]);

  async function runSearch(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (stateFilter) params.set("state", stateFilter);
      if (typeFilter) params.set("type", typeFilter);
      if (eduFilter) params.set("edu", eduFilter);
      if (includeExpired) params.set("expired", "true");

      router.replace(`/discover?${params.toString()}`, { scroll: false });
      const res = await fetch(`/api/search?${params.toString()}`);
      if (res.ok) {
        const json = (await res.json()) as {
          results: EnrichedOpportunity[];
          detectedHighlights: string[];
        };
        setResults(json.results);
        setHighlights(json.detectedHighlights ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleSave(opportunityId: string, nextSaved: boolean) {
    if (!isAuthenticated) {
      router.push("/auth/login?next=/discover");
      return;
    }
    if (nextSaved) {
      await fetch("/api/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ opportunityId }),
      });
    } else {
      await fetch(`/api/saved?opportunityId=${encodeURIComponent(opportunityId)}`, {
        method: "DELETE",
      });
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Search Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <form onSubmit={runSearch} className="flex flex-col gap-3 md:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Search naturally: e.g. "12th pass jobs in Bihar" or "graduate scholarship UP" or "PM Mudra scheme"'
              className="w-full rounded-xl border border-slate-300 py-2.5 pl-11 pr-4 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0b192c] to-blue-800 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:from-blue-700 hover:to-blue-600 disabled:opacity-60"
            >
              {loading ? "Searching..." : "Search & Match"}
            </button>
        </form>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select
            aria-label="Filter by State or UT"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="">All States &amp; UTs (India)</option>
            {INDIAN_STATES_AND_UTS.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Opportunity Type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="">All Opportunity Categories</option>
            {(Object.keys(OPPORTUNITY_TYPE_LABELS) as OpportunityType[]).map((t) => (
              <option key={t} value={t}>
                {OPPORTUNITY_TYPE_LABELS[t].label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Qualification Level"
            value={eduFilter}
            onChange={(e) => setEduFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="">Any Qualification Tier</option>
            {EDUCATION_LEVELS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={includeExpired}
              onChange={(e) => setIncludeExpired(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            Include Expired Notifications
          </label>
        </div>

        {highlights.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700">
              <Sparkles className="h-3.5 w-3.5" /> Applied Filters:
            </span>
            {highlights.map((h) => (
              <span
                key={h}
                className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700"
              >
                {h}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Main Content + Sidebar */}
      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">
          {!hasProfile && (
            <div className="mb-5 flex flex-col items-start justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-2.5">
                <UserCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
                <div>
                  <p className="text-sm font-semibold text-[#0b192c]">
                    Update your Qualification Profile for instant tailored jobs &amp; schemes
                  </p>
                  <p className="text-xs text-slate-600">
                    Enter your education, state, and category to discover matching
                    opportunities and jump directly to official apply portals.
                  </p>
                </div>
              </div>
              <Link
                href="/profile"
                className="shrink-0 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Set Qualification
              </Link>
            </div>
          )}

          {/* 4-tier Eligibility Tabs */}
          <div className="mb-5 flex gap-2 overflow-x-auto pb-2 sm:flex-wrap sm:overflow-visible sm:pb-0">
            {MATCH_TABS.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-[#0b192c] text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {tab.label}
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                      active ? "bg-blue-500 text-white" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {tabCounts[tab.key] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="space-y-4">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <div className="flex gap-2">
                    <div className="skeleton-shimmer h-5 w-20 rounded-full" />
                    <div className="skeleton-shimmer h-5 w-28 rounded-full" />
                  </div>
                  <div className="skeleton-shimmer mt-4 h-6 w-3/4 rounded-lg" />
                  <div className="skeleton-shimmer mt-2 h-4 w-full rounded-lg" />
                  <div className="skeleton-shimmer mt-1.5 h-4 w-5/6 rounded-lg" />
                  <div className="skeleton-shimmer mt-4 h-12 w-full rounded-xl" />
                </div>
              ))}
            </div>
          ) : filteredResults.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <Filter className="mx-auto h-10 w-10 text-slate-300" />
              <h2 className="mt-4 text-lg font-bold text-[#0b192c]">
                No live opportunities matched these exact filters
              </h2>
              <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
                Try a broader keyword (like &ldquo;graduate government jobs&rdquo; or
                &ldquo;Bihar scholarship&rdquo;), or update your Qualification Profile to
                search across official portals directly.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <Link
                  href="/profile"
                  className="rounded-lg bg-[#0b192c] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Update Qualification Profile
                </Link>
                {isAdmin && (
                  <Link
                    href="/admin"
                    className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Provider Settings
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.2 }}
              className="space-y-4"
            >
              <div className="flex flex-col gap-1 px-1 text-xs font-medium text-slate-500 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  Showing <strong className="text-[#0b192c]">{filteredResults.length}</strong>{" "}
                  official opportunities
                  {hydratingLive && " (updating live matches...)"}
                </span>
                <span>Click Apply to open the official portal</span>
              </div>
              {filteredResults.map((item) => (
                <OpportunityCard
                  key={item.opportunity.id}
                  opportunity={item.opportunity}
                  eligibility={item.eligibility}
                  initialSaved={savedIds.includes(item.opportunity.id)}
                  onToggleSave={item.opportunity.isEphemeralLiveResult ? undefined : handleToggleSave}
                />
              ))}
            </motion.div>
          )}
        </div>

        <aside className="space-y-6 lg:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#0b192c]">
              <Info className="h-4 w-4 text-blue-600" />
              Official Portal Guidance
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Click <strong>Apply / Official Website</strong> on any opportunity card to go
              directly to the official government notice or application portal. Always verify
              final dates and rules in the official PDF before applying.
            </p>
            <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3">
              <Link
                href="/profile"
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Update Qualification Profile &rarr;
              </Link>
              <Link
                href="/dashboard"
                className="text-xs font-semibold text-slate-700 hover:underline"
              >
                View Saved &amp; Personalized Dashboard &rarr;
              </Link>
            </div>
          </div>

          <AdSlot placement="search_results_sidebar" config={adsConfig} />
        </aside>
      </div>
    </div>
  );
}
