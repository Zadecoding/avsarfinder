import React, { Suspense } from "react";
import type { Metadata } from "next";
import { LandingIntro } from "@/components/home/LandingIntro";
import { HeroSearch } from "@/components/home/HeroSearch";
import { HomeShowcase } from "@/components/home/HomeShowcase";
import { AdSlot } from "@/components/ads/AdSlot";
import { getAdSenseConfig, getExtensibleCategories } from "@/lib/data/opportunities";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  title: "AvsarFinder — Find the best avsar for you",
  description:
    "Find the best avsar for you. Explore verified Central, State & UT government jobs, welfare schemes, scholarships, fellowships, and apprenticeships across India.",
  alternates: {
    canonical: "/",
  },
};

async function HomepageDynamicContent() {
  const [categories, adsConfig] = await Promise.all([
    getExtensibleCategories(),
    getAdSenseConfig(),
  ]);

  return (
    <>
      <HomeShowcase categories={categories} />
      <div className="mx-auto mt-8 max-w-7xl px-4 sm:px-6 lg:px-8">
        <AdSlot placement="homepage_banner" config={adsConfig} />
      </div>
    </>
  );
}

export default function HomePage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: "AvsarFinder",
        url: siteUrl,
        logo: `${siteUrl}/logo.png`,
        slogan: "Find the best avsar for you",
      },
      {
        "@type": "WebSite",
        name: "AvsarFinder",
        url: siteUrl,
        description:
          "Find the best avsar for you. Discover verified Central, State, and UT government opportunities across India.",
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${siteUrl}/discover?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };

  return (
    <div className="pb-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <LandingIntro />
      <HeroSearch />

      <Suspense
        fallback={
          <div className="mx-auto -mt-8 max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-20 animate-pulse rounded-2xl bg-white/90 shadow-sm" />
              ))}
            </div>
          </div>
        }
      >
        <HomepageDynamicContent />
      </Suspense>
    </div>
  );
}
