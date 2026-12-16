import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  computeOpportunityHash,
  detectChangedFields,
  generateOpportunitySlug,
} from "./deduplication";
import { verifyOpportunityRecord } from "./verification-engine";
import type { ExtractedOpportunityCandidate } from "./parsers";
import type { AiExtractedOpportunityData } from "@/types/domain";

export interface PersistCandidateOptions {
  sourceId?: string;
  aiExtracted?: AiExtractedOpportunityData;
  probeVerification?: boolean;
}

export interface PersistCandidateResult {
  created: boolean;
  updated: boolean;
  opportunityId?: string;
  changedFields: string[];
}

/**
 * System A4: Idempotent Supabase storage with deduplication, historical versioning,
 * structured AI extraction metadata, and official verification status tracking.
 */
export async function upsertOpportunityWithHistory(
  candidate: ExtractedOpportunityCandidate,
  options: PersistCandidateOptions = {}
): Promise<PersistCandidateResult> {
  const admin = createAdminSupabaseClient();
  if (!admin) return { created: false, updated: false, changedFields: [] };

  const ai = options.aiExtracted;
  const effectiveDeadline = ai?.lastApplicationDate
    ? new Date(ai.lastApplicationDate).toISOString()
    : candidate.applicationDeadline ?? null;
  const effectiveTitle = ai?.opportunityTitle || candidate.title;
  const effectiveAuthority = ai?.departmentAndOrganization || candidate.authorityName;
  const effectiveNotificationUrl =
    ai?.officialNotificationUrl || candidate.officialNotificationUrl || candidate.sourceUrl;
  const effectiveAppUrl =
    ai?.officialApplicationUrl || candidate.officialApplicationUrl || null;

  const verification = await verifyOpportunityRecord({
    sourceUrl: candidate.sourceUrl,
    officialNotificationUrl: effectiveNotificationUrl,
    officialApplicationUrl: effectiveAppUrl,
    applicationDeadline: effectiveDeadline,
    title: effectiveTitle,
    summary: candidate.summary,
    probeRemote: options.probeVerification ?? false,
  });

  const contentHash = computeOpportunityHash({
    ...candidate,
    title: effectiveTitle,
    authorityName: effectiveAuthority,
    applicationDeadline: effectiveDeadline ?? undefined,
  });

  const { data: existing } = await admin
    .from("opportunities")
    .select(
      "id, slug, title, summary, application_deadline, pdf_url, official_notification_url, official_verification_status, content_hash, version, status"
    )
    .eq("canonical_url", candidate.canonicalUrl)
    .maybeSingle();

  if (!existing) {
    const slug = generateOpportunitySlug(effectiveTitle, candidate.canonicalUrl);
    const derivedStatus = verification.isWithdrawn || verification.isExpired
      ? "expired"
      : verification.status === "VERIFIED_OFFICIAL"
        ? "verified"
        : "newly_discovered";

    const { data: inserted, error } = await admin
      .from("opportunities")
      .insert({
        slug,
        title: effectiveTitle,
        summary: candidate.summary,
        description: candidate.summary,
        opportunity_type: ai?.opportunityCategory || candidate.opportunityType,
        source_id: options.sourceId ?? null,
        source_url: candidate.sourceUrl,
        canonical_url: candidate.canonicalUrl,
        official_notification_url: effectiveNotificationUrl,
        official_application_url: effectiveAppUrl,
        pdf_url: candidate.pdfUrl ?? null,
        authority_name: effectiveAuthority,
        state_code: candidate.stateCode ?? null,
        location_text: ai?.stateAndLocation ?? null,
        is_national: candidate.isNational,
        status: derivedStatus,
        verification_status: verification.legacyVerificationStatus,
        official_verification_status: verification.status,
        salary_or_stipend: ai?.salaryOrStipend ?? null,
        application_fee_summary: ai?.applicationFee ?? null,
        selection_process: ai?.selectionProcess ?? null,
        important_instructions: ai?.importantInstructions ?? null,
        ai_extracted_data: ai ?? {},
        verification_evidence: verification.evidenceUrls,
        last_verified_at: new Date().toISOString(),
        language: candidate.language,
        published_at:
          ai?.sourcePublicationDate
            ? new Date(ai.sourcePublicationDate).toISOString()
            : candidate.publishedAt ?? new Date().toISOString(),
        application_start_at:
          ai?.applicationStartDate
            ? new Date(ai.applicationStartDate).toISOString()
            : null,
        application_deadline: effectiveDeadline,
        last_checked_at: new Date().toISOString(),
        last_updated_at: new Date().toISOString(),
        content_hash: contentHash,
        version: 1,
        raw_metadata: candidate.rawMetadata ?? {},
      })
      .select("id")
      .single();

    if (error || !inserted) return { created: false, updated: false, changedFields: [] };

    await admin.from("verification_logs").insert({
      opportunity_id: inserted.id,
      previous_status: null,
      new_status: verification.status,
      evidence_urls: verification.evidenceUrls,
      checked_url: verification.checkedUrl,
      http_status: verification.httpStatus ?? null,
      notes: verification.notes,
      checked_by: "system_a_storage",
    });

    if (candidate.eligibilityHints) {
      const h = candidate.eligibilityHints;
      await admin.from("eligibility_rules").upsert(
        {
          opportunity_id: inserted.id,
          min_age: h.minAge ?? null,
          max_age: h.maxAge ?? null,
          age_relaxation_rules: h.ageRelaxationRules ?? {},
          min_education_level: h.minEducationLevel ?? null,
          accepted_education_levels: h.acceptedEducationLevels ?? [],
          accepted_degrees: h.acceptedDegrees ?? [],
          accepted_streams: h.acceptedStreams ?? [],
          min_percentage: h.minPercentage ?? null,
          allowed_categories: h.allowedCategories ?? [],
          allowed_genders: h.allowedGenders ?? [],
          domicile_required: h.domicileRequired ?? false,
          eligible_states: h.eligibleStates ?? [],
          max_family_income: h.maxFamilyIncome ?? null,
          min_experience_years: h.minExperienceYears ?? 0,
          other_conditions: h.otherConditions ?? [],
          rule_source_excerpt: h.ruleSourceExcerpt ?? null,
          confidence_score: h.confidenceScore ?? 0,
        },
        { onConflict: "opportunity_id" }
      );
    }

    if (ai?.vacancyCount !== null && ai?.vacancyCount !== undefined && candidate.opportunityType === "job") {
      await admin.from("jobs").upsert(
        {
          opportunity_id: inserted.id,
          vacancies_count: ai.vacancyCount,
          pay_scale: ai.salaryOrStipend,
          recruitment_board: effectiveAuthority,
          selection_process: ai.selectionProcess,
        },
        { onConflict: "opportunity_id" }
      );
    }

    return { created: true, updated: false, opportunityId: inserted.id, changedFields: [] };
  }

  // Existing record: check if content changed
  if (existing.content_hash !== contentHash) {
    const changedFields = detectChangedFields(existing, {
      ...candidate,
      title: effectiveTitle,
      applicationDeadline: effectiveDeadline ?? undefined,
      officialNotificationUrl: effectiveNotificationUrl,
    });
    const nextVersion = (existing.version ?? 1) + 1;

    await admin.from("opportunity_versions").insert({
      opportunity_id: existing.id,
      version_number: existing.version ?? 1,
      content_hash: existing.content_hash,
      changed_fields: changedFields,
      snapshot: existing,
    });

    await admin
      .from("opportunities")
      .update({
        title: effectiveTitle,
        summary: candidate.summary,
        pdf_url: candidate.pdfUrl ?? existing.pdf_url,
        official_notification_url: effectiveNotificationUrl,
        official_application_url: effectiveAppUrl,
        application_deadline: effectiveDeadline ?? existing.application_deadline,
        status: verification.isExpired ? "expired" : "recently_updated",
        verification_status: verification.legacyVerificationStatus,
        official_verification_status: verification.status,
        ai_extracted_data: ai ?? {},
        verification_evidence: verification.evidenceUrls,
        last_verified_at: new Date().toISOString(),
        last_checked_at: new Date().toISOString(),
        last_updated_at: new Date().toISOString(),
        content_hash: contentHash,
        version: nextVersion,
      })
      .eq("id", existing.id);

    return { created: false, updated: true, opportunityId: existing.id, changedFields };
  }

  await admin
    .from("opportunities")
    .update({
      last_checked_at: new Date().toISOString(),
      last_verified_at: new Date().toISOString(),
      official_verification_status: verification.status,
    })
    .eq("id", existing.id);

  return { created: false, updated: false, opportunityId: existing.id, changedFields: [] };
}
