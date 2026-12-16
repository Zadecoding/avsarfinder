"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Plus,
  Settings,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { INDIAN_STATES_AND_UTS } from "@/lib/constants/india";
import type { GovApiStatus } from "@/lib/discovery/gov-apis";
import type { SearchProviderInfo } from "@/lib/search/providers";
import type { AdSenseConfig } from "@/types/domain";

interface AdminSourceRow {
  id: string;
  name: string;
  base_url: string;
  normalized_domain: string;
  adapter_type: string;
  state_code: string | null;
  verification_status: string;
  is_official_gov_domain: boolean;
  is_active: boolean;
  priority_score: number;
  reliability_score: number;
  failure_count: number;
  last_crawled_at: string | null;
  last_error: string | null;
}

interface DiscoveredSourceRow {
  id: string;
  candidate_url: string;
  normalized_domain: string;
  title: string | null;
  discovered_via: string;
  is_official_gov_domain: boolean;
  confidence_score: number;
  status: string;
}

interface IngestionRunRow {
  id: string;
  run_type: string;
  trigger_source: string;
  status: string;
  started_at: string;
  sources_processed: number;
  sources_discovered: number;
  opportunities_created: number;
  opportunities_updated: number;
  errors_count: number;
}

interface IngestionLogRow {
  id: string;
  level: string;
  stage: string;
  message: string;
  created_at: string;
}

interface PendingOppRow {
  id: string;
  title: string;
  authority_name: string;
  source_url: string;
  verification_status: string;
}

interface SystemAMetrics {
  latestRunStatus: string;
  lastSuccessfulDiscoveryAt: string | null;
  nextScheduledDiscoveryAt: string;
  newOpportunitiesCount: number;
  awaitingVerificationCount: number;
  failedJobsCount: number;
  expiredOpportunitiesCount: number;
  changedNotificationsCount: number;
  todayTokens: number;
  monthTokens: number;
  dailyTokenLimit: number;
  todayGeminiSearches: number;
  todayTavilySearches: number;
}

interface SystemBMetrics {
  registeredProfilesCount: number;
  matchingJobsProcessed: number;
  opportunitiesMatchedCount: number;
  pendingMatchingJobs: number;
  eligibilityErrorsCount: number;
  todayExplainCalls: number;
}

interface AdminClientProps {
  adminRole: string;
  initialSources: AdminSourceRow[];
  initialDiscovered: DiscoveredSourceRow[];
  initialRuns: IngestionRunRow[];
  initialLogs: IngestionLogRow[];
  pendingOpportunities: PendingOppRow[];
  searchProviders: SearchProviderInfo[];
  govApis: GovApiStatus[];
  initialAdSense: AdSenseConfig;
  systemAMetrics: SystemAMetrics;
  systemBMetrics: SystemBMetrics;
}

export function AdminClient({
  adminRole,
  initialSources,
  initialDiscovered,
  initialRuns,
  initialLogs,
  pendingOpportunities: initPending,
  searchProviders,
  govApis,
  initialAdSense,
  systemAMetrics,
  systemBMetrics,
}: AdminClientProps) {
  const [sources, setSources] = useState(initialSources);
  const [discovered, setDiscovered] = useState(initialDiscovered);
  const [pendingOpps, setPendingOpps] = useState(initPending);
  const [adsConfig, setAdsConfig] = useState(initialAdSense);
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Add source form state
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newFeedUrl, setNewFeedUrl] = useState("");
  const [newAdapter, setNewAdapter] = useState("html");
  const [newState, setNewState] = useState("IN");
  const [newPriority, setNewPriority] = useState(75);

  async function triggerPipeline(
    action:
      | "run_discovery"
      | "run_ai_discovery"
      | "run_ingestion"
      | "run_monitor_cycle"
      | "retry_failed_jobs"
      | "run_system_b_matching"
      | "recheck_opportunity",
    sourceId?: string,
    opportunityId?: string
  ) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, sourceId, opportunityId }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      setBanner(json.message || json.error || "Pipeline completed.");
    } finally {
      setBusy(false);
    }
  }

  async function addSource(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          baseUrl: newUrl,
          feedUrl: newFeedUrl || null,
          adapterType: newAdapter,
          stateCode: newState || null,
          priorityScore: newPriority,
        }),
      });
      const json = (await res.json()) as { source?: AdminSourceRow; error?: string };
      if (res.ok && json.source) {
        setSources((prev) => [json.source!, ...prev]);
        setNewName("");
        setNewUrl("");
        setNewFeedUrl("");
        setBanner(`Registered source: ${json.source.name}`);
      } else {
        setBanner(json.error || "Failed to add source.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function toggleSource(id: string, nextActive: boolean) {
    await fetch("/api/admin/sources", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_source", id, isActive: nextActive }),
    });
    setSources((prev) =>
      prev.map((s) => (s.id === id ? { ...s, is_active: nextActive } : s))
    );
  }

  async function handleDiscovered(id: string, action: "promote_discovered" | "reject_discovered") {
    const res = await fetch("/api/admin/sources", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, id }),
    });
    if (res.ok) {
      setDiscovered((prev) =>
        prev.map((d) =>
          d.id === id
            ? { ...d, status: action === "promote_discovered" ? "promoted" : "rejected" }
            : d
        )
      );
    }
  }

  async function verifyOpportunity(id: string, status: "verified" | "rejected") {
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "verify_opportunity",
        opportunityId: id,
        verificationStatus: status,
      }),
    });
    if (res.ok) {
      setPendingOpps((prev) => prev.filter((o) => o.id !== id));
    }
  }

  async function saveAdSense(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/admin/adsense", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(adsConfig),
    });
    const json = (await res.json()) as { error?: string };
    setBanner(res.ok ? "AdSense configuration updated." : json.error || "Failed to update AdSense.");
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-[#0b192c] p-6 text-white sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/20 px-3 py-0.5 text-xs font-semibold text-blue-300">
            <ShieldCheck className="h-3.5 w-3.5" /> Admin Role: {adminRole}
          </span>
          <h1 className="mt-2 text-2xl font-extrabold">
            AvsarFinder Operations &amp; Discovery Control Center
          </h1>
          <p className="mt-1 text-xs text-slate-300">
            Manage unlimited official sources, autonomous discovery sweeps, extraction
            logs, verification queue, and AdSense placements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200">
            <CheckCircle2 className="h-4 w-4" /> Profile-Scoped BG Crawl + On-Demand Search
          </span>
        </div>
      </div>

      {banner && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-900">
          {banner}
        </div>
      )}

      {/* System A & System B Operational Dashboards */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0b192c]">
              System A — Continuous Discovery Telemetry
            </h2>
            <button
              type="button"
              disabled={busy}
              onClick={() => triggerPipeline("retry_failed_jobs")}
              className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
            >
              Retry Failed Jobs ({systemAMetrics.failedJobsCount})
            </button>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-slate-500">Latest Job Status</p>
              <p className="mt-0.5 font-bold uppercase text-[#0b192c]">
                {systemAMetrics.latestRunStatus}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-slate-500">New Opportunities</p>
              <p className="mt-0.5 font-bold text-blue-700">
                {systemAMetrics.newOpportunitiesCount}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-slate-500">Awaiting Verification</p>
              <p className="mt-0.5 font-bold text-amber-700">
                {systemAMetrics.awaitingVerificationCount}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-slate-500">Expired Opportunities</p>
              <p className="mt-0.5 font-bold text-rose-700">
                {systemAMetrics.expiredOpportunitiesCount}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-slate-500">Changed Notices</p>
              <p className="mt-0.5 font-bold text-indigo-700">
                {systemAMetrics.changedNotificationsCount}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-slate-500">Gemini / Tavily Today</p>
              <p className="mt-0.5 font-bold text-[#0b192c]">
                {systemAMetrics.todayGeminiSearches} / {systemAMetrics.todayTavilySearches}
              </p>
            </div>
          </div>
          <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 space-y-1">
            <p>
              <strong>Last Successful Discovery:</strong>{" "}
              {systemAMetrics.lastSuccessfulDiscoveryAt
                ? new Date(systemAMetrics.lastSuccessfulDiscoveryAt).toLocaleString("en-IN")
                : "Not yet run"}
            </p>
            <p>
              <strong>Next Scheduled Discovery:</strong>{" "}
              {new Date(systemAMetrics.nextScheduledDiscoveryAt).toLocaleString("en-IN")}
            </p>
            <p>
              <strong>Gemini Tokens (Today / Month):</strong>{" "}
              {systemAMetrics.todayTokens.toLocaleString("en-IN")} /{" "}
              {systemAMetrics.monthTokens.toLocaleString("en-IN")} (Daily cap:{" "}
              {systemAMetrics.dailyTokenLimit.toLocaleString("en-IN")})
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0b192c]">
              System B — Personalized Matching Telemetry
            </h2>
            <button
              type="button"
              disabled={busy}
              onClick={() => triggerPipeline("run_system_b_matching")}
              className="rounded-lg bg-[#0b192c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Run Incremental Matching
            </button>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-slate-500">User Profiles</p>
              <p className="mt-0.5 font-bold text-[#0b192c]">
                {systemBMetrics.registeredProfilesCount}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-slate-500">Matching Jobs Done</p>
              <p className="mt-0.5 font-bold text-emerald-700">
                {systemBMetrics.matchingJobsProcessed}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-slate-500">Opportunities Matched</p>
              <p className="mt-0.5 font-bold text-blue-700">
                {systemBMetrics.opportunitiesMatchedCount}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-slate-500">Pending Matching Jobs</p>
              <p className="mt-0.5 font-bold text-amber-700">
                {systemBMetrics.pendingMatchingJobs}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-slate-500">Eligibility Errors</p>
              <p className="mt-0.5 font-bold text-rose-700">
                {systemBMetrics.eligibilityErrorsCount}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-slate-500">Gemini Explanations Today</p>
              <p className="mt-0.5 font-bold text-indigo-700">
                {systemBMetrics.todayExplainCalls}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            System B computes deterministic eligibility in backend code and invokes Gemini
            only for complex notification wording, caching explanations per user-opportunity
            pair in <code>user_opportunity_matches</code>.
          </p>
        </div>
      </section>

      {/* Search API & Gov API Integration Status */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="flex items-center gap-2 text-base font-bold text-[#0b192c]">
            <Activity className="h-4 w-4 text-blue-600" /> Search Provider Adapters
          </h2>
          <div className="mt-3 space-y-2">
            {searchProviders.map((sp) => (
              <div
                key={sp.id}
                className="flex flex-col items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#0b192c]">{sp.name}</p>
                  <p className="break-all font-mono text-[11px] text-slate-500">
                    Env: {sp.requiredEnvVars.join(", ")}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 font-semibold ${
                    sp.configured
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {sp.configured ? "Configured" : sp.optional ? "Optional (Disabled)" : "Not Configured"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="flex items-center gap-2 text-base font-bold text-[#0b192c]">
            <Database className="h-4 w-4 text-blue-600" /> Official Government API Adapters
          </h2>
          <div className="mt-3 space-y-2">
            {govApis.map((api) => (
              <div
                key={api.id}
                className="flex flex-col items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#0b192c]">{api.name}</p>
                  <p className="break-words text-[11px] text-slate-500">{api.docsNote}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 font-semibold ${
                    api.configured
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {api.configured ? "Configured" : api.optional ? "Optional (Disabled)" : "Credentials Needed"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Register Unlimited Source Form + Active Registry */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-[#0b192c]">
          <Plus className="h-5 w-5 text-blue-600" /> Register Official Opportunity Source
        </h2>
        <form onSubmit={addSource} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input
            required
            type="text"
            placeholder="Authority / Portal Name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs lg:col-span-2"
          />
          <input
            required
            type="url"
            placeholder="https://portal.gov.in"
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs lg:col-span-2"
          />
          <input
            type="url"
            placeholder="Optional RSS/Sitemap URL"
            value={newFeedUrl}
            onChange={(e) => setNewFeedUrl(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <select
            value={newAdapter}
            onChange={(e) => setNewAdapter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="html">HTML Extractor</option>
            <option value="rss">RSS Feed</option>
            <option value="atom">Atom Feed</option>
            <option value="sitemap">XML Sitemap</option>
            <option value="ogd_india">OGD India API (Optional)</option>
            <option value="api_setu">API Setu (Optional)</option>
          </select>
          <select
            value={newState}
            onChange={(e) => setNewState(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs lg:col-span-2"
          >
            {INDIAN_STATES_AND_UTS.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={100}
            value={newPriority}
            onChange={(e) => setNewPriority(Number(e.target.value))}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[#0b192c] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 lg:col-span-2"
          >
            Add to Dynamic Source Registry
          </button>
        </form>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                <th className="py-2 pr-4">Source</th>
                <th className="py-2 pr-4">Adapter</th>
                <th className="py-2 pr-4">Reliability</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sources.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-slate-500">
                    No sources registered yet. Add an official source above or run Source
                    Discovery Sweep.
                  </td>
                </tr>
              ) : (
                sources.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-4">
                      <p className="font-semibold text-[#0b192c]">{s.name}</p>
                      <p className="font-mono text-[11px] text-slate-500">{s.base_url}</p>
                    </td>
                    <td className="py-2.5 pr-4 uppercase font-mono">{s.adapter_type}</td>
                    <td className="py-2.5 pr-4">
                      {s.reliability_score}% ({s.failure_count} err)
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          s.is_active
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {s.is_active ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td className="py-2.5 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => triggerPipeline("run_ingestion", s.id)}
                        className="rounded border border-blue-200 px-2 py-1 font-semibold text-blue-700 hover:bg-blue-50"
                      >
                        Crawl Now
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSource(s.id, !s.is_active)}
                        className="rounded border border-slate-200 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {s.is_active ? "Disable" : "Enable"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Discovered Sources Queue & Verification Queue */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-[#0b192c]">
            Auto-Discovered Candidate Sources
          </h2>
          <div className="mt-3 space-y-2.5">
            {discovered.length === 0 ? (
              <p className="text-xs text-slate-500">No discovered sources pending review.</p>
            ) : (
              discovered.slice(0, 15).map((d) => (
                <div
                  key={d.id}
                  className="flex flex-col items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 w-full">
                    <p className="truncate font-semibold text-[#0b192c]">
                      {d.title || d.normalized_domain}
                    </p>
                    <p className="truncate font-mono text-[11px] text-slate-500">
                      {d.candidate_url} ({d.discovered_via})
                    </p>
                  </div>
                  {d.status === "pending" ? (
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDiscovered(d.id, "promote_discovered")}
                        className="rounded bg-emerald-600 px-2 py-1 font-semibold text-white"
                      >
                        Promote
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDiscovered(d.id, "reject_discovered")}
                        className="rounded bg-slate-200 px-2 py-1 font-semibold text-slate-700"
                      >
                        Reject
                      </button>
                    </div>
                  ) : (
                    <span className="shrink-0 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase">
                      {d.status}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-[#0b192c]">
            Opportunity Verification Queue
          </h2>
          <div className="mt-3 space-y-2.5">
            {pendingOpps.length === 0 ? (
              <p className="text-xs text-slate-500">No opportunities awaiting verification.</p>
            ) : (
              pendingOpps.map((o) => (
                <div
                  key={o.id}
                  className="flex flex-col items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 w-full">
                    <p className="truncate font-semibold text-[#0b192c]">{o.title}</p>
                    <p className="truncate text-[11px] text-slate-500">{o.authority_name}</p>
                  </div>
                  <div className="flex flex-wrap shrink-0 gap-1.5">
                    <button
                      type="button"
                      onClick={() => triggerPipeline("recheck_opportunity", undefined, o.id)}
                      className="rounded border border-blue-200 bg-blue-50 px-2 py-1 font-semibold text-blue-700"
                    >
                      Recheck
                    </button>
                    <button
                      type="button"
                      onClick={() => verifyOpportunity(o.id, "verified")}
                      className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 font-semibold text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => verifyOpportunity(o.id, "rejected")}
                      className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-1 font-semibold text-white"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Ingestion Runs & Error Logs */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-[#0b192c]">Recent Ingestion Runs</h2>
          <div className="mt-3 space-y-2 text-xs">
            {initialRuns.length === 0 ? (
              <p className="text-slate-500">No ingestion runs recorded yet.</p>
            ) : (
              initialRuns.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col items-start justify-between gap-1 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="font-semibold text-[#0b192c]">
                      {r.run_type} ({r.status})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Sources: {r.sources_processed} | Discovered: {r.sources_discovered} |
                      Created: {r.opportunities_created} | Updated: {r.opportunities_updated}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {new Date(r.started_at).toLocaleString("en-IN")}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="flex items-center gap-2 text-base font-bold text-[#0b192c]">
            <AlertTriangle className="h-4 w-4 text-amber-600" /> Recent Extraction &amp; Crawl Logs
          </h2>
          <div className="mt-3 space-y-2 text-xs max-h-72 overflow-y-auto">
            {initialLogs.length === 0 ? (
              <p className="text-slate-500">No logs recorded yet.</p>
            ) : (
              initialLogs.map((l) => (
                <div
                  key={l.id}
                  className={`rounded-xl border px-3 py-2 ${
                    l.level === "error"
                      ? "border-rose-200 bg-rose-50 text-rose-800"
                      : "border-slate-100 bg-slate-50 text-slate-700"
                  }`}
                >
                  <p className="font-mono text-[10px] uppercase font-bold">
                    [{l.level}] {l.stage}
                  </p>
                  <p className="break-words">{l.message}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* AdSense Configurator (Super Admin) */}
      {adminRole === "super_admin" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="flex items-center gap-2 text-base font-bold text-[#0b192c]">
            <Settings className="h-4 w-4 text-blue-600" /> Google AdSense Configuration
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Configure only after official Google AdSense approval. Never enabled inside
            qualification forms or eligibility breakdowns.
          </p>
          <form onSubmit={saveAdSense} className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={adsConfig.enabled}
                onChange={(e) =>
                  setAdsConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                }
              />
              Enable AdSense Globally
            </label>
            <input
              type="text"
              placeholder="Publisher ID (ca-pub-xxxxxxxxxxxxxxxx)"
              value={adsConfig.publisherId}
              onChange={(e) =>
                setAdsConfig((prev) => ({ ...prev, publisherId: e.target.value }))
              }
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
            />
            {(
              Object.keys(adsConfig.placements) as (keyof AdSenseConfig["placements"])[]
            ).map((key) => (
              <div
                key={key}
                className="flex flex-col items-start justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs sm:flex-row sm:items-center"
              >
                <label className="flex items-center gap-2 font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={adsConfig.placements[key].enabled}
                    onChange={(e) =>
                      setAdsConfig((prev) => ({
                        ...prev,
                        placements: {
                          ...prev.placements,
                          [key]: { ...prev.placements[key], enabled: e.target.checked },
                        },
                      }))
                    }
                  />
                  {key}
                </label>
                <input
                  type="text"
                  placeholder="Slot ID"
                  value={adsConfig.placements[key].slotId}
                  onChange={(e) =>
                    setAdsConfig((prev) => ({
                      ...prev,
                      placements: {
                        ...prev.placements,
                        [key]: { ...prev.placements[key], slotId: e.target.value },
                      },
                    }))
                  }
                  className="w-full rounded border border-slate-300 px-2 py-1 font-mono sm:w-36"
                />
              </div>
            ))}
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[#0b192c] px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Save AdSense Settings
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
