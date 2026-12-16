import Link from "next/link";
import Image from "next/image";
import { ShieldCheck } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-[#0b192c] text-slate-300">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <Link href="/" className="inline-flex items-center">
              <Image
                src="/logo-white.png"
                alt="Avsarfinder"
                width={160}
                height={34}
                className="h-8 w-auto object-contain"
              />
            </Link>
            <p className="mt-2.5 text-sm text-slate-300 max-w-md">
              Find the best avsar for you. India&apos;s Government Opportunity Discovery Engine.
            </p>
            <div className="mt-4 inline-flex items-start gap-2 rounded-lg border border-slate-700/80 bg-slate-900/60 p-3 text-xs text-slate-300">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
              <span>
                Official government notifications linked on each opportunity are always the
                final authority. AvsarFinder never guarantees selection or benefits and
                clearly marks verification status and crawl freshness.
              </span>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Explore
            </h3>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link href="/discover" className="hover:text-white">
                  Search Opportunities
                </Link>
              </li>
              <li>
                <Link href="/profile" className="hover:text-white">
                  Eligibility Profile
                </Link>
              </li>
              <li>
                <Link href="/sources" className="hover:text-white">
                  Dynamic Source Registry
                </Link>
              </li>
              <li>
                <Link href="/states/all-india" className="hover:text-white">
                  Central &amp; State Portals
                </Link>
              </li>
              <li>
                <Link href="/qualifications/graduate" className="hover:text-white">
                  Graduate Opportunities
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Platform &amp; Policy
            </h3>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link href="/about" className="hover:text-white">
                  About AvsarFinder
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-white">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-white">
                  Terms &amp; Disclaimer
                </Link>
              </li>
              <li>
                <Link href="/dashboard" className="hover:text-white">
                  User Dashboard
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-slate-800 pt-6 text-xs text-slate-400 sm:flex-row">
          <p>© 2026 AvsarFinder. Built for transparent public opportunity discovery.</p>
          <p>Respects robots.txt, rate limits, and official source attribution.</p>
        </div>
      </div>
    </footer>
  );
}
