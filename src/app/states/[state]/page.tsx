import React, { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, ArrowRight } from "lucide-react";
import { OpportunityCard } from "@/components/opportunities/OpportunityCard";
import {
  findRegionByCodeOrSlug,
  INDIAN_STATES_AND_UTS,
} from "@/lib/constants/india";
import { getCurrentUserContext, queryOpportunities } from "@/lib/data/opportunities";
import { safeJsonLd } from "@/lib/security/safe-links";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export async function generateMetadata(props: {
  params: Promise<{ state: string }>;
}): Promise<Metadata> {
  const { state } = await props.params;
  const region = findRegionByCodeOrSlug(state);
  if (!region) return { title: "Region Not Found" };
  const title = `${region.name} Government Jobs, Schemes & Scholarships`;
  const description = `Discover Central and ${region.name} government recruitment notifications, welfare schemes, scholarships, and apprenticeships on AvsarFinder.`;
  return {
    title,
    description,
    alternates: { canonical: `/states/${region.slug}` },
    openGraph: {
      type: "website",
      url: `${siteUrl}/states/${region.slug}`,
      title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

async function StateOpportunitiesLoader({
  paramsPromise,
}: {
  paramsPromise: Promise<{ state: string }>;
}) {
  const { state: stateSlug } = await paramsPromise;
  const region = findRegionByCodeOrSlug(stateSlug);
  if (!region) notFound();

  const { qualifications } = await getCurrentUserContext();
  const results = await queryOpportunities(
    { stateCode: region.code },
    qualifications,
    30
  );

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: siteUrl },
      {
        "@type": "ListItem",
        position: 2,
        name: region.name,
        item: `${siteUrl}/states/${region.slug}`,
      },
    ],
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbLd) }}
      />
      <div className="rounded-3xl bg-[#0b192c] p-5 text-white sm:p-8">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/20 px-3 py-1 text-xs font-semibold text-blue-300">
          <MapPin className="h-3.5 w-3.5" /> {region.type.toUpperCase()} Coverage
        </span>
        <h1 className="mt-3 text-2xl font-extrabold sm:text-4xl">
          Government Opportunities in {region.name}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-300">
          Includes Central Government opportunities open nationwide plus official{" "}
          {region.name} recruitment boards, scholarships, and welfare schemes.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href={`/discover?state=${encodeURIComponent(region.code)}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
          >
            Filter in Discovery Explorer <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            href="/profile"
            className="rounded-xl border border-slate-600 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            Check Personal Eligibility
          </Link>
        </div>
      </div>

      <div className="mt-8 space-y-4">
        {results.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No live opportunities indexed for {region.name} yet. Connect Supabase and
            run source discovery to populate official notifications.
          </div>
        ) : (
          results.map((item) => (
            <OpportunityCard
              key={item.opportunity.id}
              opportunity={item.opportunity}
              eligibility={item.eligibility}
            />
          ))
        )}
      </div>

      <section className="mt-12 rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-bold text-[#0b192c]">Other States &amp; UTs</h2>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {INDIAN_STATES_AND_UTS.map((r) => (
            <Link
              key={r.code}
              href={`/states/${r.slug}`}
              className={`rounded-md border px-2.5 py-1 text-xs ${
                r.code === region.code
                  ? "border-blue-600 bg-blue-50 font-semibold text-blue-700"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {r.name}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function StateLandingPage(props: {
  params: Promise<{ state: string }>;
}) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl px-4 py-10 h-64" />}>
      <StateOpportunitiesLoader paramsPromise={props.params} />
    </Suspense>
  );
}
