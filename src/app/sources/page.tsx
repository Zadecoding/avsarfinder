import React, { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, Globe, Radar, ShieldCheck } from "lucide-react";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { getCurrentUserContext } from "@/lib/data/opportunities";
import { getSearchProvidersStatus } from "@/lib/search/providers";
import { getGovApiAdaptersStatus } from "@/lib/discovery/gov-apis";
import { getSafeHttpUrl } from "@/lib/security/safe-links";

export const metadata: Metadata = {
  title: "Dynamic Official Source Registry",
  description:
    "Explore AvsarFinder's unlimited dynamic registry of official Indian government portals, RSS feeds, sitemaps, and public APIs.",
  alternates: {
    canonical: "/sources",
  },
  openGraph: {
    type: "website",
    title: "Dynamic Official Source Registry | AvsarFinder",
    description:
      "Explore AvsarFinder's registry of official .gov.in, .nic.in, and .ac.in portals, RSS feeds, and public APIs.",
  },
};

async function SourcesList() {
  const configured = isSupabaseConfigured();
  const { isAdmin } = await getCurrentUserContext();
  let sources: {
    id: string;
    name: string;
    base_url: string;
    normalized_domain: string;
    authority_type: string;
    state_code: string | null;
    adapter_type: string;
    last_crawled_at: string | null;
    reliability_score: number;
  }[] = [];

  if (configured) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase!
      .from("opportunity_sources")
      .select(
        "id, name, base_url, normalized_domain, authority_type, state_code, adapter_type, last_crawled_at, reliability_score"
      )
      .eq("is_active", true)
      .eq("verification_status", "verified")
      .order("priority_score", { ascending: false })
      .limit(200);
    sources = data ?? [];
  }

  const searchProviders = getSearchProvidersStatus();
  const govApis = getGovApiAdaptersStatus();

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <div className="rounded-3xl bg-[#0b192c] p-5 text-white sm:p-8">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/20 px-3 py-1 text-xs font-semibold text-blue-300">
          <Radar className="h-3.5 w-3.5" /> Unlimited Dynamic Source Registry
        </span>
        <h1 className="mt-3 text-xl font-extrabold sm:text-4xl">
          Official Government Source Discovery &amp; Transparency
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300">
          AvsarFinder does not restrict discovery to a fixed list of 50 or 100 portals.
          New Central, State, UT, University, PSU, and Commission portals are added
          automatically via search discovery, official outbound link graphs, sitemaps,
          RSS/Atom feeds, and authorized government APIs.
        </p>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
          <h2 className="text-base font-bold text-[#0b192c]">
            Configured Discovery Search Providers
          </h2>
          <ul className="mt-3 space-y-2 text-xs">
            {searchProviders.map((sp) => (
              <li
                key={sp.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"
              >
                <span className="font-medium text-slate-700">{sp.name}</span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 font-semibold ${
                    sp.configured
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {sp.configured ? "Active" : sp.optional ? "Optional (Disabled)" : "Awaiting Credentials"}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
          <h2 className="text-base font-bold text-[#0b192c]">
            Official Government API Integrations
          </h2>
          <ul className="mt-3 space-y-2 text-xs">
            {govApis.map((api) => (
              <li
                key={api.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"
              >
                <span className="font-medium text-slate-700">{api.name}</span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 font-semibold ${
                    api.configured
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {api.configured ? "Active" : api.optional ? "Optional (Disabled)" : "Awaiting Credentials"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <section className="mt-10">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xl font-bold text-[#0b192c]">
            <Globe className="h-5 w-5 text-blue-600" />
            Verified Active Sources ({sources.length})
          </h2>
          {isAdmin && (
            <Link
              href="/admin"
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              Manage Sources in Admin Console
            </Link>
          )}
        </div>

        {sources.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No verified sources are registered in this environment yet. Official sources
            appear here automatically as scheduled discovery runs validate them.
            {isAdmin && (
              <>
                {" "}
                <Link href="/admin" className="font-semibold text-blue-700 underline">
                  Manage in Admin Console
                </Link>
              </>
            )}
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sources.map((src) => {
              const safeBaseUrl = getSafeHttpUrl(src.base_url);
              return (
                <div
                  key={src.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      <ShieldCheck className="h-3 w-3" /> Verified
                    </span>
                    <span className="font-mono text-[11px] uppercase text-slate-500">
                      {src.adapter_type}
                    </span>
                  </div>
                  <h3 className="mt-2 font-bold text-[#0b192c]">{src.name}</h3>
                  <p className="mt-0.5 truncate font-mono text-xs text-slate-500">
                    {src.normalized_domain}
                  </p>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                    <span>Reliability: {src.reliability_score}%</span>
                    {safeBaseUrl && (
                      <a
                        href={safeBaseUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                      >
                        Visit <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default function SourcesPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-10">
          <div className="h-64 animate-pulse rounded-3xl bg-slate-200" />
        </div>
      }
    >
      <SourcesList />
    </Suspense>
  );
}
