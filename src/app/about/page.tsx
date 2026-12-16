import React, { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  Globe,
  Layers,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { AdSlot } from "@/components/ads/AdSlot";
import { getAdSenseConfig } from "@/lib/data/opportunities";
import { safeJsonLd } from "@/lib/security/safe-links";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  title: "About AvsarFinder — Find the best avsar for you",
  description:
    "Learn how AvsarFinder helps Indian students, job seekers, and citizens find verified Central, State & UT government jobs, scholarships, welfare schemes, fellowships, and apprenticeships.",
  keywords: [
    "About AvsarFinder",
    "Find the best avsar for you",
    "Government opportunity discovery India",
    "Deterministic eligibility engine",
    "State and UT government schemes",
    "Official .gov.in portal finder",
  ],
  alternates: {
    canonical: "/about",
  },
  openGraph: {
    type: "website",
    url: `${siteUrl}/about`,
    title: "About AvsarFinder — Find the best avsar for you",
    description:
      "Discover how AvsarFinder indexes verified .gov.in, .nic.in, and .ac.in portals across all 28 States and 8 Union Territories with zero guesswork.",
  },
  twitter: {
    card: "summary_large_image",
    title: "About AvsarFinder — Find the best avsar for you",
    description:
      "India's transparent government opportunity discovery and eligibility matching platform across 28 States & 8 UTs.",
  },
};

const ABOUT_PILLARS = [
  {
    title: "All 28 States, 8 UTs & Central Portals",
    description:
      "Browse opportunities nationwide or filter down to a specific State, Union Territory, or Central Ministry portal.",
    icon: MapPin,
  },
  {
    title: "Extensible Opportunity Categories",
    description:
      "Covers government jobs, welfare schemes, scholarships, NATS/NAPS apprenticeships, research fellowships, admissions, grants, and skill training.",
    icon: Layers,
  },
  {
    title: "Deterministic Eligibility Engine",
    description:
      "Matches your age, education level, stream, percentage, category, domicile, and income limits strictly against extracted rules.",
    icon: CheckCircle2,
  },
  {
    title: "Direct Official Portal Attribution",
    description:
      "Every listing links straight to the verified official notification and application portal with clear freshness timestamps.",
    icon: ShieldCheck,
  },
];

const FAQS = [
  {
    question: "What is AvsarFinder?",
    answer:
      "AvsarFinder is a government opportunity discovery and eligibility matching platform in India that helps you find verified jobs, scholarships, welfare schemes, fellowships, and apprenticeships across Central, State, and UT portals.",
  },
  {
    question: "Does AvsarFinder charge fees or submit applications on my behalf?",
    answer:
      "No. AvsarFinder is a discovery and eligibility engine. Every opportunity links directly to the official government portal or notification PDF so you apply directly at the authoritative source.",
  },
  {
    question: "Which regions and categories does AvsarFinder cover?",
    answer:
      "AvsarFinder covers All India Central opportunities along with all 28 States and 8 Union Territories across extensible categories including jobs, schemes, scholarships, apprenticeships, fellowships, admissions, grants, and training programmes.",
  },
];

async function AboutAdSlot() {
  const cfg = await getAdSenseConfig();
  return <AdSlot placement="info_page_inline" config={cfg} className="mt-10" />;
}

export default function AboutPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "AboutPage",
        name: "About AvsarFinder",
        url: `${siteUrl}/about`,
        description:
          "About AvsarFinder — Find the best avsar for you across Central, State, and Union Territory government opportunities in India.",
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: siteUrl,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: "About",
            item: `${siteUrl}/about`,
          },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: FAQS.map((faq) => ({
          "@type": "Question",
          name: faq.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: faq.answer,
          },
        })),
      },
    ],
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />

      <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-10">
        <header>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
            <Compass className="h-3.5 w-3.5" /> Find the best avsar for you
          </span>
          <h1 className="font-display mt-3 text-3xl font-extrabold tracking-tight text-[#0b192c] sm:text-4xl">
            About AvsarFinder
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-slate-600">
            AvsarFinder helps citizens, students, and job seekers across India find
            verified government jobs, welfare schemes, scholarships, fellowships, and
            apprenticeships in one place—always linking straight to official{" "}
            <code>.gov.in</code>, <code>.nic.in</code>, and <code>.ac.in</code> portals.
          </p>
        </header>

        <section aria-labelledby="pillars-heading" className="mt-10">
          <h2 id="pillars-heading" className="text-xl font-bold text-[#0b192c]">
            How AvsarFinder Works
          </h2>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            {ABOUT_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-5"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100/80 text-blue-700">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-3 text-base font-bold text-[#0b192c]">
                    {pillar.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {pillar.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="transparency-heading" className="mt-10 space-y-3 text-sm leading-relaxed text-slate-700">
          <h2 id="transparency-heading" className="text-xl font-bold text-[#0b192c]">
            Source Transparency &amp; Responsible Discovery
          </h2>
          <p>
            Official government notifications linked on each opportunity are always the
            final authority. AvsarFinder imposes no fixed limit on categories or portals,
            respects <code>robots.txt</code> and crawl rate limits, and surfaces
            verification status and timestamps clearly on every record.
          </p>
        </section>

        <section aria-labelledby="faq-heading" className="mt-10">
          <h2 id="faq-heading" className="text-xl font-bold text-[#0b192c]">
            Frequently Asked Questions
          </h2>
          <div className="mt-4 space-y-4">
            {FAQS.map((faq) => (
              <div
                key={faq.question}
                className="rounded-2xl border border-slate-200 bg-white p-5"
              >
                <h3 className="text-sm font-bold text-[#0b192c]">{faq.question}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {faq.answer}
                </p>
              </div>
            ))}
          </div>
        </section>

        <div className="mt-10 flex flex-wrap gap-3 border-t border-slate-200 pt-6">
          <Link
            href="/discover"
            className="inline-flex items-center gap-2 rounded-xl bg-[#0b192c] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
          >
            Explore Opportunities <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/profile"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Check Your Eligibility
          </Link>
          <Link
            href="/sources"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <Globe className="h-4 w-4 text-blue-600" />
            Source Registry
          </Link>
        </div>

        <Suspense fallback={null}>
          <AboutAdSlot />
        </Suspense>
      </article>
    </div>
  );
}
