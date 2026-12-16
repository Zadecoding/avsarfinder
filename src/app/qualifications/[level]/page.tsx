import React, { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GraduationCap, ArrowRight } from "lucide-react";
import { OpportunityCard } from "@/components/opportunities/OpportunityCard";
import { EDUCATION_LEVELS } from "@/lib/constants/india";
import { getCurrentUserContext, queryOpportunities } from "@/lib/data/opportunities";
import type { EducationLevel } from "@/types/domain";

export async function generateMetadata(props: {
  params: Promise<{ level: string }>;
}): Promise<Metadata> {
  const { level } = await props.params;
  const meta = EDUCATION_LEVELS.find((l) => l.value === level);
  if (!meta) return { title: "Qualification Not Found" };
  return {
    title: `${meta.label} Government Opportunities in India`,
    description: `Government jobs, scholarships, apprenticeships, schemes, and fellowships suitable for ${meta.label} candidates across India.`,
    alternates: { canonical: `/qualifications/${meta.value}` },
  };
}

async function QualificationLoader({
  paramsPromise,
}: {
  paramsPromise: Promise<{ level: string }>;
}) {
  const { level } = await paramsPromise;
  const meta = EDUCATION_LEVELS.find((l) => l.value === level);
  if (!meta) notFound();

  const { qualifications } = await getCurrentUserContext();
  const results = await queryOpportunities(
    { educationLevel: meta.value as EducationLevel },
    qualifications ?? { educationLevel: meta.value as EducationLevel },
    30
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <div className="rounded-3xl bg-[#0b192c] p-5 text-white sm:p-8">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/20 px-3 py-1 text-xs font-semibold text-blue-300">
          <GraduationCap className="h-3.5 w-3.5" /> Qualification Landing Page
        </span>
        <h1 className="mt-3 text-2xl font-extrabold sm:text-4xl">
          Government Opportunities for {meta.label}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-300">
          Explore jobs, scholarships, fellowships, apprenticeships, and welfare schemes
          evaluated deterministically for {meta.label}.
        </p>
        <Link
          href={`/discover?edu=${encodeURIComponent(meta.value)}`}
          className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
        >
          Search with {meta.label} Filter <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="mt-8 space-y-4">
        {results.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No live opportunities indexed for {meta.label} yet. Connect Supabase and run
            source discovery to populate live records.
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
    </div>
  );
}

export default function QualificationLandingPage(props: {
  params: Promise<{ level: string }>;
}) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl px-4 py-10 h-64" />}>
      <QualificationLoader paramsPromise={props.params} />
    </Suspense>
  );
}
