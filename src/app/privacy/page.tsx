import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "AvsarFinder privacy controls, RLS data protection, and qualification data handling.",
  alternates: {
    canonical: "/privacy",
  },
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 text-sm leading-relaxed text-slate-700 sm:p-8">
        <h1 className="text-2xl font-extrabold text-[#0b192c] sm:text-3xl">Privacy Policy</h1>
        <p>
          AvsarFinder collects only the educational and basic eligibility criteria you
          choose to provide (such as qualification level, date of birth, state, and
          optional category/income fields). Optional fields may be skipped at any time.
        </p>
        <p>
          All user profiles, saved opportunities, search history, and notification
          records are protected in PostgreSQL via strict Row-Level Security (RLS),
          ensuring only the authenticated user can view or modify their personal records.
        </p>
        <p>
          AvsarFinder does not sell user qualification data. Where Google AdSense is
          configured on public discovery or informational pages, advertisements never
          interrupt qualification forms or eligibility breakdown sections.
        </p>
      </div>
    </div>
  );
}
