import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { calculateSystemBEligibility } from "@/lib/matching/eligibility-calculator";
import { generateComplexEligibilityExplanation } from "@/lib/matching/gemini-explainer";
import type { OpportunityRecord, UserQualificationProfile } from "@/types/domain";

const bodySchema = z.object({
  opportunityId: z.string().uuid(),
});

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required for AI explanation" }, { status: 401 });
  }

  const rl = checkRateLimit(`explain:${user.id}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid opportunityId" }, { status: 400 });
  }

  const { opportunityId } = parsed.data;

  // 1. Check cached explanation first
  const { data: cachedMatch } = await supabase
    .from("user_opportunity_matches")
    .select("ai_explanation")
    .eq("user_id", user.id)
    .eq("opportunity_id", opportunityId)
    .maybeSingle();

  if (cachedMatch?.ai_explanation) {
    return NextResponse.json({
      explanation: cachedMatch.ai_explanation,
      fromCache: true,
    });
  }

  // 2. Load opportunity & user qualification profile
  const [{ data: oppRow }, { data: uqRow }] = await Promise.all([
    supabase
      .from("opportunities")
      .select("*, eligibility_rules(*)")
      .eq("id", opportunityId)
      .maybeSingle(),
    supabase
      .from("user_qualifications")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  if (!oppRow) {
    return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
  }

  const rawRule = Array.isArray(oppRow.eligibility_rules)
    ? oppRow.eligibility_rules[0]
    : oppRow.eligibility_rules;

  const opportunity: OpportunityRecord = {
    id: String(oppRow.id),
    slug: String(oppRow.slug),
    title: String(oppRow.title),
    summary: oppRow.summary,
    description: oppRow.description,
    opportunityType: oppRow.opportunity_type,
    sourceUrl: oppRow.source_url,
    canonicalUrl: oppRow.canonical_url,
    officialNotificationUrl: oppRow.official_notification_url,
    authorityName: oppRow.authority_name,
    stateCode: oppRow.state_code,
    isNational: oppRow.is_national,
    status: oppRow.status,
    verificationStatus: oppRow.verification_status,
    officialVerificationStatus: oppRow.official_verification_status,
    importantInstructions: oppRow.important_instructions,
    aiExtractedData: oppRow.ai_extracted_data,
    language: oppRow.language,
    lastCheckedAt: oppRow.last_checked_at,
    lastUpdatedAt: oppRow.last_updated_at,
    contentHash: oppRow.content_hash,
    version: oppRow.version,
    eligibilityRules: rawRule
      ? {
          minAge: rawRule.min_age,
          maxAge: rawRule.max_age,
          ageCutoffDate: rawRule.age_cutoff_date,
          ageRelaxationRules: rawRule.age_relaxation_rules ?? {},
          minEducationLevel: rawRule.min_education_level,
          acceptedEducationLevels: rawRule.accepted_education_levels ?? [],
          acceptedDegrees: rawRule.accepted_degrees ?? [],
          acceptedStreams: rawRule.accepted_streams ?? [],
          minPercentage: rawRule.min_percentage,
          allowedCategories: rawRule.allowed_categories ?? [],
          allowedGenders: rawRule.allowed_genders ?? [],
          domicileRequired: rawRule.domicile_required ?? false,
          eligibleStates: rawRule.eligible_states ?? [],
          maxFamilyIncome: rawRule.max_family_income,
          minExperienceYears: rawRule.min_experience_years,
          requiredAdditionalQualifications:
            rawRule.required_additional_qualifications ?? [],
          otherConditions: rawRule.other_conditions ?? [],
          ruleSourceExcerpt: rawRule.rule_source_excerpt,
        }
      : null,
  };

  const profile: UserQualificationProfile = uqRow
    ? {
        userId: uqRow.user_id,
        dateOfBirth: uqRow.date_of_birth,
        stateCode: uqRow.state_code,
        educationLevel: uqRow.education_level,
        stream: uqRow.stream,
        degree: uqRow.degree,
        percentage: uqRow.percentage !== null ? Number(uqRow.percentage) : null,
        category: uqRow.category,
        gender: uqRow.gender,
        disabilityStatus: uqRow.disability_status,
        familyIncomeAnnual:
          uqRow.family_income_annual !== null ? Number(uqRow.family_income_annual) : null,
        workExperienceYears:
          uqRow.work_experience_years !== null ? Number(uqRow.work_experience_years) : null,
        isDomicileVerified: uqRow.is_domicile_verified,
        additionalQualifications: Array.isArray(uqRow.additional_qualifications)
          ? uqRow.additional_qualifications
          : [],
      }
    : {};

  const deterministic = calculateSystemBEligibility(opportunity, profile);
  const aiRes = await generateComplexEligibilityExplanation({
    opportunity,
    profile,
    deterministic,
  });

  if (!aiRes.explanation) {
    return NextResponse.json({
      explanation: null,
      deterministic,
      skippedReason: aiRes.skippedReason || "AI explanation unavailable",
    });
  }

  const admin = createAdminSupabaseClient();
  if (admin) {
    await admin.from("user_opportunity_matches").upsert(
      {
        user_id: user.id,
        opportunity_id: opportunity.id,
        eligibility_status: deterministic.systemBOutcome,
        match_score: deterministic.matchScore,
        deterministic_result: deterministic,
        ai_explanation: aiRes.explanation,
        ai_explanation_model: aiRes.explanation.modelName ?? null,
        ai_explained_at: new Date().toISOString(),
        requires_ai_explanation: deterministic.requiresAiInterpretation,
        calculated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,opportunity_id" }
    );
  }

  return NextResponse.json({
    explanation: aiRes.explanation,
    fromCache: false,
    tokensUsed: aiRes.tokensUsed,
  });
}
