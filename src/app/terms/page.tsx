import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms & Official Disclaimer",
  description: "Terms of service and official notification disclaimer for AvsarFinder.",
  alternates: {
    canonical: "/terms",
  },
};

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 text-sm leading-relaxed text-slate-700 sm:p-8">
        <h1 className="text-2xl font-extrabold text-[#0b192c] sm:text-3xl">
          Terms &amp; Official Authority Disclaimer
        </h1>
        <p>
          AvsarFinder is an independent discovery and eligibility-matching platform.
          We are not a government recruitment agency and cannot guarantee selection,
          shortlisting, scholarships, or scheme benefits.
        </p>
        <p>
          Every indexed record links directly to its discovered official source URL or
          official notification PDF and displays publication date, deadline, last
          checked timestamp, and verification status. Candidates must always read the
          official government notification in full before submitting any application.
        </p>
        <p>
          Automated crawlers strictly honor <code>robots.txt</code>, rate limits, and
          terms of service, and never bypass authentication or CAPTCHA gates.
        </p>
      </div>
    </div>
  );
}
