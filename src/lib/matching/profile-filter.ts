import { io } from "next/cache";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { calculateSystemBEligibility } from "./eligibility-calculator";
import type {
  AiEligibilityExplanation,
  EligibilityEvaluationResult,
  OpportunityRecord,
  SystemBEligibilityOutcome,
  UserQualificationProfile,
} from "@/types/domain";

export interface DashboardMatchedOpportunity {
  opportunity: OpportunityRecord;
  eligibility: EligibilityEvaluationResult & {
    systemBOutcome: SystemBEligibilityOutcome;
    requiresAiInterpretation: boolean;
  };
  aiExplanation?: AiEligibilityExplanation | null;
}

export interface PersonalizedDashboardSections {
  bestMatching: DashboardMatchedOpportunity[];
  eligible: DashboardMatchedOpportunity[];
  potentialMatches: DashboardMatchedOpportunity[];
  needsMoreInfo: DashboardMatchedOpportunity[];
  recentlyDiscovered: DashboardMatchedOpportunity[];
  closingSoon: DashboardMatchedOpportunity[];
  newlyPublished: DashboardMatchedOpportunity[];
  scholarships: DashboardMatchedOpportunity[];
  governmentJobs: DashboardMatchedOpportunity[];
  schemes: DashboardMatchedOpportunity[];
  apprenticeshipsAndFellowships: DashboardMatchedOpportunity[];
}

function mapOpportunityRow(row: Record<string, unknown>): OpportunityRecord {
  const rawRule = Array.isArray(row.eligibility_rules)
    ? (row.eligibility_rules[0] as Record<string, unknown> | undefined)
    : (row.eligibility_rules as Record<string, unknown> | undefined);

  return {
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    summary: (row.summary as string | null) ?? null,
    description: (row.description as string | null) ?? null,
    opportunityType: (row.opportunity_type as OpportunityRecord["opportunityType"]) ?? "other",
    subCategory: (row.sub_category as string | null) ?? null,
    sourceUrl: String(row.source_url),
    canonicalUrl: String(row.canonical_url),
    officialNotificationUrl: (row.official_notification_url as string | null) ?? null,
    officialApplicationUrl: (row.official_application_url as string | null) ?? null,
    pdfUrl: (row.pdf_url as string | null) ?? null,
    authorityName: String(row.authority_name),
    departmentName: (row.department_name as string | null) ?? null,
    stateCode: (row.state_code as string | null) ?? null,
    locationText: (row.location_text as string | null) ?? null,
    isNational: Boolean(row.is_national ?? true),
    status: (row.status as OpportunityRecord["status"]) ?? "newly_discovered",
    verificationStatus:
      (row.verification_status as OpportunityRecord["verificationStatus"]) ?? "pending",
    officialVerificationStatus:
      (row.official_verification_status as OpportunityRecord["officialVerificationStatus"]) ??
      "NEEDS_REVIEW",
    salaryOrStipend: (row.salary_or_stipend as string | null) ?? null,
    applicationFeeSummary: (row.application_fee_summary as string | null) ?? null,
    selectionProcess: (row.selection_process as string | null) ?? null,
    importantInstructions: (row.important_instructions as string | null) ?? null,
    aiExtractedData: (row.ai_extracted_data as OpportunityRecord["aiExtractedData"]) ?? null,
    verificationEvidence: Array.isArray(row.verification_evidence)
      ? (row.verification_evidence as string[])
      : [],
    lastVerifiedAt: (row.last_verified_at as string | null) ?? null,
    language: String(row.language ?? "en"),
    publishedAt: (row.published_at as string | null) ?? null,
    applicationStartAt: (row.application_start_at as string | null) ?? null,
    applicationDeadline: (row.application_deadline as string | null) ?? null,
    lastCheckedAt: String(row.last_checked_at ?? new Date().toISOString()),
    lastUpdatedAt: String(row.last_updated_at ?? new Date().toISOString()),
    contentHash: String(row.content_hash ?? ""),
    version: Number(row.version ?? 1),
    eligibilityRules: rawRule
      ? {
          id: String(rawRule.id),
          minAge: (rawRule.min_age as number | null) ?? null,
          maxAge: (rawRule.max_age as number | null) ?? null,
          ageCutoffDate: (rawRule.age_cutoff_date as string | null) ?? null,
          ageRelaxationRules: (rawRule.age_relaxation_rules as Record<string, number>) ?? {},
          minEducationLevel:
            (rawRule.min_education_level as NonNullable<OpportunityRecord["eligibilityRules"]>["minEducationLevel"]) ??
            null,
          acceptedEducationLevels: (rawRule.accepted_education_levels as []) ?? [],
          acceptedDegrees: (rawRule.accepted_degrees as string[]) ?? [],
          acceptedStreams: (rawRule.accepted_streams as string[]) ?? [],
          minPercentage: (rawRule.min_percentage as number | null) ?? null,
          allowedCategories: (rawRule.allowed_categories as string[]) ?? [],
          allowedGenders: (rawRule.allowed_genders as string[]) ?? [],
          domicileRequired: Boolean(rawRule.domicile_required ?? false),
          eligibleStates: (rawRule.eligible_states as string[]) ?? [],
          maxFamilyIncome: (rawRule.max_family_income as number | null) ?? null,
          minExperienceYears: (rawRule.min_experience_years as number | null) ?? null,
          requiredAdditionalQualifications:
            (rawRule.required_additional_qualifications as string[]) ?? [],
          otherConditions: (rawRule.other_conditions as string[]) ?? [],
          ruleSourceExcerpt: (rawRule.rule_source_excerpt as string | null) ?? null,
          confidenceScore: Number(rawRule.confidence_score ?? 0),
        }
      : null,
  };
}

/**
 * System B2 + B5: Retrieves indexed opportunities from Supabase (never loading entire DB into browser),
 * merges cached AI explanations from user_opportunity_matches, and builds all 11 dashboard sections.
 */
export async function getPersonalizedDashboardData(params: {
  userId: string;
  qualifications: UserQualificationProfile | null;
  page?: number;
  pageSize?: number;
}): Promise<{
  sections: PersonalizedDashboardSections;
  allMatched: DashboardMatchedOpportunity[];
}> {
  const empty: PersonalizedDashboardSections = {
    bestMatching: [],
    eligible: [],
    potentialMatches: [],
    needsMoreInfo: [],
    recentlyDiscovered: [],
    closingSoon: [],
    newlyPublished: [],
    scholarships: [],
    governmentJobs: [],
    schemes: [],
    apprenticeshipsAndFellowships: [],
  };

  if (!isSupabaseConfigured()) return { sections: empty, allMatched: [] };
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { sections: empty, allMatched: [] };

  const pageSize = Math.min(Math.max(params.pageSize ?? 60, 10), 100);
  const offset = Math.max(0, ((params.page ?? 1) - 1) * pageSize);

  // 1. Read precomputed user_opportunity_matches (cached AI explanations + scores)
  const { data: precomputedRows } = await supabase
    .from("user_opportunity_matches")
    .select("opportunity_id, ai_explanation")
    .eq("user_id", params.userId)
    .order("match_score", { ascending: false })
    .limit(200);

  const explanationMap = new Map<string, AiEligibilityExplanation>();
  for (const row of precomputedRows ?? []) {
    if (row.ai_explanation) {
      explanationMap.set(
        String(row.opportunity_id),
        row.ai_explanation as AiEligibilityExplanation
      );
    }
  }

  // 2. Indexed query filtered by user state & active status with pagination
  let oppQuery = supabase
    .from("opportunities")
    .select("*, eligibility_rules(*)")
    .in("verification_status", ["verified", "pending"])
    .neq("status", "expired")
    .order("last_updated_at", { ascending: false })
    .range(offset, offset + pageSize - 1);

  if (params.qualifications?.stateCode && params.qualifications.stateCode !== "IN") {
    oppQuery = oppQuery.or(
      `is_national.eq.true,state_code.eq.${params.qualifications.stateCode}`
    );
  }

  const { data: oppRows } = await oppQuery;
  const allMatched: DashboardMatchedOpportunity[] = (oppRows ?? []).map((row) => {
    const opportunity = mapOpportunityRow(row as Record<string, unknown>);
    const eligibility = calculateSystemBEligibility(opportunity, params.qualifications);
    return {
      opportunity,
      eligibility,
      aiExplanation: explanationMap.get(opportunity.id) ?? null,
    };
  });

  try {
    await io();
  } catch {
    // No-op outside Next.js rendering lifecycle
  }
  const nowMs = Date.now();
  const sevenDaysMs = 7 * 86400 * 1000;

  const sections: PersonalizedDashboardSections = {
    bestMatching: [...allMatched]
      .filter((m) => m.eligibility.systemBOutcome !== "NOT_ELIGIBLE")
      .sort((a, b) => b.eligibility.matchScore - a.eligibility.matchScore)
      .slice(0, 10),
    eligible: allMatched.filter((m) => m.eligibility.systemBOutcome === "ELIGIBLE"),
    potentialMatches: allMatched.filter(
      (m) => m.eligibility.systemBOutcome === "POTENTIALLY_ELIGIBLE"
    ),
    needsMoreInfo: allMatched.filter(
      (m) => m.eligibility.systemBOutcome === "NEEDS_MORE_INFORMATION"
    ),
    recentlyDiscovered: allMatched
      .filter((m) => m.opportunity.status === "newly_discovered")
      .slice(0, 12),
    closingSoon: allMatched
      .filter((m) => {
        if (!m.opportunity.applicationDeadline) return false;
        const t = new Date(m.opportunity.applicationDeadline).getTime();
        return t >= nowMs && t - nowMs <= sevenDaysMs;
      })
      .sort(
        (a, b) =>
          new Date(a.opportunity.applicationDeadline!).getTime() -
          new Date(b.opportunity.applicationDeadline!).getTime()
      ),
    newlyPublished: [...allMatched]
      .sort(
        (a, b) =>
          new Date(b.opportunity.publishedAt || b.opportunity.lastUpdatedAt).getTime() -
          new Date(a.opportunity.publishedAt || a.opportunity.lastUpdatedAt).getTime()
      )
      .slice(0, 12),
    scholarships: allMatched.filter(
      (m) => m.opportunity.opportunityType === "scholarship"
    ),
    governmentJobs: allMatched.filter(
      (m) => m.opportunity.opportunityType === "job"
    ),
    schemes: allMatched.filter((m) => m.opportunity.opportunityType === "scheme"),
    apprenticeshipsAndFellowships: allMatched.filter(
      (m) =>
        m.opportunity.opportunityType === "apprenticeship" ||
        m.opportunity.opportunityType === "fellowship"
    ),
  };

  return { sections, allMatched };
}
