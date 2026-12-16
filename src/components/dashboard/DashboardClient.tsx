"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Bookmark,
  CalendarClock,
  CheckCheck,
  Compass,
  History,
  Loader2,
  UserCheck,
} from "lucide-react";
import { OpportunityCard } from "@/components/opportunities/OpportunityCard";
import type { EnrichedOpportunity } from "@/lib/data/opportunities";
import type {
  DashboardMatchedOpportunity,
  PersonalizedDashboardSections,
} from "@/lib/matching/profile-filter";
import { buildPersonalizedDashboardSections } from "@/lib/matching/sections-builder";
import { getSafeHttpUrl } from "@/lib/security/safe-links";

interface NotificationRow {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
  opportunity_id?: string | null;
}

interface SearchHistoryRow {
  id: string;
  raw_query: string;
  result_count: number;
  created_at: string;
}

interface DashboardClientProps {
  userEmail: string;
  fullName: string;
  profileCompletion: number;
  sections: PersonalizedDashboardSections;
  initialAllMatched: DashboardMatchedOpportunity[];
  needsLiveHydration?: boolean;
  savedOpportunities: EnrichedOpportunity[];
  notifications: NotificationRow[];
  searchHistory: SearchHistoryRow[];
}

type SectionKey = keyof PersonalizedDashboardSections;

const SECTION_TABS: { key: SectionKey; label: string }[] = [
  { key: "bestMatching", label: "Best Matching" },
  { key: "eligible", label: "Eligible" },
  { key: "potentialMatches", label: "Potential Matches" },
  { key: "needsMoreInfo", label: "Needs More Info" },
  { key: "recentlyDiscovered", label: "Recently Discovered" },
  { key: "closingSoon", label: "Closing Soon" },
  { key: "newlyPublished", label: "Newly Published" },
  { key: "scholarships", label: "Scholarships for You" },
  { key: "governmentJobs", label: "Govt Jobs for You" },
  { key: "schemes", label: "Schemes for You" },
  { key: "apprenticeshipsAndFellowships", label: "Apprenticeships & Fellowships" },
];

export function DashboardClient({
  userEmail,
  fullName,
  profileCompletion,
  sections: initialSections,
  initialAllMatched,
  needsLiveHydration = false,
  savedOpportunities,
  notifications: initialNotifications,
  searchHistory,
}: DashboardClientProps) {
  const [notifications, setNotifications] = useState(initialNotifications);
  const [sections, setSections] = useState(initialSections);
  const [syncingLive, setSyncingLive] = useState(needsLiveHydration);
  const [activeSection, setActiveSection] = useState<SectionKey>("bestMatching");

  useEffect(() => {
    if (!needsLiveHydration) return;
    const controller = new AbortController();

    fetch("/api/search", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { results?: DashboardMatchedOpportunity[] } | null) => {
        if (!json?.results || json.results.length === 0) return;
        const seenUrls = new Set<string>();
        const merged = [...initialAllMatched, ...json.results].filter((item) => {
          if (seenUrls.has(item.opportunity.canonicalUrl)) return false;
          seenUrls.add(item.opportunity.canonicalUrl);
          return true;
        });
        setSections(buildPersonalizedDashboardSections(merged));
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setSyncingLive(false);
      });

    return () => controller.abort();
  }, [needsLiveHydration, initialAllMatched]);

  const activeItems: DashboardMatchedOpportunity[] = sections[activeSection] ?? [];
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-[#0b192c] p-5 text-white sm:flex-row sm:items-center sm:p-8">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">
            Personalized Opportunities
          </p>
          <h1 className="mt-1 text-xl font-extrabold sm:text-3xl">
            Welcome{fullName ? `, ${fullName}` : ""}
          </h1>
          <p className="mt-1 break-all text-xs text-slate-300">{userEmail}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-2xl border border-slate-700 bg-slate-900/60 px-4 py-2">
            <p className="text-[11px] text-slate-400">Profile Completion</p>
            <p className="text-lg font-bold text-blue-300">{profileCompletion}%</p>
          </div>
          <Link
            href="/profile"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500"
          >
            <UserCheck className="h-4 w-4" /> Update Profile
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-semibold text-slate-500">Eligible Opportunities</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700">
            {sections.eligible.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-semibold text-slate-500">Potential Matches</p>
          <p className="mt-1 text-2xl font-extrabold text-blue-700">
            {sections.potentialMatches.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-semibold text-slate-500">Closing Within 7 Days</p>
          <p className="mt-1 text-2xl font-extrabold text-rose-600">
            {sections.closingSoon.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-semibold text-slate-500">Unread Alerts</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-600">{unreadCount}</p>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        <div className="min-w-0 space-y-8 lg:col-span-8">
          {/* 11 Personalized Opportunity Sections */}
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-[#0b192c] sm:text-lg">
                <Compass className="h-5 w-5 shrink-0 text-blue-600" />
                <span>Personalized Discovery Sections</span>
                {syncingLive && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-blue-700">
                    <Loader2 className="h-3 w-3 animate-spin" /> Syncing live...
                  </span>
                )}
              </h2>
              <Link href="/discover" className="text-xs font-semibold text-blue-700 hover:underline">
                Full Search Explorer
              </Link>
            </div>

            <div className="mb-5 flex gap-1.5 overflow-x-auto pb-2 sm:flex-wrap sm:overflow-visible sm:pb-0">
              {SECTION_TABS.map((tab) => {
                const active = activeSection === tab.key;
                const count = sections[tab.key]?.length ?? 0;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveSection(tab.key)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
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
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
                No opportunities in &ldquo;{SECTION_TABS.find((t) => t.key === activeSection)?.label}&rdquo;
                yet. Update your qualification profile or run a search to discover matching opportunities.
              </div>
            ) : (
              <div className="space-y-4">
                {activeItems.slice(0, 12).map((item) => (
                  <OpportunityCard
                    key={item.opportunity.id}
                    opportunity={item.opportunity}
                    eligibility={item.eligibility}
                    initialAiExplanation={item.aiExplanation}
                  />
                ))}
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-[#0b192c]">
              <Bookmark className="h-5 w-5 text-blue-600" /> Saved Opportunities
            </h2>
            {savedOpportunities.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
                You haven&apos;t bookmarked any opportunities yet.
              </div>
            ) : (
              <div className="space-y-4">
                {savedOpportunities.map((item) => (
                  <OpportunityCard
                    key={item.opportunity.id}
                    opportunity={item.opportunity}
                    eligibility={item.eligibility}
                    initialSaved
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Notifications, Deadlines, Search History */}
        <aside className="space-y-6 lg:col-span-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#0b192c]">
                <Bell className="h-4 w-4 text-blue-600" /> Alerts &amp; Notifications
              </h2>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                </button>
              )}
            </div>
            <div className="mt-3 space-y-2.5">
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-500">No alerts yet.</p>
              ) : (
                notifications.slice(0, 8).map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-xl border p-3 text-xs ${
                      n.is_read
                        ? "border-slate-100 bg-slate-50 text-slate-600"
                        : "border-blue-200 bg-blue-50/70 text-[#0b192c]"
                    }`}
                  >
                    <p className="font-semibold">{n.title}</p>
                    <p className="mt-1 text-[11px]">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#0b192c]">
              <CalendarClock className="h-4 w-4 text-blue-600" /> Closing Soon
            </h2>
            <div className="mt-3 space-y-2">
              {sections.closingSoon.length === 0 ? (
                <p className="text-xs text-slate-500">No deadlines within the next 7 days.</p>
              ) : (
                sections.closingSoon.slice(0, 6).map((u) => {
                  const safeUrl =
                    getSafeHttpUrl(u.opportunity.officialApplicationUrl) ||
                    getSafeHttpUrl(u.opportunity.officialNotificationUrl) ||
                    getSafeHttpUrl(u.opportunity.sourceUrl);
                  if (!safeUrl) return null;
                  return (
                    <a
                      key={u.opportunity.id}
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-xs hover:border-blue-200"
                    >
                      <p className="font-semibold text-[#0b192c] line-clamp-1">
                        {u.opportunity.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-rose-700 font-medium">
                        Due:{" "}
                        {new Date(u.opportunity.applicationDeadline!).toLocaleDateString("en-IN")}
                      </p>
                    </a>
                  );
                })
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#0b192c]">
              <History className="h-4 w-4 text-blue-600" /> Recent Search History
            </h2>
            <div className="mt-3 space-y-2">
              {searchHistory.length === 0 ? (
                <p className="text-xs text-slate-500">No searches recorded yet.</p>
              ) : (
                searchHistory.map((sq) => (
                  <Link
                    key={sq.id}
                    href={`/discover?q=${encodeURIComponent(sq.raw_query)}`}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs hover:bg-blue-50"
                  >
                    <span className="truncate font-medium text-slate-700">{sq.raw_query}</span>
                    <span className="ml-2 shrink-0 text-[11px] text-slate-500">
                      {sq.result_count} hits
                    </span>
                  </Link>
                ))
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
