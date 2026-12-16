import type { Metadata } from "next";
import { Suspense } from "react";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "AvsarFinder — Find the best avsar for you",
    template: "%s | AvsarFinder",
  },
  description:
    "Find the best avsar for you. India's government opportunity discovery engine for verified Central, State, and UT jobs, welfare schemes, scholarships, fellowships, and apprenticeships.",
  keywords: [
    "AvsarFinder",
    "Find the best avsar for you",
    "Government Jobs India",
    "State Government Jobs",
    "Government Schemes India",
    "Scholarships India",
    "Apprenticeships NATS NAPS",
    "Research Fellowships India",
    "Eligibility Engine",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: siteUrl,
    siteName: "AvsarFinder",
    title: "AvsarFinder — Find the best avsar for you",
    description:
      "Find the best avsar for you. Discover verified Central, State, and UT government jobs, scholarships, welfare schemes, and apprenticeships across India.",
    images: [
      {
        url: "/logo.png",
        alt: "AvsarFinder — Find the best avsar for you",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "AvsarFinder — Find the best avsar for you",
    description:
      "Find the best avsar for you. Verified Central, State & UT government jobs, schemes, scholarships, and apprenticeships.",
    images: ["/logo.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-snippet": -1,
      "max-image-preview": "large",
      "max-video-preview": -1,
    },
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${inter.variable} h-full antialiased scroll-smooth`}
      suppressHydrationWarning
    >
      <body
        className="min-h-full flex flex-col overflow-x-clip bg-slate-50/90 text-slate-900 font-sans selection:bg-blue-100 selection:text-blue-900"
        suppressHydrationWarning
      >
        <Suspense fallback={<div className="h-16 border-b border-slate-200 bg-white" />}>
          <Navbar />
        </Suspense>
        <main className="min-w-0 flex-1">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
