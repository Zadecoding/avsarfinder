import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { calculateSystemBEligibility } from "./eligibility-calculator";
import type { OpportunityRecord, UserQualificationProfile } from "@/types/domain";

export interface MatchingRunResult {
  jobId?: string;
  usersProcessed: number;
  matchesUpdated: number;
  notificationsCreated: number;
  status: "completed" | "failed" | "skipped";
  error?: string;
}

function mapDbOpp(row: Record<string, unknown>): OpportunityRecord {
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
    sourceUrl: String(row.source_url),
    canonicalUrl: String(row.canonical_url),
    officialNotificationUrl: (row.official_notification_url as string | null) ?? null,
    authorityName: String(row.authority_name),
    stateCode: (row.state_code as string | null) ?? null,
    isNational: Boolean(row.is_national ?? true),
    status: (row.status as OpportunityRecord["status"]) ?? "newly_discovered",
    verificationStatus:
      (row.verification_status as OpportunityRecord["verificationStatus"]) ?? "pending",
    language: String(row.language ?? "en"),
    lastCheckedAt: String(row.last_checked_at ?? new Date().toISOString()),
    lastUpdatedAt: String(row.last_updated_at ?? new Date().toISOString()),
    contentHash: String(row.content_hash ?? ""),
    version: Number(row.version ?? 1),
    eligibilityRules: rawRule
      ? {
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
        }
      : null,
  };
}

function mapUserQual(uq: Record<string, unknown>): UserQualificationProfile {
  return {
    userId: String(uq.user_id),
    dateOfBirth: (uq.date_of_birth as string | null) ?? null,
    stateCode: (uq.state_code as string | null) ?? null,
    district: (uq.district as string | null) ?? null,
    educationLevel: (uq.education_level as UserQualificationProfile["educationLevel"]) ?? null,
    stream: (uq.stream as string | null) ?? null,
    degree: (uq.degree as string | null) ?? null,
    passingYear: (uq.passing_year as number | null) ?? null,
    percentage: uq.percentage !== null ? Number(uq.percentage) : null,
    category: (uq.category as UserQualificationProfile["category"]) ?? null,
    gender: (uq.gender as UserQualificationProfile["gender"]) ?? null,
    disabilityStatus: (uq.disability_status as string | null) ?? null,
    familyIncomeAnnual:
      uq.family_income_annual !== null ? Number(uq.family_income_annual) : null,
    workExperienceYears:
      uq.work_experience_years !== null ? Number(uq.work_experience_years) : null,
    isDomicileVerified: Boolean(uq.is_domicile_verified ?? false),
    additionalQualifications: Array.isArray(uq.additional_qualifications)
      ? (uq.additional_qualifications as string[])
      : [],
    preferredCategories: Array.isArray(uq.preferred_categories)
      ? (uq.preferred_categories as string[])
      : [],
  };
}

/**
 * System B6: Incremental Background Matching Orchestrator.
 * Recalculates only affected opportunities/users rather than scanning the entire DB unnecessarily.
 */
export async function runIncrementalMatching(params: {
  triggerType: "opportunity_upsert" | "profile_update" | "scheduled_reconcile" | "manual_admin";
  opportunityIds?: string[];
  userId?: string;
}): Promise<MatchingRunResult> {
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return {
      usersProcessed: 0,
      matchesUpdated: 0,
      notificationsCreated: 0,
      status: "skipped",
    };
  }

  const { data: jobRow } = await admin
    .from("matching_jobs")
    .insert({
      trigger_type: params.triggerType,
      opportunity_id: params.opportunityIds?.[0] ?? null,
      user_id: params.userId ?? null,
      status: "running",
    })
    .select("id")
    .single();

  const jobId = jobRow?.id as string | undefined;

  try {
    let oppQuery = admin
      .from("opportunities")
      .select("*, eligibility_rules(*)")
      .neq("status", "expired");

    if (params.opportunityIds && params.opportunityIds.length > 0) {
      oppQuery = oppQuery.in("id", params.opportunityIds.slice(0, 30));
    } else {
      oppQuery = oppQuery.order("last_updated_at", { ascending: false }).limit(40);
    }

    let userQuery = admin
      .from("user_qualifications")
      .select("*, profiles!inner(alert_in_app_enabled)");

    if (params.userId) {
      userQuery = userQuery.eq("user_id", params.userId);
    } else {
      userQuery = userQuery.limit(500);
    }

    const [{ data: oppRows }, { data: userRows }] = await Promise.all([
      oppQuery,
      userQuery,
    ]);

    const opps = (oppRows ?? []).map((r) => mapDbOpp(r as Record<string, unknown>));
    const users = (userRows ?? []).map((u) => ({
      profile: mapUserQual(u as Record<string, unknown>),
      alertInAppEnabled: Boolean(
        (u as { profiles?: { alert_in_app_enabled?: boolean } }).profiles
          ?.alert_in_app_enabled ?? true
      ),
    }));

    const upserts: Record<string, unknown>[] = [];
    const notifications: Record<string, unknown>[] = [];

    for (const opp of opps) {
      for (const { profile, alertInAppEnabled } of users) {
        if (!profile.userId) continue;
        // Fast state pre-filter before full evaluation
        if (
          !opp.isNational &&
          opp.stateCode &&
          profile.stateCode &&
          opp.stateCode !== profile.stateCode
        ) {
          continue;
        }

        const evalRes = calculateSystemBEligibility(opp, profile);
        upserts.push({
          user_id: profile.userId,
          opportunity_id: opp.id,
          eligibility_status: evalRes.systemBOutcome,
          match_score: evalRes.matchScore,
          deterministic_result: evalRes,
          requires_ai_explanation: evalRes.requiresAiInterpretation,
          calculated_at: new Date().toISOString(),
        });

        if (
          alertInAppEnabled &&
          params.triggerType === "opportunity_upsert" &&
          evalRes.systemBOutcome === "ELIGIBLE"
        ) {
          notifications.push({
            user_id: profile.userId,
            opportunity_id: opp.id,
            type: "new_match",
            title: `Eligible Match: ${opp.title}`,
            message: evalRes.summaryReason,
          });
        }
      }
    }

    if (upserts.length > 0) {
      await admin
        .from("user_opportunity_matches")
        .upsert(upserts, { onConflict: "user_id,opportunity_id" });
    }

    if (notifications.length > 0) {
      await admin.from("notifications").insert(notifications.slice(0, 200));
    }

    if (jobId) {
      await admin
        .from("matching_jobs")
        .update({
          status: "completed",
          users_processed: users.length,
          matches_updated: upserts.length,
          completed_at: new Date().toISOString(),
        })
        .eq("id", jobId);
    }

    return {
      jobId,
      usersProcessed: users.length,
      matchesUpdated: upserts.length,
      notificationsCreated: notifications.length,
      status: "completed",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Matching failed";
    if (jobId) {
      await admin
        .from("matching_jobs")
        .update({
          status: "failed",
          error_message: msg,
          completed_at: new Date().toISOString(),
        })
        .eq("id", jobId);
    }
    return {
      jobId,
      usersProcessed: 0,
      matchesUpdated: 0,
      notificationsCreated: 0,
      status: "failed",
      error: msg,
    };
  }
}
