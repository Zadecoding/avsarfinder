import React, { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  History,
  MapPin,
  ShieldCheck,
  XCircle,
  HelpCircle,
} from "lucide-react";
import { AdSlot } from "@/components/ads/AdSlot";
import {
  getAdSenseConfig,
  getCurrentUserContext,
  getOpportunityBySlug,
} from "@/lib/data/opportunities";
import { evaluateEligibility } from "@/lib/eligibility/engine";
import { findRegionByCodeOrSlug, OPPORTUNITY_TYPE_LABELS } from "@/lib/constants/india";
import { getSafeHttpUrl, safeJsonLd } from "@/lib/security/safe-links";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await props.params;
  const { opportunity } = await getOpportunityBySlug(slug);
  if (!opportunity) {
    return { title: "Opportunity Not Found" };
  }
  const description =
    opportunity.summary ||
    `${opportunity.title} by ${opportunity.authorityName}. Official notification details, deadline, and deterministic eligibility evaluation.`;
  return {
    title: opportunity.title,
    description,
    alternates: {
      canonical: `/opportunities/${opportunity.slug}`,
    },
    openGraph: {
      type: "article",
      url: `${siteUrl}/opportunities/${opportunity.slug}`,
      title: opportunity.title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title: opportunity.title,
      description,
    },
  };
}

function formatDate(iso?: string | null): string {
  if (!iso) return "Not specified";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Not specified";
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

async function OpportunityDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ slug: string }>;
}) {
  const { slug } = await paramsPromise;
  const [{ opportunity, versions, extension }, { qualifications }, adsConfig] =
    await Promise.all([
      getOpportunityBySlug(slug),
      getCurrentUserContext(),
      getAdSenseConfig(),
    ]);

  if (!opportunity) {
    notFound();
  }

  const eligibility = evaluateEligibility(opportunity, qualifications);
  const typeMeta =
    OPPORTUNITY_TYPE_LABELS[opportunity.opportunityType] ?? OPPORTUNITY_TYPE_LABELS.other;
  const regionName = opportunity.isNational
    ? "All India (Central)"
    : findRegionByCodeOrSlug(opportunity.stateCode)?.name ??
      opportunity.stateCode ??
      "State Level";

  const safePrimaryUrl =
    getSafeHttpUrl(opportunity.officialApplicationUrl) ||
    getSafeHttpUrl(opportunity.officialNotificationUrl) ||
    getSafeHttpUrl(opportunity.sourceUrl);
  const safeNotificationUrl = getSafeHttpUrl(opportunity.officialNotificationUrl);
  const safePdfUrl = getSafeHttpUrl(opportunity.pdfUrl);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": opportunity.opportunityType === "job" ? "JobPosting" : "GovernmentService",
        name: opportunity.title,
        title: opportunity.title,
        description: opportunity.summary || opportunity.title,
        datePosted: opportunity.publishedAt || opportunity.lastUpdatedAt,
        validThrough: opportunity.applicationDeadline || undefined,
        hiringOrganization: {
          "@type": "GovernmentOrganization",
          name: opportunity.authorityName,
          sameAs: safePrimaryUrl || undefined,
        },
        serviceOperator: {
          "@type": "GovernmentOrganization",
          name: opportunity.authorityName,
        },
        areaServed: {
          "@type": "AdministrativeArea",
          name: regionName,
        },
        url: safePrimaryUrl || `${siteUrl}/opportunities/${opportunity.slug}`,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: siteUrl },
          { "@type": "ListItem", position: 2, name: "Discover", item: `${siteUrl}/discover` },
          {
            "@type": "ListItem",
            position: 3,
            name: opportunity.title,
            item: `${siteUrl}/opportunities/${opportunity.slug}`,
          },
        ],
      },
    ],
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />

      <Link
        href="/discover"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0b192c]"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Discovery Explorer
      </Link>

      <article className="mt-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[#0b192c] px-3 py-1 text-xs font-semibold text-white">
            {typeMeta.label}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
            Verification: {opportunity.verificationStatus}
          </span>
          <span className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
            Status: {opportunity.status.replace("_", " ")}
          </span>
        </div>

        <h1 className="mt-4 break-words text-xl font-extrabold text-[#0b192c] sm:text-3xl">
          {opportunity.title}
        </h1>
        <p className="mt-1 break-words text-sm font-semibold text-slate-600 sm:text-base">
          {opportunity.authorityName}
          {opportunity.departmentName ? ` — ${opportunity.departmentName}` : ""}
        </p>

        {/* Freshness & Provenance Metadata */}
        <div className="mt-6 grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-4 w-4 text-blue-600" />
            <div>
              <p className="text-slate-500">Jurisdiction</p>
              <p className="font-semibold text-[#0b192c]">{regionName}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Calendar className="mt-0.5 h-4 w-4 text-blue-600" />
            <div>
              <p className="text-slate-500">Application Deadline</p>
              <p className="font-semibold text-[#0b192c]">
                {formatDate(opportunity.applicationDeadline)}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Clock className="mt-0.5 h-4 w-4 text-slate-500" />
            <div>
              <p className="text-slate-500">Published / Updated</p>
              <p className="font-semibold text-[#0b192c]">
                {formatDate(opportunity.publishedAt || opportunity.lastUpdatedAt)}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 text-emerald-600" />
            <div>
              <p className="text-slate-500">Last Checked</p>
              <p className="font-semibold text-[#0b192c]">
                {formatDate(opportunity.lastCheckedAt)}
              </p>
            </div>
          </div>
        </div>

        {/* Summary & Description */}
        {opportunity.summary && (
          <section className="mt-6">
            <h2 className="text-base font-bold text-[#0b192c]">Overview</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {opportunity.description || opportunity.summary}
            </p>
          </section>
        )}

        {/* Specialized Extension Details */}
        {extension && (
          <section className="mt-6 rounded-2xl border border-slate-200 p-4">
            <h2 className="text-sm font-bold text-[#0b192c]">Structured Details</h2>
            <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-3">
              {Object.entries(extension)
                .filter(([k, v]) => k !== "id" && k !== "opportunity_id" && v !== null && v !== "")
                .map(([key, val]) => (
                  <div key={key}>
                    <dt className="uppercase tracking-wide text-slate-500">
                      {key.replace(/_/g, " ")}
                    </dt>
                    <dd className="mt-0.5 break-words font-semibold text-slate-800">
                      {typeof val === "object" ? JSON.stringify(val) : String(val)}
                    </dd>
                  </div>
                ))}
            </dl>
          </section>
        )}

        {/* Deterministic Eligibility Breakdown (No Ads Inside This Block) */}
        <section className="mt-8 rounded-2xl border border-blue-200 bg-blue-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0b192c]">
              Deterministic Eligibility Evaluation
            </h2>
            <span className="rounded-full bg-white px-3 py-1 text-xs font-bold uppercase text-blue-700 border border-blue-200">
              {eligibility.overallStatus.replace(/_/g, " ")}
            </span>
          </div>
          <p className="mt-2 text-sm text-slate-700">{eligibility.summaryReason}</p>

          <div className="mt-4 space-y-2">
            {eligibility.criteria.map((c) => (
              <div
                key={c.criterion}
                className="flex items-start justify-between gap-3 rounded-xl bg-white p-3 text-xs border border-slate-200"
              >
                <div className="flex items-start gap-2">
                  {c.status === "pass" ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : c.status === "fail" ? (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  ) : (
                    <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  )}
                  <div>
                    <p className="font-semibold text-[#0b192c]">{c.label}</p>
                    <p className="text-slate-600">{c.reason}</p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[11px] uppercase text-slate-500">
                  {c.status}
                </span>
              </div>
            ))}
          </div>

          <p className="mt-4 text-xs italic text-slate-600">{eligibility.disclaimer}</p>
        </section>

        {/* Official External Links */}
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {safePrimaryUrl && (
            <a
              href={safePrimaryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0b192c] px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 sm:w-auto"
            >
              Apply on Official Site <ExternalLink className="h-4 w-4" />
            </a>
          )}
          {safeNotificationUrl &&
            safePrimaryUrl &&
            safeNotificationUrl !== safePrimaryUrl && (
              <a
                href={safeNotificationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 sm:w-auto"
              >
                Official Notification <ExternalLink className="h-4 w-4 text-blue-600" />
              </a>
            )}
          {safePdfUrl && (
            <a
              href={safePdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 sm:w-auto"
            >
              <FileText className="h-4 w-4 text-blue-600" /> View Official PDF
            </a>
          )}
        </div>

        {/* Change History */}
        {versions.length > 0 && (
          <section className="mt-8 border-t border-slate-200 pt-6">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#0b192c]">
              <History className="h-4 w-4 text-blue-600" /> Detected Notification Changes
            </h2>
            <ul className="mt-3 space-y-2 text-xs text-slate-600">
              {versions.map((v) => (
                <li key={v.version_number} className="rounded-lg bg-slate-50 px-3 py-2">
                  Version {v.version_number} ({formatDate(v.detected_at)}) — Changed:{" "}
                  {v.changed_fields.join(", ") || "metadata"}
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>

      <div className="mt-8">
        <AdSlot placement="opportunity_detail_footer" config={adsConfig} />
      </div>
    </div>
  );
}

export default function OpportunityDetailPage(props: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-10">
          <div className="h-96 animate-pulse rounded-3xl bg-slate-200" />
        </div>
      }
    >
      <OpportunityDetailContent paramsPromise={props.params} />
    </Suspense>
  );
}
