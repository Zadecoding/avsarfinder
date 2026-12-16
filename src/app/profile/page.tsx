import React, { Suspense } from "react";
import type { Metadata } from "next";
import { ProfileFormClient } from "@/components/profile/ProfileFormClient";
import { getCurrentUserContext } from "@/lib/data/opportunities";

export const metadata: Metadata = {
  title: "Qualification Profile",
  description:
    "Enter your educational qualifications, state, age, and optional eligibility criteria to match government opportunities across India.",
  alternates: {
    canonical: "/profile",
  },
  openGraph: {
    type: "website",
    title: "Qualification Profile | AvsarFinder",
    description:
      "Enter your educational qualifications once to discover matching government jobs, schemes, and scholarships across India.",
  },
};

async function ProfileLoader() {
  const { user, profile, qualifications } = await getCurrentUserContext();
  return (
    <ProfileFormClient
      initialName={(profile?.full_name as string) || ""}
      initialProfile={qualifications}
      isAuthenticated={Boolean(user)}
    />
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="h-96 animate-pulse rounded-2xl bg-slate-200" />
        </div>
      }
    >
      <ProfileLoader />
    </Suspense>
  );
}
