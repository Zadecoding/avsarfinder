"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  CheckCircle2,
  Compass,
  Info,
  Save,
} from "lucide-react";
import {
  EDUCATION_LEVELS,
  INDIAN_STATES_AND_UTS,
  SOCIAL_CATEGORIES,
} from "@/lib/constants/india";
import { calculateProfileCompletion } from "@/lib/eligibility/engine";
import type { UserQualificationProfile } from "@/types/domain";

const formSchema = z.object({
  fullName: z.string().max(120).optional(),
  dateOfBirth: z.string().optional(),
  stateCode: z.string().optional(),
  district: z.string().max(100).optional(),
  educationLevel: z.string().optional(),
  stream: z.string().max(100).optional(),
  degree: z.string().max(100).optional(),
  passingYear: z.string().optional(),
  percentage: z.string().optional(),
  category: z.string().optional(),
  gender: z.string().optional(),
  familyIncomeAnnual: z.string().optional(),
  employmentStatus: z.string().optional(),
  workExperienceYears: z.string().optional(),
  isDomicileVerified: z.boolean().optional(),
  disabilityStatus: z.string().optional(),
  additionalQualificationsText: z.string().optional(),
  preferredCategoriesText: z.string().optional(),
});

type FormValues = z.infer<typeof formSchema>;

interface ProfileFormClientProps {
  initialName?: string;
  initialProfile?: UserQualificationProfile | null;
  isAuthenticated: boolean;
}

export function ProfileFormClient({
  initialName = "",
  initialProfile,
  isAuthenticated,
}: ProfileFormClientProps) {
  const router = useRouter();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      fullName: initialName,
      dateOfBirth: initialProfile?.dateOfBirth ?? "",
      stateCode: initialProfile?.stateCode ?? "",
      district: initialProfile?.district ?? "",
      educationLevel: initialProfile?.educationLevel ?? "",
      stream: initialProfile?.stream ?? "",
      degree: initialProfile?.degree ?? "",
      passingYear: initialProfile?.passingYear ? String(initialProfile.passingYear) : "",
      percentage: initialProfile?.percentage !== null && initialProfile?.percentage !== undefined
        ? String(initialProfile.percentage)
        : "",
      category: initialProfile?.category ?? "",
      gender: initialProfile?.gender ?? "",
      familyIncomeAnnual:
        initialProfile?.familyIncomeAnnual !== null &&
        initialProfile?.familyIncomeAnnual !== undefined
          ? String(initialProfile.familyIncomeAnnual)
          : "",
      employmentStatus: initialProfile?.employmentStatus ?? "",
      workExperienceYears:
        initialProfile?.workExperienceYears !== null &&
        initialProfile?.workExperienceYears !== undefined
          ? String(initialProfile.workExperienceYears)
          : "",
      isDomicileVerified: initialProfile?.isDomicileVerified ?? false,
      disabilityStatus: initialProfile?.disabilityStatus ?? "",
      additionalQualificationsText:
        initialProfile?.additionalQualifications?.join(", ") ?? "",
      preferredCategoriesText:
        initialProfile?.preferredCategories?.join(", ") ?? "",
    },
  });

  const watched = useWatch({ control });

  const liveProfilePreview: UserQualificationProfile = useMemo(
    () => ({
      dateOfBirth: watched.dateOfBirth || null,
      stateCode: watched.stateCode || null,
      district: watched.district || null,
      educationLevel: (watched.educationLevel as UserQualificationProfile["educationLevel"]) || null,
      stream: watched.stream || null,
      degree: watched.degree || null,
      passingYear: watched.passingYear ? Number(watched.passingYear) : null,
      percentage: watched.percentage ? Number(watched.percentage) : null,
      category: (watched.category as UserQualificationProfile["category"]) || null,
      gender: (watched.gender as UserQualificationProfile["gender"]) || null,
      familyIncomeAnnual: watched.familyIncomeAnnual ? Number(watched.familyIncomeAnnual) : null,
      employmentStatus:
        (watched.employmentStatus as UserQualificationProfile["employmentStatus"]) || null,
      workExperienceYears: watched.workExperienceYears ? Number(watched.workExperienceYears) : 0,
      isDomicileVerified: Boolean(watched.isDomicileVerified),
      disabilityStatus: watched.disabilityStatus || null,
      additionalQualifications: watched.additionalQualificationsText
        ? watched.additionalQualificationsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
      preferredCategories: watched.preferredCategoriesText
        ? watched.preferredCategoriesText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
    }),
    [watched]
  );

  const completion = useMemo(
    () => calculateProfileCompletion(liveProfilePreview),
    [liveProfilePreview]
  );

  async function onSubmit(values: FormValues) {
    setSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);

    const payload = {
      fullName: values.fullName || null,
      dateOfBirth: values.dateOfBirth || null,
      stateCode: values.stateCode || null,
      district: values.district || null,
      educationLevel: values.educationLevel || null,
      stream: values.stream || null,
      degree: values.degree || null,
      passingYear: values.passingYear ? Number(values.passingYear) : null,
      percentage: values.percentage ? Number(values.percentage) : null,
      category: values.category || null,
      gender: values.gender || null,
      familyIncomeAnnual: values.familyIncomeAnnual
        ? Number(values.familyIncomeAnnual)
        : null,
      employmentStatus: values.employmentStatus || null,
      workExperienceYears: values.workExperienceYears
        ? Number(values.workExperienceYears)
        : 0,
      isDomicileVerified: Boolean(values.isDomicileVerified),
      disabilityStatus: values.disabilityStatus || null,
      additionalQualifications: values.additionalQualificationsText
        ? values.additionalQualificationsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
      preferredCategories: values.preferredCategoriesText
        ? values.preferredCategoriesText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
    };

    const buildDiscoverUrl = () => {
      const p = new URLSearchParams();
      p.set("profile", "1");
      if (payload.educationLevel) p.set("edu", payload.educationLevel);
      if (payload.stateCode) p.set("state", payload.stateCode);
      if (payload.category) p.set("cat", payload.category);
      if (payload.preferredCategories?.[0]) p.set("type", payload.preferredCategories[0]);
      return `/discover?${p.toString()}`;
    };

    try {
      if (!isAuthenticated) {
        localStorage.setItem("avsarfinder_guest_profile", JSON.stringify(payload));
        setStatusMessage("Profile saved! Redirecting to matching jobs & schemes...");
        router.push(buildDiscoverUrl());
        return;
      }

      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = (await res.json()) as { error?: string; backgroundSyncScheduled?: boolean };
      if (!res.ok) {
        setErrorMessage(json.error || "Failed to save qualification profile.");
      } else {
        setStatusMessage(
          json.backgroundSyncScheduled
            ? "Profile saved! Showing live matches while enriching official opportunities in background..."
            : "Profile saved! Finding matching opportunities for you..."
        );
        router.push(buildDiscoverUrl());
      }
    } catch {
      setErrorMessage("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0b192c] sm:text-3xl">
            Qualification &amp; Eligibility Profile
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            All optional fields can be skipped. AvsarFinder never assumes eligibility
            from blank fields and never collects unnecessary sensitive data.
          </p>
        </div>

        <div className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm sm:w-auto">
          <div className="flex items-center justify-between gap-4 text-xs font-semibold text-slate-700">
            <span>Profile Completion</span>
            <span className="text-blue-700">{completion}%</span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 sm:w-44">
            <div
              className="h-full rounded-full bg-blue-600 transition-all"
              style={{ width: `${completion}%` }}
            />
          </div>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 lg:col-span-8"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Full Name (Optional)
              </label>
              <input
                type="text"
                {...register("fullName")}
                placeholder="Your name"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Date of Birth (for Age &amp; Relaxation Check)
              </label>
              <input
                type="date"
                {...register("dateOfBirth")}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                State / Union Territory
              </label>
              <select
                {...register("stateCode")}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select State / UT</option>
                {INDIAN_STATES_AND_UTS.filter((r) => r.code !== "IN").map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                District (Optional)
              </label>
              <input
                type="text"
                {...register("district")}
                placeholder="e.g. Lucknow, Patna, Pune"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Highest Educational Qualification
              </label>
              <select
                {...register("educationLevel")}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select Qualification</option>
                {EDUCATION_LEVELS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Academic Stream (Optional)
              </label>
              <input
                type="text"
                {...register("stream")}
                placeholder="e.g. Science, Engineering, Commerce, Arts, Any"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Specific Degree / Diploma (Optional)
              </label>
              <input
                type="text"
                {...register("degree")}
                placeholder="e.g. B.Tech, B.Sc, B.A, ITI Electrician"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Passing Year
                </label>
                <input
                  type="number"
                  {...register("passingYear")}
                  placeholder="2024"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Percentage (%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  {...register("percentage")}
                  placeholder="72.5"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Category (Optional)
              </label>
              <select
                {...register("category")}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Skip / Prefer not to say</option>
                {SOCIAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Gender (Where relevant for schemes/posts)
              </label>
              <select
                {...register("gender")}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Skip / Prefer not to say</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Non-Binary">Non-Binary</option>
                <option value="Prefer Not to Say">Prefer Not to Say</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Annual Family Income in INR (Optional, for Scholarships/Schemes)
              </label>
              <input
                type="number"
                {...register("familyIncomeAnnual")}
                placeholder="e.g. 250000"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Employment Status
              </label>
              <select
                {...register("employmentStatus")}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select Status</option>
                <option value="Student">Student</option>
                <option value="Unemployed">Job Seeker / Unemployed</option>
                <option value="Employed">Employed</option>
                <option value="Self-Employed">Self-Employed</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Work Experience (Years)
              </label>
              <input
                type="number"
                step="0.5"
                {...register("workExperienceYears")}
                placeholder="0"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Additional Qualifications (Comma-separated)
              </label>
              <input
                type="text"
                {...register("additionalQualificationsText")}
                placeholder="e.g. GATE, UGC NET, CTET, CCC"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Disability Status (Voluntary, only where relevant)
              </label>
              <select
                {...register("disabilityStatus")}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Skip / Prefer not to say</option>
                <option value="None">None</option>
                <option value="PwBD">Person with Benchmark Disability (PwBD)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Preferred Categories (Optional, comma-separated)
              </label>
              <input
                type="text"
                {...register("preferredCategoriesText")}
                placeholder="e.g. job, scholarship, scheme, fellowship"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              {...register("isDomicileVerified")}
              className="rounded border-slate-300 text-blue-600"
            />
            I hold a valid State Domicile Certificate for my selected state
          </label>

          {Object.keys(errors).length > 0 && (
            <p className="text-xs text-rose-600">Please check highlighted form inputs.</p>
          )}

          {statusMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              {errorMessage}
            </div>
          )}

          <div className="flex flex-col items-stretch justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:flex-wrap sm:items-center">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0b192c] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 sm:w-auto"
            >
              <Save className="h-4 w-4" />
              {saving ? "Saving & Finding..." : "Save & Find Matching Opportunities"}
            </button>
            <Link
              href="/discover"
              className="inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline sm:justify-start"
            >
              <Compass className="h-4 w-4" /> Discover Matching Opportunities
            </Link>
          </div>
        </form>

        {/* User-Focused Benefits & Privacy Sidebar (No Ads on Qualification Forms!) */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#0b192c]">
              <Compass className="h-4 w-4 text-blue-600" />
              What Your Profile Unlocks
            </h2>
            <p className="mt-1.5 text-xs text-slate-600">
              Saving your qualification details automatically finds relevant government
              opportunities for you across India:
            </p>
            <ul className="mt-3 space-y-2 text-xs text-slate-700">
              <li className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>Central, State &amp; UT government vacancies matching your education and age</span>
              </li>
              <li className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>Scholarships, fellowships, apprenticeships, and welfare schemes</span>
              </li>
              <li className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>Clear eligibility reasons and direct links to official application portals</span>
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
            <div className="flex items-center gap-1.5 font-semibold text-[#0b192c]">
              <Info className="h-4 w-4 text-blue-600" /> Privacy &amp; Ad-Free Form Policy
            </div>
            <p className="mt-1.5">
              Your personal qualification details stay protected and qualification forms are
              never interrupted by advertisements.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
