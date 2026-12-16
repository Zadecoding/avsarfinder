import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { calculateProfileCompletion } from "@/lib/eligibility/engine";
import { generateProfileSearchQueries } from "@/lib/search/query-generator";
import { runProfileScopedBackgroundSync } from "@/lib/discovery/profile-sync";

const qualificationSchema = z.object({
  fullName: z.string().max(120).optional().nullable(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("")),
  stateCode: z.string().max(12).optional().nullable(),
  district: z.string().max(100).optional().nullable(),
  educationLevel: z
    .enum([
      "below_10th",
      "10th",
      "12th",
      "iti",
      "diploma",
      "graduate",
      "postgraduate",
      "doctorate",
      "postdoctoral",
    ])
    .optional()
    .nullable(),
  stream: z.string().max(100).optional().nullable(),
  degree: z.string().max(100).optional().nullable(),
  passingYear: z.coerce.number().int().min(1960).max(2035).optional().nullable(),
  percentage: z.coerce.number().min(0).max(100).optional().nullable(),
  category: z
    .enum(["General", "OBC", "SC", "ST", "EWS", "PwBD", "Ex-Serviceman"])
    .optional()
    .nullable(),
  gender: z
    .enum(["Male", "Female", "Non-Binary", "Prefer Not to Say"])
    .optional()
    .nullable(),
  familyIncomeAnnual: z.coerce.number().min(0).max(1000000000).optional().nullable(),
  employmentStatus: z
    .enum(["Student", "Unemployed", "Employed", "Self-Employed"])
    .optional()
    .nullable(),
  workExperienceYears: z.coerce.number().min(0).max(60).optional().nullable(),
  isDomicileVerified: z.boolean().optional(),
  disabilityStatus: z.string().max(80).optional().nullable(),
  additionalQualifications: z.array(z.string().max(60)).max(20).optional(),
  preferredCategories: z.array(z.string().max(40)).max(15).optional(),
});

export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [profile, qual] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("user_qualifications").select("*").eq("user_id", user.id).maybeSingle(),
  ]);

  return NextResponse.json({ profile: profile.data, qualifications: qual.data });
}

export async function PUT(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit(`profile:${user.id}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
  const parsed = qualificationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const v = parsed.data;
  const cleanDob = v.dateOfBirth ? v.dateOfBirth : null;

  const { error: profileErr } = await supabase
    .from("profiles")
    .upsert({
      id: user.id,
      email: user.email,
      full_name: v.fullName ?? null,
    });
  if (profileErr) {
    return NextResponse.json({ error: profileErr.message }, { status: 500 });
  }

  const completion = calculateProfileCompletion({
    dateOfBirth: cleanDob,
    stateCode: v.stateCode,
    educationLevel: v.educationLevel,
    stream: v.stream,
    degree: v.degree,
    passingYear: v.passingYear,
    percentage: v.percentage,
    category: v.category,
    gender: v.gender,
    employmentStatus: v.employmentStatus,
  });

  const { data, error } = await supabase
    .from("user_qualifications")
    .upsert(
      {
        user_id: user.id,
        date_of_birth: cleanDob,
        state_code: v.stateCode ?? null,
        district: v.district ?? null,
        education_level: v.educationLevel ?? null,
        stream: v.stream ?? null,
        degree: v.degree ?? null,
        passing_year: v.passingYear ?? null,
        percentage: v.percentage ?? null,
        category: v.category ?? null,
        gender: v.gender ?? null,
        family_income_annual: v.familyIncomeAnnual ?? null,
        employment_status: v.employmentStatus ?? null,
        work_experience_years: v.workExperienceYears ?? 0,
        is_domicile_verified: v.isDomicileVerified ?? false,
        disability_status: v.disabilityStatus || null,
        additional_qualifications: v.additionalQualifications ?? [],
        preferred_categories: v.preferredCategories ?? [],
        profile_completion: completion,
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const profileForSync = {
    dateOfBirth: cleanDob,
    stateCode: v.stateCode ?? null,
    district: v.district ?? null,
    educationLevel: v.educationLevel ?? null,
    stream: v.stream ?? null,
    degree: v.degree ?? null,
    passingYear: v.passingYear ?? null,
    percentage: v.percentage ?? null,
    category: v.category ?? null,
    gender: v.gender ?? null,
    familyIncomeAnnual: v.familyIncomeAnnual ?? null,
    employmentStatus: v.employmentStatus ?? null,
    workExperienceYears: v.workExperienceYears ?? 0,
    isDomicileVerified: v.isDomicileVerified ?? false,
    disabilityStatus: v.disabilityStatus || null,
    additionalQualifications: v.additionalQualifications ?? [],
    preferredCategories: v.preferredCategories ?? [],
  };

  const generatedQueries = generateProfileSearchQueries(profileForSync);

  // Run scoped, economical background crawl exclusively for this user's qualification profile
  // after the response is sent (max 3 queries, 5 official URLs, zero Gemini tokens).
  after(async () => {
    try {
      await runProfileScopedBackgroundSync(user.id, profileForSync);
    } catch (bgErr) {
      console.error("[ProfileBG] Background sync error:", bgErr);
    }
  });

  return NextResponse.json({
    qualifications: data,
    profileCompletion: completion,
    generatedQueries,
    backgroundSyncScheduled: true,
  });
}
